-- Five-level ladder with unlocks (founder 2026-12-08; spec 23 § 9.2, spec 07 § Mechanic price; decisions 2026-12-08).
-- Renumbered 0147 → 0149 at merge (0147 ustaad_first_post_izzat, 0148 the leaderboard build).
-- 1. order_items: a third price basis `mechanic` and the regular price it was taken from (`list_unit_paise`).
-- 2. ustaad_jobs: at most one business employer; none = a Garage Malik member posting as themselves.
-- 3. partner_applications: source `ustaad` = a Garage Malik's "Open your workshop" (fast track shown to staff), and one
--    open workshop application per account (partial unique index; security review L3).
-- 4. ustaad_level_rules: the seeded names and perk texts become the five-level ladder. Only rows still holding the
--    seed text change, so an admin's own edit is never overwritten. Level codes stay (data and analytics history).
-- CHECKs are added NOT VALID (no long lock on order_items) and validated in their own statements (security review L1);
-- every one holds for every existing row (no list price yet, at most one employer already, two old sources).
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "order_items" DROP CONSTRAINT "order_items_price_source_valid";--> statement-breakpoint
ALTER TABLE "partner_applications" DROP CONSTRAINT "partner_applications_source_valid";--> statement-breakpoint
ALTER TABLE "ustaad_jobs" DROP CONSTRAINT "ustaad_jobs_one_employer";--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "list_unit_paise" bigint;--> statement-breakpoint
CREATE UNIQUE INDEX "partner_applications_one_open_garage_uq" ON "partner_applications" USING btree ("applicant_user_id") WHERE "partner_applications"."kind" = 'garage' and "partner_applications"."status" in ('new','in_review','approved');--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_list_unit_mechanic_only" CHECK (("order_items"."list_unit_paise" is not null) = ("order_items"."price_source" = 'mechanic') and ("order_items"."list_unit_paise" is null or "order_items"."list_unit_paise" > "order_items"."unit_paise")) NOT VALID;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_price_source_valid" CHECK ("order_items"."price_source" in ('catalogue','quote','mechanic')) NOT VALID;--> statement-breakpoint
ALTER TABLE "partner_applications" ADD CONSTRAINT "partner_applications_source_valid" CHECK ("partner_applications"."source" in ('public','invite','ustaad')) NOT VALID;--> statement-breakpoint
ALTER TABLE "ustaad_jobs" ADD CONSTRAINT "ustaad_jobs_one_employer" CHECK (num_nonnulls("ustaad_jobs"."workshop_id", "ustaad_jobs"."trade_account_id") <= 1) NOT VALID;--> statement-breakpoint
ALTER TABLE "order_items" VALIDATE CONSTRAINT "order_items_list_unit_mechanic_only";--> statement-breakpoint
ALTER TABLE "order_items" VALIDATE CONSTRAINT "order_items_price_source_valid";--> statement-breakpoint
ALTER TABLE "partner_applications" VALIDATE CONSTRAINT "partner_applications_source_valid";--> statement-breakpoint
ALTER TABLE "ustaad_jobs" VALIDATE CONSTRAINT "ustaad_jobs_one_employer";--> statement-breakpoint
UPDATE public.ustaad_level_rules SET name_en = 'Karigar', name_hi = 'कारीगर', version = version + 1, updated_at = now()
  WHERE level = 'naya' AND name_en = 'Naya Ustaad' AND name_hi = 'नया उस्ताद';--> statement-breakpoint
UPDATE public.ustaad_level_rules SET perk_en = 'Answer questions, apply for jobs', perk_hi = 'सवालों के जवाब दो, नौकरी के लिए अर्ज़ी दो', version = version + 1, updated_at = now()
  WHERE level = 'naya' AND perk_en = 'Can answer, gets a badge' AND perk_hi = 'जवाब दे सकते हैं, बैज मिलता है';--> statement-breakpoint
UPDATE public.ustaad_level_rules SET name_en = 'Ustaad', name_hi = 'उस्ताद', version = version + 1, updated_at = now()
  WHERE level = 'pakka' AND name_en = 'Pakka Ustaad' AND name_hi = 'पक्का उस्ताद';--> statement-breakpoint
UPDATE public.ustaad_level_rules SET perk_en = 'Verified Ustaad badge, teach Chhotus', perk_hi = 'वेरिफ़ाइड उस्ताद बैज, छोटुओं को सिखाओ', version = version + 1, updated_at = now()
  WHERE level = 'pakka' AND perk_en = 'Coins multiplier (off for now)' AND perk_hi = 'कॉइन्स गुणक (अभी बंद)';--> statement-breakpoint
UPDATE public.ustaad_level_rules SET perk_en = 'Mechanic price on parts, 7-day credit', perk_hi = 'पार्ट्स पर मैकेनिक दाम, 7 दिन का उधार', version = version + 1, updated_at = now()
  WHERE level = 'bada' AND perk_en = 'Coins multiplier (off for now)' AND perk_hi = 'कॉइन्स गुणक (अभी बंद)';--> statement-breakpoint
UPDATE public.ustaad_level_rules SET name_en = 'Garage Malik', name_hi = 'गैराज मालिक', version = version + 1, updated_at = now()
  WHERE level = 'master' AND name_en = 'Master Ustaad' AND name_hi = 'मास्टर उस्ताद';--> statement-breakpoint
UPDATE public.ustaad_level_rules SET perk_en = 'Your own workshop on MechDost, customer bookings, post jobs', perk_hi = 'MechDost पर अपना गैराज, ग्राहकों की बुकिंग, नौकरी डालो', version = version + 1, updated_at = now()
  WHERE level = 'master' AND perk_en = 'Trainer (coming later)' AND perk_hi = 'ट्रेनर (बाद में)';
--> statement-breakpoint
UPDATE public.ustaad_tutorial_cards SET title_en = 'Grow your level: Chhotu to Garage Malik', title_hi = 'लेवल बढ़ाओ: छोटू से गैराज मालिक', body_en = 'Karigar, Ustaad, Bada Ustaad and Garage Malik. Each step opens something new; MechDost checks and confirms each one.', body_hi = 'कारीगर, उस्ताद, बड़ा उस्ताद और गैराज मालिक। हर कदम कुछ नया खोलता है; MechDost हर कदम जाँचकर पक्का करता है।', version = version + 1, updated_at = now()
  WHERE code = 'levels' AND title_en = 'Grow your level: Chhotu to Master' AND body_en = 'Naya, Pakka, Bada and Master Ustaad. MechDost checks and confirms each step.';
