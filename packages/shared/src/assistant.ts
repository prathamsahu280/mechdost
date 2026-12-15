/**
 * Customer assistant (spec 18; research docs/research/assistant-chatbot.md, founder 2026-12-01). Pure, dependency-free
 * helpers shared by the API, the worker and the website: reply-language detection (English, Hindi, Hinglish), question
 * normalisation with the search tokeniser and synonym list, the free FAQ matcher, the live-data guard, question
 * clustering for FAQ suggestions, and the wire DTOs.
 */
import { z } from 'zod';
import { DEFAULT_SEARCH_VOCAB, isTypoOf, tokenise } from './search';

// ---------------------------------------------------------------------------------------------------------------
// Language

/** How the person wrote: English, Hindi in Devanagari, or Hindi in Latin script (Hinglish). The reply follows it. */
export const REPLY_STYLES = ['en', 'hi', 'hinglish'] as const;
export type ReplyStyle = (typeof REPLY_STYLES)[number];

const DEVANAGARI = /[ऀ-ॿ]/u;
/** Common Hindi function and question words as people type them in Latin script. */
const HINGLISH_WORDS: ReadonlySet<string> = new Set([
  'kya',
  'kyaa',
  'hai',
  'hain',
  'h',
  'kaise',
  'kaisa',
  'kaisi',
  'kese',
  'kab',
  'kitna',
  'kitne',
  'kitni',
  'kahan',
  'kaha',
  'mera',
  'meri',
  'mere',
  'mujhe',
  'muje',
  'chahiye',
  'chaiye',
  'nahi',
  'nahin',
  'nhi',
  'karna',
  'karo',
  'kare',
  'karein',
  'karu',
  'kar',
  'milega',
  'milegi',
  'milta',
  'hoga',
  'hogi',
  'tha',
  'thi',
  'aur',
  'bhi',
  'abhi',
  'wapas',
  'paisa',
  'paise',
  'gaadi',
  'gadi',
  'kaun',
  'kon',
  'kyun',
  'kyu',
  'batao',
  'bataiye',
  'bhai',
  'betri',
  'batri',
  'bateri',
  'eksaid',
  'ji',
  'se',
  'ko',
  'ka',
  'ki',
  'ke',
  'mein',
  'me',
  'par',
  'pe',
  'wala',
  'wali',
  'aayega',
  'ayega',
  'aaega',
  'raha',
  'rahi',
  'sakta',
  'sakte',
  'sakti',
  'dena',
  'lena',
  'liye',
  'ek',
  'koi',
  'kuch',
  'tel',
  'baitri',
  'tayar',
  'theek',
  'thik',
]);

/**
 * Per message, in code (no model call): any Devanagari letter is Hindi; Latin text with two or more Hindi words (or one
 * in a short message) is Hinglish; else English. One-word messages without a signal follow the page language.
 */
export function detectReplyStyle(text: string, pageLocale: 'en' | 'hi'): ReplyStyle {
  if (DEVANAGARI.test(text)) return 'hi';
  const words = tokenise(text);
  if (words.length === 0) return pageLocale;
  const hindiWords = words.filter((w) => HINGLISH_WORDS.has(w)).length;
  if (hindiWords >= 2 || (hindiWords === 1 && words.length <= 4)) return 'hinglish';
  if (words.length === 1 && pageLocale === 'hi') return 'hinglish';
  return 'en';
}

/** Words that make a short message English whatever the thread was (the customer changed language). */
const ENGLISH_SIGNAL: ReadonlySet<string> = new Set([
  'the',
  'of',
  'price',
  'do',
  'you',
  'have',
  'is',
  'what',
  'how',
  'please',
  'need',
  'want',
  'can',
  'does',
  'for',
  'with',
]);

/**
 * The reply style of a message in its conversation (review 2026-12-15: "eksaid betri 35ah ka rate" must not be answered in
 * English): its own style when it has a signal; a short message with none ("6203", "Swift") follows the latest earlier
 * customer message that was Hindi or Hinglish, unless it is plainly English. Always read on the words as written.
 */
export function detectThreadStyle(
  text: string,
  earlier: readonly string[],
  pageLocale: 'en' | 'hi',
): ReplyStyle {
  const own = detectReplyStyle(text, pageLocale);
  if (own !== 'en') return own;
  const words = tokenise(text);
  if (words.length > 5 || words.some((w) => ENGLISH_SIGNAL.has(w))) return own;
  for (const e of earlier.slice(-3).reverse()) {
    const s = detectReplyStyle(e, pageLocale);
    if (s !== 'en') return s;
  }
  return own;
}

// ---------------------------------------------------------------------------------------------------------------
// Normalisation

/** Words that carry no meaning for matching (English, Hindi, Hinglish). */
const STOP: ReadonlySet<string> = new Set([
  'a',
  'an',
  'the',
  'is',
  'are',
  'am',
  'i',
  'me',
  'my',
  'you',
  'your',
  'we',
  'our',
  'it',
  'to',
  'of',
  'for',
  'in',
  'on',
  'at',
  'and',
  'or',
  'do',
  'does',
  'can',
  'could',
  'will',
  'would',
  'should',
  'please',
  'pls',
  'plz',
  'hi',
  'hello',
  'there',
  'what',
  'how',
  'is',
  'be',
  'with',
  'this',
  'that',
  'any',
  'have',
  'has',
  'want',
  'need',
  'kya',
  'kyaa',
  'hai',
  'hain',
  'h',
  'ka',
  'ki',
  'ke',
  'ko',
  'se',
  'me',
  'mein',
  'par',
  'pe',
  'ji',
  'bhai',
  'bhi',
  'aur',
  'mujhe',
  'muje',
  'mera',
  'meri',
  'mere',
  'batao',
  'bataiye',
  'kaise',
  'kese',
  'karna',
  'kare',
  'karein',
  'karu',
  'kar',
  'hoga',
  'hogi',
  'liye',
  'wala',
  'wali',
  'ek',
  'koi',
  'kuch',
  'tha',
  'thi',
  'sir',
  'madam',
  'क्या',
  'है',
  'हैं',
  'का',
  'की',
  'के',
  'को',
  'से',
  'में',
  'पर',
  'जी',
  'भी',
  'और',
  'मुझे',
  'मेरा',
  'मेरी',
  'मेरे',
  'कैसे',
  'करना',
  'करें',
  'कर',
  'होगा',
  'होगी',
  'लिए',
  'एक',
  'कोई',
  'कुछ',
  'था',
  'थी',
  'बताइए',
  'बताओ',
  'हूँ',
  'हूं',
  'ऑन',
]);

/** Hinglish/Hindi word → canonical word (the search synonym list plus assistant words). */
const CANON: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  for (const v of DEFAULT_SEARCH_VOCAB) {
    if (v.kind !== 'synonym' || v.active === false) continue;
    const target = v.expandsTo[0];
    const words = tokenise(v.term);
    if (target && words.length === 1 && words[0]) m.set(words[0], target);
  }
  const extra: Record<string, string> = {
    // money and refunds
    paisa: 'refund',
    paise: 'refund',
    wapas: 'refund',
    vapas: 'refund',
    refund: 'refund',
    refunds: 'refund',
    रिफ़ंड: 'refund',
    रिफंड: 'refund',
    वापस: 'refund',
    पैसा: 'refund',
    पैसे: 'refund',
    // receive
    get: 'get',
    receive: 'get',
    milega: 'get',
    milegi: 'get',
    milta: 'get',
    मिलेगा: 'get',
    मिलेगी: 'get',
    मिलता: 'get',
    मिलती: 'get',
    milti: 'get',
    milte: 'get',
    // cancel
    cancel: 'cancel',
    cancelled: 'cancel',
    cancellation: 'cancel',
    radd: 'cancel',
    कैंसल: 'cancel',
    रद्द: 'cancel',
    // delivery
    delivery: 'delivery',
    deliver: 'delivery',
    delivered: 'delivery',
    shipping: 'delivery',
    ship: 'delivery',
    dilivery: 'delivery',
    delivary: 'delivery',
    डिलीवरी: 'delivery',
    पहुंचेगा: 'delivery',
    पहुँचेगा: 'delivery',
    // cash on delivery
    cod: 'cod',
    cash: 'cash',
    नकद: 'cash',
    कैश: 'cash',
    // order
    order: 'order',
    orders: 'order',
    ordr: 'order',
    ऑर्डर: 'order',
    आर्डर: 'order',
    // workshop / service
    workshop: 'workshop',
    workshops: 'workshop',
    garage: 'workshop',
    garrage: 'workshop',
    वर्कशॉप: 'workshop',
    गैराज: 'workshop',
    service: 'service',
    servicing: 'service',
    सर्विस: 'service',
    repair: 'repair',
    मरम्मत: 'repair',
    रिपेयर: 'repair',
    mechanic: 'mechanic',
    mistri: 'mechanic',
    मैकेनिक: 'mechanic',
    मिस्त्री: 'mechanic',
    // returns
    return: 'return',
    returns: 'return',
    exchange: 'exchange',
    badalna: 'exchange',
    बदलना: 'exchange',
    लौटाना: 'return',
    रिटर्न: 'return',
    // payments
    payment: 'payment',
    pay: 'payment',
    paid: 'payment',
    upi: 'upi',
    card: 'card',
    भुगतान: 'payment',
    पेमेंट: 'payment',
    // contact
    contact: 'contact',
    support: 'support',
    help: 'help',
    madad: 'help',
    सहायता: 'help',
    मदद: 'help',
    call: 'call',
    phone: 'call',
    number: 'call',
    whatsapp: 'whatsapp',
    व्हाट्सएप: 'whatsapp',
    // roadside
    breakdown: 'breakdown',
    puncture: 'puncture',
    पंक्चर: 'puncture',
    roadside: 'roadside',
    sos: 'roadside',
    // account
    login: 'signin',
    signin: 'signin',
    otp: 'otp',
    password: 'password',
    लॉगिन: 'signin',
    ओटीपी: 'otp',
    पासवर्ड: 'password',
    captcha: 'robot',
    robot: 'robot',
  };
  for (const [k, v] of Object.entries(extra)) m.set(k, v);
  return m;
})();

/** Content words of a question, canonical spelling, stop words dropped, order kept, duplicates removed. */
export function questionWords(text: string): string[] {
  const out: string[] = [];
  for (const raw of tokenise(text.slice(0, 500))) {
    if (STOP.has(raw)) continue;
    const w = CANON.get(raw) ?? raw;
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

const wordMatches = (q: string, p: string) => q === p || (p.length >= 5 && isTypoOf(q, p));

/** F1 overlap of two word lists (typos forgiven on words of 5+ letters). 0..1. */
export function overlapScore(question: readonly string[], phrasing: readonly string[]): number {
  if (question.length === 0 || phrasing.length === 0) return 0;
  const hit = phrasing.filter((p) => question.some((q) => wordMatches(q, p))).length;
  if (hit === 0) return 0;
  const recall = hit / phrasing.length;
  const precision = hit / question.length;
  return (2 * recall * precision) / (recall + precision);
}

// ---------------------------------------------------------------------------------------------------------------
// Live data guard

const LIVE_WORDS: ReadonlySet<string> = new Set([
  'price',
  'prices',
  'rate',
  'cost',
  'costs',
  'kitna',
  'kitne',
  'kitni',
  'daam',
  'dam',
  'keemat',
  'kimat',
  'mrp',
  'stock',
  'available',
  'availability',
  'instock',
  'fit',
  'fits',
  'fitment',
  'suit',
  'compatible',
  'कीमत',
  'दाम',
  'रेट',
  'स्टॉक',
  'उपलब्ध',
  'कितना',
  'कितने',
  'फिट',
]);
const OWN_THING =
  /\b(my|mera|meri|mere)\s+(order|booking|request|refund|service|delivery)\b|मेरा\s*(ऑर्डर|आर्डर)|मेरी\s*(बुकिंग|सर्विस)/iu;
const CODE = /\b(?:MD|SR|REQ|QT)-[A-Z]{3}-\d{4}-[0-9A-Z]{6}\b/iu;
const DIGITS = /\p{Nd}{3,}/u;

/**
 * True when a correct answer depends on live data (a price, stock, fitment, the person's own order or booking, a
 * code, a size or number): such a question never gets a fixed FAQ answer and is never learned as one; it goes to the
 * model and its tools.
 */
export function needsLiveData(text: string): boolean {
  if (CODE.test(text) || OWN_THING.test(text) || DIGITS.test(text)) return true;
  return tokenise(text).some((w) => LIVE_WORDS.has(w));
}

// ---------------------------------------------------------------------------------------------------------------
// FAQ

export const FAQ_TOPICS = [
  'delivery',
  'payments',
  'orders',
  'cancel_refund',
  'faulty',
  'coins',
  'workshop',
  'roadside',
  'garage',
  'mechanic_network',
  'partners',
  'bulk',
  'support',
  'account',
  'products',
  'general',
] as const;
export type FaqTopic = (typeof FAQ_TOPICS)[number];

export const FAQ_LIMITS = {
  phrasing: 160,
  phrasings: 12,
  answer: 600,
  label: 60,
  href: 120,
  note: 2000,
} as const;

const Phrasings = z
  .object({
    en: z.array(z.string().trim().min(2).max(FAQ_LIMITS.phrasing)).max(FAQ_LIMITS.phrasings),
    hi: z.array(z.string().trim().min(2).max(FAQ_LIMITS.phrasing)).max(FAQ_LIMITS.phrasings),
    hinglish: z.array(z.string().trim().min(2).max(FAQ_LIMITS.phrasing)).max(FAQ_LIMITS.phrasings),
  })
  .strict();
const PerStyle = (max: number) =>
  z
    .object({
      en: z.string().trim().min(1).max(max),
      hi: z.string().trim().min(1).max(max),
      hinglish: z.string().trim().max(max).default(''),
    })
    .strict();
/** Site paths only (no scheme, no `//`), so an edited link can never point off the site. */
const SitePath = z
  .string()
  .trim()
  .max(FAQ_LIMITS.href)
  .regex(/^\/(?!\/)[A-Za-z0-9/_\-?=&.#]*$/u, { error: 'A site path such as /policies/delivery' });

export const FaqEntryInput = z
  .object({
    topic: z.enum(FAQ_TOPICS),
    phrasings: Phrasings,
    answer: PerStyle(FAQ_LIMITS.answer),
    link: z
      .object({ href: SitePath, label: PerStyle(FAQ_LIMITS.label) })
      .strict()
      .nullable(),
    active: z.boolean(),
  })
  .strict();
export type FaqEntryInput = z.infer<typeof FaqEntryInput>;

/** The seed file `packages/db/seed/assistant-faqs.json` (add-only seed; every entry names its source). */
export const FaqSeedFile = z.array(
  z
    .object({
      key: z.string().regex(/^[a-z0-9][a-z0-9-]{1,79}$/u),
      topic: z.enum(FAQ_TOPICS),
      phrasings: Phrasings,
      answer: z
        .object({
          en: z.string().trim().min(1).max(FAQ_LIMITS.answer),
          hi: z.string().trim().min(1).max(FAQ_LIMITS.answer),
          hinglish: z.string().trim().max(FAQ_LIMITS.answer),
        })
        .strict(),
      link: z
        .object({
          href: SitePath,
          label: z.object({ en: z.string().min(1), hi: z.string().min(1), hinglish: z.string() }).strict(),
        })
        .strict()
        .nullable(),
      liveData: z.literal(false).optional(),
      source: z.string().min(3).max(500),
    })
    .strict(),
);

/** What the matcher needs from an FAQ row. */
export interface FaqCandidate {
  id: string;
  phrasings: { en: readonly string[]; hi: readonly string[]; hinglish: readonly string[] };
}

/** Each entry's phrasings as word lists, computed once per entry object (the API keeps one snapshot for minutes). */
const PREPARED = new WeakMap<FaqCandidate, string[][]>();
function phrasingWords(e: FaqCandidate): string[][] {
  let words = PREPARED.get(e);
  if (!words) {
    words = [...e.phrasings.en, ...e.phrasings.hi, ...e.phrasings.hinglish]
      .map(questionWords)
      .filter((w) => w.length > 0);
    PREPARED.set(e, words);
  }
  return words;
}

/** Minimum F1 overlap for a free answer; below it the model answers. Tuned on the seed phrasings (tests). */
export const FAQ_MATCH_THRESHOLD = 0.67;
/** The best entry must beat the runner-up by this much, else the question is ambiguous and goes to the model. */
const FAQ_MARGIN = 0.08;

/**
 * The FAQ entry that answers `text`, or null. Never for a live-data question, never for long messages (those carry
 * detail an FAQ answer would ignore). Deterministic: ties go to the lower id.
 */
export function matchFaq(
  text: string,
  entries: readonly FaqCandidate[],
): { id: string; score: number } | null {
  if (needsLiveData(text)) return null;
  const q = questionWords(text);
  if (q.length === 0 || q.length > 10) return null;
  const scored = entries
    .map((e) => {
      let best = 0;
      for (const words of phrasingWords(e)) {
        const s = overlapScore(q, words);
        if (s > best) best = s;
      }
      return { id: e.id, score: best };
    })
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const [top, next] = scored;
  if (!top || top.score < FAQ_MATCH_THRESHOLD) return null;
  if (next && next.id !== top.id && top.score - next.score < FAQ_MARGIN) return null;
  return top;
}

// ---------------------------------------------------------------------------------------------------------------
// Clustering (FAQ suggestions; nightly worker)

/** Jaccard similarity of two word sets (typos forgiven like the matcher). */
export function jaccard(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 && b.length === 0) return 1;
  const hit = a.filter((x) => b.some((y) => wordMatches(x, y))).length;
  return hit / (a.length + b.length - hit);
}

export const CLUSTER_SIMILARITY = 0.5;

export interface ClusterInput {
  id: string;
  text: string;
}
export interface QuestionCluster {
  /** Stable key: the representative's sorted words. */
  key: string;
  representative: string;
  members: string[];
}

/**
 * Greedy single-pass clustering, deterministic for the same input set: items are sorted by their normalised words
 * (then id), each joins the first cluster whose representative is similar enough, else starts one. Largest first.
 */
export function clusterQuestions(items: readonly ClusterInput[]): QuestionCluster[] {
  const prepared = items
    .map((i) => ({ ...i, words: questionWords(i.text) }))
    .filter((i) => i.words.length > 0)
    .sort((a, b) => {
      const ka = [...a.words].sort().join(' ');
      const kb = [...b.words].sort().join(' ');
      return ka < kb ? -1 : ka > kb ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  const clusters: { words: string[]; c: QuestionCluster }[] = [];
  for (const item of prepared) {
    const home = clusters.find((c) => jaccard(item.words, c.words) >= CLUSTER_SIMILARITY);
    if (home) home.c.members.push(item.id);
    else
      clusters.push({
        words: item.words,
        c: {
          key: [...item.words].sort().join(' ').slice(0, 200),
          representative: item.text,
          members: [item.id],
        },
      });
  }
  return clusters
    .map((c) => c.c)
    .sort((a, b) => b.members.length - a.members.length || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// ---------------------------------------------------------------------------------------------------------------
// Wire DTOs

export const ASSISTANT_TOOLS = [
  'search_products',
  'find_workshops',
  'my_orders',
  'my_service_requests',
  'policy_lookup',
] as const;
export type AssistantTool = (typeof ASSISTANT_TOOLS)[number];

export const ASSISTANT_REPLY_KINDS = ['faq', 'answer', 'handoff', 'capped'] as const;
export type AssistantReplyKind = (typeof ASSISTANT_REPLY_KINDS)[number];

export const ASSISTANT_TEXT_MAX = 500;
export const ASSISTANT_TURNS_MAX = 50;

export const AssistantTurnDto = z
  .object({ role: z.enum(['user', 'assistant']), text: z.string().trim().min(1).max(ASSISTANT_TEXT_MAX) })
  .strict();

export const AssistantAskDto = z
  .object({
    messages: z
      .array(AssistantTurnDto)
      .min(1)
      .max(ASSISTANT_TURNS_MAX)
      .refine((m) => m.at(-1)?.role === 'user', { error: 'The last message must be from the user' }),
    locale: z.enum(['en', 'hi']).default('en'),
    /** The visitor's PIN code if the site knows it (prices and delivery for that PIN). */
    pincode: z
      .string()
      .regex(/^[1-9]\d{5}$/u)
      .optional(),
  })
  .strict();
export type AssistantAsk = z.infer<typeof AssistantAskDto>;

export const AssistantCardDto = z.object({
  kind: z.enum(['product', 'workshop', 'order', 'service']),
  title: z.string(),
  subtitle: z.string().nullable(),
  href: z.string(),
});
export type AssistantCard = z.infer<typeof AssistantCardDto>;

export const AssistantPageLinkDto = z.object({
  id: z.string(),
  href: z.string(),
  label: z.string(),
  start: z.number().int().min(0).nullable(),
  open: z.boolean(),
  /** "Open Find workshops" when `open`, else null. */
  action: z.string().nullable(),
});
export type AssistantPageLinkOut = z.infer<typeof AssistantPageLinkDto>;

export const AssistantAnswerDto = z.object({
  reply: z.string(),
  model: z.string(),
  kind: z.enum(ASSISTANT_REPLY_KINDS),
  style: z.enum(REPLY_STYLES),
  /** Show the WhatsApp support button under the reply. */
  handoff: z.boolean(),
  /** Tools the model used for this reply (analytics `assistant_tool_used`; never their inputs). */
  tools: z.array(z.enum(ASSISTANT_TOOLS)),
  cards: z.array(AssistantCardDto).max(5),
  link: z.object({ href: z.string(), label: z.string() }).nullable(),
  /**
   * Pages named in `reply` (spec 18, 2026-12-06): only site destinations the person may open (`assistant-pages.ts`).
   * `start` = where `label` sits in `reply` (linked in place); `open` = they asked to go there (an "Open {page}" button
   * labelled `action`, in the reply's language; the app never navigates by itself).
   */
  links: z.array(AssistantPageLinkDto).max(8),
});
export type AssistantAnswer = z.infer<typeof AssistantAnswerDto>;

// ---------------------------------------------------------------------------------------------------------------
// Admin → Chatbot

const StyleText = z.object({ en: z.string(), hi: z.string(), hinglish: z.string() });
const StyleList = z.object({
  en: z.array(z.string()),
  hi: z.array(z.string()),
  hinglish: z.array(z.string()),
});

export const AdminFaqDto = z.object({
  id: z.string(),
  key: z.string(),
  kind: z.enum(['faq', 'note']),
  topic: z.enum(FAQ_TOPICS),
  phrasings: StyleList,
  answer: StyleText,
  link: z.object({ href: z.string(), label: StyleText }).nullable(),
  active: z.boolean(),
  source: z.enum(['seed', 'admin', 'suggestion', 'auto']),
  sourceRef: z.string().nullable(),
  adminEdited: z.boolean(),
  version: z.number().int(),
  updatedAt: z.string(),
});
export type AdminFaqDto = z.infer<typeof AdminFaqDto>;

export const SUGGESTION_STATUSES = ['pending', 'approved', 'dismissed', 'auto_published'] as const;

export const AdminSuggestionDto = z.object({
  id: z.string(),
  clusterKey: z.string(),
  status: z.enum(SUGGESTION_STATUSES),
  canonicalQuestion: z.string(),
  variants: StyleList,
  answer: StyleText,
  answerSource: z.enum(['model_common', 'consolidated']),
  occurrences: z.number().int(),
  avgCostMicroPaise: z.number().int(),
  consistent: z.boolean(),
  downVotes: z.number().int(),
  faqId: z.string().nullable(),
  version: z.number().int(),
  createdAt: z.string(),
});
export type AdminSuggestionDto = z.infer<typeof AdminSuggestionDto>;

export const ChatbotStatsDto = z.object({
  days: z.number().int(),
  freeAnswers: z.number().int(),
  aiAnswers: z.number().int(),
  aiCostPaise: z.number().int(),
  savedPaise: z.number().int(),
  pendingSuggestions: z.number().int(),
  votesUp: z.number().int(),
  votesDown: z.number().int(),
  flaggedFaqIds: z.array(z.string()),
});

export const AdminChatbotView = z.object({
  faqs: z.array(AdminFaqDto),
  suggestions: z.array(AdminSuggestionDto),
  stats: ChatbotStatsDto,
});
export type AdminChatbotView = z.infer<typeof AdminChatbotView>;
