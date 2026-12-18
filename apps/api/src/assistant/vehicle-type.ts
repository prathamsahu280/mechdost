/**
 * Products for the vehicle the customer named (founder 2026-12-16: "Exide battery for Activa" showed a tractor, a generator and
 * car batteries). When the vehicle type (2W, 3W, 4W) is known from the message or the thread, only products recorded for that
 * type are shown, as cards and to the model alike, so the words and the cards agree. A product with no type recorded is a
 * tractor, generator or commercial battery as often as anything else, so it is not shown beside typed products; when NOTHING in
 * the list has a type there is nothing to filter by and all stay. Nothing matching: no cards, rather than wrong ones.
 * No vehicle known: the list as it is.
 */
export function forVehicleType<T extends { fitsVehicleTypes: readonly string[] }>(
  hits: readonly T[],
  vehicleType: string | null | undefined,
): T[] {
  if (!vehicleType) return [...hits];
  if (hits.every((h) => h.fitsVehicleTypes.length === 0)) return [...hits];
  return hits.filter((h) => h.fitsVehicleTypes.includes(vehicleType));
}

/** An engine-oil question or text (not a fork, gear, chain or brake fluid, coolant, grease or a filter). */
export const isEngineOil = (text: string): boolean => OILISH.test(text) && !NOT_ENGINE.test(text);

/**
 * An engine-oil PRODUCT: oil-like by name, summary or category, and not a fork/gear/brake oil or filter by NAME. The summary is not
 * searched for loose words there (bike oils say "wet clutch safe" or "protects the gearbox"), only for a product KIND (coolant, fork oil).
 */
const NOT_ENGINE_KIND =
  /\bfork\s*oil|\bgear\s*oil|\bchain\s*(lube|spray|clean)|\bbrake\s*fluid|\bcoolant\b|\bgrease\b|\batf\b|transmission\s*(oil|fluid)|\bfilters?\b|कूलेंट|ग्रीस|फ़िल्टर|फिल्टर/iu;
export const isEngineOilProduct = (h: { name: string; spec: string | null; category: string }): boolean =>
  OILISH.test(`${h.name} ${h.spec ?? ''} ${h.category}`) &&
  !NOT_ENGINE.test(h.name) &&
  !NOT_ENGINE_KIND.test(`${h.spec ?? ''} ${h.category}`);

export type TwoWheelerClass = 'motorcycle' | 'scooter';

const SCOOTER_OIL = /scoot|(?<!auto[- ]?)\bmatic\b|jaso\s*mb\b|gearless|स्कूटर|स्कूटी/iu;
const MOTORCYCLE_OIL =
  /motor\s*-?cycle|\bbikes?\b|jaso\s*ma[12]?\b|wet[- ]clutch|\bracer\b|geared|मोटरसाइकिल|बाइक/iu;
const GENERIC_SUMMARY = /\bmotor\s*-?cycle\s+oils?\b/giu;
function classIn(text: string): TwoWheelerClass | null {
  const scooter = SCOOTER_OIL.test(text);
  const motorcycle = MOTORCYCLE_OIL.test(text);
  return scooter === motorcycle ? null : scooter ? 'scooter' : 'motorcycle';
}
/** Not an engine oil: fork, gear, chain, brake, coolant, grease and similar fluids are never judged by class. */
const NOT_ENGINE =
  /\bfork\b|\bgear\b|\bchain\b|\bbrake\b|\bcoolant\b|\bgrease\b|\batf\b|transmission|hydraulic|\bclutch\b|\bcleaner\b|\bflush\b|\badditive\b|\bspray\b|\bpaste\b|\blube\b|\bfluid\b|\bfilters?\b|गियर|ग्रीस|कूलेंट|फ़ोर्क|फोर्क|चेन|ब्रेक|फ़िल्टर|फिल्टर/iu;
const OILISH = /\boil|lubric|\b4t\b|\b2t\b|\b\d{1,2}w-?\d{2}\b|तेल|ऑयल|लुब्रिकेंट/iu;

/**
 * Which kind of two-wheeler an ENGINE OIL is made for, read from its name, summary and category (Motul "Scooter oil" / "Motorcycle
 * oil", Gulf Pride Scooter, JASO MB = scooter, JASO MA / MA2 and wet clutch = motorcycle). Null: not an oil, not marked, or marked both.
 */
export function oilClassOf(h: {
  name: string;
  spec: string | null;
  category: string;
}): TwoWheelerClass | null {
  if (!isEngineOilProduct(h)) return null;
  // The NAME decides first (Gulf Pride Scooter, Activ Scooter, Scootech, GP Matic). The generic category summary "Motorcycle oil" is
  // on scooter oils too, so it is no evidence; a specific summary (Motul "Scooter oil", JASO MA2, wet clutch) is.
  return classIn(h.name) ?? classIn((h.spec ?? '').replace(GENERIC_SUMMARY, ' '));
}

/**
 * Engine oil for the customer's two-wheeler (live 2026-12-18: scooter oils were offered for a Royal Enfield Classic): oils marked for
 * the OTHER class go, those marked for this class come first, unmarked ones after, and anything that is not an oil is left as it is.
 * Class unknown (a plain "bike", no model): the list as it is, each product labelled by its own summary.
 */
export function forTwoWheelerClass<T extends { name: string; spec: string | null; category: string }>(
  hits: readonly T[],
  cls: TwoWheelerClass | null | undefined,
): T[] {
  if (!cls) return [...hits];
  const same: T[] = [];
  const rest: T[] = [];
  const unmarked: T[] = [];
  for (const h of hits) {
    const c = oilClassOf(h);
    if (c === cls) same.push(h);
    else if (c === null) (isEngineOilProduct(h) ? unmarked : rest).push(h);
    // marked for the other class: dropped
  }
  return [...same, ...unmarked, ...rest];
}

/**
 * An engine-oil question shows engine oils only (live 2026-12-18: "oil for my bike" showed a scooter gear oil and a fork oil as
 * cards). Fork, gear, chain and brake oils go when at least one engine oil was found; none found: the list as it is.
 */
export function engineOilsFirst<T extends { name: string; spec: string | null; category: string }>(
  hits: readonly T[],
  query: string,
): T[] {
  if (!isEngineOil(query)) return [...hits];
  const engine = hits.filter(isEngineOilProduct);
  return engine.length > 0 ? engine : [...hits];
}
