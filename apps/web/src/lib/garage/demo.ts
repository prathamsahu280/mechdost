import type { DemoVehicle } from '@/demo/session-state';
import type {
  GarageVehicleDto,
  HealthScoreDto,
  PaperDto,
  PaperKind,
  PartHealthDto,
  PartStatus,
  ReminderDto,
  ReminderPrefsDto,
  ServiceLogDto,
} from './types';

/**
 * Sample garage data for the demo (no API): a scooter and a car template, shaped to each saved demo vehicle so the
 * page, the empty state and the limit all follow the account's real vehicle list. Sample only, never sent anywhere.
 */
const DAY_MS = 86_400_000;

const dateAt = (now: Date, offsetDays: number) =>
  new Date(now.getTime() + offsetDays * DAY_MS).toISOString().slice(0, 10);
const spread = (id: string) => id.split('').reduce((n, c) => n + c.charCodeAt(0), 0) % 5;

/** Names of the sample workshops and issuers, in both languages (rule 10: no English names on /hi). */
interface Names {
  clinic: string;
  bike: string;
  insurer: string;
  pucCentre: string;
  rto: string;
}
const NAMES: Record<'en' | 'hi', Names> = {
  en: {
    clinic: 'Telibandha Car Clinic',
    bike: 'Raipur Bike Point',
    insurer: 'ICICI Lombard',
    pucCentre: 'Raipur PUC Centre',
    rto: 'RTO Raipur',
  },
  hi: {
    clinic: 'तेलीबांधा कार क्लिनिक',
    bike: 'रायपुर बाइक पॉइंट',
    insurer: 'आईसीआईसीआई लोम्बार्ड',
    pucCentre: 'रायपुर पीयूसी केंद्र',
    rto: 'आरटीओ रायपुर',
  },
};

interface PartSeed {
  code: string;
  safety: boolean;
  /** Life left in %, null = not checked yet. */
  life: number | null;
  measure?: { value: number; unit: 'mm' | 'v' | 'pct'; limit: number | null };
  replaceKm?: number;
  checkedDaysAgo?: number;
  by?: 'owner' | 'workshop';
}

const statusOf = (life: number | null): PartStatus =>
  life === null ? 'not_checked' : life >= 60 ? 'good' : life >= 30 ? 'watch' : 'due';

const SCOOTER_PARTS: PartSeed[] = [
  { code: 'engine_oil', safety: false, life: 22, replaceKm: 19_000, checkedDaysAgo: 12, by: 'workshop' },
  {
    code: 'brake_pads_front',
    safety: true,
    life: 34,
    measure: { value: 2.6, unit: 'mm', limit: 1.5 },
    checkedDaysAgo: 12,
    by: 'workshop',
  },
  {
    code: 'brake_pads_rear',
    safety: true,
    life: 66,
    measure: { value: 3.4, unit: 'mm', limit: 1.5 },
    checkedDaysAgo: 12,
    by: 'workshop',
  },
  {
    code: 'tyre_front',
    safety: true,
    life: 71,
    measure: { value: 3.8, unit: 'mm', limit: 1.6 },
    checkedDaysAgo: 40,
    by: 'owner',
  },
  {
    code: 'tyre_rear',
    safety: true,
    life: 52,
    measure: { value: 2.9, unit: 'mm', limit: 1.6 },
    checkedDaysAgo: 40,
    by: 'owner',
  },
  {
    code: 'battery',
    safety: false,
    life: 78,
    measure: { value: 12.6, unit: 'v', limit: 11.8 },
    checkedDaysAgo: 12,
    by: 'workshop',
  },
  { code: 'air_filter', safety: false, life: 58, checkedDaysAgo: 90, by: 'owner' },
  { code: 'spark_plug', safety: false, life: null },
  { code: 'drive_belt', safety: false, life: null },
];

const CAR_PARTS: PartSeed[] = [
  { code: 'engine_oil', safety: false, life: 47, replaceKm: 41_500, checkedDaysAgo: 20, by: 'workshop' },
  { code: 'oil_filter', safety: false, life: 47, checkedDaysAgo: 20, by: 'workshop' },
  {
    code: 'brake_pads_front',
    safety: true,
    life: 8,
    measure: { value: 3.1, unit: 'mm', limit: 3 },
    checkedDaysAgo: 20,
    by: 'workshop',
  },
  {
    code: 'brake_pads_rear',
    safety: true,
    life: 62,
    measure: { value: 6.2, unit: 'mm', limit: 3 },
    checkedDaysAgo: 20,
    by: 'workshop',
  },
  {
    code: 'tyres',
    safety: true,
    life: 55,
    measure: { value: 4.4, unit: 'mm', limit: 1.6 },
    checkedDaysAgo: 20,
    by: 'workshop',
  },
  {
    code: 'battery',
    safety: false,
    life: 81,
    measure: { value: 12.5, unit: 'v', limit: 11.8 },
    checkedDaysAgo: 20,
    by: 'workshop',
  },
  { code: 'air_filter', safety: false, life: 70, checkedDaysAgo: 110, by: 'owner' },
  { code: 'wiper_blades', safety: false, life: 28, checkedDaysAgo: 110, by: 'owner' },
  { code: 'coolant', safety: false, life: null },
  { code: 'wheel_alignment', safety: false, life: null },
];

function buildParts(seeds: PartSeed[], now: Date, odometerKm: number, n: Names): PartHealthDto[] {
  return seeds.map((s) => ({
    code: s.code,
    name: '',
    safetyCritical: s.safety,
    status: statusOf(s.life),
    lifeLeftPct: s.life,
    measurement: s.measure ?? null,
    replaceBy:
      s.life === null
        ? null
        : { km: s.replaceKm ?? Math.round((odometerKm + s.life * 60) / 100) * 100, date: null },
    lastCheckedAt: s.checkedDaysAgo === undefined ? null : dateAt(now, -s.checkedDaysAgo),
    source: s.checkedDaysAgo === undefined ? null : (s.by ?? 'owner'),
    workshopName: s.by === 'workshop' ? n.clinic : null,
    flagged: false,
    checkId: s.checkedDaysAgo === undefined ? null : `check-${s.code}`,
  }));
}

export function paperStatus(daysLeft: number | null, lead: number): 'due' | 'watch' | 'good' {
  if (daysLeft === null || daysLeft < 0) return 'due';
  return daysLeft <= lead ? 'watch' : 'good';
}

function paper(
  now: Date,
  kind: PaperKind,
  days: number | null,
  lead: number,
  extra: Partial<PaperDto> = {},
): PaperDto {
  if (days === null) {
    return {
      id: null,
      version: null,
      kind,
      status: 'add',
      validUntil: null,
      daysLeft: null,
      issuer: null,
      last4: null,
      facts: [],
      hasCopy: false,
      ...extra,
    };
  }
  return {
    id: null,
    version: null,
    kind,
    status: paperStatus(days, lead),
    validUntil: dateAt(now, days),
    daysLeft: days,
    issuer: null,
    last4: null,
    facts: [],
    hasCopy: false,
    ...extra,
  };
}

function buildPapers(now: Date, type: DemoVehicle['type'], k: number, n: Names): PaperDto[] {
  const car = type !== '2W';
  return [
    paper(now, 'insurance_tp', 14 + k * 3, 30, {
      issuer: n.insurer,
      last4: '4821',
      hasCopy: true,
      facts: [
        { code: 'cover', value: 'comprehensive' },
        { code: 'insured_value', value: car ? '₹4,85,000' : '₹62,000' },
        { code: 'ncb_pct', value: '35%' },
      ],
    }),
    paper(now, 'puc', car ? 140 : -12, 15, { issuer: n.pucCentre, last4: '7730' }),
    paper(now, 'rc', 1900, 90, {
      issuer: n.rto,
      last4: '2201',
      facts: [{ code: 'fuel', value: car ? 'diesel' : 'petrol' }],
    }),
    paper(now, 'road_tax', 2400, 15),
    paper(now, 'licence', null, 90),
  ];
}

function buildServices(now: Date, odometerKm: number, n: Names): ServiceLogDto[] {
  return [
    {
      id: 'svc-1',
      date: dateAt(now, -12),
      km: Math.max(0, odometerKm - 410),
      workshopName: n.clinic,
      source: 'mechdost',
      code: 'SR-RPR-2026-4Q7M2X',
      totalPaise: 189_900,
      labourPaise: 64_900,
      partsPaise: 125_000,
      items: ['engine_oil', 'brake_pads_front', 'battery'],
      note: null,
      version: null,
    },
    {
      id: 'svc-2',
      date: dateAt(now, -190),
      km: Math.max(0, odometerKm - 3_900),
      workshopName: n.bike,
      source: 'owner',
      code: null,
      totalPaise: 120_000,
      labourPaise: null,
      partsPaise: null,
      items: ['engine_oil'],
      note: null,
      version: 1,
    },
    {
      id: 'svc-3',
      date: dateAt(now, -340),
      km: Math.max(0, odometerKm - 7_600),
      workshopName: n.clinic,
      source: 'mechdost',
      code: 'SR-RPR-2026-9H3K8D',
      totalPaise: 240_000,
      labourPaise: 90_000,
      partsPaise: 150_000,
      items: ['engine_oil', 'air_filter'],
      note: null,
      version: null,
    },
  ];
}

const mean = (xs: number[]) => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);

/** The same rules as the API (design 2026-11-29), for the sample data only. */
export function demoScore(
  parts: PartHealthDto[],
  papers: PaperDto[],
  services: ServiceLogDto[],
  now: Date,
): HealthScoreDto {
  const checked = parts.filter((p) => p.lifeLeftPct !== null);
  const weight = (p: PartHealthDto) => (p.safetyCritical ? 3 : 1);
  const totalWeight = parts.reduce((n, p) => n + weight(p), 0);
  const checkedWeight = checked.reduce((n, p) => n + weight(p), 0);
  const partsScore =
    checked.length === 0 || checkedWeight / totalWeight < 0.5
      ? null
      : Math.round(checked.reduce((n, p) => n + (p.lifeLeftPct ?? 0) * weight(p), 0) / checkedWeight);
  const core = papers.filter(
    (p) => ['insurance_tp', 'puc', 'rc', 'road_tax'].includes(p.kind) && p.status !== 'add',
  );
  const papersScore = mean(core.map((p) => (p.status === 'due' ? 0 : p.status === 'watch' ? 60 : 100)));
  const yearAgo = dateAt(now, -365);
  const onTime = services.filter((s) => s.date >= yearAgo).length;
  const servicingScore = services.length === 0 ? null : Math.min(100, onTime * 50);
  const comps = [
    { score: partsScore, weight: 50 },
    { score: papersScore === null ? null : Math.round(papersScore), weight: 25 },
    { score: servicingScore, weight: 25 },
  ];
  const used = comps.filter((c) => c.score !== null);
  const usedWeight = used.reduce((n, c) => n + c.weight, 0);
  let total: number | null =
    used.length < 2 ? null : Math.round(used.reduce((n, c) => n + (c.score ?? 0) * c.weight, 0) / usedWeight);
  const worst = parts.find((p) => p.safetyCritical && p.lifeLeftPct !== null && p.lifeLeftPct <= 10);
  let cap: HealthScoreDto['cap'] = null;
  if (total !== null && worst && total > 60) {
    total = 60;
    cap = { limit: 60, partCode: worst.code };
  }
  return {
    total,
    parts: {
      score: comps[0]?.score ?? null,
      weight: 50,
      reason: partsScore === null ? 'not_enough_checked' : null,
    },
    papers: { score: comps[1]?.score ?? null, weight: 25, reason: papersScore === null ? 'no_papers' : null },
    servicing: { score: servicingScore, weight: 25, reason: servicingScore === null ? 'no_history' : null },
    cap,
  };
}

function buildReminders(parts: PartHealthDto[], papers: PaperDto[], now: Date): ReminderDto[] {
  const out: ReminderDto[] = [];
  for (const p of papers) {
    if ((p.status === 'due' || p.status === 'watch') && p.daysLeft !== null) {
      out.push({
        id: `rem-paper-${p.kind}`,
        kind: 'paper',
        subject: p.kind,
        why: 'paper_expiry',
        whyValue: p.daysLeft,
        dueDate: p.validUntil,
        daysLeft: p.daysLeft,
        status: 'open',
        snoozedUntil: null,
      });
    }
  }
  for (const p of parts) {
    if (p.status === 'due') {
      out.push({
        id: `rem-part-${p.code}`,
        kind: 'part',
        subject: p.code,
        why: 'part_due',
        whyValue: p.lifeLeftPct,
        dueDate: null,
        daysLeft: 0,
        status: 'open',
        snoozedUntil: null,
      });
    }
  }
  out.push({
    id: 'rem-service',
    kind: 'service',
    subject: 'service',
    why: 'service_km',
    whyValue: 1_770,
    dueDate: dateAt(now, 47),
    daysLeft: 47,
    status: 'open',
    snoozedUntil: null,
  });
  return out.sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));
}

/** Reminders start off until the owner picks a channel (approved demo; simulation B6). */
export const DEFAULT_PREFS: ReminderPrefsDto = {
  inApp: false,
  push: false,
  email: false,
  leadDays: 'standard',
};

const DEMO_FUEL = { petrol: 'petrol', diesel: 'diesel', cng: 'cng_lpg', ev: 'electric' } as const;

/** Every third demo vehicle has a reading older than a month (the monthly km reminder shows for it). */
const staleKm = (k: number): boolean => k % 3 === 0;

const kmReminder = (): ReminderDto => ({
  id: 'km:update',
  kind: 'km',
  subject: 'km',
  why: 'km_update',
  whyValue: 40,
  dueDate: null,
  daysLeft: null,
  status: 'open',
  snoozedUntil: null,
});

/** One saved demo vehicle as a full garage record. */
export function demoGarageVehicle(v: DemoVehicle, now: Date = new Date(), hi = false): GarageVehicleDto {
  const k = spread(v.id);
  const n = hi ? NAMES.hi : NAMES.en;
  const parts = buildParts(v.type === '2W' ? SCOOTER_PARTS : CAR_PARTS, now, v.odometerKm, n);
  const papers = buildPapers(now, v.type, k, n);
  const services = buildServices(now, v.odometerKm, n);
  return {
    id: v.id,
    version: 1,
    type: v.type,
    make: v.make,
    model: v.model,
    year: v.year,
    fuel: DEMO_FUEL[v.fuel],
    registration: v.registration,
    colour: null,
    odometerKm: v.odometerKm,
    // Some demo vehicles have a month-old reading, so the "update your km" card shows (founder 2026-11-30).
    odometerUpdatedAt: dateAt(now, staleKm(k) ? -40 : -4),
    nextService: { dueKm: Math.ceil((v.odometerKm + 1) / 1000) * 1000 + 1_000, dueDate: dateAt(now, 47) },
    score: demoScore(parts, papers, services, now),
    parts,
    papers,
    services,
    reminders: [...buildReminders(parts, papers, now), ...(staleKm(k) ? [kmReminder()] : [])],
    cost: { labourPaise: 154_900, partsPaise: 275_000, insurancePaise: 640_000, km12m: 4_200 },
    reminderPrefs: DEFAULT_PREFS,
  };
}
