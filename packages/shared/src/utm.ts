/**
 * UTM tags for the links the WhatsApp assistant sends (founder 2026-12-14: "so we can know the whatsapp bots conversion
 * rates"). One helper for every bot link; the website's traffic-source capture (`growth.ts`, `classifyTrafficSource`)
 * reads the same four parameters. Values are fixed codes: never a phone number, a user id or any person's data.
 */

export const BOT_UTM_CONTENTS = ['signup', 'product', 'faq', 'order', 'support', 'page'] as const;
export type BotUtmContent = (typeof BOT_UTM_CONTENTS)[number];

/** The three constant parameters of every bot link (kept short: WhatsApp counts characters). */
const BOT_UTM = 'utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant';

/**
 * Adds `query` (an already-encoded `a=b&c=d` string of safe codes) to a URL or path: after any existing query string,
 * before any `#hash`. Parameters the URL already carries (same name) are not added twice, so tagging is idempotent.
 */
export function appendQuery(url: string, query: string): string {
  const hashAt = url.indexOf('#');
  const hash = hashAt < 0 ? '' : url.slice(hashAt);
  const head = hashAt < 0 ? url : url.slice(0, hashAt);
  const qAt = head.indexOf('?');
  const base = qAt < 0 ? head : head.slice(0, qAt);
  const existing = qAt < 0 ? '' : head.slice(qAt + 1);
  const have = new Set(
    existing
      .split('&')
      .map((p) => p.split('=')[0] ?? '')
      .filter(Boolean),
  );
  const add = query.split('&').filter((p) => !have.has(p.split('=')[0] ?? ''));
  const joined = [existing, ...add].filter(Boolean).join('&');
  return `${base}${joined ? `?${joined}` : ''}${hash}`;
}

/** The URL with `utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=<content>`. */
export function tagBotUrl(url: string, content: BotUtmContent): string {
  return appendQuery(url, `${BOT_UTM}&utm_content=${content}`);
}

/**
 * Which `utm_content` a site path gets: sign-in/up → `signup`, shop pages → `product`, orders and bookings → `order`,
 * support and policy pages → `support`, anything else (workshops, roadside help…) → `page`. An FAQ answer's own link
 * is passed as `faq` by the caller, which knows where the link came from.
 */
export function botContentForPath(path: string): BotUtmContent {
  const p = path.replace(/^\/hi(?=\/|$)/u, '').split(/[?#]/u)[0] ?? '';
  if (p === '/login' || p.startsWith('/login/')) return 'signup';
  if (p === '/shop' || p.startsWith('/shop/')) return 'product';
  if (p.startsWith('/orders') || p.startsWith('/account/orders') || p.startsWith('/account/services'))
    return 'order';
  if (p.startsWith('/support') || p.startsWith('/policies') || p.startsWith('/help')) return 'support';
  return 'page';
}
