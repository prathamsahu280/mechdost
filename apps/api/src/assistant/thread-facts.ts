import type { VehicleIndexItem } from '@mechdost/shared/vehicle-index';
import { customerPinOf } from './customer-pin';
import { normaliseSpoken, type PartGuess } from './part-kind';
import { partNumberCandidates } from './part-numbers';
import { productWordsIn } from './presearch';
import { categoryOfSearch, namedBrands } from './search-words';

/**
 * What the customer has already told us in this conversation, kept in code (founder 2026-12-15 "make it smart": never ask
 * for something already given): the vehicle (recognised from the catalogue's own vehicle data, not a typed list), where the
 * part is fitted, petrol / diesel / bike, the brand, the PIN and the part itself. Every fixed question is chosen from what
 * is still missing; when nothing useful is missing nothing is asked.
 */
export interface ThreadFacts {
  /** "Hero Splendor": make and model of the catalogue row the customer named. */
  vehicle: string | null;
  position: 'wheel' | 'engine' | 'gearbox' | 'alternator' | 'steering' | null;
  engine: 'petrol' | 'diesel' | 'cng' | 'bike' | null;
  brand: string | null;
  /** The type of the catalogue model named (2W, 3W, 4W), else "2W" when the customer said bike or scooter; null = unknown. */
  vehicleType?: '2W' | '3W' | '4W' | null;
  /** Of a two-wheeler: a motorcycle or a scooter (the catalogue body, or the words); null = unknown. */
  twoWheelerClass?: 'motorcycle' | 'scooter' | null;
  pin: string | null;
  /** A part code or a catalogue product word the customer named ("6309", "brake"). */
  part: string | null;
}

/** Chat and part words that are never a vehicle, whatever a catalogue row is called (this is not a list of vehicles). */
const NOT_VEHICLE = new Set([
  'for',
  'the',
  'and',
  'with',
  'my',
  'our',
  'your',
  'you',
  'have',
  'need',
  'want',
  'please',
  'does',
  'this',
  'that',
  'what',
  'which',
  'how',
  'price',
  'rate',
  'cost',
  'ke',
  'ki',
  'ka',
  'liye',
  'hai',
  'hain',
  'kya',
  'bhai',
  'aur',
  'mera',
  'meri',
  'mere',
  'chahiye',
  'batao',
  'bataiye',
  'wala',
  'wali',
  'car',
  'bike',
  'front',
  'rear',
  'back',
  'wheel',
  'gaadi',
  'gadi',
  'scooter',
  'battery',
  'bearing',
  'tyre',
  'tire',
  'oil',
  'brake',
  'pad',
  'clutch',
  'belt',
  'part',
  'parts',
  'number',
  'code',
  'size',
  'petrol',
  'diesel',
  'engine',
  'again',
  'please',
  'help',
  'about',
  'from',
  'को',
  'के',
  'का',
  'की',
  'में',
  'है',
  'और',
  'लिए',
  'मेरी',
  'मेरा',
  'चाहिए',
]);

const tokens = (text: string): string[] =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w !== '');

/** At most this many of the latest customer messages are read, and this many characters of each (a sender cannot stall the worker). */
const MAX_TEXTS = 8;
const MAX_CHARS = 200;
const MAX_TOKENS = 40;

const phraseOf = (text: string): string => tokens(text).join(' ');

/**
 * One lookup per vehicle index (built once, cached on the array the data layer caches): every spelling of a model (name, Hindi
 * name, aliases, with and without its make) to its label "Hero Splendor". Exact matches only; the first model of a spelling wins
 * (the index is already ordered popular first).
 */
const LOOKUPS = new WeakMap<readonly VehicleIndexItem[], Map<string, string>>();
const TYPES = new WeakMap<readonly VehicleIndexItem[], Map<string, '2W' | '3W' | '4W'>>();
/** The type (2W, 3W, 4W) of a label "Hero Splendor" from the same index. */
export function vehicleTypeOf(items: readonly VehicleIndexItem[], label: string): '2W' | '3W' | '4W' | null {
  let map = TYPES.get(items);
  if (!map) {
    map = new Map();
    for (const item of items) {
      const key = `${item.make} ${item.name}`;
      if (!map.has(key)) map.set(key, item.type);
    }
    TYPES.set(items, map);
  }
  return map.get(label) ?? null;
}
function lookupOf(items: readonly VehicleIndexItem[]): Map<string, string> {
  let map = LOOKUPS.get(items);
  if (map) return map;
  map = new Map();
  for (const item of items) {
    const label = `${item.make} ${item.name}`;
    const makes = [item.make, item.makeHi ?? '', ...item.makeAliases];
    for (const model of [item.name, item.nameHi ?? '', ...item.aliases]) {
      const m = phraseOf(model);
      if (m === '') continue;
      for (const phrase of [m, ...makes.map((k) => phraseOf(`${k} ${model}`))])
        if (!map.has(phrase)) map.set(phrase, label);
    }
  }
  LOOKUPS.set(items, map);
  return map;
}

const MAKES = new WeakMap<readonly VehicleIndexItem[], Set<string>>();
/** The phrase is, whole, a vehicle's name: a model, an alias, a make or a make with its model. */
export function isVehicleName(items: readonly VehicleIndexItem[], phrase: string): boolean {
  const q = phraseOf(phrase);
  // Two letters ("to", "go", "lm") are a word more often than a model.
  if (q.length < 3) return false;
  let makes = MAKES.get(items);
  if (!makes) {
    makes = new Set(items.flatMap((i) => [i.make, i.makeHi ?? '', ...i.makeAliases].map(phraseOf)));
    makes.delete('');
    MAKES.set(items, makes);
  }
  return lookupOf(items).has(q) || makes.has(q);
}

/** The catalogue model the text names ("Hero Splendor"), or null. Exact model or alias matches only. */
export function findVehicle(items: readonly VehicleIndexItem[], text: string): string | null {
  const lookup = lookupOf(items);
  const words = tokens(text.slice(0, MAX_CHARS)).slice(0, MAX_TOKENS);
  for (let size = 3; size >= 1; size -= 1) {
    for (let i = 0; i + size <= words.length; i += 1) {
      const window = words.slice(i, i + size);
      if (window.every((w) => NOT_VEHICLE.has(w))) continue;
      const q = window.join(' ');
      // One short plain word ("ace", "city") is a chat word more often than a model; it needs its make beside it.
      if (size === 1 && q.length < 4 && !/\d/u.test(q) && !/[ऀ-ॿ]/u.test(q)) continue;
      if (size > 1 && NOT_VEHICLE.has(window[0] ?? '') && NOT_VEHICLE.has(window.at(-1) ?? '')) continue;
      const label = lookup.get(q);
      if (label) return label;
    }
  }
  return null;
}

const POSITIONS: readonly [NonNullable<ThreadFacts['position']>, RegExp][] = [
  ['alternator', /\balternator\b|अल्टरनेटर/iu],
  ['gearbox', /\bgear\s?box\b|\bgearbox\b|गियर/iu],
  ['steering', /\bsteering\b|स्टीयरिंग/iu],
  ['wheel', /\bwheels?\b|पहिय[ेा]|व्हील/iu],
  ['engine', /\bengine\b(?!\s+oil)|इंजन(?!\s+ऑयल)/iu],
];
const ENGINES: readonly [NonNullable<ThreadFacts['engine']>, RegExp][] = [
  ['petrol', /\bpetrol\b|पेट्रोल/iu],
  ['diesel', /\bdiesel\b|डीज़?ल/iu],
  ['cng', /\bcng\b|सीएनजी/iu],
  [
    'bike',
    /\b(?:bike|scooter|scooty|motorcycle|2w|two[- ]wheeler)\b|बाइक|स्कूटर|स्कूटी|\b[24]t\b|\bjaso\b|\bracer\b|\bmotul\b[^\n]*\b(?:3000|3100|5100|7100)\b|\b(?:3000|3100|5100|7100)\b[^\n]*\bmotul\b/iu,
  ],
];

/** What a message says about the machine the part is for: a type, `other` (a machine we cannot type), or null (none named). */
type VehicleKind = '2W' | '3W' | '4W' | 'other';
const KIND_OTHER =
  /\b(?:inverter|ups|tractors?|trolley|trucks?|lorry|lorries|bus|genset|gensets|generators?|commercial|tempo|jcb|harvester|pump|boat|tipper)\b|ट्रैक्टर|ट्रक|ट्रॉली|जनरेटर|इन्वर्टर|इन्वेर्टर|कमर्शियल|लॉरी|बस\b/iu;
const KIND_TYPED: readonly [RegExp, '2W' | '3W' | '4W'][] = [
  [
    /\b(?:bikes?|scooters?|scooty|motorcycles?|motorbikes?|moped|2w|two[- ]?wheelers?)\b|बाइक|स्कूटर|स्कूटी|मोटरसाइकिल|दोपहिया/iu,
    '2W',
  ],
  [/\b(?:3w|three[- ]?wheelers?|auto[- ]?rickshaws?|rickshaws?|e[- ]?rickshaws?)\b|रिक्शा|तिपहिया/iu, '3W'],
  [/\b(?:cars?|suv|sedan|hatchback|jeep|4w|four[- ]?wheelers?|muv)\b|कार\b|जीप|एसयूवी|चारपहिया/iu, '4W'],
];
/** Words after "for" / "my" / before "ke liye" that are not a vehicle: chat, part, place and time words. */
const NOT_A_MODEL = new Set([
  'a',
  'an',
  'the',
  'new',
  'old',
  'used',
  'good',
  'best',
  'cheap',
  'more',
  'less',
  'some',
  'any',
  'all',
  'one',
  'both',
  'me',
  'us',
  'you',
  'it',
  'this',
  'that',
  'these',
  'those',
  'order',
  'orders',
  'booking',
  'request',
  'number',
  'pin',
  'pincode',
  'delivery',
  'address',
  'account',
  'phone',
  'mobile',
  'name',
  'front',
  'rear',
  'back',
  'left',
  'right',
  'tomorrow',
  'today',
  'now',
  'details',
  'info',
  'quote',
  'bulk',
  'shop',
  'home',
  'work',
  'daily',
  'city',
  'highway',
  'winter',
  'summer',
  'prices',
  'example',
  'long',
  'short',
  'small',
  'big',
  'free',
  'size',
  'sizes',
  'brand',
  'brands',
  'model',
  'year',
  'speed',
  'life',
  'money',
  'budget',
  'use',
  'garage',
  'workshop',
  'mechanic',
  'family',
  'friend',
  'wife',
  'husband',
  'father',
  'mother',
  'brother',
  'sister',
  'son',
  'daughter',
  'self',
  'myself',
  'sale',
  'offer',
  'ghar',
  'dukan',
  'kaam',
  'aaj',
  'kal',
  'abhi',
  'naya',
  'nayi',
  'purana',
  'purani',
  'sab',
  'koi',
  'kuch',
  'dost',
  'bhai',
  'papa',
  'bhaiya',
  'पुराना',
  'पुरानी',
  'नया',
  'नई',
  'घर',
  'दुकान',
  'काम',
  'आज',
  'कल',
  'सब',
  'कुछ',
  'दोस्त',
  'भाई',
  'पापा',
  'business',
  'installation',
  'warranty',
  'doubt',
  'query',
  'question',
  'problem',
  'issue',
  'company',
  'office',
  'purpose',
  'personal',
  'reference',
  'repair',
  'service',
  'fitting',
  'dukaan',
  'vyapar',
  'vyavsay',
  'गाड़ी',
  'गाडी',
  'गाड़ियों',
  'वाहन',
  'व्यापार',
  'दुकान',
  'status',
  'track',
  'tracking',
  'update',
  'help',
  'cancel',
  'return',
  'refund',
  'invoice',
  'bill',
  'payment',
  'complaint',
  'support',
  'agent',
  'team',
  'details',
  'profile',
  'history',
  'list',
  'page',
  'link',
]);
const ARTICLES = new Set(['a', 'an', 'the', 'new', 'old', 'used', 'purani', 'nayi', 'naya']);
const LEADS = new Set([
  'for',
  'my',
  'mera',
  'meri',
  'mere',
  'apna',
  'apni',
  'apne',
  'मेरा',
  'मेरी',
  'मेरे',
  'अपनी',
  'अपना',
]);
const LIYE = new Set(['liye', 'lie', 'लिए', 'लिये']);
const GENITIVE = new Set(['ke', 'ki', 'ka', 'के', 'की', 'का']);

/** A word that could be the make or model of a vehicle we do not know ("Fortuner"): not a chat, part, brand, size or place word. */
function unknownModelWord(word: string): boolean {
  return (
    word.length >= 3 &&
    !/\d/u.test(word) &&
    !NOT_VEHICLE.has(word) &&
    !NOT_A_MODEL.has(word) &&
    productWordsIn(normaliseSpoken(word)).length === 0 &&
    categoryOfSearch(word) === null &&
    namedBrands(word).length === 0
  );
}

/** "my Fortuner", "for Fortuner", "Fortuner ke liye": a vehicle-like word that is not in the catalogue's vehicle data. */
function namesUnknownVehicle(text: string): boolean {
  const words = tokens(text.slice(0, MAX_CHARS)).slice(0, MAX_TOKENS);
  // Words that carry no model: articles, chat, part and place words ("for my business Fortuner": the model is the word AFTER them).
  const skippable = (w: string) => ARTICLES.has(w) || NOT_A_MODEL.has(w) || NOT_VEHICLE.has(w);
  return words.some((w, i) => {
    if (LEADS.has(w)) {
      let j = i + 1;
      while (j < words.length && j <= i + 5 && skippable(words[j] ?? '')) j += 1;
      const next = words[j] ?? '';
      return next !== '' && unknownModelWord(next);
    }
    if (GENITIVE.has(w) && LIYE.has(words[i + 1] ?? '')) return unknownModelWord(words[i - 1] ?? '');
    return false;
  });
}

/** The kind of machine one message names: the catalogue's own model, a kind word, or a vehicle-like word we do not know. */
function vehicleKindOf(text: string, items: readonly VehicleIndexItem[]): VehicleKind | null {
  // A part made for another machine ("inverter battery", "tractor") beats everything else in the message.
  if (KIND_OTHER.test(text)) return 'other';
  const label = findVehicle(items, text);
  if (label !== null) return vehicleTypeOf(items, label) ?? 'other';
  const kinds = new Set(KIND_TYPED.filter(([re]) => re.test(text)).map(([, kind]) => kind));
  if (kinds.size === 1) return [...kinds][0] ?? null;
  if (kinds.size > 1) return 'other';
  return namesUnknownVehicle(text) ? 'other' : null;
}

/**
 * The type the part is for: the LATEST message that names any vehicle or kind of machine decides. One we cannot type (a tractor,
 * a truck, a generator, an inverter, a model not in the catalogue) means no type, so nothing is filtered (a wrong filter hides the
 * right products). A follow-up that names no vehicle ("and the price?", "492001") keeps the earlier answer.
 */
export function latestVehicleType(
  texts: readonly string[],
  items: readonly VehicleIndexItem[],
): '2W' | '3W' | '4W' | null {
  for (let i = texts.length - 1; i >= 0; i -= 1) {
    const kind = vehicleKindOf((texts[i] ?? '').slice(0, MAX_CHARS), items);
    if (kind !== null) return kind === 'other' ? null : kind;
  }
  return null;
}

const BODIES = new WeakMap<readonly VehicleIndexItem[], Map<string, string>>();
const SCOOTER_WORDS = /\b(?:scooters?|scooty|scootie)\b|स्कूटर|स्कूटी/iu;
// Plain "bike" / बाइक is NOT evidence (Indians say bike for scooters too).
const MOTORCYCLE_WORDS = /\b(?:motorcycles?|motorbikes?|bullet|classic)\b|मोटरसाइकिल|बुलेट/iu;

/**
 * Motorcycle or scooter: from the LATEST message that names a machine. A catalogue model gives its body; otherwise the words
 * (scooter, scooty / bike, motorcycle, bullet, Classic). A machine that is not a two-wheeler, or only "two wheeler": unknown.
 */
export function latestTwoWheelerClass(
  texts: readonly string[],
  items: readonly VehicleIndexItem[],
): 'motorcycle' | 'scooter' | null {
  for (let i = texts.length - 1; i >= 0; i -= 1) {
    const text = (texts[i] ?? '').slice(0, MAX_CHARS);
    const kind = vehicleKindOf(text, items);
    if (kind === null) continue;
    const byWords = kind === 'other' && !KIND_OTHER.test(text) && findVehicle(items, text) === null;
    if (kind !== '2W' && !byWords) return null;
    const label = findVehicle(items, text);
    if (label !== null) {
      let map = BODIES.get(items);
      if (!map) {
        map = new Map();
        for (const it of items)
          if (!map.has(`${it.make} ${it.name}`)) map.set(`${it.make} ${it.name}`, it.body);
        BODIES.set(items, map);
      }
      const body = map.get(label);
      return body === 'scooter' ? 'scooter' : body === 'motorcycle' ? 'motorcycle' : null;
    }
    const scooter = SCOOTER_WORDS.test(text);
    const motorcycle = MOTORCYCLE_WORDS.test(text);
    return scooter === motorcycle ? null : scooter ? 'scooter' : 'motorcycle';
  }
  return null;
}

export function threadFacts(allTexts: readonly string[], items: readonly VehicleIndexItem[]): ThreadFacts {
  const userTexts = allTexts.slice(-MAX_TEXTS).map((t) => t.slice(0, MAX_CHARS));
  const all = userTexts.join('\n');
  const spoken = normaliseSpoken(all);
  let vehicle: string | null = null;
  for (const text of userTexts) vehicle = findVehicle(items, text) ?? vehicle;
  const part = partNumberCandidates(all).numbers.at(-1) ?? productWordsIn(spoken)[0] ?? null;
  return {
    vehicle,
    vehicleType: latestVehicleType(userTexts, items),
    twoWheelerClass: latestTwoWheelerClass(userTexts, items),
    position: POSITIONS.find(([, re]) => re.test(all))?.[0] ?? null,
    engine: ENGINES.find(([, re]) => re.test(all))?.[0] ?? null,
    brand: namedBrands(spoken)[0] ?? null,
    pin: customerPinOf(userTexts),
    part,
  };
}

export type QuestionKey = 'bearing' | 'oil' | 'tyre' | 'battery' | 'generic' | 'saved' | 'part';

/**
 * The one question that narrows the part most, from what is still missing; null = nothing useful is missing, ask nothing.
 * A saved vehicle (registered customers) turns the vehicle question into a yes or no.
 */
export function nextQuestion(
  guess: PartGuess | null,
  facts: ThreadFacts,
  savedVehicle: string | null,
): QuestionKey | null {
  const vehicleQuestion = (plain: QuestionKey): QuestionKey => (savedVehicle ? 'saved' : plain);
  if (guess?.kind === 'bearing') {
    if (!facts.position) return 'bearing';
    return facts.vehicle ? null : vehicleQuestion('generic');
  }
  if (guess?.kind === 'oil_grade') return facts.engine || facts.vehicle ? null : 'oil';
  if (guess?.kind === 'tyre_size') return facts.vehicle ? null : vehicleQuestion('tyre');
  if (guess?.kind === 'battery') return facts.vehicle ? null : vehicleQuestion('battery');
  if (!facts.vehicle) return vehicleQuestion('generic');
  return facts.part || facts.position ? null : 'part';
}
