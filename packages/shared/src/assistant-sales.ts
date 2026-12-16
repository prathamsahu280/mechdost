import { tagBotUrl } from './utm';

/**
 * Sales mode of the WhatsApp assistant (founder 2026-12-14: "open it to all customers and also make it like sale
 * oriented so it tries to get more customers to sign up and also to promote products to them"). Pure rules shared by
 * the reply job and its tests; the wording lives in the locale files (`assistant.srv_wa_signup*`), the switch is the
 * admin setting `whatsapp.ai_sales_mode`. The rules: the question is answered first; sales stay out of complaints,
 * refunds, delivery and order problems, hand-offs and tickets; one "no" or "stop" ends promotion for the conversation;
 * the sign-up invite goes at most once per conversation and never to a number that already has an account.
 */

/** A "no thanks / stop" in English, Hinglish or Hindi: promotion ends for the conversation. */
const DECLINE =
  /\b(not interested|no thanks?|no thank you|stop (it|this|messag\w*|send\w*|promot\w*|selling)|dont (want|need|send)|don'?t (want|need|send)|leave me alone|unsubscribe|nahi chahiye|nahin chahiye|nahi chahie|zaroorat nahi|zarurat nahi|jarurat nahi|interested nahi|mat bhejo|band karo|bas karo|rehne do|rahne do)\b|नहीं चाहिए|नही चाहिए|ज़रूरत नहीं|जरूरत नहीं|दिलचस्पी नहीं|बंद करो|मत भेजो|रहने दो|बस करो/iu;

/** A lone "stop": no promotion either (the opt-out switch itself needs the words "stop notifications", `whatsapp-optout`). */
const BARE_STOP = /^\s*stopp?\W*$/iu;

/** A complaint, anger or an order / delivery / money problem: a support matter, never a sales moment. */
const TROUBLE =
  /\b(refund\w*|complain\w*|angry|this\s+is\s+(?:a\s+|an\s+)?fake|it'?s\s+fake|you\s+sold\s+(?:me\s+)?(?:a\s+|an\s+)?fake|(?:ye|yeh)\s+(?:\w+\s+)?nakli|furious|fuming|livid|outraged|infuriat\w*|worst|terrible|useless|fraud\w*|scam\w*|cheat\w*|pathetic|disgusting|harass\w*|not (yet )?(delivered|received|arrived)|didn'?t (get|receive)|did not (get|receive)|still waiting|delay(ed)?|damaged?|faulty|defective|wrong (part|item|product|size|one)|dead on arrival|very\s+upset|waste\s+of\s+money|fed\s+up|never\s+buying\s+again|bad\s+experience|poor\s+service|awful|horrible|disappointing|legal\s+action|lawyer|na?hi(?:n)?\s+a(?:a)?ya|delivery\s+na?hi(?:n)?\s+hui|late\s+ho\s+gaya|gussa|money back|not happy|disappointed|bad service|ghatiya|na?hi(?:n)?\s+pahunch\w*|late delivery|delivery late|order\s+(?:kahan|kaha|kidhar)(?!\s+se\b)|bura\s+laga|bahut\s+bura|pais[ae]\s+(?:ba(?:a)?rba(?:a)?d\w*|doob\w*|kat\s+gaya|kat\s+gaye)|money\s+(?:got\s+|was\s+)?deducted|amount\s+(?:got\s+|was\s+)?deducted|not\s+satisfied\s+with\s+(?:your|the|this)\s+(?:service|delivery|order|support|product|part|item)|unsatisfied|(?:nobody|no\s+one)\s+(?:replied|answered|answers|responded|responds|picked|picks|called|calls|calls?\s+back)|kab\s+(?:aayega|ayega|aayegi|ayegi|milega|milegi)\s+(?:mera|meri|mere)\s+(?:parcel|order|saman|samaan|booking|delivery)|nothing\s+(?:came|arrived|received)|consumer court|police|(?:tuta|toota|tooti|tuti|phata)\s+(?:hua|hui)|cancel\w*|where is my|my order|my booking|order status|shikayat|bakwas|bekar|dhokha|dhoka|wapas|mera\s+order\s+(?:kahan|kaha|kab\s+(?:aayega|ayega|aaega|milega|pahunch\w*|tak)|nahi|nhi|abhi|late|cancel|ka\s+status|status|track|aaya|aya|mila|galat|kharab)|mera\s+parcel|meri booking|abhi tak (nahi|nhi)|nahi mila|nahi aaya)\b|चोर|परेशान|नाखुश|निराश|घटिया|(?:खराब|ख़राब)\s+सर्विस|नहीं\s+पहुँच\w*|नहीं\s+पहुंच\w*|उपभोक्ता|कंज्यूमर|पुलिस|शिकायत|रिफंड|रिफ़ंड|धोखा|बकवास|बेकार|पैसे वापस|नाराज़|नाराज|देरी|मेरा\s+ऑर्डर\s+(?:कहाँ|कहां|कब|नहीं|अभी|लेट|देरी|कैंसल|गलत|खराब|ख़राब)|ऑर्डर\s+(?:कहाँ|कहां|किधर)|मेरे\s+पैसे\s+(?:कट|डूब)\w*|पैसे\s+(?:कट|डूब)\s+गए|डिलीवरी\s+नहीं\s+हुई|सर्विस\s+(?:बहुत\s+)?(?:खराब|ख़राब)|बहुत\s+बुरा|बुरा\s+लगा|पैस[ेा]\s+बर्बाद|नहीं मिला|नहीं आया|कैंसल/iu;

/**
 * Words a buyer uses too ("I need to replace my brake pads", "battery kharab ho gayi, nayi batao", founder 2026-12-15):
 * trouble only when the message is also about something MechDost sent or an order (`ORDER_CONTEXT`).
 */
const CONDITION =
  /\b(replace\w*|broken|dead|barbaad|barbad|fake|nakli|naqli|duplicate|not\s+satisfied|unsatisfied|galat|kharab|toota|tooti|not\s+working|stopped\s+working|nahi\s+chal(?:a|ta|ti))\b|खराब|ख़राब|बर्बाद|नकली|गलत|टूटा|टूटी|काम\s+नहीं/iu;
const ORDER_CONTEXT =
  /\b(order\w*|received|receive|delivered|delivery|arrived|sent|send|shipped|got|you (gave|sent)|mila|mili|aaya|aayi|aaye|diya|bheja|bheji|nikla|nikli|nikle)\b|ऑर्डर|मिला|मिली|आया|आई|भेजा|भेजी|दिया|निकला|निकली|निकले/iu;

/** The customer said no, or asked to stop. */
export const declinesSales = (text: string): boolean => DECLINE.test(text) || BARE_STOP.test(text);

/** The customer is complaining, upset, or asking about an order or money problem. */
export const hasTrouble = (text: string): boolean =>
  TROUBLE.test(text) || (CONDITION.test(text) && ORDER_CONTEXT.test(text));

/**
 * Promotion is allowed for this message when neither it nor any earlier customer message of the conversation declined
 * or complained (a "no" is remembered, not just the latest line).
 */
export function salesAllowed(question: string, earlierQuestions: readonly string[]): boolean {
  return ![question, ...earlierQuestions].some((q) => declinesSales(q) || hasTrouble(q));
}

/** The marker every sign-up link carries (`utm_content=signup`, `@mechdost/shared/utm`). */
export const SIGNUP_MARK = 'utm_content=signup';

/** An earlier reply of the conversation already carried the sign-up invite. */
export const alreadyInvited = (earlierReplies: readonly string[]): boolean =>
  earlierReplies.some((r) => r.includes(SIGNUP_MARK));

/**
 * Whether this reply may carry a sign-up invite (founder 2026-12-15, replaces "once per conversation"): at most `max`
 * invites in the 24-hour conversation (admin setting `whatsapp.ai_signup_invites_max`) and never in two replies in a
 * row. `earlierReplies` are the conversation's sent replies, oldest first. `attempt` is this invite's number (analytics).
 */
export function inviteTurn(
  earlierReplies: readonly string[],
  max: number,
): { allowed: boolean; attempt: number } {
  const sent = earlierReplies.filter((r) => r.includes(SIGNUP_MARK)).length;
  const lastWasInvite = (earlierReplies.at(-1) ?? '').includes(SIGNUP_MARK);
  return { allowed: max > 0 && sent < max && !lastWasInvite, attempt: sent + 1 };
}

/** The pages a sign-up link may return to: one product page, the shop, the cart or the orders list (`/hi` for Hindi). */
const RETURN_PAGE =
  /^(?:\/hi)?\/(?:shop\/[a-z0-9][a-z0-9-]{0,119}|shop(?:\?(?:q|category)=[A-Za-z0-9%._-]{1,80})?|cart|orders)$/u;

/**
 * The tagged sign-in / create-account link of the invite. `next` is the page to return to after sign-up (the product the
 * conversation is about): checked against a short list of our own pages here and again by the login page's `safeNext`;
 * anything else signs up plainly. Keeps the `/hi` locale and adds `utm_content=signup` after `next`, so first-touch
 * attribution reads the tags on the sign-in page itself.
 */
/** A shop search that is too long for `RETURN_PAGE` cut at a word boundary, else the shop itself: never lost, never home. */
function fitShopSearch(next: string): string {
  const m = /^((?:\/hi)?\/shop)\?q=(.*)$/su.exec(next);
  if (!m) return next;
  const [, base = '/shop', raw = ''] = m;
  // A huge query is not scanned word by word (it would cost time for nothing): it goes to the shop at once.
  if (raw.length > 400) return base;
  let words: string[];
  try {
    words = decodeURIComponent(raw)
      .split(/\s+/u)
      .filter((w) => w !== '')
      .slice(0, 30);
  } catch {
    return base;
  }
  while (words.length > 0) {
    const candidate = `${base}?q=${encodeURIComponent(words.join(' '))}`;
    if (RETURN_PAGE.test(candidate)) return candidate;
    words.pop();
  }
  return base;
}

export function signupLink(origin: string, locale: 'en' | 'hi', wanted: string | null): string {
  const next = wanted !== null && /^(?:\/hi)?\/shop\?q=/u.test(wanted) ? fitShopSearch(wanted) : wanted;
  const base = `${origin.replace(/\/+$/u, '')}${locale === 'hi' ? '/hi' : ''}/login`;
  const ok = next !== null && RETURN_PAGE.test(next) && (locale === 'hi') === next.startsWith('/hi/');
  return tagBotUrl(ok && next ? `${base}?next=${encodeURIComponent(next)}` : base, 'signup');
}
