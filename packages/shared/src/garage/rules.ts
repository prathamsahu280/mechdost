/**
 * My Garage rules (design 2026-11-29, `docs/research/my-garage-parts-health.md` §§ 2-4). Pure functions: no clock,
 * no database. Dates are ISO `YYYY-MM-DD` strings in IST (the caller converts); "today" is always passed in.
 * The same functions run on the server (read model, reminder sweep) and in the browser (preview), so the number a
 * person sees is the number the sweep used. This is a guide based on the checks recorded, not a diagnosis.
 */
import {
  BUCKET_LIFE_PCT,
  FRESH_DAYS,
  ODOMETER_SUSPECT_MIN_JUMP_KM,
  ODOMETER_SUSPECT_PACE_FACTOR,
  PAPER_LEAD_DAYS,
  PART_REMINDER_DAYS,
  PART_REMINDER_KM,
  PART_STATUS_GOOD_MIN,
  PART_STATUS_WATCH_MIN,
  PART_WEIGHTS,
  SCORE_MIN_COMPONENTS,
  SCORE_PARTS_MIN_COVERAGE,
  SCORE_SAFETY_CAP,
  SCORE_SAFETY_CAP_LIFE_PCT,
  SCORE_WEIGHTS,
  SERVICE_ON_TIME_DAYS,
  SERVICE_ON_TIME_KM,
  SERVICE_REMINDER_DAYS,
  SERVICE_REMINDER_KM,
  STALE_DAYS,
  guessBodyStyle,
  type ConditionBucket,
  type GarageSegment,
  type MeasureUnit,
  type PartConfidence,
  type PaperKind,
  type PaperStatus,
  type PartFreshness,
  type PartStatus,
  type ReminderKind,
  type ReminderStatus,
  KM_UPDATE_DAYS,
} from './codes';

const DAY_MS = 86_400_000;
const DAYS_PER_MONTH = 30.4375;

// ── Dates (ISO strings, UTC arithmetic so a day is always a day) ─────────────────────────────────────────────────

function epochDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / DAY_MS);
}

function fromEpochDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return epochDay(to) - epochDay(from);
}

export function addDays(iso: string, days: number): string {
  return fromEpochDay(epochDay(iso) + Math.round(days));
}

/** Calendar months, clamped to the last day of a short month (31 Aug + 6 months = 28/29 Feb). */
export function addMonths(iso: string, months: number): string {
  const whole = Math.trunc(months);
  const [y, m, d] = iso.split('-').map(Number);
  const total = (y ?? 1970) * 12 + ((m ?? 1) - 1) + whole;
  const year = Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const base = `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(Math.min(d ?? 1, lastDay)).padStart(2, '0')}`;
  return addDays(base, (months - whole) * DAYS_PER_MONTH);
}

const clamp = (v: number, lo = 0, hi = 100): number => Math.min(hi, Math.max(lo, v));

// ── Parts ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The numbers of one catalogue row the rules need (admin-editable in `garage_parts`). */
export interface PartSpec {
  code: string;
  kmInterval: number | null;
  monthInterval: number | null;
  /** Multiplier on both intervals for severe use (Indian dust, stop-go, commercial). */
  severeFactor: number;
  unit: MeasureUnit;
  newValue: number | null;
  limitValue: number | null;
  warnValue: number | null;
  safetyCritical: boolean;
}

/** The latest check of a part: life left at that moment, where and when. */
export interface PartCheckPoint {
  lifeLeftPct: number;
  odometerKm: number | null;
  /** IST date of the check. */
  checkedOn: string;
}

// ── Per-model interval overrides ─────────────────────────────────────────────────────────────────────────────────

/**
 * A maker's own interval for one model, which beats the segment default of `garage_parts` (for example the Royal
 * Enfield Classic 350 changes engine oil every 10,000 km or 12 months). A null interval keeps the catalogue's value.
 * `makeKey` / `modelKey` are `overrideKey` of the spelling; a null year bound is open on that side.
 */
export interface PartOverride {
  code: string;
  makeKey: string;
  modelKey: string;
  yearFrom: number | null;
  yearTo: number | null;
  kmInterval: number | null;
  monthInterval: number | null;
  confidence: PartConfidence;
}

/** One spelling-proof key for a make or model: lower case, letters and digits only ("Classic-350" = "classic 350"). */
export function overrideKey(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

const yearRange = (o: Pick<PartOverride, 'yearFrom' | 'yearTo'>): boolean =>
  o.yearFrom !== null || o.yearTo !== null;

/**
 * The override that applies to each part of one vehicle: same make and model, and the vehicle's year inside the
 * range (a vehicle with no year matches only open ranges). A bounded range beats an open one for the same part.
 */
export function pickPartOverrides(
  overrides: readonly PartOverride[],
  vehicle: { make: string; model: string; year: number | null },
): Map<string, PartOverride> {
  const makeKey = overrideKey(vehicle.make);
  const modelKey = overrideKey(vehicle.model);
  const out = new Map<string, PartOverride>();
  for (const o of overrides) {
    if (o.makeKey !== makeKey || o.modelKey !== modelKey) continue;
    if (yearRange(o)) {
      if (vehicle.year === null) continue;
      if (o.yearFrom !== null && vehicle.year < o.yearFrom) continue;
      if (o.yearTo !== null && vehicle.year > o.yearTo) continue;
    }
    const held = out.get(o.code);
    if (!held || (yearRange(o) && !yearRange(held))) out.set(o.code, o);
  }
  return out;
}

/** The part's intervals with the override's stated ones in place. */
export function applyPartOverride(spec: PartSpec, o: PartOverride): PartSpec {
  return {
    ...spec,
    kmInterval: o.kmInterval ?? spec.kmInterval,
    monthInterval: o.monthInterval ?? spec.monthInterval,
  };
}

const IMPORTANT_PARTS: ReadonlySet<string> = new Set([
  'battery_12v',
  'drive_chain',
  'cvt_belt',
  'timing_belt',
]);

/** Criticality weight inside the Parts score: safety 3, important 1.5, other 1. */
export function partWeight(spec: Pick<PartSpec, 'code' | 'safetyCritical'>): number {
  if (spec.safetyCritical) return PART_WEIGHTS.safety;
  return IMPORTANT_PARTS.has(spec.code) ? PART_WEIGHTS.important : PART_WEIGHTS.other;
}

/** Life left (0-100) from a measured number, or null for a bucket-only part. */
export function lifeFromMeasurement(spec: PartSpec, value: number): number | null {
  if (spec.unit === 'bucket') return null;
  if (spec.unit === 'percent_soh') return Math.round(clamp(value));
  const { newValue, limitValue } = spec;
  if (newValue === null || limitValue === null || newValue === limitValue) return null;
  // Works whichever way the number moves: tread falls from new to limit, slack and water rise from new to limit.
  return Math.round(clamp(((value - limitValue) / (newValue - limitValue)) * 100));
}

export function lifeFromBucket(bucket: ConditionBucket): number {
  return BUCKET_LIFE_PCT[bucket];
}

function intervals(spec: PartSpec, severe: boolean): { km: number | null; months: number | null } {
  const f = severe ? spec.severeFactor : 1;
  return {
    km: spec.kmInterval === null ? null : spec.kmInterval * f,
    months: spec.monthInterval === null ? null : spec.monthInterval * f,
  };
}

/** Life left now: life at the check minus the share of the interval used since (km or months, whichever first). */
export function partLifeLeft(
  spec: PartSpec,
  check: PartCheckPoint,
  now: { odometerKm: number | null; today: string },
  severe = false,
): number {
  const { km, months } = intervals(spec, severe);
  const dKm =
    km !== null && km > 0 && check.odometerKm !== null && now.odometerKm !== null
      ? Math.max(0, now.odometerKm - check.odometerKm) / km
      : 0;
  const dTime =
    months !== null && months > 0
      ? Math.max(0, daysBetween(check.checkedOn, now.today)) / DAYS_PER_MONTH / months
      : 0;
  return Math.round(clamp(check.lifeLeftPct - 100 * Math.max(dKm, dTime)));
}

/** Where life reaches zero: a recommendation window, never a failure promise. */
export function replaceBy(
  spec: PartSpec,
  check: PartCheckPoint,
  severe = false,
): { km: number | null; date: string | null } {
  const { km, months } = intervals(spec, severe);
  const share = check.lifeLeftPct / 100;
  return {
    km: km !== null && check.odometerKm !== null ? Math.round(check.odometerKm + share * km) : null,
    date: months !== null ? addMonths(check.checkedOn, share * months) : null,
  };
}

export function partFreshness(checkedOn: string, today: string): PartFreshness {
  const age = daysBetween(checkedOn, today);
  if (age <= FRESH_DAYS) return 'checked';
  return age <= STALE_DAYS ? 'estimated' : 'needs_check';
}

/**
 * Good >= 60, Watch 30-59, Due < 30. Never a number for an unchecked part; a safety part whose last check is
 * older than the stale limit is never Good (safety wording rule).
 */
export function partStatus(
  spec: Pick<PartSpec, 'safetyCritical'>,
  lifeLeft: number | null,
  checkedOn: string | null,
  today: string,
): PartStatus {
  if (lifeLeft === null || checkedOn === null) return 'not_checked';
  if (lifeLeft < PART_STATUS_WATCH_MIN) return 'due';
  if (lifeLeft < PART_STATUS_GOOD_MIN) return 'watch';
  if (spec.safetyCritical && partFreshness(checkedOn, today) === 'needs_check') return 'watch';
  return 'good';
}

// ── Papers ───────────────────────────────────────────────────────────────────────────────────────────────────────

export interface PaperStatusResult {
  status: PaperStatus;
  daysLeft: number | null;
}

/** Due = expired (the printed valid-until date has passed), Watch = inside the lead window, Good otherwise. */
export function paperStatus(
  kind: PaperKind,
  validUntil: string | null,
  today: string,
  opts: { notNeeded?: boolean; leadDays?: readonly number[] } = {},
): PaperStatusResult {
  if (opts.notNeeded) return { status: 'not_needed', daysLeft: null };
  if (validUntil === null) return { status: 'add', daysLeft: null };
  const daysLeft = daysBetween(today, validUntil);
  const window = Math.max(...(opts.leadDays ?? PAPER_LEAD_DAYS[kind]));
  if (daysLeft < 0) return { status: 'due', daysLeft };
  return { status: daysLeft <= window ? 'watch' : 'good', daysLeft };
}

/**
 * The reminder step a paper is in: the smallest lead day that still covers the days left (30, 7, 1), 0 once
 * expired, null while it is out of every window. It is part of the dedupe key, so each step sends once.
 */
export function leadBucket(leads: readonly number[], daysLeft: number): number | null {
  if (daysLeft < 0) return 0;
  const covering = leads.filter((l) => l >= daysLeft).sort((a, b) => a - b);
  return covering[0] ?? null;
}

// ── Health score ─────────────────────────────────────────────────────────────────────────────────────────────────

export type ScoreComponentReason = 'not_checked' | 'not_enough_checked' | 'no_papers' | 'no_history';

export interface ScoreComponent {
  value: number | null;
  reason: ScoreComponentReason | null;
  /** Base weight (founder rule); renormalised openly when a component is missing. */
  weight: number;
}

export interface HealthScore {
  total: number | null;
  reason: 'add_more' | null;
  parts: ScoreComponent;
  papers: ScoreComponent;
  servicing: ScoreComponent;
  capped: boolean;
  capReason: 'safety_part' | null;
  basis: { partsChecked: number; partsTotal: number; papersRecorded: number; papersTotal: number };
}

export interface HealthScoreInput {
  /** Every catalogue part of the vehicle; `lifeLeft` null = never checked (left out, never counted as 0). */
  parts: readonly { weight: number; lifeLeft: number | null; safetyCritical: boolean }[];
  papers: readonly PaperStatus[];
  /** Services that fell due in the last 12 months and how many were on time. */
  servicing: { due: number; onTime: number };
}

const round1 = (v: number): number => Math.round(v * 10) / 10;
const PAPER_SCORE: Partial<Record<PaperStatus, number>> = { due: 0, watch: 60, good: 100 };

export function healthScore(input: HealthScoreInput): HealthScore {
  const checked = input.parts.filter((p) => p.lifeLeft !== null);
  const totalWeight = input.parts.reduce((s, p) => s + p.weight, 0);
  const checkedWeight = checked.reduce((s, p) => s + p.weight, 0);

  const parts: ScoreComponent = { value: null, reason: null, weight: SCORE_WEIGHTS.parts };
  if (checked.length === 0) parts.reason = 'not_checked';
  else if (checkedWeight < SCORE_PARTS_MIN_COVERAGE * totalWeight) parts.reason = 'not_enough_checked';
  else parts.value = round1(checked.reduce((s, p) => s + p.weight * (p.lifeLeft ?? 0), 0) / checkedWeight);

  // Papers = the mean of every paper the vehicle should have (design spec: insurance, PUC, RC, road tax): one not
  // added yet counts 0 once any paper is added (simulation B10: two good papers read 100 with RC and road tax
  // missing); with none added Papers is left out. "Not needed" is never counted.
  const scored = input.papers.flatMap((s) => {
    const v = PAPER_SCORE[s];
    return v === undefined ? [] : [v];
  });
  const counted = input.papers.filter((s) => s !== 'not_needed').length;
  const papers: ScoreComponent = {
    value:
      scored.length > 0 ? round1(scored.reduce((a, b) => a + b, 0) / Math.max(counted, scored.length)) : null,
    reason: scored.length > 0 ? null : 'no_papers',
    weight: SCORE_WEIGHTS.papers,
  };

  const servicing: ScoreComponent =
    input.servicing.due >= 1
      ? {
          value: round1((100 * input.servicing.onTime) / input.servicing.due),
          reason: null,
          weight: SCORE_WEIGHTS.servicing,
        }
      : { value: null, reason: 'no_history', weight: SCORE_WEIGHTS.servicing };

  const present = [parts, papers, servicing].filter((c) => c.value !== null);
  const basis = {
    partsChecked: checked.length,
    partsTotal: input.parts.length,
    papersRecorded: scored.length,
    papersTotal: input.papers.filter((s) => s !== 'not_needed').length,
  };
  if (present.length < SCORE_MIN_COMPONENTS) {
    return {
      total: null,
      reason: 'add_more',
      parts,
      papers,
      servicing,
      capped: false,
      capReason: null,
      basis,
    };
  }
  const weightSum = present.reduce((s, c) => s + c.weight, 0);
  const raw = present.reduce((s, c) => s + c.weight * (c.value ?? 0), 0) / weightSum;
  const weakest = checked.some((p) => p.safetyCritical && (p.lifeLeft ?? 100) <= SCORE_SAFETY_CAP_LIFE_PCT);
  const rounded = Math.round(raw);
  const capped = weakest && rounded > SCORE_SAFETY_CAP;
  return {
    total: capped ? SCORE_SAFETY_CAP : rounded,
    reason: null,
    parts,
    papers,
    servicing,
    capped,
    capReason: capped ? 'safety_part' : null,
    basis,
  };
}

// ── Odometer trend and servicing ─────────────────────────────────────────────────────────────────────────────────

const TREND_MIN_SPAN_DAYS = 14;

/** Average km per month between the first and last odometer reading (null when there is too little to say). */
export function kmPerMonth(readings: readonly { km: number; readOn: string }[]): number | null {
  if (readings.length < 2) return null;
  const sorted = [...readings].sort((a, b) =>
    a.readOn < b.readOn ? -1 : a.readOn > b.readOn ? 1 : a.km - b.km,
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return null;
  const days = daysBetween(first.readOn, last.readOn);
  const km = last.km - first.km;
  if (days < TREND_MIN_SPAN_DAYS || km < 0) return null;
  return Math.round(km / (days / DAYS_PER_MONTH));
}

/**
 * Servicing score input: of the services that fell due in the last 12 months, how many were done on time (within
 * the grace window of the interval; earlier is fine). A service that fell due and was never followed up counts as
 * late once its grace has passed, however long ago it fell due; one still inside its grace is not counted yet.
 */
export function servicingCompliance(
  services: readonly { on: string; km: number | null }[],
  interval: { km: number; months: number },
  today: string,
): { due: number; onTime: number } {
  const sorted = [...services].sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0));
  const windowStart = addDays(today, -365);
  let due = 0;
  let onTime = 0;
  sorted.forEach((prev, i) => {
    const next = sorted[i + 1];
    const dueDate = addMonths(prev.on, interval.months);
    if (dueDate > today) return;
    const graceEnd = addDays(dueDate, SERVICE_ON_TIME_DAYS);
    if (next === undefined) {
      if (graceEnd < today) due += 1;
      return;
    }
    if (dueDate < windowStart) return;
    due += 1;
    const dueKm = prev.km === null ? null : prev.km + interval.km;
    if (next.on <= graceEnd || (dueKm !== null && next.km !== null && next.km <= dueKm + SERVICE_ON_TIME_KM))
      onTime += 1;
  });
  return { due, onTime };
}

/** True when a reading jumps further above the last trusted one than a plausible month of driving. */
export function isSuspectOdometerJump(i: {
  lastKm: number | null;
  km: number;
  paceKmPer30Days: number;
}): boolean {
  if (i.lastKm === null) return false;
  const allowed = Math.max(ODOMETER_SUSPECT_MIN_JUMP_KM, ODOMETER_SUSPECT_PACE_FACTOR * i.paceKmPer30Days);
  return i.km - i.lastKm > allowed;
}

export interface NextServiceInput {
  lastServiceKm: number | null;
  lastServiceOn: string | null;
  odometerKm: number | null;
  kmPerMonth: number | null;
  serviceKm: number;
  serviceMonths: number;
  today: string;
}

export interface NextService {
  dueKm: number | null;
  dueDate: string | null;
  status: ReminderStatus;
}

/** Next service: km interval from the last service km, time interval from its date; the nearer date wins. */
export function nextServiceDue(i: NextServiceInput): NextService | null {
  if (i.lastServiceKm === null && i.lastServiceOn === null) return null;
  const dueKm = i.lastServiceKm === null ? null : i.lastServiceKm + i.serviceKm;
  const dates: string[] = [];
  if (i.lastServiceOn !== null) dates.push(addMonths(i.lastServiceOn, i.serviceMonths));
  if (dueKm !== null && i.odometerKm !== null && i.kmPerMonth !== null && i.kmPerMonth > 0) {
    const remaining = Math.max(0, dueKm - i.odometerKm);
    dates.push(addDays(i.today, (remaining / i.kmPerMonth) * DAYS_PER_MONTH));
  }
  const dueDate = dates.length > 0 ? ([...dates].sort()[0] ?? null) : null;
  const kmLeft = dueKm !== null && i.odometerKm !== null ? dueKm - i.odometerKm : null;
  const daysLeft = dueDate === null ? null : daysBetween(i.today, dueDate);
  let status: ReminderStatus = 'upcoming';
  if ((kmLeft !== null && kmLeft < 0) || (daysLeft !== null && daysLeft < 0)) status = 'overdue';
  else if (
    (kmLeft !== null && kmLeft <= SERVICE_REMINDER_KM) ||
    (daysLeft !== null && daysLeft <= SERVICE_REMINDER_DAYS)
  )
    status = 'due';
  return { dueKm, dueDate, status };
}

// ── Reminders ────────────────────────────────────────────────────────────────────────────────────────────────────

export interface ReminderItem {
  /** Stable per vehicle: `paper:puc`, `part:engine_oil`, `service:next`; the owner's tick-off and snooze key. */
  key: string;
  kind: ReminderKind;
  /** What the dedupe key is built on (paper kind, part code, due km of the next service). */
  refCode: string;
  status: ReminderStatus;
  /** Paper lead step (30, 7, 1, 0 once expired); null for parts and service. */
  lead: number | null;
  dueDate: string | null;
  /** Why this reminder exists: shown next to it and used as template parameters. */
  why: Record<string, string | number>;
}

export interface GarageRemindersInput {
  today: string;
  papers: readonly {
    kind: PaperKind;
    validUntil: string | null;
    notNeeded: boolean;
    leadDays?: readonly number[];
  }[];
  parts: readonly { spec: PartSpec; check: PartCheckPoint | null; severe: boolean }[];
  odometerKm: number | null;
  service: {
    lastServiceKm: number | null;
    lastServiceOn: string | null;
    serviceKm: number;
    serviceMonths: number;
    kmPerMonth: number | null;
  } | null;
  /** IST date of the newest odometer reading (any source); null or absent = never recorded (no km reminder). */
  lastReadingOn?: string | null;
}

export function garageReminders(i: GarageRemindersInput): ReminderItem[] {
  const out: ReminderItem[] = [];

  for (const p of i.papers) {
    const leads = p.leadDays ?? PAPER_LEAD_DAYS[p.kind];
    const r = paperStatus(p.kind, p.validUntil, i.today, { notNeeded: p.notNeeded, leadDays: leads });
    if (r.daysLeft === null || (r.status !== 'due' && r.status !== 'watch')) continue;
    out.push({
      key: `paper:${p.kind}`,
      kind: 'paper',
      refCode: p.kind,
      status: r.status === 'due' ? 'overdue' : 'due',
      lead: leadBucket(leads, r.daysLeft),
      dueDate: p.validUntil,
      why: { kind: p.kind, validUntil: p.validUntil ?? '', daysLeft: r.daysLeft },
    });
  }

  for (const { spec, check, severe } of i.parts) {
    if (check === null) continue;
    const life = partLifeLeft(spec, check, { odometerKm: i.odometerKm, today: i.today }, severe);
    const rb = replaceBy(spec, check, severe);
    const kmLeft = rb.km !== null && i.odometerKm !== null ? rb.km - i.odometerKm : null;
    const daysLeft = rb.date !== null ? daysBetween(i.today, rb.date) : null;
    const near =
      life < PART_STATUS_WATCH_MIN ||
      (kmLeft !== null && kmLeft <= PART_REMINDER_KM) ||
      (daysLeft !== null && daysLeft <= PART_REMINDER_DAYS);
    if (!near) continue;
    const overdue = life <= 0 || (kmLeft !== null && kmLeft < 0) || (daysLeft !== null && daysLeft < 0);
    out.push({
      key: `part:${spec.code}`,
      kind: 'part',
      refCode: spec.code,
      status: overdue ? 'overdue' : 'due',
      lead: null,
      dueDate: rb.date,
      why: {
        code: spec.code,
        lifeLeftPct: life,
        ...(kmLeft === null ? {} : { kmLeft }),
        ...(daysLeft === null ? {} : { daysLeft }),
      },
    });
  }

  if (i.service) {
    const next = nextServiceDue({ ...i.service, odometerKm: i.odometerKm, today: i.today });
    if (next && next.status !== 'upcoming') {
      out.push({
        key: 'service:next',
        kind: 'service',
        refCode: String(next.dueKm ?? next.dueDate ?? 'next'),
        status: next.status,
        lead: null,
        dueDate: next.dueDate,
        why: {
          ...(next.dueKm === null ? {} : { dueKm: next.dueKm }),
          ...(next.dueDate === null ? {} : { dueDate: next.dueDate }),
        },
      });
    }
  }

  // Monthly "update your km" (founder 2026-11-30): a vehicle with a reading that is KM_UPDATE_DAYS old. The refCode is
  // the IST month, so the send dedupe and the owner's tick-off both last one calendar month.
  if (i.lastReadingOn) {
    const daysSince = daysBetween(i.lastReadingOn, i.today);
    if (daysSince >= KM_UPDATE_DAYS)
      out.push({
        key: 'km:update',
        kind: 'km',
        refCode: i.today.slice(0, 7),
        status: 'due',
        lead: null,
        dueDate: null,
        why: {
          ...(i.odometerKm === null ? {} : { lastKm: i.odometerKm }),
          lastReadOn: i.lastReadingOn,
          daysSince,
        },
      });
  }
  return out;
}

// ── Catalogue segment ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Which parts catalogue a vehicle uses: electric first, then 3-wheeler, car, and scooter or motorcycle. A two-wheeler
 * without a saved body style is guessed from its model name (simulation B7, 2026-11-29: an Activa got a drive chain and a
 * clutch cable); with no model either it is a motorcycle.
 */
export function garageSegment(
  type: '2W' | '3W' | '4W',
  fuel: string,
  bodyStyle: 'motorcycle' | 'scooter' | null,
  model?: string,
): GarageSegment {
  if (fuel === 'electric') {
    if (type === '4W') return 'ev_4w';
    return type === '2W' ? 'ev_2w' : '3w';
  }
  if (type === '3W') return '3w';
  if (type === '4W') return 'car';
  const style = bodyStyle ?? (model === undefined ? 'motorcycle' : guessBodyStyle(model));
  return style === 'scooter' ? '2w_scooter' : '2w_motorcycle';
}

/** Service interval fallback (km, months) when the catalogue has no engine-oil row for the segment. */
export const SERVICE_INTERVAL_FALLBACK: Record<GarageSegment, { km: number; months: number }> = {
  '2w_motorcycle': { km: 4000, months: 6 },
  '2w_scooter': { km: 4000, months: 6 },
  car: { km: 10000, months: 12 },
  '3w': { km: 3000, months: 3 },
  ev_2w: { km: 6000, months: 12 },
  ev_4w: { km: 10000, months: 12 },
};
