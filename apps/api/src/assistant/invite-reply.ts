import { neutraliseLinkable } from './whatsapp-format';
import { foldWords } from '@mechdost/shared/whatsapp-optout';

/**
 * Answers to our mechanic invite (founder 2026-12-26; spec 18 "What we last sent"). The model writes the reply ("they don't
 * have to be hard coded"); code gives it the facts, adds the link, checks what it wrote and keeps fixed words for when the
 * model cannot answer. `readInviteAnswer` reads a short yes or no: it picks the fixed words and keeps the link off a "no".
 */
export interface InviteAnswer {
  answer: 'yes' | 'no';
  /** The language the words themselves show; null = none ("Yes", "ok"): the invite's language is used. */
  language: 'en' | 'hi' | 'hinglish' | null;
}

const MAX_WORDS = 8;

const set = (words: string) => new Set(foldWords(words));
/** One of these makes it a yes. */
const YES = set(
  `yes yeah yep yup ok okay okk sure interested interest join joining how kaise judna judenge judunga haan haa han hn hnji haanji ji jee
   हाँ हां हा जी ओके यस जुड़ना जुड़ें जुड़ेंगे कैसे इंटरेस्टेड ज्वाइन जॉइन`,
);
/** One of these makes it a no. */
const NO = set('no nope not nahi nahin nhi na नहीं ना');
/** Words that may stand beside them. */
const FILLER = set(
  `to i am im me want wanna do we can please pls plz sir bhai madam hai hain hu hun hoon kare karein karen karna karu karun chahta chahti
   chahiye batao bataiye bataye mujhe main mein details more tell link bhejo bhejiye sakte sakta thanks thank you abhi dhanyavad
   है हैं हूं हूँ करें करना करूं चाहता चाहती चाहिए बताओ बताइए मुझे मैं में भाई सर सकते लिंक भेजो भेजिए धन्यवाद अभी`,
);
const HINGLISH = set(
  'haan haa han hn hnji haanji ji jee kaise judna judenge judunga nahi nahin nhi na hai hain hu hun hoon karna kare karein chahiye batao mujhe',
);
const ENGLISH = set('interested interest how how to i am want tell details more not');

export function readInviteAnswer(text: string): InviteAnswer | null {
  const words = foldWords(text);
  if (words.length === 0 || words.length > MAX_WORDS) return null;
  if (!words.every((w) => YES.has(w) || NO.has(w) || FILLER.has(w))) return null;
  const answer = words.some((w) => NO.has(w)) ? 'no' : words.some((w) => YES.has(w)) ? 'yes' : null;
  if (answer === null) return null;
  const language = words.some((w) => /\p{Script=Devanagari}/u.test(w))
    ? 'hi'
    : words.some((w) => HINGLISH.has(w))
      ? 'hinglish'
      : words.some((w) => ENGLISH.has(w))
        ? 'en'
        : null;
  return { answer, language };
}

/** Buying words the part finder's list does not hold, Hindi ones above all. */
const BUYING =
  /\b(?:price|rate|order|delivery|parts?|clutch|brake|filter|plug|chain)\b|रेट|कीमत|दाम|भाव|ऑर्डर|डिलीवरी|पार्ट|क्लच|ब्रेक|बैटरी|टायर|ऑयल|फ़िल्टर|फिल्टर/iu;
export const asksAboutBuying = (text: string) => BUYING.test(text.normalize('NFC'));

/** A reply that is about the invite itself. */
export const mentionsAdda = (text: string) => /join|judn|adda|उस्ताद|अड्ड|जुड़|जुड/iu.test(text.normalize('NFC'));

/** Words about joining, for a longer question the model answers. */
const ABOUT_JOINING = /join|judn|judne|apply|register|form|adda|network|जुड़|जुड|फ़ॉर्म|फॉर्म|अड्ड/iu;
export const asksAboutJoining = (text: string) => ABOUT_JOINING.test(text.normalize('NFC'));

export type MechanicStanding = 'waiting' | 'member' | 'rejected' | null;

/**
 * Still to apply as a mechanic. An account alone does not end the invitation: somebody who signed up and stopped before the
 * form is the one it is for (founder 2026-12-26: "push them to apply as a mechanic").
 */
export const mayApply = (n: { mechanic: MechanicStanding; otherApplication: boolean }) =>
  n.mechanic === null && !n.otherApplication;

/** What the model may say about the Mechanic Network, and nothing else (also used by the follow-ups). */
export const ADDA_FACTS =
  "it is the network of Chhattisgarh's own mechanics; when stuck they ask by voice and experienced mechanics answer; they can show their work; joining is free; they fill a short form and our team checks it before approving";

/** The facts and rules that go to the model with an answer to the invite. */
export function inviteNotes(input: {
  account: boolean;
  mechanic: MechanicStanding;
  otherApplication: boolean;
  offer: boolean;
}): string[] {
  const mechanic = {
    waiting: 'sent, waiting for our team',
    member: 'approved',
    rejected: 'not approved',
    none: 'none',
  }[input.mechanic ?? 'none'];
  const facts = `about this number: has a MechDost account: ${input.account ? 'yes' : 'no'}; mechanic application: ${mechanic}; other partner application: ${input.otherApplication ? 'yes' : 'no'}`;
  const known = !mayApply(input);
  if (input.mechanic === 'waiting')
    return [
      facts,
      'do not tell them to join: say their application is with our team and nothing more is needed from them now. Never write a link.',
    ];
  if (known) return [facts, 'do not tell them to join or to create an account'];
  return [
    facts,
    ...(input.account
      ? [
          'they have their account already: only the short mechanic form is left. Never tell them to create an account',
        ]
      : []),
    `what you may say about Ustaad Adda (उस्ताद अड्डा), and nothing else: ${ADDA_FACTS}`,
    input.offer
      ? 'offer running now: Rs 100 off the first order of Rs 2,000 or more, until 5 January 2027'
      : 'there is no offer or discount to mention',
    'answer in their own language and style, short and natural, whether it is a yes, a question or a no. Never write a link or web address: the join button and link are added for you. If they ask about a part, a price or an order instead, answer that as usual; otherwise do not ask which part they need. Do not suggest creating an account, do not promise money, work, a call or a reply later. Only if they ask whether they earn with it: say plainly that it is for getting help and showing their work, and that MechDost promises no work and no money. If they ask who we are or where we got their number: we are MechDost, a car and bike parts and workshop service in Raipur, their number was on a list of mechanics of the area that was given to us, and STOP ends these messages. If they say no, accept it politely and tell them they can send STOP to get no more offers.',
  ];
}

export type InviteProblem = 'link' | 'number' | 'offer' | 'earnings' | 'no_stop';

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
/** The only figures the facts hand over, all of them from the offer. */
const OFFER_NUMBERS = new Set(['100', '2000', '5', '2027']);
const WEB = /https?:|www\.|\b[a-z0-9-]{2,}\.(?:com|in|org|net|co|app|me|ly)\b/iu;
const MONEY =
  /₹|\brs\b|\brs\.|rupee|रुपय|रुपए|discount|डिस्काउंट|छूट|chh?oot|cash ?back|coupon|कूपन|%|free (?:delivery|shipping|part|service)|मुफ़?्त (?:डिलीवरी|पार्ट|सर्विस)/iu;
const EARNINGS =
  /\b(?:earn|earnings?|income|salary|commission|kamaa?(?:i|o|e|y|n[ae])\w*|guarantee)\b|कमाई|कमाएँ|कमाएं|कमाइ|कमाओ|कमाने|कमाना|वेतन|कमीशन|गारंटी/iu;

/** A domain needs an ending of two letters or more: "e.g." and "a.m." are not one. */
const ABBREVIATION = /(?<![\p{L}\p{M}\p{N}.])(?:\p{L}\.){2,}(?![\p{L}\p{M}\p{N}])/gu;

/**
 * Would WhatsApp's link rules (`neutraliseLinkable`, the one definition of them) change it? Compared with the same text after
 * the same harmless normalising, so an ellipsis, a nukta letter or a joined emoji is not mistaken for an address.
 */
function linkable(text: string): boolean {
  const clean = text
    .replace(ABBREVIATION, ' ')
    .normalize('NFKC')
    .replace(/\p{Cf}/gu, '');
  return neutraliseLinkable(clean) !== clean;
}

export type TextProblem = 'link' | 'number' | 'offer' | 'earnings';

/**
 * What any text the model wrote for us must never hold: an address, a figure it was not handed, money or offer words unless
 * an offer was handed over, a promise of earnings. Used for invite answers and for follow-ups.
 */
export function generatedTextProblem(
  text: string,
  allowed: { numbers: ReadonlySet<string>; money: boolean },
): TextProblem | null {
  const plain = digitsOf(text);
  if (WEB.test(plain) || linkable(text)) return 'link';
  if ((plain.match(/\d+/gu) ?? []).some((n) => !allowed.numbers.has(n))) return 'number';
  if (!allowed.money && MONEY.test(plain)) return 'offer';
  return EARNINGS.test(plain) ? 'earnings' : null;
}

/** Devanagari digits as ASCII, and grouping commas gone. */
export const digitsOf = (text: string) =>
  text.replace(/[०-९]/gu, (d) => String(DEVANAGARI_DIGITS.indexOf(d))).replace(/(?<=\d),(?=\d)/gu, '');

const NO_NUMBERS: ReadonlySet<string> = new Set();

/** What the model wrote, against what it was handed. Null = it may go out. */
export function inviteReplyProblem(
  text: string,
  facts: { offer: boolean; declined: boolean },
): InviteProblem | null {
  const problem = generatedTextProblem(text, {
    numbers: facts.offer ? OFFER_NUMBERS : NO_NUMBERS,
    money: facts.offer,
  });
  if (problem !== null) return problem;
  // Somebody who declines is always told how to stop the offers.
  return facts.declined && !/stop|स्टॉप/iu.test(digitsOf(text)) ? 'no_stop' : null;
}
