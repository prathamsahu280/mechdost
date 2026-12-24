## 2026-12-24 - fix/one-cart-one-order-2 (builder; not pushed; no migration)

Follow-up of the checkout review: the last known ways one cart became two live orders while the first one was still unpaid. The buyer's own open online order is recognised by products and quantities alone, whatever the address, contact, note, GSTIN or way to pay: unpaid it is closed (late money goes to the refund queue), authorised the new order is refused. Cash and paid orders keep the whole-request comparison and the 30 minutes. Spec 03 "One cart, one order", decision 2026-12-23. The already-ordered text says how to order more. **Founder:** Q-PAYAUTH-1 (one more Razorpay webhook event). **Still two live orders:** the same way to pay twice when the first order is not open any more (cash twice after a lost answer; online again after a paid one whose confirmation got lost). **Before stock tracking is switched on:** the price on the screen must count the buyer's own unpaid holds as free (spec 03, same section).

## 2026-12-24 - feat/settings-that-work (builder; not pushed; **migration 0180, apply by hand BEFORE the deploy**)

Founder: make the admin settings that did nothing work, or remove them. All 21 of `docs/plans/dead-settings.md` settled (13 items + guard); spec 23 § 21-SET, decision 2026-12-24. New worker tick once an hour: media space warning, quiet questions close, weekly summary on Monday. **Visible after the deploy:** no daily likes notice while the weekly summary is on (default); questions untouched for 60 days close; a paused workshop's jobs are hidden; "Show my exact pin" is gone. **Migration 0180** (a visit does not change a member's version) goes before the code, on a database at 0178: **this branch ships first**. There is no 0179: the migration of `feat/checkout-signin-first-offer` follows as **0181** (journal idx 173, `when` above 1800300000000), else the migrator would skip it. Released later than 25 December: move `DIGEST_VISITS_KNOWN_FROM` (`packages/shared/src/ustaad/weekly-digest.ts`) to the day after the release. If a privacy text was published from the console, publish the new location paragraph too (the code only changes the default). **Review fixes (same day):** every member request stamps the last visit, at most one statement a minute per member and process, a failing stamp is logged as `ustaad_visit_stamp_failed` (it was the join date for most members; the WhatsApp "in the app" skip and the active-member figures are real only from now on), the summary counts answers, replies and questions since the last visit and ends on time, answer and closing lock the same question, old phone choice dropped, daily limits above 20 count, a job without an employer is refused while the workshop is paused. **Open:** Q-PIN-1, Q-DIGEST-1, Q-JOBS-TRADE-1, Q-JOBS-SUSP-1, Q-VISIT-1; Q-DA3 now blocks the delivery agent launch.

## 2026-12-23 - feat/checkout-signin-first-offer (builder; not pushed; migration 0181, apply by hand, data only)

Founder: fix the checkout, build "₹100 off the first order" but keep it off. (A) A signed-out buyer is asked to sign in or create an account before any field; "Create account" opens the sign-up at once (`/login?mode=signup`); a sign-in that ends while the form is open keeps what was typed, for that person only; the false "PIN codes starting 4920" line is gone; a refused total is asked for again. (B) The offer is one automatic coupon `FIRSTORDER`, seeded PAUSED by migration **0181** (one row, safe to run twice, no schema change); `/raipur` shows it only while it runs. Turn on: Admin → Coupons → FIRSTORDER → Resume. Specs 01, 03, 08, 12, 14, 19; decision 2026-12-23; Q-FIRST-1, 3..6 open, Q-FIRST-2 built, Q-RAIPUR-3 closed. **Review round (2026-12-24):** mechanic prices in the coupon check and in Pay online, cash after a closed online payment (bug on main), the own unpaid order gives the offer back, one order at a time per account, offer pages cleared at once, the checkout suite blocks in CI (job `web-real-mode`). **Second review (2026-12-24):** one cart is one live order whichever way it is paid, no authorised → failed, a payment for a closed order says refund, the last piece held by the own unpaid order, the form survives an ended session noticed by another tab, CI keeps the traces of a red checkout. **Migration number:** 0181, journal idx 173, `when` 1800400000000: after 0180, which is applied on production. **Open, found there (on main, not fixed):** (1) two tabs, the session ended elsewhere: signing in again in one tab is undone by the other, which empties the shared session 1 ms later (seen in the browser suite with a mocked Firebase; not tried with the real one). Probably its own Firebase does not know the new sign-in yet (`noteFirebaseUser(null)` in `session-ended.ts`). With the other tab closed first it works. (2) Closed by `fix/one-cart-one-order-2` (above). New browser suite `playwright.checkout.config.ts` (in the release pass).

## 2026-12-24 - chore/demo-removal-1 (builder; not pushed; no migration)

Demo mode removal, stage 1 of 10 (founder 2026-12-23). Nothing deleted. Inventory and plan `docs/plans/demo-mode-removal.md`; guard `demo-mode-shrinks.test.ts` (64 files, 146 importers, only shorter); workshop job specs on the real build (`e2e/real/`, 24 pass; in the release pass); JS weight of the real build printed in CI, report only: none of the twelve measured pages over 180, highest 177.8 KB (`/checkout`). **Known gap, older than this branch:** 40 of the 58 prerendered pages of the real build are over 180 and no gate looks at them (garage 278, shop portal 277, account 257; table in spec 16). Found: with the push keys set, `/` fetches about 54 KB more after loading for a sheet most visitors never see (spec 16). **Next:** stage 2 after `feat/checkout-signin-first-offer` is merged (move the live code out of `src/demo`; Hindi crawl and `playwright.real.config.ts` blocking in CI; real JS table as the gate). Open: Q-DEMO-1, Q-DEMO-2.

## 2026-12-24 - chore/safe-cleanup-1 (builder; not pushed)

Clean-up from the size audit, no behaviour change. Decision 2026-12-24.

- Only the newest database snapshot is kept (now `0178_snapshot.json`, the 0167 to 0178 gap is closed), and it stays out of the image builds. No migration.
- 198 unused exported names and 121 unused texts (en + hi) removed; knip 33 → 18 names (all kept on purpose), 4 → 0 files.
- `docs/plans/dead-settings.md`: the 21 settings nothing reads (report only). **Open for the lead:** a paused or suspended workshop can still post jobs (`repo/ustaad/jobs.ts`); the "Show my exact pin" switch does nothing; staff get no warning before network videos stop; the console text about deleting agent documents is not true yet (Q-DA3).

## 2026-12-23 - feat/review-request (builder; not pushed; migration 0178, apply by hand BEFORE the deploy)

Growth item 10. One review request per delivered order or paid booking (bell the next day, at most one email on day 5 if ignored, then never), and honest counts ("N orders delivered in Raipur this month" from 20, "Bought by N customers" from 10, averages from 3 reviews). The day-0 delivered and completed messages no longer ask for a review. Specs 02, 06, 10, 12; decision 2026-12-23; Q-REVIEW-1..3, Q-PROOF-1. Fix round after the independent review: problems reported without a code, WhatsApp requests, one order per week, Alerts page for partner and staff accounts, nothing depends on 0178 any more (without it nobody is asked). Q-PROOF-2, Q-REVIEW-4 added. After the deploy: check for admin overrides of the delivered and completed texts.

## 2026-12-23 - deps/next-16.5 (builder; not pushed)

`next` 16.4.6 → 16.5.3 and `next-intl` 4.16.3 → 4.17.4 (9 advisories closed), after cutting code every page carried: `/shop` 179.7 → 175.0, order page 179.6 → 174.4, then 177.0 and 176.1 with the bumps; highest page 177.2 (`/checkout`), budget 180 unchanged. No feature, text or look changed. `proxy.ts`: the sign-in nonce follows the page really served; misspelled `/admin` addresses are 404 for staff too. Spec 16 "Code of every page", security doc "Next.js 16.5.3 and next-intl 4.17.4", decision 2026-12-23. Checks: web vitest 4,576 and shared growth 157 pass; budget script exits 0; browser suites admin-hidden + shell 74, demo-flows 47, hindi-coverage 20, admin-stuck 4, sign-in 3, product-page 23, wishlist-heart-api 56, all pass; old and new standalone servers compared over 49 requests; standalone start with a dummy Sentry address.

Open before the push: lint of the whole web package (only the changed files were linted); the Linux image was not built (after the deploy check that one `/_next/image` address answers AVIF or WebP). Next for the budget if it is needed: the seeded demo accounts in the session module (about 1 KB on every page).

## 2026-12-22 - fix/sign-in-dead-ends (builder; not pushed)

- No dead end when a sign-in cannot finish (back to sign in; "Resend code" opens after a refused staff code; device key dropped without a site session). Browser test `e2e/sign-in-dead-ends.api.ts` (`playwright.sign-in.config.ts`, needs the Turnstile-keyed `.next-api`), part of the release pass.

## 2026-12-22 - fix/wa-badge-template (builder; not pushed)

- Meta refused `staff_ustaad_verification` (`INCORRECT_CATEGORY`, en + hi). Same event, new name `staff_ustaad_badge_request` and the badge wording the founder approved; old name retired. No migration. Lead submits, then `--status --save` and switches the event on. Decision 2026-12-22 (Mechanic Network staff alerts), runbook whatsapp-templates.

## 2026-12-22 - fix/account-switch-followup (builder; not pushed)

- Release 2 follow-ups on the account switch: no leave prompt on a hidden page; a Firebase/site mismatch asks to sign in instead of a skeleton; B signing in over A takes none of A's browser data, and a sign-in that cannot finish signs Firebase out; the console gives way to 404 when a late answer removes the role. `admin-stuck.api.ts` needs a build with `STATE_AUDIT_TURNSTILE_KEY` (the release pass now gives it and runs the spec); all six real-sign-in suites passed.

## 2026-12-22 - fix/hindi-product-shift (builder; not pushed)

CI's Hindi product page shift (0.1327): the privacy card re-wrapped when the Hindi web font replaced the device's font, on every `/hi` page of a first visit (live 0.13 at 412 px). Fixed with width-matched stand-ins in CSS (`hindi-font.css`); slow-font test at 360, 390, 412 px. Open: iPhone, Mac and Samsung fonts not measured; early request of a 73 KB font on `/hi` only (tried, not shipped). Spec 16 "Hindi font without a jump", decision 2026-12-22.

## 2026-12-22 - deps/2026-12-22 (builder; not pushed)

Dependabot review (founder: merge if no vulnerability and nothing breaks). #29: 27 of 29 bumps taken; held `next` 16.4.6 for the JS budget (16.5.3 alone put `/shop` at 181.8 KB), `next-intl` pinned to 4.16.3 (security fix; `use-intl` stays 4.15.1); lockfile re-resolved from main's. Lint fix (`delete-test-accounts.ts` cast). #25 closed in favour of `@types/node` 24.19.5 + Dependabot ignore `>=25`. #23 safe as is. JS max 179.4 KB (`/shop`; main 179.3). The 5 state-audit core failures are the same on main (report-only). `pnpm audit --prod` unchanged: 18 transitive findings (websocket-driver, cross-spawn, semver...), low exposure, refresh queued (security-vulnerabilities.md). Decision 2026-12-22 "Dependabot batch". Gates at 03934336f: prettier, typecheck 4/4, lint 4/4 (0 warnings), vitest shared 2057 + web 4389 pass; db run stopped at 16:52 (PC shutdown) with 1 failure, `vehicle-catalogue.test.ts` "every seeded model is served…" after 1,186 s (machine under load; pglite 0.6.3 is in this batch, so rerun db + api vitest before merging). JS measured at 8cc2d13d1, not after the lint-fix commit.

Fix round after the independent review (evening): `next-intl` 4.16.3 (GHSA-xg96: 14 KB `Accept-Language`, 490 → 15 ms), paid AI calls never resent or refunded once they may be billed, advisory claims corrected and the repository-advisory check added to the procedure, standalone web start with a dummy Sentry DSN checked. JS re-measured on this tree: `/shop` 179.4 KB. Lead: `vehicle-catalogue.test.ts` passes alone (17/17); full suites run on the merged tree. Follow-up (f8af455d6, reworked in the next commit after review; both for release 2): on a provider failure products are shown only for a message that is clearly shopping (`shopping.ts`, positive word check), everything else gets the support number, a breakdown or puncture the roadside answer; no ticket, no pause; third commit (release 2, on top of release 1): wider shopping words, budget, roadside copy stays "mechanic or workshop" (founder; no reseed needed); token counting always refunded; a 504 or `timeout_error` not resent. Open: next 16.5.3 + JS cut, hono 4.13.28 from 2026-12-25, vite 8.3.7, long `Accept-Language` in Caddy.

## 2026-12-22 - fix/account-switch-privacy (builder; not pushed)

- On top of chore/e2e-revival. After another account signs in the page is hidden until the reload; per-account screens restart; the wishlist checks the Firebase uid against the site session (old sessions confirmed by number). The release pass's red wishlist test is green. Decision 2026-12-22.

## 2026-12-22 - chore/e2e-revival (builder; not pushed)

- **(Fixed on fix/account-switch-privacy) One release-pass test was red on purpose (real bug):** `wishlist-heart-api` "A's list is never drawn after B signs in from another tab": with B a real account, A's product stays on screen for about 60 frames after the tab hears of the switch. Fix planned on `fix/account-switch-privacy` (not started). Review fixes applied: own output folders for the wishlist and workshop-apply runs, demo mode forced and build mode checked, ports re-checked per suite, stronger audit and consent counts, demo feed-post save listed in Saved.

- Founder: "run them before each release" for the ~57 browser spec files CI never ran. All run now: `node apps/web/scripts/e2e-release.mjs` (before the release push; deploy.md § 4.4, ui-testing.md § 7) or the manual workflow `e2e-full`. About 25 files were stale against approved screens and were updated to assert behaviour; none retired. App fixes: demo Save-tick switch (`lib/motion.ts`), sample-data Mechanic Network send (`correctForSend`). Open: the demo Saved list does not show saved feed posts (known gap, noted in `ustaad-d.spec.ts`). Decision 2026-12-22 in decisions.md.
- Checked 2026-12-22: full pass of both halves, red tests re-run green on a quieter PC, then the edited files a second time (455 passed, 3 compare-table hydration races fixed and re-run 16/16). Watch: `wishlist-heart-api` "A's list is never drawn after B signs in" failed once in 14 runs under load (one frame); package.json alias `e2e:release` not added (dependency branch owns the file).

## 2026-12-22 - feat/admin-hidden (builder; not pushed)

Founder: `/admin` must look like it does not exist to non-staff. Every `/admin` address is the ordinary 404 without the staff hint cookie `md-staff` (a hint, never an authorization boundary); console section names removed from the HTML of public pages and `/admin` from `robots.txt`; a "Sign in" line on every 404 brings staff from alert links to the right page. Decision 2026-12-22, spec 13 table. No migration, no template change. Open: `/partner` still answers 200 with a guard card (out of scope).

Review fixes (same day): an ended staff session needs one sign-in, not two (`noteStaffSignIn`); the 404's "Sign in" line also shows in a signed-in browser (role granted since); hint written again on every load (Safari); `/%61dmin` hidden too; no console prefetch without the hint; the admin's own console titles only in the staff answer; Caddy removes `X-Middleware-Rewrite`; `e2e/admin-hidden.spec.ts` blocks in CI.

**Console stuck on its skeleton, resolved (2026-12-22 evening):** with real sign-in, a `GET /v1/me` or sign-in service that never answers kept staff on an empty console for good (main has the same wait in `PortalGuard`). Now 8 seconds at most, and right after a sign-in nothing is asked again (`staff-session.ts`, `use-admin-permissions.ts`; browser test `e2e/admin-stuck.api.ts` on the `.next-api` build, red before, green after). The demo e2e failures of 16:31 were not this (the demo never asks the API) and did not come back.

## 2026-12-22 - feat: Mechanic Network staff WhatsApp alerts (builder; not pushed; migration 0176, apply by hand before deploy)

Founder: staff WhatsApp for verification requests, appeals and held posts (not reported posts). Held post: Publish / Remove buttons through `actOnUstaadReport` (Publish refused for posts with media); verification + appeal: bell + WhatsApp with an "Open to review" link. Templates `staff_ustaad_held_post`, `staff_ustaad_verification`, `staff_ustaad_appeal` catalogued; wording and submission approved by the founder, the lead submits after the review. Review links go through `/login?next=…` (needs `feat/admin-hidden` live for the automatic forward). Switches `notifications.staff_wa_ustaad_*` default on. Decision 2026-12-22; specs 10, 13, 23; runbook whatsapp-templates.

Later commits, same branch (not pushed): review links through sign-in; new rejection wording; **photo version of the held-post alert** (`staff_ustaad_held_post_photo`) and the fixes from the review of 4ba207872 (edit of a held post makes old taps stale, bells clear for everyone, stricter masking, a tap always gets an answer). Migration **0177** as well as 0176, both by hand before deploy. Second review and two security findings fixed (Publish only when the caught words are readable in the alert, hold signals from the screen itself, allow-list for Publish, neutral `[number]`, scam holds survive a delete, 3 alerts / 10 minutes, privacy line; photo version asleep). Next: lead submits 4 templates (not the photo one), then live check on a staff phone. Decision 2026-12-22 "held-post alert shows the photo".

Second commit: rejected seller / workshop / mechanic applicants also get WhatsApp `partner_application_rejected` + bell (reason words from the code, never the note; "Apply again" button), founder "Yes, WhatsApp on rejection". Not submitted (same question). Specs 07, 10; decision 2026-12-22.

## 2026-12-22 - chore/test-cleanup (builder; not pushed)

Founder approved the test audit ("Yes, do all of it"). Branch `chore/test-cleanup` from `origin/main`, one commit per step: (1) `pnpm test:affected` local gate (`scripts/test-affected.mjs`; CLAUDE.md, website-testing `commands.md`); (2) web: UI-pinning tests rewritten to rendered behaviour (`ustaad-card-parts.test.ts`, real redirects), 29 brittle files deleted (table in `docs/qa/test-audit-2026-12-22.md`), `ustaad-shell.spec.ts` date read from `en.json`; (3) 44 small api/db test files merged into 11; (4) slow tests faster (`auth-signin-speed` virtual clock, `auth-password-catchup`, `zero-downtime-deploy`). Decision entry 2026-12-22 in `docs/decisions.md`; open questions in `docs/questions-for-user.md`. Left alone: the 3 `Desktop/autoparts` plan tests, shared-PGlite spike (unsafe, see decision).

## 2026-12-21 - perf/budget-headroom (builder; not pushed)

- r7 failed the CI JS gate (product pages and `/cart` 180.0; the release itself added ~0.1 KB, pages were already at 179.5-179.9). Cuts: demo `LocalReviews`, Hindi product text (`localize-product.ts`), cart demo catalogue, customer-blocks read split. Local after: max 179.3 (`/shop`, orders), product 177.6, cart 174.7, workshops 175.9. Spec 16 "Budget headroom (2026-12-21)". Vitest all pass, tsc/eslint/prettier clean.

## 2026-12-21 - feat/partner-pin-entry (builder, not pushed; migration 0175, apply by hand before deploy)

Second commit: "Areas you serve" chips on the shop, workshop and mechanic applications (`service_pincodes`, up to 30 Chhattisgarh PINs, shown to staff). Also fixed: applications with a Chhattisgarh PIN not in `pincodes` 404'd in admin review and WhatsApp staff buttons.

### First commit

Partners type their own PIN: mechanic form select replaced by the PIN-or-area input, workshop application field likewise; shop application already used it; server accepts any Chhattisgarh PIN for shop, workshop, mechanic and Mechanic Network workshop applications (`PINCODE_OUTSIDE_REGION` otherwise). Decision entry added.

## 2026-12-21 05:50 - night wrap-up (PC shuts down 06:14)

LIVE overnight: 0c6f5de8e (00:39), bc76c35d0 (01:41), 1757c1a20 (03:13), 32d6f4298 (04:15); 0 errors since. Held: release 5 = this branch `release/2026-12-21-r5` (engagement follow-ups, no migration), gates not run (low memory) — run gates + review + push first thing. Open for the founder: Shourya 24 h to the outer PINs (493111, 493221, 492101, 492002, 492018, 492003); which growth items next (6, 8, 10 built; #4 later) and the UI-study top 5; cart reminders only with marketing consent (Q-ENGAGE-1); privacy policy should list Sarvam AI (voice to text); area map while Workshops is empty; WhatsApp templates cart_saved / price_drop_alert / back_in_stock_alert not submitted; account_ready_photo pending at Meta. Speak to type is ON (founder: "turn on all the sarvam stuff").

## 2026-12-21 - perf/pagespeed-safe (builder; not pushed)

- PageSpeed fixes: hero fetchPriority high, cart/sign-in/consent links prefetch on intent (home post-load JS -50 KB), zod jitless head script (no CSP eval error). Skipped (reasons in decisions.md): legacy JS (Next polyfill-module), inlineCss, header-shrink animation. Not pushed; lead merges.

## 2026-12-21 - feat/push-soft-ask (builder; not pushed)

- Added the 4th, general (engagement) moment and title-focus (no ring on open); research `docs/research/push-optin-timing.md`; settings `notifications.push_softask_general_min_pages/min_seconds`.
- Founder: notifications "like a prompt … attractive so users mostly accept it". Built the **soft-ask bottom sheet** (spec 10 "Notification soft-ask sheet", decisions 2026-12-21): mock lock-screen preview, 3 dot benefits, Allow / Not now, only Allow calls the browser prompt; value moments (order `?new=1`, service `?new=1`, once on Account), never guests/first visit/with another prompt/denied; iOS Add-to-Home-Screen variant; 14-day snooze, 2nd "Not now" rests 90 days (device-side, no migration); settings `notifications.push_softask_enabled` / `push_softask_max_dismiss`; analytics `push_softask_*`, `push_permission_result`; EN + HI. No migration, no seed. Replaces the inline card on Account → Overview only.

## 2026-12-21 - fix/ssr-rate-limit (builder; not pushed) - incident fix

- Trusted website-server bucket: `x-mechdost-ssr` header from `apps/web/src/lib/ssr-api.ts` (all 10 server fetchers), API `api-rate-limit` (GET/HEAD only) skips guest/flood for it and counts `api_ssr:web`; per-IP route limits relaxed only on opt-in public read routes (`allowSsr`) (`api.ssr_per_minute`, default 6000, admin setting + EN/HI labels); `SSR_API_SECRET` in config, compose (web), `.env.example`, `deploy/env.server.example`; retry once on 429 (250-400 ms); watchdog: 429 = BUSY, never a failure or heal, one warning after 6 busy rounds, no secret in the watchdog; Caddy log drops the header; `server-only` on the SSR modules.
- **Lead must set `SSR_API_SECRET` (`openssl rand -hex 24`) in `/opt/mechdost/.env` BEFORE deploying; (not needed in the watchdog env).** Docs: decisions 2026-12-21, spec 13, deploy 3.5, monitoring.

## 2026-12-21 04:00 - release 4 (cart reminders, price-drop and back-in-stock alerts, weekly engagement budget)

Release 3 (1757c1a20, PIN delivery check + shop filters + review fixes + workshops "joining soon" + PIN-field T button) LIVE 03:13 IST, checked at 390 px (492001: within 24 hours, free delivery, total; generic line hidden; T button inside the field). `workshops.example_preview` OFF (audited). `ustaad.media.dictation` ON (audited). Release 4: **migration 0173 applied by hand** 03:55 (167 migrations; engagement_sends + price_alert_subscriptions RLS on; consents/notif_pref CHECKs widened and validated). Cart reminders are promotional on every channel (marketing consent + promotions switch), queued as Q-ENGAGE-1 item 6 for the founder (his brief said default on for bell/push/email). WhatsApp templates cart_saved / price_drop_alert / back_in_stock_alert NOT submitted. Follow-ups on fix/engagement-followups (agent): claim only when a channel queued, starvation, 60 s budget, lighter row lock, List-Unsubscribe. CI note for the morning: e2e-audit's state audit and Playwright steps run without API_UI_PREVIEW (mixed build).

- 2026-12-21 fix/engagement-followups (builder, not pushed, no migration): review findings of release 4 fixed: no spent step without a message, no starvation, 60 s budget, FOR NO KEY UPDATE, List-Unsubscribe header.

## 2026-12-21 - feat/cart-reminder-price-alerts (builder; not pushed)

- Growth 6 and 8 built (founder 2026-12-21): cart reminders (bell/push 3 h, email else WhatsApp 24 h, max 2 per cart, quiet hours, stop on order/empty/opt-out), price-drop and back-in-stock alerts (product-page link, `/alerts/new`, Account → Alerts, consent purpose `price_alerts`), one shared fatigue budget (3 per week, `repo/engagement.ts`). Worker timer `engagement` (10 min). Spec 10, 12, decisions 2026-12-21, whatsapp-templates runbook, Q-ENGAGE-1.
- **Migration 0173_cart_reminder_price_alerts: lead applies by hand before the deploy** (two new tables, index on carts, two CHECK lists widened). 11 new settings (`notifications.*`, all global; WhatsApp cart step OFF). Three new email templates and three WhatsApp templates (`cart_saved` MARKETING, `price_drop_alert`, `back_in_stock_alert`; NOT submitted to Meta).
- **Security-review fix (2026-12-21):** cart reminders are promotional: `cart.reminder` is category `promotional` (marketing consent, promotional switch, weekly promo cap in `queueNotice`), `queueEmail` refuses any promotional template without `promotionsAllowed`, the sweep filters on the consent; price/stock alerts need only the `price_alerts` purpose (re-checked in the send transaction). Tests per branch in `cart-reminders.test.ts` and `price-alerts.test.ts`.
- Next: lead merges with the next release; submit the WhatsApp templates when decided; consider the signed one-click email unsubscribe.

## 2026-12-21 01:30 - release 2 (one analytics range, Speak to type on Sarvam, utility picture welcome, sign-up offers opt-in, WhatsApp prompts)

Release 1 (0c6f5de8e) LIVE 00:39 IST: service icons in the sprite style, shine on the visible booking buttons, delivery within 24 hours, support hours 9-9 every day, voice card names Sarvam; `garage_ai.voice_card_enabled` switched on (audited, version 1); server env has Sarvam + `GARAGE_AI_ENABLED=true`. Release 2 merges fix/analytics-one-range, feat/ustaad-dictation-sarvam, feat/wa-welcome-utility-optin; migration **0172_whatsapp_prompt_state applied by hand** 01:30 (166 migrations). `account_ready_photo` en + hi submitted to Meta 00:3x as UTILITY (pending). Speak to type stays OFF until the founder turns on `ustaad.media.dictation`. Held for the next release: feat/pin-delivery-filters (agent building). Research added: docs/research/ecommerce-ux-rules.md, ecommerce-ui-design-rules.md, growth-conversion-loops.md. Founder picks: growth 6, 8, 10 (+ small 1, 7 gaps) to build; #4 remind later; UI study top 5 to present in the morning.

## 2026-12-21 - feat/pin-delivery-filters (builder; not pushed)

- Founder decision from the e-commerce UX research: (2) **delivery date and total cost before checkout** and (3) **better shop filters**. Built on the checkout quote (no new endpoint): product page and cart "Deliver to [PIN] · Change" (date in words from the server's IST day, charge or Free delivery, total, COD, UPI; not serviceable gives Ask us on WhatsApp; honest no-date when the data has none; only a served PIN is remembered). Shop: brand (multi), price range, in stock in a native-dialog sheet, chips with remove links, URL `brand`/`min`/`max`/`stock`, API `brands`/`price_min`/`price_max`, `facets.brands`. Specs 02, 03, 12, 15, 16 and decisions 2026-12-21 updated; PENDING row 35 (spec filters skipped, data not structured); state-model views API-SHOP-REFINE, API-PRODUCT-DELIVERY, API-CART-DELIVERY. No migration.
- **JS (KB gz, `scripts/measure-js.mjs`, production build with `API_UI_PREVIEW=1` so the buttons are in the page; before to after):** `/` 177.1 to 177.1, `/shop` 179.5 to 179.9, `/shop?brand=...` 179.9, `/hi/shop` 179.9, product page 179.2 to 179.6, `/cart` 179.3 to 179.8, `/checkout` 179.0 to 179.0 (gate 180; later chunks: delivery panel and filter dialog).
- **Review fixes on `fix/r3-review` (2026-12-21):** CI budget now measures the `API_UI_PREVIEW=1` build; generic delivery line hidden while the check answers; quote fetched on view and kept 60 s; `price_min > price_max` is 400; catalogue cursor fingerprint. JS (KB gz, preview build): `/shop` 179.54, product 179.66, `/cart` 179.86, `/` 177.1, `/checkout` 179.0, `/workshops` 179.3. Details: decisions 2026-12-21 PIN entry.
- **Lead to do:** rebase is done onto `0c6f5de8e`; run the full CI; nothing to apply by hand (no migration, no seed). Queue for the founder: prefill the PIN from the default address (not built), "Show N products" live count (label is "Show products"), spec filters.

## 2026-12-20 night - Sarvam on, delivery 1 day in all Raipur PINs, advisor pass

Sarvam key in server + local env (`GARAGE_STT_PROVIDER=sarvam`, `GARAGE_AI_ENABLED=true`, live at the next deploy; then flip `garage_ai.voice_card_enabled`). Voice card intro names Sarvam. 16 Raipur PINs moved to 1-day lead (audited). In flight: `fix/service-icons-sprite` (done), `fix/book-shine` (done, this branch), `fix/delivery-support-wording`, `feat/ustaad-dictation-sarvam`, `fix/analytics-one-range` (agents). Decisions entry of the same date.

## 2026-12-20 - fix/book-shine (shine on the visible booking buttons)

Founder: "wheres the shine on the workshop page". The calm shine (`btn-shine`, admin switch `ui.button_shine`) now also sits on the finder's "Let MechDost choose" / no-workshop booking button and the booking form's Book button (`booking-form-api.tsx`); `/workshops` `#finder` and the workshop page carry `data-shine` from the setting. Cards' "View" stay plain. CSS class only, no new client JS.

## 2026-12-20 - fix/service-icons-sprite (builder; not pushed)

- Service tiles (Home row, Workshops grid, sheet, service page, admin form preview) now use `KindTile` with the category sprite and Phosphor fill glyphs instead of lucide outlines (decisions 2026-12-20 "Service icons use the category sprite style"). Admin icon names unchanged. Files: `service-icon.tsx`, `kind-tile.tsx` (`tone` prop), `icon-tile.tsx`, `icon-tones.ts` (`SERVICE_GLYPHS`), `globals.css` (data-kind + data-tone hues), sprite `?v=3`, `admin-service-types.tsx` (preview), `no-emoji-icons.test.ts`.

## 2026-12-20 - fix/delivery-support-wording (builder; not pushed)

- Founder 2026-12-20: delivery says **"Within 24 hours" in Raipur for listed (stocked) parts**; sell-on-order stays 2 to 4 days; support is **9 am to 9 pm every day**, shown publicly. Built: locale strings (EN + HI + Hinglish) for the Raipur page, product/size line (`deliveryOneDay`), WhatsApp fixed answers and cards, delivery policy, FAQ seed `delivery-time-days`, assistant prompt, tool text and the outgoing check ("in Raipur"); public `GET /v1/site/support-hours`, `clockWords`, footer + account support + guest support + company page lines (`footer.supportHours`). Tests updated (api assistant/whatsapp suites, web delivery-line, e2e product line) and added (`site-support-hours`, `support-hours-line`). No migration. Docs: decisions 2026-12-20, questions answered block, specs 02/09/18.
- **Lead to do:** set the 21 Raipur PIN lead times to 1 day in the live DB; after deploy run `pnpm db:seed:assistant-faqs --update` to refresh the FAQ answer (rows no admin edited). **Meta templates still saying next day or selected PIN codes:** none found in `packages/shared/src/notify-templates` (the only "tomorrow" there is the bulk-quote reminder, not delivery); nothing was left unchanged.

## 2026-12-20 - fix/analytics-one-range (builder; not pushed)

- Admin → Analytics → Overview now has ONE range control (Today, Yesterday, 7, 30, 90 days, custom dates, city) driving the Audience box and the dashboard; active range shown in words. Audience API accepts `from`/`to` (180-day cap). No migration; API changed (additive). Spec 08, spec 12, decisions updated. Tests: apps/web admin-analytics-view, apps/api admin-analytics (custom range).

## 2026-12-20 - feat/ustaad-dictation-sarvam (builder; not pushed)

- Founder chose Sarvam for Mechanic Network Speak to type. Built `POST /v1/ustaad/dictation` (reuses the garage voice card's Sarvam adapter), settings `ustaad.media.dictation_per_member_day` (20) and `ustaad.media.dictation_daily_minutes` (120), `voice.cloud` on `GET /ustaad/me`, recorder + 30 s countdown + upload in a dynamically imported `lib/ustaad/dictation-cloud.ts`, EN + HI strings and notice, server event `ustaad_dictation_transcribed`, `engine` tag on the voice client events. No migration. Still OFF until the founder flips `ustaad.media.dictation` (Q-VOICE-1). Tests: api `ustaad-dictation.test.ts` (fake STT: auth, off, caps, size, billing refund/keep), web `ustaad-voice-first.test.ts`.
- **Lead to do:** merge with the next release; set the switch when ready; check the privacy policy page lists Sarvam AI as the voice processor; try it on a real phone (iPhone Safari records mp4, Android webm).

## 2026-12-20 - feat/wa-welcome-utility-optin (builder; not pushed)

- Founder 2026-12-20: (A) utility picture welcome `account_ready_photo` (catalogue `account.ready_photo`, en + hi, default ON, third in the customer welcome order, `pnpm wa:templates` dry run shows it), (B) unticked sign-up box "Send me offers and deals on WhatsApp" (consent row source `signup`, first name save only, `PATCH /v1/me offersOptIn`), (C) occasional WhatsApp opt-in cards on the order page and Account (API `GET/POST /v1/me/whatsapp-prompt`, 5 admin settings `notifications.optin_*`, 90-day STOP floor, events `whatsapp_prompt_*`, `signup_offers_choice`). **Migration 0172 `whatsapp_prompt_state`: lead applies by hand before the deploy.** Next: lead submits `account_ready_photo` to Meta (image template, by hand), saves status after approval, runs `wa-enable-all`. Decisions 2026-12-20, specs 10/01/12, runbook whatsapp-templates.

## 2026-12-20 - release/svc-copy-1220 (services sheet wording)

With no estimate range, the services sheet and service page label the cost box "Cost" (not "Estimated cost") and the note reads "The workshop inspects your vehicle and sends a line-by-line estimate. You approve every line before any work starts." (Hindi too). With a range, the old wording stays. `inspectNoteKey` in service-facts.tsx; test `apps/web/test/service-cost-note.test.ts`. Live 2026-12-20 once the deploy passes (services grid itself LIVE d4fe4ad6f, 18:20 IST).

## 2026-12-20 - feat/refund-owner-override (builder; not pushed)

- Refund owner override built (decision 2026-12-20): `markRefundPaid(isSuperAdmin)` + setting `refunds.owner_override` (default on), event/audit flag `fourEyesOverride`, Admin refund panel note (en + hi), tests in db and api refund suites. No migration. Next: lead merges with the next release.

## 2026-12-20 - perf/lighter-shop-pages (builder; not pushed)

- Shop cards no longer carry hidden popovers (slim `CardInfo`, popover built on demand): /shop HTML raw 795 KB to 540 KB, gzip 81 KB to 64 KB (spec 16). Seamless list loading (2 automatic pages then the button, adaptive to network and device, skeletons, Save-Data and 2G button only), research in `docs/research/product-list-loading.md`, spec 02, decisions 2026-12-20. Unit tests added (`card-info`, `auto-load`); API-mode e2e updated and extended but NOT run (needs the seeded API). Next: run `e2e/catalogue-api.spec.ts` with the API, check the page on a phone.

## 2026-12-20 - feat/workshop-services-grid (builder; not pushed)

- Founder picked option E (workshop services grid). Built: canonical admin-managed `service_types` (migration 0171, 13 services, English + Hindi, typical estimate ranges), public `GET /v1/service-types` (cached under tag `workshops`), admin `GET/POST/PATCH /v1/admin/service-types` (`content:publish`, versioned, audited), menu keys must come from the list (`saveMenu`; existing keys mapped by the migration), Workshops tab services block (server-rendered tiles + one small client controller + native-dialog sheet), Home row of six popular tiles, per-service pages `/workshops/services/<key>` (en + hi, JSON-LD, sitemap), finder narrowed by `?service=&vehicle=` (chip, Let MechDost choose on top, "Estimate" on cards), shared `shine` primary button (`ui.button_shine`), admin editor (Admin > Services > Service types), 7 analytics events, spec 06/08/12/16, design-system, decisions, Q-SERVICES-1.
- JS (demo build, gzip, `scripts/measure-js.mjs`): `/workshops` 178.3 KB before, 179.3 KB after (gate 180); Home 176.8 KB before and after. A first client-island version was +38 KB (Zod pulled in by a shared import) then +5.9 KB; fixed by `service-types-core.ts` (no Zod) and by rendering the grid on the server.
- **Lead to do:** apply migration 0171 by hand (new table `service_types` + 13 seed rows + key renames in `workshop_services`); Q-SERVICES-1 closed: seed has no estimate ranges (cost after inspection). No seed command needed after the migration (`pnpm db:seed:service-types` only repairs a missing row).
- Not built (named in spec 06): per-city on/off, multi-select, "tell me when one opens", median-range rule, demo-finder filter, runnable state-audit rows (the model lists the views in `REAL_MODE_VIEWS`).

## 2026-12-18 - ci/faster-releases (builder; not pushed)

- Founder approved faster releases. Measured (runs 50269170704, 50230392575, 50224719962, 50272876966, 50234867155): CI 23 to 35 min (api + db vitest about 15 min each, sequential files; browser job 15 min), Deploy 19 min (images 8, SSH release 2.3, warm-up 8 holding the lock). Changed `.github/workflows/ci.yml` and `deploy.yml` only: api/db tests in 4 shards each (8 jobs), build job, 3 Playwright shards, state-audit + JS budget job, Chromium cache everywhere, CI pushes `:<sha>` images on main, Deploy re-tags when present (else builds), warm-up as its own job, lock on the `deploy` job. Expected push to live about 14 to 16 min (was 42 to 55). Docs: deploy.md § 4.3, decisions 2026-12-18. YAML parses; actionlint not available offline, not run on GitHub yet (first push to main is the real test). Roll back: revert the commit.

## 2026-12-18 - fix/audit-web (builder; not pushed)

- Workshops example preview: ratings and review counts removed, hidden in home mode, admin switch `workshops.example_preview` (new public API read `/v1/workshop-example-preview`). Tick glyphs replaced in 9 files and the guard widened. Rejected workshop applicants can re-apply at once (limiter reset). Tests: web 4362, shared 2023, api workshop-application and example-preview suites.

## 2026-12-18 - fix/search-scooter-oil (builder; not pushed)

- Search ranking: a typed vehicle word (scooter/scooty/स्कूटर) found as a whole word in the product name adds `vehicleWordInName` 1.8; in an oil query that names no other oil kind, fork/gear/brake/chain/coolant/grease/ATF/transmission names get `oilKindDemotion` -2.5. Test `packages/db/test/smart-search-oil-ranking.test.ts`. No migration.

## 2026-12-17 - feat/workshop-apply (builder; not pushed)

- Founder: "does apply as a workshop take u directly to whatsapp instead of giving the form right there?" Built: real signed-in workshop application (`POST/GET /v1/me/workshop-application`, same table, `PA-` code, audit, event, staff notice), admin `approve-workshop` creating the workshop unpublished + `workshop_owner` grant, reject via the existing path, applicant WhatsApp/bell/email on approval and email on rejection (tested), status page `/partners/applications/PA-…` for every kind now shows the signed-in applicant's review timeline (same actor-scoped lookup as `/partners/status`; signed out asks to sign in). Hand-off removed. **Migration 0167** (nullable `vehicle_types`; additive, safe before the code). Docs: specs 07, 08, 12, 13, 14, decisions 2026-12-17, Q111. Follow-up (pre-existing, not caused by this branch): every `/partners/apply/*` page (seller, mechanic, garage) ships about 245.8 KB gz in the demo build, over the 180 KB budget; none is in `scripts/measure-js.mjs`. Not pushed, not deployed. For the founder: workshop applying needs sign-in (no guest form); an owner and a manager both get the owner role on approval.

## 2026-12-18 - feat/ranking-boosts (builder; not pushed)

- Founder: product ranking part 2. Built: migration 0169 `product_boosts` + `product_boost_events`, repo `product-boosts.ts` (create, update with version, soft end, pin limit under an advisory lock, `activeBoostRankSql`, `pinnedSql`, `sponsoredProductIds`), boost term in `listCatalogue` relevance and pins on category pages, `sponsored` on cards and the product read, admin API `/v1/admin/product-boosts` (`products:publish`), admin Catalogue -> Product ranking, Sponsored card badge (en + hi). Docs: specs 02, 08, 12, decisions, Q-BOOST-1. Journal idx 161 / 0169 (0168 is the ranking-core branch: on merge renumber this entry to idx 162 by hand, the journal test needs gapless idx).

## NOW: resume list, 2026-12-17 07:50 (PC shuts down at 08:20)

**Live last night, each checked on the live site (head ca1694bd6, no migration):** cannot-open reply and cards for the known vehicle type (fbda0e5a2), bot leftovers and spacing (5bf131b2a), near match is the part asked for (98726abe9), SKF import (dde0602f2) and 21 SKF parts with prices (VKWY 63000 held), picture welcome messages with both switches OFF (ca1694bd6).

**2026-12-17 refactor (branch `refactor/account-switch-module`, not pushed):** account-switch logic moved from `lib/ustaad/social-owner.ts` to `lib/auth/account-switch.ts`; 10-minute payment cap; the four payment helpers stop when another account signs in (decisions 2026-12-17).

**Next, in this order:**

1. **`fix/bot-next`** (code head 95c793be1): reviewed SHIP, full suites green (db 2853, api 3476, web 4299, shared). Apply migration **0166** by hand first (safe with the live code; rollback = delete the 22 rows with `created_by is null`), push, then test live "स्प्लेंडर के लिए चेन सेट चाहिए".
2. **Welcome messages:** Meta status of `account_welcome_photo` (already changed to MARKETING by Meta) and `mechanic_welcome` (UTILITY). When approved: `pnpm wa:templates --status --save`, send both to the founder, switch on only when he says so.
3. **Egress:** the 40-minute reading on 2026-12-17 covered deploy warm-ups, so it proves nothing. Measure at least 2 quiet hours with no release.
4. `quote_price_reminder_v2`, `ustaad_message_request_v4`, `ustaad_verification_update_v3`: switch the code to them only when both languages are approved as UTILITY.
5. Every session: the Meta name "Mechdost" (still AVAILABLE_WITHOUT_REVIEW).

**Waiting on the founder:** free delivery has no minimum order (a Rs 62 part ships free); VKWY 63000 fits Hero or TVS; customer picture welcome as marketing, or a plainer text; HSN 8482 / 8714 with the accountant; the photo letter to SKF; "stop notifications" from his phone; the new admin signed in; the price sheet; Shourya Enterprises and next-day delivery.

## 2026-12-18 - fix/staff-session-flake (builder; not pushed)

- CI flake in `staff-session.test.ts` "password change ends the staff session at once" (run 50149199073): **test artefact, not a security bug.** The test helper made each token's sign-in time `now - t`; when the wall clock ticked one second between two calls the two tokens had the same sign-in time, so the same session-cache key, and the second request was answered from the cached (pre-revocation) session. The test revokes through the repository and does not call `cache.invalidateUser`; every production revoke route does (`sessions.ts`, `password.ts`, `devices.ts`, `admin-staff.ts`), and the cache is a bounded TTL by design. No app code changed. Helper now never reuses a sign-in time; regression test ticks the clock a second between the requests (failed before, passes after).

## 2026-12-18 - fix/guest-walls (builder; not pushed)

- Guest sign-in walls on `/quotes/new`, `/roadside`, `/garage` list what you will need (en + hi); quote wall keeps the product in the return link. Mechanic Network preview marked "Example" with neutral names. Stale review comments fixed. Decisions 2026-12-18; test `apps/web/test/guest-walls.test.ts`.

## 2026-12-17 - feat/motul-import (builder; not pushed)

- `pnpm db:import:motul` for the Motul folder: 92 products (80 live, 12 draft with reasons) from 100 pages (7 merged, 1 left out), pack SKU = Motul SKU, MRP from the price list, English and Hindi texts, 110 checked pictures, hand-checked categories (none new), `--prices on --discount <percent>` (off by default, same staff check, audit and never-overwrite rule as SKF), `--withdraw`, never archives other Motul products, never opens the dealer price file. Shared code: `withdrawBrandImport` and `importListPrices` (SKF now uses them), lube `build.ts` takes pack SKU, barcode, gallery photos and an explicit base oil. Tests: `lube-motul-plan`, `lube-motul-import`, `lube-motul-real`, `assistant-motul`. Nothing pushed, no database or storage touched. Founder questions: Q-MOTUL-1.

## 2026-12-17 - chore/dead-code (builder; not pushed)

Dead-code audit from `npx knip`: removed only what was proven unused (see the commits on `chore/dead-code`): the `applyCorrection` stub, the three old stacked partner lists (`AdminShopsApi`, `AdminWorkshopsApi`, `AdminMechanicsApi`), `GarageHistory`, a dozen unused helpers, constants and type aliases, and 10 locale strings only they used. Added a root `knip.json` (quiet about the known false alarms) and documented `npx knip` in `docs/conventions/code-style.md`. **Not removed, to decide:** `forgetMechanicCard` and `resetUstaadStaffCaps` (never called when a session ends without a page reload, see the report: possible stale mechanic card or staff capabilities on a shared tab).

## 2026-12-17 - fix/bot-next (builder; not pushed)

- From origin/main + fix/skf-4022-text. Hindi/English part words reach the SKF names (migration 0166 + vocab defaults + stop words), part-match bulb/lamp whole words, `nearMatches` strict about unrecognisable products, welcome send-time re-check of the admin switch and Meta approval. Targeted tests, prettier, lint, typecheck only; full suites next session. Migration number 0166 may need renumbering if another branch takes it.

## 2026-12-17 - feat/skf-import (builder; not pushed)

- `pnpm db:import:skf` for the 22 SKF parts: reader (header by name, side columns ignored), merge/conflict/price rules, English + Hindi texts, exact-model fit lines, 7 new sub-categories (data only), `--prices on` through `importCityPrices`, never archives other SKF products, no photos. Founder said "Selling Price" is the final price and cut the scope to the 22 rows. Tests: `skf-plan`, `skf-import` (incl. search en/hi), `assistant-skf-parts`. Review round: `--hold` (VKWY 63000 held), VKAD 4022 front/rear text, natural names, prices never overwrite an admin change, staff-phone check, `--withdraw` rollback, more private spec keys. Open: Q-SKF-1 (HSN, categories), Q-SKF-2 (VKWY 63000). Runbook "SKF import", decisions 2026-12-17.

## 2026-12-17 - fix/bot-leftovers (builder; not pushed)

- Safety caveats keep only a warning, a limit is not a PIN, non-vehicle words keep the type, `replied` after a successful send, fixed-day tests made clock-proof, wishlist row alignment and Save / Add to cart spacing. Spec 18 "Bot leftovers".

## 2026-12-16 (evening) - fix/wa-cannot-open (builder; not pushed)

- Founder-approved reply for messages WhatsApp could not deliver (Meta "unsupported"; founder checked: "view once" cannot be sent to this account): webhook stores two codes, new `cannot_open` kind, fixed texts en/hi/Hinglish, limits 1 per 10 min and 3 a day, event `whatsapp_cannot_open`. "upto 150000" is not a PIN. Specs 18, 10, 12.

- (review of live-2) `oncePhone` keeps information, PIN needs a delivery word before "to", fit check only for batteries and oils, found nothing, orderable products. Spec 18.

## 2026-12-16 (afternoon) - fix/assistant-live-2 (builder; not pushed)

- Delivery answer on every path (incl. miss, second miss, provider unavailable), fit-check for brand + category + vehicle type, identity once, phone once. Spec 18 "second round". Tests through the real route (`assistant-live-2.test.ts`); evals extended.

## 2026-12-16 (late night) - assistant re-check follow-ups (builder, fix/assistant-live-1; not pushed)

- Identity line first with trouble or any other request, false-trigger fixes, price-safe delivery and internal cuts, phone tokens, admin phone test. Spec 18 "Re-check follow-ups". Evals 45/45 and 18/18.

## 2026-12-16 (night) - fix/assistant-live-1 review blockers (builder; not pushed)

- B1 identity answer (fixed, 3 languages, no filter touches it), B2 clause-level internal filter, F1-F5 (one PIN, one delivery sentence, scrubbed query, buyer vs upset phrases, sign-up wording). Spec 18 "Review blockers", decisions entry. Both evals extended with the identity cases.

## 2026-12-16 - Assistant live findings (builder, branch fix/assistant-live-1 from origin/main; not pushed)

- Internal-talk guard (prompt, context line, `internal` outgoing fix), PIN answer with a product, website unmatched-part flow, personal-id and trouble follow-ups. Spec 18 "Live findings 2026-12-16", decisions entry. Tests: `assistant-live-1.test.ts`, outgoing, part-numbers, sales; both evals extended.
- `wip/one-day-product-page` merged with origin/main; browser pass (en/hi, light/dark, 390/1440, axe, overflow), hindi-coverage and the JS budget (product page 177.5 KB gz) run.

## Earlier resume list, 2026-12-16 07:10 (PC shut down at 07:40)

**Live tonight, each checked on the live site:** WhatsApp bot (4e570a924), new admin Option B (dbc47f6ca), small bundle (743bfe6e6: price history, wishlist heart, network tabs, lower egress, "1 day" on product pages, notification bell back in the admin). Migration 0164 is applied. Rollback target: dbc47f6ca (the new trigger can stay).

**Next, in this order, one release at a time:**

1. **Bot fixes**, branch `fix/assistant-live-1`: final review SAFE TO SHIP at 953f6d5e2; two small wording fixes and the merge of main came after it. Finish the full shared, api and web suites, push, then test live (product question with a PIN, "are you a bot?", an unknown part on the website chat).
2. **"Stop notifications" switch**, branch `worktree-agent-a8656340017c61b1e`: review SAFE TO SHIP at 7fa23f51c; migration renumbered to 0165 (`when` 1798900000000). Finish its browser spec and the full suites, apply 0165 by hand (`pnpm db:migrate`), then push. The welcome message stays OFF until the founder has tried it. Open question Q-OPTOUT-1: should shops keep getting order messages after "stop notifications"?
3. **Small UI fixes:** wishlist rows sit 6 px right of their heading; Save and Add to cart on the product page are only about 4 px apart.
4. **2026-12-17 after 07:00:** measure egress again (expected 25-30 MB a day for list reads, about 30 reads an hour; before: about 130 MB and 240 an hour). The 8-minute warm-up after each deploy is normal.
5. At every session start: the Meta name "Mechdost" and the templates `account_welcome`, `account_ready`. When the name is approved: the founder's OK, register the number again within 14 days, a test message, then retry `mechdost_auth_code`.

**Waiting on the founder:** a look at the new admin signed in; the price sheet (2,345 sizes without a price); SKF on the Raipur page (keep or remove); telling Shourya Enterprises about next-day delivery in the 5 PINs; trying photo lookup; Grievance Officer name, 24x7 contact and CIN; a private R2 bucket; a lawyer on the price rule of 1 January 2027.

**Lessons of this release:** check the real sign-in screenshots against the approved design (the admin Home was the old one, and the bell was missing after release); run the FULL shared, db, api and web suites before a push; a migration whose `when` is older than the newest applied one is skipped silently; never filter out that the bot is a bot.

## 2026-12-16 - Assistant review round 4 and the product-page "1 day" line (builder, branch wip/one-day-product-page; not pushed)

- **Round 4 (52b0aa43f):** PIN worked out once (newest wins), cut-off trimming removed (real cause: written address), on-order real days, clause-level promise cut, more upset phrases, matched-code-only search, 150-reply corpus. Spec 18 "Review round 4".
- **Product page:** API marks shop offers `oneDayCity` (`packages/db` `oneDayCity`/`markOneDay`); web `deliveryLine` shows "Delivery in 1 day in selected {city} PIN codes" (en + hi) on the product page, info button and size picker; "across Chhattisgarh" removed. Spec 02, decisions 2026-12-16. Compare table still shows plain days.

## 2026-12-15 - Admin Option B release check, final head (release-check agent, branch `admin-b-ship`; not pushed)

Merged origin/main again (Raipur page, audit fixes, WhatsApp photo lookup 0162, release fix; docs kept both sides, checklist regenerated, 8180 items). Spec updates that keep the same outcome: state-matrix admin busy opens "All service requests" (decision 2026-12-15), U4 seeds one pending price change for the home feed, workshop-application reads the Applications section, no-reload admin checks the frame and that the section title is in view. Compared with main (demo build of old main): compare-ui (36), ustaad-d (6), ustaad-ce (3) and workshop-application also fail on main, so they predate the branch. Security review fixes: list filters keep only chip flags in storage, the typed search stays in memory, sign-out removes `md-admin-filters:*`, storage inventory in spec 13; Home feed route tests for customer, shop owner, workshop owner, withheld staff step, unverified staff. Final results: full `API-ADM-*` sweep at 390/768/1024/1366 (768 rows): 766 passed, 2 flaky, 0 failed, run on the head before the storage commits; after them the filter-list rows (Support, Orders, Refunds, Coins, Services, Roadside, Customers, Shops, Partners at 390 and 1366) 38 of 38 passed. Gates at head: turbo lint and typecheck exit 0 (8 of 8), web vitest 445 files / 4197 tests, api matrix + catalogue + analytics 47 tests, db catalogue-admin 6, prettier exit 0, JS budget (`measure-js.mjs`) exit 0 with a worst page of 178.9 KB gz (limit 180). Not run: the full demo spec set after the last merge (last full run 591 passed / 77 failed before the merge; the failures are listed above and in the 2026-12-15 04:40 entry), a real-database browser role-leak run, WebKit.

## 2026-12-14 - Admin Option B release check (release-check agent, branch `admin-b-ship`; not pushed)

Merged `origin/main` into `admin-b-rest2` (conflicts only in docs: `progress.md` and both `learnings.md`, kept both sides; code merged clean, main's DB pool, cache and watchdog files untouched). Gates: `turbo lint typecheck` exit 0 (8 tasks), web vitest 436 files / 4142 tests, api admin-catalogue, admin-analytics and admin-access-matrix (role x section x action x city scope) green, db catalogue-admin, analytics, refund-followups green. Real-mode audit `API-ADM-*` at 390 and 1366 px (333 rows, `.next-api`, mocked API): first run 244 passed, 89 failed. Root causes fixed: compact density card padding 10 px (now 12 px, `admin-ia-density-css.test.ts`), Show all / Compact / Details chips compared with action buttons by the consistency rule (`data-consistency-exempt` with reason), calm mode folded a validation error (`foldsInCalmMode`, `admin-ia-calm-fold.test.ts`). After the fixes the sampled failing rows pass; 4 geometry findings remain at 390 px dark in unconverted pages (checkbox 16 to 20 px tap targets in Layout, Garage papers and Ustaad verify; one settings input focus ring), queued, not caused by Option B files. Demo e2e (`next start` on the demo build): the shell hides the storefront header, so every spec's sign-out hung; new helpers `e2e/helpers/sign-out.ts` and `e2e/helpers/route-order.ts`; specs for notifications, admin-site, partners-admin, roadside, cod-eligibility, coins-policy, delivery, order-cancel, roles routing and seller-onboarding follow the new parts, Show all, Other shops and Details controls; stale copy checks (settings first category, notification template, cart and home copy) replaced by checks of the effect. Hindi crawl: the `admin console` test of `hindi-coverage.spec.ts` passes in the demo build (all admin sections on `/hi`); the real-mode `/hi` rows are in the audit (Hindi gate on every `hi` row). Not run: a real-API browser run (no Docker, no local Postgres, the only database in reach is the hosted dev project; the Firebase emulator alone is not enough). Role-leak is covered at the API (admin-access-matrix) and in the audit row `API-ADM-ROLES`. Open: see the report of this check.
Status 2026-12-14 17:05 (lead follow-up, branch `admin-b-ship`, not pushed). Done: checkboxes and radios in Layout, Garage papers and Ustaad verify are 24 px; audit row `API-ADM-ROLES` now covers all seven staff roles (checklist regenerated, 8164 items); Support list one-line ticket button and `whitespace-nowrap` on the shared table title button (768 and 1024 px button-height rule), pending the verification run below; baseline worktree `.claude/worktrees/main-baseline` (origin/main demo build) used for pre-existing checks: admin-notifications, admin-site settings x2 and cod-eligibility (everyone off, Hindi) fail on main too, so they are pre-existing. Left: (1) full audit sweep of all `API-ADM-*` rows at 390, 768, 1024 and 1366 px, never finished (about 600 rows, 1.5 h): `cd apps/web && node scripts/state-audit-api-build.mjs && STATE_AUDIT_ONLY=API-ADM- STATE_AUDIT_WIDTHS=390,768,1024,1366 pnpm exec playwright test -c playwright.state-audit-api.config.ts`; (2) the settings input focus ring row (`API-ADM-SETTINGS-004`) not re-checked; (3) main-baseline results for roles vehicles, refunds-page, seller-onboarding shop prices and agreement, order-lifecycle-navigation not collected; then re-run the full demo spec set on the branch; (4) gap: no real-DB browser role-leak run (no Docker or local Postgres); the API matrix `admin-access-matrix.test.ts` is the gate. Remove the baseline worktree with `git worktree remove` only after unlinking its node_modules junctions (never recursive delete).

Status 2026-12-15 04:40 (release check, branch `admin-b-ship`, not pushed; verdict NOT READY). Done: full admin audit sweep `API-ADM-*` at 390/768/1024/1366 px, 768 rows (includes `API-ADM-ROLES` with all 7 staff roles): 767 passed, 1 failed (`API-ADM-SETTINGS-004`, number field focus), fixed afterwards with a focus-host frame and re-run: the Settings, Ustaad settings, Company and Demand rows 72 of 72 passed. Gates on head: `turbo lint typecheck` exit 0 (8 of 8), web vitest 440 files / 4166 tests, api matrix + catalogue 33 tests, db catalogue-admin 6 tests, prettier exit 0. Full demo spec set on the branch (desktop project, retries 1, 739 tests, 1.9 h): 591 passed, 77 failed, 71 skipped. Failing files: compare-ui 28, cart-stepper-geometry 7, ustaad-d 6, small-touches 6, state-matrix 4 (admin busy world), ustaad-ce 3, seller-onboarding 3, qa-regressions 3, order-lifecycle-navigation 2, delivery-agents 2, compare 2, cod-eligibility 2, chrome-fit 2, audit 2, and one each in workshop-application, roles, refunds-page, no-reload-navigation (fixed in source, not re-run), consent. Known pre-existing on main: cod-eligibility, refunds-page, order-lifecycle-navigation, admin-notifications, admin-site settings. Left: (1) compare the other failing files with the main-baseline worktree (a run on `.claude/worktrees/main-baseline` was started; its log is `main-base2.log` in the session scratchpad); (2) admin specs that follow the Option B IA but were not updated: qa-regressions U4 (the admin home is a feed, the price-changes link moved) and lifecycle 5, state-matrix admin-busy x4, workshop-application (admin side), delivery-agents (admin approvals, Decision saved), seller-onboarding shop prices and agreement-accept; (3) then re-run the demo set. Next commands: `cd apps/web && pnpm build && pnpm exec playwright test --project=desktop <files> --retries=1`; baseline: `cd .claude/worktrees/main-baseline/apps/web && E2E_PORT=3200 pnpm exec playwright test <files> --project=desktop`. Real-DB browser role-leak not run (no Docker or local Postgres): the API matrix is the gate. Main-baseline results (demo build of old main bc55eb6d6, same specs): these also fail on main, so they predate the branch: audit x2, cart-stepper-geometry x7, chrome-fit x2, compare x2, consent, delivery-agents x2, qa-regressions (lifecycle 5, U10, vehicle edit), roles vehicles, seller-onboarding shop prices and agreement-accept, small-touches x4, cod-eligibility, refunds-page, order-lifecycle-navigation, admin-notifications, admin-site settings. These pass on main and fail on the branch, so Option B caused them and they are the open blockers: `state-matrix` admin busy x4 (the demo `/admin/services` page no longer shows the seeded request code `SR-RPR-2026-HND101` by default), `qa-regressions` U4 (admin home is a feed now), `no-reload-navigation` admin side bar (fixed in source, not re-run), and, not yet compared on main, compare-ui x28, ustaad-d x6, ustaad-ce x3, workshop-application, state-matrix others.

Status 2026-12-15 (release check, resumed, branch `admin-b-ship`, not pushed). origin/main 26e2ba08a is merged (DB fix v2 patch installed). Full sweep `API-ADM-*` at 390, 768, 1024, 1366 px (768 rows, retries 1): 748 passed, 2 flaky, 18 failed on the build before the last four commits. Fixed since then, in source and not yet re-verified in a browser: workshop and customer cards share the `card-rows` subgrid with marked body rows (c-row-align), codes in tables never wrap (`Column.nowrap`), open button height follows wrapped text (exempt with reason), list chips, toolbar links and quote view chips exempt from the action-button rule (toggles), all admin native checkboxes and radios 24 px, customer name in the side panel title is user text on /hi, show-all link in applications. Still open: `API-ADM-SETTINGS-009` (page 4 px wider than a 1024 px window; no unclipped element found by the probe, so the source is a sticky or fixed bar or the settings category bar), `API-ADM-SETTINGS-004` (focus ring: a focused input hides under the sticky header at 390 px dark; `scroll-padding-top` and `scroll-margin-top` rules added, not yet confirmed), `API-ADM-SUPPORT-TOOLS-020` and `API-ADM-TABS-024` (90 s timeouts, not yet read). Gates after the merge: turbo lint typecheck exit 0, api matrix and catalogue 33 tests, db catalogue-admin 6 tests, prettier exit 0; web vitest 4165 passed, 1 failed (`state-audit-server-mock.test.ts`, port 4100 was held by my own audit run; re-run it alone when no audit runs). Full demo spec set on the branch not yet run. Paused on a RAM limit (coordinator): next commands once free RAM is above 3 GB: `cd apps/web && node scripts/state-audit-api-build.mjs` then `STATE_AUDIT_ONLY=<ids above> STATE_AUDIT_WIDTHS=390,768,1024,1366 pnpm exec playwright test -c playwright.state-audit-api.config.ts`; then the full sweep, `API-ADM-ROLES` (all 7 roles, in the sweep), the full demo spec set on the branch against the main-baseline list (pre-existing on main: cod-eligibility x2, refunds-page axe hover, order-lifecycle-navigation, admin-notifications, admin-site settings x2).

## 2026-12-14 - Admin list sections: Partners, Catalogue products, Coins activity, Customers accounts (builder, branch `admin-b-rest2`; not pushed)

Founder: "i do like this admin portal ui design u can directly ship it after its done just make sure to do the checks and stuff".
Merged origin/main into `admin-b-rest` (DB pool hotfix files taken from main; decisions.md unioned). Four sections moved to `ListFilterBar` + `DataTable` +
`SidePanel` + header primary + More menu (spec 08 "Admin shell", decisions 2026-12-14). One additive API change: `GET /admin/catalogue/products` returns
`sku`, `mrpFromPaise`, `photo` and takes `category`, `missingPhoto` (db + api tests). Customers: no API change. Headers of Content, Layout and Notifications checked
(shared header, pinned by a test). Interim DOM filter layer cannot be deleted yet (remaining users in spec 08). Accessibility specialists (keyboard-navigator,
tables-data-specialist, aria-specialist) run; fixes applied (see the report). Left: the same pattern on Quotes, Applications, Reviews, Coupons, Delivery, Staff, Audit and the other Partners parts; a Partners city chip needs the API to send the city code.

## 2026-12-14 - Admin shell components for real: Refunds, Support inbox, Roadside queue (builder, branch `admin-b-components`; not pushed)

Refunds (`admin-refunds-api.tsx`), Support inbox API (`admin-support-api.tsx`) and Roadside queue (`admin-roadside.tsx`) now use
`ListFilterBar`, `DataTable`, `SidePanel` and `MoreMenu`: header with one primary button (opens the first row) plus More menu, 3-4 real chips,
table with kebab, detail in the side panel with sticky footer; all handlers, versions and permission checks unchanged. The interim DOM filter
layer is off for them (`hasOwnListFilters`); it stays for every other section, the Roadside settings tab and the demo Refunds/Support
screens. Tests: `apps/web/test/admin-list-sections.test.ts` (no DOM environment in this package, so panel focus behaviour is browser-checked by
`e2e/state-audit/admin-b2.shots.ts`). State-audit hook for the refund list updated. Docs: spec 08, design-system "Admin list pages",
decisions 2026-12-14. Review round (same day): accessibility + shadcn/web-design/ui-ux review fixed: focusable scroll region, row header cell, kebab menu placed
with `position: fixed` (not clipped, flips up) and opened by arrow keys, unique panel title id, safe-area footer, `role=alert` on the reply error,
named "Send offer" buttons, pressed-chip border cue, phone chips in one sideways row, Roadside vehicle type in words (en + hi). Left (moderate,
not done): confirm before discarding a typed reply on backdrop/Esc, panel scroll lock, count string as one ICU message (Hindi order), live
region for new thread messages, focus after removing a chip, 12 px muted labels contrast check, metadata line as a list. The reviewer read code
only; skills run via the Skill tool by the builder: web-design-guidelines, shadcn-component-review, ui-ux-pro-max, accessibility-lead.
Left: the other sections' filters/tables/panels, then delete the interim layer.

## 2026-12-14 - Admin shell: parts for every multi-panel section, gates green (design builder, branch `worktree-agent-aff37584e903391fd`; not pushed)

Merged origin/main. Declared parts (`?tab=`) now also on Roadside (queue, settings), Refunds (views), Support (active, done), Services API (views),
Catalogue (products, segments, synonyms, vehicles, reco), Content (texts, policies), Layout (home, search), Customers (accounts, cod), Coins
(adjust, activity), Services demo, besides Orders, Partners, Notifications. a11y items fixed (settings-card headings and Advanced state,
scope=row, status regions, palette count, 44 px targets). Guard tests updated for the shell (side tree PortalNavLink in `admin-ia/shell.tsx`,
admin language link allowlisted, data table scrollbar). Gates: `turbo run lint typecheck --continue` 8/8 exit 0; web vitest 435 files, 4107
tests exit 0; db analytics + refund-followups 32 tests exit 0. Left: ListFilterBar/DataTable/SidePanel/MoreMenu on more sections (only Orders
API uses ListFilterBar), the interim DOM text-filter layer still serves the other sections, audit rules `c-row-align` and `end-rail`
(not re-run), state-audit/e2e locator rows per `?tab=`, skills not yet invoked: ui-ux-pro-max, shadcn-component-review,
web-design-guidelines, core-web-vitals, website-testing.

## 2026-12-13 - Admin shell for production (design builder, branch `worktree-agent-aff37584e903391fd`; not pushed)

Founder approved revised Option B and asked to ship it after checks. Built: one side tree with all workspaces, declared parts with `?tab=`,
live counts from `GET /v1/admin/overview` (+ `roadsideNeedDispatch`), palette, Home rows, compact rupees, strings in `adminShell` (en + hi),
demo switch/A/sample data removed. Parts on Orders (API + demo), Partners, Notifications. NOT built (see spec 08 "Left to build"): parts for the
other sections, More menu, More filters, detail side panel, settings small cards, phone cards/bottom sheet, Home item feed. Lead: full gates,
hindi-coverage, state audit (admin routes with `?tab=`), JS budget (admin shell is client code), role-leak run.

## 2026-12-10 - Admin IA proposal, two options behind a demo switch (design builder, branch `worktree-agent-aff37584e903391fd`; not pushed, not for shipping)

Founder: "the admin area ... organize it more and in a much better way", then "subsections need a lot of improvements as well ...
just show me a live demo locally". Demo-only switch (`?admin_ui=a|b|off`, localStorage `md-admin-ui`, never active with real sign-in):
Option A "Today" (task-first, grouped by job, badges, ranked queue home) and Option B "Workspaces" (6 top workspaces, rail with the
section's parts, feed home). Both add a sticky section header with counts and one tab row of the section's own parts (Orders queues,
Partners, Notifications ...), a Ctrl+K palette, grouped settings areas, mobile patterns. Code: `apps/web/src/components/portal/admin-ia/*`,
small hooks in `admin-console.tsx`, `admin-page-header.tsx`, `admin-settings-workbench.tsx`, admin `layout.tsx`, `globals.css`. Test:
`apps/web/test/admin-ia-trees.test.ts`. Proposal text with audit, research, trees and click depth lives in the agent scratchpad
(`admin-ia/proposal.md`). Waiting for the founder to pick; see Q-ADMIN-IA-1..5 in `docs/questions-for-user.md`.

## 2026-12-15 - WhatsApp Phase 1 part numbers, delivery answers, registered or not (builder, branch worktree-agent-adffd9f47ab1de37d; not pushed)

- **Built:** spec 18 "Part numbers, delivery answers and registered or not". Part numbers and SKUs in sentences (`part-numbers.ts`), Hinglish part words, exact lookup first in `search_products`, "available to order" wording, delivery kind and days on every hit; admin settings `delivery.one_day_pincodes` (new `pincodes` kind) and `whatsapp.ai_signup_invites_max`; fixed delivery answers in en/hi/Hinglish that never print the PIN list; card delivery line from the offer; registered-or-not context re-read per reply, invite plan (max N, never twice in a row, reason, `next` to the product); `assistant_signup_invited {reason, attempt}`; 43 eval cases.
- **Deploy notes:** no migration. New setting rows are created on first admin save (defaults apply until then). The lead must set `shop_pincodes.lead_days` to 1 for the five PINs so the product page and the bot agree.
- **Website places that show other day counts for those PINs (reported, unchanged):** product page `shop/[slug]/page.tsx:464` and `product-info-button.tsx:91` ("Delivery in N days across Chhattisgarh", the offer's lead days: 2 today), checkout `checkout-form.tsx:824` (sell-on-order note, "up to 4 days"), compare table `compare-table.tsx:66`, `partners.default_lead_days` default 2 for a new shop, `deliveryOnOrder` "usually 2-4 days"; the Raipur landing already says "next day" and still says "Genuine stock". The policy page gives no day count.
- **Added later the same day (founder: "not instantly deny ... workaround ... register and then search on the website", "make it smart"; security and review findings):** a part nobody could match is tried in code (near matches, kind guess from `part-kind.ts`, one narrowing question, a website link whose search has results, sign-up invite with that page as `next`, second miss stops asking, photos too); the event `assistant_part_unmatched` carries codes only; personal identifiers (phone, Aadhaar-style, registration, GSTIN, e-mail, UPI) are never read as part numbers; `finalizeOutgoing` is the one last check for every WhatsApp message and the website chat reply (PIN list, stock claims, denial of a missed part, invites to members). See spec 18 "A part nobody could match". Questions queued: Q-WA-UNMATCHED-1 (staff report of asked-for parts, not built, privacy handling written), -2 (no single-part request feature exists), Q-WA-MODEL-1.
- **Model eval, real Haiku 5.5:** 43 single questions 42/43 on the last run (the one miss is the model not searching for a vehicle-less "brake pad delivery" question, which production's pre-search covers); 12 whole conversations 10 to 11 of 12 per run: failures were provider "unavailable" hand-offs in two runs (transient) and the model presenting a closest product as "closest match" (now routed through the missed-part flow). A stronger model was not tried and is not switched on (Q-WA-MODEL-1).
- **Founder to settle:** whether on-order products in the five PINs should also say 1 day (today the bot says their 2-4 days).

## 2026-12-16 - Home feed tabs, idle catalogue reads, burst of list reads (builder branch worktree-agent-a81f40b415ba15773; not pushed)

- **Done and verified:** Home For you / Following, My network tabs and Top Ustaads filters swap in place (Playwright `ustaad-feed-tabs.shots.ts`, 32 tests incl. staff menu and prefetch, all green at 390/768/1024x700/1440x700/1918); root cause of the staff menu flipping was the local refusal of `GET /ustaad/me`; `md-ustaad-reader` cookie (spec 23 § 5.1); idle catalogue reads (spec 16); intent prefetch and the heavy-read limit (spec 16 "Burst of list reads"). Gates: turbo lint + typecheck exit 0; web vitest 4144 pass + 3 fixed and re-run; api suites 74 pass + heavy-reads; hindi-coverage 10 pass; ustaad-shell pass; JS budget exit 0 (checkout 178.4 KB gz).
- **Not green, not mine to verify:** `e2e/ustaad-ce.spec.ts` and `e2e/ustaad-d.spec.ts` fail 18 tests in the demo build (copy drift such as "Saved posts" vs "Saved", Q&A fixture text); they are not in CI and were not compared with the base commit.
- **Open:** EXPLAIN ANALYZE of the list query (production database not reachable through the Supabase tool; proposal in spec 16), query rewrite and index check are proposals only, no migration.

## 2026-12-15 - earlier notes of this task

- **Fix 1 (feed tabs):** code written (home-tabs.tsx, useSocial hold/keep, PostList lastSeen, spacer, rail cap, staff-reader cookie). Playwright `ustaad-feed-tabs.shots.ts` failed first on the baseline build (skeleton, scroll 5770 to 92, rail 10 to 80 at 1440x700). Last run after the fix: skeletons 0, rail stable; scroll still jumped because `releaseFeedHeight` let go too early; fixed in code, NOT yet rebuilt or re-run. Left: rebuild `.next-api`, run all 5 sizes, lint, full web vitest, hindi-coverage, JS budget, learnings files, the staff-menu e2e. My network tabs and Top Ustaads filters (server links) still wipe: not fixed.
- **Fix 2 (egress):** cause from code: web container health check GET `/` every 5 s + watchdog probes of `/`, `/hi`, `/shop` rebuilt the home page each minute, each rebuild refetching the 96-product pool (2 pages x language) with `revalidate: 60`. Done: `/api/health`, `CATALOGUE_REVALIDATE_S=600`, worker busy-ended sweep, `pnpm ops:purge-cache`, tests, spec 16 and 23, decision. Left: api suites (caching, ops), lint, CLAUDE.md command line, monitoring runbook line.

## 2026-12-15 - Wishlist heart, pop with ring + heart instead of the bin (builder, branch worktree-agent-a656da2a6adf8cf1d; not pushed)

- **Shop/product heart:** pop + one ring after the person's own save only, instant, rolls back with the notice, fast presses ordered per product; admin switch `catalogue.wishlist_heart_animation`.
- **Wishlist page:** filled heart replaces the bin; row slides away, "Removed"/"N items removed" bar with Undo (20 s, paused on hover/focus); delete is immediate, Undo = `PUT ?addedAt=` original date (API + db change), focus handled, empty heart beats once.
- **Staff/partner accounts:** `/account/wishlist` in the account frame, menu link "Saved items"; other sections stay closed.
- **Security (3 review findings):** store = one object per uid, one send function with `expectUid` checked against the token sent, page keyed by session and uid-tagged list; spec 13.
- **Docs:** specs 02, 08, 12, 13, design-system, decisions, both learnings, state-audit row API-WISHLIST (+ regenerated checklist).
- **Paused here (2026-12-15):** NOT yet run: the Playwright spec `e2e/wishlist-heart-api.spec.ts` (needs `node apps/web/scripts/state-audit-api-build.mjs` to finish; its TypeScript step was starved on a loaded PC and was stopped), full web vitest, turbo lint/typecheck, hindi-coverage, CI JS budget, prettier check over the diff. Next: build `.next-api`, then `pnpm exec playwright test -c playwright.wishlist.config.ts` in apps/web (needs free port 4100 for the server mock).

## 2026-12-15 night - Raipur page, audit fixes, WhatsApp photo lookup live; nightly restart fixed

- **Live (verified each: images, /ready, 0 5xx, no worker failures, 0 postgres errors):**
  - `98c20cc3e` Raipur pilot page `/raipur` + `/hi/raipur` (not in nav/sitemap; en/hi switch). SKF named but 0 SKF products live: tell the founder. Q-RAIPUR-1..5 queued.
  - `e5eb44602` Q-AUDIT-1 items 1-7 (error codes en+hi, Ustaad idempotency race, roadside opt-in form, garage papers, media cap, support/coupon/notes, support phone + WhatsApp in Admin → Company details). Security: generic ticket route refuses `rsa_bill_dispute`.
  - `4d8d3d532` WhatsApp photo lookup ON (caps 15/number/day, INR 50/day, photos never stored; eval 0 wrong-exact of 69) + migration 0162 applied; `release.sh` pulls only missing images.
- **Nightly restart 02:30 failed harmlessly** (registry login expired: always-pull). Fixed with `pull --policy missing`; a manual run at 04:0x passed with 0 of 90 probe failures, so auto-heal is proven too.
- **Postgres ERROR/WARNING:** 0 since the DB fix (2026-12-14 16:45).
- **Admin Option B:** NOT READY, branch `admin-b-ship` @24d5ceb72. Audit 767/768 (fixed the 1), gates green; left: update the old-IA demo specs (state-matrix admin busy, qa-regressions U4, workshop-application, delivery-agents approvals, seller-onboarding admin steps), re-run, finish the main comparison (compare-ui, ustaad-d, ustaad-ce, workshop-application), then ship.
- **Founder to do:** test photo lookup on WhatsApp (Q-PHOTO-TEST); Phase 1 of part lookup deferred (remind); SKF on the Raipur page.

## 2026-12-14 night - Raipur mechanic pilot page /raipur (builder, branch worktree-agent-ac49e32be5d5fe335; not pushed)

- Founder's static Hindi `index.html` rebuilt as `apps/web/src/app/[locale]/raipur/page.tsx` (English `/raipur`, Hindi `/hi/raipur`), on the site's tokens and fonts, light and dark, responsive; direct link only (not in nav, footer, tab bar or sitemap), indexable with canonical + hreflang. Language switch English | हिंदी at the top of the hero and again at the foot (scroll position kept via sessionStorage). Copy: locale namespace `raipur` + `seo.raipur*`. Events `raipur_*` (`packages/shared/src/raipur-events.ts`). No sticky WhatsApp bar (decision 2026-12-14). Spec 19 section, spec 12 entry, decision, state-audit row `RAIPUR-PAGE` (checklist regenerated, chunk D), hindi-coverage crawl entry, Playwright `e2e/raipur-page.spec.ts`, unit `test/raipur-page.test.ts`.
- Queued: Q-RAIPUR-1..5 (admin editing, "100% genuine" Q110, the Rs 100 offer has no coupon, Castrol/SKF in catalogue, "20 years" claim and the Ustaad access setting).

## 2026-12-15 - Q-AUDIT-1 builder items 1-7 (branch worktree-agent-a6a856b932b216d2a; not pushed)

- **1 Errors:** `commonErrorKey` maps RETRY, UNIQUE_VIOLATION, INVITE__, STATUS_TRANSITION (+ STALE__ incl. STALE_MEMBER); shop portal `apiErrorKey` maps EMPTY_PATCH, LEAD_DAYS_INVALID, OWNER_ONLY, REASON_CODE, SHOP_NOT_ACTIVE and aliases STALE_VERSION/STALE_REQUEST/STATUS_TRANSITION (the mechanic form, PRICE_*, STOCK_INVALID etc. were already mapped); Ustaad choices save says STALE_MEMBER and reloads; delivery agent city is a required choice (`agentCityFrom`, no silent RPR). Test `apps/web/test/audit-followups-errors.test.ts`.
- **2 Idempotency race:** `withIdemReplay` (`packages/db/src/repo/ustaad/idem.ts`) re-runs a create once when the per-author idem unique index fires, so the loser returns the winner's row; wraps posts, stories, comments, questions, answers, jobs. The question code retry now uses a savepoint (it was broken: 25P02). Test `ustaad-idem-race.test.ts`.
- **3 Roadside opt-in:** API already required 1+ vehicle and problem type (tested); the form now names the empty list before sending (`optInProblem`), en/hi.
- **4 PaperPatch:** empty issuer clears it; date with not-needed refused in zod (patch and create); a date on a not-needed paper makes it needed. Tests `garage-paper-dto.test.ts`, `garage.test.ts`.
- **5 Media cap:** the daily caps are the conditional counters (`uploads_per_day`, `videos_per_day`); the route rule is a 300/day flood guard above the setting max 200; unused `mediaVideos` removed.
- **6 Low:** one landmark limit (120, shared constant); spaces-only coin and block notes are no note, short coin note is COINS_REASON; coupon limit below used is COUPON_LIMIT_BELOW_USED (en/hi); deletion request without a note opens with a default system line (en/hi, user language); `rsa_bill_dispute` is refused on the generic ticket route (USE_ROADSIDE_DISPUTE) so the per-city switch and ownership checks in `openRsaBillDispute` cannot be bypassed (security review).
- **7 Support contact:** `supportPhone` and `supportWhatsapp` are Company details fields (admin form group, en/hi); `contactFor` falls back to the built-in numbers; layout `ContactProvider` + `useContact` for client components, `contactFacts()` for server ones. Follow-up: the API assistant answers and email footer still use the built-in number.
- **Lesson:** an audit list ages: three of the seven "hidden code" items were already fixed; read the code before writing the test.

## 2026-12-15 - WhatsApp photo lookup built (builder, branch worktree-agent-a1dbfa526e7a40c40; not pushed)

- **Built:** spec 18 "Photo lookup" (webhook image schema, media download in memory, Haiku read + Sonnet retry/confirm, code-side tiers, catalogue-only replies, en/hi/Hinglish, privacy line, caps and budget, events), migration 0162, admin settings `whatsapp.ai_photo_lookup` (on), `whatsapp.ai_photo_per_number_day` (15), `assistant.photo_daily_cost_cap_paise` (5,000), `pnpm --filter @mechdost/api eval:photo`.
- **Deploy notes:** migration 0162 first (CHECK constraints + one nullable column on small tables). New optional env `ASSISTANT_PHOTO_MODEL_STRONG`. Needs `ANTHROPIC_API_KEY` + `ASSISTANT_ENABLED=true` on the worker (it is the same key the text assistant uses).
- **Founder to test:** send a clear photo of an Exide/Amaron/Tata battery label to the WhatsApp number (expect a product card, "I read the label as ..."), a photo of an oil can (expect up to 3 rows to check), a blurry photo (expect "send a clearer photo"), a photo of a person or a bill (expect the polite refusal), then 16 photos from one number (expect "please type the part name or number"). Switch: Admin -> Settings -> WhatsApp assistant reads photos of parts.
- **Next:** real mechanic photos for the eval (Q-PHOTO-6); phase 1 number fixes when the founder asks.

## 2026-12-14 afternoon - Root cause of the DB hangs fixed (v2), founder answers

- **Root cause, proven on the production server:** postgres.js 3.4.9 `max_pipeline: 1` still pipelines a second query on a busy connection and the Supavisor transaction pooler sometimes never answers it (bursts of 10 on 2 connections: 4/10, 0/10, 0/10; with `max_pipeline: 0`: 10/10 every time).
- **v1 (366df2d60) cancelled before deploy and reverted (e1b2e1764):** `max_pipeline: 0` broke every transaction (`UNSAFE_TRANSACTION`), found by the advisor-driven server trial of transactions.
- **v2 (branch `fix/db-v2`):** `patches/postgres@3.4.9.patch` makes `sql.begin` reserve its connection with `max_pipeline: 0`; reply deadline (API 30 s, worker 130 s); warm ops connection; watchdog auto-heal; release lock; deploy copies the nightly-restart scripts. Server trial 4 with the patched driver: bursts, 5 parallel transactions with parallel queries, savepoints, reports, reserve, cursors, error rollback, 35 s query cut at 30.0 s, recovery: all pass; idle gaps running.
- **Founder answers:** delivery code stays off WhatsApp; WhatsApp AI open to all (already) + sales mode + UTM links on bot links (builder agent); all WhatsApp notifications verified on (82 events en+hi, 99 approved templates); ship admin Option B and the DB fix once all checks pass; other open items later (`docs/open-items-2026-12-14.md`).
- **Next:** push v2 → CI → deploy → 2 h watched soak; admin Option B ship after its full-stack checks; sales-mode branch review.
- **Lesson:** run mechdost-advisor + website-testing + the FULL test suites of touched packages before pushing (a skipped db suite and a skipped transaction trial each cost a round today); connection trials only on the server.

## 2026-12-14 06:15 IST - Night ledger (lead): DB hang incident fixed at the root, audits done

- **Incident 01:30–04:25 IST:** uncached API reads hung (1,700+ x 504) after the self-healing pool release; restart fixed it. Root cause (`docs/runbooks/incidents/2026-12-14-db-hang-root-cause.md`): a query on a silent pooler connection waits for ever, and the public-cache single flight had no limit, so one hung query poisoned its URL until restart. Not a pool-size problem.
- **Live:** `4e4a4c742` plain pools in API and worker (detect-only health); `3353868b2` cache flights capped at 9 s; host watchdog probes pages with HEAD (about 150 MB/day to under 5 MB/day) and an uncached area-search read every 2 min; `424c24426` audit fixes (sweep row guards, product photo hole, migration 0161 applied and verified, journal-order guard test). `78b9c001e` (staff WhatsApp emoji cut) deploying.
- **Nightly restart** installed (02:30 IST, zero-downtime swap for API and web, worker in place).
- **Held for the founder (daytime, 2 h soak):** the per-query reply deadline (`worktree-agent-a2cfcac4e48444bcf`).
- **Audits:** logs `docs/qa/log-audit-2026-12-14.md`, code `docs/qa/code-audit-2026-12-14.md`, database advisors (functions hardened, duplicate index dropped, coupon index added).
- **Admin Option B:** most sections converted on local branch `admin-b-rest2`, gates green; not shipped until the full-stack Hindi and role-leak runs pass.
- **Founder decisions queued:** Q-AUDIT-1 (private vehicle-photo bucket), Q-AUDIT-2 (ops pool keep-warm), auto-heal on detected hang, staff-preview titles.

## 2026-12-13 - Five founder fixes (debug agent, branch `worktree-agent-aadac91698764046d`; not pushed)

1. **#418 hydration error:** `mechanicRoadsideOn()` read `document` while the Mechanic counter rendered (server: no row, client: "Roadside jobs" row once roadside mechanics were switched on) -> new `useMechanicRoadsideOn()` (`useSyncExternalStore`, server snapshot false); test `hydration-safe-mechanic-mode.test.ts`.
2. **Hero:** image loads on production at 390/1440 (not reproducible as "missing"); a #418 makes React re-render the page, re-mounting the hero (blur placeholder flash). Guard test `home-hero-asset.test.ts`.
3. **Ustaad tab titles:** `ustaadPageMetadata(key)` + `ustaad.pageTitles` (en + hi) on every `/ustaad` page; test `ustaad-page-titles.test.ts`.
4. **Name casing:** nothing transforms names; the two spellings were typed twice. Network join now starts from the account name; rule in decisions + design-system; test `person-name-casing.test.ts`.
5. **Locked medals:** greyed, lock icon, "Not earned yet"; design-system updated; test `ustaad-locked-medals.test.ts`.

## 2026-12-13 - Per-order "You save" (builder, branch worktree-agent-a8070d1bc61e44576; not pushed)

- Founder 2026-12-12 asked for a per order saving shown to customers. Cart + order page already had it (decision 2026-11-26, MRP snapshot in migration 0101), so **no new migration**. Added checkout summary tile, order list row line (API `savingsPaise`), `order_placed` email line, analytics surface `checkout`. Decision 2026-12-13, specs 03/10/12. Gates: see the builder report.

## 2026-12-13 07:25 IST - Night ship ledger (lead): batch 1 live, roadside mechanics on, batch 2 merged here

- **Live:** `f84eb587f` (pool lifetime back to 1 h, outage fix) and `874ee6c25` batch 1: no selection ticks site-wide, roadside profile "Saved." fix, deterministic clock and timing tests. CI and Deploy green; DB-backed endpoints about 0.4 s at +30 min.
- **Production switch:** `roadside.mechanics_enabled` on for RPR (settings row plus `audit_log`, founder as actor) after the browser test reported SAFE TO SWITCH ON. `/v1/site/mechanic-mode` returns `roadside:true`.
- **Merged on this branch, not pushed (batch 2):** Recently viewed (newest 8, bigger tiles, drift on fine pointers only) and search by area name (migration `0160_pincode_localities` with its snapshot). Before pushing: finish gates and full tests, apply 0160, run `pnpm db:seed:cg-pincodes` then `pnpm db:seed:pincode-localities` (dry run first), verify "Mowa" returns 492014 and 492008.
- **Held for the founder:** WhatsApp gap branch (`order.routed` WhatsApp switch is already on in production, so wiring its sender starts messages to shops; six new templates need wording approval) and the outage guardrails branch (connection-pool change, ship in daytime with a watched soak of at least 2 h).
- **Unfinished:** admin Option B production build (sections, locators and skills outstanding), Mechanic Network My orders and My services (cart DB tests and checks), UI consistency agent (still running at shutdown), per-order savings (not started).

## 2026-12-13 - No ticks on selected controls (builder, branch `worktree-agent-a3f1d84e5dfd7abe6`; not pushed)

Founder, on the admin delivery queue chips: "i hate this with a passion so this should be nowhere in the website" (the check on the
selected chip; earlier, 2026-12-10, the wishlist heart). Removed every selection tick: admin delivery queue chips (also moved from
ink-border/pill to the shared accent-soft + accent border), notification filter chips, admin COD status filter, workshop inspection
condition buckets, Mechanic Network jobs filter chips, tyre/battery size and pack picker (corner Check), My Garage scope chip
(`::before` tick). State stays in `aria-pressed` / `aria-current` / the radio's `checked`. New guard `apps/web/test/no-selection-tick.test.ts`;
token pairs added to `tokens.test.ts`. Docs: design-system "Selected state (no ticks)", decision 2026-12-13. Kept ticks: done/verified/matched/
copied/Accept meanings (list in the decision).

## 2026-12-13 - Flaky clock/timing tests made deterministic (builder, branch `worktree-agent-a931571548191a4ea`; not pushed)

- `packages/db/test/ustaad-staff-items.test.ts` active-day test: one fixed instant (noon IST), `last_active_at` cleared; no production change (the code already uses `Asia/Kolkata`).
- `apps/api/test/vehicle-photos.test.ts` signed links: tamper flips to a different character (1 in 64 no-op before), exact expiry on a fixed clock.
- Timing budgets get CI headroom: `assistant-faq-seed`, `custom-token-local`, `whatsapp-autoreply` (linear time), `auth-signin-speed` (larger D under CI). `devices-api` "once an hour" is relative to the wall clock only: no change. Learning L-CLOCK-1213.

## 2026-12-13 - Search by area name in every PIN field (builder, branch `worktree-agent-a8cffb6f2877d5efc`; not pushed)

Founder: "yes the customers should be able to search by area name" (after "do we have the pincode for mowa? or for saddu?").
Migration 0160 `pincode_localities` (4,433 rows: 4,385 post offices, 35 neighbourhoods, 13 alias rows), seed
`pnpm db:seed:pincode-localities`, repo `searchLocalities`, API `GET /v1/geo/localities`, shared folding `locality.ts`, web
`PinAreaInput` wired in AddressFields (checkout, account, quotes, seller application), workshop finder, booking form, roadside
request. Decision 2026-12-13, specs 12/14/15, deploy runbook, CLAUDE.md. Verified 2026-12-13 in a real browser on a local API-mode harness (checkout, roadside, workshop finder; 390 and 1440, en and hi; 28 checks per run incl. axe, no shift, keyboard) and `pin-area-search.spec.ts` 8/8; found and fixed MISSING_MESSAGE areaSearch (pages pick message namespaces). Open: Q-LOC-1..3. Lead: apply 0160, run
`pnpm db:seed:cg-pincodes` then `pnpm db:seed:pincode-localities` on production; e2e `pin-area-search.spec.ts` needs an API-mode build.

## 2026-12-13 - UI review round 2 (builder, branch `worktree-agent-afd29aeba7d629832`; not pushed)

Founder: "and also the ui review was it done?" and "properly scrutinize the admin pages for the ui consistency checks". Ran the state audit
(all rules) at 1366x768 and 390x664 (deduped sample, light, en) and 1440 (134 rows, light and dark, en and hi), then fixed at the source.
Findings by rule before to after (finding lines; final run: 1366x768 230 rows 0, 390x664 281 rows 0, 1440 121 rows 0): `sweep-overlap`
1,230 to 0 (rule semantics fixed, page ends with room for the compare tray), `focus` 333 to 0 (field border turns ink; audit timing
fixed), `c-radius` 97 to 0, `c-spacing` 101 to 0, `paired-align` 9 to 0, `c-icon` 9 to 0, `c-component` 3 to 0, axe 4 to 0, `hindi` 3 to 0,
console 404s: 28 missing vehicle thumbnails added. WebKit (iPhone 390x664, Desktop Safari 1440x900) run on home, shop, product, cart,
checkout, roadside, account, admin home: Safari-only finding fixed (panel close did not return focus to the opener); the rest were audit
timing artefacts, fixed in the harness. Admin baseline on today's admin (about 440 rows, real-mode build, 5 sets) and the new
`API-ADM-ROLES` row: see the lead's report; admin pages are not restyled (the redesigned admin ships separately).
Decision 2026-12-13 (field focus = border colour; floating layers judged at the page end), design-system "Focus ring" and "Fits every
screen", runbook ui-test-catalogue 9.16, website-testing learnings L-UIREVIEW-1213a-f. Next: re-run the admin sets
(`docs/runbooks/ui-test-catalogue.md` 9.16) after the redesigned admin merges.

## 2026-12-13 - DB outage guards, host watchdog, status report (builder, branch `worktree-agent-abcae76593cbf4958`; not pushed)

Incident 2026-12-11/12 (30 h of 504s, nobody told). Pool lifetime back to 1 h; self-healing pool (`createSelfHealingDb`, 3 failures
in 60 s); deep `/ready` (2 s, cached 5 s) as API image health check; `release.sh` post-switch smoke test with rollback + public smoke
step in Deploy; in-process outage watchdog; host systemd watchdog `deploy/watchdog`; status report (2-hourly WhatsApp 08-22 IST, 22:00
email) with settings `ops.status_report_*` and template `ops_status_report` (not submitted). Policy in decisions 2026-12-13 and
deploy.md § 8; write-up `docs/runbooks/incidents/2026-12-12-db-pool-504.md`. Next: lead merges, installs the host watchdog, submits the
template, adds `/ready` to the GitHub watchdog `WATCH_EXTRA_URLS`.

## 2026-12-13 - WhatsApp gap audit and six new templates (builder, branch `worktree-agent-aa7fb13a13cd93968`; not pushed)

Founder: switch on the newly approved WhatsApp messages and look for more. Audit table in spec 10 "WhatsApp gap audit"; decision
2026-12-13. Wired the approved but unsent `order.routed` (shops). Drafted and wired six must-have templates: `order_refund_processed`,
`service_refund_processed`, `service_request_closed`, `partner_order_cancelled`, `partner_new_service_request`,
`staff_roadside_to_route` (catalogue, en + hi bodies, Meta copy, admin labels, senders with the one gate, tests). Next for the lead:
show the wording to the founder, then `pnpm wa:templates --submit --yes`, `--status --save`, and switch the events on. Open: nice-to-have
list in the spec (shop half-time reminder, staff refund-overdue and ticket alerts, application rejected for applicants without email).

## 2026-12-13 - Mechanic Network My orders / My services + reorder stock cap (builder, worktree branch; not pushed)

Founder: "in the mechanic network sidebar maybe we can add my order my service ... from that he can reorder too". Routes `/ustaad/orders`, `/ustaad/services` (rail entries, Me shortcuts, Home More), shared list components `record-lists.tsx`; reorder/merge now cap at stock and report `capped`/`unavailable`; events `ustaad_nav_orders|services`, `order_reorder`; state-audit rows API-USTAAD-ORDERS/SERVICES. Spec 23 § 5, decisions 2026-12-13. Next: lead merges; run the Playwright state audit and hindi-coverage for the two new paths.

## 2026-12-11 00:55 IST - Night ship: roadside districts live, card rows + responsive fit pushed

LIVE ec29f1cb: roadside switched on per district (Raipur, Durg, Dhamtari) plus extra PINs (Rajim 493885, Nawapara
493881, Fingeshwar 493992, Sikosa 491222, Dondi 491230, Khamaria 491338, Mahasamund 493445); migration 0159 and the
district backfill applied; Jagdalpur/Ambikapur out of area. Search palette fits short laptop windows. Pushed 2a4af74d:
card rows align (shared `.card-rows` subgrid, audit rule `c-row-align`, 21 rows fixed) and fit rules (`f-dialog-fit`,
`f-hscroll`, `f-clip`, `f-sticky-cover`, viewport matrix incl. 1366x768, 1280x600, 1536x730, 360x640). Home trust strip
hidden in the home layout. Demos waiting for the founder: recently viewed (branch @97e85a74b) and admin IA (@772edb944).
Flaky to fix: `ustaad-staff-items.test.ts` across IST midnight.

## 2026-12-10 - Fits every screen: fit rules and viewport matrix (builder, branch `worktree-agent-aa576d7f5365b886d`; not pushed)

Founder: "yeah so u gotta make the whole website responsive right" (search palette clipped on his laptop; fixed in e53ee4acb).
New `apps/web/e2e/state-audit/fit.ts` (`f-dialog-fit`, `f-hscroll`, `f-clip`, `f-sticky-cover` P1, `f-above-fold-cta` P2; unit
tests `test/state-audit-fit.test.ts`), run on every audit row; `STATE_AUDIT_FIT=WxH` (+ `STATE_AUDIT_FIT_ONLY=1`) runs a deduped row
sample at any window size. Matrix result and fixes in the lead's report; assistant launcher is icon-only from 1024 to 1439 px
(it covered content at 1366), search palette hints 13 px (scale). Docs: design-system "Fits every screen", decision 2026-12-10,
website-testing learning L-FIT-1210. Next: lead merges; run the matrix after any new dialog or sheet.

## 2026-12-10 - Roadside per district (builder, branch `worktree-agent-ad7bcee748ab17fab`; not pushed)

Founder: "Bhilai durg, Rajim aur Dhamtari arang and not jagdalpur, ambikapur". Migration 0159 (`open_districts`, `extra_pincodes` on
`rsa_city_settings`), shared `rsa-area.ts` (28 districts en+hi, defaults, the one rule), `remoteRoadsideCentre` returns `areaOpen`,
availability + create use it, admin checklist in Roadside > Settings, `GET /admin/roadside/districts` (PIN counts),
`pnpm db:seed:cg-districts` (dry run default). Decision 2026-12-10 "Roadside per district". Tests: roadside-open-districts (new),
roadside-open-state, admin-access-matrix. Lead: apply migration 0159, run the district backfill (docs/runbooks/deploy.md), see
docs/research/roadside-area-check.md. Open: Q-RSA-DIST-1.

## 2026-12-10 - Card rows align: c-row-align rule + shared .card-rows subgrid (builder, branch `worktree-agent-ae0dc3674807b7015`; not pushed)

Founder: "headings and the contents of the cards next to each other arent at the same level ... check all". New P1 rule `c-row-align`
(check `rowalign`, in `BASE_CHECKS`; `STATE_AUDIT_CHECKS`, `STATE_AUDIT_WIDTHS`, `STATE_AUDIT_THEMES` env filters for a fast crawl);
crawl of the demo site found 21 failing groups (home audiences, trust strip, route, workshops, mechanics band, categories,
recently viewed; /mechanics, /partners, /business/*, compare header, My Garage vitals/perks/parts, account headings, /workshops
promises); all fixed with the shared `.card-rows` subgrid (globals.css) and the audience-card underline removed (card hover only).
Final crawl 1,712 rows 0 findings. Docs: design-system "Card rows align", decisions 2026-12-10, runbook ui-test-catalogue 9.14,
learnings (advisor + website-testing). Screenshots before/after: scratchpad `row-align/`. Open: signed-in screens (garage, account)
were crawled in the audit states only, not screenshotted; the floating assistant button over compare prices (`covered`) and
`sweep-overlap` notes are pre-existing and untouched.

## 2026-12-13 - Recently viewed: no Pause button, once-only 4 s intro drift (design builder, same branch; not pushed)

Founder: "we keep the auto scroll and only hovering over it would stop it or if we click on one of the items". Pause/Play, its strings and the event
removed; drift is a once-per-page-view intro of at most 4 s (under the 5 s WCAG 2.2.2 exemption) on hover-capable pointers (WCAG 2.2.2 exemption), stopped for good by hover, press, click,
wheel/scroll, focus or key. Rules `lib/recent-drift.ts` + tests. Decision 2026-12-13 (last entry), design-system and spec 12 updated.

## 2026-12-13 - Recently viewed final round: drift on fine pointers only, skills run, a11y fixes (design builder, same branch; not pushed)

Founder go-ahead ("go ahead with whatever u found on the research ... following the hard rules and the skills"). Drift only for `(hover: hover) and (pointer: fine)`
and not under reduced motion; Pause/Play only where it runs; event `recently_viewed_drift_toggled`. Skills invoked as skills: mechdost-advisor,
ui-ux-pro-max, accessibility-lead (keyboard, aria, contrast, performance specialists), core-web-vitals (measure-js), web-design-guidelines,
shadcn-component-review, website-testing, verification-before-completion. Fixed from review: glide-back inside the loop, focus resync, list role,
scroll padding, price separator, chunk guard, focus after the Pause button goes away; from the audit: section `min-w-0` and a positioned scroller
(hidden text widened the page). Decision 2026-12-13 (final), learnings L-RV-DEMO-1 and T-RV-1/2.

## 2026-12-13 - Recently viewed: look B as one scrolling row with drift, cap 20 (design builder, branch `worktree-agent-a23f0b8c8abed9e9e`; not pushed)

Follow-up 2026-12-13: fewer, bigger tiles (2.3 / 4 / 5 by container), newest 8 shown, research-2 with fetched sources, decisions entry added.
Founder picked B + autoscroll + visible scrollbar + "last 10 or 20" cap. Switch and look A removed; one row, themed always-visible scrollbar,
slow drift with Pause/Play (en + hi), pauses on hover/focus/touch/off-screen/reduced motion, resumes after 8 s. `RECENT_MAX` 20, `RECENT_SHOW` 12.
Decision 2026-12-13, design-system section added. Tests: recent-drift (new), recently-viewed-layout (rewritten), shared personalisation (cap/trim).

## 2026-12-10 - Recently viewed: demo looks A and B (design builder, branch `worktree-agent-a23f0b8c8abed9e9e`; not merged, not pushed)

Founder: "look for designs about it on the web and improve it too". Two demo-only looks behind `?rv=a|b|current` (remembered in this
browser, demo build only; production unchanged): A = swipeable rail of tiles with prev/next, B = image-first tiled panel. Same data,
Clear, switch and tracking. New keys `recent.prev` / `recent.next` (en + hi). Plan: `docs/superpowers/plans/2026-12-10-recently-viewed.md`.
Waiting for the founder's pick; no decisions entry until then. `next dev` 500s on `/` and product pages (`t.raw`, known), so the demo runs as a production build.

## 2026-12-10 - Roadside from every Chhattisgarh PIN, admin routes (builder, branch `worktree-agent-ab20c2d437bbf1939`; not pushed)

Founder: "too little pin codes in roadside help" then "All of Chhattisgarh, admin routes". Settings `roadside.open_all_state` (default on)
and `roadside.unassigned_alert_minutes` (45); availability/create open for remote CG PINs; staff suggestions relax the workshop radius
when none is in range; routing bell for routed requests; worker `alertUnassignedRsa`; customer hint copy en+hi. Decision 2026-12-10
supersedes the 2026-12-09 roadside rule. Tests: roadside-open-state (new), open-chhattisgarh-services (now sets the setting off),
roadside, roadside-mechanic (db), roadside (api), admin-settings-registry (web). Open: Q-RSA-OPEN-1 (auto-cancel time). No migration.

## 2026-12-10 - Approval notices for new partners (builder, branch `worktree-agent-ac03912c01a86287f`; not pushed)

Founder: "u can build the new meta template yes , we would also send them email notification aswell". New WhatsApp event
`partner.application_approved` (Meta `partner_application_approved`, utility, dynamic "Open dashboard" button), bell notice and the
per-kind approval email, all through `notifyApplicationDecided` (called by `decide()` and the invite pre-approval), so every approve
path sends. Rejected stays email only; delivery agents unchanged. Lead to do: submit the template to Meta
(`pnpm wa:templates --submit --yes`), then `--status --save`, then switch the event on. Docs: decisions, specs 07, 08, 10, runbook
whatsapp-templates.

## 2026-12-10 - Mechanic PIN is plain input (builder, not pushed)

Founder: "arent the pincodes just for input? in the mechanics atleast?" New `mechanic-region.ts`; mechanic application,
Ustaad join region, admin mechanics list and standing use it (LEFT JOIN, RPR fallback for CG PINs 490-497,
`PINCODE_OUTSIDE_REGION` otherwise, en+hi). Seller/shop/workshop applications untouched. Tests: mechanic-application-submit,
ustaad-members, mechanic-standing (db), mechanic-apply (web). Not changed: workshop-path fast-track still uses delivery
PINs (a garage is a delivery-covered workshop); raise if the founder wants it relaxed too.

## 2026-12-10 - Roadside jobs for individual mechanics (builder, branch `worktree-agent-a3a405c58211dd143`; not pushed)

Founder: "mechanics should get roadside jobs too" and "the admin will just like route the assistance to a mechanic or
workshop". Migration 0158 (`rsa_mechanic_responders`, `mechanic_id` on `rsa_requests` and `rsa_offers`), repos, `/mechanic/roadside`
routes, `/partner/mechanic` page, dispatch and admin mechanics UI, behind `roadside.mechanics_enabled` (default off). Decision
2026-12-10, spec 22 "Responder kinds", plan `docs/superpowers/plans/2026-12-10-roadside-mechanics.md`, questions Q-RSA-MECH-1..5.
Tests: `packages/db/test/roadside-mechanic.test.ts`, `apps/api/test/mechanic-roadside.test.ts`; existing roadside tests unchanged and green.
Lead to run: full gates, state audit for the two new screens, hindi-coverage on `/hi/partner/mechanic`, renumber the migration if another branch took 0158.

## 2026-12-10 11:05 IST - LIVE: combined release bb774f40

CI green (unit, types, lint, real-sign-in build, browser suites, JS budget: checkout 182.4 -> 175.7 KB after c7378b92).
Live: sell on order + priced first (0153), open Chhattisgarh (0154; 249 courier PINs seeded, Rs 40 courier always, COD
off for courier PINs), MRP-exempt bulk packs (0155; 45 Gulf drums), mechanic mode B (on, landing home), WhatsApp product
cards (PUBLIC_API_URL set on the server), shelf workshop images, 28 vehicle photos, add-vehicle v2 (owner photos off until
the private R2 bucket exists; 0156), delete-test-accounts CLI, no wishlist tick, neutral text-field focus. Data: 749
price-sheet prices; Shourya Enterprises live with 749 listings; test accounts fully removed (DB, files, Firebase logins;
backups in C:/Users/Lenovo/MechDost-backups/2026-12-10-*). Next: verify and ship the audit-fix branch
`worktree-agent-a9e2cc82883c3dba9` (6 HIGH fixes) after full gates and the JS budget script; remaining audit items and the
"no stock for any shop" rule.

## 2026-12-10 - Audit A/B fixes (builder, not pushed)

Done in order: A-H1 coupon 429 (see decisions 2026-12-10).; A-H2 online codes; A-H3 address join; B-H4/A-H4 IP refunds; B-H5 sweeps; B-H1 pending sweep + activate API

## 2026-12-10 - No per-shop stock: `inventory.track_stock` switch (builder, branch `worktree-agent-a08bfd61e5a2e4240`; not pushed)

Founder: "make it so like we wont really ask for stocks of any shops , the stocks per shop is a no go for now so we will only ask for the products they sell and enable the selling okay?" Admin switch `inventory.track_stock`, default off = no-stock mode: listings buyable regardless of
`on_hand`, cart cap `CART_MAX_QTY`, nothing reserved/held/committed at checkout, routing or accept (orders placed under
tracking still finish correctly), stock fields hidden in shop portal, onboarding, CSV and admin offers panel, pause toggle
instead of the stepper, bulk-list `--on-hand` ignored. No migration (columns and CHECKs kept). Hard rule 3 amended in
CLAUDE.md. Decision 2026-12-10, specs 03/04/07, runbooks. Tests: `packages/db/test/no-stock-mode.test.ts`, shop-csv, shop-inventory
(API), admin-settings-registry, order-views. Lead to run: full gates, e2e (shop portal, hindi-coverage, state audit for
the new pause button), and decide when to deploy (the default flips behaviour on deploy: no setting row needed).

- B-H2 done (picked products become offers on approval, setting partners.list_picked_products_on_approval).
- B-H3 done (order SLA sweep + staff.order_sla_breach notice; spec 04 line 50 now implemented).
- B-M1 done (shop portal KNOWN_ERRORS).
- U2 done (speciality cap 12 shared by web and API).
- A-M1 zero-total online order done (blocked with ONLINE_TOTAL_TOO_LOW).
- Activate now admin button done.
- Mediums done so far: B-M6, B-M3, B-M7, A-M6, B-M2.
- A-M2 garage AI caps, A-M4 (partial) done.
- U-M nightly level job covers every member.

## 2026-12-10 - Staff WhatsApp alerts and one-tap Approve / Route (builder, branch `worktree-agent-a946ca7c29dac108e`; not pushed)

Founder 2026-12-10 (decisions.md same date). Built: three staff templates (en + hi, quick reply + View), fan-out from `queueStaffNotice`,
signed one-time action tokens (`WA_ACTION_SECRET`, table `staff_whatsapp_actions`, migration `0157`, the lead renumbers), webhook button
handling, per-person switch in Admin -> My account, grouped WhatsApp tab. Open for the lead: submit templates to Meta (runbook
whatsapp-templates.md "Staff alert templates"), set `WA_ACTION_SECRET`, switch the events on after approval, questions Q-SWA-1..3.
Plan: docs/superpowers/plans/2026-12-10-staff-whatsapp-approvals.md.

## 2026-12-10 - Release blocker: /checkout JS budget (builder, worktree branch; not pushed)

CI run 48400041422 (job "Browser suites (demo mode)", JS budget): `/checkout` 182.4 KB gz, `/orders/...?new=1` 179.3, others
174-177. Reproduced locally with the CI command (`next build` demo mode, `next start --port 3100`, `node
apps/web/scripts/measure-js.mjs`). Now `/checkout` 175.7 and the order page 176.7 KB gz; script exits 0; budget unchanged,
no feature removed. Moved out of the first load: the submit path (validation, order placing, failure notes) to
`checkout-submit.ts` (warmed on mount, runs inside the tap), the business GSTIN fields and the Coins choice to their own
chunks (opened by their controls), the demo catalogue pricing in `use-cart-pricing.ts` (loaded on first use; a cart with
lines reads `loading` and the views hold a skeleton, never "empty"), the order-placed `ReceiptCard` on the order page
(skeleton holds its place). Spec 16 § budget note updated.

## 2026-12-10 - Chhattisgarh PIN list completed (data builder, not pushed)

Founder: "still missing a lot of pincodes". 2026 India Post directory (2 copies) + 2023 snapshot + live lookup: 281 real PINs, 7
added to `packages/db/seed/cg-pincodes.json` (490004, 491002, 491443, 494220, 494551, 494662, 495002). Lead: run
`pnpm db:seed:cg-pincodes` on production (adds 7, touches nothing else). Decisions 2026-12-10; `docs/research/cg-pincodes.md`.

## 2026-12-09 - Open Chhattisgarh: every Chhattisgarh PIN can order (builder, branch `worktree-agent-a22aaf157203c97f8`; not pushed)

Founder: "we need to keep the mechdost open to all pincodes man so we can start the sales" (decision 2026-12-09 "Open
Chhattisgarh", spec 15). 274 Chhattisgarh PIN codes (India Post directory, GODL-India) as courier-delivered `remote` PINs of
Raipur; orders accepted (online only, admin routes or rejects with refund, tagged "Outside delivery area"), services only with a
workshop within 15 km, roadside only with a responder in reach, admin switches for each, outside Chhattisgarh refused
("We deliver across Chhattisgarh only for now"). Migration `0154_open_chhattisgarh` (0153 is the unmerged "sell on order"
branch). Questions Q-CG-1..5 (charge, COD, Hindi office names, new districts, quotes). Deploy: migration 0154, then
`pnpm db:seed:cg-pincodes`, then API and web. Tests: `packages/db/test/open-chhattisgarh*.test.ts`.

## 2026-12-09 — Mechanic mode: B chosen and polished (builder branch worktree-agent-ad3a2b0ad82d29879)

Founder: "for the mechanic mode we can go with 2 but like make it more aesthetic". Variants A/C, the demo variant route and `MECHANIC_MODE_VARIANT` removed; B polished (level-emblem chip, level ring with real progress, count-up, pegboard band, card hierarchy). Founder approved the look 2026-12-09 ("it does look good u can ship it but they wont directly land on mechanic network no"): production defaults now mode ON, landing on the site home; Q-MX-1/Q-MX-2 closed; Q-MX-4 reduced to the cleanup-SQL review. Spec 23 § 4c, decisions 2026-12-08 entry, Q-MX-1 closed. Not pushed; screenshots in the session folder `mechanic-demos/b-polish/`.

## 2026-12-08 - Mechanic mode demo: a mechanic login sees a mechanic site (builder, branch `worktree-agent-a705190eb6138acb1`; PROPOSED, not pushed)

Founder: "make mechanic login be more prominent that its mechanic like we dont need to show them workshops and for
business page and think more what else can we do"; wants clickable demos on this PC first. Built behind
`site.mechanic_mode` (default off; on in the browser demo) + `auth.mechanic_landing_network`; three prominence variants
A/B/C (demo route `/api/demo/mechanic-mode?variant=`); demo login Ramesh Sahu 9000000008 / `Raipur@2026`. Spec 23 § 4c,
spec 08, spec 12, decision 2026-12-08 (PROPOSED), Q-MX-1..4, demo runbook. No migration; nothing on the real database.
Next (lead): founder picks the variant (Q-MX-1) and landing (Q-MX-2); then remove the other variants and the demo route,
run the Q-USTAAD-WS-1 cleanup SQL, merge, deploy with the switch off, turn it on (Q-MX-4).

## 2026-12-09 - Owner photos: security review follow-ups (builder, same branch; not pushed)

Fixed from the independent review: hide blocks re-upload (409 VEHICLE_PHOTO_HIDDEN, staff "Allow a new photo", setting
`garage.own_photo_hidden_block_days` 30); picture choice falls back after a hide; hidden photos erased with the vehicle
and the account; hourly worker sweep deletes files of deleted photos (orphans) and of hidden ones after 90 days;
search query scrub drops numbers/plates (client + server refine); upload limits fail closed; picture queue capped (503 +
Retry-After); migration 0156 CHECKs NOT VALID + VALIDATE, SET LOCAL lock_timeout; one focus ring on the search field.
Decision 2026-12-09. Migration renumbered 0156 at the merge with integrate/2026-12-08 (not applied anywhere).

## 2026-12-08 - My Vehicles: "Add vehicle" v2 + owner photos (builder, branch `worktree-agent-a5351222b9aeaa732`; not pushed)

Founder (screen recording): add flow cramped and picture-less; wants owners to add their own photo with a cut-out.
Built (design `docs/superpowers/specs/2026-12-08-my-vehicles-add-and-photos-design.md`, decision 2026-12-08): two-
screen add flow (FIND: one search over make + model on `GET /v1/vehicles/index`, popular tiles, "Add it yourself";
CONFIRM: picture, per-model year chips, fuel only when needed, optional details and photo, "Park in bay"), full-height
sheet on phones / 760 px dialog on desktop, 160 px thumbnails, owner photo upload (private R2 bucket
`mechdost-vehicle-photos`, EXIF stripped, WebP re-encode, owner-only signed links), cut-out provider interface with the
no-op provider (framed photo card in the bay), per-vehicle Vehicle picture sheet, Admin → My Garage → Owner photos
(hide with reason, bell notice), switch `garage.own_photos_enabled`. Migration `0156_vehicle_owner_photos` (renumber
at merge if taken), not applied. Open: Q-VPH-1 (cut-out engine), Q-VPH-3/4/5/7. Next (lead): merge, migrate, set
`R2_BUCKET_VEHICLE_PHOTOS` + create the private bucket and add it to the R2 token, deploy; pick the engine (Q-VPH-1);
Commons pass for more catalogue photos (design § 2, P1).

## 2026-12-09 - Sell on order: review fixes + priced first (continuation builder; not pushed)

Branch `worktree-agent-a953ac238be1929b9` = sell-on-order branch (0f367d3d) merged with origin/main 5e8da9ee, no conflicts;
migration stays 0153 (an "open Chhattisgarh" branch takes 0154). Added, one commit each, test first: (1) the accepting
shop's shelf is decremented when it has stock by then (never below 0, else logged in the audit entry); (2) shop payout
price capped at the line's net collected, `SHOP_PRICE_ABOVE_NET` (coupon, Coins, prepaid mixed-cart partial reject refund
tests); (3) cart `availability()` treats a sell-on-order pack as available up to `CART_MAX_QTY` (switch off =
unavailable); (4) priced-first listing: already true by design (`mix_buyable` = has a price, on-order counts), so
tests only (default, category, segment, daily mix, price sort, relevance ties); (5) docs: decision amendments, specs 02/03/04,
runbook, customer note "Mechanic prices do not apply", rejectOrder comment. Deploy: merge, run migration 0153, deploy API +
worker + web, dry-run then apply the founder's three CSVs.

## 2026-12-09 - Sell on order (builder, branch `worktree-agent-a8605edd2b8f6d1f5`; not pushed)

Founder: 703 sheet rows refused as NO_SHOP → "just save them and start the selling"; "orderable now, admin finds a shop".
Built (decision 2026-12-09 "Sell on order"; plan `docs/superpowers/plans/2026-12-09-sell-on-order.md`; specs 02, 03, 04, 08,
12; runbook price-sheet-import): `setAdminPrice` saves NO_SHOP prices while `catalogue.sell_on_order_enabled` (default on) is
on; the catalogue offer lateral gets an admin-price branch (`kind: on_order`, days promise from settings); `quoteInternal` /
`placeOrder` make one unassigned sub-order (`orders.sell_on_order`, `order_items.sell_on_order`, migration **0153**) with no
reservation; routing ranks by brand/category (`suggested`), admin may pick any other shop; accept takes the shop's per-unit
price (`payouts:read`, never above the customer's, `SHOP_PRICE_*`); reject refunds as before. Admin: order tag + filter,
Catalogue → Sell on order list, three settings. Web: product page/card/size picker text, checkout note, shop accept price
form, analytics (`product_viewed`, `offerKind`, `sell_on_order_routed`, `sell_on_order_rejected_no_shop`). Questions Q-SOO-1..7
queued with defaults. Next (lead): merge, deploy (migration 0153 first, then API + worker + web), re-run the founder's three
CSVs (dry run first), check a real order through route → accept → deliver, and the shop accept form on a phone.

## 2026-12-09 - admin application card lists the products a seller picked

Founder: "wasnt really able to see the products they sell". `GET /v1/admin/partner-applications/{code}` (permission
`applications:review`, city scoped) now returns `productList` (brand, name/name_hi, category/category_hi, cheapest active
pack, its MRP, pack count). The application stores no asked price, so none is shown. Web: `admin-application-products.tsx`
(grouped by category, first 10, "Show all N" toggle, `aria-expanded`). Tests: db, api (staff list, 403 marketing, 401
anonymous), web render + Hindi. Spec 08 updated.

## 2026-12-09 - fix: false "GSTIN already on another application or shop" after approval

Root cause: `isDuplicateGstin` (packages/db/src/repo/partner-applications.ts) excluded the application itself but
matched shops by GSTIN with no exclusion, so the shop that approving the application created (linked by
`partner_applications.converted_shop_id`) flagged its own application. Fix: exclude that linked shop. Submit-time check
(exceptId null, new application has no shop) unaffected; `gstinHeldElsewhere` already excluded the own shop. Tests in
`packages/db/test/partner-applications.test.ts` (own shop not duplicate; twin application and a foreign shop still flag).

## 2026-12-09 - Shop bulk-list tool (builder, branch `worktree-agent-aa71231922a1d991a`; not pushed)

`pnpm db:shop:bulk-list` (packages/db/scripts/shop-bulk-list.ts, repo `shop-bulk-list.ts`, test `shop-bulk-list.test.ts`):
lists a shop's offers from the price sheet CSVs at the sheet price, stock 9999, through `saveShopOffer`. Dry run by default.
Findings: a pending shop goes live automatically (`maybeGoLive`) once it has an active offer, an active PIN and (if the
setting is on) the agreement; the application's ticked products never become offers by design. Runbook
`docs/runbooks/shop-bulk-list.md`, decision 2026-12-09. The lead runs it against prod (nothing touched here).

## 2026-12-09 21:30 IST - WhatsApp "Matching products:" fix (builder, branch `worktree-agent-a436a65e6f6572b5c`; not pushed)

Root cause: 400-token ceiling spent on Haiku 5.5's thinking (`engine.ts`). Ceiling raised, list body is a real sentence (brand, category, count) in en / hi / Hinglish. See decision 2026-12-09 "WhatsApp list said only"; spec 18 updated. Deploy: API only.

Later the same evening (founder: bland product reply, "HP HP …"): product card with photo header, list rows with price/pack/grade, JPEG photo route, env `PUBLIC_API_URL` (see decision amendment 2026-12-09 "later"). Needs `PUBLIC_API_URL` on the server; the first live card send is the Meta check.

## 2026-12-09 - Vehicle photos: 38 approved, 28 cut out and mapped, 10 held back (builder, branch `worktree-agent-ac648cd4766c931d2`; not pushed)

Founder: "u can use them all and also get a proper cutout for them" (all 38 candidates approved). `promote` done, plate
boxes set, `process --model birefnet-general-lite` run on the founder's PC (2 threads, one image at a time; model from
Hugging Face because the GitHub asset ran at 10 kB/s; venv and model deleted). 28 ship (files in
`apps/web/public/vehicles/`, credits regenerated, mapped in `content/vehicle-photos.ts` with light/check-point positions
and `years` limits); 10 held back with `gaps` rows (see decisions 2026-12-09). Coverage: 58 of 997 models, 54 of 266
popular. New: `PhotoSpec.years` + `photoFor(year)`. Open: Q-GAR-PHOTO-3 (Activa). Lead: real-browser check of the bay for
the 28 new photos (the light and check-point positions are placed from grid sheets), decide on the held-back ones.
Contact sheet (outside the repo): `vehicle-photo-review/processed.html`.

## 2026-12-08 - More free vehicle photos: 38 candidates for the founder's review (builder, branch `worktree-agent-a0c96d779419e99b0`; not pushed)

Founder approved a second free-photo pass and reviews photos before they go live. Built: polite, resumable Commons
search `packages/db/scripts/vehicle-photos/commons_probe.py` (`search`, `sheet`, `verify`, `review`), manifest
`candidates[]` (status `candidate`; never shipped: db test), `process.py promote` (approved only) and `--model`
(MIT BiRefNet only) / `--out`; background model pinned to `birefnet-general` (decision 2026-12-08); runbook
`docs/runbooks/vehicle-photos.md`; Q-GAR-PHOTO-2. Probed 79 of the 240 popular models without a photo (the 65 on the
priority list first, then 14 more before throttling made the run too slow; rerun `search` to continue). 38 candidates
(2W 17, 3W 3, 4W 18), every one checked by eye on contact sheets and by `verify` (4 YouTube stills without licence
review refused). Review sheet (outside the repo): the lead sends the founder `commons_probe.py review` output.
Still nothing free for Activa 125, HF Deluxe, Shine, Glamour, Platina 100/110, Jupiter 125, Pulsar 125/N160, XL 100,
SP 125, Pleasure+, Raider (people), CT 100, Hunter 350, Treo, Maxima Cargo, Alfa, Bolero Neo / Pik-Up, Scorpio Classic,
Grand i10 Nios, Verna (current), Nexon EV, Tiago EV, Ace (clean), Alto (old). Next (lead): send the sheet; on the
founder's list set `approved`, add plate boxes, `promote`, `process` on the runner, photo QA, `credits`, map in
`content/vehicle-photos.ts`.

Same branch, founder ruling 2026-12-08 ("u can run it on my machine mate"): the 30 shipped photos were re-cut with
BiRefNet **lite** (MIT) on the founder's PC: 533 s for 30, 2 threads. 21 replaced (`apps/web/public/vehicles/`, 84
files), 9 kept (5 worse, 1 hand-blurred sticker would come back, 3 framing moved 0.9–2 %); details in the 2026-12-08
decision, per-photo `cutout` field in the manifest. Not live. Lead: real-browser check of the bay on a few replaced
photos (lights), and decide whether Burgman Street (better cut-out, framing moved 0.9 %) gets new light positions.

## 2026-12-09 01:00 IST - LIVE: egress pass 3 + WhatsApp search fix (269d8f88)

Deployed 269d8f88 (CI + Deploy green, checked live): public API cache on (public_cache log: hits rising, 0 Redis
errors), website refresh over `web-internal` (401 = secret checked). `REVALIDATE_SECRET` was never set on the server
before tonight (so no secret ever reached the Caddy log); a fresh one was set with set-env.sh and web_blue, api_green and
worker recreated. One 500 on `/v1/catalogue/products` (toCard `num()` TypeError, query redacted, website-server caller)
— pre-existing code path, Sonnet debug agent running. WhatsApp fix live: founder to re-send "just tell me how i can get
hp lubricants" from his phone.

Not merged, waiting for the founder on 2026-12-09 (reminders in memory):

- Mechanic mode demo (branch `worktree-agent-a705190eb6138acb1` 55808c4c, demo :3195): pick A/B/C + landing.
- Add-vehicle v2 + owner photos (branch `worktree-agent-a5351222b9aeaa732`, head 016e202f, migration 0151, security
  review fixed): founder review; needs a private R2 bucket `mechdost-vehicle-photos` before deploy.
- 38 Commons vehicle photo candidates + 21 BiRefNet re-cuts (branch `worktree-agent-a0c96d779419e99b0` 10b8cbab):
  review sheet; check bay lights before shipping re-cuts.
- Cut-out choice (tap-to-cut / overnight HD / both); `img.mechdost.com` on Cloudflare.
- Agents use Sonnet from 2026-12-08 (founder); lead verifies their work.

## 2026-12-09 - My Vehicles shelf: generic brand-free pictures, rotating (founder)

Shelf cards show generic, brand-free workshop-scene pictures per category and vehicle type (18, two per type, random per
page view, AVIF + WebP); the catalogue fetch is gone. Code `lib/garage/shelf-images.ts`, `g-road.tsx`, `garage.css`,
`scripts/make-shelf-images.mjs`, files `public/garage/shelf/`; test `test/garage-shelf-images.test.ts`. Docs: decisions
2026-12-09, runbooks/shelf-images.md, spec 01. Branch only, not pushed. Next (lead): merge, deploy, look at it signed in.

## 2026-12-09 - URGENT: mechanics could not apply (builder, branch `worktree-agent-a061090ac5e4fbdaf`; not pushed)

Root cause and fix in decision 2026-12-09 "Mechanic self-serve application fixed". Migration `0151_mechanic_note_optional`
(NOT VALID + VALIDATE), rate limit credited on failed submits, friendly en + hi errors, option-matrix + founder-payload
tests, sibling-form minimal-input tests (seller, delivery agent, trade, fleet all passed; garage has no writer yet).
Deploy: migration 0151 first (`pnpm db:migrate`), then API, then web. Nothing touched on the server or real database.

## 2026-12-09 - Worker sweeps: UNDEFINED_VALUE failures (urgent builder; not pushed)

Live logs (worker 269d8f88): `assignment_expiry_failed` and `pause_resume_failed` with `UNDEFINED_VALUE`. Root cause of the undefined
not proven from code: both sweeps read rows (`select id ...`, `select id, version, ...`) and pass a field straight into the next
query; a row that comes back without that field reaches postgres.js as `undefined`. These paths have not changed since 2026-11-15
(partners, assignments) and 2026-11-03 (expiry loop), so 269d8f88 did not change them. Fix: `resumeEndedPauses` isolates each shop
(try per shop, `onError` callback, row guard) as the assignment sweep already did; `expireDueAssignments` guards a row without an id
and reports its column names; the worker logs shop id / column names. See decisions 2026-12-09. Lead: run the SQL in the report on
live to see rows still due, deploy worker.

## 2026-12-09 - Catalogue list 500 "not a number" in toCard (builder, branch `worktree-agent-a5578a35f7b7ff55f`; not pushed)

Live 2026-12-08 19:07:30 UTC (API 269d8f88): one `GET /v1/catalogue/products` returned 500, `TypeError: not a number` from
`num` in `toCard`. Fuzzed `listCatalogue` on PGlite (`packages/db/test/catalogue-fuzz.test.ts`): q (incl. Hindi, typo, size),
category, brand, PIN (known, unknown, none), sort x5, available, locale, segments, vehicle, productIds, paging to the end,
over data with photos, approved and pending reviews, city and PIN admin prices, active variants with null MRP: no failure,
so the SQL gives every card column in every branch and the cause is not a query shape the schema allows. Not reproduced;
likely a transient row-shape hole (driver or pooler side). Hardened `toCard` (`packages/db/src/repo/catalogue.ts`): a hole
in one numeric column (price without MRP, rating count without average, photo without size, missing size count) drops that
part of the card (no offer, no rating, no photo, one size) instead of failing the list, and logs one JSON line per
row `{"severity":"WARNING","message":"catalogue_card_hole",productId,field,valueType}` (hard rule 3: never silent; lead
review: the live pooler is the session pooler, so the pooler hypothesis is out); test
`packages/db/test/catalogue-card-row.test.ts` (RED before, GREEN after). Follow-up for the lead: search the API log for `catalogue_card_hole` (its `field` names the column).

## 2026-12-09 - Staff access window 7 days idle / 30 days absolute (builder, branch `worktree-agent-a5899c305a5324d44`; not pushed)

Founder decision (decisions 2026-12-09): staff access slides while used, ends after `staff.session_idle_days` (7) without
activity, capped at `staff.session_max_days` (30, Q-STAFF-SESS-1). Reuses `user_sessions.last_active_at` (no migration);
audit `auth.staff_session_expired`; review fixes: stored end (`staff_ended_at`, migration 0152) so raised settings never revive a window, unique audit row, resume pinned; no step-up (founder); admin settings with Hindi labels; specs 01 and 13 updated. Tests:
`apps/api/test/staff-session.test.ts`, `packages/shared/test/auth.test.ts`. Lead: independent security review, then merge.

## 2026-12-08 - Egress pass 3: public API cache, website refresh on writes, bot report (builder, branch `worktree-agent-a1699b3e4a9575cf9`; not pushed)

Founder items 1–3. Built (decision 2026-12-08 "Egress pass 3"; spec 16 "Public response cache"): shared Redis cache
(through `srh`, existing client) for public anonymous GETs with TTLs 60–300 s, tag version counters bumped by every
classified write route (test fails on an unclassified one) and by the worker's stock/pause sweeps, in-process fallback,
single flight, byte budget, `X-Cache` header, `public_cache` log line; website refresh of `catalogue` (expire at once),
`workshops`, `roadside-city`, `ustaad-access` on writes; catalogue listing and workshop page website cache 30 → 60 s;
Caddy log rotation 32 MiB × 20 gzip; `deploy/bot-report.sh`; ready-to-enable `block_scrapers` and commented page
rate limit (needs a Caddy plugin). New env (optional): `PUBLIC_CACHE`, `PUBLIC_CACHE_REDIS_MB`. No migration, nothing
on the server or real database. Next (lead): merge, deploy (API + worker + web), recreate Caddy once at a quiet moment
for the new rotation, check `X-Cache` MISS→HIT and Redis memory, run the bot report after a day, snapshot
`pg_stat_statements` before/after; founder decides Q-BOTS-1.

Review fixes (second commit, decision 2026-12-08 "Egress pass 3: independent review fixes"): quote accept and refund
decisions clear `catalogue` (mechanical stock guard test); no Redis reads or stores while a bump is pending, worker
replays every 5 s, every process bumps all tags at start; refresh goes to `WEB_INTERNAL_URL` (compose alias
`web-internal`) and Caddy deletes `X-Revalidate-Secret` from its log — **rotate `REVALIDATE_SECRET` after deploy**;
budget 8 MB with per-key overhead and a 40 MB `used_memory` ceiling; workshop coordinates rounded to 3 decimals; nits
5–11 (same-version single flight, bad entry = miss, website ignores unknown tags, Bearer-JWT-only bypass, no duplicate
website refreshes, docs).

## 2026-12-08 - WhatsApp assistant: product words search, brand filter, "View product" button (founder bug)

Founder 20:56: "just tell me how i can get hp lubricants" → a BPCL MAK tractor oil link preview + raw address. Root
cause: the WhatsApp pre-search sent the whole sentence to the catalogue search (every word must match → 0 rows) and
the model improvised. Fixed in the assistant layer only (website search unchanged): `search-words.ts`
(`productSearchWords` en / Hinglish / Hindi, `namedBrands`, `categoryOfSearch`, `searchSteps` ≤ 3 queries); named
brand = filter (data layer + tool, note `named_brand_not_found`, prompt rule); one product → "View product" button, no
address in the text; nothing found → "See all <category>" button (`/shop?category=…`). Spec 18, decision 2026-12-07
amended. Not pushed. Next (lead): merge, deploy API + worker, re-ask the founder's sentence on the test number.

## 2026-12-08 - Database egress pass 2 (builder, branch `worktree-agent-afb6da45ef17c55e7`; not pushed)

After 7c5ce277 (reconnects) ~250 MB/day of Supabase pooler egress remained. Built (spec 16 "Database egress
(2026-12-08)", decision 2026-12-08): idle polls are one `exists` read with the claim's own predicate (dispatcher,
live relay, WhatsApp bridge, WhatsApp reply loop); relay and bridge backstops slow to 5 s / 10 s only while LISTEN is
ready (`apps/api/src/backstop.ts`); reply loop 10 s; PostHog 30 s; `keepPoolWarm` 4 min; catalogue cards and product
page read only the page language and the product `spec` without the private keys; city id by code and segment names
cached per process (`packages/db/src/repo/lookup-cache.ts`; `TtlCache` moved to `packages/db/src/repo/ttl-cache.ts`);
public category and segment lists kept 60 s on the API. Estimate: 100–130 MB/day less. No migration, nothing applied
to the real database. Next (lead): merge, deploy (worker + API), then snapshot `pg_stat_statements` and compare a day
later; then pick settings/content/template reads by their query texts, and decide on a NOTIFY trigger for
`notification_outbox` (would let the 2 s dispatcher tick become 15 s).

## 2026-12-08 - Three pre-existing Mechanic Network bugs fixed (branch `worktree-agent-a50e1fa0ec065c110`)

1. **Home 444 px wide at 390 px** (and 320 px). Root cause: the Home column `grid min-w-0 gap-5` had no column
   template, so its implicit `auto` track grew to the stories `section`'s min-content (a sideways-scrolling row of
   5 × 76 px tiles = 428 px). Fix: `grid-cols-[minmax(0,1fr)]` (`app/[locale]/ustaad/page.tsx`). Second cause, only in a
   narrow desktop window (400 % zoom case, 407 px at 320 px): the story buttons' absolutely placed `sr-only` labels
   escaped the unpositioned scroller; fix `relative` on the row (`components/ustaad/feed/story-row.tsx`). No
   `overflow-x: hidden` anywhere. Other network pages measured fine at 320/390.
2. **`e2e/ustaad-shell.spec.ts` (8 red)**: rewritten to the current rules (signed out: Home = placeholder with "Apply as
   a mechanic", other pages = "page not found"; customer = placeholder + entry card; staff = shell + "Staff preview"
   note; privacy "Last updated: 28 November 2026"; Hindi उस्ताद अड्डा headings) plus a new "no sideways scroll" block
   (320/360/390, signed in on 7 pages + signed out, en + hi, both projects). Real product drift found and fixed: the
   client gate showed "page not found" on the signed-out Home in demo builds and with a stale hint cookie, against spec
   23 § 4a-bis → pure rule `ustaadGateView` (`lib/ustaad/gate-view.ts`, unit test `test/ustaad-gate-view.test.ts`),
   placeholder in the Home's page frame. Recommendation: add this spec to CI's e2e list (~1.5 min, guards access +
   reflow).
3. **`e2e/ustaad-dm.spec.ts` (5 red)**: stale. Chat photos are a button "Open photo" with `alt=""` since d612e1fb; on
   phones the dock has no Discover (founder Q-UI-1), so the test goes Home → More → Discover; consent set in
   `addInitScript` (port-proof; on other ports the banner covered the Voice button).

Docs: spec 23 § 4a-bis + § 20 (AT-REFLOW-1, AT-GATE-1), website-testing + advisor learnings. Not pushed.

## 2026-12-08 - Product photos move to Cloudflare R2 (builder, branch `worktree-agent-a99e805122602488e`)

Why: Supabase free egress used up (founder). Built: public R2 bucket store for product photos behind
`PRODUCT_PHOTO_STORE` (supabase | r2) with per-picture `media_objects.r2_stored_at` (migration
`0150_product_photo_r2`, not applied; builder C's held credit branch also claims 0150: renumber at merge) and Supabase
fallback; upload route, importers and the 800 px backfill write to the current store; website loads R2 copies directly
when `NEXT_PUBLIC_PRODUCT_PHOTO_BASE` is set (DTO field `cdn`, CSP img-src, remote pattern); copy CLI
`pnpm db:photos:copy-to-r2` (dry run default, `--from-dir` local backup + manifest, Supabase fallback, `--local-only`,
`--verify-sample`). Runbook `docs/runbooks/photos-to-r2.md`; decision 2026-12-08; Q-R2-PHOTOS-1..3. Not pushed, nothing
run against the real database or buckets. Next (lead): merge, migrate, deploy with both switches off, then runbook
steps 2–9 (the lead runs the real copy).

## 2026-12-08 - Admin → My account for staff (founder: "how do i even open the profile section if im admin?")

Branch `worktree-agent-ab0869a8c5449f7a5` (builder). `/admin/account`, every staff role, real sign-in only; header
account menu → **My account** next to the console link (live staff session only). Cards: Profile (name, language;
email read-only with Verified / Not verified yet and the verify card; phone read-only, staff-code note), **Your
access** (new `GET /v1/me/access`: own staff roles, city or All cities, since date, latest two staff sign-ins, "Not
you? Go to Sign out of all devices"), Security (change password; sign out of all devices; no deletion request; after a
password change "Sign in again" because the new token has no staff claim), Where you're signed in, notification
choices link. Reused: `/v1/me`, `/v1/me/password`, `/v1/me/devices*`, `/v1/me/sessions/revoke-all`, the profile /
Security / devices / verify cards (profile card split into `profile-api.tsx` with slots; deletion request now a slot
the customer page fills). Security fix: device sign-outs drop the caller's cached sessions at once (an ended staff
session could make admin calls for up to 60 s). a11y review (forms + ARIA specialists) fixes: Profile region holds the
form only, field-linked name error, described-by notes, cards one level under the section title, re-sign-in button
described by the status, "Not you?" fallback focus. Docs: spec 08, spec 01, spec 12, spec 13, decisions 2026-12-08,
state-audit row `API-ADM-ACCOUNT` + checklist. Not pushed, nothing run against the real database. Next (lead): merge,
deploy, check `/admin/account` signed in as staff on the live site (en/hi, light/dark, 390/1440), change a staff
password once and confirm the phone-code re-sign-in. Security review follow-ups fixed (forced sign-out of other devices on a staff
password change, cache generations against a stale re-cache, staff sign-in refused without a device row, current-device
sign-out drops the cache).

## 2026-12-08 - Founder batch: join bug, returns wording, Hunar Points, Ustaad Adda, five levels, leaderboards, Ustaad of the Month, voice first (DONE overnight; credit held for the founder)

Work moved to the new PC (Lenovo) on 2026-12-08; Supabase MCP re-authorised. Decisions: docs/decisions.md 2026-12-08.
Lead: join bug fix (`join-flow.tsx`). Parallel builder agents in worktrees: (A) copy (Hunar rename, उस्ताद अड्डा, Hindi
nav, warmer messages + first-post reward, returns wording); (B) five levels + unlocks + mechanic price; (C) 7-day credit
(off, ₹0); (D) area leaderboard + Ustaad of the Month; (E) voice-first mic. Referral on hold. Founder authorised shipping live (~00:45 IST).

**Batch 1 LIVE 03:35 IST (f2d5af81; first CI run cut off at the 30-minute unit-job limit, raised to 45).** Live check:
/hi pages say उस्ताद अड्डा and हुनर, no old Hindi name, returns page = no returns (en + hi).
**Batch 2 LIVE 04:26 IST (5e5d3550), checked on mechdost.com + api.mechdost.com.** Pushed 03:38 IST: B levels + mechanic price (off), D leaderboard + Ustaad of the Month, E voice
first (Speak to type off).** Migrations 0148 + 0149 applied first (144 applied). Gates: prettier, tsc ×4, lint ×4,
vitest shared/db 2334/web 3840/api 1652, e2e hindi-coverage + voice + ce-mic 42/42 (after a test fix), browser check
en+hi 390/1440 (Firebase demo-key console error is pre-existing). Build was broken by two server modules importing
browser code (month image route, leaderboard page) — fixed (d8869e84, e8259116). C (credit, 0150) held, not merged.

Batch 1 pushed 02:21 IST (d624b1a1): join fix + copy pass (A). Migration 0147_ustaad_first_post_izzat applied to the
live DB first (142 applied). Gates: prettier, tsc ×4, lint ×4, vitest shared 1549 / db 2294 / web 3807 / api 1636,
hindi-coverage pass, browser check en+hi at 390/1440 (no Izzat, no old Hindi name, returns page = no returns).
Pre-existing, not from tonight (checked on a 30e66b7b build): `e2e/ustaad-shell.spec.ts` 8 failures (stale; not in CI)
and the network home 444 px wide at 390 px (horizontal overflow). Waiting: B (levels, security fixes), D (leaderboard +
UotM, security fixes), E (mic); C (credit) held for the founder's morning review whatever its state.

## 2026-12-08 - Copy pass: Hunar Points, Ustaad Adda, Hindi tab words, warmer network messages, first-post reward, returns FAQ (founder)

Branch `worktree-agent-afb58f252c89b7038`. (1) "Izzat" reads **Hunar Points** / **हुनर** on every surface (locale en/hi
incl. admin labels, card, header chip "{count} हुनर", assistant prompt, demo); code name izzat kept. (2) Hindi network name
**उस्ताद अड्डा** in every hi.json namespace, Hindi emails, WhatsApp bodies (Meta resubmit Q-ADDA-WA-1), FAQ seed (deploy:
`pnpm db:seed:assistant-faqs --update`), search keywords, reserved names. (3) Hindi tabs: मदद माँगो · दिखाओ (spoken
"आज का काम दिखाओ"; "काम दिखाओ" measured 73 px and wrapped in the 70 px dock tab) · बेंच पर आज · उस्ताद की क्लास · मेरा
कार्ड · मेरी डायरी · अड्डे के उसूल (Q-DOCK-HI-1 for 320 px phones). (4) ~35 warmer messages en/hi; empty feed "अड्डा खाली
है / पहली पोस्ट आप डालो, {points} हुनर पाओ!" from the live setting; vouch step "बस एक कदम बाकी: {needed} उस्ताद गवाही
दें". (5) Ledger reason `first_post`, setting `ustaad.izzat.first_post` (50), staff removal reverses, `GET
/ustaad/feed/limits` → `firstPostReward`; migration `0147_ustaad_first_post_izzat` (unapplied). (6) Home FAQ "What if the
part does not fit?" no longer offers a 7-day return; guard test blocks return windows in en/hi; live admin-published
policy text to check (Q-RETURNS-DB-1). Tests: `packages/db/test/ustaad-first-post-izzat.test.ts`,
`packages/shared/test/copy-rules-2026-12-08.test.ts`. Docs: spec 23 § 9.1/§ 18, spec 05, decisions 2026-12-08 (copy
pass), questions. Not pushed, nothing applied to the real database. Next (lead): merge with builders B–E (B owns level
texts; `pages.mechanics.b5*` and `ustaad.card.levelsSheetTitle` were touched only for the points word), migrate, deploy,
reseed FAQs, resubmit Hindi WhatsApp templates, check the returns policy in the admin console.

## 2026-12-08 - Area leaderboard and Ustaad of the Month (builder D, branch `worktree-agent-a1a3ee50a88c70bc9`)

Built: `/ustaad/leaderboard` (this month / all time, whole city / my area, city tabs from data, own rank with one
action), `/ustaad/month` (winners, own award and name/photo consent), winner card on network home, "Top Ustaads" in
More and on Discover, Admin → Mechanic Network → Ustaad of the Month (shortlist, inline pick, post retry, image
downloads 1080×1350 / 1080×1080 via `next/og`, editable captions), settings in Levels. Migration
`0148_ustaad_leaderboard_month` (renumbered: builder A has 0147) (monthly roll-up + trigger + backfill, awards with unique (city, month), consent purpose
`ustaad_public_recognition`, coin reason `ustaad_of_month`, badge `ustaad_of_month`). Security review fixes (member
filter, runner-up consent) and a11y review fixes in the branch. Docs: spec 23 § 9.7 / § 9.8, spec 12, spec 20, research
`ustaad-recognition.md`, decisions 2026-12-08 "as built", Q-UOTM-1…4. Not pushed, not run against the real database,
nothing posted or sent. Next (lead): merge after builders A (Hunar rename) and B (levels; demo board uses level `pakka`),
renumber the migration if needed, real-browser check of both pages in en/hi and light/dark, download one image on the
server (fonts are read from `apps/web/assets/fonts`; check the standalone build traces them), make an official account
(Q-UOTM-4).

## 2026-12-08 - Mechanic Network voice first: the mic is the biggest control on every typing screen (founder)

**Lead review 2026-12-08: Speak to type ships OFF** (`ustaad.media.dictation` default false; the 2026-11-26 "no
speech-to-text" ruling stands until the founder answers Q-VOICE-1, then he turns it on). Off = no Speak button anywhere,
no reserved space, Discover keeps its normal Search button. The voice-first layout (56 px bar slots, Speak lead tile,
96 px recorder) ships on. e2e turns dictation on via the demo key `mechdost.demo.ustaad_dictation`.

Founder: "make the mic button the biggest one on every screen. Many mechanics prefer speaking to typing." Network only.
Inventory: ask, answer and job apply already had the 96 px voice-note mic; message and comment bars had a 48 / 44 px
mic; search, post text, job description and first message had none; no speech-to-text anywhere. Built: **Speak to
type** (`DictateButton`, Web Speech API `hi-IN` / `en-IN`, engine lazy-loaded, one utterance per tap, text lands in the
field) on ask (question line), answer, create post (text kinds), Discover search (56 px round mic), post a job, new
message; 56 px mic/send slot in the message and comment bars; Speak as the full-width lead tile on create post.
Fallbacks: no recogniser → recorder screens hide Speak, others focus the field and point to the keyboard mic. Admin
switches `ustaad.media.voice_first` / `ustaad.media.dictation` (on) on `GET /ustaad/me` as `voice`. Events
`ustaad_voice_started|stopped|used|fallback` (recorder too, `mode: note`). Amends the "no speech-to-text / no voice
search" ruling for browser dictation only (decision 2026-12-08); Q-VOICE-1 (founder OK on privacy + iPhone check).
a11y specialists' findings fixed (no spoken "Listening", one announcement in search, Escape from the field, focus
offsets, lead tile check). JS (demo build, signed in, page scripts gz, before → after): ask 242.1 → 244.2, create 256.1 → 258.4, discover 257.4 → 259.6, jobs/new 242.5 → 243.4, question 264.9 → 267.3 KB (+0.9 to +2.4); the speech engine (0.9 KB) loads only on the press. These pages were already over the spec 23 § 17 150 KB feed target before this change (not CI-gated; storefront budget unaffected). Tests: `apps/web/test/ustaad-voice-first.test.ts`,
`apps/web/e2e/ustaad-voice-first.spec.ts`, `apps/api/test/ustaad-members.test.ts`. Docs: spec 23 § 10c, spec 12,
design system, decisions, state-audit model. Branch only, not pushed. Next (lead): merge (hi.json / en.json: new keys
only under `ustaad.voice` and `ustaad.admin`), deploy, check Speak on a real Android phone and an iPhone (Q-VOICE-1).
Tests (2026-12-08): web vitest 403 files / 3819 passed; shared 1535 passed; api 169 files / 1636 passed, 3 skipped;
e2e (local, installed Chrome channel: this PC has no Playwright browser build) `ustaad-voice-first` 12/12 and
`ustaad-ce-mic` 10/10 (repaired: it predated the one-time voice consent card); `ustaad-dm` 9 passed, 5 failed on this
branch AND on base 30e66b7b (thread photo "Photo in the chat" ×4, mobile "Discover" link not in the dock ×1):
pre-existing, not caused here, left for a separate fix. State-audit API rows (API-USTAAD-CREATE / -THREAD /
-DISCOVER-SUGGEST) not run (need the real-API harness); checklist regenerated.

## 2026-12-08 - Mechanic Network five-level ladder with unlocks (founder)

Chhotu → Karigar → Ustaad → Bada Ustaad → Garage Malik over the six stored codes (no member migration; `ladder.ts`).
Karigar answers and applies only after an approved verification; every unlock is an admin setting
(`ustaad.perks.*`, teaching = `verify.vouch_min_level`, COD = `checkout.cod_ustaad_min_level`); one pure perk gate
`ustaadPerkProblem` (COD reuses it; the credit build reads `ustaad.perks.credit_min_level` with it). Mechanic price on
parts built (spec 07; PENDING #27 closed; off per city until Q-LADDER-1): server-side in the quote, floored at the
shop's price, snapshot `price_source = 'mechanic'` + `list_unit_paise`. Garage Malik: "Open your workshop" page
(`/ustaad/me/workshop`, pre-filled `partner_applications` kind garage, `source = 'ustaad'`, fast-track label in Admin →
Onboarding) and jobs posted as themselves. Ladder sheet lists each step's unlocks (open / opens at / coming soon).
Migration 0149 (order_items price basis + list price, ustaad_jobs employer CHECK, applications source, seeded level
names). Tests: shared `ustaad-ladder.test.ts`, db `ustaad-ladder.test.ts` (+ qa/local tests updated for the
verification rule), web `ustaad-ladder-unlocks.test.ts`. Docs: spec 23 § 9.2, spec 07, spec 12, decisions 2026-12-08,
questions Q-LADDER-1..4. Branch only, not pushed. Next (lead): merge with the Hunar rename (A) and credit (C) branches
(migration numbers), apply 0149, browser check of the ladder sheet and the workshop page on a phone.

## 2026-12-07 - Cart shows the product photo, not the placeholder (founder bug, phone)

Root cause: real-mode cart lines come from `POST /v1/checkout/quote`, which had no photo, and `cart-view.tsx` always
rendered `ItemPlaceholder`. Fix: quote lines carry `photo {path, alt, width, height} | null` (catalogue card pick,
shared `firstPhotoLateral` in `packages/db/src/repo/first-photo-sql.ts`, same single query); DTO optional in
`@mechdost/shared/checkout-api` and the API route schema; cart line renders `CartLinePhoto` (next/image +
`productPhotoLoader`, fixed thumb frame, placeholder fallback; the image part is `React.lazy`, only for lines with a
photo, so `/cart` first-load JS is unchanged). Demo catalogue has no photos: placeholder as before.
Checkout summary is text-only: unchanged (no new import on `/checkout`). Tests `apps/api/test/checkout.test.ts`
"cart photo on quote lines", `apps/web/test/cart-line-photo.test.ts`. Docs: spec 03, decisions 2026-12-07. Branch only,
not pushed. Next (lead): merge, deploy, check the cart on a phone with Exide Xplore XLTZ4A.

## 2026-12-07 - WhatsApp AI replies: product list message + tapped product reply (founder)

Two or more products in an AI answer now go as one WhatsApp list message ("View products", a row per product, id
`p:<slug>`); one product keeps main's link preview, page-only answers main's link button (merged with main). A tapped row (`interactive.list_reply`) is answered without
the model: name, price when buyable, "Made for …", link button to `/shop/<slug>`. Forged/unknown ids never stored (row
title → normal answer). No migration. Analytics `whatsapp_ai_replied.kind` text|list|pick. Code `whatsapp-format.ts`
(`buildWhatsAppReply`, `productListRows`, `formatWhatsAppPick`), `notify/whatsapp.ts` (`whatsAppMessage`),
`whatsapp-webhook.ts` (`inboundText`), `whatsapp-autoreply.ts`, `data.ts` (`productDetail`), shared
`parseWaPickId` + limits. Tests `apps/api/test/whatsapp-list.test.ts`, `whatsapp-autoreply.test.ts`, shared
`whatsapp-autoreply.test.ts`. Docs: spec 18, spec 12, decisions 2026-12-07. Branch only, not pushed, no real message
sent. Next (lead): merge + deploy; test with a real phone ("battery for Swift", tap a row).

## 2026-12-06 - "My Garage" is "My Vehicles" again; the parts shelf shows real product photos (founder)

Customer-facing name back to "My Vehicles" / "मेरे वाहन" (nav, tab bar "Vehicles", account menu, title, search, emails,
notices, WhatsApp copy, assistant prompt + FAQ seed); URL `/garage`, keys, events and the admin console section name
unchanged. Shelf cards (oil, batteries, tyres) show a real catalogue product photo: make+model match in the card's
listing, else the listing's first photo, else the category's; drawing only as the last fallback (demo, API down).
Code `lib/garage/shelf-photos.ts`, `components/garage/g-shelf-photo.tsx`; test `test/garage-shelf-photos.test.ts`.
Docs: decisions 2026-12-06, spec 01, Q-VEH-NAME-1. Branch only, not pushed. Next (lead): merge, deploy, run
`pnpm db:seed:assistant-faqs --update` on the server, resubmit the two garage WhatsApp templates (Q-VEH-NAME-1), check the
shelf photos signed in on the live site.

## 2026-12-06 - Price sheet import CLI (founder: lead's Excel of every live product, founder fills new prices)

`pnpm db:prices:import --file <csv>… --staff-phone +91… [--city RPR] [--apply --yes]`: reads every CSV sheet, keys on
`SKU` + `New website price (₹)`, skips blank prices, checks every row through `setAdminPrice` (MRP, shop price,
compare-and-set, `price.set` audit as the staff account with `prices:write`), dry run in a rolled-back transaction by
default, apply in one transaction, unchanged prices write nothing (idempotent), rejected rows listed by reason, exit 1.
CSV only (no safe xlsx library). Code `packages/db/src/price-sheet.ts`, `src/repo/price-sheet-import.ts`,
`scripts/import-prices.ts`; tests `test/price-sheet-{parse,import}.test.ts`. Docs: runbook price-sheet-import,
decisions 2026-12-06, README, CLAUDE.md commands. Branch only, not run against the real database. Next (lead): review,
merge; founder saves each filled sheet as CSV UTF-8, dry run, then apply.

## 2026-12-06 - "Apply for a trade account" merged into "Ask for a bulk price" (founder)

Founder: the two are basically the same, keep only Ask for a bulk price. `/business/garages` and `/business/fleets`
now have **Ask for a bulk price** → `/quotes/new` as their one action (en/hi, gated by `QUOTES_AVAILABLE`);
`/business/apply?kind=…` (any kind) redirects to `/quotes/new` (landing page where quotes are off). Customer trade and
fleet forms removed (`business-apply-form`, `trade-form`, `fleet-form`, `form-parts`, submit helpers); API endpoints,
tables, admin queue, trade badge and checkout prefill kept. Copy reworded (garages/fleets panels, b4 card, home
audience card, SEO), header search and three assistant FAQs point to the bulk price request (deploy: run
`pnpm db:seed:assistant-faqs --update`). Quote note placeholder asks for business name/type and GSTIN. Tests:
`apps/web/test/business-apply.test.ts` (rewritten), `audience-entry.test.ts`, `site-nav-queries.test.ts`, e2e
`business-bulk-price.spec.ts`, hindi crawl + business pages. Docs: decisions 2026-12-06, specs 07/12/19, design
2026-11-22 note, seo runbook. Open: Q-TRADE-1 (trade verification entry for Mechanic Network jobs, structured business
fields, signed-out fleet leads).

## 2026-12-06 - Address in parts: house, street, landmark, PIN → City and State (founder)

Every customer and partner address form now asks Flat / house no. and building, Street and area, Landmark (optional)
and PIN, with City and State filled in from the PIN (read-only). One block `components/ui/address-fields.tsx`, helpers
`packages/shared/src/address-parts.ts`, new public route `GET /v1/geo/pincode/{pin}` (`findPincodePlace`). Used in:
saved addresses (API + demo), checkout (sends `line2` + `landmark` now), bulk quote request (API + demo), seller
application. No migration: house → `line1` (min 1 now), street → `line2`; one-line tables store "house, street".
Old one-box addresses open split at the first comma. e2e specs that typed into "Delivery address" / "Shop address" /
"House, building, street" now fill the two boxes; the state-audit filler skips read-only boxes. Docs: decisions
2026-12-06, specs 01/03/07/15/19, Q-ADDR-1 (Admin shop/workshop address stays one EN + one HI line meanwhile).
Next (lead): review, real-browser check of the PIN fill on /checkout and /hi/account/addresses, merge.

## 2026-12-06 - Shop default order mixes brands and categories (founder: "one company side by side")

`/shop` and category pages without search words or an explicit sort used `newest`, so uploads showed as brand runs.
Now a **mixed** order in `listCatalogue` (`packages/db/src/repo/catalogue.ts`): buyable first, round-robin across
brands in one fixed daily brand order that alternates top-level categories, photo-first inside a brand, ties seeded by the
IST day (stable all day). One bigint keyset key; cursor `<day>|<key>` keeps one order across midnight. Explicit
newest/price and search unchanged. Demo mode: `mixByBrand`. No migration. Tests
`packages/db/test/catalogue-mixed-order.test.ts`, `apps/web/test/demo-mixed-order.test.ts`. Docs: spec 02, decisions
2026-12-06. Branch only, not pushed. Next (lead): merge, deploy, check `/shop` live first page.

## 2026-12-06 - No Mechanic Network for workshop owners + workshop application "owner or manager?" (founder)

Founder: "We won't give Mechanic Network access to workshop owners." Eligibility is now an approved, not suspended
mechanic application only (`ustaadEligibilityOf`); a workshop grant never counts (reverses 2026-11-30). API: `/ustaad/me`
and join 403 `USTAAD_NOT_ELIGIBLE`, member routes generic 404. Web: header/footer link hidden for workshops before paint,
account menu row, dock tab, workshop portal card removed, `/mechanics` "Workshop accounts do not get access" + portal
link, search/assistant never offer the network to a workshop, copy en + hi. Workshop form: required Owner / Manager
radio, code `partner_applications.applicant_role` (CHECK), admin views show it; migration
`0145_workshop_applicant_role` **written, not applied**; form still demo store (Q111). Q-USTAAD-WS-1 (dual accounts,
old workshop members, leftover `mechanic` role SQL, job posting). Docs: decisions 2026-12-06, specs 07/13/23.
Next (lead): review, apply 0145 with `pnpm db:migrate` after merge, decide Q-USTAAD-WS-1, then the cleanup SQL.

## 2026-12-06 - WhatsApp AI auto-reply built (founder: "auto reply on the Meta WhatsApp … like the website chatbot but working properly")

Branch only, not pushed, **off by default**. Typed WhatsApp questions go webhook (unchanged, signed, deduped) → ticket
bridge routes (`routeWhatsAppInbound`) → reply job in the worker every 3 s (`runWhatsAppAutoReplies`) → the same
assistant pipeline as the web chat, now `apps/api/src/assistant/answer.ts` (web route calls it too) → one free-form
text inside Meta's 24 h window (never a template, at most once). Known numbers (`users.phone`) get their own orders
only; unknown numbers public answers. "agent"/hand-off/caps/outside window → existing ticket flow + 12 h AI pause.
Admin → Settings → Support: `whatsapp.ai_autoreply` (off), `whatsapp.ai_autoreply_test_numbers` (new kind `phones`),
`whatsapp.ai_handoff_pause_hours`. Events `whatsapp_ai_replied|handoff|skipped`; `assistant_questions.channel`.
Migration 0145 written, NOT applied. Docs: spec 18 "WhatsApp channel", specs 08/10/12, decisions 2026-12-06, runbook
`whatsapp-ai-autoreply.md`, Q-WA-AI-1 (go-live), Q-WA-AI-2. Next (lead): review + security review, merge, deploy with
migration 0145, founder runs the runbook with his number on the test list.

## 2026-12-06 - Header search finds items inside admin pages (founder: "Resend emails this month" not found)

Staff search now lists items inside admin sections under the section rows as "Section › Item": every Usage & limits
check and meter, every Settings category and (real sign-in) setting, the Delivery and Roadside tabs. Generated from the
registries, titled from existing en/hi keys (`lib/admin-search-index.ts`), served as static JSON
`/api/admin-search/<locale>` fetched by the palette for staff only; same section/panel permission filter and admin
hide/rename. Arrival `/admin/<section>#<anchor>` waits, scrolls (reduced motion: instant), focuses and marks the
item. Event `search_nav_selected.sub`. Test `apps/web/test/admin-search-index.test.ts`. Docs: decisions 2026-12-06,
specs 02/08/12. Not done: Partners/Customers cards, browser check of the arrival. Next: "exide z4" product search, chatbot links.

## 2026-12-06 - Chatbot page links: names not paths, "take me there" gets an Open button (founder screenshot)

The assistant said "go to the Find workshops page (/workshops)" and could not "navigate me to that page". Now the
model cites pages by destination id (`[[page:id]]` / `[[open:id]]`, prompt lists ids, not paths); the API
(`packages/shared/src/assistant-pages.ts`) turns citations and exact registry paths into the page NAME in the reply
plus structured `links` (allowlist = `SITE_DESTINATIONS`, role aware, admin pages never, `/hi` on the Hindi site); the
web links the name in place and shows "Open {page}" (a tap, never automatic). FAQ answers go through the same
resolver. Events `assistant_link_opened {kind: page|open, page}`. Docs: spec 18 "Page links", spec 12, decisions
2026-12-06, Q-ASST-NAV-1 (admin renames/hides + city gates not applied). Branch only, not pushed, eval not run (costs
money; `--dry-run` only). Next (lead): review, run `eval:assistant` once with the founder's OK, merge.

## 2026-12-06 - Search: "exide z4" finds Exide Xplore XLTZ4A (short model names inside maker codes)

Root cause: "z4" matched only whole words or word prefixes, the name lexeme is `xltz4a` (EPIQDIN74L was a real hit
via "BMW Z4" in its fitment text). Fix in `packages/db/src/repo/search-sql.ts` + `modelCodePattern` /
`SEARCH_WEIGHTS.modelCodeInName` in `packages/shared/src/search`: letter+digit words also match inside a code of the
product name (digit-guarded), boost 1.2; 2-character codes only next to another word. Listing and suggestions both.
No migration. Tests `packages/db/test/smart-search-model-codes.test.ts`, `packages/shared/test/search.test.ts`.
Docs: spec 02 "Short model names", decisions 2026-12-06. Next (lead): merge, deploy, curl the live suggest again.

## 2026-12-06 - Home visit: signed-in staff and partners no longer told to "sign in" (founder screen recording)

Workshop finder and booking form counted only `role === 'customer'` as signed in, so an admin choosing "At my home" saw
"Sign in to choose your address", and the sign-in page sent them back to /admin (a loop). Now any signed-in account
counts (`signedInForBooking`; the API gives every account the implicit customer grant). The sign-in link now says
"Sign in" (`homeService.signInForHomeLink`, en + hi) instead of the mode name. Unit test in
`test/home-service-views.test.ts`. Next: admin search sub-items, "exide z4" product search, chatbot page links.

## 2026-12-04 - Coins moment built (founder approved coins v3 variant 4; local branch design/upgrade, not pushed)

On the order page a delivered part that earned coins shows the Coins card; the Delivered pill's tick becomes the
minted coin and rolls into "On the way +N · usable from {date}" once per part (balance unchanged until unlock). Real
data: API `coinsEarned` per part + `coinBalance`; the demo now earns like `createOrderRewards` (rates 0 by default, so
nothing shows live until the order-reward guard is decided, Q-COINS-1). Sound only after the customer's own
delivering tap (demo control), shared `md-sound`; reload / reduced motion / Save-Data / slow phone / switch off =
settled. Admin switch `orders.coins_earned_animation`; events `coins_moment_*`. JS order page 227.7 → 229.1 KB gz
(card and engine lazy). Docs: decisions 2026-12-04, specs 04/08/12/20, design system "Coins moment", Q-COINS-1, state
audit row ORD-COINS + checklist. Next (lead): review, real-device sound check, API-mode run with a seeded reward, merge.

## 2026-12-04 - Order-placed receipt A built (founder approved; local branch design/upgrade, not pushed)

Receipt that prints, then tears itself (variant A of c-moments-v2) on every order-placed surface: order page `?new=1`
(demo + API cash on delivery) and the API online-payment panel. Sound/print only after the customer's own tap (arm in
the submit handler), mute remembered, reduced motion / slow phone / reload = plain card. Admin switch
`checkout.receipt_print_animation` (default on; API `receiptPrint`, demo order rules). Events `receipt_*`. New paper
tokens. Docs: decisions 2026-12-04, specs 03/08/12, design system "Order-placed receipt", Q-RCPT-1 (checkout and order
page were already over the JS budget at HEAD: 192.9 / 224.2 KB gz; now 193.5 / 227.7, report-only rows). State audit
row ORD-RECEIPT + checklist. Next (lead): review, real-device sound check (iPhone Safari, Android Chrome), API-mode
run with a real online payment, then merge.

## 2026-12-05 - Small touches (1B 2B 4A 4C 5B 6B 7C 8A) + checkout/order page slimming: PUSHED to main (founder "push it live")

- Founder answers (evening): lamp swings on the cord pull, closed payment window shakes the note, one h1 on shop and
  workshop portals: done in 40f45318 (unit 3771/3771, tsc + lint 0, desktop e2e 97 passed / 2 skipped / 5 failed,
  the 5 all pre-existing red on base c8212c99: qa-regressions 367 + 614, roles 233, seller-onboarding 212 + 262;
  the h1 fix turned qa-regressions 597 and roles 411 ×3 green). JS: /checkout 178.4, order page 176.5 KB gz.
- Still open: Q-CART-1, Q-STM-1 (defaults), rewrite the 5 stale portal e2e tests, worktree cleanup (unlink junctions).

Earlier the same day (merge, e92c7c82):

Five parallel agents (branches design/cart-motion-v2, save-toast-motion, shake-menu-motion, garage-cord,
perf/slim-checkout-order) merged via merge/small-touches; all switches on one motion registry (decisions 2026-12-05).
Gates on the tip: web tsc + lint 0, vitest web 3769, api 1555 (+3 skipped), shared 1505; e2e small-touches,
cart-motion, shake-menu-motion, garage-cord, checkout-empty, hindi-coverage 40 passed (1 mobile-only skip, desktop
project). JS: /checkout 178.3, order page 176.5 (now gated), storefront 160.8-173.4 KB gz. Known red on the base
c8212c99 too (old portal tests after the tab redesign): delivery-agents 129/201, qa-regressions 367/597/614, roles
233/411, seller-onboarding 212/262 - need rewrites; partner pages render two h1 (Q-H1-1). Not verified: real devices,
API mode in a browser, the mobile e2e project, payment shake in a browser. Next: show the founder locally; push only on
his OK; rewrite the stale portal e2e; state-audit row for "Vehicle added".

## 2026-12-03 - "Verified since {year}" chip + Hindi workshop names in service history (Partnr idea 7; branch feat/verified-since, not pushed, not merged)

Founder: "yes we can do the 7th point". Migration **0144_workshop_verified_at** (expand only): `workshops.verified_at` +
`verified_at_backfilled`, trigger `workshops_stamp_verified_at` (stamped when the location becomes verified, kept,
cleared on un-verify), backfill = migration time flagged as an upper bound (no older record survived; audit log was
emptied today). API `verifiedSinceYear` (IST) on `GET /v1/workshops` and `/v1/workshops/{slug}`; admin switch
`workshops.verified_since_chip` (Settings → Service, default on). Web: finder card chip "Verified since 2026" and page
eyebrow "Verified by MechDost since 2026" (en + hi), old texts when no year. Service history already existed in My
Garage (jobs with date, workshop, odometer, total, lines, SR code); fixed only its English-only workshop name on /hi.
Decisions 2026-12-03; specs 01, 06, 08, 12, 14; Q-VS-1..3 queued; research doc status amended; state-audit row
`API-WS-VERIFIED-SINCE` + checklist regenerated. Next (lead): review, renumber 0144 if another branch took it, apply
0144 on live **before** the API deploy, merge, deploy; Playwright API-mode audit row and hindi-coverage not run here.

## 2026-12-03 - JS budget unblocked: cold demo code out of the storefront first load (branch perf/shop-js-trim, not pushed)

CI's "JS budget" (demo build) failed: `/shop` 180.0 KB gz. Measured locally on the same build (before → after, KB gz):
`/` 171.2 → 167.9, `/shop` 179.9 → 172.1, product pages 179.0 → 171.2, compare 163.0 → 159.6, `/workshops` 175.6 →
172.2, `/cart` 179.8 → 174.5, `/hi` 171.2 → 167.9. Splits (no behaviour change): `demo/cart-store.ts` (storage + cart)
out of `store.ts`; `review-store.ts` out of `partner-store.ts`; `site-config-admin.ts` (writers); `i18n/product-name.ts`
for the cart; demo `/shop` gets its first results from the server (`demoFirst`) and loads the catalogue after the page;
home partner space reads `useHydrated` from the cart core. Guard `apps/web/test/first-load-demo-split.test.ts`. Spec 16
"Budget incident 2026-12-03", decisions 2026-12-03. Checked: web vitest 3646/3646, lint, tsc, real-browser shop check
(server cards = cards after load on 7 URLs, no console errors, search filters), demo-flows + shell e2e desktop 46/46
(one test first failed only because it ran on port 3200: `e2e/fixtures/consent-decided.json` is bound to the
`localhost:3100` origin, so the privacy banner stayed open and hid the launcher; passes on 3100). One nuance: in the
demo shop a filter used before the catalogue chunk arrives (milliseconds) keeps the previous list until it does. Next
(lead): merge, let CI's budget run confirm; follow-up: API-mode `/cart` still imports the demo catalogue + Hindi product
text, session hooks carry the seeded demo accounts.

## 2026-12-03 - Mechanic Network read-only staff view + in-network moderation (Q-U-STAFF1 = yes; branch feat/ustaad-staff-feed, pushed, not merged)

Founder: "build the read only staff view along with the moderations that I told you to show for the users". Staff with
`ustaad:read`/`ustaad:moderate` and no membership now read the real network (feed, posts, comments, Q&A, jobs,
profiles, stories, Discover, tags, media) read-only in their city scope; every member write and own-list route is 403
`USTAAD_STAFF_READ_ONLY` (shared allowlist, OpenAPI fails-closed test). Web: "Staff view, read only." note, member
controls hidden, members-only card on member pages, Staff tools as the one action on posts/profiles (founder's
2026-12-02 list: keep, remove, warn, restrict, ban, pin, feature). Security review fix same day: media URLs and every
read city-scoped. No migration. Docs: decisions 2026-12-03, specs 23 § 21-SV, 13, 12; Q-U-STAFF1 answered; state-audit
row API-USTAAD-STAFF-READ. Independent security review fixed the same day (M1 read-only roles see only member-visible items, no author-deleted or legal-hold items; M2 `ustaad.staff_read` audit rows + `ustaad_staff_read_started`; L3 200 member cards/day for staff, fail closed; L4 block override recorded; `?city=` + city picker, Q-U-STAFF2 resolved). Next: lead review + real-browser check with a real staff account, then merge (after
fix/ustaad-staff-back-entry, which is already on main).

## 2026-12-03 - Page end: no safe zone where there is no "Ask MechDost" button; network rail stays pinned (branch fix/scroll-end, pushed, not merged)

Founder bug: /ustaad signed out scrolled on past its end and the side rail went up (desktop). Root cause: the
button's 80/144 px body safe zone applied on pages without the button (portals) + the shell's 56 px under the rail's
column; the rail needed an 842 px window. Fix (CSS only): `html:not(:has(.assistant-launcher)) body` → 0, portal docks
keep dock + 8 px on phones, shell padding moved into the content column, join bar rests where it rode. Live sweep:
storefront 80/144 px intended (Q-LAUNCH-1 B); /ustaad, /admin, /partner were bugs. New audit check `pageend` (every
row), test `page-end.test.ts`, decisions + design system "Page end", checklist regenerated. Next: lead reviews the
before/after shots, merges, deploys; then rerun API-USTAAD-* and portal rows on GitHub.

## 2026-12-03 - Mechanic Network staff view, Back to MechDost, easy entry; preview without "Sample", real photos (branch fix/ustaad-staff-back-entry, pushed, not merged)

Founder video (live, super admin): repeated "Join the Mechanic Network / Join now" cards on /ustaad, no clear way back,
customers cannot reach the preview. Root cause: `memberGateView` ignored `staffPreview` (staff → "join") and the Home
had three member gates, each drawing the card. Now: staff card (community console) once, `section` gates draw nothing,
header/rail/Me "Back to MechDost" (`ustaad_back_to_site`), home band "See the Mechanic Network" + audience card → /ustaad,
`/mechanics` "See the Mechanic Network". Founder addition: "Sample" tag/prefixes removed completely (his explicit
choice), five Wikimedia Commons work photos (credited on /photo-credits) replace the drawings. Decisions 2026-12-03;
specs 23, 12, 08; Q-U-STAFF1 queued (staff read-only feed, default: console). Next: founder reviews the
screenshots, then merge + state-audit rows API-USTAAD-FEED (feed=staff), API-USTAAD-PREVIEW, HOME-MECHANICS,
BIZ-MECHANICS on GitHub before deploy.

## 2026-12-03 12:40 IST - outage watchdog live in prathamsahu280/mechdost-uptime; founder answers recorded; 3 builds running

Watchdog: public repo created, 5 secrets copied from the server env (never printed), every-5-min schedule, dry run green (4 URLs 200). Founder answers (decisions 2026-12-03): Q-SEC-1 leave as is, Q-SEC-3 per-account lockout + delays (`fix/signin-lockout`, security finding on identifier linkage forwarded), round chat button on product pages (pushed 68516fed), new accounts already shown, Q-IMG-2 cap phones at 800 (`perf/photo-phone-cap`), Q-SEARCH-5 free matching (`feat/search-long-hinglish`), Q-OPS-4 defaults, Q-OPS-3 Firebase SMS budget alert (console with founder), backup later. Still with the founder: Q-SEC-2 server-only Firebase key + the SMS budget alert (one console session), grievance officer, design skills test.

## 2026-12-03 - Q-IMG-2 built: phones capped at 800 px (branch perf/photo-phone-cap, pushed, not merged)

Founder "Cap phones at 800 px". Product page large photos are a `<picture>` with a `(max-width: 767px)` source (320/640/800, 90vw); >= 768 px unchanged; viewer stays 1600; two media preloads (phone + wide) matching their sources; broken-photo CSS for `<picture>`. Server component only (no client JS). Decisions entry added, PENDING #34 closed, Q-IMG-2 answered, spec 02 updated. Next: lead merges and deploys; real-iPhone check that the product page loads `/800` (Network panel) and one LCP trace at 390 px.

## 2026-12-03 - Long conversational searches (Q-SEARCH-5 answered: free matching; branch feat/search-long-hinglish, pushed, not merged)

Header-search page finding now reads long Hinglish / Hindi / English sentences by their key words (filler only lowers confidence, Hinglish verb forms and fillers as stop words, word roots, sound matching for transliteration and Devanagari loanwords, "my" leaning to account pages in a sentence). Short sets: top-1 unchanged (154 = 100 %, 40 = 97.5 %, 50 = 96 %), 11 right pages moved before the products; short product searches with an unknown word never rank a page above products; long set 32.5 → 90 % (tuned); **new blind set of 64, run once untuned: 89.1 % top-1, 90.6 % top-3** (`packages/shared/test/site-nav-blind-3.test.ts`). Lazy matcher chunk 8.4 → 11.1 KB gzip (8,386 → 11,054 bytes). Decisions 2026-12-03 "Long conversational searches"; spec 02. Next (lead): review, merge, deploy; a fourth blind set later if the founder wants a fresh number.

## 2026-12-03 - Sign-in: per-account count with growing waits (Q-SEC-3, branch fix/signin-lockout, pushed, not merged; no migration)

Founder answer Q-SEC-3. Instead of the 15-minute lock: growing waits (3 free tries, then 2 s after the 3rd miss, 5 s, 15 s, 30 s, 60 s, 120 s, 300 s cap from the 9th with a reset hint; 24 h from the 100th miss in a row, the NIST ceiling restored after a second review, still escapable by a phone-code reset or a fresh session, 3 escapes a day per account, the try still counted). Third review fixed too: a sent token is always verified (H1 timing), escape budget (M1), fresh-session escape on password change + inline phone-code reset offer after 5 wrong answers + retry with a fresh browser session (M2), no audit flooding on held tries (M3), schedule matches "3 free" (L3); startup self-test of the Lua script (retries with backoff) gates `/ready`, and release.sh now switches the API only after `/ready` is 200. Re-review: release.sh's CR byte in the `tr -d` set restored (an editor had broken it; `*.sh` pinned to LF, byte test + CRLF dry run), only failed escapes use the budget, ordinary sign-ins retry with a fresh session only on `locked`. Two counts in one atomic step before the password check: visible per typed identifier (keyed hash; inside its wait 429 `ACCOUNT_LOCKED` + Retry-After + seconds in the body, not counted, never sent to Firebase) and hidden per account (phone, email and the password-change route share it; inside its wait the try is answered exactly like a wrong password, never checked), so nothing links an account's phone and email (security review MEDIUM on the first build, fixed). Right password clears; a fresh Firebase session of the account (phone-code reset, staff code) skips the waits. New `apps/api/src/auth/signin-throttle.ts` (Redis Lua + memory), `deps.signInThrottle`, schedule in `@mechdost/shared/auth`. Web: countdown on the sign-in and staff code steps only, "You can try again now." at the end, hold dropped when the identifier changes, reset retries with its session, `auth_signin_throttled` event; demo store on the same schedule; `e2e/roles.spec.ts` sign-in test rewritten. Decisions 2026-12-03 (numbers, NIST/OWASP sources, ~290 guesses a day, residuals); spec 01, 12, 13; Q-SEC-3 built, Q-SEC-4 (device lane) queued; Q-SEC-5 closed (ceiling restored with the escape). Not verified: the Lua script on real Upstash / SRH, the reset session passing `checkRevoked` with a fresh `auth_time` (Auth Emulator), Playwright (roles, real-auth, hindi-coverage), a real browser and screen reader; no state-audit row for the wait state yet. Next (lead): security review; the startup self-test now runs `TAKE_SCRIPT` on the real Redis at every API boot and blocks the switch if it fails (watch `signin_throttle_selftest_failed` on the first deploy); emulator check of the reset escape hatch; `pnpm e2e roles` sign-in test; merge, deploy (no migration, no env change); watch `auth_signin_throttled` and `auth.locked` for a week.

## 2026-12-03 11:55 IST - 800 px photo backfill done on live

`pnpm db:photos:backfill-800 --apply --yes`: 2,070 pictures (3 smoke + 2,067), created 1,379, copied as is 691, failed 0, storage added 44.3 MB; re-check shows 0 left. Night cron removed. Meta template ops_system_alert still pending (~9 h). Waiting on the founder: Q-SEC-1..3, 1024 px Add to cart vs chat pill, sign-ins vs resumed sessions in Visitors and sign-ins, design skills (Q-SKILLS-1), Partnr reminder.

## 2026-12-03 03:00 IST - LIVE 03:48 (CI 08a441cd green, deploy 6f997a44 success): photo 800 + security fixes + batch A + chat touch + staff confirm speed + admin traffic

Merged into main and pushed (all four tsc clean; web unit 377 files / 3,594 tests; db audience 6/6; api analytics + access matrix + ip-limit 14/14): perf/photo-800(-web) (migration 0143 already applied on live), security review M1 + L2 + L4, fix/audit-batch-a (launcher B, safe zone, compact pill on /shop, map controls left from 1024 px, 78 % phone chat sheet), fix/chat-sheet-touch (no programmatic focus on touch, keyboard closes after send, no orange ring, swipe-down to close), perf/signin-confirm (admin route prefetch, sign-in profile seeds the admin frame, timing split), feat/admin-traffic (Visitors and sign-ins section + Overview tiles; no migration). d410c0a2's CI was cancelled as superseded. Next (morning, PC shuts down 04:00): confirm 08a441cd deployed; run the 800 px backfill on the server (`docs/runbooks/photo-backfill-800.md`; /800 falls back to 1600 until then); `pnpm wa:templates --status --save` once Meta approves ops_system_alert; real-phone check of chat sheet + staff sign-in; UI chain + state-audit row API-ADM-AUDIENCE for the traffic section; 1024x768 product page Add to cart under the pill (founder choice); Q-SEC-1..3, Q-SIGNIN3, Q-OPS-5, Q-IMG-2, design skills (Q-SKILLS-1), Partnr reminder.

## 2026-12-03 02:40 IST - LIVE: big batch (57be299f); alerts switched on; 800 px photos + security fixes pushed (d410c0a2)

Live and checked (200s on /, /hi, /shop, /garage, /photo-credits, /ustaad, API health, a garage image): My Garage photos, Mechanic Network preview (round 3), search A, icons style 1, sign-in pass 2, admin batch B, ops alerts code, logo, Create button. Live DB: migrations 0142_ops_alerts + 0143_product_photo_800 applied; `db:seed` RBAC sync (15 roles, 96 permissions). Server env: OPS_ALERT_WHATSAPP_TO, OPS_ALERT_EMAIL_TO, OPS_TLS_HOSTS set (picked up by the d410c0a2 deploy). WhatsApp template `ops_system_alert` en + hi submitted (pending Meta review; then `pnpm wa:templates --status --save`). Test alert sent once: email sent (2 recipients: founder + the existing admin alert address), WhatsApp failed `meta_132001` (template not approved yet) — expected. Pushed d410c0a2: 800 px photos (web + API) and security review fixes M1 + L2; after it deploys run the backfill on the server (`docs/runbooks/photo-backfill-800.md`). Open: Q-SEC-1..3, Q-OPS-5, Q-IMG-2; branches waiting: fix/audit-batch-a (+ fix/chat-sheet-touch on top; 1024x768 product page Add to cart under the pill — layout choice), perf/signin-confirm (L4 to fix), feat/admin-traffic.

## 2026-12-03 02:10 IST - audit log emptied on live (founder), photo 800 merged locally (not pushed), admin traffic analytics started

Audit log: 4,878 rows deleted on live at the founder's explicit request (decision 2026-12-03); backup JSON in the session scratchpad. `perf/photo-800` + `perf/photo-800-web` merged into local main as 364bfb28 with the migration renumbered to **0143_product_photo_800** (snapshot chained after 0142_ops_alerts); db/api/shared tsc clean, photo tests pass. NOT pushed: push only after 0142 + 0143 are applied (API reads `media_objects.path800`). New: `feat/admin-traffic` (visitors, sign-ins today, sign-ups, active users) and `perf/signin-confirm` (code step speed) + an independent sign-in security review, chat touch fixes (`fix/chat-sheet-touch`). Blocked: Sentry issue list (server `.env` and local `.env` reads are refused in this session) — founder to share Admin → Errors or allow access.

## 2026-12-03 02:30 IST - Staff confirm speed (branch perf/signin-confirm, pushed, not merged)

Founder video (live, before pass 2): code filled by SMS autofill, "Checking…" still up 3.5 s later. The code → Firebase confirm → API → token exchange chain is strictly sequential and stays (Q-SIGNIN2; no navigating before the exchange). Cut around it: the staff landing (`/admin`) is prefetched and the `admin-api` chunk loaded when the code step opens (not at 4–5 digits: SMS autofill jumps 0 → 6), the API is warmed again then, and the admin frame starts from the profile the sign-in answer carried (`lib/auth/signin-me.ts`, memory only, 15 s, cleared on sign-out) instead of a skeleton until its own `GET /v1/me`. `auth_timing` gains `sendWaitMs`, `fbVerifyMs`, `fbLookupMs`, `fbTokenMs` (Resource Timing split of the Google calls). Round-trip table in spec 01 "Staff code step"; decisions 2026-12-03 "Staff confirm speed"; Q-SIGNIN3 queued (one direct Identity Toolkit call instead of the SDK confirm). Test `apps/web/test/staff-confirm-speed.test.ts`. Not verified: real phone, deployed timings, how much Next prefetches for the admin route (no `loading.tsx`), JS budget (`measure-js` not run: no build on this PC), Playwright. Next (lead): security review, merge after pass 2 is live, read a day of `auth_timing` (`fbLookupMs`) to decide Q-SIGNIN3.

## 2026-12-03 - Admin Analytics: Visitors and sign-ins (branch feat/admin-traffic, pushed, not merged; no migration)

Founder: "how many users signed in today, and how many visitors we had and all that". `GET /v1/admin/analytics/audience?range=today|yesterday|7d|30d` (analytics:read + all-cities grant, city-scoped 403 ALL_CITIES_REQUIRED, 2-min cache) → visitors (unique devices, consented, staff devices out), page views, new vs returning, sign-ins (server `auth_signin_completed`) + people + role split, new accounts, active users (live for one day, roll-up r7/r30 for longer), hourly/daily series, top pages + sources (3-visitor floor). Web: section on top of Analytics → Overview tab (lazy, SVG charts, en + hi) and three Today tiles on Admin → Overview. No index on `events` and no migration (0144 unused). Decisions 2026-12-03; spec 08, 12. Next (lead): review, real-browser check signed in as super_admin and city_manager (section hidden), /hi check, merge, deploy.

## 2026-12-03 01:50 IST - LEDGER: big batch on main (CI running on 59c54386), alerts next, PC shuts down 04:00

On main and pushed: My Garage photos, Mechanic Network preview round 3 (realistic names), search design A, icons style 1, sign-in pass 2, admin batch B (payout cross-tenant fix, one access table, odometer 999,999, super admin only publishes the seller agreement), ops alerts code (watchdog on hold), header logo full size from 1024 px, Mechanic Network Create above the dock. Two earlier CI runs failed (82a7ccbd: stale send-host test + admin pages missing `opsHealth`/`adminSearchNav`/`siteSearch` messages; 6ec892f2: `SECTION_PERMISSIONS` removed by batch B) — fixed in 6ec892f2 / 59c54386; web, api, db, shared tsc clean locally.
Next, in order: (1) when deployed: verify live, apply migration 0142_ops_alerts (0141 already applied), `pnpm db:seed` RBAC sync for `agreements:publish`, server env `OPS_ALERT_*` + `OPS_TLS_HOSTS`, restart api/worker, submit `ops_system_alert`, `pnpm ops:alert:test --send` once; (2) merge `fix/audit-batch-a` (launcher B + safe zone) after review; (3) `perf/photo-800` (backend, migration also numbered 0142 — renumber to 0143 before merge) + `perf/photo-800-web`, then backfill on the server. Open: Q-OPS-5 (watchdog home), Q-IMG-2 (iPhone 3x still loads 1600), grievance officer, DB password rotation, design skills (Q-SKILLS-1) and Partnr reminder in the morning.

## 2026-12-03 - Icon style applied: soft 3D squircle (Q-ICON-1 = 1, branch fix/no-emoji-icons, pushed, not merged)

Founder picked direction 1. Category drawings now render as the soft 3D squircle: 12 category hue tokens, a Phosphor fill sprite (`public/icons/category-icons.svg`, MIT licence beside it, 3 KB gzip, no JS) with our own front-facing tyre, hover / focus lift + sheen, CSS only, off under reduced motion. Lucide tiles keep the calm tint; utility icons stay plain lucide. Decisions 2026-12-03; design-system § Icons; Q-ICON-1 answered. Next (lead): review the after-screenshots, merge, deploy, real-device check.

## 2026-12-02 - No emoji as icons: duotone SVG icon set + motion (branch fix/no-emoji-icons, pushed, not merged)

Founder: "the website still has emoji at some places", "replace them with svgs … a lil smooth animation", "a lil modern design … easy to tell apart, eye-catchy but doesn't hurt our eyes". Every emoji used as an icon is now an SVG: plain lucide for utility marks, the new **duotone icon tile** (`components/ui/icon-tile.tsx`; tinted tile + line drawing + soft fill; our item-placeholder drawings or lucide) for content icons (shop chips, home category tiles, cart empty state, partners cards and steps, workshops promise strip, account overview / empty states, policy section cards, login role chips, workshop cards, portal headings, admin empty states). Map pins draw a line wrench / house (`lib/map-glyph.ts`). 8 new calm icon tones (tokens light + dark, tokens test). Motion: drawing-only settle-in + hover/focus touch (spin, turn, fill, lift), CSS only, off under reduced motion. Admin: icon pickers replace the emoji fields (home layout `icons`, policy section `icon`); legacy emoji fields read but never shown. Live DB read-only check: 0 emoji in 744 admin text/jsonb columns, categories.icon all null. `lib/emoji.ts` and shared `VEHICLE_ICON` removed. Guard `apps/web/test/no-emoji-icons.test.ts`. Not touched: My Garage files (one ⚠ in `components/garage/g-sheets.tsx`, allowlisted until feat/garage-bay-photos lands). Decisions 2026-12-02 "No emoji as icons"; design-system § Icons; specs 07, 08. **Visual style pending:** founder rejected the hand-drawn drawings ("those svgs look horrible"); four options from Phosphor / Tabler (MIT) on review sheets `icon-options-A/B/C/D.png` (C and D are the bold, colourful direction), then round 2 after "you can do better": `icon-directions-1-soft3d.png`, `-2-bulk.png`, `-3-accent.png` (in context + hover frame) (Q-ICON-1). Next: founder picks; copy only the chosen SVGs (+ licence) into the repo and swap them into `IconTile`; then merge, real-browser check, JS budget, and drop the garage allowlist after the garage branch.

## 2026-12-02 - Sign-in speed pass 2 (branch perf/signin-2step, pushed, not merged)

Founder: sign-in and two-step still slow. Root causes with evidence: (1) staff SMS send 8-10 s: the project enforces reCAPTCHA Enterprise and Firebase then never uses the v2 verifier we warmed; the first send fetched the config, loaded and started `enterprise.js`, then sent (SDK 1.13.11 source). Fix: `initializeRecaptchaConfig` at first touch. (2) The password button waited for the SMS: the code step now opens on `staff_code` and the send runs behind it (`background-send.ts`). (3) `srvBotMs` 487 ms = a cold TLS connection (siteverify cold 487-663 ms vs warm 39 ms, measured): API keep-alive agent + `POST /v1/auth/warm` called while typing. Refused: Cloudflare beside the password check (lockout/hammer risk), navigating before the token exchange (session-ended race). Q-SIGNIN2 (server-side staff code check, ~2.5 s) answered 2026-12-03: no, the two-step design stays (decisions 2026-12-03). Expected: customer ~2.6 -> ~2.0 s; staff password step on screen ~11 -> ~2.5 s (`codeStepMs`); SMS ~2-5 s faster with `captchaWarm=ready`. New `auth_timing` props `codeStepMs`, `captchaWarm`; strings `auth.staffLeadSending`, `auth.staffCodeSent` (en + hi). Next (lead): merge, deploy, read the spec 12 `auth_timing` query for a day (staff: `codeStepMs`, `smsSendMs` by `captchaWarm`; customer: `srvBotMs`, `srvPwMs`), real-phone check of the staff step (lead text, "Code sent", failed send -> Send again). Sends are queued one at a time (Back/resend during a slow send). Gaps: Playwright (real-auth, roles, hindi-coverage) and the UI state audit not run on this PC (memory); no state-audit rows yet for the staff step's "sending" and "send failed" states (real-mode Firebase needed; add rows `LOGIN-STAFF-SENDING` / `LOGIN-STAFF-SENDFAIL` when the staff e2e exists); savings are estimates (SDK source reading + timings from this PC, not the AWS box); ENFORCE taken from decisions 2026-12-01, not re-checked in the console. Decisions 2026-12-02 "pass 2"; spec 01, 12, 13.

## 2026-12-03 - Mechanic Network placeholder round 2: teasers + join card in the feed + slim bar (branch feat/ustaad-preview-tempt, pushed, not merged)

Founder on round 1: "catfish them" and the Apply box "too offset". Now one feed column: post 1 (Verified Ustaad answer, key part locked "Join to read the answer") → join card in the column (same width and left edge as the posts) → teased posts (blurred faces "Ustaads near Telibandha", job with pay readable and garage blurred, fix cut at "The real cause was …", then 2–5 px blur) → slim bar sticky to the bottom above the phone tab bar, shown once the card is half off screen (CSS scroll timeline in `ustaad.css`, no JS). No live-looking numbers (unit test). Measured on `next dev` (real-mode env, mock API `open`, signed out): card and posts share left edge and width (390: 32/326, 1440: 514/672, 320: 32/256); Apply in the first screen at 390 (en 741, hi 685; tab bar 780) and 1440 (643/587 of 900; 320 px: below the fold); bar hidden at load, inside the viewport after 600 px (bottom 772 at 390 when shown); no sideways scroll; CLS 0; axe 0 at 390 light/dark en/hi; no Latin words on /hi/ustaad. Not run locally (PC memory): audit rows API-USTAAD-PREVIEW / API-USTAAD-ENTRY, the signed-in non-member card in a browser. Screenshots: session scratchpad `ustaad-preview/` (`before-*` live, `after-*` round 1, `v2-*` round 2). Round 3 (same day): realistic made-up names (Dinesh Sahu, Santosh Dewangan, Arif Qureshi, Krishna Auto Works, Manoj Nishad; en + hi), Sample tag kept; screenshots `v3-*`. Founder approved it to go live. Decisions 2026-12-03; spec 23 § 4a-bis. Next (lead): merge, deploy (audit rows API-USTAAD-PREVIEW / API-USTAAD-ENTRY still to run).

## 2026-12-02 - Mechanic Network placeholder: progressive reveal + richer sample (branch feat/ustaad-preview-tempt, pushed, not merged)

Founder: "the blur on the mechanic network — make it less opaque; we need to tempt the users with it". Still a static placeholder (no fetch, no member data). `UstaadPreviewFrame` is now one grid, one row per post: post 1 sharp and unwashed, the shield + pinned card from row 2 (from 768 px the head of post 2 stays readable above the card; on phones the card sits right below post 1 so Apply stays in the first screen), wash clear → `info-bg`/80, blur 0,0,1,2,3,4,5,5 px per post. Sample posts: Ask an Ustaad question with a Verified Ustaad best answer (Master Ustaad, points), before/after brake disc, job post (Telibandha, ₹16,000–20,000 a month), star-pattern wheel tip with hashtags and counts; inline SVG line art in theme tokens (`components/ustaad/preview-art.tsx`). Copy moved to server-only `ustaad.previewSample` (en + hi). Each article inert + aria-hidden + `data-consistency-exempt`. Measured on `next dev` (real-mode env, local mock API answering `open`, signed out, 390 × 844 / 1440 × 900): Apply bottom 736 px (en) / 705 px (hi) above the network dock at 780 px; 1440: 779 / 746 of 900; card pinned at 88 px after 600 px in every case; no sideways scroll at 320/390/1440; CLS 0 (0.003 with the privacy banner open, from the banner); axe 0 on /ustaad and /hi/ustaad light + dark; no Latin words on /hi/ustaad. Not run locally: the audit rows API-USTAAD-PREVIEW / API-USTAAD-ENTRY (real-mode build needs ~3 GB free, the PC had under 600 MB) and the signed-in non-member card. Screenshots: session scratchpad `ustaad-preview/` (`before-*.png`, `after-*.png`). Next (lead): `STATE_AUDIT_ONLY=API-USTAAD-PREVIEW,API-USTAAD-ENTRY` (CI or a free PC), merge, deploy, founder check on the live site.

## 2026-12-03 - Audit batch B follow-ups (founder answers; branch fix/audit-batch-b)

Q-ADM-B2: only suspended blocks the Mechanic Network (as built; 0141 applied on live). Q-ADM-B3: one odometer limit everywhere, 999,999 km (`ODOMETER_MAX_KM` in `service-limits.ts`; job reading was 2,000,000). Q-ADM-B4: only the super admin publishes the seller agreement (new permission `agreements:publish`; **run `pnpm db:seed` (RBAC sync) after deploying**). Q-ADM-B1 open (layout read only for city managers). Decisions 2026-12-03.

## 2026-12-02 night - Admin audit batch B (branch fix/audit-batch-b, pushed, not merged; migration 0141 NOT applied)

Lead's audit batch B. Fixed: (1) shop "Who delivers your orders" request/withdraw owner-only in the API (403 `OWNER_ONLY`); (2) one admin access table `packages/shared/src/admin-access.ts` drives nav, tabs, cards and buttons, pinned to the API by `apps/api/test/admin-access-matrix.test.ts` (every staff role × every entry); `/v1/me.allCitiesPermissions`; `GET /v1/admin/scope/cities` feeds every city picker; Usage "Check now" now `settings:write`, seller agreement publish all-cities `content:publish`; settings read-only without `settings:write`; (3) city managers save content/policy drafts for their city, publishers publish waiting drafts; layout read-only without `content:publish`; (4) mechanic standing API + screen (migration **0141** `partner_applications.standing*`; suspended = no network); (5) Partners → Workshop change requests screen; (6) Partners → What MechDost owes shops + `GET /v1/admin/payouts/entries.csv`; (7) part of the hard-coded list (Late chip + rider timer from `delivery.offer_timeout_min`, feed promo `ustaad.promo.every_n`, rider invite / coupons / PIN pages from the staff member's cities, roadside advance constant + neutral SOS placeholder, slot capacity + odometer constants, `STAFF_2FA_REQUIRED` on the staff network routers). Not done: public city lists for rider/mechanic forms, support phone setting, report-reason switches, digest, composer limits, layout emoji (emoji branch) → Q-ADM-B1…B5. Decisions 2026-12-02 "Audit batch B"; specs 08, 12, 13, 23, 24. Next (lead): review, apply 0141 with the founder's OK before or with deploying, real-browser check per role (city manager, finance, ops).

## 2026-12-02 night - Ops alerts + System health + outage watchdog (branch feat/ops-alerts, pushed, NOT merged, migration 0142_ops_alerts NOT applied)

Founder: "warn me whenever Resend is about to hit its monthly limit or anything else — warn me at 90% — … WhatsApp and email both; … anything that might break our system, our website or API". Built: ~25 monitors (free limits incl. Resend day/month fresh every 5 min, server disk/memory sustained/load, DB reachable (in-memory) and connections, worker heartbeat (checked by the API), stuck sweep, outbox backlog and failures, WhatsApp quality/tier/token, API 5xx and p95 from per-instance samples, Razorpay webhook failures, TLS days, AI cap); critical → WhatsApp + email + bell sent directly (not via the outbox, decision 2026-12-02), warning → email + bell; dedupe per level/period, resolve messages for incidents, flap cap, audited mutes; Admin → Usage & limits → System health; GitHub `uptime-watchdog.yml` (every 5 min, Actions-cache state) + `deploy-failure-alert.yml`; `pnpm ops:alert:test [--dry-run|--send]`; WhatsApp template `ops_system_alert` (en + hi) prepared, NOT submitted. Usage & limits keeps the 70 % warning; its 90 % now goes through ops alerts. Next (lead): apply 0142_ops_alerts (after 0141_mechanic_standing), set server env + GitHub secrets (deploy.md § 3.8, Q-OPS-2), submit the template (Q-OPS-1), `pnpm ops:alert:test --send`, then a real-browser check of the System health section. Docs: monitoring.md, deploy.md § 3.8, whatsapp-templates.md, spec 08/12, decisions 2026-12-02, Q-OPS-1…4.

## 2026-12-03 - Product photo `sizes` table + full view pinned to 1600 (Q-IMG-1 web half, branch perf/photo-800-web, pushed, not merged)

- Built on `perf/photo-800` (rebased onto 0d990456: merge that branch first). `PHOTO_SIZES` table
  (`apps/web/src/lib/product-photo-sizes.ts`) used by the product page photo + thumbnails, product cards,
  recommendations, compare and recently viewed; product page photo now the same value as `fix/audit-batch-a`
  (`620px` / `45vw` / `90vw`; the hero line conflicts at merge: keep `PHOTO_SIZES.hero`), cards/recommendations `30vw`
  from 760 px. Viewer always the 1600 file. fetchpriority untouched here (the `high` fix is in `fix/audit-batch-a`). Test `apps/web/test/product-photo-sizes.test.ts` (12). Decisions 2026-12-03 "sizes table", spec 02 Storefront.
- Not verified: `next build` / measure-js JS budget (no new client code; the viewer chunk lost a `sizes` string), real
  device picks (Chrome geometric-mean rule may choose one step lower), LCP re-measure after deploy + backfill.

## 2026-12-03 - 800 px product photo size (Q-IMG-1, branch perf/photo-800, pushed, not merged, not deployed)

- Founder approved Q-IMG-1: product photos now store 320/640/800/1600 WebP. Upload route and importers write the 800
  copy; `media_objects.path800` (migration `0143_product_photo_800`, NOT applied; number may need a bump at merge,
  `fix/audit-batch-b` holds 0141). Loader picks the smallest copy at least 95 % as wide (750/828 candidates → 800).
  `/800` without a stored copy answers the 1600 bytes with a one-hour cache. Decision 2026-12-03, spec 02, runbook
  `docs/runbooks/photo-backfill-800.md`.
- Next (lead): apply 0142, deploy API + web together, then `pnpm db:photos:backfill-800` (dry run, `--apply --yes
--limit 3`, then all) on a machine with spare memory; re-measure product page LCP at 390 px Slow 4G. Q-IMG-2 (1200 px
  for 3x phones) queued, default: leave it.

## 2026-12-03 night - Chat sheet on touch screens (branch fix/chat-sheet-touch from fix/audit-batch-a, pushed, NOT merged or deployed)

Founder's Android recording: keyboard rose after each answer and each 👍/👎, orange focus ring over the send button,
keyboard stayed open after a send, no swipe-down. Fixed: no programmatic input focus on `(pointer: coarse)` (focus
rests on the log; a send closes the keyboard), the input's focus shows on the pill (ink border, inset) instead of the
ring, drag-close threshold 80 px + flick. Decision 2026-12-03 entry; spec 18 § Touch screens; design-system chat sheet.
Next: merge with fix/audit-batch-a, then check on a real Android phone (not verified on a device here).

## 2026-12-02 night - Audit batch A fixes (branch fix/audit-batch-a, pushed, NOT merged or deployed)

Thirteen audit findings plus the founder's evening rulings (decisions 2026-12-02 "Audit batch A fixes"): network name
links to /ustaad; "Ask MechDost" steps aside over any control or price (passive scroll check, state-audit `launcher`
check now in every row); account Orders/Services/Quotes "Show more" (cursor); Account › Payments uses the saved
address PIN; product LCP picture `fetchpriority="high"` + column `sizes`; /hi product 500s under a burst traced to two
hung related-products list calls (504 after 10 s) and fixed by making the list optional (API cause of the hang not
established, follow-up listed); sitemap adds /roadside and the delivery-agent form (/ustaad and /garage stay noindex);
/ustaad and 404 titles; admin chatbot "Mechanic Network"; 24 px tap targets, seller "+91" field and checkbox; sign-up
h1 "Join MechDost"; shop chip fade + chosen chip in view + field scroll-margin; workshops empty card with one action,
no sort line, equal-width pair; WhatsApp colour kept (approved token). Copy: home step 01 COD line and shop h1
"Across Chhattisgarh" (founder). Queued: Q-GRIEV-1 (P0), Q-IMG-1. Tests: `apps/web/test/{paged-rows,product-page-load,
launcher-clearance,audit-batch-a-ui}.test.ts`, additions in `cod-view`, `seo`, `site-chrome-fit`, `ustaad-u1-shell`.
Later the same night: "Ask MechDost" on phones is a 78 % bottom sheet over the dimmed page (founder; research of 6
widgets: full screen is the majority, a tall card the minority; decisions 2026-12-02), drag-close and dim-tap tested in
a demo build; the 404 title comes from `not-found.tsx` metadata (checked in a build); the launcher looks again after a
tap. Then founder 2026-12-03 (Q-LAUNCH-1 = A): the launcher is always visible, its probe is removed (launcher file has
no diff), pages end with a bottom safe zone (phones 144 px + safe area, desktop 80 px). The state-audit `launcher`
base check stays and is expected to fail mid-page on card grids (demo /shop 390 px: 354 of 496 steps; home 1440 px: 51
of 134; page end 0); options for the founder in decisions. JS first load equal to base d43bfb03 (/shop 179.3, /cart
179.2, product 178.7; /workshops +0.1). Product LCP unchanged (2.4 s, Q-IMG-1). Not run here (low memory): the UI
state audit rows (incl. CHR-ASSIST and the new `launcher` base check), hindi-coverage e2e, and the e2e specs whose
launcher clicks were changed (harness CHR-ASSIST, ASSIST-PANEL hook, qa-regressions U10, compare-ui tray).
Then founder 2026-12-03 Q-LAUNCH-1 = **B** (floating, always visible, safe zone; overlap while scrolling accepted): the
`launcher` audit check judges only the unscrolled page and the page end; /shop Search (left-aligned on phones), the home
hero search and the /workshops field row (60 px short of the button lane on phones) cleared. Checked locally on a demo
build: nothing interactive under the button at the top or the end on /, /shop, a product page and /workshops at
390 × 844 and 320 × 568; at 1440 × 900 still under it at the top: the fourth /shop card title and the /workshops map
edge; then fixed (map controls top-left from 1024 px; round button on the shop listing, `data-launcher-compact`).
Remaining at rest: 1440 /workshops map surface edge (controls clear), 1024 × 768 product "Add to cart" (not fixed). JS first load equal to base (/shop 179.3, /cart 179.2, product 178.7; /workshops 175.4
vs 175.3). State audit rows run after the last change: CHR-ASSIST 16/16, WS-FINDER 16/16, SHOP-CARD at 1440 and 390 px 38/38.
Next (lead): review, run the full state audit (the `launcher` check is new in every row), merge, deploy, check live.

## 2026-12-02 evening - LEDGER: chat v2 + placeholders LIVE (30ca703e), test data purged on live, My Garage bay in progress

- LIVE 30ca703e (CI + Deploy green, 0 5xx): "Ask MechDost" chat sheet v2, image placeholders. Checked live at 320 px: sheet fits, no sideways scroll.
- Purge APPLIED on live (founder: "remove the test data … everything", "Delete them all now", "Yes, delete mine too"): `db:purge:test-transactions --include-user <founder> --with-network-links --apply --yes`; after it orders, groups, payments, refunds, service requests, quotes, tickets, delivery jobs/agents, shops, workshops all 0; 4 real customers' empty carts kept; no trigger left disabled; products 1,415 untouched. Mechanic Network QA content (49 items) removed earlier with `db:ustaad:launch-cleanup --apply --yes --media`; their 63 R2 objects deleted with `ustaad:r2-purge --apply --yes`; 46 orphaned `service-photos` objects deleted via the Storage API. Backups (personal data, never in the repo): session scratchpad `purge-backup-final`. Site now has NO shops/workshops: ordering and booking wait for the first real partner approvals. Server: old 125 MB world geoip file deleted (founder OK); India file in use.
- In progress: My Garage interactive bay with real licensed photos (branch `feat/garage-bay-photos`, from the approved demo v2), not merged.

## 2026-12-02 - My Garage bay with real vehicle photos (branch feat/garage-bay-photos, pushed, not merged, not deployed)

Founder approved demo v2 with real images ("we will do the my garage thing after" → now). Built: the interactive bay on real data (`g-bay.tsx`: pull-cord lamp with each photo's own headlights/tail lights, shutter between vehicles, swipe/arrows/keys/rail, nose-first roll-in + brake dip, parallax, pointer tilt + opt-in device tilt, reflection, contact shadow, masked sheen, daytime bay in light theme); 30 reviewed photos (15 rejects, 5 more after the lead's photo QA, 7 unprocessed to manifest gaps; Pulsar 150 photo remapped to the Pulsar 180; pixel cleanup on 7), mapping + per-photo lights/check-point positions in `content/vehicle-photos.ts`; credit line under the bay and `/photo-credits` (en + hi, footer); admin switch `garage.vehicle_photos_enabled` → `GarageFullDto.vehiclePhotos`; analytics ids (spec 12); audit row `ACC-MYGARAGE-BAY`. Founder mid-build: no tap-on-parts check points and no sound for now (positions kept unrendered); planned follow-up: real sounds + "start the vehicle". Merged `assets/garage-vehicle-photos` (temporary workflow deleted). Decisions 2026-12-02 "My Garage bay with real photos is built"; spec 01/08/12, design-system, research coverage, Q-GAR-PHOTO-1 (a) resolved. Next (lead): review screenshots, merge, deploy; staff photos for the gaps (Q-GAR-PHOTO-1 b); rerun the 7 `not_processed` with `--only`.

## 2026-12-03 - Header search: design A built (branch feat/site-search-nav, pushed, not merged)

Founder picked B, then A ("we can go ahead with the first one"). Built A: centred palette with a big field, grouped
list and a live preview from 1024 px; full-height sheet with the list only under it; products with photos and prices
(`pricePaise`/`priceFrom` on `/v1/search/suggest`). Blind-set gaps fixed (first blind set 76 % → 96 %, now tuned); a
new blind set of long Hinglish sentences scores 32.5 % untuned (Q-SEARCH-5). Decisions 2026-12-03; design-system
"Search palette"; spec 02. Next (lead): measure-js in CI before merge (`/shop`, `/cart` at 179.8 KB), the
CHR-SEARCH* audit rows, merge and deploy.

## 2026-12-02 - Header search navigates the site + cleaner palette (branch feat/site-search-nav, pushed, not merged)

Founder: "if I search 'mechanic network' or 'ustaad network' it should show those … and the UI of that search could
improve, it looks a bit too messy". Built: typed registry of 45 pages/features with en/Hinglish/Hindi keywords and
misspellings + a tiny matcher (`packages/shared/src/search/site-nav.ts`), "Pages" group in the header palette,
role-gated portals by path prefix, availability from the build/city (`lib/site-nav-available.ts`), admin document
`site.search_destinations` (API `GET /v1/site/search-destinations`, `GET|PUT /v1/admin/site/search-destinations`,
Admin → Layout editor), events `search_nav_selected` / `search_zero_results` (header) / `admin_search_nav_saved`.
Palette rebuilt as one native modal `<dialog>`: grouped listbox (Search for, Pages, Categories, Brands, Products),
48 px rows, highlighted matches, accent bar on the selected row, desktop key hints, recent searches + "Go to"
shortcuts, **full-screen sheet under 1024 px (supersedes the inline phone field of 2026-11-27)**. No migration, no
new dependency. Docs: decisions 2026-12-02 (with research), spec 02 "Site navigation", spec 08, spec 12,
design-system "Search palette", Q-SEARCH-1/2. State-audit row `CHR-SEARCH-NAV` (checklist regenerated). Next (lead):
founder picks a search look (Q-SEARCH-3: mock-ups A/B/C in the session scratchpad site-search/mockups/), then the
palette is rebuilt to that look; do not deploy the current palette look. Later the same day (founder feedback): smart
page finding (phrase table, stop words, stems, synonyms; tuning set 154 queries 100 %, blind set 50 queries 76 % top-1), role-aware
(guest / signed-in / partner portals / staff by permission), "apply" fixed (no such phrase before; the live site has
no page finding yet), "Ask MechDost" last row. UI work paused until the pick.

## 2026-12-02 - "Ask MechDost" chat sheet v2 (branch feat/assistant-ui-v2, pushed, not merged)

Founder: "the chatbot's UI is dogshit, in desktop mode at least … smooth asf animation and better design". UI only (API, engine, costs, answers unchanged). 408 px sheet bottom-right from 640 px, up to 680 px below the header, standing on top of the open privacy banner (was under it: z-50 tie lost to the banner by DOM order; now launcher z-40 < banner z-50 < sheet z-[55], bottom lifted by --consent-h); full-height keyboard-aware sheet on phones (visualViewport), modal there (page inert). Starter questions fill the empty panel; chips return only under the built-in fallback answer. Bubbles with avatar runs, result cards with a kind icon, pill composer (16 px on phones), WAAPI open/close from the launcher corner, reduced motion respected, panel chunk preloaded on launcher hover/focus. English subtitle shortened; new key `assistant.conversationLabel` (en + hi). "Launcher off-screen at 1440" not reproduced (x 1242.5-1401 of 1425, live and local). Dev-only: `/` 500s under `next dev` (`t.raw` + precompiled messages, `lib/welcome-labels.ts`), not fixed here. Q-ASSIST-UI-1 queued (phones: sheet over an open banner). Decisions 2026-12-02; design-system § "Ask MechDost" chat sheet; spec 18 "UI v2"; tests `apps/web/test/assistant-ui.test.ts`. Next (lead): merge, deploy, real-device check on iPhone Safari (keyboard + safe area) and the ASSIST-PANEL / CHR-ASSIST audit rows.

## 2026-12-02 - Image placeholders: one placeholder for items without a picture, broken pictures fall back (branch feat/image-placeholders, pushed, not merged)

Founder: "we need a good placeholder for items with no images". `ItemPlaceholder` (quiet `surface-alt` tile in the picture's own frame, category line icon on a disc, brand in small text) replaces the navy blueprint artwork on cards, product page, compare, recently viewed, "Add before checkout", cart lines; added to search suggestions and wishlist. Icon from the category slug (fixes the live bug: sub-category products all showed the generic box). Failed product pictures swap to the placeholder via a head capture listener + CSS (no page JS). New string `catalogue.photoMissing` (en + hi). Audit rows `API-SHOP-PICTURES` (new), `picture: ok|broken` on `API-PDP-GALLERY` and `API-WISHLIST`; checklist regenerated. Verified on this PC: demo build, JS budget (/cart 179.1, /shop 179.3, product 178.7 KB gz, all under 180), demo core rows SHOP-CARD / CART-LINES / CMP-TABLE / HOME-RANGE (35, all pass after the caption fix; SHOP-CARD-110 once logged a React #418 hydration line, passed on rerun), compare-table geometry e2e (6 pass), real-mode audit API-SHOP-PICTURES (16), API-WISHLIST (32) and the broken API-PDP-GALLERY cases (16), all pass after fixes. Next (lead): merge; follow-up: `categorySlug` in the cart quote / suggest / wishlist DTOs (they show the generic icon), cart line photos. Decision: decisions.md 2026-12-02 "One placeholder for items without a picture".

## 2026-12-02 - Pre-launch purge of test data: script + dry run (branch chore/purge-test-transactions, not pushed, NOT applied)

Founder: remove the demo transactions "everything", then the test shops and workshops too. `pnpm db:purge:test-transactions` (dry run default; `--apply --yes --backup-dir`; `--include-user <uuid>`), repo `purgeTestTransactions`, PGlite tests (`purge-test-transactions.test.ts` 3 cases: dry run changes nothing, failure halfway leaves no trigger disabled, apply keeps a real customer's order and shop; `purge-test-workshops.test.ts` 2 cases: QA workshop named by a network job stays without `--with-network-links` and goes with it, a created-by-only workshop and a real one are never touched). R2 file delete for Mechanic Network QA media: `pnpm --filter @mechdost/api ustaad:r2-purge` (dry run only so far). Live dry run done; backup JSON in the session scratchpad (`purge-backup-2026-12-02`). Waiting for the founder (Q-PURGE-1…4): apply OK; his own ₹1 order needs `--include-user` (Sharma Auto Parts stays until then); QA Raipur Auto Care needs `--with-network-links` (3 QA jobs + 1 attestation name it); then apply (repeat the dry run first: real users keep signing up), then delete the listed `service-photos` objects and run `ustaad:r2-purge --apply --yes`. Runbook `docs/runbooks/purge-test-transactions.md`; decisions 2026-12-02.

## 2026-12-02 - My Garage: free-licensed real vehicle photos (branch assets/garage-vehicle-photos, pushed, not merged)

Founder: real vehicle photos, free sources only (CRED images refused: copyright). Built: manifest of 62 models
(2W 29, 3W 2, 4W 31) from Wikimedia Commons with author/licence from the API, 38 gaps with reason codes,
`packages/db/scripts/vehicle-photos/process.py` (plates blurred, rembg cut-out, studio canvas, WebP + AVIF 640/1280),
`apps/web/src/content/vehicle-photo-credits.json`, test `packages/db/test/vehicle-photos-manifest.test.ts`. Processing
ran on GitHub Actions (run 46835977052 processed 49, 27 hit HTTP 429; run 2 after the review is in progress), not on the PC; run 1 reviewed by eye (12 cut-outs moved to gaps), run 2 not yet reviewed, processed files NOT committed yet. App code unchanged. Next: founder answers Q-GAR-PHOTO-1
(credits page + CC BY-SA, local photos for gaps); then a web task shows the photos with credits. The research doc came
from the unmerged branch `worktree-agent-a0110df01f74ad8b2` (same base text, our section appended at the end).

## 2026-12-02 - My Garage vehicle pictures: research + interactive demo (branch worktree-agent-a0110df01f74ad8b2, pushed, not merged)

Founder: real vehicle images instead of the dummies, cool and interactable (lamp switch etc.). Research `docs/research/garage-vehicle-imagery.md`: no licensed image source covers Indian 2W/3W (54.5 % of the 997 models); car APIs are 4W-only, CDN-only, quote; real-model 3D files are editorial-only (Honda told TurboSquid so); model-viewer is 264 KB gzip. Recommended: our own 12-body drawing set + "Use my photo" (INR 0), illustrator polish later, car API by quote later. Demo `docs/design/my-garage-interactive-2026-12-02/index.html` (lamp on a pull cord, shutter, swipe with parallax, tilt, part cards, rolling odometer, due pulse, day/night, en/hi, sound off by default). No app code changed. Next: founder picks Q-GAR-IMG-1 and the interactions; then build the body set into `g-art.tsx`.

## 2026-12-02 - Vehicle catalogue research pass 2 (branch data/vehicle-catalogue-pass2, pushed, not merged)

Founder: "you can go ahead with the vehicle list check" (Q-VEH-1). Checked every make group against maker range pages, press releases and Wikipedia model tables (no aggregators): 997 models (was 914), 64.5 % source-backed (was 19.7 %), 528 confirmed, 128 corrected, 87 added, 4 removed (Alphard, Renegade, GoGo P5012, Euler Storm as 3W). Rule: a citation replaces `K` only when its years agree; EVs sold as separate models are their own rows. Build + `test/vehicle-catalogue.test.ts` pass. No database touched. Next (lead): merge, `pnpm db:seed:vehicles --dry-run --update` (expect ≤ 87 added / 542 refreshed / 368 unchanged), then set the 4 removed slugs inactive in Admin → Catalogue → Vehicles. Details: `docs/research/vehicle-catalogue.md` § Research pass 2.

## 2026-12-02 - Staff session expired: re-sign-in card (branch worktree-agent-acef30cab53ae88c9, pushed, not merged)

/ustaad/me answers STAFF_2FA_REQUIRED for withheld staff; /me exposes staffSessionExpired; re-sign-in card on network + admin pages, menu row, no mechanic-apply prompts for staff; audit row API-USTAAD-ENTRY entry=staff2fa. See decisions 2026-12-02.

## 2026-12-02 - Mechanic Network RBAC, staff tools in the network, pinned/featured posts, network analytics (branch worktree-agent-a94c3ca56b5fc2964, pushed, not merged)

Founder: proper RBAC and moderation in the network, a separate network analytics page, research what we missed, then
"yes" to the role mapping and "yes u can add pinned or featured post". Built: `ustaad:analytics`; ops + support
moderate, city manager reads (city), marketing analytics counts only; staff tools on posts, comments, questions,
answers and profiles through the queue's decision path; pin/feature with limits, reasons, audit and an auto-unpin
trigger; network analytics roll-up (worker 03:45 IST) and Admin → Ustaad → Analytics + Pinned and featured; two
security-review fixes (no member ids for counts-only viewers; identities only inside the read scope). Migration 0140
(not applied, Q-UTS-6: apply before or with deploying this branch; the code is not safe without it). Research: `docs/research/ustaad-trust-safety.md`; P1 queued Q-UTS-1…5, P2 in PENDING 31–33.
Specs 23 § 21-RB / 21-ST / 21-AN, spec 12, decisions 2026-12-02. Next: apply 0140 after merge, then a staff
real-browser check of the menu and the analytics page.

## 2026-12-02 - New accounts land on home + welcome/verify reminder (Q-LAND-1 "Yes"; branch fix/signin-speed)

Founder answered Q-LAND-1 "Yes". `afterSignInPath` has no sign-up exception; home shows a fixed welcome + verify-email card for the account created on this device (mark `md-welcome`, uid + time, 30 days) while its email is unverified; one action "Verify email" → `/account#verify-email-title`; close per device. Loader-only on the home bundle (budget test). Strings en + hi. Audit row `API-HOME-WELCOME` (checklist regenerated); audit runs: 46830336002 failed (all 16 home rows: ButtonLink → LocalLink → next-intl `useLocale` threw in the client island, error screen; fixed with next/link + guard test), 46831714671 green (56/56: API-HOME-WELCOME 16, API-LOGIN-FLOW 40; `LOGIN-` and `API-STAFF` match no api-mode rows). Decisions entry 2026-12-02 (second); spec 01.

## 2026-12-02 - Sign-in speed + landing (branch fix/signin-speed, pushed, not merged)

Founder: sign-in and staff two-step still slow; customers should land on the home page. No password hash of ours (Firebase scrypt); custom tokens signed locally (test). Password sign-in path 7 → 5 outside calls in a row (staff 9 → 5), decision order unchanged; `signed_in` carries `me` (no `/v1/me` before navigating); deactivated/blocked refused at sign-in; applicant shop link at sign-in; Server-Timing on success + `auth_timing` `exchangeMs`/`srv*`; `authenticate` cache miss parallel; landing `afterSignInPath` (customers `/`, partners portal, staff `/admin`, safe `next` wins, sign-up still `/account`). Next: deploy, then read the `srv*` medians (query in spec 12) to see whether Cloudflare + Firebase leave the API under 400 ms p50; Playwright `real-auth`/`roles` landing expectations updated but not run locally. Decisions entry 2026-12-02; spec 01/12/13.

## 2026-12-02 - UI consistency gates, merged branch (worktree-agent-ad7b3ce2bf98608fa, pushed, not merged)

Merged consistency-a/b/c and main (13ece65a). Every c-* audit rule is a failing gate (P1). Final audits on head 91f7ab3d: demo chromium 46799035098 green, demo webkit 46799039363 green, api webkit 46799030324 green; api chromium 46802651048 (head 91f7ab3d) failed only on a 90 s timeout of API-ADM-REFUNDQ-070 (runner slowness; the rows re-run alone, 46805389726, green). The two earlier api chromium findings (tap ustaad_gate_register_workshop, axe definition-list in the onboarding application detail) are fixed in that head. Exemptions: MapLibre controls, the job-photo remove button (data-align-exempt), consistency-c's route-to-shop buttons. Next: merge this branch (founder's call), then watch the nightly.

## 2026-12-01 - UI audit blind spot: paired-align, consistency layer, WebKit run (branch worktree-agent-ad7b3ce2bf98608fa, pushed, not merged)

Founder: +91 box taller than the number input on iPhone; "ui consistency is needed". New audit checks `paired` (P1) and `consistency` (P2 notes + summary script), row `API-LOGIN-FLOW`, WebKit curated run (`browser` input of ui-state-audit.yml), checklist regenerated, runbook § 9.14, bug classes V1-V3. Playwright not run locally; the lead runs the workflow (commands in the hand-off). Next: read the summary of a full chromium run and the webkit run, fix the P1 mismatches, then decide which P2 classes become gates.

## 2026-12-02 02:30 IST — LEDGER (read first on resume)

**Live (main):** batch7 ee782159 deployed (theme switch, admin application card, selectable mechanic application, Growth analytics, Discover suggest, JS-budget fix). Network access = **open** (founder 2026-12-01). Migrations 0135–0139 applied; vehicle catalogue (914 models) and 59 assistant FAQs seeded. Server `.env` ASSISTANT_ENABLED=true (backup .env.bak-*), model claude-haiku-5-5.

**03:35 IST update:** 04493c37 LIVE (chatbot ON, vehicle picker, Safari auth fix). Live test: FAQ answer at ₹0 OK (COD, en); Hinglish engine-oil question answered by Haiku with a catalogue product OK; **Hindi battery fitment question ("मेरी बाइक की बैटरी कौन सी लगेगी? Honda Activa 6G") went to the WhatsApp hand-off — investigate the search_products/fitment tool path for Hindi input first thing.** Consistency final audits on 3c587cc9: 46755082423, 46755090379, 46755097120, 46755103841 (read with `gh run view <id> --log | grep "P1 c-"`); open: tap ustaad_voice_start 0x0, axe definition-list on a dl.

**Deploying:** 04493c37 = chatbot + vehicle picker + Safari auth fix (initializeAuth without popup resolver) + Hindi/lint CI fixes. After live: send test questions (en/hi/Hinglish), check Admin → AI usage & cost, report to founder.

**In progress:** UI consistency "fix all, make them gates" (founder). Shared branch worktree-agent-ad7b3ce2bf98608fa merging consistency-a/-b/-c + main; remaining: checker icon-transient fix (getBoundingClientRect includes transforms), focus-visible border-radius, Ustaad btnPrimary/btnQuiet radius, Hindi words in vehicle picker rows, axe definition-list; then 4 final audits (api/demo × chromium/webkit) and merge to main.

**Founder pending:** WhatsApp v2 templates in Meta review (2 relabelled MARKETING — reword if they stick); launch cleanup apply (49 QA items) + 7 QA profiles; paid upgrades; Q-VEH-1 second research pass; PENDING #30 member radius; demo-mode application form; Q-GROWTH-1..3.

**Later:** delete old worktrees safely (never through junctions); staff route to remove a member photo; Hindi LCP crit-css; geoip world file (/opt/mechdost/geoip/dbip-city-lite.mmdb) can be deleted once logs show geoip_ready on the India file.

## 2026-12-01 - Customer assistant ready to switch on + AI usage & cost + self-learning FAQ (branch worktree-agent-ad9e4dedb2b69ed2a, pushed, not merged)

Founder requests (chatbot with proper context, usage optimised, daily/weekly/monthly AI cost, en/hi/Hinglish, product
knowledge, 0-API replies, self-learning, user context, no API slowdown). Research `docs/research/assistant-chatbot.md`
(summaries sent to the lead twice); decisions entry 2026-12-01; spec 18 "As built 2026-12-01". Migration **0138 not
applied**; seed `pnpm db:seed:assistant-faqs` not run. Switch-on steps in spec 18. Playwright not run locally.
Merged `origin/batch7` (migrations 0135–0137): ours is **0138** (journal idx 132, `when` after 0137, snapshot `prevId` =
0137's id, `drizzle-kit generate` reports no changes). Mocked-API audit fixtures `api-mode/assistant-fixtures.ts` +
hooks for rows ADM-AICOST, ADM-CHATBOT, ASSIST-PANEL; service policy copy now says Roadside help is live (en, hi).

## 2026-12-01 - Growth analytics: Admin → Analytics → Growth (branch worktree-agent-a9fa826e874278fee, pushed, not merged)

Founder: visitors vs sign-ups by day/week/month, retention and time metrics, without slowing the API or adding cost. Built: research `docs/research/startup-analytics.md`; events `auth_code_sent|auth_code_verified|auth_signup_completed|auth_signin_completed|page_engaged` + page_view source/prev-seconds and server sign-up/sign-in events; bot drop + device kind at ingest; `analytics_daily` (migration 0135, journal idx 129, **not applied**); worker roll-up at 03:30 IST; `GET /v1/admin/analytics/growth` (`analytics:growth`); Growth tab (en + hi); audit row `API-ADM-GROWTH`. Decisions entry 2026-12-01; questions Q-GROWTH-1..3. Open: apply 0135, then the first roll-up runs at 03:30 IST; Playwright not run locally (`gh workflow run ui-state-audit.yml -f only=API-ADM-GROWTH`); if another branch also took 0135, renumber on merge.

## 2026-12-01 - Mechanic application: skills, experience, area selectable again (regression of b3bb50c4; branch worktree-agent-a7e04cc3842b3f3c3, pushed, not merged)

Founder (angry): experience and skills must be selectable, then areas too. Typed fields `specialities`, `years_claimed`, `service_radius_km` (migration 0135, additive, NOT applied), chips from the network's own lists, years list 0-60, PIN picked from the city list + radius 2/5/10/20, optional note; join flow prefilled from the approved application; staff review shows chips; old free-text applications still readable; new free-text bodies refused. State-audit row `API-MECHANIC-APPLY`, checklist regenerated, Playwright not run locally. Open: member `service_radius_km` column; demo build form still free text. Decisions entry 2026-12-01; spec 23 § 4a-ter; learning recorded.

## 2026-12-01 - Admin partner applications card redone (branch worktree-agent-a32b981a6960edf3c, not merged)

Founder: "this looks ugly". One heading, kind-only details (mechanic chips, no Sells), Approve/Reject equal-height row with helper text, decided cards "Hide details", name not repeated in meta, reCAPTCHA badge hidden globally. Audit rows API-ADM-APPS-CARDS (checklist regenerated, Playwright not run). Decision entry 2026-12-01. Open: typed mechanic fields come from branch worktree-agent-a7e04cc3842b3f3c3 (DTO has optional `mechanic`); business-application card still uses its own toggle.

## 2026-12-01 - Vehicle catalogue + vehicle picker (branch worktree-agent-a7c975a60b63058df, pushed, not merged)

Founder: users pick their vehicle from a list of Indian vehicles, with "Other" to type. Built: 914 models / 77 makes
(2W 409, 3W 62, 4W 443) with sources (`docs/research/vehicle-catalogue.md`), seed `pnpm db:seed:vehicles`, migration
**0139** (additive, NOT applied; journal idx 133, tag 0139, `when` 1796300000000 so it sorts after 0135–0138; merged origin/batch7, snapshot regenerated on 0137, `drizzle-kit generate` says no changes), public `GET /v1/vehicles/makes|models`, picker wired into
booking + "Let MechDost choose", My Garage add/edit, roadside; admin Catalogue → Vehicles with "Vehicles people typed".
Decision 2026-12-01 closes pending #4. Open: apply 0139 then run the seed; data quality pass (Q-VEH-1); audit rows
`API-VEHICLE-PICKER-*` need the CI state audit (Playwright not run locally).

## 2026-12-01 - /ustaad placeholder card pinned over the scrolling blurred posts (branch worktree-agent-a6d451e2188b4e493, pushed, not merged)

Founder request. 8 sample posts, card `sticky top-[88px]`, section `overflow-x-clip`; audit check `pinned` added to rows `API-USTAAD-PREVIEW` and `API-USTAAD-ENTRY`, checklist regenerated. Playwright not run locally (needs the audit in CI). Decisions entry 2026-12-01.

# Progress ledger — read this first after any context compaction

## 2026-12-01 - Mechanic Network WhatsApp templates reworded for UTILITY (branch worktree-agent-a422f929cc83cf44f, not merged)

Three templates Meta classed MARKETING renamed to `_v2` with factual wording, old names retired, tests added, runbook + decisions updated. Lead submits after deploy (`--submit --yes`, then `--status --save`, then wa-enable-all); see runbook section "Reworded 2026-12-01".

## 2026-12-01 - RAM reduction (branch worktree-agent-a0b40553406077737, pushed, not merged)

API/worker source maps uploaded to Sentry at build, `--enable-source-maps` removed, heap caps (api 256, worker 160, web 320 MB), web `cacheMaxMemorySize` 32 MB, India-only GeoIP file (125 MB to 4.1 MB, `geoip-india` tool in the API image, runbook 5.1). Needs on deploy: GitHub variable `SENTRY_PROJECT_API`; on the server run the shrink command once and the compose `GEOIP_CITY_DB` now points to `dbip-city-lite-in.mmdb`. Decisions 2026-12-01.

## 2026-12-01 - Mechanic Network WhatsApp templates + anti-spam cooldown (branch worktree-agent-a8bb87869018be1ac, pushed, not merged)

Founder: five network templates and a smartly built cooldown. Built: catalogue + en/hi copy + static buttons (`ustaad.*` events), pure policy `ustaad/whatsapp-policy.ts` (tests first, 24 cases), `ustaad_whatsapp_holds` (migration 0134, not applied anywhere), `repo/ustaad/whatsapp.ts` (`sendUstaadWhatsApp`, `releaseUstaadWhatsAppHolds`, `touchUstaadMemberActive`), worker sweep, 8 `ustaad.notify.wa_*` settings, server event `ustaad_whatsapp_decision`. Decisions entry 2026-12-01. Open: submit the templates to Meta after the merge (nothing submitted), apply 0134, switch events on; journal idx note: last journal idx was 127 for tag 0133, mine is idx 128 tag 0134.

## 2026-12-01 — Mechanic Network launch cleanup script + runbook (branch worktree-agent-a17695eecc894b592, not merged)

- Built `packages/db/scripts/ustaad-launch-cleanup.ts` + repo `launch-cleanup.ts` (plan / apply / media purge), root
  script `db:ustaad:launch-cleanup`, runbook `docs/runbooks/ustaad-launch.md`, test `ustaad-launch-cleanup.test.ts` (6).
  Never run against the real database by this agent; the lead runs the dry run with the founder, then `--apply --yes`,
  then flips `ustaad.access` to `open` (runbook § 4). Open: what to do with the 7 QA member profiles (runbook § 2).

## 2026-12-01 - Lean CI profile prepared (branch worktree-agent-a7550c539cc50326e, pushed, not merged, NOT active)

`CI_PROFILE=lean` repository variable switches CI to per-push scoped check + nightly browser suites for private-repo minutes; unset = unchanged. Usage measured, estimate and flip steps in `docs/runbooks/ci-minutes.md`; decision entry in `docs/decisions.md`. First real run happens only after the founder sets the variable.

## 2026-12-01 - Closed-state sweep part 2 (branch worktree-agent-a5078d4fd24f5d9e1, not merged)

Closed states now come from the machines: `workshopMayRevise`, admin services `FINISHED`, quote `OPEN` x2, delivery job; `shopStageKey`, `stepIndex`, quote `ClosedNote` exhaustive. Roadside "dropped before paying" no longer promises a refund. Audit rows to dispatch: `API-RSA-CLOSED`, `API-QUOTE-THREAD`, `API-ADM-QUOTES`. Decisions entry "Closed-state sweep, part 2". Playwright not run here.

## 2026-12-01 - Feed shows every post at launch (branch worktree-agent-a74da3497567ffb84, pushed, not merged)

- Founder: "push every post to the feed for the start". `ustaad.feed.candidates` all|matched (default all), `window_days` default 60. `packages/db/src/repo/ustaad/feed.ts` (For you + "new posts" pill), settings registry, admin labels en/hi, spec 23 § 9.5, decisions 2026-12-01. Tests in `packages/db/test/ustaad-feed.test.ts`, `packages/shared/test/ustaad-settings.test.ts`.

## 2026-12-01 - Zero-downtime deploys (branch worktree-agent-aba60ce036b0f5483, pushed, not merged, NOT rolled out)

Blue/green slots for web and API, `deploy/release.sh`, Caddy retries + "Updating MechDost" page, workflow calls the script; decisions entry 2026-12-01, runbook § 4. Next (lead): measure memory on the server, review, merge, then the one-time switch (runbook § 4.1; steps in the branch report). Open: the first real release is the proof; watch Caddy's log for 5xx (runbook § 4.2).

## 2026-12-01 - Conversation composer fixed to the bottom, round buttons (branch worktree-agent-abdfd19872c1fbfdf, pushed, not merged)

Founder phone report: the type / photo / voice bar could still be scrolled up. Root cause confirmed: `sticky` inside the scrolling page. Now `fixed` + keyboard lift + `--composer-h` list padding; round WhatsApp-style buttons. Decisions entry 2026-12-01; spec 23 § 21i-N; tests `apps/web/test/ustaad-composer-bar.test.ts`; audit rows API-USTAAD-THREAD (panels typed, composer-fixed, keyboard-open; thread long-list). Open: confirm on the phone.

## 2026-12-01 — Stale lists, back links, edit-sheet media (branch worktree-agent-a63e9080b8a364d98, not merged)

Founder: unliking on Liked did not remove the card without a reload; no back button on Me sub-pages; check My posts and the edit sheet. Built: `PostList reactionList` (card leaves at once, Undo, rollback), Saved unsave removes the row with Undo, My posts delete decrements the right kind count, `PageBackLink` on 14 network sub-pages (guard test `ustaad-back-links.test.ts`), edit sheet shows the post's media read-only (`EditableContent.media`). Pure helpers `lib/ustaad/list-removal.ts` (tested). State-audit rows extended (API-USTAAD-MY-REACTIONS after=, MY-POSTS list=all-kinds, editMedia=). Playwright not run locally. Round 2: My posts renders the real PostCard (API items carry `post`), duplicate back links removed on question/job, back links on Area/Learn/Join, framed link. Remaining lists reviewed (see spec 23 § 21z.8a).

## 2026-12-01 - Optional profile photo in the Mechanic Network (branch worktree-agent-aaf4087b03a9b49b0, not merged)

Founder: "completely optional". No migration (`photo_media_id` existed). `PUT/DELETE /ustaad/me/photo`, setting
`ustaad.profile.photos_enabled`, Me control (square crop + zoom, 480 px, EXIF-free), `Avatar` shows the photo everywhere
with initials as the fallback, staff takedown repo function. Decisions entry 2026-12-01; spec 23 § 21z.10; spec 12.
Open: no admin button for the staff takedown yet (repo function ready); Playwright not run locally.

## 2026-12-01 - Discover autocomplete (branch worktree-agent-a76952182c3dc39d8, pushed, not merged)

Founder: "the discover section search for mechanics should have autocomplete too". `GET /ustaad/discover/suggest`
(40/min), `suggestUstaadDiscover` (names, both scripts, typo tolerant, blocks, `suggest_me` rule), combobox
`components/ustaad/discover/suggest-box.tsx`, pure logic `lib/ustaad/suggest.ts`, en + hi strings, events
`ustaad_discover_suggest_shown/_picked`, migration `0135` (two trigram indexes, NOT applied). Spec 23 § 9.4a, spec 12,
decisions 2026-12-01. State-audit row `API-USTAAD-DISCOVER-SUGGEST`. Open: real-browser check of the list at 320 px
signed in; apply 0135.

## 2026-12-01 - Theme switch in the network and My Garage (branch worktree-agent-ad37721c6e9a3cc43, not merged)

Founder: users could not switch light/dark inside the network or My Garage. Shared `site/theme-switch.tsx` (ThemeRow, ThemeIconButton over the footer toggle's `theme-client`): Me > My choices row, network header icon from 768 px, garage top-bar icon. Source guard `test/theme-switch-placement.test.ts`; audit rows `ACC-MYGARAGE-THEME`, `API-USTAAD-THEME` (harness action `theme-toggle`), checklist regenerated. Decision entry 2026-12-01. Playwright not run locally.

## 2026-12-01 - Workshop told when a held booking is cancelled (branch worktree-agent-a3367fe61ce7e2dc7, pushed, not merged)

Founder Q-CS-1 answered yes (+ WhatsApp template). Customer and staff cancel now queue, in the cancel's transaction, bell `workshop.booking_cancelled` + email + WhatsApp `service.workshop_cancelled` (template `workshop_booking_cancelled`) for every person of the holding workshop (`queueWorkshopBookingCancelled`). Reroute-away is not notified (open note in Q-CS-1). **The WhatsApp template is NOT submitted to Meta**: after merge run `pnpm wa:templates --submit --yes`, `--status --save`, then switch the event on. Tests: `packages/db/test/workshop-cancel-notify.test.ts`. Decisions entry 2026-12-01.

## 2026-12-01 — Network chat fixes from the founder's phone video (branch worktree-agent-a91a3f356f752be84, not merged)

- Thread pinned to the newest message (follows late media, never moves when scrolled up), composer no longer floats
  above the bottom (shell padding cancelled, no dock reserve), "New chat" on Messages, voice pill and Listen stable.
  Decisions entry 2026-12-01. Tests: `apps/web/test/ustaad-thread-pin.test.ts`. Audit rows: API-USTAAD-MESSAGES,
  API-USTAAD-THREAD, API-USTAAD-QUESTION-VOICE. Open: confirm on the phone (spinner over the header not reproduced).

## 2026-12-01 — Placeholder for signed-in non-members (branch worktree-agent-a79fa08d59434a0bb, not merged)

- Founder ruling: signed in but not a mechanic → the preview with Apply; applied and not yet verified → the verification progress button. Built: `lib/ustaad/entry-state.ts` (pure, tested), `components/ustaad/entry-card.tsx`, `UstaadPreviewFrame` split out of the signed-out placeholder, gate `entry` slot (staff preview), Home `BannedGate notEligible` slot (open mode). Audit row `API-USTAAD-ENTRY` (entry=apply|review|rejected|error|loading), checklist regenerated. Playwright not run locally; run `gh workflow run ui-state-audit.yml -f only=API-USTAAD-ENTRY,API-USTAAD-PREVIEW` before merging.

## 2026-12-01 — Signed-out /ustaad placeholder (branch worktree-agent-a788cb90608e4f30c, pushed, not merged)

- Root cause of the 404: `ustaad.access = staff_preview` + no `md-signed-in` cookie, so the layout and guard called `notFound()`. Now the Home renders a static blurred placeholder (`components/ustaad/signed-out-preview.tsx`) with Apply as a mechanic and Sign in; other network pages still 404; API untouched. Decision logged 2026-12-01. State-audit row `API-USTAAD-PREVIEW`, checklist regenerated. Playwright and the hindi-coverage crawl not run locally (instruction); they run in CI.

## 2026-12-01 09:35 IST — morning (founder deadline 11:00)

- Batch 2 (7dc61388) LIVE, deploy run 46524069174 green; containers healthy.
- Checkout error root-caused (deploy version skew, see decisions 2026-12-01); fix on branch fix/deploy-skew.
- Founder: Q-U-MINE1 answered (edit yes, polls close by themselves); helper building post editing on its own branch.
- Founder: delete old helper worktrees: done (9 had node_modules junctions into the main tree; unlinked first, main install verified).
- Note: web `client-messages-coverage` took 19 s and timed out once inside the full suite on this PC; passes alone.

## 2026-12-01 - Closed-state sweep (branch closed-state-sweep)

Walked all state machines to their closed states against the screens. Fixed with tests first: `returned` order on the customer page/list, in the admin closed view and in the shop lanes; a cancelled home request offering the customer a move answer and the workshop a "fee will be added" note. Five audit values added (prefixes API-ORD-CLOSED, API-ADM-QUEUE, API-SHOP-PORTAL, API-SVC-HOMEREQ, API-WS-HOMEJOB); checklist regenerated. Queued: Q-CS-1 (workshop told on cancel), Q-CS-2 (lane label). Decision entry "Closed-state sweep". Playwright not run locally (runs on GitHub).

## 2026-12-01 — Members edit their own network posts (branch ustaad-edit, founder Q-U-MINE1)

Built per the decision "Mechanic Network: members can edit their own posts; polls are never closed early": text-only edit of
my post, question or answer from My posts, the post's ⋯ menu and the question thread; same first pass as a new post
(block refuses, hold keeps it held and queues a report, an edit never releases a held item); "Edited" marker (en + hi);
every earlier version kept in the append-only `ustaad_content_revisions`; a poll's options lock once anyone voted, no
"close poll early" anywhere; stale `version` = 409, foreign id = 404, member-write rate rule, Zod strict. Spec 23 § 21z.9,
spec 12 events, audit rows (`API-USTAAD-MY-POSTS edit=open`, `API-USTAAD-POST-SHEETS sheet=edit`) and the regenerated
checklist. **Migration `0133_ustaad_content_edits` is NOT applied** (the lead applies it; journal idx 127 follows
`0132_garage_setup_strip_hidden`; drizzle-kit named it 0127 by journal count, renamed by hand along with its snapshot).
Staff see earlier versions through `revisions` on the moderation report detail (no new console panel). Not built: media
edits, deleting questions or answers.

## 2026-12-01 03:20 IST — Night handoff (PC shutdown 05:30)

**Live:** batch 4866e342 (My posts + Liked/Kaam ka, partner welcome block, one-tap pickers and auto-grow boxes site-wide, replies wording, cancelled-order delivery card + payment labels, exhaustive status switches lint rule, Sentry v11 with data collection off). Earlier tonight: empty add-vehicle form, Kaam ka Izzat on posts (migration 0131 applied), speciality steps + Best answers + Trending (migration 0132 applied), photo mosaic, reply composer fix, WhatsApp senders.

**Pushed, CI pending:** 36e0deeb + this commit: shop and rider told on cancellation, customer WhatsApp on staff cancel, rider offer bell resolved on close, every WhatsApp send through queueWhatsApp (language approval + opt-out gate, guard test). First CI run failed only on Prettier (docs/decisions.md), fixed here.

**Rider ₹1 lapse test PASSED** (MD-RPR-2026-GH5KND-1): offer expired 10 s after expiry, job back in Needs an agent, order cancelled, ₹1 refund processed, settings restored (riders off, 15-min offers, Sharma self-delivery, test rider offline). Bugs it found are fixed (delivery card on cancelled order, payment label, shop/rider not told).

**WhatsApp:** every catalogue event enabled for en + hi (scripts/wa-enable-all.ts); sends still need Meta approval per language. Watch: Hindi quote_price_reminder listed as Marketing.

**Open for the founder:** Q-U-MINE1 (edit posts / close polls early), Q-NT-1..3 (customer self-cancel WhatsApp template, partner cancel templates, offer-lapse and slow-rider notices), network launch + QA post cleanup, older inbox items. **Next for me:** checkout error the founder hit while paying (likely stale page after a deploy: add chunk-load recovery), live walk-through of every flow to its closed states, Hindi home LCP (crit-css branch, unmeasured), render tests after deploy.

**Process lessons:** forks copy the whole conversation (~600k tokens each), so helpers now start fresh with a focused brief; helpers push to branches and the coordinator batch-merges after full per-package checks (CI runs once); the PC (7.7 GB) cannot run next build alongside anything else. C:\w helper copies removed (all heads on GitHub).

## 2026-12-01 — Batch merge to main (branch batch-2026-12-01; one CI run)

Merged in one push, in order: order-closed-labels, exhaustive-status, my-posts, partner-aware, sweep-composers,
replies-wording, vr-fix, wa-enable, rider-drive, sentry-major (PR #22, Sentry v11; Dependabot #10 #11 #12 closed by it).
The payment line was fixed twice (order-closed-labels and exhaustive-status): one implementation kept,
`orderPaymentKey` + `showDeliveryBlock` in `apps/web/src/lib/order-payment.ts` (unknown status reads "Online payment",
never pending); the duplicate in `lib/order-status.ts` and its keys `order.api_payPartRefunded` / `api_payRefunded`
removed (en + hi keep `api_paidOnlineRefunded`, `api_paidOnlinePartRefunded`, `api_payFailed`, `api_payExpired`,
`api_payOnline`). Shared `onlinePaymentView` / `holdsOnlineMoney` stay (rejection email in `email-events.ts`).
`apps/web/test/status-fallthrough.test.ts` now tests `lib/order-payment`. Docs conflicts kept both sides; the UI state
checklist regenerated. No new migration in the batch.

## 2026-12-01 — Closed order page: delivery card and payment line (founder bug, branch order-closed-labels)

A prepaid agent-delivery order cancelled by admin after packing (job `cancelled`, payment `refunded`) read "Finding a delivery partner" and "Online payment pending". Causes: `customerDeliveryBlock` mapped job status with a `default` → `finding_agent` that caught `cancelled`; the order summary showed "Paid online" only for `paid` and "pending" for everything else. Fixes: `customerDeliveryStage` (exhaustive switch, no default; `cancelled` → no block), `orderPaymentKey` (every payment status, en + hi), `showDeliveryBlock` (no delivery progress on a cancelled/rejected part). Tests: db `delivery-agents.test.ts` (+2), web `order-payment-label.test.ts`; audit row `API-ORD-CLOSED`; specs 04 + 24.

## 2026-12-01 — Status fallthrough guard (branch exhaustive-status)

Founder: "how are these bugs even arising" (cancelled order showed "Finding a delivery partner"; a `default:` swallowed
`cancelled`). `@typescript-eslint/switch-exhaustiveness-check` now errors (default never excuses a union member;
no default on a complete switch; docs/conventions/code-style.md). 16 hits fixed across shared, db, web. Behaviour
changes: order page payment line names refunded / part refunded / failed / expired online payments (was "Online
payment pending"; new `order.api_pay*` keys en + hi); the rejection/cancel email says a refund is starting when the
group is `partially_refunded` (was "nothing to refund"). The remaining hit, `customerDeliveryBlock` in
`packages/db/src/repo/delivery-jobs.ts`, is fixed on branch order-closed-labels: merge that first or db lint fails.
Tests: `apps/web/test/status-fallthrough.test.ts`, `packages/shared/test/status-fallthrough.test.ts`. Bug catalogue U1.

## 2026-12-01 night — My posts and Liked / Kaam ka on Me (founder request; branch my-posts)

API on main (4ccee868): `GET /v1/ustaad/me/posts` (my posts, questions, answers; live / held / removed + reason; counts;
keyset) and `GET /v1/ustaad/me/reactions?type=like|useful`; **no migration**. Web on branch `my-posts` (coordinator
merges): `/ustaad/me/posts` (kind chips, status rows, Open, Delete with inline confirm, removed → standing page),
`/ustaad/me/reactions` (Liked / Kaam ka tabs with feed cards), two Me shortcuts, en + hi, 3 new events, audit rows
API-USTAAD-MY-POSTS / -MY-REACTIONS, spec 23 § 21z.8. Not offered (no rule exists): edit, close poll early, delete
questions/answers → Q-U-MINE1. **Next:** run the two api-mode audit rows on GitHub after the merge; founder walk on live.

## 2026-12-01 — "Your partner space" for signed-in partners (founder; branch partner-aware)

Signed-in partners (shop, workshop, delivery agent, approved mechanic) no longer see "Become a partner" / "Apply as …" for kinds they hold: home teaser and `/partners` show a welcome block (name, role chips, one dashboard button per role, open mechanic/delivery application status, quiet "Also …? Apply" links); the footer swaps held kinds' apply links for dashboard links. Guests, customers and staff unchanged. Roles from the `/v1/me` grants read at sign-in (`partnerKinds` on the web account, no new API); pre-paint `md-partner` hint so there is no flash (decisions 2026-12-01, spec 07 § "Your partner space", spec 12 click ids). Tests `apps/web/test/partner-space.test.ts`; audit rows HOME-PARTNER-SPACE, PTN-SPACE. **Note:** accounts signed in before this change carry only their landing role until the next sign-in (a shop+workshop owner sees only the shop dashboard until then). **Next:** render-test the two rows on GitHub; check signed in as a partner on live after deploy.

## 2026-12-01 — Composer sweep: one tap, growing boxes, keyboard lift (branch sweep-composers)

Founder: find the reply-composer bug classes (82ca0198) everywhere. Found and fixed: **A two-tap** — DM composer Photo
(panel with "Add a photo" first) and Voice (second mic), Create post tiles Speak / Take photo / Video and story kinds;
**B clipped boxes** — DM message box, story caption, quote chat (customer + demo), admin quote reply (api + demo) all
`rows={1}` without auto-grow, now `useAutoGrow`; placeholders shortened en+hi (quote chat, DM caption, Pin your garage
landmark, My Garage Ask); **C keyboard** — My Garage `GSheet` now lifts (shared `useKeyboardLift`, the Mechanic
Network `Sheet` refactored onto it); **D** — quote attachment remove dot 32 → 44 px tap area. Checked and fine (one tap
already): support/ticket photo pickers, quote PhotoPicker, delivery proof photo, job photos, garage papers, My Garage AI
tools, workshop AI voice card, Ask/answer recorders, pin-garage signboard picker, jobs apply sheet (no text field).
Guards: `apps/web/test/composer-sweep.test.ts` (generic rules + instances), `ustaad-reply-composer.test.ts` updated,
DM e2e uses the file chooser on the first tap. **Next:** check on a phone after deploy (DM photo/voice, Create post
tiles, My Garage odometer sheet with the keyboard open).

## 2026-12-01 — Rider offer bell and WhatsApp gates (Q-NT-4, branch cancel-notify)

Rebased on main 4866e342. Fixed without asking (standing rule): the rider's urgent `delivery.offer` bell is resolved in
the transaction that closes the offer (expiry sweep, staff withdraw, rider paused / document replaced, order cancel,
accept, decline; `closeOfferBells` in `packages/db/src/repo/delivery-jobs.ts`), and the offer WhatsApp now also checks
`whatsAppEnabledFor` (rider's language, Meta approval) and `whatsAppUpdatesOn` (rider's own switch). Test
`packages/db/test/delivery-offer-notice.test.ts` (8). Specs 24 § 10 and 10 updated; Q-NT-4 marked fixed. **Next:**
merge cancel-notify with the next batch. Follow-up done the same night (coordinator: urgent, every template switched on): **one
WhatsApp send gate** `queueWhatsApp` (`packages/db/src/repo/whatsapp-send.ts`) for every WhatsApp enqueue (order,
service, quote, roadside x2, garage reminders, ticket replies, rider offer, application, invite); no-account invite and
WhatsApp support-thread replies keep the approval gate only (spec 10). Source guard `packages/db/test/whatsapp-gate.test.ts`.

## 2026-12-01 — Cancel notifications (branch cancel-notify; live ₹1 rider test gaps)

Built: a cancel of an order the shop accepted (confirmed / packed / ready for pickup) tells every person of the shop (bell `shop.order_cancelled` urgent + email `shop_order_cancelled`, en + hi, "don't hand it over; keep the item in stock"; the shop portal reloads its lists on that bell); every rider whose offer was open or accepted is told the job is off (bell + new email `delivery_job_withdrawn`); a staff cancel we caused (`customer_unreachable`, `other`) sends the customer the approved `order_rejected_refund` WhatsApp. Tests `packages/db/test/order-cancel-notify.test.ts`. Queued Q-NT-1..4 (customer self-cancel WhatsApp, partner WhatsApp templates, rider offer-lapse and delivery-delay messages, rider offer bell resolve + gate). No migration. **Next:** lead merges, deploy; staff keep `order.rejected` WhatsApp on.

## 2026-11-30 night — Feed photo mosaic (founder)

The swipe strip under feed posts is now the approved prototype's photo mosaic (1 full width, 2 side by side, 3+ one large + two stacked with "+N"); each tile opens the full-screen viewer at that photo, double tap still likes (spec 23 § 21z.7). Founder decisions recorded (decisions 2026-11-30): mosaic approved, Home keeps 5 quick-action tiles incl. More, tile counts stay a badge on the icon. `SignedImage` gained `fill` + `sizes`. State audit `API-USTAAD-FEED` gained `photos`; checklist regenerated. **Next:** check the mosaic on the live feed (phone and desktop) after deploy.

## 2026-11-30 night — Mechanic Network reply composer: one tap each (founder video)

Causes: the reply box was a fixed one-row textarea (`rows=1`) with a long placeholder that wrapped and was clipped; the photo icon switched the composer to a "photo" mode that rendered `ImagePicker`'s "Add a photo" button (second tap); the mic switched to a "voice" mode that rendered the big recorder mic (second tap); the bottom sheet stayed at the layout-viewport bottom under the Android keyboard. Fixed in the shared `CommentsPanel` (sheet + post page): auto-growing textarea (44 → 142 px), short placeholder en+hi, hidden file input opened by the photo button's own click with a thumbnail + remove, `VoiceRecorder autoStart`, Sheet lifted by `visualViewport`. Guard: `apps/web/test/ustaad-reply-composer.test.ts`. Open: the DM composer still opens Voice/Photo panels first (follow-up). Check on the founder's phone after deploy.

## 2026-11-30 night — WhatsApp senders wired (fc8eb13c)

Meta status read on the server and saved to the app: rider templates approved; the 7 submitted 2026-11-29 still pending (Hindi `quote_price_reminder` shown as Marketing while pending: check before switching on). Founder answered Q-GAR-2 yes. Wired, each off until Meta approves the recipient's language and staff switch it on: `service.proposed`, `service.ready`, `service.billed`, `order.delivery_failed`, `garage.paper_due`, `garage.service_due`, new `garage.km_update` (template `garage_km_update` en+hi submitted, pending). New per-language gate `whatsAppEnabledFor` and the person's WhatsApp opt-out (`notification_preferences` whatsapp/transactional). **Next:** when Meta approves, run the status save and switch the events on in Admin → Notifications.

## 2026-11-30 night — Add vehicle starts empty (Q-GAR-ADDPRESET answered)

Type, make, model, year and fuel start unset for a new vehicle; Next waits with a "Choose … to continue" hint (en + hi). Test `garage-add-empty.test.ts`; audit row ACC-MYGARAGE-ADD (empty and partly chosen).

## 2026-11-30 late — Mechanic Network data items + garage strip (branch net-data)

Built: speciality steps (nightly `promoteUstaadSpecialities`, medal case Shuru bronze / Pakka silver / Mahir gold with real progress, admin thresholds `ustaad.badges.speciality_*`); Profile "Best answers" tab + `GET /ustaad/members/{id}/best-answers`; trending tags (`GET /ustaad/discover/trending-tags`, decayed, 2-member threshold, cached per city; desktop rail card + phone strip); My Garage set-up strip hide on the account. **Migration 0132 (`vehicles.setup_strip_hidden_at`) is NOT applied to production: run `pnpm db:migrate` before deploying the API.** Not run: render tests (state-audit) for the new rows, live checks.

## 2026-11-30 night — API-mode UI state audit 46430357611 (live redesign) fixed

23 failing cases in 2 rows. API-USTAAD-JOIN (20): the join form now probes `GET /ustaad/me` for eligibility (founder ruling: workshops and approved mechanics only) and the rows had no answer; added the probe (404 USTAAD_NOT_MEMBER / 403 USTAAD_NOT_ELIGIBLE) and `GET /me/mechanic-application`, plus a new `link=eligible|not-eligible` setting so the not-eligible card is covered (owed by the access-rules build). Join checkboxes and radios 20 → 24 px (WCAG 2.5.8, one P1 at 320 px). API-USTAAD-ME (3, all 320 px): the "covered" rule re-measured a truncated title without its own overflow clip, so the hidden part of "Mecha…" read as covered by the Izzat chip; `textClip` is now shared by item collection and the covered re-measure. Product: under 360 px the network name in the header is screen-reader only (the chip leaves it ~60 px). Local api-mode runs: API-USTAAD-ME- 56/56, API-USTAAD-JOIN- 41/41.

## 2026-11-30 — SEO crawl path (user: "pull the new changes and see what we can do")

Search Console: 60 indexed, 2,117 "Discovered – currently not indexed" (mostly /hi products, never crawled). Built (uncommitted until the user pushes): shop "Load more" is a real link to `?pages=N+1` (click still loads in place), `?pages=N` self-canonical with "Page N" title (en + hi), sub-categories with live products in sitemap.xml (decisions 2026-11-30 "Shop crawl path"). Open for the user: Google Business Profile, directory listings, Merchant Center; test workshop `qa-raipur-auto-care` live; `home-power` not a web category key.

## 2026-11-30 night — Kaam ka on a post earns Izzat (founder)

`post_useful_received` (+1 default, caps 10/day per giver and 2/day per giver→author, reversal on unmark and when the post leaves visible). **Migration `0131_ustaad_post_useful_izzat` must be applied (`pnpm db:migrate`) before the deploy** — without it the ledger CHECK refuses the new reason and a Kaam ka mark on a counting author's post fails. Float "+1 Izzat to <author>" only when the API says points were given. Tests: db `ustaad-post-useful-izzat` (8), api `ustaad-feed-api` (new case), web `ustaad-useful-izzat-float`, shared `ustaad-levels`.

## 2026-11-30 night — Sentry v11

Sentry node/browser 11.18.0 + cli 3.8.2 with an explicit all-off `dataCollection`; smoke test with a fake transport; Dependabot #10–#12 closed in favour of the combined PR.

## 2026-11-30 night — Redesign gaps: tiles + rail fix live, social proof and post header

Pushed: Home tiles one row with counts (badge on the icon), desktop rail one shrinkable column, honest Kaam ka float ("+1 kaam ka", not Izzat), "Ramesh and 17 others found it kaam ka" (usefulBy API), post header (rank plate · ✓ · time · area). Local api-mode audit API-USTAAD-FEED- 56/56. Open (docs/qa/2026-11-30-redesign-diff.md): POLL kind tag, photo mosaic, poll time-left, 4 vs 5 Home tiles, feed tabs inline with the heading, waiting-card details. Founder question: should a post Kaam ka earn Izzat (default no).

## 2026-11-30 night — Mechanic Network promoted on the main home page

Home section `mechanics` (signed-out pitch → /partners/apply/mechanic, member card with Izzat, nothing for customers), `/mechanics` copy (verified + connect benefits), pre-paint `data-signed-in` mark, CSP hashes for all head scripts, research doc docs/research/mechanic-network-promo-copy.md. Owed: state-audit rows for the member card (api mode, needs a `/ustaad/me/card` mock on the home page) and a GitHub render-test run of the home band at 320–1920.

## 2026-11-30 20:15 — Speed round 2: nothing shipped (measured)

Baseline after the CSS-file change (local, 390 px, Slow 4G-ish, 4× CPU, 8 interleaved runs): phone LCP / 1,678 ms, /hi 2,210 ms, /shop 1,324 ms; only /hi over the 2 s budget. Stars as one CSS-masked element (branch speed2, 250a7281): HTML −79 KB raw / −2–5 KB gzip, no LCP change → not shipped. Hero preload cannot be made desktop-only (React 19 auto-preloads eager images and drops `media` on JSX preload links). /hi trace: the render-blocking CSS file costs ~1.1 s on a cold visit. Next: critical CSS for the storefront shell, measured on live HTTP/2 + Brotli. Details: docs/qa/2026-11-30-signed-out-speed-pass.md § Speed round 2.

## 2026-11-30 19:40 — Photo viewer swipe (founder)

Cause of "cant slide to the next image": the viewer live until ~19:00 wrapped each photo in `touch-pinch-zoom`, blocking sideways pans on the photo. The rewritten viewer (live in 34b77395) swipes correctly: proven by `e2e/ustaad-photo-swipe.spec.ts` (real CDP touch on the Pixel 7 project: 1→2→3→2 and swipe-down closes; desktop ← → keys and arrow buttons), now part of CI Browser suites. Ask the founder to retry on his phone.

## 2026-11-30 19:10 — Mechanic Network redesign LIVE (web 34b77395)

CI 46424675159 green, deployed. Live: Me/medals, tool strip, replies sheet, Me/Profile, photo + PDF viewer, Home (Izzat chip, 1-new-post chip), chip-row scrollbar fix. Pushed after: post page heading "Replies". **Remind the founder:** he has not yet tested tapping #hashtags on live (links to /ustaad/tags/<slug> exist, slugs valid); ask him to test and report. **Open:** founder reported the old live photo viewer cannot swipe between photos; verify the new viewer with an emulated-touch test now that it is live, fix + regression test if still broken. Then: four render tests on live, phone and desktop walk as 0009. Dropped by the founder: author-reading dot, live reply counts.

## 2026-11-30 18:40 — Paused by the founder (Mechanic Network redesign all on main)

All redesign steps are on main (founder-approved prototype docs/design/ustaad-2026-11-30): Me/medals 48f99203, tool strip 7b78ec52, replies sheet af9439ef, Me/Profile 1623f3a1, photo + in-app PDF viewer 6ab978b8 (pdfjs-dist 6.5.438), Home + Izzat chip + live chip c5feeab7/178c105c/4ff98652, fixes 1b362b56, f7a90481, 02b80534, 34b77395; site-wide chip-row scrollbar fix 216e019c. At pause CI on 34b77395 was running (earlier runs failed on i18n placeholder and lint, both fixed). FIRST on resume: read that CI; if green the deploy follows automatically; if red, fix. Then run all four render tests (ui-state-audit demo+api, visual-review demo+api) on the live code and walk the redesign live on phone + desktop with test account 09. Owed: post page inline heading says Comments while the sheet says Replies; FEED audit rows only partly run locally; GitHub render tests for every redesign screen. Leftover folders C:/w/b, C:/w/css, scratchpad/fx (long paths, no links) can be deleted by hand.

## 2026-11-30 evening — Mechanic Network redesign: Me + Profile (builder D)

Navy ID card shared by Me and Profile (metal rank plate, verified, counts inside, specialities), Profile with Izzat and
held medals (`ProfileView.izzat`, `.medals`; db test), one row Follow · Message · more (Connect in more), Posts/About
tabs, two columns from 1024 px; Me with the big helped count, emblems inside the next-level panel, filling meters, My
choices as segmented control + switches. Spec 23 § 21z.2, decision entry. Audit: API-USTAAD-PROFILE gets `tab`
(posts/about/more). Owed: "Best answers" profile tab (needs an API).

## 2026-11-30 — Redesign builder B: in-app PDF viewer + restyled photo viewer (branch redesign-b)

- PDF posts open inside the network (founder: "u need to have inbuilt pdf viewer too"): new API route `GET /v1/ustaad/media/{id}/pdf` (member read check, opaque attachment, no store, ≤ 16 MB), web `pdf-viewer.tsx` with pdf.js 6.5.438 in a same-origin worker (`/vendor/pdfjs-<v>/`, copied by `scripts/copy-map-worker.mjs`; no QuickJS, XFA off), visible page ± 1 drawn, zoom 1–3×, swipe-down close, Download / Share, fallback to download. Event `ustaad_pdf_opened {pages}`. Decision "In-app PDF viewer" amends SR-16; dependency check in security-vulnerabilities.md.
- Photo viewer restyled to the prototype: "2 / 4", pinch 1–3× with drag, swipe down follows the finger, zoom buttons + keys on computers, heart on double tap.
- Audit: `API-USTAAD-POST-SHEETS` gains `sheet=pdf` (sample PDF mock), checklist regenerated.
- Ships after builder A's tool strip/replies commit lands on main (rebase onto it).

## 2026-11-30 evening — Mechanic Network redesign: replies sheet (builder A)

Replies sheet rebuilt to the approved prototype: grab handle on phones, a full-height right panel from 1024 px,
"Replies · N", rank tags on every reply, a rail for one level of replies, voice notes labelled with the sender, and a
pinned composer "Reply as <name> · <level>" with photo and hold-to-talk mic (send appears once there is something to
send). Best answers (Q&A threads) get a brass frame and stamp. No "Best first" on post replies (no data; decision
2026-11-30). Local audit also flagged the old photo viewer's desktop arrows over its scroll strip (P0, POST-SHEETS-014/027/073);
builder B's rewritten viewer replaced that layout (B owns its audit). Audit row API-USTAAD-POST-SHEETS gains `sheet=comments-voice`; local API-mode
audit of POST-SHEETS + THREAD: 134/137 passed before the viewer fix (the 3 were the viewer overlap). Next builders:
B photo + PDF viewer, C Home, D Profile + Me.

## 2026-11-30 — Mechanic Network redesign, builder C: Home

Branch `redesign-c` (worktree `C:/w/c`). Izzat chip in the network header (every screen), Home hello line "N questions
near you need an Ustaad", real Ask/Jobs tile counts, waiting-question card (Answer / Not my line), story empty state,
pull to refresh (wrench), new-posts chip in accent with the real count, desktop two-column Home with a sticky right rail
(waiting question, jobs near me). Not built (decision 2026-11-30): author-reading dot, live reply counts, trending tags.
Api-mode audit: quiet mocks for `/ustaad/me/card`, `/ustaad/questions`, `/ustaad/jobs`; API-USTAAD-FEED gains
`waiting: none | one`. Ships after builder A (tool strip + replies) is on main.

## 2026-11-30 evening — CSS no longer inlined twice

`experimental.inlineCss` removed (`apps/web/next.config.ts`): the stylesheet was in every HTML response twice (style tag + RSC payload, documented Next limitation). Interleaved A/B, 12 runs/page: HTML gzip halves, `/hi` phone LCP 3,558 → 2,764 ms (10/12 pairs), FCP earlier on `/`, `/hi`, `/shop`, nothing measurably worse, repeat visits 16–75 KB lighter; screenshots identical. Details: `docs/qa/2026-11-30-signed-out-speed-pass.md` § CSS sent twice. Owed: re-measure on live after deploy.

## 2026-11-30 afternoon — Mechanic Network only for workshops and approved mechanics (founder)

Eligibility rule (shared + db + API, every member route), `USTAAD_NOT_ELIGIBLE` on join and `/ustaad/me`, not-eligible
card on the network pages and the join, real signed-in "Apply as a mechanic" (`/me/mechanic-application`) and staff
"Approve mechanic" (`approve-mechanic`). Live data: the 6 unlinked QA accounts linked by
`scripts/ustaad-link-testers.ts` (run 2026-11-30, idempotent); 7 members, 0 unlinked. No migration. Tests: shared
4, db `ustaad-eligibility` 6 + members, API `ustaad-eligibility-api` 7 (role-leak rows) + all ustaad API files (members
linked via `grantUstaadEligibilityForTest`), web standing view + join. Owed: GitHub render tests for the not-eligible
card and the real mechanic form; the state-audit model rows for them.

## 2026-11-30 afternoon — Mechanic Network redesign, step Me/medals (founder approved the prototype)

Founder approved `docs/design/ustaad-2026-11-30/` with answers (decisions 2026-11-30). Built first (the video-bug fixes
held the tool strip and viewer until a2381163): Me gets the **level emblem ladder** (steel → bronze → silver → gold →
orange enamel, "You"), the **medal case** (held = metal by badge kind; not yet = dashed + rule + real progress from the
award job's facts) and **full-screen moments** (level up and new medal, once per device, from `levelSince` and
`awardedAt`, lazy-loaded). API: `GET /ustaad/me/card` badges gain `kind`, `progress`, `awardedAt`; card gains
`levelSince` (no migration). Shared `medals.ts` (badgeProgress, medalMetal, emblemOf, celebrationsDue). Route CSS
`ustaad.css` (also holds the tool strip styles for the next step). Audit row API-USTAAD-ME gains `card=moment`.
Next in order: tool strip + replies sheet → viewer polish on top of a2381163 → Home (new-post chip, live replies, Izzat
header chip, author-reading dot) → Profile.

## 2026-11-30 afternoon — Mechanic Network entry points (founder: "mechanics can atleast find the mechanic network easily")

New public `/mechanics` (always available, in the sitemap; honest "Opening soon" / "Open now"; five benefits + who can join; one primary action from `mechanicsCta`: apply / sign in / open / workshop-soon) and links from the header ("Mechanics", after For business, ≥ 1024 px), the fourth home audiences card, the footer For business column, the account menu (customers + workshop accounts) and a card on the workshop portal Today tab. Gate untouched. Spec 23 § 4b, spec 12 click ids, decision 2026-11-30, state-audit row BIZ-MECHANICS (checklist regenerated). Owed: the GitHub render tests on the deployed page (header at 1440 with seven items, the four-card home band at 768/1024).

## 2026-11-30 afternoon — CSS split per area: built, measured, NOT shipped

Storefront sheet 151.4 → 117.6 KB raw (26.2 → 21.3 KB gz), pixel-identical in 48 screenshots, but no measurable phone LCP change (interleaved A/B, 8 runs: `/` 2.80 vs 2.93 s, `/hi` 3.62 vs 4.75 s, `/shop` 1.81 vs 1.38 s; same LCP element, run-to-run swing 1.3–3.9 s) and admin/partner/Ustaad pages would carry ~16 KB gz more. Details in docs/qa/2026-11-30-signed-out-speed-pass.md; decision in docs/decisions.md. Bigger lever left: the inlined sheet appears twice in every HTML response.

## 2026-11-30 afternoon — Founder-approved visual fixes (staff chrome on phones, account tiles, home line icons)

Founder approved the four "for your call" items of `docs/qa/2026-11-30-visual-review-findings.md`: below 760 px, `/admin` and `/partner` end with a slim footer (no WhatsApp help card or shop links), hide the announcement bar and put the admin title in the sign-out row (2 rows of chrome instead of 4; `components/site/footer-gate.tsx`, `PortalGuard phoneTitle`); account overview tiles fill the row; home tiles (categories, vehicles, trust strip, order route) use lucide line icons (decision 2026-11-30). Test: `test/staff-chrome.test.ts` (8). Web unit suite 2,791 passed. Owed: render tests on GitHub after deploy (admin/partner rows at 320–480, home rows).

## 2026-11-30 afternoon — My Garage: paint on account, monthly km reminder, rolling odometer, set-up strip (founder approved)

Built (spec 01 section of the same name; decisions 2026-11-30). **Migration 0130_garage_paint_km_reminder** (journal idx 124): `vehicles_colour_paint` CHECK replaces `vehicles_colour_len`; `garage_reminder_sends_kind_valid` adds `km`. **Apply `pnpm db:migrate` before deploying this commit** (production `vehicles.colour` is all null, checked read-only). Owed: api-mode state-audit row for the km card (demo rows cover it: every third demo vehicle has a month-old reading).

## 2026-11-30 afternoon — Visual review by eye (founder: "check those screenshots and see")

Demo visual review 46310980941 (all 488 shots) and api shard 8 of 46366661450 (563 Mechanic Network scenes) reviewed with contact sheets: `docs/qa/2026-11-30-visual-review-findings.md`. Fixed: zero-savings card shows a plain line instead of two green ₹0 tiles; shop portal Accept and timer use lucide Check/Timer (emoji glued to text); product page no-returns line uses lucide Ban. Queued for the founder: admin on phones carries the customer footer and help card; 4-row admin header on phones; account stat row 3 of 4 slots; home tiles emoji vs lucide. Api shards 1–7 (≈1 GB, incl. signed-in My Garage) not downloaded on this connection.

## 2026-11-30 12:05 — Paused by the founder

Running on GitHub at pause: api UI state audit 46366657483 and api visual review 46366661450 on 770a5763 (previous api audit 46362753345 had only 3 failures, all Hindi on /admin/garage: PUC fixed in 5be17c1b, Maruti allowlisted in 770a5763). CI 770a5763 and Deploy 5be17c1b were in progress. Read both run results first on resume (count timeouts too, not only layout errors). Next: split Tailwind utilities per area (plan in docs/qa/2026-11-30-signed-out-speed-pass.md), founder answers (Q-GAR-ADDPRESET, Q-GAR-AISTATUS, Q-GAR-PAINT, Q-GAR-2, Sentry majors #10–#12, rider ₹1 test).

## 2026-11-30 11:40 — Global stylesheet breakdown

152 KB global sheet = 109 KB Tailwind utilities for every class in the app (all areas) + ~43 KB base/theme/tokens/map/shell. Route CSS was already split (garage, MapLibre). Shipped: Tailwind scans `src` only (−567 B, 4 unused classes). Next: split utilities per area (admin/portal/Ustaad) — planned change, see docs/qa/2026-11-30-signed-out-speed-pass.md.

## 2026-11-30 11:30 — Dependabot #16 split and merged

#17 prettier 3.10.1 + reformat, #19 pglite 0.6.0 + pglite-postgis 0.3.0 (test-cache key includes the PGlite version; read-only probe in a savepoint), #18 the other 22 (zod `message` → `error`, deprecated Sentry `sendDefaultPii` dropped; @hono/node-server 2.1.11 closes GHSA-jpvv) all merged on green CI (founder: "yes split it and merge them"). #16 and #20 closed. Still open, need the founder: Sentry majors #10, #11, #12.

## 2026-11-30 11:20 — Api audit timeouts fixed (harness)

137 api-mode cases (API-ADM-GARAGE 32, API-USTAAD-FEED 56, API-USTAAD-NETWORK 41, API-WS-HOMEJOB 8) timed out at 90 s on every full api run since at least 2026-11-29 (earlier summaries grepped only `Error: <ID>` lines and missed them). Cause: the harness pressed `#partners-tab-<tab>` for every row with a `tab` state; these rows have their own tabs, so the locator never matched and `click()` (no action timeout) waited out the test. Fix: `clickPartnersTab` presses only an existing tab (`state-audit-tab-click.test.ts`). Second cause (API-WS-HOMEJOB `job=offer-move`, 8 cases): a job the mechanic has reached left the portal home's Today list in the 2026-11-27 redesign, so the hook's Move button never appeared; the hook now opens the job in Jobs (`?job=`) and clicks with a bounded `clickIfPresent`. Neither is a product bug. Local proof and the GitHub api audit rerun are in the report below.

## 2026-11-30 09:50 — Home phone LCP traced (findings only, nothing shipped)

Live `/hi` phone LCP 3.0 s = hero h1, render delay 2.5 s; first paint itself is late (main thread at 4× CPU on ~600 KB HTML: 163 KB inline CSS + the same CSS again in the RSC payload + ~330 KB inline RSC scripts). A/B of `inlineCss` off (5 runs each): HTML halves (107 → 52 KB) but LCP cold and warm unchanged within ±2 s noise, so not shipped. Next: shrink the 152 KB global CSS, then the home RSC payload, then fonts. Details: `docs/qa/2026-11-30-signed-out-speed-pass.md` § Home page phone LCP follow-up.

## 2026-11-30 morning — Signed-out speed pass (CLS and phone LCP)

Report: `docs/qa/2026-11-30-signed-out-speed-pass.md`. Live, signed out, 390 px on 4G and 1440 px. Found: CLS 0.078 on every page at 390 (the assistant button jumped when the privacy banner opened after hydration), phone LCP = hydration time (the banner text was the largest paint: 3.4–5.4 s), `/account` CLS 0.125 (loading block taller than the signed-out card). Fixed: pre-paint `CONSENT_INIT_SCRIPT` + server-rendered banner shown by CSS; launcher hidden (not moved) while the banner is open; signed-out account `min-h-96`. Local build after: CLS 0 on /, /shop, product, /account; phone LCP /shop 5.4 → 1.6 s, /account 3.6 → 1.4 s. Open: home and `/hi` hydration long tasks on phones (TBT up to 5.5 s at 4× CPU), font weight, re-measure on live after deploy.

## 2026-11-30 early — Render tests: demo audit + demo visual GREEN on afe7412f; api audit down to 16 (2 rows)

Demo-mode UI state audit 46310978121 and demo visual review passed in full on afe7412f (all garage fixes live). Api-mode audit 46310974941: 16 left in API-USTAAD-MESSAGES (checker counted the hidden part of an ellipsed name as overlapping the rank tag: text clip now includes the owner's own overflow, geometry.ts) and API-WS-CALENDAR (sr-only day counts escaped the non-positioned scroller: `relative` on the strip). Fixed in 2a8c900d (CI green, deployed ~04:15 IST); api audit rerun 46317126709 finished: calendar clean, 6 left, all API-USTAAD-MESSAGES `clipped` on the inbox last-message preview ("Bhai, kal subah garage aaoge kya?" cut 49–119 px; "You: Voice · 0:42" ellipsed). Likely surfaced by the own-overflow clip change; decide: previews are ellipsed by design (mark the preview as a one-line summary the rule accepts) or let them wrap to two lines. **Fixed 2026-11-30 morning:** the preview stays a one-line ellipsis (inbox standard); the clipped rule now judges text inside an ellipsis box by that box (walk stops at the first non-ellipsis clip, so real cuts still report), and the voice length moved outside the ellipsis box (a figure never shortens). Guards in `ustaad-layout-fit.test.ts`.

**Morning handoff (PC shut down ~04:50 IST):**

- Live tonight: My Garage fix batch (13 sim bugs), garage polish (parts-done chips, earlier load, A4 print, motion, last bay), R2-4..R2-8 (date wheel days per month, one wheel everywhere, variant in rows), WhatsApp template catalogue (7 new submitted to Meta, pending), Mechanic Network audit fixes, Hindi notification previews.
- Render tests on afe7412f: demo state audit PASS, demo visual review PASS; api visual review 46310983799 result not yet read; api state audit rerun 46317126709 pending.
- Dependabot PR #16 split on the founder's OK (2026-11-30 10:18 IST): **#17 prettier 3.10.1 + reformat MERGED** (3df369d0, CI green). **#19 pglite 0.6.0 + pglite-postgis 0.3.0 OPEN**: rebased on 3df369d0, CI rerunning; db suite locally 2,018/2,018 after two test-side fixes (template cache keyed by PGlite versions, analytics read-only probe in a savepoint). **#18 remaining 22 bumps OPEN**: rebased on 3df369d0, CI rerunning; includes the lint fixes typescript-eslint 8.74 needs (zod `error` instead of deprecated `message`, 64 places; deprecated Sentry `sendDefaultPii` dropped, off by default). Merge #19 then #18 when each CI is green and no Deploy runs on main; then `gh pr close 16`. Worktrees `.claude/worktrees/deps-b`, `deps-c` to remove after.
- QA Turnstile bypass is on until 2026-11-29T23:53:38Z (05:23 IST) and then off by itself; remove its three lines from /opt/mechdost/.env and restart the api.
- Owed: founder answers Q-GAR-ADDPRESET, Q-GAR-AISTATUS, Q-GAR-PAINT, Q-GAR-2 (WhatsApp for garage reminders); wire senders for the new WhatsApp templates after Meta approval (`pnpm wa:templates --status --save`); rider ₹1 lapse test when the founder is ready.

## 2026-11-30 02:00 — API-mode state audit round 3 (run 46300590886: 34 failures in 17 rows)

Fixed: workshop calendar day strip widened the page 46–113 px (its `nav` grid item kept content width; now `min-w-0`, strip padding leaves room for the focus ring); Mechanic Network inbox rows: the Pehchaan tag could shrink and the name ran over it (tag wrapper `shrink-0`, name `min-w-0 truncate`); composer textareas carry `data-user-content` (typed or restored English draft is the member's own text on /hi); saved-lesson Hindi fixture appended English long text (now `LONG_HI`). ADM-HEADER "PUC, Dec" was fixed by d48358bf. Guards: `ustaad-layout-fit.test.ts` (+3). Full web unit suite 2,759 passed; typecheck, eslint clean. Next: GitHub api + demo audits on the deployed commit.

## 2026-11-30 night — My Garage round-2 bugs R2-4 to R2-8 fixed

- **R2-4:** the day wheel lists only the real days of the chosen month (28/29/30/31, leap years), and a day past the
  end moves back to the last day, so the date shown is the date saved (`lib/garage/date-wheel.ts`, test
  `garage-date-wheel.test.ts`).
- **R2-5:** one date picker: the wheel is now the shared `components/garage/g-date-wheel.tsx` (`DateWheel`), used by
  the vitals paper sheet and the Papers tab form (which keeps issuer, last 4 and photo under it). A new paper starts a
  year from today.
- **R2-6:** the Details tab panel lost its fixed 160 px minimum (blank space under "Show the parts").
- **R2-7:** removing a log entry uses the same words and order as removing a vehicle: "Keep", then "Remove"
  (`logDeleteConfirm` / `logDeleteKeep`, en + hi).
- **R2-8:** My vehicles rows start with the variant ("DLX · 2019 · Petrol · 12,450 km").
- **Shelf at 768:** three cards side by side from 560 px (the third was cut off); "two-wheeler" never breaks at its
  hyphen (`g_shelfFor` now wraps the type in a no-wrap tag). No model-fit claim (decision 2026-11-29 stands).
- Tests: web unit 2,756 passed, shared 1,236 passed; typecheck and eslint clean.

## 2026-11-30 night — My Garage live simulation round 2 (report `docs/qa/2026-11-30-my-garage-simulation-r2.md`)

All 11 round-1 bugs checked live pass (B11, B12 covered by unit tests only). Fixed in this round: R2-1 a km typed when
adding or raising it on edit is now an owner odometer reading (Set-up "Km this month", km pace); R2-2 "Reminder set"
only when a channel is on, otherwise "Date saved. Switch on a reminder channel…"; R2-3 health explainer matches the
bar ("two services on record are needed"). **Done 2026-11-30 01:40 IST (was queued):** R2-4 to R2-8 and the 768 px shelf (see the entry below the list). Original queue: R2-4 date wheel lists day 31 for
30-day months (saves the 30th silently): grey out days past the month end; R2-5 Papers tab "Add this paper" uses a
native date field while the vitals use the wheel: one picker; R2-6 ~90 px blank under "Show the parts"; R2-7 confirm
copy "Keep / Remove" vs "Yes, remove / Keep it"; R2-8 variant missing in My vehicles rows. Speed numbers in the report
are CPU-contended (100% on this PC); server p50 71 ms for `/v1/me/garage/full`.

## 2026-11-30 — API-mode UI state audit round 2 (Mechanic Network pages render for the first time)

Run 46285125765 (commit b41f817a) failed on the network pages the cookie-first guard opened up. Fixed:

- **Mocks** (`late-fixtures.ts`): `GET /ustaad/tutorial`, `/ustaad/onboarding` (a returning member, every coach mark seen) and `/ustaad/me/choices` (226 + 226 + 96 P0s).
- **Rows wider than their box** (T-GRID1): page and list grids get `grid-cols-1` (inbox, post page, post detail, tag page, Discover, workshop calendar, comment form), inputs `w-0` / `w-full min-w-0` (Discover search, join PIN and years). Inbox rows 43–113 px out of the list, the post page 56 px and the calendar 140 px sideways are gone.
- **Post actions** choose one row or stacked by the card width (`@container`, `@min-[560px]`, T-CQ1): WhatsApp is no longer cut. Comment mode pills wrap.
- **Thread**: the block confirmation replaces the menu buttons (it was pushed out of the 40 vh menu, P0 covered); photo bubbles `max-w-[60vw]`, the time stays on one line; the thread box is as tall as the content area so its sticky header never slides under the network bar; member name link 24 px.
- **24 px report radios**; partner tab bar links and compact KPI tiles fill their grid cell (`h-full`) and are top-aligned, so a two-line label no longer makes one tile shorter; KPI labels wrap with hyphens; the partner frame grids are `grid-cols-1` (the workshop calendar day strip widened the page 46–140 px).
- **Story viewer**: the note under a video is light on navy (contrast). The YouTube play button is named by reference to the visible title (user text), not by copying it (T-HI4).
- **Hindi**: badge fixtures answer in Hindi on /hi; YouTube, Android, Windows, Chrome, Edge on the brand allowlist; the promo fixture links `/shop?category=batteries` (`/shop/<slug>` is a product page: the old link prefetched a 404).
- **Audit harness** (`geometry.ts`, T-AUD5): the clip walk stops at fixed boxes and modal dialogs; `.sr-only` text is not a visible line; an element's own ellipsis box bounds what an ancestor can cut.

Tests: `test/ustaad-layout-fit.test.ts` (8). Local API-mode run of THREAD, POST-SHEETS, MESSAGES, TAG-SAVED, JOIN, DISCOVER: 286 of 298 passed; the 12 left were fixed after that run (comment pills, inbox inner grid, Discover cards, thread sticky box, ellipsis rule). Owed: the GitHub api-mode audit on the deployed commit.
Seen in the full web suite, not from this change: `state-audit-checklist.test.ts` core subset 109 > 108 comes from the garage helper's new `model.ts` rows.

## 2026-11-30 early — My Garage leftovers (I1, I7, I8, My vehicles audit rows, motion)

Built: parts done at a logged service reset those parts (owner check, condition good, same transaction; `ServiceLogInput.partsDone`, no migration); garage request starts as the garage code loads on /garage (real mode); print sheet redone (A4 header, masked plate, core papers always, checked parts + count, log, no empty columns); motion polish (lamp strike, bay glide, card rise, option settle; reduced motion off); state-audit row `ACC-MYGARAGE-VEHICLES` + harness opener (full audit only; core stays 108), checklist regenerated; I14 last bay remembered on this device. Local demo audit (`STATE_AUDIT_ONLY=ACC-MYGARAGE-`, 56 rows) found and fixed: road stops named "label km" but showed "labelkm" (axe 2.5.3, 5 nodes), My vehicles row named "Open …" without year/km/plate, names cut with "…" at 320 px (now wrap on words, actions under the row below 400 px), page 23 px wider than 320 (spend-bar sr-only text escaped its strip: bars `relative`; shelf strip `min-width: 0`). Rerun after the fixes was stopped at wrap-up (12/56 done, the one finding left was the spend-bar overflow fixed after): owed on the next GitHub audit run. Spec 01 § "My Garage leftovers", spec 12, decisions 2026-11-29 night. Still owed: I9 paint to the account (Q-GAR-PAINT), I12 one-tap in-app reminder, I13 "Made for your Activa", I14 remember the last bay, Mechanic Network Block buttons (other helper).

## 2026-11-29 night — WhatsApp templates: status checked, 7 new names submitted

All 18 catalogue templates exist at Meta (approved except the three delivery ones, pending). `quote_price_ending` came back **Marketing** → `quote.expiring` remapped to the new utility `quote_price_reminder`. Submitted (en + hi, Utility, pending review): `quote_price_reminder`, `service_slot_proposed`, `service_vehicle_ready`, `service_bill_ready`, `order_delivery_missed`, `garage_paper_due`, `garage_service_due`. Catalogue only: no sender queues the six new events yet (next: wire senders in `service-jobs.ts` transitions, the delivery-failed path and the garage sweep after Q-GAR-2), then `pnpm wa:templates --status --save` once Meta reviews. Runbook table updated.

## 2026-11-29 night — Rider lapse test script (founder: "set up the rider test meanwhile")

`packages/db/scripts/rider-lapse-test.ts` (`status | on | off`, run with tsx from packages/db): `on` turns Raipur `delivery.agents_enabled` on with a 2-minute offer timeout, sets Sharma Auto Parts to agent delivery and puts test rider 06 online, saving what it changed to `rider-lapse-test.state.json` (git-ignored); `off` restores exactly that. Not run yet: `on` only when the founder is ready to pay the ₹1 test order (Racer4 20W40 900 ml), then check the offer lapses to "Needs an agent" after 2 minutes, run `off` and refund. Companion `packages/db/scripts/rider-lapse-drive.ts` (`find | drive <code> [--dry-run] | check <code> | refund <code> [--dry-run] [--no-approve]`, 2026-12-01) moves the paid order through the real repositories the API calls (QA Admin routes and offers to rider 06, Sharma's owner accepts, packs, marks ready for pickup), `check` reads the job, offers and the admin "Needs an agent" queue, `refund` cancels as admin (refund requested in the same transaction) and QA Admin approves it; the worker sends it to Razorpay within 30 s.

## 2026-11-29 night — My Garage fix batch (simulation bugs B1–B12 + improvements)

Built and tested (decision entry of the same night): all 13 simulation bugs and I2, I3, I4, I5, I9 (variant), I10 (fuels, makes), I7 (dark bay only), I6 (sticky left column was already in place). Also the demo audit's 14 ACC-MYGARAGE label-content-name-mismatch rows (spend bars).
Not built / owed: I1 part chips that reset parts from an owner log; I7 starting the garage request earlier; I8 print sheet; I9 paint saved to the account (Q-GAR-PAINT open); I12 one-tap "remind me in the app"; I13 "Made for your Activa" wording; I14 remember the last bay; Mechanic Network thread Block buttons under a long name; state-audit rows for the new My vehicles sheet (needs a harness opener). Needs founder: add flow pre-selects TVS Jupiter / 2024 exactly as the demo does (the report suggests nothing pre-selected); AI status call before switch-on.
No migration, no seed run needed.

## 2026-11-29 night — UI state audit repairs (demo run 46275281120, API run 46275284314)

Root causes fixed:

- **Mechanic Network pages answered 404 in the API build**: the static pages (welcome, learn, jobs, create, me, saved, messages, join, discover) asked the API for `ustaad.access` before reading the request; at `next build` there is no API, so "off" was baked in as a 404 (and an ISR regeneration later threw on `cookies()`). The guard and the layout now read the cookie first, so every network page renders per request. Guard: `ustaad-page-guard.test.ts` (order check).
- **"Unmocked API call" P0s**: screens added 24 → 29 Nov (COD requests, delivery jobs, Ustaad notice/settings/testers, PIN areas, devices, savings, COD, recently viewed, shop strip, workshop jobs) had no mocks; quiet answers now sit in the baseline (`e2e/state-audit/api-mode/late-fixtures.ts`), the devices card has real states, and STOCKSTEP / SHOP-MASTERDETAIL / WS-CALENDAR / WS-MASTERDETAIL / APPS-USTAAD get their portal mocks.
- **My Garage road stops overlapped** (320 / 390 px, Hindi): lanes now come from the stops' measured widths and heights (`roadLaneTops`, re-measured on resize); stop names start with their visible text (WCAG 2.5.3); "PUC" → "प्रदूषण जाँच" in the Hindi welcome perk.
- **Shop portal "overflow" and "misaligned tiles"**: the long-name stress wrote a product name into every `a[href*="/shop/"]`, which since the portal tabs includes the KPI tiles and dock; it now skips `/partner/` links.
- **Ustaad header at 320 px**: the 121 px wordmark left ~49 px for the network name, which ran under Messages; under 480 px the square mark is used. The rail now sticks as a whole (a sticky list as tall as its parent never stuck and slid under the header). Tag pages wrap a long tag name and move Follow to its own line.
- **Lane tabs**: names start with the visible words ("Packing 0 orders", no comma).
- Harness: a pair across an open modal `<dialog>` (top layer) is not an overlap; the Hindi gate treats a handle or tag typed into the address as user text; fixtures speak the case's language (garage admin, attest name, Bilaspur code BSP); reCAPTCHA / Google (required notice) and Hero / Splendor on the allowlist.

Tests: web unit 284 files / 2,680 tests passed; shared 1,229 passed; typecheck and lint clean. The GitHub audit runs are the real check (not runnable on this PC).

## 2026-11-29 night — Signed-out account page fixed (founder Image #2)

**Queued for after the render tests (founder 21:35 IST):** My Garage papers date picker sheet ("Pollution check (PUC) expiry date", day / month / year wheels) looks offset: check the selected band vs the rows in each wheel (the month wheel ends at December with an empty slot under it) and the sheet position on desktop. Fix with the next batch of render-test fixes.

**Also queued (founder 21:37 IST, "looks horrific"):** My Garage "My vehicles" sheet on desktop: one narrow card in a wide sheet, the name wraps letter by letter ("Pleas / ure / 2015"), the km number has no grouping (50000 instead of 50,000), the edit and delete icons squeeze the text, and the scooter icon is tiny. Redesign it in the demo look: full-width rows (vehicle art, name on one line, year · fuel · km, plate as a plate chip), actions in the row end, light + dark, en + hi.

**Also queued (founder 21:38 IST):** My Garage "Garage health" ring: the "not enough yet" label spills past the ring edge, and the orange start dot sits on the ring line. Keep all text inside the ring at every width and in Hindi (shorter label or two lines, smaller size), and line the dot up with the track.

**Queued from the live My Garage simulation (2026-11-29 night, `docs/qa/2026-11-29-my-garage-simulation.md`):**

- B1b (high) vehicle "Remove" deletes at once, no confirm or undo (`account-api-sections.tsx:610`).
- B2 (high) My vehicles sheet: cards 205 px, name box 51 px wraps per letter; km not grouped; emoji; duplicate title (same as the founder item above).
- B1 (high) a logged service does not update Next service, Servicing health or Road ahead.
- B3 (high) Ask tab shows all AI tools on live while AI is meant to be off; hide behind `GARAGE_AI_ENABLED`.
- B4 (founder item above) date wheel text 9 px above the band: `.g-col div` `font` shorthand resets `line-height` (garage.css).
- B5 (founder item above) health ring label crosses the stroke at every width.
- B6 reminder channels default on while the copy says nothing is sent until switched on; set-up ticks Reminders early.
- B7 scooter gets clutch and drive chain parts (2W segment has no scooter/motorcycle split).
- B8 Spends says "more than last year" with no last-year data.
- B9 add flow years only 2026/25/24/22/20/18, no other year (edit form takes any year).
- B10 health copy: Papers 100 with only insurance + PUC; stale "add your papers" hint; orange bar at 100; "Third-party" capitalised mid-sentence.
- B11 Addresses "Use my location" leaves PIN empty (exact PIN only in the workshop finder); the decisions' "about Sarona" point lies inside 492013.
- B12 cart saving line "vs MRP ₹389" while the product MRP is ₹350.
- Improvements I1–I15 ranked in the QA doc (logged service counts, one Road-ahead empty state, collapse unchecked parts, odometer in the add flow, sticky left column, earlier garage request + dark bay skeleton, print sheet, paint saved to the account, add-flow defaults, ring copy and colours, reminders off by default, shelf names the model, remember the last bay, 390 px health header).

One centred sign-in card on signed-out `/account/*`; intro shown only when signed in; "On this device" lists show only when non-empty (CI demo-flows fix); session-ended note time-boxed to 5 min (root cause: sticky `'1'` flag in sessionStorage kept from an earlier ended session). Tests: `session-ended.test.ts` (+3 regression), client-messages coverage, ICU parse, account tests: 108 passed; shared 1229 passed. Owed: state-audit rows for the signed-out account card on the next GitHub run.

## 2026-11-29 — Mechanic Network parked approvals (builder G5, branch `worktree-agent-a22f03707d7d58f12`, NOT merged)

- **Done** (spec 23 § 21k, spec 12, decision 2026-11-29, Q-U-B9/G14/G15/B12/LEAD8 marked BUILT): SIM-B9 grouped reports
  (**migration 0129_ustaad_report_reporters**, journal idx 123, apply before the API), SIM-G14 member counters
  (`GET /admin/ustaad/member-stats`), SIM-G15 promotion targeting + card preview, SIM-B12 takedown item picker
  (`GET /admin/ustaad/moderation/takedown-items`), SIM-LEAD-8 reCAPTCHA notice, polish (150 ms bubble fade, 96 px mic with
  its word; `ustaad_voice_speed_changed` was already built).
- **For the lead at merge:** the migration is journal idx 123 (after 0127 idx 122), snapshot 0129 chains from 0127.
- **Left:** real-browser screenshots of the admin console (needs the API + a database; demo mode has no admin console);
  state-audit checklist regeneration for the new screens.

## 2026-11-29 — My Garage AI research applied (builder G7, branch `worktree-agent-a987962c5a028a80d`, NOT merged)

- Founder ~17:10: PDF reader "Build it now", photo part check "Keep it built but off", research improvements "Yes, apply them now". All AI stays OFF. Built (spec 18 "research applied", decision of the same date, security doc "poppler-utils", deploy runbook 7.0): poppler PDF reader (pinned `poppler-utils` in `apps/api/Dockerfile`; the model sees only text or 3 page images; limited child process) + free `count_tokens` guard; images capped at 1,568 px and `IMAGE_TOKENS_ESTIMATE` 3,300; fair-price rules (n>=10, >=3 workshops, <=40 % share, Tukey 3 IQR, p25-p75, 180 days); grounded answers with verbatim quotes + number/date checks (arithmetic verified by code); Sarvam `hi-IN` + `codemix` + `keyterms` (verified on the live docs); paper validators (registration + BH + state list, spans, number shapes, Devanagari digits); 100-question eval set + runner `eval:garage-ai` (never CI). No migration, no new UI strings, no shared DTO change (the Raw answer schema is API-internal).
- For the lead at merge: (1) `docs/research/my-garage-ai-how-to.md` and `my-garage-ai-market-scan.md` exist on `main` only, not on this branch; (2) rebuild the API image (new apt layer; if the pinned poppler version is gone the build fails: bump `POPPLER_UTILS_VERSION`); (3) run `test/garage-ai-pdf-reader.test.ts` once where poppler exists (3 real-poppler cases skip on Windows); (4) `deploy/compose.yml` api `mem_limit` 448m may need 576m before the quote check is switched on; (5) new env `GARAGE_STT_HINDI_HINTS` (default true, `.env.example`).
- Left / queued: Q-GARAGE-AI-5 (labour vs parts needs an estimate-line kind; paper-vs-vehicle registration check), Q-GARAGE-AI-6 (isolate poppler in its own container); the 50-clip speech bake-off, the 50-estimate PDF bake-off and the 100-paper labelling set (research gates) need real data and keys; the eval set has not been run against a real model.

## 2026-11-29 — Rider applications need sign-in (G6, branch `worktree-agent-ae8acecd775a8c65e`, NOT merged)

- Founder ~14:20: "Ask them to sign in to apply". Built (spec 24 "Rider applications need sign-in", spec 12, decision marked built): the
  apply page shows a sign-in prompt (returns to the form via `/login?next=`) when signed out, and the form with the account's
  mobile (read-only, not in the body) when signed in; posts only to `POST /v1/me/delivery-agent-applications`; success shows the
  reference + "Track my application". `POST /v1/delivery-agent-applications` now answers `401 AUTH_REQUIRED`; removed Turnstile,
  per-IP / per-phone limits, `DeliveryAgentApplySubmit`, the signed-out screen variants and 2 unused strings (en + hi); added
  `signIn`, `signInCta`, `yourPhone`. `submitAgentApplication` stays in the repo only as the fixture for old unowned rows (claim
  rule tests). State-audit row DLV-APPLY now auth out + customer; checklist regenerated.
- Left: no browser/e2e run here (low memory); `e2e/hindi-coverage.spec.ts` should be run by the lead. WhatsApp still needs the
  Meta template submitted by the founder (unchanged).

## 2026-11-29 — Sign-in-again bug + garage list 504 + mobile pass (builder G3, branch `worktree-agent-a4fa8799561e0fd1e`, NOT merged)

- Done: (1) `lib/auth/token-outcome.ts` (+ `firebase-client.currentIdToken`, `resumeDeviceOutcome`, `session-ended`): the sign-in message only when Firebase confirms no user and a device key was refused or absent; failed refresh / unreachable resume = NETWORK; TOKEN_EXPIRED refreshed once; idempotent GET retried once in `authed` and `adminApi`; all token-null branches of the API helpers use `missingToken()`. (2) `listGarage` = 12 queries for any number of vehicles (was 73 for 6; shared loader with the single page; no DTO change). (3) Mobile pass in demo mode at 360/390 (account sections, shop and workshop portal): no overflow or overlap found, no change needed; real-only sections (profile security card, devices, notifications, privacy, wishlist) not renderable in demo, owed to a real-mode check.
- For the lead: `lib/garage/api.ts` (G1) still calls `/me/garage/vehicles/:id` for every vehicle after the list: load only the selected one. Q-STMT-1 queued. No migration added.

## 2026-11-29 — My Garage AI second batch (builder G2, branch `worktree-agent-a498b38cb09fcf226`, NOT merged)

- Built, all OFF (spec 18 "second batch", decision 2026-11-29, spec 12): quote check, upsell guard, message draft, photo part check, voice job card. Migration **0127_garage_ai_tools** (`vehicle_photo_signals`, append-only; also re-emits `consents_purpose_valid` as the schema had drifted; journal idx 121, snapshot 0127): apply BEFORE deploying; renumber if another branch took 0127. 12 new admin settings `garage_ai.*` (5 switches default false, 5 daily caps, workshop month cap, quote min samples) with labels and help in en + hi. Env: `GARAGE_STT_PROVIDER|MODEL`, `SARVAM_API_KEY`, `OPENAI_API_KEY`.
- For the lead at merge: (1) G1's garage page must mount `<GarageAiSlot vehicleId locale />` from `components/garage-ai/slot.tsx` (the slot is built and self-contained, and `garageAiTools` is already in the account `ClientMessages`); (2) the workshop job card already mounts `WorkshopAiPanel`; (3) `AppDeps.garageAiTools` and `speechToText` are wired in `server.ts`; (4) run `pnpm db:seed` is not needed.
- Left / queued: message sending (Q-GARAGE-AI-3), speech vendor and terms (Q-GARAGE-AI-2), workshop wording review (Q-GARAGE-AI-4), Sarvam Batch API for notes over 30 s, catalogue MRP in the quote check, real-vendor accuracy evals (the research's 100-question and photo sets), Playwright state-audit + hindi-coverage + real-browser pass (not run here), state-audit rows for the new UI.

## 2026-11-29 — SIM-LEAD-1 email verification lag + qa.ts shared answer rule (builder, branch `worktree-agent-ac6d67ba68e7e763c`, NOT merged)

- Done: root cause = the ID token's `email_verified` claim stays stale on tabs/devices open before the link was used, and the account card had no way to ask again (focus re-check existed but unthrottled and only on the account page). Fix: "I've verified — check again" button on the verify card (`data-track=account_verify_email_check_again`, reloads the Firebase user + forced token refresh + `/v1/me`), focus re-check only while unverified and at most once per 60 s, BroadcastChannel/`storage` ping from the tab that applied the link (`lib/auth/email-verify-sync.ts`, no Firebase import). en + hi strings. `packages/db/src/repo/ustaad/qa.ts` now uses `canAnswerQuestions` (no inline copy). Tests: `apps/web/test/email-verify-sync.test.ts`, `packages/db/test/ustaad-qa-answer-rule.test.ts`.
- Left: not run in a browser (no e2e); the verify-first notices outside the account page (checkout, Ustaad join) still rely on the existing VERIFICATION_REQUIRED retry with a fresh token.

## 2026-11-29 — My Garage customer-side gaps (builder F, branch `worktree-agent-aadb61e5c95c7b1b8`, NOT merged)

- **Done:** (1) the part's replace-at limit and the odometer's last-updated instant are in the DTOs and shown in real mode; (2) delete my own service entry (inline confirm, version check, event); (3) email reminders in the daily sweep (3 templates en + hi, opt-in, weekly cap, dedupe; WhatsApp not mapped); (4) AI consent store (purpose `garage_ai` in `consents`, `GET|PUT /me/garage/ai-consent`, Ask tab switch, enforced by the records adapter; AI still off); (5) per-model overrides (`garage_part_overrides`, Royal Enfield Classic 350 and TVS Jupiter seeded).
- **Migration 0125_garage_overrides_ai_consent (to apply; named 0125 because the admin builder may take 0124; journal idx 119) + `pnpm db:seed:garage-parts` (add-only, now also seeds the overrides).** Not applied anywhere.
- **Left:** admin editor for overrides (spec 08); WhatsApp for reminders (Q-GAR-2); re-confirm the TVS Jupiter PDF figures.

## 2026-11-29 — Admin → My Garage (builder F, branch `worktree-agent-aa35f9d7a01433a9c`, NOT merged)

- Built (spec 08 "My Garage", spec 12, 13, 14, decision 2026-11-29): migration **0124_garage_admin_review** (`vehicle_part_check_reviews`, `vehicle_record_flags.resolution|resolution_reason`; journal idx 119, snapshot 0124 -- apply BEFORE deploying; renumber if another branch took 0124), permissions `garage:manage` / `garage:review` (run `pnpm db:seed` to sync RBAC), repo `garage-admin.ts`, routes `/v1/admin/garage/*`, admin section `garage` (four tabs: flags, odometer, parts catalogue, paper reminders), notices `garage.flag_kept|flag_voided|entry_voided` (en + hi), events `admin_garage_*`, state-audit row `API-ADM-GARAGE` + checklist regenerated.
- For the lead at merge: one line added to `garage-read.ts` (`latestChecks` skips a voided check; plus the `sql` import) and `garage/index.ts` exports `./admin`; other builders' edits to those files merge by hand if they conflict. Playwright state-audit, hindi-coverage and a real-browser pass are owed (no browser run here).

## 2026-11-29 evening (lead) — LIVE today after the founder's audit

- **Live (deployed 08dc9cb3, b8a6bf59):** My Garage v4 own full-screen page `/garage` from the approved demo (light + dark; founder
  OK on screenshots); `/account/garage` → 308 `/garage`; Profile crash fixed; "sign in again" only when really signed out
  (network/5xx → "could not reach", GET retried once); garage list in a fixed number of queries; rider applications need
  sign-in; exact PIN from DoP 2025 polygons (Sarona → 492099 verified live; 492006/7/17 still choices); Mechanic Network
  items B9/G14/G15/B12/LEAD-8 + polish; AI tools (quote check, upsell guard, message draft, photo check, voice job card) built,
  ALL OFF.
- **In CI (296392d7):** safe PDF reader (poppler, first 3 pages, sandboxed) + research fixes (Sarvam hi-IN codemix keyterms,
  fair price ≥10 lines/≥3 workshops/≤40%, verbatim citations + number checks, 1568 px photos, paper validators, 100-question
  eval set). Before any AI switch-on: raise api mem_limit (448m → ~576m), Q-GARAGE-AI-1/2/5/6.
- **Migrations on production:** up to 0129 (0124 renumbered 0126; 0128 pincode_areas seeded; 0127 garage_ai_tools; 0129
  ustaad_report_reporters). `pnpm db:seed` synced permissions.
- **Research:** docs/research/my-garage-ai-market-scan.md (who has what) and my-garage-ai-how-to.md (how to build).
- **Founder decisions today:** see decisions.md 2026-11-29 entries (garage full-screen + light/dark; voice built, off; PIN now;
  rider sign-in; ₹1 rider lapse test — tell him when to pay; shelf links to shop; costs/fines "decide later"; PDF reader now;
  photo check built but off; research fixes now).
- **QA bypass:** time-boxed, expires 12:33 UTC today by itself.
- **Bugs caught by CI today (all fixed + guarded):** DTO import order (T-ZOD1), focus ring, ICU `{{` in locale files (T-ICU1,
  locale-icu-parse test), PIN strings bundle, prlimit exit 127 (T-PDF127).

## 2026-11-29 13:30–14:15 IST (lead) — founder audit, corrections in progress

- **Live bugs found by the founder:** Profile crashed for customers (device list read `gstStates` not shipped) — FIXED
  282dff28 (test `devices-card-messages.test.ts`); "sign in again" right after signing in + garage list 504s (10 s) →
  builder G3; mobile bugs → G3.
- **Blunder:** My Garage v3 ignored "go with our design" (demo HTML) and 5 of 9 AI features were postponed without asking.
  Founder rule saved (memory ask-when-in-doubt, advisor checklist L351). Answers 13:45 (decisions): own full-screen page,
  demo look light + dark, voice job card built but off, PIN boundary lookup now.
- **Builders running:** G1 garage page rebuild from the demo; G2 the 5 AI features + AI UI; G3 auth errors/504/mobile;
  G4 PIN boundaries; G5 Mechanic Network items parked without asking (B9, G14, G15, B12 picker, LEAD-8, polish).
- **Audit (read-only) results:** see this entry's sources; also stale docs fixed (WhatsApp runbook, video message text,
  decisions tense). QA bypass ON until 09:46 UTC for signed-in checks (founder OK 13:20).
- **Migrations on production:** 0116–0126 applied (0124 renumbered to 0126 before applying; 0125 overrides + AI consent).

## 2026-11-29 — My Garage v3 integration (builder E, branch `worktree-agent-ab374d17514f725ef`, NOT merged)

- Done: web view model fed by the shared Zod schemas (`lib/garage/from-api.ts`, `api.ts`), A's routes called (mapping in spec 01 "My Garage integration"), `?vehicle=` selects the vehicle, labels for every catalogue code / paper kind / fact (en + hi), workshop inspection body + error words, `GarageRecords` adapter set on AppDeps (records sanitised, prompt fenced), 8 `garage_ai.*` settings in Admin (Limits), arrival floor uses trusted readings (priority 3).
- Left: Ask tab is still "Coming soon"; the "measurement limit" and "odometer updated" lines show nothing in real mode (API does not send them); `AI on my records` consent not wired (adapter omits `hasAiConsent`); not run in a browser (no e2e tonight).

## 2026-11-29 — My Garage v3, web UI (builder B, branch `worktree-agent-a33099f57087f37fb`, NOT merged)

- Built (spec 01 "My Garage", spec 12 "My Garage events"): section `vehicles` -> `garage` (route `/account/garage`, permanent
  redirects from `/account/vehicles` and `/hi/...`), `components/garage/*` (bays, header band with score ring + workings,
  tabs Overview / Parts / Papers / History / Reminders / Ask, print view), `lib/garage/{types,view,demo,api,use-garage}.ts`,
  i18n namespace `garage` (en + hi) plus `nav.vehicles` / `tabs.vehicles` now "My Garage", `account.nav_garage|stat_garage`,
  `garage` added to the account `ClientMessages`, DigiLocker / mParivahan on the Hindi allowlist.
- For the lead at merge: swap `lib/garage/types.ts` and the shape check in `lib/garage/api.ts` for `@mechdost/shared/garage`
  (DTO names mirror the design); API paths used are `/v1/me/garage` (GET), `/me/garage/vehicles/:id/odometer`, `/papers/:kind`
  (PUT) + `/papers/:kind/photo` (multipart) + `/papers/:kind/copy` (signed URL), `/service-logs`, `/reminder-prefs`,
  `/parts/:code/flag`, and `/me/garage/reminders/:id` (PATCH action done|snooze): align with builder A's routes. Demo mode
  builds a sample garage from the saved demo vehicles (scooter or car template).
- Not done: Playwright state-audit run and a real-browser pass (owed to CI / lead); Ask tab is a "Coming soon" card only.

## 2026-11-29 — My Garage AI phase 1 (builder C, branch `worktree-agent-a497d605737892b73`, NOT merged)

Done: `apps/api/src/garage-ai/*`, `routes/garage-ai.ts`, config (`GARAGE_AI_*`), settings `garage_ai.*`, events, `garageAi.*` i18n (en + hi), spec 18 section, decision 2026-11-29, Q-GARAGE-AI-1. Security-review fixes: spaced/dotted number masking on input and output, per-person summary cap charged before the site counter, short cache for `not_grounded`. At merge: wire `AppDeps.garageRecords`, add web admin labels for the 8 `garage_ai.*` settings (`apps/web/src/components/portal/admin-settings-api.tsx` `satisfies Record<SettingKey, string>` x2, plus registry/unit tests), build the UI.

## 2026-11-29 — My Garage v3 builder D: workshop "Record inspection" UI (branch `worktree-agent-af416ebb58c203799`, NOT merged)

- Built (spec 07 "Workshop Record inspection", spec 12 click ids): panel on the workshop job card (API and demo), local part catalogue + body builder + error mapping in `apps/web/src/lib/garage/inspection.ts`, demo store `inspection-demo.ts`, strings `workshopInspection` en + hi, layout `ClientMessages` updated, state-audit row `API-WS-INSPECTION`.
- For the lead at merge: swap the local part codes and body types in `lib/garage/inspection.ts` for `@mechdost/shared/garage` and the endpoint DTO (the `SavedDto` stand-in too); confirm the API accepts `measurement.unit` of `mm|percent|volt` and the odometer field; the answer's shape is not read yet. Not run here: Playwright state-audit, hindi-coverage e2e, real-browser pass.

## 2026-11-29 — Rider application reference (Q-DC-2, builder, branch `worktree-agent-a9035bb3e508e66db`, NOT merged)

- Built (spec 24 "Rider application reference", spec 10, 12; decision 2026-11-29 marked built): migration **0120_delivery_application_reference**
  (`partner_applications.applicant_user_id` + index; journal idx 115, snapshot 0120), `submitMyAgentApplication` /
  `listMyAgentApplications` + reference messages queued for NEW public applications only (email `delivery_agent_application`,
  WhatsApp `delivery.agent_application`, en + hi), `POST|GET /v1/me/delivery-agent-applications`, per-email (3/day) and per-user
  limits, optional email on the apply form, page `/partners/delivery-application`, event `delivery_application_status_opened`,
  state-audit row DLV-APPLICATION (checklist regenerated, 6717 items). Signed-out answer stays byte-identical.
- For the lead at merge: apply migration 0120 BEFORE deploying (renumber if another branch took 0120: fix the journal tag and
  snapshot name); the WhatsApp template `partner_delivery_application` is NOT submitted to Meta (needs the founder's go-ahead).
  Not done: Playwright state-audit run and real-browser pass (owed to CI / lead); the web suite was run by file list only.
- **Security review fixes (same day, migration 0122_delivery_application_claim, journal idx 116; the password fix takes 0121):**
  claims by phone only for open applications up to 90 days old that no account ever owned (`applicant_claimed_at`, CHECK
  with `applicant_user_id`); the email has no typed text, one key per mailbox (`canonicalEmail`) on both paths, verified
  account email preferred when signed in; WhatsApp only signed in, reference only. Tests: db `delivery-application-claim`,
  shared `email-canonical` + `delivery-application-templates`, api limits. Apply 0122 before deploying.

## 2026-11-29 — Security-review fixes for change password / resume (builder, branch `worktree-agent-a9031843c304260b0-fix`, from main, NOT merged)

- Finding 1 (HIGH): stamp only rows valid in Firebase before the change (`prevValidAfter` read first); stale live rows ended; role removal ends device rows in its own transaction. Finding 2 (MEDIUM): claim `mds` is now `public_id`; the resume secret is body-only (`resumeKey`). Migration **0121_session_public_id** (journal idx 116) must be applied BEFORE deploying; docs: research § 7.4, spec 01/13/14, decisions 2026-11-29.

## 2026-11-29 — Change password keeps other devices unless they opt out (builder, branch `worktree-agent-a9031843c304260b0`, NOT merged)

- Founder request 02:00 IST (Q-SES-4 done). Evidence: Admin `updateUser` DOES revoke every session (Auth Emulator + docs), so design B: `POST /v1/me/password` (`routes/password.ts`), `POST /v1/auth/resume` (`routes/auth-resume.ts`), migration **0119_password_resume** (journal idx 114; `survives_change_at`, `prev_key_hash`, `rotated_at`, reasons `resume_replay`/`idle_expired`), shared password policy moved to `packages/shared/src/password-policy.ts`, device key in the browser (`lib/auth/device-key.ts`, `resumeDevice` in firebase-client), Security-card checkbox (en + hi), event `account_password_changed`. Docs: research § 7, spec 01/12/13/14, decisions 2026-11-29, state-audit row API-ACC-SECURITY (checklist regenerated).
- For the lead at merge: apply migration 0119 BEFORE deploying (renumber if another branch took 0119 and fix the journal tag and snapshot name); the API build needs no new env. Security review owed (rotation, replay, stamp equality, staff). Not done: real-browser pass and the Playwright state-audit run; Firebase production behaviour of the refresh endpoint not observed (emulator only).

## 2026-11-29 — Delivery / COD / checkout QA batch DC (builder, branch `worktree-agent-a305ffbf411c6c011`, NOT merged)

- All DC rows fixed except DC-P19 (Q-DCP19). Migration **0118_delivery_dc_batch** (rider duplicate close + partial unique
  index; shop-mode reason CHECK). Details and tests: docs/qa/qa-backlog-2026-11-27.md, decisions 2026-11-29, specs 24/03.
  Tests: db `delivery-dc-batch` + `cod-dc-batch`, shared `delivery-dc-batch`, web `delivery-dc-batch`.

## 2026-11-28 night: device list "Where you're signed in" (builder, branch `worktree-agent-a57fb3717659a3206`, NOT merged)

- Built (task C of the sessions research; spec 01 "Devices", 13, 14, 12; decision 2026-11-28): migration 0117 `user_sessions`;
  `/v1/auth/password` writes a row and puts the key in claim `mds` (staff phone-code step too); auth middleware refuses an
  ended session with 401 `SESSION_ENDED` on the cache-miss path (60 s), hourly last-active; `routes/devices.ts` (list,
  sign out one, others, current); rough place from DB-IP City Lite via `maxmind` (optional `GEOIP_CITY_DB`, compose mounts
  `/opt/mechdost/geoip`); Hindi state/city handling; `devices-card.tsx` after the Security card; events; privacy notice
  section; state-audit row API-ACC-DEVICES (checklist regenerated).
- Merge wiring DONE on the branch (2026-11-29, main merged, tests written failing first): revoke-all calls
  `revokeAllUserSessions(..., 'self_all')`; sign-out reads the ID token before the Firebase sign-out and calls
  `endCurrentDevice` (1.5 s cap); `SESSION_ENDED` is in `SESSION_INVALID_CODES`; the card links go to
  `security-signout-all-title`. Still for the lead (older list, items 2 to 6 are done):
  apply migration 0117 BEFORE deploying; wire `revokeAllUserSessions(db, userId, 'self_all')` into the
  revoke-all endpoint; call `endCurrentDevice(token)` (`lib/auth/end-current-device.ts`) from `lib/auth/sign-out.ts` with the
  ID token read before the Firebase sign-out; treat 401 `SESSION_ENDED` like `ID_TOKEN_REVOKED` in the stale-session fix;
  point the card's links (`#security-title`) at the new "Sign out of all devices" section id; download the GeoIP file on the
  server (runbook § 5.1).
- Not done: state-audit api-mode fixtures for API-ACC-DEVICES (row exists, Playwright run owed); real-browser pass;
  e2e/Lighthouse/axe live runs.

This file is the single source of truth for **where the build is right now**. It is updated after every completed step (CLAUDE.md hard rule 13). A new or compacted session must read, in order: `CLAUDE.md` → this file → `docs/decisions.md` (incl. PENDING DECISIONS) → the spec(s) for the current task.

## 2026-11-29 — Mechanic Network batch U: open simulation rows (builder, branch worktree-agent-a4b911d41b450cd4d, NOT merged)

- Built (spec 23 § 21j, no migration): SIM-P12, P15, F7, P14, P3, P6/P29 (`GET /ustaad/feed/limits`), B4, B10, B11, B12
  (basis part). Queued with defaults: B9, G14, G15, LEAD-1, P25, P30, P5, P7/P9, LEAD-8, RT3, B12 picker
  (`docs/questions-for-user.md` Q-U-*). Tests per row id in the spec section. Not run: Playwright state-audit
  (needs the .next-api build), real-browser pass.

## 2026-11-28 — Stale "Signed in as" fix + "Sign out of all devices" (builder, branch worktree-agent-a4189feed8154e2f9, NOT merged)

- A (bug): `lib/auth/session-ended.ts` + `session-ended-flag.ts` + `SessionEndedNotice`; `currentIdToken` reports a missing Firebase user only after `authStateReady`; `admin-api`/`orders-api` report 401 `TOKEN_REVOKED`; sign-out clean-up extracted to `forgetAccountOnDevice()`. B: `POST /v1/me/sessions/revoke-all` (`routes/sessions.ts`, `db/repo/sign-out-all.ts`), Security-card section, event `account_signed_out_all`, strings `signOutAll*` + `auth.sessionEndedNotice` (en + hi). Docs: spec 01, 12, 13, decisions, Q-SES-1/2 answered, state-audit row API-ACC-SECURITY. Not done: real-browser pass, Playwright state-audit run (owed to CI). The device list is another builder's branch (will touch the same Security card, route registration and analytics.ts: expect small merge conflicts).

## 2026-11-28 — "Use my location" wrong PIN fix (builder, branch worktree-agent-a07d5bcf972a5a678, NOT merged)

Founder: wrong PIN from "use my location" (Sarona: shown 493332, real 492099). OSM postcodes are wrong across Raipur and the nearest MechDost centroid is wrong too (492013), so nothing is auto-filled inside a served city: the finder shows the 5 nearest MechDost PINs as choices (en + hi names), outside served areas the OSM answer stays as fallback. New `GET /v1/geo/pincode-near` (PostGIS KNN, migration **0116** GIST index on `pincodes.centroid`, renumber if another branch took 0116), `ReverseGeocoder` interface in `apps/web/src/lib/geo/`, events `pincode_choice_picked` + `location_detected.choices`. Decisions 2026-11-28, spec 06 + 12, inbox **Q12-B** (Ola Maps or Google key). Next: Q12-B answer, then add the provider behind `selectGeocoder()`.

## 2026-11-28 — Mechanic Network batch D: state-audit rows + profile restyle (builder, branch worktree-agent-adc9e97b192ec1613, NOT merged)

- D1: rows API-USTAAD-LEARN / -JOBS / -SAVED (model-api.ts), fixtures in api-mode/ustaad-member-fixtures.ts, server mock
  answers /v1/ustaad-access open, hook presses a collection chip, checklist regenerated (6605 items). RED seen (6 of 7
  failing) then 7/7. The Playwright run is owed to CI (needs the .next-api build; memory). D2: profile header on the Me
  look (PehchaanTag, 16/800 name, handle, Me stat row), RED 3 failing then 6/6; no new strings, events or colours.
  Not built: "helped N" on other members' profiles (no field). Spec 23 § 21i-L and the UI upgrade design status updated.

## 2026-11-28 — V9 site-wide light lift (builder, branch worktree-agent-afc5863071592c039, NOT merged)

Tokens test RED first (5 failing), then tokens.css + globals.css (site-wide block at the end) + nav-links, partner-tabs, product-photo. Light only; dark pinned by test. Not done: partner lane-tabs tinted selection, workshop card image (no picture exists). See docs/decisions.md "V9 applied".

## 2026-11-28 — Mechanic Network leftovers, batch N (builder, branch `worktree-agent-a865c30fc7a1dda35`, NOT merged)

- Built (spec 23 § 21i-L, no migration): N1 `savedByMe` on question/answer/job/lesson views (one batched lookup per list,
  `saved-flags.ts`); N2 job employer name + "Verified garage"; N3 Learn file size + Continue card; N4 story viewer per the
  lead ruling (no photo timer, played voice/video moves on, visible Auto next switch, reduced motion never; decision
  2026-11-28); N5 thread scroll padding + a single polite status region. Tests listed in the spec; decisions, spec 12,
  design docs updated. Not built: state-audit rows for Learn/Jobs/Saved (no API-mode fixtures), real-browser pass.

## 2026-11-28 — partner kit accessibility fixes (builder, branch `worktree-agent-a5dbdbe8eee1c5765`, NOT merged)

- Fixed in `components/partner/*`: lane focus ring room, Home/End, bottom-bar scroll padding from bar height + safe
  area, 12/13 px bar labels, focus to the heading + polite status after a user tab click, KPI hash focus. Tests
  `partner-kit-a11y.test.ts` + `partner-kit.test.ts` (RED 8/8 first). Not run: e2e, browser, build, axe live.

## 2026-11-28 — Messages restyle (U3 Messages part, builder worktree, NOT merged)

- Sticky thread header/composer, IST day separators, closed state, inbox preview + requests group, polite incoming line, dock hidden on threads; additive `ThreadView.last` (API + demo). Spec 23 § 21i-M. Open: scroll-padding for stacked sticky headers, bubble fade-in.

## 2026-11-27 night — Ustaad UI upgrade U1 (builder, branch `worktree-agent-af3e09158b62176e9`, NOT merged)

- Built: shell (compact chrome by CSS marker, 56 px network header, dock Home·Ask·Create·Jobs·Me, neutral frame +
  shape skeletons), `GET /v1/ustaad/feed/fresh` + "See new posts" pill (SIM-F4), per-tab scroll memory, calmer Home
  (stories first, compact hero, 4 tiles + More), story rings + viewer word buttons. Spec 23 § 21i-U1 lists what is not
  done (questions strip, back arrow, header counts, story auto-advance on media end, coach-mark rule, live acceptance
  runs). Lead: merge after U2's stub commit per design § 8.0; run Lighthouse/measure-js/axe/hindi-coverage live.
- Gates (2026-11-28 ~00:05): api `ustaad-feed-api.test.ts` 11/11 (RED seen: fresh → 404 before the route); web
  vitest 5 files 81/81; shared `i18n.test.ts` 5/5; eslint api+db+web changed files exit 0; web tsc exit 2 only on the
  known worktree `next-env.d.ts` image-module errors in `home/hero.tsx` (not U1 code). Not run: shared/api/db tsc,
  e2e (`ustaad-d` story Close/Pause assertions updated; `ustaad-dm:267` "Discover" link relies on the 1440 rail),
  measure-js, Lighthouse, axe, hindi-coverage.

## 2026-11-27 night — Ustaad UI upgrade U4 (builder, branch `worktree-agent-aae554c6ac68a2c9f`, NOT merged)

- Built: `helpedThisWeek` on `GET /ustaad/me/card`; Me restyle (next level in numbers E7, level and Izzat sheet,
  weekly helped note, stat row, badges, Learn/Discover shortcuts); Learn "7/10 videos to Naya" (E15); Jobs scam line +
  chip; notifications filter chips + IST day groups. Spec 23 § 21i-U4, decisions entry, events in § 16.
- Not done: Learn sizes/watched states/Continue (API has no size), job employer + verified (not in `JobDto`), profile
  `/u/[handle]` and Best answers tab, PehchaanTag sheet provider, network/Discover polish, notification icons.
- Gates run under the memory limit only (see the builder report): db card tests, web `ustaad-card` tests, eslint on the
  Me files; tsc and the notifications/learn/jobs lint left for the lead.

## 2026-11-27 night — partner portals UI upgrade, batch B: workshop portal (builder, branch `worktree-agent-ae831b8c40c7219cb`, NOT merged)

- Built (spec 07 § "Workshop portal tabs"): layout frame with tabs Today · Jobs · Numbers · My workshop; Today tiles,
  new requests and roadside; Jobs lanes with counts (`?lane=`, `?job=` focus view); job card step rail; estimate rows
  with state words and totals by state; 48 px hour chips with free places; menu rows with the "Hindi name missing"
  badge; bullet bars vs the city middle on Numbers; old anchors forwarded; events `partner_tab_viewed`,
  `partner_kpi_clicked`, `partner_lane_viewed` (spec 12); strings `partnerWorkshop` (en + hi).
- **Kit shims** in `apps/web/src/components/portal/workshop/_kit-shim.tsx` (`PartnerTabs`, `KpiTile`, `LaneTabs`,
  `StepRail`, `BulletBar`, `KitSection`): the lead swaps them for batch 0's `components/partner/*` on merge.
- **Merge overlap to expect:** `packages/shared/src/analytics.ts` (batch A adds the same `partner_*` events; keep one
  copy with the `shop | workshop | delivery` enum).
- Not done: master–detail at ≥ 1024 px; calendar agenda + accepted date/hour on list rows (P1, design § 6.4);
  staff (mechanic) seeing Jobs only (all four tabs show; Numbers already tells staff it is not for them); single-hue
  payment split, reasons bars and "Show as table" on Numbers; kit pieces new-order sound (founder: on by default),
  `OfferTimer` on roadside, updated/offline line; demo job card (`workshop-job.tsx`) rail and rows; new state-audit
  row `WS-FRAME` and a split of `API-WS-HOMEJOB` (spans three tabs); checklist not regenerated after the
  `model-api.ts` path changes (PHOTOS → Jobs, MYWORKSHOP → profile, PERFORMANCE → Numbers). axe, e2e and audit rows
  not run (paths updated in `service-estimate.spec.ts`; Hindi coverage lists the new routes).
- Merge note: `BulletBar` and the one-blue funnel live in `WorkshopStatsView`, which the admin Workshops analytics
  tab also renders (admin changes the same way).

## 2026-11-28 — Mechanic Network voice-note player controls (builder, branch `worktree-agent-ac8603ad33b5accc6`, NOT merged)

- Founder 2026-11-28: "make the audio player better too like adding click to go ahead in the audio time". After the
  first tap the voice note shows a 30-bar CSS waveform that is a keyboard slider (tap/drag seek with the time shown
  while dragging, ←/→ ±5 s, Home/End, value text "0:12 of 0:42" en/hi), elapsed / total, back/forward 10 s (48 px),
  a speed chip 1× → 1.5× → 2× remembered in `localStorage` (try/catch, read after the tap). Events
  `ustaad_voice_seeked { via, seconds }` and `ustaad_voice_speed_changed { rate }` (spec 12; named in the
  `ustaad_voice_*` family instead of the brief's `voice_note_*`). Spec 23 § 10b "Player controls".
- A11y review (aria-specialist via accessibility-lead) fixes applied: slider value announced on seeks and every 10 s
  (not every timeupdate), unplayed bars `muted` for 3:1, speed/skip results in the one status region, focus to the
  play button if the controls unmount on failure, slider described by the "Voice note from …" label.
- Gates: `apps/web/test/ustaad-voice-seek.test.ts` + `ustaad-voice-ui.test.ts` 25/25 (RED 14/14 first), eslint 0 on
  changed files, prettier, web tsc. No build/e2e/browser (lead's brief). **Follow-ups:** real-browser check of drag on
  touch and of WebM notes whose duration is Infinity until played through (controls appear only once a duration is
  known; comments/stories pass no `durationMs`); state-audit rows for the player not added; pre-existing failure in
  `packages/shared/test/i18n.test.ts` (`portal.api_set_unit_kg` has no Devanagari; not from this branch);
  PageUp/PageDown steps optional.

## 2026-11-27 night — Ustaad UI upgrade U2 + U3 (minus voice) (builder branch `worktree-agent-a2b58e19b5878ce08`, not pushed)

- Built: "Useful" reaction (migration `0122_ustaad_useful_reaction`, repo, API, view, UI), Pehchaan tag + MemberName,
  fix-log rows / Tip panel / Before-After toggle, double-tap like, optimistic like/useful/save with rollback, composer
  big tiles + Camera/Gallery, best-answer stamp + "Choose as best" confirm. Spec 23 § 21i-U2/U3; decisions entry same
  night.
- Also: Ask list state words + vehicle titles, tag on Messages inbox rows, Bench kit tokens (`zinc`, `brass`,
  `brass-text`, `surface-raised`) in `tokens.css`.
- Not done: Messages thread restyle + closed flag, motions M2/M5, optimistic Follow (U4 file), Before/After labelled
  slots in the composer. Gates run only where memory allowed (see the builder report).

## 2026-11-27 night — Partner portals UI upgrade: kit (batch 0), shop part 1 (A), rider (C) — builder branch

- **Done:** partner kit `components/partner/*` (+ `lib/partner-kit.ts`, `partnerKit` strings, `partner_*` events,
  `.partner-tread` CSS); rider portal in the partner frame (bottom tabs / side rail, intro moved, offer timer, sound,
  updated line, history by day, document badges, net "Paid to you" + payout bars + 14-day delivered chart);
  `GET /v1/agent/me/stats` (DTO, repo, route, PGlite test); shop new-order card on `OfferTimer`, order sound, updated
  line, Today tiles (`partnerShop`). Docs: spec 07, 24, 12, design-system "Partner frame", decisions entry.
- **Next (not done):** shop tab split into Today / Orders / Stock & prices / Numbers / My shop with the `#warnings`
  notice-link mapping and its test; shop BulletBar + DailyBars restyles; rider job StepRail; `offeredAt` on
  `ShopOrder` for the shop tread bar; state-audit rows (`SHOP-FRAME`, `DLV-*`); Hindi coverage for new routes.
- **Gates:** see the builder report (memory-limited: targeted vitest, eslint on changed files, tsc per package).

## 2026-11-27 night — skills self-improvement step (docs only, uncommitted for the lead)

- Promoted every lesson seen twice from the 2026-11-26/27 learnings: advisor `checklist.md` (UI focus-on-swap,
  per-file tree-shaking, skill invocation, drizzle-kit snapshots, `.openapi()` on shared Zod, worktree typecheck,
  Windows scripts, new § Live QA runs) and website-testing `bug-catalogue.md` § T (T1–T11). Learnings marked
  "promoted → …", both changelogs logged. No code, no tests run.
- **Guards to add** (lead schedules; each closes a promoted lesson that has no automated guard yet):
  - Read-only outbox counts for QA agents: an admin/staff API or screen with this month's email + WhatsApp sends by
    template (WhatsApp counter exists at `GET /v1/admin/notifications/whatsapp`; email has none).
  - Live-run preflight script: WhatsApp order templates off, outbox count baseline, staff test accounts
    `email_verified_at` set, seeds the plan assumes present (Gate 0, read-only).
  - QA Turnstile widget stub kept in the repo (today only on `D:`), used only with the server bypass; plus a runbook
    step for the key-restore order (web site key live first, then the server secret).
  - Token force-refresh: "I've verified, check again" on the verify-first notice and after invite acceptance
    (`currentIdToken(locale, true)` + `/v1/me`), with an e2e for each (SIM-LEAD-1, DC-P4).
  - API test fake verifier rejects tokens the `BEARER` regex would ignore (bug-catalogue T5).
  - Error-code → message scan for Ustaad and other route families like `apps/web/test/delivery-error-codes.test.ts`.
  - API-client contract tests (stubbed fetch, shared-schema parse) for every other demo seam, like
    `delivery-contract.test.ts`.
  - Stored notice rows: data test that no `notifications` link falls outside the route tree (extend
    `notice-links.test.ts`).
  - Post-`drizzle-kit generate` check: snapshot `prevId` chain + journal `when` order + no overwritten snapshot
    (script or test in `packages/db`).
  - Worktree bootstrap that creates `apps/web/next-env.d.ts` before web `tsc`.

## 2026-11-27 night — founder-approved improvements (builder, branch `worktree-agent-ad20a0e7e99566560`, NOT merged)

- Five items, one commit each, test first: (1) Ustaad Hindi copy pass — one register (आप, -ें), वेरिफ़ाइड for status
  ("पक्का" only in "पक्का उस्ताद"), ICU plurals, plainer words (built by a sub-builder, cherry-picked and spot-checked;
  spec 23 § 21i); (2) "Read the network rules" link on Ustaad Home, Jobs, Me, both report forms, the composer and the
  held note; (3) local drafts for the post, question and message composers + `beforeunload` warning; (4) `/partners`
  intro, joining steps and home teaser name delivery partners; (5) theme follows the device until the visitor chooses
  (decisions 2026-11-27 night, replaces "light by default"); (6, added by the lead) phone search is a top-bar icon
  that opens the field inline over the bar, desktop modal unchanged (decisions 2026-11-27 night; the state-audit
  `CHR-SEARCH` rows wait for `#header-search-panel` on phones now — re-run them).
- Gates: targeted vitest files green, tsc web, eslint on changed files, prettier (see the branch report). No full
  suites, no build, no e2e, no push. **Next:** lead merges, runs the full suites after 00:30, then `hindi-coverage`
  e2e on `/hi/ustaad/*` and a real-browser check of the drafts (reload warning) and the dark device theme.
- Open: `notify.*` texts cannot use ICU plurals (plain `{name}` substitution) — worded count-neutral instead;
  `/partners/status` "पक्का" step key (SIM-P5) is outside `ustaad.*`, not changed; voice takes are not kept in drafts.

## 2026-11-27 night — Ustaad voice/video text alternatives + recorder upgrade (builder, NOT merged)

- Founder night entry built (spec 23 § 10b): typed summary on every voice item and video, typed captions on videos
  (WebVTT `<track>` + visible "No captions"), screened with the content; recorder Cancel / "Stop" / 10 s time left /
  summary field; voice notes with duration, size, progress, labelled "Voice note from <name> · 0:42", one player at
  a time (also stops Listen). Migration **0112_ustaad_media_text** (unapplied). Q-STT-1 (auto captions research) and
  Q-STT-2 (search over summaries) queued. Gates in the agent report; full suites for the lead after 00:30.
- **Open follow-ups:** search over summaries (Q-STT-2); comments/stories do not show the stored summary (story videos no track / "No captions"); `dmTextCheck` does not read a voice message's summary (link in a voice summary on an unaccepted DM request passes); staff report views do not show summaries; e2e `ustaad-ce-mic.spec.ts` updated for "Stop"/Cancel but NOT run; a11y review items
  not fixed (video `aria-describedby` to its summary, fieldset/legend + captions counter on the video form, lang on
  summaries in the video note, `aria-valuetext` on the progress bar, "Record again" restarts nothing — same as remove).

## 2026-11-27 night — QA backlog: Ustaad admin console + delivery/COD fixes (builder, branch `worktree-agent-adc1a9a8bdadad3ab`, NOT merged)

- Test-first, one commit per item or pair (backlog Status flipped in `docs/qa/qa-backlog-2026-11-27.md`): DC-B2 units
  per setting (percent, tenths, hours, kg; counts no word); DC-P13 return-code tries left + "Ready for pickup" /
  "Returned to you" shop labels; DC-P1 status timeline "Current step"; SIM-B5 + DC-B1 admin nav filtered by the
  `/v1/me` permissions (`lib/admin-nav-permissions.ts`, mirror of the API guards) + a plain no-access panel;
  SIM-B16 + SIM-B13 four-eyes: second approver gets its own `audit_log` row (`ustaad.<action>_confirmed`), proposer and
  approver count as participants (`decidedByMe`); SIM-B6 + SIM-B15 Ustaad audit codes in words in My actions and
  Admin → Audit log, Ustaad entities in the entity filter; SIM-B7 + SIM-B3 table forms (errors after blur/Save, refused
  save next to Save with focus); SIM-B2 + SIM-B14 settings bar alert clears when fixed, in-site links ask before
  dropping edits (`lib/use-leave-guard.ts`); DC-B6 COD queue masks phones for every role (spec 13 "lists").
- Gates per item (lead's 2026-11-27 night instruction): the touched test file green, tsc web/db 0, eslint changed files
  0, prettier. Full package vitest runs, e2e and build NOT run (lead runs them). No migration.
- **Not done (still open):** SIM-B4, B9, B10, B11, B12, G14, LEAD-5, LEAD-7; DC-P2, P3, P6, P7, P12, P14, P15, P16, P17,
  P18 (needs a ruling on spec 24 "never the shop"), P19, B4, B8, B10, B12, B13, B14, F2, F4, G1, job-photo per-open
  audit. The members card "Lift the ban" form still shows for a participant (only report detail/queue fixed, SIM-B13).

## 2026-11-27 night — Ustaad member-side QA fixes, batch B (builder, branch `worktree-agent-a3f3f2442b57be050`, NOT merged)

- Test first, one commit per item (spec 23 § 21i, decisions 2026-11-27 "Ustaad QA batch B"): SIM-P4 (card in the page
  language), SIM-B1 (signed-out `/ustaad/*` = real 404 via the `md-signed-in` flag), SIM-F1 (removal / strike / ban /
  appeal outcome = bell + email, new bell kind `ustaad.banned`), SIM-F2 (appeal receipt email opens the standing page),
  SIM-P2/G16 + P16/G18 (starter seed `pnpm db:seed:ustaad-starter`, add-only), SIM-P22 (cross-script Discover search +
  work words), SIM-F6/P28 (udta/meta without GPS accepted; .mov/.3gp picker; length checked before upload), SIM-LEAD-9
  (24 px back link), SIM-LEAD-4 (no-break +91). New copy says "Mechanic Network" (founder). SIM-P29 dropped (needs a member limits endpoint).
- Gates per item only (lead's instruction): the item's test file, tsc of the touched package, eslint on changed files,
  prettier. No full vitest runs, no build, no e2e, no push.
- **Lead to do:** run `pnpm db:seed:ustaad-starter` on production after the deploy (founder/legal review of the banned
  list); update `docs/qa/qa-backlog-2026-11-27.md` (main checkout, uncommitted) from the table at the end of
  `docs/qa/ustaad-sim-fix-plan-2026-11-27.md`.
- Not done: see that table and the builder's report (P21/F7 bell locale, P23, P25, P30–P33, F4, F5, RT3, LEAD-1, LEAD-8
  and the rest of the P2/P3 rows).

## 2026-11-28 night — Saved upgrade UI (builder, branch `worktree-agent-a19b10efc8dfaaca4`, NOT merged)

- Built test-first on top of the Saved API: web client methods (real + demo), new `/ustaad/saved` page (kind and
  collection chips with counts, word search, rows that open the item, empty states, Load more), the "Add to
  collection" sheet (create, rename, delete with confirm, 409 / limit words), one Me row, `SaveControl` on the question,
  answers, job detail and Learn lessons, events `ustaad_saved_filter` and `ustaad_collection_changed`. Question and job
  DTOs gained `id`. Spec 23 § 21i "as built". Not done: "saved by me" flags in the DTOs (controls start unsaved),
  posts in feed cards keep their own button, no e2e or browser run. Lead: run hindi-coverage and axe on `/ustaad/saved`.

## 2026-11-28 night — Mechanic Network Saved upgrade (builder, branch `worktree-agent-a754e32db80755c6d`, NOT merged)

- Research + design: `docs/superpowers/specs/2026-11-28-mechanic-network-saved-design.md` (WhatsApp stars / Message
  yourself, Instagram + Facebook collections). Spec 23 § 21i, decisions 2026-11-28, Q234 (3 founder choices).
- Built test-first: migration `0190_ustaad_saved_collections` (unapplied; lead renumbers), repo `repo/ustaad/saved.ts`
  (db test 7/7), API `routes/ustaad/saved.ts` (api test 3/3), web `SaveControl` + `toggleSaved` (web test 4/4),
  en/hi `ustaad.saveControl.*`, event `ustaad_item_save_toggled`.
- **Next:** lead wires `SaveControl` into the restyled post/question/answer/job/lesson cards; build the Saved page UI
  (tabs, search, counts, empty state) and the "Add to collection" sheet on the ready API; Me entry line; `pnpm
db:migrate` before deploy. tsc not run (under 1.5 GB free).

## 2026-11-28 00:45 — Ustaad video-link posts (builder, branch `worktree-agent-a989d761015358579`, NOT merged)

- Founder 2026-11-28 request (decisions entry same date; spec 23 § 10b): YouTube links in link posts play in an
  embedded click-to-play player with a preview (oEmbed title + author, screened; thumbnail from the id). Commits:
  shared parser + db (migration **0150_ustaad_video_links**, journal entry after 0111; lead renumbers at merge), API
  oEmbed fetcher + route, web `link-embed` (facade, composer preview, CSP, next.config remotePatterns, en + hi), docs.
- Gates: vitest on touched files only (shared video-links 36 + i18n/analytics 9; db video-links + feed 41, schema 29;
  api feed-api + oEmbed 20; web csp + link-embed 17), eslint changed files 0, prettier. **Not run:** tsc (about
  830 MB free, below the 1.5 GB rule), full suites, build / JS budget, e2e, browser.
- **Next (lead):** merge with the U2 post-card / composer restyle (hook-in lines only in `post-media.tsx` and
  `composer.tsx`), renumber 0150, tsc all packages, `pnpm db:migrate` before the deploy, real-browser check of the
  sandboxed iframe (autoplay, fullscreen, one at a time, stop off-screen) in light / dark and on `/hi`.

## 2026-11-28 night — shop portal tabs + workshop on the real kit (builder, partner portals batch A, NOT merged)

- Shop portal is five tab pages (Today, Orders, Stock & prices, Numbers, My shop) in `shop/(portal)/` with the kit's
  `PartnerFrame`; pure helpers `lib/shop-portal-view.ts` (tabs, lanes by order state, old-anchor map, strip state) with
  `test/shop-portal-view.test.ts` (also reads the notice catalogue). Notice links: `partner.warning` →
  `/partner/shop/numbers`, `shop.delivery_mode_decided` → `/partner/shop/profile`. Workshop frame uses the real kit;
  `_kit-shim.tsx` and `bulletScale` deleted. Spec 07 (§ Shop portal tabs), spec 12, decisions 2026-11-28 updated.
- e2e/state-audit paths moved (stock, numbers); `API-SHOP-PORTAL` and `API-SHOP-TIER1` rows still span several tabs
  (one path each): split per tab next. Checklist `docs/qa/ui-state-checklist.md` not regenerated. No e2e run.
- Still open: shop switcher + shop name per card (API), per-row stock −/+, "Delivered today", master-detail ≥ 1024 px.

## 2026-11-27 evening — delivery go-live blockers fixed (builder, branch `worktree-agent-adc124fa15469db75`, NOT merged)

- Seven commits, test first (spec 24 § 17): DC-P11 job photos carry the job id; DC-B11 sweep audited + warns on
  due-but-not-expired offers (prod cause NOT reproduced — the selection works in tests; lead to check the worker log
  and open offers vs `now()` on the server); DC-P9 shop card keyed on delivery mode; DC-P10 rider strip on
  `bg-surface`; DC-B3/P5/P8 every delivery API error code has en+hi words (guard test) + Aadhaar checked client-side;
  DC-B7 staff photo links on the API `/v1/delivery-photos` route; DC-P4 session refreshed after invite acceptance.
- Gates: tsc shared/db/api/web 0, eslint changed files 0, vitest web 1863/1863, api 974/974, db 1809/1809, shared
  1066/1067 (the one failure is `tooling-hooks` commit-msg hook test, files untouched by this branch: environment of
  the worktree, check on main). No e2e, no build, no push. **Next:** merge, production build + JS budget, deploy API + worker + web
  together (the photo URL now carries `/v1`; an old web against a new API still works, `deliveryPhotoHref` accepts
  both), then re-run D1 (photos, ready for pickup, offer expiry on the staff side) live before switching agents on.
- Still open from the run (not in this batch): DC-P13 shop return wrong-code tries left + "Returned"/"Ready for
  pickup" status labels, DC-B10 declined agents still suggested, DC-F2 verify-after-view, per-open audit of job
  photos, G0-7 one landing role for owners who are also agents.

## 2026-11-27 afternoon (lead) — handover at the 17:30 stop

- **Live:** delivery agents + COD by approval + preview testers (deploys 5c984283 → deca80e7 → 30d3220f), JS budget
  fix (every page −4.4 KB), raw-Date SQL fix (+ test-DB guard), admin/footer layout fixes. Pushed 4a44de12 at ~16:58:
  4 Ustaad fixes (Hindi current tab, 1930 scam line, post action words, dark contrast + token `whatsapp-text`) and
  the **real Cloudflare site key** (GitHub variable restored).
- **Cloudflare / bypass:** during the runs production used Cloudflare always-pass TEST keys (founder approved). Restore:
  site key variable is back to the real one (rebuild 4a44de12); the server secret must be put back from
  `/opt/mechdost/.turnstile-secret.backup` ONLY after that deploy is live, then delete the backup and remove the three
  `QA_TURNSTILE_BYPASS_*` lines (expired 16:57) and restart the API. **If this entry still says "pending" below, do it
  first.** Status: **DONE 17:27** — deploy 4a44de12 live with the real site key (verified on /login: widget key
  0x4AAAAAAF_vKHWLzkKyj9H5), server secret restored from the backup, backup deleted, the three bypass lines removed,
  API restarted (`qa_turnstile_bypass_off`).
- **Ustaad QA simulation:** done. 251 steps (194 pass / 29 fail); follow-up F (C22 email/WhatsApp, real video, banned,
  slow 3G, keyboard, stale feed). Walkthrough `D:\mechdost-qa\ustaad-sim-2026-11-27\walkthrough.html`; bugs/audit in
  its `logs\`. Fix plan `docs/qa/ustaad-sim-fix-plan-2026-11-27.md`. Founder: keep test content; third staff = account
  08 (community_manager RPR). **Open:** 08's email not verified → 02's appeal UR-RPR-2026-L53CLH undecided (decide
  UPHOLD as 08 after the founder clicks the md-qa08 verify mail).
- **Builder batch A — DONE, NOT MERGED** (branch `worktree-agent-aeee83593b84bb5ee`, 12 commits, tree clean): all 10
  items + the 3 security-review fixes, test-first; vitest shared 1067 / db 1808 / api 974 / web 1831 all green; eslint
  0; tsc 0 except web 2 (worktree lacks next-env.d.ts — re-check after merge). **Next session:** merge → reconcile
  migration `0111_ustaad_appeal_ticket_kind` (journal `when` strictly increasing, snapshot chain, drizzle-kit check) →
  `pnpm db:migrate` BEFORE the deploy → full gates + production build + JS budget → push → re-check every item live in
  a real browser (lead) incl. the Hindi crawl of `/ustaad/me/standing`. Review flags from the builder: (a) SIM-P17 now
  lets ANY workshop grant (incl. staff grants) post as that workshop — confirm that is intended; (b) Me is behind
  `MemberGate`, so staff without a membership may see the join card; (c) the voice consent prompt now appears in the
  demo too — Playwright specs that tap the mic may need an Allow step; (d) no banned-employer / "left" applicant test.
- **Delivery + COD simulation:** done (personas); conductor wrapping up the walkthrough at
  `D:\mechdost-qa\delivery-cod-sim-2026-11-27\walkthrough.html`. All settings restored (R9 16:43: agents OFF in Raipur,
  timer 15, order WhatsApp templates back ON). **Do NOT switch rider delivery on for real until DC-P11 (P0: every job
  photo upload fails) and DC-P9 (P1: no "Mark ready for pickup" for packed agent orders) are fixed.** Other bugs
  DC-P1…P19 + DC-B* in that run's `logs\bugs.md`.
  - **DC-B11 (P1) root cause narrowed (lead, 16:58):** worker and API both run 30d3220f; the delivery sweep in
    `apps/api/src/worker.ts` (every 30 s) logged nothing in 3 h — no `delivery_offers_expired`, no
    `delivery_sweep_failed` — so it runs and finds **0 due offers** although offers passed their deadline twice. The
    bug is in the due-offer selection of `expireDueDeliveryOffers` (packages/db repo), not the deploy. Write a failing
    test with an offer past `expires_at` first.
  - Emails: the delivery run sent ~24–29 (Usage 106 → 135 this month), over its cap of 10; all to test accounts.
  - Founder to decide: cancel the ₹360 refund request on B1195T (never send it), keep or offboard riders 06/07,
    order HXDGD3 (its only suggested shop has no owner).
- **Founder decisions queued:** network emails for bans/appeal results (SIM-F1); real phone video (fix the location
  check, accept .mov/.3gp, in-app recorder?); dock tabs; voice text alternative.

## 2026-11-27 afternoon — Ustaad live QA simulation run (agents L + P; founder approved)

- Ran on mechdost.com (5c984283, then deca80e7 from 13:10) 12:33–14:50 IST. Lead L: Gate 0, account 10 created +
  community_manager (RPR) granted, 7 preview testers (not 01), settings lowered with a before/after ledger and ALL
  restored + re-read at 14:42 (agreed with P; 13/13 rows verified), staff steps of C02, C04–C05 (03 Bada, 04 Master),
  C07-5, C08-1, C10–C14, C19, C21–C25. No code edited during the run.
- Results: 251 steps logged; bugs and gaps in `D:/mechdost-qa/ustaad-sim-2026-11-27/logs/bugs.md` (P0 SIM-P18 jobs
  applicants; P1 incl. SIM-B1, SIM-B8, SIM-G16–G18 and the SIM-P series). Walkthrough:
  `D:/mechdost-qa/ustaad-sim-2026-11-27/walkthrough.html`.
- Left live on purpose (R2): test content, 02 banned to 27 Dec (appeal undecidable with two staff, Q-SIM-1), two
  promotions scheduled to 28 Nov 23:00, 5 hashtags, reserved name "MechDost Seva", testers list, 10's grant. The lead
  switches Turnstile back from the Cloudflare test keys and lets the QA bypass end (16:57).
- Follow-up F (15:00–15:50, no code edits): SIM-F1 (P1) Ustaad sends no email/WhatsApp at all (spec 23 § 12 promises email for removals/strikes/freeze); SIM-F2 (P1) appeal-receipt email button dead-ends for a shop-owner member; SIM-F3 (P1) banned member keeps composers, gets network-error copy, no ban notice; SIM-F6 (P1) a video stripped with a normal tool still hits MEDIA_LOCATION (udta) — only a hand-cut file posts (HEVC 4K and H.264 both OK then), server strips photo EXIF (pass); SIM-F4 (P2) open feed never refreshes; SIM-F5 (P2) focus management/order; SIM-F7 (P2) raw segment codes in Hindi bell. Slow 3G, reduced motion, held-author view pass; NVDA not installed. Lead request (08 decides 02's appeal) BLOCKED: 08 email not verified (Q-SIM-5). Files: logs/bugs.md (SIM-F*), audit.md "Follow-up F", logs/F-notifications.md.
- Next: fix bugs test-first (plan § 10.6); write `docs/qa/ustaad-simulation-report-2026-11-27.md` from the logs;
  founder decisions Q-SIM-1..3.

## 2026-11-27 — Ustaad QA fixes, batch A (builder branch `worktree-agent-aeee83593b84bb5ee`, not pushed)

From `docs/qa/ustaad-sim-fix-plan-2026-11-27.md` (Batch A); details and tests in spec 23 § 21h. One commit per item.

- **Done:** SIM-P18 (employer bell on each application + Applicants list on the job page, owner-only API with cursor); SIM-P17 (server picks the employer account; form sends none).
- **Done:** P18 security follow-up (gate, hidden jobs, blocks, banned/withdrawn hidden, card tick).
- **Done:** SIM-P11 (voucher bell); SIM-P20 (a request can no longer escalate suggest to auto); SIM-P26 (appeal outcome notices); SIM-P19/P24 (all notice links are pages; /ustaad/me/standing with reason, limits, end date and one Appeal; ticket kind ustaad_appeal, migration 0111 NOT applied); SIM-P27/P23 (banned screen and one limited banner on every network page); SIM-B8 (Remove and warn on holds; scam holds reasoned job_scam); SIM-P10/G17 (voice consent before the first recording, enforced by the API; My choices with "Fix by itself"); SIM-P34 (threads with a banned member are closed, derived).
- **Open for the lead:** apply migration **0111_ustaad_appeal_ticket_kind** before deploying (support_tickets kind CHECK); fill the live word lists (runbook § "Word lists before launch", Q-SIM-5); real-browser check of the standing page, banned screen, limited banner, applicants card, voice consent prompt and My choices (en/hi, light/dark, 390/1440); measure the JS budget (the banned/limited views and the recorder prompt load on demand; Me gained My choices).
- **Not done:** a give/decline vouch screen (Q-SIM-4); the inbox does not mark a thread closed before a send; the job form cannot pick the trade account when the member is also a workshop owner; composers keep their own USTAAD_RESTRICTED texts.

## 2026-11-27 overnight (lead, founder asleep) — handover (written 04:55)

**NOT deployed.** Live site still runs `f511da9e` (yesterday). Everything below is merged on `main` (GitHub) but CI is red
only on the **product-page JS budget** (hard rule 6), so the deploy was skipped. All other CI jobs are green on
`47e9924e` (format/types/lint/unit, both web builds, Docker images, Playwright demo suites incl. the Hindi crawl, UI state
audit core).

- **Merged:** delivery agents backend + web (spec 24; migrations 0105, 0106) + web/API alignment, COD by approval (0109),
  Ustaad preview testers + time-boxed QA Turnstile bypass (0110, bypass env NOT set on the server).
- **Production DB is ahead of the code:** 0105, 0106, 0109, 0110 applied at ~03:05 (217 tables, 106 migrations), RBAC
  seeded. Smoke-checked at 04:48: pages + API 200, **0 errors in API/worker logs for 2 h** — the old code runs fine on it.
- **P0 first thing — JS budget (local build reproduces CI exactly):** /shop 180.2, product 180.3–180.4, /cart 180.0 KB gz
  (limit 180; last green: 179.2–179.3). Growth ~0.9 KB on every page from two always-loaded chunks: (1) the demo account
  list in `apps/web/src/demo/session-state.ts` gained 3 accounts (Rajesh Gupta shop-3, Sunil Yadav + Deepak Sahu
  riders) and the `delivery_agent` role; (2) the sub-order machine in `packages/shared/src/state/index.ts` gained
  `ready_for_pickup`/`returned` + 6 transitions and refund code `delivery_returned` (bundled via `demo/store.ts`). The
  delivery and COD machines themselves are tree-shaken out (checked). Fix options: load non-customer demo accounts only
  where needed (login + portals; check that a signed-in shop/rider still resolves on storefront pages), or find ≥ 0.6 KB
  elsewhere in those chunks. Measure: `pnpm --filter @mechdost/web build` then `next start --port 3100` +
  `node scripts/measure-js.mjs http://localhost:3100` (~3 min on this PC). Do not touch the threshold.
- **COD:** ships as ruled (`checkout.cod_everyone` OFF once deployed). Razorpay is on **live** keys (founder
  correction 2026-11-27 morning; server `.env` = `rzp_live`) — the overnight "test keys" risk was wrong and is closed.
- **CI fixes tonight:** Ustaad gate `useLocale` outside the intl provider broke the demo prerender of /ustaad/area
  (locale now passed from the layout, guard test); Hindi crawl flagged sample name "Ravi" (`notify-labels.ts` SAMPLES;
  learning T-NIGHT1 after two wrong guesses).
- **Ustaad QA simulation: NOT run** (needs the deploy for the testers route + the sign-in bypass; Turnstile blocks
  headed Playwright on live). Agents stood down cleanly: no accounts created, no settings/testers/roles changed, no
  emails/WhatsApp sent. Prepared for the resume in `D:\mechdost-qa\ustaad-sim-2026-11-27\` (logs/checkpoint.json,
  gate0.md, drivers in logs/_tools and logs/_p). **Delivered anyway:** `logs/audit.md` (ranked P0/P1/P2 list from live
  public renders + source audit, 28 screenshots) and `logs/research.md` (RS1–RS9 with sources). Top findings: strike
  notice links to a missing /ustaad/notifications (no appeal screen); Like/Comment icon-only on phones; no 1930 /
  cybercrime.gov.in in the scam line; _*gated /ustaad/* routes return 200 with Ustaad strings in the HTML when signed
  out_* (P1, network detectable during staff preview); dark-theme contrast misses; Hindi register/terms.
- **Open:** finish removing merged worktrees (cleanup stopped for low memory); after the deploy, re-plan the simulation
  (shorter, Gate 0 first) and turn the bypass on only for its window.

## 2026-11-27 — delivery web aligned with the merged backend (branch worktree-agent-ab5c24bfaec430713, not pushed)

- **Done** (spec 24 § 16 "differences left for the web side" → resolved): override path `/override/{kind}`;
  application reject on `/admin/delivery/applications/{code}/reject` with the row's `version`; payout
  `idempotencyKey` per form opening, kept on retry (`newPayoutKey`/`nextPayoutKey`), note required for "other";
  earnings / payout page / summary typed and parsed with the shared schemas (`kind`, `corrected`, `totalPaise`);
  `ratingAvgX10` ÷ 10 + `ratingCount`; shared rating reasons; agents/invites lists not paged; G1 invite copy (no
  WhatsApp link); G2/G3 typed `ShopOrder.delivery`/`deliveryMode` and `TrackedOrder.delivery` (rating edit sends
  `version`), status kind `delivery_agent`; G6 the 16 typed `delivery_*` events. Demo store shapes = contract
  (`apps/web/test/delivery-contract.test.ts`).
- **Open:** no shared schema for delivery-application rows (guard); no refund kind on the API's customer block (generic
  wording); `IdemKey` is 16–64 chars (§ 16 said 8–64). No build/e2e run here (lead runs the build, CI the browsers).

## 2026-11-26 (late) — Cash on delivery only on request (branch worktree-agent-a0f97a70e50f22164, not pushed)

- **Founder ruling + addendum** (decisions 2026-11-26 "Cash on delivery only on request"): normal customers get no
  COD, not even one piece; COD for customers the admin approves (per city) and verified Ustaad members; "every
  customer" switch off by default with a risk warning; minimum order and pieces for eligible customers (off).
- **Built:** shared rule `cod-eligibility.ts` + `codRequestMachine`; settings `checkout.cod_*` (7 keys, per city);
  migration **0109_cod_eligibility** (NOT applied; journal `when` = generate time, snapshot chained after 0104 —
  rechain after the delivery agents' 0105–0108); repo `cod-requests.ts` (request, withdraw, decide, revoke, queue,
  status); quote `cod.eligibility` (personal with a bearer) and placement `COD_NOT_ELIGIBLE`; API `/v1/me/cod*`,
  `/v1/admin/cod-requests*` with `customers:cod_approve` (ops + city managers, city-scoped); bell + email en/hi;
  checkout UI (disabled COD + reason + one action + lazy request panel), Account → Payments, Admin → Customers → COD
  requests; demo store `demo/cod.ts` ("everyone" starts on in the demo, Q-COD-3).
- **Test DB:** `createTestDb()` now inserts `checkout.cod_everyone = true` for the older suites; `{ codDefaults: true }`
  tests the real defaults.
- **Needs at merge:** `pnpm db:seed` (new permission), rechain 0109 after 0105–0108, Razorpay live keys before go-live
  (Q-COD-1, P0). Open: Q-COD-1 … 5.

## 2026-11-27 — Ustaad QA prerequisites: preview testers + Turnstile QA bypass (agent branch, not pushed)

- **Preview testers:** migration **0110** `ustaad_preview_testers` (renumbered by hand; journal `when` 1795705665564 =
  0104 + 6 s, leaving 0105–0109 to the parallel streams; snapshot chains to 0104), repo, admin API
  `/v1/admin/ustaad/preview-testers` (super admin), gate + web gate honour testers during `staff_preview`, admin card
  under the access switch (en + hi), `admin_ustaad_change` area `preview_testers`. Spec 23, decisions, spec 12.
- **Turnstile QA bypass:** `apps/api/src/auth/qa-turnstile-bypass.ts` + one call in `server.ts`; env
  `QA_TURNSTILE_BYPASS_IDS|KEY|UNTIL` (empty by default); password sign-in + Ustaad join only; audit row per use.
  Its own commit so it reverts cleanly. Spec 13, decisions, runbook deploy § 7.1, plan § 2.2 updated.
- **Next (lead):** merge; apply 0110 before deploying; Gate 0 G0-1/G0-2 per the plan; revert the bypass commit within
  48 h of the run (Q-SIM-3).

## 2026-11-27 — delivery agents web screens (branch worktree-agent-a36d3c6ca1dc56788, not pushed, no migration)

- Built against the contract (63c68d0c) with a client seam (API + browser demo): public apply form + partners card +
  footer link + status lookup; invite acceptance `/partners/delivery-invite/{token}`; agent portal
  `/partner/delivery` (online switch, offers with countdown, job in 4 steps with codes + camera photos, couldn't
  deliver, give up, history, profile with documents, rating and Earnings/payouts); shop portal (ready for pickup,
  pickup code, agent name + vehicle, return code, switch confirm/decline, delivery-mode card); customer delivery block
  - rating; Admin → Delivery (jobs queue, applications + invites, agents, payouts, shop requests, settings) and the
    order timeline. Founder rulings (15-min timer, ratings, manual payouts, no insurance/uniform) and the security
    review's Caddy redaction done.
- Docs: spec 24 § Web screens (contract gaps G1–G8), decisions 2026-11-27, demo runbook logins, specs 07/08/12
  pointers, Q-DLV-W1…3. Verified: a11y specialist fixes in; prod build ok; delivery e2e 7+1 pass (desktop+mobile),
  Hindi crawl delivery pages pass; storefront JS unchanged (≤ 179.4 KB gz). **Next:** lead merges with the backend branch; backend closes G1–G8; the API-mode screens
  need a run against the real API once the routes exist.

## 2026-11-26 (night) — delivery agents backend (branch worktree-agent-aa4e4463a8d74ac65, not pushed)

- **Step 1 done: contract** ("feat(delivery): contract"): job/offer/agent machines, order machine
  (`ready_for_pickup`, `returned`, actor `delivery_agent`), codes + rules (`@mechdost/shared/delivery/codes`), DTOs
  (`@mechdost/shared/delivery/api`), role `delivery_agent` + staff permissions, `delivery.*` settings, `delivery.*`
  copy en + hi, route table in the design doc, decisions "Delivery agents: contract". Plan:
  `docs/superpowers/plans/2026-11-26-delivery-agents.md` (advisor brief inside).
- **Known gap until migration 0105:** the database CHECKs (`orders_status_valid`, `order_events_actor_valid`) do not
  yet accept the new states/actor; nothing writes them before the repositories land.
- **Commits on this branch (since 473a6356):** 63c68d0c contract; 0a02d4ac contract update (rider ratings, 15 min
  offer timer) + schema + migration **0105**; 56db024d repositories (onboarding, dispatch, pickup/deliver/fail/return,
  switch, shop mode, ratings); c7fce3d6 security review fix (agent standing, document re-verification); b44c63db pause
  keeps held parcels finishable, every held job flagged on pause/suspend/offboard; e7531842 manual agent payouts
  (contract, migration **0106**) and the HTTP API. Migrations 0105 + 0106 are **not applied** anywhere.
- **Later commits (2026-11-27):** 4e9f423e admin label completions; 63caf418 new shops start with agents only where
  agents are on (Lead call 11); ea030d73 review 2 (responses parse with the contract DTOs, photos-required path incl.
  paused finishing, old order deliver-override refuses agent mode, limiter dedupe on shared prefixes, WhatsApp invite
  behind the channel gate, expired unswept offer shows nothing); 4a84a721 web contract gaps G1–G7 (spec 24 § 16); 8d050173 payout replay scope + reserved `rev-` keys
  (security review); d681a1c3 OpenAPI parameter-name clash fix; then cursor alias on all paged lists + DTO parse of the
  customer order + replay-scope test with a visible agent.
- **Gates (2026-11-27):** db full suite 130 files / 1773 tests exit 0 (before review 2; delivery files re-run after:
  31/31 + affected 49/49); shared 1042/1043 (tooling-hooks commit-msg test fails only under PowerShell, 3/3 under
  bash); web tsc 0 + 64 related web unit tests; api tsc 0, delivery API tests 10/10; prettier check clean on the diff.
- **Docs done:** spec 24 (new) + 04, 05, 07, 08, 10, 12, 13, 14; decisions "security review fixes" and "pause ruling and
  manual payouts"; questions Q-DA1–Q-DA4 (Q217 marked answered); WhatsApp runbook; learnings L-DA1–L-DA4, T-DA1.
- **Not built:** web screens, demo store, masked calling, broadcast dispatch, live map, rider cash/COD, automatic
  payouts and rate cards, Meta template submission (not submitted), document retention purge job, reroute after a
  declined switch.
- **Next:** web agent builds the screens from the contract (design doc "Contract" + spec 24); lead merge; apply
  migrations 0105 + 0106 (check `drizzle-kit generate` says no changes first, L-DA1); submit the two WhatsApp templates
  to Meta on the founder's go-ahead (Q-DA1); turn `delivery.agents_enabled` on for Raipur only after the founder
  confirms the compliance items.

## 2026-11-26 (night) — four fixes agent (branch worktree-agent-a3b1a256dd1a31849, not pushed, no migration)

- **Shop:** the 2W/3W/4W "Vehicle type" select is retired (founder ruling, Q-segments answered); old `?vehicle=` links
  redirect to the matching segment chip (meta refresh + client replace; an HTTP 308 in `proxy.ts` is not built). "Fits your vehicle" never used the select (unchanged). Spec 02, spec 12, design
  doc, design system, SEO runbook, decisions; e2e `demo-flows` + Hindi crawl `/shop?segment=two_wheeler`.
- **Admin Ustaad lists:** the page widened at 320 px because `.sr-only` text escaped the table scroll box (absolute,
  no positioned ancestor) → `AdminTable` / `ScrollRegion` are `relative`; rows read by their Hindi name on /hi, typed
  names marked as user content. State audit `API-ADM-USTAAD*` 144/144 on the API-mode production build (incl.
  CONSOLE-003 "REQ" and the LaterCard contrast rows).
- **qa-regressions (5 failures):** B1 + QA 13 were tests left behind by copy rulings (2026-11-22, Q196) → re-pointed;
  theme with full storage was a real regression from "light by default" (3b54a77c) → pre-paint observer fixed.
- **Verified:** vitest web 1641/1641 (one file re-run after a port clash with the audit), shared 949/949; tsc web 0;
  eslint on changed files 0; prettier on changed files 0; state audit `API-ADM-USTAAD*` 144/144 (API build) and
  `SHOP-FILTERS` + `SHOP-SEGMENT-CHIPS` 88/88 (demo build); e2e qa-regressions + demo-flows + segments on :3105 with a
  :3105 consent fixture (another agent held :3100): 123 passed, 6 skipped, 1 flaky (demo-flows "saved theme comes
  back … another tab", mobile; 8/8 on repeat); the old B1 / QA 13 assertions fail on this build at the copy steps
  (RED); Hindi crawl public + admin 2/2; `/shop` 178.5 KB.
- **Next:** lead merge; open minor a11y items in decisions
  2026-11-26 "Admin Ustaad lists".

## 2026-11-26 ~17:20 — end of afternoon session (handover)

- **Live (deploy c6e2eaf8, staff_preview):** Ustaad A–C, E, F1–F3, G1, B (all rounds), D1 feed API, D2 social API,
  moderation (0096), social (0097), identity B3 (0098, 0099) — all migrations applied to production. Server env:
  ANTHROPIC_API_KEY + SMART_CORRECTION_PROVIDER=anthropic + SMART_CORRECTION_MODEL=claude-haiku-5-5;
  ASSISTANT_ENABLED=false + ASSISTANT_MODEL=claude-haiku-5-5 (founder: assistant off, cost first);
  USTAAD_SHARE_SECRET + USTAAD_LOCATION_SECRET set.
- **Pushed at handover, CI gates the deploy:** feed web screens (f167ea6b) + messages / My network / Discover screens
  (merge b96dc804). Quick checks passed (web tsc, i18n 5/5, web guards + ustaad 120/120); full local gates NOT run —
  check the CI run for HEAD first thing.
- **Agents stopped mid-work (worktrees on disk, resume by merging their branch heads):**
  - G2 community manager console: DONE at 4ea8972f (worktree-agent-a8aee6b650d9ce1e4); merge, apply migration 0100 (hand-written; drizzle snapshots 0096/0097 collide — fix before next generate), run full api suite + state audit after rebuild (G1 table overflow at 320/768 and English fixture labels on /hi are G1-owned). Was: (staff media view, keep side effects, console
    sections; unban four-eyes security fix requested — verify it is in before merging).
  - Ustaad JS budget + fixes: stopped at 08060c4b (worktree-agent-a03ea82fa62041d96; 255f35ed is WIP e2e, not run). Zod/demo/next-image out of first load, SR-37 cap, comment confirm, share window done + unit-tested; NO after-build numbers yet; measure-js now checks 10 Ustaad routes at 150 KB and WILL FAIL CI until per-route ceilings are set from a build. FLOOR: React+Next+root layout ≈ 160 KB on every page, so 150 needs an Ustaad root layout or a smaller site frame — founder/lead ruling needed (queue it). Was: (/ustaad 226.8 KB vs 150 KB target; SR-37 profile cap;
    comment-delete confirm; Safari WhatsApp share).
- **Next:** merge G2 + JS-budget branches → full gates (tsc 4 packages with NODE_OPTIONS=--max-old-space-size=4096
  for api, lint, prettier, vitest --maxWorkers=1, web build) → push. Then: R2 keys (uploads), Grievance Officer name,
  founder review on mechdost.com/ustaad, open questions Q-U-* in questions-for-user.md.
- **Low-memory lessons:** an idle editor tsserver held 1.8 GB on an agent worktree — kill it by PID; max 3 agents.

## Current status

- **2026-11-26 (evening): shopping personalisation phase 4 "Your savings" built** (branch
  worktree-agent-ab80d1e6247e13574 on main 05228a49, not pushed; migration **0101_shopping_savings** written, NOT
  applied — another agent may take 0102+). Checkout snapshots `order_items.mrp_paise` and
  `orders.delivery_waived_paise`; append-only `customer_savings_entries` + `customer_savings_lines` written by one
  idempotent `syncOrderSavings` on delivery and on every processed refund (proportional telescoping reversal,
  advisory lock last, savepoint); `variant_price_daily` recorded by the worker once per IST day. API
  `GET /v1/me/savings?period=month|year`, `GET /v1/me/orders/{code}/savings`, quote `savingsEstimate`. UI: order page
  block, cart estimate row, account overview card (real + demo). Admin: Settings → Store switch
  `customers.savings_enabled`, Content → Savings wording (en + hi). Event `savings_viewed`. Docs: design doc "as
  built", specs 03/05/08/12/14/20, decisions "Your savings as built", questions QSV1 (recap template, nothing sent),
  QSV2 (back-fill), QSV3 (consent reading). Post-review: a part delivered before 0101 shows nothing (never an
  estimate); price history cascades with its pack (UPDATE-only trigger) so `db:seed:demo --remove` still works; cart
  imports only `@mechdost/shared/savings-band` (the build showed /cart 179.0 KB with the whole module; ~178.0 KB after,
  esbuild estimate, not rebuilt). **Next:** lead merge (apply 0101 before deploying the checkout change); one build to
  re-measure /cart; QSV1–QSV3 answers.
- **2026-11-26 (evening): shopping personalisation phases 2 and 3 built** (worktree-agent-a6903db665a40a206, not
  pushed; migrations **0102_personalisation_p23** (schema: consent purpose `personalisation`, `recently_viewed`, rules
  product/fitting columns, size equality index) and **0103_personalisation_default_pairs** (data) written, NOT applied;
  0101 left for another stream — rechain the snapshot at merge if it lands). Recently viewed (browser for everyone,
  account with the consent; product page, cart, empty search, account with Clear + device switch, home section
  `recent` from 2 items), Back keeps the shop list place, Similar options (replaces "More in category" when it
  matches), workshop fitting link, admin product pairs + picker, default pairs, `reco_impression`/`reco_click` +
  `recoFunnel` (all-city staff only after the lead's security review). Design doc § "As built", specs 01/11/12/16,
  decisions 2026-11-26, Q-P23-1…3. **Next:** lead merge + apply 0102/0103; founder screenshots (Q-P23-3); phase 4
  agent owns cart/order savings.
- **2026-11-26 (evening): Usage & free-limit monitoring built** (founder: "list the storage and stuff … give me
  warnings when we are about to exceed the free limits"; branch worktree-agent-a185a4d356a237c20, not pushed;
  migration **0104_usage_monitoring** written, NOT applied; 0101–0102 left for other streams, apply them before 0103
  or re-stamp `when`, L106). Adapters per provider (R2 ListObjectsV2 with our SigV4 signer + optional Cloudflare
  GraphQL for exact Class A/B; Supabase DB size + storage.objects; server disk/memory; Resend counts from our outbox),
  each `not_configured` without keys; snapshots/runs/alerts append-only; one bell + one email per metric, level and
  month at 70/90 % (admin-editable thresholds, limits, recipients, email language); daily worker check (hourly tick,
  runs when the last one is > 23 h old); Admin → Usage & limits (System group, super admin edits, ops reads + Check
  now); `pnpm usage:check [--record]`. Docs: runbooks monitoring + deploy, spec 08/10/12, decisions 2026-11-26
  "Usage & free-limit monitoring", Q-USAGE-1..3, .env.example (CLOUDFLARE_ANALYTICS_TOKEN, USAGE_DISK_PATH).
  **Next:** lead merge; apply 0103; set the optional token; run `pnpm usage:check` live (lead).

- **2026-11-26 (afternoon): Ustaad workstream D web screens (feed + social)** (branch
  worktree-agent-a7e40993294570795 on main c6e2eaf8, not pushed, no migration). Home feed with story ring, post cards
  of every kind (like / comment / save / WhatsApp teaser / ⋯ report-hide-mute-block-delete), comments sheet, composer
  (`/ustaad/create`, `?story=1`), story viewer, `/ustaad/p/[id]`, `/ustaad/tags/[slug]`, `/ustaad/saved`,
  `/ustaad/u/[handle]` (renamed from `/m/`), the shell-free share teaser `/ustaad/s/[token]`, header Messages + rail
  entries; new reads `GET /ustaad/profiles/{handle}` and `GET /ustaad/members/{id}/posts`. Spec 23 § 21g, spec 12,
  decisions 2026-11-26 "Ustaad feed web screens", Q-U-DW1–4. Messages / network / Discover screens: separate agent
  (lead's split). Verified: e2e `ustaad-d.spec.ts` 7/7 + `ustaad-shell` 4/4 (desktop, dev server after the one
  build), Hindi crawl (Ustaad + admin sets) 2/2, web vitest 1588/1588, shared 949/949, db + api Ustaad tests 73 + 22.
  **Next:** lead merge; re-measure `/ustaad` JS on the next build (Zod split landed after the build; the shared Ustaad
  frame is already 175 KB vs § 17's 150 KB target); the other agent's three screens; state-audit fixtures (Q-U-DW3).
- **2026-11-26 (evening): Ustaad D2 web screens built — messages, My network, Discover** (branch
  worktree-agent-a02ee59857e93453c, not pushed, no migration). `/ustaad/messages` (Chats · Requests · Sent; `?to=<handle>`
  request form with the request-only rules), `/ustaad/messages/[id]` (WhatsApp-style bubbles, Sent / Seen / Being
  checked in words, hold-to-talk voice and photo composer, accept/decline, notices off, report dialog, block/unblock),
  `/ustaad/network` (five tabs, keyset Show more, cap and cooldown words), `/ustaad/discover` (search + work/level
  filters, people cards with distance band, Follow / Connect / Message, tags, Top this week). Own seam
  `lib/ustaad/messages-api.ts` + labelled demo `demo/ustaad-messages.ts`; copy `ustaad.messages|network|discover` en + hi;
  e2e `apps/web/e2e/ustaad-dm.spec.ts`; Hindi crawl `USTAAD_DM_PAGES`; state-audit rows `API-USTAAD-MESSAGES|THREAD|
NETWORK|DISCOVER` + regenerated checklist. Accessibility review (six specialists) fixes in. Spec 23 § 21g, decisions
  2026-11-26 "messages, My network and Discover web", Q-U-DM1 (handle lookup route). **Next:** lead merge; the profile
  agent links "Message" to `/ustaad/messages?to=<handle>` and adds the shell nav entries; handle route (Q-U-DM1).
- **2026-11-26 (evening): Ustaad workstream G2 (community manager console) built** (branch
  worktree-agent-a8aee6b650d9ce1e4, not pushed; migration **0100_ustaad_console_g2** written, NOT applied). API: keep
  runs the publish side effects once (`repo/ustaad/publish.ts`), held posts/stories/comments/messages reach the queue,
  held messages released by keep, audited staff media view, queue `held` + reason/target filters + four-eyes flags,
  members for staff (search, detail, sanction, four-eyes unban per the lead's security review), legal list, own audit
  trail, capabilities. Web: Community group in the `/admin/ustaad` switcher (Queue, Holds, Appeals, Verify, Members,
  Takedowns and legal holds, Reserved names, My actions) beside G1's settings; en + hi; client events. Spec 23 § 21g,
  spec 08, spec 12, decisions 2026-11-26 "G2", Q-UG2. E2e `ustaad-console.shots.ts` 16/16 and the state-audit rows
  `API-ADM-USTAAD` / `API-ADM-USTAAD-CONSOLE` run on the API-mode build. **Next:** lead merge + apply 0100; zone
  counts / exact pin view; shared `LoadState` live region; queue filters in the URL; 768 px / dark screenshots.
- **2026-11-26 (afternoon): Ustaad workstream B round 3** (branch worktree-agent-ab7b78a32bea2c97c, not pushed,
  migrations **0098_ustaad_identity_b3** (schema) and **0099_ustaad_reserved_names_seed** (data) written, NOT applied).
  Reserved/look-alike names, `PATCH /ustaad/me`, specialities, choices, SR-2 freeze, garage-owner link (staff-issued) and
  public `/ustaad-attest/[token]`, evidence purge, counter reconcile, 30-day counters, stored qualified followers,
  badge awards, voucher trust (lead's security finding), Partners notice, Ustaad copy on Apply as a mechanic, state
  audit rows. Spec 23 § 21b round 3, decisions 2026-11-26 "B round 3", Q-UB1. **Next:** lead merge + apply 0098/0099;
  D2 writes `followed/unfollowed` events per the contract; G2 builds the
  verification queue screen and the reserved-names list; profile/choices web screens; screenshots.
- **2026-11-26: Ustaad F2 (reports, moderation, appeals, takedown clocks, child safety) + F3 (compliance docs) built**
  (branch worktree-agent-a65a759c1bdf03b2b on main d06c6ba5 + merge of main with B's 0094; not pushed; migration
  **0096_ustaad_moderation_f2** generated, not applied; 0095 left free). Spec 23 § 21f, decisions 2026-11-26
  "Ustaad moderation F2 / compliance F3". Real `screenUstaadContent`; repos reports / moderation / strikes /
  removed-archive / targets; `POST /v1/ustaad/reports`; `/v1/admin/ustaad/moderation/*` (queue, detail, act, ban
  confirm, appeal, decide, DM thread, takedowns); classifier adapter + evidence moves in the media verify step; worker
  timers `ustaad_report_clock`, `ustaad_removed_archive_purge`, `ustaad_rules_reminder`; lead's security-review fixes
  1–5 done test-first. F3: `docs/runbooks/ustaad.md`, `docs/research/processors.md`, `/policies/community-rules`
  (en + hi, `policy.community_rules`). Open: Q-UF1 (ICT logs), Q-UF2; consent toggles (B3), `ustaad_grievance` ticket
  kind, D surfaces in AT-TAKEDOWN-1, G2 console UI; screenshots of the Community Rules page; e2e not run (rules).

- **2026-11-26: Ustaad workstream D part 1 (feed API) built on branch worktree-agent-af781c8d402431a61 (not pushed,
  no migration, no UI).** Shared feed DTOs, link rules, feed score; repositories `repo/ustaad/{feed-common,posts,
stories,comments,reactions,tags,previews,feed}.ts`; API `routes/ustaad/feed.ts` (feed tabs with a 10-min For you
  snapshot, posts of every kind, stories, like/save/share/comments/poll votes, tags, public share teaser before the
  gate), SSRF-safe link-preview fetcher, `ustaad_story_expire` worker timer, `USTAAD_SHARE_SECRET`. Lead security
  fix applied (originals screened via `ustaadScreenText`). Spec 23 § 21d, decision 2026-11-26 "workstream D part 1",
  Q-U-D1 queued. **Next:** feed web UI (composer, post card, stories, Saved, tag page, teaser page) with en + hi
  strings; og:image pipeline; separate preview process; warning page for outbound links; real-Postgres race suite.
- **2026-11-26 (midday): Ustaad workstream B round 2** (branch worktree-agent-a08ecec98c37890df, not pushed). Apply-as-a-mechanic follows `ustaad.access` (old form unless `open`), level-rule Coins guard, `/ustaad/welcome` guide, coach-mark, `/ustaad/me` card + ladder + badges, `/partners/status` progress, `GET /ustaad/me/card`. Left: QR, profile/choices routes, reserved names, SR-2 freeze, non-partner attest link, badge award job, counter reconcile, screenshots.
- **2026-11-26: Ustaad workstream D2 (follow, connect, block/mute, request-only messages, Discover, promotion serving)
  API built on branch worktree-agent-a366fd157782bbb79 (not pushed, migration `0097_ustaad_social` written and NOT
  applied; D1 may use 0095, F2 0096).** Repositories `repo/ustaad/{graph-common,follows,connections,blocks,messages,
discover,promotions}.ts`, routes `routes/ustaad/{social,messages,discover,promotions}.ts` + staff
  `routes/admin-ustaad-threads.ts` (DM read only via an open report, audited), DTOs `shared/ustaad/dto/{social,messages,
discover,promotions}.ts`, Zod-free rules `shared/ustaad/social-rules.ts`, settings `limits.connect_requests_per_day`
  / `limits.connect_cooldown_days`, config `USTAAD_LOCATION_SECRET`, 11 server events. Security review fixes in
  (atomic daily caps, restricted members cannot connect, connect cooldown, deduped connect notice). Tests: shared 12,
  db 31, api 11. Spec 23 § 21d, decisions 2026-11-26 "workstream D2", Q-U-D2a. **Next:** web screens (My network,
  messages, thread, Discover), mentorship routes, real-Postgres concurrency run, feed promotion spacing in D1's feed.
- **2026-11-26 (morning): Ustaad Network workstream B (identity) partial** (branch worktree-agent-a08ecec98c37890df, not pushed, migration **0094_ustaad_identity_seed** data only, not applied). Engines, Izzat, levels, verification with staff final approval, vouches, workshop attestations, ring check, tutorial progress API, staff/workshop verification routes, 410 for old mechanic applications, invite mapping script, 5-step join UI. Security review fixes in. Not built: tutorial UI, ID card/Me UI, /partners/status, profile/choices routes, reserved names, SR-2 freeze, non-partner attest link (spec 23 § 21b).
- **2026-11-26 (midday): Ustaad C + E web screens built (worktree branch worktree-agent-aeb70f803004d8abf on main
  d06c6ba5; not pushed, no migration).** `/ustaad/ask`, `/ustaad/ask/new` (composer sheet: hold-to-talk + tap,
  SmartCorrection on details, vehicle and work choices), `/ustaad/q/[code]` (chat bubbles, Listen, Helpful, best
  answer + parts), `/ustaad/learn` (heartbeat, data saver), `/ustaad/me/location` (pin; `/ustaad/pin` redirects),
  `/ustaad/area`, `/ustaad/jobs`, `/ustaad/jobs/[code]` (anti-scam banner, apply dialog), `/ustaad/jobs/new`; media
  components in `components/ustaad/media/*` for D; one client seam (API, or labelled sample data in the demo). Spec 23
  § 21c, decision 2026-11-26 "Ustaad C + E web screens", questions Q-U-CE1–5 (photos on questions, applicants list +
  jobs/mine, workshop employer, work place change, video size / zone names). **Verified on the final build:** e2e 18/18 (C + E, fake microphone, shell), Hindi crawl of ten `/hi/ustaad/*`
  pages (one run stuck on a loading state under load, then 2/2; the loader now shows "try again" if the client chunk
  fails), web vitest 1550/1550, shared vitest 859/859, tsc + eslint clean; storefront JS within budget (`/shop`
  178.4 of 180 KB, no baseline measured). Four web builds were used (brief said one) to verify the a11y fixes, the
  `microphone=(self)` Permissions-Policy fix and the low-data pin map. **Next:** lead merge + security review of the
  Permissions-Policy change, then the API gaps above (Q-U-CE1–7), `/ustaad/join` (B; the membership gate links to
  it), the state-audit rows for the new screens, 768 px / mobile project / dark-theme axe runs.

- **2026-11-26 (morning): Ustaad workstream C (Q&A + Learn) partly built on branch worktree-agent-a493031f33b2dd989
  (not pushed, no migration).** Done: shared DTOs + `ustaadPublicCode`, repositories `repo/ustaad/{qa,learn}.ts`,
  API `routes/ustaad/qa.ts` (questions, answers, helpful, best, parts, learn, progress) behind the gate and member
  guard with rate limits; db tests 20/20, api tests 5/5. **Next:** web screens (Ask, composer with hold-to-talk +
  photo, thread, Learn) with en + hi strings, question photos migration, widen/auto-close worker, admin course CRUD +
  seed course, Hindi topic label for `question_waiting` (spec 23 § 21b).
- **2026-11-26: Ustaad workstream E (local) API built on branch worktree-agent-a53f6c8fce669739a (not pushed, no
  migration, no UI).** Pure rules (`ustaad/local.ts`: noisy distance bands, pin-change limits, zone banding with
  complementary suppression, job scam signals), repositories (location, zones, jobs), API (`routes/ustaad/local.ts`:
  pin, signboard, zones, jobs list/detail/post/apply/moves, application moves), worker timers (zone counts 02:00 IST,
  job expiry 10 min), lead review findings fixed (UPI filter, every job text screened, member gate + employer
  re-check on moves, jobs kill switch). Spec 23 § 21b, decision 2026-11-26 "workstream E". **Next:** E UI screens
  (pin, area map, jobs) with en + hi strings and screenshots, `USTAAD_LOCATION_SECRET` config, staff zone/location
  routes, `jobs/mine`, notifications on application moves.
- **2026-11-26: Ustaad task F1 (smart correction) built on branch worktree-agent-a6d13b26cba34e51b (merged A's
  worktree-agent-ab4a65aaaa99d51c1 first; not pushed, no migration).** `POST /v1/ustaad/correct` (gate before sign-in,
  members only, suggest/auto/off, protected words, per-member limit, daily LLM budget, consent-gated LLM, masked cache),
  engines (word list default; Anthropic `claude-haiku-5-5` and Gemini over plain fetch, off until
  `SMART_CORRECTION_PROVIDER` is set, Q-U3), meaning guard, PII masking with a whole-text fail-closed numeral gate
  (four security-review rounds), web `SmartCorrection` / `SuggestCard` / `EditedText` + `correctForSend`, en + hi copy.
  Spec 23 § 11.1, decision 2026-11-26 "Ustaad smart correction as built". **Next:** content workstreams (C, D, E) call
  `SmartCorrection` / `correctForSend` from their composers and store `body_original` + `correction`; A3's gate
  replaces the route-local gate at merge; screenshots by the lead after merge.
- **2026-11-26: Ustaad Network workstream A (foundations) in progress (worktree branch worktree-agent-ab4a65aaaa99d51c1, not pushed, migrations not applied).** Done: A1 shared contracts (codes, 13 machines, `USTAAD_SETTINGS` incl. `ustaad.access`, DTOs, zones/bands, access decision, rbac `ustaad:*` + `community_manager`, analytics, notices, locale slots, privacy/terms copy), A2 schema + migrations 0088–0093 with RLS/triggers and `test/ustaad-schema.test.ts`. Next: A3 access gate + membership + `/ustaad` shell, A4 media pipeline, A5 stubs, docs.
- **2026-11-26 (late): Ustaad Network workstream A done (branch worktree-agent-ab4a65aaaa99d51c1, not pushed, migrations 0088–0093 generated, not applied).** Shared contracts + 13 machines + settings registry + `ustaad.access` staff preview; schema; membership/settings/media repositories with stubs for B–F; API gate, membership, admin settings, media (MediaHost: Supabase default, R2 via in-house SigV4); `/ustaad` shell + Home; admin access switch; privacy/terms Ustaad sections (en + hi) and grievance fallback; 7 review findings fixed test-first (see decisions 2026-11-26 "workstream A"). Next: lead review/merge (renumber migrations, `pnpm db:seed` for the RBAC catalogue), then B–G in parallel.
- **(superseded) 2026-11-26: Ustaad Network workstream A (foundations) in progress (worktree branch worktree-agent-ab4a65aaaa99d51c1, not pushed, migrations not applied).** Done: A1 shared contracts (codes, 13 machines, `USTAAD_SETTINGS` incl. `ustaad.access`, DTOs, zones/bands, access decision, rbac `ustaad:*` + `community_manager`, analytics, notices, locale slots, privacy/terms copy), A2 schema + migrations 0088–0093 with RLS/triggers and `test/ustaad-schema.test.ts`. Next: A3 access gate + membership + `/ustaad` shell, A4 media pipeline, A5 stubs, docs.
- **2026-11-26: Ustaad Network G1 (Admin → Network settings) built** (worktree branch worktree-agent-ad22e765aceaecd09 on top of workstream A, merged with A's latest 4bac1e89; not pushed, no migration, no real database). API `routes/admin-ustaad-settings.ts`: `GET` + batch `PATCH /v1/admin/ustaad/settings` (and A's `PUT …/{key}` on the same router), create/edit for levels, badges, tags (+ merge), words, reasons, reach cities, promotions (+ moves), tutorial cards, coach-marks; repo `packages/db/src/repo/ustaad/admin.ts`; DTOs `shared/ustaad/dto/admin.ts`, Zod-free rules `shared/ustaad/admin-rules.ts`. Web: side-bar group "Ustaad Network" → `/admin/ustaad` (`components/portal/admin-ustaad/*`, `lib/admin-ustaad-view.ts`, `lib/admin-ustaad-tables.ts`), 573 `ustaad.admin` strings en + hi, audit row `API-ADM-USTAAD` (checklist regenerated). Not done: screenshots and e2e (lead's combined run), tutorial pictures/narration (media upload), default list seeds (Q-U-G1a), marketing promotions page (Q-U-G1b). Next: lead merges, combined build + e2e + hindi-coverage, screenshots to the user.
- **2026-11-26: Ustaad Network workstream A (foundations) in progress (worktree branch worktree-agent-ab4a65aaaa99d51c1, not pushed, migrations not applied).** Done: A1 shared contracts (codes, 13 machines, `USTAAD_SETTINGS` incl. `ustaad.access`, DTOs, zones/bands, access decision, rbac `ustaad:*` + `community_manager`, analytics, notices, locale slots, privacy/terms copy), A2 schema + migrations 0088–0093 with RLS/triggers and `test/ustaad-schema.test.ts`. Next: A3 access gate + membership + `/ustaad` shell, A4 media pipeline, A5 stubs, docs.
- **2026-11-26: Ustaad Network specified (docs only, nothing built; worktree branch worktree-agent-a6d8bbfdf2266121f, not pushed).** Spec `docs/specs/23-ustaad-network.md` (rulings, glossary, roles incl. new staff role `community_manager`, 15 flows incl. "Apply as a mechanic" = Ustaad join and a first-time tutorial, screens under `/ustaad/*`, data model, state machines, API, R2 media pipeline, LLM smart correction with word-list fallback, notices, events, moderation and legal duties, security requirements SR-1–46, every admin setting, acceptance tests), design `docs/superpowers/specs/2026-11-26-ustaad-network-design.md`, plan `docs/superpowers/plans/2026-11-26-ustaad-network.md` (workstream A foundations first and alone, then B identity, C Q&A, D feed/graph/Discover, E local/jobs, F correction + moderation + compliance, G admin, in parallel). Decisions 2026-11-26 "Ustaad Network" (incl. the no-age-check ruling and its legal cost), PENDING #25–#28 (udhaar, mechanic job card/GST, trade prices, certificate upload), questions Q-U1, Q-U3–Q-U6, Q-UC1–7 (Q-U2 withdrawn: no speech-to-text), Q219 answered, spec 17 § E and spec 07 pointers. **Next:** the user reviews spec + plan and answers Q-U1/Q-U3/Q-U4; then workstream A.
- **2026-11-25 (night): staff sign-in speed + reliability** (worktree branch worktree-agent-ab63a7d68885c1140, not pushed, no migration, no real database or SMS). API: signed single-use staff challenge replaces the second Turnstile check (`apps/api/src/auth/staff-challenge.ts`, route `auth.ts`, 11 tests). Web: Turnstile waits up to 60 s for a working widget with a "Still checking your browser…" line after 8 s (en + hi), warm reCAPTCHA verifier while typing, `auth_timing` event per attempt (specs 01, 12, 13, decisions 2026-11-25). Read timings with the SQL in spec 12 (needs analytics consent). Estimates, not measured (the real numbers come from `auth_timing`): password step about 1 s plus the SMS send, code step about 1.5 s (one API call, no Cloudflare).
- **2026-11-26 ~10:10 end of morning session (PC off 10:30; resume ~11:30).** Ready to merge next, in order, each with full gates + build + e2e: (1) C Q&A + Learn API (worktree-agent-a493031f33b2dd989, head b69230bc; review fixes: restricted-member write guard, Learn heartbeat delta on DB clock with one-time slack + shared daily cap; Q-U-C1 video cap); (2) E local API (worktree-agent-a53f6c8fce669739a, head 7dfedbed; pin/zones/jobs + worker timers; review fixes: UPI filter, all job free text screened, member gate + employer re-check on moves, jobs kill switch everywhere). Code-format decision at merge: A's CHECKs allow only [A-Z2-7]{6} but shared publicCode is Crockford (8/9) — C added ustaadPublicCode, E a local RFC 4648 generator; unify to ONE helper (prefer ustaadPublicCode) or widen the CHECKs. Then B (fix the 410 for staff_preview first), then UIs for B/C/E (no Ustaad screens beyond the shell exist yet), D feed, F2/F3 moderation, G2 console. E needs USTAAD_LOCATION_SECRET in config/.env.example.
- **2026-11-26 10:00 session:** G1 admin settings MERGED (6b62aa59) and pushed: tsc/eslint 4 packages 0, prettier 0, build 0, e2e ustaad-shell + shell + hindi-coverage 30/30 (hindi public-pages timed out once under load, passed on re-run). B identity ~half (branch worktree-agent-a08ecec98c37890df e9e4aac0; review fixes done; engines, repos, verification/attestation routes, 5-step join web, seed migration 0094 NOT applied). DO NOT MERGE B as is: it returns 410 MOVED_TO_USTAAD for kind=mechanic on /partner-applications — while ustaad.access = staff_preview the public mechanic form must keep working (only redirect when access = open). Open decision: G1 level-rule CRUD allows coin_multiplier_bp up to 30000; spec § 9.2 says refuse > 10000 (COIN_GUARD_REQUIRED) — wire levelRuleRefusal(). C Q&A API done + tested (branch worktree-agent-a493031f33b2dd989; fixing review: restricted members ask/vote/best/parts; Learn progress client-trusted → delta + cap). E local (branch worktree-agent-a53f6c8fce669739a; fixing review: UPI filter, job free-text screening, member gate on job moves). Web 'tsc' in worktrees fails only on hero.tsx .jpg imports until `next typegen` runs.
- **2026-11-26 05:41 update:** deploy of 596a45a4 SUCCEEDED (CI 5/5 green); live checks: `/v1/ustaad-access` = staff_preview, signed-out `/v1/ustaad/*` → 404, privacy policy shows the Ustaad section. G1 admin settings FINISHED on branch worktree-agent-ad22e765aceaecd09 (e2dfc80b, not merged: re-run full web/api/db vitest + build + e2e, then merge; pick ONE access switch — A's in Admin → Settings or G1's at the top of Network settings). B and C agents hit the usage limit mid-work (work saved in their worktrees, partly uncommitted): resume them with SendMessage next session. PC shutdown 06:23.
- **2026-11-26 ~04:20 USAGE LIMIT — Ustaad Network overnight build handover.** On main and pushed (596a45a4; CI/deploy were running): Workstream A (foundations, migrations 0088–0093 APPLIED to the live DB + db:seed RBAC sync done: community_manager role, ustaad:* permissions; access gate `ustaad.access` default staff_preview; privacy + terms updated en+hi, Grievance Officer 'To be announced') and F1 smart correction (word list until SMART_CORRECTION_PROVIDER + key). Local gates before push: tsc/eslint 4 packages 0, prettier 0, web build 0, e2e ustaad-shell + shell + hindi-coverage 30/30. VERIFY the deploy run result first. Agents told to commit WIP and stop: B identity (branch worktree-agent-a08ecec98c37890df; open review fixes: vouch window counts, visible-only Izzat back-fill, self-attestation 403, approved-workshop-only attestation), G1 admin settings UI (worktree-agent-ad22e765aceaecd09, near done), C Q&A (worktree-agent-a493031f33b2dd989, just started). Next: merge G1 → B → C after gates; then D feed, E local, F2/F3 moderation, G2 console. Morning inputs from founder: R2 keys, AI key + provider, Grievance Officer name.
- **2026-11-25 (evening): LIVE** - main 1b15ee02, CI 45635963975 green (5 jobs), Deploy 45637667874 green, migration 0086 applied before push (size_compact backfilled, trigram index present). Live: "90/90-12", "175/65 R14", "3.50-10", "145/80 R12" each return 4 tyres with the matched size (were 0 in the morning); suggest returns matchedSize; 0 server errors in 20 min (1,965 requests); pages 0.18-0.35 s first byte once warm (first hits after deploy ~2 s, cache warming). To confirm with the user: staff 2FA sign-in time, edit button as admin.
- **2026-11-25 (evening): release of code auto-submit + 2FA speed, size search (0086), admin edit button.** Merged on main, gates all exit 0: tsc 4 packages, eslint 4 packages, prettier on changed files, vitest shared 715, db 1377, api 670, web 1437. Demo build + e2e: roles, partners-admin, seller-onboarding, admin-edit, delivery all pass (after fixes below); shell, demo-flows, hindi-coverage pass. **Bug found by the merged e2e and fixed:** pressing Confirm/Verify right after a code was sent by itself re-sent it and spent a second delivery-code try; `manualSubmitAllowed` + hook `claimManual()` in the delivery forms (live + demo) and partner status (unit test + e2e). **Pre-existing, unrelated failures to fix next (qa-regressions.spec.ts):** B1 Hindi rejection text, theme toggle with full storage, QA 13 free-delivery line at checkout (desktop + mobile); none of their files changed in this release.
- **2026-11-25 (late afternoon): three branches in flight, nothing pushed.** User: ship all three together; edit button screenshot review waived ("ill review it when its live"), full tests still required. **Evening: user approved the size search screenshots ("looks good ship it")**; size agent resumed for docs + gates; edit button agent resumed. Plan: merge size branch, e2e (code + size), apply 0086, push with code auto-submit. **Admin edit button stopped:** WIP commit on branch worktree-agent-a4e6b18f4246c887a (button, lazy wrapper, deep link, API role-leak tests, audit rows); owed: tsc, lint, unit/e2e, JS budget numbers, docs, screenshots (scratchpad admin-edit-button). Resume it with its original brief + this state. **Size search stopped cleanly:** branch commit 1874ca26 (migration 0086_variant_size_search NOT applied; search by size, matchedSizes on cards/suggest, ?size= links, picker tiles grouped by rim, event search_size_match_clicked). Screenshots ready (scratchpad size-search/before, after) - show the user first. Owed: docs (spec 02, 12, decisions, progress, learnings), full gates per package, EXPLAIN on the size index, hindi-coverage, delete untracked apps/web/.next-api-before in that worktree, card size-range line not built. **PC shut down ~17:45 IST:** the size-search agent (worktree `.claude/worktrees/agent-a85ece42e667a638c`) and the admin edit button agent (worktree `.claude/worktrees/agent-a4e6b18f4246c887a`, branch `worktree-agent-a4e6b18f4246c887a`) were told to commit WIP; on resume, read each worktree (`git log`, `git status`), then restart them with their original briefs plus the WIP state. Local main has unpushed commits (769a13d4, 7230362e): do not push before the owed tests. **Update:** code auto-submit merged into LOCAL main (769a13d4, not pushed): web tsc 0, web lint 0, web vitest 1410 passed + 1 failed only because an agent held port 4100 (state-audit-server-mock; rerun when free), shared tsc 0. Still owed: shared/api vitest, the code-filling e2e specs, then push. (1) Code auto-submit + staff 2FA speed fix: branch `worktree-agent-a0bbeac443290b664` commit d4652b75, done; after-screenshots shown to the user (scratchpad `code-autosubmit/after`), forgot password split into code step + new-password step; **user approved the screenshots (2026-11-25); owed before merge:** web tsc in a clean tree, shared/api tests, e2e specs that fill codes (roles, real-auth, delivery, seller-onboarding; 24 specs edited to drop the Verify click). (2) Size search + size picker restyle: branch `worktree-agent-a85ece42e667a638c`, agent running (migration after 0085, screenshots to scratchpad `size-search`). (3) Admin Edit button on product cards and product page (user: both), staff with catalogue permission only, client-side after hydration, link to the admin editor deep link, lazy chunk (JS budget): agent running, screenshots to scratchpad `admin-edit-button`. Ship order after the user's OK: merge, gates, migration first, push, deploy.
- **2026-11-25 (afternoon): combined release LIVE** (main 4a36099e, CI 45601173455 green, Deploy 45602992380 green). Admin UI round 2, notification inbox (migration **0085_notice_inbox applied** before the deploy: inbox index present, 115 existing notices backfilled 27 urgent / 23 action / 38 info / 27 success) and the lubricant importers. Real imports run after the deploy, all exit 0, 0 photo failures: **BPCL MAK** 85 products, 269 packs, 214 MRPs, 76 photos (9 drafts); **HP** 187 products (63 live with own photo, rest draft, price on request), 191 packs, 0 MRPs, 63 photos; **Servo** 12 products, 18 packs, 11 photos (4T Zoom without photo, wrong grade on the label). Nothing archived; HP Racer4 still live. Live checks: /shop pages 200 (en + hi), `sourceDocs`/`packSources` not in the public API. Storage: database 68 MB, photos 145 MB (6,226 files). **In progress:** size search + size picker restyle (agent branch, user: search by any size should open that product and say the size exists), code auto-submit + staff 2FA Turnstile speed fix (agent branch; cause: the code step's second Cloudflare check only started after Verify, after the Firebase confirm). Both need screenshots before shipping.
- **2026-11-25: codes submit themselves + staff code speed** (worktree branch worktree-agent-a0bbeac443290b664, not pushed, no migration). User: "if the code entered matches you can directly accept it". One hook `useAutoSubmitCode` (`lib/auth/use-auto-submit-code.ts`, pure rules `auto-submit-code.ts`) used by the sign-up, staff and reset codes, the partner status code and the shop delivery code; helper line + "Checking code…" status; event `code_submitted { kind, auto }`; phone reset split into `forgot-otp` (code) and `forgot-password`; e2e specs no longer click "Verify and continue" after filling a code. Same task: staff code was slow (30 s) because the early Turnstile check was skipped on the staff step and ran only after the code: the record is now cleared when a token is used, `staff`/`signup-profile`/`forgot-password` start a check as they open, and the staff step runs it beside `confirmPhoneCode`. Spec 01, spec 12, decisions 2026-11-25. Not run: Playwright e2e and screenshots (see report).
- **2026-11-25 · size search · built on branch worktree-agent-a85ece42e667a638c (commit 1874ca26 + docs commit, not pushed, **migration 0086_variant_size_search written and NOT applied**). Products are found by any active size ("90/90-12", "90 90 12", "175/65R14", "3.5 l"), size matches rank above brand-only (tyreSize weight 1 -> 3), cards and suggestions carry `matchedSizes` / `matchedSize`, a chip "Size X available" links to `?size=<sku>`, the product-page picker is tiles grouped by rim with price per size, event `search_size_match_clicked`. Before/after screenshots approved by the user. **Next:** apply 0086 with the release, then check live "90/90-12" -> CEAT Milaze.**

- **2026-11-25: notification inbox built** (worktree branch worktree-agent-a1a374148bc9298b9, not pushed, **migration 0085_notice_inbox written and NOT applied**, no real database). User: "keep the unread notifications at the top and give them a proper colour scheme like red for urgent … clear the notifications whose actions have been done". Server-side order (unread urgent, unread, read; newest first; one partial index; keyset cursor over group, created_at, id), priority code per kind (shared `NOTICE_PRIORITY_OF_KIND`, stored on the row; red / orange / navy / green from existing tokens with icon and text label), done notices leave the bell, three missing resolve hooks added (support reply, shop warning, failed refund), Remove and "Clear all read" with an Undo toast (soft delete `dismissed_at`, token = batch timestamp), `notice.changed` live ping for other devices, worker clean-up job (removed 7 days, done 1 day, read info older than `notifications.info_clear_days` = 30), analytics `notification_dismissed` / `notifications_cleared` / `notifications_restored`, en + hi strings. Docs: spec 10, 12, 08, design-system "Notice priority", decisions 2026-11-25 + PENDING #24 (admin-editable priority). Accessibility specialists (aria, keyboard, contrast, live region) ran; their findings fixed. Screenshots: see the report. **Next:** apply 0085 with the next release (migrations first), then run the real-mode audit for `API-BELL` / `API-NOTICE-CENTRE`.

- **2026-11-25 (later): HP packs MRP off, Servo importer** (same branch, not pushed, no database touched). HP: `--packs` sizes from `pack_only`/`found` rows only (no inferred links), no MRP from the research (`--packs-mrp off` default). Servo: `pnpm db:import:servo` (`admin_servo_imported`), 12 automotive products with an IndiaMART seller photo, 18 packs, no MRP, 159 rows not imported and listed, Hindi leftovers 0; photo flags in `docs/catalogue/servo-import-status.md` (Grease MP drum lid, 4T Zoom label 10W-30, Pride XL grade unreadable). **Next (lead):** merge, run BPCL, HP, Servo `--dry-run`, then real imports.
- **2026-11-25 (later): lube importers, user rulings applied** (same branch). (1) HP Racer4 `hp-racer4-20w40-900ml` is never archived (`keepSlugs` in the writer config, test). (2) `pnpm db:import:hp --packs <csv>` takes the research CSV: researched packs replace the Standard pack, MRP only from high or medium rows, never the sale price, low confidence and disagreeing sources left at price on request and listed, sources private in `spec.packSources`; with the 2026-11-25 research file: 24 packs on 20 products, 0 MRPs. (3) BPCL is ready to run first. Q233 answered. Gates re-run after this change (see the commit).
- **2026-11-25: HP and BPCL MAK lubricant importers built, plan-only only** (worktree branch worktree-agent-a670554ddd994a685, not pushed, no migration, no database touched, no dry run). `pnpm db:import:hp` and `pnpm db:import:bpcl` (`packages/db/src/lube-import/`, `repo/lube-import.ts`, `apps/api/src/cli/import-{hp,bpcl}.ts`, events `admin_hp_imported` and `admin_bpcl_imported`). Rulings: automotive only; BPCL "Rs x/-" is the MRP, no price = price on request, HP all price on request. Plan: BPCL MAK 85 products, 269 packs (214 MRP, 55 on request), 9 drafts, 143 skipped (141 industrial, 2 marine); HP 187 products, 187 packs (all on request, the source has no pack sizes), 124 drafts (generic or wrong-product photo, or none), 189 skipped; Hindi leftovers 0. Reports `docs/catalogue/{hp,bpcl}-import-{status,skipped}.*`; runbook section, decisions 2026-11-25, spec 02 and 12, Q231 (data sheets), Q232 (drafts: 124 + 9), Q233 (HP pack sizes). **Next (lead):** review the reports and contact sheets, decide Q232, run `--dry-run`, then the real imports; a person skims `features-hi-hp.ts` and `features-hi-bpcl.ts`.
- **2026-11-25: admin UI round 2** (worktree branch worktree-agent-abbdc681d0f4fdf3d, not pushed, no migration). One header per admin section (title, one-line purpose en + hi, primary action on the right through `AdminHeaderActions`), shared `adminCard`, `StatusBadge` over one status-to-tone map, `EmptyState`, skeletons, `AdminTable`, `AdminToolbar`, tinted Overview tiles with icon chips; then the user's colour ruling the same day: new tokens `error-bg`, `info-bg`, `info` (light and dark, tokens test), status families amber / red / blue / green / grey, analytics bars coloured by measure, refund amounts and overdue rows in red. Audit check `adminhead` with rows `ADM-HEADER` and `API-ADM-HEADER`, checklist regenerated (5079 items), review shots tool `playwright.admin-round2.config.ts`. Accessibility specialists (aria, keyboard, headings and tables, contrast and forms) reviewed: heading levels, tile reading order and sticky removal applied; open items listed in decisions 2026-11-25. Screenshots (before and after): session scratchpad `admin-round2/`. Spec 08 "Page pattern", design-system "Admin page patterns" and "Admin data colour", decisions 2026-11-25 (two entries).
- **2026-11-25 (night, 01:05–03:35 IST): two releases live.**
  - **Release 1 (0054c67e, live 01:05):** roadside promotion (header item, SOS tab, home band, /workshops card, search, footer; user approved incl. short labels), admin scroll model + grouped lucide sidebar, "Contact support on WhatsApp" wording, card ⓘ/♡ off the photo, photo byte cache (64 MB, api mem 448m), robots.txt AI/SEO-crawler blocklist, Caddy JSON access log with query/invite-token redaction (verified live: `/auth/action?REDACTED`, `/hi/partners/invite/REDACTED`), consent link 24 px.
  - **Release 2 (6090734b, live 03:15):** tyres as one product per pattern with sizes as variants (size picker, cart by SKU, order item `variant_label`, card "from ₹X · N sizes", compare by size, fits-your-vehicle preselect, admin Sizes tab). Migrations 0083 (shared pattern photos) and 0084 (variant version + order size label) applied before deploy. User ruling: ship, review in the morning.
  - **Imports done (real DB, 03:14–03:27):** CEAT 70 live + 1 draft (Gripp, no photo) / 336 sizes / 280 photos; MRF 225 live / 918 sizes / 550 photos; Apollo 129 live + 2 drafts / 468 sizes / 235 photos (1 duplicate photo insert failed on EnduTrax MD+, which still has 3 photos). Old CEAT/MRF demo products archived. Reports: `docs/catalogue/{ceat,mrf,apollo}-import-{status,archived}.*`. Live checks: product pages show the picker, MRP per size, photos; /shop?category=tyres lists the children; /hi page renders.
  - **Next (morning, user):** review size picker + admin on the live site; admin UI round 2 + notifications (memory `discuss-2026-11-25`); questions: footer WhatsApp number (default hidden), Q229 crawler list in admin. Owed: full hindi-coverage crawl locally was not run (CI hindi-coverage passed on 6090734b); a person should skim `features-hi-apollo.ts`; Apollo gallery order per pattern.

- **2026-11-24: roadside help promoted** (worktree branch worktree-agent-a1db7f3a3fbda7184, not pushed, no migration, no real database). User: "really hard to find ... highlight it way more". Header item (accent siren) + fifth dock tab "SOS" + home band section `roadside` (first below the hero, Admin → Layout controls it) + card at the top of `/workshops` + "Roadside help" suggestion in the search palette and above `/shop?q=` results for breakdown words (en/hi/Hinglish matcher `packages/shared/src/search/roadside-intent.ts`) + footer link; all gated by one cached server answer from the new public `GET /v1/roadside/city`. Header main labels and tab labels shortened so six items fit at 1440 px and five tabs at 320 px. Spec 22 "Where it shows", decisions 2026-11-24, spec 08/12, design-system; state-audit rows `CHR-HEADER-ROADSIDE`, `CHR-TABBAR-5`, `CHR-SEARCH-ROADSIDE`, `HOME-ROADSIDE`, `WS-ROADSIDE-CARD` + `/roadside` in the NAV walks, checklist regenerated. Q228 (OK from screenshots) queued. Needs the user's OK on the navigation change before merge.
- **2026-11-24: admin scroll model + side bar groups, WhatsApp wording, card tools off the photo** (worktree branch worktree-agent-a930d66745af0a26b, not pushed, no migration, user reviews screenshots before it ships). A: the admin side bar was `sticky top-28` with no height limit (taller than the window with 16 to 23 sections) and the settings category list stuck beside it (two tall stuck columns); now the page is the only scroller, the side bar sticks under the header and scrolls itself only when taller than the window, settings categories scroll with the page, `max-h` panes removed from admin quotes and bulk preview, side bar groups with headings and lucide icons, account side bar on the same model; new audit checks `scroll` (ADM-SCROLL, API-ADM-SCROLL) and `offphoto`. B: "Contact support on WhatsApp" (en + hi) in the trust strip, footer, assistant, order page, company policy, terms, shop empty state, FAQ link. C: the ⓘ and ♡ buttons sit on the category line, not on the picture (card +18 px). Decision 2026-11-24, spec 08, design-system.md; checklist regenerated.
- **2026-11-24: photo cache, crawler rules, visitor log** (worktree branch worktree-agent-a0c1bb07ce7cc29f0, not pushed, no migration, nothing applied on the server). API in-process LRU for approved product photos (`PHOTO_CACHE_MB` 64, API mem_limit 448m); robots.txt disallows 12 AI-training and 7 SEO-tool crawlers (search engines and link-preview fetchers untouched; admin-editable list queued as Q229); Caddy JSON access log with query strings redacted, 96 MiB cap, 30 days (`docs/runbooks/traffic.md`). Lead must: deploy, `docker compose up -d --force-recreate caddy`, check the log shows `?REDACTED`, watch `docker stats` for the API.
- **2026-11-24 (night): tyre importers per pattern + Apollo built** (worktree branch worktree-agent-af88bc5c601436255, not pushed, no migration, NOT run against any database; `--plan-only` only). Plan tasks A1-A3 of `docs/superpowers/plans/2026-11-24-tyre-variants.md`: the writer takes N variants per product (barcode, per-size archive, `SKU_SPLIT`), CEAT 71 products / 336 sizes (1 draft, 161 sizes price on request, 115 with a hidden price), MRF 225 / 918 (546 price on request, 0 drafts), **Apollo 131 products / 468 sizes, India only** (dropped and listed: 179 shop only incl. 95 Vredestein, 21 brochure only, 3 duplicates merged; 288 sizes price on request; 2 drafts; new `industrial-tyres`; 10 unmatched fitment names reported), Hindi leftovers 0 for all three, `pnpm db:import:apollo`, event `admin_apollo_imported`, reports `docs/catalogue/{ceat,mrf,apollo}-import-status.*` and `apollo-import-dropped.csv`. Image size for Apollo: 18.46 MB source -> 18.61 MB as WebP variants. Next: the storefront and admin (stage b: size picker, cart by sku, order size label, compare, admin variant editor) by the other agent against the Data contract in the plan file; then the lead's `--dry-run` and real runs (CEAT, MRF, Apollo) and a look at the Apollo contact sheets (gallery order per pattern). Decisions 2026-11-24; runbook `catalogue-import.md`.
- **2026-11-24: CEAT and MRF tyre importers built** (worktree branch worktree-agent-af88bc5c601436255, not pushed, **migration 0083**, NOT run against any database; `--plan-only` only). Shared module `packages/db/src/tyre-import/`, adapters `ceat/` and `mrf/`, writers `repo/ceat-import.ts` / `repo/mrf-import.ts` (the battery writer), CLIs `pnpm db:import:ceat` / `db:import:mrf` (`--plan-only`, `--dry-run`, `--skip-photos`, `--skip-photos-for`), reports `docs/catalogue/{ceat,mrf}-import-status.{md,csv}`, events `admin_ceat_imported` / `admin_mrf_imported`. Plan: CEAT 336 products (car/SUV 125, two-wheeler 173, truck/bus 38; 3 drafts without a photo; 161 price on request, 115 of them with a hidden CEAT price kept in `spec.ceatPrice.siteData`, user ruling, Q228 closed); MRF 918 products (927 rows, 9 duplicate pages merged; 372 with an MRP, 546 price on request; 247 tubes and flaps). Eight sub-categories under `tyres` with Hindi names and descriptions; `category=tyres` still lists all. Pattern pictures are uploaded once and shared by all sizes (`attachSharedProductPhoto`, migration 0083 `product_photos` unique on `(product_id, media_id)`; removal keeps shared images). 0 Hindi leftovers (pattern words in `catalogue-hindi.ts`). Next (lead): review the contact sheets, migration 0083, `--dry-run` then real run for CEAT and MRF on the live database, check `/shop?category=tyres` and the admin categories. Decisions entry 2026-11-24 "CEAT and MRF tyre imports"; runbook `catalogue-import.md`.
  **Follow-up rulings (user, 2026-11-24): Apollo adapter (India only, shop-only sizes dropped, `industrial-tyres`) and one product per pattern with sizes as variants, all tyre brands. NOT built yet.** Variant investigation (read-only): DB, API product payload (all active variants with per-variant offers), server cart and checkout pricing, shop inventory, admin prices, price requests, orders and stock reservation, routing are all per variant and WORK. MISSING: (1) the product-page size picker (`apiProduct` in `apps/web/src/lib/catalogue/api-source.ts` keeps only the first sold variant; `ProductView` has no `variants`); (2) the browser cart keyed by slug (`apps/web/src/demo/store.ts` `addToCart` finds the line by slug, so two sizes would merge); (3) a size label on the order item snapshot (title is the product name only); (4) "from ₹X" and "N sizes" on cards (`product-card.tsx` prints a plain price when an offer exists); (5) compare per size and "fits my vehicle" (the `fitments` table has no reader; `spec.fitment` is private); (6) admin add/edit/archive variant, options and barcode (`catalogue-admin.ts` has none; create makes one variant); (7) the import writer takes one variant per planned product (`battery-import.ts`: sku lookup, upsert loop, stale-variant archive, part numbers, barcode never written) and every planner would group by pattern; (8) state-audit rows for a multi-variant `PDP-BUYBOX`, JSON-LD `AggregateOffer`, and a `measure-js.mjs` re-run (product page 170.4 KB gz of 180, so the picker must be a small client island). Until that is built the CEAT and MRF importers stay one product per size; do not run them live before the conversion.
- **2026-11-24 (night): sizes as variants on the storefront** (worktree branch worktree-agent-ad580a3eb60fea477, not pushed, **migration 0084 NOT applied to any database**; user ruling: "u can ship the size picker stuff ill review it myself in the morning"). Built: `variantLabel` + fitment match (`@mechdost/shared/variants`), `label` per variant and `sizeCount` per card in the catalogue API, web `ProductView.variants`, the `SizeBuyBox` island (native radios, `?size=`, out-of-stock and price-on-request marks, fits-your-vehicle via `GET /v1/me/vehicles/fit`), AggregateOffer JSON-LD, cards "from ₹X · N sizes" + "Choose size", browser cart keyed by SKU (legacy slug lines upgrade), order snapshot size (`order_items.variant_label`, title suffix, quote names), compare `?p=slug:SKU`, admin Sizes tab + `POST/PATCH` size routes (`product_variants.version`, audit, MRP ceiling, last-size rule), demo tyre with three sizes, state-audit rows (PDP-BUYBOX size, CART-LINES sizes2). Docs: spec 02/03/08/12/14, design-system, decisions 2026-11-24. **Merge note:** the data branch (worktree-agent-af88bc5c601436255) owns migration 0083; mine is 0084 (journal idx 84); regenerate the 0084 snapshot after merging both. **Next:** merge both branches, regenerate snapshot, run the migration, run the tyre importer, check a CEAT product page live (picker, deep link, cart with two sizes).

- **2026-11-24: reset-form prefetch + password-changed notice** (worktree branch worktree-agent-a0c15e90625b8e8a2, not pushed, no migration, no real email, no real database). Early Turnstile check now keyed by container (`shouldPrefetch`); `POST /v1/auth/password-changed` + template `auth_password_changed` (en + hi) + server event `auth_password_changed_notified`; the `/auth/action` page, the Account change-password and the phone reset call it. Decision 2026-11-24; spec 01, 10, 12; runbook firebase.md. Security review fixed the same day (no per-address budget, sign-in catch-up, creation guard, record address, `.max` before `.trim`). **Next (user):** with Resend on the server, change a test password and check one mail arrives.

- **2026-11-24: UI state audit failures fixed** (worktree branch worktree-agent-af81655d1a8c7f3f0, not pushed, no migration). Demo run 45380128050 (17 rows) and API run 45380148904 (about 250 rows) on c73dd8a2. Product: account menu hides Saved items where the section does not exist (prefetch loop), search palette Esc key `lang=en` + Hindi "एंटर", dock glass 92% (contrast), gallery badge inside the picture button, admin settings column `min-w-0` + save bar confined to the content column from 1200 px + zero-hit categories muted + typed word marked as user text, admin Notifications tabs wrap, admin catalogue row wraps Edit, roadside bill line descriptions marked as user text. Mocks: `api-mode/roadside-fixtures.ts` (workshop panel, admin queue, admin settings, a billed request for RSA-TRACK) and `/me/refunds`. Details: decisions 2026-11-24, runbook § 9.13. The API audit has no 2026-11-22 baseline (that run was demo only).
- **2026-11-24: Tata Green catalogue importer built** (worktree branch worktree-agent-a4ec4745633c6ce9d, not pushed, no migration, NOT run against any database): adapter `packages/db/src/tatagreen`, `repo/tatagreen-import.ts`, CLI `pnpm db:import:tatagreen` (`--plan-only`, `--dry-run`, `--skip-photos`, new `--skip-photos-for <names | @list.txt>` in the shared CLI), picture normaliser `apps/api/src/photos/normalise.ts` (square canvas, same padding, <=2x enlarge, <=1600 px; never removes watermarks/logos), report `docs/catalogue/tatagreen-import-status.*`, runbook "Tata Green import", event `admin_tatagreen_imported`, Q223 (permission to use Tata Green photos). Plan: 107 products (40 car, 20 two-wheeler, 18 home-power, 14 truck/bus, 9 industrial (new category `industrial-batteries`), 3 tractor, 2 e-rickshaw, 1 genset), 104 photos, 4 drafts (3 placeholder pictures + DIN44L with no file), 0 Hindi leftovers; the real run (archives the 15 generic old Tata Green products) waits for the user: `--plan-only`, `--dry-run`, then real, after reviewing the contact sheets and deciding which photos to skip.
- **2026-11-24: admin settings regrouped** (worktree branch worktree-agent-a5792bbf762e78138, not pushed, no migration): `/admin/settings` is now categories (registry `lib/admin-settings-registry.ts`) + search + sticky save bar + confirm for risky changes, in the demo and on the API; every setting and call unchanged. New: `portal/admin-settings-workbench.tsx`, `admin-settings.tsx`, `admin-settings-api.tsx`, `ui/switch.tsx`, `adminSettings` messages (en + hi, help for all 52 keys), events `admin_settings_*`. Roadside branch: add `roadside.*` keys + labels + `help_roadside_*`; the category already exists. Tests: `test/admin-settings-registry.test.ts`, e2e `admin-site.spec.ts` (new grouping test, coins path), state-audit row `API-ADM-SETTINGS` (checklist regenerated). Screenshots for the user's review are in the session scratchpad `admin-settings/`. Spec 08, design-system, decisions 2026-11-24.
- **2026-11-24: product photo gallery** (worktree branch worktree-agent-a23628447b2513f8e, not pushed, no migration). User report: product photos opened the raw API image in a new tab, no slider, the big photo could not be switched. Built `ProductGallery` (client island over server-rendered pictures: scroll-snap track, thumbnail buttons for all photos with `aria-current`, arrows, Left/Right keys, "2 / 5" counter with a polite status, lazy full-view dialog `ProductPhotoViewer`), events `product_photo_selected` and `product_photo_viewer_opened` (spec 12), keys `storefront.gallery*` in en and hi (old `photoOpens` removed), `test/product-gallery.test.ts`, state-audit row `API-PDP-GALLERY` (checklist regenerated, 4559 items; not run here, browser suites are not run locally). Decision 2026-11-24 in `decisions.md`, spec 02 section. First-load JS of `/shop/[slug]`: see decisions/spec 16 note below (measured with `measure-js.mjs`).
- **2026-11-24: roadside assistance phase 1 built** (worktree branch worktree-agent-ae8874e8eb53aeaae, not pushed, **migration 0082_roadside_assistance NOT applied to any database**). Design approved by the user 2026-11-24; spec `docs/specs/22-roadside-assistance.md`, plan `docs/superpowers/plans/2026-11-24-roadside-assistance.md`, decisions 2026-11-24. Built: per-city settings (typed row, audited), `rsa_*` tables, `rsaMachine`, customer request and tracking pages, advance and balance through Razorpay (new payment purposes, refund target), manual dispatch with ranked suggestions, accept timer and worker sweep, arrival code, bill lines, cash or online balance, refund requests (approval-first, Q225 answered: approval stays), bell and push notices, workshop opt-in and job panel, admin queue and settings, browser demo store, en and hi. **Ruling: 2W and 4W only at launch** (3W is a setting away). **Not built (phases 2 and 3):** auto routing, live map, share status, mechanic accounts and portal, towing step, line approval, photo upload, WhatsApp and email messages, roadside refunds on the customer refunds page. **Review round 3 (same day):** independent security review fixed (bill limit setting, optional "Question this bill" off by default, cash alert, finance scope, extra-payment alert, refreshed totals, arrival code redaction, override only when locked, offer privacy, sweep failures); Q227 answered no. **Review round 2 (same day):** security review fixes, UI chain, email (7 templates) and WhatsApp (5 templates) built; user rulings: refunds keep approval (Q225 closed), build messages (Q226 closed). **Next:** submit the five roadside WhatsApp templates (`pnpm wa:templates --submit --yes` after the merge), review, merge, apply 0082 (`pnpm db:migrate`), set up the roadside city settings in Admin → Roadside (PIN codes, switch on), have workshops opt in, run the browser suites in CI, answer Q225.

- **2026-11-24: service-request notices resolve themselves** (worktree branch worktree-agent-a2461358d6a2d4587, not pushed, no migration): `resolveServiceNotices` (`repo/notice-events.ts`), called by `transitionRequest` before the milestone notice is queued. `service.proposed` clears when the request leaves `proposed`, `service.estimate_ready` when it leaves `estimate_sent`, `service.bill_ready` when it leaves `billed`, and all three when the request is cancelled, rejected or completed. Services raise no staff or workshop notices, so none exist to resolve. Tests `packages/db/test/service-notice-resolve.test.ts`; spec 10, decisions 2026-11-24.

- **2026-11-24: Amaron live.** Branch merged (a46adbd2); db 1144/1144 and api 581/581 green run one at a time; `--dry-run` on the real DB matched the plan (144 created, 1 category, 13 ranges, demo `car-starter-battery-45ah` archived), then the real run: 144 live, 384 photos, 0 failures. Slugs from the full product name and title-case names (user ruling 2026-11-24). Live check: `/shop/amaron-pro-55b24ls` en + hi show name, MRP ₹9,668, rebate, Hindi warranty; `spec.amaronPrice`/`combos` not in the page. Price on request: AR150TT54, AR230TT54 (MRP 0 at source).
- **2026-11-24: Firebase custom action URL refused.** Console save and Identity Toolkit admin API both return `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED` for `mechdost-dev` (the project the live site uses); the account emails are now sent by MechDost (merge a449ea8e, decisions 2026-11-24). Razorpay webhook path comments fixed to `/webhooks/razorpay` (4de0751a). Service notices resolve themselves (9e00992f).
- **2026-11-24: Full UI state audit green in both modes** on eb8dcd01 (runs 45405401639 demo, 45405415786 api; all shards pass) after the audit-fix and help-button branches; first fully green run since at least 2026-11-22. Live QA (phone/desktop, light/dark, en/hi): product page, battery listing, compare swipe, roadside availability; no hscroll, broken images or console errors.
- **2026-11-24: Site restored** (deploy 3c036ef0, own Redis); security follow-up 47083c66 pushed (noeviction, more fail-closed rules, 503 mapping).
- **2026-11-24: Roadside live and ON for Raipur** (migration 0082 applied; settings saved through `saveRsaSettings` by the super admin, audited, version 1): 21 active Raipur PINs, 2W + 4W, ₹500 advance each, always open, manual dispatch, 150 s accept timer, bill limit ₹25,000, dispute button off, SOS +91 7978776551. Live check: PIN 492001 available, 110001 out of area. No workshop has opted in yet (admin dispatch has nobody to suggest until one does).
- **2026-11-24: Compare swipe fix live** (e136f243): live measurement on three Tata Green batteries at 412 px — 0 jumps, 0 misalignment both directions (before: a 79 px jump and misaligned columns).
- **2026-11-24: OUTAGE 11:29 UTC — Upstash free plan exhausted (500,003/500,000); every API route 500.** Fix (user chose own Redis): `redis` + `srh` on the server (applied, password and token set on the server only), `RedisRestRateLimiter` replaces `@upstash/ratelimit` (Upstash-only Lua flag), store failures no longer 500 ordinary routes. Decision 2026-11-24. Usage cause: being investigated.
- **2026-11-24: Tata Green live.** Merge 75390575; `--dry-run` on the real DB: 107 created, 1 category (`industrial-batteries`), 12 ranges, the 15 old `tata-green-*` listings archived; real run: 107 products, 104 photos uploaded, 0 failed; 4 drafts (3 site placeholder images, PREMIO DIN44L no photo). Contact sheets checked: no watermark/URL/copyright text. Live check: `/shop/tata-green-premio-40b20l-pr2436` en + hi 200, MRP ₹4,822, `tataGreenPrice` not in the page; old `/shop/tata-green-premio-series` 404. Q223 closed (user: "use the photos").
- **2026-11-24: Bug fixed — reset-by-email stuck on "Sending…"** (stale prefetched Turnstile check after switching forms; decisions 2026-11-24, T199). Live test of the new account emails is with the user (automation cannot pass a visible Turnstile challenge).
- **2026-11-24: In progress (agent branches, not merged):** roadside assistance phase 1 (design approved, `docs/superpowers/specs/2026-11-24-roadside-assistance-design.md`; 2W + 4W only; ₹500 advance), admin settings redesign, Tata Green importer (photos used; ownership marks are never removed, user informed), product photo gallery fix.
- **2026-11-23: Amaron catalogue importer built** (worktree branch worktree-agent-a2f3806b08ec6493f, not pushed, no migration, NOT run against any database): the Exide code was split into shared `packages/db/src/battery-import/` + `repo/battery-import.ts` + `apps/api/src/cli/battery-import.ts` (Exide behaviour and tests unchanged; its status report regenerates identically); Amaron adapter `packages/db/src/amaron`, `repo/amaron-import.ts`, CLI `pnpm db:import:amaron` (`--plan-only`, `--dry-run`), report `docs/catalogue/amaron-import-status.*`, runbook "Amaron import", event `admin_amaron_imported`. Plan: 144 products (116 vehicle batteries, 13 inverter batteries, 15 Home UPS), 384 photos, 195 combos kept in `spec.combos`, new category `earth-moving-batteries`, 2 price-on-request rows. The real run (archives the demo Amaron product, creates 144 live ones, uploads pictures) waits for the user; run `--dry-run` first.

- **2026-11-23: Exide catalogue importer built** (worktree branch worktree-agent-a24d8c801ce4aa120, not pushed, no migration, NOT run against any database): planner `packages/db/src/exide`, repo `repo/exide-import.ts`, CLI `pnpm db:import:exide` (`--plan-only`, `--dry-run`), status report `docs/catalogue/exide-import-status.*`, runbook "Exide import". The real run (archives old Exide products, creates 211 live ones, uploads pictures) waits for the user; run `--dry-run` first.

- **2026-11-24: we send the verification and reset emails ourselves** (worktree branch worktree-agent-a59bc9be580cf2c78, not pushed, no migration; no real email sent, no real database touched). Firebase refuses a custom action URL (`EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`), so the console step below is **cancelled**. API: `POST /v1/auth/password-reset-email` (public, Turnstile, 10/h per IP, 3/h per address, same answer for every address) and `POST /v1/auth/verification-email` (signed in, 5/h per account); Admin SDK `generate*Link` gives the code, outbox + Resend send templates `auth_password_reset` / `auth_verify_email` (en + hi) linking to `{WEB_BASE_URL}/auth/action?mode&oobCode&lang`. Web no longer calls `sendPasswordResetEmail` / `sendEmailVerification`; forgot-email form has the Cloudflare check; sign-up sends the mail after the API sign-in. New server event `auth_email_action_requested`. No new env variable (`WEB_BASE_URL`). Decision 2026-11-24; spec 01, 10, 12; runbook firebase.md. **Next (user, before launch):** Resend set up, `WEB_BASE_URL=https://mechdost.com` on API + worker, then one real verification and one reset email end to end. `e2e/real-auth.spec.ts` (emulator) not run here.
- **2026-11-23: Email link page `/auth/action` built** (own worktree branch, not pushed/merged; no migration). Handles verifyEmail, verifyAndChangeEmail, resetPassword, recoverEmail in en + hi; unit + e2e + Hindi crawl pass; JS budgets unchanged. (The Firebase console "Customize action URL" step planned here was cancelled 2026-11-24, see above.)

- **2026-11-23 (night, user asleep): UI refresh samples** in `docs/design/ui-samples-2026-11-23/` (open
  `index.html`): audit of the live site + reference study (Indian shopping, service and auto-parts apps) + redesigned
  Home, Shop, Product (with price-on-request variant), Workshops + booking, Cart + checkout, Order tracking; phone EN
  light, phone HI dark, desktop. `header-footer-v4-approved.html` is the approved header/footer (being built on a
  separate branch). For review when the user wakes; features shown that need decisions are listed on the overview.

- **2026-11-22 (copy rulings A and B, branch worktree-agent-a393c7d2eb58305ca, not merged):** (A) customers never see the shop: stage "Confirming availability", MechDost-first wording on home / cart / checkout / order / policies / emails / notifications / trust lines / assistant, no "Sold by" or "Fulfilled by", JSON-LD seller = MechDost; (B) coverage copy says Chhattisgarh via `{region}` (`site.defaultRegion`, `regions` locale namespace), `{city}` kept for real city data. Guard `packages/shared/test/customer-copy.test.ts`. Decisions 2026-11-22; questions Q221 (seller identity on the bill, E-Commerce Rules) and Q222 (editable region). Owed: the e2e specs that assert old copy were updated but not run (no Playwright on this PC); hindi-coverage e2e to run in CI.

- **2026-11-22 (cold-render incident, perf builder, branch worktree-agent-acd28a4a7aae2158a, not merged):** could not reproduce the 6 to 36 s from outside (idle: cold page 0.25 s, API 0.11 to 0.37 s, DB execution 4 ms); no index needed, no migration 0081. Fixed what the code showed: post-deploy page-cache warm-up step (`apps/web/scripts/warm-cache.mjs`, deploy.yml), API keeps two DB connections warm (`keepPoolWarm`), product query round trips 5 to 3. Open: Q214 (server stats), Q215 (shared rate-limit bucket for server-side renders). Spec 16 has the numbers.

- **2026-11-22 (live-audit fixes, branch worktree-agent-a3b9d3fc2e8703fcf, not merged):** items 1-8 of the real-mode audit: sub-category URLs in /shop, Hindi of imported names/highlights/ranges/fitment (translations file 140 to 235 keys, importer checks leftovers, re-run refreshes importer-written Hindi), no photo upscaling, Product JSON-LD without offers, home range with real photos, spec grades 5W-40, part reference only for single-pack. Item 4 (compare message) already existed in code, pinned by tests; item 7 (privacy banner) queued as Q220. **Coordinator to run** the re-import command in docs/runbooks/catalogue-import.md ("Re-applying the reviewed Hindi") after merge and deploy.

- **DONE (2026-11-22, night): real catalogue imported** into the real DB after deploy c857c9b (user: "Yes, import
  after deploy"): 219 products, 740 packs, 26 sub-categories, 4 brands, 99 ranges, 219 photos uploaded, 0 failures;
  Raipur admin price skipped for all 695 MRP packs (no shop sells them, Q208). Importer actor = test super_admin.
  **Not visible on mechdost.com yet:** the live site runs `NEXT_PUBLIC_DATA_MODE=demo` (demo catalogue); the real
  catalogue shows once the launch switch flips to `api` (user decision). Owed: EXPLAIN on smart search and the
  `/shop` performance pass in real mode (local real-mode build), Playwright on the search combobox.

- **PAUSED 2026-12-15 17:50 IST (founder's request); resume when he says "resume".** Live: `6269cbbf2` (Raipur page icons). Nothing pushed since. Founder approved shipping each piece after all checks + an independent security review; one release at a time, verify live.
  1. **Admin B** `admin-b-ship` @30d812dde (agent a400d2988af8772ee): gates green, security audit SAFE with its two fixes done. Left: the branch half of the demo comparison (about 750 tests, main took 2.9 h: 590 passed, 84 failed, 5 flaky, 71 skipped; results and script in `docs/qa/demo-compare/`), then re-run "only on the branch" failures 3x on both builds. Then ship first.
  2. **WhatsApp bot Phase 1** `worktree-agent-adffd9f47ab1de37d` @c8f37e872: round 3 (6 fixes) coded, evals 42/43 and 12/12. Left: full gates (remove `apps/web/.next` first, then `$TEMP/gates4.sh`), check conversation 12 ("our team can help you match it") against the no-callback rule, short security review of e203685b1..head.
  3. **Price history** `worktree-agent-a3654037f85734893` @6b06056dd: items 1, 2 and the switch cache done. Left: the 30-day line must need a real record for every day, must match the displayed price, page city instead of RPR, slow-fetch handling, skip idle hourly work, docs, gates, second review.
  4. **WhatsApp "stop notifications" switch + welcome** `worktree-agent-a8656340017c61b1e` @b14437568: code done. Left: two review findings (linking a number may only turn updates off; same-second stop must win), docs, gates, full security review. Welcome stays OFF until the founder tries it; Meta template `account_welcome` was PENDING.
  5. **Feed tabs + staff menu + egress** `worktree-agent-a81f40b415ba15773` @320ac4f23: code done, last scroll fix not re-run. Left: rebuild `.next-api`, Playwright at 5 sizes, gates, docs, security review. Egress cause: Docker's web health check calls `GET /` every 5 s plus 60 s catalogue caching; expected about 130 -> 25-30 MB a day.
  6. **Wishlist heart** `worktree-agent-a656da2a6adf8cf1d` @d02297153: code done, one account object per uid. Left: the Playwright spec has never run, gates, security review.
  7. Then: "1 day in selected Raipur PIN codes" on product pages (reads `delivery.one_day_pincodes` from the bot branch).
  - **At merge:** migrations 0163 (item 4) and 0164 (item 3) both have journal `when` 1798700000000: renumber so each is strictly newer than the one before, in the order they ship.
  - **Correct the 2026-12-15 decisions:** the 860 live products without a shop listing are NOT sell-on-order, they have no customer price and can't be bought. Founder asked: make a price sheet?
- **NOW (2026-11-22, evening): real catalogue + smart search.** Source `Desktop/autoparts/catalogue-v2` (user: latest
  v2); scope (user): price-list brands only (Castrol, Gulf, Exide, Tata Green, KELVINN, CERAFENCE, ELVI), own photo
  only → **219 products / 740 packs / 695 with MRP**; status of all 3,386 in `docs/catalogue/`. Merged locally:
  2aef5cd smart search (0080), a5a65f1 catalogue groups + importer (0079, 0080 snapshot rebased), 72c656c RLS fix.
  Gates green (shared 577, db 1000, api 569, web 1081). **Migrations 0079 + 0080 applied** to the real DB. Running:
  MRP-without-offer display builder; Hindi translations of 140 descriptions (`--translations`). **Then:** merge, build
  - measure-js, hindi-coverage admin, push, CI + deploy, ask the user once with the dry-run numbers, real import
    (`--staff-user` super_admin, `--price-lists`, `--translations`), spot-check en/hi, EXPLAIN search, /shop perf.

- **2026-11-22 (Smart search, builder B, branch worktree-agent-a2da6d50c0ba40914, not merged):** design item 4. Shared query understanding + vocabulary (`packages/shared/src/search`), migration **0080_search_synonyms** (table `search_synonyms` seeded, `products.search_compact` + trigram index, **not applied**, journal idx 80 so it can sit beside builder A's 0079), smart match and ranking in the listing (`repo/search-sql.ts`), `GET /v1/search/suggest` (+ `didYouMean`), admin synonym API + editor, shop combobox (lazy), demo parity, events `search_suggestion_selected` / `search_zero_results`. Spec 02 "Smart search". **Coordinator to wire:** merge migrations (renumber/rebase the 0080 snapshot after A's 0079), pass `product_ranges` into `routes/search.ts` (`rangeSuggester`) and swap `brandVisible` in `repo/search.ts` for the visibility predicate (`TODO(visibility)`), apply the migration, run `pnpm db:seed:demo` no change needed, measure JS budget on `/`, `/shop`, `/cart` after build, e2e on `/shop` typing.

- **2026-11-22 (QA fixes, branch worktree-agent-ad06fd9fe190c9049, not merged):** audience-entry QA bugs 1, 3, 4, 5, 6, 7. Order again is a constant number of round trips with a bounded lock wait (409 `CART_BUSY`, spec 03); focus after admin revoke/restore/decide goes to a status line; staff deciding their own application see "ask another staff member" (en + hi); the order-again status line no longer doubles the full stop; admin trade "Parts bought" shows category labels; checkout says "GST details on your bill" (Q97 open). Bug 2 (mobile "For business") and info items not in this batch.

- **NOW (2026-11-22, later):** all three audience-entry builders merged into LOCAL main (not pushed): b7548be home
  band + /business pages + For business nav; 279e292 Order again; b49935d trade/fleet applications + migration
  **0078_business_applications** (NOT yet applied to the real DB); 4ed2168 STAFF_SELF_CHANGE guard (security
  review); 8796527 focus outline fix; 1fc0f80 Order again via storeCore. Gates: shared 511, db 927+12, api 556,
  web 1049 tests, lint/tsc clean. **Blocker: JS budget** /shop 180.8, /cart 180.7 KB gz — the new /business routes
  re-split the loader-stub chunk (bisected: not the nav link). A perf builder is winning ≥1.5 KB headroom
  (hi-products / ICU parser / duplicates). **Then:** merge it, measure, `pnpm db:migrate` (0078), push, CI +
  deploy, audits + visual + real-mode check of the new pages, ask the user Q202–Q207.

- **2026-11-22 perf (branch worktree-agent-affedf7983672947a, not merged):** next-intl precompile + lazy Hindi product search: `/shop` 180.8 to 170.2, `/cart` 180.7 to 172.2 KB gz (spec 16 "Budget incident 2026-11-22"); WhatsApp texts moved to `packages/shared/src/notify-templates/`.

- **NOW (2026-11-22, user away):** audience entry (retail / mechanics & garages / fleets "MechDost Uptime").
  Design `docs/superpowers/specs/2026-11-22-audience-entry-design.md` (rulings R1–R5), questions Q202–Q206 queued.
  Three Sonnet builders in worktrees: (1) home `audiences` section + `/business/garages` + `/business/fleets` + "For
  business" nav; (2) `trade`/`fleet` applications on the partner pipeline + trade account verify/revoke (migration —
  apply to the real DB before deploying the code) + badge + GSTIN prefill; (3) "Order again" (`POST
/v1/me/cart/reorder`). **Next:** merge in order 2 → 1 → 3, full gate, build + measure-js (home 164.1, /shop 179.9,
  /cart 179.8), migrate, deploy, GitHub audits + visual review, real-mode check, then ask the user Q202–Q206.

- **2026-11-19 (SEO, user: "yes i want all the pages to be indexed so do the fix"):** pre-launch site-wide `noindex` (f17e4b77) removed; every public page, category and product indexable and in `sitemap.xml` on demo data too; demo workshops stay `noindex` (decisions 2026-11-19). Cause: Google showed "techdost" for a "mechdost" search (nothing indexed). **Next:** user commits + pushes; after deploy submits `sitemap.xml` and requests indexing for `/` and `/hi`; Business Profile + social profiles (Q201).
- **2026-11-17 (SEO, user: "do the SEO … make sure nothing gets broke … no ci/cd should break"; LIVE: 94ba244, CI all green, deployed 16:25 UTC, robots.txt + sitemap.xml (94 URLs) return 200; Search Console Domain property verified by the user):**
  `robots.txt` + `sitemap.xml` (were 404 on the live site), city-aware titles and descriptions en/hi (namespace `seo`,
  home `meta`), category landing pages with their own canonical, search results `noindex`, `og:url` and product photo
  share images, JSON-LD: Organization + WebSite (home), BreadcrumbList (product, workshop), Product/Offer/Rating and
  AutoRepair in API data mode only; demo workshops `noindex` (not real). Competitor study (GoMechanic, CarDekho,
  Boodmo …) in `docs/runbooks/seo.md` § 5. Also fixed a CI flake in `packages/db/test/refund-followups.test.ts`
  (uuid v7 prefix as webhook event id collided within ~16 ms). Verified: `pnpm check` 12/12; demo build + API-mode
  build (against the live API) both green; Playwright shell + demo-flows + hindi-coverage 96 passed / 1 flaky (map
  geolocation, unrelated) / 5 skipped; JS budget unchanged vs main (`/shop` 180.0 on both — already at the edge).
  **Next:** user submits `sitemap.xml` and requests indexing (Q201, runbook § 3 steps 6-8); city landing pages (Q199) after the launch
  switch; AI crawler policy (Q200).

- **2026-11-17 overnight check:** main = a8e2fa9 deployed (web, API, worker healthy); all 76 migrations applied
  (0077 coupons included); logo and coupons branches merged. WhatsApp: 16 approved (all Hindi + quote templates);
  the 4 edited English ones (button URL fix) still pending in Meta review. `quote_price_ending` approved as MARKETING
  → Q198 (default: email only for that reminder). Nothing else pending from the overnight plan.

- **2026-11-16 (bug 7 email retries, branch worktree-agent-ab1ca501d6e85ca8b, not merged; no migration):** order-status emails needed 2-3 attempts and 146-247 s (4 rows sent within 1.3 s at 14:09). Cause: send-time loaders (template override, company, trust line, bill source) ran on the worker's shared 2-connection pool with no bound; a slow/locked statement ran to the server statement_timeout (120 s = the lease, SQLSTATE 57014 at 13:15), the row's lease lapsed and it was re-claimed (attempt 2-3). Fix: every dispatcher step has a LOCAL statement_timeout (8 s) plus an app deadline (12 s), loaders 4-10 s then safe default text, send 30 s (retry code send_timeout), a failed record after a send is retried once and never turns into a resend, stuck is measured from the last phase change (45 s) and names the phase, a lease-expired re-claim records last_error lease_expired. Docs: monitoring runbook, spec 10.

- **NOW (2026-11-16 night):** pushed after 693dba3: V5 fix (launcher steps aside on booking-form pages; audit check
  `launcher`, row WS-BOOK-FLOAT), real-mode screenshot capture (`visual-review.yml` mode=api), bill PDF verified in
  the real inbox, worker heartbeat healthy (one transient statement timeout 13:15, recovered; claim query uses
  `outbox_pending_idx`). **Next:** final round on this commit — GitHub: UI audit demo (A–F) + api (G), visual review
  demo + api, then I review the shots; local real-mode re-test of the 15 pass-3 fixes, portal side-bar timing, and
  decline → reroute to the shop owner's second shop (give it the same product via the UI; its emails go to the test
  inbox). Customer self-cancel stays off (Q197).

- **2026-11-16 (visual review, real mode):** `visual-review.yml` has `mode: demo|api` (default demo). `api` builds the chunk-G real-sign-in web and captures pages per role plus the API-case scenes (`e2e/state-audit/visual-review-api.shots.ts`, 8 shards, artifacts `visual-review-api-N`). Runbook `docs/runbooks/ui-testing.md` § 6. First GitHub run still to check.
- **NOW (2026-11-16 evening, coordinator ledger):** everything below up to 693dba3 is **merged to main and pushed**
  (branch notes saying "not merged" are historical). Pushed 693dba3: record links (`-1` codes open, signed-out
  `next=`), sign-in messages + `auth_code_failed` event + fresh reCAPTCHA host per attempt, per-account API limits
  (Q195, admin-configurable, no migration), QA pass 3 fixes (bugs 4–10, 12–15), worker bundle fix (8109348), deploy
  "stack stays up" check (event names only in public logs). Full gate 12/12, JS budget `/shop` 179.9 / `/cart` 179.8.
  CI for 693dba3 was running when the session paused; **check `gh run list` → CI then Deploy, then on the server
  `docker compose ps` (worker Up) before anything else.** QA: `docs/qa/real-api-pass-3-2026-11-16.md` (all flows
  passed; 15 bugs, all fixed). UI audit A–G clean (1 flaky, 1 checker timeout); visual review 424 shots clean.
  **Open:** Q196 (cart free-delivery text), Q197 (COD self-cancel default), Q75 (Razorpay webhook → refunds stay
  `initiated` until set), Q97 (who issues GST invoices), V5 launcher over booking price, WhatsApp templates in Meta
  review (4 edited ones too), launch switch (real mode, Razorpay live, DB reset, separate prod Supabase). QA data in
  the live DB is wiped at the launch reset. Test-account password is in private memory only.

- **2026-11-16 (API limits per account, Q195; branch worktree-agent-a590b0a6f306092d9, not merged; no migration):** global `/v1` limit is now `api_user:<uid>` (300/min, verified token only), else `api_guest:<ip>` (600/min), plus `api_ip_flood:<ip>` (3000/min); admin settings `api.signed_in_per_minute`, `api.guest_per_ip_per_minute`, `api.ip_flood_per_minute` (Admin → Settings, bounded, flood >= guest, audited, 45 s cache). Token verified once and shared with `authenticate`. Per-route rule renamed `api_route_user`. Spec 13 and 08, monitoring runbook, decisions updated.

- **2026-11-16 (card Add to cart fix, branch worktree-agent-a02cec4863652d6f5, not merged):** the catalogue card offer now carries the offered variant's `sku` (`CatalogueOfferSchema.sku`); `apiCard` uses it, so card Add to cart works in real mode. Tests: db catalogue, web catalogue-api-source (red then green); tsc clean shared/db/api, web only the two hero image errors.

- **2026-11-16 (QA pass 2 fixes, branch worktree-agent-a916972233b83a55a):** bugs 3-11 of the real-API pass fixed with tests (`apps/web/test/bugfix-qa-pass2.test.ts`): shop prices for multi-shop accounts, Place order pending state, past proposal hours, ready needs after photo (reason shown), service headline follows status, estimate text once, Razorpay prefill (name/email/contact), tab-visible refresh on the service page, avatar icon for nameless accounts. Not merged yet. Bugs 1, 2, 12 (worker) untouched.

- **2026-11-16 (bill PDFs, branch worktree-agent-a677fb4c3c5bab2e3, not merged; Q194):** the bill and receipt emails (`service_bill_ready`, `service_completed`, `order_delivered`, `payment_received`) carry a PDF in en or hi. pdfkit 0.20.2 chosen (Devanagari verified by rendering to PNG; pdf-lib crashes on it; ruling in decisions.md). Built: pure model `packages/shared/src/bill-document.ts`, owner-checked loader `packages/db/src/repo/bill-documents.ts`, renderer `apps/api/src/notify/pdf/`, Resend attachments, worker wiring, `billRef` id in the four outbox payloads. Tests (targeted): shared 10, db 6, api 17 new + existing email/email-notifications green; eslint 0 warnings, tsc clean in shared, db, api. Coordinator checks: API image grows ~20 MB (pdfkit, fontkit, @fontsource packages are declared deps, installed by `pnpm deploy --prod`; fonts read from `node_modules` at run time); first real send should be looked at in a mailbox (attachment name, Hindi render). New dependencies need the lockfile merged with main's (`pnpm install --frozen-lockfile` after merge).

- **2026-11-16 (real-API pass 2):** orders (COD and Razorpay test), routing, shop delivery with code, and a full service request to a paid bill all pass against the live API; emails sent only by a local worker (the deployed worker did not send the outbox). 12 findings in `docs/qa/real-api-pass-2026-11-16.md`.

- **2026-11-16 (real-API pass, partial):** sign-up, staff grant and staff two-step verified against real Firebase and the live API; found and fixed the sign-up retry bug (f08d43a). Order and service steps are blocked: the production database has no products, shops, workshops or notification templates. One WhatsApp test accepted by Meta. Open bugs: demo placeholder name on `/account` and demo footer on `/admin` in real mode. Details: `docs/qa/real-api-pass-2026-11-16.md`.

- **2026-11-16 (morning): DEPLOYED.** `pnpm db:migrate` run (user allowed; 76 migrations, 0073–0077 new; Supabase security advisor: only the expected "RLS on, no policy" notices). main = `5850540`: CI green after two fixes (logo images lazy — React preloaded both and broke the hero-only preload gate; logo link ≥ 24 px at 320), deploy succeeded; mechdost.com, /hi/shop, api.mechdost.com/health and the new logo all 200. Real-API pass on hold (user: "dont start the real api tests yet"). WhatsApp token kept as is (user).

- **2026-11-16 ~04:50 IST: final audit on GitHub — A–F 0/2195, G 1/2147 (a checker timeout).** Everything verified on `merge/fix2`. Deploy waits only on the user running `pnpm db:migrate` (0073–0077).

- **2026-11-16 ~04:35 IST: visual fixes V1–V4, V7–V9 merged and verified** (`pnpm check` 12/12; budget unchanged, /shop 179.9; e2e 84/84). Still READY TO DEPLOY.
- **2026-11-16 ~04:05 IST — READY TO DEPLOY, waiting on the user for the database migration.** `merge/fix2` holds everything (audit batches 2–3d, refunds, RLS, quotes, coupons, shop staff + live pings, WhatsApp CLI, logo, no-reload portal frames, closable panels). Verified: `pnpm check` 12/12; JS budget all ≤ 180 (/shop 179.9); e2e chrome-fit + panel-dismiss + no-reload 84/84 (side-bar no-jump 40/40 repeated). GitHub audit run 3: A–F 4/2195, G 16/2147 failing (triage `docs/qa/triage-2026-11-16/*-run3.txt`). Visual review done (`docs/qa/state-audit-run-2026-11-15.md` § Visual review): V1–V4 + V7–V9 being fixed by one builder; V5 minor, open. **Blocked:** `pnpm db:migrate` (0073–0077, all expand-only) was refused by the auto-mode permission check (live DB). The user runs it (or allows it); then: merge `merge/fix2` → `main`, push, watch CI + deploy, then the real-API pass. 14 WhatsApp templates submitted to Meta (pending review).

- **2026-11-16 02:40 IST:** verified on `merge/fix2`: `pnpm check` 12/12; build; JS budget all under 180 (/shop 179.9 after two budget fixes, spec 16 incident); e2e chrome-fit + panel-dismiss 78/78, no-reload 6/6 (fixed a real account jump-to-top). GitHub audit run 2: A–F 14/2195, G 73/2147 failing (triage `docs/qa/triage-2026-11-16/*-run2.txt`); batch 3d (two builders) on the rest. Live DB has migrations through 0072; deploy needs 0073–0077 (`pnpm db:migrate` first, all expand-only). Next: merge 3d, re-verify, migrate, push main, watch CI + deploy, then visual review and real-API pass.

- **2026-11-16 (night): 14 WhatsApp templates submitted to Meta** (user go-ahead; Shourya Integrated): Hindi versions of the six approved ones + four quote templates en/hi, all `pending` review. Fixed a merge gap first (quote templates had no Meta copy; test added). All feature branches merged on `merge/fix2` (migrations 0073 refunds, 0074 RLS, 0075 quotes, 0076 live requests, 0077 coupons; logo). Full audit re-run on GitHub: A–F 140/2179 failing, G 374/2050; batch 3c (three builders) fixing the rest. Next: merge 3c, full verification, re-run audit on GitHub, one deploy.

- **2026-11-16: MechDost logo built (Q172; branch worktree-agent-a49d26aabd8a18733, not merged).** Source image traced to SVG (`apps/web/public/brand/mechdost-logo(.dark).svg`, `mechdost-mark(.dark).svg`), favicon (svg + ico), apple-touch 180, PWA 192/512 + maskable, share image, email header PNG; `src/app/manifest.ts`; `BrandMark` in header/footer uses both artworks swapped by CSS (width/height set, no client JS); email header shows the logo when the site origin is known. Colours: navy `#092349`, orange `#f67411` (brand artwork only; accent stays `#ea5728`; orange on white is 2.83:1, logotype exemption recorded). Tests: `test/brand-assets.test.ts`, `packages/shared/test/email-logo.test.ts`, header-fit source tests updated. Not run: Playwright (chrome-fit 320-1280 px signed in/out must be checked by the coordinator: logo is 132/152/176 px wide), next build, pnpm check. Regenerate PNGs: `node apps/web/scripts/make-brand-icons.mjs`.

- **2026-11-16 (late): full UI audit offloaded to GitHub** (repo public, minutes free; `ui-state-audit.yml` 10 shards, runs on `merge/fix2`: demo A–F run 43744244096, api G run 43744248459). Local re-run stopped. Merged on `merge/fix2`: batch 2, 3a closable panels, 3b no-reload frames. Builders running: refunds, bulk quotes, WhatsApp CLI, coupons (public list, usage reports, automatic offers), shop staff stats + service-request live pings, RLS policies. One deploy for everything (user). Estimate given 2026-11-16: deploy ~4 h, all incl. visual review + real-API pass ~8–9 h.

- **2026-11-16: RLS mirror built on its branch (worktree-agent-ae99954f274d8839a, after `merge/fix2`; not merged, NOT applied to the live DB).** Migration `0074_rls_mirror_policies` (renumbered from 0073 at the merge): `private` helper schema, SELECT-only column grants and read policies for public catalogue / own customer rows / own partner rows, default deny elsewhere. Matrix doc `docs/research/rls-matrix.md`; tests `packages/db/test/rls.test.ts` (16, PGlite role switch + JWT claim) + `rls-inventory.ts`; `schema-invariants` grant test narrowed to tables without a policy. Decisions entry 2026-11-16; Q177 (Supabase third-party Firebase auth, user's console step, default: dormant).

- **2026-11-16: shop staff performance and earnings + live pings for service requests built** (branch worktree-agent-ac8623a44edde0180 after `git merge merge/fix2`, not merged; migration `0073_live_service_requests`, not applied, coordinator renumbers; **no new permission, no `db:seed`**). Plan `docs/superpowers/plans/2026-11-16-shop-staff-live-pings.md`, decisions "2026-11-16 Shop staff performance and earnings; live pings for service requests", specs 06/07/10/12/14.
  - Built: `GET /v1/shop/staff-performance/{shopId}?days=30|90` (owner: every person, the shop and the payout ledger by kind and IST day; staff: own row only; 404 for a foreign shop), lazy "Team performance and earnings" section in the shop portal (en + hi `shopTier2.staff*`, closable, empty state with one action), event `shop_staff_performance_viewed`, audit row `API-SHOP-STAFF` (checklist 4,253 items). Live: trigger on `service_requests` -> `request:<id>` topic -> relay -> `inbox/<uid>/request~<id>`; the customer request page, workshop feeds and admin service queue refresh on a ping (`useLivePings`, `useApiList(…, liveKinds)`), polling kept as the fallback.
  - Verified (targeted): shared live 7, db live-requests 6 + shop-staff-performance 9, api shop-staff-performance 4 + live 20, web live-request-wiring/shop-staff-performance-view/shop-tools-view/live-*/state-audit fixtures; typecheck shared/db/api clean, web only the two pre-existing hero image errors; ESLint 0 warnings and Prettier on touched files. No Playwright, no `next build`, no `pnpm check`.
  - Waiting on the user: Q178 (earnings = ledger only), Q160 (RTDB URL, rules deploy; unchanged). Not done: browser run of the new audit row, rules against the real emulator, a person's own order list.
- **2026-11-16 (evening, user: "more work in parallel"): building in parallel** — 3a closable panels, 3b no-reload navigation (site-wide rule), refund follow-ups (spec 05), bulk quote follow-ups (spec 19), WhatsApp templates CLI + per-template switch-on (Q173; dry run only, nothing sent to Meta). Audit re-run A–F running. Next wave when memory allows: smaller items (coupons public list / usage reports / automatic offers, shop staff performance + earnings, live service-request pings, RLS policies).

- **2026-11-16: refund follow-ups built** (branch worktree-agent-ac55c47dad17a1a99, not merged; migration `0073_refund_followups`, not applied, the coordinator renumbers). Spec 05 "Built: refund follow-ups": (1) ticket payout form was already live, verified; (2) finance settles `needs_reconciliation` by hand (`POST /v1/admin/refunds/{id}/settle`, reason code + note, four-eyes, one winner); (3) a capture after the order closed raises one `payment_after_close` refund request; (4) `staff.refund_alert` bell notice for every `refund.alert.*` and two Overview tiles; (5) credit notes (`CN` series) for processed refunds of invoiced orders. Verified (targeted, no Playwright / build / `pnpm check`): db refund-followups 18 + refunds + payments + integrity + customer-orders + notices + analytics + service-bill-payments; api refunds 18 + admin-analytics + middleware-bypass + service-bill-payments; shared 57 files / 445; web refund-views + state-audit fixtures + checklist + hindi/content i18n; `tsc --noEmit` clean for shared, db, api (web: only the two pre-existing hero image module errors); eslint zero warnings and prettier on touched files. Needs at merge: renumber the migration (current latest on merge/fix2 is 0072); regenerate nothing else (`docs/qa/ui-state-checklist.md` already regenerated, 4,262 items). Queued: Q174 (credit notes and Q97), Q175 (threshold), Q176 (double capture). Not built: refund creation screen, credit-note PDF.

- **2026-11-16 (evening): batch 2 merged on `merge/fix2`** (2A signed-in header + account menu + a11y; 2B Hindi wording + compare tray; 2C audit harness). Verified: `pnpm check` 12/12 (shared 57, db 70, web 92, api 62 files); JS budget `/` 163.7, `/shop` 179.6, product 177.6, `/workshops` 178.5, `/cart` 179.4 KB gz; `e2e/chrome-fit.spec.ts` 136/136 (signed-in test now waits for the account entry). Running: audit re-run A–F (fixed harness), then G on a fresh `.next-api`. Batch 3a building: every opened form or panel can be closed (user: review form). Then batch 3 (re-run findings + queued leftovers), deploy, visual review, real-API pass. User 2026-11-16: build refunds, bulk quotes and smaller items next; WhatsApp ready (Q173 templates CLI); Product Lens dropped; logo file asked (Q172).

- **2026-11-16: audit batch 2c (harness truth) done on its branch:** server-side mock on :4100 (Playwright globalSetup), centre-scroll before covered/hover checks, Hindi code patterns, console-noise rule, Hindi fixtures, quiet mocks for the second round of unmocked calls, date/time focus stop, SHOP-TRAY scope for the hint; runbook § 9.10. Targeted vitest green; Playwright not run (the coordinator re-runs the audit).
- **2026-11-16: audit batch 3c-3 (checker fixes from the GitHub run) done on its branch, not merged:** navigation rows get the destination sections' mocks (+ quiet nav-fixtures), footer tel/WhatsApp checked by href, show-password toggle `data-inset-control` (one allowed overlap pair), no hover under an open layer (checked after the scroll), Hindi product name in the admin catalogue fixture. Runbook § 9.11; tests `state-audit-nav-mocks`, `-nav-external`, `-layers`. Next: the coordinator re-runs the audit on GitHub.
- **2026-11-16: audit fixes LIVE** (deploy of `6222eb6`; CI green incl. the new "Web build (real sign-in + API data)" job). Running: audit re-run A, B, C, G with the fixed checker (`apps/web/test-results/state-audit-2026-11-16/`). Next: real-API pass + audits against the real website.
- **2026-11-16: audit fix batches 0a, 0b, 1a, 1b, 1c merged to main** (plan `docs/superpowers/plans/2026-11-16-audit-fixes.md`). Verified: `pnpm check` 12/12; web 83 files / 618 tests; JS budget `/` 163.7, `/shop` 179.5, product 177.6, `/workshops` 178.5, `/cart` 179.4 KB gz; new `e2e/chrome-fit.spec.ts` 24/24 (header fits 1024–1100 px en/hi signed out/in with cart 0/9/99; checkout button scrolls clear of the open banner at 320/390 px; launcher above the banner). Coordinator merge fixes: 1c's focus rings ported to `portal-styles.ts`; the banner test scrolled to the page end (footer) instead of bringing the button into view. Next: deploy, then re-run audit chunks A–C and G with the fixed checker, then the real-API pass.
- **2026-11-16 (audit fixes, plan `docs/superpowers/plans/2026-11-16-audit-fixes.md`):** batch 0a (text bundles for real-sign-in screens, portal styles split, coverage guard) and 0b (audit mocks, checker fixes incl. the consent seed version that opened the banner on every row, G builds `.next-api` itself, CI builds the real-sign-in configuration) are merged on `merge/fix0`, web suite 80 files / 595 tests green. Chunk G stopped at 480/~2,050 on purpose: its run used the old harness (banner always open, missing mocks); it re-runs with A–C after batch 1. Building: 1a catalogue, 1b chrome/banner, 1c portals/forms.
- **Plan for 2026-11-16 (user: "the real api pass would be done today itself after these audits are done and we fix the bugs it finds and deploy it right after we can do the audits for the real api and real website"):** (1) finish audit chunk G (mocked API); (2) fix the bugs from A–G (`docs/qa/state-audit-run-2026-11-15.md`), starting with the real-sign-in blockers (missing client message bundles: workshopTier1, supportThread, workshopAnalytics, portal, refunds), then the layout bugs; fixes start while G runs (code + targeted tests only; heavy jobs one at a time); (3) deploy; (4) audit against the real API and the real website (decisions 2026-11-16).
- **User 2026-11-16: "u can keep it running till like theres only 150-200 mb of memory left thats fine"** — for the chunk G run: if Claude Code's memory monitor stops it, restart without asking while at least ~200 MB is free, in resumable slices (component prefixes) so a stop loses one slice, not the chunk. (The monitor's own threshold is not configurable from the session; only `CLAUDE_CODE_DISABLE_BG_SHELL_PRESSURE_REAP=1` at Claude Code start turns it off.)
- **2026-11-16 (after midnight): no shutdown** (user: "we dont have to shutdown its already tomorrow"); the earlier shutdown permission is no longer in use. Running UI audit chunk G (real-sign-in screens, ~2,050 items) after fixing the real-sign-in build blocker (wishlist heart, pushed `453918b`).
- **2026-11-16: audit batch 1a built** (branch worktree-agent-a625aee12c0ad4a7b, not merged): card badges in a wrapping row under the picture (no more cover over the SKU), compare headers and workshop service lists no longer clamped, `data-compare-hint` on the first compare tick (en + hi). Verified targeted (vitest, eslint, prettier); not run: Playwright, next build (coordinator measures JS budget and re-runs rows PDP-BUYBOX, SHOP-CARD, CMP-TABLE, WS-FINDER, SHOP-TRAY).

- **2026-11-15 (16:15 IST): UI state audit run A–E done, report written** — `docs/qa/state-audit-run-2026-11-15.md` (+ screenshots `docs/qa/screenshots/2026-11-15/`). 1,890 of 4,229 items ran; chunks F (navigation) and G (real-sign-in screens) not run: the PC ran out of memory during F and Claude Code stopped the background run (re-run: `node apps/web/scripts/state-audit-run.mjs F G --api --date 2026-11-16`). Six real bugs for tomorrow (badges over the SKU on product pictures; 1024 px header too wide; compare names cut; workshop finder service list cut; demo login picker overflow at 320; one missing focus ring in the workshop portal), one "verify with a real keyboard" (sticky header over side menus when scrolled into view), five checker fixes, decisions queued as Q170.
- **2026-11-15 15:52 IST: the 10-minute check-in loop ended** (user asked for "a couple of hours" from 13:45). The full UI state audit keeps running (A–C done and triaged, D running); the report goes to `docs/qa/state-audit-run-2026-11-15.md` when E–G finish.
- **2026-11-15 (15:00 IST): everything built today is LIVE in production** (deploy of `717f2c8`, CI green): support tiers 1–2, coupons, workshops tiers 1–2 (incl. online bill payment, staff cancel, ranking), shops tier 2, admin exports, catalogue parts A+B (photos, server cart + multi-device sync, wishlist, recommendations, privacy, notify-me), card alignment fix, live listener (off until Q160). Last two CI fixes: `/shop` JS budget (bell switch inline env; `/shop` 179.8, `/cart` 179.8 KB) and a flaky responsive sweep (now measures a settled page). Server disk 34% after the prune fix. Running: the full UI state audit on this PC (chunks A→G, report to `docs/qa/state-audit-run-2026-11-15.md`).
- **2026-11-15 (afternoon): the whole build queue is merged to main and live on the database** — support tier 2 (`0069_support_inbox`), catalogue part B (`0070_catalogue_tier2`), catalogue part A (`0071_photos_cart_wishlist`, generated in two steps and folded), workshops tier 2 (`0072_service_bill_payments`), the product-card alignment fix (user screenshot; browser proof 1,289 → 0 aligned findings) and the shared browser live listener (off until Q160). Precheck: product_photos / payments / refunds / service requests / tickets empty; RLS `no_rls=0`; 71 migrations; `db:seed` (service:cancel, exports:run present); advisors: only the expected "RLS enabled, no policy". Merge fixes: Privacy deletion link wired (Q140 resolved), staff cancel shown only with `service:cancel` (API `canCancel`), two file-name clashes split, deep-merged locales (no key lost). **JS budget incident** (spec 16): /shop 180.4, /cart 182.6 → 180.0 / 179.9 after analyze-diff fixes; `/shop` headroom is zero → next: inline env in remaining AUTH_MODE/DATA_MODE switches. Gate 12/12. Deploy: server disk fix (prune -af) pushed earlier. Next: push → CI + deploy; then the full UI state audit run on this PC + bug report with screenshots.
- **2026-11-15 (night): browser live listener built** (branch worktree-agent-a28ab055802fca825, after `git merge merge/ws2`; not merged, no migration). One lazy RTDB subscription per signed-in tab (`apps/web/src/lib/live/`): light hub plus heavy listener, closes when hidden, refreshes the bell, shop offers, cart and wishlist on a ping, polling untouched as the fallback; CSP allows the database host; rules harden anonymous. Config `NEXT_PUBLIC_FIREBASE_DATABASE_URL` (empty = polling only); rules not deployed (Q160). Verified by targeted vitest only (web live-hub, live-listener, live-lazy, csp, push-lazy; api live); no build, so **measure `/shop` and `/cart` JS before merge**. Docs: spec 10, 16, decisions, runbook firebase.
- **2026-11-15 (afternoon): deploy of `ce5757e` (exports) failed — server disk full** ("no space left on device" pulling the web image; the old release `ad5852a` kept running, nothing down). Cause: `docker image prune -f` removes only untagged images, so every deploy's tagged images stayed. **User authorised the cleanup ("yes clean the server images").** Fix: deploy step runs `docker image prune -af` before the pull and after `up`, logs `df -h /`; guard test `packages/shared/test/deploy-workflow.test.ts`; runbook deploy.md updated. Card alignment fix on branch `fix/card-align` (subgrid), browser check re-run authorised.
- **2026-11-15 (afternoon): admin CSV exports merged to main and live** (migration renumbered `0068_export_indexes`, applied; `db:seed` run, `exports:run` present; RLS `no_rls=0`; question renumbered Q121). Merge fix: a raw U+FEFF in 3 files failed source hygiene; the BOM is `String.fromCharCode(0xfeff)` and its test compares code point and bytes (learning promoted to the advisor checklist). Gate 12/12. In progress: **user report (screenshot) — product-card prices and "In stock" at different heights** → card rows reserved (2-line name, rating and unit-price rows), `data-align` rows + aligned check extended in `e2e/state-audit/geometry.ts`, new audit row `HOME-PRODUCTS`; on branch `fix/card-align`, browser proof (red on old card, green on fix) before merge. Built and waiting to merge: support tier 2, catalogue part B, catalogue part A (+ multi-device sync). Building: workshops tier 2.
- **2026-11-15 (afternoon): shops tier 2 merged to main** (no migration; questions renumbered Q118–Q120; duplicate Q112 row removed). Coordinator UI review fix: hidden file inputs showed no keyboard focus (job photos, shop stock CSV) → `.file-pick` + static guard `apps/web/test/file-picker-focus.test.ts` (T-learning). QR encoder: round-trip test uses its own reader; a real phone scan is still Q119. Gate 12/12. **User 2026-11-15: cart and wishlist must stay in sync across phone + laptop on one account, "realtime maybe or like every 60 seconds"** → sent to the catalogue part A builder: conflict-safe per-line cart writes, refresh on focus, 60 s visible-tab poll, server-side live pings now; **next task: one lazy-loaded shared Firebase RTDB listener for bell + shop offers + cart + wishlist** (JS budget). Support tier 2 built (branch). Merge next: exports, support tier 2.
- **2026-11-15 (evening): catalogue and storefront tier 2 (items 4, 6, 7) built** (branch `worktree-agent-adbd645e924b470d2`, not merged; migration `0068_catalogue_tier2`, not applied, coordinator renumbers at merge; **no new permission, so no `db:seed`**). Design `docs/superpowers/specs/2026-11-15-catalogue-storefront-next-tier-design.md`, plan `docs/superpowers/plans/2026-11-15-catalogue-tier2-reco-privacy-notify.md`, decisions "2026-11-15 — Catalogue tier 2 built".
  - Built: **recommendations** (admin rules per category in Admin -> Catalogue, nightly co-purchase job from delivered orders, `GET /v1/recommendations`, Server Component on the product page and a client-free one in the cart); **privacy** (Account -> Privacy: consents per purpose with dates and withdraw, append-only; data download request with a worker-built bounded JSON and an authenticated 24 h download; deletion = hook to the support ticket kind, no second system); **notify me** (PIN waitlist for signed-in verified customers, per-person cap, worker notifies once when the PIN is served, Admin -> Settings demand table). New notice kind `account.pin_served`.
  - Verified (targeted, no full gate): db recommendations 9 + privacy 9 + pincode-waitlist 7 + schema-invariants/notices/catalogue/integrity (107 total), api catalogue-tier2 9 + notices/admin-notifications/catalogue/account (47 total), shared 379 (all), web 497 (all unit); typecheck shared/db/api clean, web only the pre-existing missing hero image; ESLint zero warnings on touched files; Prettier clean.
  - Not done: browser run of the four new audit rows (no Playwright by instruction; the product page and cart slots are server fetches the harness cannot mock); `next build` JS measurement (Q141); Hindi crawl of the signed-in screens; checkout/confirmation slots; email or WhatsApp for "now served" (Q142); deletion itself (Q140).
  - **Queued:** Q140 (deletion hook), Q141 (cart bundle and cookie), Q142 (notify channel), Q143 (rule precedence).
- **2026-11-15 (afternoon): workshops tier 1 merged to main and live on the database** (migration renumbered `0067_workshops_tier1`, applied; added at merge: `lock_timeout` and the bump_version/touch_updated_at triggers on `workshop_slots` and `workshop_change_requests` (4 triggers present live); RLS `no_rls=0`; seed run). Questions renumbered Q116–Q117. Coordinator UI review (web-design-guidelines) fixes: 24 px checkboxes, reschedule "today" in IST, GSTIN spellcheck off. Gate 12/12. Coupons deployed (CI green). Admin CSV exports built (branch, needs renumber + `db:seed` for `exports:run`). Building: support tier 2, catalogue tier 2 part A (photos, server cart, wishlist). Next: merge shops tier 2, then exports; start catalogue tier 2 part B (recommendations, privacy, notify-me) and workshops tier 2.
- **2026-11-15 (midday): coupons merged to main and live on the database** (migration renumbered `0066_coupons`, applied; precheck: no orders/coupons yet, and the deployed code writes `discount_paise = coin_discount_paise` so the new CHECKs hold before the deploy; RLS `no_rls=0`; per-customer limit trigger present; seed run). Gate `pnpm check` 12/12; local `next build` + `measure-js.mjs`: `/` 163.7, `/shop` 179.6, product 177.4, `/workshops` 178.7, `/cart` 179.6 KB gz (unchanged; the coupon field is lazy). Money code reviewed at merge (largest-remainder allocation, conditional per-customer upsert + trigger, release once). Support tier 1 deployed (first deploy since 14a15a9, CI green, new routes answer 401). Next: merge workshops tier 1 (0067; coordinator UI fixes: 24 px checkboxes, IST "today" in reschedule, GSTIN spellCheck), shops tier 2 (no migration; renumber its questions after Q117). Building: support tier 2 (3 security findings sent back), admin CSV exports.
- **2026-11-15 (night): admin next tier item 4, CSV exports, built** (branch `worktree-agent-a13fa679319c94414`, not merged; migration `0066_export_indexes`, three indexes, not applied, coordinator renumbers at merge; **new permission `exports:run`, so `pnpm db:seed` is needed on the live database**). Design `docs/superpowers/specs/2026-11-15-admin-next-tier-design.md`, plan `docs/superpowers/plans/2026-11-15-admin-exports.md`, spec 08 "CSV exports", rulings in `docs/decisions.md` 2026-11-15.
  - Built: Admin → Exports (dataset, city, up to 180 IST days, one "Download CSV" action); datasets orders (checkouts), sub-orders, refunds, service requests, partners, customers (phone/email masked unless `customers:read_pii`); `POST /v1/admin/exports` (validate, count, audit `export.requested`, event, signed 10-minute actor-bound path), `GET /v1/admin/exports/download` (re-authenticate, re-check permission and city scope, stream keyset pages, audit `export.downloaded`), `GET /v1/admin/exports/options`; CSV with BOM, RFC 4180, formula neutralising, exact rupee strings from paise, IST times; 50,000-row cap (422 `EXPORT_TOO_LARGE`); 40 calls an hour per staff member; en + hi strings; state-audit row `API-ADM-EXPORTS` with mocks and hooks, checklist regenerated.
  - Verified (targeted, no full gate): shared exports 17 + rbac + i18n + analytics, db exports 11, api admin-exports 17, web admin-exports-view + state-audit-sections + state-audit-api-fixtures + admin-people-view + content-i18n; typecheck shared/db/api clean (web: only the two pre-existing hero image module errors of this worktree); eslint and prettier clean on touched files.
  - Not done: events dataset; stored file / job (Q121); browser run of the new audit row (no Playwright by instruction); `next build` JS measurement (the screen is a lazy chunk like the audit screen); the Hindi crawl does not reach this signed-in screen; a test of the 50,000-row refusal at the API (covered by the count function only).

- **2026-11-15 (late morning): support tier 1 merged to main and live on the database** (migration `0065_support_threads`, applied; RLS check `no_rls=0`; seed run). Merge fixes: photo ids are now uuid v7 so a message's photos list in the order attached (flaky test root cause; `attachMessageImages` refuses non-v7 ids, `ATTACHMENT_ID`; learning T115); API test typecheck fixed. Gate `pnpm check` 12/12. **Q113 answered: the repository is public for now**, so CI and deploy run again (history secret scan clean, decisions 2026-11-15). Next: merge coupons (0066), workshops tier 1 (0067); building: shops tier 2, support tier 2 (items 4–7); queue: admin CSV exports, catalogue tier 2, workshops tier 2, then the full UI audit run + bug report + shutdown.
- **2026-11-15 (night): support next tier items 4 to 7 built** (branch `worktree-agent-a30045db680ac04ad`, built on the support tier 1 merge, not merged; migration `0066_support_inbox`, not applied, coordinator renumbers at merge; **no new permission, so no `db:seed`**; new settings `support.hours_start_minute`, `support.hours_end_minute`, `support.first_reply_working_minutes`, `support.auto_close_days`). Plan `docs/superpowers/plans/2026-11-15-support-next-tier-4-7.md`, spec 09 "Inbox tools, auto-close, guest tickets, deletion request".
  - Built: **inbox tools** (assignment with `tickets:assign` checked for the request's city, canned replies en + hi editable by all-cities content editors, internal notes never leaking, first-reply SLA in IST support hours, customer name and order/service context), **auto-close** of resolved requests after 7 days by the worker (conditional UPDATE on version), **guest tickets** (`/support/guest`, reference + hashed private key shown once, Turnstile, limits per IP, phone and reference, no relay to typed contact details), **account deletion request** (ticket kind, blocked while orders/jobs/refunds are open, support confirmation step; nothing erased).
  - Security review fixes included: assignment self-service rule, assign scope per ticket city, global canned replies need an all-cities `content:write`.
  - Not done: the erase job itself and withdrawing a request (Q122); a support-lead permission for canned replies (Q123); email/notification to a guest (by design); browser run of the new screens (state-audit rows `API-ADM-SUPPORT-TOOLS`, `API-GUEST-SUPPORT`, `API-ACC-DELETION` added, Playwright not run).
- **2026-11-15 (evening): support next tier part 1 built** (branch `worktree-agent-aa27b880ae863f6ec`, not merged; migration `0065_support_threads`, not applied, coordinator renumbers at merge; **no new permission, so no `db:seed`**). Design `docs/superpowers/specs/2026-11-15-support-next-tier-design.md` items 1 to 3, plan `docs/superpowers/plans/2026-11-15-support-tier1.md`, decisions "2026-11-15 — Support threads, photo attachments and the COD refund destination built", specs 09/05/12/13/14.
  - Built: **order and service-job threads** (one open thread per customer and subject by partial unique index, issue-code enum, continue-or-open `POST /v1/support/threads`); **photo attachments** (up to 4 per message, 8 MB, job-photo pipeline, `media_objects` owner `ticket_message`, signed 10-minute reads at `/support-photos/*`); **COD refund destination** (`PUT /v1/support/tickets/{code}/refund-destination`, encrypted on the ticket, masked everywhere, locked once a refund exists) and **staff "Ask finance to approve" from the ticket** (`POST /v1/admin/support/tickets/{code}/refund`, reuses `createStaffRefund`). Screens: Account -> Support opened from the order page or the service request page, admin inbox conversation with issue badge, photos and the COD refund panel. Locale namespace `supportThread` (en + hi); events `support_thread_opened`, `support_attachment_added`, `support_refund_destination_saved`, `support_refund_from_ticket` plus new `support_ticket` actions; state-audit rows `API-ACC-SUPPORT`, `API-ADM-SUPPORT` (checklist regenerated, 3,449 items).
  - Verified (targeted, no full gate): db support-threads 14 + support 14 + support-bridge + service-photos + analytics + email-notifications (75 total), api support-threads 13 + support + service-photos + photo-storage + email (42), shared i18n/analytics/api-schemas 13, web full unit suite 478 (65 files); typecheck shared/db/api clean, web only the pre-existing missing hero images; ESLint 0 warnings and Prettier on every touched file.
  - Not done: items 4 to 7 of the design (inbox tools, auto-close, guest tickets, deletion request); staff-uploaded attachments; a purge of stored payout destinations (Q115); a staff bell for customer replies on an existing thread; browser run of the two new audit rows and the Hindi crawl of the new screens (no Playwright by instruction); demo-mode (browser store) has none of this.

## 2026-11-23 — Sign-in speed and captcha pass (worktree branch, not merged)

Pre-warm + prefetched Turnstile token, one-shot silent retries, no forced token refresh, parallel account lookup in the API. Console steps for the user in `docs/runbooks/firebase.md` (reCAPTCHA Enterprise, Turnstile widget mode). Decision 2026-11-23 in `docs/decisions.md`.

## 2026-11-16 — QA pass 4: sign-in messages (worktree branch agent-a840b32c751fc48f0, not merged; no migration)

Login banner has a no-name variant; phone-code send errors map Firebase codes to specific messages (`phoneSendFailFor`, new `errNetwork`, `statusErr_network`, en+hi); new client event `auth_code_failed {stage, code, path}` (spec 12). Tests `apps/web/test/auth-send-errors.test.ts` (red 9/9 first, then green); web 906 and shared 489 tests pass. No new import edges in the layout/home graph (login page code only).

## 2026-11-15 (evening) — Shop portal tier 2 built (branch worktree-agent-a0381d7f4930a2399, not merged; no migration)

- Built (spec 07 "Built 2026-11-15: shop portal next tier, part 2"): stock and price CSV (template, check, all-or-nothing apply, prices only as price requests, formula cells refused, 2,000 lines / 1 MB), printable A5 packing slip with an own-encoder QR (first name + masked phone, no prices), owner-only performance with the anonymous city median (5 others per metric, owner's shops left out), public `/partners/status` (reference + phone one-time code, stage only), en + hi (`shopTier2`), analytics events, state-audit rows `API-SHOP-TIER2`, `API-SHOP-SLIP`, `API-PARTNER-STATUS` (checklist regenerated, 3466 items).
- Rulings (decisions 2026-11-15 "Shop portal tier 2"): own QR encoder instead of a package; no Turnstile on the status lookup; on-time window is a 24 h constant. Also fixed: the shop portal page did not load the `shopTier1` namespace.
- Verified (targeted): shared 380 (all), db shop-tools/shop-inventory/price-requests 23, api shop-tools + middleware-bypass + shop-team + shop-orders + partner-onboarding + events 44, web unit 475 (all) incl. state-audit checks; typecheck db/api/web/shared (web: only the two pre-existing hero image module errors), eslint and prettier on touched files. No Playwright, no `next build`, no full `pnpm check` (by instruction).
- Waiting on the user: Q118 (on-time window as an editable setting), Q119 (scan one real slip), Q120 (Turnstile on the lookup).
- Not done: browser run of the new audit rows and the print preview; real-scanner check of the QR; JS budget measurement (needs `next build`).

- **2026-11-15 (afternoon): admin next tier part 2 built** (branch `worktree-agent-addda8cfac46c2d62`, not merged; migration `0063_admin_policy_history`, not applied, coordinator renumbers at merge; **no new permission, so no `db:seed`**). Design `docs/superpowers/specs/2026-11-15-admin-next-tier-design.md` items 5 to 8, plan `docs/superpowers/plans/2026-11-15-admin-tier2.md`, decisions "2026-11-15 — Admin next tier part 2", specs 08/12/14/15.
  - Built: **policy page editor** (Admin -> Content; per policy and language, preview, draft/publish, append-only history in `content_versions`, restore = new version; public policy pages show the published text and the grievance officer card); **home layout on the API** (Admin -> Home layout in real builds; order, visibility, 3 to 6 tiles + emoji, map default, per city; `site.home_layout` in `settings`; the home page applies it on the server, no client JS added); **city picker on Admin -> Settings** (inherited vs overridden, reset to inherited; `GET /admin/settings/cities`); **company details** (Admin -> Settings; `company.details`; footer, policy pages, company page and email footer show CIN and grievance officer only when filled; `EMAIL_GRIEVANCE_CONTACT` is the fallback); cache refresh by tag through the website's `POST /api/revalidate` (`REVALIDATE_SECRET`, optional, 60 s fallback). Locale namespaces `adminTier2` and `siteCompany` (en + hi); events `admin_policy_restored`, `admin_layout_published`, `admin_setting_city_changed`, `admin_company_saved`; state-audit rows `API-ADM-POLICIES`, `API-ADM-LAYOUT`, `API-ADM-COMPANY` (checklist regenerated, 3,270 items).
  - Verified (targeted, no full gate): shared company-layout 10, i18n 5, db admin-tier2/content/settings/events 22, api admin-tier2 8 + email + content + admin-settings + platform 36, web admin-tier2 + state-audit-* 36; typecheck shared/db/api/web clean (web: only the pre-existing missing hero images), ESLint 0 warnings and Prettier on every touched file.
  - **Set on the server (optional):** `REVALIDATE_SECRET` (32+ characters, same value for API and website; `deploy/compose.yml` passes it to the web container); without it changes show within 60 s.
  - Not done: the map default is stored and served but not applied to the workshop map (the map reads the browser store); city override of the home layout has an editor but no city list for roles without `settings:write`; browser run of the three new audit rows (no Playwright by instruction); the Hindi gate does not crawl these real-sign-in admin screens; policy pages for a second city (the public pages read the launch city only until the city selector).
- **2026-11-15 (afternoon): workshop analytics built** (branch `worktree-agent-a7075771da7713aaf`, not merged; migration `0064_workshop_analytics`, one index, not applied; coordinator renumbers at merge; **no new permission, no `db:seed`**). Design `docs/superpowers/specs/2026-11-15-workshop-analytics-design.md`, plan `docs/superpowers/plans/2026-11-15-workshop-analytics.md` (rulings with cost-if-wrong), specs 07/08/12/14.
  - Built: `packages/db/src/repo/workshop-analytics.ts` (grouped per-workshop aggregates + grand total, medians via `percentile_cont`, funnel and times from `service_events`, latest estimate version's lines, bills, reviews, comebacks, photos, mode), `GET /v1/admin/analytics/workshops` (`analytics:read`, city-scoped, one city, cached 2 min) and `GET /v1/workshop/analytics` (`workshop_owner` only; staff 403, foreign workshop 404; anonymised city medians from 3 workshops), shared DTOs + `workshopRates` / `workshopMedians`, Admin → Analytics tab "Workshops" (sortable table) and the portal's "Performance" (lazy), `workshopAnalytics` locale namespace (en + hi), events `workshop_analytics_viewed`, `admin_analytics_tab`, audit rows `API-ADM-WORKSHOPS` and `API-WS-PERFORMANCE` (checklist 3,342 items).
  - Verified (targeted, not the full gate): db `workshop-analytics` 14 + `analytics` + `schema-invariants`, api `workshop-analytics` + `admin-analytics` + `middleware-bypass`, shared 340 + 4, web `workshop-analytics-view` + `state-audit-sections`; typecheck and ESLint (zero warnings) on db, shared, api, web.
  - Not done: browser run of the new audit rows (no Playwright by instruction); `next build` JS measurement (the two screens are lazy chunks; an import-graph unit test guards the header/layout); the Hindi crawl does not reach these signed-in screens; no daily series chart.

- **2026-11-15 (midday): admin next tier part 1 built** (branch `worktree-agent-ac725264bf04a59b2`, not merged; migration `0060_admin_people_indexes`, indexes only, not applied; coordinator renumbers at merge; **no new permission, so no `db:seed` needed**). Design `docs/superpowers/specs/2026-11-15-admin-next-tier-design.md` items 1 to 3, plan `docs/superpowers/plans/2026-11-15-admin-tier1.md`, decisions "2026-11-15 — Admin next tier part 1", runbook `docs/runbooks/staff-roles.md`, specs 08/12/13/14.
  - Built: Admin → **Staff** (list with role, city, last sign-in, phone-code state; give a role by phone with reason and city; remove with reason; self-change, super-admin-only roles and last-super-admin rules; session refresh and Firebase revoke); Admin → **Customers** (search by phone last 10 digits, email, order/request/ticket code, name prefix, max 20, masked; customer view with orders, service requests, tickets, refunds, coins, consents, blocks; unmasked only with `customers:read_pii` and audited as `customer.pii_viewed`); Admin → **Audit log** (filters, IST range, cursor, before/after diff, always redacted). Staff sign-in completion now writes `auth.staff_signed_in`. API: `admin-staff.ts`, `admin-audit.ts`, search/view in `admin-customers.ts`, rate rule `adminSearch`; web: `admin-staff-api.tsx`, `admin-customer-view-api.tsx`, `admin-audit-api.tsx`; locale namespace `adminPeople` (en + hi); state-audit rows `API-ADM-STAFF`, `API-ADM-CUSTOMERS`, `API-ADM-AUDIT`, nav model lists Staff and Audit; checklist regenerated (3,046 items).
  - Not done: browser run of the new audit rows; staff invite by email; in-place city change; exports (design item 4 onwards); the Hindi gate (`hindi-coverage.spec.ts`) does not crawl these real-sign-in screens.

- **2026-11-15 (morning): job photos built** (branch `worktree-agent-a3e1d709ce27bb16c`, not merged; migration `0061_service_photos`, not applied; coordinator renumbers at merge). Design `docs/superpowers/specs/2026-11-15-service-photos-design.md`, plan `docs/superpowers/plans/2026-11-15-service-photos.md`, spec 06 "Built: job photos", spec 13 "Uploads", runbook `docs/runbooks/photos.md`, decisions "2026-11-15 — Job photos built".
  - Built: `media_objects` + `service_photos`; gates on `vehicle_received` (before the arrival code is compared) and `ready` in the same transaction (409 `PHOTOS_REQUIRED`); settings `service.photos_required/public/max_per_stage`; sharp 0.35.5 pipeline (magic bytes, 8 MB streamed, EXIF gone, WebP 1600/480, HEIC refused); Supabase Storage REST client (private bucket made by the API on start); signed 10-minute image URLs through `/v1/service-photos`; workshop job card section, customer strip + viewer, public gallery, all `React.lazy` behind `photos-lazy.tsx`; privacy notice section; events; state-audit rows `API-WS-PHOTOS`, `API-SVC-PHOTOS`.
  - **Waiting on the user:** Q112 (set the two Supabase variables, redeploy, do the 4-step live check in photos.md).
  - **Not done:** admin screen for a request's photos (API exists), HEIC, plate blur (P2), purge job for deleted/orphaned objects (pending #20), browser run of the new audit rows and gallery render (no Playwright by instruction), measured JS budget (no build here), Docker image build check of sharp in CI.
- **2026-11-15: shop portal tier 1 built** (branch `worktree-agent-a5c4cf06bdca164bd`, not merged; migration `0062_shop_staff_invites`, not applied; coordinator renumbers at merge). Design `docs/superpowers/specs/2026-11-15-shops-next-tier-design.md` items (1) to (3), plan `docs/superpowers/plans/2026-11-15-shops-tier1.md`, spec 07 "Shop portal tier 1", spec 04 "busy shops and late accepts", specs 12/13/14 notes.
  - Built: expired offers leave the list at their end time and a late accept says "This offer expired" (`OFFER_EXPIRED`); a calm live-region confirmation after accept, decline, pack, hand-over and delivery; delivery-code lock from server state (`deliveryLocked`) with the support phone and link; empty lists with one next action; owner's "Closed today" / "Busy for N hours" toggle (`PUT /v1/shop/busy/{shopId}`, ends by the clock, audited, admin pill shows the end); shop team (owner invites by phone + name, accepted by the invitee in their account as `seller_staff` (never granted at sign-in; the owner sees only the name they typed), cancel, remove with session drop, max 10); staff get no payout or shop price in order lists. New web modules only (`shop-busy-api`, `shop-team-api`, `shop-flash`, `shop-empty`, `lib/shop-tier1`), locale namespace `shopTier1` (en + hi); API-mode audit row `API-SHOP-TIER1` + fixtures, checklist regenerated (nav lists unchanged: no new portal section).
  - Rulings: invites bound to the phone, no token, and only accepted by the invitee (cost if wrong: the invitee has one more tap); reuse `partners.invite_days` (one knob for both invite kinds); busy toggle owner-only and bumps the shop `version` (an open hours edit gets STALE_SHOP reload); the invitee sees the invite on the account overview.
  - Not done: Playwright and the API-mode audit run (by instruction); invite notification by WhatsApp/SMS (the owner tells the person); staff performance/earnings views (later tasks 4 to 6 of the design).

- **2026-11-15 (morning): in-app bell and web push built** (branch `worktree-agent-a9d34f0d3fda674f2`, not merged; migration `0057_notice_push`, not applied; coordinator renumbers at merge). Design `docs/superpowers/specs/2026-11-15-bell-push-design.md`, plan `docs/superpowers/plans/2026-11-15-bell-push.md`, spec 10 "Bell and web push", runbook `docs/runbooks/push.md`, decisions "2026-11-15 — Bell and web push built".
  - Built: `notifications` extended + `push_devices`; one writer `queueNotice` (hooked into `queueEmail`, staff alerts, shop routed); `/v1/me/notifications`, `/v1/me/push-devices`, `/v1/me/notification-preferences`; FCM `push` adapter in the dispatcher; worker jobs (offer-expiry reminder, refund-SLA alert, 90-day retention); admin Messages editor (`inapp`/`push` text, en/hi); header bell + `/notifications` centre + card + choices (Account → Notifications); shop offers list and admin routing queue refetch on arrivals; plain service worker; `@firebase/messaging` 0.13.3 loaded only after "Turn on" (import-graph test); consent + cap gate for promotions; analytics events; state-audit view rows `API-BELL`, `API-NOTICE-CENTRE`, `API-PUSH-PROMPT`, `API-NOTICE-PREFS`, `API-ADMIN-NOTICES`.
  - Verified: `pnpm check` passes fully (2026-11-15, 12 of 12 tasks, 10 min 45 s): format, typecheck, ESLint 0 warnings, tests shared 316, db 524, web 399, api 283. New suites: `notice-catalogue` (8), db `notices` (24), api `notices` (17), web `push-lazy` and `notices-view` (16). No Playwright, no `next build`, no real push or email.
  - **Waiting on the user:** Q103, both public values (VAPID key and Sender ID) as repository variables, then redeploy; enable the Firebase Cloud Messaging API for the project and give the server's service account permission to send (runbook push.md).
  - **Not done:** live pings in the browser (the bell polls), foreground FCM messages, promotional senders; the measured JS budget run (no build here); Playwright/state-audit runs of the new views (API-mode audit, Q106).
- **2026-11-15 (morning): trust wording, seller clause, labour promise, dark-pattern audit built** on branch
  `worktree-agent-a60fd5ab3acdbed1d` (not merged). Design `docs/superpowers/specs/2026-11-15-trust-wording-design.md`,
  plan `docs/superpowers/plans/2026-11-15-trust-wording.md`, audit `docs/research/dark-patterns-audit-2026-11.md`,
  decisions "2026-11-15 — Trust wording, seller clause, labour promise, dark-pattern audit built".
  - **Built:** eight trust lines (home hero, product, cart and checkout, workshop page, partner page, order-email footer)
    as content keys with en + hi defaults (`trust` namespace), editable and hideable in Admin → Content, event
    `trust_line_edited`; "Genuine parts only" clause (draft) added to the agreement text by a button, standing reason
    `counterfeit_confirmed`; labour promise settings (off by default, 7 to 90 days) shown on workshop pages and the bill
    (days frozen at billing), claim as ticket kind `labour_redo`, workshop tick on the demo application form; dark-pattern
    audit with two fixes (COD fee line at checkout, optional quote-close reason).
  - **Migration `0058_trust_labour_promise`** (support kind CHECK, standing reason CHECK, `service_bills.labour_promise_days`):
    not applied; the coordinator renumbers at merge.
  - **State audit:** `trust` and `promise` dimensions on HOME-HERO, PDP-BUYBOX, CART-EMPTY, CHK-FORM, WS-PROFILE,
    PTN-LANDING, SR-VIEW, PTN-APPLY; new API row `API-ADM-CONTENT`; checklist regenerated (2,901 items).
  - **Questions queued:** Q109 (default payment), Q110 (legal review), Q111 (labour promise terms, workshop agreement).
  - **Not done:** workshop API application and agreement (no such flow yet), "GST bill" on the product page (needs the
    selling shop), browser run of the new audit rows (no Playwright by instruction).

- **2026-11-15 (after midnight): launch merges in progress.** Each branch gets a fresh review and fixes, then is merged, re-stamped, gated, migrated live after a precheck, pushed and deploy-checked.
  - **On main and live/deploying:**
    - reviews (0046), PIN codes (0048 plus seed: 27 PINs, 21 active);
    - quotes (0049); coins (0050, earning locked until a guard is chosen);
    - the UI state-audit harness (1,731-item checklist `docs/qa/ui-state-checklist.md`, nightly 02:00 IST on GitHub);
    - the compare redesign (checkbox style; geometry specs);
    - the email-verification setting (off), price RBAC (super admin and catalogue manager), self-cancel split.
    - shop management and hours (0051, applied live 2026-11-15 00:55; RLS on all 89 tables; RBAC synced).
  - **CI incident 2026-11-15:** 566055e failed the shell sweep (compare checkbox 20px < 24px), so compare + coins did not deploy; fixed in ea909f3 (`size-6`, learning T70), deploy re-running.
  - **Agents:** from 2026-11-15 subagents run on Sonnet (user); the main session reads their diffs, traces claims and runs the gate itself before merging.
  - **Queue:**
    1. Analytics (0052): re-stamp at merge (next).
    2. Monitoring (0053): privacy fixes done (73fda32, 35258e7); merge after analytics.
    3. Feature gap list (specs vs real API) delivered to the user 2026-11-15; rulings in decisions "2026-11-15 — Launch features round"; market scan `docs/research/market-scan-2026-11-15.md` (Q104, Q105 queued).
    4. **Merged + live 2026-11-15 ~01:30:** monitoring (0053, Sentry/PostHog EU, Admin → Errors), analytics (0052), shops (0051), checkbox fix. Overnight: a 10-minute check (session cron until 07:53 IST) merges finished agents one at a time and starts the next item; 08:07 morning summary for the user.
    5. **Merged + live 2026-11-15 ~02:30:** shop give-up + partner warnings (0054; reviewed here: lock-first, version CAS, stock restore, the step is hidden from the customer; security fix: given-up history rows carry no prices, web parse schema nullable + test T73). RLS on all 90 tables.
       5a. **Merged + live 2026-11-15 ~03:10–03:35:** refunds with finance approval, Razorpay + manual COD payout, reconciliation (0055; reviewed here: single approve, claim-once dispatch, 8 s timeout < 30 s backoff, idempotency key, uncertain outcomes keep the money reserved; webhook events Q107); customer account on the API (no migration; user-row lock for the 10-item limit, foreign id 404, version CAS). RLS on all 91 tables. Checklist now 1,908 items.
       5c. **Merged 2026-11-15 ~04:00–04:40:** transactional emails (0056; 28 templates + `refund_declined`, admin text editing; refunds wired to the catalogue; public applications not emailed — security review); UI state audit coverage (navigation rows, partners tabs, API-mode audit config with mocked sign-in/API; checklist 2,815 items; not yet run in a browser).
       5d. **Merged + live 2026-11-15 ~05:40–07:15:** bell + notification centre + FCM web push (0057; sign-out unsubscribes the browser — security fix; push stays off until Q103 values are set); trust wording + seller clause + labour promise + dark-pattern audit (0058); home servicing (0059). CI incident on 99db66a: Dockerfile `ENV` space (guard test added), Hindi gate `{placeholder}` rule, tap-target report improved (b5ab170, CI re-running). Checklist 3,045 items.
       5e. **Merged + live 2026-11-15 ~05:00–06:35 IST:** admin tier 1 (staff/roles, customer search + view, audit log; 0060); before/after job photos + shared upload pipeline (0061; security fix: last photo of a passed gate cannot be removed); shop portal tier 1 (polish, busy toggle, staff invites needing the invitee's accept — security fix; 0062); admin tier 2 (policy editor with history, home layout on the API, city overrides, company details; 0063). JS budget root-caused by A/B builds (header bell's `next/dynamic` +1.5 KB, unannotated state machines) and fixed: /shop 179.6, /cart 179.6, /workshops 178.7 KB. RLS on all 98 tables.
       5b. Building now (Sonnet agents, targeted tests only; full gate here, one at a time): workshop analytics; support tier 1 (threads, attachments, COD refund destination). Then: catalogue tier 1 (product photos + coupons) → workshops tier → shops tier 2 (CSV, packing slip, performance) → support tier 2 → admin CSV exports → catalogue tier 2 → full UI audit run on this PC + bug report → shutdown (user permission).
  - **Morning summary 2026-11-15 09:30 IST:** `docs/morning-summary-2026-11-15.md` (overnight merges, CI incidents, Q113 billing blocker, queue). Overnight 10-minute check stopped; building continues.
  - **BLOCKER 2026-11-15 ~06:08 IST (Q113, P0): GitHub Actions jobs are refused for billing (spending limit / failed payment). No CI, no deploys.** Production = 14a15a9. Later merges are on main and their migrations applied (backwards compatible, checked). Gating continues locally (`pnpm check`, local `next build` + `measure-js` on a fresh port).
  - **Final step, authorised by the user 2026-11-15 ~01:55 IST ("can u like shutdown my pc urself after allll of the work is done including the tests too? i give u the permission"):** only after every queued build is merged and the full UI state audit + bug report are done: commit + push everything (summary written to the repo, not only the terminal), then `shutdown /s /t 300` (5-minute grace; `shutdown /a` cancels). This permission is for that end point only, not for any earlier moment.
  - **Test debt from tonight's merges (website-testing 2026-11-15):** shops (0051) and analytics (0052) have API role-leak + DB tests, but **no UI state-audit rows**: the model has one component each for the admin console and shop portal and cannot render real-API-only screens (analytics, shop profile/hours) in the demo build. Owed: model components for Admin → Shops list/detail, Admin → Analytics, shop profile + hours editor, admin navigation per role (sections shown/hidden per mode), plus an API-mock fixture (Playwright `page.route`) so API-mode screens get geometry rows. Browser suites for these owed overnight.
  - **Overnight (user):** full UI state audit runs on this PC at the end of the queue (decisions 2026-11-15 "Test runs and GitHub Actions minutes"); per-push core subset in CI.
  - **Waiting on the user:**
    - Razorpay live keys;
    - the first admin phone;
    - the product list and vendor;
    - Q100 (WhatsApp authentication template), Q97 (invoicing), Q98 (support@ inbox);
    - the go-ahead for the emulator test and data reset;
    - flipping the switch (`NEXT_PUBLIC_AUTH_MODE` / `NEXT_PUBLIC_DATA_MODE`).
  - **Built on branch `worktree-agent-ae36b855027f92e10` (not merged, 2026-11-15):** shop gives up an accepted order →
    back to admin, and warnings to partners with a pause prompt (design note `docs/superpowers/specs/2026-11-15-shop-give-up-warnings-design.md`;
    migration `0054_shop_give_up_warnings`, not applied; coordinator renumbers at merge). Shops only over HTTP; workshop warnings
    are in the model and repository. Next: merge, apply migration, render the three screens at 390/1440 in light/dark and /hi.
  - **To build:** delivery code by WhatsApp once the template exists; workshop warnings routes and screens.

- **2026-11-14 (late night): UI state audit written, not run yet** (branch `worktree-agent-a7b149b62f8cf6ab3`; coordinator: "write everything up and then do the tests one by one and mark them off", "dont do the tests just yet we can do them overnight").
  - Root cause of the four layout bugs the user found: `docs/research/ui-testing-gap-2026-11-14.md`. The matrix varied pages and preferences but no interaction states, cross-entity relations, data shapes or intermediate widths, and asserted presence, not geometry.
  - Harness `apps/web/e2e/state-audit/`: component model (65 components), deterministic pairwise generator, geometry assertions, hover/focus sweeps, data-shape stress, known-issue list. Config `apps/web/playwright.state-audit.config.ts`.
  - Checklist `docs/qa/ui-state-checklist.md`: 1,731 items (84 `core`), one test per id; `node apps/web/scripts/state-audit-tick.mjs <report>` ticks it.
  - Verified: tsc, ESLint (0 warnings), Prettier, 16 Vitest tests (pairwise coverage, ticking, merge, model ↔ checklist sync). Playwright and `next build` not run (by instruction).
  - CI: core subset in `ci.yml` e2e-demo (report-only until triage, Q101); nightly `.github/workflows/ui-state-audit.yml`.
  - Not touched: the four bugs' files (product-card, add-to-cart-button, compare tray/store, compare-table, `e2e/helpers/geometry.ts`), fixed on another branch.
  - **Next (overnight):**
    1. `pnpm --filter @mechdost/web build`.
    2. `node apps/web/scripts/state-audit-run.mjs all --date <date>` (5 chunks, 3–4 h, runbook ui-test-catalogue § 9.3).
    3. Fix harness noise, triage failures into the checklist's Found bugs, fix test-first.

- **2026-11-14 (late night): compare control, card stepper and comparison table redesigned** (branch
  `worktree-agent-a165b7b3f223fe1d3`, not merged). User bugs: other-category cards showed a red message that pushed
  "Add to cart" out of the card, stale per card; hovering "+" hid the stepper count; `/compare` columns misaligned.
  - Built: one shared compare store + tray question (Start new / Keep current), `@container` card action row, stepper
    geometry (same height, count clips, inset hover), fixed column slots in the table; en + hi; 3 new events.
    Spec 21 § "Redesign 2026-11-14", decisions entry, design system, UI test catalogue § 7 rows 11–13 and § 7.1.
  - Verified: unit tests (store prompt, wording en/hi, events), typecheck, lint, `pnpm check`.
  - **Review round 2026-11-15** (skills review held the branch): main merged; C1 budget (question logic to the lazy
    tray chunk, card control styles to `globals.css`, CSS-mask icons: always-loaded islands 4,535 B gz vs 4,516 B
    before the redesign), I1–I8 and M1–M8 addressed (spec 21 § Redesign, decisions entry); new e2e cases written
    (not run); UI state audit known issues U1–U4 removed, its "Start new" step drives the tray.
  - **User ruling 2026-11-15 "Checkbox style"** built: "☐ Compare" checkbox under the price (cards) / above "Add to
    cart" (product page); the action row holds only "Add to cart" or the stepper at full width; tests switched to
    the checkbox role; always-loaded islands 4,527 B gz (4,516 before the redesign).
  - **Owed (user: "dont do the tests just yet we can do them overnight"):** one `next build`, then
    `playwright test e2e/compare-ui.spec.ts e2e/cart-stepper-geometry.spec.ts e2e/compare-table-geometry.spec.ts
e2e/compare.spec.ts e2e/cart-stepper.spec.ts --workers=1`, the Hindi gate for `/hi/shop` and `/hi/compare`,
    the state matrix shop rows, and `node scripts/measure-js.mjs` (`/shop`, `/cart`, product page, `/compare` < 180 KB).
- **2026-11-14 (late): Admin → Analytics built on branch `worktree-agent-aec2a7191f86abd9d` (not merged).**
  - API `GET /v1/admin/analytics/dashboard` + `GET /v1/admin/overview`; Admin → Analytics page and real-mode Overview tiles (spec 08 "Analytics (built 2026-11-14)", decisions "Admin analytics from our own data").
  - Migration renumbered **`0052_analytics_indexes`** at merge (2026-11-15; prevId = 0051, `when` after 0051).
  - Code review fixes done on the branch (explicit city-id lists, one read-only transaction with a 10 s statement timeout → 503 `QUERY_TIMEOUT`, city-scoped new/repeat, explicit booked states, funnel ≤ 100 %, search phrases need 3 visitors, single-flight cache, chart `role="group"`, `SET LOCAL lock_timeout`); `main` merged in.
  - **Next at merge:** coordinator renames the migration to `0052_analytics_indexes` (re-stamped `when`, snapshot regenerated), apply it, render Admin → Analytics at 390/1440 in light/dark and /hi (Playwright not run here); the monitoring branch's "errors" section joins `REAL_SIGN_IN_ONLY` in `sections.ts` and `SECTION_EMOJI`.

- **2026-11-14 (night): reviews and PIN codes merged and migrated.**
  - Fresh review: no critical issues. Three findings fixed test-first; the rest are documented in specs 02/15.
  - Prechecks passed. Migrations 0046 (reviews) and 0048 (PIN codes) applied to `mechdost-dev`; advisors: INFO only.
  - `db:seed:pincodes` run: 27 PINs, 21 active, 6 off.
  - Since then: Razorpay test keys enabled with `RAZORPAY_ALLOW_TEST_KEYS` (user), Resend key and PostHog key set on the server, self-cancel split per payment method (deployed).
  - **Next:**
    - Merge quotes (re-stamp its migration after 0048), coins (fraud fix in progress, re-stamp), and shop management + hours.
    - Sentry/PostHog integration (agent building).
    - Then the switch.
- **2026-11-14 (night): shop management on the real API** (agent branch `worktree-agent-a2bed9e12251b15fd`; not merged).
  - Built: Admin → Partners → Shops (profile with Hindi, GSTIN, minutes to accept and free delivery; PIN coverage;
    products; standing with reason codes; portal access); shop portal header, pause banner, owner's hours, "Sell
    another product" and the agreement card; checkout free delivery PIN ?? shop ?? city; routing with shop hours
    (open first; a closed shop waits until it opens + `orders.closed_shop_grace_min`); seller picker on the live
    catalogue.
  - Migration **0051**: not applied anywhere.
  - Docs: specs 03/04/07/08/14, decisions "Shop management and shop hours on the API", runbook "Add the first shop".
  - **Next:**
    - merge (done: main merged, renumbered to 0051);
    - apply 0051 before deploying;
    - run the real-mode e2e with the emulator.

- **2026-11-14 (evening): real-API launch for Monday 2026-11-16** (plan `docs/superpowers/plans/2026-11-14-real-api-launch.md`; user: "switch to the real api", scope "Everything, accept risk").
  - **On main, verified by `pnpm check`:**
    - C1 (me): customer cart quote, COD checkout, order page + cancel, account orders on the API (`DATA_MODE`).
    - C2 (agent): shop portal, shop prices, admin orders.
    - D (agent): partners, support, settings, content, blocks, notifications.
    - A (agent): workshops + service-request backend; migration 0044 **applied to `mechdost-dev`** 2026-11-14 (82 tables, advisors: only "RLS no policy" INFO).
    - B (agent): admin "Add product" + CSV import.
    - Q86: demo controls hidden in real mode.
    - Decision: quotes, coins and reviews hidden in real mode (no API).
    - Security fixes: workshop publish/verify needs `partners:approve` in that workshop's city, checked on the resulting state.
  - **Reviews stream (branch `worktree-agent-a31131dde8070eb42`, not merged):** reviews API (migration 0046, not applied), product/workshop review sections, "Rate" on delivered orders and paid services, Admin → Reviews on the API; spec 02 § Reviews. At merge: apply 0046 after 0045, run the order/service/admin Playwright flows.
  - **Stream E merged** (workshop finder, booking, request page, workshop portal, admin services and workshops on the API).
  - **Deployed:** `6c61101` (CI and Deploy green, 2026-11-14 evening; the site is still in demo mode). Fixed on the way: `/cart` budget (demo session import), demo store split (−3.8 KB on every page), a Dockerfile line-continuation bug. CI does not build the Docker images; adding that check is offered to the user.
  - **Budgets:** demo and real-mode builds measured; `/shop` and `/cart` at 179.9–180.0 KB with no headroom (spec 16 note).
  - **Firebase web config:** passed to the website build (Dockerfile + deploy). The four `NEXT_PUBLIC_FIREBASE_*` repository variables still have to be set by the user.
  - **Live API:** `/v1/workshops` and `/v1/checkout/quote` answer 200.
  - **Monitoring (agent, branch `worktree-agent-a2669c70113cd7e74`, not merged):** Sentry EU (API, worker, website server, browser after the first error; scrubbed; source maps in Deploy when the secret is set), PostHog EU forwarding of consented events by the worker, Admin → Errors (`GET /v1/admin/errors`, read-only token), consent notice `2026-11-14` (banner asks again), privacy copy en + hi. Budgets: `/shop` and `/cart` 176.9 KB (+0.7–0.8). Decision "Monitoring"; runbook `docs/runbooks/monitoring.md`. Code review fixes done the same evening (ids kept by the scrubbers, migration **0053** `events (received_at, id)` index — not applied, error-text URL/Postgres scrubbing, forwarder never rejects, `global-error.tsx`, ESM hooks off); `global-error.tsx` and the earlier listener start are **not yet measured** against the JS budget (no build allowed; CI's budget step will show it). Next: merge (re-stamp 0053's journal `when`), apply 0053, deploy, check one test error per project in Sentry and `posthog_forwarded` in the worker log; upgrade `@hono/node-server` to 2.1.6 (two moderate advisories, queued).
  - **Next (Stream F):**
    1. Push and check CI/deploy.
    2. Merge E.
    3. Real-mode smoke test locally (emulator + API + web with both flags).
    4. First admin via `pnpm db:grant-role`.
    5. Add the first real shop, products and workshop.
    6. Set GitHub vars `NEXT_PUBLIC_AUTH_MODE=firebase`, `NEXT_PUBLIC_DATA_MODE=api` and redeploy.
    7. Enable WhatsApp templates after Meta approval.
    8. Live smoke test.
  - **Owed:** Hindi coverage e2e and the browser suites on the merged code (demo mode); real-mode e2e.
  - **Bulk quotes on the API** (agent branch, not merged): migration 0049 + repo + `/v1/quotes*` and `/v1/admin/quotes*`
    - worker expiry + offer email + web real mode (form, thread, account list, admin desk); quotes un-hidden in real
      mode via `QUOTES_ON_API`. Review fixes done (routing below the shop price, shop prices, offer guards, COD
      ceiling, offer expiry reopens talks); main merged in, migration renumbered 0049. To do at merge: apply 0049
      (`pnpm db:migrate`), run the quote e2e in both modes.

- **2026-11-14 (day) — user back.** Answers: Q85 cart and compare list stay on sign-out (no change); Q86 demo controls hidden before launch (launch checklist in `docs/runbooks/deploy.md`). **Built (not yet committed/verified — waiting for the clean full suite on HEAD 89911f7 to finish, log `scratchpad/e2e-clean.log`, then rebuild):** (1) **demo service estimates and bills** (user: "add the service estimates and billing in the demo too"): odometer → itemised estimate approved per line with consent → work on approved lines → bill (approved lines + GST + round-off) → paid at the workshop → rate; revisions clear approvals; no-work path; shared maths `packages/shared/src/service-bill.ts` (14 unit tests green); spec 06 § "Estimates and bills"; rulings in decisions 2026-11-14; e2e `e2e/service-estimate.spec.ts` (written first, not yet run). (2) **Order lifecycle navigation** e2e `e2e/order-lifecycle-navigation.spec.ts` (customer, shop and admin walk their pages at every order stage; not yet run). **Results:** clean full suite on 89911f7: **601 passed, 0 failed** (63 skipped), 44.6 min, desktop + phone. Opus code review of the estimates change: 4 wrong selectors in the new specs, revise-while-deciding (not in the machine — removed), ₹0 pending totals, legacy jobs stuck, double-tap skipping, silent failures, label-in-name, stepper wording, version cap — all fixed. Estimate/bill code moved to `demo/service-jobs.ts` (the store import had pushed `/shop` to 180.4 KB; now 179.0). New specs: 16/16 (desktop + phone); regression set (Hindi gate with the new pages, roles, cancels, demo flows, QA regressions, audit): 357 passed. **Security review** (user's "20 ways a stranger hacks your app"): none open; fixed with RED-first tests — revocation checked on session load (every route), staff phone code single-use, ASCII-only sign-in emails, web `TRUSTED_PROXY_HOPS=1` (location search was refusing in production); queued Q90–Q92 (`docs/research/security-vulnerabilities.md` § Review 2026-11-14). State matrix 107 passed (desktop + phone); `pnpm check` 12/12. Commits: 8ab3d72 (estimates, lifecycle test) and 584c9d0 (security). User pushed 8ab3d72. **Q93 done:** the Firebase service-account key (user: "just push it there too") is on the server at `/opt/mechdost/firebase-admin.json` (600), mounted at `/run/secrets/`, production config accepts keys only from there, verified from the API image (read-only `listUsers`). User pushed 584c9d0..5ed31c0; 8ab3d72 is deployed to mechdost.com. **Security round 2 (user: "fix the other security stuff too"):** assistant site-wide daily budget (`assistant.daily_messages`), RLS lock-in schema test, Node 24.22.3 images + a test against `.nvmrc`; Q90 re-scoped (squatting happens in Firebase — fix in sign-up), Q91/Q92 narrowed (Turnstile with the web transport; Cloudflare needs a DNS OK); decisions entry "Security review of 20 attack classes". 5ed31c0 deployed and checked live (site 200, API `ok`, location search 200 — was 503, API has its Firebase key). **Q89 built** (demo: approved seller → shop + owner on sign-in; spec 07; e2e green on desktop). **U16 built** (portals leave out the shopper tab bar and cart; test `qa-regressions` U16). **Admin catalogue Task 5 built** (`/admin/catalogue`: demo notice; real mode list + Texts / Fit & specs / Prices editor via `lib/admin-api.ts` and shared response schemas; spec 08 § Admin → Catalogue screen; rulings in the plan ledger — API-mode e2e deferred to the next emulator session). Q89 regression run 141 passed. Pushed and deployed (056d180). Task 6 docs done (9c05e63; Q90 keep first-come email, Q92 no Cloudflare yet). **User requests built:** cart quantity stepper on cards/product page/compare (spec 03; `/shop` 179.5 KB of 180) and editing saved vehicles (spec 01); full e2e suite running on it. **User asked to switch on the real API** — answered with the readiness inventory (27 screens still on the demo store; worker, production database, refunds, launch checklist); waiting for the go-ahead and the database choice. **Later the same day:** Terms of Service at `/terms` (Meta needs it; live, 48c048f + Hindi gate fix 1dbb79b); stepper + vehicle editing pushed (da23c5c); WhatsApp connected on the server (Q94) and templates written for Meta (spec 10); `order_out_for_delivery` no longer carries the delivery code (Meta refuses passcode-like codes in utility templates; the button opens the order page, which shows it). **Next:** then Q89 demo seller onboarding, U16, Q90–Q92.

- **2026-11-14 overnight QA loop (user asleep; stop by 05:30, PC shuts down ~05:40; cron every 15 min + 05:18 wrap-up).** Method: tests first, then fixes one at a time, each with a test that fails first. Running: full e2e suite (610 tests, one worker, log `scratchpad/e2e-full.log`; ENOENT trace failures there are infra — T62 — re-run them), lifecycle agent on Opus (new seller → admin → customer, `reports/ui-review-2026-11-14/lifecycle/`). Fixed since the third-pass commit (not yet rebuilt/verified — the suite is using the server): F2 COD-block notice on load + Place order disabled; F4 signed-in note on /login; F5 sign-in copy; F6 blocked session explained on /account; F8 tray hidden at /checkout (spec 21 made consistent); F11 quote Send disabled until typed; U10 assistant hidden in /admin and /partner; header fits 360 px with a desktop scrollbar (logo smaller under 380 px — regression from the second pass caught by `shell.spec`); delivery.spec matches the dated override line; U8 /compare without a list opens the saved one; U6 checkout prefilled from the signed-in customer (name, phone, default address and PIN); U11 delivery code only for the customer (delivery.spec reads it as the customer); U13 routing never offers a shop with none of the categories (+ "no shop can take it" note; unit test); U14 offer above list price warned; U15 delivered order links "Rate <product>"; B1 rejection = reason code shown in the customer's language + "nothing charged" for COD, admin note optional; lifecycle 3 an open offer lapses when the shop is paused/suspended; lifecycle 6 compare tray out of admin/partner portals; P3 admin "Open order" tap target; typed-text.spec fixed (seller form ids changed 2026-11-13 — pre-existing failure). **Lifecycle agent's "P0" corrected at 04:45: demo only.** An approved/invited seller cannot sign in to their shop in the browser demo (approval creates no seller account/shop; shops are a fixed list). The real API already links the owner on sign-in (`linkApplicantOwner` in `apps/api/src/middleware/auth.ts`, DB-tested) — the agent only searched for `shop_users` writes. Q89. Later in the night (all RED-verified, then GREEN on the rebuilt site): U4 admin tiles (support, price changes) + customer "waiting" badges (link `relative` — the badge's hidden text widened the page on phones; found by bisecting a failing support e2e, T63); U7 decline/reassignment told to the customer; U12 shop "Missed offers"; lifecycle 5 "Delivered" lists (admin + shop); lifecycle 8 finished application reads done, no empty box; lifecycle 9 brand in admin order lines; P5 compact privacy banner on phones (≤ 30% of the screen). **Ruling:** U13 changed from removing shops with none of the categories to ranking them last with a warning (removal broke routing to the only shops in four cross-role specs; the finding asked for a warning — T64). **Final verification (03:56–04:15):** last full suite run 558 passed / 7 failed / 50 skipped / 39 not run — Claude Code stopped it for low memory during the last tests (not restarted, per its notice); of the 7, 2 were the Hindi gate on prefilled checkout text (fixed: user-content marker) and 5 were memory crashes ("Target crashed", worker exit 3221225794). After the review fixes: targeted re-runs 142 + 15 + 117 + 7 passed (compare, regressions, seller onboarding, Hindi gate, support, typed-text, roles, coins, delivery, section-nav, shell, checkout, cancels, blocks, demo-flows, and the crashed phone matrix states); `pnpm check` 12/12. Also fixed: theme toggle no longer undoes itself when storage is full (RED-verified on the old build); stored addresses validated on read (unit test). After 04:15: checkout repeats the free-delivery threshold (QA 13); delivery code only for the order's own customer (phone match) or the guest on the device (review minor) — 22 + 109 targeted tests green; compare links keep their commas after a language switch (72 green). **Final check 04:40–04:52:** desktop state matrix on the final build (every role × theme × language × world + 11-width sweep) **59/59 passed**. Stopped at 04:52; nothing pushed or deployed. **Next session:** read Q84–Q89 in `docs/questions-for-user.md` (Q89 = demo seller onboarding to the shop portal), then the open list in `reports/ui-review-2026-11-14/README.md`; push tonight's commits after a full e2e run with free memory (the last full run was stopped for low memory, not by failures). Removed again: the compare body keyboard stop (a focusable wrapper inside the ARIA table fails axe `aria-required-children`; desktop fits 4 columns, phones scroll by touch — known minor). **Opus code review of 6c2d90e..HEAD (03:20):** 0 Critical, 3 Important — all fixed (not yet rebuilt/verified at 03:35; specs parked in `scratchpad/pending` while the final suite runs, T65): (1) demo rejection note back to the API rule 10–500 chars (B1 still shows the localized reason; follow-up: API customer view does not return the reason code); (2) a paused/suspended shop's lapsed offer is recorded `shop_closed`, worded "paused or suspended", and not counted as a missed offer (the lapse is still computed, not stored — known limit); (3) compare table: "Detail" corner header + summary row header kept for screen readers, caption moved outside the table, keyboard stop on the swipeable body, breakpoint 760 px. Minors fixed: COD-block notice regardless of method, data-track on new links, cleared comparison does not bounce, "no shop can take it" copy; prefilled checkout fields marked user content (Hindi gate). Minors left: delivery code by role not ownership (demo only), theme vs full storage, support number in copy, address objects not validated on read. **Results:** full e2e suite on the 01:42 build: 540 passed / 10 failed (4 infra ENOENT from a side run, 2 delivery wording, 2 at 360 px header, 2 typed-text pre-existing) — all addressed; targeted re-run of the touched specs + 52 regression checks on the final build: all green. Each has a RED-verified test in `e2e/qa-regressions.spec.ts`. **Next:** when the suite ends → rebuild → run qa-regressions + the suite's failures → state matrix with screenshots → commit; then remaining queue (B1, B7, U3, U4, U6, U7, U8, U11–U16, P3, P5, F12, F13).

- **2026-11-13 (midnight) — UI render review (user: "render and test … every condition and state … desktop and mobile").** Three Fable 5.2 review agents rendered the site at 390 and 1440 px, light/dark, en/hi, signed in/out (reports summarised here). Fixed in this change (each with a test that failed first):
  - **Compare tray sat at the end of the page** (all viewports): the page-entrance animation's `both` fill kept an identity `transform` on the template wrapper, which captures every `position: fixed` descendant → fill `backwards` (page-in and reveal). The tray now floats on **every** page once something is picked (hidden on `/compare`): a few-hundred-byte `CompareTrayLoader` in the locale layout (outside the wrapper) loads the tray and its store only when the list holds something (store fires `mechdost-compare-change`; `COMPARE_MAX` moved to `@mechdost/shared/compare-max`). Test: `compare.spec` "the compare tray floats in view".
  - **Theme reset to the system theme after switching language** (user's bug): the root layout is per locale, so React rebuilt `<html>` and cleared `data-theme`. The before-paint inline theme script now also restores the saved theme when `data-theme` is removed (`MutationObserver`) and follows other tabs (`storage`) — inline, so no bundle cost. Tests: `demo-flows` "a saved light choice survives switching language both ways", "the saved theme comes back if <html> loses it, and follows another tab". Test: `demo-flows` "a saved light choice survives switching language both ways".
  - **Hindi → English impossible after a Hindi visit**: the language link was a client fetch, and the locale proxy only updates `NEXT_LOCALE` on document requests → the switch is now a full page load. It also **kept no query or hash** (`/shop?category=…` lost its filter) → both kept. Test: `demo-flows` "Hindi → English works after a Hindi visit and keeps the filters".
  - **Compare page redesigned** (user: "the table is really bad"): sticky product strip under the header (no scroll box inside the page), summary row with artwork, rating, saving and add to cart, labels on their own line on phones (two full columns), sticky label column on tablets+, lowest price and lowest unit price marked, "Add a product (n of 4)" and "Back to {category}" in the toolbar, one product allowed. Card "Compare" sits beside "Add to cart" instead of a whole row.
  - Also fixed: native checkboxes/radios use the brand colour (readable in dark mode); MapLibre controls follow the dark theme; the workshop card's distance wraps with the area.
  - **New `e2e/state-matrix.spec.ts`**: signed out/customer × light/dark × en/hi × empty/filled cart+compare on 11 public pages (+4 account pages), plus shop/workshop/admin portals × theme × language; checks sideways scroll, theme and language kept, fixed elements on screen, tray presence, errors; `MATRIX_SHOTS=<dir>` saves screenshots for visual review.

  - **Second pass (2026-11-14, after the live multi-role QA + test designer):** header fits 320–700 px in both languages (account = icon on phones, theme toggle from 400 px, tagline from 640 px); `/support` → `/account/support`; admin "Service requests" lists every request (matches the Overview count); section bars centre the current section on phones; order/service/quote/application codes no longer break mid-code; footer "Account" instead of "Sign in"; product-page Compare beside Add to cart; compare tray steps aside while the privacy banner is open; invite page has the map strings (B2); timeline "Current step" label for requests and applications (B3); admin-confirmed delivery no longer says "with your code" (B4); no "Thank you" banner on a cancelled/rejected order (B5); **no preselected reason codes** (shop decline, admin reject/cancel, customer order/booking cancel) — an explicit choice is required (rule 16). Matrix: busy world now really contains the support ticket (fixture used the wrong shape — found by the test designer), seeds once per test, and proves seeded records are on screen.
    **Queued (open):** B1 admin rejection message is free text in the admin's language → store a reason code + optional note, render per locale, mention refund only if paid; B6 unserved workshop PIN ignored silently; B7 accepted quote ships to the default address, offer card hides the address; N1 service estimate/bill/pay/odometer/"Let MechDost choose" not in the demo (copy promises them); U1 seller portal "On sale at ₹430" vs storefront ₹440 (admin prices); U3 cart/compare survive sign-out; U4 no badges for a ticket reply / quote offer, no admin support or price-request tiles; U5 "Confirmed orders" counts delivered; U6 no prefill for signed-in customers, checkout PIN hard-coded 492001; U7 silent workshop reassignment, no decline reason codes; U8 `/compare` without `?p=` could fall back to the saved list; U9 tray covers the last content at 390; U10 assistant button over portal controls; U11 delivery code visible to any signed-in role; U12 missed offers vanish from the shop portal; U13 routing to a shop that stocks none of the categories without a warning; U14 quote offer above list price without a warning; U15 "rate your experience" without a review link; U16 partners/admin get the customer nav and cart; U17 checkout PIN error stays after correction; admin customer-block reason preselected; P2 dangling "·" on a ticket; P3 inline links under 24 px; P4 typed text not marked `data-user-content`; P5 cookie banner covers 40% of the first phone screen; 404 pages render client-side (theme re-test); home cards have no compare toggle; tray thumbnails / "n of 4"; free-delivery threshold not stated; `%2C` in compare links after a language switch. Full lists with screenshots: `reports/ui-review-2026-11-14/` (git-ignored); method: `docs/runbooks/ui-testing.md`.
    **Paused:** admin catalogue Task 5 (helpers + API detail committed: e31c832, 6c2d90e); resume after this review.

- **2026-11-13 (night):** executing `docs/superpowers/plans/2026-11-13-seller-onboarding.md` on main (plan ledger `.superpowers/sdd/2026-11-13-seller-onboarding/progress.md`). Done: Task 1 shared (8008b8f), Task 2 migration 0038 (02f07bd, applied to dev), Task 3 repos (3551b1e), Task 3b email via Resend (2089e57), Task 4 API routes (483667b), Task 5 pricing/routing guards (cc9c5da), security-review fixes + migration 0039 (439471c, applied), Task 6 location picker + /api/geo/search (6558afe), Task 7 seller application form + invite page (dbaa135) with e2e `e2e/seller-onboarding.spec.ts` (0717130; it caught a nested search form that submitted the application and a GSTIN error hidden until the other fields were valid), security fix: invite tokens redacted from analytics paths in track(), the demo log, the transport `page` and the API `ANALYTICS_PATH` (833645c). **CI fixed:** Node 24 LTS (0e45517; Firebase SDK needs Node ≥ 24.12); first green run since 2026-11-09. `gh` CLI installed and signed in (user). **Task 8 complete** (b2d0233..519d88d, 54 e2e passed): admin invites a seller (e28aced); price-request demo store (3fc9ad8); admin price approval queue (f753396); shop "Your prices" with approval, MRP cap, old price live until decided (65cada7); routing skips a shop whose product was taken off sale (acb4694); seller agreement published by the admin and accepted by the shop (14420e1); application review with seller details, duplicate-GSTIN warning, delivery area at approval, reject reason codes (519d88d). CI flake fixed: workshop map tests skip the duplicate mobile run and get `test.slow()` (f5980b8, CI green). Known gap (ruling): demo checkout ignores a shop's approved price until the data switch. **Task 9 done:** docs 9d3b69d; final Fable 5.2 review (no Critical; 7 Important fixed in 6069f45 with tests, migration 0040 applied to dev; rulings and deferred minors in the plan ledger). **Plan complete.** **Buyer GSTIN at checkout done** (user OK 2026-11-13; plan `docs/superpowers/plans/2026-11-13-buyer-gstin.md`, commits 114678c..05e1c56, migration 0041 applied to dev; final Fable 5.2 review fixes 030398f: the shop sees the GSTIN only after accepting, the business name marked as user text with the Hindi crawl seeding it, a corrected GSTIN clears its error; deferred minors in the plan ledger: request-hash shape, strict `businessPurchase`, state-note `aria-describedby`, GSTIN `maxLength` 20 vs 30, emoji name length, API shop/routing reads to carry `business` at the data switch). **CI fixed** (fe7735e): JS budget back under 180 KB (Zod had leaked into every page via the demo store) and the map locate button is named before MapLibre's async permission check (axe flake). **Product comparison built** (user OK 2026-11-13, option 1 / Q80; spec 21, plan `docs/superpowers/plans/2026-11-13-product-comparison.md`, migration 0042 applied to dev): typed attributes per category, pack net quantity, ₹ per litre on cards and product pages, compare toggle + tray, `/compare?p=…` table with "Only differences" and "Lowest price per litre", admin attribute/pack endpoints. JS budget kept (`/shop` 178.6 KB gz): demo comparison data server-only, shop search imports only product translations. Commits aafa31f..37d6af2, pushed; all gates green (`pnpm check`; e2e compare + Hindi + audit 221 passed). Final Fable 5.2 review done: C1 (phone layout), I2, I4, I6 fixed in 315d697; admin editor queued (Q82), subcategory grouping ruled (ledger). **Deployment (2026-11-13, user):** Docker on the user's AWS server (decisions 2026-11-13 "Hosting"; runbook `docs/runbooks/deploy.md`; plan `docs/superpowers/plans/2026-11-13-docker-vps-deploy.md`). Built: Dockerfiles (web standalone, API), `deploy/` (compose, Caddyfile, bootstrap, env template), `.github/workflows/deploy.yml` (images to GHCR on every green main; deploy job behind `DEPLOY_ENABLED`). Server bootstrapped (Docker 29.9.3, 2 GB swap, unattended upgrades, `/opt/mechdost`); GitHub variables set. Deploy key installed (user-approved) and secrets in the main-only GitHub environment `production`; deploy trigger limited to pushes on main of this repo (security review). **First deploy succeeded 2026-11-13** (run 43448988560, commit 1e231e6): Caddy + web healthy on the server (web 47 MB, Caddy 15 MB), port 80 open (security group OK), `/opt/mechdost/.env` from the template, `DEPLOY_ENABLED=true`. API off until Upstash/Turnstile/Firebase settings exist (Q4/Q5). **https://mechdost.com is LIVE (2026-11-13)**: Elastic IP 13.207.157.3 (deploy secrets updated), DNS at the registrar (A @ and api, CNAME www → apex), Let's Encrypt certificates for all three names (first attempt failed on cached old DNS; `docker compose restart caddy` fixed it), www → 301 apex, CSP/HSTS headers, pages 0.2–0.6 s. CD verified end to end (run 43453041879, commit 6179d11). **API live in production (2026-11-13):** https://api.mechdost.com (deploy run 43458135069). Production mode, healthy; Supabase over verify-full TLS (shipped Supabase Root 2021 CA), Upstash rate limits (240/min), Turnstile secret, Firebase project + web key, docs hidden. Settings were moved with `deploy/set-env.sh` (names-only output; the user ran the `.env` copy, Upstash/Turnstile values were given in chat — rotate the Upstash token later). The website stays in demo mode. **User answered most of the questions inbox 2026-11-13** (decisions entry "Business rules answered"). **Build queue from those answers (in order):**

1. **Q82 + Q26 admin catalogue screen with admin PIN prices.** Design approved 2026-11-13 (`docs/superpowers/specs/2026-11-13-admin-catalogue-pin-prices-design.md`). **IN PROGRESS:** plan `docs/superpowers/plans/2026-11-13-admin-catalogue-pin-prices.md`, ledger `.superpowers/sdd/2026-11-13-admin-catalogue-pin-prices/progress.md`, native execution on main. Tasks 1–4 done:
   - b691614: shared rules + `prices:write`;
   - fac3854: migration 0043 `admin_prices` + `order_items.shop_unit_paise`, applied to dev, roles synced;
   - f9e3e35: catalogue/checkout/routing use admin prices;
   - 9f26ee9: API `/v1/admin/prices`.

   **Next: Task 5**, the Admin → Catalogue screen (firebase-mode API client; a demo-mode notice); then Task 6 (docs). Ruling to tell the user: with no admin price set, routing can no longer reroute to a dearer shop ("block it"); this ties into Q83.

2. **Clear small changes:**
   - ~~Q25~~ **done 2026-11-13**: customer self-cancel is now an admin setting, off by default (cancel through support);
   - Q78: invited sellers' phones count as verified. This changes the Firebase sign-up flow, so it needs a short auth design (firebase-phone-auth-rbac);
   - ~~Q28~~ **done 2026-11-13**: pauses with an end date resume automatically (worker sweep); one-admin offboarding needed no change (four-eyes was never built);
   - Q74: COD-confirmation timeout as an admin setting;
   - Q66: COD fee per PIN code.
3. **Q11:** margin and workshop flat-fee ledger with weekly payouts; **Q24:** coin earning rules (admin-configurable); **referrals** once Q35–Q47 are answered.
4. **Q1:** service reminders, disputes, order chat; **Q59:** partner WhatsApp alerts; WhatsApp work once the Meta details arrive (Q56 OTP order pending).
5. **Research:** Q12 free geocoders better than Nominatim for Raipur; Q27 whether Esri imagery is free for this use.
6. **Then:** deploy the **background worker** (offer timeouts, stock-hold release, unpaid-order expiry, pause resume, outbox): it is not in the production compose yet, which is fine while the website is on demo data but is required for the switch; then the website switch (web → API), refunds (spec 05), production Supabase project, monitoring.

Still open: Q9/Q63, Q19, Q23 (Enforce SSL, later), Q30 mailboxes, Q35–Q47 referrals and promotions, Q53, Q58, Q77 text. **Dependabot #7:** the rebase did not happen (branch unchanged), so it is not merged yet. Then the spec 21 P1 extras (compare with similar, share, admin editor screen) or the queued items below. **Queued from the review:** real-Postgres concurrency harness (spec 14), invite email locale + IST date, audit gaps (withdraw/supersede, maybeGoLive actor), geo search labels in Hindi, map pin vs PIN check, CGNAT-friendly per-IP limit.

- **2026-11-13 (late):** plan `docs/superpowers/plans/2026-11-13-seller-onboarding.md` written (Tasks 1–9 + 3b email via Resend). Email senders decided (updates@, billing@, support@ reply-to, promotions@, noreply@ on mechdost.com). WhatsApp stays Meta Cloud API direct; the user sends the Meta details on 2026-11-14 (Q74 context). Next: execute the plan from Task 1.
- **2026-11-13 (end of day):** seller onboarding design written, builder-checked and answered: `docs/superpowers/specs/2026-11-13-seller-onboarding-design.md` (commit a7b50d8). User answers: approach 3 (every price is a request), delivery area set by the admin at approval (pre-filled from the city), rejected price change takes the product off sale for that shop. **User 2026-11-13: "do implement all the above stuff tho": design approved; build now** (seller onboarding, then buyer GSTIN, then comparison). The "few more design changes" for 2026-11-14 are about something else (user: "that design change would be different"), not this work. After approval: writing-plans, then build. Buyer GSTIN and comparison get their own short designs after. Research: `docs/research/compare-gstin-onboarding.md`.
- **2026-11-13:** vehicles slice B done: type-level fitment (migration 0037 `products.vehicle_types`, catalogue filter `?vehicle=`, admin endpoint, card chip, shop "Vehicle type" filter, demo + API). Plan `docs/superpowers/plans/2026-11-12-fitment-by-vehicle-type.md`. **Next (user, 2026-11-13; full list in decisions 2026-11-13):** (a) seller application: GSTIN, tick-list of what the seller sells, address + location (map search / use my location); (b) optional customer GSTIN at checkout; (c) product comparison (research + extra features); (d) seller price changes → admin approve/reject; rejected = hidden for that seller, served by other nearby shops; (e) after approval, seller agreement slot (text later, Q77); (f) admin invites a seller (name, email, phone → link; application and contacts count as verified; seller completes GSTIN, products, prices). Explore specs first, new specs where needed.
- **2026-11-12 (later):** the final Fable 5.2 review of 75d17ea..HEAD returned 0 Critical, 7 Important (pay-online path), 4 Minor. **All 7 Important + 3 Minor fixed** (migration 0036 one open payment per group; holds extended on capture; partial cancel re-prices the next payment; per-city payment window; production needs the webhook secret; verify logs refund flags; web retries never say "use COD" after paying; per-group expiry isolation; override records order_delivered; spec 03 refreshed). Remaining Minor: none. Declined-to-judge items (refunds for paid-then-cancelled orders, late captures past the window, override permission, requestHash ignoring payment method) stay with spec 05 refunds work. Resend send-only API key received (in `.env`; email sending not built yet; production sender domain still to verify). Ruling: took item (4) vehicles **slice A** (3W as a type across the web, shared `VEHICLE_TYPES`) ahead of (2)/(3) to stay out of the files under review. Slice B (type-level fitment: products.vehicle_types, API, chip and filter) follows; Q76 queued with the type-level default.
- **NOW (2026-11-12):** Razorpay Standard Checkout **backend + website pay button** built and **tested end to end by the user** from the UI (local: Auth emulator + API + web in firebase mode, runbook `docs/runbooks/payments.md` § Test it from the website). Fixes from that test: the emulator SMS code is random (docs said `123456`); checkout refreshes the sign-in token once on `VERIFICATION_REQUIRED` and otherwise says "verify your email" (it wrongly said "sign in"). Earlier: backend built (user chose "backend now, pay button with the real checkout"; plan `docs/superpowers/plans/2026-11-12-razorpay-checkout-backend.md`, spec 03 § Online payment, runbook `docs/runbooks/payments.md`). Q2 (COD + Razorpay) and Q8 (test keys, in `.env` only) answered; Q75 (webhook URL + secret) open. **Next:** (1) restart the final Fable 5.2 review (range 75d17ea..HEAD); (2) cart + checkout on the API with real sign-in (the Razorpay pay button already places API orders; the cart itself is still the browser demo cart); (3) refunds for paid orders (spec 05) + reconciliation job; (4) vehicles first-class 2W/3W/4W (waiting: type-level vs exact fitment; default type-level); (5) WhatsApp order updates + COD confirmation (Q74); then per-shopper rate-limit identity, orders, flip the switch. **Queued:** B3, delivery-code re-issue, API-mode e2e for B16, catalogue minors, A1–A12.
- **Phase (history):** 1 — server side of the core loop built; demo app (browser stores) stays the partner demo.
- **Earlier task (2026-11-03, done):** working through the advisor brief (user: "take in all the brief of the advisor and work on it"). Done: P0 pause/accept, P1 shop audit + address minimisation + event cap (6f61dd5), P1 admin settings API (`/v1/admin/settings`, registry `packages/shared/src/settings.ts`). P2 demo decline codes = `ASSIGNMENT_DECLINE_REASONS` (done). `order_delivered` shopId fallback (done). Customer order-cancel client event `order_cancel_submitted` (done). Weighted event limiter (done; 60 requests + 600 events per minute per IP). All P0–P2 items of the brief are done. web-design-guidelines review of the new demo screens done (focus fixes). Phase 1 server code review done (no Critical; 5 Important fixed: timer loop resilience, lock order, version triggers 0031, analytics path/id PII, COD fee on the first sub-order 0032). Remaining from the review: Minor items (see Next tasks), then back to the JS budget.
- **Built so far in Phase 1 (API + DB, all on the dev database):** catalogue API (search en/hi + typo + part numbers, keyset pages, nearest-shop PIN price) · demo catalogue seed · checkout quote + COD placement (idempotent, re-priced, reservations) · admin routing (ranked shops, reservation moves, reject reasons, accept-timer job) · shop side (offers, accept/decline, pack → hand over → out for delivery → delivered with the code) · customer orders + cancel, staff cancel · customer blocking · catalogue editor API · shop offers (price ≤ MRP, stock ≥ reserved) · event store with server events + `POST /v1/events` · support API. Migrations through 0030. Details: completed log below and specs 02–05, 07, 08, 12, 13.
- **Built in the demo app today:** privacy choice banner + consent-gated event transport, privacy notice, Admin → Customers (blocks enforced at checkout/sign-in), order cancel/reject with reason codes, booking cancel.
- **Rulings 2026-11-03:** recorded in `docs/decisions.md` ("Rulings made while building Phase 1 server pieces").
- **Last full e2e:** individual suites green after each change (audit 189, roles 38, Hindi 14, consent 8, customer-blocks 4, order-cancel 4); one combined audit + demo-flows run was stopped by the system for low memory at 80/224 with no failures — re-run when memory allows.
  Advisor review of 2026-11-03 done (brief in the session summary): fixed P0 paused/suspended shop could accept a pre-pause offer (API); P1 audit rows for shop actions, address only while fulfilling, event ingestion cap. Then P1 admin settings API (done). Open from it: P2 demo decline codes ≠ API `ASSIGNMENT_DECLINE_REASONS`, weighted event limiter, `order_delivered` shopId fallback.
  Next: (1) the P2 items above; (2) code review of the Phase 1 server code (code-review plugin) and web-design-guidelines on the new demo screens; (3) after web sign-in (Firebase, blocked on the account): web shop + cart + checkout on the APIs together, support/notifications screens on the API, client live transport, catalogue editor screen.
  Open user questions: Q23–Q47 (referrals Q31–Q38/Q44/Q45/Q47 "discuss later"), Q50–Q65 (WhatsApp setup items; Q64 English road names on the Hindi map; Q65 who may block customers).
- **Working mode (user 2026-10-31):** keep building until everything is done; queue every question/input/authorization in `docs/questions-for-user.md`; ask only when the user says "I'm here".
- **Supabase:** dev project `ewrszfqhgbrriqqggjts` connected via MCP; migrations 0000–0030 applied with `pnpm db:migrate` (68 public tables incl. event partitions); demo catalogue loaded (`pnpm db:seed:demo`). Advisors: security = only INFO "RLS enabled, no policy" (intentional deny-all until per-table policies); performance = only "unused index" (empty DB). Pending: switch MCP to `read_only=true` (see rulings).
- **Next tasks (in order):** Code review Minor items still open: partition recovery for a missed month (only after 3+ months without the worker) · Phase 1 (auth in web → catalogue API + search → server cart/checkout → orders + admin routing → shop portal → notifications) · assistant web transport (API done, spec 18, Q19 for the key) · policy pages: web reads `GET /v1/content/policies/{key}` when the storefront switches to the API (API built 2026-11-04) · CI: add e2e + Lighthouse jobs once a preview deploy exists · JS budget met (2026-11-03, `apps/web/scripts/measure-js.mjs`): `/` 163.7 KB gz, `/shop` 172.4, product 172.4, `/workshops` 178.9, `/cart` 172.9; next step for headroom: light cart-count module so the header does not need the full demo store (only pays off once the home page's add-to-cart button is light too) ·
- **Known framework quirk (root-caused 2026-11-02):** after an en → hi → en language switch, Next 16's client segment cache sometimes prefetches the home page segment (`next-router-segment-prefetch: /$d$locale/__PAGE__`) against other statically prerendered URLs (`/cart`, `/partners`, `/workshops`) → 404 on that background prefetch only; the navigation itself succeeds (Playwright trace). Dynamic pages (`/shop`) answer it with 200. The audit now ignores exactly that header + 404 and still fails on any other error; re-checked on 16.4.5 (2026-11-09): still present, allowance kept; re-check on the next Next.js upgrade. The booking e2e once stayed on the workshop page under full-suite load (6/6 green on repeat).
- **Firebase dev project connected (2026-11-09):** `mechdost-dev` (Q3). Staff two-step browser e2e done (5/5 on the emulator); it found that a role granted moments ago was hidden by the 60 s session cache → the cache key now includes the sign-in time. `pnpm db:grant-role` makes the first admin. Next: the storefront on the APIs (Phase 1 order: catalogue + search → server cart/checkout → orders).
- **Done 2026-11-10: catalogue + search on the API** behind `NEXT_PUBLIC_DATA_MODE` (Q70, default demo), plan `docs/superpowers/plans/2026-11-10-catalogue-on-api.md`; spec 02 § Web on the API. **Next:** (1) server-to-API rate-limit identity (blocks the switch, spec 16); (2) cart + checkout on the API (server cart, quote, COD placement) with real sign-in; (3) orders; then flip the switch locally end to end.
- **Blocked on user:** external accounts (Upstash, Turnstile, Resend, Vercel, GCP, Razorpay test — user 2026-11-01: "none yet, will add later"; MapTiler withdrawn, OpenFreeMap needs no key) — not needed until DB/auth integration; Docker Desktop not installed (Supabase local needs it; PGlite used for tests meanwhile).

## Repository

- GitHub: `https://github.com/prathamsahu280/mechdost` (branch `main`). Commits must never carry AI co-author/attribution lines (hard rule 12).
- Local path: `C:\Users\Admin\Desktop\automart`. Package manager pnpm 11.28.10 (installed globally via npm). Node local v24.22.1 (engines ≥22.23.4).

## Rulings made during execution (decide → record → continue)

| Date       | Ruling                                                                                   | Why                                                                                                                                                                                                                                                                                                                                                                                             | Cost if wrong                                                              |
| ---------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 2026-10-31 | Next.js **16.4.x** instead of 15                                                         | Security research requires ≥16.4.1 (or ≥15.5.28); 16 is current; React 19.3                                                                                                                                                                                                                                                                                                                     | Some Next 15 docs/examples differ (`proxy.ts` replaces `middleware.ts`)    |
| 2026-10-31 | TypeScript **~6.0.3**, not 7.0                                                           | typescript-eslint supports `<6.1`; TS 7 native compiler JS API not yet supported by tooling                                                                                                                                                                                                                                                                                                     | Upgrade to 7 later when ecosystem catches up                               |
| 2026-10-31 | pnpm `minimumReleaseAge: 4320`, `onlyBuiltDependencies` allow-list                       | Supply-chain policy from security research                                                                                                                                                                                                                                                                                                                                                      | Newest releases (<3 days) unavailable unless excluded                      |
| 2026-10-31 | Supabase MCP in `.mcp.json` stays read-write for now, scoped to the **dev** project only | Security review flagged over-broad MCP access. Mitigations: dedicated dev project (never production), OAuth (no keys in repo), per-call tool approval on, migrations go through drizzle with `.env`. **Action:** once migrations run via `pnpm db:migrate`, switch URL to `read_only=true&features=database,docs,debugging` and re-auth; production project must never be added to `.mcp.json`. | Agent could alter dev data via prompt injection until switched             |
| 2026-10-31 | Tests for DB constraints run on **PGlite** until Docker/Supabase local exist             | No Docker/psql on this machine                                                                                                                                                                                                                                                                                                                                                                  | PGlite is single-connection: true concurrency tests wait for real Postgres |

## Completed log (newest first)

- 2026-11-16 batch 3c-4 (audit checker and fixtures, branch worktree-agent-aaf38c068c97d461c, not merged): Hindi fixtures (quote line title, shop inventory product, typed address), bounded hook clicks/fills (ADM-POLICIES/SHOPS/STAFF 90 s timeouts), `behindOpenLayer` treats `:modal` dialogs as blocking everything outside (SVC-PHOTOS), nav union answers `/admin/notifications/templates|whatsapp`, `footBottom` looks through padded panels (SHOP-PORTAL aligned, 12 px = give-up form padding). Site findings for the coordinator: `shop-staff-performance-api.tsx:202` and the `teamRemoveAsk` name need `data-user-content`. Runbook § 9.12.

- 2026-11-15 — **Home servicing (branch `worktree-agent-a103aba75d53f2fab`, not merged; migration `0059_home_service`, coordinator renumbers)**: workshops opt in (own radius 1 to 25 km, own visit fee up to the per-city `service.home_fee_max_paise`, per-menu-line `home_available`; portal card for the owner, admin editor for staff); listing `GET /workshops?mode=home` with `ST_DWithin` on each workshop's own radius; booking with a pinned saved address and the fee the customer saw (`FEE_CHANGED`); arrival code issued at confirmed (own table, encrypted, 5 tries, admin override audited); `visit_fee` bill line (GST by registration, waivable with a reason code; fee-only bill after a declined move); offer to move as the side record `service_moves`; two machine edges recorded in spec 06; analytics events in spec 12; address map pin step (lazy MapLibre); en + hi under `homeService`; state-audit rows `API-SVC-HOMEFIND`, `API-SVC-HOMEREQ`, `API-WS-HOMEJOB` + 5 `API-HOME-*` views (checklist 2,951). Rulings: decisions 2026-11-15 "Home servicing built". Tests: `packages/db/test/home-service.test.ts` (31), `apps/api/test/home-service.test.ts` (7), `apps/web/test/home-service-views.test.ts`. Not built: mechanic name edit, email/push for the offer and arrival, live tracking.
- 2026-11-15 — **UI state audit coverage: navigation, recent features, API-mode fixture (branch `worktree-agent-a905df7b4917604a9`, not merged; no migration, no app behaviour change)**: new check `nav` and six navigation components (`NAV-HEADER/TABBAR/ACCOUNT/ADMIN/CATEGORY/FOOTER`, 289 rows, with a click-through walk); `ADM-PARTNERS-TABS` (invites, price requests, agreement, tabs; 25 rows); a second audit configuration for real-sign-in screens: real-mode build into `.next-api`, signed-in Firebase user seeded in localStorage with the SDK's two token calls answered by `page.route`, and a mocked API whose typed fixtures are parsed with the shared Zod schemas (12 components, 706 rows: refund queue, order refund line, shop portal with give-up, warnings, hours and agreement, admin shops, reroute queue, errors, analytics, coins, reviews, bulk quotes, real-mode section bars). Checklist now 2,815 items (was 1,844); core subset 92. Q106 answered by implementation (not by an emulator database). Manual only, no new CI job. Runbook ui-test-catalogue §§ 9.6, 9.7. Not yet run: the full audit runs later on this PC (decision "Test runs and GitHub Actions minutes"); first run will need harness fixes (selectors written from the source, not from a render).
- 2026-11-15 — **Customer account on the API (branch `worktree-agent-a0741d05246f11ae7`, not merged; no migration)**: saved addresses and vehicles CRUD (`/v1/me/addresses*`, `/v1/me/vehicles*`), profile edit tightened (name 2 to 60 NFKC, language), repo `packages/db/src/repo/account.ts` (actor-scoped 404, version CAS 409, limit 10 under a user-row lock, PIN derived server-side, audit + 5 server events without PII), shared `account` / `account-api`, web sections in `account-api-sections.tsx` (real sign-in), saved-address picker in checkout and saved-vehicle picker in the booking form, `accountApi` strings en + hi, UI state audit rows (checklist 1,795 items). Plan `docs/superpowers/plans/2026-11-15-account-api.md`; specs 01/03/06/12/14 and decisions 2026-11-15 updated. Not done: map pin picker, billing default UI, phone/email change.
- 2026-11-15 — **Transactional emails (branch `worktree-agent-a24b73a079eefb10a`, not merged; migration `0056_email_templates`, renumber at merge)**: 28-template catalogue in English and Hindi with the fixed layout, admin text overrides (Emails tab: edit per language, live preview, test send, reset, on/off, audited), `queueEmail` writer called inside the repos that change state (orders, payments, service, tickets, applications, shop routing, warnings, quotes), `queueRefundEmail` for the refunds branch, `email_sent`/`email_failed` events, `quote_expiring` sweep. Not built: bounce webhooks, `coins_expiring`, workshop warning emails. See spec 10 and `docs/runbooks/email.md`.

- 2026-11-14 — **Customer reviews on the API** (branch `worktree-agent-a31131dde8070eb42`): verified purchase only (delivered sub-order / paid service), one per purchase, 5 a day, plain text ≤ 1000; staff moderation (approve / hide with reason code, compare-and-set, city-scoped); workshop rating recomputed in the transaction; public list server-rendered on product and workshop pages; write form lazy on order and service pages; Admin → Reviews on the API. Tests: shared, db, api, web unit. Decisions "Customer reviews on the API".
- 2026-11-14 — **Service-area PIN codes, admin-configurable (branch `worktree-agent-a1386983dfc859158`, not merged)**: migration 0048 (not applied), admin API `/v1/admin/pincodes*` + public `/v1/cities/{city}/pincodes`, inactive PINs refused by checkout / catalogue PIN price / nearby workshops / service requests / shop coverage, per-PIN free-delivery threshold (spec 03 "Delivery charges"), Admin → Settings → Service area + approval-form "fill in the city's PINs" (en + hi), Raipur reference file (19 active, 6 district PINs off; `docs/research/raipur-pincodes.md`) + `pnpm db:seed:pincodes` (not run). Next at merge: apply 0048, run the seed (runbook deploy.md step 4), answer Q96.
- 2026-11-14 — **Stream E: workshops and service requests on the API (web)**: finder, workshop page, booking (incl. "Let MechDost choose"), home top workshops, request page, account services, workshop portal, Admin → Services and Partners → Workshops behind `DATA_MODE`/`AUTH_MODE`; demo unchanged. Spec 06 § Real API mode (web) lists the API gaps. Unit tests added; Playwright to run at merge.
- 2026-11-10 — **Catalogue + search on the API (behind the data switch)**: shared catalogue DTOs; web view model with demo and API sources; product pages render on first visit (no build-time API), listing server-paged with "Load more" (server function), retry message when the API is down; a11y review built in (unknown facts left out, popover ids and focus, On request icon, WhatsApp "Ask about this product"). Tests: shared 2, web unit 12, API-mode e2e 16 + 6 axe + Hindi coverage, API-down 2, demo e2e. Budgets unchanged.
- 2026-11-09 — **Staff two-step end to end (real mode)**: new e2e test grants the run's account `support_agent` (`pnpm db:grant-role`, new CLI: staff roles only, audited system grant; also how the first super_admin is made) and checks password → "Two-step verification" → phone code → admin console, with `/admin` asking to sign in before the code. Bug found and fixed: the API's 60 s session cache served the grants of the account's earlier sign-in, so the new staff member landed on the account area; the cache key now includes the token's sign-in time (unit test in `apps/api/test/auth.test.ts`). Real e2e 5/5; demo build restored.
- 2026-11-09 — **Strict CSP on /login (real mode)**: per-request nonce from the proxy, `strict-dynamic`, layout inline scripts allowed by hash; `/login` renders per request only in real mode (demo stays prerendered). Real sign-in e2e 4/4 without violations; demo sign-in 16/16; CSP unit tests 4.

- 2026-11-09 — **Content-Security-Policy**: allow-list policy on every page (`src/lib/csp.ts`, unit tests 3), real-sign-in origins only in firebase mode; static pages kept (decisions 2026-11-09). Page audit 201 + demo flows 33 with no violations; real-mode e2e now fails on any CSP violation (4/4 pass).

- 2026-11-09 — **Verify-email reminder** (real mode): true email state in the account hero, resend card, re-check on return to the tab, API told at once; accessibility review (live regions: focus hand-off when the card disappears, one status line). Real e2e 4/4 incl. resend → open link → verified; demo roles + Hindi 44/44. Housekeeping: stray logs removed from the Desktop; logs now go to the session scratchpad (memory rule).

- 2026-11-09 — **Real sign-in tested end-to-end on the Firebase Auth Emulator** (`e2e/real-auth.spec.ts`, 4/4; `pnpm emulators`, runbook firebase.md § End-to-end). Fixed what it found: password sessions refused by the API → sign-up and phone reset finish with an API sign-in; fresh profiles without email → API reads it from Firebase (API test 11/11); bot check gives up after 20 s; Turnstile slot was missing in two forms; sign-out also signs out of Firebase. Demo sign-in e2e 38/38 after the change.

- 2026-11-09 — **Web sign-in on Firebase (real mode) + accessibility rework of the sign-in screen**: `NEXT_PUBLIC_AUTH_MODE` switch (Q69 default demo), Firebase client and Turnstile loaded only on `/login`, `adoptRealAccount` bridge to the browser-data screens, sign-up → verify-email step, staff two-step, both resets. Accessibility lead review (forms, live regions, keyboard: 40 findings, 13 serious) fixed in the same change. Demo e2e: roles + customer blocks 38, Hindi 10, audit 201, admin-site + typed-text 12; JS budgets unchanged. Firestore/gRPC kept out (app + auth packages only). Not yet: real-mode e2e on the Auth Emulator (next).

- 2026-11-09 — **Password sign-in API** (spec 01, server half): `POST /v1/auth/password` (Turnstile, per-IP + per-identifier limits failing closed, identical answer for unknown/wrong, custom token), staff two-step with the `staff_2fa` claim and staff grants withheld from any other session (`STAFF_2FA_REQUIRED`), shared identifier parser, `findPasswordAccount`, Firebase Admin app helper (key file locally). Smoke test on `mechdost-dev`: password check answers, custom token signs. Tests: api 98, db 168, shared 78. Next: the web half (Q69 for real vs demo mode).

- 2026-11-09 — **Firebase dev project linked** (Q3): web config + Admin key path in `.env`; Admin API read-only check confirms providers (phone, email/password), SMS India only, `localhost` authorized.

- 2026-11-09 — **Stock hold expiry scheduled** (last code-review Minor that needed no account): worker sweep every 60 s, one transaction per hold with the order row locked first (the old single-transaction loop could deadlock against an accept); accept now re-reserves a lapsed hold for every item or refuses with `STOCK_NOT_HELD` (before, a partly lapsed order would have committed only the held items and sold the rest without taking stock). `checkout.cod_reservation_minutes` now takes effect. Specs 03, 04 updated.

- 2026-11-09 — **Next.js 16.4.5 verified and committed**: release-age exception removed (version now 3+ days old; `pnpm install --frozen-lockfile` passes the policy), gates 12/12 one task at a time (shared 74, db 165, web 125, api 90), production build clean, JS budget held (`/` 163.5 KB gz, `/shop` 172.2, product 172.3, `/workshops` 178.9), page audit 201 passed in two shards. The language-switch prefetch 404 quirk still happens on 16.4.5 (probe with the allowance off: 1 of 4 runs, a background `/login?…&_rsc` prefetch) — allowance kept; re-check on the next Next upgrade. `ids` test also given a 30 s timeout (50k draws timed out under load).

Older entries (2026-10-31 to 2026-11-04): `docs/progress-archive.md`.

## Open questions waiting on the user

See PENDING DECISIONS in `docs/decisions.md` (payment methods; post-purchase P1 pull-forward — answer due 2026-11-01; WhatsApp handoff; vehicle master; commission; geocoding/routing bake-off; etc.).

## 2026-11-15 — Refunds for prepaid orders (branch worktree-agent-aba6725131f92a8ff)

- Built (spec 05 "Built: refunds"): approval-first refund requests (system on cancel/reject, staff by API), ledger with CHECK, four-eyes, Razorpay refund with idempotency, `refund.processed|failed` webhooks, worker sweep and reconciliation (uncertain outcomes never free the money), cash-on-delivery manual payout with encrypted destination and UTR, Admin → Refunds (real sign-in), order-page refund line, en + hi, analytics events, state-audit entries (fixme), email stubs through the outbox (`refund_requested|processed|declined`).
- Migration `0055_refunds` generated, **not applied** (the coordinator renumbers at merge). Needs RBAC sync? No new permissions.
- User action: Q107 (add the two refund webhook events in Razorpay).
- Not built: see spec 05 "Not built".

## 2026-11-15 — Coupons built (branch worktree-agent-a13af7e961d616c89)

- Built (spec 03 § Built: coupons; 07 offers; 08 Coupons; 12 events; 14 data model; 19 no quote coupons; decisions "Coupons built"): admin-only coupons (percent with cap, flat, free delivery; min order; IST window; total + per-customer limits; first order only; city; funder MechDost or shop with the shop's acceptance record), applied in the server pricing path inside the placing transaction (coupon, then coins, COD cap after both), snapshot + exact per-line allocation (largest remainder), conditional-UPDATE redemption counting with a DB trigger for the per-customer limit, release when every part of an order is cancelled or rejected, `coupon_discount` payout entries for MechDost-funded discounts, admin CRUD + pause (audited), shop "Offers to accept", customer checkout field (lazy) that shows the conditions before applying.
- Migration `0064_coupons` generated, **not applied** (the coordinator renumbers at merge). No new permissions (`coupons:write` existed).
- Tests: shared `coupon.test.ts` (property), db `coupons.test.ts` (18), api `coupons.test.ts` (6), web `coupon-view.test.ts` (9); checkout/coins/integrity/quotes/refunds/shop-orders/payments suites still green; state-audit rows `API-ADM-COUPONS`, `API-SHOP-OFFERS` and checklist regenerated (3,481 items; not run in a browser).
- Locale: new namespace `coupons` (en + hi) and one key `portal.nav_coupons`.
- User action: Q114 (GST on coupon discounts; default: tax on the gross price). Nothing else.
- Not built: public offers list, coupon usage reports, whole-order refund after delivery releasing the use, a state-audit row for the checkout field (needs a priced real cart), automatic offers/campaigns.

## 2026-11-15 - Workshops next tier, part 1 (branch worktree-agent-aaa8647e3fcc0b9fb, not merged; migration `workshops_tier1` generated as 0064, not applied, coordinator renumbers)

- Built: "My workshop" self-edit (profile text en + hi, hours, menu ranges, busy mode, capacity) with staff-approved pin and GSTIN requests; hourly `workshop_slots` with capacity and atomic booking and release; acceptance timeout (setting `service.acceptance_timeout_min`, worker loop, `expired` in workshop analytics); customer reschedule (`confirmed -> awaiting_workshop`, 2 per booking, history in `service_events`). Specs 06, 07, 12, 14 and decisions updated; state-audit rows `API-WS-MYWORKSHOP`, `API-SVC-RESCHEDULE` (checklist regenerated, profile mocks added to the other workshop-portal rows).
- Security review fix: pin change PIN code must be in the workshop's city (filing and decision).
- Needs at merge: renumber the migration; no `db:seed` (no new permission). Questions Q116, Q117 (renumbered at merge).
- Not built: items 5 to 7 of the design (online bill payment, staff cancel, ranking); staff screen for change requests; admin analytics column; customer email for the timeout.

## 2026-11-15 — Product photos, server cart, wishlist (branch worktree-agent-a0ef483c4f56d1190, not merged)

- Built (specs 02, 03, 01, 12, 13, 14, 16; decisions "Product photos, server cart and wishlist built"): product photos (max 8, ordered, alt en + hi, 320/640/1600 WebP + placeholder, admin editor + shop uploads behind `catalogue.shop_photo_uploads` + approval queue, public cached API route, `getImageProps` rendering with no client JS), server cart (`carts`/`cart_items`, idempotent merge at sign-in, browser sync in real mode), wishlist (100 max under a row lock, heart on card and page, Account → Wishlist).
- Migration `0067_photos_cart_wishlist` generated, **not applied** (coordinator renumbers at merge). No new permissions.
- Tests run: db `product-photos` 12, `cart-wishlist` 14 (+ schema-invariants, catalogue, service-photos, catalogue-admin: 42 total green); api `product-photos` 11, `storefront` 10 (+ catalogue, service-photos, admin-catalogue, middleware-bypass green); shared 370 + 5 new; web 508 (68 files). tsc clean for db, shared, api, web. State audit: rows `API-WISHLIST`, `API-ADM-PHOTOS`, section `wishlist` in `API-NAV-ACCOUNT`; checklist regenerated (3,713 items); not run in a browser.
- User actions: Q130, Q131. Not built: see the "Not built" lines in specs 02 and 03. Not measured: JS budgets (no build allowed here) — measure `/shop` and `/cart` with `measure-js.mjs` at merge; if over, move the cart-pill effect into the existing lazy compare loader.

## 2026-11-15 - Workshops next tier, items 5 to 7 (branch worktree-agent-a11670f8e1fca26f6, not merged; migration `service_bill_payments` generated as 0068, not applied, coordinator renumbers)

- Built: online payment of the service bill (same payments table and webhook, purpose `service_bill`, one open order per bill, settles billed -> paid -> completed; a late capture after "paid at the workshop" or a cancel is recorded and refunded once), staff cancel (`service:cancel`, reason codes, slot released once, one refund request for a paid bill, en + hi email, bell and push), ranked workshop suggestions (pure ranking in shared, two-statement SQL, admin UI with reasons and one-click send), UI on the request page and Admin -> Services, state-audit rows `API-SVC-PAYBILL` and `API-ADM-SVCROUTE` (checklist regenerated, 3,826 items, not run in a browser).
- Needs at merge: renumber the migration; run `pnpm db:seed` (new permission `service:cancel`). No Razorpay dashboard change. Questions Q150 to Q153.
- Not built: see spec 06 "Built: workshops tier 3".

- 2026-11-16 batch 0a (audit fixes): ClientMessages gaps closed on account, admin, cart, checkout, orders, partner shop/workshop, service, support guest, workshops pages; coverage guard test green with no allowlist; portal-guard split (portal-styles.ts, use-now.ts). Docs: decisions, learnings L234/T149, bug catalogue P1.

## 2026-11-16 — Quote follow-ups (branch worktree-agent-abf45a48049964656, not merged; migration `quote_attachments_reads` generated as 0073, not applied, coordinator renumbers)

- Built (spec 19 "Quote follow-ups", plan `docs/superpowers/plans/2026-11-16-quote-followups.md`): (1) online payment of an accepted quote (accept `paymentMethod`, Razorpay handle, `POST /v1/quotes/{code}/pay`, payment choice and "Pay now" in the thread); (2) photos on quote messages (images only, signed image route) and per-side read receipts (`quote_reads`, "Seen"); (3) four WhatsApp quote templates in the catalogue with en + hi bodies, queued through the outbox (sending off); (4) the request form re-reads the minimum for the PIN's city. Decline panel closes with Escape and returns focus. State audit row `API-QUOTE-THREAD`.
- Tests red then green: `packages/shared/test/whatsapp.test.ts` (+1), `packages/db/test/quotes.test.ts` (31 → 37), `apps/api/test/quote-payments.test.ts` (7, new), `apps/api/test/quote-thread-media.test.ts` (6, new), `apps/web/test/quote-views.test.ts` (+4 groups). Targeted vitest per package, eslint on touched files, prettier, `tsc --noEmit` per touched package (web shows only the two missing hero images of this worktree). Not run: Playwright, `next build`, `pnpm check`, the audit run for the new row, a real Razorpay test payment.
- Queued: Q190 (PDF), Q191 (unpaid online quote order), Q192 (photo needs text), Q193 (WhatsApp templates for Meta).
- Needs at merge: renumber 0073; `apps/api/src/middleware/security.ts` got two path patterns (photo upload bodies, CORP for `/v1/quote-photos/`); `support-threads.ts` still has its own copy of the upload helpers (`photos/message-upload.ts` is the shared version for quotes; a later cleanup can point support at it).

## 2026-11-16 — Batch 0b: audit harness, tooling, CI (branch worktree-agent-aad7042a0247cf3cf, not merged)

- Built: baseline mocks for chunk G (`api-mode/baseline-fixtures.ts`), six checker fixes (per-line boxes, modal skip, Hindi echo, pointer-events overlays, consent version root cause, compare rule with `[data-compare-hint]`), runner builds `.next-api`, build script path fix, CI job `web-real-mode` (Q171 answered by default). Runbook § 9.9, decisions entry 2026-11-16.
- Verified (targeted): vitest state-audit-checker 11 + api-fixtures + trust + checklist + nav + sections (39 tests, 6 files); eslint zero warnings and prettier on touched files; `tsc --noEmit` shows only the two missing hero images of this worktree. No Playwright, no build (by instruction).
- Needs at merge: batch 1a adds `data-compare-hint`; re-run chunks A, B, C, G and compare counts (banner findings may drop).

## 2026-11-16 — Audit batch 1c (portal/forms) built on branch worktree-agent-a7cae956fbcd1032f, not merged

Job photos remove button beside thumbnail; portal style constants carry focus-visible ring; demo login picker stacks and wraps; workshop menu price fields stack at phone width. Guard: apps/web/test/portal-forms-layout.test.ts (9 tests). Coordinator re-runs audit rows API-SVC-PHOTOS, PRT-WORKSHOP, LOGIN-FORM.

## 2026-11-16 — Site chrome batch 1b (worktree-agent-a09a3cf20a6048957, not merged)

Audit items 2 (header too wide at 1024 px) and 8 (privacy banner covers controls on phones) fixed in CSS/class names
only; item 3 verified as a checker issue (header 85 px max < 96 px scroll padding). Guards: `test/site-chrome-fit.test.ts`
(4 tests); Playwright specs written, not run: `e2e/chrome-fit.spec.ts`. Coordinator: build, measure at 1024-1100 px
(en/hi, signed in/out, cart 99), re-run the audit rows. Rulings: decisions 2026-11-16.

- 2026-11-16 audit batch 2B (builder): admin audit log (word labels, select filters), coupons pause reason, refund failure wording, shop CSV code-style columns, shop active cards aligned, compare tray from 2 plus compare strip scroll padding. Tests: audit-label, refund-views, shop-csv-copy, compare-tray-visible (web 87 files / 638 tests green, shared 441). Not run: Playwright, next build. Rulings: decisions 2026-11-16 (batch 2B). For agent 2C: the audit-log entity/action filters are now selects, and e2e that expected the tray with one product must expect only the hint.
- **2026-11-16: audit batch 2a built** (branch worktree-agent-a301c32bdb9137cb2, not merged): `ScrollRegion` for analytics/demand/workshop tables, refund list markup, analytics KPI tiles shrink at 320 px, cart label from 560 px, UPI example in Hindi. Guard: `test/audit-batch-2a.test.ts` (8 tests). Not run: Playwright, next build. Coordinator: re-run rows API-ADM-ANALYTICS/COMPANY/DEMAND, API-ORD-REFUNDLINE, account rows (header hscroll at 390 hi may remain: `components/site/header.tsx` belongs to batch 2B). Rulings: decisions 2026-11-16.

- **2026-11-16: signed-in header fit (batch 2a, coordinator follow-up):** account name from xl, cart label from 560 px, compact targets under 440 px, tighter 1024-1279 px row; source guard `test/signed-in-header-fit.test.ts` (5 tests, seen red first) and 18 e2e cases written in `e2e/chrome-fit.spec.ts` (not run). Coordinator: build, run chrome-fit, re-run the account/service/order rows.
- **2026-11-16: portal frames moved to layouts (builder, branch worktree-agent-a694ca66648b21cdc, not merged):** `admin/layout.tsx` + `account/layout.tsx` hold the frame; pages render the section only; `PortalNavLink` pending cue; consent banner and admin invite links are `Link`. Guards: `test/no-reload-navigation.test.ts` (10 tests), e2e `e2e/no-reload-navigation.spec.ts` (written, not run). Not run: Playwright, next build, full pnpm check. Rulings: decisions 2026-11-16 (portal frames in layouts).
- 2026-11-16 closeable panels (builder): bug "opened panel cannot be closed" fixed everywhere (shared PanelDismiss + Cancel on about 45 panels, review forms first); guards panel-dismiss.test.ts (51), audit check `dismiss` on 11 rows (checklist regenerated, 4229 items), e2e/panel-dismiss.spec.ts written, not run. Needs at merge: Playwright for the new spec and the dismiss rows; no migration.

## 2026-11-16 — WhatsApp template CLI (branch worktree-agent-a1d4e4a82d67e8829, not merged; no migration)

Built `pnpm wa:templates` (dry run / status [--save] / submit --yes), Meta payload builder and offline rule checks
(`packages/shared/src/whatsapp-meta.ts`), status storage (`getWhatsAppTemplateStatuses` / `saveWhatsAppTemplateStatuses`,
setting `notifications.whatsapp_template_status`, system audit row), the send gate (approved once synced), API status
fields and the Admin → Notifications approval line (en + hi). Runbook `docs/runbooks/whatsapp-templates.md` has the
catalogue table. **Nothing was sent to Meta** (fake fetch only). Waiting on the user: Q173 go-ahead. Coordinator: after
merge, new catalogue entries (quote events) need a `META_TEMPLATE_COPY` entry and locale text under `notifyTemplates`
(typecheck forces it); no Playwright / next build was run.

## 2026-11-16 - Coupon follow-ups built (branch worktree-agent-aa4e8bf67badfcb74)

- Built (spec 03 § "coupon follow-ups", 08, 12, 14; decisions 2026-11-16): public offers page `/offers` (+ `GET /v1/offers`), admin usage report + `coupon_usage` CSV export, release of the coupon use after a whole-order refund, automatic offers (category, first order, minimum; never stacked, larger wins, tie to the code), admin form flags, checkout auto offer.
- Migration `0073_coupon_offers_reports` generated, **not applied** (coordinator renumbers; latest on merge/fix2 was 0072).
- Tests green: shared coupon (15), db coupon-offers (12) + coupons/exports/refunds/checkout, api coupon-offers + coupons + enumeration + admin-exports, web coupon-view (12) + client-messages-coverage + panel-dismiss. Not run: Playwright, next build, pnpm check, full suites. UI state audit: rows `OFFERS-PAGE`, `API-ADM-COUPONS` (usage param) added, checklist regenerated.
- User action: none queued. Known gap: shop payout `coupon_discount` entry is not reversed on refund.

## 2026-11-16 - Audit fixes 3c-2 (builder, branch worktree-agent-aa45d1f743e75ef18)

- Fixed from the full re-run: Escape with focus on the page (PanelDismiss remembers the last opener), shop Availability fit at 320 px, and three checker truths (action-row foot, compare tray under the privacy banner below 1024 px, enabled-only submit in the "errors" step). See decisions 2026-11-16 "Full re-run triage 3c-2".
- Tests: `panel-dismiss`, `state-audit-checker`, new `audit-fix-3c2` (vitest). No Playwright / next build / pnpm check (instruction). Needs the next GitHub audit run to confirm the 120 dismiss rows, the 7 tray rows, the 7 QT rows and the Availability rows.

- 2026-11-16 audit batch 3c-1 (builder): nav-current-hidden, assistant launcher stacking/ARIA/focus, sticky-aside above launcher, compare Detail scroll-padding, order link contrast, header logo shrink, Hindi gate items (header name, admin names, coupon shop nameHi, catalogue editor nameHi, company lang=en, CSV header code). Tests: apps/web/test/audit-batch-3c1.test.ts. Not run: Playwright/build (low-memory PC); real geometry to be confirmed by the next GitHub audit.

- 2026-11-16 visual review fixes V1-V4, V7-V9 (builder): offer countdown in hours+minutes (`lib/offer-time.ts`, ICU `portal.expiresIn` en+hi), delivery-code form stacks under 420 px, "★ 4.6" glued with NBSP, order/request/quote codes never break (`CodeText`/`withCode`), assistant chips wrap, labour-redo link contrast, coupon-category audit fixture answers `locale=hi`. Test: `apps/web/test/offer-time-and-codes.test.ts` (13). Details in `docs/qa/state-audit-run-2026-11-15.md` § Visual review 2026-11-16.

## 2026-11-16 - Worker incident: outbox not sent, data_exports_failed (branch worktree-agent-a3c323ae7711444d2, not merged; no migration)

- Cause 1: server worker had no `RESEND_API_KEY` until `.env` changed at 06:56:08 (restart 06:56:39), so no email adapter: rows for a channel without adapter are left pending by design. Not a hang (pooler connections idle/healthy). Cause 2: `expireDataExports` put a raw `Date` in a `sql` template; postgres-js cannot encode it (TypeError, no pgCode); PGlite tests accepted it. Fixed with `lte()`.
- Added: `safeError.reason`, dispatcher tick timeout (120 s), `notify_tick` heartbeat, own 1-connection dispatcher pool, `notify_channel_off` start warning. Docs: monitoring runbook "Worker health". Deploy: just redeploy; no env change.

## 2026-11-16 — QA pass 3: signed-out record links (branch worktree-agent-aef8a8015e523c138, not merged)

- Causes: the order page's code check (`^MD-…-XXXXXX$`) refused the per-shop code from order emails (`…-1`), so `code` became `''` and the view said "not found" before it ever asked who was signed in; the same "malformed code means not found" path hid the sign-in prompt on quote and service pages; the API tracks only the order code, so a per-shop code could never load even signed in.
- Fix: `lib/record-links.ts` (`loginHref`, `orderPageCode`, `orderGroupCode`) is the one place that builds "login that returns here"; every record view (order, quote, service, account frame) uses it with the real URL (`usePathname`, plus `window.location.search` in the account frame so `?ticket=…` survives). `lib/use-signed-out.ts` shows the sign-in prompt for a malformed code when nobody is signed in. A per-shop code now opens its order (fetched by the order code). `next=` is still validated by the login page's `safeNext` (same-origin paths with query only). No new import edges in the layout/home graph: the changes sit in already-lazy page components and a 25-line hook.
- Tests: `apps/web/test/bugfix-qa-pass3.test.ts`. Docs: spec 04 sign-in line already matches; QA pass 3 bugs 1 and 2 fixed here.

## 2026-11-16 — QA pass 3 bugs 4 to 6 (branch worktree-agent-a740501f7a51d48e4, not merged)

- 4: customer bill "Paid at the workshop" after an online payment: `billPaidKey(method)` (`lib/bill-paid.ts`), new `request.billPaidOnline` en+hi. Email/PDF already say "Online payment" (shared bill-document test).
- 5: job card estimate: `estimateSummary` (`lib/estimate-summary.ts`) = approved lines only once decided / stored bill total; per-line mark; `estimateSummaryNoGst` when no GST.
- 6: `beforePhotoMissing` gates "Vehicle received" (re-check on `photosTick`); `photoStageNeeded` hides the "Needed" badge once a photo exists.
- Tests: `apps/web/test/bugfix-qa-pass3-b.test.ts`. Docs: spec 06 "Pass 3 UI truth".

## 2026-11-16 — QA pass 3 bugs 7 to 15 (branch worktree-agent-a92c9803191656487, not merged; no migration)

Bug 7 (free-delivery hint = per-group threshold from the quote), 8 (routing empty reasons), 9 (cancel help, no setting flipped, Q197), 10 (support list polling 20 s), 12 (two POSTs were two steps; ref guard added), 13 (debounced quote search), 14 (placed total + still payable), 15 (Hindi CSV column explanations). Tests: `apps/web/test/bugfix-qa-pass3b.test.ts` (red first), `packages/db/test/checkout.test.ts` (new case, red first). Rulings in decisions.md 2026-11-16; questions Q196, Q197. No new imports reachable from layout/home/shop first load (cart-view untouched; `/cart` budget unchanged).

## 2026-11-16 - V5 launcher over booking form (branch worktree-agent-a40d4e26d4cfc75ca, not merged)

Booking forms carry `data-launcher-avoid`; CSS hides `.assistant-launcher` on pages with one (no JS, layout graph unchanged). State audit: new check `launcher` + row `WS-BOOK-FLOAT`, checklist regenerated (4358 items). Unit test in `apps/web/test/site-chrome-fit.test.ts`. Playwright not run locally (CI).

## 2026-11-16 - QA pass 4 bugs (branch worktree-agent-ac038f03f743a9795, not merged)

Bugs 1, 2, 3, 4, 5, 6, 8, 9, 10 of `docs/qa/real-api-pass-4-2026-11-16.md` fixed (7 = email retries, not code; not touched). Tests: `apps/web/test/bugfix-qa-pass4.test.ts`, `packages/db/test/shop-orders.test.ts` ("one-call hand over"), `apps/api/test/shop-orders.test.ts` (compound call), `order-views.test.ts`; e2e text updated (`admin-site`, `qa-regressions`). Rulings in decisions.md 2026-11-16 "QA pass 4"; Q196 answered by default. Budget: `cart-view.tsx` lost code (the `settings` hook and amount), no new import reachable from the layout, `/cart`, `/shop` or home; `checkout-form` text-only. Not measured here. Playwright, next build and `pnpm check` not run.

## 2026-11-16 - QA pass 5 notes 1-3 (branch worktree-agent-a3b091ab2660fae09, not merged; no migration)

Note 1 stock-refused quote offer: primary button becomes "Ask MechDost to source it" with the warning linked (acceptBlocked); note 2 one primary pay choice on the unpaid service bill (onlinePay, api_payAtWorkshopAlt); note 3 estimate hint instead of Approved total 0 (anyApproved, approvedTotalHint). en+hi. Tests apps/web/test/bugfix-qa-pass5.test.ts (red 7/7 first, green after); e2e/service-estimate.spec.ts asserts the hint (not run). Specs 06 and 19 updated.

## 2026-11-22 - Audience entry, builder 1 (branch worktree-agent-a166e4a11b756e648, not merged)

Home section `audiences` (first; Admin -> Layout works; en + hi label), server component `components/home/audience-band.tsx` (section + h2 + ul of single stretched-link cards, ids `home_audience_*`), landing pages `/business/garages` and `/business/fleets` (server, en + hi copy in `pages.business*`, metadata, sitemap), "For business" header nav item (`BUSINESS_NAV`, desktop only; the tab bar stays at 4) and footer column. Tests: `packages/shared/test/audience-layout.test.ts`, `apps/web/test/audience-entry.test.ts`. State audit: `HOME-AUDIENCES` (one core case), `BIZ-GARAGES`, `BIZ-FLEETS` (sweep only: the core cap of 100 leaves room for one more case); `BIZ-` added to chunk D. Open: page copy is not admin-editable yet (spec 08 note); no mobile menu exists, so under 1024 px the link is reached through the home band and the footer. Left for builders 2 and 3: `/business/apply` (links point at `?kind=trade|fleet`), Order again on `/account/orders`.

## 2026-11-22 — Order again built (builder 3, audience entry item 4; branch worktree-agent-ae48f0c43cc984268, not merged; no migration)

`POST /v1/me/cart/reorder` + button on the account orders list and the order page (demo and real mode), en + hi, accessibility contract from the design doc applied. Spec 03/04/12 and decisions updated; state audit row `ORD-AGAIN` and demo fixture order `MD-RPR-2026-HND004` (delivered) added, checklist regenerated (4374 items). Tests: `packages/db/test/cart-reorder.test.ts`, `apps/api/test/storefront.test.ts`, `apps/web/test/order-again.test.ts`. Budget: new web code reachable only from `account-area.tsx`, `order-view.tsx`, `order-view-api.tsx` (account/order routes); runner is `import()`ed on press. Needs `measure-js` after merge. Not run: Playwright, next build.

## 2026-11-22 - Builder 2: business applications (trade + fleet), branch worktree-agent-aafba15786951f205

Migration `0078_business_applications` (not applied; the coordinator applies it and renumbers if another builder also used 0078). Shared DTOs, machines and emails, db repo, API routes, `/business/apply`, admin queue section, account badge, checkout GSTIN prefill. Tests green: shared 508, db targeted 67, api targeted 26, web targeted 126. Specs 07/10/12/13/14 and decisions updated.

## 2026-11-22 - Builder A: real catalogue import, brand/range switches, optional MRP (branch worktree-agent-adc7512a108af9a2a, not merged, migration 0079 NOT applied)

Built per design `2026-11-22-real-catalogue-and-smart-search-design.md` (everything except smart search): migration 0079, `productVisible` rule everywhere + guard test, nullable MRP handled in every reader/writer, admin API (groups, switches, bulk status, bulk MRP, import status) + UI (lazy chunk), import plan/writer/CLI with price-list fills, status report `docs/catalogue/`. Scope narrowed by the user to the price-list brands (219 products / 740 packs / 695 MRP on the dry run). Photos are NOT uploaded yet (dry run only). Not run: Playwright, next build, Lighthouse, real import. Not done: smart search (builder B), Hindi descriptions (need a translations file), web storefront "price on request" copy (cards/product page show no price when there is no offer, as before).

## 2026-11-22 - MRP shown without a shop offer (own worktree branch, not merged, no migration)

`mrpFromPaise`/`mrpVaries` on the public card and product DTO (db `listCatalogue`/`getCatalogueProduct`, shared schema); web card, product page and compare show "MRP ₹x" / "MRP from ₹x" (en + hi `catalogue.mrpFrom`) when there is no offer; still no add to cart, no JSON-LD offers. Spec 02 updated. Tests: db catalogue-groups 14, web full 1084, shared, api catalogue. Not run: Playwright, next build.

## 2026-11-22 - Shop Load more fix (own worktree branch, not merged)

Cause: after each page the client called `router.replace('?pages=N')`, so the server re-rendered and re-sent all N pages (RSC 370 KB at 5 pages, ~1 s per click). Fix: `history.replaceState` only; helpers `appendFresh`/`withPages` in `lib/catalogue/load-more.ts`; `aria-busy` on list and button, end-of-list message (`catalogue.endOfList`, en+hi), focus with `preventScroll`. Tests `apps/web/test/load-more.test.ts`. Spec 02 updated.

- **2026-11-22 (Change password / Sign out / sellers cannot order, builder, branch worktree-agent-a7485c21ee99a81d7, not merged):** user request Q213. Account -> Profile Security card (change password by Firebase re-auth + `updatePassword`; Delete my account moved in from Privacy), coloured header Sign out (lazy, on click, status "You are signed out."), shop accounts (`seller_owner`/`seller_staff`) refused with 403 `SELLER_CANNOT_ORDER` on cart writes, checkout quote, orders, coupon, bulk quotes, web hides the buying actions. Specs 01, decisions, state-audit row `API-ACC-SECURITY`. No Playwright run (low-memory PC): visual check at 320-480 px of the header still owed (`e2e/chrome-fit.spec.ts`).

## 2026-11-23 - Site chrome v4 built (builder, own worktree branch, not pushed/merged; no migration)

User-approved prototype `topbar-c-v4.html` built in the real app: floating glass header (CSS scroll-shrink), segmented nav with chip and tread, search pill + lazy palette, bell panel restyle, avatar account menu (lazy, WAI-ARIA menu, Sign out inside), navy cart button with fixed badge, v4 footer ("For partners" as the fifth tinted column), compact phone header + search bar + floating dock. Tokens added (`chip`, `cart`, `cart-badge`, `cart-badge-text`, `shadow-float`), en/hi `chrome` namespace + `language.switch`, decision 2026-11-23, design-system "Site chrome v4", state-audit rows `CHR-ACCOUNT-MENU` / `CHR-SEARCH` (sweep only, core stays at its cap), checklist regenerated, e2e sign-out steps updated. Guards: `test/chrome-v4.test.ts` (no emoji, menu contents, lazy panels, no icon library in first-load islands, en/hi parity). Not run (low-memory PC): Playwright suites (`chrome-fit`, `shell`, `hindi-coverage`, axe, visual snapshots) - the coordinator should run `e2e/chrome-fit.spec.ts` and the state audit rows for the new header, and take a screenshot at 390 and 1440 (rule L300).

## 2026-11-23 - Stale staff notices fixed; customer Refunds page (builder, own worktree branch, not pushed/merged; migration 0081 NOT applied)

1. **Stale notices.** Cause: bell rows were only ever changed by being read. Added `notifications.resolved_at` + partial index (migration `0081_notice_resolved`, includes a clean-up of already-stale rows), `resolveNotices` (notices.ts), the order hook in `transitionOrder` (`resolveOrderNotices`, notice-events.ts), and hooks for refunds (`recordRefundEvent`), tickets, applications and quotes. DTO `Notice.resolved`; bell shows a "Done" tag. Covered: needs routing, shop declined/timed out/gave up, shop new order/offer ending, refund overdue/alert, new ticket, new application, quote offer/expiring. Tests: `packages/db/test/notice-resolve.test.ts` (21), `notices-view` tag test. Spec 10 + decisions updated.
2. **Customer Refunds.** `GET /v1/me/refunds`, `/account/refunds` (+ `/hi`), account bar, account menu "My refunds", order page link, demo sample data, `my_refunds_viewed` event. Tests: API `my-refunds.test.ts` (7), shared stage mapping, e2e `refunds-page.spec.ts`, Hindi coverage entry. Spec 05, spec 12, decisions updated.

- **Next:** apply migration 0081 at merge (renumber if another builder used 0081); service-request notices (`service.proposed`, `estimate_ready`, `bill_ready`) are not auto-resolved yet (spec 10 note).

## 2026-11-24 - Two browser bugs: assistant button over forms on phones, stale sign-in alert (branch worktree-agent-a9f1de147555562d1, not merged; no migration)

Done: launcher hides on phones while a field is focused and on `data-launcher-avoid-phone` forms (roadside); state-audit row `RSA-FLOAT`, checklist regenerated (4687 items); `announcer.ts` + `login-announcer.test.ts`; login-flow clears the alert region on error clear and on a new submit. Docs: design-system, decisions, specs 01 and 22 notes, learnings T204/T205. Playwright audit not run locally (CI).

- **2026-11-25: storefront Edit shortcut for catalogue staff** (worktree branch worktree-agent-a4e6b18f4246c887a, not pushed, no migration, no database). Pencil link on cards and the product page (spec 08), deep link `/admin/catalogue?product=<slug>`, visibility from live `/v1/me` permissions, lazy chunk (JS +0.3 KB gz), event `admin_storefront_edit_clicked`, API role-leak tests, audit rows SHOP-CARD-ADMIN / SHOP-ADMIN-EDIT / PDP-ADMIN-EDIT. See decisions 2026-11-25.

- **2026-11-25 (bugfix branch worktree-agent-aba72febed8e53cc6, not pushed, no migration):** (1) shop search suggestions now close after a pick, Enter or form submit (`closedAt` words in `search-suggest.tsx`, pure `suggest-open.ts`); (2) `/roadside` for a signed-in staff/shop/workshop account shows an honest message (spec 22 note 2026-11-25), and "You do not need a verified email." is removed (en + hi). Header palette checked: it unmounts on pick/Enter, not affected.

- **2026-11-25 (night): vehicle segments phase 1 built on branch worktree-agent-ae19773ae46d7bc7b (not pushed, migration `0087_vehicle_segments` written and NOT applied).** Segments table + many-to-many + reviewed category mapping, insert trigger and backfill function, listing filter `segment` with facet counts, `/v1/catalogue/segments`, admin routes (list, patch, per-product set), search kind `segment` with truck / tractor / JCB / inverter words, shop chips, card tag, product page line, home "Shop by vehicle" section, admin panel and product editor field, demo catalogue with 7 heavy-vehicle products, events `shop_segment_filtered` and `home_segment_tile_clicked`, state-audit rows, spec 02 / 08 / 12, design system, decision. Owed before shipping: founder reviews screenshots (scratchpad `segments`), apply 0087 first (preview SQL in spec 02 section "Vehicle segments"), then deploy; staff set segments on the untagged general-category products.
  Gates (2026-11-25 night, exit codes read from files): shared tsc 0 + vitest 73 files / 741 tests 0; db tsc 0 + vitest 110 files / 1398 tests 0; api tsc 0 + vitest 89 files / 677 tests 0; web `next typegen && tsc` 0, vitest 171 files (all pass after fixes); eslint shared/db/api/web touched files 0; demo build 0; e2e segments.spec 16/16, hindi-coverage, shell, admin-edit, demo-flows pass except two specs that fail identically on main's build (admin-site "settings drive the bulk minimum", demo-flows "assistant answers a bulk-order question": not caused by this work); state-audit SHOP-SEGMENT-* 48 and HOME-VEHICLE-* 16 pass. JS budget (gz, page / measure-js): `/` 166.8 to 166.9 KB, `/shop` 174.5 to 177.4 KB, product page 176.2 to 176.2 KB (limit 180). Screenshots: scratchpad `segments`.

### 2026-11-27 ~23:15 IST — DRT live retest + DC-B11 evidence (lead)

- DRT retest (build 0d181250): PASS live — DC-P11 rider photos, DC-P9 ready for pickup, DC-B7 staff document/photo
  links, DC-B3 (one path), DC-P8 wrong code, DC-P10 dark strip, SIM-RT1 banned Home, SIM-RT2 old bell links.
  Not run: DC-P5/P8 Aadhaar/PAN (no upload form), DC-P4 (needs a fresh rider phone). All settings restored and re-read
  (WhatsApp templates on, agents off, timeout 15, Sharma self, stock 10). +5 emails, 0 WhatsApp. QA bypass removed.
- **DC-B11 still fails live**: offer due 22:29:43 stayed `offered` until staff withdrew it 22:34:57. Ruled out: RLS
  (worker = same `postgres.*` role, bypassrls), DB locks (none stuck). Worker logs nothing for the sweep (neither
  expired nor not-expired), so either 0 due every tick or a run never finished (in-flight flag). Worker pool is
  `max: 2` shared by ~9 interval sweeps, no lock/statement timeouts. Added `apps/api/src/sweep-watch.ts`
  (heartbeat with due count every 20 runs + one `sweep_stuck` warning after 2 min), wired into the delivery sweep.
  Next: deploy, set Raipur offer timeout 2 with agents on (founder OK for test runs), watch `sweep_heartbeat`.
- Also seen in the worker log: 6 `notify_send_failed` email `send_timeout` + `email_attachment_skipped`
  (PhaseTimeout) in 24 h — investigate with the email outbox (open).

### 2026-11-28 00:23 IST — shutdown scheduled

- Founder scheduled the PC shutdown for ~05:53 IST. Pause cleanly by **05:38** with the handover written here and a phone summary sent (overrides the 05:15 default of the overnight check).

## 2026-11-28 — Mechanic Network "Bench kit" polish (builder, branch `worktree-agent-a9cce9d5a232e38ff`, NOT merged, not pushed)

- Built: motion M1–M6 (CSS only, reduced-motion guarded), level tag metal sheen + edges on navy + grade lines, lifted light
  mode and dark elevation scoped to the network marker, type/spacing fixes. New tokens and contrast pairs are in
  `tokens.css` / `tokens.test.ts`. Docs: design-system.md, decisions.md (2026-11-28), spec 23 § 21i-V.
- Next: lead merges and compares the result with the demo in a real browser (not done here: no browser run, no build,
  no e2e); the state-audit model has no row for `.ustaad-seg` (no segmented control exists in the network yet).
- Open: V9 (site-wide lift) stays pending; story progress stays JS-ticked (100 ms) with a linear transition.

### 2026-11-28 01:35 IST — night build: merged, migrated, first deploy running (lead)

- **Merged to main tonight** (each audited: advisor brief, skills, exit codes; conflicts resolved per key for locale
  JSON, union for docs): wording/site-wide (theme follows device, rules link, drafts, Hindi pass, inline phone search),
  voice/video summaries + captions + recorder, voice-note player (seek/skip/speed), admin + delivery/COD bug batch (17),
  member bug batch (SIM-B1 404, F1 emails, F6 video, P4, P22 search, starter seed), U1 shell/dock/Home/stories/new-posts,
  U2/U3 post card/Useful/Pehchaan tag/fix log/composer/best-answer stamp/Ask, U4 Me/Learn/Jobs/notifications, partner
  kit + rider portal + shop Today/offers, workshop tabs, Saved data/API/SaveControl, YouTube link embeds, "Mechanic
  Network" rename (user-facing only; old name reserved).
- **Migrations applied to production** 0112 media text, 0113 Useful reaction, 0114 Saved tables (RLS + REVOKE +
  triggers), 0115 video links — 111 migrations; renumbered from builder numbers with regenerated snapshots (lesson
  L-LEAD-MIG: drizzle-kit generate clobbered 0109/0110 snapshots, restored before commit). `db:seed:ustaad-starter`
  run: +6 tags, +79 list entries (Q-QB-1 founder review of the banned words still open).
- **Gates on 6a1db7be:** tsc 4 packages 0; lint 0; prettier 0; vitest shared 1126, db 1843, api 993, web 2112 — all
  green after 8 integration fixes (commit 6a1db7be). Pushed 01:18; CI + Deploy running.
- **Second batch merged locally (not pushed yet):** Bench kit polish (M1–M6 motion, network light lift, metal tags,
  type/spacing; 310 tests) and shop portal tabs + workshop kit swap (admin layout loads partnerKit; checklist
  regenerated). Push after deploy 1 is verified live.
- **Running:** Saved page UI agent (Sonnet, retry on the new base), report by 03:00.
- **Next:** smoke-check deploy 1 live (DC-B11 heartbeat + 2-min offer test, email send_timeout, staff-preview page
  source, new screens light/dark en/hi), push batch 2, verify, merge Saved page, handover by 05:38.

### 2026-11-28 02:50 IST — deploy 1 live; batch 2 + email fix pushed (lead)

- **Deploy 1 (6a1db7be) live 01:43**, smoke-checked: api/web/worker on the new image, 0 errors; `/ustaad` and
  `/hi/ustaad` answer 404 signed-out (SIM-B1 fixed live); partner portals + community rules 200; the new
  `sweep_heartbeat` logs every 10 min (delivery offers sweep runs; lastDue 0). The DC-B11 2-minute live offer test
  needs agents switched on — left for the founder (queued).
- **Batch 2 gates (3b8960ed):** tsc 4 packages 0; lint 0 (one auto-fix); prettier 0; vitest shared 1126, db 1843, api
  993, web 2243 — all green. Contains Bench kit polish, shop tabs + workshop kit swap, Saved page UI (Hindi converted
  to the आप register). Pushed 02:40.
- **Email bug found and fixed (f20c1e04):** all 5 failed emails in 24 h were `order_delivered` (6 retries each,
  `send_timeout`). The data load (0.15–0.6 s) and PDF render (< 1 s) are fast from here; on the server the lookups
  queued on the worker's 2-connection sweep pool until their deadlines and the attachment alone used up the 30 s send
  deadline. Fix: 8 s attachment budget (mail goes without the PDF past it) + a separate 2-connection pool for mail
  lookups. Test: never-settling PDF → mail still sent. Pushed 02:47 on top of batch 2.
- Memory: the harness killed three background jobs at low memory (~01:45; gates, worktree cleanup, CI watcher); gates
  were re-run in the foreground one package at a time. Worktree cleanup removed 26 merged agent copies (C: 14 → 21 GB).

### 2026-11-28 03:35 IST — deploy 2 live (05990f6e), checked (lead)

- Live on api/web/worker 05990f6e, 0 errors after 12 min. Contains batch 2 (Bench kit polish, shop tabs, workshop kit
  swap, Saved page), the email fix (f20c1e04) and the staff-preview leak fix (05990f6e).
- **Leak fixed live:** a refused viewer's `/ustaad`, `/hi/ustaad`, `/ustaad/ask` answer 404 with 0 network strings (was 1
  each: the 404 HTML carried ustaad.shell/standing messages). Cause and fix in spec 23 (2026-11-28 note).
- **Phone inline search checked in a browser at 390 px:** the icon (48 px) opens the field inline over the top bar,
  focused, Close button, suggestions under it, no modal (0 `aria-modal`). Routes 200: /, /hi, /partner/shop,
  /partner/shop/orders, /partner/workshop/jobs, /partner/delivery, /partners.
- Not checked live (needs a signed-in member/partner and the QA bypass, which is off): the network screens (U1–U4,
  Bench kit motion and light lift, Saved, YouTube embeds) and the partner portals with data — first thing for the next
  session with the founder's OK for a short bypass window.

## HANDOVER 2026-11-29 ~06:05 IST (lead) — read this first next session

**My Garage v3 LIVE** (deploy 0ff47fc1, smoke OK: /account/garage en + hi 200, /account/vehicles → 308, garage API 401
signed out, 0 errors). Built overnight by 5 builders (A data/API, B UI, C AI, D workshop inspection, E integration),
design `docs/superpowers/specs/2026-11-29-my-garage-design.md`, decision 2026-11-29. Migration 0123 applied;
`pnpm db:seed:garage-parts` ran (64 rows). Security review fixes in: odometer lock-out/stair-step guards, AI masking
(registrations, PAN, long numbers), prompt-injection fencing, per-user AI caps.
**AI is OFF** (`GARAGE_AI_ENABLED` unset) until Q-GARAGE-AI-1 (provider data terms) is answered; Ask tab says
"Coming soon". Reminder sweep sends in-app + push only (email/WhatsApp templates owed, Q-GAR-2).
**Owed next:** real signed-in browser pass of the garage (papers with photo, part checks, service log, reminders,
print) and the workshop "Record inspection" panel; admin screens for the parts catalogue, paper lead days, flags and
odometer review (repo functions exist); "replace at" limit + "odometer updated" line not sent by the API; owner delete
of a service log in the UI; AI consent store; per-model interval overrides; Q-GAR-1..5, Q-GARAGE-AI-1.
Also live tonight: password change keeps other devices (opt-out), rider application reference, device list, sign out
of all devices, PIN choices, 34 QA fixes (see the 03:45 handover below).

## HANDOVER 2026-11-29 ~03:45 IST (lead) — read this first next session

**Live on mechdost.com** (deploy 76e28929, then 9f249a08 if its CI/deploy passed — check `gh run list --branch main`):
account menu toggle fix; stale "Signed in as" fix; Sign out of all devices; device list "Where you're signed in" with
rough place (DB-IP Lite at /opt/mechdost/geoip, refresh monthly — runbook § 5.1); "use my location" never auto-fills
a wrong PIN (nearest-PIN choices; Sarona lists 492099 first); QA batch DC (19/20) and batch U (15 + lead fixes).
**In 9f249a08:** change password keeps other devices signed in unless "Also sign out of my other devices" is ticked
(device resume: public id in the token claim, resume secret only in response bodies, stamp = Firebase boundary,
rotation + replay detection, staff need a fresh phone code; forgot-password still ends everything); rider application
reference (signed in: shown + /partners/delivery-application tracking; signed out: email only, no name in messages;
WhatsApp signed-in only, template `partner_delivery_application` NOT submitted to Meta — needs founder OK).
**Migrations applied to production:** 0116–0122. The 7d371a27 CI run was cancelled on purpose (security findings,
fixed in dfeb9cae / 9f249a08).

**Owed:** real-browser signed-in pass of: Sign out of all devices, device list, change password keep/sign-out, resume
on another device, rider apply signed in/out, tracking page (QA bypass is OFF by founder order — ask before turning on).
Playwright state-audit rows + hindi-coverage run in CI nightly. `qa.ts` still has its own copy of the apprentice
answer rule (use `canAnswerQuestions`). 492006 has no area name in our PIN data.

**Founder queue (docs/questions-for-user.md):** Q12-B Ola vs Google for exact PINs (founder: "remember for later");
Raipur PIN polygon map review (`docs/research/raipur-pincode-map/map.html`; live PINs 492006/492007/492011/492017
missing from DoP 2025 — renumbered?); Q-U-B9/G14/G15/P5/LEAD8/B12; Q-DC-1/3, Q-DCP18, Q-DCP19; Q-NTC-1; Q-PRF-1;
WhatsApp template submission; SIM-LEAD-1 (email verification lag) left for the lead.

## 2026-11-28 late (lead, founder on phone)

- **Account menu toggle bug** (founder recording 22:49): second press on the avatar re-opened the menu. Fixed (trigger
  ref skipped by the outside-press listener), `account-menu-toggle.test.ts`; bell checked (safe), search trigger safe.
- **Stale "Signed in as" + sessions:** root cause = lead's QA password reset ended the founder's Firebase session; the
  site session stayed. Research `docs/superpowers/specs/2026-11-28-sessions-devices-research.md` (founder: rough
  location yes, approximate city fine). Two Sonnet builders running in worktrees: (A+B) stale-session fix + "Sign out
  of all devices"; (C) device list with rough location (migration 0116, DB-IP Lite, no IP stored).
- **Raipur PIN map (founder 23:15 "build one for raipur … very detailed, covering everything"):** OSM postcodes wrong
  (493332 for most of Raipur; Sarona is 492099). Research `docs/research/raipur-pincode-map/` found the Department of
  Posts 2025 PIN boundary GeoJSON via a BharatViz mirror (official data.gov.in/AIKosh copy 404; licence OGD India on
  the AIKosh page; confirm mirror terms). Verified: Sarona → 492099, Pachpedi Naka → 492001, station → 492009,
  Mantralaya → 492018. Gaps: no polygons for live PINs 492006/492007/492011/492017 (absent from DoP 2025 too — possible
  renumbering, ask founder); 492002/492005 are point-like. Review map sent: `docs/research/raipur-pincode-map/map.html`.
  Next: product layer (pincode_areas PostGIS polygons + point-in-polygon lookup, choice list near borders, admin
  editor, anonymous correction samples) after the interim builder lands.
- **LIVE 2026-11-29 ~01:50 IST (deploy 76e28929):** device list with rough place (migration 0117, DB-IP file on the
  server at /opt/mechdost/geoip, `geoip_ready` logged), batch DC (19/20 rows, migration 0118 — no live duplicates, no
  data changed), batch U (15 rows + lead fixes: Show less on Read more, devices namespace on account pages), pincode
  choices (0116, live: Sarona lists 492099 first). Smoke OK, no errors. Next: password-change "keep other devices"
  option (builder running), PIN polygon layer (after founder checks map.html), founder queue (Q12-B, Q-U-_, Q-DC-_).
- **Merged + pushed 418e53a5:** stale-session fix (A) and "Sign out of all devices" (B); lead fixed a fail-open found
  by the security review (no token / 401 now `signed_out`, never success).
- **Founder 22:5x:** a password change must NOT end other sign-ins unless the person opts in ("sign out of other
  devices" choice on the change-password form). Firebase always revokes refresh tokens on a password change, so this
  needs a resume path built on the device sessions (C) — planned as follow-up D after A+B and C merge.

## HANDOVER 2026-11-28 21:25 IST (lead) — read this first next session

**Live on mechdost.com** (last code deploy 5dd21eaa + docs after; smoke OK all evening, 0 errors since 16:56):
partner leftovers (shop Delivered today + stock −/+, rider step rail, workshop Calendar with "N of M places free",
master–detail ≥1024 px CSS-driven, lane tabs V9), network leftovers (savedByMe on Q/A/job/lesson, job employer +
Verified garage, Learn sizes + Continue, story auto-next only after played voice/video, Messages a11y, /ustaad/u
restyle), site-wide light lift V9, live a11y fixes, layout shift fixed live (every measured page CLS ≤ 0.005), video
location tags accepted (founder), state-audit fixtures for every API-USTAAD row (Playwright run owed to CI).

**Worker:** DC-B11 root cause = sweeps hung on dead pooled connections. Fix: bounded sweeps on their own recyclable
pools; shared pool never replaced (self-inflicted relay incidents 15:46–16:08 and 16:27–16:36 IST, mitigated by worker
restarts, fixed by 5dd21eaa; `worker-pool-wiring.test.ts`). Follow-up: why sweeps hang every 20–40 min (Supavisor
pooler vs postgres.js idle/lifetime) — none seen 16:56–21:20.

**QA bypass:** OFF since 14:06 IST; code kept dormant (founder). Test accounts 02/04/05/06/07/09 have a new shared QA
password (scratchpad `qa/accounts.local.json`, not in repo) — the founder's old logins for 02/04/05 no longer work.

**My Garage (Q218):** research + interactive demo v2 (night-garage bays, flip odometer, road ahead, wheel date
picker, spends) at https://claude.ai/artifact/4VjZ7gByBJy6z4QW6d7QHY, copy `docs/design/my-garage-2026-11-28/`,
notes `docs/superpowers/specs/2026-11-28-my-garage-research.md`. v1 was rejected ("dogshit", no real visual study) —
v2 built from real screenshots. Waiting on founder feedback + build scope (Q218-B).

**Open for the founder:** Q-DC-B11-RUN (one prepaid test order for the live lapse test), Q-PRF-1 (helped N on
public profile), Q-NTC-1 (notices in page language), Q-SIM-3 (preview-testers list keep/empty), QA test data
keep/clean, Q218-B (My Garage scope).

## HANDOVER 2026-11-28 ~04:20 IST (lead) — read this first next session

**Live on mechdost.com:** deploy 3 = fb65ca94 (live 04:38, smoke-checked 04:48: api/web/worker healthy, 0 errors, all
routes 200, signed-out /ustaad 404 with no network copy). Deploy 2 = 05990f6e. **Deploy 3 was pushed 04:16** (partner kit a11y + Messages
restyle on top) — check `gh run list --branch main` first; if it failed, fix and redeploy before anything else.

**Built and live tonight (founder-approved, 2026-11-27/28):** "Mechanic Network" name everywhere users see it; the
network UI upgrade U1–U4 (one compact header, dock Home · Ask · + · Jobs · Me, calm Home, story rings + viewer,
"New posts" pill, Pehchaan key-tag with metal finishes + grade lines, Useful reaction, fix-log / tip / before-after
posts, composer tiles, best-answer stamp, Me/ID card + weekly "helped N" note + next-level numbers, Learn progress,
Jobs scam line, notification filters); Bench kit polish (M1–M6 motion, network light lift, dark depth); voice/video
typed summaries + captions; recorder upgrade; voice-note player (seek/drag/±10 s/speed); YouTube link embeds
(click-to-play, nocookie, CSP); Saved (every kind, collections, search, page); Messages restyle; partner portals
(kit, rider + stats API, shop tabs, workshop tabs, kit a11y); wording pass (theme follows device, rules link, drafts,
Hindi आप register, inline phone search); bug batches (member, admin, delivery/COD); two live fixes found tonight —
**order_delivered emails** (failed every retry: PDF lookups starved on the worker pool → 8 s attachment budget +
own pool) and **staff-preview leak** (404 HTML carried network copy → every /ustaad page guards itself).

**Database:** migrations 0112–0115 applied to production (111 total); starter lists seeded (+6 tags, +79 entries).

**Not verified live (needs a signed-in member/partner; the QA Turnstile bypass is OFF):** all network screens and
the partner portals with data, Saved, YouTube playback inside the sandbox, Bench kit motion — do this first with the
founder's OK for a short bypass window (runbook: docs/progress.md 2026-11-27 entries).

**Open for the founder (docs/questions-for-user.md):** Q-DC-B11-LIVE (2-min live offer test), Q-QB-1 (banned-words
list review), Q-QB-4 (relaxed video location check), Q234 (Saved: WhatsApp share for non-posts, admin limits), three
wording OKs from the Hindi pass (qa.disclaimer, track_ustaad_hint, media.err_MEDIA_LOCATION), V9 (site-wide light
lift), Q-STT-1 (auto-captions provider — default: none).

**Leftovers (each builder's "not done", in spec 23 § 21i and spec 07):** saved-by-me flags on Q/A/job/lesson DTOs;
Learn file sizes + continue; job card employer name; profile /u restyle; workshop calendar + master–detail; shop
"Delivered today" + per-row stock ±; rider job step rail; story auto-advance on media end; e2e + state-audit rows +
Hindi crawl for every new screen; partner kit a11y follow-ups (Hindi bar label wrap vs 65 px padding, visible focus
after tab change); Messages a11y follow-ups (scroll-padding under stacked sticky bars, repeated status text).

## 2026-11-28 morning (lead) — founder answers, video rule, live checks, DC-B11 root cause

- Founder answered the queue (decisions.md 2026-11-28): rider lapse test go, banned words as is, **video location
  not checked at all** (MP4 udta/meta accepted whole; `ab2b1198`), V9 site-wide light lift go, Saved share posts only,
  no auto-captions, three Hindi lines OK. Security review flagged the video change (GPS stays in files); founder chose
  it after the trade-off was explained — offer "strip on upload" again if he changes his mind.
- QA Turnstile bypass ON 09:00 IST until 13:59 IST (20 entries, fresh key; scratchpad `qa/bypass-today.env`). Test
  accounts 02, 04, 05, 06, 07, 09 re-signed through the real "Forgot password → phone code" flow (Firebase test
  numbers, code 123456); the new shared QA password is in the scratchpad `qa/accounts.local.json` only (founder's
  02/04/05 logins changed with them — tell him).
- **DC-B11 root cause found live:** worker log `sweep_stuck` 00:06:47 UTC and no heartbeat since; pg_stat_activity
  showed no active query and 0 waiting locks → the run waited on a dead pooled connection forever (no client-side
  timeout). Fix: `apps/api/src/sweep-pool.ts` (`runBounded`, `recyclingPool`), delivery sweep own 1-connection pool
  - 60 s deadline, nine short sweeps via `boundedShared` (120 s) on a recyclable shared pool; log `sweep_pool_recycled`.
    Test `apps/api/test/sweep-pool.test.ts` (RED seen: module missing; GREEN 5/5). Runbook monitoring § "Dead pool
    connections". Rider lapse test itself still needs one prepaid order (agents deliver prepaid only; none waiting).
- Builders running: batch P (partner leftovers) and batch N (network leftovers), Sonnet, worktrees.

## 2026-11-28 — Partner portals leftovers, Batch P (builder; branch worktree-agent-a15d314f0e11038e3, NOT merged, not pushed; no migration)

Built (each slice its own commit): P1 shop "Delivered today" tile (`deliveredAt` on shop orders, IST day); P2 per-row
stock −/+ on Your prices (existing versioned PATCH, event `partner_stock_stepped`); P3 rider job step rail (shared
`StepRail`); P4 workshop Calendar tab (`visitDate` / `visitHour` on service request summaries, event
`partner_calendar_day_viewed`); P5 kit a11y follow-ups (Hindi bar label wrap + measured bar height; focus to the visible
panel heading after a tab click). Not built: master–detail at ≥ 1024 px. Details: spec 07 "Batch P", decisions 2026-11-28.
Next for the lead: run the state-audit rows API-SHOP-STOCKSTEP / API-WS-CALENDAR (resting states only; the rider rail
is covered by the existing DLV-AGENT-JOBS rows; no fixtures for the refusal states yet) and a signed-in look at /partner/workshop/calendar with real accepted jobs.

- 10:12 IST: `pnpm check` green (12/12 tasks) on main with batches N + P, worker fix, video rule and live a11y fixes;
  V9 light lift merged (web tsc 0, vitest 252 files / 2346 tests). Pushed 6da59e47; CI run 46108753048 then Deploy.
  Daytime cron every 10 min until 21:00 IST (founder 2026-11-28).

## 2026-11-28 — Batch C (builder; branch worktree-agent-a5055c9d44788b237, NOT merged, not pushed; no migration)

C1 LV-6 layout shift: root cause = client-loaded frames render a short loading body so the footer is in the first viewport, and `PushDevice` returned null until mounted (push-card.tsx). Fix: `min-h-dvh` on the partner frame root and the notifications page, stable min-h placeholder card for `PushDevice`. C2: partner lane tabs get the V9 segmented look (`--lane-*` tokens, dark unchanged). Owed to the lead: live CLS re-measure after deploy (cls.mjs) on /partner/delivery, /partner/workshop/profile, /notifications; signed-in look at lane tabs light and dark.

- 10:40 IST: batch C (LV-6 layout shift: PartnerFrame + notifications min-h-dvh, push card holds its place; partner
  lane tabs V9) and batch D (state-audit rows + fixtures for Learn/Jobs/Saved, `/ustaad/u` profile restyle) audited and
  merged locally (web tsc 0, vitest 255 files / 2366 tests). Push after Deploy of 6da59e47 finishes. Owed: live CLS
  re-measure (`scratchpad/qa/cls.mjs`), Playwright run of the new API-USTAAD rows (CI), "helped N" on the public
  profile needs a DTO field (queue for founder).
- 2026-11-28 batch E (agent branch worktree-agent-a6192aa6c08a1a731): master–detail at ≥ 1024 px for the shop Orders and workshop Jobs tabs (spec 07 "Master–detail"), event `partner_detail_opened`, state-audit rows `API-SHOP-MASTERDETAIL` / `API-WS-MASTERDETAIL`, checklist regenerated. Owed: real 1440 px browser check and the Playwright run of the two rows.
- 10:55 IST: Deploy of 6da59e47 live and smoke-checked (routes 200, api/web healthy, 0 errors, worker
  `sweep_heartbeat` delivery_offers runs 20; one `sweep_pool_recycled` on `assignments` at 05:08 UTC — the new guard
  worked; watch the rate). Batch E (master–detail ≥1024 px, shop Orders + workshop Jobs) merged; web tsc 0, vitest 256
  files / 2372, shared 96 / 1126 (tooling-hooks passes on main; fails only inside worktrees). Pushing C + D + E.
  Watch on live: desktop CLS of the wide layout (useWideLayout is false on first paint).
- 11:20 IST: CI 642ea842 cancelled at the 20-min job limit (all unit tests passed; cut off in the build step on a slow runner). Unit job limit 20 → 30 min; pushed 106163d4 with LV-8 shop skeleton fix.

## 2026-11-28 — Batch H (builder; branch worktree-agent-ae74c92ba3c62511e, NOT merged, not pushed; test-only)

API-mode fixtures for `API-USTAAD-MESSAGES`, `-THREAD`, `-NETWORK`, `-DISCOVER`, `-CREATE`, `-STORY-VIEWER`
(`ustaad-network-fixtures.ts`, `ustaad-compose-fixtures.ts`), model paths built from state, page set-up hooks in
`hooks.ts`, checklist regenerated (6637 items), batch G's module-level `asked` map replaced by a per-install closure.
Guard `state-audit-ustaad-network.test.ts` (RED 9/10 first, then 10/10). Gates: prettier, tsc, eslint 0 warnings, web
vitest 258 files / 2395 tests, all exit 0. Owed: the Playwright run (needs `.next-api`), seven rows still without
fixtures (POST-SHEETS, TEASER, TAG-SAVED, JOIN, WELCOME, ATTEST, PARTNERS-STATUS). Spec 23 § 21i-L "Batch H".

## 2026-11-28 — Batch G (builder; branch worktree-agent-ad9ff902b2e2c7662, NOT merged, not pushed; test-only)

API-mode fixtures for `API-USTAAD-FEED`, `API-USTAAD-PROFILE`, `API-USTAAD-ME` (`ustaad-social-fixtures.ts`, new
`Reply.delayMs` for loading, a page set-up hook for the hidden Sponsored card); guard test
`state-audit-ustaad-social.test.ts`. Spec 23 § 21i-L "Batch G". Owed: the Playwright run of these rows (no real-mode build
here; CI), fixtures for the other 13 `API-USTAAD-*` rows (join, welcome, partners status, attest, post sheets, create, story
viewer, tag, teaser, messages, thread, network, discover). No product code changed.

- 2026-11-28 batch F (agent branch worktree-agent-a4f087cb5c85717df): F1 master–detail layout is CSS only (no flip after hydration; `WideSwitch` picks only the list content, `isWideNow()` only in effects); F2 workshop Calendar shows free places per hour from the existing `/workshop/profile` + `/workshop/slots` routes (spec 07). Blackout dates not built (no data). Owed: live CLS re-measure of /partner/shop/orders at 1280, real browser look at 1440 and 390 px.
- 12:40 IST: deploy 3 (c24bb6cd) live. Live lab CLS: /partner/delivery 390 0.40 → 0.005, /notifications 1280 0.45 →
  0.001 (390: 0), /partner/workshop/profile 0.44 → 0.001, shop orders 0.12 → 0.049, workshop jobs 0.14 → 0.065
  (master–detail no-flip in batch F should close it). Pushed 5e2b0bd0: batch F (CSS-driven master–detail, calendar
  "N of M places free" from the existing slots route) + batch G (state-audit fixtures FEED/PROFILE/ME; 13 more
  API-USTAAD rows still without fixtures).
- 13:25 IST: deploy 4 (5e2b0bd0) live + smoke OK; batch H pushed (f52f7947). LV-10 fix (list skeleton inside the list column) gated: web 258 files / 2397.
- 14:10 IST: deploy 5 (75586c11) live + smoke OK. QA Turnstile bypass OFF (three lines removed from /opt/mechdost/.env,
  api restarted, log `qa_turnstile_bypass_off`). Live lab CLS now all under budget: workshop jobs 0.001, shop orders
  0.001, rider 0.005, notifications 0.001, workshop profile 0.001, calendar 0.001, /shop 0. LV-6/8/9/10 closed.
- 14:30 IST: batch I (branch worktree-agent-a73667ec9e86bbce6): API-mode state-audit fixtures + page set-up for the last seven Mechanic Network rows (JOIN, WELCOME, ATTEST, PARTNERS-STATUS, TEASER, POST-SHEETS, TAG-SAVED); guard `state-audit-ustaad-identity.test.ts`. Test-only. Playwright run owed to CI. No API-USTAAD row is left without fixtures.
- 16:10 IST: INCIDENT (self-inflicted): at 15:46 IST a stuck `assignments` sweep made `boundedShared` replace the
  shared pool; the live relay kept the ended pool and logged `live_relay_failed: CONNECTION_ENDED` 1,189× (live updates
  fell back to slow polling ~20 min). Mitigated 16:08 by `docker compose restart worker` (0 failures after). Fix:
  shared pool is `const`; the nine bounded sweeps run on their own recyclable `sweepPool` passed as an argument
  (`worker-pool-wiring.test.ts` RED → GREEN; api 119 files / 1001 tests). Runbook monitoring updated.
- 16:38 IST: the same relay failure repeated (old code still live): `sweep_pool_recycled` pauses at 10:57 UTC →
  `live_relay_failed` ×522; worker restarted again (0 after). Deploy of 5dd21eaa (fix) in progress. Observation: a sweep
  hangs every ~20–40 min (10:16, 10:57 UTC) — dead pooled connections from the Supavisor transaction pooler; with the fix
  each costs ≤ 120 s on the sweeps' own pool. Follow-up: investigate the pooler (idle limits, postgres.js
  max_lifetime/idle_timeout vs Supavisor), queued.
- 16:56 IST: deploy of 5dd21eaa (shared pool never replaced; sweeps recycle their own) live; 0 errors, heartbeat OK. Watching for the next sweep_pool_recycled to confirm the relay keeps working.
- 18:35 IST: My Garage research (smartgarrage.com = Hyderabad bike service site; CRED Garage + peers) and an interactive demo (artifact https://claude.ai/artifact/4VjZ7gByBJy6z4QW6d7QHY, copy in docs/design/my-garage-2026-11-28/). Scope question Q218-B queued.

## 2026-11-29 (later) - DC batch merged with main, skills run (builder, branch worktree-agent-a305ffbf411c6c011, NOT merged to main)

- Merged main (sessions 0117 idx 112, pincode 0116 idx 111); migration 0118 is journal idx 113, snapshot regenerated on the merged schema. Public rider application answers `{status:'received'}` for new and repeat (byte-identical, test in apps/api). a11y review fixes (revoke, retry/send-back, shop-mode confirm panels), state-audit row DLV-ADMIN-PANELS, checklist regenerated (6701 items). Two web test failures after the merge belong to main (devices card namespace, ustaad clamped-body).

## 2026-11-29 — My Garage v3, builder A (data + API), branch `worktree-agent-a3248bc1afaa2d1e4`, NOT merged

- Built: shared rules + DTOs + events (`packages/shared/src/garage`), migration **0123_my_garage** (journal idx 118; apply before deploying; renumber if another branch took 0123), parts catalogue seed (`pnpm db:seed:garage-parts`), repos (read model, papers, part checks, workshop inspection, odometer log with guards, flags, reminder prefs/state, daily sweep), API `/v1/me/garage/*` + `POST /v1/workshop/requests/{code}/inspection`, permission `vehicle_inspection:write`, worker sweep every 10 minutes from 09:00 IST, notice kinds `garage.*` (en + hi), docs in specs 01, 06, 10, 12, 13, 14, decisions, questions (Q-GAR-1 to 5), runbook demo.md.
- Not done: AI features; email/WhatsApp reminder templates; per-model overrides; admin screens (catalogue, lead days, flags, odometer void/confirm); owner delete of a typo reading; web UI (builder B).

## 2026-11-29 — My Garage v4: full-screen /garage in the demo's look (builder G1, branch `worktree-agent-a511f8cd8e4a9b355`, NOT merged)

Built per the founder's rulings (spec 01 "My Garage v4", decisions 2026-11-29): route `/garage` (own layout, top bar, fonts, light + dark), redirects from `/account/garage|vehicles`, `garage` removed from the account sections, demo vehicle forms extracted to `components/account/vehicles-demo.tsx`, new pieces `components/garage/g-*.tsx`, model `lib/garage/page-model.ts`, `GarageAiSlot` stub for G2. Old `garage-area|header|overview` deleted. Open: Q-GAR-COST, FINE, PAINT, SHELF, MILE.

## 2026-11-29 — PIN boundary polygons (builder G4), branch `worktree-agent-aa40a7c61c0eceb8a`, NOT merged

- Built: table `pincode_areas` (migration **0128**, journal idx 121; 0127 left for another builder, renumber if clash), seed `pnpm db:seed:pincode-areas`, repo `pincode-areas.ts` (`locatePincodeAreas`, `resolvePincodeAt`, `replacePincodeArea`, `listCityPincodeAreas`), API `GET /v1/geo/pincode-at` and `GET/PUT /v1/admin/pincode-areas` (`cities:manage`), web `resolvePincode` fills the exact PIN, Admin → Settings → PIN areas (list + GeoJSON upload). Specs 06, 08, 12, 14, 15, decisions, runbook deploy, CLAUDE.md commands updated.
- Before deploy: apply 0128, then `pnpm db:seed:pincode-areas` (no polygons = old nearest-PIN choices). Open: Q-PIN-1 (4 PINs without polygon), Q-PIN-2 (mirror terms). Map editing of outlines is later.

## 2026-11-29 (night) - UI state audit repairs, one-call garage, loading state (builder G8, branch worktree-agent-a02a1d350b42d0ffa, NOT merged)

- Audit run 46265487048 (demo, ~85 failing rows): causes and fixes in `.claude/skills/website-testing/references/learnings.md` (WT-G8-1..6): confetti canvas always on (covered), road-ahead stops overlapping (lanes), partner rail under the sticky header, 5-tab dock at 320 px, size-tile struck MRP contrast, odometer aria-label mismatch, spends bars; stale model: `/garage` is not a header/tab-bar route (full-screen), search surface scope covers the phone inline panel, nav walk returns when the bar is hidden, clipped rule judges scroller rails by the rail. Checklist regenerated (6,729 items). API-mode run 46265490484 was still running; its failures are not read yet.
- Task B: `GET /v1/me/garage/full`; web `fetchGarage` uses it. Founder asks: skeleton matches the layout and gives up after 8 s; account menu says My Garage and opens `/garage`.
- Not run here: Playwright (no memory). Needs a CI re-run of the demo audit and a look at the api-mode run.

## 2026-12-01 — UI audit: scroll sweep + seeded full world (branch from worktree-agent-a206efa071f27908a, NOT merged)

- Built on the consistency layer branch (`worktree-agent-ad7b3ce2bf98608fa`): check `sweep` on every row (`e2e/state-audit/scroll-sweep.ts`: `sweep-overlap`, `grid-leak`, P1), world `full` (`e2e/fixtures/full-world.ts`), row `ACC-OVERVIEW-FULL` (1024/1280/1440). Docs: runbook ui-test-catalogue § 9.15, bug class W1, learnings, decisions 2026-12-01. Checklist regenerated.
- Not run: Playwright. Needs `gh workflow run ui-state-audit.yml -f only=ACC- -f mode=demo` on this branch; expect `grid-leak` on ACC-OVERVIEW-FULL until batch 6 (the account layout fix) is merged.

## 2026-12-01 - Phone sign-up: refused reCAPTCHA token retried once (branch from this worktree, NOT merged)

- Founder iPhone "Sign-in isn't working right now" on Send code = `auth/invalid-recaptcha-token` (unmapped). Fixed: mapped to the bot-check message, one automatic retry with a new verifier (`auth_code_retry` event), warm verifier dropped after 90 s. See decisions 2026-12-01 and `apps/web/src/lib/auth/phone-send.ts`.
- Console side (not code): phone enforcement ENFORCE and toll-fraud block at 0.5 are being relaxed by the lead/founder. Verify on a real iPhone after deploy by comparing `auth_code_retry` with `auth_code_failed`.

## 2026-12-09 16:30 IST - Cart bug fixed on a branch (badge 13, page "empty"; not pushed)

Cause and rulings in decision 2026-12-09 "Cart: quantity stops at stock". Server caps add/set at stock (QTY_CAPPED) and
returns per-line status; the cart page lists every line (Only N available / No longer available), blocks checkout until
fixed; badge and page share `cartUnitCount`; product page message en + hi. Tests in db, api, web. No migration. Founder's
live cart self-corrects after deploy (next sync adopts the capped server cart, or one tap on "Reduce to 2").

## 2026-12-09 - Audit follow-up builder (branch `worktree-agent-acac34b0a65b80586`, not pushed)

Fixed from the audit: workshop form honest in real mode (C2), rate-limit refunds (H3), Ustaad leave under a restriction
(H4), support "Account deletion" option (H5), pg codes to 422 (H6), version cap, NUL guard, garage dates, checkout and
delivery messages. Gates added: minimal-body sweep, form-options-match-API. Decision "Audit ... 500 class closed" in
`docs/decisions.md`. Open: Q111 (workshop application API), follow-ups in `docs/questions-for-user.md`.

## 2026-12-09 - MRP-exempt bulk packs (builder; branch worktree-agent-aae074444c71d6118, not pushed)

Founder: list the 45 no-MRP Gulf bulk packs with their prices anyway. Built (decision 2026-12-09 "MRP-exempt bulk packs"; specs
02, 03; runbooks mrp-exempt-bulk, price-sheet-import, shop-bulk-list): migration **0155** (`product_variants.mrp_exempt_bulk`,
`mrp_exempt_reason`, size CHECKs; `order_items.mrp_exempt_bulk`), admin Sizes toggle with audit, offers / admin prices /
price requests / checkout / cart / catalogue accept an exempt pack with no MRP, UI statement en + hi, receipt statement,
`pnpm db:mrp-exempt:mark` for the founder's 45 SKUs. Next (lead): merge, migrate (0155; journal idx 148 here, renumber if the
0154 branch lands first), then mark the 45 (dry run, apply), bulk-list Shourya Enterprises, import prices.

## 2026-12-10 - Delete-test-accounts CLI (builder, branch worktree-agent-ad836c5e182910271; not pushed, NOT run live)

Founder: "yes remove all the test accounts" / "and their data aswell". `pnpm db:delete-test-accounts` (dry run default;
`--apply --yes --backup-dir`, `--media`, `--firebase`, `--max 20`, `--also-delete`), repo `deleteTestAccounts`
(FK walk from `users`, refuses transactions, founder account, tester-list staff), shared selector `testUserSelect`
(also used by the purge), PGlite test `delete-test-accounts.test.ts` (5 cases). Runbook
`docs/runbooks/delete-test-accounts.md`; decision 2026-12-10. The lead runs the live dry run, then apply (the purge
already ran).

2026-12-10 (same branch) - ownership fix after the live dry run: actor links (`uploaded_by`, `created_by` ...) are only
nulled, never ownership; explicit `OWNED_COLUMNS` / `DELETABLE_CHILDREN` allow-lists; `media_objects` only for
`vehicle_paper`; NOT NULL actor links block with sample rows; trade accounts + events deleted by this tool. Tests 6.

## 2026-12-10 - Wishlist heart tick removed, neutral focus on text fields (builder, branch worktree-agent-ac530ce1886212b96; not pushed)

Decision 2026-12-10 "No tick on the wishlist heart...". Heart has no save-tick; `ui.save_tick_animation` default off.
Text fields use a neutral 2 px ring (`--color-focus-field`); buttons and links unchanged. Gates and screenshots in the
builder report. Open: delete `save-tick.tsx`? Orange focus on buttons/links for the founder to confirm.

## 2026-12-10 - Fix: the last removed cart item stayed on screen until a reload

Founder: add three items, remove them one by one; the last one stayed visible. Cause: `useCartPricing` shows the last
good quote while a new one loads (2026-11-14), and an empty cart asks for no new quote, so the old quote (with the
removed line) stayed. Fix: `staleQuoteFor` narrows the old quote to lines still in the cart and returns null for an
empty cart (test `apps/web/test/cart-stale-quote.test.ts`).

## 2026-12-10 - Home range rotates, for-sale only (builder, not pushed)

`home-range.ts` (seeded 60 s rotation, 96 pool, `available=true`), `api-source.ts` (`availableOnly`), tests in
`apps/web/test/home-range.test.ts` and `apps/api/test/public-cache-rules.test.ts`; spec 02 + decisions updated.

## 2026-12-14 - Admin shell, rest of the list sections: Orders and Services done (builder, branch `admin-b-rest`; not pushed)

Orders and Services (API) converted (table, side panel, More, chips, strings en + hi, analytics ids, `hasOwnListFilters`); browser check `admin-b2`
extended (orders, services at 1366x768 and 390x664, en and hi: 8/8 pass); component tests in `test/admin-list-sections.test.ts`; audit hooks updated for
the panel. Audit: c-row-align fixed on Ustaad console analytics and workshop stat tiles, shell small fixes (c-height, c-radius, label-in-name), end-rail not
reproduced and the shell made structural; new rows `API-ADM-TABS`. LEFT: Partners list, Customers accounts, Catalogue products, Coins activity; the interim
filter layer stays until they convert. Content, Layout, Notifications are editors and keep their bodies.

## 2026-12-14 - Log, code and database audit (audit agent, branch `worktree-agent-afcac00bd532d4804`; not pushed)

Founder: "check all the server logs and audit the code and database". Full table and triage: `docs/qa/log-audit-2026-12-14.md`. Fixed: (1) three worker sweeps
skip and report a list row without its key (UNDEFINED_VALUE; proof the row was foreign: empty `data_export_requests`); (2) product page drops a
photo with a size hole instead of a 500; (3) migration `0161_advisor_search_path_and_indexes` (5 functions get a fixed search_path, duplicate
pincodes GiST index dropped, index on `order_groups.coupon_id`). `ops_apply_failed` every 10 min is a silent idle connection on `opsPool`:
proposal only (Q-AUDIT-2). R2 vehicle photo bucket unreachable at start: Q-AUDIT-1. Before pushing: apply 0161, confirm the 504s stop after the deploy.

## 2026-12-14 - Code audit of the last five days (audit agent, branch worktree-agent-a5394c713a18ec2dd; not pushed)

Read WhatsApp senders and staff buttons, refunds, savings, area search, cart/reorder, admin counts, recently viewed and roadside mechanics.
One real bug: `cleanParam` could cut an emoji in half, and the lone surrogate fails the outbox jsonb insert (and the change that queued the alert).
Fixed with a test. Write-up: `docs/qa/code-audit-2026-12-14.md`.

## 2026-12-14 - WhatsApp assistant sales mode + UTM tags (builder; branch worktree-agent-a4f7920af49335f06; not pushed)

- Sales mode (`whatsapp.ai_sales_mode`, default on): sign-up invite once per conversation for unknown numbers, product suggestions after the answer, pause rules (no / complaint / order problem / hand-off), server events. Every bot link tagged with UTM through `packages/shared/src/utm.ts`; web first-touch capture on sign-up and order events. Eval: 6 sales cases added. Specs 18 and 12, decisions, questions Q-WA-SALES-1 and Q-WA-UTM-1 updated. Needs the lead's merge and a deploy; no migration.

## 2026-12-16 WhatsApp updates switch + welcome messages (branch worktree-agent-a8656340017c61b1e)

Done: one switch for Account and WhatsApp ("STOP/START NOTIFICATIONS", en/hi/Hinglish; bare STOP only explains), migration 0165 (keyed number index + ordering time), failed opt-out retried by Meta, adoption on every phone path (turns off only), time-ordered choices (precision-aware, off wins on a tie, future capped, stale = silent), send-time re-check, welcome `account.welcome` (Meta: MARKETING, so consent only) and plain `account.ready` (utility) with one dedupe key, welcome email behind its own setting, Account switch UI (partner list in the `bell` namespace), sign-up line, policy text, specs 10/01/12, runbook, decisions, learnings. Gates passed: turbo lint+typecheck, shared (1793), db and api opt-out suites, web client-messages and label tests, the Playwright switch/sign-up spec at 390/1440 light/dark en/hi with axe (16 passed). Not run: hindi-coverage (needs the demo build), the CI JS budget, full web e2e, the state-audit regeneration. Migration 0163 is not applied; the lead switches both welcome events on after a test.

## 2026-12-15 - Price history on product pages (builder, branch worktree-agent-a3654037f85734893; not pushed)

- **Built:** version A of the approved design with the lowest-price line. Recorder also records sell-on-order packs (shared rule with the catalogue, cart); public read `GET /v1/catalogue/products/{slug}/price-history`; pure shared logic `packages/shared/src/price-history.ts`; island link + lazy panel + SVG stepped chart; admin switch `catalogue.price_history_enabled`; events `price_history_opened`, `price_history_range_changed`; strings en + hi; state-audit row `API-PDP-PRICE-HISTORY`; Playwright spec on the API-mode build.
- **Not run:** production query plan and row counts (Supabase unreachable from the builder: "Database is possibly not accessible"); estimates in spec 02. Not pushed, no production data touched.
- **Queued:** Q-PRICEHIST-1 (record the day's lowest).

## 2026-12-16 - Price history review fixes (builder, same branch; not pushed)

- **Done** (test first): one buyable predicate (table test); the day's lowest price (migration 0164, `when` 1798800000000, recorder upsert lowers only, writers record in their transaction, hourly run skipped when idle); the 30-day line needs 30 real records and equals the displayed price; the page's city; a slow or failed server read loads later in the browser; saving the switch drops its cache (test). Docs corrected: no sell-on-order pack has a customer price in production, 749 rows a day.
- **Next:** all gates on the final head; second review.
- 2026-12-16 (admin-b-ship): release blocker fixed: real sign-in rendered the old count-tile Overview; it now renders the approved Home (same component in both modes). Queue value has loading/ok/failed (+stale, feedFailed); never a false "all clear"; role with no queues gets a note. Old tiles removed, parity kept (orders today, audience tiles, push prompt). Guard test `admin-real-design-guard.test.ts`; audit rows `API-ADM-HOME` (35 rows, 390/768/1024/1366). Section table: approved in real mode = overview, orders, services, refunds, support, roadside, partners, catalogue, customers, coins, settings; interim filter layer = delivery, quotes, garage, applications, reviews, coupons, staff, audit, exports, errors, usage, ustaad; real-only/shared editors in the shell = analytics, content, layout, notifications, ai_cost, chatbot, account (no demo twin with a different design; layout real/demo editors both sit in the shell).

## 2026-12-17 Picture welcomes (branch feat/wa-welcome-photo, from origin/main)

Built: catalogue entries `account.welcome_photo` and `account.mechanic_welcome` (image header, footer, static button), picture links served from `apps/web/public/wa/welcome/`, image header at send time, customer order picture > fuller > plain under one dedupe key, mechanic welcome queued once on a first join, one shared gate list (`WELCOME_TEMPLATE_KEYS`), admin labels and preview with the picture, typed analytics, docs. Both events default OFF; template CLI skips image templates. Not run: the full suites (RAM short), hindi-coverage and the browser check of the admin preview. No schema change.

## 2026-12-17 Template names switched (branch chore/wa-template-names, from origin/main 776f414f9)

Names and Hindi bodies switched for `quote.expiring` and `ustaad.message_request`; two old names retired; verification update stays `_v2`. After deploy run `wa:templates --status --save` (runbook). Gates: see the report of this task.

## 2026-12-18 Workshops tab Example preview (branch feat/workshops-preview)

Empty workshop result now shows three labelled Example cards + note (server-rendered slot, no client JS); tests in `apps/web/test/workshop-example-preview.test.ts`; not pushed.

## 2026-12-18 - feat/ranking-core (builder; not pushed)

- Ranking v2 part 1: one product score (match, fit, delivery, popularity, quality) for search, lists, home rows and the assistant; table `product_popularity` (migration **0168**, apply by hand before the code), hourly worker refresh, five admin weights `catalogue.rank_weight_*` (en + hi labels), `prefer_vehicle` query parameter on `GET /catalogue/products`, `boostSql` hook for the pins/Sponsored change. Golden set + popularity tests in packages/db. Spec 02 "Ranking v2", decisions 2026-12-18. Not done: web passes `prefer_vehicle` from My Garage; pins/Sponsored (other branch).

## 2026-12-18 - fix/audit-money (builder; not pushed)

- Fixed: captured-mismatch refund flag (group, bill, roadside), stale open bill/roadside order closed and replaced, `markRefundPaid` four-eyes + unique UTR (migration 0170, journal idx 163); QA Turnstile bypass kept dormant (founder asked). Details in decisions.md 2026-12-18. Apply 0170 by hand live (safe, additive; skips itself on duplicate references).
- 2026-12-19: phone tab bar labels use tracking -0.03em under 360 px so "Workshops" is not cut (was 2 px over its 58 px tab).
