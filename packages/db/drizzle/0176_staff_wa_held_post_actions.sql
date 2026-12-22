-- Staff WhatsApp alerts for the Mechanic Network (founder 2026-12-22): a held post gets Publish and Remove buttons, so the
-- one-time token table accepts the two new action codes. Widening a CHECK only: existing rows stay valid.
-- Safe to apply by hand before the code ships: one DO block is one statement, so the old rule and the new one swap in the same
-- transaction however it is run, and it gives up after 5 s if the lock is not free. ALTER TABLE takes an ACCESS EXCLUSIVE lock
-- and holds it while the existing rows are checked; the table keeps one row per alert button, so that takes milliseconds.
DO $$
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  ALTER TABLE public.staff_whatsapp_actions
    DROP CONSTRAINT IF EXISTS staff_whatsapp_actions_action_valid,
    ADD CONSTRAINT staff_whatsapp_actions_action_valid
      CHECK (action in ('approve_application','route_order','publish_held_post','remove_held_post'));
END
$$;
