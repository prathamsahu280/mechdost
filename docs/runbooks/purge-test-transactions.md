# Pre-launch purge of test transactions, test shops and test workshops

Founder, 2026-12-02: "remove the demo transactions, orders etc etc everything", then "yeah remove the test workshops
and shops too". Used once, before real customers arrive. Code: `packages/db/src/repo/purge-test-transactions.ts`
(selection, plan, apply), CLI `packages/db/scripts/purge-test-transactions.ts`, test
`packages/db/test/purge-test-transactions.test.ts`. Decision: `docs/decisions.md` 2026-12-02 "Pre-launch purge".

## 1. What it selects

- **Test users**: the QA test-phone range (`+91 90000 0NNNN`, the same rule as the Mechanic Network launch cleanup),
  the `ustaad_preview_testers` list, plus any id passed with `--include-user <uuid>` (for example the founder's own
  ₹1 test order). Users are never deleted.
- **Transactions** owned by a test user, with everything that hangs off them: order groups (only when every order in
  the group is a test user's), orders, items, assignments, events, shipments, delivery switches, reservations,
  payments, refunds and refund events, savings ledger rows, coin rows, coupon redemptions, invoices, shop payout
  entries, quotes (+ events, lines, messages, offers, reads), service requests (+ events, photos, proposals, bills,
  estimates, arrival codes, moves, and the garage odometer / part-check / photo-signal rows that point at them),
  roadside requests, support tickets (+ messages; guest tickets only when linked to a purged order/request), carts,
  reviews, COD requests, delivery agents of test users (only when every job they served goes too), their documents,
  events, payouts and invites, delivery jobs (+ offers, events, handover codes, ratings), and the
  `media_objects` rows of the purged photos and documents.
- **Notifications about purged things**: bell rows (`notifications.entity_id`), the notification outbox history
  (`dedupe_key` carries the entity id), live pings.
- **Test shops / workshops**: a demo-seed fixture name (`packages/db/seed/raipur-demo.json`), a QA/Test/Demo word in
  the name, or owned by a QA account (shop staff / workshop owner role). Partner rules use the QA accounts only, never
  an id added with `--include-user`; "created by a QA account" alone is not enough (`only_created_by_signal`, kept).
  A workshop that a QA member's network job (no trade account) or attestation (no owner phone) still names cannot be
  unlinked (CHECKs `ustaad_jobs_one_employer`, `ustaad_attestations_owner_known`): it is NEEDS A LOOK
  (`network_rows`) unless `--with-network-links` is given, which deletes those QA network rows (and the job
  applications) with it; rows of non-QA members always block. One with a non-test partner or with transactions that are kept is
  listed as **NEEDS A LOOK** and kept. With a shop go its listings/stock rows (`shop_inventory`), PIN codes, price
  requests, delivery-mode requests, staff, staff invites, agreements, warnings and the partner role grants
  (`user_roles` with that `shop_id` / `workshop_id`); with a workshop its services, slots and change requests. The
  catalogue (products, variants, photos) stays.
- Anything owned by someone not on the test list is printed under **NEEDS A LOOK** and kept.

## 2. What it never deletes

Users, addresses, vehicles, products and the catalogue, settings, CMS, Mechanic Network content, `audit_log`,
analytics `events`, `webhook_events` (Razorpay dedupe: a late redelivery finds no payment and is harmless),
`partner_status_events` history. Two nullable Mechanic Network links (`ustaad_jobs.workshop_id`,
`ustaad_attestations.workshop_id`) are set to null when their test workshop goes; `ustaad_members.workshop_id` and the
appeal-ticket links of `ustaad_reports` / `ustaad_strikes` are set to null by their own `ON DELETE SET NULL`. One
`audit_log` row `purge.test_transactions` records the counts.

## 3. How append-only tables are handled

Tables guarded by `forbid_update_delete()` (order, refund, service, quote, delivery, COD and savings events, ledgers,
agreements, warnings) are deleted inside the one transaction as
`ALTER TABLE <t> DISABLE TRIGGER <t>_append_only` → `DELETE` → `ALTER TABLE <t> ENABLE TRIGGER <t>_append_only`.
DDL is transactional in Postgres: if anything fails, the rollback also undoes the DISABLE. Before commit the code
asserts that no trigger in the schema is disabled and throws otherwise. `session_replication_role` is never used
(it would also switch off foreign-key checks). The DB role must own the tables (the dry run prints the role and any
table it does not own). `lock_timeout` is 10 s.

## 4. Safety checks

- Every row is materialised first (temp tables in the same transaction). An **FK guard** walks `pg_constraint` and
  reports any kept row that still points at a purged row: `restrict` and `cascade` findings refuse the apply,
  `set_null` findings are listed (kept rows that will lose a link), `cleared` are the two links the purge clears itself.
- Each delete must remove exactly the planned number of rows, otherwise everything rolls back.
- Stock: held reservations of purged orders on kept shops give their `reserved` back; committed sales are reported,
  `on_hand` is not changed. Workshop slot bookings of purged proposals on kept workshops are released; workshop
  ratings recomputed when a purged review touched a kept workshop.
- GST invoices: the dry run prints the number of finalised invoices and the `invoice_counters` rows. If test invoices
  were ever finalised, resetting the counter so real invoice #1 starts clean needs the founder's OK (it is not done by
  this script).

## 5. Run it

Dry run (default; the transaction is rolled back, nothing changes):

```
pnpm db:purge:test-transactions --backup-dir <folder outside the repo> [--include-user <uuid>]
```

Add `--with-network-links` to remove the QA network rows that keep a test workshop. Read: test users, PURGE list, NEEDS A LOOK list, shop/workshop candidates with owners, rules and dependents, rows per
table with owner names, the FK guard, stock, invoices, storage objects. The backup folder gets one JSON file per
table plus `_plan.json`. It holds personal data (addresses, phones inside order snapshots): keep it private, outside
the repo, and delete it once the purge is confirmed.

Apply (only with the founder's OK on the dry-run lists):

```
pnpm db:purge:test-transactions --apply --yes --backup-dir <folder outside the repo> [--include-user <uuid>]
```

The backup is written before the delete; it also holds the old values of kept rows that lose a link
(`relinked.<table>.<column>.json`: SET NULL and cleared links). Repeat the dry run right before the apply: real
customers keep signing up and the counts drift. Pick a quiet moment: `DISABLE TRIGGER` holds an ACCESS EXCLUSIVE lock
on each append-only table until the commit (seconds). Run the dry run again afterwards: the PURGE list must be empty.

After the apply: the website shows cached sections (home "Workshops our customers trust", listings) until they
expire (about 60 s for published content) or until the web and API containers restart; restart them if a removed
shop or workshop is still visible. If every shop and workshop was test data, the live site has none afterwards:
products show as not available to order until a real shop lists stock, and service booking has no workshop until a
real one is approved. The demo seed (`pnpm db:seed:demo`) re-creates the demo shops; never run it on live (no deploy
step runs it).

Kept, not touched by this script: `partner_applications`, `business_applications`, `trade_accounts`, coupons (e.g.
`QAPASS3`), the testers' role grants other than shop/workshop ones (for example `delivery_agent`), and
`variant_price_daily` (a daily snapshot of shop offers, `src/repo/savings.ts`: the days already recorded keep the
test shops' prices as history; new days reflect real shops only).

## 6. Storage files

The script deletes database rows only. The dry run lists every storage object (bucket/path, original + thumbnail)
that the purge orphans (`service-photos` bucket: job photos, delivery photos, agent documents). Delete them after the
apply from Supabase Storage (dashboard or API); the photo orphan sweep (`runbooks/photos.md`) also finds them.

Mechanic Network files on Cloudflare R2 left by `pnpm db:ustaad:launch-cleanup --apply --yes --media` ("delete by
hand (host r2)") are deleted by `pnpm --filter @mechdost/api ustaad:r2-purge` (dry run lists `r2://bucket/key`;
`--apply --yes` deletes with the API's own SigV4 R2 adapter and marks the rows `purged`; needs the `R2_*` keys). It
selects only media of QA testers in `removed_archived` without a legal hold.

## 7. Rollback

Before apply: nothing to roll back. After apply: the rows are in the backup JSON; restoring means inserting them back
in parent → child order with the append-only triggers disabled the same way. Storage objects deleted by hand cannot
be restored.
