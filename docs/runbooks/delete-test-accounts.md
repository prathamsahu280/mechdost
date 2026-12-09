# Deleting the test accounts

Founder, 2026-12-10: "yes remove all the test accounts" and "and their data aswell". Used once, before real customers
arrive, AFTER `docs/runbooks/purge-test-transactions.md` (that removes the test users' transactions and test shops;
it deliberately never deletes users). Code: `packages/db/src/repo/delete-test-accounts.ts` (selection, FK walk, apply,
backup), CLI `apps/api/src/cli/delete-test-accounts.ts` (Firebase and storage need the API's clients), test
`packages/db/test/delete-test-accounts.test.ts`. Decision: `docs/decisions.md` 2026-12-10 "Delete the test accounts".

## 1. Usage

```
pnpm db:delete-test-accounts                                   dry run (default), writes nothing
pnpm db:delete-test-accounts --apply --yes --backup-dir <dir outside the repo> [--media] [--firebase]
```

- `--max N` (default and ceiling 20): refuse when more accounts are selected.
- `--media`: also delete the storage objects the deleted rows referenced (Cloudflare R2 and Supabase Storage).
- `--firebase`: also delete the matching Firebase Auth users (by stored `firebase_uid`).
- `--also-delete <table.column>`: treat one more NOT NULL link as owned; only after the dry run named it as
  "NEEDS A LOOK" and it is clearly test data.
- Re-run after a failed `--media` / `--firebase` step: the DB part is committed, so the same command with
  `--apply --yes --backup-dir <same dir> --media --firebase` finds no accounts and finishes from `<dir>/_plan.json`.

## 2. What it selects

Exactly the purge's test users (`testUserSelect`): the QA test-phone range `+91 90000 0NNNN` and everyone on the
`ustaad_preview_testers` list. There is no `--include-user`. Refused outright: more than `--max` accounts; a protected
account (phone in `OPS_ALERT_WHATSAPP_TO` or `PROTECTED_ACCOUNT_PHONES`, name containing "pratham", "sahu" or an entry
of `PROTECTED_ACCOUNT_NAMES`); a tester-list member outside the QA phone range who holds a staff role.

## 3. What goes (ownership model, corrected 2026-12-10)

Rule: content is NEVER deleted because a test account authored, uploaded or created it. A link from `users` is either
OWNERSHIP (the row is the account's own data) or an ACTOR link (`created_by`, `uploaded_by`, `decided_by`,
`updated_by`, `granted_by` ...). The first live dry run showed why: staff imports had recorded the QA admin as
`media_objects.uploaded_by` / `product_photos.created_by`, so a "walk and delete" plan wanted the whole catalogue's
photos. Now:

- Deleted (explicit allow-list `OWNED_COLUMNS` in `delete-test-accounts.ts`): user roles, shop memberships, sessions and
  devices, addresses, vehicles, wishlists, recently viewed, notification preferences / bell notifications / outbox,
  push devices, consents, data-export requests, WhatsApp AI replies, coin account, the account's own trade account and
  business application, and the Mechanic Network member plus the preview-tester row.
- Deleted as children of those rows (allow-list `DELETABLE_CHILDREN`): a vehicle's papers / service log / odometer /
  part checks / reminders; a trade account's events; a member's posts, comments, answers, questions, reactions, saves,
  poll votes, follows, blocks, mutes, threads and messages, media (+ variants), verifications, vouches, attestations,
  badges, counters, Izzat ledger, strikes and job applications. A child table that is not on the list is never
  deleted.
- `media_objects` only for the account's own papers (`USER_OWNED_MEDIA_KINDS`, `vehicle_paper`); product, service,
  ticket, quote, delivery and agent-document media are never touched here. `--media` follows the same list.
- Everything else found by the foreign-key walk: a nullable link is set to null (old value in the backup, listed in the
  dry run), a NOT NULL link blocks apply as NEEDS A LOOK with up to 25 sample rows. That covers catalogue, settings,
  CMS, coupons, templates, level rules, tags, partner applications, shops, workshops and moderation history.
- `audit_log` and analytics `events` are kept (append-only history, pseudonymous). One `audit_log` row
  `accounts.test_deleted` records the user ids, the deleted counts and the unlinked columns.

Known NOT NULL actor links that need a founder decision (no system user exists to reassign them to, and history is not
deleted): `ustaad_moderation_actions.actor_id` (moderation history), `delivery_agent_invites.created_by`,
`agreement_versions.created_by`, `shop_agreements.accepted_by`, `partner_status_events.changed_by` and similar. The dry
run prints the rows; options: keep that one account, or `--also-delete table.column` when the rows are clearly test
data.

`--also-delete ustaad_moderation_actions.actor_id --also-delete delivery_agent_invites.created_by` (founder-confirmed
2026-12-10: all 17 actions are QA community-manager simulations, the invite is "Sonu QA") deletes only rows whose
actor/creator is a selected test user, with the append-only trigger pattern and the rows in the backup. A real member's
strike pointing at a deleted action gets `action_id` nulled, a report decided by a test account gets `decided_by`
nulled; both are kept. Repeat the flag for each link (the CLI accepts it several times).

Reports FILED by a test member (`ustaad_reports.reporter_id`) are that member's own data and are deleted with it (a
member-source report cannot exist without its reporter: CHECK `ustaad_reports_member_reporter`). Before apply, the
dry run probes every planned null-out in a rolled-back savepoint; a link whose null-out would break a CHECK of the kept
row is reported as NEEDS A LOOK with sample rows instead of failing at apply time. Tables are deleted child-first even
across nullable links, so ON DELETE SET NULL never fires on a row that is itself about to go.

Trade accounts: `trade_accounts` (one row per user, with `trade_account_events` verified/revoked) is the user's own
business-verification record. `purge-test-transactions` does not touch it (it is not a transaction), so this tool
deletes it, events first (append-only trigger pattern), together with the user.

## 4. Refusals and findings

- `TRANSACTIONS`: a test user still owns an order, order group, quote, service or roadside request, ticket, COD
  request, delivery agent, delivery rating, coin/savings/coupon row, review or cart. Run
  `pnpm db:purge:test-transactions` first.
- `NEEDS A LOOK`: a kept row has a NOT NULL RESTRICT link to a test user that is not owned (for example
  `agreement_versions.created_by`, `shop_agreements.accepted_by`, `ustaad_moderation_actions.actor_id`). Apply refuses;
  decide per table, then `--also-delete table.column` or fix the row.
- After the deletes the run re-checks every foreign key to `users` for a dangling row, asserts each deleted count equals
  the planned count and that no trigger is left disabled; any failure rolls the whole transaction back.

## 5. Append-only tables

Same pattern as the purge: `ALTER TABLE ... DISABLE TRIGGER <forbid_update_delete trigger>` around the delete or update,
`ENABLE` right after, all in the one transaction (DDL is transactional, so a rollback also undoes the DISABLE).
`session_replication_role` is never used.

## 6. Order of a live run

1. `pnpm db:purge:test-transactions` (apply) if the dry run reports TRANSACTIONS.
2. `pnpm db:delete-test-accounts` dry run; read the accounts (names + last four digits), counts, findings, storage and
   Firebase lists.
3. `--apply --yes --backup-dir <dir outside the repo>` first without `--media` / `--firebase`; check; then re-run the
   same command with `--media --firebase`.
4. Delete the backup directory once the founder confirms (it holds names, addresses and phones).

Prints names and the last four phone digits only; never a connection string, key or token.
