import { and, asc, desc, eq, gte, inArray, isNull, max, sql } from 'drizzle-orm';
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
  nextServiceDue,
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
import { NotFoundError } from './errors';
import {
  garageVehicleColumns,
  isSevereSegment,
  loadCataloguesFor,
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
    colour: v.colour as GarageDto['vehicle']['colour'],
    setupStripHidden: v.setupStripHiddenAt !== null,
    purchaseMonth: v.purchaseMonth,
    bodyStyle: v.bodyStyle as GarageDto['vehicle']['bodyStyle'],
    segment,
    odometerKm: v.odometerKm,
    odometerAt: odometerAt === null ? null : odometerAt.toISOString(),
    isPrimary: v.isPrimary,
    version: v.version,
    pictureSource: v.pictureSource as GarageDto['vehicle']['pictureSource'],
    // The own photo needs signed links: the route fills it in (`listOwnVehiclePhotos`).
    ownPhoto: null,
  };
}

/** Lead days per paper kind: the staff rules, then the owner's own override when set. */
export async function loadLeadDays(tx: Tx, userId: string): Promise<Record<PaperKind, readonly number[]>> {
  // Sequential, not Promise.all: this may run on the shared pool (live outage 2026-11-29, see loadGarageInputs).
  const rules = await tx
    .select({ kind: garagePaperRules.kind, leadDays: garagePaperRules.leadDays })
    .from(garagePaperRules);
  const [prefs] = await tx
    .select({ override: garageReminderPrefs.leadDaysOverride })
    .from(garageReminderPrefs)
    .where(eq(garageReminderPrefs.userId, userId))
    .limit(1);
  const out = { ...PAPER_LEAD_DAYS } as Record<PaperKind, readonly number[]>;
  for (const r of rules) out[r.kind as PaperKind] = [...r.leadDays].sort((a, b) => b - a);
  const override = prefs?.override;
  if (override && override.length > 0) {
    const sorted = [...override].sort((a, b) => b - a);
    for (const k of PAPER_KINDS) out[k] = sorted;
  }
  return out;
}

/**
 * The service history rows of one or many vehicles in three queries (workshop jobs, their approved lines, the owner's
 * own logs), however many vehicles. Bug 2026-11-29: the garage list used to read every vehicle through the full
 * single-vehicle path, one after another (about a dozen queries each) and timed out at 10 s.
 */
async function fetchHistoryRows(tx: Tx, vehicleIds: readonly string[], userId: string) {
  const cap = HISTORY_CAP * Math.max(1, vehicleIds.length);
  const jobs = await tx
    .select({
      id: serviceRequests.id,
      vehicleId: serviceRequests.vehicleId,
      code: serviceRequests.code,
      services: serviceRequests.services,
      odometerKm: serviceRequests.odometerKm,
      workshop: workshops.name,
      workshopHi: workshops.nameHi,
      estimateId: serviceBills.estimateId,
      totalPaise: serviceBills.totalPaise,
      billedAt: serviceBills.billedAt,
    })
    .from(serviceRequests)
    .innerJoin(serviceBills, eq(serviceBills.requestId, serviceRequests.id))
    .leftJoin(workshops, eq(workshops.id, serviceRequests.workshopId))
    .where(
      and(
        inArray(serviceRequests.vehicleId, [...vehicleIds]),
        eq(serviceRequests.userId, userId),
        inArray(serviceRequests.status, SERVICE_STATUSES),
      ),
    )
    .orderBy(desc(serviceBills.billedAt))
    .limit(cap);
  const estimateIds = jobs.flatMap((j) => (j.estimateId ? [j.estimateId] : []));
  // Sequential, not Promise.all: this may run on the shared pool (live outage 2026-11-29, see loadGarageInputs).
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
  const logs = await tx
    .select()
    .from(vehicleServiceLogs)
    .where(and(inArray(vehicleServiceLogs.vehicleId, [...vehicleIds]), isNull(vehicleServiceLogs.deletedAt)))
    .orderBy(desc(vehicleServiceLogs.servicedOn))
    .limit(cap);
  return { jobs, items, logs };
}
type HistoryRows = Awaited<ReturnType<typeof fetchHistoryRows>>;

/** One vehicle's history (newest first, capped) out of the rows of {@link fetchHistoryRows}. */
function shapeHistory(vehicleId: string, rows: HistoryRows): ServiceLogDto[] {
  const verified: ServiceLogDto[] = rows.jobs
    .filter((j) => j.vehicleId === vehicleId)
    .slice(0, HISTORY_CAP)
    .map((j) => {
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
        items: rows.items
          .filter((i) => i.estimateId === j.estimateId)
          .map((i) => ({ name: i.description, qty: i.qty })),
        labourPaise: null,
        partsPaise: null,
        totalPaise: j.totalPaise,
        workshop: j.workshop,
        workshopHi: j.workshopHi,
        source: 'workshop',
        requestCode: j.code,
        version: null,
      };
    });
  const owner: ServiceLogDto[] = rows.logs
    .filter((l) => l.vehicleId === vehicleId)
    .slice(0, HISTORY_CAP)
    .map((l) => {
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
        workshopHi: null,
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
  workshopNameHi: string | null;
}

/** The newest check of each part of each vehicle in one query (index `vehicle_part_checks_latest_idx`). */
async function latestChecksMany(
  tx: Tx,
  vehicleIds: readonly string[],
): Promise<Map<string, Map<string, PartCheckRow>>> {
  const rows = await tx
    .selectDistinctOn([vehiclePartChecks.vehicleId, vehiclePartChecks.partCode], {
      vehicleId: vehiclePartChecks.vehicleId,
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
      workshopNameHi: workshops.nameHi,
    })
    .from(vehiclePartChecks)
    .leftJoin(workshops, eq(workshops.id, vehiclePartChecks.workshopId))
    .where(
      and(
        inArray(vehiclePartChecks.vehicleId, [...vehicleIds]),
        // A check staff voided (admin My Garage, 2026-11-29) never counts or shows.
        sql`not exists (select 1 from vehicle_part_check_reviews r where r.part_check_id = ${vehiclePartChecks.id})`,
      ),
    )
    .orderBy(
      vehiclePartChecks.vehicleId,
      vehiclePartChecks.partCode,
      desc(vehiclePartChecks.checkedOn),
      desc(vehiclePartChecks.createdAt),
    );
  const out = new Map<string, Map<string, PartCheckRow>>();
  for (const r of rows) {
    const byPart = out.get(r.vehicleId) ?? new Map<string, PartCheckRow>();
    byPart.set(r.partCode, r);
    out.set(r.vehicleId, byPart);
  }
  return out;
}

/** The newest check of each part of one vehicle. */
export async function latestChecks(tx: Tx, vehicleId: string): Promise<Map<string, PartCheckRow>> {
  return (await latestChecksMany(tx, [vehicleId])).get(vehicleId) ?? new Map<string, PartCheckRow>();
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
      workshopNameHi: null,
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
    workshopNameHi: c.workshopNameHi,
    checkId: c.id,
  };
}

/** Everything the garage page of one vehicle is built from (see {@link loadGarageInputs}). */
interface GarageInputs {
  catalogue: CatalogueEntry[];
  checks: Map<string, PartCheckRow>;
  paperRows: (typeof vehiclePapers.$inferSelect)[];
  history: ServiceLogDto[];
  readings: { km: number; readOn: string }[];
  states: (typeof garageReminderState.$inferSelect)[];
  lastOdometerAt: Date | null;
}

/**
 * The inputs of one or many vehicles of one person in a fixed number of queries (about a dozen, run together), however
 * many vehicles. The page of one vehicle and the list of all of them share it, so they cannot drift apart.
 */
async function loadGarageInputs(
  tx: Tx,
  vs: readonly GarageVehicleRow[],
  userId: string,
  today: string,
): Promise<{ leads: Record<PaperKind, readonly number[]>; byVehicle: Map<string, GarageInputs> }> {
  const ids = vs.map((v) => v.id);
  // One query after another, never Promise.all (live outage 2026-11-29): the API passes the shared pool here, so parallel
  // reads (8 here, more nested) took every pool connection for one garage open and left them waiting on each other;
  // every other API route then hit the 10 s timeout. Still a fixed number of queries per request.
  const catalogues = await loadCataloguesFor(tx, vs);
  const checks = await latestChecksMany(tx, ids);
  const paperRows = await tx
    .select()
    .from(vehiclePapers)
    .where(and(inArray(vehiclePapers.vehicleId, ids), isNull(vehiclePapers.deletedAt)));
  const leads = await loadLeadDays(tx, userId);
  const historyRows = await fetchHistoryRows(tx, ids, userId);
  const readings = await tx
    .select({
      vehicleId: vehicleOdometerLog.vehicleId,
      km: vehicleOdometerLog.km,
      readOn: vehicleOdometerLog.readOn,
    })
    .from(vehicleOdometerLog)
    .where(
      and(inArray(vehicleOdometerLog.vehicleId, ids), gte(vehicleOdometerLog.readOn, addDays(today, -365))),
    )
    .orderBy(asc(vehicleOdometerLog.readOn));
  const states = await tx
    .select()
    .from(garageReminderState)
    .where(and(inArray(garageReminderState.vehicleId, ids), eq(garageReminderState.userId, userId)));
  const lastOdo = await tx
    .select({ vehicleId: vehicleOdometerLog.vehicleId, at: max(vehicleOdometerLog.createdAt) })
    .from(vehicleOdometerLog)
    .where(inArray(vehicleOdometerLog.vehicleId, ids))
    .groupBy(vehicleOdometerLog.vehicleId);
  const byVehicle = new Map<string, GarageInputs>();
  for (const v of vs) {
    byVehicle.set(v.id, {
      catalogue: catalogues.get(v.id) ?? [],
      checks: checks.get(v.id) ?? new Map<string, PartCheckRow>(),
      paperRows: paperRows.filter((p) => p.vehicleId === v.id),
      history: shapeHistory(v.id, historyRows),
      readings: readings.filter((r) => r.vehicleId === v.id),
      states: states.filter((r) => r.vehicleId === v.id),
      lastOdometerAt: lastOdo.find((r) => r.vehicleId === v.id)?.at ?? null,
    });
  }
  return { leads, byVehicle };
}

function assembleGarage(
  v: GarageVehicleRow,
  inputs: GarageInputs,
  leads: Record<PaperKind, readonly number[]>,
  today: string,
): GarageDto {
  const segment = segmentOfVehicle(v);
  const severe = isSevereSegment(segment);
  const { catalogue, checks, paperRows, history, readings, states, lastOdometerAt } = inputs;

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
  const serviceInput =
    lastServiceKm === null && lastServiceOn === null
      ? null
      : { lastServiceKm, lastServiceOn, serviceKm, serviceMonths, kmPerMonth: trend };
  const nextService = serviceInput
    ? nextServiceDue({ ...serviceInput, odometerKm: v.odometerKm, today })
    : null;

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
    service: serviceInput,
    // The monthly km reminder (founder 2026-11-30) runs from the newest reading's date.
    lastReadingOn: readings.at(-1)?.readOn ?? (lastOdometerAt ? istDateString(lastOdometerAt) : null),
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
    nextService,
    cost12mPaise,
  };
}

/** The garages of some of one person's vehicles (all read together), in the order given. */
async function loadGarages(
  tx: Tx,
  vs: readonly GarageVehicleRow[],
  userId: string,
  today: string,
): Promise<GarageDto[]> {
  if (vs.length === 0) return [];
  const { leads, byVehicle } = await loadGarageInputs(tx, vs, userId, today);
  return vs.flatMap((v) => {
    const inputs = byVehicle.get(v.id);
    return inputs ? [assembleGarage(v, inputs, leads, today)] : [];
  });
}

/** One vehicle's garage page (404 for a vehicle that is not the signed-in user's). */
export async function getGarage(
  db: Tx,
  userId: string,
  vehicleId: string,
  today: string,
): Promise<GarageDto> {
  const v = await ownedVehicle(db, userId, vehicleId);
  const [garage] = await loadGarages(db, [v], userId, today);
  if (!garage) throw new NotFoundError();
  return garage;
}

/** The user's live vehicles, primary first (an indexed read by user). */
async function ownVehicleRows(db: Tx, userId: string): Promise<GarageVehicleRow[]> {
  return db
    .select(garageVehicleColumns)
    .from(vehicles)
    .where(and(eq(vehicles.userId, userId), isNull(vehicles.deletedAt)))
    .orderBy(desc(vehicles.isPrimary), asc(vehicles.createdAt));
}

/**
 * All the user's vehicles, each with its score and the most urgent open reminder. Reads every vehicle's records
 * together (a fixed number of queries), not one vehicle after another (bug 2026-11-29: 504 at 10 s).
 */
export async function listGarage(db: Tx, userId: string, today: string): Promise<GarageSummaryDto[]> {
  const garages = await loadGarages(db, await ownVehicleRows(db, userId), userId, today);
  return garages.map((g) => {
    const open = g.reminders.filter((r) => r.doneAt === null && r.snoozedUntil === null);
    const next = open.find((r) => r.status === 'overdue') ?? open[0] ?? null;
    return {
      vehicle: g.vehicle,
      scoreTotal: g.score.total,
      nextReminder: next,
      reminderCount: open.length,
    };
  });
}

/**
 * Every vehicle's full garage (what `getGarage` gives for each) from the same batched read as the list: the garage
 * screen opens with one call instead of a list plus one call per vehicle (2026-11-29). Queries run one by one on
 * purpose (live outage: parallel reads exhausted the pool), a fixed number whatever the count of vehicles.
 */
export async function listGarageFull(db: Tx, userId: string, today: string): Promise<GarageDto[]> {
  return loadGarages(db, await ownVehicleRows(db, userId), userId, today);
}
