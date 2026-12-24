# Setup runbook — accounts, keys and where they go

**Rule:** real secrets live only in the git-ignored root `.env` (local), in `/opt/mechdost/.env` on the server (API, worker) and in GitHub Actions secrets (deploy key, Sentry upload token). Never in git, never in chat, never in `CLAUDE.md`. Templates: `/.env.example` (every variable), `/deploy/env.server.example` (server).

_Corrected 2026-12-24: this page named Vercel and Google Secret Manager. Hosting is Docker on the AWS server since 2026-11-13 (`docs/runbooks/deploy.md`)._

## Local `.env` (repo root)

Copy `/.env.example` to `.env` and fill in the blanks as each service is set up. Development and the live site share one database (see "Supabase project" below), so every `pnpm db:*` command run with the real values changes **live** data.

| Variable                                                  | Where to get it                                                                                                                                                                           | Secret?                     |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `DATABASE_URL`                                            | Supabase → Connect → **Session pooler** URI (port 5432). Replace `<db-password>` with the database password. Copy the host exactly from the dashboard (it may be `aws-0-…` or `aws-1-…`). | **Yes** (contains password) |
| `DATABASE_POOL_URL`                                       | Supabase → Connect → **Transaction pooler** URI (port 6543), same password                                                                                                                | **Yes**                     |
| `SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`                | `https://<project-ref>.supabase.co` (ref: see below)                                                                                                                                      | No                          |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`                    | Supabase → API Keys → Publishable key                                                                                                                                                     | No (public by design)       |
| `SUPABASE_SECRET_KEY`                                     | Supabase → Project Settings → API Keys → Secret keys (`sb_secret_…`)                                                                                                                      | **Yes**                     |
| Firebase `NEXT_PUBLIC_FIREBASE_*`                         | Firebase console → Project settings → Web app SDK config                                                                                                                                  | No                          |
| `GOOGLE_APPLICATION_CREDENTIALS`                          | path to a Firebase Admin key file, git-ignored (`firebase.md` § Local setup). The server has its own copy (`deploy.md` § 3.5)                                                             | **Yes** (the file)          |
| `UPSTASH_REDIS_REST_URL/TOKEN`                            | Leave empty locally. Server: our own Redis (`deploy.md` § 3.5a)                                                                                                                           | token **Yes**               |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | Cloudflare → Turnstile → add site                                                                                                                                                         | secret **Yes**              |
| `NEXT_PUBLIC_MAPTILER_KEY`                                | MapTiler Cloud → API keys (restrict to your domains)                                                                                                                                      | No                          |
| `RESEND_API_KEY`                                          | Resend → API Keys                                                                                                                                                                         | **Yes**                     |
| Razorpay keys                                             | Razorpay dashboard → Test mode → API keys + Webhooks (live keys: `payments.md`)                                                                                                           | secret/webhook **Yes**      |
| MSG91 keys                                                | later                                                                                                                                                                                     | **Yes**                     |
| PostHog / Sentry                                          | `docs/runbooks/monitoring.md`                                                                                                                                                             | DSN/keys public-ish         |

## Running the API locally

```
pnpm db:migrate      # apply migrations (DATABASE_URL, session pooler)
pnpm db:seed         # sync permissions/roles from packages/shared/src/rbac.ts (idempotent)
pnpm --filter @mechdost/api dev   # http://localhost:4000 — /health, /ready, /v1/me, /openapi.json
```

Without Firebase keys the API expects the Auth Emulator (`FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`, `firebase emulators:start --only auth`). Without Upstash it uses the in-memory limiter and logs a warning (refused in production). `pnpm --filter @mechdost/api build` bundles to `apps/api/dist/server.mjs` (workspace packages inlined).

## Partner demo

See `docs/runbooks/demo.md` (no keys needed).

## Supabase project

- One project serves development and the live site: ref `pmldwnpwzqmwqeggiswm`, region Mumbai, Postgres 17.12 (since 2026-12-08; decision "Supabase moved to a new project"). The site left the first project, `ewrszfqhgbrriqqggjts`, on that day.
- Claude Code MCP: `supabase-mechdost` in `.mcp.json` (OAuth; no keys in the repo). **The committed entry still names the old project ref.**
- Recommended hardening (dashboard): disable the **legacy anon/service_role JWT keys** once the app uses the new `sb_publishable_` / `sb_secret_` keys; enable PITR before launch.

## Production

Full steps: `docs/runbooks/deploy.md` § 3.3 to § 3.5a.

- **Website:** public `NEXT_PUBLIC_*` values are GitHub repository variables, compiled into the image. Changing one needs a new deploy.
- **API and worker:** `/opt/mechdost/.env` (mode 600), set with `deploy/set-env.sh`. The Firebase Admin key is a file on the server, `/opt/mechdost/firebase-admin.json`, mounted read-only at `/run/secrets/firebase-admin.json`.
- _Superseded 2026-11-13: Vercel environment variables (web), Cloud Run with Google Secret Manager and Workload Identity (API)._
