/**
 * The search vocabulary (spec 02 "Smart search", design 2026-11-22). One list serves three jobs: the seed of the
 * admin-editable `search_synonyms` table (migration 0080), the fallback when the table is empty, and the demo
 * catalogue's search. Dependency-free on purpose: the suggestion island imports it (budget, spec 16).
 *
 * Kinds:
 * - `synonym`: a single word (any script) that also means other words ("tel" → "oil"); the expansions are OR-ed into
 *   the text search and the original word stays.
 * - `category`: a word or phrase that points at a category slug (`expandsTo[0]`); a boost, or the filter when the query
 *   has no other words. Matched on the words and their synonym expansions, longest phrase first.
 * - `vehicle`: a word or phrase for a vehicle; `expandsTo[0]` is `2W`/`3W`/`4W`, or a plain word when the catalogue has
 *   no such type (the word is then only a text hint).
 * - `segment`: a word or phrase for a vehicle segment (design 2026-11-25: "truck", "tractor", "JCB", "inverter");
 *   `expandsTo[0]` is a segment code. The word leaves the text and steers the ranking, like a 2W/3W/4W word.
 */
export const SEARCH_VOCAB_KINDS = ['synonym', 'category', 'vehicle', 'segment'] as const;
export type SearchVocabKind = (typeof SEARCH_VOCAB_KINDS)[number];
export const SEARCH_VOCAB_LOCALES = ['en', 'hi', 'hinglish'] as const;
export type SearchVocabLocale = (typeof SEARCH_VOCAB_LOCALES)[number];

export interface SearchVocabEntry {
  term: string;
  locale: SearchVocabLocale;
  kind: SearchVocabKind;
  expandsTo: readonly string[];
  /** `false` = switched off by an admin; omitted = on. */
  active?: boolean;
}

const e = (
  kind: SearchVocabKind,
  locale: SearchVocabLocale,
  expandsTo: readonly string[],
  ...terms: string[]
): SearchVocabEntry[] => terms.map((term) => ({ term, locale, kind, expandsTo }));

export const DEFAULT_SEARCH_VOCAB: readonly SearchVocabEntry[] = [
  // Hinglish and Hindi words for the things people search.
  ...e('synonym', 'hinglish', ['oil'], 'tel', 'oyl'),
  ...e('synonym', 'hi', ['oil'], 'तेल', 'ऑयल', 'आयल'),
  ...e('synonym', 'hinglish', ['battery'], 'baitri', 'battri', 'bettery'),
  ...e('synonym', 'hi', ['battery'], 'बैटरी', 'बेटरी'),
  ...e('synonym', 'hinglish', ['tyre', 'tire'], 'tyer', 'tayar', 'tier'),
  ...e('synonym', 'hi', ['tyre', 'tire'], 'टायर', 'टायर्स'),
  ...e('synonym', 'en', ['tyre'], 'tire', 'tires', 'tyres'),
  ...e('synonym', 'hinglish', ['filter'], 'filtar', 'filtr'),
  ...e('synonym', 'hi', ['filter'], 'फ़िल्टर', 'फिल्टर'),
  ...e('synonym', 'hinglish', ['coolant'], 'colant', 'coolent'),
  ...e('synonym', 'hi', ['coolant'], 'कूलेंट'),
  ...e('synonym', 'hinglish', ['grease'], 'grees', 'greez'),
  ...e('synonym', 'hi', ['grease'], 'ग्रीस'),
  ...e('synonym', 'hinglish', ['brake'], 'breek'),
  ...e('synonym', 'hi', ['brake'], 'ब्रेक'),
  ...e('synonym', 'hinglish', ['polish'], 'palish'),
  ...e('synonym', 'hi', ['polish'], 'पॉलिश'),
  ...e('synonym', 'hi', ['shampoo'], 'शैम्पू'),
  ...e('synonym', 'hinglish', ['engine'], 'ingin', 'injan'),
  ...e('synonym', 'hi', ['engine'], 'इंजन'),
  ...e('synonym', 'hinglish', ['car'], 'gaadi', 'gadi'),
  ...e('synonym', 'hinglish', ['bike'], 'baik'),
  // Part words (2026-12-17): Hindi "सेट" is a kit, "वायर" a cable, "कोन" a race; Hindi part names reach English-only names.
  ...e('synonym', 'hi', ['kit', 'किट'], 'सेट'),
  ...e('synonym', 'hi', ['cable', 'केबल'], 'वायर', 'तार'),
  ...e('synonym', 'hi', ['race', 'रेस'], 'कोन'),
  ...e('synonym', 'en', ['kit'], 'set'),
  ...e('synonym', 'en', ['cable'], 'wire', 'wires'),
  ...e('synonym', 'en', ['race'], 'cone'),
  ...e('synonym', 'hi', ['chain'], 'चेन'),
  ...e('synonym', 'hi', ['sprocket'], 'स्प्रोकेट'),
  ...e('synonym', 'hi', ['kit'], 'किट'),
  ...e('synonym', 'hi', ['pad'], 'पैड'),
  ...e('synonym', 'hi', ['shoe'], 'शू'),
  ...e('synonym', 'hi', ['plate'], 'प्लेट'),
  ...e('synonym', 'hi', ['clutch'], 'क्लच'),
  ...e('synonym', 'hi', ['cable'], 'केबल'),
  ...e('synonym', 'hi', ['accelerator'], 'एक्सीलरेटर'),
  ...e('synonym', 'hi', ['race'], 'रेस'),
  ...e('synonym', 'hi', ['wheel'], 'व्हील'),
  ...e('synonym', 'hi', ['bearing'], 'बेयरिंग', 'बियरिंग'),
  ...e('synonym', 'hi', ['steering'], 'स्टीयरिंग'),

  // Vehicle intent. 2W / 3W / 4W are the catalogue's types; trucks, buses and tractors are only a text hint.
  ...e('vehicle', 'en', ['2W'], 'bike', 'bikes', 'motorcycle', 'motorbike', 'scooter', 'scooty', 'moped'),
  ...e('vehicle', 'hi', ['2W'], 'बाइक', 'मोटरसाइकिल', 'स्कूटर', 'स्कूटी'),
  ...e('vehicle', 'hinglish', ['2W'], 'baik'),
  ...e('vehicle', 'en', ['4W'], 'car', 'cars', 'suv', 'sedan', 'hatchback'),
  ...e('vehicle', 'hi', ['4W'], 'कार', 'गाड़ी', 'गाड़ियाँ'),
  ...e('vehicle', 'hinglish', ['4W'], 'gaadi', 'gadi', 'gaari'),
  ...e(
    'vehicle',
    'en',
    ['3W'],
    'e-rickshaw',
    'erickshaw',
    'e rickshaw',
    'rickshaw',
    'auto',
    'autorickshaw',
    'tuk tuk',
  ),
  ...e('vehicle', 'hi', ['3W'], 'ई-रिक्शा', 'रिक्शा', 'ऑटो'),

  // Segment intent (design 2026-11-25, migration 0087 seeds the same words): trucks, buses, tractors and machines.
  ...e(
    'segment',
    'en',
    ['truck_bus'],
    'truck',
    'trucks',
    'lorry',
    'lorries',
    'bus',
    'buses',
    'tipper',
    'trailer',
  ),
  ...e('segment', 'hi', ['truck_bus'], 'ट्रक', 'लॉरी', 'बस', 'टिपर'),
  ...e('segment', 'hinglish', ['truck_bus'], 'trak'),
  ...e('segment', 'en', ['tractor_farm'], 'tractor', 'tractors', 'kisan', 'farm', 'agri', 'harvester'),
  ...e('segment', 'hi', ['tractor_farm'], 'ट्रैक्टर', 'किसान', 'खेती'),
  ...e('segment', 'hinglish', ['tractor_farm'], 'trektar', 'tractar'),
  ...e('segment', 'en', ['light_commercial'], 'tempo', 'pickup', 'pick up', 'mini truck', 'lcv', 'dost'),
  ...e('segment', 'hi', ['light_commercial'], 'टेम्पो', 'पिकअप'),
  ...e(
    'segment',
    'en',
    ['construction_otr'],
    'jcb',
    'earthmover',
    'earth mover',
    'excavator',
    'loader',
    'otr',
  ),
  ...e('segment', 'hi', ['construction_otr'], 'जेसीबी', 'अर्थमूवर'),
  ...e('segment', 'en', ['not_vehicle'], 'inverter', 'invertor', 'genset', 'ups'),
  ...e('segment', 'hi', ['not_vehicle'], 'इन्वर्टर', 'जेनसेट'),

  // Category intent (slugs of the top-level categories; a child category is included by the listing).
  ...e(
    'category',
    'en',
    ['lubricants'],
    'engine oil',
    'oil',
    'mobil oil',
    'gear oil',
    'brake fluid',
    'coolant',
    'grease',
    'lubricant',
    'lubricants',
    'transmission oil',
    'fork oil',
    'motor oil',
  ),
  ...e('category', 'hi', ['lubricants'], 'लुब्रिकेंट'),
  ...e('category', 'en', ['batteries'], 'battery', 'batteries', 'inverter battery'),
  ...e('category', 'hi', ['batteries'], 'बैटरियां'),
  ...e('category', 'en', ['tyres'], 'tyre', 'tyres', 'tube', 'tubeless'),
  ...e('category', 'en', ['filters'], 'filter', 'filters', 'air filter', 'oil filter', 'fuel filter'),
  ...e('category', 'en', ['bearings'], 'bearing', 'bearings'),
  ...e(
    'category',
    'en',
    ['spare-parts'],
    'spark plug',
    'brake pad',
    'brake pads',
    'clutch plate',
    'chain sprocket',
  ),
  ...e(
    'category',
    'en',
    ['accessories'],
    'polish',
    'shampoo',
    'spray',
    'wax',
    'car care',
    'cleaner',
    'helmet',
  ),
  ...e('category', 'en', ['workshop-tools'], 'spanner', 'wrench', 'tool kit'),
  ...e('category', 'en', ['ev-essentials'], 'ev charger', 'charger'),
];

/** Words that never count for a typo or part-number guess. */
export const SEARCH_STOP_WORDS: ReadonlySet<string> = new Set([
  'for',
  'the',
  'and',
  'with',
  'of',
  'in',
  'a',
  'an',
  'ka',
  'ki',
  'ke',
  'ko',
  'ke',
  'liye',
  'wala',
  'wali',
  'का',
  'की',
  'के',
  'को',
  'लिए',
  'और',
  // Asking words (2026-12-17: "स्प्लेंडर के लिए चेन सेट चाहिए" found nothing because "चाहिए" had to match).
  'चाहिए',
  'चाहिये',
  'chahiye',
  'chahie',
  'chaiye',
]);

/** Spellings of "scooter" in the typed query and in product names (English and Hindi, founder 2026-12-18). */
export const SCOOTER_FORMS: readonly string[] = ['scooter', 'scooty', 'स्कूटर', 'स्कूटी'];

/**
 * Oil kinds that are not an engine oil. In an oil query that names none of them they are ranked below engine oils
 * (`oilKindDemotion`); a query that names one ("scooter gear oil", "fork oil") is never demoted.
 */
export const NON_ENGINE_OIL_WORDS: readonly string[] = [
  'fork',
  'gear',
  'brake',
  'chain',
  'coolant',
  'grease',
  'atf',
  'transmission',
  'फोर्क',
  'फ़ोर्क',
  'गियर',
  'ब्रेक',
  'चेन',
  'कूलेंट',
  'ग्रीस',
];

/** Ranking weights, shared by the SQL (`packages/db/src/repo/search.ts`) and the demo ranker (the demo ranker in `score.ts` has no `vehicleWordInName` / `oilKindDemotion`: demo data only); documented in spec 02. */
export const SEARCH_WEIGHTS = {
  /** A query word found in the product name or brand. */
  wordInName: 1,
  /** A query word found in the description / spec / compatibility text only. */
  wordInText: 0.5,
  /** A query word that matches a name or brand only after typo tolerance. */
  wordTypo: 0.3,
  viscosity: 1.5,
  packSize: 0.8,
  batteryAh: 1,
  voltage: 0.5,
  tyreSize: 3,
  partNumber: 1,
  /**
   * A short model name found inside a code of the product name ("z4" in "XLTZ4A", decision 2026-12-06): above a word
   * found only in the fitment text plus "buyable now", so the product named by the code comes first.
   */
  modelCodeInName: 1.2,
  vehicleIntent: 1.5,
  /** A segment word ("truck", "tractor"): above a tyre-size hit's noise, below an exact size. */
  segmentIntent: 1.5,
  categoryIntent: 0.4,
  inStock: 0.2,
  /**
   * The typed vehicle word ("scooter") found as a whole word in the product NAME. Large on purpose: a name that says
   * "oil" already scores about 1 more in the text rank, and that must not lift "Motul 3000 4T" above "Motul Scooter LE"
   * (founder 2026-12-18, live queries "scooter oil", "motul scooter").
   */
  vehicleWordInName: 1.8,
  /**
   * A fork / gear / brake / chain / coolant / grease / ATF product in an oil query that does not ask for one:
   * larger than the name boost, so "Scooter Gear Oil" sits below engine oils for "scooter oil" (founder 2026-12-18).
   */
  oilKindDemotion: -2.5,
} as const;
