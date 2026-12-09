-- Live bug 2026-12-09: a mechanic's self-serve application failed with 23514 whenever the optional note was empty,
-- because `details` (the free-text note) had to be present for every kind except seller and delivery_agent. The note
-- is optional by design (spec 23 / mechanic apply form), so mechanic joins the kinds that may leave it null.
-- Relaxing a CHECK: every existing row already satisfies it, so ADD ... NOT VALID then VALIDATE (no long lock).
ALTER TABLE "partner_applications" DROP CONSTRAINT "partner_applications_details_for_others";--> statement-breakpoint
ALTER TABLE "partner_applications" ADD CONSTRAINT "partner_applications_details_for_others" CHECK ("partner_applications"."kind" in ('seller','delivery_agent','mechanic') or "partner_applications"."details" is not null) NOT VALID;--> statement-breakpoint
ALTER TABLE "partner_applications" VALIDATE CONSTRAINT "partner_applications_details_for_others";
