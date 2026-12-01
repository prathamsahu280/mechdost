CREATE TABLE "ai_usage_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"feature" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"cache_write_tokens" integer NOT NULL,
	"cache_read_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cost_micro_paise" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_usage_events_feature_valid" CHECK ("ai_usage_events"."feature" in ('assistant','assistant_learning','ustaad_correction','garage_ai','garage_ai_tools')),
	CONSTRAINT "ai_usage_events_counts" CHECK ("ai_usage_events"."input_tokens" >= 0 and "ai_usage_events"."cache_write_tokens" >= 0 and "ai_usage_events"."cache_read_tokens" >= 0 and "ai_usage_events"."output_tokens" >= 0 and "ai_usage_events"."cost_micro_paise" >= 0),
	CONSTRAINT "ai_usage_events_model_len" CHECK (char_length("ai_usage_events"."model") between 1 and 80)
);
--> statement-breakpoint
CREATE TABLE "assistant_faq_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cluster_key" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"canonical_question" text NOT NULL,
	"variants" jsonb NOT NULL,
	"answer" jsonb NOT NULL,
	"answer_source" text NOT NULL,
	"occurrences" integer NOT NULL,
	"avg_cost_micro_paise" bigint NOT NULL,
	"consistent" boolean NOT NULL,
	"down_votes" integer DEFAULT 0 NOT NULL,
	"faq_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_faq_suggestions_status_valid" CHECK ("assistant_faq_suggestions"."status" in ('pending','approved','dismissed','auto_published')),
	CONSTRAINT "assistant_faq_suggestions_source_valid" CHECK ("assistant_faq_suggestions"."answer_source" in ('model_common','consolidated')),
	CONSTRAINT "assistant_faq_suggestions_counts" CHECK ("assistant_faq_suggestions"."occurrences" >= 1 and "assistant_faq_suggestions"."avg_cost_micro_paise" >= 0 and "assistant_faq_suggestions"."down_votes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "assistant_faqs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"kind" text DEFAULT 'faq' NOT NULL,
	"topic" text NOT NULL,
	"phrasings" jsonb NOT NULL,
	"answer" jsonb NOT NULL,
	"link" jsonb,
	"active" boolean DEFAULT true NOT NULL,
	"source" text NOT NULL,
	"source_ref" text,
	"admin_edited" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_faqs_kind_valid" CHECK ("assistant_faqs"."kind" in ('faq','note')),
	CONSTRAINT "assistant_faqs_topic_valid" CHECK ("assistant_faqs"."topic" in ('delivery','payments','orders','cancel_refund','faulty','coins','workshop','roadside','garage','mechanic_network','partners','bulk','support','account','products','general')),
	CONSTRAINT "assistant_faqs_source_valid" CHECK ("assistant_faqs"."source" in ('seed','admin','suggestion','auto')),
	CONSTRAINT "assistant_faqs_key_shape" CHECK ("assistant_faqs"."key" ~ '^[a-z0-9][a-z0-9-]{1,79}$')
);
--> statement-breakpoint
CREATE TABLE "assistant_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"question_id" uuid NOT NULL,
	"vote" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_feedback_vote_valid" CHECK ("assistant_feedback"."vote" in (-1, 1))
);
--> statement-breakpoint
CREATE TABLE "assistant_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"style" text NOT NULL,
	"faq_id" uuid,
	"question_masked" text NOT NULL,
	"answer_masked" text,
	"tools" text[] DEFAULT '{}'::text[] NOT NULL,
	"live_data" boolean NOT NULL,
	"cost_micro_paise" bigint DEFAULT 0 NOT NULL,
	"model" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assistant_questions_kind_valid" CHECK ("assistant_questions"."kind" in ('faq','answer')),
	CONSTRAINT "assistant_questions_style_valid" CHECK ("assistant_questions"."style" in ('en','hi','hinglish')),
	CONSTRAINT "assistant_questions_tools_valid" CHECK ("assistant_questions"."tools" <@ array['search_products','find_workshops','my_orders','my_service_requests','policy_lookup']::text[]),
	CONSTRAINT "assistant_questions_text_len" CHECK (char_length("assistant_questions"."question_masked") <= 600 and ("assistant_questions"."answer_masked" is null or char_length("assistant_questions"."answer_masked") <= 2000)),
	CONSTRAINT "assistant_questions_cost" CHECK ("assistant_questions"."cost_micro_paise" >= 0)
);
--> statement-breakpoint
ALTER TABLE "assistant_faq_suggestions" ADD CONSTRAINT "assistant_faq_suggestions_faq_id_assistant_faqs_id_fk" FOREIGN KEY ("faq_id") REFERENCES "public"."assistant_faqs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_faq_suggestions" ADD CONSTRAINT "assistant_faq_suggestions_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_faqs" ADD CONSTRAINT "assistant_faqs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_faqs" ADD CONSTRAINT "assistant_faqs_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_feedback" ADD CONSTRAINT "assistant_feedback_question_id_assistant_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."assistant_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_questions" ADD CONSTRAINT "assistant_questions_faq_id_assistant_faqs_id_fk" FOREIGN KEY ("faq_id") REFERENCES "public"."assistant_faqs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_events_created_idx" ON "ai_usage_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "ai_usage_events_feature_created_idx" ON "ai_usage_events" USING btree ("feature","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_faq_suggestions_pending_uq" ON "assistant_faq_suggestions" USING btree ("cluster_key") WHERE "assistant_faq_suggestions"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "assistant_faq_suggestions_status_idx" ON "assistant_faq_suggestions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "assistant_faq_suggestions_faq_id_index" ON "assistant_faq_suggestions" USING btree ("faq_id");--> statement-breakpoint
CREATE INDEX "assistant_faq_suggestions_decided_by_index" ON "assistant_faq_suggestions" USING btree ("decided_by");--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_faqs_key_uq" ON "assistant_faqs" USING btree ("key");--> statement-breakpoint
CREATE INDEX "assistant_faqs_active_idx" ON "assistant_faqs" USING btree ("kind","active");--> statement-breakpoint
CREATE INDEX "assistant_faqs_created_by_index" ON "assistant_faqs" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "assistant_faqs_updated_by_index" ON "assistant_faqs" USING btree ("updated_by");--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_feedback_question_uq" ON "assistant_feedback" USING btree ("question_id");--> statement-breakpoint
CREATE INDEX "assistant_questions_created_idx" ON "assistant_questions" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "assistant_questions_learn_idx" ON "assistant_questions" USING btree ("kind","live_data","created_at");--> statement-breakpoint
CREATE INDEX "assistant_questions_faq_id_index" ON "assistant_questions" USING btree ("faq_id");--> statement-breakpoint
-- Customer assistant and AI cost (founder 2026-12-01; spec 18): API and worker only, no direct client access.
ALTER TABLE public.ai_usage_events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.assistant_faqs ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.assistant_questions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.assistant_feedback ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.assistant_faq_suggestions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ai_usage_events, public.assistant_faqs, public.assistant_questions, public.assistant_feedback,
  public.assistant_faq_suggestions FROM anon, authenticated;--> statement-breakpoint
-- The cost log is append-only; a vote is never changed (it goes with its question at the retention sweep).
CREATE TRIGGER ai_usage_events_append_only BEFORE UPDATE OR DELETE ON public.ai_usage_events
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();--> statement-breakpoint
CREATE TRIGGER assistant_feedback_no_update BEFORE UPDATE ON public.assistant_feedback
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();--> statement-breakpoint
CREATE TRIGGER assistant_faqs_bump_version BEFORE UPDATE ON public.assistant_faqs
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER assistant_faqs_touch_updated_at BEFORE UPDATE ON public.assistant_faqs
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER assistant_faq_suggestions_bump_version BEFORE UPDATE ON public.assistant_faq_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER assistant_faq_suggestions_touch_updated_at BEFORE UPDATE ON public.assistant_faq_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
-- New permissions (packages/shared/src/rbac.ts) so the screens work right after the migration; `pnpm db:seed`
-- (syncRbacCatalogue) keeps the catalogue exact afterwards. Idempotent.
INSERT INTO public.permissions (key, description) VALUES
  ('ai_cost:read', 'Read AI usage and cost per feature (today, week, month)'),
  ('assistant:manage', 'Edit the assistant FAQ answers and notes; approve or dismiss FAQ suggestions')
ON CONFLICT (key) DO NOTHING;--> statement-breakpoint
INSERT INTO public.role_permissions (role_id, permission_key)
SELECT r.id, p.key FROM public.roles r
CROSS JOIN (VALUES ('ai_cost:read'), ('assistant:manage')) AS p(key)
WHERE r.key = 'super_admin'
ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO public.role_permissions (role_id, permission_key)
SELECT r.id, 'ai_cost:read' FROM public.roles r WHERE r.key = 'finance'
ON CONFLICT DO NOTHING;