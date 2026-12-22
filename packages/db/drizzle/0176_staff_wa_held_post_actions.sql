-- Staff WhatsApp alerts for the Mechanic Network (founder 2026-12-22): a held post gets Publish and Remove buttons, so the
-- one-time token table accepts the two new action codes. Widening a CHECK only: existing rows stay valid, safe to apply by hand
-- before the code ships (NOT VALID + VALIDATE keeps the lock short).
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "staff_whatsapp_actions" DROP CONSTRAINT IF EXISTS "staff_whatsapp_actions_action_valid";--> statement-breakpoint
ALTER TABLE "staff_whatsapp_actions" ADD CONSTRAINT "staff_whatsapp_actions_action_valid" CHECK ("staff_whatsapp_actions"."action" in ('approve_application','route_order','publish_held_post','remove_held_post')) NOT VALID;--> statement-breakpoint
ALTER TABLE "staff_whatsapp_actions" VALIDATE CONSTRAINT "staff_whatsapp_actions_action_valid";
