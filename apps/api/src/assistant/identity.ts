import type { ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

/**
 * "Are you a bot?" (review 2026-12-16, B1). The assistant never hides that it is automated: a question about being a bot, an
 * AI, a machine or a person gets one fixed answer in the customer's language, the same on WhatsApp and the website, with the
 * way to reach a person. It runs before every other rule and no outgoing check removes it.
 */

/** What "are you ..." may name. "real" counts only as "real person / human"; a product word ("computer", "program") never does. */
const ARE_YOU =
  '(?:bot|robot|chatbot|human|person|ai(?![-\\w])|a\\.i\\.|machine|automated|chatgpt|gpt|real\\s+(?:person|human))';
/** What "is this / is that / is it ..." may name: nothing that could be a product ("machine", "automatic", "computer"). */
const IS_THIS =
  '(?:bot|robot|chatbot|automated|ai(?![-\\w])|(?:a\\s+)?real\\s+(?:person|human)|(?:a\\s+)?(?:person|human))';
const PATTERNS: readonly RegExp[] = [
  // English
  new RegExp(
    `\\b(?:are|r)\\s+(?:you|u|ya)\\s+(?:a\\s+|an\\s+|the\\s+)?(?:real\\s+(?=person|human)|actual\\s+|live\\s+)?${ARE_YOU}\\b`,
    'u',
  ),
  new RegExp(`\\bis\\s+(?:this|that|it)\\s+(?:a\\s+|an\\s+|the\\s+)?${IS_THIS}\\b`, 'u'),
  /\b(?:am\s+i|i\s+am|i'?m|im)\s+(?:talking|chatting|speaking|texting|messaging)\s+(?:to|with)\s+(?:a\s+|an\s+)?(?:real\s+|actual\s+)?(?:human|person|bot|robot|ai|machine|someone|somebody)\b/u,
  /\b(?:bot|robot|ai|machine|automated)\s+or\s+(?:a\s+)?(?:real\s+)?(?:human|person|man)\b|\b(?:human|person|real\s+person)\s+or\s+(?:a\s+)?(?:bot|robot|ai|machine|automated)\b/u,
  /\bis\s+there\s+(?:a\s+)?(?:real\s+)?(?:person|human)\s+(?:here|there|on\s+the\s+other\s+side|in\s+this\s+chat|behind\s+this|reading|answering)\b/u,
  /\bwho\s+(?:are\s+you|r\s+u|is\s+this|am\s+i\s+(?:talking|chatting|speaking)\s+(?:to|with))\s*\??\s*$/u,
  // Hinglish
  /\b(?:kya\s+)?(?:aap|ap|app|tum|tu)\s+(?:ek\s+)?(?:real\s+|asli\s+|sach\s*mein\s+)?(?:bot|robot|chatbot|ai|insaan|insan|machine|human|aadmi|banda|computer)\b/u,
  /\b(?:ye|yeh|yah|ise|is)\s+(?:ek\s+)?(?:bot|robot|chatbot|machine|ai)\s+(?:hai|h)\b/u,
  // "am I talking to a person": talking (raha/rha), not "can I talk" (sakta), which asks for a person.
  /\bkya\s+(?:main|mai|me)\s+(?:kisi\s+)?(?:real\s+)?(?:insaan|insan|human|bot)\s+se\s+baat\s+(?:kar\s+)?(?:raha|rha|rahi|rhi)\b/u,
  /\b(?:insaan|insan|human|bot)\s+(?:hai|h|ho)\s+(?:ya|ki)\s+(?:machine|bot|insaan|robot|insan|ai)\b/u,
  /\b(?:aap|ap|tum)\s+kaun\s+(?:ho|hain|hai|h)\b|\b(?:ye|yeh)\s+kaun\s+(?:hai|h)\b/u,
  // Hindi (Devanagari)
  /(?:आप|तुम)\s+(?:एक\s+)?(?:असली\s+|सच\s+में\s+)?(?:बॉट|रोबोट|चैटबॉट|एआई|इंसान|इन्सान|मशीन|मनुष्य|आदमी|कंप्यूटर)/u,
  /(?:यह|ये)\s+(?:एक\s+)?(?:(?:बॉट|रोबोट)\s+(?:है|हैं)|(?:मशीन|एआई)\s+(?:है|हैं)\s+(?:या|क्या))/u,
  /क्या\s+मैं\s+(?:किसी\s+)?(?:असली\s+)?(?:इंसान|इन्सान|व्यक्ति)\s+से\s+बात\s+कर\s+(?:रहा|रही)/u,
  /आप\s+कौन\s+(?:हैं|हो|है)/u,
];

/** The customer asks whether they are talking to a bot, an AI, a machine or a person (or who they are talking to). */
export function asksIfBot(text: string): boolean {
  const t = text.slice(0, 200).normalize('NFKC').toLowerCase();
  return PATTERNS.some((re) => re.test(t));
}

const FILLER_WORDS = new Set(
  'a an the or ya ki and aur is are am i you u this that it was kya aap ap app tum tu ek real asli bot robot chatbot human person ai machine automated chatgpt gpt insaan insan hai h ho hain ye yeh who kaun hi to with talking chatting speaking me main mai kisi se baat kar raha rha rahi rhi please pls bhai sir madam hello hi hey ok okay yaar bro asking just want know tell confirm actually really sach mein आप तुम क्या एक यह ये बॉट रोबोट इंसान एआई मशीन है हैं या कौन हो मैं किसी से बात कर रहा रही असली हूँ हूं हु हो हैं है था थी हम hoon hun hu tha thi hain'.split(
    ' ',
  ),
);

/**
 * The message is only the identity question (with filler words around it): then the fixed answer is the whole reply. When
 * anything else is in it (an order problem, a product, a request) the identity line goes first and the real answer follows.
 */
export function identityOnly(text: string): boolean {
  let rest = text.slice(0, 200).normalize('NFKC').toLowerCase();
  // What the question patterns matched is the question itself; only what is left over can be another request.
  for (const re of PATTERNS) rest = rest.replace(new RegExp(re.source, `${re.flags.replace('g', '')}g`), ' ');
  const words = rest.split(/[^\p{L}\p{M}\p{N}']+/u).filter((w) => w !== '');
  return words.filter((w) => !FILLER_WORDS.has(w)).length === 0;
}

const HINGLISH_SIGNAL =
  /\b(?:kya|aap|ap|tum|insaan|insan|hai|ho|hain|ye|yeh|kaun|baat|raha|rha|hoon|hu|ya|nahi|mujhe)\b/u;

/** A short Hinglish question has no signal for the style detector: the words that ask it decide. */
export function identityStyle(text: string, style: ReplyStyle): ReplyStyle {
  return style === 'en' && HINGLISH_SIGNAL.test(text.slice(0, 200).normalize('NFKC').toLowerCase())
    ? 'hinglish'
    : style;
}

const SAYS_IDENTITY =
  /\b(?:i'?m|i\s+am|main|mai)\b[^.?!।]{0,60}\b(?:automated|virtual)\s+assistant\b|\b(?:automated|virtual)\s+assistant\b[^.?!।]{0,30}\bnot\s+a\s+(?:human|person)\b|insaan\s+nahi|इंसान\s+नहीं|वर्चुअल\s+असिस्टेंट|स्वचालित\s+सहायक/iu;

/** The model's reply without a sentence that says again what the fixed line has just said. */
export function withoutIdentityTalk(text: string): string {
  return text
    .split('\n')
    .map((line) =>
      line
        .split(/(?<=[.!?।])\s+/u)
        .filter((x) => !SAYS_IDENTITY.test(x))
        .join(' '),
    )
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
}

/** The fixed answer, in the customer's style, with the support phone (the company details' number). */
export function identityReply(style: ReplyStyle, phone: string): string {
  const text =
    style === 'hinglish'
      ? en.assistant.srv_identity_hinglish
      : (style === 'hi' ? hi : en).assistant.srv_identity;
  return text.replace('{phone}', phone);
}
