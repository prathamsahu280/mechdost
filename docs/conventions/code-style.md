# Code style and structure (CLAUDE.md hard rule 14)

Neat, consistent, optimised code is enforced by tooling, not by memory. A change is not done until
`pnpm check` passes (format check + typecheck + lint with zero warnings + tests).

## Tooling

- **Prettier** (`.prettierrc.json`): single quotes, trailing commas, width 110. Run `pnpm format`.
- **ESLint** (`eslint.config.mjs`): `typescript-eslint` strict + stylistic **type-checked** rules, `eqeqeq`,
  `prefer-const`, consistent `import type`, no unused vars, no floating promises, no unnecessary casts or
  conditions. `--max-warnings=0` in every package. Never disable a rule inline without a comment explaining why.
- **Exhaustive status switches** (2026-12-01): `@typescript-eslint/switch-exhaustiveness-check` is an error with
  `considerDefaultExhaustiveForUnions: false` and `allowDefaultCaseForExhaustiveSwitch: false`. A `default:` never
  excuses a missing union member, and a switch that lists them all has no `default:`; list closed states (cancelled,
  rejected, expired, refunded, …) with their own behaviour. A `default:` stays only on non-union values (`string`,
  `number`; add `case undefined:` when the value is optional). A status stored as text is narrowed to its union
  first (e.g. `onlinePaymentView`). Do not label a multi-state status with a 2-way ternary
  (`status === 'paid' ? A : B`); map it through an exhaustive helper (bug catalogue U1).
- **TypeScript**: `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`. No `any`; prefer `unknown` + narrowing.

## Repository layout

```
apps/web        Next.js (App Router) — routes, Server Components, UI only; calls the API
apps/api        Hono — routes → validated DTOs → services → repositories; no SQL in handlers
packages/shared Pure TS: money, time, ids, invoice numbers, state machines, Zod DTOs, i18n. No I/O.
packages/db     Drizzle schema, migrations, repositories (the ONLY place that writes SQL), test harness
packages/ui     Design tokens + primitives (shadcn-based)
packages/notify Notification channel adapters + templates
docs/           Decisions, specs, research, runbooks, progress ledger
```

### `apps/api` layout

```
src/config.ts        zod env schema (fail fast, production guards)    src/app.ts      createApp(deps) — composition only
src/middleware/*     security, auth/permissions, rate limits          src/routes/*    one router per feature (OpenAPI routes)
src/auth/*           token verifier interface + Firebase impl, cache  src/errors.ts   ApiError + standard error shape
src/rate-limit/*     limiter interface, memory (dev/test), Upstash    src/server.ts   process entry (real deps, shutdown)
```

Handlers validate with `.strict()` Zod schemas, call repository functions from `@mechdost/db/repo`, and map
results to response DTOs. Dependencies are injected through `AppDeps` so tests run on PGlite with fakes.

## Rules of thumb

- **One responsibility per file**; files over ~300 lines get split by concept, not by type.
- **Pure core, thin edges**: business rules live in `packages/shared` (pure, unit-tested); I/O lives at the
  edges (repositories, adapters, route handlers).
- **Repositories own SQL**: every state change goes through a repository function that takes an `actor`,
  uses a conditional UPDATE with `version`, and maps Postgres errors via `mapPgError`.
- **No non-null assertions in source**: check and throw a typed error instead (`NotFoundError`, `ConflictError`).
- **Name things for the domain** (`acceptAssignment`, not `updateRow`); comments explain _why_, not _what_.
- **Optimise deliberately**: index every foreign key and every query filter; single round-trip conditional
  updates instead of read-then-write; cursor pagination; no N+1 (batch or join); measure before micro-tuning.
- **Tests sit next to their package** (`test/*.test.ts`), named after behaviour, not functions.

## Finding dead code (`npx knip`)

Knip is **not** a dependency (dependency policy): run it ad hoc with `npx knip` (or `pnpm dlx knip`) from the repo
root; `knip.json` holds the settings. It is quiet about the known false alarms: hooks in `.claude/settings.json`,
the per-feature Playwright configs and their `*.shots.ts` / audit files, scripts run by hand (`apps/web/scripts`,
`packages/db/scripts`, the PDF sample CLI), `.d.mts` pairs, `docs/**`, `@sentry/cli` (Dockerfiles), `@fontsource/*`
(imported by path), the `openssl` binary and the intentional alias exports. Exports used only inside their own file
are not reported.

Whatever knip still prints is a **candidate, not a verdict**. Before deleting, check static, dynamic and string-built
imports, package scripts, Playwright and Vitest globs, tests that read source as text, `.github`, Dockerfiles, docs
and runbooks that tell a person to run it, and `git log` (was it superseded, or is it meant to be wired up?). An
unused safety check, "needs support" notice or sign-out clean-up may be a bug, not dead code: report it instead.
