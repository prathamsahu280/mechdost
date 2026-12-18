-- One bank/UPI reference (UTR) pays one manual refund (audit 2026-12-18). The same reference on two refunds is either a
-- typo or a payout counted twice; the repository now answers 409 REFERENCE_USED, and this index is the backstop under a race.
-- Live-safe: additive, no table rewrite of note, and it is created ONLY when no two bank/UPI refunds already share a reference
-- (case-insensitive); if duplicates exist the migration raises a notice and skips the index, the repository check still holds,
-- and staff fix the duplicates then re-run the CREATE statement below by hand.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "refunds"
    WHERE "mode" = 'bank_upi' AND "manual_reference" IS NOT NULL
    GROUP BY lower("manual_reference") HAVING count(*) > 1
  ) THEN
    RAISE NOTICE 'refunds_manual_reference_uq skipped: duplicate manual references exist (fix them, then create the index by hand)';
  ELSE
    CREATE UNIQUE INDEX IF NOT EXISTS "refunds_manual_reference_uq" ON "refunds" (lower("manual_reference")) WHERE "mode" = 'bank_upi' AND "manual_reference" IS NOT NULL;
  END IF;
END $$;
