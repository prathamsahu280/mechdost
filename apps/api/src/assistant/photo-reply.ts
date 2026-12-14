import type { AssistantCard, ReplyStyle } from '@mechdost/shared/assistant';
import { WA_INTERACTIVE_BODY_MAX, WA_REPLY_MAX, clipWaText } from '@mechdost/shared/whatsapp-autoreply';
import type { WhatsAppLinkButton, WhatsAppListMessage } from '../notify/whatsapp';
import type { PhotoMatch } from './photo-match';
import { cardSubtitle, productCardTitle, type AssistantProductDetail } from './tools';
import { formatWhatsAppPick, productListRows, waPhotoUrl, waText } from './whatsapp-format';

/**
 * The WhatsApp message for a photo lookup outcome (founder 2026-12-14; spec 18 "Photo lookup"). Built only from fixed
 * locale strings and catalogue rows (name, price, link), never from the model's words: nothing the catalogue did not
 * return is stated. The one-line privacy notice is added to the first photo reply of a conversation; the notice has
 * priority over the sign-up invite, which the caller adds afterwards only if it still fits.
 */
export type PhotoOutcome = 'photo_exact' | 'photo_similar' | 'photo_none' | 'photo_not_part';

export interface PhotoReply {
  outcome: PhotoOutcome;
  body: string;
  extra?: WhatsAppLinkButton | WhatsAppListMessage;
  /** The WhatsApp message kind for analytics: a plain text, a product list, a product card. */
  format: 'text' | 'list' | 'pick';
  /** Slugs of the products shown (sales events). */
  slugs: string[];
}

/** The body plus the notice, shortened line by line from the end (never the first three lines) until it fits `max`. */
export function withNotice(body: string, notice: string | null, max: number): string {
  if (!notice) return clipWaText(body, max);
  const tail = `\n\n${notice}`;
  const lines = body.split('\n');
  while (lines.join('\n').length + tail.length > max && lines.length > 3) lines.pop();
  return clipWaText(lines.join('\n'), max - tail.length) + tail;
}

export function buildPhotoReply(
  match: PhotoMatch,
  style: ReplyStyle,
  opts: {
    origin: string;
    apiOrigin?: string | null | undefined;
    /** The exact product's card data (`productDetail`); null when it vanished meanwhile. */
    detail: AssistantProductDetail | null;
    /** Add the privacy line (the first photo reply of the conversation). */
    notice: boolean;
  },
): PhotoReply {
  const notice = opts.notice ? waText(style, 'photo_privacy') : null;
  const plain = (key: 'photo_none' | 'photo_not_part', outcome: PhotoOutcome): PhotoReply => ({
    outcome,
    body: withNotice(waText(style, key), notice, WA_REPLY_MAX),
    format: 'text',
    slugs: [],
  });
  if (match.tier === 'not_part') return plain('photo_not_part', 'photo_not_part');
  if (match.tier === 'none') return plain('photo_none', 'photo_none');

  if (match.tier === 'exact' && opts.detail) {
    const card = formatWhatsAppPick(opts.detail, style, opts.origin, {
      photoUrl: waPhotoUrl(opts.detail.photoId, opts.apiOrigin),
      intro: waText(style, 'photo_exact').replace('{number}', match.number),
    });
    return {
      outcome: 'photo_exact',
      body: withNotice(card.body, notice, WA_INTERACTIVE_BODY_MAX),
      extra: card.button,
      format: 'pick',
      slugs: [opts.detail.slug],
    };
  }

  // Similar (or an exact product that vanished meanwhile): up to three rows to be checked against the label.
  const products = match.tier === 'similar' ? match.products : [match.product];
  const cards: AssistantCard[] = products.slice(0, 3).map((h) => ({
    kind: 'product',
    title: productCardTitle(h.brand, h.name),
    subtitle: cardSubtitle(h),
    href: `${style === 'hi' ? '/hi' : ''}/shop/${h.slug}`,
  }));
  const rows = productListRows(cards);
  if (rows.length === 0) return plain('photo_none', 'photo_none');
  return {
    outcome: 'photo_similar',
    body: withNotice(waText(style, 'photo_similar'), notice, WA_INTERACTIVE_BODY_MAX),
    extra: { button: waText(style, 'list_button'), section: waText(style, 'list_section'), rows },
    format: 'list',
    slugs: rows.map((r) => r.id.replace(/^p:/u, '')),
  };
}
