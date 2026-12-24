# Where the notes disagree (2026-12-24)

Found while writing `../rules-in-force.md`. Line numbers are those of commit `c6014a898`; lines move, so search for the words. Entries of the logs are named by date and heading since part 2 of the clean-up (2026-12-24). Decisions that a later decision reversed are not repeated here: see "Superseded" in `../rules-in-force.md`.

"DEC" is `docs/decisions.md`, "Q" is `docs/questions-for-user.md`. Entries before 2026-12-11 are in `docs/decisions/<month>.md`, answered questions in `docs/questions/`.

## Corrected in this change

| Where                                      | It said                                               | True                                                          | Source                                  |
| ------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------- |
| `runbooks/deploy.md:47`, `:113`, `:114`    | The website runs on demo data and demo sign-in        | Real data and real sign-in since 2026-11-22                   | DEC 2026-11-22 "Real mode switched on"  |
| `runbooks/deploy.md:141`                   | The website reads nothing from the server `.env`      | It gets two secrets through compose                           | `deploy/compose.yml`                    |
| `runbooks/deploy.md:187`                   | No Firebase key file goes on the server               | It is there, mounted read-only (as line 147 says)             | `deploy/compose.yml`, `apps/api` config |
| `runbooks/deploy.md:223`                   | The domain still points at the parking page           | DNS was moved on 2026-11-13                                   | DEC 2026-11-13 "Hosting"                |
| `runbooks/deploy.md:315`, `:336`           | CI runs five browser spec files                       | Six, with `admin-hidden`                                      | `.github/workflows/ci.yml`              |
| `runbooks/deploy.md:342`                   | Full `pnpm check` before every release                | Affected tests, full web lint, typecheck; GitHub runs all     | DEC 2026-12-22 "Test clean-up"          |
| `runbooks/deploy.md:526`, `:527`           | No monitoring yet; Supabase handles backups           | Monitoring is built; backups are not automatic                | `runbooks/monitoring.md`, Q-OPS-3       |
| `runbooks/deploy.md:534`, `:625`           | Real mode, quotes, coins and reviews are still to do  | All live or built since November                              | DEC 2026-11-14 and 2026-11-22           |
| `runbooks/setup.md:3`, `:17`, `:48`, `:49` | Secrets live in Vercel and Google Secret Manager      | Server `.env`, GitHub variables, mounted key file             | DEC 2026-11-13 "Hosting"                |
| `runbooks/setup.md:13`, `:42`              | First Supabase project                                | Another project since 2026-12-08                              | DEC 2026-12-08 "Supabase moved"         |
| `runbooks/firebase.md:10`, `:24`, `:29`    | Launch on `mechdost-prod`, Cloud Run, no key file     | The live site runs on `mechdost-dev`, with a mounted key file | Q "Q93", GitHub variable                |
| `runbooks/firebase.md:32`                  | Ops and finance set prices, catalogue managers do not | Only super admin and catalogue manager                        | `packages/shared/src/rbac.ts:279`       |
| `specs/16:11`, `:37`, `:41`, `:47`         | Vercel, Cloud Run, Cloudflare in front, Upstash       | One AWS server, own Redis, R2 for photos                      | DEC 2026-11-13, 2026-11-24, 2026-12-08  |
| `specs/16:33`                              | Real mode is blocked by shared rate limits            | Closed 2026-12-21                                             | DEC 2026-12-21 "Server-side API calls"  |
| `plan.md` (whole file)                     | Read as the current plan                              | History; the superseded parts are listed at its top           | DEC, dates given there                  |

## Still wrong, left alone

These files are being changed by other branches, are code or configuration, or need a yes first. A ready change for the `CLAUDE.md` reading order, the resume hook and the advisor skill was handed to the lead on 2026-12-24; its rows go when that change lands.

| Where                                              | It says                                                   | True                                                                                                        | Source                              |
| -------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `.claude/hooks/resume.mjs:10`                      | Prints the "NOW" line of `progress.md` after compaction   | The first such line was from 2026-11-22; see below                                                          | The hook takes the first `- **NOW`  |
| `CLAUDE.md` rules 1 and 13, map                    | Every session reads both logs whole                       | About 250,000 words; `now.md` and `rules-in-force.md` exist now                                             | This change                         |
| `CLAUDE.md` rule 14                                | Every change passes the full `pnpm check`                 | Local gate is the affected tests                                                                            | DEC 2026-12-22 "Test clean-up"      |
| `CLAUDE.md:92`                                     | 274 Chhattisgarh PINs                                     | 281                                                                                                         | DEC 2026-12-10 "PIN list completed" |
| `CLAUDE.md:92`                                     | Vehicle photos are never processed on the founder's PC    | The founder allowed it once more on 2026-12-09                                                              | DEC 2026-12-09 "Vehicle photos"     |
| `progress.md`, 134 headings                        | "not pushed"                                              | Most are on `main`                                                                                          | `git log origin/main`               |
| `progress.md`, two lists                           | "NOW: resume list", 16 and 17 December                    | Old; see `now.md`; they stay as history                                                                     | `now.md`                            |
| `skills/release-and-deploy/SKILL.md:12`            | Full `pnpm check` before pushing                          | See `runbooks/deploy.md` § 4.4                                                                              | DEC 2026-12-22 "Test clean-up"      |
| `skills/website-testing/references/commands.md:51` | First Supabase project                                    | Another project since 2026-12-08                                                                            | DEC 2026-12-08 "Supabase moved"     |
| `.mcp.json:5`                                      | First Supabase project                                    | Another project since 2026-12-08                                                                            | DEC 2026-12-08 "Supabase moved"     |
| `.env.example`, one comment                        | Workload Identity                                         | Mounted key file                                                                                            | DEC 2026-11-22                      |
| `CLAUDE.md` rule 10                                | The Hindi gate is the demo crawl `hindi-coverage.spec.ts` | New pages go into the crawl of the real build; the ready text is in commit `5806bc816`; the founder decides | DEC 2026-12-24 "The checks stand"   |
| `deploy/env.server.example`, Firebase comment      | No key file on the server                                 | It is there                                                                                                 | `deploy/compose.yml`                |
| `apps/api/src/config.ts`, messages                 | "Cloud Run load balancer"                                 | Caddy on the AWS server                                                                                     | DEC 2026-11-13 "Hosting"            |
| `specs/13:35`                                      | Cloudflare WAF in front of Vercel and Cloud Run           | Neither; no Cloudflare in front of the site                                                                 | DEC 2026-11-14 "Security review"    |
| `specs/01:353`                                     | "My vehicles" became "My Garage"                          | "My Vehicles" again                                                                                         | DEC 2026-12-06, 2026-12-19          |
| `README.md`                                        | The index table is there three times                      | One copy is enough                                                                                          | The file itself                     |

Changed by part 2 of the clean-up (2026-12-24):

- **Resume hook:** `progress.md` has one "NOW" line, and it points to `now.md`. The hook prints that line.
- **Reading order:** `progress.md` and `decisions.md` together have about 45,000 words now. `CLAUDE.md` and the skills still name them without the folders.
- **"not pushed":** 77 headings in `progress.md` say "(on main since)"; the four newest are unmarked. The archives say it once, at the top.
- **The index of `README.md`** stands there once.

## Entries of decisions.md that disagree with each other

- Key file on the server: forbidden (2026-11-13), required (2026-11-14)
  - Entries: 2026-11-13 "Hosting: Docker on the user's AWS server"; 2026-11-14 "Security review of 20 attack classes".
  - Which one holds: the entry of 2026-11-14.
- Who sets prices, both 2026-11-14
  - Entries: 2026-11-14 "Security review of 20 attack classes"; the inbox answer "Price access" in `../questions/answered-2026-11.md`.
  - Which one holds: the inbox answer; the role file agrees.
- Emails to addresses typed on public partner forms, both 2026-11-15
  - Entries: 2026-11-15 "Email merge rulings"; 2026-11-15 "Transactional emails built".
  - Which one holds: "Email merge rulings"; `repo/partner-applications.ts` agrees.
- Purge of test transactions: "not applied yet", and done 2026-12-10
  - Entries: 2026-12-02 "Pre-launch purge of test transactions"; Q-PURGE-1 in `../questions/answered-2026-12.md`; the build log, 2026-12-02 evening "test data purged on live".
  - Which one holds: Q-PURGE-1: it is done. The build log says that it also ran on 2026-12-02.
- The chat button question is called answer A, and answer B
  - Entries: 2026-12-02 "Audit batch A fixes"; 2026-12-03 "Night rulings: chat button stays floating (B)"; 2026-12-03 "stays floating and visible".
  - Which one holds: B; the behaviour described is the same.
- Roadside refund "automatic", and only after approval
  - Entries: 2026-12-10 "Roadside from every Chhattisgarh PIN"; 2026-12-18 "Guest sign-in walls".
  - Which one holds: the entry of 2026-12-18.
- 860 products are "sell on order", and have no price at all (both 2026-12-15)
  - Entries: 2026-12-15 "Delivery promise, WhatsApp part lookup Phase 1"; 2026-12-15 "Correction: 860 live products".
  - Which one holds: the correction.
- Shops cannot buy; "shops and mechanics buy parts too"
  - Entries: 2026-11-22 "Shop accounts cannot order"; 2026-12-23 "One honest review request".
  - Which one holds: the entry of 2026-11-22; the later one only explains who may open Alerts. **Confirm with the founder**.
- Raw events are never pruned; the event store is pruned
  - Entries: 2026-12-01 "Growth analytics"; 2026-12-20 "Utility picture welcome".
  - Which one holds: open; Q-GROWTH-3 says nothing is dropped yet.

## The two "PENDING DECISIONS" tables

DEC had the table twice. The second was the longer and newer copy (rows 1 to 35, no row 10). Rows 1 to 20 are the same in both, except row 4. They are one list since part 2 of the clean-up (2026-12-24): the settled rows stand under it, row 3 stays pending because Q9 and Q63 are open, and row 4 keeps both wordings.

**Settled, although the row still looks open:**

- 1 Payment methods: cash on delivery and Razorpay; cash only by approval (2026-11-26).
- 2 Items after the purchase: answered 2026-11-13; exchanges never.
- 3 WhatsApp to support tickets: the row says built, but the inbox (Q9) still says "decide later". Not checked in the code.
- 4 Vehicle data: decided 2026-12-01.
- 16 Hindi road names: answered in the inbox (Q64).
- 17 and 18 Bulk quotes, photos and online payment: built 2026-11-16.
- 15 only points to other rows. 8, 13, 24, 27 and 34 say themselves that they are closed.

**Really still pending:**

- 5 Vehicle fields.
- 6 SMS provider.
- 7 Address and routing provider, for places outside Raipur.
- **9 Commission and payouts for shops and workshops.**
- **11 CIN and the name of the grievance officer** (the founder: later, before launch).
- 12 Razorpay connection for the assistant.
- 14 Baseline defaults to confirm.
- **19 The guard before orders can earn Coins.**
- 20 How long deleted job photos are kept.
- **21 Credit notes** (needs the invoice issuer, Q97, first).
- 22 Who settles an unsure refund by hand.
- 23 A second payment for a paid order: today a person refunds it from the dashboard.
- **25 Credit for mechanics:** built, off until a legal check.
- 26 Job card and invoice for mechanics.
- 28 Certificate upload.
- 29 Clearing old device rows.
- 30 Travel radius of a mechanic.
- 31, 32, 33 Mechanic Network: public report, member reviews, queue filters.
- 35 Shop filters by technical data.

"Pending" means that a word search of both files found no answer; one given in other words could be missed.

## Sentences replaced in part 2 (2026-12-24)

Kept here, because nothing was to be deleted:

- `README.md`: "`progress.md` and `decisions.md` are logs, too long to read whole (about 250,000 words): search them."
- `README.md`: "The index (the table below is there three times; one copy will go when the logs are archived):"
- `README.md`: "Deferred choices go into the PENDING DECISIONS table in `decisions.md`; decided ones move to a dated entry."
- `now.md`: "Notes clean-up part 2 (archive the logs): waits for these merges."
- `now.md`: "Rows in `questions-for-user.md`; the default is in use meanwhile."
- `now.md`: "Why something was decided: search `decisions.md`. What was built: search `progress.md`. Both are too long to read whole."
- `open-items-2026-12-14.md`: "QFU's Open table is pasted four times (lines 13-123, 125-233, 235-339, 341-444); line numbers point to the first copy."
- This page: "DEC has the table twice, at lines 991 and 1054. The second is the longer and newer copy (rows 1 to 35, no row 10). Rows 1 to 20 are the same in both, except row 4. The first copy can go when the log is archived."
