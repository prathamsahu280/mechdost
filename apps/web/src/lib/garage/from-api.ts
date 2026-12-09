import type {
  GarageDto as ApiGarage,
  PaperDto as ApiPaper,
  PartHealthDto as ApiPart,
  ReminderDto as ApiReminder,
  ReminderPrefsDto as ApiPrefs,
  ServiceLogDto as ApiLog,
} from '@mechdost/shared/garage';
import { SCORE_SAFETY_CAP, SCORE_SAFETY_CAP_LIFE_PCT } from '@mechdost/shared/garage/codes';
import type {
  GarageCostDto,
  GarageVehicleDto,
  HealthScoreDto,
  PaperDto,
  PartHealthDto,
  PartMeasurementDto,
  ReminderDto,
  ReminderPrefsDto,
  ScoreComponentDto,
  ServiceLogDto,
} from './types';
import { daysUntil } from './view';

/**
 * The server answer (shared Zod shapes, `@mechdost/shared/garage`) as the shape the screens read. Pure: the clock is
 * passed in. What the server does not send is left empty, never invented (no flag state).
 */
const DAY_MS = 86_400_000;

/** "Earlier than usual" lead days the owner can pick; the server stores them as the paper lead-day override. */
export const EARLY_LEAD_DAYS: readonly number[] = [60, 30, 14, 7];

const UNIT: Record<string, PartMeasurementDto['unit'] | undefined> = {
  mm: 'mm',
  mm_slack: 'mm',
  volt_cca: 'v',
  percent_water: 'pct',
  percent_soh: 'pct',
};

/** Whole rupees as the Indian-grouped text the paper cards show ("₹4,85,000"). */
export function rupeesText(paise: number): string {
  return `₹${new Intl.NumberFormat('en-IN').format(Math.round(paise / 100))}`;
}

function part(p: ApiPart, hi: boolean): PartHealthDto {
  const unit = UNIT[p.unit];
  return {
    code: p.code,
    name: hi ? p.nameHi : p.nameEn,
    safetyCritical: p.safetyCritical,
    status: p.status,
    lifeLeftPct: p.lifeLeftPct,
    measurement:
      p.measurement && unit ? { value: p.measurement.value, unit, limit: p.measurement.limit } : null,
    replaceBy: p.replaceBy,
    lastCheckedAt: p.lastCheckedAt,
    source: p.source,
    // The workshop's Hindi name on /hi when it has one (rule 10, 2026-12-03).
    workshopName: (hi ? p.workshopNameHi : null) ?? p.workshopName,
    flagged: false,
    checkId: p.checkId,
  };
}

function paper(p: ApiPaper): PaperDto {
  const facts: PaperDto['facts'] = [];
  if (p.facts.insuredValuePaise !== null)
    facts.push({ code: 'insured_value', value: rupeesText(p.facts.insuredValuePaise) });
  if (p.facts.ncbPercent !== null) facts.push({ code: 'ncb_pct', value: `${String(p.facts.ncbPercent)}%` });
  if (p.facts.premiumPaise !== null) facts.push({ code: 'premium', value: rupeesText(p.facts.premiumPaise) });
  return {
    id: p.id,
    version: p.version,
    kind: p.kind,
    status: p.status,
    validUntil: p.validUntil,
    daysLeft: p.daysLeft,
    issuer: p.issuer,
    last4: p.last4,
    facts,
    hasCopy: p.hasCopy,
  };
}

function log(l: ApiLog, hi: boolean): ServiceLogDto {
  const mechdost = l.requestCode !== null;
  return {
    id: l.id,
    date: l.date,
    km: l.km,
    // A MechDost job shows the workshop's Hindi name on /hi; an owner entry keeps the owner's own words.
    workshopName: (hi ? l.workshopHi : null) ?? l.workshop,
    source: mechdost ? 'mechdost' : 'owner',
    code: l.requestCode,
    version: l.version,
    totalPaise: l.totalPaise,
    labourPaise: l.labourPaise,
    partsPaise: l.partsPaise,
    items: l.items.map((i) => (i.qty !== null && i.qty > 1 ? `${i.name} × ${String(i.qty)}` : i.name)),
    // An owner entry whose title was just its items listed shows the items once.
    note: l.items.map((i) => i.name).join(', ') === l.title ? null : ((hi ? l.titleHi : null) ?? l.title),
  };
}

function reminder(r: ApiReminder, odometerKm: number | null, now: Date): ReminderDto {
  const num = (k: string): number | null => {
    const v = r.why[k];
    return typeof v === 'number' ? v : null;
  };
  let why: ReminderDto['why'];
  let whyValue: number | null;
  if (r.kind === 'paper') {
    why = 'paper_expiry';
    whyValue = num('daysLeft');
  } else if (r.kind === 'part') {
    why = 'part_due';
    whyValue = num('lifeLeftPct');
  } else if (r.kind === 'km') {
    why = 'km_update';
    whyValue = num('daysSince');
  } else {
    const dueKm = num('dueKm');
    why = dueKm === null ? 'service_time' : 'service_km';
    whyValue = dueKm === null ? null : Math.max(0, dueKm - (odometerKm ?? 0));
  }
  return {
    id: r.key,
    kind: r.kind,
    subject: r.kind === 'service' ? 'service' : r.kind === 'km' ? 'km' : r.refCode,
    why,
    whyValue,
    dueDate: r.dueDate,
    daysLeft: r.dueDate === null ? null : daysUntil(r.dueDate, now),
    status: r.doneAt !== null ? 'done' : r.snoozedUntil !== null ? 'snoozed' : 'open',
    snoozedUntil: r.snoozedUntil,
  };
}

function component(c: ApiGarage['score']['parts']): ScoreComponentDto {
  return {
    score: c.value,
    weight: c.weight,
    reason: c.reason === null ? null : c.reason === 'not_checked' ? 'not_enough_checked' : c.reason,
  };
}

function score(s: ApiGarage['score'], parts: readonly PartHealthDto[]): HealthScoreDto {
  const culprit = parts.find(
    (p) => p.safetyCritical && p.lifeLeftPct !== null && p.lifeLeftPct <= SCORE_SAFETY_CAP_LIFE_PCT,
  );
  return {
    total: s.total,
    parts: component(s.parts),
    papers: component(s.papers),
    servicing: component(s.servicing),
    cap: s.capped ? { limit: SCORE_SAFETY_CAP, partCode: culprit?.code ?? '' } : null,
  };
}

function cost(g: ApiGarage, now: Date): GarageCostDto {
  const since = new Date(now.getTime() - 365 * DAY_MS).toISOString().slice(0, 10);
  const recent = g.history.filter((h) => h.date >= since);
  const sum = (pick: (h: ApiLog) => number | null) => recent.reduce((n, h) => n + (pick(h) ?? 0), 0);
  const premium = g.papers.reduce((n, p) => n + (p.facts.premiumPaise ?? 0), 0);
  return {
    labourPaise: sum((h) => h.labourPaise),
    partsPaise: sum((h) => h.partsPaise),
    insurancePaise: premium,
    km12m: g.odometerTrendKmPerMonth === null ? null : g.odometerTrendKmPerMonth * 12,
  };
}

export function prefsFromApi(p: ApiPrefs): ReminderPrefsDto {
  return {
    inApp: p.channels.includes('in_app'),
    push: p.channels.includes('push'),
    email: p.channels.includes('email'),
    leadDays: p.leadDaysOverride === null ? 'standard' : 'early',
  };
}

/** One vehicle's garage answer as the screens' view model. */
export function vehicleFromApi(
  g: ApiGarage,
  prefs: ApiPrefs,
  locale: string,
  now: Date = new Date(),
): GarageVehicleDto {
  const hi = locale === 'hi';
  const parts = g.parts.map((p) => part(p, hi));
  // The answer's own next service, whatever its status (the reminder only exists once it is due: simulation B1).
  const nextService = g.nextService && { dueKm: g.nextService.dueKm, dueDate: g.nextService.dueDate };
  return {
    id: g.vehicle.id,
    version: g.vehicle.version,
    type: g.vehicle.type,
    make: g.vehicle.make,
    model: g.vehicle.model,
    year: g.vehicle.year,
    fuel: g.vehicle.fuel,
    registration: g.vehicle.registrationLast4 === null ? '' : `•••• ${g.vehicle.registrationLast4}`,
    colour: g.vehicle.colour,
    setupStripHidden: g.vehicle.setupStripHidden,
    variant: g.vehicle.variant,
    bodyStyle: g.vehicle.bodyStyle,
    odometerKm: g.vehicle.odometerKm ?? 0,
    odometerUpdatedAt: g.vehicle.odometerAt,
    nextService,
    score: score(g.score, parts),
    parts,
    papers: g.papers.map(paper),
    services: g.history.map((h) => log(h, hi)),
    reminders: g.reminders.map((r) => reminder(r, g.vehicle.odometerKm, now)),
    cost: cost(g, now),
    reminderPrefs: prefsFromApi(prefs),
    pictureSource: g.vehicle.pictureSource,
    ownPhoto: g.vehicle.ownPhoto,
  };
}
