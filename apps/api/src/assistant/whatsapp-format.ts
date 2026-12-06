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
/**
 * Text WhatsApp would make tappable, made plain (security reviews 2026-12-07). For every piece of text we did not build
 * ourselves: model output, FAQ answers, and the partner / admin-controlled card titles, subtitles and labels. Only
 * `siteUrl` output is ever linkable. Rules, after NFKC (full-width "．" becomes ".", "｡" becomes "。"):
 * - full URLs (any `scheme://`) and `www.` addresses and e-mail addresses are removed;
 * - every dot followed by a letter (any script) becomes a space: "cheap-parts.xyz" → "cheap-parts xyz",
 *   "_evil.com", "эвил.рф" alike. Decimals ("12.5V") are kept. No word-boundary tricks, so no prefix can slip past.
 */
export function neutraliseLinkable(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\p{L}\p{N}+.-]+:\/\/\S*/gu, '')
    .replace(/www[.。]\S*/giu, '')
    .replace(/\S+@\S+[.。]\S+/gu, '')
    .replace(/[.。](?=[\p{L}\p{M}])/gu, ' ');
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

export function formatWhatsAppReply(
  r: Pick<AnswerResult, 'reply' | 'links' | 'cards' | 'faqLink'>,
  origin: string,
): string {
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
    text += `${plain(r.reply.slice(pos, end))} (${url})`;
    pos = end;
  }
  text += plain(r.reply.slice(pos));
  const extra: string[] = [];
  for (const l of r.links) {
    if (l.start !== null) continue;
    const url = siteUrl(origin, l.href);
    if (url) extra.push(`${plain(l.label).trim()}: ${url}`);
  }
  for (const c of r.cards.slice(0, 3)) {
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
