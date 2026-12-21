# Test clean-up, 2026-12-22 (founder: "Yes, do all of it")

Source: the test audit of 2026-12-21 (9,272 vitest tests, 1,131 s on the founder PC). Decision entry in `docs/decisions.md`
(2026-12-22 - Test clean-up and affected-only local gate). Local gate: `pnpm test:affected`; CI still runs everything.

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
