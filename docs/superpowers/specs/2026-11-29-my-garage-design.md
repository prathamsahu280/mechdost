# My Garage v3 — design (2026-11-29, founder-approved scope)

Founder, 2026-11-29 ~04:00 IST: "we will still go with our design, just take improvements" from the reference demo and
brief; changes: (1) customer AND mechanic can enter data, (2) take features from the reference, (3) real parts health
(many parts, condition, life left, replace-by, health score), (4) health score with stated rules: parts 50%, papers
25%, servicing 25%, (5) papers done properly (insurance, PUC, RC, road tax, licence; fitness + permit for commercial)
with a papers tab and Due/Watch states, (6) AI features, (7) customers can print or photograph their records.
"properly study and review and research first with visuals then go ahead and build it overnight".

Research: `2026-11-28-my-garage-research.md` (rounds 1–3), `docs/research/my-garage-papers.md`,
`docs/research/my-garage-parts-health.md`, `docs/research/my-garage-ai-features.md`, codebase audit (progress.md).
Look: our night-garage demo v2 (`docs/design/my-garage-2026-11-28/index.html`) stays; the app version uses MechDost
tokens (navy/orange, Manrope/DM Sans, light + dark) — the demo's dark garage mood becomes the vehicle header band.

## Rules (single source: `packages/shared/src/garage/`)

- **Who writes:** owner entries are tagged `source = owner` ("Added by you"); workshop entries `source = workshop`
  ("Verified by workshop", with workshop name + date). Nobody edits the other side's rows; the owner can **flag** a
  workshop entry (reason code + note) — staff review in admin later.
- **Mechanic access by consent:** a workshop writes inspections only on a service request it holds (booking = consent
  for that visit), permission `vehicle_inspection:write` (workshop_owner, workshop_staff), scoped like `service:work`.
  QR sticker + one-tap approval for walk-ins = phase 2.
- **Parts:** catalogue per vehicle type (2W, 3W, 4W; EV parts) seeded from the research table (codes, en/hi names, km
  and month intervals, unit, new/limit values, safety_critical, `confidence`); intervals admin-editable (rule 8).
  A check stores the measurement when there is one (mm, V, %), else a bucket (good 85 / fair 55 / worn 25 /
  replace_now 5). Life left now = clamp(L0 − 100·max(km_used/km_interval, months/month_interval)). Status: Good ≥60,
  Watch 30–59, Due <30. Every card shows "Last checked N days ago"; safety-critical parts never show Good without a
  dated check; unchecked parts show "Not checked yet" (never a fake number).
- **Papers:** kinds insurance (TP and OD dates separately), puc, rc, road_tax, licence, fitness, permit. Store the
  **printed valid-until date** (PUC rules changed 13 Nov 2026 — no computed validity), last 4 of numbers only, issuer,
  a few typed facts (insured value, NCB %, premium paise), optional photo (WebP, EXIF stripped, private bucket,
  signed URLs). Status: Due = expired, Watch = within the paper's lead window, Good, plus "Add" / "Not needed".
  Default lead days: insurance 30/7/1, PUC 15/5/1, RC 90/30/7, licence 90/30/7, fitness 30/15/3, permit 60/30/7,
  road tax (commercial) 15/7/1. Copy: "Keep official copies in DigiLocker or mParivahan. Copies here are for reminders."
- **Health score (0–100):** parts 50, papers 25, servicing 25 (founder). Parts = criticality-weighted mean of
  checked parts (safety 3, important 1.5, other 1); never-checked parts excluded; if checked weight < 50% → Parts shows
  "Not enough checked" and is left out. Papers = mean of insurance, PUC, RC, road tax: expired 0, Watch 60, Good 100.
  Servicing = on-time services in the last 12 months. Missing components renormalised openly; score needs ≥ 2
  components. A safety part ≤ 10% caps the total at 60. "How is this worked out?" shows the sum. Guide, not diagnosis.
- **Service history:** timeline merges MechDost jobs (service_requests + bills, verified) and owner-logged visits
  (outside MechDost). Odometer log: owner entries + workshop "vehicle received" readings (synced to the vehicle).
- **Reminders:** rules, no LLM — papers (lead days), parts (Due or within 500 km / 30 days), service due (km interval
  from last service km, time interval; days estimated from the odometer trend). Daily worker sweep → outbox with dedupe
  `garage:<vehicle>:<kind>:<ref>:<lead>`; channels in-app + push + email now, WhatsApp/SMS when switched on; opt-in per
  channel; max 1 message per vehicle per week except expiry-day; snooze; tick-off. Each reminder says WHY.
- **Print / photo:** a print view of the vehicle record (header, papers summary masked, parts table, service history)
  with `@media print` and a "Save as PDF / Print" button; papers keep their photo for viewing.
- **AI (real, never simulated; off until `GARAGE_AI_ENABLED` + key):** P1 — paper photo → fields (Haiku, user confirms
  every field), plain EN/HI summary from records (Haiku, each sentence cites record ids), ask-about-my-vehicle grounded
  Q&A (server refuses answers without a valid citation). Rules-based smart reminders. Hard cap ₹10/vehicle/month,
  per-user rate limits, admin flag per feature, prompts never logged. P2 — quote check, upsell guard, message draft,
  voice job card (needs a new STT decision; Q-STT-1 said no). Later — photo part check (not reliable enough yet).
- **Fleet view:** later (phase 3).

## Build split (overnight)

- **A — data + API** (packages/db, apps/api): migration 0123 (`garage_parts` catalogue, `vehicle_papers`,
  `vehicle_part_checks`, `vehicle_service_logs`, `vehicle_odometer_log`, `vehicle_flags`, reminder prefs + new media
  owner kind `vehicle_paper`, vehicles: colour, purchase month, segment), repos, `/v1/me/garage/*` routes, workshop
  `POST /v1/workshop/requests/{code}/inspection`, odometer sync from vehicle-received, daily reminder sweep, seed.
- **B — shared + web** (packages/shared/src/garage, apps/web): DTOs (Zod), rules (status, life-left decay, health
  score, reminder due dates) with unit tests, i18n en + hi, the My Garage page (vehicle header with score ring, tabs
  Overview · Parts · Papers · History · Reminders · Ask), print view, demo-mode data, analytics events.
- **C — AI P1** (apps/api/src/garage-ai): paper OCR, summary, grounded Q&A behind config + caps, after A/B land.
  A and B start together; B owns `packages/shared/src/garage/*` (A imports from it; agree names via this doc).
