-- Partner applications (founder 2026-12-21, "allow them to do multiple entries easily"): the PIN codes of the areas a shop,
-- workshop or mechanic says it serves, next to its own base PIN. Additive, default empty, so it is safe to apply by hand before the
-- code ships. Staff read the list in the review screen and copy it into the shop's coverage or the workshop's service area; nothing
-- is created from it automatically.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "partner_applications" ADD COLUMN IF NOT EXISTS "service_pincodes" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "partner_applications" ADD CONSTRAINT "partner_applications_service_pincodes_valid" CHECK (cardinality("partner_applications"."service_pincodes") <= 30 and (cardinality("partner_applications"."service_pincodes") = 0 or array_to_string("partner_applications"."service_pincodes", ',') ~ '^[1-9][0-9]{5}(,[1-9][0-9]{5})*$'));
