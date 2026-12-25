/**
 * The honest count of the home page (`GET /v1/site/social-proof`, growth item 10; spec 02 "Honest counts"). Null = nothing may be shown:
 * below the admin minimum, switched off, or an unknown city.
 * With it, the two numbers public texts quote (spec 08): no other setting is added without being named here.
 */
import { z } from 'zod';

export const SocialProofDto = z.object({
  ordersThisMonth: z.object({ count: z.number().int().positive(), city: z.string().min(1) }).nullable(),
  /** `orders.acceptance_timeout_min` of the city. Optional: an older API, or a city we do not know. */
  acceptMinutes: z.number().int().positive().optional(),
  /** `quotes.min_units` of the city. */
  bulkMinUnits: z.number().int().positive().optional(),
});
export type SocialProof = z.infer<typeof SocialProofDto>;
