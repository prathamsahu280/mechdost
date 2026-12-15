-- WhatsApp updates switch (founder 2026-12-15, spec 10 "WhatsApp updates switch"): `whatsapp_optouts` keeps only a KEYED index of a
-- WhatsApp number that replied "STOP NOTIFICATIONS" (HMAC with the data index key; never the number). It is written with an
-- account's `notification_preferences` row for its own verified number, and alone for a number with no account; sending and a
-- new account's phone are checked against it. New empty table; additive; RLS deny-all (API and worker only).
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "whatsapp_optouts" (
	"number_index" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_optouts_index_valid" CHECK ("whatsapp_optouts"."number_index" ~ '^[A-Za-z0-9_-]{43}$')
);
--> statement-breakpoint
ALTER TABLE public.whatsapp_optouts ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.whatsapp_optouts FROM anon, authenticated;
