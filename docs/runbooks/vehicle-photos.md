# Runbook: My Garage vehicle photos (free-licensed, Wikimedia Commons)

Decisions 2026-12-02 (free licences only, never scraped) and 2026-12-08 (candidates + founder review, background
model pinned to `birefnet-general`). Research: `docs/research/garage-vehicle-imagery.md` § Free licensed photos.
Files: `packages/db/seed/vehicle-photos/manifest.json`, `packages/db/scripts/vehicle-photos/commons_probe.py`
(search + review sheet, standard library), `packages/db/scripts/vehicle-photos/process.py` (check, promote, process,
credits), `apps/web/src/content/vehicle-photos.ts` (which model shows which photo, light positions),
`apps/web/src/content/vehicle-photo-credits.json` (generated).

## Rules (never skip)

- Licences: CC0, Public domain, CC BY 2.0–4.0, CC BY-SA 2.0–4.0 only. No NC, ND, GFDL-only, fair use, files waiting for
  a Flickr/YouTube licence review, files in a deletion request, studio shots without camera data (possible press
  images), watermarks. Never CRED, CarDekho, CarWale, BikeWale, ZigWheels, OEM press kits (decision 2026-12-02).
- No AI-made or drawn look-alike of a specific model (Q-GAR-IMG-2).
- No person as the subject and no recognisable face; readable number plates are acceptable only if blurred
  (`plateBoxes`).
- Author, licence, licence URL and page URL come from the Commons API, never typed by hand.
- `process` (background removal) runs on a GitHub runner or a cloud box, **never the founder's PC** unless he says so (he did on 2026-12-08 and 2026-12-09: "u can run it on my machine mate"; lite model, 2 threads, one image at a time, venv and model deleted afterwards). Originals stay in
  a cache outside the repo. `check`, `promote`, `credits`, `commons_probe.py search/review` are light and may run
  locally.

## Status flow

`candidates[]` in the manifest: `candidate` → (founder ticks it on the review sheet) `approved` → `promote` moves it
to `photos[]` → `process` on the runner → lead's photo QA at 1280 px on dark and light → `credits` → mapping in
`content/vehicle-photos.ts` → ship. A `rejected` candidate stays listed (with `reviewNotes`) so nobody proposes it
again. Candidates never ship: the db test fails if a processed file exists for one.

## 1. Search (polite, resumable)

```
python packages/db/scripts/vehicle-photos/commons_probe.py search --state <dir outside repo>/probe.json \
    [--only slug,slug] [--types 2W,3W,4W] [--all-models] [--per-model 12] [--delay 1.2] [--search-delay 4]
python packages/db/scripts/vehicle-photos/commons_probe.py sheet --state <...>/probe.json --out <dir> [--only ...]
```

One request at a time; full-text search at most every 4 s (Commons answers HTTP 429 to faster search, with
Retry-After, which the script honours); generic User-Agent without personal data. Interrupt any time: a rerun skips
models already in the state file. Per model it looks at up to two matching categories (plus one level of
sub-categories such as "(second generation)") and one full-text file search, keeps files ≥ 1600 px wide, landscape,
with an allowed licence and an author, and drops files in review/deletion categories. `sheet` writes `probe.html`
with every kept file for choosing.

## 2. Choose candidates (human)

Per model pick at most one file: side or three-quarter view, whole vehicle in frame, plain background, the Indian
generation the catalogue years describe (write it in `generation`, for example "3rd gen (2019–)"). Add it to
`candidates[]` with `status: "candidate"`, all fields from the probe (title, fileUrl, pageUrl, thumbUrl, author,
uploader, licence, licenceUrl, width, height, restrictions), `type`, `modelName`, `priority` and `reviewNotes` (plate
visible, sold abroad, people at the edge, trademark/personality restrictions). Run
`python packages/db/scripts/vehicle-photos/process.py check`.

## 3. Founder review sheet

```
python packages/db/scripts/vehicle-photos/commons_probe.py review --out <dir outside repo>
```

`index.html` shows every candidate (Commons thumbnail, model, generation, licence, author, notes) with an Approve tick
and a "Copy approved list" button. The founder sends back the list.

## 4. Approve and promote

For each approved slug set `status: "approved"` and `approvedAt: "YYYY-MM-DD"` in the manifest; add `plateBoxes`
(fractions of the original, x0 y0 x1 y1) where a plate is readable and `crop` where needed. Then:

```
python packages/db/scripts/vehicle-photos/process.py promote --only slug,slug
```

`promote` refuses anything not approved, moves the entries to `photos[]` with the pipeline modification codes, and
removes their `gaps` rows.

## 5. Process on the runner, QA, credits

On a GitHub runner or cloud box (Python 3.11–3.13):

```
python -m venv .venv && .venv/bin/pip install -r packages/db/scripts/vehicle-photos/requirements.txt
.venv/bin/python packages/db/scripts/vehicle-photos/process.py process --cache /tmp/vehicle-originals --only slug,slug
```

Background removal: rembg 2.0.67 with **`birefnet-general`** (BiRefNet, MIT licence for code and weights; about 1 GB
ONNX downloaded once from the rembg release, md5 `7a35a0141cbbc80de11d9c9a28f52697`). The model is pinned in
`REMBG_MODEL`: never let it fall back to rembg's default `bria-rmbg` (non-commercial weights). On a machine with little
memory or bandwidth use `--model birefnet-general-lite` (also MIT, 224 MB; rembg looks for
`<U2NET_HOME>/birefnet-general-lite.onnx`, so a pre-downloaded `BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx`
must be renamed to that). Set `OMP_NUM_THREADS=2` to keep the machine usable. To compare before replacing anything,
write to a staging folder with `--out <dir>` and look at old and new side by side at 1280 px; a cut-out whose
bounding box moves more than about 0.5 % of the width needs its light positions in `content/vehicle-photos.ts`
re-checked. On 2026-12-08 21 of the 30 shipped photos were re-cut with the lite model on the founder's PC (his
one-time permission); the manifest's per-photo `cutout` field says which model made each file.

**Model download fallback (2026-12-09).** The rembg GitHub release asset can crawl on a slow line (about 12 kB/s on the
founder's PC: 5 hours for the lite file). The same MIT lite weights are on Hugging Face as
`onnx-community/BiRefNet_lite-ONNX` (`onnx/model.onnx`, 224,005,088 bytes, about 1 MB/s there). Download that file with
`curl -C -` into `<U2NET_HOME>/birefnet-general-lite.onnx` and run `process --model birefnet-general-lite`; rembg
finds it by name and skips its own download. Delete the model and the venv afterwards.

**Plates and people.** Before processing, look at every original (a contact sheet with a 10 % grid is enough) and set
`plateBoxes` for every readable plate, dealer placard or web address on the vehicle, and `interiorFill` for a
visible person in a window (the cut-out is filled dark there). Both are fractions of the original.

**Model years.** `content/vehicle-photos.ts` `years: [from, to|null]` limits a photo to the model years its body
matches (from the manifest `generation`). A vehicle with another year, or no year saved, keeps the drawing. A photo
whose body matches no year of the catalogue model (Activa 6G shown with a 5G body) is not mapped.

Check every output at 1280 px on dark and light backgrounds (fragments, cut-off parts, readable plates, people). Move
rejects to `gaps` with a reason code. Then `process.py credits`, add the model to `content/vehicle-photos.ts` (ground
line, lights, check points), run the db and web tests (`vehicle-photos-manifest.test.ts`, `vehicle-photos.test.ts`).

## Take a photo down

Move its entry to `gaps` (reason code), delete its four files in `apps/web/public/vehicles/`, run `credits`, remove the
mapping. Admin can switch all photos off at once (`garage.vehicle_photos_enabled`, spec 08).

## Log

- 2026-12-02: 30 photos shipped. 2026-12-08: 21 of them re-cut with BiRefNet lite; 38 candidates found.
- 2026-12-09: all 38 approved by the founder; 28 processed, checked and mapped (coverage 58 of 997 models, 54 of 266
  popular), 10 held back in `gaps` (helmet or tarp in the cut, grass in the wheels, neighbour vehicle fused, vehicle cut
  by the photo edge, towel over a wheel, Activa body-year mismatch). 17 are year-limited through `years`.
