import type { AssistantCard, ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import {
  WA_BUTTON_LABEL_MAX,
  WA_HEADER_TEXT_MAX,
  WA_INTERACTIVE_BODY_MAX,
  WA_LIST_DESCRIPTION_MAX,
  WA_LIST_ROWS_MAX,
  WA_LIST_TITLE_MAX,
  WA_REPLY_MAX,
  clipWaText,
  waPickId,
} from '@mechdost/shared/whatsapp-autoreply';
import { botContentForPath, tagBotUrl, type BotUtmContent } from '@mechdost/shared/utm';
import type { WhatsAppLinkButton, WhatsAppListMessage, WhatsAppListRow } from '../notify/whatsapp';
import type { AnswerResult } from './answer';
import { categoryLabel, productListBody } from './list-body';
import { productCardTitle, type AssistantProductDetail } from './tools';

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

/** A strict site path; the only query allowed is a shop category (`/shop?category=lubricants`, 2026-12-08). */
const SITE_PATH = /^\/(?!\/)[A-Za-z0-9/_.-]{0,200}(?:\?category=[a-z0-9-]{1,40})?$/u;

/**
 * `https://mechdost.com/path?utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=…` for a strict site
 * path, else null (never a model-written or foreign address). Every link the bot sends is built here, so every one is
 * tagged (founder 2026-12-14, `@mechdost/shared/utm`); `content` defaults from the path, an FAQ answer's link says `faq`.
 */
export function siteUrl(origin: string, path: string, content?: BotUtmContent): string | null {
  if (!SITE_PATH.test(path) || path.includes('..')) return null;
  return tagBotUrl(`${origin.replace(/\/+$/u, '')}${path}`, content ?? botContentForPath(path));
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
  r: Pick<AnswerResult, 'links'> & Partial<Pick<AnswerResult, 'faqLink'>>,
  origin: string,
): { href: string; label: string; url: string } | null {
  // A saved FAQ answer's own link is a candidate too (founder 2026-12-07: "how do I book a workshop" had no button).
  const faq = r.faqLink
    ? [{ href: r.faqLink.href, label: r.faqLink.label, action: null, open: false, faq: true }]
    : [];
  const ordered = [
    ...r.links.filter((l) => l.open),
    ...r.links.filter((l) => !l.open),
    ...faq,
  ] as ((typeof r.links)[number] & { faq?: boolean })[];
  for (const l of ordered) {
    const url = siteUrl(origin, l.href, l.faq ? 'faq' : undefined);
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
  /**
   * `previewHref`: the product previewed: page names in the text keep no address, so this product's address comes
   * first. `withCards: false`: the cards go as list rows instead of lines.
   */
  opts: { previewHref?: string; withCards?: boolean } = {},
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
  for (const c of opts.withCards === false ? [] : cards.slice(0, 3)) {
    const url = siteUrl(origin, c.href);
    const title = plain(c.title).trim();
    const subtitle = c.subtitle ? plain(c.subtitle).trim() : '';
    if (url) extra.push(`• ${title}${subtitle ? ` (${subtitle})` : ''}: ${url}`);
  }
  if (r.faqLink && r.faqLink.href !== buttonHref) {
    const url = siteUrl(origin, r.faqLink.href, 'faq');
    if (url) extra.push(`${plain(r.faqLink.label).trim()}: ${url}`);
  }
  const body = [text.trim(), ...(extra.length ? ['', ...extra] : [])].join('\n');
  if (body.length <= WA_REPLY_MAX) return body;
  // Cut at the last whole line that fits.
  const cut = body.slice(0, WA_REPLY_MAX);
  const nl = cut.lastIndexOf('\n');
  return (nl > 200 ? cut.slice(0, nl) : cut).trim();
}

/** Nothing, or a label with a colon and no sentence ("Matching products:"): not an answer. */
const isBareHeading = (text: string) => {
  const t = text.trim();
  return t === '' || (t.endsWith(':') && t.split(/\s+/u).length <= 3);
};

export type WaTextKey =
  | 'photo_exact'
  | 'photo_similar'
  | 'photo_none'
  | 'photo_not_part'
  | 'photo_unreadable'
  | 'photo_capped'
  | 'photo_privacy'
  | 'list_button'
  | 'list_section'
  | 'view_product'
  | 'pick_price'
  | 'pick_made_for'
  | 'card_view'
  | 'card_intro'
  | 'card_save'
  | 'card_mrp'
  | 'card_delivery_one'
  | 'card_delivery_other'
  | 'card_delivery_none'
  | 'card_delivery_range'
  | 'card_delivery_selected'
  | 'card_pay'
  | 'card_no_price';
/** A WhatsApp label in the style the person wrote in (`assistant.srv_wa_*`, Hinglish keys in Latin script). */
export const waText = (style: ReplyStyle, key: WaTextKey) => {
  const k = `srv_wa_${key}` as const;
  return style === 'hinglish' ? en.assistant[`${k}_hinglish`] : (style === 'hi' ? hi : en).assistant[k];
};

/** A product card's page (`/shop/<slug>` or `/hi/shop/<slug>`, server-built from a tool result) → its slug. */
const PRODUCT_PATH = /^(?:\/hi)?\/shop\/([a-z0-9][a-z0-9-]{0,119})$/u;

/** A row title of at most 24 characters, cut at a word ("HP Milcy Turbo Plus…", not "HP Milcy Turbo Plus Gol…"). */
export function shortRowTitle(title: string): string {
  const chars = Array.from(title);
  if (chars.length <= WA_LIST_TITLE_MAX) return title;
  const head = chars.slice(0, WA_LIST_TITLE_MAX - 1);
  const atWord = chars[WA_LIST_TITLE_MAX - 1] === ' ' ? head.length : head.lastIndexOf(' ');
  const cut = atWord >= 8 ? head.slice(0, atWord) : head;
  return `${cut.join('').trimEnd()}…`;
}

/**
 * List rows for the product cards of an answer (founder 2026-12-07): id `p:<slug>` (our own code, checked again when
 * tapped), title ≤ 24 and description ≤ 72 characters, at most 10. Card text is partner / catalogue text: neutralised.
 * A title too long for the row moves whole into the description, before the price.
 */
export function productListRows(cards: readonly AssistantCard[]): WhatsAppListRow[] {
  const rows: WhatsAppListRow[] = [];
  for (const c of cards) {
    if (rows.length >= WA_LIST_ROWS_MAX) break;
    const slug = c.kind === 'product' ? PRODUCT_PATH.exec(c.href)?.[1] : undefined;
    if (!slug) continue;
    const title = plain(c.title).replace(/\s+/gu, ' ').trim();
    const subtitle = c.subtitle ? plain(c.subtitle).replace(/\s+/gu, ' ').trim() : '';
    const short = shortRowTitle(title);
    rows.push({
      id: waPickId(slug),
      title: short,
      description: clipWaText(
        [short === title ? '' : title, subtitle].filter((t) => t !== '').join(' · '),
        WA_LIST_DESCRIPTION_MAX,
      ),
    });
  }
  return rows;
}

/**
 * One assistant answer as a WhatsApp message (founder 2026-12-07): two or more products → a list message ("View
 * products"), its body without the card lines (over 1,024 characters → the product-preview text below); one product →
 * a "View product" button to its page with the product's name and price as a line and no address in the text (founder
 * 2026-12-08: "it didnt send the link as a button"; was a link preview plus the raw address); else the page button of
 * `pickWhatsAppButton` (a "See all lubricants" category link comes first: it is an open link). `kind` is logged with
 * `whatsapp_ai_replied`.
 */
export function buildWhatsAppReply(
  reply: Pick<AnswerResult, 'reply' | 'links' | 'cards' | 'faqLink'> &
    Partial<Pick<AnswerResult, 'listBrand' | 'listCategory'>>,
  style: ReplyStyle,
  origin: string,
): {
  kind: 'text' | 'list';
  body: string;
  extra?: WhatsAppLinkButton | WhatsAppListMessage;
  preview: boolean;
} {
  const rows = productListRows(reply.cards);
  // A product message never goes out with only a heading or nothing above it (founder 2026-12-09: "Matching products:").
  const r =
    rows.length > 0 && isBareHeading(reply.reply)
      ? {
          ...reply,
          links: [],
          reply: productListBody(style, {
            brand: reply.listBrand ?? null,
            category: reply.listCategory ?? null,
            count: rows.length,
          }),
        }
      : reply;
  if (rows.length >= 2) {
    const body = formatWhatsAppReply(r, origin, undefined, { withCards: false });
    if (body.length <= WA_INTERACTIVE_BODY_MAX && body !== '')
      return {
        kind: 'list',
        body,
        extra: {
          button: waText(style, 'list_button'),
          section: categoryLabel(style, reply.listCategory) ?? waText(style, 'list_section'),
          rows,
        },
        preview: false,
      };
  }
  const previewHref = productPreviewHref(r);
  const product = previewHref ? r.cards.find((c) => c.href === previewHref) : undefined;
  const productUrl = previewHref ? siteUrl(origin, previewHref) : null;
  if (previewHref && product && productUrl) {
    const title = plain(product.title).replace(/\s+/gu, ' ').trim();
    const subtitle = product.subtitle ? plain(product.subtitle).trim() : '';
    const text = formatWhatsAppReply(r, origin, undefined, { withCards: false });
    const body = [text, `• ${title}${subtitle ? ` (${subtitle})` : ''}`].filter((t) => t !== '').join('\n\n');
    if (body.length <= WA_INTERACTIVE_BODY_MAX)
      return {
        kind: 'text',
        body,
        extra: { label: waText(style, 'view_product'), url: productUrl },
        preview: false,
      };
    // Too long for a button message: the old text with the link preview.
    return { kind: 'text', body: formatWhatsAppReply(r, origin, undefined, { previewHref }), preview: true };
  }
  const button = pickWhatsAppButton(r, origin);
  return {
    kind: 'text',
    body: formatWhatsAppReply(r, origin, button?.href),
    ...(button ? { extra: { label: button.label, url: button.url } } : {}),
    preview: false,
  };
}

/** Longest "Made for …" text in a pick reply. */
const MADE_FOR_MAX = 160;
/** Longest spec line and intro sentence on a product card (the body must stay under WhatsApp's 1,024). */
const SPEC_MAX = 120;
const INTRO_MAX = 240;
/** Longest product name on a card. */
const NAME_MAX = 100;

/** Integer paise → "₹450" or "₹389.50" (whole rupees carry no decimals; Indian grouping). */
export function rupeesText(paise: number): string {
  const whole = Math.floor(paise / 100);
  const frac = paise % 100;
  const grouped = whole.toLocaleString('en-IN');
  return `₹${grouped}${frac === 0 ? '' : `.${String(frac).padStart(2, '0')}`}`;
}

/**
 * The photo WhatsApp fetches for a card's header: our JPEG route at 640 px (Meta takes JPEG or PNG only; the stored
 * copies are WebP). Needs the API's public https address; without a photo or that address there is no image header.
 */
export function waPhotoUrl(
  photoId: string | null | undefined,
  apiBase: string | null | undefined,
): string | null {
  if (!photoId || !apiBase?.startsWith('https://')) return null;
  return `${apiBase.replace(/\/+$/u, '')}/v1/product-photos-jpeg/${photoId}/640`;
}

/**
 * The card's delivery line (founder 2026-12-15, spec 18 "Delivery answers"): a product we order in says its own range;
 * with the customer's PIN known the offer's real days are shown; with no PIN a shop offer says in words that selected
 * Raipur PIN codes get 1-day delivery (the PIN list is never printed). Never a flat number the offer does not carry.
 */
export function cardDeliveryLine(
  p: Pick<AssistantProductDetail, 'leadDays' | 'deliveryKind' | 'leadDaysMin' | 'leadDaysMax'>,
  style: ReplyStyle,
  opts: { pincode?: string | null; oneDayAreas?: boolean } = {},
): string {
  const days = (n: number) =>
    waText(style, n === 1 ? 'card_delivery_one' : 'card_delivery_other').replace('{days}', String(n));
  if (p.deliveryKind === 'on_order' && typeof p.leadDaysMin === 'number' && typeof p.leadDaysMax === 'number')
    return p.leadDaysMin === p.leadDaysMax
      ? days(p.leadDaysMin)
      : waText(style, 'card_delivery_range')
          .replace('{min}', String(p.leadDaysMin))
          .replace('{max}', String(p.leadDaysMax));
  if (p.deliveryKind === 'shop' && !opts.pincode && opts.oneDayAreas)
    return waText(style, 'card_delivery_selected');
  return p.leadDays === null || p.leadDays === undefined || p.leadDays < 1
    ? waText(style, 'card_delivery_none')
    : days(p.leadDays);
}

/**
 * A product as one WhatsApp card (founder 2026-12-09, after "HP HP Racer Synth 10W-30" and a bare button): photo
 * header (text header when there is no photo), an intro line, the name, one spec line (spec · pack), the price with the
 * MRP struck through and the saving, delivery and payment notes, "Made for …", and a "View & order" button. The
 * saving is computed in integer paise and shown only from 1 %. Catalogue and partner text is neutralised; the address
 * is server-built from the slug. The body is trimmed line by line (last first) to fit WhatsApp's 1,024 characters.
 * `intro` is the model's own sentence when the card answers a question; else a stock line.
 */
export function formatWhatsAppPick(
  p: AssistantProductDetail,
  style: ReplyStyle,
  origin: string,
  opts: {
    photoUrl?: string | null;
    intro?: string | null;
    /** The customer's PIN when known (the detail was read for it): then the offer's own days are shown. */
    pincode?: string | null;
    /** The admin has PIN codes with 1-day delivery: with no PIN known, a shop offer says so in words. */
    oneDayAreas?: boolean;
  } = {},
): { body: string; button: WhatsAppLinkButton } {
  const name = plain(productCardTitle(p.brand, p.name)).replace(/\s+/gu, ' ').trim().slice(0, NAME_MAX);
  const intro = opts.intro ? clipWaText(plain(opts.intro).replace(/\s+/gu, ' '), INTRO_MAX) : '';
  const specLine = clipWaText(
    [p.spec ? plain(p.spec) : '', p.pack ? plain(p.pack) : '']
      .map((t) => t.replace(/\s+/gu, ' ').trim())
      .filter((t) => t !== '')
      .join(' · '),
    SPEC_MAX,
  );
  const lines: string[] = [intro || waText(style, 'card_intro'), '', `*${name}*`];
  if (specLine) lines.push(specLine);
  if (p.pricePaise === null) lines.push(waText(style, 'card_no_price'));
  else {
    const hasMrp = typeof p.mrpPaise === 'number' && p.mrpPaise > p.pricePaise;
    const price = waText(style, 'pick_price').replace('{price}', rupeesText(p.pricePaise));
    lines.push(
      hasMrp
        ? `${price}  ~${waText(style, 'card_mrp').replace('{mrp}', rupeesText(p.mrpPaise ?? 0))}~`
        : price,
    );
    if (hasMrp) {
      const saving = (p.mrpPaise ?? 0) - p.pricePaise;
      const percent = Math.floor((saving * 100) / (p.mrpPaise ?? 1));
      if (percent >= 1)
        lines.push(
          waText(style, 'card_save')
            .replace('{saving}', rupeesText(saving))
            .replace('{percent}', String(percent)),
        );
    }
    lines.push(cardDeliveryLine(p, style, opts), waText(style, 'card_pay'));
  }
  const madeFor = p.madeFor ? clipWaText(plain(p.madeFor).replace(/\s+/gu, ' '), MADE_FOR_MAX) : '';
  if (madeFor) lines.push(waText(style, 'pick_made_for').replace('{vehicle}', madeFor));
  while (Array.from(lines.join('\n')).length > WA_INTERACTIVE_BODY_MAX && lines.length > 3) lines.pop();
  const path = `${p.locale === 'hi' ? '/hi' : ''}/shop/${p.slug}`;
  const photo = opts.photoUrl?.startsWith('https://') ? opts.photoUrl : null;
  return {
    body: clipWaText(lines.join('\n'), WA_INTERACTIVE_BODY_MAX),
    button: {
      label: clipWaText(waText(style, 'card_view'), WA_BUTTON_LABEL_MAX),
      url: siteUrl(origin, path) ?? tagBotUrl(`${origin.replace(/\/+$/u, '')}/shop`, 'product'),
      header: photo ? { image: photo } : { text: clipWaText(name, WA_HEADER_TEXT_MAX) },
    },
  };
}
