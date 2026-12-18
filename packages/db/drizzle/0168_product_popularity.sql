-- Ranking v2 (founder 2026-12-18, spec 02 "Ranking v2"): `product_popularity` holds one hourly-recomputed popularity score per product and
-- city (orders, cart adds and views of the last 30 days, exponential decay with a 10-day half-life, ln(1+x) normalised to 0..1 inside the
-- city), plus the city's approved-review average for the quality term. Written only by `refreshProductPopularity` (worker); read by the
-- catalogue ranking by primary key. A product with no row has no history and ranks with a neutral prior. New empty table; additive;
-- RLS deny-all (API and worker only).
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "product_popularity" (
	"product_id" uuid NOT NULL,
	"city_id" uuid NOT NULL,
	"score" double precision,
	"orders_30d" integer DEFAULT 0 NOT NULL,
	"carts_30d" integer DEFAULT 0 NOT NULL,
	"views_30d" integer DEFAULT 0 NOT NULL,
	"rating_avg" double precision,
	"rating_count" integer DEFAULT 0 NOT NULL,
	"computed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "product_popularity_product_id_city_id_pk" PRIMARY KEY("product_id","city_id"),
	CONSTRAINT "product_popularity_score_range" CHECK ("product_popularity"."score" is null or ("product_popularity"."score" >= 0 and "product_popularity"."score" <= 1)),
	CONSTRAINT "product_popularity_counts_valid" CHECK ("product_popularity"."orders_30d" >= 0 and "product_popularity"."carts_30d" >= 0 and "product_popularity"."views_30d" >= 0 and "product_popularity"."rating_count" >= 0),
	CONSTRAINT "product_popularity_rating_range" CHECK ("product_popularity"."rating_avg" is null or ("product_popularity"."rating_avg" >= 1 and "product_popularity"."rating_avg" <= 5))
);
--> statement-breakpoint
ALTER TABLE "product_popularity" ADD CONSTRAINT "product_popularity_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_popularity" ADD CONSTRAINT "product_popularity_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_popularity_city_id_idx" ON "product_popularity" USING btree ("city_id");--> statement-breakpoint
ALTER TABLE public.product_popularity ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.product_popularity FROM anon, authenticated;
