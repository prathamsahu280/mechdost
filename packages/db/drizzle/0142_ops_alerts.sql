-- System health and ops alerts (founder 2026-12-02; spec 08, runbook monitoring.md "Ops alerts").
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "ops_alert_config" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"whatsapp_recipients" text[] DEFAULT '{}'::text[] NOT NULL,
	"whatsapp_min_level" text DEFAULT 'critical' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ops_alert_config_single" CHECK ("ops_alert_config"."id" = 1),
	CONSTRAINT "ops_alert_config_recipients" CHECK (cardinality("ops_alert_config"."whatsapp_recipients") <= 5),
	CONSTRAINT "ops_alert_config_level" CHECK ("ops_alert_config"."whatsapp_min_level" in ('warn','critical'))
);
--> statement-breakpoint
CREATE TABLE "ops_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"monitor_code" text NOT NULL,
	"kind" text NOT NULL,
	"level" text,
	"value" double precision,
	"period" text,
	"reason" text,
	"whatsapp_outcome" text NOT NULL,
	"email_outcome" text NOT NULL,
	"bell_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ops_alerts_monitor_valid" CHECK ("ops_alerts"."monitor_code" in ('resend_emails_month_pct','resend_emails_day_pct','supabase_db_pct','supabase_storage_pct','r2_storage_pct','r2_class_a_ops_pct','r2_class_b_ops_pct','ai_assistant_cap_pct','whatsapp_tier_pct','server_disk_pct','server_memory_pct','server_load_pct','db_reachable_state','db_connections_pct','worker_heartbeat_seconds','worker_sweep_stuck_seconds','outbox_oldest_seconds','outbox_failed_hour_count','whatsapp_quality_state','whatsapp_token_days','api_5xx_rate_bp','api_p95_ms','razorpay_webhook_failures_count','tls_web_days','tls_api_days')),
	CONSTRAINT "ops_alerts_kind_valid" CHECK ("ops_alerts"."kind" in ('alert','resolve','suppressed')),
	CONSTRAINT "ops_alerts_level_valid" CHECK ("ops_alerts"."level" is null or "ops_alerts"."level" in ('warn','critical')),
	CONSTRAINT "ops_alerts_reason_valid" CHECK ("ops_alerts"."reason" is null or "ops_alerts"."reason" in ('muted','flapping')),
	CONSTRAINT "ops_alerts_whatsapp_valid" CHECK ("ops_alerts"."whatsapp_outcome" in ('sent','failed','skipped','not_configured','no_recipients')),
	CONSTRAINT "ops_alerts_email_valid" CHECK ("ops_alerts"."email_outcome" in ('sent','failed','skipped','not_configured','no_recipients')),
	CONSTRAINT "ops_alerts_bell" CHECK ("ops_alerts"."bell_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ops_api_samples" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"instance" text NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	"requests" integer NOT NULL,
	"errors_5xx" integer NOT NULL,
	"p95_ms" integer NOT NULL,
	"webhook_failures" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ops_api_samples_numbers" CHECK ("ops_api_samples"."requests" >= 0 and "ops_api_samples"."errors_5xx" >= 0 and "ops_api_samples"."errors_5xx" <= "ops_api_samples"."requests" and "ops_api_samples"."p95_ms" >= 0 and "ops_api_samples"."webhook_failures" >= 0),
	CONSTRAINT "ops_api_samples_instance" CHECK (char_length("ops_api_samples"."instance") between 1 and 64)
);
--> statement-breakpoint
CREATE TABLE "ops_heartbeats" (
	"process" text PRIMARY KEY NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ops_heartbeats_process_valid" CHECK ("ops_heartbeats"."process" in ('worker','api'))
);
--> statement-breakpoint
CREATE TABLE "ops_monitor_settings" (
	"code" text PRIMARY KEY NOT NULL,
	"warn_value" integer,
	"critical_value" integer NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"muted_until" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ops_monitor_settings_code_valid" CHECK ("ops_monitor_settings"."code" in ('resend_emails_month_pct','resend_emails_day_pct','supabase_db_pct','supabase_storage_pct','r2_storage_pct','r2_class_a_ops_pct','r2_class_b_ops_pct','ai_assistant_cap_pct','whatsapp_tier_pct','server_disk_pct','server_memory_pct','server_load_pct','db_reachable_state','db_connections_pct','worker_heartbeat_seconds','worker_sweep_stuck_seconds','outbox_oldest_seconds','outbox_failed_hour_count','whatsapp_quality_state','whatsapp_token_days','api_5xx_rate_bp','api_p95_ms','razorpay_webhook_failures_count','tls_web_days','tls_api_days')),
	CONSTRAINT "ops_monitor_settings_numbers" CHECK ("ops_monitor_settings"."critical_value" >= 0 and ("ops_monitor_settings"."warn_value" is null or "ops_monitor_settings"."warn_value" >= 0))
);
--> statement-breakpoint
CREATE TABLE "ops_monitor_state" (
	"code" text PRIMARY KEY NOT NULL,
	"level" text DEFAULT 'unknown' NOT NULL,
	"value" double precision,
	"bad_streak" integer DEFAULT 0 NOT NULL,
	"good_streak" integer DEFAULT 0 NOT NULL,
	"open_level" text,
	"open_period" text,
	"last_alert_at" timestamp with time zone,
	"window_start" timestamp with time zone,
	"sends_in_window" integer DEFAULT 0 NOT NULL,
	"held" boolean DEFAULT false NOT NULL,
	"checked_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ops_monitor_state_code_valid" CHECK ("ops_monitor_state"."code" in ('resend_emails_month_pct','resend_emails_day_pct','supabase_db_pct','supabase_storage_pct','r2_storage_pct','r2_class_a_ops_pct','r2_class_b_ops_pct','ai_assistant_cap_pct','whatsapp_tier_pct','server_disk_pct','server_memory_pct','server_load_pct','db_reachable_state','db_connections_pct','worker_heartbeat_seconds','worker_sweep_stuck_seconds','outbox_oldest_seconds','outbox_failed_hour_count','whatsapp_quality_state','whatsapp_token_days','api_5xx_rate_bp','api_p95_ms','razorpay_webhook_failures_count','tls_web_days','tls_api_days')),
	CONSTRAINT "ops_monitor_state_level_valid" CHECK ("ops_monitor_state"."level" in ('ok','warn','critical','unknown','off')),
	CONSTRAINT "ops_monitor_state_open_valid" CHECK ("ops_monitor_state"."open_level" is null or "ops_monitor_state"."open_level" in ('warn','critical')),
	CONSTRAINT "ops_monitor_state_counts" CHECK ("ops_monitor_state"."bad_streak" >= 0 and "ops_monitor_state"."good_streak" >= 0 and "ops_monitor_state"."sends_in_window" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ops_alert_config" ADD CONSTRAINT "ops_alert_config_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ops_monitor_settings" ADD CONSTRAINT "ops_monitor_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ops_alert_config_updated_by_index" ON "ops_alert_config" USING btree ("updated_by");--> statement-breakpoint
CREATE INDEX "ops_alerts_created_idx" ON "ops_alerts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ops_alerts_monitor_created_idx" ON "ops_alerts" USING btree ("monitor_code","created_at");--> statement-breakpoint
CREATE INDEX "ops_api_samples_window_idx" ON "ops_api_samples" USING btree ("window_end");--> statement-breakpoint
CREATE INDEX "ops_monitor_settings_updated_by_index" ON "ops_monitor_settings" USING btree ("updated_by");--> statement-breakpoint
CREATE INDEX "outbox_failed_created_idx" ON "notification_outbox" USING btree ("created_at") WHERE "notification_outbox"."status" = 'failed';--> statement-breakpoint
CREATE INDEX "outbox_whatsapp_sent_idx" ON "notification_outbox" USING btree ("sent_at") WHERE "notification_outbox"."channel" = 'whatsapp' and "notification_outbox"."sent_at" is not null;--> statement-breakpoint
ALTER TABLE public.ops_monitor_state ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ops_monitor_settings ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ops_alert_config ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ops_alerts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ops_heartbeats ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ops_api_samples ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ops_monitor_state, public.ops_monitor_settings, public.ops_alert_config, public.ops_alerts, public.ops_heartbeats, public.ops_api_samples FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER ops_alerts_append_only BEFORE UPDATE OR DELETE ON public.ops_alerts
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();--> statement-breakpoint
CREATE TRIGGER ops_monitor_state_bump_version BEFORE UPDATE ON public.ops_monitor_state
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER ops_monitor_state_touch_updated_at BEFORE UPDATE ON public.ops_monitor_state
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER ops_monitor_settings_bump_version BEFORE UPDATE ON public.ops_monitor_settings
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER ops_monitor_settings_touch_updated_at BEFORE UPDATE ON public.ops_monitor_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER ops_alert_config_bump_version BEFORE UPDATE ON public.ops_alert_config
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER ops_alert_config_touch_updated_at BEFORE UPDATE ON public.ops_alert_config
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER ops_heartbeats_bump_version BEFORE UPDATE ON public.ops_heartbeats
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER ops_heartbeats_touch_updated_at BEFORE UPDATE ON public.ops_heartbeats
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
INSERT INTO public.ops_alert_config (id) VALUES (1) ON CONFLICT DO NOTHING;
