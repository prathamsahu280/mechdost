import { and, eq, gt, sql } from 'drizzle-orm';
import { welcomeName } from '@mechdost/shared/account-welcome';
import type { WhatsAppLocale } from '@mechdost/shared/whatsapp';
import { whatsAppTemplateCategory, WhatsAppStatusSetting } from '@mechdost/shared/whatsapp-meta';
import { users } from '../schema';
import { recordServerEvent } from './events';
import { queueEmail } from './email-notifications';
import { getGlobalSetting, WHATSAPP_TEMPLATE_STATUS_KEY } from './notification-admin';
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
 *   gate in `queueWhatsApp`) and Meta's stored category is UTILITY. If Meta recategorised it to MARKETING, or the category
 *   was never saved, it is sent only with the person's marketing consent (a brand-new account has none): fail closed.
 * - **Email** goes only to a verified address, once, behind its own admin switch `notifications.welcome_email` (default off).
 */
export const WELCOME_EVENT = 'account.welcome' as const;

/** The welcome email may follow a late email verification only this long after sign-up (a new account, not an old one). */
export const WELCOME_EMAIL_WINDOW_DAYS = 7;

async function categoryAllows(tx: Tx, userId: string, locale: WhatsAppLocale): Promise<boolean> {
  const row = await getGlobalSetting(tx, WHATSAPP_TEMPLATE_STATUS_KEY);
  const parsed = WhatsAppStatusSetting.safeParse(row?.value);
  const category = whatsAppTemplateCategory(
    parsed.success ? parsed.data.categories : null,
    WELCOME_EVENT,
    locale,
  );
  if (category === 'utility' || category === 'authentication') return true;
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
  let whatsapp = false;
  if (await categoryAllows(tx, input.userId, locale)) {
    whatsapp = await queueWhatsApp(tx, {
      event: WELCOME_EVENT,
      dedupeKey: `${WELCOME_EVENT}:${input.userId}:whatsapp`,
      to: { userId: input.userId, phone: u.phone, locale },
      payload: { name: welcomeName(u.name, locale) },
    });
    if (whatsapp)
      await recordServerEvent(tx, 'account_welcome_queued', {
        userId: input.userId,
        props: { channel: 'whatsapp' },
      });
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
