import { getGarage, hasGarageAiConsent, NotFoundError, type Tx } from '@mechdost/db/repo';
import type { GarageDto } from '@mechdost/shared/garage';
import { istDateString } from '@mechdost/shared/time';
import { maskNumbers } from './mask';
import type { GarageRecord, GarageRecords, GarageVehicleFacts } from './records';

/**
 * The records My Garage AI may read, taken from the signed-in owner's own garage (actor-scoped: a vehicle that is
 * not theirs is `null` / no records, so the route answers 404). Only plain facts: a paper shows its last four
 * characters at most, never a full number, the registration, owner or address (research my-garage-ai-features § 2).
 * English text: the model writes the answer in the person's language from these facts.
 */
const PAPER_NAME: Record<string, string> = {
  insurance_tp: 'Third-party insurance',
  insurance_od: 'Own-damage insurance',
  puc: 'Pollution check (PUC)',
  rc: 'Registration certificate',
  road_tax: 'Road tax',
  licence: 'Driving licence',
  fitness: 'Fitness certificate',
  permit: 'Permit',
};

const day = (iso: string) => iso.slice(0, 10);

/**
 * Free text written by a workshop or the owner (a job title, a workshop name) is untrusted: one line, no control
 * characters or delimiters, whitespace collapsed, at most 80 characters, long numbers masked. Everything else in a
 * record is built from codes, dates, km and the catalogue's own names.
 */
export function safeText(text: string): string {
  const line = text
    .replace(/[\p{Cc}\p{Cf}]+/gu, ' ')
    .replace(/<<<|>>>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
    .trim();
  return maskNumbers(line);
}

export function recordsOf(g: GarageDto): GarageRecord[] {
  const out: GarageRecord[] = [];
  for (const p of g.papers) {
    if (p.id === null || p.validUntil === null || p.status === 'not_needed') continue;
    out.push({
      id: p.id,
      kind: 'paper',
      date: p.validUntil,
      text: `${PAPER_NAME[p.kind] ?? p.kind} valid until ${p.validUntil}${p.last4 ? `, number ends ${p.last4}` : ''}`,
    });
  }
  for (const p of g.parts) {
    if (p.checkId === null || p.lastCheckedAt === null || p.lifeLeftPct === null) continue;
    out.push({
      id: p.checkId,
      kind: 'part_check',
      date: day(p.lastCheckedAt),
      text: `${p.nameEn}: about ${String(p.lifeLeftPct)}% life left, checked by ${p.source === 'workshop' ? 'a workshop' : 'the owner'}`,
    });
  }
  for (const h of g.history) {
    out.push({
      id: h.id,
      kind: 'service',
      date: h.date,
      text: `${safeText(h.title)}${h.km === null ? '' : ` at ${String(h.km)} km`}${h.workshop ? `, ${safeText(h.workshop)}` : ''}`,
    });
  }
  if (g.vehicle.odometerKm !== null)
    out.push({
      id: `odometer:${g.vehicle.id}`,
      kind: 'odometer',
      date: null,
      text: `Odometer ${String(g.vehicle.odometerKm)} km`,
    });
  return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}

export function createGarageRecords(db: Tx): GarageRecords {
  const read = async (userId: string, vehicleId: string): Promise<GarageDto | null> => {
    try {
      return await getGarage(db, userId, vehicleId, istDateString(new Date()));
    } catch (err) {
      if (err instanceof NotFoundError) return null;
      throw err;
    }
  };
  return {
    async vehicleFor(userId, vehicleId): Promise<GarageVehicleFacts | null> {
      const g = await read(userId, vehicleId);
      if (!g) return null;
      const v = g.vehicle;
      return { id: v.id, type: v.type, fuel: v.fuel, make: v.make, model: v.model, year: v.year };
    },
    hasAiConsent: (userId) => hasGarageAiConsent(db, userId),
    snapshotFor: (userId, vehicleId) => read(userId, vehicleId),
    async recordsFor(userId, vehicleId) {
      const g = await read(userId, vehicleId);
      return g ? recordsOf(g) : [];
    },
  };
}
