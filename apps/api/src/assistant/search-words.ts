/**
 * Catalogue search words from a chat message (founder 2026-12-08, WhatsApp: "just tell me how i can get hp lubricants"
 * found nothing). The website's search needs EVERY word to match (`buildSearchSql`, packages/db/src/repo/search-sql.ts),
 * which is right for a search box but kills a conversational sentence. The website search is unchanged; the assistant
 * strips the conversational words itself (English, Hinglish, Hindi), keeps brand, product type, grade, size and vehicle
 * words, and retries in at most two bounded steps (`searchSteps`). Pure functions, no I/O.
 */

/** Conversational words that never name a product: English, Hinglish (romanised Hindi) and Hindi. */
const FILLER: ReadonlySet<string> = new Set([
  // English
  'a',
  'about',
  'all',
  'also',
  'an',
  'and',
  'any',
  'are',
  'available',
  'best',
  'bro',
  'brand',
  'buy',
  'can',
  'cheap',
  'cheapest',
  'could',
  'cost',
  'do',
  'does',
  'find',
  'for',
  'from',
  'genuine',
  'get',
  'give',
  'good',
  'have',
  'hello',
  'hey',
  'hi',
  'how',
  'i',
  'in',
  'is',
  'it',
  'item',
  'items',
  'just',
  'kindly',
  'know',
  'like',
  'list',
  'looking',
  'me',
  'much',
  'my',
  'need',
  'new',
  'now',
  'of',
  'only',
  'options',
  'or',
  'original',
  'please',
  'pls',
  'plz',
  'price',
  'prices',
  'product',
  'products',
  'rate',
  'sell',
  'shop',
  'show',
  'sir',
  'some',
  'stock',
  'store',
  'tell',
  'thanks',
  'that',
  'the',
  'there',
  'this',
  'to',
  'u',
  'us',
  'want',
  'we',
  'what',
  'where',
  'which',
  'will',
  'with',
  'would',
  'you',
  'your',
  // Hinglish
  'aap',
  'aapka',
  'aapke',
  'aapki',
  'abhi',
  'apka',
  'apke',
  'aur',
  'bata',
  'batao',
  'bataiye',
  'bataye',
  'bhai',
  'bhaiya',
  'bhi',
  'chahiye',
  'chahie',
  'chaiye',
  'daam',
  'de',
  'dijiye',
  'dikhao',
  'ek',
  'hai',
  'hain',
  'hamko',
  'ho',
  'hoga',
  'hume',
  'humein',
  'ji',
  'ka',
  'kahan',
  'kaise',
  'kaisa',
  'ke',
  'ki',
  'kidhar',
  'kitna',
  'kitne',
  'kitni',
  'ko',
  'koi',
  'kuch',
  'kya',
  'liye',
  'mein',
  'mera',
  'mere',
  'meri',
  'mil',
  'milega',
  'milegi',
  'milenge',
  'muje',
  'mujhe',
  'mujhko',
  'paas',
  'pas',
  'sakta',
  'sakte',
  'sakti',
  'se',
  'wala',
  'wale',
  'wali',
  'ya',
  'yaar',
  // Hindi
  'आप',
  'आपका',
  'आपके',
  'आपकी',
  'एक',
  'और',
  'कहाँ',
  'कहां',
  'का',
  'कितना',
  'कितनी',
  'कितने',
  'की',
  'कीमत',
  'कुछ',
  'के',
  'कैसे',
  'को',
  'कोई',
  'क्या',
  'चाहिए',
  'जी',
  'दाम',
  'दिखाओ',
  'दीजिए',
  'दो',
  'पास',
  'प्राइस',
  'बता',
  'बताइए',
  'बताएँ',
  'बताएं',
  'बताओ',
  'भाई',
  'भैया',
  'भी',
  'मिल',
  'मिलेंगे',
  'मिलेगा',
  'मिलेगी',
  'मुझको',
  'मुझे',
  'में',
  'मेरा',
  'मेरी',
  'मेरे',
  'या',
  'लिए',
  'वाला',
  'वाली',
  'वाले',
  'सकता',
  'सकती',
  'सकते',
  'से',
  'हमें',
  'है',
  'हैं',
  'हो',
]);

/** Brands MechDost carries (brand slugs of the importers): single words and two-word names, both scripts. */
const BRAND_WORDS: Readonly<Record<string, string>> = {
  hp: 'hp',
  hpcl: 'hp',
  एचपी: 'hp',
  bpcl: 'bpcl-mak',
  mak: 'bpcl-mak',
  बीपीसीएल: 'bpcl-mak',
  servo: 'servo',
  सर्वो: 'servo',
  iocl: 'servo',
  exide: 'exide',
  एक्साइड: 'exide',
  amaron: 'amaron',
  अमारॉन: 'amaron',
  अमरोन: 'amaron',
  ceat: 'ceat',
  सिएट: 'ceat',
  सीएट: 'ceat',
  mrf: 'mrf',
  एमआरएफ: 'mrf',
  apollo: 'apollo',
  अपोलो: 'apollo',
};
const BRAND_PAIRS: Readonly<Record<string, string>> = {
  'hindustan petroleum': 'hp',
  'bharat petroleum': 'bpcl-mak',
  'indian oil': 'servo',
  'tata green': 'tata-green',
  'टाटा ग्रीन': 'tata-green',
};

/** Product-type words → the top-level category they belong to (category slugs of the shop). */
const CATEGORY_WORDS: Readonly<Record<string, string>> = {
  lubricant: 'lubricants',
  lubricants: 'lubricants',
  oil: 'lubricants',
  oils: 'lubricants',
  grease: 'lubricants',
  coolant: 'lubricants',
  tel: 'lubricants',
  तेल: 'lubricants',
  ऑयल: 'lubricants',
  लुब्रिकेंट: 'lubricants',
  ग्रीस: 'lubricants',
  battery: 'batteries',
  batteries: 'batteries',
  inverter: 'batteries',
  बैटरी: 'batteries',
  tyre: 'tyres',
  tyres: 'tyres',
  tire: 'tyres',
  tires: 'tyres',
  tube: 'tyres',
  tubes: 'tyres',
  टायर: 'tyres',
  ट्यूब: 'tyres',
  filter: 'filters',
  filters: 'filters',
  फ़िल्टर: 'filters',
  फिल्टर: 'filters',
  bearing: 'bearings',
  bearings: 'bearings',
};
/** Other product-type words that keep a search narrow. */
const TYPE_WORDS: ReadonlySet<string> = new Set([
  'engine',
  'gear',
  'brake',
  'spark',
  'plug',
  'chain',
  'bulb',
  'wiper',
  'polish',
  'fluid',
  'atf',
  'इंजन',
  'ब्रेक',
]);
/** Grades and sizes: 20w-40, 10w30, 1l, 900ml, 35ah, 12v, 90/90-12, 175/65. */
const GRADE_OR_SIZE =
  /^(?:\d{1,2}w-?\d{2}|\d+(?:\.\d+)?(?:l|ltr|litre|litres|liter|ml|ah|v|kg|g)|\d{2,3}\/\d{2,3}(?:-?r?\d{2})?)$/u;

const EDGE = /^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu;
const NUMBER = /^\d+$/u;

function tokens(text: string): string[] {
  return text
    .normalize('NFC')
    .toLowerCase()
    .slice(0, 300)
    .split(/\s+/u)
    .map((t) => t.replace(EDGE, ''))
    .filter((t) => t !== '');
}

/** The words of a chat message worth searching the catalogue with ("" when none). */
export function productSearchWords(text: string): string {
  return tokens(text)
    .filter((t) => !FILLER.has(t))
    .join(' ')
    .slice(0, 120);
}

/** Brand slugs the message names, in order of mention ("150 hp" is horsepower, not HP). */
export function namedBrands(text: string): string[] {
  const words = tokens(text);
  const out: string[] = [];
  const add = (slug: string | undefined) => {
    if (slug && !out.includes(slug)) out.push(slug);
  };
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i] ?? '';
    const next = words[i + 1];
    const pair = next ? BRAND_PAIRS[`${w} ${next}`] : undefined;
    if (pair) {
      add(pair);
      i += 1;
      continue;
    }
    if (w === 'hp' && NUMBER.test(words[i - 1] ?? '')) continue;
    add(BRAND_WORDS[w]);
  }
  return out;
}

/** Brand slug → the name shown to the customer (Latin script in every language: brand names stay as written). */
const BRAND_NAMES: Readonly<Record<string, string>> = {
  hp: 'HP',
  'bpcl-mak': 'BPCL MAK',
  servo: 'Servo',
  exide: 'Exide',
  amaron: 'Amaron',
  'tata-green': 'Tata Green',
  ceat: 'CEAT',
  mrf: 'MRF',
  apollo: 'Apollo',
};

/** The display name of a brand slug from `namedBrands`, or null for a slug we have no name for. */
export function brandDisplayName(slug: string | null | undefined): string | null {
  return slug ? (BRAND_NAMES[slug] ?? null) : null;
}

/** The shop category a search names ("oil filter" is a filter), or null. */
export function categoryOfSearch(text: string): string | null {
  const found = tokens(text).flatMap((t) => {
    const c = CATEGORY_WORDS[t];
    return c ? [c] : [];
  });
  return found.includes('filters') ? 'filters' : (found[0] ?? null);
}

/** Brand, product-type, grade and size words only. */
function keyWords(words: readonly string[]): string {
  return words
    .filter(
      (w) =>
        BRAND_WORDS[w] !== undefined ||
        CATEGORY_WORDS[w] !== undefined ||
        TYPE_WORDS.has(w) ||
        GRADE_OR_SIZE.test(w),
    )
    .join(' ');
}

export interface SearchStep {
  q: string | null;
  /** Brand slug filter. */
  brand: string | null;
  /** Category slug filter (its subcategories too). */
  category: string | null;
}

/**
 * The catalogue searches to try in order until one finds something (at most 3: the asked query, then its product
 * words, then, for 2+ words, the named brand in the named category or else the brand/product-type/grade words).
 */
export function searchSteps(query: string, vehicle: string | null): SearchStep[] {
  const full = [query, vehicle].filter(Boolean).join(' ').slice(0, 120);
  const step = (q: string | null, brand: string | null = null, category: string | null = null) => ({
    q,
    brand,
    category,
  });
  const steps: SearchStep[] = [step(full)];
  const asked = tokens(full).join(' ');
  const stripped = productSearchWords(full);
  if (stripped !== '' && stripped !== asked) steps.push(step(stripped));
  const words = (stripped || asked).split(' ').filter(Boolean);
  if (words.length < 2) return steps;
  const brands = namedBrands(full);
  const category = categoryOfSearch(full);
  const [brand] = brands;
  if (brands.length === 1 && brand && category) {
    steps.push(step(null, brand, category));
    return steps;
  }
  const key = keyWords(words);
  if (key !== '' && !steps.some((s) => s.q === key)) steps.push(step(key));
  return steps;
}

/** The brand slug of a catalogue hit (its slug when known, else its name read as a brand). */
export function hitBrandSlug(hit: { brand: string; brandSlug?: string }): string | null {
  return hit.brandSlug ?? namedBrands(hit.brand)[0] ?? null;
}
