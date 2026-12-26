# Mechanic Network launch (founder 2026-12-01)

Launch = remove the QA test content, then switch `ustaad.access` from `staff_preview` to `open`. Do the steps in order.
The cleanup script is `packages/db/scripts/ustaad-launch-cleanup.ts` (`pnpm db:ustaad:launch-cleanup`); spec 23 § 3
(access, preview testers) and decisions 2026-12-01 "Mechanic Network launch cleanup".

## 1. Merge state check

- `git log origin/main` contains the network batches the founder wants live (placeholder for signed-out and signed-in
  non-members, member editing, chat fixes) and the cleanup script (`pnpm db:ustaad:launch-cleanup` exists).
- The last deploy run is green and the containers are healthy (`docs/runbooks/deploy.md`). Migrations run first; this
  launch needs no migration.
- You run the script from a machine that has the live `.env` (`DATABASE_URL`, and for `--media` also `SUPABASE_URL` and
  `SUPABASE_SECRET_KEY`). Never paste those values anywhere.

## 2. Dry run, review with the founder

```
pnpm db:ustaad:launch-cleanup
```

Default is a dry run; nothing changes. It prints:

- the QA tester members (display name and which rule found them: `tester_list` = a row of the preview-tester list,
  active or removed; `qa_test_phone` = an account on the Firebase test-number range). No phone numbers are printed.
- **REMOVE** table: posts, stories, comments, questions, answers, jobs, messages with id, author name, created time
  (UTC), the rule that matched (`tester_list`, `qa_test_phone`, `text_marker`, combinations) and the first 60
  characters. `text_marker` = the text contains `(QA`, `QA TEST` or `QA test`.
- **NEEDS A HUMAN LOOK**: content with a QA marker written by a non-tester. Never removed by the script. Read each; if
  it is test content, remove it in Admin → Ustaad → Moderation, otherwise leave it.
- counts of what is left in place (reactions, saves, poll votes, follows, job applications by testers), the number of
  in-app notifications that would be dismissed, and the storage files of the removed items.

Read the REMOVE table with the founder. Expect about 24 posts, 2 QA-marked questions and a few answers, jobs and
messages. Anything real in the table: stop, tell the lead, do not apply. Remaining QA member profiles (the 7 linked
test accounts) stay as members; decide with the founder whether to ban or hide them (Admin → Ustaad → Members) before
or after the launch. That decision is not part of the script.

## 3. Apply

```
pnpm db:ustaad:launch-cleanup --apply --yes
```

One transaction, all or nothing. For each row it uses the normal removal path (`removeUstaadTarget`, the one the
moderation console uses): status `removed` (messages: `deleted_at`), a `ustaad_removed_archive` snapshot (kept for
`ustaad.mod.retention_days`, then purged by the daily job), a `ustaad_events` row `removed` with reason
`qa_test_cleanup`, and the item's media moved to `removed_archived` (signed URLs refused at once). The word filter's own
open reports on the item are dismissed (event `closed_target_removed`). Reports by a member or staff, legal, grievance, image
check, child-safety and intimate-image reports, and any report in review stay in the queue; the script prints their codes. It also dismisses
(soft, `dismissed_at`) the bell rows of the testers and the bells about the removed items, and writes one `audit_log`
row `ustaad.launch_cleanup` with the counts. Append-only tables (`ustaad_events`, `audit_log`, the Hunar Points ledger) are only
appended to. Reactions, saves, follows, votes and applications are not deleted; they disappear with the content.
No author is notified. Run it twice: the second run removes nothing (idempotent).

Optional, deletes the removed items' files from storage for good (Supabase host; an R2 host prints the keys to delete
by hand), then marks them `purged`:

```
pnpm db:ustaad:launch-cleanup --apply --yes --media
```

Files on Cloudflare R2 (printed as "delete by hand (host r2)") are deleted by
`pnpm --filter @mechdost/api ustaad:r2-purge` (dry run lists them; `--apply --yes` deletes and marks them `purged`;
see `runbooks/purge-test-transactions.md` § 6).

Run the plain dry run again afterwards: the REMOVE table must be empty.

## 4. Flip access to `open`

Admin → Ustaad → General → "Access" switch → **Open** → Save (super admin). Or Admin → Settings → `ustaad.access`.
It takes effect within about 10 seconds on every instance (the gate caches the mode for 10 s). The change is audited
(`admin_ustaad_access_changed`). The preview-tester list can stay; `open` ignores it.

## 5. Verify on the live site

1. Signed out, `/ustaad` shows the blurred preview, not "page not found"; the status line says "Open now".
2. Signed in as an account that is not a mechanic: the card offers "Apply as a mechanic" (or "See verification
   progress" when it has applied).
3. Signed in as an eligible member (a workshop owner, staff or an approved mechanic): the feed, Ask, Jobs and Discover
   load, no QA post, question or job is visible, and a new post can be made and removed again (use the founder's own
   account; delete it after).
4. `/hi/ustaad` shows no English outside the allowlist.
5. Admin → Ustaad console: the queue is empty or holds only real reports.

## 6. WhatsApp templates

Network messages (`ustaad.invite` and the decision notices) use WhatsApp templates that send only after Meta approves
each language and staff switch the event on (`docs/runbooks/whatsapp-templates.md`, Admin → Settings → Notification
templates). Check the status of each `ustaad.*` template there. Pending or rejected ones stay silent and the bell and
email still work, so the launch does not wait for them.

## 7. Rollback

Admin → Ustaad → General → "Access" → **Staff preview** → Save. Anonymous and non-eligible viewers see the preview
again within 10 s, members keep their data. To hide the network entirely choose **Off**. Removed QA content stays
removed (the archive keeps it for the retention period; an appeal-style restore is a moderation action, not needed for
QA rows).
