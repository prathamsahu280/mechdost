import { VersionInt } from './version';
import { z } from 'zod';
import { SHOP_PAYOUT_ENTRY_KINDS } from './coins';
import { MECHANIC_STANDINGS, PARTNER_STANDING_REASONS, STAFF_STANDING_REASONS } from './partner-codes';

/**
 * Admin → Partners on the API (audit batch B 2026-12-02): mechanics with their standing and history, and the
 * standing change. The web and the API parse the same schemas.
 */
const Iso = z.string();

export const MechanicHistoryDto = z.object({
  from: z.string(),
  to: z.string(),
  reasonCode: z.enum(PARTNER_STANDING_REASONS).nullable(),
  /** The note the mechanic reads (staff-typed: user content). */
  reason: z.string(),
  by: z.string().nullable(),
  at: Iso,
});

export const AdminMechanic = z.object({
  code: z.string(),
  name: z.string(),
  pincode: z.string().nullable(),
  pincodeKnown: z.boolean().default(true),
  standing: z.enum(MECHANIC_STANDINGS),
  standingReason: z.string().nullable(),
  standingChangedAt: Iso.nullable(),
  version: z.number().int(),
  approvedAt: Iso,
  history: z.array(MechanicHistoryDto),
});
export type AdminMechanicDto = z.infer<typeof AdminMechanic>;
export const AdminMechanicList = z.object({ mechanics: z.array(AdminMechanic) });

export const MechanicStandingInput = z
  .object({
    to: z.enum(MECHANIC_STANDINGS),
    reasonCode: z.enum(STAFF_STANDING_REASONS),
    reason: z.string().trim().min(5).max(300),
    internalNote: z.string().trim().max(500).optional(),
    version: VersionInt,
  })
  .strict();

export const MechanicStandingSaved = z.object({
  standing: z.enum(MECHANIC_STANDINGS),
  version: z.number().int(),
});

/** `GET /admin/workshop-changes`: waiting pin / GSTIN requests, oldest first. */
export const AdminWorkshopChange = z.object({
  id: z.string(),
  workshopId: z.string(),
  workshopName: z.string(),
  kind: z.enum(['location', 'gstin']),
  version: z.number().int(),
  payload: z.record(z.string(), z.unknown()),
  /** The pin the workshop has now, to look at beside the new one (absent from an API older than 2026-12-25). */
  current: z.object({ lat: z.number(), lng: z.number() }).optional(),
  /** Customers see this workshop: an approved pin is live at once. False: staff still have to check it and show it. */
  live: z.boolean().default(true),
  createdAt: Iso,
});
export type AdminWorkshopChangeDto = z.infer<typeof AdminWorkshopChange>;
export const AdminWorkshopChangeList = z.object({ changes: z.array(AdminWorkshopChange) });
export const WorkshopChangeDecided = z.object({ status: z.enum(['approved', 'rejected']) });

/** `GET /admin/payouts/entries`: what MechDost owes shops (read only; `payouts:read`). */
export const ShopPayoutEntryDto = z.object({
  id: z.string(),
  shopId: z.string(),
  shopName: z.string(),
  orderCode: z.string().nullable(),
  kind: z.enum(SHOP_PAYOUT_ENTRY_KINDS),
  amountPaise: z.number().int(),
  createdAt: Iso,
});
export type ShopPayoutEntryRow = z.infer<typeof ShopPayoutEntryDto>;
export const ShopPayoutEntryPage = z.object({
  entries: z.array(ShopPayoutEntryDto),
  nextCursor: z.string().nullable(),
  totalPaise: z.number().int(),
});
