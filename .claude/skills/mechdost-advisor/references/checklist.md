# Advisor checklist — red flags per area

Mark each touched item ✅ / ⚠️ / ❌. Anything ❌ blocks implementation until fixed or explicitly ruled.

## Every task

- [ ] Read `docs/progress.md`, `decisions.md`, the spec, and `learnings.md` before acting.
- [ ] The change is in scope of the user's request (no silent widening or narrowing).
- [ ] Docs to update are listed and will change in the same commit (spec, decisions, progress, README index).
- [ ] No user question blocks work: it is queued in `docs/questions-for-user.md` with a default.
- [ ] Commit message has no AI attribution.
- [ ] Status labels and branches: every member of a status union is handled on purpose (no `default:` or 2-way
      ternary that lumps closed states — cancelled, rejected, expired, refunded, withdrawn, failed, returned — into
      the "in progress" case); the switch-exhaustiveness lint rule enforces the switch form (bug catalogue U1).
- [ ] `pnpm check` (format, typecheck, lint 0 warnings, tests) will be run and its output shown.
- [ ] For UI work: the plan names the world states and the cross-role checks, and the summary says which were
      rendered (theme × language × widths).

## Data / DB / schema (spec 14, research/data-integrity.md, skill drizzle-postgis-supabase)

- ❌ Status written with a plain UPDATE (no `WHERE status = $from AND version = $v`) or outside `packages/shared/state`.
- ❌ Money as float/`numeric` in app code, rupees instead of paise, rates not in basis points.
- ❌ Read-then-write for stock, counters, coupons, wallet (must be a conditional single statement or `FOR UPDATE`).
- ❌ New table without RLS enabled, without `version`/`updated_at` triggers when mutable, or with an unindexed FK.
- ❌ GST invoice number from a sequence or assigned before finalisation.
- ❌ Historical display joining live product/address rows instead of the order snapshot.
- ❌ Notification sent outside the outbox; webhook processed without event-id dedupe.
- ⚠️ Migration that locks big tables (no `lock_timeout`, non-concurrent index on a large table, drop column in the same release).
- ⚠️ Query without an index on its filter columns; offset pagination on growing lists (use cursors).
- ⚠️ Timestamps or "today" computed in UTC instead of IST business days.

- [ ] Any column holding government IDs (PAN, Aadhaar, GSTIN of individuals), bank/UPI details, document numbers or secrets is `*_enc` with `encryptedCheck` and written via `encryptField` (spec 13 "Encryption"); lookups use a blind index, never the plain value.
- [ ] Connections to non-local databases go through `createDb`/`tlsFor` (TLS required).

- [ ] Audit rows are written inside the same transaction as the change they describe, and only when a new change happened (idempotent replays write nothing).

## API (Hono)

- ❌ Handler queries tables directly (must call a repository with an `actor`).
- ❌ Permission checked only in the UI; missing `requirePermission`; cross-tenant id returns 403 instead of 404.
- ❌ Request body not validated with Zod `.strict()` DTOs (mass assignment risk).
- ❌ Mutating money endpoint without an idempotency key.
- ⚠️ Missing rate limit on a public or OTP endpoint; missing Turnstile on a guest form.
- ⚠️ Error leaks internals (stack, SQL) instead of `{ error: { code, message, requestId } }`.

## Auth / RBAC (spec 01, 13, skill firebase-phone-auth-rbac)

- ❌ Trusting a uid/role from the client body; not calling `verifyIdToken(token, true)` for sensitive actions.
- ❌ Roles in client-editable metadata; secrets in `NEXT_PUBLIC_*`.
- ⚠️ OTP endpoints without per-phone/IP/device limits, region policy and enumeration-safe responses.

- [ ] Locks and rate limits decide from the same atomic call that counts (never read-then-count; parallel-request test) — L69.
- [ ] Passwords: never logged or stored by us; one generic error for unknown account / wrong password; per-account lockout; API accepts only `phone` + `custom` tokens; no account creation without a verified phone (decision 2026-11-01).

## Payments (skill razorpay-payments)

- ❌ Amount taken from the client; HMAC over parsed JSON instead of raw body; no amount/currency assert.
- ❌ Refund without remaining-balance check under lock, or without an idempotency key.

## UI / UX (rule 2, design-system.md, ui-ux-pro-max, shadcn skills)

- ❌ New visual language (colours, fonts, radii) not in `design-system.md`.
- ❌ Logging `err.message` / `err.stack` / `String(err)` (database errors embed SQL parameters: phones, message text). Log `safeError(err)` from `apps/api/src/logger.ts` (class, SQLSTATE, frames) plus ids (security review 2026-11-03).
- ❌ A queue/job that retries the same failing item first forever: count attempts outside the rolled-back transaction and park after N.
- ❌ A commit chained after the gates with `;` (it runs even when the gates fail). Always `gates && git add && git commit`, and read the gate output before reporting (2026-11-03: a commit went out after a load-induced test failure).
- ❌ Test fixture codes (MD-/REQ-/SR-…) with I, L, O or U: the suffix is Crockford base32 (`0-9 A-H J K M N P-T V-Z`). Happened 3× (LIVE, RELA, SUPP) — build fixtures from `CROCKFORD` in `@mechdost/shared/ids`.
- ❌ A write that finds its target with the _read_ scope. Scope each action by the grants holding that action's own permission (e.g. `ticketScopeFrom(grants, 'tickets:reply')`).
- ❌ Inline user-facing string (must be in `packages/shared/i18n` en + hi).
- ❌ New content data (product/workshop/service/area/shop/category/template fields) without its Hindi version, or a map/third-party widget that ignores the locale (rule 10, user 2026-11-02). Run the Hindi crawl of the real build (`apps/web/e2e/real/hindi-coverage.api.ts`); every new route gets a line in `hindi-pages.ts` beside it. Also `e2e/hindi-coverage.spec.ts` while the demo exists: My Vehicles, the delivery portal and products other than oil are only there. The crawl reads made-up records: check the Hindi of seeds, migrations and imports in their own test.
- ❌ `<img>` instead of `next/image`; missing width/height or `sizes`; `priority` on non-hero images.
- ❌ Missing analytics events for new user actions (spec 12).
- ⚠️ More than one primary action per screen, stacked modals, empty state without one next action.
- ⚠️ Not checked at 390 / 768 / 1440 px, with Hindi text, keyboard-only and reduced motion — and not run through
  `e2e/state-matrix.spec.ts` (every role × theme × language × world empty/cart/busy, widths 320–1280;
  `docs/runbooks/ui-testing.md`). The user checks pages by eye in these states; so must we (UI review 2026-11-14).
- ❌ `position: fixed` UI (trays, bars, floating buttons) mounted inside anything animated or transformed, or an
  animation with fill `both`/`forwards` on a wrapper: fixed children then scroll with the page. Mount floating UI in
  the locale layout, outside `template.tsx`.
- ❌ Preferences kept only by a before-paint script or by `next/link` navigation across locales: React clears
  `<html>` attributes when the per-locale root layout changes, and next-intl only syncs `NEXT_LOCALE` on document
  requests. Language switches are full loads that keep query and hash.
- ❌ A header/toolbar row that only fits at the tested widths: check 320–700 px in steps of 10 (both languages).
- ❌ A scroll box inside the page (`max-h` + `overflow-auto`) for main content: it traps scrolling and cuts content.
- ❌ An "every page" client component (layout) that imports a shared module for one constant, or that could load
  on demand: check the JS budget for every route.
- ❌ UI change planned without naming the states it must be shown in. Before coding, list: the stored keys the
  screen reads, the roles that reach it, every status code of its record (closed ones too), and the worlds to render
  (`docs/runbooks/ui-testing.md`). Minimum: nothing · ongoing order + open ticket + cart · everything · at the limits.
- ❌ A control added without saying what each **other role** sees afterwards (page and count), and in which statuses
  the control is hidden or refused.
- ❌ New demo code: a demo copy of a screen, a new file under `src/demo`, a new import of it, or a new spec on demo data
  (founder 2026-12-23, `docs/plans/demo-mode-removal.md`). New specs: `apps/web/e2e/real/`.
- ❌ A test seed written by hand instead of from `e2e/fixtures/demo-world.ts`, or a seeded page with no assertion
  that the seeded record is on screen (2026-11-14: the busy world's ticket had the wrong shape and nothing failed).
- ❌ A third-party widget's background restyled without its text and link colours, or not checked with axe in both
  themes after it has loaded (T61).
- ⚠️ A new stored key or status without a row in the runbook's dimensions table and a world that renders it.
- ⚠️ A state the demo store cannot represent (online payment, refunds, estimate lines, bill, out of stock): say
  where it is tested instead; do not leave it silent.
- ⚠️ A deadline (offer, invite, quote, block, SLA) with no test on both sides of it.
- ⚠️ Demo-only controls ("advance", "demo reply", "demo offer") visible to customers: flag for removal before launch.
- ⚠️ Admin-editable content hard-coded (rule 8).
- ❌ A "Retry" or refresh that swaps the focused panel for a skeleton or another form: keep the control mounted
  (aria-busy on the region), focus the panel heading after, never return a bare skeleton after the first load
  (promoted from L-G2d + L-SAV3, 2026-11-26).
- ❌ A write that replaces or unmounts the focused control (block → card, row removed, step swap, `<dialog>` closed by
  unmounting, busy submit set `disabled`) with no focus target: move focus to the replacement in an effect keyed on
  the new state, use `aria-disabled` + early return on busy buttons, keep one always-mounted `role=status` per panel
  outside the swapped forms, close native dialogs with `.close()` before unmounting. Run the a11y specialists
  before the build, not after (promoted 2026-11-27 from L-B2, L-UCE2, L-UDW1, L-UDM1, L-P23e, L-USAGE2, L-DLV3;
  guard: `data-disclosure-trigger`/`data-panel-cancel` in `apps/web/test/panel-dismiss.test.ts` + e2e
  `toBeFocused()` after each swap).

### E-commerce rules (research 2026-12-20)

Full rulebook with "MechDost check" lines and the live-site gap list: `docs/research/ecommerce-ux-rules.md`.

- ⚠️ Vehicle picker visible on home and shop; saved vehicle drives list, PDP, search, cart (Baymard auto-parts benchmark 2026).
- ⚠️ Fitment is a verdict ("Fits / Does not fit / Check fit") from one authoritative record, never guessed (Baymard, Inchoo).
- ⚠️ Part numbers (OE, brand, cross-ref) near the title and searchable; exact matches rank first (Baymard search).
- ⚠️ Total cost incl. delivery, GST and COD fee near the buy button and in the cart; no surprise at checkout (Baymard: 39–40% abandon on extra costs).
- ⚠️ Delivery as a date plus a PIN check on the PDP, not "N days" (Baymard checkout).
- ⚠️ Return/fault policy summarised on the PDP in plain words, with replace-or-refund said once (Baymard: 60% look there).
- ⚠️ Price block = price, MRP, saving %, per-unit price, GST note; MRP must be provable (CCPA dark-pattern guidelines).
- ⚠️ Filters: brand, price, spec (grade/capacity/size), in stock, vehicle; sorts: price, rating, best-selling, newest (Baymard list).
- ⚠️ Applied filters as removable chips plus "Clear all"; multi-select allowed; mobile filters in a bottom sheet (Baymard list).
- ⚠️ Variants folded into one card ("from ₹X · N sizes"); unit price when pack sizes differ (Baymard list).
- ⚠️ Search handles part numbers, Hindi/Hinglish, abbreviations (5w40) and misspellings; autocomplete 4–8 items on mobile (Baymard search, autocomplete).
- ⚠️ No dead-end "no results": spelling help, nearby categories, WhatsApp/request-a-part (Baymard mobile).
- ⚠️ Search also answers delivery/returns/COD questions (Baymard: 66% of sites fail).
- ⚠️ Guest checkout first, account after the order; phone OTP inline, not a separate page (Baymard: 18% abandon on forced account).
- ⚠️ Fewest fields (ideal 12–14); pincode first; hide address line 2; say why the phone is needed (Baymard checkout).
- ⚠️ Mark optional AND required fields; inline validation on blur with a plain fix; keep typed input (Baymard, NN/g errors).
- ⚠️ Pay methods (UPI first, cards, COD with cap/fee) visible before the pay step; failed payment keeps the cart and offers retry (Baymard, Razorpay India notes).
- ⚠️ Completed checkout steps collapse to summaries; total visible at every step; button says the action and amount (Baymard checkout).
- ⚠️ No pre-ticked boxes, fake urgency/scarcity or drip pricing (E-Commerce Rules 4(9), CCPA dark patterns 2023).
- ⚠️ No auto-rotating carousel; vital items never only in slides (Baymard).
- ⚠️ Add to cart has a persistent confirmation with Continue/View cart; stock shown before adding (NN/g product pages).
- ⚠️ 3–5 images per product, one in context, zoom; the placeholder is not a product image (Baymard).
- ⚠️ Collapsed vertical sections on the PDP, never horizontal tabs (Baymard: 29% still use tabs).
- ⚠️ Reviews: count + average, verified tag, sort, owner replies; empty state shows another trust line, not "0" (NN/g, Baymard).
- ⚠️ Guests can save/compare without an account (Baymard: 89% of sites don't allow it).
- ⚠️ Cart recommendations are compatibility-based (oil→filter), few and relevant (Baymard, NN/g).
- ⚠️ Company identity, GSTIN, WhatsApp and phone reachable on every page; stand-alone Returns and Shipping links in the footer (Baymard footer research).
- ⚠️ Order tracking: plain statuses, timeline, a human contact; delivery code shown only to the customer (Baymard accounts).
- ⚠️ Faulty-part claim startable from the order page with a reason code and photo (Baymard returns tips).
- ⚠️ WhatsApp opt-in: per category, unticked, in the user's language, one-tap stop; outside the 24 h window templates only (WhatsApp Business policy).
- ⚠️ Ask for notification permission after value is shown (first order/tracking), soft-ask first, never on first load, back off after a decline (OneSignal docs; vendor claims, treat as directional).
- ⚠️ Marketing messages capped (admin setting, about 1 a week), transactional always allowed (hard rule 8; practitioner guidance).
- ⚠️ Hindi switch visible in the header, choice remembered, content translated not just chrome (Flipkart Hindi, Meesho).
- ⚠️ Low-data design: compressed transfer + image bytes measured on throttled 4G/low-end Android; LCP/CLS gates hold (web.dev CWV case studies, Google Building for Billions).
- ⚠️ Tap targets ≥ 44 px, no hover-only, keyboard for autocomplete; errors by text not colour alone (WCAG 2.2, NN/g, Baymard).
- ⚠️ Floating chat/SOS never covers Add to cart or the autocomplete list on mobile (Baymard autocomplete, chat guidance).
- ⚠️ Workshop booking: location first, honest cost ("after inspection" plus a typical range), what is included, "you approve every line" (Baymard total-cost finding).
- ⚠️ A phone-number-only path for booking and roadside help (guest-checkout logic; deferred item in memory).

### E-commerce visual UI rules (research 2026-12-21)

Full rulebook, live-site gap list and top 5 changes: `docs/research/ecommerce-ui-design-rules.md`.

- ⚠️ One biggest element per screen, ≤ 3 text sizes per group, space between groups larger than inside (NN/g visual hierarchy).
- ⚠️ Buy box order: title, fit chip, price/MRP/saving, delivery, stock, one accent button; trust facts beside it (Baymard auto-parts 2026).
- ⚠️ One filled accent button per screen/section; everything else outline or text (NN/g, design-system rule 2).
- ⚠️ Sticky mobile buy bar ≤ 64 px, never stacked with the dock and the assistant/SOS (Baymard mobile, Material).
- ⚠️ First mobile screen: fixed layers (header + dock + privacy card + floats) ≤ 50 % of the viewport (own screenshot 2026-12-21).
- ⚠️ Hindi: body ≥ 16 px on phones, leading 1.5–1.7, headings ≥ 1.3, no uppercase or negative tracking; no 12 px price/fit/button text (Noto Devanagari guidance, `lang(hi)` CSS).
- ⚠️ Latin digits and ₹ in prices, tabular figures in price columns and tables.
- ⚠️ Text ≥ 4.5:1, graphics and component borders ≥ 3:1, both themes; every new tone/badge pair joins `tokens.test.ts` (WCAG 1.4.3, 1.4.11).
- ⚠️ Colour never the only signal (selected, fit, stock, error): add a word, weight or border change; no ticks (WCAG 1.4.1, founder).
- ⚠️ Dark mode follows the OS, bg never pure black, photos keep a neutral plate (NN/g dark mode).
- ⚠️ One icon family per role: lucide line = utility, `KindTile` 3D = categories/kinds, `IconTile` duotone = content cards; never mix in one row/band (Q-ICON-1, founder 2026-12).
- ⚠️ Icon sizes only 16/17/18/20/24, hit area ≥ 44 px (WCAG 2.5.8 min 24 px).
- ⚠️ Icon + word for primary nav and non-universal symbols; icon-only just search, cart, close, menu, back (NN/g).
- ⚠️ Part photos on one neutral plate, `object-contain`, fixed ratio, padding, consistent angle (Baymard auto-parts comparison cues).
- ⚠️ LCP image: in initial HTML, not lazy, `fetchpriority="high"` on one image only, AVIF/WebP, width/height (web.dev optimize-lcp).
- ⚠️ Card = one hit area + one inner action; fixed slots keep rows aligned; no status text inside cards (Baymard tap areas, design-system).
- ⚠️ Product names clamp to 2–3 lines, never one-line ellipsis (long part names hide fitment).
- ⚠️ Price: selling price largest, MRP muted strikethrough only where it is the printed MRP, saving in words; 30-day price history backs it (E-Commerce Amendment Rules 2027).
- ⚠️ Badges ≤ 4 kinds, one pill shape, ≤ 2 per card, none over the photo's key area.
- ⚠️ Delivery chip in the same row on every card/PDP; plain text + icon (Indian quick-commerce pattern, observed).
- ⚠️ Buttons 44–48 px (sticky 56), sentence-case verb labels; loading replaces the label at the same width.
- ⚠️ A calm sheen only on the main booking CTA, one per page, transform/opacity, off under reduced motion (founder preference).
- ⚠️ Forms: visible labels above fields, 16 px input text, border ≥ 3:1, error text with the fix, ≤ 6 fields per step (WCAG 1.4.11, NN/g, Baymard).
- ⚠️ Motion 100–150 ms micro, 200–250 standard, ≤ 400 large; transform/opacity only; all off under `prefers-reduced-motion` (Material motion, WCAG 2.3.3).
- ⚠️ Skeletons match the final card size; empty state = one tile, one sentence, one action; search no-results offers help (Baymard: 88 % give none).
- ⚠️ Trust strip: 3 short facts with icons beside the buy box; payment marks at checkout only; real workshop photos and review counts over badges.
- ⚠️ Bottom dock: ≤ 5 items, icon + word (Hindi ≥ 13 px), active = tint pill + weight, safe-area padding, scroll-padding for content below.
- ⚠️ Admin density: 13–14 px, 40 px rows, sticky headers, status pills with words, tabular numbers; admin never reuses customer card shadows.
- ⚠️ Every new visual rule that can be tested gets a guard test (icon scale, Hindi min size, token pairs), not just a doc line.

## Performance & scalability (spec 16, rule 6, 7)

- ❌ Assumes a single city, single shop per order, or single server (in-memory state that must be shared).
- ⚠️ Heavy client library not dynamically imported (maps, charts, scanner); client component where a Server Component works.
- ⚠️ N+1 queries; uncached hot reads; no cache tag invalidation.
- ⚠️ JS budget (L79, L90): anything a client component imports ships on every route that renders it (demo data, translation tables, Zod). Keep server-only data in its own module, import the narrowest module from client paths, keep small islands static (no `next/dynamic` for < 1 KB), and compare the JS budget on the real build (`apps/web/playwright.js-budget.config.ts`, spec 16) against the last CI run's lines (job `web-real-mode`) before committing UI work.
  - Turbopack tree-shakes per **file**, not per export: one constant imported from a big module (the
    `@mechdost/shared/state` barrel, `@mechdost/shared/savings`) ships the whole file. Put small client-needed values
    in their own module (`state/reasons.ts`, `savings-band`) and measure locally (the same
    config) before pushing a budget fix (promoted 2026-11-27 from T-SAV2 + T-BUDGET2; guards
    `apps/web/test/shared-state-barrel.test.ts`, `apps/web/test/savings-view.test.ts`).

## Dependencies & security (research/security-vulnerabilities.md)

- ❌ Version below the security minimums (Next ≥16.4.1, React 19.2.x+, Node ≥22.23.4, Hono ≥4.13.11, Drizzle ≥0.45.4, sharp ≥0.35.4, MapLibre ≥6.4.1, Playwright ≥1.55.1).
- ❌ Package with install scripts not on the `allowBuilds` list; unpinned GitHub Action.
- ⚠️ New package that is unmaintained, very new (<3 days), low-adoption, or duplicates an existing one.

## Docs & process

- [ ] When a decision supersedes an earlier one, grep `CLAUDE.md`, `docs/README.md`, `docs/design-system.md` and the memory files for the old wording and fix them in the same change (promoted from L12 + L39).
- ❌ An agent skips the skill chain under time pressure ("timebox", "followed in practice", "applied as a
  checklist"). Every brief embeds `references/agent-brief.md` and names the skills to **invoke via the Skill tool**;
  the lead rejects a report that does not list each skill run and each one skipped with its reason (promoted
  2026-11-27 from L199 + L319; enforcement text in `agent-brief.md` § Enforcement).
- ⚠️ A brief, Q text or catalogue entry states how the code works: verify with `git log -S` / the route files before
  building to it (L-FX3, L-UDW3, L-DCSIM1).

- ⚠️ Decision made without a dated entry in `decisions.md` or a ruling in `progress.md`.
- ⚠️ A pending question answered by assumption instead of the documented default.

## Tooling (promoted learnings L10, L11, L18)

- ❌ Shell edits (bash heredocs, Python string replacement) of code that contains backslashes, regexes or quotes — use Write/Edit. Verify with a grep of the exact line afterwards.
- **Hono middleware patterns (L54):** `/x/*` already covers `/x`; never register the same middleware on both. Gate methods with `app.on('POST', '/x/*', …)`. New route files get a test that one request lowers `RateLimit-Remaining` by exactly 1.
- **Commit gates cannot be bypassed by a pipe (T44, L64):** every commit chain starts `set -o pipefail;` then `pnpm check && git add -A && git commit && git push` (`pnpm check` = Prettier + typecheck + lint + tests, one task at a time since 2026-11-11); a gate piped through grep/tail without pipefail reports the filter's success. The pre-commit hook checks formatting; CI checks everything.
- **Invisible characters (L65):** backslash-u escapes written through the Write/Edit tools or a heredoc can land as the real character. Build the backslash with chr(92) in Python, then check: `packages/shared/test/source-hygiene.test.ts` fails on zero-width, BOM, line-separator and NUL characters in tracked source.
- **Demo/API parity (L58):** before calling an API feature done, list the rules the demo store enforces for the same action (standing, blocks, windows, reason codes) and check each one exists in the repository with a test.
- ❌ **drizzle-kit generate in a busy repo** (promoted 2026-11-27 from L-USAGE1, L-DA1, L-B5, L-QA1, L-QA-A4; updated
  2026-12-24): it names the files by journal count, not by the last number. Right after every `generate`: rename the SQL,
  the snapshot and the journal tag to the next free number, delete the snapshot before it (only the newest is kept), and
  check that a second `generate` says "No schema changes". A snapshot that keeps its low number is ignored: the last name wins.
- ❌ **`.openapi()` on a shared Zod schema** (promoted 2026-11-27 from L101, L113, L313 api/zod, L317 api/zod): a
  shared module that builds Zod at load time can run before `@hono/zod-openapi` extends Zod → "`.openapi` is not a
  function" at boot. Pass shared DTOs to routes without `.openapi(...)`; runtime helpers the db package needs live
  in Zod-free modules imported with `import type` for DTOs.
- ⚠️ **Fresh worktree typecheck** (promoted 2026-11-27 from T-B3 + L318 worktree): no `node_modules` and no
  gitignored `apps/web/next-env.d.ts` → `pnpm install --frozen-lockfile --offline` and copy `next-env.d.ts` from the
  main checkout before web `tsc`; the 2 "image import" errors are not code errors (no guard yet: progress "Guards to
  add").
- ❌ **Scripts on Windows** (promoted 2026-11-27 from L311, L-G2c, L-P23d, L-UA3, L-UF3, L-D1, L-COD3, L-QA-A4, L-DA2):
  never `python -I -` with an empty heredoc (hangs 120 s); Python writes CRLF unless `newline=''`/`'\n'` (run
  prettier on every script-edited file); backticks in `node -e` inside double quotes are command-substituted;
  `String.replace` with `$'`/`$&` in the replacement corrupts text. Write scripts to the scratchpad and run one plain
  `python -I script.py args < /dev/null` / `node script.cjs` per call, or use the Edit tool.

## Live QA runs on production (promoted 2026-11-27)

- ❌ **Sign-in blocked for automated browsers** (L-SIM1, L315 QA, overnight handover, T46): real Cloudflare Turnstile
  stops headed Playwright, and the web forms wait for a client widget token, so a server allowlist alone never
  fires. Use the narrow, time-boxed server bypass (`apps/api/src/auth/qa-turnstile-bypass.ts`, test
  `apps/api/test/qa-turnstile-bypass.test.ts`) plus a widget-script stub routed by `context.route` (placeholder
  token; the server decides). Never weaken or swap the real keys to make QA pass; prove sign-in end to end at Gate 0.
- ❌ **Turnstile key operations order** (L320; progress handover 2026-11-27 17:30): when restoring the real keys, the
  web site key goes live first (rebuild + deploy, verify the widget key on /login), only then put the server secret
  back, delete the backup, remove the `QA_TURNSTILE_BYPASS_*` lines and restart the API. A secret that does not match
  the live site key fails every sign-in. A time-boxed switch treats a past expiry as off (L-QA2), never a boot refusal.
- ❌ **Outward-message budgets need a counter the agent can read** (L321; SIM-F1 evidence, delivery run sent ~24–29
  emails vs a cap of 10, harness refused DB reads): before the run, give QA agents a read-only outbox count (admin
  screen or staff API, e.g. `GET /v1/admin/notifications/whatsapp` + an email equivalent) and check it at every gate;
  a cap the agent cannot measure is not a cap (no email counter yet: progress "Guards to add").
- ❌ **WhatsApp to strangers** (L-DCSIM1, L322; delivery gate0 risk 1): enabled WhatsApp templates send to the
  Firebase test range, whose numbers may belong to real people on WhatsApp. Read `notification_templates` (or the
  admin screen) and switch order templates off before any live order step; re-read before each step.
- ⚠️ **Accounts and inboxes** (L323): the inbox for a test account comes from the DB / admin user row (its
  `email`, its tag), never from memory or a previous run's notes; real test contacts stay out of the repo.
- ⚠️ **Staff accounts need a verified email and a fresh token** (L315 QA, L-SIMF1, SIM-LEAD-1; same root as L317
  delivery/web and T-DCSIM-P3): a role grant or an email verification done elsewhere is invisible until the ID token
  is refreshed. Verify staff test accounts and re-sign-in before the run; product fix = force-refresh via
  `currentIdToken(locale, true)` (`apps/web/src/lib/auth/firebase-client.ts`) on "check again" / after an invite.
- ⚠️ **Plan from code, not from the brief** (L-DCSIM1, L-DCSIM2, L316 four-eyes): trace the state gate per payment
  and role, budget a third staff account for four-eyes, a spare customer for negative API checks (rate limits count
  refusals), API fallbacks for UI breaks, and real phone media (synthetic MP4/WebM fail the media checks, L-SIM2,
  L-SIMF1).

## Data for ML (hard rule 16)

- New fields are typed and validated; reasons, statuses and categories are **codes** (enums), free text only as an extra note.
- Every new event has stable ids and foreign keys, UTC timestamps, integer paise and units in the field name, and goes into the typed analytics catalogue (`packages/shared/src/analytics.ts`).
- Analytics stay pseudonymous (no names, phones, addresses); personal data used for offers or training needs per-purpose consent (DPDP).
- New tables and events are documented (`docs/conventions/data-for-ml.md`).

## Promoted 2026-11-15

- ❌ Python-in-heredoc edits that carry escapes or multi-line strings into source files (L104, promoted): use the Edit tool.
- ❌ An email/SMS to an address or number a guest typed (no verification): spam/phishing relay. Only verified account contacts or admin-entered invites.

- **Invisible/special characters in source** (L211): write them as `String.fromCharCode(0x…)`; never a literal and never through perl/sed/Edit escape sequences (they get mangled or decoded); tests assert code points/bytes, not the same constant on both sides.
- **JS budget** (L233): diff the route's initial modules (`NEXT_PUBLIC_DATA_MODE=api NEXT_PUBLIC_AUTH_MODE=firebase next experimental-analyze --output`, main vs HEAD; without the modes it analyses the demo) before guessing; build-time switches use `process.env.NEXT_PUBLIC_*` inline (an imported mode constant is not folded across modules); a Server Component that renders one of two cards imports each card from its own module so the lean path never bundles the heavy card.

## Founder instructions (promoted L351, 2026-11-29)

- Quote the founder's exact words in every brief; turn each item of his request into a checklist line the builder's report must tick.
- "Our design" / a demo / an artifact he saw = reproduce THAT look and structure faithfully. No re-theming, no folding into another page.
- If his words allow two readings, ask him right away before building. Never postpone or drop an item of his list without asking.
