# My Garage parts health: research (2026-11-29)

Scope: real "parts health" for My Garage (per-part condition, life left %, last checked, replace-by in km and/or months) and a transparent vehicle health score (founder rule: parts 50%, papers 25%, servicing 25%). Raipur, India; 2-wheelers first, then cars and 3-wheelers.

**Source status (revised 2026-11-29 after web verification).** Figures were checked against pages fetched or searched on 2026-11-29. Confidence levels used in the seed table:

- `verified`: confirmed on an official maker page (OEM, tyre maker or battery maker). Two caveats: the Royal Enfield table was flattened by the fetcher (columns matched by position), and the TVS Jupiter figures come from search excerpts of the official TVS PDF, which could not be opened directly. Re-confirm both when seeding.
- `verified_secondary`: consistent across independent third-party or other-market sources, but no official page for the exact model and market was readable. Official owner's manuals for Honda Activa, Hero Splendor+, Bajaj Pulsar 150, Maruti Swift, Hyundai Creta (India) and Tata Nexon were located (links below) but their schedule tables were too large or unreadable for the fetcher, so a human still needs to read them.
- `md_default`: no official figure found; MechDost default, editable by admin.

### Sources (URLs)

OEM and maker (official):

- Royal Enfield Classic 350 (Goan Classic 350) maintenance table: https://www.royalenfield.com/in/en/support/digital-quickstart/goan-classic-350/maintenancetips (oil and oil filter every 10,000 km / 12 months, first at 0.5k km; air filter 10,000 km / 12 months; spark plug replace at 20k and 40k km; brake fluid replace at 20,000 km / 24 months and 40,000 km / 48 months; chain lube every 1,000 km, adjust every 5,000 km). Same family, Classic 650: https://www.royalenfield.com/in/en/support/digital-quickstart/classic-650/maintenance-tips
- TVS Jupiter maintenance schedule (official PDF, seen via search excerpt): https://corp.tvsmotor.com/pdf/TVS-Jupiter-Maintenance-schedule.pdf (drive belt and CVT rollers 24,000 km; air cleaner 12,000 km, earlier in dust; spark plug 12,000 km). Owner's manual: https://manualslib.com/manual/2349747/Tvs-Jupiter-125.html?page=44
- Hero Splendor+ owner's manual (schedule table, read manually): https://www.heromotocorp.com/content/dam/hero-aem-website/in/service-owner-manual/splendor-plus-xtec-aug-2024.pdf . Hero guide that quotes engine oil every 3,000-4,000 km (found via search, not re-read): https://www.heromotocorp.com/en-in/blogs/how-to-maintain-your-splendor-plus-a-complete-bike-maintenance-insurance-renewal-guide.html
- Honda 2Wheelers India Activa owner's manual (read manually): https://honda2wheelersindia.com/assets/FAQ/MaintenanceSchedule/ec1929d8-7968-403e-a8eb-0a0345558b56Activa_English-_OM.pdf
- Bajaj Pulsar 150 BS VI owner's manual, "Periodic Maintenance & Lubrication Chart" p.32: https://cdn.bajajauto.com/-/media/assets/bajajauto/customer-service/owners-manual/owners-manual-pdf/om-for-website/pulsar_150_sd_om.pdf . Chain slack is 20-30 mm in one manual edition (https://manualshive.com/en/manual/bajaj-auto/pulsar-150/3479459?page=27) and 25-35 mm in the 2019 one (https://manualshive.com/en/manual/bajaj/pulsar-150-2019/3520457?page=14), so the number is model-specific.
- Tata Nexon owner's manual (intervals not extracted): https://cars.tatamotors.com/content/dam/tml/pv/general/service/owners-manual/nexon/nexon-owners-manual-2026.pdf
- Hyundai owner's manual portal (other-market model: brake fluid 30,000 km / 24 months, coolant 40,000 km / 24 months): https://ownersmanual.hyundai.com/full_webhelp/DN8/2025/en_AU/id212434cca84.html . Hyundai care tips (brake fluid 20,000 km or 2 years): https://www.hyundai.com/my/en/connect-to-service/maintenance/tips-and-advice . Creta (India) table not found.
- Bajaj 3-wheeler: only a Bajaj Kenya blog (engine oil every 2,000-3,000 km; service every 3,000-5,000 km): https://www.bajajauto.com/en-ke/blogs/blog-maintaining-tuk-tuk . No India RE schedule found, so 3-wheeler values stay defaults.
- Ather (EV): https://www.atherenergy.com/faq/vehicle/warranty-battery-warranty (standard battery warranty 3 years; Eight70 add-on to 8 years / 80,000 km, battery guaranteed above 70% health; health data reliable after 10,000 km) and https://www.autocarindia.com/bike-news/ather-range-now-gets-8-year80000km-battery-warranty-option-433636 . Ola S1 and TVS iQube warranty pages were not verified.

Tyres:

- Apollo (India): legal 1.6 mm, Apollo recommends replacing below 2.3 mm: https://www.apollotyres.com/en-in/stories/blogs/tyre-guides/car-tyre-tread-depth-and-wear/ . Age: https://www.apollotyres.com/en-in/stories/blogs/tyre-guides/why-tyre-age-important/ ; its shop page lists "older than 6 years" as a replacement trigger: https://shop.apollotyres.com/Tyre-Care
- CEAT: TWI and 1.6 mm; bike tyres maximum 5 years from manufacture, inspect after 5 years: https://www.ceat.com/blog/bike-tyres/replacing-your-bike-tyres-read-this-first.html and https://www.ceat.com/blog/scooter-tyres/6-signs-that-tell-it-is-time-to-change-your-suzuki-access-tyre-ceat.html
- Continental (independent, fetched): "You must replace tyres when the tread depth falls below 1.6 mm, which is the legal limit"; tyres more than ten years old should be removed from service: https://www.continental-tires.com/in/en/b2c/tire-knowledge/replacing-tires
- MRF: no MRF page was retrieved, so MRF is not cited.

Batteries:

- Exide two-wheeler warranty terms (free replacement plus pro-rata, periods printed on each battery's label, commercial taxis 12 months, service record must be filled by the dealer): https://www.exideindustries.com/products/automotive-batteries/two-wheeler-batteries-warranty.aspx and https://www.exideindustries.com/products/automotive-batteries/automotive-batteries-warranty.aspx
- Amaron: no official page found; forum reports of 44 months (24 free + 20 pro-rata) and 60 months (30 + 30) on car ranges: https://www.team-bhp.com/forum/technical-stuff/39149-oh-no-exide-battery-woes-again-22.html (secondary).
- Testing: load test at half the rated CCA for 15 s must stay above 9.6 V, battery at 70% charge or more; warranty pass/fail often around 65% of rated CCA, end of life around 40% (Battery University): https://batteryuniversity.com/article/bu-902a-how-to-measure-cca . Rested voltage vs state of charge (about 12.6-12.9 V full, 12.4 V about 50%, 12.1 V about 25%, 11.8 V about 0%; charts disagree): https://ricksfreeautorepairadvice.com/understanding-car-battery-voltage-and-state-of-charge/ . Voltage alone does not prove health.

Brake fluid:

- Replace about every two years; moisture replace threshold quoted as 3% to 4%; new DOT 3 wet boiling point minimum 284 F, DOT 4 311 F: https://blog.amsoil.com/does-brake-fluid-go-bad/ , https://www.brakeandfrontend.com/brake-fluid-testing-bleeding-flushing/ , https://www.aa1car.com/library/bfluid.htm (vendor-affiliated, secondary). OEM two-year figures: Royal Enfield and Hyundai above.

Cars (secondary; the official Swift manual was not retrievable):

- Swift 40,000 km / 48 months service includes brake fluid, spark plugs: https://www.spinny.com/blog/maruti-suzuki-swift-service-cost/ , https://ackodrive.com/car-guide/maruti-suzuki-swift-service-schedule-and-maintenance-costs/
- Nexon: third parties say brake fluid 2 years / 30,000 km (https://www.icicilombard.com/blogs/car-insurance/car/tata-nexon-maintenance-guide) or 60,000 km / 4 years; they conflict.

Scoring practice:

- Fleet PM compliance = on-time completed PMs / scheduled PMs x 100; on-time window about 10% of the interval; benchmarks 90-95%; review by criticality and asset class: https://heavyvehicleinspection.com/blog/post/pm-compliance-rate-measuring-on-time-maintenance , https://emaint.com/blog-pm-compliance-what-it-is-and-why-it-matters
- Spinny rates condition out of 10 across five categories (200-point inspection): https://www.spinny.com/blog/how-do-i-interpret-a-200-point-used-car-inspection-report/ . Cars24 grades a 300-point report into critical safety risks, recommended repairs and cosmetic observations: https://www.cars24.com/article/what-cars24-300-point-inspection-report-includes . Neither publishes a weighting formula. The OEM "vehicle health" traffic-light claim in section 4.1 was not verified in this pass.
- Not found: any published "replace at 3 mm / 1.5 mm" brake pad figure for Indian 2-wheelers. Large-bike manuals (BMW, Harley-Davidson) quote friction-material limits of 0.4-1.0 mm, so MechDost's 1.5 mm (2W) and 2 mm (car) limits are deliberately conservative defaults, to be overridden by the model's own wear mark.

Legal note: Apollo, CEAT and Continental cite 1.6 mm as the legal minimum; no Indian statute text was fetched. Treat it as a guide.

---

## 1. Parts catalogue and default intervals

Rule: interval is "km or months, whichever first". Severe use (Indian dust, heat, stop-go, short trips under 5 km, overloading, commercial use) shortens oil/filter/belt/chain intervals: use the **severe factor** column (multiply the normal interval by it). The OEM manuals themselves publish a "severe conditions" schedule; where one exists, it takes priority.

Section 8 is authoritative for seeded values and confidence per row; the tables below are the readable summary. Rows without a named official source in "Notes / source" are MechDost defaults.

### 1.1 Two-wheelers (motorcycle, scooter)

| Part                          | Normal interval                                                                                                                                                                         | Severe (x) | Notes / source                                        |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------------- |
| Engine oil                    | 3,000-6,000 km or 6-12 months (Hero guide 3,000-4,000 km; Honda third-party 6,000 km; RE Classic 350 official 10,000 km / 12 months)                                                    | 0.6        | see section 8 `src`; oil degrades by time even unused |
| Oil filter / strainer         | every 2nd oil change (~ 10,000 km); RE: every service                                                                                                                                   | 0.7        | RE Classic manual; Hero/Honda clean strainer          |
| Air filter                    | replace 12,000 km (TVS Jupiter) / 10,000 km or 12 months (RE Classic 350); earlier in dust                                                                                              | 0.5 (dust) | TVS, RE official; Raipur dust and construction        |
| Spark plug                    | 12,000 km (TVS Jupiter); RE Classic 350 replace at 20,000 km / 24 months                                                                                                                | 0.75       | TVS, RE official                                      |
| Brake pads (disc)             | inspect each service; replace at 1.5-2 mm lining left; typical life 15,000-30,000 km                                                                                                    | 0.6        | manufacturer wear limit mark                          |
| Brake shoes (drum)            | replace at lining ~ 2 mm (or wear mark at limit); typical 15,000-25,000 km                                                                                                              | 0.6        | Hero/Honda drum models                                |
| Brake fluid (DOT3/4)          | 24 months; RE Classic 350 official 20,000 km / 24 months                                                                                                                                | 0.75       | hygroscopic, time-driven                              |
| Clutch cable / plates         | cable adjust each service, replace on fray; plates ~ 30,000-50,000 km                                                                                                                   | 0.6        | MD default; riders in traffic wear clutch faster      |
| Drive chain + sprockets       | lube every 1,000 km and adjust every 5,000 km (RE official); slack 20-30 mm or 25-35 mm per model (Bajaj manuals); replacement 15,000-25,000 km is a default                            | 0.6        | RE official, Bajaj manuals                            |
| CVT belt (scooter)            | replace 24,000 km (TVS Jupiter official); Honda third-party: inspect about 24,000 km                                                                                                    | 0.7        | TVS official                                          |
| Tyre (front/rear)             | by tread (legal limit 1.6 mm, Apollo advises replacing below 2.3 mm) and age (CEAT: bike tyres max 5 yr; Apollo: over 6 yr; Continental: 10 yr hard cap); km life is a MechDost default | 0.7        | Apollo, CEAT, Continental; pressure monthly           |
| Battery (12 V)                | 2-4 years                                                                                                                                                                               | 0.7 (heat) | Exide/Amaron warranty 12-48 months                    |
| Coolant (liquid-cooled only)  | 24 months / 24,000 km                                                                                                                                                                   | 0.75       | Apache RTR 200 4V oil-cooled/liquid; verify           |
| Suspension (fork oil/shocks)  | fork oil 20,000-30,000 km; shocks inspect                                                                                                                                               | 0.7        | MD default                                            |
| Lights (head/tail/indicators) | no interval: check function                                                                                                                                                             | n/a        | functional check only                                 |
| Handle/steering bearings      | inspect 10,000 km                                                                                                                                                                       | n/a        | MD default                                            |

### 1.2 Cars (petrol/diesel/CNG)

| Part                             | Normal                                                                                                     | Severe (x) | Notes                                                                             |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------- |
| Engine oil                       | 10,000 km or 12 months; Nexon third-party 10,000-15,000 km                                                 | 0.6        | third-party; Indian city traffic = severe                                         |
| Oil filter                       | every oil change                                                                                           | 1.0        |                                                                                   |
| Air filter                       | clean 10,000 km, replace 20,000-30,000 km                                                                  | 0.5        | Maruti, Hyundai                                                                   |
| Cabin / AC filter                | 15,000-20,000 km or 12 months                                                                              | 0.6        |                                                                                   |
| Spark plug                       | 40,000 km / 48 months (Swift third-party)                                                                  | 0.75       |                                                                                   |
| Brake pads                       | typical 25,000-50,000 km; replace at 3 mm remaining (practical), limit 2 mm                                | 0.6        |                                                                                   |
| Brake disc / drum shoes          | disc: replace at min thickness stamped on disc; shoes ~ 60,000 km                                          | 0.7        |                                                                                   |
| Brake fluid                      | 24 months; 20,000-30,000 km (Hyundai), 40,000 km / 48 months (Swift third-party)                           | 0.75       | conflicting, use the earlier                                                      |
| Clutch (manual)                  | ~ 50,000-80,000 km (heavy city 0.5x)                                                                       | 0.6        | MD default                                                                        |
| Coolant                          | first 40,000-60,000 km/2-3 yr, then 2-4 yr                                                                 | 0.75       |                                                                                   |
| Timing belt (if belt, not chain) | 60,000-100,000 km or 4-6 yr, whichever first                                                               | 0.8        | check engine: many Maruti K-series/Tata 1.2 use chain; Mahindra some diesels belt |
| Tyres                            | tread 1.6 mm legal/indicator; practical replace at 3 mm for wet grip; age 5-6 yr; typical 40,000-50,000 km | 0.7        | MRF/CEAT/Apollo guides                                                            |
| Battery                          | 3-5 years                                                                                                  | 0.7        | Exide/Amaron: 36-60 months warranty                                               |
| Wiper blades                     | 6-12 months                                                                                                | 0.6        | monsoon                                                                           |
| Suspension / bushes / shocks     | inspect 20,000 km; replace 60,000-80,000 km                                                                | 0.7        | Indian road quality                                                               |
| Lights (bulbs)                   | functional                                                                                                 | n/a        |                                                                                   |
| AC gas / compressor              | gas top-up as needed (~ 2-3 yr); compressor inspect 60,000 km                                              | 0.8        | MD default                                                                        |
| Drive belt / serpentine          | 60,000-90,000 km                                                                                           | 0.8        |                                                                                   |
| Gearbox / transmission oil       | 40,000-60,000 (manual); ATF 40,000 (AMT/AT)                                                                | 0.7        | verify                                                                            |

### 1.3 3-wheeler (Bajaj RE auto-rickshaw and similar)

Same as cars where parts exist, with commercial-duty severe factors by default: engine oil 3,000-5,000 km (or 3 months); air filter clean each 1,000 km, replace 6,000-8,000 km; brake shoes (drum) 10,000-15,000 km; clutch cable/plates 20,000 km; chain/final drive per model; battery 18-30 months; tyre 20,000-30,000 km. Commercial vehicles also have fitness certificate papers.

### 1.4 EV (2W: Ather, Ola, TVS iQube; also e-3W/e-cars)

| Part                                       | Normal                                                                                         | Notes                       |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------- | --------------------------- |
| Traction battery pack health (SoH %)       | measured, not an interval: warranty usually 70% SoH threshold within 3-8 yr / 30,000-80,000 km | Ather/Ola/TVS warranty docs |
| 12 V auxiliary battery                     | 2-3 years                                                                                      |                             |
| Brake fluid                                | 24 months                                                                                      |                             |
| Brake pads/shoes                           | like ICE; regen reduces wear                                                                   |                             |
| Tyres                                      | as 2W/car                                                                                      |                             |
| Coolant (liquid-cooled packs)              | per manual (3-5 yr)                                                                            | verify                      |
| Drive belt / chain                         | scooter belt or chain per model                                                                |                             |
| No engine oil/filter/spark plug/air filter | exclude from EV catalogue                                                                      |                             |

## 2. Measuring condition in 2 minutes

Principle: **life left % must come from a measurement, with a dated check**. Each part has a measurement type.

| Part                      | Tool                                           | Measurement                                                                                                                                                | Life left % formula                                                                                                                                                                                                             |
| ------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tyre tread                | tread depth gauge (mm)                         | deepest/shallowest groove, take minimum of 3 points                                                                                                        | L = clamp((t - t_limit)/(t_new - t_limit)) x 100; t_limit = 1.6 mm legal; practical "replace soon" below 3.0 mm (car) / 2.0 mm (2W)                                                                                             |
| Tyre age                  | DOT code (WWYY)                                | years since manufacture                                                                                                                                    | L_age = clamp(1 - age_years / 6) x 100; tyre life % = min(L_tread, L_age)                                                                                                                                                       |
| Brake pad                 | pad thickness gauge/caliper (mm)               | pad lining remaining                                                                                                                                       | L = (t - t_limit)/(t_new - t_limit); t_limit 2 mm car, 1.5 mm 2W; new ~ 10-12 mm car, 4-5 mm 2W                                                                                                                                 |
| Brake shoe                | caliper, or wear indicator                     | lining mm                                                                                                                                                  | same formula; t_new ~ 4-5 mm, limit 2 mm                                                                                                                                                                                        |
| Battery                   | multimeter (resting voltage) + load/CCA tester | rested 12.6-12.9 V full; 12.4 V about 50%; 12.1 V about 25%; 11.8 V about 0% (charts disagree; voltage alone does not prove health); CCA measured vs rated | L_batt = min(L_cca, L_age); L_cca = clamp((CCA_ratio - 0.4)/(1 - 0.4)) (end of life 40%, warranty fail about 65%, Battery University); rested voltage <= 12.0 V means recharge then retest, not an automatic Replace            |
| Engine oil                | dipstick level + colour; or km since change    | level (min-max), colour (amber/brown/black)                                                                                                                | no measurement of life: use time/km decay only, plus condition bucket Good/Due/Overdue; a colour check can only lower the estimate                                                                                              |
| Brake fluid               | moisture tester (% water) or test strip        | water % by volume; replace at >= 3% (DOT3/4 boiling point drops)                                                                                           | L = clamp(1 - water% / 3.0) x 100                                                                                                                                                                                               |
| Drive chain               | ruler                                          | free play (slack) mm; stretch via 20-link measure                                                                                                          | slack within spec (20-30 mm) = ok; L_chain = clamp(1 - (stretch% / 2%)) (replace at ~ 2% elongation: the common 20-link rule is replace at ~ 2% elongation in practice; verify); sprocket tooth hook visual -> condition bucket |
| Coolant                   | refractometer (freeze point) or colour/level   |                                                                                                                                                            | bucket + time decay                                                                                                                                                                                                             |
| Air filter / cabin filter | visual (light through)                         |                                                                                                                                                            | bucket Clean/Dirty/Choked -> 90/40/10                                                                                                                                                                                           |
| Spark plug                | visual + gap gauge                             | gap mm vs spec                                                                                                                                             | bucket; time/km decay                                                                                                                                                                                                           |
| Wipers                    | visual: streaks                                |                                                                                                                                                            | bucket                                                                                                                                                                                                                          |
| Lights                    | function test                                  | works / dim / failed                                                                                                                                       | bucket (binary-ish)                                                                                                                                                                                                             |
| Suspension                | bounce test, visual leak                       |                                                                                                                                                            | bucket                                                                                                                                                                                                                          |
| EV battery SoH            | OEM app / scan tool (BMS)                      | SoH %                                                                                                                                                      | L = SoH; replace-flag at 70%                                                                                                                                                                                                    |
| Timing belt               | visual cracks + age                            |                                                                                                                                                            | time/km decay only; never "Good" without date                                                                                                                                                                                   |

**Bucket mapping** (for parts that cannot be measured as a number): Good 85, Fair 55, Worn 25, Replace now 5. These are MD defaults, marked as estimated.

**What an owner can record themselves (low trust)**: tyre age (DOT code on sidewall, photo), approximate tread via the wear indicator ("bar level with tread = replace"), the date and km of the last oil/filter/battery change (from a bill), battery age from the sticker, brake fluid date, odometer. Owner entries are stored with `source = owner` and decay confidence faster. Mechanic and workshop entries have `source = mechanic` (measurement values stored with units). A workshop job closed on MechDost (an invoiced replacement) writes `source = invoice`, resetting life to 100% on the date and km of the job: this is the strongest, cheapest signal.

## 3. Decay and confidence between checks

Store per part per vehicle: `measured_life_pct (L0)`, `measured_at`, `measured_odometer_km (K0)`, `interval_km (I_km)`, `interval_months (I_mo)`, `source`.

**Estimated life now**

```
d_km    = max(0, odometer_now - K0) / I_km          (if I_km defined)
d_time  = months_since(measured_at) / I_mo          (if I_mo defined)
decay   = max(d_km, d_time) x severe_factor_inverse   (whichever first)
L_now   = clamp(L0 - 100 x decay, 0, 100)
```

Note: with L0 = 100 and a full interval the part reaches 0, i.e. at its replace-by point. For a measured L0 below 100 the part is simply closer to replace-by already. `replace_by_km = K0 + (L0/100) x I_km x severe`, `replace_by_date = measured_at + (L0/100) x I_mo months`, and the display uses the nearer of the two.

If the owner has not updated the odometer, estimate km from the last two odometer readings (average km/day) and flag "estimated km".

**Confidence** (shown as "last checked 12 days ago"; the badge degrades, the number stays but is labelled):

```
age_days = today - measured_at
fresh     : age_days <= T_fresh   -> "Checked" (solid)
stale     : T_fresh < age <= T_stale -> "Estimated" (hatched, "last checked N days ago")
old       : age > T_stale -> "Needs a check" (the % is hidden or greyed; show replace-by only)
```

Defaults: T_fresh = 45 days and T_stale = 180 days for fast-changing parts (battery, brake fluid moisture, tyre tread, pads); T_fresh = 90 / T_stale = 365 for slow parts (suspension, coolant). Confidence value c = clamp(1 - age_days / T_stale) (0..1), used for the score (section 4). Source weight: mechanic/invoice 1.0, owner 0.6 (multiply c).

## 4. Health score

### 4.1 Industry comparison

- Founder rule (parts 50 / papers 25 / servicing 25): simple, explainable, product-friendly; mirrors a "maintenance + compliance" view.
- CarDekho / Cars24 / Spinny: inspection ratings (e.g. x/10) built from pass-fail on many points grouped by system (engine, brakes, suspension, interior, exterior), often with critical-item gating (a failed safety item caps the grade). Cars24 prices the car from the same checks.
- Fleet maintenance software: PM compliance % = on-time preventive tasks / tasks due; overdue count; and a compliance flag on inspections and certificates. Weighted by asset criticality.
- OEM connected cars: traffic-light status (OK/Due/Alert), not a single percentage; safety alerts are never averaged away.

Conclusion: keep the founder's 50/25/25 headline, but (a) weight parts inside the 50 by criticality, (b) apply a weakest-link cap so a failing safety part cannot be hidden by good oil, and (c) never score what has not been measured.

### 4.2 Formulas

**Parts (0-100)**: for each tracked part i with a dated check:

```
w_i  = 3 for safety-critical (brakes, tyres, brake fluid, steering/suspension for cars, EV battery), 1.5 for important (battery 12V, chain/CVT belt, timing belt, lights), 1 for others
s_i  = L_now_i   (life left %, already decayed per section 3; no extra confidence shrink)
PartsScore = sum(w_i x s_i) / sum(w_i)    over parts that have been checked at least once
```

Confidence is used only for labels and the coverage rule: if the checked parts' weight is below 50% of the total catalogue weight, the Parts component shows "Not enough checked" and is excluded from the total (see 4.3).

**Weakest-link cap**: if any safety-critical part has L_now <= 10 (or condition Replace now), `Total = min(Total, 60)` and the banner says why. If any safety-critical part is "Needs a check" (age > T_stale) or never checked, the badge cannot be "Good" (see section 5).

**Papers (0-100)**: documents required for the vehicle type (RC, insurance, PUC; fitness certificate and permit for commercial; none of these means "not set up").

```
doc score: expired = 0; expiring within 30 days = 60; else 100; missing/not recorded = excluded (not counted) and listed "add document"
PapersScore = mean of doc scores over recorded documents
```

A document recorded as expired scores 0 on purpose (legal risk). Insurance expired also caps Total at 60 as a legal-risk rule (MD default, optional).

**Servicing (0-100)**: on-time compliance over the last 12 months (or since purchase):

```
due events D = services/jobs that fell due in the window (by km or months from the part intervals or the OEM schedule)
on-time events O = those completed within +10% of the interval (or within 30 days / 500 km after due for 2W; 1,000 km for cars)
ServiceScore = 100 x O / D          if D >= 1
```

If D = 0 (new vehicle, no due events yet): ServiceScore = 100 only if a first-service date is not yet due; otherwise "not enough history" (excluded).

**Total**:

```
components present = {Parts if coverage OK, Papers if >= 1 doc, Service if D >= 1}
Total = sum(base_weight_k x score_k) / sum(base_weight_k)  over present components, base weights 50/25/25
Require at least 2 components, else show "Add more details" and no number.
```

The UI always shows "based on N of M parts, 2 of 3 documents". Renormalising is stated openly, not hidden.

### 4.3 Worked examples

Example A: Hero Splendor, 18 months old, 14,500 km, severe use.

- Parts checked by mechanic 20 days ago: tyres front 70, rear 40 (w=3 each); brake shoes 55 (w=3); chain 60 (w=1.5); battery 80 (1.5); oil 35 (1); air filter 50 (1). Weights sum = 3+3+3+1.5+1.5+1+1 = 14.
  Weighted = 3x70 + 3x40 + 3x55 + 1.5x60 + 1.5x80 + 35 + 50 = 210+120+165+90+120+35+50 = 790. PartsScore = 790/14 = 56.4.
- Papers: RC 100, insurance expiring in 20 days 60, PUC 100: mean = 86.7.
- Servicing: 4 due, 3 on time: 75.
- Total = (50x56.4 + 25x86.7 + 25x75) / 100 = (2820 + 2167.5 + 1875)/100 = 68.6 -> 69. No safety part <= 10, no cap.

Example B: Swift, one brake pad at 8% (safety). Parts 82 avg, papers 100, service 100: raw total = (4100+2500+2500)/100 = 91, but weakest-link cap applies -> Total 60 with banner "Brake pads are nearly worn out".

Example C: new Activa owner who has only entered papers (RC 100, insurance 100) and nothing else: Parts excluded (not checked), Service excluded (D=0 until first service), only one component -> no number, show "Add more details to get a score" and a prompt "Book a free check". Not 100, not 0.

Example D: only 3 of 12 catalogue parts checked, but those 3 are the safety weights (w total 9 of 20, 45% < 50%): coverage rule says "Not enough checked": Parts excluded, Total from papers and service only, labelled.

## 5. Safety wording and the "never Good without a dated check" rule

Copy (English; Hindi in the locale file):

- "This is a guide based on the checks recorded, not a diagnosis. Safety depends on a proper inspection by a qualified mechanic."
- Labels: "Good" is allowed only when a dated check exists within T_stale and life left >= 60%. Otherwise: "Not checked", "Estimated", "Needs a check", "Replace soon", "Replace now".
- **Never shown as Good without a dated check**: brakes (pads, shoes, discs), brake fluid, tyres (tread and age), steering and suspension, battery (for starting/safety lights), lights, timing belt, EV battery pack, wipers (visibility). For these, a calculated estimate from the date of replacement (invoice) may show "Estimated", never a green Good.
- Never auto-"Good" from time alone; time-only estimates cap at "Estimated" (amber-ish neutral).
- Do not give mileage-to-failure promises; show "replace by" as a recommendation window, not a failure date.
- Do not suppress a worse owner/mechanic report with a newer, better-looking estimate: the lower of (latest measured, latest decayed estimate) shows until a new check.
- Colour is never the only signal (WCAG): icon + text for status.

## 6. Data and integrity notes (hard rules 3, 16)

- Part checks are append-only events: `garage_part_checks(vehicle_id, part_code, measured_value, unit, measured_life_pct, condition_code, source, odometer_km, measured_at, checked_by, workshop_order_id?)`. The "current" row is derived or a snapshot with `version`.
- Condition and source are enum codes; free-text note optional. Integer storage: mm x 100? Store mm as integer hundredths (tread 8.00 mm = 800), voltage in mV, SoH in basis points, CCA in A.
- Each score computation stores its inputs (component scores, weights, coverage) in a snapshot so the number is explainable and reproducible; the formula version is stored.
- Admin must be able to edit the catalogue defaults, weights, thresholds and bucket mapping (hard rule 8), with Hindi names (hard rule 10).

## 7. Design implications for MechDost

1. Ship a catalogue table (`garage_part_types`) seeded from section 8, editable in admin; per-model overrides later (Splendor vs Activa vs Swift) when OEM schedule data is verified.
2. Life left % is always derived: measurement (mechanic) > invoice replacement > owner entry > default interval from purchase/registration. Display the source and "last checked".
3. Two-minute mechanic check form: a short list of the safety-critical measurements first (tread mm, pad mm, brake-fluid test, battery voltage/CCA), then optional rest; each input has a unit and a hint image. One primary action per screen.
4. Tag every number with a state: Checked / Estimated / Needs a check / Not checked; show it as text plus icon.
5. Score card shows breakdown (Parts, Papers, Servicing) with the formula behind an "How is this calculated?" panel; show "based on N parts".
6. Excluded components are shown as to-do actions ("Add insurance expiry date") rather than a zero.
7. Cap rule and legal-risk rule documented in `docs/decisions.md` as a dated entry; the 50/25/25 founder rule is preserved as base weights, renormalised when components are missing (record a decision).
8. Invoiced replacements in MechDost workshops auto-reset the part: gives a free, trustworthy "checked" event and ties garage health to commerce (offer the part when Replace soon).
9. Analytics: events `garage_part_checked`, `garage_part_replace_cta_clicked`, `garage_score_viewed`; no PII.
10. EV vehicles use the EV catalogue (no oil, plug, air filter) and the BMS SoH as a measured input; 3-wheelers default to severe/commercial factors.
11. Open decisions (put in PENDING DECISIONS): per-model OEM schedule verification owner; severe-factor defaults; whether the insurance-expired cap on Total is wanted; confidence thresholds T_fresh/T_stale.

## 8. Default parts table (seed draft, verified 2026-11-29)

Units: `km` and `months` are normal-use intervals; `severe_factor` multiplies them for severe use. `new`, `limit` and `warn` are in the measurement unit (null for bucket or time-only parts); `warn` is the "replace soon" threshold. `confidence`: `verified` (official maker page), `verified_secondary` (third-party or other-market agreement), `md_default` (no source). `src` lists the sources by the section 0 bullet: RE = Royal Enfield, TVS = TVS Jupiter schedule, APO = Apollo, CEAT, CONT = Continental, ATH = Ather, EXI = Exide, BU = Battery University, BF = brake-fluid sources, SW = Swift third-party, HYU = Hyundai, BAJ = Bajaj Kenya. Vehicle types: `2w_motorcycle`, `2w_scooter`, `car`, `3w`, `ev_2w`, `ev_4w`. Per-model overrides win: for example the Royal Enfield Classic 350 uses engine oil 10,000 km / 12 months, which is longer than the 2-wheeler default below.

```json
[
  {
    "vehicle_types": ["2w_motorcycle", "2w_scooter"],
    "code": "engine_oil",
    "en": "Engine oil",
    "hi": "इंजन ऑयल",
    "km": 4000,
    "months": 6,
    "severe_factor": 0.6,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "verified_secondary",
    "src": "Hero guide 3,000-4,000 km; Honda third-party 6,000 km/6 mo; RE Classic 350 10,000 km/12 mo (model override)"
  },
  {
    "vehicle_types": ["3w"],
    "code": "engine_oil",
    "en": "Engine oil",
    "hi": "इंजन ऑयल",
    "km": 3000,
    "months": 3,
    "severe_factor": 0.8,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "verified_secondary",
    "src": "BAJ 2,000-3,000 km"
  },
  {
    "vehicle_types": ["car"],
    "code": "engine_oil",
    "en": "Engine oil",
    "hi": "इंजन ऑयल",
    "km": 10000,
    "months": 12,
    "severe_factor": 0.6,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "verified_secondary",
    "src": "Nexon third-party 10,000-15,000 km or 12 months"
  },
  {
    "vehicle_types": ["2w_motorcycle", "2w_scooter", "3w"],
    "code": "oil_filter",
    "en": "Oil filter",
    "hi": "ऑयल फ़िल्टर",
    "km": 10000,
    "months": 12,
    "severe_factor": 0.7,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "verified",
    "src": "RE Classic 350: replaced with oil, 10,000 km / 12 mo"
  },
  {
    "vehicle_types": ["car"],
    "code": "oil_filter",
    "en": "Oil filter",
    "hi": "ऑयल फ़िल्टर",
    "km": 10000,
    "months": 12,
    "severe_factor": 0.7,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "verified_secondary",
    "src": "changed with engine oil (SW, Nexon third-party)"
  },
  {
    "vehicle_types": ["2w_motorcycle", "2w_scooter", "3w"],
    "code": "air_filter",
    "en": "Air filter",
    "hi": "एयर फ़िल्टर",
    "km": 12000,
    "months": 12,
    "severe_factor": 0.5,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "verified",
    "src": "TVS 12,000 km, earlier in dust; RE 10,000 km / 12 mo"
  },
  {
    "vehicle_types": ["car"],
    "code": "air_filter",
    "en": "Air filter",
    "hi": "एयर फ़िल्टर",
    "km": 20000,
    "months": 24,
    "severe_factor": 0.5,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "verified_secondary",
    "src": "Spinny: clean 10,000 km, replace 20,000-30,000 km"
  },
  {
    "vehicle_types": ["car"],
    "code": "cabin_filter",
    "en": "Cabin (AC) filter",
    "hi": "केबिन (एसी) फ़िल्टर",
    "km": 15000,
    "months": 12,
    "severe_factor": 0.6,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "md_default",
    "src": "none found"
  },
  {
    "vehicle_types": ["2w_motorcycle", "2w_scooter", "3w"],
    "code": "spark_plug",
    "en": "Spark plug",
    "hi": "स्पार्क प्लग",
    "km": 12000,
    "months": 24,
    "severe_factor": 0.75,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "verified",
    "src": "TVS 12,000 km; RE replace at 20,000 km / 24 mo (model override)"
  },
  {
    "vehicle_types": ["car"],
    "code": "spark_plug",
    "en": "Spark plug",
    "hi": "स्पार्क प्लग",
    "km": 40000,
    "months": 48,
    "severe_factor": 0.75,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "verified_secondary",
    "src": "SW 40,000 km / 48 mo"
  },
  {
    "vehicle_types": ["2w_motorcycle", "2w_scooter"],
    "code": "brake_pads",
    "en": "Brake pads (disc)",
    "hi": "ब्रेक पैड (डिस्क)",
    "km": 20000,
    "months": 24,
    "severe_factor": 0.6,
    "unit": "mm",
    "new": 4.5,
    "limit": 1.5,
    "warn": 2.5,
    "safety_critical": true,
    "confidence": "md_default",
    "src": "none; OEM limits are friction 0.4-1.0 mm on big bikes, use the model wear mark"
  },
  {
    "vehicle_types": ["2w_motorcycle", "2w_scooter", "3w"],
    "code": "brake_shoes",
    "en": "Brake shoes (drum)",
    "hi": "ब्रेक शू (ड्रम)",
    "km": 20000,
    "months": 24,
    "severe_factor": 0.6,
    "unit": "mm",
    "new": 4.5,
    "limit": 2.0,
    "warn": 3.0,
    "safety_critical": true,
    "confidence": "md_default",
    "src": "none"
  },
  {
    "vehicle_types": ["car"],
    "code": "brake_pads",
    "en": "Brake pads",
    "hi": "ब्रेक पैड",
    "km": 35000,
    "months": 36,
    "severe_factor": 0.6,
    "unit": "mm",
    "new": 11.0,
    "limit": 2.0,
    "warn": 3.0,
    "safety_critical": true,
    "confidence": "md_default",
    "src": "none"
  },
  {
    "vehicle_types": ["car"],
    "code": "brake_discs",
    "en": "Brake discs",
    "hi": "ब्रेक डिस्क",
    "km": 70000,
    "months": 72,
    "severe_factor": 0.7,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": true,
    "confidence": "md_default",
    "src": "none; min thickness is stamped on the disc"
  },
  {
    "vehicle_types": ["2w_motorcycle", "2w_scooter", "3w"],
    "code": "brake_fluid",
    "en": "Brake fluid",
    "hi": "ब्रेक फ़्लूइड",
    "km": 20000,
    "months": 24,
    "severe_factor": 0.75,
    "unit": "percent_water",
    "new": 0.0,
    "limit": 3.0,
    "warn": 2.0,
    "safety_critical": true,
    "confidence": "verified",
    "src": "RE: replace 20,000 km / 24 mo; moisture limit 3-4% (BF, secondary)"
  },
  {
    "vehicle_types": ["car"],
    "code": "brake_fluid",
    "en": "Brake fluid",
    "hi": "ब्रेक फ़्लूइड",
    "km": 30000,
    "months": 24,
    "severe_factor": 0.75,
    "unit": "percent_water",
    "new": 0.0,
    "limit": 3.0,
    "warn": 2.0,
    "safety_critical": true,
    "confidence": "verified_secondary",
    "src": "HYU 20,000-30,000 km / 24 mo; SW 40,000 km / 48 mo; Nexon 30,000 km / 2 yr"
  },
  {
    "vehicle_types": ["ev_2w", "ev_4w"],
    "code": "brake_fluid",
    "en": "Brake fluid",
    "hi": "ब्रेक फ़्लूइड",
    "km": null,
    "months": 24,
    "severe_factor": 0.75,
    "unit": "percent_water",
    "new": 0.0,
    "limit": 3.0,
    "warn": 2.0,
    "safety_critical": true,
    "confidence": "verified_secondary",
    "src": "time-driven (BF); Nexon EV 60,000 km / 4 yr third-party"
  },
  {
    "vehicle_types": ["2w_motorcycle"],
    "code": "clutch_cable",
    "en": "Clutch cable / plates",
    "hi": "क्लच केबल / प्लेट",
    "km": 30000,
    "months": 36,
    "severe_factor": 0.6,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "md_default",
    "src": "none"
  },
  {
    "vehicle_types": ["car"],
    "code": "clutch",
    "en": "Clutch",
    "hi": "क्लच",
    "km": 60000,
    "months": 60,
    "severe_factor": 0.6,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "md_default",
    "src": "none"
  },
  {
    "vehicle_types": ["2w_motorcycle"],
    "code": "drive_chain",
    "en": "Drive chain and sprockets",
    "hi": "ड्राइव चेन और स्प्रॉकेट",
    "km": 20000,
    "months": 36,
    "severe_factor": 0.6,
    "unit": "mm_slack",
    "new": 25.0,
    "limit": 35.0,
    "warn": 30.0,
    "safety_critical": false,
    "confidence": "verified_secondary",
    "src": "RE: lube 1,000 km, adjust 5,000 km (verified); slack 20-30 mm or 25-35 mm per model (Bajaj manuals); replacement km is md_default"
  },
  {
    "vehicle_types": ["2w_scooter"],
    "code": "cvt_belt",
    "en": "CVT belt",
    "hi": "सीवीटी बेल्ट",
    "km": 24000,
    "months": 36,
    "severe_factor": 0.7,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "verified",
    "src": "TVS Jupiter: drive belt and CVT rollers 24,000 km; Honda third-party inspect 24,000 km"
  },
  {
    "vehicle_types": ["2w_motorcycle", "2w_scooter", "3w"],
    "code": "tyre",
    "en": "Tyre (tread and age)",
    "hi": "टायर (ट्रेड और उम्र)",
    "km": 30000,
    "months": 60,
    "severe_factor": 0.7,
    "unit": "mm",
    "new": 5.0,
    "limit": 1.6,
    "warn": 2.3,
    "safety_critical": true,
    "confidence": "verified",
    "src": "tread limit 1.6 mm (APO, CEAT, CONT); warn 2.3 mm (APO); bike tyre max 5 yr (CEAT); km is md_default"
  },
  {
    "vehicle_types": ["car", "ev_4w"],
    "code": "tyre",
    "en": "Tyre (tread and age)",
    "hi": "टायर (ट्रेड और उम्र)",
    "km": 45000,
    "months": 72,
    "severe_factor": 0.7,
    "unit": "mm",
    "new": 8.0,
    "limit": 1.6,
    "warn": 2.3,
    "safety_critical": true,
    "confidence": "verified",
    "src": "tread limit 1.6 mm, warn 2.3 mm (APO); age 6 yr trigger (APO shop page), 10 yr hard cap (CONT); km is md_default"
  },
  {
    "vehicle_types": ["2w_motorcycle", "2w_scooter", "car", "3w", "ev_2w", "ev_4w"],
    "code": "battery_12v",
    "en": "Battery",
    "hi": "बैटरी",
    "km": null,
    "months": 36,
    "severe_factor": 0.7,
    "unit": "volt_cca",
    "new": 12.7,
    "limit": 12.0,
    "warn": 12.4,
    "safety_critical": false,
    "confidence": "verified_secondary",
    "src": "EXI warranty = free + pro-rata months printed on the label (2W 24-48, car 36-60 reported); CCA ratio end of life about 40%, warranty fail about 65% (BU); life in months is md_default"
  },
  {
    "vehicle_types": ["car", "3w"],
    "code": "coolant",
    "en": "Coolant",
    "hi": "कूलेंट",
    "km": 40000,
    "months": 24,
    "severe_factor": 0.75,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "verified_secondary",
    "src": "HYU 40,000 km / 24 mo; SW 40,000 km service"
  },
  {
    "vehicle_types": ["car"],
    "code": "wipers",
    "en": "Wiper blades",
    "hi": "वाइपर ब्लेड",
    "km": null,
    "months": 9,
    "severe_factor": 0.6,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": true,
    "confidence": "md_default",
    "src": "none"
  },
  {
    "vehicle_types": ["2w_motorcycle", "2w_scooter", "car", "3w", "ev_2w", "ev_4w"],
    "code": "suspension",
    "en": "Suspension and bushes",
    "hi": "सस्पेंशन और बुश",
    "km": 40000,
    "months": 60,
    "severe_factor": 0.7,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": true,
    "confidence": "md_default",
    "src": "none"
  },
  {
    "vehicle_types": ["2w_motorcycle", "2w_scooter", "car", "3w", "ev_2w", "ev_4w"],
    "code": "lights",
    "en": "Lights and indicators",
    "hi": "लाइट और इंडिकेटर",
    "km": null,
    "months": null,
    "severe_factor": 1.0,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": true,
    "confidence": "md_default",
    "src": "functional check only"
  },
  {
    "vehicle_types": ["car"],
    "code": "timing_belt",
    "en": "Timing belt (belt engines only)",
    "hi": "टाइमिंग बेल्ट (केवल बेल्ट वाले इंजन)",
    "km": 80000,
    "months": 60,
    "severe_factor": 0.8,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": true,
    "confidence": "md_default",
    "src": "none retrieved; model-specific (chain engines have no interval)"
  },
  {
    "vehicle_types": ["car"],
    "code": "ac_system",
    "en": "AC gas and compressor",
    "hi": "एसी गैस और कंप्रेसर",
    "km": 60000,
    "months": 30,
    "severe_factor": 0.8,
    "unit": "bucket",
    "new": null,
    "limit": null,
    "warn": null,
    "safety_critical": false,
    "confidence": "md_default",
    "src": "none"
  },
  {
    "vehicle_types": ["ev_2w", "ev_4w"],
    "code": "ev_battery_pack",
    "en": "EV battery pack health",
    "hi": "ईवी बैटरी पैक की सेहत",
    "km": 80000,
    "months": 96,
    "severe_factor": 1.0,
    "unit": "percent_soh",
    "new": 100.0,
    "limit": 70.0,
    "warn": 80.0,
    "safety_critical": true,
    "confidence": "verified",
    "src": "ATH: 3 yr standard, Eight70 8 yr / 80,000 km, guaranteed above 70% health; warn 80% is md_default"
  }
]
```

Tally of 31 rows: `verified` 8 (oil_filter 2W/3W, air_filter 2W/3W, spark_plug 2W/3W, brake_fluid 2W/3W, cvt_belt, tyre 2W/3W, tyre car/EV-4W, ev_battery_pack), `verified_secondary` 11, `md_default` 12. Even `verified` rows keep MechDost-chosen km values where only the age or tread limit is official (the tyre km, for example).

Notes for seeding: store mm as integer hundredths and volts as millivolts (hard rule 16); Hindi strings go to `packages/shared/i18n` and the catalogue's `*_hi` columns; run `e2e/hindi-coverage.spec.ts` on the new screens. Unit codes `mm_slack`, `volt_cca`, `percent_water`, `percent_soh` and `bucket` need Hindi display names.

## 9. Remaining gaps (after verification)

- Still to read by a human (tables not extractable): Hero Splendor+ and Honda Activa 6G manuals, Bajaj Pulsar 150 p.32 chart, Maruti Swift, Hyundai Creta (India) and Tata Nexon manuals. Until then oil intervals for 2-wheelers and car coolant, plugs and brake fluid stay `verified_secondary`.
- Not verified at all: Ola S1 and TVS iQube battery terms, Amaron official warranty, MRF guidance, Bajaj RE India service schedule, timing-belt intervals per engine, OEM connected-car "vehicle health" screens.
- Chain stretch (about 2% elongation) and the brake fluid moisture limit (sources say 3% to 4%) are industry rules of thumb, not OEM-published per model.
- Battery CCA-to-life mapping (L = (CCA ratio - 0.4) / 0.6) is a MechDost choice anchored on Battery University's 40% end-of-life and 65% warranty-fail figures; tune with real workshop data.
- Pad thickness limits: no Indian 2-wheeler figure found; defaults are conservative.
