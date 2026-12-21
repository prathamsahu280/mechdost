import { sql } from 'drizzle-orm';
import {
  CART_REMINDER_WINDOW_HOURS,
  cartStepDue,
  inEngagementQuietHours,
  moreItemsPhrase,
} from '@mechdost/shared/engagement';
import { rupees } from '@mechdost/shared/email-phrases';
import { queueEmail } from './email-notifications';
import {
  cartRemindersOn,
  claimEngagementStep,
  claimOrRollBack,
  hasEngagementBudget,
  lockPerson,
  personCityId,
  SWEEP_BUDGET_MS,
  setEngagementChannels,
} from './engagement';
import { cityPackPrice } from './catalogue';
import { recordServerEvent } from './events';
import { hasMarketingConsent, promotionsAllowed, queueNotice } from './notices';
import type { Tx } from './orders';
import { packTitle } from './price-alerts';
import { globalFlagSetting, globalIntSetting } from './settings-admin';
import { rowsOf } from './sql-rows';
import { queueWhatsApp } from './whatsapp-send';

/**
 * Cart reminders (founder 2026-12-21; spec 10 "Cart reminders and alerts"; research `growth-conversion-loops.md` D1). A signed-in
 * customer who left items in the saved cart and has placed no order since gets AT MOST two reminders per abandoned cart:
 * 1. after `notifications.cart_reminder_first_hours` (3 h): the bell and, with a device and push on, a push;
 * 2. after `notifications.cart_reminder_second_hours` (24 h): an email to a verified address, or, only if there is none, a WhatsApp
 *    message to a person with the marketing consent (admin switch, default off; never both for one step). No second bell.
 * Rules, all here: never between 21:00 and 09:00 IST (the step waits for 09:00); nothing once the cart is emptied or an order is
 * placed (an ordered line leaves the cart in the order's transaction); the person's own switch; the shared weekly budget
 * (`engagement.ts`); no more than `cart_reminder_max`; a cart untouched for a week is let go. A change to the cart starts a new
 * episode (the dedupe key carries the cart's last-change second), and the weekly budget bounds how often. Content: the real lines
 * with today's prices, no discount, no timer, no stock claim. The bell names items only (lock-screen rule); the email has prices.
 * Sends go through the outbox in the same transaction as the claim, so a retry or a second worker sends once.
 */
const HOUR_MS = 3_600_000;

export interface CartSweepResult {
  skipped: 'off' | 'quiet' | null;
  carts: number;
  sent: number;
  emails: number;
  whatsapps: number;
  capped: number;
  noChannel: number;
  stoppedEarly: boolean;
}

const EMPTY: CartSweepResult = {
  skipped: null,
  carts: 0,
  sent: 0,
  emails: 0,
  whatsapps: 0,
  capped: 0,
  noChannel: 0,
  stoppedEarly: false,
};

interface Candidate {
  id: string;
  userId: string;
  updatedAt: Date;
  /** The database's own text of `updated_at` (microseconds), used only to continue the paging. */
  updatedAtText: string;
  language: string;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
}

async function candidates(
  tx: Tx,
  input: {
    from: Date;
    to: Date;
    after: { at: string; id: string } | null;
    batch: number;
    max: number;
    email: boolean;
    whatsapp: boolean;
  },
): Promise<Candidate[]> {
  const after = input.after;
  const rows = rowsOf<{
    id: string;
    user_id: string;
    updated_at: Date | string;
    updated_at_text: string;
    language: string;
    email: string | null;
    email_verified_at: Date | null;
    phone: string | null;
    phone_verified_at: Date | null;
  }>(
    await tx.execute(sql`
      select c.id, c.user_id, c.updated_at, c.updated_at::text as updated_at_text, u.language, u.email, u.email_verified_at, u.phone, u.phone_verified_at
      from carts c join users u on u.id = c.user_id and u.status = 'active' and u.deleted_at is null
      where c.status = 'active' and c.updated_at <= ${input.to.toISOString()}::timestamptz and c.updated_at >= ${input.from.toISOString()}::timestamptz
        and (${after === null}::boolean or (c.updated_at, c.id) > (${after?.at ?? '1970-01-01 00:00:00+00'}::timestamptz, ${after?.id ?? '00000000-0000-0000-0000-000000000000'}::uuid))
        and exists (select 1 from cart_items ci where ci.cart_id = c.id)
        and coalesce((select m.granted from consents m where m.user_id = c.user_id and m.purpose = 'marketing'
                      order by m.created_at desc, m.id desc limit 1), false)
        and (select count(*) from engagement_sends es
             where es.ref_id = c.id and es.kind = 'cart_reminder' and es.sent_at >= c.updated_at) < ${input.max}
        -- Only people who can receive the step that is due (else the step would roll back and be retried every pass, crowding out
        -- newer carts): the promotional bell switch must be on for either step; the second step also needs a verified email, or a
        -- verified phone with the WhatsApp step on (the marketing consent is already required above).
        and not exists (select 1 from notification_preferences np where np.user_id = c.user_id and np.channel = 'inapp'
                        and np.category = 'cart_reminders' and np.enabled = false)
        and exists (select 1 from notification_preferences np where np.user_id = c.user_id and np.channel = 'inapp'
                    and np.category = 'promotional' and np.enabled = true)
        and ((select count(*) from engagement_sends es
              where es.ref_id = c.id and es.kind = 'cart_reminder' and es.sent_at >= c.updated_at) = 0
             or (${input.email}::boolean and u.email_verified_at is not null)
             or (${input.whatsapp}::boolean and u.phone is not null and u.phone_verified_at is not null))
        and not exists (select 1 from orders o where o.user_id = c.user_id and o.placed_at > c.updated_at)
      order by c.updated_at, c.id
      limit ${input.batch}`),
  );
  return rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    updatedAt: new Date(r.updated_at),
    updatedAtText: r.updated_at_text,
    language: r.language,
    email: r.email,
    emailVerified: r.email_verified_at !== null,
    phone: r.phone,
    phoneVerified: r.phone_verified_at !== null,
  }));
}

interface PricedLine {
  titleEn: string;
  titleHi: string;
  qty: number;
  unitPaise: number;
}

/** The cart's lines that can be bought now in the person's city, with today's price (lines nobody sells are left out). */
async function pricedLines(tx: Tx, cartId: string, cityId: string): Promise<PricedLine[]> {
  const rows = rowsOf<{
    variant_id: string;
    qty: number;
    name: string;
    name_hi: string | null;
    brand: string;
    options: Record<string, unknown> | null;
    sizes: unknown;
  }>(
    await tx.execute(sql`
      select v.id as variant_id, ci.qty, p.name, p.name_hi, b.name as brand, v.options,
        (select count(*) from product_variants v2 where v2.product_id = p.id and v2.status = 'active') as sizes
      from cart_items ci join product_variants v on v.id = ci.variant_id join products p on p.id = v.product_id
        join brands b on b.id = p.brand_id
      where ci.cart_id = ${cartId}::uuid order by ci.created_at, v.sku`),
  );
  const out: PricedLine[] = [];
  for (const r of rows) {
    const unit = await cityPackPrice(tx, cityId, r.variant_id);
    if (unit === null) continue;
    out.push({ titleEn: packTitle(r, 'en'), titleHi: packTitle(r, 'hi'), qty: r.qty, unitPaise: unit });
  }
  return out;
}

const EMAIL_LINES_MAX = 8;

function emailLines(lines: PricedLine[], locale: 'en' | 'hi'): string {
  const shown = lines.slice(0, EMAIL_LINES_MAX).map((l) => {
    const title = locale === 'hi' ? l.titleHi : l.titleEn;
    return `• ${title} × ${String(l.qty)}: ${rupees(l.unitPaise * l.qty)}`;
  });
  const rest = lines.length - shown.length;
  if (rest > 0) shown.push(locale === 'hi' ? `… और ${String(rest)} सामान` : `… and ${String(rest)} more`);
  return shown.join('\n');
}

/** One cart: sends what is due, in the caller's transaction. */
async function remindCart(tx: Tx, c: Candidate, now: Date, result: CartSweepResult): Promise<void> {
  if (!(await lockPerson(tx, c.userId))) return;
  const [first, second, max] = await Promise.all([
    globalIntSetting(tx, 'notifications.cart_reminder_first_hours'),
    globalIntSetting(tx, 'notifications.cart_reminder_second_hours'),
    globalIntSetting(tx, 'notifications.cart_reminder_max'),
  ]);
  const prior = rowsOf<{ sent_at: Date | string }>(
    await tx.execute(sql`
      select sent_at from engagement_sends
      where ref_id = ${c.id}::uuid and kind = 'cart_reminder' and sent_at >= ${c.updatedAt.toISOString()}::timestamptz
      order by sent_at desc`),
  );
  const step = cartStepDue({
    ageHours: (now.getTime() - c.updatedAt.getTime()) / HOUR_MS,
    sent: prior.length,
    first,
    second,
    max,
    windowHours: CART_REMINDER_WINDOW_HOURS,
  });
  if (step === null) return;
  // The second step waits a few hours after the first even if the first was held back (budget, quiet hours).
  const last = prior[0];
  if (
    step === 2 &&
    last &&
    now.getTime() - new Date(last.sent_at).getTime() < Math.max(second - first, 6) * HOUR_MS
  )
    return;
  if (!(await cartRemindersOn(tx, c.userId))) return;
  // Promotional: nothing goes without the marketing consent and the promotional switch (the bell and push, the email and the WhatsApp
  // step are each checked again where they are queued).
  if (!(await promotionsAllowed(tx, c.userId))) return;
  if (!(await hasEngagementBudget(tx, c.userId, now))) {
    result.capped += 1;
    return;
  }
  const cityId = await personCityId(tx, c.userId);
  if (cityId === null) return;
  const lines = await pricedLines(tx, c.id, cityId);
  if (lines.length === 0) return;
  const epoch = Math.floor(c.updatedAt.getTime() / 1000);
  // Claim and queue in a savepoint: if no channel takes the message (promo cap, no verified email, no WhatsApp) the claim is rolled
  // back and the step stays due for the next pass (bounded by the cart window and the weekly budget), not spent without a message.
  const sent = await claimOrRollBack(tx, (sp) => claimAndQueue(sp, c, step, lines, epoch, result));
  if (!sent) result.noChannel += 1;
}

async function claimAndQueue(
  tx: Tx,
  c: Candidate,
  step: 1 | 2,
  lines: PricedLine[],
  epoch: number,
  result: CartSweepResult,
): Promise<boolean> {
  const dedupeKey = `cart_reminder:${c.id}:${String(epoch)}:${String(step)}`;
  if (
    !(await claimEngagementStep(tx, {
      dedupeKey,
      userId: c.userId,
      kind: 'cart_reminder',
      refId: c.id,
      step,
    }))
  )
    return true;
  const locale = c.language === 'hi' ? 'hi' : 'en';
  const channels: string[] = [];
  if (step === 1) {
    const names = (l: 'en' | 'hi') =>
      moreItemsPhrase(l, (l === 'hi' ? lines[0]?.titleHi : lines[0]?.titleEn) ?? '', lines.length - 1);
    const wrote = await queueNotice(tx, {
      kind: 'cart.reminder',
      userId: c.userId,
      entityId: c.id,
      version: `${String(epoch)}:1`,
      params: (l) => ({ names: names(l) }),
    });
    if (wrote) channels.push('in_app');
  } else {
    const total = rupees(lines.reduce((sum, l) => sum + l.unitPaise * l.qty, 0));
    const mailed =
      c.emailVerified && (await globalFlagSetting(tx, 'notifications.cart_reminder_email_enabled'))
        ? await queueEmail(tx, {
            template: 'cart_reminder',
            entityId: c.id,
            version: `${String(epoch)}:2`,
            userId: c.userId,
            payload: (l) => ({ items: emailLines(lines, l), total }),
          })
        : false;
    if (mailed) channels.push('email');
    else if (
      c.phone &&
      c.phoneVerified &&
      (await globalFlagSetting(tx, 'notifications.cart_reminder_whatsapp_enabled')) &&
      (await hasMarketingConsent(tx, c.userId)) &&
      (await queueWhatsApp(tx, {
        event: 'cart.reminder',
        dedupeKey: `cart.reminder:${c.id}:${String(epoch)}:2:whatsapp`,
        to: { userId: c.userId, phone: c.phone, locale },
        payload: { count: lines.length },
      }))
    )
      channels.push('whatsapp');
  }
  if (channels.length === 0) return false;
  await setEngagementChannels(tx, dedupeKey, channels);
  result.sent += 1;
  if (channels.includes('email')) result.emails += 1;
  if (channels.includes('whatsapp')) result.whatsapps += 1;
  await recordServerEvent(tx, 'cart_reminder_sent', {
    userId: c.userId,
    props: { cartId: c.id, step, channels, lines: lines.length },
  });
  return true;
}

/**
 * One bounded pass (the worker calls it hourly; each cart is its own transaction). It does nothing at night, and nothing when
 * the admin switch is off.
 */
export async function runCartReminderSweep(
  db: Tx,
  opts: { now?: Date; batch?: number; maxBatches?: number; budgetMs?: number; clock?: () => number } = {},
): Promise<CartSweepResult> {
  const now = opts.now ?? new Date();
  const clock = opts.clock ?? Date.now;
  const deadline = clock() + (opts.budgetMs ?? SWEEP_BUDGET_MS);
  const result: CartSweepResult = { ...EMPTY };
  if (!(await globalFlagSetting(db, 'notifications.cart_reminders_enabled')))
    return { ...result, skipped: 'off' };
  if (inEngagementQuietHours(now)) return { ...result, skipped: 'quiet' };
  const first = await globalIntSetting(db, 'notifications.cart_reminder_first_hours');
  const max = await globalIntSetting(db, 'notifications.cart_reminder_max');
  const batch = opts.batch ?? 100;
  let after: { at: string; id: string } | null = null;
  const email = await globalFlagSetting(db, 'notifications.cart_reminder_email_enabled');
  const whatsapp = await globalFlagSetting(db, 'notifications.cart_reminder_whatsapp_enabled');
  for (let i = 0; i < (opts.maxBatches ?? 10); i += 1) {
    const page = await candidates(db, {
      from: new Date(now.getTime() - CART_REMINDER_WINDOW_HOURS * HOUR_MS),
      to: new Date(now.getTime() - first * HOUR_MS),
      after,
      batch,
      max,
      email,
      whatsapp,
    });
    for (const c of page) {
      if (clock() >= deadline) {
        result.stoppedEarly = true;
        return result;
      }
      await db.transaction((tx) => remindCart(tx, c, now, result));
      result.carts += 1;
      after = { at: c.updatedAtText, id: c.id };
    }
    if (page.length < batch) break;
  }
  return result;
}
