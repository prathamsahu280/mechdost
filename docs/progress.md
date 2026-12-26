## 2026-12-27 - feat/wa-follow-ups (builder; not pushed; migration 0187, not applied)

Follow-ups inside WhatsApp's free 24 hours, on top of feat/wa-voice-notes (spec 18 "Follow-ups"). `whatsapp.follow_ups` off.

- **Before deploy:** apply 0187 (the schema gate stops API and worker without it). Its journal entry will need merging with 0184 to 0186.
- **Before switching on:** a real model reply on the test number, the pictures on a phone.
- **Lead, 27 Dec:** full suites, types and lint run; real-model samples read (language and length fixes in spec 18). Still owed: a test on the founder's phone.

## 2026-12-26 - feat/mechanic-form-push (builder; not pushed; no migration)

Invited mechanics (spec 23 § 4a-quater to sexies, spec 10 "Mechanic form reminder"): approval with the form consent makes the person a member; earlier approved get a one-screen join; a read-only view for approved non-members (**switch off**, privacy notice, Q-VISIT-2); "one step left" pop-up; one WhatsApp reminder (**switch off**). Checked: touched test files, shared suite, tsc, eslint on changed files, JS gate (`/` 178.2 KB), 24 browser runs of the new screens, UI audit rows for the form, join and entry card. Open: whole `pnpm check`, Hindi crawl, audit rows for the new screens in the model.

## 2026-12-26 - feat/admin-usability-3 (builder; not pushed; no migration)

Stage 3 of the admin usability work, on top of stage 2 with `main` (3b97dcaec, campaigns) merged in; spec 08 "Admin usability, stage 3".

- **Search:** `GET /v1/admin/search` (orders, service and support requests, customers, products, shops, workshops; permission and city per kind; 30 a minute) under the screens in the Ctrl+K box.
- **Price:** "Change price" on a product row (or the product in the search), then Save; the editor's own form and write. The products list searches on the server (`q`).
- **Not built, needs an index (migration):** finding a code by fewer than its last 6 characters. Shops and workshops are searched over the city index with the name filtered.
- **Open:** browser runs, full lint and full suites are the lead's script; nothing of them has run.

## 2026-12-26 - WhatsApp: voice notes and context (branch feat/wa-voice-notes, not pushed)

- Voice notes transcribed by Sarvam and answered like text; off until `whatsapp.ai_voice` is on. Spec 18 "Voice notes on WhatsApp".
- The assistant gets the last template we sent; mechanic-invite answers written by the model with code guarantees; shop auto-greetings ignored. Spec 18 "What we last sent".
- Open: full gates, a real voice note and real model replies not yet checked (no keys in the worktree).

## 2026-12-26 - fix/cart-small (builder; not pushed; no migration)

Two small faults of the cart (spec 03). The brand stood twice ("Exide Exide Epiq ..."): one rule in `@mechdost/shared/product-name` now joins brand and name wherever it is composed for reading. A price with paise made the cart row taller at 320 px: fixed by layout. **Waiting for a yes:** order lines and bulk quote lines still **store** the brand twice (`checkout.ts`, `quotes.ts`), so order pages, receipts, invoices and order messages still show it; the proposal is to use the same helper there, for new records only. **Not run:** the build, the JS gate, the browser specs, full lint and suites.

## 2026-12-26 - feat/admin-usability-2: the menu folds, Settings shows one thing at a time (builder; not pushed; no migration)

**After the audit rows' first run (same day).** The folded menu's audit rows now judge the rail (scope and widths were wrong), help sentences show two lines, and the rail's panel lists sections only (a section's parts are behind its name in the header). On the build of c655418c2: audit rows SIDE, SETTINGS, COMPANY 132 green (3 timed out together once, green alone); `admin-laptop*` and `admin-home` 239 passed, 91 skipped. Then four lint errors and the spec's `console.log` lines were fixed (`quiet-queue.tsx` changed); typecheck, ESLint of those files and two unit files pass, but **the browser specs were not run after that fix** (the lead's round held the port).

Founder's words and rules: decision 2026-12-26 "Admin: the menu folds, one thing at a time"; spec 08. `origin/main` 3b97dcaec is merged in (campaigns). Pictures for
the founder go to the session scratchpad `admin-new-3`; **nothing ships before he has seen them**. `feat/admin-usability-3` is stacked on this branch and has to take
these commits in.

Checked (26 December, after the last build): web and shared unit files named for the change 93 / 1,092 and 1 / 5; web typecheck; prettier and ESLint on the changed
files (two files linted again after their fix). Browser, `admin-laptop*` and `admin-home` three times on both projects: 696 passed, 12 failed (6 a fault of the new test,
4 a test without the Notifications answers, 2 once each under load); those three tests then 18 of 18. The whole run was not repeated after that. Not run: full
lint, full suites, state audit, demo-build specs, JS budget (`verify-admin2.sh` has them; the lead runs it).

## 2026-12-25, afternoon - feat/admin-usability-2 (builder; not pushed; no migration)

Founder: "check each and everything in the admin section", "each and every filter and stuff", "its just bad bad". His window is about **1280 x 575 px** and almost every list is empty; the admin was designed for neither. Stage 2, stacked on stage 1 (decision 2026-12-25 "Admin: the founder's window", spec 08 "Admin usability, stage 2").

- **Header:** one row (title, counts, one line, action, one "…" menu). "Compact" and "Details" moved into that menu, kept per person. The interim filter row needs more than eight rows and lost its bare number.
- **Analytics:** tabs under the title, dates in the title's row with "Custom" opening in place, four figures with the change against as many days before, one chart, the rest in the order of the data, empty sections in one sentence. Growth uses the same dates. "Visitors" has one meaning now (our own devices left out of the dashboard too, so the funnel and visits fall a little from the release on, for past days as well). Switch back: `ui.admin_analytics_glance`.
- **Empty queues** (eight) say when the last one came in and offer one step. **Customers** opens on the newest accounts, masked, 25 at a time. **Partner applications:** Waiting and Decided.
- **Small faults:** one tab row on nine screens, pills on one line, Settings without the network's access card (it stands in the network's settings), side tree with 32 px rows.
- **"Too many tries at once":** the limit of 120 a minute that stands on every route file is one budget for all of them. Staff reading the admin have 300 of their own now, and the screens ask for less: only the open part is mounted, the list for Home is asked for on Home, the tabs of one browser share the counts, reports are kept two minutes (spec 13 "Staff reading the admin").

**New routes:** `GET /v1/admin/customers`, `GET /v1/admin/overview/quiet`; `view=waiting|decided` on the two application lists. **Release:** API first, then the website, as always: the new website needs `analyticsGlance` in the overview. No migration, no new permission.

**For the lead:** the side tree fits without a scrollbar with one group open, but not for a section that lists its parts in it (Orders, Partners, Catalogue ...). That needs the parts on the page at every width and changes the tree approved on 13 December, so it is asked, not done.

**Code review of 6d0f7a134 (evening): no security or privacy blocker, eight SHOULD, all written; browser runs still to come.** (1) "Load more" on the waiting applications repeated the last row of a page: the cursor was cut to milliseconds. Both application lists now keep the whole timestamp (`repo/cursor.ts`). (2) The measure of 200 px means the content's box, the test asks for 184, also with wider letters; the filter of a long list stands in the tab row. (3) A report stands only under the days it answers (`lib/answer-for.ts`). (4) An empty queue opens the tab the last one stands in (`lastTab`). (5) Whole personal data keeps 30 answers a minute (`adminPersonal`), the list of the newest accounts leaves an audit row. (6) The measurements are a spec of their own, one test per screen. (7) Numbers nobody had counted were called estimates until the browser counted them the same evening. (8) The page says when its numbers were read. Also: a pressed tab is a step for Back; Home waits for the list of this visit; the roadside queue asks again when somebody looks.

**First look in a real browser (evening, 1280 x 575, 45 openings in both languages, light and dark):** content starts at 118 to 178 px everywhere but in Catalogue (221: three views and own filters). One opening asks for 2 to 6 answers of the admin and 4 of every page (Coupons 5, My account 7). Changed after looking: the audit log began at 396 px under a form of seven fields (one row now, the rest folded); the categories of Settings stand in a row per area ("Catalogue and pricing" stood under "Messages & support"); a list's filters, "Clear all" and the count share one row; Catalogue's three views are tabs like everywhere; headings that repeated the tab or the title are for screen readers only (Links, WhatsApp, Exports); empty lines kept for a message are gone (Usage, photo queue); the buttons that choose a workshop ran their words together.

**Two crashes that only the late type check found, both fixed the same night:** the merge with the launch offer had lost an import in `routes/coupons.ts` (the API would not have started), and the import clean-up of review 1 had taken `asc` out of `partner-applications.ts` (the Waiting tab would have failed). The tests of both had run before the change that broke them. **Checkout first load is 179.8 KB of 180** (main 178.8): the same code in nine chunks instead of eight, nothing of the admin in it; the next few hundred bytes anywhere near it stop a release.

**26 December, 01:30: main with the workshops release merged in (0c13e6e99).** Kept from both sides: the hint after "Approve" stands on the card that stays in "Waiting"; the Home has sixteen queues; `?open=` names a partner. Two reds of main fixed on the way: the keyboard button of the PIN field stood on the field's border in Hindi (the input stood on a text line; its box is a flex box now), and the tile "Waiting for the customer" was measured against "Needs you" of its neighbour (the label is named with `data-row` now). **Next:** the heavy round in one script (build, chunks, JS gate, browser specs, audit rows, lint, unit suites); nothing of it has run on this head.

## 2026-12-25, late evening - feat/offer-shop-cart (builder; not pushed; no migration)

Founder: "Can u make the offer properly branded on the shop or the cart page too, u can research on how popular and successful ecommerce websites do it". Research `research/offer-merchandising.md`; decision 2026-12-25 "The launch offer on the shop pages and in the cart"; spec 03. Built: a band beside the title of the shop pages (never above the products), one line near the price, a card with the way to the minimum in the cart, the offer as a line of the cart's total, a line in the empty cart, the same yellow chip at the checkout, and two off-switches in Admin → Settings → Catalogue. **The founder has seen the pictures (26 December): "the shop and cart pictures look good u can ship that".** His answer on the total the same night: somebody who is not signed in sees the full total and "₹100 off at checkout"; only a signed-in account whose next order is its first sees the line "−₹100" and the lower total. It ships right after the campaigns branch.

Also fixed: the cart page no longer moves while its prices load (the footer came up and left again, layout shift 0.1 at 1280, there before the offer).

**The lead's heavy round on `bfe99fc7e` (26 December, 01:40 to 02:17).** Green: types of the four packages, build, JS gate (`/shop` 177.3, product 177.4, `/cart` 173.6, `/checkout` 178.9 KB), the offer specs three times on phone and laptop (120), checkout 48 and 18, Hindi crawl 28. Red: the new browser spec of the shop and the cart, and 46 of 128 audit rows. Causes, fixed in `8e6a38bac`: the band broke into five lines at 320 px; the product page never asked whether the account has ordered before; the chip's corners (6 px) and the band's gap (10 px) are not sizes of the design system. The spec itself took a hand-made cookie for a session.

**The second round, on `46f93451b` (02:22 to 02:59).** Green: build, JS gate, offer specs (120), all 128 audit rows, Hindi crawl 28. Red: the new spec. Causes, fixed after it: at 1024 the paragraph of the title block had less room beside the band and broke once more (24 px), and from 760 to 1023 the tall band stood under the title (120 px): now one slim row under 1280 px, and beside the title only from 1024. A height of 0 and offsets of a pixel were the page itself, measured before it was drawn or while it glided in. "Visible for a shop account" was a mark set by hand that the page rightly takes back without a session.

**The cart's card** was lower after the minimum than before it, at 320 px and in Hindi at 360: it now keeps the room of its longest words in every state.

**Main (`932425d51`: campaigns, published hero texts) is merged in. The full round on `f5e94322d` (04:42 to 06:08), browser steps beside types, lint and unit suites:** green: format, types of the four packages, lint of shared, db and web, build, pictures, JS gate (`/shop` 177.3, product 177.4, `/cart` 173.7, `/checkout` 178.9 of 180 KB), the shop and cart spec on the laptop three times (45), offer specs (126), checkout (48 and 18), published home (6), audit (128 rows), Hindi crawl (28). Red and fixed after it: two lint errors in the API's `/v1/offers` (`ce43a8367`), a test that reads the product page's source (`7c10c8b12`). Red under load and green alone: five test files of shared, four of web. The shop and cart spec on the phone: one of its first 31 tests red, then 45 of 45 at `7c10c8b12`.

**That one red:** the shop's content stayed undrawn for 15 s. The page streams its content (`shop/loading.tsx`, the same on main since 1 December) and React shows it with the browser's next frame. Loaded 720 times: always there within 5 s of the load event. The slowest whole loads: 12.2 and 7.8 s after a renewal of the cache; 11.4, 9.7, 8.6, 7.1 and 5.4 s with the CPU slowed six times. In the 280 loads that were split into parts the time went into the server's first byte or a late script, never into the reveal: at most 0.7 s after the last byte, 1.4 s with the slowed CPU. With the frames held back by hand the page looks exactly like the failure, and heals with the first frame. So: late on a starved machine, not away for good. The trace of the red pass was overwritten by the next step, so its cause is concluded, not read.

**Not run:** the API and db suites as a whole (stopped by the lead's order; GitHub runs them; 9 API files around the changed routes: 68 tests green), WebKit (another browser revision is installed here).

## 2026-12-26 - fix/dead-site-settings (builder; not pushed; no migration)

The four `hero.*` texts (Admin → Site content) and the workshop map's first view (Admin → Home layout) now work on the real site (spec 08, `plans/dead-settings.md`). Checked: unit tests, web types, eslint of the touched files. **Not run:** the browser test `e2e/published-home.api.ts`, the build, the JS gate, full lint and suites. Also on the branch: the minutes and units inside public texts now follow Admin → Settings (two new optional fields of `GET /v1/site/social-proof`; spec 08). Release in either order: old and new web and API work together.

## 2026-12-25, night - fix/announcement-strip-live (builder; not pushed; no migration)

The launch offer was published for the strip at the top and never showed: the strip read the demo's browser store. It now shows the published text, read on the server, in English and Hindi, at one height for up to 80 letters (decision 2026-12-25 "The strip at the top", spec 08 "Content API"). Same fault, **not fixed yet:** the four `hero.*` texts and the map's first view (`docs/plans/dead-settings.md`).

Checked: the unit tests of the reader and the strip, types and lint of the touched files, the strip measured on the last build at 320 to 1440 px with the default, the published and the longest texts. **Not run, for the next release:** the browser test `e2e/announcement-strip.api.ts` (phone and desktop), the full type check and lint, the JS gate.

## 2026-12-25, afternoon - feat/wa-outreach (builder; not pushed; **migration 0183 by hand, before the code**)

Founder, about 1,711 mechanics whose numbers "they gave to us": "We can make it in batches every hour so we send like 100-200 every hour". **Admin → Notifications → Campaigns** (owners only) sends one approved WhatsApp message to many people: one batch an hour for our number, the first of 50 at most, 10:00 to 19:00, never twice to one number, and it pauses itself when more than 8 % fail, when Meta minds, or when our rating falls. A list comes in with `pnpm db:outreach:import` (counts only; the file stays on the PC). **A bare STOP now ends offers and invites for that number, with or without an account**; order updates stay on. Decision, spec 08, 10, 12, 13, 14, runbook `whatsapp-campaigns.md`.

**Nothing was sent.** No real number, no call to Meta, no live database. The founder's sheet was not opened.

**The invite** is the founder's (picture A, Hindi only, with the offer): `outreach.mechanic_invite`, Meta name `mechanic_network_invite`, submitted by the lead (id 1917425666057484, waiting). Refused from 6 January 2027 on. **The policy line** he asked for stands in the terms and the privacy notice.

**Order of the release:** migration `0183_wa_campaigns` by hand, deploy, look at the live policy pages (a text published in the admin would hide the new line), tick four webhook fields at Meta, `wa:templates --status --save` once Meta approved, then the runbook. **The launch offer is a campaign like the invite** since the merge of `main` 48143455e: both of its messages go to customers who agreed to offers, and nobody gets it under both pictures.

**Changed on the way after three security reviews:** a landline is never read as a mobile, and an ordinary 77… or 78… mobile is never left out for its first digits; a message that may have arrived is not sent again after a pause; an entry of a webhook that cannot be read no longer costs the others their stop (statuses and messages too); the command on the page holds nothing anybody typed.

**The second review the same night (N1 to N7) is in, each with a test:** after any HTTP 5xx nobody is written to twice; the API and the worker do not start without migration 0183; shares are judged over the last hundred answers and a number that is not on WhatsApp is no failure; the page says how many people will not be reached in time (started on 27 December at 10:00: about a hundred of 1,711, more with every order update); more ways to say stop, START OFFERS as the way back, and a complaint that begins like a stop is answered; the launch offer goes to nobody who ordered before and needs its coupon to run.

**The Campaigns page was looked at in a browser** (1280 and 390 px, both languages): the history called "Made" a lifted limit, a campaign opened from far down the list began under the bar at the top; both fixed.

**`main` 0c13e6e99 (workshops) is merged in.** One webhook: a location goes to the workshop's place or the ticket and is never a stop; one flag asks Meta to send again. **Gates on the merged tree, 26 December, 00:52 to 02:20:** types and lint of the four packages; the real build; the Campaigns specs (153) and the strip (26) three times on phone and laptop; the whole admin Home on both (76); the Hindi crawl of these pages (36); the audit rows (80); first load `/` 178.2 KB and `/checkout` 178.9 KB, as on `main`; whole suites: shared 2476, db 3591 (9 skipped), api 4269 (3 skipped), web 5285. After the build only tests and the names of two settings in the worker's code changed. The round found: a lost focus after saving on a busy phone, two guards that did not know the invite and START OFFERS, a setting read by a name in parts; all fixed.

**Not proven here:** two workers at the same moment on two real connections (the test database has one); Meta's real answers; how many of the numbers are on WhatsApp.

## 2026-12-25, afternoon - feat/workshop-choose-dialog (builder; not pushed; no migration)

Founder, 2026-12-25, about the Workshops page and the two approved workshops nobody can see. Items A to F of the lead's brief; decisions of the same date, specs 06, 07, 08, 10, 12, 18, runbook `workshop-listing.md`.

- **A, B, C:** "Let MechDost choose" and "Describe the problem" open a pop-up (bottom sheet on phones) from every place that offers them, the page offers it once, nothing typed is lost, the form loads when it is needed.
- **D:** one service picker with chips over one grid; a service stands there once.
- **E:** a workshop gives its address and its place on the map when it applies; the approval copies both.
- **F:** owners of approved workshops without a place are told at once, after 3 and after 10 days, **once staff switch it on** (bell and email together, WhatsApp for itself after Meta's approval; both start off, a deploy writes to nobody); they finish the listing in the portal or by sending a location in the WhatsApp chat; staff get a notice, a count on Home and three separate steps.

**Main (`c865bd28b`, admin stage 1) is merged in.** Workshop changes are one thing with its Home: main's count, and the request as a row of "Waiting for you" that opens it (`?tab=changes&open=<id>`), like the staff notice.

**Main with the launch offer (`48143455e`) is merged in, and `d5bd014f1` was picked before the build. An independent review came before that: one blocker (the notices were on by default, so the release would have written to two owners) and nine more points, all in.**

**Checked, this PC, 25 December.** After `e6954c654` the code of the website changed twice, by one attribute each: the round "Ask MechDost" button on `/workshops` (the wide one covered the sixth tile) and the mark on the PIN field's switch.

| Check                                                                                                          | On          | Result                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| typecheck of shared, db, api, web                                                                              | `df55776a6` | exit 0                                                                                                                                                                                                                                                                                                                                                                                           |
| whole shared suite                                                                                             | `df55776a6` | 2224 passed                                                                                                                                                                                                                                                                                                                                                                                      |
| real build                                                                                                     | `2fc7ddf76` | exit 0                                                                                                                                                                                                                                                                                                                                                                                           |
| the browser specs of this branch, laptop and phone                                                             | `e6954c654` | three times each: 207 passed, 3 skipped (a laptop-only test on the phone)                                                                                                                                                                                                                                                                                                                        |
| the same, once                                                                                                 | `2fc7ddf76` | 69 passed, 1 skipped                                                                                                                                                                                                                                                                                                                                                                             |
| JS gate                                                                                                        | `2fc7ddf76` | green: `/` 178.2, `/workshops` 176.4, `/checkout` 178.9                                                                                                                                                                                                                                                                                                                                          |
| whole Hindi crawl                                                                                              | `e6954c654` | 393 of 394; `/hi` on the phone met a stored page and asked a list the pretend API did not know; the answer was added                                                                                                                                                                                                                                                                             |
| audit rows of the picker (40), home visits (8), the owner's block (13)                                         | `1e2d66b25` | green                                                                                                                                                                                                                                                                                                                                                                                            |
| audit rows of the pop-up (32)                                                                                  | `2fc7ddf76` | 30 green, 2 red without a finding: one press never happened on the busy machine, one page was the copy built without an API; the rows now wait and press plainly. Again on `2cac3ff83`, stopped after 23 rows because the PC ran out of memory: these two green, **row 016 red once** (1920 px, dark, Hindi: "no visible focus ring" on the text field; green the time before): look at it again |
| the 12 api test files of this branch and the launch offer                                                      | `2cac3ff83` | 167 passed                                                                                                                                                                                                                                                                                                                                                                                       |
| the 10 db test files of this branch and the launch offer                                                       | `2cac3ff83` | 181 passed                                                                                                                                                                                                                                                                                                                                                                                       |
| whole web suite                                                                                                | `df55776a6` | 5266 passed, 1 failed (a guard that reads the finder's source), corrected in `ce94413b2`, that file green; the whole suite **not run again**                                                                                                                                                                                                                                                     |
| whole api suite                                                                                                | `2cac3ff83` | **not finished** (stopped after 16 minutes, two files over the 60 s limit; both green in the 12 above)                                                                                                                                                                                                                                                                                           |
| whole db suite; full lint of shared, db and api; audit rows of the staff's box, the portal and Admin, Partners | merged head | **not run**; before the merge: 3430 passed, exit 0 for the changed files, 69 of 69                                                                                                                                                                                                                                                                                                               |

**Behaviour that changed on purpose:** approving a pin no longer marks the location as checked by itself. **Release order:** API first, then the website (new event names). **After the release nobody is written to.** Switching on: `runbooks/workshop-listing.md`, after the founder's yes to Q-WSLIST-1 and Meta's approval; then the owners of the two workshops hear from us within ten minutes, between 9 and 21 h.

**Not proven here:** a real phone keyboard over the sheet, a real WhatsApp location message from Meta (tested with its documented shape), the map tiles behind the pins (the tests answer without tiles).

**Open:** Q-WSLIST-1 to 3. **Follow-up with a migration:** a database check that a published workshop has an address and a checked place.

## 2026-12-25, afternoon - feat/launch-offer (builder; not pushed; no migration)

Founder: "we can also start the 100rs off on first order offer, we can brand it as launch offer, it will expire on 5 january and u need to advertise it on the home page too". The coupon is **live since 16:15** (switched on by the lead). This branch: the block right below the hero in the look he picked (the Ustaad with the tag), a line in the cart, the offer by name on the checkout, the order page and the receipt, the end in the coupon form, `/raipur`. Decision 2026-12-25 "The launch offer", spec 03 "The launch offer on the site", runbook `launch-offer.md`. **Money and abuse: checked, no hole found.**

**What the code said that the brief did not.** (1) "11:59 pm" was stored as 23:59:00, so every coupon stopped a minute early. (2) Choosing only a day in the coupon form saved a coupon with no end at all. (3) A page kept for a minute is served once more after the end, to whoever comes first: the worker now refreshes the website at that moment, and the page checks the visitor's clock before it draws the offer. (4) The order page and the receipt never said that a coupon came off: items and total did not add up.

**Things with commits of their own:** the Instagram page in the footer, from an admin field (empty = no link); `launch_offer` (en + hi) and `launch_offer_parts` (Hindi only, the picture of parts) in the WhatsApp catalogue: not sent before `feat/wa-outreach` is live, never after 5 January.

**The independent review: FIX, no blocker; all of it is in.** The Hindi said "the discount gets cut"; a new name of an offer was not in the audit log; a campaign message refused after its last day counted as a failed delivery; the sender would have put a campaign under a welcome picture and did not look at the language; at midnight the page jumped when the block was in view; the checkout blamed the offer when the PIN was the reason; a pause was not noticed by an old copy of the page.

**Known limits** (spec 03): the end on a stored page follows the visitor's own clock; two orders at once are proven at the level of the lock and the count, not with two connections.

**After the deploy:** Admin → Coupons → `FIRSTORDER` → Edit → Save once (gives the live row its last minute; steps and proof in `runbooks/launch-offer.md`); the founder's Instagram address into Admin → Settings → Company details.

**Gates, with `origin/main` c865bd28b merged in**, on 7cae0630d; the desktop offer specs, the checkout specs, the checkout rows and the Hindi crawl ran one commit earlier, on 6ad0f21b4 (the difference: how the tag counts its signs, and the audit's setup). Type check and lint of web, shared, db and api: clean, no warnings. Unit suites: web 5217, shared 2192, db 3435 (9 skipped, as before), api 4174 (3 skipped). Browser, on the real build: the offer specs on phone and desktop three times each (66 + 66), the checkout specs on both (48; those about the offer three times, 18), the Hindi crawl of home, cart, checkout, offers and `/raipur` (14), the audit rows of the block (16) and of the checkout (24), `landing-link` (8). First load: `/` 178.1 KB (177.8 on main), `/checkout` 178.8 KB (178.8), limit 180. Layout shift of `/` with the block: 0.000 on load at 390, 1280x575 and 1440, as without it (`/hi` at 1440: 0.018, 0.017 without). The largest paint is still the hero.

**Open:** WebKit was not run (this PC has another revision than Playwright asks for). `API-HOME-WELCOME` is red in 7 of 16 rows (768 to 1440 px: the "Verify email" card lies over the last line of the footer), with and without the block alike.

## 2026-12-25, evening - fix/admin-usability-1-ci (builder; not pushed; no migration)

CI on `cdb32b479` was red twice, so the deploy did not run. Both were real:

- **The fold of Home:** "₹4.2K less so far than yesterday" is 186 px wide in 193 px of room on Windows; the wider letters of Linux need a second line, and the first waiting record ended at 782 px instead of 762 (limit 768). A larger amount would do the same on the founder's laptop. Home is lower now: work boxes 48 px instead of 52, 16 px between the blocks instead of 20, bars 28 px instead of 34, the figure's line 36 px instead of 40. It ends at 728 px now, 748 with the second line (measured on Windows; CI drew the same pixels as Windows with that line). The test forces the second line and asks for 16 px to spare.
- **The search lost an Enter:** pressed in the moment before the list was drawn it did nothing, and the box stayed open (1 of 10 runs on this PC too). It is kept now and opens the first result once the list is there; typing on or closing drops it. It had nothing to do with being on the same page.

## 2026-12-25, morning - feat/admin-usability-1 (builder; not pushed; no migration)

Founder, on a laptop: "im still not able to easily access it ... its just not so usable man". His picks: finding things, reading the numbers, too many clicks (decision 2026-12-25 "Admin: names, search, Home"; spec 08 "Admin usability, stage 1"). One commit per item, then main merged in (`04bf6bd05`), then the fixes of the independent review.

- **Names:** Mechanic Network, Customers' vehicles, Refunds in Operate. Addresses unchanged.
- **Search (Ctrl+K):** every screen, tab, settings category, setting, meter and Mechanic Network section, in English, Hinglish and Hindi, only what the person may open. The last six places first. Every tab has an address now.
- **Home:** orders, order value, new accounts and visitors of today with their seven days; two columns of waiting work, now with applications, reviews, cash-on-delivery requests, bulk quotes, workshop changes, mechanics to verify, Mechanic Network reports and owners' flags on vehicle records; rows and staff notices open the record itself.
- **Filter bar:** only over a list. **Switch:** `ui.admin_home_today` (on), reads through the staff-only overview.
- **Review of the same day (FIX, one must-fix):** a request opened from Home closed itself for staff with "Mine" on; now every record named by an address is asked for by itself. Rows by urgency, right tabs, counts only for who can act, nothing drawn before the switch is known, 17 more search words, old tab bookmarks, the every-city rule in the shop header's search.
- **Found on the way and fixed:** a jump from the search to a meter of Usage & limits or another settings category went nowhere; Home showed a refund's internal id; a community manager's Home always said "could not load".

**Second review (`1188036f1`), N1 to N4 done:** after "Approve" on one refund the panel could turn into the next refund of the same checkout, under the same button. The panel is bound to one record by its own id now, and a refund's notice carries the refund's id.

**Gates, this PC, 25 December.** On `e0221c0b5`, exit 0: typecheck and full lint of shared, db, api and web (zero warnings); web 5202, shared 2169, 68 db files 1431, whole api suite 4153 (3 skipped); Home, search and record spec 96; Hindi admin crawl 74; audit rows of the network console 80 and the tabs 144. The audit was red on Home (16 of 72: the boxes of "In progress" had their own corner, then a padding off the 4 px step; two one-class fixes in `home.tsx`) and on three single cases of refunds and the side tree (186 and 90 cases), which passed alone in 4 to 6 s on a quieter machine. On `db581a47e`, the last code, exit 0: real build, audit of Home 72 of 72, JS gate (`/checkout` 178.8 KB, the same as main), the fold test. Lint, typecheck and the other suites were not repeated after those two classes.

**Release:** API first, then the website, as `release.sh` does: the new website needs the new fields of the overview and the visitors report. No migration, no new permission. After the deploy open Home once as super admin: the "turn on notifications" card, while it shows, pushes the list below the fold.

**Left for the next stages:** records in the search; a code in the notice "new application"; the interim filter bar on the last list screens; "Show as a table" reads the days as plain cells, like every chart table of the admin.

## 2026-12-25, early morning - feat/whatsapp-analytics (builder; not pushed; no migration)

Founder: "can u make a whatsapp analytics section too? which like tells me which all users the whatsapp sent a message to, and how many users communicated or texted it". **Admin → Analytics → WhatsApp**: figures of what we sent and what people wrote, our own team apart, two day charts, every message type by its name, what became of the messages we received, and the people behind them. Numbers in full and names for super admins only, `••••••4321` for other analytics staff, masked by the API (decision 2026-12-25 "WhatsApp in Analytics", specs 08, 12, 13).

**What the code said that the request did not.** Incoming messages stand in two tables, some in both, and count once by Meta's id. A `failed` row in the outbox can mean "held back on purpose". A STOP is stored as an answer. The assistant's answers are not in "sent".

**On this PC, merged with main `8cb3d0c56` (`2b75d0efa`):** unit suites shared 2169, db 3402 (9 skipped, none of this change), api 4150 (3 skipped), web 4921; typecheck and lint of the four packages; real build: its spec and the Links spec 22 of 22, the Hindi crawl of the Analytics tabs 6 of 6, 34 audit rows, JS gate equal to main's on all twelve pages (`/checkout` 178.8). What the checks found on the way: a landmark name twice and the focus lost after the last page (browser), a phone page of 22,000 px (screenshot, so tables start short), an API description left empty by `z.never()` (only the full API suite noticed).

**Not proven here:** the query plan and the numbers on the real database. To compare after the release, the lead's own reading of 25 December for 30 days: 24 messages out to 8 people, half of them to staff; 65 in from 14 numbers, 3 with an account. The screen shows the team apart, so its figures are lower by the team's share. **Before the release:** only `super_admin` may hold `customers:read_pii` in the live `role_permissions` (spec 13).

**After the independent review (same morning): SHIP, six small things done.** (1) The last "Load more" threw the reader back to the top (2,089 px on a desktop, 7,732 px on a phone); the page now stays, and the browser test measures it. (2) A message that failed is said on the row and is not "we sent"; that filter and "People reached" agree. (3) A test for contact rights that hold for one city only. (4) The mask is the house mask, the last four digits. (5) The list of people is under the limit of the admin searches, 30 a minute. (6) The leak tests look for whole numbers; four digits stand in a random id now and then. **Known, written down in spec 12 "Good to know when two numbers do not match":** six reasons for a difference, among them small numbers on days before the assistant's rows start. **With the next migration:** an index on `ticket_messages` (`channel`, `created_at`); without it that one read goes through all WhatsApp support messages, not only those of the chosen days.

**Waits for the founder:** Q-WA-PRIVACY-1 (one sentence for the privacy page; until then the list of people has a switch in Settings, Support) and **Q-WA-KEEP-1: the log of incoming messages (`webhook_events`) keeps texts and numbers with no end date**, although spec 18 says two days for the assistant's list. Not changed here.

**Release:** no migration, no order between API and web that matters: an old API answers the tab with "could not load", an old web does not show it.

## 2026-12-25, morning - fix/push-after-session-end: third review SHIP, what it leaves open (lead)

Three independent passes: FIX (a destroyed reCAPTCHA check made every later send fail), SHIP with four points, SHIP. Left open, all rare, none blocks: (1) a second tab that loads in the seconds while push is being turned on after an unfinished stop can end with "on" and no notices, until push is turned off and on; (2) a device ended from the device list while its site shows signed out and Firebase still holds the user keeps push until the next sign-in there (spec 10); (3) `notePasswordReset` runs inside the `try` of the email reset (`firebase-client.ts`), so if it ever threw, a reset that worked would be shown as failed: move it after the `try`; (4) an email changed on another device since this sign-in is not matched by the reset-link check; (5) `stopPush` and `resumeStop` could move to a module of their own to take about 0.1 KB off shopping pages (`/checkout` is at 178.8 of 180 KB).

## 2026-12-25, night - fix/push-after-session-end, second part: the site repeats a failed SMS send (builder; not pushed; no migration)

Its own commits, so it can go out or be taken back alone. A first SMS send that fails in a way that may pass is tried once more by the site after 0.7 s; the person sees an error only when that fails too (decision 2026-12-25; the closed list of codes is the table in spec 01 "One silent second try"). Limits and refusals are never repeated, `auth/error-code:-39` among them. The wrong-code message now says to use the latest code. **After the independent review:** a send that failed after the page was left no longer breaks every later one in that tab; a send belongs to its step (Back and "Change number" give it up at once; only a new send to the same number waits for it); one press never sends two SMS; both tries share one minute; when both fail, the event and the error report name both codes.

**After the deploy:** compare `auth_code_retry` with `auth_code_failed {stage: send}`; Admin → Customers → Unfinished sign-ups shows what is left (one code, the last). Same branch, own commit: "At most two a week" left the last two texts that still promised it (decision 2026-12-25). **Open:** for `-39` the screen says "Try once more", which is no help while Google limits that number.

## 2026-12-25, night - fix/push-after-session-end (builder; not pushed; no migration)

Founder: a staff notice reached a browser where they were signed out. Now every end of a sign-in stops push in that browser: the sign-out button, a sign-in the server refused, a saved sign-in that is gone, another person signing in over it, a password reset; and a page opened signed out cleans up what is left. The server ends all push devices with "Sign out of all devices", a removed staff role and a password reset, and turning push on needs a sign-in that is live at that moment (decision 2026-12-25; spec 10 "Push stops with the sign-in").

**In doubt push stays:** when another tab holds the browser's database, nobody can say who is signed in. The site session ends (as before), push is kept with a note whose it is, and the next sign-in settles it. Until then, if Firebase still holds a valid user, that person's notices arrive on a site that shows signed out (spec 10).

**After the deploy:** the founder's old browser heals the next time the site is opened there. The row in `push_devices` stays live until the next staff push fails; that is expected (`runbooks/push.md`). **Not healed:** a browser where somebody else had already signed in over the first person before this release. Nothing there says whose push it is; turning push off and on again settles it.

**The gap that remains (decided: not in this release):** "Sign out of all other devices", signing out one device, and a password change inside the account do not stop push on the devices they end, until the site is opened there. **Planned follow-up, with a migration:** `push_devices.session_id` (nullable, foreign key to `user_sessions`, partial index on live rows), so that ending a sign-in ends its own push row; the SQL is in spec 10 "Push stops with the sign-in".

**Checked on this branch (this PC, both parts together):** sign-in suite 30 of 30 (its reports case on a build with all public keys: passes), checkout suite 47 of 47, `e2e/real` 461 (one skipped on phones on purpose), JS gate green, `/checkout` 178.8 KB (main 178.5, limit 180). The two new browser cases for leaving the page and changing the number fail on the code before the review. **Found in main, not fixed:** on a build with all public keys "signing out while the browser cannot drop the sign-in" is red in about one run of five (main 3 of 20, this branch 5 of 20; 12 of 12 green on the normal build). The page tries once to empty the browser's database and gives up after 2.5 s; the "signed out" mark stays, no request carries a sign-in, and the next page load tries again. Nobody is signed in; the test expects the database to be empty at once. **Watch it:** CI does not run this suite, only the release pass does (`e2e-release.mjs`), so a red there may be this race and not the release.

## 2026-12-25, night - feat/links-report made ready to release (builder; not pushed; no migration)

Founder, about 02:30 IST: "u can ship A", "we can do B later and C most probably we wont do" (decision 2026-12-25 "Links section"; Q-LINKS-1 and Q-LINKS-2 closed). Main (`b56e725f8`) is merged in; conflicts were in docs only. Links count from 26 December. The Links tab has a line of its own in the Hindi crawl of the real build.

**On the merged code (`047562895`), real build, this PC:** checkout suite 47 of 47, `e2e/real` 455 of 456 (main's `unfinished-signups` skips one on phones on purpose), applying as a workshop 40 of 40, audit rows of the four analytics tabs 152 of 152, JS gate green (`/checkout` 178.5, table in spec 16).

**Second independent review (same night): SHIP, four small things done.** (1) A phone number split by a dash, a dot or an underscore (`98765-43210`) is no link tag any more: one pattern for the browser, the API and the report's SQL (`PHONE_IN_TAG`). (2) The browser test of the order event hears every tab; before, the second tab was never heard. (3) Spec 12 says what shifts in the other numbers from the release day, what of a named link can be faked and what the screen leaves out. (4) The report's order total names every city, so it can use the index on city and time; no migration. Checkout, landing link, Links tab and workshop application ran again after that, all green.

**Release:** one push. `release.sh` switches the API first and the website after it, so the new event is never dropped on the way in; a rollback also goes API first, so until the website follows, goals and bookings that came through a link are dropped and the Links tab says it could not load. No migration, no new setting. **Release condition: the deploy is live before 2026-12-26 00:00 IST.** Later: move `LINKS_COUNTED_FROM` to the day after it, with `apps/web/test/admin-links.test.ts:106`, spec 12, `questions-for-user.md` and the decision of 2026-12-25.

## 2026-12-24, late night - fix/code-attempts-followups (builder; not pushed; no migration)

Four should-fixes of the independent review of `cc2689a12` (decision 2026-12-24 "Lighter sign-up", last point): no words of a stranger on the staff screen; a signed-in customer's number is masked before the email is saved; 200 reports an hour for everybody and 15 for one line, with an ops alert every six hours; limit keys made with the keyring, also for the reset email. The privacy sentence names everything that is kept (Q-CODES-1, new wording). The masked line says what is true.

**Known:** when the SMS code's proof is refused, the Cloudflare check starts only when the button is pressed. So staff who reset their password by phone wait longer than before (it used to start while they typed); customers whose form stood open for more than nine minutes too. The list looks through all sessions for the few accounts nothing else speaks for, because the index on `user_sessions` holds live ones only: fine at this size, a full index on `user_id` belongs in the next migration. **Not changed, for a later pass:** the other limits per address count single IPv6 addresses (`networkKey` is ready for them); seven other limits still use a plain hash of a phone number or an email as their key (`business-applications.ts`, `partner-onboarding.ts`, `shop-tools.ts`, `support-guest.ts`, `wa-optout.ts`, `whatsapp-autoreply.ts`; `delivery.ts` for an email).

## 2026-12-24, night - feat/lighter-signup (builder; not pushed; **migration 0182, apply by hand BEFORE the deploy**)

Three founder decisions after the lost customer (decision 2026-12-24 "Lighter sign-up"). (1) No Cloudflare check at the end of sign-up or of a reset by phone: the session of the SMS code vouches (spec 01). (2) The password is typed once, with the eye, at sign-up and in both resets. (3) Who asked for a code is kept for 30 days (`auth_code_attempts`): the browser reports each step, the sign-in finishes it, Admin → Customers → Unfinished sign-ups shows who to call, with one mark per number. Privacy page: one new sentence (Q-CODES-1). Security review of the branch: numbers of finished accounts are masked, "confirmed" is bound to the token's own number.

**Order:** migration 0182, then API and web in any order: a new web on the old API falls back to the Cloudflare check, an old web on the new API works as before. **After the deploy:** if a privacy page was published in Admin → Content → Policy pages, the new sentence has to be typed there (a published page replaces the built-in text). **Follow-ups:** a WhatsApp message to staff when a sign-up fails; the retry of a reset with `phoneToken` can never earn the "fresh session" escape on real tokens (the session after a password change is a `password` one, which the verifier refuses), older than this branch.

## 2026-12-24, evening - fix/signup-never-stuck (builder; not pushed; no migration)

Hotfix for the lost customer (17:02 to 17:05). Cause: the browser's database did not take Firebase's sign-in within 2.5 s and the SDK called that a failed sign-in; proven in a browser with the real SDK, the holder on that phone unknown. Now such a sign-in is kept in `localStorage`; the name, language and offers go to the API before the password is linked; the API stores the email with the first right password; whatever still fails leads to "Sign in" with the number filled in. Every failed step is recorded with its reason and reported to Sentry. Code step: "Didn't get the code?", and support number and WhatsApp after the second resend. "At most two a week." left the sign-up box. From the founder's own sign-in at 19:41: a silent bot check gets a visible one after 5 s, a refused SMS keeps its code, the eye of the password field stays inside the field. Decision and spec 01, both 2026-12-24; browser suite `e2e/sign-up-never-stuck.api.ts` in the release pass. **After the deploy:** watch Sentry for `SignInStepFailed`. **His account** has no name and no email in our row: once he signs in with his number and password the email is stored; the name is still asked nowhere. **Next (founder):** a simpler sign-up, with its own brief.

Known and left: (1) a tab of the old build cannot see a copy the new one keeps; and after a rollback never release again with the same key prefix `mechdost-auth-copy:`, or an old copy would come back to life. (2) Requests to our API give up after 20 s and are sent once more, so one that was only slow may be processed twice (sign-in, profile read). (3) The "Your account is ready" way out sends no verification email; the account page offers "Send the link again". (4) Sentry takes 10 reports per page load, shared by all kinds, and `password api/TURNSTILE_FAILED` is reported even when the second try heals it. (5) A signed-in person who loads a page while the database is held is told they were signed out.

## 2026-12-24 - feat/links-report (builder; not pushed; no migration)

Founder: "in the admin we need a section for tracking the utm links too". Size A of three: **Admin → Analytics → Links**, what each poster, QR code, Instagram link and tagged message of ours brought: visits, visitors, sign-ups, real orders and their value, applications, bulk price requests, bookings, roadside. `GET /v1/admin/analytics/links`, access like Growth. Fixed under it: (1) a new visitor's link was lost when they pressed "Allow analytics"; it waits in memory now and the page view goes out once. (2) Two things were kept on every visitor's device before any answer: the demo's event log and the link's tags in the key of a list's scroll position. (3) Online orders send `purchase_submitted` once the API says paid; ordering and paying are unchanged. Spec 12 "Links report", spec 08, decision 2026-12-24. **Deploy:** the API no later than the website (one new event and new props; an older API drops them). Set `LINKS_COUNTED_FROM` (`packages/shared/src/tracked-links.ts`) to the day after the release: 26 December, set on 2026-12-25 (entry above). **Visible elsewhere from that day (completed 2026-12-25):** visitors, new visitors, sessions and page views rise in Overview, Audience and Growth (a landing page used to be dropped, now it is sent on Allow), fewer of them "direct"; the bounce rate probably rises; Growth's sign-up conversion falls; its orders and "Checkout time" include online orders. More is counted, nothing else changed (spec 12). **Independent review (same day): FIX, done on the branch.** Somebody who had refused analytics was still remembered in memory and sent after a later Allow; the scroll-position key kept ad click ids and could damage a search; the API accepted phone-like tags; the two notes on the screen were not complete; a date changed on the Links tab loaded the Overview report unseen. **Known, left:** invented tags can fill the forty unknown rows, and visits, visitors and sign-ups of a named link can be faked with its tags, orders and goals not (spec 12); the review's notes 7, 10 and 12 (their text is with the lead). **Run on the real build on 2026-12-25** (entry above): `e2e/real/landing-link.api.ts` and `admin-links.api.ts`. Q-LINKS-1 answered on 2026-12-25: this ships. **Open:** Q-LINKS-3 (poster 4's name, before printing), Q-LINKS-4, Q-LINKS-5; Q-WA-UTM-1 closed.

## 2026-12-24, afternoon - brand kit round 2, links section mapped, stage 2 reviewed (lead; docs only, nothing shipped)

**QR designs, round 2** (`docs/design/brand-kit-2026-12-24`, main checkout, not committed; READ-ME.txt in it). The founder asked for "cooler and better" QR designs. A research run on scanning (`source/qr-brief.json`) overruled parts of round 1: the whole code is one navy, orange only round the code and in the logo; corner squares stay squares with soft corners; the logo plate is 7 x 7 modules at most; white edge 5 modules; the smallest printed square 0.7 mm. Now 10 looks and 11 cards, numbered 1 to 21 on `qr-styled/all-designs.png` (the sheet with 15 is void). All 21 and the ten plain codes were read back by four readers under 19 conditions. That proves little (round 1 passed too): a printed sample on four real phones comes before any print run (Q-QR-4). Two faults found by looking instead of trusting: the four print PDFs filled a third of their page (rebuilt: exact cut size, colour 3 mm past the cut line, cut marks; measured by rendering them), and the first plain code with the logo had a 9-module plate (now 7). Decision "Printed QR codes" below in `decisions.md`; `design-system.md` "QR codes".

**Links section in admin** (founder: "in the admin we need a section for tracking the utm links too"). A mapping run found that today no screen shows a campaign name, and two collection faults: a new visitor who lands on a tagged link and then presses "Allow analytics" is stored as direct, and orders paid online carry no link. So "scans show up as source qr", as the lead had told him, was too rosy; corrected to him the same day. Sizes A (report + the two fixes), B (plus a list of named links) and C (plus own short links) are asked as Q-LINKS-1 and Q-LINKS-2. Size A is being built on `feat/links-report` because every size contains it. **It is not pushed before he picks.** Nothing with a QR is printed in number before that either: a short link gives a simpler code.

**Demo removal stage 2** (`chore/demo-removal-2`): independent review, four lenses, each finding checked by a second agent. One must-fix that is a step, not code: the new blocking browser job has never run on GitHub, so the branch's CI runs once before the merge. About thirty should-fixes went back to the builder (timeouts that can turn a release red for no reason, proofs in the Hindi crawl that stand in the page frame, the text-group guard, wording about the JS override, stale lines in runbooks).

**Corrected on this page:** `now.md` still named `298a2a4c2` as live after the `e9391f978` release.

## 2026-12-24 - chore/demo-removal-2 (builder; not pushed; no migration)

Demo mode removal, stage 2 of 10, parts (b) to (e): the checks moved to the build customers get, nothing deleted, nothing changes for customers. (e) a production build without `NEXT_PUBLIC_DATA_MODE` / `NEXT_PUBLIC_AUTH_MODE` stops, `build:demo` asks for the demo by name. (d) the JS budget blocks on the real build in `web-real-mode` (highest `/checkout`, 178.5), the demo table prints; way past it for security updates in deploy.md § 4.5. (c) `playwright.real.config.ts` blocks in the new job `e2e-real` (two shards); `demo-flows` split into four files. (b) Hindi crawl of the real build, 185 openings, in the same job. **Found by the crawl:** the booking form on a workshop's page showed text names (`areaSearch.hint`, `vehiclePicker.make`) in both languages; three maps spoke English on `/hi`. Both are fixed on main (a7c532abd, e9391f978; entry below). The guard over text groups now checks every `<ClientMessages>` on its own (`test/helpers/message-providers.ts`); it finds nothing else on main. **Review round (same day, afternoon):** the gate weighs only real measurements, never hangs and is built with source maps like the customers' image; a stalled package server is waited out; `e2e-audit` cannot stop a release; the website image takes only `api` and `firebase`; the crawl trusts no word of the frame, opens the states it names and hears missing texts; the texts guard reads more forms and is tested on made-up pages. **Two small bugs found, not fixed here (the branch changes nothing for customers):** (1) on `/hi` a shared post (`/hi/ustaad/s/…`) shows a signed-out visitor the network's door instead of the card "sign in to see this post": `public-switch.tsx` compares the address with `/hi` in front (`canonicalPath`; `stripLocale` is right); its line in the crawl goes red once it is fixed and says what it wants then. (2) Admin → Roadside says "no request is waiting for a mechanic" while the list is loading or has failed. **Next:** stage 2 (a), move the live code out of `src/demo` (plan § 2), then stage 3. Open: Q-DEMO-1, Q-DEMO-2 (now only the 40 heavy pages).

## 2026-12-24 - Instagram playbook for @mech.dost (docs only)

Owner: make the new Instagram account grow, ₹0, own posts with AI, Hindi and Hinglish. Done: research and claim rules in `docs/research/instagram-marketing-2026-12.md`; the playbook `docs/marketing/instagram-playbook.html` with 32 written posts (2026-12-28 to 2027-01-26), profile texts, tools, routine and replies. No code change; the site's Instagram link is a teammate's task. **Found:** no workshop is public (0 for 492001 and 492099), so no post promises workshop booking; roadside posts wait for operations to confirm a mechanic. Posting: Buffer first, Metricool as the fallback, both added to the owner's local Claude Code config and waiting for sign-in; every batch needs the owner's yes. Next: the owner signs in to both, sets up the profile and makes the first nine posts; then one test carousel. **2026-12-25:** five finished Reels made for the playbook (battery, tyre, bike, fog, dashboard lights; 1080x1920, own music), with covers and captions, kept outside the repo in the owner's `~/Downloads/mechdost/new-reels`; nothing posted yet. **2026-12-26:** the owner liked only the dashboard lights Reel (made again faster, with a public-domain track); the others do not promote the website enough, so the next Reels show mechdost.com in use. **2026-12-26, evening:** the scripts that make the Reels are in `tools/reels` (README there; not part of the website build, keys only in the ignored `.env.reels`). They show real screens of mechdost.com with products in stock (search, product, price, cart) between AI scenes (Higgsfield, the owner's limit is $10 in total) with licensed music (Mixkit, FreePD). Six are finished for 28 December to 4 January: car battery, engine oil, Billu Mechanic (a cat, for people without a vehicle), how to order, shampoo, chain lube; the media stays outside git. The tyres checked that day were out of stock or without a fixed price, so there is no tyre Reel. Two talking Billu Reels are finished too (customer, interview; 2 and 5 January): Sarvam voices, lip sync with Happy Wan, each phrase put on the mouth by `tools/reels/make.cjs`. About $9.32 of the $10 is used.

## 2026-12-24 - fix/workshop-form-texts (lead; no migration)

Two bug classes the Hindi crawl of the real build found (stage 2 of the demo removal, `docs/plans/demo-mode-removal.md`), fixed ahead of that branch. (1) The booking form on a workshop's page showed the names of its texts (`areaSearch.hint`, `vehiclePicker.make`) in both languages: the real-data `ClientMessages` in `workshop-profile-api.tsx` lacked `areaSearch` and `vehiclePicker` (vehicle fields since 2026-12-01, PIN field since 2026-12-13). No customer saw it: both approved workshops are unpublished, so no workshop page is public yet. The same gap on the Mechanic Network home: the feed's provider lacked `ustaad.staff` (staff saw `ustaad.staff.open` in the post menu). (2) Three maps spoke English on `/hi`: the address form's map, a mechanic's garage pin and, for screen readers, the partner location map. One helper `mapLibreTexts` in `lib/map-ui.ts` now gives every map all its texts. Why the guard missed it: `client-messages-coverage.test.ts` pools the namespace lists of a whole page, so the demo provider's list hid the gap in the real-data one; a per-provider check is the follow-up. Independent review: SHIP. Checks: web typecheck, full web lint, the coverage guard and `demo-mode-shrinks`.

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

# Progress ledger — read this first after any context compaction

- **NOW:** read `docs/now.md` first. It says what is live, what is in flight and what waits on the founder.
- New entries go at the very top of this file, above everything else.
- This file keeps the entries from 2026-12-11 on. Older ones, unchanged: `docs/progress/2026-12-early.md` (1 to 10 December), `docs/progress/2026-11.md` (November, with the old sections "Current status" and "Completed log"), `docs/progress-archive.md` (31 October to 4 November).
- A heading says "not pushed" when its builder wrote it before the release. "(on main since)" was added on 2026-12-24 where the commits are on `origin/main`.

## 2026-12-23 - feat/review-request (builder; not pushed; migration 0178, apply by hand BEFORE the deploy) (on main since)

Growth item 10. One review request per delivered order or paid booking (bell the next day, at most one email on day 5 if ignored, then never), and honest counts ("N orders delivered in Raipur this month" from 20, "Bought by N customers" from 10, averages from 3 reviews). The day-0 delivered and completed messages no longer ask for a review. Specs 02, 06, 10, 12; decision 2026-12-23; Q-REVIEW-1..3, Q-PROOF-1. Fix round after the independent review: problems reported without a code, WhatsApp requests, one order per week, Alerts page for partner and staff accounts, nothing depends on 0178 any more (without it nobody is asked). Q-PROOF-2, Q-REVIEW-4 added. After the deploy: check for admin overrides of the delivered and completed texts.

## 2026-12-23 - deps/next-16.5 (builder; not pushed) (on main since)

`next` 16.4.6 → 16.5.3 and `next-intl` 4.16.3 → 4.17.4 (9 advisories closed), after cutting code every page carried: `/shop` 179.7 → 175.0, order page 179.6 → 174.4, then 177.0 and 176.1 with the bumps; highest page 177.2 (`/checkout`), budget 180 unchanged. No feature, text or look changed. `proxy.ts`: the sign-in nonce follows the page really served; misspelled `/admin` addresses are 404 for staff too. Spec 16 "Code of every page", security doc "Next.js 16.5.3 and next-intl 4.17.4", decision 2026-12-23. Checks: web vitest 4,576 and shared growth 157 pass; budget script exits 0; browser suites admin-hidden + shell 74, demo-flows 47, hindi-coverage 20, admin-stuck 4, sign-in 3, product-page 23, wishlist-heart-api 56, all pass; old and new standalone servers compared over 49 requests; standalone start with a dummy Sentry address.

Open before the push: lint of the whole web package (only the changed files were linted); the Linux image was not built (after the deploy check that one `/_next/image` address answers AVIF or WebP). Next for the budget if it is needed: the seeded demo accounts in the session module (about 1 KB on every page).

## 2026-12-22 - fix/sign-in-dead-ends (builder; not pushed) (on main since)

- No dead end when a sign-in cannot finish (back to sign in; "Resend code" opens after a refused staff code; device key dropped without a site session). Browser test `e2e/sign-in-dead-ends.api.ts` (`playwright.sign-in.config.ts`, needs the Turnstile-keyed `.next-api`), part of the release pass.

## 2026-12-22 - fix/wa-badge-template (builder; not pushed) (on main since)

- Meta refused `staff_ustaad_verification` (`INCORRECT_CATEGORY`, en + hi). Same event, new name `staff_ustaad_badge_request` and the badge wording the founder approved; old name retired. No migration. Lead submits, then `--status --save` and switches the event on. Decision 2026-12-22 (Mechanic Network staff alerts), runbook whatsapp-templates.

## 2026-12-22 - fix/account-switch-followup (builder; not pushed) (on main since)

- Release 2 follow-ups on the account switch: no leave prompt on a hidden page; a Firebase/site mismatch asks to sign in instead of a skeleton; B signing in over A takes none of A's browser data, and a sign-in that cannot finish signs Firebase out; the console gives way to 404 when a late answer removes the role. `admin-stuck.api.ts` needs a build with `STATE_AUDIT_TURNSTILE_KEY` (the release pass now gives it and runs the spec); all six real-sign-in suites passed.

## 2026-12-22 - fix/hindi-product-shift (builder; not pushed) (on main since)

CI's Hindi product page shift (0.1327): the privacy card re-wrapped when the Hindi web font replaced the device's font, on every `/hi` page of a first visit (live 0.13 at 412 px). Fixed with width-matched stand-ins in CSS (`hindi-font.css`); slow-font test at 360, 390, 412 px. Open: iPhone, Mac and Samsung fonts not measured; early request of a 73 KB font on `/hi` only (tried, not shipped). Spec 16 "Hindi font without a jump", decision 2026-12-22.

## 2026-12-22 - deps/2026-12-22 (builder; not pushed) (on main since)

Dependabot review (founder: merge if no vulnerability and nothing breaks). #29: 27 of 29 bumps taken; held `next` 16.4.6 for the JS budget (16.5.3 alone put `/shop` at 181.8 KB), `next-intl` pinned to 4.16.3 (security fix; `use-intl` stays 4.15.1); lockfile re-resolved from main's. Lint fix (`delete-test-accounts.ts` cast). #25 closed in favour of `@types/node` 24.19.5 + Dependabot ignore `>=25`. #23 safe as is. JS max 179.4 KB (`/shop`; main 179.3). The 5 state-audit core failures are the same on main (report-only). `pnpm audit --prod` unchanged: 18 transitive findings (websocket-driver, cross-spawn, semver...), low exposure, refresh queued (security-vulnerabilities.md). Decision 2026-12-22 "Dependabot batch". Gates at 03934336f: prettier, typecheck 4/4, lint 4/4 (0 warnings), vitest shared 2057 + web 4389 pass; db run stopped at 16:52 (PC shutdown) with 1 failure, `vehicle-catalogue.test.ts` "every seeded model is served…" after 1,186 s (machine under load; pglite 0.6.3 is in this batch, so rerun db + api vitest before merging). JS measured at 8cc2d13d1, not after the lint-fix commit.

Fix round after the independent review (evening): `next-intl` 4.16.3 (GHSA-xg96: 14 KB `Accept-Language`, 490 → 15 ms), paid AI calls never resent or refunded once they may be billed, advisory claims corrected and the repository-advisory check added to the procedure, standalone web start with a dummy Sentry DSN checked. JS re-measured on this tree: `/shop` 179.4 KB. Lead: `vehicle-catalogue.test.ts` passes alone (17/17); full suites run on the merged tree. Follow-up (f8af455d6, reworked in the next commit after review; both for release 2): on a provider failure products are shown only for a message that is clearly shopping (`shopping.ts`, positive word check), everything else gets the support number, a breakdown or puncture the roadside answer; no ticket, no pause; third commit (release 2, on top of release 1): wider shopping words, budget, roadside copy stays "mechanic or workshop" (founder; no reseed needed); token counting always refunded; a 504 or `timeout_error` not resent. Open: next 16.5.3 + JS cut, hono 4.13.28 from 2026-12-25, vite 8.3.7, long `Accept-Language` in Caddy.

## 2026-12-22 - fix/account-switch-privacy (builder; not pushed) (on main since)

- On top of chore/e2e-revival. After another account signs in the page is hidden until the reload; per-account screens restart; the wishlist checks the Firebase uid against the site session (old sessions confirmed by number). The release pass's red wishlist test is green. Decision 2026-12-22.

## 2026-12-22 - chore/e2e-revival (builder; not pushed) (on main since)

- **(Fixed on fix/account-switch-privacy) One release-pass test was red on purpose (real bug):** `wishlist-heart-api` "A's list is never drawn after B signs in from another tab": with B a real account, A's product stays on screen for about 60 frames after the tab hears of the switch. Fix planned on `fix/account-switch-privacy` (not started). Review fixes applied: own output folders for the wishlist and workshop-apply runs, demo mode forced and build mode checked, ports re-checked per suite, stronger audit and consent counts, demo feed-post save listed in Saved.

- Founder: "run them before each release" for the ~57 browser spec files CI never ran. All run now: `node apps/web/scripts/e2e-release.mjs` (before the release push; deploy.md § 4.4, ui-testing.md § 7) or the manual workflow `e2e-full`. About 25 files were stale against approved screens and were updated to assert behaviour; none retired. App fixes: demo Save-tick switch (`lib/motion.ts`), sample-data Mechanic Network send (`correctForSend`). Open: the demo Saved list does not show saved feed posts (known gap, noted in `ustaad-d.spec.ts`). Decision 2026-12-22 in decisions.md.
- Checked 2026-12-22: full pass of both halves, red tests re-run green on a quieter PC, then the edited files a second time (455 passed, 3 compare-table hydration races fixed and re-run 16/16). Watch: `wishlist-heart-api` "A's list is never drawn after B signs in" failed once in 14 runs under load (one frame); package.json alias `e2e:release` not added (dependency branch owns the file).

## 2026-12-22 - feat/admin-hidden (builder; not pushed) (on main since)

Founder: `/admin` must look like it does not exist to non-staff. Every `/admin` address is the ordinary 404 without the staff hint cookie `md-staff` (a hint, never an authorization boundary); console section names removed from the HTML of public pages and `/admin` from `robots.txt`; a "Sign in" line on every 404 brings staff from alert links to the right page. Decision 2026-12-22, spec 13 table. No migration, no template change. Open: `/partner` still answers 200 with a guard card (out of scope).

Review fixes (same day): an ended staff session needs one sign-in, not two (`noteStaffSignIn`); the 404's "Sign in" line also shows in a signed-in browser (role granted since); hint written again on every load (Safari); `/%61dmin` hidden too; no console prefetch without the hint; the admin's own console titles only in the staff answer; Caddy removes `X-Middleware-Rewrite`; `e2e/admin-hidden.spec.ts` blocks in CI.

**Console stuck on its skeleton, resolved (2026-12-22 evening):** with real sign-in, a `GET /v1/me` or sign-in service that never answers kept staff on an empty console for good (main has the same wait in `PortalGuard`). Now 8 seconds at most, and right after a sign-in nothing is asked again (`staff-session.ts`, `use-admin-permissions.ts`; browser test `e2e/admin-stuck.api.ts` on the `.next-api` build, red before, green after). The demo e2e failures of 16:31 were not this (the demo never asks the API) and did not come back.

## 2026-12-22 - feat: Mechanic Network staff WhatsApp alerts (builder; not pushed; migration 0176, apply by hand before deploy) (on main since)

Founder: staff WhatsApp for verification requests, appeals and held posts (not reported posts). Held post: Publish / Remove buttons through `actOnUstaadReport` (Publish refused for posts with media); verification + appeal: bell + WhatsApp with an "Open to review" link. Templates `staff_ustaad_held_post`, `staff_ustaad_verification`, `staff_ustaad_appeal` catalogued; wording and submission approved by the founder, the lead submits after the review. Review links go through `/login?next=…` (needs `feat/admin-hidden` live for the automatic forward). Switches `notifications.staff_wa_ustaad_*` default on. Decision 2026-12-22; specs 10, 13, 23; runbook whatsapp-templates.

Later commits, same branch (not pushed): review links through sign-in; new rejection wording; **photo version of the held-post alert** (`staff_ustaad_held_post_photo`) and the fixes from the review of 4ba207872 (edit of a held post makes old taps stale, bells clear for everyone, stricter masking, a tap always gets an answer). Migration **0177** as well as 0176, both by hand before deploy. Second review and two security findings fixed (Publish only when the caught words are readable in the alert, hold signals from the screen itself, allow-list for Publish, neutral `[number]`, scam holds survive a delete, 3 alerts / 10 minutes, privacy line; photo version asleep). Next: lead submits 4 templates (not the photo one), then live check on a staff phone. Decision 2026-12-22 "held-post alert shows the photo".

Second commit: rejected seller / workshop / mechanic applicants also get WhatsApp `partner_application_rejected` + bell (reason words from the code, never the note; "Apply again" button), founder "Yes, WhatsApp on rejection". Not submitted (same question). Specs 07, 10; decision 2026-12-22.

## 2026-12-22 - chore/test-cleanup (builder; not pushed) (on main since)

Founder approved the test audit ("Yes, do all of it"). Branch `chore/test-cleanup` from `origin/main`, one commit per step: (1) `pnpm test:affected` local gate (`scripts/test-affected.mjs`; CLAUDE.md, website-testing `commands.md`); (2) web: UI-pinning tests rewritten to rendered behaviour (`ustaad-card-parts.test.ts`, real redirects), 29 brittle files deleted (table in `docs/qa/test-audit-2026-12-22.md`), `ustaad-shell.spec.ts` date read from `en.json`; (3) 44 small api/db test files merged into 11; (4) slow tests faster (`auth-signin-speed` virtual clock, `auth-password-catchup`, `zero-downtime-deploy`). Decision entry 2026-12-22 in `docs/decisions.md`; open questions in `docs/questions-for-user.md`. Left alone: the 3 `Desktop/autoparts` plan tests, shared-PGlite spike (unsafe, see decision).

## 2026-12-21 - perf/budget-headroom (builder; not pushed) (on main since)

- r7 failed the CI JS gate (product pages and `/cart` 180.0; the release itself added ~0.1 KB, pages were already at 179.5-179.9). Cuts: demo `LocalReviews`, Hindi product text (`localize-product.ts`), cart demo catalogue, customer-blocks read split. Local after: max 179.3 (`/shop`, orders), product 177.6, cart 174.7, workshops 175.9. Spec 16 "Budget headroom (2026-12-21)". Vitest all pass, tsc/eslint/prettier clean.

## 2026-12-21 - feat/partner-pin-entry (builder, not pushed; migration 0175, apply by hand before deploy) (on main since)

Second commit: "Areas you serve" chips on the shop, workshop and mechanic applications (`service_pincodes`, up to 30 Chhattisgarh PINs, shown to staff). Also fixed: applications with a Chhattisgarh PIN not in `pincodes` 404'd in admin review and WhatsApp staff buttons.

### First commit

Partners type their own PIN: mechanic form select replaced by the PIN-or-area input, workshop application field likewise; shop application already used it; server accepts any Chhattisgarh PIN for shop, workshop, mechanic and Mechanic Network workshop applications (`PINCODE_OUTSIDE_REGION` otherwise). Decision entry added.

## 2026-12-21 05:50 - night wrap-up (PC shuts down 06:14)

LIVE overnight: 0c6f5de8e (00:39), bc76c35d0 (01:41), 1757c1a20 (03:13), 32d6f4298 (04:15); 0 errors since. Held: release 5 = this branch `release/2026-12-21-r5` (engagement follow-ups, no migration), gates not run (low memory) — run gates + review + push first thing. Open for the founder: Shourya 24 h to the outer PINs (493111, 493221, 492101, 492002, 492018, 492003); which growth items next (6, 8, 10 built; #4 later) and the UI-study top 5; cart reminders only with marketing consent (Q-ENGAGE-1); privacy policy should list Sarvam AI (voice to text); area map while Workshops is empty; WhatsApp templates cart_saved / price_drop_alert / back_in_stock_alert not submitted; account_ready_photo pending at Meta. Speak to type is ON (founder: "turn on all the sarvam stuff").

## 2026-12-21 - perf/pagespeed-safe (builder; not pushed) (on main since)

- PageSpeed fixes: hero fetchPriority high, cart/sign-in/consent links prefetch on intent (home post-load JS -50 KB), zod jitless head script (no CSP eval error). Skipped (reasons in decisions.md): legacy JS (Next polyfill-module), inlineCss, header-shrink animation. Not pushed; lead merges.

## 2026-12-21 - feat/push-soft-ask (builder; not pushed) (on main since)

- Added the 4th, general (engagement) moment and title-focus (no ring on open); research `docs/research/push-optin-timing.md`; settings `notifications.push_softask_general_min_pages/min_seconds`.
- Founder: notifications "like a prompt … attractive so users mostly accept it". Built the **soft-ask bottom sheet** (spec 10 "Notification soft-ask sheet", decisions 2026-12-21): mock lock-screen preview, 3 dot benefits, Allow / Not now, only Allow calls the browser prompt; value moments (order `?new=1`, service `?new=1`, once on Account), never guests/first visit/with another prompt/denied; iOS Add-to-Home-Screen variant; 14-day snooze, 2nd "Not now" rests 90 days (device-side, no migration); settings `notifications.push_softask_enabled` / `push_softask_max_dismiss`; analytics `push_softask_*`, `push_permission_result`; EN + HI. No migration, no seed. Replaces the inline card on Account → Overview only.

## 2026-12-21 - fix/ssr-rate-limit (builder; not pushed) - incident fix (on main since)

- Trusted website-server bucket: `x-mechdost-ssr` header from `apps/web/src/lib/ssr-api.ts` (all 10 server fetchers), API `api-rate-limit` (GET/HEAD only) skips guest/flood for it and counts `api_ssr:web`; per-IP route limits relaxed only on opt-in public read routes (`allowSsr`) (`api.ssr_per_minute`, default 6000, admin setting + EN/HI labels); `SSR_API_SECRET` in config, compose (web), `.env.example`, `deploy/env.server.example`; retry once on 429 (250-400 ms); watchdog: 429 = BUSY, never a failure or heal, one warning after 6 busy rounds, no secret in the watchdog; Caddy log drops the header; `server-only` on the SSR modules.
- **Lead must set `SSR_API_SECRET` (`openssl rand -hex 24`) in `/opt/mechdost/.env` BEFORE deploying; (not needed in the watchdog env).** Docs: decisions 2026-12-21, spec 13, deploy 3.5, monitoring.

## 2026-12-21 04:00 - release 4 (cart reminders, price-drop and back-in-stock alerts, weekly engagement budget)

Release 3 (1757c1a20, PIN delivery check + shop filters + review fixes + workshops "joining soon" + PIN-field T button) LIVE 03:13 IST, checked at 390 px (492001: within 24 hours, free delivery, total; generic line hidden; T button inside the field). `workshops.example_preview` OFF (audited). `ustaad.media.dictation` ON (audited). Release 4: **migration 0173 applied by hand** 03:55 (167 migrations; engagement_sends + price_alert_subscriptions RLS on; consents/notif_pref CHECKs widened and validated). Cart reminders are promotional on every channel (marketing consent + promotions switch), queued as Q-ENGAGE-1 item 6 for the founder (his brief said default on for bell/push/email). WhatsApp templates cart_saved / price_drop_alert / back_in_stock_alert NOT submitted. Follow-ups on fix/engagement-followups (agent): claim only when a channel queued, starvation, 60 s budget, lighter row lock, List-Unsubscribe. CI note for the morning: e2e-audit's state audit and Playwright steps run without API_UI_PREVIEW (mixed build).

- 2026-12-21 fix/engagement-followups (builder, not pushed, no migration): review findings of release 4 fixed: no spent step without a message, no starvation, 60 s budget, FOR NO KEY UPDATE, List-Unsubscribe header.

## 2026-12-21 - feat/cart-reminder-price-alerts (builder; not pushed) (on main since)

- Growth 6 and 8 built (founder 2026-12-21): cart reminders (bell/push 3 h, email else WhatsApp 24 h, max 2 per cart, quiet hours, stop on order/empty/opt-out), price-drop and back-in-stock alerts (product-page link, `/alerts/new`, Account → Alerts, consent purpose `price_alerts`), one shared fatigue budget (3 per week, `repo/engagement.ts`). Worker timer `engagement` (10 min). Spec 10, 12, decisions 2026-12-21, whatsapp-templates runbook, Q-ENGAGE-1.
- **Migration 0173_cart_reminder_price_alerts: lead applies by hand before the deploy** (two new tables, index on carts, two CHECK lists widened). 11 new settings (`notifications.*`, all global; WhatsApp cart step OFF). Three new email templates and three WhatsApp templates (`cart_saved` MARKETING, `price_drop_alert`, `back_in_stock_alert`; NOT submitted to Meta).
- **Security-review fix (2026-12-21):** cart reminders are promotional: `cart.reminder` is category `promotional` (marketing consent, promotional switch, weekly promo cap in `queueNotice`), `queueEmail` refuses any promotional template without `promotionsAllowed`, the sweep filters on the consent; price/stock alerts need only the `price_alerts` purpose (re-checked in the send transaction). Tests per branch in `cart-reminders.test.ts` and `price-alerts.test.ts`.
- Next: lead merges with the next release; submit the WhatsApp templates when decided; consider the signed one-click email unsubscribe.

## 2026-12-21 01:30 - release 2 (one analytics range, Speak to type on Sarvam, utility picture welcome, sign-up offers opt-in, WhatsApp prompts)

Release 1 (0c6f5de8e) LIVE 00:39 IST: service icons in the sprite style, shine on the visible booking buttons, delivery within 24 hours, support hours 9-9 every day, voice card names Sarvam; `garage_ai.voice_card_enabled` switched on (audited, version 1); server env has Sarvam + `GARAGE_AI_ENABLED=true`. Release 2 merges fix/analytics-one-range, feat/ustaad-dictation-sarvam, feat/wa-welcome-utility-optin; migration **0172_whatsapp_prompt_state applied by hand** 01:30 (166 migrations). `account_ready_photo` en + hi submitted to Meta 00:3x as UTILITY (pending). Speak to type stays OFF until the founder turns on `ustaad.media.dictation`. Held for the next release: feat/pin-delivery-filters (agent building). Research added: docs/research/ecommerce-ux-rules.md, ecommerce-ui-design-rules.md, growth-conversion-loops.md. Founder picks: growth 6, 8, 10 (+ small 1, 7 gaps) to build; #4 remind later; UI study top 5 to present in the morning.

## 2026-12-21 - feat/pin-delivery-filters (builder; not pushed) (on main since)

- Founder decision from the e-commerce UX research: (2) **delivery date and total cost before checkout** and (3) **better shop filters**. Built on the checkout quote (no new endpoint): product page and cart "Deliver to [PIN] · Change" (date in words from the server's IST day, charge or Free delivery, total, COD, UPI; not serviceable gives Ask us on WhatsApp; honest no-date when the data has none; only a served PIN is remembered). Shop: brand (multi), price range, in stock in a native-dialog sheet, chips with remove links, URL `brand`/`min`/`max`/`stock`, API `brands`/`price_min`/`price_max`, `facets.brands`. Specs 02, 03, 12, 15, 16 and decisions 2026-12-21 updated; PENDING row 35 (spec filters skipped, data not structured); state-model views API-SHOP-REFINE, API-PRODUCT-DELIVERY, API-CART-DELIVERY. No migration.
- **JS (KB gz, `scripts/measure-js.mjs`, production build with `API_UI_PREVIEW=1` so the buttons are in the page; before to after):** `/` 177.1 to 177.1, `/shop` 179.5 to 179.9, `/shop?brand=...` 179.9, `/hi/shop` 179.9, product page 179.2 to 179.6, `/cart` 179.3 to 179.8, `/checkout` 179.0 to 179.0 (gate 180; later chunks: delivery panel and filter dialog).
- **Review fixes on `fix/r3-review` (2026-12-21):** CI budget now measures the `API_UI_PREVIEW=1` build; generic delivery line hidden while the check answers; quote fetched on view and kept 60 s; `price_min > price_max` is 400; catalogue cursor fingerprint. JS (KB gz, preview build): `/shop` 179.54, product 179.66, `/cart` 179.86, `/` 177.1, `/checkout` 179.0, `/workshops` 179.3. Details: decisions 2026-12-21 PIN entry.
- **Lead to do:** rebase is done onto `0c6f5de8e`; run the full CI; nothing to apply by hand (no migration, no seed). Queue for the founder: prefill the PIN from the default address (not built), "Show N products" live count (label is "Show products"), spec filters.

## 2026-12-20 night - Sarvam on, delivery 1 day in all Raipur PINs, advisor pass

Sarvam key in server + local env (`GARAGE_STT_PROVIDER=sarvam`, `GARAGE_AI_ENABLED=true`, live at the next deploy; then flip `garage_ai.voice_card_enabled`). Voice card intro names Sarvam. 16 Raipur PINs moved to 1-day lead (audited). In flight: `fix/service-icons-sprite` (done), `fix/book-shine` (done, this branch), `fix/delivery-support-wording`, `feat/ustaad-dictation-sarvam`, `fix/analytics-one-range` (agents). Decisions entry of the same date.

## 2026-12-20 - fix/book-shine (shine on the visible booking buttons)

Founder: "wheres the shine on the workshop page". The calm shine (`btn-shine`, admin switch `ui.button_shine`) now also sits on the finder's "Let MechDost choose" / no-workshop booking button and the booking form's Book button (`booking-form-api.tsx`); `/workshops` `#finder` and the workshop page carry `data-shine` from the setting. Cards' "View" stay plain. CSS class only, no new client JS.

## 2026-12-20 - fix/service-icons-sprite (builder; not pushed) (on main since)

- Service tiles (Home row, Workshops grid, sheet, service page, admin form preview) now use `KindTile` with the category sprite and Phosphor fill glyphs instead of lucide outlines (decisions 2026-12-20 "Service icons use the category sprite style"). Admin icon names unchanged. Files: `service-icon.tsx`, `kind-tile.tsx` (`tone` prop), `icon-tile.tsx`, `icon-tones.ts` (`SERVICE_GLYPHS`), `globals.css` (data-kind + data-tone hues), sprite `?v=3`, `admin-service-types.tsx` (preview), `no-emoji-icons.test.ts`.

## 2026-12-20 - fix/delivery-support-wording (builder; not pushed) (on main since)

- Founder 2026-12-20: delivery says **"Within 24 hours" in Raipur for listed (stocked) parts**; sell-on-order stays 2 to 4 days; support is **9 am to 9 pm every day**, shown publicly. Built: locale strings (EN + HI + Hinglish) for the Raipur page, product/size line (`deliveryOneDay`), WhatsApp fixed answers and cards, delivery policy, FAQ seed `delivery-time-days`, assistant prompt, tool text and the outgoing check ("in Raipur"); public `GET /v1/site/support-hours`, `clockWords`, footer + account support + guest support + company page lines (`footer.supportHours`). Tests updated (api assistant/whatsapp suites, web delivery-line, e2e product line) and added (`site-support-hours`, `support-hours-line`). No migration. Docs: decisions 2026-12-20, questions answered block, specs 02/09/18.
- **Lead to do:** set the 21 Raipur PIN lead times to 1 day in the live DB; after deploy run `pnpm db:seed:assistant-faqs --update` to refresh the FAQ answer (rows no admin edited). **Meta templates still saying next day or selected PIN codes:** none found in `packages/shared/src/notify-templates` (the only "tomorrow" there is the bulk-quote reminder, not delivery); nothing was left unchanged.

## 2026-12-20 - fix/analytics-one-range (builder; not pushed) (on main since)

- Admin → Analytics → Overview now has ONE range control (Today, Yesterday, 7, 30, 90 days, custom dates, city) driving the Audience box and the dashboard; active range shown in words. Audience API accepts `from`/`to` (180-day cap). No migration; API changed (additive). Spec 08, spec 12, decisions updated. Tests: apps/web admin-analytics-view, apps/api admin-analytics (custom range).

## 2026-12-20 - feat/ustaad-dictation-sarvam (builder; not pushed) (on main since)

- Founder chose Sarvam for Mechanic Network Speak to type. Built `POST /v1/ustaad/dictation` (reuses the garage voice card's Sarvam adapter), settings `ustaad.media.dictation_per_member_day` (20) and `ustaad.media.dictation_daily_minutes` (120), `voice.cloud` on `GET /ustaad/me`, recorder + 30 s countdown + upload in a dynamically imported `lib/ustaad/dictation-cloud.ts`, EN + HI strings and notice, server event `ustaad_dictation_transcribed`, `engine` tag on the voice client events. No migration. Still OFF until the founder flips `ustaad.media.dictation` (Q-VOICE-1). Tests: api `ustaad-dictation.test.ts` (fake STT: auth, off, caps, size, billing refund/keep), web `ustaad-voice-first.test.ts`.
- **Lead to do:** merge with the next release; set the switch when ready; check the privacy policy page lists Sarvam AI as the voice processor; try it on a real phone (iPhone Safari records mp4, Android webm).

## 2026-12-20 - feat/wa-welcome-utility-optin (builder; not pushed) (on main since)

- Founder 2026-12-20: (A) utility picture welcome `account_ready_photo` (catalogue `account.ready_photo`, en + hi, default ON, third in the customer welcome order, `pnpm wa:templates` dry run shows it), (B) unticked sign-up box "Send me offers and deals on WhatsApp" (consent row source `signup`, first name save only, `PATCH /v1/me offersOptIn`), (C) occasional WhatsApp opt-in cards on the order page and Account (API `GET/POST /v1/me/whatsapp-prompt`, 5 admin settings `notifications.optin_*`, 90-day STOP floor, events `whatsapp_prompt_*`, `signup_offers_choice`). **Migration 0172 `whatsapp_prompt_state`: lead applies by hand before the deploy.** Next: lead submits `account_ready_photo` to Meta (image template, by hand), saves status after approval, runs `wa-enable-all`. Decisions 2026-12-20, specs 10/01/12, runbook whatsapp-templates.

## 2026-12-20 - release/svc-copy-1220 (services sheet wording)

With no estimate range, the services sheet and service page label the cost box "Cost" (not "Estimated cost") and the note reads "The workshop inspects your vehicle and sends a line-by-line estimate. You approve every line before any work starts." (Hindi too). With a range, the old wording stays. `inspectNoteKey` in service-facts.tsx; test `apps/web/test/service-cost-note.test.ts`. Live 2026-12-20 once the deploy passes (services grid itself LIVE d4fe4ad6f, 18:20 IST).

## 2026-12-20 - feat/refund-owner-override (builder; not pushed) (on main since)

- Refund owner override built (decision 2026-12-20): `markRefundPaid(isSuperAdmin)` + setting `refunds.owner_override` (default on), event/audit flag `fourEyesOverride`, Admin refund panel note (en + hi), tests in db and api refund suites. No migration. Next: lead merges with the next release.

## 2026-12-20 - perf/lighter-shop-pages (builder; not pushed) (on main since)

- Shop cards no longer carry hidden popovers (slim `CardInfo`, popover built on demand): /shop HTML raw 795 KB to 540 KB, gzip 81 KB to 64 KB (spec 16). Seamless list loading (2 automatic pages then the button, adaptive to network and device, skeletons, Save-Data and 2G button only), research in `docs/research/product-list-loading.md`, spec 02, decisions 2026-12-20. Unit tests added (`card-info`, `auto-load`); API-mode e2e updated and extended but NOT run (needs the seeded API). Next: run `e2e/catalogue-api.spec.ts` with the API, check the page on a phone.

## 2026-12-20 - feat/workshop-services-grid (builder; not pushed) (on main since)

- Founder picked option E (workshop services grid). Built: canonical admin-managed `service_types` (migration 0171, 13 services, English + Hindi, typical estimate ranges), public `GET /v1/service-types` (cached under tag `workshops`), admin `GET/POST/PATCH /v1/admin/service-types` (`content:publish`, versioned, audited), menu keys must come from the list (`saveMenu`; existing keys mapped by the migration), Workshops tab services block (server-rendered tiles + one small client controller + native-dialog sheet), Home row of six popular tiles, per-service pages `/workshops/services/<key>` (en + hi, JSON-LD, sitemap), finder narrowed by `?service=&vehicle=` (chip, Let MechDost choose on top, "Estimate" on cards), shared `shine` primary button (`ui.button_shine`), admin editor (Admin > Services > Service types), 7 analytics events, spec 06/08/12/16, design-system, decisions, Q-SERVICES-1.
- JS (demo build, gzip, `scripts/measure-js.mjs`): `/workshops` 178.3 KB before, 179.3 KB after (gate 180); Home 176.8 KB before and after. A first client-island version was +38 KB (Zod pulled in by a shared import) then +5.9 KB; fixed by `service-types-core.ts` (no Zod) and by rendering the grid on the server.
- **Lead to do:** apply migration 0171 by hand (new table `service_types` + 13 seed rows + key renames in `workshop_services`); Q-SERVICES-1 closed: seed has no estimate ranges (cost after inspection). No seed command needed after the migration (`pnpm db:seed:service-types` only repairs a missing row).
- Not built (named in spec 06): per-city on/off, multi-select, "tell me when one opens", median-range rule, demo-finder filter, runnable state-audit rows (the model lists the views in `REAL_MODE_VIEWS`).

## 2026-12-18 - ci/faster-releases (builder; not pushed) (on main since)

- Founder approved faster releases. Measured (runs 50269170704, 50230392575, 50224719962, 50272876966, 50234867155): CI 23 to 35 min (api + db vitest about 15 min each, sequential files; browser job 15 min), Deploy 19 min (images 8, SSH release 2.3, warm-up 8 holding the lock). Changed `.github/workflows/ci.yml` and `deploy.yml` only: api/db tests in 4 shards each (8 jobs), build job, 3 Playwright shards, state-audit + JS budget job, Chromium cache everywhere, CI pushes `:<sha>` images on main, Deploy re-tags when present (else builds), warm-up as its own job, lock on the `deploy` job. Expected push to live about 14 to 16 min (was 42 to 55). Docs: deploy.md § 4.3, decisions 2026-12-18. YAML parses; actionlint not available offline, not run on GitHub yet (first push to main is the real test). Roll back: revert the commit.

## 2026-12-18 - fix/audit-web (builder; not pushed) (on main since)

- Workshops example preview: ratings and review counts removed, hidden in home mode, admin switch `workshops.example_preview` (new public API read `/v1/workshop-example-preview`). Tick glyphs replaced in 9 files and the guard widened. Rejected workshop applicants can re-apply at once (limiter reset). Tests: web 4362, shared 2023, api workshop-application and example-preview suites.

## 2026-12-18 - fix/search-scooter-oil (builder; not pushed) (on main since)

- Search ranking: a typed vehicle word (scooter/scooty/स्कूटर) found as a whole word in the product name adds `vehicleWordInName` 1.8; in an oil query that names no other oil kind, fork/gear/brake/chain/coolant/grease/ATF/transmission names get `oilKindDemotion` -2.5. Test `packages/db/test/smart-search-oil-ranking.test.ts`. No migration.

## 2026-12-17 - feat/workshop-apply (builder; not pushed) (on main since)

- Founder: "does apply as a workshop take u directly to whatsapp instead of giving the form right there?" Built: real signed-in workshop application (`POST/GET /v1/me/workshop-application`, same table, `PA-` code, audit, event, staff notice), admin `approve-workshop` creating the workshop unpublished + `workshop_owner` grant, reject via the existing path, applicant WhatsApp/bell/email on approval and email on rejection (tested), status page `/partners/applications/PA-…` for every kind now shows the signed-in applicant's review timeline (same actor-scoped lookup as `/partners/status`; signed out asks to sign in). Hand-off removed. **Migration 0167** (nullable `vehicle_types`; additive, safe before the code). Docs: specs 07, 08, 12, 13, 14, decisions 2026-12-17, Q111. Follow-up (pre-existing, not caused by this branch): every `/partners/apply/*` page (seller, mechanic, garage) ships about 245.8 KB gz in the demo build, over the 180 KB budget; none is in `scripts/measure-js.mjs`. Not pushed, not deployed. For the founder: workshop applying needs sign-in (no guest form); an owner and a manager both get the owner role on approval.

## 2026-12-18 - feat/ranking-boosts (builder; not pushed) (on main since)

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

## 2026-12-18 - fix/staff-session-flake (builder; not pushed) (on main since)

- CI flake in `staff-session.test.ts` "password change ends the staff session at once" (run 50149199073): **test artefact, not a security bug.** The test helper made each token's sign-in time `now - t`; when the wall clock ticked one second between two calls the two tokens had the same sign-in time, so the same session-cache key, and the second request was answered from the cached (pre-revocation) session. The test revokes through the repository and does not call `cache.invalidateUser`; every production revoke route does (`sessions.ts`, `password.ts`, `devices.ts`, `admin-staff.ts`), and the cache is a bounded TTL by design. No app code changed. Helper now never reuses a sign-in time; regression test ticks the clock a second between the requests (failed before, passes after).

## 2026-12-18 - fix/guest-walls (builder; not pushed) (on main since)

- Guest sign-in walls on `/quotes/new`, `/roadside`, `/garage` list what you will need (en + hi); quote wall keeps the product in the return link. Mechanic Network preview marked "Example" with neutral names. Stale review comments fixed. Decisions 2026-12-18; test `apps/web/test/guest-walls.test.ts`.

## 2026-12-17 - feat/motul-import (builder; not pushed) (on main since)

- `pnpm db:import:motul` for the Motul folder: 92 products (80 live, 12 draft with reasons) from 100 pages (7 merged, 1 left out), pack SKU = Motul SKU, MRP from the price list, English and Hindi texts, 110 checked pictures, hand-checked categories (none new), `--prices on --discount <percent>` (off by default, same staff check, audit and never-overwrite rule as SKF), `--withdraw`, never archives other Motul products, never opens the dealer price file. Shared code: `withdrawBrandImport` and `importListPrices` (SKF now uses them), lube `build.ts` takes pack SKU, barcode, gallery photos and an explicit base oil. Tests: `lube-motul-plan`, `lube-motul-import`, `lube-motul-real`, `assistant-motul`. Nothing pushed, no database or storage touched. Founder questions: Q-MOTUL-1.

## 2026-12-17 - chore/dead-code (builder; not pushed) (on main since)

Dead-code audit from `npx knip`: removed only what was proven unused (see the commits on `chore/dead-code`): the `applyCorrection` stub, the three old stacked partner lists (`AdminShopsApi`, `AdminWorkshopsApi`, `AdminMechanicsApi`), `GarageHistory`, a dozen unused helpers, constants and type aliases, and 10 locale strings only they used. Added a root `knip.json` (quiet about the known false alarms) and documented `npx knip` in `docs/conventions/code-style.md`. **Not removed, to decide:** `forgetMechanicCard` and `resetUstaadStaffCaps` (never called when a session ends without a page reload, see the report: possible stale mechanic card or staff capabilities on a shared tab).

## 2026-12-17 - fix/bot-next (builder; not pushed) (on main since)

- From origin/main + fix/skf-4022-text. Hindi/English part words reach the SKF names (migration 0166 + vocab defaults + stop words), part-match bulb/lamp whole words, `nearMatches` strict about unrecognisable products, welcome send-time re-check of the admin switch and Meta approval. Targeted tests, prettier, lint, typecheck only; full suites next session. Migration number 0166 may need renumbering if another branch takes it.

## 2026-12-17 - feat/skf-import (builder; not pushed) (on main since)

- `pnpm db:import:skf` for the 22 SKF parts: reader (header by name, side columns ignored), merge/conflict/price rules, English + Hindi texts, exact-model fit lines, 7 new sub-categories (data only), `--prices on` through `importCityPrices`, never archives other SKF products, no photos. Founder said "Selling Price" is the final price and cut the scope to the 22 rows. Tests: `skf-plan`, `skf-import` (incl. search en/hi), `assistant-skf-parts`. Review round: `--hold` (VKWY 63000 held), VKAD 4022 front/rear text, natural names, prices never overwrite an admin change, staff-phone check, `--withdraw` rollback, more private spec keys. Open: Q-SKF-1 (HSN, categories), Q-SKF-2 (VKWY 63000). Runbook "SKF import", decisions 2026-12-17.

## 2026-12-17 - fix/bot-leftovers (builder; not pushed) (on main since)

- Safety caveats keep only a warning, a limit is not a PIN, non-vehicle words keep the type, `replied` after a successful send, fixed-day tests made clock-proof, wishlist row alignment and Save / Add to cart spacing. Spec 18 "Bot leftovers".

## 2026-12-16 (evening) - fix/wa-cannot-open (builder; not pushed) (on main since)

- Founder-approved reply for messages WhatsApp could not deliver (Meta "unsupported"; founder checked: "view once" cannot be sent to this account): webhook stores two codes, new `cannot_open` kind, fixed texts en/hi/Hinglish, limits 1 per 10 min and 3 a day, event `whatsapp_cannot_open`. "upto 150000" is not a PIN. Specs 18, 10, 12.

- (review of live-2) `oncePhone` keeps information, PIN needs a delivery word before "to", fit check only for batteries and oils, found nothing, orderable products. Spec 18.

## 2026-12-16 (afternoon) - fix/assistant-live-2 (builder; not pushed) (on main since)

- Delivery answer on every path (incl. miss, second miss, provider unavailable), fit-check for brand + category + vehicle type, identity once, phone once. Spec 18 "second round". Tests through the real route (`assistant-live-2.test.ts`); evals extended.

## 2026-12-16 (late night) - assistant re-check follow-ups (builder, fix/assistant-live-1; not pushed) (on main since)

- Identity line first with trouble or any other request, false-trigger fixes, price-safe delivery and internal cuts, phone tokens, admin phone test. Spec 18 "Re-check follow-ups". Evals 45/45 and 18/18.

## 2026-12-16 (night) - fix/assistant-live-1 review blockers (builder; not pushed) (on main since)

- B1 identity answer (fixed, 3 languages, no filter touches it), B2 clause-level internal filter, F1-F5 (one PIN, one delivery sentence, scrubbed query, buyer vs upset phrases, sign-up wording). Spec 18 "Review blockers", decisions entry. Both evals extended with the identity cases.

## 2026-12-16 - Assistant live findings (builder, branch fix/assistant-live-1 from origin/main; not pushed) (on main since)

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

## 2026-12-16 - Assistant review round 4 and the product-page "1 day" line (builder, branch wip/one-day-product-page; not pushed) (on main since)

- **Round 4 (52b0aa43f):** PIN worked out once (newest wins), cut-off trimming removed (real cause: written address), on-order real days, clause-level promise cut, more upset phrases, matched-code-only search, 150-reply corpus. Spec 18 "Review round 4".
- **Product page:** API marks shop offers `oneDayCity` (`packages/db` `oneDayCity`/`markOneDay`); web `deliveryLine` shows "Delivery in 1 day in selected {city} PIN codes" (en + hi) on the product page, info button and size picker; "across Chhattisgarh" removed. Spec 02, decisions 2026-12-16. Compare table still shows plain days.

## 2026-12-15 - Admin Option B release check, final head (release-check agent, branch `admin-b-ship`; not pushed) (on main since)

Merged origin/main again (Raipur page, audit fixes, WhatsApp photo lookup 0162, release fix; docs kept both sides, checklist regenerated, 8180 items). Spec updates that keep the same outcome: state-matrix admin busy opens "All service requests" (decision 2026-12-15), U4 seeds one pending price change for the home feed, workshop-application reads the Applications section, no-reload admin checks the frame and that the section title is in view. Compared with main (demo build of old main): compare-ui (36), ustaad-d (6), ustaad-ce (3) and workshop-application also fail on main, so they predate the branch. Security review fixes: list filters keep only chip flags in storage, the typed search stays in memory, sign-out removes `md-admin-filters:*`, storage inventory in spec 13; Home feed route tests for customer, shop owner, workshop owner, withheld staff step, unverified staff. Final results: full `API-ADM-*` sweep at 390/768/1024/1366 (768 rows): 766 passed, 2 flaky, 0 failed, run on the head before the storage commits; after them the filter-list rows (Support, Orders, Refunds, Coins, Services, Roadside, Customers, Shops, Partners at 390 and 1366) 38 of 38 passed. Gates at head: turbo lint and typecheck exit 0 (8 of 8), web vitest 445 files / 4197 tests, api matrix + catalogue + analytics 47 tests, db catalogue-admin 6, prettier exit 0, JS budget (`measure-js.mjs`) exit 0 with a worst page of 178.9 KB gz (limit 180). Not run: the full demo spec set after the last merge (last full run 591 passed / 77 failed before the merge; the failures are listed above and in the 2026-12-15 04:40 entry), a real-database browser role-leak run, WebKit.

## 2026-12-14 - Admin Option B release check (release-check agent, branch `admin-b-ship`; not pushed) (on main since)

Merged `origin/main` into `admin-b-rest2` (conflicts only in docs: `progress.md` and both `learnings.md`, kept both sides; code merged clean, main's DB pool, cache and watchdog files untouched). Gates: `turbo lint typecheck` exit 0 (8 tasks), web vitest 436 files / 4142 tests, api admin-catalogue, admin-analytics and admin-access-matrix (role x section x action x city scope) green, db catalogue-admin, analytics, refund-followups green. Real-mode audit `API-ADM-*` at 390 and 1366 px (333 rows, `.next-api`, mocked API): first run 244 passed, 89 failed. Root causes fixed: compact density card padding 10 px (now 12 px, `admin-ia-density-css.test.ts`), Show all / Compact / Details chips compared with action buttons by the consistency rule (`data-consistency-exempt` with reason), calm mode folded a validation error (`foldsInCalmMode`, `admin-ia-calm-fold.test.ts`). After the fixes the sampled failing rows pass; 4 geometry findings remain at 390 px dark in unconverted pages (checkbox 16 to 20 px tap targets in Layout, Garage papers and Ustaad verify; one settings input focus ring), queued, not caused by Option B files. Demo e2e (`next start` on the demo build): the shell hides the storefront header, so every spec's sign-out hung; new helpers `e2e/helpers/sign-out.ts` and `e2e/helpers/route-order.ts`; specs for notifications, admin-site, partners-admin, roadside, cod-eligibility, coins-policy, delivery, order-cancel, roles routing and seller-onboarding follow the new parts, Show all, Other shops and Details controls; stale copy checks (settings first category, notification template, cart and home copy) replaced by checks of the effect. Hindi crawl: the `admin console` test of `hindi-coverage.spec.ts` passes in the demo build (all admin sections on `/hi`); the real-mode `/hi` rows are in the audit (Hindi gate on every `hi` row). Not run: a real-API browser run (no Docker, no local Postgres, the only database in reach is the hosted dev project; the Firebase emulator alone is not enough). Role-leak is covered at the API (admin-access-matrix) and in the audit row `API-ADM-ROLES`. Open: see the report of this check.
Status 2026-12-14 17:05 (lead follow-up, branch `admin-b-ship`, not pushed). Done: checkboxes and radios in Layout, Garage papers and Ustaad verify are 24 px; audit row `API-ADM-ROLES` now covers all seven staff roles (checklist regenerated, 8164 items); Support list one-line ticket button and `whitespace-nowrap` on the shared table title button (768 and 1024 px button-height rule), pending the verification run below; baseline worktree `.claude/worktrees/main-baseline` (origin/main demo build) used for pre-existing checks: admin-notifications, admin-site settings x2 and cod-eligibility (everyone off, Hindi) fail on main too, so they are pre-existing. Left: (1) full audit sweep of all `API-ADM-*` rows at 390, 768, 1024 and 1366 px, never finished (about 600 rows, 1.5 h): `cd apps/web && node scripts/state-audit-api-build.mjs && STATE_AUDIT_ONLY=API-ADM- STATE_AUDIT_WIDTHS=390,768,1024,1366 pnpm exec playwright test -c playwright.state-audit-api.config.ts`; (2) the settings input focus ring row (`API-ADM-SETTINGS-004`) not re-checked; (3) main-baseline results for roles vehicles, refunds-page, seller-onboarding shop prices and agreement, order-lifecycle-navigation not collected; then re-run the full demo spec set on the branch; (4) gap: no real-DB browser role-leak run (no Docker or local Postgres); the API matrix `admin-access-matrix.test.ts` is the gate. Remove the baseline worktree with `git worktree remove` only after unlinking its node_modules junctions (never recursive delete).

Status 2026-12-15 04:40 (release check, branch `admin-b-ship`, not pushed; verdict NOT READY). Done: full admin audit sweep `API-ADM-*` at 390/768/1024/1366 px, 768 rows (includes `API-ADM-ROLES` with all 7 staff roles): 767 passed, 1 failed (`API-ADM-SETTINGS-004`, number field focus), fixed afterwards with a focus-host frame and re-run: the Settings, Ustaad settings, Company and Demand rows 72 of 72 passed. Gates on head: `turbo lint typecheck` exit 0 (8 of 8), web vitest 440 files / 4166 tests, api matrix + catalogue 33 tests, db catalogue-admin 6 tests, prettier exit 0. Full demo spec set on the branch (desktop project, retries 1, 739 tests, 1.9 h): 591 passed, 77 failed, 71 skipped. Failing files: compare-ui 28, cart-stepper-geometry 7, ustaad-d 6, small-touches 6, state-matrix 4 (admin busy world), ustaad-ce 3, seller-onboarding 3, qa-regressions 3, order-lifecycle-navigation 2, delivery-agents 2, compare 2, cod-eligibility 2, chrome-fit 2, audit 2, and one each in workshop-application, roles, refunds-page, no-reload-navigation (fixed in source, not re-run), consent. Known pre-existing on main: cod-eligibility, refunds-page, order-lifecycle-navigation, admin-notifications, admin-site settings. Left: (1) compare the other failing files with the main-baseline worktree (a run on `.claude/worktrees/main-baseline` was started; its log is `main-base2.log` in the session scratchpad); (2) admin specs that follow the Option B IA but were not updated: qa-regressions U4 (the admin home is a feed, the price-changes link moved) and lifecycle 5, state-matrix admin-busy x4, workshop-application (admin side), delivery-agents (admin approvals, Decision saved), seller-onboarding shop prices and agreement-accept; (3) then re-run the demo set. Next commands: `cd apps/web && pnpm build && pnpm exec playwright test --project=desktop <files> --retries=1`; baseline: `cd .claude/worktrees/main-baseline/apps/web && E2E_PORT=3200 pnpm exec playwright test <files> --project=desktop`. Real-DB browser role-leak not run (no Docker or local Postgres): the API matrix is the gate. Main-baseline results (demo build of old main bc55eb6d6, same specs): these also fail on main, so they predate the branch: audit x2, cart-stepper-geometry x7, chrome-fit x2, compare x2, consent, delivery-agents x2, qa-regressions (lifecycle 5, U10, vehicle edit), roles vehicles, seller-onboarding shop prices and agreement-accept, small-touches x4, cod-eligibility, refunds-page, order-lifecycle-navigation, admin-notifications, admin-site settings. These pass on main and fail on the branch, so Option B caused them and they are the open blockers: `state-matrix` admin busy x4 (the demo `/admin/services` page no longer shows the seeded request code `SR-RPR-2026-HND101` by default), `qa-regressions` U4 (admin home is a feed now), `no-reload-navigation` admin side bar (fixed in source, not re-run), and, not yet compared on main, compare-ui x28, ustaad-d x6, ustaad-ce x3, workshop-application, state-matrix others.

Status 2026-12-15 (release check, resumed, branch `admin-b-ship`, not pushed). origin/main 26e2ba08a is merged (DB fix v2 patch installed). Full sweep `API-ADM-*` at 390, 768, 1024, 1366 px (768 rows, retries 1): 748 passed, 2 flaky, 18 failed on the build before the last four commits. Fixed since then, in source and not yet re-verified in a browser: workshop and customer cards share the `card-rows` subgrid with marked body rows (c-row-align), codes in tables never wrap (`Column.nowrap`), open button height follows wrapped text (exempt with reason), list chips, toolbar links and quote view chips exempt from the action-button rule (toggles), all admin native checkboxes and radios 24 px, customer name in the side panel title is user text on /hi, show-all link in applications. Still open: `API-ADM-SETTINGS-009` (page 4 px wider than a 1024 px window; no unclipped element found by the probe, so the source is a sticky or fixed bar or the settings category bar), `API-ADM-SETTINGS-004` (focus ring: a focused input hides under the sticky header at 390 px dark; `scroll-padding-top` and `scroll-margin-top` rules added, not yet confirmed), `API-ADM-SUPPORT-TOOLS-020` and `API-ADM-TABS-024` (90 s timeouts, not yet read). Gates after the merge: turbo lint typecheck exit 0, api matrix and catalogue 33 tests, db catalogue-admin 6 tests, prettier exit 0; web vitest 4165 passed, 1 failed (`state-audit-server-mock.test.ts`, port 4100 was held by my own audit run; re-run it alone when no audit runs). Full demo spec set on the branch not yet run. Paused on a RAM limit (coordinator): next commands once free RAM is above 3 GB: `cd apps/web && node scripts/state-audit-api-build.mjs` then `STATE_AUDIT_ONLY=<ids above> STATE_AUDIT_WIDTHS=390,768,1024,1366 pnpm exec playwright test -c playwright.state-audit-api.config.ts`; then the full sweep, `API-ADM-ROLES` (all 7 roles, in the sweep), the full demo spec set on the branch against the main-baseline list (pre-existing on main: cod-eligibility x2, refunds-page axe hover, order-lifecycle-navigation, admin-notifications, admin-site settings x2).

## 2026-12-14 - Admin list sections: Partners, Catalogue products, Coins activity, Customers accounts (builder, branch `admin-b-rest2`; not pushed) (on main since)

Founder: "i do like this admin portal ui design u can directly ship it after its done just make sure to do the checks and stuff".
Merged origin/main into `admin-b-rest` (DB pool hotfix files taken from main; decisions.md unioned). Four sections moved to `ListFilterBar` + `DataTable` +
`SidePanel` + header primary + More menu (spec 08 "Admin shell", decisions 2026-12-14). One additive API change: `GET /admin/catalogue/products` returns
`sku`, `mrpFromPaise`, `photo` and takes `category`, `missingPhoto` (db + api tests). Customers: no API change. Headers of Content, Layout and Notifications checked
(shared header, pinned by a test). Interim DOM filter layer cannot be deleted yet (remaining users in spec 08). Accessibility specialists (keyboard-navigator,
tables-data-specialist, aria-specialist) run; fixes applied (see the report). Left: the same pattern on Quotes, Applications, Reviews, Coupons, Delivery, Staff, Audit and the other Partners parts; a Partners city chip needs the API to send the city code.

## 2026-12-14 - Admin shell components for real: Refunds, Support inbox, Roadside queue (builder, branch `admin-b-components`; not pushed) (on main since)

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

## 2026-12-14 - Admin shell: parts for every multi-panel section, gates green (design builder, branch `worktree-agent-aff37584e903391fd`; not pushed) (on main since)

Merged origin/main. Declared parts (`?tab=`) now also on Roadside (queue, settings), Refunds (views), Support (active, done), Services API (views),
Catalogue (products, segments, synonyms, vehicles, reco), Content (texts, policies), Layout (home, search), Customers (accounts, cod), Coins
(adjust, activity), Services demo, besides Orders, Partners, Notifications. a11y items fixed (settings-card headings and Advanced state,
scope=row, status regions, palette count, 44 px targets). Guard tests updated for the shell (side tree PortalNavLink in `admin-ia/shell.tsx`,
admin language link allowlisted, data table scrollbar). Gates: `turbo run lint typecheck --continue` 8/8 exit 0; web vitest 435 files, 4107
tests exit 0; db analytics + refund-followups 32 tests exit 0. Left: ListFilterBar/DataTable/SidePanel/MoreMenu on more sections (only Orders
API uses ListFilterBar), the interim DOM text-filter layer still serves the other sections, audit rules `c-row-align` and `end-rail`
(not re-run), state-audit/e2e locator rows per `?tab=`, skills not yet invoked: ui-ux-pro-max, shadcn-component-review,
web-design-guidelines, core-web-vitals, website-testing.

## 2026-12-13 - Admin shell for production (design builder, branch `worktree-agent-aff37584e903391fd`; not pushed) (on main since)

Founder approved revised Option B and asked to ship it after checks. Built: one side tree with all workspaces, declared parts with `?tab=`,
live counts from `GET /v1/admin/overview` (+ `roadsideNeedDispatch`), palette, Home rows, compact rupees, strings in `adminShell` (en + hi),
demo switch/A/sample data removed. Parts on Orders (API + demo), Partners, Notifications. NOT built (see spec 08 "Left to build"): parts for the
other sections, More menu, More filters, detail side panel, settings small cards, phone cards/bottom sheet, Home item feed. Lead: full gates,
hindi-coverage, state audit (admin routes with `?tab=`), JS budget (admin shell is client code), role-leak run.

## 2026-12-15 - WhatsApp Phase 1 part numbers, delivery answers, registered or not (builder, branch worktree-agent-adffd9f47ab1de37d; not pushed) (on main since)

- **Built:** spec 18 "Part numbers, delivery answers and registered or not". Part numbers and SKUs in sentences (`part-numbers.ts`), Hinglish part words, exact lookup first in `search_products`, "available to order" wording, delivery kind and days on every hit; admin settings `delivery.one_day_pincodes` (new `pincodes` kind) and `whatsapp.ai_signup_invites_max`; fixed delivery answers in en/hi/Hinglish that never print the PIN list; card delivery line from the offer; registered-or-not context re-read per reply, invite plan (max N, never twice in a row, reason, `next` to the product); `assistant_signup_invited {reason, attempt}`; 43 eval cases.
- **Deploy notes:** no migration. New setting rows are created on first admin save (defaults apply until then). The lead must set `shop_pincodes.lead_days` to 1 for the five PINs so the product page and the bot agree.
- **Website places that show other day counts for those PINs (reported, unchanged):** product page `shop/[slug]/page.tsx:464` and `product-info-button.tsx:91` ("Delivery in N days across Chhattisgarh", the offer's lead days: 2 today), checkout `checkout-form.tsx:824` (sell-on-order note, "up to 4 days"), compare table `compare-table.tsx:66`, `partners.default_lead_days` default 2 for a new shop, `deliveryOnOrder` "usually 2-4 days"; the Raipur landing already says "next day" and still says "Genuine stock". The policy page gives no day count.
- **Added later the same day (founder: "not instantly deny ... workaround ... register and then search on the website", "make it smart"; security and review findings):** a part nobody could match is tried in code (near matches, kind guess from `part-kind.ts`, one narrowing question, a website link whose search has results, sign-up invite with that page as `next`, second miss stops asking, photos too); the event `assistant_part_unmatched` carries codes only; personal identifiers (phone, Aadhaar-style, registration, GSTIN, e-mail, UPI) are never read as part numbers; `finalizeOutgoing` is the one last check for every WhatsApp message and the website chat reply (PIN list, stock claims, denial of a missed part, invites to members). See spec 18 "A part nobody could match". Questions queued: Q-WA-UNMATCHED-1 (staff report of asked-for parts, not built, privacy handling written), -2 (no single-part request feature exists), Q-WA-MODEL-1.
- **Model eval, real Haiku 5.5:** 43 single questions 42/43 on the last run (the one miss is the model not searching for a vehicle-less "brake pad delivery" question, which production's pre-search covers); 12 whole conversations 10 to 11 of 12 per run: failures were provider "unavailable" hand-offs in two runs (transient) and the model presenting a closest product as "closest match" (now routed through the missed-part flow). A stronger model was not tried and is not switched on (Q-WA-MODEL-1).
- **Founder to settle:** whether on-order products in the five PINs should also say 1 day (today the bot says their 2-4 days).

## 2026-12-16 - Home feed tabs, idle catalogue reads, burst of list reads (builder branch worktree-agent-a81f40b415ba15773; not pushed) (on main since)

- **Done and verified:** Home For you / Following, My network tabs and Top Ustaads filters swap in place (Playwright `ustaad-feed-tabs.shots.ts`, 32 tests incl. staff menu and prefetch, all green at 390/768/1024x700/1440x700/1918); root cause of the staff menu flipping was the local refusal of `GET /ustaad/me`; `md-ustaad-reader` cookie (spec 23 § 5.1); idle catalogue reads (spec 16); intent prefetch and the heavy-read limit (spec 16 "Burst of list reads"). Gates: turbo lint + typecheck exit 0; web vitest 4144 pass + 3 fixed and re-run; api suites 74 pass + heavy-reads; hindi-coverage 10 pass; ustaad-shell pass; JS budget exit 0 (checkout 178.4 KB gz).
- **Not green, not mine to verify:** `e2e/ustaad-ce.spec.ts` and `e2e/ustaad-d.spec.ts` fail 18 tests in the demo build (copy drift such as "Saved posts" vs "Saved", Q&A fixture text); they are not in CI and were not compared with the base commit.
- **Open:** EXPLAIN ANALYZE of the list query (production database not reachable through the Supabase tool; proposal in spec 16), query rewrite and index check are proposals only, no migration.

## 2026-12-15 - earlier notes of this task

- **Fix 1 (feed tabs):** code written (home-tabs.tsx, useSocial hold/keep, PostList lastSeen, spacer, rail cap, staff-reader cookie). Playwright `ustaad-feed-tabs.shots.ts` failed first on the baseline build (skeleton, scroll 5770 to 92, rail 10 to 80 at 1440x700). Last run after the fix: skeletons 0, rail stable; scroll still jumped because `releaseFeedHeight` let go too early; fixed in code, NOT yet rebuilt or re-run. Left: rebuild `.next-api`, run all 5 sizes, lint, full web vitest, hindi-coverage, JS budget, learnings files, the staff-menu e2e. My network tabs and Top Ustaads filters (server links) still wipe: not fixed.
- **Fix 2 (egress):** cause from code: web container health check GET `/` every 5 s + watchdog probes of `/`, `/hi`, `/shop` rebuilt the home page each minute, each rebuild refetching the 96-product pool (2 pages x language) with `revalidate: 60`. Done: `/api/health`, `CATALOGUE_REVALIDATE_S=600`, worker busy-ended sweep, `pnpm ops:purge-cache`, tests, spec 16 and 23, decision. Left: api suites (caching, ops), lint, CLAUDE.md command line, monitoring runbook line.

## 2026-12-15 - Wishlist heart, pop with ring + heart instead of the bin (builder, branch worktree-agent-a656da2a6adf8cf1d; not pushed) (on main since)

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

## 2026-12-14 night - Raipur mechanic pilot page /raipur (builder, branch worktree-agent-ac49e32be5d5fe335; not pushed) (on main since)

- Founder's static Hindi `index.html` rebuilt as `apps/web/src/app/[locale]/raipur/page.tsx` (English `/raipur`, Hindi `/hi/raipur`), on the site's tokens and fonts, light and dark, responsive; direct link only (not in nav, footer, tab bar or sitemap), indexable with canonical + hreflang. Language switch English | हिंदी at the top of the hero and again at the foot (scroll position kept via sessionStorage). Copy: locale namespace `raipur` + `seo.raipur*`. Events `raipur_*` (`packages/shared/src/raipur-events.ts`). No sticky WhatsApp bar (decision 2026-12-14). Spec 19 section, spec 12 entry, decision, state-audit row `RAIPUR-PAGE` (checklist regenerated, chunk D), hindi-coverage crawl entry, Playwright `e2e/raipur-page.spec.ts`, unit `test/raipur-page.test.ts`.
- Queued: Q-RAIPUR-1..5 (admin editing, "100% genuine" Q110, the Rs 100 offer has no coupon, Castrol/SKF in catalogue, "20 years" claim and the Ustaad access setting).

## 2026-12-15 - Q-AUDIT-1 builder items 1-7 (branch worktree-agent-a6a856b932b216d2a; not pushed) (on main since)

- **1 Errors:** `commonErrorKey` maps RETRY, UNIQUE_VIOLATION, INVITE__, STATUS_TRANSITION (+ STALE__ incl. STALE_MEMBER); shop portal `apiErrorKey` maps EMPTY_PATCH, LEAD_DAYS_INVALID, OWNER_ONLY, REASON_CODE, SHOP_NOT_ACTIVE and aliases STALE_VERSION/STALE_REQUEST/STATUS_TRANSITION (the mechanic form, PRICE_*, STOCK_INVALID etc. were already mapped); Ustaad choices save says STALE_MEMBER and reloads; delivery agent city is a required choice (`agentCityFrom`, no silent RPR). Test `apps/web/test/audit-followups-errors.test.ts`.
- **2 Idempotency race:** `withIdemReplay` (`packages/db/src/repo/ustaad/idem.ts`) re-runs a create once when the per-author idem unique index fires, so the loser returns the winner's row; wraps posts, stories, comments, questions, answers, jobs. The question code retry now uses a savepoint (it was broken: 25P02). Test `ustaad-idem-race.test.ts`.
- **3 Roadside opt-in:** API already required 1+ vehicle and problem type (tested); the form now names the empty list before sending (`optInProblem`), en/hi.
- **4 PaperPatch:** empty issuer clears it; date with not-needed refused in zod (patch and create); a date on a not-needed paper makes it needed. Tests `garage-paper-dto.test.ts`, `garage.test.ts`.
- **5 Media cap:** the daily caps are the conditional counters (`uploads_per_day`, `videos_per_day`); the route rule is a 300/day flood guard above the setting max 200; unused `mediaVideos` removed.
- **6 Low:** one landmark limit (120, shared constant); spaces-only coin and block notes are no note, short coin note is COINS_REASON; coupon limit below used is COUPON_LIMIT_BELOW_USED (en/hi); deletion request without a note opens with a default system line (en/hi, user language); `rsa_bill_dispute` is refused on the generic ticket route (USE_ROADSIDE_DISPUTE) so the per-city switch and ownership checks in `openRsaBillDispute` cannot be bypassed (security review).
- **7 Support contact:** `supportPhone` and `supportWhatsapp` are Company details fields (admin form group, en/hi); `contactFor` falls back to the built-in numbers; layout `ContactProvider` + `useContact` for client components, `contactFacts()` for server ones. Follow-up: the API assistant answers and email footer still use the built-in number.
- **Lesson:** an audit list ages: three of the seven "hidden code" items were already fixed; read the code before writing the test.

## 2026-12-15 - WhatsApp photo lookup built (builder, branch worktree-agent-a1dbfa526e7a40c40; not pushed) (on main since)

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

## 2026-12-13 - Five founder fixes (debug agent, branch `worktree-agent-aadac91698764046d`; not pushed) (on main since)

1. **#418 hydration error:** `mechanicRoadsideOn()` read `document` while the Mechanic counter rendered (server: no row, client: "Roadside jobs" row once roadside mechanics were switched on) -> new `useMechanicRoadsideOn()` (`useSyncExternalStore`, server snapshot false); test `hydration-safe-mechanic-mode.test.ts`.
2. **Hero:** image loads on production at 390/1440 (not reproducible as "missing"); a #418 makes React re-render the page, re-mounting the hero (blur placeholder flash). Guard test `home-hero-asset.test.ts`.
3. **Ustaad tab titles:** `ustaadPageMetadata(key)` + `ustaad.pageTitles` (en + hi) on every `/ustaad` page; test `ustaad-page-titles.test.ts`.
4. **Name casing:** nothing transforms names; the two spellings were typed twice. Network join now starts from the account name; rule in decisions + design-system; test `person-name-casing.test.ts`.
5. **Locked medals:** greyed, lock icon, "Not earned yet"; design-system updated; test `ustaad-locked-medals.test.ts`.

## 2026-12-13 - Per-order "You save" (builder, branch worktree-agent-a8070d1bc61e44576; not pushed) (on main since)

- Founder 2026-12-12 asked for a per order saving shown to customers. Cart + order page already had it (decision 2026-11-26, MRP snapshot in migration 0101), so **no new migration**. Added checkout summary tile, order list row line (API `savingsPaise`), `order_placed` email line, analytics surface `checkout`. Decision 2026-12-13, specs 03/10/12. Gates: see the builder report.

## 2026-12-13 07:25 IST - Night ship ledger (lead): batch 1 live, roadside mechanics on, batch 2 merged here

- **Live:** `f84eb587f` (pool lifetime back to 1 h, outage fix) and `874ee6c25` batch 1: no selection ticks site-wide, roadside profile "Saved." fix, deterministic clock and timing tests. CI and Deploy green; DB-backed endpoints about 0.4 s at +30 min.
- **Production switch:** `roadside.mechanics_enabled` on for RPR (settings row plus `audit_log`, founder as actor) after the browser test reported SAFE TO SWITCH ON. `/v1/site/mechanic-mode` returns `roadside:true`.
- **Merged on this branch, not pushed (batch 2):** Recently viewed (newest 8, bigger tiles, drift on fine pointers only) and search by area name (migration `0160_pincode_localities` with its snapshot). Before pushing: finish gates and full tests, apply 0160, run `pnpm db:seed:cg-pincodes` then `pnpm db:seed:pincode-localities` (dry run first), verify "Mowa" returns 492014 and 492008.
- **Held for the founder:** WhatsApp gap branch (`order.routed` WhatsApp switch is already on in production, so wiring its sender starts messages to shops; six new templates need wording approval) and the outage guardrails branch (connection-pool change, ship in daytime with a watched soak of at least 2 h).
- **Unfinished:** admin Option B production build (sections, locators and skills outstanding), Mechanic Network My orders and My services (cart DB tests and checks), UI consistency agent (still running at shutdown), per-order savings (not started).

## 2026-12-13 - No ticks on selected controls (builder, branch `worktree-agent-a3f1d84e5dfd7abe6`; not pushed) (on main since)

Founder, on the admin delivery queue chips: "i hate this with a passion so this should be nowhere in the website" (the check on the
selected chip; earlier, 2026-12-10, the wishlist heart). Removed every selection tick: admin delivery queue chips (also moved from
ink-border/pill to the shared accent-soft + accent border), notification filter chips, admin COD status filter, workshop inspection
condition buckets, Mechanic Network jobs filter chips, tyre/battery size and pack picker (corner Check), My Garage scope chip
(`::before` tick). State stays in `aria-pressed` / `aria-current` / the radio's `checked`. New guard `apps/web/test/no-selection-tick.test.ts`;
token pairs added to `tokens.test.ts`. Docs: design-system "Selected state (no ticks)", decision 2026-12-13. Kept ticks: done/verified/matched/
copied/Accept meanings (list in the decision).

## 2026-12-13 - Flaky clock/timing tests made deterministic (builder, branch `worktree-agent-a931571548191a4ea`; not pushed) (on main since)

- `packages/db/test/ustaad-staff-items.test.ts` active-day test: one fixed instant (noon IST), `last_active_at` cleared; no production change (the code already uses `Asia/Kolkata`).
- `apps/api/test/vehicle-photos.test.ts` signed links: tamper flips to a different character (1 in 64 no-op before), exact expiry on a fixed clock.
- Timing budgets get CI headroom: `assistant-faq-seed`, `custom-token-local`, `whatsapp-autoreply` (linear time), `auth-signin-speed` (larger D under CI). `devices-api` "once an hour" is relative to the wall clock only: no change. Learning L-CLOCK-1213.

## 2026-12-13 - Search by area name in every PIN field (builder, branch `worktree-agent-a8cffb6f2877d5efc`; not pushed) (on main since)

Founder: "yes the customers should be able to search by area name" (after "do we have the pincode for mowa? or for saddu?").
Migration 0160 `pincode_localities` (4,433 rows: 4,385 post offices, 35 neighbourhoods, 13 alias rows), seed
`pnpm db:seed:pincode-localities`, repo `searchLocalities`, API `GET /v1/geo/localities`, shared folding `locality.ts`, web
`PinAreaInput` wired in AddressFields (checkout, account, quotes, seller application), workshop finder, booking form, roadside
request. Decision 2026-12-13, specs 12/14/15, deploy runbook, CLAUDE.md. Verified 2026-12-13 in a real browser on a local API-mode harness (checkout, roadside, workshop finder; 390 and 1440, en and hi; 28 checks per run incl. axe, no shift, keyboard) and `pin-area-search.spec.ts` 8/8; found and fixed MISSING_MESSAGE areaSearch (pages pick message namespaces). Open: Q-LOC-1..3. Lead: apply 0160, run
`pnpm db:seed:cg-pincodes` then `pnpm db:seed:pincode-localities` on production; e2e `pin-area-search.spec.ts` needs an API-mode build.

## 2026-12-13 - UI review round 2 (builder, branch `worktree-agent-afd29aeba7d629832`; not pushed) (on main since)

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

## 2026-12-13 - DB outage guards, host watchdog, status report (builder, branch `worktree-agent-abcae76593cbf4958`; not pushed) (on main since)

Incident 2026-12-11/12 (30 h of 504s, nobody told). Pool lifetime back to 1 h; self-healing pool (`createSelfHealingDb`, 3 failures
in 60 s); deep `/ready` (2 s, cached 5 s) as API image health check; `release.sh` post-switch smoke test with rollback + public smoke
step in Deploy; in-process outage watchdog; host systemd watchdog `deploy/watchdog`; status report (2-hourly WhatsApp 08-22 IST, 22:00
email) with settings `ops.status_report_*` and template `ops_status_report` (not submitted). Policy in decisions 2026-12-13 and
deploy.md § 8; write-up `docs/runbooks/incidents/2026-12-12-db-pool-504.md`. Next: lead merges, installs the host watchdog, submits the
template, adds `/ready` to the GitHub watchdog `WATCH_EXTRA_URLS`.

## 2026-12-13 - WhatsApp gap audit and six new templates (builder, branch `worktree-agent-aa7fb13a13cd93968`; not pushed) (on main since)

Founder: switch on the newly approved WhatsApp messages and look for more. Audit table in spec 10 "WhatsApp gap audit"; decision
2026-12-13. Wired the approved but unsent `order.routed` (shops). Drafted and wired six must-have templates: `order_refund_processed`,
`service_refund_processed`, `service_request_closed`, `partner_order_cancelled`, `partner_new_service_request`,
`staff_roadside_to_route` (catalogue, en + hi bodies, Meta copy, admin labels, senders with the one gate, tests). Next for the lead:
show the wording to the founder, then `pnpm wa:templates --submit --yes`, `--status --save`, and switch the events on. Open: nice-to-have
list in the spec (shop half-time reminder, staff refund-overdue and ticket alerts, application rejected for applicants without email).

## 2026-12-13 - Mechanic Network My orders / My services + reorder stock cap (builder, worktree branch; not pushed) (on main since)

Founder: "in the mechanic network sidebar maybe we can add my order my service ... from that he can reorder too". Routes `/ustaad/orders`, `/ustaad/services` (rail entries, Me shortcuts, Home More), shared list components `record-lists.tsx`; reorder/merge now cap at stock and report `capped`/`unavailable`; events `ustaad_nav_orders|services`, `order_reorder`; state-audit rows API-USTAAD-ORDERS/SERVICES. Spec 23 § 5, decisions 2026-12-13. Next: lead merges; run the Playwright state audit and hindi-coverage for the two new paths.

## 2026-12-11 00:55 IST - Night ship: roadside districts live, card rows + responsive fit pushed

LIVE ec29f1cb: roadside switched on per district (Raipur, Durg, Dhamtari) plus extra PINs (Rajim 493885, Nawapara
493881, Fingeshwar 493992, Sikosa 491222, Dondi 491230, Khamaria 491338, Mahasamund 493445); migration 0159 and the
district backfill applied; Jagdalpur/Ambikapur out of area. Search palette fits short laptop windows. Pushed 2a4af74d:
card rows align (shared `.card-rows` subgrid, audit rule `c-row-align`, 21 rows fixed) and fit rules (`f-dialog-fit`,
`f-hscroll`, `f-clip`, `f-sticky-cover`, viewport matrix incl. 1366x768, 1280x600, 1536x730, 360x640). Home trust strip
hidden in the home layout. Demos waiting for the founder: recently viewed (branch @97e85a74b) and admin IA (@772edb944).
Flaky to fix: `ustaad-staff-items.test.ts` across IST midnight.

## 2026-12-13 - Recently viewed: no Pause button, once-only 4 s intro drift (design builder, same branch; not pushed) (on main since)

Founder: "we keep the auto scroll and only hovering over it would stop it or if we click on one of the items". Pause/Play, its strings and the event
removed; drift is a once-per-page-view intro of at most 4 s (under the 5 s WCAG 2.2.2 exemption) on hover-capable pointers (WCAG 2.2.2 exemption), stopped for good by hover, press, click,
wheel/scroll, focus or key. Rules `lib/recent-drift.ts` + tests. Decision 2026-12-13 (last entry), design-system and spec 12 updated.

## 2026-12-13 - Recently viewed final round: drift on fine pointers only, skills run, a11y fixes (design builder, same branch; not pushed) (on main since)

Founder go-ahead ("go ahead with whatever u found on the research ... following the hard rules and the skills"). Drift only for `(hover: hover) and (pointer: fine)`
and not under reduced motion; Pause/Play only where it runs; event `recently_viewed_drift_toggled`. Skills invoked as skills: mechdost-advisor,
ui-ux-pro-max, accessibility-lead (keyboard, aria, contrast, performance specialists), core-web-vitals (measure-js), web-design-guidelines,
shadcn-component-review, website-testing, verification-before-completion. Fixed from review: glide-back inside the loop, focus resync, list role,
scroll padding, price separator, chunk guard, focus after the Pause button goes away; from the audit: section `min-w-0` and a positioned scroller
(hidden text widened the page). Decision 2026-12-13 (final), learnings L-RV-DEMO-1 and T-RV-1/2.

## 2026-12-13 - Recently viewed: look B as one scrolling row with drift, cap 20 (design builder, branch `worktree-agent-a23f0b8c8abed9e9e`; not pushed) (on main since)

Follow-up 2026-12-13: fewer, bigger tiles (2.3 / 4 / 5 by container), newest 8 shown, research-2 with fetched sources, decisions entry added.
Founder picked B + autoscroll + visible scrollbar + "last 10 or 20" cap. Switch and look A removed; one row, themed always-visible scrollbar,
slow drift with Pause/Play (en + hi), pauses on hover/focus/touch/off-screen/reduced motion, resumes after 8 s. `RECENT_MAX` 20, `RECENT_SHOW` 12.
Decision 2026-12-13, design-system section added. Tests: recent-drift (new), recently-viewed-layout (rewritten), shared personalisation (cap/trim).

## 2026-12-15 17:50 - Pause list (this bullet stood in the old section "Current status")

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

## 2026-12-14 - Admin shell, rest of the list sections: Orders and Services done (builder, branch `admin-b-rest`; not pushed) (on main since)

Orders and Services (API) converted (table, side panel, More, chips, strings en + hi, analytics ids, `hasOwnListFilters`); browser check `admin-b2`
extended (orders, services at 1366x768 and 390x664, en and hi: 8/8 pass); component tests in `test/admin-list-sections.test.ts`; audit hooks updated for
the panel. Audit: c-row-align fixed on Ustaad console analytics and workshop stat tiles, shell small fixes (c-height, c-radius, label-in-name), end-rail not
reproduced and the shell made structural; new rows `API-ADM-TABS`. LEFT: Partners list, Customers accounts, Catalogue products, Coins activity; the interim
filter layer stays until they convert. Content, Layout, Notifications are editors and keep their bodies.

## 2026-12-14 - Log, code and database audit (audit agent, branch `worktree-agent-afcac00bd532d4804`; not pushed) (on main since)

Founder: "check all the server logs and audit the code and database". Full table and triage: `docs/qa/log-audit-2026-12-14.md`. Fixed: (1) three worker sweeps
skip and report a list row without its key (UNDEFINED_VALUE; proof the row was foreign: empty `data_export_requests`); (2) product page drops a
photo with a size hole instead of a 500; (3) migration `0161_advisor_search_path_and_indexes` (5 functions get a fixed search_path, duplicate
pincodes GiST index dropped, index on `order_groups.coupon_id`). `ops_apply_failed` every 10 min is a silent idle connection on `opsPool`:
proposal only (Q-AUDIT-2). R2 vehicle photo bucket unreachable at start: Q-AUDIT-1. Before pushing: apply 0161, confirm the 504s stop after the deploy.

## 2026-12-14 - Code audit of the last five days (audit agent, branch worktree-agent-a5394c713a18ec2dd; not pushed) (on main since)

Read WhatsApp senders and staff buttons, refunds, savings, area search, cart/reorder, admin counts, recently viewed and roadside mechanics.
One real bug: `cleanParam` could cut an emoji in half, and the lone surrogate fails the outbox jsonb insert (and the change that queued the alert).
Fixed with a test. Write-up: `docs/qa/code-audit-2026-12-14.md`.

## 2026-12-14 - WhatsApp assistant sales mode + UTM tags (builder; branch worktree-agent-a4f7920af49335f06; not pushed) (on main since)

- Sales mode (`whatsapp.ai_sales_mode`, default on): sign-up invite once per conversation for unknown numbers, product suggestions after the answer, pause rules (no / complaint / order problem / hand-off), server events. Every bot link tagged with UTM through `packages/shared/src/utm.ts`; web first-touch capture on sign-up and order events. Eval: 6 sales cases added. Specs 18 and 12, decisions, questions Q-WA-SALES-1 and Q-WA-UTM-1 updated. Needs the lead's merge and a deploy; no migration.

## 2026-12-16 WhatsApp updates switch + welcome messages (branch worktree-agent-a8656340017c61b1e)

Done: one switch for Account and WhatsApp ("STOP/START NOTIFICATIONS", en/hi/Hinglish; bare STOP only explains), migration 0165 (keyed number index + ordering time), failed opt-out retried by Meta, adoption on every phone path (turns off only), time-ordered choices (precision-aware, off wins on a tie, future capped, stale = silent), send-time re-check, welcome `account.welcome` (Meta: MARKETING, so consent only) and plain `account.ready` (utility) with one dedupe key, welcome email behind its own setting, Account switch UI (partner list in the `bell` namespace), sign-up line, policy text, specs 10/01/12, runbook, decisions, learnings. Gates passed: turbo lint+typecheck, shared (1793), db and api opt-out suites, web client-messages and label tests, the Playwright switch/sign-up spec at 390/1440 light/dark en/hi with axe (16 passed). Not run: hindi-coverage (needs the demo build), the CI JS budget, full web e2e, the state-audit regeneration. Migration 0163 is not applied; the lead switches both welcome events on after a test.

## 2026-12-15 - Price history on product pages (builder, branch worktree-agent-a3654037f85734893; not pushed) (on main since)

- **Built:** version A of the approved design with the lowest-price line. Recorder also records sell-on-order packs (shared rule with the catalogue, cart); public read `GET /v1/catalogue/products/{slug}/price-history`; pure shared logic `packages/shared/src/price-history.ts`; island link + lazy panel + SVG stepped chart; admin switch `catalogue.price_history_enabled`; events `price_history_opened`, `price_history_range_changed`; strings en + hi; state-audit row `API-PDP-PRICE-HISTORY`; Playwright spec on the API-mode build.
- **Not run:** production query plan and row counts (Supabase unreachable from the builder: "Database is possibly not accessible"); estimates in spec 02. Not pushed, no production data touched.
- **Queued:** Q-PRICEHIST-1 (record the day's lowest).

## 2026-12-16 - Price history review fixes (builder, same branch; not pushed) (on main since)

- **Done** (test first): one buyable predicate (table test); the day's lowest price (migration 0164, `when` 1798800000000, recorder upsert lowers only, writers record in their transaction, hourly run skipped when idle); the 30-day line needs 30 real records and equals the displayed price; the page's city; a slow or failed server read loads later in the browser; saving the switch drops its cache (test). Docs corrected: no sell-on-order pack has a customer price in production, 749 rows a day.
- **Next:** all gates on the final head; second review.
- 2026-12-16 (admin-b-ship): release blocker fixed: real sign-in rendered the old count-tile Overview; it now renders the approved Home (same component in both modes). Queue value has loading/ok/failed (+stale, feedFailed); never a false "all clear"; role with no queues gets a note. Old tiles removed, parity kept (orders today, audience tiles, push prompt). Guard test `admin-real-design-guard.test.ts`; audit rows `API-ADM-HOME` (35 rows, 390/768/1024/1366). Section table: approved in real mode = overview, orders, services, refunds, support, roadside, partners, catalogue, customers, coins, settings; interim filter layer = delivery, quotes, garage, applications, reviews, coupons, staff, audit, exports, errors, usage, ustaad; real-only/shared editors in the shell = analytics, content, layout, notifications, ai_cost, chatbot, account (no demo twin with a different design; layout real/demo editors both sit in the shell).

## 2026-12-17 Picture welcomes (branch feat/wa-welcome-photo, from origin/main)

Built: catalogue entries `account.welcome_photo` and `account.mechanic_welcome` (image header, footer, static button), picture links served from `apps/web/public/wa/welcome/`, image header at send time, customer order picture > fuller > plain under one dedupe key, mechanic welcome queued once on a first join, one shared gate list (`WELCOME_TEMPLATE_KEYS`), admin labels and preview with the picture, typed analytics, docs. Both events default OFF; template CLI skips image templates. Not run: the full suites (RAM short), hindi-coverage and the browser check of the admin preview. No schema change.

## 2026-12-17 Template names switched (branch chore/wa-template-names, from origin/main 776f414f9)

Names and Hindi bodies switched for `quote.expiring` and `ustaad.message_request`; two old names retired; verification update stays `_v2`. After deploy run `wa:templates --status --save` (runbook). Gates: see the report of this task.

## 2026-12-18 Workshops tab Example preview (branch feat/workshops-preview)

Empty workshop result now shows three labelled Example cards + note (server-rendered slot, no client JS); tests in `apps/web/test/workshop-example-preview.test.ts`; not pushed.

## 2026-12-18 - feat/ranking-core (builder; not pushed) (on main since)

- Ranking v2 part 1: one product score (match, fit, delivery, popularity, quality) for search, lists, home rows and the assistant; table `product_popularity` (migration **0168**, apply by hand before the code), hourly worker refresh, five admin weights `catalogue.rank_weight_*` (en + hi labels), `prefer_vehicle` query parameter on `GET /catalogue/products`, `boostSql` hook for the pins/Sponsored change. Golden set + popularity tests in packages/db. Spec 02 "Ranking v2", decisions 2026-12-18. Not done: web passes `prefer_vehicle` from My Garage; pins/Sponsored (other branch).

## 2026-12-18 - fix/audit-money (builder; not pushed) (on main since)

- Fixed: captured-mismatch refund flag (group, bill, roadside), stale open bill/roadside order closed and replaced, `markRefundPaid` four-eyes + unique UTR (migration 0170, journal idx 163); QA Turnstile bypass kept dormant (founder asked). Details in decisions.md 2026-12-18. Apply 0170 by hand live (safe, additive; skips itself on duplicate references).
- 2026-12-19: phone tab bar labels use tracking -0.03em under 360 px so "Workshops" is not cut (was 2 px over its 58 px tab).
