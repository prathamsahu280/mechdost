import { sql, type SQL } from 'drizzle-orm';

/**
 * The R2 stem of a picture (decision 2026-12-08, runbook photos-to-r2.md): its 1600 px key without `.webp`, only when
 * every size is recorded on R2 (`r2_stored_at`) and follows the one key layout (`-thumb`, `-640`, `-800` next to it),
 * so the web can build every size from it. Else null and the API route serves the photo. Needs `m` (media_objects)
 * and `ph` (product_photos) in scope.
 */
export const photoCdnStem = sql`case when m.r2_stored_at is not null and m.path800 is not null
    and m.thumb_path = regexp_replace(m.path, '[.]webp$', '-thumb.webp')
    and ph.path640 = regexp_replace(m.path, '[.]webp$', '-640.webp')
    and m.path800 = regexp_replace(m.path, '[.]webp$', '-800.webp')
  then regexp_replace(m.path, '[.]webp$', '') end`;

/**
 * A product's cover photo: its first approved, not deleted photo by `sort` (ties by id). One `left join lateral`
 * aliased `ph` with the columns `photo_path` (the photo id the public photo route serves), `photo_alt`,
 * `photo_alt_hi`, `photo_width`, `photo_height`, `photo_lqip`, `photo_cdn` (R2 stem or null). Shared by the catalogue cards and the checkout quote
 * lines (cart photo, 2026-12-07) so both always show the same picture. Index: `product_photos_product_live_idx`
 * (product_id, sort) where deleted_at is null.
 */
export const firstPhotoLateral = (productId: SQL): SQL => sql`
  left join lateral (
    select ph.id::text as photo_path, ph.alt as photo_alt, ph.alt_hi as photo_alt_hi, ph.width as photo_width,
      ph.height as photo_height, ph.lqip as photo_lqip, ${photoCdnStem} as photo_cdn
    from product_photos ph join media_objects m on m.id = ph.media_id
    where ph.product_id = ${productId} and ph.status = 'approved' and ph.deleted_at is null
    order by ph.sort, ph.id limit 1) ph on true`;
