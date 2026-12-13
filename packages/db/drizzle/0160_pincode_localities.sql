-- Area names that lead to a PIN code (founder 2026-12-13: "customers should be able to search by area name"; spec 15). Additive; loaded by `pnpm db:seed:pincode-localities`.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "pincode_localities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pincode" text NOT NULL,
	"name_en" text NOT NULL,
	"name_hi" text,
	"name_hi_source" text,
	"kind" text NOT NULL,
	"office_type" text,
	"rank" smallint NOT NULL,
	"source" text NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"via" text,
	"key_en" text NOT NULL,
	"words_en" text NOT NULL,
	"key_hi" text,
	"words_hi" text,
	"admin_edited" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pincode_localities_pin_format" CHECK ("pincode_localities"."pincode" ~ '^[1-9][0-9]{5}$'),
	CONSTRAINT "pincode_localities_kind_valid" CHECK ("pincode_localities"."kind" in ('post_office','neighbourhood','alias')),
	CONSTRAINT "pincode_localities_source_valid" CHECK ("pincode_localities"."source" in ('india_post_2026','mechdost_seed','mechdost_alias','admin')),
	CONSTRAINT "pincode_localities_hi_source_valid" CHECK (("pincode_localities"."name_hi" is null and "pincode_localities"."name_hi_source" is null) or ("pincode_localities"."name_hi" is not null and "pincode_localities"."name_hi_source" in ('official','curated','transliterated','admin'))),
	CONSTRAINT "pincode_localities_via_valid" CHECK ("pincode_localities"."via" is null or "pincode_localities"."via" in ('polygon','nearest_centre')),
	CONSTRAINT "pincode_localities_office_type" CHECK (("pincode_localities"."kind" = 'post_office') = ("pincode_localities"."office_type" is not null) and ("pincode_localities"."office_type" is null or "pincode_localities"."office_type" in ('HO','SO','BO'))),
	CONSTRAINT "pincode_localities_name_len" CHECK (char_length("pincode_localities"."name_en") between 2 and 120 and ("pincode_localities"."name_hi" is null or char_length("pincode_localities"."name_hi") between 1 and 120)),
	CONSTRAINT "pincode_localities_hi_is_devanagari" CHECK ("pincode_localities"."name_hi" is null or "pincode_localities"."name_hi" ~ '[ऀ-ॿ]'),
	CONSTRAINT "pincode_localities_key_present" CHECK (char_length("pincode_localities"."key_en") >= 1),
	CONSTRAINT "pincode_localities_rank" CHECK ("pincode_localities"."rank" between 0 and 100),
	CONSTRAINT "pincode_localities_latlng_pair" CHECK (("pincode_localities"."lat" is null) = ("pincode_localities"."lng" is null))
);
--> statement-breakpoint
ALTER TABLE "pincode_localities" ADD CONSTRAINT "pincode_localities_pincode_pincodes_pincode_fk" FOREIGN KEY ("pincode") REFERENCES "public"."pincodes"("pincode") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pincode_localities" ADD CONSTRAINT "pincode_localities_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pincode_localities_pin_key_uq" ON "pincode_localities" USING btree ("pincode","key_en");--> statement-breakpoint
CREATE INDEX "pincode_localities_key_prefix_idx" ON "pincode_localities" USING btree ("key_en" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "pincode_localities_key_trgm" ON "pincode_localities" USING gin ("key_en" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "pincode_localities_words_trgm" ON "pincode_localities" USING gin ("words_en" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "pincode_localities_key_hi_trgm" ON "pincode_localities" USING gin ("key_hi" gin_trgm_ops);--> statement-breakpoint
ALTER TABLE public.pincode_localities ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.pincode_localities FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER pincode_localities_bump_version BEFORE UPDATE ON public.pincode_localities
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER pincode_localities_touch_updated_at BEFORE UPDATE ON public.pincode_localities
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();