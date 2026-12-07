-- Area leaderboard and Ustaad of the Month (founder 2026-12-08; spec 23 § 9.7, § 9.8). API only: RLS on, no grants.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "ustaad_hunar_monthly" (
	"member_id" uuid NOT NULL,
	"month" date NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ustaad_hunar_monthly_member_id_month_pk" PRIMARY KEY("member_id","month"),
	CONSTRAINT "ustaad_hunar_monthly_first_day" CHECK (extract(day from "ustaad_hunar_monthly"."month") = 1)
);
--> statement-breakpoint
CREATE TABLE "ustaad_month_awards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"city_id" uuid NOT NULL,
	"month" date NOT NULL,
	"member_id" uuid NOT NULL,
	"coins" integer NOT NULL,
	"coin_entry_id" uuid,
	"post_id" uuid,
	"public_consent" text DEFAULT 'asked' NOT NULL,
	"consent_at" timestamp with time zone,
	"snapshot" jsonb NOT NULL,
	"picked_by" uuid NOT NULL,
	"note" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ustaad_month_awards_first_day" CHECK (extract(day from "ustaad_month_awards"."month") = 1),
	CONSTRAINT "ustaad_month_awards_coins" CHECK ("ustaad_month_awards"."coins" between 0 and 5000),
	CONSTRAINT "ustaad_month_awards_consent_valid" CHECK ("ustaad_month_awards"."public_consent" in ('asked','granted','declined')),
	CONSTRAINT "ustaad_month_awards_note_len" CHECK ("ustaad_month_awards"."note" is null or char_length("ustaad_month_awards"."note") <= 200),
	CONSTRAINT "ustaad_month_awards_snapshot_typed" CHECK ("ustaad_month_awards"."snapshot" ? 'schema_version')
);
--> statement-breakpoint
ALTER TABLE "consents" DROP CONSTRAINT "consents_purpose_valid";--> statement-breakpoint
ALTER TABLE "coin_ledger" DROP CONSTRAINT "coin_ledger_reason_code_valid";--> statement-breakpoint
ALTER TABLE "ustaad_badges" DROP CONSTRAINT "ustaad_badges_rule_typed";--> statement-breakpoint
ALTER TABLE "ustaad_hunar_monthly" ADD CONSTRAINT "ustaad_hunar_monthly_member_id_ustaad_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."ustaad_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_month_awards" ADD CONSTRAINT "ustaad_month_awards_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_month_awards" ADD CONSTRAINT "ustaad_month_awards_member_id_ustaad_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."ustaad_members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_month_awards" ADD CONSTRAINT "ustaad_month_awards_coin_entry_id_coin_ledger_id_fk" FOREIGN KEY ("coin_entry_id") REFERENCES "public"."coin_ledger"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_month_awards" ADD CONSTRAINT "ustaad_month_awards_post_id_ustaad_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."ustaad_posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_month_awards" ADD CONSTRAINT "ustaad_month_awards_picked_by_users_id_fk" FOREIGN KEY ("picked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ustaad_hunar_monthly_board_idx" ON "ustaad_hunar_monthly" USING btree ("month","points" DESC NULLS LAST,"member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ustaad_month_awards_city_month_uq" ON "ustaad_month_awards" USING btree ("city_id","month");--> statement-breakpoint
CREATE INDEX "ustaad_month_awards_member_id_month_index" ON "ustaad_month_awards" USING btree ("member_id","month");--> statement-breakpoint
CREATE INDEX "ustaad_month_awards_month_index" ON "ustaad_month_awards" USING btree ("month");--> statement-breakpoint
CREATE INDEX "ustaad_month_awards_picked_by_index" ON "ustaad_month_awards" USING btree ("picked_by");--> statement-breakpoint
CREATE INDEX "ustaad_month_awards_coin_entry_id_index" ON "ustaad_month_awards" USING btree ("coin_entry_id");--> statement-breakpoint
CREATE INDEX "ustaad_month_awards_post_id_index" ON "ustaad_month_awards" USING btree ("post_id");--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_purpose_valid" CHECK ("consents"."purpose" in ('account','marketing','analytics','personalisation','location','share_with_partner','whatsapp','garage_ai','ustaad_profile','ustaad_directory','ustaad_training','ustaad_offers','ustaad_location_verify','ustaad_zone_count','ustaad_exact_pin','ustaad_voice','ustaad_correction','ustaad_ml_training','ustaad_public_recognition'));--> statement-breakpoint
ALTER TABLE "coin_ledger" ADD CONSTRAINT "coin_ledger_reason_code_valid" CHECK ("coin_ledger"."reason_code" is null or "coin_ledger"."reason_code" in ('order','first_order','workshop_booking','goodwill','service_recovery','promotion','correction','fraud_reversal','other','ustaad_of_month','order_redeem','order_cancelled','expired'));--> statement-breakpoint
ALTER TABLE "ustaad_badges" ADD CONSTRAINT "ustaad_badges_rule_typed" CHECK ("ustaad_badges"."rule" ? 'schema_version' and ("ustaad_badges"."rule" ->> 'kind') in ('best_answers_with_tag','helpful_answers_in_segment','apprentice_answers_in_week','first_post','first_question','first_answer','founding','staff_award'));--> statement-breakpoint
ALTER TABLE public.ustaad_hunar_monthly ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ustaad_month_awards ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ustaad_hunar_monthly, public.ustaad_month_awards FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER ustaad_month_awards_bump_version BEFORE UPDATE ON public.ustaad_month_awards
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER ustaad_month_awards_touch_updated_at BEFORE UPDATE ON public.ustaad_month_awards
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER ustaad_hunar_monthly_touch_updated_at BEFORE UPDATE ON public.ustaad_hunar_monthly
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
-- The monthly roll-up follows every ledger insert in the same transaction (the ledger is append-only, so insert is
-- the only path). One upsert, no read-then-write; the IST month of the row's created_at.
CREATE OR REPLACE FUNCTION public.ustaad_hunar_monthly_add() RETURNS trigger
  LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  INSERT INTO public.ustaad_hunar_monthly AS m (member_id, month, points, updated_at)
  VALUES (NEW.member_id, date_trunc('month', NEW.created_at AT TIME ZONE 'Asia/Kolkata')::date, NEW.delta, now())
  ON CONFLICT (member_id, month) DO UPDATE SET points = m.points + EXCLUDED.points, updated_at = now();
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER ustaad_izzat_ledger_monthly AFTER INSERT ON public.ustaad_izzat_ledger
  FOR EACH ROW EXECUTE FUNCTION public.ustaad_hunar_monthly_add();--> statement-breakpoint
-- Backfill from the ledger written before this migration.
INSERT INTO public.ustaad_hunar_monthly (member_id, month, points, updated_at)
SELECT member_id, date_trunc('month', created_at AT TIME ZONE 'Asia/Kolkata')::date, sum(delta)::int, now()
FROM public.ustaad_izzat_ledger
GROUP BY 1, 2
ON CONFLICT (member_id, month) DO NOTHING;--> statement-breakpoint
-- The Ustaad of the Month badge (§ 9.3): awarded only by the pick (rule kind staff_award, the badge job skips it).
INSERT INTO public.ustaad_badges (code, name_en, name_hi, rule_en, rule_hi, icon, kind, rule, active)
VALUES ('ustaad_of_month', 'Ustaad of the Month', 'महीने का उस्ताद', 'Picked by MechDost as the Ustaad of the Month in your city', 'आपके शहर में MechDost ने महीने का उस्ताद चुना', 'trophy', 'fun', '{"schema_version":1,"kind":"staff_award"}', true)
ON CONFLICT (code) DO NOTHING;