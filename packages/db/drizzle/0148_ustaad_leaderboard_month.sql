-- Area leaderboard and Ustaad of the Month (founder 2026-12-08; spec 23 § 9.7, § 9.8). API only: RLS on, no grants.
-- Constraints on existing tables are added NOT VALID (no long lock) and validated at the end (SHARE UPDATE EXCLUSIVE).
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "ustaad_hunar_monthly" (
	"member_id" uuid NOT NULL,
	"month" date NOT NULL,
	"city_id" uuid NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ustaad_hunar_monthly_member_id_month_city_id_pk" PRIMARY KEY("member_id","month","city_id"),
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
ALTER TABLE "ustaad_izzat_ledger" ADD COLUMN "reverses_id" uuid;--> statement-breakpoint
ALTER TABLE "ustaad_izzat_ledger" ADD COLUMN "city_id" uuid;--> statement-breakpoint
ALTER TABLE "ustaad_hunar_monthly" ADD CONSTRAINT "ustaad_hunar_monthly_member_id_ustaad_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."ustaad_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_hunar_monthly" ADD CONSTRAINT "ustaad_hunar_monthly_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_month_awards" ADD CONSTRAINT "ustaad_month_awards_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_month_awards" ADD CONSTRAINT "ustaad_month_awards_member_id_ustaad_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."ustaad_members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_month_awards" ADD CONSTRAINT "ustaad_month_awards_coin_entry_id_coin_ledger_id_fk" FOREIGN KEY ("coin_entry_id") REFERENCES "public"."coin_ledger"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_month_awards" ADD CONSTRAINT "ustaad_month_awards_post_id_ustaad_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."ustaad_posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_month_awards" ADD CONSTRAINT "ustaad_month_awards_picked_by_users_id_fk" FOREIGN KEY ("picked_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ustaad_hunar_monthly_board_idx" ON "ustaad_hunar_monthly" USING btree ("city_id","month","points" DESC NULLS LAST,"member_id");--> statement-breakpoint
CREATE INDEX "ustaad_hunar_monthly_month_index" ON "ustaad_hunar_monthly" USING btree ("month");--> statement-breakpoint
CREATE UNIQUE INDEX "ustaad_month_awards_city_month_uq" ON "ustaad_month_awards" USING btree ("city_id","month");--> statement-breakpoint
CREATE UNIQUE INDEX "ustaad_month_awards_member_month_uq" ON "ustaad_month_awards" USING btree ("member_id","month");--> statement-breakpoint
CREATE INDEX "ustaad_month_awards_month_index" ON "ustaad_month_awards" USING btree ("month");--> statement-breakpoint
CREATE INDEX "ustaad_month_awards_picked_by_index" ON "ustaad_month_awards" USING btree ("picked_by");--> statement-breakpoint
CREATE INDEX "ustaad_month_awards_coin_entry_id_index" ON "ustaad_month_awards" USING btree ("coin_entry_id");--> statement-breakpoint
CREATE INDEX "ustaad_month_awards_post_id_index" ON "ustaad_month_awards" USING btree ("post_id");--> statement-breakpoint
ALTER TABLE "ustaad_izzat_ledger" ADD CONSTRAINT "ustaad_izzat_ledger_reverses_id_ustaad_izzat_ledger_id_fk" FOREIGN KEY ("reverses_id") REFERENCES "public"."ustaad_izzat_ledger"("id") ON DELETE restrict ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "ustaad_izzat_ledger" ADD CONSTRAINT "ustaad_izzat_ledger_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE restrict ON UPDATE no action NOT VALID;--> statement-breakpoint
CREATE INDEX "ustaad_izzat_ledger_reverses_id_index" ON "ustaad_izzat_ledger" USING btree ("reverses_id");--> statement-breakpoint
CREATE INDEX "ustaad_izzat_ledger_city_id_index" ON "ustaad_izzat_ledger" USING btree ("city_id");--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_purpose_valid" CHECK ("consents"."purpose" in ('account','marketing','analytics','personalisation','location','share_with_partner','whatsapp','garage_ai','ustaad_profile','ustaad_directory','ustaad_training','ustaad_offers','ustaad_location_verify','ustaad_zone_count','ustaad_exact_pin','ustaad_voice','ustaad_correction','ustaad_ml_training','ustaad_public_recognition')) NOT VALID;--> statement-breakpoint
ALTER TABLE "coin_ledger" ADD CONSTRAINT "coin_ledger_reason_code_valid" CHECK ("coin_ledger"."reason_code" is null or "coin_ledger"."reason_code" in ('order','first_order','workshop_booking','goodwill','service_recovery','promotion','correction','fraud_reversal','other','ustaad_of_month','order_redeem','order_cancelled','expired')) NOT VALID;--> statement-breakpoint
ALTER TABLE "ustaad_badges" ADD CONSTRAINT "ustaad_badges_rule_typed" CHECK ("ustaad_badges"."rule" ? 'schema_version' and ("ustaad_badges"."rule" ->> 'kind') in ('best_answers_with_tag','helpful_answers_in_segment','apprentice_answers_in_week','first_post','first_question','first_answer','founding','staff_award')) NOT VALID;--> statement-breakpoint
ALTER TABLE "ustaad_izzat_ledger" ADD CONSTRAINT "ustaad_izzat_ledger_reverses_reason" CHECK ("ustaad_izzat_ledger"."reverses_id" is null or "ustaad_izzat_ledger"."reason_code" = 'reversal') NOT VALID;--> statement-breakpoint
ALTER TABLE public.ustaad_hunar_monthly ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.ustaad_month_awards ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ustaad_hunar_monthly, public.ustaad_month_awards FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER ustaad_month_awards_bump_version BEFORE UPDATE ON public.ustaad_month_awards
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER ustaad_month_awards_touch_updated_at BEFORE UPDATE ON public.ustaad_month_awards
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER ustaad_hunar_monthly_touch_updated_at BEFORE UPDATE ON public.ustaad_hunar_monthly
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
-- Every new ledger row carries the member's city at the time it was written (each city's board counts only its own).
CREATE OR REPLACE FUNCTION public.ustaad_izzat_ledger_set_city() RETURNS trigger
  LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
  IF NEW.city_id IS NULL THEN
    SELECT m.city_id INTO NEW.city_id FROM public.ustaad_members m WHERE m.id = NEW.member_id;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER ustaad_izzat_ledger_city BEFORE INSERT ON public.ustaad_izzat_ledger
  FOR EACH ROW EXECUTE FUNCTION public.ustaad_izzat_ledger_set_city();--> statement-breakpoint
-- The monthly roll-up follows every ledger insert in the same transaction (the ledger is append-only, so insert is
-- the only path). One upsert, no read-then-write. A reversal is booked into the month and city of the row it undoes
-- (security review 2026-12-08: an overturned strike never becomes points in the month of the appeal); a positive
-- reversal or correction with no linked row is left out of the monthly board (all time still counts it).
CREATE OR REPLACE FUNCTION public.ustaad_hunar_monthly_add() RETURNS trigger
  LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  at_time timestamptz := NEW.created_at;
  in_city uuid := NEW.city_id;
BEGIN
  IF NEW.reverses_id IS NOT NULL THEN
    SELECT o.created_at, coalesce(o.city_id, NEW.city_id) INTO at_time, in_city
    FROM public.ustaad_izzat_ledger o WHERE o.id = NEW.reverses_id;
  ELSIF NEW.reason_code IN ('reversal', 'correction') AND NEW.delta > 0 THEN
    RETURN NULL;
  END IF;
  IF in_city IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.ustaad_hunar_monthly AS h (member_id, month, city_id, points, updated_at)
  VALUES (NEW.member_id, date_trunc('month', at_time AT TIME ZONE 'Asia/Kolkata')::date, in_city, NEW.delta, now())
  ON CONFLICT (member_id, month, city_id) DO UPDATE SET points = h.points + EXCLUDED.points, updated_at = now();
  RETURN NULL;
END $$;--> statement-breakpoint
CREATE TRIGGER ustaad_izzat_ledger_monthly AFTER INSERT ON public.ustaad_izzat_ledger
  FOR EACH ROW EXECUTE FUNCTION public.ustaad_hunar_monthly_add();--> statement-breakpoint
-- Backfill from the ledger written before this migration: the member's current city (the only one known), reversals
-- of a strike or a Kaam ka grant found by their idempotency key and booked into the original's month, other positive
-- reversals and corrections left out. Idempotent (a re-run replaces the totals).
INSERT INTO public.ustaad_hunar_monthly (member_id, month, city_id, points, updated_at)
SELECT l.member_id,
  date_trunc('month', coalesce(o.created_at, l.created_at) AT TIME ZONE 'Asia/Kolkata')::date,
  coalesce(o.city_id, l.city_id, m.city_id),
  sum(l.delta)::int,
  now()
FROM public.ustaad_izzat_ledger l
JOIN public.ustaad_members m ON m.id = l.member_id
LEFT JOIN public.ustaad_izzat_ledger o ON o.idem_key = CASE
  WHEN l.reason_code = 'reversal' AND l.idem_key LIKE 'strike_reversal:%' THEN 'strike:' || substr(l.idem_key, 17)
  WHEN l.reason_code = 'reversal' AND l.idem_key LIKE 'useful-rev:%' THEN 'useful:' || substr(l.idem_key, 12)
END
WHERE NOT (l.reason_code IN ('reversal', 'correction') AND l.delta > 0 AND o.id IS NULL)
GROUP BY 1, 2, 3
ON CONFLICT (member_id, month, city_id) DO UPDATE SET points = EXCLUDED.points, updated_at = now();--> statement-breakpoint
-- The Ustaad of the Month badge (§ 9.3): awarded only by the pick (rule kind staff_award, the badge job skips it).
INSERT INTO public.ustaad_badges (code, name_en, name_hi, rule_en, rule_hi, icon, kind, rule, active)
VALUES ('ustaad_of_month', 'Ustaad of the Month', 'महीने का उस्ताद', 'Picked by MechDost as the Ustaad of the Month in your city', 'आपके शहर में MechDost ने महीने का उस्ताद चुना', 'trophy', 'fun', '{"schema_version":1,"kind":"staff_award"}', true)
ON CONFLICT (code) DO NOTHING;--> statement-breakpoint
ALTER TABLE "ustaad_izzat_ledger" VALIDATE CONSTRAINT "ustaad_izzat_ledger_reverses_id_ustaad_izzat_ledger_id_fk";--> statement-breakpoint
ALTER TABLE "ustaad_izzat_ledger" VALIDATE CONSTRAINT "ustaad_izzat_ledger_city_id_cities_id_fk";--> statement-breakpoint
ALTER TABLE "consents" VALIDATE CONSTRAINT "consents_purpose_valid";--> statement-breakpoint
ALTER TABLE "coin_ledger" VALIDATE CONSTRAINT "coin_ledger_reason_code_valid";--> statement-breakpoint
ALTER TABLE "ustaad_badges" VALIDATE CONSTRAINT "ustaad_badges_rule_typed";--> statement-breakpoint
ALTER TABLE "ustaad_izzat_ledger" VALIDATE CONSTRAINT "ustaad_izzat_ledger_reverses_reason";
