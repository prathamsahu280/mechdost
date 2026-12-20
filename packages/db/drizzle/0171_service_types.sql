-- Workshop service types (founder 2026-12-20, option E; spec 06 "Service types"): the canonical, admin-managed list behind the
-- service tiles on the Workshops tab and the Home page, and the keys a workshop's menu lines point at. New table, seeded with the
-- 13 starting services (English + Hindi, typical estimate ranges the admin can change or clear). Additive; RLS deny-all (API only).
-- Existing free-text menu keys are mapped to the canonical key where they clearly mean the same thing (diagnosis, oil, alignment,
-- ev, wash, routine2w/routine4w -> general_service); a line is renamed only when the workshop has no line with the target key yet,
-- so the (workshop_id, key) unique constraint cannot fail. Everything else keeps its key: the admin sees it as "not in the list".
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "service_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"grp" text NOT NULL,
	"vehicle_types" text[] NOT NULL,
	"icon" text NOT NULL,
	"tone" text NOT NULL,
	"name" text NOT NULL,
	"name_hi" text NOT NULL,
	"description" text NOT NULL,
	"description_hi" text NOT NULL,
	"included_en" text[] NOT NULL,
	"included_hi" text[] NOT NULL,
	"est2w_min_paise" bigint,
	"est2w_max_paise" bigint,
	"est4w_min_paise" bigint,
	"est4w_max_paise" bigint,
	"minutes_low" integer NOT NULL,
	"minutes_high" integer NOT NULL,
	"popular_order" smallint,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_types_key_unique" UNIQUE("key"),
	CONSTRAINT "service_types_key_format" CHECK ("service_types"."key" ~ '^[a-z0-9]+(_[a-z0-9]+)*$' and char_length("service_types"."key") <= 40),
	CONSTRAINT "service_types_group_valid" CHECK ("service_types"."grp" in ('care','fix','tyrebat','comfort')),
	CONSTRAINT "service_types_vehicle_types_valid" CHECK (cardinality("service_types"."vehicle_types") > 0 and "service_types"."vehicle_types" <@ array['2W','4W']::text[]),
	CONSTRAINT "service_types_hindi_present" CHECK (char_length("service_types"."name_hi") > 0 and char_length("service_types"."description_hi") > 0 and cardinality("service_types"."included_hi") > 0 and cardinality("service_types"."included_en") > 0),
	CONSTRAINT "service_types_est_2w" CHECK (("service_types"."est2w_min_paise" is null and "service_types"."est2w_max_paise" is null) or ("service_types"."est2w_min_paise" >= 0 and "service_types"."est2w_max_paise" >= "service_types"."est2w_min_paise")),
	CONSTRAINT "service_types_est_4w" CHECK (("service_types"."est4w_min_paise" is null and "service_types"."est4w_max_paise" is null) or ("service_types"."est4w_min_paise" >= 0 and "service_types"."est4w_max_paise" >= "service_types"."est4w_min_paise")),
	CONSTRAINT "service_types_minutes" CHECK ("service_types"."minutes_low" between 5 and 10080 and "service_types"."minutes_high" between "service_types"."minutes_low" and 10080),
	CONSTRAINT "service_types_popular_range" CHECK ("service_types"."popular_order" is null or "service_types"."popular_order" between 1 and 6)
);
--> statement-breakpoint
ALTER TABLE "service_types" ADD CONSTRAINT "service_types_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "service_types_popular_uq" ON "service_types" USING btree ("popular_order") WHERE "service_types"."popular_order" is not null and "service_types"."active";--> statement-breakpoint
CREATE INDEX "service_types_list_idx" ON "service_types" USING btree ("active","sort_order");--> statement-breakpoint
CREATE INDEX "service_types_created_by_idx" ON "service_types" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE public.service_types ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.service_types FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER service_types_bump_version BEFORE UPDATE ON public.service_types
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER service_types_touch_updated_at BEFORE UPDATE ON public.service_types
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
INSERT INTO "service_types" ("key","grp","vehicle_types","icon","tone","name","name_hi","description","description_hi","included_en","included_hi","est2w_min_paise","est2w_max_paise","est4w_min_paise","est4w_max_paise","minutes_low","minutes_high","popular_order","sort_order") VALUES
('general_service','care',ARRAY['2W','4W']::text[],'clipboard-list','blue','General service','सामान्य सर्विस','Full periodic service to keep the vehicle running well.','वाहन को ठीक चलाने के लिए पूरी नियमित सर्विस।',ARRAY['Oil and filter change','Brake, chain or belt check','Fluid top-up and wash','Service note with next due date']::text[],ARRAY['ऑयल और फ़िल्टर बदलना','ब्रेक, चेन या बेल्ट की जाँच','फ़्लूड टॉप-अप और धुलाई','अगली सर्विस की तारीख़ के साथ सर्विस नोट']::text[],50000,120000,250000,600000,90,240,1,1),
('oil_change','care',ARRAY['2W','4W']::text[],'droplet','amber','Oil change','ऑयल चेंज','Right-grade engine oil and a new oil filter.','सही ग्रेड का इंजन ऑयल और नया ऑयल फ़िल्टर।',ARRAY['Drain and refill with the grade for your model','New oil filter','Leak check after the job','Next oil change date noted']::text[],ARRAY['आपके मॉडल के ग्रेड का ऑयल','नया ऑयल फ़िल्टर','काम के बाद लीक की जाँच','अगले ऑयल चेंज की तारीख़ दर्ज']::text[],35000,70000,120000,350000,30,60,2,2),
('brakes','fix',ARRAY['2W','4W']::text[],'disc','rose','Brake service','ब्रेक सर्विस','Pads, shoes, discs and fluid checked and fixed.','पैड, शू, डिस्क और फ़्लूड की जाँच और मरम्मत।',ARRAY['Pad or shoe inspection','Disc and drum check','Brake fluid level and bleed if needed','Test ride']::text[],ARRAY['पैड या शू की जाँच','डिस्क और ड्रम की जाँच','ब्रेक फ़्लूड और ज़रूरत हो तो ब्लीडिंग','टेस्ट राइड']::text[],30000,90000,80000,350000,45,120,5,3),
('battery','tyrebat',ARRAY['2W','4W']::text[],'battery-charging','green','Battery','बैटरी','Starting check, charging check and replacement.','स्टार्टिंग और चार्जिंग की जाँच, और बैटरी बदलना।',ARRAY['Voltage and starting test','Charging system check','Terminal cleaning','Fitting a new battery if needed']::text[],ARRAY['वोल्टेज और स्टार्टिंग टेस्ट','चार्जिंग सिस्टम की जाँच','टर्मिनल की सफ़ाई','ज़रूरत हो तो नई बैटरी लगाना']::text[],30000,350000,80000,900000,20,60,4,4),
('tyres','tyrebat',ARRAY['2W','4W']::text[],'circle-dot','blue','Tyres and puncture','टायर और पंक्चर','Puncture repair, tyre fitting and pressure check.','पंक्चर, टायर लगाना और हवा का दबाव।',ARRAY['Puncture repair','Tyre change and fitting','Pressure and wear check','Balancing on request']::text[],ARRAY['पंक्चर की मरम्मत','टायर बदलना और लगाना','दबाव और घिसावट की जाँच','माँगने पर बैलेंसिंग']::text[],10000,70000,30000,180000,20,60,3,5),
('inspection_diagnosis','fix',ARRAY['2W','4W']::text[],'scan-search','plum','Inspection and diagnosis','जाँच और डायग्नोसिस','Not sure what is wrong? A workshop inspects first.','पता नहीं क्या खराबी है? वर्कशॉप पहले जाँच करेगा।',ARRAY['Road test and symptom check','Scan or visual inspection','Written estimate, line by line','You approve before any work starts']::text[],ARRAY['रोड टेस्ट और लक्षणों की जाँच','स्कैन या आँखों से निरीक्षण','लाइन-दर-लाइन लिखित अनुमान','काम शुरू होने से पहले आपकी मंज़ूरी']::text[],20000,60000,50000,150000,30,90,6,6),
('ac','comfort',ARRAY['4W']::text[],'snowflake','teal','AC service','एसी सर्विस','Cooling check, gas top-up and filter clean.','कूलिंग की जाँच, गैस भरना और फ़िल्टर सफ़ाई।',ARRAY['Cooling performance test','Gas pressure check and top-up','Cabin filter cleaning','Leak check']::text[],ARRAY['कूलिंग की जाँच','गैस दबाव की जाँच और भरना','केबिन फ़िल्टर की सफ़ाई','लीक की जाँच']::text[],NULL,NULL,80000,450000,60,180,NULL,7),
('alignment_balancing','tyrebat',ARRAY['4W']::text[],'move-horizontal','teal','Wheel alignment','व्हील अलाइनमेंट','Alignment and balancing for straight, steady driving.','सीधी और स्थिर चाल के लिए अलाइनमेंट और बैलेंसिंग।',ARRAY['Computerised alignment','Wheel balancing','Tyre wear check','Before and after readings']::text[],ARRAY['कंप्यूटर से अलाइनमेंट','व्हील बैलेंसिंग','टायर घिसावट की जाँच','पहले और बाद की रीडिंग']::text[],NULL,NULL,40000,120000,45,90,NULL,8),
('electrical','fix',ARRAY['2W','4W']::text[],'zap','blue','Electrical and lights','इलेक्ट्रिकल और लाइट','Wiring, lights, horn, starter and fuse faults.','वायरिंग, लाइट, हॉर्न, स्टार्टर और फ़्यूज़ की खराबी।',ARRAY['Fault tracing','Bulb, fuse and relay change','Starter and wiring check','Test after repair']::text[],ARRAY['खराबी की पहचान','बल्ब, फ़्यूज़ और रिले बदलना','स्टार्टर और वायरिंग की जाँच','मरम्मत के बाद टेस्ट']::text[],20000,150000,50000,350000,30,120,NULL,9),
('clutch_gearbox','fix',ARRAY['2W','4W']::text[],'cog','amber','Clutch and gearbox','क्लच और गियरबॉक्स','Clutch plate, cable and gear shift repairs.','क्लच प्लेट, केबल और गियर शिफ़्ट की मरम्मत।',ARRAY['Clutch play and slip check','Plate or cable replacement','Gear shift adjustment','Test ride']::text[],ARRAY['क्लच प्ले और स्लिप की जाँच','प्लेट या केबल बदलना','गियर शिफ़्ट एडजस्टमेंट','टेस्ट राइड']::text[],40000,250000,150000,900000,90,480,NULL,10),
('accident_repair','fix',ARRAY['2W','4W']::text[],'hammer','rose','Accident and body repair','दुर्घटना और बॉडी रिपेयर','Dent, paint and body panel work after a knock.','टक्कर के बाद डेंट, पेंट और बॉडी पैनल का काम।',ARRAY['Damage inspection and estimate','Dent and panel repair','Paint matching','Photos before and after']::text[],ARRAY['नुकसान की जाँच और अनुमान','डेंट और पैनल की मरम्मत','रंग मिलान','पहले और बाद की फ़ोटो']::text[],80000,800000,250000,3000000,240,4320,NULL,11),
('wash_detailing','comfort',ARRAY['2W','4W']::text[],'sparkles','olive','Wash and detailing','वॉश और डिटेलिंग','Exterior wash, interior clean and polish.','बाहर की धुलाई, अंदर की सफ़ाई और पॉलिश।',ARRAY['Foam wash','Interior vacuum and wipe','Polish on request','Tyre and trim dressing']::text[],ARRAY['फ़ोम वॉश','अंदर वैक्यूम और पोंछा','माँगने पर पॉलिश','टायर और ट्रिम की सफ़ाई']::text[],10000,60000,30000,300000,30,180,NULL,12),
('ev_check','comfort',ARRAY['2W','4W']::text[],'plug','green','EV basic check','ईवी की बुनियादी जाँच','Battery health, charger and controller check for electric vehicles.','इलेक्ट्रिक वाहन की बैटरी, चार्जर और कंट्रोलर की जाँच।',ARRAY['Battery health reading','Charger and port check','Controller and wiring check','Software or error-code read']::text[],ARRAY['बैटरी हेल्थ रीडिंग','चार्जर और पोर्ट की जाँच','कंट्रोलर और वायरिंग की जाँच','सॉफ़्टवेयर या एरर कोड पढ़ना']::text[],20000,80000,50000,150000,30,90,NULL,13) ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
UPDATE "workshop_services" AS ws SET "key" = m.canon
FROM (VALUES ('diagnosis','inspection_diagnosis'),('oil','oil_change'),('alignment','alignment_balancing'),('ev','ev_check'),('wash','wash_detailing')) AS m(old, canon)
WHERE ws."key" = m.old
  AND NOT EXISTS (SELECT 1 FROM "workshop_services" x WHERE x."workshop_id" = ws."workshop_id" AND x."key" = m.canon);--> statement-breakpoint
UPDATE "workshop_services" AS ws SET "key" = 'general_service'
WHERE ws."id" IN (
  SELECT DISTINCT ON (y."workshop_id") y."id" FROM "workshop_services" y
  WHERE y."key" IN ('routine2w','routine4w')
    AND NOT EXISTS (SELECT 1 FROM "workshop_services" x WHERE x."workshop_id" = y."workshop_id" AND x."key" = 'general_service')
  ORDER BY y."workshop_id", y."key"
);
