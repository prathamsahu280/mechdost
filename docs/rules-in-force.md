# Rules in force

The rulings a task can break by not knowing them. Distilled on 2026-12-24 from `decisions.md` and `CLAUDE.md`, whose hard rules also apply and are not all repeated here.

- **Pointer:** `[date "words of the heading"]` in `decisions.md`. Search for the words; do not read that file whole. `[CLAUDE 5]` is hard rule 5.
- **Entries before 2026-12-11** live in `docs/decisions/<month>.md`: `2026-10.md`, `2026-11.md` and `2026-12-early.md`.
- **B** before a pointer = a builder or the lead ruled that part. The rest come from the founder.
- **Upkeep:** a new decision that adds, changes or ends a rule edits this page in the same change. Keep it near 2,500 words.

## Money and orders

- No returns or exchanges: faulty, damaged or wrong parts go through a support request. [2026-11-01 "No wallet; MechDost Coins"]
- Coins are a discount, never a wallet: no cash value, never paid out. [2026-11-01 "No wallet; MechDost Coins"]
- Orders earn no Coins until a guard against farming is chosen, and only a super admin grants Coins by hand. [2026-11-14 "Coins code review"]
- Ordering needs a signed-in account with a verified phone; a verified email is an admin setting, off. (Replaces 2026-10-31.) [2026-11-14 "Customers order with a verified phone"]
- Shop owners and shop staff cannot buy; workshop accounts can. [2026-11-22 "Shop accounts cannot order"]
- Cash on delivery is only for customers staff approved and for verified mechanics; never promise it to everyone. (Replaces 2026-11-14.) [2026-11-26 "Cash on delivery only on request"]
- Stock is not tracked per shop: nothing runs out or is reserved while `inventory.track_stock` is off. (Replaces 2026-12-09.) [2026-12-10 "No per-shop stock for now"]
- A priced pack that no shop lists can still be ordered, in 2 to 4 days; staff find the shop. [2026-12-09 "Sell on order"]
- Only the customer's code marks an order delivered, or an audited staff override. [2026-11-01 "Proof of delivery"]
- Customers cancel through support; both self-cancel settings are off. [2026-11-13 "Business rules answered"]
- The checkout asks to sign in before the first field; nobody orders with only a phone number. [2026-12-23 "Checkout asks to sign in"]
- The first order offer is one automatic coupon; no page promises it while it is off, and nothing about it (name, amount, minimum, last day) stands in code or texts. As "Launch offer" it is ₹100 from ₹2,000 on, through 5 January 2027, on since 25 December 2026. [2026-12-23 "Checkout asks to sign in"] [2026-12-25 "The launch offer"]
- The last day of a coupon counts to its end: 11:59 pm means through 23:59:59, India time. B [2026-12-25 "The launch offer"]
- One cart is one live order, whichever way it is paid: ordering the same products again closes the buyer's own unpaid online order, and for 30 minutes a paid or cash order refuses the same request with the other way to pay. B [2026-12-23 "Checkout asks to sign in"]
- One discount per order, and none on workshop bills. B [2026-11-16 "Coupon follow-ups"] [2026-11-15 "Workshops next tier"]
- The cart holds products and quantities, never prices. B [2026-11-15 "Product photos, server cart"]
- A paused shop, workshop or mechanic finishes current work and gets none; a suspended one is hidden and locked. [2026-11-01 "Admin partner controls"]

## Payments and refunds

- Razorpay is live: a test payment takes real money. [2026-11-27 "COD by approval ships"]
- Finance or a super admin approves every refund, never the person who asked for it; only a super admin may mark their own hand-paid refund as paid. (Replaces 2026-12-18.) [2026-11-15 "Refunds for prepaid orders"] [2026-12-20 "Refund four-eyes"]
- Refunds go to the original payment method; for cash orders, to the customer's UPI id or bank. [2026-11-15 "Refunds for prepaid orders"]
- Roadside text never promises an instant refund: our team approves it first. B [2026-12-18 "Guest sign-in walls"]
- An authorised payment never goes back to failed: a late "failed" event is an earlier try. B [2026-12-23 "Checkout asks to sign in"]
- The browser never proves a payment: the server asks Razorpay. B [2026-11-12 "Razorpay Standard Checkout"]
- A captured amount that differs from the bill settles nothing; finance refunds it. B [2026-12-18 "Money audit fixes"]
- Bills name only our company, never the shop, and say "Bill" or "Receipt", not "Tax invoice". (Replaces 2026-11-22.) [2026-11-23 "Seller details never on the bill"] B [2026-11-16 "bill and receipt PDFs"]

## Catalogue and prices

- A product without a price stays listed, after the priced ones, as "price on request" or with its MRP and "Out of stock". [2026-12-09 "Sell on order"] [2026-12-15 "Correction: 860 live products"]
- The admin sets the customer price per city or PIN. (Replaces 2026-11-01.) [2026-11-13 "Business rules answered"]
- No price goes above the MRP; an empty cell in a price sheet means "keep". B [2026-12-06 "Price sheet import"]
- A researched or hidden price is never shown as the MRP. [2026-11-25 "HP and BPCL MAK"] [2026-11-24 "CEAT and MRF"]
- Dealer prices (Motul's RBP file) are confidential: never open, print, log or document them. [2026-12-17 "Motul import"]
- An import touches one brand, archives instead of deleting, and never overwrites a price an admin changed. B [2026-11-24 "CEAT and MRF"] [2026-12-17 "SKF parts import"]
- Never use a generic photo or another product's photo, and never paint out a watermark or logo. [2026-11-25 "HP and BPCL MAK"] [2026-11-24 "Tata Green batteries"]
- Use the maker's exact names; fitment comes from data, never from memory. [2026-11-23 "Exide catalogue replaced"] B [2026-11-12 "Three-wheelers first-class"]
- Only automotive lubricants are listed. [2026-11-25 "HP and BPCL MAK"]
- Ranking puts what fits the vehicle first; margin and dealer price are never inputs; paid places carry the "Sponsored" tag. [2026-12-18 "Ranking v2"] [2026-12-18 "Product ranking boosts"]
- "Lowest price in the last 30 days" shows only when 30 full days of records prove it. [2026-12-15 "Price history on product pages"]

## Delivery and roadside

- "Within 24 hours" is said only for Raipur and for parts a shop lists; other parts say 2 to 4 days. (Replaces 2026-12-15.) [2026-12-20 "Delivery within 24 hours"]
- Every Chhattisgarh PIN can order, and none outside; courier PINs always pay the courier charge. (Replaces 2026-11-14.) [2026-12-09 "every Chhattisgarh PIN can order"] [2026-12-09 "courier orders never get free delivery"]
- Staff assign each delivery job, never a broadcast, and record agent payouts by hand. [2026-11-26 "Delivery agents: founder rulings"] [2026-11-26 "Founder: manual payouts"]
- Roadside opens only in the districts staff switched on, and staff route every job to a mechanic or a workshop. (Replaces 2026-11-24 and 2026-12-09.) [2026-12-10 "Roadside per district"] [2026-12-10 "Roadside from every Chhattisgarh PIN"]
- A roadside customer pays an advance, then the balance, and cannot cancel alone. [2026-11-24 "Roadside assistance, phase 1"]
- Roadside text says "mechanic or workshop"; a mechanic is never called a workshop. [2026-12-22 "Roadside texts say"]
- A mechanic sees the customer's location only after accepting. B [2026-12-10 "Roadside jobs for individual mechanics"]

## Workshops and service

- On the Workshops page "Let MechDost choose" is offered once, in a pop-up, and every service has one tile. [2026-12-25 "Workshops page: the form is a pop-up"]
- An approval does not show a workshop to customers: staff look at its place, mark it as checked and show it, three presses. Its owner is asked at most three times for a missing place. [2026-12-25 "Workshops give their place"]
- A location sent on WhatsApp only ever proposes the place of the sender's own, single, unchecked workshop. [2026-12-25 "Workshops give their place"]
- Service tiles say "Cost after inspection", and the customer approves every estimate line. [2026-12-20 "Workshop services grid"]
- Real customers never see example workshops: the empty page says "joining soon". [2026-12-21 "Workshops: no example card"]
- Say "verified" only about something our staff checked. B [2026-12-03 "Hindi name in service history"]
- Partners may type any Chhattisgarh PIN in their applications. (Replaces 2026-12-09.) [2026-12-21 "Partners type their own PIN"]

## Mechanic Network

- Only approved mechanics get in; a workshop role gives no access. (Replaces 2026-11-30.) [2026-12-06 "No Mechanic Network for workshop owners"]
- It is "Mechanic Network" in English and "उस्ताद अड्डा" in Hindi; its Hunar Points are never money and never Coins. (Replaces 2026-11-26.) [2026-12-08 "Mechanic Network: Hunar Points"]
- No age question and no birth date. [2026-11-26 "Ustaad Network (spec 23"]
- The signed-out preview has no member data and carries an "Example" label. (Replaces 2026-12-03.) [2026-12-18 "Guest sign-in walls"]
- No automatic captions or voice-note transcripts. [2026-11-28 "Founder answers to the queued questions"]
- Credit for mechanics stays off until RBI rules are checked. [2026-12-08 "Mechanic Network: Hunar Points"]
- One summary a week replaces the daily likes notice: it counts answers, replies and questions since the last visit, and the week's likes. B [2026-12-24 "Admin settings do what they say"]
- A paused or suspended workshop posts no jobs, and its open ones are hidden meanwhile. B [2026-12-24 "Admin settings do what they say"]

## Notifications and WhatsApp

- The delivery code does not go on WhatsApp. [2026-12-14 "Founder answers (afternoon)"]
- The founder sees the wording before a template goes to Meta. B [2026-12-13 "WhatsApp gap audit"]
- A template Meta puts in the wrong category comes back under a new name; the old name is never reused. B [2026-12-01 "Three Mechanic Network WhatsApp templates"]
- Offers and cart reminders need marketing consent. [2026-12-21 "Morning answers"]
- Cart, price and stock messages share a limit of three a week per person. B [2026-12-21 "Cart reminder and price/stock alerts"]
- "STOP NOTIFICATIONS" and the account switch are one setting; a bare STOP ends offers and invites for that number, account or not, and leaves order updates on. (Replaces 2026-12-16.) [2026-12-16 "WhatsApp updates switch"] [2026-12-25 "WhatsApp campaigns in batches"]
- One message to many people goes out only as a campaign: owners only, one batch an hour for our number, the first of 50 at most, within 70 % of Meta's daily limit, 10:00 to 19:00, one message of a group per number. B [2026-12-25 "WhatsApp campaigns in batches"]
- People who gave us their number may be INVITED to join, once per number and message, by a campaign that says how to stop; never sent repeated promotions. The policy pages say so. (Replaces 2026-11-29 for them, not for riders.) [2026-12-25 "Inviting people who gave us their number"]
- Each order or paid booking gets one review request: the bell, then at most one email. [2026-12-23 "One honest review request"]
- The assistant says it is automated, and never claims we have a part it could not match. B [2026-12-16 "never hides that it is automated"] [2026-12-15 "worked around, never denied"]
- Test messages go only to the founder's own number and inbox. [2026-11-16 "WhatsApp go-ahead"]

## Privacy and legal

- Customers never see which shop supplies them. [2026-11-22 "Customers never see the shop"]
- No Aadhaar numbers anywhere. [2026-11-29 "My Garage v3 adopted"]
- Audio sent for speech-to-text is used once and never stored. [2026-12-20 "Speak to type uses Sarvam"]
- No browser analytics without consent: before the answer nothing is sent or kept on the device, not even the link a visitor came through. B [2026-11-03 "Rulings made while building Phase 1"] [2026-12-24 "Links report in the admin"]
- Orders and goals per link are counted from our own rows, never from what the browser claims; a link is all four of its tags. B [2026-12-24 "Links report in the admin"]
- QR codes hold plain tagged links to our own site, no short links; an address on a printed code has to keep working. [2026-12-25 "Links section"] B [2026-12-24 "Printed QR codes"]
- No average below three reviews, and no invented numbers or reviews. B [2026-12-23 "One honest review request"]
- Vehicle photos come only from free-licensed sources. B [2026-12-02 "My Garage vehicle pictures"]
- Audit rows are never changed or deleted. [2026-12-03 "audit log emptied on live"]

## Copy and wording

- Every text exists in English and Hindi. [CLAUDE 10]
- Customers read "My Vehicles" / "मेरे वाहन", never "My Garage". (Replaces 2026-11-29.) [2026-12-19 "My Vehicles"]
- Coverage text says Chhattisgarh; Raipur only where it is a fact. [2026-11-22 "coverage copy says Chhattisgarh"]
- A person's name is shown exactly as typed. [2026-12-13 "Five founder fixes"]

## Design and UI

- No tick on a selected, saved or active control. [2026-12-13 "No tick marks on selected controls"]
- Text fields never get a ring or outline; only their border changes. (Replaces 2026-12-10.) [2026-12-13 "text-field focus is a border colour"]
- No emoji as icons; new tiles use the existing category icon style. (Replaces 2026-11-01.) [2026-12-02 "No emoji as icons"] [2026-12-20 "Service icons use the category sprite"]
- Moving inside the site never feels like a reload, and every opened panel can be closed. [2026-11-16 "No page may feel like a reload"] [2026-11-16 "Next builds, WhatsApp ready"]
- The theme follows the device until the visitor chooses. (Replaces 2026-11-23.) [2026-12-02 "Audit batch A fixes"]
- Everything works on small phones and short laptops. [2026-12-10 "Fits every screen"]
- Admin menu names: "Mechanic Network", "Customers' vehicles", Refunds in Operate after Support. A customer's own page stays "My Vehicles". (Replaces 2026-12-13.) [2026-12-25 "Admin: names, search, Home"]
- The admin is designed for 1280 x 575: the content of a screen (its first box) starts at 200 px or higher, one "…" menu in the header, one tab row under the title, a filter row only over more than eight rows. B [2026-12-25 "Admin: the founder's window"]
- An empty admin queue says when the last one came in and offers one step; no filters over nothing. "Visitors" means devices that allowed analytics without our own, everywhere. B [2026-12-25 "Admin: the founder's window"]
- A new admin tab gets an address and its search words in the same change; Home says "Everything is clear" only when nothing waits for a person. B [2026-12-25 "Admin: names, search, Home"]

## Performance

- 180 KB of JavaScript a page is a gate, weighed on the build customers get, on twelve pages. The way past it for a security update is a dated repository variable: a rule, not a lock, so agents ask the founder and never set it. [CLAUDE 6] B [2026-12-24 "The checks stand on the build customers get"]
- Links prefetch on hover, focus or touch, never on sight. B [2026-12-15 "Idle catalogue reads cut"]
- Phones get product photos of at most 800 px. [2026-12-03 "phone photo cap"]

## Security

- `/admin` is a 404 for everyone who is not staff; its cookie is a hint, never a permission. [2026-12-22 "/admin looks like it does not exist"]
- A change to the database pool or driver needs a risk note, a watched two-hour run and a rollback. (Replaces 2026-12-10.) [2026-12-13 "Database pool settings are guarded"]
- Staff reading the admin have 300 requests a minute of their own; writes, customers and public routes keep their limits. B [2026-12-25 "Admin: the founder's window"]
- A paid AI call that may already be billed is never sent again. B [2026-12-22 "Dependabot batch"]
- Sign-up asks for one robot check, one SMS code, and the password once: a confirmed code stands in for Cloudflare for that account and number, ten minutes, never for staff. [2026-12-24 "Lighter sign-up"]
- Numbers that asked for a code are deleted after 30 days and never stand in the audit log, a log line or an event; numbers of finished accounts are masked in that list. The privacy text names the days. [2026-12-24 "Lighter sign-up"]
- A failed sign-in step always records its code, and an update of `@firebase/auth` ships only with `e2e/sign-up-never-stuck.api.ts` green. B [2026-12-24 "A sign-in never fails"]
- Settled, do not propose again: new Razorpay keys, Cloudflare in front of the site, an extra staff code for risky actions. [2026-11-24 "Razorpay live keys are not rotated"] [2026-11-14 "Security review of 20 attack classes"] [2026-12-09 "no step-up"]
- The repository is public: fix a hole before describing it. B [2026-11-15 "Repository public for now"]

## Releases and tests

- Migrations are applied by hand before the code that needs them. [2026-11-13 "Hosting: Docker"]
- An admin setting ships with the code that reads it; a rule that is always on is not shown as a switch. Two exceptions, both saying so in their help text: `delivery.document_retention_days` (read by nothing yet) and `ustaad.loc.allow_exact_optin` (read, changes nothing today). [2026-12-24 "Admin settings do what they say"]
- Locally run the affected tests; GitHub runs everything. [2026-12-22 "Test clean-up and affected-only"]
- Every browser spec runs before a release; a red test is fixed or filed, never weakened. [2026-12-22 "Browser tests run before each release"]
- No new demo code: the founder dropped demo mode, and it goes in stages. (Replaces 2026-11-14.) B [2026-12-23 "Demo mode is dropped"]
- A production build names its data and sign-in mode, or it stops; a new page gets its line in the Hindi crawl of the real build (`apps/web/e2e/real/hindi-pages.ts`). B [2026-12-24 "The checks stand on the build customers get"]

## Working with the founder

- "Our design" means the exact approved demo; when the words allow two readings, ask. [2026-11-29 "rebuilt to the approved demo"]
- Restyle the real pages and invent nothing. B [2026-11-25 "Admin round 2"]
- No AI attribution in commits. [CLAUDE 12]

## Said by the founder, not yet in decisions.md

Passed on by the lead. Add a dated entry, then move the line up.

- Ordering or booking without an account: not now. (The entry is on the checkout branch.)
- No claude.ai artifacts: local demos and chat summaries only.
- Never request many live pages at once. (Only the incident is recorded: 2026-12-21 "Server-side API calls".)

## Superseded: do not follow the old one

Old (date) → in force (date).

**Money and area**

- Cash on delivery for every verified customer (2026-11-14) → approved ones only (2026-11-26)
- Verified email needed to order (2026-10-31) → phone only (2026-11-14)
- Customer price from the nearest shop (2026-11-01) → set by the admin (2026-11-13)
- Reserved stock, cart capped at stock (2026-12-09) → not tracked (2026-12-10)
- Bulk quotes paid in cash only (2026-11-14) → online too (2026-11-16)
- Seller's details on the invoice (2026-11-22) → never (2026-11-23)
- Nobody marks their own refund paid (2026-12-18) → a super admin may (2026-12-20)
- Raipur PINs only (2026-11-14) → all Chhattisgarh (2026-12-09)
- "1 day in selected PINs" (2026-12-15) → "within 24 hours" in Raipur (2026-12-20)
- Roadside where help is near (2026-12-09) → every PIN → chosen districts (both 2026-12-10)
- Roadside by workshops only (2026-11-24) → mechanics too (2026-12-10)

**Partners and mechanics**

- Workshops may join the network (2026-11-30) → approved mechanics only (2026-12-06)
- Izzat, six levels (2026-11-26) → Hunar Points, five levels (2026-12-08)
- Realistic preview names, no tag (2026-12-03) → neutral names, "Example" (2026-12-18)
- Partner PIN must be served (2026-12-09) → any Chhattisgarh PIN (2026-12-21)
- Rejection by email only (2026-12-10) → WhatsApp and bell too (2026-12-22)
- Workshop application through support (2026-12-09) → a real form (2026-12-17)
- Trade account form (2026-11-22) → "Ask for a bulk price" (2026-12-06)

**Assistant and screens**

- Assistant off (2026-11-26) → on (2026-12-01); WhatsApp replies off (2026-12-06) → on for all (2026-12-14)
- One sign-up invite per chat (2026-12-14) → at most three in 24 hours (2026-12-15)
- "My Garage" (2026-11-29) → "My Vehicles" (2026-12-06)
- Product photos on its shelf (2026-12-06) → brand-free pictures (2026-12-09)
- Light theme by default (2026-11-23) → follows the device (2026-11-27)
- Emoji on tiles (2026-11-01) → one icon set (2026-12-02)
- No focus sign at all on text fields (2026-12-10) → the border changes (2026-12-13)
- Recently viewed with a Pause button → one short drift, no button (both 2026-12-13)
- Full-height chat on phones → a 78 % sheet (both 2026-12-02)
- A brand never repeats in the shop order (2026-12-06) → best score first (2026-12-18)

**Sign-in, platform and process**

- Phone code at every sign-in (2026-10-31) → once, then password (2026-11-01)
- 15-minute lock (2026-11-09) → growing waits (2026-12-03)
- Staff session of 12 hours (2026-11-09) → 7 idle days, 30 at most (2026-12-09)
- A password change signs out other devices (2026-11-22) → only when chosen (2026-11-29)
- No Firebase key file on the server (2026-11-13) → a mounted file (2026-11-14)
- Vercel and Cloud Run (2026-10-31) → Docker on AWS (2026-11-13)
- Supabase Realtime (2026-10-31) → Firebase pings (2026-11-01)
- Upstash (2026-10-31) → our own Redis (2026-11-24)
- Product photos on Supabase (2026-11-15) → Cloudflare R2 (2026-12-08)
- Pool lifetime 6 hours (2026-12-10) → 1 hour (2026-12-13); self-healing pool (2026-12-13) → plain pool (2026-12-14)
- Catalogue cached 60 seconds (2026-12-08) → 600 (2026-12-15)
- No search indexing (2026-11-18) → open (2026-11-19)
- Features built "in the demo too" (2026-11-14) → nothing added to it (2026-12-23)
