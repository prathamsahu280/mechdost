# Commands, suite map and environments

## Gates (run from the repo root)

| Command                                                                                                                    | What it runs                                                                                                                                                                                                                                                                                                                                   | When                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `pnpm check`                                                                                                               | Prettier check + typecheck + ESLint (0 warnings) + all package tests (Turborepo, one task at a time)                                                                                                                                                                                                                                           | Before every commit                                                                                  |
| `pnpm test:affected` (`scripts/test-affected.mjs`; flags after `--`: `--plan`, `--smoke`, `--no-smoke`, `--full`)          | Local gate: `vitest related` per package for the diff vs `origin/main` + uncommitted, tests that read source files as text, db integrity tier on schema/migration changes, then a ~2 min smoke set (money, payments, refunds, RBAC, session, UI consistency). Config, lockfile, vitest config, CI or tooling changes fall back to the full run | Local pre-push gate (about 2-4 min instead of about 19). **CI always runs everything** (`pnpm test`) |
| `pnpm --filter @mechdost/<pkg> test`                                                                                       | One package's Vitest suites                                                                                                                                                                                                                                                                                                                    | While working on it                                                                                  |
| `pnpm --filter @mechdost/web build` then `pnpm --filter @mechdost/web exec playwright test e2e/<file>.spec.ts --workers=1` | One browser suite against the production build                                                                                                                                                                                                                                                                                                 | Before UI commits (low-memory machine: one file per run)                                             |
| `node apps/web/scripts/measure-js.mjs` (with `next start --port 3100` running)                                             | Client JS budget, 180 KB gzip per page                                                                                                                                                                                                                                                                                                         | After page changes                                                                                   |
| `pnpm db:migrate`                                                                                                          | Apply migrations to `DATABASE_URL` (Supabase dev)                                                                                                                                                                                                                                                                                              | After schema changes, then the Supabase advisors via MCP                                             |
| `pnpm lhci`                                                                                                                | Lighthouse CI                                                                                                                                                                                                                                                                                                                                  | **Planned** (needs a preview deploy)                                                                 |

## Suite map (regenerated 2026-11-11 from the files that exist)

| Suite                                                                                                                                                             | Location                                                                                                                                                                                                                                                              | Status                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Unit (money, GST, ids, invoice, IST, state machines, rbac, text cleaning, policy, analytics, source hygiene, tooling hooks)                                       | `packages/shared/test`                                                                                                                                                                                                                                                | ✅                                                              |
| DB integrity + repositories (constraints, triggers, CAS, assignments, stock, routing, delivery codes, orders, support, content, coins, live relay, notifications) | `packages/db/test` (PGlite)                                                                                                                                                                                                                                           | ✅                                                              |
| API (auth, RBAC, role-leak, validation, rate limits, idempotency, errors, headers, catalogue, checkout, orders, support, WhatsApp webhook, config)                | `apps/api/test`                                                                                                                                                                                                                                                       | ✅                                                              |
| Web unit (view models, API source, CSP, customer blocks, demo store, money input, safe redirect)                                                                  | `apps/web/test`                                                                                                                                                                                                                                                       | ✅                                                              |
| Browser (Playwright, desktop 1440 + mobile 390; axe inside the suites)                                                                                            | `apps/web/e2e`: shell, demo-flows, hindi-coverage, audit, roles, consent, delivery, order-cancel, request-cancel, support, partners-admin, admin-site, admin-notifications, customer-blocks, coins-policy, typed-text, catalogue-api (API mode), real-auth (emulator) | ✅ (CI runs shell, demo-flows, hindi-coverage since 2026-11-11) |

### 3a. Walk the states (UI changes)

For every page or component the change touches, answer these in the report. "Not applicable" needs a reason.

1. **Which stored keys does it read?** (`docs/runbooks/ui-testing.md` §1). For each: empty, one, many, at its
   limit, invalid row.
2. **Which roles can reach it?** Guest, customer, shop, workshop, admin: what each sees, and the guard for the rest.
3. **Which status codes can the record be in?** Every code of its machine in `packages/shared/src/state`, closed
   ones too (cancelled, rejected, closed, expired, revoked). Say which ones the demo store cannot represent and
   where they are tested instead.
4. **What do the other roles see after each control is used?** Name the page and the count that changes.
5. **Which deadlines apply?** (offer timer, invite, quote validity, block end, ticket SLA.) Both sides, with
   `page.clock`.
6. **Second tab or second person:** stale `version`, `storage` event, sign-out or block while the page is open.
7. **Combinations:** at least nothing · ongoing order + open ticket + cart · everything at once · at the limits.
8. **Is the seeded data on screen?** Each matrix page asserts a marker of its world before the layout checks.
   | Concurrency on real Postgres | CI `postgis/postgis` service container | ⏳ planned (review A4) |
   | Webhook chaos (Razorpay) | `apps/api/test/webhooks` | ⏳ with payments |
   | Visual snapshots vs concept | — | ⏳ planned |
   | Lighthouse CI | `lighthouserc.json` | ⏳ planned (needs a preview deploy) |
   | RLS policy matrix | `packages/db/test/rls.test.ts` | ⏳ when policies are added (Q73) |

## Environments

- **PGlite** (in-process Postgres 17 + PostGIS/citext/pg_trgm/btree_gist) via `@mechdost/db/testing` → `createTestDb()`. Single connection: proves constraints/triggers/CAS, not true parallelism.
- **Supabase dev** (`ewrszfqhgbrriqqggjts`) — migrations + advisors; never run destructive test data there.
- **Firebase Auth Emulator** (`FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`; the SMS code is random, not `123456`); fetch codes via
  `GET http://127.0.0.1:9099/emulator/v1/projects/<id>/verificationCodes`.
- **Turnstile test keys**: site `1x00000000000000000000AA`, secret `1x0000000000000000000000000000000AA` (always pass);
  `2x...` variants always fail — use both in tests.
- **Razorpay**: test mode keys only; webhook tests sign payloads locally with a test secret.

## CI (`.github/workflows/ci.yml`)

Job `check`: frozen install → Prettier → typecheck + lint + unit tests → production build → `pnpm audit --audit-level=high` (report-only). Job `e2e-demo`: web build → Chromium → shell + demo-flows + hindi-coverage → JS budget. Node comes from `.nvmrc`. Planned: Postgres service-container concurrency suite, Lighthouse CI, visual suite.
