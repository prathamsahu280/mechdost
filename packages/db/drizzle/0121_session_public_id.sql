-- Public session id for the token claim (2026-11-29, security review finding 2). Migration 0121 (0119 password resume, 0120 delivery reference come first).
-- Idempotent: every statement can run twice. Rows of user_sessions only; no audit, event or notification rows.
-- Existing rows keep public_id NULL ("legacy"): their token claim is still the old raw key and is looked up by key_hash
-- until those sign-ins end; because that key has travelled in tokens, a legacy row can never resume, so any resume stamp
-- it holds is cleared here.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "user_sessions" ADD COLUMN IF NOT EXISTS "public_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_sessions_public_id_uq" ON "user_sessions" USING btree ("public_id");--> statement-breakpoint
ALTER TABLE "user_sessions" DROP CONSTRAINT IF EXISTS "user_sessions_public_id_format";--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_public_id_format" CHECK ("user_sessions"."public_id" is null or "user_sessions"."public_id" ~ '^[A-Za-z0-9_-]{22}$');--> statement-breakpoint
UPDATE "user_sessions" SET "survives_change_at" = NULL WHERE "public_id" IS NULL AND "survives_change_at" IS NOT NULL;
