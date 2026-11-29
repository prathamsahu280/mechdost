CREATE TABLE "garage_part_overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"make" text NOT NULL,
	"model" text NOT NULL,
	"make_key" text NOT NULL,
	"model_key" text NOT NULL,
	"year_from" smallint,
	"year_to" smallint,
	"code" text NOT NULL,
	"km_interval" integer,
	"month_interval" smallint,
	"confidence" text DEFAULT 'md_default' NOT NULL,
	"source_note" text,
	"active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "garage_part_overrides_confidence_valid" CHECK ("garage_part_overrides"."confidence" in ('verified','verified_secondary','md_default')),
	CONSTRAINT "garage_part_overrides_code_shape" CHECK ("garage_part_overrides"."code" ~ '^[a-z0-9_]{2,40}$'),
	CONSTRAINT "garage_part_overrides_keys" CHECK ("garage_part_overrides"."make_key" ~ '^[a-z0-9]+$' and "garage_part_overrides"."model_key" ~ '^[a-z0-9]+$'),
	CONSTRAINT "garage_part_overrides_km_pos" CHECK ("garage_part_overrides"."km_interval" is null or "garage_part_overrides"."km_interval" > 0),
	CONSTRAINT "garage_part_overrides_months_pos" CHECK ("garage_part_overrides"."month_interval" is null or "garage_part_overrides"."month_interval" > 0),
	CONSTRAINT "garage_part_overrides_has_interval" CHECK ("garage_part_overrides"."km_interval" is not null or "garage_part_overrides"."month_interval" is not null),
	CONSTRAINT "garage_part_overrides_years" CHECK (("garage_part_overrides"."year_from" is null or "garage_part_overrides"."year_from" between 1950 and 2100) and ("garage_part_overrides"."year_to" is null or "garage_part_overrides"."year_to" between 1950 and 2100) and ("garage_part_overrides"."year_from" is null or "garage_part_overrides"."year_to" is null or "garage_part_overrides"."year_from" <= "garage_part_overrides"."year_to"))
);
--> statement-breakpoint
ALTER TABLE "consents" DROP CONSTRAINT "consents_purpose_valid";--> statement-breakpoint
ALTER TABLE "garage_part_overrides" ADD CONSTRAINT "garage_part_overrides_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "garage_part_overrides_uq" ON "garage_part_overrides" USING btree ("make_key","model_key",coalesce("year_from", 0),coalesce("year_to", 9999),"code");--> statement-breakpoint
CREATE INDEX "garage_part_overrides_updated_by_index" ON "garage_part_overrides" USING btree ("updated_by");--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_purpose_valid" CHECK ("consents"."purpose" in ('account','marketing','analytics','personalisation','location','share_with_partner','whatsapp','garage_ai','ustaad_profile','ustaad_directory','ustaad_training','ustaad_offers','ustaad_location_verify','ustaad_zone_count','ustaad_exact_pin','ustaad_voice','ustaad_correction','ustaad_ml_training'));--> statement-breakpoint
-- Per-model interval overrides (2026-11-29): RLS on, no direct client access (the API connects as owner), version and updated_at triggers (spec 14).
ALTER TABLE public.garage_part_overrides ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.garage_part_overrides FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER garage_part_overrides_bump_version BEFORE UPDATE ON public.garage_part_overrides
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER garage_part_overrides_touch_updated_at BEFORE UPDATE ON public.garage_part_overrides
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
