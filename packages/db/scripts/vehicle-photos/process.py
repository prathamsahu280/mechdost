"""MechDost vehicle photo pipeline (My Garage, decision 2026-12-02).

Turns the free-licensed photos listed in packages/db/seed/vehicle-photos/manifest.json into the MechDost studio look:
background removed (rembg, model pinned to birefnet-general: MIT weights), number plates blurred (boxes from the
manifest), trimmed, centred on a transparent canvas with a soft ground shadow, exported as WebP + AVIF at 640 and
1280 px wide to
apps/web/public/vehicles/<slug>-<width>.<ext>. Originals are cached OUTSIDE the repo (--cache) and never committed.

Run on a cloud/CI box (not the founder's PC; one exception, the founder's 2026-12-08 BiRefNet re-run, see decisions):
    python -m venv .venv && .venv/bin/pip install -r packages/db/scripts/vehicle-photos/requirements.txt
    .venv/bin/python packages/db/scripts/vehicle-photos/process.py check
    .venv/bin/python packages/db/scripts/vehicle-photos/process.py process --cache /tmp/vehicle-originals \
        [--only slug,slug]
    .venv/bin/python packages/db/scripts/vehicle-photos/process.py credits
    python packages/db/scripts/vehicle-photos/process.py promote --only slug,slug   # approved candidates -> photos

`check`, `credits` and `promote` need only the standard library; `process` needs requirements.txt.
New photos arrive as manifest `candidates` (status candidate -> approved by the founder on the review sheet, see
commons_probe.py `review`); `promote` moves approved ones into `photos` (and drops their `gaps` row) so `process`
picks them up. The background-removal model is pinned: rembg's own default changed to bria-rmbg, whose weights are
non-commercial; birefnet-general (ZhengPeng7/BiRefNet) is MIT.
Every manifest entry must stay on its licence: CC BY-SA sources produce CC BY-SA outputs (same version), recorded in
the credits file together with the modification codes below.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MANIFEST = ROOT / "packages/db/seed/vehicle-photos/manifest.json"
CATALOGUE = ROOT / "packages/db/seed/vehicle-catalogue.json"
OUT_DIR = ROOT / "apps/web/public/vehicles"
CREDITS = ROOT / "apps/web/src/content/vehicle-photo-credits.json"

USER_AGENT = "MechDostAssetBot/1.0 (licensed asset pipeline)"
WIDTHS = (640, 1280)
THUMB_WIDTH = 160  # add-flow thumbnails (WebP only)
CANVAS_RATIO = 0.625  # height / width (16:10)
PAD = 0.06  # empty margin around the vehicle, fraction of the canvas width
SOURCE_WIDTH = 2560  # Commons thumbnail width fetched (a standard thumbnail step; enough for the 1280 output)
THUMB_STEPS = (2560, 1920, 1280)  # standard Wikimedia thumbnail widths, largest below the original first
MIN_CUT_WIDTH = 800  # a narrower cut-out would be upscaled too far for the 1280 output
# Pinned on purpose (decision 2026-12-08): MIT weights. Never fall back to rembg's default (bria-rmbg, non-commercial).
REMBG_MODEL = "birefnet-general"
# The only models --model accepts: BiRefNet (ZhengPeng7, MIT). The lite one (~224 MB instead of ~1 GB, swin-tiny
# backbone) is for machines with little memory or bandwidth (founder's PC re-run, 2026-12-08).
ALLOWED_MODELS = {"birefnet-general", "birefnet-general-lite"}
CANDIDATE_STATUSES = {"candidate", "approved", "rejected"}
CANDIDATE_KEYS = ("slug", "status", "generation", "title", "fileUrl", "pageUrl", "thumbUrl", "author", "licence",
                  "licenceUrl", "source", "width", "height")

ALLOWED_LICENCES = {"CC0 1.0", "Public domain", "CC BY 2.0", "CC BY 3.0", "CC BY 4.0", "CC BY-SA 2.0",
                    "CC BY-SA 2.5", "CC BY-SA 3.0", "CC BY-SA 4.0", "Unsplash", "Pexels", "Pixabay"}
# Modification codes (stable, language-free; the app translates them):
MODS = {
    "bg_removed": "background removed",
    "plate_blurred": "number plate blurred",
    "cropped": "cropped",
    "resized": "resized",
    "shadow_added": "ground shadow added",
    "recentred": "centred on a transparent canvas",
    "flipped": "mirrored horizontally",
}
PIPELINE_MODS = ["bg_removed", "cropped", "recentred", "resized", "shadow_added"]


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def output_licence(entry: dict) -> str:
    """An edited CC BY-SA photo is an adaptation and stays CC BY-SA (same version); CC BY/CC0/PD/stock stay as given."""
    return entry["licence"]


def check() -> int:
    manifest = load_json(MANIFEST)
    slugs = {m["slug"] for m in load_json(CATALOGUE)["models"]}
    errors: list[str] = []
    seen: set[str] = set()
    for e in manifest["photos"]:
        s = e.get("slug", "?")
        if s in seen:
            errors.append(f"{s}: duplicate slug")
        seen.add(s)
        if not e.get("generic") and s not in slugs:
            errors.append(f"{s}: not in vehicle-catalogue.json")
        if e.get("generic") and not s.startswith("generic-"):
            errors.append(f"{s}: generic entries use the generic- prefix")
        for k in ("fileUrl", "pageUrl", "author", "licence", "licenceUrl", "source", "modifications"):
            if not e.get(k):
                errors.append(f"{s}: missing {k}")
        if e.get("licence") not in ALLOWED_LICENCES:
            errors.append(f"{s}: licence {e.get('licence')!r} not allowed")
        for m in e.get("modifications", []):
            if m not in MODS:
                errors.append(f"{s}: unknown modification code {m}")
        if e.get("plateBoxes") and "plate_blurred" not in e.get("modifications", []):
            errors.append(f"{s}: plateBoxes without plate_blurred")
    photo_slugs = {e.get("slug") for e in manifest["photos"]}
    cand_seen: set[str] = set()
    for c in manifest.get("candidates", []):
        s = c.get("slug", "?")
        if s in cand_seen:
            errors.append(f"{s}: duplicate candidate")
        cand_seen.add(s)
        if s not in slugs:
            errors.append(f"{s}: candidate not in vehicle-catalogue.json")
        if s in photo_slugs:
            errors.append(f"{s}: candidate for a model that already has a photo")
        for k in CANDIDATE_KEYS:
            if not c.get(k):
                errors.append(f"{s}: candidate missing {k}")
        if c.get("status") not in CANDIDATE_STATUSES:
            errors.append(f"{s}: candidate status {c.get('status')!r}")
        if c.get("licence") not in ALLOWED_LICENCES:
            errors.append(f"{s}: candidate licence {c.get('licence')!r} not allowed")
        if not str(c.get("pageUrl", "")).startswith("https://commons.wikimedia.org/wiki/File:"):
            errors.append(f"{s}: candidate pageUrl is not a Commons file page")
    print(f"{len(manifest['photos'])} photos, {len(manifest.get('candidates', []))} candidates, "
          f"{len(errors)} problems")
    for err in errors:
        print("  " + err)
    return 1 if errors else 0


def credits() -> int:
    manifest = load_json(MANIFEST)
    rows = []
    for e in sorted(manifest["photos"], key=lambda x: x["slug"]):
        rows.append({
            "slug": e["slug"],
            "author": e["author"],
            "licence": output_licence(e),
            "licenceUrl": e["licenceUrl"],
            "source": e["source"],
            "pageUrl": e["pageUrl"],
            "modifications": e["modifications"],
            "files": [f"/vehicles/{e['slug']}-{w}.{ext}" for w in WIDTHS for ext in ("avif", "webp")],
        })
    doc = {
        "version": manifest["version"],
        "generatedFrom": "packages/db/seed/vehicle-photos/manifest.json",
        "modificationCodes": list(MODS.keys()),
        "photos": rows,
    }
    CREDITS.parent.mkdir(parents=True, exist_ok=True)
    CREDITS.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {CREDITS.relative_to(ROOT)} ({len(rows)} photos)")
    return 0


def promote(only: set[str]) -> int:
    """Move APPROVED candidates into `photos` (pipeline modification codes set, plate boxes and crop kept) and drop
    their `gaps` row. Candidates that are not approved are refused, so nothing unreviewed can reach `process`."""
    manifest = load_json(MANIFEST)
    cands = manifest.get("candidates", [])
    picked = [c for c in cands if c["slug"] in only]
    missing = only - {c["slug"] for c in picked}
    not_ok = [c["slug"] for c in picked if c.get("status") != "approved"]
    if missing or not_ok or not only:
        print(f"refused: unknown {sorted(missing)}, not approved {not_ok}")
        return 1
    for c in picked:
        entry = {k: c[k] for k in ("slug", "source", "title", "fileUrl", "pageUrl", "author", "uploader", "licence",
                                   "licenceUrl", "width", "height") if k in c}
        entry["restrictions"] = c.get("restrictions")
        entry["flags"] = list(c.get("flags", []))
        entry["note"] = f"Generation: {c.get('generation', '')}. Approved by the founder {c.get('approvedAt', '')}."
        mods = list(PIPELINE_MODS)
        if c.get("plateBoxes"):
            entry["plateBoxes"] = c["plateBoxes"]
            mods.insert(1, "plate_blurred")
        if c.get("crop"):
            entry["crop"] = c["crop"]
        entry["modifications"] = mods
        manifest["photos"].append(entry)
    manifest["candidates"] = [c for c in cands if c["slug"] not in only]
    manifest["gaps"] = [g for g in manifest["gaps"] if g["slug"] not in only]
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"promoted {len(picked)}: add plate boxes where flagged, run `process --only {','.join(sorted(only))}` "
          "on the runner, review the outputs, then `credits`")
    return 0


def fetch(url: str, dest: Path) -> Path:
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                dest.write_bytes(r.read())
            return dest
        except Exception as exc:  # noqa: BLE001 - retried, then raised
            if attempt == 4:
                raise
            print(f"  retry {url}: {exc}")
            time.sleep(20 * (attempt + 1))
    return dest


def commons_thumb(title: str, width: int) -> str:
    """Ask the Commons API for a thumbnail URL (hand-built thumb URLs with non-standard widths answer HTTP 400)."""
    q = urllib.parse.urlencode({"action": "query", "format": "json", "titles": title, "prop": "imageinfo",
                                "iiprop": "url", "iiurlwidth": width})
    req = urllib.request.Request(f"https://commons.wikimedia.org/w/api.php?{q}", headers={"User-Agent": USER_AGENT})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = json.loads(r.read())
            break
        except Exception:  # noqa: BLE001 - retried, then raised
            if attempt == 4:
                raise
            time.sleep(20 * (attempt + 1))
    page = next(iter(data["query"]["pages"].values()))
    return page["imageinfo"][0]["thumburl"].split("?")[0]


def process(cache: Path, only: set[str] | None, model: str = REMBG_MODEL, out_dir: Path = OUT_DIR) -> int:
    from PIL import Image, ImageDraw, ImageFilter  # noqa: PLC0415 - heavy deps only for this command
    try:
        import pillow_avif  # noqa: F401, PLC0415 - registers AVIF on older Pillow
    except ImportError:
        pass
    import numpy as np  # noqa: PLC0415
    from rembg import new_session, remove  # noqa: PLC0415
    from scipy import ndimage  # noqa: PLC0415

    if model not in ALLOWED_MODELS:
        raise SystemExit(f"model {model!r} is not an allowed MIT BiRefNet model: {sorted(ALLOWED_MODELS)}")
    session = new_session(model)
    print(f"background model: {model}")
    cache.mkdir(parents=True, exist_ok=True)
    out_dir.mkdir(parents=True, exist_ok=True)
    manifest = load_json(MANIFEST)
    sheet: list[tuple[str, "Image.Image"]] = []
    failures = 0
    for e in manifest["photos"]:
        slug = e["slug"]
        if only and slug not in only:
            continue
        print(slug)
        try:
            # Wikimedia throttles original files (HTTP 429): always fetch a thumbnail at a standard step, slowly.
            src_w = e.get("width", SOURCE_WIDTH)
            src = cache / f"{slug}-{hashlib.sha1(e['fileUrl'].encode()).hexdigest()[:10]}.src"
            if not src.exists():
                step = next((s for s in THUMB_STEPS if s < src_w), THUMB_STEPS[-1])
                url = commons_thumb(e["title"], step) if e.get("title") else e["fileUrl"]
                time.sleep(2)
            else:
                url = ""
            raw = fetch(url, src)
            img = Image.open(io.BytesIO(raw.read_bytes())).convert("RGB")
            w, h = img.size
            # 1. number plates: strong blur inside each box (fractions of the ORIGINAL photo, x0, y0, x1, y1)
            for bx in e.get("plateBoxes", []):
                x0, y0, x1, y1 = (int(bx[0] * w), int(bx[1] * h), int(bx[2] * w), int(bx[3] * h))
                region = img.crop((x0, y0, x1, y1)).filter(ImageFilter.GaussianBlur(max(8, (x1 - x0) // 4)))
                img.paste(region, (x0, y0))
            # 2. optional crop (fractions of the original) to drop other vehicles or people at the edges
            if e.get("crop"):
                x0, y0, x1, y1 = e["crop"]
                img = img.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h)))
            if e.get("flip"):
                img = img.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            # 3. background removal
            cut = remove(img, session=session, post_process_mask=True)
            # 3a. drop detached fragments (background bits rembg kept): keep connected parts of the mask that are
            #     at least 3 % of the largest part
            alpha = np.array(cut.getchannel("A"))
            labels, n = ndimage.label(alpha > 24)
            if n > 1:
                sizes = ndimage.sum(np.ones_like(alpha), labels, index=range(1, n + 1))
                keep = {i + 1 for i, sz in enumerate(sizes) if sz >= 0.03 * max(sizes)}
                alpha[~np.isin(labels, list(keep))] = 0
                cut.putalpha(Image.fromarray(alpha))
            # 3b. optional interior fill (fractions of the cropped photo): see-through cabins full of clutter get a
            #     neutral dark fill where the cut-out is opaque
            rgba = np.array(cut)
            ch_, cw_ = rgba.shape[:2]
            for bx in e.get("interiorFill", []):
                x0, y0, x1, y1 = (int(bx[0] * cw_), int(bx[1] * ch_), int(bx[2] * cw_), int(bx[3] * ch_))
                region = rgba[y0:y1, x0:x1]
                mask = region[..., 3] > 0
                region[mask, :3] = (38, 42, 48)
                region[mask, 3] = 255
            if e.get("interiorFill"):
                cut = Image.fromarray(rgba)
            bbox = cut.getchannel("A").point(lambda a: 255 if a > 24 else 0).getbbox()
            if not bbox:
                raise RuntimeError("empty cut-out")
            cut = cut.crop(bbox)
            print(f"  cut-out {cut.width}x{cut.height} px")
            if cut.width < MIN_CUT_WIDTH:
                raise RuntimeError(f"cut-out only {cut.width} px wide (< {MIN_CUT_WIDTH}); would be upscaled")
            # 4. studio canvas: vehicle centred, standing on a ground line, soft elliptical shadow
            W = max(WIDTHS)
            H = int(W * CANVAS_RATIO)
            pad = int(W * PAD)
            scale = min((W - 2 * pad) / cut.width, (H - 2 * pad) / cut.height)
            vw, vh = max(1, int(cut.width * scale)), max(1, int(cut.height * scale))
            cut = cut.resize((vw, vh), Image.Resampling.LANCZOS)
            canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            ground = H - pad
            shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            sw, sh = int(vw * 0.92), max(6, int(vh * 0.08))
            ImageDraw.Draw(shadow).ellipse(
                ((W - sw) // 2, ground - sh // 2, (W + sw) // 2, ground + sh // 2), fill=(0, 0, 0, 90))
            shadow = shadow.filter(ImageFilter.GaussianBlur(sh * 0.6))
            canvas.alpha_composite(shadow)
            canvas.alpha_composite(cut, ((W - vw) // 2, ground - vh))
            for width in WIDTHS:
                out = canvas if width == W else canvas.resize((width, int(width * CANVAS_RATIO)),
                                                              Image.Resampling.LANCZOS)
                out.save(out_dir / f"{slug}-{width}.webp", "WEBP", quality=80, method=6)
                out.save(out_dir / f"{slug}-{width}.avif", "AVIF", quality=55)
            # 160 px thumbnail for the "Add vehicle" search rows and tiles (founder 2026-12-08); WebP only (~5 KB).
            canvas.resize((THUMB_WIDTH, int(THUMB_WIDTH * CANVAS_RATIO)), Image.Resampling.LANCZOS).save(
                out_dir / f"{slug}-{THUMB_WIDTH}.webp", "WEBP", quality=78, method=6)
            sheet.append((slug, canvas.resize((480, 300), Image.Resampling.LANCZOS)))
        except Exception as exc:  # noqa: BLE001 - one bad photo must not stop the batch
            failures += 1
            print(f"  FAILED {slug}: {exc}")
    if sheet:
        cols = 4
        rows = (len(sheet) + cols - 1) // cols
        cs = Image.new("RGB", (cols * 480, rows * 320), (236, 239, 243))
        d = ImageDraw.Draw(cs)
        for i, (slug, im) in enumerate(sheet):
            x, y = (i % cols) * 480, (i // cols) * 320
            cs.paste(im, (x, y), im)
            d.text((x + 6, y + 302), slug, fill=(16, 31, 52))
        cs.save(cache / "contact-sheet.jpg", quality=85)
        print(f"contact sheet: {cache / 'contact-sheet.jpg'}")
    print(f"done, {failures} failed")
    return 1 if failures else 0


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("check")
    sub.add_parser("credits")
    pr = sub.add_parser("promote")
    pr.add_argument("--only", required=True, help="comma-separated slugs of approved candidates")
    p = sub.add_parser("process")
    p.add_argument("--cache", type=Path, required=True, help="directory for originals, outside the repo")
    p.add_argument("--only", default="", help="comma-separated slugs")
    p.add_argument("--model", default=REMBG_MODEL, choices=sorted(ALLOWED_MODELS),
                   help="BiRefNet variant (both MIT); default birefnet-general")
    p.add_argument("--out", type=Path, default=OUT_DIR,
                   help="output folder (default apps/web/public/vehicles); a staging folder for before/after checks")
    a = ap.parse_args()
    if a.cmd == "check":
        return check()
    if a.cmd == "credits":
        return credits()
    if a.cmd == "promote":
        return promote({x for x in a.only.split(",") if x})
    cache = a.cache.resolve()
    if ROOT in cache.parents or cache == ROOT:
        print("--cache must be outside the repository (originals are never committed)")
        return 2
    return process(cache, {s for s in a.only.split(",") if s} or None, a.model, a.out.resolve())


if __name__ == "__main__":
    sys.exit(main())
