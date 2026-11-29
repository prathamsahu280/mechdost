CREATE TABLE "vehicle_part_check_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"part_check_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"reviewed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_part_check_reviews_reason_valid" CHECK ("vehicle_part_check_reviews"."reason" in ('wrong_reading','wrong_vehicle','test_entry','verified','other'))
);
--> statement-breakpoint
ALTER TABLE "vehicle_record_flags" ADD COLUMN "resolution" text;--> statement-breakpoint
ALTER TABLE "vehicle_record_flags" ADD COLUMN "resolution_reason" text;--> statement-breakpoint
ALTER TABLE "vehicle_part_check_reviews" ADD CONSTRAINT "vehicle_part_check_reviews_part_check_id_vehicle_part_checks_id_fk" FOREIGN KEY ("part_check_id") REFERENCES "public"."vehicle_part_checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_part_check_reviews" ADD CONSTRAINT "vehicle_part_check_reviews_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_part_check_reviews_check_uq" ON "vehicle_part_check_reviews" USING btree ("part_check_id");--> statement-breakpoint
CREATE INDEX "vehicle_part_check_reviews_reviewed_by_index" ON "vehicle_part_check_reviews" USING btree ("reviewed_by");--> statement-breakpoint
ALTER TABLE "vehicle_record_flags" ADD CONSTRAINT "vehicle_record_flags_resolution_valid" CHECK ("vehicle_record_flags"."resolution" is null or "vehicle_record_flags"."resolution" in ('kept','voided'));--> statement-breakpoint
ALTER TABLE "vehicle_record_flags" ADD CONSTRAINT "vehicle_record_flags_resolution_reason_valid" CHECK ("vehicle_record_flags"."resolution_reason" is null or "vehicle_record_flags"."resolution_reason" in ('wrong_reading','wrong_vehicle','test_entry','verified','other'));--> statement-breakpoint
-- My Garage admin review (2026-11-29): a voided workshop part check is its own append-only row; RLS on, no direct client access.
ALTER TABLE public.vehicle_part_check_reviews ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.vehicle_part_check_reviews FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER vehicle_part_check_reviews_no_update BEFORE UPDATE ON public.vehicle_part_check_reviews
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();