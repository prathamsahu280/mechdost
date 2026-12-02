-- Q-IMG-1 (decision 2026-12-03): the 800 px product photo variant. Nullable: photos stored before it get it from
-- `pnpm db:photos:backfill-800`; until then the image route answers /800 with the 1600 px copy. media_objects is small
-- (one row per stored picture), so the CHECK validates at once.
ALTER TABLE "media_objects" ADD COLUMN "path800" text;--> statement-breakpoint
ALTER TABLE "media_objects" ADD CONSTRAINT "media_objects_path800_safe" CHECK ("media_objects"."path800" is null or "media_objects"."path800" ~ '^[a-z0-9-]+/[0-9a-f-]{36}/[0-9a-f-]{36}-800[.]webp$');
