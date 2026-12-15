import { guessPartKind, normaliseSpoken } from './part-kind';
import { partNumberCandidates } from './part-numbers';

/**
 * Product questions get their catalogue search before the model runs (founder 2026-12-07: WhatsApp product answers took
 * ~7 s because the model first asked for a search, then answered — two model rounds). With the results already in the
 * request context the model answers in one round. Only a word match: a miss just means the model searches itself.
 */
const PRODUCT_WORDS = [
  // kinds of product
  'battery',
  'batteries',
  'tyre',
  'tyres',
  'tire',
  'tires',
  'tube',
  'tubes',
  'oil',
  'oils',
  'lubricant',
  'lubricants',
  'grease',
  'coolant',
  'inverter',
  'ups',
  'filter',
  'brake',
  'spark',
  'plug',
  'chain',
  'bulb',
  'wiper',
  'polish',
  // parts (founder 2026-12-15, spec 18 "Part numbers": Hinglish spellings people type)
  'bearing',
  'bearings',
  'baring',
  'bering',
  'pad',
  'pads',
  'paad',
  'clutch',
  'cluch',
  'klach',
  'clach',
  'belt',
  'belts',
  'cable',
  'gasket',
  'shocker',
  'absorber',
  'horn',
  // brands in the catalogue
  'exide',
  'amaron',
  'tata green',
  'servo',
  'castrol',
  'mobil',
  'hp',
  'bpcl',
  'mak',
  'mrf',
  'ceat',
  'apollo',
  'jk',
  // Hindi
  'बैटरी',
  'टायर',
  'ट्यूब',
  'तेल',
  'ऑयल',
  'इंजन ऑयल',
  'बेयरिंग',
  'बियरिंग',
  'पैड',
  'ब्रेक पैड',
  'क्लच',
  'बेल्ट',
  'पट्टा',
  'फिल्टर',
  'फ़िल्टर',
  'केबल',
  'गैस्केट',
  'शॉकर',
  'हॉर्न',
  'चेन',
  'प्लग',
];

const SINGLE_WORDS = new Set(PRODUCT_WORDS.filter((w) => !w.includes(' ')).map((w) => w.toLowerCase()));

/** The catalogue's own product and brand words found in a message (never any other word the customer wrote). */
export function productWordsIn(text: string): string[] {
  return [
    ...new Set(
      text
        .slice(0, 300)
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => SINGLE_WORDS.has(w)),
    ),
  ].slice(0, 3);
}

const WORD = new RegExp(
  `(^|[^\\p{L}\\p{N}])(${PRODUCT_WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('|')})(?=$|[^\\p{L}\\p{N}])`,
  'iu',
);

/** A product word, or a part number or SKU written anywhere in the message ("6203", "bhai EXD-123 ka rate?"). */
export function looksLikeProductQuery(text: string): boolean {
  return (
    WORD.test(normaliseSpoken(text.slice(0, 300))) ||
    guessPartKind(text) !== null ||
    partNumberCandidates(text).numbers.length > 0
  );
}
