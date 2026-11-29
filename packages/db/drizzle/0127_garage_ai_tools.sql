CREATE TABLE "vehicle_photo_signals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"request_id" uuid,
	"workshop_id" uuid,
	"created_by" uuid,
	"source" text NOT NULL,
	"family" text NOT NULL,
	"verdict" text NOT NULL,
	"observations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_photo_signals_source_valid" CHECK ("vehicle_photo_signals"."source" in ('owner','workshop')),
	CONSTRAINT "vehicle_photo_signals_family_valid" CHECK ("vehicle_photo_signals"."family" in ('tyre','brake','battery_terminal')),
	CONSTRAINT "vehicle_photo_signals_verdict_valid" CHECK ("vehicle_photo_signals"."verdict" in ('looks_worn','looks_fine','cannot_tell'))
);
--> statement-breakpoint
ALTER TABLE "consents" DROP CONSTRAINT "consents_purpose_valid";--> statement-breakpoint
ALTER TABLE "vehicle_photo_signals" ADD CONSTRAINT "vehicle_photo_signals_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_photo_signals" ADD CONSTRAINT "vehicle_photo_signals_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_photo_signals" ADD CONSTRAINT "vehicle_photo_signals_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_photo_signals" ADD CONSTRAINT "vehicle_photo_signals_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicle_photo_signals_vehicle_id_created_at_index" ON "vehicle_photo_signals" USING btree ("vehicle_id","created_at");--> statement-breakpoint
CREATE INDEX "vehicle_photo_signals_request_id_index" ON "vehicle_photo_signals" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "vehicle_photo_signals_workshop_id_index" ON "vehicle_photo_signals" USING btree ("workshop_id");--> statement-breakpoint
CREATE INDEX "vehicle_photo_signals_created_by_index" ON "vehicle_photo_signals" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_purpose_valid" CHECK ("consents"."purpose" in ('account','marketing','analytics','personalisation','location','share_with_partner','whatsapp','garage_ai','ustaad_profile','ustaad_directory','ustaad_training','ustaad_offers','ustaad_location_verify','ustaad_zone_count','ustaad_exact_pin','ustaad_voice','ustaad_correction','ustaad_ml_training'));--> statement-breakpoint
-- My Garage AI photo signals (2026-11-29): append-only estimate rows, RLS on, no direct client access.
ALTER TABLE public.vehicle_photo_signals ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.vehicle_photo_signals FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER vehicle_photo_signals_no_update BEFORE UPDATE ON public.vehicle_photo_signals
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();
