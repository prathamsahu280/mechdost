CREATE TABLE "ustaad_whatsapp_holds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"subject_key" text NOT NULL,
	"pending_count" integer DEFAULT 1 NOT NULL,
	"first_event_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_event_at" timestamp with time zone DEFAULT now() NOT NULL,
	"release_at" timestamp with time zone NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ustaad_whatsapp_holds_kind_valid" CHECK ("ustaad_whatsapp_holds"."kind" in ('verified','verification_update','message_request','question_answered','account_notice')),
	CONSTRAINT "ustaad_whatsapp_holds_count_positive" CHECK ("ustaad_whatsapp_holds"."pending_count" >= 1)
);
--> statement-breakpoint
ALTER TABLE "ustaad_whatsapp_holds" ADD CONSTRAINT "ustaad_whatsapp_holds_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ustaad_whatsapp_holds_subject_uq" ON "ustaad_whatsapp_holds" USING btree ("user_id","kind","subject_key");--> statement-breakpoint
CREATE INDEX "ustaad_whatsapp_holds_release_idx" ON "ustaad_whatsapp_holds" USING btree ("release_at");--> statement-breakpoint
-- Mechanic Network WhatsApp anti-spam queue (founder 2026-12-01): worker and API only, no direct client access.
ALTER TABLE public.ustaad_whatsapp_holds ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ustaad_whatsapp_holds FROM anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER ustaad_whatsapp_holds_bump_version BEFORE UPDATE ON public.ustaad_whatsapp_holds
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER ustaad_whatsapp_holds_touch_updated_at BEFORE UPDATE ON public.ustaad_whatsapp_holds
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
