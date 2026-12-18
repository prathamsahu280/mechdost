# 06 · Workshops & service requests

Status: decided · Phase 2 · Decisions: Core flow, Workshop slots, Catalogue (reviews)

## Goal

Location-first discovery of verified workshops and a service request that moves from proposal to per-line estimate approval to bill and payment, faithful to the concept's "Know the work. Approve the cost." promise.

## User stories

- "Find a workshop": tell us where the vehicle is (GPS / saved address / pincode), which vehicle, what concern or service category, preferred date and hourly slot, pickup needed → list + map of nearby workshops (distance, verified badge, rating, services, hours, pickup) → pick one or "Let MechDost choose".
- Workshop proposes slot + expected expense range (or declines); I accept; I drop the vehicle (or pickup); workshop records odometer; sends itemised estimate; I approve line by line; work; ready; bill; pay online or at workshop; review.
- Reschedule or cancel before the vehicle is received.

## States

`requested` → (`needs_routing` if MechDost chooses) → `awaiting_workshop` → `proposed` → `confirmed` → `vehicle_received` → `estimate_sent` → `approved` (≥1 line) | `no_work_approved` → `in_progress` → `ready` → `billed` → `paid` → `completed`; `rejected` (admin), `cancelled` (customer/admin; workshop for no-show after confirmation), `rescheduled` (event, not state). A workshop **decline or acceptance timeout returns the request to `needs_routing`** for admin to reroute or reject (ruling 2026-10-31, mirrors orders); a customer may also turn down a proposal (`proposed → awaiting_workshop`). Canonical machine: `packages/shared/src/state/index.ts`.

## Data

`workshops` (concept editor fields: name, owner private, address, area, city, state, pincode, location PostGIS point, maps_url, vehicle_types[] (2W, 3W, 4W; `packages/shared/src/vehicles.ts`), ev_basic, services text, hours jsonb, pickup, location_verified, verification_method/notes/at/by, owner_consent, published, private_notes, rating, busy_mode, version), `workshop_services` (menu: title, description, inclusions, exclusions, low/high paise, duration, vehicle segments, active), `workshop_hours`, `workshop_slots` (date, hour, capacity, booked), `service_requests` (code SR-…, user, vehicle snapshot, location point + pincode + address snapshot, category, concern, preferred_at, pickup_requested, routing_mode, workshop_id, status, version, cancellable_until), `service_assignments` (as order_assignments), `service_proposals` (slot_at, scope, low/high paise, status), `estimates` (version, status) + `estimate_items` (description, qty, unit_paise, gst_rate_bp, decision pending|approved|declined), `service_events`, `service_bills` (gapless series, from approved lines, round-off), payments/refunds reused, `reviews`.

**Localised fields (hard rule 10, decision 2026-11-02 "Localised content columns").** `workshops.name_hi` and `address_hi` (business name and street transliterated: "शंकर नगर ऑटो हब"), `areas.name/name_hi` (localities: "शंकर नगर"; also used by shops and reviews), `workshop_services.title_hi`, `description_hi`, `inclusions_hi`, `exclusions_hi`; durations and hours are stored as numbers/`jsonb` and formatted per locale (never stored as English text like "Mon–Sat" or "30–60 min"). Snapshots on `service_requests` keep the text the customer saw plus the stable `service key`/`workshop_id`, so screens show the current translation by id. Missing Hindi falls back to English and is flagged in admin/partner editors. Demo mirror: `WORKSHOP_HI`, `SERVICE_HI`, `AREA_HI`, `DAY_HI` in `apps/web/src/demo/i18n/hi.ts`.

## API

`GET /workshops/nearby?lat&lng|pincode&type&fuel&category&radius` (PostGIS `ST_DWithin`, sorted by distance, verified first), `GET /workshops/:slug`, `POST /service-requests`, `POST /service-requests/:code/accept-proposal|cancel|reschedule`, `POST /service-requests/:code/estimates/:id/approve {item_ids}`, `POST /service-requests/:code/pay`; workshop: `GET /workshop/requests`, `POST /workshop/requests/:id/propose|decline`, `POST /workshop/requests/:id/vehicle-received {odometer}`, `POST /workshop/requests/:id/estimates` (new version clears approvals), `POST …/start|ready|bill|mark-paid-at-workshop`; admin: route/reroute/reject like orders.

## UI

Concept service hub (`02-view-service-packages.png`, `03-section-11-service-packages.png`): heading "A nearby workshop. A clear estimate.", tabs, search card (Location/PIN, Saved vehicle, Vehicle type, Power, "Use my location"), results + sticky map (**MapLibre GL JS** with free OSM/MapTiler tiles, MechDost-styled, via the map adapter), straight-line distance from PostGIS now and road ETA via the routing provider once chosen, promise strip. "Use my location" → reverse geocoding prefills the address; typed addresses use the autocomplete provider; both providers decided by the Raipur bake-off (pending #7). Wizard "Start a service request" with concept 4-step progress (Vehicle · Your concern · Workshop · Review). Service desk page (`03-section-14-service-desk.png`) for request detail: stepper "Request, Estimate, Approved, In progress, Ready, Billed", estimate table with approve/decline per line and consent checkbox copy from concept, bill with GST lines, "Explain estimate / हिन्दी" toggle (Hindi at launch).

## Map quality bar (free stack, must still be excellent)

MapLibre GL JS with MapTiler free-tier vector tiles (Protomaps self-host as alternative; OSM raster as last fallback); custom style in MechDost tokens with Devanagari label glyphs; clustered workshop markers with hover/active states; smooth `flyTo` on result selection and on "use my location"; locate-me and zoom controls; popups with name, distance, verified badge and "View services" CTA; list ↔ map sync (hover highlights pin); offline/tile-failure fallback card (concept "Open this area in OpenStreetMap →"); loads lazily (dynamic import) and only on pages that need it; keyboard accessible; attribution shown.

## Rules

Workshop must be `published AND location_verified` to be listed; busy mode hides from new requests; proposal slot must have capacity (conditional decrement on `workshop_slots`, exclusion constraint per workshop-hour when capacity=1); estimate revision clears prior approvals; only approved lines can be started/billed; odometer ≥ last recorded; bill = approved lines + GST per workshop registration (0% unregistered) + round-off; reviews only after `completed`, admin-approved before publish.

## Edge cases

No workshops in radius → concept "Building our Raipur workshop network" card + "Request workshop support" (admin-routed request); GPS denied → pincode centroid; customer no-show → workshop marks, admin policy; additional work found → new estimate version, customer notified; payment at workshop disputed → ticket.

## Notifications

`service.requested|routed|proposed|confirmed|vehicle_received|estimate_sent|approved|started|ready|billed|paid|completed|declined|cancelled`, reminder day-before (P1 km/date reminders).

## Analytics

`booking_started`, `slot_selected`, `booking_confirmed`, `estimate_viewed`, `job_card_approved` (lines approved/declined), `booking_rescheduled`, `booking_cancelled`, `review_submitted`.

## Acceptance tests

Nearby query ordering and radius; capacity race (two bookings last slot); estimate revision resets approvals; bill totals property tests; workshop cannot see other workshops' requests; map renders with Devanagari labels when Hindi.

## Open decisions

None beyond register (#2 reminders).

## P1/P2

Pickup/drop driver assignment with handover photos; mechanic app view; per-bay calendar; network warranty; "MechDost Certified" tiers; roadside assistance (spec 17).

## Map (implemented in demo, 2026-11-01)

`apps/web/src/components/workshops/workshop-map.tsx` — MapLibre GL 6 + OpenFreeMap tiles (light/dark follow the site theme), loaded only on map pages. The finder shows the map beside the list (sticky, ≥1024px) or above it (phones). Pins = buttons named after the workshop; selecting a pin highlights its card and vice versa ("Show on map"). Controls: zoom, full screen, locate me (sets the finder origin → distance sort), show all, scale. Popups: name, rating, area/distance, "View & book", "Directions" (Google Maps). Escape / empty-map click closes popups. Touch screens use two-finger panning outside full screen. Worker served from `/vendor` (decisions 2026-11-01). Acceptance test: `e2e/demo-flows.spec.ts` "workshop map".

**Map labels in the page language (2026-11-02).** `localizeLabels(style, locale)` in `lib/map-styles.ts` rewrites every symbol layer whose `text-field` reads a name property: Hindi → `["coalesce", ["get","name:hi"], ["get","name"]]`, English → `name:en`, `name_en`, `name`; road refs (NH30) stay. Applied to the light, dark and hybrid styles through `transformStyle` (hybrid = `localizeLabels(toHybrid(style))`). Devanagari is shaped by the browser (MapLibre ≥ 6.15 draws Indic grapheme clusters locally even with a `glyphs` URL) — verified on `/hi/workshops` 2026-11-02 ("रायपुर"). OSM roads without a `name:hi` tag keep their local (usually English) name — see inbox. Unit test: `test/map-styles.test.ts`.

## Estimates and bills (implemented in demo, 2026-11-14)

User: "add the service estimates and billing in the demo too". Browser demo (`apps/web/src/demo/store.ts`), same rules as above:

- **States** (`REQUEST_STAGES`, a subset of `serviceRequestMachine`): requested → proposed → confirmed → received (odometer) → estimate_sent → approved | no_work_approved → in_progress → ready → billed → completed. Stored as an index; records saved before 2026-11-14 (6 stages) are remapped on read (`flow: 2`).
- **Workshop job card** (`components/portal/workshop-job.tsx`): odometer (≥ the vehicle's last reading on the device) → estimate builder (lines prefilled from the requested services; description, qty 1–99, price, GST slab 0/5/12/18/28 %; up to 20 lines; per-line errors) → waiting → start approved work → ready → create bill → mark paid at the workshop; "Revise estimate" from approved, in progress or no work — not while the customer is deciding, as the machine (new version, every decision back to pending, prefilled with the approved lines); "Vehicle returned" closes a no-work job. Completed jobs are listed with the bill total.
- **Pass 4 wording (2026-11-16):** the estimate total reads "Approved total: {total}" (no "incl. GST") when no line carries GST (`approvedTotalKey`, a workshop that is not registered); the "Bill" step line follows the bill: unpaid "Pay online here, or at the workshop when you collect your vehicle.", paid online "Paid online. Thank you.", paid otherwise "Paid at the workshop. Thank you." (`billStepDetailKey`).
- **Customer** (`components/workshops/service-estimate.tsx`, `request-view.tsx`): stepper Request sent · Appointment confirmed · Vehicle received · Estimate approved · Work in progress · Ready · Bill · Paid; "Review estimate v{n}" with Approve/Decline per line (nothing preselected), live approved total, concept consent text, errors "Approve or decline every item." / "Confirm your choices using the checkbox."; a stale version is refused; the bill shows approved lines only, taxable value, CGST/SGST (rate shown when one slab), round-off and total, then "Paid at the workshop on …" and "Rate {workshop}". The account's Services link shows a badge while a proposal or estimate waits.
- **Maths** (`packages/shared/src/service-bill.ts`): tax on top per approved line (`splitExclusiveGst`, intra-state), 0 % when the workshop is not GST-registered (`workshopGstRegistered`; demo: Amapara Express Service), grand total rounded to the rupee (`invoiceRoundOff`). Property tests in `packages/shared/test/service-bill.test.ts`.
- **Analytics**: `estimate_viewed {code, version, lines}`, `job_card_approved {code, version, approved, declined}`; workshop steps as `click` ids `workshop_vehicle_received`, `workshop_estimate_sent`, `workshop_job_{start|ready|bill|paid|return}`.
- **Demo control** performs the workshop's next real action with sample values (proposal from the menu ranges, a sample estimate from the requested services, bill, paid); it never makes the customer's choices.
- **Tests**: `e2e/service-estimate.spec.ts` (per-line approval → bill from approved lines with GST and round-off → paid → rate; revision clears approvals; all declined → no work → vehicle returned; odometer and line validation; demo control; Hindi).

## Built: API (2026-11-14)

Real-API launch, stream A (`docs/superpowers/plans/2026-11-14-real-api-launch.md`). Migration `0044_workshops_service_requests`; repositories `packages/db/src/repo/workshops.ts`, `service-requests.ts` (customer + shared core), `service-jobs.ts` (workshop job card), `service-routing.ts` (staff), `service-notifications.ts`; routes `apps/api/src/routes/workshops.ts`, `service-requests.ts`, `workshop-portal.ts`, `admin-service-requests.ts`; request DTOs (Zod, shared with the web) `packages/shared/src/service-requests.ts`.

**Endpoints** (all under `/v1`; bodies `.strict()`; every state change carries the request `version` and answers `{ status, version }`, 409 `STALE_REQUEST` / `WRONG_STEP` when it moved meanwhile):

| Who                                                                                          | Method + path                                                                                                                               | Notes                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public (per-IP 120/min, `Cache-Control` 30 s)                                                | `GET /workshops?lat&lng` or `?pincode`, plus `radiusKm`, `vehicleType`, `ev`, `pickup`, `service`, `locale`                                 | Bookable only (published, location verified, approved standing, not busy), `ST_DWithin`, nearest first (KNN on GIST), max 50, active menu included; unknown PIN centroid → 422 `PINCODE_UNKNOWN`                                                  |
| Public                                                                                       | `GET /workshops/{slug}?locale`                                                                                                              | 404 unless bookable                                                                                                                                                                                                                               |
| Customer (`service:request`; POST needs phone + email verified)                              | `POST /service-requests` + `Idempotency-Key`                                                                                                | 201 new / 200 replay; `workshopSlug: null` = "Let MechDost choose" (concern required) → `needs_routing`, else → `awaiting_workshop`; 10 per 10 min per user                                                                                       |
| Customer                                                                                     | `GET /service-requests`, `GET /service-requests/{code}`                                                                                     | own only (404 otherwise); keyset paged                                                                                                                                                                                                            |
| Customer                                                                                     | `POST /service-requests/{code}/proposal {accept, version}`                                                                                  | accept → `confirmed`; turn down → `awaiting_workshop`                                                                                                                                                                                             |
| Customer                                                                                     | `POST /service-requests/{code}/cancel {reasonCode, version}`                                                                                | only before `vehicle_received` (`SERVICE_CANCEL_REASONS`); tells the workshop that holds it (bell + email + WhatsApp, 2026-12-01)                                                                                                                 |
| Customer                                                                                     | `POST /service-requests/{code}/estimate {revision, version, decisions[], consent: true}`                                                    | every line decided; stale revision → 409 `STALE_ESTIMATE`; ≥ 1 approved → `approved`, else `no_work_approved`                                                                                                                                     |
| Workshop (`service:read`, verified, workshop-scoped grant)                                   | `GET /workshop/requests?view=new/active/done`, `GET /workshop/requests/{code}`                                                              | other workshops' codes 404; customer name + phone only once confirmed                                                                                                                                                                             |
| Workshop (`service:respond`)                                                                 | `POST /workshop/requests/{code}/propose {date, slot, lowPaise, highPaise, note?}`, `POST …/decline {reasonCode}`                            | decline (`SERVICE_DECLINE_REASONS`) → `needs_routing`, workshop detached; a paused/suspended workshop cannot propose (403 `WORKSHOP_NOT_ACTIVE`)                                                                                                  |
| Workshop (`service:work`)                                                                    | `POST …/vehicle-received {odometerKm}`, `…/estimates {lines[]}`, `…/start`, `…/ready`, `…/bill`, `…/mark-paid {method}`, `…/return-vehicle` | rules below                                                                                                                                                                                                                                       |
| Staff (`service:read`, city-scoped)                                                          | `GET /admin/service-requests?view=needs_routing/awaiting/active/closed`, `GET /admin/service-requests/{code}`                               |                                                                                                                                                                                                                                                   |
| Staff (`service:route`)                                                                      | `POST /admin/service-requests/{code}/reassign {workshopId}`, `POST …/reject {reasonCode, message}`                                          | reassign from needs_routing, awaiting_workshop or proposed (open proposal withdrawn) to an **eligible** workshop only: bookable, same city, serves the vehicle type (422 `WORKSHOP_NOT_ELIGIBLE` / `WORKSHOP_OUT_OF_AREA` / `VEHICLE_NOT_SERVED`) |
| Staff (`partners:read`)                                                                      | `GET /admin/workshops`, `GET /admin/workshops/{id}`                                                                                         | full menu, `missingHindi` flags (rule 10)                                                                                                                                                                                                         |
| Staff (`partners:write`; publishing or verifying the location also needs `partners:approve`) | `POST /admin/workshops`, `PATCH /admin/workshops/{id}`                                                                                      | city from the PIN, must be in scope (404); slug unique (409 `SLUG_TAKEN`); `menu` replaces the menu by key (left-out keys switch off, never deleted); moving the pin un-verifies and unpublishes                                                  |
| Staff (`partners:approve`)                                                                   | `POST /admin/workshops/{id}/standing {status, reason}`, `POST /admin/workshops/{id}/members {phone, role}`                                  | standing history in `partner_status_events`; members = a `workshop_owner` / `workshop_staff` grant for a signed-up phone (404 if none)                                                                                                            |

**Rules as built** (mirroring the demo, "Estimates and bills" above): the odometer must be ≥ the highest reading for the same customer + vehicle (saved vehicle id, or the normalised vehicle text) and the saved vehicle's odometer (422 `ODOMETER_BELOW_LAST`, `details.lastKm`); an estimate is sendable from `vehicle_received`, `approved`, `in_progress` and `no_work_approved` (never from `estimate_sent`), and each send is a new revision (the old one `superseded`, every decision pending, ≤ 20 lines checked by `estimateLineError`); start only from `approved`, ready from `in_progress`; bill only from `ready`, from the decided estimate's approved lines via `computeServiceBill` with the workshop's `gst_registered` (= has a GSTIN), frozen in `service_bills`; `mark-paid` records method and time once and moves `billed → paid → completed` (workshop, then system); `return-vehicle` closes `no_work_approved`; the `service.estimate_sent` WhatsApp is queued through the outbox when staff enabled the template (dedupe per request version). Every change writes `service_events` (append-only), `audit_log` and analytics (`service_requested`, `service_status_changed`, `service_estimate_sent`, `service_estimate_decided`, `service_billed`, `admin_workshop_saved`).

**Not built yet** (queued, not dropped): online payment of a bill, gapless GST numbers for service bills (decisions 2026-11-14 "Workshops backend"), reviews, live RTDB pings for requests (the web polls), RLS policies (RLS is on and client roles are revoked).

**Tests**: `packages/db/test/workshops.test.ts` (nearby ordering, radius, filters, Hindi, bookable only, admin compare-and-set, menu replace, standing history, members), `packages/db/test/service-requests.test.ts` (full lifecycle with bill totals and the WhatsApp outbox, revision clears approvals, no-work path, unregistered = 0 % GST, odometer rule, idempotency, refusals, cancel window, one pending proposal, append-only events, scope 404s, routing and reject, and **every pair of the 16 states × allowed and denied actors** against `serviceRequestMachine`), `apps/api/test/service-requests.test.ts` (HTTP happy path and permission refusals).

**Security fix (2026-11-14):** publishing a workshop or marking its location verified needs `partners:approve` covering _that workshop's city_ (checked in the repository inside the transaction), not approval rights in any city. Test: `packages/db/test/workshops.test.ts` "publishing or verifying the pin needs approval rights in the city of the workshop". The check is on the resulting state, so moving a listed or verified workshop to another city by its PIN code also needs approval rights there (test "moving a listed workshop to another city needs approval rights in the new city").

## Real API mode (web) (2026-11-14)

Real-API launch, stream E. Customer screens switch on `NEXT_PUBLIC_DATA_MODE=api` (`lib/data-mode.ts`), the workshop
portal and admin on `NEXT_PUBLIC_AUTH_MODE=firebase` (`lib/auth/mode.ts`). Demo mode is unchanged: each API screen
is its own `*-api.tsx` loaded on demand (`React.lazy` on customer pages — no `next/dynamic` runtime on budgeted
pages, learning L79 — and `next/dynamic` inside the already-dynamic portal/admin consoles); server-only pieces
(home strip, workshop page) fetch in Server Components and ship no client JS.

| Screen                                     | File(s)                                                                      | API                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Finder + map (`/workshops`)                | `components/workshops/workshop-finder-api.tsx`                               | `GET /workshops?pincode` or `?lat&lng` (radius 25 km) with `vehicleType`, `ev`; nothing until a location is given (location first); 422 → "We don't serve this PIN"                                                                                                                                                                                                                                             |
| "Let MechDost choose" (finder, below list) | `booking-form-api.tsx` with `workshop={null}`                                | `POST /service-requests` with `workshopSlug: null` + concern (required) + PIN (+ GPS point)                                                                                                                                                                                                                                                                                                                     |
| Workshop page (`/workshops/[slug]`)        | `workshop-profile-api.tsx` (Server Component), `lib/workshops-api-source.ts` | `GET /workshops/{slug}?locale` (ISR 30 s, 404 → not found; nothing prerendered at build); hours/durations formatted per locale (`daysLabel`, `durationParts`)                                                                                                                                                                                                                                                   |
| Booking form                               | `booking-form-api.tsx` via `booking-form-lazy.tsx`                           | `POST /service-requests` + `Idempotency-Key` (one key per attempt, kept for retries); PIN first (prefilled from `?pin=` set by the finder); dates today…+30 days (IST, read after hydration); field errors from API codes (`DATE_OUT_OF_RANGE` → date, `PINCODE_NOT_SERVED`/`WORKSHOP_OUT_OF_AREA` → PIN, `UNKNOWN_SERVICE`, `CONCERN_REQUIRED`, `VEHICLE_NOT_SERVED`); sign-in / verify-email notes with links |
| Home "Top workshops"                       | `components/home/top-workshops-api.tsx`                                      | `GET /workshops?lat&lng` (Raipur centre, 50 km) ranked by rating × count; empty → one CTA "Find a workshop"; API down → section left out                                                                                                                                                                                                                                                                        |
| Request page (`/service/[code]`)           | `request-view-api.tsx`, `service-estimate-api.tsx`                           | `GET /service-requests/{code}` (poll 30 s while visible); accept / "ask for another time" (`…/proposal`), per-line approval with consent (`…/estimate`, revision + version), bill (reuses `ServiceBillView`), cancel with a reason until the vehicle is received (`…/cancel`); needs-routing, rejected (with the staff message) and no-work states                                                              |
| Account → Services (+ nav badge, overview) | `lib/use-service-rows.ts` in `account-area.tsx`                              | `GET /service-requests` (first 20); badge from `waitingForCustomer`; loading / error states                                                                                                                                                                                                                                                                                                                     |
| Workshop portal (`/partner/workshop`)      | `components/portal/workshop-portal-api.tsx`, `workshop-job-api.tsx`          | `GET /workshop/requests?view=new                                                                                                                                                                                                                                                                                                                                                                                | active | done` (new + active polled 30 s), detail per card; propose (date, slot, ₹ range, note), decline with a reason (never preselected), vehicle received + odometer (`ODOMETER_BELOW_LAST`shows`details.lastKm`), estimate builder (`ESTIMATE_LINE`marks`details.line/field`), start, ready, bill, paid (method never preselected), vehicle returned, revise |
| Admin → Services                           | `components/portal/admin-services-api.tsx`                                   | `GET /admin/service-requests?view=…`, detail (concern, customer, last decline reason); send to an eligible workshop (`…/reassign`; suggestions from `GET /admin/workshops`: bookable, serves the vehicle type, same PIN first, never the current one), reject with reason code + message (10–500)                                                                                                               |
| Admin → Partners → Workshops               | `components/portal/admin-workshops-api.tsx`, `lib/admin-workshop-form.ts`    | list, add (`POST`), edit (`PATCH`, **only changed fields** so staff without `partners:approve` can edit a published workshop), English + Hindi fields, hours, menu (key, titles, inclusions, ₹ range, minutes, vehicle, offered), publish / verify location, standing with reason (`…/standing`), portal access by phone (`…/members`; 404 → "ask them to sign up first")                                       |

Real accounts with a `workshopId` role land on `/partner/workshop` (`demoRoleFor`, after staff and shop). Response
validation: `@mechdost/shared/service-api` (Zod; the web never imports zod itself). Every state change sends the
request `version` and reloads; error codes map to `request.api_err_*` (en + hi; `serviceErrorKey` in
`lib/service-views.ts`). Strings: `request.api_*`, `workshop.api_*`, `portal.ws_api_*`. Analytics reuse
`booking_started`, `booking_confirmed {demo:false}` (workshop `mechdost` for "Let MechDost choose"), `booking_cancelled`,
`estimate_viewed`, `job_card_approved`, `location_detected`, `map_action`, and `click` ids
`workshop_proposal_sent|workshop_request_declined|workshop_vehicle_received|workshop_estimate_sent|workshop_job_{start|ready|bill|paid|return}`,
`service_proposal_accepted|declined`, `admin_service_routed|rejected`, `admin_workshop_{created|saved|approved|paused|suspended|member_added}`.
Tests: `apps/web/test/service-views.test.ts` (status → step/label for all 16 states in en + hi, cancel window = machine,
next workshop action, every error code has en + hi text, decline/reject/payment labels, routing filter, ranges, hours),
`apps/web/test/admin-workshop-form.test.ts` (bodies, field paths, changed-only PATCH), `packages/shared/test/service-api.test.ts`.

**API gaps found (not changed; queued):**

1. No "my workshop" endpoint for the portal: the header name comes from the request lists, GST registration from the
   public page (`GET /workshops/{slug}`; 404 while paused/busy → the GST choice is shown).
2. `ServiceRequestDetail` has no `gstRegistered` before the bill: the customer's approved total uses the line rates as
   sent (the builder sends 0 % for unregistered workshops, and the bill applies registration anyway).
3. No ranked workshop suggestions for service routing (orders have them): the web filters `GET /admin/workshops`;
   no distance ranking (requests carry a PIN, not a point, in the list).
4. No city-wide "top workshops" read: the home strip ranks nearby results around the city centre.
5. ~~No reviews API~~ (built 2026-11-14, spec 02 § Reviews): a paid or completed request shows "Rate the workshop"
   (`WriteReviewApi`); the workshop page shows approved reviews; `rating_avg` / `rating_count` follow moderation.
6. Saved vehicles are browser-side, so bookings send no `vehicleId` (odometer history keys on the vehicle text).
7. No staff cancel for service requests (the machine allows `admin → cancelled`), no member list/remove, no standing
   history in the admin workshop read, no live pings (built 2026-11-16, spec 10 "service request pings"; the screens still poll every 30 s as the fallback).

## Built: saved vehicles in the booking form (2026-11-15)

In real sign-in the booking form offers "Use a saved vehicle" for the vehicle types the workshop services (`SavedVehiclePicker`, lazy). Picking one sets the vehicle type and fills the vehicle text (make, model, variant); the request body is unchanged, so `vehicleId` is still not sent (open item 6 above: odometer history keys on the vehicle text). The registration number is not sent.

## Labour promise (2026-11-15, Q105)

Admin settings `service.labour_promise_enabled` (default **off**) and `service.labour_promise_days` (7–90, default 30),
both site-wide. While on:

- **Workshop page:** the header shows "{days}-day labour promise" and the booking card the sentence "If the labour was not
  right, the workshop redoes it free within {days} days of your bill." (`GET /v1/workshops/{slug}` carries
  `labourPromiseDays`, null when off; the list does not.) Demo: read from the demo setting.
- **Bill:** the days are **frozen on the bill when it is made** (`service_bills.labour_promise_days`, null = none, CHECK
  7–90), so a later change never rewrites a promise already given; the customer's bill shows "{days}-day labour promise,
  valid until {date}" (24-hour days from `billed_at`) with the link "Labour not right? Ask for a free redo".
  Bills made while the promise was off never carry one, even if it is turned on later.
- **Claim:** a support request of kind `labour_redo` (spec 09) about the billed job (`POST /v1/support/tickets`
  `{kind:'labour_redo', serviceCode, body}`); only your own job (404 otherwise), only while the promise runs
  (`LABOUR_PROMISE_UNAVAILABLE`, 422), one open claim per job (`LABOUR_REDO_OPEN`, 409), `SERVICE_CODE_REQUIRED` (422).
  The ticket stores `service_request_id` and the job's city. Support mediates with the workshop; no new state machine.
- **Workshop onboarding:** the demo application form for a workshop asks for a tick "If MechDost runs a labour promise,
  my workshop will redo faulty labour free within the number of days shown on the bill" while the promise is on. The API
  application for workshops and a workshop agreement do not exist yet (queued Q111).
- The booking review (one card, no extra step) carries the sentence above; there is no separate review screen.
- Server helper `currentLabourPromiseDays` (`packages/db/src/repo/labour-promise.ts`); pure helpers `labourPromiseEndsAt`
  and `labourPromiseOpen` in `packages/shared/src/service-bill.ts`. Migration `0058_trust_labour_promise` (renumbered by
  the coordinator at merge).

## Built: home servicing (2026-11-15, migration `home_service`)

A workshop mechanic services the vehicle at the customer's home. Design: `docs/superpowers/specs/2026-11-15-home-service-design.md`; plan: `docs/superpowers/plans/2026-11-15-home-service.md`; rulings: `docs/decisions.md` 2026-11-15 ("Workshop opts in", "On the final bill", "Offer to move it", "Home servicing built").

- **Mode.** `service_requests.service_mode` `workshop|home` (CHECK; home needs a pinned address snapshot, `location` and a visit fee; home never with `pickup_requested`). Same state machine, estimates, bills, reviews and notifications. "Vehicle received" is "mechanic arrived" for home jobs (step label in the customer stepper).
- **Workshop settings** (`workshops.home_service`, `home_radius_km` 1 to 25, default 5, `home_visit_fee_paise` 0 to 50 000, default 9 900; `workshop_services.home_available`). The owner edits them in the portal (`GET /workshop/home-settings`, `PUT /workshop/home-settings/{workshopId}`, permission `service_menu:write` scoped to their workshop; version CAS; audit `workshop.home_settings`); staff in the admin workshop editor (`PATCH /admin/workshops/{id}` with `homeService`, `homeRadiusKm`, `homeVisitFeePaise`, menu `homeAvailable`). The fee may not exceed the per-city setting `service.home_fee_max_paise` (spec 15; default ₹500, `FEE_ABOVE_CAP`).
- **Listing.** `GET /workshops?mode=home&lat&lng`: `w.home_service` and `ST_DWithin(w.location, point, 25 000)` (served by the partial GIST index `workshops_home_location_gist`) and `ST_DWithin(w.location, point, w.home_radius_km * 1000)` (each workshop's own radius) and at least one `home_available` active service. A PIN code alone is refused (`HOME_NEEDS_PIN`). Cards show the radius and the visit fee (GST next to it when the workshop is registered).
- **Booking.** `POST /service-requests` with `mode: "home"`, `addressId` (a live, pinned address of the customer; foreign id 404, no pin `ADDRESS_NOT_PINNED`), `visitFeePaise` (the fee the customer saw; a different current fee is `409 FEE_CHANGED`), a chosen workshop that does home visits, covers the pin and has every chosen service `home_available`. "Let MechDost choose" is not offered at home. The fee, the address text and the pin are snapshotted on the request **at booking** (the design said "at confirmed"; booking is what the customer saw, see decisions).
- **Visiting mechanic.** The workshop names the mechanic (first name) when it proposes (`mechanicName`, required for a home job); the customer sees it, the workshop's rating and the address.
- **Arrival code.** Issued when the customer accepts the proposal (`service_arrival_codes`, its own row so guesses never bump the request `version`; AES-GCM envelope like the delivery code, because the customer must read it again; the brief said "hashed", the delivery code is encrypted for the same reason). `POST /workshop/requests/{code}/vehicle-received` takes `{ odometerKm, arrivalCode, version }`: the attempt is reserved with a conditional UPDATE before any comparison, 5 wrong tries lock it, a wrong or locked answer is a `200 { ok: false, reason, attemptsLeft }` so the counter commits. Per-user rate limit `workshop_arrival_user`. `POST /admin/service-requests/{code}/arrival-override` (`service:route`, city scope; reason 5 to 300 characters and odometer required) moves `confirmed → vehicle_received` as `admin`, with the reason on the request (`arrival_override_reason/by`) and in `audit_log`. The workshop and staff views never carry the code.
- **Visit fee on the bill.** `computeServiceBill(lines, workshop, visitFee)` appends a `visit_fee` line (`kind: "visit_fee"`; GST 18 % only when the workshop is GST-registered, on top like estimate lines; a waived fee stays as a 0 line). `POST /workshop/requests/{code}/waive-visit-fee` (reason codes `goodwill|small_job|regular_customer|other`; audited; allowed until billed). Cancelled before arrival: no bill, so no fee. A declined move or no approved work: `billJob` from `no_work_approved` bills the fee alone (`service_bills.estimate_id` is nullable; a CHECK allows it only for a one-line bill); `returnVehicle` refuses with `VISIT_FEE_DUE` until the fee is billed or waived.
- **Offer to move.** Side record `service_moves` (reason `needs_lift|needs_tools|parts_unavailable|other`, transport `customer_drops|workshop_picks_up`, status `proposed|accepted|declined`, one proposed per request by partial unique index). `POST /workshop/requests/{code}/move` while `vehicle_received` or `estimate_sent`; `POST /service-requests/{code}/move { accept, version }`: accept switches `service_mode` to `workshop` (pickup follows the transport; the fee stays unless waived; timeline and audit rows, status unchanged), decline withdraws any open estimate and moves to `no_work_approved`.
- **State machine.** Two edges added, both only on the home paths: `vehicle_received → no_work_approved` by `customer` (move declined) and `confirmed → vehicle_received` also by `admin` (override). Everything else is unchanged.
- **Routing.** Admin reassign of a home request refuses a workshop that does not do home visits that far (`WORKSHOP_OUT_OF_RADIUS`); the new workshop clears the mechanic name; the customer's fee snapshot stays (the fee promised to the customer wins).
- **Web (real sign-in only; demo builds do not show the switch).** Finder and booking form: "At the workshop / At my home", pinned saved-address picker, fee line. Request page: mechanic, rating, address, fee, arrival code, move card, `visit_fee` bill line. Workshop portal: settings card, mechanic name on propose, arrival entry, waive, offer to move. Admin workshop editor: home fields. Account addresses: a lazy MapLibre pin step (tap, drag, arrow keys, "Use my location"). Strings under `homeService` (en + hi).
- **Not built:** editing the mechanic name after the proposal; email or push for the move offer and the arrival (the bell/push work lands separately; the customer sees the offer as "waiting for you" in their list); live mechanic tracking (spec 17).
- **Acceptance tests:** `packages/db/test/home-service.test.ts` (listing none/some/edge, booking refusals, code right/wrong/locked/override, odometer, bill with/without GST, waived fee, move accept/decline, foreign 404, reassign radius), `apps/api/test/home-service.test.ts` (permissions, a wrong code is a 200, override permission, public listing), `apps/web/test/home-service-views.test.ts`, state-audit rows `API-SVC-HOMEFIND`, `API-SVC-HOMEREQ`, `API-WS-HOMEJOB` and the `API-HOME-*` views.

## Built: job photos (2026-11-15, migration `service_photos`)

Design: `docs/superpowers/specs/2026-11-15-service-photos-design.md`; plan `docs/superpowers/plans/2026-11-15-service-photos.md`; runbook `docs/runbooks/photos.md`.

- **What:** the workshop adds **before** photos (from `confirmed` through `in_progress`) and **after** photos (while `in_progress`) on the job card; customers and staff see them on the request; the workshop page shows a gallery only when the admin turns it on.
- **Gates (rule 3, same transaction as the status change):** with `service.photos_required` on (default **on**), `vehicle_received` needs a before photo and `ready` an after photo: 409 `PHOTOS_REQUIRED`. The check runs before the home arrival code is compared (a missing photo never burns one of the 5 tries). The **audited admin arrival override is not gated** (the customer may be unreachable and staff cannot upload); the admin override keeps its reason.
- **Proof stays (security review 2026-11-15):** with photos required, once a stage's gate has passed (before: from `vehicle_received`; after: at `ready`) the last live photo of that stage cannot be removed (409 `PHOTO_REQUIRED_KEEP`, counted under the request lock in the delete transaction); nothing can be removed after the bill.
- **Settings (Admin → Settings, site-wide):** `service.photos_required` (true), `service.photos_public` (false: public or private is the admin's alone), `service.photos_max_per_stage` (6, 1 to 12).
- **Data (spec 14):** `media_objects` (generic: owner kind + id, bucket, large and thumbnail object keys, WebP only, width, height, bytes, sha256 of the stored copy, uploaded_by, soft delete) and `service_photos` (request, stage, media, caption, sort, soft delete). RLS on, revoked from anon/authenticated; written only by `repo/service-photos.ts`.
- **API:** `POST /v1/workshop/requests/{code}/photos` (multipart `stage` + `file`, `service:work`), `GET` (same path, `service:read`), `DELETE …/photos/{photoId}` (until the bill), `GET /v1/service-requests/{code}/photos` (own request), `GET /v1/admin/service-requests/{code}/photos` (city scope), `GET /v1/workshops/{slug}/photos` (public gallery: completed jobs only, after photos first, newest first, at most 12, empty and `enabled:false` unless public), `GET /v1/service-photos/{mediaId}/{thumb|large}` (the image).
- **Serving:** listings carry 10-minute URLs signed with an HMAC (media id + expiry; key derived from the data keyring) because an `<img>` cannot send the bearer token; the image route verifies the signature on every read, or serves a public-gallery photo after re-checking setting + completed + published workshop. Anything else is 404. No Storage URL or key ever leaves the server.
- **Web:** workshop job card section (camera button with `capture`, progress, errors, remove until the bill), customer before/after strip with a native-`<dialog>` viewer, workshop page gallery (lazy). All three load through `photos-lazy.tsx` (`React.lazy`), never from the header, layout or shop pages. Strings: `photos` namespace, en + hi; the privacy notice gained a "Photos of your vehicle" section (en + hi).
- **Events:** server `service_photo_added`, `service_photo_removed`; client `service_photos_viewed` (spec 12).
- **Not built:** admin screen for a request's photos (the API exists; the admin request list is the routing queue only), HEIC (refused, see spec 13), plate blur (P2), captions UI, object purge after delete (pending decision).

## Built: workshops tier 1 (2026-11-15; migration `workshops_tier1`, numbered 0064 on this branch, not applied)

- **Hourly slots with capacity.** Table `workshop_slots` (workshop, IST date, hour 0 to 23, `capacity` 0 to 20, `booked`; unique per workshop-hour; CHECK `0 <= booked <= capacity`). Rows are made on demand when an hour is first booked or edited, copying `workshops.slot_capacity` (default 2, owner-editable 1 to 20); a booking is the conditional UPDATE `booked = booked + 1 where booked < capacity` (409 `SLOT_FULL`), so parallel proposals into the last place give it to exactly one. `POST /workshop/requests/{code}/propose` takes `hour` (a whole hour inside the opening hours on an open weekday, not already started: `SLOT_CLOSED`, `SLOT_PAST`); the part of the day is derived. The place is stored on the proposal (`slot_hour`, `slot_released_at`) and goes back, once, inside `transitionRequest` whenever a request moves to `awaiting_workshop`, `needs_routing`, `cancelled` or `rejected` (customer decline, cancel, reschedule, reroute, timeout). The vehicle arriving keeps it. `GET /workshop/slots?workshopId&date` (`service:read`) lists the hours with free places; `PUT /workshop/slots/{workshopId}` (`service_menu:write`) sets one hour's capacity, never below what is booked (`CAPACITY_BELOW_BOOKED`).
- **Acceptance timeout.** Setting `service.acceptance_timeout_min` (per city, 10 to 1440, default 60). The worker (every 30 s, `expireDueServiceRequests`) sends a request waiting in `awaiting_workshop` longer than that (counted from the latest event into the status, DB clock, re-read under the request lock) to `needs_routing` as actor `system`, workshop detached, event payload `{reason: 'acceptance_timeout', expiredWorkshopId, waitedMinutes}`, not shown to the customer (like a decline). Admin workshop analytics carry `expired` per workshop (index on the event payload).
- **Customer reschedule.** `POST /service-requests/{code}/reschedule {date, slot, version}` from `proposed` or `confirmed` (new transition `confirmed -> awaiting_workshop`, customer only): the live proposal is withdrawn, the held hour released, the preferred date and part of the day replaced, `reschedule_count` + 1 (at most 2: `RESCHEDULE_LIMIT`; same time: `RESCHEDULE_SAME`). The event keeps both times (`reschedule`, `fromDate`, `fromSlot`, `toDate`, `toSlot`); the request view carries `reschedule {count, max, from}` and the proposal's `hour`. The workshop answers by proposing an hour for the new time. Home visits follow the same rules (a new arrival code is issued when the customer confirms again).
- **Acceptance of a reschedule that goes unanswered** goes back to routing like any request (ruling: the old booking was already released).
- **Tests**: `packages/db/test/workshops-tier1.test.ts` (capacity race, release on cancel, decline and reschedule, closed and past hours, timeout, reschedule rules), `apps/api/test/workshops-tier1.test.ts`, `packages/shared/test/workshop-slots.test.ts`.

## Built: workshops tier 3, items 5 to 7 (2026-11-15; migration `service_bill_payments`, numbered 0068 on this branch, not applied)

- **Online payment of the bill ("Pay online").** `POST /v1/service-requests/{code}/pay` (signed-in, verified, owner only: 404 for anyone else; rate rule `service_pay_user` 20 per 10 minutes). The request must be `billed` and the bill unpaid, else 409 `BILL_NOT_PAYABLE`. The Razorpay order amount is the bill's `total_paise` read in the database (home visit fee and GST already on the bill; the client sends nothing); one open order per bill (`payments_one_open_per_bill_uq`), so a double tap or a retry returns the same order. The checkout callback `POST /v1/payments/razorpay/verify` and the webhook are the order flow's, extended by purpose. A capture settles the bill (`method = online`, `paid_at`) and moves the request `billed -> paid -> completed` by the system in one transaction (the booking coins reward follows `paid` as before). Browser: `apps/web/src/lib/payments/pay-bill.ts`, loaded only on the tap (dynamic import; Razorpay checkout.js as the order flow).
- **Online and "paid at the workshop" never both settle.** Both take the request row first (lock order request -> bill -> payment) and the loser finds the request no longer `billed`: the workshop's mark is a 409 `WRONG_STEP`; a capture that arrives after the workshop marked it paid (or after a staff cancel) is recorded on its payment row, audited `payment.captured_needs_refund` once, and ONE refund request is raised in the refunds queue (source `duplicate_payment`, or `service_cancelled` after a cancel; idempotent per payment). The bill is never settled twice.
- **No coupons or coins on service bills.** Specs 03 and 20 apply them to product orders only; the bill is a snapshot of approved lines (builder ruling, below). Workshop analytics counts cash, UPI and card; online-paid bills show in billed totals but not in a payment-method column (not built).
- **Staff cancel.** Permission `service:cancel` (new, in ops_manager, city_manager and super_admin; needs `pnpm db:seed` to sync the catalogue), `POST /v1/admin/service-requests/{code}/cancel { reasonCode, version }`, city-scoped like routing (foreign city 404). Reason codes (`SERVICE_STAFF_CANCEL_REASONS`): workshop_unavailable, workshop_unresponsive, customer_asked, duplicate_booking, policy_violation, other. Allowed from every live state; the machine gained admin-only `cancelled` edges from `vehicle_received`, `estimate_sent`, `approved`, `no_work_approved`, `in_progress`, `ready`, `billed` and `paid` (customer and workshop edges unchanged; `completed` stays final: a finished job is a support ticket and the refunds queue, spec 05). The held hour goes back exactly once (`releaseRequestSlots`), pending proposals are withdrawn, a paid bill gets ONE refund request (approval-first, finance approves), the customer gets the new email `service_cancelled` (en + hi), the bell notice `service.cancelled` and push, and the event, audit row and analytics event `service_cancelled_by_staff` are written in the same transaction. A paid bill is normally `completed` at once, so in practice the refund path serves the transient `paid` state and late captures; see Q151.
- **Ranked suggestions.** `GET /v1/admin/service-requests/{code}/suggestions` (`service:route`; only for `needs_routing`, `awaiting_workshop`, `proposed`): eligible workshops (same rules as reassign) ranked by the pure `rankWorkshops` (`packages/shared/src/workshop-ranking.ts`): distance (PostGIS, inside 25 km of the pin; no pin = neutral), rating, acceptance (proposed / proposed + declined + timed out, last 90 days), median minutes to propose, load (open jobs / (capacity x 4)). Integer basis points, equal weights, busy / paused / suspended never ranked, ties by score then distance then id. Two SQL statements however many workshops. The admin Services card shows the list with the reasons in words and "Best match"; one click routes (the existing reassign); a failed ranking falls back to the nearest-PIN list.
- **Tests**: `packages/db/test/service-bill-payments.test.ts` (17), `apps/api/test/service-bill-payments.test.ts` (9), `packages/shared/test/workshop-ranking.test.ts` (7, seeded property runs; fast-check is not a dependency), machine edges in `state.test.ts`.
- **Not built**: customer "confirm" of a workshop-recorded cash payment (the workshop marks, as before), online column in workshop analytics, admin-tunable ranking weights, a staff screen listing stuck Razorpay orders for bills, expiry of abandoned bill orders (they stay open and cost nothing; a capture on one is refunded).

### Pass 3 UI truth (2026-11-16, QA bugs 4 to 6)

- **Paid sentence:** the customer's bill says "Paid online on {date}" when `bill.method` is `online` (a Razorpay payment, whatever the card/UPI instrument) and "Paid at the workshop on {date}" for cash/UPI/card taken by the workshop. The bill email and PDF already carry the same method ("Online payment").
- **Workshop job card estimate:** once the customer decided, the total is the approved lines only (the stored bill total once billed); undecided estimates total every line. Each line is marked Approved / Declined / Waiting for the customer. "with GST" only when the estimate carries GST (the workshop is registered).
- **Before photo gate:** with photos required, "Vehicle received" is disabled with "Add at least one before photo first." until a before photo exists, and re-checks when a photo is added or removed; the "Needed" badge of a stage shows only while that stage is empty.

- **Pass 5 wording (2026-11-16):** the estimate card shows "Approve the lines you want; the total appears here." (approvedTotalHint) until at least one line is approved (anyApproved), never "Approved total: 0". An unpaid bill with "Pay online" under it has one primary choice: the card drops its "Pay {total} at {workshop}" banner (ServiceBillView onlinePay) and the pay block reads "Pay {total} by UPI, card or net banking." with one secondary line "Or pay at the workshop when you collect your vehicle." (api_payAtWorkshopAlt).

## SEO (2026-11-17)

Workshop list and profile pages carry city-aware titles and descriptions (locale namespace `seo`), canonical +
hreflang and a `BreadcrumbList`. In API data mode the profile adds `AutoRepair` structured data (address, geo,
opening hours from `hours`, price range and services from the menu, rating only with reviews; never a phone number,
contact stays masked) and is listed in `sitemap.xml`. Demo workshops are `noindex` and never listed (not real
businesses). Decisions 2026-11-17 "SEO", runbook `docs/runbooks/seo.md`.

## Use my location → PIN (2026-11-28, founder: Sarona)

Built (`/api/geo/pincode`, `GET /v1/geo/pincode-near`, `apps/web/src/lib/geo/reverse-geocode.ts`, `components/workshops/pincode-choices.tsx`):

- **Never guess a PIN inside a served area.** OpenStreetMap says 493332 for almost all of Raipur, and even the nearest MechDost PIN centroid is wrong when PIN areas are irregular (Sarona, about 21.216, 81.597: real PIN 492099, nearest centroid 492013 at 1.8 km, 492099's post office 5.3 km away, fourth nearest). So the finder fills nothing and shows **"Which PIN is yours? Tap one, or type it above."**: the 5 nearest active MechDost PINs (PIN + area name in the page locale, Devanagari on /hi) as buttons (`aria-pressed`, 44 px) under the normal PIN field. Tapping one fills the field (still editable); the position the person gave (GPS) is kept for the search. Typing in the field clears the choices.
- **API** `GET /v1/geo/pincode-near?lat&lng&locale&limit` (public, 60/min per IP, Zod, OpenAPI tag `geo`): `{served, nearest:[{pincode, area, distanceM}]}`. Repo `findNearestPincodes` (PostGIS KNN `<->` on GIST index `pincodes_centroid_gix`, migration 0116, `ST_DWithin` bound; active PINs of **live** cities only, so multi-city by construction). Served means within `PINCODE_NEAR_MAX_KM` = 8 km of an active centroid (constant in `packages/shared/src/geo.ts`: Raipur's seed PINs lie within about 6 km of the centre, and Bhilai, 25 km away, is not served; not an admin setting because it is a heuristic that retires with Q12-B). Shortlist size 5 (`PINCODE_NEAR_DEFAULT`), max 10.
- **Outside every served area** (Mumbai, Bhilai): the reverse geocoder answer fills the field as before (editable), because OSM may be right elsewhere.
- **Provider interface** `ReverseGeocoder { id, authoritative, reverse() }`; today only OpenStreetMap Nominatim (`authoritative: false`; our server calls it, one request per second, coordinates rounded to ~100 m, cached a day, 10 per minute per client). When Q12-B adds an authoritative provider (Ola Maps or Google, selected in `selectGeocoder()` by env key) and it names one of the nearest active MechDost PINs, that PIN is auto-filled (still editable); otherwise the shortlist. No provider code beyond the interface until the founder supplies a key.
- If the PIN list is unavailable the route answers 502 and nothing is filled (no guess).
- Analytics (spec 12): `location_detected {source, pincodeFound, choices}`, `pincode_choice_picked {rank, choices}`.
- Tests: `apps/api/test/pincode-near.test.ts` (five Raipur points, none gives 493332, order equals haversine order over the seed; Sarona offers 492099; Hindi names; Mumbai and Bhilai not served; inactive PIN never offered; invalid input 400), `apps/web/test/reverse-geocode.test.ts` (Sarona fills neither 493332 nor 492013, authoritative provider, fallback, API down).

## Workshop inspection on the vehicle (built 2026-11-29, My Garage v3)

`POST /v1/workshop/requests/{code}/inspection`, permission `vehicle_inspection:write` (workshop_owner, workshop_staff), verified accounts, scoped to the workshop's own requests (another workshop's code is 404; a request without a saved vehicle is 404). Booking is the owner's consent for that visit. Allowed while the vehicle is at the workshop (vehicle received to ready); once the job is billed, paid or completed it is 409 `JOB_CLOSED`, before it is received 409 `INSPECTION_STATE`. Body: optional `odometerKm` plus up to 40 part checks (a measurement in the part's unit, or a condition bucket). Writes workshop-source `vehicle_part_checks` (with the workshop and the request) and the one workshop odometer reading of the request. The "vehicle received" step also writes its odometer reading to the vehicle's log (`syncWorkshopOdometer` inside `receiveInTx`, upward only). Events `garage_inspection_recorded`, `garage_part_checked`, `garage_odometer_logged`; audit rows `garage.inspection_recorded`.

- **Inspection on the job card (2026-11-29, My Garage v3):** the workshop may record a parts inspection from "vehicle received" until the bill (spec 07 "Workshop Record inspection"; customer sees it as "Verified by your workshop").

## Exact PIN from the government boundaries (2026-11-29, founder: "Build it now")

Founder, Sarona: real PIN 492099, OpenStreetMap 493332. Built on the Department of Posts 2025 PIN boundaries
(`pincode_areas`, spec 14, migration 0128; research `docs/research/raipur-pincode-map/`):

- **API** `GET /v1/geo/pincode-at?lat&lng&locale&limit` (public, 60/min per IP with the other `/geo/*` routes, Zod, OpenAPI
  tag `geo`): `{served, exact: {pincode, area} | null, nearest: [{pincode, area, distanceM}]}`. Repo `resolvePincodeAt`:
  `ST_Contains` on active polygons of live cities whose PIN is active. **Exact** only when the point is inside exactly
  one polygon and more than 150 m (`PINCODE_BORDER_M`) from its edge (the polygons are simplified). Otherwise
  `nearest` is the choice list with the polygon's PIN first (then neighbours within 150 m, then the nearest centroids,
  no repeats). A PIN without a polygon (the 2025 file lacks 492006, 492007, 492011, 492017) or a point outside every
  polygon gets the centroid shortlist as before; outside every live city `served: false` and the web keeps the
  OpenStreetMap fallback. Coordinates are never stored. `pincode-near` stays for compatibility.
- **Web** `fetchNearestPins` now calls `pincode-at`; `resolvePincode` fills the PIN when `exact` is set (still editable,
  no upstream call), otherwise shows the choices (`PincodeChoices`, polygon PIN first). Both finders already auto-fill a
  returned PIN. Area names follow the page locale (Hindi `locality_hi`). The Next.js route rounds coordinates to ~100 m,
  well inside the 150 m border margin. Not yet wired: the roadside request and the Ustaad pin screens use GPS directly
  and do not read a PIN.
- Tests: `packages/db/test/pincode-areas.test.ts` (seed, lookup, border rule, replacement), `apps/api/test/pincode-areas.test.ts`
  (Sarona 492099, Pachpedi Naka 492001, station area 492009, Mantralaya 492018, border choices, Mumbai not served, admin),
  `apps/web/test/reverse-geocode.test.ts`.

## Vehicle picker (founder 2026-12-01)

Every form that asks for a vehicle uses one picker (`apps/web/src/components/vehicles/vehicle-picker.tsx`): the form's
vehicle-type chips, then a searchable **make** combobox (popular makes first) and a **model** combobox (popular first,
years shown, Hinglish- and typo-tolerant search: "splender", "dezire", "एक्टिवा"), then an optional year and fuel. The
last option of each list is **"Other / not in the list"**: it opens a text field; the typed names are stored as before,
flagged `vehicle_custom = true`, and counted in the admin queue "Vehicles people typed". Signed-in customers see their
My Garage vehicles first as one-tap chips (plate masked "CG04 •• 1234") plus "Another vehicle". If the list cannot load,
the picker becomes two text fields (the form never blocks). WAI-ARIA combobox pattern (input keeps focus, arrows,
Enter, Escape, polite match count). Data: catalogue ids (`vehicle_make_id`, `vehicle_model_id`) + the text snapshot;
the API checks ids (exist, active, same type) and stores the catalogue names. Catalogue and sources:
`docs/research/vehicle-catalogue.md`; decision 2026-12-01.

Here: the booking form and "Let MechDost choose" (`booking-form-api.tsx`) send `vehicle` (text) plus
`vehicleMakeId` / `vehicleModelId` / `vehicleCustom` / `vehicleMakeName` / `vehicleModelName`, or `vehicleId` for a My
Garage chip (its catalogue ids are copied onto the request). Error `VEHICLE_NOT_IN_CATALOGUE` (422) for a bad id.

## "Verified since {year}" (2026-12-03, Partnr idea 7)

- **Data:** `workshops.verified_at` (timestamptz) + `verified_at_backfilled` (migration 0144). The trigger
  `workshops_stamp_verified_at` stamps the moment `location_verified` turns true (staff create/edit with
  `partners:approve`, the approved pin change), keeps it while it stays true and clears it when the location is
  un-verified (moving the pin). Rows already verified at 0144 carry the migration time, flagged as backfilled (an upper
  bound; no earlier record survived). Decisions 2026-12-03.
- **API:** `GET /v1/workshops` and `GET /v1/workshops/{slug}` add `verifiedSinceYear` (IST year of `verified_at`, or
  null). Only bookable workshops are returned, so paused, suspended, unpublished and busy workshops never show it. The
  admin switch `workshops.verified_since_chip` (spec 08) sends null everywhere.
- **Web:** finder card chip "Verified since 2026" (replaces "Location checked"; one line) and the workshop page eyebrow
  "Verified by MechDost since 2026"; without a year the old texts stay. Strings `finder.verifiedSince`,
  `finder.verifiedSinceBy` (en + hi). Demo data has no year (no claim about made-up workshops).
- **Tests:** `packages/db/test/workshop-verified-since.test.ts` (stamp, keep, clear, re-stamp, application writes
  ignored, IST year), `apps/api/test/workshop-verified-since.test.ts` (year on both answers, switch off → null),
  `apps/web/test/workshop-verified-since.test.ts` (en/hi text, year as string, older answers parse). State audit
  row `API-WS-VERIFIED-SINCE` (every card / some / none × long text).
- **Not built:** the chip on the home "Top workshops" band and the map popup (Q-VS-3).

## Service requests from courier PIN codes (2026-12-09, Open Chhattisgarh)

A remote Chhattisgarh PIN may request a service only when a bookable workshop serving the vehicle type is within the
15 km search radius of the PIN centre (PostGIS); the request's city is that workshop's. Else 422
`SERVICE_NO_WORKSHOP_NEARBY` ("No workshop near you yet", call or WhatsApp support) and nothing is stored. Switch
`service.remote_pincodes_enabled`.

## Workshops tab preview (2026-12-18, founder: "yes the workshops tab, add the preview")

While no workshop is published near the customer, the empty result (api mode, `noneFound`) keeps its one primary action ("Let MechDost choose" / "Book at a workshop" in home mode) and now also shows a labelled **Example** preview: a note ("This is an example of how workshops will look. Workshops in your area are joining soon.") and three made-up cards (`workshopExample.*`, `workshop-example-preview.tsx`): an Example chip, name, area, two services, a "Services Rs x to Rs y" range. Cards have no link, button or booking and an `aria-label` that says they are examples. The preview is rendered on the server by `workshops/page.tsx` and passed into the client finder as the `emptyPreview` slot, so it adds no client JS. No separate roadside link: the roadside card already sits at the top of the page where the city has it. **Audit 2026-12-18:** no star rating and no review counts on the example cards (invented numbers mislead even with the tag); the preview never shows in home-visit mode; the admin switch `workshops.example_preview` (global, default on; Admin > Settings > Services) turns it off, read by the page through the public `GET /v1/workshop-example-preview` (cached 60 s under the `workshops` tag; a failed answer hides the cards). The idle state (before a location) and the demo finder are unchanged. Test: `apps/web/test/workshop-example-preview.test.ts`.
