# My Garage: research and design demo (2026-11-28)

Founder (2026-11-28 18:10, on phone): "we will be converting my vehicle into my garage type of thing … study
smartgarrage.com … CRED garage … make a really cool addictive ui … make html for it". Answers Q218 (parked 2026-11-23).

Demo: `docs/design/my-garage-2026-11-28/index.html` (also a private artifact for the founder). Example data only.

## Research findings

- **smartgarrage.com** is a Hyderabad two-wheeler servicing website, not a garage app: free pick-up/drop, one-month
  warranty, prices up front (general service from ₹999), a six-step process (diagnosis → estimate → approval → service →
  final check → delivery), "track my vehicle" by phone number. Useful: the transparent step process (MechDost already
  has it in the service request flow) and prices shown before booking.
- **CRED Garage** (launched Sep 2023): add a vehicle by number, live tiles for insurance / PUC / challans / FASTag,
  document storage (DigiLocker reported), maintenance records, fuel and spend insights, concierge, insurance offers.
  Its visual language could not be verified from sources; not copied.
- **Peers:** Park+ (alert before something costs money: challan, low FASTag), CarInfo/VahanScan (insurance reminders
  30 and 7 days before, PUC 14 and 3 days), TVS service app (service due by km and by time).
- **What brings people back:** reminders that save money or a fine, km/time service due, real history, spend per
  vehicle. Avoid fake health scores, unrelated points and streaks.
- **Data reality:** plate → RC auto-fill needs a licensed provider (about ₹4 per lookup reported) and consent (DPDP);
  insurance/PUC dates can be user-entered first.

## Design (demo)

- Hero: the vehicle with its number plate and a live **odometer** (rolling drums). "Update km" rolls the digits.
- **Road ahead:** a km ruler with the vehicle at today's km and markers for oil, service, tyres (colour + words for
  state). Crossing a round number stamps a **milestone** in the service book.
- **Next up:** the most urgent job, why it is due (rule + last time done), one primary action (Book a service / Shop
  parts that fit).
- **Fits your vehicle** shelf (works today), **Service book** with stamped entries from real orders (MD-) and workshop
  jobs (SR-, km at vehicle received), **Papers** expiry countdowns, **Spend** per vehicle, **Garage set-up** progress
  (6 honest items), add-vehicle in 3 steps with a drive-in moment. EN/हिंदी, light/dark.
- Every section is tagged "Works today" or "New, needs building".

## What a build needs (not decided)

New data: papers expiry dates per vehicle; service rules per vehicle type (admin-editable); vehicle id on orders and
service requests (to fill the service book and spend); last-done km/date per job; reminder jobs + notification
templates (en+hi); optional document photos (storage + consent). Plate lookup: later, paid provider.

## Round 2 (founder 18:50: "this design is dogshit … modern … theme can be different … did u do a proper visual study")

The first study read page text only; no visual study was done. Round 2 took real screenshots
(`.playwright-mcp/garage-study/`, not committed):

- **SmartGarrage:** deep-blue hero over real workshop photography, Poppins, orange accent, a "Live now · 3 mechanics on
  duty" pill, a floating card on the photo ("Next available slot Today 6:46 PM · 1.2 km away · from ₹999 · Grab slot"),
  big trust numbers (2k+ bikes, 4.8★, 1 mo warranty), price-tagged service cards.
- **CRED Garage (cred.club/garage):** a cinematic scroll page on true black: vehicles lit like a studio, glowing white
  display type; app screens use a serif voice line ("you've been a fabulous driver with 0 challans"), a chunky flip
  counter ("223 days with 0 challan"), a wheel date picker for PUC with the fine spelled out ("₹1,000"), a monthly
  spend ledger with bars and a delta, and a roller-shutter bay to close.

Redesign (single dark look, MechDost orange as the work light, Bricolage Grotesque + Inter): each vehicle parks in a
numbered **bay** whose roller shutter rolls up to reveal it under a work light (swipe between bays); 2×2 glowing
**vitals** (flip-digit odometer, next service ring, insurance and PUC day counts); a lit **road** to the next jobs;
**next up** with the typical Raipur cost; **fits** shelf; **spends** with monthly bars and the year-on-year delta;
**service log**; **papers** set with a wheel date picker that names the fine; add-vehicle with paint colour and a
drive-in plus confetti; milestones every 5,000 km (10,000 km for cars) fire confetti. Not copied: CRED's black/white
glow type, serif voice and green accent.

## Round 3 — founder reference demo (2026-11-29 04:00 IST)

Founder: "this is just for reference, we will still go with our design, just take improvements" from
https://mechdost-vehicle-demo.weinc.app/ plus a developer brief (pasted, "MechDost My Vehicle", v1, 28 Nov 2026).
Studied with screenshots at 390 px and 1440 px (`.playwright-mcp/vref/`): Customer / Mechanic / Fleet owner roles,
Car / Scooter, tabs Overview · Parts health · Papers · Service history · Reminders · AI assistant.

**Take (improvements for our design):**

1. Two writers, two badges: every record says who entered it — "Verified by workshop" (dated) vs "Added by you";
   nobody edits the other side's entries, the customer can flag a workshop entry.
2. Mechanic access by consent: workshop finds the vehicle by registration or a QR sticker; the customer approves on
   their phone (one tap) for this visit only; then inspection + job card. Maps to our SR flow (workshop already
   records odometer at "vehicle received").
3. Parts health as one card per part: life-left bar, Good / Watch / Due chip, the measurement in words ("5.1 mm left,
   replace at 3 mm"), replace-by (km or time), "Last checked N days ago". Filter chips All · Due · Watch · Good with counts.
4. Health score ring with three sub-bars (Parts / Papers / Servicing) and "How is this score worked out?" disclosure.
5. Papers cards: type + subtitle (e.g. "Comprehensive, 1 year"), status chip with days left, valid-until, 2–4 key
   facts, masked numbers (•••• 4821), one action each (Compare renewal quotes · Book a PUC test · Set renewal reminder),
   "View copy".
6. Overview: "Needs your attention" sorted by what runs out first with one primary action (Book a service slot);
   12-month cost with Labour / Parts / Insurance bars and "₹ per km at N km a month"; strengths & shortcomings
   derived only from dated checks.
7. Service history timeline: date · km · workshop, total, items, workshop note, labour/parts split, verified badge;
   "Log a service" for visits outside MechDost.
8. Reminders: tick-off list with "in N days" chips and WHY ("about 1,770 km away at this month's pace"); channel
   settings (WhatsApp / SMS / in-app) + lead days; nothing sent without opt-in.
9. AI tab: plain-words summary EN/HI, grounded Q&A with suggested questions, quote check, smarter reminder preview —
   all labelled "written from your records".
10. Fleet view (later): table of vehicles with health, next service, papers, status + "look at these first".
11. Honesty footer: where data comes from (workshop inspections, owner entries, papers typed by owner).

**Do not take:** generic SaaS card grid and default fonts (our night-garage design stays); the reminders panel that
overflows at 390 px (layout bug in the reference); "simulated" AI — ours must run on real records or not ship;
the brief's hosting/OTP notes are stale (we run Docker on AWS, Firebase phone auth, Supabase).
