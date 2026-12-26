# Decisions log

Append-only. Newest at the bottom. Each entry: date, decision, reason, alternatives considered.

Entries from 2026-12-11 on stand here. Older ones, unchanged: `docs/decisions/2026-10.md`, `docs/decisions/2026-11.md` and `docs/decisions/2026-12-early.md` (1 to 10 December), each with an index at its top. `docs/rules-in-force.md` is the short list of what holds today.

## PENDING DECISIONS (ask "what's pending" to review)

One list since 2026-12-24 (there were two tables). The numbers are the old row numbers; there was never a row 10. Rows that are settled stand below under "Settled, kept for reference".

- **3.** WhatsApp handoff from support tickets — **built 2026-11-03**: inbound WhatsApp → tickets, replies inside the 24 h window (spec 09)
  - When: Later
  - Note 2026-12-24: the row says built, but the inbox questions Q9 and Q63 still say "decide later", so it stays pending until the founder confirms.
- **5.** Vehicle fields may change
  - Leaning: Option 1 for now
  - When: Open
- **6.** Messaging provider (MSG91 vs Twilio) — **SMS only**; WhatsApp decided 2026-11-02: Meta Cloud API direct
  - Leaning: MSG91
  - When: Later (setup only, not during build)
- **7.** Geocoding/autocomplete + routing provider (Google Places vs Ola Maps; OSRM/Ola routing)
  - Leaning: Decide via 50-address Raipur bake-off
  - When: During service-flow build (Phase 2)
- **9.** Commission and payout model for shops/workshops
  - Leaning: Ledger built generically; rates configurable per category/partner; user will decide
  - When: Later ("ill tell u on this later")
- **11.** GSTIN + address confirmed 2026-11-01; CIN + grievance officer name still needed
  - When: Before launch
- **12.** Razorpay MCP connection (test keys)
  - Leaning: Add when Razorpay account is ready
  - When: Later
- **14.** Baseline walkthrough: remaining untouched P0 items use the baseline defaults (coupons engine, attribute sets, part numbers, SEO, OOS handling, admin CRUD conventions, impersonation in P1)
  - Leaning: Defaults
  - When: Confirm anytime
- **19.** Coin order-reward guard: what stops order → delivery → claim → repeat farming before `coins.earn_order_bp` / `coins.first_order_bonus` can be above 0 (options: rewards only after the claim window with no open ticket, per-customer monthly cap, minimum order, first order only for verified phone + address)
  - Leaning: Decide when enabling (user 2026-11-14); saving above 0 is refused meanwhile
  - When: Before order rewards are switched on
- **20.** Job photo purge: how long soft-deleted and orphaned photo objects stay in the private bucket, and who may restore one
  - Leaning: Keep them (audit and complaints) until a retention job is chosen
  - When: Before launch
- **21.** Credit notes: who issues them once Q97 (invoice issuer) is decided, and whether they need a PDF (Q174)
  - Leaning: MechDost `CN` series for orders with a MechDost tax invoice; no PDF
- **22.** Settling an unsure refund by hand: a second person above an amount threshold (Q175)
  - Leaning: One finance user other than the requester, no threshold
- **23.** A second capture for an already paid checkout: refund request or dashboard only (Q176)
  - Leaning: Flag only; refund from the Razorpay dashboard
- **25.** Ustaad Network: udhaar / credit for mechanics (founder 2026-11-26: decide later; RBI digital lending rules apply)
  - Leaning: Only through a licensed lending partner or MechDost trade credit on its own invoices; never tied to Coins
  - When: Later
- **26.** Ustaad Network: job card and GST invoice for mechanics who are not workshop partners (founder 2026-11-26: decide later)
  - Leaning: Reuse the workshop job card (spec 06)
  - When: Later
- **28.** Ustaad Network: certificate upload as a verification proof (founder 2026-11-26: not decided)
  - Leaning: Off; owner attestation + vouches + staff approval
  - When: Later
- **29.** Device list housekeeping (2026-11-28): purge ended or long-idle `user_sessions` rows after N days; drop the old unused `sessions` table; monthly refresh of the DB-IP file by a timer instead of by hand
  - Leaning: Keep rows; leave the old table; refresh by hand (deploy runbook)
  - When: Row growth is small; no data is lost by waiting
- **30.** Mechanic network member: a "travel radius" column on `ustaad_members` (2/5/10/20 km, a Me setting), filled from the application at join (2026-12-01; today the radius lives on the application and the invite prefill)
  - Leaning: Keep it on the application only
  - When: Needs a member migration, the Me settings screen and discovery use; not needed for launch
- **31.** Mechanic Network transparency summary: a public monthly page of reports, removals and appeals (IT Rules monthly report is an SSMI duty at 5 million users; good practice earlier) — `docs/research/ustaad-trust-safety.md`
  - Leaning: Not now; the analytics page has the numbers for staff
  - When: After launch, when the network has a month of data
- **32.** Mechanic Network member review queues by level (Stack Overflow-style privileges: Bada / Master members review first questions and answers)
  - Leaning: Not now; staff moderate
  - When: Needs trust data and a few months of members
- **33.** Mechanic Network: queue filters in the URL; per-sender notification caps; the `ustaad_grievance` ticket kind with its own 24 h / 15-day timers
  - Leaning: Staff intake for grievances; filters reset on reload
  - When: Comfort and edge cases; grievances already have a path
- **35.** Shop spec filters (oil viscosity grade, battery Ah, tyre size): needs complete typed attributes (`products.spec`, variant size) before a filter helps instead of hiding products; asked 2026-12-21, **skipped** in the first filter release (decisions 2026-12-21). Raise when the catalogue has the attributes filled.

### Settled, kept for reference

- **1.** Payment methods at launch (COD + Razorpay vs COD only vs Razorpay only)
  - Leaning: Most probably COD + Razorpay
  - When: Later
  - Settled by 2026-11-26 "Cash on delivery only on request (founder ruling)": cash on delivery and Razorpay, cash only by approval
- **2.** Post-purchase P1 items at launch (exchanges, reminders, disputes, order chat)
  - Leaning: Probably include all (option 3)
  - When: Later (user, 2026-11-01)
  - Settled by 2026-11-13 "Business rules answered": service reminders, disputes and order chat; no exchanges by 2026-11-01 "No wallet; MechDost Coins; no returns or exchanges"
- **4.** Vehicle master data source (curated CSV vs licensed DB) — **decided 2026-12-01**: curated, sourced catalogue, admin-editable, grown from typed "Other" entries (`docs/research/vehicle-catalogue.md`)
  - Earlier wording: Vehicle master data source (curated CSV vs licensed DB)
  - Leaning: Most probably curated CSV, admin-editable, Vahan later
  - When: Later
  - Settled by 2026-12-01 "Vehicle catalogue and vehicle picker; closes pending decision #4"
- **8.** ~~Hindi UI at launch or P1~~ decided: both at launch
  - When: Done
  - Settled by 2026-10-31 "Admin control, checkout, partners, security, language"
- **13.** ~~"ux superpower" skill identity~~ confirmed obra/superpowers (2026-11-01)
  - When: Done
  - Settled by 2026-11-01 "Inbox walkthrough"
- **15.** Vehicle fields, commission, payment methods, post-purchase P1 — see rows 1, 2, 5, 9
  - Not a decision of its own: only points to rows 1, 2, 5 and 9; rows 5 and 9 are still pending above
- **16.** Hindi map: roads without `name:hi` in OSM show their local (English) name on `/hi` — keep, or hide them (inbox Q64)
  - Leaning: Keep showing the local name; refs (NH30) always
  - When: Before launch
  - Settled by 2026-11-13 "Business rules answered": English road names stay on the Hindi map
- **17.** Bulk quotes: attachments (≤ 5 MB images/PDF) and read receipts in the thread (spec 19)
  - Leaning: Build with Supabase Storage after launch
  - When: After launch
  - Settled by 2026-11-16 "Quote follow-ups: online payment, photos, read receipts": photos and read receipts built, PDF files refused (inbox Q190)
- **18.** Bulk quotes: online payment (Razorpay) for an accepted offer, and whether staff choose COD / online per offer
  - Leaning: COD only at launch; add online with the Razorpay live keys
  - When: After launch
  - Settled by 2026-11-16 "Quote follow-ups: online payment, photos, read receipts"
- **24.** ~~Notification priority per kind editable by admin~~ **Closed 2026-11-25: user ruled no; the code constant stays**
  - Leaning: Keep the constant until ops asks; then a per-kind override table read by `queueNotice`
  - When: After the first week of real use
  - Settled by 2026-11-25 "User rulings on the open questions (evening)"
- **27.** ~~Trade prices for verified mechanics~~ **Closed 2026-12-08 (founder): built as the admin-configurable "mechanic price on parts" (spec 07), switched off per city until the discount is set (Q-LADDER-1)**
  - Leaning: MechDost sets a trade price per variant per city; shop payout unchanged
  - When: Later
  - Settled by 2026-12-08 "Mechanic Network: Hunar Points, Ustaad Adda, five levels with unlocks"
- **34.** ~~Product photos for phones above about 2.4 DPR~~ **Closed 2026-12-03: founder chose "Cap phones at 800 px" (Q-IMG-2; decision 2026-12-03)**
  - Leaning: Leave it; measure the product page LCP after the 800 backfill first
  - When: When LCP on 3x phones still misses 2 s
  - Settled by 2026-12-03 "Phones capped at the 800 px product photo"

## 2026-12-13 - Admin shell ships: one side tree, workspaces, parts with ?tab=, live counts (founder approval)

Founder: "i do like this admin portal ui design u can directly ship it after its done just make sure to do the checks"; earlier "for the admin
demo i like the b ... i need to go to a whole different section from the top to go to another section" and "doesnt look like a mess ... doesnt
show me too much content". Decision: Option B (revised) is THE admin. Replaced: the 7-group flat side bar (`admin-nav-groups.ts`, 2026-11-24) by
`ADMIN_TREE` (Home plus six workspaces, collapsible, counts); the Overview tiles (2026-11-25) by the Home rows; the demo switch, Option A and
the sample-queue button are gone; sub-sections are declared by each section (`useSectionParts`, `?tab=`) instead of read from the page.
Counts come from `GET /v1/admin/overview` (new `roadsideNeedDispatch`). Top workspace bar: removed on purpose. Unchanged: tokens, fonts, radii, the
API as the only authority for permissions. Built now for Orders, Partners, Notifications; the rest of the anatomy is queued in spec 08.

## 2026-12-13 - No tick marks on selected controls

Founder, seeing the admin delivery queue tabs as outlined chips with a check on the selected one ("Coming back"): "i hate this
with a passion so this should be nowhere in the website"; confirmed it is "The check tick on the selected chip" (same family as
2026-12-10, the wishlist heart: "why the fuck does it show a right tick over that"). Decision: a selected, active or current control
never carries a check glyph or `Check` icon. Selected chip = accent-soft fill + accent border + accent-soft-text (bold); segmented
and radio filters = ink fill; condition buckets = their semantic pair plus a 1 px inset outline. The state stays announced through
`aria-pressed` / `aria-selected` / `aria-current` / the radio's `checked`. Changed: admin delivery queue chips, notification filter
chips, admin COD status filter, workshop inspection buckets, Ustaad jobs filter chips, size and pack picker, My Garage scope chip.
Kept (the tick means something else): done steps (order status timeline, refund steps, partner step rail, roadside tracker, garage
setup list, Ustaad level sheet and verification progress), approved/verified badges, "fits your vehicle" match chip, "code copied",
"location found", message sent/read, benefit bullet lists, the Accept order / accept request actions, the opt-in Saved tick
(`ui.save_tick_animation`, off by default) and the signed-in row. Guard: `apps/web/test/no-selection-tick.test.ts` (glyph
allowlist per file, lucide `Check` allowlist plus a selected-condition proximity check, locale scan, CSS scan). Rejected: swapping the
tick for a dot or underline (the fill and border already differ by at least 3:1; tokens test pins accent on surface, bg and accent-soft).

Follow-up the same day (accessibility review): the accent-soft filter chips (notification centre, Mechanic Network jobs, admin delivery queue) also carry `font-extrabold` and a 1 px inset accent ring when selected, and the unselected border is `input-border` (3:1) instead of `line-card`, so the state is not colour alone (WCAG 1.4.1) and the chip edge meets 1.4.11.

## 2026-12-13 - Recently viewed: one scrolling row with a gentle drift, kept to 20 (founder picked look B)

Founder, on the demo looks: "for the recently viewed i like the b version but like an autoscroll or something catching the users eye
would be better and also with a visible scroll but also we need to show only like the last 10 or 20 items ykwim we cant keep an
endless list". Look B (tinted panel of image-first tiles) is the look; the demo switch, look A and the old row grid are removed.

- **Layout:** ONE horizontal row (never a wrapping grid), scroll-snap, a visible thin scrollbar in theme tokens (`.recent-rail`; native on touch),
  keyboard scrolling through the tile links. Tile: picture, one-line name, price. Same data, Clear, the account switch and tracking.
- **Drift:** slow continuous drift (24 px/s) only when the row overflows; stops for hover, focus inside, touch or drag, off-screen, hidden tab,
  and `prefers-reduced-motion`; resumes after 8 s without the shopper touching the row; at the end it rests, then glides back to the start.
  Never moves focus. A visible Pause/Play button (en + hi) meets WCAG 2.2.2; it shows only when the row overflows and motion is allowed.
  Rules in `apps/web/src/lib/recent-drift.ts` (tested). No live region.
- **Cap:** `RECENT_MAX` 20 (was 10) kept per browser and per account (newest first, one entry per product; longer stored lists are trimmed on
  read); `RECENT_SHOW` 12 (now 8, see the next entry) shown on home, product, cart and the empty search; the account page shows all 20. Server and API use the same constant.
- Space is reserved while the cards load (no layout shift); the list stays a lazy chunk. New keys `recent.pause` / `recent.play`.

## 2026-12-13 - Recently viewed: fewer, bigger tiles; newest 8 (founder follow-up)

Founder: "the recently viewed looks good but maybe we are seeing a bit too many items ... reduce the number of items that render at once
and also increase the size a bit and also maybe look for more ui designs on the web". Research with fetched sources (links in the
session's `recently-viewed/research-2.md`; most retailer pages could not be read as a guest, so it rests on NN/g, Smashing, Baymard via
PageFly, the Hyva default and Shopify theme docs): five or fewer frames, a peek of the next tile, arrows or a visible scroll cue,
a visible Pause for anything that moves, placement near the page end.

- `RECENT_SHOW` 12 to **8** (home, product, cart, search); `RECENT_MAX` stays 20 and the account page shows all 20.
- Tiles by container width: about **2.3** visible on a phone (the peek invites swiping), **4** from 576 px, **5** from 768 px of container
  (about 200 to 230 px wide on desktop). Larger square picture, name up to two lines, price at 16 px. Drift, Pause/Play, visible scrollbar,
  reduced motion and the 20 stored are unchanged. Reserved height recomputed (no layout shift).
- NN/g and Smashing advise against auto-advance on mobile: resolved in the next entry (drift on desktop pointers only).

## 2026-12-13 - Recently viewed: drift on desktop pointers only, final polish (founder go-ahead)

Founder: "ok well this recently viewed does look better yeah u can go ahead with whatever u found on the research and u find it appropriate
and also make sure u r following the hard rules and the skills". Applying the research (NN/g and Smashing: no auto-advance on mobile):

- The drift runs only for a fine pointer that can hover (`(hover: hover) and (pointer: fine)`) and not under reduced motion. Phones and
  tablets with touch keep the peek and the swipe (about 2.3 tiles) and show no Pause button; the Pause/Play button shows only where the
  drift can run. Rules and tests: `apps/web/src/lib/recent-drift.ts` (`finePointer`).
- The glide back to the start is part of the drift loop (no timer), so pause, hover, focus and reduced motion always win; a scroll or focus
  the drift did not cause is the shopper's and restarts the 8 s quiet time.
- Accessibility review (accessibility-lead with keyboard, aria, contrast and performance specialists): list role on the row, scroll padding
  so the focus ring is not cut, a spoken separator between name and price, focus moves to Clear if the Pause button goes away while
  focused, a chunk-load failure drops only this section (error guard), no redundant aria-live.
- New client event `recently_viewed_drift_toggled { surface, on }` (spec 12); tile opens are the existing `reco_click` (algo `recent`).

## 2026-12-13 - Customers can search by area name: the PIN field takes "Mowa" (founder; builder, not pushed)

Founder, after asking "do we have the pincode for mowa? or for saddu?": "yes the customers should be able to search by area
name". Saddu is 492014 (its own post office); Mowa has no post office, and by our PIN polygons it is split between 492014
(south and east) and 492008 WRS Colony / Khamtarai (north and west). Customers know their area, not the PIN.

- **Data (migration 0160, table `pincode_localities`, spec 15 "Area names"):** every Chhattisgarh post office name of the
  India Post 2026 directory (4,385 head, sub and branch offices; GODL-India; the directory's own coordinates are unreliable
  and not kept), our Raipur neighbourhoods from `raipur-pincodes.json` (35, Hindi reviewed), and 13 curated aliases of
  well-known areas without a post office (`pincode-locality-aliases.json`, Mowa among them). One area name may lead to
  several PINs, one row each. Add-only seed `pnpm db:seed:pincode-localities [--dry-run] [--update]`, built reproducibly by
  `packages/db/scripts/build-pincode-localities.py`. RLS on, no grant to the Supabase roles; read only through the API.
- **How aliases get a PIN:** each lists approximate centre points; the build finds the PIN polygon that holds each point
  (`via = polygon`), or the nearest PIN centre when none does (`via = nearest_centre`). The points are the builder's map
  knowledge, not surveyed: confirm on a real map before relying on a row (queue Q-LOC-1). Mowa uses two points, one in each
  polygon, as the founder found.
- **Hindi (rule 10):** post-office names carry a rule-based transliteration marked `transliterated` (not reviewed by a
  person); aliases are `curated`; neighbourhoods are `official`. Queued Q-LOC-2: native review of the 4,385 names.
- **Search:** typo tolerant by design: names are folded to a sound key (`w`=`v`, `sh`=`s`, doubled letters, `aa`/`ee`/`oo`
  collapse, `kh gh th dh bh ph` fold; Devanagari long/short vowels and sibilants fold) and compared exact, prefix, word
  prefix, contains, then pg_trgm similarity. "mova" finds Mowa, "Shanker" finds Shankar. Min 2 characters, max 40.
- **API:** `GET /v1/geo/localities?q&locale&limit` (public, per-IP 90/min, READ_POLICIES `geo-localities` cached 5 min
  and cleared by PIN, workshop and roadside writes). Each hit: name (locale), PIN, the PIN's own place name, district, kind,
  `delivery` (from `pinDelivery`) and `roadside` (from `getRsaAvailability`).
- **UI:** one component `PinAreaInput` (ARIA combobox, no ticks, floats over the page so nothing shifts) in the checkout,
  account and quote address forms (shared `AddressFields`), the seller application, the workshop finder, the workshop
  booking form and the roadside request. Digits behave exactly as before; a letter turns the field into a search. Without an
  API (browser demo) it stays digits-only. The search code (and its Zod schema) loads on the first letter typed.
- **Mobile keyboard (lead, 2026-12-13):** the field keeps the numeric keypad by default (`inputmode=numeric`); a small icon button
  inside the field ("Search by area name" / "Use the number keypad", `aria-pressed`, filled when on, no tick) switches to the full
  keyboard, and typing a letter on a hardware keyboard switches it automatically. Picking an area returns to numeric.
- **Analytics (spec 12):** `locality_search {len, results}` and `locality_pick {kind}`; never the typed text.
- **Not wired yet:** the COD request panel PIN, the mechanic application and Mechanic Network join PIN fields (their PIN is
  plain input, decision 2026-12-10), the partner application form; no admin screen for editing locality rows yet
  (`admin_edited` is ready for it; Q-LOC-3).

- **A picked area never locks the PIN (founder 2026-12-13):** "make sure the area name to pincode isnt stubborn so like if the user feels the pincode from area name is wrong they can still edit the pincode while the area name would remain the same". After a pick the area name stays under the field ("Area: Mowa. You can still change the PIN code."); editing the PIN digits keeps it, only typing a new area name replaces it. In address forms a picked area fills an empty "Street and area" line (never overwrites typed text); both stay editable. The PIN input is never read-only (test in `pin-area-input.test.ts`).

## 2026-12-13 UI review round 2: text-field focus is a border colour, floating layers are judged at the page end (founder standing rules; builder)

Trigger: the founder asked "and also the ui review was it done?" and then "make sure u properly scrutinize the admin pages for the
ui consistency checks and other checks too". Standing rules: UI consistency is machine-checked (2026-12-01), fix findings without
asking, text fields show no highlighter (2026-12-10: "just remove the highlighter on the input box completely man").

- **Field focus (supersedes the "no highlight at all" detail of 2026-12-10 only where it left keyboard users with no sign).**
  Text fields still draw no outline and no ring. Focus shows as the field's own border turning `--color-focus-field` (ink on light,
  light ink on dark, 3:1 or better on field and page), one global rule in `globals.css`; an invalid field turns ink while focused
  and is red otherwise. A field with no border of its own (home hero search, header search palette) sits in a `data-focus-host`
  wrapper that changes its border or an inset bottom line on `focus-within`. The audit rule `focus` accepts this (it measures the
  border colour against the resting colour, two frames after the Tab press, because reduced motion still starts a transition on the
  next frame). No orange comes back, no outline is re-added.
- **`sweep-overlap` semantics.** A fixed layer (compare tray, privacy banner, assistant button) always covers what scrolls under it;
  it only counts at the last scroll position, where nothing can move clear. Sticky panels count everywhere. Exempt: bars, a wide
  sticky strip docked under the header (compare table header row) with its cells, controls of another fixed layer, sr-only text.
  The page ends with room for every floating layer (`body:has([data-compare-tray])` padding; page-end rule allows it). Rejected:
  keeping the old rule (1,861 notes, nearly all content passing under a floating button) or deleting it (the sticky /account
  menu bug is still caught).
- **Radius and spacing from tokens** in the header search palette (gaps 12/16 px, `rounded-hero/button/input/inset`, 24 px icons,
  48 px rows); product popover button sticks to the bottom of its sheet; search palette list is a named focusable group
  (axe scrollable-region); hi `PUC` is `पीयूसी`; the 28 missing 160 px vehicle thumbnails exist (garage rows no longer 404).
- **Coverage.** New row `API-ADM-ROLES` (ops manager, support agent, finance, city manager, catalogue manager over overview, orders,
  support, refunds, catalogue, settings; 390 and 1366 px); admin shell mocks for nine calls that were unmocked (the city picker,
  partner lists, payouts, search destinations, staff WhatsApp switch; audience and ops health answer 403) so admin rows stop failing
  with a P0 before their checks; audit filters `STATE_AUDIT_WIDTHS/THEMES/LOCALES` for the API audit; `STATE_AUDIT_BROWSER=webkit-desktop`
  (Desktop Safari) next to the iPhone run. Admin pages are NOT restyled in this change (the redesigned admin ships separately);
  the admin results are a baseline for it.
- **Results (2026-12-13).** Finding lines before to after, demo audit, production build: 1366x768 (230 rows) 696 to 0; 390x664
  (281 rows) 434 to 0; 1440 (134 rows light and dark, en and hi) 659 to 0 (rule counts in docs/progress.md). WebKit, iPhone 390x664 (94
  rows) and Desktop Safari 1440x900 (76 rows) over home, shop, product, cart, checkout, roadside, account and admin home: one real
  Safari-only bug (closing a panel did not return focus to its opener: Safari does not focus a button on click, so the page's focus sat on
  `main#content`; `panel-dismiss-runtime.ts` now treats a `tabindex=-1` container as no focus), everything else was audit timing
  (hydration and stress rows, components that appear after hydration), fixed in the harness. Admin baseline on today's admin (real-mode
  build, five sets, about 440 rows): 390 px light/en 87 of 87 and dark/hi 96 of 96 clean; 1440 px light/en 133 of 138 and dark/hi 119 of 123
  with only `c-row-align` (Ustaad console, Analytics workshop cards, 24 to 73 px) and `end-rail` (AI cost); at 1366x768 `end-rail` on
  every section (the admin side rail leaves its place at the page end on windows under ~1400 px tall because of the page-end area).
  Left for the redesigned admin: those two rules.

## 2026-12-13 - Database pool settings are guarded; outages cannot go silent (incident 2026-12-11/12)

Founder, 2026-12-12: "make sure these issues dont fucking happen again and properly save it and fix it". After ~30 h of 504s
on every database route (`docs/runbooks/incidents/2026-12-12-db-pool-504.md`; cause: the 6 h pool lifetime of 2026-12-10):

- Pool `max_lifetime` is 1 h again (this supersedes the 6 h of 2026-12-10 egress pass). The egress saving is not worth it
  until a longer lifetime is proven with the policy below.
- **Policy:** any change to the database pool or driver settings (`max_lifetime`, `idle_timeout`, `max`, `max_pipeline`,
  `prepare`, `fetch_types`, TLS, pooler mode or port) needs (1) a written risk note in the commit and `deploy.md` § 8,
  (2) a live soak of at least 2 hours watching API p95 and 5xx in System health, (3) a ready rollback (`./release.sh <previous sha>`).
- The pool heals itself (3 failures in 60 s swap it, `db_pool_recycled`); `/ready` is the deep health check (2 s, cached 5 s)
  and the API image health check; `release.sh` smoke-tests the new API slot and rolls back; Deploy re-checks publicly.
- No `statement_timeout` startup parameter: the transaction pooler drops it (Supavisor issue 1272); bounded client-side.
- Alerts must not depend on the failing thing: in-process outage watchdog (direct Meta + Resend), host systemd timer
  `deploy/watchdog` every 2 minutes (primary external check; the GitHub schedule is best effort and ran 1 to 4 times a day).
- Status report (founder 2026-12-13: "report to me on whatsapp every like 2 hours or so that the website is properly working
  and how many visitors/new users signed up"): every 2 h 08:00 to 22:00 IST to `OPS_ALERT_WHATSAPP_TO`, plus an email
  summary at 22:00 IST; admin settings `ops.status_report_enabled` (default on) and `ops.status_report_hours` (default 2).
  WhatsApp template `ops_status_report` (utility, en + hi) is not submitted yet: until Meta approves it only the email goes.
  Numbers only, no personal data; when the database does not answer the report says so.

## 2026-12-13 - WhatsApp gap audit: six more utility templates, shop order offers wired (founder; builder, branch `worktree-agent-aa7fb13a13cd93968`; not pushed)

Founder (2026-12-13): "yes we can switch on the newly approved whatsapp messages and also look if we need more messages". The
audit (spec 10 "WhatsApp gap audit") ranked every user-facing event. Decided as must-have and built (event switch default off,
nothing submitted to Meta until the founder sees the wording): order refund processed, service refund processed, service request
closed by staff, an accepted order cancelled (to the shop), a new service request (to the workshop), a roadside request needing
a mechanic (to dispatchers; answers Q-RSA-MECH-4 with a utility template, request code only). Also found and fixed: the approved
`partner_new_order` (`order.routed`) had no sender; routing an order now queues it for every active person of the shop.
Rules kept: codes only in params, no amount or personal detail, utility wording (no promo words), the one `queueWhatsApp` gate.
Rejected: a review ask after delivery and a coins-expiry reminder (read as marketing, about 7.5 times the price), a WhatsApp for
things the person just did on screen. Left as nice-to-have: shop reminder at half time, staff refund-overdue and new-ticket
alerts, workshop slot-accepted and estimate-decided, rider job withdrawn, application rejected (founder's earlier no stands).

## 2026-12-13 Mechanic Network: My orders and My services in the shell, reorder capped by stock (founder)

Founder: "in the mechanic network sidebar maybe we can add my order my service so mechanic can move swiftly between order and service page to his own order history and from that he can reorder too". Decision: two rail entries (and Me shortcuts / Home More tiles under 1024 px) open `/ustaad/orders` and `/ustaad/services` inside the network layout, reusing the account list components (moved to `components/account/record-lists.tsx`, one source for both places); no new colours, fonts or radii; no tick for the current entry (soft fill + `aria-current`). "Order again" already existed (spec 03/04, 2026-11-22); it now also caps quantities at deliverable stock and reports capped and unavailable lines (audit A-M8; the same cap applies to the guest cart merge). Not built: a price-changed list. The cart holds no price and prices are per PIN, so the sheet says prices are today's and the total is shown before paying. Order detail still opens the existing `/orders/<code>` page (its own frame), not a network copy.

## 2026-12-13 - Recently viewed: no Pause button; a once-only five-second intro drift (founder)

Founder: "yes we keep the auto scroll and only hovering over it would stop it or if we click on one of the items, like other sites do right".
No Pause/Play button. To stay inside WCAG 2.2.2 (Pause, Stop, Hide) without a control we use its exemption for moving content that lasts
five seconds or less: the row's drift is an intro, not a loop.

- **When:** once per page view, only for a pointer that can hover (`(hover: hover) and (pointer: fine)`), only when at least half of the row
  has first scrolled into view, only when the row overflows, never under reduced motion.
- **How long:** at most 4 s in total (`DRIFT_MAX_MS`, inside the 5 s exemption with margin; about 56 px/s, so under one and a half tiles; counted from the first frame of movement, kept across effect re-runs), then it stops for good: no loop, no glide-back,
  no restart after idle. Leaving the view, a hidden tab or the end of the row also end it.
- **What stops it at once and for the rest of the page view:** hover, pointer press, touch, a click on a tile, wheel or scroll, keyboard
  focus or a key inside the row. It never moves focus.
- Founder: "maybe the clear button could be a different colour? thats how most sites have it right": Clear is now a text link in the existing `accent-soft-text` token (#bf3c12 light, #ffb38f dark; the plain accent #ea5728 is only 3.6:1 on white, so the link token is used), no border or fill, underline on hover and focus, 44 px tap target. No new colour.
- Removed: the Pause/Play button, its strings (`recent.pause`, `recent.play`) and the event `recently_viewed_drift_toggled` (spec 12 updated).
  Tile opens stay the existing `reco_click` (algo `recent`).
- Rules and tests: `apps/web/src/lib/recent-drift.ts`, `apps/web/test/recent-drift.test.ts`. This supersedes the Pause/Play parts of the
  2026-12-13 entries above; tile sizes (about 2.7 / 5 / 6 visible), cap 20 and newest 8 are unchanged.

## 2026-12-13 — Five founder fixes (header hydration, hero, Ustaad titles, name casing, locked medals)

- **Locked medals:** not-earned medals are greyed (greyscale, faded artwork, lock icon, "Not earned yet" text), superseding the "dashed, never greyed" line of the 2026-11-30 redesign. Earned medals unchanged. No ticks.
- **Ustaad tab titles:** every `/ustaad/*` page sets its own title from `ustaad.pageTitles` ("<page> · <network name>", staff preview: page word only), via `ustaadPageMetadata`.
- **Name casing:** a person's name is shown exactly as typed, everywhere; no CSS or helper changes its case. The mismatch ("SATYAJIT SARANGI" vs "Satyajit sarangi") came from typing the name twice (account, network join); the join form now starts from the account name. Stored data is not touched.

## 2026-12-13 - Per-order "You save" on checkout, order list and receipt email (builder, branch `worktree-agent-a8070d1bc61e44576`; not pushed)

Founder, 2026-12-12: "ok so we need to add a per order saving aswell that would show to the customers".

- **Already built, reused:** the cart estimate and the order page "Your savings" panel (decision 2026-11-26) and the per-line MRP snapshot
  `order_items.mrp_paise` (migration 0101). **No new migration**, so old orders simply show their old figure or nothing; nothing is recomputed from today's prices.
- **Added:** checkout summary tile "You save ₹X on this order" (quote estimate + coupon + Coins picked, `checkoutSavingsPaise`), a small "You save ₹X" line on
  each order list row (`GET /v1/orders` now returns `savingsPaise`, same figure as the order page, batch query `groupSavingsTotals`), and a "You save" line in the
  `order_placed` email. All hidden at ₹0 and under the admin switch `customers.savings_enabled`. Analytics: `savings_viewed` surface `checkout` (band only).
- **Kept:** the cart label stays "Estimated saving vs the maker's printed MRP" with the amount beside it (honest estimate, admin-editable). The new lines are locale-file strings (not
  admin-content keys); queued as a nice-to-have if the founder wants to edit them.
- Spec: 03 "Per-order You save on every surface", 10, 12.

## 2026-12-14 - Refunds, Support inbox and Roadside queue use the shared admin list components (builder, branch `admin-b-components`; not pushed)

Founder approved revised Option B ("ship it after checks"). The three busiest sections now use `ListFilterBar`, `DataTable`, `SidePanel` and
`MoreMenu`; detail moved from in-place expansion to the side panel; every action, API call, version and permission check is unchanged. The
interim DOM filter layer is switched off for them (`hasOwnListFilters`) and stays for the other sections until they convert. Primary header
buttons ("Review next", "Open next", "Dispatch next") only open the first row. Roadside status chips mean "either"; all other chips AND. Spec 08
"Admin shell" and design-system "Admin list pages" updated.

## 2026-12-14 - Orders and Services (API) join the shared admin list components; audit rules c-row-align and end-rail (builder, branch `admin-b-rest`; not pushed)

Founder: "i do like this admin portal ui design u can directly ship it after its done just make sure to do the checks and stuff".

- **Orders and Services (API)** use `ListFilterBar`, `DataTable`, `SidePanel` and `MoreMenu` like Refunds, Support and Roadside: ONE primary header
  button ("Route next", it only opens the first row), More = Refresh, real chips (Orders: outside delivery area, sell on order, offered
  before, agent delivery; Services: at home, no workshop yet, waiting for the customer, two-wheeler, four-wheeler), the routing card becomes
  the panel body, the footer holds the two ways to end the order or request (their forms open in the body). Actions, versions, permissions
  and API calls are unchanged; `hasOwnListFilters` is true for them when signed in.
- **Not converted this round** (left, same pattern): Partners list, Customers accounts, Catalogue products, Coins activity. Customers is a
  server-side search form, not a list, so it needs its own design (search result table + panel) before it can use `ListFilterBar`.
- **Interim layer** (DOM text filter, Show all, Compact, Details) therefore stays; its buttons were 36 px high (audit rule c-height) and are
  now 44 px. Remaining users: every section not listed above, the Roadside settings tab, and the browser-demo screens.
- **c-row-align:** side-by-side cards now share rows through `.card-rows`: Ustaad console analytics sections (`ul.card-rows` of `li > section.card-rows-item`),
  workshop stat tiles (`BulletBar rowItem` plus a note row), and the "Where the work happens" card keeps its bar below the pairs.
- **end-rail:** the admin shell is a flex column and its grid fills the window height (`flex-1`), so the side rail's column reaches the page
  end on short pages; the rule was not reproduced on the audit rows at 1366x768 in this build before the change.
- **Audit:** new row `API-ADM-TABS` opens every declared `?tab=` part (49 parts x 2 widths); shell mocks answer `/admin/overview` and `/feed`; header search
  button name now comes from its visible text; the Ctrl K hint uses the button radius.

## 2026-12-14 - Database pools: plain pool only; the self-healing wrapper is removed (incident)

- The self-healing pool shipped 2026-12-13 made uncached database requests hang ~40 min after start (1,402 x 504 in 6 h) and recycled the worker pool 26 times, failing every sweep. Both API and worker are back on the plain `createDb` that ran 18 h without a fault; the deep health check is detect-only. Write-up: `docs/runbooks/incidents/2026-12-14-self-healing-pool-504.md`.
- Policy: any change to how connections are created, wrapped, recycled or health-checked needs a watched soak of at least 2 h under real load before it ships (extends the 2026-12-12 pool-settings policy).
- Founder 2026-12-14: "schedule a daily restart of all the server worker,api,web at like 2:30 am ist daily" — installed as `mechdost-nightly-restart.timer` (21:00 UTC): API and web via `release.sh` (zero downtime, smoke test, rollback), worker restarted in place. Redis is not restarted (it holds the page cache and rate limits and was healthy).

## 2026-12-14 - Partners, Catalogue, Coins and Customers on the shared admin list components; headers checked (builder, branch `admin-b-rest2`; not pushed)

Founder: "i do like this admin portal ui design u can directly ship it after its done just make sure to do the checks and stuff".

- **Same pattern, four more sections (real sign-in):** `ListFilterBar` + `DataTable` + `SidePanel` + header primary + More menu. Partners list is one table
  for shops, workshops and mechanics (the three old stacked lists are no longer mounted; their detail cards open unchanged in the panel). Catalogue
  products show a 48 px photo, SKU, category and MRP from; the panel is a summary whose one action opens the existing full editor. Coins activity has
  credit/debit, ledger-kind and date chips and a ledger-entry panel. Customers keeps the server search but it is now the filter bar's search box
  (debounced 450 ms, from 3 characters, newest answer wins, not stored in the filter memory because it can be a phone number); results in the table,
  the customer in the panel. Every action, version, permission and API call is unchanged.
- **One API extension, no new permission:** `GET /admin/catalogue/products` returns `sku`, `mrpFromPaise` and the cover `photo` per row and accepts
  `category` and `missingPhoto` (repo `listAdminProducts`, one extra indexed query per page of at most 100 ids). Tested in `packages/db` and `apps/api`
  (including the marketing role getting 403). Customers needed no API change, so no new role-leak test; the existing ones cover the unchanged route.
- **Interpretations recorded:** "in stock / not for sale" is the product's live status (stock is per shop offer, not a product property); the Partners
  "delivery" kind is not in this table (delivery agents have their own section); a Partners city chip is queued because shop and workshop rows carry only the
  city id (the API must send the city code). Both are in spec 08 "Left to build".
- **Interim DOM filter layer:** off for these four (and the ones before). It cannot be deleted: Quotes, Applications, Reviews, Coupons, Delivery, Staff,
  Audit, Garage, Ustaad, Errors, Usage, Exports, the other Partners parts, the Roadside Settings tab and every browser-demo screen still use it. Remaining
  users are listed in spec 08.
- **Content, Layout, Notifications:** headers are the shared one (title, one-line purpose in `adminHeader_*`, declared parts as tabs, no header action of
  their own); editor bodies untouched; a test pins the purpose lines (en + hi) and that no editor adds a page title or a second header action.
- **`f-sticky-cover` on Layout → Search pages at 390 px (the open P1):** not a missing bottom padding (the shell already reserves 80 px under the last
  control). The "covered" input sat inside a closed `<details>` (a destination's keyword box): its body keeps a layout box (`content-visibility: hidden`) but is
  not painted, and the audit counted it. The audit's `visible()` (`e2e/state-audit/fit.ts`) now ignores the body of a closed `<details>`; a guard test pins it.
  `API-ADM-TABS` at 390 px: 44 of 44 pass (was 43 of 44).

## 2026-12-14 - Founder answers (afternoon) and the reverted DB release

- **Q-DCODE-WA-1: keep the delivery code OFF WhatsApp** for now ("we dont really have access to send otp on whatsapp yet but we still send the link on whatsapp"). The order link keeps going out on WhatsApp; branch `worktree-agent-a170ebd3317bebe41` stays held.
- **WhatsApp AI: open to all customers** (it already was: `whatsapp.ai_autoreply` on, empty test list = everyone) **and make it sales-oriented**: invite unregistered numbers to sign up, suggest real catalogue products, answer first, never on complaints or after a "no" (builder branch, ships after checks).
- **All WhatsApp notifications on:** checked 2026-12-14: every catalogue template approved by Meta (99 language versions), all 82 admin notification events on in en + hi; ops alerts and the status report send directly (on by default). Per-user WhatsApp opt-outs still apply.
- **Ship admin Option B and the DB fix live once they pass all checks** (founder). Items 2-6 and 8-10 of the open-items list: later (`docs/open-items-2026-12-14.md`).
- **DB release 366df2d60 was cancelled before deploy and reverted on main (e1b2e1764):** a server trial with transactions showed `max_pipeline: 0` makes postgres.js refuse every transaction (`UNSAFE_TRANSACTION`: `sql.begin` only reserves the connection inside the `sent.length < max_pipeline` check). The work is on branch `fix/db-pipeline-deadline`; v2 patches postgres.js so the reservation always runs, and ships only after server trials of bursts, transactions, savepoints, reserve, cursors, idle gaps and the deadline cut.

## 2026-12-14 - Reply deadline on every pooled connection, warm ops connection, watchdog auto-heal (founder approved)

- Founder 2026-12-14 ~11:50 IST approved all three ("yes we can do the 1 … yes we can do the auto heal and yes we can do 3 too, just make sure they dont increase my cost and they dont break anything / do any outage").
- **Reply deadline** (`packages/db/src/guarded-socket.ts`): every connection behind the transaction pooler is destroyed when a query gets no byte back in time (API 30 s, `DATABASE_REPLY_DEADLINE_MS`; worker 130 s, above `statement_timeout`); postgres.js rejects the waiting query and opens a fresh connection. Root cause of the 2026-12-13/14 hangs (`docs/runbooks/incidents/2026-12-14-db-hang-root-cause.md`). The TLS upgrade moves into the socket factory with the same verify-full CA check. Idle connections are never touched. Cost: none.
- **Warm ops connection** (Q-AUDIT-2): the worker's one-connection ops pool gets `select 1` every 4 min (`keepPoolWarm`), so it is never idle long enough to be dropped; `ops_apply_failed` every 10 min should stop. Cost: ~360 tiny queries a day.
- **Auto-heal**: the host watchdog asks for a restart after 2 failed rounds; `run.sh` starts the nightly-restart unit (blue/green swap with smoke test and rollback, worker restart). At most once per 30 min, twice per incident, then alert only. Opt-in by `WATCHDOG_AUTO_HEAL=1` (run.sh sets it; the GitHub uptime workflow never heals). `release.sh` now takes a lock so two swaps never overlap. Cost: none.
- Shipped under the 2026-12-14 policy: live read-only trial of the new connection code against production (TLS verify-full, a 35 s query cut at 30 s and the pool recovering, 6 and 11 min idle gaps), then the deploy with a 2 h watched soak; rollback `./release.sh <previous sha>`.
- The nightly restart's "uncached" check used `?nightly=`, which the cache drops from its key; now area search with a fresh `q`.
- **ROOT CAUSE found during the trial (2026-12-14):** postgres.js 3.4.9 `max_pipeline: 1` (set 2026-12-07 as "one query at a time") still sends a SECOND query down a busy connection, and the Supavisor transaction pooler sometimes never answers it. Proven on the production server with a read-only trial container: bursts of 10 on a 2-connection pool hung 4/10, then 10/10, 10/10 with `max_pipeline: 1`; 10/10 answered every time with `max_pipeline: 0`. The reply deadline could not catch it (the stuck query was written while the first query's timer was armed, and the first answer disarmed it). Fix: `POOLER_MAX_PIPELINE = 0` (truly one query per connection; extra queries wait in the pool's queue). Same trial with the guard: 5 s query passes, 35 s query cut at 30.0 s, recovery 97 ms, reads after 6 and 11 min idle fine. Tests: `packages/db/test/hung-connection.test.ts` (fake server with slow answers records at most 1 query in flight per connection; the old setting records 2+).
- Lesson: local trials on the office PC are unreliable (module loads stalled up to 6 min, timers fired minutes late, DNS errors); connection trials run on the production server in a throwaway read-only container.

## 2026-12-14 - WhatsApp assistant sales mode and UTM-tagged bot links (founder)

- Founder 2026-12-14: "open it to all customers and also make it like sale oriented so it tries to get more customers to sign up and also to promote products to them" and "we will add utm links from the whatsapp atleast, so basically the users that come from the whatsapp bot messages, so we can know the whatsapp bots conversion rates".
- Decided: the auto-reply stays on for everyone; admin switch `whatsapp.ai_sales_mode` (default on) adds product suggestions (max three, real catalogue names and prices) and one server-built sign-up invite per conversation for numbers with no account. The question is always answered first; sales stop after a "no", a complaint, an order/money problem, a hand-off or ticket; no outbound marketing, no templates (24-hour window unchanged); no invented offers, prices, stock or delivery promises.
- Every link the bot sends carries `utm_source=whatsapp&utm_medium=bot&utm_campaign=assistant&utm_content=<signup|product|faq|order|support|page>` through one shared helper; the web keeps a consented, 30-day first touch and attaches it to the client sign-up and order events. Own analytics events `assistant_signup_invited`, `assistant_products_suggested`. Admin editing of the invite wording is not built (no text setting type); the wording is in the locale files and extra promotion facts go through Admin → Chatbot → Notes (queued as Q-WA-SALES-1). Spec 18 "Sales mode", spec 12 "WhatsApp bot attribution".

## 2026-12-14 - Raipur mechanic pilot page at /raipur (founder)

- Founder: upload his landing page so it opens at `www.mechdost.com/raipur`, out of the main menu, shared by direct link, in Hindi and English, responsive, small UI improvements allowed.
- Decided: Server Component route `[locale]/raipur` (English `/raipur`, Hindi `/hi/raipur`), inside the normal site header and footer. Not in the header, footer, tab bar or sitemap; indexable with canonical + hreflang. The switch English | हिंदी is on the page (full load like the footer switch, scroll kept in `sessionStorage`).
- Built from existing tokens (navy, `accent-button` for the offer card so white text keeps AA in both themes, `whatsapp`, `tone-*` icon tiles, `hero-copy`). **No new colour, font or radius.** The founder's Mukta font and raw hexes are not used (Manrope, DM Sans and Noto Sans Devanagari already cover Hindi).
- No sticky bottom WhatsApp bar: three fixed elements already share the phone bottom (tab bar, assistant button, compare tray).
- Copy in `raipur` + `seo.raipur*` locale keys; admin editing deferred (Q-RAIPUR-1, default: locale files). Events `raipur_*` in `packages/shared/src/raipur-events.ts`.
- Copy flags queued, text unchanged: "100% असली पार्ट्स" (Q110 legal review of "genuine"), the Rs 100 offer is applied by hand on WhatsApp orders (no coupon), Castrol and SKF are named although the live catalogue import covers Exide, Amaron, Tata Green, CEAT, MRF, Apollo, HP, BPCL, Servo only (Castrol and SKF exist in the demo seed), "20 साल का डिस्ट्रीब्यूशन अनुभव" is the founder's claim to confirm.

## 2026-12-15 - Audit follow-ups (Q-AUDIT-1)

- Support phone and WhatsApp number are admin settings in Company details (hard rule 8); the built-in numbers in `lib/site.ts` are only defaults. WhatsApp follows the phone when not set.
- A roadside bill question opens only through `POST /roadside/requests/:code/dispute` (ownership + city switch); the generic ticket route refuses the kind (422 USE_ROADSIDE_DISPUTE).
- Idempotent Ustaad creates replay once on the idem unique index instead of answering 409.
- Ustaad upload route limit is a flood guard (300/day) above the admin setting; the setting is enforced by the repository counters.

## 2026-12-14 - WhatsApp photo lookup built and switched on (founder)

- Founder 2026-12-14: "build it and switch it on and remind me to test it once its done" and, for the test set, "we can maybe test from photos on the web". Phase 1 of `docs/research/whatsapp-part-identification.md` (all-digit part numbers, availability wording, sign-up `next`) is deferred.
- Decided: a customer photo of a part or label is read by Haiku 5.5 (Sonnet 5.5 once when unsure), matched in code against the catalogue by printed number, and answered from catalogue rows only in three tiers (exact card, up to 3 similar rows "please check the label", ask for a clearer photo). A non-part gets a refusal and no search. Admin switch `whatsapp.ai_photo_lookup` defaults **on** (the research proposed off until an eval passed; the founder overrode, so all guardrails stay on): 15 photos per number per day, INR 50 per day photo budget (own `ai_usage_events` feature `assistant_photo`), privacy line on the first photo reply, nothing stored but the media id and outcome codes.
- Added beyond the research: an **exact needs two agreeing reads** (cheap then stronger model quote the same number; else "similar"). Cost: about INR 0.7 more per exact photo. It was added after the first eval run scored a wrong-exact that turned out to be a wrong ground-truth label (the brand site reuses one Premio photo printing 40B20R), so the eval has not yet shown a real misread; kept because a wrong part cannot be returned. Remove it only if real mechanic photos show no one-letter misreads.
- The caption is never sent to the model or stored (smaller injection surface); extracted text is not stored (the research suggested keeping masked fields).
- Eval 2026-12-15 (69 public web photos, INR 8.0, in-memory catalogue): see progress.md. Limits: web catalogue shots are clean product images, many without a printed model number, so exact rates are low and not a proxy for greasy workshop photos; a real-mechanic set is still the gate for trusting the numbers (Q-PHOTO-6).

## 2026-12-15 - release.sh pulls only missing images (nightly restart failed)

- The first nightly restart (02:30 IST) failed: `release.sh` always ran `docker compose pull`, and the registry login a deploy makes has expired by night ("unauthorized"). The live slot was never touched (site stayed up), but the swap did not happen, and the watchdog's auto-heal (which starts the same unit) would have failed the same way.
- Fix: `docker compose pull --quiet --policy missing` (Compose v5): the image already on the server is used; a deploy's new tag is still pulled after its login. Proven on the server: missing-policy pull of the running tags → "Skipped, already present", exit 0; plain pull → unauthorized.

## 2026-12-15 - Admin Option B: what the default view shows (release check)

- The Services section opens on the part that needs attention (requests the workshop declined, with the count in the side tree and the header); every request is one tap away in "All service requests" (the 2026-11-14 UI review rule that the section lists every request stands: it is the part, not a default filter that hides it). Nothing that needs a decision is hidden: declined requests, requests to route and roadside dispatch show first. The demo `state-matrix` and the U4 test follow this (open the part; the home feed shows a row only when something waits, so the test seeds one pending price change).
- A side-bar click in the admin starts the new section at the top of the page (the section header is sticky under the top bar), so the no-reload test asserts that the frame survives and the new section title is in view instead of a kept scroll offset.
- Number fields in Settings and in the Ustaad settings show keyboard focus on their frame (border turns ink); native checkboxes and radios in the admin are 24 px.

## 2026-12-15 - WhatsApp assistant: part numbers, delivery answers, registered or not (founder)

- Founder 2026-12-15: "for delivery ask them to like register on the website and also just say that we deliver in 1 day on specific raipur pincodes and also i want the bot to keep context of wether the user is registered or not and if they are then it should treat them like that and if they arent then the chatbot should try to get them to register and also build all of it yes". On the PIN wording: "it should just say that in word and not specify". On the website: "Yes, 1 day everywhere".
- **Supersedes "the sign-up invite goes once per conversation" (2026-12-14):** a number with no account is invited at most `whatsapp.ai_signup_invites_max` times (admin, default 3, 0 = never) in the 24-hour conversation, never in two replies in a row, always after the answer, with a reason that fits (order this part, delivery, track, general). Still none after a "no"/"stop", a complaint, refund, order or delivery problem, or in a hand-off. Registered numbers are never invited and are greeted by first name once. Registered or not is read again for every reply. Only the sender's own number is used.
- Delivery: the 1-day PIN list is the admin setting `delivery.one_day_pincodes` (default the five Raipur PINs served today) and is never printed; the bot says in words that selected Raipur PIN codes get 1-day delivery for parts our shop has listed, and asks for the PIN. 1 day is only true for a shop offer: sell-on-order products (about 860 of 1,220) keep their own 2-4 day range. A PIN outside the list never gets a 1-day promise. The bot and the product card read the offer's real lead time, so they agree with the site; the lead sets the shop's lead to 1 day for those PINs in production (not done by this change).
- Part numbers (Phase 1 of the part identification research, un-deferred by this request): all-digit numbers, numbers inside sentences, Hinglish part words, "available to order" instead of any stock claim (stock tracking is off, 2026-12-10), sign-up link returns to the product page through the login page's `next`.
- Buyer words ("replace", "broken", "kharab", "toota", "galat") count as trouble only together with an order word; a plain delivery question is not trouble.
- Eval (`eval:assistant`, 43 cases, real model): see progress.md. Open for the founder: the website places that still show other day counts (progress.md).

## 2026-12-15 - WhatsApp: a part nobody could match is worked around, never denied (founder) and one last outgoing check

- Founder 2026-12-15: "for the chatbot if it doesnt understand some number or part then i want you to like not instantly deny but rather try and workaround it and get the customer to register and then search on the website"; "make it smart". Supersedes "if it isn't in the catalogue, say so plainly" (research A3).
- Decided: looser searches in code with near matches shown as "may fit", a guess of the part kind from a typed pattern list (said as a guess), one narrowing question, a website link whose search is checked to have results, the sign-up invite with that page as `next` (guests only, within the invite maximum), a second miss on the same part ends the questions (website plus the way to a person), photos the same. No claim that we have, can get or will call back about the part; there is no single-part request feature (Q-WA-UNMATCHED-2).
- Privacy (security review 2026-12-15): the missed-part event holds codes only, never the part number or any customer word; the recogniser never reads phone, Aadhaar-style, registration, GSTIN, e-mail or UPI shapes as part numbers; second-miss detection is in memory from the thread. A "which parts are asked for" report for staff is proposed, not built (Q-WA-UNMATCHED-1).
- Review 2026-12-15: every outgoing message passes the one function `finalizeOutgoing` (PIN list, stock claims, denial of a missed part, invites to members), on WhatsApp and the website chat.

## 2026-12-15 - Delivery promise, WhatsApp part lookup Phase 1 (founder)

- **1-day delivery in selected Raipur PIN codes.** The bot says it in words and never lists the PINs ("it should just say that in word and not specify"), then asks for the customer's PIN. Website too ("Yes, 1 day everywhere"): Shourya Enterprises' lead time set from 2 days to 1 for 492001, 492004, 492006, 492007 and 492099 through `setShopCoverage` (audited, shop version 3, delivery charge unchanged at Rs 40). The other 16 PINs stay at 2 days.
- **Sell-on-order products stay at 2-4 days** ("keep those at 2-4 days"): 860 of the 1,220 live products have no shop listing, so neither the site nor the bot promises 1 day on them.
- **Phase 1 approved** ("build all of it yes"). The bot keeps track of whether the sender is registered: registered customers are treated as such and never invited; others are actively invited to register (at most 3 times in 24 h, never two replies in a row, never after a no, a complaint or a hand-off). This replaces the once-per-conversation rule of 2026-12-14.
- **Raipur page icons:** the three product cards use the site's own category drawings (`KindTile`: battery, lubricant, bearing), as on the home tiles and in the shop, instead of the copied line icons ("the sites own icons indeed").
- **Bot, unmatched part:** never a flat denial. It retries a looser search, asks one question, gets the customer to register and gives a website link that has results; it never claims we have the part.

## 2026-12-15 - Price history on product pages (founder)

- **Version A chosen** ("we can go with A and yes we can go ahead with the lowest price line asw"): a "Price history" link by the price opens a panel (bottom sheet on phones) with one plain sentence, 30/90 days, a stepped line, lowest and highest, and the list of changes. Demo: `docs/design/price-history-2026-12-15/index.html`.
- **"Lowest price in the last 30 days"** shows beside the link only when it is true: 30 full days of records, the price was higher at some point in them, and today's price is the lowest. No predictions and no "should you buy" advice. Price never changed: one sentence, no chart.
- **Recording covers sell-on-order products too.** Until now `variant_price_daily` held only shop-listed packs (749), so 860 live products had no history. 2026-12-12 is missing for all packs.

## 2026-12-16 - WhatsApp updates switch, STOP NOTIFICATIONS, welcome message (founder)

- **One switch, two doors.** The Account -> Notifications "WhatsApp updates" switch and the WhatsApp messages "stop notifications" / "start notifications" (en, Hindi, Hinglish; whole message only) read and write the same `notification_preferences` row. Founder: a bare STOP does NOT stop anything; it ends sales talk and gets one explanation saying how ("STOP NOTIFICATIONS"). "if they say stop notifications on whatsapp their button for whatsapp notification on the website should also get switched off."
- **Security rulings from review.** The opt-out list stores a keyed index (data index key, purpose `whatsapp_optout`), not a plain hash; with no key, non-service messages are not queued (fail closed). A failed opt-out returns 5xx so Meta redelivers, applied once. Choices are ordered by time (whole seconds, off wins in the same second, stored time = the later, future times capped, stale = no change and no confirmation). Linking a number to an account can only turn updates off. Both records (account preference and number entry) are checked when queueing and again at send time.
- **Welcome message.** `account.welcome` (`account_welcome`) is queued once per new account when the profile step saves the first name; default off (the lead switches it on after a test). Meta recategorised it to MARKETING on 2026-12-16: it goes only to people with marketing consent, decided from the live saved category (unknown = marketing), re-checked at send time. Not resubmitted. Welcome email: setting `notifications.welcome_email`, default off, verified address only.
- **Privacy and messages policy text** now names STOP NOTIFICATIONS (en + hi). Docs: specs 10, 01, 12, runbook whatsapp-templates.
- **Plain welcome `account.ready` (2026-12-16, founder-approved, submitted to Meta as utility, pending).** One catalogue entry, no button. A new customer gets at most one welcome under one dedupe key: the fuller `account.welcome` if switched on, approved and (as Meta counts it as marketing) the person gave marketing consent; otherwise `account.ready` if switched on, approved and still utility (or consent). Both default off. Spec 10, runbook whatsapp-templates.

## 2026-12-15 - Wishlist heart (founder)

- **Shop and product page:** "pop with ring" when a product is saved (a 320 ms bounce as the heart fills, one ring that fades in 420 ms); nothing on removing. No tick, none under reduced motion.
- **Wishlist page:** version B, the filled heart replaces the bin ("i like pop with ring and the B for the wishlist page"): it empties, the item slides away, and Undo brings it back. The empty page's heart beats once.
- **Saved items open for staff accounts too:** the heart in the shop saved products for them but the page sent them to the admin and their menu had no link (defect found when the founder asked how to open it).
- Demo: `docs/design/wishlist-heart-2026-12-15/index.html`.

## 2026-12-15 - Correction: 860 live products have no customer price

- The entries of today that call the 860 live products without a shop listing "sell-on-order" are wrong. They have no admin price and no shop price, so customers see the MRP and "Out of stock" and cannot buy them. No pack is sold on order today. The 2-4 day rule applies once they get a price. The founder is asked whether to prepare a price sheet (`docs/runbooks/price-sheet-import.md`).

## 2026-12-15 - Assistant review round 2 (lead and security review)

- Facts the customer already gave are kept in code and never asked again; the fixed questions come from what is missing, and the vehicle is recognised from the catalogue's own vehicle data. The honesty guard cuts only the offending sentence. With no PIN known, "1 day" is always said as "in selected Raipur PIN codes" (enforced in `finalizeOutgoing`). Prices are always `₹4,321`. The reply language follows the customer's original words and the thread. An oil grade, tyre size or battery size is searched and shown, then one question. Upset customers get no pitch or invite; buyers still do. PAN, IFSC, licence and glued phones are personal ids. A long sign-up search is shortened, never lost.

## 2026-12-15 - Assistant review round 3 (second independent review)

- The vehicle lookup is a cached index with bounded input (a sender cannot stall the worker). A "1 day" claim needs the customer's real PIN in the admin list and a shop-listed product, else it is replaced by that PIN's real answer or said for the selected PIN codes (more phrasings, Devanagari digits). Prices are rewritten only when clearly one price. Codes that look like a personal id are checked against the catalogue first. More upset phrases are trouble. A reply that stops mid-sentence is trimmed to its last whole sentence.

## 2026-12-16 - Assistant review round 4 (final review of 7dc949726)

- The customer's PIN is computed once per reply (newest message wins) and passed to both the answer and the last outgoing check. The "trim to the last whole sentence" rule is removed (it broke normal text); the cut-off seen in conversation 12 was a written web address, now removed with its introducing word. A product we order in says its real days when no PIN is known. A follow-up promise is cut at the clause, never taking a price, phone number or safety text with it. More upset phrases, and trouble in any of the last three messages, keep sales and the fixed delivery answer away. A 150-reply corpus and a property test guard the output rules.
- **2026-12-16 review fixes (WhatsApp switch).** A shop, workshop, rider, mechanic or staff member who switches updates off also loses their work messages; the confirmation, the website (before saving) and an in-app notice to staff say so (Q-OPTOUT-1 asks whether work messages need their own switch; default as built). The website change is one transaction with an audit row (no number). A missing opt-out index key raises an ops alert as well as an error log. Rotating `DATA_INDEX_KEY` voids number opt-outs (runbook).

## 2026-12-16 - Assistant live findings (website chat)

Earlier replies are verified data and the assistant never talks about tools or checks (prompt + context line + outgoing check). A delivery question asked with a product still gets the PIN's real answer. The website chat uses the same unmatched-part flow as WhatsApp, with links as `links`. Spec 18.

## 2026-12-15 - Idle catalogue reads cut; Home feed tabs swap in place; one Ustaad menu per account

- **Catalogue cache time 60 s to 600 s** (`CATALOGUE_REVALIDATE_S`), web health check on `/api/health` instead of `/`. Cause and arithmetic in spec 16 "Idle catalogue reads". Every catalogue write already clears the tag in both caches; added the worker's busy-time-ended sweep and `pnpm ops:purge-cache` for scripts. Checkout still re-prices and refuses a changed total (`PRICE_CHANGED`). The home page still rebuilds each minute, so the product mix rotation (decision 2026-12-10) is unchanged. API `/ready` keeps its `select 1`.
- **Home For you / Following** swaps in place (spec 23 § 5.1): no skeleton, nothing outside the list moves; a staff reader's menu comes from a UI-hint cookie (`md-ustaad-reader`: constant, no identity, grants nothing, cleared at sign-in and sign-out) plus `/ustaad/me`, and a failed `/me` no longer flips it. My network tabs and Top Ustaads filters switch the same way (remembered lists, old list kept until the new one is ready).
- **Web health check = `GET /api/health`** (renders nothing). A page that fails to render is still caught before a switch (`release.sh` requests `/` from Caddy's network, aborts on failure) and continuously by the outage watchdog; the database by the API's `/ready`.
- **Prefetch on intent, and a limit on heavy list reads** (burst of 2026-12-15): links prefetch on hover, focus or touch only; at most 4 catalogue list queries run at once per API process; `/ready` retries once when heavy reads are in flight. Spec 16 "Burst of list reads". No migration proposed; the query rewrite and index check are proposals (spec 16).

## 2026-12-16 - "1 day" on the product page

The product page, info button and size picker say "Delivery in 1 day in selected {city} PIN codes" only when the API marks the offer (`oneDayCity`: admin list not empty and a shop's real lead time for those PINs is 1 day). The web never hard-codes days or the city; PIN codes are never shown. "across Chhattisgarh" removed from the delivery string. Spec 02.

- **Recording covers sell-on-order products too, as soon as one has a customer price.** Until now `variant_price_daily` held only shop-listed packs (749 recorded a day). Checked in production 2026-12-15: there are NO sell-on-order packs with a price today (the other 860 live products have no customer price at all, so they have no history and show no link); the recorder is ready for the day the admin prices them. 2026-12-12 is missing for all packs.
- **Built 2026-12-15 (details in spec 02):** the recorder shares the catalogue's on-order rule (one definition); the read is `GET /v1/catalogue/products/{slug}/price-history` (day and price, at most 90 days, today = live price); an unknown gap breaks the line and only an equal-price gap is bridged; the lowest-price line is one pure shared function; admin switch `catalogue.price_history_enabled` (default on); chart colour alias token `--color-series` (the existing accent button and light accent, no new colour). Known limit: one record a day can miss a same-day dip; fix options are in spec 02 and queued as Q-PRICEHIST-1 (record the day minimum).
- **Review fixes 2026-12-16 (the claim must be true):** (1) one predicate for "a price a customer can pay": the recorder uses the catalogue's `BUYABLE_OFFER` and admin-price rule; a table test runs recorder and `cityPackPrice` over the same fixtures. (2) A day's row holds the day's LOWEST price: the hourly run and every writer (admin city price, price-request approval, shop offer price/stock/on-off: bulk list, CSV, partner approval) may lower today's value in their own transaction, never raise it; migration 0164 replaces the no-update trigger so only lowering today's row (IST) is allowed and past days stay frozen; the hourly run is skipped when no price input changed (`recordDailyPricesIfChanged`). Q-PRICEHIST-1 is settled. Stock changes made by checkout reservations are only caught by the hourly run. (3) The "Lowest price in the last 30 days" line needs a real record for each of the 30 days: bridging is for drawing the chart only. (4) The line shows only if the history's live price equals the price displayed for that size. (5) The browser asks for the page's city; a slow or failed server read (800 ms) leaves a reserved row and the browser loads it later; saving the switch drops its cache.
- **Second review fixes 2026-12-16 (F1-F5):** (F1) the "Lowest price in the last 30 days" line also needs TODAY's own recorded low: the history read returns `todayLowPaise` (null when none) and `isLowestIn30Days` is false when it is below the live price (it sold at 90 this morning, 100 now); the chart's last point stays the live price. (F2) Recording never fails a save: every writer calls `priceRecording().record(tx, ids)`, which runs in a savepoint with a short local `lock_timeout` (restored afterwards), logs `price_history_record_failed` and moves on; a failure is retried once after the commit. If that fails too, today's row keeps its first reading until the next hourly run or the next price write, and the line could show when it should not. (F3) Bulk list and CSV record once at the end with the packs sorted; the recording insert is ordered by variant then city; a change that touches neither price, stock nor on/off records nothing. (F4) The idle-skip fingerprint also covers the settings count and the live cities. (F5) On a single-size page whose server read failed and whose browser retry found nothing, the reserved 44 px row leaves only once it is off screen.
- **Trigger rule (migration 0164):** a `variant_price_daily` row may be updated only to LOWER `min_price_paise` and only while its day is today or later (IST); every other column is frozen and past days are frozen; deleting is unchanged (cascade with the pack). Consequence: a mistyped low price (an admin price of Rs 1 for a minute) stays on today's row and, from tomorrow, on that past day, so the "lowest price in the last 30 days" line is hidden for that pack for 30 days. That is the safe side (no false claim) and is not repaired by editing history.
- **Built 2026-12-15 (builder):** (1) **Undo keeps place and date through the API**, not a delayed delete: removal is sent at once, Undo is `PUT /me/wishlist/{slug}?addedAt=<original ISO>` (dates between the account's creation and now, only when the product is really added; the list order is `created_at desc, id desc`). Chosen because a delayed delete would have to survive leaving the page, a closed tab, a crash and a change of account. (2) Several removals share one bar ("3 items removed"), Undo brings all of them back; 20 s, paused on hover or focus, Escape closes. (3) New admin switch `catalogue.wishlist_heart_animation` (rule 8). (4) **Wishlist writes are bound to one account object** (security review, three findings; spec 13): the store holds one object per uid, one function sends every write with `expectUid` checked against the token that is sent, the page is keyed by the session and tags its list with its uid. (5) Staff and partner accounts open `/account/wishlist` in the account frame without the customer section bar, and the account menu shows "Saved items" for them; everything else under `/account/*` stays customer-only. (6) Event `wishlist_undo` (slug, source).

## 2026-12-16 - Admin Home in real sign-in, and no false "all clear"

- Real sign-in now renders the same approved Home as the demo (ranked waiting rows, work feed, in progress, workspaces). The old count-tile Overview (`AdminOverviewApi`, `OverviewTile`) is removed. The Home feed endpoint is now shown. What the old tiles showed is kept: orders to route, waiting for a shop, on their way, services, support, reviews, applications, price changes, refunds to approve and to check, roadside, orders today (a row in "In progress", analytics read), order value today, today's visitors, sign-ins and new accounts (all-cities analytics), and the push prompt.
- The queue value has a state: `loading` (a skeleton of three rows), `ok`, `failed` (first load: a plain error with a "Try again" button). A failed refresh keeps the last numbers and shows a quiet "Could not refresh" line; a failed feed keeps the rows and says the list could not be loaded. "All clear" shows only for a loaded value in which the role reads at least one attention queue and all are zero. A role that reads no queue gets a short note and its workspaces. A queue a role cannot read is absent (never 0).
- A guard test (`admin-real-design-guard.test.ts`) classifies every admin section as approved, interim or form and fails when an approved section's real-mode component stops using the shell building blocks, or when a new section is unclassified.

## 2026-12-16 - The assistant never hides that it is automated

Reverses the "as an AI" filter (a mistake, review of `fix/assistant-live-1`): the bot answers "are you a bot / AI / person" plainly with a fixed reply (automated assistant, not a human, how to reach a person), and no filter removes it. Internal talk about tools and context is cut by clause so caveats, safety words and prices survive. Spec 18.

## 2026-12-16 - Assistant live findings, round 2

The PIN's delivery answer is in every reply on every path; brand + category + vehicle-type questions offer the matching products as "please check the fit" instead of a miss; the identity answer and the support number are never said twice. Spec 18.

## 2026-12-16 - The assistant's daily AI budget stays ₹300 (founder)

Founder: "keep it at 300 thats fine", after seeing the real use (44 paise on the busiest day of December) and an offer of ₹25. `assistant.daily_cost_cap_paise` keeps its default of 30,000 paise; photo reading keeps its own ₹50. The 103 % alert of the same day was a unit mistake in the alert (cap x 1,000 instead of x 1,000,000), fixed in 6e97cd5fa; the budget check itself was right.

## 2026-12-16 - A message we cannot open gets one fixed reply (founder: "yes add that reply and ship it once it passes")

Some messages arrive from Meta as `unsupported` (ordinary photos from WhatsApp Web or Desktop, per developer reports; founder checked 2026-12-16: "view once" cannot be sent to this account); silence is replaced by one fixed reply asking to send the photo again or to type the part's name or number (no model, no ticket, no sales line). Limits: one per number per 10 minutes, 3 a day, so two bots cannot answer each other. Actions on earlier messages (edit, pin, reaction, ...) get nothing. Only two codes are stored and counted. No schema change (kind `media`, code in `media_id`). Specs 18, 10, 12.

## 2026-12-16 - Cards only for the known vehicle type

Products for another vehicle type are never shown (cards or model) once the vehicle type is known; untyped products (tractor, genset, commercial batteries have no type in the catalogue) are not shown beside typed ones. An unserved PIN gets its delivery answer, not "couldn't find". Spec 18. No live data was changed.

## 2026-12-17 - A warning with a claim becomes one fixed line; an unserved PIN is the reason

The model's safety caveats are kept as written or replaced by one fixed translated line (never cut by clause); an unserved PIN is reported to the model as the reason and enforced in code, so the bot never says the products are unavailable or hands off because of it. Spec 18.

## 2026-12-17 - Picture welcomes on WhatsApp (founder)

- **Two picture templates** (`account_welcome_photo` for new customers, `mechanic_welcome` for new Mechanic Network members) were approved by the founder and submitted to Meta as UTILITY (pending). Both are default OFF in Admin -> Notifications. The customer welcome order is picture, then the fuller `account.welcome`, then the plain `account.ready`; at most one per account under one dedupe key. The mechanic welcome is queued once when a new member joins (never a re-join), only with WhatsApp updates on, and alternates the garage and parts pictures by account id.
- **All welcomes share one gate list** (`WELCOME_TEMPLATE_KEYS`): never switched on by "enable all", counted by the send-time re-check, marketing (or unknown category) needs the marketing consent.
- **Pictures** are served from the site (`/wa/welcome/...`, PNG) and sent by link at send time; the template CLI does not submit image templates (the lead uploads the example picture by hand).

## 2026-12-17 - SKF parts import: 22 parts, "Selling Price" is the final price (founder)

- **Scope (founder):** only the 22 parts of `list.csv` (the "Splendor" search sheet). The other tabs are not coming soon: no 3W/4W/CV/general bearings, belts or suspension code. One CSV, header found by name, side columns ignored, no multi-file merging.
- **"Selling Price" (founder, said 2026-12-17: "yes I think it is the final price"):** the customer price, GST included. It still goes in only with the explicit `--prices on` (default off), through `importCityPrices`/`setAdminPrice` (admin city price, audited, never above the MRP); the founder sees the dry-run summary first. Kept in the private `spec.skfPrice`. A price above the MRP, with no MRP, or a part with two prices is not set.
- **Photos:** none (SKF forbids reuse without written permission); products are live with the placeholder. Photo support is not built.
- **Products:** brand `skf`, one live product + pack per part number, SKU `SKF-<letters and digits>`, part number searchable with and without the space, English and Hindi texts, MRP in the catalogue, 18 % GST, HSN proposed and flagged (bearings 8482, other parts 8714), sell on order at the normal 2-4 days.
- **New categories** (data rows, no migration): `brake-pads-shoes`, `clutch-plates`, `chain-sprocket-kits`, `control-cables`, `steering-race-kits` under `spare-parts`; `wheel-hub-bearings`, `engine-gearbox-bearings` also under `spare-parts` (the live `bearings` category is hidden by an admin, 2026-12-17). The shared writer now STOPS with `CATEGORY_HIDDEN` when a category it would fill (or its parent) is hidden or archived, so live products are never swallowed silently. The shared writer now creates a missing top-level parent from the plan (`PlannedCategory.parentPlan`) and has `archiveOthers: false` (SKF products outside the file are never archived).
- **Fitment never over-claims:** printed text is shown; only exact catalogue models become fit lines; a list of makes gives no "for <make>" in the name.
- **Cross-check against SKF India's 2023 public price list (data only, its MRPs never used; rendered pages read by eye):** everything matches the founder's list except **VKWY 63000** (SKF: TVS 100 cc), which is held back with `--hold VKWY63000` until the founder confirms with SKF (Q-SKF-2). VKAD 4022's front/rear fitting (from SKF's list) is shown on the product, en and hi.
- **Prices (lead's review, same day):** `--prices on` needs `--staff-phone` and the same staff check as `pnpm db:prices:import` before anything is written; a re-run never overwrites a price an admin changed (skipped and reported) unless `--prices overwrite`; rollback is `--withdraw` (archives, never deletes). The founder approved going live with prices once reviewed.
- Runbook `catalogue-import.md` "SKF import"; spec 02, spec 12 (`admin_skf_imported`); allowlist: `SKF` and part-number letters (`VKAD`) are codes/brand on Hindi pages.

## 2026-12-17 - SKF VKAD 4022: plain contents and the fitting ends in the summary (lead, after go-live)

- SKF prints the contents of VKAD 4022 as "F&R brake shoe set (2 nos)"; the bot read that as "front and rear" and told a Splendor+ owner it takes both, while SKF lists Splendor+ for the FRONT only. For this one part the customer-facing contents are now "1 set of brake shoes (2 pieces)" / "1 ब्रेक शू सेट (2 नग)" (specs, short summary, highlights, description); the founder's printed text stays only in the private `spec.printedApplication`.
- The Front / Rear lines come first (first highlight, first sentence after the part number), and the short summary (the bot reads it) carries them: "Front on Splendor+, Splendor iSmart; rear on Karizma, Hunk, Achiever; front and rear on Glamour, Passion X Pro, Pleasure" (Hindi too).
- A re-import changes exactly this one product (`productsUpdated: 1`), no price, no pack (tested).

## 2026-12-17 - Motul import: one product per real product, drafts with reasons, prices only with a discount (builder; founder's brief)

- **Source and confidentiality:** `motul_lubricants/` (100 website pages, 136 SKUs, 122 photos; MRP from Motul India's price list of 16 Nov 2026). The folder's dealer price file (RBP) is the founder's confidential price: the importer never opens, prints, logs, tests with or documents it; a test enforces that on the source and with a decoy file.
- **Real products, not pages:** three repeated names (3100 Gold 10W-30, 8000 Perfomax 5W-30, Tekma Multi 15W-40) are Motul's second pages for the same oil; they are merged with their packs. Four more pairs are merged on the evidence of identical photos and price list names (Perfomax 5W-40 spelling, CNG Power Plus pouch, C1 Chain Clean 150 + 400 ml, the twin fork oil page). Page 16501 (7100 10W-30 4T) is NOT merged into 16704 because merging would give the 1 L pack the API SP / JASO MA2 claim only 16501 states; it stays a draft.
- **Names follow the label and the price list over the website** (Protec, Perfomax, Tekma Mega Turbo, Auto Power Plus); the description names the website spelling so the search finds both. Brand first, once; Hindi names read "मोटुल ..." (search "मोटुल इंजन ऑयल"); model names and codes stay Latin (hard rule 10).
- **Packs:** SKU = `MOTUL-<Motul SKU>` (idempotent by the maker's SKU); a size-less SKU (blank, "KIT") is left out and listed; a bulk pack above 210 L is left out: the siblings keep drums up to BPCL's 210 L at price on request and have no other threshold, so 210 L is the line and only the 1000 L tote of GP Power 4T 10W-30 falls outside; no MRP = price on request (siblings' rule).
- **Drafts, never guesses:** a product with no usable pack, contradicting packs (the chain kit) or no clean photo is a draft with `spec.draftReason` (the lube rule of 2026-11-25: no generic or another product's photo). 12 drafts; 80 live, every live product with a photo. Photos: all 122 looked at; same-bytes pairs by hash; the 4 pages marked "Wrong product in photo" use no picture; gallery pictures (`<main> - 2`) join only when the label matches.
- **Categories:** only existing ones (10 lubricants children, 6 accessories children); none created; an unknown page throws instead of guessing. Care products and additives carry a proposed HSN flagged `proposed_needs_confirmation` (GST 18 % for all).
- **Specs only as stated:** grade from Viscosity, API/JASO/ILSAC from Standards, base oil only when the description says it; nothing read off a photo.
- **Customer prices:** only `--prices on --discount <percent off MRP>` (no default: the founder has not chosen), whole rupees, half up (shared `roundHalfUpDiv`), never above the MRP, live packs with an MRP only; same staff check, `price.set` audit and never-overwrite-an-admin-change rule as the SKF importer (now the shared `importListPrices`; `withdrawBrandImport` is shared too).
- **Never archives:** other Motul products stay (`archiveOthers: false`, listed as `otherProductsOfTheBrandLeftAlone`); the demo seed has a Motul product. Rollback: `--withdraw`.
- Event `admin_motul_imported` (spec 12); runbook `catalogue-import.md` "Motul import"; `motulProductIds` and `otherSkus` are private spec keys.

## 2026-12-17 - Meta approved two renamed templates (UTILITY, en + hi)

`quote_price_reminder_v2` and `ustaad_message_request_v4` replace `quote_price_reminder` and `ustaad_message_request_v3` (retired, never reused); the Hindi bodies are exactly what was submitted, English and parameters unchanged. `ustaad_verification_update_v3`: approved but its Hindi is MARKETING, so the catalogue keeps `_v2`. Deploy first, then `wa:templates --status --save` (runbook), so the approval gate never blocks in between.

## 2026-12-17 - Workshop application is real, on the page (founder: "does apply as a workshop take u directly to whatsapp instead of giving the form right there?")

Closes the 2026-12-09 stop-gap (Q111, application part). Decisions:

- **Same path as the other kinds, signed in like the mechanic application.** `POST /v1/me/workshop-application` writes a `partner_applications` row (kind `garage`, source `public`, `PA-` code, `new` status, `version`, audit, `partner_application_submitted`, staff "new application" notice). The phone is the account's verified phone (never typed). No Turnstile: a signed-in, phone-verified account is the check (as for mechanics and delivery agents); limits are one accepted application a day per account, 30 tries an hour per address, failures credited back. Idempotency: the partial unique index `partner_applications_one_open_garage_uq` plus an advisory lock make a double send one row (409 `APPLICATION_OPEN`, the page then shows that application). Cost if wrong: a workshop owner must sign in first; a guest form with Turnstile would be one more route (seller style) if the founder wants it.
- **Labour promise:** while the admin has it on, the tick is required by the API (422 `LABOUR_PROMISE_REQUIRED`) and the form asks it (`GET /v1/me/workshop-application` returns `labourPromiseDays`); acceptance is kept in the audit row.
- **Approval creates the workshop** (`approveWorkshopApplication` → `createWorkshop`): unpublished, location not verified, empty menu, the PIN's centre/area, default hours, vehicle types from the application (`EV` becomes `ev_basic`; older applications list every type); the applicant gets `workshop_owner` for it (owner and manager alike; staff vetted them). The applicant gets the same "Partner approved" WhatsApp (`partner.application_approved`), bell notice and email as other kinds, in the approval transaction; a rejection gets the rejection email only. Reject uses the existing reason-code path.
- **Migration 0167** adds nullable `partner_applications.vehicle_types` (+ CHECK): additive, safe before the code ships.
- **Removed:** `WorkshopSupportHandoff`, `workshopApplyViaSupport`, `apply.garageSupport*`. The other kinds have no "questions?" line, so none was added.

## 2026-12-18 - Guest sign-in walls list what you will need; the Mechanic Network preview is labelled an example

Founder ("fix them all", audit of the live site as a guest): (1) `/quotes/new`, `/roadside` and `/garage` showed only a sign-in button, so a guest could not see what would be asked. Each now shows a short factual list above the one primary sign-in button (copy from the real form and flow, en + hi, keys `roadside.needs*`, `quote.needs*`, `garage.needs*`, component `GuestNeeds`). The quote wall's return link keeps `?product=` / `?from=cart` so the form is prefilled after sign-in. `/partners/apply/*` is out of scope (another branch). (2) The signed-out Mechanic Network preview (`/ustaad`) now carries a visible "Example" label and note and neutral names ("Mechanic A", "Mechanic B", "Workshop D"; Hindi क, ख, घ) with no points total; this supersedes the 2026-12-03 choice of realistic names with no tag (made-up members looked real). (3) Stale comments in `data-mode.ts` and `reviews-section.tsx` corrected: reviews and bulk quotes have API routes; only their browser-demo stores are gated. Wording rulings (review): the roadside line never promises an instant refund (if we cannot find a mechanic the request is cancelled and the advance is refunded after our team approves it, spec 22) and says "an advance" (the amount is a server setting); the quote line says a minimum quantity applies because the real minimum needs sign-in to read. Tests: `apps/web/test/guest-walls.test.ts`.

## 2026-12-17 - Account switch is a site-wide module; payment cap; payments stop on another account

- **Where:** the account switch (one full page load when another person signs in in the same tab; reload spacing; waiting while the person types or a payment is open; `inPayment`, `noteRoute`, `accountSwitchPending`, `onAccountChange`, `accountGuard`) lives in `apps/web/src/lib/auth/account-switch.ts` because payments, sign-in, analytics, garage and the caches all use it. `lib/ustaad/social-owner.ts` keeps only the Mechanic Network owner (`bindSocialOwner`, `socialOwner`, `onSocialOwnerChange`) and calls `noteAccount` from the new module. Behaviour unchanged.
- **10-minute payment cap:** a payment that never settles holds the pending reload at most 10 minutes counted from the later of the switch and the payment's start; then the reload runs once (typing is judged by the existing 2-minute typing cap, which has long passed by then).
- **Payments stop for another account:** `pay-online`, `pay-bill`, `pay-roadside` and `pay-quote` record the account when the payment starts (`accountGuard`) and, if another account (or none) is signed in before the Razorpay window opens, before the retry with a refreshed token is used, stop with the `cancelled` result; if the account changes after the Razorpay window succeeded (the customer has paid), the result is `not_confirmed` ("we are confirming your payment"), never `cancelled`, and verification does not run with the other account's token. The API's webhook still confirms a payment that was taken. Tests: `test/account-switch.test.ts`, `test/pay-online.test.ts`.

## 2026-12-18 - Workshops tab kept with an Example preview while no workshops are published

- **Founder 2026-12-18:** "yes the workshops tab, add the preview". The empty result of the workshop finder (api mode) shows a labelled Example note and three made-up cards under its one primary action; cards are static (no links or booking), English + Hindi in `workshopExample`. Area names omit "Raipur" (customer-copy ruling B). The preview is a server component passed into the client finder as a slot (`emptyPreview`), so it adds no client JS. No extra roadside link: the page already shows the roadside card at the top where roadside is on. Spec 06 updated.

## 2026-12-18 - Ranking v2: one product score

- **Founder 2026-12-18:** "we need a proper algo when showing products". Approved factors: fits the vehicle, delivers fast, popularity (plus the text match and listing quality). Applies to search results, shop and category lists, home rows and the assistant (which reads the same catalogue). Ties: popularity, with admin pins marked "Sponsored" when paid (the pins are a separate change; this one leaves the hook `boostSql`).
- **Rules:** fit is a tier (popularity never lifts a non-fitting product over a fitting one; weight 0 turns it off); products no shop delivers to the PIN rank below deliverable ones; no history means a neutral prior (0.3), so new products are seen; margin and dealer price are never inputs. Weights are admin settings (`catalogue.rank_weight_*`).
- **Popularity:** new table `product_popularity` (migration 0168, per product and city), recomputed hourly by the worker from orders (not cancelled/rejected/returned), cart adds and views of the last 30 days, 10-day half-life.
- **Changes the decision of 2026-12-06 (mixed default order):** products still go brand round-robin, buyable first, but a brand's products now go best score first and a round is ordered by score; a brand can appear twice in a row at a round boundary (was never). Reason: a popular product should not wait behind a weak product of another brand.
- **Open:** the web does not yet pass `prefer_vehicle` (the My Garage vehicle) to the list API; the carts have no city, so a cart add counts in the customer's default shipping city.

## 2026-12-18 - Product ranking boosts and the Sponsored tag

- **Founder:** admin can pin or push products; paid placements carry a "Sponsored" tag (his choice among the options).
- **Decided:** `product_boosts` (migration 0169): boost (strength 1..100) or pin (top of its category, at most 3 overlapping per category and city, held by an advisory lock), per city or all cities, with a start and end; `sponsored` is true exactly for reason code `sponsored` and shows the tag. The boost is its own term in the search relevance and never lifts a product that does not fit a vehicle type named in the search. Needs `products:publish`; city-scoped grants only touch their own cities; soft end; append-only events and audit rows.
- **Why not a unique index for the pin limit:** an index cannot say "at most 3"; count-then-insert races; the per-category advisory lock serialises pin writes.
- **Open:** policy wording about paid placement (Q-BOOST-1); the customer's saved vehicle feeding the fit rule (the catalogue query has no vehicle yet).

## 2026-12-18 - Money audit fixes: captured mismatch refunds, stale orders, UTR uniqueness (QA bypass kept dormant per the 2026-11-28 ruling; founder asked)

- **Captured amount mismatch:** a CAPTURED Razorpay payment whose amount differs from our payment row or the bill/snapshot total still returns `mismatch` and keeps the `payment.amount_mismatch` audit row, and now also writes `payment.captured_needs_refund` (once per Razorpay payment id) in all three paths (product group, service bill, roadside), so it appears as a `payment.captured_needs_refund` audit row; finance refunds it from the Razorpay dashboard (docs/runbooks/payments.md), same as a duplicate capture today — no automatic refund or alert yet.
- **Stale open order:** `ensureBillRazorpayOrder` and `ensureRsaRazorpayOrder` compare an open order's amount with the CURRENT payable; if different, `expireStaleBillPayment` / `expireStaleRsaPayment` close it (conditional UPDATE on the open status, audit `payment.expired_stale_amount`) and a fresh order is created. A late capture on the closed order is a `mismatch`, so it is refunded.
- **Refund UTR:** migration 0170 adds a partial unique index on `lower(manual_reference)` for `bank_upi` refunds (created only when no duplicates exist; otherwise a notice, the repository check still holds); `markRefundPaid` answers 409 `REFERENCE_USED`, and the staff who requested a refund cannot mark it paid (403 `FOUR_EYES`, like approval).
- **QA Turnstile bypass:** kept dormant (founder ruling 2026-11-28 stands); the audit flagged it as past its stated expiry, so the founder is asked whether to delete it (questions-for-user).

## 2026-12-18 - Faster releases (CI sharding, images built in CI, warm-up off the release lock)

- **Founder:** approved "faster releases" (a release took 42 to 55 min after `git push`).
- **Measured:** the api and db suites took about 15 min each in one piece (the `check` job 22 to 35 min), the browser job 15 min, Deploy re-built both images (8 min) after CI, and the 8-minute page warm-up held the release lock.
- **Decided:** (1) api and db unit tests run as 4 vitest shards each, web and shared tests, typecheck and lint stay in `check`, the build moves to its own parallel job; (2) browser suites in 3 Playwright shards, the state audit and JS budget in their own job; (3) on a push to main CI pushes `:<sha>` images (same build arguments and secret as Deploy), Deploy only re-tags them and falls back to building when absent; (4) the warm-up is its own job and the `deploy-production` lock sits on the `deploy` job; (5) Chromium cache on every profile. No gate removed, lean profile unchanged. Details and bust-cache steps: `docs/runbooks/deploy.md` § 4.3.
- **Trade-off:** about 8 more runner jobs per push (more minutes, same total test time), images may be pushed for a commit whose tests fail (never deployed), CI holds `packages: write` on main pushes.

## 2026-12-18 - Web audit fixes (workshop preview, tick glyphs, workshop re-apply)

- **Example cards:** the Workshops tab preview drops invented star ratings and review counts (keeps Example chip, name, area, two services, price range), never shows in home-visit mode, and is controlled by the admin switch `workshops.example_preview` (default on). Spec 06 updated.
- **Ticks:** bullets are a dot (`•`), garage checklist "done" is a coloured chip plus a screen-reader word ("Done:"), the signed-in row says Yes, the approved line badge uses a dot, the location line is its own text. The guard test `no-selection-tick.test.ts` now lists these files as tick-free; only the Ustaad step and level marks keep `✓` (meaning step done).
- **Workshop application limit:** the one-a-day per-account count is cleared when the applicant's latest application was rejected, so they can re-apply at once; a new or approved application keeps the limit.

## 2026-12-19 - "My Vehicles" everywhere

- **Founder 2026-12-19:** "make it My Vehicles everywhere". The header icon labels, the phone tab bar, account and garage headings and the workshop-portal menu now read "My Vehicles" (hi "मेरे वाहन"); was "Vehicles", "My vehicles", "My Garage". Checked live at 320/390/1280/1440 px: the desktop bar is icon-only with labels, fits on one line; on 320 px phones the tab label wraps to two lines inside the tab, one line from 360 px up.

## 2026-12-20 - Refund four-eyes: owner override

- **Founder 2026-12-20 (audit question 6):** "Owner override: you (super admin) can mark your own refunds paid; it is logged in the audit log." Since 2026-12-18 the staff member who asked for a refund could not mark it paid (403 `FOUR_EYES`). Now a `super_admin` may, **only on `markRefundPaid`** (hand-paid bank/UPI refunds); everyone else keeps four-eyes, and approving and settling are unchanged (the requester still cannot approve or settle their own).
- Admin switch `refunds.owner_override` (global, default on, Admin settings). Off: even a super admin gets `FOUR_EYES`. The role comes from the API grants; the repository reads the switch.
- Recorded: the `processed` refund event payload carries `fourEyesOverride: true` and `actorRole: 'super_admin'`; the `refund.processed` audit row has `actor_role = super_admin` and `after.fourEyesOverride = true`. A second person paying leaves no flag. `REFERENCE_USED`, amount asserts and the version-conditional UPDATE are untouched. No migration.

## 2026-12-20 - Lighter shop pages and seamless list loading

- **Founder 2026-12-20:** "Faster shop pages ... Yes, do it", then "progressive loading ... so the customer doesn't have to click the load more products", and "search around it first ... how to keep customers hooked".
- **Lighter pages:** the ⓘ quick-details popover of each card is built in the browser on first use from a slim `CardInfo`; shop HTML raw -27 to -33%, gzip -14 to -21% (spec 16 "Lighter shop pages"). Costs: the ⓘ needs JS (like the cart button), +1.8 KB gz of shop JS.
- **Seamless loading:** research (Baymard, NN/g, Google Search, Addy Osmani) supports a button as the end state and real crawlable `?pages=N` links; so the button fallback and a skeleton at the end stay, and we added data-saver off and no automatic retry. **Cap: 2 automatic pages, then the button** (founder 2026-12-20: "we will follow them like only two automatic loads then the load more button"). **Adaptive** (founder: "dependant on the network and the system"): data saver or 2G = button only; slow network or low-end phone = later, 1 page; fast 4G phone = earlier (2.5 screens), 2 pages; unknown = standard. No separate idle prefetch (the 1.5-screen margin does it; an extra fetch doubles API reads on pages nobody scrolls). Spec 02 "Seamless loading".
- No change to caching rules, DB pool, ranking, sponsored tags, prices or Hindi text; no new dependency.

## 2026-12-20 - Workshop services grid (option E)

- **Founder 2026-12-20:** reviewed demos A to E and picked **E** (popular tiles, "Not sure what is wrong?", all services by group). Six popular: General service, Oil change, Tyres and puncture, Battery, Brake service, Inspection and diagnosis. 13 services to start, admin edits later (English + Hindi). Placement: Workshops tab (top) and a row of the six on Home. **Estimates, not prices:** no price on tiles; the sheet shows "Estimated cost" + usual time + what is included (dots, no ticks) + the line that the workshop inspects, sends the exact estimate and the customer approves every line; result cards say "Estimate". No range data means "Cost after inspection". The bike/scooter vs car switch filters the tiles. Roadside card last, never says "workshop". Shine on the primary button: calm CSS-only sweep (about 1 s of 6 s), transform only, off under reduced motion, admin switch `ui.button_shine` (default on). Guest booking is not part of this; sign-in is asked at Book.
- **2026-12-20 (follow-up):** with no range the cost box is labelled "Cost" (not "Estimated cost") and the note drops "This is an estimate", reading "The workshop inspects your vehicle and sends a line-by-line estimate. You approve every line before any work starts." (`inspectNoteKey`). With a range the wording is unchanged.
- **2026-12-20 (founder: "wheres the shine on the workshop page"):** the shine was only on the button inside the closed service sheet, so nothing visible shone. It now also sits on the visible booking actions, one per screen: the finder's "Let MechDost choose" (or, with no workshop nearby, its booking button) and the **Book** button of the booking form on each workshop page. Workshop cards' "View" buttons stay plain (many per screen). Same admin switch `ui.button_shine`, off under reduced motion.
- **Decision (builder):** a canonical admin-managed table `service_types` (migration 0171) replaces free-text menu keys; `saveMenu` accepts only listed keys or a line the workshop already has; existing keys are mapped where they clearly match. Public `GET /v1/service-types` (cached under tag `workshops`); staff edit with `content:publish` (site-wide; city managers cannot), versioned and audited. The sheet writes `?service=&vehicle=` into the address and the existing finder narrows to it (no new location step). Per-service pages `/workshops/services/<key>` for search. The seed estimate ranges are the demo's typical figures, editable/clearable by the admin: **Update (founder 2026-12-20, Q-SERVICES-1 closed):** "we will show cost after inspection for now": the 13 seed rows have no estimate range (migration 0171 and the seed list); the admin adds ranges later. Menu keys are reserved: workshop slug `services` is refused; the usual-price benchmark counts old keys (oil, diagnosis, ...) with their canonical key.
- Spec 06 "Service types and the services grid", spec 08, spec 12, spec 16 and `docs/design-system.md` ("Service tiles, sheet and shine") updated.

## 2026-12-20 - Sarvam on, voice job card and Ask on, 1-day delivery in every Raipur PIN, WhatsApp welcome test (founder)

- **Sarvam key given** (stored only in the server and local `.env`: `SARVAM_API_KEY`, `GARAGE_STT_PROVIDER=sarvam`, plus `GARAGE_AI_ENABLED=true`; never in docs). Founder: "keep the usage of sarvam ai really optimized". Answers Q-GARAGE-AI-2: vendor **Sarvam**. Founder chose **voice job card + Ask about my vehicle ON** (existing caps: 30 s clips, `garage_ai.voice_cards_per_user_day` 30, workshop month cap INR 150; Ask per-user caps). The env takes effect at the next deploy; then the admin switch `garage_ai.voice_card_enabled` is turned on. The voice card intro now names Sarvam AI (India) as the processor and says MechDost keeps no recording (advisor check: the notice must name the processor before audio is sent, research my-garage-ai-features.md).
- **Speak to type moves to Sarvam** (founder "Yes, use Sarvam"): built on `feat/ustaad-dictation-sarvam` with 30 s clips and daily caps; still behind `ustaad.media.dictation`. Voice-note captions stay "not now" (Q-STT-1); Sarvam Document AI not used (poppler reader already reads papers).
- **Delivery within 24 hours** (founder: "All of Raipur, stocked parts"): Shourya Enterprises' 16 Raipur PINs at 2 days moved to 1 day through `setShopCoverage` (audited, shop version 4, charge unchanged INR 40); all 21 PINs are 1 day. Sell-on-order products stay 2-4 days (2026-12-15 decision stands for them). Wording change on `fix/delivery-support-wording`.
- **WhatsApp welcome test:** Meta approved `account_welcome_photo` as MARKETING, so repeat sends to one number fail with **131049** (Meta's per-user marketing cap, "healthy ecosystem"); the first send was delivered and read. Utility `mechanic_welcome` is not capped. Open: resubmit a utility-only customer welcome (asked).
- **Analytics:** the Overview had two date pickers (Audience vs dashboard); merged into one on `fix/analytics-one-range` (founder "yes merge the date pickers into one").

## 2026-12-20 - Service icons use the category sprite style (founder complaint)

Founder: "did u even use the same icon scheme for the workshop icons? those look so different". The services grid (Home row, Workshops grid, sheet, service page) drew lucide outline icons in a calm tinted tile, unlike every other category drawing (soft 3D squircle, white Phosphor fill glyph from `public/icons/category-icons.svg`). Ruling: service tiles are `KindTile`s of the same sprite. The admin icon names (`SERVICE_TYPE_ICONS`, stored in the DB) stay; `SERVICE_ICONS` now maps them to sprite drawings: tyre, battery, brake, oil drop (lubricant) and vehicle4w are reused; eleven Phosphor fill glyphs were added to the sprite (clipboard, inspect, snowflake, alignment, lightning, gear, hammer, sparkle, plug, gauge, wrench; MIT, same licence file; sprite `?v=3`). Colour: the service `tone` picks an existing category hue through CSS `data-tone` (slate = indigo, amber, green = emerald, blue, teal, plum = violet, rose = pink, olive = lime), so no new colour tokens. The admin Service types form shows the picked icon and tone as the same tile. Lucide is no longer imported for services. A test pins every icon name to a sprite symbol and every tone to a hue. Lesson: new UI reuses the established icon system (learnings).

## 2026-12-20 - Delivery within 24 hours, support hours (founder)

- **One delivery line everywhere: "Within 24 hours" in Raipur, for parts a shop has listed.** The founder's answer to the audit question ("Delivery promise everywhere: within 24 hours"). It replaces "next day", "1 day in selected Raipur PIN codes" and "Delivery in about 1 day" in the site (Raipur page, product and size lines, delivery policy), the WhatsApp assistant (fixed answers, cards, FAQ, system prompt, the outgoing check) and the admin help text. The lead sets all 21 Raipur PIN codes of the one shop (Shourya Enterprises) to a 1-day lead time in the live database separately, so every Raipur PIN gets it; the `delivery.one_day_pincodes` list and the PIN logic are unchanged (a PIN outside the list still never gets the promise).
- **Sell-on-order products stay at 2 to 4 days** (decision 2026-12-15 "Delivery promise" stands; this entry appends to it): no listing, ordered from the distributor, so neither the site nor the bot says 24 hours for them. A 1-day lead time still shows as "Delivery within 24 hours in {city}"; longer lead times still show days.
- **Bot wording:** the outgoing check adds " in Raipur" (Hinglish "(Raipur mein)", Hindi "(रायपुर में)") to any unplaced 24-hour or 1-day claim; "24 ghante"/"24 घंटे" are claims like "1 day". Tool results say "within 24 hours" for a 1-day shop offer.
- **Meta-approved WhatsApp templates were not changed** (a text change needs a new submission): see the progress entry for the list of templates that still say next day or selected PIN codes (none found in `notify-templates`; checked).
- **Support hours are public: 9 am to 9 pm, every day (Sunday too).** Read from the admin settings `support.hours_start_minute` / `support.hours_end_minute` (defaults 540 and 1260) through the new public `GET /v1/site/support-hours` (cacheable; a save refreshes the website cache tag `site-layout`), formatted in the visitor's language by `clockWords` ("Support: 9 am – 9 pm, every day", Hindi "सहायता: सुबह 9 बजे – रात 9 बजे, हर दिन"), and shown in the footer help card, Support & requests (account), the guest support page and Company and contact. Server-rendered; the account page reads the sentence from the contact provider (no new client JS). Specs 02, 09 and 18 updated; the 2026-11-14 "Support hours" row in the answered log is closed.

## 2026-12-20 – one date range on Analytics (founder)

- **Founder:** the Overview tab had two date pickers (Audience box on top, dashboard below); picking "Yesterday" on top left the funnel on 30 days, so the table looked hardcoded. "Merge the date pickers into one."
- **Decision:** one range control for the whole tab: Today, Yesterday, 7, 30, 90 days, custom from/to, city. It drives the Audience box and the dashboard (funnel, KPIs, daily chart, lists). The active range is written in words under the control (IST, locale aware). The Audience box has no picker. Range lives in page state only.
- **API:** `GET /v1/admin/analytics/audience` also takes `from`/`to` (validated by `resolveAnalyticsRange`, 180-day cap, cached per dates). The web sends the audience preset when the range is Today / Yesterday / 7 / 30 days and from/to otherwise. Active users (rolling 7/30-day, nightly) is not available for other multi-day ranges and says so. No migration. Permissions and rate limits unchanged (all-cities grant for the Audience box).
- Click ids `admin_analytics_preset_{today|yesterday|7|30|90}`; `admin_audience_view.range` gains `custom`; `admin_audience_range_*` removed.

## 2026-12-20 – Speak to type uses Sarvam (founder)

- **Decision (founder, question tool 2026-12-20):** Mechanic Network "Speak to type" turns speech into text with **Sarvam AI** (saaras:v4, `hi-IN` + codemix, keyterms) instead of the phone browser's Web Speech API, for better Hindi and Hinglish. 30-second limit, a daily cap per member, and usage kept lean ("keep the usage of sarvam ai really optimized"). Supersedes the browser-only engine of the 2026-12-08 voice-first entry for servers that have the Sarvam key; the browser engine stays as the fallback. Q-VOICE-1 still decides whether the switch `ustaad.media.dictation` is turned on (it ships OFF).
- **Built:** `POST /v1/ustaad/dictation` (spec 23 § 10c), the voice job card's adapter reused (no second vendor client), settings `ustaad.media.dictation_per_member_day` (default 20) and `ustaad.media.dictation_daily_minutes` (default 120 site-wide, 0 = off) with atomic counters in the rate limiter (site budget reserved in seconds before the call, refunded when the vendor never worked or reports a shorter clip, kept on timeout/5xx). Cost bound: 120 min × INR 0.49 ≈ INR 59 a day at most.
- **Lean usage:** 30 s hard stop with visible countdown; clips under 0.7 s never sent; mono 24 kbps recording; one request per clip, no retry (billing classification of the adapter); nothing cached; no database read per clip (usual brand names are the keyterms); a refused clip costs nothing. Silence trimming was skipped (not cheap and Sarvam bills the stated length anyway).
- **Language:** `hi-IN` + codemix on every page, because Hinglish is the main case and English part names stay in Latin letters; an English-only mode was not added (the adapter has none).
- **Privacy:** audio goes to Sarvam AI (an Indian company), is processed once and is not stored or logged by MechDost; first-use note in EN and HI. The admin-edited privacy policy page is content, not code: if it lists processors, add Sarvam AI (voice to text) there (queued: Q-VOICE-1).
- **Fallbacks:** no key, switch off or cap 0 → generic 404 → the web uses the browser speech as before. A 429/502 at run time shows a message and is never re-sent to the browser's service (different privacy promise).

## 2026-12-20 - Utility picture welcome, sign-up offers opt-in, occasional WhatsApp prompts (founder)

- **Founder 2026-12-20:** (A) a new UTILITY picture welcome for every new customer, because Meta reclassified `account_welcome_photo` and `account_welcome` as MARKETING (consent needed, per-user marketing cap, error 131049) and so the plain `account_ready` is what most new customers get; (B) an unticked "Send me offers and deals on WhatsApp" box at sign-up; (C) "prompt users to get updates on whatsapp like every once in a while ... just be smart about it".
- **A.** New catalogue template `account.ready_photo` (Meta name `account_ready_photo`, a new name, none retired reused), utility, en + hi, key picture header, opt-out footer, one static "Open my account" button, the founder's exact body, no emoji or promotion. Customer welcome order is now `account.welcome_photo`, `account.welcome`, `account.ready_photo`, `account.ready` (one welcome per account, one dedupe key; every step keeps its gates: admin event switch, Meta approval per language, live category utility or marketing consent, opt-out, the person's own WhatsApp switch). **Default ON** for this one (the other welcomes default off): `WELCOME_DEFAULT_ON_KEYS`; `wa-enable-all` creates and enables its rows; it sends nothing until Meta approves it and the status is saved. It stays in `WELCOME_TEMPLATE_KEYS`, so the send-time re-check applies.
- **B.** The consent goes through `setNoticePreferences` (the Account promotions switch's function): append-only `consents` row, purpose `marketing`, source `signup`, notice version `2026-12-20` for this wording (the Account switch keeps `2026-11-15`). Only the save of the FIRST name of a new account counts; recorded before the welcome is chosen. Unticked records only the choice event. Never pre-ticked.
- **C.** One calm card, never a modal, on the order page and the Account page only. The server decides everything; the client shows and reports. Updates card for people whose WhatsApp updates are off; offers card only after a delivered order and without consent; updates first, one card per page. STOP is a hard floor: nobody is asked within 90 days of switching WhatsApp updates off (message or website; unknown time or unreadable record = recent), a constant in code, not an admin setting. Admin settings (global): `notifications.optin_prompt_enabled` (on), `optin_prompt_interval_days` 14, `optin_prompt_dismiss_limit` 2, `optin_prompt_snooze_days` 90, `optin_offers_interval_days` 60. The brief named the switch `notify.optin_prompt_enabled`; the registry's namespace for these is `notifications.` (admin groups by it), so it is `notifications.optin_prompt_enabled`.
- **Migration 0172 `whatsapp_prompt_state`** (new table, additive, RLS deny-all): one row per person and kind for the card's bookkeeping (last shown, "Not now" count, rest until, accepted). A migration was unavoidable: the analytics event store is partitioned and pruned, and `notification_preferences` has no room for counts. It is not consent. **Apply by hand before the deploy that ships the code** (additive, safe before the code).
- **Known limits, said plainly:** the updates card is only ever eligible for people who turned updates off MORE than 90 days ago (nothing is switched off for new people, and the switch defaults on), so its audience is small today; the offers card is the broad one. The card is real-mode only (demo has no server). Spec 10, 01, 12, runbook whatsapp-templates.

## 2026-12-21 - PIN delivery check and shop filters (founder)

- **Founder 2026-12-21** (from the e-commerce UX research, `docs/research/ecommerce-ux-rules.md`): build (2) delivery date and total cost before checkout, and (3) better shop filters. "We technically don't have any shops" (one partner shop): no shop/seller filter. Smart search already exists.
- **Delivery check:** product page and cart show "Deliver to [PIN] · Change" (secondary; Add to cart stays the one primary action). It reuses the checkout quote (`POST /v1/checkout/quote`, public, per-IP limited, Zod-validated), so no new endpoint and nothing is promised that checkout would not honour. Shows the delivery day in words (IST; `Get it by Wed, 23 Dec`; a window `by 23-25 Dec` for sell-on-order and courier PINs; `Delivery within 24 hours` only for a 1-day lead in the admin's one-day PIN list, keeping the 2026-12-15 / 2026-12-20 wording), the charge or `Free delivery`, the total with delivery, COD when the quote allows it, and UPI/card. **Honest only:** where the data gives no date (no lead time, or a bare 1-day not in the admin list) it says the day is confirmed after the order. Not serviceable or unavailable: one next action, Ask us on WhatsApp. Quote additions: `istDay` (server clock), group `leadDaysMin`, `oneDay`. Only a PIN we deliver to is remembered on the device, so a mistyped PIN never breaks the cart (the cart is priced at the remembered PIN, else the default). Prefilling from the signed-in default address was not built (would add a session read to every product page; JS budget).
- **Filters:** brand (multi), price range (rupees in the URL, paise in the API), in stock; applied chips with Clear all; sheet = native `<dialog>`; URL parameters `brand`, `min`, `max`, `stock`; API `brands`, `price_min`, `price_max`; brand counts (`facets.brands`) ignore the brand filter itself. "Show N products" is "Show products": a live N needs a count query per change (no count endpoint); queued with the pending row below if the founder wants it. Spec filters were **skipped** (data not structured enough; pending row 35).
- **Budget:** `/shop` (179.5) and the cart (179.3) had under 1 KB of headroom, so both features are a button plus lazy chunks; the browser no longer parses the refine URL (comes with the server render). Numbers in spec 16 and `docs/progress.md`.
- **Dev switch:** `API_UI_PREVIEW=1` (server env) shows the two features on the demo data (budget runs, screenshots); never set in production.
- No new colour, font or radius; no migration; no new dependency; events `pin_check_submitted`, `filter_applied` registered (spec 12).

- **Review fixes (2026-12-21, release 3):** (1) CI's JS budget (`e2e-audit`) builds and starts with `API_UI_PREVIEW=1`, so it gates the weight production ships; `measure-js.mjs` prints the mode. (2) The product page's general delivery line carries `data-delivery-generic` and hides (CSS `:has`, no JS) while the delivery check shows an answer (`data-delivery-answered`), so "within 24 hours" never sits beside "Get it by Tue 23 Dec". (3) A remembered PIN asks for the quote only when the block scrolls into view; answers are kept in `sessionStorage` for 60 s per PIN and lines; `delivery.*_pincodes` settings are read through a 30 s process cache (dropped on save). The quote's rate-limit bucket is unchanged. (4) `price_min > price_max` is a 400. (5) The catalogue cursor carries a fingerprint of its filters; a cursor of other filters starts the list over.

## 2026-12-21 - Workshops: no example card for real customers; "joining soon" empty state (founder)

- Founder: the example workshop card ("This is an example of how workshops will look") should not be shown to real users; show "no workshops right now, they are joining soon" in a better way. Admin switch `workshops.example_preview` turned OFF 2026-12-21 ~02:10 (audited, version 1); it stays available in Admin. The finder's empty state now has the workshop tile, the title "Workshops near you are joining soon" and one line (we are verifying workshops in your area; meanwhile tell us what your vehicle needs and the team arranges a trusted workshop), with its one action "Let MechDost choose" (EN + HI).
- Founder asked why the map is not visible: it renders only when there are workshops to pin (no listed workshop yet). Kept hidden while empty (an empty map would load ~350 KB on phones for nothing); offered an area map with a "joining soon" note if he wants it.

## 2026-12-21 - Cart reminder and price/stock alerts (founder)

Founder decisions 6 and 8 from `docs/research/growth-conversion-loops.md`. **Cart reminder:** at most two per abandoned cart: the bell/push after about 3 hours, then after about 24 hours an email to a verified address, or WhatsApp only as the fallback for a person with the marketing consent (cart recovery is marketing; never both for one step); quiet hours 21:00 to 09:00 IST (the step waits); stops on order, an emptied cart or opt-out; real items and today's prices, no fake urgency. **Alerts:** a secondary link on the product page, signed-in customers (guests sign in and return), one message per request, price drops measured in whole paise against the price when asked (default 5 percent, admin setting) and confirmed by the daily price record, back in stock when the pack can be ordered, expiry 90 days, stop links. **Consent:** a new narrow purpose `price_alerts` (append-only consent row with the notice version and source), because asking is the customer's own request; a cart reminder is promotional, so every channel needs the marketing consent and the promotional switch (security review 2026-12-21: it first went out on bell/push/email without it; fixed in `queueNotice` category `promotional` and in `queueEmail`, which now refuses any promotional template without the agreement); the person can also switch cart reminders off in Account → Alerts. **Fatigue budget:** one shared counter, default 3 per person per 7 days (`notifications.engagement_per_week`), enforced in `repo/engagement.ts`; the WhatsApp opt-in cards are not counted. **Our choices (open to change):** the second cart step is email first and WhatsApp only when there is no verified email (cheaper, one channel); the bell never repeats on step 2; the alert's second channel follows the same email-else-WhatsApp rule; the price for a cart is read in the city of the newest saved address (else the first live city); unsubscribe in email goes to Account → Alerts (sign-in), a signed one-click link is queued. Migration 0173 (additive; apply by hand before the deploy). Spec 10 section of the same date.

- **Review follow-ups (2026-12-21, builder `fix/engagement-followups`, no migration):** a cart step or price alert is spent only when a channel took the message (savepoint roll back otherwise, retried next pass); maxed carts leave the candidate query; alerts rotate least-recently-visited first (`updated_at`); each run stops after 60 s; `lockPerson` is `FOR NO KEY UPDATE`; email gets `List-Unsubscribe` (no one-click POST header). Spec 10 section.

## 2026-12-21 - Morning answers (founder)

- **Cart reminders only with marketing consent: yes** (answers Q-ENGAGE-1 item 6; every channel needs marketing consent + the promotions switch).
- **Privacy policy names Sarvam AI: yes.** New section "Voice to text" / "आवाज़ से लिखना" in the locale privacy policy (no admin-published privacy text exists, so the locale text is what customers see); "Last updated" 21 December 2026.
- **WhatsApp templates submitted** 11:5x IST: cart_saved (marketing), price_drop_alert and back_in_stock_alert (utility), en + hi, pending. Only these were missing on Meta.
- Display name "Mechdost": still AVAILABLE_WITHOUT_REVIEW (no approval), tier 250, quality green.
- **Founder's partner made super_admin** (2026-12-21, `pnpm db:grant-role`, audited, reason recorded). He keeps the Mechanic role and his Mechanic Network membership (first account holding both). Staff WhatsApp alerts (approvals, routing, give-backs) on for him; ops uptime/system alerts stay with the `OPS_ALERT_WHATSAPP_TO` list only (he is not on it). Phone number not recorded in the repo.
- **Review follow-ups (2026-12-21, builder `fix/engagement-followups`, no migration):** a cart step or price alert is spent only when a channel took the message (savepoint roll back otherwise, retried next pass); maxed carts leave the candidate query; alerts rotate least-recently-visited first (`updated_at`); each run stops after 60 s; `lockPerson` is `FOR NO KEY UPDATE`; email gets `List-Unsubscribe` (no one-click POST header). Spec 10 section. Second review round: paging on microsecond text, `lockPerson` really `FOR NO KEY UPDATE`, unreachable carts filtered in SQL, migration **0174** (index only; apply by hand before the deploy).

## 2026-12-21 – PageSpeed fixes (founder)

Founder: "if they dont break anything then fix them". Live PageSpeed (home): mobile 99 / desktop 95, accessibility 100, best practices 96, SEO 100. Done: (1) the hero `<Image>` has `fetchPriority="high"` (Next's `preload` only adds the preload link; the `<img>` and the link stayed Low); (2) the three links that still prefetched on sight (header cart, header "Sign in", consent-banner policy link) now use `INTENT` (`lib/intent-link.ts`): on a local home load the post-load script fetches fell 55.3 → 4.8 KB gz (the PSI "unused JavaScript ~50 KiB": login, policy and shop chunks fetched by those prefetches), same click speed because the pointer/touch prefetch still fires; (3) zod 4 probes `new Function("")` when a schema is built, which our CSP (no `'unsafe-eval'`, never) blocks and logs as "Content Security Policy blocks the use of eval": a tiny head script (`lib/zod-jitless.ts`, hash listed in `csp.ts`) sets `__zod_globalConfig.jitless` before any bundle runs, so the probe never happens (zod then parses without its compiled fast path; results identical). **Skipped, with reasons:** legacy JavaScript 14 KiB: it is Next's own `polyfill-module` (trimStart, Array.at, flat, fromEntries, hasOwn) hard-imported by the client entry, a few hundred bytes real; Next 16's default targets are already Chrome/Edge/Firefox 111 and Safari 16.4, a `browserslist` cannot remove it and a lower target (Safari 15.4) would only add transforms. Render-blocking CSS (~230 ms desktop, ~1.1 s on slow-4G x4 mobile): `experimental.inlineCss` was measured negative on 2026-11-30 (CSS twice in the HTML, never cached) and is left off (comment in `next.config.ts`). Non-composited animation: it is `header-shrink` (the header bar's height and corner radius shrink over the first 48 px of scroll); a transform cannot reproduce it without squashing the bar's contents, so the look would change: left as is. Image sizes: `sizes="(min-width: 1024px) 50vw, 100vw"` and q75 already pick 750/828 w on phones; no change. Local measurement (390 px, Slow 4G, 4x CPU, one run each, noisy): LCP 2.24 s → 2.42 s (LCP on phones is the H1 text, held by the render-blocking stylesheet, which these changes do not touch). Screenshots of the home first screen at 390 and 1280, light and dark, are byte-identical before/after.

## 2026-12-21 – Notification soft-ask sheet (founder)

Founder: "make [notifications] like a prompt to a user so they have to accept the notifications or deny it but in the prompt make it attractive so users mostly accept it". **Decision:** a pre-permission **soft-ask bottom sheet** (centred card from 1024 px) shown at value moments only (after an order, after a booking, once on Account), with a mock lock-screen notification, three dot benefits, two equal buttons "Allow notifications" / "Not now"; only "Allow" opens the browser's one-shot permission question. **Why:** a soft ask keeps the browser prompt (a "Block" is permanent) for people who chose it; benefits in context beat a bare card. **Boundaries kept:** no confirm-shaming, no fake urgency, nothing pre-ticked, an honest "offers only if you agree" line (CCPA dark-pattern guidance 2023; promotions still need marketing consent, spec 10). **Rules:** "Not now" snoozes 14 days (existing setting); the 2nd "Not now" rests 90 days (`notifications.push_softask_max_dismiss`); stored on the device, no migration; never guests, never on a first visit, never with another prompt on the page, not on `denied`; iPhone Safari outside the Home Screen gets the 2-step "Add to Home Screen" version. **Admin:** `notifications.push_softask_enabled` (on), `notifications.push_softask_max_dismiss` (2). **No new colours, fonts or radii** (existing tokens, `KindTile`, the dot pattern). Replaces the inline card on Account → Overview; the notification centre and Account → Notifications keep the card/"This device" as the settings control. Spec 10 "Notification soft-ask sheet", spec 12.

**Addendum 2026-12-21 (founder, same day): a 4th, general moment.** After engagement (default: 3 page views AND 60 visible seconds in a visit, or a second visit within 7 days with 2 pages) on browse pages, signed-in only; both numbers are admin settings (`notifications.push_softask_general_min_pages`, `..._min_seconds`). Evidence is thin (no public thresholds for Indian e-commerce sites; vendors say A/B test), so the default is deliberately conservative to keep the accept rate high and Chrome from quieting our prompt (`docs/research/push-optin-timing.md`). Same shared snooze/caps. **Initial focus is the sheet title, no ring on either button (founder: remove the orange highlighter on Not now).**

## 2026-12-21 – Server-side API calls get their own rate-limit bucket (incident)

**Incident (13:00–13:04 IST):** a bulk check of 2,816 sitemap URLs made the API answer 429 (`api_ip_flood` / `api_guest`) to the website server's own server-side reads, because all of them arrive from one IP. Product pages returned 500 (`catalogue API 429`), and the host watchdog (calling the API from the same server) saw "not reachable" and auto-restarted a healthy stack. Googlebot crawling triggers the same thing (Search Console showed server errors and not-indexed pages).

**Decision:** (1) The website server sends `x-mechdost-ssr: <SSR_API_SECRET>` on its server-side API reads (`apps/web/src/lib/ssr-api.ts`, `import 'server-only'`; the secret is never in client code and Caddy keeps it out of the access log). The API compares it in constant time and only for `GET`/`HEAD`: such a call skips `api_guest` and `api_ip_flood` and is counted in `api_ssr:web`, capped by the admin setting `api.ssr_per_minute` (default 6000, 600 to 60000, global). Per-IP route limits are relaxed only on routes that opt in with `rateLimit(..., { allowSsr: true })` (public catalogue, price history, recommendations, reviews, offers, workshops, service types); every other route keeps its limit even with the header (security review: a blanket skip would have exposed assistant spend, checkout, coupons, invites). A wrong or missing header is the normal path; forwarded account tokens keep counting per account. (2) The website retries a read once on 429 after 250 to 400 ms; a page that still cannot load shows its existing error page (a 5xx, never a 200 soft error); Next 16 cannot set `Retry-After` from a page. (3) The watchdog treats 429 as reachable-but-busy (never a failure, never an auto-heal), warns once after 6 busy rounds, and does NOT hold the secret (probes stay unauthenticated). (4) Catalogue reads already used `next: { revalidate }` with tags; personalised reads stay `no-store`. Why not read the visitor IP: `headers()` would make cached pages dynamic. Specs: 13 "Global API limits"; runbooks: deploy §3.5, monitoring.

## 2026-12-21 - Partners type their own PIN code (founder)

Founder: "for now we will remove the pincodes like the ones which basically ask the workshop/shop/mechanics ... they can manually enter their own pincodes ... just make it easy to use". Partner application forms (mechanic, workshop, shop, Mechanic Network workshop path) no longer offer or require a served-PIN list: the field is the PIN-or-area input (type 6 digits or an area name, T button for the letter keyboard). Server: any Chhattisgarh PIN is accepted (in `pincodes`: its city; otherwise by prefix 490-497: fulfilment city RPR, "area unknown" in admin); a PIN outside Chhattisgarh is refused with `PINCODE_OUTSIDE_REGION`. `PINCODE_NOT_SERVED` is no longer raised for partner applications. Customer ordering, booking, roadside and delivery coverage are unchanged (a customer PIN must still be served). One shared check: `requireMechanicPlace` (`packages/db/src/repo/mechanic-region.ts`).

**Addendum 2026-12-21 (founder: "yes ship it, allow them to do multiple entries easily"):** partner applications also take an optional list of **areas served** (chips; up to 30 Chhattisgarh PINs; migration 0175 `partner_applications.service_pincodes`, apply by hand before deploy). Staff read it in the review screen and copy it into shop coverage or the workshop service area; it never creates coverage. Admin screens and WhatsApp staff buttons no longer need the application PIN to be in `pincodes` (city falls back to RPR).

## 2026-12-22 – Test clean-up and affected-only local gate (founder)

Founder ("Yes, do all of it") after the test audit of 2026-12-21 (9,272 vitest tests; a full local run took about 19 minutes, 800 s of it per-file start-up in `apps/api` and `packages/db`, not test bodies).

**Decision:** (1) **Local gate = affected tests + smoke set** (`pnpm test:affected`, `scripts/test-affected.mjs`): `vitest related` per package for the diff against `origin/main` plus uncommitted files, tests that read source files as text, the db integrity tier on schema or migration changes, then a measured ~2 minute smoke set (money, payments, refunds, RBAC, session, UI consistency). Config, lockfile, vitest config, CI or tooling changes fall back to the full run. **CI always runs everything** (`pnpm test`). (2) **Delete** 29 web test files (186 tests) that pinned class names, JSX shapes and pixel sizes; the UI state audit, axe and the geometry e2e specs measure the same properties in a real browser. Founder-rule guards are kept (no ticks, Hindi coverage, icon family, JS budget, inline strings, CSP, i18n parity, no AI attribution). What covers each deleted file: `docs/qa/test-audit-2026-12-22.md`. (3) **Rewrite to behaviour** where a render harness exists (`react-dom/server` + `NextIntlClientProvider`): `ustaad-card-parts.test.ts`, real redirect calls; wiring checks that need a DOM stay as source guards until a DOM library is approved (question queued). (4) **Merge** tiny api/db test files (one `describe` per former file, no test removed): 44 files into 11. Files that build their own seed data on the shared per-file database stay separate. (5) **Slow tests**: `auth-signin-speed` on a virtual clock, `auth-password-catchup` short polls, `zero-downtime-deploy` side by side; every property still proven. (6) e2e copy must not pin a policy date: read it from `en.json`.

**Not done on purpose:** the three `Desktop/autoparts` importer plan tests stay (imports not signed off); sharing one PGlite across api/db files (`isolate: false`) was not enabled: files rely on a fresh database per file (seed rows collide), so it needs a per-test rollback harness first. The 57 Playwright specs no workflow runs: run before each release (founder's answer); a release-check workflow is not built yet.

## 2026-12-22 – Dependabot batch: what was taken, what was held (founder)

Founder: "we can merge them if they dont cause any vulnerability and dont break anything" (PRs #29, #25, #23). Review
and advisory results: `docs/research/security-vulnerabilities.md` "Dependency review 2026-12-22". Branch
`deps/2026-12-22`.

- **#29 (29 minor/patch updates):** taken except two web packages kept below the PR's version for the product-page JS
  budget (spec 16; main had 0.1-0.2 KB headroom):
  - `next` stays 16.4.6 (16.5.3 adds ~1.5 KB to every page: `/shop` 181.8 KB in the PR's CI). **This holds back a
    security release:** 16.5.2 fixes 8 advisories (2026-12-15). The independent review found none reachable by us;
    16.5.3 is next, with a JS cut first.
  - `next-intl` is pinned to exactly **4.16.3**, not the PR's 4.17.4 (4.17 moves `use-intl` to 4.16, which adds
    `@formatjs/fast-memoize` and `icu-minify` to the browser: +0.3-0.4 KB on `/shop`, `/checkout`, `/orders`; with
    4.16.3 `use-intl` stays 4.15.1). 4.16.3 fixes GHSA-xg96-vg5r-gpm6 (high), which **we were exposed to**: one 14 KB
    `Accept-Language` header held the web server for about half a second in `proxy.ts`. Still open in 4.16.3:
    GHSA-xccw-x2vr-f6qm (fixed in 4.17.3), so a path check in `proxy.ts` must never be the only check.
  - **Correction (same day):** this entry first said "none of the held versions fixes an advisory". That was wrong: only
    the global GitHub database and `pnpm audit` had been checked, and these advisories are published in the projects'
    own repositories first. The review procedure now checks those (`docs/research/security-vulnerabilities.md`).
  - Not the cause of the JS growth: `lucide-react` (the icons we import got smaller), the Firebase web SDK (rebuilt with
    it held: no change) and Sentry (its own lazy chunk). The lockfile was re-resolved from `main`'s, so only the bumped
    packages move.
- **A paid AI call that may already be billed is never sent again** (`apps/api/src/ai-usage/anthropic-send.ts`; found in
  the review of `@anthropic-ai/sdk` 1.23). Since 1.17 the SDK resends by itself when a reply breaks off half-way, and
  reports it like a connection that never opened: the call was paid twice, metered once, and My Garage AI refunded the
  reservation. The SDK's retries are now off and one resend is ours: after a connection that never opened, a 409, a 429
  (waiting at most 5 s) or a 5xx (we **assume** an error reply is not billed; Anthropic does not say so), never after a 504 or a `timeout_error`. A timeout or a lost connection is **not** resent any more:
  the person gets the usual hand-off or "try again" at once, and the reservation is kept. A reservation is refunded only
  when no attempt can have run. The speech adapters use the same "never opened" test. Cost of the choice: a brief network
  drop that the SDK used to hide now shows as one failed answer.
- `typescript-eslint` 8.76 flags more unnecessary type assertions and missed optional chains: fixed in the code (70
  sites in api, db and web, mostly `tx as unknown as Tx` in tests and CLIs; each optional chain checked to compare
  against a value that is never `undefined`, so behaviour is unchanged), never by weakening a rule.
- **#25 `@types/node` 26:** closed. Types follow the runtime major (Node 24 LTS: `.nvmrc`, Dockerfiles, `engines`);
  all four packages pin `@types/node` 24.19.5 exactly (they used `^22`). `.github/dependabot.yml` ignores
  `@types/node` `>=25`; move both together with the Node runtime.
- **#23 `actions/setup-node` 7.2.0:** safe as is (SHA-pinned, release notes reviewed).
- The five UI state audit `core` failures seen on #29 (ACC-OVERVIEW-FULL-004, WS-FINDER-003/004, PTN-APPLY-004,
  ADM-ORDERS-014) fail the same way on `main` (CI run 50897376979); the step is report-only. Not caused by the bumps.
- **When the model provider fails, products are shown only for a message that is clearly about shopping** (reworked after
  the review of the first version, which sent a sales list to anyone who named a product: "my battery order has not
  arrived", "stuck on the highway, battery dead"). The test is positive: every word must be one we can explain (product,
  brand, size, part number, vehicle, PIN, buying phrase, greeting) and nothing in the last messages may be unexplained;
  one unknown word and the person gets the old reply with the support number. There is no list of complaints to maintain.
  A wrong "no" costs one product list, a wrong "yes" sends an advert to someone in trouble. Consequences we accept:
  "order", "warranty", "fitting", "urgent", "exchange" and advice questions get the support number.
  - Every products-only reply also gives the support number (admin company settings), and the website shows the contact
    button. Someone stuck on the road gets the stored roadside answer and the number.
  - A part number, size, grade, capacity or brand in the message must be on the product shown. If it is not, the reply is
    "I couldn't find that exact one yet" with no other product. If a vehicle model is named, the words are the existing
    "closest options, please check that they fit".
  - Release 2 widened the words it knows (best and cheapest, common spellings, "which one fits my Activa", offers, inch
    sizes, a budget) without changing the rule. A budget shows only cards at or below it; a rim size, "air" filter or
    product line ("Zapper") must be on the card. "Tyre punch" is a puncture and gets the roadside answer; Punch
    is the Tata car beside "Tata", "for" or "ke liye", or with a product that is not a tyre ("punch battery price").
  - "The 5 batteries we have" is no longer said when the search found five, because it stops at five (also for a cut-off
    answer on the normal path).
  - A provider failure never opens a support ticket or pauses the AI on that number, whatever `whatsapp.ai_tickets` says;
    "agent" still does both. With tickets on, the reply says to send it again, type "agent" or call.
  - Token counting is free, so any failure of it refunds the reservation.

## 2026-12-22 – Browser tests run before each release (founder)

Founder: of 61 browser spec files only 4 (shell, demo-flows, hindi-coverage, ustaad-photo-swipe; since 2026-12-21 also ustaad-shell) plus the state audit ran in CI, so the other ~57 could rot unseen. **Decision: "Run them before each release"**, not nightly and not on a cron (the repository goes private and Actions minutes get scarce).

- **How:** `node apps/web/scripts/e2e-release.mjs` (`apps/web/scripts/e2e-release.mjs`) runs every spec file once: the demo suite (desktop + phone) and the five real-sign-in specs that have their own config (admin-bell, price-history, product-page, wishlist-heart-api, workshop-apply-api; they are now `testIgnore`d by the default config). About 1.5 hours on a quiet office PC with 2 workers, up to 3 hours while other work runs (measured 2026-12-22: the demo suite alone took 1.9 h beside another agent's test runs). It is step 2 of the release checklist in `docs/runbooks/deploy.md` § 4.4. The same pass can run on GitHub runners from the manual workflow `e2e-full` (4 shards + one api job, an estimated 100 to 150 runner-minutes, not yet measured on a runner; never blocks a deploy).
- **Why not a CI job on every main push:** a main push is a release here, but pushes happen many times a day; a full pass is at least 100 runner-minutes, so even five pushes a day would use the private-repo allowance (2,000 free minutes a month) in a week. Cheaper and safe: run it locally before the release push, and keep CI's five fast files + audit as the per-push gate. Revisit when the repository stays public or minutes are bought.
- **Audit result (2026-12-22):** ~25 files had tests that no longer matched founder-approved screens; they were updated to assert behaviour (compare tray from two products, 2026-11-15; the shop portal's Today / Orders / Stock / My shop tabs; the admin phone Menu drawer; Add vehicle v2 and vehicles moved to My Garage, 2026-11-29; replies instead of comments and no Pause on stories, Mechanic Network; the privacy banner hides the assistant button, 2026-11-30; confirm step on delivery decisions; delivery code checked at the 4th digit; Choose-as-best inline confirm). No spec was retired. Three checks follow approved behaviour now: the compare tray's Clear keeps focus inside the page content (not necessarily on the first card, bug 2026-11-24); opening a comparison question no longer asserts where focus lands after a client navigation (it lands on `<body>`: open accessibility follow-up); calm mode (2026-12-10) folds the admin override note on an order card, so the test opens "Details" first. Two small app fixes the tests exposed: the demo's Save-tick switch now follows the browser copy (`apps/web/src/lib/motion.ts`: the `<html data-motion-off>` list is the demo defaults and kept a switched-on default-off touch off), and the sample-data Mechanic Network no longer waits forever for a sign-in token when it sends words (`correctForSend` returns the text as typed outside Firebase mode).
- **Rule going forward:** a release is not done until the release browser pass is green or each red test is filed as a bug; never skip or weaken a test that guards money, orders, permissions, consent, payments, Hindi coverage or a founder rule.
- **After review (same day):** a test that shows a real bug stays red and is filed, not softened: today that is the wishlist account-switch test (A's products stay on screen until the reload).

## 2026-12-22 – /admin looks like it does not exist to non-staff (founder)

Founder: "anyone is able to see mechdost.com/admin like without signin and not admin access it should give the users an impression that it doesnt exist at all right?" Before: every `/admin` address answered 200 with the console's title and a sign-in card, `robots.txt` listed `/admin`, and the header search data in the HTML of **every public page** carried the ids and names of all console sections, and every product card's data carried the staff edit link into `/admin/catalogue`.

**Decision:** for everyone who is not staff (guest, customer, shop, workshop, mechanic) every `/admin` address, known or not, in both languages, is the same HTTP 404 page as any address nobody ever had.

1. **How the server knows:** a constant hint cookie `md-staff=1`. No staff token reaches the website host (the Firebase session lives in the browser and goes only to the API), so nothing there can be verified. The browser writes the cookie when a staff sign-in reaches its phone-code step or `GET /v1/me` shows a staff role (or an ended staff session). **It is never an authorization boundary:** anyone can set it by hand; it then shows an empty frame that ends in the not-found page, and every byte of console data still comes only from the API, which checks the session, the 2FA claim and the permission on each call.
2. **Same 404:** without the hint, `proxy.ts` routes the request to an address that has no page (`/en/Admin/…`), so the ordinary catch-all answers; the proxy decides from the address next-intl is about to serve, so every spelling it cleans up (`/%61dmin`, `/ad%09min`, `/hi/%09/admin`) counts as `/admin` (tested with the real middleware, 4.16.2 and 4.16.3). `/login` gets its nonce policy the same way. The layout, both pages and both `generateMetadata` also check the hint (`guardAdminPage`). Server metadata of the console is only "MechDost"; the real tab titles are set in the browser once the account is known to be staff.
3. **Staff are not locked out.** Signed in before the deploy: any page writes the hint; if `/admin` is the first page, the 404 shows for a moment and the page loads once more by itself. Ended staff session: the hint stays, so the calm "Staff sign-in needed" card stays. Sign-out clears it; signing in as someone else rewrites it; a revoked role clears it at the next `/v1/me` check; a newly granted role needs the usual staff sign-in, which writes it (the "Sign in" line of the 404 leads there; no ordinary page asks `/v1/me`, so nothing refreshes the role by itself). The hint is written again on every page load, because Safari keeps a script-written cookie for 7 days at most.
4. **Alert links on a new phone:** every 404 page (all addresses alike) has a quiet "Sign in" line, for signed-in browsers too (review 2026-12-22: a role granted since the last sign-in, or a lost Firebase session under a remembered site session, needs it). It leads to `/login?from=missing` and returns to the missing address after sign-in, so a WhatsApp or email link opens the right console page. No template changed (Meta-approved buttons keep their `/admin/…` URLs). `/login?next=/admin/…` still works; a customer who signs in there lands on the ordinary 404. **New staff messages use `https://mechdost.com/login?next=<encoded /admin path>`** (Mechanic Network: `%2Fadmin%2Fustaad%3Fsection%3Dholds`, `…verify`, `…appeals`; Hindi `/hi/login?next=%2Fhi%2Fadmin…`): signed out it opens the ordinary sign-in page, and a confirmed live staff session is sent straight on (`staffForward`: same-site `/admin` paths only). An ended staff session and everyone else stay on the sign-in page; one sign-in there is enough (the answer kept for the page load is replaced by the sign-in's own, `noteStaffSignIn`). A staff member whose browser session at the sign-in service is gone also stays on the form (the state is `unknown`, not `ok`).
   **No endless skeleton (review 2026-12-22):** the console waits for the staff answer (sign-in service, then `GET /v1/me`) for 8 seconds at most (`STAFF_ANSWER_LIMIT_MS`), and its menu and section for their permissions the same; `fetch` has no limit of its own, so a request that hung kept staff on an empty skeleton (before this change too). After that it opens as when the request fails; a later "ended" answer still shows the calm card.
5. **`robots.txt` no longer lists `/admin`** (the file is public, and a 404 is never indexed). This changes the crawl-rule list of 2026-11-17. The staff header search loads console pages, and the admin's own titles for them and links into them (`searchNavPart`), from `/api/admin-search/{locale}`, which is 404 without the hint.

**Cost:** console pages render per request (they were static); the shell asks for a page on hover, focus or touch. Public pages stay static. **Known traces:** the names of public JavaScript chunks and `globals.css` rules mention "admin", Next.js lists the site's top-level folder names in the data of every 404 page, and the reviews and quotes message bundles still hold some staff wording (`api_admin_*`). The self-hosted server names the rewrite in an `x-middleware-rewrite` header; Caddy removes it on mechdost.com (`deploy/Caddyfile`), so only a server without Caddy shows it. Data requests still carry `x-nextjs-rewritten-path`, which the client router reads. Reading the code can still tell that a console exists; visiting the address cannot. `/partner` is out of scope and still answers 200 with a "this area is for…" card.

## 2026-12-22 – After another account signs in, nothing of the earlier one stays on screen

Found by the release browser pass (wishlist test): the reload that follows an account switch could leave the earlier account's products on screen. **Ruling:**

- The page is hidden at once when another account appears (`<html data-account-switched>`; an open payment window stays visible). The one full reload follows as before; a focused field no longer holds it, since nothing can be seen or typed.
- My Garage, the notices page, the account sections and the bell restart their state when the account changes (never for a guest signing in, a token refresh or a sign-out).
- Every real sign-in stores its Firebase uid on the site session (`authUid`, required to adopt a sign-in). The wishlist is asked for and drawn only for that user. Sessions saved earlier are confirmed by the mobile number and the uid is kept under `mechdost-session-uid`: nobody is signed out, reloaded or shown a different screen.
- Not covered: other per-account screens compare no uid on a fresh load (they read the API with the Firebase token, so they show the Firebase user's own data).

## 2026-12-22 – Mechanic Network staff WhatsApp alerts (founder: verification, appeals, held posts)

Founder, asked which other staff queues of the Mechanic Network should reach staff on WhatsApp: "Verification requests, Appeals,
Held posts". Reported posts stay bell-only. Builds on the staff alerts of 2026-12-10.

- **Three UTILITY templates (en + hi), audience `staff_alert`, not submitted yet**: `staff_ustaad_held_post`,
  `staff_ustaad_verification`, `staff_ustaad_appeal` (keys `staff.ustaad_*`). Exact text: `docs/runbooks/whatsapp-templates.md`.
  **Update, same day:** Meta rejected `staff_ustaad_verification` in both languages at once (`INCORRECT_CATEGORY`), most likely because
  "verification" and "proof" read like a login-code message. Founder: "Yes, use it and resend". The event now sends
  `staff_ustaad_badge_request` ("Mechanic Network request to review: … asked for the … badge and sent: …"), same parameters and button; the
  refused name is retired. The bell and the console keep the word verification.
- **Held post** (the word filter held a post: report source `auto_word` / `auto_scam`, target a post): quick replies **Publish**
  and **Remove** plus a static "Open to review" link to `/admin/ustaad?section=holds`. Each button has its own one-time token
  (`publish_held_post` / `remove_held_post`, codes `hp` / `hr`), entity = the hold report at its version. A tap calls
  `actOnUstaadReport` (Keep / Remove), the console's own decision, so scope, version, self-moderation, audit, events, the
  member's notice and the media move are the same; the second button, a colleague's button or a repeat answers "Already handled
  by <name> at <time>". Publish for a post with a photo: see "held-post alert shows the photo" below.
  Answers, comments, jobs, stories and messages that the filter holds stay bell-only (a message is private).
- **Verification request** (a member asks for the badge, at the request) and **appeal** (a member files an appeal): bell +
  WhatsApp with one static "Open to review" link (`?section=verify` / `?section=appeals`); no approve-by-WhatsApp (photos and IDs
  need the console; an appeal needs someone who took no part). The bell kind `staff.ustaad_verification` existed but was never
  raised; it now is, and a new bell kind `staff.ustaad_appeal` was added.
- **Links go through sign-in (same day)**: `https://mechdost.com/login?next=%2Fadmin%2Fustaad%3Fsection%3Dholds` (Hindi:
  `/hi/login?next=%2Fhi%2Fadmin%2F…`; also `verify`, `appeals`), because `/admin` will answer 404 to anyone the server cannot
  recognise as staff. The automatic forward of an already signed-in staff member **depends on `feat/admin-hidden` being live**.
- **Founder approved the wording of all four templates and their submission (2026-12-22)**; the lead submits after the review.
- **Recipients**: the bell's rule (`STAFF_WITH`): `ustaad:moderate` (held post, appeal) or `ustaad:verify` (verification) in the
  member's city or all cities, verified phone, own staff-alert switch on; the member themselves is never asked about their own
  item. Language = theirs. Dedupe per (event, item, version, person). Quiet hours: none, like the other staff alerts.
- **What the message carries**: display name, city, words from fixed lists (reason, level, proof kinds), time; a held post also
  at most 60 characters of its text with phone numbers and e-mail addresses masked (`[phone]`, `[email]`); an appeal its report
  code. Never a phone number, ID or certificate number, document or the appeal note.
- **Admin control**: one switch per kind, default ON (`notifications.staff_wa_ustaad_held_post`, `_verification`, `_appeal`,
  Admin -> Settings), on top of the event switch in Admin -> Notifications and Meta's approval per language. Before approval
  nothing is queued and nothing fails; the bell still rings.
- **Migration `0176_staff_wa_held_post_actions`**: widens the `staff_whatsapp_actions.action` CHECK. Apply by hand before deploy.
- Analytics: `staff_wa_alert_sent` (`action` now also `publish_held_post` / `remove_held_post` / `open_link`), `staff_wa_action`.

## 2026-12-22 – held-post alert shows the photo, and the review fixes (founder "ok build it")

Asked "why cant whatsapp show the photo or video?", the founder chose the version that shows it. This replaces "Publish is refused
for a post with a photo or video" above.

- **What staff see.** Words only: text alert, Publish works. Exactly one photo: `staff_ustaad_held_post_photo` (UTILITY, en + hi,
  image header; the same words, parameters and buttons) with that photo, Publish works. Several photos: the first photo and the
  count in the excerpt ("3 photos"), Publish answers "open it in the console". A video, alone or with photos: text alert that says
  "video" (no still frame of a video is stored today), Publish refused the same way. Remove works for every held post.
- **Publish is decided at the tap, from the post as it is now.** Its files must be exactly the photo that person was really shown
  (`staff_whatsapp_actions.shown_media_id`, written only after Meta accepted the photo message). A swapped, added or missing
  photo, or a person who got the text version, is refused. Also refused: a link, a poll or fix details the alert did not
  show, and another open report on the post. Words cut at 60 characters stay allowed.
- **The held file never becomes public.** The worker reads it from the private bucket, makes a JPEG (long edge 1080, no EXIF or GPS),
  uploads it once per alert to Meta (`staff_wa_photo_uploads`) and sends it by media id. No public or signed link exists; logs carry
  codes only.
- **Fallback.** Template not approved in that language, or the file cannot be read, converted or uploaded: the text alert, once,
  no retry of the picture.
- **Never sent as a picture:** any file of the post under a legal hold, not verified or flagged by the image-safety classifier
  (`safety_flagged`; the score cannot tell an adult from a child); an open `minor` or `auto_safety` report on the post or its
  author; an author with any file held for the law. Checked when queued and again before every send. **Limit:** no classifier is
  connected (Q-U6, the default says "not checked"), so today only reports and holds can stop a picture, not its content.
- **Copies stay behind (founder accepted, 2026-12-22):** a sent photo stays on the staff phones and with Meta (30 days in its media
  store) even if the post is removed later.
- **Switch:** the held-post switches rule both versions; the photo version is not listed on its own (`switchedBy`).
- **Second review (same day), and the photo version sleeps.** The lead does not submit `staff_ustaad_held_post_photo` for now, because no
  image-safety check exists yet. Until Meta's approval of it is on record ("never synced" counts as no) a post with a photo goes as
  text that says "(1 photo)", nothing is uploaded, and Publish asks for the console. `pnpm wa:templates --submit` skips it unless named with
  `--include staff_ustaad_held_post_photo`.
- **Publish is an allow-list** (`staff-wa-held-fields.ts`): it works only if everything readers would see is in the alert. The original
  behind "see original" (when it differs), poll, link or video, fix cause and fix, the AI, Sponsored, Pinned and Featured labels, voice
  and video summaries, captions and before / after labels all send Publish to the console. Every column of a post and every table on it is
  classified; a new one fails the build and the test until someone decides. When the original is what the filter caught, the alert quotes it.
  **Loosened after the third review (lead):** vehicle type (fixed list), vehicle model (admin catalogue) and tags no longer block Publish,
  because no member can write words in them. A tag passes only while it is live and made by us (starter list or an admin's console
  edit). A hold already takes a pin or feature off (migration 0140), so Publish never brings "Pinned by MechDost" back.
- **What was caught must be readable** (security review, same day): the 60 letters start at the caught words when the beginning does not
  show them ("…text"), and Publish works only if every signal and listed phrase can be read in the words that person was sent. Caught words
  cut off or masked (`[upi]`, `[phone]`), or a hold with no recorded signal, send Publish to the console; harmless words cut off do not. So a
  post held for a UPI id or a number is always published from the console. The hold report records the signals of the screen itself
  (poll options, link title and author included); a report whose note is empty or not made of known signals stays open when the author
  deletes the post. Every occurrence must be readable, and a word the cut splits counts as cut off (a link never shows half its address).
  Signals add up over edits, so a post whose catch was edited away is published from the console.
- **An edit of a held post** moves its open automatic report to a new version in the same transaction, so a decision on the old words
  is refused in WhatsApp and in the console. The old buttons close ("changed") and a fresh alert goes: per person
  never two within 10 minutes and at most 3 per held post. An edit inside the 10 minutes leaves one waiting alert with the last words;
  after the third alert only the bell and the console remain. An older alert a worker holds during an edit does not use up the maximum
  (it is dropped at its own check), so the last words always get theirs; at worst a person gets a fourth. Queueing the same version twice
  keeps the waiting alert. Dropped alerts (`alert_out_of_date`) are not failures in the figures or the ops alert.
- **The author deletes a held post:** its open automatic report is dismissed by the system (new transition `open → dismissed` by
  `system`), the bell clears, the buttons close. **Not for a money ask** (reason `job_scam`, or a fee phrase, UPI id, pay-app or OTP signal
  behind another reason): that report and its bell stay, so staff can still warn; editing the scam away first does not soften it. A report in review (a ban waiting for its second person) stays.
- **A handled item clears for everyone** (founder): the verification bell on approve, reject and withdraw; the appeal bell on the
  decision. A staff member gets no bell about their own request or appeal.
- **Masking for WhatsApp** is its own, stricter function (`maskForStaffWhatsApp`): spaces collapse first; phone and ID-like numbers
  with any separators, UPI ids, number plates and e-mail addresses (also written "(at)"), in the text and in the display name. A run of ten or
  more digits says `[phone]` only when written like an Indian mobile number, else `[number]` (tyre sizes, part numbers, prices). The word
  filter's patterns are unchanged.
- **Privacy policy (founder: "Yes, add it", then "Yes, use the fuller version")**: the built-in text now says that for a held post, a
  verification request or an appeal, moderation staff may receive the member's name, city and a short summary (for a held post, part of its
  text) on WhatsApp through Meta. That is what the three alerts carry; no photo while the photo version sleeps ("Last updated" 22 December
  2026, both languages).
- **A tap always gets an answer** (an unknown number or a flood still gets none): an error says nothing changed; a removal whose
  files could not be moved says "check it in the console" and is logged. Nothing retries such a move by itself.
- **Migrations, by hand before deploy:** `0176_staff_wa_held_post_actions` (rewritten as one atomic DO block) and
  `0177_staff_wa_held_post_photo` (`shown_media_id`, `staff_wa_photo_uploads`).

## 2026-12-22 – rejected applicants also get WhatsApp (founder)

Follow-up to "2026-12-10 - Staff WhatsApp alerts and one-tap Approve / Route" and the approval notices of the same day, which kept a
rejection email-only ("founder's call"). Founder, 2026-12-22: "Yes, WhatsApp on rejection". A rejected seller, workshop or mechanic
application (not delivery agents) now also gets WhatsApp `partner.application_rejected` (UTILITY, en + hi, not yet submitted) and a
bell notice of the same kind, in the decision's transaction, with the reason as plain words from the rejection code (never the staff
note), the support number from Admin -> Company details and an "Apply again" button to the apply page of the kind. Same gates as the
approval message. Text and button: spec 10 "Rejected applicants also get WhatsApp"; runbook whatsapp-templates.

**Wording changed the same day (founder: "use the new version").** "You can apply again after fixing this" reads wrong when the reason
is the area or a duplicate, so it is now "If something has changed you can apply again, or call us on {{4}} for help." (Hindi "अगर कुछ
बदला है तो आप फिर से आवेदन कर सकते हैं, या मदद के लिए हमें {{4}} पर कॉल करें।"); the bell says the same without the number.

## 2026-12-22 – Roadside texts say "mechanic or workshop" (founder)

Asked who the roadside texts should say is coming, the founder chose to **keep "mechanic or workshop"**, because either can be
sent. It applies to the roadside page intro, the "finding someone" message after paying, the assistant's stored answer, its
briefing and the service policy sentence. The briefing and the policy sentence said only "workshop" before; they now name
both. The rule of 2026-12-10 is unchanged and narrower than it was read for a day: a **mechanic** is never _called_ a workshop
(the page and messages print the responder's name). The stored answer is as it was, so no reseed is needed.

## 2026-12-22 – Account switch follow-ups

- A page hidden by a switch asks no "Leave site?" question; cancelling it would leave it blank.
- STALE_SESSION is silent only while a switch is on its way; a Firebase user that differs from the site session is otherwise asked to sign in (hearts and wishlist page).
- A sign-in over another account drops that account's recently viewed list, drafts and browser cart first, synchronously. If the site session cannot follow Firebase, Firebase is signed out again (and the other account signed out here too).
- The admin console stays open after a lost role only when the API had confirmed the session; after an unanswered check a late answer can turn it into "Page not found".

## 2026-12-22 – WhatsApp messages switched on: price drop, back in stock, cart reminder, picture welcome (founder)

Meta approved all four and bills the two alerts as marketing (about ₹1 each instead of 14 paise). Founder: send the alerts to
anyone who asked for that alert (the request is the consent), switch on the cart reminder (people who agreed to WhatsApp offers)
and the picture welcome (`account.ready_photo`, once per new customer), "turn them all on". The held-post, badge, appeal and
rejected-applicant messages are switched on too and start when Meta approves each language. The held-post photo version stays off.

## 2026-12-22 – The Hindi font no longer makes the page jump on a first visit

Found by CI (layout shift 0.13 on the Hindi product page). **Ruling:** the web font and `font-display: swap` stay (Hindi text is never invisible); the device's own Hindi font is scaled to the web font's width until it arrives (`hindi-font.css`, Windows and Linux; Android's is the same font). The shift limit is not raised. Only measured fonts are listed: iPhone, Mac and Samsung are open, and an early request for a smaller font file on `/hi` pages is the proposed next step. Numbers and method: spec 16 "Hindi font without a jump".

## 2026-12-23 – Next.js 16.5.3 and next-intl 4.17.4, with less code on every page first

Founder approved the Next.js security update (2026-12-22, "Dependabot batch": held for the JS budget). Branch `deps/next-16.5`.

- **Room first, then the bump.** 16.5.3 adds 1.7 to 1.8 KB gz to every page (2.5 to the order page). The cuts are in the code every page carries (header and layout islands), not in one page: spec 16 "Code of every page". No feature, text or look changed, the 180 KB budget is the same, no test was relaxed.
- **`next` 16.4.6 → 16.5.3** (exact): the 8 advisories fixed in 16.5.2 are closed. New hard dependency `@next/safe-image-optimization` 0.0.5 (Vercel's own Rust image decoder, native binary per platform); it is only used behind an experimental switch we do not set, sharp still makes our images. We keep 16.5's new chunking default.
- **`next-intl` 4.16.3 → 4.17.4** (exact): it now fits, and closes GHSA-xccw-x2vr-f6qm. The language routing no longer serves `/ad%09min` or `/%61dmin` as `/admin`: such spellings are plain unknown addresses, for staff too. So the hidden-console rule reroutes only the address really served as the console; a misspelled one is answered as typed (rerouting it made the answer 3 bytes shorter than an unknown address's, found by `e2e/admin-hidden.spec.ts`). Asked of the real server: with the staff hint, no misspelling reaches the console in either language; the pages' own check stays behind it. **The sign-in page's nonce policy now goes by the page really served**, like the hidden console (`servedPath` in `proxy.ts`); before, a misspelled address answered by the 404 page would have got it.
- What in 16.5 touches us, and how each was checked: `docs/research/security-vulnerabilities.md` "Next.js 16.5.3 and next-intl 4.17.4 (2026-12-23)".

## 2026-12-23 – One honest review request, and counts only when they are real and large enough (growth item 10)

Founder, 2026-12-21, approved item 10: "Honest social proof and a single post-delivery review prompt". Rulings while building (specs 02 "Honest counts", 10 "Review request"):

- **One request per order or paid booking:** the bell the next day, then at most one email five days after the delivery if the bell was ignored, then never again. "Ignored" = not opened and not removed; opening the form without writing is an answer too.
- **The day-0 texts stopped asking.** The delivered and completed bell and emails asked for a review on the day itself; together with the new request that made four asks. They are plain status messages now.
- **It counts against the shared weekly budget.** Order messages are outside it because the person needs them; this one is our wish. Alternative (outside the budget) rejected: a person could get three reminders and two review asks in one week.
- **It is not promotional** (no marketing consent needed): it sells nothing, carries no price or reward and concerns the person's own purchase. It has its own off switch and a stop line. This differs from the cart reminder ruling of 2026-12-21 on purpose; the founder can overrule it (Q-REVIEW-1).
- **Unhappy customers are not asked, but never silenced:** the form on the order page is open to everyone, and reviews are published whatever the stars.
- **No average below 3 reviews**, on every screen and in structured data, workshops included. Fixed in code: an admin setting could present one opinion as a rating.
- **"In Raipur" means in Raipur:** courier orders to other towns are not in the monthly count.
- **No WhatsApp** in this version: no template exists, and Meta would bill it as marketing.

**After the independent review (2026-12-23, same feature).**

- **A problem reported from Account → Support ends the request**, whatever it was about: that form asks for no reason, so a broken part cannot be told from a late one. Requests that name no order (WhatsApp, a guest form) hold it while they are open.
- **One order at a time, a week apart.** Reading "at most one review message a week" to the letter would push every day-5 email to day 8, against the approved "bell, then an email about five days later". So the rest week is between orders, and an order's own email is not held by its own bell.
- **Account → Alerts opens for every account**, not only customers: shops and mechanics buy parts too, and must be able to stop the messages.
- **Migration 0178 can be run twice**, and neither a delivery nor a review depends on it.

## 2026-12-23 – Demo mode is dropped: "Actually we can drop it since it's basically pointless right" (founder)

The founder decided to drop it (2026-12-23, the words above). **Going in stages, and no new demo code meanwhile, is the lead's plan.** Demo mode is the second version of the website that runs on made-up data in the browser (about 18,300 lines only it uses, 40 screens that exist twice). Customers never see it. Plan, inventory and order: `docs/plans/demo-mode-removal.md`.

- **In stages, one release per area, never before the tests that stand on it have moved.** 67 browser spec files, the Hindi gate and the JS gate look at the demo build today. Partner portals and the Mechanic Network go first, shop, cart and sign-in last.
- **From now on nothing is added to it.** A new screen, feature or rule is built once, on the API. `apps/web/test/demo-mode-shrinks.test.ts` fails on a new demo file or a further production file that imports demo code; its list only gets shorter. This ends the earlier habit of building a feature "in the demo too" (2026-11-14).
- **New browser specs run on the build customers get**, with the UI audit's pretend API (`apps/web/e2e/real/`). Proved on the workshop portal: 12 tests, computer and phone.
- **The JS weight of the real build is printed in CI, report only.** The gate stays the demo-build table until stage 2. None of the twelve measured pages is over 180 KB on the real build; the highest is `/checkout` with 177.8. The gate never covered the rest: 40 of the 58 prerendered pages of the real build are over (35 of the 54 the demo build also has), among them the garage, the account and the partner portals (table in spec 16; Q-DEMO-2).
- **The live code inside the demo folder is moved, not deleted** (session, cart storage, password rules, category keys). The storage keys keep their names, or everybody would be signed out.
- **Dev and test logins stay until the sign-in stage** (`docs/runbooks/demo.md`). `pnpm db:seed:demo` is not demo mode and stays.

## 2026-12-23 – Checkout asks to sign in before the form; the first order offer is a real coupon, off (founder)

Founder: "U can fix the checkout thing" and "we can build the 100 off the first order but keep it off for now and keep it admin configurable"; "we can leave the cod as it is". Specs 03 "Sign in before the form" and "First order offer".

- **Signing in stays required** and is asked first, with "Create account" as the one main action. Ordering with only a phone number is not built (founder: not for now).
- **The step exists in the real build only.** The demo keeps guest orders. Alternative (the step in both) rejected: it would rewrite many demo browser tests for a build no customer sees. Cost if wrong: a founder demo shows the form at once.
- **What was typed is kept for the same person only**, 30 minutes, in the tab. It carries the account's id and is deleted when anybody else's session starts, at sign-out and when the order is placed. A session that ended elsewhere does not delete it: that is the case it exists for. Consent and the way to pay are never kept.
- **The offer is one automatic coupon, seeded paused** (`FIRSTORDER`, migration 0181, data only), edited and switched on in Admin → Coupons. Rejected: `offers.first_order_*` settings beside the coupons, because the same offer would then have two switches and two amounts that can disagree.
- **No promise without the coupon.** `/raipur` reads the public offers list; paused, unreachable or demo = the line is not there. The offer is out of the page's search description for good.
- **"First order"** = no earlier order on the account with a part that is not cancelled, rejected or returned undelivered (the coupons' existing rule, now written down and tested for every status).
- **The false PIN line** ("PIN codes starting 4920") is replaced by one that points to the PIN check.

**After the independent review (2026-12-24, same feature).**

- **A buyer's own unpaid online order gives the first order offer back when they place again**, through the existing expiry in the placing transaction. A payment that is authorised is left alone; money that arrives later goes to the refund queue. Alternative (wait 30 minutes) rejected: it hits exactly the new buyer whose first payment failed.
- **One order at a time per account.** The advisory lock is per customer instead of per request key: the same cost, and two orders sent together can never both be "first".
- **A request key belongs to one way to pay**, checked against the stored order, not by changing the fingerprint: a changed fingerprint would have made retries across the deploy look like new orders.
- **The offer pages are cleared with the catalogue**, the tag every coupon write already clears; no new tag.
- **The checkout of the real build is tested in CI and blocks**, on the build the job `web-real-mode` makes anyway.

**Second review (2026-12-24, same feature).**

- **One cart is one live order, whichever way it is paid** (spec 03 "One cart, one order"). An unpaid online order is closed when cash is chosen; a paid, authorised or cash order refuses the second one and is named. Alternative (a warning only) rejected: the money can arrive half an hour later, when nobody is looking.
- **The buyer's own open online order is recognised by products and quantities alone** (second part, 2026-12-24): it holds no money, so closing it costs nothing, and a reload, a corrected address or a ticked GSTIN are the same intent. Another quantity is left alone: probably a correction, not certainly. For cash and paid orders the whole request must be the same, or a real second order to another address would be refused.
- **30 minutes**, the default time an online payment may take, is how long a cash or paid order stands in the way of the same cart. Longer would refuse real repeat orders.
- **The comparison ignores Coins and coupon**: the first order holds them, so the second request cannot carry them.
- **An authorised payment never becomes failed.** Razorpay's life cycle has no such step (docs read 2026-12-24); the transition is removed from the machine for orders, workshop bills and roadside.

## 2026-12-24 – Safe clean-up 1: dead weight removed, nothing changes for anyone

From the size audit of 2026-12-23. Rule for the whole job: an item goes only when it is proven unused; everything doubtful stays and is listed in the report.

- **Database snapshots: only the newest is kept** (157 older files, 122 MB, 4.15 million lines removed). `drizzle-kit generate` gives the same SQL and the same snapshot with and without them; the migrate step and the test database never read them; a fresh database has the same columns, constraints, indexes, triggers, rights, policies and functions. The git history keeps the old files.
- **The gap 0167 to 0178 is closed.** Migrations 0168 to 0178 were written by hand without a snapshot, so the next `generate` would have written all nine new tables again. The new `0178_snapshot.json` was accepted only after a database built from the generated SQL matched the hand-written one in all columns, constraints and indexes. Two index names in the schema files were corrected to the names the database really has (`product_popularity_city_id_idx`, `service_types_created_by_idx`). No migration, no change to the live database.
- **The snapshot stays out of the image builds** (`.dockerignore`); the journal and the SQL files stay in.
- **Unused code:** 198 exported names went (192 of them in `packages/shared` and `packages/db`), with the old account vehicles form (`VehiclesApi`, replaced by My Garage on 2026-11-29). A name went only when no source, test, script or importer spells it. Kept although unused: database tables and stored codes, analytics names, demo files (another branch), files changed on the checkout branch, the partner kit's export list (a test holds it), the image safety placeholder, answers of delivery endpoints that have no screen yet.
- **The four "unused test files" of the audit are live** browser tests with their own Playwright config; `knip.json` now says so.
- **Unused texts:** 121 keys removed in English and Hindi (14,513 → 14,392). A key went only when its last part is spelled nowhere in the code or tests and no template string can build it; the typed messages (`src/global.ts`) make the compiler the second check.
- **Dead settings: report only** (`docs/plans/dead-settings.md`). 21 settings are read by nothing; 15 can go, 3 should be wired up, 3 wait on a decision. Found on the way: a paused or suspended workshop can still post jobs.

## 2026-12-24 – Admin settings do what they say, or they are gone (founder)

The founder, on the report of 21 settings that no code reads (`docs/plans/dead-settings.md`, branch `chore/safe-cleanup-1`): make them work rather than delete them, with named exceptions. Built on `feat/settings-that-work`, migration 0180 (one trigger condition). Details: spec 23 § 21-SET.

- **Work now:** the media space warning, the question switch, closing quiet questions, join attempts a day, the data saver start, the weekly summary ("Digest sounds good").
- **Removed from the console, the rule stays in the code:** mechanics only, never charge job seekers, the 18+ confirmation, "a report about a minor restricts", checked employers. A switch that cannot be switched is not a setting.
- **Removed, nothing behind them:** pausing perks after inactivity ("we won't pause perks after inactivity as of yet"), the video quality target and archiving old videos (both paused), the WhatsApp offer cap of the network (whoever builds such messages uses `notifications.promo_per_week`), the fast track for approved applications (overtaken 2026-12-06), widening a question to other cities (**returns with the second city**), and the three settings of the exact pin.
- **Scaling: video.** Video quality and archiving come back when video volume grows. Re-encoding needs more than the 1.9 GB server: a bigger server or an outside video service. Until then the size cap, the length cap, the daily and member quotas and the network budget are the control.
- **A paused or suspended workshop is not an employer.** It cannot post, and its open jobs are hidden from everyone but the poster while it lasts. Chosen: the readers ask the workshop's status and no job is changed, so everything is back the moment the workshop is. Rejected: closing or pausing the jobs (their applications would close with them, and somebody would have to undo it).
- **Media space: once a month, not once a crossing.** Usage around the line moves up and down with every upload and purge; "every crossing" would ring again and again. A changed budget or percentage counts as new.
- **The weekly summary replaces the daily likes notice** while it is on: the spec's words are "instead of many pings for low-priority kinds". Answers, replies and messages still ring at once, because somebody waits. It tells only what the member missed since their last visit, plus the likes of the week. Q-DIGEST-1.
- **Exact pin:** the 2026-11-26 ruling "exact pin only if the mechanic opts in" was never finished: the switch was stored and nothing showed a pin. Hidden until the founder decides (Q-PIN-1); stored choices are not touched. The privacy text and two screens promised it and a "rough circle" that nobody sees; they now say what is true.
- **Agent documents:** the console said they are deleted; nothing deletes them. The help text is true now, and the deletion job **blocks the delivery agent launch** (spec 24 § 14a, Q-DA3).
- **Guard:** `packages/shared/test/settings-are-read.test.ts` fails on a setting of either registry that no code names. It printed exactly the 21 of the report before the change. Allowed by name: keys built from parts, and the agent document setting with its launch item.

**After the independent review (same day):**

- **A visit is remembered on every member request, and is not an edit.** The summary repeated what a member had already read, because the last visit was only written on the standing page. The stamp moved into the guard of all member routes. That alone would have refused profile saves (each visit raised the member's `version`), so migration 0180 lets the version trigger skip an UPDATE that changes only `last_active_at`. It is applied on 0178 and ships first; there is no 0179, the first-order offer follows as 0181. Each process remembers whom it stamped in the last minute and sends no statement for the rest (this project has already had an outage from its database pool, 2026-12-12); a stamp that fails is logged, because the first bug stayed hidden for three weeks. Rejected: a separate table for the stamp (a second source for four readers). From now on the WhatsApp "member is in the app" skip and the active-member figures are real; earlier figures are too low and are not repaired.
- **The first summary says less, not twice.** Nothing from before 26 December 2026 counts, because earlier visits are not known; likes count from each post's last daily bell, whatever the date.
- **Answering and closing a question lock the same row.** Whoever comes first is served; "a question that gets an answer stays open" is true for an answer that was being saved when the closing began, not for one sent after it.
- **Data saver:** an old choice on a phone is removed, not copied. It belonged to the phone, perhaps to another person.
- **Daily limits:** the setting is the cap; the fixed rate rule in front is a flood guard above the setting's highest value. Hashtag follows keep 20 a day under a rule of their own.
- **A paused or suspended workshop and a job without an employer:** refused with a clear message instead of quietly posting as the trade account or the Garage Malik (default, Q-JOBS-SUSP-1). Another workshop of theirs in good standing is still used.

## 2026-12-24 – The checks stand on the build customers get (demo mode removal, stage 2)

Builder's rulings on the lead's brief; plan `docs/plans/demo-mode-removal.md`. Nothing changes for customers, no demo screen is deleted.

- **The JS budget is checked on the build customers get and blocks a release** (job `web-real-mode`): the same twelve addresses, the same 180 KB. The demo build's table is only printed until the demo is gone. The plan wanted about a week of printed numbers first; it blocks at once, because four runs on GitHub printed the same figures to the decimal for the same code.
- **One way past it, for a security update: `JS_BUDGET_REPORT_ONLY_UNTIL`,** a repository variable with a last day, at most seven days ahead. It ends by itself and puts a warning on the run, also when it is set and does nothing. A variable so that no commit carries it by accident; that is a rule, not a lock, because `gh` on the founder's PC has admin rights: agents ask the founder and never set it. Rejected: a commit trailer (it would travel with the code) and a plain on/off variable (it would be forgotten on). Runbook deploy § 4.5.
- **The gate weighs files as long as the customers' (review 2026-12-24):** the image for customers is built with browser source maps, which adds a line to every script, 0.4 to 0.6 KB a page; the gate's build does the same now (`/checkout` 178.5). A page that was not really weighed fails: no script named, a script without a size, or the shop without its products.
- **The image for customers is always the real website:** `apps/web/Dockerfile` stops unless the two modes are exactly `api` and `firebase`. `demo` by name stays possible for the browser suites only.
- **A job that only prints cannot stop a release:** `e2e-audit` has `continue-on-error`, and each step that can hang has its own limit. Rejected: a shorter limit on the job itself. A job stopped by its own limit counts as cancelled, that cancels the CI run, and the deploy is skipped; it happened twice.
- **The 40 heavy pages stay outside** and are printed on every run (Q-DEMO-2 is the founder's).
- **A production build names its data and sign-in mode or it stops.** Unset, empty or misspelled used to mean the made-up demo. The demo is asked for by name (`build:demo`). `pnpm dev`, lint, typecheck and `next start` work without. Rejected: falling back to the real modes, because a build without an API address or Firebase keys would then be published broken instead of not at all.
- **The Hindi gate has its second half on the build customers get:** 185 openings on `/hi`, computer and phone, blocking. Each must show its own content, because an error page in Hindi has no English word. The demo half stays unchanged; each stage takes its pages out.
- **`playwright.real.config.ts` blocks** (job `e2e-real`, two runners with their own build). `demo-flows` is one file per later stage.
- **What the crawl found is fixed on main ahead of this branch** (a7c532abd, e9391f978): the texts of the booking form on a workshop's page and three maps that spoke English on `/hi`.
- **The guard over text groups checks each `<ClientMessages>` on its own**, as the real build renders the page. Pooled per page, the demo's list had covered for the real one.
- **Left of stage 2: moving the live code out of `src/demo`.** It touches the checkout files and can shift the JS of pages with 1.5 KB of room, so it is a release of its own, before stage 3.

## 2026-12-24 – Printed QR codes: one colour, square corners, small logo (lead, after research; founder picks the designs)

The founder asked for "cooler and better" QR designs. A first set of 15 used deep-orange centres in the corner squares, leaf-shaped and round corner shapes, and a logo plate of 9 x 9 modules. A research run on what makes codes fail (GS1 and ISO notes, vendor tests, decoder behaviour; `docs/design/brand-kit-2026-12-24/source/qr-brief.json`) overruled it before he picked. Rules for every MechDost QR code from now on:

- **One flat navy `#092349` on white for every part of the code.** Orange on white is 2.8:1 (logo orange) to 5.1:1 (the posters' deep orange); the aim for poor light is 7:1, and under red or yellow light orange reads as white. Orange lives round the code and in the logo. Never light on dark, never a gradient, never a picture behind the modules.
- **The three corner squares stay squares** in the 1:1:3:1:1 rhythm, corners rounded by 1.5 modules at most. No round, leaf, dotted or shaped ones: a scanner finds the code through them and nothing can repair them.
- **A logo only at the strongest error level (H), on a white plate of one fifth of the width at most** (7 x 7 modules on the 41 grid). Without a logo level Q, so the squares are bigger: that is the choice for small prints.
- **White edge 5 modules** (the standard asks for 4). Nothing else inside the white panel.
- **Smallest printed square 0.7 mm**: no-logo looks 3.5 cm wide with the edge, with the logo 4 cm, dots and bars 4.5 cm. Matt, no gloss over the code.
- **Words:** Hindi first, one line that says what scanning gives, the address `mechdost.com` once. Nothing that looks like a payment code; counter pieces say "यह पेमेंट QR नहीं है".
- **A computer read is not the test.** Both rounds passed four readers under rough handling. One printed sample, scanned with four phones (two cheap Androids, and the scanners in PhonePe, Google Pay and Paytm) where it will hang, comes before any print run.
- **Never an outside QR service with "dynamic" codes** (they stop working when a trial or plan ends). The code holds our own link; if short links are built (Q-LINKS-1), they are on our own domain.

One look with orange centres is kept for phone screens only and is marked so. Rejected: reusing round 1 unchanged; AI-painted codes; codes shaped like a wheel (a square code inside a round badge gives the look safely).

## 2026-12-24 – Links report in the admin, and two leaks in what it counts closed (founder)

Founder: "also btw in the admin we need a section for tracking the utm links too". Three sizes were worked out: A a report, B also a list where staff make links, C also short links with a scan count. Founder has not chosen; A is part of all three and is built. Spec 12 "Links report", spec 08 "Analytics → Links".

- **Nothing before the answer.** The link a visitor came through waits in memory for the privacy choice: Allow sends the page on screen once with it, Essential only drops it, and the site they came from with it. Somebody who refused on an earlier visit is not remembered at all: "no answer yet" and "answered no" are two different things (review, same day). A later Allow counts from the address then on screen. A reload before the answer keeps the link only while the address still shows it; storing it to survive that would break the consent rule, so it does not (B).
- **The event log on the device is gone from the real site.** Since the demo days every visitor's browser kept the last 500 events in local storage, before any answer and after a refusal. Only the demo build writes it now; the real site removes the old one. A second one: the scroll position of a product list was kept under the full address, with the tags and any ad click id in it; the key now holds only the list's own filters and page (B, found by a browser test that lists everything a visit leaves on the device, and by the review).
- **Online orders send the order event** the moment the API says paid. Only cash orders did, so no report could say which link brought an online order.
- **A link is its four tags together,** an empty one included. Names stand in one list in code, no table.
- **Orders, value and the other goals are our own rows.** The browser's event only points at them; anybody can send one (B). Orders from an accepted bulk price request belong to the link of the request, because that is what those posters ask for (B).
- **The three-visitor floor stays for tags we do not know** and does not hold for our own list: a poster with one visit is shown. The floor protects people behind rare values; our own names point at nobody. **It does not stop somebody who invents tags on purpose:** three made-up devices per tag pass it, and forty such tags fill all unknown rows and push a real unlisted link into "Other tags". A tag with a phone number in it is refused by the API and never shown. So every link we hand out gets a name in the list (B). _Corrected 2026-12-25 (review): this said that nobody can touch our named links. Visits, visitors and sign-ups are counted from browser events, so somebody who posts events with a poster's tags can raise them. Orders, value and goals are checked against real rows and cannot be made up._
- **`admin_audience_view` is recorded only where the visitors box is on screen** (a date preset on Overview, and the strip on the admin Home). Before, a preset pressed on Workshops counted as a look at it too. The Links tab does not load the Overview report either (B).
- **Same access as Growth.** Founder-visible effect elsewhere: from the release day more visitors, sessions and page views are counted, fewer of them "direct", and more orders in the funnel; sign-up conversion falls and the bounce rate probably rises (spec 12 "Links report", corrected 2026-12-25).
- **Not chosen:** last link instead of first (Q-LINKS-4), counting people who refused analytics (Q-LINKS-2), storing the link on the account or the order (a new use of personal data).

## 2026-12-24 – A sign-in never fails because the browser could not save it (founder: "it keeps coming … costs me to lose a customer")

A new customer could not finish signing up (spec 01 "The end of sign-up is never a dead end").

- **Cause.** Reproduced in Chromium and on the iPhone engine with the real SDK while another tab holds the database; that this is what happened on his phone is concluded from the timings and codes of the server and event logs, because Google's code was not kept. Firebase's SDK saves the sign-in in IndexedDB, stops waiting after 2.5 s and reports that as `auth/internal-error`. We called that code "transient" and tried once more: twice 2.5 s plus Google's answers is the 6.5 to 7 s of the incident. The same held for the new SMS code: Google had accepted it, so the next try said "expired". Same report upstream: firebase-js-sdk #10826.
- **Not proven:** what held the database on that phone. A second tab frozen by the browser did not do it in 120 tries. The limit came with 1.13.10 (ours since 2026-11-30); 1.13.13 (Dependabot batch, live since 2026-12-22 evening) is stricter: it waits until the save is on the disk and signs nobody in before that. Both versions fail in the lab when the database is held.
- **Chosen: the SDK's store with a way out.** What the database does not take is kept in `localStorage`, for that browser only (`steady-store.ts`).
- **Another tab goes first (security reviews, same day).** Another tab may sign out or in while one waits for the database, or while the phone has put it to sleep. Only a person's own sign-in makes a copy, and only their own sign-in or sign-out replaces what is saved. A refreshed token may update a copy of the same person, nothing more: a woken tab once put a signed-out account back for every tab (reproduced with the real SDK). A late save and a late clean-up look again inside the database's transaction. No Web Locks: they do not order what tabs see in `localStorage`.
- **Rejected: change the store after the error** (`setPersistence`). It first empties the held database and fails the same way.
- **Rejected: `localStorage` first for everybody** (the workaround in the upstream report). In the lab the first page of the new build signed out every tab still open on the old one; such a tab cannot resume (a resume needs a password change), so it would have ended the site's session in all tabs on the release day.
- **Rejected: end the phone session before the exchange, or only retry longer.** Both write to the same database and failed the same way.
- **Rejected: go back to an older SDK.** Before 1.13.10 a held database made the page wait without end.
- **Name, language and offers are saved before the password is linked**, and the API stores the email with the first right password. Side effect: the welcome message is queued a moment earlier, also when the email then turns out to be taken.
- **Why a step failed is always recorded**, and reported to us (Sentry) for every visitor: stage and code only. Chosen over an endpoint of our own: errors already go there without consent, scrubbed, and it can alert.
- **"At most two a week." is gone from the sign-up box** (founder). The limit stays; the opt-in card on orders and the Alerts page still say it.
- **A sign-up did work on the live build that day** (18:53, a phone, from the QR code), like everyone's whose browser saves in time. So the change is kept narrow: nothing differs in such a browser, and no other fix stood the test with a held database (see "Rejected").
- **The bot check is never silent** (founder, same evening, 44.6 s). Five seconds after the press a visible check stands beside the silent one and the first answer counts. Rejected: a shorter limit alone (cuts off slow but working checks, report of 2026-11-25) and always showing the box (one more thing to look at for everybody).
- **A refused SMS keeps its code.** Google's `auth/error-code:-39` has a colon, our filter did not take it, and "unknown" was stored. Whether that was the founder's error at 19:41 cannot be told any more.

## 2026-12-24 – Lighter sign-up, and we know who asked for a code (founder)

Three founder answers of the evening after a customer was lost at sign-up:

1. "by complex in sign up I meant we might have too many checks bro" and "Yeah if check 4 is worth removing then we can": no Cloudflare check at the end of sign-up.
2. "Yeah we can ask the password once with the show password eye". Name and email stay required: "no we need to ask for the email thats fine".
3. "if a number requested for a code we should be aware of it right??": who asked for a code is kept, with the number, for 30 days.

- **The SMS code is the proof** (spec 01). The API takes the token of the session the code made instead of a Cloudflare token: that account and that number only, ten minutes, five times, never staff. The waits, the password check and the device list are unchanged.
- **Without asking Firebase about revocation, on purpose.** Setting the password revokes the code's own session, so the answer would be "revoked" for every new customer. Rejected: a signed proof of our own, fetched before the password is set. It also works on the Auth Emulator, where the Admin SDK checks revocation on every verify, and would be checked for revocation once; it costs one more endpoint and one more request at the step that must not fail. If the skipped check is ever unwanted, that is the way.
- **A reset by phone ends the same way:** the same call after the same code, and whoever holds the code has just set the password. Staff who reset still pass Cloudflare.
- **"Customer account" means "not staff".** Shop and workshop owners sign up through the same form, and an approved applicant already holds the shop role when the sign-up ends.
- **The password is typed once** at sign-up and in both resets. Change password in Account keeps two fields: nobody asked, and a slip there locks out somebody who is signed in.
- **A code attempt is one row per number and kind**, 30 minutes from step to step. The browser's reports are claims; "confirmed" needs the code's own token, "finished" is written by the sign-in.
- **Everything is deleted after 30 days, finished or not**, and a finished attempt loses its number at once: one rule, and the privacy line is true for everybody. The days are fixed in the code, not an admin setting, because the privacy text names them.
- **Full numbers, against the masking rule of spec 13, for people without a finished account only** (security review of the branch, same day): support and operations are to call them. Numbers of customers, partners and staff, and of every reset and staff code, stay masked without `customers:read_pii`.
- **A new permission, `signups:follow_up`**, instead of `tickets:reply`: the admin can give or take it on its own.
- **No Cloudflare check on the reports.** They open nothing; limits per address, number and for everyone bound them. Known and accepted: a stranger's number can be put on the list.
- **After the independent review (same night, `fix/code-attempts-followups`).** (a) Only failure codes on our own list are kept, the rest is `auth/other`, and staff read our sentences, never a code: the reviewer had put `auth/call-…-for-your-refund` beside a number. (b) An account counts as finished as soon as anything says its owner was ever signed in (a session, an attempt whose number was cleared), not only when the email is there; an account too old for the 30-day rows to tell is masked. (c) 200 reports an hour for everybody instead of 2,000, 15 for one address or IPv6 line instead of 60, a proven number counted in neither the limit for everybody nor the one per number, and an ops alert every six hours while they are used up. Rejected: a monitor on System health, because its codes stand in database CHECKs and need a migration. (d) Limit keys of a number, and of the address in the reset email, are made with the keyring.
- **Not built:** a WhatsApp message to staff when a sign-up fails. Follow-up.

## 2026-12-24 – Firebase SMS toll-fraud threshold: raised, then rolled back the same evening (lead)

Net change: none. The exact settings are not written here: this repository is public.

- **Why it was touched:** a customer did not get a code. With the founder's yes to "switch off SMS toll fraud protection", the lead tried to switch it off on 2026-12-24 at about 19:05 IST.
- **Google refused to switch it off** beside the settings around it, so the block threshold was raised instead.
- **Put back to its earlier value at 19:50.** At 19:41 the founder's own first SMS send failed and "Send again" worked. The version live then did not record the failure code, so the cause is not proven.
- **Rule:** this setting is not changed again without a tested plan: a second number to try with, the exact rollback command at hand, and the failure codes of `auth_code_failed` watched. Never during a sign-in incident.
- **Found later (2026-12-25):** Google's "Error code: 39" on a send means too many attempts on one number, or trouble at the carrier. The site does not repeat such a send (entry "A failed SMS send is tried once more by the site itself").

## 2026-12-25 – Links section: the report ships, the list of links comes later, own short links most probably never (founder)

Founder, about 02:30 IST: "u can ship A" and "we can do B later and C most probably we wont do". This answers Q-LINKS-1. The sizes: A = the report (Admin → Analytics → Links), B = staff create named links in the admin and download the QR, C = own short links `mechdost.com/go/<code>`.

- **A ships as built** on `feat/links-report` (decision 2026-12-24 "Links report in the admin"). Online orders and the other goals count per link from 26 December 2026, the day after the release (`LINKS_COUNTED_FROM`).
- **B later.** Until then a new link is one line in `KNOWN_LINKS` (`packages/shared/src/tracked-links.ts`); each place gets its own campaign name when B exists.
- **C most probably not.** QR codes therefore keep their plain tagged links. The page behind a printed code cannot be changed later, so an address on a printed code has to keep working.
- **The count of every scan falls away with C** (Q-LINKS-2): only visits of people who allowed analytics are counted, and the privacy text needs no new line for it.
- **Printing no longer waits for this question.** It still waits for the choice of the designs (Q-QR-1) and the phone test (Q-QR-4).
- Open: Q-LINKS-3 (poster 4's campaign name, before it is printed), Q-LINKS-4 (first or last link), Q-LINKS-5 (tags on two WhatsApp messages).

## 2026-12-25 – Push stops with the sign-in, however it ends

The founder got a staff notice in a browser where they were signed out. Only the sign-out button forgot the push device; a session that ended elsewhere left the browser subscribed (spec 10 "Push stops with the sign-in").

- **Every end of a sign-in stops push in that browser** (review, same day): the sign-out button, a sign-in the server refused, a saved sign-in that is gone, another person signing in over it, a password reset. A note in the browser's storage makes sure the stop is finished by the next page if this one closes first.
- **Only one case is left open, with a note whose push it is:** the saved sign-in could not be read, because another tab holds the browser's database. The next sign-in settles it, or the end of that Firebase session (a page load alone does not, while Firebase still holds a valid user). Rejected: stopping push there too (a shop would get no order notices until somebody turns them on again), and taking a refused device key as proof (the server refuses the key of every ordinary sign-in).
- **The browser stops push itself, without asking the API.** Its token is refused by then. The row in our database is revoked when Firebase reports the token gone at the next send.
- **Browsers already in that state are healed when a page loads.** Signed out means what the site shows (its own saved session), and Firebase is asked as well, after it has restored its session. In doubt push stays on; a saved sign-in that cannot be read, because another tab holds the browser's database, is such a doubt (review, same day: a shop would otherwise lose its order notices until somebody turns push on again). Rejected: asking Firebase through `currentIdToken`; without a user it ends the site session, and another tab may just have signed somebody in (a test found this).
- **The server ends all push devices of a person only where no browser stays signed in:** sign out of all devices, a removed staff role, a password reset. Rejected for one or all other devices and for a password changed inside the account: the rows are not linked to a sign-in, so the browser in the person's hand would lose push while its card says "on".
- **Rejected for a full customer block:** it ends no sign-in, emails still go out, and a block with an end date runs out by itself, with nothing to turn push on again.
- **Rejected: end all rows and let the browsers that stay signed in turn push on again at their next visit** (security review, same night). Signing out an old laptop would silence a shop's second phone, and new orders with it, until somebody opens the site there.
- **Turning push on asks for a live sign-in** (same review). The API remembers a sign-in for a minute, so a browser that was just ended could register again and be spared. Now Firebase is asked, and the sign-in's row is read under a lock with the write.
- **Left open, needs a migration:** `push_devices.session_id`, so that ending one sign-in ends its own push row. Without it "Sign out of all other devices" does not stop push on a lost phone until the site is opened there; "Sign out of all devices" does.

## 2026-12-25 – A failed SMS send is tried once more by the site itself

Founder: "one attempt of mine that failed also showed me that sign in isnt working right now but when i pressed resend then it worked". The site now makes that second try itself, silently, and shows an error only when it fails too (spec 01 "One silent second try").

- **Only failures that may pass**, from a closed list with a reason for each: the table in spec 01 "One silent second try", which a test holds equal to the code. Any other code is not tried again. After the review the same day `auth/invalid-app-credential` left the list (it may be Google's verdict on the visitor, which a new token does not change), and of Google's nameless texts only its two general ones for a fault stayed: a text such as "Try again later." is a limit.
- **A send belongs to the step it was asked on.** Whoever goes back or changes the number gives it up at once; a new send to the same number still waits for the old one, because Firebase's SDK cannot be stopped and two SMS could arrive in the wrong order (second review, same day). Both tries share one minute.
- **Not `auth/error-code:-39`**, which may be what the founder met (our filter dropped the code that day). The SDK has no such code; it is Google's text "Error code: 39". A Google employee: "if someone has attempted too many sign-ins using the same phone number", a limit per number that no quota page shows (firebase-talk, 25 Oct 2023). Google support ties it to carriers and regions with few delivered SMS, switched off for a time (firebase-talk, 20 June 2024). A second try would only add to the count. No code with a number in it is tried again, because nothing says what it means.
- **Two codes.** When the answer to the first try was lost, its SMS may still arrive, and only the second code fits. Chosen: the wrong-code message always says "Use the latest code sent to your phone"; that was needed after "Resend code" already. Rejected: a hint on the code step after a second try, which would worry everybody for a rare case.
- **The person asked once**, so our server counts one request, and a first failure that healed is no error report; `auth_code_retry` counts it for visitors who allow analytics. When both tries fail, the event and the error report name both codes; our server's row has room for one and keeps the last, which says what the number is up against now.

## 2026-12-25 – "At most two a week" is gone everywhere (founder: "Remove everywhere")

It left the sign-up box the day before; now also the WhatsApp offers card and Account → Alerts, in English and Hindi. The weekly cap itself stays (`notifications.promo_per_week`, default 2, admin setting): it is a rule we keep, no longer a promise. The notice versions stored with a consent (`MARKETING_NOTICE_VERSION`, `WHATSAPP_OFFERS_NOTICE_VERSION`) are now `2026-12-25`, because the words beside the switch changed. Nobody is asked again: a version is only recorded, never compared. Consents given in the sign-up box since the evening of 2026-12-24 still carry `2026-12-20`, although that line had already lost the sentence.

## 2026-12-25 – WhatsApp in Analytics: who got a message and who wrote, full numbers for owners only (founder)

Founder: "can u make a whatsapp analytics section too? which like tells me which all users the whatsapp sent a message to, and how many users communicated or texted it". Ruling the same night on who sees the phone numbers: owners (super_admin, he and his partner) see numbers in full and names; other staff who may open Analytics see totals, charts and masked numbers. Spec 08 "Analytics → WhatsApp", spec 12 "WhatsApp report", spec 13 "Who sees WhatsApp numbers". The points below marked B are the builder's.

- **"Sent" is what we started; the assistant's answers stand with what people wrote (B).** Everybody who writes gets an answer, so with the answers inside "sent" the question "whom did we message" would list everybody who wrote, and the filter "we sent, they wrote, both" would say nothing. Both numbers are on the screen.
- **Our own team is left out on both sides and shown in a line of its own (B).** In the last 30 days half of our messages were alerts to staff. Told apart by number, not by message type: an owner's own order confirmation is no customer reached either.
- **A message we held back on purpose is neither sent nor failed (B).**
- **Owners are recognised by `customers:read_pii` (B),** as on every other screen with contact details; no new permission and no migration. Rejected: asking for the role by name (one more rule beside the permissions), and a permission of its own (a second lock on the same numbers, which super_admin can open in Customers anyway).
- **The mask is the house mask, the last four digits (lead, after the review).** The first version showed two digits at each end; together with another screen that was six of ten digits.
- **Counts and people are two answers (B),** because the counts are kept for two minutes and shared between viewers.
- **City-limited staff do not see the tab (B),** like Growth, Audience and Links: most numbers that write have no account, so no city.
- **Incoming messages are read from the assistant's list and the support requests, not from the webhook log (B).** The log is complete, but it has no index on time and it holds the texts. Reactions and "START NOTIFICATIONS" are therefore not counted.
- **The list of people can be switched off** (`whatsapp.people_list`, on): the privacy page says nothing yet about staff seeing the number of somebody who writes to us (Q-WA-PRIVACY-1).
- **Short first (B):** six message types and ten people, the rest on a press. With every type open the tab was 22,000 px high on a phone, and the founder wants figures and charts, not tables.
- **Rupees are not shown (B):** Meta reports the price group and whether a message is billed, not the amount.

## 2026-12-25 – The launch offer: the first order offer gets a name, an end and a place on the home page (founder)

Founder: "we can also start the 100rs off on first order offer, we can brand it as launch offer, it will expire on 5 january and u need to advertise it on the home page too". Same day: the minimum stays ₹2,000; it is switched on together with the home block; the strip at the top of the pages may say it before. Spec 03 "The launch offer on the site".

- **It is on since 25 December 2026, 16:15 IST** (founder: "Just switch it on from the database or something urself mate"): the lead switched it on through the admin's own functions, with audit rows, as "Launch offer" / "लॉन्च ऑफ़र", ₹100 from ₹2,000, Raipur, until 5 January 2027, 23:59 IST. So the checkout gave the discount before the home block was released. The old form stored the end as 23:59:00; after this release one **Edit → Save** on the row gives it the last minute (`docs/runbooks/launch-offer.md`).
- **Still one coupon, no second place for its numbers.** Staff rename it and set its last day in Admin → Coupons; every page reads the row. Rejected: a banner with its own text, which can disagree with what the checkout does.
- **A real section of the home layout (`offer`)**, first below the hero, moved and hidden like the others.
- **Its look: the founder's pick for the WhatsApp picture, "I like the A and D".** The Ustaad with the price tag on his moustache (D), flat and thick, on navy: one inline drawing from the designers' sources (`components/home/ustaad-tag.tsx`), no request and no page script; the amount and the words on the tag are text from the coupon, in the page's language. **New colours, for this campaign only:** yellow `#ffc233`, its shade `#e09a10`, burnt orange `#b8390f`, as the tokens `--color-campaign*`, and the drawing's own skin tones. Design A (the number made of a tyre, a brake disc and an oil can) is not used here: it can only say 100, and the amount is staff's to change. Replaced the same day: my first version, an orange garage tag with a navy stub. Rejected: kibo-ui's `banner` (a client component with a close button, for a strip of text) and a picture file (weight above the fold).
- **5 January means the whole day (B).** An end typed as 11:59 pm was stored as 23:59:00, so every coupon stopped a minute early. It now counts to the end of that minute. An older row gets its last minute with the next Save; a shop-funded one keeps the instant the shop accepted, or an unchanged coupon would ask the shop again.
- **The end holds on every page (B):** the worker refreshes the website at that moment, and a copy made earlier checks the visitor's own clock before it draws the offer. Rejected: Next's own page expiry, which 16.4 gives a page only through the `use cache` switch that is on its way out; and a shorter page life, which costs reads all day for one minute.
- **An account that ordered before does not see it (B).** A mark in the browser, set by the order itself and by one question per tab to `GET /v1/me/first-order`, hides it before the page is drawn. Rejected: rendering the page per person (the home page is static for speed), and asking on every page view.
- **The cart says what is missing to the minimum (B)**, not for mechanics, whose prices at the checkout may be lower than the cart's.
- **No budget (founder's default kept):** the coupon has no total limit; the end date bounds it (Q-FIRST-4).

## 2026-12-25 – A link to our Instagram page, from the admin (founder)

Founder: "Also did u add the Instagram link on our website?". There was none. The address is a company detail in Admin → Settings, empty until staff fill it; then every page has the link in the footer beside WhatsApp and Call. No address stands in the code. Only a page on instagram.com is accepted, because the field becomes a link on every page. The icon is drawn in the style of our set: Lucide has had no brand marks since its version 1.

## 2026-12-25 – `launch_offer` and `launch_offer_parts`, the first WhatsApp templates that are a campaign (founder)

Founder: "make a nice lil template on WhatsApp, which is really eye catchy ... it's fine if it gets flagged as marketing". It is in the catalogue as MARKETING with a picture. The founder picked design D (the Ustaad with the tag) and the "warm" words the same day, then design A (the number made of parts) as well: "submit it with the first one, hindi only".

- **A campaign is no event (B):** it has no switch in Admin → Notifications, so nobody switches on something that no event sends.
- **The footer is "Reply STOP to stop offers"** (founder's ruling, passed on by the lead). "STOP NOTIFICATIONS" ends all WhatsApp updates (2026-12-16); a bare STOP only ends sales talk today, so the footer becomes true with `feat/wa-outreach`, which makes it switch marketing off for that number. The template is not sent before that branch is live.
- **A template may exist in one language (B):** `languages: ['hi']` on `offer.launch_parts`; without that field it is English and Hindi. The send gate refuses a language it does not have. The second picture repeats the words, the link and the last day of the first (`switchedBy: 'offer.launch'`), so nothing has to be kept equal by hand.
- **The words hold numbers (B)**, because Meta approves a fixed text: whoever sends it compares them with the coupon first, and the sender refuses it from 6 January 2027 on (`lastDay`).

## 2026-12-25 – Admin: names, search, Home (founder; stage 1 of the usability work)

Founder, on a laptop: "current one is ok but its not good, im still not able to easily access it, u need to increase its visualization and accessibility ... each and every section and data its just not so usable man". Asked what is hard, he picked: finding things, reading the numbers (charts and big figures), too many clicks for daily jobs. He approved all three names. Built on `feat/admin-usability-1`; details in spec 08 "Admin usability, stage 1".

- **Names:** "Community and settings" is **Mechanic Network**, the admin's "My Vehicles" is **Customers' vehicles**, **Refunds** moves to Operate after Support. Addresses and permission codes stay (links in notices, WhatsApp messages and bookmarks keep working). (Founder)
- **One index for both searches.** The rich index built on 2026-12-06 fed only the shop header's search, which the admin hides. Ctrl+K now reads the same answer. Rejected: a second, own list for the admin (two lists drift apart, which is how "whatsapp" and "payout" came to find nothing). B
- **A tab keeps its own row on the page and gets an address.** Rejected: turning the tab rows of Delivery, Quotes, Reviews, Customers' vehicles, Notifications, Chatbot and Analytics into shell parts: on a laptop they would leave the page for the side tree, a change of seven screens nobody asked for. B
- **Tab rules live in the shared access table**, so the search offers no tab the API would refuse. Staff of one city are not offered numbers of every city. B
- **"Payout" finds the shops' payouts first**, then the delivery agents'; "mechanic" finds the Mechanic Network. "WhatsApp" finds the new tab of Analytics first and the texts under Notifications second: the numbers and the people are what he asked for that night. B
- **New accounts per day come from the visitors report, not from the overview:** the overview is asked every minute by every open admin page, the report is kept two minutes and read once per visit. B
- **Today is compared with the whole of yesterday, and says so** ("3 fewer so far than yesterday"). A plain "down" would be wrong every morning; behind is grey, not red, for the same reason. B
- **Unfinished sign-ups are a number under "In progress", not "Needs attention":** the list also keeps people already called, so Home would never be clear. B
- **Mechanics to verify counts requests in review**, the list the console opens with. A request that still waits for the member's proofs is not our work yet; staff get a notice about it all the same. B
- **The switch travels in the staff-only overview answer**, not in `GET /v1/me`: customers load that one on every page, and with the counts the badges and Home change together. Off brings the Home of 2026-12-13 back. B
- **Order by urgency, not by size** (independent review): ninety reviews may not push one report with a due time down. B
- **A count under "Needs attention" needs the permission to act,** not only to read (quotes, workshops' changes). The older counts keep their rule: support still sees orders to route, because a customer asks about them. B
- **A record is asked for by itself when the list does not have it.** Rejected: asking for everybody's list while a panel is open (the list under the panel would load twice and still end after fifty). B
- **The panel is bound to one record by its own id** (second review): approving one refund brought the next one of the same checkout under the same button. Rejected: a confirm step before every approval, one press more for each of them. B
- **"gstin" means our own company first,** a workshop's second. "support number" and "phone number" lead to Settings, Store and company, where the number is typed, and not to the support settings, which hold the hours. "commission", "referral" and "maintenance" find nothing: the admin has none of them. B
- **Kept from the two rejected rounds of November:** nothing invented, no copied look, existing tokens only.
- **Left for later stages:** records in the search; codes in the notice "new application"; the remaining screens that still use the interim filter bar.

## 2026-12-25 – Admin: the founder's window (founder; stage 2 of the usability work)

Founder, after stage 1 was designed: "check each and everything in the admin section", "each and every filter and stuff", "its just bad bad". The lead then went through 33 screens of the live admin in his own browser. **The finding: his window is
about 1280 x 575 px** (a 1366 x 768 laptop), while the admin was designed and tested at 1366 x 768 and up with full test data; and almost every list is empty, because the business is young. Built on `feat/admin-usability-2`; details in spec 08
"Admin usability, stage 2".

- **Measure: at 1280 x 575 the content of every screen starts at 200 px or higher.** Meant is its box (the first card, table, figure or line one sees), not the first words inside a card's padding; the test asks for 184, also with wider letters (code review, same day). The size is now a height of the UI audit for every admin row at 1280 px. B
- **"Compact" and "Details" move into the header's one "…" menu,** as sentences, kept per person. Rejected: My account (nobody would know that a text is folded on the screen in front of them) and deleting them (calm mode is the founder's wish of 2026-12-10). B
- **The interim filter row needs more than eight rows,** and its bare number goes. On a laptop it stands in the row of the tabs. B
- **A tab somebody presses is a step for Back** (parts and tabs); what the page changes by itself is not. Rejected: keeping `replace`, where Back left the screen. B
- **One tab row for every screen's own tabs, on the page, under the title.** The side tree keeps the parts it had (2026-12-13). B
- **Analytics starts with four figures, their change and one chart; the order below comes from the data.** Without an order the visits lead. The dates stand in the title's row; Growth uses the same ones and loses "This month". The old page comes back with `ui.admin_analytics_glance`. B
- **"Visitors" means one thing on the page:** the visitors report's definition, without our own devices. The dashboard's funnel and visits followed another one. Rejected: showing both with a note. B
- **The change is never red.** Today is not over, and a young business swings by a handful of people. B
- **An empty queue says when the last one came in and offers one step.** The facts are a question of their own, asked only by an empty screen; the minute poll stays as light as it is (stage 1). B
- **Customers opens on the newest accounts, masked for everybody,** the same people the reports count. No migration: the index was there. B
- **Partner applications: "Waiting" is the screen, "Decided" a tab with rows.** The split is the API's, or a waiting one on page two would be missed. B
- **"Who can open the Mechanic Network" leaves Settings.** It came there with the network's first commit (2026-11-26), whose own comment said it would move; the network's settings have shown the same card first ever since. No ruling of the founder put it on top. B
- **Staff reading the admin have a budget of their own, 300 a minute** (spec 13 "Staff reading the admin"); fewer calls first. Writes, customers and public routes keep their limits, and the answers with whole personal data get a smaller one, 30 a minute together. B
- **Every page of the newest accounts leaves an audit row** (how many, never who). Rejected: smaller pages instead, because 25 rows is what a screen shows and the trace is what is missing. B
- **The side tree may scroll when a section lists its parts in it,** with the open entry in sight. Moving the parts to the page would change the tree the founder approved on 2026-12-13: his call, not part of this release. B

## 2026-12-25 – WhatsApp campaigns in batches; a bare STOP now ends offers and invites

Founder, about 1,711 mechanics of Raipur whose name and mobile number he has in a sheet: "We need to make a really nice, eye catchy message for these mechanics … so we can send it to those mechanics"; how to send it: "We can make it in batches every hour so we send like 100-200 every hour"; where the numbers come from: "They gave them to us"; "it's fine if it gets flagged as marketing"; "yes we can send Hindi to the whole list tho let me still ask me partner". The same machine sends the launch offer to customers. Spec 10 "WhatsApp campaigns", spec 08, 13, 14; runbook `whatsapp-campaigns.md`. Points marked B are the builder's.

- **This ends the ruling of 2026-11-29 for people who gave us their number.** Then: no marketing message to people who never applied, only email and links (`decisions/2026-11.md`, "Rider invite on WhatsApp only after an application"). For delivery riders it still holds. The basis is written on every campaign as a code and a sentence.
- **A bare STOP ends every marketing message to that number (B, needed for the first point).** On 2026-12-16 the founder ruled that a bare STOP stops nothing, because order updates must not go quiet by accident. They still do not: only offers and invites end, and the reply says so. People without an account have no switch on the site, so for them STOP is the only way out, and Meta lowers our rating when they press Block instead. Asked again on 2026-12-25 the founder assumed that it stops them. Rejected: saying so in the reply without enforcing it (the first version, found in a security review), and ending all messages.
- **One batch an hour for the number, not for each campaign (B).** The founder's 100 to 200 an hour is what the number carries. Two campaigns take turns.
- **A pilot of 50 comes first (B).** Meta holds back or drops the first messages of a new text when people dislike it, and 50 people tell enough.
- **It stops itself early (B):** more than 8 % failed in a batch, a Meta error about us, a falling rating, a restriction. Resume is always a person's press. When Meta pauses the message itself the campaign ends: another try with the same text would cost the number.
- **At most 70 % of Meta's daily limit (B),** order updates counted, because at the limit Meta refuses those too.
- **A message that may have arrived is never sent again (B),** also not by a later list, also not after the numbers were deleted. Rejected: the outbox's usual second try. An order update that is lost hurts; an invite that comes twice is reported.
- **Owners only (B),** by `customers:read_pii` and `notifications:manage`; no new permission. **Numbers are never shown (B):** counts only.
- **The list is imported on a computer from a CSV file (B).** Rejected: an upload in the admin (personal data would pass through the browser and the site), and reading Excel files directly (a new dependency for one sheet).
- **A number is left out as a landline only by an exact rule, and counted (B).** Chhattisgarh's area codes (771, 7752 …) begin many mobile numbers too, so the code alone says nothing. What decides is the digit behind it: 2 to 6 (or 71, 793, 795 to 797) is a landline, 0, 1, 8 or 9 a mobile (TRAI, 29 May 2020). `--keep-lookalikes` takes the first kind for a column somebody knows to hold only mobiles.
- **Numbers are deleted 30 days after the end (B);** a keyed code without the number is kept for a year. Q-CAMP-2.
- **Failures of a campaign are left out of the outage alert (B):** a list of old numbers would ring the founders' phones at night.
- **The invite: picture A, Hindi only, with the launch offer in it (founder, same day: "submit it with the first one, hindi only").** `outreach.mechanic_invite`, Meta name `mechanic_network_invite`, sent to Meta by the lead at about 17:30 IST. It exists in no other language (`WhatsAppTemplate.languages`); nobody made up an English text. Because it names the offer it is refused from 6 January 2027 on (`lastDay`), by the sender itself and by the campaign, which ends.
- **After the independent review the same evening (B):** (1) any fault on Meta's side counts as "maybe sent" and is never repeated; (2) many more ways of writing STOP count, and for whoever got a campaign message any short message that begins with a stop word; (3) one message per number holds for a GROUP of messages, so a new version of the invite does not go to the same people (founder, asked by the lead: "one invitation per number is fine"), and the database refuses the second one; (4) without Meta's rating and limit no batch starts; (5) a campaign pauses when more than 5 % of a batch say stop; (6) a customer who takes the yes back while the message waits does not get it; (7) customers' numbers are deleted like imported ones; (8) Pause and End never fail because a page is old; (9) Start needs a test that reached WhatsApp.
- **One mark for all campaigns (B, with the merge of the launch offer):** `campaign: { audiences, once, onlyBefore, image }`. The launch offer goes to customers who agreed to offers; its two pictures are one group, so nobody gets it twice; picture D goes out, the parts picture is the spare. **Who ordered before gets no first order offer** (lead): a property of the message (`onlyBefore`), decided by the checkout's own rule and not by a second one. The queue, the sweep and the sender agree on the language by one function.
- **After the second review (B):** shares are judged over the last hundred answers and never on fewer than 25, and a number that is not on WhatsApp is no failure; the page says how many people will not be reached in time; a complaint that begins like a stop is also answered; START OFFERS is the way back; the launch offer needs its coupon to run.
- **The founder's 100 to 200 an hour cannot happen yet.** Meta allows our number 250 new people a day (read by the lead, 2026-12-25). The day's allowance is spread over the hours: 50 first, then 20 an hour, about 150 in 24 hours; 1,711 people take eleven days, and the invite can be sent until 5 January. The page says that before Start. Rejected: sending the whole allowance in the first hour (nothing left for a second look at how people react), and using all 250 (Meta refuses order updates at the limit too).

## 2026-12-25 – Inviting people who gave us their number: the policy says so, once per person (founder)

Asked (Q-CAMP-1) because the terms say "Offers and promotions are sent only if you agreed to them", which people on a list have not done. Founder, about 17:30 IST: "add the line to the policy".

- **The line:** "We may also invite mechanics and workshops who shared their phone number with us to join MechDost. Such an invitation says how to stop further messages, and we stop at once when asked." In Hindi too. It stands beside that sentence in the terms ("Messages we send") and in the privacy notice under "Why we use it", in front of "Nothing else without asking you first", which it would otherwise contradict (B: the second place). Both pages say "Last updated: 25 December 2026". No version is compared anywhere, so nobody is asked again.
- **It is true only with the bare STOP of the same release,** so the two ship together.
- **The basis is the code `number_given_to_us`** on the campaign, with a sentence how the numbers were collected. **It covers an invitation to join, once per number and message, never repeated promotions.** The code keeps that: a message may go to an imported list only when its catalogue entry says so, such an entry may not also go to customers, and the same message never reaches a number twice, for a year, also after the list was deleted.
- **Left as it is:** the approved invite also names the ₹100 launch offer. That is one line inside an invitation, seen and approved by the founder; a message that only sells still needs the person's yes.

## 2026-12-25 – The strip at the top shows the published texts, at one height (founder's rule "make them work"; the layout is ours)

The founder wanted the launch offer in the strip; it was published and the site went on saying "Product orders by confirmation". Admin → Site content → Announcement was a dead setting on the real site.

- **The text comes from the server** with every page (`GET /v1/content`, 60 s, tag `content`), as plain text: no script for it. The demo keeps its browser-stored texts.
- **One height (B):** two lines on phones, one from 760 px, for any text of up to 80 letters. Rejected: a line that scrolls by itself (motion nobody asked for, and half of an offer at any moment) and a cut after one line on phones (it cuts the date off).
- **Long texts are sentences (B):** over 36 letters no small capitals. Our name leaves the strip on phones, where the logo is right under it: with it, the English default took three lines at 320 px.

## 2026-12-25 – The launch offer on the shop pages and in the cart (founder)

Founder: "Can u make the offer properly branded on the shop or the cart page too, u can research on how popular and successful ecommerce websites do it". Research `docs/research/offer-merchandising.md`, spec 03 "The launch offer on the shop and in the cart".

- **The band stands with the page's title, not above the products (B):** a graphic right above a list is read as its heading or as a filter (Baymard, 43 % of large shops do it wrong). Beside the title it costs no height on a computer.
- **The offer is named again near the price (B):** 27 % missed an offer that stood in a banner only. One line of text; no badge on the product cards, where "₹100 off" would be untrue for a cheap product.
- **Whose total has the offer taken off (founder, 2026-12-26):** "the cart shows the full total with ₹100 off at checkout for people who aren't signed in". So: signed in and known to have no order yet = the line "Launch offer −₹100" and the lower total; not signed in, still loading or no answer = the full total and "₹100 off at checkout", in the card and in the summary alike; ordered before = nothing. Before his answer the build showed everybody the lower total.
- **The look is approved** (founder, 2026-12-26, on the pictures: "the shop and cart pictures look good u can ship that").
- **Rejected:** a countdown, a sticky bar, a pop-up, a bar that starts part full, "₹100 off" on every card.
- **Two switches, in Settings and not in Home layout (B):** Home layout orders the sections of the home page; these are other pages.

## 2026-12-25 – Workshops page: the form is a pop-up and is offered once; one service picker (founder)

Founder, with screenshots of /workshops: "cant we like make it a pop up or something instead of opening a new form below, that looks bland and doesnt give off a good impression"; "and also why is this there twice"; and about the six tiles above "All services": "see again, these two are repetitive and right next to each other". Details: spec 06 "Let MechDost choose is a pop-up" and "One service picker".

- **One offer per state.** With nothing found, only the empty state offers "Let MechDost choose"; otherwise the card does, where the ruling of 2026-12-20 put it. Its button opens the pop-up.
- **The address is the state (B):** Back closes it, a link opens it. Rejected: a pop-up kept in the page's memory; Back would then leave the page.
- **The half-filled form belongs to one person (B, after a security review the same day):** the checkout draft's rules and code. Rejected: keeping it only while the page is open; the sign-in in the middle would lose everything.
- **"Popular" is the first chip, not "All" (B):** 11 or 13 tiles would be the long page again, and each service is behind exactly one group chip.
- **Each service is in the page once (B);** a chip hides the others. That changes the layout of option E (2026-12-20), not what he chose in it: the big tiles, the vehicle switch and the navy bar stay.
- **"Describe the problem" stays where the visitor is (B)** and no longer narrows the finder to "Inspection and diagnosis".

## 2026-12-25 – Workshops give their place, and are told when customers cannot see them (founder)

Founder: "is their real location not there?"; "we need to somehow notify those workshop owners on whatsapp or email or also on the website to like add their real location"; "no it will go from the mechdost whatsapp itself"; "we can take their location from whatsapp or on our website too , make that option aswell and give them that link in the message too". He approved the text of `workshop_add_location` and its submission the same day. Specs 07, 10 and 18; steps for staff in `runbooks/workshop-listing.md`.

- **The application asks for the address and the place on the map,** and the approval uses them. Older applications keep the placeholder. Publishing and checking stay with staff.
- **Look, checked, shown are three presses (lead).** Approving a pin no longer marks the location as checked; before, one press did both. A checked workshop that moves its pin stays checked and live.
- **Nothing goes out by a deploy (standing rule; review 2026-12-25).** The switch for bell and email starts off. It is switched on together with the WhatsApp event, after the founder approved the texts (Q-WSLIST-1) and Meta the template.
- **Three notices at most on each channel: at once, after 3 days, after 10 days (lead).** The steps stand in the audit log instead of a new table (B): it is never changed, it is indexed by workshop, and this needs no migration.
- **"You will hear from us" is kept (B):** the owner is told when a place was turned down, with the reason, and when customers can see the workshop.
- **Whose workshop a location in the chat belongs to comes only from the sender's own confirmed number,** and only when they own exactly one workshop that is not checked. In every other case nothing is written: a location for somebody whom staff are helping goes to their ticket as before, everybody else gets a plain answer.
- **Approved, then forgotten, must not happen again (review 2026-12-25):** Home counts workshops that wait to be checked or shown, and every approval on the way says what is still to do.
- **The API takes an application without a place (B; review 2026-12-25),** because it is deployed before the website; the form asks for it.
- **An address sent as chat text is not taken (B):** it would have to be guessed from ordinary text and could end up on a public page. The answer sends the link.
- **Opening hours are not in the application (B):** there is no column for them. The owner confirms them in the portal; they never hold a workshop back.
- **Follow-ups with the next migration:** a CHECK that a new garage application has an address and a place, as `not valid` or from a date on, because older rows have none; a column for the hours if the application should ask for them. The Garage Malik fast track asks for neither yet.

## 2026-12-26 – Admin: records in the search, a price in two steps (lead's task; stage 3 of the usability work)

Built on `feat/admin-usability-3`; spec 08 "Admin usability, stage 3".

- **The Ctrl+K search finds records,** under the screens, each kind under its own screen's permission. What is typed is now sent to the server
  (before: kept and sent nowhere); it is still in no log, event or audit row. B
- **The end of a code means its whole last six characters.** Rejected: any shorter ending, which would read whole tables without a new index. B
- **Shops and workshops are searched by name over the city index,** the name filtered: they are small tables. A name index waits until they grow. B
- **A price is changed from the products list in two steps,** through the same component and write as the editor. B

## 2026-12-26 – Admin: the menu folds, one thing at a time (founder)

Founder, looking at Settings at 1280 x 575: "Ok the admin looks better but could still be improved and the sidebar could be like toggleable so we can get more space"
and "And this page has too much in one man". Spec 08 "Admin usability, stage 2: the menu folds, Settings shows one thing at a time".

- **One button folds the side menu to a rail of icons** (from 1024 px), kept per person, Ctrl+B. B: the parts of a section are named in its header while folded.
- **Settings without a category is only the list of categories;** one category shows its rows with one sentence each, and the facts behind "More". A default is not
  announced; a changed value is, in one line. B: "Advanced" groups stay folded; reset exists only for a city's own value, as before.

## 2026-12-26 – The hero texts and the map's first view reach the real site (founder's rule "make them work")

- **From the server, no new client code (B):** the hero is the largest paint. The four texts are plain HTML; the map view is an attribute the server page writes, so no prop passes through the client components.
- **The two numbers inside public texts travel with the home page's public count (B):** `GET /v1/site/social-proof` already is what that page asks for in the city; `acceptMinutes` and `bulkMinUnits` are optional fields of it, so either side may be older. No other setting is in the answer.

## 2026-12-26 – The strip at the top is the running offer; one of several is a dropdown (founder)

- **Strip:** "This top strip can definitely improve", then "I like the A" (three drawings). It is built from the first order coupon, not from a published text (spec 03). The published texts stay for the time without an offer.
- **Cart:** Remove is a red bin icon at the top right of the line ("make it in red").

## 2026-12-26 - Mechanic invites name the network (founder)

- "are u even telling the mechanics about the mechanic network in the message?" The first invite names it only in the part of the text WhatsApp cuts off, the short one "ask" not at all.
- Of four designs he picked the fourth: "This one seems to be the best one", "Most clearly telling about it". New template `mechanic_invite_inside`; its picture also replaces the picture of the first invite. Rule from now on: every mechanic invite names Ustaad Adda as the mechanics' own network in its picture and its first line.
- Later the same evening: "one banner u can maybe make from the mechanic network like how it looks", headline "pick 2". The first invite now carries `outreach/mechanic-network` (a voice question, a photo, a verified Ustaad's answer, marked as an example, no invented counts); `mechanic_invite_inside` keeps its own picture.

## 2026-12-26 - WhatsApp voice notes are heard and answered (founder)

Founder: "Ok so we can use sarvam ai to read the voice notes and reply based on the transcription". Spec 18 "Voice notes on WhatsApp".

- A voice note is transcribed by Sarvam AI (already named in the privacy notice for voice to text) and answered like a typed message. **Off until switched on** (`whatsapp.ai_voice`); caps 20 notes per number and 60 minutes for the site a day.
- No migration: the job is kind `media` with Meta's media id, as `cannot_open` is (B).
- The reply quotes what was heard, so a wrong hearing is visible (B).
- A ticket made from a voice note holds the words (B: staff would otherwise read only `[audio]`).
- The privacy notice now covers voice notes sent to us on WhatsApp.

## 2026-12-26 - The assistant knows what we last sent, and writes the answers to it (founder)

Founder: "Yes fix that, the assistant should have proper context", then on fixed reply texts: "they don't have to be hard coded man". Spec 18 "What we last sent".

- The last template sent in 72 hours goes to the model as data. Replies to our mechanic invite are written by the model; code owns the join link, the facts and offer it may state, the checks on what it wrote, and fixed fallback words.
- Automatic greetings from shops after a campaign are not answered (B: two bots must not answer each other).
- A "no" is not an opt-out; STOP stays the only one (B, unchanged).
- No migration: a skipped greeting uses the existing outcome `media_throttled`.

## 2026-12-26 - Invited mechanics: apply, then be in (founder; feat/mechanic-form-push; no migration)

Founder: push invited mechanics to apply ("First we can mainly get them to apply as a mechanic"), and an approved mechanic should reach the network without a second form.

- Approval creates the membership when the application carried the profile consent (spec 23 § 4a-quater). Replaces "no fast track" (2026-12-06 text of § 4a).
- An approved non-member may read the network (§ 4a-quinquies). The founder agreed the same evening ("Yeah seems okay") to say so on the privacy page; the switch `ustaad.general.visitor_read` goes on once that text is live. The people who see the network are still mechanics only, so the consent notice keeps its version.
- Website pop-up and one WhatsApp reminder for invited mechanics without an application (§ 4a-sexies, spec 10). The reminder is switched off until an admin turns it on.
- Consent records the join's notice version; the consent text of the form is new (key `apply.mechProfileConsent`).

## 2026-12-26 - An application starts with "Create account", not with "Sign in"

- **Seen live:** two mechanics who came from our invite had no account, met the phone and password screen behind "Sign in to apply" and asked for a new password.
- **Now:** signed out, the mechanic, workshop and delivery agent forms offer **Create account and apply** first (`/login?mode=signup&next=…`, back to the form) and "Already have an account? Sign in" under it. "Forgot password" also has "New to MechDost? Create account", before any code is sent.
- **Same day, the offer's end on `/login`:** the script that hides the first order offer once it is over was refused by the sign-in page's script list, because its text held the end time. The time now stands on the tag (`data-end`), the text is fixed and on the list (`lib/offer-over.ts`, `lib/csp.ts`).

## 2026-12-27 - WhatsApp follow-ups inside the free 24 hours (founder; feat/wa-follow-ups; migration 0187)

"Send them follow ups within the 24 hours which is free", an hour or two late is fine, written by the model, link and button.
Built as spec 18 "Follow-ups": at most two, code decides whether and about what, the model writes only the words, off until
`whatsapp.follow_ups` is switched on. Builder's choices, open to the founder: the link's open is recorded only with analytics
consent (Q-FU-1); any mechanic application stops the part follow-up too (Q-FU-2); the privacy line is approved and on the page (Q-FU-3). Founder,
27 Dec: "U can turn the WhatsApp follow ups on" and "yes add that line to the privacy page": switched on after the release and a
test on his phone.
Migration 0187 must be applied before the code ships, switch on or off.
