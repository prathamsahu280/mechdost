import type { ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { deliveryReply } from './delivery';
import type { PartGuess } from './part-kind';
import type { ThreadFacts } from './thread-facts';
import { claimsPart, flatDenial, unmatchedFallback } from './unmatched';

/**
 * The last check every assistant message passes, whatever path built it (review 2026-12-15): the normal answer, a missed
 * part, a product card or list text, a photo reply, an FAQ, the sign-up line, the delivery answer, a hand-off or fallback.
 * One function so no branch can forget a rule: (1) the admin's 1-day PIN list is never printed (the one PIN the customer
 * wrote may be repeated); (2) no stock claim (stock tracking is off); (3) for a part nobody matched, no flat denial and no
 * claim that we have it; (4) no invitation to register for a customer who has an account. Only the sentences that break a
 * rule are removed; a reply that would end up empty is replaced by a short fixed sentence in the same language, so what goes
 * out is never empty, cut off or ungrammatical.
 */
export interface OutgoingContext {
  style: ReplyStyle;
  /** The admin's `delivery.one_day_pincodes`. */
  oneDayPins: readonly string[];
  /** Everything the customer wrote in this conversation window (the PINs they gave are theirs to see repeated). */
  customerText: string;
  registered: boolean;
  /** The PIN of the customer's saved address (registered numbers): then "1 day" may be the offer's own time. */
  savedPin?: string | null;
  /** The reply carries real products (cards or a list), so a "found" line is true. */
  hasProducts: boolean;
  /** Set when the message is about a part nobody matched: the codes the fixed fallback needs. */
  unmatched: {
    guess: PartGuess | null;
    nearShown: boolean;
    savedVehicle: string | null;
    facts?: ThreadFacts;
  } | null;
}

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const ascii = (text: string): string =>
  text.replace(/[०-९]/gu, (d) => String(DEVANAGARI_DIGITS.indexOf(d))).normalize('NFKC');

/** Six-digit PIN codes written in a text, however the digits are spaced or dashed or written (Devanagari too). */
export function pinsIn(text: string): string[] {
  const t = ascii(text);
  const out = new Set<string>();
  for (const m of t.matchAll(/(?<!\d)(?:\d[ \u00a0.-]?){5}\d(?!\d)/gu)) {
    const pin = m[0].replace(/\D/gu, '');
    if (/^[1-9]/u.test(pin)) out.add(pin);
  }
  return [...out];
}

/** Configured PINs the reply prints that the customer did not write: two or more, or a range that spans two or more. */
function listedPins(text: string, oneDay: readonly string[], customerText: string): string[] {
  const mine = new Set(pinsIn(customerText));
  const found = pinsIn(text).filter((p) => oneDay.includes(p) && !mine.has(p));
  const t = ascii(text);
  for (const m of t.matchAll(/(\d{6})\s*(?:-|–|—|to|se|से|tak|तक)\s*(\d{6})/giu)) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    const inside = oneDay.filter(
      (p) => Number(p) >= Math.min(a, b) && Number(p) <= Math.max(a, b) && !mine.has(p),
    );
    if (inside.length >= 2) found.push(...inside);
  }
  const unique = [...new Set(found)];
  return unique.length >= 2 ? unique : [];
}

const STOCK =
  /\b(?:in|out of)[ -]stock\b|\bstock\s+(?:mein|me|available|hai)\b|\b\d+\s+(?:units?|pieces?)\s+(?:left|available)\b|स्टॉक\s+(?:में|खत्म|ख़त्म)|स्टॉक\s+है/iu;
const INVITE =
  /\b(?:register\w*|sign[ -]?up|create\s+(?:a\s+|an\s+|your\s+)?(?:free\s+)?account|account\s+banakar)\b|रजिस्टर|साइन[ -]?अप|खाता\s+बना/iu;

const t = (style: ReplyStyle, key: 'srv_wa_guard_empty'): string =>
  style === 'hinglish' ? en.assistant.srv_wa_guard_empty_hinglish : (style === 'hi' ? hi : en).assistant[key];

const splitSentences = (line: string): string[] => line.split(/(?<=[.!?।])\s+/u);

export type OutgoingFix = 'pin_list' | 'denial' | 'stock' | 'invite' | 'empty' | 'one_day' | 'price';

const IN_WORDS = {
  en: ' in selected Raipur PIN codes',
  hinglish: ' (chune hue Raipur PIN code mein)',
  hi: ' (चुने हुए रायपुर पिन कोड में)',
} as const;
const WORDS_MARK = /selected Raipur PIN|chune hue Raipur|चुने हुए रायपुर/iu;

/**
 * With no PIN known, a 1-day promise is only true in the selected Raipur PIN codes: the sentence says so in words. Only a
 * sentence about delivery is touched; one that already says it is left as it is.
 */
function qualifyOneDay(sentence: string): string {
  if (WORDS_MARK.test(sentence)) return sentence;
  let out = sentence;
  if (/deliver|ship|reach|arriv/iu.test(out))
    out = out.replace(
      /\b(?:(?:in|within)\s+)?(?:about\s+)?(?:1|one)[- ]day\b(?:\s+delivery)?/giu,
      (m) => `${m}${IN_WORDS.en}`,
    );
  if (/delivery|pahunch|aayega|milegi|hogi/iu.test(out) && !WORDS_MARK.test(out))
    out = out.replace(
      /\b1\s+din(?:\s+(?:mein|me|ki))?(?:\s+(?:delivery|hogi|hoga))?(?=[\s.,!?]|$)/giu,
      (m) => `${m}${IN_WORDS.hinglish}`,
    );
  if (/डिलीवरी|पहुँच|पहुंच/u.test(out) && !WORDS_MARK.test(out))
    out = out.replace(
      /(?<![\d०-९])1\s+दिन(?:\s+(?:में|की))?(?:\s+(?:डिलीवरी|होगी))?/gu,
      (m) => `${m}${IN_WORDS.hi}`,
    );
  return out;
}

const RUPEE = /(?:₹\s?|\bRs(?:\.\s*|\s+)|\bINR\s+)(\d+(?:,\d{2,3})*)(\.\d{1,2})?/giu;
/** Prices in the Indian format with the rupee sign: ₹4,321, ₹1,00,000. */
function indianPrices(sentence: string): string {
  return sentence.replace(RUPEE, (m, whole: string, frac: string | undefined) => {
    const n = Number(whole.replaceAll(',', ''));
    return Number.isSafeInteger(n) ? `₹${n.toLocaleString('en-IN')}${frac ?? ''}` : m;
  });
}

export function finalizeOutgoing(text: string, ctx: OutgoingContext): { text: string; fixes: OutgoingFix[] } {
  const fixes = new Set<OutgoingFix>();
  const pinKnown = pinsIn(ctx.customerText).length > 0 || Boolean(ctx.savedPin);
  const listed = listedPins(text, ctx.oneDayPins, ctx.customerText);
  const mine = new Set(pinsIn(ctx.customerText));
  const drop = (sentence: string, hasLink: boolean): boolean => {
    if (listed.length > 0 && pinsIn(sentence).some((p) => listed.includes(p) && !mine.has(p))) {
      fixes.add('pin_list');
      return true;
    }
    if (hasLink)
      return ctx.registered && sentence.includes('utm_content=signup') ? (fixes.add('invite'), true) : false;
    if (STOCK.test(sentence)) {
      fixes.add('stock');
      // About a part nobody matched, "in stock" claims we have it.
      if (ctx.unmatched) fixes.add('denial');
      return true;
    }
    if (ctx.unmatched && (flatDenial(sentence) || claimsPart(sentence))) {
      fixes.add('denial');
      return true;
    }
    if (ctx.registered && INVITE.test(sentence)) {
      fixes.add('invite');
      return true;
    }
    return false;
  };
  const lines = text.split('\n');
  const kept: string[] = [];
  const links: string[] = [];
  for (const line of lines) {
    const hasLink = /https?:\/\//u.test(line);
    if (hasLink) {
      if (!drop(line, true)) {
        kept.push(line);
        links.push(line);
      }
      continue;
    }
    // Prices first, on the whole line ("Rs. 450" holds a full stop), then each sentence is checked and said.
    const priced = indianPrices(line);
    if (priced !== line) fixes.add('price');
    kept.push(
      splitSentences(priced)
        .filter((s) => s.trim() === '' || !drop(s, false))
        .map((s) => {
          const said = pinKnown ? s : qualifyOneDay(s);
          if (said !== s) fixes.add('one_day');
          return said;
        })
        .join(' '),
    );
  }
  const tidy = (parts: string[]) =>
    parts
      .join('\n')
      .replace(/\n{3,}/gu, '\n\n')
      .trim();
  if (fixes.size === 0 && text.trim() !== '') return { text, fixes: [] };
  let out = tidy(kept);
  const nonLink = tidy(kept.filter((l) => !links.includes(l)));
  if (ctx.unmatched && fixes.has('denial'))
    // A denial or a claim about the part nobody matched: the fixed honest sentence replaces the words, the links stay.
    out = tidy([unmatchedFallback(ctx.style, ctx.unmatched), '', ...links]);
  else if (nonLink === '') {
    fixes.add('empty');
    const base = ctx.unmatched
      ? unmatchedFallback(ctx.style, ctx.unmatched)
      : ctx.hasProducts
        ? t(ctx.style, 'srv_wa_guard_empty')
        : fixes.has('pin_list')
          ? deliveryReply(ctx.style, null, null, ctx.oneDayPins).text
          : t(ctx.style, 'srv_wa_guard_empty');
    out = tidy([base, '', ...links]);
  }
  return { text: out, fixes: [...fixes] };
}
