# Indian vehicle catalogue — sources, method and quality (2026-12-01, pass 2 2026-12-02)

Founder, 2026-12-01 (photo of the workshop form, "Make and model: e.g. Honda Activa 6G" as free text): "we need to have
the users select their vehicles you can try and get a list of vehicles used in India instead of just having the user
type it all so get that properly u can scrape from multiple websites and research etc and give an others option for the
ones we can't find so user can select others and then type it".

This closes pending decision #4 ("Vehicle master data source"): a **curated, sourced catalogue, admin-editable**, with
the typed "Other" entries feeding it. A licensed database or Vahan stays possible later (the `sources` field and the
`source` column take another origin without a schema change).

## What is in it (build of 2026-12-02, after research pass 2)

| Type | Models | Makes | Notes                                                                                        |
| ---- | ------ | ----- | -------------------------------------------------------------------------------------------- |
| 2W   | 453    | 34    | motorcycles 318, scooters 125, mopeds 10; current + 2010 onwards + common older ones         |
| 3W   | 82     | 15    | passenger autos 39, cargo 33, e-rickshaws 10                                                 |
| 4W   | 462    | 37    | SUV 185, sedan 114, hatchback 75, pickup / mini truck 37, MUV 38, van 13                     |
| All  | 997    | 77    | 390 discontinued (with years), 266 marked popular (listed first), 425 with approximate years |

Largest makes: 2W Hero MotoCorp 52, Honda 48, TVS 44, Yamaha 40, Bajaj 39, Royal Enfield 27, Hero Honda 23 · 3W
Piaggio 19, Bajaj 18, Mahindra 13, Atul 8, TVS 8 · 4W Mahindra 50, Tata 50, Maruti Suzuki 41, Hyundai 27, Toyota 23.

Pass 1 (2026-12-01) had 914 models (2W 409, 3W 62, 4W 443); see § Research pass 2 for what changed.

Fields per model: make, model, type (2W/3W/4W), body (`VEHICLE_BODIES`), fuels (petrol, diesel, cng_lpg, hybrid,
electric), first and last year, `yearsApprox`, `discontinued`, `popular`, search aliases (Hinglish, misspellings,
Devanagari spellings people type: "splender", "स्प्लेंडर", "toto", "chhota hathi"), `nameHi` only where the brand itself
uses a Devanagari name (brand and model names stay Latin on `/hi`, hard rule 10), and `sources`. Variants are not
seeded (optional; the `vehicle_variants` table stays for fitment).

## Files

- `packages/db/seed/vehicle-catalogue-src/2w-3w.json`, `4w.json` — the two research passes (2W/3W and 4W).
- `packages/db/seed/vehicle-catalogue-src/extra.json` — the lead's corrections: missing three-wheelers, one wrong
  row dropped (Mahindra Jeeto is a four-wheel mini truck, not a 3W); since pass 2 also the `W-…` / `O-…` source list.
  Pass-2 corrections and additions were made in place in `2w-3w.json` and `4w.json`.
- `packages/db/seed/vehicle-catalogue.json` (+ `.csv`) — the built, checked catalogue the seed reads. Rebuild with
  `pnpm --filter @mechdost/db catalogue:vehicles:build` after editing a research file; the build refuses an unknown
  body or fuel, a body that does not fit the type, years out of order, `discontinued` without a last year, an unlisted
  source and a duplicate.
- Seed: `pnpm db:seed:vehicles [--dry-run] [--update]` — add-only; `--update` refreshes rows no admin has edited.

## Sources

Only public, legally usable sources were read, politely (a handful of pages, no crawling). Aggregators whose terms
forbid copying (CarDekho, CarWale, BikeDekho, BikeWale, ZigWheels, AutoX, V3Cars, 91wheels, Droom, OLX, Team-BHP)
were **not** fetched and nothing was copied from them. Wikipedia text is CC BY-SA 4.0; only facts (names, years) are
used, attributed here.

| Id  | Source                                       | URL                                                 | Licence             | Used for                                                       |
| --- | -------------------------------------------- | --------------------------------------------------- | ------------------- | -------------------------------------------------------------- |
| S1  | Hero MotoCorp motorcycles and scooters range | https://www.heromotocorp.com/en-in/motorcycles.html | facts (model names) | current Hero model names                                       |
| S2  | Royal Enfield motorcycles                    | https://www.royalenfield.com/in/en/motorcycles/     | facts (model names) | current RE model names                                         |
| S3  | TVS Motor range                              | https://www.tvsmotor.com/                           | facts (model names) | current TVS 2W, EV and King 3W names                           |
| S4  | Bajaj Auto range                             | https://www.bajajauto.com/                          | facts (model names) | current Bajaj motorcycle and 3W names                          |
| S5  | Honda Activa (Wikipedia)                     | https://en.wikipedia.org/wiki/Honda_Activa          | CC BY-SA 4.0        | Activa generation years                                        |
| S6  | Bajaj Auto (Wikipedia)                       | https://en.wikipedia.org/wiki/Bajaj_Auto            | CC BY-SA 4.0        | Bajaj historic model names                                     |
| C1  | Maruti Suzuki Arena model range              | https://www.marutisuzuki.com/                       | facts               | current Arena model names                                      |
| C2  | Tata Motors (Wikipedia)                      | https://en.wikipedia.org/wiki/Tata_Motors           | CC BY-SA 4.0        | Tata passenger and commercial model names, Ace and Xenon years |
| E1  | Auto rickshaw (Wikipedia)                    | https://en.wikipedia.org/wiki/Auto_rickshaw         | CC BY-SA 4.0        | three-wheeler makes in India                                   |
| E2  | Electric rickshaw (Wikipedia)                | https://en.wikipedia.org/wiki/Electric_rickshaw     | CC BY-SA 4.0        | e-rickshaw segment and makers                                  |
| K   | Builder knowledge, cross-checked             | —                                                   | n/a                 | everything not covered above; years flagged approximate        |

Not reachable or not useful: `en.wikipedia.org/wiki/List_of_Maruti_Suzuki_vehicles` and "List of motorcycles of Hero
MotoCorp" return 404; the TVS Wikipedia page gave no usable years. Suzuki, Yamaha, Ola, Ather, Piaggio, Mahindra,
Hyundai, Kia, Toyota and Honda Cars pages were not fetched in this pass (time box).

## Research pass 2 (2026-12-02, founder: "you can go ahead with the vehicle list check", Q-VEH-1)

**Method.** Each maker's official model-range page (current names), the maker's press releases for dated launches, and
Wikipedia company articles with current/former model tables (names and introduction / discontinuation years; CC BY-SA
4.0, facts only, attributed below) were fetched once each, politely; aggregators were not fetched (the same list as
pass 1, plus 91trucks, TractorJunction, CMV360 and trucks.cardekho, which were the only hits for YC Electric and were
not used). Every change is in the research files (`2w-3w.json`, `4w.json`, `extra.json` for the new source ids) and
in four commits on `data/vehicle-catalogue-pass2`, one per make group. Rules applied:

- **What a source id on a row means.** A cited source confirms the model was sold in India under that name and its
  current / discontinued status. Years are confirmed by the source only where it gives them (the Wikipedia tables for
  Maruti, Tata, Mahindra, Hyundai, Toyota, Kia, Honda Cars, Nissan, Ford, Chevrolet, Stellantis; the Bajaj GoGo / WEGO
  and Mahindra XUV 7XO press releases); those rows have `yearsApprox: false`. Elsewhere the years stay from knowledge
  and keep the "~" flag when unsure. `K` was replaced by a source only when the source's years (if it gives any) agree
  with the row; where they conflict (Lexus: the Toyota Kirloskar article says ES/RX/LX 2015, Lexus India opened in 2017) the row stays `K` with approximate years.
- **Generations stay one model** unless the parts differ; a different car under an old name gets a year suffix
  ("Duster (2026)", like "Santro (2018)").
- **An EV is its own row** when the maker sells it as a separate model with different parts (Creta Electric, Nexon EV,
  Sierra EV, Carens Clavis EV, Syros EV, XUV 3XO EV, Ace EV); the petrol / diesel row does not list `electric`.
- A model missing from the maker's current page is marked discontinued only when another source or a clear successor
  says so; otherwise it is left as it was and listed under "still uncertain".

**Result (pass 1 → pass 2).**

|                                       | Pass 1 | Pass 2 |
| ------------------------------------- | ------ | ------ |
| Models                                | 914    | 997    |
| Rows with at least one non-`K` source | 180    | 643    |
| — share                               | 19.7 % | 64.5 % |
| Rows with no `K` at all               | 0      | 615    |
| Rows resting on `K` only              | 734    | 354    |
| Rows with approximate years (`~`)     | 408    | 425    |

Per group (confirmed = `K` replaced by a source; corrected = body, fuels, years or status changed):

| Group                                                                                                 | Confirmed | Corrected | Added  | Removed |
| ----------------------------------------------------------------------------------------------------- | --------- | --------- | ------ | ------- |
| 2W majors: Hero (+ Hero Honda, Harley X440), Honda, TVS (+ King 3W), Bajaj (+ 3W), RE, Suzuki, Yamaha | 193       | 14        | 37     | 1       |
| 4W majors: Maruti, Tata, Mahindra (+ 3W), Hyundai, Toyota (+ Lexus), Kia                              | 164       | 65        | 15     | 1       |
| Three-wheelers and e-rickshaws                                                                        | 24        | 6         | 16     | 1       |
| The rest                                                                                              | 147       | 43        | 19     | 1       |
| **Total**                                                                                             | **528**   | **128**   | **87** | **4**   |

**Notable corrections.** Mahindra XUV700 ended 2026 (became XUV 7XO, press release); Tata Tigor ended 2026 (became
Aeris; fleet version Xpres); Maruti Ciaz ended 2025 and Ignis 2026; Hyundai Tucson ended 2025, Elantra 2022, Kona
Electric 2024, Sonata 2015, Ioniq 5 from 2023; Hero Passion Pro, Maestro Edge 125, Super Splendor (pre-XTEC) and
Mavrick 440 discontinued; Honda Livo is still sold, CB300R, CB Hornet 160R and CD 110 Dream are not; Yamaha Fazer,
Fascino 110 and Ray ZR 113 discontinued; Bajaj V15 ended ~2019; KTM Duke 200 and Kawasaki Ninja 300 are still sold;
Bajaj GoGo launched February 2025 (not 2023) with P5009 and P7012; Euler Storm is a four-wheel LCV (moved to 4W as
Storm T1500); Lohia Narain is an e-rickshaw, not cargo; Scooters India Vikram ended with the factory in 2022; Toyota
Land Cruiser Prado, Prius, Etios, Etios Cross and many Ford, Chevrolet, Tata and Mahindra end years fixed from the
Wikipedia tables.

**Removed (never sold in India under that name, or wrong type).** Toyota Alphard (not in Toyota India's range; the
Vellfire is), Jeep Renegade (never launched in India), Bajaj GoGo P5012 (GoGo launched P5009 and P7012 only), Euler
Storm EV as a 3W (it is a 4W). The seed never deletes, so these four rows stay in a seeded database until an admin sets
them inactive (`bajaj-gogo-p5012-3w`, `euler-storm-ev-3w`, `jeep-renegade-4w`, `toyota-alphard-4w`).

**Added (87).** 2024–2026 launches and common missing models, among them: Hero Destini 110, HF Deluxe Pro, Maestro /
Maestro Edge 110, Passion XPro, Karizma ZMR, Harley X440 T; Honda Dio 125, CB125 Hornet, NX200, CB350C, Cliq, CB Shine
SP; Bajaj Avenger Street 220, GoGo P7012, WEGO P50/P70/P90/C90, Riki P4005/C4005; Royal Enfield Bullet 650, Himalayan
750; Suzuki GSX-8R, V-Strom 800DE; Yamaha R15S, XSR 155, FZ Rave, FZ-S Fi Hybrid, Aerox E, EC-06; Maruti 1000; Tata
Aeris, Sierra EV, Spacio, Telcoline; Mahindra XUV 7XO, XUV 3XO EV, Veero, Marksman, Major, Voyager; Hyundai Bayon;
Toyota Urban Cruiser Ebella; Kia Syros EV, Carens Clavis EV; Piaggio Ape Auto+, NXT+, Metro, Auto Bada, Xtra Bada,
E-City Ultra / Maxx, E-Xtra Ultra; Atul Gem Cargo, Elite Cargo, Energie; Mayuri E-Cart Loader; Euler Turbo EV, Storm
T1500; Montra Super Cargo; Omega Seiki Stream; Honda ZR-V; Nissan Tekton, Gravite; Renault Duster (2026); Chevrolet
Optra SRV; Ola S1 Z, Roadster, Roadster Pro; Ather 450; KTM Duke 160, RC 160, 390 Enduro R; Kawasaki Versys 1100,
Z650RS, KLX230; Jawa Perak, 42 Bobber; Revolt RV1+, RV BlazeX.

**Still knowledge-only (354 rows) and why.**

- Maker site refused an automated fetch: Mercedes-Benz, Audi, Volvo, Aprilia, Ather (403), VinFast (403), BMW
  (timeout), Omega Seiki (DNS failure); the government FAME / PM E-DRIVE model list refused the connection. Luxury
  makes (Mercedes 21, BMW 18, Audi 15, Volvo 12, Land Rover 8, Jaguar 7, Porsche 6, Mini 5) were not checked.
- The page gave no years and no former models: Triumph (showcase lists part of the range), Kawasaki, KTM 125s,
  Harley-Davidson, Benelli, Keeway, Husqvarna, Hero Electric (Wikipedia redirects to Hero Cycles), Okinawa, Ampere,
  Pure EV, Bounce, BSA, Simple Dot One.
- Old discontinued models with no public range page: most Yamaha (RX 100, RD 350, FZ-16, R15 V1–V3 …), TVS (Champ,
  Max 100, Fiero, Centra …), Suzuki (Samurai, Shogun …), Bajaj (Discover, XCD, Pulsar AS), Royal Enfield (Thunderbird,
  Electra, Machismo, Taurus), Mahindra 2W, Fiat Palio / Uno / Siena, VW Polo / Vento / Jetta, Skoda Fabia / Laura /
  Yeti, Renault Captur / Fluence / Scala, Tata Sumo Victa / Indigo CS.
- MG Astor, Gloster and ZS EV: the MG Wikipedia article lists them as former, but its year columns are unclear, so
  their status was not changed.
- E-rickshaw small makers: YC Electric (only aggregators list it), Kinetic Green (site says "Coming soon").

**Still uncertain (check on the next pass or from "Vehicles people typed").** Bajaj GoGo P5009 / P7012 end year (2026
assumed: WEGO replaced GoGo on Bajaj's menu, no source says GoGo was retired); Royal Enfield Bullet 650 and Himalayan
750, Yamaha Aerox E and EC-06, KTM RC 160, Ola Roadster Pro, Nissan Tekton and Gravite, Honda ZR-V, Renault Duster
(2026), Hyundai Bayon (on the maker or Wikipedia list; launch year 2026 assumed); TVS Scooty Pep+ and Star City+, Bajaj
CT 100, Avenger Street 160, Pulsar N150 / N125, Yamaha FZ 25, MT-03, R3, Suzuki GSX-R1000R, Kawasaki Ninja 650 / Z650 /
Z400, KTM Duke 125 / RC 125, Piaggio Ape Mini and Ape E-City FX, Simple Dot One, VW Tiguan and T-Roc end years (not on
today's maker page; status kept or end year approximate); Mahindra XUV400 (Wikipedia says ended 2026, the maker still
lists it: kept current).

**Live database (lead runs it; this pass touched no database).** `pnpm db:seed:vehicles --dry-run --update`, then
without `--dry-run`. Against a database seeded from the pass-1 file and with no admin edits: **87 models added, 542
refreshed, 368 unchanged; makes 0 added, 0 refreshed**. These are upper bounds: rows an admin edited (`edited_at`
set) are skipped, and a model an admin already added from the typed queue conflicts and is skipped. Afterwards set the
four removed rows inactive in Admin → Catalogue → Vehicles.

### Sources added in pass 2

Manufacturer pages (facts: model names, current range): Honda 2W `honda2wheelersindia.com`, Suzuki 2W
`suzukimotorcycle.co.in`, Yamaha `yamaha-motor-india.com`, Bajaj GoGo and WEGO press releases (`bajajauto.com`), Tata
`tata.cars`, Mahindra `auto.mahindra.com` + `mahindraelectricsuv.com` + XUV 7XO press release, Hyundai
`hyundai.com/in/en`, Piaggio `piaggio-cv.co.in`, Atul `atulauto.co.in`, Lohia `lohiaauto.com`, Saera (Mayuri)
`saeraauto.com`, Euler `eulermotors.com`, Altigreen `altigreen.com`, Montra `montraelectric.com`, Renault
`renault.co.in`, Skoda `skoda-auto.co.in`, Volkswagen `volkswagen.co.in`, Isuzu `isuzu.in`, Ashok Leyland
`ashokleyland.com`, Ola `olaelectric.com`, KTM `ktm.com/en-in`, Kawasaki `kawasaki-india.com`, Triumph
`triumphmotorcycles.in`, Jawa Yezdi `jawayezdimotorcycles.com`, Revolt `revoltmotors.com`, Simple `simpleenergy.in`,
Vespa `vespaindia.com`. Pass-1 pages S1–S4 (Hero, Royal Enfield, TVS, Bajaj) and C1 (Maruti) were fetched again.

Wikipedia (CC BY-SA 4.0, facts only; attribution: the articles' contributors): Hero MotoCorp, Honda Motorcycle and
Scooter India, TVS Motor Company, Maruti Suzuki, Tata Motors Passenger Vehicles, Mahindra & Mahindra, Hyundai Motor
India, Toyota Kirloskar Motor, Kia India, Honda Cars India, Nissan Motor India, JSW MG Motor India, Ford India,
General Motors India, Fiat India Automobiles, Hindustan Motors, Premier Automobiles Limited, Force Motors, Stellantis
India, Ather Energy, Omega Seiki Mobility, Scooters India Limited. Each has an id (`W-…` / `O-…`) with its URL in the
`sources` list of the built catalogue.

## Quality — read before trusting a row

- **After pass 2, 354 of 997 rows cite only `K`** (see § Research pass 2 for which and why). Pass 1 note: **734 of 914
  rows cited only `K`** (builder knowledge). Names of current models are reliable; years of old,
  discontinued and luxury models are rough. 425 rows carry `yearsApprox: true`, and the picker shows them with "~".
- Pass 1's unsure recent launches are now confirmed by a maker page or Wikipedia: Tata Sierra (2025) and Harrier EV,
  Kia Syros and Carens Clavis, Mahindra XEV 9S, MG M9 / Majestor (2026), Maruti e Vitara, VW Tayron, Hyundai Creta
  Electric, Skoda Kylaq, TVS Orbiter, Ather Rizta. Still unconfirmed: BYD Sealion 7, VinFast VF 6 / VF 7 (sites
  refused the fetch), Hero Vida V1 Pro's last year.
- Three-wheelers and e-rickshaws remain the thinnest part (82 rows). The many small e-rickshaw makers are best grown
  from the "Vehicles people typed" queue: both passes dropped rows they could not vouch for rather than invent them.
- "Popular" was set by judgement for central India (266 rows); the admin can change it.
- Next pass (optional): the luxury makes and the 2W makes whose sites refused a fetch (list in § Research pass 2),
  then rebuild and run `--update` (admin edits are never overwritten).

## How the catalogue grows

Every form that takes a vehicle uses the picker; "Other / not in the list" lets a person type the make or model. The
typed text is stored on the request or vehicle as before (`vehicle_custom = true`) and counted, without any user id,
in `vehicle_custom_entries` (one row per normalised make + model + type). Admin → Catalogue → Vehicles → "Vehicles
people typed" lists them most-typed first; "Add to catalogue" creates the make (if new) and the model in one step.
