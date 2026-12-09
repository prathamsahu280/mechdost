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

## 3. What goes

The rows are found by walking every foreign key to `users` in `pg_constraint` (then the keys to those rows, and so on),
not from a fixed list:

- Owned rows (CASCADE or NOT NULL links, plus `coin_accounts`, `ustaad_members`, uploaded `media_objects`, notification
  outbox, WhatsApp AI replies): user roles, shop users, sessions and devices, addresses, vehicles with photos / papers /
  service log, wishlists, notification preferences and bell notifications, push devices, consents, and each network
  member with posts, comments, reactions, saves, poll votes, follows, blocks, message threads, media (+ variants) and
  the preview-tester row. Then the `users` rows.
- Nullable actor links on kept rows (`created_by`, `decided_by`, `updated_by`, `granted_by` ...) are set to null; the old
  values are in the backup and the dry run lists them.
- `audit_log` and analytics `events` are kept (append-only history, pseudonymous). One `audit_log` row
  `accounts.test_deleted` records the user ids, the deleted counts and the unlinked columns.

## 4. Refusals and findings

- `TRANSACTIONS`: a test user still owns an order, order group, quote, service or roadside request, ticket, COD
  request, delivery agent, delivery rating, trade account, coin/savings/coupon row, review or cart. Run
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
