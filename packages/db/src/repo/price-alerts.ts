import { and, eq, sql } from 'drizzle-orm';
import {
  PRICE_ALERTS_CONSENT_PURPOSE,
  PRICE_ALERTS_NOTICE_VERSION,
  type Alert,
  type AlertCreateBody,
  type AlertKind,
  type AlertList,
  type AlertState,
} from '@mechdost/shared/engagement';
import { variantLabel } from '@mechdost/shared/variants';
import { consents, priceAlertSubscriptions, type PriceAlertRow } from '../schema';
import { cityPackPrice } from './catalogue';
import { cartRemindersOn, hasPriceAlertsConsent, reviewRequestsOn } from './engagement';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from './errors';
import { recordServerEvent } from './events';
import { localized } from './localized';
import type { Tx } from './orders';
import { cityIdByCode, globalFlagSetting, globalIntSetting } from './settings-admin';
import { num, rowsOf } from './sql-rows';
import { productVisible } from './visibility';
import { productFullName } from '@mechdost/shared/product-name';

/**
 * Price-drop and back-in-stock alerts (founder 2026-12-21; spec 10 "Cart reminders and alerts"). A signed-in customer with a
 * verified phone or email asks, on a product page, to be told once when ONE pack in ONE city gets at least the admin percent
 * cheaper than it is now, or can be ordered again. Asking is the person's own explicit request: it records the narrow consent
 * purpose `price_alerts` (append-only `consents` row with the wording version and the source), and withdrawing it (Account →
 * Alerts, "Stop all alerts") cancels every open request. A request ends by itself after the admin number of days. Own data only:
 * the user id is the session's and another person's alert id is a 404. The sender is `price-alert-sweep.ts`.
 */
export type { PriceAlertRow };

type Locale = 'en' | 'hi';

interface PackRow {
  id: string;
  sku: string;
  slug: string;
  name: string;
  name_hi: string | null;
  brand: string;
  options: Record<string, unknown> | null;
  sizes: unknown;
}

/** One active, visible pack by SKU (404 otherwise). */
async function packBySku(tx: Tx, sku: string): Promise<PackRow> {
  const [row] = rowsOf<PackRow>(
    await tx.execute(sql`
      select v.id, v.sku, p.slug, p.name, p.name_hi, b.name as brand, v.options,
        (select count(*) from product_variants v2 where v2.product_id = p.id and v2.status = 'active') as sizes
      from product_variants v join products p on p.id = v.product_id join brands b on b.id = p.brand_id
      where v.sku = ${sku} and v.status = 'active' and ${productVisible('p')}`),
  );
  if (!row) throw new NotFoundError('Product not found');
  return row;
}

/** "Brand Name · size" in the person's language (the size only when the product has several). */
export function packTitle(
  r: Pick<PackRow, 'name' | 'name_hi' | 'brand' | 'options' | 'sizes'>,
  locale: Locale,
): string {
  const size = Number(r.sizes) > 1 ? variantLabel(r.options ?? {}) : '';
  const base = productFullName(r.brand, localized(r.name, r.name_hi, locale));
  return size ? `${base} · ${size}` : base;
}

/** What the product page / alert page needs: the pack, its price in this city now and which kind of alert makes sense. */
export async function getAlertState(
  db: Tx,
  input: { sku: string; cityCode: string; locale: Locale; userId?: string | null },
): Promise<AlertState> {
  const enabled = await globalFlagSetting(db, 'notifications.price_alerts_enabled');
  const pack = await packBySku(db, input.sku);
  const cityId = await cityIdByCode(db, input.cityCode);
  const price = await cityPackPrice(db, cityId, pack.id);
  const kind: AlertKind = price === null ? 'back_in_stock' : 'price_drop';
  let active = false;
  if (input.userId) {
    const [row] = await db
      .select({ id: priceAlertSubscriptions.id })
      .from(priceAlertSubscriptions)
      .where(
        and(
          eq(priceAlertSubscriptions.userId, input.userId),
          eq(priceAlertSubscriptions.variantId, pack.id),
          eq(priceAlertSubscriptions.cityId, cityId),
          eq(priceAlertSubscriptions.kind, kind),
          eq(priceAlertSubscriptions.status, 'active'),
        ),
      )
      .limit(1);
    active = row !== undefined;
  }
  return {
    enabled,
    kind,
    active,
    currentPricePaise: price,
    name: packTitle(pack, input.locale),
    brand: pack.brand,
    slug: pack.slug,
    dropPercent: await globalIntSetting(db, 'notifications.price_alert_drop_percent'),
  };
}

function toDto(r: PriceAlertRow, pack: { sku: string; slug: string; title: string; brand: string }): Alert {
  return {
    id: r.id,
    kind: r.kind as AlertKind,
    status: r.status as Alert['status'],
    sku: pack.sku,
    slug: pack.slug,
    name: pack.title,
    brand: pack.brand,
    basePricePaise: r.basePricePaise,
    createdAt: r.createdAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
    firedAt: r.firedAt?.toISOString() ?? null,
  };
}

/** Writes the consent row for the purpose when the person's latest answer is not already "granted". */
async function grantConsent(tx: Tx, userId: string, source: string): Promise<void> {
  if (await hasPriceAlertsConsent(tx, userId)) return;
  await tx.insert(consents).values({
    userId,
    purpose: PRICE_ALERTS_CONSENT_PURPOSE,
    granted: true,
    noticeVersion: PRICE_ALERTS_NOTICE_VERSION,
    source,
  });
  await recordServerEvent(tx, 'consent_changed', {
    userId,
    props: { purpose: 'price_alerts', granted: true, noticeVersion: PRICE_ALERTS_NOTICE_VERSION },
  });
}

/**
 * Asks to be told. Idempotent: the same open request again returns it. A price alert needs a price today (the base to beat); a
 * back-in-stock alert needs the pack to be unavailable today (else 409 `ALREADY_AVAILABLE`, nothing to wait for).
 */
export async function createAlert(
  db: Tx,
  input: Omit<AlertCreateBody, 'city'> & { userId: string; cityCode: string; locale: Locale },
  now: Date = new Date(),
): Promise<Alert> {
  if (!(await globalFlagSetting(db, 'notifications.price_alerts_enabled')))
    throw new ForbiddenError('Alerts are switched off', 'ALERTS_OFF');
  const cityId = await cityIdByCode(db, input.cityCode);
  return db.transaction(async (tx) => {
    const [user] = rowsOf<{ ok: boolean }>(
      await tx.execute(sql`select (phone_verified_at is not null or email_verified_at is not null) as ok
        from users where id = ${input.userId}::uuid and deleted_at is null and status = 'active' for update`),
    );
    if (!user) throw new NotFoundError('Account not found');
    if (!user.ok) throw new ForbiddenError('Verify your phone or email first', 'CONTACT_NOT_VERIFIED');
    const pack = await packBySku(tx, input.sku);
    const price = await cityPackPrice(tx, cityId, pack.id);
    if (input.kind === 'price_drop' && price === null)
      throw new ConflictError('This pack has no price to watch right now', 'NO_PRICE');
    if (input.kind === 'back_in_stock' && price !== null)
      throw new ConflictError('This pack can be ordered now', 'ALREADY_AVAILABLE');
    const meta = { sku: pack.sku, slug: pack.slug, title: packTitle(pack, input.locale), brand: pack.brand };
    const [existing] = await tx
      .select()
      .from(priceAlertSubscriptions)
      .where(
        and(
          eq(priceAlertSubscriptions.userId, input.userId),
          eq(priceAlertSubscriptions.variantId, pack.id),
          eq(priceAlertSubscriptions.cityId, cityId),
          eq(priceAlertSubscriptions.kind, input.kind),
          eq(priceAlertSubscriptions.status, 'active'),
        ),
      )
      .limit(1);
    if (existing) return toDto(existing, meta);
    const [open] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(priceAlertSubscriptions)
      .where(
        and(eq(priceAlertSubscriptions.userId, input.userId), eq(priceAlertSubscriptions.status, 'active')),
      );
    if ((open?.n ?? 0) >= (await globalIntSetting(tx, 'notifications.price_alert_max_per_person')))
      throw new ValidationError('You already have the most alerts allowed', 'ALERT_LIMIT');
    await grantConsent(tx, input.userId, input.source);
    const days = await globalIntSetting(tx, 'notifications.price_alert_expiry_days');
    const [row] = await tx
      .insert(priceAlertSubscriptions)
      .values({
        userId: input.userId,
        variantId: pack.id,
        cityId,
        kind: input.kind,
        basePricePaise: input.kind === 'price_drop' ? price : null,
        source: input.source,
        noticeVersion: PRICE_ALERTS_NOTICE_VERSION,
        expiresAt: new Date(now.getTime() + days * 86_400_000),
      })
      .returning();
    if (!row) throw new Error('alert insert returned no row');
    await recordServerEvent(tx, 'price_alert_subscribed', {
      userId: input.userId,
      props: { alertId: row.id, kind: input.kind, variantId: pack.id, source: input.source },
    });
    return toDto(row, meta);
  });
}

/** The person's alerts: open ones first, then what fired in the last 30 days. */
export async function listMyAlerts(
  db: Tx,
  userId: string,
  locale: Locale,
  now: Date = new Date(),
): Promise<AlertList> {
  const rows = rowsOf<
    PackRow & {
      alert_id: string;
      kind: string;
      status: string;
      base: unknown;
      created_at: Date | string;
      expires_at: Date | string;
      fired_at: Date | string | null;
    }
  >(
    await db.execute(sql`
      select a.id as alert_id, a.kind, a.status, a.base_price_paise as base, a.created_at, a.expires_at, a.fired_at,
        v.sku, p.slug, p.name, p.name_hi, b.name as brand, v.options,
        (select count(*) from product_variants v2 where v2.product_id = p.id and v2.status = 'active') as sizes
      from price_alert_subscriptions a
      join product_variants v on v.id = a.variant_id join products p on p.id = v.product_id join brands b on b.id = p.brand_id
      where a.user_id = ${userId}::uuid
        and (a.status = 'active' or (a.status = 'fired' and a.fired_at > ${new Date(now.getTime() - 30 * 86_400_000).toISOString()}::timestamptz))
      order by (a.status = 'active') desc, a.created_at desc, a.id
      limit 100`),
  );
  const iso = (d: Date | string) => new Date(d).toISOString();
  return {
    consent: await hasPriceAlertsConsent(db, userId),
    cartReminders: await cartRemindersOn(db, userId),
    reviewRequests: await reviewRequestsOn(db, userId),
    alerts: rows.map((r) => ({
      id: r.alert_id,
      kind: r.kind as AlertKind,
      status: r.status as Alert['status'],
      sku: r.sku,
      slug: r.slug,
      name: packTitle(r, locale),
      brand: r.brand,
      basePricePaise: r.base === null ? null : num(r.base),
      createdAt: iso(r.created_at),
      expiresAt: iso(r.expires_at),
      firedAt: r.fired_at === null ? null : iso(r.fired_at),
    })),
  };
}

/** Cancels one open alert of the person's own (404 for anyone else's, or one already closed). One conditional UPDATE. */
export async function cancelAlert(db: Tx, userId: string, alertId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const rows = await tx
      .update(priceAlertSubscriptions)
      .set({
        status: 'cancelled',
        cancelledAt: new Date(),
      })
      .where(
        and(
          eq(priceAlertSubscriptions.id, alertId),
          eq(priceAlertSubscriptions.userId, userId),
          eq(priceAlertSubscriptions.status, 'active'),
        ),
      )
      .returning({ id: priceAlertSubscriptions.id, kind: priceAlertSubscriptions.kind });
    const row = rows[0];
    if (!row) throw new NotFoundError('Alert not found');
    await recordServerEvent(tx, 'price_alert_cancelled', {
      userId,
      props: { alertId: row.id, kind: row.kind as AlertKind, by: 'customer' },
    });
  });
}

/** "Stop all alerts": withdraws the consent (append-only row) and cancels every open request, in one transaction. */
export async function stopAllAlerts(db: Tx, userId: string): Promise<{ cancelled: number }> {
  return db.transaction(async (tx) => {
    if (await hasPriceAlertsConsent(tx, userId)) {
      await tx.insert(consents).values({
        userId,
        purpose: PRICE_ALERTS_CONSENT_PURPOSE,
        granted: false,
        noticeVersion: PRICE_ALERTS_NOTICE_VERSION,
        source: 'account',
      });
      await recordServerEvent(tx, 'consent_changed', {
        userId,
        props: { purpose: 'price_alerts', granted: false, noticeVersion: PRICE_ALERTS_NOTICE_VERSION },
      });
    }
    const rows = await tx
      .update(priceAlertSubscriptions)
      .set({
        status: 'cancelled',
        cancelledAt: new Date(),
      })
      .where(and(eq(priceAlertSubscriptions.userId, userId), eq(priceAlertSubscriptions.status, 'active')))
      .returning({ id: priceAlertSubscriptions.id });
    await recordServerEvent(tx, 'price_alerts_stopped', { userId, props: { cancelled: rows.length } });
    return { cancelled: rows.length };
  });
}
