CREATE INDEX "ustaad_members_name_trgm" ON "ustaad_members" USING gin (lower("display_name") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "ustaad_members_name_hi_trgm" ON "ustaad_members" USING gin (lower(coalesce("display_name_hi", '')) gin_trgm_ops);
