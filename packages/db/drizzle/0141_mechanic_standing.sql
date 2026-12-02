-- Mechanic standing (audit batch B 2026-12-02): pause / suspend / resume an approved mechanic with a reason; history
-- in partner_status_events (kind 'mechanic', already allowed). Small table; constant default, no rewrite.
-- NOT applied to the live database by the builder: the lead applies it after the founder's OK.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "partner_applications" ADD COLUMN "standing" text DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "partner_applications" ADD COLUMN "standing_reason" text;--> statement-breakpoint
ALTER TABLE "partner_applications" ADD COLUMN "standing_changed_by" uuid;--> statement-breakpoint
ALTER TABLE "partner_applications" ADD COLUMN "standing_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "partner_applications" ADD CONSTRAINT "partner_applications_standing_changed_by_users_id_fk" FOREIGN KEY ("standing_changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "partner_applications_standing_changed_by_index" ON "partner_applications" USING btree ("standing_changed_by");--> statement-breakpoint
ALTER TABLE "partner_applications" ADD CONSTRAINT "partner_applications_standing_valid" CHECK ("partner_applications"."standing" in ('approved','paused','suspended'));--> statement-breakpoint
ALTER TABLE "partner_applications" ADD CONSTRAINT "partner_applications_standing_mechanic" CHECK ("partner_applications"."standing" = 'approved' or ("partner_applications"."kind" = 'mechanic' and "partner_applications"."status" = 'approved'));--> statement-breakpoint
ALTER TABLE "partner_applications" ADD CONSTRAINT "partner_applications_standing_reason_length" CHECK ("partner_applications"."standing_reason" is null or char_length("partner_applications"."standing_reason") between 5 and 300);
