# My Vehicles: add-vehicle redesign, more vehicle pictures, owner photo with cut-out (design, 2026-12-08)

Status: **design for founder review, nothing built.** Author: research/design agent for the lead. Read-only on code.
Founder request (2026-12-08, with a screen recording): (a) "we need to get more images for my vehicles so people can
add it"; (b) "improve the ui of add vehicles"; (c) "give the users an option so that they can add their own image and
then we get the cutout out of it … plan the rest like how u would show the image in the my garage".

Commit target (lead): `docs/superpowers/specs/2026-12-08-my-vehicles-add-and-photos-design.md`.

---

## 0. Advisor brief (mechdost-advisor, quoted)

```
ADVISOR BRIEF — My Vehicles: add-vehicle redesign + more pictures + owner photo cut-out (design only)
Context loaded: CLAUDE.md; docs/progress.md (top, 2026-12-06..08); docs/decisions.md 2026-12-01 (vehicle catalogue +
  picker), 2026-12-02 (free-licensed photos; bay with real photos; admin switch garage.vehicle_photos_enabled),
  2026-12-04 design upgrade (4C "Vehicle added", 8A cord), 2026-12-06 ("My Vehicles" name), Baymard autocomplete
  research (2026-12-02 header search), Supabase/R2 free limits (2026-11-26), R2 = Ustaad-only (delivery agents entry);
  docs/questions-for-user.md Q-GAR-PHOTO-1, Q-GAR-IMG-1, Q-GAR-IMG-2, Q-GARAGE-AI-1; docs/specs/01 (My Garage
  sections), 12 (garage_add_open/done, vehicle_picker_*); docs/research/garage-vehicle-imagery.md; deploy runbook
  (server 2 vCPU, 1.9 GB RAM); code: components/garage/g-add.tsx, g-sheet.tsx, g-bay.tsx, components/vehicles/
  vehicle-picker.tsx, content/vehicle-photos.ts, packages/shared/src/vehicle-catalogue*.ts, routes/garage.ts (paper
  photo upload), ustaad/media/verify.ts + safety/classifier.ts, packages/db/scripts/vehicle-photos/*, seed JSONs.
Areas: UI · API · DB/schema · uploads/storage · privacy (DPDP) · analytics · i18n · performance · admin · licences.
Hard rules:
  ⚠️ R3 data integrity: one active owner photo per vehicle (partial unique index), picture choice by conditional
     UPDATE with version, cut-out job idempotent by photo id.
  ⚠️ R4 security: uploads = new attack surface → reuse the paper-photo path (size cap, sniff, re-encode, EXIF/GPS
     strip, private bucket, signed URLs ≤ 10 min, per-user rate limit, 404 for foreign ids).
  ⚠️ R6 performance: the add sheet is inside the lazy garage chunk; no model weights in the browser; thumbnails 160 px
     lazy; catalogue index ≈ 35 KB gz cached.
  ⚠️ R8 admin control: switches for own photos, cut-out provider, monthly cap; admin hide with a reason code.
  ⚠️ R10 Hindi: 0 of 997 models have nameHi (allowed: model names are brand names, Latin script OK), all new copy
     en + hi; body/type labels exist.
  ⚠️ R16 ML-ready: picture source, cut-out outcome and failure reasons are codes, not text.
  ❌ none if the open questions keep their defaults.
Conflicts / corrections:
  - Brief suggests "R2 private + signed URLs"; decisions say R2 is Ustaad-only and garage photos live in the private
    Supabase bucket. Supabase free storage is 1 GB for the whole site → owner photos should go to R2 (10 GB free)
    through the existing MediaHost adapter. Needs a decisions entry (Q-VPH-2).
  - The catalogue pipeline uses rembg isnet-general-use; the IS-Net weights' licence is not stated on the DIS repo
    (only the code is Apache-2.0) and rembg's DEFAULT model is now bria-rmbg (non-commercial). Pin models always;
    move the pipeline to birefnet-general (MIT) on its next run (P1).
  - @imgly/background-removal (AGPL-3.0) and briaai RMBG-1.4/2.0 self-hosted (non-commercial) are excluded.
  - Q-GAR-ADDPRESET (2026-11-30: a new vehicle starts with nothing chosen) still holds: the "All" scope chip in the
    new search is a filter, not a preset vehicle value.
Risks: (1) cut-out quality on cluttered Raipur street photos → confidence gate + framed-photo fallback; (2) storage
  and per-image cost growth → caps, replace-deletes, admin cap; (3) personal data in photos (plates, faces, homes) →
  private by default, consent line, no sharing, EXIF strip, plate-blur tool (P1).
Improvements: P0 one search for make+model ("Activa 6G", "Thar"); P0 two screens instead of three; P0 owner photo
  (covers 100 % of a user's own vehicles, no licence); P1 Commons expansion; P1 plate blur; P2 tap-to-mark headlight
  for lamp beams on owner photos.
Decisions needed: Q-VPH-1..7 (§ 6) → docs/questions-for-user.md with defaults.
Docs to update when built: spec 01 (My Garage add flow + vehicle picture), spec 08 (admin owner photos + settings),
  spec 12 (events), spec 13 (upload surface), spec 14 (vehicle_photos invariants), decisions.md, data model,
  docs/research/garage-vehicle-imagery.md (coverage table), runbooks/monitoring.md (R2 usage), progress.md.
Skills to run next: brainstorming → writing-plans; ui-ux-pro-max → shadcn-component-discovery → frontend-design;
  hono; drizzle-postgis-supabase; next-intl-hindi; test-driven-development; website-testing before done.
Applicable learnings: agent-brief checklist; no-reload-feel; ui-consistency-checks (paired controls, type scale,
  44 px targets, iPhone Safari run); ui-redesign-feedback (restyle real flows, invent no toggles); ask-when-in-doubt.
```

Skills used for this doc: mechdost-advisor (above), brainstorming (structure: options → recommendation → open
questions; the founder dialogue is replaced by the questions in § 6 because this is a subagent pass),
ui-ux-pro-max (UX guideline search: autocomplete "show predictions as user types", no-results "suggest instead of a
dead end", visible focus inside modals, progress feedback for multi-step; plus the Baymard rules already in
decisions 2026-12-02: 4–8 rows on phones, about 10 on desktop, no inner scroll area on desktop), frontend-design
(direction in § 1.3 and § 4).

---

## 1. Add-vehicle redesign

### 1.1 What is wrong today (from the recording and `g-add.tsx`)

| #   | Problem                                                                       | Cause in code                                                                              |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| P1  | Three steps for what is mostly one choice                                     | Step 1 type + picker, step 2 variant/body/year/fuel, step 3 paint/plate/odometer           |
| P2  | Small on desktop                                                              | `.g-sheet-in { max-width: 460px }` for every sheet                                         |
| P3  | Make and Model are two half-width comboboxes                                  | `VehiclePicker` lays two combos side by side                                               |
| P4  | Model list cramped: "CB125 Hor…", inner scroll, list overlaps the Next button | listbox is an absolutely positioned popup with its own max-height inside a scrolling sheet |
| P5  | No pictures while choosing                                                    | `CatalogueModelDto` has no slug/photo; photos only matched in the bay                      |
| P6  | "Choose or type the make to continue."                                        | `g_missing_make` shown under a button the person has not pressed                           |
| P7  | You must know the make first                                                  | catalogue API is make → models; people think "Activa", "Thar", "Splendor"                  |

### 1.2 New flow: two screens, search first

```
 [Add vehicle]  ──►  1. FIND  (search or tap a popular tile)  ──►  2. CONFIRM  (picture, year, fuel*, optional details)  ──►  Park in bay  ──►  4C "Vehicle added"
                                     │
                                     └─ "Can't find it? Add “<query>”"  ──►  2'. CUSTOM (type, make, model)  ──►  CONFIRM
```

`*` fuel is asked only when the model has more than one fuel.

What disappears or becomes optional:

| Field                                   | Today                 | New                                                                                                                                                   |
| --------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vehicle type (2W/3W/4W)                 | required chips, first | **inferred from the model**; asked only on the custom path. The scope chips on FIND are an optional filter                                            |
| Make                                    | required combobox     | **inferred from the model** (one search covers make + model)                                                                                          |
| Body (scooter/motorcycle)               | asked for every 2W    | **taken from the catalogue `body`**; asked only on the custom path                                                                                    |
| Year                                    | required chips        | required, one tap: chips limited to the model's `yearFrom…yearTo` (≤ 8 years: all chips; more: the last 6 + "Other year"). See Q-VPH-3 for "Not sure" |
| Fuel                                    | required chips        | **auto when the model has one fuel** (shown as a filled chip, changeable); chips only when 2+                                                         |
| Variant, colour, number plate, odometer | step 2/3              | collapsed under **"More details (optional)"** on CONFIRM, closed by default; each still editable later in the bay                                     |
| Own photo                               | none                  | **"Add your photo (optional)"** on CONFIRM (§ 3), or later from the bay                                                                               |

Result for a catalogue vehicle with one fuel: **search, tap, tap year, Park** = 3 taps + typing.

### 1.3 Visual direction (frontend-design, within the garage tokens)

Keep the garage's own theme (`--g-*` / `--gb-*` tokens, Manrope headings, DM Sans body, accent `#ea5728`, 24 px sheet
radius) — no new colours or fonts, so no decisions entry for tokens. The "showroom card" idea: every row and tile
shows the vehicle **on the same studio floor** as the bay (transparent cut-out on a soft floor gradient + contact
shadow), so the list already looks like the garage it is about to park in. Vehicles without a photo show the body
silhouette (the existing `g-art` drawings, one per body) in the same frame, muted ink, so a missing photo reads as
"generic" not "broken". One primary action per screen (none on FIND: a tap on a result is the action; "Park in bay"
on CONFIRM).

### 1.4 Mobile (< 640 px): bottom sheet

FIND — sheet opens at full height (`min(92dvh, visual viewport − 8px)`, the existing keyboard lift), search field
focused, list is the sheet body (no popup, no inner scroll box, nothing to overlap):

```
┌──────────────────────────────────────┐
│               ───                    │  grab handle
│ Add vehicle                     [✕]  │  h3 + close (44 px)
│ ┌──────────────────────────────────┐ │
│ │ 🔍 Search: Activa 6G, Thar, Ape… │ │  combobox input, 48 px
│ └──────────────────────────────────┘ │
│ [ All ] [ Scooter & bike ] [ Auto ] [ Car ]   ← scope filter (radio chips, scrolls sideways if Hindi is long)
│                                      │
│ Popular in Raipur                    │  (empty query)
│ ┌────────┐ ┌────────┐ ┌────────┐     │  2 cols on 360–389 px, 3 cols ≥ 390 px
│ │ [pic]  │ │ [pic]  │ │ [pic]  │     │  tile 104×96: picture 16:10 + name 2 lines
│ │Activa  │ │Splendor│ │ Swift  │     │
│ │6G      │ │+       │ │        │     │
│ └────────┘ └────────┘ └────────┘     │
│ … 9 tiles (popular of the scope) …   │
│ Your recent: [Pulsar 180] (if any)   │
└──────────────────────────────────────┘
```

Typing "acti" (list replaces tiles; 8 rows max on phones, "Show more" row after 8):

```
│ ┌──────────────────────────────────┐ │
│ │ 🔍 acti                       ✕  │ │
│ └──────────────────────────────────┘ │
│ ┌────┐ Honda Activa 6G               │  row 64 px: thumb 72×45 (16:10)
│ │pic │ Scooter · 2020– · Petrol      │  meta line, matched text bold
│ └────┘                               │
│ ┌────┐ Honda Activa 125              │
│ │sil │ Scooter · 2008– · Petrol      │  silhouette when no photo
│ └────┘                               │
│ ┌────┐ Honda Activa (2001–2008)      │
│ │pic │ Scooter · ~2001–2008          │
│ └────┘                               │
│  …                                   │
│ ＋ Can't find it? Add “acti” yourself │  always the last row
│ 3 results                            │  polite live region (visually hidden)
```

Names never truncate: the name wraps to two lines (`text-wrap: balance`), the meta line truncates last. Rows are
full width.

CONFIRM (same sheet, slides left; Back returns to FIND with the query kept):

```
┌──────────────────────────────────────┐
│ ‹ Back            Add vehicle   [✕]  │
│ ┌──────────────────────────────────┐ │
│ │        [ big picture 16:10 ]     │ │  studio floor + contact shadow (photo or silhouette)
│ └──────────────────────────────────┘ │
│ Honda Activa 6G           [Change]   │  Change = Back
│ Scooter · Petrol                      │
│                                      │
│ Year                                 │
│ [2025][2024][2023][2022][2021][2020] [Other year]
│                                      │
│ Fuel   (only if 2+ fuels)            │
│ [Petrol] [CNG]                       │
│                                      │
│ ▸ More details (optional)            │  disclosure: colour, number plate, odometer, variant
│ ▸ Add your photo (optional)          │  disclosure: § 3 flow
│                                      │
│ ┌──────────────────────────────────┐ │
│ │          Park in bay             │ │  sticky footer, the only primary button
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```

The year missing message appears **only after a press** of "Park in bay" (fixes P6), next to the Year group, and
focus moves to the first year chip.

### 1.5 Desktop (≥ 1024 px): wider dialog

Dialog `width: min(760px, 92vw)`, centred, max-height 86vh (scoped modifier `.g-sheet-in[data-wide]`, the other
garage sheets keep 460 px). FIND: popular grid 4 columns; results list ≤ 10 rows, no scroll area (Baymard), "Show
more" after 10. CONFIRM: two columns.

```
┌───────────────────────────────────────────────────────────────────────────┐
│ ‹ Back                         Add vehicle                           [✕]  │
├───────────────────────────────────┬───────────────────────────────────────┤
│                                   │ Honda Activa 6G              [Change] │
│      [ picture 16:10, 340 px ]    │ Scooter · Petrol                      │
│      studio floor + shadow        │                                       │
│                                   │ Year  [2025][2024]…[2020][Other year] │
│   Photo: author, CC BY-SA · edited│ Fuel  (if 2+)                         │
│   (credit line, same as the bay)  │ ▸ More details (optional)             │
│                                   │ ▸ Add your photo (optional)           │
│                                   │                       [ Park in bay ] │
└───────────────────────────────────┴───────────────────────────────────────┘
```

768–1023 px: the wide dialog in one column (picture on top), as on phones but centred.

### 1.6 The combined search

- **Data:** new public endpoint `GET /v1/vehicles/index` → every active model in one compact answer:
  `{ id, slug, makeId, make, makeHi, name, nameHi, aliases, makeAliases, type, body, fuels, yearFrom, yearTo,
yearsApprox, popular, sort }`. ~997 rows ≈ 140 KB raw, ≈ 30–40 KB gzip (estimate). Same per-IP limit (120/min) and
  2-minute instance + 5-minute shared cache as the existing picker lists, plus `Cache-Control: public, max-age=300,
stale-while-revalidate=3600` and an ETag (catalogue version). Fetched once when the sheet opens (prefetch on the
  "Add vehicle" button's pointerdown); held in memory for the visit.
- **Matching:** extend the shared, already property-tested `searchVehicleItems` with a `make + model` text and the
  make's aliases, so "activa 6g", "honda activa", "thar", "splendor plus", "pulsar ns", "हीरो स्प्लेंडर" (make Hindi +
  model alias), "maruti swift dzire" all rank. Tokens may match make or model in any order; a model-only hit scores
  above a make-only hit; popular breaks ties; discontinued models rank below current ones with the same score.
- **Empty query:** "Popular" tiles = `popular && !discontinued` of the scope, ordered by `sort` then the new
  `garage_add_done` counts (P2: admin "pin to top" already exists via `sort_order`). "All" scope shows a mix: 5 two-
  wheelers, 1 auto, 3 cars (setting `garage.add_popular_mix`, default 5/1/3 — Raipur owners are mostly 2W).
- **Saved vehicles** (`saved` chips of the picker) are not shown here (they are already in the garage).
- **Offline / index failed:** the FIND screen falls back to today's picker behaviour (make → model text fields).

### 1.7 Custom (not in the catalogue)

The last row "Can't find it? Add “<query>” yourself" opens CUSTOM (same sheet):

```
│ Vehicle type   [Scooter & bike] [Auto] [Car]      (required; pre-selected from the scope chip if one was set) │
│ Scooter or motorcycle?  [Scooter] [Motorcycle]    (2W only)                                                   │
│ Make   [ Honda            ▾ ]   combobox over makes of the type, "Other" allowed (pre-filled when the query     │
│                                   starts with a make or alias: "honda shine 100" → Honda)                       │
│ Model  [ Shine 100          ]   text, pre-filled with the rest of the query                                     │
│ [ Continue ]                                                                                                    │
```

Then CONFIRM with the silhouette, years 1990…next year, all fuels of the type. Stored exactly as today:
`vehicleCustom: true`, names typed, recorded in `vehicle_custom_entries` → admin "Vehicles people typed".

### 1.8 Keyboard and screen readers

- WAI-ARIA 1.2 combobox (as the picker already does): input `role=combobox`, `aria-expanded`, `aria-controls`,
  `aria-activedescendant`; list `role=listbox`; rows `role=option` with the name + meta as the accessible name, the
  picture `alt=""` (decorative; the name is in text). ↑/↓ move, Home/End, Enter picks, Escape clears the query (a
  second Escape closes the sheet). Result count in a polite live region ("8 vehicles found", "No vehicle found, add
  it yourself").
- Popular tiles are buttons in a `role=list`; scope chips a radio group (`role=radiogroup`, arrow keys).
- CONFIRM: focus goes to the heading on enter and back to the search input on Back; Year/Fuel are fieldsets with
  legends; errors use `aria-describedby` and `aria-invalid`; the sticky footer never covers the focused control
  (WCAG 2.4.11: scroll-padding-bottom = footer height).
- Targets ≥ 44 × 44 (rows 64 px, tiles 96 px, chips 44 px); visible focus ring token; reduced motion = no slide.

### 1.9 Analytics (spec 12; same change as the UI)

Client events (pseudonymous, no plate text, no free text except a capped normalised query on "no result"):

| Event                                                      | Props                                                                                                     |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `garage_add_open` (exists)                                 | `+ entry: bay_empty                                                                                       | rail                        | menu`                                                   |
| `vehicle_search_used` (once per sheet, on first keystroke) | `surface: garage`                                                                                         |
| `vehicle_search_no_result`                                 | `scope`, `q_norm` (normalised, ≤ 40 chars, letters/digits only — the admin uses it to grow the catalogue) |
| `vehicle_search_pick`                                      | `source: popular                                                                                          | search                      | recent`, `rank`, `type`, `body`, `hasPhoto`, `queryLen` |
| `vehicle_custom_started`                                   | `type                                                                                                     | null`, `fromQuery: boolean` |
| `garage_add_step`                                          | `step: find                                                                                               | confirm                     | custom                                                  | details_open | photo_open` |
| `garage_add_abandon`                                       | `step`, `ms_open` (on close without parking)                                                              |
| `garage_add_done` (exists)                                 | `+ withYear, withPlate, withOdo, withColour, picture: catalogue                                           | silhouette                  | own_pending`                                            |
| `vehicle_picker_completed` (exists)                        | unchanged, fired on Park                                                                                  |

### 1.10 Hindi

All new strings in `packages/shared/i18n` (en + hi), e.g. "Search: Activa 6G, Thar, Ape…" / "खोजें: Activa 6G,
Thar, Ape…", "Popular in Raipur" / "रायपुर में लोकप्रिय" (city name from the city record, not hard-coded), "Can't
find it? Add “{q}” yourself" / "नहीं मिला? “{q}” खुद जोड़ें", "More details (optional)" / "और जानकारी (वैकल्पिक)",
"Add your photo (optional)" / "अपनी फ़ोटो जोड़ें (वैकल्पिक)". Model names stay Latin (brand/model names are on the
hard-rule-10 allowlist; 0 of 997 models have `nameHi`); make names use `nameHi` where set (10 of 77). Body and type
labels already exist. The hindi-coverage e2e must open the sheet on `/hi/garage` (both screens + custom).

---

## 2. More vehicle pictures

### 2.1 Coverage today (measured 2026-12-08 from the seed files and `content/vehicle-photos.ts`)

Catalogue: **997 models, 77 makes** (607 current, 390 discontinued). Shipped reviewed cut-outs: **30 models (3.0 %)**,
from 14 makes. Manifest: 30 photos + 71 gaps (photo_quality 40, no_free_photo 15, not_processed 7, wrong_model 3,
people_overlap 3, provenance_doubt 3; 27 gaps keep a usable-looking candidate).

| Type                              |  Models |     With photo | Popular models | Popular with photo |
| --------------------------------- | ------: | -------------: | -------------: | -----------------: |
| 2W scooter/bike/moped             |     453 |     13 (2.9 %) |             89 |           9 (10 %) |
| 3W auto / e-rickshaw / cargo      |      82 |      1 (1.2 %) |             10 |           1 (10 %) |
| 4W car / SUV / MUV / van / pickup |     462 |     16 (3.5 %) |            167 |         16 (9.6 %) |
| **All**                           | **997** | **30 (3.0 %)** |        **266** |     **26 (9.8 %)** |

By body: scooter 7/125, motorcycle 6/318, moped 0/10, auto_passenger 1/39, auto_cargo 0/33, e_rickshaw 0/10,
hatchback 4/75, sedan 2/114, suv 9/186, muv 1/37, van 0/13, pickup 0/37.

Note: the only Activa photo is the **2001–08 Activa**; the Activa 6G / 125 (the most common Raipur scooter) have none.

**Top missing popular Indian models** (ranked by Raipur street frequency, builder judgement `K`; gap reason in brackets):

- 2W: Honda Activa 6G (photo_quality), Activa 125 (no_free_photo), Hero HF Deluxe (no_free_photo), Honda Shine
  (no_free_photo), Hero Super Splendor (no_free_photo), Hero Glamour (no_free_photo), Bajaj Platina 100 (wrong_model),
  Hero Passion Pro (photo_quality), TVS XL 100 (no_free_photo), Bajaj Pulsar 150 (wrong_model), Honda SP 125
  (no_free_photo), Hero Pleasure+ (no_free_photo), TVS Raider 125 (people_overlap), Suzuki Access 125
  (photo_quality, candidate), TVS Ntorq 125 (photo_quality, candidate), Bajaj CT 100 (photo_quality), TVS Apache RTR
  160 (photo_quality, candidate), Royal Enfield Bullet 350 / Meteor 350 (not_processed, candidates), Hunter 350
  (provenance_doubt), Yamaha Fascino (candidate), R15 V4 (candidate), Ola S1 Pro (candidate), Ather 450X, TVS iQube,
  Bajaj Chetak, Jupiter 125.
- 3W: Piaggio Ape City (photo_quality), Mahindra Treo (no_free_photo), Bajaj RE Compact, Bajaj Maxima Cargo,
  Piaggio Ape Xtra, Mahindra Alfa, e-rickshaws (0/10).
- 4W: Maruti Wagon R (candidate), Alto / Alto K10 (photo_quality), Baleno (provenance_doubt), Dzire (not_processed,
  candidate), Ertiga (candidate), Celerio (candidate), Eeco (provenance_doubt), Brezza (photo_quality), Mahindra
  Bolero (candidate), Bolero Pik-Up (wrong_model), Scorpio (photo_quality), Hyundai i20 / Grand i10 Nios
  (candidates), Kia Seltos / Sonet (candidates), Tata Punch (people_overlap), Tata Ace (photo_quality), Toyota
  Innova (candidate), Hyundai Verna, Honda Amaze, Tata Altroz, Nexon EV.

### 2.2 Options compared

How the "+40 to +70" for option A was estimated: 27 gaps already hold a candidate (7 of them only `not_processed`
after HTTP 429s), so about 20 to 27 come back with a rerun, better crops or BiRefNet. Of the 266 popular models, 199
were never searched ("no-search" in the list above), mostly current 4W (Hyundai, Tata, Kia, Skoda, VW, MG, Toyota)
and premium makes that Commons covers well. At the 2026-12-02 hit rate (about 40 % of the searched candidates
shipped), that gives another 20 to 45.

**Commons category probe (2026-12-08; it finished after the first report).** For each of the 240 missing popular
models it ran a category search and counted the files in the top category. The top hit can be wrong: "Simple Energy
One" matched a conference category and "Jimny" matched "Suzuki Sierra". Treat the counts as an upper bound.

| Type            | No category | 1–4 files | 5–19 files | 20+ files |
| --------------- | ----------: | --------: | ---------: | --------: |
| 2W (80 missing) |          64 |         3 |         11 |         2 |
| 3W (9)          |           9 |         0 |          0 |         0 |
| 4W (151)        |          93 |        24 |         16 |        18 |

About 45 real categories have 5 or more files (about 13 2W, about 32 4W, no 3W). Examples: Baleno 102, Bolero 55,
S-Presso 67, Tata Nano 48, Grand i10 Nios 34, XUV500 34, Force Traveller 30, Beat 26, Sumo 26, Omni 25, Tata Ace 22,
KTM 390 Duke 19, Polo 19, Taigun 19, Yamaha Fazer 19. At a 40 to 60 % usable rate after QA that is about +20 to +30,
plus +20 to +27 from the existing candidates, so **about +40 to +57 models**. Mostly cars.

**What the probe confirms:** Commons has nothing usable for the core Raipur two- and three-wheelers: Activa 6G 0,
HF Deluxe 0, Glamour 0, Shine 2, Ape City 0, Treo 0, Wagon R 0 (category search). Only the owner's photo (E) or
staff photos (B) can cover them. Probe script: `scratchpad/commons_probe.py`, output `commons_probe.json`.

| Option                                                                                   | Licence / legal                                                                                                                | Cost                                                                     | Effort                                                           | Models covered (estimate)                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Expand the Wikimedia Commons pipeline** (same `process.py`, manifest, credits page) | Free licences only (CC0/PD/CC BY/CC BY-SA); edited CC BY-SA outputs shared alike; credit line + `/photo-credits` already built | ₹0 + a GitHub-runner run                                                 | ~6 agent h search + manifest, ~4 h photo QA (lead), 1 runner run | **+40 to +70** (estimate above): re-run the 7 `not_processed` + retry the 27 candidates with better crops/model, then new searches for current popular models. Realistic total after one pass: **≈ 70–100 models (7–10 %)**, ≈ 30–40 % of the 266 popular |
| B. Staff / partner-workshop side photos in Raipur (Q-GAR-PHOTO-1 (b))                    | MechDost owns copyright (written release from the photographer), no credit needed                                              | ₹0–₹100/photo tip                                                        | 1 shot list + a 1-page guide; same pipeline                      | the exact gaps Commons cannot fill: ~25 top 2W/3W (Activa 6G, Shine, HF Deluxe, Glamour, Ape City, Treo, e-rickshaw) — the founder paused a 360 shoot (2026-12-03), a phone side photo is much smaller                                                    |
| C. Generic renders per body (AI image model or illustrator), no brand styling            | Generic shapes are descriptive use; a specific-model look-alike touches Designs Act/trade dress (Q-GAR-IMG-2)                  | AI: a few hundred ₹ of credits; illustrator ₹25k–2.4 lakh (research doc) | ~4 h prompt + QA per set of 12 bodies × 1 neutral paint          | **fallback for all 967 without a photo**, but generic (not "my" vehicle)                                                                                                                                                                                  |
| D. Silhouettes per body (the existing `g-art` drawings)                                  | Ours                                                                                                                           | ₹0                                                                       | already built; add 160 px thumb variant + unify the frame        | 100 % fallback (built)                                                                                                                                                                                                                                    |
| E. **Owner's own photo** (§ 3)                                                           | Owner's own photo, private                                                                                                     | per-image cut-out fee or server RAM (§ 3)                                | § 5                                                              | **100 % of that owner's vehicles**                                                                                                                                                                                                                        |
| F. Licensed car-image API (IMAGIN.studio / EVOX)                                         | Licensed, CDN-only                                                                                                             | by quote, from US$250/image list                                         | integration                                                      | 4W only (≤ 462)                                                                                                                                                                                                                                           |
| ✗ CRED / CarDekho / OEM press / scraped                                                  | Copyright infringement (decision 2026-12-02)                                                                                   | —                                                                        | —                                                                | —                                                                                                                                                                                                                                                         |

**Recommendation:** E is the real fix (every owner can have a picture of _their_ vehicle). Do A once more now
(cheap, already wired; priority list = the candidates + top missing above), keep D as the fallback everywhere
(picker thumbnails and bay), and keep B as an optional staff task for the ~25 Raipur 2W/3W that Commons will never
have. C only if the founder wants photo-like fallbacks (Q-VPH-5, default no). F not now.

**Pipeline changes for A** (P1, separate from the UI): switch `rembg` model from `isnet-general-use` (weights licence
not stated) to `birefnet-general` (MIT, model card) — rembg's own default is now `bria-rmbg`, which is
non-commercial, so the model must stay pinned; add a 160 px WebP thumb output (`<slug>-160.webp`, ~5–8 KB) for the
picker; keep manual plate boxes and the lead's photo QA.

---

## 3. Owner photo with background cut-out

### 3.1 The owner's flow

From CONFIRM ("Add your photo (optional)") or later from the bay (vehicle menu → "Vehicle picture"):

```
┌──────────────────────────────────────┐
│ Your vehicle's photo                 │
│ Best: side view, whole vehicle in    │
│ frame, daylight, plain background.   │
│  [ guide drawing: side outline ]     │
│ [ Take photo ]  [ Choose from phone ]│  <input type=file accept="image/*" capture="environment"> / gallery
│ Only you can see it. We remove the   │
│ background and location data.        │
└──────────────────────────────────────┘
        ↓ (browser: downscale to 2048 px, JPEG q85, ≈ 300–600 KB; HEIC handled by the browser decode)
┌──────────────────────────────────────┐
│ [ photo with crop frame 16:10 ]      │  drag/zoom to fit the whole vehicle (pinch; buttons for keyboard)
│ ( ) Blur number plate (P1 tool)      │
│ [ Use this photo ]   [ Retake ]      │
└──────────────────────────────────────┘
        ↓ upload → 202 → "Cutting out your vehicle…" (progress ring, 2–10 s; the person may close the sheet)
┌──────────────────────────────────────┐
│ [ cut-out on the studio floor ]      │
│ Looks right?                         │
│ [ Use cut-out ]  [ Use full photo ]  │  full photo = framed card with soft vignette
│ Faces: [◀ left] [right ▶]            │  sets `face` (roll-in direction), never mirrors the pixels
└──────────────────────────────────────┘
```

The vehicle is added (Park) without waiting for the cut-out; the bay shows the catalogue picture or silhouette until
the cut-out is ready, then switches with the shutter (no reload, polling every 2 s up to 60 s, or the existing
Realtime thin ping).

### 3.2 Cut-out options (licences checked by web research 2026-12-08)

| Option                                                                        | Licence                                                                                                                  | Quality on vehicles                                                                           | Speed                                                                                       | Privacy                                           | Cost                                                                                                                                                                                  |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client: `@imgly/background-removal`                                           | **AGPL-3.0** (repo licence; commercial licence by request) — excluded: AGPL would oblige publishing our web app's source | good                                                                                          | 2–10 s, model tens of MB                                                                    | best (on device)                                  | —                                                                                                                                                                                     |
| Client: BiRefNet_lite ONNX in the browser (onnxruntime-web / transformers.js) | MIT                                                                                                                      | very good                                                                                     | **model 115 MB (fp16) / 224 MB (fp32)** — impossible on low-end Android / mobile data       | best                                              | ₹0                                                                                                                                                                                    |
| Client: MediaPipe Interactive Segmenter (MagicTouch, tap on the vehicle)      | Apache-2.0 (model card)                                                                                                  | fair: 768 px input, soft edges on spokes/mirrors                                              | Pixel 10 CPU 208 ms; ~1–3 s on a ₹10k phone (`K`); **download 30.5 MB model + ~10 MB WASM** | best                                              | ₹0                                                                                                                                                                                    |
| Client: MediaPipe DeepLab-v3 (classes car / motorbike / bus)                  | Apache-2.0                                                                                                               | poor edges at 257 px                                                                          | fast, ~3 MB                                                                                 | best                                              | ₹0                                                                                                                                                                                    |
| Server self-host: rembg (MIT) + **BiRefNet / BiRefNet_lite (MIT)**            | MIT code + MIT weights                                                                                                   | very good (Cloudflare's eval: BiRefNet IoU 0.87 vs IS-Net 0.82 vs U²-Net much lower on DIS5K) | CPU 2 vCPU: ~3–8 s per 1024 px image (`K`)                                                  | stays on our server (Mumbai region box)           | **RAM ~1–1.5 GB peak → does not fit the 1.9 GB box** (budget already ~1.4–1.9 GB); needs t3.medium 4 GB (≈ US$15/month more) or a separate small instance                             |
| Server self-host: rembg `u2netp` / `silueta`                                  | Apache-2.0 (U²-Net)                                                                                                      | weak on cluttered street scenes                                                               | ~1 s                                                                                        | ours                                              | fits in RAM                                                                                                                                                                           |
| Server self-host: `isnet-general-use` (today's catalogue pipeline)            | code Apache-2.0; **weights licence not stated** by DIS repo                                                              | good                                                                                          | ~2–4 s                                                                                      | ours                                              | RAM ~0.6–1 GB                                                                                                                                                                         |
| Server self-host: briaai RMBG-1.4 / 2.0                                       | **CC BY-NC / bria licence: non-commercial**; commercial = paid agreement                                                 | best                                                                                          | —                                                                                           | —                                                 | excluded unless licensed                                                                                                                                                              |
| Paid API: Cloudflare Workers AI `bria/remove-background` (RMBG 2.0)           | commercial use through the provider                                                                                      | best-in-class                                                                                 | ~1–2 s                                                                                      | photo leaves India (Cloudflare edge; DPDP notice) | **US$0.018 / image ≈ ₹1.6**                                                                                                                                                           |
| Paid API: Cloudflare Images `segment=foreground` (BiRefNet, open beta)        | provider                                                                                                                 | very good                                                                                     | fast                                                                                        | leaves India                                      | free tier 5,000 transformations/month on Images; billing of `segment` not stated; needs the image served through a Cloudflare zone (our domain is fronted by Caddy on AWS — to check) |
| Paid API: remove.bg                                                           | provider                                                                                                                 | very good                                                                                     | fast                                                                                        | leaves India                                      | US$0.21–0.90 / image (credit packs), sub plans ~US$0.07–0.23                                                                                                                          |

### 3.3 Recommendation

**Server-side, behind a `CutoutProvider` adapter in the worker (pg-boss job), never in the browser.**

1. **Default provider: Cloudflare Workers AI `bria/remove-background`** — best quality on cluttered street photos,
   commercial licence included, no server RAM, ≈ ₹1.6 per cut-out; with caps (2 cut-outs per vehicle per day,
   setting `garage.own_photo_monthly_cap` default 1,000 cut-outs/month site-wide ≈ ₹1,600) the worst month is bounded.
   One account the founder must approve (Q-VPH-1). Requires a consent line (photo processed by a service outside
   India, deleted there after processing per provider terms — to read before launch like Q-GARAGE-AI-1).
2. **Second adapter: self-hosted rembg + `birefnet-general-lite` (MIT)** in its own container, used when the server
   moves to 4 GB (already suggested in deploy runbook § 8) or if the founder prefers no data abroad. Same interface,
   switched by admin setting `garage.cutout_provider` (`off | cf_bria | self_birefnet`).
3. **Until a provider is approved (default `off`)**: the owner photo ships **without** cut-out as the framed card
   (§ 4.4) — the feature is still useful and costs ₹0.

Why not the browser: the only commercially clean, good-quality models are 30–224 MB downloads, beyond the garage
chunk budget and data plans of the target phones; the AGPL and non-commercial options are excluded.

### 3.4 Processing pipeline (worker)

1. **Upload** `POST /v1/me/garage/{vehicleId}/photo` (multipart, ≤ 8 MB like paper photos; the browser already sent
   ≤ 2048 px): rights first (404 for a foreign vehicle), magic-byte sniff, pixel-count bomb check, `sharp` re-encode
   to WebP 1600 px q80 (**all metadata incl. EXIF GPS stripped**, auto-rotate), sha256; store `original` in the
   private bucket; insert `vehicle_photos` row `status=processing` (or `ready_framed` when the provider is off); job
   `vehicle_photo.cutout` keyed by photo id (idempotent); 202 `{photoId, status}`.
2. **Cut-out job:** send the 1024 px version to the provider; receive RGBA PNG; **quality gate** (codes, not text):
   alpha coverage between 8 % and 85 % of the frame, one dominant connected component ≥ 85 % of the alpha, bbox not
   touching 3+ frame edges (vehicle cut off), bottom-edge solidity (tyres present). Fail → `cutout_failed` with
   `reason_code` (`low_coverage | fragmented | cut_off | provider_error | timeout | cap_reached`) and the framed card.
3. **Normalise** exactly like `process.py`: trim to the alpha bbox, matte cleanup (erode 1 px + feather 1 px), place
   on the **16:10 transparent canvas with 6 % padding**, ground line `g` = lowest solid row / height, `contact`
   insets from the leftmost/rightmost solid pixels of the bottom 8 % (tyre contact), mild tone normalise (clamp
   levels 1–99 %, no colour shift) so it sits with the catalogue photos; outputs WebP (alpha) 1280 / 640 / 160.
4. **Store** under `vehicle-photos/{customerId}/{vehicleId}/{photoId}-{size}.webp` (private); mark `ready`; outbox
   thin ping to the owner; event `vehicle_photo_cutout_done {provider, ms, outcome}`.
5. **Replace / delete:** a new photo supersedes the old (one active per vehicle), old files deleted after the row
   update commits; deleting the vehicle deletes its photo files (same transaction pattern as papers: delete after
   commit, sweep for orphans nightly).

### 3.5 Privacy, moderation, storage

- **Visibility:** owner only (and staff with `garage:review`), served through signed URLs ≤ 10 min
  (`/v1/garage-photos/{mediaId}/{size}` pattern of papers). Never shown to workshops, never public, never used for
  AI training; analytics never carry the image or its URL. Account deletion deletes the files (DPDP).
- **Number plates / people:** private-only means v1 does not force a blur; the crop step frames the vehicle (people
  usually fall out of the 16:10 crop) and the cut-out removes the background. **P1 "Blur number plate"** tool in the
  crop step (drag a box; blurred in the browser before upload, so the plate never leaves the phone) — required
  before any future sharing (Ustaad posts, workshop view).
- **Moderation:** reuse the `ImageSafetyClassifier` interface from Ustaad (`NoOp` by default today); private photos
  have no audience, so no pre-moderation. Admin → My Garage → **Owner photos**: newest first, thumb, owner id
  (pseudonymous), status, cut-out outcome; action **Hide** with reason code (`not_a_vehicle | nudity | abuse |
personal_data | other`) + note, audited, owner told in the bell ("Your vehicle photo was removed"). Optional P2:
  provider image classification ("is a vehicle") into the quality gate.
- **Storage:** per active photo ≈ original 1600 WebP ~200 KB + cut-out 1280 ~120 KB + 640 ~45 KB + 160 ~6 KB ≈
  **370 KB**; max 10 vehicles per account. 2,000 photos ≈ 0.75 GB — **too much for Supabase's 1 GB free storage**
  shared with product and paper photos → **R2 private bucket (10 GB free)** through the existing `MediaHost` adapter
  and usage counter (Q-VPH-2; decisions say R2 is Ustaad-only today, so this needs a decisions entry).
- **Rate limits:** upload 10/day/account, 3 per vehicle per day; cut-out 2 per vehicle per day; site-wide monthly cap
  (setting). All 429 with a friendly line.

### 3.6 Fallback ladder

`own cut-out ready` → `own framed photo` (cut-out failed/off, owner chose "Use full photo") → `catalogue photo`
(exact make+model+type match, as today) → `body drawing`. A broken image at load falls one step down (the bay already
does this for catalogue photos).

---

## 4. The owner's cut-out in the My Garage bay

The bay (`g-bay.tsx` `PhotoStage`) already renders a 16:10 transparent cut-out with: ground line `--g`, contact
shadow insets `--cl/--cr`, floor reflection, sheen and lamp-off shade masked by the photo's own alpha (`--mask` from
`currentSrc`), head/tail light SVG from `lights`, roll-in from `face`. The owner cut-out is produced on the **same
canvas** so it reuses all of it:

1. **Placement & scale:** same 16:10 canvas and 6 % padding as catalogue photos → same visual size in the bay; a car
   and a scooter keep the bay's existing per-type scale (`vehicleKind`), so a user's scooter is not drawn car-sized.
   `g` and `contact` come from the job (§ 3.4 step 3), stored per photo.
2. **Shadow & reflection:** contact shadow from the computed insets; the reflection uses the cut-out (existing
   `gb-refl`), clipped to 18 % height as today.
3. **Lighting match:** the existing masked sheen (work-light strike) and lamp-off shade apply automatically because
   they mask by the image alpha. Tone normalisation in the job keeps very dark/bright photos in range. **No head/tail
   light beams** for owner photos in v1 (we do not know where the lamps are); P2: "tap the headlight" in the photo
   step to set one point and the beam direction from `face`.
4. **Face:** set in the photo step (◀/▶), default from a simple heuristic (heavier half of the alpha mass = rear for
   2W is unreliable → default `left`, owner changes it). Never mirrored (number plates and badges stay readable).
5. **Framed fallback (no cut-out):** the photo shown as a **parked "photo card"**: 16:10 card, 20 px radius, soft
   radial vignette to the bay wall colour at the edges (`mask-image: radial-gradient(ellipse 75% 70% at 50% 55%,
#000 60%, transparent 100%)`), resting on the floor line with the same contact shadow; sheen and shade still apply.
   It reads as a photo pinned in the bay, not a broken cut-out.
6. **Credit line:** "Your photo" (no author/licence); for catalogue photos it stays "Photo: author, licence · edited".
7. **Swap back / per-vehicle setting:** vehicle menu → **Vehicle picture** sheet (one sheet, no stacking):
   radio list with thumbnails — _My photo (cut-out)_ / _My photo (full)_ / _Catalogue picture_ (only when one
   exists) / _Drawing_ — plus _Replace photo_ and _Delete photo_. Stored as `vehicles.picture_source`
   (`auto | own_cutout | own_full | catalogue | drawing`, default `auto` = the fallback ladder), changed by a
   conditional UPDATE with `version` (409 on stale).
8. **Admin view:** Admin → My Garage → Owner photos (§ 3.5); admin switches `garage.own_photos_enabled` (default on
   once launched), `garage.cutout_provider`, caps; the existing `garage.vehicle_photos_enabled` keeps governing
   catalogue photos only.
9. **Elsewhere:** the vehicle rail thumbnails, the add-flow CONFIRM preview and the print record use the same ladder
   (160 / 640 sizes). Service requests and workshops never see the owner photo (Q-VPH-7).

---

## 5. Build plan

### 5.1 Migrations (additive)

1. `vehicle_photos`: `id uuid v7 pk`, `vehicle_id fk`, `customer_id fk`, `status` CHECK (`processing | ready |
ready_framed | cutout_failed | hidden | deleted`), `fail_reason` CHECK codes, `hide_reason` CHECK codes,
   `hide_note`, `provider` code, `provider_ms int`, `bucket`, `original_path`, `cutout_paths jsonb` (sizes),
   `width`, `height`, `bytes_total`, `sha256`, `ground_x1000 smallint`, `contact_l_bp`, `contact_r_bp`, `face` CHECK
   (`left|right`), `alpha_coverage_bp`, `version`, `created_at/updated_at/created_by`. **Partial unique index** one
   row per vehicle where `status in ('processing','ready','ready_framed','cutout_failed')`. RLS deny-all (API only).
2. `vehicles.picture_source text not null default 'auto'` + CHECK.
3. `vehicle_photo_events` append-only (or the existing garage event table if one fits): uploaded, cutout_done,
   cutout_failed, chosen, hidden, deleted — with codes.
4. Settings rows: `garage.own_photos_enabled`, `garage.cutout_provider`, `garage.own_photo_monthly_cap`,
   `garage.add_popular_mix`; usage metric for cut-outs.

### 5.2 API (Hono, zod-openapi; DTOs in `packages/shared`)

- `GET /v1/vehicles/index` (public, cached, ETag).
- `POST /v1/me/garage/{vehicleId}/photo` (multipart) → 202; `GET .../photo` (status + signed URLs + `g`, `contact`,
  `face`); `PATCH .../photo` (`face`, `version`); `DELETE .../photo?version=`; `PUT .../picture`
  (`source`, `version`); `/v1/garage-photos/{mediaId}/{size}` extended to owner photo media.
- `GET /v1/me/garage/full` carries `picture` per vehicle (`source`, owner photo urls/geometry when ready).
- Admin: `GET /v1/admin/garage/owner-photos` (cursor), `POST .../{id}/hide` (`garage:review`), audited.
- Worker: job `vehicle_photo.cutout`, adapter `CutoutProvider` (`off`, `cf_bria`, `self_birefnet`, test fake),
  nightly orphan sweep.

### 5.3 Web

- `AddSheet` rewritten as FIND / CONFIRM / CUSTOM (keeps 4C "Vehicle added" and the edit mode: edit opens CONFIRM
  directly with Change → FIND); `VehicleSearch` component (combobox + popular grid) in `components/vehicles/`, so the
  workshop booking form can adopt it later; wide modifier for `GSheet`.
- `VehicleThumb` (photo 160 / silhouette) shared by FIND, CONFIRM, rail, picture sheet.
- `OwnPhotoFlow` (file input, browser downscale with `createImageBitmap` + canvas, crop frame, upload, status
  polling), `PictureSheet`, `PhotoStage` accepts an owner photo (`face`, `g`, `contact`, no lights) and the framed
  card variant.
- Admin page section Owner photos.

### 5.4 Tests (spec acceptance tests, mandatory)

- Unit: combined search ranking table ("activa 6g", "thar", "splendor plus", "हीरो", "maruti swift dzire",
  typo "actva") + property test (every catalogue model is found by "make model"); year chips range; fallback ladder;
  ground/contact computation on fixture masks; quality-gate codes.
- API: foreign vehicle 404; size / type / bomb rejections; EXIF GPS stripped; one active photo under concurrency
  (two uploads at once → one wins, partial unique index); picture PUT stale version 409; job idempotent on retry;
  provider error → `cutout_failed` + framed; cap reached → `cap_reached`; signed URL expiry; admin hide audited and
  owner notified; role-leak (another customer, workshop, delivery agent).
- E2E (Playwright): add via search with keyboard only; add via popular tile on 390×844 with the on-screen keyboard
  size emulated — no overlap of list and footer; custom path; desktop 1440 wide dialog; owner photo upload with the
  fake provider → bay shows the cut-out; swap back to catalogue; framed fallback; `/hi/garage` hindi-coverage for
  all screens; axe on each screen; visual snapshots 390/768/1440 light + dark.
- Perf: garage chunk JS delta ≤ 8 KB gz; index request ≤ 40 KB gz; no new first-load JS on other pages.

### 5.5 Estimate (agent hours, `K`)

| Work                                                                                       |                                                                                                                                   Hours |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------: |
| Index endpoint + shared search extension + tests                                           |                                                                                                                                       5 |
| Add flow FIND/CONFIRM/CUSTOM, wide sheet, a11y, analytics, en/hi                           |                                                                                                                                      14 |
| Thumbnails (160 px outputs + silhouettes frame)                                            |                                                                                                                                       3 |
| Commons expansion pass (search, manifest, runner run) + model switch to BiRefNet           |                                                                                                                 8 (+ 4 h lead photo QA) |
| Owner photo: migration, upload route, storage on R2, signed serving                        |                                                                                                                                       8 |
| Worker job, provider adapters (cf_bria, self_birefnet stub, fake), quality gate, normalise |                                                                                                                                       8 |
| Bay integration (owner cut-out, framed card, picture sheet, rail)                          |                                                                                                                                       7 |
| Admin owner photos + settings + bell notice                                                |                                                                                                                                       4 |
| Tests (unit/API/e2e/visual) + docs (specs 01/08/12/13/14, decisions, research, runbooks)   |                                                                                                                                      10 |
| **Total**                                                                                  | **≈ 67 h** (≈ 3 builder agents in parallel over 1–1.5 days: A add-flow, B photo backend + worker, C bay + admin; Commons pass separate) |

Order: (1) add-flow redesign + index (ships alone, fixes the recording); (2) owner photo framed (no provider);
(3) cut-out provider after Q-VPH-1; (4) Commons pass in parallel.

---

## 6. Open questions for the founder (with defaults used meanwhile)

| Id      | Question                                                                                                                                                                                                                                                        | Recommended default                                                                        |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Q-VPH-1 | Cut-out provider: (a) Cloudflare Workers AI Bria, ≈ ₹1.6 per photo, best quality, photo processed outside India; (b) our own server with BiRefNet (MIT), needs the server raised to 4 GB (≈ US$15/month) and is a bit slower; (c) no cut-out, framed photo only | Build the adapter; ship **(c)** until you choose; recommend **(a)** with a 1,000/month cap |
| Q-VPH-2 | Store owner photos in Cloudflare R2 (10 GB free) instead of Supabase (1 GB free for the whole site)? (changes "R2 is Mechanic-Network only")                                                                                                                    | **Yes, R2 private bucket**                                                                 |
| Q-VPH-3 | Year: keep required (one tap) or allow "Not sure"?                                                                                                                                                                                                              | Required (parts and reminders use it); "Other year" covers old vehicles                    |
| Q-VPH-4 | Number plate: blur tool in v1 or later? (photos are private)                                                                                                                                                                                                    | **Later (P1)**, required before any sharing                                                |
| Q-VPH-5 | Photo-like generic pictures per body (AI-made, no brand look) instead of drawings for models without a photo? (Q-GAR-IMG-2 risk is low for generic shapes)                                                                                                      | **No**, keep the drawings                                                                  |
| Q-VPH-6 | Ask staff/partner workshops to photograph ~25 top Raipur scooters/bikes/autos (side view, plain wall) that free sources do not have? (Q-GAR-PHOTO-1 (b))                                                                                                        | Commons pass first; staff photos only if you say yes                                       |
| Q-VPH-7 | Should workshops see the owner's own photo on a booking?                                                                                                                                                                                                        | **No** (owner only)                                                                        |

---

## 7. Sources (fetched 2026-12-08)

- imgly background-removal-js (AGPL-3.0): https://github.com/imgly/background-removal-js
- BRIA RMBG-2.0 (CC BY-NC 4.0, commercial by agreement): https://huggingface.co/briaai/RMBG-2.0
- BRIA RMBG-1.4 (non-commercial, bria-rmbg-1.4): https://huggingface.co/briaai/RMBG-1.4
- BiRefNet (MIT code; lite variants; ONNX): https://github.com/ZhengPeng7/BiRefNet ; BiRefNet_lite weights MIT, 44.4 M
  params: https://huggingface.co/ZhengPeng7/BiRefNet_lite ; browser ONNX sizes 115 MB fp16 / 224 MB fp32:
  https://huggingface.co/onnx-community/BiRefNet_lite-ONNX
- rembg (MIT; model list; default `bria-rmbg`; weights carry their own licences): https://github.com/danielgatis/rembg
- DIS / IS-Net (code Apache-2.0; weights licence not stated): https://github.com/xuebinqin/DIS
- Cloudflare background-removal evaluation (BiRefNet chosen; IoU figures): https://blog.cloudflare.com/background-removal/
- Cloudflare Images pricing (5,000 free transformations, US$0.50/1,000): https://developers.cloudflare.com/images/pricing/
- Workers AI `bria/remove-background` US$0.018/image (model page via search; page URL returned 404 to the fetcher,
  price confirmed by Bria's price list): https://developers.cloudflare.com/ai/models/bria/remove-background/ ,
  https://bria.ai/pricing
- MediaPipe Interactive Segmenter (MagicTouch, 768 px, 208 ms CPU on Pixel 10):
  https://developers.google.com/edge/mediapipe/solutions/vision/interactive_segmenter ; model Apache-2.0, 30.5 MB:
  https://huggingface.co/litert-community/MediaPipe-InteractiveSegmenter-MagicTouch
- remove.bg pricing: https://remove.bg/pricing
- Baymard autocomplete design (list length, no inner scroll): https://baymard.com/blog/autocomplete-design (in
  decisions 2026-12-02)
- Repo: `packages/db/seed/vehicle-catalogue.json`, `packages/db/seed/vehicle-photos/manifest.json`,
  `apps/web/src/content/vehicle-photos.ts`, `docs/research/garage-vehicle-imagery.md`, `docs/runbooks/deploy.md`.
