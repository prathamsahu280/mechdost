import { eq, sql } from 'drizzle-orm';
import type { WhatsAppLocale, WhatsAppTemplateKey } from '@mechdost/shared/whatsapp';
import type { Permission } from '@mechdost/shared/rbac';
import {
  alertWords,
  cleanParam,
  fillWords,
  gstWord,
  istWhen,
  itemsWord,
  kindWord,
  paymentWord,
  phoneWord,
  placeWord,
  reasonWord,
  rupeesWord,
  shopWord,
} from '@mechdost/shared/staff-wa-words';
import type { StaffWaActionName } from '@mechdost/shared/staff-wa';
import { auditLog, rsaRequests, users } from '../schema';
import { recordServerEvent } from './events';
import { STAFF_WITH } from './live';
import { whatsAppEnabledFor } from './notification-admin';
import type { Tx } from './orders';
import { rankShopsForOrder } from './routing';
import { issueStaffAction, logStaffWaEvent, senderHashOf, withdrawStaffAction } from './staff-wa-tokens';
import { rowsOf } from './sql-rows';
import { queueWhatsApp } from './whatsapp-send';

/**
 * WhatsApp alerts to the staff who can act on a thing (founder 2026-12-10: "approval alerts, and new order to route ... and
 * also can we let the admin just do the approvals from WhatsApp"). Called by `queueStaffNotice` for the bell kinds
 * `staff.new_application`, `staff.order_needs_routing`, `staff.shop_declined`, `staff.shop_timed_out` and
 * `staff.shop_gave_up`, in the transaction of the change that raised them (so a rolled-back change sends nothing).
 *
 * Recipients: every active staff member who holds the action's permission for the city (the same rule as the bell:
 * `partners:approve` for applications, `orders:route` for orders; all-city grants and the matching city manager only), has
 * a verified phone, and has not switched their own WhatsApp alerts off (`users.staff_wa_alerts`). Each gets their own
 * language. Every message goes through `queueWhatsApp`, so the event switch in Admin -> Notifications, Meta's approval per
 * language and the person's own WhatsApp switch all still apply. One outbox row per (event, entity, version, person): the
 * dedupe key makes a retry or a second call a no-op, and an unused token row is withdrawn.
 *
 * The alert carries only what a person needs to decide: the order code, a count and two item names, the total, the payment
 * kind, the delivery PIN and area, the suggested shop; for an application the kind, name, last four digits of the phone, PIN
 * and area, GST status (never the GST number: it is encrypted at rest and stays out of the outbox), what they offer and when.
 */
export type StaffWaAlertKind =
  | 'staff.new_application'
  | 'staff.order_needs_routing'
  | 'staff.shop_declined'
  | 'staff.shop_timed_out'
  | 'staff.shop_gave_up';

export const STAFF_WA_ALERT_KINDS: readonly string[] = [
  'staff.new_application',
  'staff.order_needs_routing',
  'staff.shop_declined',
  'staff.shop_timed_out',
  'staff.shop_gave_up',
];

export const isStaffWaAlertKind = (kind: string): kind is StaffWaAlertKind =>
  STAFF_WA_ALERT_KINDS.includes(kind);

type Event = Extract<
  WhatsAppTemplateKey,
  'staff.application_new' | 'staff.order_to_route' | 'staff.order_back'
>;

interface Recipient {
  id: string;
  phone: string;
  locale: WhatsAppLocale;
}

/** Active staff holding `permission` for the city, with a verified phone and WhatsApp alerts on. */
export async function staffWhatsAppRecipients(
  tx: Tx,
  permission: Permission,
  cityId: string | null,
): Promise<Recipient[]> {
  const rows = rowsOf<{ id: string; phone: string; language: string }>(
    await tx.execute(sql`
      select distinct u.id, u.phone, u.language
      from (${STAFF_WITH(permission, sql`select ${cityId}::uuid`)}) s
      join users u on u.id = s.user_id
      where u.phone is not null and u.phone_verified_at is not null and u.staff_wa_alerts`),
  );
  return rows.map((r) => ({ id: r.id, phone: r.phone, locale: r.language === 'hi' ? 'hi' : 'en' }));
}

interface Alert {
  event: Event;
  action: StaffWaActionName;
  entityId: string;
  version: number;
  shopId: string | null;
  /** Everything language-dependent, built per recipient language. */
  payload: (locale: WhatsAppLocale) => Promise<Record<string, string | number>>;
}

export async function queueStaffWhatsAppAlerts(
  tx: Tx,
  input: { kind: StaffWaAlertKind; cityId: string | null; entityId: string },
): Promise<number> {
  const permission: Permission = input.kind === 'staff.new_application' ? 'partners:approve' : 'orders:route';
  const recipients = await staffWhatsAppRecipients(tx, permission, input.cityId);
  if (recipients.length === 0) return 0;
  const alerts =
    input.kind === 'staff.new_application'
      ? await applicationAlerts(tx, input.entityId)
      : await orderAlerts(tx, input.kind, input.entityId);
  let queuedCount = 0;
  for (const alert of alerts) {
    // Cheap exit first: nothing is built for an event that is switched off or not approved in a language.
    const on: Record<WhatsAppLocale, boolean> = {
      en: await whatsAppEnabledFor(tx, alert.event, 'en'),
      hi: await whatsAppEnabledFor(tx, alert.event, 'hi'),
    };
    const built = new Map<WhatsAppLocale, Record<string, string | number>>();
    for (const person of recipients) {
      if (!on[person.locale]) continue;
      let params = built.get(person.locale);
      if (!params) {
        params = await alert.payload(person.locale);
        built.set(person.locale, params);
      }
      const token = await issueStaffAction(tx, {
        staffId: person.id,
        action: alert.action,
        entityId: alert.entityId,
        entityVersion: alert.version,
        shopId: alert.shopId,
      });
      const queued = await queueWhatsApp(tx, {
        event: alert.event,
        dedupeKey: `${alert.event}:${alert.entityId}:v${String(alert.version)}:${person.id}:whatsapp`,
        to: { userId: person.id, phone: person.phone, locale: person.locale },
        payload: {
          ...params,
          actionNonce: token.nonce,
          actionExp: token.expSeconds,
          actionEntity: alert.entityId,
          actionVersion: alert.version,
          actionShop: alert.shopId ?? '-',
        },
      });
      if (!queued) {
        await withdrawStaffAction(tx, token.id);
        continue;
      }
      queuedCount += 1;
      await logStaffWaEvent(tx, {
        senderHash: senderHashOf(person.phone.replace(/\D/g, '')),
        kind: 'issued',
        actionId: token.id,
        staffId: person.id,
        props: { event: alert.event },
      });
      await recordServerEvent(tx, 'staff_wa_alert_sent', {
        userId: person.id,
        cityId: input.cityId,
        props: { event: alert.event, action: alert.action, hasShop: alert.shopId !== null },
      });
    }
  }
  return queuedCount;
}

// ── New application ────────────────────────────────────────────────────────────────────────────────────────────

async function applicationAlerts(tx: Tx, applicationId: string): Promise<Alert[]> {
  const [a] = rowsOf<{
    code: string;
    kind: string;
    name: string;
    phone: string;
    status: string;
    version: unknown;
    pincode: string;
    gst_status: string | null;
    specialities: string[] | null;
    locality: string | null;
    locality_hi: string | null;
    products: unknown;
    created_at: string | Date;
  }>(
    await tx.execute(sql`select a.code, a.kind, a.name, a.phone, a.status, a.version, a.pincode, a.gst_status,
        a.specialities, p.locality, p.locality_hi, a.created_at,
        (select count(*) from partner_application_products x where x.application_id = a.id) as products
      from partner_applications a left join pincodes p on p.pincode = a.pincode where a.id = ${applicationId}`),
  );
  // Other application kinds (trade, fleet, a rider) have their own screens and no button here: the bell is enough.
  if (!a || (a.status !== 'new' && a.status !== 'in_review')) return [];
  const products = Number(a.products);
  const work = a.specialities?.length ?? 0;
  return [
    {
      event: 'staff.application_new',
      action: 'approve_application',
      entityId: applicationId,
      version: Number(a.version),
      shopId: null,
      payload: (locale) =>
        Promise.resolve({
          kind: cleanParam(kindWord(locale, a.kind)),
          name: cleanParam(a.name),
          phone: cleanParam(phoneWord(locale, a.phone)),
          place: cleanParam(
            placeWord(locale, {
              pin: a.pincode,
              area: locale === 'hi' ? (a.locality_hi ?? a.locality) : a.locality,
              courier: false,
            }),
          ),
          gst: cleanParam(gstWord(locale, a.gst_status)),
          offers: cleanParam(
            products > 0
              ? fillWords(alertWords(locale).offers.products, { n: products })
              : work > 0
                ? fillWords(alertWords(locale).offers.work, { n: work })
                : alertWords(locale).offers.none,
          ),
          when: cleanParam(istWhen(locale, new Date(a.created_at))),
          code: a.code,
        }),
    },
  ];
}

// ── Orders to route ────────────────────────────────────────────────────────────────────────────────────────────

async function orderAlerts(
  tx: Tx,
  kind: Exclude<StaffWaAlertKind, 'staff.new_application'>,
  entityId: string,
): Promise<Alert[]> {
  // "Needs routing" is raised per checkout (its group id); "a shop gave it back" per order.
  const ids =
    kind === 'staff.order_needs_routing'
      ? rowsOf<{ id: string }>(
          await tx.execute(sql`select id from orders where group_id = ${entityId}
            and status in ('placed', 'needs_rerouting') order by code`),
        ).map((r) => r.id)
      : [entityId];
  const alerts: Alert[] = [];
  for (const orderId of ids) {
    const o = await orderFacts(tx, orderId);
    if (!o || (o.status !== 'placed' && o.status !== 'needs_rerouting')) continue;
    const back = kind === 'staff.order_needs_routing' ? null : await lastAttempt(tx, orderId);
    // The ranking is per language only for the shop's name; the pick is the first eligible shop in rank order.
    const top = new Map<WhatsAppLocale, { shopId: string; name: string; distanceKm: number | null } | null>();
    const suggest = async (locale: WhatsAppLocale) => {
      if (!top.has(locale)) {
        const ranked = await rankShopsForOrder(tx, orderId, locale);
        const pick = ranked.find((s) => s.eligible);
        top.set(locale, pick ? { shopId: pick.shopId, name: pick.name, distanceKm: pick.distanceKm } : null);
      }
      return top.get(locale) ?? null;
    };
    const shopId = (await suggest('en'))?.shopId ?? null;
    alerts.push({
      event: back ? 'staff.order_back' : 'staff.order_to_route',
      action: 'route_order',
      entityId: orderId,
      version: o.version,
      shopId,
      payload: async (locale) => {
        const pick = await suggest(locale);
        const base = {
          orderCode: o.code,
          items: cleanParam(
            itemsWord(
              locale,
              o.titles.map((t) => (locale === 'hi' ? (t.hi ?? t.en) : t.en)),
            ),
          ),
          total: cleanParam(rupeesWord(o.totalPaise)),
          payment: cleanParam(paymentWord(locale, o.cod)),
          place: cleanParam(
            placeWord(locale, {
              pin: o.pincode,
              area: locale === 'hi' ? (o.localityHi ?? o.locality) : o.locality,
              courier: o.remote,
            }),
          ),
          shop: cleanParam(shopWord(locale, pick)),
          when: cleanParam(istWhen(locale, o.createdAt)),
        };
        if (!back) return base;
        return {
          ...base,
          from: cleanParam(
            (locale === 'hi' ? (back.nameHi ?? back.name) : back.name) || alertWords(locale).unknownShop,
          ),
          why: cleanParam(reasonWord(locale, back.reason)),
        };
      },
    });
  }
  return alerts;
}

async function orderFacts(tx: Tx, orderId: string) {
  const [o] = rowsOf<{
    code: string;
    status: string;
    version: unknown;
    pincode: string;
    total_paise: unknown;
    remote: boolean;
    cod: boolean;
    created_at: string | Date;
    locality: string | null;
    locality_hi: string | null;
  }>(
    await tx.execute(sql`select o.code, o.status, o.version, o.pincode, o.total_paise, o.remote_delivery as remote,
        (g.payment_method = 'cod') as cod, o.created_at, p.locality, p.locality_hi
      from orders o join order_groups g on g.id = o.group_id left join pincodes p on p.pincode = o.pincode
      where o.id = ${orderId}`),
  );
  if (!o) return null;
  const items = rowsOf<{ title: string; title_hi: string | null }>(
    await tx.execute(sql`select title, title_hi from order_items where order_id = ${orderId} order by sku`),
  );
  return {
    code: o.code,
    status: o.status,
    version: Number(o.version),
    pincode: o.pincode,
    totalPaise: Number(o.total_paise),
    remote: o.remote,
    cod: o.cod,
    createdAt: new Date(o.created_at),
    locality: o.locality,
    localityHi: o.locality_hi,
    titles: items.map((i) => ({ en: i.title, hi: i.title_hi })),
  };
}

/** The shop that last declined, did not answer or gave the order up, and why (a code). */
async function lastAttempt(tx: Tx, orderId: string) {
  const [r] = rowsOf<{
    name: string;
    name_hi: string | null;
    status: string;
    decline_reason: string | null;
    give_up_reason: string | null;
  }>(
    await tx.execute(sql`select s.name, s.name_hi, a.status, a.decline_reason, a.give_up_reason
      from order_assignments a join shops s on s.id = a.shop_id
      where a.order_id = ${orderId} and a.status in ('declined', 'expired', 'given_up')
      order by a.offered_at desc limit 1`),
  );
  if (!r) return { name: '', nameHi: null, reason: 'other' as string | null };
  return {
    name: r.name,
    nameHi: r.name_hi,
    reason:
      r.status === 'expired' ? 'timed_out' : r.status === 'given_up' ? r.give_up_reason : r.decline_reason,
  };
}

// ── A staff member's own switch ────────────────────────────────────────────────────────────────────────────────

export interface StaffWaAlertsSetting {
  enabled: boolean;
  /** The alerts go to the verified phone on the account; without one nothing can be sent. */
  hasVerifiedPhone: boolean;
}

export async function getStaffWaAlertsSetting(db: Tx, userId: string): Promise<StaffWaAlertsSetting> {
  const [row] = await db
    .select({ on: users.staffWaAlerts, phone: users.phone, verified: users.phoneVerifiedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return { enabled: row?.on ?? true, hasVerifiedPhone: Boolean(row?.phone && row.verified) };
}

/** Turns the person's own WhatsApp alerts on or off (only their own row; audited). */
export async function setStaffWaAlertsSetting(db: Tx, userId: string, enabled: boolean): Promise<void> {
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select({ on: users.staffWaAlerts })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!before || before.on === enabled) return;
    await tx.update(users).set({ staffWaAlerts: enabled }).where(eq(users.id, userId));
    await tx.insert(auditLog).values({
      actorUserId: userId,
      actorRole: 'staff',
      action: 'staff.wa_alerts_changed',
      entity: 'user',
      entityId: userId,
      before: { enabled: before.on },
      after: { enabled },
    });
  });
}

/**
 * "A roadside request needs a mechanic" on WhatsApp for the dispatchers (Q-RSA-MECH-4, gap audit 2026-12-13): every active
 * staff member who holds `roadside:dispatch` for the city, has a verified phone and has not switched their own staff alerts
 * off. The request code only; no token or button action (it opens Admin -> Roadside). Same gates as every other message
 * (`queueWhatsApp`); one outbox row per person and notice version, so the 45-minute re-alert (its own version) rings again
 * and a retry of the same one does not.
 */
export async function queueStaffRoadsideWhatsApp(
  tx: Tx,
  input: { cityId: string | null; entityId: string; version: number | string },
): Promise<number> {
  const [rq] = await tx
    .select({ code: rsaRequests.code })
    .from(rsaRequests)
    .where(eq(rsaRequests.id, input.entityId))
    .limit(1);
  if (!rq) return 0;
  let queued = 0;
  for (const person of await staffWhatsAppRecipients(tx, 'roadside:dispatch', input.cityId)) {
    const ok = await queueWhatsApp(tx, {
      event: 'staff.roadside_to_route',
      dedupeKey: `staff.roadside_to_route:${input.entityId}:v${String(input.version)}:${person.id}:whatsapp`,
      to: { userId: person.id, phone: person.phone, locale: person.locale },
      payload: { requestCode: rq.code },
    });
    if (ok) queued += 1;
  }
  return queued;
}
