-- WhatsApp updates switch (founder 2026-12-15, spec 10 "WhatsApp updates switch"): `whatsapp_optouts` keeps only a SHA-256
-- digest of a WhatsApp number with no account that replied "STOP NOTIFICATIONS" (a rider invite is then skipped, and a person who
-- signs up later with that verified number starts with the switch off). People with an account use their
-- `notification_preferences` row. New empty table; additive; RLS deny-all (API and worker only).
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "whatsapp_optouts" (
	"phone_hash" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_optouts_hash_valid" CHECK ("whatsapp_optouts"."phone_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE public.whatsapp_optouts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.whatsapp_optouts FROM anon, authenticated;
