import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { cities, estimateItems, estimates, garageParts, serviceRequests, users, workshops } from '../schema';
import { vehiclePhotoSignals } from '../schema/garage';
import { NotFoundError } from './errors';
import { num, rowsOf } from './sql-rows';
import type { Tx } from './orders';

/**
 * Reads and the one append-only write behind My Garage AI's second batch (founder 2026-11-29). Everything here is
 * data: the price ranges are percentiles of approved estimate lines (no model), the workshop's access is its own
 * request (404 for anyone else's), and the photo signal is an append-only ESTIMATE that no score or reminder reads.
 */

export interface TypicalPrice {
  serviceKey: string;
  sample: number;
  lowPaise: number;
  medianPaise: number;
  highPaise: number;
}

/**
 * Typical unit price per service key in one city: p25, median and p75 of APPROVED estimate lines of decided estimates
 * from the last 12 months, only for keys with at least `minSamples` lines (fewer = no range, "not enough data").
 */
export async function typicalPrices(
  db: Tx,
  input: { cityId: string; minSamples: number },
): Promise<Map<string, TypicalPrice>> {
  const rows = rowsOf<{
    service_key: string;
    n: number;
    p25: number;
    p50: number;
    p75: number;
  }>(
    await db.execute(sql`
    select i.service_key,
           count(*)::int as n,
           percentile_cont(0.25) within group (order by i.unit_paise)::int as p25,
           percentile_cont(0.5) within group (order by i.unit_paise)::int as p50,
           percentile_cont(0.75) within group (order by i.unit_paise)::int as p75
      from ${estimateItems} i
      join ${estimates} e on e.id = i.estimate_id
      join ${serviceRequests} r on r.id = e.request_id
     where r.city_id = ${input.cityId}
       and i.service_key is not null
       and i.decision = 'approved'
       and e.status = 'decided'
       and e.decided_at > now() - interval '12 months'
     group by i.service_key
    having count(*) >= ${input.minSamples}`),
  );
  const out = new Map<string, TypicalPrice>();
  for (const r of rows) {
    out.set(r.service_key, {
      serviceKey: r.service_key,
      sample: num(r.n),
      lowPaise: num(r.p25),
      medianPaise: num(r.p50),
      highPaise: num(r.p75),
    });
  }
  return out;
}

/** The city a person's prices are compared in: their latest service request's city, else the platform default. */
export async function cityIdForUser(db: Tx, userId: string, defaultCityCode: string): Promise<string | null> {
  const [last] = await db
    .select({ cityId: serviceRequests.cityId })
    .from(serviceRequests)
    .where(eq(serviceRequests.userId, userId))
    .orderBy(desc(serviceRequests.createdAt))
    .limit(1);
  if (last) return last.cityId;
  const [city] = await db
    .select({ id: cities.id })
    .from(cities)
    .where(eq(cities.code, defaultCityCode))
    .limit(1);
  return city?.id ?? null;
}

/** Part codes of the catalogue (English name for the model's prompt), de-duplicated across segments. */
export async function garagePartCodes(db: Tx): Promise<{ code: string; nameEn: string }[]> {
  const rows = await db
    .selectDistinctOn([garageParts.code], { code: garageParts.code, nameEn: garageParts.nameEn })
    .from(garageParts)
    .where(eq(garageParts.active, true))
    .orderBy(garageParts.code);
  return rows;
}

export interface WorkshopAiRequest {
  requestId: string;
  /** The customer; their AI consent and records are the ones used. */
  ownerId: string;
  workshopId: string;
  vehicleId: string | null;
  status: string;
  vehicleText: string;
  customerFirstName: string | null;
  workshopName: string | null;
  /** The lines of the job's current estimate (words only; prices are never sent to a model). */
  estimateLines: { description: string; qty: number }[];
}

const NO_AI_STATES = ['requested', 'needs_routing', 'cancelled', 'rejected', 'completed'] as const;

/** The caller's own job (one of their workshops), still open. Anything else is 404. */
export async function workshopRequestForAi(
  db: Tx,
  a: { code: string; workshopIds: readonly string[] },
): Promise<WorkshopAiRequest> {
  if (a.workshopIds.length === 0) throw new NotFoundError();
  const [req] = await db
    .select({
      id: serviceRequests.id,
      userId: serviceRequests.userId,
      workshopId: serviceRequests.workshopId,
      vehicleId: serviceRequests.vehicleId,
      status: serviceRequests.status,
      vehicleText: serviceRequests.vehicleText,
      name: users.name,
      workshopName: workshops.name,
    })
    .from(serviceRequests)
    .innerJoin(users, eq(users.id, serviceRequests.userId))
    .innerJoin(workshops, eq(workshops.id, serviceRequests.workshopId))
    .where(and(eq(serviceRequests.code, a.code), inArray(serviceRequests.workshopId, [...a.workshopIds])))
    .limit(1);
  if (!req?.workshopId) throw new NotFoundError();
  if ((NO_AI_STATES as readonly string[]).includes(req.status)) throw new NotFoundError();
  const lines = await db
    .select({ description: estimateItems.description, qty: estimateItems.qty })
    .from(estimateItems)
    .innerJoin(estimates, eq(estimates.id, estimateItems.estimateId))
    .where(and(eq(estimates.requestId, req.id), sql`${estimates.status} <> 'superseded'`))
    .orderBy(estimateItems.lineNo);
  const first = req.name?.trim().split(/\s+/)[0] ?? null;
  return {
    requestId: req.id,
    ownerId: req.userId,
    workshopId: req.workshopId,
    vehicleId: req.vehicleId,
    status: req.status,
    vehicleText: req.vehicleText,
    customerFirstName: first && first.length <= 30 ? first : null,
    workshopName: req.workshopName,
    estimateLines: lines,
  };
}

export interface PhotoSignalInput {
  vehicleId: string;
  requestId: string | null;
  workshopId: string | null;
  userId: string;
  source: 'owner' | 'workshop';
  family: 'tyre' | 'brake' | 'battery_terminal';
  verdict: 'looks_worn' | 'looks_fine' | 'cannot_tell';
  observations: string[];
  model: string;
}

/** Append one estimated signal. It lives in its own table: no part status, score or reminder reads it. */
export async function savePhotoSignal(db: Tx, input: PhotoSignalInput): Promise<string> {
  const [row] = await db
    .insert(vehiclePhotoSignals)
    .values({
      vehicleId: input.vehicleId,
      requestId: input.requestId,
      workshopId: input.workshopId,
      createdBy: input.userId,
      source: input.source,
      family: input.family,
      verdict: input.verdict,
      observations: input.observations,
      model: input.model,
    })
    .returning({ id: vehiclePhotoSignals.id });
  if (!row) throw new Error('photo signal not saved');
  return row.id;
}
