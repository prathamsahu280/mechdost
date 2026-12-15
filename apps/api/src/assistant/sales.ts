import type { ReplyStyle } from '@mechdost/shared/assistant';
import { signupLink } from '@mechdost/shared/assistant-sales';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { WA_INTERACTIVE_BODY_MAX, WA_REPLY_MAX } from '@mechdost/shared/whatsapp-autoreply';
import type { DeliveryKind } from './delivery';

/**
 * The sign-up invite of the WhatsApp sales mode (founder 2026-12-14, spec 18 "Sales mode"; 2026-12-15 "registered or
 * not"): one short line with the tagged sign-up link, in the customer's language, added after the answer. Built here,
 * never by the model: the link is the site's own `/login` page, tagged `utm_content=signup`, and carries `next` to the
 * product page the conversation is about so sign-up returns to the part. The reason fits the moment: to order this part,
 * to get delivery, to track orders, or a general invite.
 */
export const SIGNUP_REASONS = ['order', 'delivery', 'track', 'search', 'general'] as const;
export type SignupReason = (typeof SIGNUP_REASONS)[number];

/** Why this reply invites: delivery first, then tracking, then ordering a part, else a general invite. */
export function signupReason(input: {
  question: string;
  delivery?: DeliveryKind | undefined;
  asksDelivery: boolean;
  productCards: number;
  productQuery: boolean;
}): SignupReason {
  if (input.delivery !== undefined || input.asksDelivery) return 'delivery';
  if (/\btrack\w*|ट्रैक/iu.test(input.question)) return 'track';
  if (input.productCards > 0 || input.productQuery) return 'order';
  return 'general';
}

/**
 * The page sign-up returns to: the product when the reply is about exactly one, else a sensible page for the reason
 * (the shop to order or get delivery, the orders list to track), else none (the home page).
 */
export function signupNext(
  reason: SignupReason,
  productSlug: string | null,
  locale: 'en' | 'hi',
  searchPath: string | null = null,
): string | null {
  const prefix = locale === 'hi' ? '/hi' : '';
  // A part nobody matched: back to the website search the reply linked (a page with results).
  if (reason === 'search') return `${prefix}${searchPath ?? '/shop'}`;
  if (productSlug) return `${prefix}/shop/${productSlug}`;
  if (reason === 'order' || reason === 'delivery') return `${prefix}/shop`;
  if (reason === 'track') return `${prefix}/orders`;
  return null;
}

const REASON_KEY = {
  order: 'srv_wa_signup_order',
  delivery: 'srv_wa_signup_delivery',
  track: 'srv_wa_signup_track',
  search: 'srv_wa_signup_search',
  general: 'srv_wa_signup',
} as const satisfies Record<SignupReason, string>;

export function signupLine(
  style: ReplyStyle,
  origin: string,
  locale: 'en' | 'hi',
  opts: { reason?: SignupReason; productSlug?: string | null; searchPath?: string | null } = {},
): string | null {
  const reason = opts.reason ?? 'general';
  const url = signupLink(
    origin,
    locale,
    signupNext(reason, opts.productSlug ?? null, locale, opts.searchPath ?? null),
  );
  const key = REASON_KEY[reason];
  const text =
    style === 'hinglish' ? en.assistant[`${key}_hinglish`] : (style === 'hi' ? hi : en).assistant[key];
  return text.replace('{link}', url);
}

/** The reply with the invite appended, or null when it would not fit the message type (then no invite is sent). */
export function withSignupLine(body: string, line: string, interactive: boolean): string | null {
  const joined = `${body}\n\n${line}`;
  return joined.length <= (interactive ? WA_INTERACTIVE_BODY_MAX : WA_REPLY_MAX) ? joined : null;
}
