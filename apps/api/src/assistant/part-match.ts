import { normaliseSpoken } from './part-kind';

/**
 * A suggested product must be the PART the customer asked for (live 2026-12-17: "brake pads for Swift" showed Apollo tyres
 * because the vehicle name matched, and "for Activa" showed Actisteer tyres by name similarity). When the words name a part,
 * a product qualifies only if its name, spec or category carries that part. A vehicle name alone never qualifies it.
 * English, Hindi and Hinglish. A message that names no part known here is not filtered (a brand, a model, a part number).
 */
interface PartKind {
  /** The query words that name this part (lower case). */
  words: ReadonlySet<string>;
  /** What a product of this part carries in its name, spec or category (either language). */
  has: RegExp;
}

const set = (...w: string[]): ReadonlySet<string> => new Set(w);

const PARTS: readonly PartKind[] = [
  {
    words: set('pad', 'pads', 'पैड', 'पैड्स'),
    has: /\bpads?\b|brake\s*shoes?|lining|पैड/iu,
  },
  {
    words: set(
      'oil',
      'oils',
      'lubricant',
      'lubricants',
      'grease',
      'coolant',
      'tel',
      'तेल',
      'ऑयल',
      'लुब्रिकेंट',
      'ग्रीस',
    ),
    has: /lubric|\boil|grease|coolant|atf|\d+w-?\d+|तेल|ऑयल|लुब्रिकेंट|ग्रीस|कूलेंट/iu,
  },
  {
    words: set('battery', 'batteries', 'inverter', 'बैटरी'),
    has: /batter|inverter|बैटरी/iu,
  },
  {
    words: set('tyre', 'tyres', 'tire', 'tires', 'tube', 'tubes', 'टायर', 'ट्यूब'),
    has: /tyre|tire|tube|टायर|ट्यूब/iu,
  },
  {
    words: set('filter', 'filters', 'फ़िल्टर', 'फिल्टर'),
    has: /filter|फ़िल्टर|फिल्टर/iu,
  },
  {
    words: set('bearing', 'bearings', 'बेयरिंग', 'बियरिंग'),
    has: /bearing|बेयरिंग|बियरिंग/iu,
  },
  { words: set('clutch', 'क्लच'), has: /clutch|क्लच/iu },
  { words: set('belt', 'belts', 'बेल्ट', 'पट्टा'), has: /belt|बेल्ट|पट्टा/iu },
  { words: set('plug', 'plugs', 'प्लग'), has: /plug|प्लग/iu },
  { words: set('chain', 'chains', 'चेन'), has: /chain|चेन/iu },
  { words: set('bulb', 'bulbs', 'headlight', 'headlamp'), has: /bulb|lamp|light/iu },
  { words: set('wiper', 'wipers'), has: /wiper/iu },
  { words: set('horn', 'horns', 'हॉर्न'), has: /horn|हॉर्न/iu },
  { words: set('cable', 'cables', 'केबल'), has: /cable|केबल/iu },
  { words: set('gasket', 'gaskets', 'गैस्केट'), has: /gasket|गैस्केट/iu },
];

/** The parts a customer's words name (empty when none is known here). */
export function namedParts(query: string): PartKind[] {
  const words = normaliseSpoken(query)
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((w) => w !== '');
  return PARTS.filter((p) => words.some((w) => p.words.has(w)));
}

/** True when the product is of one of the named parts (always true when no part is named). */
export function matchesParts(
  hit: { name: string; spec: string | null; category: string },
  parts: readonly PartKind[],
): boolean {
  if (parts.length === 0) return true;
  const text = `${hit.name} ${hit.spec ?? ''} ${hit.category}`;
  return parts.some((p) => p.has.test(text));
}
