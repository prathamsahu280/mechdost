-- Follow-ups inside WhatsApp's free 24 hour window (founder 2026-12-27; spec 18 "Follow-ups"). Additive: three new empty tables
-- and one index on `whatsapp_ai_threads`.
-- Apply by hand BEFORE the code ships: the worker's mechanic form reminder reads `wa_follow_ups`, and the API and worker refuse to
-- start without it (schema gate). Harmless if the code is rolled back: older code reads none of it. The switch
-- `whatsapp.follow_ups` is off until an admin turns it on. Numbers 0184 to 0186 belong to another branch.
-- One DO block, so it lands whole or not at all, never with a table open before its RLS; safe to run twice.
-- Locks: SHARE on `whatsapp_ai_threads` for the index (a small table) and for the two foreign keys; it gives up after 5 s if
-- that lock is not free; then run it again.
DO $$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  CREATE TABLE IF NOT EXISTS "wa_follow_ups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"phone" text NOT NULL,
	"cycle_at" timestamp with time zone NOT NULL,
	"number" smallint NOT NULL,
	"status" text DEFAULT 'claimed' NOT NULL,
	"reason" text,
	"topic" text,
	"body" text,
	"provider_id" text,
	"claimed_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wa_follow_ups_number_valid" CHECK ("wa_follow_ups"."number" in (1, 2)),
	CONSTRAINT "wa_follow_ups_status_valid" CHECK ("wa_follow_ups"."status" in ('claimed','sending','sent','skipped','failed')),
	CONSTRAINT "wa_follow_ups_reason_valid" CHECK ("wa_follow_ups"."reason" is null or "wa_follow_ups"."reason" in ('applied','reached_goal','opted_out','said_no','human','staff_replied','replied','staff_or_partner','form_reminder','ceiling','limit_day','limit_week','auto_greeting','no_topic','quiet_hours','bad_text','model_down','capped','switched_off','send_failed')),
	CONSTRAINT "wa_follow_ups_topic_valid" CHECK ("wa_follow_ups"."topic" is null or "wa_follow_ups"."topic" in ('join_link','join_account','join_form','part')),
	CONSTRAINT "wa_follow_ups_body_len" CHECK ("wa_follow_ups"."body" is null or char_length("wa_follow_ups"."body") <= 4096)
);
  CREATE TABLE IF NOT EXISTS "wa_link_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"phone" text NOT NULL,
	"purpose" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"first_opened_at" timestamp with time zone,
	"landing_path" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wa_link_codes_code_valid" CHECK ("wa_link_codes"."code" ~ '^[A-Za-z0-9_-]{22}$'),
	CONSTRAINT "wa_link_codes_purpose_valid" CHECK ("wa_link_codes"."purpose" in ('join','part')),
	CONSTRAINT "wa_link_codes_path_len" CHECK ("wa_link_codes"."landing_path" is null or char_length("wa_link_codes"."landing_path") <= 200)
);
  CREATE TABLE IF NOT EXISTS "wa_shown_products" (
	"thread_id" uuid PRIMARY KEY NOT NULL,
	"product_slug" text NOT NULL,
	"shown_at" timestamp with time zone NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wa_follow_ups_thread_id_whatsapp_ai_threads_id_fk') THEN
    ALTER TABLE "wa_follow_ups" ADD CONSTRAINT "wa_follow_ups_thread_id_whatsapp_ai_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."whatsapp_ai_threads"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wa_shown_products_thread_id_whatsapp_ai_threads_id_fk') THEN
    ALTER TABLE "wa_shown_products" ADD CONSTRAINT "wa_shown_products_thread_id_whatsapp_ai_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."whatsapp_ai_threads"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
  CREATE UNIQUE INDEX IF NOT EXISTS "wa_follow_ups_slot_uq" ON "wa_follow_ups" USING btree ("thread_id","cycle_at","number");
  CREATE INDEX IF NOT EXISTS "wa_follow_ups_phone_idx" ON "wa_follow_ups" USING btree ("phone","claimed_at");
  CREATE INDEX IF NOT EXISTS "wa_follow_ups_sent_idx" ON "wa_follow_ups" USING btree ("sent_at");
  CREATE INDEX IF NOT EXISTS "wa_follow_ups_claimed_idx" ON "wa_follow_ups" USING btree ("claimed_at");
  CREATE INDEX IF NOT EXISTS "wa_link_codes_phone_idx" ON "wa_link_codes" USING btree ("phone","issued_at");
  CREATE INDEX IF NOT EXISTS "wa_link_codes_expires_idx" ON "wa_link_codes" USING btree ("expires_at");
  CREATE INDEX IF NOT EXISTS "whatsapp_ai_threads_inbound_idx" ON "whatsapp_ai_threads" USING btree ("last_inbound_at");
  ALTER TABLE public.wa_follow_ups ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.wa_follow_ups FROM anon, authenticated;
  CREATE OR REPLACE TRIGGER wa_follow_ups_bump_version BEFORE UPDATE ON public.wa_follow_ups
    FOR EACH ROW EXECUTE FUNCTION public.bump_version();
  CREATE OR REPLACE TRIGGER wa_follow_ups_touch_updated_at BEFORE UPDATE ON public.wa_follow_ups
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
  ALTER TABLE public.wa_link_codes ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.wa_link_codes FROM anon, authenticated;
  CREATE OR REPLACE TRIGGER wa_link_codes_bump_version BEFORE UPDATE ON public.wa_link_codes
    FOR EACH ROW EXECUTE FUNCTION public.bump_version();
  CREATE OR REPLACE TRIGGER wa_link_codes_touch_updated_at BEFORE UPDATE ON public.wa_link_codes
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
  ALTER TABLE public.wa_shown_products ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.wa_shown_products FROM anon, authenticated;
  CREATE OR REPLACE TRIGGER wa_shown_products_bump_version BEFORE UPDATE ON public.wa_shown_products
    FOR EACH ROW EXECUTE FUNCTION public.bump_version();
  CREATE OR REPLACE TRIGGER wa_shown_products_touch_updated_at BEFORE UPDATE ON public.wa_shown_products
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
END
$$;
