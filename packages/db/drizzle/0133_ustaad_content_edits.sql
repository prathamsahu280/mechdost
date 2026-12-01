CREATE TABLE "ustaad_content_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"revision_no" integer NOT NULL,
	"editor_id" uuid NOT NULL,
	"city_id" uuid,
	"title" text,
	"body" text,
	"body_original" text,
	"correction" text DEFAULT 'none' NOT NULL,
	"fix_symptom" text,
	"fix_cause" text,
	"fix_fix" text,
	"poll_options" text[],
	"previous_status" text NOT NULL,
	"screen" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ustaad_content_revisions_type_valid" CHECK ("ustaad_content_revisions"."entity_type" in ('post','question','answer')),
	CONSTRAINT "ustaad_content_revisions_correction_valid" CHECK ("ustaad_content_revisions"."correction" in ('none','suggested_used','auto')),
	CONSTRAINT "ustaad_content_revisions_screen_valid" CHECK ("ustaad_content_revisions"."screen" in ('ok','hold')),
	CONSTRAINT "ustaad_content_revisions_revision_positive" CHECK ("ustaad_content_revisions"."revision_no" >= 1)
);
--> statement-breakpoint
ALTER TABLE "ustaad_answers" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ustaad_questions" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ustaad_posts" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ustaad_content_revisions" ADD CONSTRAINT "ustaad_content_revisions_editor_id_ustaad_members_id_fk" FOREIGN KEY ("editor_id") REFERENCES "public"."ustaad_members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ustaad_content_revisions" ADD CONSTRAINT "ustaad_content_revisions_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ustaad_content_revisions_entity_uq" ON "ustaad_content_revisions" USING btree ("entity_type","entity_id","revision_no");--> statement-breakpoint
CREATE INDEX "ustaad_content_revisions_editor_id_index" ON "ustaad_content_revisions" USING btree ("editor_id");--> statement-breakpoint
CREATE INDEX "ustaad_content_revisions_city_id_index" ON "ustaad_content_revisions" USING btree ("city_id");--> statement-breakpoint
-- Members edit their own words (founder 2026-12-01, Q-U-MINE1): every earlier version is kept, append-only, no direct client access.
ALTER TABLE public.ustaad_content_revisions ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.ustaad_content_revisions FROM anon, authenticated;--> statement-breakpoint
CREATE TRIGGER ustaad_content_revisions_append_only BEFORE UPDATE OR DELETE ON public.ustaad_content_revisions
  FOR EACH ROW EXECUTE FUNCTION public.forbid_update_delete();
