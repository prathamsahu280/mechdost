# My Garage live simulation — 2026-11-29

Founder request (2026-11-29, evening): "do the my garage whole test as a simulation and test out all of its features
and stuff and ui elements and also look for improvements", plus "the new stuff that we made / added / changed".

- **Where:** https://mechdost.com (production), deploys `0ea48808` → `3827eca2` (the signed-out account fix went live
  during the run).
- **Who:** QA customer test account 09, signed in through the time-boxed QA Turnstile bypass (founder OK, 2 h,
  `docs/runbooks/deploy.md` § QA bypass). Signed-out checks used a fresh browser profile.
- **How:** one headless Chrome (Playwright), widths 390 / 768 / 1440, light + dark, English + Hindi. Network codes,
  console errors and `/v1/me/garage/full` timings were logged.
- **Test data:** the account started with an empty garage. I added a Honda Activa 6G and a Maruti Suzuki "Dzire QA",
  an odometer reading, insurance and PUC dates, and one logged service. All of it was removed at the end, and the
  garage is empty again. No order was placed, nothing was paid, and no message was sent.
- **Screenshots:** `docs/qa/screenshots/garage-sim-2026-11-29/` (garage screens only, plates masked by the page).

## 1. Results per feature

| Area             | Feature                                                          | Result                                                                    | Evidence                                                                |
| ---------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| My Garage        | Empty state (signed in), lit bay + perks                         | Pass                                                                      | `a01`, aria snapshot                                                    |
| My Garage        | Add vehicle, 3 steps (type/make → model/year/fuel → paint/plate) | Pass, with gaps (B2, B9)                                                  | `a03-add-step2.png`; "Honda Activa 6G parked" in about 4 s              |
| My Garage        | Add a car with "Other, type it" model                            | Pass                                                                      | "Dzire QA parked in bay 02"                                             |
| My Garage        | Switch bays (buttons + keyboard Enter)                           | Pass                                                                      | bay 1 ↔ bay 2                                                           |
| My Garage        | Odometer sheet (+100/+500/+1,000, type, save)                    | Pass                                                                      | 0 → 12,450; "10,000 km. Milestone unlocked."                            |
| My Garage        | Insurance / PUC date wheel + "Set reminder"                      | Works; **text offset** (B4)                                               | `c-1440-puc-picker.png`, `s-390-puc-picker.png`                         |
| My Garage        | Papers tab (insurance, PUC, RC, road tax, licence)               | Pass                                                                      | "Add this paper" on each                                                |
| My Garage        | Reminders tab (channels, timing)                                 | Works; **misleading defaults** (B6)                                       | aria snapshot                                                           |
| My Garage        | Ask tab (AI tools)                                               | **Shown while AI is meant to be off** (B3)                                | aria snapshot                                                           |
| My Garage        | Log a service (inline form)                                      | Saves; **nothing else updates** (B1)                                      | `e4-1440-after-log.png`                                                 |
| My Garage        | Spends card                                                      | Pass; misleading "more than last year" (B8)                               | "₹1,600.50 ↑ ₹1,600.50 more than last year"                             |
| My Garage        | Service log tabs + remove                                        | Pass                                                                      | 1 → 0 entries                                                           |
| My Garage        | Garage health ring + "How is this worked out?"                   | Works; **label overflow** (B5) and copy issues (B10)                      | `e-1440-health-how.png`                                                 |
| My Garage        | Road ahead                                                       | Empty state duplicated (I3)                                               | `a05-1440-parked.png`                                                   |
| My Garage        | Parts list (13 parts for a 2W, 17 for a car)                     | Works; wrong parts for a scooter (B7)                                     | `a06-1440-garage-full.png`                                              |
| My Garage        | Shelf links (oil, batteries, tyres)                              | Pass                                                                      | `/shop?category=lubricants&segment=two_wheeler` / `car_suv`             |
| My Garage        | "Add or edit vehicles" sheet                                     | **Broken layout** (B2), **delete has no confirmation** (B1b)              | `g-1440-vehicles-sheet.png`, `s-768-vehicles-sheet.png`                 |
| My Garage        | Edit vehicle (variant, year 2015, odometer)                      | Pass; edit form differs from the add form (I5)                            | bay shows "2015 · Diesel", odometer 54,321                              |
| My Garage        | Print / Save as PDF                                              | `window.print` called; print layout bare (I8)                             | `i-1440-print-media.png`                                                |
| My Garage        | Light + dark, 390 / 768 / 1440                                   | Pass, no sideways scroll at any width                                     | `j-*`                                                                   |
| My Garage        | Hindi `/hi/garage`                                               | Pass (only user-typed text in Latin)                                      | `j-390-dark-hi` (scratchpad)                                            |
| My Garage        | Loading skeleton                                                 | Pass, matches the layout                                                  | `k-390-skeleton.png`                                                    |
| My Garage        | Signed-out `/garage` (390, 1440)                                 | Pass: centred lit bay + perks                                             | `l-*-anon_garage` (scratchpad)                                          |
| My Garage        | Speed                                                            | Pass on this connection                                                   | see § 4                                                                 |
| Account          | Account menu: "My Garage" item, no account items on `/garage`    | Pass                                                                      | menu: Profile & security, My orders, My refunds, My Garage, Saved items |
| Account          | Profile page (crash fix, devices)                                | Pass, loads with no error boundary                                        | `/account/profile` 200                                                  |
| Account          | No "sign in again" after sign-in (18 pages walked)               | Pass                                                                      | only the change-password help text mentions it                          |
| Account          | Signed-out `/account/*` (after `3827eca2`)                       | Pass: one centred card, no "Welcome back", no banner                      | `l-1440-anon_account` (scratchpad)                                      |
| Account          | `/account/vehicles` → `/garage`                                  | Pass                                                                      | 308                                                                     |
| Riders           | Signed-out `/partners/delivery-application` asks to sign in      | Pass                                                                      | "Sign in with …"                                                        |
| Riders           | Signed-in: "You have not applied yet. Apply …" (not submitted)   | Pass                                                                      | —                                                                       |
| PINs             | Workshop finder "Use my location" inside the 492099 polygon      | Pass: "PIN 492099"                                                        | point 21.27528, 81.57352                                                |
| PINs             | Same at 21.216, 81.597 ("about Sarona" in decisions)             | Gives 492013; the point is inside the 492013 polygon, 762 m from 492099   | DB check; see B11                                                       |
| PINs             | Account → Addresses "Use my location"                            | Places the pin, **PIN field stays empty** (B11)                           | scratchpad `q-1440-address-pin.png`                                     |
| Cart             | Add Racer4 (₹1), cart prices                                     | Pass, no "could not price"                                                | "Products ₹1 · Delivery Free · Total ₹1"                                |
| Cart             | Saving line                                                      | **Wrong amount** (B12)                                                    | "saving vs MRP ₹389" with MRP ₹350                                      |
| Mechanic Network | `/ustaad`, welcome, learn, jobs, saved, messages (signed in)     | Pass, all 200                                                             | —                                                                       |
| Mechanic Network | `/ustaad` signed out                                             | 404 (static-gate bug, fixed in `b41f817a`, not yet deployed at test time) | —                                                                       |
| Admin            | `/admin`, `/admin/garage` as a customer                          | Pass (UI guard: "This area is for Admin accounts")                        | API guard not exercised here                                            |

Totals: **39 checks: 24 clean passes, 15 with a bug, gap or note.** 13 bugs below (B1–B12 plus B1b).

## 2. Bugs, ranked

| #   | Severity                       | Bug                                                                                                                                                                                                                                                                                                                                            | Repro                                                                                  | Evidence                                                | Likely file                                                                                                                              |
| --- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| B1b | **High** (data loss)           | **"Remove" deletes a vehicle at once**: no confirmation, no undo. A vehicle with papers and a service log disappears from one tap. During the test, one tap removed the Dzire, and the next "Remove" match removed the Activa.                                                                                                                 | Garage → "Add or edit vehicles" → trash icon                                           | aria snapshot after the click shows the row gone        | `apps/web/src/components/account/account-api-sections.tsx:610` (`api.removeVehicle` called directly)                                     |
| B2  | **High** (founder: "horrific") | **"My vehicles" sheet**: cards about 205 px wide in a 460 px sheet. The name box is **51 px**, so it wraps per letter ("Hond / a", "Marut / i"). Km shows "12450" with no grouping, emoji icons, a duplicate title ("Add or edit vehicles" h3 above "My vehicles" h2).                                                                         | Open the sheet at 768 or 1440                                                          | `g-1440-vehicles-sheet.png`, `s-768-vehicles-sheet.png` | the account `VehiclesApi` list (grid built for the full account page) reused in `garage-page.tsx:36`                                     |
| B1  | **High**                       | **Logging a service updates nothing else**: "Next service" stays "Not set yet · Log a service to see this", "Servicing" stays "Not enough checked", and Road ahead stays empty. The log says one thing, the vitals another.                                                                                                                    | Service log → Log a service → date, km, labour, parts, "Engine oil, air filter" → Save | `e4-1440-after-log.png`                                 | `garage-read.ts` (owner-logged services not used for the due rules) + `g-vitals.tsx` copy                                                |
| B3  | **High**                       | **The AI tools show on live while AI is meant to be off**: Ask tab lists summary, Q&A, paper photo reader, quote check and part photo. The consent text names Anthropic and processing outside India. The founder decision is "built but off".                                                                                                 | Garage → Details → Ask                                                                 | aria snapshot                                           | `garage-page.tsx` / Ask tab: hide when `GARAGE_AI_ENABLED` is off                                                                        |
| B4  | Medium (founder report)        | **Date wheel text 9 px above the band** at every width (selected text centre 377 px vs band centre 386 px). **Root cause:** `.g-col div` sets `line-height: 40px` and then the `font:` shorthand, which resets line-height to `normal`.                                                                                                        | Any paper → "+ Add date"                                                               | `c-1440-puc-picker.png`, `s-390-puc-picker.png`         | `apps/web/src/app/[locale]/garage/garage.css` `.g-col div` (move `line-height` after `font`, or put it in the shorthand `600 18px/40px`) |
| B5  | Medium (founder report)        | **Health ring label** "not enough yet" is 81 px wide in a 112 px ring and sits 16 px from the edge, crossing the stroke at all widths. The orange start dot sits on the track when there is no score.                                                                                                                                          | Any vehicle with no checks                                                             | `e-1440-health-how.png`, `j-1440-dark-en.png`           | `g-health.tsx`                                                                                                                           |
| B6  | Medium                         | **Reminder channels are on by default** (In the app, Push, Email all checked) while the text right above says "Nothing is sent unless you switch the channel on". Set-up shows "✓ Reminders" before the owner chose anything.                                                                                                                  | Details → Reminders                                                                    | aria snapshot                                           | `garage-reminders.tsx`                                                                                                                   |
| B7  | Medium                         | **Wrong parts for a scooter**: an Activa (automatic scooter, belt drive) gets "Clutch cable / plates" and "Drive chain and sprockets". The 2W segment does not tell scooters from motorcycles.                                                                                                                                                 | Add Honda Activa 6G → Parts                                                            | `a06-1440-garage-full.png`                              | `packages/db/seed/garage-parts.json` + `garageSegment` (needs a body style: scooter / motorcycle)                                        |
| B8  | Low                            | **Spends**: "↑ ₹1,600.50 more than last year" when there is no data for last year.                                                                                                                                                                                                                                                             | Log one service                                                                        | `e4-1440-after-log.png`                                 | `g-ledger.tsx`                                                                                                                           |
| B9  | Medium                         | **Add flow years**: only 2026, 2025, 2024, 2022, 2020, 2018, with no "other year". A 2023, 2021, 2019 or pre-2018 vehicle cannot be added; the edit form takes any year, so the two disagree.                                                                                                                                                  | Add vehicle → step 2                                                                   | `a03-add-step2.png`                                     | `g-add.tsx`                                                                                                                              |
| B10 | Low                            | **Health copy**: after insurance and PUC are added, Papers shows **100** (RC, road tax and licence are not added yet) and the hint still says "add your papers to see a health score". The full Papers bar is accent orange (reads as a warning, not good). Insurance fine copy says "a valid Third-party insurance" (capital T mid-sentence). | Add insurance + PUC                                                                    | `e-1440-health-how.png`                                 | `g-health.tsx`, `garage-rules` papers score, en/hi `g_fine`                                                                              |
| B11 | Low                            | **Addresses "Use my location"** places the pin but leaves **PIN code empty**. The exact-PIN lookup (pincode_areas) runs only in the workshop finder. Also: the "about Sarona" point 21.216, 81.597 in `decisions.md` lies inside the **492013** polygon; the office's exact point is needed to re-check the founder's Sarona case.             | Account → Addresses → Use my location                                                  | scratchpad `q-1440-address-pin.png`, DB check           | address form (`account-api-sections.tsx` addresses)                                                                                      |
| B12 | Low                            | **Cart saving** "vs the maker's printed MRP ₹389" for one Racer4 whose product page says MRP ₹350 at ₹1 (saving ₹349).                                                                                                                                                                                                                         | Add `hp-racer4-20w40-900ml` → cart                                                     | log line                                                | cart summary MRP source vs product MRP                                                                                                   |

Not a bug, but worth knowing: the paint colour is saved on the device only (by design, `g-add.tsx:21`), so the
blue Activa shows orange on another phone or browser (`j-390-dark-en.png`). See I9.

## 3. Improvements, ranked

Grounded in what the run showed, the approved demo (`docs/design/my-garage-2026-11-28/index.html`) and
`docs/design-system.md`.

1. **I1 · Make a logged service count.** Use the owner's own log for Next service, Servicing health and Road ahead,
   marked "Added by you" (lower confidence than a workshop check). Turn "What was done" into part chips (oil, filter,
   brake pads…) that reset those parts. This is what makes the page feel alive after the first entry.
2. **I2 · Rebuild "My vehicles" in the demo look** (already queued): full-width rows with the vehicle art, name on
   one line, year · fuel · **12,450 km**, a plate chip, actions at the end. Use one form for add and edit (the 3-step
   wizard with "Edit" landing on the right step), keep paint, and add a confirm step plus a 5-second "Undo" for remove.
3. **I3 · One empty state for Road ahead.** Today "Nothing is planned yet" shows twice (inside Road ahead and again as
   its own card). Keep one card with one action ("Log a service" or "Book a check").
4. **I4 · Collapse the parts list until something is checked.** 13 to 17 identical "Not checked · Ask a workshop…"
   cards make the longest block on the page. Show a one-line summary ("13 parts not checked yet · Book a check") that
   opens the list. Show "Safety part" as a small icon chip, so the status badge always sits on the same line.
5. **I5 · Ask the odometer in the add flow** (optional step 3 field). Without it every new bay shows 000000 and the
   km-based rules can't run.
6. **I6 · Fill the empty left column on desktop.** At 1440 the left column ends after the four vitals (more than
   1,500 px of empty space). Make it sticky (bay + vitals stay in view while the right side scrolls), or move Garage
   set-up and the tools there.
7. **I7 · Start the garage request earlier.** `/v1/me/garage/full` takes 100–140 ms but starts about 650–700 ms after
   navigation (waits for the auth token and hydration). Starting it as soon as the token is ready, or prefetching on
   the menu/tab hover, would cut perceived load by about half. Make the bay skeleton dark, so the light flash
   doesn't jump to the dark lit room.
8. **I8 · Print sheet.** Today it is bare: no MechDost header, no margins, empty "Papers" and "History" headings
   with no text, a blank fourth column, and "Not checked / Not checked yet" twice per row. Add a header (logo,
   vehicle, plate last 4, date), list the papers with dates, list the service log, drop empty columns, and set A4
   margins.
9. **I9 · Save the paint colour to the account** (the `vehicles.colour` column exists) so the same bike looks the same
   on the phone and the PC. Show the variant ("VXi") in the bay title.
10. **I10 · Add-flow polish:** don't pre-select a make or model (today TVS and the first model are pressed by
    default, which leads to wrong saves). Filter fuels by type (no Diesel for a scooter). Add "Other year" and more
    models per make (Maruti: Alto, Dzire, Ertiga…). Add the missing big makes (Toyota, Kia, Honda cars, Renault).
11. **I11 · Health ring copy and colour:** show "—" plus "Add 2 more" or "Need 2 of 3" inside the ring (short, fits
    in Hindi). Colour each bar by its value (green good, amber watch, red due), not orange for 100. Base Papers on all
    the papers the owner should have (RC and licence too), not just the ones added.
12. **I12 · Reminder channels off by default**, matching the copy, with a one-tap "Remind me in the app" as the
    suggested first choice. "✓ Reminders" in set-up only after a choice.
13. **I13 · Shelf "Made for your Activa"** (the demo says the model name) instead of "Made for your two-wheeler". The
    cards are links to the shop for now (founder ruling); the wording can still follow the vehicle.
14. **I14 · Remember the last bay** opened on this device. Today every visit and every sheet close returns to bay 1.
15. **I15 · 390 px header of Garage health:** the title wraps to two lines next to "Parts 50 · Papers 25 · Servicing
    25". Move the weights into "How is this worked out?" (they are already explained there).

## 4. Speed (`/garage`, signed in, this PC's connection)

| Width | Garage visible (navigation → vitals) | `/v1/me/garage/full` | Request starts at | LCP         |
| ----- | ------------------------------------ | -------------------- | ----------------- | ----------- |
| 390   | 0.90–1.30 s                          | 117–139 ms           | 616–679 ms        | 0.80–0.89 s |
| 1440  | 0.88–1.34 s                          | 102–121 ms           | 671–716 ms        | 0.84–0.90 s |

The first visit is the slowest (about 1.3 s). No 4xx/5xx and no console errors on the garage across the whole
run. A mid-range phone on 4G will be slower; the main lever is I7.

## 5. Follow-ups

- Bugs B1–B12 are queued in `docs/progress.md`. B4 and B5 have exact causes above, and B2 has a measured cause.
- Re-run this simulation after the next garage batch (same script: `scratchpad/sim/*.mjs`, account 09, one browser).
- The admin garage API guard (not only the UI) belongs in the API role-leak suite; it was not exercised from the
  browser here.
