# Test clean-up, 2026-12-22 (founder: "Yes, do all of it")

Source: the test audit of 2026-12-21 (9,272 vitest tests, 1,131 s on the founder PC). Decision entry in `docs/decisions.md`
(2026-12-22 - Test clean-up and affected-only local gate). Local gate: `pnpm test:affected`; CI still runs everything.

## 0. Restored after review (2026-12-22): kept, pending per-push replacement

An independent review found the replacement only in the manual full state audit, or in non-core audit rows, so these 16
files are back (restored from `origin/main`, all pass unchanged): undo-toast-portal, recently-viewed-layout,
layout-shift-frames, staff-chrome, garage-css, garage-print-css, garage-names, ustaad-layout-fit, ustaad-home-tiles,
ustaad-bench-motion, ustaad-post-header, ustaad-video-fixes, partner-kit-a11y, audit-batch-a-ui (CMP-EMPTY has no core
row), audit-batch-1a, compare-photo. They stay until a core state-audit row or a Playwright check runs on every push for
the same property. The table below still lists them for the record; read it with this section.

## 1. Brittle web files deleted (29 files, 186 tests)

They read a source file and pinned Tailwind classes, JSX shapes or pixel sizes. Geometry, 24/44 px targets, overflow,
focus rings and contrast are measured in a real browser by the UI state audit (`apps/web/e2e/state-audit/*`, run in CI
as "UI state audit and JS budget"), by axe inside `shell`/`demo-flows`, and by `chrome-fit`, `cart-stepper-geometry`,
`compare-table-geometry` and the other geometry specs. Founder-rule guards (no ticks, Hindi coverage, icon family, JS
budget, inline strings, tokens/contrast) were NOT touched.

| Deleted file                                                                                                        | What still covers it                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| audit-batch-a-ui, audit-batch-1a, audit-batch-2a, audit-fix-3c2                                                     | state audit (geometry, 24 px targets, scroll regions, compare hint `data-compare-hint` in `state-audit-checker.test.ts`); hint wording kept in `compare-hint-wording.test.ts` |
| ustaad-layout-fit, ustaad-home-tiles, ustaad-video-fixes, ustaad-post-header, ustaad-bench-motion                   | state audit on the `/ustaad` pages (overflow, tile size, 44 px targets), `ustaad-consistency.test.ts` (tokens), `ustaad-shell.spec.ts`                                        |
| garage-css, garage-print-css, garage-names                                                                          | state audit on `/garage`, `garage-consistency.test.ts`, `garage-tokens.test.ts`, axe (accessible names)                                                                       |
| account-single-column, account-signed-out-cls, account-menu-toggle                                                  | state audit (account pages, CLS), `chrome-fit.spec.ts` and `roles.spec.ts` (account menu open/close in a browser)                                                             |
| cart-pill-stable                                                                                                    | `cart-stepper-geometry.spec.ts`, `cart-motion.spec.ts`, state audit                                                                                                           |
| recently-viewed-layout, compare-photo                                                                               | state audit, `compare-table-geometry.spec.ts`, `compare-ui.spec.ts`                                                                                                           |
| signed-in-header-fit, site-chrome-fit, header-search-inline, staff-chrome, footer-apply-buttons, language-in-footer | `chrome-fit.spec.ts`, `shell.spec.ts` (CI), state audit, axe                                                                                                                  |
| layout-shift-frames, undo-toast-portal                                                                              | state audit CLS step, `no-reload-navigation.test.ts` (kept)                                                                                                                   |
| portal-forms-layout, partner-kit-a11y, partners-back-link-target                                                    | state audit (focus ring, 24 px target, overflow), axe, `ui-consistency.test.ts` (kept)                                                                                        |

## 2. Rewritten to behaviour (A2)

No DOM library is installed (adding one needs the dependency review in `docs/research/security-vulnerabilities.md`,
queued in `docs/questions-for-user.md`). Rewrites render with `react-dom/server` + `NextIntlClientProvider`, the harness
`card-info.test.ts` already uses, or call the code.

| File                                                                                                                                                                                                                                                             | Result                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ustaad-redesign-me-profile                                                                                                                                                                                                                                       | card parts now rendered in new `ustaad-card-parts.test.ts` (13 tests: rank plate metal and button, verified chip words, stats list, medal names, helped note hidden at zero, next-level progress numbers); class and CSS pins removed; tabs/actions wiring kept                 |
| ustaad-home-banned                                                                                                                                                                                                                                               | bell-link redirects now call the real pages and assert the redirect target in both locales                                                                                                                                                                                      |
| ustaad-bench-lift                                                                                                                                                                                                                                                | contrast and token tests kept; CSS-string tests dropped; the rule "every lift rule is scoped to the network marker" kept                                                                                                                                                        |
| ustaad-profile-restyle, ustaad-reply-composer                                                                                                                                                                                                                    | class and size pins dropped; actions, guard, placeholder length and recorder behaviour kept                                                                                                                                                                                     |
| ustaad-thread-a11y, ustaad-useful-izzat-float, ustaad-useful-proof, workshop-verified-since, ustaad-gate-locale, ustaad-save-wiring, live-request-wiring, vehicle-picker-wiring, account-security-signout, delivery-application-reference, devices-card-messages | kept unchanged: their DTO/i18n/translator parts are already behaviour tests; the remaining source checks guard wiring (lazy imports for the JS budget, a namespace shipped to the browser) that needs a DOM harness to rewrite. Not deleted, because they are the only coverage |

## 3. Left alone on purpose

`packages/db/test/{amaron,exide,tatagreen}-plan.test.ts` read `Desktop/autoparts` (9 skipped tests in CI): the founder has
not signed off the imports, so they stay as they are.

## 4. Merged (44 files into 11, no test removed)

| New file                                   | Former files                                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `apps/api/test/ops-small.test.ts`          | ops-heartbeat-stuck, ops-readings-ai-cap, sweep-watch, backoff, version-cap, photo-queue, errors                        |
| `apps/api/test/auth-small.test.ts`         | auth-ip-limit-first, custom-token-local, middleware-bypass, sentry-v11-smoke, rate-limit-refund, ustaad-media-rate-rule |
| `packages/db/test/catalogue-small.test.ts` | catalogue-fuzz, catalogue-photo-hole, search-hindi-parts                                                                |
| `packages/db/test/schema-small.test.ts`    | client-egress, garage-no-parallel-db, migration-journal-order, optout-schema-sync, status-report                        |
| `packages/db/test/orders-small.test.ts`    | cod-dc-batch, delivery-offer-expiry, purge-test-workshops, ustaad-qa-answer-rule                                        |
| `packages/db/test/battery-imports.test.ts` | amaron-import, exide-import, battery-import-variants                                                                    |
| `packages/db/test/tyre-imports.test.ts`    | tyre-import, apollo-import, apollo-plan                                                                                 |
| `packages/db/test/lube-imports.test.ts`    | lube-import, lube-hp-packs, lube-motul-import, lube-motul-plan, lube-motul-real, lube-servo-plan                        |
| `packages/db/test/catalogue-v2.test.ts`    | catalogue-v2-import, catalogue-v2-plan, catalogue-v2-hindi                                                              |
| `packages/db/test/price-sheet.test.ts`     | price-sheet-import, price-sheet-parse                                                                                   |
| `packages/db/test/skf.test.ts`             | skf-import, skf-plan                                                                                                    |

Tried and reverted: merging api files that seed their own rows (shop orders, cart cap, admin prices, workshop-verified-since,
minimal-body-sweep) into two files: they share one PGlite per file, so `states.code` and user phone numbers collided.
Not merged: `tatagreen-import` (its `csvRows` helper import clashes with the exide one) and the three plan tests that read
`Desktop/autoparts`.

## 5. Faster, same proof

| Test                               | Before | What changed                                                                             |
| ---------------------------------- | ------ | ---------------------------------------------------------------------------------------- |
| api `auth-signin-speed` (9 tests)  | 34 s   | virtual clock instead of real 400 ms waits; still asserts at most 6 serial outside calls |
| api `auth-password-catchup` (4)    | 13 s   | 5 ms polls; one 250 ms wait for the "nothing is sent" cases                              |
| shared `zero-downtime-deploy` (23) | 12.6 s | dry runs async, side by side, identical runs shared                                      |
| api `build-bundle`                 | 4.3 s  | unchanged: it is a real build and syntax check, not slow                                 |
