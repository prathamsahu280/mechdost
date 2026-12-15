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
  /** A real hand-off (a person replies in this chat, a ticket exists): the one place "a person will reply" is true. */
  teamReply?: boolean;
  /** The PIN's real answer (`deliveryReply`) when the customer's PIN is outside the 1-day list or the product is one we order in. */
  pinReplacement?: string | null;
  /** A product shown or named is one we order in (sell on order): 1 day is never true for it. */
  onOrder?: boolean;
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

export type OutgoingFix =
  'follow_up' | 'pin_list' | 'denial' | 'stock' | 'invite' | 'empty' | 'one_day' | 'price' | 'cut_off';

const IN_WORDS = {
  en: ' in selected Raipur PIN codes',
  hinglish: ' (chune hue Raipur PIN code mein)',
  hi: ' (चुने हुए रायपुर पिन कोड में)',
} as const;
const WORDS_MARK = /selected Raipur PIN|chune hue Raipur|चुने हुए रायपुर/iu;

/**
 * A promise of a follow-up that nobody keeps (lead 2026-12-16, conversation 12: "our team can help you match it"). Nobody calls
 * back, checks and tells, or matches a part by hand, so no reply may say so; only a real hand-off (`teamReply`) may say a person
 * replies here. Offers the customer acts on themselves ("type agent", "call us on …") are not promises.
 */
const FOLLOW_UP: readonly RegExp[] = [
  /\b(?:our|the|a|an)\s+(?:\w+\s+)?(?:team|person|staff|agent|expert|someone|executive)\b[^.?!]{0,50}\b(?:can|will|shall|would|may|is going to)\s+(?:help|assist|contact|call|reach|get back|reply|respond|check|look|follow|arrange|find|match|guide)/iu,
  /\b(?:someone|somebody)\s+(?:will|can|shall)\b/iu,
  /\bwe(?:'ll|\s+will|\s+shall|\s+can)\s+(?:check|look|find out|find|call|contact|get back|let you know|tell you|update|inform|arrange|reach out|follow up|ring|match|help you match|source)\b/iu,
  /\b(?:get|call|ring)\s+(?:you\s+)?back\b|\blet you know\b|\bwill\s+(?:call|contact|reach out to|update|inform|message)\s+you\b/iu,
  /\b(?:hum|ham|hamari\s+team|hamara\s+team|team|koi)\b[^.?!]{0,50}\b(?:batayenge|batayege|batayegi|bata\s+denge|bata\s+degi|call\s+kar(?:enge|egi)|sampark\s+kar(?:enge|egi)|contact\s+kar(?:enge|egi)|madad\s+kar(?:enge|egi)|jawab\s+(?:denge|degi)|dhoondh\s+(?:denge|degi)|arrange\s+kar(?:enge|egi))/iu,
  /\bwapas\s+call\b|\bpata\s+karke\s+bata/iu,
  /(?:हम|हमारी\s+टीम|टीम|कोई)[^।?!]{0,50}(?:बताएँगे|बताएंगे|बता\s+देंगे|संपर्क\s+करेगी|संपर्क\s+करेंगे|कॉल\s+करेंगे|कॉल\s+करेगी|मदद\s+करेगी|मदद\s+करेंगे|जवाब\s+देंगे|ढूँढ\s+देंगे|ढूंढ\s+देंगे)/u,
  /वापस\s+कॉल|पता\s+करके\s+बता/u,
];

const NOT_ABOUT_DELIVERY =
  /refund|replac|return|claim|support|reply|replies|respond|answer|warranty|cancel|rifund|वापस|बदल|वारंटी/iu;
const DELIVERY_EN = /deliver|ship|reach|arriv|dispatch/iu;
const DELIVERY_HINGLISH = /delivery|pahunch|aayega|aaega|milegi|mil jayegi|ho jayegi|hogi|hoga/iu;
const DELIVERY_HI = /डिलीवरी|पहुँच|पहुंच|मिलेगा|मिलेगी|होगी/u;
/** The words that promise "next day" in English, Hinglish and Hindi (Devanagari digits too). */
const PROMISE_EN =
  /\b(?:(?:in|within|by)\s+)?(?:about\s+)?(?:(?:1|one)[- ]day|(?:next|same)[- ]day|(?:24|twenty[- ]four)\s+hours?|tomorrow)\b(?:\s+delivery)?/giu;
const PROMISE_HINGLISH =
  /\b(?:(?:1|ek)\s+din\b(?:\s+(?:mein|me|ki))?(?:\s+(?:delivery|hogi|hoga))?|kal\s+tak|agle\s+din|ek\s+din\s+mein)(?=[\s.,!?]|$)/giu;
const PROMISE_HI =
  /(?<![\d०-९])(?:(?:1|१|एक)\s+दिन(?:\s+(?:में|की))?(?:\s+(?:डिलीवरी|होगी))?|अगले\s+दिन|कल\s+तक|(?:24|२४)\s+घंटे)/gu;

/** The sentence promises delivery in a day (about delivery, not a refund or a reply time). */
function oneDayClaim(sentence: string): boolean {
  if (NOT_ABOUT_DELIVERY.test(sentence)) return false;
  const test = (re: RegExp) => new RegExp(re.source, re.flags.replace('g', '')).test(sentence);
  return (
    (DELIVERY_EN.test(sentence) && test(PROMISE_EN)) ||
    (DELIVERY_HINGLISH.test(sentence) && test(PROMISE_HINGLISH)) ||
    (DELIVERY_HI.test(sentence) && test(PROMISE_HI))
  );
}

/** Whether any sentence of the text promises delivery in a day (used to decide if a PIN's real answer is needed). */
export function hasOneDayClaim(text: string): boolean {
  return text
    .split('\n')
    .some((line) => splitSentences(line).some((s) => oneDayClaim(s) && !WORDS_MARK.test(s)));
}

/** With no PIN known (or none in the list), the promise is said for the selected Raipur PIN codes, in words. */
function qualifyOneDay(sentence: string): string {
  if (WORDS_MARK.test(sentence) || !oneDayClaim(sentence)) return sentence;
  let out = sentence;
  if (DELIVERY_EN.test(out)) out = out.replace(PROMISE_EN, (m) => `${m}${IN_WORDS.en}`);
  if (DELIVERY_HINGLISH.test(out) && !WORDS_MARK.test(out))
    out = out.replace(PROMISE_HINGLISH, (m) => `${m}${IN_WORDS.hinglish}`);
  if (DELIVERY_HI.test(out) && !WORDS_MARK.test(out))
    out = out.replace(PROMISE_HI, (m) => `${m}${IN_WORDS.hi}`);
  return out;
}

/** The PIN the customer really gave: after the word PIN, or a message that is only a PIN; never any other six-digit number. */
export function customerPin(text: string): string | null {
  const t = ascii(text);
  let pin: string | null = null;
  for (const m of t.matchAll(
    /(?:pin\s?code|pincode|\bpin\b|पिन\s?कोड|पिनकोड|पिन)(?:\s+(?:is|hai|number|no\.?|नंबर|है))?\s*[:-]?\s*([1-9]\d{5})(?!\d)/giu,
  ))
    pin = m[1] ?? pin;
  for (const line of t.split('\n')) {
    const only = /^\s*([1-9]\d{5})\s*$/u.exec(line);
    if (only) pin = only[1] ?? pin;
  }
  return pin;
}

const RUPEE =
  /(?:(?<![A-Za-z0-9]|\d\s)(?:Rs(?:\.\s*|\s+)|INR\s+)|₹\s?)(\d+(?:,\d+)*)(\.\d{1,2})?(?![A-Za-z0-9])/giu;
/** A comma-grouped number is one price only when its grouping is already the Indian one (4,321 · 12,500 · 1,23,456). */
const INDIAN_GROUPED = /^\d{1,2}(?:,\d{2})*,\d{3}$/u;
/**
 * Prices in the Indian format with the rupee sign: ₹4,321, ₹1,00,000. Only a number that is clearly one price is changed:
 * plain digits, or digits already grouped the Indian way. "₹499,599 for both" (two prices) and "6203 RS 10" are left alone.
 */
function indianPrices(sentence: string): string {
  return sentence.replace(RUPEE, (m, whole: string, frac: string | undefined) => {
    if (whole.includes(',') && !INDIAN_GROUPED.test(whole)) return m;
    if (whole.endsWith(',') || whole.includes(',,')) return m;
    const n = Number(whole.replaceAll(',', ''));
    return Number.isSafeInteger(n) ? `₹${n.toLocaleString('en-IN')}${frac ?? ''}` : m;
  });
}

/** A prose line that stops mid-sentence is cut to its last whole sentence (never a card line or a short one). */
function trimCutOff(line: string): string {
  const t = line.trimEnd();
  if (t.length < 60 || !/[\p{L}\p{M}]$/u.test(t)) return line;
  const m = /^([\s\S]*[.!?।])\s+[^.!?।]*$/u.exec(t);
  return m?.[1] ?? line;
}

export function finalizeOutgoing(text: string, ctx: OutgoingContext): { text: string; fixes: OutgoingFix[] } {
  const fixes = new Set<OutgoingFix>();
  const pin = customerPin(ctx.customerText) ?? ctx.savedPin ?? null;
  const inList = pin !== null && ctx.oneDayPins.includes(pin);
  let replacementUsed = false;
  const listed = listedPins(text, ctx.oneDayPins, ctx.customerText);
  const mine = new Set(pinsIn(ctx.customerText));
  const drop = (sentence: string, hasLink: boolean): boolean => {
    if (listed.length > 0 && pinsIn(sentence).some((p) => listed.includes(p) && !mine.has(p))) {
      fixes.add('pin_list');
      return true;
    }
    if (hasLink)
      return ctx.registered && sentence.includes('utm_content=signup') ? (fixes.add('invite'), true) : false;
    if (!ctx.teamReply && FOLLOW_UP.some((re) => re.test(sentence))) {
      fixes.add('follow_up');
      return true;
    }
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
    const sentences = splitSentences(priced)
      .filter((s) => s.trim() === '' || !drop(s, false))
      .flatMap((s) => {
        if (!oneDayClaim(s) || WORDS_MARK.test(s)) return [s];
        // A 1-day claim stands only for a PIN in the list and a product a shop has listed; otherwise it is the PIN's own answer
        // when we have it (once), else said for the selected PIN codes.
        if (pin !== null && inList && !ctx.onOrder) return [s];
        fixes.add('one_day');
        if (pin !== null && ctx.pinReplacement) {
          if (replacementUsed) return [];
          replacementUsed = true;
          return [ctx.pinReplacement];
        }
        return [qualifyOneDay(s)];
      })
      .join(' ');
    const trimmed = trimCutOff(sentences);
    if (trimmed !== sentences) fixes.add('cut_off');
    kept.push(trimmed);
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
