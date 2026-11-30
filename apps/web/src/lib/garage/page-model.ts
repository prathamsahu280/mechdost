import type { VehicleFuel } from '@mechdost/shared/account';
import {
  GARAGE_PAINTS,
  guessBodyStyle,
  type BodyStyle,
  type GaragePaint,
} from '@mechdost/shared/garage/codes';
import { SEGMENT_OF_VEHICLE_TYPE } from '@mechdost/shared/vehicle-segments';
import type { GarageVehicleDto, PaperDto, PartHealthDto } from './types';
import { daysUntil, roadAhead, todayIst } from './view';

/**
 * Pure model behind the My Garage page (the night-garage design of 2026-11-28): what each tile, stop and bar shows,
 * worked out from the same view model the rest of the garage uses. No React, no clock except what is passed in.
 */
export type Tone = 'ok' | 'soon' | 'due';
export type VehicleKind = 'scooter' | 'bike' | 'car';

/**
 * Which drawing a vehicle gets: 4W and 3W are drawn as a car, a two-wheeler as a scooter or a bike: the body style the
 * owner chose, else a guess from the model name.
 */
export function vehicleKind(
  v: Pick<GarageVehicleDto, 'type' | 'model'> & { bodyStyle?: BodyStyle | null },
): VehicleKind {
  if (v.type !== '2W') return 'car';
  return (v.bodyStyle ?? guessBodyStyle(v.model)) === 'scooter' ? 'scooter' : 'bike';
}

/** Scooter or motorcycle from the model name, for a two-wheeler only (it picks the parts list: simulation B7). */
export function bodyStyleFor(type: GarageVehicleDto['type'], model: string): BodyStyle | null {
  return type === '2W' ? guessBodyStyle(model) : null;
}

const FUELS: Record<GarageVehicleDto['type'], readonly VehicleFuel[]> = {
  '2W': ['petrol', 'electric'],
  '3W': ['petrol', 'diesel', 'cng_lpg', 'electric'],
  '4W': ['petrol', 'diesel', 'cng_lpg', 'hybrid', 'electric'],
};

/** The fuels a type is sold with in India: no diesel or CNG scooter (simulation I10). */
export function fuelsFor(type: GarageVehicleDto['type']): readonly VehicleFuel[] {
  return FUELS[type];
}

/** First model year the add flow takes (same floor as the vehicle API). */
export const YEAR_MIN = 1990;

/** Any year from 1990 to next year (the add flow offered six fixed years only: simulation B9). */
export function yearOk(year: number, now: Date = new Date()): boolean {
  return Number.isInteger(year) && year >= YEAR_MIN && year <= Number(todayIst(now).slice(0, 4)) + 1;
}

/**
 * The add-vehicle wizard's choices before they are made (founder 2026-11-30, Q-GAR-ADDPRESET: "start it empty"). `null`
 * is "not chosen yet"; an empty string is a chosen "Other" with nothing typed yet. No fuel is auto-picked: every type
 * offers at least two (petrol and electric for two-wheelers).
 */
export interface AddDraft {
  type: GarageVehicleDto['type'] | null;
  make: string | null;
  model: string | null;
  year: number | null;
  fuel: VehicleFuel | null;
}

export const EMPTY_ADD_DRAFT: AddDraft = { type: null, make: null, model: null, year: null, fuel: null };

export type AddMissing = 'type' | 'make' | 'model' | 'year' | 'fuel';

/** The first choice still missing on step 1 (type, make) or step 2 (model, year, fuel); null when the step is done. */
export function addStepMissing(step: 1 | 2, d: AddDraft, now: Date = new Date()): AddMissing | null {
  if (step === 1) {
    if (d.type === null) return 'type';
    if (d.make === null || d.make.trim().length < 2) return 'make';
    return null;
  }
  if (d.model === null || d.model.trim().length < 1) return 'model';
  if (d.year === null || !yearOk(d.year, now)) return 'year';
  if (d.fuel === null) return 'fuel';
  return null;
}

export const MAX_BAYS = 10;

/** Paint colours offered when parking a vehicle (two stops each: body and shade), in `GARAGE_PAINTS` order. */
export const PAINTS: readonly (readonly [string, string])[] = [
  ['#ff8a3d', '#9c3b0e'],
  ['#2f6fe4', '#0f2c6b'],
  ['#e9eef5', '#8b98ab'],
  ['#2b2f38', '#0d0f13'],
  ['#d1342f', '#5c1513'],
];

const PAINT_KEY = 'md-garage-paint-v1';

function readPaints(): Record<string, number> {
  try {
    const raw: unknown = JSON.parse(globalThis.localStorage.getItem(PAINT_KEY) ?? '{}');
    if (typeof raw !== 'object' || raw === null) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) if (typeof v === 'number') out[k] = v;
    return out;
  } catch {
    return {};
  }
}

const validIndex = (n: number | undefined): n is number =>
  n !== undefined && Number.isInteger(n) && n >= 0 && n < PAINTS.length;

/**
 * Which paint a vehicle shows (founder 2026-11-30: the paint is kept on the account): the account's paint, else one
 * saved on this device before that, else a steady default from the id.
 */
export function paintIndex(
  vehicleId: string,
  colour: string | null | undefined,
  saved: number | undefined,
): number {
  const own = colour ? (GARAGE_PAINTS as readonly string[]).indexOf(colour) : -1;
  if (own >= 0) return own;
  if (validIndex(saved)) return saved;
  let n = 0;
  for (let i = 0; i < vehicleId.length; i += 1) n += vehicleId.charCodeAt(i);
  return n % PAINTS.length;
}

/** The paint id of a picker position. */
export const paintIdAt = (index: number): GaragePaint => GARAGE_PAINTS[index] ?? 'orange';

/** The two drawing colours of a vehicle (see {@link paintIndex}). */
export function paintFor(vehicleId: string, colour?: string | null): readonly [string, string] {
  return (
    PAINTS[paintIndex(vehicleId, colour, readPaints()[vehicleId])] ?? PAINTS[0] ?? ['#ff8a3d', '#9c3b0e']
  );
}

/** Device paints to move to the account once: vehicles the account has no paint for, with a valid device paint. */
export function paintsToMove(
  vehicles: readonly { id: string; colour: string | null }[],
  saved: Readonly<Record<string, number>>,
): { id: string; colour: GaragePaint }[] {
  return vehicles.flatMap((v) => {
    const n = saved[v.id];
    return v.colour === null && validIndex(n) ? [{ id: v.id, colour: paintIdAt(n) }] : [];
  });
}

/** Paints saved on this device (before the account kept them), for {@link paintsToMove}. */
export const devicePaints = (): Record<string, number> => readPaints();

const BAY_KEY = 'md-garage-bay-v1';

/** The bay last opened on this device (simulation I14, 2026-11-29): a convenience only, never shared or required. */
export function rememberBay(vehicleId: string): void {
  try {
    globalThis.localStorage.setItem(BAY_KEY, vehicleId);
  } catch {
    // Private mode or full storage: the garage simply opens on the first bay.
  }
}

/** The remembered bay while that vehicle is still in the garage; null otherwise. */
export function rememberedBay(vehicleIds: readonly string[]): string | null {
  try {
    const id = globalThis.localStorage.getItem(BAY_KEY);
    return id !== null && vehicleIds.includes(id) ? id : null;
  } catch {
    return null;
  }
}

export function savePaint(vehicleId: string, index: number): void {
  try {
    globalThis.localStorage.setItem(PAINT_KEY, JSON.stringify({ ...readPaints(), [vehicleId]: index }));
  } catch {
    // Private mode or full storage: the look simply is not kept.
  }
}

/** Service interval in km, used only to scale the little ring (the real due km comes from the server). */
const RING_KM: Record<GarageVehicleDto['type'], number> = { '2W': 3000, '3W': 3000, '4W': 10_000 };

export type ServiceVital =
  | { kind: 'none' }
  | { kind: 'set'; kmLeft: number | null; daysLeft: number | null; tone: Tone; used: number };

export function serviceVital(v: GarageVehicleDto, now: Date): ServiceVital {
  const next = v.nextService;
  if (next === null || (next.dueKm === null && next.dueDate === null)) return { kind: 'none' };
  const kmLeft = next.dueKm === null ? null : next.dueKm - v.odometerKm;
  const daysLeft = next.dueDate === null ? null : daysUntil(next.dueDate, now);
  const tone: Tone =
    (kmLeft !== null && kmLeft <= 0) || (daysLeft !== null && daysLeft <= 0)
      ? 'due'
      : (kmLeft !== null && kmLeft <= 500) || (daysLeft !== null && daysLeft <= 15)
        ? 'soon'
        : 'ok';
  const used = kmLeft === null ? 1 : 1 - Math.min(1, Math.max(0, kmLeft) / RING_KM[v.type]);
  return { kind: 'set', kmLeft, daysLeft, tone, used };
}

export type PaperGroup = 'insurance' | 'puc';
const GROUP_KINDS: Record<PaperGroup, readonly PaperDto['kind'][]> = {
  insurance: ['insurance_tp', 'insurance_od'],
  puc: ['puc'],
};

export type PaperVital =
  { kind: 'add'; paper: PaperDto['kind'] } | { kind: 'na' } | { kind: 'set'; paper: PaperDto; tone: Tone };

/** The insurance or PUC tile: the paper of the group that runs out first, or "add date" when none has a date. */
export function paperVital(v: GarageVehicleDto, group: PaperGroup): PaperVital {
  const own = v.papers.filter((p) => GROUP_KINDS[group].includes(p.kind));
  if (own.length > 0 && own.every((p) => p.status === 'not_needed')) return { kind: 'na' };
  const dated = own
    .filter((p) => p.validUntil !== null && p.daysLeft !== null)
    .sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));
  const first = dated[0];
  if (!first) return { kind: 'add', paper: GROUP_KINDS[group][0] ?? 'puc' };
  const tone: Tone = first.status === 'due' ? 'due' : first.status === 'watch' ? 'soon' : 'ok';
  return { kind: 'set', paper: first, tone };
}

/** The saved paper of a kind (its id and version go back with an edit), if any. */
export function paperOfKind(v: GarageVehicleDto, kind: PaperDto['kind']): PaperDto | undefined {
  return v.papers.find((p) => p.kind === kind);
}

export interface RoadGroup {
  km: number;
  away: number;
  tone: Tone;
  /** `service` or part codes, in order. */
  subjects: string[];
}

function partTone(p: PartHealthDto | undefined): Tone {
  return p?.status === 'due' ? 'due' : p?.status === 'watch' ? 'soon' : 'ok';
}

/** The stops of the lit road, one per kilometre mark (a service and a part due together share a lamp). */
export function roadGroups(v: GarageVehicleDto, limit = 5): RoadGroup[] {
  const groups = new Map<number, RoadGroup>();
  for (const s of roadAhead(v, 12)) {
    const part = s.kind === 'part' ? v.parts.find((p) => p.code === s.subject) : undefined;
    const tone: Tone =
      s.away === 0 ? 'due' : s.kind === 'service' ? (s.away <= 500 ? 'soon' : 'ok') : partTone(part);
    const rank = { due: 0, soon: 1, ok: 2 } as const;
    const g = groups.get(s.km);
    if (g) {
      g.subjects.push(s.subject);
      if (rank[tone] < rank[g.tone]) g.tone = tone;
    } else groups.set(s.km, { km: s.km, away: s.away, tone, subjects: [s.subject] });
  }
  return [...groups.values()].sort((a, b) => a.km - b.km).slice(0, limit);
}

/** Position of a km mark on the road, in percent (the lit road runs from the left edge to the "you" lamp). */
export function roadPositions(odometerKm: number, kms: readonly number[]): (km: number) => number {
  const lo = Math.max(0, Math.min(odometerKm - 1500, ...kms));
  const hi = Math.max(odometerKm + 800, ...kms.filter((k) => k < odometerKm + 30_000));
  return (km) => Math.max(6, Math.min(94, 6 + ((km - lo) / (hi - lo || 1)) * 88));
}

/**
 * Lane (row) of every stop on the road so no two stop buttons overlap: stops go left to right and take the first lane
 * whose last stop ends before this one starts. `spans` are the stops' estimated label widths in percent of the road,
 * so close stops (3,100 / 3,500 / 4,000 km) drop to further lanes instead of printing over each other.
 */
export function roadLanes(positions: readonly number[], spans: readonly number[]): number[] {
  const gap = 1.5;
  const ends: number[] = [];
  return positions.map((pos, i) => {
    const half = (spans[i] ?? 0) / 2;
    const left = pos - half;
    let lane = ends.findIndex((end) => end + gap <= left);
    if (lane === -1) lane = ends.length;
    ends[lane] = pos + half;
    return lane;
  });
}

/** Top of the first lane (its lamp sits on the road), the gap between lanes and the room left under the last one. */
const LANE0_TOP = 70;
const LANE_GAP = 10;
const ROAD_FOOT = 8;

/**
 * Top (px) of every lane and the road's height from the stops' measured heights: a lane starts under the tallest stop
 * of the lane above, so wrapped (Hindi, three-line) labels never run into the next lane (UI state audit 2026-11-29).
 */
export function roadLaneTops(
  lanes: readonly number[],
  heights: readonly number[],
): { tops: number[]; height: number } {
  const deepest = Math.max(0, ...lanes);
  const tallest = Array.from({ length: deepest + 1 }, (_, lane) =>
    Math.max(0, ...heights.filter((_, i) => lanes[i] === lane)),
  );
  const tops = [LANE0_TOP];
  for (let lane = 1; lane <= deepest; lane += 1)
    tops.push((tops[lane - 1] ?? LANE0_TOP) + (tallest[lane - 1] ?? 0) + LANE_GAP);
  if (lanes.length === 0) return { tops, height: 120 };
  return { tops, height: (tops[deepest] ?? LANE0_TOP) + (tallest[deepest] ?? 0) + ROAD_FOOT };
}

export interface NextUp {
  /** `service` or a part code. */
  subject: string;
  tone: Tone;
  kmLeft: number | null;
  dueDate: string | null;
}

/** The one thing to do next: the most urgent service or part, else the nearest stop; null when nothing is planned. */
export function nextUp(v: GarageVehicleDto, now: Date): NextUp | null {
  const rank = { due: 0, soon: 1, ok: 2 } as const;
  const list: NextUp[] = [];
  const sv = serviceVital(v, now);
  if (sv.kind === 'set' && v.nextService) {
    list.push({
      subject: 'service',
      tone: sv.tone,
      kmLeft: sv.kmLeft,
      dueDate: v.nextService.dueDate,
    });
  }
  for (const p of v.parts) {
    if (p.status !== 'due' && p.status !== 'watch') continue;
    const km = p.replaceBy?.km ?? null;
    list.push({
      subject: p.code,
      tone: partTone(p),
      kmLeft: km === null ? null : km - v.odometerKm,
      dueDate: p.replaceBy?.date ?? null,
    });
  }
  return (
    list.sort(
      (a, b) =>
        rank[a.tone] - rank[b.tone] ||
        (a.kmLeft ?? Number.POSITIVE_INFINITY) - (b.kmLeft ?? Number.POSITIVE_INFINITY),
    )[0] ?? null
  );
}

/** Rough costs in Raipur, in rupees (a guide shown as "typical", never as a quote; admin-editable later, Q-GAR-COST). */
const TYPICAL: Record<GarageVehicleDto['type'], Record<string, number>> = {
  '2W': { oil: 450, service: 950, tyres: 1600, battery: 1300, brake: 350, filter: 200 },
  '3W': { oil: 600, service: 1400, tyres: 2200, battery: 3500, brake: 500, filter: 300 },
  '4W': { oil: 2200, service: 4500, tyres: 4300, battery: 5900, brake: 2800, filter: 600 },
};

export type JobGroup = 'oil' | 'service' | 'tyres' | 'battery' | 'brake' | 'filter' | 'other';

export function jobGroup(subject: string): JobGroup {
  if (subject === 'service') return 'service';
  if (subject.includes('oil') && !subject.includes('filter')) return 'oil';
  if (subject.includes('tyre')) return 'tyres';
  if (subject.includes('battery')) return 'battery';
  if (subject.includes('brake')) return 'brake';
  if (subject.includes('filter')) return 'filter';
  return 'other';
}

export function typicalCostRupees(type: GarageVehicleDto['type'], subject: string): number | null {
  return TYPICAL[type][jobGroup(subject)] ?? null;
}

/** Shop category slug for a job (tyres, batteries, oils...), or null when the job is for a workshop. */
export function shopCategory(subject: string): string | null {
  switch (jobGroup(subject)) {
    case 'tyres':
      return 'tyres';
    case 'battery':
      return 'batteries';
    case 'oil':
      return 'lubricants';
    case 'filter':
      return 'filters';
    case 'brake':
      return 'spare-parts';
    case 'service':
    case 'other':
      return null;
  }
}

/** `/shop?category=..&segment=..` for a job on this vehicle (the shop narrows by the vehicle's segment). */
export function shopHref(prefix: string, type: GarageVehicleDto['type'], category: string): string {
  const params = new URLSearchParams({ category, segment: SEGMENT_OF_VEHICLE_TYPE[type] });
  return `${prefix}/shop?${params.toString()}`;
}

/** What breaking the rule can cost, in rupees (Motor Vehicles Act first-offence figures the demo showed). */
export const FINE_RUPEES = { insurance: 2000, puc: 10_000, rc: 5000, licence: 5000 } as const;

export interface Spends {
  year: number;
  /** Paise per month of the current year. */
  months: number[];
  totalPaise: number;
  lastYearPaise: number;
  labourPaise: number;
  partsPaise: number;
  otherPaise: number;
}

/** This year's and last year's spends from the service log (the owner's and MechDost's entries together). */
export function spends(v: GarageVehicleDto, now: Date): Spends {
  const year = Number(todayIst(now).slice(0, 4));
  const months = Array.from({ length: 12 }, () => 0);
  let totalPaise = 0;
  let lastYearPaise = 0;
  let labourPaise = 0;
  let partsPaise = 0;
  for (const s of v.services) {
    const paise = s.totalPaise ?? 0;
    const y = Number(s.date.slice(0, 4));
    if (y === year - 1) lastYearPaise += paise;
    if (y !== year) continue;
    const m = Number(s.date.slice(5, 7)) - 1;
    months[m] = (months[m] ?? 0) + paise;
    totalPaise += paise;
    labourPaise += s.labourPaise ?? 0;
    partsPaise += s.partsPaise ?? 0;
  }
  return {
    year,
    months,
    totalPaise,
    lastYearPaise,
    labourPaise,
    partsPaise,
    otherPaise: Math.max(0, totalPaise - labourPaise - partsPaise),
  };
}

/**
 * This year's spend against last year's, or null when last year has nothing on record: "₹1,600 more than last year"
 * after a first entry compared against nothing (simulation B8, 2026-11-29). Negative = less than last year.
 */
export function spendDelta(s: Pick<Spends, 'totalPaise' | 'lastYearPaise'>): number | null {
  return s.lastYearPaise === 0 ? null : s.totalPaise - s.lastYearPaise;
}

/** The six set-up steps (the ring card): each is done or not. */
export function setupItems(v: GarageVehicleDto, now: Date): { key: string; done: boolean }[] {
  const dated = (kinds: readonly PaperDto['kind'][]) =>
    v.papers.some((p) => kinds.includes(p.kind) && p.validUntil !== null);
  const fresh =
    v.odometerUpdatedAt !== null &&
    Date.parse(todayIst(now)) - Date.parse(v.odometerUpdatedAt.slice(0, 10)) <= 31 * 86_400_000;
  return [
    { key: 'details', done: true },
    { key: 'km', done: fresh },
    { key: 'ins', done: dated(GROUP_KINDS.insurance) },
    { key: 'puc', done: dated(GROUP_KINDS.puc) },
    { key: 'rc', done: dated(['rc']) },
    { key: 'rem', done: v.reminderPrefs.inApp || v.reminderPrefs.push || v.reminderPrefs.email },
  ];
}

/**
 * The "update your km" card (founder 2026-11-30): while the monthly km reminder is open (not ticked off or snoozed),
 * the last reading, its IST date and how many days ago; null otherwise.
 */
export function kmPrompt(v: GarageVehicleDto): { km: number; on: string | null; days: number | null } | null {
  const r = v.reminders.find((x) => x.kind === 'km' && x.status === 'open');
  if (!r) return null;
  return {
    km: v.odometerKm,
    on: v.odometerUpdatedAt === null ? null : v.odometerUpdatedAt.slice(0, 10),
    days: r.whyValue,
  };
}

export type SetupStep = 'km' | 'papers' | 'reminders';

/**
 * The one-time set-up strip after parking a vehicle (simulation r2, 2026-11-30): the steps still to do (a km this
 * month, an insurance or PUC date, a reminder channel), empty once all are done or the owner dismissed it.
 */
export function setupStrip(v: GarageVehicleDto, now: Date, dismissed: boolean): SetupStep[] {
  if (dismissed) return [];
  const done = new Map(setupItems(v, now).map((i) => [i.key, i.done]));
  const out: SetupStep[] = [];
  if (done.get('km') !== true) out.push('km');
  if (done.get('ins') !== true && done.get('puc') !== true) out.push('papers');
  if (done.get('rem') !== true) out.push('reminders');
  return out;
}

const STRIP_KEY = 'md-garage-setup-strip-v1';

/** Vehicles whose set-up strip was dismissed on this device (no account column for it; a convenience only). */
export function stripDismissed(vehicleId: string): boolean {
  try {
    const raw: unknown = JSON.parse(globalThis.localStorage.getItem(STRIP_KEY) ?? '[]');
    return Array.isArray(raw) && raw.includes(vehicleId);
  } catch {
    return false;
  }
}

export function dismissStrip(vehicleId: string): void {
  try {
    const raw: unknown = JSON.parse(globalThis.localStorage.getItem(STRIP_KEY) ?? '[]');
    const list = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
    globalThis.localStorage.setItem(STRIP_KEY, JSON.stringify([...new Set([...list, vehicleId])].slice(-20)));
  } catch {
    // Private mode or full storage: the strip simply shows again next time.
  }
}

/** Brand and model names to pick from when parking a vehicle (Latin script on purpose: brands). */
export const POPULAR: Record<GarageVehicleDto['type'], Record<string, readonly string[]>> = {
  '2W': {
    Honda: ['Activa 6G', 'Shine 125', 'Unicorn', 'Dio'],
    Hero: ['Splendor Plus', 'Pleasure+', 'HF Deluxe', 'Destini 125'],
    TVS: ['Jupiter', 'Apache RTR 160', 'Ntorq 125', 'Raider 125'],
    Bajaj: ['Pulsar 150', 'Platina 110', 'Chetak'],
    'Royal Enfield': ['Classic 350', 'Bullet 350', 'Hunter 350'],
    Suzuki: ['Access 125', 'Burgman Street'],
    Yamaha: ['FZ-S', 'R15', 'Fascino 125'],
  },
  '3W': {
    Bajaj: ['RE Compact', 'Maxima'],
    Piaggio: ['Ape City', 'Ape Xtra'],
    Mahindra: ['Treo', 'Alfa'],
  },
  '4W': {
    'Maruti Suzuki': ['Swift', 'Wagon R', 'Baleno', 'Alto K10', 'Dzire', 'Ertiga'],
    Hyundai: ['i20', 'Creta', 'Grand i10', 'Venue'],
    Tata: ['Nexon', 'Punch', 'Tiago'],
    Mahindra: ['Bolero', 'Scorpio', 'XUV700'],
    Toyota: ['Innova Crysta', 'Glanza', 'Fortuner'],
    Kia: ['Sonet', 'Seltos', 'Carens'],
    Honda: ['City', 'Amaze', 'Elevate'],
    Renault: ['Kwid', 'Triber', 'Kiger'],
  },
};

/**
 * A paper's name inside an English sentence: "a valid third-party insurance", not "a valid Third-party insurance"
 * (simulation B10). Only a capital followed by a lowercase letter is lowered, so "PUC" and Hindi stay as they are.
 */
export function inSentence(name: string, locale: string): string {
  return locale === 'en' && /^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name;
}

export const DETAIL_TABS = ['parts', 'papers', 'reminders', 'ask'] as const;
export type DetailTab = (typeof DETAIL_TABS)[number];

/**
 * The detail tabs on show. "Ask" holds every AI tool and the AI consent (which names the AI provider and processing
 * outside India); it shows only while AI is on, never as a row of "switched off" tools (simulation B3, 2026-11-29;
 * decision: AI built but off).
 */
export function detailTabs(aiEnabled: boolean): DetailTab[] {
  return DETAIL_TABS.filter((id) => aiEnabled || id !== 'ask');
}

/** A km figure with Indian digit grouping ("12,450 km", "1,25,000 km"); Hindi says किमी. */
export function kmText(km: number, locale: string): string {
  return `${km.toLocaleString('en-IN')} ${locale === 'hi' ? 'किमी' : 'km'}`;
}

/** The fields the add/edit form holds for a vehicle (the plate is typed fresh: the screen only knows its last 4). */
export interface VehicleFormValues {
  type: GarageVehicleDto['type'];
  make: string;
  model: string;
  variant: string | null;
  year: number | null;
  fuel: VehicleFuel;
  bodyStyle: BodyStyle | null;
}

export type VehicleEditPatch = Partial<Omit<VehicleFormValues, 'variant'>> & {
  variant?: string | null;
  registration?: string;
  /** The paint, kept on the account (founder 2026-11-30). */
  colour?: GaragePaint;
  /** Hide the one-time "Finish setting up" strip on the account (2026-11-30). */
  setupStripHidden?: true;
};

/**
 * What an edit sends: only the fields that changed, the plate only when typed (normalised upper case, no spaces), and
 * a body style only for a two-wheeler (the server drops it when the type changes away from 2W).
 */
export function vehiclePatch(
  from: VehicleFormValues,
  to: VehicleFormValues & { registration: string },
): VehicleEditPatch {
  const out: VehicleEditPatch = {};
  if (to.type !== from.type) out.type = to.type;
  if (to.make !== from.make) out.make = to.make;
  if (to.model !== from.model) out.model = to.model;
  if ((to.variant ?? null) !== (from.variant ?? null)) out.variant = to.variant;
  if (to.year !== from.year) out.year = to.year;
  if (to.fuel !== from.fuel) out.fuel = to.fuel;
  if (to.type === '2W' && to.bodyStyle !== from.bodyStyle) out.bodyStyle = to.bodyStyle;
  const plate = to.registration.replace(/\s+/g, '').toUpperCase();
  if (plate !== '') out.registration = plate;
  return out;
}
