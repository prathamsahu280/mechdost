-- Decision 2026-12-08 (runbook docs/runbooks/photos-to-r2.md): product photos move to Cloudflare R2. A picture is read
-- from R2 only once every stored size is there and verified; null = Supabase Storage only. media_objects is small
-- (one row per stored picture), so the CHECK validates at once. No index: the copy walks the primary key.
ALTER TABLE "media_objects" ADD COLUMN "r2_stored_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "media_objects" ADD CONSTRAINT "media_objects_r2_product_only" CHECK ("media_objects"."r2_stored_at" is null or "media_objects"."owner_kind" = 'product_photo');
