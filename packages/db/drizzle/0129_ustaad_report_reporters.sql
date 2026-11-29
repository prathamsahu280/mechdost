CREATE TABLE "ustaad_report_reporters" (
	"report_id" uuid NOT NULL,
	"reporter_id" uuid NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ustaad_report_reporters_report_id_reporter_id_pk" PRIMARY KEY("report_id","reporter_id"),
	CONSTRAINT "ustaad_report_reporters_note_len" CHECK ("ustaad_report_reporters"."note" is null or char_length("ustaad_report_reporters"."note") <= 500)
);
--> statement-breakpoint
ALTER TABLE "ustaad_report_reporters" ADD CONSTRAINT "ustaad_report_reporters_report_id_ustaad_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."ustaad_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_report_reporters" ADD CONSTRAINT "ustaad_report_reporters_reporter_id_ustaad_members_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."ustaad_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ustaad_report_reporters_reporter_id_index" ON "ustaad_report_reporters" USING btree ("reporter_id");--> statement-breakpoint
-- SIM-B9 (2026-11-29): later reporters of an open queue item; RLS on, no direct client access.
ALTER TABLE public.ustaad_report_reporters ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ustaad_report_reporters FROM anon, authenticated;
