/**
 * Product ranking boosts (spec 02 "Boosts and Sponsored", founder 2026-12-18): staff lift or pin products for a
 * period, in one city or all. A PAID placement is `sponsored`: the customer sees a "Sponsored" tag on it
 * (Consumer Protection (E-Commerce) Rules, 2020: paid ranking is disclosed). Zod DTOs for the API and the web.
 */
import { z } from 'zod';
import {
  BOOST_KINDS,
  BOOST_MAX_DAYS,
  BOOST_NOTE_MAX,
  BOOST_REASONS,
  BOOST_SPONSOR_NOTE_MAX,
  BOOST_WEIGHT_MAX,
  BOOST_WEIGHT_MIN,
} from './product-boost-limits';
import { VersionInt } from './version';

export * from './product-boost-limits';

const Instant = z.iso.datetime({ offset: true });
const DAY_MS = 86_400_000;

/**
 * The staff input of a boost. `sponsored` and the reason code `sponsored` go together (one paid flag, one code):
 * a paid placement always names who paid in `sponsorNote`. A pin has no strength (stored as 100).
 */
export const ProductBoostInputSchema = z
  .object({
    productId: z.uuid(),
    /** Null = every city. */
    cityId: z.uuid().nullable(),
    kind: z.enum(BOOST_KINDS),
    weight: z.number().int().min(BOOST_WEIGHT_MIN).max(BOOST_WEIGHT_MAX),
    sponsored: z.boolean(),
    sponsorNote: z.string().trim().min(2).max(BOOST_SPONSOR_NOTE_MAX).nullable(),
    startsAt: Instant,
    endsAt: Instant,
    reasonCode: z.enum(BOOST_REASONS),
    note: z.string().trim().min(1).max(BOOST_NOTE_MAX).nullable(),
  })
  .strict()
  .refine((v) => Date.parse(v.endsAt) > Date.parse(v.startsAt), {
    path: ['endsAt'],
    error: 'The end must be after the start',
  })
  .refine((v) => Date.parse(v.endsAt) - Date.parse(v.startsAt) <= BOOST_MAX_DAYS * DAY_MS, {
    path: ['endsAt'],
    error: 'A boost can run for at most a year',
  })
  .refine((v) => v.sponsored === (v.reasonCode === 'sponsored'), {
    path: ['reasonCode'],
    error: 'A paid placement has the reason "sponsored", and only that one',
  })
  .refine((v) => !v.sponsored || v.sponsorNote !== null, {
    path: ['sponsorNote'],
    error: 'Write who paid for a sponsored placement',
  });
export type ProductBoostInput = z.infer<typeof ProductBoostInputSchema>;

export const ProductBoostUpdateBodySchema = z
  .object({ version: VersionInt, boost: ProductBoostInputSchema })
  .strict();
export const ProductBoostDeleteQuerySchema = z.object({ version: z.coerce.number().pipe(VersionInt) });

/** When a boost is in force, from the clock of the reading (never stored). */
export const BOOST_STATUSES = ['active', 'upcoming', 'ended'] as const;
export type BoostStatus = (typeof BOOST_STATUSES)[number];

export const ProductBoostDto = z.object({
  id: z.uuid(),
  version: z.number().int(),
  product: z.object({ id: z.uuid(), slug: z.string(), name: z.string(), nameHi: z.string().nullable() }),
  category: z.object({ id: z.uuid(), name: z.string(), nameHi: z.string().nullable() }),
  city: z.object({ id: z.uuid(), code: z.string(), name: z.string() }).nullable(),
  kind: z.enum(BOOST_KINDS),
  weight: z.number().int(),
  sponsored: z.boolean(),
  sponsorNote: z.string().nullable(),
  startsAt: z.string(),
  endsAt: z.string(),
  reasonCode: z.enum(BOOST_REASONS),
  note: z.string().nullable(),
  status: z.enum(BOOST_STATUSES),
  createdAt: z.string(),
});
export type ProductBoost = z.infer<typeof ProductBoostDto>;
export const ProductBoostListDto = z.object({ boosts: z.array(ProductBoostDto) });
export const ProductBoostCityListDto = z.object({
  cities: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
});
