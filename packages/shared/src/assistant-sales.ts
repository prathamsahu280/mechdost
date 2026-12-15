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
  /\b(refund\w*|complain\w*|angry|worst|terrible|useless|fraud\w*|scam\w*|cheat\w*|pathetic|disgusting|harass\w*|not (yet )?(delivered|received|arrived)|didn'?t (get|receive)|did not (get|receive)|still waiting|delay(ed)?|damaged?|broken|faulty|defective|wrong (part|item|product|size)|cancel\w*|replace\w*|where is my|my order|my booking|order status|shikayat|bakwas|bekar|dhokha|dhoka|galat|kharab|toota|wapas|mera order|meri booking|abhi tak (nahi|nhi)|nahi mila|nahi aaya)\b|शिकायत|रिफंड|रिफ़ंड|धोखा|बकवास|बेकार|खराब|ख़राब|गलत|टूटा|पैसे वापस|नाराज़|नाराज|देरी|मेरा ऑर्डर|नहीं मिला|नहीं आया|कैंसल/iu;

/** The customer said no, or asked to stop. */
export const declinesSales = (text: string): boolean => DECLINE.test(text) || BARE_STOP.test(text);

/** The customer is complaining, upset, or asking about an order or money problem. */
export const hasTrouble = (text: string): boolean => TROUBLE.test(text);

/**
 * Promotion is allowed for this message when neither it nor any earlier customer message of the conversation declined
 * or complained (a "no" is remembered, not just the latest line).
 */
export function salesAllowed(question: string, earlierQuestions: readonly string[]): boolean {
  return ![question, ...earlierQuestions].some((q) => declinesSales(q) || hasTrouble(q));
}

/** The marker every sign-up link carries (`utm_content=signup`, `@mechdost/shared/utm`). */
export const SIGNUP_MARK = 'utm_content=signup';

/** An earlier reply of the conversation already carried the sign-up invite: never repeat it. */
export const alreadyInvited = (earlierReplies: readonly string[]): boolean =>
  earlierReplies.some((r) => r.includes(SIGNUP_MARK));
