-- Staff WhatsApp alerts and one-tap actions (founder 2026-12-10; docs/decisions.md 2026-12-10; spec 13 "Actions from
-- WhatsApp"). Numbered 0157 on its branch (the lead renumbers at merge). Adds `staff_whatsapp_actions` (one-time tokens behind
-- the Approve / Route buttons: nonce unique, bound to one staff member, one entity at one version, an expiry; claimed by a
-- conditional UPDATE), the append-only `staff_whatsapp_action_events`, and `users.staff_wa_alerts` (a staff member's own
-- opt-out, default on; a constant default, so no table rewrite). Both new tables are empty.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "staff_whatsapp_action_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action_id" uuid,
	"staff_id" uuid,
	"sender_hash" text NOT NULL,
	"kind" text NOT NULL,
	"result" text,
	"props" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_whatsapp_action_events_kind_valid" CHECK ("staff_whatsapp_action_events"."kind" in ('issued','tap')),
	CONSTRAINT "staff_whatsapp_action_events_result_valid" CHECK ("staff_whatsapp_action_events"."result" is null or "staff_whatsapp_action_events"."result" in ('done','bad_token','bad_signature','expired','unknown_sender','wrong_sender','not_staff','no_permission','out_of_scope','already_used','already_handled','changed','not_found','needs_view','shop_not_eligible','rate_limited')),
	CONSTRAINT "staff_whatsapp_action_events_sender_hash" CHECK ("staff_whatsapp_action_events"."sender_hash" ~ '^[0-9a-f]{16}$')
);
--> statement-breakpoint
CREATE TABLE "staff_whatsapp_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nonce" text NOT NULL,
	"staff_id" uuid NOT NULL,
	"action" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"entity_version" integer NOT NULL,
	"shop_id" uuid,
	"status" text DEFAULT 'issued' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"result_code" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_whatsapp_actions_action_valid" CHECK ("staff_whatsapp_actions"."action" in ('approve_application','route_order')),
	CONSTRAINT "staff_whatsapp_actions_status_valid" CHECK ("staff_whatsapp_actions"."status" in ('issued','used','rejected')),
	CONSTRAINT "staff_whatsapp_actions_result_valid" CHECK ("staff_whatsapp_actions"."result_code" is null or "staff_whatsapp_actions"."result_code" in ('done','bad_token','bad_signature','expired','unknown_sender','wrong_sender','not_staff','no_permission','out_of_scope','already_used','already_handled','changed','not_found','needs_view','shop_not_eligible','rate_limited')),
	CONSTRAINT "staff_whatsapp_actions_used_has_time" CHECK ("staff_whatsapp_actions"."status" = 'issued' or "staff_whatsapp_actions"."used_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "staff_wa_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_whatsapp_actions" ADD CONSTRAINT "staff_whatsapp_actions_staff_id_users_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_whatsapp_actions" ADD CONSTRAINT "staff_whatsapp_actions_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_whatsapp_action_events_sender_hash_created_at_index" ON "staff_whatsapp_action_events" USING btree ("sender_hash","created_at");--> statement-breakpoint
CREATE INDEX "staff_whatsapp_action_events_action_id_index" ON "staff_whatsapp_action_events" USING btree ("action_id");--> statement-breakpoint
CREATE INDEX "staff_whatsapp_action_events_staff_id_created_at_index" ON "staff_whatsapp_action_events" USING btree ("staff_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_whatsapp_actions_nonce_uq" ON "staff_whatsapp_actions" USING btree ("nonce");--> statement-breakpoint
CREATE INDEX "staff_whatsapp_actions_staff_id_created_at_index" ON "staff_whatsapp_actions" USING btree ("staff_id","created_at");--> statement-breakpoint
CREATE INDEX "staff_whatsapp_actions_entity_id_index" ON "staff_whatsapp_actions" USING btree ("entity_id");--> statement-breakpoint
CREATE INDEX "staff_whatsapp_actions_shop_id_index" ON "staff_whatsapp_actions" USING btree ("shop_id");--> statement-breakpoint
CREATE INDEX "staff_whatsapp_actions_expires_at_index" ON "staff_whatsapp_actions" USING btree ("expires_at") WHERE "staff_whatsapp_actions"."status" = 'issued';
--> statement-breakpoint
ALTER TABLE public.staff_whatsapp_actions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE public.staff_whatsapp_action_events ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.staff_whatsapp_actions, public.staff_whatsapp_action_events FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER staff_whatsapp_actions_bump_version BEFORE UPDATE ON public.staff_whatsapp_actions
  FOR EACH ROW EXECUTE FUNCTION public.bump_version();--> statement-breakpoint
CREATE TRIGGER staff_whatsapp_actions_touch_updated_at BEFORE UPDATE ON public.staff_whatsapp_actions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();--> statement-breakpoint
CREATE TRIGGER staff_whatsapp_action_events_append_only BEFORE UPDATE OR DELETE ON public.staff_whatsapp_action_events
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();
