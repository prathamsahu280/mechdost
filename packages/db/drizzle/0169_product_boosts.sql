-- Product ranking boosts (founder 2026-12-18, spec 02 "Boosts and Sponsored"). Staff lift or pin a product for a period, in one
-- city or all (`city_id` null). A PAID placement is `sponsored` (reason code `sponsored`, a CHECK keeps the two together) and the
-- customer sees a "Sponsored" tag. Pin limits (3 overlapping pins per category and city) are held by the repository under a
-- per-category advisory lock; removal is soft (`deleted_at`). `product_boost_events` is append-only history (no foreign keys, like
-- `audit_log`). New empty tables; additive; RLS deny-all (API only). Numbered 0169 (0168 belongs to the ranking-core branch).
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "product_boosts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"city_id" uuid,
	"kind" text NOT NULL,
	"weight" integer NOT NULL,
	"sponsored" boolean DEFAULT false NOT NULL,
	"sponsor_note" text,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"reason_code" text NOT NULL,
	"note" text,
	"deleted_at" timestamp with time zone,
	"created_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_boosts_kind_valid" CHECK ("product_boosts"."kind" in ('boost','pin')),
	CONSTRAINT "product_boosts_weight_range" CHECK ("product_boosts"."weight" between 1 and 100),
	CONSTRAINT "product_boosts_reason_valid" CHECK ("product_boosts"."reason_code" in ('promotion','new_launch','clearance','sponsored','other')),
	CONSTRAINT "product_boosts_window_valid" CHECK ("product_boosts"."ends_at" > "product_boosts"."starts_at"),
	CONSTRAINT "product_boosts_sponsored_reason" CHECK ("product_boosts"."sponsored" = ("product_boosts"."reason_code" = 'sponsored')),
	CONSTRAINT "product_boosts_sponsor_note_needed" CHECK (not "product_boosts"."sponsored" or "product_boosts"."sponsor_note" is not null),
	CONSTRAINT "product_boosts_sponsor_note_len" CHECK ("product_boosts"."sponsor_note" is null or char_length("product_boosts"."sponsor_note") between 2 and 200),
	CONSTRAINT "product_boosts_note_len" CHECK ("product_boosts"."note" is null or char_length("product_boosts"."note") between 1 and 300),
	CONSTRAINT "product_boosts_pin_weight" CHECK ("product_boosts"."kind" <> 'pin' or "product_boosts"."weight" = 100)
);
--> statement-breakpoint
CREATE TABLE "product_boost_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"boost_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"actor_user_id" uuid,
	"kind" text NOT NULL,
	"props" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_boost_events_kind_valid" CHECK ("product_boost_events"."kind" in ('created','updated','ended'))
);
--> statement-breakpoint
ALTER TABLE "product_boosts" ADD CONSTRAINT "product_boosts_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_boosts" ADD CONSTRAINT "product_boosts_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_boosts" ADD CONSTRAINT "product_boosts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_boosts_city_ends_idx" ON "product_boosts" USING btree ("city_id","ends_at") WHERE "product_boosts"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "product_boosts_product_idx" ON "product_boosts" USING btree ("product_id","ends_at") WHERE "product_boosts"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "product_boosts_created_by_idx" ON "product_boosts" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "product_boost_events_boost_idx" ON "product_boost_events" USING btree ("boost_id","created_at");--> statement-breakpoint
CREATE INDEX "product_boost_events_actor_idx" ON "product_boost_events" USING btree ("actor_user_id");--> statement-breakpoint
ALTER TABLE public.product_boosts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.product_boost_events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.product_boosts, public.product_boost_events FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER product_boosts_bump_version BEFORE UPDATE ON public.product_boosts
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER product_boosts_touch_updated_at BEFORE UPDATE ON public.product_boosts
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER product_boost_events_append_only BEFORE UPDATE OR DELETE ON public.product_boost_events
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();
