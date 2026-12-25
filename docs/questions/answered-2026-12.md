# Questions answered in December 2026

Moved out of `docs/questions-for-user.md` on 2026-12-24, newest answer first. The words of the entries are the old ones. Added on that day: the headings, the line under each heading, labels such as "Needed for:", and answers that point to an entry of the decisions or progress log. "Above" and "below" in a text mean the old table. A later decision may differ: `docs/rules-in-force.md` says what holds today.

### Q-DA3: Delete agent documents after offboarding?

Task · P0 for the delivery agent launch · asked 2026-11-27 · **answered 2026-12-24**

**ANSWERED 2026-12-24 (founder): yes, delete them, and build the job together with the delivery agent launch.** It blocks that launch: no agent is asked for PAN, licence or RC before the deletion job runs (spec 24 § 14a). Until then the setting `delivery.document_retention_days` stays and its help text says that automatic deletion is not active yet.

Needed for: Delivery agents

Default until it was answered: Nothing is deleted; 0 agents and 0 documents today

Earlier wording (Decision · P2): **ANSWERED 2026-12-24, see the first Q-DA3 above: built with the delivery agent launch, which it blocks.** ~~Delete agent documents after offboarding?~~ Setting `delivery.document_retention_days` (default 180).

Default: the setting exists, the purge job is not built, nothing is deleted.

Needed for: Delivery agents

Default until it was answered: Not built

### Q-RAIPUR-3: The ₹100 first-order offer has no coupon

Asked 2026-12-15 · from "Raipur pilot page (builder, 2026-12-14)" · **answered 2026-12-23**

**Q-RAIPUR-3 — ANSWERED 2026-12-23 (founder: "we can build the 100 off the first order but keep it off for now and keep it admin configurable").** Built: a real coupon, switched off (spec 03 "First order offer"). ~~The Rs 100 first-order offer has no coupon; the page promises it.~~ While it is off the page promises nothing.

### Q-STAFF-WA-USTAAD-1: Submit the four staff and applicant WhatsApp templates?

Authorization · P1 · asked 2026-12-22 · **answered 2026-12-22**

**ANSWERED 2026-12-22: yes, submit all 4** (`staff_ustaad_held_post`, `staff_ustaad_verification`, `staff_ustaad_appeal`, `partner_application_rejected`; en + hi; wording approved). The lead submits after the review. The rejection wording was then changed by the founder ("If something has changed you can apply again"). Photo version `staff_ustaad_held_post_photo` built on the founder's "ok build it" but kept asleep and not submitted until uploads have an image-safety check (Q-U6).

Needed for: Staff WhatsApp alerts for verification, appeals, held posts

Default until it was answered: Not submitted until the review passes; the bell rings meanwhile.

### Q-VOICE-1: Turn on Mechanic Network "Speak to type"?

Decision · P1 · asked 2026-12-08 · **answered 2026-12-21**

**Turn on Mechanic Network "Speak to type"? (voice first, 2026-12-08; ships OFF, you turn it on)** Speak / बोलकर लिखें now uses **Sarvam AI** (Indian company, better Hindi and Hinglish; you decided 2026-12-20): the phone records up to 30 seconds, the sound goes to Sarvam to become text and MechDost keeps nothing; about INR 0.49 a minute, capped at 20 clips per member a day and 120 minutes a day for the whole site (both editable in Admin → Ustaad → Posts). Falls back to the phone browser's own speech service when the Sarvam key is not on the server. Voice notes stay audio only. Please also try it on an iPhone (Siri / Dictation allowed) and an Android phone.

Needed for: Founder's call on privacy and wording.

Default until it was answered: Off: ships off; you turn it on in Admin → Ustaad → Posts (`ustaad.media.dictation`). Voice-first layout ships on.

Answer: Yes: Speak to type is on (founder: "turn on all the sarvam stuff"). progress 2026-12-21 "night wrap-up" and "release 4".

### Q215: Server-side catalogue calls share one rate-limit bucket

Decision · P2 · asked 2026-11-22 · **answered 2026-12-21**

**Server-side catalogue calls share one rate-limit bucket.** The website server calls the API through the public address, so every server render counts against ONE address (240 catalogue requests a minute, 600 overall). A burst of cold pages (a crawler, or a deploy warm-up) can use it up and get 429. Options: (a) a shared secret header from the website that exempts its server-side GETs from the per-address limit (needs an env variable on both containers), (b) call the API over the internal Docker network and key limits by the forwarded client address.

Default: neither yet; the warm-up is paced at one page a second to stay inside the limit.

Answer: Option (a): a secret header gives the website server its own limit. decisions 2026-12-21 "Server-side API calls get their own rate-limit bucket".

### Q-PURGE-1: Apply the pre-launch purge of test data?

Authorization · P1 · asked 2026-12-02 · **answered 2026-12-20**

**ANSWERED 2026-12-20: yes (done 2026-12-10). Apply the pre-launch purge of test data?** `pnpm db:purge:test-transactions` dry run reviewed (runbook `purge-test-transactions.md`).

Default meanwhile: dry run only, nothing deleted.

Needed for: Launch cleanup

Default until it was answered: Not applied

### Q-PURGE-2: Include the founder's own ₹1 test order in the purge?

Decision · P1 · asked 2026-12-02 · **answered 2026-12-20**

**ANSWERED 2026-12-20: yes, include it (show the exact list once more before applying). Include your own ₹1 test order (MD-RPR-2026-JVNK61, refunded) in the purge?** It needs `--include-user <your id>`; without it that order and Sharma Auto Parts (which holds it) stay.

Default: not included.

Needed for: Launch cleanup

Default until it was answered: Not included

### Q-SEC-4: A known-device lane for the sign-in wait?

Decision · P2 · asked 2026-12-03 · **answered 2026-12-20**

**ANSWERED 2026-12-20: not now. Known-device lane for the sign-in wait (OWASP "device cookies"):** with the new growing waits, someone who keeps guessing a known phone or email can still make its owner wait up to 5 minutes per try; the owner gets in at once with "Forgot password?" (phone code). A device that signed in to the account before could keep its own count, so the owner is never slowed there. Build it?

Needed for: Sign-in security

Default until it was answered: Default meanwhile: not built; the reset escape hatch covers it

Answer in the old log (2026-12-20, known-device lane): Not now.

### Q-GRIEV-1: Grievance officer before launch

Input · P0 · asked 2026-12-02 · **answered 2026-12-20**

**ANSWERED 2026-12-20: decide later; keep the generic support contact. Grievance officer before launch.** The site says "To be announced" (founder 2026-12-02: later). Name, designation, e-mail, phone and address are required by the IT Rules / E-Commerce Rules before launch (see Q-U4, Q15b).

Needed for: Legal compliance at launch

Default until it was answered: "To be announced"; support number stays the contact

Answer: "Decide later" is the answer; the name itself is still missing. See Q-U4, which stays open.

### Delivery promise

**Answered 2026-12-20**

Answer: One line everywhere: **"Within 24 hours"** in Raipur, for parts a shop has listed. Parts ordered from the distributor (about 860 products) stay 2 to 4 days. Built 2026-12-20.

### Support hours

**Answered 2026-12-20**

Answer: **9 am to 9 pm, every day** (Sunday too), shown to customers in the footer and on the support pages from the admin settings. Built 2026-12-20 (closes the 2026-11-14 row below).

Earlier wording (2026-11-14): Admin-configurable; default 9 am – 9 pm.

### Roadside "24 hours"

**Answered 2026-12-20**

Answer: True: keep the wording.

### Refunds

**Answered 2026-12-20**

Answer: The owner (super admin) may mark their own refund paid, audited, instead of strict four-eyes. Built (branch `feat/refund-owner-override`).

### Test-data purge

**Answered 2026-12-20**

Answer: Yes, including the owner's own ₹1 order; show the exact list once more before applying. The transactions purge ran 2026-12-10; test applications deleted 2026-12-20.

### Faster shop pages

**Answered 2026-12-20**

Answer: Yes. Built (branch `perf/lighter-shop-pages`).

### Grievance officer

**Answered 2026-12-20**

Answer: Decide later; the generic support contact stays (Q-GRIEV-1).

### QA Turnstile bypass

**Answered 2026-12-20**

Answer: Keep it switched off as long as it causes no security concern.

### Best-before field

**Answered 2026-12-20**

Answer: Not now.

### Products with no price

**Answered 2026-12-20**

Answer: About 876 live products have no customer price: keep showing them; prices come later.

### Q-GARAGE-AI-2: Speech vendor for the voice card

Asked 2026-11-29 · **answered 2026-12-20**

**Q-GARAGE-AI-2 ANSWERED 2026-12-20 (Sarvam; key on the server; voice card + Ask on; see decisions.md)** (Decision + input, before the voice card is switched on) Speech vendor: Sarvam (`SARVAM_API_KEY`, default) or OpenAI (`OPENAI_API_KEY`), and their data terms (Sarvam residency, OpenAI US processing, retention). The voice card is built and OFF; audio is never stored by us.

Default: `GARAGE_STT_PROVIDER=none`.

### Audit question 6: The founder's own refunds and the four-eyes rule

refund four-eyes for your own refunds · **answered 2026-12-20**

**ANSWERED 2026-12-20** - owner override built on branch feat/refund-owner-override (setting `refunds.owner_override`, default on; super admin only; logged as self-approved).

### Q-SERVICES-1 (2026-12-20): estimate ranges on the service tiles - CLOSED

Asked 2026-12-20 · **answered 2026-12-20**

Founder 2026-12-20: "we will show cost after inspection for now". Migration 0171 and the seed list carry **no estimate ranges**; every sheet, service page and filtered card shows "Cost after inspection" (Hindi "जाँच के बाद खर्च"). The admin adds a range per service later in Admin > Services > Service types. Still open: whether accident repair and EV check show from day one (they are on; switch off in the same screen).

### Q198: WhatsApp `quote_price_ending` was approved by Meta as MARKETING, not utility

Decision · P2 · asked 2026-11-17 · **answered 2026-12-17**

**WhatsApp `quote_price_ending` was approved by Meta as MARKETING, not utility** (status check 2026-11-17; the other 15 approved templates are utility). Marketing templates cost more per message and, under our consent rules (DPDP, spec 10), may only go to customers who opted in to promotions. Options: (a) reword it as a plain reminder about the customer's own open quote and resubmit for utility; (b) keep it as marketing and send only with promotions consent; (c) email only.

**Default meanwhile: (c) — the "offer ends soon" reminder goes by email only; the WhatsApp send is skipped.**

Answer: Option (a): `quote_price_reminder` took its place (progress 2026-11-29 "WhatsApp templates: status checked, 7 new names submitted"), and its second wording is approved as utility. decisions 2026-12-17 "Meta approved two renamed templates".

### Q-PRICEHIST-1: Price history: a price that falls and rises within one day

2026-12-15, settled 2026-12-16 · asked 2026-12-15 · **answered 2026-12-16**

a price that falls and rises again within one day. Done: the day's row keeps the lowest price seen (hourly run and every price write, migration 0164). Nothing to decide; remove at the next clean-up.

### Q-SOO-7: Sell on order: the promise shown to customers

Decision, P1 · asked 2026-12-09 · from "Sell on order (builder, 2026-12-09)" · **answered 2026-12-15**

**Promise shown to customers.**

**Default: "Ships after confirmation, usually 2–4 days".** Change
it in Admin → Settings (catalogue.sell_on_order_days_min / max) without a deploy.

Answer: "keep those at 2-4 days". decisions 2026-12-15 "Delivery promise, WhatsApp part lookup Phase 1".

### Q-DCODE-WA-1: Send the delivery code by WhatsApp?

Decision · P1 · asked 2026-12-08 · **answered 2026-12-14**

**REMIND THE FOUNDER (asked 2026-12-08: "will do this later just remind me").** Delivery code by WhatsApp is built on branch `worktree-agent-a170ebd3317bebe41` (security-reviewed, not merged, not submitted to Meta). Meta's authentication template forces the text "1234 is your verification code." with no way to say "delivery", and the customer must share it with the rider: that teaches customers to read a MechDost "verification code" to callers (OTP-scam pattern) and Meta may reject the use. Options: (a) code stays off WhatsApp; the existing out-for-delivery message points to the order page (recommended); (b) send the authentication template as built; (c) try a utility template "Your MechDost delivery PIN for order … is 1234. Share it only with the rider at your door" (Meta often rejects code-carrying utility templates).

**Default meanwhile:** nothing sent; branch held.

Answer: Option (a): the delivery code stays off WhatsApp for now. decisions 2026-12-14 "Founder answers (afternoon) and the reverted DB release".

### Q-WA-AI-1: Switch on WhatsApp AI auto-reply?

Authorization · P1 · asked 2026-12-07 · **answered 2026-12-14**

**Switch on WhatsApp AI auto-reply?** Built 2026-12-06 (branch, not pushed), off by default. Steps: deploy with migration 0145 → Admin → Settings → Support → put your own number in **WhatsApp AI test numbers** → switch **WhatsApp AI auto-reply** on → message the MechDost number from your phone (`docs/runbooks/whatsapp-ai-autoreply.md`). Then empty the test list to open it to all customers.

**Default meanwhile:** off.

Answer: Yes, open to all customers. decisions 2026-12-14 "Founder answers (afternoon) and the reverted DB release".

### Q-AUDIT-2: Worker ops pool keep-warm

ANSWERED 2026-12-14: founder "yes we can do 3 too"; shipped with the reply deadline, watched soak · asked 2026-12-14 · **answered 2026-12-14**

**Worker ops pool keep-warm.** `ops_apply_failed` repeats every 10 minutes (silent idle connection, evidence in
`docs/qa/log-audit-2026-12-14.md`).

Built default: no pool change (pool-settings policy). Proposed: keep `opsPool` warm every
240 s or idle it out under 240 s; say yes and it goes through the soak and rollback note first.

### Q-RSA-MECH-4: Staff WhatsApp alert for "needs routing"?

Input, P2 · asked 2026-12-10 · **answered 2026-12-13**

**Staff WhatsApp alert for "needs routing"?** Queued note: no template was added (no new Meta template).
Say if you want one (utility, request code only) for the dispatcher.

Answer: Yes, a utility template with the request code only. decisions 2026-12-13 "WhatsApp gap audit".

### Q-ADMIN-IA-1: Admin layout: Option A (Today), Option B (Workspaces), or A with B's feed and rail?

Decision, P1 · asked 2026-12-10 · **answered 2026-12-13**

**Admin layout: Option A (Today), Option B (Workspaces), or A with B's feed and rail?** Live demo:
`/admin?admin_ui=a` and `?admin_ui=b` in the demo build. Recommended: A with the feed rows and the section parts as a rail on wide screens.

Safe default: today's admin stays; nothing ships until chosen.

Answer: Option B, revised. decisions 2026-12-13 "Admin shell ships".

### Q-LOC-4: Phone keyboard in the PIN field

closed 2026-12-13 · asked 2026-12-13 · from "Area names (builder, 2026-12-13)" · **answered 2026-12-13**

Phone keyboard: numeric by default with a small keyboard-switch button in the field (built).

### Q-MX-1: Mechanic mode: which prominence?

Decision · P1 · asked 2026-12-08 · **answered 2026-12-09**

**CLOSED 2026-12-09: founder chose B ("go with 2 but make it more aesthetic"); polish built, A/C removed.** Mechanic mode: which prominence? (2026-12-08, demo on this PC, `docs/runbooks/demo.md`) A subtle (header/dock/menu/footer swaps + level chip), B balanced (A + Mechanic counter under the hero), C bold (counter leads the home page).

Needed for: Mechanic mode (spec 23 § 4c)

Default until it was answered: B; production stays off until you pick

### Q-MX-2: Mechanic mode: after sign-in, land on उस्ताद अड्डा or the site home?

Decision · P1 · asked 2026-12-08 · **answered 2026-12-09**

**CLOSED 2026-12-09: site home ("they wont directly land on mechanic network"); default now off.** Mechanic mode: after sign-in, land on उस्ताद अड्डा or the site home? (admin switch `auth.mechanic_landing_network`)

Needed for: Mechanic mode (spec 23 § 4c)

Default until it was answered: उस्ताद अड्डा

### Q-GAR-PHOTO-2: Approve the new free vehicle photos

Decision · P1 · asked 2026-12-08 · **answered 2026-12-09**

**Approve the new free vehicle photos (2026-12-08, runbook vehicle-photos.md).** The second Commons pass proposes one free-licensed photo per model as a _candidate_ (manifest `candidates[]`, status `candidate`). Open the review sheet (`commons_probe.py review --out <dir>`; the lead sends the file), tick **Approve** on the ones you want and send back the copied list. Cards say when a photo shows an older generation (Activa 3G-5G for the Activa 6G, 2nd-gen Wagon R, 1st-gen Baleno) or a car photographed abroad; decide whether a near look-alike is fine or the drawing should stay. Approved ones are then promoted, cut out on a GitHub runner with the new MIT background model and checked again before they ship.

**Default meanwhile:** nothing ships; the drawings stay for every model without an approved photo.

Answer: All 38 candidates approved, 28 shipped, 10 held back. decisions 2026-12-09 "Vehicle photos: all 38 candidates approved"; see also Q-GAR-PHOTO-3.

### Q-CG-6: Free delivery on courier orders

closed 2026-12-09 · asked 2026-12-09 · **answered 2026-12-09**

Free delivery on courier orders: founder said "always charge Rs 40 courier"; built.

### Q-VPH-2 and Q-VPH-6: owner photos on Cloudflare R2, no staff photo shoot

Asked 2026-12-08 · **answered 2026-12-08**

Founder answers already given (2026-12-08): build the new add flow and own photo upload; store owner photos on
Cloudflare R2 rather than Supabase (Q-VPH-2 answered: R2, private bucket `mechdost-vehicle-photos`); no staff photo
shoot (Q-VPH-6 answered: no). Open: Q-VPH-1 (cut-out engine), Q-VPH-3, Q-VPH-4, Q-VPH-5, Q-VPH-7 (table above).

### Q-RCPT-1: Trim the JavaScript of the checkout and the order page?

Decision · P2 · asked 2026-12-04 · **answered 2026-12-05**

**ANSWERED 2026-12-05 (founder: slim them without removing functionality) — DONE: /checkout 178.3, order page 176.5 KB gz, both gated.** ~~Trim the JS on `/checkout` and the order page?** Measured at HEAD before the order-placed receipt (demo build): `/checkout` 192.9 KB gz and `/orders/{code}` 224.2 KB gz, both over the 180 KB budget (they were never in `measure-js.mjs`). The receipt adds little to them (its motion and sound load only after the tap); both pages are now measured report-only.

Needed for: JS budget (spec 16)

Default until it was answered: Report-only rows; a separate perf branch trims them (same method as perf/shop-js-trim) when you say go

### Q-CORD-1: My Garage pull cord: should the lamp swing too?

Decision · P2 · asked 2026-12-05 · **answered 2026-12-05**

**ANSWERED 2026-12-05 (founder: yes, the lamp swings) — DONE (40f45318).** ~~My Garage pull cord:~~ with the cord on, should the lamp also swing when pulled (bay v2), or only the cord springs (demo variant A, built)?

Needed for: Garage bay 8A

Default until it was answered: Only the cord springs

### Q-PAY-SHAKE-1: Should a closed payment window shake the note too?

Decision · P2 · asked 2026-12-05 · **answered 2026-12-05**

**ANSWERED 2026-12-05 (founder: yes) — DONE (40f45318): a closed payment window shakes the note too (checkout and workshop bill).** ~~Payment shake:~~ should a payment window the customer closed (cancelled) also shake the note, or only a real failure (built)?

Needed for: Small touch 5B

Default until it was answered: Only a real failure shakes

### Q-H1-1: Partner pages render two main headings: drop the hidden one?

Decision · P2 · asked 2026-12-05 · **answered 2026-12-05**

**ANSWERED 2026-12-05 (founder: yes, drop the hidden one) — DONE (40f45318); fixed 4 of the old red e2e tests (qa-regressions 597, roles 411 ×3).** ~~Partner shop and workshop pages render two h1~~ (layout title + hidden “Today” tab heading from the frame; shop-frame.tsx:80, workshop-frame.tsx:82; since 2026-11-28). Drop the hidden one?

Needed for: Accessibility, partner portals

Default until it was answered: Leave as is; tests listed as known red

### Q-ICON-1: Which icon style replaces the emoji: A, B, C or D?

Decision · P1 · asked 2026-12-02 · **answered 2026-12-03**

**Which icon style replaces the emoji: A, B, C or D?** Same 12 icons in each, light + dark, 20 / 24 / 48 px, en + hi labels: A calm Phosphor duotone in a tinted tile, B Tabler line (even 1.5 px) in a tinted square, C bold vivid colour chip with a white glyph, D bold vivid duotone on a light tint of its own colour (all MIT; sheets `icon-options-A/B/C/D.png`). Round 2 after "you can do better": three creative directions with the icons in context (home row, shop chips, admin tiles) and a hover frame: 1 soft 3D squircle, 2 bulk duotone (two solid shades), 3 ink outline + colour accent (`icon-directions-1-soft3d.png`, `-2-bulk.png`, `-3-accent.png`). The hand-drawn set was rejected.

Default meanwhile: branch fix/no-emoji-icons pushed with the emoji removed and a stand-in drawing; nothing merged or deployed.

Needed for: No emoji as icons

Answer: **Answered 2026-12-03: direction 1 (soft 3D squircle); applied on fix/no-emoji-icons**

### Q-OPS-1: Submit the WhatsApp template `ops_system_alert` to Meta?

Authorization · P0 · asked 2026-12-03 · **answered 2026-12-03**

**Submit the WhatsApp template `ops_system_alert` to Meta?** (utility, en + hi; the text is printed by `pnpm wa:templates`). Command: `pnpm wa:templates --submit --yes` (creates only missing templates), then after approval `pnpm wa:templates --status --save`. Until Meta approves it, ops alerts and the outage watchdog reach you by email only.

Needed for: System health

Default until it was answered: Submitted 2026-12-03 02:38 IST, pending Meta review (email works meanwhile)

Answer: Submitted, as the table says; approved later. decisions 2026-12-14 "Founder answers (afternoon)": every catalogue template is approved.

### Q-OPS-2: Your alert recipients

Input · P0 · asked 2026-12-03 · **answered 2026-12-03**

**Your alert recipients:** set `OPS_ALERT_WHATSAPP_TO` and `OPS_ALERT_EMAIL_TO` (and `OPS_TLS_HOSTS=mechdost.com,api.mechdost.com`) in the server `.env`, and the GitHub repository secrets `OPS_WA_TOKEN`, `OPS_WA_PHONE_ID`, `OPS_WA_TO`, `OPS_RESEND_API_KEY`, `OPS_EMAIL_TO` (deploy.md § 3.8). Then `pnpm ops:alert:test --send` once.

Needed for: System health

Default until it was answered: Set on the server 2026-12-03; test alert sent (email OK, WhatsApp after template approval)

Answer: Done, as the table says.

### Q-OPS-3: Things the system cannot watch by itself

Decision · P2 · asked 2026-12-03 · **answered 2026-12-03**

**Things the system cannot watch by itself:** Firebase phone-auth SMS quota (suggest a Google Cloud budget alert on the Firebase project), database backups (Supabase free plan has none to download; a nightly `pg_dump` to R2 would need your OK), Upstash Redis usage and Supabase egress (need extra account keys). Which do you want added?

Needed for: System health

Answer: **ANSWERED 2026-12-03: Firebase SMS quota alert yes; backup later; Upstash/Supabase not now**

### Q-OPS-4: Are the default thresholds right?

Decision · P2 · asked 2026-12-03 · **answered 2026-12-03**

**Are the default thresholds right?** Critical 90 % for every free limit (Usage & limits), disk 80/90 %, memory 85/95 % for 15 min, API errors 2 %/10 %, p95 1.5 s/5 s, certificates 14/7 days, WhatsApp only for critical. All editable on Admin → Usage & limits → System health.

Needed for: System health

Answer: **ANSWERED 2026-12-03: defaults are fine**

### Q-OPS-5: Where should the outage watchdog run?

Decision · P1 · asked 2026-12-03 · **answered 2026-12-03**

**Where should the outage watchdog run?** It needs a scheduler outside our server; GitHub Actions minutes will be scarce once the repo is private (founder 2026-12-03). Idea: a separate empty public repo that only holds the watchdog workflow and secrets.

Needed for: System health

Answer: **ANSWERED 2026-12-03: separate empty public repo**

### Q-SEC-1: Staff accounts: stop the SMS-only takeover

Decision · P0 · asked 2026-12-03 · **answered 2026-12-03**

**Staff accounts: stop the SMS-only takeover.** Whoever controls a staff member's phone (SIM swap) can reset the password with one SMS code and then pass the second step with another. Options: (a) staff cannot reset a password by phone code — reset only by email link; (b) add an authenticator-app code (TOTP) or passkey for staff. Recommended: (a) now, (b) later.

Needed for: Sign-in security

Answer: **ANSWERED 2026-12-03: leave as is (accepted risk)**

### Q-SEC-3: Lockout per account, not per typed identifier

Decision · P1 · asked 2026-12-03 · **answered 2026-12-03**

**Lockout per account, not per typed identifier:** today phone and email count separately (10 guesses per 15 min instead of 5) and anyone can lock a known account. Fix: count by account id and use growing delays instead of a hard lock. OK to build?

Needed for: Sign-in security

Answer: **ANSWERED 2026-12-03: yes, per account + growing delays**

### Q-IMG-2: A 1200 px product photo size for phones above about 2.4 DPR?

Decision · P2 · asked 2026-12-03 · **answered 2026-12-03**

**A 1200 px product photo size for phones above about 2.4 DPR?** The new 800 px size (Q-IMG-1, built 2026-12-03) covers phones up to about 2.36 DPR (390 px at 2x, Lighthouse's 412 px at 1.75x). iPhones (3x) and many Androids (2.6x) still ask for 1080 or 1200 px and get the 1600 file. Options: (a) add a 1200 size the same way (one more file per photo, about +40 % storage on top of 800); (b) cap phones at 2x in the loader (1080/1200 → 800; also makes a 2x laptop's product picture softer); (c) leave it. Width table in decisions 2026-12-03.

Needed for: Product page LCP budget 2 s on high-DPR phones (rule 6)

Answer: **ANSWERED 2026-12-03: cap phones at 800 px**

Answer in the old log (2026-12-03, photo size on 3x phones): "Cap phones at 800 px": under 768 px the product page photos offer 320 / 640 / 800 only (`<picture>` phone source); tablets, desktops and the 1600 full view unchanged. Decisions 2026-12-03 "Phones capped at the 800 px product photo"; PENDING #34 closed.

### Q-SEC-5: A stop after 100 wrong passwords in a row?

Decision · P2 · asked 2026-12-03 · **answered 2026-12-03**

**A stop after 100 wrong passwords in a row?** The growing waits never become a lock (your answer on Q-SEC-3), so one account can face about 290 guesses a day (each needs the Cloudflare check). The US standard NIST SP 800-63B says to stop the password after 100 misses in a row until the person resets it (by phone code). Add that stop? It would let a very patient stranger (about 8 hours of guessing) force the owner to reset.

Needed for: Sign-in security

Answer: **CLOSED 2026-12-03: restored with escape** (100 misses in a row stop the password for 24 h; a phone-code reset or a fresh session of the account still gets the owner in at once; decisions 2026-12-03)

### Q-U-STAFF1: Should staff browse the Mechanic Network feed without joining?

Decision, **answered 2026-12-03: yes** · P1 · asked 2026-12-03 · **answered 2026-12-03**

**Answered 2026-12-03 (founder: "build the read only staff view along with the moderations that I told you to show for the users"): built on `feat/ustaad-staff-feed` (spec 23 § 21-SV, decisions 2026-12-03).** Was: should staff browse the Mechanic Network feed without joining? Finding: the in-network staff tools (2026-12-02) are out of reach for staff without a workshop or mechanic link, your account included: member routes answer 404 to them. A read-only staff feed means every member read route accepting a staff viewer.

**Default meanwhile:** one staff card opening the community console (Admin → Mechanic Network). (2026-12-03, fix/ustaad-staff-back-entry)

### Q-U-STAFF2: Staff view: which city for staff who cover several?

Decision, **resolved 2026-12-03 (lead review): city picker built** · P2 · asked 2026-12-03 · **answered 2026-12-03**

**Resolved:** the security review asked for `?city=` on Jobs, Top posts and Discover tags with a small city picker for multi-city staff; built on feat/ustaad-staff-feed (spec 23 § 21-SV). Was: Staff view: which city do Jobs, Discover and trending tags show for staff who cover several cities?** In the read-only staff view (Q-U-STAFF1) those city lists use the staff member's first city (all-cities staff: the first live city); posts, questions, profiles and media already cover every city in their scope. Options: (a) keep the first city; (b) a city picker in the staff note. **Default meanwhile:** (a); one-city staff (Raipur at launch) are not affected. (2026-12-03, feat/ustaad-staff-feed)

### Q-LAUNCH-1: "Ask MechDost" steps aside over controls

ANSWERED 2026-12-03: B (floating, always visible, safe zone; overlap while scrolling accepted) · P1 · asked 2026-12-03 · **answered 2026-12-03**

**"Ask MechDost" steps aside over controls.** It now never covers a button, field or price, so on card grids (/shop) it is hidden at about two thirds of scroll positions and shows between rows. Keep this, or would you rather it always shows (and sometimes covers the right edge of a card), or docks as a small tab at the screen edge?

Needed for: Audit 2026-12-02 item 2

Default until it was answered: Keep "never cover" (hidden while over a control)

### Q-IMG-1: A middle product-photo size (960 or 1080 px)?

Decision · P2 · asked 2026-12-02 · **answered 2026-12-03**

**A middle product-photo size (960 or 1080 px)?** Phones with a pixel ratio above about 1.7 load the 1600 px file (about 31 KB instead of 16 KB) because the stored sizes are 320/640/1600. Adding one needs the photo pipeline and a backfill of every stored photo.

Needed for: Product page LCP on slow phones (audit 2026-12-02)

Default until it was answered: Keep three sizes; fetchpriority high is in

Answer: Yes, as an 800 px size. decisions 2026-12-03 "Product photos get an 800 px size (Q-IMG-1, founder approved)".

### Q-SIGNIN2: staff code on the server

Asked 2026-12-03 · **answered 2026-12-03**

Answer: No: keep the current two-step design; the staff phone code is not checked on the server (browser confirm + fresh phone ID token stays). Decisions 2026-12-03.

### Q-ADM-B2: What a paused or suspended mechanic loses

Asked 2026-12-02 · from "Admin audit batch B (builder, 2026-12-02)" · **answered 2026-12-03**

**Q-ADM-B2 — ANSWERED 2026-12-03:** only SUSPENDED blocks Mechanic Network access; paused stays a label (as built). ~~(Decision, P1) What a paused or suspended mechanic loses.~~ Built: suspended = no Mechanic Network access (same as a suspended workshop); paused = a label with the reason (mechanics take no jobs yet). Should a suspended mechanic keep read-only access to the network, and should a pause also stop new network jobs/messages?

**Default meanwhile:** as built.

### Q-ADM-B3: One odometer limit?

Asked 2026-12-02 · from "Admin audit batch B (builder, 2026-12-02)" · **answered 2026-12-03**

**Q-ADM-B3 — ANSWERED 2026-12-03:** one odometer limit everywhere, 999,999 km (built: `ODOMETER_MAX_KM` in `packages/shared/src/service-limits.ts`). ~~(Decision, P2) Odometer limits.~~ A workshop can record up to 2,000,000 km on a service job; My Garage readings stop at 999,999 km. One limit for both?

**Default meanwhile:** both kept (now named constants, `SERVICE_ODOMETER_MAX_KM` and `ODOMETER_MAX_KM`).

### Q-ADM-B4: Who may publish the seller agreement?

Asked 2026-12-02 · from "Admin audit batch B (builder, 2026-12-02)" · **answered 2026-12-03**

**Q-ADM-B4 — ANSWERED 2026-12-03:** only the super admin publishes the seller agreement (built: permission `agreements:publish`, super admin only). ~~(Decision, P2) Seller agreement publishing.~~ The API now lets only all-cities publishers (super admin, marketing) publish a new seller agreement version (was anyone with `content:write`, i.e. city managers too). Should marketing publish a legal text, or super admin only?

**Default meanwhile:** super admin and marketing.

### Q-PARTNR-1 (CLOSED 2026-12-03: founder approved idea 7 only; the rest dropped)

Asked 2026-12-02 · **answered 2026-12-03**

Partnr.in competitor review is saved in `docs/research/competitor-partnr.md`. Founder: hold it and remind him. Ask which ideas to build when he returns to it (quick wins: price before phone number, fees line next to price, "Verified since" chip + service history, partner page per partner type).

Default meanwhile: build nothing from it. **Update 2026-12-03: idea 7 approved and built (`feat/verified-since`, Q-VS-1..4 below); the rest stays on hold.**

### Q-VS-4: Wording on the workshop page: "Verified" or "Location verified"?

Asked 2026-12-03 · from "2026-12-03 - Partnr idea 7: "Verified since" chip + service history (builder, branch `feat/verified-since`)" · **answered 2026-12-03**

**Q-VS-4 (ANSWERED 2026-12-03: keep "Verified", option a)** Wording on the workshop page.** Built: "Verified by MechDost since 2026" (like the site's
"verified workshops"). What staff actually check is the location (plus approval to publish). Options: (a) as built;
(b) "Location verified by MechDost since 2026". The finder card says "Verified since 2026" either way. **Default
meanwhile:** (a).

### Q-360-SHOOT (closed)

Asked 2026-12-03 · **answered 2026-12-03**

Own 360 vehicle photo shoot in Raipur: founder 2026-12-03 "we won't really do that rn". Not planned; My Garage keeps the free-licensed photos.

### Q-SEARCH-1: Keep recent searches on the device?

Decision, P2 · asked 2026-12-02 · from "Header search navigation (builder, 2026-12-02)" · **answered 2026-12-03**

**Answered 2026-12-03: yes, keep them on the device (option a).** Original: **Recent searches kept on the device.** The search palette now shows the last 5 searches
typed on this device (Algolia/Baymard pattern), stored only in this browser (`localStorage`, never sent), scrubbed of
phone numbers and emails, with a Clear button. Options: (a) keep that; (b) keep them only for the browser tab
(session storage); (c) no recent searches.

**Default meanwhile:** (a). The privacy notice already covers essential
storage on the device; say if the notice should name it.

### Q-SEARCH-3: Search look: A, B or C?

Decision, P1 · asked 2026-12-02 · from "Header search navigation (builder, 2026-12-02)" · **answered 2026-12-03**

**Answered 2026-12-03: A** (the founder first said B "for now", then "we can go ahead with the first one"; decisions 2026-12-03). Original: **Search look: pick A, B or C.** Founder: "the search ui is still bad". Three static
mock-ups (open in a browser, switch state, theme and width at the top; ↑ ↓ move the highlight on desktop):
A Spotlight with preview (centred palette, big field, list + live preview pane), B Storefront panel (the header bar
grows, a wide panel under it with words and places on the left and product cards on the right), C Navy sheet (a
navy band slides down with a very large field and scope pills, results as big tiles and photo cards). Files:
session scratchpad `site-search/mockups/a-spotlight.html`, `b-storefront.html`, `c-navy-sheet.html`; references in
`site-search/refs/`.

**Default meanwhile:** no UI work; the page-finding logic, roles and "Ask MechDost" are built
and tested on the branch.

### Q-SEARCH-4: Guests who search for account pages

Decision, P2 · asked 2026-12-03 · from "Header search navigation (builder, 2026-12-02)" · **answered 2026-12-03**

**Answered 2026-12-03: yes, "Sign in to open" through `/login?next=` (option a).** Original: **Guests searching for account pages.** A signed-out visitor typing "where is my order",
"change password" or "refund status" is offered the account page with "Sign in to open" (the row opens sign in and
comes back to the page). Options: (a) keep that; (b) show only a "Sign in" row; (c) show nothing for account pages.

**Default meanwhile:** (a).

### Q-SEARCH-5: Long, conversational searches

Decision, P2 · asked 2026-12-03 · from "Header search navigation (builder, 2026-12-02)" · **answered 2026-12-03**

**Long, conversational searches.** On short queries the page finding is strong; on long
Hinglish sentences ("bike service karwani hai kisi garage mein") a blind set scored 32.5 %. Options: (a) rework the
scoring for long sentences next (free, no AI), measured on a new blind set; (b) send sentences of 5+ words that find
no page to "Ask MechDost" (already the last row when nothing matches).

**Default meanwhile:** (b) as built; (a) when
the founder says so. **Answered 2026-12-03: (a) "Improve free matching" — built on `feat/search-long-hinglish`
(pushed, not merged): new blind set of 64 long sentences 89.1 % top-1 / 90.6 % top-3, short-query sets unchanged
(decisions 2026-12-03 "Long conversational searches").**

### Q-PURGE-3: Delete the QA network rows that name QA Raipur Auto Care?

Decision · P1 · asked 2026-12-02 · **answered 2026-12-02**

**Delete the QA network rows that name QA Raipur Auto Care (3 QA jobs, their 3 applications, 1 attestation) so the workshop can go?** Flag `--with-network-links`. They cannot be unlinked (each job needs an employer).

Default: workshop kept (unpublish it in Admin meanwhile if it must leave the home page now).

Needed for: Launch cleanup

Default until it was answered: Kept

Answer: Yes: the purge ran with `--with-network-links`. progress 2026-12-02 evening "test data purged on live".

### Q-PURGE-4: Delete the orphaned storage files after the purge?

Authorization · P2 · asked 2026-12-02 · **answered 2026-12-02**

**Delete the orphaned storage files after the purge?** 46 objects in `service-photos` (job, delivery, agent-document photos) and 63 R2 objects of removed QA network media (`ustaad:r2-purge --apply --yes`).

Default: not deleted.

Needed for: Launch cleanup

Default until it was answered: Not deleted

Answer: Yes: the 63 R2 objects and the 46 orphaned photo objects were deleted. progress 2026-12-02 evening "test data purged on live".

### Q-THEME-1: Theme default

ANSWERED 2026-12-02 · P2 · asked 2026-12-02 · **answered 2026-12-02**

Theme default: **follow the phone** (founder 2026-12-02; decisions 2026-12-02).

### Q-QA-MECH-1: The 7 QA test mechanic profiles

ANSWERED 2026-12-02 · P2 · asked 2026-12-02 · **answered 2026-12-02**

The 7 QA test mechanic profiles: **keep for now** (founder 2026-12-02).

### Q-VEH-2: Apply migration 0139 and run `pnpm db:seed:vehicles` on the real database

Authorization, P1 · asked 2026-12-01 · from "Vehicle catalogue (builder, 2026-12-01)" · **answered 2026-12-02**

**Apply migration 0139 and run `pnpm db:seed:vehicles` on the real database** (additive; until then the picker shows two text fields because the list is empty, and old forms keep working).

**Default meanwhile:** not applied.

Answer: Applied, and 914 models seeded. progress 2026-12-02 "LEDGER (read first on resume)".

### Q-LAND-1: Where does a brand-new account land?

Decision, P2 · asked 2026-12-02 · from "Sign-in landing (builder, 2026-12-02)" · **answered 2026-12-02**

**Answered 2026-12-02: "Yes" (home page for new accounts too; the welcome + verify-email reminder moved to the home page, see decisions 2026-12-02).** Original: **Where a brand-new account goes after "Continue" at the end of sign-up.** Founder: customers land on the home page after signing in (built for password sign-in and phone reset). A new sign-up still ends on `/account`, where the greeting and the "verify your email" card are. Options: (a) keep `/account` for new sign-ups only; (b) home page for them too (the verify-email card then waits until they open their account).

**Default meanwhile:** (a). Code: `apps/web/src/lib/auth/landing.ts` (`signUp`).

### Q19: Assistant: Anthropic (Claude) or OpenAI, and the API key

Input · P2 · asked 2026-11-01 · **answered 2026-12-01**

Assistant LLM: Anthropic (Claude) or OpenAI, and an API key in Secret Manager when ready (spec 18) — _user 2026-11-01 and 2026-11-13: decide later_

Needed for: Real chat answers

Default until it was answered: Static intent answers (works offline)

Answer: Anthropic (Claude Haiku); the key was given 2026-11-26. decisions 2026-12-01 "Customer assistant ready to switch on".

### Q-QB-2: What a signed-in non-member sees

Asked 2026-11-27 · from "Ustaad / Mechanic Network member batch B (builder, 2026-11-27 night; spec 23 § 21i)" · **answered 2026-12-01**

**ANSWERED 2026-12-01 — see decisions.md (signed-in non-member sees the placeholder with Apply or verification progress)** A signed-in non-member, non-tester still gets the client gate's 200 "page not found" with the network
rendered underneath (SIM-B1 fixed only for signed-out visitors). Closing it needs a server-verified session cookie.

Default: leave as is during the staff preview.

### Q-DC-B11-RUN: A prepaid order for the rider offer lapse test

Input, P1 · asked 2026-11-28 · **answered 2026-12-01**

The rider offer lapse test needs one prepaid order from test account 01 (agents deliver
prepaid only). Place a small one from your phone and say "done"; I run the test and refund it.

Default: not run; the
root-cause fix (bounded sweeps) is live and watched by `sweep_heartbeat` / `sweep_pool_recycled`.

Answer: Done: the test passed and the rupee was refunded. progress 2026-12-01 "Night handoff".

### Q-U-MINE1: Edit posts, close polls early, delete answers?

2026-11-30, answered 2026-12-01: edit yes, polls close by themselves; see decisions · asked 2026-12-01 · **answered 2026-12-01**

My posts lets you open and delete your own posts. The network has no rule today for
**editing** a post, question or answer, **closing a poll early**, or **deleting** a question or an answer, so My posts
does not offer them. Do you want any of these (and for edit: any time, or only within N minutes)?

Default meanwhile:
not offered.

### Q-NT-4: Rider offer messages

FIXED 2026-12-01, no question left; founder rule "fix findings without asking" · asked 2026-12-01 · from "Cancel notifications (builder, 2026-12-01; live ₹1 rider test MD-RPR-2026-GH5KND-1)" · **answered 2026-12-01**

**Rider offer messages.** Both fixed on branch cancel-notify: (a) the bell is marked done when the offer closes (runs out, withdrawn, rider paused, order cancelled, accepted, declined); (b) the offer WhatsApp now checks `whatsAppEnabledFor` and `whatsAppUpdatesOn`. Test `packages/db/test/delivery-offer-notice.test.ts`. Same night: every WhatsApp send now goes through one gate (`queueWhatsApp`, spec 10; guard `packages/db/test/whatsapp-gate.test.ts`). Original note: (a) The rider's `delivery.offer` bell (urgent) is not marked done when the offer runs out or is taken back, so it stays on the bell; shops' `shop.order_routed` is resolved the same way already. (b) The rider's offer WhatsApp checks the staff switch but not the per-language Meta approval (`whatsAppEnabledFor`) or the rider's own WhatsApp switch, unlike the customer messages.

**Default meanwhile:** unchanged; say yes and both are fixed in a small follow-up.

### Q-CS-1: Tell the workshop when a booking it holds is cancelled

Decision, P2; answered 2026-12-01: yes, plus a WhatsApp template; built, see decisions · asked 2026-12-01 · from "Closed-state sweep (builder, 2026-12-01)" · **answered 2026-12-01**

**Tell the workshop when a booking it holds is cancelled.** A customer or staff cancel of a confirmed or later service request tells the customer (email + bell) but not the workshop; shops and riders are told for orders since 2026-12-01, workshops get no bell at all today (the portal only shows it in the Done lane on the next load). Option: bell `workshop.booking_cancelled` + email, en + hi, same pattern as `shop.order_cancelled`.

**Default meanwhile:** not sent. **Answer:** "Yes workshops should get the cancel notice", and "U can create a WhatsApp template for them too". Built: bell + email + WhatsApp `workshop_booking_cancelled` (not yet submitted to Meta; the lead submits after the merge, `pnpm wa:templates --submit --yes`, then `--status --save` and switch `service.workshop_cancelled` on in Admin > Notifications). Not decided: whether staff moving a booking away from a workshop that only proposed (reroute) should also tell that workshop; today it does not.

### Q-WA-UTM-1: A bot conversion card in Admin → Analytics?

Decision, P3 · asked 2026-12-14 · **answered 2026-12-24**

**A bot conversion card in Admin → Analytics?**

Built default: none (no new screen). Bot visits already show as source group `whatsapp` in Growth; sign-ups and orders carry `ftSource/ftMedium/ftContent` on the client events, so PostHog or a SQL query gives bot link click → sign-up → order. Say so if you want it as a card (needs a roll-up dimension).

**Answer (2026-12-24):** "in the admin we need a section for tracking the utm links too". Built wider than the card: Admin → Analytics → Links has a row for each link of the assistant, beside posters, QR codes and our messages (decision 2026-12-24 "Links report in the admin").

### Q-SMS-2: Keep the number of somebody who asks for a code

Decision, P1 · asked 2026-12-24 · **answered 2026-12-24**

You asked whether we know when a number asks for a code. We did not: the browser asks Google directly, and our event never held the number. To call such a person back we have to keep the number and say so in the privacy notice.

**Answer:** "if a number requested for a code we should be aware of it right??" Built: numbers are kept for 30 days, Admin → Customers → Unfinished sign-ups, one sentence on the privacy page (decision 2026-12-24 "Lighter sign-up"; wording: Q-CODES-1).

### Q-LINKS-1: The links section: a report, a list too, or own short links too?

Decision · asked 2026-12-24 · **answered 2026-12-25**

You asked for an admin section that tracks the UTM links. Which size? **A** report only: a "Links" tab in Analytics with each link's visits, sign-ups, orders and order value, plus two fixes (today a new visitor who scans and then presses "Allow analytics" is stored as "direct", and an order paid online is not linked to its code). **B** A plus a list where staff create named links, copy them and download the QR. **C** B plus our own short links such as `mechdost.com/go/battery`: a simpler QR with bigger squares, the page behind a printed code can be changed later, and a true scan count. Recommended: C, in steps.

**Default meanwhile:** the report is built on a branch and not shipped; nothing with a QR is printed in number.

**Answer:** "u can ship A" and "we can do B later and C most probably we wont do" (decision 2026-12-25 "Links section").

### Q-LINKS-2: Count every opening of a short link?

Decision · asked 2026-12-24 · **closed 2026-12-25 with Q-LINKS-1**

For C: may the site count every opening of a short link as a daily total per link, also from people who refused analytics? No name, phone number, cookie or device is kept with it. It needs a new line in the privacy text, proposed: "We also count how often each of our own links and QR codes is opened. This is only a daily total. We keep no name, phone number, cookie or device with it." Counsel may want to see it. (Q-GROWTH-1, never answered, is the same question in general.)

**Default meanwhile:** scans are not counted; short links would still work.

**Closed:** it belonged to C, which most probably will not be built. Nothing is counted for people who refused analytics. It comes back if C does; the general question stays open as Q-GROWTH-1.

### Q-FIRST-4: A budget or an end date for the ₹100 offer?

Decision, money · asked 2026-12-23 · **answered 2026-12-25**

The offer had no total budget and no end date. Set a cap before it starts?

**Answer:** "it will expire on 5 january"; the minimum stays ₹2,000. No total limit was asked for, so there is none: every new account until the last day (the field "Total uses" under Edit sets one at any time). Decision 2026-12-25 "The launch offer".
