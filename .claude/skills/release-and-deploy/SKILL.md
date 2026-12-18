---
name: release-and-deploy
description: Use when shipping MechDost to production — "ship it", "deploy", "push to main", "release", "roll back", applying a migration to live, or checking a release after it went out. Docker on the AWS server via GitHub Actions to GHCR (blue/green). Not Vercel, not Cloud Run.
---

# Release and deploy (MechDost)

Source of truth: `docs/runbooks/deploy.md` (§ 4 how a deploy works, § 5 operations and rollback, § 6 migrations, § 8 troubleshooting) and `docs/runbooks/monitoring.md`. Deploy is Docker on the AWS server (`/opt/mechdost`), Caddy in front, images in GHCR. Ignore the `vercel:*` skills, `cloud-run-basics` and the cloud-run MCP.

## Before pushing

1. Gates green on the exact commit: `pnpm check` (Prettier, typecheck, ESLint zero warnings, tests) plus the e2e for the touched area (`website-testing` skill). Show the output.
2. An independent review (`code-review` / `requesting-code-review`, a fresh agent that did not write the code) says SHIP.
3. One release at a time. Never push while another deploy is running (`gh run list --workflow deploy.yml --limit 3`). The `deploy-production` concurrency group queues a second one, but do not rely on it.
4. Docs updated (`docs/progress.md`, decisions, runbook) in the same change (hard rule 1 and 13).

## Migrations first, by hand (deploy.md § 6)

If the commit adds `packages/db/drizzle/NNNN_*.sql`:

1. Read the SQL. It must be backward compatible (expand first, contract later): the old API keeps running until the deploy ends.
2. Apply from your machine in `packages/db`: `pnpm exec tsx --env-file=<repo>/.env src/migrate.ts` (same as `pnpm db:migrate`). Never print the env file or the connection string.
3. Only then push. A migration is never applied by the pipeline.

## Push and watch

```
git push origin <sha>:refs/heads/main      # only after gates + review SHIP
gh run list --limit 5                       # CI, then Deploy (workflow_run)
gh run watch <run-id> --exit-status
```

- `gh` can drop the connection mid-watch. Re-run `gh run list` before assuming a failure.
- CI green on `main` starts `Deploy`: job `images` builds and pushes `:<sha>` to GHCR, job `deploy` runs `release.sh <sha>` on the server. The new slot must pass `/ready` (database answers) and a real page render before Caddy switches; a bad slot is stopped and visitors keep the old one.
- Manual run or older ref: `gh workflow run deploy.yml -f ref=<sha>`.

## Post-deploy checks (all of them, not only /health)

1. Image tag is the pushed sha: `ssh ubuntu@<server> 'cd /opt/mechdost && grep ^IMAGE_TAG= .env && cat .slots && docker compose ps'` (host in deploy.md § 1).
2. Zero 5xx in the deploy window: deploy.md § 4.2 (Caddy access log grep for 502/503/504) and `docker compose logs --since 15m api_<slot> | grep -E 'ERROR|status":50'`. Expect nothing.
3. Key pages return 200: `/`, `/hi`, a product page, a shop page, `/api` health, and a DB-backed call (catalogue list, PIN check). A sign-in probe returns 401, never 504.
4. The feature itself in a real browser on `https://mechdost.com` (batch the checks; close the page, see `test-browser-hygiene` memory).
5. Bot changes: live test with `bot-live-test`.
6. Check again 1 to 2 hours later (5xx rate, worker `worker_started`).

## Rollback (deploy.md § 5 "Roll back")

- `gh workflow run deploy.yml -f ref=<older sha>` (rebuilds or reuses the image; swaps slots, no downtime).
- Emergency on the server: `./release.sh <older sha>` (needs `docker login ghcr.io` and the old images in GHCR).
- Migrations are not rolled back; that is why they are backward compatible.

## Post-deploy seeds and imports

Run only the ones the release notes name, after the code is live and verified: `pnpm db:seed:*` (add-only; `--dry-run` first), brand imports (see `catalogue-import`). Say what ran and the counts.

## Hard-won lessons (never repeat)

- **Never change DB pool or driver settings** (lifetime, idle, pipeline, prepare, pool size, TLS, self-healing wrappers) without a written risk note, a watched soak on the live server (at least 2 h of real traffic, p95 and 5xx) and an instant rollback ready. Two outages came from this (2026-12-11 pool lifetime 6 h: every DB read 504 for ~30 h; 2026-12-14 self-healing pool: ~18 % of GETs 504).
- **`/health` must reach the database.** A green `/health` that never touches Postgres hid a 30 h outage. Judge a release on DB-backed endpoints and `/ready`.
- **Alert on 5xx.** When the founder says something is not working, check live 5xx rates first. The in-app watchdog alerts on WhatsApp and email.
- **`max_pipeline` is 0** behind the Supavisor transaction pooler (`POOLER_MAX_PIPELINE`, shipped 5218f125c). postgres.js pipelining drops the second query. Never raise it. Run connection trials in a throwaway container on the server, never from the office PC.
- Never print secrets, `.env` content or connection strings in logs, chat or commits. The Actions logs are public.
- Never merge or push on the founder's behalf without his go-ahead; destructive or outward actions are queued in `docs/questions-for-user.md`.
