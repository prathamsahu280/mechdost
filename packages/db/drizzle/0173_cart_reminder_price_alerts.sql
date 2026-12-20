-- Cart reminders and price / back-in-stock alerts (founder 2026-12-21; spec 10 "Cart reminders and alerts").
-- Two new tables (additive, safe before the code), one new consent purpose `price_alerts` and one new preference category
-- `cart_reminders` (both are CHECK lists, widened with NOT VALID then VALIDATE so nothing is locked for long).
-- Apply by hand before the deploy. RLS deny-all on both tables (API and worker only).
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "engagement_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dedupe_key" text NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"ref_id" uuid NOT NULL,
	"step" smallint DEFAULT 1 NOT NULL,
	"channels" text[] DEFAULT '{}'::text[] NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "engagement_sends_kind_valid" CHECK ("engagement_sends"."kind" in ('cart_reminder','price_drop','back_in_stock')),
	CONSTRAINT "engagement_sends_step" CHECK ("engagement_sends"."step" between 1 and 2)
);
--> statement-breakpoint
CREATE TABLE "price_alert_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"city_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"base_price_paise" bigint,
	"source" text DEFAULT 'product_page' NOT NULL,
	"notice_version" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"fired_at" timestamp with time zone,
	"fired_price_paise" bigint,
	"cancelled_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_alert_kind_valid" CHECK ("price_alert_subscriptions"."kind" in ('price_drop','back_in_stock')),
	CONSTRAINT "price_alert_status_valid" CHECK ("price_alert_subscriptions"."status" in ('active','fired','cancelled','expired')),
	CONSTRAINT "price_alert_source_valid" CHECK ("price_alert_subscriptions"."source" in ('product_page','account')),
	CONSTRAINT "price_alert_base_price" CHECK (("price_alert_subscriptions"."kind" = 'price_drop' and "price_alert_subscriptions"."base_price_paise" is not null and "price_alert_subscriptions"."base_price_paise" > 0) or ("price_alert_subscriptions"."kind" = 'back_in_stock' and "price_alert_subscriptions"."base_price_paise" is null)),
	CONSTRAINT "price_alert_fired_amount" CHECK ("price_alert_subscriptions"."fired_price_paise" is null or "price_alert_subscriptions"."fired_price_paise" >= 0)
);
--> statement-breakpoint
ALTER TABLE "engagement_sends" ADD CONSTRAINT "engagement_sends_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_alert_subscriptions" ADD CONSTRAINT "price_alert_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_alert_subscriptions" ADD CONSTRAINT "price_alert_subscriptions_variant_id_product_variants_id_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_alert_subscriptions" ADD CONSTRAINT "price_alert_subscriptions_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "carts_active_updated_idx" ON "carts" USING btree ("updated_at","id") WHERE "carts"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "engagement_sends_dedupe_uq" ON "engagement_sends" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "engagement_sends_user_idx" ON "engagement_sends" USING btree ("user_id","sent_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "engagement_sends_ref_idx" ON "engagement_sends" USING btree ("ref_id");--> statement-breakpoint
CREATE UNIQUE INDEX "price_alert_one_active_uq" ON "price_alert_subscriptions" USING btree ("user_id","variant_id","city_id","kind") WHERE "price_alert_subscriptions"."status" = 'active';--> statement-breakpoint
CREATE INDEX "price_alert_active_idx" ON "price_alert_subscriptions" USING btree ("kind","variant_id") WHERE "price_alert_subscriptions"."status" = 'active';--> statement-breakpoint
CREATE INDEX "price_alert_user_idx" ON "price_alert_subscriptions" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "price_alert_expiry_idx" ON "price_alert_subscriptions" USING btree ("expires_at") WHERE "price_alert_subscriptions"."status" = 'active';--> statement-breakpoint
ALTER TABLE "consents" DROP CONSTRAINT "consents_purpose_valid";--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_purpose_valid" CHECK ("consents"."purpose" in ('account','marketing','analytics','personalisation','location','share_with_partner','whatsapp','price_alerts','garage_ai','ustaad_profile','ustaad_directory','ustaad_training','ustaad_offers','ustaad_location_verify','ustaad_zone_count','ustaad_exact_pin','ustaad_voice','ustaad_correction','ustaad_ml_training','ustaad_public_recognition')) NOT VALID;--> statement-breakpoint
ALTER TABLE "consents" VALIDATE CONSTRAINT "consents_purpose_valid";--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notif_pref_category_valid";--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notif_pref_category_valid" CHECK ("notification_preferences"."category" in ('transactional','promotional','reminders','price_alerts','cart_reminders')) NOT VALID;--> statement-breakpoint
ALTER TABLE "notification_preferences" VALIDATE CONSTRAINT "notif_pref_category_valid";--> statement-breakpoint
ALTER TABLE public.engagement_sends ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.price_alert_subscriptions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.engagement_sends FROM anon, authenticated;--> statement-breakpoint
REVOKE ALL ON public.price_alert_subscriptions FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER price_alert_subscriptions_bump_version BEFORE UPDATE ON public.price_alert_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER price_alert_subscriptions_touch_updated_at BEFORE UPDATE ON public.price_alert_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
