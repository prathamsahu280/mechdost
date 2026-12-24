# GitHub Actions minutes: the `lean` CI profile (prepared 2026-12-01, NOT active)

Founder (2026-12-01): the repository goes private "when the website is completely launched" and Actions minutes must not be wasted.
Private repositories on the free plan get **2,000 Linux minutes a month**; every parallel job counts, each job is rounded up to a whole minute.
While the repository is public, minutes are free and **nothing here changes anything**: the whole setup sits behind one repository variable.

## 1. Today's usage

Public repository, measured 2026-12-01 with `gh api .../actions/runs/<id>/jobs` for 24 Nov to 1 Dec; billed minutes = sum of the jobs, each rounded up.

| Workflow (trigger)             | Runs | Billed min | Avg per run | Notes                                                                                           |
| ------------------------------ | ---- | ---------- | ----------- | ----------------------------------------------------------------------------------------------- |
| CI (push to main)              | 155  | 4,596      | 29.7        | check 12.2, browser suites 10.8, Docker build-only 4.6 (api 1.9 + web 2.7), real-mode build 2.2 |
| CI (pull request)              | 25   | 634        | 25.4        |                                                                                                 |
| CI (manual)                    | 2    | 61         | 30.5        |                                                                                                 |
| Deploy (after CI)              | 158  | 1,571      | 9.9         | images 3.9 (builds the same two images again) + deploy 6.2 (45 s check, up to 8 min cache warm) |
| UI state audit (full, manual)  | 31   | 3,534      | 114         | 10 parallel shards                                                                              |
| Visual review capture (manual) | 11   | 2,140      | 195         |                                                                                                 |
| **Total in 8 days**            | 382  | **12,536** | -           | about 1,570 a day; this one week would be 6 times a month's allowance                           |

Per day (CI push runs / Deploy runs, billed minutes of everything): 24 Nov 23/19 (1,185), 25 Nov 6/5 (239), 26 Nov 15/14 (612), 27 Nov 14/14 (614), 28 Nov 22/19 (892), 29 Nov 33/32 (4,663 incl. audits and visual captures), 30 Nov 67/54 (3,861), 1 Dec (to the morning) 2/1 (470).
CI + Deploy alone: 155 pushes in 8 days (about 19 a day, 67 on the busiest), about 40 minutes per push and deploy.

Findings: (a) CI builds both Docker images "build only" and Deploy builds them again (Deploy reads the same GHA layer cache, so the second build is partly cached, but it is still 4.6 + 3.9 minutes); (b) the web is built three times per push (check, real-mode, browser suites) plus the image build; (c) one full UI state audit costs about 114 minutes and one visual capture about 195, i.e. one of each is 15 % of a month.

## 2. The two profiles

Switch: repository variable `CI_PROFILE` (Settings, Secrets and variables, Actions, Variables). **Unset (or anything but `lean`) = today's behaviour, unchanged.**

| Trigger                       | Unset (public, today)                                                    | `CI_PROFILE=lean` (private)                                                                                                                                                                                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Push to main (code)           | `check`, Docker build-only, real-mode build, browser suites, then Deploy | only `check`: Prettier, then typecheck, lint, unit tests and production build limited to the packages the push touched (and their dependents); then Deploy                                                                                                                                                                                               |
| Pull request                  | everything                                                               | `check` (all packages)                                                                                                                                                                                                                                                                                                                                   |
| Nightly 02:00 IST (20:30 UTC) | nothing (every job skipped)                                              | `gate` (1 minute: any code commit in the last 26 h?), then browser suites (shell, demo flows, Hindi coverage, photo swipe, core state audit, JS weight of the demo), the real-mode build with the checkout suite and the JS budget, the browser suites of the real build (since 2026-12-24, two jobs), Docker build-only. Skipped if main did not change |
| Manual "Run workflow" on CI   | everything                                                               | everything (the way to run the full suite on demand, about 30 min)                                                                                                                                                                                                                                                                                       |
| Deploy                        | after green CI on a push; cache warm up to 480 s                         | same trigger; cache warm up to 240 s. CI builds no image in lean mode, so there is no duplicate build: Deploy builds once and pushes to GHCR                                                                                                                                                                                                             |
| UI state audit, visual review | manual                                                                   | manual (unchanged); 114 / 195 minutes a run, run them locally or sparingly                                                                                                                                                                                                                                                                               |

Scope rule (lean, push only): the diff against the previous main commit (`github.event.before`). If every changed file is under `apps/` or `packages/`, turbo runs `--filter=...[<before>]`. Anything else (lockfile, workspace or turbo config, lint/format config, `.github/`, `.nvmrc`), a missing previous commit or a manual run means all packages. Prettier always checks everything.

Caches (lean only; official `actions/cache`, GitHub-owned, pinned by SHA): the Next.js build cache (`apps/web/.next/cache`, keyed on lockfile + web sources) and the Playwright Chromium download (keyed on the lockfile; on a hit only the system libraries are installed). pnpm's store cache (`setup-node cache: pnpm`) already applies in both profiles. A turbo cache is deliberately not used: the filter already skips unchanged packages, and its entries are large and would compete with the Docker layer cache for the 10 GB cache limit.

Concurrency (both profiles, unchanged): one group per ref; branch runs cancel when superseded; a run on main always finishes and a newer push waits as the single pending run (see the comment in `ci.yml`). Deploy keeps `deploy-production` with no cancelling.

## 3. Estimate for lean (from the measured averages)

- Per merge to main: `check` about 9 min after scoping (12.2 unscoped) + Deploy about 8.4 (3.9 images + about 4.5 deploy with the shorter warm) = **about 18 minutes**.
- Nightly: gate 1 + browser suites 10.8 + real-mode build 2.2 + Docker images 4.6 = **about 19 minutes**; 1 minute on a night without code changes. Taken as 28 full nights, about 530 a month. _Until 2026-12-24; the table below counts the next line._
  - _Since 2026-12-24 (estimate):_ the real build also carries the checkout suite and the JS budget (about 5 instead of 2.2) and two more jobs of about 6 each for the Hindi crawl and the moved specs: **about 34 minutes** a full night, about 950 a month.

| Merges to main per day | Merge minutes a month | Nightly | Total a month | Fits 2,000?                                        |
| ---------------------- | --------------------- | ------- | ------------- | -------------------------------------------------- |
| 1                      | 540                   | 950     | 1,490         | yes (75 %; 510 spare, about 2 on-demand full runs) |
| 2                      | 1,080                 | 950     | 2,030         | no; yes with the nightly run three nights a week   |
| 3                      | 1,620                 | 950     | 2,570         | no                                                 |
| 25 (this week's pace)  | 13,500                | 950     | about 14,500  | no, 7 times over                                   |

Lean mode fits at **one deploy a day**, or at two with the nightly run three nights a week (about 1,490 in all). At the current development pace it does not. Levers, in order: batch merges (the 2026-12-01 "batch merge, one CI run" way), then the nightly three nights a week (`30 20 * * 1,3,5`, saves about 540 a month), then drop the demo suites that a later stage of the demo removal has replaced, then drop the nightly Docker build (about 130 a month; Deploy would then be the first to see a broken Dockerfile). Do not run the sharded UI audit or visual capture more than once or twice a month while private; run them on the local PC.

## 4. What is lost in lean mode, and how to run it on demand

- Per push, the browser suites, the Hindi coverage gate (hard rule 10), the JS budget (hard rule 6), the real-mode build and the Docker build-only check no longer gate the deploy. They run the same night; a failure shows as a red nightly run. A bad push can reach production before the nightly run sees it: roll back with Actions, Deploy, Run workflow, `ref` = last good commit (`docs/runbooks/deploy.md`).
- To gate a risky change before it merges: Actions, CI, Run workflow on the branch (all jobs, about 30 min), or run `pnpm --filter @mechdost/web exec playwright test ...` locally.
- Affected-only runs trust turbo's dependency graph; a change outside `apps/` and `packages/` falls back to the full scope, and the nightly run covers the browser side.

## 5. How to switch on (when the repository goes private)

1. Merge the branch that added this (inert while the variable is unset).
2. Add the repository variable `CI_PROFILE` = `lean` (Settings, Secrets and variables, Actions, Variables; or `gh variable set CI_PROFILE --body lean`). It takes effect on the next run.
3. Make the repository private. After a week compare Settings, Billing, Actions usage with section 3.
4. To go back to the full pipeline: delete the variable (`gh variable delete CI_PROFILE`).

Scheduled workflows run only from the default branch, and GitHub disables them after 60 days without repository activity (any push re-enables them).

## 6. Checks done

Workflow files parsed as YAML; the `if:` expressions were walked through for push, pull request, schedule and manual events with the variable unset and set to `lean` (unset = the same jobs as before; a schedule event with the variable unset = every job skipped). No new third-party action: `actions/cache` (GitHub-owned) is pinned to v6.1.0 by commit SHA, released 2026-06-26; supply-chain rows in `docs/research/security-vulnerabilities.md` (SHA pinning, read-only token, no `pull_request_target`) hold. A branch cannot run these workflows without triggering them, so the first lean run is the real test: watch the first push and the first nightly run after switching.
