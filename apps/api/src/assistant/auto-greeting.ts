import { looksLikeProductQuery } from './presearch';

/**
 * Another business's automatic greeting (founder 2026-12-26; spec 18 "What we last sent"): answering it makes two bots talk.
 * Conservative: the message must OPEN with a greeting of this kind, and nothing else in it may ask something or name a
 * part. Only used right after a campaign of ours.
 */
const SALUTE =
  /^(?:(?:hi|hello|hey|namaste|namaskar|dear (?:customer|sir|madam|sir\/madam)|नमस्ते|नमस्कार)[\s,]*)+/u;
/** A business name inside a greeting: at most this many words. */
const NAME = String.raw`(?:\S+\s+){0,7}?\S*`;
const OPENERS: readonly RegExp[] = [
  new RegExp(
    String.raw`^(?:thank you|thanks)(?: so much| very much)? for (?:contacting|reaching out to|messaging|connecting with) ${NAME}$`,
    'u',
  ),
  /^(?:thank you|thanks)(?: so much| very much)? for (?:your message|getting in touch)$/u,
  new RegExp(String.raw`^welcome to ${NAME}$`, 'u'),
  new RegExp(String.raw`^(?:धन्यवाद|शुक्रिया)[\s,]+(?:${NAME}\s*)?से संपर्क करने के लिए(?: आपका)?(?: धन्यवाद)?$`, 'u'),
  new RegExp(
    String.raw`^(?:${NAME}\s*)?से संपर्क करने के लिए(?: आपका)?(?: बहुत(?: बहुत)?)? (?:धन्यवाद|शुक्रिया)$`,
    'u',
  ),
  new RegExp(String.raw`^(?:${NAME}\s+)?में आपका स्वागत है$`, 'u'),
];
/** Sentences such greetings go on with; they may hold a question of their own ("how can we help you?"). */
const USUAL: readonly RegExp[] = [
  /^(?:please )?(?:let us know |tell us )?how (?:can|may) (?:we|i) (?:help|assist)(?: you)?(?: today)?$/u,
  /^(?:we|our team) (?:will|'ll) (?:get back|respond|reply|contact)\b.*$/u,
  /^(?:बताएं |बताइए |कृपया बताएं )?(?:कि )?हम आपकी (?:कैसे|क्या) (?:मदद|सहायता) कर सकते हैं$/u,
  /^हम (?:आपसे )?(?:जल्द|शीघ्र).*(?:करेंगे|देंगे)$/u,
];
/** A person asking for something. */
const REQUEST =
  /\b(?:price|rate|cost|need|want|chahiye|available|order|kab|kaha|kahan|kitna|kitne|kya|join|send me|do you)\b|चाहिए|कीमत|रेट|भाव|कब|कहाँ|कहां|कितन|क्या|ऑर्डर|जुड़/u;

export function isAutoGreeting(text: string): boolean {
  const clean = text
    .slice(0, 600)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘]/gu, "'")
    .replace(/[*_~]|\p{Extended_Pictographic}|\p{Cf}/gu, '');
  const sentences = [...clean.matchAll(/([^.!?।\n]+)([.!?।\n]*)/gu)]
    .map((m) => ({ words: (m[1] ?? '').replace(SALUTE, '').replace(/\s+/gu, ' ').trim(), end: m[2] ?? '' }))
    .filter((x) => x.words !== '');
  const [first, ...rest] = sentences;
  if (!first || first.end.includes('?') || !OPENERS.some((r) => r.test(first.words))) return false;
  // "for contacting us do you have…": a request inside the opener.
  if (REQUEST.test(first.words)) return false;
  return rest.every(
    (x) =>
      USUAL.some((r) => r.test(x.words)) ||
      (!x.end.includes('?') && !REQUEST.test(x.words) && !looksLikeProductQuery(x.words)),
  );
}
