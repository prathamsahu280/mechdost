-- Roadside for individual mechanics (founder 2026-12-10; docs/decisions.md 2026-12-10; spec 22 responder kinds). Adds the
-- mechanic roadside profile (`rsa_mechanic_responders`, keyed on the approved mechanic application) and the mechanic
-- responder on requests and offers (exactly one of workshop or mechanic, CHECKed). Additive; the new table is empty.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "rsa_mechanic_responders" (
	"application_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"available_now" boolean DEFAULT true NOT NULL,
	"vehicle_types" text[] DEFAULT '{2W}'::text[] NOT NULL,
	"problem_types" text[] DEFAULT '{dead_battery,flat_tyre,out_of_fuel,minor_fix,unknown}'::text[] NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rsa_mechanic_responders_vehicle_types" CHECK ("rsa_mechanic_responders"."vehicle_types" <@ array['2W','3W','4W']::text[] and cardinality("rsa_mechanic_responders"."vehicle_types") >= 1),
	CONSTRAINT "rsa_mechanic_responders_problem_types" CHECK ("rsa_mechanic_responders"."problem_types" <@ array['dead_battery','flat_tyre','out_of_fuel','minor_fix','needs_towing','unknown']::text[] and cardinality("rsa_mechanic_responders"."problem_types") >= 1 and not ('needs_towing' = any("rsa_mechanic_responders"."problem_types")))
);
--> statement-breakpoint
ALTER TABLE "rsa_offers" DROP CONSTRAINT "rsa_offers_responder_type";--> statement-breakpoint
ALTER TABLE "rsa_requests" DROP CONSTRAINT "rsa_requests_responder_attached";--> statement-breakpoint
ALTER TABLE "rsa_offers" ALTER COLUMN "workshop_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "rsa_offers" ADD COLUMN "mechanic_id" uuid;--> statement-breakpoint
ALTER TABLE "rsa_requests" ADD COLUMN "mechanic_id" uuid;--> statement-breakpoint
ALTER TABLE "rsa_mechanic_responders" ADD CONSTRAINT "rsa_mechanic_responders_application_id_partner_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."partner_applications"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsa_offers" ADD CONSTRAINT "rsa_offers_mechanic_id_partner_applications_id_fk" FOREIGN KEY ("mechanic_id") REFERENCES "public"."partner_applications"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rsa_requests" ADD CONSTRAINT "rsa_requests_mechanic_id_partner_applications_id_fk" FOREIGN KEY ("mechanic_id") REFERENCES "public"."partner_applications"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rsa_offers_mechanic_id_status_index" ON "rsa_offers" USING btree ("mechanic_id","status");--> statement-breakpoint
CREATE INDEX "rsa_requests_mechanic_id_status_index" ON "rsa_requests" USING btree ("mechanic_id","status");--> statement-breakpoint
ALTER TABLE "rsa_offers" ADD CONSTRAINT "rsa_offers_responder_matches" CHECK (("rsa_offers"."responder_type" = 'workshop' and "rsa_offers"."workshop_id" is not null and "rsa_offers"."mechanic_id" is null) or ("rsa_offers"."responder_type" = 'mechanic' and "rsa_offers"."mechanic_id" is not null and "rsa_offers"."workshop_id" is null));--> statement-breakpoint
ALTER TABLE "rsa_offers" ADD CONSTRAINT "rsa_offers_responder_type" CHECK ("rsa_offers"."responder_type" in ('workshop','mechanic'));--> statement-breakpoint
ALTER TABLE "rsa_requests" ADD CONSTRAINT "rsa_requests_one_responder" CHECK ("rsa_requests"."workshop_id" is null or "rsa_requests"."mechanic_id" is null);--> statement-breakpoint
ALTER TABLE "rsa_requests" ADD CONSTRAINT "rsa_requests_responder_attached" CHECK ("rsa_requests"."status" not in ('accepted','en_route','arrived','in_progress','billed') or ("rsa_requests"."workshop_id" is not null) <> ("rsa_requests"."mechanic_id" is not null));
--> statement-breakpoint
ALTER TABLE public.rsa_mechanic_responders ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.rsa_mechanic_responders FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER rsa_mechanic_responders_bump_version BEFORE UPDATE ON public.rsa_mechanic_responders
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER rsa_mechanic_responders_touch_updated_at BEFORE UPDATE ON public.rsa_mechanic_responders
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
