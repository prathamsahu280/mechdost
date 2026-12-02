/**
 * Site navigation through the header search (founder 2026-12-02: "if I search 'mechanic network' or 'ustaad network'
 * it should show those … make it smart"). The registry (`site-nav-data.ts`: pages, features and the phrases people
 * type for them) and a small matcher that understands questions and Hinglish without any per-query AI cost: stop
 * words dropped ("how do I", "where is my", "kahan hai", "मेरा"), plural = singular, any word order, partial words,
 * typos from 5 letters. Pure and dependency-free: it ships only in the search palette's lazy chunk (spec 16).
 * Titles live in the locale files (`siteSearch.dest_<id>`, hard rule 10); admins add phrases, hide, rename and add
 * destinations through `site-nav-overrides.ts` (hard rule 8).
 */
import { matchesRoadsideIntent } from './roadside-intent';
import { DESTINATIONS, type SiteDestination } from './site-nav-data';

export {
  ADMIN_SECTION_PHRASES,
  NAV_ICONS,
  type NavIcon,
  type NavRequirement,
  type SiteDestination,
} from './site-nav-data';

export const SITE_DESTINATIONS: readonly SiteDestination[] = DESTINATIONS;
/** The built-in destination codes (locale keys `siteSearch.dest_<id>`). */
export type SiteDestinationId = (typeof DESTINATIONS)[number]['id'];
const IDS: ReadonlySet<string> = new Set(DESTINATIONS.map((d) => d.id));
export const isSiteDestinationId = (id: string): id is SiteDestinationId => IDS.has(id);

// ── Who sees what ────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Who a destination is for, from its path alone (never a flag on the entry, so an admin-added link into a portal
 * cannot reach guests): `admin` staff (the section's permission is checked in the web), the three partner roles,
 * `signedIn` any signed-in person (account pages, the bell, application status), `guest` only when signed out (sign
 * in), `all` everyone. `/partners/…` (applications) is public; `/partner/…` is a portal.
 */
export type NavAudience = 'all' | 'guest' | 'signedIn' | 'admin' | 'shop' | 'workshop' | 'delivery_agent';
/** The signed-in person's role as the header knows it (`DemoRole`), or null for a guest. */
export type NavRole = 'customer' | 'shop' | 'workshop' | 'admin' | 'delivery_agent';

const AUDIENCE_PREFIXES: readonly (readonly [string, NavAudience])[] = [
  ['/admin', 'admin'],
  ['/partner/shop', 'shop'],
  ['/partner/workshop', 'workshop'],
  ['/partner/delivery', 'delivery_agent'],
  ['/account', 'signedIn'],
  ['/notifications', 'signedIn'],
  ['/partners/status', 'signedIn'],
  ['/login', 'guest'],
];

export function destinationAudience(href: string): NavAudience {
  const path = href.split(/[?#]/u, 1)[0] ?? '';
  for (const [prefix, audience] of AUDIENCE_PREFIXES)
    if (path === prefix || path.startsWith(`${prefix}/`)) return audience;
  return 'all';
}

export function canSeeDestination(href: string, role: NavRole | null): boolean {
  const audience = destinationAudience(href);
  if (audience === 'all') return true;
  if (audience === 'guest') return role === null;
  if (audience === 'signedIn') return role !== null;
  return audience === role;
}

/** The admin section a path opens (`/admin` → `overview`), or null when it is not an admin path. */
export function adminSectionOf(href: string): string | null {
  const m = /^\/admin(?:\/([a-z_]+))?(?:[/?#]|$)/u.exec(href);
  return m ? (m[1] ?? 'overview') : null;
}

/** A path inside this site: one leading slash, no scheme, no protocol-relative `//`, no backslash, no spaces. */
export function isSafeInternalHref(href: string): boolean {
  return (
    href.length > 0 &&
    href.length <= 200 &&
    /^\/(?![/\\])[A-Za-z0-9\-._~/?#=&%+]*$/u.test(href) &&
    !href.includes('\\') &&
    !href.includes('//')
  );
}

// ── Understanding the words ──────────────────────────────────────────────────────────────────────────────────────

/** Lower case, NFKC (full-width letters, one spelling of nukta letters), punctuation as spaces, one space. */
export function normalizeNavText(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Words that carry no destination on their own: question words, pronouns, fillers, the brand, Hinglish and Hindi
 * particles. Dropped from both the query and the phrases ("where is my order" and "order kahan hai" → "order").
 */
const STOP = new Set(
  [
    'a',
    'an',
    'the',
    'i',
    'me',
    'my',
    'mine',
    'we',
    'our',
    'you',
    'your',
    'is',
    'are',
    'am',
    'was',
    'be',
    'do',
    'does',
    'did',
    'can',
    'could',
    'will',
    'would',
    'should',
    'how',
    'what',
    'where',
    'when',
    'which',
    'who',
    'why',
    'to',
    'of',
    'on',
    'in',
    'at',
    'for',
    'with',
    'from',
    'and',
    'or',
    'it',
    'this',
    'that',
    'want',
    'need',
    'please',
    'pls',
    'plz',
    'page',
    'show',
    'go',
    'find',
    'see',
    'get',
    'mechdost',
    'kaise',
    'kaisa',
    'kahan',
    'kaha',
    'kab',
    'kya',
    'hai',
    'hain',
    'ho',
    'ka',
    'ki',
    'ke',
    'ko',
    'se',
    'par',
    'pe',
    'mein',
    'me',
    'mera',
    'meri',
    'mere',
    'mujhe',
    'apna',
    'apni',
    'apne',
    'karna',
    'krna',
    'karo',
    'chahiye',
    'gaya',
    'gayi',
    'gya',
    'dikhao',
    'dikha',
    'dikhana',
    'dekhna',
    'dekho',
    'dekhu',
    'kare',
    'karu',
    'karen',
    'karein',
    'kar',
    'aur',
    'ya',
    'use',
    'wala',
    'wali',
    'wale',
    'hona',
    'raha',
    'rahi',
    'sab',
    'sabhi',
    'dikhaiye',
    'batao',
    'कैसे',
    'दिखाओ',
    'देखना',
    'और',
    'वाला',
    'सब',
    'कहाँ',
    'कहां',
    'कब',
    'क्या',
    'है',
    'हैं',
    'का',
    'की',
    'के',
    'को',
    'से',
    'पर',
    'में',
    'मेरा',
    'मेरी',
    'मेरे',
    'मुझे',
    'अपना',
    'अपनी',
    'करना',
    'करें',
    'चाहिए',
  ].map((w) => w.normalize('NFKC')),
);

/** Plural = singular, a light English stem ("orders" → "order", "batteries" → "battery", "booking" → "book"). */
function stem(w: string): string {
  if (!/^[a-z]+$/u.test(w) || w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3);
  if (/(ses|xes|ches|shes)$/u.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
  return w;
}

/** The meaningful words of a text, stemmed; when everything is a stop word the words themselves are kept. */
export function navWords(text: string): string[] {
  return navTokens(text).map((t) => t.w);
}

interface Token {
  w: string;
  /** May match the start of a longer word: only the last typed word, and only as typed (not a stemmed plural). */
  partial: boolean;
}
function navTokens(text: string): Token[] {
  const all = normalizeNavText(text).split(' ').filter(Boolean);
  const content = all.filter((w) => !STOP.has(w));
  const words = content.length > 0 ? content : all;
  const seen = new Set<string>();
  const out: Token[] = [];
  for (const [i, raw] of words.entries()) {
    const w = stem(raw);
    if (seen.has(w)) continue;
    seen.add(w);
    out.push({ w, partial: i === words.length - 1 && w === raw });
  }
  return out;
}

/**
 * Catalogue words (products, parts, categories, in English, Hinglish and Hindi): a search made only of these is a
 * product search and offers no page, and these words never fuzzy-match a page word ("brake" is not "broke", "battery"
 * alone is not "battery dead"). Stemmed like the query.
 */
const CATALOGUE = new Set(
  [
    'battery',
    'tyre',
    'tire',
    'tube',
    'oil',
    'engine',
    'brake',
    'break',
    'pad',
    'shoe',
    'filter',
    'chain',
    'sprocket',
    'helmet',
    'clutch',
    'cable',
    'coolant',
    'bulb',
    'horn',
    'light',
    'headlight',
    'mirror',
    'spark',
    'plug',
    'part',
    'spare',
    'bearing',
    'wiper',
    'grease',
    'lubricant',
    'mobil',
    'gear',
    'polish',
    'shampoo',
    'wax',
    'seat',
    'cover',
    'accessory',
    'accessories',
    'exide',
    'amaron',
    'castrol',
    'servo',
    'mrf',
    'ceat',
    'apollo',
    'bosch',
    'tel',
    'baitri',
    'tyer',
    'बैटरी',
    'टायर',
    'तेल',
    'ऑयल',
    'ब्रेक',
    'हेलमेट',
  ].map((w) => stem(w.normalize('NFKC'))),
);

/** Optimal string alignment distance, stopping once it exceeds `max` (strings here are a few letters). */
function distance(a: string, b: string, max: number): number {
  const x = Array.from(a);
  const y = Array.from(b);
  if (Math.abs(x.length - y.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      let v = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1])
        v = Math.min(v, (prev2[j - 2] ?? 0) + 1);
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[y.length] ?? max + 1;
}

/**
 * How well one typed word fits one word of a phrase: exact 1, typed as the start of it 0.9 (from 2 letters), the
 * phrase word as the start of a longer typed word 0.8, one typo 0.75 (whole words of 5+ letters; two typos from 8).
 * Short product words never fuzzy-match ("bulb" is not "bulk", "sas" is not "sos").
 */
/**
 * Everyday words people use for the words in the phrase table (stemmed both sides): "parcel" → order, "remove" →
 * delete, "scooter" → bike. A synonym counts a little less than the word itself.
 */
const SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  parcel: ['order'],
  package: ['order'],
  shipment: ['order'],
  delivery: ['order'],
  cash: ['cod'],
  remove: ['delete'],
  erase: ['delete'],
  update: ['change'],
  edit: ['change'],
  modify: ['change'],
  buy: ['purchase'],
  product: ['item'],
  item: ['product'],
  support: ['help'],
  assistance: ['help'],
  milega: ['aayega'],
  scooter: ['bike'],
  scooty: ['bike'],
  motorcycle: ['bike'],
  vehicle: ['bike', 'car'],
  gaadi: ['vehicle', 'bike', 'car'],
  nearest: ['near'],
  nearby: ['near'],
  rider: ['delivery'],
  courier: ['delivery'],
  mobile: ['phone'],
  number: ['phone'],
  cheap: ['sasta'],
  promo: ['coupon'],
  community: ['forum', 'network'],
  group: ['community', 'network'],
  balance: ['coin', 'point'],
  money: ['refund', 'paisa'],
  dukan: ['dukaan', 'shop'],
  dukaan: ['shop'],
  naukri: ['job'],
  kaam: ['job', 'work'],
  band: ['off', 'stop'],
  bandh: ['off', 'stop'],
  naam: ['name'],
  डाउनलोड: ['download'],
  बनाना: ['create', 'new'],
  बनाएं: ['create', 'new'],
  बदलना: ['change'],
  नया: ['new'],
  अकाउंट: ['account'],
  डेटा: ['data'],
  सामान: ['item', 'product'],
  गलत: ['wrong'],
  आया: ['received'],
  थोक: ['bulk', 'wholesale'],
  कोट: ['quote'],
  उपयोग: ['use'],
};
const SYN_WEIGHT = 0.9;

const wordCache = new Map<string, number>();
function wordScore(t: Token, p: string): number {
  const key = `${t.partial ? '1' : '0'}${t.w}\u0000${p}`;
  const hit = wordCache.get(key);
  if (hit !== undefined) return hit;
  if (wordCache.size > 50_000) wordCache.clear();
  const v = scoreWord(t, p);
  wordCache.set(key, v);
  return v;
}

function scoreWord(t: Token, p: string): number {
  const direct = baseWordScore(t, p);
  if (direct === 1) return 1;
  let best = direct;
  for (const alt of SYNONYMS[t.w] ?? [])
    best = Math.max(best, baseWordScore({ w: alt, partial: false }, p) * SYN_WEIGHT);
  return best;
}

function baseWordScore(t: Token, p: string): number {
  const q = t.w;
  if (q === p) return 1;
  if (CATALOGUE.has(q)) return 0;
  const qLen = Array.from(q).length;
  const pLen = Array.from(p).length;
  if (t.partial && qLen >= 2 && p.startsWith(q)) return qLen >= 3 || pLen <= 4 ? 0.9 : 0.6;
  if (pLen >= 4 && q.startsWith(p)) return 0.8;
  if (qLen === 4 && pLen >= 5 && p.startsWith(q.slice(0, 1))) return distance(q, p, 1) <= 1 ? 0.7 : 0;
  if (qLen < 5 || pLen < 4) return 0;
  const max = qLen >= 8 ? 2 : 1;
  return distance(q, p, max) <= max ? 0.75 : 0;
}

export interface NavCandidate {
  id: string;
  href: string;
  /** In the page's language. */
  title: string;
  keywords: readonly string[];
}

export interface NavMatch {
  id: string;
  score: number;
}

/** Page rows shown for a query at most (Baymard: keep suggestion lists short). */
export const NAV_MATCH_MAX = 4;
/** A destination scoring this much is shown above the products ("top result"). */
export const NAV_STRONG = 85;
/** Below this a destination is not offered at all. */
export const NAV_MIN = 55;
const QUERY_MIN = 2;

/**
 * Score one phrase for the query words: the share of typed words the phrase explains (weighted 0.7) and the share of
 * the phrase the typed words cover (0.3), scaled to 100. With 2+ typed words at least half of them must be explained
 * (a product word never counts: "exide battery" is a product search).
 */
function phraseScore(q: readonly Token[], phrase: readonly string[], strict = false): number {
  if (phrase.length === 0) return 0;
  let sum = 0;
  let explained = 0;
  const used = new Set<number>();
  for (const w of q) {
    let best = 0;
    let at = -1;
    for (const [j, p] of phrase.entries()) {
      const s = wordScore(w, p);
      if (s > best) {
        best = s;
        at = j;
      }
    }
    if (best > 0) {
      explained += 1;
      used.add(at);
    }
    sum += best;
  }
  if (explained === 0) return 0;
  if (strict && explained < q.length) return 0;
  if (q.length >= 2 && explained / q.length < 0.5) return 0;
  return ((sum / q.length) * 0.7 + (used.size / phrase.length) * 0.3) * 100;
}

const phraseCache = new Map<string, string[]>();
function phraseWords(text: string): string[] {
  let w = phraseCache.get(text);
  if (!w) {
    w = navWords(text);
    if (phraseCache.size > 4000) phraseCache.clear();
    phraseCache.set(text, w);
  }
  return w;
}

/** Each phrase list split into words once, plus its distinct words (the palette keeps the same arrays while open). */
const preparedCache = new WeakMap<readonly string[], { phrases: string[][]; vocab: string[] }>();
function prepared(keywords: readonly string[]): { phrases: string[][]; vocab: string[] } {
  let p = preparedCache.get(keywords);
  if (!p) {
    const phrases = keywords.map(phraseWords);
    p = { phrases, vocab: [...new Set(phrases.flat())] };
    preparedCache.set(keywords, p);
  }
  return p;
}

/**
 * The destinations a query points at, best first, at most `NAV_MATCH_MAX`, none under `NAV_MIN`. Each destination
 * scores its best phrase (the title counts as a phrase with a small bonus); a breakdown search ("puncture", "flat
 * tyre", "battery dead") puts Roadside help first (spec 22).
 */
export function matchDestinations(
  query: string,
  candidates: readonly NavCandidate[],
  limit = NAV_MATCH_MAX,
): NavMatch[] {
  const flat = normalizeNavText(query).slice(0, 80);
  if (Array.from(flat.replace(/ /g, '')).length < QUERY_MIN) return [];
  const q = navTokens(flat).slice(0, 8);
  if (q.length === 0) return [];
  const roadsideWords = matchesRoadsideIntent(query);
  // Only product words ("exide battery", "20w40 oil"): a product search, no page (unless it means a breakdown).
  if (!roadsideWords && q.every((t) => CATALOGUE.has(t.w) || /\d/u.test(t.w))) return [];
  const roadside = roadsideWords;
  const withCatalogue = q.some((t) => CATALOGUE.has(t.w));
  const out: NavMatch[] = [];
  for (const c of candidates) {
    const titleWords = phraseWords(c.title);
    let score = phraseScore(q, titleWords, withCatalogue);
    if (score > 0) score += 2; // the title beats a phrase of the same strength
    const { phrases, vocab } = prepared(c.keywords);
    for (const words of phrases) score = Math.max(score, phraseScore(q, words, withCatalogue));
    // A product word in the query ("bike battery", "car tyre") is a product search unless one phrase explains every
    // word ("battery dead", "flat tyre"): no adding up across phrases then.
    if (withCatalogue) {
      if (roadside && c.id === 'roadside') score = Math.max(score, 99);
      if (score >= NAV_MIN) out.push({ id: c.id, score });
      continue;
    }
    // Words explained by different phrases of the same destination still point at it ("ustaad community"):
    // capped below a single phrase that explains everything.
    let sum = 0;
    let explained = 0;
    for (const t of q) {
      let best = 0;
      for (const p of titleWords) best = Math.max(best, wordScore(t, p));
      for (const p of vocab) {
        if (best === 1) break;
        best = Math.max(best, wordScore(t, p));
      }
      if (best > 0) explained += 1;
      sum += best;
    }
    if (explained / q.length >= 0.5) score = Math.max(score, (sum / q.length) * 80);
    if (roadside && c.id === 'roadside') score = Math.max(score, 99);
    if (score >= NAV_MIN) out.push({ id: c.id, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
