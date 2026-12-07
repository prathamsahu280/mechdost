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
  // brands in the catalogue
  'exide',
  'amaron',
  'tata green',
  'servo',
  'castrol',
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
];

const WORD = new RegExp(
  `(^|[^\\p{L}\\p{N}])(${PRODUCT_WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('|')})(?=$|[^\\p{L}\\p{N}])`,
  'iu',
);

export function looksLikeProductQuery(text: string): boolean {
  return WORD.test(text.slice(0, 300));
}
