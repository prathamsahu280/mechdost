-- The occasional "get WhatsApp updates / offers" card (founder 2026-12-20; spec 10 "WhatsApp opt-in prompts"): one small row per
-- person and kind that remembers when the card was last shown, how many times "Not now" was tapped, the rest period after that
-- and whether the person accepted. New table, additive (safe before the code), RLS deny-all (API only).
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "whatsapp_prompt_state" (
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"last_shown_at" timestamp with time zone,
	"dismiss_count" integer DEFAULT 0 NOT NULL,
	"snooze_until" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_prompt_state_user_id_kind_pk" PRIMARY KEY("user_id","kind"),
	CONSTRAINT "whatsapp_prompt_state_kind_valid" CHECK ("whatsapp_prompt_state"."kind" in ('updates','offers')),
	CONSTRAINT "whatsapp_prompt_state_dismiss_count" CHECK ("whatsapp_prompt_state"."dismiss_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "whatsapp_prompt_state" ADD CONSTRAINT "whatsapp_prompt_state_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE public.whatsapp_prompt_state ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.whatsapp_prompt_state FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER whatsapp_prompt_state_touch_updated_at BEFORE UPDATE ON public.whatsapp_prompt_state
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
