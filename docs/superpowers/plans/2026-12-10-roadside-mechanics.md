# Plan: roadside jobs for individual mechanics (2026-12-10)

Founder: "yes build it, mechanics should get roadside jobs too", then (design change the same day) "and the admin will
just like route the assistance to a mechanic or workshop , mechanics location wont really be that important, its on the
mechanic wether to accept it or not".

## Advisor brief (mechdost-advisor, run before the first change)

- Context: CLAUDE.md, progress, decisions (roadside 2026-11-24 and after, Open Chhattisgarh 2026-12-09, mechanic mode B),
  specs 22, 07, 23, 13, 14, 15.
- Areas: DB, API, RBAC, orders-like routing, notifications, i18n, analytics, UI.
- Hard rules touched: 3 (one active offer per request, version CAS, conditional UPDATE), 7 (city scoped), 8 (admin switch),
  9 (events), 10 (en + hi), 16 (typed enums and codes).
- Conflict resolved: the first brief asked for GPS, radius and PIN-centroid matching; the founder's later message replaces
  it with admin routing. No location column, no radius, no `roadside.mechanic_pin_centroid_ok` setting were built.
- Risks: (1) forking the dispatch rule: one SQL rule serves both kinds. (2) a mechanic job leaking to another mechanic:
  every lookup is by the caller's own application ids (404). (3) behaviour change for workshops with the switch off: all
  new SQL branches and the staff alert are behind `roadside.mechanics_enabled`; the existing 52 roadside tests pass
  unchanged.
- Learnings applied: tests must prove the switch-off regression; new notice kinds need catalogue + priority + staff
  permission + en/hi text.

## Step 1: how roadside works today (read from code)

- `rsa_requests` (state machine `rsaMachine`, conditional UPDATE on status + version), `rsa_offers` (one active offer per
  request: partial unique index), `rsa_events` (append-only), `rsa_bill_lines`, `rsa_arrival_codes`, `rsa_city_settings`.
- Dispatch is MANUAL today (`routing_mode = manual`): staff open "Needs dispatch", see ranked suggestions (eligible SQL in
  `repo/roadside-dispatch.ts`: bookable workshop, opted in, vehicle and problem type, towing, own radius, not already
  declined), send one offer with the city timer. Workshop accepts (arrival code issued, customer notified) or declines or
  times out (worker sweep every 30 s) and the request returns to `requested`.
- Job steps (`roadside-job.ts`): on my way, arrival code (5 tries, audited override), start, bill lines, cash mark (staff
  alert `staff.rsa_cash`) or online balance (`roadside-payments.ts`).
- Responder identity was `workshop_id` everywhere; permission `roadside:respond` scoped to workshops.
- A mechanic is an approved `partner_applications` row (kind `mechanic`, `applicant_user_id` = the account); standing
  (`approved`/`paused`/`suspended`) in `mechanic-standing.ts`; mechanic mode B and the Mechanic Network use the same
  identity (`ustaadEligibilityOf`).

## Decisions

- Responder kind = `workshop | mechanic`: `rsa_requests.mechanic_id` and `rsa_offers.mechanic_id` (FK to the application),
  `workshop_id` nullable on offers, CHECKs "exactly one" (offers) and "not both" + "one once accepted" (requests).
  `rsa_offers.responder_type` already existed.
- Profile table `rsa_mechanic_responders` (application id PK): enabled, available_now, vehicle types, problem types (no
  towing, CHECK), version. No location, no radius.
- ONE eligibility SQL (UNION ALL of the two kinds) used by suggestions and by the offer check. Rank: mechanic in the
  request's own PIN, then distance (workshops to the pin; mechanics from their PIN centre, display only), then accept rate.
- Routing: staff only (mirror of product-order routing). Mechanics never see an unaddressed request.
- Mechanic actor in the state machine is `workshop` (the responder role); events carry `responderKind`.
- Nearby-help rule: with the switch on, a city with at least one eligible mechanic counts (no radius).
- Switch `roadside.mechanics_enabled` (per city, default off).

## Steps (all done, one commit each)

1. DB: migration 0158, repos (`roadside-mechanic.ts`, dispatch, job, core, messages, notices, remote-nearby).
2. API: `/mechanic/roadside/*`, offer body takes workshopId or mechanicId, `/admin/mechanics/roadside`, `.../roadside-off`.
3. Web: `/partner/mechanic` page, dispatch list shows both kinds, admin mechanics page shows the profile.
4. Tests: `packages/db/test/roadside-mechanic.test.ts`, `apps/api/test/mechanic-roadside.test.ts`.
5. Docs.
