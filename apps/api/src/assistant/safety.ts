/**
 * The model's safety caveats ("if the brakes feel soft, stop driving and see a mechanic") stay when the app replaces its words
 * (fit check, unserved PIN). Only a genuine warning is kept: a sentence or clause that also carries a price, "available" / stock
 * or a delivery promise loses that part (the app says what is for sale and when it comes, never the model), and a clause that
 * is only a service offer ("a mechanic can fit them") is not a warning. A harmless number inside a warning ("stop within 2 km")
 * stays. English, Hindi and Hinglish.
 */

/** What makes a clause a warning: an instruction to stop, a danger word, or "see a mechanic". */
const WARNING =
  /\b(?:stop(?:\s+(?:driving|using|riding|within|immediately|at\s+once|now))|(?:do\s+not|don'?t|never)\s+(?:drive|use|ride)|unsafe|danger\w*|warning|safety|(?:see|visit|ask|consult|check\s+with)\s+(?:a|your|the)\s+mechanic|brakes?\s+(?:feel|feels|are|is)\s+(?:soft|spongy|weak|failing)|overheat\w*|sulphur|smoke|fire|leak\w*)\b|ब्रेक\s+(?:कमजोर|नरम)|गाड़ी\s+(?:मत|न)\s+चला\w*|रुक\w*|सुरक्षा|खतरा|खतरनाक|मैकेनिक\s+(?:से|को)|brake\s+(?:soft|kamzor)|gaadi\s+(?:mat|na)\s+chala\w*|\bruk\w+|mechanic\s+(?:se|ko)\s+(?:dikha\w*|milo|puchho)/iu;

/** A price, an availability or stock claim, or a delivery promise with days: never carried over from the model. */
const CLAIM =
  /(?:₹|\brs\.?|\binr)\s?\d|\b(?:available|in\s+stock|stock\s+(?:mein|me|hai))\b|उपलब्ध|स्टॉक|\b(?:deliver\w*|delivery|ship\w*|dispatch\w*|pahunch\w*|aayega|milega)\b[^.?!।]{0,40}\b(?:\d+\s*(?:days?|din|hours?|hrs?)|tomorrow|kal|same[- ]day|next[- ]day)\b|(?:डिलीवरी|पहुँच|पहुंच)[^।?!]{0,30}(?:दिन|कल)/iu;

const CLAUSE = /(?<=[,;])\s+|\s+(?:and|but|aur|lekin|और|लेकिन)\s+(?=(?:if|agar|अगर|stop|do|don|never)\b)/iu;
const LEADING = /^(?:and|but|so|also|aur|lekin|और|लेकिन)\s+/iu;

const tidy = (clauses: string[], end: string): string => {
  const text = clauses
    .join(', ')
    .replace(LEADING, '')
    .trim()
    .replace(/[,;]+$/u, '');
  return text === '' ? '' : `${text.charAt(0).toUpperCase()}${text.slice(1)}${end}`;
};

/** The genuine warnings of `text`, one sentence each, joined; '' when there is none. */
export function safetyCaveats(text: string): string {
  return text
    .split(/(?<=[.!?।])\s+/u)
    .flatMap((sentence) => {
      if (!WARNING.test(sentence)) return [];
      // A warning with no claim in it stays exactly as written.
      if (!CLAIM.test(sentence)) return [sentence.trim()];
      const kept = sentence
        .replace(/[.!?।]+$/u, '')
        .split(CLAUSE)
        .filter((c) => WARNING.test(c) && !CLAIM.test(c));
      const out = tidy(kept, /[।]\s*$/u.test(sentence) ? '।' : '.');
      return out === '' ? [] : [out];
    })
    .join(' ');
}
