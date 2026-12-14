-- WhatsApp photo lookup (founder 2026-12-14, spec 18 "Photo lookup"): a `photo` reply kind with Meta's media id (a code, cleared
-- with the texts after 2 days), six photo outcomes, and the `assistant_photo` AI cost feature. Only CHECK constraints and one
-- nullable column on small tables; additive, no data change.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "ai_usage_events" DROP CONSTRAINT "ai_usage_events_feature_valid";--> statement-breakpoint
ALTER TABLE "whatsapp_ai_replies" DROP CONSTRAINT "whatsapp_ai_replies_kind_valid";--> statement-breakpoint
ALTER TABLE "whatsapp_ai_replies" DROP CONSTRAINT "whatsapp_ai_replies_outcome_valid";--> statement-breakpoint
ALTER TABLE "whatsapp_ai_replies" ADD COLUMN "media_id" text;--> statement-breakpoint
ALTER TABLE "ai_usage_events" ADD CONSTRAINT "ai_usage_events_feature_valid" CHECK ("ai_usage_events"."feature" in ('assistant','assistant_learning','assistant_photo','ustaad_correction','garage_ai','garage_ai_tools'));--> statement-breakpoint
ALTER TABLE "whatsapp_ai_replies" ADD CONSTRAINT "whatsapp_ai_replies_media_id_valid" CHECK ("whatsapp_ai_replies"."media_id" is null or "whatsapp_ai_replies"."media_id" ~ '^[A-Za-z0-9_-]{1,128}$');--> statement-breakpoint
ALTER TABLE "whatsapp_ai_replies" ADD CONSTRAINT "whatsapp_ai_replies_kind_valid" CHECK ("whatsapp_ai_replies"."kind" in ('text','media','photo','handoff_ack'));--> statement-breakpoint
ALTER TABLE "whatsapp_ai_replies" ADD CONSTRAINT "whatsapp_ai_replies_outcome_valid" CHECK ("whatsapp_ai_replies"."outcome" is null or "whatsapp_ai_replies"."outcome" in ('faq','answer','handoff','capped','media_prompt','handoff_ack','photo_exact','photo_similar','photo_none','photo_not_part','photo_capped','photo_unreadable','switch_off','window_closed','rate_limited','media_throttled','send_failed','error'));