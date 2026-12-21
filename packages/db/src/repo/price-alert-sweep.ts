import { and, eq, sql } from 'drizzle-orm';
import {
  dropPercentOf,
  inEngagementQuietHours,
  priceDropReached,
  type AlertKind,
} from '@mechdost/shared/engagement';
import { rupees } from '@mechdost/shared/email-phrases';
import { addDays } from '@mechdost/shared/price-history';
import { istDateString } from '@mechdost/shared/time';
import { priceAlertSubscriptions } from '../schema';
import { cityPackPrice } from './catalogue';
import { queueEmail } from './email-notifications';
import {
  claimEngagementStep,
  claimOrRollBack,
  hasEngagementBudget,
  hasPriceAlertsConsent,
  lockPerson,
  setEngagementChannels,
  SWEEP_BUDGET_MS,
} from './engagement';
import { recordServerEvent } from './events';
import { queueNotice } from './notices';
import type { Tx } from './orders';
import { packTitle } from './price-alerts';
import { globalFlagSetting, globalIntSetting } from './settings-admin';
import { num, rowsOf } from './sql-rows';
import { productVisible } from './visibility';
import { queueWhatsApp } from './whatsapp-send';

/**
 * The sender of price-drop and back-in-stock alerts (founder 2026-12-21; spec 10 "Cart reminders and alerts"). One bounded pass per
 * call (the worker runs it hourly): it closes requests past their end date, then looks at the open ones.
 * - Price drop: fires only when the live customer price of that pack in that city is at least the admin percent below the price at the
 *   time of asking (integer paise, `priceDropReached`) AND the latest daily price record (`variant_price_daily`, today or yesterday) is
 *   too, so a drop is never claimed that the history does not show. No history row, no alert.
 * - Back in stock: fires when the pack has a customer price again (it can be ordered).
 * One message per request (the request becomes `fired` in the same conditional UPDATE that claims it), through the bell and push, then one
 * of email (verified address) or WhatsApp (only with an approved template; the consent is the request itself). Stops when the
 * consent is withdrawn. Shares the weekly budget and the quiet hours of cart reminders (`engagement.ts`); a held-back alert stays open
 * and goes at the next pass with room.
 */
export interface AlertSweepResult {
  skipped: 'off' | 'quiet' | null;
  expired: number;
  checked: number;
  sent: number;
  emails: number;
  whatsapps: number;
  capped: number;
  noHistory: number;
  noConsent: number;
  noChannel: number;
  stoppedEarly: boolean;
}

const EMPTY: AlertSweepResult = {
  skipped: null,
  expired: 0,
  checked: 0,
  sent: 0,
  emails: 0,
  whatsapps: 0,
  capped: 0,
  noHistory: 0,
  noConsent: 0,
  noChannel: 0,
  stoppedEarly: false,
};

interface Open {
  id: string;
  userId: string;
  variantId: string;
  cityId: string;
  kind: AlertKind;
  basePaise: number | null;
  language: string;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
}

async function expireDue(db: Tx, now: Date): Promise<number> {
  const rows = await db
    .update(priceAlertSubscriptions)
    .set({ status: 'expired' })
    .where(
      and(
        eq(priceAlertSubscriptions.status, 'active'),
        sql`${priceAlertSubscriptions.expiresAt} <= ${now.toISOString()}::timestamptz`,
      ),
    )
    .returning({
      id: priceAlertSubscriptions.id,
      userId: priceAlertSubscriptions.userId,
      kind: priceAlertSubscriptions.kind,
    });
  for (const r of rows)
    await recordServerEvent(db, 'price_alert_cancelled', {
      userId: r.userId,
      props: { alertId: r.id, kind: r.kind as AlertKind, by: 'expiry' },
    });
  return rows.length;
}

/** The position in the visit order. `at` is the database's own text of `updated_at` (microseconds): a JS Date would cut it to milliseconds. */
interface Cursor {
  at: string;
  id: string;
}

/**
 * The open requests, least recently visited first (`updated_at`, which the sweep refreshes on every visit: no extra column), so a
 * long list is covered over successive runs instead of always restarting at the same rows.
 */
async function openAfter(
  db: Tx,
  cursor: Cursor | null,
  batch: number,
): Promise<(Open & { updatedAtText: string })[]> {
  const rows = rowsOf<{
    id: string;
    updated_at_text: string;
    user_id: string;
    variant_id: string;
    city_id: string;
    kind: string;
    base: unknown;
    language: string;
    email: string | null;
    email_verified_at: Date | null;
    phone: string | null;
    phone_verified_at: Date | null;
  }>(
    await db.execute(sql`
      select a.id, a.updated_at::text as updated_at_text, a.user_id, a.variant_id, a.city_id, a.kind, a.base_price_paise as base, u.language, u.email,
        u.email_verified_at, u.phone, u.phone_verified_at
      from price_alert_subscriptions a join users u on u.id = a.user_id and u.status = 'active' and u.deleted_at is null
      where a.status = 'active'
        and (${cursor === null}::boolean or (a.updated_at, a.id) > (${cursor?.at ?? '1970-01-01 00:00:00+00'}::timestamptz, ${cursor?.id ?? '00000000-0000-0000-0000-000000000000'}::uuid))
      order by a.updated_at, a.id limit ${batch}`),
  );
  return rows.map((r) => ({
    id: r.id,
    updatedAtText: r.updated_at_text,
    userId: r.user_id,
    variantId: r.variant_id,
    cityId: r.city_id,
    kind: r.kind as AlertKind,
    basePaise: r.base === null ? null : num(r.base),
    language: r.language,
    email: r.email,
    emailVerified: r.email_verified_at !== null,
    phone: r.phone,
    phoneVerified: r.phone_verified_at !== null,
  }));
}

/** The lowest recorded customer price of the last two IST days (null = no record: nothing can be confirmed). */
async function latestRecordedPaise(
  db: Tx,
  variantId: string,
  cityId: string,
  now: Date,
): Promise<number | null> {
  const today = istDateString(now);
  const [row] = rowsOf<{ p: unknown }>(
    await db.execute(sql`
      select min_price_paise as p from variant_price_daily
      where variant_id = ${variantId}::uuid and city_id = ${cityId}::uuid and min_price_paise is not null
        and day >= ${addDays(today, -1)}::date and day <= ${today}::date
      order by day desc limit 1`),
  );
  return row ? num(row.p) : null;
}

async function packRow(db: Tx, variantId: string) {
  const [row] = rowsOf<{
    sku: string;
    slug: string;
    name: string;
    name_hi: string | null;
    brand: string;
    options: Record<string, unknown> | null;
    sizes: unknown;
  }>(
    await db.execute(sql`
      select v.sku, p.slug, p.name, p.name_hi, b.name as brand, v.options,
        (select count(*) from product_variants v2 where v2.product_id = p.id and v2.status = 'active') as sizes
      from product_variants v join products p on p.id = v.product_id join brands b on b.id = p.brand_id
      where v.id = ${variantId}::uuid and v.status = 'active' and ${productVisible('p')}`),
  );
  return row ?? null;
}

/** Sends one alert whose condition holds. Runs in the caller's transaction after the person is locked. */
async function fire(tx: Tx, a: Open, current: number, now: Date, result: AlertSweepResult): Promise<void> {
  if (!(await lockPerson(tx, a.userId))) return;
  if (!(await hasPriceAlertsConsent(tx, a.userId))) {
    // Consent withdrawn (or never recorded): the request ends, nothing is sent.
    const closed = await tx
      .update(priceAlertSubscriptions)
      .set({ status: 'cancelled', cancelledAt: now })
      .where(and(eq(priceAlertSubscriptions.id, a.id), eq(priceAlertSubscriptions.status, 'active')))
      .returning({ id: priceAlertSubscriptions.id });
    if (closed.length > 0) {
      result.noConsent += 1;
      await recordServerEvent(tx, 'price_alert_cancelled', {
        userId: a.userId,
        props: { alertId: a.id, kind: a.kind, by: 'stop_all' },
      });
    }
    return;
  }
  if (!(await hasEngagementBudget(tx, a.userId, now))) {
    result.capped += 1;
    return;
  }
  const pack = await packRow(tx, a.variantId);
  if (!pack) return;
  // Claim the request (one conditional UPDATE), then the step, in a savepoint: when no channel takes the message (bell capped or off,
  // no verified email, no WhatsApp) the claim is rolled back and the request stays open for the next pass (bounded by its end date and
  // the weekly budget), instead of being spent without a message.
  const sent = await claimOrRollBack(tx, (sp) => claimAndQueue(sp, a, pack, current, now, result));
  if (!sent) result.noChannel += 1;
}

async function claimAndQueue(
  tx: Tx,
  a: Open,
  pack: NonNullable<Awaited<ReturnType<typeof packRow>>>,
  current: number,
  now: Date,
  result: AlertSweepResult,
): Promise<boolean> {
  const claimed = await tx
    .update(priceAlertSubscriptions)
    .set({
      status: 'fired',
      firedAt: now,
      firedPricePaise: current,
    })
    .where(and(eq(priceAlertSubscriptions.id, a.id), eq(priceAlertSubscriptions.status, 'active')))
    .returning({ id: priceAlertSubscriptions.id });
  if (claimed.length === 0) return true;
  const dedupeKey = `alert:${a.id}:1`;
  if (!(await claimEngagementStep(tx, { dedupeKey, userId: a.userId, kind: a.kind, refId: a.id, step: 1 })))
    return true;
  const locale = a.language === 'hi' ? 'hi' : 'en';
  const kind = a.kind === 'price_drop' ? ('alert.price_drop' as const) : ('alert.back_in_stock' as const);
  const campaign = a.kind === 'price_drop' ? 'price_alert' : 'stock_alert';
  const title = (l: 'en' | 'hi') => packTitle(pack, l);
  const channels: string[] = [];
  const wrote = await queueNotice(tx, {
    kind,
    userId: a.userId,
    entityId: a.id,
    version: 1,
    params: (l) => ({ product: title(l) }),
    linkParams: { slug: pack.slug, campaign },
  });
  if (wrote) channels.push('in_app');
  const mailed = a.emailVerified
    ? await queueEmail(tx, {
        template: a.kind === 'price_drop' ? 'alert_price_drop' : 'alert_back_in_stock',
        entityId: a.id,
        version: 1,
        userId: a.userId,
        payload: (l): Record<string, string> =>
          a.kind === 'price_drop'
            ? { product: title(l), was: rupees(a.basePaise ?? 0), now: rupees(current), slug: pack.slug }
            : { product: title(l), slug: pack.slug },
      })
    : false;
  if (mailed) channels.push('email');
  else if (
    a.phone &&
    a.phoneVerified &&
    (await queueWhatsApp(tx, {
      event: kind,
      dedupeKey: `${kind}:${a.id}:1:whatsapp`,
      to: { userId: a.userId, phone: a.phone, locale },
      payload: { product: title(locale), slug: pack.slug },
    }))
  )
    channels.push('whatsapp');
  if (channels.length === 0) return false;
  await setEngagementChannels(tx, dedupeKey, channels);
  result.sent += 1;
  if (mailed) result.emails += 1;
  if (channels.includes('whatsapp')) result.whatsapps += 1;
  await recordServerEvent(tx, 'price_alert_sent', {
    userId: a.userId,
    props: {
      alertId: a.id,
      kind: a.kind,
      variantId: a.variantId,
      channels,
      dropPercent:
        a.kind === 'price_drop' && a.basePaise !== null ? dropPercentOf(a.basePaise, current) : null,
    },
  });
  return true;
}

export async function runPriceAlertSweep(
  db: Tx,
  opts: { now?: Date; batch?: number; maxBatches?: number; budgetMs?: number; clock?: () => number } = {},
): Promise<AlertSweepResult> {
  const now = opts.now ?? new Date();
  const clock = opts.clock ?? Date.now;
  const deadline = clock() + (opts.budgetMs ?? SWEEP_BUDGET_MS);
  const result: AlertSweepResult = { ...EMPTY };
  if (!(await globalFlagSetting(db, 'notifications.price_alerts_enabled')))
    return { ...result, skipped: 'off' };
  // Ending old requests is housekeeping, not a message: it runs at night too.
  result.expired = await expireDue(db, now);
  if (inEngagementQuietHours(now)) return { ...result, skipped: 'quiet' };
  const percent = await globalIntSetting(db, 'notifications.price_alert_drop_percent');
  const priceOf = new Map<string, number | null>();
  const recordOf = new Map<string, number | null>();
  const batch = opts.batch ?? 200;
  const visited: string[] = [];
  let cursor: Cursor | null = null;
  try {
    outer: for (let i = 0; i < (opts.maxBatches ?? 10); i += 1) {
      const page = await openAfter(db, cursor, batch);
      for (const a of page) {
        if (clock() >= deadline) {
          result.stoppedEarly = true;
          break outer;
        }
        cursor = { at: a.updatedAtText, id: a.id };
        visited.push(a.id);
        result.checked += 1;
        const key = `${a.variantId}|${a.cityId}`;
        if (!priceOf.has(key)) priceOf.set(key, await cityPackPrice(db, a.cityId, a.variantId));
        const current = priceOf.get(key) ?? null;
        if (current === null) continue;
        if (a.kind === 'price_drop') {
          if (a.basePaise === null || !priceDropReached(a.basePaise, current, percent)) continue;
          if (!recordOf.has(key))
            recordOf.set(key, await latestRecordedPaise(db, a.variantId, a.cityId, now));
          const recorded = recordOf.get(key) ?? null;
          if (recorded === null) {
            result.noHistory += 1;
            continue;
          }
          if (!priceDropReached(a.basePaise, recorded, percent)) continue;
        }
        await db.transaction((tx) => fire(tx, a, current, now, result));
      }
      if (page.length < batch) break;
    }
  } finally {
    // Visited requests go to the back of the line (still-open ones only: a fired or cancelled row is left alone).
    if (visited.length > 0)
      await db.execute(sql`
        update price_alert_subscriptions set updated_at = clock_timestamp()
        where status = 'active' and id in (${sql.join(
          visited.map((v) => sql`${v}::uuid`),
          sql`, `,
        )})`);
  }
  return result;
}
