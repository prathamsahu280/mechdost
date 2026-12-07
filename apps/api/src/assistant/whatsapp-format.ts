import { WA_REPLY_MAX } from '@mechdost/shared/whatsapp-autoreply';
import type { AnswerResult } from './answer';

/**
 * An assistant answer as one WhatsApp text message (spec 18 "WhatsApp channel", 2026-12-06). WhatsApp shows plain
 * text with its own *bold* / _italic_ marks and turns any web address into a link, so:
 * - markdown is reduced to WhatsApp marks; the model's own addresses were already removed (`stripWrittenUrls`);
 * - page links become "Name (https://mechdost.com/path)" from the server-resolved allowlist (`resolvePageLinks`);
 * - product / workshop / order cards (server-built paths from tool results) and the FAQ's own link follow as lines;
 * - every address is the site origin + a strict site path, nothing else; the whole reply is capped at `WA_REPLY_MAX`.
 */
/** Longest text the link rules look at (replies are ≤ 1,500 characters; anything longer is cut, never scanned). */
export const NEUTRALISE_MAX = 4_000;
const DOT_CHARS = new Set(['.', '。', '．', '｡']);
const LETTER = /[\p{L}\p{M}]/u;
const DIGIT = /\p{Nd}/u;

/**
 * Text WhatsApp would make tappable, made plain (security reviews 2026-12-07). For every piece of text we did not build
 * ourselves: model output, FAQ answers, and the partner / admin-controlled card titles, subtitles and labels. Only
 * `siteUrl` output is ever linkable. Input is cut at `NEUTRALISE_MAX`, NFKC-normalised (full-width "．" becomes "."),
 * invisible format characters (\p{Cf}: zero-width joiners…) removed, then split on whitespace. Per token:
 * - containing "://" or "www": dropped;
 * - link-like (`linkLike`: "@", a dot before a letter in any script, an IP address, a port after a dotted part):
 *   every dot, colon and "@" becomes a space ("cheap-parts.xyz" → "cheap-parts xyz", "1.2.3.4:8080" → "1 2 3 4 8080");
 * - anything else unchanged (decimals such as "12.5V" stay).
 */
export function neutraliseLinkable(text: string): string {
  // Deny by default, linear (third security review 2026-12-07): no backtracking regexes, one pass per token.
  const clean = text
    .slice(0, NEUTRALISE_MAX)
    .normalize('NFKC')
    .slice(0, NEUTRALISE_MAX)
    .replace(/\p{Cf}/gu, '');
  return clean
    .split(/(\s+)/u)
    .map((token) => {
      if (token === '' || /^\s+$/u.test(token)) return token;
      const lower = token.toLowerCase();
      // Addresses with a scheme or www: dropped whole.
      if (lower.includes('://') || lower.includes('www')) return '';
      return linkLike(token) ? replaceSeparators(token) : token;
    })
    .join('');
}

/**
 * One token WhatsApp could turn into a link: an "@", a dot followed by a letter (any script), four dotted number
 * groups (an IP address), or a port (":" + digits) after a dotted part. One left-to-right pass over the code points.
 */
function linkLike(token: string): boolean {
  if (token.includes('@')) return true;
  const chars = Array.from(token);
  let numericDots = 0;
  let sawDot = false;
  for (let i = 0; i < chars.length; i += 1) {
    const c = chars[i] ?? '';
    const next = chars[i + 1] ?? '';
    const prev = chars[i - 1] ?? '';
    if (DOT_CHARS.has(c)) {
      sawDot = true;
      if (LETTER.test(next)) return true;
      if (DIGIT.test(prev) && DIGIT.test(next)) numericDots += 1;
      if (numericDots >= 3) return true;
    } else if (c === ':' && sawDot && DIGIT.test(next)) return true;
  }
  return false;
}

/** Every dot, colon and "@" of a link-like token becomes a space ("cheap-parts.xyz" → "cheap-parts xyz"). */
function replaceSeparators(token: string): string {
  return Array.from(token, (c) => (DOT_CHARS.has(c) || c === ':' || c === '@' ? ' ' : c)).join('');
}

/** Markdown marks first (a backtick or `**` could join a host back together), then the link rules. */
const plain = (text: string) => neutraliseLinkable(toWhatsAppMarks(text));

const SITE_PATH = /^\/(?!\/)[A-Za-z0-9/_.-]{0,200}$/u;

/** `https://mechdost.com/path` for a strict site path, else null (never a model-written or foreign address). */
export function siteUrl(origin: string, path: string): string | null {
  if (!SITE_PATH.test(path) || path.includes('..')) return null;
  return `${origin.replace(/\/+$/u, '')}${path}`;
}

/** Markdown the model may still write → WhatsApp formatting. */
export function toWhatsAppMarks(text: string): string {
  return text
    .replace(/\*\*([^*\n]+)\*\*/gu, '*$1*')
    .replace(/__([^_\n]+)__/gu, '_$1_')
    .replace(/^#{1,6}\s+/gmu, '')
    .replace(/`{1,3}/gu, '');
}

/** WhatsApp's limit for a button's text (`cta_url` display_text). */
export const WA_BUTTON_MAX = 20;

/**
 * The page a reply's link button opens (founder 2026-12-07, one `cta_url` button per WhatsApp message): the page the
 * person asked to open ("Open Roadside help"), else the first page the reply names (labelled with its name). Only
 * server-resolved site paths; a label over WhatsApp's 20 characters falls back to the page name, else no button.
 */
export function pickWhatsAppButton(
  r: Pick<AnswerResult, 'links'>,
  origin: string,
): { href: string; label: string; url: string } | null {
  const ordered = [...r.links.filter((l) => l.open), ...r.links.filter((l) => !l.open)];
  for (const l of ordered) {
    const url = siteUrl(origin, l.href);
    if (!url) continue;
    const label = [l.action, l.label]
      .map((t) => (t ? plain(t).trim() : ''))
      .find((t) => t.length > 0 && t.length <= WA_BUTTON_MAX);
    if (label) return { href: l.href, label, url };
  }
  return null;
}

/**
 * The product a reply previews (founder 2026-12-07): its first product card. WhatsApp shows the link preview of the
 * first address in the text (the product page's photo, name and description), so a product reply goes as text with
 * the preview on, not as a button message.
 */
export function productPreviewHref(r: Pick<AnswerResult, 'cards'>): string | null {
  return r.cards.find((c) => c.kind === 'product')?.href ?? null;
}

export function formatWhatsAppReply(
  r: Pick<AnswerResult, 'reply' | 'links' | 'cards' | 'faqLink'>,
  origin: string,
  /** The page sent as the message's button: its name stays in the text without the address. */
  buttonHref?: string,
  /** The product previewed: page names in the text keep no address, so this product's address comes first. */
  opts: { previewHref?: string } = {},
): string {
  const bare = (href: string) => href === buttonHref || opts.previewHref !== undefined;
  // The reply is cut at each placed page link; every cut piece is made plain on its own, and only the server-built
  // address is appended after the page name, so nothing written by the model or a partner can become a link.
  const placed = [...r.links]
    .filter((l) => l.start !== null && r.reply.slice(l.start, l.start + l.label.length) === l.label)
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
  let text = '';
  let pos = 0;
  for (const l of placed) {
    const url = siteUrl(origin, l.href);
    const start = l.start ?? 0;
    if (!url || start < pos) continue;
    const end = start + l.label.length;
    text += bare(l.href) ? plain(r.reply.slice(pos, end)) : `${plain(r.reply.slice(pos, end))} (${url})`;
    pos = end;
  }
  text += plain(r.reply.slice(pos));
  const extra: string[] = [];
  for (const l of r.links) {
    if (l.start !== null || bare(l.href)) continue;
    const url = siteUrl(origin, l.href);
    if (url) extra.push(`${plain(l.label).trim()}: ${url}`);
  }
  const cards = opts.previewHref
    ? [
        ...r.cards.filter((c) => c.href === opts.previewHref),
        ...r.cards.filter((c) => c.href !== opts.previewHref),
      ]
    : r.cards;
  for (const c of cards.slice(0, 3)) {
    const url = siteUrl(origin, c.href);
    const title = plain(c.title).trim();
    const subtitle = c.subtitle ? plain(c.subtitle).trim() : '';
    if (url) extra.push(`• ${title}${subtitle ? ` (${subtitle})` : ''}: ${url}`);
  }
  if (r.faqLink) {
    const url = siteUrl(origin, r.faqLink.href);
    if (url) extra.push(`${plain(r.faqLink.label).trim()}: ${url}`);
  }
  const body = [text.trim(), ...(extra.length ? ['', ...extra] : [])].join('\n');
  if (body.length <= WA_REPLY_MAX) return body;
  // Cut at the last whole line that fits.
  const cut = body.slice(0, WA_REPLY_MAX);
  const nl = cut.lastIndexOf('\n');
  return (nl > 200 ? cut.slice(0, nl) : cut).trim();
}
