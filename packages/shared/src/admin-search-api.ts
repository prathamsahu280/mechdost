import { z } from 'zod';
import { MASKED_PHONE } from './contact-mask';

/**
 * `GET /v1/admin/search` (spec 08 "Admin usability, stage 3"): the records behind the search of the admin. A group per
 * kind this person may open; contact details are masked in every answer. Its own module: only the admin's search box
 * loads it.
 */
export const ADMIN_SEARCH_MIN = 3;
export const ADMIN_SEARCH_MAX = 80;
export const ADMIN_SEARCH_PER_KIND = 5;

export const ADMIN_SEARCH_KINDS = [
  'orders',
  'requests',
  'tickets',
  'customers',
  'products',
  'shops',
  'workshops',
] as const;
export type AdminSearchKind = (typeof ADMIN_SEARCH_KINDS)[number];

export const AdminSearchQuery = z
  .object({ q: z.string().trim().min(ADMIN_SEARCH_MIN).max(ADMIN_SEARCH_MAX) })
  .strict();

export const AdminSearchItem = z.object({
  /** What the address of the record holds: a code, an account or shop id, a product slug. */
  ref: z.string(),
  title: z.string().nullable(),
  titleHi: z.string().nullable(),
  status: z.string().nullable(),
  /** A product's SKU, a shop's PIN code. */
  detail: z.string().nullable(),
  phoneMasked: z.string().regex(MASKED_PHONE).nullable(),
  emailMasked: z.string().nullable(),
});
export type AdminSearchItem = z.infer<typeof AdminSearchItem>;

export const AdminSearchResult = z.object({
  groups: z.array(
    z.object({
      kind: z.enum(ADMIN_SEARCH_KINDS),
      failed: z.boolean(),
      items: z.array(AdminSearchItem).max(ADMIN_SEARCH_PER_KIND),
    }),
  ),
});
export type AdminSearchResultDto = z.infer<typeof AdminSearchResult>;
