import { normaliseSpoken } from './part-kind';

/**
 * A suggested product must be the PART the customer asked for (live 2026-12-17: "brake pads for Swift" showed Apollo tyres
 * because the vehicle name matched). The rule, by phrase and not by one word ("clutch plate" is not a clutch cable):
 * - the customer's words name one or more known parts (specific phrases first, each consumed so a generic word does not fire
 *   again: "brake oil" is a brake fluid, "oil filter" a filter);
 * - a product that shows one of them in its name, spec or category stays, first;
 * - a product that shows a DIFFERENT known part and not the asked one goes (a tyre, a brake cleaner);
 * - a product that shows no known part at all ("NGK CR7HSA", "Castrol EDGE") stays, after the matches: we must not hide
 *   what we sell.
 * English, Hindi and Hinglish. A message naming no known part is not filtered (a brand, a model, a part number).
 */
export interface PartKind {
  id: string;
  /** What the customer writes for it. */
  asked: RegExp;
  /** What a product of this part shows in its name, spec or category. */
  has: RegExp;
}

const p = (id: string, asked: RegExp, has: RegExp): PartKind => ({ id, asked, has });

/** Specific phrases first: a matched phrase is cut from the words before the generic parts are looked at. */
const PARTS: readonly PartKind[] = [
  p('oil_filter', /oil\s*-?filters?|ऑयल\s*फ़?िल्टर|तेल\s*फ़?िल्टर/iu, /filter|फ़?िल्टर/iu),
  p(
    'brake_fluid',
    /brake\s*(?:oil|fluid)|\bdot\s*[345]\b|ब्रेक\s*(?:ऑयल|तेल|फ्लूइड)/iu,
    /brake\s*(?:oil|fluid)|\bdot\s*[345]\b|ब्रेक\s*(?:ऑयल|फ्लूइड)/iu,
  ),
  p('brake_cleaner', /brake\s*cleaner|ब्रेक\s*क्लीनर/iu, /brake\s*cleaner|ब्रेक\s*क्लीनर/iu),
  p(
    'chain_lube',
    /chain\s*(?:spray|lube|lubricant|oil|cleaner)|चेन\s*(?:स्प्रे|ल्यूब|लुब\w*)/iu,
    /chain\s*(?:spray|lube|lubricant|oil|cleaner)|चेन\s*(?:स्प्रे|ल्यूब)/iu,
  ),
  p(
    'chain_kit',
    /chain\s*(?:&|and)?\s*(?:kit|set|sprockets?)|sprockets?|चेन\s*(?:किट|सेट|स्प्रोकेट)|स्प्रोकेट/iu,
    /chain\s*(?:&|and)?\s*(?:kit|set|sprockets?)|sprockets?|चेन\s*(?:किट|सेट)|स्प्रोकेट/iu,
  ),
  p(
    'clutch_plate',
    /clutch\s*(?:plates?|discs?|pressure)|pressure\s*plates?|क्लच\s*प्लेट|प्रेशर\s*प्लेट/iu,
    /clutch\s*(?:plates?|discs?)|pressure\s*plates?|क्लच\s*प्लेट|प्रेशर\s*प्लेट/iu,
  ),
  p(
    'clutch_cable',
    /clutch\s*(?:cable|wire)s?|क्लच\s*(?:केबल|वायर|तार)/iu,
    /clutch\s*(?:cable|wire)|क्लच\s*(?:केबल|वायर)/iu,
  ),
  p(
    'brake_cable',
    /brake\s*(?:cable|wire)s?|ब्रेक\s*(?:केबल|वायर|तार)/iu,
    /brake\s*(?:cable|wire)|ब्रेक\s*(?:केबल|वायर)/iu,
  ),
  p(
    'accelerator_cable',
    /(?:accelerator|throttle)\s*(?:cable|wire)s?|race\s*wire|एक्सीलरेटर\s*(?:केबल|वायर)|रेस\s*वायर/iu,
    /(?:accelerator|throttle)\s*(?:cable|wire)|एक्सीलरेटर\s*(?:केबल|वायर)/iu,
  ),
  p('brake_shoe', /brake\s*shoes?|ब्रेक\s*शू/iu, /brake\s*shoes?|ब्रेक\s*शू/iu),
  p('brake_pad', /brake\s*pads?|\bpads?\b|ब्रेक\s*पैड|पैड/iu, /brake\s*pads?|\bpads?\b|पैड/iu),
  p(
    'steering_race',
    /steering\s*(?:race|cone)s?|cone\s*sets?|race\s*(?:set|kit)|स्टीयरिंग\s*(?:रेस|कोन)|कोन\s*सेट/iu,
    /steering\s*(?:race|cone)|cone\s*set|race\s*(?:set|kit)|स्टीयरिंग/iu,
  ),
  p('wheel_bearing', /wheel\s*bearings?|व्हील\s*ब(?:ेय|िय)रिंग/iu, /wheel\s*bearing|व्हील\s*ब(?:ेय|िय)रिंग/iu),
  p('engine_bearing', /engine\s*bearings?|इंजन\s*ब(?:ेय|िय)रिंग/iu, /engine\s*bearing|इंजन\s*ब(?:ेय|िय)रिंग/iu),
  // Generic parts.
  p('clutch', /clutch|क्लच/iu, /clutch|क्लच|pressure\s*plate/iu),
  p('cable', /\bcables?\b|\bwires?\b|केबल|वायर/iu, /cable|केबल/iu),
  p('bearing', /bearings?|ब(?:ेय|िय)रिंग/iu, /bearing|ब(?:ेय|िय)रिंग/iu),
  p('filter', /filters?|फ़?िल्टर/iu, /filter|फ़?िल्टर/iu),
  p('chain', /\bchains?\b|चेन/iu, /\bchain|चेन/iu),
  p(
    'oil',
    /\boils?\b|lubricants?|grease|coolant|\btel\b|तेल|ऑयल|लुब्रिकेंट|ग्रीस/iu,
    /lubric|\boil\b(?!\s*filter)|grease|coolant|atf|\d+w-?\d+|तेल|ऑयल|लुब्रिकेंट|ग्रीस|कूलेंट/iu,
  ),
  p('battery', /batter(?:y|ies)|inverter|बैटरी/iu, /batter|inverter|बैटरी/iu),
  p('tyre', /tyres?|tires?|\btubes?\b|टायर|ट्यूब/iu, /tyre|tire|\btube|टायर|ट्यूब/iu),
  p('belt', /\bbelts?\b|बेल्ट|पट्टा/iu, /\bbelt|बेल्ट|पट्टा/iu),
  p('plug', /\bplugs?\b|प्लग/iu, /\bplug|प्लग/iu),
  p('bulb', /\bbulbs?\b|\bhead\s*(?:light|lamp)s?\b/iu, /\bbulbs?\b|\b(?:head\s*)?(?:lamps?|lights?)\b/iu),
  p('wiper', /wipers?/iu, /wiper/iu),
  p('horn', /\bhorns?\b|हॉर्न/iu, /\bhorn|हॉर्न/iu),
  p('gasket', /gaskets?|गैस्केट/iu, /gasket|गैस्केट/iu),
];

/** Of a specific and its generic family, only the specific is asked (the generic's words were consumed by the phrase). */
export function namedParts(query: string): PartKind[] {
  let rest = normaliseSpoken(query).toLowerCase();
  const found: PartKind[] = [];
  for (const part of PARTS) {
    const m = part.asked.exec(rest);
    if (!m) continue;
    found.push(part);
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
  }
  // "oil filter" is a filter: its own phrase asks for filters only.
  return found.map((f) => (f.id === 'oil_filter' ? (PARTS.find((x) => x.id === 'filter') ?? f) : f));
}

const visible = (text: string): PartKind[] => PARTS.filter((x) => x.has.test(text));

/** The products of the named parts first, then those with no known part visible (`keepUnnamed: false`: the suggestions of `nearMatches`, which never offer a product they cannot recognise); the rest go. Order within each group is kept. */
export function filterByParts<T extends { name: string; spec: string | null; category: string }>(
  hits: readonly T[],
  parts: readonly PartKind[],
  options: { keepUnnamed?: boolean } = {},
): T[] {
  if (parts.length === 0) return [...hits];
  const asked = new Set(parts.map((x) => x.id));
  const matched: T[] = [];
  const unnamed: T[] = [];
  for (const h of hits) {
    const seen = visible(`${h.name} ${h.spec ?? ''} ${h.category}`);
    if (seen.some((x) => asked.has(x.id))) matched.push(h);
    else if (seen.length === 0) unnamed.push(h);
  }
  return options.keepUnnamed === false ? matched : [...matched, ...unnamed];
}
