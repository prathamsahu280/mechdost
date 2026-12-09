-- My Vehicles: the owner's own vehicle photo (founder 2026-12-08; design
-- docs/superpowers/specs/2026-12-08-my-vehicles-add-and-photos-design.md, decision 2026-12-08). Numbered 0156 at the
-- merge with integrate/2026-12-08 (0151-0153 are taken, 0154 and 0155 are reserved for other branches). Adds: media owner kind
-- `vehicle_photo`; `vehicle_photos` (one live photo per vehicle, partial unique index; statuses and reasons are codes);
-- append-only `vehicle_photo_events`; `vehicles.picture_source` (the owner's picture choice, default `auto`).
-- Both new tables are empty and small; `vehicles` gets a column with a constant default (no rewrite). The CHECKs on the
-- existing tables are added NOT VALID and validated in a separate statement (no long lock while scanning), and the
-- lock wait is bounded for this migration's transaction only (security review 2026-12-08).
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "vehicle_photo_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"photo_id" uuid NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"actor_user_id" uuid,
	"actor_role" text NOT NULL,
	"kind" text NOT NULL,
	"props" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_photo_events_kind_valid" CHECK ("vehicle_photo_events"."kind" in ('uploaded','cutout_done','cutout_failed','face_set','picture_chosen','hidden','deleted','replaced','hide_cleared','files_purged')),
	CONSTRAINT "vehicle_photo_events_role_valid" CHECK ("vehicle_photo_events"."actor_role" in ('customer','staff','system'))
);
--> statement-breakpoint
CREATE TABLE "vehicle_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"status" text NOT NULL,
	"fail_reason" text,
	"hide_reason" text,
	"hide_note" text,
	"hidden_by" uuid,
	"hidden_at" timestamp with time zone,
	"hide_cleared_at" timestamp with time zone,
	"hide_cleared_by" uuid,
	"files_purged_at" timestamp with time zone,
	"provider" text DEFAULT 'off' NOT NULL,
	"provider_ms" integer,
	"cutout_path" text,
	"ground_x_1000" smallint,
	"contact_l_bp" smallint,
	"contact_r_bp" smallint,
	"face" text DEFAULT 'left' NOT NULL,
	"alpha_coverage_bp" smallint,
	"created_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_photos_status_valid" CHECK ("vehicle_photos"."status" in ('framed','pending_cutout','cutout','cutout_failed','hidden','deleted')),
	CONSTRAINT "vehicle_photos_fail_reason_valid" CHECK ("vehicle_photos"."fail_reason" is null or "vehicle_photos"."fail_reason" in ('low_coverage','fragmented','cut_off','provider_error','timeout','cap_reached')),
	CONSTRAINT "vehicle_photos_hide_reason_valid" CHECK ("vehicle_photos"."hide_reason" is null or "vehicle_photos"."hide_reason" in ('not_a_vehicle','nudity','abuse','personal_data','other')),
	CONSTRAINT "vehicle_photos_hide_note_len" CHECK ("vehicle_photos"."hide_note" is null or char_length("vehicle_photos"."hide_note") between 1 and 300),
	CONSTRAINT "vehicle_photos_provider_valid" CHECK ("vehicle_photos"."provider" in ('off','cf_bria','self_birefnet','test_fake')),
	CONSTRAINT "vehicle_photos_face_valid" CHECK ("vehicle_photos"."face" in ('left','right')),
	CONSTRAINT "vehicle_photos_cutout_path_safe" CHECK ("vehicle_photos"."cutout_path" is null or "vehicle_photos"."cutout_path" ~ '^[a-z0-9-]+/[0-9a-f-]{36}/[0-9a-f-]{36}-cutout[.]webp$'),
	CONSTRAINT "vehicle_photos_geometry" CHECK (("vehicle_photos"."ground_x_1000" is null or "vehicle_photos"."ground_x_1000" between 0 and 1000) and ("vehicle_photos"."contact_l_bp" is null or "vehicle_photos"."contact_l_bp" between 0 and 5000) and ("vehicle_photos"."contact_r_bp" is null or "vehicle_photos"."contact_r_bp" between 0 and 5000) and ("vehicle_photos"."alpha_coverage_bp" is null or "vehicle_photos"."alpha_coverage_bp" between 0 and 10000)),
	CONSTRAINT "vehicle_photos_provider_ms" CHECK ("vehicle_photos"."provider_ms" is null or "vehicle_photos"."provider_ms" >= 0),
	CONSTRAINT "vehicle_photos_hidden_has_reason" CHECK ("vehicle_photos"."status" <> 'hidden' or "vehicle_photos"."hide_reason" is not null),
	CONSTRAINT "vehicle_photos_failed_has_reason" CHECK ("vehicle_photos"."status" <> 'cutout_failed' or "vehicle_photos"."fail_reason" is not null),
	CONSTRAINT "vehicle_photos_cutout_has_file" CHECK ("vehicle_photos"."status" <> 'cutout' or "vehicle_photos"."cutout_path" is not null)
);
--> statement-breakpoint
ALTER TABLE "media_objects" DROP CONSTRAINT "media_objects_owner_kind_valid";--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "picture_source" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_photos" ADD CONSTRAINT "vehicle_photos_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_photos" ADD CONSTRAINT "vehicle_photos_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_photos" ADD CONSTRAINT "vehicle_photos_media_id_media_objects_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_objects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_photos" ADD CONSTRAINT "vehicle_photos_hidden_by_users_id_fk" FOREIGN KEY ("hidden_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_photos" ADD CONSTRAINT "vehicle_photos_hide_cleared_by_users_id_fk" FOREIGN KEY ("hide_cleared_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_photos" ADD CONSTRAINT "vehicle_photos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicle_photo_events_photo_id_created_at_index" ON "vehicle_photo_events" USING btree ("photo_id","created_at");--> statement-breakpoint
CREATE INDEX "vehicle_photo_events_actor_user_id_index" ON "vehicle_photo_events" USING btree ("actor_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_photos_one_live_uq" ON "vehicle_photos" USING btree ("vehicle_id") WHERE "vehicle_photos"."status" in ('framed','pending_cutout','cutout','cutout_failed');--> statement-breakpoint
CREATE INDEX "vehicle_photos_status_created_idx" ON "vehicle_photos" USING btree ("status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "vehicle_photos_user_id_index" ON "vehicle_photos" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "vehicle_photos_media_id_index" ON "vehicle_photos" USING btree ("media_id");--> statement-breakpoint
CREATE INDEX "vehicle_photos_hidden_by_index" ON "vehicle_photos" USING btree ("hidden_by");--> statement-breakpoint
CREATE INDEX "vehicle_photos_created_by_index" ON "vehicle_photos" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "vehicle_photos_hide_cleared_by_index" ON "vehicle_photos" USING btree ("hide_cleared_by");--> statement-breakpoint
CREATE INDEX "vehicle_photos_purge_due_idx" ON "vehicle_photos" USING btree ("status","updated_at") WHERE "vehicle_photos"."files_purged_at" is null and "vehicle_photos"."status" in ('deleted','hidden');--> statement-breakpoint
CREATE INDEX "vehicle_photos_hidden_vehicle_idx" ON "vehicle_photos" USING btree ("vehicle_id","hidden_at") WHERE "vehicle_photos"."status" = 'hidden';--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_picture_source_valid" CHECK ("vehicles"."picture_source" in ('auto','own_cutout','own_full','catalogue','drawing')) NOT VALID;--> statement-breakpoint
ALTER TABLE "vehicles" VALIDATE CONSTRAINT "vehicles_picture_source_valid";--> statement-breakpoint
ALTER TABLE "media_objects" ADD CONSTRAINT "media_objects_owner_kind_valid" CHECK ("media_objects"."owner_kind" in ('service_photo','ticket_message','product_photo','quote_message','delivery_photo','agent_document','vehicle_paper','vehicle_photo')) NOT VALID;--> statement-breakpoint
ALTER TABLE "media_objects" VALIDATE CONSTRAINT "media_objects_owner_kind_valid";--> statement-breakpoint
ALTER TABLE public.vehicle_photos ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.vehicle_photo_events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.vehicle_photos, public.vehicle_photo_events FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER vehicle_photos_bump_version BEFORE UPDATE ON public.vehicle_photos
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER vehicle_photos_touch_updated_at BEFORE UPDATE ON public.vehicle_photos
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER vehicle_photo_events_append_only BEFORE UPDATE OR DELETE ON public.vehicle_photo_events
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();
