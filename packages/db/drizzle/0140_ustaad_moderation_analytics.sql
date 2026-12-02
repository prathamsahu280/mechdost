-- Safe migration (drizzle-postgis-supabase § 4): give up rather than queue behind a long lock on ustaad_posts.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "ustaad_analytics_daily" (
	"day" date NOT NULL,
	"city_id" uuid NOT NULL,
	"metric" text NOT NULL,
	"dim" text DEFAULT 'all' NOT NULL,
	"dim_value" text DEFAULT 'all' NOT NULL,
	"value" bigint NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ustaad_analytics_daily_day_city_id_metric_dim_dim_value_pk" PRIMARY KEY("day","city_id","metric","dim","dim_value"),
	CONSTRAINT "ustaad_analytics_daily_dim_valid" CHECK ("ustaad_analytics_daily"."dim" in ('all','level','speciality','pincode','tag','member','reason')),
	CONSTRAINT "ustaad_analytics_daily_value_nonneg" CHECK ("ustaad_analytics_daily"."value" >= 0),
	CONSTRAINT "ustaad_analytics_daily_metric_format" CHECK ("ustaad_analytics_daily"."metric" ~ '^[a-z][a-z0-9_]{0,47}$'),
	CONSTRAINT "ustaad_analytics_daily_dim_value_len" CHECK (char_length("ustaad_analytics_daily"."dim_value") between 1 and 64)
);
--> statement-breakpoint
CREATE TABLE "ustaad_member_active_days" (
	"day" date NOT NULL,
	"member_id" uuid NOT NULL,
	"city_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ustaad_member_active_days_day_member_id_pk" PRIMARY KEY("day","member_id")
);
--> statement-breakpoint
ALTER TABLE "ustaad_posts" ADD COLUMN "pinned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ustaad_posts" ADD COLUMN "pin_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ustaad_posts" ADD COLUMN "pinned_by" uuid;--> statement-breakpoint
ALTER TABLE "ustaad_posts" ADD COLUMN "featured_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ustaad_posts" ADD COLUMN "featured_by" uuid;--> statement-breakpoint
ALTER TABLE "ustaad_analytics_daily" ADD CONSTRAINT "ustaad_analytics_daily_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_member_active_days" ADD CONSTRAINT "ustaad_member_active_days_member_id_ustaad_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."ustaad_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_member_active_days" ADD CONSTRAINT "ustaad_member_active_days_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ustaad_analytics_daily_city_id_day_index" ON "ustaad_analytics_daily" USING btree ("city_id","day");--> statement-breakpoint
CREATE INDEX "ustaad_member_active_days_city_id_day_index" ON "ustaad_member_active_days" USING btree ("city_id","day");--> statement-breakpoint
CREATE INDEX "ustaad_member_active_days_member_id_day_index" ON "ustaad_member_active_days" USING btree ("member_id","day");--> statement-breakpoint
ALTER TABLE "ustaad_posts" ADD CONSTRAINT "ustaad_posts_pinned_by_users_id_fk" FOREIGN KEY ("pinned_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_posts" ADD CONSTRAINT "ustaad_posts_featured_by_users_id_fk" FOREIGN KEY ("featured_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ustaad_members_joined_brin" ON "ustaad_members" USING brin ("joined_at");--> statement-breakpoint
CREATE INDEX "ustaad_izzat_ledger_created_brin" ON "ustaad_izzat_ledger" USING brin ("created_at");--> statement-breakpoint
CREATE INDEX "ustaad_answers_created_brin" ON "ustaad_answers" USING brin ("created_at");--> statement-breakpoint
CREATE INDEX "ustaad_questions_created_brin" ON "ustaad_questions" USING brin ("created_at");--> statement-breakpoint
CREATE INDEX "ustaad_comments_created_brin" ON "ustaad_comments" USING brin ("created_at");--> statement-breakpoint
CREATE INDEX "ustaad_posts_pinned_idx" ON "ustaad_posts" USING btree ("city_id","pinned_at" DESC NULLS LAST) WHERE "ustaad_posts"."pinned_at" is not null;--> statement-breakpoint
CREATE INDEX "ustaad_posts_featured_idx" ON "ustaad_posts" USING btree ("city_id","featured_until") WHERE "ustaad_posts"."featured_until" is not null;--> statement-breakpoint
CREATE INDEX "ustaad_posts_pinned_by_index" ON "ustaad_posts" USING btree ("pinned_by");--> statement-breakpoint
CREATE INDEX "ustaad_posts_featured_by_index" ON "ustaad_posts" USING btree ("featured_by");--> statement-breakpoint
CREATE INDEX "ustaad_posts_created_brin" ON "ustaad_posts" USING brin ("created_at");--> statement-breakpoint
CREATE INDEX "ustaad_reactions_created_brin" ON "ustaad_reactions" USING brin ("created_at");--> statement-breakpoint
CREATE INDEX "ustaad_saves_created_brin" ON "ustaad_saves" USING brin ("created_at");--> statement-breakpoint
CREATE INDEX "ustaad_follows_created_brin" ON "ustaad_follows" USING brin ("created_at");--> statement-breakpoint
CREATE INDEX "ustaad_messages_created_brin" ON "ustaad_messages" USING brin ("created_at");--> statement-breakpoint
CREATE INDEX "ustaad_moderation_actions_created_brin" ON "ustaad_moderation_actions" USING brin ("created_at");--> statement-breakpoint
CREATE INDEX "ustaad_reports_created_brin" ON "ustaad_reports" USING brin ("created_at");--> statement-breakpoint
ALTER TABLE "ustaad_posts" ADD CONSTRAINT "ustaad_posts_pin_shape" CHECK (("ustaad_posts"."pin_until" is null or "ustaad_posts"."pinned_at" is not null) and ("ustaad_posts"."pinned_at" is null or "ustaad_posts"."kind" <> 'story') and (("ustaad_posts"."pinned_at" is null and "ustaad_posts"."featured_until" is null) or "ustaad_posts"."status" = 'visible'));--> statement-breakpoint
-- Network analytics (founder 2026-12-02): written by the API touch and the worker, read by the admin API only.
ALTER TABLE public.ustaad_analytics_daily ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ustaad_analytics_daily FROM anon, authenticated;--> statement-breakpoint
ALTER TABLE public.ustaad_member_active_days ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ustaad_member_active_days FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER ustaad_analytics_daily_bump_version BEFORE UPDATE ON public.ustaad_analytics_daily
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER ustaad_analytics_daily_touch_updated_at BEFORE UPDATE ON public.ustaad_analytics_daily
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
-- A post that leaves `visible` (removed, held, hidden by its author, taken down) stops being pinned or featured in the
-- same statement, whichever path moved it (founder 2026-12-02: a removed or held post cannot stay pinned).
CREATE OR REPLACE FUNCTION public.ustaad_posts_unpin_on_hide() RETURNS trigger LANGUAGE plpgsql
  SET search_path = public AS $$
BEGIN
  IF NEW.status <> 'visible' THEN
    NEW.pinned_at := NULL;
    NEW.pin_until := NULL;
    NEW.pinned_by := NULL;
    NEW.featured_until := NULL;
    NEW.featured_by := NULL;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER ustaad_posts_unpin_on_hide BEFORE UPDATE OF status ON public.ustaad_posts
  FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status) EXECUTE FUNCTION public.ustaad_posts_unpin_on_hide();