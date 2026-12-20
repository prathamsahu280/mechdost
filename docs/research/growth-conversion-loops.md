# Growth and conversion loops — MechDost (research 2026-12-21)

Asked by the founder (2026-12-21): "more ux logics and algos to keep the users hooked or to actually get them to sign in and buy products or use our services". Proposal only, no code. Read with `ecommerce-ux-rules.md` (storefront rules), `dark-patterns-audit-2026-11.md` (self-audit), `promotions-referrals.md` (campaign engine, referrals), `startup-analytics.md` (metrics) and `whatsapp.md`. This file lists only **gaps** and proposes loops that fit the existing data model, consent model and the "no dark patterns" rule.

## Summary

1. MechDost's moat is the **vehicle**: My Garage already computes what is due (oil, battery, tyres, papers) and already has a daily reminder sweep. The best retention loop is to connect "due" to "buy it / book it" in one tap, not to invent a new engine.
2. Sign-in should be **earned by value** (save my vehicle, track my order, alert me on price, reorder), never a wall. Baymard: 18% of abandoners left because an account was required; offer guest paths and ask for the account after the order.
3. Re-engagement is allowed only with **consent per purpose** (DPDP; Meta also needs opt-in) and hard frequency caps. Meta caps India marketing messages itself, and WhatsApp marketing costs about ₹0.86 per delivered message, so every send must earn its place.
4. No abandoned-cart, back-in-stock or price-drop alert exists in code today. Coins earn at 0 until the guard decision (Q-COINS-1) and WhatsApp reminders are switched off until Meta approves templates — both would help immediately once switched on.
5. Everything below is checked against the 13 CCPA dark patterns and DPDP; the "Never do" list at the end is the review gate for every growth change.

Evidence quality: Baymard free articles (strong), Meta/PIB/legal summaries (strong for rules), Indian WhatsApp-recovery numbers are **vendor case studies** (indicative only, 10–30% claims unverified), Meesho/CRED referral numbers are company/blog claims. NN/g articles on registration walls were **not found** in search, so none are cited. "Could not verify" is stated where relevant.

---

## 1. What we already have (do not rebuild)

| Feature                                                                                                                           | Where                                                           | State                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Guest browsing, guest cart (max 20 lines), cart merge at sign-in, server cart sync                                                | spec 03 (lines 11, 187–193)                                     | Live                                                                                                  |
| Guest checkout (name, phone, address only)                                                                                        | `dark-patterns-audit-2026-11.md` row 4                          | Live                                                                                                  |
| Reorder an old order into the cart (`POST /v1/me/cart/reorder`)                                                                   | spec 03 line 227                                                | Live (API); in-app entry points not audited                                                           |
| Wishlist (heart, 100 max), compare                                                                                                | spec 02 line 295–311                                            | Live; "notify on price drop" **not built**                                                            |
| Recently viewed (consent `personalisation`, 10 items)                                                                             | `apps/web/src/components/personalisation`, data-for-ml.md       | Live                                                                                                  |
| Recommendations: fitment, complement rules, co-purchase, bundles                                                                  | spec 11                                                         | Live (slots on PDP, cart, checkout)                                                                   |
| Ranking v2 (shop order, brands and categories mixed, seeded by day)                                                               | decisions 2026-12-06 (v2 of 2026-12-18 not yet in decisions.md) | Live                                                                                                  |
| My Garage: vehicles, parts health, papers, history, km update, AI "Ask"                                                           | spec 01 §Garage, `research/my-garage-*.md`                      | Live (Ask AI off per progress)                                                                        |
| Garage reminders: papers, parts, service due, monthly km; bell/push/email, weekly cap, dedupe keys, daily sweep                   | spec 10 §My Garage reminders (`runGarageReminderSweep`)         | Live on bell/push/email; **WhatsApp copy wired but off** until staff switch on + Meta approves        |
| First-order bonus / first-order coupon ("₹100 off first order of ₹2,000"), coupon engine                                          | decisions 2026-11-13 coins, `coupon-offers` tests               | Live as coupon; **coin first-order bonus = 0**                                                        |
| MechDost Coins (redeem ≤10%, unlock 8 d, expiry 180 d); "Coins moment" animation                                                  | spec 20, decisions 2026-12-04                                   | Redeem live; **earning is 0 until Q-COINS-1**                                                         |
| Referrals: schema, caps (5/month, 25/year), rewards in coins after friend's delivered order                                       | spec 20, decisions 2026-11-13 (Q31–Q38 "discuss later")         | **Designed, rewards unset; not live to users**                                                        |
| Price history + "Lowest price in 30 days" + MRP/saving                                                                            | decisions (`variant_price_daily`), PDP                          | Live                                                                                                  |
| Notify-me (PIN waitlist, bell/push)                                                                                               | spec 15, decisions 2026-11-15, Q142                             | Live (in-app only)                                                                                    |
| Notification preferences, categories, quiet hours for promotional, one message per event per channel                              | spec 10 line 27                                                 | Live for in-app/email/push; WhatsApp marketing opt-in prompt **in build 2026-12-20, not yet in docs** |
| Consent per purpose (`account, marketing, analytics, personalisation, location, share_with_partner, whatsapp`, Garage AI, Ustaad) | `schema/identity.ts`, data-for-ml.md                            | Live                                                                                                  |
| Welcome + verify-email card on home (once, dismissible, per device)                                                               | decisions 2026-12-02                                            | Live                                                                                                  |
| WhatsApp AI assistant lists matching products; website assistant                                                                  | decisions 2026-12-06/07, spec 18                                | Live                                                                                                  |
| Abandoned-cart reminders, back-in-stock alerts, price-drop alerts                                                                 | spec 03 line 190, spec 02 line 183                              | **Not built** (event `checkout_abandoned` is specified, no sender)                                    |
| Honesty rules: no timers, no "x viewing", "few left" only on demo data, prices from server, "Sponsored" labels planned            | audit 2026-11, decisions 2026-11-15                             | Binding                                                                                               |
| Analytics: first-party event store + PostHog; funnels, cohorts, sign-up and activation definitions                                | spec 12, `startup-analytics.md`                                 | Live                                                                                                  |

Competitor note: `competitor-partnr*.md` studied a workshop competitor; its ideas taken were "Verified since" labels. No competitor study covers retention loops.

## 2. The rules every proposal must pass

- **CCPA Dark Patterns Guidelines 2023** (13 patterns, Annexure 1): https://www.legal500.com/intelligence/india/consumer-protection/ccpas-guidelines-on-dark-patterns-an-overview and https://pib.gov.in/PressReleasePage.aspx?PRID=1983994 (PIB returned 403 to our fetch; cited for the official release). The CCPA advised e-commerce platforms on 5 June 2025 to self-audit within three months; the Consumer Protection (E-Commerce) Amendment Rules 2026 apply from 1 Jan 2027 (prior-price, sponsored labels, yearly self-audit; see `promotions-referrals.md`).
- **DPDP Rules 2025** (notified Nov 2025, consent notice rules apply ~18 months later, about May 2027): consent notice must state the specific purpose in plain language; withdrawal must be as easy as giving consent. We already model consent per purpose; do the same now. Source: https://yourstory.com/2025/11/digital-personal-data-protection-dpdp-rules-2025-rollout-over-18-months and https://www.legal500.com/intelligence/india/privacy/a-closer-look-at-the-dpdp-rules-2025.
- **Meta WhatsApp:** abandoned-cart reminders are _marketing_ messages; a login OTP or phone number is not marketing consent; India marketing messages are frequency-capped by Meta; ~₹0.86 per delivered marketing message. Sources: https://www.cashfree.com/blog/whatsapp-abandoned-cart-recovery/ · https://www.cm.com/blog/whatsapp-updates-opt-in-and-quality-rating-policy/ · https://docs.exotel.com/messaging-apis/whatsapps-new-marketing-message-limits-policy-change-detailed-guide.
- **Project rules:** calm UI, one primary action, no stacked modals, no ticks for selected state, no returns promises, Coins are never money, every new surface gets events (rule 9) and en + hi strings (rule 10).

## 3. Proposals

Format: trigger → action → reward/next step; data; caps and stop rules; consent; metric; evidence; effort; risks. "DP-adjacent" marks patterns near a banned one and how we stay clean. Effort S ≤ 3 days, M ≤ 2 weeks, L > 2 weeks.

### A. Get visitors to sign in (value-first)

**A1. "Fits my vehicle" gate: save a vehicle as a guest, sign in to keep it**

- Loop: visitor picks make/model/year in a vehicle chip on `/shop` and PDP (stored on device) → list shows "fits / check fit" per item → at the second vehicle-based benefit (e.g. "remind me when oil is due") one inline line "Sign in to keep your vehicle and get service reminders" → sign-in returns to the same page (`loginHref` exists).
- Data: garage vehicle catalogue, `garage_parts` rules, existing `recent-views` pattern; new device-local vehicle (no PII, no consent needed until saved to account).
- Caps/stop: show once per session; hide 14 days after "Not now"; never on checkout, never as a modal.
- Consent: none for the device chip; `account` consent at sign-up as today.
- Metric: sign-ups per visitor, My Garage vehicles created, first order within 14 days.
- Evidence: Baymard 2026 automotive benchmark says vehicle-based finders are what best parts sites have: https://baymard.com/blog/automotive-parts-ux-benchmark-2026 (gap noted in `ecommerce-ux-rules.md` #6, #25). Sign-in uplift figure: could not verify; treat as a hypothesis to A/B.
- Effort: M. Risk: fitment wording must stay "Check fit" unless a fitment record exists (existing decision: never "Fits your vehicle" from inference). DP: none (no forced action; guest path intact).

**A2. Sign in to track, after the order, not before**

- Loop: guest places order → confirmation screen shows the order code and one action "Create account to track and reorder" (phone already known, SMS code inline) → account created, order attached.
- Data: guest order phone, `account` flow, order confirmation page.
- Caps: once on the confirmation page, once in the first WhatsApp/SMS status message ("track: link"); nothing after.
- Consent: transactional messages need none; account creation = `account`.
- Metric: guest → account conversion, repeat-order rate of converted guests.
- Evidence: Baymard — delay account creation to the confirmation step and tell users at the start they can do so; users do not link the filled fields to account creation: https://baymard.com/blog/delayed-account-creation · https://baymard.com/blog/checkout-page-design-examples. Forced creation: 18% of abandoners (https://baymard.com/blog/cart-abandonment-rate; average abandonment 70.22%).
- Effort: S–M (partly exists: remind "book with phone only" deferred item). Risk: none if the guest button stays equal in weight to sign-in (Baymard: a high-contrast guest button, not a text link: https://baymard.com/guidelines/637-guest-checkout-options).

**A3. Heart and price alert as sign-in reasons**

- Loop: guest taps heart → saved on device → next heart or "Alert me if price drops" asks sign-in with one line of why → alert is created after sign-in.
- Data: `wishlist_items`, `variant_price_daily` (daily price already stored).
- Caps: at most 5 alerts per user; one message per alert per price change; auto-stop after the price rises back or after 90 days.
- Consent: purpose `marketing` or a new narrow purpose "price alerts" (recommended: a new `price_alerts` purpose so the user opts only for this); channel chosen at creation (bell, email, WhatsApp if opted in).
- Metric: sign-ups from PDP/heart, alert-to-order rate.
- Evidence: Baymard — 89% of sites do not let guests save items (https://baymard.com/blog/current-state-ecommerce-product-page-ux). Alert conversion: could not verify with an independent source. Effort: M. Risk: DP-adjacent to false urgency if alerts invent drops; fixed by sending only when `variant_price_daily` shows a real drop ≥ admin-set % and showing the real prior price.

**A4. One reorder button on the home and account for signed-in users** (see C2). Not a sign-in trigger, but the visible reason to sign in again.

### B. First purchase or booking

**B1. Total-cost and delivery-date promise at the buy box (PIN-aware)**

- Loop: PDP asks PIN once ("Delivery to 492001?") → shows "Total ₹X, free delivery, arrives Tue 23 Dec" → remembered for cart and checkout.
- Data: delivery area, shop SLA (24 h decided), PIN list.
- Metric: add-to-cart rate, checkout abandonment, support "where is my order" tickets.
- Evidence: Baymard — 40% of abandoners cite extra costs, 20% slow delivery (cart-abandonment page); 67% of PDPs lack total cost nearby: https://baymard.com/blog/current-state-ecommerce-product-page-ux. Effort: M. DP: this _removes_ drip pricing risk. Already flagged in `ecommerce-ux-rules.md` #27/#28; listed here because it is the largest first-purchase lever.

**B2. First-order help, honestly framed**

- Loop: new visitor sees one line under the buy box: "First order on MechDost: ₹100 off ₹2,000+ (code applied at checkout)". Applied automatically if eligible, shown as its own line in the summary.
- Data: existing coupon engine, user has no delivered order.
- Caps: one per customer for life (unique), no countdown, no "expires in…". The offer's real end date, if any, is shown as a date.
- Evidence: Indian D2C data on first-order coupons is mostly vendor claims; QuickReply's Renee Cosmetics case reports a coupon in the second nudge about doubled conversion (vendor, unverified). Effort: S. DP: false urgency if a fake timer is added; basket sneaking if auto-applied but not shown; fixed by listing it as a line.

**B3. First-time-buyer trust strip**

- Loop: PDP/cart show 4 facts: genuine parts (seller agreement clause), GST invoice, COD available, call support 7978776551 (9–9 as founder answered), "no returns, faulty parts replaced or refunded" in one line.
- Data: static admin-editable copy, no counts.
- Evidence: Baymard 19% of abandoners distrust the site with card data; 13–15% leave over return policy (same pages). Effort: S. Risk: none if every claim is true and admin-editable.

**B4. Workshop booking: show price range and first free slot before sign-in** (see F1).

### C. Repeat and retention (the vehicle moat)

**C1. "Due now → one tap to buy or book" on reminders**

- Loop: sweep finds `part_due` (oil, battery, tyre, brake pads, filters) → reminder (bell/push/email, WhatsApp when opted in and approved) names the vehicle and part → button opens a pre-filtered list ("Engine oil for your Splendor, 10W-30") or "Book oil change near you" → on order, the part's life counter resets automatically (history entry).
- Data: `garage_parts` rules (km and months), `garage_part_overrides` per model, `garage_reminder_sends` dedupe, odometer readings, product fitment, service history.
- Caps/stop: existing weekly cap + dedupe keys; one reminder per part per due cycle plus one follow-up after 14 days; stop when the user buys, ticks it off, snoozes, or after 2 unactioned follow-ups; km reminder monthly at most.
- Consent: purpose `account` covers service reminders as transactional-like for in-app/email (decided); WhatsApp needs the `whatsapp` opt-in and an approved template.
- Metric: reminder → order/booking rate, repeat orders per vehicle, 90-day retention.
- Evidence: manufacturers publish intervals — Suzuki "5,000 km or 6 months, whichever first" (https://www.suzukimotorcycle.co.in/blog/bike-service-schedule/), Hero services within 90 days or 3,000 km (https://www.heromotocorp.com/content/dam/hero-aem-website/in/design-bd/maintenance-tips-pdf/ignitor-125.pdf), TVS 3,000–5,000 km (https://shop.tvsmotor.com/blogs/blogs/how-to-change-engine-oil-in-motorcycle). Car intervals: could not verify here (use owner's manual data in the catalogue). Uplift of reminder → purchase in India: could not verify; measure it.
- Effort: M (the sweep exists; the missing part is the deep link with the product filter and the auto-reset on purchase). Risk: wrong intervals erode trust, so show the basis ("Hero recommends every 3,000 km or 90 days") and "this is a guide". DP: nagging if uncapped; caps above.

**C2. Reorder in one tap, and "buy again" shelf**

- Loop: signed-in home and `/account/orders` show "Order again" on delivered orders and a shelf "Last bought for your {vehicle}" → cart prefilled (price re-quoted, changes shown).
- Data: orders snapshots, `cart/reorder` API (live).
- Caps: one shelf, max 4 items, shown only after ≥ 1 delivered order and only for items still sold.
- Metric: repeat-order rate, time to second order. Evidence: WhatsApp-native reorder is a common commerce pattern; hard numbers: could not verify. Effort: S. Risk: stale price; show the new price with "price changed" (API already refuses silent change).

**C3. Service-due nudge after a part purchase (fitting)**

- Loop: after delivery of a battery, tyres, brake pads → "Book fitting at a nearby workshop" (spec 11 slot exists on confirmation) → if not booked in 2 days, one reminder via the same channel as order updates.
- Data: order items category, recommendation rules (tyre → alignment; battery → fitting). Caps: one follow-up. Consent: transactional context. Metric: workshop bookings per part order, cross-sell rate. Effort: S–M.

**C4. Paper expiry (PUC, insurance, fitness) with partner-neutral help**

- Loop: Garage documents hold expiry dates → 30/7/1-day reminders exist → add the next step: for PUC "Find a PUC centre/workshop" link; insurance: neutral "compare and renew" link only if we have a partner; otherwise just the reminder.
- Caps: existing lead days. Evidence: reminders exist already; value is the next step. Effort: S. Risk: do not promote insurance products without disclosure (disguised ads).

**C5. Coins that make the second order cheaper (decide Q-COINS-1)**

- Loop: coins earned after delivered orders (guard: only after the claim window with no open ticket, per-customer cap) → shown as "You have 40 coins, worth ₹40 on your next order" → used at checkout up to 10%.
- Data: spec 20. Caps: per-order cap, expiry shown as a date, expiry reminder one week before (bell only).
- Evidence: loyalty with a visible balance; hard retention numbers: could not verify with an independent source. Effort: S once decided (rates are admin settings). Risk: DP — false urgency if expiry is invented; subscription-trap none. Never money.

### D. Re-engagement (all need consent)

**D1. Cart and browse recovery**

- Loop: signed-in user (or phone-known guest at checkout with `marketing`/`whatsapp` consent) leaves a cart with items ≥ 2 h → one message after 3 h (bell/push first), a second at 24 h by email or WhatsApp if opted in, then stop → message shows the actual items, the real price, and the link back to the cart.
- Data: server cart (live), `checkout_abandoned` event (spec 03), consent rows.
- Caps/stop: max 2 messages per cart, 1 cart message per user per 7 days, quiet hours 21:00–09:00 IST, stop on purchase, on "stop" reply, on consent withdrawal; no discount in the first message.
- Evidence: Baymard average abandonment 70.22% (https://baymard.com/blog/cart-abandonment-rate). WhatsApp recovery claims 10–19% (vendor: https://webengage.com/resource/case-study/d2c-kitchenware-whatsapp/ 14.3%; https://www.quickreply.ai/case-study/root-and-soil-abandoned-cart-recovery 10%; https://www.cunnekt.com/blog/whatsapp-abandoned-cart-recovery-how-d2c-brands-do-it 4%→19%). All vendor-reported; plan for the low end. Cost ≈ ₹0.86 per delivered marketing message (Cashfree).
- Effort: M (needs sender job, template, Meta approval). Risk: nagging if uncapped; false urgency if copy says "selling out"; confirm shaming if copy says "don't miss out" — use "Your cart is saved: 2 items".

**D2. Back-in-stock and price-drop alerts** (see A3)

- Loop: user taps "Tell me when available" (or alert) → job watches stock/price → one message when true → alert closes.
- Data: stock, `variant_price_daily`. Caps: 1 message per alert; auto-expire 90 days. Consent: purpose-specific. Metric: alert-to-order rate. Effort: M. Evidence: none independent found; treat as hypothesis.

**D3. Lapsed-user win-back at the right moment**

- Loop: user has a vehicle and no visit for 60 days and a part is due → one reminder (C1) is the win-back; no generic "we miss you".
- Caps: one per 30 days across all marketing; stop after 2 ignored. Consent: as C1. Effort: S given C1.

**D4. WhatsApp updates opt-in prompt (being built, decisions 2026-12-20)**

- Guidance for the builder: ask at moments of value (after order placed: "Get order and service updates on WhatsApp", after saving a vehicle: "Get reminders on WhatsApp"), one unticked choice, separate transactional (updates, always allowed to those who ask) and marketing consents; "Not now" snoozes 30 days; ask max 3 times ever; withdraw in Account → Privacy in one tap. Meta accepts a general marketing opt-in not naming WhatsApp but it must identify the business and honour opt-out (CM.com). Do not use "Yes" green vs grey "No thanks" hiding; give both equal weight.

**D5. Fatigue budget across channels.** One shared counter per user: max 2 promotional contacts a week across email/push/WhatsApp, 1 on WhatsApp; transactional and safety (delivery code, papers expired) outside the budget. Effort: M, protects Meta quality rating and DPDP trust.

### E. Referral and social proof

**E1. Referral with coins after the friend's delivered order**

- Loop: signed-in customer opens "Invite a friend" (link/WhatsApp share sheet) → friend sees "₹100 off your first ₹2,000" → friend orders, delivered, claim window passes → both get coins.
- Data: spec 20 referral tables, caps (5/month, 25/year), abuse layers in `promotions-referrals.md` (device, address, velocity, hold).
- Evidence: Meesho supplier referral pays only after delivered orders and reports post-registration conversion 150% higher than organic (https://www.meesho.io/blog/reducing-cac-and-increasing-seller-conversion-in-6-months-supplier-referral — company blog); CRED builds on referrals (https://www.appsflyer.com/customers/cred/, no figures). Urban Company: not found. Effort: L for full build; S–M for the share link and landing once rewards are set. Blocked by Q31–Q38 and Q-COINS-1. Risk: farming; the existing hold rules answer it.

**E2. Honest social proof**

- Show only real counts: "N orders delivered in Raipur this month" (≥ 20 to show, else hide), review count and average only when ≥ 3 reviews, "Verified since {year}" for workshops (exists), "Purchased by N customers" only when true and recent. Never "N people viewing now", never invented ratings. Evidence: Baymard review guidance (count + average + verified tag; https://www.nngroup.com/articles/ecommerce-product-pages/). Effort: S. DP: this is the clean alternative to false urgency.

**E3. Post-delivery review prompt**

- One prompt after delivery (bell, then one email at day 5), 1 tap rating first, text optional; reviews feed E2. Stop after one ignored reminder. Effort: S–M. Risk: no incentives for positive reviews only; coins for any honest review would need a rule to avoid bias.

### F. Workshops and roadside

**F1. Booking page: price range, first free slot, no sign-in until confirm**

- Loop: location first (GPS/PIN) → nearby verified workshops with "from ₹X, next slot today 4 pm" → pick → confirm with phone code inline (SMS) → account created silently.
- Data: workshop slots, service price ranges (admin), PostGIS distance. Metric: request → confirmed booking rate. Evidence: guest/low-friction principles (Baymard above); service-booking-specific benchmarks: could not verify. Effort: M (partly the deferred "book with phone only" item). Risk: show "expected range" honestly (already a rule).

**F2. Service reminder → booking on the same screen** (C1 with "Book" button, pre-selects the vehicle and service).

**F3. After-service loop**

- Loop: bill paid → ask review (E3) → set next-due in Garage automatically (e.g. "Next oil change: 3,000 km or 3 months") → reminder in due time → rebook. Effort: M. This closes the highest-value loop (workshop service history already feeds Garage).

**F4. Roadside assistance trust**

- Show live ETA, price up front, and a share-location link; after a roadside job, offer "Save this vehicle" (A1) and 30-day follow-up to the garage page. Effort: S. Do not message the stranded user with marketing during the job.

### G. Mechanic network (light)

**G1. First-post reward and warm empty states** — already decided (decisions 2026-12-08); verify they are live.
**G2. Weekly digest to opted-in mechanics:** one WhatsApp or push per week with questions in their area; stop after 3 unopened. Existing mechanic WhatsApp policy has cooldowns and daily caps (`ustaad_whatsapp_holds`, `whatsapp-policy.ts`); reuse it. Effort: S. Keep heavy motion off these pages (decision on motion audience).

---

## 4. Top 10 to build next (ranked)

| #   | Build                                                                                                            | Effort | Why                                                                       |
| --- | ---------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------- |
| 1   | **C1 Reminder → buy/book deep link + auto-reset** (garage due → pre-filtered products or booking)                | M      | Uses the moat and an existing sweep; moves repeat orders and bookings     |
| 2   | **B1 PIN-aware total cost + delivery date at the buy box**                                                       | M      | Extra costs (40%) and slow delivery (20%) are the top abandonment reasons |
| 3   | **A1 Device-local vehicle chip + "fits / check fit"** with soft sign-in to keep it                               | M      | Biggest gap in `ecommerce-ux-rules.md`; creates sign-in reason and data   |
| 4   | **A2 Guest → account after order confirmation**                                                                  | S–M    | Low friction, no wall; Baymard-backed                                     |
| 5   | **Switch on what exists:** decide Q-COINS-1 (coins earning), enable garage WhatsApp reminders once Meta approves | S      | Zero build; unlocks coins moment and reminders                            |
| 6   | **D1 Cart recovery (bell/push + email first, WhatsApp second), 2 messages max**                                  | M      | 70% abandonment; cost-controlled; needs consent + template                |
| 7   | **C2 Reorder / buy-again shelf**                                                                                 | S      | API exists; fastest repeat lever                                          |
| 8   | **A3/D2 Price-drop and back-in-stock alerts** (with a narrow consent purpose)                                    | M      | Gives guests a reason to sign in; data already stored                     |
| 9   | **F1 Booking: range + first free slot + inline phone code**                                                      | M      | Raises workshop conversion; finishes the deferred guest booking           |
| 10  | **E2/E3 Honest social proof and a single post-delivery review prompt**                                           | S      | Trust for first-timers without false urgency                              |

Next wave: D5 shared fatigue budget (build before D1 goes wide), E1 referral launch, C5 coins earning once guarded, F3 after-service loop.

## 5. Measure (spec 12 events to add or use)

Existing: `page_view`, `view_cart`, `begin_checkout`, `checkout_abandoned`, `purchase`, `auth_signup_completed`, `reco_impression/click`, garage reminder events. New (add with each change, rule 9): `vehicle_chip_set`, `signin_prompt_shown/accepted/dismissed` (with `reason_code`: vehicle, track, alert, reorder), `reminder_sent/opened/converted` (part code, channel), `cart_nudge_sent/converted`, `alert_created/fired/converted`, `optin_prompt_shown/accepted/snoozed`. Judge each loop by incremental orders versus a held-out 10% group where no message is sent; WhatsApp costs money, so a loop with no lift gets switched off. Dashboard definitions: `startup-analytics.md` §2.

## 6. Never do (CCPA 13 dark patterns mapped to MechDost)

| #   | Pattern                 | What it would look like here                                                          | Our rule                                                                                                     |
| --- | ----------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 1   | False urgency           | Countdown timers, "only 2 left" without stock truth, "12 viewing now", fake "popular" | None. "Few left" only from real stock above admin threshold; no timers; offers show their end date as a date |
| 2   | Basket sneaking         | Auto-adding fitting, insurance, donations, a coupon or pack upgrade; COD fee unlisted | Nothing is added without a tap; every fee its own line (F1 fixed in audit)                                   |
| 3   | Confirm shaming         | "No, I don't care about my engine" on the decline button                              | Neutral "Not now"; equal weight buttons                                                                      |
| 4   | Forced action           | Sign-up or app install before browsing/checkout; consent bundled to buy               | Guest browse, guest cart, guest checkout, guest booking; consents separate and unticked                      |
| 5   | Subscription trap       | Recurring reminders or paid plans hard to cancel                                      | No subscriptions; every message type stoppable in one tap (Account → Privacy, "STOP" on WhatsApp)            |
| 6   | Interface interference  | Bright "Yes", faint "No"; preselected COD or opt-in; hidden close buttons             | Equal-weight choices; nothing pre-selected for the platform's benefit; every panel closable                  |
| 7   | Bait and switch         | Price shown at ₹X, charged ₹Y; "free" offer needing a hidden minimum                  | Server quote with `expectedTotalPaise`; minimum shown beside the offer                                       |
| 8   | Drip pricing            | Delivery/COD/GST appearing late                                                       | Total cost near the buy button (B1), GST inclusive, itemised summary                                         |
| 9   | Disguised advertisement | Sponsored products styled as organic results or reviews                               | "Sponsored" label on paid placements; ranking explainable; recommendations labelled by reason                |
| 10  | Nagging                 | Repeated sign-in popups, push prompts, WhatsApp asks, endless reminders               | Prompt budgets in this doc (once per session, snooze 30 days, max 3 asks ever), shared fatigue budget D5     |
| 11  | Trick question          | "Uncheck to not stop receiving…" double negatives                                     | Plain sentence: "Send me price alerts on WhatsApp" with a clear off state                                    |
| 12  | SaaS billing            | Free trial turning paid silently                                                      | No trials; the Mechanic credit feature stays off until legal check                                           |
| 13  | Rogue malware           | Fake "your car is unsafe" alerts to sell products                                     | Reminders cite the stated interval or document date; "this is a guide"; no fear copy                         |

Extra house rules from this research: no invented counts; no countdowns; no discount in a first reminder; no marketing during a live order, roadside job or support ticket; every growth prompt has an admin off-switch and an event; en + hi copy; re-run `dark-patterns-audit-2026-11.md` after each of the top-10 items ships (also due as a yearly self-audit from 1 Jan 2027).

## 7. Open questions for the founder (queue in `questions-for-user.md`)

1. Q-COINS-1: which guard for coin earning (reward after the claim window with no open ticket, plus a per-customer cap)?
2. WhatsApp marketing consent wording and whether a separate "price alerts" purpose is wanted (recommended).
3. Maximum promotional contacts per week (proposed: 2 across channels, 1 on WhatsApp).
4. Referral reward sizes (Q31–Q38 still "discuss later").
5. Do we hold out 10% of users from each campaign to measure lift (recommended)?
