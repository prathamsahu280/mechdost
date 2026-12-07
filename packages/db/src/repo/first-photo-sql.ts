import { sql, type SQL } from 'drizzle-orm';

/**
 * A product's cover photo: its first approved, not deleted photo by `sort` (ties by id). One `left join lateral`
 * aliased `ph` with the columns `photo_path` (the photo id the public photo route serves), `photo_alt`,
 * `photo_alt_hi`, `photo_width`, `photo_height`, `photo_lqip`. Shared by the catalogue cards and the checkout quote
 * lines (cart photo, 2026-12-07) so both always show the same picture. Index: `product_photos_product_live_idx`
 * (product_id, sort) where deleted_at is null.
 */
export const firstPhotoLateral = (productId: SQL): SQL => sql`
  left join lateral (
    select ph.id::text as photo_path, ph.alt as photo_alt, ph.alt_hi as photo_alt_hi, ph.width as photo_width,
      ph.height as photo_height, ph.lqip as photo_lqip
    from product_photos ph where ph.product_id = ${productId} and ph.status = 'approved' and ph.deleted_at is null
    order by ph.sort, ph.id limit 1) ph on true`;
