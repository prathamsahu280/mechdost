# My Garage live simulation, round 2 (2026-11-30)

This round checks the fix batch from round 1 (`docs/qa/2026-11-29-my-garage-simulation.md`, commits `267acf88` to
`8e8e499d`, deployed with `a977a470`) and looks again at the whole garage for bugs, slow spots and improvements.

- **Where:** https://mechdost.com (production), deploy `a977a470`.
- **Who:** QA customer test account 09, signed in through the time-boxed QA Turnstile bypass (founder OK, 6 h window,
  `docs/runbooks/deploy.md` § QA bypass).
- **How:** one headless Chrome (Playwright) at a time. Widths 390, 768 and 1440, light and dark, English and Hindi.
  Each run logged network codes, console errors and the `/v1/me/garage/full` timing.
- **Test data:** the garage started empty. I added a Honda Activa 6G (DLX, 2019, 12,450 km) and a Maruti Suzuki
  Dzire (VXi, diesel, 54,321 km), plus PUC and insurance dates and one logged service. All of it was removed at the
  end, and the garage is empty again. No order was placed, nothing was paid, and no message was sent.
- **Screenshots:** `docs/qa/screenshots/garage-sim-r2/`.

## 1. Round-1 bugs, checked live

| #   | Bug (round 1)                       | Result   | Evidence                                                                                                                                                                                 |
| --- | ----------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1b | Remove deletes at once              | **Pass** | Remove asks first ("Its papers, parts checks and service log go with it", Keep or Remove). A toast offers Undo for 6 s; Undo brings it back after a reload (`r2-i-1440-undo-toast.png`). |
| B2  | "My vehicles" sheet layout          | **Pass** | Full-width rows: art, name on one line, "2019 · Petrol · 12,450 km", plate chip, Edit and Remove. Rows are 422 px wide at 1440 and 352 px at 390 (`r2-g-*-vehicles-sheet.png`).          |
| B1  | A logged service updates nothing    | **Pass** | After logging a service at 12,400 km: Next service "3,950 km, On track", Road ahead "Service 16,400", and a "Service" card dated by 30 May 2027 (`r2-e-1440-after-log.png`).             |
| B3  | AI tools shown while AI is off      | **Pass** | Details has only Parts, Papers and Reminders. No Ask tab, and no consent text.                                                                                                           |
| B4  | Date wheel text 9 px above the band | **Pass** | Day, month and year text centres equal the column centre (386 px) (`r2-c-1440-puc-picker.png`).                                                                                          |
| B5  | Health ring label spills out        | **Pass** | "not enough yet" is 64 px wide in a 112 px ring, 24 px from each side, at 390, 768 and 1440. No start dot without a score.                                                               |
| B6  | Reminder channels on by default     | **Pass** | In the app, Push and Email are all unchecked. Set-up does not tick Reminders.                                                                                                            |
| B7  | Scooter gets bike parts             | **Pass** | Activa parts: CVT belt, no clutch cable, no drive chain. Choosing Shine 125 switches the body to Motorcycle, and Activa switches it back to Scooter.                                     |
| B8  | "More than last year" with no data  | **Pass** | Spends shows ₹1,600.50 with no comparison line.                                                                                                                                          |
| B9  | Add flow years                      | **Pass** | "Other year" takes 2019. Edit opens on "Other year" with 2019 filled in.                                                                                                                 |
| B10 | Papers score / copy                 | **Pass** | With insurance and PUC added, Papers shows 50, not 100. The hint changes to "Your papers count already…".                                                                                |
| B11 | Addresses "Use my location" PIN     | Not run  | Needs a location fix in the browser; the fix has its own test (`address-pin-fill.test.ts`).                                                                                              |
| B12 | Cart saving above MRP               | Not run  | No order flow in this round; the fix is a note in the cart (`cart-savings-split.test.ts`).                                                                                               |

Improvements shipped in that batch, checked live:

- **Collapsed parts:** "12 parts not checked yet…" with a "Show the parts" button (17 for the car).
- **Road ahead:** one empty card instead of two.
- **Bay title:** shows the variant ("DLX · 2019 · Petrol").
- **Add flow:** asks the odometer, has "Other year", and offers fuels by type. Scooters get only petrol and electric; cars get petrol, diesel, CNG/LPG, hybrid and electric.
- **Car makes:** Toyota, Kia, Honda and Renault added.
- **One form for add and edit:** edit opens the same 3 steps, pre-filled.
- **Dark loading bay:** not separately captured.

No sideways scroll at any width, theme or language. The only English word on `/hi/garage` was the "English" language
switch, plus brand names and the user-typed text.

## 2. New bugs found in this round

| #    | Severity | Bug                                                                                                                                                                                                                                                                                      | Status                                                                                                                                                                                                          |
| ---- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R2-1 | Medium   | **A km typed when adding (or raising on edit) is not an odometer reading.** The bike was added with 12,450 km, but Set-up kept "Km this month" unticked, and the km pace had no starting reading. The add flow wrote only `vehicles.odometer_km`, not the odometer log the garage reads. | **Fixed:** `createVehicle` and `updateVehicle` log an owner reading. A downward correction edits only the vehicle row and never logs below the last reading. Test: `account.test.ts` "a km given when saving…". |
| R2-2 | Medium   | **"Reminder set" when nothing will be sent.** With every channel off (the default since B6), saving a PUC date said "Reminder set".                                                                                                                                                      | **Fixed:** the notice says "Date saved. Switch on a reminder channel in Reminders…" until a channel is on (`paperSavedNoticeKey`, test `garage-paper-notice.test.ts`).                                          |
| R2-3 | Low      | **Health explainer contradicts the bar.** After one logged service, the bar says "Needs two services on record", but "How is this worked out?" said "no service history yet".                                                                                                            | **Fixed:** the explainer now says "two services on record are needed" (en and hi).                                                                                                                              |
| R2-4 | Low      | **Day 31 in a 30-day month.** The wheel lists 1–31 for every month. Picking 31 November saves 30 November without saying so (`r2-k-1440-day31.png`).                                                                                                                                     | Not fixed: it's in the wheel component the polish helper is changing. Suggested fix: grey out days past the month's end and snap back.                                                                          |
| R2-5 | Low      | **Two different date pickers for the same paper.** The vitals tile opens the wheel. "Add this paper" in the Papers tab opens an inline form with a native `dd-mm-yyyy` field, issuer, last 4 digits and a photo (`r2-k-1440-rc-picker.png`).                                             | Not fixed (design decision). Suggested: the wheel everywhere, with the extra fields under "More details".                                                                                                       |
| R2-6 | Low      | **Empty space under "Show the parts".** The Details panel keeps about 90 px of blank space under the button at 768 and 1440.                                                                                                                                                             | Not fixed: it's in the garage layout the polish helper is changing.                                                                                                                                             |
| R2-7 | Nit      | **Confirm copy differs:** vehicle remove says "Keep / Remove", the service-log entry says "Yes, remove / Keep it".                                                                                                                                                                       | Not fixed (copy). Suggested: "Keep / Remove" in both.                                                                                                                                                           |
| R2-8 | Nit      | **The variant is missing in the My vehicles rows** ("2019 · Petrol · 12,450 km"), although the bay title has it.                                                                                                                                                                         | Not fixed. Suggested: "DLX · 2019 · Petrol · 12,450 km".                                                                                                                                                        |

Other observations:

- **Signed-out `/ustaad`** still returns 404. The network is hidden from signed-out visitors, so this looks intended;
  confirm with the Mechanic Network owner.
- **"Typical cost in Raipur ₹950"** shows on the Service card. The founder marked typical-cost numbers "decide later"
  (2026-11-29). Check that this default is the one meant to show meanwhile.

## 3. Speed

Server side (API logs, last 30 min): `GET /v1/me/garage/full` takes 16 ms at minimum, 71 ms at the median (p50) and
204 ms at most, over 32 calls.

Browser side, from this PC, this round:

| Width | Garage visible | `/garage/full` in the browser | Request starts at | LCP       |
| ----- | -------------- | ----------------------------- | ----------------- | --------- |
| 390   | 1.7–2.7 s      | 212–266 ms                    | 1.1–2.2 s         | 1.7–2.7 s |
| 1440  | 2.5–3.4 s      | 177–230 ms                    | 1.7–2.9 s         | 2.2–3.4 s |

**These browser numbers are not comparable with round 1.** The PC's CPU was at 100% during the run, with other
helpers' builds and test runs going at the same time. The server time is unchanged from round 1. The bottleneck is
still that the request waits for sign-in and hydration (I7 in round 1). Re-measure on an idle machine, or with a
DevTools trace with CPU throttling held constant.

Smaller timings:

- Parking a new vehicle until the vitals show: 1.8 s.
- Saving a paper date: under 2.6 s, including the reload.
- Switching bays: immediate. The Previous and Next buttons respond with no visible delay.

## 4. Improvements, ranked

Grounded in this run, round 1 and the approved demo (`docs/design/my-garage-2026-11-28/index.html`). Market
pattern: the apps riders keep (Simply Auto, Drivvo, Fuelio) pair km-based reminders with a date backup, and nudge the
owner to update the odometer each month, because km reminders are only as good as the last reading.

1. **Monthly km nudge.** Ask for the odometer once a month (in-app now, push or email if switched on). "Km this
   month" already exists in Set-up. Without fresh readings, "Next service in 3,950 km" goes stale.
2. **Logged service chips.** "What was done" is free text. Chips for oil, filter, brake pads and so on should reset
   those parts. The other helper is building this as I1 (round 1).
3. **One date picker.** The wheel everywhere, with issuer, last 4 digits and the photo under "More details" (R2-5).
   The wheel should only show the real days of the month (R2-4).
4. **First-run moment after parking.** The bay goes from empty to a full page with no guidance. A short, one-time
   three-step strip ("Add PUC → Add insurance → Turn on a reminder") in the demo look would get owners to set-up 6/6.
   Set-up is the existing ring; this makes it the first thing seen.
5. **Shelf fits at 768.** At 768 the third shelf card (Tyres) is cut off at the right edge. Three cards fit if the
   cards narrow. "Made for your two-wheeler" also breaks as "two- / wheeler"; use the model ("Made for your Activa",
   round 1 I13).
6. **Paint follows the account.** On a second device the blue Activa shows dark grey on the dark bay and is hard to
   see (`r2-g-390-vehicles-sheet.png`). Waiting on Q-GAR-PAINT. Until then, use a lighter default paint than
   near-black.
7. **Motion with purpose** (for the polish helper):
   - the bay lamp warms up as the garage loads (the skeleton is already dark);
   - the odometer digits roll to the new value after "Save";
   - the Next-service ring fills once;
   - a small check pulse when a Set-up step completes.
     All transform or opacity only, with `prefers-reduced-motion` respected.
8. **Service log row at 768:** "12,400 km" wraps its unit onto a new line, and "Remove" sits indented under the text.
   Put the amount and a small Remove icon on the right of the row.
9. **Consistent confirm copy and the variant in rows** (R2-7, R2-8).
10. **Speed:** start `/garage/full` as soon as the auth token is known, not after hydration (round 1 I7). The server
    takes about 70 ms, so most of the wait is on the client.

## 5. Follow-ups

- R2-4, R2-5, R2-6, R2-7 and R2-8 are queued in `docs/progress.md`.
- Re-measure speed on an idle machine.
- Run round 3 after the polish and animation batch.
