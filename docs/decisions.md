# Decisions log

Append-only. Newest at the bottom. Each entry: date, decision, reason, alternatives considered.

## 2026-10-31 — Brand

- **Decision:** Brand is **MechDost** (not "AutoMart"). Tagline "YOUR AUTOMOTIVE CONNECTION". Legal footer: SHOURYA INTEGRATED SERVICES PRIVATE LIMITED. Support phone 7978776551. Registered address C-605, 6th Floor, Salasar Greens, Sarona, Tatibandh, Raipur 492099. GSTIN 22ABVCS4888H1ZL, CIN U47912CT2026PTC021411 (from concept Contact policy; verify before publishing).
- **Reason:** User confirmed; design, names and copy of the concept must be kept.

## 2026-10-31 — Design fidelity

- Reproduce the concept site's design, section names and copy. Hidden/legacy sections of the concept (service desk, garages, vehicle discovery, academy, product lens, assistance, mechanic network, FAQ, trust strip) are part of the build in later phases. Only prototype disclaimers are removed.

## 2026-10-31 — Stack

- **Frontend:** Next.js 15 App Router, React 19, Tailwind + shadcn/ui, one app for storefront + account + partner portals + admin (option B1).
- **API:** Hono (TypeScript, Node 22; **Node 24 LTS since 2026-11-13**, see that entry) as a separate service with OpenAPI; deploy Cloud Run `asia-south1`. Alternatives considered: NestJS (heavier), Fastify, Go, Rust/Axum (fastest runtime but ~1.5–2× slower delivery; may host hot paths later), Next route handlers only (bad for mobile), Supabase-only (awkward workflows).
- **DB:** Supabase Postgres (ap-south-1) + PostGIS, Drizzle ORM. **Realtime/Storage:** Supabase (realtime superseded 2026-11-01 → Firebase Realtime Database pings; Storage stays Supabase). **Cache/rate-limit:** Upstash Redis. **Jobs:** pg-boss.
- **Monorepo:** Turborepo + pnpm; `packages/shared` reused by a future React Native app.
- **Hosting:** Vercel `bom1` (web), Cloud Run Mumbai (API), Supabase Mumbai.

## 2026-10-31 — Authentication

- Firebase Authentication. **Phone OTP is the primary sign-in for every role.** Email is collected at signup and verified once via link (receipts, invoices, recovery). Both phone and email must be verified before placing orders / booking / acting as a partner. Admin/staff additionally allow-listed in `staff` table with role scopes. Dev: Firebase Auth Emulator, test OTP 123456.

## 2026-10-31 — Scope and phasing

- Core first: storefront, cart/checkout, orders with admin routing and shop accept/decline, workshops + location-first service requests, partner applications, support, admin analytics, RBAC and e-commerce basics. Then extra modules (vehicle discovery, academy, product lens, roadside/pickup, mechanic network). Feature menu choice: **all table-stakes + differentiators now; "later" items (EMI/BNPL, subscriptions, fleet accounts, ONDC, GBP import) deferred.**
- Multi-city readiness built in from day one (city/zone/pincode tables, city-scoped settings and staff).

## 2026-10-31 — Providers (set up later; do not over-invest now)

- Messaging: MSG91 most likely (OTP/SMS/WhatsApp), Twilio possible. Payments: Razorpay (test mode during build). Email: Resend. Maps: MapLibre + OSM tiles; address autocomplete provider TBD (Ola Maps / Google Places).

## 2026-10-31 — Backend framework

- **Hono (TypeScript)** confirmed over Rust/Axum (Rust ~1.5–2× slower feature delivery; may host hot paths later behind the same OpenAPI contract). One Next.js app for all surfaces (B1).

## 2026-10-31 — Feature menu

- All table-stakes (TS) and differentiator (D) items from `research/industry-features.md` are in scope; "later" items (EMI/BNPL, subscriptions, fleet accounts, ONDC, Google Business Profile import) deferred.
- E-commerce baseline (`research/ecommerce-baseline.md`): P0 at launch, **P1 documented in full so any item can be pulled forward at any time**, P2 later.

## 2026-10-31 — Customer account (P0 details)

- Search: **Postgres full-text + trigram at launch**, API designed so **Meilisearch** drops in later (important planned upgrade; revisit when SKUs > ~20k or second city).
- Signup: phone OTP → name + email → verify email once (3 screens). Profile later: name, email (re-verify), phone (OTP to old and new), language.
- Addresses: pincode-first (auto-fill city/state, serviceability check) **plus "use my current location" (GPS)**, then the customer writes the full address in detail; label, contact name/phone per address; map pin used for doorstep/pickup.
- Vehicles: type, make, model, variant, year, fuel, registration, odometer; primary vehicle drives fitment badge/filter; service history and next-service reminder per vehicle. (May change later.)
- Order/booking history: timeline, reorder, cancel/reschedule within policy, **plus filters by vehicle/date and a search box**.
- Support: in-app tickets linked to order/booking with quick issue picks, photos, threads, status, grievance-officer details + 48 h acknowledgement. (WhatsApp handoff: pending.)
- Notifications: in-app + email at launch; SMS/WhatsApp templates built and wired but **off until MSG91 is set up**; transactional always on, promotional opt-in, per-channel toggles.
- Privacy: self-serve deactivate (30-day undo) or delete request; consent log per purpose with withdraw; cookie banner declines non-essential by default; **every deletion is routed to support for final confirmation** before execution; orders anonymised but retained for GST.

## 2026-10-31 — Catalogue, recommendations, analytics

- **Cart recommendations (P0)**: rules (fits-your-vehicle, complementary: oil→filter, battery→fitting, tyre→alignment), "frequently bought together" from our own co-purchase data, admin-curated bundles; shown in cart drawer, product page, checkout; data model ready for an ML ranker later.
- **Analytics (P0)**: first-party event store in our Postgres (`events` table, partitioned; session, user, device, city, vehicle context; **every user action tracked**: page views, searches, clicks, cart, checkout steps, booking steps, partner actions) **plus self-hosted PostHog** for funnels, session replay, feature flags; export to ClickHouse/BigQuery when volume grows.
- Reviews: verified purchase/service only; **admin approves before publish** and has full rights to edit, hide, remove; partner reply; photo reviews in P1.

## 2026-10-31 — Admin control, checkout, partners, security, language

- **Admin has complete control over customisation**: CMS for every banner, headline, helper text, FAQ, policy; show/hide and reorder home sections; categories/tiles/icons; city settings, timeouts, windows, fees; feature flags; notification templates; navigation menus. Theme colours/fonts fixed in code (no theme editor, no page builder at launch).
- **Multi-seller carts auto-split** into per-shop sub-orders at checkout (one payment, one parent order); admin routes each sub-order; customer sees grouped tracking.
- **COD rules** (if COD enabled): per-order cap (default ₹5,000, per city), OTP confirmation, optional COD fee, auto-off for customers with RTO history, admin can block pincodes/customers, per-category exclusions.
- **Partner KYC**: light KYC (application form + GSTIN or declaration, PAN, bank account, shop photos, location pin) with admin manual verification (call/visit); penny-drop and e-sign in P1.
- **Staff security**: four-eyes approvals above a threshold and masked PII for support are built in; **staff 2FA (TOTP) is built and enforced automatically once staff accounts beyond the founders are added**.
- **Hindi**: English **and Hindi at launch** (all copy externalised; ~1,500 strings + Hindi notification templates; Hinglish search synonyms).
- **Workshop slots**: hourly arrival slots with per-workshop capacity, opening hours, blackout dates, busy/holiday toggle; customer picks preferred slot, workshop confirms or proposes another.

## 2026-10-31 — Maps

- **MapLibre GL JS with free tiles (OpenStreetMap raster or MapTiler/Protomaps vector free tier)** for all maps (workshop finder, tracking, admin heatmaps), styled with MechDost tokens; no Mapbox. Rendering wrapped in a map adapter so a paid provider could be swapped in later if ever needed.
- **Geocoding and address autocomplete** (reverse geocoding for "use my current location", forward autocomplete for typed addresses) and **routing/ETA**: provider chosen by a **Raipur bake-off (Google Places vs Ola Maps on ~50 real addresses; OSRM/Ola for routing)** during the service-flow build. Until then, dev uses Nominatim/OSRM public endpoints with low rate limits. Workshop coordinates stored in our DB (entered once by admin), never re-geocoded per view.
- Cost: $0 for rendering; geocoding/routing cost depends on the bake-off winner (Ola cheapest; Google Places per session after monthly credit).

## 2026-10-31 — Execution rulings

- **Next.js 16.4.x** (not 15): security research requires ≥16.4.1 / ≥15.5.28. **TypeScript ~6.0.3** (typescript-eslint supports <6.1). **postgres@3.4.9** driver (4.0.0 blocked by the 3-day release-age policy). Details and costs in `progress.md` → Rulings.
- **Code quality (hard rule 14)**: strict type-checked ESLint, Prettier, `pnpm check` gate (2026-10-31, user request).
- **API foundations (2026-10-31)**: role permissions are read from the database (system roles synced from `packages/shared/src/rbac.ts`; admin-defined custom roles supported); only `phone` sign-in tokens accepted; bearer tokens only (CORS without credentials → no CSRF surface on the API); compressed request bodies refused (Node Brotli CVE); in-memory rate limiting forbidden in production; Upstash limiter fails open after 1 s on the general API (OTP endpoints will fail closed — inbox Q18); per-instance 60 s session cache. Details in `specs/13` implementation map.

## 2026-11-01 — Web shell, design direction and demo

- **Design direction (user):** the concept is the theme, not a pixel spec — tokens, fonts, tone, section names and copy stay; layouts may be improved. CLAUDE.md rule 2 updated.
- **Accessible accent:** button accent `#e65325` → `#d2461a` (white text 4.53:1), muted `#657487` → `#5a6a7d`, accent text links `#bf3c12`, form borders `#7f8ea0` (WCAG 1.4.11). Brand accent `#ea5728` kept for logo/icons. Enforced by `apps/web/test/tokens.test.ts`.
- **Dark mode (user):** follows the system preference; a toggle saves the choice per device (localStorage, applied before first paint); dark tokens in `packages/ui/src/tokens.css`; `ink` (text) split from `navy` (brand surface). Both themes contrast-tested.
- **Breakpoints:** page grids change at 760px (concept); the header switches from the bottom tab bar to the full nav at **1024px** (tablets keep the tab bar — the full nav does not fit). Hero stacks below 1024px.
- **Motion (user: "transitions … loading animations"):** CSS-only — route entrance (`template.tsx`), scroll reveal (`animation-timeline: view()`, progressive enhancement), skeletons (`loading.tsx` on dynamic routes only — a root loading boundary turns 404s into 200s), press feedback; shared motion tokens; everything off under `prefers-reduced-motion`.
- **i18n runtime stays on the server:** client islands receive translated strings/localised hrefs as props; only form-heavy flows (cart, checkout, tracking, finder, booking) mount a page-scoped `NextIntlClientProvider`. CSS is inlined (7 KB gz) — mobile LCP 1.96 s → 1.70 s on Slow 4G + 4× CPU.
- **Demo mode (user: partner demo 2026-11-02):** demo catalogue (20 products), 8 Raipur workshops, browser-only cart/orders/service requests (`apps/web/src/demo/*`) with "Demo controls" to simulate shop/workshop actions. Replaced by the API in Phase 1; never extended with real business data.
- **Assistant (user):** floating "Ask MechDost" chat, static intents now, `AssistantTransport` interface for the later API-backed LLM (Anthropic or OpenAI, key server-side) — spec 18, inbox Q19.
- **Bulk orders (user):** customer negotiates in a chat thread **directly with admin**; admin sets the final price as a versioned offer; on acceptance a normal order is created and follows the standard routing/fulfilment workflow — spec 19, inbox Q20.

## 2026-11-01 — Demo polish, round 2 (user feedback during the demo review)

- **Shop filtering is client-side and smooth (user: "the page refreshes and takes me back up"):** chips, dropdown, sort and search share one state; URL updated with `history.pushState` (no navigation, no scroll); Back/Forward restore it; shared links open with matching controls. Server-rendered cards are passed into the client browser.
- **Light-mode hierarchy (user: "hard to tell cards apart"):** page `#edf1f5`, card borders `#d3dbe5`, layered card shadows, input border `#75859a` (3:1 on the new background). Rating star colour token `--color-star` (`#c27803` light, `#f5b041` dark; graphics only — rating numbers use ink).
- **Product artwork:** "blueprint plate" (navy panel, engineering grid, part in line work, brand chip, SKU) until catalogue photos arrive. An ⓘ button on every card opens a native `popover` with specs, fitment, delivery and a link to the product page.
- **Reviews & ratings on every product and workshop (user):** average, distribution, recent reviews, "Write a review" → pending admin approval (spec 08 moderation). Demo ratings are deterministic per slug.
- **Partner applications are real forms (user: "these shouldn't go to WhatsApp"):** `/partners/apply/{seller|garage|mechanic}` → status page `/partners/applications/PA-…` with a review timeline.
- **Workshop map (user: "visual map … completely functional and interactable"):** MapLibre GL 6 + OpenFreeMap vector tiles (Positron light / Dark, no key) behind `WorkshopMap`. MapLibre's worker is copied to `/vendor/maplibre-gl-worker-{version}.mjs` by `apps/web/scripts/copy-map-worker.mjs` (run by `dev`/`build`; immutable cache header) because the bundler does not emit it — without this the map never loads. Interactions: drag, scroll/pinch/keyboard zoom, zoom buttons, full screen, locate me (feeds the finder's distance sort), show all, scale bar; rotation off; two-finger panning on touch screens only (except full screen). Pins are buttons (teardrop + 🔧, name tooltip on hover/focus); popups follow the theme with rating, "View & book" and "Directions" (Google Maps); Escape or a click on empty map closes them. All map UI strings are in the `map` locale namespace.
- **Emoji in navigation (user: "add some emojis to the top bar, the cart button etc."):** decorative emoji next to text labels in the announcement bar, desktop nav (≥1280px), account, language (≥1280px), theme toggle (🌙/☀️), cart pill (🛒), bottom tab bar, shop category chips and home category tiles. Always `aria-hidden` with a real text label; defined once in `apps/web/src/lib/emoji.ts`; admin-managed categories will carry their own emoji (spec 08).
- **Bulk quotes UI (spec 19) in demo mode:** `/quotes/new` (from product page, cart or assistant; minimum **10 units** in total = Q20 default) → `/quotes/QT-…` thread with the active offer pinned and "Accept offer" as the single primary action; accepting a superseded offer is refused; acceptance creates a normal order (stage "placed") that follows the standard workflow. Account lists bulk quotes. The assistant's bulk answer now opens the quote form instead of WhatsApp.
- **Assistant API (spec 18):** `POST /v1/assistant/messages` with the official Anthropic SDK; default model `claude-opus-5-5` with server-side fallbacks, low effort, cached system prompt; 503 when no key, 502 on provider failure, 20 messages / 10 min per IP; message text never logged. Provider interface ready for an OpenAI adapter (Q19).

## 2026-11-01 — Demo sign-in, account and portals (user: "create the logins now, just a fake one, I'll link Firebase later"; "the accounts section … so much to improve")

- **Demo sign-in** mirrors spec 01: `/login` → phone (+91, Indian mobile validation) → 6-digit code (always **123456**, like the Firebase emulator; 30 s resend timer) → new numbers add name + email and become customers. `?next=` is followed only for same-site paths (open-redirect guard). Session + accounts live in the browser (`apps/web/src/demo/session.ts`); Firebase phone auth + `GET /v1/me` replace it in Phase 1 with the same screens.
- **Seeded logins** (one per role, shown as chips on `/login`): customer Ravi Sahu 9876543210 · shop owner Rakesh Sharma 9000000001 (Sharma Auto Parts) · shop owner Anil Verma 9000000004 (Raipur Battery Point) · workshop Imran Khan 9000000002 (Telibandha Car Clinic) · admin MechDost Operations 9000000003. Partners and staff are never created by sign-up (admin approval only).
- **Account area** `/account/{overview|orders|services|quotes|vehicles|addresses|profile}`: section nav (sidebar ≥1024px, scrolling chips on phones), overview with verified badges, stats, primary vehicle and recent activity; vehicles and addresses CRUD (max 10 each, one default address); profile edit (phone change needs double OTP — Phase 1). Signed-out visitors see a sign-in card plus this device's activity; partner/staff roles are sent to their portal. Header shows the signed-in person's initial + first name from 420px.
- **Portals (demo):** `/admin/{overview|orders|services|quotes|applications|reviews}` — KPIs, order routing with ranked shop suggestions (category coverage → acceptance → speed; shops that declined are excluded), reroute after decline/timeout, reject with an editable customer message, reassign declined service requests, bulk-quote desk (chat as MechDost + offer builder; discount shown for information — superseded by Q20 below), partner applications, review moderation. `/partner/shop` — offered orders with a **15-minute** accept timer, accept / decline with a reason, then packed → out for delivery → delivered. `/partner/workshop` — propose date, slot and cost range (+ note) or decline, then vehicle received → work → ready.
- **Order assignment model (demo, mirrors spec 04/14):** `shop: {slug, status: offered|accepted, expiresAt}`, `declined[]`, `rejection`; transitions only from the right state (repeat/stale actions are no-ops), one active assignment per order. Customer order page shows the fulfilling shop or the rejection message.
- Portal role checks in the browser are presentation only; the API enforces permissions (spec 13).

## 2026-11-02 — Home page polish (user: "visually the site needs a lot more improvement")

- Home order: hero → trust strip (emoji) → categories → popular products → **"How your order reaches you"** (blueprint band: 🛒 you order → 🧭 MechDost picks a shop → 🏪 the shop confirms within 15 min → 🚚 delivered, dashed road vertical on phones / horizontal ≥1024px, CTA + bulk-price link) → "Know the work. Approve the cost." → **top-rated workshops** (3 cards) → **FAQ** (6 questions, native `<details>`, FAQPage JSON-LD) → partner teaser.
- The FAQ restores the concept's `.automart-faq`, which never rendered (concept bug #6). Copy lives in the locale files; it becomes admin-editable content blocks in Phase 1 (spec 08, rule 8).
- All new sections are Server Components with no client JS (home JS budget, spec 16).

## 2026-11-01 — Inbox walkthrough (user: "I'm here to answer the questions")

- **Bulk quotes (Q20):** minimum **10 units** in total; no value threshold. The price is settled by negotiation: **no discount cap and no second-approver gate** (supersedes the 15% four-eyes default). The admin offer builder shows "N% below list price" as information only; offers stay audit-logged.
- **Redis outage (Q18):** confirmed split — general API fails open (WAF still protects), OTP send/login fails closed.
- **Legal details (Q15):** GSTIN 22ABVCS4888H1ZL and address C-605 Salasar Greens, Sarona, Tatibandh, Raipur 492099 confirmed; CIN and grievance officer name to come.
- **Skill (Q16):** `obra/superpowers` confirmed as the "ux superpower" skill.
- **Demo data (Q21):** stays on locally and in previews; switched off before public launch (date TBD, ask before going live).
- **Tooling (Q13, Q14):** leave the Supabase MCP read-write on the dev project and the GitHub plugin unconfigured; plain `git push` is used.
- **Deferred by the user ("decide later"):** payment methods (Q2), post-purchase P1 items (Q1), assistant provider (Q19), vehicle master source (Q10), commission/payouts (Q11), WhatsApp handoff (Q9). Accounts not yet created: Firebase (Q3), Upstash (Q4), Turnstile (Q5), Resend (Q7), Razorpay test (Q8), GCP/Vercel (Q17) — the defaults in `questions-for-user.md` stay in force.
- **Map tiles (Q6):** withdrawn — OpenFreeMap needs no key.

## 2026-11-01 — UI pass: footer, empty states, partners (user: "the ui can improve a bit more")

- **Footer** (every page): help card (WhatsApp/call) beside four link columns — Shop (all products, tyres, batteries, lubricants, bulk price) · Vehicle care (workshops, vehicles, service requests) · Your account (sign in, track an order, bulk quotes, cart) · For partners (become a partner, three application forms) — then a legal row with operator, **GSTIN and registered office** (confirmed, Q15), theme toggle, credits. Links only to pages that exist; becomes admin-editable navigation in Phase 1 (rule 8).
- **Empty states** follow one pattern: emoji in an accent-soft circle, one plain sentence, one next action. Cart: "Shop products" plus category shortcuts as quiet secondary links. Account lists (orders, service requests, bulk quotes): dashed card with the list's next action; the action moves to the heading row once the list has items.
- **Partners page**: each partner type shows an emoji, three concrete benefits and its application button, followed by "How joining works" (apply → we verify → set up → go live) and the support number.
- **Workshops promise strip** gains emoji (🔍 👍 📒). No new colours, fonts or radii (rule 2).

## 2026-11-01 — Admin site customisation, demo first (user: "demo now, real later")

- Admin can change, without code: announcement bar and home headline text (English + Hindi), home section order and visibility, which 3–6 categories appear on the home page and their emoji, the shop acceptance time, the bulk quote minimum, the delivery fee and the free-delivery threshold. Details in spec 08 "Site customisation".
- Settings apply to new orders only (timer fixed at offer time, fee snapshotted on the order); every change is validated, version-checked per area and audited.
- The home page stays a static Server Component: layout via a pre-paint CSS script, text/emoji/numbers via tiny client islands. Phase 1 replaces both with the content API + ISR.
- Copy that states these numbers ("within 15 minutes", "10 or more", "from ₹999") now renders the live setting.

## 2026-11-01 — Sign-in: phone OTP once, then password; encryption (user decision)

User: "the first time it will ask the user for the phone number, then they enter their OTP, then name, email, password, confirm password"; "if they have forgotten their password … either OTP via phone number or a link by email, whichever they prefer"; "the passwords and database need to be properly encrypted". **Supersedes** 2026-10-31 "Phone OTP is the primary sign-in for every role".

- **Sign-up (once):** phone → one-time code → name, email, password, confirm password. Accounts are only ever created by phone sign-up, so every account has a verified phone (`ensureUser` refuses to create a user without one: `PHONE_SIGNUP_REQUIRED`). Email is still verified once by link.
- **Sign-in:** phone number **or** email + password. Staff (admin roles) also enter a code sent to their phone every time (staff 2FA, as decided 2026-10-31).
- **Forgot password:** the person chooses a **code to their phone** (then sets a new password) or a **reset link by email** (single use, 30 minutes).
- **Password rules** (NIST SP 800-63B-4 / OWASP): no composition rules; minimum 8 characters (Q22: NIST asks 15 when the password is the only factor), maximum 64 (graphemes), blocklist of common and context-specific values (name, phone, email); show/hide toggle; paste allowed; no forced rotation.
- **Abuse:** one identical message for unknown account and wrong password (no enumeration); 5 failures per account in 15 minutes → 15-minute lock; per-IP limits and Turnstile on the API; password sign-in fails closed when Redis is down (Q18 split).
- **Production design:** Firebase Auth stores the password (scrypt). All password sign-ins go through `POST /v1/auth/password` (looks up phone → account, checks the password with Firebase server-side, enforces limits, mints a Firebase custom token). The API accepts only `phone` and `custom` tokens, so direct Firebase password sign-ins cannot bypass the limits.
- **Encryption:**
  - **In transit:** TLS required on every non-local database connection (`tlsFor`), verify-full with `DATABASE_CA_CERT`; HTTPS/HSTS everywhere.
  - **At rest:** Supabase AES-256 disk and backup encryption.
  - **Field level:** AES-256-GCM (`packages/db/src/crypto.ts`) for sensitive columns: `shops.pan_enc` (+ `pan_index` blind index, unique), `partner_applications.kyc_enc`, `refunds.destination_enc`, `staff_security.totp_secret_enc`. CHECK constraints make Postgres reject plain text in those columns. Keys come from `DATA_ENCRYPTION_KEYS` / `DATA_ENCRYPTION_KEY_ID` / `DATA_INDEX_KEY` (Secret Manager in production, rotation by key id).
  - **Passwords:** hashed, never encrypted or stored by us.
  - Phone and email stay plain (needed for lookups and uniqueness) and are protected by RLS, least-privilege roles, masking for support staff and the at-rest encryption.
- **Demo:** browser-only; passwords hashed with PBKDF2-SHA-256 + random salt via WebCrypto; demo logins use the password `Raipur@2026`, staff code `123456`.

## 2026-11-01 — No wallet; MechDost Coins; no returns or exchanges (user decisions)

- **No wallet** (user: "a wallet … would take some legal stuff"). A money wallet would be an RBI prepaid payment instrument; we avoid it entirely. Refunds always go to the original payment method (bank/UPI for COD); `refunds.mode = 'wallet'` removed.
- **MechDost Coins** instead (user: "a loyalty bonus … coins … used to get discounts"): no cash value, not purchasable or transferable, never paid out, only an order discount. Value per coin and the maximum share of an order are admin settings (defaults ₹1 and 10% of products; never delivery). Coins used on a cancelled/rejected order come back as coins. **How coins are earned and claimed: user decides later (Q24)**; until then admins grant coins by hand (audited). Spec 20.
- **No returns, no exchanges** (user: "a no refund, no exchange policy … only exceptions would be like in case a part is faulty, and this too would be through support tickets"). Change of mind, wrong part ordered or no longer needed → not accepted. **Faulty, damaged or wrong item delivered** → support ticket with photos within the claim window (default 7 days from delivery, Q25) → support replaces or refunds.
- **Required by law and kept:** under the Consumer Protection Act 2019 and E-Commerce Rules 2020, an order we cannot fulfil (rejected, no shop, cancelled before packing) costs the customer nothing (COD) or is refunded in full (online). The policy is shown before purchase on product pages, checkout and `/policies/returns`, linked from the footer.
- Supersedes: spec 05 return/replacement/exchange self-service flows, and spec 17 F "wallet". Q1 partly answered: exchanges = no; disputes and order chat still open.

## 2026-11-01 — Proof of delivery with a customer code (user: "the customer has to verify it by giving the OTP to the delivery guy … like any e-commerce site does")

- When the shop marks an order **out for delivery**, a 4-digit **delivery code** is issued to the customer: on the order page now; SMS/WhatsApp with spec 10.
- The delivery person enters it in the shop portal; **only the right code marks the order delivered**. There is no plain "Mark delivered" any more.
- **5 wrong codes lock it** (stops guessing 10,000 codes); the shop is told to call support.
- **Exception:** staff may confirm without the code only with a written reason (≥ 5 characters), audited in the same transaction and shown on the order ("confirmed by MechDost support").
- **Database:**
  - `shipments.delivery_code_enc` (AES-256-GCM, so the customer can view it again), `delivery_code_attempts` (0–5), `delivered_via` (`code`|`override`), `delivered_at`, `override_reason`, `override_by`.
  - CHECK: status `delivered` requires a verified code or an override with reason + staff.
  - Codes compared in constant time; wrong tries counted with compare-and-set.
  - Migration 0008.
- **Customer safety copy:** "Give this code only after you have received your order and checked the parts"; "MechDost will never ask for this code on a call or message".
- Service requests (workshop pickup/drop) can reuse the same proof later.

## 2026-11-01 — Admin partner controls, research adoption, pricing, maps, ML-ready data (user decisions)

- **Partner pause/suspend** (user: "admin should have complete control … suspend or pause any workshop, seller or mechanic's account"): built for shops, workshops and mechanics with a partner-visible reason and history. Paused = no new orders/bookings, current work continues, still listed ("not taking bookings"). Suspended = hidden from customers, no new work, portal locked with the reason. Reactivate restores. Real DB: `shops.status` gains `paused` with `status_reason`, `status_changed_by/at`, `paused_until` and a CHECK that paused/suspended need a reason; append-only `partner_status_events` (shops now; workshops/mechanics when their tables exist); `setShopStanding` with CAS + history + audit in one transaction.
- **Adopted from research/admin-console.md** (user: "the idea of availability and standing is good, scorecards sounds good, customer blocking seems good"):
  - _Availability_ (partner-controlled busy/holiday) is separate from _standing_ (staff-controlled).
  - _Partner scorecards_ (acceptance, time-to-accept, cancellations, fault claims) are visible to partners, with minimum sample sizes and a human confirming any enforcement.
  - _Customer blocking_ has three levels (COD-only, no orders, full).
  - Still to confirm: pause end dates, the warning ladder and two-admin offboarding (Q28).
- **Supabase plan:** stay on the **free plan for now** (user); revisit Pro before launch or when Realtime quotas bind.
- **Real-time** (research/realtime.md; **transport reopened** by the user the same day: "find alternatives for supabase realtime, maybe our own backend and api … we even have firebase", see research/realtime-alternatives.md; the thin-ping + refetch pattern stays whatever the transport). **Recommendation after the alternatives study:** Firebase Realtime Database as a per-user inbox of thin pings, published by an outbox relay in the pg-boss worker after commit, polling (ETag/304) first and as fallback, all behind a `LivePublisher` adapter; own SSE on Cloud Run is plan B; Supabase Realtime only if we move to Pro. **APPROVED by the user 2026-11-01 ("yeah go with firebase")**; it replaces the 2026-10-31 "Realtime: Supabase" stack line and touch specs 10, 13, 16, 19: Supabase Realtime **Broadcast from the database** (thin "changed" pings on private per-user/shop/workshop/city topics, refetch through the API), cache-tag revalidation for catalogue/content, no connections for anonymous shoppers. Suspension latency (60 s session cache) is open (Q29).
- **Pincode-wise prices** (user: "different shops can have different prices and the order would most probably be routed to the nearest shop … set by the admin portal; will talk more later"): a customer's price for a product = the selling price of the shop that would serve their PIN (nearest covering shop with stock), from `shop_inventory` + `shop_pincodes`; admin sets prices per shop. Details pending (Q26).
- **Product Lens** (barcode scanner) **parked**: "not practical at this stage" (user). Removed from the near-term plan (spec 17 C).
- **Hybrid map** (user: "satellite view + roads and names"): Map/Satellite switch on workshop maps; satellite imagery underneath, OpenFreeMap roads and labels on top. Imagery is configuration (`NEXT_PUBLIC_SATELLITE_TILES` / `_ATTRIBUTION`); the local demo uses Esri World Imagery with its credit; **production needs a licensed provider** (Q27): Esri and MapTiler free tiers are not for commercial use.
- **Password minimum 8 characters** (Q22 answered) with blocklist + lockout; **coins are never paid out**, discount only (user re-confirmed).
- **ML/AI-ready data** (user, "important rule"): hard rule 16 in CLAUDE.md, details in `docs/conventions/data-for-ml.md`.

## 2026-11-01 — Domain: mechdost.com (user)

- The user bought **mechdost.com**. Production web = `https://mechdost.com` (`www` redirects to the apex), API = `https://api.mechdost.com` (Cloud Run custom domain or load balancer), email sender `no-reply@mechdost.com` via Resend; support/grievance mailbox on the same domain later. Earlier placeholders (`mechdost.in`) replaced.
- Setup needs the user's registrar/Vercel/Resend access, so it is queued (Q30): DNS for Vercel and the API, Resend SPF/DKIM/DMARC, CAA, HSTS preload only after launch, and Firebase authorised domains + email action links on the domain.
- **Promotions & referrals research** written (`docs/research/promotions-referrals.md`): one campaign engine with a fixed discount order, the 1 Jan 2027 E-Commerce Amendment Rules (30-day prior price, "Sponsored" labels, dark-pattern self-audit; daily price history must start by 1 Dec 2026), referral rewards paid in coins after delivery-code confirmation and a hold, layered abuse controls and DB uniqueness. Owner questions Q31–Q46. Not built yet. **Referrals are on hold**: the user will discuss referral codes later (Q47); nothing referral-related is built until then.

## 2026-11-01 — WhatsApp research (user asked: "is it better if we just get our own meta api and use their costing?")

- Study: `docs/research/whatsapp.md`. **Recommendation (pending the user, Q49–Q63):** Meta WhatsApp Cloud API **direct** for transactional/utility and later OTP (no markup, no monthly fee, Meta-hosted; we add a signed webhook route to the Hono API and an adapter behind the notification outbox); inbound WhatsApp messages become support tickets in the admin console (would settle Q9); marketing later via Meta's Marketing Messages API with opt-in. BSP (MSG91, else Interakt) only if a no-code inbox/campaign tool or keeping the existing Business-app number is wanted.
- Prices before GST (from providers quoting Meta's INR card; Meta's own file did not load — verify): utility ≈ ₹0.115, authentication ≈ ₹0.115, marketing ≈ ₹0.863 per delivered message. Est. direct cost ≈ ₹0.6k / ₹6.3k / ₹64k per month transactional-only at 1k / 10k / 100k orders.
- Deadlines if adopted: business verification (limit 250 → 2,000 users/day), India local storage set before number registration, Meta billing in INR by 31 Dec 2026.
- Supersedes the earlier assumption "WhatsApp via MSG91" (line in the stack section) once the user rules.
- **2026-11-02 RULING (user: "i want the cheapest option for the whatsapp messages"): Meta WhatsApp Cloud API direct.** No BSP fee or markup. MSG91 remains for SMS/DLT only (pending #6 narrows to SMS). Cost rules that follow: utility templates for order updates (never marketing category for transactional), the free 1,000 service replies per month used for support, in-app/email/push first and WhatsApp only for events the customer must act on (order confirmed, out for delivery + delivery code, estimate approval, ticket reply); marketing off at launch.

## 2026-11-02 — Hindi everywhere: content data, map labels, coverage gate (user: "its in hindi but i still see quite some stuff in english … it shouldnt happen anywhere … have it properly checked from now on")

- **Rule (CLAUDE.md hard rule 10):** on `/hi` nothing user-visible is English except brand/model names, units and technical tokens, codes, "MechDost" and user-typed text. Business and locality names are transliterated (user). Details and the allowlist: `docs/design-system.md` § Hindi content.
- **Demo content:** per-locale overlays next to the data (`apps/web/src/demo/i18n/hi.ts`: `PRODUCT_HI`, `SERVICE_HI`, `WORKSHOP_HI`, `SHOP_HI`, `AREA_HI`, `DAY_HI`) + typed helpers (`localize.ts`: `localizeProduct/Workshop/Shop/Service/Area/Hours`, `productNameFor`… for snapshots). Snapshots (orders, requests, quotes) keep the English text they were created with; screens look the translation up by stable id. Search matches English and Hindi in both locales.
- **Localised content columns (real DB):** per-locale **column pairs** (`name` + `name_hi`, `description` + `description_hi`, `title_hi`, `address_hi`, `highlights_hi`…) on the tables that hold customer-visible text, not a generic `translations` table. Why: two fixed launch languages; columns are typed, NOT NULL-able, indexable in the same `tsvector` (bilingual search without joins), cheap to read (no join per list row) and obvious in admin editors (en/hi side by side, missing Hindi flagged). Revisit (move to `jsonb` per field or a `content_translations(entity, id, field, locale, text)` table) only if a third language is planned. Specs 02 and 06 list the fields. **Migration 0017 (2026-11-03):** `products.spec_summary/_hi`, `compatibility/_hi`, `highlights/highlights_hi` (text[], CHECK ≤ 8 and Hindi list empty or aligned line by line), `shops.name_hi`, `address_line_hi` (categories/products already had `name_hi`/`description_hi`); repo `missingHindi()` lists what still shows English on /hi for the admin editors, `localized(en, hi, locale)` is the API fallback. Workshop/area/service `_hi` columns come with their tables (Phase 2).
- **Map labels:** `localizeLabels(style, locale)` prefers `name:hi` then `name` (Hindi) / `name:en`, `name_en`, `name` (English); refs stay. Devanagari renders via the browser (MapLibre 6.16 ≥ 6.15), no glyph change. Roads without `name:hi` in OSM keep their local name (inbox Q64, default: show).
- **Gate:** `apps/web/e2e/hindi-coverage.spec.ts` (every `/hi` page incl. signed-in customer/shop/workshop/admin with seeded records; fails with page + words) + `test/content-i18n.test.ts` + `test/map-styles.test.ts`. User-typed text is marked `data-user-content`; deliberately English text carries `lang="en"`.
- Copy fixes found by the gate: footer operator name and registered office (now per locale via `companyFacts`), "MechDost Partner" eyebrow (was inline), address card "Raipur" (was inline), MapLibre popup close/marker/feedback labels, "FAQ" → "सवाल-जवाब", account phone note no longer names the vendor (Firebase) in either language; default address label stored empty and shown translated ("Home"/"घर").

## 2026-11-03 — Rulings made while building Phase 1 server pieces (recorded so they are not decided twice)

- **PIN price = nearest covering shop with stock** (decision 2026-11-01, Q26 default) is what the catalogue and checkout APIs implement; spec 02 had drifted to "lowest" and was corrected. Without a PIN the city "From ₹" is the lowest buyable offer.
- **Web storefront switches to the APIs as one piece:** shop/product pages, cart and checkout move to the catalogue/checkout APIs together, after web sign-in (Firebase). A partial switch would show two different prices (API nearest-shop price vs demo cart price).
- **Catalogue editor screen waits for sign-in:** the editor API exists (en/hi side by side, publish via `productMachine`); the demo storefront is prerendered from built-in data, so a browser-only editor could not change it and would mislead a demo.
- **Customer blocking:** levels cod_only / orders / full with reason codes (`packages/shared/src/customers.ts`); only customer accounts (never staff; partners not fully); all-cities grant until customers carry a home city; `customers:block` stays super-admin only until Q65.
- **Cancellation windows:** customer until the shop packs (orders) / until the workshop has the vehicle (bookings); staff also once packed; every cancel and reject carries a reason code (`ORDER_CANCEL_REASONS`, `ORDER_REJECT_REASONS`, `SERVICE_CANCEL_REASONS`).
- **Accept timer default 15 min** (demo value) for the API too (`orders.acceptance_timeout_min`, admin-editable); COD reservations last until the order is accepted, rejected or cancelled (no 15-minute expiry for placed COD orders).
- **Analytics:** server events written in the business transaction (exactly once); web events only after the privacy choice "Allow analytics" (DPDP, notice version `2026-11`), validated by one shared registry; free-text search scrubbed of phone numbers and emails on both ends.
- **Code review fixes (2026-11-03):** the order row is always locked first (no deadlocks between cancel, accept, expiry and routing); the COD fee rides on the first sub-order (so a shop collects it and totals reconcile; who keeps it is Q66); analytics paths keep only the pathname and ids must be short codes; every table with `version`/`updated_at` gets its triggers (0031) and a test enforces it.
- **JS budget (2026-11-03):** next-intl's navigation helpers are not used (they shipped the ICU formatter on every page); links are built with `localePath()` / `<LocalLink>` and lint forbids `next-intl/navigation`. Budget measured with `apps/web/scripts/measure-js.mjs` (page's own scripts).
- **CI and dependency updates (2026-11-03):** GitHub Actions `CI` (`.github/workflows/ci.yml`) runs Prettier, typecheck, lint and unit tests on every push/PR — actions pinned by commit SHA (no release younger than 3 days), read-only token, no persisted credentials, frozen lockfile. Updates via **Dependabot** (`.github/dependabot.yml`, as spec 13 says; the ledger's "Renovate" was a drift) with a 3-day cooldown matching pnpm's `minimumReleaseAge`. e2e/Lighthouse/visual jobs join once a preview deploy exists.
- **Privacy notice** `/policies/privacy` written from what the product does (the concept's text was outdated); grievance officer details follow Q15.

## 2026-11-09 — Password sign-in API: rulings while building (advisor brief 2026-11-09)

- **Staff two-step is enforced by the API, not the client.** Phone-code tokens stay valid for everyone (sign-up and the phone reset need them), so a phone code alone must not open the admin side: staff grants count only for a session minted by both steps (`staff_2fa` claim, ≤ 12 h old, spec 13). The second step re-sends the password with the fresh phone token (no extra server secret or ticket table).
- **Staff = any grant not tied to a shop or workshop** (`isStaffGrant`), so admin-made roles are covered without a code list (L17).
- **Turnstile on every password sign-in** (not only after 3 failures as spec 01 first said): one rule, no hidden second state; Cloudflare's test keys in development.
- **Per-IP limit 60 per hour** on password sign-in (spec 01's 20/IP/hour is for OTP sends; Indian mobile networks put many users behind one IP, CGNAT). Per-identifier lock stays 5 failures / 15 minutes.
- **Firebase Admin signs custom tokens locally with the key file in development**; production has no key file and signs through IAM (runbook `docs/runbooks/firebase.md`).
- **Real vs demo sign-in on the web:** pending Q69 (default: a switch, demo on deployed demos, Firebase locally). Built as `NEXT_PUBLIC_AUTH_MODE` (demo when unset).
- **Web uses `@firebase/app` + `@firebase/auth` only**, not the `firebase` umbrella package: the umbrella pulls Firestore → `@grpc/grpc-js` (1 high + 1 low advisory, Node-only code we never run). Same versions as firebase 13.2.0.
- **Password reset email link lasts 60 minutes** in real mode (Firebase's fixed lifetime) instead of spec 01's 30; the screens say 60. Revisit with a custom action handler on our domain (Q30).
- **After a password is linked or changed, the browser signs in again through the API** (Firebase marks such sessions `password`, which the API refuses so its limits cannot be skipped). The API looks up the password's email in Firebase when the profile has none yet (fresh sign-up); only those accounts make that extra call.
- **`firebase-tools` runs through `pnpm dlx` at an exact version**, not as a dependency (66 direct dependencies; only the Auth Emulator is used, for tests).
- **Real partners land on the account area** (not the demo shop/workshop portals, which have no real shop behind them) until the portals move to the API; real staff land on admin (staff roles are only listed for a two-step session).
- **Every new sign-in reloads roles, status and blocks** (found by the staff e2e): the API's 60 s per-instance session cache is keyed by the token's sign-in time too, so a role granted, removed or a block set a moment ago applies at the person's next sign-in on every instance; token refreshes within one sign-in still use the cache (spec 13).
- **The first super_admin is made from the command line**: `pnpm db:grant-role --phone +91… --role super_admin --reason "…"` (staff roles only; audited as a system grant). Nobody can grant roles in the app before one exists; the real sign-in e2e uses the same command.

## 2026-11-09 — Content-Security-Policy: allow-list site-wide, nonce later only on /login

- Next 16 can put nonces only on pages rendered per request ("all pages must be dynamically rendered", bundled docs `content-security-policy.md`), which would end static pages, CDN caching and our speed budgets. Hash-based CSP (SRI) is still experimental.
- **Site-wide: an allow-list CSP** built by `apps/web/src/lib/csp.ts` (unit-tested, applied in `next.config.ts`): scripts, connections, frames and workers only from this site, the map hosts (OpenFreeMap, Esri), the API, and — in real sign-in mode only — Turnstile, reCAPTCHA and Firebase Auth; `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`. `'unsafe-inline'` stays for scripts and styles (Next's inline bootstrap, inlined CSS), so the policy limits _where_ code and data can come from and go to, not inline injection.
- **Built the same day: strict policy on `/login` in real mode.** The proxy makes a fresh nonce per request, puts it in the request header Next reads while rendering (next-intl forwards request headers) and sends the policy `script-src 'self' 'nonce-…' 'strict-dynamic'` + the exact SHA-256 hashes of the root layout's two fixed inline scripts (theme, home layout: the shared layout cannot read a nonce without making every page dynamic). Only that page renders per request in real mode; in demo mode it stays prerendered. Checked: 18/18 framework scripts carry the nonce, a new nonce per request, real sign-in e2e 4/4 with no violations.
- Verified: page audit 201 + demo flows 33 (maps) with no violations; real-mode e2e fails on any violation and passes. Not covered by the emulator: Google's real reCAPTCHA scripts → manual check on the real project before launch (runbook firebase.md).

## 2026-11-10 — Storefront on the API: data switch and catalogue wiring (advisor brief 2026-11-10)

- **`NEXT_PUBLIC_DATA_MODE` = `api` | `demo`** (Q70 default; anything else = demo). The catalogue and search are built on the API behind it; cart and checkout follow. It stays `demo` on every deploy until cart + checkout use the API, because the demo cart's prices differ from the API's nearest-shop offers.
- **Catalogue DTOs live in `@mechdost/shared/catalogue`** (moved from the API route; the API adds OpenAPI names). Hard rule: Zod DTOs in packages/shared are the single source.
- **No build-time dependency on the API**; server fetches state `revalidate` + tags and throw on failure (ISR keeps the last good page). Spec 16 § Server-side data.
- **Unknown facts are left out, never shown blank** (a11y review): no price → "Ask about this product" on WhatsApp instead of add to cart; "Fitment not listed" replaces spec 02's "Check fitment" (read as a command).
- **Before the switch goes on anywhere**, rate limits must stay per shopper for the web's server-to-API calls (the shared web-server IP would throttle all shoppers together, and one shared bucket could be exhausted by one client): the web forwards the shopper's IP in a header the API trusts only from the web, and limits its own "Load more" server function and searches per IP (spec 16).

## 2026-11-11 — Whole-repo review follow-up (user answers)

User: "review the bugs properly and start working on it … implement the tooling fixes and the features … for both two wheelers, three wheelers and cars, yeah will add whatsapp order updates and confirmation before cash on delivery, meta whatsapp messaging … is in the verifying stage … send a photo of your part … a bit later … buy a battery or tyre with fitting included eh not really for us as of now".

- **Bugs:** re-verify every finding of `docs/research/repo-review-2026-11-11.md` with a failing test, then fix; a finding that cannot be made to fail is closed, not fixed.
- **Tooling (Q72 approved):** shared `.claude/settings.json` (commit attribution off, secret files unreadable, hooks), `commit-msg` and secret-file git hooks, CI build + demo e2e + Node from `.nvmrc`. Global settings and plugin enablement stay with the user.
- **Vehicles first-class for two-wheelers, three-wheelers and cars** (`vehicle_models.vehicle_type` 2W/3W/4W already in the schema): fitment and "Fits your vehicle" cover all three. The vehicle master source stays Q10; any seed is labelled demo data until then (no fitment written from memory).
- **WhatsApp order updates + WhatsApp confirmation before cash on delivery** replace the SMS-OTP COD confirmation sketched in spec 03. Meta WhatsApp Cloud API is in business verification, so sending stays off until templates are approved; the confirmation step ships behind an admin setting that defaults **off** (otherwise every COD order would stall). Timeout/behaviour: Q74.
- **Later:** "send a photo of your part" quote request. **Not for now:** buy a battery/tyre with fitting included.
- **Root error page (2026-11-12 ruling):** a focused message and "Try again" only. The "Reset saved data" button planned in the review fix was dropped: it pushed every page over the 180 KB JS budget (error boundaries ship with every route), and B11 already drops corrupt saved data on read. Strings reach it through a JSON data block in the layout, not the i18n runtime.
- **Correction:** `price_history_daily` (review A5) is needed 30 days before the first production price reduction, not by a fixed 1 Dec 2026 date (nothing is deployed yet); it is built before launch.

## 2026-11-12 — Razorpay Standard Checkout (user)

User shared Razorpay **test** keys and asked to "see how we have the stuff for razorpay and integrate it"; chose option 1 ("backend now, pay button with the real checkout").

- **Q2 answered: cash on delivery + Razorpay** at launch.
- **Q8 answered:** test keys received; they live only in the git-ignored `.env` (the user adds them; never committed, never in code). The webhook secret is still to come.
- **No Razorpay SDK:** two REST calls with `fetch` (dependency policy).
- Online totals carry no COD fee.
- An online order holds stock for 30 minutes (admin setting) and is never routed before it is paid.
- A valid checkout signature alone never marks an order paid: the server fetches the payment from Razorpay first (Razorpay docs).

## 2026-11-14 — Real-API launch on Monday 2026-11-16 (user)

- **Switch the website to real sign-in and the API** (user: "switch on the real api"); launch Monday, scope **everything including workshops and service requests, risk accepted** (plan `docs/superpowers/plans/2026-11-14-real-api-launch.md`).
- **Database:** keep the `mechdost-dev` Supabase project for production; **full reset** done 2026-11-14 with the user's approval (no real data: Firebase had 0 users, the 2 orders were Razorpay tests). Rebuilt from migrations; RBAC seed; Raipur, 5 PIN codes and 9 categories kept from the reference data; no products, shops, users or orders.

## 2026-11-14 (evening) — Quotes, coins and reviews are built on the API before launch (user: "BUILD ALL OF THEM WE NEED THEM ALL")

- This overrides the earlier "hidden in real mode" ruling for these three features. Each one gets its API, its real-mode screens and tests, built by parallel agents. Migration numbers: quotes 0045, reviews 0046, coins 0047, each only if needed.
- **Payments at launch:** the user chose cash on delivery plus Razorpay with the test key. The API refuses test keys in production, a deliberate guard, so the copied keys took the API down for about 6 minutes. They are disabled on the server, and the public key variable was removed from GitHub. Launch is **cash on delivery only until live keys** unless the user decides otherwise (asked 2026-11-14). The webhook secret is generated and kept in the local `.env` (and disabled on the server with the keys).
- **Smoke test:** run the emulator end-to-end test against the launch backend, then reset the data before the real catalogue goes in. Only when the user says so.

## 2026-11-14 (night) — Customers order with a verified phone; email verification is an admin setting

- Supersedes the early rule "phone and email verified before the first order" for **customers only**. The new setting `customers.require_verified_email` is off by default. Many Raipur customers rarely use email, and requiring it would block cash-on-delivery orders.
- Staff and partner actions still need both.
- Spec 01 has the details.

## 2026-11-14 — Launch scope in real mode: features with no API are hidden (ruling under "Everything, accept risk")

- **Hidden in real mode** (`BROWSER_ONLY_FEATURES` in `apps/web/src/lib/data-mode.ts`): bulk quotes (spec 19), MechDost Coins (spec 20) and customer reviews. None has an API yet, and in real mode anything a customer typed there would stay on their device only.
  - Account and admin sections drop out of navigation and their routes 404.
  - Links to `/quotes/new` are removed (product page, cart, home, footer).
  - The assistant's bulk answer opens WhatsApp instead.
  - Review sections render nothing.
  - Checkout already skips coins in real mode.
- **Demo controls** (Q86) are hidden by `SHOW_DEMO_CONTROLS`, which is the same switch.
- **Switches:** customer screens follow `NEXT_PUBLIC_DATA_MODE=api`; portals follow `NEXT_PUBLIC_AUTH_MODE=firebase`. Launch flips both, and mixed combinations are not supported.
- **Cost if wrong:** bulk buyers lose the form until the quote API ships. They can still reach us on WhatsApp. Policy pages still describe coins as a planned feature.
- **Update 2026-11-14:** bulk quotes now run on the API and are shown again in real mode (own flag `QUOTES_ON_API` / `QUOTES_AVAILABLE`); see "Bulk quotes on the API".

## 2026-11-14 — Bulk quotes on the API (spec 19 "Built: API + real mode")

Rulings taken while building (spec 19 followed; where the code had to differ, the reason; cost if wrong in brackets):

- **Order link on the order group, not the sub-order:** spec 19 says UNIQUE `orders.quote_offer_id`, but one checkout is an `order_groups` row split into per-shop sub-orders, so the link is `order_groups.quote_id` + `quote_offer_id` with a partial unique index on each: exactly one order per quote and per offer. (cheap)
- **Table name `quote_requests`** as in the spec; offers `quote_offers` with one `active` per quote (partial unique). (—)
- **A customer message on an offered quote reopens talks** (spec: "`offered → negotiating` when a new message reopens talks (old offer superseded)"): the active offer is superseded and the thread shows a hint before sending. A **staff** message leaves the offer active (staff revise by sending a new offer). The demo kept the offer on any message; the API follows the spec. (cheap: one transition)
- **Payment: cash on delivery only** for accepted quotes at launch (lead's scope; spec says "COD/online per settings"). The offer stores `payment_method = 'cod'` (CHECK, extensible). **No COD fee and no COD cap** on a quote order: staff agreed the total with the customer; the PIN's COD rule and customer blocks still apply. Online payment for quotes → PENDING #18. (medium: a big order paid on delivery)
- **Negotiated prices may sit below the shop's approved price** (`order_items.price_source = 'quote'` relaxes the `shop_unit ≤ unit` CHECK): the shop is paid its approved price and MechDost carries the difference. (medium: margin; staff see the catalogue total and the discount while offering)
- **Delivery:** the offer's delivery charge rides on the first sub-order (like the COD fee). The catalogue free-delivery rule does not apply to quotes. (cheap)
- **Minimum units → 400** at the API (spec acceptance test), from the admin setting `quotes.min_units` (default 10, city override allowed; Admin → Settings shows it in units). Quantity per line 1–99 (an accepted quote becomes a normal order). (cheap)
- **Limits:** 3 open quotes per customer, 20 quote requests per hour, 30 customer messages per quote per hour, accept 20 per 10 min. (cheap)
- **Expiry:** an offer is valid 1–30 days; when it runs out the worker closes the quote as `expired` (`offer_expired`); a quote nobody writes on for 30 days expires as `inactive`. (cheap)
- **Staff:** new permissions `quotes:read` and `quotes:negotiate` (ops manager, city manager, super admin; city managers only in their city), `quotes:request` for customers. Migration 0049 inserts them for the system roles so the desk works before `pnpm db:seed` runs. Staff see the contact phone masked to the last 4 digits. (cheap)
- **Notifications:** live pings (customer + city staff) and an email when an offer is sent (verified addresses only); no new WhatsApp template until Meta approval. (cheap)
- **Review fixes before merge (2026-11-14):** quote lines carry `order_items.cost_ceiling_paise` (the catalogue price at checkout) and routing compares shops against it, not the negotiated price; routing snapshots the routed shop's price into `shop_unit_paise`; shop views show the shop's own price, its payout and the cash to collect, never the customer price. Staff must tick a confirmation (API: `confirmLowPrices`) for a price below the shop price or under a tenth of list. New setting `quotes.cod_cap_paise` (default ₹50,000): above it a quote cannot be accepted cash on delivery. **Supersedes "Expiry" above:** an offer that runs out reopens talks (quote back to `negotiating`, offer `expired`); only 30 days without a message expire the quote. Customers with an `orders`/`cod_only` block cannot ask for a quote. (cheap; medium for the COD ceiling: big buyers wait for online payment, #18)
- **List price snapshot:** each line keeps the catalogue price per unit for the PIN at request time (nearest shop with stock for one unit; null = price on request); the quote keeps the total when every line has one. Information only (Q20). (—)

## 2026-11-14 — Adding products: admin form and CSV import (plan 2026-11-14, Stream B)

The reset database has no products, so staff add them (runbook `docs/runbooks/catalogue-import.md`). Rulings taken while building (cost if wrong in brackets):

- **Permissions:** the form needs `products:write`; the import needs `products:import` (the RBAC catalogue already had it; `catalogue_manager` and `super_admin` hold both). Creating as **live** needs `products:publish` too and goes through `productMachine` (draft → live); otherwise products start as drafts. (cheap: one middleware line)
- **CSV in rupees and per cent** (`mrp_rupees`, `gst_rate_percent`), converted exactly to integer paise / basis points by string parsing (`toPaise`, `percentToBp`); the JSON API takes `mrpPaise` / `gstRateBp`. Staff type rupees, never paise. (cheap)
- **GST slabs accepted:** 0, 5, 12, 18, 28, 40 % (`PRODUCT_GST_RATES_BP`), the old slabs kept so a product is never blocked by the GST 2.0 change. (cheap)
- **All or nothing:** every row is checked first (file shape, Zod body, catalogue rules); any problem → nothing written, every problem listed by row and column. A **dry run** ("Check file") is the first step in the screen. Valid rows go in **one transaction** under an advisory lock shared with the form, so concurrent imports cannot race on a slug or SKU.
- **Idempotent on SKU:** SKUs already in the catalogue are reported as skipped, never updated (updates stay in the editor, versioned). A slug already used by another product is an error (`SLUG_TAKEN`), not auto-suffixed — two products with the same brand + name need distinct names. (cheap: suffixing can be added)
- **Brands are created on the fly** from the brand name (slug of the name), audited `brand.created`; a brand editor comes later. (cheap)
- **Limits:** 500 rows and 300,000 characters per file, 30 checks/imports per person per hour (`catalogue_import` rate rule).
- **CSV only** for the import endpoint (no JSON rows): scripts can call the single-product endpoint. (cheap to add)
- CSV parsing is our own RFC 4180 reader in `@mechdost/shared/catalogue-import` (no new dependency).

## 2026-11-14 — Cart stepper and editable vehicles (user)

- **Quantity on the product card** (user: "just like swiggy or amazon"): after "Add to cart" the button becomes − / count / +; − at one removes the product (spec 03).
- **Saved vehicles can be edited** (user: "no option to edit the already added vehicles"), in place, one form at a time (spec 01).

## 2026-11-14 — Security review of 20 attack classes and fixes (user: "fix the other security stuff too")

Full review and evidence: `docs/research/security-vulnerabilities.md` § Review 2026-11-14. Decisions taken:

- **Token revocation is checked whenever a session is loaded**, on every route (once per 60-s cache period per user per instance), not only on chosen routes — a revoked or disabled account stops working within a minute everywhere, at one Firebase call per user per minute.
- **A staff phone code finishes one staff sign-in** (`STAFF_CODE_USED` on a replay; fails closed without Redis).
- **Sign-in emails are printable ASCII only** (no normalisation of look-alikes: they are refused).
- **Firebase admin credentials on the AWS server** (Q93, user: "just push it there too"): the project's service-account key is a server-only file mounted at `/run/secrets/firebase-admin.json`; production accepts a key file only from `/run/secrets/`. Replaces the 2026-11-13 "no key files (Cloud Run)" rule, which no longer applies on AWS.
- **AI assistant site-wide daily budget**: admin setting `assistant.daily_messages` (default 500, 0 = off). Turnstile follows with the web transport.
- **Docker images follow `.nvmrc`** (Node 24.22.3), enforced by a test; RLS on every table, no RLS-bypassing views and no client-role privileges enforced by a schema test.
- Answered later the same day: **Q90** keep first-come email ownership ("if a person has added an email then another person cant add it"); **Q92** no Cloudflare in front of the site for now. Still open: Q91 assistant Turnstile (with the web transport).
- **Admin prices plan complete (Task 6, docs):** customer price = PIN price, else city price, else (interim, Q83) the shop's price; never above MRP or below what a shop is paid; routing only to shops at or below the customer price; `order_items.shop_unit_paise` keeps the margin; `prices:write` for super_admin, ops_manager, finance (specs 02, 04, 08, 13, 14; runbook firebase.md).

## 2026-11-14 — Monitoring: Sentry (EU) and PostHog EU cloud, server-side (user: "lets do posthog on eu and sentry aswell")

Supersedes the 2026-10-31 "self-hosted PostHog … via the PostHog SDK; session replay, feature flags" line: no self-hosted PostHog, no posthog-js, no session replay and no PostHog feature flags for now. Runbook `runbooks/monitoring.md`; specs 08, 12, 16.

- **PostHog EU cloud, forwarded by the worker only.** The first-party event store stays the source of truth. The worker reads it every 10 s (rows older than 60 s, in-memory cursor; after a restart it starts 10 minutes back and PostHog drops duplicates by `uuid`) and posts batches of 100 to `POSTHOG_HOST/batch/` (default `https://eu.i.posthog.com`) with plain `fetch` — no `posthog-node`. Up to 3 attempts for network errors, 429 and 5xx; then the batch is dropped with a log line and a count. Never on a request path; unset `POSTHOG_KEY` = off.
- **Privacy rules for forwarding** (DPDP, hard rule 16): web events only when stored with analytics consent **given under notice `2026-11-14` or later** (the first notice that names PostHog; the web's `CONSENT_VERSION` moved to it, so earlier choices are asked again); distinct id = the random visitor id; every event personless (`$process_person_profile: false`) with GeoIP off; props scrubbed again (personal keys, free text, emails, phone-like numbers, coordinates, user/customer ids, strings > 200 dropped; search text → `query_length`). **Server events carry no user** (the server does not know the person's consent): one fixed id `mechdost-server`, business codes, ids of shops/cities and paise only. `page_view` arrives as `$pageview` with `$pathname` so PostHog web analytics works. [low: user-level funnels across web and server events need identify + consent sync later]
- **Sentry, EU region** (`*.ingest.de.sentry.io`, API `https://de.sentry.io`). SDKs **v10.78.0** (`@sentry/node` for the API, the worker and the website's server; `@sentry/browser` for the browser), not v11: v11 (latest 11.12.0, 2026-11-10) replaces `sendDefaultPii` with `dataCollection`, whose defaults collect cookies, bodies and user info; we stay on the v10 line (maintained, 17 days old) and move with an explicit `dataCollection` later. `@sentry/nextjs` is not used: it wraps the build (rollup, babel, webpack plugin) and adds router tracing we do not want; errors-only needs its two underlying SDKs. Build-only `@sentry/cli` 2.58.6 uploads the website's source maps; its postinstall download is denied (`allowBuilds`), the binary comes from its platform package.
- **Errors only, nothing personal**: `sendDefaultPii: false`, no tracing, no OpenTelemetry setup, no breadcrumbs, no sessions or replay; `beforeSend` = `scrubErrorEvent` (`@mechdost/shared/error-scrub`): no user, host name, request body, headers, cookies or query string; messages without emails, phone-like numbers, tokens, or the SQL + parameters database errors embed. API: exceptions the error handler cannot map (500s) plus every `log('error', …)` line (throttled to one per message per 10 minutes, so a failing loop cannot use up the quota). Website server: Next's `onRequestError`. Browser: **the SDK loads only after the first error** (two listeners and a queue ship with every page, ~0.5 KB), at most 10 reports per page; error boundaries report too. Error reports are essential processing (named in the privacy notice, no consent purpose).
- **Source maps**: only in the Deploy workflow, inside the website's Docker build, when the `SENTRY_AUTH_TOKEN` secret is set (BuildKit secret, never a build argument or layer); maps are uploaded for the release (= commit) and deleted in the same step; `.map` files are always removed from `.next/static`, so they are never served. The API image runs with `--enable-source-maps` (TypeScript frames in Sentry and logs).
- **CSP**: `connect-src` gains the ingest origin derived from `NEXT_PUBLIC_SENTRY_DSN` (https, `*.sentry.io` only), nothing when unset. `NEXT_PUBLIC_POSTHOG_*` build arguments removed (no browser key).
- **Admin → Errors** (user chose it): real sign-in only; the API reads the latest unresolved issues of both projects (`GET /v1/admin/errors`) with a read-only Internal Integration token (`SENTRY_API_TOKEN`; not the CI token), cached 60 s, counts/dates/links only, titles scrubbed. Permission: **`settings:read` with an all-cities grant** (super admin, operations manager) instead of a new `errors:read`: a new permission only reaches production with an RBAC sync (seed), which this launch change does not run. [low: city managers see nothing; a dedicated permission later]
- **Names** (user, 2026-11-14): org `mechdost`; website project slug `mechdost-api` (named by accident; it is the website), API project `mechdost-api-actual`.
- **Review fixes (code review 2026-11-14):** (1) server events forward their **pseudonymous public codes and row ids** (`orderCode`, `requestCode`, `shopId`, `workshopId`, …): they identify rows in our database, not a person to PostHog; the scrubbers now keep ids, because ~26 % of UUID v7s contained digit runs the phone mask removed. **Narrowed by the security review the same night:** only ids we issue, exactly (`isPseudonymousId`): lowercase UUIDs with version 1–8, variant 8–b and at least one hex letter; codes with our prefixes (MD, SR, REQ, QT, PA), year 20xx and a tail with at least one letter. **An all-digit code tail (`MD-RPR-2026-234567`, ~0.1 % of codes) or a letter-less UUID (~0.02 %) is masked like a phone number** — the safe side, since such a string could carry a number. In analytics props the exemption applies **only under id keys** (`id`, `ids`, `code`, `codes`, or names ending in Id/Ids/Code/Codes); any other key is free text and stays masked even when the value looks like an id. **Then by source (second security review, same night):** a UUID-shaped string with a single hex letter can still carry a phone number across its groups (`98765432-10ab-7…`), so the UUID exemption applies only to **server events** (props written by our code with database-issued ids). **Web/app event props get no id exemption at all**: their UUIDs go through the plain digit-run mask, so the ~30 % of client-supplied v7 ids with a 7+ digit run are dropped from PostHog (accepted: client ids are a small part of the analytics value, and they stay in our own event store). Server-side validation that the id exists was rejected as more code for no gain over that. **Error text keeps only public codes** (at most a 9-digit run); embedded UUIDs get the plain digit-run rule (our messages rarely need raw ids). User/customer/staff ids are still dropped by key. (2) Migration **0053** indexes `events (received_at, id)` for the forwarder. (3) Error text also loses URL query strings, Postgres-echoed input (`syntax for type …:`, `Key (…)=(…)`) and stack-frame query strings; ids inside messages are kept. (4) The forwarder never rejects: a bad row is skipped, a throwing sender counts as dropped, anything else logs `posthog_tick_failed`. Also: Sentry Node SDKs run with `registerEsmLoaderHooks: false`; `app/global-error.tsx` reports errors and shows the remembered error copy; browser listeners start when their module loads (before hydration).

## 2026-11-14 — Workshops backend (real-API launch, stream A; rulings, cost if wrong in brackets)

- **Bookable = published ∧ location verified ∧ standing approved ∧ not busy** — the only workshops listed, bookable or assignable by staff (admin reassign included). Staff-created workshops start `approved` (standing) but unpublished; publishing or vouching for the pin needs `partners:approve`, other edits `partners:write`. [low: one flag]
- **Proposals use the demo's three parts of the day** (morning / afternoon / evening) instead of hourly `workshop_slots` with capacity; slot capacity, the acceptance timeout for `awaiting_workshop` and customer reschedule come later (spec 06 "Not built yet"). [medium: a slot-capacity migration later]
- **A workshop decline detaches the workshop** (`workshop_id` null in `needs_routing`), so it no longer sees the request; who declined and why stays in `service_events` (staff only). [low]
- **Odometer history key** = the saved vehicle's id, else the normalised vehicle text, per customer. [low: free-text spelling changes start a new history]
- **Service bills are frozen snapshots without a gapless GST invoice number** for now: the workshop is the supplier and issues its own tax invoice; whether MechDost numbers service bills (spec 06 "gapless series") is queued with the payout model (pending #9). [medium if MechDost must invoice]
- **Paid at the workshop** completes the job in one step (`billed → paid` by the workshop, `paid → completed` by the system), as the demo. Online payment of bills later.
- **`user_roles.workshop_id` gets its FK** to `workshops` (it had none because the table did not exist).
- **Zod-free constants for the db layer**: `SERVICE_CUSTOMER_CANCELLABLE` and `ESTIMATE_SENDABLE_FROM` live in `@mechdost/shared/state`; the db package must not import the Zod DTO module at runtime, or its schemas are built before `@hono/zod-openapi` extends Zod and lose `.openapi()` (found by the API test).

## 2026-11-14 — Service-area PIN codes, admin-configurable (user: "do all Raipur PINs but make it admin configurable"; "admin configurable per shop or per pincode")

Advisor brief 2026-11-14; spec 15 "PIN codes", spec 03 "Delivery charges". Rulings (cost if wrong in brackets):

- **One master switch `pincodes.active`** decides serviceability for parts and services. Spec 15's model lists
  per-service flags (`serviceable_for {parts_delivery, doorstep_service, pickup_drop, rsa}`); those columns stay,
  unread, until a service is offered in some PINs and not others. [Low: one migration and a filter per flow later.]
- **Inactive = unknown** for new business (checkout, catalogue PIN price, nearby workshops, new service requests,
  new shop coverage); existing orders, coverage rows and partner addresses are untouched. Rows are never deleted.
- **Reason code + optional note** to switch off (rule 16); switching on needs a centroid. History = `audit_log`
  (no separate `pincode_events` table: there is no state machine). [Low.]
- **Permissions:** read with `settings:read`, write with the existing `cities:manage` ("Launch cities and manage
  pincodes": super admin; city manager for their city). No new permission. [Low.]
- **`source` column:** the reference seed refreshes only rows it added (`seed`); any admin write makes a row
  `admin` and the seed never touches it again; the seed never switches a PIN on or off. [Low.]
- **Sanity checks:** centroid inside India's box (Zod) and ≤ 150 km from the city centre (`PINCODE_FAR_FROM_CITY`);
  Hindi area name must contain Devanagari (rule 10).
- **Reference data:** Raipur's urban PINs active, the rest of Raipur district loaded switched off
  (`outside_service_area`) so the admin can switch them on; PINs that could not be verified are left out
  (`docs/research/raipur-pincodes.md`).
- **Free delivery chain:** PIN `free_delivery_min_paise` ?? shop override ?? city setting; NULL = no override,
  0 = always free.
- **Migration number 0048** (0045–0047 reserved for streams merging in parallel).

## 2026-11-14 — Cart on sign-out, demo controls, demo service estimates and bills (user)

- **Cart and compare list stay on sign-out** (Q85): they belong to the device, as for a guest.
- **Demo-only controls are hidden before launch** (Q86): "advance", "demo reply", "demo offer" — launch checklist item.
- **The demo gets the service estimate and bill** (user: "add the service estimates and billing in the demo too"): vehicle received with odometer → itemised estimate approved per line → work → ready → bill from approved lines → pay (paid at the workshop) → review, as in spec 06.
  Built the same day. Rulings (cost if wrong in brackets): the demo states are a subset of `serviceRequestMachine`, and `billed → paid → completed` is one workshop step ("Mark paid at the workshop"; the customer's confirmation and online payment for services come with the API — cheap to add); a "no work approved" job ends with "Vehicle returned" and no bill (the machine also allows billing an inspection charge — not in the demo); a revision is allowed from approved, in progress and no-work — not while the customer is still deciding (exactly the machine; review 2026-11-14); old saved jobs past "received" restart from "received" (no estimate to bill from) and starts from the approved lines (concept), every decision back to pending; the odometer must be at least the last reading recorded for that vehicle on the device; GST slabs 0/5/12/18/28 %, CGST + SGST (workshops bill in their own state); one demo workshop (Amapara Express Service) is not GST-registered so the 0 % path is visible. Bill maths shared with the API: `packages/shared/src/service-bill.ts` (property-tested).
- **Order lifecycle navigation test** (user asked whether the site was really used at every order stage by each role): `e2e/order-lifecycle-navigation.spec.ts` drives one real order through every stage and has the customer, the shop and the admin walk their pages at each stage, checking every view agrees.

## 2026-11-14 — Behaviour changes from the overnight QA (all with regression tests in `e2e/qa-regressions.spec.ts`)

- **Reason codes are always chosen, never preselected** (shop decline, admin reject/cancel, customer order and booking cancel): rule 16 — a default code nobody picked is bad data.
- **Order rejection:** the customer sees the reason code's sentence in their language, plus "nothing was charged" for cash-on-delivery orders, plus the admin's message (10–500 characters, the API's rule; no English default text — the admin writes it in the customer's language). Follow-up: the API's customer order view does not return the reason code yet (`customer-orders.ts`).
- **Delivery code:** shown only to the customer (or the guest who placed the order on that device), never to shops, workshops or staff.
- **Offers:** an open offer lapses at once when the shop is paused or suspended; routing never suggests a shop that stocks none of the order's categories (the admin is told when no shop can take it); shops see their missed offers; delivered orders get their own list (admin queue "Delivered", shop portal "Delivered").
- **Floating UI:** the compare tray and the shoppers' assistant stay out of `/admin` and `/partner`; the tray also stays out of `/checkout` and steps aside for the privacy banner. Later the same day (U16): the shopper bottom tab bar and the header cart are left out of the portals too (one rule, `apps/web/src/lib/portal-path.ts`); partners and staff still shop normally on the storefront.
- **Checkout:** prefilled from the signed-in customer (name, phone, default address and PIN); a known COD block is shown on load and ordering is disabled; field errors clear as the field is edited.
- **Signals:** admin Overview tiles for support requests to answer and price changes to approve; the customer's section bar shows replies and quote offers waiting for them.
- **Copy:** the account page no longer says "no password"; signed-in visitors on `/login` are told and offered the way back; `/support` redirects to the account's support section; footer "Account" instead of "Sign in".
- **Open (demo only):** an approved or invited seller cannot sign in to their shop in the browser demo; the real API links the owner on sign-in (`linkApplicantOwner` in the auth middleware) — Q89.

## 2026-11-13 — Compare tray on every page; language switch is a full page load (user UI review)

- **Compare tray:** mounted in the locale layout (outside the animated page wrapper), not only under `/shop` — user: "if something is on the list for the compare then compare should be a floating button". Hides itself on `/compare`. Replaces the 2026-11-13 "shop pages only, never the root layout (JS budget)" note: every page ships only a few-hundred-byte `CompareTrayLoader`, which loads the tray and its store once the list holds something. Budget kept (`measure-js`, all routes < 180 KB; `/workshops` 176.5 KB after its map component also moved to a lazy chunk).
- **Language switch:** a full document navigation that keeps the query string and hash. A client-side switch left the `NEXT_LOCALE` cookie unchanged (next-intl only syncs it on document requests), so Hindi → English bounced back, and it rebuilt `<html>` without the saved theme.
- **Theme guard:** the before-paint inline script also restores `data-theme` if React removes it and follows other tabs (inline: no bundle cost; CSP allows it by hash).
- **Compare page layout:** sticky product strip + page scroll (no inner scroll box), labels above values on phones, label column on tablets and up; a single product is allowed (with "Add a product").

## 2026-11-13 — Runtime Node 24 LTS (CI fix)

CI had failed at `pnpm install` since 2026-11-09 (`39e0eae`): `@firebase/app@0.16.5` requires Node ≥ 24.12.0, and `.nvmrc` pinned CI to 22.23.4. Local machines already ran Node 24, so it never showed up locally.

- **Runtime is Node 24 LTS ("Krypton").**
  - `.nvmrc` = 24.22.3, the latest security release (2026-11-10).
  - `engines.node` ≥ 24.22.1, which carries the October 2026 security fixes.
  - The API (Cloud Run) and the web (Vercel) use the same major.
- **Why not pin an older Firebase?** It would keep a superseded client SDK. Node 22 is in maintenance, and Node 24 is the active LTS line.
- **`@types/node` stays ^22** for now; nothing uses Node 24-only APIs. It is bumped with the next dependency sweep.

## 2026-11-13 — Email sender addresses (user)

User: "4 primary mails would be support@mechdost.com, promotions@mechdost.com, billing@mechdost.com and noreply@mechdost.com and we can also use … updates@mechdost.com … their usages are pretty self explanatory". Resend sends the email (the key is in `.env`; the domain must be verified, Q79).

| Sender                    | Used for                                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| `updates@mechdost.com`    | Order and service-request updates, seller invites, application and price decisions, agreement notices |
| `billing@mechdost.com`    | Invoices, receipts, refunds, credit notes, payment issues                                             |
| `support@mechdost.com`    | Support ticket replies; the reply-to address on every email                                           |
| `promotions@mechdost.com` | Offers and campaigns, only with marketing consent (DPDP), always with an unsubscribe link             |
| `noreply@mechdost.com`    | Account and system emails: email verification, password and security notices                          |

Each email template declares its purpose. The sender for a purpose comes from the shared `EMAIL_SENDERS` defaults, which the admin can override (rule 8).

## 2026-11-13 — Seller onboarding, price approval, buyer GSTIN, comparison (user requests)

User (2026-11-13), in order:

1. **Apply as a seller:**
   - Add a **GST number** field.
   - Replace the free-text "what you sell" field with a **tick-list of the products/categories the seller sells**.
   - Add an **address** field and a **location button**: pick the location on a map with a search, or "use my location".
2. **Customers may add a GSTIN at checkout** (optional) for a GST invoice.
3. **Product comparison:** compare several products (for example engine oils) with cost and everything; the user will give more detail later.
   - Research it and propose extra features.
   - Search gets a vehicle-type filter (2W/3W/4W). Built 2026-11-13: commit 1bb7cd2.
4. **Seller price changes need admin approval:** a seller can raise or lower a price. The change goes to the admin, who approves or rejects it.
   - If the admin rejects it, **that product is not shown for that seller**. Customers get it from other nearby shops (routing and pricing skip it).
   - This replaces "shop owners edit their selling price directly" (spec 07 § inventory).
   - Admin-set prices stay direct.
5. **After the application is confirmed:** the seller sees an option to sign an **end-to-end agreement with MechDost**. The user will provide its details later (Q77). Build the slot and the status, not the text.
6. **Admin invites a seller:**
   - The admin enters name, email and phone, and the seller gets a link.
   - The application counts as already verified, and the email and phone count as verified.
   - The seller still fills in the rest: GSTIN, product list, prices and so on.

Exploration first: specs 02, 03, 07, 08, 13 and 15, the skills, and research. A new comparison spec where needed.

## 2026-11-13 — Seller onboarding as built (rulings)

Design: `docs/superpowers/specs/2026-11-13-seller-onboarding-design.md`; plan ledger rulings in `.superpowers/sdd/2026-11-13-seller-onboarding/progress.md`.

- **GSTIN or GST enrolment number:** a seller is either GST-registered (15-character GSTIN, checksum verified) or enrolled (12-character enrolment number, for sellers below the GST threshold). Both are stored encrypted in `partner_applications.kyc_enc` with a blind index for duplicates. **Enrolled shops are onboarded but never priced or routed** until they register (`shops.gst_status = 'registered'` guard in catalogue, checkout and routing), because a marketplace sale needs a GST invoice.
- **Agreement gate:** a new shop goes live only after its prices are approved **and** it accepts the current agreement version (`maybeGoLive`), while `partners.agreement_required` is on. The setting is **off by default until the agreement text exists** (Q77): no placeholder is published, because shops would accept a meaningless agreement. When the text arrives the admin publishes it and turns the setting on. With the setting on and no version published, new shops wait (fail-closed; automated security review 2026-11-13 rejected an implicit "no version = not required" bypass). Shops see the card whenever a version exists. Accepting an old version is refused (`AGREEMENT_OUTDATED`); a new version asks every shop again.
- **Every price is a request** (approach 3): onboarding prices and later changes go through one queue (`shop_price_requests`, one pending per shop and variant); the old price stays live until a change is approved. **Approval changes only the price** of an existing listing; stock and the on/off switch stay the shop's own (final review). A rejected change on a live product takes it off sale for that shop (`shop_inventory.admin_blocked`) and routing skips that shop for orders with that product. Prices can never exceed the MRP.
- **Invites:** an invited application is approved on submit with the city's default delivery area (`defaultCoverage`); the admin edits the area later. Invites belong to a city; creating one needs `partners:approve`. **Name, email and mobile come from the invite row**, never from the form (final review). An invite past its date is expired when the same number is invited again; there is no separate "resend": revoke and invite again sends a fresh link.
- **Delivery area at approval** (user: "admin, at approval"): pre-filled with the city's PIN codes, the default charge (`partners.default_shipping_paise`, ₹40) and days (`partners.default_lead_days`, 2).
- **Admin screens:** invites, the price queue and the agreement sit on `/admin/partners` (no new admin section).

## 2026-11-12 — Three-wheelers first-class; fitment by vehicle type (default for Q76)

Follow-up to the 2026-11-11 answer "for both two wheelers, three wheelers and cars".

- **One vehicle-type list:** `packages/shared/src/vehicles.ts` holds `VEHICLE_TYPES` (2W, 3W, 4W), the label keys and the decorative icons (🛵 🛺 🚗). It matches the database CHECKs. It has no Zod, so browser islands stay inside the JS budget.
- **Electric is a fuel, not a type:** an e-rickshaw is a 3W with fuel `electric`.
- **Three-wheelers appear wherever 2W and 4W did:** account vehicles, the workshop finder filter, booking, the workshop portal, and partner applications. Labels: "Auto / e-rickshaw" and "ऑटो / ई-रिक्शा".
- **Workshop services:** "both" became `any`, meaning every type the workshop serves. One demo workshop (Mowa EV & Bike Point) serves 3W, so the filter is never empty.
- **Fitment depth (Q76, default until answered):**
  - Products are tagged by vehicle type, admin-editable.
  - The wording is "For three-wheelers" and a "my vehicle type" filter, never "Fits your vehicle". A type does not guarantee a fit, and there are no returns.
  - Exact make/model/year rows (`fitments`) are added later and take priority. Untagged products show "Fitment not listed".
  - No fitment is written from memory: the demo carries over only the existing `fits` values.
  - This supersedes spec 02's "Fits your {vehicle}" badge for type-level data.

## 2026-11-13 — Product comparison: typed attributes in code (user, Q80)

User (2026-11-13): "yes go ahead with option 1" for the design `docs/superpowers/specs/2026-11-13-product-comparison-design.md`.

- **Compare:** up to 4 products from one category, side by side, with price, MRP, ₹ per litre / kg / unit, delivery days, fit, specs, warranty, origin and ratings; "Only differences"; a shareable `/compare?p=…` link; the list is kept in the browser like the cart.
- **Data (option 1):**
  - The attribute list per category (key, type, unit, group, label key) lives in shared code.
  - The values are in `products.spec`, checked per category on every write; the admin edits the values.
  - A new attribute, or attributes for a category the admin creates, needs a code change. Admin-editable definitions are a P2 extra.
  - Categories without definitions compare on the shared rows only.
- **Unit price:** each pack (variant) carries a typed net quantity. The unit price is integer-paise maths rounded half up, always from the same pack as the price shown.
- **MVP attributes:** engine oil, battery, tyre. Other categories and the extras (compare with similar, share button, my-vehicle row, popular comparisons) follow as small changes.
- **Wording:** facts only, "Lowest price per litre", never "Best". The fit row keeps the type-level wording of the fitment decision ("For two-wheelers"), never "Fits your vehicle".

## 2026-11-13 — Hosting: Docker on the user's AWS server (user)

User (2026-11-13): "we have to setup the cd part too, basically i think we should dockerize it and use that and also i have the vps ready too … its an aws … ubuntu@13.201.82.82"; "the database would still be supabase tho". Answers to the design questions: build images in GitHub Actions, use mechdost.com now, demo website + live API.

- **Server address:** Elastic IP **13.207.157.3** (attached 2026-11-13; the launch address 13.201.82.82 is gone).
- **Supersedes** "Hosting: Vercel `bom1` (web), Cloud Run Mumbai (API)". The database stays Supabase (Mumbai); auth stays Firebase.
- **Stack:** one AWS server (Ubuntu 24.04, 2 vCPU, 1.9 GB + 2 GB swap) runs docker compose in `/opt/mechdost`: Caddy (HTTPS, `mechdost.com`, `www` → apex, `api.mechdost.com`), the Next.js standalone web image and the Hono API image.
- **Pipeline:** CI green on `main` → `Deploy` builds both images in Actions (the server is too small to build Next.js) → GHCR (private) → SSH with a dedicated deploy key (pinned host key) → `docker compose pull && up -d --wait`. Rollback = deploy an older SHA.
- **Secrets** only in the server's `.env` (mode 600) and GitHub secrets; `NEXT_PUBLIC_*` are GitHub variables compiled into the web image. No service-account key file on the server (the API's production check forbids it; tokens are verified with the project id).
- **API is opt-in** (`COMPOSE_PROFILES=api`) until its production settings exist (Upstash Q4, Turnstile Q5, Firebase web key); the website goes live first, in demo mode (Q69/Q70 defaults).
- **Migrations** stay manual (`pnpm db:migrate`) until a production Supabase project exists. Runbook: `docs/runbooks/deploy.md`.

## 2026-11-13 — Business rules answered (user, questions inbox walk-through)

Full answers in `docs/questions-for-user.md` (Answered log, 2026-11-13). The ones that change what is built:

- **Launch scope (Q71):** everything built so far ships at launch (parts and full workshop booking, coins, bulk quotes, assistant when Q19 is decided).
- **Pricing (Q26):** the **admin sets the customer price per PIN code**, helped by suggestions from the nearest shops' prices. Supersedes "PIN price = nearest covering shop with stock" (2026-11-01).
- **Earnings (Q11):** from shops, MechDost keeps the **margin** between the admin's PIN price and the shop's approved price; from workshops, a **flat fee per completed booking** (admin-set). **Weekly** payouts.
- **Claims and cancelling (Q25):** faulty, damaged or wrong items within **7 days** of delivery; cancelling **only through support**, which removes the customer self-cancel button.
- **Coins (Q24):** earned on delivered orders (%), the first order, workshop bookings and referrals, at admin-set rates. Usable after **8 days**; expiry **180 days**; both admin-configurable.
- **Referrals (Q31–Q34):** rewards are admin-set (no defaults); caps default 5 a month and 25 a year; coins unlock when the friend places an order (taken back on cancel or refund); any signed-up customer can refer. The rest of the referral questions are still open.
- **COD fee (Q66):** off by default, admin-configurable, can be set **per PIN code**; when on, the shop passes it to MechDost. **COD WhatsApp confirmation (Q74):** the admin sets the time; with no reply the order goes to a "call the customer" queue.
- **Partners (Q28, Q78, Q59):**
  - pause end dates optional;
  - no fixed warn → pause → suspend ladder;
  - one admin can offboard;
  - invited sellers' phones count as verified (the admin's entry);
  - WhatsApp alerts to shops and workshops, with opt-in as one line in the partner application.
- **After-sale at launch (Q1):** service reminders, disputes, order chat.
- **WhatsApp (Q54–Q62):**
  - marketing from launch (opt-in recipients);
  - budget alert set by the admin;
  - OTP over both WhatsApp and Firebase SMS (order to be given);
  - templates **English only at launch**, a deliberate exception to hard rule 10 for WhatsApp templates.
- **Kept as built:** type-level fitment (Q76, Q10 not needed yet), deny-all RLS (Q73), suspension within 60 s (Q29), customer blocks by super admins only (Q65), English road names on the Hindi map (Q64), checked security fixes may skip the 3-day wait (Q67).
- **Admin catalogue screen (Q82): build now**, before the website switch, including the Q26 PIN prices.

## 2026-11-14 — MechDost Coins on the real API (spec 20; Q24, Q31–Q34; launch scope Q71)

Coins work in real mode and are **no longer hidden** (removed from `BROWSER_ONLY_SECTIONS`; supersedes the coins part of "Launch scope in real mode: features with no API are hidden"). Rulings taken while building (cost if wrong in brackets):

- **Rules are site-wide admin settings** (`coins.*` in the settings registry, global only): coin value, maximum share, minimum order, order reward (basis points), first-order bonus, workshop-booking bonus, unlock days (default 8) and expiry days (default **180**, replacing the earlier 365). Every reward is **0 until the admin sets it** (Q24, Q31). Saving a coin rule needs `coins:rules` as well as `settings:write`. (cheap: per-city values can be added later)
- **The public quote stays anonymous.** The checkout reads the balance and rules from `GET /v1/me/coins`, computes the coins with the shared `coinRedemption`, and sends `coins` with the order; the server re-checks inside the order transaction (409 `COINS_CHANGED`). Deviates from "extend the quote" because a personal balance in a public, per-IP-limited endpoint would need optional sign-in on it. (cheap)
- **Each sub-order carries its share** of the coins (`orders.coins_redeemed`, split by product subtotal, never above a part's subtotal), so what a shop collects for COD, what Razorpay asks for, and a part's cancellation all stay exact; a cancelled or rejected part returns its own share as coins, once. (medium: migration 0047)
- **Returned coins get a fresh expiry**; spending, deductions and expiry use the earliest-expiring coins first. (cheap)
- **Earned coins wait in `coin_rewards`** and the worker credits them after the unlock days; a refund before then cancels them (`cancelPendingOrderRewards`, to be called by the refund flow when it exists). No claw-back after credit: the 8-day wait outlasts the 7-day claim window (Q25). (medium)
- **The first-order bonus** is paid on the customer's first _delivered_ order, once per customer (unique index). (cheap)
- **Staff adjustments** need a reason code (hard rule 16) plus an optional customer-visible note, the account version the screen showed (409 `STALE_COINS`) and an `Idempotency-Key`. Four-eyes waits for an approval-threshold setting (spec 13). (cheap)
- **Coin discounts are MechDost-funded**: invoices stay at full price (Q41 default until the CA answers). (medium: invoice copy if the CA says otherwise)
- **Referrals are not built** although Q31–Q34 are answered: the programme itself (codes, sign-up attribution, Q35–Q38, Q44, Q45) is still open under Q47, whose default is "do not build until discussed". (cheap to add: a `referral` reward source)
- **Migration number 0047**: 0045 and 0046 are reserved for the parallel quotes and reviews streams; renumber at merge if needed. (Renumbered to **0050** at the merge, see "Coins code review: user rulings".)
- **Workshop booking rewards are guarded against fake bookings** (security review 2026-11-14, MEDIUM: "paid at the workshop" is self-attested): no reward below `coins.workshop_reward_min_bill_paise` (default ₹500); at most one per customer per workshop in `coins.workshop_reward_cooldown_days` (default 30), checked under a per customer + workshop lock; the reward stays pending for the unlock days and is cancelled by any later move that undoes the payment (`cancelPendingServiceRewards`). Support requests cannot name a service request yet, so cancelling on a ticket waits for that link. Spec 20 § Anti-abuse. (cheap: both limits are admin settings)

## 2026-11-14 — Coins code review: user rulings (spec 20)

- **Staff coin adjustments: super admin only + daily cap** (user). `coins:adjust` is removed from marketing (RBAC stays the single source); never to one's own account (`COINS_SELF`); `coins.adjust_daily_cap` (default 5,000 coins per customer per IST day, grants and deductions together, under a per-customer lock). (cheap)
- **Order rewards: "decide when enabling"** (user). `coins.earn_order_bp` and `coins.first_order_bonus` can only be saved as 0 (`COIN_GUARD_REQUIRED`) until an anti-farming guard is chosen — pending decision #19 below. (cheap)
- **Shops: "show line + payout ledger"** (user). Shop order cards show the coin discount (paid by MechDost) and the cash to collect; delivery writes the owed amount to the new append-only `shop_payout_entries` (`coin_discount`); finance report `GET /v1/admin/payouts/entries`. Weekly payouts (Q11) will read this ledger. (medium: migration 0050)
- **Migration renumbered to 0050** at the merge with main (0046 reviews and 0048 PIN service area are applied live; 0049 quotes, 0051 shops).

## 2026-11-14 — Coins meet bulk quotes (merge rulings, specs 19 + 20)

- **No coins on bulk quote orders:** the prices were negotiated with staff, so a quote order with `coins` is refused (`COINS_NOT_ON_QUOTES`). Quote orders keep their own COD ceiling (`quotes.cod_cap_paise` at acceptance); the checkout COD cap (checked after coins for normal orders) does not apply to them. (cheap: allowing coins later is one check)
- **One shop money model:** payout = the shop's own price × qty (spec 19 I1, unchanged by coins); collect = the customer's total after coins, on cash on delivery only; the coin line shows the discount MechDost pays. The coordinator asked for the customer-facing total on the shop card too; I1 ("never the customer price") wins, and on COD the collect amount is that total. (cheap: one line on the card)
- **Settlement precondition:** the weekly payout job must not count the coin discount twice (spec 20 § Rules). (medium if missed)

## 2026-11-14 — Customer reviews on the API (launch stream; user: "BUILD ALL OF THEM WE NEED THEM ALL")

Built per decision 2026-10-31 (verified purchase only, admin approves before publish). Details: spec 02 § Reviews.
**Supersedes for reviews only** the 2026-11-14 ruling "features with no API are hidden in real mode": review sections,
the write form and Admin → Reviews now work in real mode (quotes and coins unchanged by this entry).

- **Verified = one purchase:** a delivered sub-order containing the product, or a service request in `paid` /
  `completed` at the workshop (spec 06 "review after paid"; `completed` also covers a returned vehicle with no work).
  One review per customer, target and purchase; buying the same product again allows another review. (Cost if
  wrong: low — tighten to one per customer and target with a unique index change.)
- **Velocity follows spec 13 ("Reviews 5/user/day"):** 5 accepted reviews per customer per 24 h, counted in the
  database; plus 20 attempts per hour on the write route. (Cost if wrong: a customer with more than 5 delivered
  products waits a day for the rest; the number is one constant.)
- **Plain text only**, ≤ 1000 characters, stars required, text optional; no title field (the demo's title is not
  carried over: fewer fields, same signal). Reviewer shown publicly as first name + last initial.
- **Moderation is reversible** (hidden → approved allowed); hiding needs a reason **code** (spam, abusive,
  personal_data, off_topic, not_genuine, other) with an optional staff-only note (hard rule 16). Customer edits after
  sending, staff text edits, delete and partner reply are **not built** (queued in spec 02 § Reviews "Not built yet").
- **Who moderates:** the existing `reviews:moderate` permission (super admin, catalogue manager, marketing), verified
  staff, city-scoped by the purchase's city; the RBAC catalogue is unchanged.
- **Ratings:** workshop `rating_avg` / `rating_count` are recomputed in the moderation transaction (workshop row
  locked first); product ratings stay computed live from approved rows (no new product columns). Public reads are
  cached 60 s (HTTP + Next fetch cache), so an approval shows within a minute.
- **Admin → Reviews visibility:** demo queue in the browser demo, API queue with real sign-in, hidden in the mixed
  build (real data + demo sign-in), as no queue there matches what customers see.

## 2026-11-14 — UI state audit: component × state checklist as a test gate (coordinator, after the user's four layout bugs)

- UI coverage is modelled **per component** (`apps/web/e2e/state-audit/model.ts`): interaction states, cross-entity
  relations, data shapes and the widths 320–1920, combined by a deterministic pairwise generator, with full crosses
  for the high-risk components. Every combination is a line in `docs/qa/ui-state-checklist.md` and one Playwright
  test with the same id; results are ticked into the checklist from the JSON report. Why: the page matrix rendered
  the states of bug 4 sixteen times and passed (`docs/research/ui-testing-gap-2026-11-14.md`).
- Assertions are **geometric** (inside, overlap, painted over, clipped, aligned, ≥ 24 px, focus ring), also while
  each control is hovered and focused; P0/P1 fail, P2 is a note.
- CI: the 84 `core` items run on every push (report-only until the first full run is triaged, Q101); everything
  nightly (`.github/workflows/ui-state-audit.yml`, artifact only, never commits). Not part of `pnpm e2e`.
- Tooling: `apps/web/tsconfig.json` sets `allowImportingTsExtensions` so the audit's pure modules can use explicit
  `.ts` imports and run directly in Node 24 (checklist writer and ticking script); no new dependency. (Cost if
  wrong: none at runtime; `noEmit` is already on.)
- The first run is the overnight run (coordinator 2026-11-14: "dont do the tests just yet we can do them
  overnight"); the harness is type-checked, linted and unit-tested only.

## 2026-11-14 — Compare control and card actions redesigned (user: "that ui is really really buggy")

- **Replaces** the 2026-11-13 flow "another category shows 'You can compare one category at a time.' with Start a new
  comparison" on the card: cards and the product page never show compare messages. The compare tray asks once
  ("Start a new comparison with {to}? This removes {n} {from} item(s)." — **Start new** / **Keep current**) and tells
  "full" / "save refused" with **OK**. Non-modal, inside the tray; Escape keeps the list. One shared store and prompt.
- **Card action row:** superseded on 2026-11-15 by the checkbox ruling below. No new colours, fonts or radii.
- **Stored list** gains optional `name` + `lang` (category name in the page language) for the tray; never shown in
  another language. Events `compare_switch_prompted`, `compare_switch_answered`, `compare_limit_shown` (spec 12).
- Locale keys `compare.otherCategory` and `compare.startNew` removed; `switch*` and `dismiss` added (en + hi).
- Spec 21 § "Redesign 2026-11-14"; geometry tests written first and run overnight (user asked to hold browser runs).
- **Review round (2026-11-15):** the question logic moved out of the always-loaded store into the lazy tray chunk
  (controls `signal()` a CustomEvent; the loader holds the request and owns the one live region); cart limits from
  cards are told in the tray, not inside the card; the assistant button steps aside while the tray asks; the
  privacy banner and the tray publish their heights (`--consent-h`, `--tray-h`) for placement and scroll padding;
  the repeated card controls' styles are component classes in `globals.css` and the compare icons CSS masks
  (always-loaded islands 4,535 B gz vs 4,516 B before the redesign). No `cn()`/`clsx`: the project has none and
  adding a dependency for it is not worth it here (template strings stay short).
- **User ruling 2026-11-15 — "Checkbox style":** the compare control is a small "☐ Compare" checkbox (a real
  `<input type="checkbox">` with its visible word, the whole label clickable, ≥ 44 px), placed under the price and
  above the action row on product cards and right above "Add to cart" on the product page, separate from "Add to
  cart"; checked = in the compare list; accessible name "Compare {product}"; the box in the brand colour
  (`accent-color`). It replaces the icon-only ⇄ button and its word / icon / stacked modes, so "Add to cart" or the
  stepper gets the full action-row width at every card width. Another category still goes through the tray question
  and the box stays unchecked until "Start new".

## 2026-11-14 — Shop management and shop hours on the API (rulings; user: hours "keep it configurable")

Specs 03, 04, 07 and 08; migration 0051. Rulings, with the cost if wrong in brackets:

- **Why a shop is paused or suspended is a code plus a note** (hard rule 16). The codes are in
  `PARTNER_STANDING_REASONS`, stored in `partner_status_events.reason_code`. The note is the 5–300 character text the
  shop reads. The code is never preselected. Older rows and workshops keep a null code (workshops still use free
  text). (cheap: add codes to workshops later)
- **Free delivery per order group** uses the first threshold set: PIN ?? shop ?? city setting. The shop value is
  `shops.free_delivery_min_paise` (NULL = city, 0 = always free). The first set value wins even when it is higher
  than the city's. (cheap)
- **Staff edits:** a GSTIN change is an approval. It needs `partners:approve` covering the shop's city, the GSTIN
  must be valid and from the shop's state, and setting it makes an enrolled shop `registered`. A GSTIN can be
  corrected, never removed. (medium: invoices depend on it)
- **Coverage** may only use PIN codes of the shop's own city. A shop elsewhere is another shop (spec 15). Coverage
  edits are a compare-and-set on the shop's `version`. (cheap)
- **Who can do what:**
  - The admin shop inventory routes moved under one `/admin/shops/*` router (L54: no double authentication or rate
    counting).
  - Reading a shop's offers needs `partners:read` (was `partners:write`).
  - Portal access refuses staff accounts (`MEMBER_IS_STAFF`).
  - Adding a member writes `shop_users` as well as the role grant, so live pings reach shops. The owner link on
    sign-in does too: before this, production never wrote `shop_users`. (cheap)
- **Going live:** a pending shop also goes live when staff add a PIN code or a product, not only on price approval
  or the agreement. A pending shop can only be suspended by hand (kept dark while it is set up).
- **Minutes to accept:** a shop's own value (5–120) now applies when routing (the column existed but was ignored).
- **Working hours** (user 2026-11-14):
  - One window on chosen weekdays, in IST. The default for every shop is **09:00–21:00, Monday to Saturday**.
    Closing "24:00" means open until midnight.
  - The owner edits them, and so does staff. Shop staff (non-owner) cannot.
  - Routing ranks open shops first among eligible shops (before distance). Routing to a closed shop is allowed: the
    shop gets the offer at once and has until **opening + `orders.closed_shop_grace_min`** (default 60, 15–240,
    city override) to accept.
  - The stock hold is stretched to cover that.
  - **Closing soon counts as closed** (user 2026-11-14, "Yes, treat as closed"): if the timer would run past
    today's closing time, the deadline is the next opening + grace.
  - Not built: lunch breaks, holidays, a per-shop grace. (cheap: the rules live in `@mechdost/shared/shop-hours`)
- **Code review rulings (2026-11-14):**
  - A pending shop can be suspended to keep it dark; the UI warns that saving a PIN and a product publishes it.
  - A GSTIN held by another shop or a live application is refused (409 `GSTIN_TAKEN`).
  - Only active PIN codes count for going live.
  - Owners are never downgraded by "Portal access"; deactivated accounts are refused.
  - Migration 0051 backfills `shop_users` from the shop grants.
- **Seller application picker:** in real sign-in builds it lists the live API catalogue (the mode in which the form
  posts to the API). (cheap)

## 2026-11-14 — Admin analytics from our own data (user: "i want to be able to view them in our website for the admin")

- **Built-in page, not embedded PostHog** (user's choice): Admin → Analytics reads our tables through
  `GET /v1/admin/analytics/dashboard` and the Overview reads `GET /v1/admin/overview` (spec 08 "Analytics").
- **Live queries, no rollups yet:** every query is bounded by an IST date range (≤ 180 days) on an indexed column and
  cached 2 min per instance; `metrics_daily` (spec 12) waits until volume needs it (~1M events/month or p95 > 1 s).
  Each report runs in one read-only, repeatable-read transaction with a 10 s local statement timeout (one pooled
  connection, one snapshot; timeout → 503 `QUERY_TIMEOUT`), with explicit city-id lists so city indexes are used
  (code review 2026-11-14).
- **City scope:** staff see only their analytics cities (another city = 404). Web events have no city yet, so site
  traffic, the funnel's visitor steps and searches are site-wide and shown only to all-cities staff.
- **Order = cash on delivery or paid online** (the routing queue's rule); GMV excludes cancelled/rejected parts.
- **Search phrases need ≥ 3 distinct visitors** before an admin sees them (k-anonymity; they are user text; raised
  from 2 in the code review 2026-11-14). New/repeat customers are judged on the selected cities' orders only.
- **Analytics charts in SVG (no Recharts yet):** Recharts is the decided chart library (2026-10-31) but is not
  installed; the dashboard needs only single-series daily bars and a funnel, so it uses small accessible SVG/HTML
  charts on the existing tokens (accent bars, `line` gridlines, keyboard read-out, table view) instead of adding a
  dependency (lockfile churn across parallel branches, bundle weight, release-age check) the week of launch. Recharts
  stays the choice for richer interactive charts later, loaded with `next/dynamic`.
- **Indexes (0050):** `service_requests (city_id, created_at)` replaces `service_requests (city_id)`;
  `order_assignments (offered_at)` added.

## 2026-11-15 — Launch features round: refunds, account API, emails, give-up + warnings, push, home service, proof photos, workshop analytics, trust wording (user)

User 2026-11-15 ~01:00 IST: "go ahead and work on the 1,2,3,4,5,6" (6 = shop WhatsApp alert, deferred to 2026-11-16 by the user) plus new features. Answers given in the question round:

- **Refunds:** "All need approval". Every refund (rejected, cancelled, unfulfilled, support claims, part refunds) waits in a finance queue and goes to Razorpay only after a finance / super admin approves it. Refunds go to the original payment method (spec 20: never a wallet).
- **Shop gives up an accepted order:** before packing, with a reason code, the order goes back to admin to reroute (2026-11-14 ruling) and counts against the shop's score. Admin can issue a **warning** with a reason code that the shop sees. After N warnings in 30 days (admin setting, default 3) admin is **prompted** to pause the shop; it never happens automatically.
- **Push notifications (Firebase Cloud Messaging, web push):** customers (order/service/quote/support updates), shops and workshops (new order or request, timers, warnings), staff and admin (needs routing, gave up, applications, tickets), and **promotions only after a separate opt-in** (DPDP consent per purpose). Each person turns push on in their browser; an in-app notification bell shows the same items.
- **Emails:** transactional emails through Resend for orders, service requests, quotes, support and refunds, en + hi, with the sender by purpose (2026-11-13 entry). Admin can edit the templates (rule 8).
- **Home servicing:** each workshop opts in, sets its own visit fee and travel radius (km), and ticks which menu services it can do at home. The customer picks "At my home" or "At the workshop" when booking. Only workshops that cover the address are listed.
- **Before/after photos (proof of work):** required by default (at least 1 "before" at vehicle received, at least 1 "after" before marking ready). Admin settings decide whether they are required and whether they are public (shown on the workshop profile) or private (customer and admin only).
- **Workshop analytics:** both. Admin → Analytics gets a workshops section, and each workshop sees its own numbers in its portal.
- **Trust wording ("genuine", "genuine parts"):** wording only, no money-back guarantee. The user picked both tones: "Genuine parts from verified Raipur shops" and the stronger "100% genuine parts" / "Only original parts". **Advisor flag:** a stronger claim is a representation under the Consumer Protection (E-Commerce) Rules, and with no guarantee every shop must actually meet it. Mitigations: the copy is admin-editable (rule 8), and a "genuine parts only" clause is proposed for the seller agreement (Q77). Queued as Q102.
- **Process (user):** "make sure u follow the proper rules, skills and stuff for these". Each feature gets the advisor brief, a design note, a plan, TDD, docs and the gate, plus a review before merge. Agents run on Sonnet and the main session verifies their work. Market research first ("do research around more on already existing stuff + what else is out there on the market").

## 2026-11-15 — Launch features round, second answers (user, before sleeping)

- **Design docs approved** ("Approve, build them"): `docs/superpowers/specs/2026-11-15-account-api-design.md`,
  `2026-11-15-emails-design.md`, `2026-11-15-bell-push-design.md`.
- **Push:** Firebase Cloud Messaging, browser library loaded only after "Turn on". The prompt card shows **soon after
  sign-in** (user's choice over "after an order"; market scan warns a "no" is near-permanent on iPhone, so the card never
  triggers the browser prompt itself and "Not now" snoozes 14 days). VAPID key: Q103, the user sends it 2026-11-16.
- **Emails:** admin edits text per language in a fixed layout, with preview, test send and reset.
- **Home service:** the visit fee is shown upfront and added as a line on the final bill. If the job can't be done at
  home, the workshop offers to move it to the workshop with a new estimate, and the customer accepts or declines. The
  visit fee is still charged unless the workshop waives it.
- **Before/after photos public:** the admin setting alone decides; no per-request customer OK (user: "No, admin setting is
  enough"). **Advisor flag:** photos show the customer's number plate and possibly faces. Mitigations: EXIF stripped, the
  public setting is off by default, the privacy notice says workshop photos may be shown publicly when the admin enables
  it, and number-plate blur is queued as P2 (market scan). (Cost if wrong: a DPDP complaint; reversible by turning the
  setting off.)
- **COD refunds (Q104):** the customer gives a UPI ID or bank details on the support ticket. They are stored encrypted
  (spec 05 `destination_enc`) and go through the same finance approval queue. Finance pays out by hand and marks the
  refund paid with the UTR.
- **Genuine clause (Q102):** yes. The seller agreement gets a "genuine parts only" clause. A confirmed fake means the
  product is pulled and the seller can be suspended (with a reason code). The agreement text still comes from the user
  (Q77).
- **30-day labour promise (Q105):** yes, admin-configurable (on/off and the number of days, off by default). It is shown on
  workshop pages and bills when on, and workshops accept it at onboarding.

## 2026-11-15 — Next tier answers (user)

- **Coupons:** MechDost-funded and shop-funded coupons both exist from the start, and **only admin creates and configures
  them** (user: "go with option 3 but only admin configures them"). Each coupon is marked with who funds it. A shop-funded
  coupon lowers what the shop is owed on that order, and a MechDost-funded one does not. Types: % / flat / free delivery,
  minimum order, per-user limit, first order (spec 03 rules; CCPA price display rules in `research/promotions-referrals.md`).
- **Order chat / disputes:** customer ↔ MechDost support only. Support talks to the shop or workshop, and no direct
  customer ↔ partner chat.
- **Payout statements:** decide later (ties to the commission model, PENDING #9). Not built until then.
- **Product photos:** admin uploads by default. Admin settings decide whether shops may add photos to products they sell,
  and photo uploads by shops can be switched on or off. Uploads by shops show only after catalogue approval.
- **Market scan adopted (coordinator, 2026-11-15):** P0 items go into the current builds (refund status + approval SLA,
  visit fee line + arrival code, push pre-prompt, give-up reason codes that separate legitimate give-ups, and a
  dark-patterns self-audit of checkout and booking before launch). The P1 items (fixed-price inspection package, "responds
  within X min", service reminders) are queued after the next tier.

## 2026-11-15 — Test runs and GitHub Actions minutes (user)

- The repo is private, and GitHub's free plan includes 2,000 Actions minutes a month. Estimated use this month is
  already about 2,000–2,500 billable minutes (about 1,000 minutes of run time, with CI running about 4 jobs in parallel).
  Running out would stop CI and the deploy.
- **The full UI state audit is manual only** (the nightly 02:00 schedule was removed; the workflow keeps its Run button).
  Full runs happen **on the development PC**, in the early morning with one browser
  (`node apps/web/scripts/state-audit-run.mjs all`, runbook § 9.3), **once everything in the build queue is done**
  (user: "After everything"). The result is a bug report with screenshots in `docs/qa/`, and fixes follow with the user.
- **CI skips docs-only pushes** (`paths-ignore: docs/**, **/*.md` on push and pull request; no deploy follows). Code
  changes run every check as before. This also stops docs pushes from cancelling a running code CI.
- Supersedes the 2026-11-14 "nightly" line in the UI state audit entry. The per-push `core` subset stays in CI.

## 2026-11-15 — Shop gives up an accepted order; warnings to partners (user rulings; design note 2026-11-15)

- **Give-up:** a shop may give up an accepted order before packing, with a reason code; it returns to admin to reroute
  (never auto-cancelled); the customer is not told; stock goes back; it counts against the shop's score and is in its
  history. Assignment status `given_up`, order transition `confirmed -> needs_rerouting` (shop).
- **Warnings:** append-only records with a reason code (+ optional note); the shop reads its own; staff are **prompted**
  (never automatic) to consider a pause at N warnings in a rolling window (settings `partners.warning_threshold` = 3,
  `partners.warning_window_days` = 30, global-only); pausing stays the existing standing flow.
- **Calls made (cost if wrong in the design note):** a shop that gave an order up stays offerable (flagged); the customer's
  earlier "confirmed" row stays visible while the step back is hidden; the window is 30 x 24 h UTC; workshop warnings are
  built in the model and repository, HTTP/UI later.

## 2026-11-15 — Email merge rulings (coordinator, security review)

- **Public partner applications are not emailed.** The address on the public form is unverified and anyone can type
  it, so mailing it would make MechDost a spam/phishing relay (security review). Invited applicants (whose address an
  admin entered) get "received"/"approved". Public applicants keep the reference shown on screen. Staff decisions
  (approve or reject) still mail the form's address once per human decision; that is low risk and accepted.
- **Refund emails use the shared catalogue.** `refund_requested`, `refund_processed` and the new `refund_declined` (en +
  hi, admin-editable) are sent through `queueRefundEmail`. The customer sees the order (group) code.
- The email migration was renumbered **0056** at merge.

## 2026-11-15 — Workshop benchmark anonymity (coordinator, security review)

- The city benchmark in a workshop's own portal leaves out **every workshop the asking owner holds** and needs at least
  **five other workshops** with each figure (`WORKSHOP_BENCHMARK_MIN`). A median is always one real workshop's value, so
  a small group would let an owner work back to a competitor's numbers. Admin medians (admin sees every workshop by
  name) keep the per-metric minimum of three. Cost if wrong: small cities show no benchmark until five workshops have
  data.

## 2026-11-25 - Staff sign-in: one bot check, signed single-use challenge, no false failure

- **Decision:** (1) The second staff call (`POST /v1/auth/password` with the phone ID token) no longer needs a second Cloudflare Turnstile token when it carries the `staffChallenge` the first call returned: an HMAC token (keyring index key, label `staff-challenge-v1`) of `{user id, firebase uid, phone, exp +5 min, nonce}`, consumed once through the fail-closed rate store (`staff_challenge_once`). A missing, expired, forged, foreign, replayed or phone-token-less challenge means Cloudflare is required, as before. (2) Turnstile in the browser no longer gives up at 20 s: a working widget is waited for up to 60 s with a calm "Still checking your browser…" line after 8 s; a real widget error or expired token still fails at once. (3) The phone code's reCAPTCHA verifier is made and rendered while the person types (no SMS before the password is verified). (4) New event `auth_timing` (spec 12) records where the time of each attempt went.
- **Reason:** user report (screen recordings): password step "Checking…" ~14 s, code step ~10 s, first attempt "We couldn't finish the security check" after the 20 s cut-off on a widget still "Verifying…". Server time is 0.8 s per call, so the time is in the browser (two Cloudflare checks, reCAPTCHA load).
- **Why the weaker check is safe:** the first call was bot-checked and the password verified; Firebase phone auth runs its own reCAPTCHA before sending any SMS; the challenge is signed, 5-minute, bound to the user, uid and phone, only counts with a phone ID token of that account, and is single use (atomic, fail closed); per-IP limit, 5-failure lock before the password check, phone-code freshness and once-per-phone-session are unchanged. An attacker without the password cannot obtain a challenge; one with it still needs the victim's phone code.
- **Alternatives:** keep two Cloudflare checks and only prefetch (still two checks, the second still slow on a cold widget); store challenges in Redis (needs a write per staff sign-in, the HMAC token needs none but the single-use mark); make the challenge long-lived (rejected: 5 min matches the phone-code window). Cost if wrong: a leaked challenge plus the password and a fresh phone code of that account is needed to use it, which already is a full sign-in.

## 2026-11-29 - "Sign in again" only when Firebase confirms it; hiccups are "try again"; the garage list reads in a fixed number of queries

- **Decision:** (1) The browser says "sign in again" (`AUTH_REQUIRED`) only when Firebase has finished restoring the session, found no user, and either no device key is saved or the server refused it (`lib/auth/token-outcome.ts`). A token refresh that failed (network, slow phone), a device resume that could not reach the server (offline, 5xx, 429) and a 401 `TOKEN_EXPIRED` are never a sign-out: the first two answer `NETWORK` ("could not reach MechDost, try again"), the third refreshes the token and repeats the call once. The site session is no longer cleared on a resume that merely failed to connect. (2) A GET that hit status 0/502/503/504 is repeated once (600 ms later) by `authed` and `adminApi`; writes are never repeated. (3) `listGarage` reads all vehicles together (about a dozen queries in total, 73 -> 12 for six vehicles) through the same input loader as the single-vehicle page, so list and page cannot drift.
- **Reason:** founder, 2026-11-29: "a lot of stuff failing to load and asking me to sign in again while i just signed in like 2 minutes ago". API logs showed no 401s but four `GET /v1/me/garage` 504s at the API's 10 s timeout. Every API helper treated "no token" as "signed out" and swallowed errors from the token refresh (`.catch(() => null)`), and a resume that failed to connect ended the site session.
- **Alternatives:** map 5xx to the sign-in message less often (does not fix the null token path); a global statement timeout on the pool (Supabase transaction pooler may reject the startup parameter; queued as Q-STMT-1 in `docs/questions-for-user.md`).

## 2026-12-01 — Mechanic Network: an optional profile photo (founder)

Founder: "give mechanics option to add a profile photo in the mechanic network its completely optional tho".

- **No migration:** `ustaad_members.photo_media_id` (nullable FK to `ustaad_media`, `ON DELETE SET NULL`, indexed) has existed since `0088`; the member card DTO, the post author DTO, `usefulBy` and the "profile photo of a member who has not left and is not banned" host of `readableUstaadMedia` already carry it. What was missing is the way to set it, the UI and the setting.
- **API:** `PUT /ustaad/me/photo {mediaId}` and `DELETE /ustaad/me/photo` (actor-scoped, strict Zod, the member write rate rule, `ustaad_events` `photo_set` / `photo_removed`, analytics `ustaad_profile_photo_set {replaced}` / `ustaad_profile_photo_removed {by}`). The media must be the caller's own image in the live bucket, `verified` (cleared by the upload pipeline), without a `safety_flagged` event (`PHOTO_FLAGGED`), not yet used by a post, comment, message or another member (`USTAAD_MEDIA_INVALID` for foreign, missing, wrong kind or reused: one answer, no probing; `PHOTO_NOT_CLEARED` for pending or rejected). A conditional update on the member `version` (409 `STALE_MEMBER`). `MemberView` and the card now carry `photoMediaId`.
- **Admin control:** `ustaad.profile.photos_enabled` (default on; Admin → Ustaad → General). Off: new photos refused (`PHOTOS_OFF`), the control disappears from Me, and `readableUstaadMedia` stops serving member photos, so every avatar falls back to the initials. Nothing is deleted.
- **Moderation:** staff can take a photo down with `removeUstaadMemberPhotoByStaff` (clears the column, event `photo_removed` with a reason code, never on one's own member row). The existing report/removal flow already treats a member's photo as part of the `member` target. A removed or blocked photo is simply unreadable (404) and the avatar keeps its initials. Not built: an admin screen button for the takedown (the repository function is ready; queued with the console round).
- **Web:** Me → under the ID card, "Profile photo (optional)": pick (camera or gallery) → square crop preview with a zoom slider (centred crop, no new dependency) → the picture is redrawn at 480 x 480 on the phone (no EXIF) → the normal upload with progress → set. Change / Remove when set. `Avatar` (feed, comments, stories, "found it useful" row, Discover, Messages list and thread, new chat, My network) shows the photo over the initials in a box of fixed size (no layout shift), the signed URL is asked for only near the screen and cached 5 minutes per photo, `alt=""` (the name is next to it). Never shown to non-members, never in WhatsApp or email.
- **Security review fix (2026-12-01):** in the image pipeline the file became `verified` before the classifier verdict was written, so a photo could be set in that gap. The verdict (`safety_flagged`) is now written BEFORE `verified`; `flagUstaadMediaUnsafe` also clears any member photo pointing at the file in the same transaction (`photo_removed` by system, reason `safety_flagged`); `readableUstaadMedia` refuses a flagged file in the member-photo branch. The staff takedown API route is not built (needs city scoping and audit wiring); the repository function is ready and the route is queued.
- **Reason:** founder request; reuses the media pipeline, safety pass and visibility rules instead of a second photo path. **Alternatives:** a crop library (new dependency, rejected: the centred zoom crop is enough); a new `member_photo` report target (the `member` target already covers the photo).
- Tests: `packages/db/test/ustaad-profile-photo.test.ts`, `apps/api/test/ustaad-profile-photo-api.test.ts`, `apps/web/test/ustaad-avatar-photo.test.ts`; state-audit axes `photo` on API-USTAAD-ME / FEED / MESSAGES / DISCOVER.

## 2026-12-01 — Mechanic Network Discover search gets autocomplete (founder)

Founder: "the discover section search for mechanics should have autocomplete too".

- The Discover search field is now a combobox: from 2 characters (200 ms pause) up to 6 mechanics by name (either
  script, typo tolerant, prefix before contains before sound-alike before typo, then helpful answers), up to 3 work
  words and 3 tags, and "See all results" last. Names only, so `suggest_me = false` members are still found by name and
  nothing else; blocks both ways, restricted, banned and left members and the caller never appear; rows carry only the
  public member card fields (no distance, phone or point). Spec 23 § 9.4a has the full rules.
- API `GET /ustaad/discover/suggest`: own rate rule 40/min (so typing never eats the 60/min search budget) and, after the
  security review (enumeration by two-letter prefixes), its own daily allowance: members returned count against
  `suggest_served` (admin setting `ustaad.discover.suggest_profiles_per_day`, default 300); past it `members: []`,
  `capped: true`, the UI points to the full search (no error).
- Migration `0135_ustaad_discover_suggest.sql` (two trigram GIN indexes on `ustaad_members`, and the `suggest_served` kind in the `ustaad_daily_counters` check), additive, **not applied**:
  the lead applies it **before** the code goes live (the new counter kind needs the widened check, or the suggestions
  would fail with a constraint error for members who get rows). The trigram indexes are only a speed-up.
  `0135_snapshot.json` was written by hand from the 0133 snapshot (`generate` numbers from the journal and emitted a
  `0128_*` file); 0031 and 0116 also have no snapshot, so the repo does not require one per migration.
- Analytics: `ustaad_discover_suggest_shown` and `_picked`; no typed text (spec 12 PII rule).

## 2026-12-01 — The workshop is told when a booking it holds is cancelled (founder, Q-CS-1)

Founder: "Yes workshops should get the cancel notice", and "U can create a WhatsApp template for them too".

- A customer cancel (`cancelMyServiceRequest`) or a staff cancel (`cancelServiceRequestByStaff`) of a request a workshop holds (`workshop_id` set: awaiting, proposed, confirmed or later) tells every person of that workshop (the people with a `user_roles` grant for it): bell `workshop.booking_cancelled` (urgent, opens `/partner/workshop`) + email `workshop_booking_cancelled` (en + hi), and WhatsApp `workshop_booking_cancelled` (event `service.workshop_cancelled`, utility, partner, no button, only the request code). One function, `queueWorkshopBookingCancelled` (`service-notifications.ts`), called inside the cancel's transaction after the state change: once per person and request version (outbox dedupe), a repeat cancel is refused by the version check before anything is queued, and a request no workshop holds yet (needs routing) tells nobody. Never the customer's name, phone or vehicle.
- Other paths that end a held booking: staff **reject** is only possible from `needs_routing` (no workshop holds it); **reroute** from `awaiting_workshop` or `proposed` moves it to another workshop (no cancel notice; the workshop only proposed, and the portal drops the job on the next load). Whether to tell the workshop it lost the job is queued in Q-CS-1's note. There is no timeout path that cancels a service request. Services raise no open "new booking" bell, so there was nothing to clear.
- WhatsApp goes through `queueWhatsApp`: silent until Meta approves a language and staff switch the event on. The template is in the catalogue and the dry run (`pnpm wa:templates`: 52 templates, 0 problems) but is **not submitted to Meta**; the lead submits after the merge.
- Tests: `packages/db/test/workshop-cancel-notify.test.ts`; catalogue parity in the shared tests.

## 2026-12-01 — Mechanic Network placeholder for signed-in non-members: apply, or verification progress (founder)

Founder (2026-12-01): "Someone who's signed in but not a mechanic should see [the] preview with the apply option, but if they have applied as a mechanic and are yet to be verified they should see the verification progress button." The network most likely launches today.

- **Decision:** a signed-in person the network is not open to sees the SAME static placeholder as the signed-out visitor (`UstaadPreviewFrame`, no feed data fetched or drawn), with their own card (`entry-card.tsx`, pure choice in `lib/ustaad/entry-state.ts`): no application → "Apply as a mechanic" (no "Sign in" link); new or in review → a "being checked" line and "See verification progress" (links to `/partners/apply/mechanic`, which for a signed-in account shows that application and its reference without a code lookup); rejected → "not approved, you can apply again" and Apply (that form already allows a new application after a rejection); approved but not yet a member → "Join the Mechanic Network" (`/ustaad/join`); application lookup failed → a note and Apply (that page shows an existing application instead of a second form, so it is safe). While the lookup runs a skeleton of the card's height holds the space (no flash of the wrong card).
- **Where:** the gate (`UstaadGate`) shows it instead of "page not found" for a signed-in viewer in the staff preview who is neither staff nor a tester (every `/ustaad/*` page, since the shell is not drawn for them); the Home shows it in `open` mode when `GET /v1/ustaad/me` answers `USTAAD_NOT_ELIGIBLE` (`BannedGate` takes a `notEligible` slot). Other pages in `open` mode keep the existing not-eligible card (it already has one next action and the workshop link).
- **Unchanged:** the API is the boundary (member routes still answer 404/`USTAAD_NOT_ELIGIBLE`); noindex; the guest placeholder.
- **Trade-off:** on the Home in `open` mode the page still draws its own frame for a moment until the member probe answers (members keep the instant Home); only then the placeholder replaces it.
- Click ids: `ustaad_entry_apply`, `ustaad_entry_progress`, `ustaad_entry_join`. Audit row `API-USTAAD-ENTRY` (`entry=apply|review|rejected|error|loading`). Test: `apps/web/test/ustaad-entry-state.test.ts`. Closes Q-QB-2's "page not found" for signed-in non-members.

## 2026-12-01 — Home page crashed for every signed-in partner (hotfix)

Live 09:40 IST: "Your partner space" read the raw `getMessages()` group; next-intl precompiles messages (`precompile: true`), so `title` ("Welcome back, {name}", the only one with an argument) reached the island as compiled data and `.replace` threw, taking the home page to the error page. Fix: the slot builds the copy with the translator (`partnerSpaceCopy`, `title` keeps a literal `{name}`), and the island falls back to the key for any non-string value. Rule: never pass raw `getMessages()` values to components as strings (only `NextIntlClientProvider` takes them). Correction (same day): the UI state audit rows HOME-PARTNER-SPACE-* do catch it ("N(...).replace is not a function", run 46573008310), but the batch was deployed before those new rows were run. Rule from now on: every new or changed state-audit row runs on GitHub (`gh workflow run ui-state-audit.yml -f only=<prefixes>`) and passes before the batch is merged to main. Guard: `apps/web/test/partner-space.test.ts` "partner space copy reaches the island as plain text".

## 2026-12-01 — Mechanic Network: members can edit their own posts; polls are never closed early (founder, Q-U-MINE1)

Founder: "yes they can edit the posts and no the polls close by themselves". Members edit their own posts, questions and answers from My posts and from the post itself, any time. The new text goes through the same moderation as a new post, the post shows "Edited", and every earlier version is kept (append-only) for moderators and complaints. A poll's question and options cannot be changed once anyone has voted (builder call: changing them would change what people voted for); its body text can. Polls end only at their set end time; there is no "close early". Deleting a question or an answer stays not offered (not asked).

## 2026-12-01 — Deploys never show the error page to an open tab (version skew)

Founder hit the error page on /checkout while paying (live ₹1 rider test). Evidence: the Deploy run for a008e8cd swapped the stack 19:05:19–19:06:19 UTC and order MD-RPR-2026-GH5KND-1 was placed at 19:06:27 UTC; the open page ran the old build and asked the new server for files it no longer had. Fix: `deploymentId` = the build commit (NEXT_PUBLIC_SENTRY_RELEASE, already passed by the Deploy workflow), so navigations after a deploy are full loads; and `lib/version-skew.ts` makes the three error boundaries reload once on chunk-load / dynamic-import / unknown Server Action errors (at most once a minute per tab, never when storage is blocked; those errors are not sent to Sentry). Guard: `apps/web/test/version-skew.test.ts`.

## 2026-12-01 — Dock "Network" tab for Mechanic Network members (founder)

Founder: "for mechanics at the bottom bar … remove one of the 4 … and then add mechanic network down there for easy accessibility". Builder call on which one: "Workshops" (finding a workshop is for vehicle owners) becomes "Network" (/ustaad) for anyone the pre-paint partner hint marks mechanic or workshop (the people the network is for); everyone else keeps today's dock. CSS swap (`.tab-guest-only` / `.tab-member-only`), no session read, no layout shift. Guard: `apps/web/test/network-tab.test.ts`.

## 2026-12-01 — Account menu drawn over "Recently viewed" (founder desktop photo)

Cause: /account returned two siblings (overview + Recently viewed) into the account grid (220px menu | content); the second landed in the menu column on row 2 and slid under the sticky menu on scroll. Fix: the page returns one content column. Guard: apps/web/test/account-single-column.test.ts (no account page returns a fragment of sibling blocks). Why the audit missed it: no account row seeds Recently viewed at desktop width and scrolls; added to the consistency sweep follow-ups.

## 2026-12-01 — Growth analytics (Admin → Analytics → Growth)

Founder: "in the analytics we also need analytics like how many users visited the site vs how many users signed up for daily, day wise, weekly monthly etc u can research more on common startup analytics"; "you also need to show like retention rate and times and stuff like that too so we can improve on the basis of that"; "make sure u don't slow the api down or increase any usage cost".

- **Metric set and definitions:** `docs/research/startup-analytics.md` (AARRR + marketplace; visitor = distinct `anonymous_id`; new = no page view in the 30 days before; sessions split after 30 minutes; bounce = one page and under 10 engaged seconds; activated = first order, booking or network post; N-day retention on daily cohorts, weekly rows are sums; IST days, Monday weeks).
- **Cost rule:** no new request or Redis call on any customer path; aggregation only in the worker at 03:30 IST (incremental, one day per transaction, 60 s timeout, catch-up up to 7 days); the admin reads only `analytics_daily` plus a today-only query, cached five minutes; **no index added to `events`**; `page_engaged` is never forwarded to PostHog.
- **Raw `page_engaged` is not pruned:** `events` is append-only (`events_append_only` trigger, 0030), so the "delete after 35 days" idea in the first research draft is dropped. Volume is kept low instead: at most one per page view, only on the first hide; in-site navigation rides on the next `page_view`. Raw-event retention by partition drop stays as spec 12 says (Q-GROWTH-3 for the storage plan).
- **Charts:** the brief said Recharts; the dependency-free SVG charts stay (decision 2026-11-14 "Analytics charts in SVG", JS budget), one measure per chart (visitors and sign-ups are two charts, never a dual axis).
- **Permission:** new `analytics:growth` (super_admin through all permissions, finance, marketing) plus an all-cities grant, because web events carry no city. Marketing sees network **counts** only, never network content.
- **Bots:** dropped at ingest by User-Agent (an empty UA too); our own Playwright CI (HeadlessChrome) is therefore never stored.
- **Sign-up and sign-in success events** added (client + server), see spec 12.
- **Week 1 to 8 retention curves** are left for a follow-up (they need a per-visitor first-seen store or a longer scan); D1/D7/D14/D30 ship now.

## 2026-12-02 — Assistant answer length per reply style

Live test 2026-12-02 03:35 IST: a Hindi battery-fitment question ended `truncated` at the 400-token ceiling and went to the WhatsApp hand-off. Devanagari costs about 2.5× the tokens of English for the same sentence. Ceilings are now 400 (en), 500 (Hinglish), 1000 (hi) — the same answer length, so about the same cost per answer. A reply that is cut anyway keeps its whole sentences (trimmed at । . ! ?) with its product cards; only a reply with no whole sentence hands off. Code: `assistantMaxTokens`, `trimToSentence` (apps/api/src/assistant/engine.ts); test apps/api/test/assistant-length.test.ts.

## 2026-12-02 — Admins can use My Garage

Founder: "admins can be given access to my garage aswell". Every signed-in account is also a customer on the API (implicit customer role), so only the page gate changed: `GARAGE_ROLES` = customer + admin in apps/web/src/components/garage/garage-page.tsx (test apps/web/test/garage-admin-access.test.ts). Shop and workshop partner accounts keep the "My Garage is for customer accounts" card.

## 2026-12-02 — Mechanic Network RBAC, staff tools in the network, pinned/featured posts and network analytics

Founder: "in the mechanic network have u not done proper rbac, what all the admins can see and what all the mechanics
see and also the admins view in the network like it should have proper moderation stuff ykwim etc etc"; "we need a
separate mechanic network analytics too for everything to see how much users are engaging and interacting"; "research
properly on any other such stuff we might have missed and add them too"; on the role proposal: "yes" (ops_manager +
support_agent get `ustaad:moderate` (+read), bans keep four-eyes; city_manager `ustaad:read` + `ustaad:analytics`
city-scoped; marketing `ustaad:analytics` counts only; community_manager + `ustaad:analytics`); and "yes u can add
pinned or featured post".

- **RBAC (amends spec 23 § 3):** new permission `ustaad:analytics`. ops_manager: read + moderate + analytics;
  support_agent: read + moderate (the grievance desk; no takedown, verify or exact pin); city_manager: read + analytics
  for the assigned city; marketing: analytics only (counts, never content, never member ids or handles);
  community_manager: + analytics. Four-eyes, self-moderation, city scope and masked phones are unchanged. Supersedes the
  2026-11-26 line "ops read; marketing never reads the network" for those roles. Matrix before/after: spec 23 § 21-RB.
- **Staff tools inside the network (§ 21-ST):** a staff member with `ustaad:moderate` (or `ustaad:read`, view only)
  gets "Staff tools" on posts (⋯ sheet), comments, questions, answers (an inline disclosure, never a second sheet) and
  profiles; a "Staff view" pill in the header. Every decision runs through the queue's own `actOnUstaadReport`: the
  item's oldest open report in the staff member's cities, or a new `staff` report (as Members → sanction already did),
  so archive, strikes, notices, four-eyes bans, `SELF_MODERATION`, `ustaad_events` and `audit_log` are one
  implementation. A member target takes only warn / restrict / ban (422 `USTAAD_MEMBER_ACTION`). Members never get the
  tools: the caps call is made only by a staff session, and every staff route is 403 for them. Reporter identities are
  never returned (counts only).
- **Pinned and featured posts (§ 21-ST):** `ustaad_posts.pinned_at / pin_until / pinned_by / featured_until /
featured_by`; at most `ustaad.feed.max_pinned` (3) live pins per city (advisory lock per city, 409
  `USTAAD_PIN_LIMIT`), optional end date ≤ 90 days; a feature lasts `ustaad.feed.feature_days` (7). Pinned posts sit on
  top of For you in their own city (newest pin first, even past the feed window); featured posts get +50 on the
  100-point score. Reason codes `safety_notice | great_answer | community_update | event | other` + note; every change
  in `audit_log` (`ustaad.post_pinned` …) and `ustaad_events`. A trigger clears pin and feature the moment a post leaves
  `visible` (removed, held, hidden, taken down), and a CHECK forbids a pinned non-visible post. Members see "Pinned by
  MechDost" / "Featured" (en + hi, words, never colour alone).
- **Network analytics (§ 21-AN):** a separate city-scoped table `ustaad_analytics_daily` (the site-wide
  `analytics_daily` has no city, and community and city managers are city-scoped), filled by the worker at 03:45–06:00
  IST, recomputing the last 7 days each night (late answers, decisions and retention mature); one transaction per day,
  60 s statement timeout, upserts. Activity comes from `ustaad_member_active_days`, written in the same statement as the
  existing ≤ 1-a-minute last-active touch (no new request). BRIN indexes on the day-scanned tables. The page reads only
  roll-up rows plus one indexed "active today" count, cached five minutes; SVG charts (decision 2026-11-14), en + hi,
  CSV of counts.
- **Security review (lead, 2026-12-02), two fixes:** counts-only viewers get no member ids or handles in top
  contributors; identities are shown only for members of cities inside the caller's `ustaad:read | ustaad:moderate`
  scope (an analytics grant wider than the read grant never reveals other cities' members). Tests in db and api.
- **Migration 0140** (additive, not applied): the two tables, the pin columns + CHECK + trigger, BRIN indexes.
- **Research and ranking:** `docs/research/ustaad-trust-safety.md`; P1 items queued as Q-UTS-1…5, P2 items in PENDING.

## PENDING DECISIONS (ask "what's pending" to review)

| #   | Topic                                                                                                                                                                                                                                                                                                            | Leaning                                                                             | When                                 |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------ |
| 1   | Payment methods at launch (COD + Razorpay vs COD only vs Razorpay only)                                                                                                                                                                                                                                          | Most probably COD + Razorpay                                                        | Later                                |
| 2   | Post-purchase P1 items at launch (exchanges, reminders, disputes, order chat)                                                                                                                                                                                                                                    | Probably include all (option 3)                                                     | Later (user, 2026-11-01)             |
| 3   | WhatsApp handoff from support tickets — **built 2026-11-03**: inbound WhatsApp → tickets, replies inside the 24 h window (spec 09)                                                                                                                                                                               | —                                                                                   | Later                                |
| 4   | Vehicle master data source (curated CSV vs licensed DB)                                                                                                                                                                                                                                                          | Most probably curated CSV, admin-editable, Vahan later                              | Later                                |
| 5   | Vehicle fields may change                                                                                                                                                                                                                                                                                        | Option 1 for now                                                                    | Open                                 |
| 6   | Messaging provider (MSG91 vs Twilio) — **SMS only**; WhatsApp decided 2026-11-02: Meta Cloud API direct                                                                                                                                                                                                          | MSG91                                                                               | Later (setup only, not during build) |
| 7   | Geocoding/autocomplete + routing provider (Google Places vs Ola Maps; OSRM/Ola routing)                                                                                                                                                                                                                          | Decide via 50-address Raipur bake-off                                               | During service-flow build (Phase 2)  |
| 8   | ~~Hindi UI at launch or P1~~ decided: both at launch                                                                                                                                                                                                                                                             | —                                                                                   | Done                                 |
| 9   | Commission and payout model for shops/workshops                                                                                                                                                                                                                                                                  | Ledger built generically; rates configurable per category/partner; user will decide | Later ("ill tell u on this later")   |
| 11  | GSTIN + address confirmed 2026-11-01; CIN + grievance officer name still needed                                                                                                                                                                                                                                  | —                                                                                   | Before launch                        |
| 12  | Razorpay MCP connection (test keys)                                                                                                                                                                                                                                                                              | Add when Razorpay account is ready                                                  | Later                                |
| 13  | ~~"ux superpower" skill identity~~ confirmed obra/superpowers (2026-11-01)                                                                                                                                                                                                                                       | —                                                                                   | Done                                 |
| 14  | Baseline walkthrough: remaining untouched P0 items use the baseline defaults (coupons engine, attribute sets, part numbers, SEO, OOS handling, admin CRUD conventions, impersonation in P1)                                                                                                                      | Defaults                                                                            | Confirm anytime                      |
| 15  | Vehicle fields, commission, payment methods, post-purchase P1 — see rows 1, 2, 5, 9                                                                                                                                                                                                                              | —                                                                                   | —                                    |
| 16  | Hindi map: roads without `name:hi` in OSM show their local (English) name on `/hi` — keep, or hide them (inbox Q64)                                                                                                                                                                                              | Keep showing the local name; refs (NH30) always                                     | Before launch                        |
| 17  | Bulk quotes: attachments (≤ 5 MB images/PDF) and read receipts in the thread (spec 19)                                                                                                                                                                                                                           | Build with Supabase Storage after launch                                            | After launch                         |
| 18  | Bulk quotes: online payment (Razorpay) for an accepted offer, and whether staff choose COD / online per offer                                                                                                                                                                                                    | COD only at launch; add online with the Razorpay live keys                          | After launch                         |
| 19  | Coin order-reward guard: what stops order → delivery → claim → repeat farming before `coins.earn_order_bp` / `coins.first_order_bonus` can be above 0 (options: rewards only after the claim window with no open ticket, per-customer monthly cap, minimum order, first order only for verified phone + address) | Decide when enabling (user 2026-11-14); saving above 0 is refused meanwhile         | Before order rewards are switched on |
| 20  | Job photo purge: how long soft-deleted and orphaned photo objects stay in the private bucket, and who may restore one                                                                                                                                                                                            | Keep them (audit and complaints) until a retention job is chosen                    | Before launch                        |

## 2026-12-01 — Vehicle catalogue and vehicle picker; closes pending decision #4 (founder)

Founder (photo of the workshop form, "Make and model: e.g. Honda Activa 6G" typed by hand): "we need to have the users
select their vehicles you can try and get a list of vehicles used in India instead of just having the user type it all
so get that properly u can scrape from multiple websites and research etc and give an others option for the ones we
can't find so user can select others and then type it".

- **Decision (closes pending #4, "vehicle master data source"):** a curated, sourced catalogue of Indian makes and
  models (2W, 3W, 4W; current, 2010 onwards and common older ones), every row with its sources, admin-editable, grown
  from what people type under "Other". 914 models in 77 makes at first build; sources, method and the quality caveats
  (734 rows from builder knowledge only, 408 with approximate years) in `docs/research/vehicle-catalogue.md`.
  Aggregators that forbid copying (CarDekho, CarWale, BikeWale, ZigWheels…) were not used. Licensed data or Vahan stays
  possible later (the `source` / `sources` columns take another origin).
- **Schema (migration 0139, additive, not applied):** `vehicle_makes` + `name_hi`, `aliases`, `popular_types`,
  `sort_order`, `active`, `source`, `sources`, `edited_at/by`, `version`, `updated_at`; `vehicle_models` + `slug`,
  `name_hi`, `aliases`, `body` (`VEHICLE_BODIES`: scooter, motorcycle, moped, auto_passenger, auto_cargo, e_rickshaw,
  hatchback, sedan, suv, muv, van, pickup; named "body", not "segment", because `vehicle_segments` already means the
  product shopping segments), `fuels[]`, `year_from/to`, `years_approx`, `discontinued`, `popular`, `active`, `source`,
  `sources`, `edited_at/by`, `version`; new `vehicle_custom_entries` (deny-all RLS, no user id); `vehicles`,
  `service_requests` and `rsa_requests` + `vehicle_make_id`, `vehicle_model_id`, `vehicle_custom`. Old free-text rows
  stay valid (ids null, `vehicle_custom` false).
- **Seed:** `pnpm db:seed:vehicles [--dry-run] [--update]`, add-only; `--update` never touches a row an admin edited.
- **Picker lists from the API, not a static JSON:** `GET /v1/vehicles/makes?type=` and
  `GET /v1/vehicles/models?makeId=&type=`, public, per-IP limit (120/min), 2-minute per-instance cache + 5-minute shared
  cache. Reason: the admin edits the catalogue (hard rule 8) and only the lists a person opens are fetched; a static
  file would ship ~60 KB to every form and go stale between deploys. No Zod in the browser for these answers.
- **Forms wired:** workshop booking and "Let MechDost choose" (`booking-form-api.tsx`), My Garage add / edit
  (`g-add.tsx`, replaces the hard-coded `POPULAR` list), roadside help (optional). Each sends the catalogue ids or
  `vehicleCustom` with the typed names; the API checks ids (exist, active, same type) and stores catalogue names, so a
  tampered text cannot hide the real pick. Signed-in people see their My Garage vehicles first as one-tap chips (plate
  masked "CG04 •• 1234"). The demo-mode forms and the unused account `VehiclesApi` form were not changed (the picker
  falls back to two text fields when the list cannot load).
- **Admin:** Catalogue → Vehicles (`categories:write`: super admin, catalogue manager): makes and models list / search /
  edit / add (compare-and-set, audited, marked edited), and "Vehicles people typed" with "Add to catalogue" / "Dismiss".
- **Analytics:** client `vehicle_picker_custom_used`, `vehicle_picker_saved_used`, `vehicle_picker_completed`; server
  `vehicle_custom_recorded`, `admin_vehicle_make_saved`, `admin_vehicle_model_saved`, `admin_vehicle_custom_resolved`.
- **Alternatives:** a static JSON built at deploy (rejected above); a licensed database (cost, licence, not needed to
  start); scraping aggregators (their terms forbid it).

## PENDING DECISIONS (ask "what's pending" to review)

| #   | Topic                                                                                                                                                                                                                                                                                                            | Leaning                                                                                                   | When                                                                                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1   | Payment methods at launch (COD + Razorpay vs COD only vs Razorpay only)                                                                                                                                                                                                                                          | Most probably COD + Razorpay                                                                              | Later                                                                                     |
| 2   | Post-purchase P1 items at launch (exchanges, reminders, disputes, order chat)                                                                                                                                                                                                                                    | Probably include all (option 3)                                                                           | Later (user, 2026-11-01)                                                                  |
| 3   | WhatsApp handoff from support tickets — **built 2026-11-03**: inbound WhatsApp → tickets, replies inside the 24 h window (spec 09)                                                                                                                                                                               | —                                                                                                         | Later                                                                                     |
| 4   | Vehicle master data source (curated CSV vs licensed DB) — **decided 2026-12-01**: curated, sourced catalogue, admin-editable, grown from typed "Other" entries (`docs/research/vehicle-catalogue.md`)                                                                                                            | Most probably curated CSV, admin-editable, Vahan later                                                    | Later                                                                                     |
| 5   | Vehicle fields may change                                                                                                                                                                                                                                                                                        | Option 1 for now                                                                                          | Open                                                                                      |
| 6   | Messaging provider (MSG91 vs Twilio) — **SMS only**; WhatsApp decided 2026-11-02: Meta Cloud API direct                                                                                                                                                                                                          | MSG91                                                                                                     | Later (setup only, not during build)                                                      |
| 7   | Geocoding/autocomplete + routing provider (Google Places vs Ola Maps; OSRM/Ola routing)                                                                                                                                                                                                                          | Decide via 50-address Raipur bake-off                                                                     | During service-flow build (Phase 2)                                                       |
| 8   | ~~Hindi UI at launch or P1~~ decided: both at launch                                                                                                                                                                                                                                                             | —                                                                                                         | Done                                                                                      |
| 9   | Commission and payout model for shops/workshops                                                                                                                                                                                                                                                                  | Ledger built generically; rates configurable per category/partner; user will decide                       | Later ("ill tell u on this later")                                                        |
| 11  | GSTIN + address confirmed 2026-11-01; CIN + grievance officer name still needed                                                                                                                                                                                                                                  | —                                                                                                         | Before launch                                                                             |
| 12  | Razorpay MCP connection (test keys)                                                                                                                                                                                                                                                                              | Add when Razorpay account is ready                                                                        | Later                                                                                     |
| 13  | ~~"ux superpower" skill identity~~ confirmed obra/superpowers (2026-11-01)                                                                                                                                                                                                                                       | —                                                                                                         | Done                                                                                      |
| 14  | Baseline walkthrough: remaining untouched P0 items use the baseline defaults (coupons engine, attribute sets, part numbers, SEO, OOS handling, admin CRUD conventions, impersonation in P1)                                                                                                                      | Defaults                                                                                                  | Confirm anytime                                                                           |
| 15  | Vehicle fields, commission, payment methods, post-purchase P1 — see rows 1, 2, 5, 9                                                                                                                                                                                                                              | —                                                                                                         | —                                                                                         |
| 16  | Hindi map: roads without `name:hi` in OSM show their local (English) name on `/hi` — keep, or hide them (inbox Q64)                                                                                                                                                                                              | Keep showing the local name; refs (NH30) always                                                           | Before launch                                                                             |
| 17  | Bulk quotes: attachments (≤ 5 MB images/PDF) and read receipts in the thread (spec 19)                                                                                                                                                                                                                           | Build with Supabase Storage after launch                                                                  | After launch                                                                              |
| 18  | Bulk quotes: online payment (Razorpay) for an accepted offer, and whether staff choose COD / online per offer                                                                                                                                                                                                    | COD only at launch; add online with the Razorpay live keys                                                | After launch                                                                              |
| 19  | Coin order-reward guard: what stops order → delivery → claim → repeat farming before `coins.earn_order_bp` / `coins.first_order_bonus` can be above 0 (options: rewards only after the claim window with no open ticket, per-customer monthly cap, minimum order, first order only for verified phone + address) | Decide when enabling (user 2026-11-14); saving above 0 is refused meanwhile                               | Before order rewards are switched on                                                      |
| 20  | Job photo purge: how long soft-deleted and orphaned photo objects stay in the private bucket, and who may restore one                                                                                                                                                                                            | Keep them (audit and complaints) until a retention job is chosen                                          | Before launch                                                                             |
| 21  | Credit notes: who issues them once Q97 (invoice issuer) is decided, and whether they need a PDF (Q174)                                                                                                                                                                                                           | MechDost `CN` series for orders with a MechDost tax invoice; no PDF                                       |
| 22  | Settling an unsure refund by hand: a second person above an amount threshold (Q175)                                                                                                                                                                                                                              | One finance user other than the requester, no threshold                                                   |
| 23  | A second capture for an already paid checkout: refund request or dashboard only (Q176)                                                                                                                                                                                                                           | Flag only; refund from the Razorpay dashboard                                                             |
| 24  | ~~Notification priority per kind editable by admin~~ **Closed 2026-11-25: user ruled no; the code constant stays**                                                                                                                                                                                               | Keep the constant until ops asks; then a per-kind override table read by `queueNotice`                    | After the first week of real use                                                          |
| 25  | Ustaad Network: udhaar / credit for mechanics (founder 2026-11-26: decide later; RBI digital lending rules apply)                                                                                                                                                                                                | Only through a licensed lending partner or MechDost trade credit on its own invoices; never tied to Coins | Later                                                                                     |
| 26  | Ustaad Network: job card and GST invoice for mechanics who are not workshop partners (founder 2026-11-26: decide later)                                                                                                                                                                                          | Reuse the workshop job card (spec 06)                                                                     | Later                                                                                     |
| 27  | ~~Trade prices for verified mechanics~~ **Closed 2026-12-08 (founder): built as the admin-configurable "mechanic price on parts" (spec 07), switched off per city until the discount is set (Q-LADDER-1)**                                                                                                       | MechDost sets a trade price per variant per city; shop payout unchanged                                   | Later                                                                                     |
| 28  | Ustaad Network: certificate upload as a verification proof (founder 2026-11-26: not decided)                                                                                                                                                                                                                     | Off; owner attestation + vouches + staff approval                                                         | Later                                                                                     |
| 29  | Device list housekeeping (2026-11-28): purge ended or long-idle `user_sessions` rows after N days; drop the old unused `sessions` table; monthly refresh of the DB-IP file by a timer instead of by hand                                                                                                         | Keep rows; leave the old table; refresh by hand (deploy runbook)                                          | Row growth is small; no data is lost by waiting                                           |
| 30  | Mechanic network member: a "travel radius" column on `ustaad_members` (2/5/10/20 km, a Me setting), filled from the application at join (2026-12-01; today the radius lives on the application and the invite prefill)                                                                                           | Keep it on the application only                                                                           | Needs a member migration, the Me settings screen and discovery use; not needed for launch |
| 31  | Mechanic Network transparency summary: a public monthly page of reports, removals and appeals (IT Rules monthly report is an SSMI duty at 5 million users; good practice earlier) — `docs/research/ustaad-trust-safety.md`                                                                                       | Not now; the analytics page has the numbers for staff                                                     | After launch, when the network has a month of data                                        |
| 32  | Mechanic Network member review queues by level (Stack Overflow-style privileges: Bada / Master members review first questions and answers)                                                                                                                                                                       | Not now; staff moderate                                                                                   | Needs trust data and a few months of members                                              |
| 33  | Mechanic Network: queue filters in the URL; per-sender notification caps; the `ustaad_grievance` ticket kind with its own 24 h / 15-day timers                                                                                                                                                                   | Staff intake for grievances; filters reset on reload                                                      | Comfort and edge cases; grievances already have a path                                    |
| 34  | ~~Product photos for phones above about 2.4 DPR~~ **Closed 2026-12-03: founder chose "Cap phones at 800 px" (Q-IMG-2; decision 2026-12-03)**                                                                                                                                                                     | Leave it; measure the product page LCP after the 800 backfill first                                       | When LCP on 3x phones still misses 2 s                                                    |

## 2026-10-31 — Tooling (see `research/tooling-audit.md`)

- **Plugins**: context7, supabase, vercel, github, code-review, security-guidance, frontend-design, typescript-lsp, modern-web-guidance, posthog, claude-security (`@claude-plugins-official`); `firebase@firebase`; `google-cloud-developer@google-plugins`.
- **MCP**: playwright, chrome-devtools, shadcn (after scaffold creates `components.json`), cloud-run. Razorpay MCP later.
- **Skills**: full verified set (shadcn/ui, honojs/skills, mattbx shadcn-component-discovery + review, vercel-labs react-best-practices + web-design-guidelines, turborepo, supabase-postgres-best-practices, antfu vitest, currents playwright-best-practices, grill-me, addyosmani web-quality plugin, accessibility-agents plugin, nextjs-seo, maplibre fonts-glyphs, cloud-run-basics, domain-modeling) + registries @magicui, @kibo-ui, @dashboardblocks, @reui.
- **Project-local skills (8)**: `mechdost-advisor` and `website-testing` must be excellent and **self-improving** (each keeps a `references/learnings.md` that is appended after every bug, review or decision; evals re-run); plus firebase-phone-auth-rbac, razorpay-payments, drizzle-postgis-supabase, msg91-messaging, serwist-pwa, next-intl-hindi.

## 2026-10-31 — Non-functional requirements added by user

- **Data integrity**: order/receipt/ID generation and assignment must be bulletproof (no duplicate IDs, no order offered to two shops, no double booking/refund); known marketplace bug classes researched and built in from day one (`research/data-integrity.md`).
- **Abuse protection**: per-user/IP/device rate limits, OTP throttling, Turnstile on forms, order/coupon/review velocity limits, fake-COD controls, WAF, CSP/HSTS, enumeration-safe errors (`specs/security-abuse.md`).
- **Recommendations and analytics**: see Catalogue section above.
- **Admin complete control**: see Admin control section above.
- **Smoothness**: transitions, scrolling and navigation must feel really smooth — View Transitions, prefetching, optimistic UI, skeletons, transform/opacity-only motion, reduced-motion support, INP and CLS budgets as CI gates (`specs/16-performance-scalability.md`).
- **Scalability by construction**: stateless API, pooled DB, tagged caches, cursor pagination, worker pool, city-scoped data; scaling path documented without rewrite (`specs/16-performance-scalability.md`).
- **Recent-vulnerability awareness**: `research/security-vulnerabilities.md` checklist executed in Phase 0 and re-checked quarterly.

## 2026-10-31 — Skills installed

- `ui-ux-pro-max` (nextlevelbuilder) and `obra/superpowers` (15 workflow skills) installed globally for Claude Code. See `research/skills.md` for the full evaluation and picks.

## 2026-11-15 — Refunds for prepaid orders (launch features round)

- **User rulings (fixed):** every refund is a request that waits for approval by finance or super admin; the approver is not the requester; system-created requests (order rejected or cancelled) need approval too; refunds go to the original payment method only; coins follow spec 20. Q104 (user): cash-on-delivery refunds go to a UPI id or bank account the customer gives on the support ticket, stored encrypted, same approval queue, finance pays by hand and records the UTR. This supersedes "unfulfilled orders are refunded automatically" in spec 05 (updated there).
- **My rulings (cost if wrong):**
  - Reserve the amount at request time (`payments.refund_reserved_paise`, CHECK ≤ captured), not at approval: a second request can never promise the same money. Cost low (a rejection frees it).
  - **An uncertain outcome never frees the money** (security review): after a failed Razorpay call the refund is looked up there first; only a confirmed absence fails it; otherwise `needs_reconciliation` keeps the amount reserved. A processed webhook can still settle a refund we had failed (matched by our refund id in notes), re-holding the amount. Cost: more states (medium); the alternative risked double refunds.
  - No public refund code (admin uses the uuid). Cost low.
  - `needs_refund` payments (captured after the order closed) still only audit; no request yet. Cost medium, follow-up.
  - A fully refunded order's pending coin rewards are cancelled; a part refund keeps them. Cost low.
  - The customer sees "processing" (never "refunded") until Razorpay confirms; a declined or failed refund shows a support link. Cost low.
  - Approval SLA is the admin setting `refunds.approval_sla_hours` (default 24, city override), rule 8.
  - The state audit lists the new screens (`ADM-REFUNDQ`, `ORD-REFUNDLINE`) (renamed `API-ADM-REFUNDQ`, `API-ORD-REFUNDLINE` on 2026-11-15) and they now run in the API-mode audit (runbook § 9.7). Cost low (they stay unticked in the checklist).
- **Not built** (spec 05): the ticket-side form for the payout destination, a finance action to settle an unsure refund by hand, requests for captured-after-close payments, the Overview tile and a staff alert channel, credit notes for refunds.

## 2026-11-15 — Customer account on the API: builder rulings

- **Gate:** the account sections switch on `AUTH_MODE === 'firebase'` (real sign-in), not `DATA_MODE`: they need a signed-in API user, not catalogue data. Demo unchanged. Cost if wrong: low (one condition).
- **Name rule:** 2 to 60 characters after NFKC cleaning (spec 01), stricter than the old 1 to 80; too long is refused, never cut. Existing longer names stay as stored until edited.
- **No migration:** `users.language` and both tables already had everything needed.
- **Defaults:** first address is the default shipping address; deleting the default leaves none until the customer picks one (checkout falls back to the first). Billing default exists in the API only (no UI yet).
- **Map pin:** the API accepts `lat`/`lng` (stored as `location`); the form has no pin picker yet. Queued as a later improvement (map adapter).

## 2026-11-15 — Transactional emails built (builder rulings under the approved design)

Design: `docs/superpowers/specs/2026-11-15-emails-design.md`. Spec 10 "Transactional emails" is the built description.

- **Quote offer email now follows the setting:** it used to require a verified address always; it now sends to the stored address unless `customers.require_verified_email` is on (design: "otherwise to the stored email"). Partners always need a verified address.
- **Order placed (online) is sent when the payment is captured,** with the receipt, not at checkout (an unpaid online order is not "being confirmed with a seller"). COD is sent at checkout.
- **Applicants (no account) get `application_received` / decision emails at the address on the form, in English.** The public form is behind Turnstile and the rate limits; the worst abuse is one calm acknowledgement to a third party per submission. Cost if wrong: a harassment vector (low); fix = send the first mail only after the applicant opens an emailed link, or only for invited applications.
- **The delivery code is in the "out for delivery" email** (design); WhatsApp still never carries it. It is sealed in the outbox and opened only at send. Cost if wrong: an email account takeover could read the code; mitigation is the "only at the door" text and the delivery-code attempt limit.
- **Button colour in emails is `#bf3c12`** (the design system's accent-soft text colour) so white label text passes AA; `#ea5728` stays the header stripe. No new token.
- **Grievance contact** is an env var (`EMAIL_GRIEVANCE_CONTACT`), hidden until set (Q15b), because settings has no text kind yet.
- **Not built, by the design's own rule:** `coins_expiring` (no reminder job), Resend bounce webhooks, workshop warning emails (no workshop login email), applicant language.

## 2026-11-15 — UI state audit covers navigation and real-sign-in screens

- **Navigation is audited** like any component: header nav, tab bar, account and admin section bars, shop chips and footer links, per role, route, width (320 to 1920), language and theme, with a click-through walk (runbook ui-test-catalogue § 9.6). The section lists per build mode are unit-tested against `src/lib/sections.ts` so a new section cannot ship without a row.
- **Real-sign-in screens are audited on a mocked API** (Q106 answered by implementation): a real-mode build in `.next-api`, a signed-in Firebase user seeded in the browser, and typed fixtures parsed with the shared Zod schemas; no emulator, no test switch in `src/`. Manual only, no CI job (the "Test runs and GitHub Actions minutes" ruling stands); whether to add API-mode rows to the per-push subset is Q108 (default: no).
- Only production-file edits: `distDir` follows `NEXT_DIST_DIR` in `next.config.ts` (default `.next`, unchanged for the deployed image) and a `data-track="shop_order_give_up_open"` attribute on the give-up button (hard rule 9; spec 12 lists the id).

## 2026-11-15 — Bell and web push built (builder rulings under the approved design)

Design `docs/superpowers/specs/2026-11-15-bell-push-design.md` (user choices: FCM, prompt card soon after sign-in, 14-day snooze, promotions only with marketing consent). Spec 10 "Bell and web push", runbook `docs/runbooks/push.md`. Rulings made while building, each with what it costs if wrong:

- **`@firebase/messaging` 0.13.3, not the `firebase` umbrella package** (the umbrella was tried and removed 2026-11-09: it pulls `@firebase/firestore` → `@grpc/grpc-js` with a high advisory). Published 2026-09-09 (67 days, past `minimumReleaseAge`), no advisory of its own; `pnpm audit --prod` unchanged (the same 5 older findings). Matches the `@firebase/app` 0.16.5 already used. Cost if wrong: swap the one file `lib/push/enable-push.ts`.
- **A plain service worker with no Firebase code** (`public/firebase-messaging-sw.js`, a `push` and a `notificationclick` handler); no `importScripts`, no keys, no PWA/serwist. The page registers it and passes it to `getToken`. Cost if wrong: FCM's own worker file would need the public config served; the card and API are unaffected.
- **Polling, not live pings, feeds the bell for now.** There is no browser Realtime Database client yet (spec 10 "Live updates": "the next step"), so the bell polls `GET /v1/me/notifications?limit=10` every 15 s (partners, staff) / 60 s (customers) while the tab is visible, plus a push wake-up message to open tabs. New arrivals fire a window event the shop offers list and the admin routing queue use to refetch (the vendor assessment's "offers must arrive live": within about 15 s, not 30 s, and at once with a push). Cost if wrong: swapping the poll for the ping is one hook (`use-notice-feed`).
- **One writer, hooked into `queueEmail`:** every email milestone already runs in the right transaction with the right entity and version, so its notice is written there (`NOTICE_FOR_EMAIL`), before any email check (a customer with no email still gets the bell). Cost if wrong: a notice and an email always move together; a future notice with no email needs its own call (`queueNotice`).
- **`notifications.dedupe_key` added** (the design listed category, kind, entity, link): without it a retried transaction would write twice (rule 3). Unique per person.
- **Staff alerts are part of the in-app and push fan-out**, not live pings: "needs routing" is written when a checkout is placed (`queueOrderPlacedEmail`), declined/timed-out/gave-up in the assignment code (the existing `notifyStaffShopGaveUp` hook now does its job), new application and new ticket where they are created, refund-overdue by a worker job.
- **Both small jobs were built** (one query each): offer-expiry reminder every 60 s and refund-SLA alert hourly; retention daily. New global settings `notifications.retention_days` (90), `push_prompt_snooze_days` (14), `promo_per_week` (2), `offer_expiry_reminder_min` (5), editable in Admin → Settings.
- **Public build variables:** `NEXT_PUBLIC_FIREBASE_VAPID_KEY` and `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` (the SDK refuses to register without the sender id; the design named only the VAPID key). Both repository variables, Docker build args, in `.env.example`. Q103 now asks for both.
- **The "Messages" admin editor is separate from the generic template endpoint** (which refuses `inapp`/`push`), so every text is checked against its closed placeholder list.
- **A browser that signs in as someone else takes over the token row** (token unique): a shared computer must not keep delivering the first person's messages. Someone who knew another browser's secret token could redirect their own notices to it (messages are title and short body only; tokens are never exposed by any API).
- **Not built (listed in spec 10):** live pings in the browser, foreground FCM messages, promotional senders, native app tokens.
- **`getToken`/`deleteToken` are marked deprecated in `@firebase/messaging` 0.13.x** (replaced by an FID-based `register` + `onRegistered`; `firebase-admin` 14.5.0 accepts `token` or `fid`). Kept the registration-token flow (two targeted `eslint-disable no-deprecated` lines in `lib/push/enable-push.ts`): it cannot be tried against real FCM from here and the FID path is new. Migration path when staging proves it: register with `register`/`onRegistered`, store the FID in the same `push_devices.fcm_token` column, send `{fid}` in `apps/api/src/notify/push.ts`. Cost if wrong: Google removes `getToken` in a future major (we pin 0.13.3, exact).

## 2026-11-15 — Trust wording, seller clause, labour promise, dark-pattern audit built (builder rulings)

Design: `docs/superpowers/specs/2026-11-15-trust-wording-design.md`; plan `docs/superpowers/plans/2026-11-15-trust-wording.md`; audit `docs/research/dark-patterns-audit-2026-11.md`. Specs 02, 06, 07, 08, 09, 10, 12 carry the built description.

- **Storage:** the existing content module (a key per language, draft and published) already had everything needed, so the eight trust lines are content keys `trust.*` (no new table, no settings keys). **Hide = publish the text `-`** (one dash) in that language: it needs no new column and works through the same API and demo editor; the editor says so. Cost if wrong: an admin who types a dash for another reason hides a line; the field then reads "Hidden" (low).
- **Storefront reads the published text on the server** (`GET /v1/content`, 60 s cache, tag `content`; empty on failure) and the demo keeps its browser-stored override in a tiny client island, so product pages gain no client JS beyond what the header already loads.
- **Truthful defaults (design check):** "Bill with every order" (not "GST bill on every order"); "GST bill" only beside a GST-registered seller, which the product page cannot know, so it is left out; no "sealed pack". Strong tone ("100% genuine parts", "Only original parts") kept on the home strip and at checkout as the user chose; every line is admin-editable or hideable. Cost if wrong: a consumer complaint over an over-strong claim; mitigated by the clause, `counterfeit_confirmed` and the hide switch (Q110 asks for legal review).
- **Order-email footer line** is added to `order_*` templates only, read by the worker at send time with a safe default; the default sits in `email-layout.ts` (like the other footer lines) and a test keeps it equal to the locale text.
- **Seller clause:** drafted in `packages/shared/src/seller-clause.ts` (en + hi, **draft, pending legal review**) and added to the agreement text by an admin button, so it is inside the version shops accept. It is not a second checkbox. `counterfeit_confirmed` joins `PARTNER_STANDING_REASONS` (migration 0057).
- **Labour promise:** settings are site-wide (`globalOnly`); the days are frozen on the bill (`service_bills.labour_promise_days`); a bill made while the promise was off never gets one. "Redo under the labour promise" is ticket kind `labour_redo`, raised only from the bill with the job code; the API checks ownership (404), a running window (422) and one open claim per job (409). Cost if wrong: a customer cannot claim on a pre-promise bill (intended). Workshop acceptance is a tick on the demo application form; the API workshop application and a workshop agreement do not exist yet (Q111).
- **Demo setting:** `labourPromiseDays` (0 = off, 1 to 6 raised to 7, max 90) because the demo settings are numbers only.
- **Dark-pattern audit fixes made here:** (F1) the checkout summary now lists the cash-on-delivery fee as its own line and the total follows the chosen payment method (it ignored the quote's fee); (F2) closing a bulk quote no longer requires choosing a reason. Listed, not fixed: preselected cash on delivery (Q109), demo-only scarcity labels (rule added to spec 02), the push prompt checklist for its builder, the home-service visit fee rule. Cost if wrong: low.
- **New questions:** Q109 (default payment), Q110 (legal review of clause and strong claims), Q111 (labour promise terms and a workshop agreement).

## 2026-11-15 — Home servicing built (builder rulings under the approved design)

Design: `docs/superpowers/specs/2026-11-15-home-service-design.md`; built description: spec 06 § "Built: home servicing". The user rulings ("Workshop opts in", "On the final bill", "Offer to move it") are unchanged; the builder's calls inside them:

- **Fee snapshot at booking, not at "confirmed".** The customer sees the fee on the card and the review; a workshop that changes it before the customer books gets `409 FEE_CHANGED`, so what was shown is what is charged. Cost if wrong: low (one column set earlier). A later admin reassign keeps the customer's snapshot (the workshop absorbs a higher fee). Cost if wrong: a workshop may dispute; revisit with ops.
- **Arrival code is encrypted, not hashed.** The customer must read it again on the request page, exactly like the delivery code (`delivery.ts` stores it as an AES-GCM envelope); the brief said "hashed like the delivery code". Stored in its own table so guesses never bump the request version. Cost if wrong: none (same protection class, same key ring).
- **GST on the visit fee goes on top, only when the workshop is registered** (18 %, like estimate labour lines); the card and the review show the GST next to the fee, so there is no surprise at the bill. Cost if wrong: a flat tax-inclusive fee would be simpler for customers; changing it is one function (`computeServiceBill`).
- **"Let MechDost choose" is not offered at home** (the fee depends on the workshop). Cost if wrong: customers without a nearby home workshop get an empty list and the workshop option.
- **A wrong or locked arrival code is a `200 { ok: false }`**, not an error, so the attempt counter commits (same as the delivery code).
- **Declined move reuses the existing `no_work_approved` → `billed` path** (one new edge `vehicle_received → no_work_approved` by the customer, one admin actor on the arrival edge); `billJob` bills the fee alone (`service_bills.estimate_id` nullable with a one-line CHECK). Cost if wrong: none; the edges are used only by the home paths.
- **Per-city cap in the settings registry** (`service.home_fee_max_paise`, default ₹500, DB hard cap ₹500); the admin settings label key lives in the `portal` namespace like the coin settings (the settings screen needs it there).
- **Not built:** editing the mechanic name after the proposal; email/push for the offer and arrival (bell/push build); live tracking.

## 2026-11-15 — Admin next tier part 1: staff and roles, customer search and view, audit log (builder rulings under the approved design)

Built on branch `worktree-agent-ac725264bf04a59b2` (not merged). Design `docs/superpowers/specs/2026-11-15-admin-next-tier-design.md` items 1 to 3; plan `docs/superpowers/plans/2026-11-15-admin-tier1.md`.

- **No new permission.** `customers:read_pii` already exists (the design said `customers:pii`), `audit:read` and `staff:manage` exist. The coordinator does not need `pnpm db:seed` for this change. Cost if wrong: none; adding a permission later is one catalogue line and a seed.
- **"Last sign-in" is recorded by us.** No sign-in time was stored anywhere, so a completed staff sign-in (password plus fresh phone code) writes one `auth.staff_signed_in` audit row; the screen reads the latest. Customers' sign-ins are not recorded. Cost if wrong: one small audit row per staff sign-in; a column on `users` would be cheaper to read but needs a write on a hot path.
- **"2FA state" = phone code readiness.** Second factor today is a fresh phone code, not TOTP, so the screen shows `ready` (verified phone) or `phone_missing` (that person cannot finish sign-in). It will show TOTP when TOTP exists.
- **Search lists are always masked; the profile unmasks (audited).** An unmasked list of 20 would need 20 audit rows per search. Cost if wrong: support/admin need one extra click for full contact details.
- **The audit viewer never unmasks**, even for a super admin: `before`/`after` JSON is redacted (phone/email masked, address and bank fields hidden). The customer view is the one audited unmasking path. Cost if wrong: an admin who needs a raw value reads it in the database.
- **One super admin always remains**: removing the last one is refused, serialised by an advisory lock so two admins removing each other cannot leave none. Cost if wrong: someone asks for a second super admin before offboarding the first.
- **Role removal ends the person's Firebase sessions** (best effort) besides dropping the session cache, so a removed staff member signs in again and loses staff access at once on that instance; other instances converge in 60 s.
- **City scope is set when the role is given**; to change it, remove and give again (no in-place edit). Customers and staff have no city, so these screens need an all-cities grant (`SCOPE_REQUIRED` for city managers).
- Customer search needs a full 10-digit number (a partial number is refused, 422 `SEARCH_QUERY`) and at least 2 letters for a name; name search is prefix only (`lower(name) like 'ab%'`), so mid-name search is not offered. Cost if wrong: trigram index and `ilike` later.
- Migration `0060_admin_people_indexes` (6 indexes, no table change) is not applied; the coordinator renumbers at merge.

## 2026-11-15 — Job photos built (builder rulings under the approved design)

Design: `docs/superpowers/specs/2026-11-15-service-photos-design.md`; built description: spec 06 § "Built: job photos"; security: spec 13 § "Uploads".

- **Images reach the browser through the API with short-lived signed URLs, not through bearer-authenticated fetches.** An `<img>` cannot send the token, and blob URLs break `next/image`. The listing (rights-checked) issues a 10-minute HMAC URL for one photo; the image route verifies it on each read. Cost if wrong: a URL copied within 10 minutes shows that one photo to whoever holds it; shorten the TTL or move to cookie auth.
- **HEIC is refused** (clear message, JPG/PNG), because the bundled libvips has no HEVC decoder. Cost if wrong: Android/iOS users who force HEIC uploads must switch format; adding a decoder later is a dependency decision.
- **The audited admin arrival override skips the photo gate** (staff cannot upload on the workshop's behalf). Cost if wrong: an override can start a job without a before photo; it is audited with its reason.
- **Photo settings are site-wide** (`globalOnly`), like the labour promise. Cost if wrong: no per-city difference.
- **Gallery URLs carry no token**; the image route re-checks setting + completed + published on every read, so turning public off hides pictures at once (cached copies live up to 5 minutes in browsers).
- **Soft delete keeps the objects** (audit and complaints) until a purge job exists; added to PENDING DECISIONS.
- **The bucket is created by the API on start** (idempotent; refuses a public bucket), with the dashboard route as the manual fallback (runbook photos.md).
- **State audit:** two API rows (`API-WS-PHOTOS`, `API-SVC-PHOTOS`); the public gallery is covered by API and repository tests because its page fetches the workshop on the server (the browser mock cannot feed it).

## 2026-11-15 — Admin next tier part 2: policy pages, home layout, city values, company details (builder rulings under the approved design)

- **Company details are one jsonb document** (`settings` key `company.details`, global) with its own API (`/admin/company`, `/company`), not new "text" kinds in the numeric settings registry. Reason: the registry (`settings.ts`) is typed int/boolean everywhere (labels, bounds, units); a text kind would touch every consumer for ten fields that always save together. Cost if wrong: moving to per-key text settings later is one data migration of one row.
- **Legal name, GSTIN and registered address keep the built-in user-confirmed values (Q15) until the admin fills them**; CIN and the grievance officer are hidden until filled (the design's rule). Hindi pages never fall back to the admin's English text: they use the Hindi field, else the built-in Hindi text. Cost if wrong: one line in `companyFor` (show nothing for an empty field instead).
- **Home layout: live on save, no draft**, permission `content:publish` (it changes the live home page), stored as a `settings` document per scope (`site.home_layout`; a city row beats the global one; no row = the default). Cost if wrong: add a draft status and a publish step (same shape as policies).
- **Policy history: a new append-only table `content_versions`** for every content key (only policies have the UI), not the audit log. Reason: history must be queryable and restorable without parsing audit JSON, and the audit log is redacted. **Restore publishes at once as a new version** (needs `content:publish`), instead of creating a draft. Existing published rows become version 1 in the migration.
- **Cache refresh by tag through `POST /api/revalidate`** (server to server, shared secret `REVALIDATE_SECRET`, tags `content`, `site-layout`, `company` only, constant-time compare, 404 when unset), with the 60 s revalidate window as the fallback. New env on API and web. Cost if wrong: remove the route; changes then show within 60 s.
- **The footer stays a synchronous server component**: only its legal block and copyright line are small async server children (`company-legal.tsx`), so nothing is added to any client bundle the header or layout loads (JS budget incident 2026-11-15). Locale passed as a prop, not read with `getLocale()`, so the page stays static.
- **City values screen shows the picker only to staff with `settings:write`** (super admin today, unchanged); city managers do not get write access to settings. The layout screen uses the same picker (marketing sees "All cities" only).
- **No new permission** (reused `content:write`, `content:publish`, `settings:read`, `settings:write`); so no `db:seed`. Migration `0063_admin_policy_history` is not applied; the coordinator renumbers at merge.
- **Not done:** the map default is stored and served but the workshop map still reads the browser store (the map is a client component under three pages; passing the value from the server is a follow-up); public policy pages read the launch city only until the city selector (spec 15).

## 2026-11-15 — Workshop analytics built (rulings)

- Portal Performance is for the `workshop_owner` grant only (staff would see money); no new permission. Admin needs `analytics:read`, one city at a time.
- City medians are medians of workshops' own figures and are shown only from three workshops with requests (anonymity). The portal never carries another workshop's name.
- Acceptance = proposed ÷ (proposed + declined): workshops have no response timer, so "timed out" does not exist. Services are paid at the workshop only, so "paid online vs at the workshop" is by method (cash / UPI / card).
- "Returned within 30 days": same customer, same vehicle (saved id, else vehicle key) and same workshop, a new request that is not cancelled or rejected within 30 days of completion. Label is neutral on purpose.
- Migration `0064_workshop_analytics` adds `service_requests (workshop_id, created_at)` only. Events use camelCase props (`rangeDays`), like the rest of the catalogue. Plan: `docs/superpowers/plans/2026-11-15-workshop-analytics.md`.

## 2026-11-15 — Support threads, photo attachments and the COD refund destination built (builder rulings under the approved design)

Design: `docs/superpowers/specs/2026-11-15-support-next-tier-design.md` items 1 to 3; built description: spec 09 § "Order and request threads, photos and the COD refund destination"; security: spec 13 § "Support attachments and payout details".

- **One open thread per customer and order or job, by database index; a closed thread frees the slot.** The design says "one open ticket", and `closed` is terminal in `ticketMachine`, so the partial unique indexes exclude closed. Cost if wrong: after a close the customer's next help gets a new `REQ-` code instead of reopening the old one.
- **The subject is the checkout group code; the ticket links its first sub-order.** A multi-shop order has one conversation (customers do not think in sub-orders). Cost if wrong: a refund made from the ticket targets that one sub-order; staff use the refunds screen for the others.
- **Attachments are `media_objects` rows with owner kind `ticket_message`**, not the unused jsonb `ticket_messages.attachments` column. Cost if wrong: a dead jsonb column stays (dropping it is a later migration).
- **Image URLs reuse the job-photo signing key and rule** (10 minutes, one photo; media ids are unique, so a signature for one photo opens no other). Cost if wrong: rotating the keyring invalidates both families at once, which is harmless (URLs are re-issued on every listing).
- **A message must have text; photos alone are not a message** (the body CHECK is 1 to 5000 characters and a photo-only row would need placeholder text in the database). Cost if wrong: customers type one line with their photos.
- **The payout destination lives on the ticket (encrypted + mask) and is copied into the refund; the ticket copy is locked once a manual refund exists.** Cost if wrong: two encrypted copies exist until a purge job runs; a purge after payout is queued (`docs/questions-for-user.md` Q115, default keep 30 days after the ticket closes, not built).
- **The refund from a ticket needs both `tickets:reply` and `refunds:initiate`** (support agents and ops have both). Cost if wrong: a role with only one cannot use the button; they use the refunds screen.
- **Staff cannot attach photos** (items 1 to 3 are customer evidence). Cost if wrong: staff describe in words.
- **No new notification template**: `ticket_received` and the `staff.new_ticket` bell fire on a new thread, `ticket_reply` and `ticket_resolved` as before. A customer message on an existing thread does not bell staff yet (pre-existing gap for every ticket). Cost if wrong: a reply waits in the inbox until someone looks; follow-up with inbox tools (item 4).
- **Rate limits:** threads 20 an hour, photo uploads 20 per 10 minutes, payout destination 30 an hour, per customer.

## 2026-11-15 — Repository public for now (Q113)

- **User (2026-11-15):** "ive made the repo public just for now" — GitHub Actions minutes ran out; a public repository makes
  standard runners free, so CI and deploy run again.
- **Checked first:** full-history secret scan (counts and masked values only): no `.env` file ever committed; Razorpay,
  `sk_live`, PostHog and Postgres-URL matches are all test fakes or `.env.example` placeholders. Deploy runs only on a push
  to `main` of this repository (`workflow_run` guard); fork pull requests get no secrets (GitHub default).
- **Rules while public:** never commit real keys (already a hard rule); keep fork-PR workflows on "require approval";
  security findings are fixed before they are described in commit messages in detail.
- **Later:** before going private again, set an Actions spending limit or move CI to a self-hosted runner that is not
  the production server (Docker builds would starve the live site of memory).

## 2026-11-15 — Coupons built (builder rulings under the user's "Next tier answers")

- **Who funds what is money in the payout ledger.** MechDost-funded: the delivering shop is paid in full, so a `coupon_discount` payout entry (positive, like `coin_discount`) makes it whole for the discount it did not collect. Shop-funded: no entry, the shop's payout is simply the lower amount, and the shop must have accepted the terms first. A shop-funded discount on an order routed to a different shop is made good by MechDost (the funder never pays for another shop's goods). Cost if wrong: finance changes one function (`recordShopCouponDiscount`); the order keeps its snapshot, so no history is lost.
- **Free delivery is always MechDost-funded** (CHECK). A shop does not control the delivery charge. Cost if wrong: one CHECK and the admin form.
- **Minimum order is measured on the products the coupon applies to** (a shop's offer cannot be unlocked by another shop's goods). Cost if wrong: one line in `applyCoupon`.
- **Coins after the coupon, on the net products; COD cap after both; GST stays on the gross line** (the same as coins today). Under CGST s.15(3)(a) a discount shown on the invoice reduces the taxable value, which matters for shop-funded coupons: queued as Q114 with the current behaviour as the default. Cost if wrong: invoice tax lines change (needs a design for tax on the net line).
- **Release on cancel or reject only when every part of the order is dead; partial refunds, partial cancels and delivered orders keep the use.** Cost if wrong: customers on a multi-shop order cannot reuse a limit-1 coupon after one part is cancelled (they can still get the money back).
- **No coupons on bulk quote orders** (spec 19), same as coins.
- **Codes are never listed publicly.** The customer types a code and sees its conditions and saving before applying; checks are rate limited (30 per hour per user, 60 per IP). Cost if wrong: a public "offers for you" list needs a new endpoint and a visibility flag per coupon.
- **Admin edits compare-and-set on `config_version`**, not `version` (the usage counter bumps `version` with every order). Funder, kind and shop lock after the first use; money changes on a shop-funded coupon re-ask the shop.
- **Largest-remainder allocation across lines** (ties to the earlier line); recorded in spec 03.
- Not built (queued in the ledger): public offers list, coupon reports (usage per coupon in analytics), campaigns/automatic offers, whole-order refund after delivery releasing the use.

## Workshops tier 1 rulings (2026-11-15)

- **Slots are a table with a unique hour row and a CHECK, not an exclusion constraint.** Spec 06 mentioned an exclusion constraint for capacity 1; the unique row plus `booked <= capacity` covers every capacity with one mechanism. Cost if wrong: none visible; a per-bay model would need a different table.
- **Slots are made on demand**, not by a nightly job: no job to fail, no rows for closed or far-future days. Changing the default capacity affects hours not yet touched; existing rows keep their own number.
- **`hour` is optional in the propose API for now** (the older hourless form still works, takes no capacity) so existing clients and tests keep working; the web portal always sends an hour. Cost if wrong: a client that skips `hour` bypasses capacity. Queued as Q116 to make it mandatory.
- **A reschedule that the workshop does not answer goes back to routing** (the old booking was released at once). Cost if wrong: the customer loses their confirmed slot on a timeout; the alternative (keeping the old slot until the new one is accepted) needs a second live proposal per request.
- **Pin and GSTIN changes are requests; the old values stay live meanwhile** (instead of setting `location_verified` false, which would unlist the workshop). Cost if wrong: a moved workshop keeps its old pin on the map until staff act.
- **A self-service pin change stays inside the workshop's city** (security review): approving a PIN of another city would move the workshop out of the approver's scope without its `city_id`. City moves remain an admin edit.
- **Busy mode and menu ranges reuse `service_menu:write`**; no new permission, so no `db:seed`.
- **No new email or bell templates** for the timeout and the reschedule: the timeout is internal (like a decline) and the customer started the reschedule. Queued as Q117.

## 2026-11-15 — Shop portal tier 2 (stock CSV, packing slip, performance, status lookup)

- **CSV is all-or-nothing and re-checked on apply.** The preview is advice; apply parses and checks the file again inside one transaction and refuses the whole file on any line error. A price in the file is only a price request (decision 2026-11-13 "shop prices need approval" stands). A price for a SKU not yet sold is a request to start selling (needs stock). Cost if wrong: a shop that wants direct price edits still uses the price-request screen; nothing is bypassed.
- **No new CSV dependency; own QR encoder.** The existing RFC 4180 parser is reused; the packing-slip QR is a small encoder in `packages/shared/src/qr.ts` (byte mode, level L, versions 1 to 4) instead of a package (`docs/research/security-vulnerabilities.md`: smaller supply chain, no install scripts). It is verified by reading the symbol back (format bits, Reed-Solomon syndromes, text); a real scan is Q119, and the order code is printed beside it. Cost if wrong: re-draw with a package, the slip layout stays.
- **Packing slip shows first name and masked phone** (Q99 pending; masked by default), no prices, no street address, no delivery code; only while the shop is fulfilling the order.
- **Performance: owner only; anonymity as the workshop benchmark.** Median of other shops in the city, all of the owner's shops left out, at least 5 others per metric, none shown for an owner spanning cities. "On time" = shipped within 24 h of accepting, a constant for now (Q118).
- **Status lookup proves the phone with a Firebase one-time code, not an account.** The API verifies the ID token directly and creates no user; the answer is the stage only and identical for a wrong reference or phone; no Turnstile on top of Firebase's reCAPTCHA plus limits (Q120).
- **Fix:** the shop portal page now loads the `shopTier1` namespace too (it was missing from its `ClientMessages` list).

## 2026-11-15 — CSV exports built (builder rulings under the approved design, admin next tier item 4)

- **Advisor brief (key lines):** "Areas: UI · API · DB (indexes) · RBAC · security · analytics · i18n · docs." "Hard rules at risk: 3 (bounded reads, audit), 4 (permission in the API, city scope, rate limit), 9 (events), 10 (en + hi)." "Conflicts: design says pg-boss job + bucket; the brief allows synchronous streaming for small ranges." Applicable learnings L170 (reuse `customers:read_pii`), L194 (tooling).
- **New permission `exports:run`** (the design allowed it "if missing"; `orders:export` exists but covers orders only and nobody holds it for refunds or partners). Held by super admin (all), ops manager, city manager, finance. **`pnpm db:seed` needed on the live database.** Each dataset also requires its own read permission, so finance exports orders, sub-orders, refunds and partners but not customers or service requests. Cost if wrong: a role exports less or more than wanted; a grant list edit in `rbac.ts` plus a seed fixes it.
- **Streamed download, not a stored file (Q121).** The brief offered either; the design's job and bucket add retention and purge work for exported personal data, and the bounds (180 days, 50,000 rows) fit one request. `POST /admin/exports` audits and returns a signed 10-minute path bound to the staff member; `GET /admin/exports/download` re-authenticates and re-checks. Cost if wrong: a range that needs more than 50,000 rows is refused (narrow it) and files cannot be shared by link; the stored-file route can be added behind the same request endpoint.
- **Replayable inside 10 minutes** by the same signed-in person (each download audited); one-time use would need Redis state. Cost if wrong: a leaked link is useless to anyone else anyway (actor-bound).
- **Datasets:** the design's "events (pseudonymous)" export is left out (no owner for the event store dump yet); "orders" means checkouts (`order_groups`), "sub-orders" the per-shop orders; "partners" is shops plus workshops by creation date; "customers" is every non-deleted account created in the range (staff and partner owners included; Q121). Cost if wrong: a filter or a dataset is added later.
- **Money and time in the file:** `<x>_rupees` (two decimals, string maths from integer paise) next to `<x>_paise`; times formatted to IST in SQL; CSV header names are English snake_case codes in both locales (machine-readable file, not UI text).
- **Migration 0066_export_indexes** (orders by city + placed time, refunds by time, users by time) so every export read is an index range scan; not applied.
- **Link signing** uses the keyring index key (like photo URLs); without a keyring the routes answer 503 `EXPORTS_UNAVAILABLE`. 40 calls an hour per staff member.

## 2026-11-15 — Support next tier items 4 to 7: builder rulings

- **First-reply SLA replaces the 48-hour acknowledgement** (`sla_ack_due` is the first-reply deadline: 120 working minutes inside support hours 9:00 to 21:00 IST, every day; admin settings `support.hours_start_minute`, `support.hours_end_minute`, `support.first_reply_working_minutes`). Support hours are minutes after IST midnight (the settings registry holds integers and booleans only), and an inverted window falls back to the defaults. The WhatsApp bridge and thread routes use the same helper.
- **Auto-close:** setting `support.auto_close_days` (default 7); only `resolved` closes by itself (waiting-on-customer requests stay open). Worker sweep every 10 minutes, one conditional UPDATE per request on `version`.
- **Assignment permissions:** `tickets:assign` managers assign anyone in their city scope; agents with only `tickets:reply` may take a free request or release their own (security review). Canned reply editing needs an all-cities `content:write` (global list); reading needs `tickets:reply`.
- **Guest ticket key:** 16 base-32 characters (80 bits), shown once, SHA-256 stored (high entropy, no salt needed), constant-time compare; per-reference limit of 10 attempts an hour deliberately also blocks the right key once spent. Guests can ask about order, fitment, account or other (no refund or redo: they have no account). **No email, WhatsApp or SMS to anything a guest typed**, so the key is the only way back (it cannot be recovered; the guest opens a new request if lost). Public routes live under `/support-guest` because `/support/*` is the signed-in stack.
- **Deletion request route:** `POST /v1/support/deletion-request` instead of `/me/deletion-request` (spec 01) so it uses the support guards and limits; confirming needs `customers:block` (super admin today). Confirming records the step only; the erase job is Q122.
- **No new ticket events table:** `audit_log` rows (`ticket.assigned`, `ticket.auto_closed`, `ticket.guest_created`, `user.deletion_requested`, `user.deletion_confirmed`, `canned_reply.created|updated`) plus server events cover it, as the existing ticket actions do.

## 2026-11-15 — Catalogue tier 2 built: recommendations, privacy, notify me (builder rulings)

- **Co-purchase at product level, by order group, delivered only, min 3 checkouts, top 20 per product, nightly** (03:00 IST) plus once a minute after the worker starts. Cost if wrong: counts for pack sizes merge (a variant table is a migration); three checkouts is a low bar on a tiny catalogue (one setting).
- **Rules first, then co-purchase; rules fill the cap if they have enough products.** Spec 11 order kept. Cost if wrong: a busy rule hides co-purchase results (a per-rule limit or an interleave is a small change in `recommendFor`).
- **Cart suggestions use a cookie of product slugs** because the cart page is a Server Component and the cart is in localStorage until the server cart lands. Slugs only, no person, no consent needed (functional). Cost if wrong: a few bytes in the cart bundle and a per-request cart page (Q141); the server cart removes it.
- **Cart uses a client-free card, the product page the full card** (JS budget). Cost if wrong: a customer opens the product to add; one more tap.
- **Rules reuse `categories:write`; waitlist demand reuses `cities:manage`.** No new permission or `db:seed`. Cost if wrong: finance or marketing cannot manage rules without the catalogue role.
- **Privacy lists only purposes that have an effect today (`marketing`, `analytics`).** Showing `whatsapp`, `location` or `share_with_partner` toggles that do nothing would be a dark pattern. Cost if wrong: add rows to one constant when a feature uses them.
- **Analytics consent is both the server row and this browser's choice.** The server row is the record; the browser choice is what stops events. Cost if wrong: another browser of the same person keeps its own choice until they open Privacy there.
- **The data download is the authenticated API route, not a signed public URL**, with the JSON kept in the export row for 24 h and cleared by the worker; no Storage bucket, no new secret. Cost if wrong: a larger export (over 2 MB) is refused (`too_large`) until a Storage-backed export is built.
- **One export per person at a time and one a day; a failed one does not count.** Cost if wrong: support gets "I need it again today" requests.
- **Account deletion is a hook, not a system.** The Privacy page links to Account -> Support with `topic=account_deletion` (`ACCOUNT_DELETION_HOOK`) until the support ticket kind from "Support next tier" is merged; then swap the constant (Q140). Cost if wrong: the support screen ignores the topic and the customer types the request.
- **Notify me needs a verified phone or email on the account, joins are idempotent, five per person, the PIN need not be listed, "now served" is a bell notice (push per choices).** Email/WhatsApp for it needs a template and consent (Q142). Cost if wrong: customers who never open the app miss the message.
- **Migration `0068_catalogue_tier2`** (four tables, RLS, triggers); not applied; the coordinator renumbers at merge.

## 2026-11-15 — Product photos, server cart and wishlist built (builder rulings under the user's "Next tier answers")

- **Public photo serving goes through the API by id with a one-year immutable cache, not through a public bucket.** Reason: the bucket stays private (a refused or removed photo stops at once; no Storage URL or key ever leaves the server; Storage keys are still unverified, Q112); the id is never reused, so a long cache is safe. Cost if wrong: images read Storage once per cache miss; put Caddy or a CDN in front of the path (Q131) or switch to a public bucket for approved photos only (one repository function and the web loader change).
- **No Next image optimizer for product photos.** The API already stores 320/640/1600 WebP; the web loader maps widths onto them, so no remote pattern and no resize work on the web server. Cost if wrong: add the Storage/API host to `images.remotePatterns` and drop the loader.
- **`product_photos` reshaped in place and emptied by the migration** (it was never written). Cost if wrong: none (no data existed).
- **Photos limit counts pending and approved together** (8 live rows), so shops cannot crowd out the cover; refused photos free their slot.
- **Cart merge takes the larger quantity (idempotent), the server cart wins on the first visit of a page load, later edits are last-writer-wins.** Cost if wrong: two devices editing in the same second can overwrite each other; a per-line version would fix it.
- **Only merge is audited in `audit_log`; cart replaces and wishlist changes write events only** (high-volume, customer-owned data; the event store is append-only). Cost if wrong: add one insert per write.
- **The wishlist and the server cart exist in real sign-in builds only**; the demo build keeps its browser cart and has no wishlist.
- **The cart holds SKU + quantity only; prices are never stored or accepted.** The "re-validate prices" requirement is met by pricing every cart through the checkout quote.
- Questions queued: Q130 (shop photo uploads on/off at launch), Q131 (cache in front of the photo route; Hindi word for wishlist).

- **Shared-device rule for storefront client state (security review follow-up, 2026-11-15):** the browser cart carries an owner uid and is cleared on sign-out; the wishlist cache is keyed by uid and reset on sign-out and uid change; both ignore late answers (generation counter). Cost if wrong: a stray cart line is lost when a customer signs out and back in on a device without the server having it yet (the server copy returns it at sign-in).

## 2026-11-15 — Several devices at once: per-line cart operations, polling now, pings ready (builder rulings, user request)

- **Per-line server operations instead of a versioned whole-cart PUT.** Add (increment), set (that line), remove, each a single conditional statement under the user-row lock; the browser sends only the difference between its cart and the last server snapshot it saw. Why: edits on two devices compose without a retry loop, a stale copy can never wipe another device's line, and the limits hold under parallel requests. Cost if wrong: the same line set on two devices in the same second keeps the later value; a per-line version would add 409 handling.
- **The server cart wins on page load; the browser never pushes a whole stale copy.** The snapshot (account, version, lines) is kept in the browser; a copy equal to it has no pending edits.
- **Freshness by a 60 s visible-tab poll with `?since=<version>`**, plus an immediate check on visible/focus, on opening the cart or checkout and after sign-in; back-off to 5 min on errors; none for signed-out shoppers. Cost if wrong: a change shows up to a minute late until the live listener exists.
- **Live pings are written now (triggers → `live_outbox`, kinds `cart`/`wishlist`, topic `user:<id>`), the browser listener is the next step** (one lazy shared RTDB listener for bell + shop offers + cart + wishlist; `refreshStorefront` is its entry point). No Firebase database SDK in the web bundle in this task (JS budget). Cost if wrong: none; pings are hints.
- **An order removes the ordered packs from the saved cart in the same transaction** (COD at placement, online at payment). Cost if wrong: an abandoned online payment keeps its lines in the cart (they are removed only once paid, on purpose).
- **Wishlist ping versions are commit-time seconds** (pings are hints; the refresh uses a content fingerprint). Cost if wrong: two changes in the same second may share a ping version; the poll covers it.

## 2026-11-15 — Workshops next tier, items 5 to 7 (builder rulings)

- **Bill payments reuse the order payment tables, widened, not a parallel set.** `payments` gets `purpose` and `bill_id` (group nullable, CHECK exactly one), `refunds` gets `bill_id`. One webhook, one verify route, one refund queue and finance approval (decision 2026-11-15 "all refunds need approval" stands). Cost if wrong: a later split into separate tables means a data move; the CHECKs make the two kinds distinguishable.
- **The workshop's "paid at the workshop" stays; no customer confirm step was added.** Both settle paths take the request row first and only one can leave `billed`. A capture that arrives late is recorded and refunded by request, never a second settlement. Cost if wrong: a customer who paid cash and online gets the online money back after finance approval (days), which is the safe side.
- **No coins or coupons on service bills** (Q150). Cost if wrong: a later discount path through the bill snapshot, whose total is a CHECKed sum.
- **Staff cancel works from every live state, so the machine gained admin-only cancel edges from the job states.** Completed stays final. Permission `service:cancel` is new (ops_manager, city_manager, super_admin): run `pnpm db:seed` after merge. Cost if wrong: remove the edges and the permission; no data depends on them yet.
- **Ranking constants are builder choices** (Q152): equal weights, 25 km, load = open jobs / (capacity x 4), 90-day window, neutral score for a missing value (a new workshop is neither punished nor favoured), timeouts count against acceptance (design 2026-11-15). Cost if wrong: change constants in one file; no stored data.
- **Bill orders never expire** (Q153): the amount of a bill cannot change, so an old open order stays valid and a late capture is refunded. Cost if wrong: a sweep job later.
- **Idempotency of "pay online" is structural:** the unique open-order index returns the same Razorpay order to a double click, so no `Idempotency-Key` header was added to the new route.

### 2026-11-15 - Browser live listener (builder rulings)

- **Single read path:** the browser reads only `inbox/<uid>`; shop, workshop and city staff topics are resolved to user ids by the relay (permission-based, Postgres), so no topic rules exist in RTDB. Cost if wrong: a new rule per topic family and a second listener; the relay would not change.
- **Rules harden anonymous:** the read rule also requires `sign_in_provider != 'anonymous'` (anonymous Firebase users have `auth != null`). No code uses anonymous auth, so nothing breaks.
- **Hub plus listener split:** a light hub (no Firebase) is imported by consumers; the heavy listener only by dynamic import from the hub. Connection closed while the tab is hidden, one catch-up refresh on return. Polling is never switched off (a ping is an accelerator). Cost if wrong: a few more conditional reads per minute; no data risk.
- **New public config `NEXT_PUBLIC_FIREBASE_DATABASE_URL`:** unset means the browser never connects (Q160). New web dependency `@firebase/database` pinned to 1.1.5 (already in the lockfile through firebase-admin, so no new release to vet; it is lazily loaded).
- **No analytics event for the connection** (no catalogue place; spec 12 untouched). Rule emulator tests queued (Q160) because the repo's emulator setup has Auth only.
- Supersedes the "no browser listener yet" note of 2026-11-15 "Polling, not live pings, feeds the bell for now": the bell and shop offers now also refresh on a ping; polling stays as the fallback.
- **Audit round (same day):** hub fetches the listener only when idle and visible and closes 2 s after the last release (no churn on effect re-runs); listener callbacks are uid-bound; rules gained a `$node` guard (`.write` and `.validate` false). Cost if wrong: a one-second later first connection; nothing stored.

## 2026-11-15 — UI audit decisions (Q170, user)

- **Compare with one product (user: "the compare tray shouldnt show with only one product selected but it also
  shouldnt give the impression that the button did nothing").** The tray appears from 2 products. Ticking the first
  product gives immediate, visible feedback next to the control: the box stays ticked and a short line says it was
  added and to pick one more (en + hi), also announced through the existing live region. The UI state audit rule
  changes from "list holds 1 → tray shown" to "list holds 1 → no tray, a visible confirmation; 2+ → tray".
- **Privacy banner on phones (user: "the cookie banner shouldnt cover the checkout button or other buttons on
  phone").** While the banner is open it must not cover any control: the page reserves bottom space equal to the
  banner (and the tab bar / compare tray when present) so the last controls scroll clear, and fixed launchers (Ask
  MechDost) sit above it. The audit keeps "covered by the banner" as a real finding.
- **Footer "Privacy choices" link covered by the open banner:** still open (Q170 part 3); default: acceptable, since the
  link reopens the same banner.

## 2026-11-16 — Testing against the real API and live database (user)

- **User: "idm u using real api and real deployed website for testing either bc like we are going to reset the
  database before launch anyway".** Tests may use the real API (`api.mechdost.com`) and the live database; the database
  is reset before launch, which removes test data.
- **Ruling (coordinator):** the live website runs in demo mode (`NEXT_PUBLIC_AUTH_MODE` / `NEXT_PUBLIC_DATA_MODE` =
  `demo`), so real-sign-in screens are tested with a local real-sign-in build pointed at the real API, using only the
  seeded demo accounts (`docs/runbooks/demo.md`). Before such a run: the demo accounts' email addresses point at inboxes
  the user controls (no mail to strangers), Razorpay stays on test keys, WhatsApp/SMS stay off. Plan: the mocked UI state
  audit (chunk G) keeps covering states real data cannot produce; a real-API pass covers the main flows end to end
  (order → shop accept → delivery code; service request → estimate → bill → pay; support ticket → reply; refund →
  finance approval; coupons; wishlist and cart across two sessions).

## 2026-11-16 - Client message bundles must cover every client namespace (builder ruling)

- Real-sign-in screens showed raw keys / `MISSING_MESSAGE` (workshopTier1, supportThread, workshopAnalytics, portal, refunds, plus accountApi, storefront, coupons, shopGiveUp, adminEmails, adminTier2, adminExports, trust, workshop, checkout). Fix: namespaces added to each page/shell `ClientMessages` list (api branch only where the page is conditional); `apps/web/test/client-messages-coverage.test.ts` is a standing guard with no allowlist (hard rule 10, spec 16 unaffected).
- Style constants moved from `portal-guard.tsx` to `portal-styles.ts` and `useNow` to `use-now.ts` so a page importing only styles no longer drags the guard namespaces. No behaviour or bundle change.

## 2026-11-16 — Audit harness, tooling and CI (batch 0b, builder rulings)

- **Baseline mocks for every API-mode row.** The calls signed-in pages make by themselves (bell, cart and wishlist refresh, lists after sign-in, a workshop page, home-visit settings, photo-queue card) are answered by `api-mode/baseline-fixtures.ts` with quiet typed fixtures; a row's own mock listed first wins. Reason: they produced about 1,300 false P0 "unmocked API call" lines in chunk G.
- **Checker corrections (the site was right):** wrapped inline links measured per line box; controls under an open modal (aria-modal, `dialog[open]`, open popover sheet) skipped; the Hindi gate ignores the visitor's echoed query values; `covered` judges positioned `pointer-events: none` overlays that paint (opaque background, image, svg, own text) by box overlap, so real overlaps are still reported; the compare rule follows "UI audit decisions": 1 gives no tray and a visible `[data-compare-hint]`, 2+ gives the tray.
- **The privacy banner opened on every audit row** because the seeded consent used notice version `2026-11` instead of `CONSENT_NOTICE_VERSION`. The harness now imports the constant; only rows with `consent=open` show the banner. Part of the 2026-11-15 banner-over-buttons findings may be explained by this; re-run before counting them.
- **`[data-compare-hint]` is the contract** for the one-product confirmation of batch 1a (rendered only while the list holds exactly 1 product, visible, next to the control).
- **CI builds the launch configuration (Q171, default yes):** job `web-real-mode`, `NEXT_PUBLIC_AUTH_MODE=firebase` + `NEXT_PUBLIC_DATA_MODE=api`, fake public Firebase values, build only. Costs about 3 more build minutes per push.
- **Tooling:** `state-audit-run.mjs G` builds `.next-api` when missing; `state-audit-api-build.mjs` resolves its paths from its own file.
- **2026-11-16 (builder ruling, batch 1c):** portal/forms audit fixes. Job-photo remove button sits beside its thumbnail (44 px, no overlay); portalField/portalPrimary/portalQuiet draw their own 3 px focus-visible outline in the focus token (both themes); a static test forbids outline-none without a focus-visible replacement (allowed: the main landmark and consent banner, programmatic focus only); demo login picker is one column under 640 px and wraps names; the workshop menu low/high price fields stack under 640 px. No new colours or radii.

## 2026-11-16 — Audit batch 1a, builder rulings

- **Product card badges (audit item 1).** "Bestseller", the vehicle type and "Fitment not listed" sit in normal flow in a
  wrapping row directly under the picture (`data-slot="card-badges"`), not absolutely over it. The SKU stays printed at
  the picture's foot, so nothing can cover it at any width or language. Same colours and shapes; the badge row belongs
  to the card's first grid row, so the card still has eight rows. Spec 02 and 21 updated.
- **Names are never cut (items 2, 3).** The compare column header and the workshop finder's service list wrap (no
  `line-clamp`); the service list keeps its first four services joined with " · " (no "+N more" needed).
- **Compare with one product (item 4, Q170).** The box shows `data-compare-hint` ("Added to compare — pick one more" /
  "तुलना में जुड़ा — एक और चुनें") only while its product is the single one in the list; the live region reads the
  same text instead of "(1 of 4)". A few lines inside the existing toggle (no new chunk, no new import).

## 2026-11-16 — Site chrome fixes, batch 1b (builder rulings)

- **Header at 1024-1279 px is icon-only for cart and account.** The cart label, the "Sign in" / first-name text and
  the brand tagline show from `xl` (1280 px); between 1024 and 1279 px the cart pill is emoji + count, the account
  entry is its icon or initial (the screen-reader name stays), nav links use `px-2.5`. A two-digit cart count and the
  signed-in header now fit at 1024 px in English and Hindi (audit item 2). CSS only, no new client code.
- **Open privacy banner reserves its height.** While `html[data-consent-open]`, `body` gets bottom padding of the
  banner height (`--consent-h`) plus the tab bar (phones) plus the compare tray when it asks; the assistant button
  rides just above the banner on every width instead of hiding (user, 2026-11-15, Q170: the banner never covers a
  button). Supersedes "the assistant button is hidden while the banner is open" (design-system, 2026-11-03).
- **Sticky header height is fixed, so `scroll-padding-top: 96px` stays.** Header = 72 px (84 px from 1024) + 1 px
  border, never taller (nothing in it wraps: labels are nowrap or icon-only); the account side menu is itself
  sticky at `top-28` (112 px) and the admin menu does not stick. The audit's "covered by the header" findings on
  side-menu links come from the checker scrolling with Playwright's own method (ignores scroll padding).

- **Icon-only header entries keep a hover title (2026-11-16 review).** The cart pill and the signed-out sign-in link carry itle={label} / itle={signIn} (same locale strings, so Hindi too) so sighted users still get the word at 1024-1279 px.

## 2026-11-16 — Audit batch 2B builder rulings (admin audit log, coupons, refunds, shop CSV, compare)

- **The compare bar appears from two products** (UI audit decisions, 2026-11-15, now built): `trayVisible()` in `lib/compare/tray-visible.ts`; with one product the card shows the `[data-compare-hint]` line and the bar stays away (a question or notice still opens it). The tray loader no longer loads the tray for a list of one.
- **Compare page scroll padding includes the sticky product strip:** `[data-compare-head]` is measured (ResizeObserver, `--compare-head-h`) and `html:has([data-compare-head])` adds it to `scroll-padding-top` (71 px / 83 px from 1024 px + height + 12 px), so focused names and remove buttons are never left under the strip. The strip stays as is.
- **Audit log shows codes as words:** entity and action filters are selects of the known codes; rows show `auditLabel()` wording from `adminPeople.auditWord` (per token) and `auditAction` (whole code); an unworded code is shown in `<code lang="en">`. Diff paths are shown as code.
- **Refund failure codes are worded:** `refunds.failure_*` through `refundFailureKey()`; the raw provider code is never shown. Staff notes and finance references carry `data-user-content`.
- **Stock file column names and yes/no values are shown as `<code lang="en">`** (the file's literal text; the API also accepts 1/0, which the Hindi problem line names). A coupon's pause reason and the shop's give-up note are staff or shop typed text: `data-user-content`.
- **Shop active-order cards:** actions sit at the foot of the card (`mt-auto`) so side-by-side cards line their buttons up.
- **Audit batch 2a rulings (2026-11-16, builder).** (1) Sideways-scrolling tables use `components/ui/scroll-region.tsx` (`role="region"`, `tabIndex=0`, accessible name, shared focus ring) so a keyboard can reach them (axe `scrollable-region-focusable`); never a bare `overflow-x-auto` div around a table. (2) `role` goes on an inner span, never on an `<li>` (it replaces `listitem`; axe `list`): refund lines use `<li><span role="status">`. (3) The signed-in header carries a bell, so the cart label waits for 560 px (was 480). (4) The UPI example is `9876543210@upi` in both languages (no English words on /hi). (5) Date/time inputs: Chrome's native picker button is its own tab stop that draws its own ring, but the host input is not `:focus-visible` then; the audit's "no visible focus ring" on `input""` (HOMEJOB, RESCHEDULE) is the checker, verified in Chrome 2026-11-16.

- **Signed-in header fits by construction (2026-11-16, builder; replaces ruling 3 of batch 2a).** The bell makes the signed-in row wider, so: the account name is text only from `xl` (an avatar with the name as `title` and screen-reader text before that; was from 640 px); the cart label from 560 px; the tagline from 760 px; brand 30/19 px until 460 px; bell, account, cart and language targets 40 px under 440 px (24 px AA minimum kept, 44 px from 440 px); primary-nav links `px-2` and the row gutter `px-6` between 1024 and 1279 px. Guards: `test/signed-in-header-fit.test.ts`, `test/site-chrome-fit.test.ts`, and signed-in cases (customer, shop, workshop; en + hi; 320-1280 px) in `e2e/chrome-fit.spec.ts`.
- **2026-11-16 (builder ruling, audit batch 2c): the audit harness answers server-side fetches and classifies its own noise.** A local server on `127.0.0.1:4100` (Playwright `globalSetup`, `e2e/state-audit/api-mode/server-mock*.ts`) answers the Next server's catalogue, product and workshop reads from the same typed fixtures as the browser mock; sticky or fixed items "covered by the header" are re-measured after `scrollIntoView({ block: 'center' })`; the Hindi gate accepts codes by shape (city codes, file formats, CIN/UTR, UPI ids, snake_case and dotted identifiers) but never generic words; fixtures carry Hindi like real content data; console errors caused by the audit's own blocking of third-party origins are not findings; the focus check accepts the native picker stop of date and time inputs. Details and manual checks: `docs/runbooks/ui-test-catalogue.md` § 9.10. No change to the shipped site.

## 2026-11-16 — Next builds, WhatsApp ready, Product Lens dropped (user)

- **Build next** (user: "we can work on building the refunds, bulk qoutes, and the smaller items too"): the refund
  follow-ups (spec 05 "Not built"), bulk quote follow-ups (spec 19 "Not built yet") and the smaller items (coupons
  public list / usage reports / automatic offers, shop staff performance and earnings, live service-request pings,
  RLS policies, review follow-ups). Order: after the audit fixes are deployed, alongside the visual review and the
  real-API pass.
- **WhatsApp is ready** (user: "the meta account is ready and the templates u gave me earlier have been approved"):
  Meta Cloud API direct (decision 2026-11-02). The approved templates are switched on per template once their names
  and languages are confirmed against the catalogue; sending stays off until the real-API pass proves it with the
  user's own number.
- **Templates created from the repo** (user: "can u like create the templates urself too like from here?"): yes, by a
  CLI that submits the repo's template catalogue to the WhatsApp Business Management API (create if missing, report
  status; token and WABA id from env, never printed). Submitting templates is outward-facing: the list is shown to
  the user and submitted only on their go-ahead (Q173).
- **Product Lens dropped** from the later phases (user: "for the later phases we will drop the product lens").
  Spec and plan updated to say so; nothing built for it.
- **Every opened form or panel can be closed** (user: "if we click write a review we cant really close the form …
  check those type of stuff too"): bug class. Every in-page form, panel, sheet or menu opened by a button has a
  visible Cancel/close, closes on Escape, and returns focus to the button that opened it. Guarded by a UI state audit
  rule and unit tests.

## 2026-11-16 — No page may feel like a reload (user rule)

User: "none of the pages should function like that" (admin side-bar click "feels like the page got refreshed and
takes me to the top"). Rule for every page, now and for new work:

- Moving inside the site never reloads the document (in-app links only; no plain `<a>` to internal pages, no
  `window.location` for internal moves).
- A frame shared by several pages (portal side bars, account menu, tabs, filters) lives in a layout and stays mounted;
  only the changing part swaps. No guard, header or menu flashes or redraws on a section change.
- No jump to the top when the user switches sections or tabs inside a page they are already reading; a new page
  starts at its top, a switched section scrolls only as far as needed to show its heading.
- A click shows feedback at once (pending state on the link or a skeleton in the changing part only); no blank frame,
  no layout shift (CLS < 0.05).
- Screen readers hear the change (focus or announcement on the new heading).
- Guarded by a source test (portals have layouts; no internal plain anchors) and an e2e test (frame node survives,
  no reload, no scroll jump). Checked in every UI review (`docs/design-system.md` § Calm UI).

## 2026-11-16 — Builder ruling: portal frames live in layouts (section switch no longer remounts)

Cause of the user's "page got refreshed" report: `admin/page.tsx` and `admin/[section]/page.tsx` (and the account pair) each rendered the whole frame (container, heading, message provider, role guard, side bar) from the page, and there was no `layout.tsx`. On every side-bar click the dynamic segment changed, so React unmounted and rebuilt the entire frame, and Next scrolled to the changed segment's top, which was the page top. Ruling (implements "No page may feel like a reload"):

- `admin/layout.tsx` and `account/layout.tsx` hold Container, PageIntro, `ClientMessages` (the union of namespaces) and the client frame (`AdminFrame` / `AccountFrame`: guard or session branches + side bar). Pages render only the section (`AdminSectionContent`, `AccountSectionBody`). The current section comes from `useSelectedLayoutSegment()`, not a prop. `PortalGuard` publishes the account through `usePortalAccount()` so the section reads it without the render function.
- The clicked side-bar link shows a pending dot (`PortalNavLink`, `useLinkStatus`), absolutely positioned, so no layout shift. Section roots carry `scroll-mt-28`: Next brings the new section into view only when its top is above the viewport, clear of the sticky header.
- Screen readers: Next's route announcer reads the new page title (each section page has its own `generateMetadata` title); focus stays on the clicked link so keyboard users keep their place in the bar. No extra focus move.
- Internal plain `<a>` fixed: the consent banner privacy link and the admin invite "Open" now use `Link`. Deliberate exception kept: the language switcher does a full document load (bugs 2026-11-13: cookie and theme).
- Guards: `test/no-reload-navigation.test.ts` (layouts hold frames, pages do not, no internal plain anchors, `window.location` only in the switcher) and `e2e/no-reload-navigation.spec.ts` (frame node survives, no reload, no scroll jump).

## 2026-11-16 — Builder: every opened panel can be closed (built)

- **Built (2026-11-16, builder):** the rule above is now mechanical. `PanelDismiss` (mounted once in the layout) maps Escape to the Cancel button of the panel that holds focus and returns focus to the opener; markup contract in `apps/web/src/lib/panel-dismiss.ts` (`data-disclosure-trigger` on the opener, `data-panel-cancel` on a visible 44 px Cancel, `data-panel-for` for toggles). Review forms (product page and order/service) got Cancel (`reviews.cancel`, event `review_cancel_<target>`); about 45 other panels were fixed in the same sweep (account, checkout coupon, portals, admin). Rulings: Escape discards unsent text (no confirm modal); the product editor in admin (`ProductEditor`) keeps its Back button only and is not wired to Escape because it has many unsaved fields; master-detail selection lists (refunds, quotes), tab panels and native `<details>`/`<dialog>`/popover are not button-opened forms. Guards: `test/panel-dismiss.test.ts`, audit check `dismiss` (`e2e/state-audit/dismiss.ts`), `e2e/panel-dismiss.spec.ts`.

## 2026-11-16 — Full UI audits run on GitHub while the repo is public

User: "u can only rerun the failed and changed checks and maybe even offload some to github actions to speed things
up … since the minutes are free atleast for the time i keep the repo public". The manual workflow
`ui-state-audit.yml` now runs 10 parallel shards and has `mode: demo` (A–F) and `mode: api` (G, real-sign-in build
with the mocked API); reports and screenshots come back as artifacts, ticked locally. With the minutes free, full runs
replace the "failed and changed only" re-run. If the repo goes private again, return to manual targeted runs (decision
2026-11-15). Guard: `packages/shared/test/audit-workflow.test.ts`.

## 2026-11-16 — WhatsApp template CLI built (builder rulings; Q173 stays open for the go-ahead)

`pnpm wa:templates` exists (`apps/api/src/notify/wa-templates-cli.ts`, runbook `docs/runbooks/whatsapp-templates.md`).
Rulings made while building it:

- **Modes:** `--dry-run` (default, no network, no credentials), `--status [--save]` (read-only GET), `--submit --yes`
  (creates only the missing name/language pairs; never edits or deletes). Submitting stays the user's call (Q173).
- **Text source:** template bodies are the existing `notifyTemplates` locale text (the same defaults the admin edits);
  button labels (en + hi) and sample values live in `packages/shared/src/whatsapp-meta.ts`. `META_TEMPLATE_COPY` is
  typed over the catalogue keys, so a new catalogue entry (quote events) cannot be added without its Meta copy.
- **Token:** reuses `WHATSAPP_ACCESS_TOKEN`; `WHATSAPP_MANAGEMENT_TOKEN` overrides it when set (different permission).
  New names in `.env.example`: `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_MANAGEMENT_TOKEN`. Meta's `paging.next` URL embeds
  the access token, so paging uses the cursor only; every output line is scrubbed of the token.
- **Per-template switch-on:** the admin's per-event switch (enabled template row) already existed. New: Meta approval
  status stored in the `notifications.whatsapp_template_status` setting by `--status --save`. **Once that setting
  exists**, `notificationChannelEnabled` for WhatsApp also requires `approved` for the language of the enabled row, so a
  template Meta has not approved (or rejected, paused) is never queued. Before the first sync nothing changes (admin
  switch only), so existing behaviour and tests are untouched. Global `WHATSAPP_ENABLED` stays `off` by default.
- **Admin view:** Admin → Notifications shows "WhatsApp approval: English …, Hindi …" on each event card (en + hi labels);
  API `GET /v1/admin/notifications/templates` adds `status` per catalogue entry and `whatsappStatusSyncedAt`.
- **Hindi button labels and the `https://mechdost.com` button origin are builder choices** (labels at most 25 characters);
  the English templates the user already registered by hand are not touched by `--submit` (it only creates missing ones),
  so their text may differ slightly from the catalogue; compare with the runbook table.

## 2026-11-16 — Refund follow-ups built (builder rulings under the user's "we can work on building the refunds")

Spec: `docs/specs/05-cancellations-returns-refunds.md` § "Built: refund follow-ups". Migration `0073_refund_followups` (not applied).

- **Settling by hand needs another person, a reason code and a note, with no amount threshold.** Whoever asked for the refund cannot settle it (code `FOUR_EYES` and CHECK `refunds_settle_four_eyes`); every refund already waits for a finance approval (decision 2026-11-15), so a money threshold would add a rule the user never asked for. Cost if wrong: a large unsure refund can be settled by one finance user (Q175 asks).
- **Three honest outcomes, never a guess.** `refunded_full` (Razorpay refund id required), `refunded_other_amount` (the refund takes Razorpay's real amount, the ledger moves to match, never above the capture) and `not_refunded` (refused when Razorpay already reported a refund id). The reservation is only freed on `not_refunded`. Cost if wrong: finance has one more field to type.
- **A late capture becomes a paid payment row with a refund request, never a completed order.** The payment machine gained `expired → paid` (system only) so the refund ledger and Razorpay's refund call have a captured payment to hang on; the group status is left as it was. One request per closed sub-order, source and reason `payment_after_close`, idempotency key `sys_late_<order id>`. A second capture on an already paid group stays flag-only (Q176). Cost if wrong: an `expired` group has a `paid` payment until the refund is processed.
- **Refund alerts ring the bell by the audit action, not by hand at each call site.** `auditMismatch` queues `staff.refund_alert` for the finance staff of the refund's city, once per refund and alert. Cost if wrong: a new alert name needs no code to ring, which is the point, but also rings for every `refund.alert.*` ever added.
- **Credit notes are issued when a refund is processed, only if the order has an issued tax invoice, in a savepoint.** Own series `CN`, one per refund (unique index), the invoice row locked so they never exceed it; a failure to write the note raises `credit_note.alert.not_issued` and never undoes the settled money. No PDF (invoices have no renderer yet). Cost if wrong: Q97 (invoice issuer) may move credit notes to the shop (Q174).
- **Item 1 (ticket-side payout form) was already built on 2026-11-15** (spec 09, spec 05 "COD refund from the support ticket"); verified, not rebuilt. Staff views show only the mask; the approver sees the full destination after approval (audited).

## 2026-11-16 — Builder ruling: the RLS mirror (migration 0073)

Built the Supabase RLS mirror (spec 13, `docs/research/rls-matrix.md`). Rulings: (1) **Identity from the JWT `sub` only**, mapped to `users.firebase_uid` inside the database; no policy trusts a role claim, because Supabase needs the token claim `role = authenticated` for the database role while spec 01 uses `role` for the app role. Memberships come from `shop_users` / `user_roles`. (2) **`private.jwt_sub()` reads `request.jwt.claims`** (what `auth.jwt()` does) so the same SQL runs in PGlite tests and on Supabase. (3) **SELECT only, no client writes**; column-level grants with a deny list (PAN, margins, staff notes, idempotency keys); new columns are unreadable until granted on purpose. (4) **Partners never read customer orders directly** (only their assignments), staff have no direct path. (5) **PGlite harness, not pgTAP** (no real Postgres in dev; `set role` works). (6) Helpers live in `private` (not exposed by the Data API), `SECURITY DEFINER`, `search_path = ''`; the advisor WARN about executable definer functions is accepted and documented. (7) New tables must be classified in `packages/db/test/rls-inventory.ts` (test-enforced). Not applied to the live database; the Firebase third-party-auth console step is Q177.

## 2026-11-16 - Builder ruling: RLS identity is pinned to the Firebase issuer and audience (security review, HIGH)

`private.jwt_sub()` returns the token's `sub` only when `iss = 'https://securetoken.google.com/<project>'` and `aud = <project>`, where the project id comes from the one-row table `private.auth_config` (RLS on, no client grants, unique single row, definer functions read it). Empty table = every policy sees nothing (dormant by construction). Reason: Supabase accepts tokens from its own Auth and any added third-party issuer; without the check one could carry a Firebase uid in `sub` and impersonate that user. The `role = authenticated` claim is **not** required by the policies: Supabase already maps it to the database role and every policy is `to authenticated`/`anon`, so a second check adds nothing and could break Supabase's own role mapping.

## 2026-11-16 — Quote follow-ups: online payment, photos, read receipts, WhatsApp, PIN-aware minimum (builder; user: "we can work on building … bulk quotes")

- **Online payment of a quote order reuses the order payment path whole.** Accept takes `paymentMethod`; online places the normal unpaid online order and the API returns the handle of the group's one open Razorpay order. No new payment table, route or state: verify, webhook, amount assert and expiry are the existing ones. The COD ceiling for quotes limits **cash** only. A gateway that is off is refused before anything is placed. Cost if wrong: none for cash customers; an unpaid online quote order is released by the worker and the quote stays `accepted` (queued Q191).
- **Photos: images only; PDF stays refused** (spec 13 "Uploads": a PDF can carry active content). Queued Q190 with the options. Photo messages need text (Q192).
- **Read receipts are per side, not per person**: the customer is one side, the MechDost staff team the other; the marker is the time of the newest message seen and only moves forward. The other side only ever sees "Seen" on its own messages (no ids, no names). Staff mark read only with `quotes:negotiate` (the people in the thread).
- **WhatsApp quote templates are catalogue entries with their default bodies in the locale files** (`notifyTemplates.quote.*`, like the other default bodies); sending stays off until staff switch the events on and Meta approves the templates (Q193, Q173).
- **Migration 0073** (`quote_attachments_reads`): `media_objects.owner_kind` += `quote_message`; table `quote_reads`. Generated by drizzle-kit, not applied to any live database; the coordinator renumbers.
- **Panels:** the decline panel now closes with Escape and returns focus; photo thumbnails open in a new tab instead of an overlay (nothing to close).

## 2026-11-16 — Shop staff performance and earnings; live pings for service requests (built)

- **Staff see their own numbers.** User, 2026-11-16: "owner sees all staff, staff sees own". This refines the shop tier 1 design anti-goal ("staff do not see payouts/performance money"): the owner sees every member, the whole shop and the payout ledger; a staff member sees only their own row, including the ledger value of the orders they delivered, never the shop total or another person. Decided in the repository from the caller's grants; the API only passes them in.
- **Attribution is the actor on the order timeline** (`order_events.actor_id`, `actor_type = 'shop'`), read through the shop's own assignments; no new column. An admin override, or a person who has since left, counts in the shop total only. Cost if wrong: small (history is append-only; the attribution rule can change without a migration).
- **"Earnings" = the shop's payout ledger** (`shop_payout_entries`: MechDost Coins and coupon discounts owed on delivered orders), integer paise, **IST days** (window from midnight IST of its first day). Shop sales are not in the ledger until weekly payouts exist (Q11); the screen's lead text says so. Queued as Q178.
- **Live pings for service requests use one `request` topic** (customer, users of the workshop holding it, city staff with `service:read`) and one trigger on `service_requests` (migration `0073`); the pings stay hints and **polling is never removed** (no `LIVE_TRANSPORT=rtdb` or no database URL: exactly the old behaviour). The RTDB rules need no new path (the inbox is generic and read-only for its owner; rule-text test added). Rules are not deployed by the builder (Q160).
- Tests and docs: plan `docs/superpowers/plans/2026-11-16-shop-staff-live-pings.md`; specs 06, 07, 10, 12, 14.

## 2026-11-16 — WhatsApp go-ahead and real-API test sends (user)

- WhatsApp Business Account: **Shourya Integrated** (user confirmed). Token (system user, never expires, has
  `whatsapp_business_management` + `whatsapp_business_messaging`) and account id set in the local `.env` and the
  server `.env` by the coordinator at the user's request ("u do it"), without printing either file. The user should
  rotate the token later (it was pasted in chat).
- User: "yes u can submit the 14 missing whatsapp templates to meta" — the Hindi versions of the six approved English
  templates and the four quote templates (en + hi), via `pnpm wa:templates --submit --yes` after a read-only
  `--status`; never edits or deletes existing templates.
- User: "yes u can send whatsapp messages to [the user's number] and emails to [the user's inbox]" — real-API pass
  test sends go only to the user's own number and inbox (kept out of the public repo; Razorpay stays on test keys).

## 2026-11-16 - Builder ruling: the MechDost logo is in the product (Q172, user: "put the logo file yourself ... convert it to svg")

The user's logo image (`apps/web/public/brand/source/logo-source.jpeg`, 1280x426) was traced into SVG and replaces the old text mark ("m" + arrow + wordmark) in the header, footer and email header. Rulings:

1. **The logo keeps its own colours exactly; the site accent stays `#ea5728`** (buttons, links, focus; no token change, so no new UI colour). Brand-asset colours sampled from the image (median of solid interior pixels): navy `#092349`, orange `#f67411`. They are brand artwork only, never UI tokens (`docs/design-system.md` "Logo").
2. **Dark theme artwork** swaps the navy parts to `#f4f7fb` and keeps the orange; the swap is CSS only (`.brand-logo-light`/`.brand-logo-dark`, same trigger as the theme icon, no JS, the hidden image is never fetched).
3. **Traced, not typeset.** The wordmark is custom heavy rounded lettering (not Manrope), so the whole logo is traced from the image (sub-pixel marching squares, light smoothing, polygon simplification at 0.25 px); the traced edges inherit the source image's slight softness. If the user supplies a vector master, replace the four files and rerun `node apps/web/scripts/make-brand-icons.mjs` (the PNG icons are built from the SVGs).
4. **Contrast (WCAG 2.2):** navy `#092349` on white 15.6:1, white `#f4f7fb` on dark surface `#101d31` 15.7:1, orange on dark surface 6.0:1 (pass); orange `#f67411` on white is **2.83:1**, under 3:1. Logotypes are exempt from 1.4.3 and the brand name is always available as the image's alt text and in the page title, so the logo stays as supplied; no UI text uses this orange (button text keeps `#d2461a`, link text `#bf3c12`).
5. **Brand alt text is "MechDost" in both languages** (Latin, hard rule 10). Tagline under the logo unchanged (en "Your automotive connection", hi locale string), shown from the tablet width as before.
6. Icons: SVG favicon with a dark-scheme rule, `favicon.ico` (32 px), apple-touch 180, PWA 192/512 plus maskable 192/512 on navy (mark inside the 80 % safe zone), 1200x630 share image, email header PNG (`/brand/icons/email-logo.png`, absolute URL from the site origin; plain wordmark if no origin). `src/app/manifest.ts` serves the manifest (the service worker still comes with Serwist).

## 2026-11-16 - Coupon follow-ups: public list, usage reports, refund release, automatic offers (builder rulings)

User: "we can work on building ... the smaller items too". Rulings (plan `docs/superpowers/plans/2026-11-16-coupon-followups.md`, spec 03 § "coupon follow-ups"):

- **An automatic offer is a coupon row** (`auto_apply`), not a new table, so counters, snapshot, allocation, release, payouts and reports are the existing tested pipeline. MechDost-funded only (a shop cannot be asked to accept terms nobody shows it). Its code is internal; typing it is "not valid".
- **Stacking: never.** One discount per order. A typed code and the best automatic offer compete; the larger discount wins, a tie goes to the typed code; the customer is shown what the other would have given. Replaces the open "default no stacking" question.
- **Public offers are an admin choice** (`is_public`, off by default), city-scoped, live only, no usage numbers, an automatic offer never prints its code. No home or shop teaser (JS budget gates stay untouched; revisit with a measured server-rendered strip).
- **Release after refund:** a delivered order's use goes back when every live sub-order is refunded in full; a partial refund keeps it (spec 03 earlier said "a delivered order keeps the use": amended). Not reversing the shop payout entry is a known gap.
- **Reports** count orders, released, uses kept (= `used_count`), discount given on kept uses, unique customers, IST days; the CSV dataset `coupon_usage` needs `exports:run` + `coupons:write` and carries a hashed customer reference only.

## 2026-11-16 - Full re-run triage 3c-2 (builder): Escape, availability fit, tray under the banner, QT timeout

- **Escape closes the panel opened last, even when focus is on the page.** Many openers unmount when their panel opens (the focused button disappears, focus drops to `<body>`), and with another Cancel already on the page the old "only if exactly one" rule did nothing (120 audit findings). `PanelDismiss` now remembers the last clicked `data-disclosure-trigger` key; `findPanelCancel(active, doc, lastKey)` prefers that panel's Cancel, else the last Cancel in page order. Supersedes "never guesses between several" in the 2026-11-16 Built entry. Site fix.
- **Shop Availability card** (320 px): the hours select shrinks (`grid-cols-[minmax(0,1fr)_auto]`, `min-w-0`) and the group wraps under "Closed today". Site fix.
- **Order cards "action rows aligned"**: the checker compared the TOP of each card's last control; a button that wraps to two lines is taller but sits on the same foot. It now compares the bottom. Checker fix.
- **Compare tray under the privacy banner is by design hidden below 1024 px until answered** (decision 2026-11-14, `globals.css`). The audit demanded the tray at 2+ products with the banner open (7 rows, all `consent=open`, width under 1024). `compareFacts.bannerHidesTray` and `trayHiddenByBanner` now exempt exactly that state; with the banner answered the tray is still required. Checker fix.
- **QT-PAGES timeouts (all `form=errors` on the thread)**: the "errors" step clicked the first visible submit, the quote chat's Send, which is disabled while empty; Playwright waited for it to enable and used up the 90 s budget. The step now presses an enabled submit only, 3 s timeout. Checker fix. The same step serves API-ADM-POLICIES/SHOPS/STAFF (6 OTHER timeouts), expected to clear; not confirmed (no browser run).

- **2026-11-16 (builder 3c-1, audit fixes):** (1) Section bars re-centre the current item on load, section change, font arrival and when focus leaves the bar (`useCenterCurrent`); the audit blurs focus before the nav check. (2) The assistant button is `visibility:hidden` while its panel is open (an invisible button must not sit over content); `aria-controls` only once the panel exists; focus returns after it is visible. Sticky side cards (workshop booking form, cart summary) use `.sticky-aside`: capped above the button, scroll inside. (3) Compare head strip gets `scroll-padding-inline-start: 11rem` (sticky "Detail" column). (4) Text links use `accent-soft-text`, never brand `accent` (AA). (5) The header logo link may shrink (`min-w-0 shrink`, `max-w-full`) so the signed-in row cannot widen the page. (6) Hindi: header account link, admin person names are user content; admin coupon `shop` DTO carries `nameHi`; admin catalogue editor shows `nameHi`; company legal name/address inputs are `lang="en"` (statutory, English on purpose); stock-file header message renders column names as `<code lang="en">`. Audit harness: axe runs from scrollY 0. No new colours.

## 2026-11-16 — Brand SVG logo uses a plain `<img>` (budget incident; coordinator ruling)

The traced logo (Q172) was rendered with `next/image` (`unoptimized`) in the header. That pulled the `next/image` client
code into the first load of every page that has no other image: `/shop` 185.7, product 183.9, `/workshops` 184.6,
`/cart` 185.6 KB gz (budget 180, spec 16; home unchanged because its hero already loads it). Hard rule 6 says
"`next/image` always" for its raster benefits (AVIF/WebP, sizes, LQIP), none of which apply to an unoptimized SVG, and
the budget is also a hard gate. Ruling: brand vector assets (logo light/dark) use a plain `<img>` with `width`/`height`
(no CLS) and `decoding="async"`; every raster image still uses `next/image`. Guard:
`apps/web/test/brand-assets.test.ts`. User may revisit (it narrows rule 6 for vector brand files only).

## 2026-11-16 — WhatsApp token kept (user)

User: "we wont rotate the whatsapp token thats okay just keep the same one in both the .envs". The system-user token
set on 2026-11-16 stays in the local `.env` and the server `.env` (already set in both); no rotation. Supersedes the
"rotate later" note in the WhatsApp go-ahead entry.

## 2026-11-16 — Firebase Auth email domain is the user's (user)

User: "in the existing ones i have set the customized domain for review so make sure u dont disrupt that". The Firebase
Auth email templates and their custom sender domain (and its DNS) are managed by the user in the Firebase console;
the repo and the session never change them. Launch checklist entry in `docs/runbooks/deploy.md`.

## 2026-11-16 — Hand-made WhatsApp templates had a broken button URL (fixed, user)

The four English templates created by hand in Meta before the CLI (`order_confirmed`, `order_out_for_delivery`,
`order_rejected_refund`, `service_estimate_ready`) stored their button URL as `…/orders/%7B%7B1%7D%7D{{1}}` (a literal,
URL-encoded `{{1}}` in front of the variable), so the real-API WhatsApp test linked to
`/orders/%7B%7B1%7D%7DMD-…`. Our sender was correct (it passes only the code). User: "yeah edit the 4 whatsapp
templates" — edited through the Graph API (button URL only: `https://mechdost.com/orders/{{1}}`,
`/service/{{1}}`); all four back in review. The CLI-submitted templates were already correct. Follow-up: the CLI's
`--status` flags button URLs containing `{{`/`%7B` outside the variable.

## 2026-11-16 - Builder ruling: bill and receipt PDFs on the bill emails (Q194; user: "for the bills emails cant we just attach the bill pdfs right there?")

**What:** the emails `service_bill_ready`, `service_completed`, `order_delivered` and `payment_received` carry a PDF of the
bill or receipt, in the recipient's language (en or hi). Built at send time in the worker (`apps/api/src/notify/pdf/`) from
the stored bill or order snapshot (`packages/db/src/repo/bill-documents.ts`), never recomputed
(`packages/shared/src/bill-document.ts` is a pass-through model with a property test: document totals equal stored totals).
Titled **Bill** (service) or **Receipt** (orders); never "Tax invoice" (Q97 is open; gapless invoice numbers belong to
finalised invoices). The company block (name, address, GSTIN, CIN) comes from the admin's Company details, with the built-in
facts as fallback. The order receipt does not name the shop (like the order emails: area only); the service bill names the
workshop. Outbox rows hold only an id (`billRef` in the payload: request id, sub-order id or payment id); the worker loads the
document only when it belongs to the row's recipient (a forged or foreign id finds nothing). Size cap 1.5 MB; a bigger or
failed PDF is dropped and the mail still goes (the log holds the outbox id and error class only). Resend takes base64
`attachments: [{ filename, content }]`; file names `MechDost-bill-SR-...pdf` and `MechDost-receipt-MD-...pdf`.

**Library choice (dependency policy checked against `docs/research/security-vulnerabilities.md`):** `pdfkit@0.20.2` (MIT,
published 2026-08-30, older than `minimumReleaseAge`; dependencies fontkit 2, linebreak, png-js, fflate, @noble/hashes and
ciphers; no install scripts) plus `@fontsource/{dm-sans,manrope,noto-sans-devanagari}@5.3.0` (OFL fonts as data files, no
dependencies, no scripts) and `@types/pdfkit@0.17.7` (dev). Exact versions, frozen lockfile, no `allowBuilds` entry needed.

| Option                               | Devanagari shaping                                                                                                    | Cost / fit                                                                                                                                  | Verdict                                   |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **pdfkit + fontkit 2**               | **Correct**, tested: "सर्विस बिल", "ब्रेक पैड (आगे)", reph, conjuncts क्ष त्र श्री द्वा, matras (`docs/screenshots/bill-pdf/`) | pure JS, ~11 MB unpacked (mostly its own builds), maintained (0.20.2, Aug 2026), runs on Node 24                                            | **chosen**                                |
| pdf-lib + @pdf-lib/fontkit 1.1.1     | **Crashes** on Devanagari (`regeneratorRuntime is not defined` in the Indic shaper of the 2021 fork), tested          | pdf-lib's last release is 2022, unmaintained                                                                                                | rejected (tested)                         |
| @react-pdf/renderer 4.9              | Same engine underneath (depends on pdfkit 0.20.1 and fontkit), so shaping would match                                 | 12 direct dependencies (reconciler, layout, render, font...), a React tree in a worker for no gain                                          | rejected (by inspection, not benchmarked) |
| headless Chromium rendering the HTML | Correct (browser text engine)                                                                                         | not in the API image (Playwright is a test tool); +300 MB, a browser process per mail, binary downloads that run scripts against the policy | rejected (policy and size)                |

**Fonts:** DM Sans (body) and Manrope (headings), the site's pairing; Noto Sans Devanagari for Hindi. The Devanagari subset
file has no ASCII and the Latin files have no Devanagari or rupee sign, so the renderer splits each string into runs by
character class and draws each run in the right font (this is also how Hindi mixed with codes, numbers and English workshop
text works). No new colours: navy `#101f34` band and text, accent `#ea5728` total rule, the existing button red `#bf3c12`
for "payment pending", muted grey for labels.

**Known limit:** the PDF draws correctly, but copying Hindi text out of it (or extracting it with a tool) gives the font's
glyph order, not logical order (matra before consonant: `िबल` for `बिल`). Display and printing are correct. A tagged PDF with
logical-order text (ActualText) is a later step if anyone needs to search or screen-read the PDF; the email body carries the
same numbers.

**Not changed:** nothing stored, no migration, no new env variable. Docker: the API image grows by about 20 MB (pdfkit,
fontkit, three font packages); `pnpm deploy --prod` installs them because they are declared in `apps/api/package.json`
(`scripts/build.mjs` keeps declared dependencies external; the fonts are read from `node_modules` at run time).

## 2026-11-16 — API rate limits per account for signed-in visitors, per IP for guests (user, Q195)

User: "yeah go with option C and keep it admin configurable too and the guests limit would be per ip". The global API
limit counted every request per IP (600/min); Indian mobile carriers put many customers behind one shared IP (CGNAT),
so a busy evening could block real customers (real-API pass 3 hit 429s with five sessions on one PC). Now:
signed-in requests count per **account** (only after the token is verified), guests per **IP**, and a higher per-IP
flood guard stays for everyone. Sign-in, OTP, password reset and payment limits keep their own strict rules. All three
numbers are editable in Admin → Settings (bounded, audited), cached, with code defaults if the setting is missing.
Rejected: keep as is (blocks shared IPs), only raise the IP limit (still blocks, more room for abuse). Cloudflare
in front (option D) can be added later on top.

Built 2026-11-16: `api_user:<firebase uid>` (300/min), `api_guest:<ip>` (600/min), `api_ip_flood:<ip>` (3000/min); keys
`api.signed_in_per_minute`, `api.guest_per_ip_per_minute`, `api.ip_flood_per_minute` in the settings registry (global
only, no migration: the `settings` table already holds them); flood is never below guest (validated on save and
enforced when read); 45 s cache. The per-route `apiPerUser` rule was renamed `api_route_user` so it no longer shares a
counter with the global `api_user` rule. Spec 13 "Global API limits".

## 2026-11-16 — Real-API pass 3 fixes: delivery hint, routing reasons, cancel help (bugs 7 to 15)

- **Free delivery (bug 7): the rule is unchanged, the text was wrong.** The charge follows spec 03 "Delivery charges":
  per shop group, threshold = PIN value, else shop value, else city setting. The checkout summary showed the city
  setting only, so a PIN or shop override made "Free delivery from ₹999" disagree with a ₹40 charge. The quote now
  returns `groups[].freeDeliveryMinPaise` (the threshold that applied, null = never free) and the summary says, per
  charged group, "Free delivery on orders from {shop} of {amount} or more." Money rules not touched. The cart page
  (no PIN yet) keeps the city text: Q196.
- **Routing reasons (bug 8):** the empty-suggestions message is chosen from the ranked list: nobody covers the PIN
  (paused, suspended, busy or not delivering), every covering shop already declined or timed out, or the others do not
  stock every item. No API change (`routeEmptyReason`).
- **Cancel help (bug 9):** no setting changed. Spec 05 / Q25 keep customer self-cancel off; an open part with no cancel
  button now says so and links to support. Whether COD should be self-cancellable by default is Q197.
- **Order totals (bug 14):** the order page shows "Order total when placed" (`placedTotalPaise`) and, only when parts
  were rejected or cancelled, "Still payable" (`totalPaise`), next to the refund lines.
- **Support live (bug 10):** the account support list re-reads every 20 s while visible and on tab return, like orders,
  bookings and quotes (no live ping kind for tickets exists yet).
- **Out for delivery (bug 12):** the two POSTs were two different steps (`shipped` then `out_for_delivery`, one button
  from "packed"), not a double submit; the API already refuses a repeated step (`WRONG_STEP`, version CAS). A ref guard
  now blocks a real double press.
- **Bulk-quote search (bug 13):** searches 350 ms after typing stops (two characters minimum), newest answer wins.
- **Hindi CSV hint (bug 15):** column names stay in `<code lang="en">` (codes); each is now explained in Hindi.

## 2026-11-16 - QA pass 4 bugs (builder rulings)

- **Out for delivery is one request (bug 3).** The two POSTs were `shipped` then `out_for_delivery`, by design of the
  state machine (spec 04). The API now accepts `out_for_delivery` with `handOverOwn: true` from `packed` and runs both
  moves in one transaction (version checked on the first move, version +2, same events/audit/code). Courier hand-over
  keeps its own `shipped` step. Cost if wrong: none for data (same rows as before); one extra field on the advance body.
- **Cart delivery text is neutral (Q196, bug 2).** No city amount on the cart or the checkout fallback; the real
  per-group threshold is shown at checkout only. User can revise (Q196).
- **Several shops, "Sell another product" (bug 1):** one block per shop, not a picker, like "Your prices".
- **Quote page payment (bug 4):** once the order is paid on the server, stale warnings are dropped (one state at a
  time); while "not confirmed yet" shows, the page re-reads every 4 s.
- **Orders list total (bug 5):** the list shows the placed total (`placedTotalPaise`), also for rejected orders.
- **Admin overview counts (bug 8):** refresh while the tab is visible (60 s, `startPolling`) and on tab return.
- **Split order link (bug 10):** `/orders/<code>-2` shows the whole order, marks (border, `aria-current`) and scrolls to
  the named part once; order and numbering are unchanged.
- **Wording (bugs 6, 9):** see spec 06 "Pass 4 wording".

## 2026-11-17 — SEO (user: "we need to do the SEO for the mechdost … make sure nothing gets broke")

- **Crawl rules:** `robots.txt` allows everything except the private screens (signed-in areas, portals, admin, cart,
  checkout, compare, sign-in, notifications, order / service / quote / application records, invite links) in both
  languages and `/api/`. Those pages stay `noindex` too. AI crawlers are treated like any crawler (Q200).
- **Sitemap:** one `sitemap.xml` (ISR): public pages, the 9 category pages, every product, every real workshop, each URL
  in English and Hindi with its `hreflang` set. A sitemap index split by type when the catalogue passes ~2,000 products.
- **Category pages are landing pages:** `/shop?category=…` is its own canonical with its own title and description;
  sort, vehicle and page parameters point back to it; any search (`?q=`) is `noindex, follow`.
- **Structured data only from real facts:** `Organization`, `WebSite`, `BreadcrumbList` and the home `FAQPage` in both
  modes; `Product` / `Offer` / `AggregateRating` and `AutoRepair` only in API data mode. Demo prices, seed reviews and
  demo workshops are not real, and fake markup risks a Google manual action. A product without price (on request) and
  without a rating gets no `Product` item (Google would reject it). Workshop phone numbers are never marked up (masked
  relay, spec 06).
- **Demo workshops are `noindex` and not in the sitemap** (fictional businesses with Raipur addresses); real workshops
  are indexed automatically once the site runs on real data.
- **Copy:** titles and descriptions say what + where ("… in Raipur"), English and fully Devanagari Hindi, from the
  locale namespace `seo` (home: `meta`), after a competitor study (GoMechanic, CarDekho/BikeDekho, Boodmo, Koovers,
  SparesHub, Raipur results; `docs/runbooks/seo.md` § 5). Hard rule 8 note: the copy is in the locale files like all
  copy; admin-editable meta text comes with the CMS (spec 08).
- **Search Console:** Domain property verified by a DNS TXT record (no code, no new env variable); steps in
  `docs/runbooks/seo.md` § 3.

## 2026-11-18 — SEO review follow-ups: no indexing before launch; Bulk orders page indexable (user)

Review of 94ba244 ("chore: SEO"); user: "yeah do both fixes".

- **No indexing while the site runs on demo data.** The live site is still the demo store (demo prices and stock
  text). `searchIndexingOpen()` (`apps/web/src/lib/seo.ts`) is true only in real data mode: until then every page
  carries `noindex, nofollow` (pages with their own `robots` keep theirs) and `sitemap.xml` is empty. The real-mode
  launch switch opens both; nothing else to change. `robots.txt` stays as is so crawlers can read the `noindex`.
- **`/quotes/new` (Bulk orders, footer link) is an indexable landing page** with its own title and description in
  English and Hindi (`seo.bulkTitle` / `seo.bulkDescription`) and is listed in the sitemap. It had `noindex` since it
  was built (2026-11-01, no recorded reason) and the SEO commit then blocked all of `/quotes/`. `robots.txt` now
  allows `/quotes/new` and `/hi/quotes/new`; quote records (`/quotes/<code>`) stay blocked and `noindex`.

## 2026-11-19 — Search indexing open now, on demo data too (user; supersedes the first bullet of 2026-11-18)

User: "yes i want all the pages to be indexed so do the fix". Reason: Google had nothing indexed for "MechDost" and
answered the brand search with a spelling suggestion ("techdost", an unrelated Meerut software company); the
site-wide `noindex` would also have dropped the two pages Google already had.

- `searchIndexingOpen()` and the layout's site-wide `noindex, nofollow` are removed; `sitemap.xml` lists every public
  page, category and product in both languages in every data mode.
- Unchanged: private screens blocked and `noindex`; search results `noindex, follow`; **demo workshop pages stay
  `noindex` and out of the sitemap** (fictional businesses with addresses must not show up as real local results);
  `Product` / `Offer` / `AutoRepair` structured data still only on real data (no markup of demo prices or reviews).
- Accepted cost: demo product prices and stock text can appear in search snippets until the real-data switch; those
  URLs refresh or drop (404) after it, and `sitemap.xml` is re-submitted then.

## 2026-11-22 — Order again (audience entry item 4)

- Builds the "reorder" of the 2026-10-31 order-history decision. A server endpoint (`POST /v1/me/cart/reorder`) rather than N client calls: it is actor-scoped (404 for others' orders), reads the order snapshot's SKUs and quantities, folds them into the cart in one transaction with the guest-merge rules (larger quantity wins, so a repeated press is a no-op: idempotent without a key), and reports lines no longer sold by name. Re-pricing is structural: the cart never stores a price.
- Offered when every part is delivered, cancelled or rejected. Area availability is left to the checkout quote (the cart is area-free by design). Limit 30 presses an hour per customer.
- Budget: button only on account orders list + order page; logic loaded on press (spec 16 incident rule).

## 2026-11-22 - Business applications built as their own tables (builder 2, audience entry item 3)

Trade and fleet applications get `business_applications` (+ events) and `trade_accounts` (+ events) instead of new kinds in `partner_applications`: that table's CHECKs and repository are seller-shaped (GST status, address, map pin, products, encrypted KYC), so reusing it would have weakened them. Reused: public codes, the status-machine and conditional-UPDATE pattern, reject reason codes, the admin queue screen helpers, the `staff.new_application` notice, the email outbox, Turnstile and rate-limit helpers. Rulings: GSTIN is a public identifier and is stored plain (like the order snapshot); the typed email of a signed-out fleet lead is never mailed (2026-11-15 spam-relay ruling); trade status is `none|pending|verified|revoked` (computed; `pending` = an open application); no rejection or revoke email until wording is approved; demo sign-in builds show "open soon" (no demo store for accounts). Spec 07 section "Business applications".

## 2026-11-22 - Smart search: vocabulary table, compact column, ranking weights (builder B, design item 4)

- Query understanding is one pure shared module (`packages/shared/src/search`) used by the API and the demo, so both behave the same. The vocabulary (Hinglish/Hindi synonyms, category words, vehicle words) is data, not code: table `search_synonyms`, admin-editable and audited (hard rule 8), seeded from the built-in list that is also the fallback.
- Attribute matching (viscosity, Ah, voltage, tyre size) uses a generated column `products.search_compact` + trigram GIN index rather than a regex over names: customers space `20W-40` every way and every query must be indexed (rule 14). Pack size uses the existing variant `net_qty/net_unit`.
- Ranking weights live in one table (`SEARCH_WEIGHTS`) shared by SQL and the demo and documented in spec 02; vehicle intent is strong (1.5) so "bike battery" shows 2W batteries before a car battery whose name says "battery".
- A word that is the category's own name matches the whole category; other category words only boost (otherwise "coolant" would return every lubricant).
- "Did you mean" runs a trigram scan only on the zero-result path (no index needed at a few thousand products; revisit with Meilisearch). Suggestions are cached 60 s per instance (stateless API, rule 7).
- The suggestion panel is lazy (first focus) because `/shop` sits at the first-load budget edge (spec 16 incident 2026-11-22); there is no header search today, the combobox is on `/shop` only.

### 2026-11-22 - Catalogue groups, optional MRP, import scope (Builder A)

Brand and range switches never change product status (lossless); one SQL rule `productVisible` for every storefront read. MRP may be NULL = not sellable ("price on request"); an MRP is never lowered below a stored price. catalogue-v2 import: price-list brands only, own picture with decodable bytes, idempotent by SKU, admin edits (`hindi_machine` false) and MRPs are never overwritten, Hindi from a glossary plus an optional translations file (no word-by-word description translation). Tyres HSN 4011 at 18 % (GST 2.0), batteries 8507 18 %; fallbacks (coolants 3820, brake fluid 3819, UPS/chargers 8504, auto care by keyword) are listed in the dry-run report for review. CLI lives in apps/api (needs sharp/Storage).

## 2026-11-22 — Real mode switched on (launch switch, step 1)

- **User:** "turn on real mode now"; asked how, chose **"Flip as is"** (not "hide test data first", not "wait for
  Razorpay live keys").
- **Done:** GitHub variables `NEXT_PUBLIC_DATA_MODE=api` and `NEXT_PUBLIC_AUTH_MODE=firebase`, deploy dispatched
  (run 45039072205 at cd22ed3). mechdost.com now serves the real database: the imported catalogue (219 products, MRP
  shown, price on request until a shop stocks them, Q208), real sign-in (Firebase phone + password), real orders.
- **Known and accepted at the switch:** the 23 seed demo products with offers from the 4 seed shops stay orderable;
  the test workshop stays published; 15 QA orders stay (visible only to the test accounts); online payment uses
  **Razorpay TEST keys** (no money taken; COD works) until live keys + webhook secret (Q75) are added; the shared
  dev/prod Supabase stays (separate prod project and the launch data reset are still open).
- **Undo:** set both variables back to `demo` and dispatch the deploy workflow.

## 2026-11-22 — Customers never see the shop; coverage copy says Chhattisgarh (user rulings A and B)

- **A (user):** "to the customer we never need to show that we are shipping via a shop so remove that mention from everywhere in the customer screens." **Done:** on every customer surface MechDost is the only party named. Removed or reworded: home "How your order reaches you" (now "Confirmed by MechDost", availability check, no shop step; stop 3 icon is a tick), checkout and paid notes, order stage "Confirming availability" (was "Confirming with a nearby shop"), order detail "MechDost confirmed your order", rejection reasons, cancel note, delivery / returns / terms policy pages, trust lines ("Genuine {brand} part", no "from a verified shop"), customer emails (order placed / confirmed / delivered, rejection reasons), customer notification bodies, the support-thread intro, the assistant's system prompt. Code: the product page no longer shows the "Sold by" row and the order page no longer shows "Fulfilled by {shop}" (the order API still returns the shop for portals and admin); shop-funded coupons and offers show the MechDost offer line; the cart free-delivery hint no longer names the seller; JSON-LD `Offer.seller` is the MechDost organisation.
- **Kept on purpose (named in `packages/shared/test/customer-copy.test.ts`):** shop, workshop and admin portals; admin; partner pages (`/partners`, apply forms, `/business` for sellers, `seo.partners*`, `pages.partners.*`); the legal pages that must name the seller (`policies.terms.whoBody`, `partnersTitle`, `partnersBody`, `policies.privacy.shareBody`: DPDP data recipients). Workshops stay visible to customers (the workshop is the service provider and is named on every estimate and bill).
- **Legal risk, open (Q221):** the Consumer Protection (E-Commerce) Rules 2020 require a marketplace to show seller identity to the buyer. Default until the user decides: the seller's name and GSTIN stay on the **GST bill / invoice PDF only** (never on a customer screen), and the Terms say "the seller's details are on your bill".
- **B (user):** "its not meant to be raipur centric rn its meant to be like chhattisgarh centric". **Done:** coverage copy uses a new `{region}` placeholder fed by `site.defaultRegion` (`'chhattisgarh'`, key into the new `regions` locale namespace: Chhattisgarh / छत्तीसगढ़), not `{city}`: meta title and description, every SEO title and description, announcement bar, hero lead, service note, top-workshops eyebrow, WhatsApp text, empty workshops text, trust lines, order-email footer, assistant prompt, JSON-LD `Organization.areaServed`. `{city}` and the `cities` namespace remain for real city data (city selector, saved addresses, admin city tools), so the multi-city model (spec 15) is untouched. The admin can still override the hero, announcement and trust lines (content keys); a per-city or editable region value is queued (Q222).
- **Kept as facts:** registered office (Raipur), order codes (MD-RPR-…), PIN checks (`checkout.pincodeHint` / `errService` say PIN 4920 = Raipur, true today), courts at Raipur in the Terms, demo shop and workshop addresses.
- **Guard:** `packages/shared/test/customer-copy.test.ts` fails on shop / seller wording in customer locale namespaces (English and Hindi, with explicit exceptions) and on Raipur in customer coverage copy.

## 2026-11-22 - Change password, Delete my account in Profile, header Sign out (user request, Q213)

- **User:** "add a change password in the profile and make the sign out button more prominent and also move the delete my account button inside the profile section and ... the sign out button on the top bar at the top right and add some colour".
- **Decided:** Account -> Profile gets a Security card (change password by Firebase re-authentication + `updatePassword`, no new API endpoint: Firebase revokes the other sessions on a password change). "Delete my account" moves from Privacy into that card (same request flow). Sign out is a coloured accent-soft button in the header, loaded lazily on click (JS budget). No new colours, fonts or radii (tokens only).
- **Not done:** no "sign out everywhere" button; demo mode has no change password (no Firebase account).
  - **Superseded 2026-11-28:** the "sign out everywhere" button is now built (entry below). Demo mode still has no change password.

## 2026-11-28 - Stale "Signed in as" fix and "Sign out of all devices" (founder: "ok go ahead, build them in parallel", 23:05 IST)

- **Founder:** the admin page said "Signed in as QA Admin" while every panel said "Sign in again to continue"; asked for "sign out of all devices" (and a device list, built separately). Q-SES-1 and Q-SES-2 answered (includes this device).
- **Bug root cause:** the site's own saved session was independent of the Firebase browser session; Firebase ending its session elsewhere left the site session standing. **Fix (real mode):** the site session is cleared (once, no reload) when `currentIdToken()` finds no Firebase user after `authStateReady()` while the site says signed in, or when the API answers 401 `TOKEN_REVOKED`; a one-shot note ("You were signed out on this device. Sign in again to continue.", en + hi) shows on the sign-in card. Only `TOKEN_REVOKED` counts as session-invalid: `TOKEN_EXPIRED` refreshes itself, `TOKEN_INVALID` can be a clock problem, `USER_DISABLED` already has its own blocked flow.
- **Decided:** `POST /v1/me/sessions/revoke-all` (own account only, 5/hour/user, 503 `UNAVAILABLE` without a password authority, audit `auth.sessions_revoked`, event `account_signed_out_all`) behind a Security-card section with an inline confirm; it ends every session including this device (Firebase revocation is per user, never per device); other devices follow within about 60 s. Replaces the 2026-11-22 "Not done: no sign out everywhere button". No new colour, font or radius (existing quiet and error-outline button styles).

## 2026-11-22 - Shop accounts cannot order (user request)

- **User:** "a seller login wont have option to order stuff from the website at all".
- **Decided:** enforced in the API with 403 `SELLER_CANNOT_ORDER` for `seller_owner` / `seller_staff` on cart writes, checkout quote, order placement, coupon check and customer bulk quotes; the web hides the buying actions and shows one note. Workshop accounts keep ordering as customers (not sellers in the code). A staff account that also holds a seller role is blocked by the API; the web maps it to the admin role and does not hide the buttons (the API answer is the guard).

## 2026-11-23 — Seller details never on the bill (Q221 answered)

- **User:** "the seller details will not appear on the bill no". Customers never see the fulfilling shop anywhere,
  including the bill/invoice PDF, which shows MechDost's operator (Shourya Integrated Services Pvt Ltd, registered
  address, GSTIN, CIN) only. This is already how `apps/api/src/notify/pdf` renders; the Terms line "the seller's
  details are on your bill" must not promise otherwise (reworded in the next copy pass).
- **Note recorded:** under the Consumer Protection (E-Commerce) Rules 2020 a marketplace must make seller details
  available to buyers; selling as MechDost (seller of record) avoids that. The user to confirm the model with their CA.

## 2026-11-23 - Site chrome v4: floating glass header, account menu, search palette, v4 footer, floating dock (user-approved design)

- **User:** "looks good ... build this and push it after its done" (approving the standalone prototype `topbar-c-v4.html`; design direction rule 2: the concept sets the theme, layouts may improve).
- **Decided:** the header becomes a floating glass bar (segmented nav with a white chip and an orange dashed "tread" under the current page, search pill, bell, avatar menu, navy cart button); the account entry is an avatar that opens a menu (Profile & security, My orders, My vehicles, Saved items, Dark mode switch, language, Sign out last in the error colour; portal roles get their portal link). The separate header theme toggle and Sign out button are removed (supersedes the 2026-11-22 "coloured header Sign out" placement; the sign-out logic, status message and lazy loading are unchanged). A search palette (lazy) replaces nothing on /shop: it submits to `/shop?q=` and uses the existing smart-search suggest. The footer keeps all content and links, restyled as one card with "For partners" as a tinted fifth column (the orange "Apply as" pills of 2026-11-22 are replaced by icon-tile rows: still prominent, 40 px+ targets). Phones get a compact floating header plus a full-width search bar and the bottom tab bar becomes a floating dock. No emoji in the header, footer, dock or menus (lucide icons, rendered on the server and passed to the client islands, so no icon code ships in the first-load JS).
- **New tokens (hard rule 2):** `--color-chip`, `--color-cart`, `--color-cart-badge`, `--color-cart-badge-text`, `--shadow-float` (light, dark and system-dark blocks identical; contrast pairs added to `test/tokens.test.ts`). No new colours otherwise: glass is `surface/80` with a backdrop blur; the footer panel uses `bg`; sign out uses `error`.
- **Differences from the prototype, on purpose:** the sliding indicator is a CSS colour cross-fade between items (no client JS); no mini-cart popover (the cart button opens /cart); no "2 active" hint in the menu (needs data); no brand tagline under the logo; the bar shrinks with a CSS scroll-driven animation (browsers without it keep the full-size bar); the phone search bar is a trigger for the same palette (its data travels once).
- **JS budget (spec 16):** the account menu and the search palette are lazy chunks (loaded on hover, focus, tap or `/`); first-load islands import no icon library; guards `test/chrome-v4.test.ts` plus the existing budget tests.
- **Docs and tests:** design-system.md "Site chrome v4"; state-audit rows `CHR-ACCOUNT-MENU` and `CHR-SEARCH` (sweep only), checklist regenerated; e2e Sign-out steps now open the account menu.

## 2026-11-23 — Light mode by default

User: "make the website open on light mode by default". Without a saved choice the site opens light, whatever the
device's system theme (replaces "follow the system theme" from 2026-11-01). Dark mode stays one tap away (footer and
account menu) and a saved dark choice still applies on every visit. Code: `THEME_INIT_SCRIPT` in
`apps/web/src/lib/theme.ts`, fallbacks in `theme-client.ts` and the three maps; guard `test/theme-light-default.test.ts`.

## 2026-11-23 — Sign-out ends with a fresh load of the home page

User: "suppose im in admin section and i sign out … that page's data still shows for a bit after sign out". Every
sign-out (account menu, account page, portal guard) now hides the page content at once (`html[data-signing-out]`),
clears the session synchronously, waits for the Firebase sign-out (at most 4 s), then loads the home page fresh with
`location.replace` so no data of the signed-out account stays on screen, in memory or behind the Back button. This is
the one deliberate exception to "no reload feel" (security beats smoothness here). Code `apps/web/src/lib/auth/sign-out.ts`;
guard `test/sign-out-clean.test.ts`; e2e sign-out steps wait for the fresh load.

## 2026-11-23 — Exide catalogue replaced by the exidecare data (user request)

User: "Remove existing Exide batteries/products already listed and list the new ones with the proper info and exact model names … include models fitment etc … we need exact part names, not generic names." Then: "list all the products from exide" (all 211 rows, including inverter batteries, home UPS inverters, combos, lithium-ion, genset). Later the same day: "we are adding the model year too".

- **Archive, never delete:** the importer archives every existing product of brand `exide` that is not in the new list (conditional update on `version`, packs archived, audit row each) in one transaction with the new rows; old orders, carts and shop offers point at them. Other brands are never touched. Rows with the same slug or SKU are replaced in place.
- **Exact names:** "Exide <Range> <MODEL>" with the manufacturer's model code verbatim; the model is also the `mfr` part number and the SKU (`EXIDE-<MODEL>`). Price on request where the source has no MRP (3 combos).
- **Home power category:** inverter batteries, home UPS inverters, combos and the lithium-ion pack go into a new top-level category `home-power` ("Inverters & home UPS" / "इन्वर्टर और होम UPS"), admin-editable. Vehicle batteries stay under the existing `batteries` sub-categories. HSN 8507 for batteries, 8504 for inverters, UPS and combos, 18 % (assumption, accountant to confirm).
- **Fitment lives in `spec.fitment`** (full list with fuel, `yearFrom` / `yearTo` and `era` from the source's "Model year / era" column), with a capped searchable text in `compatibility`; the public product API leaves `spec.fitment` out of the page payload. The `fitments` / vehicle tables are NOT written: their constraints do not fit (no years for most rows, kick/electric start, trucks, tractors, gensets). Writing them is the next step of "find the battery for my vehicle".
- **Range photos:** 49 products only have Exide's generic range picture; they are live with `spec.photoKind = 'range'` and listed in the status report.
- **Event:** `admin_exide_imported` (spec 12). Runbook: `docs/runbooks/catalogue-import.md` "Exide import".

## 2026-11-23 — Sign-in speed and fewer captchas

User report: sign-in slow, captcha "every time", errors. Decided: (1) Turnstile stays `interaction-only` but starts at
the first touch of the form and its token is held (max 4 min, single use) until the button is pressed; (2) Firebase,
the Turnstile script and connections to Cloudflare, Google and the API are warmed when `/login` opens; (3)
`fetchMe` no longer forces a token refresh after sign-in (only the email-verified and pay-online paths do); (4) the API
password route looks up the account while Cloudflare verifies the token; (5) one silent retry for an expired or
used Turnstile token, a widget error, a network blink on the API call and on the custom-token exchange; a failed
API fetch now says "could not reach the sign-in service". The reCAPTCHA Enterprise and Cloudflare widget-mode
settings are console-only (`docs/runbooks/firebase.md`). Code: `lib/auth/sign-in-retry.ts`, `turnstile.ts`,
`login-flow.tsx`, `apps/api/src/routes/auth.ts`; test `apps/web/test/sign-in-retry.test.ts`.

## 2026-11-23 — Email links open our own page, `/auth/action` (user request; closes the email-link part of Q30)

User: "edit the firebase email templates and change the links in there to be mechdost.com links". Built the page
Firebase's custom action URL will point at (`/auth/action`, `/hi/auth/action`): `verifyEmail`,
`verifyAndChangeEmail`, `resetPassword`, `recoverEmail`, with localised failure states and one next action each. No new
dependency; the Firebase SDK is loaded on demand on this page only (JS budget unchanged). Passwords are held by
Firebase Auth and checked by the API through `accounts:signInWithPassword`, so Firebase's reset-by-link sets the real
password. `continueUrl` is honoured only for same-site URLs. The Firebase console change (template action URL ->
`https://mechdost.com/auth/action`) is a user action after deploy: `docs/runbooks/firebase.md` "Email links on
mechdost.com". Events and copy: spec 12, `emailAction` namespace in en.json/hi.json.

## 2026-11-23 — Actionable notices resolve themselves; customers get a Refunds page (user requests)

- **Stale "needs routing" (user: "the notification for the order routing on the admin didn't go away even after I rejected the order").** Bell rows had no notion of "done". Decision: a notice that asks someone to act is **resolved in the same transaction as the change that makes the action moot**, for everyone who got it (`resolveNotices`, new `notifications.resolved_at`, migration `0081_notice_resolved`, which also cleans the rows that were already stale). Resolved rows also get `read_at`, so the unread badge drops, and show a muted "Done" tag in the bell (never "New"). Covered kinds and where each resolves: spec 10 "Actionable notices resolve themselves". The hook for orders lives in `transitionOrder` (the single door for order status), so route, reject, cancel, payment expiry, accept, decline and expiry are all covered without per-caller code. Rejected alternatives: deleting the rows (loses history and breaks the dedupe key, a replayed change would re-notify), hiding resolved rows from the list (the person sees the badge fall but not why), and resolving on read only (the bug itself).
- **Refunds page for the customer (user: "the customer should also have a refund status page as well").** Account → Refunds with a plain-words stepper, `GET /v1/me/refunds`, actor-scoped by SQL ownership, no internal fields. It follows the 2026-11-15 and 2026-11-16 rulings: every refund needs approval, the page never promises an automatic or instant refund and says "Completed" only after the refund is `processed` (Razorpay confirmed, or finance recorded the payout). The Razorpay refund id is shown once a refund was sent, as the reference for the bank; nothing else of the provider. Cash-on-delivery refunds say "paid by our team by hand" (Q104). Spec 05 "Customer refund status page".

## 2026-11-23 — Amaron batteries listed too (user request)

User: "this now has amaron batteries too, add them as well on the website and properly check the readme". Built the same way as the Exide import, on shared code (`packages/db/src/battery-import`, `repo/battery-import.ts`, `apps/api/src/cli/battery-import.ts`); Exide behaviour unchanged. Details: `docs/runbooks/catalogue-import.md` "Amaron import".

- **All 144 rows are products**, named as Amaron names them, title-cased (not Amaron's capitals: "Amaron Pro 55B24LS"), model and item codes as manufacturer part numbers, SKU `AMARON-<item code>`.
- **MRP vs selling price:** `mrp_paise` = Amaron's crossed-out "Base Price". Its selling price, discount (ends "Till 30th Nov"), old-battery rebate, price before GST and GST rate sit in `spec.amaronPrice`; the customer price stays the MRP until shops or the admin price it. Two rows Amaron lists at 0 are price on request.
- **Combos are not products:** the 195 Home UPS + inverter battery pairs are kept in `spec.combos` of both products (plus one highlight); a combo listing can be added later.
- **Earth-moving category:** new sub-category `earth-moving-batteries` under batteries (5 products), admin-editable. The 11 batteries Amaron's finder does not list are sorted into an existing category by the most common type of their range and size (rule recorded in `spec.categoryRule`, listed in the status report).
- **Archive, never delete:** every existing product of brand `amaron` that is not in the plan (the demo `car-starter-battery-45ah`) is archived with its packs in the same transaction; other brands untouched.
- **Photos:** up to three per product, Front, Side, Top, first is main; shared pictures recorded in `spec.photoKinds` / `photoKind`.
- **Public page payload:** `spec.amaronPrice`, `spec.combos` and `spec.categoryRule` are kept out of it, like `spec.fitment`.
- **Event:** `admin_amaron_imported` (spec 12), same props as the Exide event.
- **Not done yet:** the real run (waits for the user, `--dry-run` first), and no `fitments` / vehicle tables (as for Exide).

## 2026-11-24 - Service-request notices resolve themselves

The customer asks `service.proposed`, `service.estimate_ready` and `service.bill_ready` are marked done (`resolved_at`, read) in the transaction of the move that makes them moot (`transitionRequest` calls `resolveServiceNotices`): leaving `proposed`, `estimate_sent` or `billed`, and every open ask when the request is cancelled, rejected or completed. Same mechanism as the order notices (2026-11-23); no migration. No staff or workshop notices exist for service requests, so none were added. Spec 10.

## 2026-11-24 — Rate limits on our own Redis (Upstash free plan exhausted; live outage)

At 11:29 UTC every API route started answering 500: the free Upstash plan's 500,000 requests a month were used up ("ERR max requests limit exceeded") and the rate limiter threw on every request. User asked for a free alternative and chose the server's own Redis (option 1 of 4: own Redis on the AWS server; Redis Cloud free; Postgres counters; in-memory).

- **Store:** `redis` (7.4.7-alpine, pinned by digest, no persistence, 48 MB, `volatile-lru`, password `REDIS_PASSWORD`) and `srh` (Serverless Redis HTTP 0.0.10, pinned by digest, token `SRH_TOKEN`) in `deploy/compose.yml`; private Docker network only, no host ports. The API keeps speaking the Upstash REST protocol: `UPSTASH_REDIS_REST_URL=http://srh:80`, `UPSTASH_REDIS_REST_TOKEN=$SRH_TOKEN`. Counters reset on a restart (they are abuse counters, not data); several API servers later share it the same way.
- **Limiter:** `@upstash/ratelimit` removed — its Lua scripts carry the Upstash-only flag `allow-key-locking`, which Redis 7/8 and Valkey refuse. `apps/api/src/rate-limit/redis-rest.ts` implements the sliding window with INCRBY + PEXPIRE + GET in one MULTI/EXEC (works on Upstash too).
- **Failure rule (changed):** a store failure used to throw → 500 on every route. Now ordinary rules allow and log `rate_limit_store_failed`; `failClosed` rules (password sign-in per IP and per account, staff code, reset email per IP and per address, verification email, assistant daily cap) still refuse (503). Codes that can be guessed (arrival, delivery, roadside) are locked after 5 tries in the database, independent of Redis.
- **Security review follow-up (same day):** Redis runs `--maxmemory 64mb --maxmemory-policy noeviction` (a full store refuses writes instead of silently dropping counters, which would reset limits). More rules are `failClosed`: guest support access (per IP and per code), partner status lookups (IP, phone), coupon checks (IP, user), fleet and partner applications per phone. A refused fail-closed limit answers 503 `RATE_LIMIT_UNAVAILABLE` everywhere (global error handler), never 500. Payment-start limits stay fail-open on purpose (amounts are asserted server-side; blocking payments in an outage costs orders).
- Tests: `apps/api/test/redis-rate-limiter.test.ts`. Why the plan ran out so fast: see progress (investigated separately).

## 2026-11-24 — Razorpay live keys are not rotated

User: "we wont generate new razerpay keys no". The live key secret and webhook secret that were pasted in chat on 2026-11-23 stay in use; the recommendation to rotate them is withdrawn at the user's decision. Accepted risk: the secrets exist in the chat transcript. If a leak is ever suspected, rotate in the Razorpay dashboard and update the server `.env` (`docs/runbooks/deploy.md`) and the local `.env`.

## 2026-11-24 — Turnstile: an early check is reused only in the form that started it

Bug (user, live): the reset-by-email form hung on "Sending…" and then failed the security check. The sign-in form starts the Cloudflare check early (decision 2026-11-23, sign-in speed); "Forgot password?" replaced that form, the early check died with it, and the reset submit waited on it. Rule now (`apps/web/src/lib/auth/turnstile.ts`): a prefetched check is reused only when its container is the one on screen and still connected; otherwise a fresh check runs in the current container, and a widget whose container already left the page is not "removed" again. Test: `apps/web/test/turnstile-stale-widget.test.ts`; learning T199.

## 2026-11-24 — We send the reset and verification emails ourselves (supersedes the console step of 2026-11-23)

Firebase refuses to save a custom action URL for project `mechdost-dev`: both the console and the Identity Toolkit admin API answer `EMAIL_TEMPLATE_UPDATE_NOT_ALLOWED`, so the "customize action URL" route cannot work. Decision: **the API sends these emails through the existing outbox and Resend pipeline** and links them to our own page.

- **Link:** the Admin SDK (`generatePasswordResetLink`, `generateEmailVerificationLink`, no `actionCodeSettings`) makes the link; only its `oobCode` is used (and `mode` is checked). The mail links to `{WEB_BASE_URL}/auth/action?mode=…&oobCode=…&lang=…` (`/hi/auth/action` for Hindi). The base is the existing `WEB_BASE_URL` (default `http://localhost:3000`, https required in production), so no new variable. With the Auth Emulator the generated link points at the emulator; only its code is used, so dev and test links point at localhost.
- **Endpoints:** `POST /v1/auth/password-reset-email` (public: per-IP 10/hour, Turnstile, per-address 3/hour counted before any lookup, one `200 accepted` answer for every address, Firebase errors swallowed and logged, 600 ms minimum duration) and `POST /v1/auth/verification-email` (signed in, per-account 5/hour, address read from the Firebase account, never from the request). Limits and Turnstile fail closed (503). Changing the address (`verifyBeforeUpdateEmail`) is not used by the app, so it has no route; the action page still handles such links.
- **Templates:** `auth_verify_email` and `auth_password_reset` in the email catalogue (English and Hindi, sender `noreply@`, no placeholders, so an admin override cannot leak the code). The one-time code is sealed in the outbox payload (`tokenEnc`, like the seller invite) and opened just before the Resend call. Not tied to the on/off switch of Admin → Emails (nobody could reset a password with it off); the text can still be reworded.
- **Web:** the Firebase client SDK no longer sends any email (`sendPasswordResetEmail`, `sendEmailVerification` removed). Sign-up sends the verification mail after the API has signed the person in again (linking turns the Firebase session into a `password` one, which the API refuses). The forgot-password email form now carries the Cloudflare check.
- **Event:** server event `auth_email_action_requested { mode, queued }` (spec 12). The page events of 2026-11-23 are unchanged.
- **Runbook:** the "customize action URL" console step is removed from `docs/runbooks/firebase.md`; nothing to change in the Firebase console, but `mechdost.com` stays in Authorised domains for the page itself (the page applies the codes with the client SDK).

## 2026-11-24 — Tata Green batteries listed too, old Tata Green products replaced (user request)

User: "this now has tata batteries too so properly show them too and u might have to edit the images maybe if their sizes dont matter and replace any pre existing tata batteries on the site". Built the same way as Exide and Amaron on the shared battery-import code; details: `docs/runbooks/catalogue-import.md` "Tata Green import".

- **All 107 rows are products** named as Tata Green names them in title case, slug from the full name; MRP = "MRP incl. taxes", the offer price and discount in `spec.tataGreenPrice` (kept out of the public page payload like `amaronPrice`).
- **Replace the old ones:** the 15 generic `tata-green-*` products are archived (never deleted), together with anything else under brand `tata-green` that is not in the plan; other brands are untouched.
- **Categories:** the existing ones, the existing `e-rickshaw-batteries` for the lithium Sawaar-e pair, and ONE new sub-category `industrial-batteries` for the nine TGI sealed batteries (admin-editable). For vehicle batteries the name the site gives the product wins over its listing page (12 products move; `spec.categoryRule`).
- **Pictures are evened out, not edited:** plain borders trimmed where the corners agree, product centred on a square canvas with the same padding, at most 2x enlarged, at most 1600 px (`sharp`, already a dependency). **Watermarks, site URLs, copyright text and logos are never removed or painted out** (user ruling 2026-11-24; a sale sticker at an edge may be cropped); a photo that carries one is left out with `--skip-photos-for` and its product imports without it. The site's grey placeholder image (three products) is never imported; those products and PREMIO DIN44L (no file) are drafts.
- **Using Tata Green's photos and text:** the site says they may not be reproduced without written permission (README of the scrape: internal reference only). Queued as Q223 in `docs/questions-for-user.md`; the code is ready, the real run is the user's call.
- **Event:** `admin_tatagreen_imported` (spec 12). **Not done yet:** the real run (waits for the user: `--plan-only`, `--dry-run`, then real).

## 2026-11-24 - Admin settings grouped into categories with search and a sticky save bar (user request)

User: "improve the admin settings properly too and give it proper visibility and categorization, rn its really messy and hard to do and maybe give it modern components too". Decision: `/admin/settings` becomes one categorised screen (registry `admin-settings-registry.ts`, 13 categories incl. an empty Roadside slot), with search, one-line help per setting (en + hi), unit-aware inputs and switches, a sticky save bar with Discard, and a confirm step for risky changes. **No setting, API call, validation or demo behaviour was changed or lost**; the company details, service-area and PIN-waiting-list screens keep their own forms and now sit in their categories. Not done on purpose: per-setting "changed by / at" (the settings rows carry only a version; the audit log link is shown instead) and no new dependency (the shadcn registries were checked; the repo already had the native switch pattern, and a dialog/tabs library would add JS for a screen that needs one `<dialog>`). Spec 08 "Settings screen", design-system "Settings workbench", spec 12 events `admin_settings_*`.

## 2026-11-24 — Product photo gallery: switch the big photo in place, no raw image links (user report)

User: product photos opened the raw API image in a new tab, there was no slider, and a click should show that image in place. Decision:

- **One client island, server-rendered pictures.** `ProductGallery` (`components/catalogue/product-gallery.tsx`) receives the pictures as server-rendered nodes (the first big one `priority`, the rest lazy) and only switches between them, so no image code enters the client bundle and LCP is unchanged. The big photo is a fixed square frame (CLS) and a CSS scroll-snap track (swipe is the browser's own scrolling, no pointer-event code).
- **Thumbnails are buttons for all photos, the first too**, with a ring and `aria-current` on the active one, 64 px (80 px from 768). Prev/next arrows are always visible on touch and appear on hover or focus where hover exists; keys Left/Right work inside the gallery; the counter "2 / 5" is hidden from screen readers and a polite `role="status"` says "Photo 2 of 5".
- **Ends do not wrap** (arrows disable at the ends), like the job-photo viewer, so a keyboard user is never thrown from one end to the other.
- **Full view on click** of the big photo: `ProductPhotoViewer` (native `<dialog>`: trap, Escape, focus back to the opener; arrows, keys, swipe), a lazy chunk loaded on first open (`import()`, no `next/dynamic`, decision 2026-11-14), images through `next/image` with the shop loader (the 1600 px copy). `PhotoViewer` of the job photos was not reused: it is typed for before/after job photos (stage, API-signed URLs, `unoptimized`).
- **No new tab and no link to the API anywhere.** Locale key `storefront.photoOpens` removed; `photos.productLabel/productShow/productEnlarge/productViewer` added in en and hi (the `photos` namespace is handed to the gallery by `ClientMessages`; the counter is digits only).
- **Events (spec 12):** `product_photo_selected {index, method: thumb|arrow|swipe|key}` and `product_photo_viewer_opened {index, count}`.
- One photo: no strip, arrows or counter, the photo still opens the full view. No photo: `ProductVisual` as before.

## 2026-11-24 - Roadside assistance, phase 1 (user rulings, design approved)

Design `docs/superpowers/specs/2026-11-24-roadside-assistance-design.md`, spec 22, plan `docs/superpowers/plans/2026-11-24-roadside-assistance.md`. Q216 closed.

- **User rulings:** responder is a mechanic or a workshop (workshops first; mechanics phase 2); Raipur, 24x7, area by pincode and hours per city, admin-editable; routing mode (`manual` / `auto` / `auto_then_manual`) per city, stored now, manual dispatch built first; price per vehicle type, admin-editable; an **advance** is paid online at booking (default 50000 paise = 500 rupees per vehicle type), the responder enters the total after the work and the customer pays total minus advance; no memberships; commission later (pending #9); account required, verified email not required; customer cancellation off, admin cancels only when no one accepts; problem type optional ("I don't know what's wrong" is a choice).
- **Vehicle types: 2W and 4W only at launch (user, 2026-11-24).** 3W is dropped from the offered types, the advance settings and the UI. The code set stays 2W/3W/4W; the per-city setting "vehicle types offered" (default 2W, 4W) is what the API and UI follow, so 3W is added later by an admin edit with no code change.
- **Own entity and machine** (`rsa_requests`, `rsaMachine`), not a mode on `service_requests`. Extra pre-payment status `awaiting_payment` (not in the design draft) because the row must exist before the Razorpay order does; it is in no queue and expires. `no_responder`, `towing` and customer line approval are deferred.
- **Money.** Two payments per request (advance, balance): `payments` gets purposes `rsa_advance` / `rsa_balance` and `rsa_request_id`; the advance amount is snapshotted on the request and every amount is asserted against the snapshot. Balance = max(total - advance, 0); a zero balance completes the request with no Razorpay order; total below advance raises a refund request for the difference. A balance can be paid online or marked cash by the responder (the request row lock is the single arbiter).
- **Refunds stay approval-first.** "Automatic refund" in the design means the system raises the refund request by itself (admin cancel, total below advance, late capture) and idempotently; finance still approves it (decisions 2026-11-15, 2026-11-23 stand). Customer copy never promises an instant refund. Q225 asks whether roadside may auto-approve.
- **Settings** live in a typed per-city row `rsa_city_settings` (version compare-and-set, audit row, en/hi labels in the locale files), because the int/boolean operational-settings registry cannot hold lists, enums or hours.
- **Arrival code** reuses the encrypted code module (4 digits, 5 tries, audited admin override), parametrised by table (`rsa_arrival_codes`).
- **Extension points for later:** `rsa_offers.responder_type` (only `workshop` today), `rsa_city_settings.routing_mode` and `max_auto_attempts`, `rsa_events` for location pings.

## 2026-11-24 - Roadside: refunds keep approval; email and WhatsApp built (user rulings)

- **Refunds (Q225, answered).** Roadside refunds keep the finance approval step like every refund; the system still raises the request by itself (admin cancel, total under the advance, late capture). Nothing changes in the code or the copy.
- **Messages (Q226, answered: build both).** Customer emails (`rsa_received`, `rsa_accepted` with the arrival code, `rsa_arrived`, `rsa_bill_ready`, `rsa_completed`, `rsa_cancelled`, `rsa_refund_processed`) in en and hi through the outbox in the same transaction as each move; sender by purpose (updates or billing). WhatsApp UTILITY templates `roadside_mechanic_on_way`, `roadside_mechanic_arrived`, `roadside_bill_ready`, `roadside_refund_processed` (customer) and `partner_new_roadside_job` (workshop), request code only (no arrival code, no amount), queued only while staff switched the event on and Meta approved. Not submitted to Meta by the builder. The arrival code is in the accepted email only (the customer asked for it in writing), never in push or WhatsApp.
- **Security review of the roadside payment, refund and route code (same day).** Fixed: customer writes now need a verified phone (not email); suggestions need `roadside:dispatch`; a pin must lie inside its city; a roadside bill above ₹1,00,000 is refused; a paused, suspended, unpublished or busy workshop cannot accept an offer it already held.

## 2026-11-24 - Roadside: bill safeguards (independent security review; user rulings)

The workshop alone sets the roadside total, so the review asked for safeguards. **Q227 answered: no customer approval step for the bill** (the mechanic enters the total, the customer pays what is left after the advance). Safeguards instead:

- **Bill limit per city (admin setting `maxBillPaise`).** Default ₹25,000 (2500000 paise), editable per city, never above ₹1,00,000 (table CHECK, Zod and code agree). A bill above it is refused (`BILL_TOO_LARGE`) before it reaches the customer.
- **"Question this bill" (admin setting `billDisputeEnabled`, per city, OFF by default).** When off, the button is hidden and the API refuses (`RSA_DISPUTE_OFF`). When on, it opens a support request (kind `rsa_bill_dispute`, linked to the roadside request, one open at a time) that staff see in the support inbox and on the roadside queue ("Bill questioned"); the balance stays payable while it is open and nothing about the money changes.
- **Cash-mark alert stays on.** Whenever a workshop marks the balance as paid in cash, ops (`roadside:read` in the city) get a staff notice (`staff.rsa_cash`).
- **Other review fixes:** city-scoped finance sees roadside refunds; a second captured payment for a paid request and purpose raises a finance alert (`staff.refund_alert`, once per Razorpay payment) because the table cannot record it; the completed email and event carry the right total when the advance covers the bill (patched amounts are refreshed onto the locked request); the arrival code is removed from the stored email payload once the mechanic arrives or the email is sent; an admin may override the arrival code only when the code is locked, a super admin (who also edits the roadside settings) always; an offer shows a workshop only the pincode, distance, vehicle and problem type, and the note and address line appear after it accepts; the unpaid-request sweep logs failures and returns the failed rows.

## 2026-11-24 — UI state audit failures fixed (demo run 45380128050, API run 45380148904)

Both full audits failed on commit c73dd8a2. Product fixes: (1) the account menu hides "Saved items" when the Saved section does not exist (the demo build): the link's prefetch hit a 404 route and looped (`ERR_TOO_MANY_REDIRECTS`); (2) the search palette's Esc key label is marked `lang="en"` (a printed key name, as the language switcher does) and the Hindi hint says "एंटर" (hard rule 10); (3) the floating dock is `bg-surface/92` (was /80): the muted tab labels fell under 4.5:1 where the dock floats over the navy hero (design-system tokens unchanged, only the glass is less see-through); (4) the product gallery has one 44px enlarge button (top right) instead of a button over every picture, so the arrows and the "2 / 5" badge no longer sit over a control; a click on the picture still opens the full view (the button is the keyboard and screen-reader path); (5) admin settings: the category pill row can no longer widen the page (`min-w-0` on its grid cell), zero-hit categories use the muted colour instead of `opacity-50` (contrast), the save bar stays in the content column from 1200 px (it covered the category list), and the "No settings match" message marks the typed word as user text; roadside bill line descriptions (typed by the workshop) are marked as user text; (6) the admin Notifications tabs wrap at 320 px; (7) the admin catalogue product row wraps its Edit button instead of overlapping the name at 320 px. Test-setup fixes only where a mock was missing: quiet mocks for `GET /workshop/roadside`, `/admin/roadside/queue`, `/admin/roadside/settings`, `/me/refunds`, a billed request for `RSA-TRACK` (`api-mode/roadside-fixtures.ts`), and the settings `confirm` hook searches in Hindi on `/hi` (it typed an English word and waited 90 s for a setting that was not shown; 14 rows). No check was weakened; the console finding now names the failing URL.

## 2026-11-24 - Floating assistant button on phones; sign-in alert region

- **Assistant button (QA 2026-11-24, `/roadside` at 390 px: it covered the "Car / SUV" card).** CSS only, no new JS: under 1024 px it hides while a form field in `main` has focus-visible, and on a page whose form carries `data-launcher-avoid-phone` (roadside request). Rejected: a right gutter on every page (68 px of 390 px) and an observer in the launcher (it is in every first load; existing test forbids it). Other forms with right-edge controls can opt in with the same attribute. Tab bar, admin sticky save bar, cart and checkout bars are untouched (the button's `bottom`/z-index are unchanged).
- **Sign-in alert region.** The assertive region is emptied (and a pending message cancelled) whenever the form error is cleared: step change, a new submit, code resent. A new submit also clears the old error first. Logic moved to `apps/web/src/lib/auth/announcer.ts` so it is unit-tested.

## 2026-11-24 - Reset form prefetches its own Turnstile check; "your password was changed" notice

- **Slowness after "Send reset link" (user report).** Cause: `onFirstTouch` refused any early Cloudflare check within 60 s of the previous one, so the reset form (swapped in by "Forgot password") never had one and the check started on submit. The guard is now keyed by the container element (`shouldPrefetch` in `lib/auth/sign-in-retry.ts`): a swapped-in form starts its own early check; the same container is not started twice inside 60 s. Security unchanged (tokens single use, reused only for the container that started them, decision 2026-11-24 "an early check is reused only in the form that started it"; the API's 600 ms floor stays, it is anti-enumeration). The busy state was already set synchronously on submit; no change needed. Measured with a fake widget that issues a token in 400 ms (`test/turnstile-prefetch-timing.test.ts`): wait after the press 414 ms without the early check, 0 ms with it. The real saving is Cloudflare's own time (usually 0.3 to 1.5 s).
- **Notice mail.** New `POST /v1/auth/password-changed` and template `auth_password_changed` (en + hi). The server verifies against Firebase (`tokensValidAfterTime` within 10 minutes), one mail per change through the outbox, always `200 accepted`, limit 20/h per IP (fail closed; the per-address budget was removed after the security review, see below), no Turnstile (reasoning in spec 01). Event `auth_password_changed_notified`. Spec 01, 10, 12; runbook firebase.md.
- **Security review fixes (same day).** (1) No per-address budget on the page endpoint: it could be used up just before a takeover to suppress the notice; the per-IP limit (fail closed) stays, found changes are cached 30 s, "nothing changed" never. (2) Server-side catch-up at the first password sign-in (same dedupe key, uses the account's uid, creation guard widened to the window because sign-up sets the password after creating the account). (3) A change within 10 s of account creation is ignored on the page path. (4) The mail goes to the Firebase record's address. (5) `.max(254)` before `.trim()` in both public schemas. Whether `linkWithCredential` at sign-up moves `tokensValidAfterTime` was not verified against real Firebase; the wide guard covers either answer.
- **Pending (user):** none new. The live check needs Resend on the server.

## 2026-11-24 - Roadside help promoted everywhere it is relevant (user: "really hard to find")

- **User:** "the roadside assistance is really hard to find right now, you need to highlight it way more mate". The only way in was a small text link at the bottom of `/workshops`.
- **Decided (approved plan, spec 22 "Where it shows"):** header item (accent, siren icon) from 1024 px, fifth tab "SOS" in the dock, a home band right after the hero ("Stuck on the road? A mechanic comes to you in Raipur, 24 hours a day." with one primary button), a highlighted card at the top of `/workshops`, a "Roadside help" suggestion in the search palette and above `/shop?q=` results for breakdown words (English, Hinglish, Hindi), and a footer link under Vehicle care.
- **City gating:** every surface reads one cached server answer, `GET /v1/roadside/city?city=` (public, IP limited, 60 s cache, `{ enabled, alwaysOpen }`). Roadside off in a city or an API failure hides all six; the demo shows them. "24 hours a day" is printed only while the city's hours are all day.
- **Admin control (hard rule 8):** the band is the home section `roadside` (first in the default order; Admin → Layout can hide or move it; a saved layout that predates it gets it first). The city on/off switch stays in Admin → Roadside.
- **Header labels shortened:** the four main header labels use the tab words (Shop, Workshops, Vehicles); with six items the long labels wrapped and squeezed the logo at 1440 px. Tab labels are one short word each so five tabs fit on one line at 320 px.
- **Colours:** none new (`accent-soft`, `accent-soft-text`, `accent-button`). **JS budget:** unchanged (band, card and nav item are server-rendered; the intent matcher is a few hundred bytes in the lazy search chunk).
- **Docs and tests:** spec 22, spec 12, spec 08 (home section), design-system "Roadside promotion"; state-audit rows added and checklist regenerated.
- **Pending (user):** OK for the navigation change from the screenshots (queued in `docs/questions-for-user.md`).

## 2026-11-24 - Admin scroll model and side bar groups; WhatsApp wording; product card tools (user: "admin side ui ... scrolling isnt really nice", "talk to real people on whatsapp doesnt sound as good", "the i button and heart button gets over the images")

- **Admin scrolling.** Root cause and model in spec 08 "Frame: scroll model and side bar groups" and design-system.md "Portal scroll model". The page is the only vertical scroller; the side bar is sticky under the header and scrolls itself only when taller than the window; the settings category list no longer sticks; no `max-h` scroll panes inside admin sections (read-before-accept legal text boxes marked `data-scroll="box"` are the one exception). The account area side bar follows the same rule. No new colour, font or radius.
- **Side bar.** Five headings (Operations, Catalogue, People, Content, System), lucide icons instead of emoji, every section and route kept. Hindi headings: संचालन, कैटलॉग, लोग, कंटेंट, सिस्टम.
- **UI audit.** New checks `scroll` (rows `ADM-SCROLL`, `API-ADM-SCROLL`) and `offphoto` (rows `HOME-PRODUCTS`, `SHOP-CARD`, `SHOP-ACTION`, `SHOP-FILTERS`, `PDP-RELATED`); checklist regenerated.
- **WhatsApp wording.** One phrase everywhere a customer is sent to WhatsApp: "Contact support on WhatsApp" (hi: "WhatsApp पर सहायता से बात करें"); trust strip "Chat with the MechDost team in English or Hindi". The footer button drops the phone number from its label (the number stays in the assistant note, the Company page and the Call link target). Admin notification wording and the WhatsApp message drafts (`whatsapp.*`) are unchanged; they are what the customer sends, not what the site says. No admin-editable copy exists for these strings (the editable trust lines are `trust.*` content keys, a different set).
- **Product card tools.** The ⓘ and ♡ buttons moved from over the picture to the right end of the category line (`data-slot="card-tools"`). The card is 18 px taller (one 40 px row instead of a 16 px text line); the eight shared grid rows still align. "Card heights stay the same" was not fully possible without shrinking the picture or the 40 px targets; the lead should confirm in the screenshots.
- **Pending (user):** whether the footer should still show the phone number next to "Contact support on WhatsApp" (default: no).

## 2026-11-24 — Photo cache, crawler rules, visitor log (free-tier egress; "check the caching", "can we not prevent crawlers?")

After the Upstash outage the free-tier limits are watched. Supabase Storage egress (free plan about 5 GB/month) is spent on every new visitor or crawler of a product photo because there is no CDN (DNS at Hostinger, Caddy straight to the API). Three changes, all invisible to normal visitors (user: "make sure it doesnt affect normal users"):

- **Photo byte cache** (`apps/api/src/photos/byte-cache.ts`, `GET /v1/product-photos/{id}/{width}`): in-process LRU of the WebP bytes of **approved** photos only, key id + width, bounded by total bytes (`PHOTO_CACHE_MB`, default 64, max 128, 0 = off; one picture over a quarter of the budget is not stored). The route still does the database check (exists, approved, signature) on every request, so a hit can never show a photo that stopped being public; only the Storage fetch is skipped. Same bytes and headers on hit and miss. Pending/rejected previews (`private, max-age=300`), 404s and Storage errors are never cached. Removing or rejecting a photo evicts its id. Cache failures are swallowed: the route falls back to Storage. API `mem_limit` 384m to 448m in `deploy/compose.yml` (see spec 16 for the memory math). The other photo routes (service, quote, support attachments) are private (`private, max-age=300`, rights-checked), so they are not cached; there is no workshop-gallery route in the API.
- **Crawlers** (`apps/web/src/lib/crawler-blocklist.ts`, `apps/web/src/app/robots.ts`): robots.txt keeps the `*` group (public pages allowed, private screens disallowed) and adds one disallow-all group naming 12 AI-training scrapers (GPTBot, ChatGPT-User, CCBot, ClaudeBot, anthropic-ai, Google-Extended, Bytespider, PerplexityBot, Amazonbot, meta-externalagent, cohere-ai, Diffbot) and 7 SEO-tool crawlers (AhrefsBot, SemrushBot, MJ12bot, DotBot, BLEXBot, PetalBot, DataForSeoBot). Googlebot, Bingbot, DuckDuckBot, Applebot, YandexBot and the share-card fetchers (facebookexternalhit, WhatsApp, Twitterbot, TelegramBot, LinkedInBot, Slackbot) are not named, so they keep following `*`. It is a request only: no user-agent or IP blocking anywhere, no challenge, no new rate limit. Hard rule 8: the list is in code for now (a settings-driven robots.txt needs a cached API read at request time); queued as a question (Q229) with the in-code list as the default.
- **Visitor log** (`deploy/Caddyfile`, `docs/runbooks/traffic.md`): Caddy JSON access log to volume `caddy_logs`, 16 MiB per file, 5 rolled kept, 30 days at most (96 MiB cap). The query string is replaced by `?REDACTED` in the URI and in `Referer` (reset links `?oobCode=`, share tokens); Caddy redacts `Authorization`, `Cookie`, `Set-Cookie`, `Proxy-Authorization` by default (`log_credentials` stays unset). **Privacy (DPDP):** client IPs are personal data: purpose is security, abuse handling and traffic statistics; retention 30 days maximum; not joined to accounts; add a line to the privacy notice.

Tests: `apps/api/test/photo-byte-cache.test.ts` (bound, LRU, eviction, off), `apps/api/test/product-photos.test.ts` (hit equals miss, previews never cached, eviction on remove), `apps/web/test/seo.test.ts` (robots groups, search engines and preview fetchers not named, sitemap kept).

## 2026-11-24 - CEAT and MRF tyre imports; tyre sub-categories; shared pattern pictures

User: "this now has ceat tyres and mrf tyres so make sure too add them to the product lists and also remove any existing ceat / mrf products and also properly check them and categorize them aswell for the admin". Built on the battery importers (runbook `catalogue-import.md` "CEAT and MRF tyre imports"; not run against any database by the builder).

- **Rulings reused from the batteries:** exact maker names in title case (size, load/speed, TL/TT/ZR and the like exact), slug from the full name, one product per source row, old products of the brand archived (never deleted), other brands untouched, rows with no price listed live as "price on request", products without a picture are drafts, watermarks and logos never painted out.
- **Hidden CEAT price (user ruling, answered and closed as Q228):** CEAT tyres whose price exists only in the maker's hidden site data stay "price on request". That price is NOT the MRP; it is kept privately in `spec.ceatPrice.siteData` (never in the public payload: `PRIVATE_SPEC_KEYS`). Only the price shown on the page ("Price incl. taxes") and MRF's "MRP incl. GST" are MRPs.
- **Categories (admin):** eight sub-categories of the existing `tyres`: `car-suv-tyres`, `two-wheeler-tyres`, `three-wheeler-tyres`, `light-commercial-tyres`, `truck-bus-tyres`, `farm-tyres`, `otr-tyres`, `tubes-flaps`, each with English and Hindi names and descriptions (`PlannedCategory` got optional descriptions; the writer saves them). The parent/child filter already lists a sub-category's products under `category=tyres`; nothing changes in the admin screens.
- **HSN and GST:** tyres 4011, flaps 4012, tubes 4013, all 18 % (GST 2.0 of 2025-09-22; same default as ruling Q210, which still asks the CA to confirm). No new question.
- **Shared pattern pictures (data-integrity change):** every size of a pattern shows the same pictures, so the importer uploads each once and adds a photo row per size on the same stored image (`attachSharedProductPhoto`). The guard "one photo row per stored image" (`product_photos_media_uq` on `media_id`) became "one per product and image" (`product_photos_product_media_uq` on `(product_id, media_id)` plus a plain index on `media_id`), **migration 0083**. Removing or refusing a photo now retires the stored image only when no other live photo uses it (`releaseMedia`), so deleting one size's photo cannot blank the others. CEAT uploads 304 pictures instead of 1,332 and MRF 559 instead of 2,028.
- **Source oddities:** MRF duplicate pages with the same data are merged (9), a different ply keeps both with "(4 Ply)" / "(6 Ply)" in the name, a ply rating that is a spreadsheet date (45634) is left blank, "undefined" tube flags are left blank, the 22 discontinued pages get no product; CEAT contradictions follow the CSV's reconciled value; all are listed in the status reports.
- **Hindi:** the maker's feature lines (MRF 376, CEAT 169 plus taglines, usage and applications) are hand-translated dictionaries; pattern names were added to the Latin allowlist in `catalogue-hindi.ts` (`TYRE_NAMES`), generic words of tube and flap names are translated. A missing line is left out of the product and stops a real run.
- **Shared code moved:** the picture-normaliser step of the Tata Green CLI is now `apps/api/src/cli/normalised-pictures.ts` (used by Tata Green, CEAT and MRF); the CLI core got `sharePhotos`. Battery tests unchanged and green.
- **Later rulings, same day (user), for all tyre brands (CEAT, MRF, Apollo):** (1) **Apollo sizes that are "Shop only"** (on shop.apollotyres.com but missing from the pattern's size table on the main site, 80 sizes, and Vredestein if shop-only) are ignored and listed as dropped in the status report: "if theres some that are like shop only u can ignore them". (2) **One product per tread pattern, sizes as variants**, "just like amazon lists two items that just vary in packing size like 500 ml and 1 L": "CEAT Milaze X3" is one product, each size ("145/70R12 69T TL") a variant with its own SKU, MRP or price on request, EAN, load/speed, TL/TT and fitment. Batteries stay one product per model. The storefront must show a size picker, price per size, and cart, stock, shop price and order lines per variant; if a piece is missing it is built with the UI chain, strings in both languages, analytics events and state-audit rows, within the product-page JS budget. **Status:** the CEAT and MRF importers were built and gated as one product per SIZE (before this ruling); converting them (and building Apollo with the India-only filter, `industrial-tyres` sub-category, shop-only drop) to one product per pattern depends on the variant investigation in `docs/progress.md` and is the next step.
- **Built later the same day (builder):** (1) the import writer takes `variants[]` per planned product (barcode written, a dropped size archived alone, a SKU of another brand stops the import `SLUG_TAKEN`, split SKUs stop it `SKU_SPLIT`); batteries keep one variant and every battery test is unchanged. (2) CEAT and MRF are now **one product per tread pattern (and kind), sizes as variants** (CEAT 71 products / 336 sizes, MRF 225 / 918); pattern products that mix kinds are split by kind; the variant label is the maker's size text; `options` = `{ size, loadIndex, speedRating, construction, tlTt, ply, frontRear }`; per-size private data under `spec.variantSpecs[sku]` (added to `PRIVATE_SPEC_KEYS`). (3) **Apollo, India only** (`pnpm db:import:apollo`): 179 "Shop only" rows (incl. 95 Vredestein) and 21 brochure-only sizes dropped, 3 duplicate listings merged, each listed with its reason; 468 sizes in 131 products; MRP only from the shop column, EAN in the variant barcode; new sub-category `industrial-tyres`, earthmover in `otr-tyres`; existing `apollo` and `vredestein` products archived, no other brand touched; fitment private per size; construction derived from the size notation; Hindi leftovers 0 with hand-made dictionaries (122 descriptions, 96 features). New event `admin_apollo_imported` (spec 12). Not run against any database; the live runs stay with the lead.
- **Pending (user):** none new (the hidden-price question is closed). The live runs (`--dry-run`, then real; migration 0083 first) are the lead's, and should wait for the per-pattern conversion.

## 2026-11-24 - Sizes as variants on the storefront (user: "just like amazon lists two items that just vary in packing size")

User, 2026-11-24: tyres are listed as one product per tread pattern with the sizes as variants, like 500 ml and 1 L on Amazon. The data side (importers) writes the variants; this change makes the storefront, cart, orders, compare and admin work per size. Rulings, in the order they were taken:

- **Native radios, not a custom radio group.** The picker uses the same pattern as the account forms (visually hidden `input type=radio`, `has-checked` styling): keyboard, focus and announcements are the browser's, which costs fewer bytes than a roving-tabindex widget (product-page JS budget). Only products with several sizes load it.
- **The picker owns the whole buying area** (price, trust line, stock, delivery, compare/wishlist, add to cart) so one state drives them; every text is translated and formatted on the server and passed in as props (no i18n runtime in the island). A single-size page is untouched.
- **Cards for several sizes have no "Add to cart"**: they show "from ₹X · N sizes" and "Choose size" (a link). A card cannot know which size is wanted; adding the cheapest one silently would be wrong.
- **Cart line key = SKU** (`sku ?? slug` in the browser). The server cart already keyed by SKU, which is globally unique and resolves to one `variant_id`; nothing on the server cart changes. Old slug-only browser lines become the product's first size.
- **Order snapshot names the size in the title** (single write point, so every order page, invoice and e-mail shows it) and keeps it apart in `order_items.variant_label` (migration 0084) for reports and training data (rule 16). Only products with more than one active size get a suffix.
- **Fits your vehicle is computed on the server** (`GET /v1/me/vehicles/fit`): the per-size fitment is private (`variantSpecs` joins `PRIVATE_SPEC_KEYS`); the page is cached and public, so the island asks after it loads, only in real sign-in mode, and a failed or empty answer changes nothing.
- **Admin edits sizes with a version column** (`product_variants.version`, migration 0084) and the existing permission `products:write` (the catalogue editor's gate; archive and restore also need `products:publish`, because they change what customers see). The MRP ceiling rule (never under a price already set) and "a live product keeps one active size" are enforced in the repository.
- **Migration number 0084** (0083 belongs to the tyre data branch): its journal entry is `idx 84`; the snapshot `0084_snapshot.json` was generated without the data branch's changes, so after merging both branches regenerate the snapshot (`pnpm --filter @mechdost/db generate` on the merged tree produces an empty diff when they agree).
- **User ruling the same night: "u can ship the size picker stuff ill review it myself in the morning."** The screenshots are taken for that morning review; shipping does not wait for approval of them.
- Not done tonight (follow-ups in spec 02): compare size chosen from the product page, photos per size, separate editing of load / speed / TL fields in the admin editor.

## 2026-11-25 - Notification inbox: unread first, priority colours, done notices clear (user: "keep the unread notifications at the top and give them a proper colour scheme like red for urgent etc and also u can clear the notifications those whos actions have been done and carry no further stuff we can do remove them")

Spec 10 "Inbox order, priority colours and clean-up" has the full tables. Choices made (mechdost-advisor brief for the task; the user gave the requirements, so these are the recorded design calls):

- **Order is computed in the database, not the page.** Three groups (unread urgent, unread, read), newest first inside each, by one SQL expression behind one partial index `notifications_inbox_idx (user_id, group, created_at desc, id desc) where dismissed_at is null and resolved_at is null`. The keyset cursor is (group, created_at, id). Alternatives rejected: sorting in the browser (breaks paging, hard rule 7) and a stored `sort_key` column (a second copy to keep in step on every read). Trade-off: reading a notice moves it between groups, so the browser re-fetches the pages it has loaded in one request instead of stitching pages.
- **Priority is a code per kind, stored on the row.** `NOTICE_PRIORITY_OF_KIND` in `packages/shared/src/notice-api.ts` (single source, a test keeps it equal to the catalogue), written by `queueNotice` into `notifications.priority` (CHECK). Stored, not computed per read, so the order is index-backed and old rows keep the priority they had when sent. **Not admin-editable yet** (hard rule 8 exception, queued as PENDING #24 with the code constant as the default). `order.rejected` and `refund.declined` are `info`, not `action`: the customer has nothing to do, so they must not look like a task.
- **Colours: existing tokens only.** urgent = `--color-error`, action = accent (`accent-button` bar, `accent-soft` tile), info = `muted` on `pill`, success = `success` on `success-bg`. No new colour, font or radius. Each priority also has its own icon and a visible text label, so colour is never the only signal (WCAG 1.4.1); contrast measured light and dark by the accessibility specialists (all text pairs 4.2:1 or more, bars 3:1 or more at full strength; read rows fade the bar to 70%).
- **Removal is a soft delete (`dismissed_at`), not a hard delete.** "Clear all read" needs an Undo toast (rule 2: no confirm modal), and Undo needs the rows. A token (the batch's `dismissed_at`) restores exactly one batch of the caller's own rows. The daily worker job hard-deletes removed rows after 7 days, done rows after 1 day, and read informational rows (`info`, `success`) older than `notifications.info_clear_days` (admin setting, default 30). The `notification_*` analytics events are separate append-only rows and are never touched (rule 16); new events `notification_dismissed`, `notifications_cleared`, `notifications_restored`.
- **Done notices leave the list at once.** A row with `resolved_at` set is no longer listed or counted (it was shown with a "Done" tag before; superseded). Hooks that were missing and are now in the same transaction as the state change: `ticket.reply` (customer replies, staff resolve or close, auto-close), `partner.warning` (warning withdrawn), `refund.failed` (refund processed or rejected). `staff.refund_alert` for an extra payment (entity = payment id) has no in-system completion and stays until removed.
- **Other devices:** each removal, clear or undo writes a `notice.changed` live ping to `user:<id>` (new live kind `notice`, check constraint widened in 0085); the poll stays the fallback.
- **Migration `0085_notice_inbox`** (columns `priority`, `dismissed_at`, four indexes, priority backfill from the kind, `live_outbox` kind check). Written and tested on PGlite, **not applied** to the real database; apply with the next release (migrations first, runbook deploy § 6). Expand-only: nothing dropped.
- **Test tooling:** `STATE_AUDIT_API_ORIGIN` and `STATE_AUDIT_DIST` let a second real-mode audit build run beside another one without sharing port 4100 or `.next-api`.

## 2026-11-25 - HP and BPCL MAK lubricant imports (automotive only; BPCL prices are MRPs; generic photos never used)

User: "HP and BPCL lubricants have been listed here now pls do check them as well" (`autoparts/hp_lubricants`, `autoparts/bpcl_mak_lubricants`). Runbook `docs/runbooks/catalogue-import.md` "HP and BPCL MAK lubricant imports".

- **Ruling 1 (user, 2026-11-25): automotive only.** Engine oils (car, bike and scooter, diesel and heavy-duty, CNG), gear and transmission oils, brake and fork fluids, radiator coolants, automotive greases, tractor and agriculture oils, the EV and hybrid range, FUTUR-X. Industrial, metal-working, hydraulic, quenching, compressor, rubber process, rust preventive, marine and industrial grease rows are skipped, each listed with its reason (`skipped` report). The rule where a row is ambiguous (HP "Specialties", BPCL blank or "Specialties" labels): decide by the row's category, then its application and description. Kept by that rule: HP diesel exhaust fluid, HP foam air-filter oil; BPCL AdBlue (DEF), chain spray, multi-purpose spray. Skipped by it: HP railroad engine oils (locomotives), HP natural gas engine oils A, L and M (stationary DG sets), HP spray oils (plantation crops), HP outboard marine oils.
- **Ruling 2 (user, 2026-11-25): BPCL prices.** "Rs 354/-" next to a pack is that pack's MRP; a pack without a price is price on request. HP shows no prices, so every HP pack is price on request.
- **Finding:** HP's "Pack sizes" column is empty on all 363 rows (the brief expected sizes). Each HP product gets one variant "Standard pack" (price on request); no size is guessed from picture file names. Queued as Q233.
- **One product per oil and grade**, packs as variants (labels "1 L", "900 ml", "3.5 L"; `netQuantity` ml or g; `options` `{ label }` as Castrol). Multi-grade pages are split per grade; duplicate listings merge by normalised name. SAE grades are written `10W-30` throughout (the pages mix "10W 30", "20W40", "10W-30").
- **Brand names:** HP (slug `hp`, existing) and "BPCL MAK" (slug `bpcl-mak`, from the source's Brand column; "MAK" alone is the product line, so products read "BPCL MAK Alpha Zenith 5W-40").
- **Categories:** existing `lubricants` children only (decision "new child only if clearly needed": none was). EV fluids go by what they are (`spec.evRange`). Auto-rickshaw oils: diesel -> diesel-engine-oil, petrol/CNG/LPG -> car-engine-oil, vehicle type 3W. HSN 2710 oils, 3403 greases and sprays, 3820 coolants, 3819 brake fluid, 3102 diesel exhaust fluid (differs from the catalogue-v2 fallback of 2710 for speciality rows; the admin can change it); GST 18 %.
- **Photos (user: a photo the source marks as generic must not be a product photo):** decided by the file's bytes, not only the source note: the same picture on 4 or more products or also on an unimported product is the stock drum -> draft `generic_photo_only`; the same picture on 2 or 3 different products is a pack photo of another product -> draft `photo_of_another_product` (a stricter reading than the ruling, to avoid showing the wrong label; reversible); no picture -> `no_photo_on_site`. Result: HP 124 of 187 and BPCL MAK 9 of 85 products are drafts (Q232). Watermarks, logos and text are never removed.
- **Data sheets:** the PDS URL is kept privately in `spec.sourceDocs` (`PRIVATE_SPEC_KEYS`); no downloads feature (Q231, default no).
- **Typed properties** from the grade tables (`spec.properties`: viscosity at 100 C and 40 C, viscosity index, flash point, pour point, TBN) with range checks; impossible values are dropped and reported (the HP tables have misread cells).
- **Hindi:** 800 source texts translated through helpers into dictionaries (`features-hi-*.ts`), 0 leftovers by `planHindiLeftovers`; makers, models and standards that stay Latin are listed in `hindi-allowed.ts`; a person should skim the dictionaries. The long marketing descriptions of the pages are not imported.
- **Events:** `admin_hp_imported`, `admin_bpcl_imported` (spec 12). `sourceDocs` joins `PRIVATE_SPEC_KEYS`. `parseApi`, `parseJaso`, `parseBaseType` in `catalogue-v2/plan.ts` are exported for reuse (no behaviour change).
- **Not done (by ruling):** no `--dry-run`, no real import, no database touched. The import is run by the lead after review.

### 2026-11-25 (later) - HP Racer4 kept; HP packs and prices from researched CSV; BPCL first (user rulings)

- **Keep HP Racer4 live (user).** The live product `hp-racer4-20w40-900ml` (SKU `HPL-RACER4-0900`, 2 orders, shop inventory) is never archived by the HP import: the writer config has `keepSlugs`, set for HP (`repo/lube-import.ts`); a dry run does not list it; test in `packages/db/test/lube-import.test.ts`. Every other old HP product not in the plan is still archived.
- **HP packs and prices from online research (user), supersedes "one Standard pack" for the products the research covers.** `pnpm db:import:hp --packs <csv>` (columns `plan_slug, product_name, grade, pack_label, net_qty, net_unit, mrp_inr, sale_price_inr, source_url, source_type, checked_on, confidence, status, note`): researched packs replace the "Standard pack" (canonical label from `net_qty` and `net_unit`, net quantity, unique SKU); MRP only from `mrp_inr` of a row with confidence high or medium; `sale_price_inr` is never the MRP; low confidence and packs whose accepted rows disagree stay at price on request and are listed in the report; `source_url` (all rows of the pack), `checked_on` (latest) and confidence are kept per pack in private `spec.packSources[sku]` (`packSources` is in `PRIVATE_SPEC_KEYS`); a product with no researched rows keeps the Standard pack; CSV rows for no planned product are listed. The CSV `status` and `note` columns are not used by the importer. Q233 is answered by this ruling.
- **BPCL goes first (user):** the branch is committed so the lead can merge and run BPCL before HP.

### 2026-11-25 (later still) - HP goes in with own-photo products live; no MRP from the research; Servo added (user rulings)

- **HP (user):** HP goes in with the products that have their own photo live at price on request; everything else stays draft. `--packs` uses only the pack sizes of `pack_only` and `found` rows whose note does not say "inferred link"; **no MRP at all is taken from the research, even from high or medium confidence rows**; `--packs-mrp off` is the default (`on` keeps the earlier MRP rules for a later decision). Tests: `packages/db/test/lube-hp-packs.test.ts`.
- **Servo (user): "import all that have images".** `pnpm db:import:servo`: automotive products with a picture only (12), everything else left out and listed with its reason (not even drafts). IndiaMART seller prices are asking prices, not MRPs: no MRP. Pack sizes only from listings with confidence High. Brand `servo` (display "Servo", maker IndianOil/IOCL in spec); old `servo` and `iocl` products not in the plan are archived. Seller photos are flagged in the report, nothing is painted out. A page with several grades whose photo shows one grade imports only that grade (Super MG 20W-40; the other 4 grades are listed). Event `admin_servo_imported`; `photoFlags` and `packSources` join `PRIVATE_SPEC_KEYS`.

## 2026-11-25 - Admin round 2: one page pattern for every admin section

User, 2026-11-25: "maybe admin ui can do a bit of improving", then "yes start the admin ui round 2". Rulings in the order they were taken:

- **Restyle the real pages only, invent nothing.** Two earlier redesign samples were rejected for copying another site and inventing toggles (memory ui-redesign-feedback); round 2 changes headers, cards, badges, tables and states of the existing screens and keeps every route, control and behaviour.
- **One header, rendered once by `AdminConsole`**, not copied into 23 screens: title from the side bar key, purpose from new `portal.adminHeader_<section>` keys (en + hi), the single primary action through a portal slot (`AdminHeaderActions`) so the button keeps its state and focus handling. Local title blocks were removed; their `aria-labelledby` now points at `admin-page-title`.
- **Heading levels:** the header is the section's only `h2`; queue and panel headings became `h3` (accessibility review, 2026-11-25).
- **One status mapping** (`lib/admin-status-tone.ts`) over existing token pairs; badges are words, 12 px minimum, and wrap. No new colour, font or radius. The admin card is the portal card at 16 px padding (20 px from tablet), used in admin files only; the storefront and account keep 20 px.
- **No sticky table header.** A box that scrolls sideways owns the sticky position and `overflow-x: clip` would hide columns (the keyboard review flagged the clip as a lost-content risk); today's admin tables are short. Revisit with a viewport-level sticky header if a long table appears.
- **No shared form-field component yet:** the review wants a render-prop that wires `aria-describedby` and `aria-invalid`; the existing forms already set them by hand, so the pattern is documented only. Follow-up in spec 08.
- **Accessibility review (2026-11-25, specialists aria, keyboard, headings and tables, contrast and forms):** applied the heading levels, the tile reading order (label first in the DOM), removal of the clipping sticky mode and of the unused field component. All badge tones pass AA in both themes (tightest: accent badge 4.88:1 light). Open, pre-existing and not changed here: focus is not moved into the Coupons form or back to the trigger after save (the trigger already unmounted before this change), the Errors retry drops focus, `AdminTable` is always a tab stop.
- **Audit:** new check `adminhead`, rows `ADM-HEADER` and `API-ADM-HEADER`.

## 2026-11-25 - Admin data colour (user: "u can use more colours in admin aswell to make the data more visible and easily understandable")

Colour may carry meaning in admin data (rule 2: a new colour needs an entry; this is it). Limits set by the lead with the ruling: always paired with words or an icon (WCAG 1.4.1), brand navy and orange stay the identity, red and green stay meaningful, not decorative.

- **New tokens in `packages/ui/src/tokens.css`**, light and dark: `--color-error-bg` (#fdeceb / #3a1a17), `--color-info-bg` (#e7f0fb / #12263d), `--color-info` (#1b4f8f / #a6c9f5). Success and warning pairs already existed. `bg-error-bg` was used by coupon, roadside and shop-CSV alerts without a token behind it (it rendered transparent); those alerts now get the soft red. Pairs asserted in `apps/web/test/tokens.test.ts` (text 4.5:1 on each tint, marks 3:1 on the card), both themes; tightest new pair is the accent badge, unchanged.
- **Status families, one shared map** (`lib/admin-status-tone.ts`, unit-tested): waiting / needs action amber, urgent / overdue / failed / declined red, in progress blue, done / paid / delivered green, cancelled / archived grey, information navy (neutral). Order queues, refund statuses, partner and customer-block states, error levels all read from it.
- **Stat tiles** (`admin-overview-tile.tsx`): soft tint by meaning when the queue has work (amber for routing, waiting and support, blue for in-progress counts, red for refunds to approve or check, green for order value today), grey when it is empty; the number in the tone colour, a coloured icon chip, and "Needs attention" in words on amber and red tiles.
- **Charts** are hand-made SVG (not Recharts) with one series each, so the `dataviz` rule "one hue per measure" applies instead of a categorical palette: counts blue, money green, visitors the brand orange, funnel blue; hover bar ink; every chart keeps its text readout, keyboard keys and table view. Marks are at least 3:1 on the card in both themes (tokens test).
- **Tables and lists:** coloured status badges, queue counts as badges (amber, amber, blue, green, red, grey), refund amounts in red (money going out) and an overdue refund row on the soft red tint with a red "Overdue" badge. No other money is coloured.
- Not done: coloured money in order tables (no negative amounts exist there), per-chart categorical palettes (none has two series).

## 2026-11-25 — Codes submit themselves at full length

User: "during forgot password or anything that requires a code, if the code entered matches you can directly accept it without having them to click the submit button". Decided: every fixed-length code (sign-up, staff and reset SMS codes, partner status code, order delivery code) is sent automatically once per distinct complete value, through one hook (`useAutoSubmitCode`); Submit stays as the fallback; a helper line announces the behaviour (WCAG 3.2.2); event `code_submitted` carries `auto`. Phone reset is split into code and new-password steps so the code can be checked alone. The delivery code auto-submits too (a try counts toward the 5-attempt lock either way). Same day: the staff code step starts its Cloudflare check as it opens and runs it beside the code check (30 s report). Details: spec 01.

## 2026-11-25 - Storefront "Edit" shortcut for catalogue staff (user: "if the login is admin ... a little edit button over the products ... proper security checks"; "both cards and product page")

- A pencil link on product cards and the product page for `products:write` holders only (super_admin, catalogue_manager); it opens the existing admin catalogue editor at `/admin/catalogue?product=<slug>`. No inline editing on the storefront.
- **Security:** authority is the API (role-leak tests); visibility from the live `/v1/me` permissions (no new API field: `permissions` already exists), one request per account, none for guests; shop pages stay cacheable because nothing staff-only is in the server HTML (client wrapper + lazy chunk).
- **Performance:** wrapper only in the shop bundles: /shop 174.0 to 174.3 KB gz, product page 175.1 to 175.5 KB gz (limit 180).
- Placement: on the picture's top right (the ⓘ ♡ buttons stay on the category line, decision 2026-11-24). New event in spec 12. No new colour, font or radius.

## 2026-11-25 - Search by size: every active size is searchable, the card says so, the picker shows sizes as tiles (user: "the different sizes of the same product does it show even if i search any of the size and it would open that product? and it would also like tell that the product exists so the customer wont be confused and also improve the way in which u show them")

- **Ruling.** A product is found by any of its active sizes, in any spacing; results say which size matched; the link opens the product with that size chosen. Spec 02 "Search by size".
- **Migration `0086_variant_size_search` (written, NOT applied):** `product_variants.size_compact` kept by a trigger from `options` + pack (function `variant_size_compact`), backfill without bumping `version`, trigram GIN index. Apply with the next release (migrations first).
- **Ranking change:** `SEARCH_WEIGHTS.tyreSize` 1 -> 3, so a size match outranks a brand-only match. A size-only query now filters on the size (it found nothing before).
- **API additions (additive):** `matchedSizes` on catalogue cards, `matchedSize` on suggestions. Analytics `search_size_match_clicked`.
- **Not built:** the card line "N sizes . range" (needs an API size-range field); queued as an improvement, no user decision needed.

## 2026-11-25 - User rulings on the open questions (evening)

- **Q229, crawler blocklist: not admin-editable (user: "the block list should not be editable in admin").** The list stays in code (`apps/web/src/lib/crawler-blocklist.ts`); a change needs a deploy. Recorded exception to hard rule 8.
- **Q231, data sheets: product pages do not offer the lubricant data sheet PDFs (user: "no").** `spec.sourceDocs` stays private (`PRIVATE_SPEC_KEYS`).
- **PENDING #24, notification priority: not admin-editable (user: "no").** `NOTICE_PRIORITY_OF_KIND` in code stays the single source.
- Still open: footer WhatsApp number (default hidden), Q232 shared-photo drafts, Super MG other grades (explained: only the 20W-40 can has a photo; recommendation: keep 20W-40 only, or other grades as drafts until photos exist).

## 2026-11-25 - Shopping personalisation plan; vehicle segments approved

User approved the eight vehicle segments ("yeah the segments are fine go ahead"): Two-wheeler, Three-wheeler, Car/SUV,
Light commercial, Truck & bus, Tractor & farm, Construction/OTR, Not a vehicle. Phases and rules in
`docs/superpowers/specs/2026-11-25-shopping-personalisation-design.md`: (1) segments as an admin-editable many-to-many
table back-filled from categories, chips + card tags + home tiles; (2) recently viewed (consent-gated server copy) and
Back keeps the list position; (3) "Similar options" / "Goes well with" rule-based suggestions; (4) honest savings (delivered
orders, printed-MRP snapshot, coupons, Coins, delivery fee; price-on-request lines not counted). Screenshots before each ships.
Also ruled today: Super MG stays 20W-40 only; footer WhatsApp number stays hidden.

## 2026-11-25 - Vehicle segments (shopping personalisation phase 1; user: "we have products for trucks and tractors etc as well right? if yes then add filters and tags for those too", segments approved: "yeah the segments are fine go ahead")

- **Many-to-many, admin-editable, not a wider `VEHICLE_TYPES`.** Eight closed codes (two_wheeler, three_wheeler, car_suv, light_commercial, truck_bus, tractor_farm, construction_otr, not_vehicle) in `packages/shared/src/vehicle-segments.ts`; table `vehicle_segments` holds the English and Hindi names and descriptions, order and on/off (staff-edited, rule 8); `product_vehicle_segments` links products. `VEHICLE_TYPES` 2W/3W/4W stays for My vehicles, roadside and service requests (it is also written into DB CHECKs there).
- **Defaults by data, not by code in every importer:** reviewed table `category_default_segments` (category slug to segments) plus an AFTER INSERT trigger on `products`, so admin create, CSV and every importer give a new product its segments with no importer change. The backfill uses the same SQL function and never touches a product that already has a segment row. Category wins over vehicle types (a CV battery tagged 4W is not a car battery); general categories (greases, gear oils, coolants, filters, bearings, accessories ...) fall back to the vehicle types, else stay untagged and staff set them. Mapping table and a read-only preview SQL for the real database are in spec 02; a test runs that SQL against the migrated fixture and compares it with the backfill.
- **Chips are "any of" (union), counts ignore the segment filter itself**, so a chip shows what choosing it adds. Facets come with the first page only. Counts and the home tiles use `productVisible` (a hidden brand or category is never counted; found by the commit security review the same day).
- **Search:** new vocabulary kind `segment` (admin-editable; check constraint widened in 0087). The old plain-word truck / bus / tractor `vehicle` entries are converted, because a word with a real segment now boosts that segment instead of being matched as text in names.
- **One tag per card**, the first of the product's segments in staff order; "Fitment not listed" is dropped when a tag shows (a truck tyre is not "fitment unknown"). New home layout section `vehicles` ("Shop by vehicle", after the categories) with three tiles; no tiles, no section.
- **Demo mode:** seven heavy-vehicle, tractor, OTR and inverter demo products (Hindi included, `fits: 'CV'` = no 2W/3W/4W type); the demo segment admin keeps names, order and switch in browser storage and applies them to the chips only (cards and tiles are server-rendered). The live site is end to end through the database.
- **Not built / open:** home tile names in the demo ignore the demo admin's renames; the card tag does not follow a filtered segment in API mode beyond the first segment (`cardSegment` supports it; the card is server-rendered per list, not per filter, to keep the cached list shared).

## 2026-11-26 - Ustaad Network (spec 23; founder rulings, provider rulings, security review)

Spec `docs/specs/23-ustaad-network.md`, design `docs/superpowers/specs/2026-11-26-ustaad-network-design.md`, plan
`docs/superpowers/plans/2026-11-26-ustaad-network.md`. Replaces spec 17 § E and Q219. Not built yet.

- **Founder rulings (binding):** build everything at once (feed incl. stories and short video, Q&A, jobs, Discover,
  mentorship, hashtags, follow/connect, garage pin + zones, smart correction, moderation, admin settings); juniors
  "Chhotu", experts "Ustaad" with Naya → Pakka → Bada → Master on the founder's demo rules (followers count); Izzat
  (reputation, never spendable) + MechDost Coins (discount only, spec 20), no other currency; verification = garage
  owner confirms + Ustaad vouch, MechDost staff final approval; open to all mechanics from day one; location default
  area + rough circle, exact pin opt-in; short video up to 180 s, admin-configurable; like and follower counts
  visible; network visible to mechanics only; reach within Chhattisgarh; moderation by a new staff role
  `community_manager`; MechDost's own promotions only, labelled Sponsored; smart correction suggest / auto-fix (original
  kept) / off, admin picks the default; UI Hindi + English, voice in any language; every rule admin-configurable;
  "Apply as a mechanic" becomes the Ustaad join; a first-time tutorial. Udhaar, mechanic job card / GST invoice, trade
  prices and certificate upload: decide later (PENDING #25–#28).
- **No age check (founder ruling) and its legal cost, recorded:** no age screen, no date of birth, no age column. The
  research (`research-legal-safety`, security review § 0) found: (1) DPDP Act s.9 / Rules 2025 Rule 10 require
  verifiable parental consent and forbid tracking and targeted ads for children; with no age check the platform
  cannot meet these duties for minors it does not know about, and penalties for children's-data breaches reach
  ₹200 crore [unverified]; (2) the Child and Adolescent Labour Act bars under-14 work and 14–18 in hazardous
  occupations (automobile workshops reportedly listed), offences are cognizable (6 months to 2 years, ₹20,000 to
  ₹50,000); a garage network with a "Chhotu" tier and helper jobs creates an abetment-type fact pattern and press risk;
  (3) child imagery in work photos raises POCSO duties. The founder chose the ruling with these cautions surfaced.
  Compensating controls in spec 23 § 13: restricted mode on a "someone under 18" report (no analytics,
  recommendations, promotions, jobs or messages until staff review), a required "I hire only people aged 18 or older"
  attestation on every job post, pre-moderation of new accounts' media, a child-safety (POCSO) pipeline, stories off for
  accounts younger than 30 days, pseudonymous analytics. Counsel questions Q-UC1 and Q-UC7.
- **Provider rulings (coordinator, binding):** voice notes are audio only, **no speech-to-text** (transcripts not
  planned; Q-U2 dropped); smart correction through an LLM adapter (default a small cheap Claude Haiku-class model via
  the Anthropic API, alternative Gemini free tier; model id from env, never hard-coded) with the word-list engine as
  fallback, meaning guard, PII masking, 2 s timeout, cache, per-member limit, injection-safe prompt; media on
  **Cloudflare R2** behind a `MediaHost` adapter, direct phone uploads with short-lived presigned PUTs, server
  verification after upload, client compression (video ≈ 480p / 1 Mbps), no server transcoding in v1, Supabase Storage
  as fallback and default until Q-U1.
- **Security review resolutions (coordinator, 2026-11-26):** staff final approval is locked on (not a switch); levels
  count only **qualified followers** (verified, account ≥ 30 days, active, another garage, not in a detected ring);
  distance as server-side bands with stable noise, no km numbers and no sort by exact distance, pin-change limits, zone
  and per-speciality counts hidden below 5, nightly; messages request-only by default for everyone and the phone
  hidden (admin-configurable, no gender field); the label "Sponsored" / "प्रायोजित" locked; WhatsApp shares are teaser
  links; upload quarantine bucket, MIME sniffing, 150 MB hard cap, ffmpeg sandbox later; PDFs as downloads from a
  separate host; SSRF-safe link previews; signed media URLs ≤ 10 min; RLS on every new table; community manager city
  scoped with 2FA, no PII or exports, message content only through a report and audited; scam controls (fee phrases,
  UPI/OTP patterns, no links from new accounts); restricted mode on minor reports + no-minors job attestation; admin
  invariants (zone minimum ≥ 5, exact above band, promotion spacing ≥ 8, protected words required for auto-fix);
  video default 180 s and only a super admin may raise it above 180 with a reason (audited); account-takeover hardening
  for Pakka and above. All 46 SR ids are mapped in spec 23 § 14a.
- **Our defaults inside the rulings (admin can change, founder to confirm):** Bada and Master promotions always need a
  staff confirmation (follows SR-8); SR-1's "unverified members see only their own profile" is not adopted because it
  contradicts "open to all from day one"; settings defaults come from the later admin settings page (photos 6, 20
  posts a day, promotion 1 per 12, exact zone count from 20, GPS 100 m), not the older prototype values; Discover ranks
  by helpful and best answers (followers weigh 0 there, they count only for levels); zones are a pure-TypeScript hex
  grid (no H3 dependency); no new npm dependency for SigV4, LLM calls or parsers.
- **Spec 07 change:** `/partners/apply/mechanic` becomes the Ustaad join; seller and workshop applications unchanged;
  old mechanic applications are mapped by a script into invites (never a silent membership, because the required
  consent is the member's own).

## 2026-11-26 - Ustaad smart correction as built (task F1)

- **Provider off by default:** `SMART_CORRECTION_PROVIDER=none` unless set; the assistant's `ANTHROPIC_API_KEY` does
  not switch smart correction on (member text leaves the server only after Q-U3 is answered and the provider is named).
  Default model for `anthropic`: `claude-haiku-5-5` (env `SMART_CORRECTION_MODEL`). Plain `fetch`, no SDK (spec 23 § 11
  ruling, over the claude-api skill's SDK default).
- **LLM only with the `ustaad_correction` consent**; otherwise the word list.
- **Length rule floor:** 12 characters of change are always allowed (short-text expansions).
- **Fail-closed numeral gate** (security review, four rounds): the text stays on our server when 8 or more numerals
  remain after masking and a small allowlist of mechanic tokens, counted over the whole text; any non-ASCII,
  non-Devanagari numeral or mixed digit scripts also keep it off the LLM. Details spec 23 § 11.1.

## 2026-11-26 - Ustaad Network workstream A (foundations): staff preview, settings registry, media pipeline, policies

- **Staff preview switch (founder 2026-11-26):** setting `ustaad.access` = `off | staff_preview | open`, default
  `staff_preview`, global, edited in Admin → Settings (API mode, `ustaad:settings`, compare-and-set, `audit_log`,
  `admin_ustaad_access_changed` event). API: every `/v1/ustaad/*` path passes `ustaadGate` first; anyone it refuses gets
  exactly the generic unknown-path 404 (signed out, customers, broken tokens, staff without the two-step staff session),
  before validation or rate limits (no oracle); only `open` answers 401 to signed-out callers. Staff = a staff grant in
  a staff session. Staff may join during the preview (to test). `off` hides it from staff too. Public
  `GET /v1/ustaad-access` tells the website the mode (not secret: the network is announced on /partners). Web: `off` →
  a real 404; otherwise the client gate renders the site's not-found view to those refused (status 200, because the
  web has no server session; the shell carries no member data; the API is the boundary). `ustaad.general.enabled`
  stays as a separate switch (off hides the network from members; staff keep the preview).
- **Ustaad settings registry:** `USTAAD_SETTINGS` (`packages/shared/src/ustaad/settings.ts`, int/boolean/enum, ~140
  keys, all global) stored in the existing `settings` table under `ustaad.*`, but **not** in `OPERATIONAL_SETTINGS`
  (deviation from spec 23 § 6.8: the existing Admin → Settings screen would list every key). Saves check type →
  invariants (SR-40; locked floors return `SETTING_INVARIANT`, weight sums `SETTING_RELATION`) → range. Routes
  `GET|PUT /v1/admin/ustaad/settings[/{key}]`; G1 builds the screen.
- **Consents:** the ten Ustaad purposes (`USTAAD_CONSENT_PURPOSES`; the plan said 8, the spec lists 10 — the spec wins)
  are a separate list from `PRIVACY_PURPOSES` so customers never see network consents on Account → Privacy; the
  `consents` CHECK accepts both.
- **`isStaffGrant` fix:** a system role now says itself whether it is staff (`ROLES[role].staff`); the `mechanic` grant
  (scope self, no shop/workshop) is no longer treated as staff (it would have been withheld from normal sessions and
  made every member look like staff on the web). Custom roles keep the old rule.
- **Media pipeline v1 (security reviews of this branch, 2026-11-26):** verify a private copy (the upload is copied to a
  key nobody was given, the upload key deleted, then size, type, sha256 against the declaration, magic bytes and the
  container are checked on that copy and only it is promoted); container **allowlists that fail closed** (MP4 top
  level only ftyp/moov/mdat/free/skip/wide; inside moov only the standard track tree; fragmented MP4 refused; WebM
  only SeekHead/Info/Tracks/Cluster/Cues/Void, no Title; Ogg only the ENCODER comment); any extra metadata (location,
  XMP, tags) refuses the file with the friendly `MEDIA_LOCATION` message ("record it in the app"). **Server-side
  remux/strip is the v2 step** (ADR), together with transcoding (SR-13/14). MediaRecorder WebM without a Duration is
  measured from its last block. Supabase signed upload URLs live 2 hours (fixed by Supabase) and do not bind size or
  type: the 10-minute window, the bucket limits and the private-copy checks enforce them; no resumable upload on
  Supabase yet (one PUT up to `SUPABASE_MAX_UPLOAD_MB`, 50 on the free plan).
- **Media reads deny by default:** a member reads media they own, or media attached to a host they may see (visible
  post or unexpired story, comment on a live post or answer, question, answer whose question is not removed, their own
  message thread, a profile photo, a job application for applicant and employer, learning, tutorial, link preview),
  with no block between the viewer and the owner or the host's author. A new host type must be added there.
- **Leave/rejoin keeps the moderation standing:** the status before leaving comes back on rejoin (restricted stays
  restricted); restricted mode, perks freeze and a revoked verification are kept; banned members can neither leave
  nor rejoin.
- **Promotion internal targets:** one strict path rule (`isSafeInternalPath`) in shared, mirrored by the DB CHECK.
- **Policies:** privacy notice and terms carry the Ustaad Network sections (en + hi, "Last updated: 26 November 2026");
  `/terms` becomes admin-editable (`policy.terms`); the grievance officer card shows "To be announced" + the support
  line and support@mechdost.com until Admin → Company details are filled (Q-U4). No LLM provider is named (Q-U3); no
  adult self-declaration line (Q-UC1).
- **No device spike:** the plan's "2 GB Android" re-encode spike was not run (no device). Conservative client caps
  stand meanwhile: 150 MB hard cap, Supabase 50 MB per file, 3 videos a day, 10 GB network budget; the recorder
  (workstreams C/D) must write WebM from MediaRecorder and show sizes before upload.

## 2026-11-26 - Ustaad admin settings: one batch save, locked items refused as invariants (task G1)

- **Batch save.** `PATCH /v1/admin/ustaad/settings` takes every changed key with its version and an optional video
  reason code; one transaction under one advisory lock checks the invariants on the merged set once (so linked keys,
  the two weight groups and `zones.hide_below` / `zones.exact_from`, can move together), then the ranges, then a
  compare-and-set per key: any stale version saves nothing (409 `STALE_SETTING`). Workstream A's single-key
  `PUT /admin/ustaad/settings/{key}` stays on the same router and goes through the same function. Spec 23 § 8 said
  `PUT` for the screen; corrected to this pair.
- **The video rule is not sticky.** A video length above 180 s needs a super admin and a reason code only in the
  save that changes it (`ustaadSettingInvariant(..., { changedKeys })`); later saves of other keys are not blocked.
- **Locked items are not settings.** Staff final approval, the Sponsored label and the distance bands are never
  stored; a save naming one, or a promotion body carrying `label`, answers 422 `SETTING_INVARIANT` (AT-LEVEL-2,
  AT-PROMO-1), not 400. Bada and Master level rules without the staff review, "other" report reason off, and the last
  active protected word off while correction is automatic are refused the same way.
- **Permissions:** read `ustaad:settings` or `ustaad:read` (super admin, community manager, ops); write
  `ustaad:settings`; promotions `ustaad:promotions` (marketing, super admin). The guard owns only this router's
  paths under `/admin/ustaad/` (one middleware, so the 300/min staff limit counts once and the verification and
  moderation routers of B and F keep their own guards). Never behind `ustaad.access`.
- **Promotion moves** (no machine existed): draft ⇄ scheduled, draft/scheduled/live → ended; `live` only by the
  schedule. Content edits only while draft or scheduled.
- **Messages:** `ClientMessages` accepts a part of a namespace (`ustaad.admin`, `ustaad.adminAccess`) so the admin
  frame does not ship the whole network namespace.
- **No new colours, fonts, radii or dependencies;** the screen reuses the admin header, card, badge, table, the
  settings save bar pattern and `ConfirmDialog`.

## 2026-11-26 - Ustaad Network workstream B (identity): storage choices and review fixes

- **Level reviews** for Bada and Master use `ustaad_verifications` (`requested_level` bada/master, status `in_review`):
  one open row per member already enforced, staff decide through the same queue and audit. No new table.
- **Ring flags** are `ustaad_follows.counted = false` plus a `ring_flagged` `ustaad_events` row (reversible by staff).
- **Same garage** = the same confirmed `workshop_id` (set when a MechDost workshop owner confirms); no fuzzy match on
  garage names.
- **Revoked vouches** keep counting for the monthly cap and the reciprocity check (security review); a revoke that
  breaks the evidence of a request in review is flagged for staff (`evidence_withdrawn`), not moved back.
- **Attestations** only from `approved` workshops; never by the member for themselves (`SELF_ATTESTATION`).
- **Old mechanic applications:** mapped to `ustaad_application_links` only; `partner_applications` rows are not
  changed (their status list has no `closed`); the join accepts `fromApplication` only when the phone hash matches.
- **Badge rules** use G1's admin DTO shape (`count`), one shape for the admin and the engine.
- **Coin guard (done 2026-11-26):** level-rule create/edit refuses `coin_multiplier_bp` above 10000 with 422
  `COIN_GUARD_REQUIRED` while PENDING #19 is open (spec 23 § 9.2, spec 20).
- **Apply as a mechanic follows `ustaad.access` (lead 2026-11-26):** only when it is `open` does
  `/partners/apply/mechanic` render the Ustaad join and `POST /partner-applications` answer 410 `MOVED_TO_USTAAD` for a
  mechanic body; during `off` and `staff_preview` the old mechanic application is unchanged and never mentions the
  network.

## 2026-11-26 - Ustaad Q&A and Learn as built (task C, API part)

- Ustaad public codes use RFC 4648 base32 (`ustaadPublicCode`), matching the A schema CHECKs; marketplace codes stay
  Crockford. A voice-only question stores the title `…` and views return `title: null` (the column stays NOT NULL).
- The best-answer weekly cap is counted from `ustaad_events` (`best_chosen` by the asker in the last 7 days), so no
  extra counter table is needed.
- Learn self-marks count per IST day; a hosted video completes at ≥ 80 % (spec 23 § 9.2). Details in spec 23 § 21b.

## 2026-11-26 - Ustaad C + E web screens (as built, spec 23 § 21c)

- Pin my garage lives at `/ustaad/me/location` (beside its API, as the lead's brief named it); spec 23 § 5 said
  `/ustaad/pin`, which now redirects, and Home links to the new path.
- One client seam for the network's screens: real sign-in builds call the API; the browser demo (staff preview without
  an API) shows labelled sample data kept in memory only (same rule as other browser-only demo features).
- Smart correction in the ask composer runs on "More details" (the body), so `bodyOriginal` stays the body's original
  as the DTO defines it; the one-line title is sent as typed.
- Learn's data saver is a per-phone convenience (`localStorage`, on by default) until B mounts member choices.
- No new colours: zone shades are accent tints, the safety note uses the error tokens, the anti-scam banner the warning
  tokens.
- **Permissions-Policy `microphone=(self)`** (was `microphone=()`, which blocked every voice note on our own pages; found
  by the fake-microphone e2e). Our origin only; third-party frames still get no microphone. `camera=()` stays (photos
  use the file picker, which the policy does not cover).
- Every C + E screen sits behind a membership gate on the web too: no membership → one "join" card (the API answers 404
  to non-members, so the screens would otherwise say "not available").

## 2026-11-26 — Ustaad workstream E (local): build rulings

- Distance noise is ± 25 % of the true distance, seeded per pair by HMAC-SHA256 of the sorted member ids; band codes
  only (SR-29). Zone complementary suppression hides the next-smallest visible cell while hidden cells hold 1–4
  members, and rounds the total to 5 (SR-31).
- A pin with no city centre set is checked against the city's PIN code centres (within 15 km); no centre at all →
  refused (fail closed).
- Job codes use RFC 4648 base32 to satisfy the existing `ustaad_jobs_code_format` CHECK; the lead may instead align
  the CHECK with Crockford `publicCode` at merge.
- The `jobs.enabled` kill switch hides every job surface (404) but never blocks an applicant's withdraw.

## 2026-11-26 - Ustaad workstream B round 3 (identity): names, profile, SR-2, owner link, jobs, voucher trust

- **Look-alike names without a dependency:** a curated subset of the UTS #39 confusables (Cyrillic, Greek, Latin
  letters that do not decompose, `0`/`1`, `rn`) plus NFKC, case fold, accent and nukta removal. Short reserved words
  match whole words only ("Badmin Singh" is fine), reserved words of 6+ characters match anywhere. A staff member's
  own full name is reserved for everyone else (whole name only). "Ustaad" alone is not reserved.
- **SR-2 triggers** are the signals we have: a changed phone or email in the verified token (`ensureUser`) and an
  announced password change (counted from the change time). The freeze only ever extends. No device signal (Q-UB1).
- **Owner link:** issued by staff, never shown to the member (otherwise the member could confirm themselves); the
  token is 64 hex characters so log and Sentry scrubbing removes it; GET never consumes it, POST does (conditional
  UPDATE). Public paths are `/v1/ustaad-attest/{token}` and `/ustaad-attest/[token]` (not under `/ustaad/*`: the
  member gate and the `/ustaad` shell would hide them from a signed-out owner). The owner's browser position stands
  in for the SR-6 photo pin; only the distance is stored, and only when the member allowed "use pin for verification".
- **Evidence retention:** owner phone and GSTIN/Udyam are cleared after `verify.evidence_retention_days`; the keyed
  blind-index hash stays for the per-quarter cap.
- **Counters:** reconcile is one `UPDATE … FROM (aggregate)` and leaves `posts` to workstream D; 30-day best answers
  come from `best_chosen` events; qualified followers are stored on the counters row.
- **Badges:** a badge staff revoked is never awarded again by the job; a "tag" for tag rules is the question's work or
  vehicle code.
- **Voucher trust (lead, security review):** only a `verified` and `active` member may vouch (`VOUCH_NOT_TRUSTED`); when
  a voucher's verification is revoked (or F bans them), their open vouch requests expire, given vouches are revoked
  with `voucher_untrusted`, and a verified vouchee left without enough evidence goes back to staff as a new
  `in_review` re-check row; staff then keep or revoke.
- **Worker:** these jobs run in the existing hourly worker timer (no pg-boss queue for Ustaad yet); every step is
  idempotent.
- **Owner link hardening (lead, security review 2026-11-26):** the distance check is never revealed to the public
  caller (every confirmation answers "received"; a failure is recorded for staff and the link closes after
  `verify.attest_distance_tries`, default 2, changed to 1 by the lead ruling below); the quarter cap counts per owner phone **and** per GSTIN/Udyam (keyed
  hash kept after the evidence purge) under transaction advisory locks, and the workshop-portal confirm locks per
  workshop. Residual: until the link closes, a re-opened page still loads after one failed try (the honest owner sees
  "received" and has no reason to retry); staff see every attempt.

## 2026-11-26 — Claude key for Ustaad smart correction; customer assistant off; cost first

- Founder gave an Anthropic key for Ustaad smart correction (Q-U3): `SMART_CORRECTION_PROVIDER=anthropic`, `SMART_CORRECTION_MODEL=claude-haiku-5-5` (cheapest model; only members who gave the smart-correction consent, PII-masked).
- Founder: "the customer ai assistant chat u can turn it off for now" and "make sure u keep the cost optimized". The key alone no longer switches the assistant on: new `ASSISTANT_ENABLED` (default `false`) must be `true` too (`apps/api/src/config.ts`, test `apps/api/test/assistant-switch.test.ts`). When it is turned back on, set `ASSISTANT_MODEL` to a Haiku model.
- The key lives in the local `.env` and the server `/opt/mechdost/.env` only (runtime is the server, not GitHub). The founder pasted it in chat; rotating it is advised.

## 2026-11-26 - Ustaad moderation F2 / compliance F3 as built

Spec 23 § 21f. Rulings made while building (lead brief + security review of the branch):

- **Migration 0096** adds the 36 h removal-grievance clock, the `auto_safety` report source, the
  `ncii_impersonation` reason (2 h), the `safety_block` media reject reason and `ustaad_members.restricted_until`.
  Reason: A's CHECKs had no code for these duties; papering over them in code would break the analytics codes.
- **Appeal outcome names:** `upheld` = the decision stands, `overturned` = reversed (spec § 7.6 updated).
- **Pre-moderation scope:** media posts, stories and comments only; voice notes on questions and answers are never
  pre-moderated (verification is never a wall, founder ruling).
- **Blocks vs holds:** only what the author can fix is blocked (phone in public text, plates, links from new accounts,
  denied domains); every other signal holds silently (no filter oracle).
- **Security review fixes (2026-11-26):** sanctions never shorten or date a stronger one; an overturned appeal lifts
  only its own sanction and recomputes the status, never a POCSO freeze; legal removals are reversed only with
  `ustaad:takedown` and never while on legal hold; a later legal hold covers already-archived media and the purge skips
  media of held rows; an NCII complaint hides content at once only from a qualified reporter, and dismissed NCII
  reports count toward the false-report strike.
- **Staff route prefix** `/v1/admin/ustaad/moderation/*` (own guard, own rate-limit count), so G1's settings router and
  G2's console never share a guard.
- **Community Rules** are a policy page `policy.community_rules` at `/policies/community-rules`, admin-editable like
  `/terms`; the quarterly reminder links there.

## 2026-11-26 — Ustaad workstream D part 1 (feed): build rulings

- **Tags are optional on a post.** The spec's "≥ 1 curated" is read as "every tag is curated" (members cannot create
  tags; unknown text is refused). No migration seeds tags yet, so a mandatory tag would block all posting; the
  composer suggests one from the vehicle. Queued as Q-U-D1 (default: optional).
- **One media object, one place.** Media attached to a post, comment, question, answer or message cannot be attached
  again (`USTAAD_MEDIA_INVALID`), so the story purge can never delete a normal post's file.
- **Restricted authors' content leaves every surface** for others (status ≠ `active` or `restricted_mode` ≠ `none`);
  they still see their own. Restricted members read, save and unsave, but cannot post, comment, like, vote, follow
  tags or share (C's `assertUstaadMemberCanWrite`).
- **Share teaser tokens are stateless** (HMAC-SHA256 of the post id with the new `USTAAD_SHARE_SECRET`, no table);
  the teaser re-reads the post on every open (removed → 404) and is mounted before the gate, answering only while
  `ustaad.access = open`.
- **For you snapshot store** behind `FeedSnapshotStore` (Upstash when configured, else per-instance memory); a
  cursor whose snapshot is gone answers 410 `USTAAD_FEED_EXPIRED` and the app reloads page 1. Following, Saved and
  tag pages use plain keyset cursors.
- **Notices:** `ustaad.reply` and `ustaad.likes_digest` are deduplicated per post per IST day (first event of the day;
  the digest count is the total at that moment). A real daily digest job is a next step. The `ustaad.reply` link now
  opens `/ustaad/p/{postId}` when the post id is given.
- **Link previews in the API process for v1** with the full SSRF rule set (pinned connection, every address checked,
  3 redirects, 3 s, 512 KB); the separate worker process and the og:image pipeline are next steps. A failed or
  blocked fetch is stored and never shown; the post never waits for it.
- **Post views are not counted yet**: the feed's helpful term uses max(views, likes + saves) as n (story views are
  counted). New server event `ustaad_comment_posted`.
- **Screen the original** (lead security review): posts, comments and story captions send every readable text,
  including the client's pre-correction original, to `screenUstaadContent` (`ustaadScreenText`); the original is
  stored only when a correction was used (`ustaadStoredOriginal`).

## 2026-11-26 - Ustaad workstream D2 (graph, messages, Discover, promotions): build rulings

- **Promotion CRUD is G1's** (`/admin/ustaad/promotions`, `ustaad:promotions`, audited in `repo/ustaad/admin.ts`);
  D2 builds only the serve side. No redirect endpoint: a click answers the internal path and the client navigates, so
  nothing can become an open redirect; every served link is built on the server and re-checked by `isSafeInternalPath`.
- **Connections keep A's full unique pair index** (one row per pair, stronger than "one pending per pair"); re-asking
  is a conditional UPDATE. Crossed requests become a connection. A requester waits `limits.connect_cooldown_days`
  (default 7) after a decline or withdraw; the member who declined may ask at once.
- **Daily caps are one conditional upsert** on `ustaad_daily_counters` (security review 2026-11-26: count-then-insert
  let parallel follows pass the cap). Caps count actions, not current rows: unfollowing does not give a follow back.
- **"Account younger than 7 days" means time on the network** (`ustaad_members.joined_at`), not the MechDost account.
- **A request is masked, not refused, for phone/email/UPI;** a link in a request is refused (AT-DM-1). After the
  receiver accepts, members may share their own number; scam signals still hold any message.
- **Unblock restores the thread's earlier status** (`blocked_from`), never `open` for a request.
- **Discover "Top this week"** is a Discover section built on read-only post queries; § 9.5's "no trending tab" is about
  the feed. Queued as Q-U-D2a (default: keep it in Discover only).
- **`USTAAD_LOCATION_SECRET`** (config, `.env.example`) feeds E's distance bands; unset = no bands in Discover.
- Migration `0097_ustaad_social` (not applied); numbering left to the lead (D1 0095, F2 0096).

## 2026-11-26 — Lead ruling: the owner attest link closes after any confirmation attempt

- B round 3 left a residual: a passed check closed the link but a failed one kept it open, so reopening the page told
  the two apart (a location oracle). Ruling: `verify.attest_distance_tries` default **1** — any confirmation closes the
  link; a failed distance check leaves the attestation for staff, who may issue a new link. Admin can raise it (1–5)
  accepting the oracle. Tests: `packages/db/test/ustaad-identity-jobs.test.ts` (single and parallel attempts).

## 2026-11-26 - Ustaad feed web screens (workstream D web): build rulings

- **Profile route is `/ustaad/u/[handle]`** (brief), not `/ustaad/m/[handle]` (spec 23 § 5 updated). The D2 API had
  no read by handle, so two thin member-guarded reads were added: `GET /ustaad/profiles/{handle}` and
  `GET /ustaad/members/{memberId}/posts` (compose `ustaadVisibleMember`, `ustaadMemberCard`, `ustaadRelationship` and
  the feed visibility rule; 404 for left, banned, restricted or blocked; no phone, garage or location).
- **The share teaser stays at `/ustaad/s/[token]`** (the path D1 returns) and renders without the network gate and
  shell through a client switch in the layout, rather than moving every `/ustaad` page into a route group (other
  workstreams add pages there in parallel). Its token is redacted like the other bearer links (analytics + Caddy).
- **Native `<dialog>` sheets and CSS scroll-snap gallery, no new dependency** (no `components.json`; vaul / embla would
  add weight to a 150 KB feed budget). One sheet at a time; a step inside a sheet replaces its content.
- **Low data:** a picture's signed URL is asked for only when its box nears the screen; video, voice and PDF load only
  on tap; the comments sheet, post menu and story viewer are `next/dynamic` imports.
- **Hide on other people's posts is screen-only** until a per-member hide exists (Q-U-DW2); videos over 16 MB wait for
  the resumable upload client (Q-U-DW1); the feed shows at most one promotion, after the third card (Q-U-DW4).
- **Scope split (lead):** messages, network and Discover screens are another agent's; this pass links to them.

## 2026-11-26 - Ustaad messages, My network and Discover web screens (D2 web, spec 23 § 21g)

- **Own seam, no shared social client:** `apps/web/src/lib/ustaad/messages-api.ts` (API or the labelled demo in
  `demo/ustaad-messages.ts`); uploads and signed URLs reuse `client.ts`. The web app has no zod dependency, so the
  small write answers (`{ messageId, pending }`, `{ status }`, …) are checked by hand-written guards; list answers use
  the shared DTOs.
- **`?to=<handle>` resolves through the typed Discover search** (exact handle only) because no handle route exists;
  it is city-scoped and spends the daily profile budget. Queued as **Q-U-DM1** (default meanwhile: this workaround; a
  `GET /ustaad/members/by-handle/{handle}` route replaces it in one function).
- **No numbers in limit copy:** the account-age rule, the daily caps and the connect cooldown are admin settings the
  member API does not expose, so the copy says "a few days" / "today's limit" instead of hard-coding 7 or 20 (hard
  rule 8).
- **Report from a conversation targets the other member's latest message** (falls back to the member), so staff can
  open the thread through that report (SR-38).
- **Profile links use `/ustaad/u/<handle>`** (the profile route being built in parallel); § 5's `/ustaad/m/[handle]`
  row is left for that agent to update.

## 2026-11-26 - Ustaad G2 community manager console: build rulings

- **Keep runs the publish side effects once**, from one module (`repo/ustaad/publish.ts`) that the writers and
  moderation both use; an item that already went out (created visible, or released before) is only made visible
  again. Keep also releases held messages (no separate release route).
- **Staff media view** is moderators only (`ustaad:moderate`, never `ustaad:read`), per report item, audited per view
  before signing (120 s, no-store); evidence-vault, quarantine and legal-hold files are refused (two-person ops step).
- **Member sanctions from the console go through a staff report** (new report source `staff`, migration 0100) so the
  queue's decision path, four-eyes, strikes, notices and audit apply unchanged.
- **Unban is four-eyes** (lead security review): long or permanent bans need a proposal and a different confirmer;
  anyone who proposed, confirmed or decided a lifted sanction is refused; strikes of the lifted sanctions are
  overturned and the status recomputed from what still stands; never a child-safety freeze.
- **Own audit trail instead of `audit:read`** for community managers (`GET /admin/ustaad/my-actions`); G1's audit link
  shows only with `ustaad:settings`.
- **One switcher**: the console's Community group and G1's settings group share the `/admin/ustaad` switcher
  (`?section=` for the console, `?sec=` kept for settings); no new colours, fonts or radii (admin tokens).
- **Accessibility specialists** (aria, keyboard, forms, live regions) ran as one batch; serious and moderate findings
  fixed in the console; the shared `LoadState` live-region pattern is an admin-wide follow-up.

## 2026-11-26 — Founder: build shopping personalisation phases 2–4; replace the old Vehicle type dropdown

- "yeah go ahead with phase 2 … and build all 2,3,4 aswell": phases 2 (recently viewed + Back keeps your place),
  3 (Similar options + Goes well with) and 4 (Your savings) of
  `docs/superpowers/specs/2026-11-25-shopping-personalisation-design.md` are approved as written there (honest
  savings: delivered orders only, vs the maker's printed MRP, per component, reversed on refund; personal data only
  with the personalisation consent).
- "yes we can replace the old vehicle type drop down": the shop's 2W/3W/4W "Vehicle type" select is replaced by the
  "Kind of vehicle" segment chips; saved-vehicle fit moves to segments (2W → two_wheeler, 3W → three_wheeler,
  4W → car_suv) so "fits my vehicle" keeps working. Q-segments answered.
- "fix the test failures": the pre-existing qa-regressions failures (B1 Hindi rejection, theme with full storage,
  QA 13 free-delivery line) are fixed at their root cause.

## 2026-11-26 — Vehicle type select retired (as built); qa-regressions root causes

- **Shop (founder ruling above, Q-segments):** the 2W/3W/4W select, its `?vehicle=` URL state and click ids
  `shop_vehicle_<type>` are gone from the web; the "Kind of vehicle" chips are the only vehicle filter. Old
  `/shop?vehicle=2W|3W|4W` links are sent on (page-level `permanentRedirect`: HTTP 200 + meta refresh + client replace, not an HTTP 308) to `?segment=two_wheeler|three_wheeler|car_suv` (merged with chosen
  segments, other parameters kept). The catalogue API keeps `?vehicle=` for other clients. Spec 02 "Vehicle type select
  retired". **Correction to the ruling's wording:** "fits my vehicle" never used the select (the per-size fit matches the
  saved vehicle's type, make and model against each size's fitment), so nothing had to move; results under a chip
  differ slightly from the old type filter because the category decides first (a CV battery tagged 4W is truck & bus).
- **qa-regressions (five failures, three causes):** (1) B1 desktop + mobile — the test asserted the Hindi rejection
  sentence that named "a nearby shop", reworded by the 2026-11-22 ruling "customers never see the shop" (8559dfec):
  test re-pointed to the current sentence, every assertion kept. (2) Theme with full storage (desktop; mobile skips by
  design) — **product bug:** "light by default" (3b54a77c, 2026-11-23) made the pre-paint guard's MutationObserver
  re-apply "saved or light" on every change, so a dark choice that could not be saved was reverted at once; the
  observer now restores only a missing or invalid `data-theme` (unit test). (3) QA 13 desktop + mobile — the test
  expected the city free-delivery amount at a demo checkout, removed on purpose by Q196 (2026-11-16, 69f077f0): test
  re-pointed to the ruling (neutral delivery line shown while a fee is charged, no city amount).

## 2026-11-26 — Admin Ustaad lists at 320 / 768 px and in Hindi (state audit API-ADM-USTAAD)

- **Root cause of the sideways page (320 px, 12 px, later 43 px):** not the tables themselves — `AdminTable` already
  scrolls inside its own box — but the `.sr-only` text inside them (the "Actions" column header and the row-action
  names). `.sr-only` is `position: absolute`; with no positioned ancestor its containing block is the page, so the
  scroll box did not clip it and the page widened. **Fix:** `AdminTable` and `ScrollRegion` are `relative` (one class,
  every admin table and scroll region benefits). Kept the existing pattern (a wide table scrolls inside its named,
  focusable box; design-system § Tables) instead of a card layout: the tables specialist confirmed it meets 1.4.10;
  a stacked/card layout under 640 px stays a possible product improvement (not built).
- **Hindi (rule 10):** row actions were read with the English column (`titleEn`, `nameEn`, `labelEn`) — "batteries",
  "Spam", "Something else" on /hi. Rows now speak their Hindi text on /hi; a name staff typed in one language only
  (word-list phrases, hashtag slugs, an English fallback) is wrapped as user content around the name only
  (`splitAroundName` keeps each language's word order). Edit buttons moved from `aria-label` to visible "Edit" +
  screen-reader name (label-in-name kept). No allowlist widened, no fixture rewritten.
- **Accessibility review (aria, keyboard, tables, i18n specialists, 2026-11-26):** no critical or serious finding;
  applied the i18n one (English fallback marked as user content). Open, pre-existing, minor: `position` is the row
  header in the tutorial-card and coach-mark tables; the merged-into note sits in the row header; no table
  `<caption>`; the segment chip row has no top padding for focus rings; Latin user content has no `lang` (left
  unset on purpose: it may be Hinglish).

## 2026-11-26 — "Your savings" (personalisation phase 4) as built

- **Missing snapshots added, no back-fill from live data:** order lines had no MRP and orders no waived-delivery
  figure, so migration 0101 adds `order_items.mrp_paise` and `orders.delivery_waived_paise`, written at checkout.
  Lines placed earlier are "excluded" (counted and shown), never priced from today's MRP (honesty over a bigger
  number). A negotiated bulk-quote delivery is an agreed price, not a waiver (0).
- **Periods count by delivery time:** a refund row carries the order's delivery time, so a refund in a later month
  reduces the month the saving was counted in; no month is ever negative.
- **Refunds reverse in proportion** to refund / order total per component and per line, telescoping (floor of the
  cumulative share), because refunds carry no per-line split.
- **One idempotent writer** (`syncOrderSavings`) on the delivered transition and the refund `afterProcessed` hook,
  advisory lock taken last, inside a savepoint: a savings bug never undoes a delivery or a settled refund (alert in
  `audit_log`). Details: spec 14 "Savings ledger".
- **Consent:** showing a customer the savings on their own orders is part of the service (like order history), so it
  needs no personalisation consent; the monthly recap message is promotional and needs the marketing consent per
  channel (QSV1). The founder line above says "personal data only with the personalisation consent", so this
  reading is queued as QSV3 (default meanwhile: shown without consent). Analytics carry a rupee band only, never the
  amount.
- **Admin control:** `customers.savings_enabled` (default on; off hides every surface, the ledger keeps being
  written so turning it back on shows no gaps) and content keys `savings.order`, `savings.account` (must keep
  `{amount}`, else the default shows) and `savings.cart`, en + hi.
- **Daily price history** starts now (`variant_price_daily`, worker, once per IST day) ahead of the 1 Jan 2027
  E-Commerce amendment; no strike-through "was ₹X" anywhere in this feature.
- **Migration number:** 0101 (latest was 0100; another agent may take 0102+). Not applied; apply before deploying
  code that writes the new columns (checkout inserts `mrp_paise` and `delivery_waived_paise`).

## 2026-11-26 — Shopping personalisation phases 2 and 3 as built (recently viewed, Back keeps your place, suggestions)

Approved by the founder the same day ("build all 2,3,4"); details in
`docs/superpowers/specs/2026-11-25-shopping-personalisation-design.md` § "As built".

- **New consent purpose `personalisation`** (Account → Privacy, opt-in, notice `2026-11-26`): only with it does the API
  keep a signed-in customer's recently viewed list (`recently_viewed`, migration 0102); withdrawing deletes the rows at
  once; the data export lists them. Everyone else keeps the list in their browser only. Shared devices: sign-out
  forgets the browser list and its merge mark.
- **"Goes well with" extended, not rebuilt:** the spec 11 rules table takes product triggers, product suggestions and a
  `workshop_fitting` suggestion (one link to the workshop finder). Default pairs seeded by data migration 0103 (by
  slug, idempotent, editable). Migration numbers 0102/0103 because another stream may take 0101 (lead's brief);
  rechain the drizzle snapshot at merge if it does.
- **"Similar options" replaces "More in <category>"** on the product page when it finds a same-size, same-segment
  product of another brand; it never claims fit ("check the fit for your vehicle").
- **Home gains an admin-orderable section `recent`** (after "Shop by vehicle"); shown only from 2 products.
- **Performance:** every personal piece (list, storage, sync, tracker, Back restore) is a lazy chunk or server-rendered;
  pages import only `RecentlyViewedLazy` (guard `apps/web/test/personalisation.test.ts`).
- **Measurement:** `reco_impression` / `reco_click` per surface and algorithm; add-to-cart and orders are joined to the
  click by session and slug (`recoFunnel`), no order/cart table change (phase 4 owns those). The funnel endpoint is
  all-city staff only (security review 2026-11-26: browser events carry no city).

## 2026-11-26 — Usage & free-limit monitoring (founder: "list the storage and stuff … give me warnings when we are about to exceed the free limits")

Approved plan: a daily check, alerts at 70 % and 90 %, an admin page. Build rulings:

- **Own tables, not the `settings` registry:** limits per metric (`usage_limits`) and one row of alert settings
  (`usage_alert_config`: thresholds, up to 10 recipients, email language) are edited only on Admin → Usage & limits,
  versioned and audited (hard rule 8). `settings` holds only ints and booleans and renders on Admin → Settings.
- **Defaults are the published free plans (checked 2026-11-26):** R2 10 GB, 1M Class A and 10M Class B a month;
  Supabase 500 MB database and 1 GB storage (we stay on the free plan, line "Supabase plan" above); Resend 3,000 a
  month and 100 a day; disk and memory = the measured total. Decimal units (1 GB = 10^9). Sources in
  `docs/runbooks/monitoring.md`.
- **Estimated vs exact:** R2 Class A/B and email counts are MechDost's own (a counting wrapper around the R2 media host,
  flushed every minute with `count + n`; sent rows of the email outbox) and labelled "estimated"; a presigned URL
  counts as one operation whether used or not, so the estimate errs high. `CLOUDFLARE_ANALYTICS_TOKEN` (optional)
  switches R2 operations to Cloudflare's GraphQL numbers. Upstash and Resend's own counters are not read (other keys
  needed).
- **Access:** read and Check now = all-cities `settings:read` (super admin, operations manager); edit = `settings:write`
  (super admin). City manager 404 as on Admin → Errors (the founder's brief said "others 403": the 404 is the existing
  platform-wide convention; Q-USAGE-2).
- **Alert rule:** one bell notice + one email per metric, level and UTC month; crossing both thresholds sends only
  critical; a warning after the month's critical sends nothing; a failed provider stores nothing and alerts nothing.
  Memory alerts are off by default (a moment's reading). No recovery note (optional in the brief; later).
- **Daily schedule:** the worker checks hourly and runs when the last daily check is older than 23 h (a deploy restart
  never skips a day); measuring is outside any transaction; storing + alerting is one short transaction under an
  advisory lock.
- **Migration 0103** (`0104_usage_monitoring`, hand-numbered: 0101–0102 are reserved for other streams). Six tables,
  the notice entity type `platform` (CHECK swapped NOT VALID then validated) and the partial index
  `outbox_email_sent_idx`. **Apply order:** 0101 and 0102 must be applied before 0103 or carry an earlier journal
  `when` (L106); the 0103 entry's `when` is 1795701392744.
- **New optional env:** `CLOUDFLARE_ANALYTICS_TOKEN`, `USAGE_DISK_PATH` (default `/`). `pnpm usage:check` prints only;
  `--record` stores and alerts.

## 2026-11-26 — Lead: migration numbering after the parallel merges

- Three branches wrote migrations at once: savings `0101_shopping_savings`, personalisation `0102_personalisation_p23`
  - `0103_personalisation_default_pairs`, usage `0103_usage_monitoring`. Usage renamed to `0104_usage_monitoring`
    (never applied anywhere). Journal `when` values re-stamped strictly increasing (0101 < 0102 < 0103 < 0104) — the
    migrator skips a migration whose `when` is older than the last applied one (L106). Snapshots rechained
    0101 → 0102 → 0103 → 0104 with each branch's tables carried forward (no table overlap); `drizzle-kit check` clean
    and `generate` reports no schema changes.

## 2026-11-26 — Delivery agents (Q217): design approved

Design `docs/superpowers/specs/2026-11-26-delivery-agents-design.md`, research `docs/research/delivery-agents.md`.
Founder: agents deliver by default, shops may opt in to self-delivery (admin approves), apply + admin invite by email
and WhatsApp, PAN + licence + RC (no Aadhaar), vehicle type, photo at pickup and delivery, masked calling later; money,
pay, COD and dispatch mode decided later. Lead's calls (in the design): admin-assigns dispatch, COD stays with the shop,
per-order mode, documents after sign-in, per-city switch off by default, load by total weight, failed-delivery refund
rule (founder accepted). Q217 answered.

## 2026-11-26 — Founder: manual payouts, COD by approval, mechanics-first focus

- Delivery agent payouts are **manual** for now (staff record each payment; agent sees history); automatic later.
- **Cash on delivery only on request**: available to customers the admin approves, or to verified Ustaad mechanics —
  not to everyone; admin-configurable (`checkout.cod_eligibility`). Supersedes "COD for every verified customer"
  (spec 03).
- **Positioning:** "our website would target mechanics and workshops a lot more than normal users" — direction
  recorded; founder 2026-11-26: "we will do that later, we keep the design as it is for now" — no design change yet.

## 2026-11-26 — Cash on delivery only on request (founder ruling)

Founder (verbatim): "cash on delivery would be only available on request if the admin approves it for that user or
like only for ustaad mechanics, not availble to everyone (make it admin configurable)". Addendum the same day:
"we wont really give cash on delivery for one piece for normal users bc cash handling would be an issue".

- **Supersedes** "COD for every verified customer within the cap" (spec 03 § Built 2026-11-03). Normal customers (not
  approved, not verified Ustaad members) get **no** cash on delivery, not even for one piece. The cap, the PIN's
  `cod_allowed` and customer blocks still apply on top. Cost if wrong: cheap (one setting per city).
- **Three independent routes, admin settings per city with a global fallback** (Settings → Payments):
  `checkout.cod_everyone` (default **off**; turning it on shows a risk warning), `checkout.cod_approved_customers`
  (default on), `checkout.cod_ustaad_verified` (default on) with `checkout.cod_ustaad_min_level` (0 Naya … 3 Master,
  default 0). Kept as scalar keys in the existing typed registry (int/boolean) instead of one object setting, so the
  settings API, audit, city override and admin screen need no new kind.
- **Cart minimums for eligible customers** (founder addendum): `checkout.cod_min_order_paise` (default 0) on what is
  paid at the door, and `checkout.cod_min_items` (pieces, default 1); both off by default.
- **Ustaad perk** = `verification_state = 'verified'`, `status = 'active'`, `restricted_mode = 'none'`, perks not
  frozen (SR-2), level ≥ the minimum; Chhotu and pending levels never count.
- **Requests** (`cod_requests`, migration 0109): one pending per customer (partial unique index), one approval per
  customer **and city** (partial unique index; an approval is for the city of the PIN asked from, so a city manager
  never grants COD in another city), reason **codes** + optional note, `codRequestMachine` (pending → approved |
  rejected | withdrawn; approved → revoked | expired), CAS on `version`, append-only `cod_request_events`, audit rows,
  analytics events, bell + email (en + hi). Approve takes an optional personal cap (the lower of it and the city cap
  counts) and an end date; an expired approval reads as `expired` and is closed by the next approval. After a reject
  or revoke the customer waits `checkout.cod_request_reapply_days` (default 7, global). 5 requests a day per customer.
- **Permission** `customers:cod_approve` (ops managers and city managers, city-scoped; super admin): another city's
  request is a 404; staff cannot decide their own request. Support agents and finance cannot decide.
- **Server-authoritative**: the quote answers `cod.eligibility` (personal when a bearer is sent; guests get
  `sign_in_required`) next to the old `cod.reason` (kept for older screens); `POST /orders` refuses with 422
  `COD_NOT_ELIGIBLE` (`details.reason`, `canRequest`) and `COD_NOT_ALLOWED` with `below_min_order|below_min_items`.
- **Bulk quote orders are exempt** from eligibility (staff agreed the order; Q-COD-2). **The browser demo** starts with
  "everyone" on because it has no online payment (Q-COD-3). **P0 before going live:** Razorpay live keys (Q-COD-1).

## 2026-11-27 — COD by approval ships as the founder ruled (Razorpay is live)

The COD-by-approval code ships with the founder's policy: `checkout.cod_everyone` OFF (normal customers get no cash
on delivery; approved customers and verified Ustaad mechanics do). **Correction (founder, 2026-11-27
morning):** production runs Razorpay **live** keys (server `.env`: `rzp_live`), so ordinary customers pay online and
there is no payment gap. The overnight "test keys" claim came from older entries (2026-11-14, Q75 and the 2026-11-2x
QA notes saying "Razorpay stays on test keys"), which are superseded: **always check the server key prefix, never
these notes.** The setting stays OFF as ruled.

## 2026-11-27 — QA Turnstile bypass (time-boxed)

Founder ruling R3 (2026-11-27) for the Ustaad QA simulation (`docs/qa/ustaad-simulation-plan-2026-11-27.md` § 2.2):

- **What:** `withQaTurnstileBypass` (`apps/api/src/auth/qa-turnstile-bypass.ts`) wraps the Turnstile verifier; routes
  call `verifyFor({ token, ip, route, subject })`. Only password sign-in and Ustaad join name a subject; guest forms,
  partner applications, support, password reset and the attest page keep plain `verify`.
- **Env (server env file only):** `QA_TURNSTILE_BYPASS_IDS` (≤ 30 keyed HMAC-SHA256 hashes), `QA_TURNSTILE_BYPASS_KEY`
  (≥ 32 chars), `QA_TURNSTILE_BYPASS_UNTIL` (ISO UTC). Off unless all three are set; empty in `.env.example`.
- **Deviations from the plan text (lead brief + advisor):** (1) one list of keyed hashes for user ids **and**
  identifiers (`user:` / `phone:` / `email:` domain-separated) instead of raw user ids — nothing raw in config;
  (2) a window in the **past** means off with a log line rather than a refusal to start, so a restart after the run
  cannot take the API down; malformed or > 12 h ahead still refuses to start; (3) if the audit row cannot be written
  the bypass does not apply (fail closed).
- **Audit:** one `audit_log` row `security.turnstile_bypassed` per use (route, subject kind, user id or 8-hex hash
  prefix, request id); start-up logs `qa_turnstile_bypass_on|off` with counts only.
- **Unchanged:** per-IP and per-identifier limits, lockouts, passwords, staff phone code, permissions.
- **`JoinDto.turnstileToken` is now optional on the wire** (a missing token still fails with 400 `TURNSTILE_FAILED`
  unless the bypass recognises the signed-in account).
- **Removal:** delete the file, unwrap in `server.ts`, drop the three env names (runbook deploy.md § 7.1); revert within
  48 h of the run unless the founder keeps it dormant (Q-SIM-3).

## 2026-11-27 — Ustaad preview testers

Founder ruling (2026-11-27): during `ustaad.access = staff_preview` a named list of non-staff accounts may enter the
network. Built as its own table `ustaad_preview_testers` (migration 0110), not a setting key (the settings registry
only takes int/boolean/enum values and a list needs per-row history) and **never a role grant** (an unknown grant with
no shop or workshop would count as staff in `isStaffGrant`). Super admin only (`ustaad:settings`, reads too: the list
names accounts, masked phone only); reason codes, audited, cap 50; removal keeps the row. Testers pass the access gate
only — no staff preview, no `general.enabled` bypass, no admin power. The web learns tester status by asking the gated
`/v1/ustaad/me` (no new public field). Details: spec 23 "as built".

## 2026-11-26 — Delivery agents: contract (builder's choices within the approved design)

Contract and route table: design doc § "Contract (builder, 2026-11-26)". Where the builder filled a gap or changed a
word of the design:

- **Agent statuses** `onboarding → active ↔ paused → suspended → offboarded` (design: applied|approved|active|…). The
  application keeps its own statuses (`partner_applications`, kind `delivery_agent`); the agent row exists from the
  accepted invite on; `active` = documents verified by admin (the design's "approved + verified"). Offers go only to
  active agents who are online, in a city with `delivery.agents_enabled` on.
- **Retry model:** retry with the **same** agent is `failed → picked_up` (the parcel never left them). Retry with
  **another** agent goes through the shop: `failed → returning`, the shop types the agent's 4-digit **return code**
  (`returned`), the order goes back to `ready_for_pickup` and a new job waits for an agent. Close = the same hand-back,
  then the order ends `returned` with the last failure reason as its reason code and the refund per Lead's call 13
  (`returnRefundKind`). Attempts per sub-order: setting `delivery.max_attempts` (default 2 = one free retry).
- **Contact by stage:** `failed` keeps the customer visible to the agent (admin may send them again), `returning` shows
  the shop only; delivered / returned / cancelled show nothing (Lead's call 6 otherwise unchanged).
- **Documents** are stored in the existing private media host (`media_objects`, private Supabase Storage bucket,
  served only through the API), not R2 (design text); R2 stays Ustaad-only. Numbers encrypted (`*_enc`) with a
  blind index; any 12-digit number refused (Aadhaar).
- **Invites** have their own table (`delivery_agent_invites`): email optional (WhatsApp may be the only channel),
  phone-bound, single use, `delivery.invite_hours` (default 72). Seller invites (`partner_invites`) unchanged.
- **Dispatch mode** is a code list (`DELIVERY_DISPATCH_MODES = ['admin']`), not an admin setting: the settings registry
  holds ints and booleans only (L-USAGE3) and a switch that does nothing would mislead; `broadcast` is added when the
  founder decides.
- **Vehicle loads** are per-city int settings in kg (`delivery.max_load_<vehicle>_kg`; defaults 20/20/300/1000);
  `load_class` (light/heavy/bulky) is the fallback for lines without a variant weight; bike and scooter carry light
  only, three-wheeler light + heavy, goods vehicle all.
- **Permissions:** agent role `delivery_agent` (scope self) holds `deliveries:read|respond|fulfil` plus account and
  ticket basics; staff `delivery_agents:manage`, `delivery_jobs:assign` on ops_manager and city_manager (super_admin
  via ALL). `cityScopeFrom` additionally ignores non-staff grants (defence in depth).
- **Settings screen:** the `delivery.*` settings are listed under Admin → Settings → Partners until the Delivery
  section has its own screen (web agent).

## 2026-11-26 — Delivery agents: founder rulings (dispatch, offer timer, ratings, insurance, uniform)

1. **Dispatch:** admin assigns from suggested agents (confirmed); no broadcast.
2. **Offer timer:** default **15 minutes** (was 5), per-city setting `delivery.offer_timeout_min` (1–60, audited like
   every setting, en + hi label).
3. **Rider ratings: yes.** After a delivered agent job the customer rates the agent 1–5 with optional reason codes
   (`on_time, polite, careful_with_parcel, late, rude, damaged, other` + note for `other`). One rating per job,
   editable for 24 h; the agent row keeps a versioned running sum and count; the dispatch ranking weighs the average by
   `delivery.rank_rating_weight_pct` (default 20 %); staff get one alert when an agent's average drops below
   `delivery.low_rating_alert_x10` (default 35 = 3.5) after `delivery.low_rating_min_count` ratings (default 5).
   Admin sees ratings (never who rated in agent views); the agent sees only their own average and count. Table
   `delivery_ratings`, route `PUT /v1/me/orders/{code}/delivery-rating`, DTOs `DeliveryRatingInput`,
   `CustomerDeliveryBlock.rating/canRate`.
4. **No accident insurance and no uniform or dress requirement** for agents: removed from the "before go-live" list
   (design doc, research §5–6).

## 2026-11-26 — Delivery agents: security review fixes (standing, documents)

Spec 24 § 5. Found in the security review of the delivery repositories; fixed in c7fce3d6 and b44c63db.

- **Every agent job action needs agent status `active`**, checked once in the shared agent lookup that all job actions
  use, not per route.
- **A paused agent may only finish parcels already picked up** (deliver, fail; and see the return code while carrying
  a parcel back). A paused agent gets no new offers and cannot accept or pick up. **Suspended and offboarded agents can
  do nothing**; staff take over.
- **On pause, suspend and offboard:** open offers are withdrawn, accepted (not picked-up) jobs go back to the admin
  queue, and **every job the agent holds** gets an `agent_unavailable` job event and a staff notice
  `staff.delivery_agent_unavailable`. Offboarding removes the `delivery_agent` role grant.
- **Replacing a document** sets it back to `submitted` (unverified), takes the agent offline and withdraws open
  offers. Suggestions and accepts need all three documents verified.
- `cityScopeFrom` ignores known non-staff roles, so an agent grant never becomes a staff city scope.
- WhatsApp invite (builder's call; the codebase study flagged a token in a WhatsApp URL as needing a security ruling):
  the WhatsApp message carries **no token** (lock screens, chat backups); it sends the person to the join page and signing in with the invite's phone finds the open invite. The
  email carries the link. The two WhatsApp templates (`partner_delivery_invite`, `partner_delivery_offer`) are **not
  submitted to Meta** (founder's go-ahead needed, Q-DA1).
- Tests that pin it: `packages/db/test/delivery-agents.test.ts`, block "security review 2026-11-26".

## 2026-11-26 — Delivery agents: pause ruling and manual payouts

- **Pause (lead ruling after the review):** pausing is for a short break or a check, not a punishment, so a paused
  agent may still finish the parcels in hand (deliver, fail, show the return code when carrying a parcel back); the
  held jobs are flagged to staff. Paused agents with an end date resume in the worker.
- **Payouts are manual** (founder 2026-11-26: "payouts would be manual and we can make it automatic later"). Append-only
  table `delivery_agent_payouts` (migration 0106). Staff with `delivery_payouts:manage` (finance, super admin) record a
  payment made outside the app: amount in integer paise, IST period, method `upi|bank_transfer|cash|other`, reference,
  note (required for `other`), idempotency key. Corrections are one reversing row per payment (negative amount, note
  required). Routes: staff list and CSV `/v1/admin/delivery/payouts` and `.csv`, delivered-count helper
  `/v1/admin/delivery/payouts/delivered-count`, the agent's own view `/v1/agent/me/earnings` (no staff notes or names; paths aligned with the web stream 2026-11-27), staff summary `/v1/admin/delivery/payouts/summary`, correction `POST …/payouts/{id}/correct`.
  No rate maths, no transfers, no TDS until the founder sets rates.
- **Refund on return (lead's call 13):** refund source and reason code `delivery_returned`; parts only keeps
  `shipping_paise`. Failed deliveries then close the order as `returned`.
- **Media:** pickup, delivery and failure photos and document photos are `media_objects` with owner kinds
  `delivery_photo` and `agent_document` in the existing private bucket (not R2); staff-only signed URLs at
  `/v1/delivery-photos/{id}/{variant}`.
- **Worker:** offers expire every 30 s (one transaction each; failures logged and skipped).
- **Not built (queued as founder questions):** reroute to another shop after a declined switch; document retention
  purge job (setting `delivery.document_retention_days` only); Meta template submission.

### 2026-11-27 · Delivery payouts: replay scope and reserved keys (security review)

A replayed payout key checks the caller's city scope before returning anything (404 otherwise). A correction loads the
target payment in scope first; one reversal per payment (UNIQUE `reverses_id`) is the idempotency, so a second
correction returns the first one and any client key is ignored. Client payout keys may not start with `rev-`
(422 `RESERVED_KEY`); that prefix is reserved for reversal rows. Tests: `packages/db/test/delivery-payouts.test.ts`.

## 2026-11-27 — Delivery agents: web screens (web stream; spec 24 § Web screens)

- **One seam, one set of screens:** `lib/delivery/types.ts` interfaces with an API client (`api-clients.ts`, loaded
  with `import()`, Zod only there) and a browser-demo client on `demo/delivery-store.ts`. Same pattern as the Ustaad
  messages seam.
- **Demo-only rules:** the browser demo has no payments, so its orders count as prepaid for the delivery mode (Lead's
  call 8 keeps COD with the shop in real builds); agents are switched on in the demo city (real default off, Lead's call
  11); existing demo shops deliver themselves and **Gupta Lubes & Spares** (new login 9000000006) is the agent-mode shop;
  two demo agents (Sunil 9000000005 motorcycle, Deepak 9000000007 three-wheeler) so the role-leak test has a foreign
  job; photos are never stored in the browser (a flag); a demo sub-order is "heavy" above four items.
- **Agent portal** is a layout frame (status strip with the online switch and a Help call, tab bar) with tab pages;
  the job screen is a deep link `/partner/delivery/jobs/{jobId}` in 4 steps; "I'm at the shop / customer" is the
  agent's own tap, kept in session storage. 48 px targets.
- **Photos** are shrunk and re-encoded on the phone (canvas: no EXIF) by `lib/delivery/photo.ts` (a copy of the
  Ustaad step, so delivery pages do not load the Ustaad UI).
- **Invite link path** `/partners/delivery-invite/{token}`; the token is redacted in client analytics and in the
  access log (URI + Referer). `SECRET_ROUTES` in `analytics-path.ts` is now the one list and
  `apps/web/test/caddy-secret-paths.test.ts` fails when the Caddyfile misses one (security review 2026-11-27).
- **Founder rulings applied (2026-11-26):** offer timeout default 15 min (demo; the shared setting default is the
  backend's); rider ratings (customer card after delivery, admin average + count, agent own average only); manual
  payouts (Admin → Delivery → Payouts with reversing corrections and CSV; agent Earnings with payout history); no
  insurance or uniform screens or copy.
- **Admin order card** shows the delivery timeline of an agent-delivered order (dynamic import).
- **State audit:** world `delivery` and auth `agent` / `agentshop` in the harness; rows `DLV-*` in chunk E; the core
  subset limit is 108 (one delivery case).
- Contract gaps G1–G8 for the backend stream are listed in spec 24 § Web screens.

## 2026-11-27 — Token `--color-whatsapp-text` (dark-theme contrast, Ustaad QA simulation)

WhatsApp-green **text on its tint** (the post Share button) was 3.07:1 in dark (`--color-whatsapp` is not redefined
there because the solid button keeps white text on it). New token `--color-whatsapp-text`: light `#167b42` (same as
today), dark `#7fd8a3` (9.54:1 on `--color-whatsapp-bg`, measured live). Pairs added to `apps/web/test/tokens.test.ts`.
Same pass, no new colours: coach-mark button `text-ink` → `text-navy` on white (was 1.17:1 in dark); Best-answer pill →
`success` on `success-bg` (was white on light green, 1.72:1); recorder stop while recording → `error` on `error-bg`
(was a white icon on the light dark-theme error, 2.17:1).

## 2026-11-27 — Ustaad QA batch A: builder's rulings (spec 23 § 21h)

Within the QA fix plan (`docs/qa/ustaad-sim-fix-plan-2026-11-27.md`, Batch A); no founder decision changed.

- **Employer account is the server's choice (SIM-P17).** The job form sends no employer kind; the server posts as the
  member's own linked workshop, another workshop they hold a grant on, then their verified trade account. A named
  employer is honoured only when it is in that list.
- **Applicants list (SIM-P18):** owner-only; withdrawn applications, banned or departed applicants and anyone blocked
  either way with the employer are hidden; the verified tick follows the member-card rule (pre-verified levels never).
- **Smart correction (SIM-P20):** a request may step down to `suggest`, never up to `auto`; auto needs the admin default
  or the member's own "Fix by itself" (G17: offered in Me → My choices while `correction.member_can_change` is on).
- **Member appeals (SIM-P24):** a new support ticket kind `ustaad_appeal` (migration 0111), opened only by the server
  from `/ustaad/me/standing`; staff still decide the appeal in the Ustaad console with four-eyes. Banned members may
  read their standing and appeal (two routes only).
- **Appeal outcomes (SIM-P26):** two notice kinds, `ustaad.appeal_upheld` / `ustaad.appeal_overturned`.
- **Warn on holds (SIM-B8):** on a held item, warn = remove + strike, one notice (the strike).
- **Voice consent (SIM-P10):** `ustaad_voice` is asked before the first recording and enforced by the API
  (403 `USTAAD_VOICE_CONSENT`); `ustaad_voice` and `ustaad_correction` join the member's choices.
- **Ban and conversations (SIM-P34):** derived, not stored: while a member is banned or has left, nothing is sent to
  or from them and their requests cannot be accepted; nothing to restore when the ban ends.

## 2026-11-27 — Delivery agents: go-live fixes (builder; spec 24 § 17)

- The staff photo URL the API answers is `/v1/delivery-photos/{id}/large?e=…&s=…` (was without `/v1`); the web
  opens it on `NEXT_PUBLIC_API_URL` through one helper (`deliveryPhotoHref`, accepts both forms). DC-B7.
- Every error code the delivery routes and `delivery-*` repositories return has en + hi copy in `delivery.errors`
  (guard test). A plain `WRONG_CODE` without the count maps to `WRONG_CODE_RETRY` ("That code is not right. Check it
  and try again."). DC-B3.
- New audit action `delivery_job.offer_expired` (actor `system`) on each worker expiry; the worker logs
  `delivery_offers_not_expired` (warn) when due offers neither expired nor failed. DC-B11 (production cause still to
  be confirmed on the server).

## 2026-11-27 (night) — Founder: improvements approved; voice/video text alternatives; Ustaad UI upgrade

- **Voice and video get text:** videos get **captions** and every voice item (question, answer, message, audio post)
  and video gets a **short typed summary** (author-written, optional auto-suggested; shown under the player,
  searchable, used by moderation). Closes audit items 2/12/13 (WCAG 1.2.1/1.2.2). Provider for auto-captions is the
  builder's research item (cost per minute, Hindi/Hinglish quality); author text works without it.
- **Voice recorder upgrade approved:** visible Cancel, "Stop" while recording, time-left announcement, duration +
  progress on voice notes, one player at a time.
- **All ranked improvements approved** (docs/qa/ustaad-sim-fix-plan-2026-11-27.md, the run folders' audit.md /
  improvements.md, and the lead's list of 20 on 2026-11-27): build them after the bug fixes, coding first, then the
  test passes.
- **Ustaad UI upgrade:** research first (what makes social/professional apps familiar and engaging for Indian
  mechanics — Instagram, ShareChat/Moj, WhatsApp, YouTube Shorts, Apna, LinkedIn patterns), then a design doc, then
  build. **Inspiration, not imitation** (memory "ui-redesign-feedback": two earlier samples were rejected for copying a
  look and inventing toggles): keep the MechDost tokens/fonts/theme (hard rule 2), restyle the REAL network pages, no
  invented features without a spec line, every new string en + hi, calm-UI rules kept (one primary action per screen).
- **Partner portals UI upgrade (founder, 2026-11-27 night):** the shop, workshop and delivery-rider portals get a
  proper UI upgrade with better components and data visualisation. Same process as the Ustaad upgrade: research +
  visual study (D:\mechdost-qa\portal-inspiration-2026-11-27\board.html, internal reference only) → design doc
  `docs/superpowers/specs/2026-11-27-partner-portals-ui-upgrade-design.md` → founder sees it → build in batches.
- **Founder answers to the UI-upgrade questions (2026-11-27, ~22:50 IST):**
  - Q-UI-1: Ustaad bottom tabs become **Home · Ask · + (Create) · Jobs · Me**; Discover and Learn move to Home/Me shortcuts.
  - Q-UI-2: add a weekly **"you helped N mechanics"** note on Me (no streaks, no leagues).
  - Q-UI-3: add a second reaction **"Kaam ki baat / Useful"** beside Like.
  - Q-UI-4: captions and summaries are **author-typed only** for now; the spec 23 "no speech-to-text" ruling stands.
  - Q-PP-F1: partner charts are **our own SVG charts** (no Recharts).
  - Q-PP-F2: shop and workshop portals are **split into tabs**.
  - Q-PP-F3: the new-order sound is **on by default** (browsers still need one tap to unlock audio; the "Turn on order sound" tap is shown once).
  - Q-PP-F4: the storefront header, search and footer **stay** on partner pages.
  - Q-PP-F5: build the **rider per-day stats API now** (with batch C).

## 2026-11-27 (night) — Theme follows the device unless the visitor chose one

Founder (2026-11-27 night, "all ranked improvements approved"): when the visitor never chose a theme the site follows
the device (`prefers-color-scheme`) and switches live when the device does; an explicit choice saved under
`mechdost-theme` (footer or account-menu toggle) still wins on every visit. **Replaces "Light mode by default"
(2026-11-23).** No flash: the inline `THEME_INIT_SCRIPT` (`apps/web/src/lib/theme.ts`, CSP hash) resolves saved
choice → device → light before paint and listens to the media query; `theme-client.ts` falls back to the device (the
three maps read `data-theme`, which the script always sets). Guard `apps/web/test/theme-follows-device.test.ts`
(renamed from `theme-light-default.test.ts`).

## 2026-11-27 (night) — Phone search opens inline in the top bar

Founder (2026-11-27 night): under 1024 px the header shows search as a 48 px icon in the top bar (the full-width
search bar under the header is gone); tapping it expands the field inline over the whole bar (logo and icons covered,
field focused, 48 px Close; Escape, Close or a tap outside restores the bar and focus returns to the icon); the
suggestions drop down under the bar; no modal, no dimmed page, no scroll lock. Desktop keeps the modal palette.
Code: `search-trigger.tsx` (phone icon: `aria-expanded` from a `mechdost:search-state` event, `aria-controls`
`header-search-panel`, click id `header_search_phone` kept), `header-search.tsx` (`inline` prop: `role="search"`
panel positioned on the header bar, field row = the bar's 56 px so nothing shifts), `header.tsx`. Guards
`apps/web/test/header-search-inline.test.ts`, `chrome-v4.test.ts` (updated). e2e/state-audit rows that looked for
the phone search bar's text need a re-run by the lead (not run here).

## 2026-11-27 (night) — Voice/video text alternatives and recorder upgrade: builder's rulings (spec 23 § 10b)

Implements the founder's night entry above; no founder decision changed.

- **Stored on the media row, fixed at declaration.** `ustaad_media.summary` (≤ 200), `captions` (≤ 4000, video only)
  and `captions_lang` (`hi|en`), migration `0112_ustaad_media_text`. Sent with `POST /v1/ustaad/media`; there is no
  edit route, so an edit can never skip the moderation screen. Cost if wrong: an author who wants to fix a typo
  re-records or re-uploads (an owner-only edit route with a re-screen can come later).
- **Screened with the content.** `explainUstaadScreen` appends the media's summary and caption words to the typed text,
  so all create paths and the auto-hold report use the same word lists and scam checks (no separate media screen).
- **Captions are author-typed and built into WebVTT on read** (blob URL `<track>`; no cross-origin captions file). A
  single untimed block becomes one cue for the whole clip, as the founder asked; timed "0:05 — text" lines are the
  synchronised form (a11y review: a single block is not synchronised captions; the hint asks for timed lines first).
- **One player at a time** through a page registry (`lib/ustaad/voice-ui.ts`) shared by voice notes, feed videos and
  Listen (`speechSynthesis`).
- **Recorder:** pointer-cancel now **discards** (it saved the clip before); `aria-pressed` dropped because the button's
  name changes to the visible word "Stop / रोको" while recording; time left announced once at 10 s.
- **Not done in this change:** search over summaries (no content search exists; Q-STT-2), auto captions/summaries
  (research only, Q-STT-1, nothing wired), labelled voice line in comments and stories.
- **Founder, 2026-11-28 ~00:00 IST — name and look of the network:**
  - The network is called **"Mechanic Network"** to users (hi **"मैकेनिक नेटवर्क"**), never "Ustaad Network". Code
    names (`ustaad.*` keys, routes `/ustaad`, tables) stay as they are; only user-facing copy, emails, titles and SEO
    change. Level names (Naya/Pakka/Bada/Master Ustaad) are unchanged unless the founder says otherwise.
  - Visual direction **A "Bench kit"** is chosen (`docs/superpowers/specs/2026-11-27-ustaad-visual-language.md`,
    demo `D:\mechdost-qa\ustaad-visual-2026-11-27\demo.html`): the 4 new tokens, metal level finishes, grade lines,
    stamp best answer, motions M1–M6 and the lifted light mode for the network are approved with it (V0–V8). V9
    (site-wide light lift) is not yet decided.

## 2026-11-27 — Ustaad QA batch B, member side: builder's rulings (spec 23 § 21i)

- **Signed-out 404 (SIM-B1):** a flag cookie `md-signed-in=1` (no identity, `samesite=lax; secure`, one year) tells
  the server that someone is signed in on this browser; during the staff preview in API mode the `/ustaad` layout
  answers the real `notFound()` without it. Never an auth boundary. The `/ustaad` layout is now dynamic (reads
  cookies). A signed-in non-member still gets the client gate's 200 "page not found" (needs a server-verified session;
  lead decision).
- **Moderation email (SIM-F1/F2):** removals, strikes, bans and appeal outcomes are bell + email; moderation email goes
  only to a verified address and is skipped when the member set email/transactional off (lead's brief; the
  notifications skill says transactional is always on — this is the one exception, chosen because the bell still
  carries the notice). New bell kind `ustaad.banned`. Appeals get their own receipt `ustaad_appeal_received`.
- **Video metadata (SIM-F6, changes 2026-11-26):** `udta` / `meta` inside `moov` / `trak` are allowed when they hold no
  location (`©xyz`, `loci`, `location` key names). Top-level `uuid`/XMP and unknown boxes still refuse.
- **Starter lists (SIM-P2/G18):** shipped as an add-only seed command (`pnpm db:seed:ustaad-starter`), not a migration,
  because test databases apply every migration and the lists are admin-owned content. The banned list needs
  founder/legal review.
- **Discover search (SIM-P22):** a consonant-skeleton name key shared by TypeScript and SQL `translate()`; no index
  yet (city-filtered scan; Meilisearch later).

## 2026-11-27 (night) — Ustaad UI upgrade U1: builder's rulings (design § 8.1)

- **Dock** follows founder Q-UI-1 (Home · Ask · + Create · Jobs · Me); the current tab is computed once by
  `ustaadTabFor` (Ask also owns `/ustaad/q/*`; Discover, Learn and Messages have no dock tab — the rail and the Home
  "More" sheet reach them). Analytics `ustaad_tab_opened.tab` gains `ask`, `jobs` (old values kept for history).
- **Chrome hiding by CSS marker**, not by a client path check: the storefront strip, header and phone search carry
  `data-site-chrome`; the Ustaad layout's hidden marker hides them before first paint. Footer stays (the full-height
  content column keeps it out of the first viewport).
- **Staff preview note moves below the page** (it used to sit above and pushed the frame down after hydration).
- **"New posts" `since` = when the list was loaded**, not the newest item's time: the ranked snapshot is built at
  load, so anything newer than that moment is genuinely new to the member; own posts never count.
- **Story tap zones leave the tab order**; the visible word buttons (Previous, Pause/Play, Next, Close) are the
  keyboard and screen-reader path.

## 2026-11-27 (night) — Ustaad UI upgrade U4: builder's rulings (spec 23 § 21i-U4)

No founder decision changed. Within Q-UI-1/Q-UI-2 and the design doc § 3.5–3.9:

- **"You helped N mechanics this week" counts a rolling 7 days**, not the IST calendar week, so the note never drops
  to zero on a Monday and never invites a streak. N = distinct other members whose questions got my `visible` answer;
  hidden at zero; analytics carry a band (`1`, `2-5`, `6+`), never ids or names.
- **Next-level rows show only numbers the card has** (qualified followers, best answers, videos, recommendations);
  helpful % and verified years show the rule text only until the card carries them. The group shown is the one
  closest to complete. Level names in the next-level header come from the page locale (SIM-P4 safe).
- **The card's share event is `ustaad_card_shared`**; the old `ustaad_post_shared {channel}` fired from the card was a
  mislabel and is no longer sent from Me.
- **The level ladder moves into the level and Izzat sheet** (native `<dialog>`), reached from the level chip on the
  card and "How are these counted?". The other pages' `PehchaanTag` wiring waits for U2's tag.
- **No new colours, radii or fonts.** The card area's classes are constants in `card/styles.ts` (lead, 2026-11-27: the
  visual-language pass swaps them in one place); the ID card uses the `card` radius token instead of a one-off 26 px.
- **Notifications filter families:** Ustaad = `ustaad.*`; Orders = `order`, `payment`, `refund`, `delivery`, `cod`;
  Service = `service`, `quote`, `rsa`; other kinds show under All only.

## 2026-11-27 (night) — Workshop portal tabs: builder's rulings (batch B; design 2026-11-27 § 6, § 13)

Within the approved design; no founder decision changed.

- **Four tabs in v1, not the brief's eight:** Today · Jobs · Numbers · My workshop, as the design's § 6.1. Bills live
  in the job card (Jobs), the service menu in My workshop, reviews (rating + count) in Numbers; Calendar waits for the
  accepted date and hour on the list rows (§ 6.4, P1) and review replies are P2.
- **`?job=SR-…` focus view on Jobs:** one job stays open while it moves from lane to lane (ready → billed → paid),
  with "Back to jobs"; the step-by-step e2e flows use it. Master–detail at ≥ 1024 px is a follow-up.
- **Tab bar placement:** an in-page tab grid under the page intro, like the rider portal (`AgentTabs`), because the
  storefront bottom bar stays on partner pages (Q-PP-F4); the kit's `PartnerFrame` (batch 0) replaces it on merge.
- **The "Show performance" toggle is gone:** the Numbers tab opens the screen directly (still owner only; still loaded
  on demand). Click id `workshop_performance_toggle` retired.
- **Each Today tile counts exactly the lane it opens:** "Waiting for the customer" = Proposed lane, "In the workshop" =
  In the workshop lane (an estimate waiting for the customer's answer is work in the workshop), "Ready or to bill" =
  Ready & bill lane. The design's `waitingForCustomer` count would not match any lane.
- **Event keys:** `partner_tab_viewed` / `partner_kpi_clicked` / `partner_lane_viewed` take `portal` (`shop |
workshop | delivery`) and a snake_case key (regex, ≤ 32 chars) so batches A–C share one schema.

## 2026-11-27 (night) — Ustaad UI upgrade U2/U3: Pehchaan tag shape, "Useful" reaction rules

- **Pehchaan tag as built to the chosen "Bench kit" direction (E6; visual language doc § 3.2–3.5):** key-tag
  `clip-path` shape (8 px point, 6 px punched hole, 7 px right corners), 1 px edge on every tag, metal finishes
  (Chhotu outline, to-verify hatched, Naya zinc, Pakka brass, Bada copper = `accent-button`, Master ink) and 0–4 grade
  lines; the word is always printed. The four approved tokens `zinc`, `brass`, `brass-text`, `surface-raised` are
  added to `packages/ui/src/tokens.css` (light + both dark blocks) in this batch; level pairs live in one file
  (`components/ustaad/common/pehchaan-tones.ts`) and are in the tokens contrast test (text on fill 4.5:1, edge on
  surface 3:1). The on-navy edge uses the existing `hero-copy` token instead of the doc's `#a3b3c7` (no extra
  colour). Best-answer stamp: radius 6, 2 px border + 1 px outline, −2°, badge-check; the stamp-press motion (M5)
  and the tag swing (M2) need keyframes in `globals.css` (U1's file) and are left to the polish pass. Useful uses a
  brass wrench, pressed state brass 20 % + `brass-text`.
- **"Kaam ki baat / Useful" (founder Q-UI-3):** a second reaction row kind (`useful`) with its own counter. The count
  is always shown (not behind `feed.show_like_counts`), never adds Izzat or level progress (gaming risk), and sends no
  notice (likes already have the daily digest). Ranking (`feed-score.ts`) does **not** use it yet — a later tuning
  choice, so the feed does not change without the founder seeing it.
- **Double tap only likes** (R15): never unlikes; no overlay heart (design doc rejected list).

## 2026-11-27 (night) — Partner portals UI upgrade: batch 0 kit, batch A part 1, batch C (builder)

- Kit API is prop-driven (no `useSearchParams` inside the kit; `LaneTabs` takes `current` + `hrefFor`) so pages need
  no Suspense boundary; the kit fires its own `partner_*` events and owns the `partnerKit` strings.
- Sound follows Q-PP-F3 (on by default), not the design's earlier default: the AudioContext is created on mount and
  resumed by the first tap anywhere; the button only appears while the browser still blocks audio. Never plays on the
  first load or in a hidden tab; vibration 200 ms; the list/live region/bell remain the other signals.
- The shop offer bar has no tread bar yet: `ShopOrder` carries `expiresAt` but not the offer start or window, so
  `OfferTimer` shows text only there (P1: add `offeredAt` to the DTO). The rider bar uses the 15 min founder default.
- Shop "Delivered" tile counts the first `done` page (rows have no delivery date); "Delivered today" needs a date on
  `ShopOrder` (P1).
- Rider stats endpoint built now (Q-PP-F5) as additive files only (new DTO module, new repo module, one route); spec
  § 13's "no API change in v1" is superseded for this endpoint.
- Not built in this pass (time): shop tab split and its notice-link mapping, shop BulletBar/DailyBars restyles, rider
  job StepRail. Batch B (workshop) imports the kit.

## 2026-11-28 — Mechanic Network: Saved for every kind + collections (builder; spec 23 § 21i)

- Saving extends to questions, answers, jobs and Learn lessons (`ustaad_saved_items`); posts keep `ustaad_saves` so
  counters, ranking and the existing routes do not change. Targets are polymorphic (kind + id, no FK); every read joins
  the live row and drops removed, out-of-reach or blocked items.
- Members get private named collections (Instagram/Facebook pattern, research in
  `docs/superpowers/specs/2026-11-28-mechanic-network-saved-design.md`): max 20, names unique ignoring case, an item
  may sit in several, unsave removes it from all of them, deleting a collection keeps the saves. Limit and suggested
  names are code constants until the founder decides (Q234).
- One shared `SaveControl` for every kind (aria-pressed + the visible word), new client event
  `ustaad_item_save_toggled {kind, saved}`, new rate limit `ustaad_saves` 200/day.
- Migration `0190_ustaad_saved_collections` (high number on purpose, journal `when` 1795900000000; the lead renumbers
  at merge).

## 2026-11-28 — Ustaad: video links with an embedded player (founder request = approval)

Founder 2026-11-28: "add options for people to paste other videos link like youtube links and we need an embedded
player for those links like youtube along with preview and stuff". Decided (builder, spec 23 § 10b):

- YouTube only for now, recognised by an exact-host + id allow-list; kept as post kind `link` (no new kind, no new
  `posts.types.*` setting); stored canonical with provider / id / start and the oEmbed title and author (migration
  `0150_ustaad_video_links`, number held high for the lead to renumber).
- Preview from YouTube oEmbed on the fixed host only, fetched before the post so the title and author are screened
  like post text; cached in `ustaad_link_previews` (+ `author_name`); thumbnail derived from the id on `i.ytimg.com`,
  never taken from the oEmbed answer. No duration (oEmbed has none; no scraping).
- Click-to-play facade; the `youtube-nocookie.com` iframe only after the tap (privacy, JS budget). CSP: `frame-src` +
  `https://www.youtube-nocookie.com` (also in demo builds, which were `'none'`), `img-src` + `https://i.ytimg.com`;
  `images.remotePatterns` gains `i.ytimg.com/vi/**` (the first remote image host).
- Blocked link sites apply to both the pasted and the canonical URL; new-account link limits unchanged.
- Hindi: "YouTube" is a brand, allowed in Latin script on `/hi` (source label allow-listed in the i18n test).

## 2026-11-28 — Mechanic Network "Bench kit" polish as built (tokens, motion, lifted surfaces)

Context: the founder chose direction A "Bench kit" and approved V0–V8 (entry "Founder, 2026-11-28 ~00:00 IST — name and
look"); V9 (the same lift site-wide) is NOT approved, so everything below is scoped to the network. Spec:
`docs/superpowers/specs/2026-11-27-ustaad-visual-language.md` (§ 3.3, 3.6, 3.7, 4, 5, 7).

- **New tokens** (light + both dark blocks, kept identical; each with a contrast pair in `apps/web/test/tokens.test.ts`):
  level metal sheen `naya/pakka/master` × `top/bottom` (label ≥ 4.5:1 on both stops, light and dark), `tag-edge-on-navy`
  `#a3b3c7` (7.75 on navy `#101f34`, 7.38 on dark navy, 6.78 on raised navy), `lift-bg #eef2f7` / `lift-sunken #f5f7fa` /
  `lift-track #e3e9f1` (muted 5.47 / 5.73 / 5.04, ink 14.74), `navy-raised` (light = navy, dark `#16294a`: white 14.48,
  hero copy 10.14), shadows `lift`, `lift-chrome-down`, `lift-chrome-up`, `lift-deep`. Dark counterparts of the lift tones
  are the existing dark tones, so the scoped rules need no light/dark selector split.
- **Motion tokens** `--ease-spring-snappy` (+ `linear()` under `@supports`), `--duration-tap/sheet/swing`; keyframes
  `ustaad-tick`, `ustaad-count-in`, `ustaad-tag-swing`, `ustaad-stamp` (transform and opacity only, all behind
  `prefers-reduced-motion: no-preference`; the dock bar and story progress use `motion-safe:` utilities). 0 KB of new JS:
  the only script changes are state flags (`taps`, `swinging`, `wasBest`).
- **Scope guard:** every lift rule begins `html:has([data-shell-compact])`; `ustaad-bench-lift.test.ts` fails on any
  unscoped selector in that section.
- **Deviations from the demo, on purpose:** the count roll animates only the incoming number (the old number is
  replaced, not rolled out) to stay CSS-only without keeping two numbers in the DOM; the segmented-control CSS ships
  as `.ustaad-seg` but the network has no segmented control yet; the dock pill is applied in dark as well (its colours
  are an existing contrast pair).
- Not decided here: V9 (site-wide lift) stays pending in the visual-language doc § 9.

## 2026-11-28 — Mechanic Network stories: no auto-advance for photos; a played voice or video moves on (lead ruling, batch N)

- The U1 build advanced photo stories after 6 s with a Pause button; the design (§ 3.3) and WCAG 2.2.2 say stories do not
  auto-advance. Ruling: photo and text stories never move on by themselves; a voice note or video the member played
  moves to the next story when it ends; a visible "Auto next" switch (`aria-pressed`, On/Off in words) turns that off;
  under `prefers-reduced-motion` nothing moves on. The timer, the press-and-hold hint and `ustaad_story_paused` sends are
  gone; new client event `ustaad_story_autonext {on}` (spec 12). Built in spec 23 § 21i-L. No new colours, fonts or radii.
- Same batch: additive `savedByMe` on question, answer, job and lesson DTOs; `Job.employer` (business name and verified
  mark only); lesson `sizeBytes` and `lastWatchedAt` for file size and "Continue". No migration.

## 2026-11-28 — Shop portal split into tabs; workshop kit shim removed (builder, partner portals batch A)

- Shop portal is five tab pages (Today, Orders, Stock & prices, Numbers, My shop) in a `(portal)` route group so the
  print slip stays outside the frame (Q-PP-F2). Frame = the kit's `PartnerFrame` with a strip that reads `GET /v1/shop/me`
  once (several shops: "{n} shops", never one shop's state). Sound on by default (F3) and the storefront header stays
  (F4), both unchanged.
- Order lanes come from the real order state (`shopLaneOf`), not a new field: Packing, Ready for pickup (agent shops
  only), Out for delivery, Delivered, Given up or cancelled. `?order=` opens one order in place.
- Notice links: new `partner.warning` notices open `/partner/shop/numbers`, `shop.delivery_mode_decided` opens
  `/partner/shop/profile`; stored notices with `/partner/shop` still land on Today, and old hash links are forwarded by
  the frame (`legacyShopTarget`). A test lists every shop link of the catalogue.
- Workshop frame now uses the real kit (`PartnerFrame`, no strip: the name plate stays on Today); the shim and the
  `bulletScale` helper are deleted (the kit's `bulletGeometry` is tested in `partner-kit.test.ts`). Workshop bullet tiles
  show the city middle through the kit's own line; the empty "not enough workshops" line is the section note.
- Not built: shop switcher / shop name per order card, per-row stock −/+, "Delivered today" (API gaps listed in spec 07).

## 2026-11-28 — Founder answers to the queued questions (morning, via Remote Control)

- **Q-DC-B11-LIVE:** run the 2-minute live offer-lapse test now (lead runs it and switches everything back).
- **Q-QB-1:** banned-words starter list stays as seeded; admins edit it in Admin → Mechanic Network.
- **Q-QB-4 → video location: not checked at all.** Founder, asked why videos are blocked and told that phone videos
  can carry the exact GPS spot (often a home or garage) and that stripping it on upload was the alternative:
  "Don't check at all". MP4 `udta` / `meta` boxes are now accepted whole, location tags included
  (`apps/api/src/ustaad/media/duration.ts`). Still refused (structure / security, not location): unknown boxes,
  fragmented MP4, external data references, unreadable durations, WebM Tags/Attachments and Ogg comments other than the
  encoder (in-app recordings never carry these). Images are still re-encoded without EXIF (unchanged).
  Supersedes the SIM-F6 marker check and the 2026-11-26 "no location atoms" line for MP4.
- **V9:** apply the light lift (visual-language § 3.8 items 1–7) site-wide, as its own deployed batch.
- **Q234:** Saved "Send to my WhatsApp" stays posts only; (b) collection limit and names stay code constants; (c) no
  offline keeping.
- **Q-STT-1:** no automatic captions now; authors keep typing captions and summaries.
- **Hindi wording OKs:** `qa.disclaimer`, `track_ustaad_hint`, `media.err_MEDIA_LOCATION` approved as written.
- Founder also authorised turning the QA Turnstile bypass on for the signed-in live checks ("u have all the
  permission … turn on bypass mode and then do the tests"); it is removed again after the run.

## 2026-11-28 — Partner portals leftovers, Batch P (builder rulings)

- **Additive DTO fields, no migration:** shop order rows carry `deliveredAt` (from `orders.delivered_at`, `done` view
  only); service request summaries carry `visitDate` / `visitHour` (accepted proposal). Both are optional in the shared
  DTOs so older answers still parse. The "Delivered today" tile counts by IST day on the first `done` page ("N+" when
  another page exists); the old "Delivered" tile string is replaced by `kpi_delivered_today`.
- **Stock −/+ is the existing versioned write:** one tap sends the next absolute `onHand` with the row's `version` to
  `PATCH /v1/shops/{shopId}/inventory/{sku}` (`saveShopOffer`); nothing is shown before the server answers and the list
  is re-read; a stale version or a value below the reserved units (409) shows a plain message and reloads the row. No new
  write path, no optimistic update.
- **Workshop Calendar is a fifth tab** (after Jobs). It lists the accepted visit's day by IST date; free capacity per
  hour is not shown in v1 (the hour picker already shows it when proposing). Past-dated open jobs stay on Jobs.
- **Focus after a tab click** goes to the first visible heading of the new tab (the screen-reader-only `h1` is the
  fallback): sighted keyboard users get a visible focus ring; the Hindi bottom bar's real height is measured.
- Not built: master–detail at ≥ 1024 px.

## 2026-11-28 — V9 applied: site-wide light lift (builder batch V9)

Founder 2026-11-28 "Yes, whole site" (see "Founder answers" above). Light theme only; dark values unchanged and pinned by `apps/web/test/tokens.test.ts` ("site-wide light lift (V9)"). New or changed values: `--color-bg` `#edf1f5 → #eef2f7`; `--color-surface-alt` `#e2e8ef → #f5f7fa`; `--color-selected-bg` `#fff0e9` and `--color-selected-fg` `#bf3c12` (dark `#243752` / `#e8eef5`, the old chip pair); `--shadow-card`, `--shadow-card-hover`, `--shadow-header` (light values, dark untouched); new `--shadow-tab-bar` (dark = the old `shadow-float`); `--card-edge` (`transparent` light, `--color-line-card` dark); `--radius-inset` 12 px; `--weight-heading-bold` (800 light, 700 dark). Details and contrast numbers: `docs/design-system.md` "Site-wide light lift". Not done in this batch: partner lane-tabs keep their navy selected pill and bordered chips (no tinted track yet), the ustaad floating-sheet feed and metals stay network-only.

## 2026-11-28 — QA Turnstile bypass code stays, switched off (founder)

Founder (16:45 IST): "Keep it switched off for future tests". `apps/api/src/auth/qa-turnstile-bypass.ts` and its call in
`server.ts` stay in the code, dormant: with the three `QA_TURNSTILE_BYPASS_*` variables unset (as now, removed
2026-11-28 14:06 IST) it does nothing. Each future use follows docs/runbooks/deploy.md § 7.1 (fresh key, ≤ 12 h window,
founder OK per run, lines removed afterwards). The 48 h revert in the runbook no longer applies.

## 2026-11-29 — Delivery / COD QA batch DC (rules that changed)

- **One open rider application per phone** (partial unique index `partner_applications_agent_open_phone`, migration 0118):
  a second submission makes no row and answers the same "received" screen without a reference (the form is public: never reveal an existing application, security review). A decided application frees the number.
- **COD request limit counts created requests only** (5 per rolling 24 h, in `requestCod` under the customer lock);
  refused attempts (pending, too soon) are not counted. The API-level hit counter was removed for this route.
- **Checkout buyer** = every signed-in role except a shop (workshop owners, delivery agents, staff with a customer side);
  the API stays the judge (`SELLER_CANNOT_ORDER`).
- **Shop delivery-mode reasons by direction** (`SHOP_MODE_REASONS_BY_TARGET`): new codes `no_riders`, `wider_area`,
  `save_time` for "ask for MechDost delivery partners"; the API and repository refuse a reason of the other direction.
- **Rider application reject reasons** are their own list (`DELIVERY_APPLICATION_REJECT_REASONS`), `other` needs a note.
- **Hindi times are 24-hour** on the delivery screens (the hi-IN 12-hour clock prints "pm").
- Rider job views carry Hindi fields (`nameHi`, `areaHi`, `shopAreaHi`, `shopNameHi`) per rule 10; notices
  `delivery.status_changed` / `delivery.document_decided` carry what changed and open the profile.

## 2026-11-28 — Device list "Where you're signed in" (founder-approved 23:05 IST; builder, migration 0117)

Founder: option C of `docs/superpowers/specs/2026-11-28-sessions-devices-research.md`, rough place yes ("its fine even if its
not the very correct city"). Decided and built (spec 01 "Devices", spec 13, spec 14, spec 12):

- **Table `user_sessions`** with only a SHA-256 hash of a 256-bit random key; **the IP address and the raw User-Agent are never
  stored**; device, browser, OS and the end reason are enum codes (ML-ready).
- **Claim name `mds`** (not a Firebase reserved claim; survives token refresh like `staff_2fa`). Staff phone-code sign-ins carry
  both claims.
- **Legacy sessions**: tokens without the claim (sign-up phone-code sessions, sign-ins from before this release) keep working,
  are not listed and are ended only by "Sign out of all devices". The UI says so.
- **Revocation latency**: a device ended elsewhere is out within about a minute (the 60 s session cache), with the distinct
  401 code `SESSION_ENDED`. No extra query per request: the row is read on the cache-miss path; `last_active_at` is refreshed
  at most hourly by a conditional UPDATE and its failure never fails a request.
- **Guard on state, not on version**: ending a session is `UPDATE ... WHERE revoked_at IS NULL` because the version trigger
  also fires on the hourly last-active refresh; a client-supplied version would conflict spuriously.
- **Rough place: DB-IP City Lite + `maxmind` reader** (dependency check in `docs/research/security-vulnerabilities.md`). The
  `.mmdb` is never in the repo; optional `GEOIP_CITY_DB`; absent = no place. Client address only from the existing trusted-proxy
  rule. English names stored. On /hi: the state in Hindi from the `gstStates` names (region mapped to GST code), the city in
  Hindi only when `cities.name_hi` knows it, otherwise the city is omitted. "Near Raipur, Chhattisgarh" labelled approximate;
  DB-IP credit shown.
- **Unissued rows** (token minting failed after the row was written) are deleted; an issued key is revoked, never deleted.
- **Privacy notice** gains the "Where you are signed in" section (notice dated 28 November 2026).
- The legacy `sessions` table (identity.ts, never used) is left as it is (PENDING).

## 2026-11-29 — Password change / resume: two security-review fixes (migration 0121)

Appended to the entry "Change password keeps other devices signed in unless the person opts out" after the lead's review.

- **Stamp only sessions that were still valid in Firebase** (HIGH, session resurrection): the boundary is read before the change; only rows made or rotated at or after it, or stamped with it, or the caller's own row, are stamped; every other live row is ended `password_changed`. Role removal ends device rows in its own transaction and fails closed (no silent catch). Second precision documented (a sub-second window).
- **The resume secret never travels in a token** (MEDIUM): claim `mds` = public session id (`public_id`); secret = body-only, hashed at rest, rotated. Legacy rows (no public id) keep working by the old fallback until they end, can never resume, and upgrade on their next password change (safe option: no forced sign-out of everyone). API answers `resumeKey` on `/auth/password`, `/me/password`, `/auth/resume`.
- Rate limits unchanged; no new dependency, colour, font or radius.

## 2026-11-29 — Change password keeps other devices signed in unless the person opts out (founder 02:00 IST; migration 0119)

Founder: "a password change shouldn't end a sign in unless they opt: sign out of other devices during the password change".
**Replaces** the 2026-11-22 line "change password by Firebase re-authentication + `updatePassword`, no new API endpoint: Firebase
revokes the other sessions on a password change" (that stays true of Firebase, and is the reason for this design). Research and
evidence: `docs/superpowers/specs/2026-11-28-sessions-devices-research.md` § 7.

- **Finding (Auth Emulator, 2026-11-29; the docs agree):** a server-side `updateUser({ password })` moves `tokensValidAfterTime`
  and revokes the account's sessions exactly like the client `updatePassword` (the emulator's refresh endpoint is more lenient than
  production; the design does not depend on it). So "keep other devices" cannot be "skip the revoke": it needs a resume.
- **Decided:** change password is `POST /v1/me/password` (API re-proves the current password, shared policy server side, 5 per hour,
  wrong guesses 5 per 15 minutes counted per account and separate from the sign-in lockout, audit `auth.password_changed`, event
  `account_password_changed`). The form gets an unchecked "Also sign out of my other devices". **Unchecked:** other live device rows
  are stamped with that change's `tokensValidAfterTime` and resume through `POST /v1/auth/resume` (device key kept in
  `localStorage`, rotated on every use, replay after 60 s ends the row, valid only while the stamp equals Firebase's current value,
  30 days idle limit, never carries `staff_2fa`). **Checked:** other rows are revoked (`password_changed`). This device always gets
  a new session from the answer.
- **Forgot password keeps signing out everywhere** (security default; a reset is often used after a takeover): a reset stamps nothing,
  the notice path ends device rows made before it, and an unstamped or mismatched row cannot resume.
- **Trade-offs accepted:** the device key is as sensitive as a refresh token (hashed at rest, rotated, replay-detected, idle-limited,
  equality-bound to Firebase's boundary); sessions without a row (phone-code, pre-device-list) end on any change; the request that
  discovers an ended session is not retried; staff enter a phone code again after changing their password.
- No new colour, font or radius (a native checkbox with the accent). New dependency: none. New reasons `resume_replay`,
  `idle_expired` in `user_sessions.revoked_reason`.

## 2026-11-29 - Mechanic Network batch U (builder; no migration)

- The composer's limits come from the server (`GET /ustaad/feed/limits`: live `ustaad.posts.max_photos`, stories
  open/locked/off, can-write), never a number in the app (rule 8). It is a hint; the create calls still enforce.
- Media `complete` is idempotent for the owner once verified, so the client may retry that one step.
- A takedown never pre-selects its legal basis (the old default "Court order" put a legal claim on the record by
  accident).
- A phone number or number plate that blocks an item answers `USTAAD_CONTENT_PHONE` / `USTAAD_CONTENT_PLATE` so the
  author is told what to remove (the word-list reason stays unexplained on purpose; spec 23 § 13).

## 2026-11-28 — "Use my location" never guesses a PIN inside a served city (founder report: Sarona)

Bug: the finder filled 493332 (OpenStreetMap's postcode, the same for almost all of Raipur; OSM India postcode data is poor; tested Pachpedi Naka, railway station, Tatibandh, Urla). The first fix idea, the nearest MechDost PIN centroid, is also wrong: in Sarona (about 21.216, 81.597) the real PIN is 492099 but the nearest centroid is 492013 (1.8 km); 492099's post office is 5.3 km away. PIN areas are irregular, so **the nearest post office is not a PIN area**.

Ruling (interim, until Q12-B): inside a served area (within 8 km of an active MechDost PIN centroid of a live city) fill nothing and show the 5 nearest MechDost PINs as choices with area names in the page locale, plus the normal field; record which one was picked (`pincode_choice_picked`). Outside served areas keep the OSM answer, editable. The reverse lookup sits behind a `ReverseGeocoder` interface; a future authoritative provider that names an active MechDost PIN auto-fills it. Spec 06 "Use my location → PIN"; migration 0116 (GIST index on `pincodes.centroid`). Provider choice is still pending decision #7 / inbox **Q12-B** (Ola Maps or Google; both need a founder account and key). The free government PIN boundary GeoJSON returns 404 since May 2026 and the GitHub mirrors have no Raipur. Also fixes Hindi (rule 10): area names now come from our data in the page locale instead of Nominatim's English.

## 2026-11-29 — Rider application reference (founder, Q-DC-2)

- **Decided:** applicants get their `PA-…` reference: signed-in applicants see it with a "Track my application" page in
  their account (the application is tied to the account whose phone the sign-in code proved); signed-out applicants
  get it by email now and WhatsApp once that channel is on. A signed-out screen never shows it, so the public form
  cannot tell whether a phone already applied (security review 2026-11-29, DC-F1).
- **Status: BUILT 2026-11-29** (builder branch, not merged). Details in spec 24 ("Rider application reference") and spec 10.
  Choices: (1) a new nullable column `partner_applications.applicant_user_id` (migration 0120) rather than reusing
  `owner_user_id` (that one means shop owner); (2) the signed-in application uses its own endpoint that takes the phone
  from the account, so a phone can never be typed and claimed; (3) unowned applications of the same verified phone are
  claimed when the person opens the status page; (4) one extra limit, 3 applications a day per email address, so the
  form cannot be used to flood a stranger's inbox; (5) the reference message is queued only for a new application.
  WhatsApp stays switched off until the founder approves the template with Meta (`delivery.agent_application`).
- **Security review fixes, 2026-11-29 (same day, migration 0122):** (1) claims by phone take only open applications up to
  90 days old that no account ever owned (`applicant_claimed_at` survives an account deletion), because phone numbers are
  recycled; (2) the email carries no typed text (fixed text, the reference, a fixed link), the per-address limit uses one key
  per mailbox and applies on the signed-in path too, and a signed-in applicant's email goes to the account's verified address
  when there is one; (3) WhatsApp only on the signed-in path (the phone is OTP-proved), reference only. Signed-out
  applications get email only.

## 2026-11-29 — My Garage customer-side gaps (builder F)

- **Overrides are data, not code:** a maker's own interval for a model lives in `garage_part_overrides` (matched by spelling-proof make and model keys and an optional year range), used by every rule that reads the catalogue; the segment default stays the fallback. This supersedes "per-model overrides are not built" below. Seeded add-only from the verified research rows; the admin editor is queued (spec 08).
- **AI consent reuses the `consents` log**, as purpose `garage_ai`, not a new table and not one of Account to Privacy's three purposes (it is asked in the garage, where the feature is). Opt-in, one dated row per change of answer, effective at once. The records adapter enforces it, so the AI routes fail closed.
- **Reminder email follows the bell's rules** (one step, one claim, weekly cap, owner opt-in) and is sent only to the account's own address through the email outbox. WhatsApp for reminders is not mapped: the vehicle name is free text and a utility template must not carry it (decision 2026-11-02 rules), so it waits for the founder (Q-GAR-2).
- **An owner may delete their own logged service entry** (soft delete, version-checked, audited); a MechDost job is never deletable.

## 2026-11-29 — My Garage v3 adopted (founder, Q218-B)

- **Decided (founder 04:00–04:15 IST):** build My Garage on our own design with the improvements from the reference
  demo: customer and workshop both record data (tagged, no cross-editing, owner can flag), real parts health (many
  parts, measured condition, life left, replace-by, "last checked"), health score parts 50 / papers 25 / servicing 25
  with stated rules, papers tab (insurance, PUC, RC, road tax, licence; fitness + permit for commercial) with Due/Watch,
  AI features (real only; P1 paper OCR, summary, grounded Q&A), print/photo of records. Design:
  `docs/superpowers/specs/2026-11-29-my-garage-design.md`. Supersedes the 2026-11-28 "no health scores" caution — the
  founder chose a transparent, rule-stated score.
- **Rules kept:** store the printed PUC/paper expiry (PUC rules changed 13 Nov 2026), masked numbers only, no Aadhaar,
  official copies stay in DigiLocker/mParivahan, no scraping or private RC lookups, AI off until enabled with a
  ₹10/vehicle/month cap, voice job card waits for a new STT decision (Q-STT-1 said no).

## 2026-11-29 — My Garage v3: implementation notes (builder A; design `docs/superpowers/specs/2026-11-29-my-garage-design.md`)

- **Catalogue by segment, one row per (segment, code)**: the research table's `vehicle_types` arrays expand to rows (`packages/db/seed/garage-parts.json`, loaded by `pnpm db:seed:garage-parts`, add-only so admin edits survive; `--update` refreshes rows no admin edited). Segment comes from vehicle type, fuel and a new `vehicles.body_style` (2W only: motorcycle or scooter; null = motorcycle). Electric 3-wheelers use the 3W catalogue. 3W uses the severe-use intervals by default; no other severe flag yet (PENDING: per-vehicle severe toggle).
- **Per-model overrides are not built** (e.g. Royal Enfield oil 10,000 km / 12 months): listed as left; the catalogue is per segment only.
- **Service interval** for the servicing score and the service reminder comes from the segment's `engine_oil` row (km and months, times the severe factor for 3W), else a fallback in code (`SERVICE_INTERVAL_FALLBACK`); admin edits the oil row.
- **Odometer guard** (security review 2026-11-29): flagged, voided and unconfirmed-suspect readings never count; suspect = jump above max(5,000 km, 3 x the 30-day pace) over the last trusted reading before the request; one workshop reading per request; inspections only while the job is open. Constants in `packages/shared/src/garage/codes.ts`.
- **Reminders** use the notice system for in-app and push; email, WhatsApp and SMS templates are not built (Q-GAR-2). Dedupe by step; weekly cap one per vehicle except a paper on or after expiry day.
- **AI features** (design Phase C) are not part of this change.

## 2026-11-29 — My Garage AI phase 1 (paper reading, summary, grounded questions)

Built per `docs/research/my-garage-ai-features.md`: Haiku 5.5 for all three, Sonnet 5.5 only as a single retry of a low-confidence paper read (not Opus; the research found no feature that justifies it). Caps: monthly cost per vehicle INR 10 (admin `garage_ai.vehicle_month_cap_paise`, fail closed), site daily calls 1000, per person per day asks 20 / paper reads 10 / summaries 10, all admin-editable. Rules enforced in code, not by prompt: numbers cut to the last four characters on input and on every model output, Aadhaar photos rejected, summary sentences and answers without a valid record citation dropped or replaced by a fixed "not in your records" text, diagnosis questions refused with an inspection suggestion, nothing saved by the AI routes, prompts and answers never logged. Off by default (`GARAGE_AI_ENABLED`). The cost counter is a fixed window per (vehicle, IST month) on the shared rate limiter; it reserves the worst-case estimate before a call and does not refund. Open: provider data terms review (Q-GARAGE-AI-1).

## 2026-11-29 — Rider invite on WhatsApp only after an application (founder, Q-WA-INVITE option 1)

- Meta rejected `partner_delivery_invite` (en/hi) as `INCORRECT_CATEGORY` (a cold invite reads as marketing). Founder chose
  option 1: the WhatsApp message goes only when the invite follows the person's own rider application, worded as a
  status update on their application ("application PA-… is approved, sign in within N hours to add your documents"; the first two wordings were also auto-rejected as INCORRECT_CATEGORY), new utility template `partner_delivery_approved`. Direct
  invites to people who never applied get email (if given) and staff share the link themselves; no marketing template.

## 2026-11-29 — Admin → My Garage (builder, admin side; spec 08 "My Garage")

- **Two new permissions, not an existing one:** `garage:manage` (catalogue and paper lead days: super admin, catalogue manager) and `garage:review` (owner flags and suspect odometer readings: super admin, operations manager, support agent). No `catalogue:write` exists; `products:write` is about products and would let product editors change safety intervals.
- **No city scope:** vehicles belong to no city (spec 15), so both permissions need an all-cities grant (`requireAllCities`, like staff and audit); city managers and city-scoped custom roles do not get them.
- **A void is an append-only row, never a delete or an edit:** `vehicle_part_check_reviews` (migration 0124) for part checks, the existing `vehicle_odometer_reviews` for readings; readers skip voided entries. A job record (service request) cannot be voided, only kept. One decision per flag; reason is always a code from the shared list.
- **"Edited by staff" = `updated_by` is set**, which is exactly what `db:seed:garage-parts --update` already respects. Segment, code and unit are not editable (a check stores its unit; reminders and flags point at the code).
- **Notices:** owner always (`garage.flag_kept` / `garage.flag_voided`), workshop people only on a removal (`garage.entry_voided`); texts carry the make and model only, en + hi.

## 2026-11-29 — My Garage to be rebuilt to the approved demo; AI P2; PIN boundaries (founder, ~13:45 IST; IN PROGRESS, not built yet)

- **Correction of a lead blunder:** the founder said "we will still go with our design" (the night-garage demo
  `docs/design/my-garage-2026-11-28/index.html`, published https://claude.ai/artifact/4VjZ7gByBJy6z4QW6d7QHY). v3 was
  shipped as site cards inside `/account/garage`. Founder: "MAKE SURE IT DOESNT HAPPEN AGAIN AND IF URE IN DOUBT JUST
  ASK ME RIGHT AWAY". Rule (memory ask-when-in-doubt, advisor checklist): build the named artifact faithfully; ask when
  his words allow two readings; never drop an item of his list without asking.
- **Decided (AskUserQuestion 13:45):** My Garage is its **own full-screen page** like the demo (its own top bar with
  back to MechDost, no site header, no bottom tab bar, no account menus); the **demo look in light AND dark** (follows the
  site theme); old `/account/garage` and `/account/vehicles` links go to the new page.
- **AI:** all 9 founder features get built. The 5 that were postponed without asking (quote check, voice job card,
  photo part check, message draft, upsell guard) are built now; everything stays OFF until switched on. Voice job card:
  founder "you can build it but we will turn it on later" (amends Q-STT-1 for the workshop job card only; provider
  behind an interface, Sarvam default adapter).
- **PIN lookup:** founder "Build it now": "use my location" uses the Department of Posts 2025 PIN boundaries (BharatViz
  mirror, OGD India) for an exact PIN; near a boundary or in PINs without a polygon it still asks.

## 2026-11-29 — Mechanic Network: the parked approved improvements are built (builder G5; migration 0129)

- **Reversal of a lead blunder.** The founder approved "all ranked improvements" (2026-11-27 night); five of them had
  been parked behind questions with "default: not built" (Q-U-B9, Q-U-G14, Q-U-G15, Q-U-B12, Q-U-LEAD8). Approved items
  are never dropped: they are built, and only a real unknown goes to the founder.
- **SIM-B9 (data model).** One queue item per item and reason: `ustaad_report_reporters` (migration
  `0129_ustaad_report_reporters`, journal idx 123, after 0127/0128; these are other builders'). The first reporter owns the report
  row, clock and code; later reporters of the same target and reason while it is open or in review are added to the table
  under an advisory lock; a different reason, an automatic hold or a legal intake stays its own item. Every reporter
  hears the outcome; a dismissed minor/NCII item counts toward each reporter's false-report strike. Existing duplicate
  items are left as they are (no data rewrite).
- **SIM-G14.** Counts only (members now, joined today / 7 / 30 days in the India day, active in 7 days, per city),
  `ustaad:moderate` or `ustaad:read`, inside the grant's city scope.
- **SIM-G15.** Targeting uses the existing `city_ids` / `segment_codes` columns (the serve query already honoured them).
  Who may set it: `ustaad:promotions` (marketing, super admin), which may now also read the city list. Never on anything
  sensitive (SR-42 unchanged).
- **SIM-B12.** Takedown item search by handle, name or words; a private message is found by its sender only and its text
  is never searched or shown (SR-38). A person is acted on from Members.
- **SIM-LEAD-8.** Google allows hiding the badge when its sentence and links are shown: done on sign-in and the
  application-status phone step, in English and Hindi.

## 2026-11-29 — Rider applications need sign-in; rider lapse test paid by the founder (founder, ~14:20 IST)

- **Rider application:** founder chose "Ask them to sign in to apply": the rider form requires sign-in (phone proved by
  the sign-in code); the reference shows on screen, on the tracking page and by WhatsApp to that phone (and email if
  given). The signed-out public application path is retired (the byte-identical anonymous answer and the per-email limit
  go with it). Replaces the signed-out email-only path of Q-DC-2.
  **Status: BUILT 2026-11-29** (builder G6, branch not merged; spec 24 "Rider applications need sign-in"): the apply page shows a
  sign-in prompt when signed out and the form (phone from the account) when signed in; `POST /v1/delivery-agent-applications`
  now answers `401 AUTH_REQUIRED`; Turnstile, per-IP / per-phone limits and the `DeliveryAgentApplySubmit` schema are removed;
  the per-address email limit stays on the signed-in path; the claim rule for older unowned applications is unchanged.
- **Rider offer-lapse live test (Q-DC-B11-RUN):** founder: "tell me when to pay and ill pay the 1 ruppee fee". Lead tells
  him when everything is ready (rider delivery on for the test, agent online), he pays ₹1 from test account 01, lead runs
  the lapse test and refunds.

## 2026-11-29 — My Garage is the full-screen page /garage in the demo's night-garage look (founder; builder G1)

Founder: "go with our design" (the My Garage demo), "my garage should only open my garage thingy", answers "Full-screen like the demo" and "Demo look in light and dark". This **replaces** the account-section placement and site-card look of the earlier 2026-11-29 My Garage entries (the data, API, scoring, consent and reminders decisions there stand).

- Route `/garage`; not an account section; no site header, strip, footer, bottom tabs, assistant or account menus (marker `data-garage-shell`). Old `/account/garage` and `/account/vehicles` redirect permanently.
- **New fonts and colours (hard rule 2, scoped to this page only):** Bricolage Grotesque (headings) and Inter (text) via `next/font` in `garage/layout.tsx`; colour tokens `--g-*` in `garage.css` (dark: night #06090f, panel #111a2b, lamp #ff6a2b; light: the site's navy-tinted page with white panels, buttons #d2461a so white text stays 4.5:1). Contrast asserted by `apps/web/test/garage-tokens.test.ts`.
- Light theme keeps the bay a dark room (the work light needs it); everything else flips with the site theme.
- Shelf = links into the shop narrowed by segment (no per-model fit data exists, so no "fits your Activa" claim); typical costs and legal fines are constants for now (Q-GAR-COST, Q-GAR-FINE in questions-for-user).
- Paint colour is a look kept in the browser (the vehicle API has no colour field; Q-GAR-PAINT).

## 2026-11-29 — My Garage v4 approved for release (founder, ~15:30 IST)

- Founder saw the screenshots (demo vs rebuilt, light and dark): "Yes, ship it".
- Shelf: "Link to shop for now" — no "fits your model" claim or prices until model-fit data exists (Q-GAR-SHELF closed).
- Typical Raipur cost and the paper fine amounts: founder "decide later" — the built-in guide numbers labelled "a rough
  guide" stay meanwhile (Q-GAR-COST / Q-GAR-FINE stay open).

## 2026-11-29 — Exact PIN from government boundaries; the 150 m border rule (founder: "Build it now")

Replaces the interim of 2026-11-28 for served cities where a polygon exists. "Use my location" asks `GET /v1/geo/pincode-at`: a point inside exactly one Department of Posts 2025 PIN polygon (table `pincode_areas`, migration 0128) and more than 150 m from its edge fills that PIN (editable). Within 150 m of an edge (the file is simplified), or in no polygon, the person still picks, with the polygon's PIN first. Polygons are data in our database (admin can replace one PIN's outline by GeoJSON upload, `cities:manage`, audited; map editing later), seeded add-only. The 2026-11-28 ruling (never guess) stands: the polygon is not a guess, the nearest centroid still is. Q12-B (paid provider) is no longer needed for Raipur; it stays for cities without polygons. Data: GODL-India, attribution stored per row; the mirror's own terms are queued (Q-PIN-2). Migration number 0128 (0127 left for another builder).

## 2026-11-29 — My Garage AI, second batch built (quote check, upsell guard, message draft, photo part check, voice job card)

Founder (2026-11-29 04:05 list; 13:45: voice "you can build it but we will turn it on later"). Built, all OFF (spec 18 "second batch").

- **Code decides, the model reads.** Verdicts, price ranges, upsell notes, names, amounts and the person-facing wording are computed or chosen in code; the wording is fixed locale strings keyed by a code (en + hi), so the model cannot accuse a workshop. This is stricter than the research's "model phrases": a counsel-reviewable fixed text beats generated prose where a workshop's reputation is involved.
- **Quote range only from our own approved estimate lines, at least 10 comparable lines** (admin floor 10), last 12 months, the person's city; otherwise "not enough data". Catalogue MRP is not used yet.
- **Upsell notes never touch safety-critical parts except "done recently"**; notes cite a record and never block.
- **Photo check is an `estimated` signal in its own append-only table** (`vehicle_photo_signals`, migration 0127), read by no score, status or reminder; "looks fine" needs a clear photo and zero observations; doubt is "cannot tell". Sonnet 5.5 is used (research 4.7), Haiku is too coarse. The research had put this "later"; built now on the founder's instruction, off by default.
- **Voice: audio is never stored** (memory, one vendor call, dropped). No price field exists in the voice lines. Sarvam REST (`saaras:v4`, clips under 30 s) is the default adapter and OpenAI transcription the config-selected alternative; this supersedes "no speech-to-text" for the workshop job card only (the Ustaad ruling of 2026-11-28 is unchanged). Longer notes need Sarvam's Batch API (later).
- **Message draft is copy-only.** No send path exists yet (no outbox template for workshop free text; WhatsApp needs Meta-approved templates): Q-GARAGE-AI-3.
- **Workshop use needs the customer's `garage_ai` consent**, fail closed; a booking is not that consent. Workshop features are paid by the platform per workshop per month (`garage_ai.workshop_month_cap_paise`, INR 150) until the "who pays" question (research section 7, item 4) is decided.
- Migration drift: `drizzle-kit generate` also re-emitted the `consents_purpose_valid` constraint (the schema list had grown past the last snapshot); kept as generated so the snapshot matches.

- **Metering is measured on the server (security review 2026-11-29):** voice length from the audio container (webm, ogg, mp4 only), PDF pages counted from the file (at most 3), the client's numbers can only raise a reservation, and each reservation is settled to the real token or vendor usage. `RateLimiter` gained an optional `credit` (memory and Redis).
- **Round 2 (2026-11-29):** no PDF library: plain single-revision PDFs only (anything with object streams, updates, encryption or active content is refused); voice ceiling 8 KB/s with the recorder asking for 32 kbit/s; refunds only for calls that were never billed, usage charged when the provider answered, reservation kept when billing is unknown.
- **Round 3 (2026-11-29):** quote PDFs are capped at 400 KB and always reserved at the worst case of 3 pages; the page count is only a refusal rule, never the basis of cost.

## 2026-11-29 — My Garage AI research applied: poppler PDF reader, fair-price rules, grounded-answer checks, Sarvam hints, paper validators, 100-question eval set (founder ~17:10 IST: PDF reader "Build it now", photo part check "Keep it built but off", research improvements "Yes, apply them now"; builder G7)

All AI stays OFF (`GARAGE_AI_ENABLED` and every `garage_ai.*_enabled` switch default false). Evidence: `docs/research/my-garage-ai-how-to.md` and `my-garage-ai-market-scan.md` (on `main`). Spec 18 "Research applied".

- **The model never sees a PDF.** `apps/api/src/garage-ai/pdf-reader.ts` runs poppler (`pdftotext -f 1 -l 3`, then `pdftoppm -f 1 -l 3 -png -scale-to 1568` when the text layer is poor) as a limited child process and sends the model only text or at most 3 page images; the cost is bounded by what WE rendered. `poppler-utils` is installed in the API image, PINNED (`ARG POPPLER_UTILS_VERSION`, Debian bookworm security build; a stale pin fails the build); it is a system package, not an npm dependency (`docs/research/security-vulnerabilities.md` "Dependency check: poppler-utils"). Sandbox: no shell (`execFile`), 10 s timeout, `prlimit` (else `ulimit`) address space 400 MB / 10 s CPU / 20 MB file size, emptied environment (PATH only), private `mkdtemp` directory removed in `finally`, 4 MB output ceiling, one PDF at a time per process, runs as the non-root `node` user on the read-only container with the `/tmp` tmpfs. The 400 KB cap and every structural refusal stay. The reservation is the true worst case: 3 images at `IMAGE_TOKENS_ESTIMATE` (3,300 each, raised from 2,000), settled to real usage.
- **Free `count_tokens` pre-check** (SDK 1.3.0 `messages.countTokens`) on every quote read: the exact payload is measured before the paid call and refused above 9,000 input tokens (`PDF_TOO_LONG`, nothing billed, reservation returned). A failure of the count call fails closed.
- **Every image sent to a model is at most 1,568 px on the long side** (`processPhoto(..., { largeEdge: MODEL_IMAGE_EDGE })` at the three AI upload doors); before this it was 1,600 px.
- **Fair-price range** (`packages/db/src/repo/fair-price.ts`): at least 10 approved lines from at least 3 different workshops (admin `garage_ai.quote_min_samples` can only raise the floor of 10), no workshop above 40 % of the sample (extra rows dropped, newest kept), log scale with Tukey 3 x IQR outliers dropped, p25 to p75 (median between) rounded to INR 10, last 180 days (was 12 months), suspended workshops excluded; thin evidence shows nothing. **Labour and parts are not separated yet**: estimate lines carry no labour/parts kind (queued Q-GARAGE-AI-5).
- **Grounded answers** (`grounding.ts`): the model returns `citations: [{record_id, quote}]` (replaces `cited_record_ids`); each quote must be a verbatim piece of the record it was shown (or its date); any invented citation refuses the whole answer; every number and date in the answer must appear in the cited records or be computed by code from them (differences, sums, days between dates and from today); otherwise the fixed "not in your records" text. The model is told not to do arithmetic; code only verifies it.
- **Sarvam** (parameters verified on the live API reference 2026-11-29): `language_code=hi-IN`, `mode=codemix`, `keyterms` (JSON array, up to 50 terms of 64 characters, saaras:v4 only) from the workshop's catalogue part names plus common brands; `GARAGE_STT_HINDI_HINTS=false` returns to auto-detect. The OpenAI adapter stays as the configured alternative (worst Hindi result in the one independent benchmark).
- **Paper reading is a draft the customer confirms** (the UI says "Nothing is saved: check the fields, then add them in Papers"): code validators after the model: registration normalised and checked against the standard shape with a state/UT code list or the BH series (invalid = not returned), Devanagari date digits, validity span per kind (insurance over about a year, PUC outside 3 months to 3 years, licence over 40 years are returned empty for the customer to confirm), licence and insurance number shapes. The state list, licence shape and long-term insurance spans are UNVERIFIED against the gazette/IRDAI; they only ever ask for a second look.
- **100-question eval set** (`apps/api/src/garage-ai/eval/`, `pnpm --filter @mechdost/api eval:garage-ai`): 8 synthetic vehicles, slices A25 B20 C15 D20 E10 F10, 30 held out as the test split, code grading, release gates from the research. Needs `ANTHROPIC_API_KEY`, refuses to run when `CI` is set, `--dry-run` prints the cost (about INR 18). The set itself is unit-tested without a model (`test/garage-ai-eval-set.test.ts`).
- **Photo part check stays built and OFF** (founder). Not changed here.

## 2026-11-29 — PINs 492006 / 492007 / 492017: keep the 2025 map (founder, ~18:10 IST)

- Lead found outlines for all three (and 492011) only in an older DoP generation (~2019, GitHub mirror
  tanaygshah/India-Pincode-Boundary-Data, no stated licence). The 2025 DoP polygons cover those areas as 492001 (Telibandha /
  Ravigram), 492004 + 492014 (VIP Colony / Khamardih) and 492014 (IBC Raipur / Ashoka Heights).
- Founder: "we can keep the latest one tho the customers can correct it well ofc". The old outlines are NOT loaded; the PIN
  field stays editable after auto-fill. Q-PIN-1 closed.

### 2026-11-29 (night): My Garage loads in one call; slow loads give up after 8 s; menu says My Garage (builder G8)

- **Decided:** `GET /v1/me/garage/full` (every vehicle's `GarageDto`, one answer) replaces the list plus one call per vehicle in the web; old routes kept. A garage load longer than 8 s shows "Still loading… / Try again" instead of an endless skeleton, and the skeleton draws the real layout. The header account menu row is "My Garage" (click id `menu_garage`) and opens `/garage` only (founder: "my garage should only open my garage thingy"). `/garage` is not a header/tab-bar audit route (full-screen page, no site chrome). Spec 01 and 16 updated.

## 2026-11-29 — Signed-out account page: one sign-in card, no device lists (founder: "this looks very ugly pls fix")

A signed-out `/account` (any section) shows one centred sign-in card only. Dropped: the "Welcome back." intro for signed-out visitors, empty, loading or failed "On this device" lists (amended the same evening after CI demo flows failed: lists with at least one row still show under the card, so a guest finds the order or quote placed on this device) and the sticky "You were signed out on this device" banner: that note now shows only within 5 minutes of a real session end in the same tab. Spec 01 updated.

## 2026-11-29 — Ustaad header uses the square mark under 480 px (UI state audit)

At 320 px the 121 px wordmark plus Messages and the bell left about 49 px for "Mechanic Network", which printed under the Messages button. Under 480 px the header shows the MechDost square mark (`/brand/mechdost-mark*.svg`, same light/dark swap) and drops the divider; the wordmark returns at 480 px. No new colours or fonts.

## 2026-11-29 night — My Garage fix batch from the live simulation (`docs/qa/2026-11-29-my-garage-simulation.md`)

- **Next service from any service on record:** `GarageDto.nextService` (dueKm, dueDate, status) is computed from the last MechDost job or owner entry whatever its status; the reminder still appears only once due. A logged service now fills Next service and Road ahead (B1). Servicing health still needs two services on record (the stated rule); the bar now says so.
- **AI off means no Ask tab:** the Ask tab (every AI tool and the AI consent naming the provider and processing outside India) shows only while AI is on (B3). The web has no AI status call yet (`aiEnabled` is false in the web data layer): switching AI on needs that wired first (added to the AI switch-on list).
- **Reminder channels start off** (`REMINDER_DEFAULT_CHANNELS = []`), as the screen says and as the approved demo starts; every channel is an opt-in. Owners who never chose get no reminders until they switch one on (B6). Supersedes "in-app, push, email on until opted out".
- **Papers score = mean of the four core papers** (insurance, PUC, RC, road tax; design spec), a paper not added yet counting 0 once any paper is added; none added = left out (B10).
- **Scooter or motorcycle:** the vehicle API takes `bodyStyle` (two-wheelers only; dropped when the type changes); the add flow asks it (guessed from the model, changeable); a two-wheeler without one is guessed from its model name, so existing scooters get the scooter parts list at once (B7). No migration or seed change needed (the `2w_scooter` catalogue rows already exist).
- **Remove a vehicle:** confirm in the row, then a 6-second Undo before the delete is sent (sent at once if the page closes) (B1b). "My vehicles" is a garage sheet of full-width rows; add and edit are one form (I2).
- **Cart saving:** the estimate already counted the waived delivery (by design, 2026-11-26); the cart now says "₹349 below the printed MRP + ₹40 free delivery" when delivery is part of it (B12).
- **Addresses "Use my location"** fills an empty PIN with the exact PIN, or offers the nearest PINs near a boundary; never overwrites a typed PIN (B11).
- Smaller: date wheel line height (B4), health ring label inside the circle and no dot without a score (B5), no "vs last year" without last-year data (B8), any year and the odometer in the add flow (B9, I5), variant in the bay title, fuels by type, more makes and models (I10), one empty message when nothing is planned (I3), unchecked parts collapse to one line (I4), dark loading bay (I7 part), spend bars named by hidden text (axe 2.5.3 on 14 audit rows).

## 2026-11-29 night — My Garage leftovers: parts done at a logged service, earlier load, print sheet, motion

- **Parts done (I1):** an owner-logged service may name the parts done; each becomes an owner part check in condition **good** (85 % life on the service day), "Added by you", in the same transaction. Chosen over a "new = 100 %" reading because the owner's word is lower confidence than a workshop measurement and the bucket scale already exists (no schema change). A part the vehicle does not track refuses the whole entry.
- **Earlier load (I7):** the garage request starts when the garage code loads on `/garage` (real mode), not after hydration; the first load reuses it for 10 s. Hover prefetch from the menu was not built: it would load Firebase for signed-out visitors.
- **Print sheet (I8):** A4 record with a MechDost header, plate masked to the last four, the four core papers always (added or "Not added"), checked parts only plus a count, the service log; no empty columns.
- **Motion (founder: "cooler designs and animations"):** work-light strike on bay open, glide on bay switch, one short rise of the right-hand cards on first paint, a small settle on ticked options. Same tokens and look as the approved demo; transform and opacity only; reduced motion turns all of it off. No count-up on numbers (screen readers and the audit read the final value).

## 2026-11-30 — Privacy banner paints with the page; assistant button hidden while it is open (speed pass)

The banner is server-rendered for every visitor and shown by CSS only when a pre-paint script (`lib/consent-init.ts`, like the theme script) finds no valid choice on this device; after hydration the banner component decides as before. While the choice is open the "Ask MechDost" button is hidden instead of riding above the banner (moving it after hydration was the site-wide layout shift, CLS 0.078 at 390 px). Why: CLS budget 0.05 and phone LCP (the banner text was the largest paint and waited for hydration). Supersedes the 2026-11-15 "launcher rides above the banner" rule; one floating thing at a time still holds. Report: `docs/qa/2026-11-30-signed-out-speed-pass.md`.

## 2026-11-30 — My Garage: paint on the account, monthly km reminder, rolling odometer, set-up strip (founder)

Founder: "yes we can save the vehicle colour to our account instead of the device, yes we can do the monthly reminder to update the km and odometer digits that roll when km changes yea" (answers Q-GAR-PAINT; approves the r2 simulation items). The paint is a fixed id list (`GARAGE_PAINTS`) in `vehicles.colour` (CHECK, migration 0130), moved from the device once. The km reminder is a fourth reminder kind `km`, keyed by the IST month (at most once a month per vehicle), on the existing opt-in channels and weekly cap, never WhatsApp (Q-GAR-2), and only for a vehicle with at least one reading. The odometer digits roll (0–9 strips) instead of flipping. The set-up strip's "hide" stays per device (no account column; listed in spec 01). Spec 01, spec 10, spec 12.

## 2026-11-30 — Staff chrome on phones, account tiles, line icons on home tiles (founder)

From the visual review (`docs/qa/2026-11-30-visual-review-findings.md`), the founder approved all four "for your call" items:

- **Staff and partner pages on phones** (`/admin/*`, `/partner/*`, below 760 px): a slim footer (privacy policy, privacy choices, copyright, language, theme) instead of the shop footer with the WhatsApp help card and link columns; the announcement bar is hidden; the admin title moves into the sign-out row (`PortalGuard phoneTitle`), so two rows of chrome come before the console instead of four. From 760 px nothing changes. Chosen by route segment in `components/site/footer-gate.tsx` (server-rendered both ways, no flash).
- **Account overview tiles** share the row at every width (columns = number of tiles), no empty slot.
- **Home page: line icons on the tiles** (category tiles, "shop by vehicle", trust strip, order route) instead of emoji — replaces the 2026-11-01 / 2026-11-23 rule that allowed emoji in home tiles. An emoji the admin saved in the home layout still wins for that category (hard rule 8). Emoji stay where they are not home tiles (shop filters, cart) until reviewed.

## 2026-11-30 — No per-area CSS split for now

Built and measured a split of the global Tailwind sheet (storefront-only utilities inlined everywhere, a second sheet for
the admin, partner and Ustaad layouts). Storefront pages save ~5 KB gzip with no measurable phone LCP change (interleaved
A/B, 8 runs per page), while admin, partner and Ustaad pages would carry ~16 KB gzip more and a maintained list of shared
area files. Not shipped; numbers in `docs/qa/2026-11-30-signed-out-speed-pass.md`. Revisit together with removing the
second copy of the inlined CSS from the page data.

## 2026-11-30 — Mechanic Network only for workshops and approved mechanics (founder)

Founder: "workshops and mechanics would only be able to access that network … the ones who applied as mechanics and
workshop"; answers: workshop **owner + staff** (each with their own login); existing unlinked members (the 7 QA test
accounts) are **linked, posts kept**; QA test posts **kept for now**. Built: shared rule `ustaad/eligibility.ts`, db
`ustaadEligibilityOf` (workshop_owner/workshop_staff on a non-suspended workshop, or an approved mechanic application
filed by the account — never matched by a typed phone), enforced in the API at join, `/ustaad/me` (403
`USTAAD_NOT_ELIGIBLE`) and every member route (generic 404 when the link is lost; content kept). Staff preview without
a link; staff need a link to join. Combines with `ustaad.access`/testers: testers still need a link; `open` = any linked
account. "Apply as a mechanic" became a real signed-in application in every access mode (supersedes 2026-11-26
"Apply as a mechanic follows ustaad.access" and the 410 `MOVED_TO_USTAAD`), approved by staff with
`approve-mechanic`. The 6 unlinked QA accounts were linked by `packages/db/scripts/ustaad-link-testers.ts` (approved
mechanic applications by QA Admin with a reason; 0004 is a workshop owner); afterwards 7 members, 0 unlinked. No
migration.

## 2026-11-30 — Mechanic Network entry points on the main site (founder: "mechanics can atleast find the mechanic network easily")

New public page `/mechanics` and links to it from the header ("Mechanics"), the home audiences band (fourth card), the
footer "For business" column, the account menu (customers and workshop accounts) and the workshop portal Today tab.
The page always says honestly whether the network is open and picks one primary action per visitor (apply, sign in,
open). It changes spec 23 § 4a, which kept the main site silent about the network during `off`/`staff_preview`: the
founder wants mechanics to find it now. Gate unchanged (the API decides access; the page only links). Header label is
the short "Mechanics" / "मैकेनिक" so the seven header items still fit at 1440 px; the page and menus say "Mechanic
Network". Spec 23 § 4b, spec 12 click ids.

## 2026-11-30 — Global CSS as a cached file, not inlined

`experimental.inlineCss` is off. The flag duplicated the ~150 KB stylesheet in every HTML response (`<style>` + RSC payload, a documented Next.js limitation) and the copy was never cached. Interleaved A/B, 12 runs per page at 390 px / slow 4G / 4× CPU: HTML gzip halves, `/hi` LCP 3,558 → 2,764 ms (10/12 pairs), first paint earlier on `/`, `/hi`, `/shop`, no page measurably worse; repeat visits move 16–75 KB less. Supersedes the 2026-11-01 inlining choice (made when the sheet was ~7 KB gzip). Details: `docs/qa/2026-11-30-signed-out-speed-pass.md`.

## 2026-11-30 — Mechanic Network redesign approved (founder) and the build order

The founder approved the redesign prototype `docs/design/ustaad-2026-11-30/` (artifact shared 2026-11-30) and answered:

1. Tool strip row **Like · Kaam ka · Replies · Save · Share** is right.
2. **Double tap = Like.** Like (appreciation) and Kaam ka (useful, gives Izzat to the author, spec 23 § 9.1) stay two
   separate actions; the founder asked whether they are the same — they are not, and the strip keeps both.
3. The **Izzat chip** stays in the network header on every screen.
4. Medal earned, best answer and level up are **full-screen moments** like the preview.
5. Colours approved: held medals bronze / silver / gold; level emblems **Chhotu steel → Naya bronze → Pakka silver →
   Bada gold → Master orange enamel**.
6. Build the **"1 new post" chip** and the **"author is reading" live dot**.
7. Build order: **tool strip + replies sheet → photo viewer → Me/medals → Home → Profile.**

Builder's rulings (2026-11-30, within the approved design):

- **Medal metal by badge kind**: badges have no tiers in the data, so a held badge's metal follows its kind — `level`
  gold (with orange enamel), `speciality` silver, `fun` bronze (`medalMetal`, `packages/shared/src/ustaad/medals.ts`).
  The prototype's speciality steps Shuru → Pakka → Mahir as metals were **not built** here (no job promoted a step);
  superseded the same day by "Speciality steps built" below.
- **Progress on not-yet medals** comes from the award job's own facts (`badgeFacts` → `badgeProgress`); one-step badges
  (first post, founding) show "Not yet" without a bar. Never an invented number.
- **Moments play once per device**: a level reached and badges awarded in the last 14 days, from `levelSince` and the
  award `awardedAt` (`celebrationsDue`); what has played is remembered in `localStorage` (a convenience: losing it at
  worst replays a recent moment). Chhotu and "waiting for verification" never get a level-up moment.
- **Order adjusted for a parallel fix:** the founder-video bug fixes (action bar, photo viewer, story row, dock) were in
  flight in another change, so Me/medals shipped first to avoid building the tool strip and viewer twice.
- **Tool strip words (2026-11-30):** the approved strip shows icon + count on one line (Share keeps its word); the
  word of each action is in the button's accessible name ("Like, 12 likes"), so the visible count is part of the name
  (WCAG 2.5.3). This replaces the 2026-11-27 QA-simulation layout "a word under every action" by the founder's approval
  of the prototype row.
- **Double-tap thresholds (2026-11-30):** `DOUBLE_TAP_MS` 250 → **300 ms**, plus **24 px** between the taps and each tap
  **under 10 px and 400 ms** (`isDoubleTapAt`, `useDoubleTap`). Works on the words and the photos; a mouse uses the
  browser's double click (desktop), with the Like button the primary way. The photo-open delay follows the window.

## 2026-11-30 — In-app PDF viewer (founder: "u need to have inbuilt pdf viewer too") and the restyled photo viewer

- **What:** a PDF post opens inside the Mechanic Network instead of leaving the app. Phone: full screen, pages scroll,
  pinch or the buttons zoom (1–3×), swipe down at the top closes; computer: a centred lightbox with page and zoom
  buttons and ← / → / + / − keys. Counter, page count, Download (the existing signed attachment) and Share (the file,
  where the phone supports sharing files). Event `ustaad_pdf_opened {pages}`. The photo viewer is restyled to the
  approved prototype: "2 / 4" counter, pinch zoom 1–3× with drag, swipe down that follows the finger, zoom buttons on
  computers, a heart on double tap (the card likes the post).
- **Amends SR-16 ("PDFs only ever a download from the docs host, never rendered inline").** The docs host stays exactly
  as it was (a cookieless download, attachment, sandbox). The viewer gets the bytes from a new member route
  `GET /v1/ustaad/media/{id}/pdf`: the same read check as a signed URL, rate-limited like it, `application/octet-stream`,
  `attachment`, `nosniff`, `private, no-store`, the API's own `default-src 'none'` policy, refused above 16 MB. The page
  draws them with pdf.js 6.5.438 (`pdfjs-dist`, exact pin) in a Web Worker served from our own `/vendor/pdfjs-<version>/`
  (copied at build, like the map worker): no XFA, no annotation scripting (the QuickJS scripting files are never
  copied), no remote fonts or CMaps, fonts and image decoders only from our origin, `stopAtErrors`, image and canvas
  caps, only the visible page and its neighbours drawn. pdf.js 6 has no `eval` font path (the CVE-2024-4367 class), so
  the old `isEvalSupported` switch no longer exists. A file that is not `%PDF-` or fails to parse shows "can't be shown
  here" with the download. New accounts' PDFs stay pre-moderated until the sanitiser and antivirus exist (Q-U6).
- **Why this is acceptable:** the risk SR-16 guarded against was the browser's own PDF plug-in rendering a hostile file
  on a site origin with cookies; pdf.js runs the parse in a worker with no DOM, the result is pixels on a canvas, and
  the API origin never renders the bytes. Firefox ships the same engine as its built-in viewer.
- **Replies sheet without "Best first" (2026-11-30):** the prototype's replies sheet showed a best answer pinned first
  and a Best first / Newest sort. Post comments have no best answer and no useful count in the data (only Q&A answers
  do), so the post replies sheet keeps time order and the **brass best-answer frame is built where best answers exist**
  (the Q&A thread). Everything else of the prototype sheet is built: grab handle, rail, rank tags, voice waveform,
  pinned "Reply as <name> · <level>" composer with photo and hold-to-talk mic, and a right-side panel from 1024 px.

## 2026-11-30 — Mechanic Network redesign, Me and Profile (builder D, within the approved prototype)

- Profile shows **Izzat** and the **held medals** of the member (new `ProfileView.izzat` and `ProfileView.medals`,
  read-only; revoked awards never). The approved prototype shows both on the profile card; no phone, garage or
  location is added (SR-34).
- Profile actions are **one row: Follow · Message · more**; **Connect moves into "more"** (with Mute, Block, Report),
  as in the prototype. This replaces the founder-video layout (Follow across the top, Connect · Message · more under it).
- **Tabs Posts / About** on Profile; the prototype's third tab "Best answers" waits for an API that lists a member's
  best answers (not invented).
- The ID card is a fixed navy pass in both themes (like the metals; white text on navy, AA); everything off the card
  uses theme tokens.
- My choices consent labels shortened with a hint line (same meaning, same consent purposes): "Keep my voice notes" /
  "Stored so others can play them on your answers."; "Better spelling fixes" / "Sends your typed text, phone numbers
  hidden, to the correction service."

## 2026-11-30 — Mechanic Network Home redesign: builder C choices (founder approval of the prototype)

Built from `docs/design/ustaad-2026-11-30` (founder: build it; "1 new post" chip and "author is reading" dot approved).

- **Every number is real.** Izzat chip = `GET /ustaad/me/card` izzat; tile counts and "N questions near you" = the first
  page of `questions?filter=for_you` (unanswered, not mine) and of open jobs, shown as "n+" when more pages exist,
  hidden at 0. Loaded one after the other (shared pool rule), remembered for the tab (social-cache, cleared on sign-out).
- **"1 new post" chip** = the existing `/feed/fresh` poll (90 s, paused when the tab is hidden or data saver is on),
  restyled in accent with the real count. The Firebase RTDB live channel is still not created (Q160), so polling stays.
- **"Author is reading" dot and live reply counts: not built.** They sit on the post card and need true presence; without
  the RTDB channel there is no honest source, and a "replied in the last N minutes" fallback needs a new post field.
  Queued for when RTDB exists (or as a card field in the tool-strip/replies step).
- **"Not my line"** hides that question for this tab only (memory), never sent: no server-side skip list yet.
- **Trending tags rail: not built** (no API). The right rail (≥ 1024 px, 280 px, sticky) has the waiting question and
  jobs near me; the network nav is the left rail.
- **Pull to refresh**: touch only, from the top of the page, 70 px threshold, reloads the Home lists in place through
  one window event; keyboard and mouse users have the chip and a normal reload.

## 2026-11-30 — Mechanic Network: no "author is reading" dot or live reply counts (founder)

Founder (19:00 IST): "the live reading replies is kinda useless we can skip that". The author-reading dot and live-updating reply counts are dropped from the redesign scope (they were not built: no honest data source before the live channel). The "1 new post" chip (real counts, polling) stays.

## 2026-11-30 — Speed round 2: star ratings and hero preload unchanged (measured, no gain)

Rating stars as one CSS-masked element cut the HTML by 79 KB raw but only 2–5 KB gzip, with no measured phone LCP change (8 interleaved runs per page): not shipped, kept on branch `speed2`. The hero photo keeps its preload: React 19 preloads eager images itself and drops `media` on JSX preload links, so a phone-only skip needs `loading="lazy"`, which would slow desktop. Next lever: critical CSS (docs/qa/2026-11-30-signed-out-speed-pass.md).

## 2026-11-30 — Mechanic Network: Kaam ka social proof, post header, honest Kaam ka float (founder + approved prototype)

- **Social proof** (founder: "the Ramesh and 17 others found it kaam ka in the artifact u can copy that too"): `PostView.usefulBy` lists up to three members who marked the post Kaam ka, never the viewer and never anyone blocked either way, muted by the viewer, or not shown (left, banned, restricted); people the viewer follows first, then the most recent. Names and the photo id only (SR-34). Spec 23 does not make Kaam ka marks private (the count is always shown); the founder asked for the names. The line renders only when someone else can be named; the total is `counts.useful`.
- **Post header** like the prototype: the name alone, then the rank plate, the verified tick and "time · area". The post author gains `verified` (the member-card rule) and the coarse `areaLabel`/`areaLabelHi` (already public on the member card); never the garage name, phone or pin.
- **Kaam ka float corrected**: the tool strip floated "+1 Izzat to <author>", but a post's Kaam ka never touches Izzat or levels (spec 23 § 21i-U2; only "helpful" votes on Ask answers earn `helpful_received`). It now says "+1 kaam ka for <author>". **Founder question:** should a post's Kaam ka earn the author Izzat? Default: no (as specified; avoids reaction farming).
- **Home tiles**: the count is a badge on the tile icon so the row stays one line (founder bug); the desktop rail and its job list are one shrinkable column (a long job title widened the page 450–580 px).

## 2026-11-30 — Promote the Mechanic Network on the home page (founder)

Founder: "for the mechanic logins u need to promote mechanic network a lot bit more in the home page and stuff and also even for the users that are signed out like u can promote it a bit like verify as a mechanic and sign up for mechanic network and connect with several other mechanics … properly research for the wording". Built: a `mechanics` home section (signed-out join pitch, member card with Izzat, nothing for customers), stronger `/mechanics` copy, researched wording (docs/research/mechanic-network-promo-copy.md: respect/verification, help when stuck, connect; no earnings promises). The pitch/member split uses a pre-paint `html[data-signed-in]` mark from the existing sign-in hint cookie so the page stays static and nothing shifts. Every root-layout pre-paint script is now in the CSP hash list (the consent script had been missing; harmless today because the live policy still allows inline scripts, but it would have been blocked under a nonce policy).

## 2026-11-30 — Shop crawl path: Load more is a link, ?pages=N its own page, sub-categories in the sitemap (user)

User: "pull the new changes and see what we can do" after Search Console showed 60 indexed and 2,117 "Discovered –
currently not indexed" (mostly `/hi` product pages, never crawled). Cause on our side: a category page linked only its
first 24 products; the rest were reachable only by the "Load more" button (Google does not press buttons) or the sitemap.

- "Load more" is an `<a href="…?pages=N+1">`; a plain click still loads the next page in place (unchanged behaviour,
  `preventDefault`), a modified click opens the link. No new JavaScript.
- `?pages=N` is its own canonical (no longer pointing back to the category; Google's pagination guidance) with
  "… – Page N" / "… – पेज N" in the title (`seo.pageTitle`). Sort and segment parameters still point to the category.
- `sitemap.xml` lists every sub-category with live products (`/shop?category=car-engine-oil`, real data only), so
  every product sits on a short list Google can reach (largest sub-category ~160 products = 7 pages, under the 10-page cap).
- Known gap, not changed here: top-level `home-power` (141 products) is not one of the web's nine category keys, so
  `/shop?category=home-power` shows the whole shop; its products are reachable through the sitemap and the shop list.

## 2026-11-30 — WhatsApp senders wired; My Garage reminders on WhatsApp (founder, Q-GAR-2)

Founder (2026-11-30): yes, My Garage reminders also go out on WhatsApp. Wired, each behind the same gate: the event is sent only when staff switched it on in Admin → Notifications (default off), Meta approved the **recipient's language** (new per-language check `whatsAppEnabledFor`; before, any approved language counted), the person has a phone and has not turned WhatsApp updates off (`notification_preferences` whatsapp/transactional; no row = on).

- Service: `service.proposed` (slot proposed), `service.ready` (vehicle ready), `service.billed` (bill ready), one message per transition (dedupe on the request version).
- Order: `order.delivery_failed` (template `order_delivery_missed`), one per failed attempt.
- My Garage: `garage.paper_due` (paper name from the fixed list + end date), `garage.service_due` (dated services only), new `garage.km_update` (`garage_km_update`, date of the last km reading; submitted to Meta 2026-11-30) — only to owners who picked WhatsApp for reminders, never the vehicle name, the button opens the vehicle, same step dedupe and weekly cap as the bell and email. Part reminders have no WhatsApp template.

## 2026-11-30 — My Garage: "Add vehicle" starts empty (founder, Q-GAR-ADDPRESET)

Founder: "start it empty". The add-vehicle wizard no longer pre-picks TVS Jupiter, 2024, petrol (the approved demo did; the simulation found a hurried owner could save the wrong vehicle). Type, make, model, year and fuel start unset; Next is aria-disabled with a polite "Choose … to continue" line until the step is complete. No fuel is auto-picked, as every vehicle type offers at least two. Paint keeps its default (a look, not a fact). Editing keeps the vehicle's values. Replaces the demo pre-selection kept on 2026-11-29.

## 2026-11-30 — Kaam ka on a post earns its author Izzat (founder)

Founder (night): "well those should give points aswell right" — a "Kaam ka" (useful) mark on someone else's post now earns its author Izzat, like a "helpful" vote on an answer. Reason `post_useful_received`, admin value `ustaad.izzat.post_useful_received` (default +1, 0 switches it off). Protections: never for your own post; one grant per giver and post ever; only counting Ustaad authors; sponsored/MechDost posts earn nothing; anti-farming caps per giver per IST day (10 across authors, 2 towards one author; admin-tunable); turning it off and the post leaving "visible" write reversal rows. The tool-strip float says "+1 Izzat to <author>" only when the server confirms points were given, else "+1 kaam ka for <author>". Replaces the earlier rule (§ 21i-U2) that a post's Kaam ka never touches Izzat. Spec 23 § 9.1; migration 0131.

## 2026-11-30 — Mechanic Network: photo mosaic in the feed, Home tiles unchanged (founder)

Founder decisions (2026-11-30):

- **Photo mosaic approved.** Feed posts with photos show the approved prototype's mosaic (`docs/design/ustaad-2026-11-30/index.html` `.photos`) instead of the swipe strip: 1 photo full width (its own shape clamped to 4:5–2:1), 2 side by side, 3 or more as one large tile and two stacked in a 4:3 box (2fr / 1fr, 4 px gap, 16 px radius), the last tile showing "+N" for the photos not drawn. Every tile opens the full-screen photo viewer at that photo (the hidden ones are reached by swiping or the arrows there); a single tap waits for the double-tap window, double tap still likes. Before/After template posts keep their own Before | After view. The Previous / Next buttons and the "Photo 1 of 3" line under the strip are gone (the viewer has them).
- **Home keeps 5 quick-action tiles**, "More" included (no change to the shipped Home).
- **Tile counts stay a badge on the icon** (`.u-sc-count`, as shipped in § 21z.6 of spec 23).

## 2026-11-30 — Mechanic Network: speciality steps built, Best answers tab, garage strip hide on the account

- **Speciality steps built** (spec 23 § 9.3 rules; no new founder input needed): thresholds are admin settings
  (`ustaad.badges.speciality_pakka_best` 10, `_mahir_best` 40, `_mahir_askers` 20). The nightly job promotes declared
  specialities only, upward only (a removed answer never demotes; staff can still edit by hand), idempotent by a
  conditional update on the current step, with a member event and an analytics event. No notice is sent for a step
  (the medal case shows it; a notice can be added with a template later). The card shows the step already earned so
  it never lags a night behind. Metals: Shuru bronze, Pakka silver, Mahir gold (approved prototype).
- **Best answers tab** on Profile: real API, the Q&A visibility rule (reach, blocks, removed), 404 for a hidden member.
- **Garage "Finish setting up" strip hide** is kept on the vehicle (`vehicles.setup_strip_hidden_at`, migration
  0132, `PATCH /me/vehicles/{id}` with `setupStripHidden: true`, versioned like every vehicle edit, first time kept).
  The device copy stays for the browser demo and as an instant hide; the account flag wins on a new device.
- **Trending tags** (spec 23 § 21z): decayed uses over 7 days (half-life 72 h), at least 3 uses from 2 different
  members, held/hidden/removed/expired content and left/banned/restricted members never count; all four numbers are
  admin settings (`ustaad.tags.trending_*`). Blocks are not applied because the list carries no post or author (the
  same list for the whole city, cached 5 minutes per city on each API instance). The approved prototype has no
  trending block, so the look follows the rail cards and the approved hashtag style.

## 2026-11-30 — Mechanic Network: My posts and Liked / Kaam ka on Me (founder request)

- **Decision:** Me gets two private lists next to Saved: **My posts** (my posts, questions and answers with status
  live / waiting for check / removed + reason, counts, Open, Delete for live or held posts) and **Liked and Kaam ka**
  (live posts I reacted to, as feed cards). New member-only reads `GET /v1/ustaad/me/posts` and
  `GET /v1/ustaad/me/reactions`; no migration (existing indexes). Spec 23 § 21z.8.
- **Reason:** founder 2026-11-30: "there is no option to see my liked posts or kaam ka posts … and there is no option to
  see my own posts either and like manage them".
- **Not added (no existing rule; would be new permissions):** editing posts, questions or answers; closing a poll
  early; deleting questions or answers. A removed item links to the standing page for the reason and Appeal.
- **Alternatives:** full post cards in My posts (rejected: removed posts' media is archived, and questions/answers are not
  posts; compact rows like Saved show status and counts at a glance).

## 2026-12-01 — Signed-in partners see "Your partner space", not "Become a partner" (founder)

Founder (2026-12-01): partners who are already signed in (shop owner/staff, workshop owner/staff, approved mechanic,
delivery agent) still saw "Become a partner" and "Apply as a seller / workshop / mechanic"; that is pointless for them
and should be something more welcoming. Ruling (spec 07 § "Your partner space"):

- **Where:** the home partner teaser and the `/partners` page show "Your partner space" instead of the pitch: greeting
  by name, role chips, one dashboard button per held kind (main one primary: shop, workshop, delivery, Mechanic
  Network), the status of an open application of another kind ("under review" / "approved, sign in again"), and quiet
  "Also …? Apply" links for the kinds they do not hold. The footer's "For partners" panel swaps each held kind's
  "Apply as …" for that kind's dashboard link.
- **Never an apply link for a held kind;** a workshop already gets the Mechanic Network, so no "Apply as a mechanic".
- **Unchanged:** signed-out visitors, plain customers and staff see exactly what they saw before.
- **Role source:** the `GET /v1/me` grants already read at sign-in (no new API). The web account now stores every
  partner kind (`partnerKinds`), not only the landing role. Open applications come from the two existing
  account-scoped reads (`/me/mechanic-application`, `/me/delivery-agent-applications`), asked only for a partner and
  only for kinds they do not hold. Seller and workshop applications are guest forms looked up by reference, so their
  status is not known on these surfaces (they keep the apply link).
- **No flash, no layout shift, pages stay static:** an identity-free `md-partner` cookie (kinds only, e.g.
  `shop.mechanic`) is read by the existing pre-paint script, which marks `<html data-partner>` only while the
  signed-in hint is set; CSS hides the pitch and shows the slot. Presentation only: portals and the API check grants.
- **No live line** ("orders waiting", "jobs today"): no cheap existing read on these public pages; the dashboards
  show those numbers. Can be added later if the founder wants it.
- **Copy** lives in the locale files (`home.partnerSpace`, en + hi), the same way as the pitch it replaces (that copy
  is not admin-editable today; spec 08 known gap).
- **Customer-copy guard:** `home.partnerSpace.*` is exempt from ruling A's no-shop/seller check
  (`packages/shared/test/customer-copy.test.ts`): it renders only for signed-in partners, like `pages.partners.*`
  (batch merge 2026-12-01).

## 2026-11-30 — Sentry v11 (founder: "yes do the sentry updates too")

`@sentry/node` + `@sentry/browser` 10.78.0 → 11.18.0 and `@sentry/cli` 2.58.6 → 3.8.2 in one change (Dependabot #10, #11, #12). v11 replaces `sendDefaultPii` with `dataCollection`, whose defaults collect user info, cookies, headers and bodies; we pass an explicit all-off set (`sentryDataCollectionOff()`) in every `init`, keep `scrubErrorEvent`, keep v10 message grouping on the API (`attachStacktrace: false`), and use the renamed v11 options `enableOpenTelemetrySetup: false` + `enableRuntimeChannelInjection: false` (were `skipOpenTelemetrySetup` / `registerEsmLoaderHooks`). No product behaviour changes. Details: `docs/research/security-vulnerabilities.md`, `docs/runbooks/monitoring.md`.

## 2026-12-01 — Who is told when an order is cancelled (live ₹1 rider test)

Live test 2026-11-30 (MD-RPR-2026-GH5KND-1: prepaid, accepted, packed, ready for pickup, rider offer lapsed, staff cancel): the shop that packed the order was never told, and the customer got "confirmed" on WhatsApp but nothing for the cancel. Decided (lead's brief, spec 05 "Notifications: shop and admin queues"):

- A cancel of an order the shop accepted (`confirmed`, `packed`, `ready_for_pickup`), by staff, the customer or the system, tells every person of the shop: bell `shop.order_cancelled` (urgent) + email `shop_order_cancelled` ("do not hand it over; keep the item in your stock"). Not when the shop cancelled it itself. No WhatsApp until a partner template is approved (Q-NT-2).
- Every delivery agent whose offer was open or accepted when the job is cancelled or withdrawn gets the bell `delivery.job_withdrawn` + email `delivery_job_withdrawn`, once per offer.
- A staff cancel the customer did not ask for (`customer_unreachable`, `other`) sends the customer the approved `order_rejected_refund` WhatsApp, under the usual gates (switch, Meta approval per language, the customer's WhatsApp switch). Customer reasons, the customer's own cancel and the unpaid-order system cancel send none (Q-NT-1).
- All in the cancel's transaction, dedupe per order version, person or offer. Specs 05, 10, 24 updated.

## Closed-state sweep (builder, 2026-12-01)

- Walked every state machine (`packages/shared/src/state`) to its closed states and the screens that show them. Four more "closed record still reads as live" bugs fixed, each with a failing unit test first (`apps/web/test`): (1) a `returned` part (delivery failed for good, refund owed) read "Out for delivery" on the customer's order page and list: `isClosedStatus` now includes `returned`, the page shows the closed banner `order.returnedTitle` ("Delivery could not be completed") and keeps the delivery card that says the refund is on its way; (2) the admin Orders closed view loaded `returned` orders but `closedGroup` had no group for them, so they vanished from the queue: new group "Returned after a failed delivery" (`portal.queue_returned`); (3) the shop's `shopLaneOf` sent `returned` (and `rejected`) to the to-pack lane through its default: both now go to the "Given up or cancelled" lane, the pill is muted; (4) a staff-cancelled home request still showed the customer "Accept / Decline" for the workshop's offer to move the job and the workshop "waiting for the customer's answer" and "the visit fee will be added": `pendingMove` and `visitFeeDue` take the request status and give nothing on a closed request.
- No behaviour of money, state machines or notifications changed. Not fixed, queued: workshops get no bell or email when a booking they hold is cancelled (Q-CS-1); lane label wording (Q-CS-2).
- UI state audit rows added (values on existing rows): `API-ORD-CLOSED` part=returned; `API-ADM-QUEUE` queue=closed-all; `API-SHOP-PORTAL` orders=returned-history; `API-SVC-HOMEREQ` home=cancelled-move; `API-WS-HOMEJOB` job=cancelled-offer. Checklist regenerated.

## Closed-state sweep, part 2: closed states come from the machines (builder, 2026-12-01)

- Follow-up to the sweep above, same rule: a screen asks the state machine what is closed, never a list of its own. `workshopMayRevise` also refuses any terminal state; the admin services list asks `requestIsFinished` (machine) instead of a `FINISHED` array; the quote screens use `quoteIsOpen` instead of two copies of `OPEN`; the delivery job screen uses `jobIsFinished`. `ClosedNote` (quote thread), `stepIndex` (roadside) and `shopStageKey` (shop portal, admin) are exhaustive switches with no `default`, so a new state fails the type check where it is shown.
- `shopStageKey` no longer answers "Confirmed" for anything unknown: every order status has its own key (new `order.stage_cancelled` and `order.stage_rejected`, en + hi; placed and routing reuse existing keys); an unknown text from the API reads "Order placed".
- Found while rendering the closed roadside states: a request dropped before its advance was paid said "Your advance goes back to you". New `roadside.statusHint_cancelled_unpaid` (en + hi) through `rsaStatusHintKey(status, advancePaid)`; paid cancels keep the refund wording.
- Kept as short lists on purpose, guarded by `apps/web/test/closed-state-views-machine.test.ts` (fails when the machine's terminal set changes): `isClosedStatus` (order-status.ts loads on every customer page; importing the machines would grow the bundle), `closedGroup` with the admin closed lanes, the roadside tracker's "completed or cancelled", and `visitFeeDue`.
- UI state audit rows: `API-RSA-CLOSED` (new; rsa = completed, cancelled_paid, cancelled_refunded, cancelled_unpaid), `API-QUOTE-THREAD` thread = declined, expired, withdrawn, `API-ADM-QUOTES` quotes = closed (opens the withdrawn quote). The workshop roadside panel and the dispatch queue only list active requests, so they have no closed card to audit. Checklist regenerated.

## 2026-12-01 — Signed out, /ustaad shows a blurred placeholder instead of "page not found" (founder)

Founder: "for the users that open /ustaad and it shows page not found when not signed in … show a lil blue demo preview … ask them to get verified as a mechanic … make sure it's not the real mechanic network as they can just inspect and delete the blur shield."

- **Why it was a 404:** `ustaad.access` is `staff_preview` live. The layout and `guardUstaadPage` answer the real 404 to any request without the `md-signed-in` hint cookie (SIM-B1), so a signed-out visitor got the site's not-found page. Meant as secrecy, but it also hid the way in.
- **Now:** the Home (`/ustaad`, `/hi/ustaad`) alone passes `guardUstaadPage({ allowPreview: true })` and renders `UstaadSignedOutPreview` (server component, no client JS): four made-up sample posts (locale keys `ustaad.signedOutPreview.*`, en + hi, every name "Sample …", photo blocks are plain gradients, no images, no API call, no network component imported), blurred, dimmed, `inert` and `aria-hidden`, under a wash of the existing info-blue tokens, and one card: "The Mechanic Network is for verified mechanics and workshops", primary "Apply as a mechanic" (`/partners/apply/mechanic`, `data-track="ustaad_preview_apply"`), secondary "Already approved? Sign in" (`/login?next=/ustaad`, `ustaad_preview_sign_in`). Removing the blur reveals only the placeholder text. No new colours, fonts or radii.
- **Unchanged:** every other `/ustaad/*` page still answers the real 404 to a signed-out visitor in the staff preview (the layout then renders only the page, no shell, no network message); `off` is still a 404 everywhere; the API gate (404 to non-members on member routes) is untouched. The preview is not access.
- **Open mode:** the gate's old "Sign in to open the network" card is replaced by the same placeholder inside the shell.
- **Status and indexing:** HTTP 200, `robots: noindex, nofollow` kept (spec 23 § 13: the network is never indexed; the public marketing page is `/mechanics`).
- **Not done:** a signed-in person who is not eligible still sees the client "page not found" during the staff preview and the not-eligible card on `/ustaad/join` and `/ustaad/me`; unifying them needs the API probe on the Home, left for the founder.

## 2026-12-01 — Chat thread pinned to the newest message, composer on the real bottom, New chat, stable voice pill (founder phone video)

- **Thread scroll:** the old code scrolled to the newest message once (`scrolled` ref) and never again, so any later height change (images, voice notes, the list swapped for a skeleton and back) left the page wherever the browser put it, in the video the oldest message. Now the thread tracks "pinned" (within 96 px of the bottom, pure helpers `isNearBottom` / `shouldPinToBottom` in `messages/view.ts`), follows height changes with a `ResizeObserver` only while pinned, re-pins after a skeleton or error, and never moves the view when the person scrolled up. Background refreshes were already silent (`useSocial.refresh`); the thread has no polling. The spinner over the header was not reproduced in code (no spinner exists in the thread); it is most likely Chrome's own pull-to-refresh at scroll top, so it ends once the page no longer jumps to the top. Not verified on a device: queued for the founder to confirm.
- **Composer gap:** the sticky footer sat inside the shell's `pb-8` (`nav:pb-14`) content padding and the thread reserved 64 px for the dock, which is hidden on a conversation, so the composer stopped 32-56 px above the bottom and, when the address bar hid and `dvh` grew, a further strip. The thread now cancels that padding (`-mb-8`, `nav:-mb-14`) and no longer reserves the dock height. `keyboardLift` was not involved (the thread does not use it; its maths is unchanged and tested: closed or toolbar hidden gives 0).
- **New chat:** a primary "New chat" button (en "New chat", hi "नई चैट") in the Messages header goes to Discover, where a member's profile opens the existing request form; no new messaging rule. The empty state keeps its own "Find mechanics" button (one primary per screen).
- **Voice pill:** the Play / Loading / Pause words share one grid cell so the pill keeps its widest width; Listen always sits on its own row under the voice note on a question; Listen / Stop reading keep one width.

## 2026-12-01 — Mechanic Network WhatsApp: five templates and an anti-spam cooldown (founder)

Founder: "create whatsapp templates for the mechanic network too" ... "make sure we dont get spammed with those templates for the mechanic network so make sure u add smth like a cooldown smartly built". Reverses the earlier "no WhatsApp for the network" note in the runbook for exactly five notices; everything else stays bell only.

- **Templates (UTILITY, en + hi, static buttons into `/ustaad…`, not yet submitted to Meta):** `ustaad_verified` (event `ustaad.verified`), `ustaad_verification_update` (`ustaad.verification_update`, one word-variable from a fixed list: "we need a few more details" / "it could not be approved this time"), `ustaad_message_request` (`ustaad.message_request`, count `{{1}}`), `ustaad_question_answered` (`ustaad.question_answered`, count `{{1}}`), `ustaad_account_notice` (`ustaad.account_notice`, notice word: post removed / strike / suspended). Likes, Kaam ka, follows, new posts, chat messages and every other network notice never use WhatsApp. No member-written text ever goes into a variable. A Meta body with no variable carries no sample (the builder omits it); a button without `{{1}}` in its URL is a static URL button (builder + checker updated).
- **Rules (pure function `ustaadWhatsAppDecision`, `packages/shared/src/ustaad/whatsapp-policy.ts`):** (1) urgent kinds (verified, verification update, account notice): one message per decision id, never coalesced, never held by the per-kind cooldown, the in-app skip or the daily cap; they wait for 08:00 in the quiet hours, except a ban which goes at any hour. (2) chatty kinds: per-member-per-kind cooldown, requests 6 h, answers 3 h; events inside it are counted (coalesced, not dropped) and ONE message with the count leaves when the window ends; nothing is sent when the member opened the network after the last counted event ("seen"). (3) a member active in the app in the last 15 min gets no chatty WhatsApp. (4) at most 3 network WhatsApps per member per IST day (urgent ones count, are never blocked). (5) quiet hours 21:00 to 08:00 IST hold chatty kinds to 08:00. (6) master switch.
- **Settings (Admin → Ustaad → Settings, en + hi labels, hard rule 8):** `ustaad.notify.wa_enabled`, `wa_request_cooldown_h`, `wa_answer_cooldown_h`, `wa_active_skip_min` (0 = off), `wa_daily_cap`, `wa_quiet_enabled`, `wa_quiet_start_h`, `wa_quiet_end_h`.
- **Data:** the history (cooldown, daily cap) is the WhatsApp outbox itself (member + template + created_at), nothing is written twice. New table `ustaad_whatsapp_holds` (migration 0134; RLS on, no grants) is the work queue of counted-but-not-sent notices: one aggregate row per member and chatty kind, one row per urgent decision; deleted on send or skip. It is a mutable queue, so it has `version` and conditional updates, not an append-only trigger; the audit trail is the outbox row and the new server event `ustaad_whatsapp_decision { kind, action: sent|held|coalesced|skipped, reason, count }`. A per-member-and-kind advisory lock serialises decide-and-apply; every queued message has a dedupe key; `queueWhatsApp` stays the only gate (approval + opt-out).
- **Worker:** `ustaad_whatsapp_release` every 60 s (`releaseUstaadWhatsAppHolds`, `FOR UPDATE SKIP LOCKED`, one transaction per row). `ustaad_members.last_active_at` (existing column, never written before) is now stamped at most once a minute by `requireUstaadMember`.
- **Wiring:** sent where the bell notice is written, in the same transaction: verification approved / rejected (verification.ts), content removed / strike / ban (moderation.ts `notifyAuthor`), message request (publish.ts, requests only, not muted threads), answer received (publish.ts).
- **Not done / to decide:** templates are not submitted (run `pnpm wa:templates --submit --yes` after the merge, then `--status --save`, then switch the five events on in Admin → Notifications). Hindi shows the brand name in Latin like the other templates.

## 2026-12-01 — Mechanic Network launch cleanup (founder: "we will most probably launch mechanic network today")

- Launch = remove QA test content, then set `ustaad.access` to `open`. The cleanup is a script, not a migration:
  `pnpm db:ustaad:launch-cleanup` (dry run by default; `--apply --yes` removes; `--media` also deletes storage files).
- Selection is by author, not by guessing: a QA tester is any row of `ustaad_preview_testers` (active or removed) or an
  account on the Firebase test-number range (`+91 90000 00NNNN`). Plus explicit text markers `(QA`, `QA TEST`, `QA test`.
  A marker on a non-tester content is only listed ("needs a human look"), never removed.
- Removal uses the existing moderation path (`removeUstaadTarget`, formerly private `removeTarget`): status `removed`,
  archive row (retention days), `ustaad_events` row, media to `removed_archived`. Append-only tables are only appended
  to; one `audit_log` row `ustaad.launch_cleanup` with counts. Tester reactions, saves, follows, votes and applications
  are left (they hide with the content) and reported as counts; bells are soft-dismissed. No notice goes to the authors.
- The 7 linked QA member profiles stay members; ban or hide is a separate founder decision (runbook step 2).
- Runbook: `docs/runbooks/ustaad-launch.md`. Tests: `packages/db/test/ustaad-launch-cleanup.test.ts`.

## 2026-12-01 — Lean CI profile for private-repository mode (prepared, not active)

Founder: repository goes private after launch, Actions minutes must not be wasted (free plan: 2,000 Linux minutes a month). Prepared behind the repository variable `CI_PROFILE=lean`; unset = today's pipeline unchanged. Lean: per push only the scoped `check` job; browser suites, real-mode build and Docker build-only nightly (02:00 IST, skipped on idle nights) and on manual run; Deploy builds the images once (CI builds none in lean) with a 240 s cache warm. Measured 24 Nov to 1 Dec: 12,536 billed minutes in 8 days, about 40 per push-and-deploy; lean is about 18 per merge + about 19 per night, so it fits 2,000 only at up to 2 deploys a day (merges must be batched). Numbers, switch and trade-offs: `docs/runbooks/ci-minutes.md`. Status: **prepared, not active** until the founder sets the variable.

## 2026-12-01 — Ustaad For you: every post is a candidate at launch (founder)

Founder, launch day: "can we just push every post to the feed for the start since we dont really have a lot of content at
the start". New admin setting `ustaad.feed.candidates` (`all` | `matched`, default `all`): `all` makes every visible post
in the window a candidate (viewer's city plus every enabled `ustaad_reach_cities` city; held, removed, story, blocked,
muted and not-shown authors never), `matched` is the earlier rule. `ustaad.feed.window_days` default 14 raised to 60 (still
3-60, admin-editable). Ranking, weights, the 300-id snapshot and promotions are unchanged, so followed and same-city posts
still rank first. The reach setting is never bypassed. Revisit (switch to `matched`) once the network has more than a few
hundred posts in 60 days. Spec 23 § 9.5 and the settings table updated.

## 2026-12-01 — Zero-downtime deploys: blue/green slots for web and API behind Caddy (lead, founder 502)

- **Evidence:** the founder got a 502 on `/ustaad/discover?q=Sonu` during a deploy. The Deploy run's "Update the stack on the server" step ran 07:29:59–07:31:08 UTC and Caddy logged 43 × 502 in that window: `docker compose up -d` recreated `web` and `api` in place, so every deploy (several a day) meant about a minute of errors.
- **Decision:** each of `web` and `api` has two compose services (`web_blue`/`web_green`, `api_blue`/`api_green`, profiles `slot-blue`/`slot-green` so a plain `up -d` never touches them). `deploy/release.sh` (run on the server by the Deploy workflow, also the rollback: `./release.sh <older sha>`) starts the idle slot with the new image, waits for its health check, switches Caddy by rewriting `slots/<app>.caddy` (one `to <service>:<port>` line, imported by the Caddyfile) and reloading gracefully (validated first), waits 15 s, stops the old slot. API before web; one app at a time. A new slot that is not healthy is stopped and the old one keeps serving. The worker is restarted normally (compose stops the old before starting the new; its jobs also lock rows).
- **Caddy:** `lb_try_duration 20s`, `lb_try_interval 250ms`, `dial_timeout 2s`, passive `fail_duration 5s`/`max_fails 2`, active `/health` check for the API only (the website has no cheap route; its container health check watches `/`). `handle_errors` for 502/503/504 serves `deploy/errors/updating.html` (English + Hindi, no external files, auto reload every 5 s, `Retry-After: 5`) for the website and a JSON body for the API.
- **Memory:** limits 1,600 MB, measured use ~1.4 GB of 1.9 GB RAM (+2 GB swap). Peak during a release = steady state + one container (API 448 MB limit, then web 512 MB limit; never both at once) = about 1.7–1.9 GB, swap absorbs it for a minute. To be measured on the server before the first rollout; fallbacks in the runbook § 4 (pause the worker during the release, or a 4 GB instance).
- **Unchanged:** migrations first, backward compatible (runbook § 6); deploy key, secrets, actions pinned by SHA; image pruning before and after.
- **Alternatives:** `docker compose up --scale web=2` + `--no-recreate` (compose has no health-aware traffic switch, and the replaced container still gets requests until it is gone); another proxy such as Traefik (a new moving part for one server); Docker Swarm rolling updates (a new orchestrator); Caddy retries alone (still a window longer than 20 s).
- **Docs:** `docs/runbooks/deploy.md` §§ 1, 4 (incl. 4.1 first switch, 4.2 how to verify zero 502s), 5, 8. Tests: `packages/shared/test/zero-downtime-deploy.test.ts` (compose, Caddyfile, page, workflow, `release.sh` in `DRY_RUN=1`).

## 2026-12-01 — Conversation composer: a fixed bottom bar with round WhatsApp-style buttons (founder)

Founder (Android Chrome, /ustaad/messages/<id>): "in the messages where i told u i can scroll the bottom bar up its still like that, i can still scroll the type a message, photo, voice up and also the photo and voice button doesnt look proper so check that".

- Root cause: the bar was `sticky bottom-0` inside the scrolling page, so it was part of the document flow and could be dragged with it (the earlier margin / min-height fix only changed how far). It is now `position: fixed` to the bottom of the visible area (`ComposerBar`, `components/ustaad/messages/composer-bar.tsx`), lined up with the thread column on wide screens, safe-area padding, opaque with a top border, `z-30`.
- Keyboard: kept the default `interactive-widget` (resizes-visual; changing the viewport meta would touch every page) and lifted the bar with the existing `useKeyboardLift` (`--u-kb`). The bar's measured height is published as `--composer-h` on the thread, which pads the list so the newest message ends above the bar; the pin-to-newest logic scrolls to the real page bottom and also follows visual-viewport resizes. `overscroll-behavior-y: contain` on the page while a thread is open (no pull-to-refresh).
- Buttons: rounded text pill; Photo is a round 48 px quiet camera button; one round 48 px accent slot shows Mic when the field is empty and Send when there is text. No captions; each keeps its name through `aria-label` (existing keys `photo`, `voice`, `send`, `closePhoto`). Tokens only.
- Swept: no other network screen has a sticky bottom composer (question answer box and comment sheets are in-flow or dialogs already lifted by the keyboard hook).
- Tests: `apps/web/test/ustaad-composer-bar.test.ts`; audit row API-USTAAD-THREAD gets panels `typed`, `composer-fixed`, `keyboard-open` and thread `long-list`.

## 2026-12-01 - /ustaad placeholder: the card is pinned while the blurred posts scroll under it (founder)

Founder: "the dialogue box for sign in or apply as a mechanic can be fixed and we can give them option to scroll under it and keep it only fixed over the blurred part". The sample is now eight made-up posts (the four texts cycled, no new copy). The card wrapper is `sticky top-[88px]` inside the shield, which spans the whole sample, so the card is pinned while scrolling and leaves with the section's end (never over the footer). The section clips with `overflow-x-clip` instead of `overflow-hidden` (hidden would make it a scroll container and break sticky; the 320 px fix is kept). The shield stays `relative z-10`; sample stays `inert` + `aria-hidden`. Guards: `test/ustaad-signed-out-preview.test.ts` (sticky, no overflow-hidden/auto, 8 posts, z-10); audit check `pinned` on `API-USTAAD-PREVIEW` and `API-USTAAD-ENTRY` (scroll 600 px, card inside viewport above the dock, no sideways scroll).

## 2026-12-01 — Lists update in place; back links on network sub-pages; edit sheet shows media

Founder: "if i go under the liked section to see the posts i liked and then i unlike a post it doesnt remove without a reload so check that also and check that at other places aswell"; "at the top of those there is no back button to directly go back"; "also do check the my posts section too". Rulings: (1) a row whose reason to be on a list is taken away leaves the list at once (short collapse, none with reduced motion), an Undo repeats the action through the same API, a refused call puts the row back with a message; the server stays the truth. Applies to Liked / Kaam ka and Saved; My posts delete already removed the row (its count for questions and answers was wrong, fixed). (2) Every network sub-page reached from Me or a list has a real "Back to <parent>" link (`PageBackLink`, parent table `lib/ustaad/back-parents.ts`), at least 44 px, above the heading. (3) The edit sheet shows the post's attachments as an inert strip and says only the words change (`EditableContent.media`, no write path added).

## 2026-12-01 — UI audit: paired-align, consistency layer and a WebKit run

Founder (iPhone): "how did that pass the render tests … did u skip other such cases too", then "I've told u that ui consistency is needed". The audit never compared controls sitting side by side, never compared values with the design's scales, ran Chromium only, and had no row for the sign-up and forgot-password steps. Decided: check `paired` (rule `paired-align`, P1, fails the row; exempt `data-align-exempt`) and check `consistency` (P2 notes: heights, type, radii, colours, icons, 4 px spacing, same component, focus ring; exempt `data-consistency-exempt="reason"`), both in `BASE_CHECKS`; allowed colours and radii are read from `packages/ui/src/tokens.css`, the scales sit in `e2e/state-audit/consistency.ts`; per-page summary file; row `API-LOGIN-FLOW`; WebKit (iPhone 13) run of curated rows via `ui-state-audit.yml` input `browser` (default chromium, webkit = 2 shards). No new colours, fonts or radii. Detail: docs/runbooks/ui-test-catalogue.md § 9.14.

## 2026-12-01 — Customer assistant ready to switch on: FAQ first, Haiku, caps, AI cost view, self-learning (founder)

Founder: "we need to get the chatbot running aswell so give it properly context"; "Research on the chatbot first. And
make it very usage optimised and I need the admin to be able to see daily, weekly and monthly ai cost"; "it needs to
work in hindi, english and hinglish all three and also the chatbot needs to have context of the products and stuff";
"make good 0 api call message replies for the chatbot and also add self improvement … it can learn from the
frequently asked questions that required api call and the reply and then work by itself"; "research on the chatbot
self learning too"; "the chatbot needs to have proper context of the user too like what his login is and where he is
from and stuff"; "make sure u don't slow the api down or increase any usage cost". Research:
`docs/research/assistant-chatbot.md` (sources, cost table, self-learning, DPDP). Spec 18 has the as-built detail.

- **Order of work per message (cheapest first):** per-IP limit (20 / 10 min) → **free FAQ answer** from an in-process
  cache (matcher in `@mechdost/shared/assistant`: search tokeniser + Hindi/Hinglish synonyms, F1 overlap ≥ 0.67 with a
  clear margin, never for price/stock/fitment/own-order/number questions) → max 12 user messages → site **₹ cap per IST
  day** (`assistant.daily_cost_cap_paise`, default **₹300**; in-process total refreshed from the cost log every minute,
  fails closed) → site daily messages (existing `assistant.daily_messages`, 500) → signed-in person's daily messages
  (`assistant.user_daily_messages`, 60) → at most **8 concurrent** model conversations per API process → Haiku.
  Every cap answers 200 `kind: capped` with "Contact support on WhatsApp", never an error.
- **Model:** `ASSISTANT_MODEL` default changed from `claude-opus-5-5` to **`claude-haiku-5-5`** (decision 2026-11-26
  "Haiku when on"); effort `low`, 400 output tokens, 2 tool rounds, last 8 turns, 15 s timeout, one retry. No Sonnet or
  Opus route. Provider trouble, refusals and cut-off replies hand off.
- **Cached context:** tools + rules + a compact brief (categories from the locale files, brands carried, fitment and
  spec reading, orders, no returns, refunds, Coins, workshop bookings, roadside, My Garage, Mechanic Network, partners)
  - the admin's notes; ~2,400 tokens, `cache_control` 5 minutes (Haiku 5.5 minimum 512). Per-request **user context**
    (first name, partner roles, language, area/city/PIN of the default address, up to 3 garage vehicles, open order and
    booking counts; guests: style and city only) is a block in the latest user turn, after the cache breakpoint. Never a
    phone, e-mail, street address, registration, payment detail or another person's data; not logged.
- **Tools (read-only, actor-scoped):** `search_products` (catalogue search in the city/PIN), `find_workshops` (PIN),
  `my_orders` and `my_service_requests` (the verified caller's id only; guests get `sign_in_required`; the tools take no
  id argument), `policy_lookup` (published policy, else the locale-file text). No write tool.
- **AI cost log:** one append-only `ai_usage_events` row per model call in the product (assistant, assistant_learning,
  Ustaad smart correction, My Garage AI, My Garage AI tools): feature, model, input / cache-write / cache-read / output
  tokens, cost in micro-paise from the price table (`@mechdost/shared/ai-usage`, INR 90/USD); no user, no text. Written
  by one shared meter through a buffered writer (every 5 s or 100 rows) after the reply. Admin → **AI usage & cost**
  (`ai_cost:read`: finance + super admin) shows today / this week / this month (IST) per feature, a 31-day chart and the
  caps. Speech-to-text (Sarvam/OpenAI) is not an Anthropic call and is not in this log yet.
- **Free answers:** `assistant_faqs` (admin-editable, en + hi + Hinglish answers and phrasings, optional site link) and
  notes for the model (kind `note`). 59 starter entries in `packages/db/seed/assistant-faqs.json`, each with its source,
  seeded add-only by `pnpm db:seed:assistant-faqs` (never overwrites admin edits).
- **Self-learning (human-approved):** masked, unlinked question log `assistant_questions` (90-day retention setting,
  worker sweep) + thumbs up/down `assistant_feedback`; nightly at 04:00 IST the worker clusters the last 30 days' model
  answers that used no live-data tool (token Jaccard, no embeddings), turns clusters of ≥ 5 into
  `assistant_faq_suggestions`, and makes at most 10 Haiku calls a night to write one consolidated en/hi/Hinglish answer.
  Admin → **Chatbot** (`assistant:manage`: super admin) approves (→ free FAQ), edits or dismisses. **Auto-publish off by
  default** (`assistant.faq_autopublish`; when on: ≥ 25 occurrences, consistent answers, no thumbs-down, labelled).
- **Performance:** FAQ path = one in-memory match (no DB read, no extra Redis call); model path adds one cached settings
  read per minute, one spend read per minute and one user-facts read per person per 2 minutes; logs never block the
  reply. Measured per-message overhead outside the model call: see spec 18.
- **Switch on (lead, after deploy):** apply migration 0138, run `pnpm db:seed:assistant-faqs`, set
  `ASSISTANT_ENABLED=true` (the key is already set for smart correction; `ASSISTANT_MODEL` may stay unset = Haiku),
  restart API and worker. Off again: `ASSISTANT_ENABLED=false`, or the admin sets the ₹ cap to 0 (free answers keep
  working).

## 2026-12-01 — UI audit: scroll sweep and the seeded full world

Founder, with a desktop photo of `/account` where the sticky side menu was drawn over "Recently viewed": "how did that overlap even pass thru". Cause (fixed on batch 6): a second page block fell into the menu's grid column and slid under the sticky menu on scroll. The audit missed it because every check ran at the initial scroll position and no account row seeded recently viewed products, so the block never rendered. Decision: a `sweep` check on every row (scroll in steps of 40 % of the window, at most 8, skipped for pages up to 1.2 windows; P1 `sweep-overlap` for sticky or fixed panels over in-flow content, P1 `grid-leak` for a sticky grid item sharing its column), a seeded `full` world (recently viewed, coins, saved vehicles and addresses) and the row `ACC-OVERVIEW-FULL` at 1024, 1280 and 1440 px. Edge bars, small fixed buttons and open layers are exempt. Details: `docs/runbooks/ui-test-catalogue.md` § 9.15; bug class W1 in the website-testing bug catalogue.

## 2026-12-01 - Phone-code send: a refused reCAPTCHA token is retried once with a new verifier

Founder (iPhone, sign-up "Send code"): "Sign-in isn't working right now". Analytics `auth_code_failed` stage `send` showed `auth/invalid-recaptcha-token` (about 8 times since 2026-11-22) and 3x `auth/captcha-check-failed`. The Firebase project had phone enforcement ENFORCE plus SMS toll-fraud protection (console side, handled by the founder/lead, not code).

- Cause in code: `auth/invalid-recaptcha-token` was not mapped, so it fell to "unavailable" (the generic message); a warmed verifier rendered while the person typed could also hold a stale token.
- Fix: `invalid-recaptcha-token`, `missing-recaptcha-token`, `recaptcha-not-enabled` map to the `captcha` reason; `sendPhoneCode` retries once with a brand-new verifier on a fresh host when the token is refused (never on the 60 s closed-challenge timeout, never twice) and records `auth_code_retry { code, path }`; a warmed verifier older than 90 s is dropped. Rules live in `apps/web/src/lib/auth/phone-send.ts`; tests in `apps/web/test/auth-phone-send-retry.test.ts`.
- `errBotCheck` copy now says "We couldn't confirm you're not a robot. Please press the button again." (en + hi; shared with the Turnstile refusal, so it names "the button").
- Challenge visibility checked: the badge host is `h-0 overflow-hidden`, but Google's v2 fallback challenge is appended to `document.body` as its own fixed overlay, so the host clipping and the bottom dock do not hide it.

- Same day, founder (iPhone screenshot): the "+91" box was taller than the number input. Both now have an explicit `h-12` with `box-border` (the input only had `min-h-12`, which the 16 px iOS font and line height could grow past the box); one shared row (`phoneForm`) for sign-up, forgot password and the staff step. Audit row `LOGIN-SIGNUP-PHONE` opens "Create an account" and the geometry rule `phone-prefix` fails when the two heights or tops differ by more than 1 px. Checkout and other forms have no prefix box.

## 2026-12-01 — Three Mechanic Network WhatsApp templates reworded and resubmitted as `_v2` (Meta put the first wording in MARKETING)

Founder: "Reword those 5 templates and resubmit them in proper category". Meta classed `ustaad_account_notice` (en, hi), `ustaad_message_request` (en, hi) and `ustaad_question_answered` (hi) as MARKETING (about 6 to 7 times the price, delivery caps); a template's category cannot be changed. Ruling: new names (`ustaad_account_update_v2`, `ustaad_message_request_v2`, `ustaad_answer_received_v2`; one name per event for both languages, so `question_answered` en moves too), the three old names are listed in `RETIRED_WHATSAPP_TEMPLATE_NAMES` and never sent. Wording follows Meta's template guidelines (utility = tied to the person's own account/transaction, no promotional or persuasive intent): no "Good news", no "Tap below to see...", no vague hook; each body states the fact about the person's own account or activity, with a plain "View ..." button to the specific page. Details and texts: `docs/runbooks/whatsapp-templates.md`. `wa-enable-all.ts` brings an existing admin row for these three events to the new default text.

## 2026-12-01 - RAM: API/worker source maps to Sentry, no runtime source maps, heap caps, India-only GeoIP

Live server (1.9 GB): API 369 MB, web 358 MB, worker 141 MB. Measured: parsing `server.mjs.map` under `--enable-source-maps` cost about 124 MB RSS, and `maxmind` read the 121 MB DB-IP world file whole into memory.

- **Source maps:** the API image build injects debug ids, uploads `dist/*.mjs.map` to Sentry EU for release = the commit (secret `sentry_auth_token` as a build secret, args `SENTRY_ORG`, `SENTRY_PROJECT_API`, `SENTRY_RELEASE`; `@sentry/cli` 3.8.2 is a dev dependency of the API) and deletes every `.map`. `--enable-source-maps` is gone from the image; Node logs show bundled line numbers, Sentry shows TypeScript frames.
- **Heap caps:** API 256 MB (Dockerfile), worker 160 MB (compose env), web 320 MB (Dockerfile), each about 25 to 40 % under its container limit. A cap makes a leak fail fast with a clean restart instead of swapping the 1.9 GB host.
- **Next.js:** `cacheMaxMemorySize` 32 MB (default 50 MB); disk caching and Cache-Control headers unchanged. The image optimiser keeps its on-disk cache.
- **GeoIP:** the API reads an India-only copy of DB-IP City Lite (125 MB to 4.1 MB, 300,000 random IPv4 lookups: all Indian answers identical, none outside India), made by `geoip-india` from the world file after the monthly download (runbook 5.1). Outside India the device list shows no place (it was "Near Montreal"; Indian accounts are the launch market). CC BY 4.0 credit unchanged. Alternative rejected: DB-IP Country Lite (loses the city, which the device list shows).
- Guard: `packages/shared/test/ram-budget.test.ts`; GeoIP: `apps/api/test/mmdb-india.test.ts`.

## 2026-12-01 — Mechanic application: skills, experience and area are selected, never typed (founder; fixes a regression)

Founder, angry: "the experience and skill set should be selectable for the application and not like this bro why did u change that"; then, with a photo of the live form, "areas selectable too". **Regression named:** commit b3bb50c4 (2026-11-30) replaced the join flow on `/partners/apply/mechanic` with the signed-in `MechanicApplicationForm`, where experience, skills and areas became one free-text box (`details`, "Your experience, skills and the areas you can work in"). The join flow had selectable vehicle types, work codes and years; the replacement threw that away without asking.

Ruling: the form uses the network's own lists (no new lists) and stores typed fields (hard rule 16). **Vehicle types and kinds of work** are the same chips as the join flow ("My work": `USTAAD_SEGMENT_CODES` + `USTAAD_WORK_CODES`, labels `ustaad.join.spec_*`), at least one of each, at most 12 in all; **years** are chosen from a list 0–60 (same rule as the join's `errYears`); **base area** is chosen from the city's own PIN list (area name + PIN, `GET /v1/cities/RPR/pincodes`, text PIN field only if the list cannot load); **travel radius** is 2 / 5 / 10 / 20 km (`MECHANIC_SERVICE_RADII_KM`, the same steps as the roadside radius); the only free text is an optional note of 300 characters ("do not write phone numbers"). Stored as `partner_applications.specialities text[]`, `years_claimed`, `service_radius_km` (migration 0135, additive, CHECKs on codes, 0–60, radius set); `details` now holds only the optional note. Old applications keep `details` and null typed fields and stay readable; **new** submissions in the old free-text shape are refused (400).

Approval: no member exists at approval (a membership needs the person's own consent at join), so "copy to the member profile" is done where the member is made: after approval, the join flow starts filled from the approved application (vehicles, work, years, PIN, area name) and the staff review screen shows the answers as chips; `db:ustaad:map-mechanic-applications` writes the same fields into the invite prefill. The radius is kept on the application and the prefill; the member profile has no radius column yet (queued: PENDING, add `service_radius_km` to `ustaad_members` with a Me setting). The signed-out/demo build (`ApplicationForm kind=mechanic`, demo store only) still has the free-text box; real sign-in builds never show it (queued for the user in questions-for-user if wanted changed).

Rule learned: never replace a structured form with free text without asking.

## 2026-12-01 - Light/dark switch inside the Mechanic Network and My Garage

Founder: "we need to give the users option to switch between dark and light mode when in mechanic network or my garage rn i dont think they can do it". The footer toggle is the only switch and neither screen shows the footer.

- One theme system: `components/site/theme-switch.tsx` reuses `lib/theme-client.ts` (`html[data-theme]` + the saved choice the pre-paint script reads); no second storage. The toggle is light/dark only (no "phone setting" option exists), so the Me row is a "Dark mode" switch, not a three-way choice.
- Network: a "Dark mode" switch row in Me > My choices (`ustaad_theme_toggle`, always) and an icon button in the header from 768 px (below it the name, Izzat chip, Messages and bell fill the header; a 480 px audit found the name overlapped).
- My Garage: a 44 px icon button in the garage's own top bar beside the language switch (`garage_theme_toggle`), the least intrusive spot (the garage has no menu). Look otherwise unchanged.
- Labels en "Dark mode" / hi "डार्क मोड" (`ustaad.shell.themeDark`, `ustaad.media.themeDark|themeHint`, `garage.g_theme`). Audit rows `ACC-MYGARAGE-THEME`, `API-USTAAD-THEME` (action `theme-toggle`).

## 2026-12-01 - Admin partner applications card: one heading, kind-only details, one action row

Founder (phone screenshot): "this looks ugly". The page title was repeated by a section heading, the meta line repeated the applicant's name, a lone "Close" button had no clear meaning, "Sells: 0 products" showed on a mechanic, the primary button wrapped and the buttons had mixed widths, and Google's reCAPTCHA badge floated over the corner.

- One h1/h2 per screen: the section uses the admin page header (`admin-page-title`); no second heading.
- Card: name as title, a `StatusBadge` "kind · status", meta = code · PIN · date (the applicant's name only when the title is a shop name). Waiting applications (new, in review) open their details on their own; decided ones keep a "Show details" / "Hide details" toggle (was "Close").
- Details by kind: mechanic = vehicles, work, years, areas as chips + their note (`details`; typed `mechanic` fields render when the API sends them); seller = GSTIN, address, location, products. "Sells" never shows on a mechanic or garage.
- Actions: one grid, two equal full-width buttons at the portal control height (`min-h-11`): primary "Approve", quiet "Reject"; what approving does is helper text under the row (`appApproveHelp*`), not in the button.
- reCAPTCHA: the floating `.grecaptcha-badge` is hidden site-wide in `globals.css` (`visibility`, the check still works); Google's required text stays on the sign-in form and status lookup (`RecaptchaNotice`). Supersedes the inline-only hiding of SIM-LEAD-8.
- `GET /admin/partner-applications/{code}` also returns `details` (nullable) and an optional `mechanic` object.

## 2026-12-01 - UI consistency rules are gates; site-wide sweep

Founder, after the first lists of off-scale values: "Fix all, make them gates." Decided: the `c-*` rules of the state audit fail the row (P1) instead of noting (P2); fix the classes site-wide. Done as global rules, not per-component edits: one focus ring (`html :focus-visible`, 3 px solid `--color-focus`, offset 3 px, so no component class can draw its own); radii only from the tokens (rounded-md/sm/plain and the arbitrary 6-28 px values moved to the nearest token); flex/grid gaps and card padding in multiples of 4 px (gap-0.5/1.5/2.5/3.5 and odd arbitrary gaps moved up to the next step); icon sizes 16/17/18/20/24 (14/15/22/26/28 moved); type scale (15.5, 12.5, 11.5, 10.5, 9, 8, 21, 34 px moved to the nearest step; h1 and h2 are fluid `clamp()` headings: any size from 24 to 72 px is on the scale). `press` buttons compare within one background colour (primary with primary, quiet with quiet). **Exemptions** (`data-consistency-exempt="<reason>"` or the collector): MapLibre's own controls (`.maplibregl-ctrl`, popups, markers: 36 px library buttons); listed in docs/runbooks/ui-test-catalogue.md § 9.14. No new colours, fonts or radii. Detail and the leftovers: runbook § 9.14.

## 2026-12-02 - Staff whose staff session expired are asked to sign in again, never to "apply"

Founder (super_admin): "can even the admins not see mechanic network" and "it also says apply as a mechanic everywhere, it's not really acknowledging that I'm a super admin"; on the account menu "Open your portal" showed while the API withheld the staff grants. Decided: `GET /v1/ustaad/me` answers `403 STAFF_2FA_REQUIRED` (not `USTAAD_NOT_ELIGIBLE`) for a user whose staff grants are withheld (`auth.staffWithheld`) and who has no workshop or approved-mechanic link; the gate semantics are otherwise unchanged. `GET /v1/me` gains `staffSessionExpired` (boolean, no permissions leak). The web shows one calm card ("Staff sign-in needed", one button "Sign in again": sign out, then /login with a return to the current path) on the network pages and admin pages; the account menu's portal row becomes "Sign in again for staff access"; `/mechanics` and the network entry card never offer "Apply as a mechanic" to staff (active staff: open the network). Signed-out visitors keep the apply prompts. Events: `ustaad_staff_resignin_click`, `admin_staff_resignin_click`, `menu_staff_resignin`, `mechanics_staff_resignin_click`, `ustaad_entry_staff_open`. Known gap: while `ustaad.access` is `staff_preview`, `ustaadGate` still answers 404 to withheld staff (they look like outsiders); revisit if the founder hits it.

## 2026-12-02 — Sign-in speed: parallel checks, profile in the sign-in answer, Server-Timing; customers land on the home page

Founder (2026-12-02): "signing in and 2 step verification is still slow and the customers after signing in should land at the home page right".

- **Password hashing: unchanged, not ours.** Firebase Auth keeps the scrypt hash (decision 2026-11-01); we never hash or compare passwords, so there is no cost to lower and no rehash-on-login. OWASP's minimums (argon2id m=19 MiB t=2 p=1; scrypt N=2^17 r=8 p=1; bcrypt cost 10 or more; OWASP Password Storage Cheat Sheet) apply to Firebase's side, not to code here.
- **Custom tokens** are signed in-process from the mounted key file (no IAM `signBlob` per call); pinned by `apps/api/test/custom-token-local.test.ts`.
- **Parallel, same decision order.** `POST /v1/auth/password`: global limits side by side; per-IP limit beside Cloudflare and the lookup (the 429 still wins); failure count still before Firebase; the profile and (staff) Firebase's phone-token revocation check beside the password check, used only after it passed; clearing failures beside the device row. Outside calls in a row: customer 7 → 5, staff second call 9 → 5 (fake-latency test `apps/api/test/auth-signin-speed.test.ts`). `authenticate` cache miss loads grants, blocks and the device row side by side. Accepted cost: a request refused by the per-IP limit still made one Cloudflare call and one lookup.
- **The `signed_in` answer carries `me`** (the `GET /v1/me` view), so the browser navigates right after the token exchange (was a `/v1/me` round trip, `finishMs` median 0.55 s). Deactivated or fully blocked accounts are now refused at sign-in (403, no token). Approved seller applicants are linked to their shop at sign-in, so `me` has the shop role. A failure after the device row was written removes the row (no phantom device).
- **Measurement.** `Server-Timing` (rl, bot, db, pw, stf, sess, tok, total) on successful answers only (a failure's split could reveal whether an account exists), exposed through CORS, logged as `auth_signin_timing`; the browser adds `exchangeMs` and `srv*` to `auth_timing`.
- **Landing.** Customers land on `/` (`/hi`) after sign-in, partners on their portal, staff after the code step on `/admin`; a same-site `next` (checkout, booking, network, admin) wins and is re-checked (`safeNext`), never the sign-in page. A new account still ends sign-up on `/account` (greeting, verify-email card). Replaces "customers → /account" after sign-in (`homeFor` stays for the "go to your area" links).
- **Not ours / not changed:** staff `codeConfirmMs` (Firebase phone-code confirm, ~3 s) and the SMS send (reCAPTCHA Enterprise + SMS, ~9 s). Details: spec 01 "Sign-in speed and landing", spec 13.

## 2026-12-02 — New accounts land on the home page too; welcome + verify-email reminder there (Q-LAND-1)

Founder answered Q-LAND-1 (2026-12-02): "Yes". Supersedes the sign-up exception in the entry above ("A new account still ends sign-up on `/account`").

- **Landing:** every customer lands on `/` (`/hi`) after sign-in or sign-up; a same-site `next` still wins (`afterSignInPath`, no `signUp` option any more).
- **Reminder on the home page** (`components/home/welcome-reminder.tsx`, loaded by `welcome-reminder-lazy.tsx`): a small fixed card (above the assistant button; never pushes the page, CLS) with "Welcome to MechDost, {name}", the existing `verifyEmailBody` sentence, **one action "Verify email"** and a close button. The action opens the account page's verify card (`/account#verify-email-title`: send again, check again) instead of sending a second link seconds after sign-up (no side effect, keeps the 5/hour budget).
- **Who sees it:** only the account created on this device (`lib/auth/welcome-flag.ts`, browser storage key `md-welcome` = Firebase uid + time, written at real-mode sign-up), only while Firebase says the email is not verified, until closed (per device), verified (here or in another tab) or 30 days. Demo mode never shows it (the email check is real-mode only). There is no account-menu email badge today, so none was added.
- **Cost:** the home page loads only the loader (React + one storage read); Firebase, the email check and the session code come in their own chunk on a marked device only (test `welcome-reminder-budget.test.ts`). Texts come from the server (`lib/welcome-labels.ts`), so the home page's client messages are unchanged.
- **Accessibility:** labelled section with an h2, not announced on arrival (as the account card), close button with a name (44 px), focus to `main` after closing, scroll padding while shown so focused controls never hide under it (WCAG 2.4.11).
- **Strings (en + hi):** `account.welcomeTitle`, `welcomeTitleNoName`, `welcomeVerify`, `welcomeDismiss`. Clicks: `home_welcome_verify`, `home_welcome_dismiss`. Audit row `API-HOME-WELCOME`.

## 2026-12-02 — "Ask MechDost" chat sheet v2: layout, layering above the privacy banner, motion (founder)

Founder (2026-12-02): "the chatbot's UI is dogshit, in desktop mode at least … you can give it smooth asf animation and better design". UI only: API, engine, costs and answers unchanged. Details: `docs/design-system.md` § "Ask MechDost" chat sheet; spec 18.

- **Layout.** 408 px sheet bottom-right from 640 px, up to 680 px tall below the header; full-height sheet on phones that follows `visualViewport`. Starter questions fill the empty panel (they were a chip block above the input that left the message area empty); after the first question they return as chips only under the built-in "try one of the suggestions" answer. English subtitle shortened to "Help with products, workshops and orders" so the header is one title line + one status line (Hindi unchanged, fits).
- **Layering.** The sheet stands on top of the open privacy banner (its bottom rises by `--consent-h`) instead of sitting under it (the live screenshot: banner over the input). Stacking order: launcher `z-40` < banner `z-50` < sheet `z-[55]` (was `z-50`, and the banner won by DOM order). The launcher stays hidden while the banner is open (2026-11-30 unchanged). Phones: the full-height sheet covers the banner while open (Q-ASSIST-UI-1, default).
- **Motion.** WAAPI in the lazily loaded panel and two CSS keyframes, transform/opacity only, existing tokens (`--ease-spring-snappy`, `--ease-out-soft`); no animation library. Close always ends `hidden` (exit kept on its last frame until the launcher's state hides it); reduced motion = no movement. The launcher fetches the panel chunk on pointer-enter/focus (dynamic import, nothing added to the first load but two handlers).
- **Modal on phones only (changes the "non-modal" pattern there).** Under 640 px the sheet covers the page, so it is `aria-modal="true"` and every sibling up to `<body>` is `inert` while open (accessibility review 2026-12-02: swipe navigation reached invisible page content); focus goes to the conversation log there so the keyboard does not cover the starters. From 640 px it stays non-modal with focus in the input. Esc is consumed by the sheet (no double dismiss of a page panel) and ignored during IME composition; a closing sheet is `inert`.
- **Stacking step `z-[55]`**, between the banner (`z-50`) and the header search palette / undo toast (`z-[60]`), so a modal search or an undo offer still sits above an open sheet.
- **Review findings not fixed here (minor):** Esc does not close the sheet once focus has left it (from 640 px); after following a result link focus goes to the launcher on the new page (or `body` where the launcher is hidden); the vote thanks keeps `role="status"` inside the log.
- **No new colours, fonts or radii** (18 px = `--radius-dialog`; bubbles use the same value). No new controls, so no new analytics events.
- **"Launcher off-screen at 1440":** not reproduced. Live and local at 1440 × 900 the launcher box is x 1242.5–1401 inside a 1425 px client width (15 px scrollbar), with and without the banner; the reported 1400–1559 matches the right edge read as x plus the 159 px width. Sweep 320–1920 px in en/hi recorded in the builder report.
- **Dev-only finding (not fixed here):** `/` answers 500 under `next dev` (`t.raw is not supported when messages are precompiled`, `lib/welcome-labels.ts`); the live home page works.

## 2026-12-02 — One placeholder for items without a picture; broken pictures fall back to it

Founder (2026-12-02): "we need a good placeholder for items with no images". Live check: a product without a photo showed the navy "blueprint" plate (loud, darker than every real photo next to it), and almost every live product's icon was the generic box, because the icon was picked from the nine demo category keys only while live products sit in sub-categories (Motorcycle oil, Car & SUV tyres…). Real-mode cart lines always showed a cog, also for tyres. A broken photo URL showed the browser's broken-image icon.

- **Decided:** one shared component `ItemPlaceholder` (`apps/web/src/components/ui/item-placeholder.tsx`; server-safe, no hooks, no client JS of its own) with the pure mapping in `apps/web/src/lib/item-placeholder.ts` (slug table, script) and the light half in `apps/web/src/lib/picture-frame.ts` (kinds, frames, attributes, demo-key icons: the only part client lists import, JS budget). A quiet sunken tile (`surface-alt`, 1 px `line` ring) in the **same frame as the picture** (`PICTURE_FRAME`: hero square, card 4:3, thumb square; `ProductPhoto` sizes from the same table, so no layout shift), a disc in `surface` with a category line icon in `muted`, and on card and hero sizes the brand in small `muted` text. No fake photo, no "image coming soon", no emoji, no SKU. Existing tokens only (no new colour, font or radius). Contrast of `muted` on `surface-alt`: 5.7:1 light, 8.3:1 dark (on the disc 6.2:1 / 7.9:1).
- **Icons:** inline SVG paths in the site's lucide line style (24 grid, round caps and joins): tyre, battery, lubricant, brake, filter, spark plug, lighting, chain, bearing, accessory (car care), tool, EV, generic part (hex nut), workshop, 2W, 3W, 4W. No new dependency (lucide has no tyre, spark plug or chain).
- **Mapping from the category code, never free text:** the slug in a table (every category live on 2026-12-02 plus the importers' glossary) → the parent slug when a caller passes it (none does yet: the catalogue card carries no parent) → the slug's own code words (`*-tyres`, `*-batteries`, `brake-*`, `spark-*`…, whole words only) → generic part. An admin-added sub-category gets its family's icon with no admin step when its slug names the family (`premium-tyres`); otherwise the generic part until `parentSlug` reaches the card (follow-up). The bare word `light` is not a code word (it would turn `light-commercial-*` into a bulb). Data without a category (real-mode cart lines, search suggestions, wishlist) shows the generic part.
- **Broken picture:** every product `<img>` carries `data-img-fallback` and is followed by a hidden placeholder. One capture-phase `error`/`load` listener in the root layout head (`IMG_FALLBACK_SCRIPT`; its CSP hash is in `INLINE_SCRIPT_HASHES`) flags a failed image (`data-img-broken`) and clears the flag when a later source loads; unlayered CSS in `globals.css` hides the image (no icon, no alt text, no blur background) and shows the placeholder in the same frame. Works before hydration and adds nothing to the page bundles. Unmarked images (Mechanic Network, tickets, staff previews) are untouched.
- **Accessibility:** decorative (`aria-hidden`) beside a product name; on the product page with no photo it is `role="img"` with `catalogue.photoMissing` ("No photo yet of {name}" / "{name} की फ़ोटो अभी नहीं है"); a broken photo's fallback carries the photo's own description (it is `display: none`, so out of the accessibility tree, until it shows).
- **Where:** product card, product page (no photo; gallery slides, thumbnails and the full view fall back), compare, recently viewed, the cart's "Add before checkout" cards (which now also show the real photo when there is one), cart lines, search suggestions (product rows without a photo now show the generic thumb, so rows keep one left edge), wishlist. Order lines (customer, shop, admin), admin catalogue lists, shop inventory, category tiles, workshop cards and My Garage have **no picture slot** today, so nothing changes there (category tiles keep their emoji, My Garage its own vehicle art); the workshop and 2W/3W/4W drawings are ready for when one is added.
- **Not done (follow-up for the lead):** the cart quote, search suggestion and wishlist answers carry no category, so they show the generic part icon; adding `categorySlug` to those DTOs (and `parentSlug` to the catalogue card) would give them the family icon. The cart shows no product photo even when one exists (separate change).
- **Tests:** `apps/web/test/item-placeholder.test.ts` (every live category, parent and word fallback, the fallback script against a fake document, CSP hash, shared frame, no old artwork); `test/state-audit-server-mock.test.ts` (picture fixtures). State audit: `API-SHOP-PICTURES` (new: photo / no photo across six category codes / broken), `API-PDP-GALLERY` and `API-WISHLIST` gained `picture: ok | broken`; `CART-LINES` states that lines always show the placeholder (no pictures loaded, so no broken state). Design system § "Item placeholder".
- **Gate notes:** the disc carries `data-consistency-exempt` ("placeholder artwork…"): the drawing scales with the frame and is not a UI icon, so the icon-size gate (c-icon) does not apply to it (it fired on gallery thumbnails inside buttons). The placeholder and photo frames use `radius-inset` 12 px everywhere (the card artwork was `radius-tile` 15 px; the wishlist thumbnail box moved from 15 to 12 px), and the fallback layer inherits its frame's radius. A long brand is truncated inside an inline-size-contained tile, so it never widens a card.

## 2026-12-02 — Pre-launch purge of test transactions, test shops and test workshops

Founder: "remove the demo transactions, orders etc etc everything" and "yeah remove the test workshops and shops too".
Ruling: one script, `pnpm db:purge:test-transactions` (dry run by default, `--apply --yes --backup-dir`), selecting by
owner (QA test-phone range, preview-tester list, explicit `--include-user`), never "every row"; anything owned by
someone else is listed as NEEDS A LOOK and kept. Append-only tables are deleted with a named `DISABLE TRIGGER` /
`ENABLE TRIGGER` pair inside the same transaction (DDL rolls back with it; a final assertion refuses to commit with a
disabled trigger); no `session_replication_role`. Kept on purpose: users, catalogue, Mechanic Network content,
`audit_log`, analytics `events`, `webhook_events`. Storage objects are listed, not deleted, by this script. GST invoice
counters are reported only; a reset needs the founder's OK (none exist on 2026-12-02). Mechanic Network R2 files of
removed QA content: `pnpm --filter @mechdost/api ustaad:r2-purge` (reuses the API's SigV4 adapter, no new dependency).
Partner selection uses the QA accounts only (never `--include-user`), and "created by a QA account" alone never
qualifies. A test workshop still named by QA network rows that cannot be unlinked stays unless `--with-network-links`
(founder's call, Q-PURGE-3). Spec 14 notes the purge as the one exception to append-only. Runbook
`docs/runbooks/purge-test-transactions.md`. Not applied yet: waits for the founder's OK (Q-PURGE-1…4).

## 2026-12-02 — Audit batch B: admin access from one table, owner-only delivery mode, city-manager drafts, mechanic standing

Lead's audit batch B (security first, then missing admin capability, then hard-coded values).

- **Owner-only "Who delivers your orders" (spec 24).** The change request and its withdrawal are refused in the API for
  shop staff (403 `OWNER_ONLY`; another shop 404). One helper `apps/api/src/routes/shop-owner.ts` (`ownedShopIds`) is
  shared with the shop team routes. Reading the card stays open to staff.
- **One admin access table (spec 08, spec 13).** `packages/shared/src/admin-access.ts` lists, for every admin section,
  every panel/tab inside a section and every gated button, the permissions it needs and whether they must come from an
  all-cities grant. The web's side nav, tabs, cards and buttons read only this table; `apps/api/test/admin-access-
matrix.test.ts` signs in as every staff role (city-scoped roles with a real city) and probes the real route behind
  each entry, so the table cannot drift from the API guards. `GET /v1/me` adds `allCitiesPermissions` (same rule as
  `cityScopeFrom(...).all`). While `/v1/me` loads, only the overview shows (no click can land on a 403); the demo and a
  failed `/v1/me` still list everything (the API refuses as before).
- **City pickers fed by the role's own cities.** New `GET /v1/admin/scope/cities?permission=` (verified staff holding
  the permission; `{ all, cities }`). Every console city picker uses it; "All cities" is offered only with an
  all-cities grant; a city manager starts on its own city. Settings, content, policies and the home layout wait for
  the scope before their first call (no 404 flash).
- **Shop payout entries were readable by any shop owner** (owners hold `payouts:read`); `/v1/admin/payouts/*` now
  needs an all-cities staff grant (`requireAllCities`).
- **API tightened where the finding was the API:** Usage → "Check now" needs `settings:write` from an all-cities grant
  (was `settings:read`); publishing a new seller agreement version needs `content:publish` from an all-cities grant
  (was `content:write`, which city managers hold). Settings without `settings:write` show read only (fields disabled,
  no save bar).
- **City managers draft, someone else publishes (spec 08 line "Content API").** Content and policy screens save a
  draft for the chosen city when the person lacks `content:publish` (no publish, unpublish or restore buttons); a
  waiting draft shows in the box with "Draft waiting to be published", and a publisher's save publishes it as it
  stands. The home layout has no draft model ("live on save"): without `content:publish` it is read only (Q-ADM-B1).
- **Mechanic standing (founder: "pause or suspend any shop, workshop or mechanic with a reason, history kept").** A
  mechanic is an approved mechanic application; migration **0141** adds `standing`, `standing_reason`,
  `standing_changed_by`, `standing_changed_at` to `partner_applications` (CHECK: only an approved mechanic leaves
  `approved`). `setMechanicStanding` = shared machine `MECHANIC_STANDING_NEXT`, compare-and-set on `version`, reason
  code + the note the mechanic reads, `partner_status_events` (kind `mechanic`), `audit_log`, server event
  `admin_partner_standing_changed` (partnerKind now includes `mechanic`). Effect today: **suspended → no Mechanic
  Network eligibility** (like a suspended workshop); paused is a label only until mechanics take work (Q-ADM-B2).
  API `GET /v1/admin/mechanics` (`partners:read`), `POST /v1/admin/mechanics/{code}/standing` (`partners:approve`),
  both city-scoped by the application's PIN. The browser demo keeps its own store.
- **New admin screens on existing APIs:** Partners → Workshop change requests (approve, or turn down with a reason)
  and Partners → What MechDost owes shops (filters: shop, kind, IST dates; "Download CSV" from the new
  `GET /v1/admin/payouts/entries.csv`, `payouts:read`, admin export rate limit, 5,000 rows).
- **Hard-coded values moved (rules 7, 8):** the delivery "Late" chip and the rider's offer timer bar follow the city's
  `delivery.offer_timeout_min` (`AdminJobRow.lateAfterMin`, `AgentJobCard.offeredAt`); the Mechanic Network feed places
  its promotion after `ustaad.promo.every_n` posts (`ServedPromotion.afterPosts`, ≥ 8); rider invites, coupons and the
  PIN pages pick from the staff member's cities; the roadside advance prefill uses `RSA_DEFAULT_ADVANCE_PAISE`; the SOS
  phone placeholder is neutral text; slot capacity and the service odometer limit come from shared constants; the
  staff Mechanic Network routers answer `STAFF_2FA_REQUIRED` like the rest of admin (`assertAnyPermission`).
- **Not done in this batch (queued):** public rider/mechanic city lists (needs a public live-cities endpoint),
  support phone as an admin setting, report-reason on/off switches in the member UI, `ustaad.notify.digest`, the
  composer media limits, the layout editor's emoji per tile (emoji branch). See questions Q-ADM-B1…B4.

## 2026-12-02 - My Garage vehicle pictures: free-licensed real photos (Wikimedia Commons), never scraped

Founder: real vehicle images instead of drawn placeholders, no paid illustrators or 3D artists, "the ways that work
for free"; he suggested copying CRED's images. Decided: **no image from CRED, CarDekho, CarWale, BikeWale, ZigWheels,
OEM press kits or any source without a free licence.** Allowed: Wikimedia Commons (CC0, Public domain, CC BY, CC BY-SA),
Unsplash, Pexels, Pixabay, each photo's own licence page checked. Commons files whose licence came from YouTube or
Flickr must show a passed licence review. Every photo is recorded in `packages/db/seed/vehicle-photos/manifest.json`
(author, licence and URLs from the Commons API, modification codes) and processed by
`packages/db/scripts/vehicle-photos/process.py` (plates blurred, background removed with rembg, MechDost studio canvas,
WebP + AVIF 640/1280) on a GitHub runner, never on the founder's PC; originals are not committed. **Edited CC BY-SA
photos are shared under the same CC BY-SA version**, and the app must credit every photo (Photo credits page + a
"Photo: author, licence" line where shown; Q-GAR-PHOTO-1, not built). A copyright licence does not clear trademarks
or designs: photos only identify the owner's vehicle. Models without a usable photo keep the drawn art (gaps in the
manifest). Research: `docs/research/garage-vehicle-imagery.md` § Free licensed photos.

## 2026-12-02 - My Garage bay with real photos is built (founder: demo v2 approved, "we will do the my garage thing after")

Founder approved the interactive bay demo v2 with real photos ("first show me the final demo with the real images,
complete demo" → approved) and accepted the credits (Q-GAR-PHOTO-1 (a) closed). Built on branch `feat/garage-bay-photos`.

- **Which photo:** a vehicle shows a photo only when its make, model and type match a catalogue model exactly (case and
  spacing aside; what the vehicle picker saves), never through aliases ("Activa" is the 2001-08 model, "auto" is the
  Bajaj RE): a guess would show the wrong vehicle. Everything else keeps the drawing. Mapping, per-photo ground line,
  headlights, tail lights, beam direction and check-point positions live in ONE module,
  `apps/web/src/content/vehicle-photos.ts` (test `apps/web/test/vehicle-photos.test.ts`). The six demo vehicles keep the
  demo's numbers; the others were placed on 1280 px review sheets and checked by the lead's photo QA.
- **Photos shipped: 30 models** (every processed output viewed at 1280 px on dark and light backgrounds; 35 passed the first review). Lead's photo QA (same day) then dropped 5 more to `gaps` (Innova: soft rear and fringe; Grand i10 Nios, Seltos: rear sliced at the frame; i20: front corner sliced; Avenger: floats above the ground, low resolution), remapped the Pulsar 150 photo to the Pulsar 180 (its decal), cleaned pixels on seven (Scooty Streak plate blurred, Jupiter background slab, Bajaj RE wall through the cab, Pleasure and Thar fragments, Dzire and Kwid ground blobs rebuilt as the soft shadow) and corrected light positions: **30 models ship**. 15 rejects
  moved to manifest `gaps` (background fragments, cut-off parts, one readable plate, a person behind the spokes, a
  Platina 110 sold as the 100, bank and show liveries) and 7 downloads refused with HTTP 429 moved to gaps as
  `not_processed` with their candidate kept (rerun with `--only`). Files in `apps/web/public/vehicles/`; the manifest
  test now requires every file of every credited photo and no orphan files. The temporary photos workflow is deleted.
- **Licence handling:** a credit line under the bay ("Photo: author, licence · edited", linked to the Commons page;
  author and licence in `lang="en"`) and a Photo credits page `/photo-credits` (en + hi, footer link) with author,
  source, licence link, changes from the modification codes, and "This edited cut-out is shared under CC BY-SA x.0"
  for share-alike photos; a note that a photo only identifies the owner's vehicle (no maker connection).
- **Admin switch (hard rule 8):** operational setting `garage.vehicle_photos_enabled` (boolean, default on, global;
  Admin → Settings → Catalogue). The full-garage answer carries it as `vehiclePhotos`; off shows every vehicle as the
  drawing with no credit line. One model's photo is hidden by moving it to the manifest `gaps` (a per-model setting
  would need a new setting kind; not needed now).
- **Daytime bay supersedes "the bay stays a dark room" (2026-11-29) for the live bay:** the approved demo v2 draws a
  daytime bay with a window in the light theme and the night garage in dark. New scoped tokens `--gb-*` in
  `garage.css` (wall, pegboard, floor, daylight, lamp-off dim, bay text); the empty-garage gate keeps its dark bay.
  Bay 430 px (440 from 1024 px), radius 24 px; the skeleton matches.
- **Left out on purpose (founder 2026-12-02, mid-build):** the tap-on-parts check points and their part cards ("in the
  garage we need to not make the parts thingy rn"): positions stay in the data module (`spots`) and
  `lib/garage/bay-model.ts` already reads each point's status from the real parts and papers, unrendered. **No sound**
  at all for now.
- **Planned follow-up (founder, not built):** real sounds and a "start the vehicle" interaction (tap to start: engine
  start sound, the lights come on, a slight shake). It hangs off the bay's vehicle rig and the lamp/light state without
  changing the bay's structure.

## 2026-12-02 — No emoji as icons: one SVG icon set (duotone tiles + plain lucide), with a small motion

Founder: "the website still has emoji at some places", then "replace them with svgs or smth so we can add a lil smooth
animation to it" and "give those svg a lil modern design that looks aesthetic and is easy to tell apart, eye-catchy but
doesn't hurt our eyes". **Supersedes** the emoji parts of 2026-11-01 (emoji in empty states, partners page, promise
strip, admin category emoji), 2026-11-01 "Emoji in navigation" (what was left of it: shop chips, cart), 2026-11-30
"Emoji stay where they are not home tiles (shop filters, cart) until reviewed" and the 2026-11-30 rule that an emoji the
admin saved still wins on a home tile.

- **Rule:** no emoji is used as an icon or a label anywhere on the site (storefront, account, partner portals, admin
  console, login, policies, map markers). Every icon is an SVG: plain lucide line icons for utility marks (buttons,
  inputs, menus, inline meta such as a pin before an area, a lock before the delivery code), and the **duotone icon
  tile** for prominent content icons (shop category chips, home category tiles, cart empty state and its category
  links, partners cards, workshop promise strip, account overview tiles and empty states, policy section cards, demo
  role chips, workshop cards, portal headings, admin empty states). Typography is not emoji and stays: ₹ → · × ✓ ★ ☆ ✕
  ● ○ ⌘ © ™. Emoji people type (Mechanic Network posts and comments, reviews, chats) are their content and are kept.
- **Visual style (decided 2026-12-03, see the next entry: direction 1, soft 3D squircle). Was pending (founder, same day: "those svgs look horrible" about the hand-drawn set):** the branch still draws the tiles with our own placeholder drawings as a stand-in; the founder picks one of three styles built from professional MIT icon families (Option A Phosphor duotone in a calm tinted tile, B Tabler line with an even 1.5 px stroke in a tinted square, C bold: vivid colour chip per category with a crisp white Phosphor glyph, D bold: vivid Phosphor duotone on a light tint of its own hue; review sheets `icon-options-{A,B,C,D}.png` and round 2 `icon-directions-{1-soft3d,2-bulk,3-accent}.png`, Q-ICON-1; founder: "modern and sharp", "eye catchy and not dull"). C or D would need a second set of vivid tokens (decision when picked) and only the chosen SVGs are copied into the repo with their licence (no package dependency). The structure below (one `IconTile`, tones, motion, pickers, guard) stays whatever the style. **Craft rules for the copied SVGs** (lead 2026-12-02): 24 × 24 canvas with a 20 × 20 live area; stroke-based sets at stroke 2 on 24 (3 on 48, 1.5 on 16), `currentColor`, strokes on half-pixel coordinates for odd widths and whole for even, fills on integers, `fill-rule="evenodd"` for holes, optical centring of asymmetric glyphs, corner radius scaling with size; each icon checked in plain `currentColor` and cleaned SVGO-style (no editor attributes, transforms baked) before it lands; licence (MIT, Phosphor / Tabler) kept beside the files.
- **Duotone tile** (`components/ui/icon-tile.tsx`): a soft tinted tile with a crisp line drawing (1.5–2 px stroke) over
  a low-opacity fill of the drawing's main body. Our own drawings (the item-placeholder set: tyre, battery, oil can,
  brake disc, filter, spark plug, bulb, chain, bearing, spray bottle, wrench, EV plug, nut, workshop, 2W / 3W / 4W)
  or any lucide icon. Sizes 24 / 32 / 44 / 56 / 80 px with 16 / 18 / 24 / 32 / 40 px drawings (the 32 px drawing of the
  56 px tile is tile artwork, exempt from the c-icon gate with a reason). Always `aria-hidden` next to visible text.
- **New colours (rule 2):** eight calm icon tones, each a tile + line pair in light and dark (`--color-tone-{slate,
amber, green, blue, teal, plum, rose, olive}` and `-bg`), low saturation, derived from the navy palette; the brand
  orange is the `accent` tone (accent-soft pair) and is used sparingly (tools, workshop, services). Line on tile ≥ 5.5:1
  in both themes (tokens test, non-text ≥ 3:1 required). Families differ by drawing as well as colour (never colour
  alone): tyre slate, oil amber, battery green, bearing blue, filter teal, parts plum, accessories rose, EV olive,
  tools accent.
- **Motion (tokens `--duration-icon-in` 360 ms, `--duration-icon-touch` 280 ms, `--icon-stagger` 35 ms):** only the
  drawing inside the tile moves, never the tile (no layout shift); transform and opacity only; no JS animation library.
  `appear` settles the drawing in once (opacity + 3 px rise + 0.9→1 scale), staggered 35 ms per item and capped at 8
  steps (cart empty state, partners cards; home tiles already have the scroll reveal). Inside a `.group` link or button
  the drawing makes a small touch on hover **and on keyboard focus**: wheels, bearings and brake discs roll 30°, the
  wrench and nut turn −14°, battery / oil / bulb / EV fill up (fill opacity 0.2 → 0.42), the rest lift 1.5 px.
  Everything is off under `prefers-reduced-motion`.
- **Admin control (rule 8):** the home layout's per-category **emoji** field is replaced by an **icon picker** (Admin →
  Home layout: "Icon for Tyres", options = the drawings of the set, default "Its own icon"); stored as `icons` in
  `site.home_layout` (`HOME_ICON_KEYS`, shared). Policy sections get an **icon picker** too (`icon`, one of
  `POLICY_ICON_KEYS`, default the document icon) instead of the emoji box. The legacy `emoji` fields are still accepted
  when read (no migration; the live database had none on 2026-12-02, read-only check of 744 text / jsonb columns) and are
  never shown; the editors save them empty. The shop chips and cart links follow the category code (as before, they
  never read the API layout). The demo-mode admin editor shows the icon but has no picker (demo storage only).
- **Map markers:** workshop pins, the Mechanic Network pin and the address pin draw a line wrench / house (DOM-built SVG,
  `lib/map-glyph.ts`), the map switch a satellite line icon.
- **Guard:** `apps/web/test/no-emoji-icons.test.ts` fails on any Extended_Pictographic character or U+FE0F in
  `apps/web/src`, `packages/shared/src` and the en / hi locale files (comments included), except © ® ™ and arrows, and
  except the My Garage files, which another branch is rewriting (their one ⚠ mark is on the follow-up list).
- **Shared:** `VEHICLE_ICON` (2W / 3W / 4W emoji) removed from `@mechdost/shared/vehicles`; the web draws the vehicle
  types (`components/ui/vehicle-icon.tsx`, `lib/picture-frame.ts` `vehicleKind`). `lib/emoji.ts` deleted.

## 2026-12-03 — Mechanic Network: read-only staff view with the in-network moderation (Q-U-STAFF1 = yes)

Founder (answering Q-U-STAFF1): "build the read only staff view along with the moderations that I told you to show
for the users". Supersedes the "Not done (queued Q-U-STAFF1)" line of the 2026-12-03 staff-view entry. Branch
`feat/ustaad-staff-feed`, no migration. Details: spec 23 § 21-SV; spec 13; spec 12.

- **Who reads:** staff sessions holding `ustaad:read` or `ustaad:moderate` (super admin, community, ops, city
  managers, support), not members, within the union city scope of those permissions. Finance, marketing and catalogue
  keep the staff card; staff who joined stay members; banned members stay banned.
- **API default deny:** only `GET` routes on one shared allowlist (`packages/shared/src/ustaad/staff-read.ts`); every
  other member route is 403 `USTAAD_STAFF_READ_ONLY` (writes and the viewer's own lists, messages included). Reads take
  a typed `UstaadViewer`; writes keep the member actor type. A staff viewer resolves to "no member" (the nil uuid) for
  likes, saves, follows, blocks and "mine": nothing invented, nothing written, no counters moved (Discover cap, story
  views, promotion impressions, member events).
- **Held and removed items, marked:** lists show what members see; by id, moderators (not `ustaad:read` alone) open
  held / removed posts, held comments, removed questions and held jobs of their cities, each marked in words ("Members
  do not see this post: …"), never author-deleted items or legal holds (security review below). Reported items are marked by the staff panel's open-report count (existing `items/status`).
- **City scope everywhere (lead security review the same day):** a city-scoped staff reader gets 404 on another city's
  post, comments, question, job, profile, member posts, best answers and media URL, and its lists, Discover and tag
  counts leave other cities out; all-cities staff see everything. Tested per route.
- **No new audit row:** no DM content and no exact location is exposed (DM reading stays report-only and audited);
  held and removed content of the staff member's cities was already readable to `ustaad:read` in the console. Every
  moderation decision is audited as before.
- **Moderation actions = the founder's list from 2026-12-02 (§ 21-ST), nothing invented:** Keep (open report only),
  Remove, Warn, Restrict, Ban 1 / 7 / 30 days / permanent (four-eyes), reason code + optional note, consequence and
  confirm; Pin / Feature on posts; open-report count and "Open in Admin". In the read view the post ⋯ sheet holds only
  Staff tools, comments / questions / answers keep the inline disclosure, a profile shows Staff tools as its one action.
  Not added: hide, verify, mark resolved, suspend (not in the list); stories and messages stay without staff tools.
- **Web:** one "Staff view, read only." note with a community-console link; member controls hidden, not disabled;
  member-only pages show one members-only card (pages opt in to staff reading, default deny); the network clients
  refuse a staff reader's non-allowlisted calls before they go out. Events `ustaad_staff_read_console`,
  `ustaad_staff_read_home`.
- **Not verified here:** a live run against the real API with a real staff account (tests use PGlite and the audit's
  mocked API).
- **Independent security review (2026-12-03), fixed on the branch:**
  - **M1, what a read-only role sees by id:** `ustaad:read` alone sees only what members see (plus report counts in the
    staff panel). Held and removed posts, held comments, removed questions and held/removed jobs open by id only for
    `ustaad:moderate` in its own city scope (`UstaadStaffViewer.moderate`). Author-deleted posts (`hidden_author`) and
    anything under a legal or child-safety hold (`ustaad_removed_archive.legal_hold`) never show in the read view: they
    stay console-only, where access is controlled and audited.
  - **M2, trace:** every by-id staff read of an item members cannot see writes one `audit_log` row
    `ustaad.staff_read` (actor, `ustaad_post|comment|question|job`, id, city, status, reason `staff_view`; never the
    content). Member-visible reads are not audited. Media of non-visible items is never signed in the read view (the
    console's audited media view stays the way), so no media row is needed. Client event `ustaad_staff_read_started`
    once per page session (pseudonymous, no ids).
  - **L3, directory scraping:** a staff reader sees at most 200 member cards a day in Discover and its suggestions
    (`USTAAD_RATE_RULES.staffMemberCards`, Redis in production, fail closed; 429 `USTAAD_DAILY_CAP`). The console's
    capped member search stays the bulk tool.
  - **L4, blocks:** staff authority overrides a member's block. A member who blocked someone who is now staff cannot
    hide from that staff member's read view (the staff viewer is "no member", so the block does not match). Intended.
  - **City picker (resolves Q-U-STAFF2):** `?city=` (inside the scope, 404 outside) on Jobs, Top posts and Discover
    tags, as Discover people already had; the read-only note carries a small city picker for staff with more than one
    city (`GET /admin/scope/cities?permission=ustaad:read`, en + hi, `ustaad_staff_read_city`), kept for the tab.

## 2026-12-03 — Icon style chosen: soft 3D squircle (Q-ICON-1 = direction 1)

Founder picked direction 1 of the round-2 sheet (`icon-directions-1-soft3d.png`). Applied on `fix/no-emoji-icons`;
supersedes the "visual style pending" line of 2026-12-02.

- **Category drawings** (tyre, oil, battery, bearing, filter, part, accessory, tools, EV, brake, spark plug, bulb,
  chain, workshop, 2W, 3W, 4W) render as a **soft 3D squircle**: the category's own hue, lit from the top (a lighter
  top mixed 78 % hue / 22 % white, a radial sheen), an inner highlight, a 2 px darker lip at the bottom and a soft
  shadow in the hue (black in dark mode); a white filled glyph with a 1 px cast shadow. Radii are token radii (8 / 9 /
  12 / 18 / 24 px for the 24 / 32 / 44 / 56 / 80 px tiles).
- **Glyphs:** Phosphor Icons 2.1.1, fill weight, **MIT** (licence `apps/web/public/icons/PHOSPHOR-LICENSE.txt`), copied
  as single symbols into one SVG sprite `apps/web/public/icons/category-icons.svg` (19 symbols: the 17 drawings plus "all categories" and the cart; 8.6 KB, about 3 KB gzip,
  cached; no package dependency). The tyre is our own **front-facing** drawing on the same 256 grid (thick ring with
  10 tread grooves, hub and four spokes, `fill-rule="evenodd"`), because the Phosphor tyre is side-on and unreadable at
  20 px. Tiles reference the sprite with `<use>`, so the glyph data adds **no JavaScript** (the old inline line
  drawings and fill shapes left the tile component; `ItemPlaceholder` keeps its own line drawings). Phosphor's
  drawings are fill-based on a 256 grid, so the stroke rules of 2026-12-02 apply to our own tyre only (integer and
  .5 coordinates, even-odd holes).
- **New colours (rule 2):** 12 category hue tokens `--color-cat-{indigo, amber, emerald, sky, teal, violet, pink,
orange, lime, coral, blue, cyan}`, the same in both themes (the tile is its own surface); white glyph ≥ 3:1 on the
  hue and on the lighter top (tokens test). Families: tyres indigo, lubricants amber, batteries emerald, bearings sky,
  filters teal, spare parts violet, accessories pink, workshop tools orange, EV lime, workshop coral, 2W blue, 3W
  orange, 4W cyan. Shapes differ for every family (never colour alone).
- **Motion:** on hover and keyboard focus of the enclosing `.group`, the tile lifts 2 px (transform, no layout shift)
  and a sheen fades in over its top; the glyph scales 1.06, wheels and bearings roll 36°, tools and nuts turn −12°.
  `appear` settles the glyph in once (staggered, capped). CSS only; off under `prefers-reduced-motion`.
- **Unchanged:** lucide icons in tiles (account sections, policy cards, partner steps, login recovery) keep the calm
  tinted tile; small utility icons stay plain lucide; inline vehicle glyphs (`VehicleIcon`) use the same sprite in the
  text colour.
- **JS budget:** client lists (shop chips, cart) import the lean `KindTile` (`components/ui/kind-tile.tsx`); which hue
  and which hover touch each drawing gets is CSS keyed on `data-kind`, so no colour or motion table ships to the
  browser. `IconTile` delegates category drawings to it and keeps the tinted lucide tiles.

## 2026-12-02 — Sign-in speed pass 2: reCAPTCHA Enterprise warmed, staff code step opens before the SMS, warm API connections

Founder: sign-in and two-step still slow. Production `auth_timing` after the pass-1 deploy: customer password total ≈ 2.6 s (`apiMs` 2560 = API 895 ms [`srvBotMs` 487, `srvPwMs` 334, `srvDbMs` 192, `srvSessionMs` 65] + network + `exchangeMs` 1291); staff password step 10.5–11.6 s of which `smsSendMs` 8.0 / 10.4 s; staff code step ~6 s (`codeConfirmMs` ~3 s, `apiMs` ~2.3 s). **Corrects** the pass-1 line "the SMS send … not ours": most of it was ours to fix.

- **Root cause 1 (SMS send 8–10 s): the warm-up warmed the wrong reCAPTCHA.** The project enforces reCAPTCHA Enterprise for phone sign-in (decision 2026-12-01). In Firebase JS SDK 1.13.11 (`_verifyPhoneNumber` → `handleRecaptchaFlow` → `injectRecaptchaFields` → `RecaptchaEnterpriseVerifier.verify`) an enforced project never uses the v2 `RecaptchaVerifier` we rendered while the person typed (only on AUDIT fallback). The first send per page therefore fetched the project's reCAPTCHA config, downloaded `recaptcha/enterprise.js`, waited for it to start and ran the check, one after another, then asked Google to send. **Fix:** `warmRecaptcha` also calls Firebase's public `initializeRecaptchaConfig(auth)` once per page at the first touch of the form (config fetched, Enterprise script loaded and started); the send then only asks the running script for a token. The v2 warm-up stays as the AUDIT/refusal fallback. Nothing is sent by warming; the SMS still goes only after the API verified the password. Emulator/real-device numbers not measurable here (the emulator has no Enterprise): expected saving one config round trip + the script download and start, roughly 2–5 s of the 8–10 s on a phone; the rest is Google's token + send.
- **Root cause 2 (perceived): the password button waited for the SMS.** Now the code step opens as soon as the API answers `staff_code` and the send runs behind it (`lib/auth/background-send.ts`: only the newest send counts, "Back" drops a late answer, the code check waits for the send it belongs to). The lead says "We are sending it to +91 … now; you can type it here as soon as it arrives" until the send answers, then the usual lead and a polite "Code sent to your phone."; a failed send shows the existing error and opens "Send again" at once (no 30 s wait). Expected: password step on screen in ~2.5 s instead of 10.5–11.6 s; the SMS itself arrives no later than before.
- **One send at a time.** Because the step no longer blocks, "Back" and sign in again, or "Send again" during a slow send, could start a second Firebase send; both share the module's verifier and confirmation. `sendPhoneCode` now queues: a new send starts after the previous one settled (test: overlapping sends in `warm-recaptcha.test.ts`, red-green checked).
- **Root cause 3 (`srvBotMs` 487 ms, part of `srvPwMs`): cold connections.** Node's `fetch` drops idle connections after 4 s and sign-ins are minutes apart, so each one paid DNS + TCP + TLS. Measured from Raipur (two runs): Cloudflare siteverify cold 487 / 663 ms, warm 39 ms; Identity Toolkit cold 396 / 459 ms, warm ~310 ms; the new client after 15 s idle: 92 ms. **Fix:** `apps/api/src/auth/keepalive-http.ts` (one `node:https` agent, idle sockets kept 60 s, no new dependency; a socket the server closed while idle is retried once on a new one, any other error fails closed as before) for siteverify and `signInWithPassword` (not the emulator); `POST /v1/auth/warm` (no body, no state, 204, global per-IP API limit) opens both connections, at most once per 20 s for the whole process however often it is called; the sign-in page calls it at the first touch and on later focus (at most every 15 s). Expected: ~0.4–0.5 s off `srvBotMs` and ~0.1 s off `srvPwMs` on every password sign-in.
- **Customer extras:** while the API answers, the likely landing page is prefetched (nothing shown before success).
- **Considered and refused (security):** running Cloudflare beside the password check. Either the failure count is hit before Cloudflare passed (anyone could lock any account without solving the check) or it is refunded (unbounded Firebase password checks, and Firebase's own lockout, against a victim's account). Order stays: per-IP limit → Cloudflare → failure count → password (spec 01). Warm connections take most of that 487 ms off instead. **Navigating before the token exchange:** refused, the API takes only Bearer ID tokens (no cookie session) and an early page would read "no Firebase user" and end the site session (`session-ended-race`). **Staff code step (~6 s):** the confirm and the exchange are two Google round trips each inside the SDK; the only large lever is checking the code server-side (verificationId + code in the second API call, the API asks Identity Toolkit), an auth-design change queued as Q-SIGNIN2 (default: not built; founder 2026-12-03: no, see below).
- **Telemetry:** `auth_timing` gains `codeStepMs` (staff: button to code step on screen) and `captchaWarm` (`cold|pending|ready|failed`, where the Enterprise warm-up stood when the send started). Staff `flow=password` events are now reported when the background send answers (`totalMs` still includes the send; the perceived wait is `codeStepMs`). How to measure after deploy: spec 12 `auth_timing` query; compare medians of `smsSendMs` by `captchaWarm`, `codeStepMs`, and `srvBotMs`/`srvPwMs` against the numbers above.
- **Tests:** `apps/api/test/auth-keepalive.test.ts` (kept-alive agent, stale-socket retry once, no retry otherwise, warm throttle, `/v1/auth/warm`), `apps/web/test/staff-background-send.test.ts` (ordering, Back, resend, warm-API throttle), `warm-recaptcha.test.ts` (+ Enterprise warm once, failure dropped), `staff-phone-nobreak.test.ts` (+ new lead). Strings `auth.staffLeadSending`, `auth.staffCodeSent` (en + hi).

## 2026-12-03 — Staff phone code stays checked in the browser (Q-SIGNIN2: no)

Founder (2026-12-03): "no, skip checking the staff code on the server; keep the current two-step design". The staff second step stays as decided on 2026-11-01 and 2026-11-14: the browser confirms the SMS code with Firebase, then repeats `POST /v1/auth/password` with that fresh phone ID token (≤ 5 minutes old, same account, one code per sign-in). The server-side code check proposed in the pass-2 entry above (about 2.5 s saved on the code step) is not built. The code step's remaining time (~6 s: Firebase confirm ~3 s, the API call, the token exchange) is accepted; pass 2's warm connections still apply to it.

## 2026-12-03 — Staff confirm speed: the admin page lands without waiting for another /v1/me, prefetched while the code is typed

Founder video (live site, before pass 2, 2026-12-03 01:40 IST): the SMS code was filled by autofill and "Checking…" was still up 3.5 s later. The chain code → Firebase confirm (2 Google calls) → `POST /v1/auth/password` → custom-token exchange (2 Google calls) is strictly sequential: each step needs the one before, the confirm stays in the browser (Q-SIGNIN2) and navigating before the exchange stays refused (`session-ended-race`). So the cuts are around it (round-trip table in spec 01 "Staff code step"):

- **Admin frame starts from the sign-in answer.** The answer already carries the API's `meView`; `finishReal` keeps its two access lists in memory (`lib/auth/signin-me.ts`, no name, phone or email; 15 s, cleared on sign-out, never storage) and the admin frame's access state starts `ready` from it instead of a skeleton until `GET /v1/me` answered. `/v1/me` still runs behind it and replaces it; a failed refresh keeps the seeded access. A UI hint only: every admin call is still checked by the API; claims are not read.
- **Prefetch at code-step open, not at 4–5 digits.** SMS autofill fills 0 → 6 at once, so a digit trigger would never fire early. When the API answers `staff_code` (password already verified) the page prefetches the staff landing (`afterSignInPath` with the admin role), loads the `admin-api` chunk and warms the API connection again. Prefetches only; nothing is shown before the sign-in ends. `router.prefetch` defaults to `PrefetchKind.AUTO` (PPR strategy: the static shell); the admin route has no `loading.tsx`, so how much of it is prefetched is unverified (check on the deployed site).
- **Auto-submit** on the 6th digit already existed (`use-auto-submit-code.ts`), unchanged.
- **Telemetry** (`auth_timing`, spec 12): `sendWaitMs` (the code check waiting for its SMS send, now inside `totalMs`), `fbVerifyMs` / `fbLookupMs` / `fbTokenMs` (the Google calls inside `codeConfirmMs` and `exchangeMs`, from Resource Timing, `lib/auth/google-split.ts`, kept by a `PerformanceObserver` from the moment the sign-in client loads because the 250-entry buffer can be full on a long visit). No `confirmMs`: the `staff_code` event's `totalMs` is the confirm-to-leaving time and `codeConfirmMs` the Firebase confirm. Landing time (push → admin ready) is still not measured.
- **Considered, queued (Q-SIGNIN3):** checking the code with one direct Identity Toolkit call (`accounts:signInWithPhoneNumber` with the verification id) instead of the SDK's confirm, which also reloads the user (`accounts:lookup`) and saves a throwaway phone session. Still a browser-side Firebase check (inside Q-SIGNIN2), saves one Google round trip (~0.3–0.6 s, read `fbLookupMs` first) and leaves no phone-only session behind on a refused second call; but it steps outside the SDK. Default: not built.
- **Threat check (founder 2026-12-03: "don't create any security vulnerabilities"):** (a) the second factor cannot be skipped or reordered: the profile is kept only in `finishReal`, which runs only after a `signed_in` answer and a finished token exchange; before the code is confirmed only the `/admin` route shell (what any anonymous visitor gets, the API takes Bearer tokens only), a static JS chunk and the existing `/v1/auth/warm` are fetched, never `/v1/me` or admin data. (b) No token or claim is read in the browser; no forced refresh was removed; the seeded access is the API's own answer and only shapes the menu, every admin call is still checked (`STAFF_2FA_REQUIRED`, permissions, scope); a failed refresh keeps it instead of "everything listed". (c) No new endpoint. (d) Double submit: `guarded` unchanged; code reuse: the API's one-code-once count unchanged; two tabs / session ended elsewhere / sign-out: the seed is per-tab memory, cleared by `forgetAccountOnDevice`, overwritten by the next sign-in, gone after 15 s. (e) Analytics gets durations only; Resource Timing URLs (they carry the public Firebase web key) are matched, never sent. Pass-2 code on main checked against the same list: no finding that weakens a check; note that `keepalive-http.ts` retries a POST once on `ECONNRESET`/`EPIPE` from a reused socket, which can in rare cases also follow a request that did arrive: at worst one extra Firebase password check (our failure count is taken once, before) or a refused single-use Cloudflare token (fails closed).
- Expected (estimates, not measured): ~0.5–2.5 s off "code complete → admin usable" (steps 6–7 of the table); the confirm and the exchange themselves unchanged.

## 2026-12-02 — Header search navigates the site too ("Pages" results) and the palette is cleaned up (founder)

Founder: "the search at the top — make it so users can navigate our website via that too: if I search 'mechanic
network' or 'ustaad network' it should show those and I should be able to click and go there, and other stuff too;
research how to make it good; and the UI of that search could improve, it looks a bit too messy right now."

**Research (fetched 2026-12-02).**
[Baymard, autocomplete design](https://baymard.com/blog/autocomplete-design): keep the list short (about 10 on
desktop, 4 to 8 on phones), no scrolling area on desktop, show the active row with a background and keyboard
looping, dim the page behind, give phone rows large targets, keep chat widgets and banners from crowding the list.
[Algolia, federated autocomplete](https://www.algolia.com/doc/guides/solutions/ecommerce/search/autocomplete/federated-search)
and its recent-searches plugin: one labelled section per source, a small limit per source, recent searches stored on
the device (shown only when there are some, about 4), useful content in the empty state, a per-section no-result
message. [Retool, designing the command palette](https://retool.com/blog/designing-the-command-palette): sections
mirror the site's own structure, but the best match must not sink under weaker matches of another section ("Top
result"). [W3C APG combobox with list autocomplete](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-autocomplete-list/):
focus stays in the field, `aria-activedescendant`, ↑ ↓ wrap, Enter picks, Escape closes. Modern Web Guidance
(dialog close requests): a modal `<dialog>` closes on Esc and, in Chrome/Edge/Firefox, on the Android Back gesture.
Flipkart/Amazon suggest lists mix query suggestions, categories and products with thumbnails, which the palette
already did.

**Decided.**

- **Pages and features in the same palette.** _(Superseded the same day by the "later" entry below: the registry is now `site-nav-data.ts` with 56 destinations and a phrase table, the matcher understands questions and Hinglish, and "Sign in" is decided by the path.)_ A typed registry (`packages/shared/src/search/site-nav.ts`, 45
  destinations: Mechanic Network, My Garage, Roadside help, workshops, all products, offers, bulk orders, track order,
  the account sections, coins, wishlist, compare, cart, help/WhatsApp, sign in, partner applications (seller,
  workshop, mechanic, delivery), application status, for garages, fleets, every policy, home; plus the admin console
  and the shop/workshop/delivery portals). Each has a route, an icon code and keywords in English, Hinglish and Hindi
  with common misspellings ("ustaad", "ustad", "mistri", "मिस्त्री", "मैकेनिक नेटवर्क", "sos", "puncture", "tow",
  "my vehicles", "service reminder" …). Titles live in the locale files (`siteSearch.dest_<id>`, hard rule 10) and
  reach the lazy palette as props for the current language only.
- **Matcher in the browser, tiny, no library** _(first version; superseded below)_. Every typed word must fit a word of the title or of one keyword:
  exact 1, prefix 0.85, typo 0.6 (whole words of 5+ letters only, 1 edit, 2 from 8 letters); the whole phrase typed
  exactly wins; a breakdown search (`matchesRoadsideIntent`) puts Roadside help first. At most 4 page rows. Product
  words never pull in a page (tests: exide, battery, 20w40, tyre, oil, bulb, brake, filter, clutch, coolant, बैटरी,
  टायर). No dependency added (checked against `docs/research/security-vulnerabilities.md`: none needed).
- **Where page rows go.** A strong page match (now score ≥ 85, `NAV_STRONG`; first version 95) shows the Pages group above
  the catalogue groups ("Top result" idea); a weaker one (a prefix such as "break" → breakdown) shows it after the
  products. "Search for “…”" stays the first row (Enter with no arrow still searches).
- **Who sees what.** The build and city decide on the server, with the footer's gates (L354): offers in real data
  mode, bulk quotes where they exist, roadside only where the city has it, the bell page with real sign-in, account
  sections only where the build has them. Role-gated rows are decided **by the path prefix**, never by a flag on the
  entry: `/admin…` only for staff, `/partner/shop|workshop|delivery…` only for that role; guests and customers never
  see them, and an admin-added link into a portal cannot leak either. "Sign in" hides once signed in.
- **Admin control (hard rule 8).** One settings document `site.search_destinations` (global; the `site.home_layout`
  pattern: compare-and-set with `version`, audit `search_nav.saved`, server event `admin_search_nav_saved`, web cache
  tag `site-layout`). Admin → Layout → "Search: pages and features": hide a built-in page, rename it in English and
  Hindi, add search words, add up to 20 own links (internal path only: one leading `/`, no `//`, no scheme, no
  backslash; both titles required). Cleaned on save and again leniently on read (a bad row = the built-in list). API:
  public `GET /v1/site/search-destinations` (cacheable 60 s / 300 s CDN), `GET|PUT /v1/admin/site/search-destinations`
  (`content:write` / `content:publish`, all-cities grant). No migration (the `settings` table takes the new key).
  The demo build has no editor (it shows the built-in list).
- **Palette UI.** One native modal `<dialog>` (top layer: above the privacy banner and the chat sheet, the page behind
  inert, Esc and the Android Back gesture close it, focus returns to the opener). From 1024 px the 640 px palette at
  10vh; **under 1024 px a full-screen sheet** with the field on top, `100dvh`, safe areas kept. **This supersedes the
  phone part of 2026-11-27** (inline field over the bar, suggestions dropping under it, page still scrolling): the
  inline drop-down was crowded by the privacy banner and the dock and could not show grouped results (live
  screenshot 2026-12-02). One listbox of labelled groups (Pages, Categories, Brands, Products; headers are not
  options), one row height (48 px), a 36 px icon tile or product picture on every row, matched words highlighted
  (`accent-soft`), the selected row `bg-pill` with a 3 px accent bar and an Enter glyph from 1024 px, key hints in a
  footer from 1024 px only. Before two letters: recent searches (this device, at most 5, scrubbed of phone numbers
  and emails, a Clear button; Q-SEARCH-1), "Go to" shortcuts (Mechanic Network, My Garage, Roadside help, workshops,
  track an order, offers/bulk where offered), popular searches and categories. Previous product rows stay until the
  next answer lands (no jump); nothing found at all shows one line and one action ("Browse all products").
- **Analytics (rule 9).** Client `search_nav_selected { dest, position, from: query|shortcut, query_length }` (no
  query text); a search with no product and no page sends the existing `search_zero_results` with `source: header`;
  recent-search reruns send `search` with `source: header_recent`; Roadside keeps its click id
  `header_search_roadside`; the editor sends `admin_site_change` area `search_nav`.
- **JS budget.** The registry, matcher and override logic import only from the lazy palette chunk and the lazy admin
  chunk (guard `test/search-budget.test.ts`); the header passes only titles. The always-loaded trigger and the assistant launcher grew slightly (focus
  fallback, `/` guard, the "Ask MechDost" listener): **not measured on this PC; CI must run `measure-js` before merge**
  (`/shop` and `/cart` had under 1 KB spare)
  (the inline mode is gone).
- **Not built (listed for the founder):** there is no Photo credits page (credits are a footer line) and no
  `/business` index (For business opens `/business/garages`), so neither is a destination. `/business/apply` needs a
  `?kind=` and is reached through the business pages.

### 2026-12-02 (later) — Site search: smart page finding, role-aware, "Ask MechDost"; palette look waits for the founder

Founder, the same day: "ew the search ui is still bad … honestly it's worse"; "the search needs to be role aware too
right?"; "I searched 'apply' and it didn't show any page related to that"; "so you didn't make it smart".

- **Why "apply" failed:** the phrase table had no "apply" (titles said "Sell on MechDost", "Join as a mechanic"), and
  the live site has no page finding at all yet (this branch is not deployed). Fixed in the table, with a regression
  test: "apply", "join", "register", "become partner", "work with us", "job", "naukri", "आवेदन" offer Become a
  partner and every application (seller, workshop, mechanic, delivery; business/fleet pages too).
- **Smart, free, fast:** the registry moved to `packages/shared/src/search/site-nav-data.ts` with a curated phrase
  table (15–30 phrases for the important destinations: questions, Hinglish, Hindi, misspellings). The matcher drops
  stop words in English, Hinglish and Hindi ("how do I", "where is my", "kahan hai", "मेरा"), stems plurals, ignores
  word order, matches partial last words, allows typos from 5 letters, maps everyday words to the table's words
  (parcel → order, remove → delete, scooter → bike …), lets words explained by different phrases of one destination
  add up, and never lets a pure product search ("exide battery", "20w40 oil", "brake") land on a page. No AI call,
  about 1–2 ms per keystroke after the first (7 ms cold on this PC). Test suites:
  `packages/shared/test/site-nav-queries.test.ts` — 154 real-world queries (the tuning set) **100 % top-1** (gate
  ≥ 95 %); a second set of 40 scored **55 %** on its first run, the synonyms, the 50 % rule and the adding-up were
  then added because of those misses, after which it scores 97.5 % (so it is a regression check, not a held-out
  score); a **blind set of 50** written by a separate model from the titles only, run once and not tuned against:
  **76 % top-1** (gate 72 %). The blind misses show the next generic gaps: Hinglish verbs and fillers ("dikhao",
  "kare", "aur", "use"), Devanagari words that are not in the table ("डाउनलोड", "बनाना"), 4-letter typos ("ordr"),
  and "notification band karna" landing on Notifications instead of its settings. A product word in the query
  ("bike battery", "car tyre", "bike oil") is a product search unless one phrase explains every word (negative
  tests). The phrase table is admin-editable through the same `site.search_destinations` document (now up
  to 40 phrases of 80 characters per destination).
- **Role-aware, from the path** (`apps/web/src/lib/site-nav-candidates.ts`, tested per role and permission set in
  `apps/web/test/site-nav-candidates.test.ts`; the section permission is checked on the final path, so an admin-added
  `/admin/…` link obeys it too). Guests are also offered the account pages **through sign in** (the row opens
  `/login?next=…` with "Sign in to open"), so "where is my order" or "change password" still leads somewhere
  (Q-SEARCH-4). Guests see public pages, sign in and every application; signed-in people see their
  account pages, the bell and application status (never "Sign in"); shop, workshop and delivery partners see their
  own portal pages (11 new destinations: orders, stock, profile, numbers …); staff see the admin console sections
  their permissions open, read from `/v1/me` and the same `SECTION_PERMISSIONS` table the admin nav mirrors from the
  API guards (none while the permissions are unknown). Tests per role in `packages/shared/test/site-nav.test.ts` and
  `apps/web/test/site-nav.test.ts`. The admin section titles travel in the page like the other titles (nav labels,
  not secrets; the API is the boundary).
- **"Ask MechDost" row:** when no page matches strongly and no product is found, the last row opens the assistant
  with the typed words in its input (window event `mechdost:assistant-ask`; not in the portals, where the assistant
  is off). Counted as `search_nav_selected { dest: 'ask_assistant' }`.
- **Palette look: paused for the founder's pick.** Three static mock-ups (A Spotlight with preview, B Storefront
  panel, C Navy sheet; 1440 and 390, light and dark, empty / "ustaad" / "battery for swift" / no results, real
  catalogue photos and prices) and eight reference screenshots (Algolia DocSearch, Vercel, Raycast, Flipkart, Amazon,
  Blinkit, Airbnb) are in the session scratchpad `site-search/` (Q-SEARCH-3). The branch keeps the working palette
  of this morning only as the carrier of the logic; it is not to be deployed as the final look.
- **Found on the way:** the live product Amaron Black BL40RMF serves an "image not available" picture (catalogue
  data), worth a look in Admin → Catalogue.

## 2026-12-03 — Header search look: design A, Spotlight with live preview (Q-SEARCH-3)

Founder: first "design B … for now", then the same day "search, we can go ahead with the first one". **A is built**
(B was started and dropped; nothing of B remains except shared parts).

- **From 1024 px:** a centred palette, 880 px wide, 96 px from the top, radius 24, `shadow-dialog`, over the page dimmed
  (`navy/50`, 6 px blur). A 76 px field row: accent search icon, 24 px Manrope field, `Esc` key cap, close button.
  Below: the grouped list (rows 56 px: 40 px icon tile or product photo, bold title with matched words highlighted, a
  muted line, the price on product rows, an Enter glyph on the highlighted row) and a 320 px **live preview** of what
  Enter would open (the highlighted row, else the first): a product's large photo, name, brand and spec, price and
  "View product"; a page's icon, name, description and "Open"; the "Search for …" row and "Show results"; the Ask row
  and "Ask the assistant". The preview is `aria-hidden` and its button is out of the Tab order (the list is the
  keyboard and screen-reader path; the button repeats a click on the row). Footer key hints. Opening: fade + slight
  rise and scale (0.26 s); the preview fades when the highlight moves; none under reduced motion.
- **Under 1024 px:** a full-height sheet: a 48 px back button and a 52 px field on top (safe area kept), the list only
  (no preview); "Shop by category" as tiles in three columns.
- **Content:** before typing: recent searches (Clear), "Go to" shortcuts with one line each (Mechanic Network, My
  Garage, Roadside help, workshops, track an order, offers or bulk quotes, help), "Shop by category" (six categories,
  chips from 1024 px). While typing: "Search for …" first; a strong page match before the products, a weak one after;
  products with photo and price (`pricePaise` / `priceFrom` added to `/v1/search/suggest`: the best offer for the
  city, else the lowest MRP; "from" when packs differ); categories; brands. Nothing found: a line, the hint, the Ask
  MechDost row and "Browse all products".
- **Page finding after the founder's request to fix the blind-set gaps** (Hinglish fillers and verbs as stop words,
  Hindi verbs and nouns as synonyms, one-letter typos in 4-letter words when the first letter agrees, "band" = off):
  first blind set 76 % → 96 % (now a tuned regression set); a **new blind set of 40** long, conversational Hinglish
  sentences, written by a separate model and run once untuned: **32.5 % top-1**. The matcher is strong on short
  queries and weak on long sentences, where the rule "half of the words must be explained" fails because of the many
  words no phrase holds ("kisi garage mein", "hamesha ke liye"). Next step (not done, queued as Q-SEARCH-5): score
  long queries by their best-explained words instead of the share explained, and measure on a third blind set.
  _(Done the same day: see "Long conversational searches" below.)_
- **Founder answers, 2026-12-03:** Q-SEARCH-4 yes — guests are offered account pages as "Sign in to open" through
  `/login?next=…` (as built); Q-SEARCH-1 yes — recent searches stay stored on the device (as built: at most 5, scrubbed
  of phone numbers and emails, a Clear button).

## 2026-12-03 — Long conversational searches: free matching improved (Q-SEARCH-5 answered)

Founder: "Improve free matching" (option a; no AI cost). Branch `feat/search-long-hinglish`, pushed, not merged.

- **Decided (scoring, `packages/shared/src/search/site-nav.ts`).** Key words carry the match: a word no destination on
  offer knows is filler and only lowers the confidence (weight 0.25 of a known word); the half rule and the share count
  known words only; from 3 known words the share is a square root; with filler around one word must be a sure hit
  (exact, prefix, synonym, same sound). Hinglish and Hindi verb forms, helpers and fillers are stop words; Hinglish and
  Hindi word roots (endings taken off) map to phrase words; transliteration variants and Devanagari loanwords match by
  a consonant skeleton (score 0.85; 3+ consonants, or 2 across scripts when the Latin word has 4+ letters, so "kit" is not "कोट"); nukta and chandrabindu folded. In a sentence
  "my / mera / मेरी" is ±2 points for the account pages (decided by the path, so admin links and roles stay correct),
  and a sentence explained only by scattered single words loses 1 point to a destination with a phrase holding
  two of its words. A product word stays a product search unless two other known words point at a page. The matcher reads
  up to 160 characters and 14 meaningful words (was 80 and 8). Phrase table additions: "mechanic network rules",
  "documents", "vehicle documents", "partner banna", "partner banein"; product words added (gasket, silencer, radiator,
  indicator, piston, mudguard, visor, glove, carburettor, handle, grip, lever). Short queries: the top result of every query in the three short sets is unchanged; scores move for queries with an unknown word or 3+ words, and 11 of them (typos such as "refnd", "pasword", and "car repair shop", "saved address change") moved from after the products to before them, all on the right page (base-vs-new diff). A query of up to 3 words holding a word no page knows ("bike repair kit", "car service kit") never puts a page above the products (squeezed under 85, order kept); such queries may now show a weak page after the products ("car vacuum cleaner" → My Garage). The palette field still stops at 80 characters (no test sentence is longer than 68).
- **Measured.** Top-1 unchanged: tuning 154 = 100 %, second set 40 = 97.5 %, first blind 50 = 96 %. Tuned: long sentences
  (set 2 of 2026-12-03) 32.5 → 90 % top-1; a development set of 63 long sentences 33.3 → 93.7 %. **Blind, not tuned:
  a third set of 64 long sentences written by a separate model, kept sealed (only counts checked) until the matcher was
  committed, run once: 89.1 % top-1, 90.6 % top-3** (target 75 / 90: met; top-3 by one row, 58/64). A second run
  after the short-product fix (below) gave the same score. With the Hindi titles (the /hi page): 87.5 % / 89.1 %. The
  set has 64 rows (60 were asked for). Caveat: the same model wrote the
  development set from a near-identical brief (19 rows overlap it by ≥ 70 % of words, 4 exactly); on the 45 others
  88.9 %. The development set was first meant to be the blind set; its text reached the tuning agent itself in the
  writer's hand-back, so it was relabelled as tuned and a sealed set written instead. Negative tests: 11 long product sentences and 6 short product searches with a word no page knows put no page
  above the products; unrelated chatter finds no page.
- **Cost.** Lazy matcher chunk 8.4 → 11.1 KB gzip (8,386 → 11,054 bytes) (esbuild, minified; the palette and the admin editor load it with
  `import()`, the header and launcher do not: `search-budget.test.ts`). About 3.6 ms per uncached keystroke on this PC
  (3.9 ms before). No dependency, no network.
- **Remaining misses (blind set, not tuned on):** refunds vs order ("order cancel kiya paise nahi mile" → track order),
  bookings vs workshops ("service booking ka estimate"), bulk quote with "sau tyres … wholesale rate" (product words),
  a few sentences with only one known word ("sasta saman deal").

## 2026-12-02 — Mechanic Network placeholder: progressive reveal and richer sample posts (founder)

Founder: "the blur on the mechanic network — make it less opaque; we need to tempt the users with it, so we need to
actually show them something that would attract them." The 2026-12-01 constraint stands: it is a static placeholder,
not the real network (no fetch, no member data, made-up copy from the locale files only).

- **Progressive reveal instead of a grey smear:** the whole-stack `opacity-70 blur-[5px]` and the blue wash from 50 %
  are gone. One grid, one row per post: post 1 is sharp and unwashed; the shield with the card spans rows 2–8, its top
  padding (96 px from 768 px) leaves the head of post 2 readable above the card, and its wash starts clear and
  deepens (`info-bg` 45 % at 480 px, 80 % at the end). Each post below is a little more blurred (0, 0, 1, 2, 3, 4, 5,
  5 px; the last four also 90–70 % opacity). The card keeps its own solid surface, `sticky top-[88px]`, `pb-28`.
- **Phones: Apply first.** Under 768 px the shield's top padding is only 16 px, so the card starts right below post 1
  and "Apply as a mechanic" stays in the first screen above the network dock (measured at 390 × 844, network open,
  signed out: Apply bottom 736 px English, 705 px Hindi, dock top 780 px; with 48 px it was 842 px, under the dock).
  Trade-off: on phones the head of post 2 is under the card; it scrolls into view beneath it.
- **What the sample shows (what members get):** an "Ask an Ustaad" question with a "Verified Ustaad" best answer
  (level chip "Master Ustaad", points); a before/after brake-disc fix; a job post ("Two-wheeler mechanic needed",
  Telibandha, ₹16,000–20,000 a month, full time, 2+ years, a drawn Apply); a star-pattern wheel-nut tip with hashtags
  and like/comment/save counts. Every author is "Sample …" / "नमूना …", every post text starts "Sample …" and keeps
  the "Sample" tag.
- **Pictures:** inline SVG line drawings (`apps/web/src/components/ustaad/preview-art.tsx`: brake disc and caliper,
  wheel with numbered nuts and the star drawn between them, torque wrench; small line icons) in theme fill/stroke
  classes only, so light and dark follow the theme; no images, no `id`/`defs`, no raw colours, no brand look-alikes.
  No new colours, fonts or radii.
- **Strings:** the sample copy moved to a new server-only namespace `ustaad.previewSample` (en + hi), so it is not
  serialised into the client messages that `ustaad.signedOutPreview` ships for the entry card.
- **Kept:** each post `inert` + `aria-hidden` (now per article, since the shield sits in the same grid), marked
  `data-consistency-exempt` (decorative sample feed); server component, no client JS, nothing fetched, no network
  component imported; no sideways scroll at 320 px; motion: none added. Tests:
  `apps/web/test/ustaad-signed-out-preview.test.ts` (reveal order, per-post inert, art file has no images/raw
  colours/ids, sample namespace server-only, Hindi with no Latin words); audit rows `API-USTAAD-PREVIEW` and
  `API-USTAAD-ENTRY` described anew (checklist regenerated).

## 2026-12-03 — Mechanic Network placeholder: tease harder, join card in the feed column, slim bar (founder)

Founder on the 2026-12-02 branch: "make the users more curious with the blur — catfish them" and "I don't like the
Apply as a mechanic dialogue box, it's too offset" (on desktop it floated off-centre over post 2). Replaces the
layout of the entry above; the static-placeholder rule (2026-12-01) stands.

- **One feed column, no floating box:** post 1 → the join card (same width and left edge as the posts, left aligned,
  `id="ustaad-join"`; guest: title, body, Apply as a mechanic, Sign in; signed-in non-members: their entry card) →
  the teased posts. The card is in the flow: no overlay, no sticky.
- **Slim bar:** at the end of the teased posts, `position: sticky` to the bottom, 72 px + safe area above the
  viewport bottom on phones (8 px above the 64 px tab bar), 16 px from 1024 px. Guest: "Join the Mechanic Network"
  (from 480 px), Apply as a mechanic, Sign in. Signed-in non-members: "For verified mechanics and workshops" and
  "See your next step" (jumps to their card, which knows their state). It shows only once the join card is half off
  the top: CSS scroll-driven animation on the card's view timeline (`ustaad.css`, `@supports (animation-timeline:
view())`; without support it simply stays visible under the teased posts); fade without movement under reduced
  motion. So a screen never shows two Apply buttons in supporting browsers. Carries `data-pinned-card` for the
  audit's `pinned` check.
- **Teases (all static sample, "Sample" tag kept):** the best answer's first words readable, the rest blurred under
  a "Join to read the answer" lock; "Ustaads near Telibandha" with blurred faces and "Names and workshops show after
  you join"; a job with title, place and pay readable, the garage's name blurred, "Join to see the garage", and "Garages
  post jobs like this here"; a fix story cut at "The real cause was …" with the rest and the drawings blurred, "Join to
  read the fix"; then tip, question, job, fix at 2–5 px blur. **No live-looking numbers** ("answering now", "this
  week", "online"): a unit test refuses them, because the placeholder must not claim activity that is not real.
- **Lock chip:** `bg-ink text-surface` (contrast in both themes). No new colours, fonts or radii.
- Click ids: `ustaad_preview_bar_apply`, `ustaad_preview_bar_sign_in`, `ustaad_entry_bar_next` (the card keeps
  `ustaad_preview_apply` / `ustaad_preview_sign_in`). Strings en + hi: `ustaad.previewSample` (lockAnswer, lockFix,
  lockGarage, jobNote, nearTitle, nearNote, p1AnswerLead/Rest, p2Rest) and `ustaad.signedOutPreview` (barTitle,
  barSignIn, barEntryTitle, barNext).
- **Names (founder 2026-12-03, on round 2: "have actual names instead of names like Sample Mechanic A"):** realistic,
  made-up Chhattisgarh names, en + hi: Dinesh Sahu / दिनेश साहू (two-wheeler mechanic), Santosh Dewangan / संतोष
  देवांगन (the Verified Ustaad, Master Ustaad), Arif Qureshi / आरिफ़ क़ुरैशी (bike service workshop), Krishna Auto Works /
  कृष्णा ऑटो वर्क्स (workshop owner, name blurred), Manoj Nishad / मनोज निषाद (truck mechanic). None of the seven QA
  tester names (a unit test refuses them), no famous people or brands. Avatars show the name's first letter. Every
  card keeps the "Sample" tag and every post text still starts "Sample …": the names make it feel real, the tag
  keeps it honest. Approved by the founder to go live with this change.

## 2026-12-03 — Mechanic Network: staff view, Back to MechDost, easy entry to the preview; no "Sample" tag, real work photos (founder)

Founder (phone video on the live site, signed in as super admin, /ustaad in "Staff view"): "It shows me join button
but I'm admin and also there should be a clear back to mechdost button there and also rn the normal customers or
signed out users can't really get to mechanic network preview easily so fix that too". Branch
`fix/ustaad-staff-back-entry`.

- **Root cause of the repeated join card (not the promotion):** `GET /v1/ustaad/me` answers staff without a
  membership `{ member: null, staffPreview: true }`, and the web gate (`memberGateView`) mapped every `member: null`
  to "join" without reading `staffPreview`. The Home wraps three blocks in `MemberGate` (trending row, feed, trending
  rail), so each drew a full "Join the Mechanic Network / Join now" card with its own `h1`. "Join now" was a dead end
  for staff: joining needs a workshop or mechanic link, and member routes 404 for staff without a membership
  (`requireUstaadMember`, tested in `ustaad-feed-api.test.ts`). `ustaad.promo.every_n` was not involved.
- **Fix:** a new gate view `staff` (member null + staffPreview) → one **staff card** ("You are viewing as MechDost
  staff … Check posts, reports and members in the community console", one action: Open the community console →
  `/admin/ustaad`, click `ustaad_staff_console`). Pure `gateContent(view, 'page' | 'section')`: a page gate shows the
  one card for the viewer; a `section` gate (the Home's inner blocks) draws nothing for non-members, so the Home
  decides once in `BannedGate` (staff → staff card, eligible non-member → one join card, customer → the placeholder).
  Members see the feed as before; banned/limited unchanged. Tests: `apps/web/test/ustaad-staff-back-entry.test.ts`
  (viewer kinds: customer non-member, applicant, eligible not joined, member, restricted, banned, staff).
- **Not done (queued Q-U-STAFF1):** a read-only staff feed without a membership. It needs every member read
  route and repository to accept a staff viewer (no member id for follows, blocks, likes); default meanwhile: staff
  moderate from the community console and the in-network staff tools for staff who are also members.
- **Back to MechDost:** the network header's logo link gains a back chevron, the label and tooltip "Back to MechDost"
  (48 px target, client navigation, `ustaad_back_to_site`; was `ustaad_shell_home_logo`, kept in the catalogue for old
  rows); the desktop rail ends with "Back to MechDost"; the Me page (phones) has the same link under the card.
- **Entry for customers and signed-out visitors:** the home audience band's "Mechanic Network" card (shown to
  everyone, admin layout section `audiences`) now opens `/ustaad` itself (the preview for guests and customers, the
  feed for members; was `/mechanics`; click id unchanged `home_audience_mechanics`). The home "For mechanics" band
  (admin layout section `mechanics`, spec 08) adds "See the Mechanic Network" (→ `/ustaad`, `home_mechanics_network`)
  beside Join for signed-out visitors. `/mechanics` gets "See the Mechanic Network" under the intro
  (`mechanics_see_network`). Every one of these falls back to `/mechanics` or is hidden while `ustaad.access` is `off`
  (the network 404s then). A separate signed-in teaser row under the band was built and dropped on review: it sat
  right under the audience card and repeated it. No sixth phone tab (≤ 5 rule); desktop header nav unchanged (its
  label breakpoints were ruled on 2026-12-03); the account menu row and footer keep pointing to `/mechanics`, which now
  has the direct link. JS: server components only on public pages.
- **Preview round 4, founder's explicit choice "Remove completely":** told that made-up posts without a tag may read as
  real activity, the founder chose to remove the "Sample" tag, the "Sample …" text prefixes and the screen-reader
  preview line everywhere. Kept: posts static from the locale files, nothing fetched, `inert` + `aria-hidden`, and the
  unit test refusing live-looking numbers ("now", "online", "this week", "today").
- **Real work photos replace the line drawings:** five free-licensed Wikimedia Commons photos, no faces, no number
  plates, no prominent brand marks (hands on a motorcycle engine; a rusty brake disc and a clean motorcycle disc as
  before/after; truck wheel nuts with loose-nut indicators; a motorcycle engine taken apart on a workshop bench), cropped and resized to WebP
  (480–640 px, 18–34 KB) in `apps/web/public/ustaad-preview/`, drawn with `next/image` (static import: width/height,
  blurred placeholder, lazy, never `priority`). Credits in `apps/web/src/content/ustaad-preview-photo-credits.json`
  and a "Mechanic Network preview" section on `/photo-credits` (photographer, source, licence, changes; share-alike
  note on CC BY-SA). `preview-art.tsx` keeps only the small icons. A first garage photo was replaced after a
  full-resolution check showed a number plate, a crouching person and a house number; the one used is a motorcycle
  engine taken apart on a school workshop bench (Cjp24, CC BY-SA 4.0). The two Shixart1985 photos are camera photos
  (Nikon EXIF), "Own work".
- **Review fixes (same branch):** a restricted member's limited banner is drawn once by the Home's page gate (the
  three section gates drew it three times, the same repeat class); the teased-posts grid got an explicit
  `minmax(0, 1fr)` column (the photos' min-content width pushed posts and the bar past a 320 px screen, state audit);
  the back link's gap is 4 px; `/mechanics` tells staff "the network opens in the staff view" instead of "You are part
  of the network" (`pages.mechanics.ctaStaffOpenBody`). The audit's scroll sweep no longer counts text inside an
  element that is both `inert` and `aria-hidden` (decoration: the round-3 join bar passing over the teased posts is
  the design; rows API-USTAAD-PREVIEW/ENTRY had never run since round 3 and failed only on that). Not changed (deviations from the brief, on purpose): an
  eligible-but-not-joined viewer gets the one Join card, not the preview frame (its entry card would tell a workshop
  owner to "Apply as a mechanic"); the desktop nav, the account menu row, the footer and search keep `/mechanics`.

## 2026-12-02 — Ops alerts and System health: WhatsApp + email at 90 %, outage watchdog outside the server

Founder: "warn me whenever Resend is about to hit its monthly limit or anything else — warn me at 90% — and I need a
message sent to my WhatsApp and email both; I need warnings for anything that might break our system, our website or
API, anything that could make it not properly functional." Branch `feat/ops-alerts`, migration 0142_ops_alerts.

- **One registry, two kinds** (`packages/shared/src/ops-alerts.ts`): _limits_ (free plans and budgets: once per level
  per IST day or UTC month, no "resolved") and _incidents_ (outages: open after N readings in a row, "resolved" after N
  good ones, a critical reminder every 12 h / 24 h, at most 4-6 messages per monitor per 6 h, mute 1-72 h audited).
  ~25 monitors; list and thresholds in runbook `monitoring.md` "Ops alerts and System health".
- **Critical → WhatsApp + email + bell; warning → email + bell** (admin can widen WhatsApp to warnings). Usage & limits
  keeps its 70 % warning (bell + email) and still records every crossing; its 90 % critical is now sent by the ops
  alerts, so the founder gets one critical message, not two.
- **Deviation from "notifications only through the outbox" (spec 10, hard rule 3), on purpose:** ops alerts go straight
  to Meta and Resend from the worker/API, each channel on its own, because the outbox, its dispatcher, Resend and Meta
  are among the things being watched (a dead dispatcher must not swallow its own alarm). Durability instead: the
  decision is committed first under a row lock (no double send across workers), then sent, then the outcome is stored in
  `ops_alerts` (append-only, no address or number) with the bell in one transaction. The database watch lives in the
  worker's memory (the database cannot remember an alarm about itself) and falls back to the server env recipients.
- **WhatsApp template `ops_system_alert`** (utility, en + hi, four variables: level, what, reading, next step; static
  button to `/admin/usage`), audience `staff` added to the catalogue type. Not submitted: the lead runs
  `pnpm wa:templates --submit --yes` (outward action). WhatsApp alerts need only `WHATSAPP_PHONE_NUMBER_ID` +
  `WHATSAPP_ACCESS_TOKEN`, not `WHATSAPP_ENABLED` (our own team, not customers).
- **Recipients are private:** `OPS_ALERT_WHATSAPP_TO` / `OPS_ALERT_EMAIL_TO` in the server env (invalid entries dropped,
  never fatal: a typo must not stop the API), plus the admin's lists in the database; never in the repo, docs, tests or
  logs (logs carry counts and masked values only).
- **Outage watchdog outside our server:** `.github/workflows/uptime-watchdog.yml` every 5 min (state in the Actions
  cache), `deploy-failure-alert.yml` on a failed Deploy; both send directly with repository secrets
  (`OPS_WA_TOKEN`, `OPS_WA_PHONE_ID`, `OPS_WA_TO`, `OPS_RESEND_API_KEY`, `OPS_EMAIL_TO`). Actions pinned by SHA.
- **Not watched (no clean source):** Firebase phone-auth SMS quota, database backups, Upstash usage, Supabase egress
  (Q-OPS-3). Alternatives rejected: an external uptime SaaS (another account and vendor for something Actions does for
  free); alerts through the outbox (fails exactly when needed); Sentry alerts only (no WhatsApp, no limits).

## 2026-12-03 — Night rulings: chat button stays floating (B), header logo full size, Create above the dock, watchdog on hold, alerts approved (founder)

- **Chat button (Q-LAUNCH-1 = B):** the "Ask MechDost" button keeps floating bottom-right, always visible, with a bottom safe zone on every page. Passing over a control mid-scroll is accepted; at the top of the page and at the page end nothing interactive may sit under it (the `launcher` check asserts those two positions only). The /shop phone search button that sat under it at scroll 0 is moved clear. Rejected: moving it into the phone tab bar (option A).
- **Header logo:** from 1024 px the logo keeps its full size (`nav:shrink-0`); the nav makes room instead (its icons hide between 1440 and 1599 px, where labels show). Founder: "we don't need the logo to be so small".
- **Mechanic Network Create:** the dock's Create disc is 52 px, lifted 18 px above the bar with a ring in the dock surface, press scale; label stays on the bar's baseline. Founder: "a bit higher than the bottom bar".
- **Ops alerts:** approved steps 1, 2, 4, 5 (code + migration 0142_ops_alerts, server recipients, submit `ops_system_alert` to Meta, one real test alert). **Step 3, the GitHub outage watchdog, is ON HOLD:** the repo will go private later and Actions minutes are scarce. `uptime-watchdog.yml` is manual-only and `deploy-failure-alert.yml` runs only when repo variable `OPS_WATCHDOG_ENABLED` is `true`. Founder's idea for later: run it from a separate, empty public repo (Q-OPS-5).
- **Merge fix:** site search now reads `SECTION_ACCESS` (the shared admin access table from batch B) instead of the removed `SECTION_PERMISSIONS`; the suggest route always answers `pricePaise`/`priceFrom` (null/false) on every row.

## 2026-12-03 - Product photos get an 800 px size (Q-IMG-1, founder approved)

Why: the product page LCP at 390 px on Slow 4G is about 2.4 s (budget 2 s, rule 6) because a phone above about 1.7 DPR
loaded the 1600 px file; the stored sizes were 320/640/1600. Adds to "No Next image optimizer for product photos"
(the loader still maps widths onto stored files, now four).

- **Sizes: 320 / 640 / 800 / 1600 WebP** (`PRODUCT_PHOTO_WIDTHS`). The 800 copy is WebP quality 78 (between the 640's
  78 and the 1600's 80). Placeholder (16 px LQIP), width/height and the `sizes` strings are unchanged, so no CLS.
- **Where the key lives:** `media_objects.path800` (nullable, CHECK `…-800.webp`, migration `0143_product_photo_800`,
  not applied: the lead applies it). On the stored picture, not on `product_photos` (unlike `path640`), because a
  pattern picture is shared by several products (one image, one 800 copy) and so the backfill never bumps the
  `version` of a photo row an editor may hold open. Remove and refuse delete the 800 file with the others.
- **Writers:** the upload route, `db:import:catalogue` and the battery importer (Exide, Amaron, Tata Green, CEAT, MRF,
  Apollo, HP, BPCL, Servo share it) store `{key}-800.webp` next to the other three.
- **Width mapping:** the loader takes the smallest stored copy at least **95 %** as wide as asked (was: at least as
  wide). The 5 % lets next/image's 828 px candidate take the 800 file (4 % upscale, not visible). Table (product page
  first picture; pairs are `sizes` 90vw (`fix/audit-batch-a`) / 100vw (main)):

  | Phone (CSS px, DPR)           | Slot × DPR  | Candidate   | Before     | Now        |
  | ----------------------------- | ----------- | ----------- | ---------- | ---------- |
  | 390, 1.75                     | 614 / 683   | 640 / 750   | 640 / 1600 | 640 / 800  |
  | 390, 2                        | 702 / 780   | 750 / 828   | 1600       | 800        |
  | 412, 1.75 (Lighthouse mobile) | 649 / 721   | 750         | 1600       | 800        |
  | 412, 2.625                    | 973 / 1082  | 1080 / 1200 | 1600       | 1600       |
  | 390, 3 (iPhone)               | 1053 / 1170 | 1080 / 1200 | 1600       | 1600       |
  | desktop 620 px slot, 1x / 2x  | 620 / 1240  | 640 / 1920  | 640 / 1600 | 640 / 1600 |

  Phones above about 2.4 DPR still load 1600: mapping 1080/1200 onto 800 would also soften a 2x laptop's slot, because
  the loader only sees the width. Queued as **Q-IMG-2** (a 1200 px size, or capping phones at 2x); default: leave it.

- **Old photos:** `pnpm db:photos:backfill-800` (runbook `docs/runbooks/photo-backfill-800.md`): dry run by default,
  idempotent and resumable, never deletes or overwrites, one audit row per applied run (`product_photo.backfill_800`).
  Until a picture has its 800 copy, `GET /v1/product-photos/{id}/800` answers its 1600 bytes with
  `Cache-Control: public, max-age=3600` (not immutable, not kept in the in-memory photo cache), so nothing breaks and
  the real file takes over within an hour of the backfill. **Deploy order:** migration, then API (it accepts `/800`),
  then web; one Docker deploy does API and web together (runbook deploy § 6).
- JS budget: no new client code (one constant and a factor in `variantForWidth`).

## 2026-12-03 - Product photo `sizes` table and a pinned full view (Q-IMG-1, web half; branch perf/photo-800-web)

Builds on "Product photos get an 800 px size" (same day). The 800 file only helps if each picture's `sizes` says how
wide it is really drawn; the product page said `100vw` under 1024 px although the page has 5 % gutters and is two
columns from the tablet width, so 2x tablets still loaded 1600.

- **One table:** `apps/web/src/lib/product-photo-sizes.ts` (`PHOTO_SIZES`, strings only, no client code). Product page
  photo `(min-width: 1024px) 620px, (min-width: 768px) 45vw, 90vw` (the same value `fix/audit-batch-a` writes inline;
  that line conflicts at merge: keep `sizes={PHOTO_SIZES.hero}`, the test refuses an inline `vw` string); cards `(min-width: 1024px) 280px, (min-width: 760px) 30vw, 50vw` (was `50vw` up to 1024: a 2x tablet asked
  for 828 px); recommendations the same with 240px; thumbnails 80 px, recently viewed 64 px, compare 208 px.
- **Picks (plain model: smallest candidate at least slot x DPR, what Safari does; Chrome may go one step lower, not verified on devices):**
  390 px at 2x and 412 px at 1.75x → 800; 820 px tablet at 2x → 800 (was 1600); desktop 1x → 640, 2x → 1600; 3x
  phones → 1600 (Q-IMG-2, default leave it; not forced by under-declaring `sizes`). Cards, thumbnails and compare never
  above 640. Test: `apps/web/test/product-photo-sizes.test.ts`.
- **Full-photo viewer pinned to 1600:** one URL through the loader with `unoptimized` (no srcset), so the 95 % mapping
  cannot hand the full view the 800 file (decision 2026-11-24 "the 1600 px copy").
- Search suggestions and the header search keep their fixed small `<img>` (variantForWidth of 96 px or less → 320);
  wishlist stays `80px`. No DTO field: `/800` always answers (1600 bytes until the backfill), so no "has 800" flag.

## 2026-12-03 - Phones capped at the 800 px product photo (Q-IMG-2 answered; branch perf/photo-phone-cap)

Founder 2026-12-03 on Q-IMG-2: **"Cap phones at 800 px"** (option b, done without softening laptops). Closes PENDING
#34. Builds on "Product photos get an 800 px size" and "Product photo `sizes` table and a pinned full view" (same day).

- **How:** the product page's large photos (gallery slides; `ProductPhoto phoneCap`) render as
  `<picture class="contents">` with a phone `<source media="(max-width: 767px)" sizes="90vw">` whose srcset lists only
  the stored 320 / 640 / 800 files (`PHONE_PHOTO` in `apps/web/src/lib/product-photo-sizes.ts`). From 768 px the
  browser falls through to the unchanged `<img>` (`getImageProps`, full srcset, `PHOTO_SIZES.hero`). The loader cannot
  do this (it only sees a width, so 1080/1200 → 800 would also hit 2x laptops); art direction by `<picture>` is the
  documented Next pattern for `getImageProps`.
- **Preload:** React does not auto-preload an `<img>` inside `<picture>`, so the first photo calls `ReactDOM.preload`
  twice with `fetchPriority: 'high'`: `media="(max-width: 767px)"` with the phone source's exact srcset/sizes, and
  `media="(min-width: 768px)"` with the `<img>`'s exact srcset/sizes. Each screen width preloads the file it then uses:
  one download, never two. The `<img>` keeps `fetchpriority="high"`, eager loading, width/height and the blur
  placeholder (no CLS: `display: contents` keeps the `<img>` the frame's flex child). Other slides stay lazy, no preload.
- **Broken photo fallback:** `globals.css` adds `picture:has(> img[data-img-broken]) + [data-img-fallback-placeholder]`
  (the old sibling rule stays for bare `<img>`s).
- **Unchanged:** cards, thumbnails, compare and recently viewed (never above 640); the full-photo viewer stays pinned to
  1600 (explicit zoom, one URL, no srcset); no client JavaScript (server component only, JS budget unchanged).
- **Picks** (plain model, smallest candidate at least slot x DPR; `apps/web/test/product-photo-sizes.test.ts` reads the
  rendered markup):

  | Screen (CSS px, DPR)        | Before            | Now                                         |
  | --------------------------- | ----------------- | ------------------------------------------- |
  | 390, 3 (iPhone)             | 1600              | 800                                         |
  | 430, 3 (iPhone Pro Max)     | 1600              | 800                                         |
  | 412, 2.625 (Android)        | 1600              | 800                                         |
  | 390, 2 / 412, 1.75          | 800               | 800                                         |
  | 390, 1.5                    | 640               | 640                                         |
  | 744, 2 (iPad mini portrait) | 1600              | 800 (capped; see below)                     |
  | 768, 1 / 768, 2 / 820, 2    | 640 / 800 / 800   | unchanged                                   |
  | 844, 3 (iPhone landscape)   | 1600              | 1600 (wider than 767 px: not a phone width) |
  | 1024, 2 / 1440, 1 / 1440, 2 | 1600 / 640 / 1600 | unchanged                                   |
  | Full-photo viewer           | 1600              | 1600                                        |

- A 3x phone now draws the 800 file in a 351 px slot: about 2.3 image pixels per CSS pixel instead of 3, a small
  softening the founder accepted for the LCP budget (rule 6). Landscape phones above 767 px keep the two-column 45vw
  slot and its picks.
- **Side effect to judge:** screens 600-767 px wide at 2x (iPad mini portrait 744 px, unfolded foldables) are one
  column (90vw, about 670 px slot) and used to load 1600; they now get 800, about 1.2 image pixels per CSS pixel,
  visibly below 2x sharpness. It follows the founder's "< 768 px" rule; if it looks soft on such a device, lower the
  phone media to `(max-width: 599px)` (one constant, `PHONE_PHOTO.media`, and the test bound).

## 2026-12-03 — Pre-launch: audit log emptied on live (founder, explicit)

Founder 2026-12-03 ~02:05 IST, after being told the audit log is append-only and why it is kept: "Audit logs i want you to delete all of them". Done at 02:08 IST: 4,878 rows (2026-11-14 → 2026-12-02) deleted from `public.audit_log` on live in one transaction with `audit_log_append_only` disabled only inside it and re-enabled (checked `tgenabled = O`). A full JSON backup (4,878 rows) was written outside the repo first (session scratchpad, `audit-backup/audit_log-2026-12-03.json`; move it somewhere durable if it should be kept). One-off pre-launch reset; the append-only rule (hard rule 3) stands for everything from now on.

## 2026-12-03 — Sign-in security review: fixes and open items (founder: "make sure you don't create any security vulnerabilities")

Independent read-only review of the sign-in path on main (57be299f) and `perf/signin-confirm`. Fixed now:

- **M1 (introduced by speed pass 2):** the per-IP sign-in limit again decides before the account lookup and the Cloudflare check (`apps/api/src/routes/auth.ts`); an IP over its limit costs no outbound call. Costs one Redis round trip (~10–40 ms). Regression test `apps/api/test/auth-ip-limit-first.test.ts`; speed test bounds moved from 5.5 to 6.5 steps.
- **L2:** `safeNext` re-checks the normalised path (`/a/..//evil.com` → refused) instead of relying on the caller's second check; tests in `apps/web/test/safe-next.test.ts`.
  Open (queued as Q-SEC-1…3 in questions-for-user): **H1** staff second step can be defeated by whoever controls the staff phone (phone-code password reset, then password + SMS code) — options: block phone-only resets for staff / require the email link, or a non-SMS factor (TOTP/passkey) for staff; **H2** (known B3) passwords can be guessed directly at Google with the public web key — needs a separate server-only, IP-restricted Firebase key (console action by the founder); **M2** per-account failure count keyed by identifier (phone and email give two buckets) and anyone can lock a known user — key by user id + backoff. **L4** on `perf/signin-confirm`: a failed /v1/me refresh must drop the admin menus — sent back to that branch.

## 2026-12-02 — Audit batch A fixes (branch fix/audit-batch-a) and founder rulings of the evening

Founder rulings relayed by the lead (2026-12-02):

- **Theme:** keep "follow the phone" (the device's light/dark setting, switching live; an explicit choice still wins).
  Answers the 2026-11-23 vs 2026-11-27 conflict; no code change.
- **The 7 QA test mechanic profiles** stay for now.
- **Copy, only two lines:** the home "How your order reaches you" step 01 no longer promises cash on delivery to
  everyone ("Browse without a PIN code. Cash on delivery for approved accounts." / hi "बिना पिन कोड के देखें। मंज़ूर
  अकाउंट के लिए डिलीवरी पर नकद भुगतान।"; decision 2026-11-26 "COD only on request"), and the shop h1 says
  "Explore products. Across Chhattisgarh." (hi "पूरे छत्तीसगढ़ में।"). Every other marketing line and every policy text
  unchanged (the shop eyebrow "… · India" and the home "Automotive essentials. Across India." empty-state title were
  left as they are; the founder decides those).
- **Grievance officer** stays "To be announced" for now; queued as P0 before launch (Q-GRIEV-1).

Audit fixes (each verified in code first; tests named in docs/progress.md):

- **Mechanic Network header:** the network's name links to `/ustaad` (founder 2026-12-01). Where the name is visible it
  is a 48 px tall link with the focus ring; where it was screen-reader text only it stays a plain line (no invisible tab
  stop). Event `ustaad_header_name {}` (spec 12).
- **"Ask MechDost" and the page (final, founder 2026-12-03, Q-LAUNCH-1 = A):** the button is **always visible**; the
  hide-while-covering probe built first on this branch is removed, so the 2026-11-24 rule "no JS in the launcher"
  stands unchanged (the launcher file has no diff on this branch). Instead every page ends with a bottom safe zone the
  size of the button's footprint: phones `body` padding 144 px + safe area (dock 76 px, button at 84 px, 52 px tall,
  - 8 px), from 1024 px 80 px (button 24 px from the bottom, 48 px tall, + 8 px), so the last row of any page scrolls
    clear of it. Page-level fixed controls already avoid its spot (compare tray bottom-left, consent banner and compare
    prompt hide the button, the roadside form and focused fields keep the 2026-11-24 rules). The state audit's
    `launcher` check (no control or price under the button, at every scan step) is in every row's base checks; see
    "Measured" for where it is expected to fail.
- **Account › Orders, Service requests, Bulk quotes:** cursor pagination with "Show more" (pages of 20; was the first
  20 only, hard rule 7); the hidden 50-row cap is gone; shared first page kept for the overview and navigation.
  Strings `account.listMore`, `account.listMoreFailed`; clicks `account_orders_more`, `account_services_more`,
  `account_quotes_more`.
- **Account › Payments (COD):** real sign-in checks cash on delivery for the PIN of the customer's own saved delivery
  address from `GET /me/addresses` (default delivery address, else the first); the browser demo store is demo-only.
  With no saved address the check uses the launch city's PIN and says so ("Shown for PIN code {pincode} until you save
  a delivery address."), and the request form starts with an empty PIN. (`GET /me/cod` requires a PIN.)
- **Product page LCP:** the first gallery picture carries `fetchpriority="high"` (React copies it onto the preload link
  it adds); `sizes` is the column width (`(min-width: 1024px) 620px, (min-width: 768px) 45vw, 90vw`). The 1600 px file
  is still chosen on phones with a pixel ratio above about 1.7 because the stored sizes are 320/640/1600 (640 is too
  small there); a 960 or 1080 px variant would need storage work and a backfill: queued as Q-IMG-1.
- **/hi product pages answered 500 under a burst (live 2026-12-02 15:19 UTC):** server logs show two
  `GET /v1/catalogue/products` calls (the "related products" list) that hung until the API's 10 s timeout (504) while
  every other call took under 200 ms; the web aborted them at 3 s and the abort rejected the page's `Promise.all`, so
  the whole page failed. Fix: the related list is optional (`loadApiProductPage`): a failed or slow list leaves the
  section out; the product call still fails loudly (error boundary, never a page that looks real). Not established:
  why those two list calls hung (both the API timeout and the pool's `connect_timeout` are 10 s; the request log has no
  query detail). Follow-up for the lead (not done here): log which stage a 504 was in, and check new-connection opens
  under a burst (pool max 10, two kept warm).
- **SEO:** `/roadside` (now with a canonical) and `/partners/apply/delivery_agent` are in sitemap.xml. `/ustaad` and
  `/garage` stay out: both are `noindex` signed-in screens (spec 23 § 13; My Garage). `/ustaad` has its own title and
  description once the network is open (name from `ustaad.shell.brand`, line from `home.mechanicsBand.lead`); the
  not-found page is titled "Page not found" / "पेज नहीं मिला" (`generateMetadata` in `[locale]/not-found.tsx`, the root
  not-found of this app; checked in a build: `<title>Page not found · MechDost</title>`).
- **Admin chatbot topic** "Mechanic Network" / "मैकेनिक नेटवर्क" (founder 2026-11-27).
- **Tap targets (WCAG 2.5.8):** breadcrumb and back links are `inline-flex min-h-6`; the in-sentence links ("Read the
  policy" on the product page and in checkout, Google's Privacy Policy / Terms under the sign-in form) are 24 px inline
  blocks on a 24 px line. The seller application's mobile field has the sign-up "+91" prefix (shared `PhonePrefix`) and
  its consent box is the standard 24 px checkbox.
- **Sign-up heading:** the sign-in page's h1 reads "Join MechDost" / "MechDost से जुड़ें" while the flow is in sign-up
  (CSS on `data-auth-flow`, no extra JS).
- **Shop:** the category chip row fades at the edge that has more (`.scroll-fade-x`, scroll-driven where supported,
  right edge only elsewhere) and the chosen chip opens in view of its row (CSS `scroll-initial-target: nearest`,
  Chromium 133+; no JS, for the budget; elsewhere the row starts at its beginning as before); search, category and sort
  fields have `scroll-margin` so their labels clear the sticky header.
- **Workshops empty result:** the "no workshop" card has its one next action (workshop mode: "Let MechDost choose",
  which opens the request form; home mode: "Book at a workshop"; demo: "Show all workshops"); the sort line is hidden
  when nothing was found; "At the workshop" / "At my home" are an equal-width pair. Clicks
  `finder_empty_let_mechdost_choose`, `finder_empty_book_at_workshop`, `finder_empty_show_all`.
- **Measured (local builds, 2026-12-02/03):** live /shop at 390 px: the button covered a control at 239 of 370 scroll
  steps, including the shop Search button at the top of the page (y 708–760). A safe zone at the end of the page fixes
  the last row only: a fixed button over a scrolling grid still sits on cards mid-page and, on /shop at 390 px, on the
  Search button at the first view (demo build after the change, launcher-box vs control-box intersection every 40 px:
  /shop at 390 px 354 of 496 steps, home at 1440 px 51 of 134; at the page end 0 on both). So the `launcher` base
  check is **expected to fail on card grids and on /shop**
  until the button's spot is taken out of the scrolling area (options for the founder: a full-height right gutter on
  phones (68 of 390 px, rejected 2026-11-24), or the button inside the tab bar row so it is part of the fixed chrome).
  Product page trace at 390 px Slow 4G: the LCP-discovery "fetchpriority=high" check passes (priority inferred from
  it); LCP 2,425 ms live vs 2,403 ms local, one run each: no measurable change, still over the 2 s budget (1.25 s
  download, 0.5 s render delay; Q-IMG-1). JS first load (demo builds, `scripts/measure-js.mjs`), base d43bfb03 →
  this branch: / 171.0 → 171.0, /shop 179.3 → 179.3, product 178.7 → 178.7, /cart 179.2 → 179.2, /workshops 175.3 →
  175.4 KB gz (the account "Show more" state lives in the account lists, not in the shared row hooks every page
  loads; the chosen chip uses CSS `scroll-initial-target`, no JS).
- **ISR and the optional list (item 6):** the product page's data fetches revalidate at 30 s (list) and 60 s (product);
  a render without related products can be served from the page cache until the next revalidation (at most about
  30 s), then the list returns.
- **WhatsApp button colour:** kept. "Ask about this product" uses `bg-whatsapp`, i.e. the approved token
  `--color-whatsapp` (#167b42, design-system token table; white text about 5.3:1); no change.

## 2026-12-02 — "Ask MechDost" on phones: a 78 % bottom sheet, not full screen (founder)

Founder (2026-12-02): "you don't need to make the chatbot full screen, that's a bit too much" and "you can study common
website design trends for the chatbot". Supersedes the phone part of "chat sheet v2" (same day); desktop unchanged.

- **Research (390 × 844, live sites and docs, screenshots in the session scratchpad `audit-fix-a/chat-refs/`):**
  full screen is still the default for support widgets on phones (Intercom, Crisp, Zendesk documented, ChatGPT is a
  page: 4 of 6), with an X at top right. The minority is a tall card of about 60–85 % with the page visible behind
  (HubSpot about 75 % container, Tidio about 83 % in a conversation), closed by an X or a down-chevron. Zendesk users
  have asked for an "about 80 %" option instead of its forced full screen. No reference used a grab handle. Common to
  all: avatar and status line in the header, a pill input with a round send button, 3–4 starter chips.
- **Decided (the founder's wish is the rule; within it, the minority tall-card pattern):** under 640 px a bottom sheet
  of **78 % of the screen** (`min(78dvh, visible height - 8 px)`), rounded top corners, a **grab handle**, the page
  **dimmed but visible** (`bg-navy/55`, the dim already used by the network sheets; no new colour). It stays a modal
  (`aria-modal`, page `inert`, focus kept inside): the dim makes that visible. Closing: the X (kept, as every reference
  does), Esc, a tap on the dim area, or a drag down of more than 96 px on the handle or header (pointer events; header
  buttons keep their taps). Keyboard: the sheet stands on the keyboard (`--as-kb` = layout height − visual height −
  offset) and grows to the visible area above it (`--as-vvh`), so the input is never covered; safe-area padding under
  the composer. Motion: slide up / down as before, the dim fades (200 ms), nothing moves under reduced motion. The
  launcher is untouched (the search-nav branch edits it).
- **Tests:** `apps/web/test/assistant-ui.test.ts` (phone geometry, keyboard variables, dim layer with tap-to-close,
  handle drag, dim layer not inert); state-audit row CHR-ASSIST text updated; checklist regenerated.

## 2026-12-03 — "Ask MechDost" on touch screens: no keyboard pop-ups, no orange ring on the input, swipe to close (founder)

Founder (2026-12-03 01:38 IST, Android recording of the live site): "it keeps opening the input box repeatedly which is
annoying and also in the input box the orange highlighter thing is overriding the send button and we just don't want
that highlighter, and also whenever I tap the thumbs up it opened the chat too, and I can't drag down from the chatbot
top border to close it"; later: "when we send a message the keyboard stays open which isn't right".

- **Root cause:** the panel's `keepFocus()` (after a send and again when the answer arrived) and `vote()` focused the
  input on every device, so the keyboard rose after each answer and each 👍/👎.
- **Decided:** on `(pointer: coarse)` the input is focused only by the person's own tap. Open, answers, votes, chips
  and Retry rest focus on the conversation log; a send leaves the input so the keyboard closes. Mouse and keyboard
  keep focus in the input (fast follow-up typing). Rules in `restingFocus` (`apps/web/src/assistant/sheet-gestures.ts`).
- **Input focus indicator (exception to "one focus ring everywhere", 2026-12-01):** the chat input has no outline; its
  composer pill shows focus (ink border + 1 px inset ink shadow, inside the pill: the border doubles in width and is
  far above 3:1 against the well in both themes; against the resting border 4.4:1 light, 2.8:1 dark, so the change in
  width carries it in dark). WCAG 2.2 2.4.7 and 1.4.11 still met; the send button is never covered. The state audit's focus
  check accepts a `[data-focus-host]` container's shadow. No new colours.
- **Swipe to close:** threshold 96 → 80 px, plus a flick (≥ 24 px at ≥ 0.5 px/ms); follows the finger, springs back,
  a cancelled pointer never closes, nothing moves under reduced motion (exit skipped). Handle and header only (a drag in
  the message list scrolls it). × and Esc stay. The live site did not have the handle yet: it ships with
  `fix/audit-batch-a`.
- **No ring moved to the log:** focus moved by script from the input to the log would carry `:focus-visible` (Chrome)
  and draw the orange ring around the whole conversation; on touch the rested log is marked `data-rest-focus` (no
  ring) until a key press or blur, so keyboard focus keeps the one ring.
- **Greeting repeat** in the recording is the model answering each "Hi"; unchanged.
- **Tests:** `apps/web/test/assistant-touch.test.ts`; CHR-ASSIST note updated, checklist regenerated.

## 2026-12-03 — "Ask MechDost" stays floating and visible; clear spot at rest only (founder, Q-LAUNCH-1 = B)

After seeing the options (gutter, tab-bar slot, accept overlap): **B**. The launcher stays a floating, always-visible
button with the bottom safe zone (phones 144 px + safe area, from 1024 px 80 px); content passing under it while the
page scrolls is accepted. What it promises: **nothing interactive under it where a visitor rests: the unscrolled page
and the page end**, at every row and both widths. The state-audit `launcher` check (every row's base checks) judges
exactly those two positions (`e2e/state-audit/geometry.ts`), not each scan step. Pages fixed for the first view at
390 × 844 (measured locally): /shop's Search button is left-aligned with its own width on phones, the home hero search
box and the /workshops PIN / vehicle / location row stop 60 px short of the button's lane on phones. Still under it at
the first view at 1440 × 900 (not fixed here, the lead decides): the fourth product card's title on /shop and the top
edge of the /workshops map (its zoom buttons) in the demo build. Supersedes the "expected to fail" note in the
2026-12-02 audit entry; Q-LAUNCH-1 closed. JS first load stays at the base (/shop 179.3 KB gz): the chosen-chip and
field scroll rules are CSS in globals.css, not classes in the shop's JS.

- **Desktop first views (same night, lead):** the workshop map's zoom, full-screen, locate and "show all" controls sit
  top-left from 1024 px (top-right on phones as before); the shop listing carries `data-launcher-compact`, which shows
  the round 48 px button instead of the "Ask MechDost" pill from 640 px (CSS only, label kept for screen readers), so it
  no longer rests on the fourth card. Checked on a demo build at 1440 × 900, 1280 × 800, 1024 × 768, 390 × 844 and
  320 × 568 on /, /shop, a product page and /workshops: nothing interactive under the button at the top or the end,
  except (1) at 1440 × 900 the /workshops map surface's top edge (its controls moved away; the audit judges an item's
  centre, which is clear) and (2) at 1024 × 768 the product page's "Add to cart" at the first view (found in this
  check, not fixed; the round button would still touch it there).

## 2026-12-03 — Admin Analytics: Visitors and sign-ins (founder)

Founder: "in the analytics for the admin I also need to see how many users signed in today, and how many visitors we had and all that".

- **What:** a "Visitors and sign-ins" section on top of Admin → Analytics (Today default, Yesterday, 7 and 30 IST days) and three Today tiles on Admin → Overview. Spec 08 "Analytics → Visitors and sign-ins" has the definitions.
- **Reuses the Growth definitions** (2026-12-01) so the two tabs never disagree: visitor = unique device (pseudonymous `anonymous_id`, consented web events only, staff devices out); sign-up and active-user rules unchanged. **Sign-in = the server `auth_signin_completed` row** added on 2026-12-01 (no new event needed); role is the account's current role at read time.
- **Cost rule amended, not broken:** the admin reads raw `events` for this section (at most 30 days) but only through `event = … and occurred_at` (existing index + partition pruning), cached two minutes, in one read-only transaction with the 10 s timeout, never on a customer path. Active users for 7/30 days come from the roll-up, because a raw distinct over every server event has no index. **No index on `events`, no migration** (0144 left unused; perf/photo-800 takes 0143).
- **Site-wide only:** web events carry no city, so `analytics:read` with an all-cities grant; city-scoped staff get 403 `ALL_CITIES_REQUIRED` and the UI hides the section (no invented city join).
- **Charts stay SVG** (decision 2026-11-14; the brief said Recharts, which is not a dependency), two charts, one measure each.
- **Sign-in definition gap (for the founder):** resumed sessions and the password set after sign-up issue a token without an `auth_signin_completed` row, so "Sign-ins today" counts fresh sign-ins only; people who stay signed in appear under active users. Adding a server event on resume is a follow-up if he wants "opened the app signed in" counted.
- **Privacy:** counts only; page paths and named sources need 3 visitors (k-anonymity, like search phrases).

## 2026-12-03 — Founder answers: staff reset, lockout, chat button on product pages, "sign-ins"

- **Q-SEC-1 = leave as is (accepted risk).** Staff keep resetting a forgotten password by phone code. Recorded risk (security review H1): whoever controls a staff member's phone number (SIM swap) can reset the password and pass the second SMS code too. Revisit with an authenticator-app factor if staff grow or a SIM-swap attempt is seen.
- **Q-SEC-3 = per account + growing delays.** Failed password attempts count per account (not per typed phone or email), and after a few misses each further try waits longer instead of a hard 15-minute lock, so nobody can lock a real user out by guessing. Build in progress (`fix/signin-lockout`).
- **Chat button on product pages:** the round 48 px button from 640 px (same as the shop listing; `data-launcher-compact`), so the pill no longer sits on the buy box at 1024 x 768. Checked on live at 1024 x 768: nothing interactive under the round button.
- **"Sign-ins" in Admin analytics:** the founder meant new accounts. Visitors and sign-ins already shows "New accounts" (and Overview "New accounts today"); no change to the counts.

## 2026-12-03 — Founder answers: phone photo cap, watchdog home, long-query search, alert thresholds

- **Q-IMG-2 = cap phones at 800 px.** Below 768 px product photos never download more than the 800 px copy (iPhones at 3x included); no 1200 px size. Build: `perf/photo-phone-cap`. Closes PENDING #34.
- **Q-OPS-5 = separate empty public repo** for the outage watchdog (free Actions minutes for public repos; the mechdost repo goes private later). It holds only the watchdog workflow and script; recipients and keys are that repo's encrypted secrets; logs print counts only.
- **Q-SEARCH-5 = improve the free matching** (no AI cost) for long conversational Hinglish queries; judged on a fresh blind set run once. Build: `feat/search-long-hinglish`.
- **Q-OPS-4 = defaults are fine.** **Q-OPS-3:** watch the Firebase SMS quota (Google Cloud budget alert on the Firebase project — console step with the founder); nightly database backup decided later; Upstash/Supabase extra usage not now.

## 2026-12-03 — Sign-in: per-account count with growing waits instead of the 15-minute lock (Q-SEC-3, branch `fix/signin-lockout`)

Founder answer to Q-SEC-3 (above): count failed password tries per account and slow guessers down with growing waits, so nobody can lock a real user out. Replaces the 2026-11-09 rule "5 failures per identifier in 15 minutes lock it" (spec 01) and the separate 5-per-15-minutes count of `POST /v1/me/password` (decision 2026-11-29, "never locks sign-in"). Shaped by three security reviews the same day (findings named below).

- **Two counts, one atomic step** (`apps/api/src/auth/signin-throttle.ts`; Redis Lua script through the same `RedisLike.eval` as the rate limiter, keys under the `{signin}` hash tag, plain `HMGET` / `HSET` / `PEXPIRE`, no MULTI, no flags), taken before the password is checked:
  - **Visible, per typed identifier** (keyed hash of the normalised phone or email: HMAC with the data keyring's index key, purpose `signin_throttle`; production always has the keyring, development without one uses SHA-256). Inside its wait: 429 `ACCOUNT_LOCKED` (code name kept so open browsers on the old bundle still show a "try later" line) + `Retry-After` + `details.retryAfterSeconds`; **not counted, the wait does not grow, Firebase is not asked**.
  - **Hidden, per account** (user id; for an unknown identifier a stand-in key from the same hash, so the work is the same). Inside its wait the try is answered **exactly like a wrong password** (401 `INVALID_CREDENTIALS`, the usual audit row, the same single Firebase call but against the fixed non-existent address, so the guess is never checked against the account); the typed identifier's count moves as for any miss, the account's does not.
  - Otherwise both counts move and the next waits are set; a right password clears the account's count and the counts of its phone and its email.
- **Why two counts (review 1, MEDIUM linkage oracle):** one visible wait per account let anyone learn that a phone and an email belong to one account (misses on the email made the phone answer 429). Now nothing on the wire links identifiers (test: misses on the email, then one try on the phone, gives the same status, code, headers and Firebase work as a try on a stranger's phone or a number nobody has), while guesses spread over both still share one account budget. **Trade-off:** during the account's hidden wait the owner who types the _other_ identifier with the right password is told "doesn't match"; after 5 such answers in a row the form offers "Forgot your password? Reset it with a phone code" inline (review 3, M2b), and the reset gets them in.
- **Schedule** (`SIGNIN_WAIT_STEPS`, `packages/shared/src/auth.ts`), the same for both counts: **3 free tries**, then the wait before the next try after the n-th miss in a row is 3rd → 2 s, 4th → 5 s, 5th → 15 s, 6th → 30 s, 7th → 60 s, 8th → 120 s, 9th–99th → 300 s (cap; the form also points at "Forgot password?", the soft ceiling), **100th and after → 24 h** (the NIST ceiling: the password stops; the form says "Too many tries. Reset your password to sign in."). A count is forgotten a quiet day after its last counted try. (Review 3, L3: the first build only started waiting after the 4th miss although the docs said "3 free"; the schedule now matches the docs. Review 2, MEDIUM control regression: an interim build had dropped the 100-miss ceiling; restored with the escape.)
- **Owner's escape (OWASP: let the forgotten-password route in even when the account is held).** A request carrying a fresh Firebase session of the same account (signed in within 5 minutes, revocation checked; any provider) skips both waits: the sign-in right after a phone-code reset, a sign-in from a browser that holds such a session (the web retries once with it: after a reset on `locked` or `invalid`, since a just-set password cannot be a typo; otherwise only on `locked`, so a typo is not counted twice and the server never has to say "held"), and the staff second call. Limits (review 3, M1): **3 failed escapes per account per day** (rate rule `signin_escape`, fail closed; staff included, same route; an escape with the right password is given back, so a stranger who keeps rebuilding the wait cannot spend the owner's escapes, re-review), and an escape **skips the wait but still counts the try** (only a right password clears the counts), so a phone-code holder gets no unlimited silent guessing. The ceiling therefore cannot be held against the owner by a stranger: a phone-code reset gets them in.
- **Same work on every path (review 3, H1):** a Bearer token sent with the request is **always** verified (revocation checked), beside the count, and awaited on every path, not only when a wait applied (that extra Firebase round trip on the hidden path re-linked a phone and an email by timing). Test: a held account and an open one cost the same verify and password-check calls.
- **Password change** (`POST /v1/me/password`) takes the account's count alone and shows its wait (the caller is that account: nothing to hide). A fresh session (signed in within 5 minutes) is the owner's escape there too, with the same daily budget (review 3, M2a: strangers' misses never keep a just-signed-in owner from changing the password). A right current password clears the count. Device resume (`POST /v1/auth/resume`) checks no password and is unchanged.
- **Order unchanged:** per-IP limit (60/h, first) → Cloudflare → the waits → password → staff code. The global guest limit stays. Store errors or a malformed reply → 503 (fail closed, Q18).
- **Audit (reviews 2 and 3, M3: no flooding, no write side channel).** `auth.password_failed` per miss (hidden refusals included, like any miss). `auth.locked` once when a typed identifier's count reaches 9 (the cap) or 100, and once when the account's count reaches 100 on the try that crossed it (the store reports the account count only for the try that moved it; 0 on the hidden path), so a held account writes nothing extra per try. The visible-count rule applies to every non-refused try (allowed or hidden) and to unknown identifiers alike; auditing only "allowed" tries would itself make the hidden path distinguishable. Test: 105 tries spread over phone and email give exactly one ceiling row, and tries held by the account write one `auth.password_failed` each, like anyone's miss.
- **Startup self-test (lead decision):** a script the real Redis refuses would fail every sign-in closed (503). Each API process runs the real script once at boot on two throwaway keys (unique per boot, 60 s TTL, deleted after) and checks the 4-number reply (`auth/signin-throttle-selftest.ts`). It retries with backoff (1, 2, 4, 8, 16 s, then every 30 s) until it passes, so a Redis blip at boot does not leave the slot unready for good; each distinct failure reason is reported once. Until it passes, `/ready` answers 503; `deploy/release.sh` now switches to a new API slot only after its `/ready` answers 200 through Caddy's network (up to 15 tries), so a broken script never reaches visitors. A failure is logged `signin_throttle_selftest_failed` and sent to Sentry. Docker's health check and Caddy's active check stay on `/health` (liveness), so a running slot never flaps. Runbook: deploy.md § 4 and the troubleshooting table. `release.sh` keeps a literal carriage return in the `tr -d` set of its `COMPOSE_PROFILES` line (a CRLF `.env` must still deploy the API, bug 2026-12-01); an editor had turned it into a line break on this branch (re-review MEDIUM), so `.gitattributes` now pins `*.sh` to LF and a byte test plus a CRLF dry run guard it.
- **Web.** "Too many tries. Try again in N seconds." (minutes from 60 s; from the cap "…or reset your password"; at the 24 h ceiling "Too many tries. Reset your password to sign in."; en + hi) with an on-screen countdown (said once by the alert region, not every second), the button `aria-disabled` and nothing sent during the wait on the sign-in and staff code steps only (reset and sign-up stay open), "You can try again now." when it ends, the hold dropped when the typed identifier changes (the API still decides), the inline reset offer after 5 wrong-password answers in a row. Event `auth_signin_throttled {waitSeconds, flow: password|staff_code|reset, path}` (spec 12); click `login_stuck_reset`. The demo store follows the same schedule (per identifier, browser only).

**Why these numbers.** NIST SP 800-63B-4 § 3.2.2 "Rate Limiting (Throttling)": the verifier SHALL limit consecutive failed attempts on one account to no more than 100 (by disabling the authenticator), and MAY reduce the chance of locking the legitimate person out by a bot challenge before each attempt and by "requiring the claimant to wait after a failed attempt for a period of time that increases as the subscriber account approaches its maximum allowance for consecutive failed attempts (e.g., 30 seconds up to an hour)" (https://pages.nist.gov/800-63-4/sp800-63b.html). OWASP Authentication Cheat Sheet, "Login Throttling / Account Lockout": the failure counter "should be associated with the account itself, rather than the source IP address"; exponential lockout that starts very short is an accepted form; lockout must not become a denial of service, e.g. by allowing "the use of the forgotten password functionality to log in, even if the account is locked out" (https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html). Three free tries keep typos painless; the waits stay under a human's retry time until the 5th miss; the 5-minute cap keeps a held owner's worst case short; Turnstile on every try is the bot challenge.

**Guess budget.** Per account, 9 guesses in the first ~4 minutes (3 free, then waits of 2 s to 120 s, 232 s in all), then 12 an hour, so the 100th consecutive miss comes after about 7.6 hours; then one guess a day at most; plus at most 3 escapes a day for someone holding a fresh session of the account (who could reset the password anyway). **No NIST gap:** at most 100 consecutive failures before the password stops (§ 3.2.2), with the reset as the owner's way back. Q-SEC-5 closed: restored with the escape.

**Threats and residuals.**

- Lock-out-a-victim: a stranger can no longer hold an account for 15 minutes with 6 Turnstile solves. One who keeps re-arming the waits (one Turnstile solve per 5 minutes) can still make the owner wait up to 5 minutes per try, or, after about 7.6 hours of guessing (100 misses), until they reset; the owner's own refused tries never extend it, and a phone-code reset gets them in at once (3 times a day). A per-device lane (OWASP "device cookies") would remove even that: **Q-SEC-4** (default meanwhile: not built).
- Account linking and existence: no observable difference between identifiers of one account, other accounts and unknown identifiers (same answers, headers, Firebase calls including the token check, DB writes, one script call each).
- Staff: a staff account can reset its password with phone codes alone (one to reset, one for the second step; founder accepted this risk, Q-SEC-1). The escape budget and the counts apply to staff the same way.
- Not verified here: the Lua script on real Upstash / Serverless Redis HTTP (unit-tested with a fake `eval`; the startup self-test now keeps a broken script from going live); nothing was measured on live Firebase (review L1); whether the session after a phone-code reset (`updatePassword`) passes `verifyIdToken(checkRevoked)` with a fresh `auth_time` (escape tested with a fake verifier only; check on the Auth Emulator before merging; if it does not pass, the owner after a reset waits at most the current wait); Playwright (`e2e/roles.spec.ts` sign-in test rewritten, not run on this PC).

Tests: `apps/api/test/auth-signin-throttle.test.ts` (shared account budget across phone and email answered as a wrong password, no linkage, schedule, 429 + Retry-After + body seconds with no Firebase call, reset on success, unknown = known, parallel guesses, victim scenario with the attacker still firing, fresh-session escape, staff second call, the 100-miss ceiling with the escape, one ceiling audit row in 105 tries, H1 same outbound calls with a token, M1 escape budget and counting, fail closed), `signin-throttle-store.test.ts` (memory store with both counts and `force`, Redis reply parsing, fail closed), `signin-throttle-selftest.test.ts` (self-test pass/fail, unique keys deleted, `/ready` 503 while pending or failed, `/health` 200), updated `auth-password`, `auth-signin-speed`, `password-change-resume` (incl. the fresh-session escape for a password change); shared `auth.test.ts` (schedule, ceiling) and `zero-downtime-deploy.test.ts` (release switches the API only after `/ready`); web `signin-wait.test.ts`; e2e `roles.spec.ts`.

## 2026-12-03 — Audit batch B follow-ups: mechanic pause, one odometer limit, agreement publishing (founder)

Founder answers to Q-ADM-B2…B4 (Q-ADM-B1 not answered: home layout stays read only for city managers).

- **Q-ADM-B2:** only a **suspended** mechanic loses Mechanic Network access; **paused** stays a label with the reason
  (as built in 0141, which is applied on live).
- **Q-ADM-B3:** **one odometer limit everywhere, 999,999 km.** Single constant `ODOMETER_MAX_KM` in
  `packages/shared/src/service-limits.ts` (no Zod), re-exported by `account.ts`, `service-requests.ts` (the workshop's
  "vehicle received" reading, was 2,000,000) and `garage/codes.ts` (`ODOMETER_LOG_MAX_KM`, was 2,000,000); the web's
  job form and demo use it. The database CHECKs (0 to 2,000,000) stay as the outer bound (no migration); the API
  refuses anything above 999,999. Tests: `apps/api/test/service-bill-payments.test.ts` (1,000,000 → 400),
  `apps/web/test/service-views.test.ts`.
- **Q-ADM-B4:** **only the super admin publishes the seller agreement.** New permission `agreements:publish` (only on
  the super admin's `ALL`; marketing no longer can). Access table and matrix test updated; spec 08 and 13. Needs the
  RBAC sync (`pnpm db:seed`) after deploying, or the super admin is refused too (fails closed).

## 2026-12-03 — Partnr review closed; audit-log backup deleted (founder)

- **Partnr ideas (Q-PARTNR-1): only idea 7 is built** ("Verified since {year}" chip and service history, branch
  `feat/verified-since`). Founder: "we won't do any of the rest of the partnr idea so u can close that". Ideas 1–6 and
  8–10 are dropped; no reminders. Idea 8 (partner page per type) already exists in part as `/partners` (one card per
  partner type) and `/business/garages`, `/business/fleets`.
- **Audit-log backup deleted** at the founder's request: the JSON copy of the audit log taken before it was emptied on
  live (2026-12-03 night) existed only in a session scratch folder and was removed. No copy of the old audit rows remains.
- **RBAC sync run on live** after audit batch B (founder "run it"): 15 roles, 97 permissions; `agreements:publish` held by
  the super admin only.

## 2026-12-03 — "Verified since {year}" on workshops and the workshop's Hindi name in service history (Partnr idea 7)

Founder: "yes we can do the 7th point" (`docs/research/competitor-partnr.md` idea 7; the other ideas stay on hold).
Branch `feat/verified-since`. Interpretation (the founder said only the line above):

- **What "verified" means here:** the one thing MechDost staff verify on a workshop is its pin location
  (`location_verified`, only with `partners:approve` in the workshop's city; a listing also needs it). The research
  doc's "Avoid" rule applies: we never say "verified" for something we did not check, so the chip is tied to that
  flag and shown only on listed workshops (published, approved standing, not paused or suspended, not busy: the public
  answers already return nothing else).
- **Where the date comes from:** there was no reliable date. No workshop events table exists, `partner_status_events`
  records only pause/suspend, the audit log was emptied on live on 2026-12-03, and the `admin_workshop_saved` server
  events carry `published` but not `location_verified` (a published row proves verification at that moment, not that
  it stayed unbroken since, and pin approvals write no such event), so none is used. Expand-only migration
  **0144_workshop_verified_at** adds `workshops.verified_at` (timestamptz) and `verified_at_backfilled` (boolean). A
  trigger `workshops_stamp_verified_at` owns the date: stamped when `location_verified` turns true (any writer: staff
  create/edit, the pin-change approval, seeds), kept while it stays true (application writes are ignored), cleared
  when it turns false. CHECK `workshops_verified_at_needs_location`. **Backfill:** rows verified today get the
  migration time with `verified_at_backfilled = true` (an upper bound, never earlier than the truth; the IST year is
  exact because MechDost launched in 2026, provided 0144 is applied before 1 Jan 2027 IST). Data consumers must treat
  backfilled rows as "verified no later than". The backfill bumps `version` of each verified workshop once (an open
  admin editor gets `STALE_WORKSHOP` and reloads). Alternative queued as Q-VS-2: leave old rows without a date (no
  chip until re-verified).
- **Chip:** finder card chip "Verified since 2026" / "2026 से सत्यापित" replaces "Location checked" when a year exists;
  the workshop page eyebrow reads "Verified by MechDost since 2026" / "2026 से MechDost द्वारा सत्यापित" instead of
  "Location checked by MechDost". Without a year both keep the old text. Year in IST (`Asia/Kolkata`), passed as a
  string so it is never grouped ("2,026"). Public API field `verifiedSinceYear` (nullable; optional in the web DTO for
  older answers).
- **Admin switch (hard rule 8):** operational setting `workshops.verified_since_chip` (boolean, default on, global
  only; Admin → Settings → Service). Off: the API sends `verifiedSinceYear: null`, so no chip anywhere.
- **Moving the pin** un-verifies (existing rule) and therefore restarts the year at the next verification
  ("since" = continuously verified). Q-VS-1 asks whether to keep the first year instead.
- **Analytics (hard rule 9):** the chip is static text with no action, so no new event; the existing `finder_view_*`
  click ids are unchanged. Spec 12 notes it.
- **Service history already existed** (My Garage, decision 2026-11-29): per vehicle, billed MechDost jobs (IST bill
  date, workshop, odometer at "vehicle received", total, approved lines, SR code linking to `/service/{code}`) merged
  with owner entries, plus the print sheet; scoped to the signed-in owner (`userId` + `vehicleId`). Not duplicated.
  **Gap fixed (rule 10):** the workshop name was always English; `ServiceLogDto.workshopHi` and
  `PartHealthDto.workshopNameHi` (optional, nullable) now carry `workshops.name_hi`, and /hi shows it. Also existing:
  `/account/services` lists every request of the account (code, workshop, status, "waiting for you"; opens
  `/service/{code}` with the estimate and bill), with no date, odometer or total in the row. Known limit, not built:
  requests booked without a saved vehicle (typed vehicle text) are only in that list, not in a vehicle's history.
- **Wording:** "Verified by MechDost since 2026" on the workshop page is broader than the location check; it matches
  the site's existing "verified workshops" copy (staff with approval rights publish a workshop). Q-VS-4 asks whether to
  say "Location verified since 2026" instead; built as above meanwhile.
- **Deploy order:** apply 0144 before the API that selects `verified_at` (otherwise the finder and workshop pages
  fail). Q-VS-1..3 queued.

## 2026-12-03 — Verified since: wording and live migration (founder)

- **Q-VS-4 answered: keep "Verified since {year}" / "Verified by MechDost since {year}"** (option a, founder "go with
  a"). Q-VS-1 (year restarts after a pin move) and Q-VS-3 (no chip on the home band or map popup) stay at their defaults.
- **Migration 0144_workshop_verified_at applied on live** (founder "yes run it"), before the API deploy. Live had no
  workshop rows yet, so nothing was backfilled; every workshop verified from now on gets its real date from the trigger.

## 2026-12-03 — JS budget: cold demo code leaves the storefront first load (branch `perf/shop-js-trim`)

- **Why:** CI's JS budget (demo build) failed by bytes on `/shop` (180.0 KB gz); `/cart` 179.9, product page 179.1.
  The budget is measured on the demo build, so a "demo only" switch could not fix it: the cut had to be structural.
- **Decided (no behaviour change, except: in the demo shop a filter used before the catalogue chunk arrives keeps the
  previous list until it does):** cold code lives in its own module, because Turbopack keeps every export of a
  module a page imports. `demo/cart-store.ts` (storage primitives + cart, always loaded) is split from `demo/store.ts`
  (orders, routing, service requests; re-exports the cart); reviews move to `demo/review-store.ts`; the admin
  site-config writers to `demo/site-config-admin.ts`; the cart reads product names from `demo/i18n/product-name.ts`;
  the demo shop renders its first results from the server (`demoFirst`) and loads `demo/catalogue.ts` after the page.
- **Result (demo build):** `/shop` 179.9 → 172.1, `/cart` 179.8 → 174.5, product pages 179.0 → 171.2, home 171.2 →
  167.9 KB gz (spec 16, "Budget incident 2026-12-03"). Guard: `apps/web/test/first-load-demo-split.test.ts`.
- **Follow-up (not in this change):** the API build's `/cart` still carries the demo catalogue and Hindi product text
  for its demo path, and the session hooks carry the seeded demo accounts. Cost if left: a few KB on `/cart` in
  production; no customer-visible effect.

## 2026-12-03 — Page end: the button's safe zone only where the button is; rails keep their column (founder bug, branch `fix/scroll-end`)

Founder (live, /ustaad signed out, desktop): "when we reach the end of the page it still scrolls extra so that the
sidebar goes up … check phone too, and check if such shit exists on any other places as well".

**Root cause (measured on mechdost.com with Playwright, consent chosen):** the "Ask MechDost" safe zone (body
`padding-bottom` 144 px + safe area on phones, 80 px from 1024 px; Q-LAUNCH-1 B) was set on `body` for every page,
also where the button is never rendered (`isPortalPath`: Mechanic Network, `/partner`, `/admin`, `/garage` — My Garage
already reset it). In the network shell the grid's own `nav:pb-14` (56 px) sat under the rail's column too. At the page
end the rail's column therefore stopped 136 px above the end: the sticky rail (626 px tall at top 80) needs a window of
80 + 626 + 136 = 842 px to stay put, so on a laptop (1280 × 800: rail at top 38 instead of 80; 1366 × 650: top −112)
it was pushed up; 1440 × 900 hid it. The slim join bar (sticky 16 px from the bottom) rested 152 px up at the end; on
phones it rested 192 px up instead of its 72 px (120 px of empty page above the dock).

**Sweep (live, 1440 × 900 and 390 × 844, extra = page end − last painted box; footer card's 40 px margin included):**
storefront pages (/, /hi, /shop, a product, /workshops, /mechanics, /cart, /login, /partners, /photo-credits,
policies, /terms, /business/*, /roadside, /support): 120 px desktop / 184 px phone = the safe zone + the footer's
40 px — **intended** (Q-LAUNCH-1 B, the button is there). /ustaad and /hi/ustaad: 152 px / 192 px, rail and bar lifted
— **bug**. /admin and /partner (signed out; no button): 120 px desktop, 144 px of nothing on phones — **bug** (same
cause; signed-in portal pages had it too). /garage: 0 — fine.

**Fix (CSS only, no JS, JS first load unchanged):**

- `html:not(:has(.assistant-launcher)) body { padding-bottom: 0 }` in `@layer base` (globals.css): the safe zone exists
  only where the button is in the server HTML (it is SSR-rendered on the storefront and absent in the portals, so no
  flash). Phones keep room for a portal's own dock: Mechanic Network `72px + safe area` (dock 64 + 8, the same 72 px the
  join bar rides at), partner tab bar `--partner-tabbar-h + 8px`. The unlayered consent-banner and My Garage rules still
  win.
- Network shell (`ustaad/layout.tsx`): the bottom padding moves from the grid to the content column (`u-content pb-8
nav:pb-14`), so the rail's column reaches the page end and the rail stays pinned whenever it fits the window.
- Join-bar placeholder: `.u-content:has(.u-preview-bar)` has no bottom padding and the frame keeps 16 px only from
  1024 px (`nav:pb-4`), so the bar rests at the end exactly where it rode (16 px desktop, 72 px phones).
- Not changed: a rail taller than the window minus its top (626 + 80 > 650 at 1366 × 650) cannot stay put; it scrolls
  with the page until its last link ("Back to MechDost") shows, aligned with the page end. Making the rail scroll in its
  own box would be a design change (and a second scroller, against the `scroll` check): not done.

**After (local API-mode build with the audit's mocked API):** /ustaad and /hi/ustaad at 1280 × 800, 1440 × 900: extra
16 px, rail at top 80 (pinned), bar resting 16 px = its sticky offset; 1366 × 650: rail bottom-aligned with the page
end (too tall to pin), bar 16 px; 390 × 844: extra 72 px = dock + 8, bar 72 px = its sticky offset. Demo build:
storefront unchanged (120 / 184 px), /partner signed out 40 px. JS first load (demo build, `measure-js.mjs`): / 171.2,
/shop 179.9, product 178.9, /cart 179.8, /workshops 175.6 KB gz; this change adds no client code (CSS and server
components only).

**Guard:** new state-audit check `pageend` on every row (`e2e/state-audit/page-end.ts`; `BASE_CHECKS` and
`cases.ts`): `end-extra` (how far the page still scrolls once its last painted box is in view ≤ the button's safe
zone where it exists, else the dock + 8, else 0, + 56 px section padding; a short page held to the window height by a
min-height only counts what scrolls past the window), `end-rail` (a sticky side rail with nothing after it: its column
must reach the page end within 56 px, independent of the window height; the network Home's right column ends 56 px up,
the content column's own padding, and drifts only on windows under 705 px: accepted), `end-bar` (a bottom-sticky bar
with nothing after it rests where it rode). Unit test `apps/web/test/page-end.test.ts` (live numbers). Design system §
"Page end". Checklist regenerated.

## 2026-12-05 — Small touches built (founder picks 2026-12-04, a-micro demo) + checkout/order page under the JS budget (Q-RCPT-1 closed)

Founder (2026-12-05): "work on 6", "slim the checkout and order pages if it doesnt remove any of its functionality",
"run multiple agents in parallel". Built by five agents on local branches, merged into `design/upgrade` (e92c7c82), not
pushed. Every touch has its own admin switch, default on; off renders exactly the earlier behaviour; reduced motion =
no movement (the new state shows at once). CSS/WAAPI only, transform/opacity. No new analytics events (animations on
existing actions), no new colours, fonts or radii.

- **One switch registry for all of them:** `packages/shared/src/motion-switches.ts` (`MOTION_SWITCHES` name → setting
  key; keys may keep their own area prefix), public cached `GET /v1/site/motion` (60 s, `site-layout` tag refreshed on
  save), written on `<html data-motion-off="names">` by the locale layout; demo copy in browser storage; read with
  `motionOn()` (switch + reduced motion) or `motionSwitchOn()` (switch only, for touches whose reduced form is an
  instant state). Admin rows take the category of their key.
- **1B photo into the cart** (`catalogue.add_to_cart_animation`, Catalogue): first add from a card or the product page,
  a copy of the photo (≤ 88 px) arcs 500 ms after a 90 ms press into the header cart, which squashes 350 ms; nothing
  flies when the picture or cart is off screen; engine loaded with `import()` on the tap.
- **2B cart count** (`cart.count_animation`, Catalogue): the badge pops in at 0 → 1 (0.6 → 1, 220 ms spring) and bumps
  to 1.15 on later changes; never on page load; waits for a flying photo (590 ms ceiling), else at once.
- **4A Saved tick** (`ui.save_tick_animation`, Store): profile form and wishlist Save/heart turn into a tick + "Saved"
  for 2 s; accessible name stays "Save", the status line re-announces "Saved"; not on forms that close on save,
  autosave checkboxes or partner/admin screens.
- **4C Vehicle added** (`garage.vehicle_added_animation`, Catalogue): after "Park in bay" the Add sheet shows a ring,
  drawn check, "Vehicle added", make/model/plate and one action "See it in your bay" (~560 ms), then the bay as before.
- **5B shake** (`motion.wrong_code_shake`, Store): a wrong sign-up/sign-in/reset/staff code shakes only the code field
  (one input, not boxes; 360 ms); a failed online payment (reason `failed`) shakes only its note (checkout, service
  bill); cancelled/expired/network errors do not. Delivery codes (partner pages) do not shake.
- **6B account menu** (`motion.account_menu_grow`, Store): grows from the avatar on tap/click (180 ms), closes in 130 ms
  while inert; keyboard open/close stays instant (rule 18).
- **7C Undo toast** (`ui.undo_toast_timer_bar`, Store): the bell toast (20 s) and the My Garage "vehicle removed" toast
  (6 s) rise in with a 3 px aria-hidden bar over the real Undo time; the bell toast's time left now carries on after a
  hover/focus pause (`lib/undo-clock.ts`).
- **8A pull cord** (`garage.bay_light_cord`, Catalogue, carried on the garage answer): drag the cord down (follows 40 px,
  then stiffens; armed past 28 px) or click/tap/Enter/Space; 420 ms spring back, 500 ms tube flicker on; a short or
  shaky press is a tap (WCAG 2.5.7); light remembered per device (`localStorage mechdost-garage-light`), restored
  silently. With the cord on the lamp no longer swings (Q-CORD-1). Theme switch on the cord stays parked.
- **Q-RCPT-1 closed:** `/checkout` 194.1 → 178.3 and the order page 229.1 → 176.5 KB gz (demo build, all merges in),
  both now gated in `measure-js.mjs` (`REPORT_ONLY` empty). How: Zod-free `@mechdost/shared/cart-limits`,
  `PERSON_CANCEL_REASONS` in `state/reasons`, inline `NEXT_PUBLIC_DATA_MODE` view switch, demo order book / demo
  ranking / API delivery block on demand, Hindi product names in their own module, lazy empty-cart view with a skeleton
  before hydration (the server HTML no longer says "Your cart is empty" for a full cart). No copy, flow or feature
  removed. Margin 1.7 KB on checkout: the next feature there frees space first. Spec 16.
- **JS on storefront budget pages:** +0.8 to 1.0 KB gz (cart motion), all under 180 (`/cart` 173.4, `/shop` 173.2).
- **Founder answers 2026-12-05 (same evening) and go-live:** Q-CORD-1 yes, the lamp shade swings (1.4 s `gb-swing`) as
  the cord lets go, on and off; Q-PAY-SHAKE-1 yes, a closed payment window (`cancelled`) shakes the note like a failure
  (`lib/payment-note-shake.ts`, checkout and workshop bill); Q-H1-1 yes, the shop and workshop frames drop the hidden h1
  (the layout's PageIntro is the one h1). Q-CART-1 and Q-STM-1 unanswered: defaults stay. Founder said "push it live":
  `design/upgrade` fast-forwarded onto `main` and pushed (deploy by the normal workflow). Checkout 178.4 KB gz after these.
- Open: Q-CORD-1, Q-PAY-SHAKE-1, Q-CART-1, Q-STM-1, Q-H1-1 (questions-for-user.md).

## 2026-12-04 — Order-placed receipt A built (founder approved), admin switch `checkout.receipt_print_animation`

Founder (2026-12-04, morning design review) approved receipt variant A of `docs/design/upgrade-2026-12-04/c-moments-v2/`
("prints, then tears itself"). Built on branch `design/upgrade` (local), spec 03 "order-placed receipt".

- **Where:** every success surface: `/orders/{code}?new=1` (demo and API cash on delivery; replaces the "Thank you!"
  banner) and the API online-payment panel (receipt under "Payment received…", read from `GET /v1/orders/{code}`).
- **Data:** real order data only (code, items of every part in the page language, delivery, Coins, placed total in
  integer paise formatted ₹, payment, GST line); side rows only when they add up to the total, else items + total.
- **Sound only after the customer's own tap:** `armReceipt()` runs synchronously in the Place-order/Pay handler and
  opens the Web Audio context inside the gesture; the success screen claims it once per order code. No tap (reload,
  pasted link), reduced motion, Save-Data or ≤ 2 GB memory: the receipt simply appears, silently. No audio files.
  Sound switch remembered on the device (`md-sound`); Safari `audioSession.type = 'ambient'` so music keeps playing.
- **Motion:** about 2.1 s, once per order: an approved exception to motion rule 19 (600 ms). WAAPI on transform and
  opacity; the engine (1.6 KB gz) loads only with `import()` after the tap.
- **New colour tokens** (rule 2): `--color-paper` #fffdf8 (dark #f3efe6), `--color-paper-ink` #1d2633,
  `--color-paper-muted` #5a6a7d, `--color-paper-rule` #c9cfd8, `--color-printer` #16263d; AA contrast in the tokens test.
- **Admin control (rule 8):** `checkout.receipt_print_animation` (boolean, default on, global; Admin → Settings →
  Orders) is the founder's live off-switch: off = the plain banner/panel as before. API field `receiptPrint` on the
  order answer; the browser demo keeps a copy in its order rules.
- **Analytics (rule 9):** `receipt_shown`, `receipt_pdf_clicked`, `receipt_shared`, `receipt_sound_toggled` (spec 12).
- **JS (demo build, KB gz, HEAD → after):** the 8 budgeted pages unchanged (/ 167.9, /shop 172.1, product 171.2,
  compare 159.6, /workshops 172.2, /cart 174.5, /hi 167.9); `/checkout` 192.9 → 193.5 and `/orders/{code}` 224.2 →
  227.7. Both were already over 180 before this change and were never measured; they are now in `measure-js.mjs` as
  report-only rows, and the trim is queued as Q-RCPT-1.

## 2026-12-04 — Coins moment built (founder approved coins v3 variant 4), admin switch `orders.coins_earned_animation`

Founder (2026-12-04, morning design review) approved option 4 of `docs/design/upgrade-2026-12-04/c-moments-v3-coins/`
("Straight out of Delivered"). Built on branch `design/upgrade` (local), spec 20 "Coins moment on the order page".

- **What:** on the customer's order page, a delivered part that earned MechDost Coins shows a card (Delivered pill,
  "You earned N MechDost Coins", Coins balance, On the way +N · usable from {date}, the `coinsRule3` line). The first
  time it is on screen the pill's tick becomes the minted coin (real brand mark as a CSS mask), which rolls along the
  divider into the On the way row; "+N" shows, then settles. Once per part (remembered on the device).
- **Coins are never money:** no rupee amount on the card; the usable balance does not change until the unlock date
  (`coins.unlock_days`), so the coin lands in On the way, as the approved sample showed.
- **Real data only:** `GET /v1/orders/{code}` now returns per part `coinsEarned { coins, pendingCoins, availableAt }`
  (its `coin_rewards`, customer-scoped, cancelled ignored, credited = already in the balance) and `coinBalance` (only
  when a part earned coins). The browser demo had no earning at all: it now mirrors `createOrderRewards` with demo
  settings at the API defaults (rate 0, first-order bonus 0, unlock 8 days; no demo editor while the API refuses rates
  above 0), stamped once on the order at delivery. **Live effect today: none**, because order rewards wait for the
  pending "Coin order-reward guard" (#19); queued as Q-COINS-1.
- **Sound only after the customer's own tap that delivered it on that page** (demo: "Simulate next update" from Out
  for delivery, `armCoinsMoment` inside the tap, claimed within 60 s). The API page learns of deliveries from its
  30-second refresh: always silent there. Mute shared with the receipt (`md-sound`). Reload, reduced motion,
  Save-Data, ≤ 2 GB phones, switch off: the settled card. A click on the card ends the roll at once; after the
  delivering tap the card scrolls itself into view.
- **Motion:** about 2.5 s once per part, an approved exception to motion rule 19 (like the receipt). WAAPI on
  transform/opacity; `coins-engine.ts` and the card itself load with `import()` only.
- **Colours:** the coin's copper shades are a decorative illustration (aria-hidden, no text), not tokens; listed in
  `docs/design-system.md` "Coins moment" (rule 2).
- **Admin control (rule 8):** `orders.coins_earned_animation` (boolean, default on, global; Admin → Settings →
  Orders), the founder's live off-switch: off = same rows, no motion, no sound. API field `coinsMoment`; demo copy
  in the demo order rules.
- **Analytics (rule 9):** `coins_moment_shown { code, coins, animated, sound }`, `coins_moment_sound_toggled { on }`.
- **JS (demo build, KB gz, before → after):** order page `/orders/{code}` 227.7 → 229.1 (report-only, Q-RCPT-1);
  `/checkout` 193.5 → 194.1; `/shop` 172.1 → 172.2, product 171.2 → 171.3, compare 159.6 → 159.7, `/workshops`
  172.2 → 172.3, `/cart` 174.5 → 174.6; `/` and `/hi` 167.9 unchanged. The first build (card in the page chunk) was
  231.7; the card was then made lazy.

## 2026-12-06 — Header search finds items inside admin pages (founder)

- **Request:** "under usage and limits there's 'Resend emails this month' — if I search that it doesn't work."
- **Decision:** staff search also lists items inside admin sections, under the section rows, as "Section › Item":
  Usage & limits (every alert check and provider meter), Settings (every category; every setting with real sign-in)
  and the Delivery and Roadside queue tabs. Generated from the registries (`OPS_MONITORS`, `USAGE_METRICS`,
  `SETTING_KEYS`, `SETTINGS_CATEGORY_IDS`, `ADMIN_PANEL_ACCESS`), titled from the existing locale keys in the page's
  language with the other language as extra words (hard rule 10; no new copy). Shown only under a section the person
  may open and that the admin has not hidden; tabs also need their own panel rule (hard rule 4 stays with the API).
- **Loading:** a static JSON per language (`GET /api/admin-search/<locale>`, built at build time) fetched by the palette
  for staff only; the header's first-load JS gains no index code or locale data (spec 16).
- **Arrival:** links carry `#anchor` ids (`lib/admin-anchors.ts`); the admin frame waits for the element, scrolls
  (instant under reduced motion), focuses and marks it for 2.4 s with the focus ring and the soft accent (existing
  tokens, no new colour). Settings opens the item's category; tabbed sections open the tab.
- **Analytics:** `search_nav_selected` gains optional `sub` (item code); `dest` stays the section (spec 12).
- **Alternatives:** the index inside `SearchData` (rejected: serialised into every page for every visitor); a server
  action (rejected: an uncached POST per palette open where a static file does); widening `ADMIN_SECTION_PHRASES`
  by hand (rejected: copy duplicated and never in step with new meters). Partners and Customers cards are not indexed
  yet (stacked cards, no tab state; next if asked).

## 2026-12-06 — Assistant answers link pages by name; "take me there" gets an Open button (founder screenshot)

- **Decision:** The assistant never shows a raw path. The model cites pages by **destination id** (`[[page:id]]`, or
  `[[open:id]]` when the person asks to go somewhere; the cached prompt lists the ids instead of paths). The API turns
  each citation, and any literal path that exactly equals a registry path (`/workshops`, `(/workshops)`,
  `/hi/workshops`), into the **page name** in `reply` plus a structured `links[]` entry `{id, href, label, start,
open, action}` (`packages/shared/src/assistant-pages.ts`, applied to model answers and free FAQ answers alike). The
  web links the name in place and shows an **"Open {page}"** button for an open request; it **never navigates by
  itself**. Analytics `assistant_link_opened {kind: page|open, page: <destination id>}`.
- **Safety:** only ids/paths of `SITE_DESTINATIONS` can become links, so nothing the model writes is used as a URL
  (URLs, `javascript:`, `//host`, longer paths, unknown ids stay text). Role aware on the server: admin pages are never
  linked (section permissions live in the web); partner portals only for that partner; account pages only signed in,
  sign in only for guests. The browser re-checks every href (`isSitePath`, also now used for cards and the FAQ link).
- **Why structured, not prose parsing in the browser:** the allowlist and the role check stay on the server, the web
  chunk does not carry the destination table, and logs/learning keep the readable text (names, no markers).
- **Alternatives:** a server tool `open_page` (one more model round per request, ₹ and latency); a deterministic "go
  there" shortcut before the model (more false positives on "open a shop account"). Not now.
- **Open:** admin renames/hides of destinations and the roadside/quotes gates are not applied yet (Q-ASST-NAV-1).

## 2026-12-06 — "My Garage" is "My Vehicles" again; the parts shelf shows real product photos (founder; shelf part superseded 2026-12-09)

Founder 2026-12-06: rename "My Garage" back to "My Vehicles" everywhere the customer sees it, and on that page the
"Parts for your car" cards need "actual images, real images" instead of drawings.

- **Name:** "My Vehicles" / "मेरे वाहन" in the header nav (`nav.vehicles`), bottom tab bar (`tabs.vehicles`: "Vehicles" /
  "वाहन"), account menu (`chrome.menuGarage`), account nav, page title and metadata (`garage.title`), search
  destination title (`siteSearch.dest_my_garage`; keywords keep "garage", "my garage", "मेरा गैराज" and add "मेरे वाहन",
  "मेरी गाड़ियाँ"), photo credits page, privacy text, flag notices, garage reminder emails (subject and "Open My
  Vehicles" button), WhatsApp template copy and button labels, the assistant's page list and its FAQ seed. Admin
  labels that name the customer page (settings, notifications events, email template names, AI cost features, growth,
  vehicles surface) follow it. **Kept:** URL `/garage` and every id/key (`my_garage`, `garage.*`, events
  `garage_*`, settings `garage.*`), the admin console section name `portal.nav_garage` and `adminGarage.tabs_label`
  ("My Garage", admin only), "Garage AI" setting labels, the bay drawing (lamp, cord, "Garage light"), and every
  "garage" meaning a mechanic's workshop (Mechanic Network, partner forms).
- **Not live until resubmitted:** the WhatsApp garage templates (`garage_paper_due`, `garage_service_due`) were
  submitted to Meta with "My Garage" wording; the local copy now says "My Vehicles". Meta keeps sending its approved
  text until the lead resubmits (`pnpm wa:templates`, outward action, Q-VEH-NAME-1). The assistant FAQ answers live in the
  database: run `pnpm db:seed:assistant-faqs --update` once on the server.
- **Shelf photos:** each card (engine oil, batteries, tyres) shows the photo of a live catalogue product, read from the
  public cached list `GET /v1/catalogue/products`: first the top search match for the owner's make and model inside the
  card's own listing (category + the vehicle's segment), else the first product with a photo in that listing, else the
  first in the category. This is search-level fit (the catalogue has no per-model fitment table), so the card still says
  "Made for your car" about the vehicle type, as before, and still opens the listing. Deviation from the brief: no
  hard-coded "representative product" per category (it would go stale and admins could not change it; rule 8); the
  category's first product with a photo is the fallback, and the drawing stays only when there is no photo at all
  (browser demo, API down). No city parameter (the API default; spec 15). Real data mode only, loaded with `import()`
  after paint, `next/image` with the product photo loader, width/height from the photo, lazy, `alt=""` (the link is
  named by the category), a white box inside the fixed 96 px frame (no layout shift), drawing again if the picture
  fails. Code `lib/garage/shelf-photos.ts`, `components/garage/g-shelf-photo.tsx`; test
  `apps/web/test/garage-shelf-photos.test.ts`.

## 2026-12-06 — Search: short model names match inside a maker code ("exide z4" → Exide Xplore XLTZ4A)

Live bug (founder): `GET /v1/search/suggest?q=exide z4` and `/shop?q=exide z4` showed brand Exide and "Exide Epiq
EPIQDIN74L" but not "Exide Xplore XLTZ4A". Root cause: the name lexeme is `xltz4a`; "z4" matched only as a whole word
or word prefix, the typo arm needs 4+ characters and part numbers 4+ characters exactly. EPIQDIN74L was a real hit
through its fitment text ("BMW Z4"), not through "74". Decided: a word of ASCII letters and digits mixed (2 to 40) also
matches inside a code of the product name (`p.name ~*`, digits at the ends guarded so "z4" ≠ XLTZ40) and adds
`SEARCH_WEIGHTS.modelCodeInName` = 1.2, so the product named by the code ranks above fitment-text hits even when those
are in stock. A 2-character code applies only with another word (index rule: no trigram for 2 characters; the other
word narrows the rows); 3+ characters work alone through `products_name_trgm_idx`. Name only, not `search_compact`
(no word boundaries, includes fitment text). No migration, no new index. Spec 02 "Short model names".

## 2026-12-06 — Price sheet import (`pnpm db:prices:import`, founder)

The lead gives the founder an Excel sheet of every live product (one sheet per category, columns `SKU`, Brand,
Product, Model/Size, Category, Pack, MRP (₹), Current website price (₹), `New website price (₹)`). Builder rulings:

- **Keys:** header row found by the cell names `SKU` and `New website price (₹)` (lower-case letters and digits only,
  so a `₹` lost in "Save as CSV" still matches; first 20 rows of each sheet). Blank new price = keep. A file without
  both headers is not read, counted in the summary and makes the exit code 1; none readable = stop before the database.
- **Same rules as the admin screen:** each row goes through `setAdminPrice` (never above MRP from the database, never
  below the lowest approved shop price where a shop delivers, `NO_SHOP` when none does, compare-and-set on the
  current `version`, `price.set` audit as the named staff account). Only the city price; PIN overrides untouched.
  Staff by `--staff-phone`, must hold `prices:write` covering the city (checked in the dry run too).
- **Partial apply, never silent:** valid rows are committed in one transaction, rejected rows are listed by reason and
  left unchanged, exit code 1 when anything was rejected. Chosen over all-or-nothing (shop CSV, 2026-11-15) because
  `NO_SHOP` rows are expected for packs no shop stocks yet and the founder cannot fix those in the sheet. Cost if
  wrong: add an `--all-or-nothing` flag.
- **Idempotent:** a price equal to the current city price is not written (no version bump, no audit row).
- **Money:** rupees parsed as strings (`₹`, `Rs.`, `INR`, grouping commas, spaces allowed; at most two decimals, never
  rounded) to integer paise; a SKU listed twice with different prices rejects both rows.
- **CSV only, no xlsx dependency.** exceljs 4.4.0 (last stable release 2023-10-19, only a 2024 prerelease since; deps `unzipper` 0.10 which pulls `fstream`, `archiver` 5,
  `uuid` 8, `tmp`) is not "small, maintained"; SheetJS on npm is outdated and vulnerable. The founder saves each
  sheet as "CSV UTF-8" and passes several `--file`. `.xlsx` is refused with that instruction. Cost if wrong: an xlsx
  reader later only feeds `readPriceSheets` with `{ name, records }` per sheet.
- Runbook `docs/runbooks/price-sheet-import.md`.

## 2026-12-06 — "Apply for a trade account" merged into "Ask for a bulk price" (founder)

- **Founder:** "Apply for trade account" and "Ask for a bulk price" are basically the same; keep only **Ask for a bulk
  price**. **Supersedes** the 2026-11-22 audience-entry primary actions ("Apply for a trade account" on
  `/business/garages`, "Talk to us about your fleet" on `/business/fleets`) and the customer page
  `/business/apply?kind=trade|fleet` (spec 07 "Business applications", design 2026-11-22 item 3).
- **Decided:** both landing pages keep their content; their one primary action is now **Ask for a bulk price** →
  `/quotes/new` (en "Ask for a bulk price", hi "थोक भाव पूछें"), shown only where bulk quotes are on
  (`QUOTES_AVAILABLE`, same gate as the quote page). The garages "Bulk orders" card loses its own link (it was the same
  destination twice). `/business/apply` (any `?kind=`, none or unknown) is a locale-aware server redirect to
  `/quotes/new`; where bulk quotes are off it goes to `/business/garages` (or `/business/fleets` for `kind=fleet`),
  never a 404. Copy that promised "apply now", "trade accounts for verified businesses" or "our team calls you" was
  reworded (garages/fleets panels and b4 card, home audience card, both SEO descriptions); header search sends
  "trade account", "business application", "fleet application/enquiry" to the bulk price request; the three assistant
  FAQ answers that linked `/business/apply` now link `/quotes/new` (deploy: `pnpm db:seed:assistant-faqs --update`).
- **Business details:** not added as new quote fields in this change (would need a `quote_requests` migration, DTO,
  repo and admin view, and the quote form file is being edited in parallel). The quote note placeholder now asks for
  business name and type (garage, fleet or retailer) and GSTIN; checkout already takes a buyer GSTIN. Structured fields
  queued as Q-TRADE-1.
- **Kept:** the `business_applications` / `trade_accounts` tables, events, admin queue (review, approve, reject, close,
  revoke, restore), emails, the trade badge and checkout GSTIN prefill for accounts already verified. The API
  endpoints `POST /v1/me/trade-application`, `POST /v1/me/fleet-application` and `POST /v1/business-applications/fleet`
  stay but **no UI calls them** (the customer forms and their browser helpers were removed). Trade verification has no
  public entry now; the Mechanic Network still accepts a verified trade account as a job poster (Q-TRADE-1).
- **Trade-off:** a fleet lead now needs sign-in, products and the minimum units of a bulk quote instead of a signed-out
  call-back form.

## 2026-12-06 — Address in parts: house, street, landmark, PIN → City and State (founder)

Founder: "wherever we have an address box we need to make it like other sites: multiple boxes — pincode, city, state,
street address, house number etc. make it proper yourself." Decided:

- **One form block for every customer and partner address entry** (`apps/web/src/components/ui/address-fields.tsx`):
  **Flat / house no., building** (required, `autocomplete=address-line1`), **Street, area / locality** (required, 3+
  characters, `address-line2`), **Landmark (optional)**, **PIN code** (6 digits, `inputmode=numeric`,
  `postal-code`), then **City** and **State** filled in from the PIN (read-only, `address-level2` / `address-level1`).
  Visible labels, each error under its own box, 44 px targets, English + Hindi (`addressForm` namespace). Used by: saved
  addresses (real sign-in and browser demo), checkout, bulk quote request (real and demo), seller application.
- **City and State are shown, never typed.** Every table derives them from the PIN (`addresses.city_id/state_id` from
  `pincodes`; an unknown PIN is refused with `UNKNOWN_PINCODE`), so a typed city would have nowhere to go and could
  contradict the PIN. Unknown PIN → "We do not know this PIN code. Please check it."; known but not served → "We do not
  serve this PIN code yet." (the address may still be saved, ordering checks it again). The task's "editable only if
  the PIN is unknown" was not built for that reason.
- **New public route** `GET /v1/geo/pincode/{pincode}?locale=en|hi` → `{pincode, area, city|null, state, serviceable}`
  (404 unknown; per-IP `pincodes_ip` limit like the other `/geo/*` routes; 5-minute cache). The forms call it once the
  PIN has six digits, drop an older answer, and never block on it (network, 429 or no API = boxes stay empty). The
  browser demo has no API: its Raipur PINs (492/493) show Raipur, Chhattisgarh from the locale files.
- **No migration.** Saved addresses: house → `line1`, street → `line2` (already there). Tables with one line (partner
  applications `address_line`, quote requests `address.line1`, the browser demo) store `"house, street"`
  (`composeAddressLine`, `packages/shared/src/address-parts.ts`); the landmark keeps its own field where the table has
  one, the demo's order line is `"house, street, landmark"`. Checkout already took `line2` and `landmark` (now sent).
- **House alone may be short** ("42", "B-12"): `line1` minimum 1 (was 5) in `AddressCreateDto`/`AddressPatchDto`
  (`ADDRESS_HOUSE_MIN`) and in `POST /v1/orders` (cash and online). No DB check existed on the length.
- **Older one-box addresses** open split at their first comma (`partsFromSaved`); one with no comma opens with the
  whole line as the house and saves without a street (it saved before); nothing is ever dropped
  (`compose(split(x))` keeps every word, unit-tested).
- **Not changed (asked, Q-ADDR-1):** the shop and workshop address in Admin (Shops, Workshops) and the workshop's own
  profile keep one line in English plus one in Hindi (`addressLine` / `addressLineHi`): splitting would mean six boxes
  for staff and a data move. Default meanwhile: keep. Forms that ask only for a PIN (fleet, trade, mechanic and
  workshop applications, COD request) and the roadside / delivery-agent flows (GPS + saved address) have no address
  box and are unchanged.

## 2026-12-06 — Shop default order: brands and categories mixed, seeded by the day (founder)

Founder: the plain `/shop` list showed the most recently uploaded products first, so one brand filled the page (a run
of Exide, then Servo). Decided: with no search words and no explicit sort (also `sort=relevance` without words) the
catalogue uses a **mixed** order: buyable now first; round-robin across brands (each brand's best product first: photo
first, then turn by turn across its sub-categories); every round walks one fixed brand order for the day in which
neighbours sit in different top-level categories (so the same brand never repeats while another is left); ties by a
hash of the IST day. Stable for the day (no reshuffle on reload), new order each day, deterministic, not
random. Keyset cursor carries the day so pages stay complete across midnight. Explicit `newest`, price sorts and search
relevance are unchanged; category pages use the same path. Not in the key yet: ratings and popularity (add when there
are reviews and sales). No migration. Spec 02 "Mixed default order".

## 2026-12-06 — No Mechanic Network for workshop owners and staff (founder; reverses 2026-11-30) + workshop application asks "owner or manager?"

Founder: "We won't give Mechanic Network access to workshop owners." **Reverses** "2026-11-30 — Mechanic Network only
for workshops and approved mechanics" (workshop owner + staff were eligible) and the parts of later entries built on it:
"2026-11-30 — Mechanic Network entry points" (account menu for workshop accounts, workshop portal Today card),
"2026-12-01 dock Network tab" (members "mechanic or workshop") and "Your partner space" ("a workshop already gets the
Mechanic Network").

- **Rule:** eligible = an approved, not suspended mechanic application filed by the account (`ustaadEligibilityOf`,
  `packages/shared/src/ustaad/eligibility.ts`). A `workshop_owner` / `workshop_staff` grant is no longer an input. API:
  `GET /ustaad/me` and `POST /ustaad/join` 403 `USTAAD_NOT_ELIGIBLE`; member routes the generic 404 (kept on purpose: no
  existence leak, same as a member who lost the link). Read fresh on every request.
- **Both workshop owner and approved mechanic:** the code checks the mechanic approval only, so the person keeps access
  through it. Default meanwhile; asked as **Q-USTAAD-WS-1**.
- **Consequences:** workshop-linked members who joined under the old rule (incl. QA account 0004) lose access at
  deploy (rows and posts kept, generic 404); they still hold the `mechanic` role from joining, so their dock tab and
  menu row may show until it is revoked (cleanup SQL in Q-USTAAD-WS-1, not run). Job posts as a workshop employer need
  the owner to be a member, i.e. an approved mechanic too. "Confirm your mechanics" (workshop portal attestations)
  stays: it is a workshop duty, not network access. `db:ustaad:map-mechanic-applications` maps mechanic applications
  only and is unchanged.
- **Web:** header and footer links hidden before paint for a workshop that is not also a member
  (`.net-hide-workshop`); account menu row only for customers, staff and holders of the `mechanic` grant; dock
  "Network" tab only for the `mechanic` kind; workshop portal card removed; `/mechanics` shows a workshop account
  "Workshop accounts do not get access" with "Go to your workshop portal"; header search and assistant never offer
  `/mechanics` or `/ustaad` to a workshop account; copy that promised workshops entry rewritten (en + hi).
- **Workshop application:** required "Are you the workshop's owner or manager?" (Owner / Manager), code column
  `partner_applications.applicant_role` with a CHECK (`owner`/`manager`, kind `garage` only), shown to staff in both
  admin views. Migration `0145_workshop_applicant_role` written, **not applied**. The form is still a demo-store form
  (Q111: no API workshop application), so the server-side "required" comes with that endpoint; the click event is
  strict, so no analytics property yet. Spec 07, spec 13, spec 23.

## 2026-12-06 — WhatsApp AI auto-reply on our Meta number (founder: "AI-based auto replies … just like the website chatbot but working properly")

- **Decision:** Customers' typed WhatsApp questions are answered by the **same assistant pipeline** as the web chat
  (free FAQ → caps → Haiku with the five read-only tools → page links → question log), moved out of the route into
  `apps/api/src/assistant/answer.ts` and called with a channel (`web` | `whatsapp`); the cached system prompt is
  identical, channel rules ride in the per-request context block. **Off by default** (`whatsapp.ai_autoreply`), with
  a **test-number allowlist** (`whatsapp.ai_autoreply_test_numbers`, new setting kind `phones`) so the founder tries it
  on his own phone first, and `whatsapp.ai_handoff_pause_hours` (12). Spec 18 "WhatsApp channel"; runbook
  `docs/runbooks/whatsapp-ai-autoreply.md`.
- **Only inside Meta's 24-hour window, never a template:** free-form `type: text` only, counted from the customer's own
  message (10-minute margin); the sender has no template method; outside the window the message goes to support.
- **Never in the webhook request; durable job table instead of pg-boss:** pg-boss is in the stack line but not
  installed (no package, offline install), and every worker job here is a table claimed with `SKIP LOCKED`. The webhook
  is unchanged (signature before parsing, each Meta id stored once); the ticket bridge routes each message under its
  per-number lock; `whatsapp_ai_replies` (unique `event_id`) is the job + log, `whatsapp_ai_threads` the per-number
  pause and lease. No transaction is held across the model or Meta call; a `sending` marker makes the send at most once
  (a failed or unknown send is never retried; the message goes to support).
- **Identity:** the WhatsApp number is matched to `users.phone` (active accounts); a match gets its own orders and
  bookings through the existing actor-scoped tools, unknown numbers public answers only. The model never chooses whose
  data it reads.
- **Hand-off:** "agent" / "support" / "एजेंट" (short messages), the model's `[[handoff]]` marker or a support-number
  mention, refusals, provider errors, max turns and every cap pause AI on that chat and hand the message to the
  existing ticket flow (released back to the bridge, so the ticket, SLA and staff reply path are the ones already
  built). A staff reply on the person's ticket within the pause hours also keeps AI quiet. New WhatsApp tickets now
  notify staff in the bell (`staff.new_ticket`), like web tickets.
- **Caps:** the shared ₹ cap and site/person daily message counters of the web chat (same Redis keys; the person's key
  is their account id, else a hash of the number) + 20 messages / 10 min per number; media gets one "please type"
  reply per 10 minutes.
- **Output safety:** every web address the model or an FAQ wrote is removed; only `WEB_BASE_URL` + a strict site path
  from the page-link allowlist or a server-built card is sent; ≤ 1,500 characters; WhatsApp _bold_.
- **Data:** migration 0145 (two tables, `assistant_questions.channel`), **not applied**; customer text and replies kept
  2 days for context, rows as long as the assistant log. Analytics `whatsapp_ai_replied | _handoff | _skipped`, codes
  only.
- **Default used while waiting (Q-WA-AI-2):** a recent staff reply keeps AI quiet; an open ticket without a recent staff
  reply does not.
- **Advisor brief (key lines):** "Two consumers for one queue: route once at claim time; switch off must behave
  exactly as today." "pg-boss is not installed: use the table as the durable job and say so." "Strip every URL the
  model wrote; WhatsApp linkifies anything." "Sends at most once; never hold a transaction across the model call."
- **Security review fixes (2026-12-07):** (1) partner/admin text in cards and labels (shop names, FAQ labels) and (2)
  model/FAQ text are passed through `neutraliseLinkable` before WhatsApp: URLs and e-mail addresses removed, bare host
  names ("cheap-parts.xyz") lose their path and their dots, so WhatsApp's autolinker can only link our own
  server-built `https://mechdost.com/...` addresses; (3) the AI path binds a number to an account only when that
  account verified the phone (`users.phone_verified_at` set); unverified matches are treated as unknown numbers (no
  account data). The ticket flow's phone match is unchanged.
- **Second security review (2026-12-07):** the host rule no longer relies on word boundaries: text is NFKC-normalised,
  markdown marks are removed first, then URLs (any `scheme://`), `www.` and e-mail addresses are dropped and every dot
  followed by a letter (any script) becomes a space; each piece of the reply between server-inserted links is made
  plain separately. Tests: `_evil.com`, `evil．com`, `` `evil`.com ``, `эвил.рф`.
- **Third security review (2026-12-07):** `neutraliseLinkable` is now a deny-by-default linear tokeniser (input cut at
  4,000 characters, NFKC, invisible format characters removed, split on whitespace; a token containing a scheme
  separator or "www" is dropped; a token with "@", a dot before a letter, an IP address or a port after a dotted part
  has every dot, colon and "@" turned into a space). No backtracking regexes; a 100k-character adversarial string
  finishes under 50 ms (test).

## 2026-12-07 — Cart lines show the product photo (bug, founder on phone)

The cart showed the placeholder icon for every line in real data mode (e.g. Exide Xplore XLTZ4A) because the checkout
quote carried no photo and `cart-view.tsx` always rendered `ItemPlaceholder`. Decision: `POST /v1/checkout/quote`
lines carry an optional `photo {path, alt, width, height} | null`, chosen by the catalogue cards' own rule (first
approved, not deleted photo by `sort`), now one shared SQL fragment (`firstPhotoLateral`) so the cart and the shop can
never show different pictures; joined inside the quote's single query (no N+1, indexed). The DTO field is optional so
a newer website still parses an older API. The cart line uses `next/image` + `productPhotoLoader` in the fixed thumb
frame, placeholder as fallback; that part is `React.lazy`-loaded only when a line has a photo (no `/cart`
first-load JS growth, placeholder in the same frame while it loads). The checkout summary is text-only (no picture), so `/checkout` (at its 180 KB gz
limit) is untouched. Spec 03 "Real data mode".

## 2026-12-07 — WhatsApp AI replies list the products found; a tapped row answers with that product (founder)

Founder: when a customer asks for a kind of product ("engine oils", "battery for Activa"), the WhatsApp reply should
offer the matching products as a list; tapping one shows its details and a link to its page.

- **List:** an answer with 2+ product cards is sent as one WhatsApp list message ("View products", one section, a row
  per product: id `p:<slug>`, title ≤ 24, description ≤ 72, ≤ 10 rows; in practice ≤ 5, the `search_products` result
  size and the engine's card cap, unchanged so the model's context and the web DTO stay as they are). 1 product card →
  the product link preview (text, `preview_url` on, product address first); page-only answers → the page link button
  (founder, at the merge with main the same day). Body over 1,024 characters → the plain-text preview format with
  product lines.
- **Pick:** `list_reply.id` is accepted only in our `p:<slug>` form (strict slug regex) and stored as the message text;
  anything else is dropped and the row title is answered as typed text. The reply job reads the product by slug
  (`getCatalogueProduct`, never the model): name, price only when buyable, "Made for …" from `compatibility`, link
  button to `/shop/<slug>` (the founder said `/products/<slug>`; the site's real product route is `/shop/<slug>`).
- **No migration** (parallel branches were adding migrations; a new `kind` value would need a CHECK change): a pick is
  a `text` job whose question is the row id. A typed "p:<slug>" gets the same product reply (public data, harmless).
  The analytics property `kind: text|list|pick` on `whatsapp_ai_replied` carries the distinction (spec 12).
- **Copy:** `assistant.srv_wa_list_button|list_section|view_product|pick_price|pick_made_for` (+ `_hinglish`, Latin,
  allowlisted in the i18n test), en + hi.
- **Advisor brief (key lines):** "Store only the row id, validated; unknown ids go to the normal answer path." "Row
  text is catalogue text: neutralise it." "Avoid a migration on a crowded branch set; record why." "Product pages are
  `/shop/<slug>`."
- **Amended 2026-12-08 (founder, WhatsApp screenshot: "it didnt send the link as a button and also it didnt give the
  proper list i think"):** (1) **one product card → a "View product" `cta_url` button** (`srv_wa_view_product`) with
  the answer text and one "• Name (₹price)" line, no address in the text; the link preview is only the fallback for a
  body over 1,024 characters. (2) The WhatsApp pre-search and the `search_products` data layer search with the
  message's **product words** (conversational English / Hinglish / Hindi words dropped) and retry in at most 2 bounded
  extra queries (product words, then named brand + category or the brand/type/grade words); the website's search
  (every word must match) is unchanged. (3) **A brand the person named is a filter**: never another brand as a "close
  match" (prompt rule + filter in the data layer and the tool, note `named_brand_not_found`). (4) Nothing found for a
  product question → a **"See all <category>" button** to `/shop?category=<slug>` (`srv_wa_see_category`; `siteUrl`
  allows exactly this one query form); the prompt names `all_products` "All products (the shop)". Spec 18 "Search words
  from a chat message".

## 2026-12-08 — Mechanic Network: Hunar Points, Ustaad Adda, five levels with unlocks, leaderboards, Ustaad of the Month (founder)

Founder batch (chat 2026-12-08), answers to the lead's questions the same night:

- **Points rename:** "Izzat" becomes **Hunar Points** in English and **हुनर** in Hindi, on every surface (web, admin,
  emails, WhatsApp, assistant, docs). Code identifiers, enums, tables and analytics names stay (`izzat_*`) so data and
  events keep their history. Still never money, never Coins (spec 23 § 9.1 lock unchanged).
- **Network name in Hindi only:** "मैकेनिक नेटवर्क" becomes **उस्ताद अड्डा** everywhere in `hi.json` (all namespaces, so
  links, landmarks and headings match). English stays "Mechanic Network".
- **Hindi wording:** पूछो → मदद माँगो · नई पोस्ट बनाएँ → आज का काम दिखाओ · स्टोरी → बेंच पर आज · सीखें → उस्ताद की क्लास
  · नौकरी stays · मैं → मेरा कार्ड · सेव किए → मेरी डायरी · नेटवर्क के नियम → अड्डे के उसूल; cold messages get warmer
  (e.g. verification pending → "बस एक कदम बाकी: 2 उस्ताद गवाही दें"; empty feed → "अड्डा खाली है, पहली पोस्ट आप
  डालो, 50 हुनर पाओ!"), with a sweep for more. A promised reward must be a real, admin-set rule (new first-post reward).
- **Five levels** replace the six (codes kept, labels and rules change): Chhotu (ask, watch, learn) · Karigar (answer,
  apply for jobs) · Ustaad (verified badge, teach Chhotus) · Bada Ustaad (mechanic price on parts, 7-day credit) ·
  Garage Malik (open their own workshop on MechDost, customer bookings, post jobs). **Karigar needs an approved
  verification before answering** (founder chose the safe option; the verification rule moves from "Naya" to Karigar).
  Thresholds, unlocks and perk texts are admin-configurable; the staff approval for the top levels (SR-8) stays.
- **Mechanic price on parts** (closes PENDING #27 as "build, admin-configurable") and **7-day credit** (PENDING #25):
  credit is built in full but ships **switched off with a ₹0 limit** until the founder has checked RBI digital-lending
  rules with a CA or lawyer; then the admin turns it on.
- **Area leaderboard:** monthly and all-time Hunar, city tabs (Raipur, Durg, Bhilai …) and area; only verified members
  who gave the directory consent.
- **Ustaad of the Month:** admin picks from a ranked shortlist; MechDost Coins (admin-set, default 500), a special badge
  on the network, an appreciation post in the network, and a ready Instagram image + caption the admin downloads and
  posts by hand. Photo and name used publicly only with the mechanic's consent.
- **Voice first:** on every Mechanic Network screen with typing, the mic is the biggest button (network only).
- **Referral ("अपने छोटू को लाओ")**: on hold.
- **Returns (bug):** one rule everywhere, as decided earlier (spec 05): no returns or exchanges; faulty, damaged or wrong
  parts through a support request (replace or refund). Any "7-day returns" text is corrected.
- **Join bug:** an existing member who opens the join page goes straight to the network home.

## 2026-12-08 — Copy pass for "Hunar Points, Ustaad Adda" (builder, details of the founder entry of the same day)

- **First-post reward rules** (the empty feed's promise made real): ledger reason `first_post`, setting
  `ustaad.izzat.first_post` (default 50, 0–100, 0 = off), once per member (`first_post:<member>`); any level earns it;
  only the member's first visible UGC post (stories, sponsored and staff content excluded; members who already had a
  visible post never earn it); a held post earns when staff release it; staff removal reverses it and it is not given
  again; the author hiding their own post keeps it. The empty feed reads the live number from
  `GET /ustaad/feed/limits` → `firstPostReward` and shows the reward line only when it is above 0. Migration 0147.
- **Hindi wording choices** inside the founder words: the network is the invariant name "उस्ताद अड्डा" (as in the
  founder's "उस्ताद अड्डा के हिस्से"); bare "अड्डा/अड्डे" where a sentence means the network; "मेरा नेटवर्क" (own
  connections) unchanged. Stories: the section is "बेंच पर आज", one story is "{name} की बेंच". The Create tab's visible
  word becomes "दिखाओ" (44 px; "काम दिखाओ" measured 73 px and would wrap in the 70 px dock tab at 390 px) so its
  accessible name "आज का काम दिखाओ" contains it (WCAG 2.5.3). "मदद माँगो" (55 px) fits from 360 px up; at 320 px it wraps.
- **Returns:** the home FAQ was the only "return window" text in code (spec 05 note); a unit test now blocks any return
  window in en/hi. The admin-published policy in the live database is unknown from a branch (Q-RETURNS-DB-1).
- **WhatsApp:** Hindi bodies renamed locally; Meta resubmit queued (Q-ADDA-WA-1).

## 2026-12-08 — Area leaderboard and Ustaad of the Month: as built (builder D; founder batch 2026-12-08)

Spec 23 § 9.7, § 9.8; research `docs/research/ustaad-recognition.md`; design
`docs/superpowers/specs/2026-12-08-ustaad-leaderboard-month-design.md`. Founder rulings in the entry above; builder
calls (queued where the founder may differ):

- **Monthly totals are a trigger-kept roll-up** (`ustaad_hunar_monthly`, `AFTER INSERT` on the append-only ledger, one
  upsert, backfilled): chosen over a per-request ledger sum (cost grows with the ledger) and a nightly snapshot (stale,
  needs a schedule). A reversal counts in the month it is written.
- **Ties:** equal Hunar → the member who joined first (member id) comes first; ranks are distinct positions; the screen
  says so.
- **Listed:** verified, active, unrestricted, non-official, latest `ustaad_directory` consent granted, Hunar ≥
  `ustaad.leaderboard.min_hunar` (default 1). Area = the member's PIN.
- **Pick permission:** new `ustaad:recognition`, **super admin only by default**, because the pick grants Coins and
  coin grants are super admin only (user 2026-11-14); community managers and city staff see the shortlist (Q-UOTM-1).
- **Coins:** new staff-grant path `grantStaffCoins` (reason code `ustaad_of_month`, key per city and month, amount from
  the setting, no daily cap). Discount only, never cash (spec 20).
- **New DPDP purpose `ustaad_public_recognition`:** name and photo public only after the winner's yes; initials and no
  photo until then; changeable any time; posts naming the member (as winner or runner-up) are re-rendered on every
  answer (security review 2026-12-08); someone else's badge-months view shows only consented wins.
- **Appreciation post** is MechDost-authored by an active `official` member; without one the pick succeeds and the
  admin creates the post later (Q-UOTM-4).
- **Instagram image** rendered by a Next.js route with `next/og` (bundled with Next; no new dependency). Two OFL woff
  fonts copied to `apps/web/assets/fonts` (the fontsource files already in the lockfile for the API).
- **Extras:** built behind switches: no repeat winner within 6 months (on, 0 = off), minimum active days (off), runner-up
  mentions (off), picking before the month ends (off). Queued: member nominations, "Rising Chhotu" newcomer award,
  felicitation visit (Q-UOTM-2, Q-UOTM-3).
- **Advisor brief (key lines):** "Coins are discount-only; grants super admin only → keep the pick with the super
  admin." "One winner per city-month: unique index, not an app check." "Consent per purpose before a name or photo
  goes public." "Cities from data, never hard-coded." "No new dependency: next/og ships with Next."
- **Second security review (same day):** the monthly board is keyed by the city where the points were earned (ledger
  `city_id` set by a trigger); reversals carry `reverses_id` and are booked into the undone row's month and city;
  unlinked positive reversals and corrections stay out of the monthly board; one member never wins two cities in a
  month (unique index; "within N months" includes the Nth); the cached board is re-checked per page; the image route
  overrides `next/og`'s public cache header and fetches photos only from the media origins; constraints on existing
  tables are added `NOT VALID` then validated. Migration renumbered to `0148_ustaad_leaderboard_month` (builder A has
  0147).

## 2026-12-08 — Mechanic Network: voice first, the mic is the biggest control on every typing screen (founder)

Founder 2026-12-08: "make the mic button the biggest one on every screen. Many mechanics prefer speaking to typing."
Scope ruled by the lead: Mechanic Network screens only, not the customer shop. Spec 23 § 10c.

- **Two modes, chosen per screen by what spec 23 already supports.** Screens that take voice notes (ask, answer,
  comment, message, voice post, job application intro) keep the recorded **voice note** as the main mic. Screens with
  text only (Discover search, post text, job description, first message to a new contact) and the question line and
  the answer box get **Speak to type**: the browser's own speech recogniser (Web Speech API, `hi-IN` on `/hi`, `en-IN`
  otherwise) writes the words into the field, where the member fixes them by typing.
- **Amends the 2026-11-26 provider ruling "voice notes are audio only, no speech-to-text" and spec 23 § 4 flow 8 "no
  voice search", for Speak to type only.** Voice notes stay audio only (no transcripts, Q-STT-1 unchanged); Speak to
  type never touches a voice note, MechDost receives only the text the member sends, no vendor key, no cost. The sound
  goes from the member's phone to the browser maker's speech service (Google for Chrome, Apple for Safari), as with the
  phone keyboard's own mic; a one-time line under the button says so ("MechDost does not keep the sound").
  **Ships OFF** (lead review 2026-12-08): the 2026-11-26 ruling stands until the founder answers Q-VOICE-1; the
  founder turns `ustaad.media.dictation` on in Admin → Ustaad when he agrees. The voice-first layout ships on.
- **Sizes.** Speak to type: 56 px (`min-h-14` pill with the word "Speak" / "बोलकर लिखें", or a 56 px circle beside the
  search box), `accent-button` with a white icon; listening = tinted `error-bg` / `error` with "Stop" / "रोको", like the
  recorder. The voice-note recorder's 96 px mic stays the biggest control on ask / answer / job apply. Message and
  comment bars: the one mic/send slot grows from 48 / 44 px to 56 px (photo stays 44 / 48). Create post: Speak is a
  full-width accent tile above Take photo and Video (two columns). Existing tokens and radii only; no new colours.
- **Fallbacks.** No recogniser (Firefox, some in-app browsers): on ask and answer the Speak button is not shown (the big
  recorder is right there); elsewhere the tap puts the cursor in the field and says to use the phone keyboard's mic.
  Microphone blocked → the same, with "allow it in the browser". Nothing heard → "Did not hear anything". iPhone Safari
  ends continuous sessions early, so every session is one utterance (`continuous = false`, 60 s cap) on every browser.
- **Admin switches (hard rule 8):** `ustaad.media.voice_first` (on; off = the layout before: small slots, no Speak
  buttons, Speak one of three tiles) and `ustaad.media.dictation` (**off** by default; off = no Speak button rendered anywhere, no reserved space, Discover
  keeps its normal Search button; voice notes unchanged).
  Carried on `GET /v1/ustaad/me` as `voice: { first, dictation }` (no new endpoint; absent = the defaults), read once
  per five minutes per page (`useVoicePrefs`, starting at the defaults), so the default layout never moves on load.
  The demo follows the defaults; e2e turns dictation on with localStorage `mechdost.demo.ustaad_dictation` = `on`.
- **Analytics (spec 12):** `ustaad_voice_started { screen, mode }`, `ustaad_voice_stopped { screen, mode, reason,
seconds }`, `ustaad_voice_used { screen, mode, words? }` (count only), `ustaad_voice_fallback { screen, to, reason }`;
  `screen` ∈ ask, answer, comment, message, new_thread, post, search, job_post, job_apply. Never the words.
- **Performance:** the speech engine (`lib/ustaad/dictation-engine.ts`) is a dynamic import, fetched on pointer-down or
  focus of a Speak button (0.9 KB gz). Measured page JS (demo build, gz): +0.9 to +2.4 KB per network route (ask
  242.1 → 244.2, create 256.1 → 258.4, discover 257.4 → 259.6, jobs/new 242.5 → 243.4, question 264.9 → 267.3).
- **Advisor brief (key lines):** "The no-speech-to-text ruling is about stored voice notes; record the amendment, do not
  contradict it silently." "Audio leaves the phone to the browser maker: disclose once, queue the founder's OK." "Reuse
  the Ustaad settings registry and the `me` answer; no second switch carrier (L-SMALLTOUCH-1205)." "Parallel agents edit
  hi.json: add new keys (`ustaad.voice.*`, `ustaad.admin.*_voice_first|dictation`), never edit existing strings."
- The "2026-12-08 — Mechanic Network: Hunar Points …" entry named in the brief is not on this branch's base
  (30e66b7b); nothing here depends on it.

## 2026-12-08 — Five-level ladder with unlocks, mechanic price on parts, Garage Malik fast track (builder, details of the founder entry above)

- **Mapping, no member migration:** the six stored codes stay. `apprentice` → Chhotu, `ustaad_pending` → "Karigar · to
  verify", `naya` → Karigar, `pakka` → Ustaad, `bada` → Bada Ustaad, `master` → Garage Malik (`ladderStep()` in
  `packages/shared/src/ustaad/ladder.ts`). The order is unchanged, so the level machine, the engine, `ustaad_level_reached`
  and every CHECK keep working. Migration 0149 only renames the **seeded** level-rule names/perks and the tutorial
  "levels" card where they still hold the seed text (an admin edit is never overwritten). Cost if wrong: none for data.
- **Karigar needs an approved verification before answering** (founder): `canAnswerQuestions({level,
verificationState}, {minLevel, apprenticeCanAnswer})`; a pending Karigar can no longer answer (it could before).
  `qa.apprentice_can_answer` keeps its key but now needs a verification too.
- **Unlocks are settings:** `ustaad.perks.answer_min_level` (naya), `apply_jobs_min_level` (naya),
  `mechanic_price_min_level` (bada), `credit_min_level` (bada), `workshop_min_level` (master), `post_jobs_min_level`
  (master), `member_jobs_enabled` (on); teaching reuses `ustaad.verify.vouch_min_level` (pakka); cash on delivery keeps
  `checkout.cod_ustaad_min_level` (0 Karigar … 3 Garage Malik). One pure gate `ustaadPerkProblem` (verified, active,
  unrestricted, not frozen, level) for COD, mechanic price, credit, workshop path and self-posted jobs.
- **Applying for jobs now needs a verified Karigar** (founder's ladder: Karigar "apply for jobs"). Before, any active
  member could apply. Queued Q-LADDER-3 in case Chhotu helpers should still apply for helper jobs; the admin can't lower
  it below Karigar today (the setting starts at Karigar).
- **"Teach Chhotus"** = give a verification vouch and count as the recommendation in Karigar group B (existing features,
  from Ustaad level). No member-made Learn content (moderation, copyright). Q-LADDER-2.
- **Verified badge at Ustaad:** shown as an unlock line ("Verified Ustaad badge on your card") and the Ustaad emblem; the
  identity tick stays for every verified member (hiding a trust signal from verified Karigars would mislead).
- **Mechanic price on parts** (spec 07): per-city switch (off) + discount bp (500), floored at the shop's approved price,
  server-side in `quoteInternal` (re-checked by `placeOrder`), snapshot `price_source = 'mechanic'` +
  `list_unit_paise`. No per-category overrides yet (Q-LADDER-4). Cost if wrong: MechDost margin only, never below cost.
- **Garage Malik:** "Open your workshop on MechDost" sends a `partner_applications` row (kind `garage`, `source =
'ustaad'`, fast-track label for staff); jobs may be posted with no business employer by a member passing
  `post_jobs_min_level` (CHECK `ustaad_jobs_one_employer` relaxed to "at most one").
- **Credit gate for the credit build:** `ustaad.perks.credit_min_level` + `ustaadPerkProblem`; the ladder shows credit as
  "coming soon" until that build sets `creditOn` from its switch (`ladderUnlocksFor`).
- **Advisor brief (key lines):** "Keep the codes, change the labels: data and analytics history stay." "Reuse the admin
  price rule, never a parallel price list; never below the shop's price." "Money perks ship off until the founder sets the
  number." "No stacked modals: the workshop path is its own page." "Every new string in en + hi; Hindi says Hunar/हुनर."

### 2026-12-08 — Security review fixes on the ladder branch (independent review, before merge)

- **M1/M2:** a self-posted job's employer is kind `member`, labelled "Verified mechanic", never "Verified garage"; the
  free-text garage name only when the member shows it on their card, else a neutral label, never the personal name.
- **L1:** migration (renumbered **0149**) adds its CHECKs `NOT VALID` and validates them in separate statements.
- **L2:** `applyToUstaadJob` runs the blocked and visibility 404s before the level 403.
- **L3:** partial unique index: one open workshop application (`kind = 'garage'`) per account.
- **L6:** coupons and Coins never take a mechanic price line below the shop's price (per-line coupon caps, Coins on
  `discountablePaise`). Cost if wrong: a mechanic gets a smaller coupon on mechanic lines; MechDost never pays a shop
  more than the line brought in.

## 2026-12-08 — WhatsApp: typing indicator on AI replies; template edits; delivery code next (founder)

- AI auto-replies now show blue ticks and "typing…" as soon as a message will be answered (spec 18). The answer path
  was already at its floor (Haiku, cached prompt, instant wake-up), so this is about how fast it feels.
- Template tool gains `--edit` (changed wording under the same names; category sent only for a rejected template).
  Hindi network templates edited to "उस्ताद अड्डा"; `ustaad_verification_update_v2` and `ustaad_message_request_v3`
  replace names Meta kept in MARKETING (runbook whatsapp-templates.md).
- Delivery code by WhatsApp (Q100) is being built next; sign-up OTP by WhatsApp (Q56) after it.

## 2026-12-08 — Supabase moved to a new project (founder: free egress used up)

- **Why:** the old project reached 5.03 / 5 GB egress (mostly the shared pooler, ~600 MB/day). Root cause found:
  postgres.js re-reads the `pg_type` catalogue (~620 rows) on every new connection and the worker's ~8 small pools
  closed idle connections after 20 s, so they reconnected ~23,000 times a day (72M of the 79M rows ever returned).
  Fixed in 7c5ce277 (idle 600 s, life 1 h; `fetch_types` must stay on: without it arrays decode as text).
- **New project:** ref `pmldwnpwzqmwqeggiswm`, Mumbai (ap-south-1), Postgres 17.12, on a new Supabase account.
- **Cutover 12:07–12:10 IST:** API + worker stopped; final `pg_dump` of `public`, `private`, `drizzle`; restored in one
  transaction; all 261 tables / 42,245 rows matched exactly; server and local `.env` switched (`DATABASE_URL`,
  `DATABASE_POOL_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`; locally also the `NEXT_PUBLIC_SUPABASE_*` pair); API
  recreated from the local image (release.sh could not pull: the GHCR login exists only during Actions deploys),
  worker recreated. Extensions recreated in `extensions` (btree_gist, citext, pg_trgm, postgis 3.3.7). Storage bucket
  `service-photos` (private, webp, 8 MB) recreated with all 8,280 files. Supabase `auth`/`storage`/`realtime` schemas
  were not copied (Firebase is the identity provider).
- **Backups:** `C:\Users\Lenovo\MechDost-backups\2026-12-08\` (full dump, final cutover dumps, schema SQL, all storage
  files + manifest). Server `.env.bak-before-supabase-move-20261208`; local `.env.bak-before-supabase-move-20261208`.
- **Rollback:** restore the server `.env` backup and recreate `api_*` + `worker` (old project untouched; rows written
  after 12:10 would need copying back).
- **Follow-ups:** rotate the new project's secret key and database password (both were pasted in chat); keep the old
  project a few days, then pause it; product photos to Cloudflare R2 and the remaining egress cuts are in progress.

## 2026-12-08 — Database egress: idle polls cost one read, backstops slow down behind LISTEN, page-language reads (founder: "cut it as far as is safe")

After the reconnect fix (7c5ce277) about 250 MB/day of pooler egress remained (live `pg_stat_statements`). Decided, as
built (spec 16 "Database egress (2026-12-08)" has the per-change table):

- **Idle polls are one plain read.** The notification dispatcher, live relay, WhatsApp bridge and WhatsApp reply loop
  first ask a one-column `exists` built from the same SQL predicate as their claim (`hasClaimableOutbox`,
  `liveRelayDue`, `hasInboundWhatsApp`, `whatsAppAiRepliesDue`); only then the claim transaction runs, unchanged. No
  transaction, no `set_config`, so no local statement timeout on that read (a plain read waits only on an exclusive
  lock such as a migration; the app deadline still bounds it).
- **Backstop timers slow down only while LISTEN is ready** (`backstopGate`): relay sweep 1 s → 5 s, WhatsApp bridge
  2 s → 10 s; every tick runs as before until the LISTEN connection is ready or if it fails. Reply loop backstop
  3 s → 10 s (new questions are answered at once through the bridge's kick). The notification dispatcher keeps 2 s
  (customer messages; a NOTIFY trigger on `notification_outbox` would allow 15 s, not built). PostHog forwarder
  10 s → 30 s. `keepPoolWarm` 15 s → 4 min (idle timeout is 600 s now).
- **Page-language reads.** Catalogue cards and the product page select explicit columns; Hindi pages get the English
  text only where `localized` would fall back to it (same JS whitespace set in SQL), English pages get no Hindi; the
  product `spec` leaves the private keys (`fitment`, import prices, sources) in the database (the API filter stays as
  the second guard).
- **In-process lookups** (`cachedLookup`, per database handle, failed loads never cached; `TtlCache` moved to
  `packages/db/src/repo/ttl-cache.ts`, the API re-exports it): city id by code 5 min (immutable pair; an unknown code is
  never cached), active segment names 5 min (forgotten on a staff edit in this process), public category and segment
  lists 60 s per API instance (their public `Cache-Control` was already 5 min).
- Cost: backstop recoveries (lapsed leases, second wipe pass, missed wake-ups) can take 5–10 s instead of 1–3 s; a
  staff segment rename shows in another process's facet chips within 5 min; category and segment counts lag up to
  60 s more on the API (they were already cacheable 5 min). Left alone: the 30/60 s timer sweeps (timer precision is
  visible to shops) and settings/content/template caching (needs the query texts to pick targets; spec 16).

## 2026-12-08 — Product photos move to Cloudflare R2 (founder: Supabase egress used up; builder rulings)

Founder: the Supabase free egress (5 GB) is used up, storage serving is a large part of it, and a new Supabase project
is planned; product photos must move to Cloudflare R2 (no egress fee), the account the Mechanic Network already uses.
Runbook: `docs/runbooks/photos-to-r2.md`. Partly supersedes "Public photo serving goes through the API by id … the
bucket stays private" (2026-11-15) and "R2 stays Ustaad-only" (delivery agents, 2026-11-26) for product photos only.

- **Scope:** product photos only (`media_objects.owner_kind = 'product_photo'`, all four sizes). They are the only
  public catalogue images in Supabase Storage (categories and brands have no images; My Garage and site images are in
  `apps/web/public`). Job photos, support attachments, garage and delivery files stay private on Supabase (Q-R2-PHOTOS-2).
- **Bucket:** a separate **public** R2 bucket `mechdost-product-photos` (`R2_BUCKET_PRODUCT_PHOTOS`) behind a custom
  domain, not the private `ustaad-media` bucket and not `r2.dev` (rate-limited). No signed URLs: approved product
  photos are public anyway. Same R2 keys and SigV4 signer as spec 23 (no SDK, no new dependency).
- **Keys unchanged** (`product/{productId}/{mediaId}{,-thumb,-640,-800}.webp`): ids are never reused and files never
  overwritten (`If-None-Match: *`), so the objects are immutable and stored with `Cache-Control: public,
max-age=31536000, immutable`; uploads carry `Content-MD5`. Not content hashes: a new key scheme would need a mapping
  for ~2,000 existing pictures for no gain, since the uuid key is already never reused.
- **One server switch `PRODUCT_PHOTO_STORE` (supabase | r2), per-picture truth in `media_objects.r2_stored_at`**
  (migration `0150_product_photo_r2`, nullable, CHECK product photos only). With `r2`: new uploads, importers and
  the 800 px backfill write to R2 and record the picture as on R2; a copied picture is read from R2 and from Supabase
  when R2 misses or errors (logged `product_photo_r2_missing` / `_failed`); a picture not copied is read from Supabase.
  With `supabase`: everything reads Supabase except pictures whose only copy is on R2 (`bucket` = the R2 bucket), so
  rollback never breaks a photo. A missing R2 key falls back to Supabase with a warning (the importers refuse instead).
- **Website: direct R2 URLs behind `NEXT_PUBLIC_PRODUCT_PHOTO_BASE`** (build arg). The catalogue, product page and
  checkout quote DTOs gain an optional `cdn` (the picture's key stem) only when every size is on R2 and the 800 copy
  exists (one SQL fragment `photoCdnStem`); the loader builds `{base}/{stem}{suffix}.webp` and otherwise the API route,
  so old clients, missing stems and an unset base all keep working. CSP `img-src` and a `/product/**` remote pattern
  for that host only. The wishlist keeps the API route (its DTO has no stem; follow-up).
- **Copy CLI `pnpm db:photos:copy-to-r2`** (dry run by default; `--apply --yes`, `--limit`, `--concurrency` 1..8,
  `--verify-sample N`). Lead's addition: `--from-dir <backup>` reads the one-time local Storage backup checked against
  its `storage-manifest.json` (size + SHA-256), falling back to Supabase for files missing or wrong there (counted as
  egress) unless `--local-only`. Each file: HEAD on R2 (an existing right-size file from a crashed run is kept), read,
  check (1600 against its recorded size and SHA-256, 320 its size), PUT with Content-MD5, HEAD again (size + ETag =
  MD5); the picture is recorded only when all sizes pass (conditional UPDATE on unchanged keys). Never deletes. One
  audit row per applied run (`product_photo.copy_to_r2`).
- **Removal** deletes the files in both stores. Cost if wrong: a removed photo stays visible at its (unlinked) URL until
  edge/browser caches expire; purge the URL in Cloudflare when it must go at once.
- **Why not keep the API proxy only:** it already ends Supabase egress once copied, and it stays the fallback; direct
  R2 URLs additionally take the bytes off the AWS server and the API. Cost if wrong: one more origin for the LCP image
  (DNS + TLS to the custom domain, served from Cloudflare's edge); measure LCP on the product page after step 8.
- **Not done here:** deleting the Supabase copies (founder's OK, runbook step 10); moving private files (Q-R2-PHOTOS-2).

## 2026-12-08 — Admin → My account for every staff role (founder)

- **Decision:** staff get **Admin → My account** (`/admin/account`; header account menu → My account next to the
  console link): own profile (name, language; email read-only with its verified state and the existing verify card;
  phone read-only, it is the staff second factor), change password, sign out of all devices, "Where you're signed in",
  read-only "Your access" (own staff roles, cities, the latest two staff sign-ins) and a link to the notification
  choices. Every staff role sees it; real sign-in only. `/account` stays customer-only.
- **Reuse vs new:** reused `PATCH /v1/me`, `POST /v1/me/password`, `/v1/me/devices*`, `/v1/me/sessions/revoke-all`,
  the profile, Security, devices and verify-email cards (the profile card now has slots; the customer deletion request
  moved into a slot). New: `GET /v1/me/access` (+ `getMyStaffAccess`, `@mechdost/shared/staff-account`), the section,
  the menu row, `staffAccount` strings (en + hi), `admin_my_account_viewed`.
- **Security:** a staff password change does not carry the staff claim into the new token, so the person signs in
  again with the phone code (kept on purpose: a password change must not extend the staff session without a code).
  Ending devices now invalidates the caller's cached sessions at once on that API instance (was: up to 60 s), so an
  ended staff session cannot make another admin call there.
- **Not built:** email change (no verified flow exists), staff deletion request, theme switch on the page (it is in the
  header menu for everyone).
- **Alternatives:** opening `/account/profile` to staff (rejected: customer sections, deletion request, coins, orders
  would follow); a full staff profile service (not needed: every write already acts on the caller only).

## 2026-12-08 — My account: security review follow-ups (independent review, no critical or high)

- **Fixed in the branch:** (1) a staff password change always signs the other devices out (the staff page hides the
  box and says so; customers keep the choice); (2) the session cache keeps a per-person generation: a load that raced
  an invalidation (sign-out, role change) is answered once but not cached, so an ended device cannot come back;
  (3) a staff sign-in whose device row cannot be written fails closed (503 AUTH_UNAVAILABLE, no `staff_2fa` token),
  so every staff session can be ended from "Where you're signed in" (customers still sign in without a row); (4)
  "sign out" of this device also drops its cached session at once.
- **Recorded, no code now:** a phone-only session of a staff member (the sign-up / reset path, no staff claim) can use
  the self-service routes (`/v1/me*`) with no staff powers; accepted. The API does not yet refuse an account deletion
  request from a staff account (the staff page simply does not offer it): follow-up.
- **Note:** the staff sign-in audit row (`auth.staff_signed_in`) is written beside the device row, so a sign-in refused
  by (3) can still leave that row; "Your access" may then list a sign-in that issued no token. Rare (device row write
  failed); left as is.

## 2026-12-08 — Mechanic mode: a mechanic login sees a mechanic site (B chosen 2026-12-09, polish; approved: ON by default, lands on the site home)

Founder 2026-12-08: "make mechanic login be more prominent that its mechanic like we dont need to show them workshops and
for business page and think more what else can we do"; mechanic mode "only for the mechanic logins and ill first want to
see some demos mate"; "all approved mechanics get access to mechanic network"; workshops/roadside "Hide from nav, keep in
footer+search"; "No, use our current style"; "we dont want to show mechanics stuff useless to them"; "giving more focus to
the features exclusive to our website like the mechanic network etc".

- **B chosen 2026-12-09 (founder: "for the mechanic mode we can go with 2 but like make it more aesthetic"); polish built the same day (level emblem chip, level ring, count-up, pegboard band; spec 23 § 4c), Founder 2026-12-09 on the polished look: "it does look good u can ship it but they wont directly land on mechanic network no" — so `site.mechanic_mode` defaults to **on** and `auth.mechanic_landing_network` to **off** (mechanics land on the normal site home with the counter band; a return link still wins). Admin can switch either.** Built behind `site.mechanic_mode` (default **off**) and `auth.mechanic_landing_network`
  (default on); on in the browser demo only. Spec 23 § 4c holds the as-built detail; spec 08 the switches.
- Who: members and approved mechanics (one existing account-scoped read finds the latter). Nobody else changes.
- Hide, never block: every page stays reachable by URL, footer and search (SEO and shared links unaffected; crawlers are
  signed out). Real pages and existing features only; no new toggle for users; current tokens and fonts, so no
  design-system token entry is needed.
- Variants A and C, the env `MECHANIC_MODE_VARIANT` and the demo route `/api/demo/mechanic-mode` are removed (Q-MX-1 closed).
  The analytics event `mechanic_mode_viewed` lost its `variant` field.
- No new backend feature: one tiny public read (`GET /v1/site/mechanic-mode`) of two settings; the counter uses existing
  reads only.

## 2026-12-08 — More free vehicle photos: candidates the founder approves, background model pinned to BiRefNet

Founder approved a second "more free vehicle photos" pass and reviews every photo before it goes live.

- **Candidates, not photos.** New finds go into `manifest.json` `candidates[]` with `status: "candidate"`, the
  generation the photo shows (`generation`), review notes (older generation, plate, people, showroom) and the licence
  data from the Commons API. Nothing ships from there: `process.py promote` moves only `approved` candidates into
  `photos[]`; the db test fails if a processed file exists for a candidate. Flow and commands:
  `docs/runbooks/vehicle-photos.md`.
- **Search tool** `packages/db/scripts/vehicle-photos/commons_probe.py` (standard library): one request at a time,
  full-text search at most every 4 s (Commons answers 429 to faster search and the script honours Retry-After; an API
  `error` body is retried, never read as "no photos"), resumable state outside the repo, generic User-Agent without
  personal data. `verify` rejects any candidate whose YouTube or Flickr import has no passed licence review (hidden
  categories and templates checked): it refused four YouTube stills on the first pass (a 3rd-gen Wagon R, an Eeco,
  Nexon EV, Tiago EV).
- **Older generations are offered, labelled.** Where Commons has no photo of the current Indian generation (Activa 6G,
  Wagon R 3rd gen, Baleno 2022, Dzire 2024) the closest free photo is a candidate with the generation spelled out;
  the founder decides whether a near look-alike is acceptable. Same-body cars photographed abroad (Chile, Indonesia,
  Malaysia, Macau, US) are allowed and noted.
- **Background removal: `birefnet-general`, pinned.** BiRefNet (ZhengPeng7) is MIT for code and weights (GitHub
  LICENSE, Hugging Face model card); rembg 2.0.67 ships it as `birefnet-general`. The previous `isnet-general-use`
  weights carry no clear licence, and rembg's own default is now `bria-rmbg` (non-commercial), so the model is pinned
  in `process.py` (`REMBG_MODEL`) and must never fall back to the default. About 1 GB of weights, several GB of RAM:
  runner or cloud box only, as before. The 30 shipped photos keep their 2026-12-02 cut-outs. Several 2026-12-02
  rejects were cut-out artefacts (background through windows or frames) and are offered again for a BiRefNet retry.
- Founder question: Q-GAR-PHOTO-2 (approve the candidates on the review sheet).
- **Re-cut of the shipped photos on the founder's PC (founder, 2026-12-08: "u can run it on my machine mate").** A
  one-time exception to "process never on the founder's PC", for re-processing the existing photos with BiRefNet.
  Run with `--model birefnet-general-lite` (also MIT; 224 MB instead of about 1 GB, which the office line could not
  download in reasonable time), 2 ONNX threads, one image at a time, venv and model in the session scratchpad: 30
  photos in 533 s (about 18 s each). Compared old against new at 1280 px on dark, light and mid-grey, plus the
  bounding-box drift (the bay's light positions depend on the framing). **21 replaced** (equal or cleaner, framing
  within 0.4 % of the width). **9 kept** on their 2026-12-02 cut-outs: worse with BiRefNet (Pleasure: dark fragment at
  the tail; Kwid: ground chunk under the bumper; Ola S1: a red background object on the handlebar; Scorpio-N: a metal
  bracket over the bonnet and a fragment at the rear; XUV 3XO: a fragment on the roof; Scooty Streak: the sticker the
  lead blurred by hand on 2026-12-02 comes back readable) or framing moved 0.9–2 % (Burgman Street, better cut-out
  with both mirrors but the lights need re-placing; Jupiter; Swift). Each photo's `cutout` field in the manifest says
  which. `process.py` gained `--model` (BiRefNet variants only) and `--out` (a staging folder for before/after checks).

## 2026-12-08 — My Vehicles: "Add vehicle" v2, one vehicle search, owner photos on private R2 (founder)

Founder (2026-12-08, screen recording): "we need to get more images for my vehicles so people can add it and also we
need to improve the ui of add vehicles in my vehicles"; "give the users an option so that they can add their own image
and then we get the cutout out of it". Approved: "New add-vehicle flow" and "Own photo upload" (design
`docs/superpowers/specs/2026-12-08-my-vehicles-add-and-photos-design.md` § 1, § 3 upload/storage, § 4 bay). Declined: a
staff photo shoot. Not decided: the cut-out engine (Q-VPH-1).

- **Two screens instead of three:** FIND (one search over make + model, popular tiles, "Add it yourself") and CONFIRM
  (picture, year chips per model, fuel only when needed, optional details and photo, "Park in bay"). Type, make and
  body are inferred from the catalogue model; asked only on the "Add it yourself" path. Full-height sheet on phones,
  760 px dialog on desktop. The year stays required (Q-VPH-3 default). Q-GAR-ADDPRESET holds: nothing is preset (the
  scope chips only filter; a single catalogue fuel is the catalogue's fact, not a guess).
- **`GET /v1/vehicles/index`:** the whole active catalogue in one cached public answer (≈ 42 KB gzip, ETag), searched in
  the browser (`packages/shared/src/vehicle-index.ts`, prepared texts: ~4 ms per keystroke over 997 models). Chosen
  over make → model round trips (the cause of the cramped two-combobox UI) and over a server search per keystroke.
  Browser demo: a generated list of the 270 popular and photographed models (`content/vehicle-index-demo.json`,
  dynamic import in demo builds only).
- **160 px thumbnails** of the reviewed photos (`public/vehicles/<slug>-160.webp`, ≈ 3.7 KB each; `process.py` now
  writes them too) for rows and tiles; models without a photo show the body drawing in muted ink.
- **Owner photos on Cloudflare R2, private (Q-VPH-2 answered "R2", partly supersedes "R2 stays Ustaad-only" and the
  2026-12-08 product-photo entry's "garage files stay on Supabase" for this new kind only):** bucket
  `R2_BUCKET_VEHICLE_PHOTOS` (default `mechdost-vehicle-photos`), never public, no custom domain; files reached only
  through the API's 10-minute signed links after a rights check. Why: Supabase's free 1 GB is shared by the whole site;
  R2 has 10 GB free and no egress fee. Without R2 keys (dev, tests) the API falls back to the private Supabase bucket
  with a warning. Same SigV4 signer, no SDK, no new dependency.
- **Pipeline:** the phone redraws the photo (no EXIF/GPS, ≤ 1600 px); the API sniffs, refuses HEIC/GIF/SVG/other,
  re-encodes WebP 1280 + 320 (all metadata gone), 8 MB cap, 10 uploads/account/day and 3/vehicle/day. One live photo
  per vehicle (partial unique index), replacing deletes the old files after the commit.
- **Cut-out:** a `CutoutProvider` interface with the no-op provider (`VEHICLE_CUTOUT_PROVIDER=off`); every photo is
  `framed` until an engine exists; statuses `pending_cutout | cutout | cutout_failed` and the normalise/quality-gate code
  are ready, so an engine plugs in without UI changes. No paid API call is made. No admin switch for the engine until
  there is a real choice behind it ("invent no toggles").
- **Bay:** ladder own cut-out → own framed photo → catalogue photo → drawing, overridable per vehicle in the **Vehicle
  picture** sheet (`vehicles.picture_source`, compare-and-set on the vehicle's version). The framed photo is a pinned
  card on the same 16:10 canvas, floor line and contact shadow. Owner only: workshops never see it (Q-VPH-7 default).
- **Admin:** My Garage → Owner photos (`garage:review`), hide with a reason code, audited, owner told in the bell;
  switch `garage.own_photos_enabled` (default on).
- **Cost if wrong:** R2 storage ≈ 0.4 MB per photo (2,000 photos ≈ 0.8 GB of the 10 GB free); the index answer is one
  ~42 KB download per add-sheet open (cached 5 minutes + browser cache).

## 2026-12-09 — Owner vehicle photos: hide block, erasure and retention, query scrub (independent security review)

Independent security review of the My Vehicles owner-photo branch (no blockers); all items fixed on the branch.

- **A hidden photo blocks a new upload for that vehicle:** 409 `VEHICLE_PHOTO_HIDDEN` ("A photo of this vehicle was
  removed by MechDost. You can add a new one later.", en + hi) until staff choose **Allow a new photo** (Admin → My
  Garage → Owner photos, Hidden; compare-and-set, audited, event `hide_cleared`) or `garage.own_photo_hidden_block_days`
  (admin setting, default **30**, 0 = no block) have passed since the hide. Checked before any image work and again
  inside the save transaction. Why: before, hiding only removed one photo and the owner could upload the same picture
  again at once. Cost if wrong: an owner whose photo was hidden by mistake waits until staff allow it.
- **After a hide the picture choice falls back:** a vehicle set to "My photo" goes back to `auto` (version bumped), so
  it never points at a photo that no longer shows.
- **Erasure and retention:** deleting a vehicle now also erases photos staff hid; confirming an account deletion marks
  every photo of the person `deleted`; an hourly worker sweep (`apps/api/src/photos/vehicle-photo-purge.ts`) deletes
  the files of `deleted` photos still stored (after a 60-minute grace for the deleting request; this is also the orphan
  sweep for failed deletes) and the files of **hidden photos 90 days after the hide** (`VEHICLE_PHOTO_HIDDEN_RETENTION_DAYS`;
  the evidence period for a complaint), records `files_purged_at` once with an event and an audit row, and reads each
  photo's bucket from its media row (R2 or the private Supabase fallback). The row and its events stay.
- **Search analytics never carry a phone number or a plate:** the whole no-result query is dropped when it has 5 or
  more digits in total or matches an Indian plate pattern (`looksPersonal`); the server event schema refuses the same
  with a `.refine` whatever a client sends.
- **Hardening:** upload rate limits fail closed; the picture queue is capped (2 running + 8 waiting per instance, then
  503 `PHOTOS_BUSY` with `Retry-After: 10`); migration 0156 adds the CHECKs on existing tables NOT VALID then VALIDATE and
  bounds the lock wait with `SET LOCAL lock_timeout`; the search field shows one focus ring (on its frame).

## 2026-12-08 — Egress pass 3: shared cache for public API answers, website refresh on writes, bot report (founder, items 1–3)

Founder approved items 1–3 (Supabase free egress, 5 GB/month, counted as pooler bytes returned to the API; the API serves
~2,000 requests an hour even at 4–6 AM, mostly the website re-rendering pages for crawlers). Built (spec 16 "Public
response cache" has the endpoint, TTL and invalidation tables):

- **API response cache** for public anonymous GETs (catalogue listing, product, categories, segments, search suggest,
  recommendations, content and policies, site layout / search destinations / motion, company, roadside city, workshops,
  network access mode) in the server's own Redis through `srh` with the existing REST client (never the Upstash
  service), TTL 60–300 s per endpoint, keyed by policy + path + the handler's own query parameters (locale, city, PIN …).
  Never with an `Authorization` header; only 200 JSON, not `private`/`no-store`, ≤ 512 KB, stored gzip.
- **Invalidation by tag version counters**, awaited before a write's answer leaves; every mutating route (webhooks
  included) is classified in `WRITE_RULES` and a test fails on any unclassified route; the worker clears `catalogue`
  after stock-hold, unpaid-order and pause sweeps. CLI imports and `db:prices:import` (run off the server) are bounded by
  the 120 s TTL. Checkout prices are computed live (`quoteInternal`, POST, never cached).
- **Fallback:** Redis error or > 250 ms → in-process copy (≤ 30 s) for 15 s; a request never fails because of the cache;
  lost bumps replayed. Byte budget per process `PUBLIC_CACHE_REDIS_MB` (default 8 after review) because Redis is 64 MB `noeviction`
  and holds the rate-limit counters. Switch `PUBLIC_CACHE=off`.
- **Website:** the API's writes now also refresh the website tags `catalogue` (`{ expire: 0 }`: never a stale price),
  `workshops`, `roadside-city`, `ustaad-access` through the existing signed `/api/revalidate` (batched 500 ms); catalogue
  listing and workshop page website cache 30 → 60 s. Server-side only, JS budgets unchanged.
- **Caddy:** the JSON access log already existed (2026-11-24; `docker compose logs caddy` shows only Caddy's own
  messages, which is why it looked like "errors only"). Rotation raised to 32 MiB + 20 gzip-rolled files (~110 MiB, 30
  days) so a week or more is kept. New `deploy/bot-report.sh` (copied by every deploy) summarises by user-agent family
  and path, never IPs. A **ready-to-enable** `block_scrapers` snippet (403 for the robots.txt-listed AI/SEO crawlers;
  Googlebot/Bingbot excluded; search engines and link previews never listed) and a commented page rate-limit snippet
  (needs a Caddy build with `caddy-ratelimit`: a new dependency, so not built) are documented in
  `docs/runbooks/traffic.md` for the founder to switch on after a day of data (Q-BOTS-1).
- **Rejected:** a direct TCP Redis client (new dependency; `srh` + the existing client is ~1 ms on the private network);
  caching signed-in answers (personalisation and role leaks); `volatile-lru` on Redis (would let cache pressure evict
  rate-limit counters); blocking now (no data yet).
- **Cost:** after a CLI import, prices can show the old value up to 120 s (as before with the website cache); about
  12 MB of Redis per API process at most.

## 2026-12-08 — Egress pass 3: independent review fixes (no blockers; fixed before ship)

- **Quote accept and refund decisions move stock** (accept → placeOrder → reserveStock; refunds restore stock) but
  were classified "no tags": now `catalogue`. A mechanical **stock guard** in `public-cache-rules.test.ts` follows every
  function that writes `shopInventory`, transitively, to the route handlers and fails when such a route does not clear
  `catalogue`.
- **Lost bumps:** while any bump is pending, a process neither serves from nor stores into Redis; pending bumps are
  replayed before the next Redis read and every 5 s in the worker; every API and worker process bumps every tag once
  at start (covers a slot stopped by a blue/green switch). Residual bound written in spec 16: stale for at most the TTL
  only if a writer dies during a Redis outage and no process starts after it.
- **Refresh secret off Caddy:** the API calls the website at `WEB_INTERNAL_URL` (`http://web-internal:3000`, a compose
  alias of both website slots), not through `https://mechdost.com`; Caddy's log deletes `X-Revalidate-Secret` in any
  case. The secret was written to the access log before this: **rotate `REVALIDATE_SECRET` after the deploy**.
- **Redis memory:** a second Redis with `allkeys-lru` was rejected (it needs a second `srh`, 160 MB, on a 1.9 GB server).
  Instead: budget 8 MB per process (was 12) counting ~100 B Redis overhead per key, and no stores while Redis
  `used_memory` > 40 MB (INFO through a constant EVAL script, read at most every 15 s). Workshop coordinates rounded to 3
  decimals (~110 m) in the key and the handler.
- **Smaller fixes:** a request joins an in-flight run only under the same tag versions; an unreadable entry is a miss,
  not "Redis down"; the website ignores unknown revalidation tags in a batch (refreshes the known ones); only
  `Bearer <JWT>` bypasses the cache (a junk Authorization header gets the public answer); content, site and company
  writes no longer send a second website refresh (their routes already do), settings skip `site-layout`; TTL-only
  writers and "hits skip the per-route IP limit (the global one still counts)" documented in spec 16.

## 2026-12-09 — Sell on order: priced packs with no shop are orderable (founder)

- **Founder:** after the price sheet, 703 rows were refused as `NO_SHOP` (no Raipur shop has the pack in stock): "just
  save them and start the selling". Asked, he chose: **"Yes, orderable now; admin finds a shop"**.
- **Decided:** a pack with an admin city price (PIN override first) and **no buyable shop offer** is a "sell on order"
  offer: shown in listings, on the product page and in the cart at the admin price, with "Ships after confirmation,
  usually N–M days" (admin settings `catalogue.sell_on_order_days_min/max`, default 2–4; en + hi). **A real shop offer
  always wins** (today's behaviour); `catalogue.sell_on_order_enabled` (default **on**, city value else global) switches
  the whole thing off: packs go back to "price on request", the price import refuses `NO_SHOP` again.
- **Price import / admin price screen:** one code path (`setAdminPrice`). `NO_SHOP` is no longer a refusal while the
  switch is on; `MRP_MISSING`, `BAD_PRICE`, `MRP_EXCEEDED` and "never below a shop that exists" are unchanged. The result says
  `sellOnOrder`; the CLI report marks such rows and counts them. Audited (`price.set`), idempotent (unchanged = no write).
  Sell on order is **derived** (admin price and no buyable offer), not a stored flag, so the Admin → Catalogue → Sell on
  order list (`GET /v1/admin/prices/sell-on-order`) never goes stale when a shop starts stocking the pack.
- **Orders:** `quoteInternal` prices such a line live from the admin price; all of a checkout's sell-on-order lines form
  **one** extra sub-order created unassigned (`suggested_shop_id` null) with `orders.sell_on_order` and
  `order_items.sell_on_order` (migration 0153). **No stock is reserved or decremented**; delivery charge = the city's
  `partners.default_shipping_paise`; free-delivery threshold as for any group; GST split as intra-state (the city's state)
  until a shop is chosen. COD and online work as today; invoice numbers stay gapless at finalisation.
- **Routing:** the order enters the normal admin queue (tagged "Sell on order", filter). Ranked shops are those covering
  the PIN, approved, not busy (paused/suspended never offered), never one that already declined; **suggested** first =
  the shop lists the item's brand or category; admin may still pick any other (admin pick). Reservation moving is skipped.
  One active assignment, `version` CAS, timer, decline, give-up: unchanged.
- **Shop price:** the accepting shop enters what it wants per unit (`POST /shop/offers/{id}/accept` body `prices`); only
  people with `payouts:read` may; it must be above zero and **not above the customer's unit price**
  (`SHOP_PRICE_REQUIRED`, `SHOP_PRICE_ABOVE_CUSTOMER`; nothing changes on refusal). It is stored in `order_items.shop_unit_paise`
  (a give-up clears it). Nothing is committed to stock.
- **No shop can supply it:** admin rejects with the existing reason codes + customer message; the existing automatic
  full refund (online) applies; `sell_on_order_rejected_no_shop` records it.
- **Analytics (spec 12):** `product_viewed` (slug, offerKind shop | on_order | none), `add_to_cart.offerKind`,
  `sell_on_order_routed`, `sell_on_order_rejected_no_shop`.
- **Defaults taken, queued as Q-SOO-1..7** (`docs/questions-for-user.md`): shop price above the customer price is
  refused (admin reroutes); one sub-order for all such lines; city default delivery charge; intra-state GST; no mechanic
  price on them; a real offer with too little stock stays "insufficient stock"; COD allowed.
- Plan: `docs/superpowers/plans/2026-12-09-sell-on-order.md`. Tests: `packages/db/test/sell-on-order-*.test.ts`.

### Amendments after the independent review (2026-12-09, same day)

- **Shelf stock at accept:** if the accepting shop has an _active_ `shop_inventory` row for the SKU by then (it listed the
  pack after the order was placed), accept takes the units off that shelf with the normal conditional hold and commit
  (`reserveStock` then `commitReservation`, never below 0). Not enough free stock: the shelf is left alone, the accept
  stands, and the SKU is written to the audit entry (`shelfNotDecremented`). A shop with no shelf row changes nothing.
- **Payout cap = net collected:** the shop's price per unit may not exceed the line's _net_ collected: unit price times
  qty, less the line's coupon share (`order_items.line_discount_paise`) and its share of the order's Coins discount
  (spread over the lines by what each collected after its coupon, largest remainder), per unit rounded down. Error
  `SHOP_PRICE_ABOVE_NET` (409; `SHOP_PRICE_ABOVE_CUSTOMER` stays for a price above the plain unit price). The shop's offer
  shows that net cap as "at most {amount}" (`items[].unitPaise` of an unpriced sell-on-order offer). Rejecting a part
  refunds that sub-order's own total, which is already net of its coupon and Coins share, so nothing is refunded twice.
- **Cart:** `availability()` treats a sell-on-order pack (switch on for the city, city price at or below MRP, no shop
  with free stock) as available up to `CART_MAX_QTY`, status `ok`; with the switch off it is `unavailable`.
- **Priced first (founder, same day: "show all those products that have pricing listed from the sheet above, first the
  existing scramble"):** on the default, category and segment listings a product with any buyable offer (a shop's or a
  sell-on-order one) comes before every product without a price; inside each group the existing IST-day mixed order is
  unchanged (the mix key already ranks "has a price" first and the on-order offer counts as a price, so this needed no
  query change, only the tests). Explicit sorts (price, newest) keep their behaviour; search relevance keeps relevance and
  ties prefer priced products (existing in-stock boost).
- **Rules written down:** (a) a grouped sell-on-order sub-order has no `suggested_shop_id`; admin picks, and ranked
  suggestions exist only when one shop carries the brand or category of every item, so a mixed basket often has none.
  (b) No mechanic price, bulk quote or other negotiated price on these lines; the customer copy says so (cart note). (c)
  GST assumes intra-state supply (CGST + SGST of the city's state) until a shop is chosen; a shop in another state would need
  the split redone at invoice finalisation, which is not built (Q-SOO-4). (d) A shop user
  without `payouts:read` sees "Only the shop owner can set the price on this order" instead of the price form.
  (e) **Turning `catalogue.sell_on_order_enabled` off only affects new listings, carts and checkouts; orders already
  placed (and offers already routed) keep flowing through route, accept, pack and deliver, because the flag lives on the
  order, not on the setting.**

## 2026-12-09 - Mechanic self-serve application fixed: optional note, rate limit on accepted tries only (live bug)

- **Bug:** no mechanic could apply. `partner_applications_details_for_others` (migration 0038/0105) required `details`
  for every kind except seller and delivery_agent; the mechanic form's note is optional by design, the repo wrote
  `details: note ?? null`, so every note-less submit was a 23514 (500). The one-a-day limit `MECHANIC_APPLY_PER_USER`
  was counted before the insert, so each retry was then a 429.
- **Fix:** migration `0151_mechanic_note_optional` lets kind `mechanic` leave `details` null (drop and re-add the CHECK
  as NOT VALID, then VALIDATE; the new rule is wider, so no row can fail). A failed submit credits its try back
  (`rateLimiter.credit`); an accepted application still blocks a repeat (429 / `APPLICATION_OPEN`).
- **Web:** the form maps `RATE_LIMITED` (with `Retry-After`: minutes or hours), `APPLICATION_OPEN`,
  `PINCODE_NOT_SERVED`, `VERIFICATION_REQUIRED`, `VALIDATION` to their own en + hi messages instead of one generic text.
- **Rule (bug class "optional in the form, NOT NULL or CHECK in the database"):** every public application path has a
  DB-backed test that inserts with only its required answers and the full option matrix
  (`packages/db/test/mechanic-application-submit.test.ts`, `application-minimal-input.test.ts`). A new optional form
  field or a new CHECK needs both. The workshop (`garage` kind) application has no writer yet (Q111): its future
  endpoint must send `details` or extend the same CHECK in its migration.
- The two 400s in the live log could not be reproduced: the web payload (every vehicle x work pair, radius, years 0 and
  60, note empty or present) always parses with the API schema (`apps/web/test/mechanic-apply.test.ts`); PIN not served
  is 422, not 400.

## 2026-12-09 - Worker sweeps never pass an unchecked row field on, and each row is its own try

Live 2026-12-08/09: `assignment_expiry_failed` and `pause_resume_failed` with postgres.js `UNDEFINED_VALUE`. The pause sweep had no per-row
try, so one bad row stopped every shop behind it (a paused shop would not resume); the assignment sweep already isolated rows. Both now
check the row field (id, version) before the next query, report the failing row id (or its column names when the id is missing; never
personal data) and carry on; the next run reads the row again. `resumeEndedPauses(db, now, onError)` keeps returning the count.

## 2026-12-09 — Staff access window: 7 days idle (sliding), 30 days absolute (founder)

- **Founder, 2026-12-09:** "keep it like atleast 7 days if the session goes stale and if the website gets loaded again and
  again then we can let it stay". Replaces the fixed 12 h staff session (`STAFF_SESSION_MAX_AGE_SECONDS`, removed).
- **Rule:** a two-step staff session (`staff_2fa` claim) opens staff access while the person keeps using the site, ends
  after `staff.session_idle_days` (default **7**, admin 1 to 14) without activity, and never later than
  `staff.session_max_days` (default **30**, admin 1 to 90) after the staff sign-in (Firebase `auth_time`); the cap is never
  shorter than the idle time. Both are global admin settings (spec 08, hard rule 8). **Q-STAFF-SESS-1:** the 30-day cap
  is my default; the founder may change it in Admin, Settings.
- **Where it lives (no migration):** the device-list row every staff sign-in already has (`user_sessions`, the `mds` claim;
  staff sign-in already refuses to issue a token without it). Activity = `last_active_at`, refreshed at most hourly on the
  session-cache-miss path, so no new table, no new per-request query and no extra database egress beyond one settings
  read per cache miss of a staff session. Rejected: re-minting the custom token on activity (a second token path and a
  longer-lived credential in the client, no server-side record), a `staff_sessions` table (duplicates `user_sessions`).
- **Safety properties:** server-side only, nothing trusted from the client; an ended window is not revived by browsing
  (the activity refresh is skipped once ended, only a new staff sign-in with a phone code opens a new window); a staff
  token with no device row keeps the old 12 h limit (fails closed); revocation is unchanged and does not wait for the
  window (role removal, password change, sign-out everywhere and suspension end it within the 60 s session cache, at
  once on the instance that made the change). Resumed sessions still never carry `staff_2fa`.
- **Audit:** start = `auth.staff_signed_in` (existing); end = `auth.staff_session_expired` (entity `user_session`,
  `after.reason`), written once per session by the first request that sees the end. The sign-in stays (customer access);
  the screen shows "Sign in again for staff access" as before.
- **Residual:** "activity" is any signed-in request on that device session (the hourly refresh), not only admin pages;
  an unattended open admin tab that polls would keep the window open (the 30-day cap bounds it).

## 2026-12-09 — Staff access window: security review fixes, and no step-up (founder)

- **Stored end (migration 0152):** the end of a staff window is written to `user_sessions.staff_ended_at` / `staff_ended_reason`
  the first time it is seen, atomically with its audit row (`with ended as (update ... where staff_ended_at is null returning)
insert into audit_log ... on conflict do nothing`); a partial unique index on `audit_log (entity_id) where action =
'auth.staff_session_expired'` makes the single audit row a database guarantee. Raising `staff.session_idle_days` or
  `staff.session_max_days` afterwards therefore cannot revive an ended window; staff grants are refused while it is set.
  Residual: a window that lapsed and was never seen by a request is evaluated against the settings at its next use.
- **Setting changes** apply within the ~60 s session-cache period (per instance) for windows not yet stored.
- **Resume pinned:** `resumeSession` refreshes `last_active_at` on the same row but never clears the stored end, so an old
  `staff_2fa` token cannot be reactivated by a resume (test in `apps/api/test/staff-session.test.ts`); resumed tokens still never carry `staff_2fa`.
- **Founder: no step-up** for high-risk staff actions (no extra phone code for money, exports or role changes); the window
  above is the whole rule. Not built.

## 2026-12-09 - Cart: quantity stops at stock, and no line is ever hidden (live bug, founder's phone)

Evidence: header badge 13, `/cart` "Your cart is empty". The cart held one line, 13 of a battery pack, while the only
shop holding it had 2. Two causes. (a) `addCartLine`/`setCartLine` (`packages/db/src/repo/cart.ts`) only knew the 99
limit, never stock. (b) `useApiCartPricing` (`apps/web/src/lib/use-cart-pricing.ts`) dropped every quote line with a null
price (issue `insufficient_stock` or `unavailable`) and `CartView` showed the empty state when nothing was left, while the
badge (`CartPill`) summed the raw local quantities.

Rulings:

- **Server cap.** An add or set keeps at most what one shop can deliver now (approved, GST-registered, not busy, active,
  unblocked stock; `on_hand - reserved`, any PIN) and at most 99. The answer carries `capped` with entries of
  `{ sku, code: 'QTY_CAPPED', available }`. A pack nobody offers is still kept (shown as unavailable) so the customer can
  see and remove it.
- **Every line comes back with a status.** `GET /v1/me/cart` and every write return per line `status`: `ok`,
  `qty_reduced` (quantity above stock, `available` N) or `unavailable` (no offer, `available` 0). Nothing is dropped
  silently. Old lines above stock are reported, not rewritten, so a read never changes the cart.
- **Cart page.** Every quote line is listed. A line the quote could not price shows "Only N available" with "Reduce to
  N", or "No longer available. Remove it to continue." with Remove. Checkout is blocked (aria-disabled button and a
  note) until none is left. "Empty" shows only when the cart has no lines. Badge and page use one function
  (`cartUnitCount`, `lib/cart-count.ts`); the page marks its total as `data-cart-units`.
- **Product page.** When the server caps an add, `cart-sync` fires `mechdost:cart-capped`; the add-to-cart button says
  "Only N available. We kept what is in stock." (`catalogue.qtyCapped`, en + hi). The browser cart then follows the
  server answer on the same sync (existing adopt step), so the badge drops to the real quantity.
- **Checkout** already re-checks per PIN (quote `insufficient_stock`, `CHECKOUT_UNAVAILABLE` on order, reservation by
  conditional decrement); a test now pins it (13 asked, 2 held). No per-order maximum exists beyond 99.
- The cart cap is PIN-agnostic on purpose (the cart has no PIN); the PIN-specific check stays at the quote.

Self-heal for carts already above stock: the next sync adopts the server cart; the cart page shows the line as "Only N
available" with one tap to reduce. Nothing needs a data fix.

## 2026-12-09 - Audit "why is this happening in prod": 500 class closed, workshop form honest, refunds on rate limits

Founder: "audit for more such errors mate like why is this happening in prod" (after the mechanic application 500).
Static audit of every mutating route found one class: an optional value zod accepts hits a NOT NULL or CHECK (500), or a
form never reaches the server. Decisions:

- **Workshop (garage) application in real mode (Q111 stays open).** The form wrote to the browser demo store, so people saw
  "received" and staff got nothing. With `NEXT_PUBLIC_AUTH_MODE=firebase` the page now shows a hand-off to MechDost
  support: WhatsApp (drafted message) and a call, en + hi, click ids `partner_application_garage_whatsapp` / `_call`. The
  number comes from `lib/site.ts` (`site.supportPhoneE164`), the one place the contact facts live until the admin
  settings table holds them (no support-phone setting exists yet; hard rule 8 follow-up). The demo form stays for demos.
  The real `POST` for workshops is still to build (spec 07, Q111).
- **Rate limits refund failed attempts.** New `rateLimitRefunding` (middleware) and `enforceRateRefundable` (in handler)
  in `apps/api/src/middleware/rate-limit.ts`: a 4xx or 5xx answer gives the unit back. Applied to Ustaad join, posts,
  stories, comments, reports, media; seller phone, fleet phone, trade/fleet per account, delivery agent per user and per
  email, guest ticket per phone, service-request and roadside create, mechanic apply. **Kept as they were (a failure must
  count):** sign-in, OTP and password attempts, guest-code lookups (`ACCESS_PER_CODE`), invite redemption, every per-IP
  limit on public forms (`APPLY_PER_IP`, `FLEET_PER_IP`, guest create per IP: they bound bot traffic that fails Turnstile),
  and the global per-user and per-IP API limits.
- **Leaving the Mechanic Network under a timed restriction** (was a 500, CHECK `restricted_until` null unless restricted):
  leaving is allowed (a member may always withdraw, DPDP); `restricted_until` is cleared on leave and written into the
  `left` event (`restricted_until`), and a rejoin restores `restricted` with the same end date (or `active` once it has
  passed). Leaving never shortens a sanction (spec 23, security review 2026-11-26 rule kept).
- **Support form** no longer offers "Account deletion" (it has its own route): `supportFormKinds()` in shared.
- **Database input errors are 422, not 500.** `apps/api/src/errors.ts` maps Postgres 23514, 23502, 23503, 22003, 22021,
  22008 to 422 `INVALID_INPUT` with a generic message (no constraint names) and still logs `unmapped_db_input_error` and
  reports to Sentry, because each one is a missing validation.
- **Central input guards.** `VersionInt` (1 to 2147483647) for every client-sent `version`; a NUL character in a JSON
  body or `%00` in the URL is a 422 at the edge (skips routes with their own body limit, never buffers an unbounded body);
  garage ISO dates must exist (`2026-02-31` refused).
- **Web messages:** checkout contact name max 80 (as the API); checkout shows rate-limited / invalid-details / PIN-not-served
  messages; the delivery agent form shows PHONE_NOT_VERIFIED, ALREADY_AGENT and bad-field messages (en + hi).
- **New gates:** `apps/api/test/minimal-body-sweep.test.ts` (every mutating OpenAPI route, minimal body from the schema,
  anonymous + customer + super admin, never 500), `form-options-match-api.test.ts` (web option lists vs API enums),
  `version-cap.test.ts`, `reject-nul.test.ts`, `rate-limit-refund.test.ts`.

## 2026-12-09 - Open Chhattisgarh: every Chhattisgarh PIN can order, services and roadside open where help is near

Founder, 2026-12-09: "we need to keep the mechdost open to all pincodes man so we can start the sales". Scope: "All of
Chhattisgarh". Fulfilment: "just allow the orders first , the admin can then handle it". Services: "we can make it open
for cg aswell but they can only request a service if there is a workshop nearby right and for roadside if theres mechanics
nearby". Until now only 27 Raipur PIN codes worked; every other PIN got `PINCODE_NOT_SERVED` / `PINCODE_NOT_SERVICEABLE`.

- **Data.** All 274 Chhattisgarh PIN codes (not the 800 to 1,000 estimated: the India Post directory has 4,082 post offices
  in 274 PINs and 28 districts) seeded by `pnpm db:seed:cg-pincodes` from `packages/db/seed/cg-pincodes.json`. Source:
  All India Pincode Directory, Department of Posts, data.gov.in, Government Open Data License - India (GODL-India)
  (`docs/research/cg-pincodes.md`). Add-only and idempotent: a PIN already listed (the 27 local ones, any admin edit) is
  never touched. Area name = the district in English and Hindi (28 district names translated by hand; post-office names
  have no Hindi source and would be Latin script on `/hi`, which the Hindi gate forbids). Centroid = median of the PIN's
  post-office coordinates (one PIN uses the district's).
- **Model (migration 0154; 0153 is the unmerged "sell on order" branch).** `pincodes.served_mode` (`local` | `remote`) and
  `pincodes.fulfilment_city_id`; CHECK: a remote row has `city_id` NULL and a fulfilment city. Because `city_id` is NULL,
  every city-joined path (shop coverage lists, partner applications, the admin PIN list, bulk quotes, COD requests, the
  PIN waitlist) refuses a remote PIN exactly as it refuses an unknown one: the blast radius is the paths that opt in
  (`remote-delivery.ts`, `remote-nearby.ts`). A future city claims a PIN by setting `city_id` and `served_mode = 'local'`.
  `orders.remote_delivery` snapshots the mode on each order (never changes).
- **Orders.** Checkout and quote accept a remote PIN: the line's offer is the best shop of the fulfilment city (price,
  stock, distance to the PIN centre; `shop_pincodes` coverage ignored). Delivery charge = admin
  `checkout.remote_shipping_paise` (default 4,000 = the partner default shipping; Q-CG-1), window =
  `checkout.remote_delivery_days_min/max` (3 to 6; shown in en and hi). COD for these PINs is OFF
  (`checkout.remote_cod_enabled`, default false; Q-CG-2), enforced in `placeOrder` through the existing COD reason
  `pincode`. The order is created as usual (stock reserved, online payment first). It lands in the admin queue tagged
  "Outside delivery area"; routing ranks every approved shop of the order's city (not only those covering the PIN) and
  admin picks one, or rejects with `unserviceable_address` and a message; a paid order then gets its full refund request
  through the existing `requestRefundForClosedOrder` path. Delivery mode is always `shop` (never a delivery agent); the
  shop ships by courier with AWB (existing `COURIER_DETAILS` hand-over) and the customer's delivery code still closes it.
- **Switches (admin settings).** `orders.remote_pincodes_enabled` (default ON, founder), `service.remote_pincodes_enabled`,
  `roadside.remote_pincodes_enabled`. Off = the PIN is refused as before this change (tested).
- **Services.** A request from a remote PIN needs a bookable, verified workshop within the existing search radius (15 km,
  PostGIS on the PIN centre) that serves the vehicle type; the request's city is that workshop's. Otherwise
  `SERVICE_NO_WORKSHOP_NEARBY` ("No workshop near you yet", call or WhatsApp support) and nothing is stored.
- **Roadside.** From a remote PIN: an opted-in responder whose own radius covers the pin (same eligibility as dispatch),
  the pin within 30 km of the PIN centre (abuse guard), the responder city's settings (enabled, hours, vehicle types,
  advance) apply and its PIN list does not. Otherwise `RSA_NO_RESPONDER_NEARBY`. Availability returns the same reason.
- **Outside Chhattisgarh:** "We deliver across Chhattisgarh only for now" (`GET /v1/geo/pincode/{pin}` answers 200 with
  `delivery.promise = unavailable, reason = outside_state`); bulk quotes, COD requests and partner applications stay
  Raipur-only (a remote PIN is refused there as before).
- **UI.** The address form note (also used by checkout) says local, "Delivery by courier, usually N to M days" or the
  Chhattisgarh-only line; the checkout summary repeats the courier window; the admin orders queue tags and filters
  "Outside delivery area". There is no header PIN picker yet; the promise lives where a PIN is typed.
- **Analytics (spec 12).** Client `pin_checked {mode, reason?}`, `service_unavailable_nearby {kind}`; server `purchase`
  carries `remote`.

## 2026-12-09 - Not tracking stock yet: bulk-listed offers carry 9999 on hand

Founder: "we wont maintain stocks as of yet, we can just enable infinite selling"; shop price "same as the sheet's website
price". New tool `pnpm db:shop:bulk-list` lists every priced SKU of the price sheet as an active offer of one shop
(`saveShopOffer` as staff: MRP rule, audit, compare-and-set) with `on_hand = 9999` (practical infinity; the API ceiling
is 100,000). Stock integrity rules are unchanged: reserve and decrement still run, `reserved` is never touched, the CHECKs
hold; 9999 simply never runs out in practice. A shop that later tracks stock sets real counts in its portal. `saveShopOffer`
gained `goLive?: boolean` (default true, as before) so the tool does not flip the shop's status by itself; `--go-live` asks
for the normal one-time pending -> approved check. Cost if wrong: an item can be oversold beyond real stock; the shop
declines or the order is rerouted by the normal flow. Runbook: `docs/runbooks/shop-bulk-list.md`.

### 2026-12-09 - Open Chhattisgarh: courier orders never get free delivery (founder)

Founder, answering the free-delivery question: "No, always charge ₹40 courier". The city, shop and PIN free-delivery thresholds
are not applied to a courier order; `checkout.remote_shipping_paise` (default ₹40) always applies, also to sell-on-order lines
of a courier PIN. Local PINs are unchanged. Q-CG-6 closed. Also in this change: saved addresses in a courier PIN are
deliverable (courier window shown) while the orders switch is on; migration 0154 sits at journal idx 148 after 0153 (sell on
order), the partial index is plain `CREATE INDEX` because the migrator runs all pending migrations in one transaction
(apply at a quiet time; the index is empty at creation).

## 2026-12-09 - MRP-exempt bulk packs (founder; legal-metrology adviser to confirm)

Founder: "u can list those 45 items with their prices if we have filled the price just maybe try to search for the mrp on the
web and even if u dont get the mrp just list them". Research found no MRP for any of the 45: all are Gulf bulk packs (50 / 54 /
55 / 210 L drums, 180 kg grease kegs).

Legal note (from secondary sources, **not legal advice; a legal-metrology adviser should confirm before launch**): the Legal
Metrology (Packaged Commodities) Rules 2011, rule 26, exempts packages over 25 kg / 25 L and industrial or institutional
packs from the MRP declaration; such packs should state "Not for Retail Sale". Rule 6(1)(e) and 6(10) otherwise require the
MRP to be shown online.

Decision: a per-pack flag `product_variants.mrp_exempt_bulk` (default false) with a reason code `mrp_exempt_reason`
(`BULK_INSTITUTIONAL`, hard rule 16), migration **0155**.

- CHECKs: the flag is allowed only when the pack is `ml` or `g` and `net_qty >= 25000` (25 L / 25 kg); the flag and the reason
  come together.
- Set by staff with `products:publish` in Admin, Catalogue, Sizes (button shown only for a bulk-sized pack), audited
  (`variant.mrp_exempt_set` / `_cleared`, before and after). An exempt pack's net quantity cannot be cleared or shrunk
  (`MRP_EXEMPT_NEEDS_BULK_PACK`).
- Rules: an exempt pack **may have no MRP**. Offers (`saveShopOffer`), price requests, admin prices (`setAdminPrice`), the
  price-sheet import and the bulk-list tool accept it with a price above zero (integer paise). If it does have an MRP, that
  MRP is still a ceiling. **Every non-exempt pack still needs an MRP and a price at or below it** (`MRP_MISSING`,
  `PRICE_ABOVE_MRP`, `MRP_EXCEEDED` unchanged).
- Sale: `BUYABLE_OFFER`, the sell-on-order select, cart sellability and the checkout quote accept `(mrp is not null or
mrp_exempt_bulk)`. The offer carries `mrpPaise: null, mrpExempt: true`; no struck-through MRP, no "% off", no savings
  (the order line snapshots `order_items.mrp_paise = null` and `order_items.mrp_exempt_bulk = true`).
- Words: product page, card and size picker say "Bulk pack · MRP not applicable · Not for retail sale" (hi: "बल्क पैक · एमआरपी
  लागू नहीं · खुदरा बिक्री के लिए नहीं"); the order receipt prints the same after the item.
- Not changed: bulk quote requests (spec 19) still skip packs without an MRP; the "Missing MRP" admin list no longer counts
  an exempt pack.
- One-off data step: `pnpm db:mrp-exempt:mark` (dry run by default, `--apply --yes`, add-only, audited, refuses a pack under
  25 L / 25 kg). Runbook `docs/runbooks/mrp-exempt-bulk.md`.
  Cost if wrong: if the adviser says the exemption does not hold for online retail to consumers, clear the flag in Admin (the
  packs then drop out of sale until an MRP is set); no order data is lost.

## 2026-12-09 - WhatsApp list said only "Matching products:" (amends 2026-12-07 "cut-off answer with found products is the product list")

Founder, screenshot, 20:57 IST: "just tell me how i can get hp lubricants" got a list whose body was only "Matching products:".
Worker log: presearch ok, `assistant_answer` model `claude-haiku-5-5`, `outcome: truncated`, tools `[]`, 2,909 ms.

- **Root cause.** `ASSISTANT_MAX_TOKENS` was 400 (`engine.ts`). Haiku 5.5 thinks by default (adaptive, even at effort
  `low`) and thinking tokens count against `max_tokens`, so the ceiling ran out before any answer text
  (`stop_reason: max_tokens`, no text block). The 2026-12-07 rule then sent the product list under a fixed heading.
- **Fix 1, ceiling.** 1,200 (English), 1,500 (Hinglish), 2,400 (Hindi). It is a cap, not a charge: a two-sentence answer
  still bills about 100 output tokens; the per-call meter, the daily rupee cap and the spend guard are unchanged.
- **Fix 2, never a bare label.** A cut-off reply with found products now carries a sentence from the brand, category and
  count (`productListBody`); the text of a cut reply with a whole sentence is kept as before. `buildWhatsAppReply` also
  replaces an empty or heading-only body with the generic sentence (list and one-product button alike).
- Copy in `assistant.srv_wa_list_body_*` (en, hi, Hinglish). `srv_wa_list_section` stays only as the list's section title.
- Tests: `assistant-truncated.test.ts`, `whatsapp-autoreply.test.ts` (cut off with no text, en / hi / Hinglish; cut off
  after a sentence), `assistant-length.test.ts`.

### Amendment 2026-12-09 (later): WhatsApp product replies are cards (founder, screenshot of "HP HP Racer Synth 10W-30")

"maybe if that would not be such a bland reply, we need to keep the replies attractive so that the user would click and
like give them a lil preview as well".

- A tapped list row, and a single product answer, now send a **card**: `cta_url` with a photo header (text header when no
  photo), name (brand never doubled), spec and pack line, price with the MRP struck through and the saving (integer
  paise, shown from 1 %), delivery and payment notes, a friendly line, button "View & order". Text in
  `assistant.srv_wa_card_*` (en, hi, Hinglish); emoji: one check mark and one truck.
- List rows: title cut at a word, description "price · pack · grade"; section named by the category.
- **Photo as JPEG.** Meta header images must be JPEG or PNG, the stored copies are WebP: new public route
  `/v1/product-photos-jpeg/{id}/{width}` (approved only) and env `PUBLIC_API_URL` (optional; unset = text header).
  Deploy: set `PUBLIC_API_URL=https://api.mechdost.com` on the API and worker; this is the one change that needs the
  founder's server env.
- Not verified against Meta here (no real message sent): first live send is the check that Meta accepts the image link;
  a rejected send is logged as `whatsapp_ai_send_failed` and a person answers.

## 2026-12-09 — My Vehicles shelf: generic, brand-free pictures instead of product photos (founder)

Founder, 2026-12-09: "in the image of engine oil, batteries, tyres that you have we need it to be like a generic image
but realistic and it shouldnt show any brand bc that would be like free promotion for that brand"; then: "those images
look good but maybe u can improve the background and not make it look so dull and like we can use all of them and just
show them randomly ykwim like rotate amongst them".

- Supersedes the shelf part of the 2026-12-06 entry (real catalogue photos). The shelf no longer calls
  `GET /v1/catalogue/products` (also saves API and database egress); the cards still open the same filtered listing.
- 18 photorealistic, brand-free workshop scenes (oil, battery, tyre for 2W, 3W, 4W; two variants each: dark glossy floor,
  warm orange rim light, navy garage), generated with Higgsfield (Qwen Image 3) on 2026-12-09 from the founder's account,
  commercial-use. Founder, same day: the first set (cut out on a CSS gradient) "read as hand painted", so the scene is
  baked into the picture and shown whole in a rounded square (no crop, no CSS backdrop, no text over it).
- Each card shows a random variant of its type per page view (server renders variant 1, switch after mount: no
  hydration mismatch, fixed frame, no layout shift).
- Alt text per part in en and hi, never a brand. Prompts and processing: `docs/runbooks/shelf-images.md`.
- No new colours or fonts (existing tokens). Removed: `lib/garage/shelf-photos.ts`, `g-shelf-photo.tsx`, the old test.

## 2026-12-09 — Vehicle photos: all 38 candidates approved, cut out on the founder's PC, 28 ship (builder, branch `worktree-agent-ac648cd4766c931d2`; not pushed)

Founder, 2026-12-09, on the review sheet: "u can use them all and also get a proper cutout for them". Earlier (2026-12-08)
he allowed the processing on his PC: "u can run it on my machine mate". Both recorded here; Q-GAR-PHOTO-2 is answered.

- **Approved and promoted:** all 38 candidates (`approvedAt` 2026-12-09, `process.py promote`). Plate boxes were set after
  looking at every original (RE Compact front and rear, Wagon R, Ertiga, Dzire, Eeco, Seltos, Scorpio, Altroz, Innova,
  Ape Xtra, Super Splendor, and the web address placard on the Brezza bumper). The Punch driver is hidden with
  `interiorFill`.
- **Processing:** `process.py process --model birefnet-general-lite` on the founder's PC, 2 ONNX threads, one image at a
  time, venv and model in the session scratchpad (both deleted afterwards). The full `birefnet-general` was not tried:
  the GitHub release asset ran at 10-25 kB/s on this line (5 h for the lite file, 11 h for the full one). The same MIT
  lite weights are on Hugging Face `onnx-community/BiRefNet_lite-ONNX` (`onnx/model.onnx`, 224,005,088 bytes) at about
  1 MB/s; placed as `birefnet-general-lite.onnx` in `U2NET_HOME`, rembg uses it unchanged (runbook).
- **QA by eye at 1280 px on dark and light, all 38 looked at: 28 ship, 10 do not.** Held back, each with a `gaps` row:
  Pulsar 150 (helmet and tarp stay in the cut), RTR 180 (grass strands in both wheels), Ntorq 125 (neighbouring scooter
  fused), Meteor 350, Dominar 400 and Super Splendor (vehicle cut by the photo's own edge), R15 V4 (show placard and
  paddock stand stay in, rear missing), Ape City (front wheel hidden by a towel), Ertiga (neighbouring car fused to the
  roof), Activa 6G (clean cut, but the body is the 3G-5G of 2015-2019 and no catalogue 6G year matches: not mapped).
- **Model years.** `content/vehicle-photos.ts` gained `years: [from, to|null]` on a `PhotoSpec` and `photoFor` takes the
  vehicle's `year`: an older or newer generation shows only for the model years its body matches; another year, or no
  year saved, keeps the drawing (never a guess). 17 of the 28 are year-limited (Wagon R 2010-2019, Baleno 2015-2022,
  Dzire 2020-2024, Celerio 2014-2021, i20 2014-2020, Seltos 2019-2023, Amaze 2018-2024, Altroz 2020-2024, Innova
  2005-2016, Scorpio 2014-2022, RTR 160 2007-2011, S1 Pro 2021-2023, Alto K10 2022-, Bolero 2020-, Brezza 2022-, Sonet
  2024-, Bullet 350 2023-). Test: `vehicle-photos.test.ts`.
- **Light and check-point positions** for the 28 were placed on 10 % grid sheets and are approximations: the lead
  checks them in the bay in a real browser (tyre, battery, oil, papers points; headlight beams).
- **Licence rule kept:** Commons free licences only, author, licence and page from the API, edited CC BY-SA files
  shared under the same licence (credits page), plates blurred. Ape Xtra carries a third party's logo on the door
  (incidental); Eeco carries the owner's roof rack with planks.
- **Coverage:** 58 of 997 catalogue models have a photo (was 30); 54 of the 266 popular models (was 26): 2W 18 of 89,
  3W 3 of 10, 4W 33 of 167.
- Open for the founder: Q-GAR-PHOTO-3 (Activa body-year choice).

## 2026-12-09 — Add vehicle v2 ships; owner photos ship switched off (founder approved the screenshots)

Founder 2026-12-09: "ok these look good and also make sure it covers all the models of the vehicles that were listed".

- **Coverage:** a DB test serves the index from the seeded catalogue tables (`listVehicleIndex`, what `GET
/v1/vehicles/index` answers) and checks that every active model (997 seed models, 77 makes) is found by "make model"
  in the top 10, by its name, and by each of its 1,920 seed aliases; a model and alias an admin adds are found at once
  (`packages/db/test/vehicle-catalogue.test.ts`); the shared test checks the same over the seed file.
- **Owner photos ship off:** `garage.own_photos_enabled` defaults to **false** until the founder creates the private R2
  bucket `mechdost-vehicle-photos`; with it off the add sheet has no "Add your photo" and the bay no "Vehicle picture".
  The API no longer falls back to the shared Supabase photo bucket in production (development only); without R2 keys
  owner photos are unavailable.
- **Migration renumbered 0156** (`0156_vehicle_owner_photos`) at the merge with `integrate/2026-12-08` (0151–0153 taken,
  0154–0155 reserved).

## 2026-12-10 - Delete the test accounts and their data (`pnpm db:delete-test-accounts`)

Founder, 2026-12-10: "yes remove all the test accounts" and "and their data aswell". The purge
(`db:purge:test-transactions`, decision 2026-12-02) never deletes users; this CLI does, for exactly the same selection
(`testUserSelect`: QA test-phone range + `ustaad_preview_testers`, no `--include-user`).

- Rows are found by walking `pg_constraint` from `users` (not a hand-kept table list), so a table added later is
  covered or reported; owned rows (cascade / NOT NULL / `OWNED_COLUMNS`) go, nullable actor links on kept rows are set
  to null with the old values in the backup, NOT NULL RESTRICT links that are not owned block apply
  (`--also-delete table.column` is the explicit, per-link override). A user who still owns a transaction is refused
  ("run the purge first").
- Safety: dry run by default; `--apply --yes --backup-dir <outside the repo>`; `--max` (default and ceiling 20); the
  founder's phone (`OPS_ALERT_WHATSAPP_TO`, `PROTECTED_ACCOUNT_PHONES`) and name are refused; tester-list members
  outside the QA range with a staff role are refused; append-only triggers disabled/enabled in the same transaction
  with an assertion; dangling-reference re-check; one `audit_log` row `accounts.test_deleted`.
- `audit_log` and analytics events stay (append-only, pseudonymous). Storage objects only with `--media`, Firebase Auth
  users only with `--firebase` (outward actions, each its own flag); a failed step can be re-run from `_plan.json`.
- Runbook `docs/runbooks/delete-test-accounts.md`.

### 2026-12-10 correction - ownership by explicit allow-list, actor links only nulled

The first live dry run of `db:delete-test-accounts` planned to delete about 2,100 product photos and 2,070 media rows
(about 6,300 storage objects) because staff imports recorded the QA admin as uploader/creator. Corrected rule: a link
from `users` is ownership only when the column is on `OWNED_COLUMNS`; child rows are deleted only for tables on
`DELETABLE_CHILDREN`; `media_objects` only for `vehicle_paper`. Every other link is an actor link: nullable ones are set
to null (old values in the backup), NOT NULL ones block apply with sample rows (moderation history, delivery-agent
invites, agreement versions ...). `trade_accounts` + events are the account's own record and are deleted by this tool.
Tests: a catalogue photo uploaded by a test admin survives (row, media row, storage list), the account's own post,
media and trade account go, moderation history is reported and kept.

## 2026-12-10 - No tick on the wishlist heart, and no orange focus on text fields (founder)

Founder, angry: "when i click on the wishlist heart why the fuck does it show a right tick over that , i never told u to
do that fix it asap" and "the orange highlight thing thats there on the input boxes please remove it from everywhere i
absolutely hate it so check the whole site and audit it and fix it".

- **Heart:** `wishlist-heart.tsx` no longer uses `save-tick`; pressing only fills the heart. The 4A switch
  `ui.save_tick_animation` is now **default off** (`MOTION_DEFAULT_OFF`, `DEFAULT_MOTION_SWITCHES` in
  `packages/shared/src/motion-switches.ts`; setting default false). It remains only as an opt-in for the text Save
  buttons in the account (profile, details). Supersedes the 2026-12-04 4A pick for the heart. Recommendation open: delete
  `save-tick.tsx` altogether if the founder never wants it.
- **Fields:** the orange ring was the one global `html :focus-visible` rule (3 px `--color-focus`). Text-entry controls now
  take a neutral 2 px `--color-focus-field` ring (ink on light, light ink on dark, offset 0). WCAG 2.2 AA is kept: the
  ring is always visible, 3:1 or better on field and page in both themes. Buttons, links, tabs, cards and check/radio
  labels keep the orange ring (the founder spoke of input boxes only; queued as a question). Per-field orange Tailwind
  classes removed; gates: `field-focus-neutral.test.ts`, `tokens.test.ts` (new pairs), the UI audit rule `c-focus`
  (field ring 2 px / offset 0 / `--color-focus-field`). New token `--color-focus-field` in `packages/ui/src/tokens.css`.

## 2026-12-10 - Audit A/B fixes (builder)

- A-H1 coupons: the checkout's automatic-offer lookup (no code) is no longer counted against the coupon guess limits, the per-IP guess limit is 300/h (was 60, shops and carrier NAT share IPs), and a busy/offline check keeps the applied coupon and shows the rate message.
- A-H2 online checkout: payOnline returns reason api with the code for any non-5xx refusal (quote or place), shown through checkoutErrorKey (new messages for too many lines and a busy cart, en+hi); only 5xx and network failures say "online payment unavailable".
- A-H3 saved addresses: city, state and serviceable come from the PIN row (pincodes.city_id/state_id), not the address columns frozen at save time; the open-Chhattisgarh courier fallback already covered remote PINs and now local PINs that gained a live city also show serviceable.
- B-H4/A-H4 public forms: the per-IP limit of seller applications, fleet enquiries and the guest support form is now rateLimitRefunding; validation and server errors give the unit back, a failed Turnstile (400 TURNSTILE_FAILED) still counts, and the per-phone limits are unchanged.
- B-H5/U3 worker sweeps: autoCloseResolvedTickets, notifyServedWaitlist, queueQuoteExpiringEmails and releaseUstaadWhatsAppHolds isolate each row (try/catch) and report the row id through an onRowError hook the worker logs; a failing Ustaad hold is pushed 10 min forward so the loop moves on. Tested for the ticket sweep only.
- B-H1 pending shops: an hourly worker sweep (sweepPendingShops) re-checks the go-live gates for every pending shop, and staff with partners:approve can POST /admin/shops/{shopId}/activate (version CAS, city scope, audited by shop.went_live). The gates are never skipped: an unready shop answers 409 NOT_READY_TO_GO_LIVE. The admin console button is not built yet (API only).

## 2026-12-10 - Text fields show no focus highlight at all

Founder: "just remove the highlighter on the input box completely man". Text fields (input, textarea, select, combobox,
searchbox, textbox) now draw no outline on focus (`outline: none`; the caret marks the field). The founder was told it
fails WCAG 2.2 2.4.7 (focus visible) for keyboard users and chose it anyway; buttons, links, tabs and cards keep the
orange ring. The state audit's c-focus rule now flags any outline on a focused text field. Supersedes the same day's
neutral 2 px field ring.

## 2026-12-10 - No per-shop stock for now: `inventory.track_stock` admin switch, off by default (founder)

Founder (2026-12-09): "make it so like we wont really ask for stocks of any shops , the stocks per shop is a no go for now so we will only ask for the products they sell and enable the selling okay?" Interpretation he accepted: shops only say WHICH products they sell (and their price);
nothing runs out, nothing is reserved or deducted; a shop that cannot supply declines as today and admin reroutes or
refunds. Builds on "Not tracking stock yet" (2026-12-09, `on_hand = 9999`) and the cart stock cap (2026-12-09).

- **Switch.** Global admin setting `inventory.track_stock` (Admin > Settings > Orders; registry default **off**, global only).
  Off: an active, unblocked listing of an approved, GST-registered, not-busy shop is buyable whatever `on_hand` says
  (`BUYABLE_OFFER`, catalogue offers incl. the courier branch, cart `availability()` caps at `CART_MAX_QTY`, checkout
  quote, bulk-quote costs, routing ranking). Checkout reserves nothing; routing moves no holds; accept commits nothing and
  sell-on-order takes nothing from the shelf; the 60 s hold-expiry sweep simply has no new holds. On: today's behaviour,
  unchanged (reserve at checkout, hold on route, commit on accept, release on decline/cancel).
- **Hard rule 3 amended.** "Stock via conditional decrement + CHECK" now applies **when stock tracking is on**. The columns
  (`on_hand`, `reserved`), the CHECKs (`reserved >= 0`, `on_hand >= reserved`) and the reservation tables stay, so no
  migration and no data is lost; with the switch off nothing writes them except staff/shop edits and the 9999 default.
- **Mixed state is safe.** The switch is read inside each transaction. An order placed with tracking on keeps its active
  holds: accept commits the ones at the accepting shop (units leave the shelf), releases holds at other shops, decline /
  cancel / expiry release as before. An order placed with tracking off has no holds; if tracking is turned on before
  accept, accept holds and commits from that shop's shelf or is refused (`STOCK_NOT_HELD`) for admin to reroute.
- **Listings.** A new listing without a count gets `on_hand = 9999` while off (0 while on), so turning tracking on later does
  not show every listing sold out. Price requests (`POST /shop-onboarding/<built-in function id>/price-requests`) take `onHand` as optional.
  `GET /shops/<built-in function id>/inventory`, `/admin/shops/<built-in function id>/inventory` and `/shop/me` return `trackStock`.
- **UI when off.** Shop portal "Your prices", onboarding price board, "Sell another product", the stock CSV (no stock column;
  the file's stock cells are ignored), and the admin shop offers panel show no stock, reserved or quantity field. The stock
  stepper is replaced by "Pause this product / Sell it again" (`active` on/off). Copy in `partnerShop.pause_*`,
  `shopTier2.csv*NoStock`, `portal.shops_api_newWaitingNoStock` (English + Hindi).
- **Tooling.** `db:shop:bulk-list --on-hand` is ignored while the switch is off. Test databases track stock unless
  `createTestDb({ stockDefaults: true })` (the integrity suites assert reserve / commit / decrement); the new suite
  `packages/db/test/no-stock-mode.test.ts` runs both modes.
- **Cost if wrong.** A shop can take an order it cannot fill; it declines (or the order times out) and admin reroutes or
  refunds, as already ruled for 9999 stock. Cart quantities up to 99 are never refused for stock.
- B-H2 approval lists picked products: approving a seller application creates shop offers for the picked products that have an admin city price (saveShopOffer as staff, goLive false, price = the admin city price, stock 0, one savepoint per row, rule failures skipped); products without an admin price are left for the shop. Admin setting `partners.list_picked_products_on_approval` (default on, partners category).
- B-H3 order SLA alerts: worker sweep every 15 min (queueOrderSlaAlerts) writes a bell notice `staff.order_sla_breach` (permission orders:route, city-scoped, push by the person's preference) for orders still confirmed, packed or out_for_delivery past admin limits `orders.sla_confirmed_hours` 4, `orders.sla_packed_hours` 24, `orders.sla_out_for_delivery_hours` 48. Measured in wall-clock hours since the order entered that status (latest order_events row), not IST business hours (simple, predictable; revisit if night alerts annoy). One notice per order and stage, each order isolated in a savepoint. No WhatsApp/email: the ops-alert channel is built around system-health monitor codes, so it is not used here (bell only).
- M1 shop and admin order screens: KNOWN_ERRORS in apps/web order-views.ts now maps every code the shop order, routing and offer routes return (STOCK_NOT_HELD, AGENT_DELIVERY, COURIER_DETAILS, DECLINE_REASON, REJECT_REASON, REJECT_MESSAGE, OVERRIDE_REASON, SHOP_PRICE__, NOT_READY_TO_GO_LIVE, STOCK_BELOW_RESERVED, STALE_OFFER, LISTING_BLOCKED, PRICE_INVALID, STOCK_INVALID, MRP_MISSING, PRICE_NEEDS_APPROVAL, ALREADY_LISTED) to a portal.api_err__ string in English and Hindi.
- U2 Ustaad join and mechanic application: the form offered 15 specialities but the API takes at most 12. Now one shared constant `USTAAD_MAX_SPECIALITIES` (12, packages/shared/src/ustaad/codes.ts) feeds the join DTO, the mechanic application DTO and both forms: once 12 are ticked the rest are disabled, a status line shows "n of 12 chosen", and a 13th (e.g. a restored draft) is a field error, not a generic 422/400. Cap kept at 12 per spec 23 § 4a-ter (the API side was already there).
- Zero-total online order (audit A-M1): an online total under ₹1 (coupon plus free delivery, or Coins) is refused at place time with 422 `ONLINE_TOTAL_TOO_LOW` (ONLINE_MIN_TOTAL_PAISE = 100) before the order group, stock holds or a payment row exist, so `payments_amount_positive` is never hit. Chosen over a no-payment 'paid by discount' order because that needs a new payment status, capture path and invoice rule across spec 03/05; COD for the same cart is governed by the existing minimum-order and cap rules. The checkout shows err_online_total_low (en, hi). Revisit with a paid-by-discount path if free orders become a product wish.
- B-H1 admin button: pending shops show **Activate now** in the admin shops list card and in the shop's Standing panel (`ActivateShopButton`, POST /admin/shops/{id}/activate with the shop version). A not-ready shop stays pending and the screen says what is missing (agreement if required, a product on sale at an approved price, a served PIN) in English and Hindi; a stale version reloads the shop. Replaces "admin console button not built yet" in the 2026-12-10 B-H1 entry.
- Audit mediums fixed 2026-12-10: (B-M6) isDuplicateGstin ignores rejected applications like gstinHeldElsewhere; (B-M3) expireUnpaidOnlineOrders takes an onRowError hook and the worker logs the failing group id and error; (B-M7) an invite whose delivery area cannot be built (COVERAGE) shows a PIN message on the form; (A-M6) the wishlist count, the 100 cap and the version only count products the customer can see; (B-M2) the admin routing queue carries deliveryMode and the order card hides the code-less delivery override for agent-delivered orders (the job override stays the only path).
- A-M2 garage AI output ceilings raised for Hindi (paper_read 1200, summary 2000, ask 1500, reword and photo 750, voice 1200; estimate unchanged): Devanagari costs about 2.5x the tokens, thinking counts against the cap and a max_tokens stop is a hard failure. Caps, not spend (AI is off in production); the daily cost reservation now reserves the larger ceilings. Not done: a retry with a larger cap on a truncated reply. A-M4 COD place: PAYMENT_METHOD_UNAVAILABLE now shows the cash-on-delivery-not-available text; the cap and minimum details of COD_NOT_ALLOWED are still not shown (the client wrapper drops details).
- U-M nightly level job: ustaadMembersForLevelJob pages by id (limit, afterId) and the worker loops all pages; before, the same 500 most recently active members were checked every night and the rest never.

## 2026-12-10 - Staff WhatsApp alerts and one-tap Approve / Route (founder; builder branch `worktree-agent-a946ca7c29dac108e`; not pushed)

Founder: "basically approval alerts, and new order to route etc etc ykwim ... and also can we let the admin just do the approvals
from whatsapp itself like we give him approve button and view button and also like in the approval message it would be a proper
message where the admin can see everything". Picked: partner applications, new order to route, shop declined / timed out.
Recipients "all the staffs/admin". Meta: "Yes, submit straight away" (the lead submits). Also: "shop messages must be editable in
Admin -> Notifications".

- Three UTILITY templates (en + hi), audience `staff_alert`: `staff_application_new`, `staff_order_to_route`, `staff_order_back`.
  Each has a quick-reply button (Approve / Route to suggested shop) and a View link to the admin page. Sent through the outbox via
  `queueWhatsApp` from `queueStaffNotice` (bell kinds `staff.new_application`, `staff.order_needs_routing`, `staff.shop_declined`,
  `staff.shop_timed_out`, `staff.shop_gave_up`). Event switch, Meta approval per language and budget gates all still apply; the
  events start OFF until staff switch them on after Meta approves.
- Recipients: active staff holding `partners:approve` (applications) or `orders:route` (orders) in the city (all-city grants, or
  the matching city manager), with a verified phone and their own switch on (`users.staff_wa_alerts`, default on; Admin ->
  My account). Language = their own. Dedupe key per (event, entity, version, person).
- The alert carries no GST number (encrypted at rest), no full phone (last four digits), no address; applications show kind, name,
  place, GST status, what they offer, time. Document count is not shown: applications have no documents today.
- Security model of the button (spec 13 "Actions from WhatsApp"): payload `v1.<action>.<entity>.<version>.<shop|->.<nonce>.<exp>.<mac>`
  (uuids packed to 22 chars, about 105 characters), HMAC-SHA256 with the new env secret `WA_ACTION_SECRET`, first 16 bytes,
  constant-time compare, 24 h expiry. No secret = no buttons sent and every tap refused. The table `staff_whatsapp_actions` is the
  authority: one row per alert and person, claimed by one conditional UPDATE (`issued` to `used`), bound to that person's phone.
  A tap re-checks the sender (one active staff member with that verified phone), the permission and city scope now, the entity
  version and state, then calls the same `approveApplication` / `approveMechanicApplication` / `routeOrder` as the console, with
  `channel: 'whatsapp'` in audit and analytics. A spent token replays its first outcome. Unknown numbers are never answered.
  Taps per phone are limited (12 a minute, counted in the append-only `staff_whatsapp_action_events`).
- What a button will not do: a seller approval needs the PIN codes it delivers to; the button uses the city default coverage (as an
  invite does) and refuses with "Open View to finish" when that is empty, when the GST number is a duplicate, or for other
  application kinds. A route refuses when the shop is no longer eligible (paused, suspended, no stock). No money action is possible.
- Admin -> Notifications WhatsApp tab is now grouped: messages to customers, to shops and workshops, alerts to staff. Shop bell
  texts were already editable in the Messages tab and shop emails in the Emails tab; the group help says so.
- Not done: the View link opens the admin list (the pages do not read a code in the URL yet). Queued as Q-SWA-1.
- Migration `0157_staff_whatsapp_actions` (the lead renumbers at merge). Meta submission is pending, by the lead.

## 2026-12-10 - A mechanic's PIN code is plain input, not delivery coverage

Founder: "its still missing a lot of pincodes bro ... and arent the pincodes just for input? in the mechanics atleast?"

- Mechanic application and Mechanic Network join no longer check the delivery PIN table. Any valid Indian PIN (6 digits,
  first 1-9) is accepted as input; `pincodes.active` never blocks.
- City order (`packages/db/src/repo/mechanic-region.ts`): (a) the PIN's row city, or `fulfilment_city_id` for a remote
  PIN, active or not; (b) a Chhattisgarh PIN by prefix 490-497 with no row: the fulfilment city RPR; (c) otherwise
  `PINCODE_OUTSIDE_REGION` (422, "MechDost is in Chhattisgarh for now", en + hi).
- `ustaad_reach_cities` and `ustaad.general.all_state` stay the admin's decision, applied to the resolved city.
- Admin mechanics list and standing use LEFT JOIN with the same city fallback; a PIN with no row shows "PIN not on delivery
  list". Seller, shop and workshop applications are unchanged: their PIN still decides delivery coverage.

## 2026-12-10 - Chhattisgarh PIN list completed: 281 PINs, 7 added (founder; data builder, not pushed)

Founder: "its still missing a lot of pincodes bro" and "form refusing them and a lot of missing pincodes aswell i think".
The first load (decision 2026-12-09 "Open Chhattisgarh", 274 PINs) used a 2024 mirror filtered on state CHHATTISGARH. The 2026
India Post directory (two identical republished copies, GODL-India, 4,770 rows, 280 PINs) plus the 2023 snapshot and the live
postalpincode.in lookup give 281. Added (add-only, file stays sorted): 490004, 491002, 491443, 494220, 494551, 494662, 495002
(details and source table in docs/research/cg-pincodes.md). 494551 has no coordinates in any source: the Dantewada median is
used and `centroid` is `district` (already allowed by the file format). The file got an optional `alsoFrom` provenance
list. The directory has no other Chhattisgarh PINs, so a refused PIN that is not one of the 281 is not a real Chhattisgarh
PIN (or is a typo), and a refusal of one of the 281 is a form or database problem, not a missing row: the lead should check
the production `pincodes` table after running `pnpm db:seed:cg-pincodes`. No schema change.

## 2026-12-10 - Database connections live 6 hours (egress)

Founder: "yeah add the connection fix in the next release". pg_stat_statements since 2026-12-08 05:07 UTC: the
postgres.js pg_type read (~634 rows per new connection, 1,324 new connections in ~55 h) was half of all rows returned.
Pooled connections now live up to 6 h (`POOL_MAX_LIFETIME_SECONDS`, was 1 h); idle close stays 10 min, keep-warm pings
unchanged, `fetch_types` stays on (arrays). Expected: about 5x fewer reconnects. Verify with the same pg_stat_statements
row counts a day after the deploy.

## 2026-12-10 - Roadside jobs for individual mechanics, routed by staff (founder)

Founder: "yes build it, mechanics should get roadside jobs too". Design change the same day: "and the admin will just like
route the assistance to a mechanic or workshop , mechanics location wont really be that important, its on the mechanic
wether to accept it or not". This replaces the first brief (GPS or map pin, radius, PIN-centre fallback, setting
`roadside.mechanic_pin_centroid_ok`): none of those were built.

- **Switch.** `roadside.mechanics_enabled` (admin settings, per city, falls back to global, default OFF; en + hi labels).
  With it off roadside is exactly the workshop flow: the mechanic SQL branch is empty, no staff alert is queued, an offer to
  a mechanic is refused (`ROADSIDE_MECHANICS_OFF`).
- **Responder kinds.** A responder is a `workshop` or a `mechanic` (an approved mechanic application filed by the signed-in
  account, standing `approved`). `rsa_requests.mechanic_id` and `rsa_offers.mechanic_id` (migration 0158) sit beside the
  workshop ids; CHECKs: an offer has exactly one, a request never both and exactly one once accepted. One active offer per
  request stays the partial unique index; accept is the conditional UPDATE on the offer then the request (version CAS).
- **Routing is by staff.** The dispatch list mixes eligible workshops (today's automatic GPS and radius rule, unchanged) and
  roadside-on mechanics of the request's city, ranked: a mechanic in the request's own PIN first, then distance (a mechanic's
  distance is from the centre of their PIN area and is display only; none shown when the PIN has no centre), then accept
  rate. Staff send one offer with the city timer. The responder accepts or declines (a reason code) or the timer runs out;
  the request returns to staff to route again or cancel with the existing refund path. A responder that declined or timed
  out is not offered the same request again. Paused or suspended mechanics are never offered, and an accept re-checks
  standing, the profile switches and the city switch under a row lock.
- **Mechanic profile.** On/off, "available now", vehicle types, problem types. No location, no radius, no towing (CHECK).
  Staff can switch a mechanic's roadside off (audited, version CAS, reason); pausing the mechanic is the lasting control.
- **"Services only near a responder" (2026-12-09)** now also counts a city with at least one approved, roadside-on,
  available mechanic when the switch is on (no radius).
- **Money (defaults, queued as Q-RSA-MECH-1, -2).** A mechanic's job uses the workshop's flow unchanged: advance paid online
  to MechDost, bill lines, balance online or cash marked by the responder, cash mark alerts ops (`staff.rsa_cash`). No
  payout or commission is built or invented for roadside (workshops have none for roadside either).
- **Customer copy** never says "workshop" for a mechanic: the page and messages print the responder's name only.
- **Privacy (DPDP).** No location is stored for a mechanic. The customer's point reaches a mechanic only after they accept
  (same rule as workshops); offers show PIN, vehicle and problem type only.
- **Notifications.** New bell and push kinds `rsa.mechanic_offer` (opens `/partner/mechanic`) and `staff.rsa_needs_routing`
  (staff with `roadside:dispatch`; queued when a request needs routing or comes back, only while the switch is on). The
  approved WhatsApp template `partner_new_roadside_job` is reused for the mechanic's phone (same gate: switched on and approved);
  NO new Meta template and no staff WhatsApp template for the routing alert (queued note for the lead).
- **Not built.** Rating and photo of the mechanic on the customer page (name only; the mechanic has no roadside rating yet),
  a menu link to `/partner/mechanic` (the offer notice opens it), automatic offers to mechanics.

## 2026-12-10 - Home product range rotates and shows only products for sale (builder, not pushed)

Founder: "Browse our product range should also rotate products and also it should also show those products that are
currently available for sale". `homeRangeCards` now passes the existing `available=true` catalogue filter (already in the
`READ_POLICIES` key, so no new cache param and no new SQL rule), reads a 96 product pool, and picks 4 by a seeded shuffle
(seed = floor(now / 60 s), matching the 60 s web data cache and ISR) with one-per-brand first. Same window = same mix
(no hydration mismatch); a new window = a new mix. No client JS, no carousel; "show other products" control not built.

## 2026-12-10 - Roadside from every Chhattisgarh PIN, staff route it (founder; supersedes the 2026-12-09 roadside rule)

Founder: "and also theres too little pin codes in roadside help aswell"; he then chose "All of Chhattisgarh, admin routes":
"Any CG PIN can request. You/staff route it to a mechanic or workshop who can go; if nobody accepts, it's cancelled with an
automatic refund of the advance." This SUPERSEDES, for roadside only, the 2026-12-09 rule "for roadside if theres mechanics
nearby" (the "only where responders are nearby" check). Services keep the workshop-nearby rule.

- Admin setting `roadside.open_all_state` (per city, global fallback, **default ON**). On: any active Chhattisgarh PIN
  (local or remote) whose live city or `fulfilment_city_id` has roadside on in `rsa_city_settings` is available; `cityCode` is
  the fulfilment city and vehicle types, problem types, advance and hours come from that city, not from a workshop. Off: the
  2026-12-09 rule (a responder's radius must cover the PIN) and `roadside.remote_pincodes_enabled` apply again. Non-CG PINs or
  PINs not in our table stay `RSA_OUT_OF_AREA`; unknown CG PINs 490-497 are not in the table and stay out (nothing mapped).
  A pin more than 30 km from its PIN centre is refused (`RSA_LOCATION_OUTSIDE`).
- Dispatch is staff routing (there were never automatic offers). A request with no workshop inside its own radius is created and
  rings `staff.rsa_needs_routing` (always, not only with mechanics on); staff suggestions then include any eligible workshop of the
  city regardless of radius (the radius is relaxed only while no in-radius workshop remains, so Raipur lists are unchanged), and
  mechanics when `roadside.mechanics_enabled` is on. Decline or timeout goes back to staff; no responder = the existing staff cancel
  with message and automatic refund of the advance.
- Safety net: `roadside.unassigned_alert_minutes` (default 45): a request still `requested` that long alerts staff again (once per
  request version; worker sweep every 30 s). It never cancels. An auto-cancel time was NOT built: question Q-RSA-OPEN-1.
- Customer copy (en+hi) `roadside.statusHint_requested`: MechDost is finding a mechanic or workshop by hand, can take a while,
  advance refunded in full if nobody can reach you. No ETA.

## 2026-12-10 - Approved shops, workshops and mechanics are told: WhatsApp, bell and email (founder; builder, not pushed)

Founder, asked whether shops, workshops and mechanics get told when approved: "u can build the new meta template yes , we
would also send them email notification aswell". Before this, an approval queued only the email, and only when the applicant
gave an address (most mechanics have none, so they heard nothing). Now every approval of a seller, workshop or mechanic
application goes through one helper, `notifyApplicationDecided` (`packages/db/src/repo/partner-approval-notify.ts`), called by
`decide()` and by the invite pre-approval in `submitSellerApplication`, so the admin approve, the invite, the mechanic approve
and the staff WhatsApp Approve button (`channel: 'whatsapp'`) all send:

- WhatsApp `partner.application_approved`, Meta template `partner_application_approved` (utility, one template for the three
  kinds). Body: "Your MechDost {{1}} application {{2}} is approved. Tap below to set up and start." ({{1}} = shop / workshop /
  mechanic, one word from `staffAlertWords.kind` in the person's language; {{2}} = the PA code). A dynamic URL button
  "Open dashboard" / "डैशबोर्ड खोलें" = `https://mechdost.com/{{1}}`, suffix `partner/shop`, `partner/workshop` or `ustaad`
  (`packages/shared/src/partner-approval.ts`), carried in the payload only (`urlParam: 'dashboard'`). One template with a
  dynamic suffix rather than three static-URL templates: fewest things for Meta to review. A status update on the person's own
  application, so no promo words. Sent through `queueWhatsApp`: the event switch in Admin -> Notifications (off until staff
  switch it on, like every event), Meta's approval per language and the user's own WhatsApp switch. Dedupe key per application.
- Bell notice `partner.application_approved` for the applicant's account (the one that applied, the shop owner, or the one
  that holds the verified phone on the form), en + hi, opening the same dashboard.
- Email `application_approved` now serves all three kinds (portal and first step as phrases in the person's language, button
  "Open your dashboard" to the right home); it uses the account's language when there is one (was always English). The
  received/rejected emails no longer say "selling".
- Rejected: email only. No WhatsApp for a rejection (founder). Delivery agents keep `delivery.agent_invite` unchanged.
- Recipient phone: the account's verified phone, else the number on the application. A phone is never matched to an
  account unless it was proved by OTP.
- Meta: the new template must be submitted by the lead (`pnpm wa:templates --submit --yes` creates only the missing ones).
  Until Meta approves each language and staff switch the event on, no WhatsApp is queued; the bell and email work now.

## 2026-12-10 - Admin information architecture: two options behind a demo-only switch (proposal, nothing shipped)

Founder asked for a better organised admin and for the sub-sections of each section to be improved, shown as a live local demo. Built as
real restyles of the real admin (no feature, toggle or control invented; every section placed exactly once in each tree, unit-tested) behind
`?admin_ui=a|b|off` (localStorage `md-admin-ui`), active only when `AUTH_MODE !== 'firebase'`. Existing tokens only (no new colour, font or
radius). Proposal strings live in `admin-ia/copy.ts` (en + hi) until a choice is made, then move to the locale files. Spec 08 "Admin IA
proposal" lists the pattern. Pending: Q-ADMIN-IA-1 (pick an option). Today's grouped side bar (2026-11-24) stays the production layout until then.

## 2026-12-13 - Admin shell ships: one side tree, workspaces, parts with ?tab=, live counts (founder approval)

Founder: "i do like this admin portal ui design u can directly ship it after its done just make sure to do the checks"; earlier "for the admin
demo i like the b ... i need to go to a whole different section from the top to go to another section" and "doesnt look like a mess ... doesnt
show me too much content". Decision: Option B (revised) is THE admin. Replaced: the 7-group flat side bar (`admin-nav-groups.ts`, 2026-11-24) by
`ADMIN_TREE` (Home plus six workspaces, collapsible, counts); the Overview tiles (2026-11-25) by the Home rows; the demo switch, Option A and
the sample-queue button are gone; sub-sections are declared by each section (`useSectionParts`, `?tab=`) instead of read from the page.
Counts come from `GET /v1/admin/overview` (new `roadsideNeedDispatch`). Top workspace bar: removed on purpose. Unchanged: tokens, fonts, radii, the
API as the only authority for permissions. Built now for Orders, Partners, Notifications; the rest of the anatomy is queued in spec 08.

## 2026-12-10 - Roadside per district, not the whole state (builder, branch `worktree-agent-ad7bcee748ab17fab`; not pushed)

Founder: "we need to mainly add these cities Bhilai durg, Rajim aur Dhamtari arang and not jagdalpur, ambikapur those r too far";
chose "Pick districts in admin"; then "all the subpins under them and near them bro" and "like sub sub pins too".
Decision: with `roadside.open_all_state` on, a remote Chhattisgarh PIN is open for roadside only when its district is on in the
fulfilment city's `rsa_city_settings.open_districts` or the PIN is in `extra_pincodes` (migration 0159; typed lists on the
existing per-city roadside row, version CAS and audit as before, because the int/boolean settings registry cannot hold lists).
Defaults: Raipur (with Arang, Abhanpur), Durg (Bhilai, Durg, Patan, Dhamdha, Kumhari) and Dhamtari (Kurud, Magarlod); extra
PINs Rajim 493885 and Nawapara Rajim 493881 (Gariyaband stays off: it reaches far), Fingeshwar 493992, Sikosa 491222, Dondi
491230, Khamaria 491338 and Mahasamund 493445 (found once with a 25 km net around Bhilai, Durg, Rajim, Dhamtari and Arang,
`RSA_NET_RADIUS_KM`; not a live rule). A closed district answers `RSA_OUT_OF_AREA` ("Roadside help isn't available in your area
yet", en+hi) from availability and from request creation through one function (`rsaRemoteAreaOpen`); a request already created
is never touched, and staff suggestions work on created requests. Raipur local PINs are unchanged. District comes from
`pincodes.district` (English name from the PIN seed); `pnpm db:seed:cg-districts` fills empty ones (dry run by default, add-only).
Cache: the admin save goes through `/v1/admin/roadside/*`, already tagged `roadside`. OSM check: Nominatim answered only the
first requests and then blocked this machine (HTTP 629); not worked around; see docs/research/roadside-area-check.md. Alternatives:
a new global setting key (rejected: no list kind for strings; the existing per-city roadside row fits); all of Gariyaband on
(rejected: reaches far). Open: Q-RSA-DIST-1.

## 2026-12-10 - Card rows align: rule c-row-align and the shared `.card-rows` subgrid

Founder, with a screenshot of the home "Who are you shopping for?" cards and the trust row: "we need to do another ui consistency
review aswell bc currently this looks oddly weird and also like the headings and the contents of the cards next to each other
arent at the same level you get me right? and this is the case in multiple places so please check all".

- New P1 state-audit rule `c-row-align` (check `rowalign`, in `BASE_CHECKS`, so every audited row at 390/768/1440, light and dark):
  sibling cards in one visual row (same top within 2 px, same grid/flex parent, same tag and class) must have equal first-line tops
  (within 2 px) for title, body, price, action and foot. Exemption only `data-consistency-exempt="<reason>"`.
  `STATE_AUDIT_CHECKS=rowalign` runs only that check (fast crawl of one rule).
- Fix at the source, one pattern: `.card-rows` subgrid rows (design-system.md "Card rows align"), no truncation, text left-aligned.
- Link affordance: the whole card is the link and hovers as a card (border); no title underline on any card (the underline seen on
  "For mechanics & garages" was the group-hover title underline on the hovered card only).
- The home trust strip was hidden by the admin layout the same day (repeats other content); it still passes the rule if re-enabled.
- First crawl (demo mode, production build, 768 / 1024 / 1440 light, en + hi, ~650 audit rows): 21 failing groups. Fixed with
  `.card-rows` (or its CSS twin): home audience cards, trust strip, order route (4 stops), top workshops (demo + API), mechanics band,
  category tiles, recently viewed rows; /mechanics, /partners, /business/fleets, /business/garages (`Benefit` is now a 4-row card);
  compare header (name / size / price rows); My Garage vitals, perks and parts cards; account overview heading rows; /workshops
  promise cards. Exempt with a reason: the shop portal's active orders (different blocks per stage) and the account overview
  panels (list beside an empty state). Detection tightened after the first crawl (form-field divs and key/value rows are not
  cards; a part some card marks is never guessed on another). Final run: 1,712 rows (390 / 768 / 1024 / 1440, light + dark,
  en + hi), 0 findings.

## 2026-12-10 Fits every screen (founder)

Trigger: the header search dialog was cut off on the founder's laptop at 100 % browser zoom (fixed 520 px body inside a
`max-h-[calc(100dvh-120px)]` box with `overflow-hidden`; the Open button and category chips were lost). Founder: "yeah so u
gotta make the whole website responsive right". Decision: short and small windows are first-class. The state audit gets a
viewport matrix (1280x720, 1366x768, 1536x730, 1280x600, 360x640, 390x664, 1024x768, 1920x1080 on top of 390x844, 768x1024,
1440x900; `STATE_AUDIT_FIT=WxH`) and five gates in `apps/web/e2e/state-audit/fit.ts`: `f-dialog-fit`, `f-hscroll`, `f-clip`,
`f-sticky-cover` (P1) and `f-above-fold-cta` (P2). Layers follow the dialog pattern in docs/design-system.md "Fits every
screen" (`max-h-[calc(100dvh-...)]`, flex column, scroll region with `min-h-0`, never a fixed inner height). No new colours,
fonts, radii or type sizes; JS budget unchanged. Rejected: testing only the founder's one laptop size (other sizes break the
same way); `clamp()` type (the type scale is fixed).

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
- **Decision (builder):** a canonical admin-managed table `service_types` (migration 0171) replaces free-text menu keys; `saveMenu` accepts only listed keys or a line the workshop already has; existing keys are mapped where they clearly match. Public `GET /v1/service-types` (cached under tag `workshops`); staff edit with `content:publish` (site-wide; city managers cannot), versioned and audited. The sheet writes `?service=&vehicle=` into the address and the existing finder narrows to it (no new location step). Per-service pages `/workshops/services/<key>` for search. The seed estimate ranges are the demo's typical figures, editable/clearable by the admin: **Update (founder 2026-12-20, Q-SERVICES-1 closed):** "we will show cost after inspection for now": the 13 seed rows have no estimate range (migration 0171 and the seed list); the admin adds ranges later. Menu keys are reserved: workshop slug `services` is refused; the usual-price benchmark counts old keys (oil, diagnosis, ...) with their canonical key.
- Spec 06 "Service types and the services grid", spec 08, spec 12, spec 16 and `docs/design-system.md` ("Service tiles, sheet and shine") updated.

## 2026-12-20 - Service icons use the category sprite style (founder complaint)

Founder: "did u even use the same icon scheme for the workshop icons? those look so different". The services grid (Home row, Workshops grid, sheet, service page) drew lucide outline icons in a calm tinted tile, unlike every other category drawing (soft 3D squircle, white Phosphor fill glyph from `public/icons/category-icons.svg`). Ruling: service tiles are `KindTile`s of the same sprite. The admin icon names (`SERVICE_TYPE_ICONS`, stored in the DB) stay; `SERVICE_ICONS` now maps them to sprite drawings: tyre, battery, brake, oil drop (lubricant) and vehicle4w are reused; eleven Phosphor fill glyphs were added to the sprite (clipboard, inspect, snowflake, alignment, lightning, gear, hammer, sparkle, plug, gauge, wrench; MIT, same licence file; sprite `?v=3`). Colour: the service `tone` picks an existing category hue through CSS `data-tone` (slate = indigo, amber, green = emerald, blue, teal, plum = violet, rose = pink, olive = lime), so no new colour tokens. The admin Service types form shows the picked icon and tone as the same tile. Lucide is no longer imported for services. A test pins every icon name to a sprite symbol and every tone to a hue. Lesson: new UI reuses the established icon system (learnings).
