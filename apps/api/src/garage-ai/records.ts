import type { z } from 'zod';
import type { GarageAiRecordKind } from '@mechdost/shared/garage-ai';
import type { GarageDto } from '@mechdost/shared/garage';

/**
 * What My Garage AI is allowed to know about a vehicle. The API wires this to the actor-scoped garage repository
 * (another person's vehicle gives `null` / no records, so the route answers 404, hard rule 3). Only minimal facts:
 * never the registration number, owner, address or any paper number in full (docs/research/my-garage-ai-features.md
 * section 2 "Minimisation").
 */
export interface GarageVehicleFacts {
  id: string;
  type: string;
  fuel: string | null;
  make: string | null;
  model: string | null;
  year: number | null;
}

export interface GarageRecord {
  /** Stable id the answers cite (shown to the user as a tappable row). */
  id: string;
  kind: z.infer<typeof GarageAiRecordKind>;
  /** IST calendar date of the record, `YYYY-MM-DD`, when it has one. */
  date: string | null;
  /** One or two plain facts, e.g. "Oil change at 24,100 km" or "Insurance valid until 2026-12-03, number ends 4821". */
  text: string;
}

export interface GarageRecords {
  /** The vehicle's facts, or `null` when it does not exist or is not this user's. */
  vehicleFor(userId: string, vehicleId: string): Promise<GarageVehicleFacts | null>;
  /** The vehicle's records (newest first is fine); empty for a foreign vehicle. */
  recordsFor(userId: string, vehicleId: string): Promise<GarageRecord[]>;
  /** The whole garage of one vehicle (parts, history, reminders), actor-scoped; the rules of the upsell guard and the message draft read it. */
  snapshotFor?(userId: string, vehicleId: string): Promise<GarageDto | null>;
  /** Has the user given the separate "AI on my vehicle records" consent? Omit until the consent exists (then allowed). */
  hasAiConsent?(userId: string): Promise<boolean>;
}

/** In-memory implementation for tests (and local demos): `owners` maps vehicle id to its owner. */
export class InMemoryGarageRecords implements GarageRecords {
  private readonly vehicles = new Map<string, { owner: string; facts: GarageVehicleFacts }>();
  private readonly records = new Map<string, GarageRecord[]>();
  private readonly consent = new Map<string, boolean>();
  private readonly snapshots = new Map<string, GarageDto>();

  addVehicle(owner: string, facts: GarageVehicleFacts, records: GarageRecord[] = []) {
    this.vehicles.set(facts.id, { owner, facts });
    this.records.set(facts.id, records);
  }

  setSnapshot(vehicleId: string, garage: GarageDto) {
    this.snapshots.set(vehicleId, garage);
  }

  snapshotFor(userId: string, vehicleId: string) {
    const v = this.vehicles.get(vehicleId);
    return Promise.resolve(v?.owner === userId ? (this.snapshots.get(vehicleId) ?? null) : null);
  }

  setConsent(userId: string, given: boolean) {
    this.consent.set(userId, given);
  }

  vehicleFor(userId: string, vehicleId: string) {
    const v = this.vehicles.get(vehicleId);
    return Promise.resolve(v?.owner === userId ? v.facts : null);
  }

  recordsFor(userId: string, vehicleId: string) {
    const v = this.vehicles.get(vehicleId);
    return Promise.resolve(v?.owner === userId ? [...(this.records.get(vehicleId) ?? [])] : []);
  }

  hasAiConsent(userId: string) {
    return Promise.resolve(this.consent.get(userId) ?? true);
  }
}
