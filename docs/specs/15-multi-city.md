# 15 · Multi-city

Status: decided (foundation in Phase 1) · Research: `../research/industry-features.md` §7

## Goal

Launch Raipur only, but make adding Durg/Bhilai, Bilaspur and other states an operations task, not a code change.

## Model

`states`, `cities` (slug, status live|coming_soon|paused, centroid, radius_km, timezone IST, launch_at), `zones` (optional polygons, GeoJSON), `pincodes` (pincode, city_id, zone_id, centroid, serviceable_for {parts_delivery, doorstep_service, pickup_drop, rsa}, cod_allowed), `settings` scoped by city (acceptance timeout, cancel/return windows, COD cap, fees), partner coverage (`shop_pincodes`, workshop radius), staff `city_ids` scope, `waitlist` (pincode, phone, interest) for non-live areas.

## Behaviour

- City selector in header (default Raipur; auto from pincode/GPS; cookie + URL param); storefront content and prices scoped by city; ISR keys include city.
- Serviceability check at address entry: point-in-polygon or pincode lookup; non-live → "Not serviceable yet — notify me" (captures demand analytics).
- Admin: city launch checklist page (anchor shops/workshops count, catalogue coverage, settings, templates), toggle live; all lists filter by city; city_manager role scoped.
- Analytics by city; "shops per pincode" density KPI.

## Launch playbook (admin-driven)

waitlist demand → seed partners → verify docs → catalogue coverage → settings → train partners on timer → soft launch 2–3 pincodes → monitor acceptance/time-to-accept → expand.

## Acceptance tests

Order in a paused city blocked; staff scoped by city cannot see others; pincode import validates; city switch changes prices/offers; an inactive PIN is refused by checkout, nearby workshops, service requests and new shop coverage (built 2026-11-14, see "PIN codes").

## Seller onboarding (2026-11-13)

Invites and applications belong to a city; staff see and decide only their cities' applications, invites and price requests. The delivery area offered at approval is the city's PIN codes; the default charge and days are operational settings. Nothing assumes Raipur: the demo pre-fills from the demo city's PIN list.

## PIN codes (built 2026-11-14)

User 2026-11-14: "do all Raipur PINs but make it admin configurable". Decision entry 2026-11-14 "Service-area PIN codes".

- **Data** (migration 0048): `pincodes` gains `locality_hi` (Hindi area name; `locality` is the English one — both or
  neither, 2–80 characters), `active` (master switch, default true), `inactive_reason` (code:
  `outside_service_area`, `not_launched_yet`, `no_partners`, `operational_pause`, `other`; `PINCODE_INACTIVE_REASONS`
  in `@mechdost/shared/geo`) + optional `inactive_note` (≤ 300; CHECK: active ⇔ no reason and no note),
  `source` (`seed` | `admin`), `free_delivery_min_paise` (spec 03 "Delivery charges") and `version` with its bump
  trigger. The per-service flags `serviceable_parts/doorstep/pickup` stay in the table, unread: `active` decides today.
  Rows are never deleted (orders, shops, workshops and applications reference them).
- **Serviceability:** an inactive PIN is treated like an unknown one — checkout quote / order `PINCODE_NOT_SERVICEABLE`,
  catalogue PIN prices (`pincodeKnown: false`), nearby workshops `PINCODE_UNKNOWN`, new service requests
  `PINCODE_NOT_SERVED`, default shop coverage at approval (active PINs only) and shop approval coverage (`COVERAGE`:
  "Some PIN codes are not served yet"). Existing orders, shop coverage rows and workshops keep working; a shop's or
  workshop's own address may be in an inactive PIN.
- **Admin API** (verified staff, city-scoped like settings: another city is 404):
  - `GET /v1/admin/pincodes?city=RPR` (or `?pincode=492001` = that PIN's city) — `settings:read`: every PIN with area
    en/hi, centroid, active + reason + note, source, free-delivery threshold, active shop coverage count, version.
  - `POST /v1/admin/pincodes` `{city, pincode, lat, lng, areaEn, areaHi, freeDeliveryMinPaise?}` — `cities:manage`
    (super admin, city manager for their city): 409 `PINCODE_EXISTS`; 422 `PINCODE_AREA` (Hindi must be Devanagari),
    `PINCODE_FAR_FROM_CITY` (> 150 km from the city centre); coordinates outside India are refused by Zod (400).
  - `PATCH /v1/admin/pincodes/{pincode}` `{city, version, centroid?, area?{en,hi}, freeDeliveryMinPaise?}` — only the
    given fields; 409 `STALE_PINCODE`.
  - `POST /v1/admin/pincodes/{pincode}/status` `{city, version, active: true}` or `{…, active: false, reason, note?}`;
    switching on needs a centroid (`PINCODE_NO_CENTROID`).
  - Every write: compare-and-set on `version`, `source = 'admin'`, `audit_log` (`pincode.added/updated/deactivated/
activated`, before/after). Client event `admin_pincode_change {action, reasonCode?}`.
- **Public API:** `GET /v1/cities/{city}/pincodes?locale=en|hi` — a live city's active PINs `{pincode, area, lat, lng}`
  (area in the requested language), 60/min per IP, `Cache-Control: public, max-age=300`. Unknown or not-live city 404.
  `GET /v1/geo/pincode/{pincode}?locale=en|hi` (2026-12-06, address forms) — one PIN's `{pincode, area, city|null,
state, serviceable}` (city/state/area in the requested language, Hindi falling back to English; `serviceable` =
  active and in a live city), same per-IP limit and cache; unknown PIN 404. Fills City and State in every address form
  (spec 01 "Address in parts"); it never decides anything, the saving or ordering route checks the PIN again.
- **Reference data:** `packages/db/seed/raipur-pincodes.json` (sources and choices: `docs/research/raipur-pincodes.md`),
  loaded with `pnpm db:seed:pincodes` (`--dry-run` validates the file only). Idempotent: adds missing PINs (active or
  off with their reason, as the file says), refreshes rows the seed added earlier when names/centroid differ, leaves
  `source = 'admin'` rows alone, never switches an existing PIN on or off, never moves a PIN to another city, never
  deletes; one transaction under an advisory lock; each change audited as `pincode.seeded` (actor `system`). A new
  city is created `coming_soon` (going live stays an admin action).
- **Web (real sign-in):** Admin → Settings → **Service area** (`components/portal/admin-pincodes-api.tsx`, loaded with
  `next/dynamic`; helpers `lib/admin-pincodes-view.ts`, unit-tested): city code, search by PIN or area (either
  language), each PIN with its area, status pill (Active / Off: reason), shops covering it and its free-delivery rule;
  Add a PIN code (primary), Edit (sends only changed fields), Switch off (reason code + note) / Switch on. Strings
  `portal.geo_api_*` (en + hi). The seller approval form (`admin-onboarding-api.tsx`) gets **Fill in all active PIN
  codes of this city** (from `GET /v1/admin/pincodes?pincode=<application PIN>`). Demo builds are unchanged.
- **Tests:** `packages/db/test/pincodes.test.ts`, `apps/api/test/pincodes.test.ts`, `packages/shared/test/geo.test.ts`,
  `apps/web/test/admin-pincodes-view.test.ts`.
- **Not yet:** moving a PIN to another city; per-service serviceability (`serviceable_*`); zones/polygons; a CSV import
  in the console (the seed file is the bulk path); the customer "not serviceable yet — notify me" waitlist UI.

### Review findings (2026-11-14, before merge)

- **Fixed:**
  - 492017 had the city centre as its point; it now uses Raipur Junction station (OSM).
  - The admin PIN routes are now in the middleware-bypass test.
- **Known, not fixed yet:**
  - The first `db:seed:pincodes` run treats the 5 pre-existing PINs as seed-owned. It names them and moves their centres to the researched points (audited), which is accepted.
  - An inactive PIN in workshop search says "unknown PIN".
  - Approving a partner whose own PIN is inactive gives a generic error.
  - Out-of-scope staff can learn which city a PIN belongs to (the data stays 404).
  - The demo seed overwrites admin-edited PIN rows (only if `db:seed:demo` is re-run on live).

## Home servicing per city (2026-11-15)

`service.home_fee_max_paise` (settings registry, global with per-city override, default 50 000 = ₹500, hard DB cap 50 000): the highest visit fee a workshop of that city may set (`FEE_ABOVE_CAP`; also checked at booking, so a lowered cap blocks bookings of a workshop still above it until it lowers its fee). Home listing and booking are city-scoped like workshops (the PIN of the address decides the city; a workshop in another city is `WORKSHOP_OUT_OF_AREA`).

## City values in the admin (built 2026-11-15, admin next tier part 2)

Admin -> Settings gets a city picker (the cities in the staff member's `settings:write` scope). With a city chosen the screen lists only settings that are not `globalOnly`, marks each "Same as all cities" or "Set for this city", saves overrides with `PUT /admin/settings/{key}` (`city`) and removes one with the clear route ("Use the all-cities value"). `GET /admin/settings/cities` feeds the picker. The home layout (`site.home_layout`) can also be set per city: a city with no row inherits the all-cities one. Company details are global (one legal entity). Server event `admin_setting_city_changed { key, action: overridden|reset }` (and `admin_layout_published.scope`).

## Notify me: PIN waitlist (built 2026-11-15, catalogue tier 2 item 7; migration 0068)

- **Table `pincode_waitlist`** (this is the `waitlist` of the data model, built without a phone column): one row per (signed-in customer, PIN), status `waiting|notified|cancelled`, unique (user, PIN), version/updated_at triggers. The PIN need not be in `pincodes` (people ask about places MechDost has not listed). No contact data is copied: the notice goes to the account.
- **Rules:** signed in with `account:write` AND a verified phone or email on the account (`CONTACT_NOT_VERIFIED`, 403); no guest form and no typed email or phone (strict body, `{pincode}` only), so nobody can make MechDost message an address they typed (anti-relay rule). A PIN that is served now (in `pincodes`, active, city live) is refused (409 `ALREADY_SERVICEABLE`). Joining twice is one wait; at most 5 waiting PINs per person (422 `WAITLIST_FULL`, checked under a lock on the user row). Rate limit 20 writes/hour/person.
- **Routes:** `GET/POST /v1/me/pincode-waitlist`, `DELETE /v1/me/pincode-waitlist/{pincode}`; admin `GET /v1/admin/pincode-waitlist` (`cities:manage`, city scoped: city managers see the PINs of their cities, PINs with no city only all-cities staff): per PIN waiting, told, city, area (en/hi), "served now", oldest wait, plus the total. Audit rows `waitlist.joined|left`; events `waitlist_joined|left|notified` (the PIN, never the person's contact).
- **Telling people:** the worker (every 5 minutes, `notifyServedWaitlist`) finds waiting rows whose PIN is now served and, in one transaction per person, marks the row `notified` and writes the bell notice `account.pin_served` (push per their choices; transactional category because they asked for it; en/hi texts under `notify.account_pin_served`). Told once.
- **Web:** a "Tell me when MechDost reaches this PIN code" button under a saved address that is not served (Account -> Addresses and the checkout/booking address picker, lazy-loaded), with the waiting state and "Stop waiting". Admin -> Settings shows the demand table under Service area.
- **Not built:** email or WhatsApp for the "now served" message (needs a template and consent, Q142), a CSV export of the demand, a public "we are coming to your area" page.

## Roadside assistance coverage (2026-11-24, spec 22)

Roadside is covered per city by `rsa_city_settings.pincodes` (each must be an active PIN of that city), not by the reserved `serviceable_*` PIN flags (still unread). A request resolves its city from its PIN code; hours are IST per city; a city with no settings row is off.

## PIN boundaries (2026-11-29, migration 0128)

`pincode_areas`: one row per PIN (PK and FK `pincodes.pincode`, `city_id`), `geom geometry(MultiPolygon,4326)` with a GIST index
and CHECKs (`ST_IsValid`, not empty), `source` (`dop_2025` | `admin`), `attribution`, `active`, `admin_edited` (= source is admin),
`version`, `created_by`. RLS on, anon/authenticated revoked, version and updated_at triggers. Never deleted.

- **Source and licence:** Department of Posts, Government of India, PIN boundaries 2025 (GODL-India, commercial use
  allowed with attribution), taken from the BharatViz mirror; the mirror itself states no data licence (Q-PIN-2). The
  attribution string is stored on every seeded row. The file is simplified, hence the 150 m border rule (spec 06).
- **Seed:** `pnpm db:seed:pincode-areas [--dry-run] [--update] [--file <geojson>]` loads `packages/db/seed/raipur-pincode-areas.geojson`
  (36 features, two per PIN, merged into one MultiPolygon). Add-only; only PINs already in a live city; `--update` refreshes
  rows staff did not replace; staff-replaced rows are never touched; the report names active PINs still without a polygon.
- **City scope:** every PIN belongs to one city; adding another city means adding its PINs and polygons, no code change.
- Known gaps: 492006, 492007, 492011, 492017 have no polygon; 492002 and 492005 are point-like. Q-PIN-1.

## Open Chhattisgarh (2026-12-09, migration 0154)

Founder: "we need to keep the mechdost open to all pincodes man so we can start the sales". Every Chhattisgarh PIN code
(281 since 2026-12-10, seeded by `pnpm db:seed:cg-pincodes`, source `research/cg-pincodes.md`) is orderable.

- **Model.** `pincodes.served_mode` (`local` | `remote`) and `pincodes.fulfilment_city_id`. A `remote` row has `city_id`
  NULL (so city-joined code refuses it unchanged) and a fulfilment city (Raipur today). `orders.remote_delivery` is the
  snapshot. A city claims PINs later by setting `city_id` + `served_mode = 'local'`; nothing else changes.
- **What a PIN is promised** (`pinDelivery`, `GET /v1/geo/pincode/{pin}` field `delivery`): `local`, `courier` (window
  and charge from admin settings) or `unavailable` (`outside_state` | `unknown` | `switched_off`).
- **Orders.** Offer = best shop of the fulfilment city ignoring `shop_pincodes`; charge `checkout.remote_shipping_paise`;
  COD off unless `checkout.remote_cod_enabled`; the order is tagged remote, admin routes it (ranking = all approved shops
  of the city) or rejects it with a refund; delivery by courier + AWB, mode `shop`. Master switch
  `orders.remote_pincodes_enabled` (default on).
- **Services / roadside.** Only with a verified workshop within 15 km (service) or an opted-in responder whose radius
  covers the pin (roadside, pin within 30 km of the PIN centre); the request belongs to that provider's city. Else
  `SERVICE_NO_WORKSHOP_NEARBY` / `RSA_NO_RESPONDER_NEARBY`. Switches `service.remote_pincodes_enabled`,
  `roadside.remote_pincodes_enabled`.
- **Not opened:** bulk quotes, COD requests, partner and mechanic applications, shop coverage and the admin PIN list
  (all city-joined, so a remote PIN is refused or absent there, as before).
- **Tests:** `packages/db/test/open-chhattisgarh.test.ts`, `open-chhattisgarh-services.test.ts`.

- **Free delivery (founder 2026-12-09: "No, always charge Rs 40 courier").** The free-delivery threshold never waives the
  courier charge of a remote PIN; local PINs keep it. See spec 03.
- **Saved addresses** in a courier PIN show as deliverable with the courier window while `orders.remote_pincodes_enabled` is
  on (`listAddresses` asks `pinDelivery`, the same answer as the form and checkout); off, they read "not served" again.

## Roadside from every Chhattisgarh PIN (2026-12-10)

Narrowed per district the same day (founder: "not jagdalpur, ambikapur those r too far"): the fulfilment city's roadside row
holds `open_districts` and `extra_pincodes`; see spec 22 "Per district". `pincodes.district` is the English district name of the PIN seed
(`pnpm db:seed:cg-districts` fills empty values).

Roadside no longer needs a responder near the PIN: `roadside.open_all_state` (default on, per city) opens every active Chhattisgarh
PIN to the fulfilment city's roadside; staff route the request there. Services and orders keep their own rules. See spec 22.

## Area names (2026-12-13, migration 0160)

Founder: "the customers should be able to search by area name". `pincode_localities` (PK `id` uuid v7, `pincode` FK restrict,
`name_en`, `name_hi` + `name_hi_source` (`official` | `curated` | `transliterated` | `admin`), `kind` (`post_office` |
`neighbourhood` | `alias`), `office_type` (HO/SO/BO, post offices only), `rank`, `source` (`india_post_2026` | `mechdost_seed` |
`mechdost_alias` | `admin`), optional `lat`/`lng`, `via` (`polygon` | `nearest_centre`), the folded search copies `key_en`,
`words_en`, `key_hi`, `words_hi`, `admin_edited`, `version`, timestamps). Unique (`pincode`, `key_en`); a trigram GIN index
on `key_en`, `words_en`, `key_hi` and a prefix btree. RLS on, anon/authenticated revoked, version and updated_at triggers.
Never deleted. Data and licences: India Post 2026 directory (GODL-India), our Raipur PIN seed, curated aliases; the build
script and counts are in the 2026-12-13 decision.

- **API:** `GET /v1/geo/localities?q=&locale=en|hi&limit=8` (min 2, max 40 characters; limit at most 12), public, 90 per
  minute per IP, cached 5 minutes (tags catalogue, workshops, roadside). See `packages/shared/src/geo-api.ts` `LocalityList`.
- **Folding and ranking:** `packages/shared/src/locality.ts` (`latinKey`, `devanagariKey`, `localityQueryKeys`) is the only
  implementation; the seed, the repository and the web use it (a Python port in the build script keeps the unique key in step,
  tested by the seed validator). Tiers: exact, starts with, a word starts with, contains, fuzzy; then closer spelling, then
  kind (alias, neighbourhood, head office, sub office, branch office).
- **PIN field:** every place a customer types a PIN accepts an area name (`apps/web/src/components/ui/pin-area-input.tsx`).
  A suggestion reads "Mowa · 492014 (Saddu)"; courier or unserved PINs say so underneath. Picking fills the PIN and the usual
  PIN lookup (city, state, delivery promise) runs as if it was typed.
- **Load:** `pnpm db:seed:pincode-localities [--dry-run] [--update]` (add-only; `--update` skips rows an admin edited).

## Delivery check by PIN (2026-12-21)

The "Deliver to [PIN]" check on the product page and in the cart (spec 03) uses the checkout quote, so it follows every PIN rule above: an inactive or unknown PIN is "we do not deliver there yet", a Chhattisgarh PIN no city serves is courier with the admin's courier window, `cod_allowed` and `free_delivery_min_paise` (PIN, then shop, then city) decide the COD and free-delivery lines. "Within 24 hours" is said only for a PIN in `delivery.one_day_pincodes`.
