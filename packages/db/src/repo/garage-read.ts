import { and, asc, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import {
  CORE_PAPER_KINDS,
  COMMERCIAL_PAPER_KINDS,
  PAPER_KINDS,
  PAPER_LEAD_DAYS,
  SERVICE_INTERVAL_FALLBACK,
  addDays,
  garageReminders,
  healthScore,
  kmPerMonth,
  paperStatus,
  partFreshness,
  partLifeLeft,
  partStatus,
  partWeight,
  replaceBy,
  servicingCompliance,
  type GarageDto,
  type GarageSummaryDto,
  type PaperDto,
  type PaperKind,
  type PartCheckPoint,
  type PartHealthDto,
  type ReminderDto,
  type ServiceLogDto,
} from '@mechdost/shared/garage';
import { istDateString, istStartOfDay } from '@mechdost/shared/time';
import {
  estimateItems,
  garagePaperRules,
  garageReminderPrefs,
  garageReminderState,
  serviceBills,
  serviceRequests,
  vehicleOdometerLog,
  vehiclePapers,
  vehiclePartChecks,
  vehicleServiceLogs,
  vehicles,
  workshops,
} from '../schema';
import {
  isSevereSegment,
  loadCatalogue,
  ownedVehicle,
  segmentOfVehicle,
  type CatalogueEntry,
  type GarageVehicleRow,
} from './garage-common';
import type { Tx } from './orders';

const HISTORY_CAP = 60;
const SERVICE_STATUSES = ['billed', 'paid', 'completed'];

const last4 = (reg: string | null): string | null => {
  if (!reg) return null;
  const clean = reg.replace(/[^0-9A-Za-z]/g, '');
  return clean.length >= 4 ? clean.slice(-4).toUpperCase() : null;
};

function vehicleDto(v: GarageVehicleRow, segment: string, odometerAt: Date | null): GarageDto['vehicle'] {
  return {
    id: v.id,
    type: v.type as GarageDto['vehicle']['type'],
    fuel: v.fuel as GarageDto['vehicle']['fuel'],
    make: v.make,
    model: v.model,
    variant: v.variant,
    year: v.year,
    registrationLast4: last4(v.registration),
    colour: v.colour,
    purchaseMonth: v.purchaseMonth,
    bodyStyle: v.bodyStyle as GarageDto['vehicle']['bodyStyle'],
    segment,
    odometerKm: v.odometerKm,
    odometerAt: odometerAt === null ? null : odometerAt.toISOString(),
    isPrimary: v.isPrimary,
    version: v.version,
  };
}

/** Lead days per paper kind: the staff rules, then the owner's own override when set. */
export async function loadLeadDays(tx: Tx, userId: string): Promise<Record<PaperKind, readonly number[]>> {
  const [rules, [prefs]] = await Promise.all([
    tx.select({ kind: garagePaperRules.kind, leadDays: garagePaperRules.leadDays }).from(garagePaperRules),
    tx
      .select({ override: garageReminderPrefs.leadDaysOverride })
      .from(garageReminderPrefs)
      .where(eq(garageReminderPrefs.userId, userId))
      .limit(1),
  ]);
  const out = { ...PAPER_LEAD_DAYS } as Record<PaperKind, readonly number[]>;
  for (const r of rules) out[r.kind as PaperKind] = [...r.leadDays].sort((a, b) => b - a);
  const override = prefs?.override;
  if (override && override.length > 0) {
    const sorted = [...override].sort((a, b) => b - a);
    for (const k of PAPER_KINDS) out[k] = sorted;
  }
  return out;
}

async function loadHistory(tx: Tx, v: GarageVehicleRow, userId: string): Promise<ServiceLogDto[]> {
  const jobs = await tx
    .select({
      id: serviceRequests.id,
      code: serviceRequests.code,
      services: serviceRequests.services,
      odometerKm: serviceRequests.odometerKm,
      workshop: workshops.name,
      estimateId: serviceBills.estimateId,
      totalPaise: serviceBills.totalPaise,
      billedAt: serviceBills.billedAt,
    })
    .from(serviceRequests)
    .innerJoin(serviceBills, eq(serviceBills.requestId, serviceRequests.id))
    .leftJoin(workshops, eq(workshops.id, serviceRequests.workshopId))
    .where(
      and(
        eq(serviceRequests.vehicleId, v.id),
        eq(serviceRequests.userId, userId),
        inArray(serviceRequests.status, SERVICE_STATUSES),
      ),
    )
    .orderBy(desc(serviceBills.billedAt))
    .limit(HISTORY_CAP);
  const estimateIds = jobs.flatMap((j) => (j.estimateId ? [j.estimateId] : []));
  const items =
    estimateIds.length === 0
      ? []
      : await tx
          .select({
            estimateId: estimateItems.estimateId,
            description: estimateItems.description,
            qty: estimateItems.qty,
            lineNo: estimateItems.lineNo,
          })
          .from(estimateItems)
          .where(and(inArray(estimateItems.estimateId, estimateIds), eq(estimateItems.decision, 'approved')))
          .orderBy(asc(estimateItems.lineNo));
  const verified: ServiceLogDto[] = jobs.map((j) => {
    const menu = Array.isArray(j.services) ? (j.services as { title?: unknown; titleHi?: unknown }[]) : [];
    const titles = menu.flatMap((m) => (typeof m.title === 'string' ? [m.title] : []));
    const titlesHi = menu.flatMap((m) => (typeof m.titleHi === 'string' ? [m.titleHi] : []));
    return {
      id: `sr:${j.id}`,
      date: istDateString(j.billedAt),
      km: j.odometerKm,
      title: (titles.join(', ') || 'Service').slice(0, 120),
      titleHi:
        titlesHi.length === titles.length && titles.length > 0 ? titlesHi.join(', ').slice(0, 120) : null,
      items: items
        .filter((i) => i.estimateId === j.estimateId)
        .map((i) => ({ name: i.description, qty: i.qty })),
      labourPaise: null,
      partsPaise: null,
      totalPaise: j.totalPaise,
      workshop: j.workshop,
      source: 'workshop',
      requestCode: j.code,
      version: null,
    };
  });
  const logs = await tx
    .select()
    .from(vehicleServiceLogs)
    .where(and(eq(vehicleServiceLogs.vehicleId, v.id), isNull(vehicleServiceLogs.deletedAt)))
    .orderBy(desc(vehicleServiceLogs.servicedOn))
    .limit(HISTORY_CAP);
  const owner: ServiceLogDto[] = logs.map((l) => {
    const labour = l.labourPaise;
    const parts = l.partsPaise;
    return {
      id: `log:${l.id}`,
      date: l.servicedOn,
      km: l.km,
      title: l.title,
      titleHi: null,
      items: Array.isArray(l.items) ? (l.items as { name: string; qty: number | null }[]) : [],
      labourPaise: labour,
      partsPaise: parts,
      totalPaise: labour === null && parts === null ? null : (labour ?? 0) + (parts ?? 0),
      workshop: l.workshopName,
      source: 'owner',
      requestCode: null,
      version: l.version,
    };
  });
  return [...verified, ...owner]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, HISTORY_CAP);
}

interface PartCheckRow {
  id: string;
  partCode: string;
  source: string;
  unit: string;
  measurementX100: number | null;
  bucket: string | null;
  lifeLeftPct: number;
  odometerKm: number | null;
  checkedOn: string;
  workshopName: string | null;
}

/** The newest check of each part (index `vehicle_part_checks_latest_idx`). */
export async function latestChecks(tx: Tx, vehicleId: string): Promise<Map<string, PartCheckRow>> {
  const rows = await tx
    .selectDistinctOn([vehiclePartChecks.partCode], {
      id: vehiclePartChecks.id,
      partCode: vehiclePartChecks.partCode,
      source: vehiclePartChecks.source,
      unit: vehiclePartChecks.unit,
      measurementX100: vehiclePartChecks.measurementX100,
      bucket: vehiclePartChecks.bucket,
      lifeLeftPct: vehiclePartChecks.lifeLeftPct,
      odometerKm: vehiclePartChecks.odometerKm,
      checkedOn: vehiclePartChecks.checkedOn,
      workshopName: workshops.name,
    })
    .from(vehiclePartChecks)
    .leftJoin(workshops, eq(workshops.id, vehiclePartChecks.workshopId))
    .where(
      and(
        eq(vehiclePartChecks.vehicleId, vehicleId),
        // A check staff voided (admin My Garage, 2026-11-29) never counts or shows.
        sql`not exists (select 1 from vehicle_part_check_reviews r where r.part_check_id = ${vehiclePartChecks.id})`,
      ),
    )
    .orderBy(
      vehiclePartChecks.partCode,
      desc(vehiclePartChecks.checkedOn),
      desc(vehiclePartChecks.createdAt),
    );
  return new Map(rows.map((r) => [r.partCode, r]));
}

const pointOf = (c: PartCheckRow): PartCheckPoint => ({
  lifeLeftPct: c.lifeLeftPct,
  odometerKm: c.odometerKm,
  checkedOn: c.checkedOn,
});

function partDto(
  e: CatalogueEntry,
  c: PartCheckRow | undefined,
  odometerKm: number | null,
  today: string,
  severe: boolean,
): PartHealthDto {
  const base = {
    code: e.spec.code,
    nameKey: `garage.part.${e.spec.code}`,
    nameEn: e.nameEn,
    nameHi: e.nameHi,
    safetyCritical: e.spec.safetyCritical,
    confidence: e.confidence,
    unit: e.spec.unit,
  };
  if (!c) {
    return {
      ...base,
      status: 'not_checked',
      freshness: null,
      lifeLeftPct: null,
      measurement: null,
      bucket: null,
      replaceBy: { km: null, date: null },
      lastCheckedAt: null,
      source: null,
      workshopName: null,
      checkId: null,
    };
  }
  const life = partLifeLeft(e.spec, pointOf(c), { odometerKm, today }, severe);
  return {
    ...base,
    status: partStatus(e.spec, life, c.checkedOn, today),
    freshness: partFreshness(c.checkedOn, today),
    lifeLeftPct: life,
    measurement:
      c.measurementX100 === null
        ? null
        : { value: c.measurementX100 / 100, unit: c.unit as PartHealthDto['unit'], limit: e.spec.limitValue },
    bucket: c.bucket as PartHealthDto['bucket'],
    replaceBy: replaceBy(e.spec, pointOf(c), severe),
    lastCheckedAt: istStartOfDay(c.checkedOn).toISOString(),
    source: c.source as 'owner' | 'workshop',
    workshopName: c.workshopName,
    checkId: c.id,
  };
}

async function buildGarage(tx: Tx, v: GarageVehicleRow, userId: string, today: string): Promise<GarageDto> {
  const segment = segmentOfVehicle(v);
  const severe = isSevereSegment(segment);
  const [catalogue, checks, paperRows, leads, history, readings, states, [lastOdo]] = await Promise.all([
    loadCatalogue(tx, segment, v),
    latestChecks(tx, v.id),
    tx
      .select()
      .from(vehiclePapers)
      .where(and(eq(vehiclePapers.vehicleId, v.id), isNull(vehiclePapers.deletedAt))),
    loadLeadDays(tx, userId),
    loadHistory(tx, v, userId),
    tx
      .select({ km: vehicleOdometerLog.km, readOn: vehicleOdometerLog.readOn })
      .from(vehicleOdometerLog)
      .where(
        and(eq(vehicleOdometerLog.vehicleId, v.id), gte(vehicleOdometerLog.readOn, addDays(today, -365))),
      )
      .orderBy(asc(vehicleOdometerLog.readOn)),
    tx
      .select()
      .from(garageReminderState)
      .where(and(eq(garageReminderState.vehicleId, v.id), eq(garageReminderState.userId, userId))),
    tx
      .select({ at: vehicleOdometerLog.createdAt })
      .from(vehicleOdometerLog)
      .where(eq(vehicleOdometerLog.vehicleId, v.id))
      .orderBy(desc(vehicleOdometerLog.createdAt))
      .limit(1),
  ]);
  const lastOdometerAt = lastOdo?.at ?? null;

  // Parts
  const parts = catalogue.map((e) => partDto(e, checks.get(e.spec.code), v.odometerKm, today, severe));

  // Papers: the core set always (to-do when missing), commercial ones for 3-wheelers or when recorded.
  const byKind = new Map(paperRows.map((p) => [p.kind, p]));
  const commercial = segment === '3w';
  const shown: readonly PaperKind[] = PAPER_KINDS.filter(
    (k) => !COMMERCIAL_PAPER_KINDS.includes(k) || commercial || byKind.has(k),
  );
  const papers: PaperDto[] = shown.map((kind) => {
    const p = byKind.get(kind);
    const r = paperStatus(kind, p?.validUntil ?? null, today, {
      notNeeded: p?.notNeeded ?? false,
      leadDays: leads[kind],
    });
    return {
      id: p?.id ?? null,
      kind,
      status: r.status,
      validUntil: p?.validUntil ?? null,
      daysLeft: r.daysLeft,
      issuer: p?.issuer ?? null,
      last4: p?.last4 ?? null,
      facts: {
        insuredValuePaise: p?.insuredValuePaise ?? null,
        ncbPercent: p?.ncbPercent ?? null,
        premiumPaise: p?.premiumPaise ?? null,
      },
      hasCopy: (p?.mediaId ?? null) !== null,
      notNeeded: p?.notNeeded ?? false,
      source: 'owner',
      version: p?.version ?? null,
    };
  });

  // Servicing
  const oil = catalogue.find((e) => e.spec.code === 'engine_oil');
  const fallback = SERVICE_INTERVAL_FALLBACK[segment];
  const factor = severe ? (oil?.spec.severeFactor ?? 1) : 1;
  const serviceKm = Math.round((oil?.spec.kmInterval ?? fallback.km) * factor);
  const serviceMonths = Math.max(1, Math.round((oil?.spec.monthInterval ?? fallback.months) * factor));
  const serviceDates = history.map((h) => ({ on: h.date, km: h.km }));
  const lastFromHistory = history[0];
  const lastServiceOn = lastFromHistory?.date ?? (v.lastServiceAt ? istDateString(v.lastServiceAt) : null);
  const lastServiceKm = lastFromHistory?.km ?? v.lastServiceKm;
  const trend = kmPerMonth(readings.map((r) => ({ km: r.km, readOn: r.readOn })));
  const servicing = servicingCompliance(serviceDates, { km: serviceKm, months: serviceMonths }, today);

  // Score
  const scoreKinds: readonly PaperKind[] = commercial
    ? [...CORE_PAPER_KINDS, ...COMMERCIAL_PAPER_KINDS]
    : CORE_PAPER_KINDS;
  const score = healthScore({
    parts: catalogue.map((e, i) => ({
      weight: partWeight(e.spec),
      lifeLeft: parts[i]?.lifeLeftPct ?? null,
      safetyCritical: e.spec.safetyCritical,
    })),
    papers: papers.filter((p) => scoreKinds.includes(p.kind)).map((p) => p.status),
    servicing,
  });

  // Reminders
  const items = garageReminders({
    today,
    papers: papers.map((p) => ({
      kind: p.kind,
      validUntil: p.validUntil,
      notNeeded: p.notNeeded,
      leadDays: leads[p.kind],
    })),
    parts: catalogue.map((e) => {
      const c = checks.get(e.spec.code);
      return { spec: e.spec, check: c ? pointOf(c) : null, severe };
    }),
    odometerKm: v.odometerKm,
    service:
      lastServiceKm === null && lastServiceOn === null
        ? null
        : { lastServiceKm, lastServiceOn, serviceKm, serviceMonths, kmPerMonth: trend },
  });
  const stateByKey = new Map(states.map((s) => [s.reminderKey, s]));
  const reminders: ReminderDto[] = items.map((r) => {
    const s = stateByKey.get(r.key);
    const step = `${r.refCode}:${r.lead === null ? '' : String(r.lead)}`;
    return {
      key: r.key,
      kind: r.kind,
      refCode: r.refCode,
      titleKey: `garage.reminder.${r.kind}.${r.status}`,
      why: r.why,
      dueDate: r.dueDate,
      status: r.status,
      lead: r.lead,
      snoozedUntil: s?.snoozedUntil && s.snoozedUntil > today ? s.snoozedUntil : null,
      doneAt: s?.doneAt && s.doneFor === step ? s.doneAt.toISOString() : null,
    };
  });

  const since = addDays(today, -365);
  const cost12mPaise = history
    .filter((h) => h.date >= since)
    .reduce((sum, h) => sum + (h.totalPaise ?? 0), 0);

  return {
    vehicle: vehicleDto(v, segment, lastOdometerAt),
    score,
    parts,
    papers,
    history,
    reminders,
    odometerTrendKmPerMonth: trend,
    cost12mPaise,
  };
}

/** One vehicle's garage page (404 for a vehicle that is not the signed-in user's). */
export async function getGarage(
  db: Tx,
  userId: string,
  vehicleId: string,
  today: string,
): Promise<GarageDto> {
  const v = await ownedVehicle(db, userId, vehicleId);
  return buildGarage(db, v, userId, today);
}

/** All the user's vehicles, each with its score and the most urgent open reminder. */
export async function listGarage(db: Tx, userId: string, today: string): Promise<GarageSummaryDto[]> {
  const rows = await db
    .select({ id: vehicles.id })
    .from(vehicles)
    .where(and(eq(vehicles.userId, userId), isNull(vehicles.deletedAt)))
    .orderBy(desc(vehicles.isPrimary), asc(vehicles.createdAt));
  const out: GarageSummaryDto[] = [];
  for (const { id } of rows) {
    const g = await getGarage(db, userId, id, today);
    const open = g.reminders.filter((r) => r.doneAt === null && r.snoozedUntil === null);
    const next = open.find((r) => r.status === 'overdue') ?? open[0] ?? null;
    out.push({
      vehicle: g.vehicle,
      scoreTotal: g.score.total,
      nextReminder: next,
      reminderCount: open.length,
    });
  }
  return out;
}
