# 08 · Admin console, CMS & analytics

Status: decided · Phase 1 (core) → 3 (full analytics) · Decisions: Admin control, Analytics, Reviews

## Goal

One console (concept admin shell) where the team routes work, runs operations, controls every piece of content and configuration, and sees impressive but calm analytics.

## Areas

1. **Overview dashboard**: KPI tiles (orders today, GMV, AOV, pending routing, median time-to-accept, acceptance rate, cancellation %, refunds ₹, active service requests, open tickets, avg rating); charts: orders & GMV trend, status funnel, category mix, service categories, orders by hour, cohort/repeat rate; map: orders and workshops by pincode (MapLibre heat); leaderboards; alerts.
2. **Queues**: Needs routing · Awaiting shop (timers) · Needs rerouting · Returns to review · Refunds pending (four-eyes; built 2026-11-15 as Admin → Refunds, spec 05 "Built: refunds": waiting, overdue by `refunds.approval_sla_hours`, being sent, needs checking, closed; 2026-11-16: an unsure refund is settled by hand from "Needs checking", the Overview shows "Refunds to approve" and "Refunds to check" tiles, and a processed refund shows its credit note) · SR needs routing · Tickets · Review moderation · Product approvals · Partner applications · Deletion requests.
3. **Orders / Service requests**: lists with filters, saved views (P1), detail with timeline, route/reroute/reject, cancel, refund, notes, tags, resend notifications, print invoice/slip, manual order.
4. **Customers**: 360 (orders, bookings, vehicles, tickets, consents, events), block (incl. COD), notes; impersonate read-only (P1), merge (P1).
5. **Catalogue**: products & photos (concept editor + variants, fitment, part numbers), approval queue with diff, categories tree drag-drop, brands, attribute sets, vehicle master, HSN/GST master, media library, CSV import (concept importer UX kept), duplicate detection.
6. **Partners**: shops, workshops (concept 5-fieldset editor incl. coordinates-from-link parser and verification checklist), applications, staff links, commission overrides, payout runs, penalties, scorecards, announcements.
7. **Promotions**: coupons, automatic promos, free-shipping rules, banners linkage, usage reports.
8. **Content (complete control)**: every banner/headline/helper text/FAQ/policy string editable with preview and versioning; home sections show/hide/reorder; category tiles and icons; navigation menus; announcement bar; legal pages; en + hi side by side.
9. **Settings**: cities & pincodes (launch toggles), timeouts/windows/fees/COD caps per city, tax masters, shipping zones, couriers, payment gateways, notification templates (DLT ids) with per-event toggles, roles & permissions, staff (invite, scope, 2FA enforcement, sessions), API keys, webhooks, feature flags, maintenance mode, locales.
10. **Logs & exports**: audit log (searchable), webhook deliveries, notification log, payment log, security log; CSV exports as async jobs (concept dataset list), backups status.

## Data

`content_blocks` (key, locale, value, version, published_at), `site_sections` (order, visible), `settings` (scope city/global, key, value jsonb, version), `feature_flags`, `staff`, `roles`, `role_permissions`, `audit_log`, `export_jobs`, `metrics_daily` (rollups for charts).

## API

`/admin/*` behind RBAC; dashboard reads from `metrics_daily` + live counts; content served to the storefront via cached `GET /content?locale&city` with ISR revalidation on publish.

## UI

Concept admin shell (`05-page-admin.png`, `admin.css` tokens) with Manrope/DM Sans; Recharts; dataviz skill rules (text labels for every KPI, no colour-only meaning); dense density dial.

Side nav by role (QA 2026-11-27, SIM-B5/DC-B1): the nav lists only the sections the staff member's permissions (live
`GET /v1/me`) can open, from `apps/web/src/lib/admin-nav-permissions.ts` (a mirror of the API route guards; the API
still refuses every call). Opening another section's address shows one plain "not part of your role" panel, never a
"try again" that cannot work. While the permissions load (and in the demo) every section is listed. Unsaved settings
screens ask before an in-site link drops the edits (`useLeaveGuard`, SIM-B14).

**Hidden from everyone else (founder 2026-12-22):** to anyone who is not staff every `/admin` address is the site's
ordinary 404 (rules and table: spec 13 "The console does not exist for non-staff"). New console pages must call
`guardAdminPage()` first in the page and in `generateMetadata`, export `ADMIN_METADATA` and set their tab title with
`AdminTabTitle`. The console renders per request; shell links ask for the page on hover, focus or touch.

## Rules

Every mutation audited; four-eyes on refunds/payouts/commission above threshold; content publish creates a version and revalidates; settings changes take effect for new transactions only; staff scoped by city see only their cities.

## Analytics (admin usage)

`admin_action` events for every mutation (actor, entity, duration) feed ops analytics.

## Acceptance tests

RBAC matrix per endpoint; content publish updates storefront within revalidation; dashboard numbers reconcile with order tables; export job produces file and audit row.

## P1/P2

Saved views, version history diff, impersonation, merge customers, reports (GSTR-1 ready), outbound webhooks, theme editor (not planned), page builder (not planned).

## Demo implementation (2026-11-01)

`/admin/{overview|orders|services|quotes|applications|reviews|content|layout|settings}` (`components/portal/admin-console.tsx`): KPI tiles linking to queues, order routing, reassignment of declined service requests, bulk-quote desk (chat as MechDost + offer builder; discount vs list shown for information, price set by negotiation, Q20), partner application steps, review moderation. Data from the browser store; API + RBAC in Phase 1.

### Site customisation (demo, 2026-11-01 — user: "demo now, real later")

- **`/admin/content`**: announcement bar (2 messages) and home headline (small heading, 2 headline lines, introduction), English and Hindi side by side; empty = default text from the locale files (shown as the placeholder); character limits; reset to defaults.
- **`/admin/layout`**: reorder (↑/↓) and show/hide the 8 home sections below the hero (hero always first); category shortcuts — feature 3–6 of the 9 categories on the home page (each shows its own icon of the duotone set; the per-category emoji field was retired on 2026-12-02, decisions "No emoji as icons"; the API editor has an icon picker instead, see below).
- **`/admin/settings`**: shop acceptance time (5–120 min, default 15), bulk quote minimum (2–500 units, default 10, Q20), delivery fee (₹0–500, default ₹49) and free-delivery threshold (₹0–50,000, default ₹999). Values apply to **new** orders only: the timer is fixed into `expiresAt` when an order is offered, the fee is snapshotted on the order. Copy that mentions these numbers renders the live value (`<min>` rich-text tags + `SettingValue`).
- **Integrity (rule 3, demo form):** every value validated and clamped on read and on save; one **version per area** checked on save (a stale tab is refused, other areas are not blocked); every save/reset appended to an audit trail shown as "Recent changes" (who, what, when). Analytics: `admin_site_change {area, action, fields}`.
- **Performance (rule 6):** the home page stays a static Server Component. Section order/visibility and featured tiles are applied by a ~1 KB inline script in `<head>` (`SITE_LAYOUT_SCRIPT`, keys pattern-checked before they reach CSS) before first paint; text and numbers are tiny client islands (`components/site/site-overrides.tsx`) that render the server default first.
- Code: `apps/web/src/demo/site-config.ts` (whole config), `site-config-store.ts` (storage), `site-content.ts` (one text) and `site-settings.ts` (settings; pages import the narrow one, spec 16), `lib/site-layout.ts` (shared constants + script), `components/portal/admin-site.tsx` (editors). Tests: `test/site-config.test.ts` (validation, CAS, audit, CSS-injection guard), `e2e/admin-site.spec.ts` (content in en/hi, layout + categories, settings driving bulk minimum / delivery fee / timer copy, axe + overflow).
- **API request limits (2026-11-16, Q195):** `api.signed_in_per_minute` (60 to 5000, default 300), `api.guest_per_ip_per_minute` (60 to 5000, default 600) and `api.ssr_per_minute` (website server's trusted bucket, 600 to 60000, default 6000; 2026-12-21), `api.ip_flood_per_minute` (300 to 20000, default 3000, never below the guest limit), global only, in Admin → Settings (unit "requests per minute"; labels `portal.api_set_api_*`, en and hi). Spec 13 "Global API limits".
- **Settings API (built 2026-11-03):** one registry `packages/shared/src/settings.ts` (`OPERATIONAL_SETTINGS`: key → kind, min/max, default, nullable) is the single source of the keys, bounds and fallbacks that checkout (`CHECKOUT_SETTINGS`) and routing (`ROUTING_SETTINGS`) read. Keys: `checkout.cod_cap_paise` (₹0–1,00,000, default ₹5,000), `checkout.cod_fee_paise` (₹0–500, default ₹0), `checkout.free_delivery_min_paise` (nullable = no free delivery), `checkout.cod_reservation_minutes` (30–10,080, default 1,440), `orders.acceptance_timeout_min` (5–120, default 15, same as the demo screen), `catalogue.require_hindi_to_publish` (boolean, default off), `support.customer_messages_per_ticket_per_day` (5–100, default 20, global only; review B9), `assistant.daily_messages` (0–100,000, default 500, global only: the site-wide daily budget of AI assistant answers, 0 = off; security review 2026-11-14), `quotes.min_units` (2–500, default 10, Q20; the smallest bulk quote in units, read by `POST /v1/quotes`, spec 19), `quotes.cod_cap_paise` (₹0–10,00,000, default ₹50,000; the largest accepted bulk quote paid cash on delivery, spec 19), and the MechDost Coins rules (spec 20, 2026-11-14, global only, saving also needs `coins:rules`): `coins.value_paise` (₹1–10, default ₹1), `coins.max_redeem_bp` (0–5,000, default 1,000 = 10%), `coins.min_order_paise` (default ₹0), `coins.earn_order_bp` (0–2,000, default 0), `coins.first_order_bonus` and `coins.workshop_booking_bonus` (0–10,000 coins, default 0), `coins.workshop_reward_min_bill_paise` (default ₹500) and `coins.workshop_reward_cooldown_days` (0–365, default 30) against fake self-attested bookings, `coins.adjust_daily_cap` (default 5,000 coins per customer per IST day; adjustments are super admin only), `coins.unlock_days` (0–60, default 8), `coins.expiry_days` (30–1,095, default 180). A global value per key, optionally overridden per city (city wins).
  - `GET /v1/admin/settings?city=RPR` (`settings:read`): per key the default, the global row, the city row (each with `version`) and the value in effect. `PUT /v1/admin/settings/{key}` `{city|null, value, version|null}` and `POST /v1/admin/settings/{key}/clear` `{city, version}` (`settings:write`, super admin only today).
  - Scope: a global read or write needs an all-cities grant; a city needs a grant covering it; otherwise **404**. Writes are validated against the registry (422 `SETTING_TYPE` / `SETTING_RANGE`, unknown key 400), compare-and-set on `version` (409 `STALE_SETTING`), and audited (`setting.saved` / `setting.cleared`, before/after) in the same transaction. New values apply to new orders only (timer fixed in `expiresAt`, fees snapshotted).
  - Code: `packages/db/src/repo/settings-admin.ts`, `apps/api/src/routes/admin-settings.ts`. Tests: `packages/db/test/settings-admin.test.ts`, `apps/api/test/admin-settings.test.ts` (save/override/clear, read-only ops manager 403, city manager 404 outside their city, rate limit counted once).
  - Still to do: the demo `/admin/settings` screen switches to this API with the rest of the admin console (after Firebase sign-in); bulk-quote minimum and delivery fee join the registry when quotes and delivery fees move to the server.
- **Content API (built 2026-11-04):** registry `packages/shared/src/content.ts` (keys `announcement.orders|workshops`, `hero.eyebrow|titleLine1|titleLine2|lead`; 80 characters, the lead 280; plain-text cleaner) shared with the demo editor (`demo/site-config.ts` re-exports it). Table `content_blocks`: per key × locale a global text optionally overridden per city, each with at most one `draft` and one `published` row.
  - Public `GET /v1/content?locale=en|hi&city=RPR` → `{content: {key: text}}` with only published text (city override first; keys missing = the locale-file default, so `/hi` never falls back to English); `Cache-Control: public, max-age=60, s-maxage=300, stale-while-revalidate=600`.
  - Admin (verified staff): `GET /v1/admin/content?city=` and `PUT /v1/admin/content/{key}/{locale}` `{city|null, value, version|null}` need `content:write` (marketing, super admin; city managers for their city); `POST …/publish` `{city|null, version}` (draft version) and `POST …/unpublish` `{city|null, version}` (live version) need `content:publish` (marketing, super admin) — a city manager drafts, someone else publishes. Global text needs an all-cities grant, a city override a grant for that city (else 404). Compare-and-set everywhere (409 `STALE_CONTENT`), empty text 422 `CONTENT_EMPTY`, audit `content.draft_saved|published|unpublished` (before/after), server event `admin_content_published {key, locale, action}`.
  - **Who shows the texts on the real site (checked 2026-12-25):** `announcement.*` the strip at the top of every page (`lib/published-content.ts`, read on the server in the layout; until that day it always said the built-in text); `trust.*` and `savings.*` their own readers of the same request. `hero.*` the top picture of the home page (`home/hero.tsx`, plain text from the server with the same request, since 2026-12-26): each of the four texts for itself, the locale file's when nobody published it or the answer fails, Hindi never filled from English. A published text is shown as written; the editor's examples already carry the state's name. A long text makes the panel taller; a long word wraps.
  - **The strip:** always two lines high on phones and one from 760 px, so the header under it never moves. A text of more than 36 letters is set in sentence case instead of small capitals. A long first text (`announcement.orders`) takes both phone lines and stands alone below 1024 px, so the second text (`announcement.workshops`) is not seen there; what still does not fit ends in "…", the second text first, and screen readers get all of it. Our name in the strip shows from 760 px: on a phone the logo is right under it. A text with a date does not end by itself: empty the field and publish when the day has passed.
  - Code: `packages/db/src/repo/content.ts`, `apps/api/src/routes/content.ts`, shared scope helper `apps/api/src/routes/city-scope.ts` (also used by settings). Tests: `packages/db/test/content.test.ts`, `apps/api/test/content.test.ts`.
  - **Policy pages (built 2026-11-04):** `policy.privacy`, `policy.returns`, `policy.delivery`, `policy.service` are structured documents on the same rows (registry `packages/shared/src/policy.ts`): `{title ≤ 80, lead ≤ 280, sections ≤ 20 × {heading ≤ 80, body ≤ 2000 (blank line = new paragraph), icon? (one of `POLICY_ICON_KEYS`, 2026-12-02), emoji? (legacy, read but never shown or written)}, updatedOn YYYY-MM-DD}`. Plain text only; placeholders `{company}`, `{address}`, `{phone}` filled by plain replacement at render (official facts stay in one place); an unknown placeholder, bad date, unknown icon name (`icon`), non-emoji legacy `emoji` or empty section is 422 `POLICY_INVALID` with `details.problem`. Same draft → publish → unpublish rules and permissions as the short texts (`PUT /v1/admin/content/policy.privacy/{locale}` with the document as `value`). Public `GET /v1/content/policies/{key}?locale&city` → `{policy | null}` (null = the page shows its locale-file text; `/hi` never falls back to English), cacheable. A stored row that no longer validates is treated as missing, never rendered.
  - Storefront pages (2026-11-04): `/policies/company` (operator, registered office, GSTIN, phone/WhatsApp, complaints: acknowledged within 48 hours, resolved within one month — Consumer Protection (E-Commerce) Rules; grievance officer name follows Q15b), `/policies/privacy`, `/policies/delivery` (PIN check, GST-inclusive prices, shop confirmation, delivery code, cash on delivery, cancel until packed — admin-set amounts are "shown at checkout"), `/policies/returns`, `/policies/service-terms` (verified workshop, proposal, per-line approval, cancel until the vehicle is received, bill, pickup only where offered). Shared layout `components/ui/policy-sections.tsx`; en + hi copy in `policies.*`; all five linked from the footer's policy row; in the Hindi gate and the page audit.
  - Next: the storefront reads `GET /v1/content` (ISR, revalidate on publish) when the web switches to the API with sign-in.
- **Phase 1:** same screens on `content_blocks`, `site_sections` and per-city `settings` behind `/admin/*` RBAC with publish → revalidate; text served by the content API (no client islands). Known demo limits: changes live in one browser; FAQ, policies, menus, banners, catalogue, partners, promotions and staff/roles editors are still to build.

### Partner controls (2026-11-01)

`/admin/partners`: tabs Shops / Workshops / Mechanics (onboarded mechanic applications); per partner Pause / Suspend / Resume / Reactivate with a partner-visible reason (5–300 chars), status pill, last change and recent history. Effects (demo `apps/web/src/demo/partner-status.ts`, production `shops.status` + `partner_status_events`):

- **Paused:** excluded from routing and booking, banner in the portal, listed to customers as "not taking new bookings".
- **Suspended:** hidden from the finder and home, booking disabled, portal locked with the reason and the support number.
- **Guards:** routing, accepting, booking and reassignment are refused in the store too.

**Customer blocking (built 2026-11-03, API; console screen next).** Table `customer_blocks` (migration 0027; RLS on): `level` `cod_only` (must prepay) · `orders` (can browse and raise support requests, cannot order) · `full` (cannot sign in); `reason_code` from `CUSTOMER_BLOCK_REASONS` (`packages/shared/src/customers.ts`: cod_refused, fake_orders, payment_fraud, abusive_behaviour, policy_violation, account_security, other) + optional staff-only note (≤ 500) + optional end date; `created_by`; lifting sets `lifted_at/by/reason` (5–300 chars) with compare-and-set on `version`; rows are never deleted (history). Database rules: one active block per user and level (partial unique index), no self-blocks, complete lift fields, end after start. API: `GET /v1/admin/customers/{userId}/blocks` (`customers:read`), `POST …/blocks` and `POST /v1/admin/customers/blocks/{blockId}/lift` (`customers:block`, verified staff; today super admin only, Q65); audit rows `customer.blocked` / `customer.unblocked`. Enforcement: `full` → every signed-in request 403 `ACCOUNT_BLOCKED` (within the 60 s session cache, Q29); `orders` → `POST /v1/orders` 403 `ORDERS_BLOCKED`; `cod_only` → `COD_NOT_ALLOWED` with `reason: customer`. **Targets and scope (security review 2026-11-03):** only customers can be blocked: a user with any staff role → 403 `BLOCK_NOT_CUSTOMER` (staff access is removed by revoking roles, spec 13); shop/workshop users can get `cod_only`/`orders` but not `full` (`BLOCK_PARTNER_FULL`: suspend the partner instead). The block API requires an **all-cities** grant (`SCOPE_REQUIRED` for city-scoped holders) until customers carry a home city (Q65). **Console screen (demo, built 2026-11-03):** Admin → **Customers** (`/admin/customers`, `apps/web/src/components/portal/admin-customers.tsx`, store `apps/web/src/demo/customer-blocks.ts`, same rules as the API): customer accounts only (staff and partners never listed or blockable), masked numbers, current blocks as pills with their effect, reason, end date, who and when; Block… (level, reason code, optional end date, staff note) and Lift (reason); earlier blocks under a disclosure. Enforced in the demo: checkout refuses `orders` and — because the demo takes cash on delivery only — `cod_only` (also when the blocked number is typed in signed out), sign-in refuses `full` (told only after the right password) and a fully blocked session ends. Client event `admin_customer_block {action, level, reasonCode?}`. Tests: `apps/web/test/customer-blocks.test.ts`, `e2e/customer-blocks.spec.ts` (desktop + mobile, axe, Hindi). Not yet: automatic COD-off after N refused deliveries, `blocked_entities` (phone/device/IP/PIN), wiping a fully blocked user's live inbox.

Next (research/admin-console.md, adopted): availability vs standing, scorecards, reason codes, pause end dates (Q28). Tests: `e2e/partners-admin.spec.ts`, `packages/db/test/integrity.test.ts` "partner standing".

### Notifications and map default (2026-11-03)

User 2026-11-02: "all these options need to be with the admin too".

- **`/admin/notifications`**:
  - Status card (WhatsApp off until the Meta setup, Q50–Q63).
  - One card per WhatsApp event (`packages/shared/src/whatsapp.ts` catalogue): on/off switch, English and Hindi text side by side with a live preview (sample codes), and the same checks as the API. The checks are `bodyProblem`: no offer/discount/coupon wording in utility templates, exactly the `{{1}}…{{n}}` placeholders, ≤ 1,024 characters. Default texts come from the locale files (`notify-templates/{en,hi}.json`, read raw because `{{n}}` is Meta syntax, not ICU).
  - Compare-and-set per event, change history.
  - Monthly WhatsApp budget alert (₹, whole rupees) with this month's estimated spend.
  - Demo store: `apps/web/src/demo/notification-settings.ts`. Production: `GET|PUT /v1/admin/notifications/templates`, `GET /v1/admin/notifications/whatsapp`, `PUT /v1/admin/notifications/whatsapp/budget` (verified staff with `notifications:manage`).
- **Layout → "Workshop map: default view"**: satellite (default) or plain map, stored in `site-config` `layout.mapDefault`. A viewer's own switch on their device still wins (`savedMapMode(fallback)`). On the real site (since 2026-12-26) the workshops pages write the published value of the launch city as `data-map-default` around the map (`publishedLayout`, tag `site-layout`), and the map reads it there; nothing saved or a failed answer is satellite. The demo reads its browser store.
- **Numbers inside public texts (real site since 2026-12-26):** "within 15 minutes" (home "How it works", `/partners`) is `orders.acceptance_timeout_min`; "Need 10 or more?" (home, product page) is `quotes.min_units`. The values of the launch city (its own, else global, else default) come with `GET /v1/site/social-proof` as `acceptMinutes` and `bulkMinUnits`, only these two, and are written by the server as plain text (`components/site/published-setting.tsx`, tag `catalogue`, which every saved setting refreshes). An API without them or a failed answer leaves the number written in the text. A shop with its own acceptance time (admin shop profile) keeps it; the public sentence says the city's. The demo reads its browser store.
- **Hindi content editing** (product/workshop `_hi` fields) arrives with the catalogue admin and the `_hi` columns (decision 2026-11-02).
- **Emails tab (2026-11-15, real sign-in builds; `admin-emails-api.tsx`, loaded on demand)**: a tab bar (WhatsApp | Emails) on Admin → Notifications. The Emails tab lists every email by audience (customers, partners) with its purpose, "default text / edited / off" and an on/off switch (switching a transactional email off asks first, inline). **Edit** opens one email at a time: English | Hindi tabs, subject, heading, body and button label (prefilled with the text in effect), placeholder chips that insert at the cursor, a live preview of the real layout with sample data (sandboxed iframe), **Save text**, **Send a test to me**, **Reset to default**. Unknown placeholders, HTML and over-long text are refused locally and by the API. Audited; compare-and-set on `version`. Actions in the event: `saved | enabled | disabled | reset | test_sent`. Spec 10 has the data and API.
- **Events**: `admin_notifications_change {target, action}`, `admin_site_change {area: layout}`.
- **Tests**: `e2e/admin-notifications.spec.ts`, `test/notify-defaults.test.ts`, `apps/api/test/admin-notifications.test.ts`, `packages/db/test/notification-admin.test.ts`; the Hindi gate covers `/hi/admin/notifications` (ADMIN_SECTIONS).

### Support inbox (2026-11-03)

`/admin/support`: requests from the website and WhatsApp with deadlines, overdue flags, masked numbers, replies, internal notes and resolve/reopen (details in spec 09).

### Seller onboarding queues (2026-11-13)

- **`/admin/applications`:** seller cards show the GSTIN or enrolment number, address, location (map link), product count and the picked products (brand, name, pack, category, cheapest-pack MRP; grouped by category, first 10 then a "Show all N" toggle; productList in the detail DTO, 2026-12-09; the application stores no asked price), an "Invited" badge, and a warning when another open application has the same GSTIN. Sellers at verification get **Approve with delivery area** (the city's PIN codes all ticked; charge and days pre-filled from `partners.default_shipping_paise` and `partners.default_lead_days`). Every application is rejected with a reason code (`APPLICATION_REJECT_REASONS`).
- **`/admin/partners`:** **Invite a seller** (name, email, mobile → link; open, copy, revoke; status waiting, application received, revoked or expired), **Price requests** (shop, asked price, MRP; approve, or reject with a reason code from `PRICE_REJECT_REASONS`; needs `prices:approve`) and **Seller agreement** (publish a new version in English and Hindi; every version is kept).
- **API:** `GET /v1/admin/partner-applications`, `GET …/{code}`, `POST …/{code}/approve` (with the delivery area), `POST …/{code}/reject`; `GET|POST /v1/admin/partner-invites`, `POST …/{id}/revoke`; `GET /v1/admin/price-requests`, `POST …/{id}/decide`; `GET /v1/admin/agreements/current`, `POST /v1/admin/agreements`. All scoped to the staff member's cities; lists take `limit` and `cursor` and return `nextCursor` (invites and applications newest first, the price queue oldest first).

## Catalogue: attributes and pack sizes (2026-11-13)

Staff with `products:write` set a product's typed attributes (`PUT /v1/admin/catalogue/products/{slug}/attributes`, strict per category, versioned, audited) and each pack's net quantity (`PUT /v1/admin/catalogue/variants/{sku}/net-quantity`, audited). The attribute list per category is code (decision 2026-11-13); the values are the admin's. The editor screen comes with the admin catalogue UI (spec 21 P1).

## Order rules (2026-11-13)

Admin → Settings → **Order rules**: "Customers may cancel their own order until the shop confirms it", one switch for cash on delivery (`orders.customer_self_cancel_cod`) and one for online-paid orders (`orders.customer_self_cancel_online`). Both off by default (Q25; split 2026-11-14). The browser demo keeps one switch for both. Spec 05.

## Partner pauses end by themselves (2026-11-13, Q28)

- **End date:** a pause may carry an optional end date (`shops.paused_until`). The worker's sweep (`resumeEndedPauses`, every 60 s) resumes shops whose date has passed, with:
  - a compare-and-set on the version;
  - a history row (`paused → approved`, "The pause ended", credited to the staff member who set the pause);
  - a system audit entry `partner.pause_ended`.
- **Pauses without a date:** they stay until resumed by hand.
- **Q28 answers:** no fixed warn → pause → suspend ladder (the admin decides each time); one admin may offboard.
- Test: db `partner-pause.test.ts`.

## Admin → Catalogue screen (2026-11-14, plan 2026-11-13 admin catalogue + PIN prices, Task 5)

`/admin/catalogue` (section `catalogue` in `apps/web/src/lib/sections.ts`). Real backend only: in the browser demo it says "Catalogue editing uses the real backend: available after the switch to real sign-in" and makes no API calls (test `e2e/admin-catalogue.spec.ts`; the Hindi crawl covers `/hi/admin/catalogue`). With real sign-in the editor loads on demand (`admin-catalogue-editor.tsx`, so its code and Zod schemas stay out of other admin sections):

- **List**: every product (cursor "Show more"), filter "Missing Hindi", status and how many Hindi texts are missing.
- **Texts**: English and Hindi name, short spec, fits, description — only changed fields are sent, with the product `version` (a stale save reloads and says so).
- **Fit & specs**: vehicle types (2W/3W/4W); pack size per SKU (quantity + unit); specifications shown read-only (edited through the catalogue import for now).
- **Prices**: city code (default RPR, any city), the city price per SKU with its floor (lowest shop price) and the MRP checked before sending, then each PIN: what customers pay and why (PIN price / city price / nearest shop), best-case margin, one-click suggestions (nearest, lowest, highest shop price) and a PIN price that can be removed.
- Responses are validated with the shared schemas `@mechdost/shared/admin-catalogue`; calls go through `apps/web/src/lib/admin-api.ts` (Firebase ID token, error codes translated as `portal.cat_err_*`).

## Admin → Orders on the API (2026-11-14, Stream C2)

With real sign-in `/admin/orders` loads `admin-orders-api.tsx` on demand (other sections unchanged): routing queue, ranked shops from the API (paused, suspended, busy and already-tried shops never offered), one-click routing, reject with a reason code and customer message, cancel with a reason code, delivery override with a written reason. Details and remaining gaps: spec 04 § Real API mode.

## Real API mode (2026-11-14)

Stream D of the real-API launch (`docs/superpowers/plans/2026-11-14-real-api-launch.md`). In real sign-in builds (`AUTH_MODE === 'firebase'`) these admin sections call the API through `apps/web/src/lib/admin-api.ts`; each API screen is a separate component loaded with `next/dynamic`, so demo bundles are unchanged and demo mode works as before. Answers are validated with `@mechdost/shared/admin-config-api`, `support-api` and `partner-api`; API error codes become field messages or the shared `portal.api_common_err_*` messages (`apps/web/src/lib/api-error-key.ts`), and every list has loading, error-with-retry and empty states.

- **Notifications** (`admin-notifications-api.tsx`): see spec 10.
- **Support** (`admin-support-api.tsx`): see spec 09.
- **Settings** (`admin-site-api.tsx` `SettingsApi`): every key of the `@mechdost/shared/settings` registry with its default and range; money is typed in whole rupees and stored in paise; checked with `settingProblem` before sending; one Save sends `PUT /v1/admin/settings/{key}` (global value, compare-and-set) for the changed keys. The demo's yes/no "order rules" card is not shown: `orders.customer_self_cancel` is in the list. City overrides are API-only for now.
- **Site content** (`ContentApi`): the live text of the announcement and home headline keys per language. "Save and publish" writes the draft (`PUT /v1/admin/content/{key}/{locale}`) and publishes it; an emptied field is unpublished (the default text shows). Policy pages are not edited here yet (API supports them).
- **Customers** (`admin-customers-api.tsx`): the API has no customer search, so staff open a customer by account id, then block (level, reason never preselected, optional end day in IST and staff note) or lift with a reason; history shown. The block reason select starts empty (the demo still preselects one).
- **Partner applications, invites, price requests, seller agreement** (`admin-onboarding-api.tsx`): see spec 07 "Real API mode". Layout editor, coins and quotes are still demo-only.
- **Partners → Shops** (`admin-shops-api.tsx`, 2026-11-14): the city's shops with standing, open now/closed, PIN and
  product counts; per shop: profile (English + Hindi, GSTIN with approval rights, minutes to accept, free delivery
  from ₹, working hours), delivery PIN codes (charge, days, on/off), products (add from the live catalogue with
  price ≤ MRP, stock and on/off; edit per row), pause / suspend / reactivate with a reason code (never preselected)
  and a note, an optional pause end, history, and portal access by phone. The demo shop tab is hidden in real
  sign-in. Details: spec 07 "Shop management on the API".
- **Settings:** new key `orders.closed_shop_grace_min` (15–240 min, default 60, per city): how long after a closed
  shop opens it still has to accept an order routed to it while closed (spec 04).
- **Reviews** (`admin-reviews-api.tsx`, 2026-11-14): moderation queue on the API (Waiting / Published / Hidden; approve, hide with a reason code and staff note; compare-and-set). Details: spec 02 § Reviews.
- **Services** (`admin-services-api.tsx`) and **Partners → Workshops** (`admin-workshops-api.tsx`), Stream E: route or reject service requests; add/edit workshops (English + Hindi, hours, menu), publish / verify location, pause / suspend / reactivate with a reason, portal access by phone. The demo workshop tab is hidden in real sign-in. Details and gaps: spec 06 § Real API mode (web).
- **Service area** (`admin-pincodes-api.tsx`, under Settings; built 2026-11-14): a city's PIN codes — add, edit (centroid, English + Hindi area, free-delivery threshold), switch off with a reason code or on; `settings:read` to see, `cities:manage` to change. The seller approval form can fill in the city's active PIN codes. Details: spec 15 "PIN codes".
- **Gaps:** no customer search/list endpoint; no audit-history endpoint for the "Recent changes" cards (not shown in API mode).
- **Add product** and **Import CSV** (built 2026-11-14, plan 2026-11-14 Stream B; runbook `docs/runbooks/catalogue-import.md`): above the list. The form asks for the category first (it decides the specification fields: selects for codes, numbers for V/Ah/months), then brand, English and Hindi texts, highlights (one per line), vehicle types, the first pack (SKU, MRP in rupees, HSN, GST slab, pack size) and "Publish right away"; a new product opens in the editor. The import offers the column template, a file input, **Check file** (dry run: ready count, skipped SKUs, or a table of problems by row and column) and then **Import N products**. Strings `portal.cat_add_*` / `portal.cat_import_*` (en + hi); form logic in `apps/web/src/lib/admin-catalogue-add.ts` (unit-tested). Events: `admin_catalogue_product_added`, `admin_catalogue_import_checked`, `admin_catalogue_imported` (click), server `admin_product_created`, `admin_catalogue_imported`.

## Analytics (built 2026-11-14)

**What the page looks like since 2026-12-25: "Admin usability, stage 2", "Analytics at a glance" below.** The screens described in this section and in the Growth and Visitors sections (a card with
the dates, tabs under it, Growth's own presets) are what `ui.admin_analytics_glance` off brings back (`admin-analytics-before.tsx`). The API, the definitions and the permissions here still hold.

User (2026-11-14): "i want to be able to view them in our website for the admin" — a built-in Analytics page from our
own data (not embedded PostHog). Real sign-in builds only (`AUTH_MODE === 'firebase'`); the browser demo has no
Analytics section.

- **API** (`apps/api/src/routes/admin-analytics.ts`, repo `packages/db/src/repo/analytics.ts`, response schemas
  `@mechdost/shared/admin-analytics-api`, ranges `@mechdost/shared/analytics-range`):
  - `GET /v1/admin/analytics/dashboard?city=&from=&to=` — verified staff with `analytics:read`; `from`/`to` are IST
    calendar dates (inclusive), default the last 30 days, at most 180 days, `from` not in the future (400
    `RANGE_INVALID` / `RANGE_TOO_LONG`; unknown query parameters 400). `city` is a city code inside the caller's
    analytics scope (another city is 404); without it, every city in scope — always passed to SQL as an explicit
    city-id list (never "every row"), so the `(city_id, created_at)` indexes serve the all-cities view too. Cached per
    (cities, traffic, range) for 2 min on the instance (`TtlCache`, 200 entries; concurrent misses for one key share
    one load) and `Cache-Control: private, max-age=60`. The whole report runs in **one read-only, repeatable-read
    transaction** with `SET LOCAL statement_timeout = '10s'` (`readOnlyReport`): one pooled connection, one
    consistent snapshot, queries one after another; a timeout (Postgres 57014) answers **503 `QUERY_TIMEOUT`** and
    the page says "choose fewer days or one city".
  - `GET /v1/admin/overview` — live queue counts for the Overview: orders to route / waiting for a shop / on their
    way (`orders:read`), service requests to route (`service:read`), open support (`tickets:read`), reviews to
    moderate (`reviews:moderate`), applications (`applications:review`, all-cities grant only: applications have no
    city), price requests (`prices:approve`), and today's orders and value (`analytics:read`). Each count is limited
    to the cities of its own permission and is null without it; no permission at all → 403. Not cached (live).
- **What the dashboard shows** (all integers: counts, paise):
  - KPIs: orders, order value (GMV), average order, cash-on-delivery share (count split), cancelled and rejected
    order parts with their reason codes (labels from `order.cancelReason_*` / `rejectReason_*`), online payments not
    completed, customers / new / repeat, service requests / confirmed / completed / cancelled, shop acceptance and
    median time to accept.
  - Charts per IST day (orders, order value, service requests, visitors), the funnel, most ordered / viewed
    products, top searches with "no match", orders and bookings by PIN code (area name in Hindi on /hi), shop
    performance (offers, accepted, declined, timed out, median time to accept), workshop performance (requests,
    confirmed, completed, cancelled, median time to the first proposal).
- **Definitions** (also in the repo's header): an **order** is a checkout that became one — cash on delivery, or
  online and paid (the routing queue's rule); unpaid online checkouts are counted only as "online payments not
  completed". **GMV** = value of order parts not cancelled or rejected; **AOV** = GMV ÷ orders with a live part.
  **New customer** = first order in the selected cities is in the range; **repeat** = more than one order in those
  cities up to the range's end (other cities' orders are never read, so a city manager learns nothing about them). Shop
  acceptance = accepted ÷ (accepted + declined + timed out), over offers made in the range (same rule as the routing
  ranker). Bookings "confirmed" = an explicit list of `confirmed` and the later working states
  (`BOOKED_SERVICE_STATES`, independent of the state array's order); "completed" = paid or completed. The funnel shows
  "% of the step before" only up to 100 %; a larger visitor step (add to cart from a list without a product page)
  reads "More than the step before" instead.
- **Traffic is site-wide**: web events carry no city yet (spec 12), so visitors, visits, product views (`page_view`
  on `/shop/<slug>`), searches, the funnel's visitor steps (distinct visitor ids: product view → add to cart →
  checkout started) and top searches are computed only for staff whose analytics grant covers every city, and are
  null for city-scoped staff (the page says why). The order steps (placed → delivered) count orders, so the funnel
  never divides visitors by orders.
- **Privacy** (rule 16): no personal data in responses — ids, codes, product/shop/workshop/area names and aggregated
  search phrases; a phrase is listed only when at least three distinct visitors searched it (k-anonymity of 3), already
  scrubbed of phone numbers and emails on both ends. "No match" = the phrase finds no live product right now
  (`catalogueHasMatch`, the catalogue's own text search).
- **Indexes** (migration `0052_analytics_indexes`): `service_requests (city_id, created_at)` (replaces the
  single-column `city_id` index it leads with) and `order_assignments (offered_at)`. Everything else uses existing
  indexes: `order_groups (city_id, created_at)` → `orders (group_id, sub_no)` → `order_items (order_id)`;
  `order_groups (user_id, created_at)` for new/repeat; `events (event, occurred_at)` on the partition key (only the
  range's monthly partitions are read); `service_proposals (request_id)`; Overview counts use each queue's
  `(status, …)` index.
- **Web**: Admin → Analytics (`admin-analytics-api.tsx`, charts `analytics-charts.tsx`, helpers
  `lib/admin-analytics-view.ts`, calls `lib/admin-analytics-api.ts`), loaded with `next/dynamic` only in real
  sign-in. **One range control for the whole Overview tab** (founder 2026-12-20, decision same date): presets Today / Yesterday / 7 / 30 / 90 days, From / To (IST dates), city picker (the API's list of the caller's cities), one
  primary "Show"; loading skeleton, error with "Try again", empty state "No data yet — it appears once customers use
  the site". Charts: decision 2026-11-14 "Analytics charts in SVG". Admin → Overview with real sign-in reads
  `GET /v1/admin/overview` (`admin-overview-api.tsx`) instead of the browser demo store. Strings
  `portal.analytics_api_*` + `portal.nav_analytics` (en + hi). Click ids `admin_analytics_preset_{today|yesterday|7|30|90}`,
  `admin_analytics_apply`, `admin_analytics_retry`.
- **Tests**: `packages/db/test/analytics.test.ts` (IST bucketing at 00:30 / 23:59 IST, city filter, unpaid online
  checkouts, GMV, new/repeat, funnel, top products, k-anonymous searches with "no match", areas, shops, workshops,
  Overview scopes), `packages/shared/test/analytics-range.test.ts`, `apps/api/test/admin-analytics.test.ts`
  (401/403/verification, city scope 404, no traffic for city staff, range 400s, cache header, Overview per
  permission), `apps/api/test/ttl-cache.test.ts`, the bypass suite, `apps/web/test/admin-analytics-view.test.ts`.
- **Not yet**: quotes requested/accepted and coins (their tables are not on main); `metrics_daily` rollups (live
  queries are enough at launch volume — revisit at ~1M events/month or when the dashboard's p95 passes 1 s); traffic
  per city (needs `city_id` on web events); refunds ₹, ratings and an orders-by-hour chart from the Overview list
  above; CSV export.

## Admin → Errors (2026-11-14, decision "Monitoring")

- **Who:** verified staff with an all-cities `settings:read` grant (super admin, operations manager); a city manager gets 404, other roles 403. Real sign-in builds only (`ADMIN_SECTIONS` drops `errors` when `AUTH_MODE` is demo); the screen is `components/portal/admin-errors-api.tsx`, loaded with `next/dynamic`.
- **What:** the latest 25 unresolved Sentry issues per project — website (`mechdost-api`) and server (`mechdost-api-actual`) — for the configured environment: title (scrubbed), level, events in the last 24 h and in total, people affected, first/last seen, and "Open in Sentry". One action: Refresh. States: loading, failed (with retry), "not connected" (one next step: add the read token, monitoring runbook), "Sentry could not be reached" per project, "No unresolved problems".
- **API:** `GET /v1/admin/errors` → `{ connected, environment, fetchedAt, projects: [{ project, ok, issues }] }` (`@mechdost/shared/admin-errors-api`). The API calls `https://de.sentry.io/api/0/projects/{org}/{project}/issues/?query=is:unresolved environment:<env>&statsPeriod=24h` with the read-only `SENTRY_API_TOKEN`, keeps only whitelisted fields (no user emails, IPs, tags or event payloads), links only to `*.sentry.io`, caches 60 s per instance (15 s after a failure). The token never reaches the browser.
- **Analytics:** clicks `admin_errors_refresh`, `admin_errors_open`.
- **Tests:** `apps/api/test/admin-errors.test.ts` (roles, PII and token never in the answer, not connected, EU URL, cache, failing project).
- **Later:** a dedicated `errors:read` permission (needs the RBAC sync on production), resolve/ignore from the panel.

## Warnings to partners (2026-11-15)

- **Model:** `partner_warnings` (append-only): `issued` and `withdrawn` rows, reason code (`PARTNER_WARNING_REASONS`: missed
  offers, gave up orders, late deliveries, quality complaints, pricing issue, policy violation, other), optional note (5 to 300
  characters, required for "other"), real FKs `shop_id` / `workshop_id` (exactly one). The repository works for shops and
  workshops; **HTTP routes and screens exist for shops only** (workshops: next).
- **Admin → Partners → Shops → a shop → Warnings tab:** issue form (reason, note), the warnings in the window with a
  Withdraw action (note required; the original stays, marked withdrawn), the count, and the **pause prompt**: when live
  warnings in the window reach the threshold and the shop is still approved, a banner appears above the tabs and in the tab
  ("This shop has N warnings in the last 30 days. You may want to review its standing.") with a button to the Standing
  panel. Nothing is paused automatically.
- **Settings (Admin → Settings, global only):** `partners.warning_threshold` (default 3), `partners.warning_window_days`
  (default 30; a rolling 30 x 24 h window in UTC).
- **API:** `GET/POST /v1/admin/shops/{id}/warnings`, `POST .../warnings/{warningId}/withdraw`; read needs `partners:read`,
  issue and withdraw need `partners:approve` in the shop's city (404 elsewhere); strict bodies; audit
  `partner.warning_issued` / `partner.warning_withdrawn`; events `admin_partner_warning_issued` / `_withdrawn`.
- **Reroute queue:** an order a shop gave up shows the reason line and the shop's "gave this order up before" tag (spec 04).
- **Tests:** `packages/db/test/partner-warnings.test.ts`, `apps/api/test/shop-give-up.test.ts`.

## Trust lines and the labour promise setting (2026-11-15)

Design: `docs/superpowers/specs/2026-11-15-trust-wording-design.md`; plan `docs/superpowers/plans/2026-11-15-trust-wording.md`.

- **Trust lines** are eight admin-editable texts, one per placement, in **Admin → Content → "Trust lines"** (a fourth
  group after the announcement bar and the home headline). They are ordinary content keys (`trust.homeGenuine`,
  `trust.homeBill`, `trust.homeEstimates`, `trust.product`, `trust.checkout`, `trust.emailFooter`, `trust.workshop`,
  `trust.partner`; registry `packages/shared/src/content.ts`), so the same rules hold: English and Hindi are edited and
  published separately, empty means the locale-file default (`trust` namespace, en + hi), one draft and one live text
  per key and language, compare-and-set on `version`, audit `content.draft_saved|published|unpublished`.
- **Hide a line** in one language by publishing the text `-` (a dash); the editor says so under the group heading and
  the field shows "Hidden". Removing the text brings the default back. The product line may use `{brand}`; an override
  that needs a brand the page does not have falls back to the default (`trustLineText`).
- **Where they show** (Server Components read the published text, cached 60 s with the tag `content`; the demo build
  also applies the browser-stored override in a tiny island, so no new client code on product pages):
  home hero (three lines under the search), product page near the price (brand from the product; **"GST bill" only for a
  GST-registered selling shop, left out when unknown, which is always on the product page today**), cart and checkout
  under the title, workshop page header and the partner page's seller card, and the order emails' footer line
  (`trust.emailFooter`, order templates `order_*` only, read by the worker at send time; the default for Raipur lives in
  `email-layout.ts` and a test keeps it equal to the locale text).
- **Default wording** (en): "100% genuine parts from verified {city} shops" · "Bill with every order" · "Clear
  estimates, you approve every line" · "Genuine {brand} part from a verified shop" · "Only original parts from verified
  shops. Pay online or cash on delivery." · "Genuine parts from verified {city} shops." · "Verified workshop · you
  approve every line of the estimate" · "Sell genuine parts to {city} customers". Truthful-claims rules: no "sealed
  pack", no blanket "GST bill".
- **Event:** `trust_line_edited {placement, locale, action}` (server, written with the publish or unpublish, besides
  `admin_content_published`).
- **Job photo settings** (Admin → Settings, site-wide, 2026-11-15): `service.photos_required` (default on: a before photo to receive the vehicle, an after photo to mark it ready), `service.photos_public` (default off: show completed jobs' photos on the workshop page; the admin alone decides) and `service.photos_max_per_stage` (6, 1 to 12). Labels: `portal.api_set_service_photos_*`. Spec 06 "Built: job photos".
- **Labour promise settings** (Admin → Settings, site-wide): `service.labour_promise_enabled` (default off) and
  `service.labour_promise_days` (7–90, default 30). The demo settings screen has one field, `labourPromiseDays`
  (0 = off, 1–6 are raised to 7).
- **Agreement clause:** Admin → Partners → Agreement has an "Add the Genuine parts only clause" button that appends the
  clause (en + hi, `packages/shared/src/seller-clause.ts`, **draft pending legal review**) to both texts once; the admin
  reviews and publishes a new version. Standing reason code `counterfeit_confirmed` ("Counterfeit product confirmed")
  joins the pause/suspend reasons.
- Tests: `packages/shared/test/trust.test.ts`, `packages/db/test/content.test.ts` (events), `apps/api/test/email.test.ts`
  (footer), `apps/web/test/trust-content.test.ts`, `site-config.test.ts`, UI state rows `trust=…` and `promise=…`,
  `API-ADM-CONTENT`.

## Staff, customer search and audit log screens (built 2026-11-15)

Design `docs/superpowers/specs/2026-11-15-admin-next-tier-design.md` items 1 to 3; plan `docs/superpowers/plans/2026-11-15-admin-tier1.md`. Real sign-in only (new sections `staff` and `audit` are in `REAL_SIGN_IN_ONLY`); every screen is en + hi under the `adminPeople` locale namespace.

- **Admin → Staff** (`staff:manage`, all-cities, in practice the super admin): `GET /v1/admin/staff` lists staff (role, city, last completed staff sign-in, phone-code state `ready`/`phone_missing`, phone and email masked). One primary action, "Give a role": phone (the person signs up first), role, city for city roles, a reason (5 to 300 characters). Each role has "Remove role" with a reason. Rules live in `repo/staff-admin.ts`: only staff roles scoped global or one city; **nobody changes their own roles** (403 `STAFF_SELF_CHANGE`, also hides the buttons); only a super admin grants or removes `super_admin` and `finance` (403 `ROLE_SUPER_ADMIN_ONLY`); the **last super admin cannot be removed** (409 `LAST_SUPER_ADMIN`, an advisory lock makes two simultaneous removals safe); a second identical grant is 409 `ROLE_ALREADY_HELD`. Each change writes `audit_log` (`role.granted` / `role.revoked`, with reason) and the event `admin_staff_role_changed` in the same transaction. After a change the person's cached session on that instance is dropped; a removal also ends their Firebase sessions (`revokeRefreshTokens`, best effort), and other instances follow within the 60 s session cache. "Last sign-in" comes from one `auth.staff_signed_in` audit row written when a staff sign-in completes (password plus fresh phone code). The CLI `pnpm db:grant-role` stays for the first admin.
- **Admin → Customers** (`customers:read`, all-cities): `GET /v1/admin/customers/search?q=` finds by 10-digit phone (last 10 digits, any format), email, order / checkout / request / ticket code, or name prefix (at least 2 letters); at most 20 results, contact always masked (`••••••1234`, `a•••@example.com`); 422 `SEARCH_QUERY` for weak queries; 30 searches per minute per user. `GET /v1/admin/customers/{id}` shows profile, orders, service requests, tickets, refunds, coins, consents (latest per purpose) and the existing blocks panel. Phone and email are unmasked only with `customers:read_pii` (super admin); **each unmasked view writes an audit row `customer.pii_viewed`** and the screen says so. A section whose permission the role lacks (`orders:read`, `service:read`, `tickets:read`, `refunds:read`, `coins:read`) is `null` and shows "Not available for your role", never an empty list.
- **Admin → Audit log** (`audit:read`, all-cities: super admin, finance): `GET /v1/admin/audit` newest first, filters entity type, entity id, an order/request/ticket code (resolved to the entity id), actor id, action (exact), IST date range (inclusive days); keyset cursor on `id`, 30 per page in the screen (max 100). Rows open to the reason and a before/after list (added / removed / changed, labelled in words). `before`/`after` are redacted for everyone: phone and email keys masked, address and bank keys `[hidden]`. Read-only.
- Admin events: `admin_staff_screen`, `admin_customer_search`, `admin_audit_search` (client; kinds and counts only), `admin_staff_role_changed`, `admin_customer_viewed` (server).
- Not built here: staff invite by email, editing a city scope in place (remove and give again). (Exports were built the same day, below.)

## CSV exports (built 2026-11-15, admin next tier item 4)

- **Admin → Exports** (real sign-in builds; `exports:run` plus the dataset's own read permission). Pick a dataset, a city (not for customers) and up to **180 days** (IST days, both inclusive); one primary action, **Download CSV**. The screen offers only the datasets and cities the viewer may export (`GET /v1/admin/exports/options`).
- **Datasets:** orders (checkouts), sub-orders (shop orders), refunds, service requests, partners (shops and workshops), customers. Dataset permission: orders and sub-orders `orders:read`, refunds `refunds:read`, service requests `service:read`, partners `partners:read`, customers `customers:read` (all-cities only, they have no city yet). Roles: super admin, ops manager, city manager (own cities), finance (orders, sub-orders, refunds, partners). Support agents, catalogue managers, marketing, shops, workshops and customers get 403.
- **Columns:** stable snake_case header; times `*_ist` as `YYYY-MM-DD HH:MM:SS` in Indian time; every amount as a pair `<x>_rupees` (two decimals, built from integer paise by string maths) and `<x>_paise` (exact integer); codes and ids only. Never exported: bank/UPI destinations, address text, notes, vehicle text. Customers: phone and email masked (`••••••1234`, `a•••@example.com`) unless the viewer holds `customers:read_pii`.
- **File format:** UTF-8 with a BOM (Excel opens Hindi correctly), CRLF, RFC 4180 quoting, and CSV-injection protection: a text cell starting with `=`, `+`, `-`, `@`, tab or CR is prefixed with `'`.
- **Flow (ruling, see decisions 2026-11-15 exports):** `POST /v1/admin/exports` validates (range, scope), counts rows (capped), writes `audit_log` `export.requested` (actor, dataset, range, city, row count, masked) and the event `admin_export_run`, and returns a signed download path valid **10 minutes**, bound to that staff member. `GET /v1/admin/exports/download?t=` authenticates the caller again, compares the user, re-checks the permissions and city scope, streams keyset pages (1,000 rows) and writes `export.downloaded` (rows actually sent) and `admin_export_downloaded`. Nothing is stored. More than 50,000 rows: 422 `EXPORT_TOO_LARGE` (never truncated silently). 40 calls an hour per staff member.
- **Data:** migration `0066_export_indexes` (orders `(city_id, placed_at, id)`, refunds `(created_at, id)`, users `(created_at, id)` where not deleted). Service requests, checkouts reuse existing `(city_id, created_at)` indexes; shops and workshops are small and use their city index.
- Code: `packages/shared/src/exports.ts`, `packages/db/src/repo/exports.ts`, `apps/api/src/routes/admin-exports.ts`, `apps/api/src/exports/token.ts`, `apps/web/src/components/portal/admin-exports-api.tsx`. Tests: shared `exports`, db `exports` (11), api `admin-exports` (17), web `admin-exports-view`.
- Not built: events dataset export (design said "events (pseudonymous)": left out until the analytics event store has an owner for it), stored files and a job (Q121), a history list of past exports (the audit log viewer shows them: entity `export`), a browser run of the new audit row.

## Policy pages, home layout, city values and company details (built 2026-11-15, admin next tier part 2)

Design `docs/superpowers/specs/2026-11-15-admin-next-tier-design.md` items 5 to 8; plan `docs/superpowers/plans/2026-11-15-admin-tier2.md`. All four are real sign-in screens (no demo twin except the layout editor, which keeps its browser store). **No new permission** (so no `db:seed`): content screens use `content:write` (read, draft) and `content:publish` (publish, restore, layout save); company details use `settings:read` and `settings:write`, all-cities grants only.

- **Policy page editor** (Admin -> Content, under the trust lines). Pick one of the four policies (privacy, returns, delivery, workshop bookings) and a language; "Start from the current text" copies the built-in text (`builtInPolicy`, tested to be a valid document in both languages); title, lead, "last updated" date, up to 20 sections (heading, text, icon picked from a list (default: document), move, remove); preview rendered with the real section cards and the company placeholders filled; Save draft, **Publish** (saves the draft, then publishes it), "Use the built-in text" (unpublish). **History:** every publish and restore appends a row to `content_versions` (append-only, numbered per key + language + city); the list shows version, IST date, who, and "restored from N"; **Restore** (inline confirm, no modal) puts an old text live again as a **new** version after re-checking it with today's rules. The public pages (`/policies/privacy|delivery|returns|service-terms`) show the published text when there is one (title and description in the page metadata too) and the built-in text otherwise, plus the grievance officer card when filled.
- **Home layout on the API** (Admin -> Home layout in a real build): section order and visibility, 3 to 6 category tiles, each with an optional **icon pick** from the duotone set (`icons`, one of `HOME_ICON_KEYS`; select "Icon for …", default "Its own icon"; 2026-12-02 replaced the emoji overrides, saved empty now), workshop map default, optionally per city (a city without its own row inherits the all-cities layout, shown as such; "Use the all-cities layout" removes the override). Stored as one jsonb document per scope in `settings` (key `site.home_layout`), compare-and-set on `version`, audited (`layout.saved` / `layout.reset`), **live on save** (no draft). The home page (`/`) reads `GET /v1/site/home-layout?city=RPR` on the server (cached 60 s, tag `site-layout`) and renders the visible sections in order; the category tiles get `featured` and `icons` as props. **No client JavaScript was added to the home page**; the demo's pre-paint script and browser store are untouched. The map default is stored and served but **not yet applied** to the workshop map (not done).
- **City values** (Admin -> Settings): a city picker (cities in the staff member's `settings:write` scope: super admin today) switches the numeric settings to that city: only settings the system reads per city are listed (the `globalOnly` ones are not), each shows "Same as all cities" or "Set for this city", an overridden one has "Use the all-cities value" (the existing clear route). Saving writes city overrides (existing `PUT /admin/settings/{key}` with `city`). New: `GET /admin/settings/cities`; server event `admin_setting_city_changed`.
- **Company details** (Admin -> Settings, below the PIN codes): legal name, CIN, GSTIN, registered address, grievance officer name, email, phone; names and address also in Hindi. One jsonb document (`settings` key `company.details`, global), formats checked (CIN 21 characters, GSTIN 15, email, phone), audited `company.saved`. **Shown only when filled:** the footer's legal block (server-rendered, zero client JS) adds the CIN and a "Grievance officer" line; the policy pages and "Company and contact" page add the grievance officer card and the CIN; order and other emails use the grievance line from the setting (`Name · email · phone`), with `EMAIL_GRIEVANCE_CONTACT` as the fallback. **Legal name, GSTIN and address keep their built-in (user-confirmed, Q15) values until the admin fills them**; the Hindi pages never fall back to the admin's English text.
- **Refreshing the website:** after a publish, restore, layout save or company save the API calls the website's `POST /api/revalidate` (header `x-revalidate-secret` = `REVALIDATE_SECRET` on both; constant-time compare; only the tags `content`, `site-layout`, `company`; answers 404 when no secret is set). Best effort; the 60-second cache window is the fallback, so a missing secret only delays a change by up to a minute.
- **Tests:** shared `company-layout` (10), db `admin-tier2` (6: history numbering and append-only trigger, restore, layout city override and reset, company, city setting events, picker scope), api `admin-tier2` (8, with role-leak checks: support cannot read the history, a city manager cannot restore or reach the global text, finance cannot read or save the layout, ops manager reads but cannot save company details, marketing cannot read them), email grievance fallback, web `admin-tier2` (revalidate check, built-in policy text is valid in en and hi, lists agree with the demo editor), state-audit rows `API-ADM-POLICIES`, `API-ADM-LAYOUT`, `API-ADM-COMPANY` (and `API-ADM-CONTENT` now also mocks the policy history).

## Analytics → Workshops (built 2026-11-15, design `docs/superpowers/specs/2026-11-15-workshop-analytics-design.md`)

- **API:** `GET /v1/admin/analytics/workshops?city=&from=&to=` (`analytics:read`, verified staff; same IST range rules, ≤ 180 days; one city at a time, default the first city in the caller's scope; another city is 404). Answer: `totals` (all workshops of the city), `medians` (city medians over workshops with requests, null below three), and a row per workshop of the city (quiet ones too). Cached two minutes per (city, range) with single flight, `Cache-Control: private, max-age=60`; one read-only transaction with the 10 s statement timeout (503 `QUERY_TIMEOUT`).
- **Metrics:** requests received (assigned now + declined), by mode (workshop / home), funnel (requested, proposed, confirmed, received, estimate sent, approved, completed) read from `service_events`, cancelled and rejected by reason code, offers proposed vs declined (acceptance), median minutes to propose / to estimate / job time (`percentile_cont`), estimate lines sent vs approved (count and paise before GST, latest version), estimates with a declined line, billed total, average bill, home visit fees, paid cash / UPI / card, unpaid bills, rating (tenths) and count, "Returned within 30 days" (same customer + vehicle + workshop; not blame), jobs with photos attached.
- **Web:** a tab strip (Overview | Workshops) inside Admin → Analytics; the Workshops tab (`admin-workshop-analytics-api.tsx`, lazy chunk) shows the totals with the city median, then a table sortable by name, requests, acceptance, time to propose, lines approved, average bill, rating and returned (rows without a value last). Strings `workshopAnalytics.*` (en + hi). Events `admin_analytics_tab {tab}`; click ids `admin_analytics_tab_{overview|workshops}`, `admin_workshop_analytics_sort`, `admin_workshop_analytics_retry`.
- **Tests:** `packages/db/test/workshop-analytics.test.ts`, `apps/api/test/workshop-analytics.test.ts`, `packages/shared/test/workshop-analytics-api.test.ts`, `apps/web/test/workshop-analytics-view.test.ts` (incl. the JS-budget import graph), bypass suite rows; audit row `API-ADM-WORKSHOPS`.

## Analytics → Growth (built 2026-12-01, research `docs/research/startup-analytics.md`)

Founder (2026-12-01): "in the analytics we also need analytics like how many users visited the site vs how many users signed up for daily, day wise, weekly monthly etc"; "you also need to show like retention rate and times and stuff like that too so we can improve on the basis of that"; "make sure u don't slow the api down or increase any usage cost".

- **API:** `GET /v1/admin/analytics/growth?from=&to=&granularity=day|week|month` (`analytics:read` + `analytics:growth` with an **all-cities** grant: super_admin, finance, marketing; others 403; same IST range rules, at most 180 days, default the last 30 days). Reads **only** `analytics_daily` (nightly roll-up) plus a "today so far" query bounded to today's instants (visitors, sign-ups, active users). Cached five minutes per (range, granularity, IST day) on the instance, `Cache-Control: private, max-age=300`; one read-only transaction with the 10 s timeout. Response `GrowthDto` (`packages/shared/src/growth-api.ts`).
- **Roll-up:** worker job between 03:30 and 06:00 IST (checked every 15 minutes) rolls up yesterday and up to six missed days (`rollupGrowth`, `packages/db/src/repo/growth-rollup.ts`), one transaction per day with a 60 s statement timeout, idempotent upserts, `rollup_done` marker. No index was added to `events`.
- **Web:** a third tab "Growth" in Admin → Analytics (`admin-growth-api.tsx`, lazy chunk, shown only when `/me` lists `analytics:growth`; the Overview filter form hides on this tab). Presets Today / 7 days / 30 days / This month / Custom, group by Day / Week / Month, CSV download built in the browser (no extra request). Sections: Visitors and sign-ups (tiles + two SVG bar charts, one measure each: decision 2026-11-14 "Analytics charts in SVG", never a dual axis), Engagement, Where people drop off (shopping and sign-up funnels with the worst step, device table), Retention (returning, churn, repeat buyers, time to 2nd order, weekly cohort table D1/D7/D14/D30 for visitors and accounts; cells too young say "not yet", cohorts under 20 are greyed), Time (first visit to sign-up, sign-up to first order or booking, checkout time, time on page by section), Where visitors come from (source and device), Mechanic Network (members, new, daily active, posts, day 7 / day 30 return). Every tile carries a one-line "what it means / what to improve" hint. Strings `growth.*` and `workshopAnalytics.admin_tab_growth` (en + hi).
- **Events:** `admin_analytics_tab {tab: growth}`, `admin_growth_view {preset, granularity}`, `admin_growth_export {rows}`; click ids `admin_growth_preset_*`, `admin_growth_by_*`, `admin_growth_apply`, `admin_growth_export`, `admin_growth_retry`.
- **Tests:** `packages/shared/test/growth.test.ts`, `packages/db/test/growth-rollup.test.ts` (IST boundaries, distinct visitors, sessions, funnels, staff exclusion, retention, idempotency, report), `apps/api/test/admin-growth.test.ts` (roles, ranges, schema, sign-up event), `apps/api/test/events.test.ts` (bots dropped, device kind, cost guard), `apps/web/test/admin-growth-view.test.ts`; audit row `API-ADM-GROWTH`.

## Analytics → Visitors and sign-ins (built 2026-12-03, branch feat/admin-traffic)

Founder (2026-12-03): "in the analytics for the admin I also need to see how many users signed in today, and how many visitors we had and all that".

- **API:** `GET /v1/admin/analytics/audience?range=today|yesterday|7d|30d` (default `today`; IST days; 7d/30d end today) **or** `?from=YYYY-MM-DD&to=YYYY-MM-DD` (custom, answered with `range: custom`; checked by `resolveAnalyticsRange`, at most 180 days, 400 `RANGE_INVALID`/`RANGE_TOO_LONG`; `range` together with `from`/`to` is 400). One day = hourly series, longer = daily; `activeUsers` is null for a custom range of more than one day (the rolling 7/30-day figures exist only for those presets); cache key includes the dates. `analytics:read` with an **all-cities** grant (web events carry no city, so a city-scoped staff member gets 403 `ALL_CITIES_REQUIRED`; the city filter does not apply). Response `AudienceDto` (`packages/shared/src/admin-audience-api.ts`), repo `audienceReport` (`packages/db/src/repo/audience.ts`), one read-only transaction with the 10 s timeout, cached two minutes per (range, IST day), `Cache-Control: private, max-age=60`.
- **Definitions (same as Growth):** visitors = unique devices (distinct pseudonymous `anonymous_id` with a web/app `page_view`; web events exist only for visitors who allowed analytics, so visitors who declined are missing; devices that completed a staff sign-in in 90 days are left out); new = no page view in the 30 days before the range, returning = the rest; page views; sign-ins = server `auth_signin_completed` rows (password or staff code; the browser copy is never counted) and distinct people — a returning visitor whose session is resumed (`auth-resume.ts`) or who sets a password after sign-up (`password.ts`) gets a token without this row, so they show under active users, not sign-ins; role split by each account's **current** roles (staff, then shop, workshop, mechanic, delivery, else customer); new accounts = `users.created_at` in the range, staff left out; active users = signed-in non-staff accounts with any server event, live for Today/Yesterday, the nightly rolling `active_users_r7`/`active_users_r30` up to yesterday for 7/30 days (null until the roll-up ran). Series: 24 IST hours for one day, IST days otherwise. Top pages (path, views, visitors) and sources (traffic group + referrer host or UTM source) list a page or named source only with at least 3 visitors (paths can carry codes); top 10 each.
- **Indexes:** every `events` read is led by `event = … and occurred_at` (`events_event_time_idx`, monthly partitions); sign-ups use `users_created_id_idx`. No index added to `events` (decision 2026-12-01), so **no migration** (0144 not used).
- **Web:** section "Visitors and sign-ins" on Admin → Analytics → Overview, below the page's one range control (`admin-audience-api.tsx`, own lazy chunk; hidden on 403; no picker of its own, it shows the active range in words). The page sends the audience API its own preset when the range is Today / Yesterday / 7 / 30 days and from/to for 90 days or custom dates; the dashboard (funnel, KPIs, charts, lists) always gets the same from/to. The active range is written under the controls ("Showing 21 Nov – 20 Dec 2026 (IST)"). Five tiles, two SVG bar charts (visitors, sign-ins; one measure each, hours labelled `HH:00`), sign-ins by role table, top pages and sources tables, the consent note. Admin → Overview adds three tiles (Visitors today, Sign-ins today, New accounts today) linking to Analytics, read once per page open, left out on 403. Strings `portal.analytics_api_aud_*` (en + hi).
- **Access:** shared table `ADMIN_PANEL_ACCESS.analytics.audience` = `analytics:read` from an all-cities grant (`packages/shared/src/admin-access.ts`), probed by `apps/api/test/admin-access-matrix.test.ts`; the web shows the section and the Overview tiles only when that panel is met, so nobody else fires a 403.
- **Events:** `admin_audience_view {range, from}` (`from: overview` when the Overview tiles load; `from: analytics` for a date preset pressed on the Overview tab only, since 2026-12-24, `audienceViewed` in `lib/admin-analytics-view.ts`); `range` may be `custom` (90 days or chosen dates); click ids `admin_analytics_preset_*` (the old `admin_audience_range_*` ids are gone), `admin_audience_retry`.
- **Tests:** `packages/db/test/audience.test.ts` (IST 00:01/23:59 boundaries, distinct visitors, staff devices and accounts excluded, new vs returning, sign-ins once with role split, sign-ups, active users live and rolled-up, hourly series, 3-visitor floor), `apps/api/test/admin-analytics.test.ts` (401/403 unverified/no permission/city-scoped `ALL_CITIES_REQUIRED`, today hourly, 7d daily, bad range 400, custom from/to hourly/daily/400s), `apps/web/test/admin-analytics-view.test.ts` (presets, preset-or-dates mapping for the audience request, range label).

## Analytics → Links (built 2026-12-24, size A of three)

Founder (2026-12-24): "also btw in the admin we need a section for tracking the utm links too". What each tagged link brought: posters, QR codes, Instagram, the WhatsApp assistant and our own messages. Definitions and events: spec 12 "Links report".

- **API:** `GET /v1/admin/analytics/links?from=&to=` (IST days, default the last 30, at most 180; 400 `RANGE_INVALID` / `RANGE_TOO_LONG`, any other parameter 400). `analytics:read` + `analytics:growth` with an all-cities grant, exactly like Growth: super_admin, finance, marketing; others 403, signed out 401. One read-only transaction with the 10 s timeout (503 `QUERY_TIMEOUT`), cached two minutes per (range, IST day), `Cache-Control: private, max-age=60`. Response `LinksReportDto` (`packages/shared/src/admin-links-api.ts`).
- **Web:** a fourth tab "Links" (`admin-links-api.tsx`, own lazy chunk; `ADMIN_PANEL_ACCESS.analytics.links`). It uses the page's one date control; the city choice is hidden there, because website visits belong to no city, and the Overview report is not loaded while the tab is open. What each tab shows, loads and records stands in one table, `TAB_SHOWS` (`lib/admin-analytics-view.ts`). Three totals of the period, each with its share through a link and without one; three fixed notes (only people who allowed analytics; since when online orders and the other goals count, and that earlier visits and sign-ups are too low as well; the first link of the last 30 days gets the order); then two tables, "Links we give out" and "Our own messages" (stacked cards under 760 px): name, tags as plain text, visits, visitors, sign-ups, orders, order value, and a column for each other goal that has a number. Unknown rare tags are the last row of the first table. Empty period: one sentence and "Show the last 90 days". Strings `adminLinks.*` and `workshopAnalytics.admin_tab_links` (en + hi).
- **Names of links** are in code (`packages/shared/src/tracked-links.ts`), not in the admin. Staff creating named links and downloading the QR (size B) comes later; own short links with a scan count (size C) most probably never (founder, decision 2026-12-25 "Links section").
- **Tests:** `packages/shared/test/tracked-links.test.ts`, `packages/db/test/links-report.test.ts`, `apps/api/test/admin-links.test.ts`, the access matrix and the bypass list, `apps/web/test/admin-links.test.ts`, browser `e2e/real/admin-links.api.ts` and a line of its own in the Hindi crawl (`e2e/real/hindi-pages.ts`); audit row `API-ADM-LINKS`. What it counts: browser `e2e/real/landing-link.api.ts` (privacy choice), `e2e/checkout-sign-in.api.ts` ("paid online: one order event"), `e2e/workshop-apply-api.spec.ts` (a goal). The console's "Show all" layer cuts lists after eight rows; the report opts out with `data-list-whole` (`admin-ia/list-filter.ts`).

## Analytics → WhatsApp (built 2026-12-25)

Founder (2026-12-25): "can u make a whatsapp analytics section too? which like tells me which all users the whatsapp sent a message to, and how many users communicated or texted it". What is counted and what is not: spec 12 "WhatsApp report".

- **Who sees what (founder ruling, 2026-12-25).** Counts and charts: everybody with `analytics:read` for every city (super_admin, ops_manager, finance, catalogue_manager, marketing). Numbers in full and names: owners only, that is `customers:read_pii` from an all-cities grant, which super_admin alone holds (a test names the ruling and fails when another role gets it). Everybody else gets the last four digits, `••••••4321`, as on every other admin screen, and no name. The API masks, the screen only shows what came. City-limited staff: no tab, 403 `ALL_CITIES_REQUIRED`, because most numbers that write belong to no account and so to no city.
- **API:** two answers on purpose. `GET /v1/admin/analytics/whatsapp?from=&to=` holds counts only, so one answer is right for everybody; cached two minutes per (range, IST day), `private, max-age=60`. `GET /v1/admin/analytics/whatsapp/people?from=&to=&filter=all|sent|received|both&limit=&cursor=` lists people, whoever was last in touch first (25 a page, at most 100; the screen asks for ten, then for 25 at a time); `no-store`, kept nowhere, 30 requests a minute per person (`adminSearch`, one count with the customer search and the audit viewer), and full numbers read leave an audit row `whatsapp.numbers_viewed` (who, filter, days, how many; never a number). IST days, default the last 30, at most 180; 400 `RANGE_INVALID` / `RANGE_TOO_LONG`, any other parameter 400, a foreign cursor 422. One read-only transaction with the 10 s timeout. DTOs `packages/shared/src/admin-whatsapp-api.ts`; the masked answer's schema refuses a full number and a name.
- **Web:** a fifth tab "WhatsApp" (`admin-whatsapp-api.tsx`, people in `admin-whatsapp-people.tsx`, own lazy chunk; `ADMIN_PANEL_ACCESS.analytics.whatsapp`), on the page's one date control, without the city choice. Top to bottom: what we sent (messages, people reached, delivered, read, failed); what people wrote (messages with how many were answered automatically, people with and without an account); our own team in one line, in none of the figures above; two day charts (`DailyBars`, one measure each); a table per message type with the names of Admin → Notifications, how many Meta bills and Meta's price group (no rupees: we do not know them per message), the six we send most and "Show all"; what became of the messages received, as bars; the team's message types; three short notes; the people with a filter (everyone, we sent, they wrote, both) and "Load more"; messages that failed are named on the row and are not "we sent". After the last page the focus goes to the count and the page stays where it was. Nothing at all in the period: one sentence and "Show the last 90 days". Strings `adminWhatsapp.*` (en + hi).
- **Switch:** Settings → Support → "Show the list of people in WhatsApp analytics" (`whatsapp.people_list`, on by default). Off: nobody gets the list, owners included; the counts stay. It is there because the privacy page does not yet say that staff see the number of somebody who writes to us (Q-WA-PRIVACY-1).
- **Tests:** `packages/shared/test/whatsapp-report.test.ts`, `packages/db/test/whatsapp-report.test.ts`, `apps/api/test/admin-whatsapp.test.ts` (role leak on the raw answers, right after an owner asked the same), the access matrix and the bypass list, `apps/web/test/admin-whatsapp.test.ts`, browser `e2e/real/admin-whatsapp.api.ts` and a line of its own in the Hindi crawl; audit row `API-ADM-WHATSAPP`.

## Built: Coupons (Promotions, 2026-11-15)

Admin → Coupons (real sign-in builds; `coupons:write`, held by marketing and super admin; city scope from the grant: a coupon outside it is a 404, "every city" needs an all-cities grant). Create and edit in place (no modal), pause with a reason (3–300 characters) and resume; the list shows one status word per row (live, paused, waiting for the shop, declined by the shop, scheduled, ended, fully used), the conditions, uses, and who funds it. Fields: code (4–20 letters and digits, case-insensitive, unique), name and conditions in English and Hindi, kind, value, cap, minimum, start, end, total limit, per-customer limit, city, funder and shop (approved shops only, in the coupon's city). Edits compare-and-set on `coupons.config_version` (admin edits and pauses only, so redemptions do not make a busy coupon un-editable). Kind, funder and shop lock once the coupon has been used. Changing what a shop-funded coupon gives (kind, value, cap, minimum, window, limits, first-order rule, city) re-asks the shop. Audit rows `coupon.created|updated|paused|resumed` with before and after; events `admin_coupon_saved`, `admin_coupon_paused`. API: `GET|POST /v1/admin/coupons`, `PUT /v1/admin/coupons/{id}`, `POST /v1/admin/coupons/{id}/pause`. Nothing here is hard-coded: Hindi text, limits and rules are all admin data.

**First order offer (2026-12-23, founder).** The coupon `FIRSTORDER` is seeded paused (migration 0181): Resume turns it on, Edit sets the amount, minimum order, city and dates. While it runs, the home page, `/raipur`, the cart and the offers page print its name, numbers and end (2026-12-25). The form's "First order only" box now says what counts as a first order and where such a coupon is shown (`coupons.f_first_hint`). Spec 03 "First order offer".

**The end of a coupon (2026-12-25, founder: "it will expire on 5 january").** The form has two fields, **Last day** and **Ends at** (11:59 pm unless changed), instead of one date-time field: that one read as empty while its time was missing, so a coupon with only a day chosen was saved with **no end at all**. A half-typed day or time is refused now ("Finish the last day and the time, or clear them"). 11:59 pm is the whole day (spec 03). The form and every row say it in words, in India time: "Live until 5 Jan 2027, 11:59 pm", "Set to end …" while paused or scheduled, "Ended …", or "No end date: it runs until you pause it". Steps: `docs/runbooks/launch-offer.md`.

**Search words (2026-11-22, design item 4).** A closable panel under the catalogue editor (`admin-search-synonyms.tsx`, its own lazy chunk): the search vocabulary (Hinglish/Hindi synonyms, category words, vehicle words) from table `search_synonyms`. List + filter, add a word (language, kind, what it means), switch one on/off (history kept). API `GET/POST /v1/admin/catalogue/search-synonyms`, `PATCH .../{id}` (`products:write`, version-checked 409 `STALE_SYNONYM`, duplicate 409 `SYNONYM_EXISTS`, unknown category slug 422), audited `search_synonym.created/enabled/disabled`. See spec 02 "Smart search".

## Catalogue tier 2 panels (2026-11-15)

Admin -> Catalogue: "Goes well with: rules" (add, edit, switch off, delete; both languages; priority; version-checked; `categories:write`). Admin -> Settings: "Waiting for a PIN code" (read only launch checklist; `cities:manage`, city scoped). Real sign-in builds only (they read the API). State-audit rows `API-ADM-RECO` and `API-ADM-DEMAND`.

## Services: ranked suggestions and staff cancel (2026-11-15)

Admin -> Services: a request needing routing lists the ranked workshops with "Best match" and the reasons (distance, rating, share of offers taken, time to propose, open jobs and places an hour); one click sends it. Every live request (routing queue, active, waiting) has "Cancel this request" with a reason code (permission `service:cancel`; a paid bill is refunded through Admin -> Refunds). Click ids: `admin_service_routed_top`, `admin_service_routed_other`, `admin_service_cancelled`.

## Revision 2026-11-16 (audit log, refunds, coupons)

- Audit log: entity and action filters are selects of known codes; rows and options show translated wording (`adminPeople.auditWord`, `auditAction`); unknown codes show as code. Refund failure codes are worded (`refunds.failure_*`), never shown raw. Staff-typed reasons and notes are marked as user content.

## Frame (2026-11-16)

`/admin` and `/admin/[section]` share `app/[locale]/admin/layout.tsx`: heading, `ClientMessages`, `AdminFrame` (role guard + side bar). Sections are pages that render `AdminSectionContent` only, so a side-bar click swaps just the section: the guard, bar and heading stay mounted, no reload, no jump to the top (Next scrolls to the section only if it is above the viewport; `scroll-mt-28`), a pending dot shows on the clicked link. New sections go into `lib/sections.ts` and `AdminConsole`; new client namespaces go into the layout's `ClientMessages`. Tests: `test/no-reload-navigation.test.ts`, `e2e/no-reload-navigation.spec.ts`. The account area (spec 01) follows the same pattern (`account/layout.tsx`, `AccountFrame`).

## Frame: scroll model and side bar groups (2026-11-24)

- **Root cause of "sometimes the side bar scrolls, sometimes the content" (measured, not guessed):** the side bar was `sticky top-28` with no height limit, so on a window shorter than its 16 (demo) or 23 (real sign-in) items it was taller than the viewport and its lower sections could not be reached until the content column ended; and the settings page stuck a second tall column (the category list, `top-28` from 1200 px) beside it. Two tall columns stuck at once, one of them cut off, read as two scroll areas. Several sections also scrolled inside boxes (quote threads in Admin → Quotes, the bulk-import preview).
- **Model (design-system.md "Portal scroll model"):** the page is the only vertical scroller; the side bar sticks under the header (`top-24`) and scrolls itself only when taller than the window (`max-h-[calc(100dvh-7rem)]`); the settings categories scroll with the page; admin sections have no `max-h` panes. The account area uses the same side bar rules.
- **Side bar:** sections grouped under Operations (orders, refunds, services, roadside, quotes, support), Catalogue (catalogue, coupons, coins, reviews), People (customers, partners, applications, staff), Content (content, layout, notifications) and System (settings, audit, exports, errors), after an unheaded Overview and Analytics; heading texts `portal.navGroup_*` (en + hi); lucide icons replace the emoji. Every section and route is unchanged; `lib/admin-nav-groups.ts` places each section exactly once (unit test).
- **Audit rows:** `ADM-SCROLL` (demo) and `API-ADM-SCROLL` (mocked API) run the new `scroll` check (one vertical scroller, side bar in view under the header after scrolling, never two tall columns stuck) at 390, 1024, 1280, 1440 and 1920 px over overview, orders, catalogue, content or customers, settings and notifications or audit.

## Revision 2026-11-16 (coupon follow-ups)

Admin → Coupons: the form has "Show on the public offers page", "Apply automatically (no code)" (disabled for shop-funded) and "Only for one category" (public category list); each coupon card shows the badges and a **Usage** panel (totals, IST days, "Show earlier days", link to the Exports screen where **Coupon use** is a new dataset needing `exports:run` + `coupons:write`). The panel closes with its button or Escape. Audit rows carry `isPublic`, `autoApply`, `categoryId`. Spec 03 § "coupon follow-ups" has the rules.

## Audience band and business pages (2026-11-22)

Design `docs/superpowers/specs/2026-11-22-audience-entry-design.md`. The home page has a new section key `audiences` ("Who are you shopping for?", three cards: car or bike, mechanics and garages, fleets), first in `HOME_SECTIONS` (shared and demo lists agree; a test pins them). **Admin -> Layout** shows, hides and reorders it like every other section (label `portal.section_audiences`, en + hi). A layout stored before the band existed reads fine: the band is appended last until the admin moves it (the order check adds missing sections at the end). The band is a Server Component (no client code).

**2026-12-03:** the existing `mechanics` home section ("For mechanics") now also carries the way into the Mechanic
Network preview (signed out: "See the Mechanic Network"), and the `audiences` card "Mechanic Network" opens it. No new section
key: the admin still shows, hides and reorders it in **Admin -> Layout**; copy in `home.mechanicsBand` (en + hi).

**Page copy of `/business/garages` and `/business/fleets` is in the locale files (`pages.businessGarages`, `pages.businessFleets`), not yet editable in Admin -> Content.** The content registry (`packages/shared/src/content.ts`) holds fixed short keys and four policy documents; there is no generic page-block type, so editing these pages without a deploy needs a new registry entry (or a "page blocks" type) with API, editor and Hindi parity. Known gap against the design ("sections are content blocks the admin can edit"), reported to the coordinator as an open question; the safe default is the locale files.

## Catalogue: brands and ranges, bulk actions, MRPs, import status (built 2026-11-22)

Admin → Catalogue has two views. **Products**: filters All / Missing Hindi / **Missing MRP**, brand or range filter (from the other view), a checkbox per row and "select all on this page", and a bulk bar: **Publish**, **Unpublish** (`products:publish`, at most 500, products that cannot move are reported, never forced), **Set MRP** (opens the packs of up to 25 selected products; `PUT /admin/catalogue/mrps`, at most 500 packs, never below a price already set). Each pack also has an MRP field in the product editor's price tab. **Brands and ranges**: every brand with its ranges, product / on-sale / missing-MRP counts, one switch each. Hiding asks for a reason code and says "N products will be hidden"; the API call needs `products:publish`, a reason, and the current version (409 `STALE_GROUP` otherwise); audited as `brand.hidden` / `brand.shown` / `product_range.*` with before/after and products affected. An **Import status** panel shows the last real catalogue-v2 run (counts per brand and skip reason; `GET /admin/catalogue/import-status`). Routes: `GET /admin/catalogue/groups`, `POST /admin/catalogue/{brands|ranges}/{slug}/visibility`, `POST /admin/catalogue/products/bulk-status`, `PUT /admin/catalogue/mrps`. Strings `portal.grp_*`, `cat_bulk_*`, `cat_mrp_*`, `imp_*` (en + hi); the whole view is a lazily loaded admin chunk. Accessibility: labelled checkboxes, a live region announces every result, the confirm step is inline (no dialog) and focus returns to the switch.

## Settings screen: categories, search and the save bar (design 2026-11-24, user: "improve the admin settings properly … proper visibility and categorization … modern components")

`/admin/settings` is one screen with categories instead of one long stack. Nothing was added or removed: every setting, API call, validation and demo behaviour is unchanged; only the arrangement and the controls changed.

- **Categories** (registry `apps/web/src/lib/admin-settings-registry.ts`; adding one is one entry plus `cat_<id>` and `cat_<id>_help` in the `adminSettings` messages): Store and company (`customers.*`, company details), Orders and delivery (`orders.*`, `checkout.*` except the payment keys, `quotes.*`), Payments and refunds (`checkout.cod_cap_paise`, `checkout.cod_fee_paise`, `checkout.online_payment_minutes`, `quotes.cod_cap_paise`, `refunds.*`), MechDost Coins (`coins.*`), Shops and partners (`partners.*`), Service and workshops (`service.*`), Service area and cities (PIN codes, PIN waiting list), Notifications (`notifications.*`: retention days, push prompt snooze, promotions per week, offer reminder minutes and, since 2026-11-25, **`notifications.info_clear_days`** (default 30, 1–365: read status updates and good news leave the bell after this many days; things that still need action stay); link to Admin → Notifications), Catalogue and pricing (`catalogue.*`), Support (`support.*`), Limits and security (`api.*`, `assistant.*`), **Roadside assistance** (prefix `roadside.`; empty and hidden until the keys exist, so the roadside branch only adds its keys, labels and help) and More settings (anything no category claims; a unit test keeps this empty today so a new key is placed on purpose). A category with no settings and no panel is not shown (the browser demo shows Orders, Coins and Service).
- **Layout (since 2026-12-26, "One thing at a time" below):** category icons are lucide SVGs (no emoji); without `?cat=` the screen is the list of categories, `?cat=<id>` is one category.
- **Search** over name, one-line help, range/default text and key, in the language of the page (the page's own locale file is what is searched; English key words such as "cod" also work on `/hi`). Results are grouped by category; the panels (company details, service area, PIN waiting list) are searchable by title and description.
- **Each setting** shows its label, a one-line help (`adminSettings.help_<key>`; demo: the existing `setting_*_hint`), the range and default, the current value as a number input with its unit (₹, minutes, days, requests per minute, %) or a switch with On/Off text, a "Changed" tag when edited, and where the data exists whether it is a custom or default value and whether it is the same in every city or can differ by city. The API has no per-setting "changed by" in the settings rows, so that is not shown; the screen links to Admin → Audit log instead (demo: the existing Recent changes list).
- **Saving:** inline validation of edited fields as you type (same checks as before: `fromInput`/`settingProblem`, limits in the demo), one **sticky save bar** that is hidden while nothing has changed and slides in with the first edit (unsaved count, Discard changes, Save changes; its status line is the live region that announces "Saved." and stays a few seconds after a save; a spacer keeps the last rows clear of it), per-category counts of unsaved changes, and a confirm dialog (native `<dialog>`) before risky changes: cash-on-delivery cap set to 0, assistant daily messages 0, coins redeem share 0, requiring a verified email, requiring the seller agreement, and lowering an API request limit (`riskOfChange`). Switching city with unsaved changes asks first (Discard and switch / Keep editing).
- **City scope:** the existing city picker stays at the top; with a city chosen only the per-city settings are listed, each with "Same as all cities" or "Set for this city" and the reset button, and the existing note.
- **Panels unchanged in behaviour:** company details, service-area PIN codes and the PIN waiting list keep their own forms and calls and sit in their categories (real sign-in only).
- **Demo:** the demo's yes/no order rule ("customers may cancel their own order") is now a switch in Orders and delivery, saved with the other settings; "Reset to defaults" moved to the screen header.
- **Events:** `admin_settings_nav {category, via}`, `admin_settings_search {results}` (never the words), `admin_settings_discard {fields}`, `admin_settings_confirm {outcome, risky}`; saves keep `admin_site_change`.
- **Code:** `components/portal/admin-settings-workbench.tsx` (the screen), `admin-settings.tsx` (demo editor and entry), `admin-settings-api.tsx` (API editor, labels, help map), `components/ui/switch.tsx` (shared switch). Tests: `test/admin-settings-registry.test.ts`, `packages/shared/test/analytics.test.ts`, `e2e/admin-site.spec.ts`, state-audit row `API-ADM-SETTINGS`.

## Roadside (2026-11-24, spec 22)

Admin → Roadside: the "Needs dispatch" queue (ranked workshops that opted in, one-click offer, withdraw, cancel with a reason while nobody has accepted; the advance refund request waits in Refunds) and the per-city settings (on/off, vehicle types offered with the advance of each, PIN codes, hours, routing mode, accept timer, problem types, SOS phone). Permissions `roadside:read`, `roadside:dispatch`, `roadside:cancel` (ops roles) and `roadside:settings` (super admin); every save is audited with before and after.

- **Home section "First order offer" (2026-12-25, spec 03 "The launch offer on the site"):** `offer`, first in the default order, so right below the hero (label `portal.section_offer`, en + hi). It shows only while its coupon runs (Admin → Coupons), so hiding it here and pausing the coupon are two separate controls. A layout saved before it existed gets it first (`completeOrder`): nothing to do after the release. The demo's browser-stored editor lists it too; the demo has no offer.
- **Home section "Roadside help" (2026-11-24, spec 22 "Where it shows"):** `roadside` is a ninth, now tenth, home section (first in the default order, label `portal.section_roadside` in Admin → Layout), so the admin can hide or move the "Stuck on the road?" band like any other section. The band renders only while roadside is switched on in the city (Admin → Roadside), so hiding it in the layout and switching the city off are two separate controls. A layout saved before this section existed gets it first (`fullOrder`).
- **Sizes tab (2026-11-24, spec 02):** Catalogue editor tab "Sizes" (`admin-catalogue-sizes.tsx`, real API only): per size the label, MRP (empty = price on request), barcode, Save, Archive / Restore, and "Add a size" (SKU, size, MRP, barcode). RBAC `products:write` (archive / restore: `products:publish`), versions, audit and rules as in spec 02.

## Page pattern (2026-11-25, admin round 2)

Round 1 (2026-11-24) gave the admin one scroll model and a grouped side bar. Round 2 restyles every section with one page pattern, with no feature, control, route or datum added (user: "admin ui can do a bit of improving", "yes start the admin ui round 2"; the earlier redesign samples were rejected for invented features, so only the real pages changed). Design: `docs/design-system.md` "Admin page patterns".

- **One header per section**, rendered by `AdminConsole` (`components/portal/admin-page-header.tsx`): the side bar's name for the section, one line of purpose (`portal.adminHeader_<section>`, en + hi, one key per entry of `ADMIN_SECTIONS`), and the screen's single primary action on the right through `AdminHeaderActions` (Coupons "New coupon", Staff "Give access", Errors "Refresh"; other screens have none). The old per-section title/lead blocks were removed; sub-headings (queues, panels) are `h3`.
- **Shared pieces** (`admin-ui.tsx`): `adminCard` (every admin block), `StatusBadge` (+ `lib/admin-status-tone.ts`, unit-tested: one status-to-tone mapping), `EmptyState`, `AdminSkeleton`, `AdminTable` with `adminTableClass/adminTh/adminTd/adminNum` (the box is `relative`, so `.sr-only` row-action names stay inside it; 2026-11-26), `AdminToolbar` (filter rows under the header). `ApiListState` uses the skeleton and the empty state for every API list (admin, shop, workshop).
- **Overview tiles** (`admin-overview-tile.tsx`): number, label, link to the queue it counts; "Needs attention" badge when work waits.
- **UI audit:** new check `adminhead` (exactly one header whose title equals the current side bar item and has a description; status badges at least 12 px and not clipped; an empty state offers at most one action; table boxes are named regions) in rows `ADM-HEADER` and `API-ADM-HEADER` (every section, 320 to 1920 px, light and dark, en and hi). Review screenshots: `e2e/state-audit/admin-round2.shots.ts` with `playwright.admin-round2.config.ts` (`ROUND2_SHOTS=<dir>`, `NEXT_DIST_DIR` picks the build, so a before and an after build can be photographed).
- **Data colour (2026-11-25, same day, user ruling):** colour carries meaning in admin data, always with words or an icon: status families map to tones in `lib/admin-status-tone.ts` (amber waiting, red urgent or failed, blue in progress, green done, grey cancelled), Overview tiles are tinted with an icon chip, analytics bars take the colour of their measure, refund amounts and overdue refund rows are red-toned. New tokens `error-bg`, `info-bg`, `info`; see decisions.md "Admin data colour".
- **Not done (follow-ups):** a shared field component that wires `aria-describedby`/`aria-invalid`; sticky table headers (see design-system); focus into the form when a header action opens one (Coupons and Staff already behaved this way; the accessibility review lists it); a shared `ApiListState` retry that keeps focus.

## Storefront edit shortcut (user 2026-11-25)

Signed-in catalogue staff see a small pencil "Edit {product}" button on every product card (shop, category, search, home rails: the shared `ProductCard`, at the picture's top right, a sibling of the picture link) and beside the title on the product page. It is a plain link to `/admin/catalogue?product=<slug>` (locale prefix kept, `/hi/...`): the catalogue editor reads the `product` parameter (validated: lower-case letters, digits, hyphens) and opens that product's editor; an unknown slug shows the editor's normal not-found message with the way back, and leaving the editor removes the parameter. No inline storefront editing, so the editor's version checks, audit log and `products:write` routes apply unchanged.

- **Who sees it:** exactly the holders of `products:write` (super_admin, catalogue_manager). Decided from a live `GET /v1/me` (its `permissions` list) in real sign-in; one request per signed-in account, shared by all cards; guests, customers, shops and workshops make no request. The stored session only says whether to ask. The demo has no server: the demo admin login shows it (the demo catalogue screen itself is a notice).
- **Cached pages:** the server HTML has no button and no link to the editor; the client wrapper (`admin-edit-lazy.tsx`) renders nothing until hydration and loads the button chunk only for a staff session. Its inert props (slug, label, address) travel in the page data for everyone; they are public text, not staff data.
- **Look:** 32 px round (44 px on touch), `Edit {name}` accessible name (en + hi), tooltip the same text (2026-12-22: the link address is built in the staff-only chunk, so no public page carries a console address), same tab. Event `admin_storefront_edit_clicked { slug, from: card|product }` (spec 12).
- **Tests:** `apps/web/test/admin-edit.test.ts`, `apps/api/test/admin-catalogue-role-leak.test.ts`, `apps/web/e2e/admin-edit.spec.ts`, audit rows `SHOP-CARD-ADMIN`, `SHOP-ADMIN-EDIT`, `PDP-ADMIN-EDIT`.

## Vehicle segments (2026-11-25, spec 02 "Vehicle segments")

Admin → Catalogue has a closable panel "Vehicle segments": for each of the eight segments the English and Hindi name, English and Hindi description, order and a "Shown to shoppers" switch, one Save per row (conditional on `version`, 409 "someone else changed this" reloads; audited `vehicle_segment.updated` with old and new values). Switching a segment off hides its chip, tag and home tile; the products keep their rows. The product editor's "Fit & specs" tab has a "Vehicle segments" checkbox group with its own Save (`PUT .../segments`, product version; audited `product.segments_updated`). The home layout editor lists "Shop by vehicle" among the sections (order and show). Search words: the kind "Vehicle segment" in Search words. Permission `products:write` for all of it (role-leak rows in `apps/api/test/admin-catalogue-role-leak.test.ts`). The demo admin works against this browser's storage (the panel says so) and changes the shop's chips only.

## Ustaad Network settings (2026-11-26, spec 23 § 15, task G1)

> **2026-12-24:** every row changes something. Rules the code always enforces and switches without a feature behind them are gone from
> this screen (spec 23 § 15 "Rules that are not settings", § 21-SET), and with them the read-only "Locked" look of a registry row; the
> three locked items that are not registry keys (staff final approval, the Sponsored label, the distance bands) stay. A test fails when a
> setting of either registry is read by no code (`packages/shared/test/settings-are-read.test.ts`).

Admin → **Network settings** under a sixth side-bar group **Ustaad Network** (`/admin/ustaad`, real sign-in only;
the community manager console of G2 joins the same group). Screen (`components/portal/admin-ustaad/`):

- **Who can open the network** card first: three radio cards (Off · Staff preview · Open, default staff preview,
  `ustaad.adminAccess` texts) with the current mode as a badge; a change joins the other unsaved changes and is
  always confirmed before it is saved.
- **Ten sections** (`?sec=` keeps the place; select on phones, a list from tablet width): General, Levels & badges,
  Verification, Posts & media (incl. Q&A and Learn), Smart correction, Location & zones, Feed & counts, Promotions,
  Moderation, Jobs. Every key of the registry (`@mechdost/shared/ustaad/settings`) is one row: label, one-line help,
  range and default, unit, the control (switch, number, choice), "Changed" badge, the error at the row (texts
  `ustaad.admin.lbl_* / help_* / opt_* / unit_*`, en + hi, unit test). The screen runs the server's invariant check
  (`ustaadSettingInvariant`) on the edited set, so "hide below 4", "every 7", weights not adding up to 100 and "auto
  correction without a protected word" show at the row before Save.
- **Locked, read-only** (lock badge, never sent): staff final approval (SR-8), the "Sponsored" / "प्रायोजित" label
  (SR-41), the distance bands 2 / 5 / 10 km (SR-29), and the locked switches (mechanics only, minor report restricts,
  never charge job seekers, adult attestation). "Decided later" (job card, trade prices, udhaar) shown greyed.
- **One save bar** (the Admin → Settings bar): unsaved count, Discard, Save. All changed keys go in one
  `PATCH /v1/admin/ustaad/settings` (invariants on the merged set, compare-and-set per key, all or nothing); a stale
  version reloads the values and says so. The access switch, switching the network off, switching jobs or
  promotions off and a video above 180 s open one confirm dialog listing them. A video above 180 s also asks for a
  reason code (founder request · training videos · a short trial); only a super admin can choose one.
- **Lists** in their sections, each in an admin card with a table and one inline form (Add / Edit, Save / Cancel,
  no modal): level rules, badges (typed rule), hashtags (merge into another: posts, questions and followers move,
  the old slug becomes an alias), word lists (protected and spelling fixes in Smart correction; banned, personal
  details and blocked link sites in Moderation; scam phrases in Jobs), report reasons ("Something else" always on),
  cities (open or close the network per city), promotions (draft → scheduled → ended; never edited while live;
  the label is not a field), tutorial cards and coach-marks (pictures and narration once the media upload is ready).
  On a phone a list scrolls sideways inside its own table box, never the page (2026-11-26 fix: the box contains
  its screen-reader text); the on/off badge never breaks inside its word. Row actions are read with the row's name
  in the page language: the Hindi text on /hi (`nameHi`, `titleHi`, `labelHi`, `textHi`), else the text staff
  typed, marked as user content (word-list phrases, hashtag slugs; `rowName` / `RowLabel`, unit test
  `apps/web/test/admin-ustaad-tables-hindi.test.ts`).
- **Who:** super admin edits everything; community manager and ops read (a read-only note, controls disabled);
  marketing reaches the promotion routes only (the page itself needs `ustaad:read` or `ustaad:settings`, so a
  marketing screen for promotions is open, see questions). Every change writes `audit_log` (`setting.saved`, one
  row per key, the reason code on the video row; `ustaad.<entity>.<action>` for the lists) and the events
  `admin_ustaad_settings_saved`, `admin_ustaad_invariant_refused`, `admin_ustaad_access_changed`,
  `admin_ustaad_table_saved` (server) and `admin_ustaad_change` (client).
- **Community console (task G2, 2026-11-26; spec 23 § 21g):** the same page and switcher gain a Community group:
  Queue (reports by clock, filters by reason / where / city, blurred audited files, the conversation only through
  an audited read, decisions with a reason code, remove/warn/restrict/ban confirmed, "Waiting for approval" for
  four-eyes bans), Holds (release or remove), Appeals (link a `REQ-…` ticket, decided by someone who took no part),
  Verify (B's queue, owner link), Members (handle search, history, restrict / ban / lift with four-eyes; never a
  phone or email), Takedowns and legal holds, Reserved names, My actions (own audit rows). Capabilities from
  `GET /admin/ustaad/console` hide what the API would refuse; community managers are city scoped, have no
  exports and no `audit:read`. Events `admin_ustaad_console_viewed {section}`, `admin_ustaad_console_action
{action, outcome}`. `?section=verify` opens Verify (Partners › Applications notice).

## "Your savings" controls (2026-11-26)

- Settings → Store: **Show “Your savings” to customers** (`customers.savings_enabled`, global, default on). Off hides
  the order-page block, the cart estimate and the account card (the API answers `enabled: false`); the ledger keeps
  being written.
- Content → **Savings wording** (en + hi side by side): `savings.order` and `savings.account` must keep `{amount}`
  (an override without it falls back to the default), `savings.cart` is the cart row label; up to 160 characters.

## Usage & limits (2026-11-26, founder: "list the storage and stuff … give me warnings when we are about to exceed the free limits")

- **Who:** verified staff with an all-cities `settings:read` grant (super admin, operations manager) read the page and
  may press **Check now**; changing a limit, the thresholds or the recipients needs `settings:write` (super admin).
  A city manager gets 404 (platform-wide data, like Admin → Errors); other roles 403. Real sign-in builds only
  (`REAL_SIGN_IN_ONLY`); System group of the side bar, lucide `Gauge`; `components/portal/admin-usage-api.tsx`
  loaded with `next/dynamic`.
- **What:** one card per provider (Cloudflare R2 for Ustaad media, Supabase, the server, Resend) with its status
  (Measured / Not set up / Could not be read / Partly read) and one row per metric: name, "Estimated" label where the
  number is our own count, "X of Y" with the level badge (OK / Warning / Critical + percent), a bullet bar
  (`role="meter"`, the warning and critical marks drawn on it and stated in one line of text above the cards), a
  30-day sparkline (inline SVG, no chart library) with a "Daily values" table behind a disclosure, and **Edit** for
  super admins (inline form: limit in GB or count, empty = default; "Send warnings for this"). Below the cards the
  warning settings: warning % and critical % (whole numbers, warning lower), up to 10 email recipients (empty = every
  super admin with a confirmed email), email language. Operations managers see the settings as text.
- **API:** `GET /v1/admin/usage` (`UsageView`), `POST /v1/admin/usage/check` (rate limits `usage_check` 6/h per
  person and `usage_check_all` 12/h overall; returns the view), `PUT /v1/admin/usage/limits/{metric}`
  (`{limit|null, alerts, expectedVersion}`), `PUT /v1/admin/usage/alerts` (`{warnPct, criticalPct, recipients,
emailLocale, expectedVersion}`); compare-and-set on `version`, 409 when stale, audit rows `usage.limit_saved` and
  `usage.alerts_saved`. Measurement, alert rules and providers: runbook `monitoring.md` "Usage & limits".
- **Analytics:** clicks `admin_usage_check_now`, `admin_usage_limit_edit`, `admin_usage_limit_save`,
  `admin_usage_alerts_save`; server events in spec 12.
- **Tests:** `packages/db/test/usage.test.ts`, `apps/api/test/admin-usage.test.ts`, `packages/shared/test/usage.test.ts`,
  state-audit row `API-ADM-USAGE`, `e2e/state-audit/usage.shots.ts` (`playwright.usage.config.ts`).
- **Later:** a recovery note when a metric drops back; Upstash and Supabase egress numbers (need other keys).
- **Since 2026-12-02** this page keeps the 70 % warning (bell + email); the 90 % critical goes through System health
  (WhatsApp + email + bell), below.

## System health and ops alerts (2026-12-02, founder: "warn me … at 90% … WhatsApp and email both; … anything that might break our system, our website or API")

- **Where:** top of Admin → Usage & limits (`/admin/usage`), section "System health" (`components/portal/admin-ops-health.tsx`,
  inside the already dynamically loaded usage page; no new route). Same people: all-cities `settings:read` read
  (super admin, operations manager); `settings:write` (super admin) edits. City manager 404, other roles 403.
- **What:** about 25 monitors in six groups (free plans and budgets, server and worker, database, emails and WhatsApp,
  API, payments and certificates). Each row: name, reading in words ("92%", "15 min", "5 days left", "yellow"), level
  badge (Healthy / Warning / Critical / Not measured / Off: text, not colour alone), thresholds, last checked, last
  alert, "Muted until …". Super admins: **Edit** (inline form: warning, critical, "Check this"; minutes for
  seconds-based checks, percent for rates; empty warning = critical only) and **Mute** (1, 4, 12, 24 or 72 hours) /
  **Unmute**. "Who gets the alerts": WhatsApp numbers (E.164, up to 5; masked for readers) and "Send to WhatsApp from"
  (critical only / warnings and critical), plus counts of the server's own lists. "Recent alerts": the last 20 sent or
  held back, with each channel's outcome. No primary button in the section (the page's primary stays Check now).
- **API:** `GET /v1/admin/ops-health` (`OpsHealthView`), `PUT /v1/admin/ops-health/monitors`
  (`{code, warn|null, critical, enabled, expectedVersion|null}`; warning before critical in the monitor's direction),
  `PUT /v1/admin/ops-health/mute` (`{code, hours 0-168, expectedVersion|null}`), `PUT /v1/admin/ops-health/recipients`
  (`{whatsapp[], whatsappMinLevel, expectedVersion}`). Compare-and-set, 409 when stale; audit rows `ops.monitor_saved`,
  `ops.monitor_muted`, `ops.monitor_unmuted`, `ops.recipients_saved` (numbers masked in the audit row).
- **Monitors, thresholds, channels, rules, the outage watchdog and how to test:** runbook `monitoring.md` "Ops alerts and
  System health" and "Outage watchdog". Decision 2026-12-02 in `decisions.md`.
- **Tests:** `packages/shared/test/ops-alerts.test.ts` (decision rules, copy within Meta's variable rules),
  `packages/db/test/ops-alerts.test.ts`, `apps/api/test/ops-alerts.test.ts` (sender fallback, no PII in logs, database
  watch, CLI, watchdog decision, routes).
- **Analytics:** clicks `admin_ops_monitor_edit`, `admin_ops_monitor_save`, `admin_ops_monitor_mute_open`,
  `admin_ops_monitor_mute`, `admin_ops_monitor_unmute`, `admin_ops_recipients_save`; server events in spec 12.

## COD requests (2026-11-26, founder ruling "cash on delivery only on request")

Admin → **Customers** → **Cash-on-delivery requests** (`apps/web/src/components/portal/admin-cod-requests.tsx`, below
the customer blocks; loaded with the section only). One status at a time (Waiting first, oldest first; decided ones
newest first, "Show more" by keyset). Each card: customer name and masked phone (unmasked only with
`customers:read_pii`), PIN and city, asked date, reason (code shown in words), the customer's note (user text), their
delivered and cancelled/rejected order counts, a "Verified Ustaad" badge. Actions: **Approve** (optional personal limit
per order in ₹, the lower of it and the city cap counts; optional end date, end of that day IST), **Turn down** (reason
code: `insufficient_history | unverified_details | rto_history | area_not_supported | risk_signals | other`), **Take
back** on an approved one (reason code: `cod_refused | misuse | customer_request | risk_signals | other`); each opens an
inline form with Cancel (Escape closes, focus returns). Result in a polite status line; a changed row (409
`STALE_COD_REQUEST`) refreshes the list.

API: `GET /v1/admin/cod-requests?status=&cursor=&limit=`, `POST /v1/admin/cod-requests/{id}/approve|reject|revoke`
(strict bodies with `version`), permission **`customers:cod_approve`** (ops manager; city manager for its city; super
admin), verified staff, 120 decisions an hour per staff member. City scope: requests carry the city of the PIN they
were asked from; another city's request is a 404 and the queue lists only the grant's cities. Staff cannot decide
their own request (403 `COD_SELF_DECISION`). Every decision writes `cod_request_events`, an audit row
(`cod_request.approved|rejected|revoked|expired`) and an analytics event, and tells the customer (bell + email, en + hi:
`cod_approved`, `cod_rejected`, `cod_revoked`, editable under Notifications → Emails).

Switches (who may pay cash): Settings → **Payments** (`checkout.cod_everyone` with a risk warning when turned on,
`checkout.cod_approved_customers`, `checkout.cod_ustaad_verified`, `checkout.cod_ustaad_min_level`,
`checkout.cod_min_order_paise`, `checkout.cod_min_items`, `checkout.cod_request_reapply_days`), per city with the
all-cities value as fallback. The demo shows the three switches on the COD requests card (its "everyone" starts on,
Q-COD-3). Spec 03 § Cash-on-delivery eligibility has the rule.

## Delivery section (2026-11-26, spec 24; backend built, screens not built yet)

New section **Delivery** (en + hi, city-scoped, `delivery_agents:manage` and `delivery_jobs:assign`):
Applications (partner applications of kind `delivery_agent`), Invites (create, revoke; email + WhatsApp), Agents (list,
detail, edit, status with reason, rating), Documents (audited view, verify or reject with reason), Jobs queue (needs an
agent / offered / active / failed, timers, ranked suggestions, offer, withdraw, failure decision retry or return,
audited overrides, switch an order to the shop), Shop delivery mode (requests, approve or reject, set directly),
Payouts (record, reverse, list, CSV; `delivery_payouts:manage`, finance and super admin), KPIs. The `delivery.*`
settings show under Admin → Settings → Partners until the section has its own settings screen.

## Delivery (2026-11-27, spec 24)

Operations group → **Delivery**: jobs queue with ranked agent suggestions and timers, applications and invites,
agents (status with history, documents with an audited view, rating), manual payouts (record, correct with a
reversing entry, CSV), shop delivery-mode requests and the per-city settings (real builds: Settings → Partners). The
order card shows the delivery timeline. Spec 24 § Web screens.

**Admin → Delivery (2026-11-29, QA batch DC).** Job filters are outlined chips with open-job counts (`GET /v1/admin/delivery/job-counts`); invite, revoke, retry and send-back confirm inline with a summary; Verify on a rider document is enabled only after the document was opened in this session; Requests tab has "Change a shop's delivery directly". Spec 24 § 21.

## My Garage (2026-11-29, spec 01 "My Garage", spec 14)

Admin section **Customers' vehicles** (until 2026-12-25 "My Vehicles", before that "My Garage"; `/admin/garage`, real sign-in only; side bar group Operations; `portal.nav_garage`, `portal.adminHeader_garage`; texts `adminGarage.*` en + hi, namespace in the admin layout's `ClientMessages`). Four tabs (`aria-pressed` buttons; a person sees the tabs their permissions allow):

- **Owner flags** (`garage:review`): the queue of owners' flags on workshop entries (part check, odometer reading, job record), "Waiting" or "Decided". A row shows what was flagged, the vehicle (make, model, last four of the plate only), the workshop that wrote it, the reason code and the owner's note. One primary action, **Review**, opens a panel in place (Cancel, Escape): keep the entry (flag dismissed, an odometer reading counts again) or remove it (flag reviewed), with a reason code from the shared list. A job record cannot be removed (financial record): only kept. Removing a **part check** writes an append-only `vehicle_part_check_reviews` row (the check is never edited or deleted; `latestChecksMany` skips it); removing an **odometer reading** calls `voidOdometerReading` (the vehicle falls back). The owner gets an in-app notice (`garage.flag_kept` / `garage.flag_voided`, en + hi) and the workshop's people get `garage.entry_voided` on a removal. One decision per flag (409 `FLAG_DECIDED`).
- **Odometer** (`garage:review`): suspect workshop readings with the previous trusted reading and the distance of the 30 days before; Review opens count it (`confirm`) or remove it (`void`) with a reason code. Not-suspect readings are 404 here.
- **Parts catalogue** (`garage:manage`): per vehicle kind, edit the names (en + hi), km and month intervals, severe-use factor (10-100 %), new / warn / limit values in the part's own unit (hundredths stored), safety flag, `confidence` (verified / verified second source / MechDost estimate) and whether owners see it. The segment, code and unit are not editable. A saved row is marked **Edited by staff** (`updated_by`), so `pnpm db:seed:garage-parts --update` leaves it alone. Compare-and-set on `version` (409 `STALE_VERSION`), audit row `garage.part_saved`.
- **Paper reminders** (`garage:manage`): lead days (one to four, largest first, 1-365) and "only commercial vehicles" per paper kind; audit row `garage.paper_rule_saved`. The reminder sweep reads them.

API (`apps/api/src/routes/admin-garage.ts`, verified staff, 120 requests a minute per person, `Cache-Control: no-store`): `GET /v1/admin/garage/parts?segment=`, `PUT .../parts/{id}`, `GET .../paper-rules`, `PUT .../paper-rules/{kind}`, `GET .../flags?status=open|resolved&cursor=`, `POST .../flags/{id}/resolve`, `GET .../odometer-reviews?status=`, `POST .../odometer-reviews/{id}`. Bodies strict (no mass assignment).

**Permissions and scope (decision 2026-11-29):** two new permissions, `garage:manage` (super admin, catalogue manager) and `garage:review` (super admin, operations manager, support agent). There is no `catalogue:write` and `products:write` is about products, so a named permission keeps the catalogue editors and the flag reviewers separate. Vehicles belong to no city, so both need an **all-cities** grant (`requireAllCities`; a city-scoped grant gets `SCOPE_REQUIRED`); city managers do not get them. Customers, workshops, finance and marketing get 403 before any data is read.

State audit: model row `API-ADM-GARAGE` (tabs x full / empty / error x panel closed / open), fixtures `e2e/state-audit/api-mode/garage-fixtures.ts`, checklist regenerated.

**Bay lamp pull cord switch (2026-12-04, small touches 8A):** Admin → Settings → Catalogue, `garage.bay_light_cord` ("My Garage: pull the cord for the bay light", on by default, global only). On: the garage bay's lamp is switched by dragging or tapping its cord and the light is remembered on the customer's device. Off: the lamp exactly as before (tap the lamp, nothing remembered). Sent as `bayLightCord` on `GET /v1/me/garage/full` (missing = on); the browser demo keeps its copy in `demo/garage-rules.ts` (Admin → Settings in the demo).

**Vehicle photos switch (2026-12-02):** Admin → Settings → Catalogue, `garage.vehicle_photos_enabled` ("My Garage: real vehicle photos", on by default, global only). Off: every garage bay shows the drawings and no photo credit line. A single model's photo is taken down by moving it to `gaps` in `packages/db/seed/vehicle-photos/manifest.json` (and regenerating the credits file).

**Owner photos (2026-12-08, founder; spec 01 "My Vehicles: Add vehicle v2 and the owner's own photo"):** a fifth tab
**Owner photos** (`garage:review`) in Admin → My Garage (`components/portal/admin-garage-photos.tsx`): the newest owner
vehicle photos first (thumbnail through a 10-minute signed link, the owner as a short pseudonymous reference — the
first 8 characters of their id, never a name or phone — vehicle type, status and cut-out outcome), filters **Shown** /
**Hidden**, cursor paging. One action per row: **Hide** with a reason code (`not_a_vehicle`, `nudity`, `abuse`,
`personal_data`, `other`) and an optional note (≤ 300); compare-and-set on the photo's version, audited
(`garage.vehicle_photo_hidden`), an append-only `vehicle_photo_events` row, and the owner is told in the bell
(`garage.photo_hidden`, "Your vehicle photo was removed"). A hidden photo is never served again; the owner can add
another. API: `GET /v1/admin/garage/owner-photos?status=live|hidden&cursor=`, `POST
/v1/admin/garage/owner-photos/{id}/hide`. Switch: Admin → Settings → Catalogue, `garage.own_photos_enabled` ("My
Vehicles: owners' own photos", off by default until the private R2 bucket exists (2026-12-09), global only). Off: no "Add your photo" and no own photo in the garage
answer or the bay (files stay stored; on again shows them). The cut-out engine is not an admin setting yet: it is the
server variable `VEHICLE_CUTOUT_PROVIDER` (only `off` today) until the founder picks one (Q-VPH-1); then a setting
follows with the real choices (no switch without an engine behind it).

**"Verified since" switch (2026-12-03):** Admin → Settings → Service, `workshops.verified_since_chip` ("Workshops:
“Verified since” year", on by default, global only). Off: the public workshop answers carry `verifiedSinceYear: null`,
so finder cards show "Location checked" and the workshop page "Location checked by MechDost" again (spec 06). Takes
effect within about 30 s on the API and the workshop page (`Cache-Control: max-age=30`, web fetch `revalidate: 30`);
a browser or proxy may serve a stale answer up to 120 s more (`stale-while-revalidate=120`). Test
`apps/api/test/workshop-verified-since.test.ts`.

**Order-placed receipt switch (2026-12-04):** Admin → Settings → Orders, `checkout.receipt_print_animation` ("Checkout:
receipt that prints on “Order placed”", on by default, global only). Off: the success screen is the plain "Thank you!
Your order is placed." banner (and the plain online-payment panel) as before. Sent as `receiptPrint` on
`GET /v1/orders/{code}` (read on every order answer, no cache), so it takes effect on the next order page load. The
browser demo has its own copy in Admin → Settings (demo order rules). Spec 03 "order-placed receipt".

**Coins moment switch (2026-12-04):** Admin → Settings → Orders, `orders.coins_earned_animation` ("Orders: coin rolls
out of “Delivered”", on by default, global only). Off: a delivered order's Coins rows stay, without motion or sound.
Sent as `coinsMoment` on `GET /v1/orders/{code}` (no cache: next order page load). Demo copy in the demo order rules.
Spec 20 "Coins moment on the order page".

## PIN areas (2026-11-29, spec 15 "PIN boundaries")

Admin → Settings → Service area group → **PIN areas** (real sign-in builds). A city's PINs (city code input) with: polygon yes/no,
source (Department of Posts 2025 or uploaded by staff), size in km², and per row **Replace outline** / **Add outline**: an inline form
(no modal; Cancel closes it) taking one GeoJSON Polygon, MultiPolygon or Feature. The API (`GET /v1/admin/pincode-areas?city=`,
`settings:read`; `PUT /v1/admin/pincode-areas/{pincode}`, `cities:manage`, city-scoped, 404 for a foreign PIN) repairs with
`ST_MakeValid`, then requires a valid shape of 0.01 to 2,000 km² with at most 50 parts, covered by the city's service circle
(`radius_km` around its centre). The write is compare-and-set on `version` (null = first outline), marks the row `admin` and
`admin_edited`, and writes an `audit_log` row (`pincode_area.replaced`). Errors are codes (`PINCODE_AREA_GEOJSON | _INVALID | _PARTS |
_SIZE | _OUTSIDE_CITY`, `STALE_PINCODE_AREA`) with en + hi messages. Analytics: `admin_pincode_change {action: area_replaced}`.
**Later:** editing the outline on a map (draw, move edges, preview neighbours).

## AI usage & cost and Chatbot (founder 2026-12-01)

Two real-sign-in sections (`src/lib/sections.ts` REAL_SIGN_IN_ONLY; `admin-nav-permissions.ts`; side bar groups System and Content).

- **AI usage & cost** (`ai_cost`, permission `ai_cost:read`: finance + super admin; `components/portal/admin-ai-cost-api.tsx`, from
  `GET /v1/admin/ai-usage`). Three tiles (today, this week from Monday, this month; IST) with ₹ total (two decimals, `formatINR`) and
  calls; a per-feature table for the chosen period (calls, input, cache read, cache write, output tokens, ₹; every feature listed,
  zero rows included); a 31-day bar chart (inline SVG like the Usage sparkline, plus a table of the values in a disclosure; Recharts
  is not a web dependency yet, so none was added); a card with the assistant's daily ₹ cap and message cap linking to Admin →
  Settings; footnote "estimates from token counts x price table at ₹{inrPerUsd}/USD". Read-only, no primary action.
- **Chatbot** (`chatbot`, permission `assistant:manage`: super admin; `admin-chatbot-api.tsx`, `GET /v1/admin/assistant?suggestions=all`).
  Tiles (last `days` days: free share = free/(free+AI), estimated ₹ saved, AI ₹ cost, suggestions waiting, thumbs up/down); tabs
  Suggestions (pending cards with question, count, average cost, answers per style, consistent badge; **Approve and publish** opens
  one inline editor prefilled from the suggestion, **Dismiss**; automatically added ones listed below without actions), Answers
  (search, topic filter, source badge seed/admin/suggestion/auto, active switch, "Many thumbs-down" badge from
  `stats.flaggedFaqIds`, Edit, Add answer) and Notes (facts for the model, never shown to customers). The editor validates with the
  shared `FaqEntryInput` schema (one phrasing per line; link must be a site path); writes carry `expectedVersion`; a 409 shows
  "changed meanwhile" and reloads. Helpers and their tests: `src/lib/admin-ai-view.ts`, `test/admin-ai-view.test.ts`.
- Analytics clicks (`data-track`): `admin_ai_cost_period`, `admin_ai_cost_caps_edit`, `admin_chatbot_tab`, `admin_chatbot_add`,
  `admin_chatbot_approve_open`, `admin_chatbot_dismiss`, `admin_chatbot_toggle`, `admin_chatbot_edit`, `admin_chatbot_save`.
- UI state audit rows: `ADM-AICOST`, `ADM-CHATBOT`, `ASSIST-PANEL` in `e2e/state-audit/model-api.ts` (real API harness; the mocked API
  fixtures for these states are still to be added to `e2e/state-audit/api-mode/fixtures.ts`).

## Catalogue → Vehicles (founder 2026-12-01)

Panel in the Catalogue section (real sign-in), permission `categories:write` (super admin, catalogue manager); the API
checks it on every call (`/v1/admin/vehicles/*`, no-store, per-user limit, verified staff). Two tabs: **Makes and
models** (choose a make or search; edit or add a make: name, Hindi name only if the brand uses one, search words,
"listed first for" types, order, shown; edit or add a model: name, type, body, fuels, years, approximate, popular,
shown) and **Vehicles people typed** (open / added / dismissed; most typed first; "Add to catalogue" opens the model
form prefilled and creates the make if new; "Dismiss"). Every write is compare-and-set on `version` (409
`STALE_VERSION`), audited (`audit_log` entity `vehicle_catalogue`), records a server event, and marks the row edited so
the seed's `--update` never overwrites it. Public picker lists refresh within about 7 minutes of an edit.

## Search: pages and features (founder 2026-12-02, spec 02 "Site navigation")

Admin → Layout (real sign-in) shows, under the home layout, the header search's pages: every built-in destination
(collapsed rows: shown in search on/off, name in English, name in Hindi, extra search words separated by commas) and
"Your own links" (code, path inside the site starting with one `/`, both names, words; at most 20). One Save
(compare-and-set; `content:publish`, all-cities grant; `content:write` reads). Problems are named in place
(`SEARCH_NAV_INVALID`: shape, too_many, custom_id, custom_duplicate, custom_href, custom_title). Saved changes reach
the site within a minute (cache tag `site-layout`). A link into `/admin` or `/partner/…` is shown only to that role
(path-prefix rule), so it cannot leak to customers. Component `apps/web/src/components/portal/admin-search-nav-api.tsx`
(lazy); audit action `search_nav.saved`; event `admin_search_nav_saved`.

**Items inside admin pages (2026-12-06).** Staff also find the meters and checks of Usage & limits, every Settings
category and setting, and the Delivery and Roadside tabs from the header search ("Usage and limits › Resend emails this
month"); spec 02 "Items inside admin pages". Hiding or renaming a section here hides or renames its items too. The
targets carry stable ids (`lib/admin-anchors.ts`); the admin frame scrolls to, focuses and briefly marks the item.

## Admin access from one table; mechanics, workshop changes, shop payouts (audit batch B, 2026-12-02)

- **What each role sees.** `packages/shared/src/admin-access.ts` is the one table of sections, panels (tabs/cards
  inside a section) and gated buttons, each with its permissions and, where the API needs it, an all-cities grant
  (Errors, Usage, customer accounts, My Garage, the seller agreement, Usage → Check now). The side nav, the Delivery
  tabs (finance opens on Payouts; ops never sees Payouts), Roadside (Settings for `roadside:settings` only), Partners
  cards (Invites `partners:write`, Price requests `prices:approve`, Agreement `agreements:publish` = super admin only,
  founder 2026-12-03),
  Customers (a city manager sees COD requests only), and the buttons read it through `useAdminPanels` /
  `useAdminCan` (one `/v1/me` per admin frame; nothing gated shows while it loads). Pinned to the API by
  `apps/api/test/admin-access-matrix.test.ts` (every staff role × every entry) and `apps/web/test/admin-nav-permissions.test.ts`.
- **City pickers** list `GET /v1/admin/scope/cities?permission=` (the role's own cities; "All cities" only with an
  all-cities grant; per-city-only values such as roadside settings never offer it). Settings without
  `settings:write` are read only.
- **Content, policies, layout.** A city manager saves drafts for its city; a publisher sees "Draft waiting to be
  published" and its save publishes the draft. Publish / take down / restore need `content:publish`. The home layout
  is live on save, so it is read only without `content:publish` (Q-ADM-B1).
- **Partners → Mechanics (API).** Approved mechanics in the staff member's cities with standing, reason and the last
  five changes; Pause / Suspend / Resume with a reason code and the note the mechanic reads (`partners:approve`).
  Suspended = no Mechanic Network access (Q-ADM-B2). Migration 0141. Tests: `packages/db/test/mechanic-standing.test.ts`,
  `apps/api/test/admin-mechanics.test.ts`.
- **Partners → Workshop change requests.** The waiting pin / GSTIN requests (`GET /v1/admin/workshop-changes`,
  `partners:read`); Approve, or Turn down with a reason the workshop sees (`partners:approve`).
- **Partners → What MechDost owes shops** (`payouts:read`, finance + super admin): read-only list with kind and IST
  date filters, "Only this shop", total, "Show more", and **Download CSV** from `GET /v1/admin/payouts/entries.csv`
  (same filters, 5,000 rows, admin export rate limit).

**Site-wide motion switches (2026-12-04, founder picks 5B and 6B):** Admin → Settings → Store, one switch per small
animation that lives on many pages, all on by default and global only: `motion.wrong_code_shake` ("Sign-in and payment:
the field shakes on a wrong code or failed payment") and `motion.account_menu_grow` ("Header: account menu grows from
the avatar"). Off: exactly the earlier behaviour. One registry `packages/shared/src/motion-switches.ts`; the public
`GET /v1/site/motion` answers `{ switches: { wrongCodeShake, accountMenuGrow } }` (no sign-in, `Cache-Control` 60 s /
CDN 300 s, global per-IP API limit); the website reads it in the locale layout (cached under the `site-layout` tag,
which the API refreshes right after a motion switch is saved) and writes the switched-off names on
`<html data-motion-off="…">`; a failed answer keeps them on. The browser demo has its own copy in Admin → Settings
(browser storage `mechdost-demo-motion`), read at use time. Adding a switch = one registry entry + its setting + en/hi
label and help. Tests: `apps/api/test/site-motion.test.ts`, `packages/shared/test/motion-switches.test.ts`,
`apps/web/test/motion-switches.test.ts`. Design system "Small touches 5B and 6B".

**Mechanic mode (2026-12-08, PROPOSED; spec 23 § 4c):** Admin → Settings → Store, two global switches:
`site.mechanic_mode` ("Mechanic mode: mechanics see a mechanic site", default off) and `auth.mechanic_landing_network`
("Mechanic mode: land on the network after sign-in", default on). Public `GET /v1/site/mechanic-mode` → `{ enabled,
landing }`; saving either refreshes the website's `site-layout` tag; a city value is refused. Off: today's site for
everyone. Tests: `apps/api/test/site-mechanic-mode.test.ts`.

**Add-to-cart flight switch (2026-12-05, founder pick 1B):** a motion switch in the same registry (`addToCartFlight`)
whose setting keeps its catalogue key, `catalogue.add_to_cart_animation` ("Shop: product photo flies into the cart", on
by default, global only), so it is listed under Admin → Settings → Catalogue (the registry allows any setting key; the
demo row takes the same category through `categoryOfKey`). Off: the first add turns the button into the stepper at
once, as before. Carried like the others (`switches.addToCartFlight`, `<html data-motion-off>`, cache refreshed on
save). Spec 02 "Cart motion".

**Where the first order offer is shown (2026-12-25, founder):** two on/off settings under Catalogue, on by default, for the whole site: `catalogue.offer_on_shop_pages` (the band on the shop, category and search pages and the line on product pages) and `catalogue.offer_in_cart` (the card, its line in the total, the empty cart). A save shows on the website at once. The home block keeps its switch in Home layout; the coupon itself is paused in Coupons. Spec 03 "The launch offer on the shop and in the cart".

**Cart count switch (2026-12-05, founder pick 2B):** motion switch `cartCountBump`, setting `cart.count_animation`
("Shop: cart count pops when it changes", on by default, global only); a `cart.` key placed under Catalogue by
`KEY_CATEGORY`. Off: the header cart's number changes at once, as before. Same carrier as the others.

**Small touches 4A, 4C, 7C on the same registry (2026-12-04, founder picks):** keys keep their own names but are motion
switches like the others (`MOTION_SWITCHES` names in brackets): `ui.save_tick_animation` [`saveTick`] ("Everyday Save
buttons: tick and “Saved” after saving", Store; **default OFF since 2026-12-10**, listed in `MOTION_DEFAULT_OFF`; the wishlist heart never shows it); `garage.vehicle_added_animation` [`vehicleAdded`] ("My Garage:
“Vehicle added” moment", Catalogue; off parks the new vehicle in the bay at once); `catalogue.wishlist_heart_animation` [`wishlistHeart`] ("Shop: wishlist heart pop and slide-away", Catalogue, 2026-12-15: the pop and ring on save, the heart emptying and the row sliding away on the wishlist page, the empty heart's beat; off = the heart changes at once and the row leaves without motion); `ui.undo_toast_timer_bar` [`undoBar`]
("Undo messages: rise in with a bar for the time left", Store). Their reduced-motion form is the same state shown at once, so they
read `motionSwitchOn` / `useMotionSwitchOn` (`apps/web/src/lib/motion.ts`: the switch only) instead of `motionOn`;
"off" renders the markup from before. Design system "Small touches 4A, 4C, 7C"; e2e `apps/web/e2e/small-touches.spec.ts`.

## WhatsApp AI auto-reply settings (2026-12-06, spec 18 "WhatsApp channel")

Admin → Settings → Support: **WhatsApp AI auto-reply** (switch, default off; switching on asks for confirmation,
`risk_waAutoreplyOn`), **WhatsApp AI test numbers** (new setting kind `phones`: up to 10 numbers in +91… form, typed
comma-separated; while the list has numbers only they get AI replies; the audit log masks them), **No AI replies after
a hand-off for** (hours, 1–168, default 12). Labels and help in en + hi. The FAQs, notes, ₹ cap and message caps are
the existing Chatbot / AI settings, shared with the web chat.

## My account (2026-12-08, founder: "how do i even open the profile section if im admin?" → "yes build the admin my account section")

`/admin/account` (side bar, home group; header account menu → **My account** next to the console link, staff with a
live staff session only). Every staff role (`ADMIN_SECTION_ACCESS.account = null`), real sign-in only; about the
signed-in person only, nothing takes another person's id.

- **Profile** (the customer profile card, reused through slots): name, language (`PATCH /v1/me`, version-checked,
  audited); email read-only with a "Verified" / "Not verified yet" line and the existing verify card (resend, check
  again); there is no email change flow, so none here. Phone read-only: it carries the staff sign-in code.
- **Your access** (`GET /v1/me/access`, read-only): own staff roles with their city (or All cities) and the date given,
  the latest two staff sign-ins (password + phone code, from the `auth.staff_signed_in` audit rows) and "Not you? Go to
  Sign out of all devices". Roles change only in Admin → Staff.
- **Security** (the customer card): change password (current, new, confirm; the sign-up rules; `POST /v1/me/password`)
  and Sign out of all devices. No account deletion request (staff accounts are closed by a super admin). After a
  password change the new session has no staff second step, so the card says so and offers one action, **Sign in
  again** (password + phone code), which returns to this page.
- **Where you're signed in** (the customer card, `/v1/me/devices`): staff sign-ins carry the device row like customer
  ones; ending a device or all other devices now drops the person's cached sessions on this API instance at once, so an
  ended staff session cannot make one more admin call there (before: up to the 60 s session cache).
- **Notifications**: one link to the notification centre (`/notifications`, every role's bell choices). Dark mode and
  language stay in the header account menu.
- Cards sit one heading level under the section title (h3, blocks h4); the Profile region holds the form only.
- Analytics: `admin_my_account_viewed {roles, cityScoped, hasPrevious}`; clicks `menu_my_account`,
  `admin_my_account_not_you`, `admin_my_account_resignin`, `admin_my_account_notifications`.
- Tests: `apps/api/test/me-access.test.ts` (self-only, 404 without a staff role, 403 STAFF_2FA_REQUIRED, unknown query
  keys 400, rate limit, no-store), `apps/api/test/devices-api.test.ts` (ended staff sessions refused at once),
  `apps/api/test/admin-access-matrix.test.ts` (every staff role reads its access), `apps/web/test/admin-my-account.test.ts`,
  state-audit row `API-ADM-ACCOUNT`.

Security review follow-ups (2026-12-08): on this page a password change always signs the other devices out (the box is
hidden, a note says so); a staff sign-in that cannot write its device row is refused with 503 so every staff session is
listed and can be ended; see decisions 2026-12-08 "security review follow-ups".

## Open Chhattisgarh settings and queue tag (2026-12-09)

Settings (Orders and Payments, Service, Roadside categories): `orders.remote_pincodes_enabled`,
`service.remote_pincodes_enabled`, `roadside.remote_pincodes_enabled`, `checkout.remote_shipping_paise`,
`checkout.remote_delivery_days_min/max`, `checkout.remote_cod_enabled` (labels and help in en and hi). The orders queue shows
an "Outside delivery area" tag and a filter checkbox.

**Owner photos: Allow a new photo (2026-12-09, security review):** a hidden photo blocks new uploads of its vehicle for
`garage.own_photo_hidden_block_days` (Admin → Settings → Catalogue, "My Vehicles: days without a new photo after a
hide", default 30, 0 = none). Under **Hidden**, rows still blocking show "Allow a new photo" (`POST
/v1/admin/garage/owner-photos/{id}/allow-new` with the photo's version; `garage:review`, all cities, audited
`garage.vehicle_photo_block_cleared`, event `hide_cleared`); the list carries `hideClearedAt`. Hidden photos' files are
deleted 90 days after the hide by the worker (the row stays, `files_purged_at`).

## Sell on order (2026-12-09, founder)

- Settings (Admin → Settings → Catalogue): `catalogue.sell_on_order_enabled` (default on), `…_days_min` (2), `…_days_max` (4).
- Admin → Orders: "Sell on order" tag on each part and a "Show only sell-on-order parts" filter; the routing suggestions say
  whether a shop lists the brand/category; `GET /v1/admin/orders?sellOnOrder=true|false`.
- Admin → Catalogue → "Sell on order" tab (`GET /v1/admin/prices/sell-on-order?city=…`): the prices that are orderable only
  because no shop can sell the pack now (derived on every read, keyset-paged). The price import (`pnpm db:prices:import`)
  saves `NO_SHOP` rows into it. The price form sends the price of a pack no shop sells and lets the server decide (fixed 2026-12-26:
  the browser refused it with "No shop sells this pack here" although the server saves it).

### Open Chhattisgarh: who acts on courier orders, and what admin cannot edit yet (2026-12-09)

- A courier order belongs to the fulfilment city (Raipur): its `orders.city_id` is that city, so a Raipur `city_manager`
  (and any staff with `orders:route` for that city) routes, rejects and cancels it; a manager of another city does not see it.
- Admin cannot edit a single courier PIN yet (switch it off, rename it, give it a free-delivery threshold): the admin PIN list
  is city-joined and lists only local PINs. Only the global switches (`orders.remote_pincodes_enabled`,
  `service.remote_pincodes_enabled`, `roadside.remote_pincodes_enabled`) and the courier charge, window and COD settings exist.
  Per-PIN control of courier PINs is a follow-up (add to the PIN list with the `remote` mode shown).

## Staff alerts and shop messages (2026-12-10, founder)

Admin -> Notifications -> WhatsApp is grouped by who receives the message: **Messages to customers**, **Messages to shops and
workshops**, **Alerts to staff**. Each event keeps the existing card (on/off, English and Hindi text with preview, Meta approval
status). The staff group holds `staff.application_new`, `staff.order_to_route` and `staff.order_back` (utility, Approve or Route
button plus View). They start off and send only after Meta approves a language and an admin switches the event on. Bell texts of
shop messages (new order to accept, offer ending, cancelled, delivery decisions) are edited in the Messages tab and shop emails in
the Emails tab; the group help says so. Each staff member turns their own alerts off in Admin -> My account ("WhatsApp alerts", default on,
`users.staff_wa_alerts`, API `GET/PUT /admin/me/whatsapp-alerts`, own row only). Security of the buttons: spec 13 "Actions from WhatsApp".

- `roadside.mechanics_enabled` (2026-12-10, spec 22 "Responder kinds"): per city, default off; lets approved mechanics with roadside on be offered roadside jobs by staff and count as nearby help.

## Notifications: approval message for new partners (2026-12-10, founder)

Admin -> Notifications lists one new WhatsApp event, **Application approved (shop, workshop or mechanic)** (`partner.application_approved`),
with the usual on/off switch, English and Hindi text and live preview (placeholders `{{1}}` kind, `{{2}}` application code). It stays off
until staff switch it on after Meta approves the template. The bell message (Messages tab) and the email (Emails tab,
`application_approved`) are editable like the others. Spec 10 "Approval notices".

## Admin shell (2026-12-13, founder: "i do like this admin portal ui design u can directly ship it")

Replaces the earlier grouped side bar and the Overview tiles (2026-11-24, 2026-11-25). Code: `apps/web/src/components/portal/admin-ia/`.

- **Frame.** Top bar (logo, search/palette, theme, language, sign out); ONE side tree that always shows Home and all six workspaces
  (Operate, Partners & people, Catalogue & offers, Storefront & messages, Money & insight, System) as collapsible groups with their waiting
  counts, each listing its sections with badges, the current section listing its own parts; sticky, own scroll. Any section is one click in
  the same workspace and two from another (open the group, pick the section), never via the top of the page. No top workspace bar
  (founder: keep removed). The storefront chrome and the page title block are hidden while the admin is open (CSS, `html[data-admin-ui]`);
  the h1 stays for screen readers. Phones: bottom bar (Home, Order routing, Support inbox, Search, More) and the same tree in a drawer;
  every opened panel closes with X, backdrop and Esc. Selected = fill or underline, never a tick.
- **Tree table.** `trees.ts` `ADMIN_TREE`, pinned by `admin-ia-trees.test.ts` to `ALL_ADMIN_SECTIONS` (a new section must be placed).
  Sections the staff member may not open never show (`sectionsFor` from the shared access table; the API still refuses).
- **Counts and badges.** One poll of `GET /v1/admin/overview` (limited to the staff member's cities and permissions; a queue the
  person cannot read is `null` and absent), shared by the tree badges, the header chips and Home. New field `roadsideNeedDispatch`
  (`roadside:read`, status requested or offered, city-scoped). Refunds waiting and checking, price requests, support, reviews,
  applications, services, orders (need routing, awaiting shop, in progress) are the others. The browser demo computes the same queues from
  its stores.
- **Parts and `?tab=`.** A section with several panels declares them in code (`useSectionParts([{id,label,count}], preferred)`) and wraps
  each panel in `<Part id>`. The header shows them as a tab row (under 1024 px), the tree nests them under the section; one part shows at a
  time; the chosen part is `?tab=<id>` (Home rows, the palette and shared links use `partHref`). Built for Orders (API and demo; ids
  needs, awaiting, done, delivered, rejected, cancelled, returned), Partners (list, prices, invites, agreement, changes, payouts, history)
  and Notifications (customer, shop, staff, budget, history). Sections without declared parts show all their panels, as before.
- **Home and the search (Ctrl/Cmd+K):** rebuilt on 2026-12-25, see "Admin usability, stage 1" below. The Home described here before (rows,
  "In progress" counts, order value, one card per workspace) is what `ui.admin_home_today` off brings back.
- **Page anatomy** (shared header): title, one-line purpose, queue chips, ONE primary action in the header slot (`AdminHeaderActions`), tab
  row, filter row (since 2026-12-25: one row, see "stage 2" below). The filter row is a text filter over the rows already on the page, how many match with
  Clear all and "Show all (n)" over 11 rows; calm mode folds paragraphs over 90 characters, nothing is removed. Interim: it reads
  the page's rows from the DOM; real per-section filters, a "More" menu for secondary actions, a "More filters" panel, a row detail
  side panel with sticky actions, settings as small titled cards and tables to cards on phones are NOT built yet (queued below).
- **Settings.** Category chips run across the full width, grouped by area (Selling, Partners & service, Messages & support, Platform);
  the duplicate "Settings" title is hidden.
- **Order cards** show the recommended shop and fold "Other shops (n)".
- **Strings** are in `adminShell` (en + hi) and `portal`; events: client clicks `admin_part_<section>_<part>`, `admin_tree_<group>_open|close`,
  `admin_palette_open`; the search's own event is in spec 12.
- **Shared real components (2026-12-13, round 2):** `list-filters.tsx` (`useListFilters` + `ListFilterBar`: search, up to 3 visible chips from the
  page's real filter dimensions, closable "More filters" group, removable chips, Clear all, result count, remembered per page in
  `md-admin-filters:<page>`), `more-menu.tsx` (`MoreMenu`: secondary actions and row kebab, Esc, arrows, focus return), `side-panel.tsx`
  (`SidePanel`: native dialog, own scroll, sticky action footer), `data-table.tsx` (`DataTable`: fixed column order, stacked cards under
  760 px), `settings-cards.tsx` (`SettingsCards`: rows grouped by key prefix into titled cards of at most 6, tuning groups collapsed under
  Advanced and opened by a change or an error). Applied: Orders on the API uses `ListFilterBar` for its two real filters (outside the
  delivery area, sell on order) plus a search over code, PIN and offered shop; Settings uses `SettingsCards`. **Converted sections (2026-12-14):** Refunds, Support inbox
  (API) and Roadside queue use all four for real: header with ONE primary button ("Review next", "Open next", "Dispatch next": it only
  opens the first listed row's panel, it never changes data) and a More menu (Refresh, Show more); `ListFilterBar` with search and 3-4 real
  chips (Refunds: overdue, paid by hand, I can approve, asked by MechDost; Support: mine, not assigned, overdue, WhatsApp; Roadside: not
  offered yet, offered, bill questioned, waiting over 10 min; filters AND, except Roadside's two status chips which mean "either"); a
  `DataTable` (status, identity, money/minutes right-aligned, age, row kebab; cards under 760 px); the detail in `SidePanel` with a sticky
  action footer, replacing in-place expansion. Money and state changes still happen only in the panel (Approve, Decline, Mark paid, Settle,
  Send reply, Resolve, Withdraw, Cancel keep their handlers, versions, permission checks and API calls). The panel stays mounted when closed
  so Esc, X and backdrop return focus to the row. "Mine"/"Not assigned" are answered by the API (`?assignee=`), the other chips filter the
  page. Events: `admin_refund_open|review_next|refresh|load_more`, `admin_support_open|open_next|refresh`,
  `admin_roadside_manage|dispatch_next|refresh`, `admin_filter_<page>_<chip>`.
  **Orders and Services (API), 2026-12-14:** same pattern. Orders: header primary "Route next" (opens the first listed order's panel; More: Refresh), chips outside the delivery area, sell on order, offered before, agent delivery (all AND) plus a search over code, PIN and offered shop; one `DataTable` per queue part (status, order, PIN, [offered to], items and total right-aligned, placed); the order card is now the panel body (items, offer history, ranked shops with one-click routing, delivery override), the footer holds "Cancel order" and "Reject with a message" whose forms open in the body. Services: header primary "Route next" ("Open next" on the active and closed views), chips at the customer's home, no workshop yet, waiting for the customer, two-wheeler, four-wheeler; table (status, request, vehicle, workshop, PIN, preferred day); the routing card is the panel body (customer, concern, ranked workshops with reasons, fallback list), the footer holds Reject and Cancel this request. Every action, version, permission and API call is unchanged. Events: `admin_orders_open|route_next|refresh`, `admin_services_open|open_next|refresh`.
  **Partners, Catalogue, Coins and Customers (API), 2026-12-14:** same pattern again.
  - **Partners → list** (`admin-partners-list.tsx`): ONE table for shops, workshops and mechanics (status, name, kind, place, PIN); header
    primary "Add workshop" (opens the create form in the panel), More: "Open first waiting", Refresh; chips Shops / Workshops / Mechanics
    (kinds combine as either), Waiting for approval, Paused or suspended (statuses combine as either), plus search over name, place, PIN, code.
    The row opens the kind's existing detail card unchanged in the panel (shop: profile, coverage, products, standing, warnings, members and
    "Activate now" in the footer; workshop: card with edit, standing, access; mechanic: card with standing, history, roadside switch). The
    old three stacked lists (`AdminShopsApi`, `AdminWorkshopsApi`, `AdminMechanicsApi`) were removed (dead-code clean-up 2026-12-17; their row and editor parts stay). Delivery agents have their own
    section; a city chip needs the API to send the city code with each partner row (shops and workshops only carry the city id) and is queued.
  - **Catalogue → products** (`admin-catalogue-list.tsx`): header primary "Add product", More: Import CSV, Refresh; chips Missing Hindi, No MRP
    and No photo (asked of the API: `missingHindi`, `missingMrp`, `missingPhoto`), For sale / Not for sale (status live or not), Price set, and
    one chip per category and the eight most common brands in the loaded rows; the Brands and ranges view still opens this list scoped to one
    brand or range. Table: select box (bulk bar unchanged), photo (48 px, `next/image` through the shop loader with `PHOTO_SIZES.thumb`),
    status, product, SKU, category, MRP from (right-aligned). The panel is a summary (photo, status, SKU, category, price) whose one action
    opens the existing full editor (texts, specs, sizes, photos, prices). `GET /admin/catalogue/products` now also returns `sku` (first active
    pack), `mrpFromPaise` (lowest active MRP) and `photo` (cover, same rule as the shop cards) and accepts `category` and `missingPhoto`.
    Stock is per shop offer, not a product property, so "in stock" is not a product chip: "For sale" means the product is live.
  - **Coins → activity** (`admin-coins-api.tsx`): header primary "Look up a customer" (focuses the account box above), More: Refresh; chips Coins
    added, Coins taken, the five ledger kinds (earned, used, returned, expired, staff change; either) and Today / Last 7 / Last 30 days (the
    shortest wins) over the loaded entries (50 per page, "Load more"); table of kind, what happened, customer (last 8 characters), signed coins
    (right-aligned), date; the panel shows the ledger entry (amount, date, order, expiry, customer id, the staff note) and its one action opens that
    customer's account (balance and adjust form) in the page. Account lookup and the adjust form are unchanged.
  - **Customers → accounts** (`admin-customer-view-api.tsx`): the shared search box is the server search (id `customer-q`), debounced 450 ms, from
    3 typed characters, newest answer wins, never kept in the filter memory (a phone number is not stored). Results in the table (name,
    masked contact, joined); the customer opens in the panel (profile, orders, requests, tickets, refunds, coins, consents, blocks with block and
    lift, unmasking audit as before). The header buttons "Search" and "Clear search" went on 2026-12-25 (the box stands
    right there, the newest accounts under it: "stage 2" below). No API change in this round: the route, its `customers:read`
    permission, the all-cities requirement and the masking are untouched, so the role-leak tests stand.
  - **Content, Layout and Notifications** keep their editor bodies; their header is the shared one (title, one-line purpose in `adminHeader_*`,
    the declared parts as tabs, no header action of their own), pinned by a test.
  - **Phone layout:** the admin shell reserves the bottom bar's height plus the safe area under the last control (`f-sticky-cover`, below).
    Events: `admin_partners_open|add_workshop|review_next|refresh`, `admin_catalogue_open|edit|refresh`, `admin_coins_open|refresh`,
    `admin_customer_search` (unchanged), `admin_filter_<page>_<chip>`.
- **Interim layer (DOM text filter, "Show all (n)"):** since 2026-12-25 only over a real list of more than eight rows (`hasListToFilter`, `filterBarStands`, see "Admin
  usability, stage 1"). Off (`hasOwnListFilters`, `admin-ia/list-filter.ts`) for Refunds, Support, Orders,
  Services, Partners list, Catalogue products, Coins and Customers accounts (real sign-in), and the Roadside queue tab. It is still rendered by the
  remaining list sections (Shops/Workshops are gone from Partners, but Quotes, Applications, Reviews, Coupons, Delivery, Staff, Audit, Garage,
  Ustaad, Errors, Usage, Exports and the other Partners parts: price requests, invites, agreement, changes, payouts), by the Roadside
  Settings tab, and by every browser-demo screen (the demo's lists are other components). It cannot be deleted yet; each remaining section
  leaves the layer by getting its own filter bar, table and panel.
- **Home feed.** `GET /v1/admin/overview/feed` (`adminQueueFeed`, `AdminFeedDto`): the oldest 5 waiting items per queue (orders needing routing,
  tickets, applications, roadside, refunds), scoped like the counts (a queue without the permission is null; items only from the staff
  member's cities). Home shows the 8 oldest across queues. Codes, kind code, PIN or amount only, never contact details.
- **Left to build (queued, same shared components):** the same list pattern on Quotes, Applications, Reviews, Coupons, Delivery, Staff, Audit and the
  Partners parts (price requests, invites, changes, payouts); a city chip for Partners (the API must send the city code); "More filters" as a bottom
  sheet on phones; settings as small cards; the Home item feed (needs list endpoints). When these are done the interim layer can be deleted.

## Admin usability, stage 1 (2026-12-25, founder: "im still not able to easily access it")

What he finds hard, in his order: finding things; reading the numbers ("charts and big figures at a glance"); too many clicks for daily jobs. The
shell of 2026-12-13 stays. Decision 2026-12-25 "Admin: names, search, Home". No migration, no new dependency, nothing new for customers.

### Names

- **Mechanic Network** / "उस्ताद अड्डा" (was "Community and settings"), **Customers' vehicles** / "ग्राहकों के वाहन" (was "My Vehicles"; the customer's own
  page keeps that name), and **Refunds** stands in **Operate**, after Support inbox (was "Money & insight"). The first page is called **Home**
  everywhere. The header title is always the menu label. Addresses (`/admin/ustaad`, `/admin/garage`, `/admin/refunds`) and permission codes did
  not change. Pinned by `apps/web/test/admin-names.test.ts`.

### Every tab has an address

`/admin/<screen>?tab=<code>` opens the tab, also on Delivery, Quotes, Reviews, Customers' vehicles, Notifications (WhatsApp, Emails, Messages),
Chatbot and Analytics (`useTabParam` in `admin-ia/sub-sections.tsx`; their own tab row looks as before). Pressing a tab writes the address without
asking the server again. The Mechanic Network keeps `?section=<code>` and `?section=settings&sec=<code>`; Settings keeps `?cat=<code>`. All three now
follow the address while the screen is open (before, choosing another settings category in the search on the open Settings page did nothing).
Analytics also takes a preset: `?range=today|yesterday|7|30|90`. Not addressed: tabs one level deeper (the product editor's, the makes and models
inside Catalogue → Vehicles, the language and audience choices inside Notifications).

### The search (Ctrl/Cmd+K)

- **What it knows:** every screen, every tab above, every settings category, every single setting, every meter of Usage & limits, and every
  section of the Mechanic Network console. One index with the shop header's search for staff: `GET /api/admin-search/<locale>`
  (`lib/admin-search-index.ts`). The tabs and their words in English, Hinglish and Hindi are the table `lib/admin-search-places.ts` (server
  only); a test holds it equal to the tabs the screens declare, so a new tab fails until it is added.
- **How it matches:** the matcher of the shop's search (`matchDestinations`, with product words switched off): half words, typing mistakes,
  Hindi and Hinglish. Equal matches are decided by kind: screen, tab, settings category, single setting. At most 12 rows. The table of 86
  queries with their first result is `apps/web/test/admin-palette-search.test.ts`; a complaint "X finds nothing" becomes a row there.
  "whatsapp" finds the WhatsApp tab of Analytics first (who got a message, who wrote), the texts under Notifications second; "whatsapp
  template" goes to the texts.
- **Who sees what:** only what this person may open, by the shared access table. New rows in `ADMIN_PANEL_ACCESS`: `analytics.growth`, the five tabs
  of `garage`, the sections of `ustaad`; the matrix test asks the real API about each, for every staff role.
- **The list is drawn once it is final** (grey rows until then): no row moves under somebody who already presses Enter. When the index cannot be read
  or takes longer than three seconds, every screen is found by its name until the box is opened again.
- **An Enter that comes before the list is kept for it:** typed words and Enter open the first result as soon as there is one. Typing on or closing the
  box drops it, and an empty field keeps nothing. (Until 25 December such an Enter was lost, and the box just stood there.)
- **Empty box:** the places opened last on this device (at most 6, codes only, `md-admin-recent`), then every screen in the order of the menu.
  Cleared on sign-out, when a session ends and when another person signs in. What is typed is kept nowhere; since stage 3 (below) it is sent to the record search.
- **Records** (orders, customers, products and more): stage 3, below.

### Home

1. **Today:** orders today, order value today, new accounts today, visitors today. Each: a big figure, the change against yesterday in words with an
   arrow, seven small bars (today in the measure's colour, the days before in grey). "Show as a table" opens the same numbers day by day.
   A figure opens Analytics on today. Text says "so far" when today is behind, because it is compared with the whole of yesterday. Orders and value
   are the live numbers of `GET /v1/admin/overview`, asked every minute; the days before come from the dashboard (7 days) and the visitors report
   (`7d`), both kept two minutes by the API and read once per visit to Home (again after ten minutes away or on a new IST day). So new accounts and
   visitors stand still while the page is open, and a short line beside the title says as of when. New: `series[].signUps` in the visitors
   report. Only staff with `analytics:read`; staff of one city see orders and value (accounts and visits carry no city). Sign-ins today left Home;
   they stand in Analytics.
2. **Needs attention:** whatever waits for this person here, two columns from 1024 px, **in the order of its urgency, not of its size**: orders to
   route, roadside, support, refunds, services, then the Mechanic Network's reports (they have a due time), and last the reviews. Every row opens the
   tab its number counts ("Refunds to check" opens Refunds, Needs attention). Since 2026-12-25 also partner applications, reviews, cash-on-delivery
   requests, bulk quotes that wait for our reply, workshops' changes, mechanics to verify, reports in the Mechanic Network and owners' flags on vehicle
   records, so Home never says "Everything is clear" over them. The badges of the menu and the chips of the headers follow the same rule. A role that
   reads no such queue gets "No work queues for your role".
3. **Waiting for you, oldest first:** a row opens the record itself: orders, support requests, refunds and roadside requests in their side panel
   (`?open=<code>`), a partner application at its card (`#application-<code>`), a workshop's change at its card (`?tab=changes&open=<id>`, named by the
   workshop, since the request has no code). The staff notices of the bell do the same for orders, support
   requests, refunds and roadside requests to send out. A refund's row shows its order's code (it showed the refund's internal id).
4. **In progress:** what waits for somebody else, plus unfinished sign-ups as a number. 5. **Workspaces.**

**A named record is found wherever it is** (`useNamedRecord`, `admin-ia/open-record.tsx`; review of 2026-12-25). The loaded list is only one place to look: a
remembered chip ("Mine"), a page that is not loaded or another tab leaves a waiting record out. So a record that is not in the list is asked for by
itself, and an open panel closes only when the person closes it or when their own action finished the record, never because a list changed under it.

**A panel belongs to one record.** A checkout's code can name several orders and several refunds. The first one found is written into the address by its own
code or id at once, so after "Approve" or "Route to" the panel never turns into the next one of the same checkout under the same button. The notices about a
refund carry the refund's id (`linkParams.refundId`); those sent before 25 December name the order, and the same rule covers them.

| Screen               | Not in the loaded list                                                                        | Filters the API answers                   |
| -------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Orders               | `GET /v1/admin/orders?code=<code>`: one order in any queue; a checkout's code = its first one | none (chips filter what is loaded)        |
| Support inbox        | `GET /v1/admin/support/tickets/{code}`                                                        | "Mine", "Not assigned" (`assignee`), tabs |
| Refunds              | `GET /v1/admin/refunds/{id}`; a notice knows the order only, so its link names the view       | the view (`?tab=`)                        |
| Partner applications | `GET /v1/admin/partner-applications/{code}`: its card stands above the list                   | none                                      |
| Roadside             | no answer for one request; the fifty oldest that wait are loaded                              | none                                      |

A record that is not found gets one line: "We did not find this one in the list. It may be settled, or further down."

At 1366 x 768 with seven kinds of work waiting, the first record stands above the fold, also when the comparison under a figure takes two lines (a larger
amount, or a system with slightly wider letters). `e2e/real/admin-home.api.ts` measures both and asks for 16 px to spare with two lines.

**Counts added to `GET /v1/admin/overview`** (null without the permission to act on them, not only to read, inside the person's cities, each equal to the list its screen opens
with, each on an index that was there; `packages/db/test/admin-overview-counts.test.ts`):

| Field                    | Permission              | Rows                                             | Index                                                  |
| ------------------------ | ----------------------- | ------------------------------------------------ | ------------------------------------------------------ |
| `codRequestsPending`     | `customers:cod_approve` | status pending                                   | `cod_requests (status, id)`                            |
| `quotesWaiting`          | `quotes:negotiate`      | new, or the customer wrote last                  | `quote_requests (status, city_id, updated_at)`         |
| `workshopChangesPending` | `partners:approve`      | status pending                                   | `workshop_change_requests (status, created_at)`        |
| `workshopsToFinish`      | `partners:approve`      | approved, invisible, the owner is done           | `workshops`, a small table read as a whole             |
| `verificationsPending`   | `ustaad:verify`         | in review: the proofs are there                  | `ustaad_verifications (status, created_at)`            |
| `networkReportsOpen`     | `ustaad:moderate`       | open or taken up, held posts included            | `ustaad_reports (status, due_at)`                      |
| `recordFlagsOpen`        | `garage:review`         | open; every city                                 | partial index of open `vehicle_record_flags`           |
| `signupsUnfinished`      | `signups:follow_up`     | one per number, not marked as sorted; every city | partial index of open sign-ups on `auth_code_attempts` |

Not counted, and why: suspect odometer readings (no index for "suspect and not reviewed"); delivery jobs without a rider (their index starts with the
city, so the count for every city would read the whole table each minute); vehicle photos (they show without a review); a rider's documents (they
stand inside the rider's record, there is no list to open); the chatbot's suggested questions (an idea, nobody waits). An appeal in the network is a
support request and counts there.

**Switch:** `ui.admin_home_today` (Settings → Store and company → Interface, global, on). Off: the Home before (`admin-ia/home-before.tsx`), loaded only then. The answer of
`GET /v1/admin/overview` carries it (`homeToday`): staff only, in no public answer (`apps/api/test/admin-setting-not-public.test.ts`), and Home changes on
open pages with the next poll. Until the first answer is there, Home shows grey blocks and asks for no report; when that answer fails, one message with
"Try again".

- **Off takes away:** Today with its two reports, the two columns, the order by urgency, the new "In progress". The old Home has its order by size, its
  own "In progress" with the order value, applications and reviews counted there, and the visitors of today.
- **Off leaves:** the names, the search, the addresses, the filter bar; the badges and header chips, which count applications, reviews and the seven new
  queues; and in the old Home itself the rows of those new queues, the right tabs and the rows that open the record.

### The filter bar

"Filter by name, code or phone" stands only over a list a person would filter (`hasListToFilter`, `admin-ia/list-filter.ts`; the test names every
screen). Gone from Analytics, the Mechanic Network (but for its two plain lists, Reserved names and My actions), Usage & limits, AI usage & cost, Exports and My account, and from the parts Home layout, Policy
pages, Seller agreement and Roadside settings: there it cut the page after eight rows ("Show all (16)" hid settings, and a meter the search jumped to
was not on the page). Since stage 2 also gone from Settings and the Audit log, and from every list of eight rows or fewer. An open quote is read whole.

## Admin usability, stage 2: the founder's window (2026-12-25)

Founder: "check each and everything in the admin section", "each and every filter and stuff", "its just bad bad". Two findings behind it: he works in a window of
about **1280 x 575 px** (a 1366 x 768 laptop), and the business is young, so almost every list is empty. Every screen has to be useful there and worth opening on a
quiet day. Decision 2026-12-25 "Admin: the founder's window". No migration, no new dependency, nothing new for customers.

### The header

One row on a laptop (`admin-ia/section-header.tsx`): title, waiting counts, one line of purpose, the one primary action, one "…" menu. Under it the screen's tabs; under
them a filter row only where a list needs it. **Measure: the content of every screen starts at 200 px or higher at 1280 x 575.** Meant is its **box**: the top edge of the
first thing one sees, a card, a table, a row of figures or a line of text; its first words may stand a card's padding lower. Not content: the header, the tabs, a filter
row, the dates of Analytics. The counters of Delivery are content: they are the numbers of the queue. The test (`e2e/real/admin-laptop-screens.api.ts`, one test per screen,
English and Hindi, what is behind a tab or a search included) asks for **184 px**, so 16 px stay free, and asks again with letters about 6 % wider, as Linux draws them. Measured on 2026-12-25 over
45 openings: 118 to 142 px without tabs, 169 with tabs, 178 under a list's own filters. **One exception:** Catalogue starts at 221, because its three views and the products' own filters do not fit in one row.

- **"Compact" and "Details"** left the header of every screen. Both live in the **"…" menu** as sentences that say what a press does ("Show all explanations" / "Hide long
  explanations", "Tighter rows" / "Normal rows"). A screen's own secondary actions stand above them in the same menu (`AdminHeaderActions menu`, `header-menu.tsx`),
  so there is never a second "…". The choice is kept per person on this device (`md-admin-calm:<account>`, `md-admin-compact:<account>`), and holds on every screen.
- **A tab somebody presses is a step:** Back returns to the tab before it, then to the screen before (parts in the side tree and tabs in the header alike; until 2026-12-25 the address was
  replaced and Back left the screen). The dates of Analytics, an opened record and a tab the page corrects by itself still replace the address, and so do the categories of Settings.
- **The interim filter** ("Filter by name, code or phone") stands **in the row of the tabs**, at its right end, and in a row of its own where a screen has no tabs. It stands only over a list of more than eight rows, what fits under the header in that window
  (`LIST_FITS`), and never beside a filter form of the screen (Audit log). The bare number beside it is gone; "Showing 3 of 22" with
  "Clear all" comes while something is typed (the chip that repeated the typed word is gone). What is typed belongs to the open tab: another tab starts with an empty box.
- **A list's own filters are one row** (`ListFilterBar`): search, up to three chips, "More filters", and while something is filtered "Clear all" and "Showing 3 of 22" in the same row. A chip that is on
  shows it by itself; only filters of the folded group are named again below. What is known about the whole list ("3 waiting, 1 overdue" in Refunds) stands at the end of the row.
- **The audit log** has one row over it, what happened, from, to, "Search" and "More filters"; what was changed, the entity, a code and the person are folded and still part of the search.
  "Only this person" on an entry opens the folded part. Before, seven fields pushed the first entry to 396 px.
- **One tab row** (`header-tabs.tsx`, `SectionTabs`) for every screen with tabs of its own: Analytics, Catalogue (products, brands and ranges, sell on order; without an address), Partner applications, Delivery, Bulk quotes, Reviews, Customers' vehicles,
  Notifications, Chatbot, and the states of the cash-on-delivery requests (`?tab=cod&view=approved`). Names in a line under the title, the open one dark and underlined. They
  stay on the page and out of the side tree (decision 2026-12-25, stage 1).
- **The side tree** has rows of 32 px for a mouse (44 px for a finger): Home, the six workspaces and one open group stand in 575 px without a scrollbar of their own. A section
  that lists its parts in the tree (Orders seven, Partners six, Catalogue six ...) is still longer and scrolls; the open entry is then brought into view. The parts stay in the tree the founder
  approved on 2026-12-13.
- **A status pill** never breaks from 760 px on; in a place narrower than its words it ends in "…", with all of them for a reader and in the tip. **Settings** shows one thing at a time (below); "Who can open the Mechanic Network" stands
  first in the network's own settings only, where it has been since 2026-11-26.

### Analytics at a glance

- **Tabs under the title, dates in the title's row:** Today, Yesterday, 7, 30, 90 days, and "Custom", which opens the two dates and the city in place. One range for all five
  tabs, Growth included (its own presets and "This month" are gone; own dates do the same).
- **Overview:** the days in words and what they are compared with; **four figures** with the change against as many days before, in words with an arrow (never red, "so far"
  while today runs); **one chart**, the others behind "More charts"; then the sections **in the order of the data**. With an order in the range orders and their value lead;
  without one visitors, new accounts, sign-ins and page views do. A section with nothing in it is no empty table and no flat chart: one sentence at the end names them.
  Reasons, sources and roles are ranked bars. Staff of one city see orders, value, first-time customers and service requests.
- **One meaning of "Visitors":** devices that allowed analytics, without our own (spec 12 "One definition of a visitor"). The funnel, visits, product views and searches of
  this page follow it since 2026-12-25; before, they counted our own phones.
- **Numbers never stand under other days than their own** (`lib/answer-for.ts`, all five tabs): with the press on another preset the old ones are gone; when the new ones cannot be read there is the
  message and "Try again", nothing else.
- **The change** is a second question to the same two endpoints for the days before. The API keeps each answer two minutes, and the open page as long again (`lib/report-cache.ts`, one person, one IST
  day), so the page says when it read them: "Numbers as of 8:31 pm, or up to 2 minutes older"; Home's "as of" is the same time.
- **Nothing in the chosen days:** the way to 90 days, for today, 7 and 30 days alike.
- **Switch:** `ui.admin_analytics_glance` (Settings → Store and company → Interface, global, on). Off: the page as it was (`admin-analytics-before.tsx`), loaded only then. It travels
  in the staff-only overview like Home's.

### Empty queues

Orders, Services, Roadside, Refunds, Support, Bulk quotes, Reviews and Delivery say one thing when nothing waits (`admin-ia/quiet-queue.tsx`): "No refund is waiting for approval.
The last one came in on 12 Nov 2026" with the way to the earlier ones, or "There has been none yet. 19 people signed up in the last 30 days" with "See who". Filters, counters
of zero and the primary button come back with the first row. "Mine" and "Not assigned" in Support are answered by the API, so with one of them on the filters stay.

The way leads to the tab the last one **stands in now**, never to a fixed "Closed" that may be empty as well; without such a tab there is no step.

`GET /v1/admin/overview/quiet?queue=<queue>` → `{queue, lastAt, lastTab, newAccounts}`, asked only by an empty screen. Permission: the one that reads the queue; `lastAt` in the person's
cities; `lastTab` is the `?tab=` code, decided by the very rules the list uses (`SERVICE_VIEW_SQL`, `REFUND_VIEW_SQL`, `QUOTE_VIEW_SQL`, `JOB_VIEW_STATUSES`), null for Orders and Roadside;
`newAccounts` null without `customers:read` for every city. Read newest first by primary key (uuid v7), in a read-only report with a time limit.

### Customers

Before a search the newest accounts stand there: name, masked contact, has ordered or not, joined; 25 at a time. `GET /v1/admin/customers?cursor=&limit=` (`customers:read` for every city;
masked for every role; `ordered` null without `orders:read`; the budget of the searches, 30 a minute). The same people the visitors report counts as new accounts, so "19 people signed
up" opens those 19. Index: `users_created_id_idx`, which was there.

### Partner applications

Two tabs with an address: **Waiting** (`?tab=waiting`, the longest wait first, each application open) and **Decided** (`?tab=decided`, newest first, one row each with "Details"). When none waits one line
says so. Trade and fleet applications follow the same split and show only when there are some. A card decided a moment ago keeps its place, with the decision, until the tab is left. The
API splits (`view=waiting|decided` on both lists), because a waiting application can stand on a later page. The notice about mechanics is one line under the list.

### Reading the admin without a limit

Spec 13 "Staff reading the admin".

## Admin IA proposal (2026-12-10, demo only; superseded by "Admin shell" above)

Two information architectures are built behind a demo switch for the founder's review: Option A (task-first Today home, side bar by job, badges)
and Option B (six workspaces, rail with the section's parts, feed home). Shared pattern: a sticky section header (title, queue counts, the one
primary action in the existing header slot) and one tab row of the section's own parts (`admin-ia/sub-sections.tsx` reads the blocks from the
page today; a production build should have each section declare them and support `?tab=`), a Ctrl+K palette over sections and settings
categories, settings categories grouped into four areas, phone patterns (A bottom bar + drawer, B two chip rows). Code in
`apps/web/src/components/portal/admin-ia/`. Decision 2026-12-10 and Q-ADMIN-IA-1..5.

## Status report settings (2026-12-13, founder)

Settings (global only, Settings page): `ops.status_report_enabled` (default on) and `ops.status_report_hours` (1 to 12, default 2).
The worker sends the report to the System health WhatsApp numbers every N hours between 08:00 and 22:00 IST and an email
summary at 22:00 IST (runbook `monitoring.md`). Both settings are labelled in English and Hindi like every setting.

### Support phone and WhatsApp number (2026-12-15, Q-AUDIT-1 item 7)

Company details (Admin -> Settings) has a third group, "Support phone and WhatsApp": `supportPhone` and `supportWhatsapp` (Indian mobile, 10 digits or +91, cleaned to 10 digits; empty keeps the built-in number in `lib/site.ts`; WhatsApp follows the phone when empty). Public `GET /v1/company` returns them with the other filled fields; `contactFor` (`packages/shared/src/company.ts`) derives the shown number, `tel:` and `wa.me` forms. The locale layout passes them to client components through `ContactProvider` (`useContact`, `useWhatsappLink`); Server Components call `contactFacts()`. Not yet moved: the API's assistant answers and the email footer still print the built-in number.

**Instagram page (2026-12-25, founder: "did u add the Instagram link on our website?").** The same group has the field `instagramUrl`, empty by default. Accepted: an https address of `instagram.com` or `www.instagram.com` that names a page (not a post, reel or search); stored as `https://www.instagram.com/<page>/` without what the app adds when a link is copied. Anything else is 422 `COMPANY_INVALID` with the field. While it is filled, the footer of every page has "Instagram" / "इंस्टाग्राम" beside WhatsApp and Call (Server Component, new tab, `data-track="footer_instagram"`), and the organisation's structured data on the home page names it (`sameAs`). Tests: `packages/shared/test/company-contact.test.ts`, `apps/api/test/admin-tier2.test.ts`, `apps/web/test/seo.test.ts`, browser `e2e/footer-instagram.api.ts` (320 and 1280 px, both languages and themes, empty again).

## Delivery and sign-up invite settings (2026-12-15, spec 18 "Part numbers, delivery answers and registered or not")

- **PIN codes with 1-day delivery** (`delivery.one_day_pincodes`, new setting kind `pincodes`: a list of 6-digit PIN codes typed
  with commas, spaces or new lines; at most 20; no repeats; global; category Payments; Hindi and English label
  and help). Default 492001, 492004, 492006, 492007, 492099. The WhatsApp assistant uses it to answer a customer who gives a
  PIN; it never prints the list.
- **Most sign-up invites per conversation** (`whatsapp.ai_signup_invites_max`, 0-10, default 3, global; 0 = never invite).
  Replaces the fixed "once per conversation".

## Price history switch (2026-12-15, founder)

Settings, Catalogue: `catalogue.price_history_enabled` (global, default on; en + hi label "Shop: price history on product pages" and help). Off hides the "Price history" link, its panel and the "Lowest price in the last 30 days" line everywhere (the public read answers no days); recording continues so history is complete when it is switched back on. See spec 02 "Price history on product pages".

## Admin Home in real sign-in (2026-12-16)

Home is `admin-ia/home.tsx`; the demo build and the switch off show `admin-ia/home-before.tsx`. Both use the same queues. Real sign-in reads `GET /v1/admin/overview` and `/overview/feed` through `ApiQueues` (`admin-ia/queues.tsx`, state in `queues-state.ts`: `loading`, `ok`, `failed`, plus `stale` and `feedFailed`). Home never says "all clear" unless the value loaded and the role reads at least one attention queue (`homeMode`). Audit rows `API-ADM-HOME` cover loading, empty, busy, failed, feed failed (since 2026-12-25 also seven kinds, only an application, days failed and the switch off) and the seven roles at 390, 768, 1024 and 1366 px, both themes and languages. Tests: `admin-ia-home-state.test.ts`, `admin-real-design-guard.test.ts`.

## Workshop applications in Partners › Applications (2026-12-17, Q111)

A workshop (`garage`) application card shows owner or manager, vehicles (`appVehicle_*`) and details, with **Approve** (`POST /v1/admin/partner-applications/{code}/approve-workshop`, `partners:approve`, `version` check, city scope 404) and **Reject** (reason code). Approve creates the workshop unpublished (complete and publish it under Partners › Workshops) and makes the applicant its `workshop_owner`; the applicant is told by WhatsApp, bell and email like other partners. Click id `admin_application_workshop_approved`. Tests: `apps/api/test/workshop-application.test.ts`, `packages/db/test/workshop-applications.test.ts`.

## Product ranking (2026-12-18, spec 02 "Boosts and Sponsored")

Catalogue -> Product ranking (real sign-in, `products:publish`): list of active, upcoming and ended boosts; inline form (product picker, city or all cities, boost or pin, strength, start and end, reason code, "Paid placement" checkbox with an internal "who paid" note); "End now" per boost. A paid placement shows a Sponsored tag to customers. English and Hindi, tokens only, no ticks for state, one primary action. Click ids: `admin_boost_new`, `admin_boost_save`, `admin_boost_cancel`, `admin_boost_edit`, `admin_boost_end`.

## Service types (2026-12-20)

Admin > Services > **Service types** (a part of the Services section, `?tab=types`): the list the Workshops tab, the Home row, the finder and workshop menus use. Per service: English and Hindi name, one line and included items, group, vehicles (bike/scooter, car), icon and colour from fixed sets, typical estimate range per vehicle class (clear it for "Cost after inspection"), usual time, popular tile 1 to 6 (each number once), order, on/off, and how many workshops list it. Needs `content:publish`; edits use the row version and are audited; a service is switched off, never deleted. The shine on the service button is the switch `ui.button_shine` (Admin > Settings > Services).

**Review request and honest counts (2026-12-23).** Settings, Notifications: `notifications.review_request_bell_enabled`, `_email_enabled` (both on), `_bell_days` (1), `_email_days` (5). Settings, Catalogue: `catalogue.proof_orders_enabled` (on), `catalogue.proof_orders_min` (20, never below 10), `catalogue.proof_bought_enabled` (on), `catalogue.proof_bought_min` (10, never below 5). En + hi label and help each. Emails `review_request_order` and `review_request_service` are edited in Notifications, Emails; the bell texts `review.order` and `review.service` like the other bell texts. Rules: specs 10 "Review request" and 02 "Honest counts".

## Sign-ups that did not finish (2026-12-24, founder)

**Admin → Customers → Unfinished sign-ups** (`?tab=signups`, `admin-signups.tsx`, loaded on demand, real sign-in only). For whoever calls people: super admin, operations manager, support agent (`signups:follow_up`, spec 13).

- **"Did not finish"** (default): sign-ups only, one line per number (its newest attempt), newest first. Left out: numbers whose owner is signed in by now, and numbers marked as sorted.
- **"All code requests"**: every attempt of the last 30 days, also new passwords and staff codes.
- **A line says** the number (a `tel:` link), how far it got, why it failed in our own plain words (never the code itself: a report can come from anybody), when it was asked for, phone or computer, English or Hindi site (which language to speak), how many codes were asked for or refused, and the account: none yet, begun (the last step failed), or ready. Less than ten minutes old: "may still be trying".
- **One action: Mark.** "Called" or "Sorted", plus what came of it: no answer, wants another call, helped to finish, the code never came, does not want an account, wrong number, our own test, something else. "Sorted" takes the line out of the first list and can be taken back in the second.
- **Nobody is called twice.** Two staff who mark the same line: the second is told, and sees the first one's mark. A new attempt of a number that was marked before says so on its line.
- **API:** `GET /v1/admin/code-attempts?view=unfinished|all&cursor=&limit=`, `POST /v1/admin/code-attempts/{id}/mark {markVersion, mark, note}` (409 `STALE_MARK`). Audit: `code_attempt.marked` (before and after), `code_attempt.numbers_viewed` (which list, how many full numbers); never a number.
- **States:** loading, empty with what it means, load error with "Try again", refused mark. Audit row `API-ADM-SIGNUPS`; spec `e2e/real/unfinished-signups.api.ts`.

## Notifications → Campaigns (2026-12-25, founder)

One WhatsApp message to many people, in batches (rules: spec 10 "WhatsApp campaigns"; how to: `docs/runbooks/whatsapp-campaigns.md`). A fourth tab on Admin → Notifications, `?tab=campaigns`, **owners only** (`ADMIN_PANEL_ACCESS.notifications.campaigns`: `customers:read_pii` and `notifications:manage`, both for every city). Others do not see the tab, its address opens the first tab for them, and the API answers 403. Found in the admin search by its name.

- **Three views, one address each:** the list, `&campaign=new`, `&campaign=<id>`. The browser's Back leads from a campaign to the list, at the same campaign.
- **The list:** every campaign with its state, why it stopped, the counts (on the list, sent, delivered, read, failed, said stop) and what its button brought (visits, sign-ups).
- **One campaign:** the next step, the people, the message, the cost, how it is sent, who it goes to and why we may write to them, and what happened, by whom.
  - **One main button by state:** Make the list (customers) → Start → Pause → Resume. A draft for an imported list shows the command to run instead; the command holds the campaign's name and nothing anybody typed, because a person pastes it into a shell. The reason and the sentence stay on the campaign. "Send a test to me" and "End for good" stand below, quiet.
  - Each button says in one line what it does, and asks once more **in the same place**, with the number of people and the cost for Start. No dialog. The focus goes to the question, and back to the button after Cancel; the answer is read out.
  - While something is in the way (no list, nobody left, no test that reached WhatsApp, no approval) there is no Start, and the page says what. The server also looks whether the picture is on the site when Start is pressed.
  - **How long it takes** stands above the pace: what Meta allows our number a day, how many days the list needs and until when, the last day of the message, and that people not reached by then stay unsent.
  - **The message** is shown as it goes out, in every language it has, the campaign's language first: picture, words, footer, button; with Meta's approval of each and the last day of its words when it has one.
  - **How it is sent:** people an hour, hours, days left out; changed in the same card until the campaign has ended.
- **A new campaign** is a form in the page. It makes a draft and sends nothing.
- **Phone numbers never appear**: not on the page and not in any answer of its API.
- While a campaign sends, the page reads again every 30 seconds.
- **API:** `GET|POST /v1/admin/campaigns`, `GET /v1/admin/campaigns/results`, `GET|PATCH /v1/admin/campaigns/{id}`, `POST /v1/admin/campaigns/{id}/{build|start|pause|resume|stop} {version}`, `POST /v1/admin/campaigns/{id}/test {language}` (10 an hour). A change somebody else was faster with: 409 `STALE_CAMPAIGN`. Pause and End take no version and never answer 409. Never cached. Audit rows for every press.
- **States:** loading, no campaign with one way on, load error with "Try again", refused press, each campaign state. Audit row `API-ADM-CAMPAIGNS`; spec `e2e/real/admin-campaigns.api.ts`; six lines in the Hindi crawl.

## Workshops that customers cannot see (2026-12-25)

Admin → Partners says why a workshop is not on the public page and whose turn it is; the steps are in spec 07 "A workshop's place". What an owner sends waits on Home like every other request (one count, `workshopChangesPending`, and a row that opens the request). After the owner's part, "Workshops to check or show" counts what still waits for staff. Setting `notifications.workshop_listing_enabled` (starts off) switches the owners' bell notices and emails.

## Admin usability, stage 3: records in the search, a price in two steps (2026-12-26)

Why: in his 1280 x 575 window the founder finds things hard and needs many clicks. Branch `feat/admin-usability-3`. No migration, no new dependency,
nothing new for customers.

### Records in the Ctrl+K box

`GET /v1/admin/search?q=` (3 to 80 characters, `no-store`; `apps/api/src/routes/admin-search.ts`, `packages/db/src/repo/admin-search.ts`,
schema `@mechdost/shared/admin-search-api`). At most 5 per kind, a heading per kind, under the screens.

| Kind             | Found by                                                                              | Needs (city scope of it)     | Opens                                                                 | Index                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------- | ---------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Orders           | code, a checkout's code, the last 6 characters; paid or cash orders only              | `orders:read`                | `/admin/orders?open=`                                                 | `orders_code_unique`                                                                                                                                |
| Service requests | code, last 6                                                                          | `service:read`               | `/admin/services?open=`                                               | `service_requests_code_unique`                                                                                                                      |
| Support requests | code, last 6                                                                          | `tickets:read`               | `/admin/support?open=`                                                | `support_tickets_code_unique`                                                                                                                       |
| Customers        | mobile (any usual way), email, start of a name: the customers screen's own search     | `customers:read`, all cities | `/admin/customers?tab=accounts&open=`                                 | `users_phone_last10_idx`, `users.email` unique, `users_name_prefix_idx`                                                                             |
| Products         | name, brand, SKU (3 letters or more), words of the English or Hindi text, part number | `products:write`             | `?price=` with `prices:write`, else `?product=` on `/admin/catalogue` | `products_search_vector_idx`, `products_name_trgm_idx`, `product_variants_sku_trgm_idx`, `part_numbers_normalised_index`, `products_brand_id_index` |
| Shops, workshops | name, English or Hindi                                                                | `partners:read`              | `/admin/partners?tab=list&open=`                                      | the city index (`shops_city_id_status_index`, `workshops_city_id_published_index`); the name is filtered, there is no name index                    |

- **The end of a code** is read only as the whole 6 characters of its random part: every code it can stand for (each city, each year since 2026,
  an order's parts `-1` to `-9`) is asked of the unique index. Fewer characters find nothing: that needs an index, not built.
- **One statement per kind, side by side.** A kind that fails says so ("Orders could not be searched") and the others still answer; the log
  gets the kind and the database's error code only.
- **A kind the person may not open is not asked and not named.** No staff role or none of these permissions: 403. A code is never handed to the
  customer search (it would say that an order exists).
- **What is typed** can be a phone number: it is in no log, event or audit row. The API's request log keeps the route, Caddy's access log drops
  the query string. Contact details are masked in the answer for everybody.
- **Limit:** `adminRecordSearch`, 30 a minute per account, a bucket of its own (on top of the staff reading budget). One question per pause of 250 ms.
- **In the box:** screens answer at once; records are added under them later, so the row the keyboard is on does not move. An answer for an
  older text is dropped. Enter opens the first row, and waits for the records when no screen matches. The count is said once, when the records are in.
- **Opening one record:** Services and Customers now keep the open record in the address (`?open=`); a shop further down than the loaded page is
  loaded until found.

### A price in two steps

- **Admin → Catalogue → Products**: the search box asks the server from three characters (`GET /v1/admin/catalogue/products?q=`, the same
  matching as above, over the whole catalogue, slug order, paged).
- **"Change price"** in the price cell (only with `prices:write`; action `price_set`) or a product in the admin search opens a panel
  (`?price=<slug>`): per pack the price now, the new price and the MRP side by side, then "Save city price". The same component and the same
  write as the editor's "Prices" tab (`admin-price-form.tsx`): same rules (never above MRP, never below a shop's price), version check and
  audit row `price.set`. PIN prices stay in the editor; "Open product" leads there. The city is one of the person's own for `prices:write`.
- Events: click `admin_catalogue_change_price`, `admin_price_saved` as before.

## Admin usability, stage 2: the menu folds, Settings shows one thing at a time (2026-12-26)

Founder, looking at Settings in his 1280 x 575 window: "Ok the admin looks better but could still be improved and the sidebar could be like toggleable so we can get
more space" and "And this page has too much in one man". Decision 2026-12-26 "Admin: the menu folds, one thing at a time". No new permission, nothing saved differently.

### The side menu folds (from 1024 px; below it nothing changed)

- One button at the top of the side menu (at the right end of the Home row; first in the rail) folds it to a rail of 44 px icons and opens it again. `aria-expanded`,
  `aria-controls`, **Ctrl+B** (not while typing), the shortcut in its tooltip. The content takes the width at once; no width is animated.
- **The rail** (`admin-ia/side-rail.tsx`): Home and one icon per group, with the name as tooltip and accessible name, what waits as a small number, the group of the
  open page by colour. A press opens the group's sections in a panel beside the rail: one at a time, focus goes in, closed by choosing,
  Escape (focus comes back), pressing outside or tabbing out.
- **Parts of a section** stand in the side tree, so while it is folded the open part is also a button beside the screen's title that opens the others.
- **Remembered per person** on this device (`md-admin-side:<account>`), beside "Tighter rows". The console is drawn only in the browser after the account is known,
  so its first frame already has the chosen width.
- Analytics events: `track('click')` ids `admin_side_fold`, `admin_side_open`, `admin_rail_<group>`.

### Settings

- **`/admin/settings`** is only the list of categories, under the four areas in two columns (one on phones), each with icon, name and one sentence, and the search.
  No setting below it and no "Applies to".
- **One category** (`?cat=<id>`, the address every link and search result already used): one row with "Settings" (back), the category's name as a button that opens a
  menu of the others, "Applies to" only where a setting of the category can differ by city (or a city is still chosen), and the search. The link to the category's
  other screen stands under the rows. From the list a category is a step (Back returns); between categories the address is replaced. A link to one setting
  (`#api-setting-<key>`) opens its category, a folded "Advanced" group included.
- **A row:** name, the first sentence of its help, the control. Under it, only when the **saved** value is not the default: "Changed, default: Off"; for a city's own
  value: "Set for this city, default: …" with "Use the all-cities value" (the only reset there is; an all-cities value has none, as before). An edit not saved yet says
  "Not saved". **"More"** holds the rest of the help, range, default, "Same in every city / Can differ by city", "Default value / Custom value" and, with a city, where
  the value comes from. Search still matches all of it.
- Groups with one setting share the first card, without a heading; the first card's heading is for readers only. Tuning groups stay folded under "Advanced".
- Choosing a category or going back while a city is chosen returns to "All cities" when the next view has nothing per city and nothing is unsaved.

The same fault elsewhere: the chart's sentence no longer repeats its title; an application no longer writes the business name under a title that is that name.
