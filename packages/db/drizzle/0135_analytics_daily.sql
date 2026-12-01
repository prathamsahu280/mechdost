CREATE TABLE "analytics_daily" (
	"period" text NOT NULL,
	"day" date NOT NULL,
	"metric" text NOT NULL,
	"dim" text DEFAULT 'all' NOT NULL,
	"dim_value" text DEFAULT 'all' NOT NULL,
	"value" bigint NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analytics_daily_period_day_metric_dim_dim_value_pk" PRIMARY KEY("period","day","metric","dim","dim_value"),
	CONSTRAINT "analytics_daily_period_valid" CHECK ("analytics_daily"."period" in ('day', 'week', 'month')),
	CONSTRAINT "analytics_daily_dim_valid" CHECK ("analytics_daily"."dim" in ('all', 'device', 'source', 'section')),
	CONSTRAINT "analytics_daily_value_nonneg" CHECK ("analytics_daily"."value" >= 0),
	CONSTRAINT "analytics_daily_metric_format" CHECK ("analytics_daily"."metric" ~ '^[a-z][a-z0-9_]{0,47}$')
);
--> statement-breakpoint
-- Growth analytics roll-up (founder 2026-12-01): written by the worker, read by the admin API; no direct client access.
ALTER TABLE public.analytics_daily ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.analytics_daily FROM anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER analytics_daily_bump_version BEFORE UPDATE ON public.analytics_daily
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER analytics_daily_touch_updated_at BEFORE UPDATE ON public.analytics_daily
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
