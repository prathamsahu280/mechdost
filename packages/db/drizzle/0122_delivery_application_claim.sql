ALTER TABLE "partner_applications" ADD COLUMN "applicant_claimed_at" timestamp with time zone;--> statement-breakpoint
UPDATE "partner_applications" SET "applicant_claimed_at" = "updated_at" WHERE "applicant_user_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "partner_applications" ADD CONSTRAINT "partner_applications_claimed_when_owned" CHECK ("partner_applications"."applicant_user_id" is null or "partner_applications"."applicant_claimed_at" is not null);
