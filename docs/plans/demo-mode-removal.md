# Removing demo mode

Status: stage 1 live since 2026-12-24. Stage 2 (b) to (e) done on branch `chore/demo-removal-2` (2026-12-24): the three checks stand on the build customers get. **Stage 2 (a), moving the live code out of `src/demo`, is still open** and comes before stage 3. Decision: `docs/decisions.md` 2026-12-23 "Demo mode is removed in stages".

**Demo mode** is a second version of the website that runs on made-up data kept in the browser. Customers never see it: production is built with `NEXT_PUBLIC_DATA_MODE=api` and `NEXT_PUBLIC_AUTH_MODE=firebase`. It costs twice the work on many screens, and most browser tests and the JS gate look at it instead of at what customers get. It goes area by area, never before the tests that stand on it have moved.

## 1. What there is (counted at a0a5b3868)

| What                                                                                      | Count                       |
| ----------------------------------------------------------------------------------------- | --------------------------- |
| Files named demo under `apps/web/src` (52 in `src/demo`, 12 elsewhere)                    | 64 files, 13,571 lines      |
| Code only the demo build uses                                                             | **about 18,300 lines**      |
| – whole files                                                                             | 35 files, 7,194 lines       |
| – parts of files the real site also uses                                                  | 71 files, 10,252 lines      |
| – branches inside shared functions                                                        | about 880 lines             |
| Demo-named code the **real** site still refers to (move it or cut the reference, see § 2) | 42 files, ~4,400 lines      |
| Production files that import demo code                                                    | 146                         |
| – of these, files that only need the live modules moved (§ 2)                             | at least 42                 |
| Screens that exist twice                                                                  | **40**, plus 6 small blocks |
| Browser specs that run on demo data (`playwright.config.ts`)                              | 67 files, 1,448 tests       |
| Rows of the UI state audit on demo data                                                   | 3,248 of 8,263              |
| Unit test files that import demo code                                                     | 47 (13 only the live code)  |

**How it was counted.** A script folded the mode switches (`AUTH_MODE`, `DATA_MODE` and the constants made from them) to their values in each build and followed every import from the pages down, declaration by declaration. A declaration only the demo build reaches is demo code. The script errs towards "still used": a screen chosen by a value it cannot fold (a role, a kind, a stored session) counts as used by both. So 18,300 is the least that goes, not the most. The spec count leaves out 4 files that skip themselves without a real API and 2 screenshot tools; its tests are counted once for the computer and once for the phone. The two scripts were throw-away and are not in the repository.

**The 40 screens:** partner portals 4 (shop portal, shop prices, shop agreement, workshop portal), partner applications 5 (workshop form, status, invite, "your application" on /partners, product list), admin 16 (orders, services, quotes, reviews, applications, partners, invites, price requests, agreement, customers, support, coins, content, layout, settings, notifications), account 6 (profile, addresses, refunds, coins, support, savings), orders and quotes 3 (order page, quote form, quote thread), workshops 5 (finder, workshop page, booking form, request page with estimate and bill, top workshops on the home page), product reviews 1. **The 6 blocks:** shop strip, delivery on the shop card, delivery on the order page, order savings, labour promise, admin queue counts. The Mechanic Network, garage, roadside, cart, checkout and sign-in have **one** screen each with two data sources behind it.

## 2. Live code that sits in the demo folder

These modules are what the real site runs on. They are **moved, never deleted**. Moving them first frees at least 42 importers and makes the later stages plain deletions.

| Module in `src/demo`                         | What it really is                                        | Goes to          |
| -------------------------------------------- | -------------------------------------------------------- | ---------------- |
| `session-state.ts`, `session.ts` (live half) | who is signed in on this device (real sign-in too)       | `lib/auth/`      |
| `passwords.ts`                               | the password rules of the sign-in and account forms      | `lib/auth/`      |
| `cart-store.ts`                              | the browser cart, and the storage helpers of other lists | `lib/cart/`      |
| `categories.ts`, `city.ts`                   | category keys and addresses, the launch city             | `lib/catalogue/` |

**Live pieces inside demo modules** have to be cut out in the same step, and the files that take them pointed at the new place: `useHydrated` and the cart hooks (18 files take them from `store.ts`, which only passes them on from `cart-store.ts`), `categoryFromSlug` and the category types in `catalogue.ts` (`api-source.ts`, `view.ts`), `WHATSAPP_EVENTS`, `preview` and `bodyProblem` in `notification-settings.ts` (the real notifications screen). Real screens such as `notice-centre.tsx`, `alert-ask.tsx` and `quote-request-form-api.tsx` are on the importers list only because of these.

The rest of the "still referred to" lines (`site-content.ts`, `site-settings.ts`, `store.ts` 660, `catalogue.ts` 601, `delivery-store.ts` 364, …) is demo code behind a check made while the page runs. Cutting those references is part of each area's stage. The storage keys keep their names (`mechdost-demo-session` holds the real session): renaming one signs everybody out.

## 3. Area by area

"Whole / parts" = lines of whole demo files / demo lines in shared files. "Importers" = production files that import demo code. The full list of files is `apps/web/test/demo-mode-allowlist.json`. A store is listed under the area it was written for, but **it goes with its last importer**: `service-jobs.ts` is also read by the customer's request page, `delivery-store.ts` by the order page and the admin console, `partner-status.ts` by the workshop finder and the admin console.

| Area                   | Whole / parts | Importers | Screens twice |
| ---------------------- | ------------- | --------- | ------------- |
| 1 Partner portals      | 1,701 / 2,386 | 16        | 4             |
| 2 Partner applications | 0 / 486       | 11        | 5             |
| 3 Mechanic Network     | 2,726 / 55    | 15        | 0             |
| 4 Admin console        | 321 / 4,087   | 22        | 16            |
| 5 Roadside             | 0 / 155       | 2         | 0             |
| 6 Garage               | 436 / 151     | 4         | 0             |
| 7 Workshops            | 316 / 1,277   | 10        | 5             |
| 8 Account              | 195 / 788     | 12        | 6             |
| 9 Orders and quotes    | 1,451 / 442   | 10        | 4             |
| 10 Cart and checkout   | 0 / 250       | 11        | 0             |
| 11 Shop and content    | 48 / 132      | 20        | 0             |
| 12 Sign-in             | 0 / 43        | 13        | 0             |

### 1 Partner portals

- **Demo files:** `portal/workshop-job.tsx` (494), `portal/shop-prices.tsx` (157), `portal/partner-gate.tsx`, `delivery/customer-delivery-demo.tsx`, `delivery/demo-shop-delivery.tsx`, `site/hide-if-suspended.tsx`, `lib/garage/inspection-demo.ts`; `demo/delivery-store.ts` (2,017), `price-requests.ts`, `delivery-clients.ts`, `service-jobs.ts`, `agreements.ts`, `partner-status.ts`.
- **Demo halves in:** `portal/shop-portal.tsx` (407 of 492), `portal/workshop-portal.tsx` (232 of 311), `portal/agreement-cards.tsx` (152 of 184), `workshop-inspection-wired.tsx`.
- **Also import demo code:** `delivery/admin-delivery.tsx`, `agent-application-status.tsx`, `agent-apply-form.tsx`, `agent-invite.tsx`, `portal/portal-guard.tsx`, `portal/shop/shop-frame.tsx`, `portal/workshop-roadside.tsx`, `lib/delivery/use-delivery-client.ts`.
- **Specs on demo data:** `service-estimate` (moved, § 4), `delivery-agents`, `delivery`; parts of `seller-onboarding`, `order-lifecycle-navigation`, `roles`, `partners-admin`, `checkout-business`, `hindi-coverage`, `chrome-fit`, `state-matrix`, `qa-regressions`. Audit rows `PRT-*`, `DLV-*`.
- **Unit tests:** `demo-agreements`, `demo-delivery`, `demo-delivery-payouts`, `demo-price-requests`, `delivery-contract`.
- **Replaced by:** `*-api.tsx` screens (already live); audit rows `API-SHOP-*`, `API-WS-*`. **Missing:** rows for the delivery agent's portal on the real build.

### 2 Partner applications

- **Demo halves in:** `partners/product-picker.tsx` (134 of 173), `application-status.tsx` (104), `partner-status.tsx` (98), `invite-application.tsx` (45); `application-form.tsx` keeps a demo form for the workshop kind; `demo/partner-store.ts`.
- **Also import demo code:** the apply page, `application-fields.tsx`, `mechanic-application-form.tsx`, `seller-application-form.tsx`, `workshop-apply-api.tsx`, `partner-space.tsx`.
- **Specs:** `seller-onboarding`, `workshop-application`, `typed-text`. Audit rows `PTN-*`. **Unit tests:** `demo-applications`.
- **Replaced by:** `workshop-apply-api.spec.ts` (already real), rows `API-MECHANIC-APPLY`, `API-ADM-APPS-*`. **Missing:** the seller application from form to invite on the real build.

### 3 Mechanic Network

- **Demo files:** three pretend servers, `demo/ustaad-social.ts` (1,124), `ustaad.ts` (889), `ustaad-messages.ts` (544), with `ustaad-saved.ts` and `lib/ustaad/sample-pdf.ts`. The screens exist once; `lib/ustaad/{client,social-client,messages-api}.ts` pick the server. The easiest large deletion.
- **Also import demo code (only who is signed in):** `ustaad/{entry-card,card/verification-progress,feed/share-teaser,join/join-flow,shell/ustaad-gate,staff/staff-view-badge}.tsx`, `home/mechanic-counter-island.tsx`, `home/mechanics-member-card.tsx`, `site/mechanic-chip.tsx`, `business/mechanics-cta.tsx`, `lib/mechanic-approval.ts`, `lib/ustaad/staff.ts`.
- **Specs:** `ustaad-ce`, `ustaad-ce-mic`, `ustaad-d`, `ustaad-dm`, `ustaad-voice-first`, `mechanic-mode`, and in CI `ustaad-shell`, `ustaad-photo-swipe`. **Unit tests:** `ustaad-demo-saved-post`, `ustaad-mine`, `ustaad-saved-client`.
- **Replaced by:** about 30 fixture sets `API-USTAAD-*` (reads). **Missing:** answers that remember what was written (send a post, a message, a reaction), as `e2e/real/service-job.ts` does for a job.

### 4 Admin console

- **Demo halves in:** `portal/admin-console.tsx` (1,013 of 1,560), `admin-site.tsx` (524), `admin-applications.tsx` (324), `admin-notifications.tsx` (302), `admin-customers.tsx` (300), `admin-settings.tsx` (299), `admin-support.tsx` (230), `admin-partners.tsx` (228), `admin-coins.tsx` (187), `admin-invites.tsx` (143), `admin-price-requests.tsx` (115), `admin-cod-requests.tsx`, `admin-ia/queues.tsx`; `demo/site-config*.ts`, `notification-settings.ts`, `motion-switches.ts`, `garage-rules.ts`, `segments.ts`, `customer-blocks.ts`, `order-rules.ts`, `refunds.ts`.
- **Also import demo code:** `admin-catalogue-editor.tsx`, `admin-gate.tsx`, `admin-notifications-api.tsx`, `admin-roadside.tsx`, `admin-segments.tsx`, `admin-sell-on-order-prices.tsx`, `site/{setting-value,site-overrides,trust-overrides}.tsx`.
- **Specs:** `admin-site`, `admin-edit`, `admin-notifications`, `admin-catalogue`, `customer-blocks`, `partners-admin`, `section-nav`, `no-reload-navigation`, in CI `admin-hidden`, `demo-flows-admin-quotes`. Audit rows `ADM-*`, `NAV-ADMIN`. **Unit tests:** `customer-blocks`, `garage-photos-switch`, `motion-switches`, `notify-defaults`, `site-config`, `segments`.
- **Replaced by:** rows `API-ADM-*` for every section; `admin-bell`, `admin-stuck`. **Note:** `admin-hidden` tests the server's 404, so it moves with a few lines.

### 5 Roadside · 6 Garage

- **Roadside:** `demo/roadside.ts`, `roadside/roadside-request.tsx`, `roadside-tracker.tsx`. Specs `roadside`, `search-suggest-close`; unit `roadside`. Real rows: `RSA-TRACK`, `API-RSA-CLOSED`.
- **Garage:** `lib/garage/demo.ts` (436), half of `lib/garage/use-garage.ts` (113), `garage-page.tsx`, `add-vehicle.ts`, `lib/vehicle-index-api.ts` with `content/vehicle-index-demo.json`. Specs `garage-add`, `garage-cord`, `small-touches`; unit `garage-vehicles`. Real rows: `API-VEHICLE-PICKER`. **Missing:** the garage page itself on the real build (`ACC-MYGARAGE*`, 96 rows on demo data).

### 7 Workshops (customer)

- **Demo files:** `workshops/booking-form.tsx` (316), `demo/workshops.ts` (307). **Demo halves in:** `workshop-finder.tsx` (382 of 429), `request-view.tsx` (337 of 385), `service-estimate.tsx` (176), `home/top-workshops.tsx` (99), and 164 lines of the workshop page.
- **Specs:** `workshop-services`, `request-cancel`, `map-controls-a11y`, `demo-flows-workshops` (CI); parts of `shell` (CI). **Unit tests:** `content-i18n`, `seo`.
- **Replaced by:** `e2e/real/service-estimate.api.ts` (request page), rows `API-SVC-*`, `API-WS-VERIFIED-SINCE`. **Missing:** booking a workshop from start to finish on the real build.

### 8 Account

- **Demo files:** `account/coins-section.tsx`, `savings-card-demo.ts`, `refunds-section.tsx`, `savings/order-savings-demo.tsx`, `demo/support.ts`, `coins.ts`, `coin-rewards.ts`. **Demo halves in:** `account-area.tsx` (266 of 880), `support-section.tsx` (227 of 302).
- **Specs:** `refunds-page`, `support`, `coins-policy`, `savings`. Audit rows `ACC-*`. **Unit tests:** `coins-moment`.
- **Replaced by:** rows `API-ACC-*`, `API-WISHLIST`. **Missing:** coins earned and spent, and the savings card.

### 9 Orders and quotes

- **Demo files:** `commerce/order-view.tsx` (431), `quotes/quote-thread.tsx` (406), `quote-request-form.tsx` (292), `reviews/local-reviews*.tsx` (231), `order-demo-advance.tsx`, `gst-invoice-line.tsx`, `demo/store.ts` (764), `quote-store.ts`, `reviews.ts`, `review-store.ts`, `shops.ts`.
- **Specs:** `order-lifecycle-navigation`, `order-cancel`, `order-receipt`, `business-bulk-price`, in CI `demo-flows-quotes`. **Unit tests:** `demo-store`, `demo-mixed-order`, `rank-shops`.
- **Replaced by:** `review-request.api.ts`, rows `API-ORD-*`, `API-QUOTE-THREAD`. **Missing:** the order page in every status, and cancelling.

### 10 Cart and checkout · 11 Shop and content · 12 Sign-in

- **Checkout sign-in step (2026-12-23, spec 03):** only the real build asks to sign in before the form. With the demo gone, `needsSignIn` in `checkout-form.tsx` loses its `FIREBASE_AUTH` test and an entry without an owner in `lib/checkout-draft.ts` can no longer exist.
- **Cart and checkout:** `demo/cart-pricing.ts`, `cod.ts`, `customer-blocks-check.ts`, half of `lib/use-cart-pricing.ts`, `cart-view.tsx`, `checkout-form.tsx`, `checkout-submit.ts`. Specs `cart-*`, `checkout-*`, `cod-eligibility`, `coins-moment`. On the real build the checkout suite places orders (`playwright.checkout.config.ts`, blocking since 2026-12-24: sign-in step, kept form, first order offer, cash after a closed online payment). **Missing:** an order paid online to its end, and the order page after it.
- **Shop and content:** `demo/catalogue.ts` (626), `smart-search.ts`, `product-specs.ts`, `i18n/*`, `lib/catalogue/demo-*.ts`. Specs `compare*`, `personalisation`, `segments`, `raipur-page`, `consent`, `panel-dismiss`, `product-delivery-line`; in CI `demo-flows`, `shell`, `hindi-coverage`. Unit: `catalogue-view`, `compare-*`, `demo-sizes`, `demo-seed-fixture`, `smart-search-demo`. Real already: `product-page`, `price-history`, `wishlist-heart-api`.
- **Sign-in:** the made-up accounts and the demo form inside `auth/login-flow.tsx`. Specs `account-switch`, `email-action`, `shake-menu-motion`, `roles`. Real already: `admin-stuck`, `sign-in-dead-ends`. Every demo spec signs in here, so it goes last.
- **Other pieces that end with the last stage:** `lib/data-mode.ts`, `lib/auth/mode.ts`, the `demo` texts in `en.json`/`hi.json` (about 20), `API_UI_PREVIEW`, `MECHANIC_*_DEMO`, `e2e/fixtures/{demo,delivery,full}-world.ts`, `docs/runbooks/demo.md`, the demo halves of `e2e-full.yml`, `ui-state-audit.yml`, `visual-review.yml`, and the `demo` defaults in `next.config.ts` and `apps/web/Dockerfile`.
- **Not demo mode:** `pnpm db:seed:demo` fills a real database with sample rows and stays. Its file `packages/db/seed/raipur-demo.json` is built from `demo/catalogue.ts` today; when that goes the JSON becomes the source and `demo-seed-fixture.test.ts` goes with it.

## 4. Test pattern (proved on the workshop portal)

Chosen area: the workshop portal. It has one spec of its own (`service-estimate.spec.ts`), and the audit already answers most of its calls.

- **Where:** `apps/web/e2e/real/*.api.ts`, one config for all of them (`playwright.real.config.ts`, computer 1440 and phone 390). It serves the build customers get (`.next-api`). CI runs it on every push and it blocks (job `e2e-real`); so does the release pass. A later stage adds a file there and nothing else.
- **`open({ role, path, row, own })`** (`e2e/real/open.ts`) signs the role in and opens the page with the UI audit's own session and pretend API. `row` names the audit row whose quiet answers the page needs; `state` names a state of that row, `own` are the test's answers and are asked first; it returns the page's HTTP status. **The test fails by itself** when an answer breaks the shared Zod schema, when the page calls something nobody answers, or when the page crashes.
- **A record that changes** gets one small file, like `e2e/real/service-job.ts`: `after('estimates', …)` says what the API answers once the screen sent that step, `refuse(…)` makes it say no, `becomes(…)` is the other side acting, `sent` is what the screen sent.
- **Three rules.** (1) Compare the whole body the screen sent, version included: that is the contract. (2) Never copy a server rule into the pretend API, or it becomes the next demo mode; the test writes the next state by hand. (3) One role per test. What crosses roles is tested where it is decided, in `packages/db/test` and `apps/api/test`.

| `service-estimate.spec.ts` (demo)                 | Now                                                                                 |
| ------------------------------------------------- | ----------------------------------------------------------------------------------- |
| approve line by line, bill with GST and round-off | `workshop-job` 2 (workshop), `service-estimate` 2 and 5 (customer)                  |
| a revision clears the approvals                   | `workshop-job` 3, `service-estimate` 3 (now also: an old version is refused)        |
| declining everything                              | `workshop-job` 4, `service-estimate` 4                                              |
| odometer and line checks                          | `workshop-job` 5 (now also: the reading is below the last one)                      |
| Hindi                                             | `workshop-job` 6, `service-estimate` 6                                              |
| accept the proposal (a step of every test)        | `service-estimate` 1; proposing is `workshop-job` 1 (now also: an hour is required) |
| demo control "Simulate next update"               | nothing, it goes with demo mode                                                     |
| the link "Rate …" after paying                    | not carried over: write it with the workshops stage                                 |
| one job through both roles without a break        | `apps/api/test/service-requests.test.ts` "runs the whole job card to paid"          |

`service-estimate.spec.ts` stays until the demo screens it walks through are deleted.

**Found while moving it:** the two versions had drifted apart. On the real portal a proposal needs an hour and "paid" needs the way the customer paid; the demo asks for neither. The old spec tested a form no workshop has.

### Stage 2 status at the 2026-12-24 shutdown

Written at 10:18 IST, when the office PC was about to switch off. Branch `chore/demo-removal-2`, main 298a2a4c2 or newer merged in, nothing pushed, not reviewed. Delete this section when the branch ships.

| Part                                       | State                                                                                                           |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| (e) a build names its two switches         | done; unset, empty and misspelled stop, seen through `pnpm`, turbo; `dev`, typecheck and lint work without them |
| (d) JS budget on the real build            | done; seen red with a lower limit, printed only with the dated variable, red again with a past date             |
| (c) `playwright.real.config.ts` blocks     | done in `ci.yml`, job `e2e-real`; `demo-flows` split; **never run on GitHub yet**                               |
| (b) Hindi crawl of the real build          | done; three full runs in a row green, 404 of 404 each, no retry used, **before** the last small changes (below) |
| (a) moving the live code out of `src/demo` | not started, on purpose: a release of its own                                                                   |

**Not verified on the last commits.** After the three green runs these changed: the suite's clock (UTC for the server and the tests, India for the visitor), the crawl waits for the map on four pages (`mapIsThere`), the list of pages without a limit can no longer fail, one dark check in `demo-flows.spec.ts` moved from `/offers` to `/partners`, and the newest main came in. On the merged state only the types and 7 guard test files (52 tests) were run. The full lint (0 warnings), all unit tests (web 4,669, shared 2,136, db 3,298, api 4,075, none red), the checkout suite (41) and the split `demo-flows` (49 passed, 3 skipped, twice) were green before them.

**To finish, in this order:**

1. `cd apps/web`, then `STATE_AUDIT_TURNSTILE_KEY=audit-fake-site-key node scripts/state-audit-api-build.mjs` and **at once** `CI=1 pnpm exec playwright test -c playwright.real.config.ts --reporter=list` (6 min). At once, because GitHub always tests a build that is seconds old; only the 130 tests of the guest pages and the maps have been seen green that way. If another worktree runs a suite, build and run with `STATE_AUDIT_API_ORIGIN=http://127.0.0.1:4177 REAL_PORT=3177`.
2. On the same build: `pnpm exec playwright test -c playwright.checkout.config.ts`, `pnpm exec playwright test -c playwright.js-budget.config.ts`.
3. `pnpm --filter @mechdost/web build:demo`, then `pnpm exec playwright test e2e/demo-flows --workers=2`.
4. `pnpm --filter @mechdost/web lint`, `pnpm format:check`.
5. Independent review, then the push. If the crawl is red on GitHub and green here, give the job `e2e-real` a `continue-on-error: true` on its test step until it is understood: a flaky gate must not hold a release.

**Then `fix/hindi-crawl-findings`** (bc09f70a5, made on 5806bc816, so behind this branch: merge this branch into it; expect conflicts in `hindi-pages.ts`, where the four `knownEnglish` go, and in this page). Customers see it, so it needs its own yes. Before it ships: `client-messages-coverage.test.ts`, the full lint, and a look that every page with the garage pin map or the address form hands out the `map` texts.

### The Hindi crawl of the real build (stage 2, 2026-12-24)

`e2e/real/hindi-coverage.api.ts` opens every line of `e2e/real/hindi-pages.ts` on `/hi`, one test a page, computer and phone. It fails on a word in Latin letters outside `test/hindi-allowlist.ts`, and also when the page does not show its own content (`shows`), answers with another status, or asks the API something nobody answers. A Hindi "could not load" has no English word either: two pages of the first try passed that way. `apps/web/test/hindi-pages.test.ts` fails when a page of the website is neither in the list nor named with its reason.

| Who                       | Lines | On the real build                                                                                                  |
| ------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------ |
| Guest                     | 60    | every page the demo crawl opens, plus `/partners/status`, `/support/guest`, `/roadside`, the attest page and more  |
| Customer                  | 36    | all 14 account sections, cart and checkout with a product, orders in four states, a request, a quote, applications |
| Shop and workshop portals | 11    | every part, with orders, offers, jobs and numbers in it                                                            |
| Mechanic Network          | 42    | feed, questions, jobs, learning, messages, network, leaderboard, own posts                                         |
| Admin                     | 30    | all 30 sections of the real console                                                                                |

That is 94 of the website's 100 page files (the demo crawl: 81, My Vehicles included). The other 6 are the delivery agent's portal and My Vehicles.

**Only in the demo crawl still**, because the pretend API cannot fill them yet: the delivery agent's portal and the agent-delivered orders of a shop and a customer (stage 3), My Vehicles with its add sheet (stage 6), and products of other kinds than oil with their comparisons (stage 9). The demo crawl itself is unchanged; each stage takes its pages out of it.

**What it found on the first day**, all in the code that is live and none seen by the demo crawl:

1. **The booking form on a workshop's page shows the names of texts instead of the texts** (`areaSearch.hint`, `vehiclePicker.make`), in both languages: the real page does not hand the form two groups of texts (`workshop-profile-api.tsx`), the vehicle fields since 2026-12-01 and the PIN field since 2026-12-13; the demo page does. The older guard (`client-messages-coverage.test.ts`) missed it because it counts every list the page can reach, the demo's too.
2. The map of the address form and the map of a mechanic's garage pin speak English on `/hi`: their name, the zoom buttons, and "Use two fingers to move the map" on phones.
3. 19 pages were in no Hindi check that runs on a push, for example `/notifications`, `/support/guest` and the mechanic's own posts. They are clean.

1 and 2 are not changed here, because this change shows customers nothing new; the fixes wait on branch `fix/hindi-crawl-findings`. Until they ship, the four lines carry `knownEnglish`, and the test asks for that note to go as soon as the page is clean.

## 5. The plan, one release per stage

**Before every stage:** the area's specs run in `e2e/real/` and pass; the "Missing" list above is closed or the gap is written down; no spec under `playwright.config.ts` opens the area any more; the area's rows are out of the demo half of the audit model; **the area's pages are out of the demo Hindi crawl** (`e2e/hindi-coverage.spec.ts`, its page lists) **and in the Hindi crawl of the real build** (`e2e/real/hindi-pages.ts`), which checks that the page's own content is on screen.
**After every stage:** web typecheck, lint, the affected unit tests, both halves of `e2e-release.mjs`, the JS budget, a look at the area on the live site signed in. The guard's two lists and its two numbers get smaller in the same change.
**In between:** the demo build exists until stage 10. In a removed area it shows the real screen, which finds no API and says so. No demo check may open it then: a removed area that shows an error in Hindi would pass the demo crawl without testing anything.

| Stage | What goes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Extra conditions                                                                                                                                                                                                                                                                                                                                                                                               |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Nothing. Inventory, real JS table, test pattern, guard (this change)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | –                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2     | Nothing deleted. **Done 2026-12-24:** (b) the Hindi crawl of the real build, (c) `playwright.real.config.ts` (both job `e2e-real`), (d) the JS budget on the real build (job `web-real-mode`), all three blocking in CI; (e) a production build with `NEXT_PUBLIC_DATA_MODE` or `NEXT_PUBLIC_AUTH_MODE` unset or misspelled **fails**, the demo is asked for by name (`pnpm --filter @mechdost/web build:demo`). `demo-flows` is split into one file per later stage. **Open: (a)** move the live code out of `src/demo` (§ 2); a moved file imports no demo code | (d) was to wait for about a week of printed numbers; it blocks at once, because the numbers did not move between runs (spec 16). (a) after the checkout is live: it touches the same files, and each moved import can shift the JS of pages with 1.9 KB of room, so it is a release of its own                                                                                                                 |
| 3     | Partner portals: workshop, then shop, then delivery agents; partner applications                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Delivery agent portal answers written; seller application on the real build. Six demo specs walk one order from checkout through admin and shop (`order-lifecycle-navigation`, `order-cancel`, `delivery`, `checkout-business`, `seller-onboarding`, `qa-regressions`) and stop working here: split them first, one real-build spec per role, and write "place an order on the real build" now, not in stage 9 |
| 4     | Mechanic Network                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Pretend answers that remember writes; the two CI specs moved                                                                                                                                                                                                                                                                                                                                                   |
| 5     | Admin console                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `admin-hidden` (CI) on the real build. `demo-flows-admin-quotes.spec.ts` (CI) moved                                                                                                                                                                                                                                                                                                                            |
| 6     | Roadside and garage                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | The garage page on the real build                                                                                                                                                                                                                                                                                                                                                                              |
| 7     | Workshops (customer) and account                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Booking from start to finish on the real build; `demo-flows-workshops.spec.ts` (CI) moved; two checks of `/account` are left in `demo-flows` and `demo-flows-quotes`, one line each                                                                                                                                                                                                                            |
| 8     | Orders and quotes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | The order page in every status; `demo-flows-quotes.spec.ts` (CI) moved                                                                                                                                                                                                                                                                                                                                         |
| 9     | Shop, cart and checkout                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | The order test of stage 3 covers both ways to pay; what is left of `demo-flows` (shop, search, cart) and `shell` replaced                                                                                                                                                                                                                                                                                      |
| 10    | Sign-in (after the shop, because every demo spec signs in through it) and the switches themselves: every page has one version; the demo build, its CI jobs and `docs/runbooks/demo.md` end                                                                                                                                                                                                                                                                                                                                                                        | The check of stage 2 (e) goes with the switches: there is only one mode left                                                                                                                                                                                                                                                                                                                                   |

## 6. Risks

- **An unset variable published the demo.** Closed by stage 2 (e): the build stops (`src/lib/build-modes.ts`, called by `next.config.ts`), and the Dockerfile has no default. A build that names the demo by mistake still publishes it; only stage 10 ends that.
- **Most pages have no JS limit.** 40 of the 58 prerendered pages of the real build are over 180 KB (35 of the 54 the demo build also has) and no check looks at them (spec 16 "Known gap"). Removing demo code will hardly change that: page by page the two builds weigh nearly the same.
- **What still blocks CI on the demo build:** `shell`, the four `demo-flows` files, the demo Hindi crawl, `ustaad-photo-swipe`, `ustaad-shell`, `admin-hidden`. The JS budget no longer does, and the Hindi gate has its second half on the real build.
- **The pretend API can be wrong.** Answers are checked against the shared schemas, requests are not: the API's own request schemas are not shared with the web. Exact-body checks plus the API tests cover it. Rule 2 above matters most: the one server rule in `service-job.ts`, which list a paid job is in, was guessed wrong at first and only found by reading the API's code.
- **The guard has two blind spots:** a new demo half inside a file that is already on the list, and an import of a demo screen that is not named demo (`workshop-job.tsx`, `order-view.tsx`). Reviews have to catch those.
- **Role switching in one browser** (order → shop → admin → customer) is what the demo does well. The real build tests it one role at a time.
- **The founder's partner demo** (`docs/runbooks/demo.md`) has no replacement yet: Q-DEMO-1.
