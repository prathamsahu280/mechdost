-- Vehicle catalogue (founder 2026-12-01; closes pending decision #4). Additive only. NOT applied by the builder.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "vehicle_custom_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_type" text NOT NULL,
	"norm_key" text NOT NULL,
	"make_text" text NOT NULL,
	"model_text" text NOT NULL,
	"make_id" uuid,
	"use_count" integer DEFAULT 1 NOT NULL,
	"last_surface" text NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"resolved_model_id" uuid,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_custom_entries_type_valid" CHECK ("vehicle_custom_entries"."vehicle_type" in ('2W','3W','4W')),
	CONSTRAINT "vehicle_custom_entries_status_valid" CHECK ("vehicle_custom_entries"."status" in ('open','added','dismissed')),
	CONSTRAINT "vehicle_custom_entries_surface_valid" CHECK ("vehicle_custom_entries"."last_surface" in ('service_request','garage','roadside')),
	CONSTRAINT "vehicle_custom_entries_count_positive" CHECK ("vehicle_custom_entries"."use_count" >= 1),
	CONSTRAINT "vehicle_custom_entries_text_len" CHECK (char_length("vehicle_custom_entries"."make_text") between 1 and 40 and char_length("vehicle_custom_entries"."model_text") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD COLUMN "name_hi" text;--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD COLUMN "aliases" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD COLUMN "popular_types" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD COLUMN "sort_order" integer DEFAULT 1000 NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD COLUMN "source" text DEFAULT 'admin' NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD COLUMN "sources" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD COLUMN "edited_by" uuid;--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "name_hi" text;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "aliases" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "body" text;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "fuels" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "year_from" smallint;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "year_to" smallint;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "years_approx" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "discontinued" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "popular" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "source" text DEFAULT 'admin' NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "sources" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "edited_by" uuid;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
-- The tables were empty before this migration; any older row gets a stable slug and neutral defaults before NOT NULL.
UPDATE "vehicle_models" SET
  "slug" = coalesce("slug", lower(regexp_replace("name", '[^A-Za-z0-9]+', '-', 'g')) || '-' || "id"::text),
  "body" = coalesce("body", CASE "vehicle_type" WHEN '2W' THEN 'motorcycle' WHEN '3W' THEN 'auto_passenger' ELSE 'hatchback' END),
  "year_from" = coalesce("year_from", 2000);--> statement-breakpoint
ALTER TABLE "vehicle_models" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ALTER COLUMN "body" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_models" ALTER COLUMN "year_from" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "vehicle_make_id" uuid;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "vehicle_model_id" uuid;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "vehicle_custom" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "service_requests" ADD COLUMN "vehicle_make_id" uuid;--> statement-breakpoint
ALTER TABLE "service_requests" ADD COLUMN "vehicle_model_id" uuid;--> statement-breakpoint
ALTER TABLE "service_requests" ADD COLUMN "vehicle_custom" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "rsa_requests" ADD COLUMN "vehicle_make_id" uuid;--> statement-breakpoint
ALTER TABLE "rsa_requests" ADD COLUMN "vehicle_model_id" uuid;--> statement-breakpoint
ALTER TABLE "rsa_requests" ADD COLUMN "vehicle_custom" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicle_custom_entries" ADD CONSTRAINT "vehicle_custom_entries_make_id_vehicle_makes_id_fk" FOREIGN KEY ("make_id") REFERENCES "public"."vehicle_makes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_custom_entries" ADD CONSTRAINT "vehicle_custom_entries_resolved_model_id_vehicle_models_id_fk" FOREIGN KEY ("resolved_model_id") REFERENCES "public"."vehicle_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_custom_entries" ADD CONSTRAINT "vehicle_custom_entries_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_custom_entries_key_uq" ON "vehicle_custom_entries" USING btree ("norm_key");--> statement-breakpoint
CREATE INDEX "vehicle_custom_entries_queue_idx" ON "vehicle_custom_entries" USING btree ("status","use_count","last_seen_at");--> statement-breakpoint
CREATE INDEX "vehicle_custom_entries_make_id_index" ON "vehicle_custom_entries" USING btree ("make_id");--> statement-breakpoint
CREATE INDEX "vehicle_custom_entries_resolved_model_id_index" ON "vehicle_custom_entries" USING btree ("resolved_model_id");--> statement-breakpoint
CREATE INDEX "vehicle_custom_entries_resolved_by_index" ON "vehicle_custom_entries" USING btree ("resolved_by");--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD CONSTRAINT "vehicle_makes_edited_by_users_id_fk" FOREIGN KEY ("edited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_edited_by_users_id_fk" FOREIGN KEY ("edited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_vehicle_make_id_vehicle_makes_id_fk" FOREIGN KEY ("vehicle_make_id") REFERENCES "public"."vehicle_makes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_vehicle_model_id_vehicle_models_id_fk" FOREIGN KEY ("vehicle_model_id") REFERENCES "public"."vehicle_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_vehicle_make_id_vehicle_makes_id_fk" FOREIGN KEY ("vehicle_make_id") REFERENCES "public"."vehicle_makes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_vehicle_model_id_vehicle_models_id_fk" FOREIGN KEY ("vehicle_model_id") REFERENCES "public"."vehicle_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsa_requests" ADD CONSTRAINT "rsa_requests_vehicle_make_id_vehicle_makes_id_fk" FOREIGN KEY ("vehicle_make_id") REFERENCES "public"."vehicle_makes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsa_requests" ADD CONSTRAINT "rsa_requests_vehicle_model_id_vehicle_models_id_fk" FOREIGN KEY ("vehicle_model_id") REFERENCES "public"."vehicle_models"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicle_makes_edited_by_index" ON "vehicle_makes" USING btree ("edited_by");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_models_slug_uq" ON "vehicle_models" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "vehicle_models_make_type_idx" ON "vehicle_models" USING btree ("make_id","vehicle_type");--> statement-breakpoint
CREATE INDEX "vehicle_models_type_idx" ON "vehicle_models" USING btree ("vehicle_type");--> statement-breakpoint
CREATE INDEX "vehicle_models_edited_by_index" ON "vehicle_models" USING btree ("edited_by");--> statement-breakpoint
CREATE INDEX "vehicles_vehicle_make_id_index" ON "vehicles" USING btree ("vehicle_make_id");--> statement-breakpoint
CREATE INDEX "vehicles_vehicle_model_id_index" ON "vehicles" USING btree ("vehicle_model_id");--> statement-breakpoint
CREATE INDEX "service_requests_vehicle_make_id_index" ON "service_requests" USING btree ("vehicle_make_id");--> statement-breakpoint
CREATE INDEX "service_requests_vehicle_model_id_index" ON "service_requests" USING btree ("vehicle_model_id");--> statement-breakpoint
CREATE INDEX "rsa_requests_vehicle_make_id_index" ON "rsa_requests" USING btree ("vehicle_make_id");--> statement-breakpoint
CREATE INDEX "rsa_requests_vehicle_model_id_index" ON "rsa_requests" USING btree ("vehicle_model_id");--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD CONSTRAINT "vehicle_makes_source_valid" CHECK ("vehicle_makes"."source" in ('seed','admin','custom'));--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD CONSTRAINT "vehicle_makes_name_len" CHECK (char_length("vehicle_makes"."name") between 2 and 40);--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_body_valid" CHECK ("vehicle_models"."body" in ('scooter','motorcycle','moped','auto_passenger','auto_cargo','e_rickshaw','hatchback','sedan','suv','muv','van','pickup'));--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_fuels_valid" CHECK ("vehicle_models"."fuels" <@ array['petrol','diesel','cng_lpg','hybrid','electric']::text[]);--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_years_valid" CHECK ("vehicle_models"."year_to" is null or "vehicle_models"."year_to" >= "vehicle_models"."year_from");--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_year_from_range" CHECK ("vehicle_models"."year_from" between 1950 and 2100);--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_discontinued_years" CHECK ("vehicle_models"."discontinued" = ("vehicle_models"."year_to" is not null));--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_source_valid" CHECK ("vehicle_models"."source" in ('seed','admin','custom'));--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_name_len" CHECK (char_length("vehicle_models"."name") between 1 and 60);;--> statement-breakpoint
-- "Vehicles people typed": API and admin only, no direct client access (pseudonymous counts, no user id).
ALTER TABLE public.vehicle_custom_entries ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.vehicle_custom_entries FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER vehicle_custom_entries_bump_version BEFORE UPDATE ON public.vehicle_custom_entries
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER vehicle_custom_entries_touch_updated_at BEFORE UPDATE ON public.vehicle_custom_entries
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
-- The makes and models are now admin-edited with compare-and-set on version.
CREATE TRIGGER vehicle_makes_bump_version BEFORE UPDATE ON public.vehicle_makes
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER vehicle_makes_touch_updated_at BEFORE UPDATE ON public.vehicle_makes
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER vehicle_models_bump_version BEFORE UPDATE ON public.vehicle_models
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER vehicle_models_touch_updated_at BEFORE UPDATE ON public.vehicle_models
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
