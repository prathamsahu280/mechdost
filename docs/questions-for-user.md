# Questions & authorizations inbox

What waits on the founder: a decision, an input (keys, accounts) or an authorization. Work goes on meanwhile with the default that each entry names. When the founder says **"I'm here"**, start with the ten below.

- **Answered questions** are in `docs/questions/answered-2026-11.md` and `docs/questions/answered-2026-12.md`, by the month of the answer.
- **A new question** goes at the very end of this file, under "Newest questions": `- **Q-… (default: what is in use).** The question.` No tables: the formatter pads every row to the widest one.
- **An answered question** moves to `docs/questions/answered-<year>-<month>.md` with its answer. A decision also gets its entry in `docs/decisions.md`.
- P0 blocks a feature soon, P1 is needed this phase, P2 and P3 come later. "asked" is the day the question first stood in this file.

## Ask these first

They block work, or touch money or the law.

1. **Q97** (money, tax): who issues the customer's GST invoice, the shop or MechDost. Q41, Q114 and Q174 wait for it.
2. **Q210, Q-SKF-1, Q-MOTUL-1** (tax): the accountant confirms the HSN codes and GST rates in use.
3. **Q-U4** (legal): the name and address of the Grievance Officer. The law asks for it; the site says "To be announced".
4. **Q-UC1 to Q-UC7, Q-UF1** (legal): counsel's view on the Mechanic Network, and server logs kept for 180 days.
5. **Q122** (legal): what deleting an account erases. Until then confirmed requests wait and nothing is erased.
6. **Q77, Q110** (legal): the text of the seller agreement, and the words "100% genuine parts".
7. **Q-MOTUL-1, Q-SKF-2** (sales): the discount on Motul, and which vehicles VKWY 63000 fits. Both stay unsold until then.
8. **Q-LADDER-1, Q-COINS-1** (money): the percentage of the mechanic price, and the guard before orders earn Coins. Both are off.
9. **Q-RSA-MECH-1** (money): how a mechanic is paid for a roadside job.
10. **Q-DEMO-1** (work): may the made-up site go?

## Open questions, newest first

Questions from 2026-12-23 on stand at the end of this file.

### Test clean-up follow-ups (2026-12-22, builder `chore/test-cleanup`)

Asked 2026-12-22 · **open, partly answered**

Defaults used meanwhile, change any with a word:

1. **A DOM test library for the web unit tests** (jsdom + Testing Library, dev-only). Today web tests render with `react-dom/server` only, so click and keyboard wiring (11 files listed in `docs/qa/test-audit-2026-12-22.md` § 2) is still checked by reading source. Adding the library needs the dependency review in `docs/research/security-vulnerabilities.md` and a lockfile change (so CI runs everything). Default: not added.
2. **The 57 Playwright specs that no workflow runs**: run before each release (your answer, 2026-12-22). Needs a "release check" workflow or a documented local command; not built yet. Default: run by hand with `pnpm e2e` before a release.
3. **The three importer plan tests** that read `Desktop/autoparts` (amaron, exide, tatagreen; 9 skipped in CI) are untouched until you sign off the imports; then they can be deleted.

Answered so far: Item 2 is done: every browser spec runs before a release. decisions 2026-12-22 "Browser tests run before each release".

### Q-ENGAGE-1 (2026-12-21): cart reminders and alerts, what we assumed

Asked 2026-12-21 · **open, partly answered**

Built on branch `feat/cart-reminder-price-alerts` (spec 10 "Cart reminders and price / back-in-stock alerts"). Defaults used meanwhile, change any with a word:

1. **Email else WhatsApp** for the second cart step (never both); the WhatsApp step stays OFF until you approve a template (`cart_saved`, MARKETING, not submitted). Fine?
2. **Weekly budget 3** across cart, price and stock messages (admin setting). Was 2 in the research draft. Fine?
3. **Email unsubscribe** today is a link to Account → Alerts (sign-in needed). A signed one-click link that works without signing in is a small extra build. Want it before launch?
4. **WhatsApp alert templates** (`price_drop_alert`, `back_in_stock_alert`, UTILITY candidates) need submitting to Meta by hand; Meta may class them MARKETING. Submit now or wait?
5. **Cart prices** use the city of the newest saved address (else Raipur). Guests are not reminded (sign-in only, as decided).
6. **Cart reminders need the promotions agreement.** Your wording was "default on for bell/push/email"; the security review says a cart reminder is promotional, so it now goes only to people who agreed to promotions (marketing consent and the promotions switch; the sign-up box, the WhatsApp offers card and Account → Notifications set it). That means fewer people get it. Keep it (safe), or treat the cart reminder as a service message for signed-in customers (needs a legal read)?

Answered so far: Items 4 (templates submitted) and 6 (marketing consent) are answered. decisions 2026-12-21 "Morning answers".

### Q-DELIV-1: Delivery charge GST

Asked 2026-12-20 · **open**

Still asking the partner (Q-DELIV-1 stays open); build nothing.

### Q-BOOST-1 (2026-12-18): wording about paid placement in the policies

Asked 2026-12-18 · **open**

Paid placements now show a "Sponsored" tag on the product card (English "Sponsored", Hindi "प्रायोजित"). The E-Commerce Rules 2020 ask a marketplace to disclose the main parameters of how products are ranked and any paid promotion. Proposed sentence for the Terms or a "How we rank" help page: "Products are shown by how well they match what you searched for, whether they can be delivered to you now and whether they fit your vehicle. Some products are paid placements; they carry the label Sponsored and never rank above a product that fits your vehicle when they do not."

Default used meanwhile: the tag only; published policy text unchanged. Please approve or change the wording (and the Hindi).

### Q-SKF-1 (2026-12-17): SKF import, what needs your word before it goes live

Asked 2026-12-17 · **open, partly answered**

1. **HSN codes** are proposals: bearings 8482, other parts 8714 (parts of motorcycles), GST 18 %. Confirm with your accountant. Default used: as proposed, flagged `proposed_needs_confirmation`.
2. **"Selling Price" as the customer price:** you said you think it is final. Prices go in only when we run with `--prices on` after you read the dry-run summary. Default: off.
3. **Categories to be created:** Brake pads & shoes (ब्रेक पैड और ब्रेक शू), Clutch & pressure plates (क्लच प्लेट और प्रेशर प्लेट), Chain & sprocket kits (चेन और स्प्रोकेट किट), Control cables (कंट्रोल केबल), Steering race kits (स्टीयरिंग रेस किट), Wheel & hub bearings (व्हील और हब बेयरिंग), Engine & gearbox bearings (इंजन और गियरबॉक्स बेयरिंग), all under Spare parts (Bearings is hidden in the live admin, so the two bearing categories sit under Spare parts too). Not checked against the live database (read-only rule): the dry run on the server says which already exist.
4. **Range name** shown on the brand page: "SKF two-wheeler parts" (एसकेएफ दोपहिया पार्ट्स). OK?

Answered so far: The price is final and the parts are live (decisions 2026-12-17 "SKF parts import"); the HSN codes wait for the accountant.

### Q-SKF-2 (2026-12-17): SKF's own 2023 price list disagrees with your list on one row (VKWY 63000)

Asked 2026-12-17 · **open**

Checked against SKF India's public combined price list of May 2023 (part numbers, contents, vehicles only; its MRPs are not used; the lead read the rendered pages by eye). Everything matches except **VKWY 63000**: SKF prints "TVS Motor Co, 100 cc motorcycles, 2 cones, 2 cups, 42 balls 3/16 in", your list says Hero models. It is **held back** (`--hold VKWY63000`): not imported until you confirm with SKF which vehicles it is for. VKWD 6022 (Hero Super Splendor/Glamour, set of 5) and VKAD 4022 (Hero) match your list. Not in the 2023 PDF at all (may be newer parts): VKWB 1719, VKWD 6028, 6030, 61000, the five cables VKWM 1000/1002/1005 and VKWA 1100/1103, VKWD 6200. VKAD 4022 front or rear (from SKF's list, shown on the product): front on Splendor+, iSmart; rear on Karizma, Hunk, Achiever; front and rear on Glamour, Passion X Pro, Pleasure.

Default in use: none is written down.

### Q-MOTUL-1 (2026-12-17): Motul import, what needs your word before it goes live

Asked 2026-12-17 · **open**

1. **The discount.** Customer prices go in only with `--prices on --discount <percent off MRP>`; there is no default. Say the percent (for example 10) and the prices are MRP less that percent, to the nearest whole rupee, never above the MRP. Default: no customer prices (packs with an MRP show "MRP Rs x, out of stock" until then).
2. **HSN and GST of the care products** (shampoo, cleaners, sprays, additives, helmet kits, the microfibre cloth) are proposals: 3402, 3814, 3405, 3403, 3811, 3808, 3506, 6307, GST 18 % (the cloth may be 5 %). Confirm with your accountant. Default used: as proposed, flagged `proposed_needs_confirmation`.
3. **The 12 drafts** are not shown: 5 have no picture on Motul's site, 4 show another product's pack, Bioclean has only a plain red can, GP Power 10W-30 only a 1000 L tote, the chain kit lists 0.8 L at Rs 1126 and 0.3 kg at Rs 520. Say which of them to publish (with a placeholder or with a picture you send). The Agri SUPER file actually shows the "Agri Plus 15W-40 7.5 L" label: use it for Agri Plus? Default: no.
4. **Pack-less prices:** 18 packs of live products have no MRP (not in Motul's price list: for example 300V FL Road Racing, GP Matic, GP Power 10W-40, Tekma Multi 20W-40, X-Tec Plus). They show "Price on request". Send the MRPs and they become orderable.
5. **Names:** I used the label and price list spelling where the website differs (Protec, Perfomax, Tekma Mega Turbo, Auto Power Plus). OK?
6. **Other Motul products already live?** The dry run lists Motul products that are in the catalogue but not in this import (`otherProductsOfTheBrandLeftAlone`); they are never touched. Check it for duplicates before the real run.

### Q-OPTOUT-1 (2026-12-16): should work messages be a separate WhatsApp switch?

Asked 2026-12-16 · **open**

Today one switch (Account -> Notifications, or "stop notifications" on WhatsApp) stops every WhatsApp message to an account, including a shop's new-order messages, a workshop's bookings, a rider's job offers, a mechanic's roadside offers and staff team alerts. They are told what they lose, and staff get an in-app notice when a partner switches off. Should partners have a second switch so "stop notifications" only silences updates about their own purchases while work messages keep coming?

Default meanwhile: as built (one switch for everything).

### Q-RAIPUR-1: Make the /raipur copy and offer editable in Admin > Content?

Decision, P3 · asked 2026-12-15 · from "Raipur pilot page (builder, 2026-12-14)" · **open**

**Make the /raipur copy and offer editable in Admin > Content?**

Built default: the text is in the locale files (`raipur`), changing it needs a release.

### Q-RAIPUR-2: "100% असली पार्ट्स" / "100% genuine parts"

Check, P1 · asked 2026-12-15 · from "Raipur pilot page (builder, 2026-12-14)" · **open**

**"100% असली पार्ट्स" / "100% genuine parts".** Used as you wrote it. Q110 (legal review of the word "genuine") is still open.

Built default: shown as written; say if it should read "genuine" without the percentage until the review is done.

### Q-RAIPUR-4: Are Castrol and SKF in the live catalogue?

Check, P2 · asked 2026-12-15 · from "Raipur pilot page (builder, 2026-12-14)" · **open, possibly answered**

**Are Castrol and SKF in the live catalogue?** The page names them. The importers cover Exide, Amaron, Tata Green, CEAT, MRF, Apollo, HP, BPCL and Servo; Castrol and SKF exist only in the demo seed (checked in the repo, not the live database).

Built default: names stay as written.

### Q-RAIPUR-5: "20 साल का डिस्ट्रीब्यूशन अनुभव" / "20 years of distribution experience"

Check, P2 · asked 2026-12-15 · from "Raipur pilot page (builder, 2026-12-14)" · **open**

**"20 साल का डिस्ट्रीब्यूशन अनुभव" / "20 years of distribution experience".** Your claim; confirm it is accurate and may be published. Also: the Ustaad Adda button opens `/ustaad`, which shows the blurred preview until `ustaad.access` is `open` (Admin setting): check the setting before sharing the link.

Default in use: none is written down.

### Q-PHOTO-TEST: Test the WhatsApp photo lookup

Reminder, P1 · asked 2026-12-15 · **open**

**Test the WhatsApp photo lookup.** Built and switched on by default (founder 2026-12-14). Please send the photos listed in `docs/progress.md` (2026-12-15) from a phone and tell me what felt wrong.

Safe default meanwhile: leave it on; set `whatsapp.ai_photo_lookup` off in Admin -> Settings to return to "please type your question". Related: Q-PHOTO-6 (100-150 real mechanic photos with the correct SKU for a fair eval) and Q-PHOTO-7 (OE / cross-reference numbers for bearings, filters and pads).

### Q-WA-UNMATCHED-1: Let staff see which parts people ask for and we lack?

Decision, P2 · asked 2026-12-15 · from "WhatsApp unmatched parts (builder, 2026-12-15)" · **open**

**Let staff see which parts people ask for and we lack?** Not built (your instruction). Proposal: a nightly
roll-up in Admin → Catalogue ("Asked for, not found") counting, per day and per city, how many times each **normalised part number from the
recogniser** (upper-case letters and digits, never any other word the customer wrote) was asked and missed. Privacy handling it needs before
it is built: (1) only numbers the recogniser accepts, which already rejects phone, Aadhaar-style, registration, GSTIN, e-mail and UPI shapes;
(2) a minimum of 3 different customers before a number is shown, so one customer's own code is never visible alone; (3) no phone, user id,
thread or message in the row, only `(day, city, number, count)`; (4) the number is dropped after 90 days; (5) a DPDP notice line on the
privacy page ("we count which part numbers are asked for"), and consent per purpose if it is ever tied to a person. Today the event
`assistant_part_unmatched` carries codes only (kind, guessed category, attempt, near products shown) and never the number. Say yes and I build it.

Default in use: none is written down.

### Q-WA-UNMATCHED-2: A "request this part" feature does not exist

Info, P3 · asked 2026-12-15 · from "WhatsApp unmatched parts (builder, 2026-12-15)" · **open**

**A "request this part" feature does not exist.** The nearest real features are Bulk quotes (needs at least
`quotes.min_units` units, so a single unlisted part cannot go through it) and support tickets (a person answers, but a ticket is a support
matter, not a catalogue request). So the bot never promises a callback or that we can get the part. If you want a one-part request form
(name the part and vehicle, a person replies within a day), say so and it becomes a spec.

Default in use: none is written down.

### Q-WA-MODEL-1: Stronger model for part questions?

Info, P3 · asked 2026-12-15 · from "WhatsApp unmatched parts (builder, 2026-12-15)" · **open**

**Stronger model for part questions?** Not switched on. See progress.md 2026-12-15: the eval result and the cost
per 1,000 messages are there for you to decide.

Default in use: none is written down.

### Q-AUDIT-1 (2026-12-14): Owner vehicle photo bucket

Task, P2 · asked 2026-12-14 · **open**

**Owner vehicle photo bucket.** The API logs `vehicle_photo_bucket_failed` at every start: the private R2 bucket for
My Vehicles owner photos does not answer the HEAD check (log audit 2026-12-14).

Built default: nothing changes, owner photos stay
unavailable. Create the bucket and check the `R2_*` keys for it (never created by code, decision 2026-12-08).

### Q-WA-SALES-1: Edit the sign-up and promotion wording in the admin?

Decision, P2 · asked 2026-12-14 · **open**

**Edit the sign-up and promotion wording in the admin?**

Built default: the invite line is in the locale files (English, Hinglish, Hindi) and extra promotion facts go in Admin → Chatbot → Notes; the only admin switch is `whatsapp.ai_sales_mode`. A text setting type for the invite line would need a small registry extension; say so if staff should edit it.

### Q-LOC-1: Do the 13 curated area names point at the right PIN?

Check, P2 · asked 2026-12-13 · from "Area names (builder, 2026-12-13)" · **open**

**Do the 13 curated area names point at the right PIN?**

Built default: each alias (Mowa, Telibandha, Avanti Vihar,
Amlidih, Kota, Bhatagaon, Fafadih, Devendra Nagar, Samta Colony, Kabir Nagar, Civil Lines, Lalpur) got its PIN from an approximate
centre point checked against the PIN polygon; the points are not surveyed. Mowa leads to 492014 and 492008 as you found. Look at
the list in `packages/db/seed/pincode-localities.json` (kind alias) and tell me any that are wrong or missing.

### Q-LOC-2: Hindi for the 4,385 post-office names

Task, P3 · asked 2026-12-13 · from "Area names (builder, 2026-12-13)" · **open**

**Hindi for the 4,385 post-office names.**

Built default: rule-based Devanagari (marked `transliterated`), good enough
to search with, not reviewed. A Hindi speaker should skim `nameHi` for the town names people actually use.

### Q-LOC-3: An admin screen to add or fix area names?

Decision, P3 · asked 2026-12-13 · from "Area names (builder, 2026-12-13)" · **open**

**An admin screen to add or fix area names?**

Built default: none; the table has `admin_edited` ready. Say so if
staff should add names (for example a colony a customer asked for that is missing) without a developer.

### Q-SWA-1: Staff alerts: open the exact record from the View button?

Decision, P2 · asked 2026-12-10 · from "Staff WhatsApp alerts (builder, 2026-12-10)" · **open**

**View deep link**: the View button opens `/admin/applications` or `/admin/orders`; the pages do not read the code
in the link yet.

Default: list opens. Want the exact record to open?

### Q-SWA-2: Staff alerts: approve a seller from a button?

Decision, P2 · asked 2026-12-10 · from "Staff WhatsApp alerts (builder, 2026-12-10)" · **open**

**Seller approval from a button** uses the city default PIN coverage (as an invite does) and refuses when it is
empty or the GST number is a duplicate.

Default: as built. Want sellers to always need View?

### Q-SWA-3: Set the secret for the staff alert buttons

Input, P1 · asked 2026-12-10 · from "Staff WhatsApp alerts (builder, 2026-12-10)" · **open, possibly answered**

Set `WA_ACTION_SECRET` on the server before switching the staff alerts on.

Default in use: none is written down.

### Q-RSA-MECH-1: How is a mechanic paid for roadside?

Decision, P1 · asked 2026-12-10 · **open**

**How is a mechanic paid for roadside?**

Built default: same as workshops. The customer pays the advance
online to MechDost; the mechanic enters the bill; the balance is paid online or the mechanic marks cash (ops alerted).
No payout, no commission, no payout account: nothing invented. Want a commission or a payout to the mechanic for roadside?

### Q-RSA-MECH-2: Cash-only for mechanics until payouts exist?

Decision, P2 · asked 2026-12-10 · **open**

**Cash-only for mechanics until payouts exist?**

Default: no, both methods like workshops.

### Q-RSA-MECH-3: Should workshop roadside requests also go through staff routing only (turn off automatic offers)?

Decision, P2 · asked 2026-12-10 · **open, possibly answered**

**Should workshop roadside requests also go through staff routing only (turn off automatic offers)?**

Safe default: keep today's behaviour (the workshop rule and its radius decide who is suggested; sending is already a staff click).

### Q-RSA-MECH-5: Mechanic rating and photo on the customer's tracking page?

Decision, P3 · asked 2026-12-10 · **open**

**Mechanic rating and photo on the customer's tracking page?** Built: name only. A roadside rating
for mechanics does not exist yet.

Default in use: none is written down.

### Q-RSA-OPEN-1: Should a roadside request nobody takes be cancelled automatically after some time?

Decision, P2 · asked 2026-12-10 · **open**

**Should a roadside request nobody takes be cancelled automatically after some time?**

Built default:
never automatically; staff are alerted again after 45 min (`roadside.unassigned_alert_minutes`) and cancel with the refund. Say a
time (for example 90 min) if you want an auto-cancel with refund; it would be a new admin setting, default off.

### Q-ADMIN-IA-2: Group names and placement

Decision, P2 · asked 2026-12-10 · **open, possibly answered**

**Group names and placement** (Ustaad under Partners, Coins and Coupons under Catalogue & prices, My Garage and
Chatbot under Customers & support, Refunds and CSV exports under Money).

Default in use: none is written down.

### Q-ADMIN-IA-3: Hide the storefront header inside the admin

Decision, P2 · asked 2026-12-10 · **open, possibly answered**

**Hide the storefront header inside the admin** (logo links to the site)? Both options do.

Default in use: none is written down.

### Q-ADMIN-IA-4: Phone navigation

Decision, P2 · asked 2026-12-10 · **open, possibly answered**

**Phone navigation:** bottom bar (A) or two chip rows (B); which four items on the bar.

Default in use: none is written down.

### Q-ADMIN-IA-5: Partners opens on the list; "Invite a seller" as a header button instead of a tab?

Decision, P3 · asked 2026-12-10 · **open, possibly answered**

**Partners opens on the list; "Invite a seller" as a header button instead of a tab?**

Default in use: none is written down.

### Q-RSA-DIST-1: Check the roadside area list

Decision, P2 · asked 2026-12-10 · **open**

**Check the roadside area list.**

Built default: districts Raipur, Durg, Dhamtari on, plus extra PINs
Rajim 493885, Nawapara Rajim 493881, Fingeshwar 493992, Sikosa 491222, Dondi 491230, Khamaria 491338, Mahasamund 493445 (58 PINs,
516 post-office localities; table in docs/research/roadside-area-check.md). Whole Dhamtari district is on, which includes Sihawa/Nagri
493778 about 116 km from Raipur. Ten PINs inside the 25 km net were left out because the directory coordinates look wrong
(listed in that file). Tell me which to add or remove, or switch districts in Admin > Roadside > Settings. Also optional: show the
village names under each PIN in the admin list (data exists, not built), and fix the poor PIN centres (a customer inside a PIN can
be refused as "outside this PIN" when the centre is wrong).

### Q-GAR-PHOTO-3: Activa photo

Decision · P2 · asked 2026-12-09 · **open**

**Activa photo (2026-12-09).** The approved Activa file shows the 2015-2019 body (3G to 5G); the catalogue's Activa 6G starts in 2020, so no model year matches and it is not shown. Say whether to map it to the exact Activa 3G, 4G or 5G entry once the badge is read, or keep the drawing.

**Default meanwhile:** drawing. Also answered 2026-12-09: Q-GAR-PHOTO-2 (all 38 approved, 28 shipped, 10 held back, see decisions).

### Q-AUDIT-1 (2026-12-09): Follow-ups of the audit of 2026-12-09

Task · P2 · asked 2026-12-09 · **open, partly answered**

**Audit 2026-12-09 follow-ups: items 1-7 DONE 2026-12-15 (builder branch worktree-agent-a6a856b932b216d2a, not pushed); item 8 waits for the founder; trade/fleet web form and courier-shipping web UI still open.** Done: (1) error codes mapped en/hi, delivery agent city explicit; (2) same-key idempotency replay; (3) roadside opt-in empty-list message; (4) PaperPatch/PaperInput mirror the CHECKs; (5) upload flood guard 300 and `mediaVideos` removed; (6) landmark 120, spaces-only notes, coupon limit code, deletion default line, rsa_bill_dispute only via the roadside route; (7) support phone and WhatsApp in Company details (the API assistant and emails still carry the built-in number: follow-up). Original text: (1) Generic error fallbacks still hide actionable codes: mechanic form (APPLICATION_OPEN, 429), shop portal `order-views.ts` (PRICE_INVALID, STOCK_INVALID, PRICE_NEEDS_APPROVAL, LISTING_BLOCKED, ALREADY_LISTED, DECLINE_REASON and others), `api-error-key.ts` (RETRY, UNIQUE_VIOLATION), admin onboarding (INVITE_*, STATUS_TRANSITION), Ustaad `STALE_MEMBER`; delivery agent city silently defaults to RPR. (2) Same-key idempotency race on Ustaad posts, answers, comments, jobs answers 409 UNIQUE_VIOLATION though the first call succeeded: re-select the row on the idem index. (3) Roadside opt-in lets a workshop untick every vehicle/problem type (API needs min 1; cannot switch off by emptying). (4) Garage PaperPatch: issuer '' and `validUntil` with `notNeeded` pass zod but hit CHECKs (422 CHECK_VIOLATION, no text). (5) `ustaad.media.uploads_per_day` (max 200) is capped by the fixed API limit 40; `mediaVideos` rule unused. (6) Low: support `rsa_bill_dispute` never passes `rsaCode`; deletion request with no note makes a ticket with no message; landmark 100 vs 120; whitespace-only coin/customer notes give a generic 400; coupon `usageLimitTotal` below used count is a vague COUPON_RULE; no web form for trade/fleet; no web UI for courier shipping. (7) Support phone and WhatsApp number are constants in `lib/site.ts`: move to admin settings (hard rule 8). (8) Workshop application API (Q111): DONE 2026-12-17 (branch feat/workshop-apply, not pushed): `POST /v1/me/workshop-application`, approval creates the workshop; the WhatsApp/call hand-off is gone.

**Default meanwhile:** none of these change behaviour; the minimal-body sweep guards against new 500s.

Answered so far: Items 1 to 7 and the workshop application (item 8) are done; the trade and fleet form and the courier screen are open.

### Q-STAFF-SESS-1: Staff access absolute cap

Decision · P2 · asked 2026-12-09 · **open**

**Staff access absolute cap.** You asked for 7 days idle, sliding while the site is used. I added a safety cap of 30 days from the staff sign-in (then password + phone code again even if always active). Keep 30, or change it? Both numbers are in Admin, Settings.

Needed for: Staff sign-in

Default in use: **Default 30 days in use**

### Q-CG-1: Delivery charge for courier orders outside Raipur's PIN codes

Decision, P1 · asked 2026-12-09 · from "Open Chhattisgarh (builder, 2026-12-09)" · **open, partly answered**

**Delivery charge for courier orders outside Raipur's PIN codes.** Started at Rs 40 (the partner default
shipping), set in Admin, Settings (`checkout.remote_shipping_paise`), with the window "usually 3 to 6 days". Courier cost to
far districts is usually higher.

**Default meanwhile: Rs 40, 3 to 6 days; change both in Admin.**

Answered so far: Rs 40 always is the founder's answer (decisions 2026-12-09 "courier orders never get free delivery"); the window of 3 to 6 days is open.

### Q-CG-2: Cash on delivery to courier PIN codes

Decision, P1 · asked 2026-12-09 · from "Open Chhattisgarh (builder, 2026-12-09)" · **open**

**Cash on delivery to courier PIN codes.** Off (online payment only) with an admin switch
(`checkout.remote_cod_enabled`). When you turn it on the usual COD rules (cap, approved customers) still apply.

**Default meanwhile: online only.**

### Q-CG-3: Courier PINs: Hindi area names

Decision, P2 · asked 2026-12-09 · from "Open Chhattisgarh (builder, 2026-12-09)" · **open**

**Hindi area names for remote PIN codes.** They show the district ("Bilaspur" / "बिलासपुर") because the
post-office names have no Hindi source. A person could add Hindi office names in Admin, PIN codes later.

**Default meanwhile: district name.**

### Q-CG-4: Courier PINs: the five newest districts

Info, P2 · asked 2026-12-09 · from "Open Chhattisgarh (builder, 2026-12-09)" · **open**

**The five newest districts (2022)** are not in the India Post file I used; their PIN codes show the old
district.

**Default meanwhile: old district names.**

### Q-CG-5: Bulk quotes, COD requests, partner applications from a courier PIN

Decision, P2 · asked 2026-12-09 · from "Open Chhattisgarh (builder, 2026-12-09)" · **open, partly answered**

**Bulk quotes, COD requests, partner applications from a courier PIN** stay refused (Raipur only).

**Default meanwhile: refused.**

Answered so far: Partners may type any Chhattisgarh PIN since 2026-12-21; quotes and cash requests are open.

### Q-SOO-1: Sell on order: a shop names a price above what the customer pays

Decision, P1 · asked 2026-12-09 · from "Sell on order (builder, 2026-12-09)" · **open**

**A shop names a price above what the customer pays.**

**Default: the accept is refused** with
"ask MechDost" and admin reroutes or rejects. Alternative: let admin approve the loss on that order (needs an admin
action and an audit row).

### Q-SOO-2: Sell on order: one shop for all such lines of a checkout

Decision, P2 · asked 2026-12-09 · from "Sell on order (builder, 2026-12-09)" · **open**

**One sub-order for all sell-on-order lines of a checkout.**

**Default: one shop supplies all of
them.** Alternative: admin may split an order between shops (new work).

### Q-SOO-3: Sell on order: the delivery charge

Decision, P2 · asked 2026-12-09 · from "Sell on order (builder, 2026-12-09)" · **open**

**Delivery charge on these lines.**

**Default: the city default (`partners.default_shipping_paise`,
₹40 now), free-delivery threshold as usual.** Alternative: a separate admin setting.

### Q-SOO-4: Sell on order: GST before a shop is chosen

Check, P2 · asked 2026-12-09 · from "Sell on order (builder, 2026-12-09)" · **open**

**GST before a shop is chosen.**

**Default: split as intra-state (CGST+SGST), because shops of a
city are in its state.** If a shop from another state ever takes one, tell me and the invoice step should re-split.

### Q-SOO-5: Sell on order: mechanic price and bulk quotes

Decision, P2 · asked 2026-12-09 · from "Sell on order (builder, 2026-12-09)" · **open**

**Mechanic price and bulk quotes on these lines.**

**Default: no mechanic discount on them (no
shop price to floor at).** Alternative: allow it up to a margin you set.

### Q-SOO-6: Sell on order: a customer wants more than any shop holds

Decision, P2 · asked 2026-12-09 · from "Sell on order (builder, 2026-12-09)" · **open, possibly answered**

**A stocked pack where the customer wants more than any shop holds.**

**Default: unchanged,
"only N left"; it does not turn into sell-on-order.** Alternative: sell the whole quantity on order.

### Q-MX-3: Level chip on phones

Decision · P2 · asked 2026-12-08 · **open**

**Level chip on phones:** star + Hunar Points beside the avatar from 360 px wide (built), or desktop only?

Needed for: Mechanic mode (spec 23 § 4c)

Default in use: Phones too (as built)

### Q-MX-4: Mechanic mode in production, and the clean-up SQL

Authorization · P1 · asked 2026-12-08 · **open, partly answered**

**Mode is now ON by default (founder approved 2026-12-09).** Remaining: review and run (or confirm moot) the Q-USTAAD-WS-1 cleanup SQL; was: turn mechanic mode on in production (Admin → Settings → Store → "Mechanic mode") after the variant is picked, and run the Q-USTAAD-WS-1 cleanup SQL first so old workshop-linked members do not get it.

Needed for: Mechanic mode (spec 23 § 4c)

Default in use: Stays off

Answered so far: The mode is on since 2026-12-09; left is the review of the clean-up SQL in Q-USTAAD-WS-1.

### Q-R2-PHOTOS-1: Custom domain for product photos on R2

Task · P1 · asked 2026-12-08 · **open**

**Custom domain for product photos on R2 (2026-12-08, runbook photos-to-r2.md).** The public R2 bucket `mechdost-product-photos` needs a custom domain (e.g. `img.mechdost.com`) for the website to load photos straight from R2; R2 custom domains need the domain's DNS on Cloudflare (Q92 kept Cloudflare out of the site path; this is only the photo subdomain). The `r2.dev` URL is rate-limited and not for production. Also add the new bucket to the R2 API token.

**Default meanwhile:** server switch only (`PRODUCT_PHOTO_STORE=r2`): the API reads photos from R2, which already ends the Supabase egress; the website keeps loading them through the API.

### Q-R2-PHOTOS-2: Private files on Supabase Storage

Decision · P2 · asked 2026-12-08 · **open**

**Private files on Supabase Storage (2026-12-08).** Job photos, support attachments, garage and delivery files stay in the private `service-photos` bucket (signed, small, staff/customer only). Move them to a private R2 bucket too when the new Supabase project is set up?

**Default meanwhile:** they stay; only product photos move.

### Q-R2-PHOTOS-3: Delete the Supabase copies of product photos

Authorization · P2 · asked 2026-12-08 · **open**

**Delete the Supabase copies of product photos (2026-12-08).** After the move has run a week without fallback log lines (`product_photo_r2_missing`), may the `service-photos/product/…` files be deleted?

**Default meanwhile:** keep them (they are the fallback); nothing deletes them.

### Q-DOCK-HI-1: Hindi bottom bar on very small phones

Decision · P2 · asked 2026-12-08 · **open**

**Hindi bottom bar on very small phones (2026-12-08).** Measured in Noto Sans Devanagari 700 14 px: "मदद माँगो" is 55 px; a dock tab has 70 px at 390 px and 64 px at 360 px (fits), but 48 px at 320 px, where it wraps to two lines and pokes out of the 64 px bar. The Create tab shows "दिखाओ" (44 px, fits everywhere; its spoken name stays "आज का काम दिखाओ") because "काम दिखाओ" (73 px) wrapped even at 390 px. **Options:** (a) keep as is (320 px phones are rare); (b) a taller two-line dock for Hindi; (c) a shorter dock word for Ask ("मदद", 1 word) with "मदद माँगो" on the page title.

**Default meanwhile:** (a).

### Q-OTP-WA-META: Meta business verification needed for login-code templates

Task · P1 · asked 2026-12-08 · **open**

**Meta business verification needed for login-code templates (2026-12-08).** Founder answers: build WhatsApp sign-up codes (design on branch `worktree-agent-aef1267dfd0c52785`, d96bc9a4), forgot-password codes on WhatsApp too (own switch, off), auto-SMS when the number is not on WhatsApp, submit the template now; and **build only once Meta approves the OTP template**. Submitting `mechdost_auth_code` (AUTHENTICATION, en + hi) was refused: HTTP 400, code 10/2388185 "This WhatsApp Business account does not have permission to create message template" (authentication templates need a verified business). **Ask:** Meta Business Suite → Settings → Business info / Security Centre → complete Business verification; WhatsApp Manager → display name approved. Then the lead resubmits (`scratchpad wa-auth-submit.mjs` payload, later the CLI) and starts the build after approval.

**Default meanwhile:** nothing built or sent.

### Q-ADDA-WA-1: Hindi WhatsApp bodies now say "उस्ताद अड्डा"

Task · P2 · asked 2026-12-08 · **open**

**Hindi WhatsApp bodies now say "उस्ताद अड्डा" (2026-12-08).** The five Mechanic Network notification bodies in `packages/shared/src/notify-templates/hi.json` (verified, verification_update, message_request, question_answered, account_notice) changed from "मैकेनिक नेटवर्क" to "उस्ताद अड्डा". Meta sends the text it approved, so the live Hindi messages keep the old name until the templates are resubmitted.

**Default meanwhile:** nothing changes for members (old name in WhatsApp only); the lead resubmits with the next template batch. Emails change on deploy (no approval needed).

### Q-RETURNS-DB-1: Check the live returns policy text

Task · P1 · asked 2026-12-08 · **open**

**Check the live returns policy text (2026-12-08).** The home FAQ said "Tell us within 7 days … cannot be returned" (fixed in code). Policy pages can also be published from the admin console (`content_blocks`, key `policy.returns`, city override first); a published version replaces the locale text, and this branch cannot read the live database. **Ask:** open Admin › Content › Policies › Returns; if a published version exists and mentions a return window, publish the text in the lead report (no returns or exchanges; faulty, damaged or wrong parts reported within 7 days of delivery through a support request, replace or refund).

**Default meanwhile:** the locale text (already correct) is shown when nothing is published.

### Q-VPH-1: Cut-out engine for owner vehicle photos

Decision · P1 · asked 2026-12-08 · **open**

**Cut-out engine for owner vehicle photos (2026-12-08; design 2026-12-08 § 3.2).** Owners can now add their own photo (built, framed photo card in the bay). Removing the background needs an engine: (a) Cloudflare Workers AI `bria/remove-background`, ≈ ₹1.6 per photo, best quality, the photo is processed outside India (consent line needed); (b) our own server with BiRefNet (MIT licence), needs the server raised to 4 GB (≈ US$15/month), a bit slower; (c) no cut-out, framed photo only. You asked for free options (research running). Plugs into `CutoutProvider` (`apps/api/src/photos/cutout.ts`) without UI changes.

Needed for: My Vehicles own photo (spec 01)

Default in use: **(c)** framed photo only (`VEHICLE_CUTOUT_PROVIDER=off`); no paid calls

### Q-VPH-3: Year in "Add vehicle"

Decision · P2 · asked 2026-12-08 · **open**

**Year in "Add vehicle" (2026-12-08):** keep it required (one tap; parts and reminders use it) or also offer "Not sure"?

Needed for: Add vehicle v2

Default in use: Required; "Other year" covers older vehicles

### Q-VPH-4: Number plate blur on owner photos

Decision · P2 · asked 2026-12-08 · **open**

**Number plate blur on owner photos (2026-12-08):** photos are private to the owner; a "blur number plate" tool in the photo step now or later (required before any sharing)?

Needed for: Own photo privacy

Default in use: Later (P1), before any sharing

### Q-VPH-5: Photo-like generic pictures per body

Decision · P2 · asked 2026-12-08 · **open**

**Photo-like generic pictures per body (2026-12-08):** for models without a free photo, AI-made generic renders (no brand look) instead of the drawings?

Needed for: More vehicle pictures

Default in use: No, keep the drawings

### Q-VPH-7: Workshops seeing the owner's photo

Decision · P2 · asked 2026-12-08 · **open**

**Workshops seeing the owner's photo (2026-12-08):** should a workshop see the owner's own vehicle photo on a booking?

Needed for: Own photo privacy

Default in use: No (owner only)

### Q-UOTM-1: Who may pick the Ustaad of the Month?

Decision · P1 · asked 2026-12-08 · **open**

**Who may pick the Ustaad of the Month?** The pick grants MechDost Coins, and coin grants are super admin only (your rule 2026-11-14), so only the super admin can pick; community managers and city staff see the shortlist and download images. Should community managers (for their city) pick too?

**Default meanwhile:** super admin only (`ustaad:recognition`).

### Q-UOTM-2: Member nominations for Ustaad of the Month?

Decision · P2 · asked 2026-12-08 · **open**

**Member nominations for Ustaad of the Month?** Members could suggest one mechanic a month with a short reason (never themselves), shown to admins next to the shortlist; plus a vote-ring check before the shortlist.

**Default meanwhile:** not built; admins pick from the ranked shortlist.

### Q-UOTM-3: More recognition

Decision · P2 · asked 2026-12-08 · **open**

**More recognition:** (a) a "Rising Chhotu" award for the best newcomer of the month (first 90 days); (b) the city manager visits the winner's garage with a certificate (families welcome), as Ola and Urban Company do.

**Default meanwhile:** neither; one winner per city.

### Q-UOTM-4: Make an official MechDost account in the Mechanic Network

Task · P2 · asked 2026-12-08 · **open**

**Make an official MechDost account in the Mechanic Network** (a member with the official badge, set by a super admin) so the Ustaad of the Month appreciation post can be posted from it. Until then the pick works and the admin sees "Create the appreciation post" to post later.

Default in use: none is written down.

### Q-LADDER-1: Mechanic price on parts: the discount and the cities

Decision · P1 · asked 2026-12-08 · **open**

**Mechanic price on parts: the discount and the cities.** Built (spec 07): per city switch `checkout.mechanic_price_enabled` and discount `checkout.mechanic_price_discount_bp`, for verified Bada Ustaad and up, never below what the shop is paid. What percentage, in which cities, and from which level?

Needed for: Closes PENDING #27 for real use; it is MechDost margin.

Default in use: Switched **off** everywhere; discount 500 (5 %) and level Bada Ustaad ready for when you turn it on (Settings → Payments, Admin → Mechanic Network → Levels).

### Q-LADDER-2: "Teach Chhotus" (Ustaad level): is this what you meant?

Decision · P2 · asked 2026-12-08 · **open**

**"Teach Chhotus" (Ustaad level): is this what you meant?** Built as: an Ustaad and up can give a Chhotu the verification vouch ("gawahi"), and that vouch counts as the recommendation a Chhotu needs for Karigar. Members cannot publish Learn lessons themselves.

Needed for: The ladder sheet shows it as the Ustaad unlock.

Default in use: Vouch + recommendation from Ustaad level (`ustaad.verify.vouch_min_level` = Ustaad).

### Q-LADDER-3: Chhotus can no longer apply for jobs

Decision · P2 · asked 2026-12-08 · **open**

**Chhotus can no longer apply for jobs.** Your ladder puts "apply for jobs" at Karigar (verified). Before, any member could apply, including helpers looking for helper jobs. Keep it at Karigar, or open applying to Chhotus?

Needed for: Helper jobs may need Chhotus as applicants.

Default in use: Applying opens at verified Karigar (`ustaad.perks.apply_jobs_min_level` = Karigar).

### Q-LADDER-4: Mechanic price per category or product?

Decision · P3 · asked 2026-12-08 · **open**

**Mechanic price per category or product?** Today one discount per city. Do you want different discounts per category (for example tyres less, oils more) or per product?

Needed for: Margins differ by category.

Default in use: One discount per city; no overrides.

### Q-BOTS-1: Switch on the scraper block after a day of access-log data?

Decision, P1 · asked 2026-12-08 · from "Egress pass 3: bots (builder, 2026-12-08)" · **open**

**Switch on the scraper block after a day of access-log data?** `deploy/Caddyfile` now has a
ready snippet `block_scrapers` that answers 403 to the AI-training and SEO-tool crawlers robots.txt already asks to
stay out (GPTBot, ClaudeBot, Bytespider, AhrefsBot, SemrushBot …; Googlebot, Bingbot, other search engines and
WhatsApp/Facebook link previews are never blocked). Run `bash /opt/mechdost/bot-report.sh --hours 24` a day after the
deploy; if those families are a real share, say "block" and one line is uncommented (`docs/runbooks/traffic.md`
"Blocking scrapers"). A per-IP page rate limit needs a custom Caddy build (new dependency), so it is only documented.

**Default meanwhile: nothing is blocked; the log records and the API cache absorbs repeat reads.**

### Q-VEH-NAME-1: WhatsApp garage reminders still say "My Garage"

Task · P2 · asked 2026-12-07 · **open**

**WhatsApp garage reminders still say "My Garage".** The page is "My Vehicles" again (2026-12-06) and the local template copy and button labels changed, but `garage_paper_due` and `garage_service_due` were submitted to Meta with the old wording. Resubmitting is an outward action.

**Default meanwhile:** nothing sent differs (these senders wait for Meta anyway); the lead resubmits with `pnpm wa:templates` after the merge when you say yes.

### Q-USTAAD-WS-1: Workshop owner who is also an approved mechanic: Mechanic Network or not?

Decision · P1 · asked 2026-12-07 · **open**

**Workshop owner who is also an approved mechanic: Mechanic Network or not?** (2026-12-06, after "We won't give Mechanic Network access to workshop owners"). Built: a workshop owner/staff grant never lets anyone in; an approved mechanic application still does, even on an account that also owns or works at a workshop. Options: (a) keep that; (b) refuse anyone holding a workshop grant, even an approved mechanic. Also please confirm: (1) workshop-linked members who joined before (incl. QA 0004) lose access at deploy, posts kept; to clear their leftover `mechanic` role run (after review, not run yet): `delete from user_roles ur using roles r where r.id = ur.role_id and r.key = 'mechanic' and not exists (select 1 from partner_applications a where a.applicant_user_id = ur.user_id and a.kind = 'mechanic' and a.status = 'approved' and a.standing <> 'suspended')`; (2) garages can no longer post jobs in the network unless the owner is an approved mechanic (the /mechanics page still says "Garages post openings"); (3) workshops are not shown "Apply as a mechanic"; (4) the workshop portal keeps "Confirm your mechanics".

Needed for: Mechanic Network access (spec 23, spec 13)

Default in use: (a); (1)-(4) as listed

### Q-WA-AI-2: Should AI stay quiet while a customer has any open support ticket?

Decision · P2 · asked 2026-12-07 · **open**

**Should AI stay quiet while a customer has any open support ticket?** Now it stays quiet only after a hand-off (12 h, admin setting) or when staff replied on their ticket within those hours; an old open ticket without a recent staff reply does not stop AI.

**Default meanwhile:** as built.

### Q-ADDR-1: Shop and workshop addresses in Admin: split them too?

Decision, P2 · asked 2026-12-07 · from "Address in parts (builder, 2026-12-06)" · **open**

**Shop and workshop addresses in Admin: split them too?** Customer and partner-application
address forms now ask house, street, landmark and PIN with City and State from the PIN (decision 2026-12-06). The shop
and workshop address in Admin (Shops, Workshops) and the workshop's own profile are one English line plus one Hindi
line (`addressLine` / `addressLineHi`); splitting them means six boxes for staff and moving the stored lines.

**Default meanwhile: keep one line per language.** Say "split" and they get the same block in both languages.

### Q-TRADE-1: Trade application merged into "Ask for a bulk price": three follow-ups

Decision · P2 · asked 2026-12-06 · **open**

**Trade application merged into "Ask for a bulk price" (built 2026-12-06): three follow-ups.** (1) Trade verification now has no public entry, but the Mechanic Network still lets a **verified trade account** post jobs (and verified accounts get the badge and checkout GSTIN prefill). Should staff verify mechanics another way (e.g. from a bulk quote or the mechanic application), or should job posting rely on workshops only? (2) Add optional **business name, type (garage / fleet / retailer) and GSTIN** as real fields on the bulk price request (needs a small migration; today the note asks for them)? (3) Fleet leads now need sign-in, products and the minimum units; OK, or keep a signed-out "call me" option for fleets?

Needed for: For business, bulk quotes (spec 19), Mechanic Network jobs

Default in use: Existing trade accounts keep working; no new verifications; business details go in the quote note; fleets use the bulk price request

### Q-ASST-NAV-1: Assistant page links ignore admin renames/hides and city gates

Decision · P2 · asked 2026-12-06 · **open**

**Assistant page links ignore admin renames/hides and city gates.** Links in chatbot answers (2026-12-06) use the built-in page list and names (`siteSearch.dest_*`); an admin rename or hide in Admin → header search (`site-nav-overrides`) and the roadside/quotes city gates are not applied, so a hidden page can still be linked by name. Apply them (one cached settings read on the assistant path)?

Needed for: Assistant, header search

Default in use: Built-in names; admin pages never linked; partner/account pages only for people who can open them

### Q-CART-1: Add-to-cart flight on phones

Decision · P2 · asked 2026-12-05 · **open**

**Add-to-cart flight on phones:** the product-page photo is usually scrolled away above the button, so nothing flies there. Fly from the button instead?

Needed for: Small touch 1B

Default in use: Skip the flight when the photo is off screen

### Q-STM-1: Garage Undo toast

Decision · P2 · asked 2026-12-05 · **open**

**Garage Undo toast:** “vehicle removed” runs a fixed 6 s Undo that never pauses (the bell toast pauses on hover/focus, 20 s). Pause on hover/focus and/or lengthen to 20 s? (accessibility review, serious)

Needed for: My Garage / 7C

Default in use: Unchanged 6 s, no pause

### Q-COINS-1: The Coins moment shows nowhere live until coins are earned on orders

Decision · P2 · asked 2026-12-04 · **open**

**The Coins moment shows nowhere live until coins are earned on orders.** Built 2026-12-04 (coin rolls out of “Delivered” into the Coins row, variant 4). It appears only when a delivered order earned coins, and order rewards (`coins.earn_order_bp`, `coins.first_order_bonus`) are 0 and cannot be raised until the pending “Coin order-reward guard” decision. Choose the guard (and a rate) to switch earning on? Also: should the browser demo get an editor for the earn rates (today they are set only in the demo storage, as the API refuses them)?

Needed for: Coins moment (spec 20)

Default in use: Nothing earned live; demo rates 0 with no editor; e2e sets them in storage

### Q-SEC-2: Create a server-only Firebase key

Input · P0 · asked 2026-12-03 · **open**

**Create a server-only Firebase key** (Google Cloud console → Credentials → new API key restricted to the Identity Toolkit API and our server IP) so passwords cannot be guessed directly at Google with the public web key, bypassing our lockout. **Correction 2026-12-03:** a second key does not close this, because the browser needs the public key's Identity Toolkit access for phone sign-in, so direct password guesses with the public key still work (Google's own TOO_MANY_ATTEMPTS limit still applies). Lead researches a real fix (e.g. the server stores a peppered password at Firebase so raw guesses never match) and brings a recommendation; no console work for this item meanwhile.

Needed for: Sign-in security

Default in use: Public key still used server-side

### Q-SIGNIN3: Staff code: check it with one direct Firebase call instead of the SDK's confirm?

Decision · P2 · asked 2026-12-03 · **open**

**Staff code: check it with one direct Firebase call instead of the SDK's confirm?** Still in the browser (your Q-SIGNIN2 answer stands), but it skips the SDK's user reload of the short-lived phone session: one Google round trip less (~0.3–0.6 s) on every staff sign-in, and no phone-only session left behind if the second step is refused. It steps outside the Firebase SDK, so it needs a real-phone test. Decide after a day of `auth_timing.fbLookupMs`.

Needed for: Sign-in speed

Default in use: Not built

### Q-VS-1: A workshop moved on the map loses its "since" year

Decision, P2 · asked 2026-12-03 · from "2026-12-03 - Partnr idea 7: "Verified since" chip + service history (builder, branch `feat/verified-since`)" · **open, possibly answered**

**A workshop moved on the map loses its "since" year.** The chip shows the year MechDost
verified the workshop's location, kept while the location stays verified. If staff move the pin without re-verifying
it (the workshop is unlisted until then), the next verification starts a new year. Options: (a) keep that ("since"
means continuously verified); (b) keep the first verification year for ever, even across a re-check. **Default
meanwhile:** (a).

### Q-VS-2: Workshops verified before today

Decision, P3 · asked 2026-12-03 · from "2026-12-03 - Partnr idea 7: "Verified since" chip + service history (builder, branch `feat/verified-since`)" · **open, possibly answered**

**Workshops verified before today.** No reliable record of their verification moment exists
(no workshop history table; the audit log was emptied on 2026-12-03; the saved-workshop events do not record the
location check), so the migration stamps the day it runs and flags it as an estimate (`verified_at_backfilled`); the
chip says 2026, which is exact while it is applied in 2026. Options: (a) as built; (b) no date for them, so no chip
until staff verify the location again.

**Default meanwhile:** (a). Apply 0144 before 1 Jan 2027 IST either way.

### Q-VS-3: More places for the chip

Decision, P3 · asked 2026-12-03 · from "2026-12-03 - Partnr idea 7: "Verified since" chip + service history (builder, branch `feat/verified-since`)" · **open, possibly answered**

**More places for the chip.** Built on the finder cards and the workshop page only. Options:
also on the home page "Top workshops" band and the map popup.

**Default meanwhile:** finder + page only.

### Q-SKILLS-1 (ON HOLD until 2026-12-03 day, founder)

Asked 2026-12-03 · **open**

Design skills test on real screens (https://claude.ai/artifact/DYhrpkxC9VDY9pRCQN1SY8): which skills to adopt (recommended: Impeccable as written guidance only, Emil Kowalski motion skills, better-ui) and which redesign direction. Founder: "we can put a hold to design skills test till tmr". Raise it again on 2026-12-03.

Default in use: none is written down.

### Q-GAR-PHOTO-1: Real vehicle photos in My Garage

Asked 2026-12-02 · **open, partly answered**

**Q-GAR-PHOTO-1 (Decision, P1, 2026-12-02; (a) RESOLVED 2026-12-02: founder accepted the credits and approved the bay with real photos, built on `feat/garage-bay-photos`, 30 models; (b) staff photos for the gaps still open) Real vehicle photos in My Garage.** 74 models now have a free-licensed Wikimedia Commons photo (branch `assets/garage-vehicle-photos`, `docs/research/garage-vehicle-imagery.md` § Free licensed photos). Three things need you: (a) most are CC BY-SA, so our edited cut-outs must be shared under CC BY-SA and every photo needs a credit: OK to add a "Photo credits" page and a small "Photo: <author>, <licence>" line under each photo? (b) 26 popular models have no usable free photo (Activa 6G, Shine, HF Deluxe, Glamour, Raider, Hunter 350, Treo, Ape City, Baleno, Eeco …): can staff or partner workshops photograph them in Raipur (side view, plain wall, plates covered) so MechDost owns them? (c) CRED/CarDekho/CarWale images stay off-limits (copyright).

Default meanwhile: files and credits ready, app code unchanged (drawn art stays) until you say yes to (a).

Answered so far: Part (a) is answered; part (b), our own photos for the gaps, is open.

### Q-UTS-1: Staff "Restore" without an appeal ticket

Decision, P1 · asked 2026-12-02 · from "Mechanic Network trust and safety P1 (builder, 2026-12-02; `docs/research/ustaad-trust-safety.md`)" · **open**

**Staff "Restore" without an appeal ticket** (undo a mistaken removal; a second staff member confirms).

**Default meanwhile:** only an appeal (REQ ticket) overturns a removal.

### Q-UTS-2: Moderator notes on a member

Decision, P1 · asked 2026-12-02 · from "Mechanic Network trust and safety P1 (builder, 2026-12-02; `docs/research/ustaad-trust-safety.md`)" · **open**

**Moderator notes on a member** (append-only, staff only, shown in Members).

**Default meanwhile:** the note on each decision is the record.

### Q-UTS-3: Bulk keep / remove on the Holds queue

Decision, P1 · asked 2026-12-02 · from "Mechanic Network trust and safety P1 (builder, 2026-12-02; `docs/research/ustaad-trust-safety.md`)" · **open**

**Bulk keep / remove on the Holds queue.**

**Default meanwhile:** one at a time.

### Q-UTS-4: Duplicate-text spam hold

Decision, P1 · asked 2026-12-02 · from "Mechanic Network trust and safety P1 (builder, 2026-12-02; `docs/research/ustaad-trust-safety.md`)" · **open**

**Duplicate-text spam hold** (same text by one member 3 times in an hour is held).

**Default meanwhile:** word lists and daily caps only.

### Q-UTS-5: Lock comments on a post or question

Decision, P1 · asked 2026-12-02 · from "Mechanic Network trust and safety P1 (builder, 2026-12-02; `docs/research/ustaad-trust-safety.md`)" · **open**

**Lock comments on a post or question.**

**Default meanwhile:** remove the abusive comments.

### Q-UTS-6: Apply migration 0140

Authorization, P1 · asked 2026-12-02 · from "Mechanic Network trust and safety P1 (builder, 2026-12-02; `docs/research/ustaad-trust-safety.md`)" · **open, possibly answered**

**Apply migration 0140** (network analytics tables, pinned/featured columns, BRIN indexes; additive). **Apply 0140 before or with deploying this branch: the code is not safe on an un-migrated database** (the post reads select the new pin columns, so the feed, post pages and moderation would fail).

**Default meanwhile:** not applied; the branch is not merged.

### Q-ASSIST-UI-1: Phones: the chat sheet while the privacy choice is still open

Decision, P2 · asked 2026-12-02 · from "Assistant chat sheet v2 (builder, 2026-12-02)" · **open**

**Phones: the chat sheet while the privacy choice is still open.** From 640 px the sheet stands on top of the banner (neither covers the other). On phones there is no room for both, so the full-height sheet covers the banner while it is open; closing the sheet shows the banner again, unanswered. Options: (a) keep that; (b) on phones, ask the privacy choice first (the sheet opens only after an answer).

**Default meanwhile:** (a). The launcher is hidden while the banner is open anyway (decision 2026-11-30), so this only happens when "Privacy choices" is reopened from the footer with the sheet open.

### Q-ADM-B1: Drafts of the home layout for city managers?

Decision, P2, still open 2026-12-03; default kept · asked 2026-12-02 · from "Admin audit batch B (builder, 2026-12-02)" · **open**

**Home layout drafts for city managers.** Spec 08 says a city manager drafts and someone else publishes, but the home layout is "live on save" (no draft). Options: (a) city managers only view the layout (built); (b) add a layout draft that a publisher puts live.

**Default meanwhile:** (a).

### Q-ADM-B5: Small admin follow-ups

Info, P2 · asked 2026-12-02 · from "Admin audit batch B (builder, 2026-12-02)" · **open, partly answered**

**Left for a follow-up:** public rider / mechanic city lists (needs a public live-cities endpoint), the support phone as an admin setting (today `lib/site.ts`; the company details have only the grievance phone), report-reason on/off switches in the member report sheet, `ustaad.notify.digest` (honour or remove), composer voice/video/tag limits from the network settings.

**Default meanwhile:** unchanged.

Answered so far: The support phone is an admin setting since 2026-12-15, and the weekly summary is built since 2026-12-24.

### Q-SEARCH-2: Pages without a destination

Decision, P2 · asked 2026-12-02 · from "Header search navigation (builder, 2026-12-02)" · **open, possibly answered**

**Pages without a destination.** The founder's list named "Photo credits" and "For
business"; there is no photo-credits page (credits are a line in the footer) and no `/business` index (For business
opens `/business/garages`, listed as "For mechanics and garages", plus "For fleets"). Options: (a) leave it so; (b)
make a credits page (then it becomes a destination).

**Default meanwhile:** (a).

### Q-GAR-IMG-1: Which vehicle pictures for My Garage?

Decision + budget, P2 · asked 2026-12-02 · from "My Garage vehicle pictures (builder, 2026-12-02)" · **open, possibly answered**

**Which vehicle pictures for My Garage?** Research `docs/research/garage-vehicle-imagery.md`, demo `docs/design/my-garage-interactive-2026-12-02/index.html`. Options: (1) our own drawings per body type (12 bodies) plus a "Use my photo" option, INR 0; (2) the same set commissioned from an illustrator with copyright assigned, about INR 25,000-2,40,000 (estimate); (3) a licensed car-image API (IMAGIN.studio, EVOX) for 4-wheelers only, by quote (single images from US$250); (4) official images from partner makers with written permission.

Default meanwhile: nothing changes in the live app; if approved, build (1). Also to approve: which demo interactions to build (lamp, shutter, swipe, tilt, part cards, rolling odometer, due pulse, sound).

### Q-GAR-IMG-2: Pictures that look like a real model

Counsel, P2 · asked 2026-12-02 · from "My Garage vehicle pictures (builder, 2026-12-02)" · **open**

**Pictures that look like a real model.** Drawing a specific model (for example an Activa look-alike) may touch registered designs (Designs Act 2000) and trade dress; generic body shapes with the model name beside them are descriptive use.

Default: generic shapes only, no logos, no model-specific styling, until counsel says otherwise.

### Q-NT-1: WhatsApp when the customer cancels the order themselves

Decision, P2 · asked 2026-12-01 · from "Cancel notifications (builder, 2026-12-01; live ₹1 rider test MD-RPR-2026-GH5KND-1)" · **open**

**WhatsApp when the customer cancels the order themselves.** No approved template fits ("We could not fulfil your order" is wrong when the customer asked). Option: submit a utility template `order_cancelled_by_you` (en + hi): "Your MechDost order {{1}} is cancelled as you asked. Any payment will go back to your original payment method." with the "View order" button.

**Default meanwhile:** email + bell only (the customer did it on the screen and sees it there).

### Q-NT-2: WhatsApp to the shop and the rider when an accepted order or job is cancelled

Decision, P1 · asked 2026-12-01 · from "Cancel notifications (builder, 2026-12-01; live ₹1 rider test MD-RPR-2026-GH5KND-1)" · **open, partly answered**

**WhatsApp to the shop and the rider when an accepted order or job is cancelled.** No approved partner template fits. Option: submit utility templates `partner_order_cancelled` (en + hi): "Order {{1}} for your shop is cancelled. Do not hand it over to anyone; keep the item in your stock." and `partner_delivery_job_off`: "The delivery job for order {{1}} is cancelled. Do not go to the shop for this pickup." (no button). Not submitted (needs your go-ahead).

**Default meanwhile:** bell + email (built), plus the live portal refresh.

Answered so far: The shop's message was built on 2026-12-13 (decisions "WhatsApp gap audit"); the rider's was not.

### Q-NT-3: Tell the rider about a lapsed offer, and the customer about a slow search?

Decision, P2 · asked 2026-12-01 · from "Cancel notifications (builder, 2026-12-01; live ₹1 rider test MD-RPR-2026-GH5KND-1)" · **open**

**Two messages the specs do not ask for.** (a) Tell the rider when their delivery offer runs out (spec 24 § 12 tells staff only); (b) tell the customer when finding a delivery partner takes long (no such event in spec 10 or 24).

**Default meanwhile:** neither is sent.

### Q-CS-2: The shop lane "Given up or cancelled": rename it?

Wording, P3 · asked 2026-12-01 · from "Closed-state sweep (builder, 2026-12-01)" · **open**

**The shop lane "Given up or cancelled" now also holds orders returned after a failed delivery and rejected ones.** Option: rename to "Closed without delivery" (en + hi).

**Default meanwhile:** label unchanged; each card's pill says what happened.

### Q-GROWTH-1: Visitors count only people who allowed analytics

Decision, P2 · asked 2026-12-01 · from "Growth analytics (builder, 2026-12-01)" · **open**

**Visitors count only people who allowed analytics.** Sign-ups count everyone, so visit-to-sign-up conversion reads high by the share who chose "Essential only". Options: (a) keep as is and show the note (built); (b) add a consent-free, cookieless daily count of page loads (no visitor id) as "all visits"; needs a privacy notice check.

**Default meanwhile:** (a).

### Q-GROWTH-2: Leave out QA testers who are not staff?

Decision, P3 · asked 2026-12-01 · from "Growth analytics (builder, 2026-12-01)" · **open**

**QA testers who are not staff.** Staff accounts and browsers that signed in as staff are left out; other test accounts (demo seed, friends testing) are counted. Option: a "leave out of analytics" switch on a customer in Admin → Customers.

**Default meanwhile:** staff only.

### Q-GROWTH-3: Raw event storage: how long, and where?

Decision, P2 · asked 2026-12-01 · from "Growth analytics (builder, 2026-12-01)" · **open**

**Raw event storage.** `page_view` at 10k daily visitors is about 17 MB a day and `page_engaged` about 5 MB a day; the Supabase free tier (500 MB, about 90 MB used) fills within weeks at that traffic. Options: drop monthly event partitions older than N months (spec 12 says 18), export raw events to cheap storage first, or move to a paid tier near about 3k daily visitors.

**Default meanwhile:** nothing dropped; watch Admin → Usage.

### Q-VEH-1: Check the vehicle list before launch

Input, P2 · asked 2026-12-01 · from "Vehicle catalogue (builder, 2026-12-01)" · **open, possibly answered**

**Check the vehicle list before launch.** 914 models are in; 734 rows rest on builder knowledge only and 408 have approximate years (`docs/research/vehicle-catalogue.md` § Quality). Option: a second research pass against each maker's model-range page (Suzuki, Yamaha, Ola, Ather, Piaggio, Mahindra, Hyundai, Kia, Toyota, Honda Cars), then `pnpm db:seed:vehicles --update`. **Default meanwhile:** the list ships as is; years show "~" where approximate; anything missing is typed under "Other" and grows the list through Admin → Catalogue → Vehicles.

- **Status 2026-12-02: second pass done** (founder: "you can go ahead with the vehicle list check"; branch `data/vehicle-catalogue-pass2`, not merged). 997 models; 643 (64.5 %) now cite a maker page or Wikipedia, 354 rest on knowledge only (luxury makes and sites that refused the fetch; list and reasons in `docs/research/vehicle-catalogue.md` § Research pass 2). 528 rows confirmed, 128 corrected, 87 added, 4 removed. **Open for the lead (authorization):** merge, then `pnpm db:seed:vehicles --dry-run --update` and the real run (expected at most 87 added, 542 refreshed, 368 unchanged; admin-edited rows are skipped), then set the four removed rows inactive in Admin → Catalogue → Vehicles (`bajaj-gogo-p5012-3w`, `euler-storm-ev-3w`, `jeep-renegade-4w`, `toyota-alphard-4w`), because the seed never deletes.

### Q12-B: Real reverse-geocoding provider for exact PINs

Decision · P1 · asked 2026-11-29 · **open, partly answered**

**Real reverse-geocoding provider for exact PINs.** "Use my location" cannot name the PIN today: OpenStreetMap says 493332 for almost all of Raipur, and the nearest MechDost PIN centroid is wrong too (Sarona: real 492099, nearest 492013). Interim built 2026-11-28: the person picks from the 5 nearest MechDost PINs. For an exact answer pick one and send an account and key: **Ola Maps** (100,000 free calls a month per API from 1 Sep 2026, then about ₹0.10 a call; https://maps.olakrutrim.com/pricing) or **Google Geocoding** (70,000 free calls a month for India-billed accounts; https://mapsplatform.google.com/intl/en_in/pricing/). The free government PIN boundary GeoJSON (data.gov.in / AIKosh) returns 404 since May 2026 and the GitHub mirrors have no Raipur.

Needed for: Exact PIN without asking (spec 06 "Use my location → PIN", decisions 2026-11-28, pending #7)

Default in use: Nearest MechDost PINs as choices; OSM only outside served cities

Answered so far: For Raipur the government PIN boundaries answer it; a paid provider stays open for cities without them. decisions 2026-11-29 "Exact PIN from government boundaries".

### Q-DCP19: Seed shop phones

Decision, P3 · asked 2026-11-29 · **open, possibly answered**

**Seed shop phones.** The demo seed shops use +919000000001..4 (Firebase test range); on live
the "Call the shop" number of Sharma Auto Parts equals a customer test account. Give the seed shops distinct numbers
(changes demo logins in `docs/runbooks/demo.md` and tests), or remove the demo shops from live before real riders
onboard?

Default: no change; real shops carry their own numbers (edit in Admin → Partners).

### Q-DC-1 (2026-11-29): Migration 0118 closes duplicate rider applications

Heads-up, P3 · asked 2026-11-29 · **open, possibly answered**

**0118 closes duplicate rider applications.** The migration marks older open delivery
applications of the same phone as rejected (note "Duplicate application") so the unique index can be built; the
earliest stays open.

Default: apply as is.

### Q-U-P5: The word "पक्का" on the application status page

Info · asked 2026-11-29 · **open**

The `/partners/status` step "पक्का" could not be reproduced: no step label with that word exists in the
application stages (`apply.stage_*`). Send the exact URL and state if it still shows.

Default in use: none is written down.

### Q-DC-3 (2026-11-29): Make the limit of cash requests editable?

Decision, P3 · asked 2026-11-29 · **open**

**COD request limit editable?** The 5 requests per customer per day is a constant
(`COD_REQUESTS_PER_DAY`, spec 03). Make it an admin setting (`checkout.cod_request_daily_limit`)?

Default: constant.

### Q-GAR-1: May an owner delete a mistyped odometer reading?

Decision, P2 · asked 2026-11-29 · from "My Garage v3 (builder A, 2026-11-29)" · **open**

**Owner typo on the odometer.** An owner who types 120000 instead of 12000 cannot lower it (monotonic).

Default: allow the owner to delete their own latest reading (not built). Say yes and it ships.

### Q-GAR-3: Page address

Info · asked 2026-11-29 · from "My Garage v3 (builder A, 2026-11-29)" · **open, possibly answered**

**Page address.** The reminder notices open `/account/garage?vehicle=<id>`; the web builder must serve that path (or tell the lead to change `garage` in `notice-catalogue.ts`).

Default in use: none is written down.

### Q-GAR-4: A "heavy use" switch per vehicle?

Decision, P3 · asked 2026-11-29 · from "My Garage v3 (builder A, 2026-11-29)" · **open**

**Severe use.** Only 3-wheelers use the severe intervals by default. Add a per-vehicle "heavy use" switch?

Default: no.

### Q-GARAGE-AI-1: AI provider data terms

Decision, P1 before launch · asked 2026-11-29 · from "My Garage v3 (builder A, 2026-11-29)" · **open, possibly answered**

**AI provider data terms.** My Garage AI sends vehicle photos and records to Anthropic (processed outside India). Before `GARAGE_AI_ENABLED=true`: read Anthropic's DPA / retention terms (retention days, zero-data-retention), have counsel check the consent notice wording (`garageAi.consentBody`, en/hi), and confirm the separate "AI on my vehicle records" consent (stored since 2026-11-29: purpose `garage_ai`, Ask tab switch, enforced by the records adapter; read the Ask-tab wording in en and hi).

Default: feature stays off.

Earlier wording: **Q-GARAGE-AI-1 (Decision, P1 before launch) AI provider data terms.** My Garage AI sends vehicle photos and records to Anthropic (processed outside India). Before `GARAGE_AI_ENABLED=true`: read Anthropic's DPA / retention terms (retention days, zero-data-retention), have counsel check the consent notice wording (`garageAi.consentBody`, en/hi), and confirm the separate "AI on my vehicle records" consent is stored (the API honours `GarageRecords.hasAiConsent` when wired). Default: feature stays off.

### Q-GAR-6: Who reviews the garage flags?

Decision, P2 · asked 2026-11-29 · from "Admin → My Garage (builder, 2026-11-29)" · **open**

**Who reviews flags?**

Default used: `garage:review` goes to super admin, operations manager and support agent; `garage:manage` (catalogue and paper days) to super admin and catalogue manager. City managers get neither because vehicles have no city. Change by editing the role lists in `packages/shared/src/rbac.ts` and running `pnpm db:seed`.

### Q-GAR-7: Part names on flags use the catalogue's first row of that code

Info · asked 2026-11-29 · from "Admin → My Garage (builder, 2026-11-29)" · **open, possibly answered**

**Part names on flags use the catalogue's first row of that code.** If two segments name the same code differently, the flag row shows the first by sort order; the owner's own page is unaffected.

Default in use: none is written down.

### Q-GAR-8: Hindi unit word

Info · asked 2026-11-29 · from "Admin → My Garage (builder, 2026-11-29)" · **open, possibly answered**

**Hindi unit word.** The catalogue unit `mm` shows as "मिमी" in Hindi on the admin screen (the locale test wants Devanagari); other units keep Latin symbols with Hindi words (km, V).

Default in use: none is written down.

### Q-GAR-COST: Typical Raipur costs under "Next up"

Decision, P1 · asked 2026-11-29 · from "Admin → My Garage (builder, 2026-11-29)" · **open**

**Typical Raipur costs on "Next up".**

Default used: rough constants per vehicle type in `lib/garage/page-model.ts` (oil, service, tyres, battery, brakes, filter), shown as "a rough guide, not a quote" (the demo said "estimate from past bills", which we cannot back). Want them admin-editable, or filled from real bills?

### Q-GAR-FINE: The fine amounts on the paper date sheet

Decision, P1 · asked 2026-11-29 · from "Admin → My Garage (builder, 2026-11-29)" · **open**

**Fine amounts in the paper date sheet.**

Default used: the demo's figures (insurance 2,000; PUC 10,000; RC 5,000; licence 5,000) as constants. Confirm the wording and amounts with a legal check, and say if admin should edit them.

### Q-GAR-MILE: Milestones tab

Info · asked 2026-11-29 · from "Admin → My Garage (builder, 2026-11-29)" · **open, possibly answered**

**Milestones tab.** The demo's log had a Milestones tab; the API has no milestone records, so the tabs are All / MechDost jobs / Logged by you. Milestone confetti still fires when the odometer crosses a 5,000 km (10,000 km for cars) mark.

Default in use: none is written down.

### Q-STMT-1: Statement timeout on the API database pool

Decision, P2 · asked 2026-11-29 · from "Sign-in hiccups and the garage list (builder G3, 2026-11-29)" · **open, possibly answered**

**Statement timeout on the API database pool.** The API stops a request at 10 s but the query behind it keeps running on the database. A `statement_timeout` of about 8 s on every API connection would stop that, but the Supabase transaction pooler may reject it as a startup parameter, and I cannot test against the real pooler.

Default used meanwhile: none (the 10 s request timeout stays; the garage list is now about a dozen queries). To decide: try `SET statement_timeout` per transaction on a staging connection, or pass it through the pooler username options.

### Q-PIN-2: Terms of the boundary file

Decision, P2 · asked 2026-11-29 · **open**

**Terms of the boundary file.** The data is Department of Posts, GODL-India (commercial use allowed with attribution); we copied it from the BharatViz mirror (geo.bharatviz.org), which states no data licence of its own. Attribution is stored on every row.

Default used: ship with the attribution. Say if you want it re-sourced from data.gov.in when that is back.

### Q-GARAGE-AI-3: Send the message draft from the app?

Decision, P2 · asked 2026-11-29 · **open**

Message draft sending: today the workshop copies the text. To send from the app we need either a Meta-approved WhatsApp utility template with fixed slots (the model's reword is then limited to the slots) or an in-app notice; which channels and who pays?

Default: copy only.

### Q-GARAGE-AI-4: Quote check wording for workshops

Decision, P2 · asked 2026-11-29 · **open**

Quote check wording for workshops: counsel review of the `garageAiTools` quote texts (en/hi) before the switch is on; and whether to show the check for quotes from MechDost workshops (a conflict of interest on our own marketplace).

Default: switch off.

### Q-GARAGE-AI-5: Labour versus parts in the quote check

Decision, P2 · asked 2026-11-29 · **open**

Labour versus parts in the quote check. The research compares labour with labour and parts with parts, but `estimate_items` has no kind column, so the usual range is per service key as quoted. Options: add a `kind` (labour / part) to the workshop's estimate lines (migration + workshop form + admin), or infer it from the service key list. Also queued with it: comparing a read paper's registration with the garage vehicle's (needs the vehicle's registration last 4 in the AI facts).

Default: per service key, no mismatch check.

### Q-GARAGE-AI-6: Poppler isolation

Decision, P1 before the quote check is switched on · asked 2026-11-29 · **open**

Poppler isolation. The PDF reader runs in the API container (non-root, read-only, 400 MB address-space cap, no shell). Firebase's admin key is mounted into that container, so a poppler code-execution bug could read it. Option: a separate small `pdf-reader` container with no mounts and no network that the API calls over the internal network. Also: run `test/garage-ai-pdf-reader.test.ts` once on a machine with poppler (skipped on this PC).

Default: feature stays off; reader in the API container.

### Q-GAR-AISTATUS: The Ask tab needs an on/off status

Info, before AI switch-on · asked 2026-11-29 · from "My Garage fix batch (2026-11-29 night)" · **open, possibly answered**

The web has no AI on/off status call; the Ask tab stays hidden until one is wired.

Default in use: none is written down.

### Q-PRF-1: Show "helped N mechanics this week" on the public profile?

Decision, P2 · asked 2026-11-28 · **open**

Public member profile: show the "helped N mechanics this week" line (today only on the
member's own card)? Needs one extra count on the profile API.

Default: not shown.

### Q-NTC-1: Notices in the language of the page?

Decision, P2 · asked 2026-11-28 · **open**

Notices are written in the account's language when they are created, so a member whose
account is English sees English notices on the Hindi site (LV-5). Render them in the page language instead (needs the
notice key + params stored, a small migration)?

Default: keep as today.

### Q-DCP18: Customer order page: show the selling shop's name, or never the shop (MechDost only)?

Decision, P3 · asked 2026-11-28 · **open, possibly answered**

Customer order page: show the selling shop's name, or never the shop (MechDost only)?
The API returns the seller, the screen does not show it.

Default: not shown.

### Q-DA2: Reroute to another shop after a shop declines a switch to its own delivery?

Decision · P2 · asked 2026-11-27 · **open**

**Reroute to another shop after a shop declines a switch to its own delivery?**

Default: not built; staff cancel with a refund or assign an agent.

Needed for: Delivery agents

Default in use: Not built

### Q-DA4: Customer unreachable on the first attempt, then returned without a retry: whose fault?

Decision · P2 · asked 2026-11-27 · **open**

**Customer unreachable on the first attempt, then returned without a retry: whose fault?**

Default as built: not the customer's fault, full refund (parts only applies after two unreachable attempts or a refusal).

Needed for: Delivery agents

Default in use: As built

### Q-SIM-3: Keep the preview-testers list after the run?

Asked 2026-11-27 · from "Ustaad QA simulation (2026-11-27, plan `docs/qa/ustaad-simulation-plan-2026-11-27.md`)" · **open, possibly answered**

after the run, leave the preview-testers list in place (for real beta mechanics later) or empty it?

Default: the 9 test accounts stay listed until the founder decides; the QA sign-in bypass is removed regardless.

### Q-SIM-4: Build the four missing member screens before opening the network?

Asked 2026-11-27 · from "Ustaad QA simulation (2026-11-27, plan `docs/qa/ustaad-simulation-plan-2026-11-27.md`)" · **open, partly answered**

build the four P0 member screens the plan found missing (give vouches, workshop owner's "Confirm your
mechanics", `/ustaad/me/verify`, employer's applicants list) before opening the network?

Default: yes, next build.
_Update 2026-11-27 (QA batch A):_ the employer's applicants list is built (job page); the vouch and verification
notices now open Me. Still open: give/decline a vouch screen, "Confirm your mechanics", a verification detail page.

Answered so far: The applicants list is built; the vouch and "Confirm your mechanics" screens are not mentioned again.

### Q-SIM-5 (2026-11-27, action): Verify account 08's e-mail so that it can decide the appeal

action, agent F 2026-11-27 · asked 2026-11-27 · from "Ustaad QA simulation (2026-11-27, plan `docs/qa/ustaad-simulation-plan-2026-11-27.md`)" · **open, possibly answered**

please click account 08's "Verify your email" message (sent 12:41 IST to the test inbox), then 08 signs out and in again; until then 08 (new community manager) gets "Verify your phone and email first" and cannot decide 02's ban appeal (UPHOLD planned). Also check the 9 run emails listed in D:/mechdost-qa/ustaad-sim-2026-11-27/logs/F-notifications.md.

Default meanwhile: appeal stays undecided; 02 banned to 27 Dec.

### Q-SIM-5 (2026-11-27, content): Who fills the word lists before launch?

2026-11-27, Content, P1 · asked 2026-11-27 · from "Ustaad QA simulation (2026-11-27, plan `docs/qa/ustaad-simulation-plan-2026-11-27.md`)" · **open, possibly answered**

the slur / banned-words, personal-details and blocked-sites lists are empty on
live (SIM-G18). Who supplies and reviews the en / hi / Hinglish list before launch?

Default: staff fill them per
`docs/runbooks/ustaad.md` § "Word lists before launch" after the founder and counsel approve the slur list.

### Q-COD-2: Cash on delivery: do bulk quotes need approval too?

Decision, P2 · asked 2026-11-27 · from "Q-COD-1 … 5: cash on delivery only on request (founder ruling 2026-11-26)" · **open**

**bulk quote orders.** Staff negotiate each quote with the customer, so a quote accepted
cash on delivery is **not** gated by COD eligibility (its own `quotes.cod_cap_paise` still applies; PIN rule and
blocks too). Option: require eligibility for quotes as well.

**Default meanwhile:** quotes exempt.

### Q-COD-3: Cash on delivery: the default in the demo

Decision, P3 · asked 2026-11-27 · from "Q-COD-1 … 5: cash on delivery only on request (founder ruling 2026-11-26)" · **open**

**demo store default.** The browser demo has no online payment, so its "every customer"
switch starts **on** (otherwise no demo checkout could finish); everything else mirrors production and Admin →
Customers → COD requests switches it off.

**Default meanwhile:** as built.

### Q-COD-4: Cash on delivery: from which network level?

Decision, P3 · asked 2026-11-27 · from "Q-COD-1 … 5: cash on delivery only on request (founder ruling 2026-11-26)" · **open**

**Ustaad level for the perk.** Any verified, active Ustaad level counts (Naya and up; not
Chhotu, not restricted, not with frozen perks). The admin can raise it per city
(`checkout.cod_ustaad_min_level`: 0 Naya … 3 Master).

**Default meanwhile:** 0.

### Q-COD-5: Screenshots of cash on delivery by approval

Check, P2 · asked 2026-11-27 · from "Q-COD-1 … 5: cash on delivery only on request (founder ruling 2026-11-26)" · **open, possibly answered**

**screenshots.** Checkout (COD not available, request panel), Account → Payments (390 px,
light and Hindi) and Admin → Customers → COD requests (1440 px) are in the agent report.

**Default meanwhile:** as
built.

### Q-DA5: Delivery agents: whom does the Help button call?

2026-11-27 · asked 2026-11-27 · **open**

**Delivery agent help number.** Should agents' **Help** button call a per-city number staff can
edit (like roadside SOS), or the company support line?

**Default meanwhile:** company support line (7978776551).

### Q-DLV-W1: A delivery help number per city?

2026-11-27, delivery web, Input · asked 2026-11-27 · **open**

the Help button in the agent portal calls the company support
number. Should each city have its own delivery help number (admin-editable, like roadside's SOS number)?

**Default meanwhile:** the support number.

### Q-DLV-W2: When do customers see the agent's first name?

2026-11-27, delivery web, Decision · asked 2026-11-27 · **open**

customers see the agent's first name in the delivery block.
Should the first name show before pickup ("Sunil will pick up your order") or only after?

**Default meanwhile:** from
acceptance, as the contract's stages allow.

### Q-DLV-W3: Should finance record the manual payouts?

2026-11-27, delivery web, Decision · asked 2026-11-27 · **open**

manual payouts are recorded by staff with
`delivery_agents:manage`. Should finance (role `finance`) record them instead, with ops only reading?

**Default meanwhile:** whoever the backend's payout routes allow (the screen hides nothing by role).

### Q-STT-2: Search over the typed summaries?

Decision, P3 · asked 2026-11-27 · from "Voice and video text alternatives (2026-11-27 night, spec 23 § 10b)" · **open**

**search over summaries.** Discover searches people and tags only; there is no post or
question text search to add the summaries to. Build a content search (posts, questions, summaries; Postgres FTS
en + hi) as its own item?

**Default meanwhile:** summaries are stored and screened, not searched.

### Q-STT-3: A refused summary costs a video upload

Decision, P3 · asked 2026-11-27 · from "Voice and video text alternatives (2026-11-27 night, spec 23 § 10b)" · **open**

**a blocked summary costs a video upload.** The summary/captions are fixed when the upload
is declared but screened when the post is created, so a refused summary (e.g. a phone number) means uploading the
video again, which counts against `media.videos_per_day` (3). Options: screen the text at declaration too (refuse
before upload), or add an owner-only edit route that re-screens.

**Default meanwhile:** as built (screened at create).

### Q-QB-3: Moderation e-mails when transactional e-mail is off

Asked 2026-11-27 · from "Ustaad / Mechanic Network member batch B (builder, 2026-11-27 night; spec 23 § 21i)" · **open**

Moderation emails are skipped when a member switched transactional email off (the notifications skill
says transactional is always on).

Default: skip (the bell still carries it).

### QSV3: Does showing a customer their own savings need the personalisation consent?

Decision · P1 · asked 2026-11-26 · **open**

**Does showing a customer their own savings need the personalisation consent?** Your 2026-11-26 ruling said personal data only with that consent; the build treats savings on their own orders like order history.

Needed for: Savings card, order block

Default in use: Shown without consent

### QSV1: Monthly "Your savings" recap: approve the wording and pick the channels

Decision · P2 · asked 2026-11-26 · **open**

**Monthly “Your savings” recap (WhatsApp / email): approve the wording (en + hi) below the table and pick the channel(s).** Only with the marketing consent for that channel, only when the month's saving is above ₹0.

Needed for: Personalisation phase 4 recap

Default in use: Not built; nothing is sent

The wording to approve (Draft: monthly “Your savings” recap (QSV1, 2026-11-26) — not sent):

- **Who and when:** customers with the marketing consent for the channel (DPDP), whose saving that month is above ₹0;
  once a month (1st, 10:00 IST); counts toward `notifications.promo_per_week`. A marketing WhatsApp template needs Meta
  approval first.
- **Email subject:** “Your MechDost savings for {month}” / “{month} में MechDost पर आपकी बचत”.
- **Body (email and WhatsApp), English:** “Hi {name}, in {month} you saved {amount} vs the maker's printed MRP on
  {orders} delivered orders with MechDost ({mrp} below MRP, {coupon} coupons, {coins} Coins, {delivery} free delivery).
  This year so far: {yearAmount}. See your savings: {link}. Reply STOP to stop these messages.”
- **Hindi:** “नमस्ते {name}, {month} में आपने MechDost पर {orders} डिलीवर हुए ऑर्डर पर निर्माता के छपे MRP की तुलना में
  {amount} बचाए। इस साल अब तक: {yearAmount}। अपनी बचत देखें: {link}। ये संदेश बंद करने के लिए STOP लिखें।”
- Figures come from `GET /v1/me/savings?period=month|year` (the same ledger as the account card).

### QSV2: Back-fill “Your savings” for orders delivered before migration 0101?

Decision · P3 · asked 2026-11-26 · **open**

**Back-fill “Your savings” for orders delivered before migration 0101?** They have no MRP snapshot, so only coupon and Coins parts would count.

Needed for: This year's account card

Default in use: Not run

### Q-QA13: the demo checkout says "You will see them at checkout" on the checkout page (2026-11-26, default: leave as is)

Asked 2026-11-26 · **open**

Q196 (2026-11-16) removed the city free-delivery amount from the cart and from the checkout when there is no server quote, so the demo checkout shows a ₹49 delivery fee with the line "Delivery charges depend on your PIN code. You will see them at checkout." — the second sentence is odd on the checkout itself. The live site (real API) shows the per-shop line "Free delivery on this part of your order at ₹… or more" instead. The test qa-regressions QA 13 now follows Q196 (commit f4297131). Options: (a) leave it (demo only), (b) a checkout-only line without the second sentence, (c) bring back the city amount in the demo.

**Default meanwhile: (a).**

### Q-U1: Cloudflare R2 for Ustaad media (Input, P1, default: Supabase Storage)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open, possibly answered**

Create a Cloudflare account and an R2 setup: three private buckets (`ustaad-quarantine`, `ustaad-media`,
`ustaad-docs`, plus `ustaad-evidence` for legal holds), an API token with object read/write on them, and optionally a
custom domain for media and a separate one for documents. Send the account id, access key id and secret (as server
env values, never in chat logs that are kept). Free tier: 10 GB-month storage, zero egress; at the phone's target size (~25 MB per 180 s video) that is roughly 400 videos, but only about 66 at the 150 MB hard cap, so the budget setting and the purge jobs matter.

Default meanwhile: Supabase Storage through the same adapter, clamped to the project's real per-file limit (50 MB on the free plan, so long videos wait for R2) and its total storage.

### Q-U7: smart-correction word list and residual masking risk (Decision, P2, default: as built)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

1. The built-in Hinglish misspelling list lives in code (admin rows override it, but cannot switch a built-in off).
   Seed it into `ustaad_word_lists` so Admin → Ustaad can edit every entry? Default: yes, in workstream G1.
2. Before the LLM is switched on (Q-U3): a phone number disguised as tyre sizes or rupee amounts split by words can
   still reach the LLM provider. Tighten the tyre pattern (sizes from a real list) before go-live? Default: yes.

### Q-U4: Grievance Officer (Input, P0 before launch, default: company support number + grievance mailbox)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

The IT Rules need a named Grievance Officer with published contact (name, designation, e-mail, phone, address) and a
24×7 contact for takedown orders (3 h clock) and intimate-imagery complaints (2 h clock). Who is it, and who is on the
rota?

Default meanwhile: Shourya Integrated Services Pvt Ltd support (7978776551) and a `grievance@` mailbox, staff on
call.

Update 2026-11-26 (workstream A): the privacy and terms pages now show a Grievance Officer card that reads "To be
announced" with the support line and support@mechdost.com until Admin → Settings → Company details is filled. If a
`policy.privacy` version was published in the admin before, it overrides the built-in text: republish it from "Start
from the current text" so the Ustaad sections appear.

### Q-U5: confirm request-only messages for everyone (Confirm, P2, ruled: yes, for every member)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

The research suggested request-only messages for women members. No gender is ever collected, so the safe version is
a per-member switch. Ruled with the security review (SR-33): request-only is the default for **every** member and the phone is hidden. Please only confirm; members can change it for themselves and admin can change the default.

### Q-U6: image-safety classifier, CSAM hash list, link checks (Input + Decision, P1, default: pre-moderation)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

To screen images and video posters before publishing (nudity and child-safety), we need a classifier provider and,
for child sexual abuse material, access to a hash list (for example through an industry programme; counsel to
advise). A Google Web Risk / Safe Browsing key would let us check links.

Default meanwhile: the first 3 media posts of
every account and all media and PDFs from accounts younger than 30 days are held for a community manager; links from
accounts younger than 7 days are refused; an admin domain deny list applies.

### Q-UB1: Ustaad identity, round 3 open points (Decision + Input, P2, defaults as built 2026-11-26)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

1. **New-device sign-in on Pakka+ (SR-2).** The freeze runs on a phone, email or password change. There is no device
   record (the `sessions` table is never written), so "new device → re-OTP" is not built. Default: no device signal;
   a password sign-in of a Pakka+ member is not asked for an extra phone code. Option: record a device id at sign-in
   and ask for a phone code on a new one for Pakka+ members (like staff).
2. **Garage owner link delivery.** The member never sees the owner's link; staff issue it in Admin and call the owner
   (the API shows staff the owner's number once, audited). Default: staff call until a WhatsApp/SMS template
   "confirm a mechanic" is approved. Please confirm staff may see the owner's number for this call (it is the
   member's evidence, not a customer's number).
3. **Shop photo for owners not on MechDost (SR-6).** Built: GSTIN/Udyam + the owner's position at the shop within
   200 m of the member's garage pin. Not built: the shop photo (needs a public upload path for a signed-out owner).
   Default: no photo; staff final approval stays.
4. **Reserved names.** Seeded: MechDost (Latin and Devanagari), staff role words, "Ustaad Network/Official/Team",
   "Shourya Integrated". A staff member's own full name is refused for members. Add any partner brands or names in
   Admin › Network settings › reserved names (API ready; the screen comes with G2).

### Q-UC1 to Q-UC7: questions for counsel (Authorization/Input, P0 before launch)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

Defaults meanwhile: build to the strictest reading; nothing goes live before counsel has seen these.

1. **Q-UC1** DPDP s.9 children's duties with no age check: what counts as "knowledge" that a user is a minor, and is
   restricted mode on a report enough? (Security review L11.)
2. **Q-UC2** CSAM evidence retention: how long and where to keep reported material and its records for police
   (POCSO s.19/20, Rules 2020 Rule 11) without breaching the storage offence; voluntary NCMEC-type reporting.
3. **Q-UC3** Scope and dates of the 3 h and 2 h takedown clocks (Oct 2025 and Feb 2026 amendments; which notices they
   cover; 36 h removal grievances).
4. **Q-UC4** Code on Wages commencement and what job posts must show (minimum wage note, no gender/age filters).
5. **Q-UC5** The Kerala High Court 2026 view on intermediary defamation liability and what it means for reviews of
   named garages.
6. **Q-UC6** LLM processor outside India for smart correction (and the processor register); s.194R treatment of Coins
   or prizes above ₹20,000 a year.
7. **Q-UC7** May the Terms of Use carry an "I am an adult working mechanic" self-declaration line without breaking the
   founder's no-age-check ruling? (Not added until counsel and the founder agree.)

### Q-U-G1a: default lists for the network admin (Decision, P2, default: empty lists, staff fill them)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open, possibly answered**

Admin → Network settings has the lists (level rules, badges, hashtags, protected words, scam phrases, banned words,
tutorial cards, coach-marks) but only report reasons and the launch cities come pre-filled by the migrations. Should
the spec's defaults (founder's level rules § 9.2, the five seed hashtags, the ten protected words, six scam phrases,
the six tutorial cards and six coach-marks in en + hi) be added by a seed so the network opens ready? Default
meanwhile: empty lists with "Add the first one"; the levels engine (workstream B) and smart correction (F) treat an
empty list as "no rule".

### Q-U-G1b: a promotions screen for marketing (Decision, P3, default: super admin uses the Promotions section)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

Marketing holds `ustaad:promotions` and the API lets them create and schedule promotions, but the Network settings
page needs `ustaad:read` or `ustaad:settings`, so a marketing account sees "cannot see or change this". Should
marketing get the Promotions list alone (a small page in the same group)?

Default meanwhile: the super admin runs
promotions from Network settings → Promotions.

### Q-U-CE1: Photos on questions in Ustaad Ask

2026-11-26, Ustaad Ask · asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

questions cannot carry photos yet (no field or table). Build
`ustaad_question_media` / `ustaad_answer_media` and a `photoMediaIds` field?

**Default meanwhile:** voice and text only;
the photo picker is built and used for the signboard.

### Q-U-CE3: Posting a job for a MechDost workshop

2026-11-26, Ustaad Jobs · asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

posting for a MechDost workshop needs the poster's workshops (ids) in the web;
**default meanwhile:** the form posts as a verified trade account (`USTAAD_EMPLOYER_REQUIRED` otherwise).

### Q-U-CE4: Changing "shop or garage" and "home or roadside" later

2026-11-26, Pin my garage · asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

changing "shop or garage" / "home or roadside" needs `PATCH /ustaad/me` (B).

**Default meanwhile:** shown read-only ("Chosen when you joined").

### Q-U-CE5: Video sizes in Learn, and names for the areas on the map

2026-11-26, Learn and area map · asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

add the video size (bytes) to the Learn view and names (en + hi) for
zone cells?

**Default meanwhile:** duration only; areas numbered "Area 1…".

### Q-U-CE6: Let members read the network's limits

2026-11-26, Ustaad settings on the web · asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

the composers use the defaults for `qa.voice_max_s` (90 s) and
`loc.gps_max_m` (100 m) because members cannot read network settings. Add a small member-readable settings answer
(limits only) to `GET /ustaad/me`?

**Default meanwhile:** the defaults in code; the API enforces the real values.

### Q-U-CE7: Captions for the hosted training videos

2026-11-26, Learn captions · asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

hosted training videos have no caption field. Add `captions_en/hi` (WebVTT
media ids) to learning resources?

**Default meanwhile:** videos play without captions (MechDost training carries its
words on screen).

### Q-U-D2a: "Top this week" posts in Discover (Decision, P3, default: Discover only, never a feed tab)

Asked 2026-11-26 · from "Ustaad Network (spec 23, 2026-11-26)" · **open**

Spec 23 § 9.5 says the feed has no trending tab. Workstream D2 built a read-only "Top this week" list (most saved and
liked member posts in the member's city over 7 days, `GET /ustaad/discover/top-posts`) for the Discover screen. Keep it
in Discover, drop it, or rank it by saves only (helpfulness) instead of saves and likes?

Default meanwhile: Discover
only, saves × 2 + likes, never in the feed.

### Q-U-DW1: Videos over 16 MB

Decision, P2 · asked 2026-11-26 · from "Q-U-DW1 … DW4: Ustaad feed web screens (workstream D web, 2026-11-26)" · **open**

**videos over 16 MB.** The composer uploads with one signed PUT (≤ 16 MB); the resumable
`/ustaad/media/{id}/parts` path (up to 150 MB, SR-15) has no web client yet.

**Default meanwhile:** "This file is too
big" for larger videos; short clips only.

### Q-U-DW2: "Hide this post" for other people's posts

Decision, P3 · asked 2026-11-26 · from "Q-U-DW1 … DW4: Ustaad feed web screens (workstream D web, 2026-11-26)" · **open**

**"Hide this post" for other people's posts.** The API has no per-member hide (only the
author's own delete).

**Default meanwhile:** ⋯ › Hide removes the card from the screen the member is on (it can come
back on the next load); Mute and Block are the lasting choices. Add `POST /ustaad/posts/{id}/hide` (a row per member)?

### Q-U-DW3: Audit fixtures for the feed screens

Task, P3 · asked 2026-11-26 · from "Q-U-DW1 … DW4: Ustaad feed web screens (workstream D web, 2026-11-26)" · **open**

**state-audit fixtures for the D screens.** Rows `API-USTAAD-FEED`, `-POST-SHEETS`, `-CREATE`,
`-STORY-VIEWER`, `-TAG-SAVED`, `-PROFILE`, `-TEASER` are in the model; their real-API fixtures are owed.

Default in use: none is written down.

### Q-U-DW4: Where the feed's promotion sits

Decision, P3 · asked 2026-11-26 · from "Q-U-DW1 … DW4: Ustaad feed web screens (workstream D web, 2026-11-26)" · **open**

**where the feed's promotion sits.** `promo.every_n` is not readable by members. **Default
meanwhile:** one promotion after the third post of the first page (the server still applies caps, first day and
restricted-mode rules).

### Q-U-DM1: a member-by-handle route for "Message" links (Decision for the lead, P2, default: resolve through Discover search)

Asked 2026-11-26 · **open**

The messages screen opens a request form from `/ustaad/messages?to=<handle>` (Discover, My network and the profile
link there). No API route looks a member up by handle, so the web resolves it through the typed Discover search (exact
handle only). Limits: only members in my city are found, and each lookup spends the daily profile budget. Add
`GET /ustaad/members/by-handle/{handle}` (member card + relationship, 404 when blocked) and swap the one function in
`apps/web/src/lib/ustaad/messages-api.ts`?

Default meanwhile: the Discover workaround.

### Q-U-C1: A daily completion limit of its own for training videos?

2026-11-26, Ustaad Learn · asked 2026-11-26 · **open**

should hosted training videos have their own daily completion limit, separate
from "Lessons a member can mark done a day" (`learn.self_mark_daily_cap`, default 5)?

**Default meanwhile:** one
shared limit for both (videos are also wall-clock checked, so a jump to the end never counts).

### Q-UF1: Keep the server logs for 180 days (CERT-In)

2026-11-26, Ustaad F3, Input + Authorization, P1 before launch · asked 2026-11-26 · **open**

CERT-In asks for ICT logs kept 180 days
in India. Today the Docker containers on the AWS server use the default `json-file` logs, which are lost when a
container is recreated. Choose: (a) Docker `log-opts` with enough rotation on the server disk, or (b) ship logs to
CloudWatch Logs in Mumbai with 180-day retention (small monthly cost).

**Default meanwhile:** nothing changes on the
server (an outward change waits for you); `audit_log`, `ustaad_events` and moderation actions in Postgres stay the
durable record. Runbook `docs/runbooks/ustaad.md` § 8.

### Q-UG2: Moderation console: unbans, removed files on appeal, member codes

Asked 2026-11-26 · **open**

**Q-UG2 (2026-11-26, Ustaad G2 console, Decision, P2, defaults as built):**
(a) **Unban:** lifting a ban of `mod.four_eyes_from_ban_days` or more (or permanent) needs a second staff member, and
nobody who proposed, confirmed or decided it may lift it (lead's security review); shorter bans and restrictions are
lifted by one staff member who took no part. Keep? (b) **Removed files on appeal:** a removed item's files move to the
evidence vault, which the console never shows (two-person ops step), so an appeal is decided on the text and history
only. Should a reviewer see removed (not POCSO, not legal-hold) files, blurred and audited? Default: no. (c) **Member
code:** members have no public code today; staff search by handle only. Add a code (like `UM-…`) to the ID card and
search? Default: handle only.

### Q-UF2: Can a removed job come back after an appeal?

2026-11-26, Ustaad F2, Decision, P2 · asked 2026-11-26 · **open**

should a removed job be restorable on an overturned appeal? Spec
§ 7.7 makes `removed` terminal for jobs.

**Default meanwhile:** no; the appeal overturns the strikes and sanctions
only, and the employer posts the job again.

### Q-U-D1: Must every post carry a hashtag?

2026-11-26, Ustaad feed · asked 2026-11-26 · **open**

must every post carry at least one hashtag? The spec says "≤ 5, at least 1
curated". Members can only pick curated tags, so today a post may have none; the composer suggests one from the
vehicle.

**Default meanwhile:** tags optional (a mandatory tag would also block posting until the admin seeds tags).

### Q-U-JS1: the Ustaad pages' JavaScript limit (2026-11-26, default: per-route ceilings at the measured size)

Asked 2026-11-26 · **open**

Spec 23 § 17 sets 150 KB (gzip, first load) for the Ustaad pages. Measured: React + Next.js + the site's shared frame
(header, consent banner, assistant, sign-in state) are about 160 KB on every page before any Ustaad code, so 150 KB
cannot be met as the site is built. Options: (a) give the Ustaad Network its own root layout (a structural move of
every storefront route into a route group; the network then loads without the shop header), (b) slim the whole
site's shared frame, (c) accept a higher limit for Ustaad pages (for example 185 KB) with per-route ceilings so they
cannot grow.

Default meanwhile: (c), each Ustaad route capped at its measured size + 1 KB in `measure-js`, and the
storefront keeps its 180 KB budget. Recommended: (c) now; (a) only if field data shows slow phones struggle.

### Q-P23-1: Which orders count for a suggestion?

Decision, P3 · asked 2026-11-26 · from "Q-P23-1 … 3: shopping personalisation phases 2 and 3 (2026-11-26)" · **open**

**order attribution of suggestions.** Built: an order counts for a suggestion when the same
browser session clicked it and then placed an order holding that product (event join, no order table change).
Option: store the suggestion source on each order line (exact, needs the checkout and order tables).

Default: keep
the event join.

### Q-P23-2: Recently viewed is on for guests

Decision, P3 · asked 2026-11-26 · from "Q-P23-1 … 3: shopping personalisation phases 2 and 3 (2026-11-26)" · **open**

**recently viewed for guests is on by default (browser only).** Guests can Clear it on every
list; the device off switch is on the account page. Option: show the switch to guests too (next to Clear).

Default:
as built.

### Q-P23-3: Screenshots of recently viewed and similar options

Check, P2 · asked 2026-11-26 · from "Q-P23-1 … 3: shopping personalisation phases 2 and 3 (2026-11-26)" · **open, possibly answered**

**screenshots.** Recently viewed, Similar options and the fitting link at 390 px (light and
Hindi) are in the agent report; please confirm the look before it ships.

Default meanwhile: as built.

### Q-P23-4: A rate limit for the recently viewed cards

Check, P2, for the lead · asked 2026-11-26 · from "Q-P23-1 … 3: shopping personalisation phases 2 and 3 (2026-11-26)" · **open**

**`recentCards` server action has no rate limit of its own.** It is a public
POST (like the shop's `loadMoreCards`); it accepts at most 10 valid slugs and reads only the cached public catalogue
(60 s fetch cache), so it adds no API load, but nothing caps calls per IP at the web tier.

Default: as built; add a
Caddy/edge rate rule for server-action POSTs if abuse shows up.

### Q-USAGE-1: Confirm the free-plan numbers

2026-11-26, Usage & limits, Check · asked 2026-11-26 · **open**

confirm the free-plan numbers used as defaults (R2 10 GB, 1M
Class A, 10M Class B a month; Supabase 500 MB database, 1 GB storage; Resend 3,000 a month, 100 a day). If a plan
is paid, change the limit on Admin → Usage & limits.

**Default meanwhile:** those numbers (sources in
`docs/runbooks/monitoring.md`).

### Q-USAGE-2: Who may edit the usage limits and recipients?

2026-11-26, Usage & limits, Decision · asked 2026-11-26 · **open**

who may edit limits and recipients? Built: super admin only
(`settings:write`); operations managers read and press Check now; a city manager gets 404 like Admin → Errors.

**Default meanwhile:** as built.

### Q-USAGE-3: A Cloudflare token for exact R2 counts

2026-11-26, Usage & limits, Input, optional · asked 2026-11-26 · **open**

for exact R2 operation counts, create a Cloudflare API
token with Account Analytics: Read and set `CLOUDFLARE_ANALYTICS_TOKEN` (`deploy/set-env.sh`). **Default
meanwhile:** MechDost's own estimate, labelled "Estimated".

### Q232: HP and BPCL MAK drafts without a photo of their own

Decision · P1 · asked 2026-11-25 · **open**

**HP: 124 of 187 products and BPCL MAK: 9 of 85 are drafts because their only photo is a generic one** (the red HP drum, the blue and yellow MAK drum, 15 HP pages with no picture, 6 pack photos that belong to another product). Per your ruling a generic photo is never used. Do you want to supply real pack photos, or may a generic drum be used for now?

**Default meanwhile: they stay drafts (not shown to customers); the report lists each with its reason** (`docs/catalogue/hp-import-status.md`).

### Q-segments-2: who tags the general-category products? (2026-11-25, default: untagged until staff do it)

Asked 2026-11-25 · **open**

Greases, gear oils, coolants, filters, bearings, accessories and similar categories are not mapped to a segment on purpose; their products take a segment only from their vehicle types and otherwise stay untagged (they show in "All vehicles" only). Staff can tag them one by one in the product editor (Fit & specs, "Vehicle segments") or you can send a category-to-segment ruling to add to the mapping table.

### Q202: What is "Uptime"?

Input · P1 · asked 2026-11-22 · **open**

**What is "Uptime"?** (user 2026-11-22: "Fleets can lead to your Uptime concept" — no Uptime concept exists in the repo.) What should the fleet offer contain: guaranteed turnaround/SLA, a monthly subscription per vehicle, priority slots, pickup/drop, roadside help, one monthly bill?

Default meanwhile: "MechDost Uptime" fleet programme page (priority slots, maintenance reminders, pickup where available, one monthly GST statement, named contact) + a fleet enquiry form; copy editable by admin.

### Q203: Trade pricing for mechanics/garages: who sets it and who pays for it?

Decision · P1 · asked 2026-11-22 · **open, possibly answered**

**Trade pricing for mechanics/garages: who sets it and who pays for it?** Options: (a) each shop sets a trade price per product (admin-approved like price changes), shown to verified trade accounts; (b) MechDost sets a % off retail per category and funds it from its margin; (c) trade price only through bulk quotes. Ties to the open commission decision.

Default meanwhile: no trade prices shown; verified trade accounts are flagged so pricing can plug in.

### Q204: Who can get a trade account?

Decision · P2 · asked 2026-11-22 · **open, possibly answered**

**Who can get a trade account?** GSTIN required, or optional (many mechanics are not GST-registered)? How does admin verify (phone call, shop visit, GSTIN check)?

Default meanwhile: GSTIN optional; admin approves manually from the application queue.

### Q205: Fleet terms

Decision · P2 · asked 2026-11-22 · **open**

**Fleet terms:** monthly invoicing on credit, or pay per job? Minimum fleet size?

Default meanwhile: enquiry only; no credit; each job paid as today.

### Q206: Navigation label for the business paths

Decision · P3 · asked 2026-11-22 · **open**

**Navigation label for the business paths:** "For business" (default), "For mechanics & fleets", or separate links?

### Q207: Landing-page copy editable in Admin?

Decision · P2 · asked 2026-11-22 · **open**

**Landing-page copy editable in Admin?** The new `/business/garages` and `/business/fleets` pages (and the Uptime text) live in the locale files: Admin → Content has no general "page section" type yet, so changing that text needs a deploy (hard rule 8 wants admin control). Options: (a) build a "page blocks" content type (title + body + list items per page, en + hi, versioned) for these and future landing pages; (b) keep locale files for now.

Default meanwhile: (b); build (a) when you confirm the Uptime copy (Q202).

### Q208: Which shops stock the real catalogue, at what price to the shop?

Decision · P1 · asked 2026-11-22 · **open, possibly answered**

**Which shops stock the real catalogue, at what price to the shop?** A product is sellable at a PIN only when a shop covering it has stock and an approved price at or below the customer price (today: the MRP). Until then it shows the MRP with "price on request".

Default meanwhile: no shop offers are created by us (we never invent the price paid to a shop); shops add them in their portal, or you send a stock list.

### Q209: The 1,154 products with only a "representative" picture

Decision · P2 · asked 2026-11-22 · **open**

**The 1,154 products with only a "representative" picture** (a similar product, not the item) in `Desktop/autoparts/catalogue-v2` are not imported. Import them with a "Representative image" label, or wait for real photos?

Default: wait.

### Q210: HSN codes and GST rates

Check · P2 · asked 2026-11-22 · **open**

**HSN codes and GST rates** for the imported sections use defaults (lubricants 2710, batteries 8507, polishes 3405, cleaners 3402, paints 3208, aerosols/greases 3403, tyres 4011, filters 8421; all 18 %, tyres 28 %→ check). Your CA should confirm; each is editable per product in Admin.

### Q211: Remove the old demo/seed products

Decision · P2 · asked 2026-11-22 · **open**

**Remove the old demo/seed products** from the live database now that the real catalogue is in?

Default: keep them until you say (removing is not reversible).

### Q212: Photo rights

Check · P2 · asked 2026-11-22 · **open**

**Photo rights:** most catalogue photos come from maker websites, some from Flipkart/Amazon/IndiaMART listings (the source is stored per photo, admin-only). Fine to use, or should marketplace-sourced photos be replaced?

Default: use them, source kept.

### Q214: Server facts for the cold-render incident (spec 16, 2026-11-22)

Check · P1 · asked 2026-11-22 · **open, possibly answered**

**Server facts for the cold-render incident (spec 16, 2026-11-22).** From outside, everything is fast at idle (cold page 0.2 to 0.4 s, API 0.11 to 0.37 s, DB query 4 ms), so the 6 to 36 s you saw must be server load or a cold start. On the AWS server please run once during a slow moment: `docker stats --no-stream`, `free -m`, `nproc`, the instance type (CPU-credit balance if burstable, e.g. t3/t2), and `docker compose logs --since 10m web | tail -50`.

Default meanwhile: the deploy now warms the page cache and the API keeps its database connections open.

### Q220: Privacy banner on desktop covers the product page's buy button on a first visit

Decision · P2 · asked 2026-11-22 · **open**

**Privacy banner on desktop covers the product page's buy button on a first visit** (live audit 2026-11-22 item 10, 1280x800). The page already reserves room for it (end-of-page padding, scroll padding, assistant button and compare tray step aside), but a floating card at the bottom right can sit over the button until a choice is made. Options: (a) keep as is; (b) a slim full-width bar on desktop (about 64 px); (c) bottom left on pages with a right-hand buy panel.

Default: (a), nothing changed without a visual check.

### Q222: Make the coverage name (Chhattisgarh) admin-editable

Decision · P3 · asked 2026-11-22 · **open**

**Make the coverage name (Chhattisgarh) admin-editable.** Today it comes from `site.defaultRegion` and the `regions` locale file, so changing it needs a deploy; the hero, announcement and trust lines are already admin-editable.

Default meanwhile: Chhattisgarh everywhere, no setting. Option: a `site.region` setting (en + hi) in Admin -> Settings, per state later.

### Q199: SEO next step: city landing pages?

Decision · P1 · asked 2026-11-17 · **open**

**SEO next step: city landing pages?** The competitor study (2026-11-17, `docs/runbooks/seo.md` § 5) shows local searches ("car service Raipur", "battery price Raipur") are won by city pages: `/raipur`, `/raipur/car-service`, `/raipur/bike-service`, `/raipur/battery-replacement` (+ Hindi), each with real workshops/products, a live price table and city FAQs. They need a city route segment (spec 15) and real inventory (thin pages get demoted). Options: (a) build them now on the API data; (b) after the real-data launch (Q89); (c) not yet.

**Default meanwhile: (b) — build right after the launch switch, starting with car service, bike service and batteries.**

### Q201: Google Search Console + Business Profile (you)

Input · P1 · asked 2026-11-17 · **open, partly answered**

**Google Search Console + Business Profile (you):** verify the `mechdost.com` Domain property with the DNS TXT record at Hostinger, submit `sitemap.xml`, request indexing for the main pages, add a backup owner; optionally Bing import and a Google Business Profile. Steps: `docs/runbooks/seo.md` § 3.

**Default meanwhile: the site is crawlable and the sitemap is live after the deploy; Google finds it on its own, only more slowly.**

Answered so far: The domain is verified in Search Console (progress 2026-11-17); the Business Profile is open.

### Q178: Shop earnings figure

Decision · P2 · asked 2026-11-16 · **open**

**Shop earnings figure.** The new staff and earnings view shows the payout ledger (MechDost Coins and coupon discounts owed to the shop on delivered orders), because that is the only money MechDost owes shops today. Should it also show the shop's sales (delivered order value minus fees) once weekly payouts (Q11) are designed?

Needed for: Owners may read "earnings" as sales

Default in use: Ledger only; the screen says what the figure is

### Q190: PDF files in the quote chat

Decision · P2 · asked 2026-11-16 · **open**

**PDF files in the quote chat.** You asked for images and PDF. The upload rule (spec 13) refuses PDF everywhere, because a PDF can carry active content. Options: (a) images only (built), (b) PDF stored as-is, served only as a download with `nosniff`, scanned size and magic bytes only, (c) PDF through a scanner service.

Default meanwhile: **(a) images only**; a customer who has a PDF sends a photo or a screenshot of it.

### Q191: An online-paid quote order nobody paid

Decision · P2 · asked 2026-11-16 · **open**

**An online-paid quote order nobody paid.** The order is held for the payment window (setting `checkout.online_payment_minutes`, default 30), then released by the worker; the quote stays `accepted` and the customer must write to MechDost for a new price confirmation. Option: put the quote back to `negotiating` (so the same offer can be accepted again) when the unpaid order expires.

Default meanwhile: **stays accepted**, no second order for the same offer (one order per quote is a hard constraint).

### Q192: Photos need a short message

Decision · P3 · asked 2026-11-16 · **open**

**Photos need a short message.** A photo message must carry text (1 to 1000 characters), like support tickets, so every message stays readable in the email and WhatsApp notices. Option: allow a photo-only message with an automatic caption.

Default meanwhile: **text required**.

### Q197: Customer self-cancel for cash on delivery

Decision · P2 · asked 2026-11-16 · **open**

**Customer self-cancel for cash on delivery** (QA pass 3 bug 9). Spec 05 and Q25 (user 2026-11-13) keep `orders.customer_self_cancel_cod` and `..._online` **off**, so customers cancel through support. Nothing was flipped. The order page now says why there is no cancel button and links to support. If you want COD orders to be cancellable by the customer until the shop packs them, switch the setting on in Admin → Settings → Orders (it is yours), or tell me to change the default in `packages/shared/src/settings.ts`.

Default meanwhile: off.

### Q103: Web push needs the Firebase VAPID key and Sender ID

Input · P1 · asked 2026-11-15 · **open**

Web push needs the Firebase **Web Push certificate (VAPID key)**: Firebase console → Project settings → Cloud Messaging → Web configuration → Generate key pair; send the public key, and the **Sender ID** from the same page (the web SDK needs both). Then set the repository variables `NEXT_PUBLIC_FIREBASE_VAPID_KEY` and `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` and redeploy (steps in `docs/runbooks/push.md`).

Default meanwhile: push is built and switched off until the key is set (`NEXT_PUBLIC_FIREBASE_VAPID_KEY`); the in-app bell works without it.

### Q107: Razorpay webhook: add the two refund events

Input · P1 · asked 2026-11-15 · **open**

**Razorpay webhook: add `refund.processed` and `refund.failed`** (Dashboard → Webhooks, the same URL as the payment events; optional `refund.created`). Refunds now go through Admin → Refunds (approval first); without these two events a refund shows "sent" until the worker finds it. Also confirm the approvers: finance and super admin only (user ruling 2026-11-15).

Needed for: Refund settlement (spec 05, runbook payments.md)

Default in use: The worker's hourly lookup settles refunds without the webhook (slower)

### Q108: Add API-mode rows to the audit of every push?

Decision · P2 · asked 2026-11-15 · **open**

Should the per-push core subset also include API-mode rows (about 6 rows: refund queue, shop give-up, errors, real-mode admin bar)? It needs a second `next build` in CI (about 3 minutes and 3 GB), so it would add Actions minutes; today the API-mode audit is manual only (user 2026-11-15).

Needed for: CI cost vs. coverage (runbook ui-test-catalogue § 9.4, § 9.7)

Default in use: No: manual only, run with the full audit

### Q109: Which payment is preselected when cash on delivery has a fee?

Decision · P2 · asked 2026-11-15 · **open**

Which payment should be preselected at checkout when a cash-on-delivery fee above 0 is set? Today cash on delivery is preselected, which is fine at a fee of 0 (dark-pattern audit F3).

Needed for: Checkout default (dark-pattern audit F3, research/dark-patterns-audit-2026-11.md)

Default in use: Keep cash on delivery; the fee is shown as its own line

### Q110: Legal review of the "genuine parts" clause and wording

Input · P1 · asked 2026-11-15 · **open**

Legal review of the "Genuine parts only" seller clause and of the wording "100% genuine parts" / "Only original parts" (Consumer Protection E-Commerce Rules). The clause is drafted in English and Hindi (`packages/shared/src/seller-clause.ts`, marked draft) and is added to the agreement text from Admin -> Partners -> Agreement.

Needed for: Seller agreement (Q77), trust lines (spec 08 "Trust lines")

Default in use: Clause is not part of any published agreement until you add it and publish; the trust lines are admin-editable or hideable

### Q111: Labour promise: what is "faulty labour", and who pays?

Decision · P2 · asked 2026-11-15 · **open, partly answered**

Labour promise terms: what counts as "faulty labour" and who bears the cost when the workshop disagrees? The promise (off by default, 7 to 90 days) is shown on workshop pages and bills; a customer claims it as a support request ("Redo under the labour promise"). Workshops accept it by a tick when they apply (real, signed-in application since 2026-12-17; the API requires it while the promise is on); a workshop agreement does not exist yet.

Needed for: Labour promise (spec 06/09), workshop onboarding (spec 07)

Default in use: Off; if turned on, support mediates case by case

Answered so far: The workshop application is real since 2026-12-17; the terms of the labour promise are still open.

### Q112: Job photos: storage keys and the live check

Input · P1 · asked 2026-11-15 · **open, possibly answered**

Job photos storage: set `SUPABASE_URL` + `SUPABASE_SECRET_KEY` on the server, redeploy, then do the 4-step live check in `docs/runbooks/photos.md` (the API creates the private bucket on start). Until then photo routes answer 503 and the photo gate should stay off (`service.photos_required` = false) — default meanwhile: set it false at launch if storage is not ready.

### Q114: Coupon discounts and GST: tax the gross or the net price?

Decision · P2 · asked 2026-11-15 · **open**

Coupon discounts and GST: today the tax on a line stays on the gross price (as for coins). Under CGST Act s.15(3)(a) a discount shown on the invoice reduces the taxable value; for a **shop-funded** coupon the shop would normally charge GST on the lower price. Should invoices for coupon orders show the discount and tax the net line (needs a small invoice design and the shop-funded vs MechDost-funded rule), or keep tax on the gross price?

**Default used meanwhile:** tax on the gross price, discount shown as its own line. Ask your CA.

### Q121: CSV exports: a stored file with a link, or a streamed download?

Decision · P2 · asked 2026-11-15 · **open**

CSV exports (admin item 4): should an export be a stored file with a link (the design's pg-boss job to a private bucket) instead of today's streamed download? Built today: the file is generated on request and streamed to the staff member (no storage, no job), up to 50,000 rows and 180 days, link valid 10 minutes, bound to the person who asked. A stored file only matters for very large ranges or for sharing a file with someone else. Also: the Customers export lists every account created in the range (including staff and partner owners).

Default until you answer: keep it streamed; filter customers to accounts without a staff or partner role only if you ask.

### Q130: Should shops be allowed to add product photos?

Decision · P2 · asked 2026-11-15 · **open**

Product photos and shop uploads: should shops be allowed to add photos to the products they sell (admin setting `catalogue.shop_photo_uploads`, Settings → Site)?

**Default used meanwhile:** off; only MechDost staff add photos, up to 8 per product, each with an English and a Hindi description. When on, every shop photo waits in Admin → Catalogue → "Photos waiting for approval" and is public only after approval.

Needed for: Who fills the catalogue's pictures at launch

Default in use: Nothing breaks; turn the setting on later

### Q131: A cache in front of the product photos; the Hindi word for the wishlist

Decision · P2 · asked 2026-11-15 · **open, possibly answered**

Product photos are served through the API (`/v1/product-photos/{id}/{320, 640 or 1600}`, one-year cache, safe to cache because ids never repeat). Put a cache in front of that path on the AWS server (Caddy `cache` or a CDN) before launch traffic, so Supabase Storage is not read for every image.

**Default used meanwhile:** no cache in front (each image reads Storage once per browser; the browser keeps it for a year). Also: the Hindi word on the heart and the account page is "विशलिस्ट"; say if you prefer "पसंद की सूची".

Needed for: Image speed and Storage cost under load; wording

Default in use: Slower first image loads; wording is one locale key

### Q115: How long to keep a cash customer's bank details after the refund?

Decision · P2 · asked 2026-11-15 · **open**

How long should a COD customer's stored UPI id or bank details stay after the refund is paid? Built today: they stay encrypted on the support ticket (and, re-encrypted, on the refund) with no purge.

Default until you answer: keep 30 days after the ticket is closed, then clear both copies (a purge job, not built; the masked text can stay for the record).

### Q141: Check the JavaScript sizes of the shop, cart and product pages

Input · P1 · asked 2026-11-15 · **open, possibly answered**

Please run `next build` on this branch and check the JS sizes of /shop, /cart and the product page against 180 KB gz. The cart mirrors product slugs into a cookie (a few lines in `demo/store.ts`, in every bundle with the store) and the cart page now renders per request. If /cart goes over, remove the cookie mirror and show cart suggestions only after the server cart (item 3) lands.

Default: keep.

### Q142: Should "Notify me" also send an e-mail or a WhatsApp message?

Decision · P2 · asked 2026-11-15 · **open**

"Notify me" tells people in the bell and push only. Should it also send an email or a WhatsApp message when their PIN is served? Needs an approved template and a consent (marketing or a new "area updates" purpose); it must go only to the verified contact on the account, never an address typed in a form.

Default: bell and push only.

### Q143: "Goes well with": reserve one slot for what others bought together?

Decision · P2 · asked 2026-11-15 · **open**

"Goes well with" shows admin rules first, then co-purchase counts. On a small catalogue a rule can fill all four slots. Prefer to reserve one slot for co-purchase when it has a result?

Default: rules first (spec 11 order).

### Q122: Account deletion: what should the erase job remove?

Decision · P1 · asked 2026-11-15 · **open**

Account deletion: what should the erase job remove? Built today: the request and support's confirmation only; nothing is deleted.

Default until you answer: nothing is erased automatically; confirmed requests wait in the inbox. Proposed rule: anonymise name, phone, email, addresses, vehicles and the login; keep orders, invoices and refunds with the customer replaced by a code (GST invoices must be kept by law, check with your CA), then deactivate the Firebase user. Also decide whether the customer may withdraw a request (not built).

### Q123: Who may edit canned replies?

Decision · P2 · asked 2026-11-15 · **open**

Who may edit canned replies? Built today: only an all-cities content editor (super admin); support agents only read them. Default until you answer: keep it so. Option: a new "support lead" permission for the support team. Also: should a lost guest key be recoverable (it is not: no message goes to a guest-typed number or email)? Default: no, the guest opens a new request.

### Q116: Workshop time proposals: make the hour mandatory?

Decision · P2 · asked 2026-11-15 · **open**

Workshops tier 1: make `hour` mandatory when a workshop proposes a time (today the hourless form still works and takes no capacity, so old clients keep working).

Default meanwhile: optional.

### Q117: Tell the customer when their request goes to another workshop?

Decision · P2 · asked 2026-11-15 · **open**

Workshops tier 1: tell the customer by email and bell when their request was handed to another workshop after the acceptance timeout, and show the `expired` count as a column in Admin analytics (the API already returns it).

Default meanwhile: no message, no column.

### Q118: Shop performance: is 24 hours the right meaning of "on time"?

Decision · P2 · asked 2026-11-15 · **open**

Shop performance: "on time" means the order is handed over within 24 hours of the shop accepting it (a constant, `SHOP_ON_TIME_HOURS`, not an admin setting yet). Should this be an editable setting (global, city override) and is 24 hours right for Raipur?

Needed for: Shop performance (spec 07, rule 8)

Default in use: 24 hours, shown on the page; changing it is a one-line change plus a setting key

### Q119: Scan one printed packing slip with a phone

Input · P2 · asked 2026-11-15 · **open**

Scan one printed packing slip with a phone camera in the next real build. The QR code is drawn by our own small encoder (no dependency) and verified by reading the symbol back in tests (format bits, Reed-Solomon, text), but no real scanner has read one yet.

Needed for: Packing slip QR (spec 07)

Default in use: The order code is also printed in text on the slip, so nothing depends on the QR

### Q120: Turnstile on the application status page?

Decision · P2 · asked 2026-11-15 · **open**

Public application status lookup (`/partners/status`) relies on Firebase phone verification (which has its own reCAPTCHA) plus per-IP and per-phone limits, with no Turnstile. Add Turnstile as well?

Needed for: Public lookup abuse (spec 13)

Default in use: No Turnstile; the lookup answers the same 404 for a wrong reference or phone, so nothing leaks

### Q150: Should service bills accept MechDost Coins or coupons?

Decision · P2 · asked 2026-11-15 · **open**

Should service bills accept MechDost Coins or coupons? Builder ruling: no (bills are approved-line snapshots; spec 20 coins are for product orders; coupons are admin-only on orders).

Needed for: Pricing consistency

Default in use: No coins or coupons on service bills

### Q151: Should staff be able to cancel and refund a finished job directly?

Decision · P2 · asked 2026-11-15 · **open**

Staff cancel of a finished (`completed`) paid job is not allowed by the machine (terminal); disputes go through support tickets and the refunds queue. Should staff be able to cancel and refund a completed job directly?

Needed for: The refund-on-cancel path only serves the transient `paid` state and late captures today

Default in use: No; use a support refund

### Q152: Workshop ranking weights as admin settings?

Decision · P2 · asked 2026-11-15 · **open**

Ranking weights are equal and the radius is 25 km, load is open jobs / (capacity x 4). Make them admin settings (and tune from data)?

Needed for: Routing quality

Default in use: Equal weights, constants in `workshop-ranking.ts`

### Q153: An expiry for unpaid Razorpay orders of bills?

Decision · P2 · asked 2026-11-15 · **open**

Unpaid Razorpay orders for bills never expire (they cost nothing and a late capture is refunded). Add an expiry sweep and a stuck-order reconciliation screen?

Needed for: Tidiness vs more moving parts

Default in use: No sweep

### Q160: Live updates in the browser: create the Realtime Database

Input · P1 · asked 2026-11-15 · **open**

Live updates in the browser (2026-11-15): please (1) create the Realtime Database in the Firebase project (region `asia-southeast1`) and give me its URL (`https://<db>.asia-southeast1.firebasedatabase.app`) for `FIREBASE_DATABASE_URL` and `NEXT_PUBLIC_FIREBASE_DATABASE_URL`, set `LIVE_TRANSPORT=rtdb`, and (2) deploy the rules with `firebase deploy --only database` (not done by the builder). Also OK to add the Realtime Database emulator and `@firebase/rules-unit-testing` rule tests to CI?

Needed for: Without the URL the browser polls only (cart and wishlist 60 s, bell 15 or 60 s): everything works, just not within about a second. Rule tests today check the rule text and clauses, not the real evaluator

Default in use: Polling only; rules untested against the emulator

### Q170: UI audit decisions: compare tray, privacy banner, footer link

Decision · P1 · asked 2026-11-15 · **open, partly answered**

**Parts 1–2 answered 2026-11-15** (decisions "UI audit decisions"): tray only from 2 products but a visible confirmation for the first; the banner must not cover any button on phones. **Still open: part 3** — the footer "Privacy choices" link covered by the open banner (default: acceptable). Original: UI audit decisions (`docs/qa/state-audit-run-2026-11-15.md` § Needs a decision): (1) compare tray with one product — show it from 1 ("pick one more") or keep it from 2 and change the audit rule; (2) the privacy banner over the cart's checkout button, the workshop booking form and the Ask MechDost launcher on phones — add bottom space so the last controls scroll clear, launcher above the banner?; (3) footer "Privacy choices" link covered by the open banner — accept? Defaults meanwhile: tray from 2, bottom space added when fixing, footer accepted.

Answered so far: Parts 1 and 2 are answered; part 3, the footer link under the open banner, is open.

### Q174: Credit notes need a tax invoice first

Decision · P2 · asked 2026-11-15 · **open**

**Credit notes need a tax invoice first.** Credit notes are built (own gapless series `CN`, linked to the refund and to the invoice) but they exist only for orders that already have a `tax_invoice` row, and no invoice is issued yet because Q97 (who issues the customer's GST invoice: the shop or MechDost) is still open. Once you decide Q97, should the credit note follow the same issuer (shop-issued: the shop's own series, MechDost only stores a link)? Also do you want a PDF/print view of credit notes with the invoice PDF?

**Default meanwhile:** MechDost's `CN` series for any order that has a MechDost-issued tax invoice; no PDF.

### Q175: Settling an unsure refund by hand

Decision · P2 · asked 2026-11-15 · **open**

**Settling an unsure refund by hand.** Today any finance user other than the one who asked can settle it (reason code + a written note, audited), with no amount threshold, because every refund already needs a finance approval. Do you want a second person for big amounts (for example above ₹10,000: settle by one, confirm by another)?

**Default meanwhile:** one finance user other than the requester, no threshold.

### Q176: Two captures for one order

Decision · P2 · asked 2026-11-15 · **open**

**Two captures for one order.** If a customer pays the same checkout through two Razorpay orders, the second capture is only flagged (the database allows one captured payment per checkout), so finance refunds it from the Razorpay dashboard. Do you want it as a normal refund request too (needs a small schema change: allow a second captured payment that is refund-only)?

**Default meanwhile:** flag only, refund from the dashboard (runbook payments.md).

### Q177: Supabase third-party auth (Firebase) for the RLS mirror

Input · P2 · asked 2026-11-15 · **open**

**Supabase third-party auth (Firebase) for the RLS mirror.** The new policies (migration 0073) only act when a client reaches Postgres directly. To make Realtime/Storage use them, in the Supabase dashboard add Authentication → Sign In / Providers → Third-Party Auth → Firebase (project id) and make the Firebase ID token carry the claim `role: "authenticated"` (a custom claim set with the Admin SDK; note spec 01 also plans a `role` claim for the app role, so the app role should move to another claim name such as `app_role`; the policies do not read it). After that, run once in the Supabase SQL editor: `insert into private.auth_config (firebase_project_id) values ('<your Firebase project id>');` (until then every policy sees nothing).

Default meanwhile: nothing is configured; the API (owner role) is the only path and the policies stay dormant; I do not apply 0073 to the live database until you say so.

### Q99: Should shops see the customer's full phone number?

Decision · P2 · asked 2026-11-14 · **open**

Should shops see the customer's full phone number for delivery, or a masked number with calls relayed through MechDost (needs a call-masking provider)? User 2026-11-14: decide later.

Needed for: Partner portals

Default in use: Shop sees the phone and address once it accepts

### Q100: Delivery code by WhatsApp: the authentication template

Input · P1 · asked 2026-11-14 · **open, possibly answered**

Delivery code by WhatsApp (user 2026-11-14: "Keep code + WhatsApp it"). Needs an **authentication-category** template in Meta (the OTP-style one Meta did not let you create earlier). Can you retry creating it, or send the exact error or WABA ID?

Needed for: Out-for-delivery message

Default in use: Code shown on the order page; support reads it out on a call

### Q101: Make the UI state audit block a push?

Decision · P2 · asked 2026-11-14 · **open**

UI state audit per-push step: make it **blocking** once the first overnight run is triaged (harness noise fixed, real bugs filed in `docs/qa/ui-state-checklist.md` → Found bugs / `known-issues.ts`)? Blocking stops a deploy when a component regresses; report-only only shows a warning.

Needed for: CI gate (runbook ui-test-catalogue § 9.4)

Default in use: Report-only (`continue-on-error`) until the overnight results are triaged; then blocking unless you say no

### Q97: Who issues the customer's GST invoice: the shop or MechDost?

Decision · P1 · asked 2026-11-14 · **open**

Who issues the customer's GST invoice for product orders: the shop (marketplace; MechDost collects 0.5% TCS and files GSTR-8) or MechDost (reseller)? User: decide later (ties to Q41 and the earning model #9).

Needed for: Invoices

Default in use: Current default unchanged (Q41)

### Q98: Does `support@mechdost.com` receive mail?

Input · P2 · asked 2026-11-14 · **open**

Does `support@mechdost.com` receive mail? Email replies go there. User: decide later.

Needed for: Email replies

Default in use: Replies go to support@ as configured; set up a mailbox (Zoho or Google Workspace) or choose another reply-to address

### Q84: Add a tablet project to every browser test run?

Decision · P2 · asked 2026-11-14 · **open**

UI review: add a **tablet** test project (768 × 1024) to every e2e run? 760–1023 px has no project today.

Needed for: Catches tablet-only layout bugs; adds ~30% to e2e time

Default in use: Per-test 768 px viewport in the state matrix's width sweep until added.

### Q87: Theme toggle on phones: keep it in the header from 400 px?

Decision · P2 · asked 2026-11-14 · **open**

Theme toggle on phones: in the header from 400 px, footer only below that (header space). Keep?

Needed for: Header must fit 320 px with logo, language, account and cart

Default in use: Keep; the footer toggle is tested on phones.

### Q88: Run the full state matrix on every pull request, or nightly?

Decision · P2 · asked 2026-11-14 · **open**

Run the full state matrix (~110 tests, ~30 min) on every pull request, or core worlds on PRs and all worlds nightly?

Needed for: CI time vs coverage

Default in use: Core worlds on PRs, everything nightly (once nightly CI exists).

### Q91: Turnstile on the AI assistant

Decision · P2 · asked 2026-11-14 · **open**

Security review 2026-11-14: the AI assistant now has a **site-wide daily budget** (admin setting `assistant.daily_messages`, default 500, built). Still open: Turnstile on the assistant — it must ship with the website sending a token (requiring it on the API alone would switch the AI answers off). Build it with the next web/API work?

Needed for: Cost only

Default in use: Default: yes, with the web assistant work.

### Q94: WhatsApp (Meta Cloud API): what is connected and what is still open

Input · P1 · asked 2026-11-14 · **open, partly answered**

WhatsApp (Meta Cloud API) **connected 2026-11-14**: phone number ID, System User token (never expires; messaging + management scopes; number +91 79787 76551 "MechDost" verified), app secret and verify token are in the local `.env` and on the server; `WHATSAPP_ENABLED=on` on the server; webhook `https://api.mechdost.com/webhooks/whatsapp` answers Meta's handshake (wrong token 403, unsigned POST 401). Still open: click "Verify and save" + subscribe `messages` in Meta; get the templates approved (list in spec 10); the OTP (Authentication) template could not be created in WhatsApp Manager — send the WhatsApp Business Account ID or the error to diagnose; reset the app secret later (it was shared in chat); deploy the worker so queued messages are sent.

Needed for: Nothing is sent until the worker runs

Default in use: Default: as listed.

Answered so far: Connected, and the templates are approved (decisions 2026-12-14). Left: a new app secret, and login codes (Q-OTP-WA-META).

### Q77: Seller agreement: the text, and how it is accepted

Input · P1 · asked 2026-11-13 · **open, partly answered**

Seller agreement — **gate answered 2026-11-13: accept before taking any order**; text and acceptance method: decide later (user 2026-11-13: "an end to end agreement with mechdost whose details ill provide u later"): the agreement text, how it is accepted (click-through vs e-sign), and whether a seller can take orders before accepting.

Default in use: The slot is built after approval (status "agreement pending"); no placeholder text is published; acceptance is a one-time gate before a new shop goes live, controlled by the admin setting `partners.agreement_required` (**off until the text exists**; when on with no version published, new shops wait — fail-closed). When the text arrives: publish it in English and Hindi, then turn the setting on. Live shops are never taken offline by a new version.

Answered so far: Agreed: accept before taking any order. The text and how it is accepted are still open.

### Q79: Resend: verify the sending domain

Input · P1 · asked 2026-11-13 · **open, possibly answered**

Resend sending domain: verify `mechdost.com` in Resend (SPF, DKIM, DMARC records at the DNS host) so emails can go from `MechDost <no-reply@mechdost.com>`.

Default in use: Until then Resend sends only to the account owner; invites also show the link to the admin to copy or send by WhatsApp.

### Q83: What does the customer see when a product has no price at their PIN?

Decision · P1 · asked 2026-11-13 · **open, possibly answered**

Admin PIN prices (design `docs/superpowers/specs/2026-11-13-admin-catalogue-pin-prices-design.md`): when the admin has not set a price for a product at a PIN (no PIN override and no city price), what does the customer see?

Needed for: Decides whether unpriced products stay on sale

Default in use: Interim: the nearest stocked shop's approved price (today's rule), so nothing stops selling while prices are filled in.

### Q23: Supabase: turn on "Enforce SSL", later network restrictions

Authorization (later, pre-launch checklist 2026-11-13) · P1 · asked 2026-11-01 · **open**

In the Supabase dashboard: turn on **Enforce SSL** (Database → Settings → SSL) (the CA certificate part is done: the public Supabase Root 2021 CA ships as `deploy/supabase-ca-2021.crt`, verified 2026-11-13); later add network restrictions

Needed for: Encryption in transit, verify-full

Default in use: Code already requires TLS ("require" mode, no certificate check)

### Q30: Domain mechdost.com: Firebase authorised domains and mailboxes

Access · P1 · asked 2026-11-01 · **open, partly answered**

Domain mechdost.com: DNS done 2026-11-13 (A @/api, CNAME www → 13.207.157.3; Resend verification is Q79). Still open: add `mechdost.com` to Firebase authorised domains; mailbox provider (support@, grievance@): decide later (user 2026-11-13).

Needed for: Domain / deploy

Default in use: Use placeholders locally; set DNS together at deploy time

Answered so far: DNS is done, and the e-mail links open our own page since 2026-11-23. Mailboxes are still open (Q98).

### Q35: COD for the friend's first order: allowed with a ₹2,000 cap, or prepaid only?

Discuss later · P2 · asked 2026-11-01 · **open**

COD for the friend's first order: allowed with a ₹2,000 cap, or prepaid only?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: Allowed, capped

### Q36: Household rule: one successful referral per delivery address, ever?

Discuss later · P2 · asked 2026-11-01 · **open**

Household rule: one successful referral per delivery address, ever?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: Yes

### Q37: Referral coins expiry: 180 days, or the same 365 as other coins?

Discuss later · P2 · asked 2026-11-01 · **open**

Referral coins expiry: 180 days, or the same 365 as other coins?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: 180

### Q38: Does a friend's first paid workshop service count as a referral (part of Q24)?

Discuss later · P2 · asked 2026-11-01 · **open**

Does a friend's first paid workshop service count as a referral (part of Q24)?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: Later, Phase 2

### Q39: Brand deals: banners priced per week per slot or per thousand views; prepaid deposit for brand-funded …

Decision · P2 · asked 2026-11-01 · **open**

Brand deals: banners priced per week per slot or per thousand views; prepaid deposit for brand-funded discounts?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: Fixed weekly price; prepaid deposit

### Q40: Can shops run their own (shop-funded) discounts at launch, or only MechDost and brands?

Decision · P2 · asked 2026-11-01 · **open**

Can shops run their own (shop-funded) discounts at launch, or only MechDost and brands?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: Only MechDost and brands

### Q41: GST for funded discounts and Coins: full or net price?

Decision · P2 · asked 2026-11-01 · **open**

GST for funded discounts and Coins (ask your CA): invoice at full price with "paid by MechDost/brand", or net price with a credit to the shop?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: Hold brand money until the CA answers; MechDost offers use full-price invoices

### Q42: Any plan for foreign investment (would restrict MechDost-funded discounts/coins, Press Note 2 of 2018)?

Decision · P2 · asked 2026-11-01 · **open**

Any plan for foreign investment (would restrict MechDost-funded discounts/coins, Press Note 2 of 2018)?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: Assume no

### Q43: Second approver needed for MechDost-funded campaigns above a budget of ₹25,000?

Decision · P2 · asked 2026-11-01 · **open**

Second approver needed for MechDost-funded campaigns above a budget of ₹25,000?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: ₹25,000

### Q44: Referral codes on coupon/deal sites: forbid and auto-pause codes that spike, or allow?

Discuss later · P2 · asked 2026-11-01 · **open**

Referral codes on coupon/deal sites: forbid and auto-pause codes that spike, or allow?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: Forbid; auto-pause

### Q45: Staff and partners excluded from the referral programme?

Discuss later · P2 · asked 2026-11-01 · **open**

Staff and partners excluded from the referral programme?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: Excluded

### Q46: Maximum total discount per order 60% unless a clearance is approved?

Decision · P2 · asked 2026-11-01 · **open**

Maximum total discount per order 60% unless a clearance is approved?

Needed for: Promotions/referrals (research/promotions-referrals.md)

Default in use: 60%

### Q47: The referral programme as a whole

Discuss later · P2 · asked 2026-11-01 · **open**

Referral codes programme as a whole (rewards, milestones, caps, abuse rules: Q31–Q38, Q44, Q45). User 2026-11-01: "will talk more about the referral codes later". Bring it up when the user says "I'm here" or before building promotions.

Needed for: Referrals (research/promotions-referrals.md)

Default in use: Do not build referrals until discussed; promotions/campaigns can proceed

### Q53: WhatsApp (Q-W5): Does the support team need a shared WhatsApp inbox at launch?

Decision · P1 · asked 2026-11-01 · **open**

WhatsApp (Q-W5): Does the support team need a shared WhatsApp inbox at launch? How many agents?

Needed for: WhatsApp (research/whatsapp.md)

Default in use: No separate tool: **inbound WhatsApp → support tickets** in the admin console

### Q58: WhatsApp (Q-W10): Store messages in India (local storage)?

Decision · P1 · asked 2026-11-01 · **open**

WhatsApp (Q-W10): Store messages in India (local storage)?

Needed for: WhatsApp (research/whatsapp.md)

Default in use: **Yes**, set before the number is registered

### Q63: WhatsApp handoff through tickets (same question as Q9)

Decision · P1 · asked 2026-11-01 · **open**

WhatsApp (Q-W15): Same question as Q9 (answer once): WhatsApp handoff from support tickets via the ticket bridge?

Needed for: WhatsApp (research/whatsapp.md)

Default in use: Yes; it replaces "Call + in-app only"

### Q9: WhatsApp handoff from support tickets: yes or no, and which number?

Decision · P2 · asked 2026-10-31 · **open**

WhatsApp handoff from support tickets: yes/no, and which number — _user 2026-11-01 and 2026-11-13: decide later_

Needed for: Spec 09

Default in use: Call + in-app only

## Possibly answered, please confirm

They stay open above, because no note says plainly that the founder answered them.

- **Q-RAIPUR-4:** 21 SKF parts are live since 2026-12-17, and Castrol was in the import of 2026-11-22.
- **Q-SWA-3:** The staff alerts are in use since December (decisions 2026-12-21 "Morning answers").
- **Q-RSA-MECH-3:** All roadside jobs are routed by staff, and there were never automatic offers. decisions 2026-12-10 "Roadside from every Chhattisgarh PIN".
- **Q-ADMIN-IA-2:** Shipped with Option B. decisions 2026-12-13 "Admin shell ships".
- **Q-ADMIN-IA-3:** Shipped with Option B. decisions 2026-12-13 "Admin shell ships".
- **Q-ADMIN-IA-4:** Shipped with Option B. decisions 2026-12-13 "Admin shell ships".
- **Q-ADMIN-IA-5:** Shipped with Option B. decisions 2026-12-13 "Admin shell ships".
- **Q-SOO-6:** Stock is not tracked since 2026-12-10, so nothing runs out. decisions 2026-12-10 "No per-shop stock for now".
- **Q-VS-1:** "Stay at their defaults" in the founder's entry. decisions 2026-12-03 "Verified since: wording and live migration".
- **Q-VS-2:** No workshop was on the live site when it ran, so nothing was stamped. decisions 2026-12-03 "Verified since: wording and live migration".
- **Q-VS-3:** "Stay at their defaults" in the founder's entry. decisions 2026-12-03 "Verified since: wording and live migration".
- **Q-UTS-6:** Later live code depends on it (decisions 2026-12-22 "held-post alert shows the photo").
- **Q-SEARCH-2:** A photo credits page exists now. decisions 2026-12-02 "My Garage bay with real photos is built".
- **Q-GAR-IMG-1:** Free-licensed real photos were chosen. decisions 2026-12-02 "My Garage vehicle pictures" and "My Garage bay with real photos is built".
- **Q-VEH-1:** The second pass is done, and the site searches its 997 models (decisions 2026-12-08 "My Vehicles"). The four rows to switch off are not mentioned.
- **Q-DCP19:** The test shops were deleted on 2026-12-02 (progress "test data purged on live").
- **Q-DC-1 (2026-11-29):** A notice, not a question. The migration is on the live database (progress 2026-11-28 "late").
- **Q-GAR-3:** A note for the builder, not a question. The page moved to `/garage` on 2026-11-29.
- **Q-GARAGE-AI-1:** The founder switched "Ask about my vehicle" on. decisions 2026-12-20 "Sarvam on, voice job card and Ask on". The contract review is not mentioned.
- **Q-GAR-7:** A note, not a question.
- **Q-GAR-8:** A note, not a question.
- **Q-GAR-MILE:** A note, not a question.
- **Q-STMT-1:** No start-up parameter, because the pooler drops it (decisions 2026-12-13 "Database pool settings are guarded"), and our side cuts a silent connection (2026-12-14 "Reply deadline on every pooled connection"). A limit per transaction is not mentioned.
- **Q-GAR-AISTATUS:** A note for the time before the switch-on; Ask is on since 2026-12-20.
- **Q-DCP18:** The rule since 2026-11-22: customers never see which shop supplies them. decisions 2026-11-22 "Customers never see the shop".
- **Q-SIM-3:** The network is open to all approved mechanics since 2026-12-01, so the list no longer opens anything.
- **Q-SIM-5 (2026-11-27, action):** The test run is over, and its content was removed on 2026-12-02.
- **Q-SIM-5 (2026-11-27, content):** A starter list is seeded and stays as it is (Q-QB-1, 2026-11-28). The review by counsel is not mentioned.
- **Q-COD-5:** Shipped on 2026-11-27; nobody recorded a look.
- **Q-U1:** Mechanic Network files were on Cloudflare R2 by 2026-12-02 (progress "test data purged on live").
- **Q-U-G1a:** Hashtags and word lists come from `pnpm db:seed:ustaad-starter` (decisions 2026-11-27 "Ustaad QA batch B, member side"); the other lists are not named.
- **Q-P23-3:** The screens have been live since; nobody recorded a look.
- **Q203:** A mechanic price on parts was built instead, off until a percentage is set (Q-LADDER-1). decisions 2026-12-08 "Mechanic Network: Hunar Points".
- **Q204:** The trade form was merged into "Ask for a bulk price", with no new verifications (Q-TRADE-1). decisions 2026-12-06.
- **Q208:** Priced packs that no shop lists can be ordered; staff find the shop. decisions 2026-12-09 "Sell on order".
- **Q214:** A one-off check from 2026-11-22; the slow spells of December have entries of their own (decisions 2026-12-13 and 2026-12-14).
- **Q112:** The keys are set and the bucket is in use. decisions 2026-12-08 "Supabase moved to a new project".
- **Q131:** Photo cache in the API since 2026-11-24, photos on Cloudflare R2 since 2026-12-08. Only the Hindi word for the wishlist may still be open.
- **Q141:** The branch was merged on 2026-11-15, and CI has measured these pages on every change since.
- **Q100:** decisions 2026-12-14 "Founder answers (afternoon)": the delivery code stays off WhatsApp for now.
- **Q79:** The answered log of 2026-11-14 (Q7) says the DNS records exist and order e-mails send.
- **Q83:** Products without a price show "price on request" or their MRP. decisions 2026-12-09 "Sell on order" and 2026-12-15 "Correction: 860 live products".
- **Q-SERVICES-1** is closed, but its text leaves one point: do accident repair and the EV check show from day one? They are on.

## Newest questions

New ones are added at the end. Q-DEADSET-1, Q-DEADSET-2 and Q-FIRST-2 below are answered; they move out with the next clean-up.

### Review request and honest counts (builder, 2026-12-23; growth item 10)

- **Q-REVIEW-1 (default: as built, no offers consent needed).** The review request goes to everyone who bought something, because it is about their own order and sells nothing. The stricter reading (only people who agreed to offers) would reach very few. Keep it?
- **Q-REVIEW-2 (default: as built).** The "delivered" and "service complete" messages no longer ask for a review on the day itself, so that a customer is asked once and not four times. New texts: "{order} was delivered. Thank you for ordering from MechDost." and "{request} is complete. Thank you for booking with MechDost." Fine?
- **Q-REVIEW-3 (default: not now).** A WhatsApp version of the request later? It needs a Meta template and is billed as marketing (about ₹1 each).
- **Q-PROOF-1 (default: 20 orders, 10 customers).** The counts stay hidden until 20 orders in a month or 10 customers in 90 days. Both can be changed in Admin → Settings → Catalogue.

- **Q-PROOF-2 (default: counted).** Orders placed by staff or by you are real deliveries, so they count in "N orders delivered in Raipur this month" and "Bought by N customers"; only test accounts are left out. Should staff and founder orders be left out too? Small today, but the first 20 orders decide when the line appears.
- **Q-REVIEW-4 (default: terms unchanged).** The terms and the privacy policy do not mention the review request. Proposed line, for you to approve: "After a delivery or a workshop booking we may ask you once for a review, in your notifications and with at most one email. You can switch this off in Account, Alerts." / "डिलीवरी या वर्कशॉप बुकिंग के बाद हम आपसे एक बार रिव्यू माँग सकते हैं: आपकी सूचनाओं में और ज़्यादा से ज़्यादा एक ईमेल से। इसे आप खाता, अलर्ट में बंद कर सकते हैं।"

### Demo mode removal (builder, 2026-12-24; `docs/plans/demo-mode-removal.md`)

- **Q-DEMO-1 (default: the demo stays until the last stage).** Do you still show the made-up site to shops or workshops on a laptop (`docs/runbooks/demo.md`)? If yes, what should replace it: test accounts on the live site, or a local copy with sample data in a real database? If no, the runbook goes with the partner portals.
- **Q-DEMO-2 (default: no limit for them; CI prints them).** The 180 KB limit is now checked on the build customers get, for the same twelve pages as before (highest `/checkout`, 178.5). Done by default on 2026-12-24, without your answer; say so if you want it back. **Still undecided: the 40 pages that are over it and that no check stops.** My Vehicles (278), the shop portal (277), the account (257), the workshop portal (256), the delivery portal (243 to 246), the application forms (246), notifications (226), the mechanics page (220), guest support (213), roadside (199) and three more. Should they be made lighter, get a limit of their own so that they at least do not grow, or stay as they are?
- **Q-DEADSET-1 (2026-12-24, default: nothing changes yet).** **ANSWERED 2026-12-24: make them work, with named exceptions** (decision "Admin settings do what they say", spec 23 § 21-SET). 21 admin settings do nothing (`docs/plans/dead-settings.md`). Shall we remove the 15 that are not needed and make 3 work (warn staff before network videos stop, switch questions off, close quiet questions)?
- **Q-DEADSET-2 (2026-12-24, default: the switch stays, nobody's pin is shown).** **Replaced by Q-PIN-1 below:** the switch is hidden now. "Show my exact pin to other mechanics" can be switched on, but no screen shows the pin. Build it, or take the switch away?

### Admin settings that did nothing (builder, 2026-12-24; `feat/settings-that-work`, spec 23 § 21-SET)

- **Q-PIN-1 (default: stays hidden).** Shall a mechanic be able to show the exact place of their garage to other mechanics? The switch existed, but no screen ever showed a pin to anyone, so it is hidden now. Building it needs your design: who may see it (only connections, or every verified mechanic), where it is shown, and how much it is blurred (the plan said 50 m). One admin switch is left, "Members may share the exact spot"; it changes nothing today and its help text says so. Remove it too, or keep it for later? If it is ever built: the mechanics who once chose "show my pin" still have that yes stored, from a time when it did nothing. They must be asked again; the old yes must not switch it on.
- **Q-DIGEST-1 (default: as built).** The weekly summary goes out on Monday from 9 in the morning, once a week per mechanic, only when there is something to say: new answers, replies, likes and new questions in their trade. Because it comes instead of many small notices, the daily "your post got likes" notice is not sent while the summary is on. Do you want the daily likes notice back as well?
- **Q-JOBS-TRADE-1 (default: unchanged).** A paused or suspended workshop can no longer post jobs and its open jobs are hidden. For a **trade account** whose approval is taken back, new jobs are refused too, but jobs already open stay listed. Hide those as well?
- **Q-JOBS-SUSP-1 (default: refused).** A workshop is paused or suspended, and its owner is also a verified Garage Malik or has a verified trade account. The job form does not ask who the employer is. Today such a job is refused with "Your workshop is not active on MechDost right now"; before, it went out as the owner's own or the trade account's job. If they have another workshop in good standing, the job is posted for that one. **The same holds for its staff:** an employee of the paused workshop who has a trade account or the Garage Malik level of their own is refused too, because the check looks at anyone with access to the workshop. Is refusing right, also for the staff, or may they hire in their own name while the workshop is paused (perhaps when paused, but not when suspended)?
- **Q-VISIT-1 (default: it counts).** A signed-in mechanic who opens the MechDost home page counts as having visited the Mechanic Network, because the mechanic's band there shows its questions and jobs. So the weekly summary leaves out what came before that moment, no WhatsApp goes out in the next 15 minutes, and they count as active that day. Is that right, or should only opening the network itself count?

### First order offer and checkout sign-in (builder, 2026-12-23)

The offer is built and **off**. To turn it on: Admin → Coupons → FIRSTORDER → Resume. Amount (₹100), minimum (₹2,000) and city (Raipur) are under Edit.

- **Q-FIRST-1 (default: website orders only).** The Raipur page asks people to order on WhatsApp, but the ₹100 comes off only at the website checkout. The page says "Comes off by itself at checkout on mechdost.com". Orders your team takes on WhatsApp do not get it unless they take it off by hand. Is that fine, or should WhatsApp orders be sent to the checkout by link while the offer runs?
- **Q-FIRST-2 — BUILT 2026-12-24 (review: fix before the offer is switched on).** A new buyer whose online payment failed or was closed keeps the ₹100 when they try again, also with cash or another address: the unpaid order is closed when the new one is placed. If they still pay the old one in another window, that money goes to your refund list. ~~The ₹100 was held for 30 minutes.~~
- **Q-FIRST-3 (default: as built).** A mechanic who buys at mechanic prices may get less than ₹100: the discount never goes below what the shop is paid. The offer's conditions say so. Fine for the Raipur mechanics, or should they get the full ₹100 at MechDost's cost?
- **Q-FIRST-5 (default: included).** Courier orders to other towns are priced under Raipur, so a first order from there gets the Raipur offer too. Wanted, or only for PIN codes we deliver to ourselves? The second needs a small build.
- **Q-FIRST-6 (default: accepted).** The offer is per account. Someone with a second phone number can make a second account and gets it again. The order must still be ₹2,000 or more. Acceptable, or should the same delivery address be checked too (a small build)?
- **Q-PAYAUTH-1 (your action, 2 minutes; default: off, nothing breaks).** In the Razorpay Dashboard → Webhooks, open our webhook and tick **`payment.authorized`** as well. Then we know at once that a payment is on its way. A customer who orders the same products again in that moment keeps the order they paid for, instead of getting a refund and a second order. The money is safe either way: without it, it lands in Admin → Refunds.

### Links section, QR designs and the Instagram picture (lead, 2026-12-24)

Asked in chat on 2026-12-24, about 14:00 IST.

- **Q-QR-1 (default: nothing is printed).** Which of the 21 QR designs do you want (`docs/design/brand-kit-2026-12-24/qr-styled/all-designs.png`, round 2; the first sheet with 15 is void)? Suggested start: 16 hazard sticker for garage counters, 14 poster footer, 13 pocket card for visiting cards, 17 sunburst or 21 tyre tread for Instagram, 9 or 11 as the plain one.
- **Q-QR-2 (default: sizes as drawn).** Ask your printer: do they cut a visiting card at 90 x 54 mm, a board at A5, a sticker at 90 x 130 mm and a round sticker at 122 mm; can they print matt, with no gloss over the code; can they match the navy (if not, the code is printed in black). The print files are made for these sizes and are made again for others.
- **Q-QR-3 (default: the lines as drafted).** Please read the Hindi lines on the cards, or have someone from Raipur read them: "स्कैन करें, पार्ट्स मँगाएँ", "स्कैन करें, पार्ट ढूँढें", "स्कैन करें, वेबसाइट देखें", "पार्ट्स चाहिए? स्कैन करें", "कैमरे से स्कैन करें", "स्कैन करके पार्ट्स मँगाएँ", "स्कैन करें, दाम देखें", "स्कैन करें, पार्ट्स देखें", "स्कैन करके ख़रीदें", "घर बैठे पार्ट्स मँगाएँ", and on the two counter pieces "यह पेमेंट QR नहीं है".
- **Q-QR-4 (your action; default: nothing is printed in number).** Before any print run: print one sample at the final size and scan it with four phones (two of them cheap Android phones), also with the scanners inside PhonePe, Google Pay and Paytm, in the place where it will hang. All 21 designs passed the computer check, but the first round passed it too, so only this test counts.
- **Q-IG-1 (default: none uploaded).** Which Instagram profile picture: A sunburst orange, B sunburst navy, C navy, D white (`instagram/preview.png`)? The link for the profile is `https://mechdost.com/?utm_source=instagram&utm_medium=social&utm_campaign=bio`.
- **Q-SMS-1 (P1, asked 2026-12-24; default: help on the code step only).** Some people never get the SMS. Google accepted both sends of that visitor and told us of no error, so it was neither our limit nor a refusal; what the mobile network did with it we cannot see. The Firebase and Google Cloud consoles can show the delivery rate for India. May we look there, and do you want codes on WhatsApp too once Meta has approved the name?
- **Q-LOST-1 (P1, asked 2026-12-24; default: nothing is sent).** The customer of 17:02 has an account and a password that works with his mobile number. Will you call him, or may we message him? His name is not saved.

### Lighter sign-up and who asked for a code (builder, 2026-12-24)

- **Q-CODES-1 (P1; default: the sentence goes live with the release).** The privacy page gets one new sentence. English: "When you ask for a sign-in code, we note your number, what the code was for, how far you got, your type of device and the language of the site, for 30 days, so that we can help if it fails." Hindi: "जब आप साइन इन कोड मँगाते हैं, तो हम आपका नंबर, कोड किस काम के लिए था, आप कहाँ तक पहुँचे, आपके डिवाइस का प्रकार और साइट की भाषा 30 दिन तक रखते हैं, ताकि कुछ गड़बड़ हो तो आपकी मदद कर सकें।" Is the wording fine?
- **Q-CODES-2 (P2; default: super admin, operations manager, support agent).** Who may see the numbers of people who did not finish signing up, and call them? City managers do not see them today, because a number has no city.
- **Q-CODES-3 (P2; default: these eight).** After a call, staff choose one result: no answer, wants another call, helped to finish, the code never came, does not want an account, wrong number, our own test, something else. Is one missing?
- **Q-CODES-4 (P2; default: no).** Do you want a WhatsApp message when a sign-up fails, so that somebody calls within minutes? Today staff have to open the list.

### Links report (builder, 2026-12-24)

Admin → Analytics → Links shows what each poster, QR code and tagged link brought. You said to ship it on 2026-12-25 (Q-LINKS-1, now in `questions/answered-2026-12.md`). It counts online orders and the other goals from 26 December 2026; earlier visits of new people and earlier online orders cannot be added.

- **Q-LINKS-3 (default: nothing changed).** Poster 4 (garage stock) carries the campaign name `mechanic`. The report keeps it apart from the mechanic QR code, but in PostHog or by eye it looks the same. May it get its own name, `garage_stock`, before it is printed? The file has to be made again, and one line in the list of names changes with it.
- **Q-LINKS-4 (default: the first).** A customer uses two of our links within 30 days, for example the WhatsApp assistant and then a poster. Today the first one gets the sign-up and the order. Keep it, or should the last one get it?
- **Q-LINKS-5 (default: no tags).** The WhatsApp messages "price dropped" and "back in stock" carry no tags, so the report cannot show them. Adding tags changes the button of a template Meta has approved. Worth sending them to Meta again?

### WhatsApp in Analytics (builder, 2026-12-25)

Admin → Analytics → WhatsApp shows whom we sent a message and who wrote to us. You two see the numbers in full, other staff see `••••••4321`.

- **Q-WA-PRIVACY-1 (P1; default: nothing changed on the privacy page, the list is on).** The privacy page does not say that our team can see the number of somebody who writes to us on WhatsApp, also without an account. May this sentence go under "Who sees it"? English: "If you write to us on WhatsApp, our own team can see your number and when you wrote, also when you have no account, so that we can help you and see how WhatsApp is used." Hindi: "अगर आप हमें WhatsApp पर लिखते हैं, तो हमारी टीम आपका नंबर और लिखने का समय देख सकती है, चाहे आपका खाता न हो, ताकि हम मदद कर सकें और देख सकें कि WhatsApp का इस्तेमाल कैसे हो रहा है।" Until then the list can be switched off under Settings, Support.
- **Q-WA-KEEP-1 (P1; default: unchanged, nothing is built).** Our notes say that what people write to us on WhatsApp is deleted after two days. That is true for the assistant's own list, but two tables keep more, with no end date: the log of incoming messages (`webhook_events`) has the text and the number, and the list of what we sent (`notification_outbox`) has the number, also of accounts that were deleted since, so you still see those numbers in the new list. May we clear them? The proposal: (1) in the log, for messages that are done, take out the text and the photo's id after 2 days and the number after 90 days (as long as the assistant's list is kept); the row itself stays, because it stops a message from being handled twice; messages that still wait, were set aside or whose answer is still open are never touched. (2) In the list of what we sent, take out the number when an account is deleted. The new screen shows no text and does not claim that it is deleted.

### WhatsApp campaigns (builder, 2026-12-25)

One message to many people in hourly batches: Admin → Notifications → Campaigns. Nothing goes out before Meta approved the message and an owner pressed Start.

- **Q-CAMP-1: ANSWERED 2026-12-25** ("add the line to the policy"): the line stands in the terms and in the privacy notice, in both languages (decision 2026-12-25 "Inviting people who gave us their number").
- **Q-CAMP-2 (P2; default: 30 days).** How long should the numbers of an imported list stay after the campaign ended? Shorter is safer; you need them only to see who answered. It is a setting.
- **Q-CAMP-3 (P1; default: 8 %).** A campaign pauses when more than 8 % of a batch fail. In a sheet collected by hand more numbers than that may not be on WhatsApp at all, so the pilot of 50 may already pause it (5 failures are enough). You then see the reason and press Resume, or raise the share in Settings. Raise it now to 15 %?
- **Q-CAMP-4 (P2; default: not counted).** Customers get at most two offers a week from us. A campaign such as the launch offer comes on top. Should it count as one of the two?

### The launch offer (builder `feat/launch-offer`, 2026-12-25)

- **Q-LAUNCH-OFFER-1 (default: Coins may be used on top).** The conditions say the offer "does not add up with another offer". MechDost Coins are not an offer in that sense: somebody with Coins can still use them on the same order, on what is left after the ₹100 (up to 10 % of the products). Keep it, or say it in the conditions?
- **Q-LAUNCH-OFFER-2 (default: as built).** When one part of an order is rejected, the other part keeps its share of the ₹100, also when what is left is below ₹2,000. The buyer did nothing wrong. Fine?

### Workshops: place and notices (builder, 2026-12-25)

- **Q-WSLIST-1 (P1; default: both switches stay off, so nobody is written to).** Are these words to the owners of a workshop without a location all right? The WhatsApp text has your yes already. **Notice:** "Customers cannot see your workshop yet. The location of {workshop} is missing. Open to add it on the website or to send it on WhatsApp." **Email:** "Hello {name}, your workshop {workshop} is approved on MechDost, but customers cannot see it yet, because its location is missing. There are two ways to add it. Add the address and the place on the map on the website, with the button below. Or stand at your workshop and send us your location on WhatsApp, from the mobile number of your account: {our chat}. We check the location, and then we show your workshop to customers." Hindi says the same (`email-catalogue.ts`, `workshop_listing_incomplete`). After your yes, staff switch bell, email and WhatsApp on together (`runbooks/workshop-listing.md`).
- **Q-WSLIST-2 (default: hours are not asked).** Should the workshop application also ask for the opening hours? It needs a small database change. Until then a new workshop starts with Monday to Saturday, 9 to 7, and the owner corrects it in the portal.
- **Q-WSLIST-3 (default: unchanged).** Members of the Mechanic Network who open a workshop from there are still not asked for its address and place. They get the notices instead. Shall that form ask too?

## Admin search, two limits (2026-12-26, builder of admin stage 3)

- **Q-ADM3-1:** a code is found by the whole code or its last six characters, not by fewer. Shorter endings need a new index (a migration). Default meanwhile: six.
- **Q-ADM3-2 (lead):** shops and workshops are searched by name over the city index, the name filtered; there is no name index. Default meanwhile: shipped like that (both tables are small); taking the two kinds out is a small change.

- **Q-BRAND-1 (settled 2026-12-26 as part of the fix, no question left).** New orders and quotes store the brand once; stored orders and issued invoices stay as they are.

### Q-VISIT-2 (2026-12-26, answered the same day: yes): may an approved mechanic read the network before joining?

Founder: "Yeah seems okay". The privacy page now says that approved mechanics can read posts before they join; `ustaad.general.visitor_read` is switched on after that text is live.

## WhatsApp follow-ups (2026-12-27)

- **Q-FU-1 (default: with consent only).** A link from our WhatsApp is noted as opened only after "Allow analytics". Somebody
  who does not answer the banner is reminded of the link although they opened it. The other way: note the open for everybody,
  as needed for the service, and say so on the privacy page.
- **Q-FU-2 (default: yes).** Somebody who applied as a mechanic gets no follow-up at all, also not about a part.
- **Q-FU-3 (answered 2026-12-27: yes, added; the Hindi quotes the button as it reads).** Add this line to the privacy page? EN: "If you write to us on WhatsApp, we may send
  you up to two follow-up messages within 24 hours. Links in our messages carry a random code; with “Allow analytics” we note
  that the link was opened, so that we do not repeat what you have already seen. Send STOP to end offers." HI: "अगर आप हमें
  WhatsApp पर लिखते हैं, तो हम 24 घंटों के अंदर आपको ज़्यादा से ज़्यादा दो और संदेश भेज सकते हैं। हमारे संदेशों के लिंक में एक
  बेतरतीब कोड होता है; “Analytics की अनुमति” देने पर हम दर्ज करते हैं कि लिंक खोला गया, ताकि आपको वही बात दोबारा न कहें। ऑफ़र
  बंद करने के लिए STOP भेजें।"
