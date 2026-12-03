-- "Verified since {year}" on workshop cards (decision 2026-12-03, research idea 7). Expand only: two new columns, a
-- backfill and a trigger that owns the date from now on. Never an invented date: there is no workshop events table,
-- the audit log was emptied on 2026-12-03, and the `admin_workshop_saved` server events carry `published` but not
-- `location_verified`, so they cannot prove when (or that, without a break) the location was verified. The backfill
-- uses the migration time, an upper bound flagged `verified_at_backfilled`. Its IST year is exact while it runs in
-- 2026 (a workshop verified now has been verified since this year at the latest; MechDost launched in 2026). The
-- UPDATE bumps `version` / `updated_at` of every verified workshop once (existing triggers): an open editor reloads.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "verified_at_backfilled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "workshops" SET "verified_at" = now(), "verified_at_backfilled" = true WHERE "location_verified";--> statement-breakpoint
ALTER TABLE "workshops" ADD CONSTRAINT "workshops_verified_at_needs_location" CHECK ("workshops"."location_verified" or "workshops"."verified_at" is null);--> statement-breakpoint
-- Every writer (staff create/edit, the pin-change approval, seeds, scripts) goes through this, so the date is right
-- whichever path flipped the flag, and no writer can move it while the location stays verified.
CREATE OR REPLACE FUNCTION public.workshops_stamp_verified_at() RETURNS trigger LANGUAGE plpgsql
  SET search_path = public AS $$
BEGIN
  IF NOT NEW.location_verified THEN
    NEW.verified_at := NULL;
    NEW.verified_at_backfilled := false;
  ELSIF TG_OP = 'INSERT' OR NOT OLD.location_verified THEN
    NEW.verified_at := now();
    NEW.verified_at_backfilled := false;
  ELSE
    NEW.verified_at := OLD.verified_at;
    NEW.verified_at_backfilled := OLD.verified_at_backfilled;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER workshops_stamp_verified_at BEFORE INSERT OR UPDATE ON public.workshops
  FOR EACH ROW EXECUTE FUNCTION public.workshops_stamp_verified_at();
