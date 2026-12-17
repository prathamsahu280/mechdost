-- Workshop applications (founder 2026-12-17, Q111): the vehicles the workshop services, as codes. Additive and nullable, so it is
-- safe to apply before the code that writes it ships; older rows and other kinds keep it null.
ALTER TABLE "partner_applications" ADD COLUMN "vehicle_types" text[];--> statement-breakpoint
ALTER TABLE "partner_applications" ADD CONSTRAINT "partner_applications_vehicle_types_valid" CHECK ("partner_applications"."vehicle_types" is null or ("partner_applications"."kind" = 'garage' and cardinality("partner_applications"."vehicle_types") between 1 and 4 and "partner_applications"."vehicle_types" <@ array['2W','3W','4W','EV']::text[]));
