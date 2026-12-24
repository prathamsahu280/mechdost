-- A visit is not an edit (2026-12-24). `ustaad_members.last_active_at` is now stamped by every request of a member (at most once a
-- minute). The version trigger counted that as an edit, so a profile or choices form opened before the visit was refused with
-- STALE_MEMBER. An UPDATE that changes nothing but `last_active_at` keeps `version` and `updated_at`; every other UPDATE, also
-- one that writes the same values again, bumps both as before.
-- Apply by hand BEFORE the code ships (the old code works with it too), on a database at 0178: this release goes first. There is
-- no 0179; the first-order offer that had that number follows as 0181 with a later `when`, else the migrator would skip it.
-- Replaces two triggers in place; no table is read or rewritten; safe to run twice.
DO $$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  CREATE OR REPLACE TRIGGER ustaad_members_bump_version BEFORE UPDATE ON public.ustaad_members
    FOR EACH ROW WHEN (
      NEW.last_active_at IS NOT DISTINCT FROM OLD.last_active_at
      OR (to_jsonb(NEW.*) - 'last_active_at') IS DISTINCT FROM (to_jsonb(OLD.*) - 'last_active_at')
    ) EXECUTE FUNCTION public.bump_version();
  CREATE OR REPLACE TRIGGER ustaad_members_touch_updated_at BEFORE UPDATE ON public.ustaad_members
    FOR EACH ROW WHEN (
      NEW.last_active_at IS NOT DISTINCT FROM OLD.last_active_at
      OR (to_jsonb(NEW.*) - 'last_active_at') IS DISTINCT FROM (to_jsonb(OLD.*) - 'last_active_at')
    ) EXECUTE FUNCTION public.touch_updated_at();
END $$;
