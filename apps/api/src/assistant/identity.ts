import type { ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';

/**
 * "Are you a bot?" (review 2026-12-16, B1). The assistant never hides that it is automated: a question about being a bot, an
 * AI, a machine or a person gets one fixed answer in the customer's language, the same on WhatsApp and the website, with the
 * way to reach a person. It runs before every other rule and no outgoing check removes it.
 */

const EN_KIND =
  '(?:bot|robot|chatbot|human|person|ai|a\\.i\\.|machine|automated|automatic|computer|program|chatgpt|gpt|real|real\\s+person|real\\s+human)';
const PATTERNS: readonly RegExp[] = [
  // English
  new RegExp(
    `\\b(?:are|r)\\s+(?:you|u|ya)\\s+(?:a\\s+|an\\s+|the\\s+)?(?:real\\s+|actual\\s+|live\\s+)?${EN_KIND}\\b`,
    'u',
  ),
  new RegExp(`\\bis\\s+(?:this|that|it)\\s+(?:a\\s+|an\\s+|the\\s+)?(?:real\\s+)?${EN_KIND}\\b`, 'u'),
  /\b(?:am\s+i|i\s+am|i'?m|im)\s+(?:talking|chatting|speaking|texting|messaging)\s+(?:to|with)\s+(?:a\s+|an\s+)?(?:real\s+|actual\s+)?(?:human|person|bot|robot|ai|machine|someone|somebody)\b/u,
  /\b(?:bot|robot|ai|machine|automated)\s+or\s+(?:a\s+)?(?:real\s+)?(?:human|person|man)\b|\b(?:human|person|real\s+person)\s+or\s+(?:a\s+)?(?:bot|robot|ai|machine|automated)\b/u,
  /\bis\s+there\s+(?:a\s+)?(?:real\s+)?(?:person|human)\s+(?:here|there|on\s+the\s+other\s+side|in\s+this\s+chat|behind\s+this|reading|answering)\b/u,
  /\bwho\s+(?:are\s+you|r\s+u|is\s+this|am\s+i\s+(?:talking|chatting|speaking)\s+(?:to|with))\s*\??\s*$/u,
  // Hinglish
  /\b(?:kya\s+)?(?:aap|ap|app|tum|tu)\s+(?:ek\s+)?(?:real\s+|asli\s+|sach\s*mein\s+)?(?:bot|robot|chatbot|ai|insaan|insan|machine|human|aadmi|banda|computer)\b/u,
  /\b(?:ye|yeh|yah|ise|is)\s+(?:ek\s+)?(?:bot|robot|chatbot|machine|ai)\s+(?:hai|h)\b|\b(?:ye|yeh)\s+(?:bot|robot|machine)\b[^.?!]{0,20}\?/u,
  /\bkya\s+(?:main|mai|me)\s+(?:kisi\s+)?(?:real\s+)?(?:insaan|insan|human|bot)\s+se\s+baat\b/u,
  /\b(?:insaan|insan|human|bot)\s+(?:hai|h|ho)\s+(?:ya|ki)\s+(?:machine|bot|insaan|robot|insan|ai)\b/u,
  /\b(?:aap|ap|tum)\s+kaun\s+(?:ho|hain|hai|h)\b|\b(?:ye|yeh)\s+kaun\s+(?:hai|h)\b/u,
  // Hindi (Devanagari)
  /(?:आप|तुम)\s+(?:एक\s+)?(?:असली\s+|सच\s+में\s+)?(?:बॉट|रोबोट|चैटबॉट|एआई|इंसान|इन्सान|मशीन|मनुष्य|आदमी|कंप्यूटर)/u,
  /(?:यह|ये)\s+(?:एक\s+)?(?:बॉट|रोबोट|मशीन|एआई)\s+(?:है|हैं)/u,
  /क्या\s+मैं\s+(?:किसी\s+)?(?:असली\s+)?(?:इंसान|इन्सान|व्यक्ति)\s+से\s+बात/u,
  /आप\s+कौन\s+(?:हैं|हो|है)/u,
];

/** The customer asks whether they are talking to a bot, an AI, a machine or a person (or who they are talking to). */
export function asksIfBot(text: string): boolean {
  const t = text.slice(0, 200).normalize('NFKC').toLowerCase();
  return PATTERNS.some((re) => re.test(t));
}

const HINGLISH_SIGNAL =
  /\b(?:kya|aap|ap|tum|insaan|insan|hai|ho|hain|ye|yeh|kaun|baat|raha|rha|hoon|hu|ya|nahi|mujhe)\b/u;

/** A short Hinglish question has no signal for the style detector: the words that ask it decide. */
export function identityStyle(text: string, style: ReplyStyle): ReplyStyle {
  return style === 'en' && HINGLISH_SIGNAL.test(text.slice(0, 200).normalize('NFKC').toLowerCase())
    ? 'hinglish'
    : style;
}

/** The fixed answer, in the customer's style, with the support phone (the company details' number). */
export function identityReply(style: ReplyStyle, phone: string): string {
  const text =
    style === 'hinglish'
      ? en.assistant.srv_identity_hinglish
      : (style === 'hi' ? hi : en).assistant.srv_identity;
  return text.replace('{phone}', phone);
}
