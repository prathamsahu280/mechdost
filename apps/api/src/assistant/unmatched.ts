import { forTwoWheelerClass, forVehicleType, type TwoWheelerClass } from './vehicle-type';
import type { ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { tagBotUrl } from '@mechdost/shared/utm';
import { normaliseSpoken, type PartGuess } from './part-kind';
import { nextQuestion, type QuestionKey, type ThreadFacts } from './thread-facts';
import { partNumberCandidates } from './part-numbers';
import { filterByParts, namedParts } from './part-match';
import { productWordsIn } from './presearch';
import { hitBrandSlug, namedBrands } from './search-words';
import { asVehicleType, type AssistantData, type ProductHit, type ToolContext } from './tools';

/**
 * A part nobody could match (founder 2026-12-15: "not instantly deny but rather try and workaround it and get the
 * customer to register and then search on the website"; "make it smart"). In code: a looser search for near matches
 * ("these may fit, please check"), a guess of the kind of part, ONE question that narrows it, and a website link whose
 * search is checked to have results. Honest by construction: the reply never denies flatly, never says or implies we have
 * the part, can get it or will call back (`guardUnmatchedReply` swaps such text for the fixed fallback).
 */

const NEAR_MAX = 3;
const CATEGORY_WORD: Record<PartGuess['category'], string> = {
  bearings: 'bearing',
  lubricants: 'engine oil',
  tyres: 'tyre',
  batteries: 'battery',
};
const CATEGORY_SLUGS = new Set<string>(Object.keys(CATEGORY_WORD));

/** Looser searches, most specific first: the number without its prefix or suffix, the part type alone, the brand alone. */
export function nearQueries(
  query: string,
  guess: PartGuess | null,
  categoryHint: PartGuess['category'] | null = null,
): string[] {
  const out: string[] = [];
  const spoken = normaliseSpoken(query);
  if (spoken !== query) out.push(spoken);
  // The number without its prefix or suffix: "6203-2RS" → "6203", "XLTZ4A" → "XLTZ4" (read from what was written).
  for (const raw of query.split(/\s+/u)) {
    for (const piece of raw.split(/[-_./]/u)) {
      if (/^\d{4,}$/u.test(piece)) out.push(piece);
      else if (/^[A-Za-z]{2,}\d+[A-Za-z]+$/u.test(piece)) out.push(piece.replace(/[A-Za-z]+$/u, ''));
    }
  }
  const brand = namedBrands(spoken)[0];
  const category = guess?.category ?? categoryHint;
  const type = category ? CATEGORY_WORD[category] : null;
  if (type) out.push(type);
  if (brand && type) out.push(`${brand} ${type}`);
  else if (brand) out.push(brand);
  return [...new Set(out.filter((q) => q.trim().length >= 3 && q !== query))].slice(0, 4);
}

/** Up to three close products from the looser searches (shown as "may fit", never as a match). */
export async function nearMatches(
  data: AssistantData,
  ctx: ToolContext,
  query: string,
  guess: PartGuess | null,
  categoryHint: PartGuess['category'] | null = null,
  vehicleType: string | null = null,
  twoWheelerClass: TwoWheelerClass | null = null,
): Promise<ProductHit[]> {
  const seen = new Set<string>();
  const out: ProductHit[] = [];
  for (const q of nearQueries(query, guess, categoryHint)) {
    const hits = await data
      .searchProducts({
        query: q,
        vehicle: null,
        locale: ctx.locale,
        pincode: ctx.pincode,
        vehicleType: asVehicleType(vehicleType),
        twoWheelerClass,
      })
      .catch((): ProductHit[] => []);
    // A brand the customer named: only its products ever count as close (founder 2026-12-08).
    const brands = namedBrands(normaliseSpoken(query));
    const named = namedParts(query);
    const byBrand = brands.length > 0 ? hits.filter((x) => brands.includes(hitBrandSlug(x) ?? '')) : hits;
    // The part the customer named: another part of the brand (a battery for brake pads) is never close.
    const candidates = filterByParts(byBrand, named, { keepUnnamed: false });
    // The vehicle's own type only (a scooter gets two-wheeler batteries, never a car, tractor or generator one).
    const ordered = forTwoWheelerClass(forVehicleType(candidates, vehicleType), twoWheelerClass);
    for (const h of ordered) {
      if (seen.has(h.slug)) continue;
      seen.add(h.slug);
      out.push(h);
      if (out.length >= NEAR_MAX) return out;
    }
    if (out.length > 0) return out;
  }
  return out;
}

export interface WebsiteLink {
  /** The site path without the locale prefix (`/shop?q=6203`, `/shop?category=bearings`, `/shop`). */
  path: string;
  kind: 'search' | 'category' | 'shop';
}

/**
 * The page that gives a way forward: the shop search for the customer's own words when it has results, else the guessed
 * category when it has products, else the whole shop. Never a page with no results.
 */
export async function websiteLink(
  data: AssistantData,
  ctx: ToolContext,
  input: { query: string; guess: PartGuess | null; categoryHint?: PartGuess['category'] | null },
): Promise<WebsiteLink> {
  const has = async (q: string) =>
    (
      await data
        .searchProducts({ query: q, vehicle: null, locale: ctx.locale, pincode: ctx.pincode })
        .catch((): ProductHit[] => [])
    ).length > 0;
  // The search in the link is only ever a part number the recogniser accepted or the catalogue's own product words:
  // never the customer's other words (a name, an address), which would reach the site's logs.
  const part = partNumberCandidates(input.query).numbers[0];
  const words = part ?? productWordsIn(normaliseSpoken(input.query)).join(' ');
  if (words !== '' && /^[A-Za-z0-9 ]{3,40}$/u.test(words) && (await has(words)))
    return { path: `/shop?q=${encodeURIComponent(words)}`, kind: 'search' };
  const category = input.guess?.category ?? input.categoryHint ?? null;
  if (category && CATEGORY_SLUGS.has(category) && (await has(CATEGORY_WORD[category])))
    return { path: `/shop?category=${category}`, kind: 'category' };
  return { path: '/shop', kind: 'shop' };
}

/** The tagged address of a website link (`utm_content=product`). Nothing about the part goes into the tags. */
export function taggedWebsiteUrl(origin: string, locale: 'en' | 'hi', link: WebsiteLink): string {
  return tagBotUrl(`${origin.replace(/\/+$/u, '')}${locale === 'hi' ? '/hi' : ''}${link.path}`, 'product');
}

const t = (style: ReplyStyle, key: string): string => {
  const a = (style === 'hi' ? hi : en).assistant as Record<string, string | undefined>;
  const h = en.assistant as Record<string, string | undefined>;
  return (style === 'hinglish' ? h[`${key}_hinglish`] : a[key]) ?? '';
};

const NO_FACTS: ThreadFacts = {
  vehicle: null,
  position: null,
  engine: null,
  brand: null,
  pin: null,
  part: null,
};

/** What the miss reply needs to choose its words: the guess, near products shown, the saved vehicle, what the thread told us. */
export interface MissWords {
  guess: PartGuess | null;
  nearShown: boolean;
  savedVehicle: string | null;
  facts?: ThreadFacts;
}

/** The text of one narrowing question (a saved vehicle makes it a yes or no). */
export function questionText(style: ReplyStyle, key: QuestionKey, savedVehicle: string | null): string {
  if (key === 'saved') return t(style, 'srv_wa_unmatched_q_saved').replace('{vehicle}', savedVehicle ?? '');
  return t(style, `srv_wa_unmatched_q_${key}`);
}

/** The one question that narrows the part most from what is still missing; '' when nothing useful is missing. */
export function narrowingQuestion(style: ReplyStyle, input: MissWords): string {
  const key = nextQuestion(input.guess, input.facts ?? NO_FACTS, input.savedVehicle);
  return key ? questionText(style, key, input.savedVehicle) : '';
}

/** The fixed first-miss reply: used when the model's words are unusable, and for a photo that matched nothing. */
export function unmatchedFallback(style: ReplyStyle, input: MissWords): string {
  return [
    t(style, 'srv_wa_unmatched_miss'),
    input.guess
      ? t(style, `srv_wa_unmatched_guess_${input.guess.kind}`).replace('{code}', input.guess.code)
      : '',
    input.nearShown ? t(style, 'srv_wa_unmatched_near') : '',
    narrowingQuestion(style, input),
  ]
    .filter((x) => x !== '')
    .join(' ');
}

/** The second miss on the same part: no more questions, the website, and the way to a person. */
export const unmatchedSecond = (style: ReplyStyle): string => t(style, 'srv_wa_unmatched_second');
export const unmatchedAgentLine = (style: ReplyStyle): string => t(style, 'srv_wa_unmatched_agent');
export const unmatchedLinkLine = (style: ReplyStyle, url: string): string =>
  t(style, 'srv_wa_unmatched_link').replace('{link}', url);

const FLAT_DENIAL =
  /(?:could\s*n.?t|can.?t|cannot|could\s+not|did\s*n.?t)\s+find\b[^.?!]{0,70}\b(?:in|from)\s+(?:our|the)\s+(?:mechdost\s+)?(?:catalogue|catalog|range|store)\b|\bnot\s+(?:in|found\s+in)\s+(?:our|the)\s+(?:mechdost\s+)?(?:catalogue|catalog|stock|store|range)\b|(?:search|catalogue|catalog)\s+(?:mein|me)\s+nahi\b|कैटलॉग\s+में\s+नहीं|\b(?:we|i)\s+(?:do\s*not|don'?t|dont)\s+have\b|\bnot\s+(?:in|available\s+in)\s+(?:our\s+)?(?:catalogue|catalog|stock|store|range)\b|\bout\s+of\s+stock\b|\bnot\s+available\b|\bno\s+such\s+(?:part|product)\b|\bnot\s+found\b|\bhamare\s+(?:paas|catalogue)\s+nahi\b|\bnahi\s+(?:hai|milega|milta)\b|नहीं\s+है|उपलब्ध\s+नहीं|नहीं\s+मिलेगा/iu;
const CLAIMS_PART =
  /\bwe\s+(?:do\s+)?have\s+(?:it|that|this|the)\b|\bit(?:\s+is|'s)\s+available\b|\bin\s+stock\b|\bwe\s+can\s+(?:get|arrange|order|source)\b|\bwill\s+(?:call|get\s+back|arrange)\b|\b(?:are|is)\s+in\s+(?:the|our)\s+(?:shop|store|catalogue)\b|\bavailable\s+to\s+order\b|order\s+ke\s+liye\s+available|ऑर्डर\s+के\s+लिए\s+उपलब्ध|\bhamare\s+paas\s+hai\b|\bmil\s+jayega\b|हमारे\s+पास\s+है|मिल\s+जाएगा|कॉल\s+करेंगे/iu;

/** The model's own honest "I did not find this exact part" (English, Hinglish, Hindi): the guard's line is then not added. */
const HONEST_MISS =
  /\b(?:could\s*n.?t|can.?t|cannot|could\s+not|did\s*n.?t|not\s+able\s+to)\s+find\b|\bnahi\s+mil(?:a|i|\s+(?:paya|payi|raha|rahi))\b|\bnahi\s+dikh\w*|नहीं\s+(?:मिला|मिली|मिल\s+(?:पाया|पाई|रहा|रही))/iu;

/** A request that asks for the one detail without a question mark ("tell me your vehicle", "vehicle bataiye"). */
const ASKS =
  /\b(?:tell me|let me know|send me|share|bataiye|bataiyega|batao|bataiye|bata do|bhejiye|bhejein)\b|बताइए|बताएं|बताइये|भेजिए|भेजें/iu;

export const flatDenial = (text: string): boolean => FLAT_DENIAL.test(text);
export const claimsPart = (text: string): boolean => CLAIMS_PART.test(text);

/**
 * The model's words for a missed part, or the fixed fallback when they are a flat denial, claim or imply we have the part,
 * or (first miss) ask nothing.
 */
/** The model points at product cards ("these may fit, please check them before ordering"). */
const POINTS_AT_CARDS =
  /\b(?:these|they|those)\s+(?:may|might|could)\s+fit\b|\bplease\s+check\s+(?:them|these)\b(?!\s+(?:with|by|against|from)\b)|\bshown\s+below\b|ये\s+फ़?िट\s+हो\s+सकत|ye\s+fit\s+ho\s+sakte/iu;

export function guardUnmatchedReply(
  text: string,
  style: ReplyStyle,
  input: MissWords,
): { text: string; mode: 'kept' | 'trimmed' | 'asked' | 'replaced' } {
  const sentences = text.trim() === '' ? [] : text.trim().split(/(?<=[.!?।])\s+/u);
  // With no close product shown, "these may fit, please check them" points at nothing: it goes too.
  const kept = sentences.filter(
    (x) => !(flatDenial(x) || claimsPart(x) || (!input.nearShown && POINTS_AT_CARDS.test(x))),
  );
  if (kept.length === 0) return { text: unmatchedFallback(style, input), mode: 'replaced' };
  const joined = kept.join(' ');
  const asks = /[?？]/u.test(joined) || ASKS.test(joined);
  const missing = narrowingQuestion(style, input);
  // Only the denying or claiming sentence goes; the honest first line takes its place and the useful rest stays. When
  // something useful is still missing and the model asked nothing, the one question is added to its words.
  // A kept sentence that already says it honestly ("I couldn't find that exact one yet") is not said a second time.
  const saysMiss = kept.some((x) => HONEST_MISS.test(x));
  const body = [
    ...(kept.length === sentences.length || saysMiss ? [] : [t(style, 'srv_wa_unmatched_miss')]),
    ...kept,
  ];
  if (missing !== '' && !asks) body.push(missing);
  const out = body.join(' ');
  return {
    text: kept.length === sentences.length && body.length === kept.length ? text : out,
    mode: missing !== '' && !asks ? 'asked' : kept.length === sentences.length ? 'kept' : 'trimmed',
  };
}

/** The model's own words admit the miss ("I could not find ..."): the reply is a missed part even if related products were found. */
const ADMITS_MISS =
  /\b(?:could\s*n.?t|can.?t|cannot|could\s+not|did\s*n.?t|not\s+able\s+to)\s+find\b|\bnot\s+found\b|\b(?:closest|nearest)\s+(?:\w+\s+)?(?:match|one|option)\b|\bnahi\s+mil|नहीं\s+मिल/iu;
export const admitsMiss = (text: string): boolean => ADMITS_MISS.test(text);

/** The per-request context block that tells the model how to word a missed part (never in the cached prompt). */
export function unmatchedContext(input: {
  guess: PartGuess | null;
  nearShown: boolean;
  savedVehicle: string | null;
  remembered: string | null;
  /** The key of the one question still worth asking, or null = ask nothing. */
  missing: QuestionKey | null;
}): string {
  return [
    'part not found exactly (the app adds the website link and any sign-up line itself).',
    'Never answer "we do not have it" or "not in our catalogue". Say in one short natural sentence that you could not find that exact one yet. Never say or imply that we have the part, can get it, will arrange it or will call back; if asked directly "do you have it", the honest answer is "I could not find that exact one yet".',
    input.guess
      ? `guess: the code ${input.guess.code} is usually a ${input.guess.kind.replace('_', ' ')}; say it is a guess and never state fitment, interchange or a vehicle for it.`
      : 'guess: none; do not invent what the code is.',
    input.nearShown
      ? 'close products are shown by the app below your message: say "these may fit, please check", never that one matches.'
      : 'no close products found.',
    input.savedVehicle
      ? `saved vehicle of this customer: ${input.savedVehicle}; you may ask if it is for that.`
      : '',
    input.remembered ? `already known from this conversation (never ask again): ${input.remembered}.` : '',
    input.missing
      ? `Ask exactly ONE question, and only this one: ${input.missing === 'bearing' ? 'where the bearing is fitted' : input.missing === 'oil' ? 'petrol, diesel or bike' : input.missing === 'part' ? 'which part it is' : input.missing === 'saved' ? 'whether it is for the saved vehicle' : 'which vehicle and model it is for'}. Never ask for anything listed as already known.`
      : 'Ask NO question: nothing useful is missing. Say what you found and point to the website.',
    'Sound like a helpful parts-counter person: short, natural, no bullet lists, do not repeat wording from your earlier replies.',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

const LINK_LEAD = ['en', 'hinglish', 'hi'].map(
  (st) =>
    t(st as ReplyStyle, 'srv_wa_unmatched_link')
      .split('{link}')[0]
      ?.trim() ?? '',
);

/** An earlier reply of the conversation already carried the "more options on the website" line (a miss). */
export const hadMissLine = (replies: readonly string[]): boolean =>
  replies.some((r) => LINK_LEAD.some((lead) => lead !== '' && r.includes(lead)));

const words = (text: string): Set<string> =>
  new Set(
    normaliseSpoken(text)
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3),
  );

/** Two asks are the same part: they share a part number, or most of their words. In memory only; nothing is stored. */
export function sameAsk(a: string, b: string): boolean {
  const na = partNumberCandidates(a).numbers;
  if (na.some((n) => partNumberCandidates(b).numbers.includes(n))) return true;
  const wa = words(a);
  const wb = words(b);
  const shared = [...wa].filter((w) => wb.has(w)).length;
  return shared >= 1 && shared / (wa.size + wb.size - shared) >= 0.5;
}

/**
 * This is the customer's second miss on the same part: an earlier reply of this conversation carried the "more options on
 * the website" line (so that ask was a miss) and the customer message before it asks for the same thing. Compared from the
 * thread's own messages in memory; no part, number or label is stored anywhere to make this work.
 */
export function isSecondMiss(turns: readonly { role: 'user' | 'assistant'; text: string }[]): boolean {
  const current = turns.at(-1)?.text ?? '';
  for (let i = turns.length - 2; i >= 1; i -= 1) {
    const turn = turns[i];
    const asked = turns[i - 1];
    if (turn?.role !== 'assistant' || asked?.role !== 'user') continue;
    if (LINK_LEAD.some((lead) => lead !== '' && turn.text.includes(lead)) && sameAsk(asked.text, current))
      return true;
  }
  return false;
}

/**
 * For an oil grade, a tyre size or a battery size that the catalogue search DID answer: the products are shown, then the one
 * question that narrows them (oil: petrol, diesel or bike; tyre and battery: the vehicle), nothing already known. Null for any
 * other kind of code.
 */
export function specSearchContext(
  guess: PartGuess | null,
  facts: ThreadFacts,
  savedVehicle: string | null,
): string | null {
  if (!guess || guess.kind === 'bearing') return null;
  const name = { oil_grade: 'an oil grade', tyre_size: 'a tyre size', battery: 'a battery model code' }[
    guess.kind
  ];
  const key = nextQuestion(guess, facts, savedVehicle);
  const ask = key
    ? `Ask exactly ONE question after them: ${key === 'oil' ? 'petrol, diesel or bike' : key === 'saved' ? 'whether it is for the saved vehicle' : 'which vehicle and model it is for'}.`
    : 'Ask NO question: nothing useful is missing.';
  return `spec search: the customer typed ${name} (${guess.code}), a spec the catalogue search matched. Show the products found as they are; never say "not found". ${ask}`;
}
