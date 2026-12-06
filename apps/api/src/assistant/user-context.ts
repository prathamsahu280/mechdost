import type { AssistantUserFacts } from '@mechdost/db/repo';
import type { ReplyStyle } from '@mechdost/shared/assistant';
import type { Grant } from '@mechdost/shared/rbac';
import type { NavRole } from '@mechdost/shared/site-nav';

/**
 * The per-request context block (founder 2026-12-01: "proper context of the user too like what his login is and where
 * he is from"). Sent inside the latest user turn, AFTER the cached system block, so the cache is unchanged. Compact
 * (≤ ~150 tokens) and privacy-minimal: first name only, partner roles (never staff internals), language, city + area +
 * PIN of the default address (never the street), up to 3 garage vehicles (no registration), open order/booking counts.
 * Never a phone, e-mail, full address, payment detail or anyone else's data. Not logged anywhere.
 */
const PARTNER_ROLES: Readonly<Record<string, string>> = {
  seller_owner: 'shop partner',
  seller_staff: 'shop partner',
  workshop_owner: 'workshop partner',
  workshop_staff: 'workshop partner',
  mechanic: 'mechanic (Mechanic Network)',
  delivery_agent: 'delivery partner',
};

export function partnerRoles(grants: readonly Grant[]): string[] {
  const out: string[] = [];
  for (const g of grants) {
    const r = PARTNER_ROLES[g.role];
    if (r && !out.includes(r)) out.push(r);
  }
  return out;
}

const NAV_ROLES: Readonly<Record<string, NavRole>> = {
  seller_owner: 'shop',
  seller_staff: 'shop',
  workshop_owner: 'workshop',
  workshop_staff: 'workshop',
  delivery_agent: 'delivery_agent',
};

/**
 * Which pages a signed-in person may be linked to from an answer (`canOfferPage`): every account is a customer, plus
 * the partner portals they hold. Staff roles add nothing (admin pages are never linked from the assistant).
 */
export function navRoles(grants: readonly Grant[]): NavRole[] {
  const out: NavRole[] = ['customer'];
  for (const g of grants) {
    const r = NAV_ROLES[g.role];
    if (r && !out.includes(r)) out.push(r);
  }
  return out;
}

const clean = (s: string, max: number) =>
  s
    .replace(/[<>\n\r]/gu, ' ')
    .trim()
    .slice(0, max);

export function buildUserContext(input: {
  style: ReplyStyle;
  facts: AssistantUserFacts | null;
  roles: readonly string[];
  /** Guests: the city chosen in the site's city selector; signed-in people without an address too. */
  selectedCity: string | null;
  pincode: string | null;
}): string {
  const lines = [`reply style: ${input.style}`];
  const f = input.facts;
  if (!f) {
    lines.push('customer: guest (not signed in; my_orders and my_service_requests need sign-in)');
  } else {
    lines.push(`customer: signed in${f.firstName ? `, first name ${clean(f.firstName, 30)}` : ''}`);
    lines.push(`roles: customer${input.roles.length ? `, ${input.roles.join(', ')}` : ''}`);
    lines.push(`site language: ${f.language === 'hi' ? 'Hindi' : 'English'}`);
    if (f.vehicles.length)
      lines.push(
        `vehicles: ${f.vehicles
          .map((v) =>
            clean(`${v.make} ${v.model}${v.year ? ` ${String(v.year)}` : ''} ${v.fuel} (${v.type})`, 60),
          )
          .join('; ')}`,
      );
    lines.push(`open orders: ${String(f.openOrders)}; open workshop bookings: ${String(f.openBookings)}`);
  }
  const pin = input.pincode ?? f?.pincode ?? null;
  const place = [f?.area, f?.city ?? input.selectedCity].filter(Boolean).map((s) => clean(s ?? '', 40));
  if (place.length || pin)
    lines.push(`location: ${[...place, pin ? `PIN ${pin}` : ''].filter(Boolean).join(', ')}`);
  return `<context>\n${lines.join('\n')}\n</context>`;
}
