CREATE TABLE "pincode_areas" (
	"pincode" text PRIMARY KEY NOT NULL,
	"city_id" uuid NOT NULL,
	"geom" geometry(MultiPolygon,4326) NOT NULL,
	"source" text DEFAULT 'dop_2025' NOT NULL,
	"attribution" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"admin_edited" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pincode_areas_source_valid" CHECK ("pincode_areas"."source" in ('dop_2025','admin')),
	CONSTRAINT "pincode_areas_geom_valid" CHECK (ST_IsValid("pincode_areas"."geom") and not ST_IsEmpty("pincode_areas"."geom")),
	CONSTRAINT "pincode_areas_attribution_len" CHECK (char_length("pincode_areas"."attribution") between 3 and 300),
	CONSTRAINT "pincode_areas_admin_flag" CHECK (("pincode_areas"."source" = 'admin') = "pincode_areas"."admin_edited")
);
--> statement-breakpoint
ALTER TABLE "pincode_areas" ADD CONSTRAINT "pincode_areas_pincode_pincodes_pincode_fk" FOREIGN KEY ("pincode") REFERENCES "public"."pincodes"("pincode") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pincode_areas" ADD CONSTRAINT "pincode_areas_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pincode_areas" ADD CONSTRAINT "pincode_areas_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pincode_areas_city_id_index" ON "pincode_areas" USING btree ("city_id");--> statement-breakpoint
CREATE INDEX "pincode_areas_geom_gix" ON "pincode_areas" USING gist ("geom");--> statement-breakpoint
-- PIN boundary polygons (2026-11-29): RLS on, no direct client access (the API is the only reader and writer);
-- version and updated_at triggers like every mutable row (0031).
ALTER TABLE public.pincode_areas ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.pincode_areas FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER pincode_areas_bump_version BEFORE UPDATE ON public.pincode_areas
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER pincode_areas_touch_updated_at BEFORE UPDATE ON public.pincode_areas
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
