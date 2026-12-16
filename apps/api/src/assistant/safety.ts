import type { ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

/**
 * The model's safety caveats ("if the brakes feel soft, stop driving and see a mechanic") stay when the app replaces its words
 * (fit check, unserved PIN). The rule is sentence by sentence, never clause by clause (clauses lost or broke warnings):
 * - a warning sentence with no claim in it (a price, "available" / stock, a delivery promise) is kept exactly as written;
 * - a warning sentence that carries a claim is dropped, and ONE fixed, translated safety line stands in for it (locale
 *   `srv_safety_line`), unless a kept warning already says it;
 * - a sentence that is only a service offer ("a mechanic can fit them") is not a warning.
 * English, Hindi and Hinglish.
 */

/** What makes a sentence a warning: an instruction to stop, a danger word, or "see a mechanic". */
const WARNING =
  /\b(?:stop\s+(?:driving|using|riding|within|immediately|at\s+once|now)|(?:do\s+not|don['’]?t|never)\s+(?:drive|use|ride)|(?:if|when|once)\s+(?:it|they|the\s+\w+)\s+(?:\w+\s+)?(?:leaks?|smells?\s+of\s+(?:smoke|sulphur|burning)|smokes|overheats?|catches\s+fire|feels?\s+unsafe)|(?:fire|safety|leak\w*|overheat\w*)\s+hazard|(?:unsafe|dangerous)\s+to\s+(?:drive|ride|use)|(?:see|visit|ask|consult|check\s+with)\s+(?:a|your|the)\s+mechanic|brakes?\s+(?:feel|feels|are|is)\s+(?:soft|spongy|weak|failing))\b|ब्रेक\s+(?:कमजोर|नरम)|गाड़ी\s+(?:मत|न)\s+चला\w*|(?:अगर|जब)[^।.]{0,40}(?:रिस|धुआँ|धुआं|गर्म|असुरक्षित)|रुक(?:िए|ें|ो|ना)\b|मैकेनिक\s+(?:से|को)|brake\s+(?:soft|kamzor)|gaadi\s+(?:mat|na)\s+chala\w*|\b(?:agar|jab|to)\b[^.]{0,40}\b(?:leak|dhuan|dhuaan|garam)\w*\b[^.]{0,30}\b(?:ruk|mat|band)\w*|\bruk(?:o|iye|iyega|na)\b|mechanic\s+(?:se|ko)\s+(?:dikha\w*|milo|puchho)/iu;

/** A price (₹, Rs, INR, rupees, rupaye, रुपये), an availability or stock claim, or a delivery promise: never carried over from the model. */
const CLAIM =
  /(?:₹|\brs\.?|\binr|\brupees?|\brupaye|रुपये|रू|रु\.?)\s?\d|\d[\d,]*(?:\.\d+)?\s*(?:rupees?|rupaye|रुपये|rs\b)|\b(?:available|in\s+stock|stock\s+(?:mein|me|hai))\b|उपलब्ध|स्टॉक|\b(?:deliver\w*|delivery|ship\w*|dispatch\w*|pahunch\w*|aayega|milega)\b[^.?!।]{0,40}\b(?:\d+\s*(?:days?|din|hours?|hrs?)|tomorrow|kal|same[- ]day|next[- ]day)\b|(?:डिलीवरी|पहुँच|पहुंच)[^।?!]{0,30}(?:दिन|कल)/iu;

/** The fixed line, in the customer's style. */
export function safetyLine(style: ReplyStyle): string {
  return style === 'hinglish'
    ? en.assistant.srv_safety_line_hinglish
    : (style === 'hi' ? hi : en).assistant.srv_safety_line;
}

/** The genuine warnings of `text` (kept as written), or the one fixed line when a warning also carried a claim; '' when there is none. */
export function safetyCaveats(text: string, style: ReplyStyle = 'en'): string {
  const kept: string[] = [];
  let claimed = false;
  for (const sentence of text.split(/(?<=[.!?।])\s+/u)) {
    if (!WARNING.test(sentence)) continue;
    if (CLAIM.test(sentence)) claimed = true;
    else kept.push(sentence.trim());
  }
  if (kept.length > 0) return kept.join(' ');
  return claimed ? safetyLine(style) : '';
}
