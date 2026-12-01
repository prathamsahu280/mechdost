# Indian vehicle catalogue — sources, method and quality (2026-12-01)

Founder, 2026-12-01 (photo of the workshop form, "Make and model: e.g. Honda Activa 6G" as free text): "we need to have
the users select their vehicles you can try and get a list of vehicles used in India instead of just having the user
type it all so get that properly u can scrape from multiple websites and research etc and give an others option for the
ones we can't find so user can select others and then type it".

This closes pending decision #4 ("Vehicle master data source"): a **curated, sourced catalogue, admin-editable**, with
the typed "Other" entries feeding it. A licensed database or Vahan stays possible later (the `sources` field and the
`source` column take another origin without a schema change).

## What is in it (build of 2026-12-01)

| Type | Models | Makes | Notes                                                                                        |
| ---- | ------ | ----- | -------------------------------------------------------------------------------------------- |
| 2W   | 409    | 34    | motorcycles 283, scooters 116, mopeds 10; current + 2010 onwards + common older ones         |
| 3W   | 62     | 15    | passenger autos 28, cargo 26, e-rickshaws 8                                                  |
| 4W   | 443    | 36    | SUV 174, sedan 112, hatchback 74, MUV 37, pickup / mini truck 34, van 12                     |
| All  | 914    | 77    | 349 discontinued (with years), 265 marked popular (listed first), 408 with approximate years |

Largest makes: 2W TVS 44, Hero MotoCorp 41, Honda 41, Bajaj 38, Yamaha 34, Royal Enfield 25, Hero Honda 23 · 3W
Mahindra 13, Bajaj 12, Piaggio 11, TVS 8, Atul 5 · 4W Tata 47, Mahindra 44, Maruti Suzuki 40, Hyundai 26, Toyota 23.

Fields per model: make, model, type (2W/3W/4W), body (`VEHICLE_BODIES`), fuels (petrol, diesel, cng_lpg, hybrid,
electric), first and last year, `yearsApprox`, `discontinued`, `popular`, search aliases (Hinglish, misspellings,
Devanagari spellings people type: "splender", "स्प्लेंडर", "toto", "chhota hathi"), `nameHi` only where the brand itself
uses a Devanagari name (brand and model names stay Latin on `/hi`, hard rule 10), and `sources`. Variants are not
seeded (optional; the `vehicle_variants` table stays for fitment).

## Files

- `packages/db/seed/vehicle-catalogue-src/2w-3w.json`, `4w.json` — the two research passes (2W/3W and 4W).
- `packages/db/seed/vehicle-catalogue-src/extra.json` — the lead's corrections: missing three-wheelers, one wrong
  row dropped (Mahindra Jeeto is a four-wheel mini truck, not a 3W).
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

## Quality — read before trusting a row

- **734 of 914 rows cite only `K`** (builder knowledge). Names of current models are reliable; years of old,
  discontinued and luxury models are rough. 408 rows carry `yearsApprox: true`, and the picker shows them with "~".
- Recent launches that may be wrong on the start year or on whether they launched at all: Tata Sierra (2025), Harrier
  EV, Kia Syros and Carens Clavis, Mahindra XEV 9S, MG M9 / Majestor, Maruti e Vitara, BYD Sealion 7, VinFast VF 6 /
  VF 7, VW Tayron, Hyundai Creta Electric, Skoda Kylaq, TVS Orbiter, Ather Rizta; Hero Vida V1 Pro's last year is a
  guess.
- Three-wheelers and e-rickshaws are the thinnest part (62 rows). The many small e-rickshaw makers are best grown from
  the "Vehicles people typed" queue: the first research pass dropped rows it could not vouch for rather than invent
  them.
- "Popular" was set by judgement for central India (265 rows); the admin can change it.
- Next pass (queued, Q in `docs/questions-for-user.md`): fetch the remaining manufacturer range pages, check every
  `K`-only current model against its maker's page, then rebuild with `--update` (admin edits are never overwritten).

## How the catalogue grows

Every form that takes a vehicle uses the picker; "Other / not in the list" lets a person type the make or model. The
typed text is stored on the request or vehicle as before (`vehicle_custom = true`) and counted, without any user id,
in `vehicle_custom_entries` (one row per normalised make + model + type). Admin → Catalogue → Vehicles → "Vehicles
people typed" lists them most-typed first; "Add to catalogue" creates the make (if new) and the model in one step.
