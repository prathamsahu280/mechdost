/**
 * The delivery date a customer sees before checkout (founder 2026-12-21): worked out from the checkout quote, never
 * invented. A shop group with a lead time of 2 or more days is "by today + N"; a sell-on-order group is the admin's
 * "min to max days" window; a courier PIN is the courier window; "within 24 hours" only where the quote marks the group
 * `oneDay` (the admin's one-day PIN list, decision 2026-12-15). A group with no lead time on record, or a bare 1 day the
 * admin list does not cover, gives no date at all. No Zod: the browser imports it.
 */
export interface EstimateGroup {
  leadDays: number;
  leadDaysMin?: number | null;
  sellOnOrder?: boolean;
  oneDay?: boolean;
}

export interface EstimateQuote {
  delivery?: { mode: 'local' | 'courier'; daysMin: number | null; daysMax: number | null };
  groups: readonly EstimateGroup[];
}

export type DeliveryPromise =
  | { kind: 'within_24h' }
  | { kind: 'date'; date: string }
  | { kind: 'range'; from: string; to: string }
  | { kind: 'none' };

const IST_OFFSET_MS = 330 * 60_000;

/** The IST calendar day (`YYYY-MM-DD`) of an instant. */
export function istDayOf(now: Date): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** A calendar day plus whole days (`YYYY-MM-DD` in and out; no time zone involved). */
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function span(g: EstimateGroup): { min: number; max: number; day: boolean } | null {
  if (g.sellOnOrder) {
    if (g.leadDays < 1) return null;
    return { min: Math.min(g.leadDaysMin ?? g.leadDays, g.leadDays), max: g.leadDays, day: false };
  }
  if (g.leadDays === 1 && g.oneDay === true) return { min: 1, max: 1, day: true };
  if (g.leadDays >= 2) return { min: g.leadDays, max: g.leadDays, day: false };
  return null;
}

/** What may be promised for this quote, counted from `today` (the server's IST day). */
export function deliveryPromise(q: EstimateQuote, today: string): DeliveryPromise {
  let min: number;
  let max: number;
  let allDay = false;
  if (q.delivery?.mode === 'courier') {
    if (q.delivery.daysMin === null || q.delivery.daysMax === null || q.delivery.daysMax < 1) {
      return { kind: 'none' };
    }
    min = Math.min(q.delivery.daysMin, q.delivery.daysMax);
    max = q.delivery.daysMax;
  } else {
    if (q.groups.length === 0) return { kind: 'none' };
    const spans = q.groups.map(span);
    if (spans.some((s) => s === null)) return { kind: 'none' };
    const known = spans.flatMap((s) => (s ? [s] : []));
    // An order is as late as its slowest group.
    min = Math.max(...known.map((s) => s.min));
    max = Math.max(...known.map((s) => s.max));
    allDay = known.every((s) => s.day);
  }
  if (allDay) return { kind: 'within_24h' };
  return min === max
    ? { kind: 'date', date: addDays(today, max) }
    : { kind: 'range', from: addDays(today, min), to: addDays(today, max) };
}

/**
 * The delivery line under the price: the fee for this order, or free once the subtotal reaches the group's minimum.
 * `freeAbovePaise` is set only when the order is not free yet and the admin set a threshold (the "add ₹X more" hint).
 */
export function deliveryFee(q: {
  shippingPaise: number;
  subtotalPaise: number;
  groups: readonly { freeDeliveryMinPaise?: number | null }[];
}): { feePaise: number; free: boolean; freeAbovePaise: number | null } {
  const mins = q.groups.flatMap((g) =>
    g.freeDeliveryMinPaise === null || g.freeDeliveryMinPaise === undefined ? [] : [g.freeDeliveryMinPaise],
  );
  const free = q.shippingPaise === 0;
  return {
    feePaise: q.shippingPaise,
    free,
    freeAbovePaise: !free && mins.length > 0 && q.groups.length === 1 ? Math.min(...mins) : null,
  };
}
