import { and, eq, gt, sql } from 'drizzle-orm';
import {
  MECHANIC_WELCOME,
  CUSTOMER_WELCOME_ORDER,
  WELCOME_TEMPLATE_KEYS,
  welcomeName,
  type WelcomeTemplateKey,
} from '@mechdost/shared/account-welcome';
import type { WhatsAppLocale } from '@mechdost/shared/whatsapp';
import { mechanicWelcomeImage } from '@mechdost/shared/whatsapp-welcome-image';
import { whatsAppTemplateCategory, WhatsAppStatusSetting } from '@mechdost/shared/whatsapp-meta';
import { users } from '../schema';
import { recordServerEvent } from './events';
import { queueEmail } from './email-notifications';
import { getGlobalSetting, whatsAppEnabledFor, WHATSAPP_TEMPLATE_STATUS_KEY } from './notification-admin';
import { hasMarketingConsent } from './notices';
import type { Tx } from './orders';
import { globalFlagSetting } from './settings-admin';
import { queueWhatsApp } from './whatsapp-send';

/**
 * The welcome message to a new account (founder 2026-12-15: "yes submit the welcome message and build it once approved";
 * spec 10 "Welcome message"). Called from the sign-up transaction (`ensureUser` -> `provision`), so it is queued once per
 * account ever (dedupe key `account.welcome:<user id>:<channel>`, UNIQUE) and never for an existing account, a second
 * sign-in or a staff-created account (those never run `provision`).
 *
 * - **A number that already said "STOP NOTIFICATIONS" with no account** starts with the switch off (the digest row moves
 *   into the preference) and gets no welcome.
 * - **WhatsApp** goes only when the admin event switch is on (default off), Meta approved it in the person's language (the
 *   gate in `queueWhatsApp`) and Meta's live category (saved by `wa:templates --status --save`) is UTILITY. Meta changed
 *   `account_welcome` to MARKETING on 2026-12-16: then, and when the category was never saved, it is a marketing message and
 *   goes only to a person who gave the marketing consent (a brand-new account has none, so in practice nobody): fail closed.
 *   The same check runs again at send time (`welcomeStillAllowed`).
 * - **Email** goes only to a verified address, once, behind its own admin switch `notifications.welcome_email` (default off).
 */
export const WELCOME_EVENT = 'account.welcome' as const;
/** The plain welcome (founder 2026-12-16): used when the fuller one cannot be sent. */
export const READY_EVENT = 'account.ready' as const;
/** In order of preference; a new account gets at most one, under one dedupe key. */
const WELCOME_EVENTS = CUSTOMER_WELCOME_ORDER;
/** The customer welcomes with an image header: both carry the key picture. */
const HAS_KEY_IMAGE: ReadonlySet<string> = new Set<WelcomeTemplateKey>([
  'account.welcome_photo',
  'account.ready_photo',
]);

/** Is this outbox template one of the welcome messages? (The dispatcher re-checks only those at send time.) */
export const isWelcomeEvent = (templateKey: string): boolean =>
  WELCOME_TEMPLATE_KEYS.some((e) => e === templateKey);

/** The welcome email may follow a late email verification only this long after sign-up (a new account, not an old one). */
export const WELCOME_EMAIL_WINDOW_DAYS = 7;

/**
 * Is this welcome allowed by the category Meta gave THAT template in THAT language (the live value saved by
 * `wa:templates --status --save`)? Utility: yes. Marketing, or not known (never synced, an older sync, the template missing):
 * only with the person's marketing consent (unknown counts as marketing: fail closed). There is no default and no fallback to
 * the other welcome's category. Used at queue time and again at send time (`welcomeStillAllowed`).
 */
export async function welcomeCategoryAllows(
  tx: Tx,
  userId: string,
  locale: WhatsAppLocale,
  event: WelcomeTemplateKey,
): Promise<boolean> {
  const row = await getGlobalSetting(tx, WHATSAPP_TEMPLATE_STATUS_KEY);
  const parsed = WhatsAppStatusSetting.safeParse(row?.value);
  const category = whatsAppTemplateCategory(parsed.success ? parsed.data.categories : null, event, locale);
  if (category === 'utility') return true;
  return hasMarketingConsent(tx, userId);
}

/** A sign-up counts as just finished only this long after the account row was made (an old account saving a name gets nothing). */
export const WELCOME_SIGNUP_WINDOW_HOURS = 24;

/** What `queueWelcomeAfterSignUp` did, for the caller and the tests. */
export interface WelcomeResult {
  whatsapp: boolean;
  email: boolean;
}

/**
 * Called by `updateProfile` in its transaction when the sign-up's profile step saves the first name (the point where a new
 * customer's sign-up is complete: phone proven, then name, email and password). A person who verified the phone and left has
 * no name and gets nothing. `hadName` is whether the account had a name before this save. The waiting opt-out of a number
 * with no account was already moved into the preference when the account row was made (`adoptNumberOptOut`), so with the
 * switch off `queueWhatsApp` queues nothing and no welcome goes.
 */
export async function queueWelcomeAfterSignUp(
  tx: Tx,
  input: { userId: string; hadName: boolean },
): Promise<WelcomeResult> {
  const none = { whatsapp: false, email: false };
  if (input.hadName) return none;
  const [u] = await tx
    .select({
      phone: users.phone,
      phoneVerifiedAt: users.phoneVerifiedAt,
      language: users.language,
      name: users.name,
      email: users.email,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(users)
    .where(
      and(
        eq(users.id, input.userId),
        eq(users.status, 'active'),
        gt(users.createdAt, sql`now() - make_interval(hours => ${WELCOME_SIGNUP_WINDOW_HOURS})`),
      ),
    )
    .limit(1);
  if (!u?.phone || !u.phoneVerifiedAt) return none;
  const locale: WhatsAppLocale = u.language === 'hi' ? 'hi' : 'en';
  // At most ONE welcome, under one dedupe key, in this order: the fuller picture welcome and the text welcome (Meta counts them as
  // marketing: they go only if Meta approved them as utility or the person gave the marketing consent), then the utility picture
  // welcome, then the plain text one (each: switch on, approved in the language, allowed).
  let whatsapp = false;
  for (const event of WELCOME_EVENTS) {
    if (!(await welcomeCategoryAllows(tx, input.userId, locale, event))) continue;
    whatsapp = await queueWhatsApp(tx, {
      event,
      dedupeKey: `${WELCOME_EVENT}:${input.userId}:whatsapp`,
      to: { userId: input.userId, phone: u.phone, locale },
      // The picture welcome carries which picture (the key); the others have no image header and ignore it.
      payload: {
        name: welcomeName(u.name, locale),
        ...(HAS_KEY_IMAGE.has(event) ? { image: 'key' } : {}),
      },
    });
    if (whatsapp) {
      await recordServerEvent(tx, 'account_welcome_queued', {
        userId: input.userId,
        props: {
          channel: 'whatsapp',
          template: event,
          ...(HAS_KEY_IMAGE.has(event) ? { image: 'key' as const } : {}),
        },
      });
      break;
    }
  }
  const email =
    u.email !== null && u.emailVerifiedAt !== null
      ? await queueWelcomeEmail(tx, { userId: input.userId, language: u.language, name: u.name })
      : false;
  return { whatsapp, email };
}

/** The welcome email: once per account (dedupe), verified address only, own switch (default off). */
async function queueWelcomeEmail(
  tx: Tx,
  a: { userId: string; language: string; name: string | null },
): Promise<boolean> {
  if (!(await globalFlagSetting(tx, 'notifications.welcome_email'))) return false;
  const locale: WhatsAppLocale = a.language === 'hi' ? 'hi' : 'en';
  const queued = await queueEmail(tx, {
    template: 'account_welcome',
    entityId: a.userId,
    version: 1,
    userId: a.userId,
    payload: { name: welcomeName(a.name, locale) },
  });
  if (queued)
    await recordServerEvent(tx, 'account_welcome_queued', { userId: a.userId, props: { channel: 'email' } });
  return queued;
}

/**
 * An email address was verified for the first time shortly after sign-up: the welcome email can go now (the sign-up token
 * rarely carries a verified address). Only for an account created within `WELCOME_EMAIL_WINDOW_DAYS` days; the dedupe key
 * keeps it to one. Older accounts that verify an address later never get it.
 */
export async function queueWelcomeEmailAfterVerification(tx: Tx, userId: string): Promise<boolean> {
  const [u] = await tx
    .select({ language: users.language, name: users.name })
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        gt(users.createdAt, sql`now() - make_interval(days => ${WELCOME_EMAIL_WINDOW_DAYS})`),
      ),
    )
    .limit(1);
  if (!u) return false;
  return queueWelcomeEmail(tx, { userId, language: u.language, name: u.name });
}

/**
 * Send-time re-check for the welcome (the dispatcher calls it for every row, before the Meta call): the live stored category
 * may have changed since the row was queued (Meta recategorised it to MARKETING, 2026-12-16). Not utility and no marketing
 * consent: not sent. The admin event switch and Meta's approval are checked again too (the admin may have switched it off, or Meta
 * paused it, after the row was queued). Any other event: allowed.
 */
export async function welcomeStillAllowed(
  tx: Tx,
  row: { recipientUserId: string | null; locale: string; templateKey: string },
): Promise<boolean> {
  const event = WELCOME_TEMPLATE_KEYS.find((e) => e === row.templateKey);
  if (!event) return true;
  if (row.recipientUserId === null) return false;
  const locale: WhatsAppLocale = row.locale === 'hi' ? 'hi' : 'en';
  if (!(await whatsAppEnabledFor(tx, event, locale))) return false;
  return welcomeCategoryAllows(tx, row.recipientUserId, locale, event);
}

/**
 * The mechanic welcome (founder 2026-12-17): queued by `joinUstaad` in its transaction when a NEW member finishes joining (never a
 * re-join), once ever per account (dedupe key `account.mechanic_welcome:<user>:whatsapp`). The same gates as the customer
 * welcomes: the admin event switch (default off), Meta's approval, the live category (marketing needs the consent), and the
 * account's own WhatsApp switch (`queueWhatsApp`). One body parameter (the first name of the account); the picture alternates
 * between garage and parts by account id, so a retry sends the same one. Never throws into the join: a failure is swallowed in a
 * savepoint (the join matters more than a greeting).
 */
export async function queueMechanicWelcome(tx: Tx, userId: string): Promise<boolean> {
  try {
    return await tx.transaction(async (sp) => {
      const [u] = await sp
        .select({
          phone: users.phone,
          phoneVerifiedAt: users.phoneVerifiedAt,
          language: users.language,
          name: users.name,
        })
        .from(users)
        .where(and(eq(users.id, userId), eq(users.status, 'active')))
        .limit(1);
      if (!u?.phone || !u.phoneVerifiedAt) return false;
      const locale: WhatsAppLocale = u.language === 'hi' ? 'hi' : 'en';
      if (!(await welcomeCategoryAllows(sp, userId, locale, MECHANIC_WELCOME))) return false;
      const image = mechanicWelcomeImage(userId);
      const queued = await queueWhatsApp(sp, {
        event: MECHANIC_WELCOME,
        dedupeKey: `${MECHANIC_WELCOME}:${userId}:whatsapp`,
        to: { userId, phone: u.phone, locale },
        payload: { name: welcomeName(u.name, locale), image },
      });
      if (queued)
        await recordServerEvent(sp, 'account_welcome_queued', {
          userId,
          props: { channel: 'whatsapp', template: MECHANIC_WELCOME, image },
        });
      return queued;
    });
  } catch {
    return false;
  }
}
