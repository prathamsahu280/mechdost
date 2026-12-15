/**
 * The customer's PIN code, worked out by ONE rule for every path (fixed delivery answer, model answer, last outgoing check,
 * WhatsApp and website). Final review 2026-12-16: three places guessed it in their own way, so an older or saved PIN in the
 * 1-day list could win over the new one the customer had just written, and a false "1 day" went out. Doubt means "not known":
 * the reply then says "selected Raipur PIN codes" in words, which is always true.
 */

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const ascii = (text: string): string =>
  text.replace(/[०-९]/gu, (d) => String(DEVANAGARI_DIGITS.indexOf(d))).normalize('NFKC');

/** After the word PIN (a few filler characters at most); the PIN itself may be written "560 001" or "560-001". */
const AFTER_PIN_WORD =
  /(?:pin\s?code|pincode|\bpin\b|पिन\s?कोड|पिनकोड|पिन)[\s:=-]{0,4}(?:(?:is|hai|number|no\.?|नंबर|है)[\s:=-]{1,4})?([1-9]\d{2})[ -]?(\d{3})(?!\d)/giu;
const SIX_DIGITS = /(?<!\d)[1-9]\d{5}(?!\d)/gu;
/** The message talks about a place or delivery. */
const PLACE =
  /\b(?:deliver\w*|ship\w*|courier|dispatch\w*|bhej\w*|pahunch\w*|area|address|location|live|reh(?:ta|te|ti)|raipur)\b|डिलीवरी|डिलिवरी|पहुँच|पहुंच|भेज|रायपुर|इलाक|पता/iu;
/** The six digits themselves are used as a place: "to 560001", "560001 mein", "५६०००१ पर". */
const USED_AS_PLACE =
  /\b(?:to|at|in|for|near)\s+[1-9]\d{5}(?!\d)|(?<!\d)[1-9]\d{5}\s+(?:(?:mein|me|par|pe|tak|ke\s+liye)\b|(?:में|पर|तक|के\s+लिए))/iu;
/** The number may be a part, order or price instead. */
const OTHER_NUMBER =
  /\b(?:bearing|parts?|sku|code|model|order|number|no|oem?|item|invoice|amount|rs|rupees?)\b|₹|बेयरिंग|पार्ट|नंबर|ऑर्डर|मॉडल/iu;
/** Words left beside a lone PIN ("560001 raipur hai"). */
const SHORT = 24;

/** The PIN one message holds; `unsure` = six digits that could be a PIN or something else; null = none. */
function pinInMessage(message: string): string | 'unsure' | null {
  const t = ascii(message.slice(0, 300));
  const named = [...t.matchAll(AFTER_PIN_WORD)].map((m) => `${m[1] ?? ''}${m[2] ?? ''}`).at(-1);
  const digits = [...t.matchAll(SIX_DIGITS)].map((m) => m[0]);
  // "560001 and 492001 both": two places, not one PIN.
  if (new Set(named ? [named, ...digits] : digits).size > 1) return 'unsure';
  if (named) return named;
  const pin = digits.at(-1);
  if (pin === undefined) return null;
  const place = PLACE.test(t) || USED_AS_PLACE.test(t);
  if (OTHER_NUMBER.test(t)) return place ? 'unsure' : null;
  return place || t.replace(pin, '').trim().length <= SHORT ? pin : 'unsure';
}

function newestPin(messages: readonly string[]): string | 'unsure' | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const pin = pinInMessage(messages[i] ?? '');
    if (pin !== null) return pin;
  }
  return null;
}

/** The PIN the customer wrote, from their messages in order (oldest first): the newest wins; null when none or unsure. */
export function customerPinOf(messages: readonly string[]): string | null {
  const pin = newestPin(messages);
  return pin === 'unsure' ? null : pin;
}

/**
 * The one PIN of this reply: the newest the customer wrote, else the first known of `fallbacks` (the account's saved PIN, the
 * one chosen on the site). Six digits we cannot place leave it unknown; they never fall back to a saved PIN.
 */
export function resolvePin(
  messages: readonly string[],
  ...fallbacks: readonly (string | null | undefined)[]
): string | null {
  const pin = newestPin(messages);
  if (pin === 'unsure') return null;
  return pin ?? fallbacks.find((f) => typeof f === 'string' && f !== '') ?? null;
}
