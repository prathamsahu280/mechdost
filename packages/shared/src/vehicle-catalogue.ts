/**
 * Indian vehicle catalogue (founder 2026-12-01: "have the users select their vehicles … give an others option").
 * Codes, the search that the picker and the API share, and the picker's pure state machine. Zod-free on purpose: the
 * picker island and the database layer import this file (spec 16 JS budget, learnings L101/L102); the request and
 * answer schemas live in `vehicle-catalogue-api.ts`.
 */
import type { VehicleFuel } from './account';
import type { VehicleType } from './vehicles';

/** Body / segment codes per vehicle type (same lists as the `vehicle_models_body_valid` CHECK). */
export const VEHICLE_BODIES_BY_TYPE = {
  '2W': ['scooter', 'motorcycle', 'moped'],
  '3W': ['auto_passenger', 'auto_cargo', 'e_rickshaw'],
  '4W': ['hatchback', 'sedan', 'suv', 'muv', 'van', 'pickup'],
} as const satisfies Record<VehicleType, readonly string[]>;

export const VEHICLE_BODIES = [
  ...VEHICLE_BODIES_BY_TYPE['2W'],
  ...VEHICLE_BODIES_BY_TYPE['3W'],
  ...VEHICLE_BODIES_BY_TYPE['4W'],
] as const;
export type VehicleBody = (typeof VEHICLE_BODIES)[number];

export function bodyFitsType(body: string, type: VehicleType): boolean {
  return (VEHICLE_BODIES_BY_TYPE[type] as readonly string[]).includes(body);
}

/** Where a catalogue row came from: the researched seed, an admin, or a typed entry an admin accepted. */
export const VEHICLE_ROW_SOURCES = ['seed', 'admin', 'custom'] as const;
export type VehicleRowSource = (typeof VEHICLE_ROW_SOURCES)[number];

/** Where a person typed a vehicle the catalogue did not have (the admin queue counts them per surface). */
export const VEHICLE_PICK_SURFACES = ['service_request', 'garage', 'roadside'] as const;
export type VehiclePickSurface = (typeof VEHICLE_PICK_SURFACES)[number];

/** Status of a typed entry in the admin queue "Vehicles people typed". */
export const VEHICLE_CUSTOM_STATUSES = ['open', 'added', 'dismissed'] as const;
export type VehicleCustomStatus = (typeof VEHICLE_CUSTOM_STATUSES)[number];

export const VEHICLE_NAME_MAX = { make: 40, model: 60 } as const;
export const VEHICLE_ALIAS_MAX = 20;

/** A make as the picker lists it (answer of `GET /v1/vehicles/makes`). */
export interface CatalogueMake {
  id: string;
  name: string;
  nameHi: string | null;
  aliases: string[];
  popular: boolean;
}

/** A model as the picker lists it (answer of `GET /v1/vehicles/models`). */
export interface CatalogueModel {
  id: string;
  name: string;
  nameHi: string | null;
  aliases: string[];
  body: VehicleBody;
  fuels: VehicleFuel[];
  yearFrom: number;
  yearTo: number | null;
  yearsApprox: boolean;
  popular: boolean;
}

// ── Text normalising and search ─────────────────────────────────────────────────────────────────────────────

/** Lower case, NFKC, "+" read as "plus", punctuation to spaces, single spaces. Devanagari is kept. */
export function normaliseVehicleText(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\+/g, ' plus ')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * A rough sound key for Latin text, so Hinglish spellings and small typos meet: "splender" ~ "splendor", "dezire" ~
 * "dzire", "scorpioo" ~ "scorpio", "wagan r" ~ "wagon r". Joins words, maps look-alike sounds, drops vowels after the
 * first letter and collapses repeats. Devanagari passes through unchanged.
 */
export function vehicleSoundKey(raw: string): string {
  const s = normaliseVehicleText(raw)
    .replace(/ /g, '')
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/[cq]/g, 'k')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/x/g, 'ks')
    .replace(/h/g, '');
  if (s.length === 0) return s;
  const head = s.charAt(0);
  const tail = s.slice(1).replace(/[aeiouy]/g, '');
  return (head + tail).replace(/(.)\1+/g, '$1');
}

/** Damerau-style edit distance with an early cut-off (only small distances matter). */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2: number[] = new Array<number>(b.length + 1).fill(0);
  let prev: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const cur: number[] = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      let v = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) {
        v = Math.min(v, (prev2[j - 2] ?? 0) + 1);
      }
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j += 1) prev2[j] = prev[j] ?? 0;
    prev = cur;
  }
  return prev[b.length] ?? max + 1;
}

interface Searchable {
  name: string;
  nameHi?: string | null;
  aliases: readonly string[];
  popular: boolean;
}

/** A candidate text prepared once (normalised, joined, words, sound key), so a list is scored without redoing it. */
export interface PreparedVehicleText {
  t: string;
  joined: string;
  words: string[];
  key: string;
}

export function prepareVehicleText(text: string): PreparedVehicleText {
  const t = normaliseVehicleText(text);
  return { t, joined: t.replace(/ /g, ''), words: t.split(' '), key: t.length > 0 ? vehicleSoundKey(t) : '' };
}

/** A query prepared once (`q` normalised). */
export interface PreparedVehicleQuery {
  q: string;
  joined: string;
  key: string;
}

export function prepareVehicleQuery(query: string): PreparedVehicleQuery {
  const q = normaliseVehicleText(query);
  return { q, joined: q.replace(/ /g, ''), key: vehicleSoundKey(q) };
}

/** How well one prepared candidate text matches the prepared query (higher is better, 0 = no match). */
export function scorePreparedText(p: PreparedVehicleText, pq: PreparedVehicleQuery): number {
  const { t, joined: joinedT, key: tKey } = p;
  const { q, joined: joinedQ, key: qKey } = pq;
  if (t.length === 0) return 0;
  if (t === q) return 100;
  if (joinedT === joinedQ) return 95;
  if (t.startsWith(q) || joinedT.startsWith(joinedQ)) return 85;
  if (p.words.some((w) => w.startsWith(q))) return 75;
  if (q.length >= 2 && joinedT.includes(joinedQ)) return 60;
  if (qKey.length >= 2 && tKey.length > 0) {
    if (tKey === qKey) return 55;
    if (tKey.startsWith(qKey) && qKey.length >= 3) return 50;
  }
  // Typos: compare the query with each word (and the whole name) by edit distance.
  if (joinedQ.length >= 4) {
    const allowed = joinedQ.length >= 7 ? 2 : 1;
    for (const w of [joinedT, ...p.words]) {
      const cut = w.slice(0, Math.max(joinedQ.length, 1) + allowed);
      if (editDistance(joinedQ, w, allowed) <= allowed || editDistance(joinedQ, cut, allowed) <= allowed) {
        return 40;
      }
    }
  }
  return 0;
}

/** Best score of an item over its name, Hindi name and aliases. */
export function scoreVehicleItem(item: Searchable, query: string): number {
  const pq = prepareVehicleQuery(query);
  if (pq.q.length === 0) return 1;
  let best = 0;
  for (const text of [item.name, item.nameHi ?? '', ...item.aliases]) {
    best = Math.max(best, scorePreparedText(prepareVehicleText(text), pq));
    if (best >= 100) break;
  }
  return best;
}

/**
 * Filter and rank catalogue rows for a typed query (Hinglish-tolerant, typo-tolerant). An empty query keeps the given
 * order (the list order: popular first). Ties keep popular rows first, then the input order.
 */
export function searchVehicleItems<T extends Searchable>(
  items: readonly T[],
  query: string,
  limit = 50,
): T[] {
  const q = normaliseVehicleText(query);
  if (q.length === 0) return items.slice(0, limit);
  return items
    .map((item, index) => ({ item, index, score: scoreVehicleItem(item, q) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || Number(b.item.popular) - Number(a.item.popular) || a.index - b.index)
    .slice(0, limit)
    .map((r) => r.item);
}

/** The key that groups typed entries in the admin queue ("Honda", "activa 7g" and "HONDA", "Activa-7G" meet). */
export function vehicleCustomKey(type: VehicleType, make: string, model: string): string {
  return `${type}|${normaliseVehicleText(make)}|${normaliseVehicleText(model)}`;
}

/** URL-safe slug ("Splendor+" → "splendor-plus", "Wagon R" → "wagon-r"); Devanagari-only names fall back to "x". */
export function vehicleSlug(raw: string): string {
  const s = normaliseVehicleText(raw)
    .replace(/[^a-z0-9 ]/g, '')
    .trim()
    .replace(/ /g, '-');
  return s.length > 0 ? s.slice(0, 80) : 'x';
}

/** "2020–", "2009–2021", "~1994–2010" (years only, no words: the same in both locales). */
export function vehicleYears(m: Pick<CatalogueModel, 'yearFrom' | 'yearTo' | 'yearsApprox'>): string {
  return `${m.yearsApprox ? '~' : ''}${String(m.yearFrom)}–${m.yearTo === null ? '' : String(m.yearTo)}`;
}

// ── Picker state machine (pure; the React component only renders it) ───────────────────────────────────────

/** What a form sends: catalogue ids when picked, the typed text otherwise (`custom` = the person used "Other"). */
export interface VehiclePick {
  type: VehicleType;
  makeId: string | null;
  modelId: string | null;
  make: string;
  model: string;
  year: number | null;
  fuel: VehicleFuel | null;
  custom: boolean;
  /** A saved My Garage vehicle (one-tap chip), else null. */
  savedVehicleId: string | null;
}

export interface PickerState {
  type: VehicleType;
  make: { id: string; name: string } | null;
  model: { id: string; name: string; fuels: VehicleFuel[] } | null;
  makeOther: boolean;
  modelOther: boolean;
  makeText: string;
  modelText: string;
  year: number | null;
  fuel: VehicleFuel | null;
  saved: { id: string; make: string; model: string; fuel: VehicleFuel; year: number | null } | null;
}

export type PickerAction =
  | { kind: 'type'; type: VehicleType }
  | { kind: 'make'; make: { id: string; name: string } }
  | { kind: 'makeOther' }
  | { kind: 'makeText'; text: string }
  | { kind: 'model'; model: { id: string; name: string; fuels: VehicleFuel[] } }
  | { kind: 'modelOther' }
  | { kind: 'modelList' }
  | { kind: 'modelText'; text: string }
  | { kind: 'year'; year: number | null }
  | { kind: 'fuel'; fuel: VehicleFuel | null }
  | {
      kind: 'saved';
      saved: {
        id: string;
        type: VehicleType;
        make: string;
        model: string;
        fuel: VehicleFuel;
        year: number | null;
      };
    }
  | { kind: 'another' }
  | { kind: 'reset' };

export function initialPickerState(type: VehicleType): PickerState {
  return {
    type,
    make: null,
    model: null,
    makeOther: false,
    modelOther: false,
    makeText: '',
    modelText: '',
    year: null,
    fuel: null,
    saved: null,
  };
}

/** One step of the picker. A new type clears everything; a new make clears the model; "Other" clears the pick. */
export function pickerReducer(state: PickerState, action: PickerAction): PickerState {
  switch (action.kind) {
    case 'type':
      return action.type === state.type && state.saved === null ? state : initialPickerState(action.type);
    case 'make':
      return {
        ...state,
        saved: null,
        make: action.make,
        makeOther: false,
        makeText: '',
        model: state.make?.id === action.make.id ? state.model : null,
        modelOther: state.make?.id === action.make.id ? state.modelOther : false,
        modelText: state.make?.id === action.make.id ? state.modelText : '',
      };
    case 'makeOther':
      // A typed make has no catalogue models: the model is typed too.
      return { ...state, saved: null, make: null, makeOther: true, model: null, modelOther: true };
    case 'makeText':
      return { ...state, makeText: action.text.slice(0, VEHICLE_NAME_MAX.make) };
    case 'model': {
      const fuel =
        state.fuel !== null && action.model.fuels.includes(state.fuel)
          ? state.fuel
          : action.model.fuels.length === 1
            ? (action.model.fuels[0] ?? null)
            : null;
      return { ...state, saved: null, model: action.model, modelOther: false, modelText: '', fuel };
    }
    case 'modelOther':
      return { ...state, saved: null, model: null, modelOther: true };
    case 'modelList':
      // Back from a typed model to the make's list.
      return { ...state, modelOther: false, modelText: '' };
    case 'modelText':
      return { ...state, modelText: action.text.slice(0, VEHICLE_NAME_MAX.model) };
    case 'year':
      return { ...state, year: action.year };
    case 'fuel':
      return { ...state, fuel: action.fuel };
    case 'saved':
      return {
        ...initialPickerState(action.saved.type),
        saved: {
          id: action.saved.id,
          make: action.saved.make,
          model: action.saved.model,
          fuel: action.saved.fuel,
          year: action.saved.year,
        },
        year: action.saved.year,
        fuel: action.saved.fuel,
      };
    case 'another':
      return initialPickerState(state.type);
    case 'reset':
      return initialPickerState(state.type);
  }
}

/** The finished pick, or null while something required is missing (make and model; year and fuel are optional). */
export function pickerResult(state: PickerState): VehiclePick | null {
  if (state.saved) {
    return {
      type: state.type,
      makeId: null,
      modelId: null,
      make: state.saved.make,
      model: state.saved.model,
      year: state.saved.year,
      fuel: state.saved.fuel,
      custom: false,
      savedVehicleId: state.saved.id,
    };
  }
  const make = state.makeOther ? state.makeText.trim() : (state.make?.name ?? '');
  const model = state.modelOther ? state.modelText.trim() : (state.model?.name ?? '');
  if (make.length < 2 || model.length < 1) return null;
  return {
    type: state.type,
    makeId: state.makeOther ? null : (state.make?.id ?? null),
    modelId: state.modelOther ? null : (state.model?.id ?? null),
    make,
    model,
    year: state.year,
    fuel: state.fuel,
    custom: state.makeOther || state.modelOther,
    savedVehicleId: null,
  };
}

/** The one-line text a form stores as its snapshot ("Honda Activa 6G 2021"); max 80 characters. */
export function vehiclePickText(pick: Pick<VehiclePick, 'make' | 'model' | 'year'>): string {
  const model = normaliseVehicleText(pick.model).startsWith(normaliseVehicleText(pick.make))
    ? pick.model
    : `${pick.make} ${pick.model}`;
  return (pick.year === null ? model : `${model} ${String(pick.year)}`).slice(0, 80);
}

/** "CG04 AB 1234" → "CG04 •• 1234": the plate on a one-tap chip, masked in the middle. */
export function maskPlate(plate: string | null): string | null {
  if (!plate) return null;
  const p = plate.replace(/\s+/g, '').toUpperCase();
  if (p.length <= 6) return p;
  return `${p.slice(0, 4)} •• ${p.slice(-4)}`;
}
