-- Workshop application "Are you the workshop's owner or manager?" (founder 2026-12-06). Expand only: one nullable code
-- column (older rows and other kinds stay null) and a CHECK that allows only `owner` / `manager` and only on a
-- workshop (`garage`) application. The table is small; the CHECK scans it once under a short lock timeout.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "partner_applications" ADD COLUMN "applicant_role" text;--> statement-breakpoint
ALTER TABLE "partner_applications" ADD CONSTRAINT "partner_applications_applicant_role_valid" CHECK ("partner_applications"."applicant_role" is null or ("partner_applications"."kind" = 'garage' and "partner_applications"."applicant_role" in ('owner','manager')));
