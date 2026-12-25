import { z } from 'zod';
import { VEHICLE_FUELS } from './account';
import type { VehiclePick } from './vehicle-catalogue';
import { VEHICLE_TYPES } from './vehicles';

/**
 * What a customer typed into "Let MechDost choose", as the website keeps it in the browser tab (`apps/web/src/lib/choose-draft.ts`
 * says whose it is and for how long; this file only what a readable one looks like).
 */
const Text = (max: number) => z.string().max(max);
/** The vehicle as the picker gives it. Read back whole or not at all: a half-known one would be sent as something else. */
const Pick = z.object({
  type: z.enum(VEHICLE_TYPES),
  makeId: Text(60).nullable(),
  modelId: Text(60).nullable(),
  make: Text(80).min(1),
  model: Text(80).min(1),
  year: z.number().int().min(1950).max(2100).nullable(),
  fuel: z.enum(VEHICLE_FUELS).nullable(),
  custom: z.boolean(),
  savedVehicleId: Text(60).nullable(),
}) satisfies z.ZodType<VehiclePick>;
/** Everybody can write to the tab's storage, so every field is checked again; what does not fit is as if it was never typed. */
export const ChooseDraftSchema = z.object({
  pincode: z
    .string()
    .regex(/^[1-9]\d{5}$/)
    .catch(''),
  vehicleType: z.enum(VEHICLE_TYPES).nullable().catch(null),
  pick: Pick.nullable().catch(null),
  concern: z
    .string()
    .transform((v) => v.slice(0, 500))
    .catch(''),
  /** `YYYY-MM-DD`, or empty. */
  date: z.iso.date().catch(''),
  slot: z.enum(['morning', 'afternoon', 'evening']).catch('morning'),
  pickup: z.boolean().catch(false),
});
export type ChooseDraft = z.infer<typeof ChooseDraftSchema>;
