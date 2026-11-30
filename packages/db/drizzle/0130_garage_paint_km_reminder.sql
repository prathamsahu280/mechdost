ALTER TABLE "vehicles" DROP CONSTRAINT "vehicles_colour_len";--> statement-breakpoint
ALTER TABLE "garage_reminder_sends" DROP CONSTRAINT "garage_reminder_sends_kind_valid";--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_colour_paint" CHECK ("vehicles"."colour" is null or "vehicles"."colour" in ('orange','blue','white','black','red'));--> statement-breakpoint
ALTER TABLE "garage_reminder_sends" ADD CONSTRAINT "garage_reminder_sends_kind_valid" CHECK ("garage_reminder_sends"."kind" in ('paper','part','service','km'));