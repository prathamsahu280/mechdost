import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Vehicle makes and models of an SKF row: splitting the printed text and matching it to the vehicle catalogue
 * (`seed/vehicle-catalogue.json`). A model is matched only on an exact known name (case, spaces and punctuation
 * ignored; "+" counts as "plus"); aliases are never used. What is printed stays the text shown to customers; only a
 * match becomes a structured fitment line. Pure apart from the catalogue loader.
 */

export type CatalogueSegment = '2W' | '3W' | '4W';

export interface CatalogueVehicles {
  makes: { name: string; aliases: string[] }[];
  models: { make: string; name: string; type: CatalogueSegment; nameHi: string | null }[];
}

export function loadVehicleCatalogue(): CatalogueVehicles {
  const file = fileURLToPath(new URL('../../seed/vehicle-catalogue.json', import.meta.url));
  const raw = JSON.parse(readFileSync(file, 'utf8')) as {
    makes: { name: string; aliases?: string[] }[];
    models: { make: string; name: string; type: CatalogueSegment; nameHi?: string | null }[];
  };
  return {
    makes: raw.makes.map((m) => ({ name: m.name, aliases: m.aliases ?? [] })),
    models: raw.models.map((m) => ({ make: m.make, name: m.name, type: m.type, nameHi: m.nameHi ?? null })),
  };
}

/** Letters and digits only, lower case, "+" as "plus": "Splendor+" and "Splendor Plus" are one model. */
export const vehicleKey = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]/g, '');

/** Segment column → catalogue vehicle type; null = no vehicle type (CV, General, anything else). */
export function segmentOf(text: string): CatalogueSegment | null {
  const m = /^\s*([234])\s*-?\s*(?:w|wheeler)\b/i.exec(text);
  return m?.[1] ? (`${m[1]}W` as CatalogueSegment) : null;
}

/** "Hero / Honda / TVS" → ["Hero", "Honda", "TVS"]. */
export function splitMakes(text: string): string[] {
  return text
    .split(/\s*[/,&]\s*/)
    .map((m) => m.trim())
    .filter((m) => m !== '');
}

export interface ModelToken {
  /** As printed, with "+" tokens joined to their model ("Splendor/+" → "Splendor+"). */
  text: string;
  /** A qualifier such as "(BS-6)" or "BS VI" is printed with it: never matched to the catalogue. */
  qualified: boolean;
  /** The token was a lone "+" with no model before it. */
  orphanPlus: boolean;
  /** The full model before this token (the one a lone suffix such as "NXG" may belong to). */
  base: string | null;
}

const QUALIFIER = /\([^)]*\)|\bBS[- ]?(?:I{1,3}|IV|V|VI|[1-6])\b/i;

/**
 * "Splendor/+/NXG" → Splendor, Splendor+, NXG (base Splendor); "Super Splendor & Glamour BS VI" → both tokens
 * qualified. A qualifier anywhere in a segment marks every token of that segment.
 */
export function splitModels(text: string): ModelToken[] {
  const out: ModelToken[] = [];
  let base: string | null = null;
  for (const segment of text
    .split(/\s*[/,]\s*/)
    .map((s) => s.trim())
    .filter((s) => s !== '')) {
    const qualified = QUALIFIER.test(segment);
    for (const part of segment
      .split(/\s*&\s*/)
      .map((s) => s.trim())
      .filter((s) => s !== '')) {
      if (part === '+') {
        if (base === null) out.push({ text: '+', qualified, orphanPlus: true, base: null });
        else out.push({ text: `${base}+`, qualified, orphanPlus: false, base });
        continue;
      }
      out.push({ text: part, qualified, orphanPlus: false, base });
      base = part.replace(/\+$/, '');
    }
  }
  return out;
}

export interface FitLine {
  vehicleType: 'two_wheeler' | 'three_wheeler' | 'car';
  make: string;
  model: string;
  /** `printed_make`: the row prints one make; `printed_make_list`: the model belongs to exactly one of the printed makes. */
  basis: 'printed_make' | 'printed_make_list';
}

export type UnmatchedReason =
  | 'not_in_catalogue'
  | 'qualifier_printed'
  | 'unknown_make'
  | 'ambiguous_make'
  | 'no_vehicle_segment'
  | 'no_model_text';

export interface ResolvedModel {
  /** The label shown to customers: the printed text, with a lone suffix joined to its model only when the catalogue knows it. */
  label: string;
  printed: string;
}

export interface FitResult {
  models: ResolvedModel[];
  fitment: FitLine[];
  unmatched: { label: string; reason: UnmatchedReason }[];
}

const FIT_TYPE = { '2W': 'two_wheeler', '3W': 'three_wheeler', '4W': 'car' } as const;
/** "Hero" is both catalogue makes (Hero Honda made the earlier models, Hero MotoCorp the later ones). */
const MAKE_GROUPS: Readonly<Record<string, readonly string[]>> = { hero: ['Hero MotoCorp', 'Hero Honda'] };

export class VehicleIndex {
  private readonly makeKeys = new Map<string, Set<string>>();
  private readonly models = new Map<string, { name: string; nameHi: string | null }>();

  constructor(catalogue: CatalogueVehicles) {
    const add = (key: string, make: string) => {
      if (key === '') return;
      const set = this.makeKeys.get(key) ?? new Set<string>();
      set.add(make);
      this.makeKeys.set(key, set);
    };
    for (const m of catalogue.makes) {
      add(vehicleKey(m.name), m.name);
      for (const a of m.aliases) add(vehicleKey(a), m.name);
    }
    for (const [k, names] of Object.entries(MAKE_GROUPS)) for (const n of names) add(k, n);
    for (const m of catalogue.models)
      this.models.set(`${m.type}|${m.make}|${vehicleKey(m.name)}`, { name: m.name, nameHi: m.nameHi });
  }

  makesOf(printed: string): string[] {
    return [...(this.makeKeys.get(vehicleKey(printed)) ?? [])];
  }

  model(type: CatalogueSegment, make: string, label: string) {
    return this.models.get(`${type}|${make}|${vehicleKey(label)}`) ?? null;
  }
}

/** Resolve one row's makes and models: shown labels, catalogue-matched fitment and the models that did not match. */
export function fitOf(index: VehicleIndex, row: { segment: string; make: string; model: string }): FitResult {
  const type = segmentOf(row.segment);
  const makes = splitMakes(row.make);
  const tokens = splitModels(row.model);
  const groups = makes.map((printed) => ({ printed, makes: index.makesOf(printed) }));
  const knownAnywhere = (label: string) =>
    type !== null && groups.some((g) => g.makes.some((m) => index.model(type, m, label) !== null));
  const result: FitResult = { models: [], fitment: [], unmatched: [] };
  if (tokens.length === 0) return result;
  const seen = new Set<string>();
  for (const t of tokens) {
    let label = t.text;
    // A lone suffix ("NXG") belongs to the model before it only when the catalogue knows that combination.
    if (!t.orphanPlus && !t.qualified && t.base !== null && !/\s/.test(t.text) && !t.text.endsWith('+')) {
      if (!knownAnywhere(t.text) && knownAnywhere(`${t.base} ${t.text}`)) label = `${t.base} ${t.text}`;
      // "Splendor Y2K/Plus" (printed "SPL Y2K/ PLUS" by SKF) is Splendor and Splendor Plus: "Plus" alone is the plus of the
      // first word of the model before it, and only that suffix is read this way.
      else if (/^plus$/i.test(t.text) && !knownAnywhere(t.text)) {
        const first = t.base.split(/\s+/)[0] ?? '';
        if (first !== '' && knownAnywhere(`${first} Plus`)) label = `${first} Plus`;
      }
    }
    // One spelling of "CD 100" (printed CD100 and CD 100) and of "iSmart" (printed i-Smart), as the vehicle catalogue writes them.
    label = label.replace(/\bCD\s?100\b/gi, 'CD 100').replace(/\bi-?Smart\b/gi, 'iSmart');
    if (seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    result.models.push({ label, printed: t.text });
    const fail = (reason: UnmatchedReason) => result.unmatched.push({ label, reason });
    if (t.qualified || t.orphanPlus) {
      fail('qualifier_printed');
      continue;
    }
    if (type === null) {
      fail('no_vehicle_segment');
      continue;
    }
    if (groups.length === 0 || groups.some((g) => g.makes.length === 0)) {
      fail('unknown_make');
      continue;
    }
    const hitGroups = groups
      .map((g) => ({
        g,
        hits: g.makes.flatMap((m) => {
          const hit = index.model(type, m, label);
          return hit ? [{ make: m, hit }] : [];
        }),
      }))
      .filter((x) => x.hits.length > 0);
    if (hitGroups.length === 0) fail('not_in_catalogue');
    else if (hitGroups.length > 1) fail('ambiguous_make');
    else
      for (const h of hitGroups[0]?.hits ?? [])
        result.fitment.push({
          vehicleType: FIT_TYPE[type],
          make: h.make,
          model: h.hit.name,
          basis: groups.length === 1 ? 'printed_make' : 'printed_make_list',
        });
  }
  return result;
}
