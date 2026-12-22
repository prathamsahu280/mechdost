-- The photo of a held Mechanic Network post in the staff WhatsApp alert (founder 2026-12-22). Two additive changes:
-- 1. `staff_whatsapp_actions.shown_media_id`: the photo the alert really showed this person (null = words only). Publish from
--    WhatsApp is refused unless the post's files are exactly what was shown. No foreign key: it is a record of what was sent.
-- 2. `staff_wa_photo_uploads`: one row per alert (report and version), so the file is uploaded to Meta once for all recipients.
-- Apply by hand BEFORE the code ships (the code reads the new column). One DO block, so it lands whole or not at all however it is
-- run, never with the new table open before its RLS; safe to run twice.
DO $$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  ALTER TABLE "staff_whatsapp_actions" ADD COLUMN IF NOT EXISTS "shown_media_id" uuid;
  CREATE TABLE IF NOT EXISTS "staff_wa_photo_uploads" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"report_id" uuid NOT NULL,
  	"report_version" integer NOT NULL,
  	"media_id" uuid NOT NULL,
  	"status" text DEFAULT 'uploading' NOT NULL,
  	"provider_media_id" text,
  	"version" integer DEFAULT 1 NOT NULL,
  	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  	CONSTRAINT "staff_wa_photo_uploads_status_valid" CHECK ("staff_wa_photo_uploads"."status" in ('uploading','ready','failed')),
  	CONSTRAINT "staff_wa_photo_uploads_ready_has_id" CHECK (("staff_wa_photo_uploads"."status" = 'ready') = ("staff_wa_photo_uploads"."provider_media_id" is not null)),
  	CONSTRAINT "staff_wa_photo_uploads_report_id_ustaad_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."ustaad_reports"("id") ON DELETE cascade ON UPDATE no action,
  	CONSTRAINT "staff_wa_photo_uploads_media_id_ustaad_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."ustaad_media"("id") ON DELETE cascade ON UPDATE no action
  );
  CREATE UNIQUE INDEX IF NOT EXISTS "staff_wa_photo_uploads_report_uq" ON "staff_wa_photo_uploads" USING btree ("report_id","report_version");
  CREATE INDEX IF NOT EXISTS "staff_wa_photo_uploads_media_id_index" ON "staff_wa_photo_uploads" USING btree ("media_id");
  ALTER TABLE public.staff_wa_photo_uploads ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.staff_wa_photo_uploads FROM anon, authenticated;
  CREATE OR REPLACE TRIGGER staff_wa_photo_uploads_bump_version BEFORE UPDATE ON public.staff_wa_photo_uploads
    FOR EACH ROW EXECUTE FUNCTION public.bump_version();
  CREATE OR REPLACE TRIGGER staff_wa_photo_uploads_touch_updated_at BEFORE UPDATE ON public.staff_wa_photo_uploads
    FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
END
$$;
