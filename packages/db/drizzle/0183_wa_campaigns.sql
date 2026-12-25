-- WhatsApp campaigns sent in batches (founder 2026-12-25: "We can make it in batches every hour so we send like 100-200 every hour";
-- spec 10 "Campaigns", spec 13 "WhatsApp campaigns"). Additive: four new empty tables (campaigns, the numbers they go to, what
-- happened, and by keyed codes instead of numbers who got a message of which group) and one nullable column on the opt-out list: since when a
-- number wants no more offers or invites.
-- APPLY BY HAND BEFORE THE DEPLOY, OR ORDERS BREAK: the new code reads the column whenever it queues or sends a WhatsApp message, and an
-- order queues its message inside its own transaction. Without the column that transaction fails, and the run of the dispatcher with it,
-- emails and push included. The API and the worker look for it when they start and stop if it is missing. Harmless if the code is rolled
-- back: older code reads neither.
-- One DO block, so it lands whole or not at all, never with a table of phone numbers open before its RLS; safe to run twice.
-- Locks: SHARE ROW EXCLUSIVE on `users` and `notification_outbox` for the foreign keys and ACCESS EXCLUSIVE on `whatsapp_optouts` for the
-- column (no default, no rewrite), all for a moment: the new tables are empty, nothing is scanned.
-- It gives up after 5 s if a lock is not free; then run it again.
DO $$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  CREATE TABLE IF NOT EXISTS "wa_campaigns" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"key" text NOT NULL,
  	"title" text NOT NULL,
  	"template_key" text NOT NULL,
  	"once_group" text NOT NULL,
  	"template_values" jsonb DEFAULT '{}'::jsonb NOT NULL,
  	"audience" text NOT NULL,
  	"consent_basis" text NOT NULL,
  	"consent_note" text NOT NULL,
  	"language" text NOT NULL,
  	"link_source" text NOT NULL,
  	"link_medium" text NOT NULL,
  	"link_campaign" text NOT NULL,
  	"link_content" text NOT NULL,
  	"batch_size" integer NOT NULL,
  	"window_from_hour" smallint NOT NULL,
  	"window_to_hour" smallint NOT NULL,
  	"skip_dates" date[] DEFAULT '{}'::date[] NOT NULL,
  	"status" text DEFAULT 'draft' NOT NULL,
  	"reason" text,
  	"reason_code" text,
  	"batches" integer DEFAULT 0 NOT NULL,
  	"last_batch_at" timestamp with time zone,
  	"resumed_after_batch" integer DEFAULT 0 NOT NULL,
  	"held" text,
  	"tier_limit" integer,
  	"tests" integer DEFAULT 0 NOT NULL,
  	"created_by" uuid,
  	"started_by" uuid,
  	"started_at" timestamp with time zone,
  	"ended_at" timestamp with time zone,
  	"list_deleted_at" timestamp with time zone,
  	"final_counts" jsonb,
  	"version" integer DEFAULT 1 NOT NULL,
  	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  	CONSTRAINT "wa_campaigns_key_uq" UNIQUE("key"),
  	CONSTRAINT "wa_campaigns_key_format" CHECK ("wa_campaigns"."key" ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  	CONSTRAINT "wa_campaigns_title_length" CHECK (char_length("wa_campaigns"."title") between 3 and 80),
  	CONSTRAINT "wa_campaigns_note_length" CHECK (char_length("wa_campaigns"."consent_note") between 5 and 300),
  	CONSTRAINT "wa_campaigns_status_valid" CHECK ("wa_campaigns"."status" in ('draft','ready','sending','paused','done','stopped')),
  	CONSTRAINT "wa_campaigns_audience_valid" CHECK ("wa_campaigns"."audience" in ('consenting_customers','imported_list')),
  	CONSTRAINT "wa_campaigns_consent_valid" CHECK ("wa_campaigns"."consent_basis" in ('marketing_consent','number_given_to_us','written_opt_in')),
  	CONSTRAINT "wa_campaigns_consent_fits" CHECK (("wa_campaigns"."audience" = 'consenting_customers') = ("wa_campaigns"."consent_basis" = 'marketing_consent')),
  	CONSTRAINT "wa_campaigns_language_valid" CHECK ("wa_campaigns"."language" in ('en','hi')),
  	CONSTRAINT "wa_campaigns_batch_range" CHECK ("wa_campaigns"."batch_size" between 10 and 250),
  	CONSTRAINT "wa_campaigns_window_range" CHECK ("wa_campaigns"."window_from_hour" >= 9 and "wa_campaigns"."window_to_hour" <= 21 and "wa_campaigns"."window_from_hour" < "wa_campaigns"."window_to_hour"),
  	CONSTRAINT "wa_campaigns_skip_dates" CHECK (cardinality("wa_campaigns"."skip_dates") <= 31),
  	CONSTRAINT "wa_campaigns_once_format" CHECK ("wa_campaigns"."once_group" ~ '^[a-z][a-z0-9_]{2,39}$'),
  	CONSTRAINT "wa_campaigns_held_valid" CHECK ("wa_campaigns"."held" is null or "wa_campaigns"."held" in ('daily_limit','meta_silent')),
  	CONSTRAINT "wa_campaigns_counters" CHECK ("wa_campaigns"."tests" >= 0 and ("wa_campaigns"."tier_limit" is null or "wa_campaigns"."tier_limit" > 0)),
  	CONSTRAINT "wa_campaigns_reason_valid" CHECK ("wa_campaigns"."reason" is null or "wa_campaigns"."reason" in ('staff','failed_share','stopped_share','meta_rate_limit','meta_policy','meta_account','template_error','template_paused','template_disabled','template_not_approved','template_over','quality_drop','account_restricted','idle')),
  	CONSTRAINT "wa_campaigns_reason_given" CHECK ("wa_campaigns"."status" not in ('paused','stopped') or "wa_campaigns"."reason" is not null),
  	CONSTRAINT "wa_campaigns_reason_code_format" CHECK ("wa_campaigns"."reason_code" is null or "wa_campaigns"."reason_code" ~ '^[a-z][A-Za-z0-9_]{1,47}$'),
  	CONSTRAINT "wa_campaigns_batches" CHECK ("wa_campaigns"."batches" >= 0 and "wa_campaigns"."resumed_after_batch" between 0 and "wa_campaigns"."batches"),
  	CONSTRAINT "wa_campaigns_started" CHECK ("wa_campaigns"."status" not in ('sending','paused','done') or "wa_campaigns"."started_at" is not null),
  	CONSTRAINT "wa_campaigns_ended" CHECK (("wa_campaigns"."status" in ('done','stopped')) = ("wa_campaigns"."ended_at" is not null)),
  	CONSTRAINT "wa_campaigns_list_deleted" CHECK ("wa_campaigns"."list_deleted_at" is null or ("wa_campaigns"."ended_at" is not null and "wa_campaigns"."final_counts" is not null)),
  	CONSTRAINT "wa_campaigns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action,
  	CONSTRAINT "wa_campaigns_started_by_users_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action
  );
  CREATE TABLE IF NOT EXISTS "wa_campaign_recipients" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"campaign_id" uuid NOT NULL,
  	"phone" text NOT NULL,
  	"user_id" uuid,
  	"language" text NOT NULL,
  	"status" text DEFAULT 'pending' NOT NULL,
  	"reason" text,
  	"batch_no" integer,
  	"outbox_id" uuid,
  	"queued_at" timestamp with time zone,
  	"sent_at" timestamp with time zone,
  	"delivered_at" timestamp with time zone,
  	"read_at" timestamp with time zone,
  	"failed_at" timestamp with time zone,
  	"opted_out_at" timestamp with time zone,
  	"created_by" uuid,
  	"version" integer DEFAULT 1 NOT NULL,
  	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  	CONSTRAINT "wa_campaign_recipients_phone_format" CHECK ("wa_campaign_recipients"."phone" ~ '^\+[1-9][0-9]{7,14}$'),
  	CONSTRAINT "wa_campaign_recipients_language_valid" CHECK ("wa_campaign_recipients"."language" in ('en','hi')),
  	CONSTRAINT "wa_campaign_recipients_status_valid" CHECK ("wa_campaign_recipients"."status" in ('pending','queued','sent','delivered','read','failed','opted_out','skipped')),
  	CONSTRAINT "wa_campaign_recipients_reason_format" CHECK ("wa_campaign_recipients"."reason" is null or "wa_campaign_recipients"."reason" ~ '^[a-z][A-Za-z0-9_]{1,47}$'),
  	CONSTRAINT "wa_campaign_recipients_explained" CHECK ("wa_campaign_recipients"."status" not in ('failed','opted_out','skipped') or "wa_campaign_recipients"."reason" is not null),
  	CONSTRAINT "wa_campaign_recipients_pending_clean" CHECK ("wa_campaign_recipients"."status" <> 'pending' or ("wa_campaign_recipients"."batch_no" is null and "wa_campaign_recipients"."outbox_id" is null and "wa_campaign_recipients"."queued_at" is null and "wa_campaign_recipients"."sent_at" is null)),
  	CONSTRAINT "wa_campaign_recipients_campaign_id_wa_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."wa_campaigns"("id") ON DELETE cascade ON UPDATE no action,
  	CONSTRAINT "wa_campaign_recipients_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action,
  	CONSTRAINT "wa_campaign_recipients_outbox_id_notification_outbox_id_fk" FOREIGN KEY ("outbox_id") REFERENCES "public"."notification_outbox"("id") ON DELETE set null ON UPDATE no action,
  	CONSTRAINT "wa_campaign_recipients_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action
  );
  CREATE TABLE IF NOT EXISTS "wa_campaign_reached" (
  	"once_group" text NOT NULL,
  	"number_index" text NOT NULL,
  	"recipient_id" uuid,
  	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
  	CONSTRAINT "wa_campaign_reached_pk" PRIMARY KEY("once_group","number_index"),
  	CONSTRAINT "wa_campaign_reached_once_format" CHECK ("wa_campaign_reached"."once_group" ~ '^[a-z][a-z0-9_]{2,39}$'),
  	CONSTRAINT "wa_campaign_reached_index_format" CHECK ("wa_campaign_reached"."number_index" ~ '^[A-Za-z0-9_-]{43}$'),
  	CONSTRAINT "wa_campaign_reached_recipient_id_wa_campaign_recipients_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."wa_campaign_recipients"("id") ON DELETE set null ON UPDATE no action
  );
  CREATE TABLE IF NOT EXISTS "wa_campaign_events" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"campaign_id" uuid NOT NULL,
  	"kind" text NOT NULL,
  	"from_status" text,
  	"to_status" text,
  	"reason" text,
  	"code" text,
  	"batch_no" integer,
  	"count" integer,
  	"actor_user_id" uuid,
  	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
  	CONSTRAINT "wa_campaign_events_kind_valid" CHECK ("wa_campaign_events"."kind" in ('created','edited','list_built','moved','batch_queued','held_daily_limit','held_no_answer','limit_changed','test_sent','list_deleted')),
  	CONSTRAINT "wa_campaign_events_from_valid" CHECK ("wa_campaign_events"."from_status" is null or "wa_campaign_events"."from_status" in ('draft','ready','sending','paused','done','stopped')),
  	CONSTRAINT "wa_campaign_events_to_valid" CHECK ("wa_campaign_events"."to_status" is null or "wa_campaign_events"."to_status" in ('draft','ready','sending','paused','done','stopped')),
  	CONSTRAINT "wa_campaign_events_reason_valid" CHECK ("wa_campaign_events"."reason" is null or "wa_campaign_events"."reason" in ('staff','failed_share','stopped_share','meta_rate_limit','meta_policy','meta_account','template_error','template_paused','template_disabled','template_not_approved','template_over','quality_drop','account_restricted','idle')),
  	CONSTRAINT "wa_campaign_events_code_format" CHECK ("wa_campaign_events"."code" is null or "wa_campaign_events"."code" ~ '^[a-z][A-Za-z0-9_]{1,47}$'),
  	CONSTRAINT "wa_campaign_events_count" CHECK ("wa_campaign_events"."count" is null or "wa_campaign_events"."count" >= 0),
  	CONSTRAINT "wa_campaign_events_campaign_id_wa_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."wa_campaigns"("id") ON DELETE restrict ON UPDATE no action
  );
  CREATE INDEX IF NOT EXISTS "wa_campaign_events_campaign_idx" ON "wa_campaign_events" USING btree ("campaign_id","created_at","id");
  CREATE UNIQUE INDEX IF NOT EXISTS "wa_campaign_reached_recipient_uq" ON "wa_campaign_reached" USING btree ("recipient_id") WHERE "wa_campaign_reached"."recipient_id" is not null;
  CREATE INDEX IF NOT EXISTS "wa_campaign_reached_created_idx" ON "wa_campaign_reached" USING btree ("created_at");
  CREATE UNIQUE INDEX IF NOT EXISTS "wa_campaign_recipients_once_uq" ON "wa_campaign_recipients" USING btree ("campaign_id","phone");
  CREATE INDEX IF NOT EXISTS "wa_campaign_recipients_next_idx" ON "wa_campaign_recipients" USING btree ("campaign_id","status","id");
  CREATE INDEX IF NOT EXISTS "wa_campaign_recipients_batch_idx" ON "wa_campaign_recipients" USING btree ("campaign_id","batch_no") WHERE "wa_campaign_recipients"."batch_no" is not null;
  CREATE INDEX IF NOT EXISTS "wa_campaign_recipients_phone_idx" ON "wa_campaign_recipients" USING btree ("phone");
  CREATE INDEX IF NOT EXISTS "wa_campaign_recipients_user_idx" ON "wa_campaign_recipients" USING btree ("user_id") WHERE "wa_campaign_recipients"."user_id" is not null;
  CREATE INDEX IF NOT EXISTS "wa_campaign_recipients_created_by_idx" ON "wa_campaign_recipients" USING btree ("created_by") WHERE "wa_campaign_recipients"."created_by" is not null;
  CREATE UNIQUE INDEX IF NOT EXISTS "wa_campaign_recipients_outbox_uq" ON "wa_campaign_recipients" USING btree ("outbox_id") WHERE "wa_campaign_recipients"."outbox_id" is not null;
  CREATE INDEX IF NOT EXISTS "wa_campaigns_status_idx" ON "wa_campaigns" USING btree ("status","ended_at");
  CREATE INDEX IF NOT EXISTS "wa_campaigns_created_idx" ON "wa_campaigns" USING btree ("created_at","id");
  CREATE INDEX IF NOT EXISTS "wa_campaigns_created_by_idx" ON "wa_campaigns" USING btree ("created_by");
  CREATE INDEX IF NOT EXISTS "wa_campaigns_started_by_idx" ON "wa_campaigns" USING btree ("started_by");
  ALTER TABLE public.wa_campaigns ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.wa_campaign_recipients ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.wa_campaign_reached ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.wa_campaign_events ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.wa_campaigns, public.wa_campaign_recipients, public.wa_campaign_reached, public.wa_campaign_events
    FROM anon, authenticated;
  CREATE OR REPLACE TRIGGER wa_campaigns_bump_version BEFORE UPDATE ON public.wa_campaigns
    FOR EACH ROW EXECUTE FUNCTION public.bump_version();
  CREATE OR REPLACE TRIGGER wa_campaigns_touch_updated_at BEFORE UPDATE ON public.wa_campaigns
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
  CREATE OR REPLACE TRIGGER wa_campaign_recipients_bump_version BEFORE UPDATE ON public.wa_campaign_recipients
    FOR EACH ROW EXECUTE FUNCTION public.bump_version();
  CREATE OR REPLACE TRIGGER wa_campaign_recipients_touch_updated_at BEFORE UPDATE ON public.wa_campaign_recipients
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
  CREATE OR REPLACE TRIGGER wa_campaign_events_append_only BEFORE UPDATE OR DELETE ON public.wa_campaign_events
    FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();
  -- Last: it locks the list every message is checked against, so nothing of this block may wait while it is held.
  ALTER TABLE "whatsapp_optouts" ADD COLUMN IF NOT EXISTS "marketing_off_at" timestamp with time zone;
END
$$;
