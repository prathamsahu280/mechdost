CREATE INDEX "ustaad_members_name_trgm" ON "ustaad_members" USING gin (lower("display_name") gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "ustaad_members_name_hi_trgm" ON "ustaad_members" USING gin (lower(coalesce("display_name_hi", '')) gin_trgm_ops);
--> statement-breakpoint
ALTER TABLE "ustaad_daily_counters" DROP CONSTRAINT "ustaad_daily_counters_kind_valid";--> statement-breakpoint
ALTER TABLE "ustaad_daily_counters" ADD CONSTRAINT "ustaad_daily_counters_kind_valid" CHECK ("ustaad_daily_counters"."kind" in ('promo_served','profiles_served','suggest_served','follows','new_threads','connect_requests'));
