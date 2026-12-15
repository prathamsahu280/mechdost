import type { AssistantDeliveryFacts } from '@mechdost/db/repo';
import type { ReplyStyle } from '@mechdost/shared/assistant';
import { hasTrouble } from '@mechdost/shared/assistant-sales';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

/**
 * Delivery answers (founder 2026-12-15, spec 18 "Delivery answers"). A plain delivery question gets a fixed answer in the
 * customer's language: 1 day in selected Raipur PIN codes for parts our shop has listed, said in WORDS (the PIN list is
 * an admin setting and is never printed); a PIN the customer gives is answered from the list and from the same promise
 * the site shows (`pinDelivery`). Nothing here names a day count except the admin's own ranges.
 */

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const ascii = (text: string): string =>
  text.replace(/[०-९]/gu, (d) => String(DEVANAGARI_DIGITS.indexOf(d))).normalize('NFKC');

const DELIVERY_WORD =
  /\b(deliver\w*|delivery|shipping|courier|dispatch\w*)\b|डिलीवरी|डिलिवरी|पहुँच\w*|पहुंच\w*/iu;
/** Charges, codes, partners and policy are other questions. */
const NOT_ABOUT_TIME =
  /\b(charge\w*|fees?|cost|free|code|otp|partner|boy|rider|agent|job|apply|policy|returns?|refund\w*|cod|cash on|pay(?:ment)? on|payment)\b|शुल्क|चार्ज|कोड|पार्टनर|कैश ऑन|ऑन डिलीवरी|पेमेंट|भुगतान/iu;
/** "kitne din mein aayega", "how many days to arrive": about time without the word delivery. */
const TIME_ONLY =
  /\b(kitne din|kab tak|kabtak)\b.*\b(aayega|aaega|ayega|milega|milegi|pahunch\w*|aa jayega)\b|\bhow many days\b.*\b(arrive|deliver\w*|reach|take)\b|कितने दिन.*(आएगा|मिलेगा|पहुँचेगा)|कब तक.*(आएगा|मिलेगा|पहुँचेगा)/iu;

/** A plain question about delivery time or area; a problem with an order ("not delivered", "delayed") is not. */
export function asksDelivery(text: string): boolean {
  const t = ascii(text.slice(0, 300));
  if (hasTrouble(t) || NOT_ABOUT_TIME.test(t)) return false;
  return DELIVERY_WORD.test(t) || TIME_ONLY.test(t);
}

/** A six-digit PIN code written in a message (not part of a longer number, never a phone number). */
export function pincodeIn(text: string): string | null {
  return /(?<!\d)[1-9]\d{5}(?!\d)/u.exec(ascii(text.slice(0, 300)))?.[0] ?? null;
}

type Key = 'ask' | 'ask_plain' | 'pin_one_day' | 'pin_local' | 'pin_courier' | 'pin_none' | 'pin_unknown';

const text = (style: ReplyStyle, key: Key): string => {
  const k = `srv_wa_delivery_${key}` as const;
  return style === 'hinglish' ? en.assistant[`${k}_hinglish`] : (style === 'hi' ? hi : en).assistant[k];
};

export type DeliveryKind = 'ask' | 'one_day' | 'local' | 'courier' | 'none' | 'unknown';

/**
 * The answer for one PIN (`pin` null = none given). `oneDay` is the admin's list; `facts` the site's own promise for the
 * PIN (null when unknown). A PIN outside the list never gets a 1-day promise.
 */
export function deliveryReply(
  style: ReplyStyle,
  pin: string | null,
  facts: AssistantDeliveryFacts | null,
  oneDay: readonly string[],
): { text: string; kind: DeliveryKind } {
  if (pin === null)
    return oneDay.length > 0
      ? { text: text(style, 'ask'), kind: 'ask' }
      : { text: text(style, 'ask_plain'), kind: 'ask' };
  const fill = (t: string, range: { daysMin: number; daysMax: number } | null) =>
    t
      .replaceAll('{pin}', pin)
      .replaceAll('{min}', String(range?.daysMin ?? ''))
      .replaceAll('{max}', String(range?.daysMax ?? ''));
  const onOrder = facts?.onOrder ?? { daysMin: 2, daysMax: 4 };
  if (oneDay.includes(pin) && (facts === null || facts.promise === 'local'))
    return { text: fill(text(style, 'pin_one_day'), onOrder), kind: 'one_day' };
  if (facts === null) return { text: fill(text(style, 'pin_unknown'), null), kind: 'unknown' };
  if (facts.promise === 'local') return { text: fill(text(style, 'pin_local'), null), kind: 'local' };
  if (facts.promise === 'courier' && facts.courier)
    return { text: fill(text(style, 'pin_courier'), facts.courier), kind: 'courier' };
  if (facts.reason === 'unknown') return { text: fill(text(style, 'pin_unknown'), null), kind: 'unknown' };
  return { text: fill(text(style, 'pin_none'), null), kind: 'none' };
}

/** The reply prints the admin's 1-day PIN list: two or more of its PIN codes the customer did not write themselves. */
export function mentionsPinList(reply: string, oneDay: readonly string[], customerText: string): boolean {
  const mine = ascii(customerText);
  const body = ascii(reply);
  return oneDay.filter((p) => body.includes(p) && !mine.includes(p)).length >= 2;
}

/** Any reply (model text included): one that prints the PIN list is swapped for the words-only answer. */
export function guardPinList(
  reply: string,
  style: ReplyStyle,
  oneDay: readonly string[],
  customerText: string,
): string {
  return mentionsPinList(reply, oneDay, customerText) ? deliveryReply(style, null, null, oneDay).text : reply;
}
