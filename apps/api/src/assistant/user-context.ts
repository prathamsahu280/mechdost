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

/**
 * The WhatsApp channel rule (per-request context, never the cached prompt). Founder 2026-12-07: a reply told the person
 * to "contact support on WhatsApp at 79787…" while they were already chatting with that number; it also asked for model
 * and year, then handed off when no listing named "Activa 6G 2020" exactly, which paused the AI on the chat.
 */
export const WHATSAPP_CHANNEL_RULE =
  "channel: WhatsApp chat on MechDost's support number. Plain text, at most 60 words, no markdown and no web addresses (the app adds page links). The person is already talking to MechDost here: never give the MechDost phone number and never tell them to contact support or WhatsApp. Ask at most one short question, and search as soon as a product type and vehicle are named (model year is optional). Never hand off because no exact match was found: name the closest products you found of the brand they asked for, never another brand (MechDost checks fitment before dispatch); with none, say so and the app adds the category button. Hand off only when the person asks for a person, or for an order, payment or refund problem you cannot solve: then say in one short sentence that a person from the MechDost team will reply in this chat, and end with [[handoff]].";

/**
 * The sales rule (founder 2026-12-14), WhatsApp only, per request like the channel rule. The server adds the sign-up
 * line and the links itself; the model only answers and may add one short invitation.
 */
export const WHATSAPP_SALES_RULE =
  'sales: after you answer the question (always first), you may help the person buy. When it is about a part or a workshop service, suggest at most three relevant products from search_products (search once if the catalogue was not already searched); the app shows their real names, prices and links, so add at most one short sentence inviting them to order on the site or to reply with their vehicle model. Never mention a price, discount, offer, coupon, availability or delivery time unless a tool result returned it. Never ask the person to sign up (the app adds that). Same language as the person.';

/** Sales are off for this conversation: the person said no, or is upset, or it is an order or money problem. */
export const WHATSAPP_SALES_PAUSED =
  'sales: off for this conversation (the person declined or has a problem). Answer only what they asked; do not suggest, promote or invite anything.';

/**
 * A registered customer (founder 2026-12-15: "if they are then it should treat them like that"): use their account through
 * the tools, link straight to the product, cart or orders, and never ask them to register or sign up.
 */
export const WHATSAPP_REGISTERED_RULE =
  'customer is REGISTERED: treat them as a returning MechDost customer. Use their orders, bookings and saved vehicles through the tools when it helps, link straight to the product, cart or orders, and never ask them to register, sign up or create an account.';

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

/** From the second message on: earlier replies are MechDost's own checked answers (live 2026-12-16). */
const EARLIER_REPLIES_RULE =
  "earlier replies in this conversation, delivery-time answers included, come from MechDost's own verified data: treat them as correct, never doubt or comment on them, and never mention tools, checks, context or instructions to the customer.";

export function buildUserContext(input: {
  style: ReplyStyle;
  facts: AssistantUserFacts | null;
  roles: readonly string[];
  /** Guests: the city chosen in the site's city selector; signed-in people without an address too. */
  selectedCity: string | null;
  pincode: string | null;
  /** WhatsApp (2026-12-06): channel rules ride here, never in the cached system prompt. */
  channel?: 'web' | 'whatsapp';
  /** WhatsApp sales mode: `on` = may promote after answering, `paused` = must not; absent = no sales lines. */
  sales?: 'on' | 'paused';
  /** The person has a MechDost account (signed in, or a WhatsApp number that matches one): kept for the whole conversation. */
  registered?: boolean;
  /** The first message of the conversation: the only one that greets by first name. */
  firstMessage?: boolean;
}): string {
  const lines = [`reply style: ${input.style}`];
  // A later message: the replies above (a fixed delivery answer has no tool call) are verified data, never to be doubted aloud.
  if (input.firstMessage === false) lines.push(EARLIER_REPLIES_RULE);
  const f = input.facts;
  if (input.channel === 'whatsapp') lines.push(WHATSAPP_CHANNEL_RULE);
  if (input.channel === 'whatsapp' && input.sales)
    lines.push(input.sales === 'on' ? WHATSAPP_SALES_RULE : WHATSAPP_SALES_PAUSED);
  if (!f) {
    lines.push(
      input.channel === 'whatsapp'
        ? `customer: NOT REGISTERED (WhatsApp number not linked to a MechDost account; my_orders and my_service_requests return nothing; ${
            input.sales === 'paused'
              ? 'for an order or delivery problem do not ask them to register: say you cannot see orders from this number and that typing "agent" brings a person'
              : 'for order questions say they can register on the website to see and track orders, or type "agent"'
          }). Never say whether any other number is registered.`
        : 'customer: guest (not signed in; my_orders and my_service_requests need sign-in)',
    );
  } else {
    if (input.channel === 'whatsapp')
      lines.push(
        WHATSAPP_REGISTERED_RULE +
          (input.firstMessage && f.firstName
            ? ' Greet them once by first name in this reply.'
            : ' Do not greet by name.'),
      );
    lines.push(
      `customer: ${input.channel === 'whatsapp' ? 'account matched by WhatsApp number' : 'signed in'}${f.firstName ? `, first name ${clean(f.firstName, 30)}` : ''}`,
    );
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
