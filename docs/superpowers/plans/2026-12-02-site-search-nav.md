# Site search navigation (header palette) Implementation Plan

> Superseded in parts the same day (founder feedback): registry in `site-nav-data.ts` with a phrase table, roles from
> the path (`lib/site-nav-candidates.ts`), "Ask MechDost" row, palette look paused for Q-SEARCH-3. See decisions.md
> 2026-12-02 "(later)".

> **For agentic workers:** executed natively by the builder agent (lead's brief 2026-12-02). Steps use checkbox syntax.

**Goal:** the header search palette also finds the site's pages and features ("mechanic network", "ustaad",
"मैकेनिक नेटवर्क", "sos", "my garage" …) next to products, categories and brands, with a cleaner grouped UI.

**Architecture:** a typed destination registry + a tiny pure matcher in `packages/shared/src/site-search.ts` (imported
only by the lazy palette chunk); titles from the locale files, passed as props for the current locale; admin overrides
(hide, retitle, extra keywords, added internal destinations) stored as one `settings` document
`site.search_destinations` (pattern of `site.home_layout`), read in the locale layout with a cache tag. Role-gated rows
are derived from the href prefix (`/admin`, `/partner/...`) and shown only for the matching session role.

**Tech stack:** Next.js 16 client island (lazy), Hono + zod-openapi route, Drizzle repo, Vitest.

**Spec:** founder brief 2026-12-02 (lead's agent brief), spec 02 § Search, design-system § Site chrome v4.

## Global Constraints

- Nothing new in the first-load JS: `search-trigger.tsx` unchanged in imports; registry + matcher only in `header-search.tsx`'s chunk (guard `test/search-budget.test.ts`).
- Every user-facing string in `packages/shared/src/i18n/{en,hi}.json` (hard rule 10). No emoji; lucide icons only.
- Staff/partner routes never offered to guests or customers (prefix rule, not a per-entry flag).
- Admin-added hrefs: internal paths only (`/` first, no `//`, no scheme, no backslash), cleaned on write and read.
- Analytics: ids and counts only; no query text in new events.

## Review Focus

1. Product words ("exide", "battery", "20w40", "tyre", "oil") must not surface page rows (false positives) — negative matcher tests.
2. Short queries (< 4 chars) get no typo tolerance — test "sos" exact, "so" prefix only.
3. A guest with an admin-added `/admin/...` destination still sees no row — role test on custom entries.
4. Hindi/Hinglish queries (मैकेनिक, मिस्त्री, "mistri", "gaadi garage") — matcher tests.
5. Rows must not jump while suggestions load — previous product rows kept until the new answer lands.

---

### Task 1: Registry + matcher + overrides (shared)

**Files:** create `packages/shared/src/site-search.ts`, `packages/shared/test/site-search.test.ts`; export path in `packages/shared/package.json`.

- Produces: `SITE_DESTINATIONS: readonly SiteDestination[]`, `SiteDestination {id, href, icon, group, keywords, requires?}`,
  `destinationAudience(href): 'all'|'admin'|'shop'|'workshop'|'delivery_agent'`, `normalizeSearchText(s)`,
  `matchDestinations(query, entries, {limit}) → ranked`, `SearchNavOverrides` + `cleanSearchNavOverrides(raw)`,
  `readSearchNavOverrides(raw)`, `isSafeInternalHref(href)`.
- Tests: synonyms, Hindi, misspellings, negatives, role/audience, href safety, overrides apply.

### Task 2: API + repo (settings document)

**Files:** `packages/db/src/repo/site-config.ts` (get/save/reset search nav), `apps/api/src/routes/site-config.ts`
(public `GET /site/search-destinations`, admin `GET/PUT /admin/site/search-destinations`), tests in `apps/api/test`.

### Task 3: Web — layout read, header props, palette rebuild

**Files:** `apps/web/src/lib/site-config-content.ts` (`publishedSearchNav`), `app/[locale]/layout.tsx`,
`components/site/header.tsx`, `search-data.ts`, `header-search.tsx`, locale files, `lib/analytics.ts` + shared
analytics registry (`search_nav_selected`).

### Task 4: Admin editor

**Files:** `components/portal/admin-search-nav-api.tsx` (lazy, Layout section, real sign-in).

### Task 5: Tests, audit rows, docs

Route-existence test, budget guard, state-audit rows (`CHR-SEARCH` nav cases), checklist regen, decisions, spec 02,
spec 08, spec 12, design-system, progress, questions-for-user.
