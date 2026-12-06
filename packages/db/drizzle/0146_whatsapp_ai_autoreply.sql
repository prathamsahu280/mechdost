-- WhatsApp AI auto-reply (founder 2026-12-06; spec 18 "WhatsApp channel"). API and worker only: RLS on, no grants.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "whatsapp_ai_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" text NOT NULL,
	"thread_id" uuid NOT NULL,
	"user_id" uuid,
	"kind" text NOT NULL,
	"inbound_at" timestamp with time zone NOT NULL,
	"question" text,
	"style" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"outcome" text,
	"reply" text,
	"provider_id" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease_until" timestamp with time zone,
	"error" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_ai_replies_kind_valid" CHECK ("whatsapp_ai_replies"."kind" in ('text','media','handoff_ack')),
	CONSTRAINT "whatsapp_ai_replies_status_valid" CHECK ("whatsapp_ai_replies"."status" in ('pending','working','sending','sent','skipped','failed')),
	CONSTRAINT "whatsapp_ai_replies_outcome_valid" CHECK ("whatsapp_ai_replies"."outcome" is null or "whatsapp_ai_replies"."outcome" in ('faq','answer','handoff','capped','media_prompt','handoff_ack','switch_off','window_closed','rate_limited','media_throttled','send_failed','error')),
	CONSTRAINT "whatsapp_ai_replies_style_valid" CHECK ("whatsapp_ai_replies"."style" is null or "whatsapp_ai_replies"."style" in ('en','hi','hinglish')),
	CONSTRAINT "whatsapp_ai_replies_text_len" CHECK (("whatsapp_ai_replies"."question" is null or char_length("whatsapp_ai_replies"."question") <= 4096) and ("whatsapp_ai_replies"."reply" is null or char_length("whatsapp_ai_replies"."reply") <= 4096)),
	CONSTRAINT "whatsapp_ai_replies_attempts_valid" CHECK ("whatsapp_ai_replies"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "whatsapp_ai_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone" text NOT NULL,
	"last_inbound_at" timestamp with time zone NOT NULL,
	"paused_until" timestamp with time zone,
	"pause_reason" text,
	"lease_until" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_ai_threads_phone_valid" CHECK ("whatsapp_ai_threads"."phone" ~ '^\+[1-9][0-9]{7,14}$'),
	CONSTRAINT "whatsapp_ai_threads_pause_reason_valid" CHECK ("whatsapp_ai_threads"."pause_reason" is null or "whatsapp_ai_threads"."pause_reason" in ('customer_asked','assistant','capped'))
);
--> statement-breakpoint
ALTER TABLE "assistant_questions" ADD COLUMN "channel" text DEFAULT 'web' NOT NULL;--> statement-breakpoint
ALTER TABLE "whatsapp_ai_replies" ADD CONSTRAINT "whatsapp_ai_replies_thread_id_whatsapp_ai_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."whatsapp_ai_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_ai_replies" ADD CONSTRAINT "whatsapp_ai_replies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_ai_replies_event_uq" ON "whatsapp_ai_replies" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "whatsapp_ai_replies_open_idx" ON "whatsapp_ai_replies" USING btree ("status","created_at") WHERE "whatsapp_ai_replies"."status" in ('pending','working','sending');--> statement-breakpoint
CREATE INDEX "whatsapp_ai_replies_thread_idx" ON "whatsapp_ai_replies" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "whatsapp_ai_replies_user_id_index" ON "whatsapp_ai_replies" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "whatsapp_ai_replies_created_idx" ON "whatsapp_ai_replies" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_ai_threads_phone_uq" ON "whatsapp_ai_threads" USING btree ("phone");--> statement-breakpoint
ALTER TABLE "assistant_questions" ADD CONSTRAINT "assistant_questions_channel_valid" CHECK ("assistant_questions"."channel" in ('web','whatsapp'));--> statement-breakpoint
ALTER TABLE public.whatsapp_ai_threads ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.whatsapp_ai_replies ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.whatsapp_ai_threads, public.whatsapp_ai_replies FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER whatsapp_ai_threads_bump_version BEFORE UPDATE ON public.whatsapp_ai_threads
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER whatsapp_ai_threads_touch_updated_at BEFORE UPDATE ON public.whatsapp_ai_threads
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER whatsapp_ai_replies_bump_version BEFORE UPDATE ON public.whatsapp_ai_replies
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER whatsapp_ai_replies_touch_updated_at BEFORE UPDATE ON public.whatsapp_ai_replies
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
