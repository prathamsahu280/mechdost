import type { ReplyStyle } from '@mechdost/shared/assistant';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import { deliveryReply } from './delivery';
import type { PartGuess } from './part-kind';
import type { ThreadFacts } from './thread-facts';
import { claimsPart, flatDenial, unmatchedFallback } from './unmatched';

/**
 * The last check every assistant message passes, whatever path built it (review 2026-12-15): the normal answer, a missed
 * part, a product card or list text, a photo reply, an FAQ, the sign-up line, the delivery answer, a hand-off or fallback.
 * One function so no branch can forget a rule: (1) the admin's 1-day PIN list is never printed (the one PIN the customer
 * wrote may be repeated); (2) no stock claim (stock tracking is off); (3) for a part nobody matched, no flat denial and no
 * claim that we have it; (4) no invitation to register for a customer who has an account. Only the sentences that break a
 * rule are removed; a reply that would end up empty is replaced by a short fixed sentence in the same language, so what goes
 * out is never empty, cut off or ungrammatical.
 */
export interface OutgoingContext {
  style: ReplyStyle;
  /** The admin's `delivery.one_day_pincodes`. */
  oneDayPins: readonly string[];
  /** Everything the customer wrote in this conversation window (the PINs they gave are theirs to see repeated). */
  customerText: string;
  registered: boolean;
  /** A real hand-off (a person replies in this chat, a ticket exists): the one place "a person will reply" is true. */
  teamReply?: boolean;
  /** The PIN's real answer (`deliveryReply`) when the customer's PIN is outside the 1-day list or the product is one we order in. */
  pinReplacement?: string | null;
  /** A product shown is one we order in (sell on order): its real days; 1 day is never true for it. */
  onOrder?: { min: number; max: number } | null;
  /**
   * The customer's PIN, worked out ONCE by the caller (`customerPinOf` on the thread, newest message first, else the saved
   * address PIN). Nothing here re-derives it from joined text.
   */
  pin: string | null;
  /** The reply carries real products (cards or a list), so a "found" line is true. */
  hasProducts: boolean;
  /** Set when the message is about a part nobody matched: the codes the fixed fallback needs. */
  unmatched: {
    guess: PartGuess | null;
    nearShown: boolean;
    savedVehicle: string | null;
    facts?: ThreadFacts;
  } | null;
}

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const ascii = (text: string): string =>
  text.replace(/[०-९]/gu, (d) => String(DEVANAGARI_DIGITS.indexOf(d))).normalize('NFKC');

/** Six-digit PIN codes written in a text, however the digits are spaced or dashed or written (Devanagari too). */
export function pinsIn(text: string): string[] {
  const t = ascii(text);
  const out = new Set<string>();
  for (const m of t.matchAll(/(?<!\d)(?:\d[ \u00a0.-]?){5}\d(?!\d)/gu)) {
    const pin = m[0].replace(/\D/gu, '');
    if (/^[1-9]/u.test(pin)) out.add(pin);
  }
  return [...out];
}

/** Configured PINs the reply prints that the customer did not write: two or more, or a range that spans two or more. */
function listedPins(text: string, oneDay: readonly string[], customerText: string): string[] {
  const mine = new Set(pinsIn(customerText));
  const found = pinsIn(text).filter((p) => oneDay.includes(p) && !mine.has(p));
  const t = ascii(text);
  for (const m of t.matchAll(/(\d{6})\s*(?:-|–|—|to|se|से|tak|तक)\s*(\d{6})/giu)) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    const inside = oneDay.filter(
      (p) => Number(p) >= Math.min(a, b) && Number(p) <= Math.max(a, b) && !mine.has(p),
    );
    if (inside.length >= 2) found.push(...inside);
  }
  const unique = [...new Set(found)];
  return unique.length >= 2 ? unique : [];
}

/**
 * Talk about how the assistant works (live 2026-12-16: "my earlier reply about 492001 was not checked with a tool"): a customer
 * never reads about tools, checks, context, instructions, the system prompt or an earlier reply being unverified. Phrase-level, so
 * a product ("tool kit"), a part ("braking system") or normal advice ("check the pressure with a tool") is never touched.
 * It says nothing about being an AI or a bot: the assistant never hides what it is (review 2026-12-16, B1; `identity.ts`).
 */
const INTERNAL: readonly RegExp[] = [
  /\b(?:my|our|the)\s+(?:earlier|previous|last|first|above)\s+(?:reply|replies|answer|message|response)\b[^.?!,;]{0,70}\b(?:not|n't|unverified|unchecked|wrong|incorrect|mistake)\b/iu,
  /\b(?:not|never|wasn'?t|isn'?t|couldn'?t|could not|cannot|can'?t|unable to)\s+(?:be\s+|been\s+)?(?:checked|verified|confirmed|validated|looked up)\s+(?:with|by|using|through|via)\s+(?:a|an|the|my)\s+(?:tool|system|function|lookup|database)\b/iu,
  /\b(?:without|didn'?t|did not|could not|couldn'?t|can'?t|cannot|unable to)\s+(?:use|using|call|calling|run|running)\s+(?:a|an|the|any|my)\s+tools?\b/iu,
  /\b(?:tool|function)\s+(?:call|calls|result|results|output|response)s?\b/iu,
  /\b(?:system|developer|hidden)\s+(?:prompt|message|instructions?)\b|\bmy\s+(?:instructions|guidelines)\b/iu,
  /\b(?:the\s+)?context\s+(?:provided|given|above|says|shows|block)\b|\b(?:provided|given)\s+context\b/iu,
  // Hinglish
  /\b(?:meri|mera|mere)\s+(?:pehle|pichhl\w+|pichle|earlier)\s+(?:wali\s+|wala\s+)?(?:reply|jawab|jawaab|message|answer)\b[^.?!,;]{0,70}\b(?:check|verify|verified|galat)\b/iu,
  /\btool\s+(?:se|ke\s+through|ke\s+zariye|use|call)\b[^.?!,;]{0,40}\b(?:nahi|nhi|na)\b|\b(?:nahi|nhi)\b[^.?!,;]{0,40}\btool\s+(?:se|use)\b/iu,
  /\bsystem\s+(?:prompt|instructions?)\b/iu,
  // Hindi
  /(?:मेरा|मेरे)\s+(?:पिछला|पिछले|पहले\s+वाला|पहले\s+वाले)\s+(?:जवाब|उत्तर|संदेश|मैसेज)[^।?!,;]{0,70}(?:जांच|जाँच|सत्यापित|चेक|गलत)/u,
  /टूल\s+(?:से|का|के|कॉल)[^।?!,;]{0,40}(?:नहीं|न\s)|(?:नहीं|न)\s[^।?!,;]{0,40}टूल\s+से/u,
  /सिस्टम\s+(?:प्रॉम्प्ट|प्रोम्प्ट|निर्देश)|मेरे\s+निर्देश/u,
];

/** "I could not verify the fit with a tool": the assistant speaks of its own inability to check, with the tool named. */
const SELF_UNABLE =
  /\b(?:i|we)\s+(?:could\s*n.?t|can.?t|cannot|was\s*n.?t\s+able\s+to|was\s+unable\s+to|did\s*n.?t|have\s*n.?t|am\s+unable\s+to)\s+(?:\w+\s+){0,2}(?:verify|check|confirm|validate|look\s+up)\b/iu;
const TOOL_TAIL = /\s+(?:with|using|via|through|by)\s+(?:a|an|the|my)\s+tools?\b(?=\s*[,.;!?]|$)/iu;
/** A lead-in that cites the assistant's inputs ("Based on the context given above, ...") and the result-style lead-in. */
const LEADS: readonly RegExp[] = [
  /^(?:(?:also|and|but|so),?\s+)?(?:based on|according to|as per|from|using|given)\s+(?:the\s+)?(?:(?:above|provided|given)\s+)*(?:context|tool\s+results?|instructions)(?:\s+(?:provided|given|above|so\s+far))*\s*,?\s*(?=\S)/iu,
  /^(?:main\s+)?(?:system\s+prompt|context|instructions)\s+ke\s+(?:hisaab|anusaar|mutabik)\s+se\s*,?\s*/iu,
  /^(?:मैं\s+)?(?:सिस्टम\s+प्रॉम्प्ट|संदर्भ)\s+के\s+(?:अनुसार|मुताबिक)[,\s]*/u,
  /^(?:the\s+)?(?:function|tool)\s+(?:call\s+)?(?:results?|outputs?|responses?)\s+(?:shows?|says?|returned|gives?|lists?|indicates?)\s+(?:that\s+)?/iu,
  /^(?:upar\s+(?:diye\s+gaye\s+)?)?context\s+(?:ke\s+)?(?:hisaab|anusaar|mutabik)\s+(?:se\s+)?,?\s*/iu,
  /^(?:ऊपर\s+दिए\s+(?:गए\s+)?)?(?:संदर्भ|कॉन्टेक्स्ट)\s+के\s+(?:अनुसार|मुताबिक)[,\s]*/u,
];
/** A fit, safety or mechanic warning that must survive even when its sentence is mostly internal talk. */
const WARNING =
  /\b(?:fit|fits|fitting|safety|safe|unsafe|danger\w*|mechanic|stop driving|warning|manual|brakes?|do not drive|don'?t drive)\b|मैकेनिक|सुरक्षा|खतरा|खतरनाक|फिट|ब्रेक/iu;
const FILLER = /^(?:also|and|but|so|aur|toh|to|and also)$/iu;
const CONNECTIVE_LEAD = /^(?:also|and|but|so|aur|toh)\b,?\s+/iu;
const PRICE_IN = /(?:₹|\brs\.?|\binr)\s?\d/iu;
/** The text with every internal phrase taken out (a clause with a price keeps what is left). */
const stripInternal = (text: string): string =>
  INTERNAL.reduce((t, re) => t.replace(new RegExp(re.source, `${re.flags.replace('g', '')}g`), ' '), text)
    .replace(/\s+/gu, ' ')
    .trim();
const CAP = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1);

/**
 * Takes the internal talk out of one sentence and keeps the rest: a lead-in is cut ("Based on the context given above, stop
 * driving." → "Stop driving."), a tool named in a clause is cut ("I could not verify the fit with a tool, check your manual." →
 * "I could not verify the fit, check your manual."), and a clause that is only internal talk is dropped. A price, a fit or safety
 * word, or a mechanic warning in the sentence is never lost. Null = nothing worth keeping was left.
 */
export function cutInternal(sentence: string): string | null {
  const selfTool = SELF_UNABLE.test(sentence) && TOOL_TAIL.test(sentence);
  const hasLead = LEADS.some((re) => re.test(sentence.trim()));
  if (!selfTool && !hasLead && !INTERNAL.some((re) => re.test(sentence))) return sentence;
  const m = /^([\s\S]*?)([.!?।…]*\s*)$/u.exec(sentence);
  const end = (m?.[2] ?? '').trim();
  let body = (m?.[1] ?? sentence).trim();
  for (const re of LEADS) body = body.replace(re, '');
  const parts = body.split(CLAUSE_SPLIT);
  const clauses: { text: string; sep: string }[] = [];
  for (let i = 0; i < parts.length; i += 2)
    clauses.push({ text: (parts[i] ?? '').trim(), sep: i === 0 ? '' : (parts[i - 1] ?? ' ') });
  const kept = clauses.flatMap((c) => {
    let text = c.text;
    if (SELF_UNABLE.test(text) && TOOL_TAIL.test(text)) {
      text = text.replace(TOOL_TAIL, '').trim();
      // "I could not verify this / it / that" (or nothing) says only that: it goes; "the fit" and the like stays.
      if (/(?:verify|check|confirm|validate|look up)(?:\s+(?:this|that|it))?$/iu.test(text)) return [];
    }
    if (text === '' || FILLER.test(text)) return [];
    if (INTERNAL.some((re) => re.test(text))) {
      // A clause with a price is never lost: only the internal phrase goes.
      if (!PRICE_IN.test(text)) return [];
      text = stripInternal(text);
      if (!PRICE_IN.test(text)) return [];
    }
    return [{ text, sep: c.sep }];
  });
  if (kept.length === 0) {
    // Nothing left: a fit, safety or mechanic warning is kept in plain words, anything else goes.
    if (!WARNING.test(sentence)) return null;
    const plain = stripInternal(body)
      .replace(/^(?:based on|according to|as per|from|using|given)\s+(?:the\s+)?(?:above\s+)?/iu, '')
      .replace(/\bthe\s+above\s+(?=the\b)/giu, '')
      .replace(/^[\s,;]+|[\s,;]+$/gu, '');
    return plain.split(/\s+/u).length >= 3 ? `${CAP(plain)}${end}` : null;
  }
  let out = '';
  kept.forEach((c, i) => {
    out += i === 0 ? c.text : `${c.sep}${c.text}`;
  });
  out = out.replace(CONNECTIVE_LEAD, '');
  return `${CAP(out)}${end}`;
}

const STOCK =
  /\b(?:in|out of)[ -]stock\b|\bstock\s+(?:mein|me|available|hai)\b|\b\d+\s+(?:units?|pieces?)\s+(?:left|available)\b|स्टॉक\s+(?:में|खत्म|ख़त्म)|स्टॉक\s+है/iu;
const INVITE =
  /\b(?:register\w*|sign[ -]?up|create\s+(?:a\s+|an\s+|your\s+)?(?:free\s+)?account|account\s+banakar)\b|रजिस्टर|साइन[ -]?अप|खाता\s+बना/iu;

const t = (style: ReplyStyle, key: 'srv_wa_guard_empty' | 'srv_wa_guard_ask'): string =>
  style === 'hinglish' ? en.assistant[`${key}_hinglish`] : (style === 'hi' ? hi : en).assistant[key];

/** "Delivery usually in 2-4 days." in the customer's language (the real range of a product we order in). */
function onOrderSentence(style: ReplyStyle, min: number, max: number): string {
  const text =
    style === 'hinglish'
      ? en.assistant.srv_wa_delivery_on_order_hinglish
      : (style === 'hi' ? hi : en).assistant.srv_wa_delivery_on_order;
  return text.replace('{days}', min === max ? String(min) : `${String(min)}-${String(max)}`);
}

const splitSentences = (line: string): string[] => line.split(/(?<=[.!?।])\s+/u);

export type OutgoingFix =
  'follow_up' | 'pin_list' | 'denial' | 'stock' | 'invite' | 'empty' | 'one_day' | 'price' | 'internal';

const IN_WORDS = {
  en: ' in Raipur',
  hinglish: ' (Raipur mein)',
  hi: ' (रायपुर में)',
} as const;
/** The place is already said in the sentence (founder 2026-12-20: "within 24 hours in Raipur"; the old "selected PIN codes" wording too). */
const WORDS_MARK = /in Raipur|Raipur mein|रायपुर में|selected Raipur PIN|chune hue Raipur|चुने हुए रायपुर/iu;

/**
 * A promise of a follow-up that nobody keeps (lead 2026-12-16, conversation 12: "our team can help you match it"). Nobody calls
 * back, checks and tells, or matches a part by hand, so no reply may say so; only a real hand-off (`teamReply`) may say a person
 * replies here. Offers the customer acts on themselves ("type agent", "call us on …") are not promises.
 */
const FOLLOW_UP: readonly RegExp[] = [
  /\b(?:our|the|a|an)\s+(?:\w+\s+)?(?:team|person|staff|agent|expert|executive)\b[^.?!]{0,50}\b(?:can|will|shall|would|may|is going to)\s+(?:help|assist|contact|call|reach|get back|reply|respond|check|look|follow|arrange|find|match|guide)/iu,
  /\b(?:someone|somebody)\s+(?:will|shall)\s+(?:call|contact|reach|get back|reply|respond|check|look|follow|arrange|find|help|assist|update|inform|message|ring)/iu,
  /\bwe(?:'ll|\s+will|\s+shall)\s+(?:check|look|find out|find|call|contact|get back|let you know|tell you|update|inform|arrange|reach out|follow up|ring|match|help you match|source)\b/iu,
  /\b(?:get|call|ring)\s+you\s+back\b|\bget back to you\b|\blet you know\b|\bwill\s+(?:call|contact|reach out to|update|inform|message)\s+you\b/iu,
  /\b(?:hum|ham|hamari\s+team|hamara\s+team|team|koi)\b[^.?!]{0,50}\b(?:batayenge|batayege|batayegi|bata\s+denge|bata\s+degi|call\s+kar(?:enge|egi)|sampark\s+kar(?:enge|egi)|contact\s+kar(?:enge|egi)|madad\s+kar(?:enge|egi)|jawab\s+(?:denge|degi)|dhoondh\s+(?:denge|degi)|arrange\s+kar(?:enge|egi))/iu,
  /\bwapas\s+call\s+kar(?:enge|egi)|\bpata\s+karke\s+bata/iu,
  /(?:हम|हमारी\s+टीम|टीम|कोई)[^।?!]{0,50}(?:बताएँगे|बताएंगे|बताएगी|बताएगा|बता\s+देंगे|संपर्क\s+करेगी|संपर्क\s+करेगा|संपर्क\s+करेंगे|कॉल\s+करेंगे|कॉल\s+करेगी|कॉल\s+करेगा|मदद\s+करेगी|मदद\s+करेगा|मदद\s+करेंगे|जवाब\s+देंगे|ढूँढ\s+देंगे|ढूंढ\s+देंगे)/u,
  /वापस\s+कॉल\s+करेंगे|पता\s+करके\s+बता/u,
];

/** `Type "agent"`: the keyword that brings a person. */
const HAND_OFF_WORD =
  /\b(?:type|reply|write|send|likh\w*|bhej\w*|type kar\w*)\b[^.?!]{0,12}\bagent\b|\bagent\b["'”]?\s+(?:likh|type|bhej|लिख|टाइप|भेज)/iu;
/** A connective or comma left at the end of what is kept. */
const DANGLING = /(?:\s*[,;]|\s+(?:and|or|but|aur|और))+\s*$/iu;

/** What is kept only opened the promise ("Review ho jaane par …", "Once it is checked …"): alone it says nothing. */
const ONLY_OPENS =
  /^(?:once|when|after|as soon as|if|jab|जब|अगर)(?=\s)(?![^]*,)|(?:\s(?:par|pe|ke baad|hote hi|to|tab)|\s(?:पर|के बाद|होते ही|तो|तब))[\s,]*$/iu;

/** Clause boundaries inside a sentence (a comma, a semicolon, a dash, "and", "or", "but", "aur", "और"). */
const CLAUSE_SPLIT =
  /(\s*,\s+(?:and\s+|aur\s+|और\s+|or\s+|but\s+)?|\s*;\s*|\s+(?:and|aur|और|or|but)\s+|\s+[—–]\s+)/iu;

/**
 * Removes only the clause that promises a follow-up ("... and our team will call you"), keeping the price, phone number, safety
 * text or link in the rest of the sentence. Null = nothing was left; the sentence itself is returned when it holds no promise.
 */
function cutPromises(sentence: string): string | null {
  // The real hand-off: typing "agent" opens a ticket and a person answers in this chat.
  if (HAND_OFF_WORD.test(sentence) && !/\b(?:call|ring|phone|visit)\b|कॉल/iu.test(sentence)) return sentence;
  if (!FOLLOW_UP.some((re) => re.test(sentence))) return sentence;
  const m = /^([\s\S]*?)([.!?।…]*\s*)$/u.exec(sentence);
  const body = m?.[1] ?? sentence;
  const end = m?.[2] ?? '';
  const parts = body.split(CLAUSE_SPLIT);
  let out = '';
  let kept = 0;
  let firstDropped = false;
  for (let i = 0; i < parts.length; i += 2) {
    const clause = parts[i] ?? '';
    if (FOLLOW_UP.some((re) => re.test(clause))) {
      if (i === 0) firstDropped = true;
      continue;
    }
    out += kept === 0 ? clause : `${parts[i - 1] ?? ' '}${clause}`;
    kept += 1;
  }
  // Too little left to stand on its own ("tell you" after "we'll check and"): the whole sentence was the promise. A cut at the
  // start of the promise in a sentence of one clause keeps what came before it ("• Tata Green ₹3,980 Our team will call you").
  const words = out
    .trim()
    .split(/\s+/u)
    .filter((w) => w !== '').length;
  if (kept === 0 || (words < 3 && !/\d/u.test(out))) {
    const at = Math.min(...FOLLOW_UP.map((re) => re.exec(sentence)?.index ?? Infinity));
    const before = Number.isFinite(at) ? sentence.slice(0, at).trim() : '';
    // "Send us the photo and" → "Send us the photo.": no dangling connective, and the sentence keeps its end.
    const clean = before.replace(DANGLING, '').trim();
    if (clean === '' || ONLY_OPENS.test(clean) || !(/\d/u.test(clean) || clean.split(/\s+/u).length >= 3))
      return null;
    return clean === before ? before : `${clean}${end.trim() === '' ? '.' : end.trimEnd()}`;
  }
  out = out.trim();
  if (firstDropped) out = out.charAt(0).toUpperCase() + out.slice(1);
  return `${out}${end.trim() === '' ? end : end.trimEnd()}`;
}

const NOT_ABOUT_DELIVERY =
  /refund|replac|return|claim|support|reply|replies|respond|answer|warranty|cancel|rifund|वापस|बदल|वारंटी/iu;
const DELIVERY_EN = /deliver|ship|reach|arriv|dispatch/iu;
const DELIVERY_HINGLISH =
  /delivery|pahunch|aayega|aaega|milegi|milega|mil\s+ja(?:a)?yeg[ai]|ho\s+ja(?:a)?yeg[ai]|hogi|hoga/iu;
const DELIVERY_HI = /डिलीवरी|पहुँच|पहुंच|मिलेगा|मिलेगी|मिल\s+जाएगा|मिल\s+जाएगी|होगी/u;
/** The words that promise "next day" in English, Hinglish and Hindi (Devanagari digits too). */
const PROMISE_EN =
  /\b(?:(?:in|within|by)\s+)?(?:about\s+)?(?:(?:a|1|one)[- ](?:working\s+)?day|(?:next|same)[- ]day|(?:24|twenty[- ]four)\s*(?:hours?|hrs?)|tomorrow|overnight)\b(?:\s+delivery)?/giu;
const PROMISE_HINGLISH =
  /\b(?:(?:1|ek)\s+din\b(?:\s+(?:mein|me|ki))?(?:\s+(?:delivery|hogi|hoga))?|(?:24|chaubis)\s*ghant[ea](?:\s+(?:ke\s+andar|mein|me))?|kal\s+(?:tak|hi)|kal(?=\s+(?:mil|pahunch|aa|ho))|agle\s+din|ek\s+din\s+mein)(?=[\s.,!?]|$)/giu;
const PROMISE_HI =
  /(?<![\d०-९])(?:(?:1|१|एक)\s+दिन(?:\s+(?:में|की))?(?:\s+(?:डिलीवरी|होगी))?|अगले\s+दिन|कल\s+तक|कल(?=\s+(?:मिल|पहुँच|पहुंच|आ|हो))|(?:24|२४)\s+घंटे(?:\s+के\s+अंदर)?)/gu;

/** The sentence promises delivery in a day (about delivery, not a refund or a reply time). */
function oneDayClaim(sentence: string): boolean {
  if (NOT_ABOUT_DELIVERY.test(sentence)) return false;
  const test = (re: RegExp) => new RegExp(re.source, re.flags.replace('g', '')).test(sentence);
  return (
    (DELIVERY_EN.test(sentence) && test(PROMISE_EN)) ||
    (DELIVERY_HINGLISH.test(sentence) && test(PROMISE_HINGLISH)) ||
    (DELIVERY_HI.test(sentence) && test(PROMISE_HI))
  );
}

/** Whether any sentence of the text promises delivery in a day (used to decide if a PIN's real answer is needed). */
export function hasOneDayClaim(text: string): boolean {
  return text
    .split('\n')
    .some((line) => splitSentences(line).some((s) => oneDayClaim(s) && !WORDS_MARK.test(s)));
}

/** With no PIN known (or none in the list), the promise is said for Raipur, in words. */
function qualifyOneDay(sentence: string): string {
  if (WORDS_MARK.test(sentence) || !oneDayClaim(sentence)) return sentence;
  let out = sentence;
  if (DELIVERY_EN.test(out)) out = out.replace(PROMISE_EN, (m) => `${m}${IN_WORDS.en}`);
  if (DELIVERY_HINGLISH.test(out) && !WORDS_MARK.test(out))
    out = out.replace(PROMISE_HINGLISH, (m) => `${m}${IN_WORDS.hinglish}`);
  if (DELIVERY_HI.test(out) && !WORDS_MARK.test(out))
    out = out.replace(PROMISE_HI, (m) => `${m}${IN_WORDS.hi}`);
  return out;
}

const RUPEE =
  /(?:(?<![A-Za-z0-9]|\d\s)(?:Rs(?:\.\s*|\s+)|INR\s+)|₹\s?)(\d+(?:,\d+)*)(\.\d{1,2})?(?![A-Za-z0-9])/giu;
/** A comma-grouped number is one price only when its grouping is already the Indian one (4,321 · 12,500 · 1,23,456). */
const INDIAN_GROUPED = /^\d{1,2}(?:,\d{2})*,\d{3}$/u;
/**
 * Prices in the Indian format with the rupee sign: ₹4,321, ₹1,00,000. Only a number that is clearly one price is changed:
 * plain digits, or digits already grouped the Indian way. "₹499,599 for both" (two prices) and "6203 RS 10" are left alone.
 */
function indianPrices(sentence: string): string {
  return sentence.replace(RUPEE, (m, whole: string, frac: string | undefined) => {
    if (whole.includes(',') && !INDIAN_GROUPED.test(whole)) return m;
    if (whole.endsWith(',') || whole.includes(',,')) return m;
    const n = Number(whole.replaceAll(',', ''));
    return Number.isSafeInteger(n) ? `₹${n.toLocaleString('en-IN')}${frac ?? ''}` : m;
  });
}

export function finalizeOutgoing(text: string, ctx: OutgoingContext): { text: string; fixes: OutgoingFix[] } {
  const fixes = new Set<OutgoingFix>();
  const pin = ctx.pin;
  const inList = pin !== null && ctx.oneDayPins.includes(pin);
  let replacementUsed = false;
  let rangeUsed = false;
  const listed = listedPins(text, ctx.oneDayPins, ctx.customerText);
  const mine = new Set(pinsIn(ctx.customerText));
  const drop = (sentence: string, hasLink: boolean): boolean => {
    if (listed.length > 0 && pinsIn(sentence).some((p) => listed.includes(p) && !mine.has(p))) {
      fixes.add('pin_list');
      return true;
    }
    if (hasLink)
      return ctx.registered && sentence.includes('utm_content=signup') ? (fixes.add('invite'), true) : false;
    if (STOCK.test(sentence)) {
      fixes.add('stock');
      // About a part nobody matched, "in stock" claims we have it.
      if (ctx.unmatched) fixes.add('denial');
      return true;
    }
    if (ctx.unmatched && (flatDenial(sentence) || claimsPart(sentence))) {
      fixes.add('denial');
      return true;
    }
    if (ctx.registered && INVITE.test(sentence)) {
      fixes.add('invite');
      return true;
    }
    return false;
  };
  const lines = text.split('\n');
  const kept: string[] = [];
  const links: string[] = [];
  for (const line of lines) {
    const hasLink = /https?:\/\//u.test(line);
    if (hasLink) {
      if (!drop(line, true)) {
        kept.push(line);
        links.push(line);
      }
      continue;
    }
    // Prices first, on the whole line ("Rs. 450" holds a full stop), then each sentence is checked and said.
    const priced = indianPrices(line);
    if (priced !== line) fixes.add('price');
    const sentences = splitSentences(priced)
      .flatMap((s) => {
        const cut = cutInternal(s);
        if (cut !== s) fixes.add('internal');
        return cut === null ? [] : [cut];
      })
      .flatMap((s) => {
        if (ctx.teamReply) return [s];
        const cut = cutPromises(s);
        if (cut !== s) fixes.add('follow_up');
        return cut === null ? [] : [cut];
      })
      .filter((s) => s.trim() === '' || !drop(s, false))
      .flatMap((s) => {
        // "in Raipur" does not make a 1-day claim true for a product we order in (review 2026-12-20).
        if (!oneDayClaim(s) || (WORDS_MARK.test(s) && !ctx.onOrder)) return [s];
        // A 1-day claim stands only for a PIN in the list and a product a shop has listed; otherwise it is the PIN's own answer
        // when we have it (once), else said for the selected PIN codes.
        if (pin !== null && inList && !ctx.onOrder) return [s];
        fixes.add('one_day');
        if (pin !== null && ctx.pinReplacement) {
          if (replacementUsed) return [];
          replacementUsed = true;
          return [ctx.pinReplacement];
        }
        if (ctx.onOrder) {
          // A product we order in: its real days, once.
          if (rangeUsed) return [];
          rangeUsed = true;
          return [onOrderSentence(ctx.style, ctx.onOrder.min, ctx.onOrder.max)];
        }
        return [qualifyOneDay(s)];
      })
      .join(' ');
    kept.push(sentences);
  }
  const tidy = (parts: string[]) =>
    parts
      .join('\n')
      .replace(/\n{3,}/gu, '\n\n')
      .trim();
  if (fixes.size === 0 && text.trim() !== '') return { text, fixes: [] };
  let out = tidy(kept);
  const nonLink = tidy(kept.filter((l) => !links.includes(l)));
  if (ctx.unmatched && fixes.has('denial'))
    // A denial or a claim about the part nobody matched: the fixed honest sentence replaces the words, the links stay.
    out = tidy([unmatchedFallback(ctx.style, ctx.unmatched), '', ...links]);
  else if (nonLink === '') {
    fixes.add('empty');
    const base = ctx.unmatched
      ? unmatchedFallback(ctx.style, ctx.unmatched)
      : ctx.hasProducts
        ? t(ctx.style, 'srv_wa_guard_empty')
        : fixes.has('pin_list')
          ? deliveryReply(ctx.style, null, null, ctx.oneDayPins).text
          : t(ctx.style, 'srv_wa_guard_ask');
    out = tidy([base, '', ...links]);
  }
  return { text: out, fixes: [...fixes] };
}
