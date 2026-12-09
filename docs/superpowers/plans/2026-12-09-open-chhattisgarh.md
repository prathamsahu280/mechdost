# Open Chhattisgarh Implementation Plan

> For agentic workers: use executing-plans; steps use checkboxes.

**Goal:** Customers from any Chhattisgarh PIN code can order products (courier, admin routes) and request a service or
roadside help when a workshop or responder is nearby, without touching Raipur behaviour.

**Architecture:** `pincodes` gets `served_mode` (`local`|`remote`) and `fulfilment_city_id`. A remote PIN has
`city_id = NULL` (so every existing city-joined path refuses it exactly as today) and a fulfilment city; only the
checkout, catalogue offer, routing, service-request and roadside paths read it. `orders.remote_delivery` snapshots the
mode. Switch `orders.remote_pincodes_enabled` (default on) off restores today.

**Tech Stack:** Drizzle + PGlite tests, Hono + zod-openapi, Next.js, next-intl (en + hi).

**Spec:** docs/specs/15-multi-city.md "Open Chhattisgarh"; founder 2026-12-09 (decisions.md).

## Global Constraints

- Integer paise; conditional updates; orders snapshot mode; every string en + hi; settings have a category.
- Migration number 0154 (0153 is taken by the unmerged "sell on order" branch).

## Review Focus

- A remote PIN must never reach shop coverage lists, partner applications or the admin PIN list (city_id NULL).
- Outside Chhattisgarh refused with a distinct code.
- Switch off: remote PIN behaves as an unknown PIN.
- COD refused for remote unless the admin enables it.
- Service/roadside: no provider nearby gives a friendly code, never a created request.

### Task 1: Data and seed

Files: packages/db/seed/cg-pincodes.json, packages/db/src/cg-pincodes-seed.ts, seed-cg-pincodes.ts, test cg-pincodes.test.ts.

- [ ] test: seed adds remote PINs, second run adds 0, existing local PIN untouched, `--dry-run` writes nothing.
- [ ] `upsertCgPincodes(db, file): {inserted, existing}`; add-only; remote rows city_id NULL.

### Task 2: Schema 0154 + shared constants + settings

- [ ] pincodes.served_mode/fulfilment_city_id + CHECK; orders.remote_delivery; settings keys with labels en/hi.

### Task 3: Resolve + quote + order

- [ ] `resolveDelivery(db, pin)` -> local | remote | off | outside_state; quote and catalogue offer use it; COD rule; fee.

### Task 4: Routing and admin queue

- [ ] rank shops of the city for remote orders; queue item `remote`; filter; mode forced to `shop`; reject refunds.

### Task 5: Services and roadside

- [ ] nearby-provider gate with friendly codes `SERVICE_NO_WORKSHOP_NEARBY`, `RSA_NO_RESPONDER_NEARBY`.

### Task 6: API and web

- [ ] pincode place `mode`; web promise lines; analytics events; admin tag/filter; Hindi coverage.

### Task 7: Docs, learnings, full gates.
