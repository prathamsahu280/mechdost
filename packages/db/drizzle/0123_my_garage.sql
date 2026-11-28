CREATE TABLE "garage_paper_rules" (
	"kind" text PRIMARY KEY NOT NULL,
	"lead_days" smallint[] NOT NULL,
	"commercial_only" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "garage_paper_rules_kind_valid" CHECK ("garage_paper_rules"."kind" in ('insurance_tp','insurance_od','puc','rc','road_tax','licence','fitness','permit')),
	CONSTRAINT "garage_paper_rules_lead_days" CHECK (cardinality("garage_paper_rules"."lead_days") between 1 and 4 and 0 < all("garage_paper_rules"."lead_days") and 365 >= all("garage_paper_rules"."lead_days"))
);
--> statement-breakpoint
CREATE TABLE "garage_parts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"segment" text NOT NULL,
	"code" text NOT NULL,
	"name_en" text NOT NULL,
	"name_hi" text NOT NULL,
	"km_interval" integer,
	"month_interval" smallint,
	"severe_factor_pct" smallint DEFAULT 100 NOT NULL,
	"unit" text DEFAULT 'bucket' NOT NULL,
	"new_x_100" integer,
	"limit_x_100" integer,
	"warn_x_100" integer,
	"safety_critical" boolean DEFAULT false NOT NULL,
	"confidence" text DEFAULT 'md_default' NOT NULL,
	"source_note" text,
	"sort" smallint DEFAULT 100 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "garage_parts_segment_code_uq" UNIQUE("segment","code"),
	CONSTRAINT "garage_parts_segment_valid" CHECK ("garage_parts"."segment" in ('2w_motorcycle','2w_scooter','car','3w','ev_2w','ev_4w')),
	CONSTRAINT "garage_parts_unit_valid" CHECK ("garage_parts"."unit" in ('bucket','mm','mm_slack','volt_cca','percent_water','percent_soh')),
	CONSTRAINT "garage_parts_confidence_valid" CHECK ("garage_parts"."confidence" in ('verified','verified_secondary','md_default')),
	CONSTRAINT "garage_parts_code_shape" CHECK ("garage_parts"."code" ~ '^[a-z0-9_]{2,40}$'),
	CONSTRAINT "garage_parts_km_pos" CHECK ("garage_parts"."km_interval" is null or "garage_parts"."km_interval" > 0),
	CONSTRAINT "garage_parts_months_pos" CHECK ("garage_parts"."month_interval" is null or "garage_parts"."month_interval" > 0),
	CONSTRAINT "garage_parts_severe_range" CHECK ("garage_parts"."severe_factor_pct" between 10 and 100),
	CONSTRAINT "garage_parts_bucket_no_limits" CHECK ("garage_parts"."unit" <> 'bucket' or ("garage_parts"."new_x_100" is null and "garage_parts"."limit_x_100" is null and "garage_parts"."warn_x_100" is null))
);
--> statement-breakpoint
CREATE TABLE "garage_reminder_prefs" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"channels" text[] NOT NULL,
	"lead_days_override" smallint[],
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garage_reminder_prefs_channels_valid" CHECK ("garage_reminder_prefs"."channels" <@ array['in_app','push','email','whatsapp','sms']::text[]),
	CONSTRAINT "garage_reminder_prefs_lead_days" CHECK ("garage_reminder_prefs"."lead_days_override" is null or (cardinality("garage_reminder_prefs"."lead_days_override") between 1 and 4 and 0 < all("garage_reminder_prefs"."lead_days_override") and 365 >= all("garage_reminder_prefs"."lead_days_override")))
);
--> statement-breakpoint
CREATE TABLE "garage_reminder_sends" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dedupe_key" text NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"ref_code" text NOT NULL,
	"lead" smallint,
	"expiry_day" boolean DEFAULT false NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garage_reminder_sends_kind_valid" CHECK ("garage_reminder_sends"."kind" in ('paper','part','service'))
);
--> statement-breakpoint
CREATE TABLE "garage_reminder_state" (
	"vehicle_id" uuid NOT NULL,
	"reminder_key" text NOT NULL,
	"user_id" uuid NOT NULL,
	"snoozed_until" date,
	"done_at" timestamp with time zone,
	"done_for" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garage_reminder_state_vehicle_id_reminder_key_pk" PRIMARY KEY("vehicle_id","reminder_key"),
	CONSTRAINT "garage_reminder_state_key_shape" CHECK ("garage_reminder_state"."reminder_key" ~ '^(paper|part|service):[a-z0-9_]{2,40}$')
);
--> statement-breakpoint
CREATE TABLE "vehicle_odometer_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"km" integer NOT NULL,
	"source" text NOT NULL,
	"read_on" date NOT NULL,
	"suspect" boolean DEFAULT false NOT NULL,
	"prior_km" integer,
	"request_id" uuid,
	"recorded_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_odometer_log_source_valid" CHECK ("vehicle_odometer_log"."source" in ('owner','workshop')),
	CONSTRAINT "vehicle_odometer_log_km" CHECK ("vehicle_odometer_log"."km" between 0 and 2000000),
	CONSTRAINT "vehicle_odometer_log_workshop_request" CHECK ("vehicle_odometer_log"."source" = 'owner' or "vehicle_odometer_log"."request_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "vehicle_odometer_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reading_id" uuid NOT NULL,
	"decision" text NOT NULL,
	"reason" text NOT NULL,
	"reviewed_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_odometer_reviews_decision_valid" CHECK ("vehicle_odometer_reviews"."decision" in ('void','confirm')),
	CONSTRAINT "vehicle_odometer_reviews_reason_valid" CHECK ("vehicle_odometer_reviews"."reason" in ('wrong_reading','wrong_vehicle','test_entry','verified','other'))
);
--> statement-breakpoint
CREATE TABLE "vehicle_papers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"valid_until" date,
	"issuer" text,
	"last4" text,
	"insured_value_paise" bigint,
	"ncb_percent" smallint,
	"premium_paise" bigint,
	"not_needed" boolean DEFAULT false NOT NULL,
	"media_id" uuid,
	"created_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "vehicle_papers_kind_valid" CHECK ("vehicle_papers"."kind" in ('insurance_tp','insurance_od','puc','rc','road_tax','licence','fitness','permit')),
	CONSTRAINT "vehicle_papers_last4" CHECK ("vehicle_papers"."last4" is null or "vehicle_papers"."last4" ~ '^[0-9A-Za-z]{4}$'),
	CONSTRAINT "vehicle_papers_issuer_len" CHECK ("vehicle_papers"."issuer" is null or char_length("vehicle_papers"."issuer") between 1 and 80),
	CONSTRAINT "vehicle_papers_ncb" CHECK ("vehicle_papers"."ncb_percent" is null or "vehicle_papers"."ncb_percent" between 0 and 100),
	CONSTRAINT "vehicle_papers_paise_nonneg" CHECK (("vehicle_papers"."insured_value_paise" is null or "vehicle_papers"."insured_value_paise" >= 0) and ("vehicle_papers"."premium_paise" is null or "vehicle_papers"."premium_paise" >= 0)),
	CONSTRAINT "vehicle_papers_not_needed_empty" CHECK (not "vehicle_papers"."not_needed" or "vehicle_papers"."valid_until" is null)
);
--> statement-breakpoint
CREATE TABLE "vehicle_part_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"part_code" text NOT NULL,
	"source" text NOT NULL,
	"recorded_by" uuid,
	"workshop_id" uuid,
	"request_id" uuid,
	"unit" text NOT NULL,
	"measurement_x_100" integer,
	"bucket" text,
	"life_left_pct" smallint NOT NULL,
	"odometer_km" integer,
	"checked_on" date NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_part_checks_source_valid" CHECK ("vehicle_part_checks"."source" in ('owner','workshop')),
	CONSTRAINT "vehicle_part_checks_unit_valid" CHECK ("vehicle_part_checks"."unit" in ('bucket','mm','mm_slack','volt_cca','percent_water','percent_soh')),
	CONSTRAINT "vehicle_part_checks_bucket_valid" CHECK ("vehicle_part_checks"."bucket" is null or "vehicle_part_checks"."bucket" in ('good','fair','worn','replace_now')),
	CONSTRAINT "vehicle_part_checks_has_reading" CHECK ("vehicle_part_checks"."measurement_x_100" is not null or "vehicle_part_checks"."bucket" is not null),
	CONSTRAINT "vehicle_part_checks_life" CHECK ("vehicle_part_checks"."life_left_pct" between 0 and 100),
	CONSTRAINT "vehicle_part_checks_km" CHECK ("vehicle_part_checks"."odometer_km" is null or "vehicle_part_checks"."odometer_km" >= 0),
	CONSTRAINT "vehicle_part_checks_note_len" CHECK ("vehicle_part_checks"."note" is null or char_length("vehicle_part_checks"."note") <= 300),
	CONSTRAINT "vehicle_part_checks_workshop_rows" CHECK (("vehicle_part_checks"."source" = 'workshop' and "vehicle_part_checks"."workshop_id" is not null and "vehicle_part_checks"."request_id" is not null)
        or ("vehicle_part_checks"."source" = 'owner' and "vehicle_part_checks"."workshop_id" is null and "vehicle_part_checks"."request_id" is null))
);
--> statement-breakpoint
CREATE TABLE "vehicle_record_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"target" text NOT NULL,
	"target_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"status" text DEFAULT 'open' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_record_flags_once_uq" UNIQUE("user_id","target","target_id"),
	CONSTRAINT "vehicle_record_flags_target_valid" CHECK ("vehicle_record_flags"."target" in ('part_check','odometer','service_request')),
	CONSTRAINT "vehicle_record_flags_reason_valid" CHECK ("vehicle_record_flags"."reason" in ('wrong_part','wrong_reading','wrong_date','wrong_vehicle','not_my_visit','other')),
	CONSTRAINT "vehicle_record_flags_status_valid" CHECK ("vehicle_record_flags"."status" in ('open','reviewed','dismissed')),
	CONSTRAINT "vehicle_record_flags_note_len" CHECK ("vehicle_record_flags"."note" is null or char_length("vehicle_record_flags"."note") <= 300)
);
--> statement-breakpoint
CREATE TABLE "vehicle_service_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"serviced_on" date NOT NULL,
	"km" integer,
	"title" text NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"labour_paise" bigint,
	"parts_paise" bigint,
	"workshop_name" text,
	"created_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "vehicle_service_logs_title_len" CHECK (char_length("vehicle_service_logs"."title") between 2 and 120),
	CONSTRAINT "vehicle_service_logs_km" CHECK ("vehicle_service_logs"."km" is null or "vehicle_service_logs"."km" >= 0),
	CONSTRAINT "vehicle_service_logs_paise" CHECK (("vehicle_service_logs"."labour_paise" is null or "vehicle_service_logs"."labour_paise" >= 0) and ("vehicle_service_logs"."parts_paise" is null or "vehicle_service_logs"."parts_paise" >= 0)),
	CONSTRAINT "vehicle_service_logs_items_array" CHECK (jsonb_typeof("vehicle_service_logs"."items") = 'array' and jsonb_array_length("vehicle_service_logs"."items") <= 20),
	CONSTRAINT "vehicle_service_logs_workshop_len" CHECK ("vehicle_service_logs"."workshop_name" is null or char_length("vehicle_service_logs"."workshop_name") between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "media_objects" DROP CONSTRAINT "media_objects_owner_kind_valid";--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "colour" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "purchase_month" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "body_style" text;--> statement-breakpoint
ALTER TABLE "garage_paper_rules" ADD CONSTRAINT "garage_paper_rules_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_parts" ADD CONSTRAINT "garage_parts_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_reminder_prefs" ADD CONSTRAINT "garage_reminder_prefs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_reminder_sends" ADD CONSTRAINT "garage_reminder_sends_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_reminder_sends" ADD CONSTRAINT "garage_reminder_sends_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_reminder_state" ADD CONSTRAINT "garage_reminder_state_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "garage_reminder_state" ADD CONSTRAINT "garage_reminder_state_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_odometer_log" ADD CONSTRAINT "vehicle_odometer_log_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_odometer_log" ADD CONSTRAINT "vehicle_odometer_log_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_odometer_log" ADD CONSTRAINT "vehicle_odometer_log_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_odometer_reviews" ADD CONSTRAINT "vehicle_odometer_reviews_reading_id_vehicle_odometer_log_id_fk" FOREIGN KEY ("reading_id") REFERENCES "public"."vehicle_odometer_log"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_odometer_reviews" ADD CONSTRAINT "vehicle_odometer_reviews_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_papers" ADD CONSTRAINT "vehicle_papers_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_papers" ADD CONSTRAINT "vehicle_papers_media_id_media_objects_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media_objects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_papers" ADD CONSTRAINT "vehicle_papers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_part_checks" ADD CONSTRAINT "vehicle_part_checks_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_part_checks" ADD CONSTRAINT "vehicle_part_checks_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_part_checks" ADD CONSTRAINT "vehicle_part_checks_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_part_checks" ADD CONSTRAINT "vehicle_part_checks_request_id_service_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."service_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_record_flags" ADD CONSTRAINT "vehicle_record_flags_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_record_flags" ADD CONSTRAINT "vehicle_record_flags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_record_flags" ADD CONSTRAINT "vehicle_record_flags_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_service_logs" ADD CONSTRAINT "vehicle_service_logs_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_service_logs" ADD CONSTRAINT "vehicle_service_logs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "garage_parts_segment_idx" ON "garage_parts" USING btree ("segment","sort") WHERE "garage_parts"."active";--> statement-breakpoint
CREATE UNIQUE INDEX "garage_reminder_sends_dedupe_uq" ON "garage_reminder_sends" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "garage_reminder_sends_vehicle_idx" ON "garage_reminder_sends" USING btree ("vehicle_id","sent_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "garage_reminder_sends_user_id_index" ON "garage_reminder_sends" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "garage_reminder_state_user_id_index" ON "garage_reminder_state" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "vehicle_odometer_log_vehicle_idx" ON "vehicle_odometer_log" USING btree ("vehicle_id","read_on" DESC NULLS LAST,"km" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_odometer_log_request_uq" ON "vehicle_odometer_log" USING btree ("vehicle_id","request_id","km") WHERE "vehicle_odometer_log"."request_id" is not null;--> statement-breakpoint
CREATE INDEX "vehicle_odometer_log_request_id_index" ON "vehicle_odometer_log" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "vehicle_odometer_log_recorded_by_index" ON "vehicle_odometer_log" USING btree ("recorded_by");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_odometer_reviews_reading_uq" ON "vehicle_odometer_reviews" USING btree ("reading_id");--> statement-breakpoint
CREATE INDEX "vehicle_odometer_reviews_reviewed_by_index" ON "vehicle_odometer_reviews" USING btree ("reviewed_by");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_papers_vehicle_kind_uq" ON "vehicle_papers" USING btree ("vehicle_id","kind") WHERE "vehicle_papers"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "vehicle_papers_expiry_idx" ON "vehicle_papers" USING btree ("valid_until") WHERE "vehicle_papers"."deleted_at" is null and "vehicle_papers"."valid_until" is not null;--> statement-breakpoint
CREATE INDEX "vehicle_papers_media_id_index" ON "vehicle_papers" USING btree ("media_id");--> statement-breakpoint
CREATE INDEX "vehicle_papers_created_by_index" ON "vehicle_papers" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "vehicle_part_checks_latest_idx" ON "vehicle_part_checks" USING btree ("vehicle_id","part_code","checked_on" DESC NULLS LAST,"created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "vehicle_part_checks_workshop_id_index" ON "vehicle_part_checks" USING btree ("workshop_id");--> statement-breakpoint
CREATE INDEX "vehicle_part_checks_request_id_index" ON "vehicle_part_checks" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "vehicle_part_checks_recorded_by_index" ON "vehicle_part_checks" USING btree ("recorded_by");--> statement-breakpoint
CREATE INDEX "vehicle_record_flags_open_idx" ON "vehicle_record_flags" USING btree ("created_at") WHERE "vehicle_record_flags"."status" = 'open';--> statement-breakpoint
CREATE INDEX "vehicle_record_flags_target_idx" ON "vehicle_record_flags" USING btree ("target","target_id");--> statement-breakpoint
CREATE INDEX "vehicle_record_flags_vehicle_id_index" ON "vehicle_record_flags" USING btree ("vehicle_id");--> statement-breakpoint
CREATE INDEX "vehicle_record_flags_reviewed_by_index" ON "vehicle_record_flags" USING btree ("reviewed_by");--> statement-breakpoint
CREATE INDEX "vehicle_service_logs_vehicle_idx" ON "vehicle_service_logs" USING btree ("vehicle_id","serviced_on" DESC NULLS LAST) WHERE "vehicle_service_logs"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "vehicle_service_logs_created_by_index" ON "vehicle_service_logs" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_colour_len" CHECK ("vehicles"."colour" is null or char_length("vehicles"."colour") between 2 and 30);--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_purchase_month_shape" CHECK ("vehicles"."purchase_month" is null or "vehicles"."purchase_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_body_style_valid" CHECK ("vehicles"."body_style" is null or "vehicles"."body_style" in ('motorcycle','scooter'));--> statement-breakpoint
ALTER TABLE "media_objects" ADD CONSTRAINT "media_objects_owner_kind_valid" CHECK ("media_objects"."owner_kind" in ('service_photo','ticket_message','product_photo','quote_message','delivery_photo','agent_document','vehicle_paper'));
--> statement-breakpoint
-- My Garage (design 2026-11-29): RLS on, no direct client access (the API connects as owner), triggers (spec 14).
ALTER TABLE public.garage_parts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.garage_paper_rules ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.vehicle_papers ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.vehicle_part_checks ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.vehicle_service_logs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.vehicle_odometer_log ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.vehicle_record_flags ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.garage_reminder_prefs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.garage_reminder_state ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.garage_reminder_sends ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.vehicle_odometer_reviews ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.garage_parts, public.garage_paper_rules, public.vehicle_papers, public.vehicle_part_checks, public.vehicle_service_logs, public.vehicle_odometer_log, public.vehicle_record_flags, public.garage_reminder_prefs, public.garage_reminder_state, public.garage_reminder_sends, public.vehicle_odometer_reviews FROM anon, authenticated;--> statement-breakpoint
-- Mutable tables: version bump + updated_at.
CREATE TRIGGER garage_parts_bump_version BEFORE UPDATE ON public.garage_parts
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER garage_parts_touch_updated_at BEFORE UPDATE ON public.garage_parts
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER garage_paper_rules_bump_version BEFORE UPDATE ON public.garage_paper_rules
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER garage_paper_rules_touch_updated_at BEFORE UPDATE ON public.garage_paper_rules
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER vehicle_papers_bump_version BEFORE UPDATE ON public.vehicle_papers
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER vehicle_papers_touch_updated_at BEFORE UPDATE ON public.vehicle_papers
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER vehicle_service_logs_bump_version BEFORE UPDATE ON public.vehicle_service_logs
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER vehicle_service_logs_touch_updated_at BEFORE UPDATE ON public.vehicle_service_logs
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER vehicle_record_flags_bump_version BEFORE UPDATE ON public.vehicle_record_flags
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER vehicle_record_flags_touch_updated_at BEFORE UPDATE ON public.vehicle_record_flags
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER garage_reminder_prefs_bump_version BEFORE UPDATE ON public.garage_reminder_prefs
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER garage_reminder_prefs_touch_updated_at BEFORE UPDATE ON public.garage_reminder_prefs
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER garage_reminder_state_bump_version BEFORE UPDATE ON public.garage_reminder_state
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER garage_reminder_state_touch_updated_at BEFORE UPDATE ON public.garage_reminder_state
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
-- Append-only: updates refused (a vehicle's delete cascade may still remove rows).
CREATE TRIGGER vehicle_part_checks_no_update BEFORE UPDATE ON public.vehicle_part_checks
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();--> statement-breakpoint
CREATE TRIGGER vehicle_odometer_log_no_update BEFORE UPDATE ON public.vehicle_odometer_log
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();--> statement-breakpoint
CREATE TRIGGER vehicle_odometer_reviews_no_update BEFORE UPDATE ON public.vehicle_odometer_reviews
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();--> statement-breakpoint
CREATE TRIGGER garage_reminder_sends_no_update BEFORE UPDATE ON public.garage_reminder_sends
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();--> statement-breakpoint
-- Default paper rules (lead days, largest first); staff edit them in admin.
INSERT INTO public.garage_paper_rules (kind, lead_days, commercial_only) VALUES
  ('insurance_tp', '{30,7,1}', false),
  ('insurance_od', '{30,7,1}', false),
  ('puc', '{15,5,1}', false),
  ('rc', '{90,30,7}', false),
  ('licence', '{90,30,7}', false),
  ('road_tax', '{15,7,1}', false),
  ('fitness', '{30,15,3}', true),
  ('permit', '{60,30,7}', true);
