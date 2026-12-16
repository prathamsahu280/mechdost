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

/** Product copy that holds a danger word but is not a warning; removed from a COPY of the sentence before testing it. */
const PRODUCT_COPY =
  /\b(?:spill\s*(?:and|&|-)?\s*leak[\s-]*proof|(?:leak|spill|splash|dust|water)[\s-]*(?:proof|resistant|tight)|fire[\s-]*(?:resistant|retardant|proof|safe)|(?:smoke|fume|smell|leak)[\s-]*free|safety\s+(?:certified|certification|standards?|tested|valve|lock|approved|rated))\b|(?:लीक|स्पिल)\s*प्रूफ|सुरक्षा\s+(?:प्रमाणित|मानक)|(?:धुआँ|धुआं)\s*रहित|leak\s*proof|dhuan\s*free/giu;

/** What makes a sentence a warning: an instruction to stop, a danger word, or "see a mechanic". Missing one is worse than an extra line. */
const WARNING =
  /\b(?:stop\s+(?:driving|using|riding|within|immediately|at\s+once|now)|(?:do\s+not|don['’]?t|never)\s+(?:drive|use|ride|open)|move\s+away|unsafe|danger\w*|warning|safety|(?:see|visit|ask|consult|check\s+with)\s+(?:a|your|the)\s+mechanic|brakes?\s+(?:feel|feels|are|is)\s+(?:soft|spongy|weak|failing)|brakes?\s+fail\w*|overheat\w*|burning|burnt|sulphur|smok\w*|fire|leak\w*)\b|ब्रेक\s+(?:कमजोर|नरम|फेल)|गाड़ी\s+(?:मत|न)\s+चला\w*|रुक|सुरक्षा|खतरा|खतरनाक|मैकेनिक\s+(?:से|को)|धुआँ|धुआं|जल\s+रह|brake\s+(?:soft|kamzor|fail)|gaadi\s+(?:mat|na)\s+chala\w*|\bruk\w+|\bdhua\w*|mechanic\s+(?:se|ko)\s+(?:dikha\w*|milo|puchho)/iu;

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
    if (!WARNING.test(sentence.replace(PRODUCT_COPY, ' '))) continue;
    if (CLAIM.test(sentence)) claimed = true;
    else kept.push(sentence.trim());
  }
  if (kept.length > 0) return kept.join(' ');
  return claimed ? safetyLine(style) : '';
}
