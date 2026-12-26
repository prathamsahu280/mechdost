import { safetyCaveats } from './safety';
import type Anthropic from '@anthropic-ai/sdk';
import { uuidv7 } from '@mechdost/db/repo';
import {
  detectThreadStyle,
  matchFaq,
  needsLiveData,
  type AssistantCard,
  type AssistantTool,
  type ReplyStyle,
} from '@mechdost/shared/assistant';
import { hasTrouble, salesAllowed } from '@mechdost/shared/assistant-sales';
import { resolvePageLinks, wantsToOpenPage, type AssistantPageLink } from '@mechdost/shared/assistant-pages';
import { EMAIL_SUPPORT_PHONE } from '@mechdost/shared/email-layout';
import en from '@mechdost/shared/i18n/en.json';
import hi from '@mechdost/shared/i18n/hi.json';
import type { NavRole } from '@mechdost/shared/site-nav';
import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import { log } from '../logger';
import { RateLimitUnavailable, type RateLimiter, type RateRule } from '../rate-limit/limiter';
import { assistantMaxTokens, runAssistant, type EngineResult } from './engine';
import { maskForLog, namesIn } from './mask';
import { AssistantUnavailableError, type AssistantModel } from './provider';
import { paiseToMicro, type AssistantRuntime } from './runtime';
import {
  cardSubtitle,
  productCardTitle,
  confirmedCodes,
  runTool,
  type AssistantData,
  type ProductHit,
  type ToolContext,
} from './tools';
import { asksIfBot, identityOnly, identityReply, identityStyle, withoutIdentityTalk } from './identity';
import { asksDelivery, deliveryReply, pincodeIn, type DeliveryKind } from './delivery';
import { guessPartKind, normaliseSpoken, type PartGuess } from './part-kind';
import { nextQuestion, threadFacts, type ThreadFacts } from './thread-facts';
import { resolvePin } from './customer-pin';
import { hasOneDayClaim } from './outgoing';
import { partNumberCandidates, personalIdTokens, stripPersonalIds } from './part-numbers';
import {
  admitsMiss,
  unmatchedFallback,
  flatDenial,
  guardUnmatchedReply,
  isSecondMiss,
  nearMatches,
  specSearchContext,
  unmatchedContext,
  unmatchedSecond,
  websiteLink,
  type WebsiteLink,
} from './unmatched';
import { looksLikeProductQuery } from './presearch';
import { cardsAsked, isStranded, readShopping, type ShoppingRead } from './shopping';
import { categoryOfSearch, namedBrands, productSearchWords } from './search-words';
import { productListBody } from './list-body';
import { withDeadline } from '../notify/deadline';
import { buildUserContext } from './user-context';
import { NEUTRALISE_MAX, neutraliseLinkable, toWhatsAppMarks } from './whatsapp-format';

/**
 * The one assistant pipeline (spec 18), shared by the website chat (`routes/assistant.ts`) and WhatsApp
 * (`whatsapp-autoreply.ts`, 2026-12-06): free FAQ answer → max turns → the site's ₹ cap → the site's daily messages →
 * the person's daily messages → a concurrency slot → the model with read-only tools → page links → the question log.
 * Channels differ only in the per-request context block (never the cached prompt), the log's `channel` and what the
 * caller does with the result. Every cap answers with a hand-off, never an error.
 */

/** Only the latest turns go to the model (research section b). */
export const MODEL_TURNS = 8;
const DAY = 86_400;

export type AssistantChannel = 'web' | 'whatsapp';

export interface AnswerTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AnswerInput {
  channel: AssistantChannel;
  /** Step timing for diagnosis (live 2026-12-07: WhatsApp replies hung with no error); never affects the answer. */
  onStep?: (step: string) => void;
  /** The conversation, oldest first; the last is the person's new message. */
  turns: readonly AnswerTurn[];
  /** Site language (links get `/hi` on the Hindi site; the style detector's tie-break). */
  locale: 'en' | 'hi';
  pincode: string | null;
  /** The verified person (signed in, or a WhatsApp number that matches an account); null = public answers only. */
  userId: string | null;
  /** Key of the person's daily message counter (their id, or a hashed WhatsApp number); null = not counted. */
  dailyKey: string | null;
  partnerRoles: readonly string[];
  navRoles: readonly NavRole[];
  requestId?: string;
  /** The customer's PIN worked out once by the caller (the thread's newest, else the saved one); null = none known. */
  pin?: string | null;
  /** WhatsApp sales mode for this message (`sales.ts`): `on` = may promote, `paused` = must not, absent = off. */
  sales?: 'on' | 'paused';
  /** WhatsApp: the template we last sent this person, as marked data (`last-sent.ts`). Sent with the new message only. */
  lastSent?: string;
  /** The language to answer in when the words themselves show none ("Yes" to a Hindi message of ours). */
  style?: ReplyStyle;
  /** No stored FAQ answer: the message answers something we sent, so it is for the model (`last-sent.ts`). */
  noStored?: boolean;
}

export type FixedKey = 'srv_handoff' | 'srv_capped' | 'srv_max_turns';

export interface AnswerResult {
  kind: 'faq' | 'answer' | 'handoff' | 'capped';
  /** The reply points the person to a human (the answer named support, or a fixed hand-off / cap text). */
  handoff: boolean;
  /** Set when `kind` is handoff/capped: which fixed text applies (each channel words it its own way). */
  fixedKey: FixedKey | null;
  reply: string;
  style: ReplyStyle;
  model: string;
  /** Question-log id (thumbs up/down); null when nothing was logged. */
  id: string | null;
  tools: AssistantTool[];
  cards: AssistantCard[];
  links: (AssistantPageLink & { action: string | null })[];
  /**
   * The model provider failed and the catalogue had nothing to show either: the fixed text is an apology, not a hand-off
   * anyone asked for, so WhatsApp opens no ticket and does not pause the AI (lead 2026-12-22).
   */
  unavailable?: true;
  /** The model typed a web address (removed from `reply`): a reply that must not hold one is refused (`invite-reply.ts`). */
  wroteAddress?: true;
  /** The FAQ's own link (admin-set), already localised. */
  faqLink: { href: string; label: string } | null;
  /** WhatsApp product list (2026-12-09): the brand slug and shop category the message named, for the list's words. */
  listBrand?: string | null;
  listCategory?: string | null;
  /**
   * A product question nothing matched (founder 2026-12-15, spec 18 "A part nobody could match"): codes only. The caller adds
   * the website link and, when it may, the sign-up line, and records the event.
   */
  unmatched?: {
    kind: 'number' | 'name';
    category: PartGuess['category'] | 'none';
    attempt: 1 | 2;
    nearShown: boolean;
    link: WebsiteLink;
    /** For the fixed fallback of the last outgoing check (`outgoing.ts`); never sent anywhere. */
    guess: PartGuess | null;
    savedVehicle: string | null;
    facts: ThreadFacts;
    /** How the honesty guard treated the model's words: kept, trimmed (one sentence cut), asked (the question added), replaced (all). */
    guardMode: 'kept' | 'trimmed' | 'asked' | 'replaced';
  };
  /** A product shown is one we order in (sell on order). */
  onOrder?: { min: number; max: number } | null;
  /** The customer's PIN, worked out once (the caller's value, else the thread's newest, else the saved one). */
  pin?: string | null;
  /** The customer's PIN real delivery answer, when a "1 day" in the words must give way to it. */
  pinReplacement?: string | null;
  /** Set when the reply is the fixed delivery answer (`delivery.ts`): which one. The sign-up invite's reason follows it. */
  delivery?: DeliveryKind;
}

export interface AnswerDeps {
  model: AssistantModel;
  runtime: AssistantRuntime;
  data: AssistantData;
  limiter: RateLimiter;
}

/** The fixed hand-off texts (locale files), in the style the person wrote in. */
export const fixedText = (
  style: ReplyStyle,
  key:
    | FixedKey
    | 'srv_wa_handoff'
    | 'srv_wa_no_agent'
    | 'srv_wa_try_again'
    | 'srv_wa_media'
    | 'srv_wa_media_voice'
    | 'srv_wa_media_voice_photo'
    | 'srv_wa_voice_long'
    | 'srv_wa_voice_unheard'
    | 'srv_wa_invite_join'
    | 'srv_wa_invite_offer'
    | 'srv_wa_invite_button'
    | 'srv_wa_invite_pending'
    | 'srv_wa_invite_no'
    | 'srv_wa_fu_button_join'
    | 'srv_wa_fu_button_part'
    | 'srv_wa_fu_part'
    | 'srv_wa_fu_offer'
    | 'srv_wa_fu_stop'
    | 'srv_wa_fu_last'
    | 'srv_found_product'
    | 'srv_found_products'
    | 'srv_found_contact'
    | 'srv_roadside_call',
  phone: string = EMAIL_SUPPORT_PHONE,
) =>
  (style === 'hinglish'
    ? en.assistant[`${key}_hinglish`]
    : style === 'hi'
      ? hi.assistant[key]
      : en.assistant[key]
  ).replace('{phone}', phone);

/** Page names in the reply's language (`siteSearch.dest_<id>`); Hinglish uses the English names. */
const pageTitle = (style: ReplyStyle) => (id: string) =>
  ((style === 'hi' ? hi : en).siteSearch as Record<string, string | undefined>)[`dest_${id}`] ?? null;
const openLabel = (style: ReplyStyle, page: string) =>
  (style === 'hinglish'
    ? en.assistant.srv_open_page_hinglish
    : style === 'hi'
      ? hi.assistant.srv_open_page
      : en.assistant.srv_open_page
  ).replace('{page}', page);

/** Shop categories with a "See all …" button (slug → `categories.<key>` in the locale files). */
const CATEGORY_KEYS: Readonly<Record<string, 'tyres' | 'lubricants' | 'batteries' | 'bearings' | 'filters'>> =
  {
    tyres: 'tyres',
    lubricants: 'lubricants',
    batteries: 'batteries',
    bearings: 'bearings',
    filters: 'filters',
  };

/** The category page as an open link ("See all lubricants" → `/shop?category=lubricants`), or null. */
export function categoryLink(
  slug: string | null,
  style: ReplyStyle,
  path: (href: string) => string,
): AnswerResult['links'][number] | null {
  const key = slug ? CATEGORY_KEYS[slug] : undefined;
  if (!slug || !key) return null;
  const name = (style === 'hi' ? hi : en).categories[key];
  const action =
    style === 'hinglish'
      ? en.assistant.srv_wa_see_category_hinglish.replace('{category}', name)
      : (style === 'hi' ? hi : en).assistant.srv_wa_see_category.replace(
          '{category}',
          style === 'hi' ? name : name.toLowerCase(),
        );
  return {
    id: `category_${slug}`,
    href: path(`/shop?category=${slug}`),
    label: name,
    start: null,
    open: true,
    action,
  };
}

export const mentionsSupport = (text: string) => /whatsapp|व्हाट्सएप|7978776551/iu.test(text);

/** The WhatsApp hand-off marker the context block asks for (never shown to the person). */
const HANDOFF_MARK = /\s*\[\[\s*handoff\s*\]\]\s*/iu;

/**
 * Removes every web address the model or an FAQ wrote (markdown links keep their words) and makes bare host names and
 * e-mail addresses plain (`neutraliseLinkable`, security review 2026-12-07): on WhatsApp they become tappable links,
 * and only server-built links to our own pages may be sent (prompt-injection safety).
 */
/**
 * A written web address goes out of its sentence whole, with the one word that introduced it ("listed on www.x.com for you" →
 * "listed for you"): removing the address alone left a dangling fragment ("All products", the real cause of the cut-off
 * conversation 12). A sentence with fewer than three words left is dropped.
 */
const INTRO_WORD = /^(?:on|at|from|via|visit|see|check|open|to|in|par|pe|se|पर|में|से)$/iu;
function withoutAddresses(line: string): string {
  return line
    .split(/(?<=[.!?।])\s+/u)
    .flatMap((sentence) => {
      if (!/:\/\/|www\./iu.test(sentence.normalize('NFKC'))) return [sentence];
      const end = /[.!?।]+$/u.exec(sentence.trimEnd())?.[0] ?? '';
      const words = sentence
        .replace(/[.!?।]+$/u, '')
        .split(/\s+/u)
        .filter((w) => w !== '');
      const kept: string[] = [];
      for (const w of words) {
        if (/:\/\/|www\./iu.test(w.normalize('NFKC'))) {
          if (INTRO_WORD.test(kept.at(-1) ?? '')) kept.pop();
          continue;
        }
        kept.push(w);
      }
      return kept.length >= 3 ? [`${kept.join(' ')}${end || '.'}`] : [];
    })
    .join(' ');
}

const WRITTEN_ADDRESS = /https?:|www\.|\b[a-z0-9-]{2,}\.(?:com|in|org|net|co|app|me|ly)\b/iu;

export function stripWrittenUrls(text: string): string {
  // Markdown marks go first: a backtick or `**` must not join a host back together after the check.
  const marked = toWhatsAppMarks(text.slice(0, NEUTRALISE_MAX))
    .replace(/\[([^\]\n]{1,200})\]\([^)\s]{0,500}\)/gu, '$1')
    .split('\n')
    .map(withoutAddresses)
    .join('\n');
  return neutraliseLinkable(marked)
    .replace(/[ \t]{2,}/gu, ' ')
    .replace(/\s+([.,!?।])/gu, '$1')
    .trim();
}

/**
 * The assistant never hides that it is automated: when the customer asks, the honest line comes first. A message that is only
 * that question gets the fixed answer; a message with an order problem, a product or any other request gets the line first and
 * then the normal answer or hand-off, never one instead of the other (review 2026-12-16).
 */
export async function answerQuestion(deps: AnswerDeps, input: AnswerInput): Promise<AnswerResult> {
  const r = await answerCore(deps, input);
  const last = input.turns.at(-1)?.text ?? '';
  const phone = (await deps.runtime.settings()).supportPhone;
  if (!asksIfBot(last) || identityOnly(last) || r.model === 'identity')
    return { ...r, reply: oncePhone(r.reply, phone) };
  const line = identityReply(identityStyle(last, r.style), phone);
  const rest = withoutIdentityTalk(r.reply);
  return { ...r, reply: oncePhone(rest === '' ? line : `${line}\n\n${rest}`, phone) };
}

/**
 * The support number appears at most once in a reply (live 2026-12-16: the identity line and a hand-off paragraph both gave it):
 * a later sentence that repeats it goes, the first stays.
 */
export function oncePhone(text: string, phone: string): string {
  const digits = phone.replace(/\D/gu, '');
  if (digits === '') return text;
  const loose = digits.split('').join('[\\s-]?');
  if ((text.match(new RegExp(loose, 'gu'))?.length ?? 0) < 2) return text;
  const has = new RegExp(loose, 'u');
  const bare = new RegExp(loose, 'gu');
  let seen = false;
  const out = text
    .split('\n')
    .map((line) =>
      line
        .split(/(?<=[.!?।])\s+/u)
        .filter((sentence) => {
          if (!has.test(sentence)) return true;
          // Repeating the number is harmless; losing information is not: only a sentence that is nothing but contact advice goes,
          // and only when an earlier sentence that stays already gives the number.
          const drop = seen && isContactOnly(sentence.replace(bare, ' '));
          seen = true;
          return !drop;
        })
        .join(' '),
    )
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
  return out === '' ? text : out;
}

/** Contact-advice verbs in the three languages. */
const CONTACT_WORD =
  /\b(?:call|contact|reach|message|whatsapp|text|ring|dial|phone)\b|कॉल|संपर्क|मैसेज|संदेश|व्हाट्सएप|WhatsApp/iu;
/** Anything that carries information: safety, fit, order, money, time, a number. A sentence with one of these is never cut. */
const INFORMATION =
  /\d|[₹%]|\b(?:stop|drive|driving|brakes?|safe\w*|danger\w*|fits?|fitting|mechanic|orders?|cancel\w*|refund\w*|pay\w*|price|cost\w*|rs|inr|before|immediately|urgent\w*|deliver\w*|ship\w*|warrant\w*|replace\w*|return\w*|today|tomorrow|hours?|days?|minutes?|if|when|because|so|ask|check|confirm\w*|safety|gaadi|roko|rokiye|mat|paisa|kimat|din|ghante|turant|jaldi|aaj|kal|chalao)\b|रुक|रोक|ब्रेक|सुरक्ष|मैकेनिक|ऑर्डर|कैंसल|रिफंड|भुगतान|दाम|कीमत|डिलीवरी|घंटे|दिन|तुरंत|आज|कल|गाड़ी|अगर|तो\b/iu;

/** The sentence, with the number taken out, is only a short invitation to contact MechDost (nothing else in it). */
function isContactOnly(rest: string): boolean {
  const words = rest.split(/\s+/u).filter((w) => /[\p{L}\p{M}]/u.test(w));
  return words.length <= 9 && CONTACT_WORD.test(rest) && !INFORMATION.test(rest);
}

/** The stored roadside answer is found with its own question, so an admin's edit to it is what goes out. */
const ROADSIDE_QUESTION = 'i am stuck on the road';

/** "Here is what I found": one product or several, or suggestions to check when the customer named a vehicle. */
function foundText(style: ReplyStyle, count: number, forVehicle: boolean): string {
  if (forVehicle) return fitCheckText(style);
  return fixedText(style, count === 1 ? 'srv_found_product' : 'srv_found_products');
}

/** Earlier customer messages that must read as shopping or small talk too ("exide battery" may answer "which product?"). */
const SHOPPING_TURNS = 3;

/**
 * The last message read as a shopping question (`shopping.ts`), and the conversation with it: no complaint or refusal
 * anywhere in it, and nothing unexplained in the last few messages. A follow-up ("aur sasti wali?") takes what it is about
 * from the message before it.
 */
function shoppingRead(
  turns: readonly AnswerTurn[],
  vehicles: readonly VehicleIndexItem[],
  known: NonNullable<Parameters<typeof readShopping>[2]>,
): ShoppingRead {
  const texts = turns.filter((m) => m.role === 'user').map((m) => m.text);
  const last = readShopping(texts.at(-1) ?? '', vehicles, known);
  const before = texts.slice(0, -1);
  const recent = before.slice(-SHOPPING_TURNS).map((t) => readShopping(t, vehicles, known));
  if (!last.explained || !recent.every((r) => r.explained) || !salesAllowed('', before))
    return { ...last, clear: false };
  if (last.product) return last;
  const about = recent.findLast((r) => r.product);
  // "Exide battery", then "under 2000": the later message narrows the earlier one.
  return about
    ? {
        ...about,
        vehicle: about.vehicle || last.vehicle,
        codes: [...about.codes, ...last.codes],
        budget: last.budget ?? about.budget,
      }
    : last;
}

/** `AnswerResult.model` when the provider failed and the reply is the catalogue's own search results. */
const PRODUCTS_ONLY = 'products';

async function answerCore(deps: AnswerDeps, input: AnswerInput): Promise<AnswerResult> {
  const { model, runtime } = deps;
  const last = input.turns.at(-1)?.text ?? '';
  // The language of the customer's own words in this thread, read before any spelling fix (review 2026-12-15).
  const style =
    input.style ??
    detectThreadStyle(
      last,
      input.turns
        .slice(0, -1)
        .filter((m) => m.role === 'user')
        .map((m) => m.text),
      input.locale,
    );
  const whatsapp = input.channel === 'whatsapp';
  const path = (href: string) => (input.locale === 'hi' ? `/hi${href}` : href);
  const base = {
    model: model.model,
    style,
    tools: [] as AssistantTool[],
    cards: [] as AssistantCard[],
    links: [] as AnswerResult['links'],
    faqLink: null,
  };
  const withPages = (text: string) => {
    const r = resolvePageLinks(whatsapp ? stripWrittenUrls(text) : text, {
      locale: input.locale,
      roles: input.navRoles,
      labelOf: pageTitle(style),
      openRequested: wantsToOpenPage(last),
    });
    return {
      text: r.text,
      links: r.links.map((l) => ({ ...l, action: l.open ? openLabel(style, l.label) : null })),
    };
  };
  const handoff = (kind: 'handoff' | 'capped', key: FixedKey): AnswerResult => ({
    ...base,
    id: null,
    kind,
    handoff: true,
    fixedKey: key,
    reply: fixedText(style, key),
  });
  const counter = async (rule: RateRule, key: string): Promise<boolean> => {
    try {
      return (await deps.limiter.hit({ ...rule, failClosed: true }, key)).allowed && rule.limit > 0;
    } catch (err) {
      if (err instanceof RateLimitUnavailable) return false;
      throw err;
    }
  };

  // The assistant never hides that it is automated (review 2026-12-16, B1): one fixed answer, first, free, in the customer's
  // language, with the way to reach a person. Nothing after this may replace it.
  if (asksIfBot(last) && identityOnly(last)) {
    const id = uuidv7();
    runtime.questions.push({
      id,
      kind: 'answer',
      style,
      faqId: null,
      questionMasked: maskForLog(last),
      answerMasked: null,
      tools: [],
      liveData: false,
      costMicroPaise: 0,
      model: null,
      channel: input.channel,
    });
    return {
      ...base,
      id,
      model: 'identity',
      kind: 'answer',
      handoff: false,
      fixedKey: null,
      reply: identityReply(identityStyle(last, style), (await runtime.settings()).supportPhone),
    };
  }

  // 0. A plain delivery question (founder 2026-12-15): the fixed answer, free, before the FAQ. 1 day in selected Raipur PIN
  // codes said in words (the PIN list is never printed); a PIN the customer gives is answered from the list and the site's
  // own promise. A question about a named product goes to the model with the product's own delivery time.
  const userTurnsSoFar = input.turns.slice(0, -1).filter((m) => m.role === 'user');
  const lastPin = pincodeIn(last);
  const answersPinAsk =
    lastPin !== null &&
    last.replace(lastPin, '').trim().length <= 24 &&
    userTurnsSoFar.slice(-2).some((m) => asksDelivery(m.text));
  // Trouble in any of the customer's last three messages (a late or lost order) is a support matter, not a delivery-time question.
  const recentTrouble = [last, ...userTurnsSoFar.slice(-2).map((m) => m.text)].some((t) => hasTrouble(t));
  if ((asksDelivery(last) || answersPinAsk) && !looksLikeProductQuery(last) && !recentTrouble) {
    const known = input.userId ? await runtime.userFacts(input.userId) : null;
    const pin = answersPinAsk
      ? lastPin
      : input.pin !== undefined
        ? input.pin
        : resolvePin([...userTurnsSoFar.map((m) => m.text), last], input.pincode, known?.pincode);
    const oneDay = (await runtime.settings()).oneDayPincodes;
    const facts =
      pin !== null && deps.data.deliveryFacts ? await deps.data.deliveryFacts(pin).catch(() => null) : null;
    const d = deliveryReply(style, pin, facts, oneDay);
    const id = uuidv7();
    runtime.questions.push({
      id,
      kind: 'answer',
      style,
      faqId: null,
      questionMasked: maskForLog(last),
      answerMasked: null,
      tools: [],
      liveData: true,
      costMicroPaise: 0,
      model: null,
      channel: input.channel,
    });
    return {
      ...base,
      id,
      model: 'delivery',
      kind: 'answer',
      handoff: false,
      fixedKey: null,
      reply: d.text,
      delivery: d.kind,
    };
  }

  // 1. Free answer from the FAQ (in memory; never for live-data questions).
  const snap = await runtime.faqs();
  const storedAnswer = (question: string): AnswerResult | null => {
    const hit = matchFaq(question, snap.faqs);
    const faq = hit ? snap.faqs.find((f) => f.id === hit.id) : undefined;
    if (!faq) return null;
    const inStyle = (t: { en: string; hi: string; hinglish: string }) =>
      style === 'hinglish' && t.hinglish ? t.hinglish : style === 'hi' && t.hi ? t.hi : t.en;
    const page = withPages(inStyle(faq.answer).replace('{phone}', EMAIL_SUPPORT_PHONE));
    const id = uuidv7();
    runtime.questions.push({
      id,
      kind: 'faq',
      style,
      faqId: faq.id,
      questionMasked: maskForLog(last),
      answerMasked: null,
      tools: [],
      liveData: false,
      costMicroPaise: 0,
      model: null,
      channel: input.channel,
    });
    return {
      ...base,
      id,
      model: 'faq',
      kind: 'faq',
      // A stored answer that names WhatsApp support is information, not a hand-off on WhatsApp itself.
      handoff: !whatsapp && mentionsSupport(page.text),
      fixedKey: null,
      reply: page.text,
      faqLink: faq.link ? { href: path(faq.link.href), label: inStyle(faq.link.label) } : null,
      links: page.links,
    };
  };
  const stored = input.noStored ? null : storedAnswer(last);
  if (stored) return stored;

  // 2. Caps, cheapest first; each answers with the hand-off.
  input.onStep?.('caps_start');
  const settings = await runtime.settings();
  input.onStep?.('settings');
  const userTurns = input.turns.filter((m) => m.role === 'user').length;
  if (userTurns > settings.maxTurns) return handoff('handoff', 'srv_max_turns');
  const capped = (cap: string) => {
    log('info', 'assistant_capped', { requestId: input.requestId, cap, channel: input.channel });
    return handoff('capped', 'srv_capped');
  };
  if (!(await runtime.spend.allows(paiseToMicro(settings.dailyCostCapPaise)))) return capped('cost');
  input.onStep?.('spend');
  if (!(await counter({ name: 'assistant_day', limit: settings.dailyMessages, windowSeconds: DAY }, 'site')))
    return capped('site_messages');
  if (
    input.dailyKey &&
    !(await counter(
      { name: 'assistant_user_day', limit: settings.userDailyMessages, windowSeconds: DAY },
      input.dailyKey,
    ))
  )
    return capped('user_messages');
  input.onStep?.('counters');
  const release = runtime.slots.tryAcquire();
  if (!release) return capped('busy');

  // A part nobody matched (set below, read by the catch when the provider is unavailable).
  let miss: Miss | null = null;
  // The customer's PIN answer for a delivery question asked with a product, put into whatever reply goes out (set in the try).
  let addDelivery: (text: string) => string = (text) => text;
  // Whether the conversation is a shopping question and nothing else; asked only when the provider fails (set in the try).
  let shopping: () => ShoppingRead | null = () => null;
  const logUnavailable = (err: AssistantUnavailableError) => {
    log('warn', 'assistant_unavailable', {
      requestId: input.requestId,
      channel: input.channel,
      reason: err.reason,
      upstreamStatus: err.upstreamStatus,
    });
  };
  try {
    // 3. The model. Context block after the cached system prompt (never in it, never logged).
    const facts = input.userId ? await runtime.userFacts(input.userId) : null;
    input.onStep?.('facts');
    // The customer's PIN, worked out once for this answer: the caller's value, else the newest one written, else the saved one.
    const knownPin =
      input.pin !== undefined
        ? input.pin
        : resolvePin([...userTurnsSoFar.map((m) => m.text), last], facts?.pincode, input.pincode);
    // A delivery question asked with a product, PIN known: the PIN's real answer goes into the reply on EVERY path (found, near
    // match, miss, second miss, provider unavailable), not only the one where the model answered the product.
    const oneDayList = (await runtime.settings()).oneDayPincodes;
    const deliveryAdd =
      knownPin !== null && asksDelivery(last) && looksLikeProductQuery(last)
        ? await deliveryAnswer(deps, style, knownPin, oneDayList)
        : null;
    // A reply that is that answer already (a PIN not served) stays as it is: adding it again left "Sorry. Sorry, we do not…".
    addDelivery = (text) =>
      deliveryAdd && !text.includes(deliveryAdd)
        ? withDeliveryAnswer(text, deliveryAdd, knownPin ?? '')
        : text;
    const context = buildUserContext({
      style,
      facts,
      roles: input.partnerRoles,
      selectedCity: null,
      pincode: input.pincode,
      channel: input.channel,
      ...(input.sales ? { sales: input.sales } : {}),
      registered: input.userId !== null,
      firstMessage: userTurns === 1,
    });
    const userTexts = input.turns.filter((m) => m.role === 'user').map((m) => m.text);
    const vehicleItems = await (deps.data.vehicleIndex?.() ?? Promise.resolve([])).catch(() => []);
    shopping = () =>
      shoppingRead(input.turns, vehicleItems, {
        confirmed: confirmed ? personalIdTokens(last) : [],
        titles: (pre?.cards ?? []).map((c) => c.title),
      });
    // The thread's facts and part guess are worked out once per message, from a bounded number of recent texts.
    let threadMemo: ThreadFacts | null = null;
    const getThread = (): ThreadFacts => (threadMemo ??= threadFacts(userTexts, vehicleItems));
    // Whether the customer's PIN is served, read at most once and only when it matters (a database read).
    let notServedMemo: Promise<boolean> | null = null;
    const ctx: ToolContext = {
      userId: input.userId,
      locale: input.locale,
      // A product's delivery time on the card is the one for that same PIN.
      pincode: knownPin,
      // The vehicle type the customer's words or the thread name: products for other vehicles are never shown or given to the model.
      vehicleType: getThread().vehicleType ?? null,
      twoWheelerClass: getThread().twoWheelerClass ?? null,
      pinNotServed: knownPin === null ? undefined : () => (notServedMemo ??= pinNotServed(deps, knownPin)),
      path,
    };
    // A product question on WhatsApp gets its catalogue search now, so the model answers in one round instead of two
    // (founder 2026-12-07: ~7 s). Bounded: a slow or failed search just leaves the model to search itself.
    // The query is the message's product words, not the whole sentence (founder 2026-12-08: "just tell me how i can
    // get hp lubricants" matched nothing, because the catalogue search needs every word).
    // A part number or SKU in the message goes to the search as written (it is matched exactly first).
    // The website chat gets the same search and the same unmatched-part flow (live 2026-12-16: "6203 bearing hai?" was answered
    // "nahi mila" there).
    const initialQuery = productQueryOf(last, input.turns);
    // A code that looks like a personal id ("EXIDE1234A", a grouped tyre code) is a part when the catalogue knows it.
    const confirmed = (await confirmedCodes(deps.data, last, ctx).catch(() => [])).length > 0;
    const productQuery = confirmed ? personalIdTokens(last).join(' ') : initialQuery;
    const pre = productQuery
      ? await withDeadline(2_500, 'assistant_presearch', () =>
          runTool(deps.data, 'search_products', { query: productQuery }, ctx),
        ).catch(() => null)
      : null;
    input.onStep?.('presearch');
    // A part nobody matched (WhatsApp): looser searches and a checked website link in code, one narrowing question from the
    // model, never a flat denial. A second miss on the same part skips the model: the website and the way to a person.
    let guessMemo: { value: PartGuess | null } | null = null;
    const threadGuess = (): PartGuess | null =>
      (guessMemo ??= {
        value:
          userTexts
            .slice(-8)
            .map((t) => guessPartKind(t.slice(0, 200)))
            .findLast((g) => g !== null) ?? null,
      }).value;
    if (productQuery !== null && !(pre && pre.cards.length > 0)) {
      const guess = threadGuess();
      const hint = categoryHintOf(productQuery);
      const second = isSecondMiss(input.turns);
      const [near, link] = await Promise.all([
        second
          ? Promise.resolve<ProductHit[]>([])
          : withDeadline(2_500, 'assistant_near', () =>
              nearMatches(
                deps.data,
                ctx,
                productQuery,
                guess,
                hint,
                getThread().vehicleType ?? null,
                getThread().twoWheelerClass ?? null,
              ),
            ).catch((): ProductHit[] => []),
        websiteLink(deps.data, ctx, { query: productQuery, guess, categoryHint: hint }).catch(
          (): WebsiteLink => ({
            path: '/shop',
            kind: 'shop',
          }),
        ),
      ]);
      const v = facts?.vehicles[0];
      miss = {
        guess,
        hint,
        second,
        near,
        link,
        saved: v ? `${v.make} ${v.model}`.slice(0, 40) : null,
        facts: getThread(),
      };
    }
    if (miss?.second) {
      const id = uuidv7();
      runtime.questions.push({
        id,
        kind: 'answer',
        style,
        faqId: null,
        questionMasked: maskForLog(last, [...namesIn(last), facts?.firstName]),
        answerMasked: null,
        tools: [],
        liveData: true,
        costMicroPaise: 0,
        model: null,
        channel: input.channel,
      });
      return {
        ...base,
        id,
        model: 'unmatched',
        kind: 'answer',
        handoff: false,
        fixedKey: null,
        reply: addDelivery(unmatchedSecond(style)),
        unmatched: unmatchedOf(last, miss, 2),
      };
    }
    const missBlock = miss
      ? `
${unmatchedContext({
  guess: miss.guess,
  nearShown: miss.near.length > 0,
  savedVehicle: miss.saved,
  remembered: rememberedOf(miss.facts),
  missing: nextQuestion(miss.guess, miss.facts, miss.saved),
})}`
      : '';
    const preBlock =
      pre && pre.cards.length > 0
        ? `
catalogue already searched for this message (search_products result; call search_products only for a different query). The app shows these products to the person as a list or a link card: answer in at most two short sentences and do not list the products yourself: ${pre.content}`
        : '';
    // An oil grade, tyre size or battery size the search answered: show the products, then one question (never "not found").
    const specLine =
      pre && pre.cards.length > 0
        ? specSearchContext(
            threadGuess(),
            getThread(),
            facts?.vehicles[0] ? `${facts.vehicles[0].make} ${facts.vehicles[0].model}`.slice(0, 40) : null,
          )
        : null;
    // A delivery question asked with a product: the app adds that PIN's real answer after the reply (below), so the model keeps
    // to the product and does not write about delivery or the PIN (live 2026-12-16: it wrongly said it could not deliver there).
    // The app puts the honest "I am MechDost's automated assistant" line before the answer: the model answers the rest.
    const identityBlock = asksIfBot(last)
      ? "\nthe app already tells the customer you are MechDost's automated assistant, not a human, before your reply: do not repeat it, answer the rest of the message"
      : '';
    const deliveryBlock =
      knownPin !== null && asksDelivery(last) && looksLikeProductQuery(last)
        ? "\nthe app adds the delivery answer for the customer's PIN after your reply: answer only about the product and do not write about delivery, delivery days or PIN codes"
        : '';
    const recent = input.turns.slice(-MODEL_TURNS);
    const turns = recent.slice(
      Math.max(
        0,
        recent.findIndex((m) => m.role === 'user'),
      ),
    );
    const messages: Anthropic.MessageParam[] = turns.map((t, i) =>
      i === turns.length - 1
        ? {
            role: 'user',
            content: [
              {
                type: 'text',
                text:
                  context +
                  (input.lastSent ? `\n${input.lastSent}` : '') +
                  preBlock +
                  missBlock +
                  (specLine ? `\n${specLine}` : '') +
                  deliveryBlock +
                  identityBlock,
              },
              { type: 'text', text: t.text },
            ],
          }
        : { role: t.role, content: t.text },
    );
    const started = performance.now();
    input.onStep?.('model_start');
    const r = await runAssistant(model, runtime.meter, {
      system: snap.system,
      messages,
      data: deps.data,
      ctx,
      maxTokens: assistantMaxTokens(style),
    }).catch((err: unknown): EngineResult => {
      // The provider failed (an error, a timeout, a lost reply) but the catalogue already answered a question that is
      // clearly about shopping: from here on it is a reply cut off with no text, so the products go out under every rule
      // below. Anything else in the message (an order, a complaint, a breakdown, a word we do not know) and the person gets
      // the support number instead. It is not asked again: a lost reply may already be billed.
      if (!(err instanceof AssistantUnavailableError) || !pre || pre.cards.length === 0) throw err;
      if (!shopping()?.clear) throw err;
      logUnavailable(err);
      return {
        outcome: 'truncated',
        text: '',
        model: PRODUCTS_ONLY,
        tools: [],
        cards: [],
        liveData: false,
        exact: false,
        onOrder: null,
        costMicroPaise: 0,
      };
    });
    const productsOnly = r.model === PRODUCTS_ONLY;
    // Code alone chose these: only the cards that show every size, part number and brand the customer wrote.
    const asked = productsOnly ? shopping() : null;
    const preCards = pre?.cards ?? [];
    const productCards = asked ? cardsAsked(preCards, asked, pre?.exact ?? false) : preCards;
    runtime.spend.add(r.costMicroPaise);
    log('info', 'assistant_answer', {
      requestId: input.requestId,
      channel: input.channel,
      model: r.model,
      outcome: r.outcome,
      tools: r.tools,
      ms: Math.round(performance.now() - started),
    });
    const marked = HANDOFF_MARK.test(r.text);
    const answerText = r.text.replaceAll(new RegExp(HANDOFF_MARK.source, 'giu'), ' ').trim();
    // Products were found but the model's text was cut off or empty (live 2026-12-07: "truncated" became a hand-off
    // and paused the AI on the chat): the reply is the products under a sentence built from the brand, category and
    // count (2026-12-09: a bare "Matching products:" heading was "dog shit"), never a hand-off. With no model at all, or
    // for one product, it is the plain "here is what I found"; for a vehicle's name, "please check that they fit".
    const modelPage =
      r.outcome === 'answer' && answerText !== ''
        ? withPages(answerText)
        : (whatsapp || productsOnly) && productCards.length > 0 && r.outcome !== 'refused'
          ? withPages(
              productsOnly || productCards.length === 1
                ? foundText(style, productCards.length, asked?.vehicle ?? false)
                : productListBody(style, {
                    brand: namedBrands(last)[0] ?? null,
                    category: categoryOfSearch(productQuery ?? last),
                    count: productCards.length,
                  }),
            )
          : null;
    // Whatever the model wrote, the admin's 1-day PIN list is never printed (founder 2026-12-15).
    const found = r.cards.length > 0 || (pre?.cards.length ?? 0) > 0;
    // The model found something related but said it is not the part ("this number is not in the catalogue"): that is a miss
    // too (eval 2026-12-15): the related products become "these may fit", the words and the website link are the miss's.
    // A battery or bearing code that only a different product answers is close, not the answer (founder 2026-12-15).
    const exactCode = ['battery', 'bearing'].includes(threadGuess()?.kind ?? '')
      ? (threadGuess()?.code ?? null)
      : null;
    const compact = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/gu, '');
    const shownCards = r.cards.length > 0 ? r.cards : (pre?.cards ?? []);
    const nearOnly = productsOnly
      ? productCards.length === 0
      : productQuery !== null &&
        !marked &&
        found &&
        exactCode !== null &&
        !(r.exact || (pre?.exact ?? false)) &&
        !shownCards.some((c) => compact(`${c.title} ${c.subtitle ?? ''}`).includes(compact(exactCode)));
    const denies =
      productQuery !== null &&
      !marked &&
      r.outcome === 'answer' &&
      (flatDenial(answerText) || admitsMiss(answerText));
    if (miss === null && productQuery !== null && (denies || nearOnly)) {
      const guess = threadGuess();
      miss = {
        guess,
        hint: categoryHintOf(productQuery),
        second: false,
        near: [],
        link: await websiteLink(deps.data, ctx, {
          query: productQuery,
          guess,
          categoryHint: categoryHintOf(productQuery),
        }).catch((): WebsiteLink => ({ path: '/shop', kind: 'shop' })),
        saved: facts?.vehicles[0]
          ? `${facts.vehicles[0].make} ${facts.vehicles[0].model}`.slice(0, 40)
          : null,
        facts: getThread(),
      };
    }
    // "Exide battery for Activa": a brand and a category with no part number, and the catalogue has that brand's products for
    // the customer's vehicle type: those are offered as "may fit, please check", never as "couldn't find that exact one".
    const vehicleType = getThread().vehicleType ?? null;
    const categoryLevel =
      productQuery !== null &&
      partNumberCandidates(productQuery).numbers.length === 0 &&
      (threadGuess()?.code ?? null) === null;
    const typedNear: ProductHit[] =
      miss !== null &&
      categoryLevel &&
      FIT_CATEGORIES.has(categoryOfSearch(productQuery) ?? '') &&
      vehicleType !== null &&
      !marked &&
      r.outcome !== 'refused'
        ? await nearMatches(
            deps.data,
            ctx,
            productQuery,
            miss.guess,
            miss.hint,
            vehicleType,
            getThread().twoWheelerClass ?? null,
          ).catch((): ProductHit[] => [])
        : [];
    // Only what can be bought now, and only when the model's own search found nothing.
    const fitNear = found ? [] : typedNear.filter((h) => h.orderableNow);
    const fitCheck = fitNear.length > 0;
    // The products for this vehicle exist but none is orderable at this PIN because the PIN is not served: say that, never
    // "couldn't find that exact one", and show no card of another vehicle.
    const unservedByVehicle =
      !fitCheck && typedNear.length > 0 && knownPin !== null && ((await ctx.pinNotServed?.()) ?? false);
    // The model's own answer kept the products but called them unavailable / not found / a hand-off, while the real reason is
    // that the PIN is not served (live 2026-12-17): the app says the PIN's delivery answer instead, once, with no hand-off. The
    // same when the provider failed: products nobody can order at that PIN are not "what I found".
    const unservedByClaim =
      !fitCheck &&
      found &&
      productQuery !== null &&
      !marked &&
      (productsOnly || (r.outcome === 'answer' && UNAVAILABLE_CLAIM.test(answerText))) &&
      ((await ctx.pinNotServed?.()) ?? false);
    const unserved = unservedByVehicle || unservedByClaim;
    // The delivery answer of an unserved PIN is built whenever it is the reply, asked for or not.
    const unservedText =
      unserved && knownPin !== null
        ? (deliveryAdd ?? (await deliveryAnswer(deps, style, knownPin, oneDayList)))
        : null;
    // Whatever replaces the model's words, its safety caveats ("if the brakes feel soft, stop driving") stay.
    const caveats = fitCheck || unserved ? safetyCaveats(modelPage?.text ?? '', style) : '';
    const page =
      fitCheck || unserved
        ? {
            text: [caveats, fitCheck ? fitCheckText(style) : (unservedText ?? fitCheckText(style))]
              .filter((x) => x !== '')
              .join(' '),
            links: [] as AnswerResult['links'],
          }
        : modelPage;
    const missed =
      miss !== null &&
      !fitCheck &&
      !unserved &&
      (!found || denies || nearOnly) &&
      !marked &&
      r.outcome !== 'refused';
    const nearCards: AssistantCard[] = !missed
      ? []
      : (miss?.near.length ?? 0) > 0
        ? (miss?.near ?? []).map((h) => ({
            kind: 'product' as const,
            title: productCardTitle(h.brand, h.name),
            subtitle: cardSubtitle(h),
            href: ctx.path(`/shop/${h.slug}`),
          }))
        : // Without the model nobody judged how close they are: another size or part number is not offered at all.
          productsOnly
          ? []
          : (r.cards.length > 0 ? r.cards : (pre?.cards ?? [])).slice(0, 3);
    const missInput = {
      guess: miss?.guess ?? null,
      nearShown: nearCards.length > 0,
      savedVehicle: miss?.saved ?? null,
      ...(miss ? { facts: miss.facts } : {}),
    };
    // Without the model's words there is nothing to keep: the miss flow's own text, never "here is what I found".
    const guarded = missed
      ? guardUnmatchedReply(productsOnly ? '' : (page?.text ?? ''), style, missInput)
      : null;
    if (guarded) log('info', 'assistant_unmatched_guard', { requestId: input.requestId, mode: guarded.mode });
    // A delivery question asked together with a product (live 2026-12-16: "Exide battery for Activa, deliver to 560001?"): the
    // model answers the product; the one PIN's real answer is added unless the reply already speaks of that PIN.
    const answered = addDelivery(guarded ? guarded.text : page ? page.text : fixedText(style, 'srv_handoff'));
    // Products chosen without the model always come with the way to a person: the message may still be about something else.
    const reply =
      productsOnly && !missed && !unserved
        ? `${answered}\n\n${fixedText(style, 'srv_found_contact', settings.supportPhone)}`
        : answered;
    const names = [...namesIn(last), facts?.firstName];
    const id = uuidv7();
    runtime.questions.push({
      id,
      kind: 'answer',
      style,
      faqId: null,
      questionMasked: maskForLog(last, names),
      answerMasked: page ? maskForLog(page.text, names) : null,
      tools: r.tools,
      liveData: r.liveData || (pre?.liveData ?? false) || needsLiveData(last),
      costMicroPaise: r.costMicroPaise,
      model: productsOnly ? null : r.model,
      channel: input.channel,
    });
    const fitCards: AssistantCard[] = fitNear.map((h) => ({
      kind: 'product' as const,
      title: productCardTitle(h.brand, h.name),
      subtitle: cardSubtitle(h),
      href: ctx.path(`/shop/${h.slug}`),
    }));
    const allCards = unserved
      ? []
      : fitCheck
        ? fitCards
        : missed
          ? nearCards
          : r.cards.length > 0
            ? r.cards
            : productCards;
    // Sales mode: a promotion the model searched for itself shows at most three products (founder 2026-12-14); a
    // product question the customer asked directly keeps its full list.
    const cards = input.sales === 'on' && productQuery === null ? allCards.slice(0, 3) : allCards;
    // Nothing found for a product question on WhatsApp: a button to the category it names ("See all lubricants"),
    // never another brand's product (founder 2026-12-08).
    const category =
      page && productQuery !== null && cards.length === 0
        ? categoryLink(categoryOfSearch(productQuery), style, path)
        : null;
    // The customer's own PIN (or saved one) outside the 1-day list, or a product we order in: a "1 day" in the words is replaced by
    // that PIN's real answer by the last outgoing check.
    const onOrder = mergeRanges(r.onOrder, pre?.onOrder ?? null);
    const pinReplacement =
      knownPin !== null &&
      (!oneDayList.includes(knownPin) || onOrder) &&
      hasOneDayClaim(reply) &&
      deps.data.deliveryFacts
        ? deliveryReply(
            style,
            knownPin,
            await deps.data.deliveryFacts(knownPin).catch(() => null),
            oneDayList,
          ).text
        : null;
    return {
      ...(WRITTEN_ADDRESS.test(answerText) ? { wroteAddress: true as const } : {}),
      ...base,
      id,
      model: r.model,
      onOrder,
      pin: knownPin,
      pinReplacement,
      kind: page || missed ? 'answer' : 'handoff',
      // On WhatsApp a support mention inside a real answer is not a hand-off (live 2026-12-07: it paused the AI on
      // the number for 12 hours after a good product answer); only no answer or the model's explicit mark is.
      handoff:
        missed || unserved
          ? false
          : !page || marked || (!whatsapp && (productsOnly || mentionsSupport(r.text))),
      fixedKey: page || missed ? null : 'srv_handoff',
      tools: r.tools,
      // The model answered from the pre-search without calling the tool: those results are the reply's products.
      cards,
      links: [
        ...(category ? [category] : []),
        ...(page?.links ?? []),
        ...(missed && miss && !whatsapp ? webMissLinks(miss.link, style, path, input.userId === null) : []),
      ],
      reply,
      ...(missed && miss
        ? {
            unmatched: {
              ...unmatchedOf(last, miss, 1, nearCards.length > 0),
              guardMode: guarded?.mode ?? 'kept',
            },
          }
        : {}),
      ...(productQuery !== null
        ? { listBrand: namedBrands(last)[0] ?? null, listCategory: categoryOfSearch(productQuery) }
        : {}),
    };
  } catch (err) {
    if (err instanceof AssistantUnavailableError) {
      logUnavailable(err);
      const read = shopping();
      // A part nobody matched: the miss flow's own fixed words and link, not the generic hand-off (founder 2026-12-15).
      // Only for a clear shopping question (review 2026-12-22), and never another size or part number than the one written.
      if (miss && read?.clear) {
        const near = read.codes.length > 0 ? [] : miss.near;
        const cards = near.map((h) => ({
          kind: 'product' as const,
          title: productCardTitle(h.brand, h.name),
          subtitle: cardSubtitle(h),
          href: path(`/shop/${h.slug}`),
        }));
        return {
          ...base,
          id: null,
          model: 'unmatched',
          kind: 'answer',
          handoff: false,
          fixedKey: null,
          cards,
          reply: addDelivery(
            unmatchedFallback(style, {
              guess: miss.guess,
              nearShown: cards.length > 0,
              savedVehicle: miss.saved,
              facts: miss.facts,
            }),
          ),
          unmatched: { ...unmatchedOf(last, miss, 1, cards.length > 0), guardMode: 'replaced' },
        };
      }
      // Stuck on the road: the answer everyone in that position gets (the stored roadside answer), and the support number.
      const roadside = isStranded(last) && !hasTrouble(last) ? storedAnswer(ROADSIDE_QUESTION) : null;
      if (roadside)
        return {
          ...roadside,
          handoff: !whatsapp,
          reply: `${roadside.reply}\n\n${fixedText(style, 'srv_roadside_call', settings.supportPhone)}`,
        };
      const h = handoff('handoff', 'srv_handoff');
      return { ...h, unavailable: true, reply: addDelivery(h.reply) };
    }
    throw err;
  } finally {
    release();
  }
}

/** What the missed-part plan holds while the reply is made. */
interface Miss {
  guess: PartGuess | null;
  hint: PartGuess['category'] | null;
  second: boolean;
  near: ProductHit[];
  link: WebsiteLink;
  saved: string | null;
  facts: ThreadFacts;
}

/** The codes of a miss (no part number, no words of the customer): the event and the link text read these only. */
function unmatchedOf(
  last: string,
  miss: Miss,
  attempt: 1 | 2,
  nearShown = miss.near.length > 0,
): NonNullable<AnswerResult['unmatched']> {
  return {
    kind: miss.guess || partNumberCandidates(last).numbers.length > 0 ? 'number' : 'name',
    category: miss.guess?.category ?? miss.hint ?? 'none',
    attempt,
    nearShown,
    link: miss.link,
    guess: miss.guess,
    savedVehicle: miss.saved,
    facts: miss.facts,
    guardMode: 'kept',
  };
}

/** What the thread already told us (codes and catalogue names only): the model must not ask it again. */
function rememberedOf(f: ThreadFacts): string | null {
  const bits = [
    f.part ? `part ${f.part}` : '',
    f.vehicle ? `vehicle ${f.vehicle}` : '',
    f.position ? `fitted at the ${f.position}` : '',
    f.engine ? `engine ${f.engine}` : '',
    f.brand ? `brand ${f.brand}` : '',
    f.pin ? `PIN ${f.pin}` : '',
  ].filter((b) => b !== '');
  return bits.length > 0 ? bits.join('; ') : null;
}

/** A short follow-up that points back at the earlier part ("aur iska rate?", "Swift ke liye?"); "thanks" does not. */
const FOLLOW_UP_CUE =
  /\b(for|ke liye|ka|ki|ke|aur|and|rate|price|cost|kitne|kitna|bhav|daam|iska|iski|iske|isme|wala|wali|same|also)\b|के लिए|और|रेट|दाम|कीमत|इसका|इसकी|कितने|कितना|भाव/iu;

/**
 * The catalogue search of a WhatsApp message: its own product words or part number, else (a short follow-up such as
 * "Swift ke liye?" or "aur iska rate?") the earlier product question with the follow-up's words added (founder 2026-12-15:
 * "remember the conversation"). Null = not a product question.
 */
export function productQueryOf(last: string, turns: readonly AnswerTurn[]): string | null {
  const q = productQueryRaw(normaliseSpoken(last), turns);
  return q === null ? null : scrubQuery(normaliseSpoken(q));
}

/**
 * What goes into a search is the product's words only: phone numbers, Aadhaar-style runs, e-mail and UPI ids, registrations and
 * the words that introduce a number ("no.", "mob:", "call") are taken out first (review 2026-12-16, F3). The catalogue's own
 * codes that look like such ids are searched through `confirmedCodes`, not here.
 */
export function scrubQuery(q: string): string {
  return stripPersonalIds(
    q.replace(/\b(?:no|num|number|mob|mobile|ph|phone|call|whatsapp|wa|contact)\b\.?:?\s*(?=[+\d])/giu, ' '),
  )
    .replace(/\s+/gu, ' ')
    .trim();
}

function productQueryRaw(last: string, turns: readonly AnswerTurn[]): string | null {
  if (looksLikeProductQuery(last))
    return partNumberCandidates(last).numbers.length > 0
      ? last.slice(0, 120)
      : productSearchWords(last) || last.slice(0, 120);
  if (asksDelivery(last) || last.trim().split(/\s+/u).length > 12 || !FOLLOW_UP_CUE.test(last)) return null;
  const earlier = turns
    .slice(0, -1)
    .filter((m) => m.role === 'user')
    .slice(-3)
    .reverse()
    .find((m) => looksLikeProductQuery(m.text));
  if (!earlier) return null;
  const base =
    partNumberCandidates(earlier.text).numbers.length > 0
      ? earlier.text.slice(0, 80)
      : productSearchWords(earlier.text) || earlier.text.slice(0, 80);
  return `${base} ${last}`.slice(0, 120);
}

/** The shop category a message's own words point to (bearing, tyre, oil, battery), when it is one we guess for. */
function categoryHintOf(query: string): PartGuess['category'] | null {
  const slug = categoryOfSearch(normaliseSpoken(query));
  return slug === 'bearings' || slug === 'lubricants' || slug === 'tyres' || slug === 'batteries'
    ? slug
    : null;
}

/** The union of two days ranges of products we order in (null = none). */
function mergeRanges(
  a: { min: number; max: number } | null | undefined,
  b: { min: number; max: number } | null,
): { min: number; max: number } | null {
  if (!a) return b;
  if (!b) return a;
  return { min: Math.min(a.min, b.min), max: Math.max(a.max, b.max) };
}

/** Only where the vehicle type decides the fit: batteries and oils. Brakes and tyres depend on size and model, so those ask for them. */
const FIT_CATEGORIES = new Set(['batteries', 'lubricants']);

/** "Closest options for your vehicle type, please check the fit" in the customer's style. */
function fitCheckText(style: ReplyStyle): string {
  return style === 'hinglish'
    ? en.assistant.srv_fit_check_hinglish
    : (style === 'hi' ? hi : en).assistant.srv_fit_check;
}

/** The model calls the products unavailable, out of stock or not found (in English, Hinglish and Hindi). */
const UNAVAILABLE_CLAIM =
  /\b(?:none|not|no|nothing)\b[^.?!।]{0,40}\b(?:available|in\s+stock|orderable)\b|\b(?:aren|isn|wasn|weren)['’]?t\s+(?:\w+\s+)?available\b|\b(?:can['’]?t|cannot|can\s+not|unable\s+to)\s+(?:be\s+)?(?:ordered|order|bought|buy)\b|\bsold\s+out\b|\b(?:we|i)\s+(?:do\s*n['’]?t|do\s+not|don['’]?t)\s+(?:currently\s+)?(?:have|stock|carry)\b|\bout\s+of\s+stock\b|\bunavailable\b|\bnot\s+found\b|couldn['’]?t\s+find|could\s+not\s+find|available\s+nahi|nahi\s+(?:mil|hai)|stock\s+(?:mein\s+|me\s+)?nahi(?:\s+hai)?|order\s+nahi\s+(?:ho|kar)|उपलब्ध\s+नहीं|नहीं\s+मिल|स्टॉक\s+(?:में\s+)?(?:नहीं|खत्म|ख़त्म)|ऑर्डर\s+नहीं|हमारे\s+पास\s+नहीं/iu;

/** The PIN is not served by any shop or courier (so nothing is orderable there). */
async function pinNotServed(deps: AnswerDeps, pin: string): Promise<boolean> {
  const facts = deps.data.deliveryFacts ? await deps.data.deliveryFacts(pin).catch(() => null) : null;
  return facts?.promise === 'unavailable' && facts.reason !== 'unknown';
}

/** The one PIN's real delivery answer. */
async function deliveryAnswer(
  deps: AnswerDeps,
  style: ReplyStyle,
  pin: string,
  oneDay: readonly string[],
): Promise<string> {
  const facts = deps.data.deliveryFacts ? await deps.data.deliveryFacts(pin).catch(() => null) : null;
  return deliveryReply(style, pin, facts, oneDay).text;
}

const DELIVERY_TALK =
  /\b(?:deliver\w*|delivery|arriv\w*|ship\w*|dispatch\w*|courier|pahunch\w*|aayega|aayegi|aaega|milega|milegi)\b|डिलीवरी|डिलिवरी|पहुँच|पहुंच/iu;
const DAYS_TALK =
  /\b\d+(?:\s*[-–]\s*\d+)?\s*(?:days?|din|hours?|hrs?)\b|\b(?:tomorrow|kal|same[- ]day|next[- ]day|overnight)\b|दिन|कल|घंटे/iu;
const CLAUSE = /(?<=[;,])\s+|\s+(?:and|but|aur|lekin)\s+/iu;
const PRICE = /(?:₹|\brs\.?|\binr)\s?\d/iu;
/** The words that say how or when it comes, up to the end of the clause: "delivered in 2 days", "arrives in 3 days", "aayega 2 din mein". */
const DELIVERY_PHRASE =
  /\s*(?:(?:and|aur)\s+)?\b(?:(?:is|are|will\s+be|gets?|hogi|hoga|hoti)\s+)?(?:delivered|delivery|arrives?|arriving|ships?|shipped|dispatch\w*|pahunch\w*|aayega|aayegi|aaega|milega|milegi)\b[^.!?;,।]*/iu;

/** Words a cut delivery phrase leaves hanging at the end ("Rs 4321 with free" after "with free delivery in 2 days"). */
const DANGLING_TAIL =
  /(?:\s+|^)(?:with|and|but|plus|for|at|in|by|free|fast|quick|express|home|doorstep|also|aur)\s*[,;]?$/iu;
function tidyTail(text: string): string {
  let out = text.replace(/[\s.!?।]+$/u, '');
  for (let i = 0; i < 6 && DANGLING_TAIL.test(out); i += 1) out = out.replace(DANGLING_TAIL, '').trim();
  return out;
}

/** A sentence that already says we do not deliver there ("MechDost does not deliver to that PIN code yet"), in three languages. */
const NO_DELIVERY =
  /\b(?:do(?:es)?\s+not|don['’]?t|doesn['’]?t|cannot|can['’]?t)\s+(?:currently\s+)?(?:deliver|ship)|\bnot\s+(?:yet\s+)?(?:deliver|serv)\w*|deliver\w*\s+(?:abhi\s+)?nahi|(?:डिलीवरी|डिलीवर)[^।]{0,30}नहीं/iu;

/** A place: the PIN or its digits, "PIN code", "your area" / "location", and the same in Hindi and Hinglish. Without one the sentence is about orders. */
const PLACE =
  /\bpin(?:\s*code)?\b|\b\d{6}\b|\b(?:your|that|this|the)\s+(?:area|location|locality)\b|पिन|इलाके|क्षेत्र|लोकेशन|\b(?:aapke|us|is)\s+(?:area|ilake|ilaake|location)\b/iu;
/** A sentence about an order's fate (not about delivery to a place): kept as the model wrote it. */
const ORDER_TALK =
  /\b(?:if|when)\s+(?:your|the)\s+order|\bcancell?ed\s+orders?|\bnot\s+delivered\b|\bagar\s+aapka\s+order|\border\b[^.]{0,30}\bnahi\s+hua|ऑर्डर[^।]{0,40}नहीं/iu;
const LEFTOVER_LEAD = /^(?:so|and|but|also|aur|toh)\b[\s,]*/iu;

/**
 * The model's reply with the PIN's real delivery answer in it. A sentence or clause of the model that already talks about delivery
 * time (or about this PIN's delivery) is replaced by it, so the reply never says it twice and never contradicts it; the rest of the
 * model's words stay, and a clause with a price keeps its price (only the delivery phrase is cut). Nothing about delivery in the
 * reply: the answer goes after it.
 */
export function withDeliveryAnswer(text: string, answer: string, pin: string): string {
  const talks = (x: string) =>
    (!(ORDER_TALK.test(x) && !PLACE.test(x)) &&
      DELIVERY_TALK.test(x) &&
      (DAYS_TALK.test(x) || (pin !== '' && x.includes(pin)))) ||
    (NO_DELIVERY.test(x) && PLACE.test(x));
  const out: string[] = [];
  let placed = false;
  for (const sentence of text.trim().split(/(?<=[.!?।])\s+/u)) {
    if (!talks(sentence)) {
      out.push(sentence);
      continue;
    }
    const rest = sentence
      .split(CLAUSE)
      .flatMap((c) => {
        if (!talks(c)) return [c];
        // A price is never lost: only the delivery phrase goes.
        const cut = PRICE.test(c) ? tidyTail(c.replace(DELIVERY_PHRASE, '')) : '';
        return PRICE.test(cut) ? [cut] : [];
      })
      .join(' ')
      .replace(/[\s;,]+$/u, '')
      .replace(LEFTOVER_LEAD, '');
    if (rest.trim() !== '') {
      const capped = rest.charAt(0).toUpperCase() + rest.slice(1);
      out.push(/[.!?।]$/u.test(capped) ? capped : `${capped}.`);
    }
    if (!placed) {
      out.push(answer);
      placed = true;
    }
  }
  if (!placed) out.push(answer);
  return out.join(' ');
}

/**
 * The website chat's side of the unmatched-part flow (the WhatsApp reply carries these as text lines): a link to the shop
 * search that has results, and for a guest a sign-up link that returns to that same page. Labels from the locale files.
 */
function webMissLinks(
  link: WebsiteLink,
  style: ReplyStyle,
  path: (href: string) => string,
  guest: boolean,
): AnswerResult['links'] {
  const label = (key: 'srv_web_unmatched_link' | 'srv_web_signup_search'): string =>
    style === 'hinglish' ? en.assistant[`${key}_hinglish`] : (style === 'hi' ? hi : en).assistant[key];
  const target = path(link.path);
  const site = {
    id: 'unmatched_site',
    href: target,
    label: label('srv_web_unmatched_link'),
    start: null,
    open: true,
    action: label('srv_web_unmatched_link'),
  };
  if (!guest) return [site];
  return [
    site,
    {
      id: 'unmatched_signup',
      href: `${path('/login')}?next=${encodeURIComponent(target)}`,
      label: label('srv_web_signup_search'),
      start: null,
      open: true,
      action: label('srv_web_signup_search'),
    },
  ];
}
