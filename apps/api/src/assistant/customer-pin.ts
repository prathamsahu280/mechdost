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
/**
 * The six digits come right after "to", "at" or "near" and a delivery word came before: a place, whatever else the message names
 * ("bearing 6309 hai? deliver to 560001"). "compare to 620300", "up to 150000 rs", "delivery at 100000 km" are not places.
 */
const TO_PLACE =
  /\b(?:deliver(?:y|ed|ing|s)?|ship(?:ped|ping|s)?|send(?:ing)?|courier|dispatch(?:ed)?|bhej\w*|pahunch\w*)\b[^.?!\d]{0,30}?\b(?:up[-\s]?to|to|at|near)\s*[1-9]\d{5}(?!\d)/iu;
/** Six digits that are a distance, a size or a price ("100000 km", "Rs 150000"): never a PIN, whatever the message says. */
const UNIT_OR_PRICE =
  /\b[1-9]\d{5}(?!\d)\s*(?:km|kms|kmph|rs|rupees?|rupaye|₹|ah|kg|ml|ltr|cc|mm|pieces?|pcs|units?|items?|nos|qty|boxes|bottles|packs?)\b|(?:₹|\brs\.?\s?)[1-9]\d{5}/iu;
/** "up to 150000": a round number (ending 000) is a limit or a quantity. */
const ROUND_AFTER_UP_TO = /\bup[-\s]?to\s*[1-9]\d{2}000(?!\d)/iu;
/** Six digits after "compare / change / switch / upgrade / convert / up to": a number, not a place. */
const WORD_TO_NUMBER =
  /\b(?:compare|change|switch|upgrade|convert|up)\s+to\s+[1-9]\d{5}|\bup[-\s]?to\s*[1-9]\d{5}/iu;
/** The number may be a part, order or price instead. */
const OTHER_NUMBER =
  /\b(?:bearing|parts?|sku|code|model|order|number|no|oem?|item|invoice|amount|rs|rupees?)\b|₹|बेयरिंग|पार्ट|नंबर|ऑर्डर|मॉडल/iu;
/** Words left beside a lone PIN ("560001 raipur hai"). */
const SHORT = 24;

/** What one message says about the PIN: `pin` null = six digits that could be a PIN or something else. Null = nothing. */
type PinReading = { pin: string | null } | null;
function pinInMessage(message: string): PinReading {
  const t = ascii(message.slice(0, 300));
  const named = [...t.matchAll(AFTER_PIN_WORD)].map((m) => `${m[1] ?? ''}${m[2] ?? ''}`).at(-1);
  const digits = [...t.matchAll(SIX_DIGITS)].map((m) => m[0]);
  // "560001 and 492001 both": two places, not one PIN.
  if (new Set(named ? [named, ...digits] : digits).size > 1) return { pin: null };
  if (named) return { pin: named };
  const pin = digits.at(-1);
  if (pin === undefined) return null;
  // "deliver to 560001" names a place even beside a part word ("bearing 6309 hai? deliver to 560001"); "bearing 628901 delivery" does not.
  if (digits.length === 1) {
    if (UNIT_OR_PRICE.test(t)) return null;
    // A delivery word before "to / up to / at / near": a place ("deliver up to 492001", "ship up to 560001 by tomorrow").
    // A round number (150000, 120000) after "up to" is a limit or a quantity, not a PIN; "up to 492001" after a delivery word is one.
    if (TO_PLACE.test(t) && !ROUND_AFTER_UP_TO.test(t)) return { pin };
    if (WORD_TO_NUMBER.test(t)) return null;
  }
  const place = PLACE.test(t) || USED_AS_PLACE.test(t);
  if (OTHER_NUMBER.test(t)) return place ? { pin: null } : null;
  return { pin: place || t.replace(pin, '').trim().length <= SHORT ? pin : null };
}

function newestPin(messages: readonly string[]): PinReading {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const reading = pinInMessage(messages[i] ?? '');
    if (reading !== null) return reading;
  }
  return null;
}

/** The PIN the customer wrote, from their messages in order (oldest first): the newest wins; null when none or unsure. */
export function customerPinOf(messages: readonly string[]): string | null {
  return newestPin(messages)?.pin ?? null;
}

/**
 * The one PIN of this reply: the newest the customer wrote, else the first known of `fallbacks` (the account's saved PIN, the
 * one chosen on the site). Six digits we cannot place leave it unknown; they never fall back to a saved PIN.
 */
export function resolvePin(
  messages: readonly string[],
  ...fallbacks: readonly (string | null | undefined)[]
): string | null {
  const reading = newestPin(messages);
  if (reading !== null) return reading.pin;
  return fallbacks.find((f) => typeof f === 'string' && f !== '') ?? null;
}
