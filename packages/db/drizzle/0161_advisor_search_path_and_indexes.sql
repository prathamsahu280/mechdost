-- Supabase advisors 2026-12-14 (audit of the live logs and database). Additive and safe to repeat.
-- 1) Security WARN function_search_path_mutable: five functions had no fixed search_path. Their bodies already qualify every
--    table and function with `public.` (operators and built-ins resolve through pg_catalog), so an empty path is safe.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER FUNCTION public.variant_size_compact(jsonb, integer, text) SET search_path = '';--> statement-breakpoint
ALTER FUNCTION public.product_variants_size_compact() SET search_path = '';--> statement-breakpoint
ALTER FUNCTION public.product_default_segments(uuid, text[], text) SET search_path = '';--> statement-breakpoint
ALTER FUNCTION public.products_default_segments() SET search_path = '';--> statement-breakpoint
ALTER FUNCTION public.backfill_product_segments() SET search_path = '';--> statement-breakpoint
-- 2) Performance WARN duplicate_index: pincodes_centroid_gist_idx (0002) and pincodes_centroid_gix (0116, the one the schema
--    declares) are the same GiST index; every write to `pincodes` maintained both. Keep the declared one.
DROP INDEX IF EXISTS public.pincodes_centroid_gist_idx;--> statement-breakpoint
-- 3) Performance INFO unindexed_foreign_keys: order_groups.coupon_id (on delete restrict) had no covering index, so every
--    coupon delete or check scanned order_groups. Expected benefit: coupon deletes and per-coupon order lookups become index
--    reads; the table is small today, the cost is one small btree.
CREATE INDEX IF NOT EXISTS "order_groups_coupon_idx" ON "order_groups" USING btree ("coupon_id");
