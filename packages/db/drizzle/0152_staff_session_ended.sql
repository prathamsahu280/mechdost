-- Decision 2026-12-09 (staff access window, review fix): an ended staff window is stored on the device-session row the
-- first time it is seen, so changing the admin's days later cannot bring it back; the expiry audit row is unique per
-- session. New nullable columns and a partial unique index on audit_log (no rows of that action exist yet).
ALTER TABLE "user_sessions" ADD COLUMN "staff_ended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN "staff_ended_reason" text;--> statement-breakpoint
CREATE UNIQUE INDEX "audit_log_staff_session_expired_uq" ON "audit_log" USING btree ("entity_id") WHERE "audit_log"."action" = 'auth.staff_session_expired';--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_staff_ended_pair" CHECK (("user_sessions"."staff_ended_at" is null) = ("user_sessions"."staff_ended_reason" is null));--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_staff_ended_reason_valid" CHECK ("user_sessions"."staff_ended_reason" is null or "user_sessions"."staff_ended_reason" in ('idle_expired', 'max_age_expired'));