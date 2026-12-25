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

/** The Mechanic Network's pages: the public entry `/mechanics` and the network itself `/ustaad/…` (locale-free). */
export function isMechanicNetworkPath(href: string): boolean {
  const path = href.split(/[?#]/u, 1)[0] ?? '';
  return ['/mechanics', '/ustaad'].some((p) => path === p || path.startsWith(`${p}/`));
}

export function canSeeDestination(href: string, role: NavRole | null): boolean {
  // Founder 2026-12-06: "We won't give Mechanic Network access to workshop owners" — never offered to a workshop
  // account (the API refuses them anyway; a workshop owner who is also an approved mechanic still opens it by link).
  if (role === 'workshop' && isMechanicNetworkPath(href)) return false;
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

/** One spelling for Devanagari variants people mix freely: nukta dropped, chandrabindu as anusvara (कहाँ = कहां). */
function fold(w: string): string {
  return w.replace(/़/gu, '').replace(/ँ/gu, 'ं');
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
    // Long conversational sentences (Q-SEARCH-5): Hinglish verb forms, helpers, pronouns and fillers.
    ...'karwani karwana karwao karwa karvana karvani karni karne karke karta karte karti karun karoon karunga kiya kia kardo krdo dena dedo dijiye chahta chahti chahte chaiye chahie hoon hu hun tha thi hua hui hue hoga hogi honge hoti hota rahe abhi bhai yaar yar sir ji bhi toh kisi koi kuch wo woh ye yeh jo uska uski uske unka iska iski aap aapka aapki aapke apka tum hum kitna kitne kitni kis kaun kon kyun kyu kese kaisi tak liye lie ek jaldi bas sirf na nahi nhi wahan yahan ab phir fir bahut bohot zyada thoda achha acha accha mai main maine mujhko hame humein dhundhna dhoondhna dhundna dhundho dhundo dikhega dikhenge dikhe dikhta dikhti dekhun dekhne dekhni dekhenge dekhte dekh jagah lena leni lene'.split(
      ' ',
    ),
    ...'करवानी करवाना करवा करनी करने करके करता करते करूँ करूं करो कर करेंगे हो हूँ हूं था थी थे गया गई गयी गए रहा रही रहे अभी भाई यार कोई किसी कुछ वो वह यह ये जो उसका उसकी आप आपका आपकी आपके कितना कितने कितनी किस कौन तक लिए वाले वाली भी तो एक बताओ बताइए बताएं दिखाइए चाहता चाहती कृपया नहीं मैं मैंने हम हमें ढूंढना ढूँढना दीजिए डालना देखें'.split(
      ' ',
    ),
  ].map((w) => fold(w.normalize('NFKC'))),
);

/** Plural = singular, a light English stem ("orders" → "order", "batteries" → "battery", "booking" → "book"). */
function stem(w: string): string {
  if (!/^[a-z]+$/u.test(w) || w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3);
  if (/(ses|xes|ches|shes)$/u.test(w)) return w.slice(0, -2);
  // Not after a or i: Hinglish words end so ("wapas", "paas", "sarvis"), English plurals rarely do.
  if (w.endsWith('s') && !/(ss|us|as|is)$/u.test(w)) return w.slice(0, -1);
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
  const all = normalizeNavText(text).split(' ').filter(Boolean).map(fold);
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
    'gasket',
    'silencer',
    'radiator',
    'indicator',
    'piston',
    'mudguard',
    'visor',
    'glove',
    'carburettor',
    'carburetor',
    'handle',
    'grip',
    'lever',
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
  ].map((w) => stem(fold(w.normalize('NFKC')))),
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
  pata: ['address'],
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
  // Hinglish and Hindi word roots (Q-SEARCH-5); verb and plural endings are taken off before the lookup
  // (`synonymsOf`: "badalna", "badalni", "badlo" → badal; "gaadiyon" → gaadi).
  badal: ['change'],
  badl: ['change'],
  hata: ['delete', 'remove'],
  hat: ['delete', 'remove'],
  mita: ['delete'],
  bhool: ['forgot'],
  bhul: ['forgot'],
  padh: ['read'],
  bech: ['sell'],
  becha: ['sell'],
  khareed: ['buy', 'purchase'],
  kharid: ['buy', 'purchase'],
  jud: ['join'],
  jod: ['join'],
  judein: ['join'],
  ban: ['become', 'create', 'new'],
  bana: ['create', 'new'],
  banay: ['create', 'new'],
  naya: ['new'],
  nayi: ['new'],
  saman: ['product', 'item'],
  samaan: ['product', 'item'],
  maal: ['product', 'item'],
  cheez: ['product', 'item'],
  cheezen: ['product', 'item'],
  chiz: ['product', 'item'],
  galat: ['wrong'],
  kharab: ['damaged', 'faulty'],
  aaya: ['received'],
  aayi: ['received'],
  aaye: ['received'],
  wapas: ['return', 'back', 'refund'],
  vapas: ['return', 'back', 'refund'],
  vapis: ['return', 'back', 'refund'],
  paisa: ['money'],
  paise: ['money'],
  tareeka: ['method', 'way'],
  tarika: ['method', 'way'],
  tarah: ['method', 'way'],
  pasand: ['favourite', 'liked'],
  khata: ['account'],
  khaata: ['account'],
  muqabla: ['compare'],
  mukabla: ['compare'],
  muqabala: ['compare'],
  tulna: ['compare'],
  baat: ['talk'],
  yaad: ['reminder'],
  kagaz: ['document'],
  kagaj: ['document'],
  kaagaz: ['document'],
  niyam: ['rules', 'terms'],
  shart: ['terms', 'conditions'],
  shartein: ['terms', 'conditions'],
  sharten: ['terms', 'conditions'],
  bill: ['invoice'],
  din: ['time', 'day'],
  gadi: ['vehicle', 'bike', 'car'],
  gaadiyan: ['vehicle'],
  avedan: ['application'],
  sale: ['offer', 'discount'],
  deal: ['offer', 'discount'],
  ticket: ['complaint'],
  alert: ['notification'],
  message: ['alert'],
  sms: ['alert', 'message'],
  photo: ['post'],
  बदल: ['change'],
  हटा: ['delete', 'remove'],
  भूल: ['forgot'],
  पढ: ['read'],
  बेच: ['sell'],
  खरीद: ['buy', 'purchase'],
  जुड: ['join'],
  बन: ['become', 'create', 'new'],
  नयी: ['new'],
  नई: ['new'],
  चीज: ['item', 'product'],
  चीजें: ['item', 'product'],
  खराब: ['damaged', 'faulty'],
  वापस: ['return', 'back', 'refund'],
  पैसे: ['money'],
  पैसा: ['money'],
  तरीका: ['method'],
  पसंद: ['favourite', 'liked'],
  याद: ['reminder'],
  कागज: ['document'],
  नियम: ['rules', 'terms'],
  शर्त: ['terms', 'conditions'],
  बिल: ['invoice'],
  दिन: ['time', 'day'],
  सेव: ['save', 'saved'],
  बुक: ['book'],
  बुकिंग: ['book', 'booking'],
  मोबाइल: ['phone'],
  नंबर: ['phone'],
  ईमेल: ['email'],
  गाड़ी: ['vehicle', 'bike', 'car'],
  गाडी: ['vehicle', 'bike', 'car'],
  स्टेटस: ['status'],
  पोस्ट: ['post'],
  नीति: ['policy'],
};
const SYN_WEIGHT = 0.9;
const SYN = new Map<string, readonly string[]>(
  Object.entries(SYNONYMS).map(([k, v]) => [stem(fold(k.normalize('NFKC'))), v.map((w) => stem(w))]),
);

/** Hinglish and Hindi word endings taken off to find a synonym root: verb forms, plurals, the oblique case. */
const LATIN_ENDINGS = [
  'iyon',
  'iyan',
  'enge',
  'unga',
  'ungi',
  'yon',
  'ein',
  'ega',
  'egi',
  'oge',
  'na',
  'ni',
  'ne',
  'no',
  'ta',
  'ti',
  'te',
  'on',
  'un',
  'o',
  'e',
  'i',
  'a',
];
const DEVA_ENDINGS = ['ाएं', 'ाओ', 'िए', 'िये', 'ना', 'नी', 'ने', 'ें', 'ीं', 'ो', 'ी', 'े', 'ा'];

function synonymsOf(w: string): readonly string[] {
  const direct = SYN.get(w);
  if (direct) return direct;
  const latin = /^[a-z]+$/u.test(w);
  for (const end of latin ? LATIN_ENDINGS : DEVA_ENDINGS) {
    if (!w.endsWith(end)) continue;
    const root = w.slice(0, -end.length);
    if (Array.from(root).length < (latin ? 3 : 2)) continue;
    const hit = SYN.get(root);
    if (hit) return hit;
  }
  return [];
}

/**
 * The sound of a word as consonants (Q-SEARCH-5): transliteration variants and Devanagari loanwords share it
 * ("sarvis" = "servise" = "service" = "सर्विस" → srvs; "garej" = "garage" = "गैराज"; "रिफंड" = "refund";
 * "ऑर्डर" = "order"). Vowels are dropped (an opening vowel is kept as one mark), English spelling rules are applied to
 * Latin words only (c before e/i = s, g before e/i = j), h after a consonant is silent, double letters are one.
 */
const DEVA_SOUNDS: Readonly<Record<string, string>> = {
  क: 'k',
  ख: 'k',
  ग: 'g',
  घ: 'g',
  ङ: 'n',
  च: 'C',
  छ: 'C',
  ज: 'j',
  झ: 'j',
  ञ: 'n',
  ट: 't',
  ठ: 't',
  ड: 'd',
  ढ: 'd',
  ण: 'n',
  त: 't',
  थ: 't',
  द: 'd',
  ध: 'd',
  न: 'n',
  प: 'p',
  फ: 'f',
  ब: 'b',
  भ: 'b',
  म: 'm',
  य: 'y',
  र: 'r',
  ल: 'l',
  व: 'v',
  श: 's',
  ष: 's',
  स: 's',
  ह: 'h',
  'ं': 'n', // anusvara
};
const DEVA_VOWEL = /[ऄ-औॲ]/u;
const skeletonCache = new Map<string, string>();
function skeleton(w: string): string {
  let hit = skeletonCache.get(w);
  if (hit === undefined) {
    hit = makeSkeleton(w);
    if (skeletonCache.size > 5000) skeletonCache.clear();
    skeletonCache.set(w, hit);
  }
  return hit;
}
function makeSkeleton(w: string): string {
  let s: string;
  if (/^[a-z]+$/u.test(w)) {
    s = w
      .replace(/ph/gu, 'f')
      .replace(/ck/gu, 'k')
      .replace(/q/gu, 'k')
      .replace(/x/gu, 'ks')
      .replace(/w/gu, 'v')
      .replace(/z/gu, 'j')
      .replace(/ch/gu, 'C')
      .replace(/c(?=[eiy])/gu, 's')
      .replace(/c/gu, 'k')
      .replace(/g(?=[eiy])/gu, 'j');
  } else if (/^[ऀ-ॿ]+$/u.test(w)) {
    s = '';
    for (const ch of w) s += DEVA_VOWEL.test(ch) ? 'a' : (DEVA_SOUNDS[ch] ?? '');
  } else return '';
  return s
    .replace(/^[aeiou]/u, 'V')
    .replace(/([^aeiouyV])h/gu, '$1')
    .replace(/[aeiouy]/gu, '')
    .replace(/(.)\1+/gu, '$1');
}
/**
 * Same sound: 3+ consonants, or 2 when one word is Devanagari and the other a Latin word of 4+ letters ("पता" =
 * "pata", "बुक" = "book"; not "kit" = "कोट").
 */
function soundsAlike(q: string, p: string): boolean {
  const a = skeleton(q);
  if (a.length < 2 || a !== skeleton(p)) return false;
  const consonants = a.replace('V', '').length;
  if (consonants >= 3) return true;
  const qLatin = /^[a-z]+$/u.test(q);
  if (consonants < 2 || qLatin === /^[a-z]+$/u.test(p)) return false;
  return (qLatin ? q : p).length >= 4;
}
const SOUND_SCORE = 0.85;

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
  for (const alt of synonymsOf(t.w))
    best = Math.max(best, baseWordScore({ w: alt, partial: false }, p) * SYN_WEIGHT);
  return best;
}

function baseWordScore(t: Token, p: string): number {
  const q = t.w;
  if (q === p) return 1;
  if (CATALOGUE.has(q)) return 0;
  const sound = soundsAlike(q, p) ? SOUND_SCORE : 0;
  return Math.max(sound, spellingScore(t, p));
}

function spellingScore(t: Token, p: string): number {
  const q = t.w;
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
/** Typed characters read and meaningful words scored at most (a long sentence keeps its last words). */
const MAX_CHARS = 160;
const MAX_WORDS = 14;
/** Queries of up to this many words that hold an unknown word never rank a page above the products. */
const SHORT_WITH_UNKNOWN = 3;
/** Squeezes 80…102 into 80…84 (under `NAV_STRONG`), keeping the order of the scores. */
function belowStrong(s: number): number {
  return s <= 80 ? s : 80 + ((Math.min(s, 102) - 80) * 4) / 22;
}
/** "my" in English, Hinglish and Hindi (a stop word, but in a sentence it points at the person's own pages). */
const POSSESSIVE: ReadonlySet<string> = new Set(
  [
    'my',
    'mine',
    'mera',
    'meri',
    'mere',
    'apna',
    'apni',
    'apne',
    'maine',
    'मेरा',
    'मेरी',
    'मेरे',
    'अपना',
    'अपनी',
    'अपने',
  ].map(fold),
);
/** From this many known words a query is read as a sentence (`share`, `scatter`). */
const LONG_FROM = 3;

/**
 * How a query is read before scoring (Q-SEARCH-5). Typed words no destination on offer knows ("kisi", "highway",
 * "festival") are filler and only lower the confidence a little (`conf`), so a long sentence is carried by its key
 * words. With every word known (most short queries) this is the scoring as before.
 */
interface QueryShape {
  q: readonly Token[];
  /** Typed words some destination knows (at least 1). */
  k: number;
  /** 1 when every word is known, a little less per unknown word. */
  conf: number;
  /** Every word must be explained by one phrase (a product search unless one phrase explains it all). */
  strict: boolean;
}
/** How much an unknown word weighs against a known one in the confidence. */
const UNKNOWN_WEIGHT = 0.25;
/** A word this good is a real hit (exact, prefix, synonym, same sound), not only a typo. */
const SURE = 0.85;

/**
 * Score one phrase for the query words: the share of known typed words the phrase explains (weighted 0.7) and the
 * share of the phrase the typed words cover (0.3), scaled to 100 and by the confidence. With 2+ known words at least
 * half of them must be explained; with filler words around, at least one word must be a sure hit (a lone typo match in
 * a sentence is noise).
 */
function phraseScore(s: QueryShape, phrase: readonly string[]): number {
  if (phrase.length === 0) return 0;
  let sum = 0;
  let explained = 0;
  let sure = false;
  const used = new Set<number>();
  for (const w of s.q) {
    let best = 0;
    let at = -1;
    for (const [j, p] of phrase.entries()) {
      const v = wordScore(w, p);
      if (v > best) {
        best = v;
        at = j;
      }
    }
    if (best > 0) {
      explained += 1;
      used.add(at);
      if (best >= SURE) sure = true;
    }
    sum += best;
  }
  if (explained === 0) return 0;
  if (s.strict && explained < s.q.length) return 0;
  if (s.k >= 2 && explained / s.k < 0.5) return 0;
  if (s.k < s.q.length && !sure) return 0;
  return (share(sum, s.k) * 0.7 + (used.size / phrase.length) * 0.3) * 100 * s.conf;
}

/**
 * The share of the known words explained. From 3 known words on it bends upwards (square root): in a sentence two
 * key words out of three point at a page as clearly as one word out of one. Short queries keep the straight share.
 */
function share(sum: number, k: number): number {
  const v = sum / k;
  return k >= LONG_FROM ? Math.sqrt(v) : v;
}

/**
 * For a sentence (3+ words) explained word by word across several phrases: 1 point off when no single phrase holds
 * two of its words ("bike service … garage": Find workshops has the phrase "bike service", My Garage only the single
 * words), so the destination whose own phrase says it comes first.
 */
function scatter(q: readonly Token[], phrases: readonly (readonly string[])[]): number {
  if (q.length < LONG_FROM) return 0;
  for (const words of phrases) {
    let n = 0;
    for (const t of q) if (words.some((p) => wordScore(t, p) > 0)) n += 1;
    if (n >= 2) return 0;
  }
  return 1;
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
  /** `false` in the admin's own search: no products there, so "brand" or "battery" is a word like any other. */
  shop = true,
): NavMatch[] {
  const flat = normalizeNavText(query).slice(0, MAX_CHARS);
  if (Array.from(flat.replace(/ /g, '')).length < QUERY_MIN) return [];
  const q = navTokens(flat).slice(0, MAX_WORDS);
  if (q.length === 0) return [];
  const roadside = shop && matchesRoadsideIntent(query);
  const isProductWord = (w: string) => shop && CATALOGUE.has(w);
  // Only product words ("exide battery", "20w40 oil"): a product search, no page (unless it means a breakdown).
  if (shop && !roadside && q.every((t) => isProductWord(t.w) || /\d/u.test(t.w))) return [];

  // Pass 1: how well each destination's words (title and every phrase) explain each typed word.
  const rows = candidates.map((c) => {
    const titleWords = phraseWords(c.title);
    const { phrases, vocab } = prepared(c.keywords);
    const best = q.map((t) => {
      let b = 0;
      for (const p of titleWords) b = Math.max(b, wordScore(t, p));
      for (const p of vocab) {
        if (b === 1) break;
        b = Math.max(b, wordScore(t, p));
      }
      return b;
    });
    return { c, titleWords, phrases, best };
  });
  const known = q.map((_, i) => rows.some((r) => (r.best[i] ?? 0) > 0));
  const k = known.filter(Boolean).length;
  if (k === 0 && !roadside) return [];
  // A product word ("bike battery", "car tyre") makes it a product search unless one phrase explains every word
  // ("battery dead", "flat tyre"), or the sentence has two or more known words that are not product words ("galat
  // part mila complaint"): then the product word is one more word.
  const intentWords = q.filter((t, i) => known[i] === true && !isProductWord(t.w)).length;
  const strict = q.some((t) => isProductWord(t.w)) && intentWords < 2;
  const shape: QueryShape = {
    q,
    k: Math.max(1, k),
    conf: k / (k + UNKNOWN_WEIGHT * (q.length - k)),
    strict,
  };

  const mine = flat.split(' ').some((w) => POSSESSIVE.has(fold(w)));
  const out: NavMatch[] = [];
  for (const { c, titleWords, phrases, best } of rows) {
    let score = phraseScore(shape, titleWords);
    if (score > 0) score += 2; // the title beats a phrase of the same strength
    for (const words of phrases) score = Math.max(score, phraseScore(shape, words));
    // Words explained by different phrases of the same destination still point at it ("ustaad community"):
    // capped below a single phrase that explains everything. Not for product searches.
    if (!strict) {
      const explained = best.filter((b) => b > 0).length;
      const sure = best.some((b) => b >= SURE);
      const sum = best.reduce((a, b) => a + b, 0);
      if (explained / shape.k >= 0.5 && (k === q.length || sure))
        score = Math.max(score, share(sum, shape.k) * 80 * shape.conf - scatter(q, [titleWords, ...phrases]));
    }
    // In a sentence, "my / mera / मेरी …" leans to the person's own pages (account, by the path) and its absence away
    // from them: "bulk quote chahiye" is the quote form, "meri booking" the booking list.
    if (score > 0 && q.length >= LONG_FROM && destinationAudience(c.href) === 'signedIn')
      score += mine ? 2 : -2;
    // A short query with a word no page knows is most likely a product ("bike repair kit", "car service manual"):
    // the page may still be offered, but after the products (order among pages kept).
    if (q.length <= SHORT_WITH_UNKNOWN && k < q.length) score = belowStrong(score);
    if (roadside && c.id === 'roadside') score = Math.max(score, 99);
    if (score >= NAV_MIN) out.push({ id: c.id, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}
