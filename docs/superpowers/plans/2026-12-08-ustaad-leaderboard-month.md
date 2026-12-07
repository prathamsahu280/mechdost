# Area leaderboard and Ustaad of the Month Implementation Plan

> **For agentic workers:** executed inline by builder D (native), one commit per task.

**Goal:** Monthly + all-time Hunar leaderboard per city/area, and an admin-picked Ustaad of the Month per city.

**Architecture:** trigger-kept monthly roll-up table; pure ranking/shortlist/month helpers in `@mechdost/shared`;
one repository file `packages/db/src/repo/ustaad/recognition.ts`; member routes `apps/api/src/routes/ustaad/recognition.ts`,
admin routes `apps/api/src/routes/admin-ustaad-month.ts`; web pages `/ustaad/leaderboard`, `/ustaad/month`, admin
console section `month`, image route `apps/web/src/app/api/ustaad-month-image/route.tsx`.

**Tech Stack:** Drizzle + Postgres, Hono zod-openapi, Next.js 16, next/og.

**Spec:** `docs/superpowers/specs/2026-12-08-ustaad-leaderboard-month-design.md`

## Global Constraints

- Hunar is never money; Coins are discount-only (spec 20); coin grant `kind = adjust`, reason `ustaad_of_month`.
- IST month boundaries; integer coins; uuid ids; conditional updates with `version`; outbox notices; en + hi strings.
- Name and photo public only after consent purpose `ustaad_public_recognition`; otherwise initials, no photo.
- Settings: `ustaad.leaderboard.enabled` (true), `.min_hunar` (1, 0–10000), `.size` (50, 10–200);
  `ustaad.month.enabled` (true), `.coins` (500, 0–5000), `.shortlist_size` (10, 3–30), `.no_repeat_months` (6, 0–24),
  `.min_active_days` (0, 0–28), `.runner_up_mentions` (false), `.allow_current` (false).

## Review Focus

- A month with no eligible member: shortlist empty, pick refused 422, board shows the empty state with one action.
- Two staff pick at once: unique (city, month) → the second gets 409, coins granted once.
- Ledger row at 23:59 IST on the last day vs 00:01 IST next day: different months (unit + DB test).
- Viewer not listed (no consent / not verified): own rank null with a reason, board still shown.
- City manager of city A asks for city B shortlist/pick: 404.

### Task 1: shared — months, ranking, shortlist, consent purpose, settings, DTOs, analytics, i18n

Files: `packages/shared/src/ustaad/recognition.ts`, `dto/recognition.ts`, `codes.ts`, `settings.ts`, `analytics.ts`,
`coins.ts`, `rbac.ts`, `notice-catalogue.ts`, `notice-api.ts`, i18n en/hi. Test `packages/shared/test/ustaad-recognition.test.ts`.
Produces: `istMonthOf(d): string /* YYYY-MM */`, `istMonthStartUtc(m)`, `istMonthEndUtc(m)`, `previousIstMonth(m)`,
`isClosedIstMonth(m, now)`, `rankBoard(rows: {memberId, points}[]): {memberId, points, rank}[]`,
`shortlistExclusion(c): code | null`, `recognitionInitials(name)`, `monthLabel(m, locale)`.

### Task 2: db — schema, migration, repository

Tables `ustaad_hunar_monthly`, `ustaad_month_awards`; trigger; backfill; consents/coin CHECKs; badge seed.
Repo: `ustaadLeaderboard`, `ustaadLeaderboardViewerRank`, `ustaadLeaderboardCities`, `ustaadMonthShortlist`,
`pickUstaadOfMonth`, `ustaadMonthWinners`, `myUstaadMonthAward`, `answerUstaadMonthConsent`, `ustaadMonthShare`,
`retryUstaadMonthPost`, `ustaadMemberMonthBadges`. Test `packages/db/test/ustaad-recognition.test.ts`.

### Task 3: API — member + admin routes, RBAC, rate limits

Tests `apps/api/test/ustaad-recognition-api.test.ts` (role leak, 404 cross-city, idempotent pick, consent).

### Task 4: web — leaderboard + history pages, winner consent card, entry links, admin section, image route

Tests `apps/web/test/ustaad-leaderboard.test.ts` (view model, strings both locales).

### Task 5: docs — spec 23/12/20, decisions, progress, questions, README, learnings
