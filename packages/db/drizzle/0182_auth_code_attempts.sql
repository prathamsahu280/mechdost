-- Who asked for a sign-in code and how far they got (founder 2026-12-24: "if a number requested for a code we should be aware of it
-- right??"; spec 01 "Who asked for a code", spec 08 "Sign-ups that did not finish"). Additive: one new empty table and one new
-- permission for the super admin, operations manager and support agent.
-- Apply by hand BEFORE the code ships. Without it sign-in works as before: the browser does not wait for its reports, the API logs
-- "code_attempt_failed" and the staff list says it could not load. Harmless if the code is rolled back: older code reads neither.
-- One DO block, so it lands whole or not at all, never with the table open before its RLS; safe to run twice.
-- Locks: SHARE ROW EXCLUSIVE on `users` for the two foreign keys, for a moment (the new table is empty, nothing is scanned).
-- It gives up after 5 s if that lock is not free; then run it again.
DO $$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  CREATE TABLE IF NOT EXISTS "auth_code_attempts" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"phone" text,
  	"kind" text NOT NULL,
  	"status" text NOT NULL,
  	"open" boolean DEFAULT true NOT NULL,
  	"language" text NOT NULL,
  	"device_kind" text NOT NULL,
  	"request_count" integer DEFAULT 1 NOT NULL,
  	"wrong_code_count" integer DEFAULT 0 NOT NULL,
  	"fail_step" text,
  	"fail_code" text,
  	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
  	"sent_at" timestamp with time zone,
  	"send_failed_at" timestamp with time zone,
  	"confirm_failed_at" timestamp with time zone,
  	"confirmed_at" timestamp with time zone,
  	"finished_at" timestamp with time zone,
  	"last_event_at" timestamp with time zone DEFAULT now() NOT NULL,
  	"user_id" uuid,
  	"mark" text,
  	"mark_note" text,
  	"marked_by" uuid,
  	"marked_at" timestamp with time zone,
  	"mark_version" integer DEFAULT 0 NOT NULL,
  	"version" integer DEFAULT 1 NOT NULL,
  	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  	CONSTRAINT "auth_code_attempts_phone_format" CHECK ("auth_code_attempts"."phone" is null or "auth_code_attempts"."phone" ~ '^\+91[6-9][0-9]{9}$'),
  	CONSTRAINT "auth_code_attempts_kind_valid" CHECK ("auth_code_attempts"."kind" in ('signup','reset','staff')),
  	CONSTRAINT "auth_code_attempts_status_valid" CHECK ("auth_code_attempts"."status" in ('requested','sent','send_failed','confirm_failed','confirmed','finished')),
  	CONSTRAINT "auth_code_attempts_language_valid" CHECK ("auth_code_attempts"."language" in ('en','hi')),
  	CONSTRAINT "auth_code_attempts_device_kind_valid" CHECK ("auth_code_attempts"."device_kind" in ('mobile','tablet','desktop','other')),
  	CONSTRAINT "auth_code_attempts_counts" CHECK ("auth_code_attempts"."request_count" >= 1 and "auth_code_attempts"."wrong_code_count" >= 0),
  	CONSTRAINT "auth_code_attempts_fail_step_valid" CHECK ("auth_code_attempts"."fail_step" is null or "auth_code_attempts"."fail_step" in ('send','confirm')),
  	CONSTRAINT "auth_code_attempts_fail_code_format" CHECK ("auth_code_attempts"."fail_code" is null or "auth_code_attempts"."fail_code" ~ '^(auth/[a-z0-9-]{1,60}|api/[A-Z0-9_]{1,60}|http/[0-9]{3}|net/lost|store/(timeout|quota|other)|js/[A-Za-z]{1,40}|unknown)$'),
  	CONSTRAINT "auth_code_attempts_fail_pair" CHECK (("auth_code_attempts"."fail_code" is null) = ("auth_code_attempts"."fail_step" is null)),
  	CONSTRAINT "auth_code_attempts_someone" CHECK ("auth_code_attempts"."phone" is not null or "auth_code_attempts"."user_id" is not null),
  	CONSTRAINT "auth_code_attempts_open_has_phone" CHECK (not "auth_code_attempts"."open" or "auth_code_attempts"."phone" is not null),
  	CONSTRAINT "auth_code_attempts_finished_complete" CHECK (("auth_code_attempts"."status" = 'finished') = ("auth_code_attempts"."finished_at" is not null) and ("auth_code_attempts"."status" <> 'finished' or "auth_code_attempts"."phone" is null)),
  	CONSTRAINT "auth_code_attempts_mark_valid" CHECK ("auth_code_attempts"."mark" is null or "auth_code_attempts"."mark" in ('called','sorted')),
  	CONSTRAINT "auth_code_attempts_mark_note_valid" CHECK ("auth_code_attempts"."mark_note" is null or "auth_code_attempts"."mark_note" in ('no_answer','call_again','helped','code_never_came','not_wanted','wrong_number','our_test','other')),
  	CONSTRAINT "auth_code_attempts_mark_complete" CHECK (("auth_code_attempts"."mark" is null) = ("auth_code_attempts"."mark_note" is null) and ("auth_code_attempts"."mark" is null) = ("auth_code_attempts"."marked_at" is null) and "auth_code_attempts"."mark_version" >= 0),
  	CONSTRAINT "auth_code_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action,
  	CONSTRAINT "auth_code_attempts_marked_by_users_id_fk" FOREIGN KEY ("marked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action
  );
  CREATE UNIQUE INDEX IF NOT EXISTS "auth_code_attempts_open_uq" ON "auth_code_attempts" USING btree ("phone","kind") WHERE "auth_code_attempts"."open";
  CREATE INDEX IF NOT EXISTS "auth_code_attempts_phone_idx" ON "auth_code_attempts" USING btree ("phone","id") WHERE "auth_code_attempts"."phone" is not null;
  CREATE INDEX IF NOT EXISTS "auth_code_attempts_unfinished_idx" ON "auth_code_attempts" USING btree ("id") WHERE "auth_code_attempts"."kind" = 'signup' and "auth_code_attempts"."phone" is not null;
  CREATE INDEX IF NOT EXISTS "auth_code_attempts_requested_idx" ON "auth_code_attempts" USING btree ("requested_at");
  CREATE INDEX IF NOT EXISTS "auth_code_attempts_user_idx" ON "auth_code_attempts" USING btree ("user_id");
  CREATE INDEX IF NOT EXISTS "auth_code_attempts_marked_by_idx" ON "auth_code_attempts" USING btree ("marked_by");
  ALTER TABLE public.auth_code_attempts ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.auth_code_attempts FROM anon, authenticated;
  CREATE OR REPLACE TRIGGER auth_code_attempts_bump_version BEFORE UPDATE ON public.auth_code_attempts
    FOR EACH ROW EXECUTE FUNCTION public.bump_version();
  CREATE OR REPLACE TRIGGER auth_code_attempts_touch_updated_at BEFORE UPDATE ON public.auth_code_attempts
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
  INSERT INTO public.permissions (key, description) VALUES (
    'signups:follow_up',
    'See who asked for a sign-in code and did not get in, with their mobile number, and mark who was called'
  ) ON CONFLICT (key) DO NOTHING;
  INSERT INTO public.role_permissions (role_id, permission_key)
    SELECT r.id, 'signups:follow_up' FROM public.roles r
    WHERE r.key IN ('super_admin', 'ops_manager', 'support_agent')
    ON CONFLICT DO NOTHING;
END
$$;
