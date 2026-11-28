-- Device-session resume after a password change (2026-11-29). Migration 0119 (0118 delivery batch comes first).
-- Idempotent: every statement can run twice. Rows of user_sessions only; no audit, event or notification rows.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "user_sessions" DROP CONSTRAINT IF EXISTS "user_sessions_revoked_reason_valid";--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "survives_change_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "prev_key_hash" text;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "rotated_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_sessions_prev_key_idx" ON "user_sessions" USING btree ("prev_key_hash") WHERE "user_sessions"."prev_key_hash" is not null;--> statement-breakpoint
ALTER TABLE "user_sessions" DROP CONSTRAINT IF EXISTS "user_sessions_prev_key_format";--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_prev_key_format" CHECK ("user_sessions"."prev_key_hash" is null or "user_sessions"."prev_key_hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "user_sessions" DROP CONSTRAINT IF EXISTS "user_sessions_rotation_pair";--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_rotation_pair" CHECK (("user_sessions"."prev_key_hash" is null) = ("user_sessions"."rotated_at" is null));--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_revoked_reason_valid" CHECK ("user_sessions"."revoked_reason" is null or "user_sessions"."revoked_reason" in ('self_device','self_others','self_all','staff_role_removed','password_changed','resume_replay','idle_expired'));
