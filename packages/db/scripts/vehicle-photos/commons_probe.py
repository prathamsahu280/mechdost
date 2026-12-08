"""Find free-licensed Wikimedia Commons photos for catalogue models that have no photo yet (My Garage, 2026-12-08).

Standard library only. Resumable and polite: one API request at a time, at least --delay seconds apart (default
1.2 s; full-text searches --search-delay, default 4 s, because Commons throttles them per client), `maxlag=5`,
HTTP 429/503 answered with Retry-After (or a growing pause), an API error body retried (never read as "no photos"),
and a generic User-Agent that names the tool, not a person. Progress is kept in a state file OUTSIDE the repo
(--state); a rerun skips models already probed, so an interrupted run just continues.

    python packages/db/scripts/vehicle-photos/commons_probe.py search --state <dir outside repo>/probe.json \
        [--only slug,slug] [--types 2W,3W,4W] [--all-models] [--redo-empty] [--per-model 12] [--delay 1.2]
    python packages/db/scripts/vehicle-photos/commons_probe.py sheet --state <...>/probe.json --out <dir> [--only ...]
    python packages/db/scripts/vehicle-photos/commons_probe.py verify      # licence provenance of every candidate
    python packages/db/scripts/vehicle-photos/commons_probe.py review --out <dir>   # manifest candidates -> HTML

`search` stores, per model, up to --per-model files whose licence is allowed (CC0, Public domain, CC BY, CC BY-SA)
with author, licence, licence URL, size, Commons categories, upload date and a 330 px thumbnail URL. NC/ND, "all
rights reserved", fair use and files waiting for a Flickr/YouTube licence review are dropped. Choosing a photo is a
human step: the chosen files go into manifest.json `candidates` with `status: "candidate"` and the founder approves
them on the review sheet (`review`). Only `process.py promote` moves an approved candidate into `photos`.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
MANIFEST = ROOT / "packages/db/seed/vehicle-photos/manifest.json"
CATALOGUE = ROOT / "packages/db/seed/vehicle-catalogue.json"
API = "https://commons.wikimedia.org/w/api.php"
USER_AGENT = "MechDostAssetBot/1.0 (licensed asset pipeline; low-rate Commons search)"
THUMB_WIDTH = 330  # a standard Wikimedia thumbnail step (cached by the CDN)
MIN_WIDTH = 1600  # smaller originals give a cut-out under process.py's 800 px floor after cropping

ALLOWED = {
    "cc0": "CC0 1.0", "cc0 1.0": "CC0 1.0", "public domain": "Public domain", "pd": "Public domain",
    "cc by 2.0": "CC BY 2.0", "cc by 3.0": "CC BY 3.0", "cc by 4.0": "CC BY 4.0",
    "cc by-sa 2.0": "CC BY-SA 2.0", "cc by-sa 2.5": "CC BY-SA 2.5", "cc by-sa 3.0": "CC BY-SA 3.0",
    "cc by-sa 4.0": "CC BY-SA 4.0",
}
LICENCE_URLS = {
    "CC0 1.0": "https://creativecommons.org/publicdomain/zero/1.0",
    "Public domain": "https://commons.wikimedia.org/wiki/Commons:Public_domain",
    "CC BY 2.0": "https://creativecommons.org/licenses/by/2.0",
    "CC BY 3.0": "https://creativecommons.org/licenses/by/3.0",
    "CC BY 4.0": "https://creativecommons.org/licenses/by/4.0",
    "CC BY-SA 2.0": "https://creativecommons.org/licenses/by-sa/2.0",
    "CC BY-SA 2.5": "https://creativecommons.org/licenses/by-sa/2.5",
    "CC BY-SA 3.0": "https://creativecommons.org/licenses/by-sa/3.0",
    "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0",
}
# Categories that mean the licence is not settled yet (Flickr / YouTube / other review pending) or is doubtful.
DOUBT = re.compile(r"(review needed|license review|flickr review|unreviewed|copyright violation|deletion|"
                   r"no permission|no source|no license|fair use|non-free|watermark)", re.I)
VIEW_BAD = re.compile(r"interior|dashboard|cockpit|engine|badge|emblem|logo|boot|trunk|\brear\b|\(rear\)|"
                      r"back view|rear view|\bheck\b|tył|wnętrze|innen|cluster|instrument|detail|close-?up|"
                      r"accident|crash", re.I)
VIEW_GOOD = re.compile(r"side|profile|front|three.quarter|\b3/4\b|left|right|przód|seitenansicht", re.I)
# Make names as Commons titles usually spell them.
MAKE_ALIASES = {
    "Hero MotoCorp": ["Hero"], "Maruti Suzuki": ["Maruti Suzuki", "Maruti", "Suzuki"], "Ola Electric": ["Ola"],
    "Hindustan Motors": ["Hindustan"], "Scooters India": ["Scooters India", ""], "Mercedes-Benz": ["Mercedes-Benz"],
}


socket.setdefaulttimeout(40)  # no request may hang a long unattended run


class Commons:
    def __init__(self, delay: float, search_delay: float) -> None:
        self.delay = delay
        self.search_delay = search_delay  # full-text search is throttled per client (HTTP 429): slower still
        self.last = 0.0
        self.requests = 0
        self.throttled = 0

    @staticmethod
    def _wait(why: str, seconds: float) -> None:
        print(f"  waiting {seconds:.0f} s ({why})", flush=True)
        time.sleep(seconds)

    def get(self, params: dict) -> dict:
        params = {**params, "format": "json", "formatversion": "2", "maxlag": "5"}
        url = f"{API}?{urllib.parse.urlencode(params)}"
        pause = 5.0
        gap = self.search_delay if params.get("list") == "search" else self.delay
        for _attempt in range(8):
            wait = self.last + gap - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self.last = time.monotonic()
            self.requests += 1
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept-Encoding": "identity"})
            try:
                with urllib.request.urlopen(req, timeout=40) as r:
                    data = json.loads(r.read())
                if "error" in data:
                    # maxlag, ratelimited, internal_api_error...: an empty answer must never pass as "no photos"
                    self.throttled += 1
                    self._wait(f"API error {data['error'].get('code')}", pause)
                    pause = min(pause * 2, 60.0)
                    continue
                return data
            except urllib.error.HTTPError as exc:
                if exc.code in (429, 503):
                    self.throttled += 1
                    retry = exc.headers.get("Retry-After")
                    self._wait(f"HTTP {exc.code}", float(retry) if retry and retry.isdigit() else pause)
                    pause = min(pause * 2, 60.0)
                    continue
                raise
            except (urllib.error.URLError, TimeoutError, ValueError) as exc:  # ValueError: not JSON
                self.throttled += 1
                self._wait(f"network {exc}", pause)
                pause = min(pause * 2, 60.0)
        raise RuntimeError(f"Commons API kept failing: {params.get('list') or params.get('prop')}")


def compact(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def strip_html(text: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", text or "")).strip()


def normalise_licence(short: str) -> str | None:
    s = (short or "").strip().lower().replace("_", " ")
    s = re.sub(r"\s+", " ", s)
    if s.startswith("public domain") or s in ("pd", "pd-self", "pd-user", "pd-author"):
        return "Public domain"
    return ALLOWED.get(s)


def queries_for(model: dict) -> list[str]:
    makes = MAKE_ALIASES.get(model["make"], [model["make"]])
    out = []
    for mk in makes[:2]:
        q = f"{mk} {model['name']}".strip()
        if q not in out:
            out.append(q)
    return out


def base_name(model: dict) -> str:
    """Model name without number / trim tokens ("Platina 100" -> "Platina", "Activa 6G" -> "Activa")."""
    words = [w for w in model["name"].split() if not re.search(r"\d", w)]
    return " ".join(words)


def name_matches(model: dict, text: str) -> bool:
    """The model's own name (spaces and punctuation ignored) must appear in the title or a category. Aliases count
    only when they contain the base name (so "auto rickshaw" or "tempo" never match a whole vehicle class)."""
    name = compact(model["name"])
    t = compact(text)
    if name and name in t:
        return True
    base = compact(base_name(model))
    return any(compact(a) in t for a in model.get("aliases", [])
               if len(compact(a)) >= 5 and base and base in compact(a))


def probe_model(api: Commons, model: dict, per_model: int) -> dict:
    titles: dict[str, str] = {}  # file title -> how it was found
    cats_used: list[str] = []
    queries = queries_for(model)
    base = base_name(model)
    if base and base != model["name"] and len(compact(base)) >= 4:
        # broader category search ("Bajaj Platina"); files from it still have to name the model or a base alias,
        # and the generation is checked by eye
        queries.append(f"{MAKE_ALIASES.get(model['make'], [model['make']])[0]} {base}".strip())
    base_c = compact(base)
    exact: dict[str, bool] = {}  # category -> names the model itself (True) or only its base name (False)
    for q in queries:
        d = api.get({"action": "query", "list": "search", "srnamespace": 14, "srsearch": q, "srlimit": 5})
        for h in d.get("query", {}).get("search", []):
            cat = h["title"]
            hit = name_matches(model, cat)
            if (hit or (base_c and base_c in compact(cat))) and cat not in cats_used and len(cats_used) < 2:
                cats_used.append(cat)
                exact[cat] = hit
    # one full-text file search (the throttled call); the extension is filtered here, not with filetype:
    d = api.get({"action": "query", "list": "search", "srnamespace": 6, "srlimit": 40, "srsearch": queries[0]})
    for h in d.get("query", {}).get("search", []):
        if name_matches(model, h["title"]) and re.search(r"\.(jpe?g|png|webp|tiff?)$", h["title"], re.I):
            titles.setdefault(h["title"], "search")
    queue = [(c, 0) for c in cats_used]
    visited: set[str] = set()
    while queue and len(visited) < 8:
        cat, depth = queue.pop(0)
        if cat in visited:
            continue
        visited.add(cat)
        d = api.get({"action": "query", "list": "categorymembers", "cmtitle": cat, "cmtype": "file|subcat",
                     "cmlimit": 60})
        for m in d.get("query", {}).get("categorymembers", []):
            if m.get("ns") == 14:
                # one level down: generation / year / variant sub-categories of the model category; under a
                # base-name category ("Honda Activa") only sub-categories naming the model ("Honda Activa 125")
                if depth == 0:
                    sub_exact = exact.get(cat, False) or name_matches(model, m["title"])
                    if sub_exact:
                        exact[m["title"]] = True
                        queue.append((m["title"], 1))
            elif re.search(r"\.(jpe?g|png|webp|tiff?)$", m["title"], re.I):
                # files straight in a base-name category must name the model themselves
                if exact.get(cat, False) or name_matches(model, m["title"]):
                    titles.setdefault(m["title"], cat)
    files = []
    tlist = list(titles)
    for i in range(0, len(tlist), 40):
        d = api.get({"action": "query", "titles": "|".join(tlist[i:i + 40]), "prop": "imageinfo|categories",
                     "iiprop": "url|size|extmetadata|user|timestamp", "iiurlwidth": THUMB_WIDTH,
                     "iiextmetadatafilter": "LicenseShortName|LicenseUrl|Artist|Credit|Restrictions|"
                                            "DateTimeOriginal|UsageTerms|Copyrighted",
                     "cllimit": "max", "clshow": "!hidden"})
        for p in d.get("query", {}).get("pages", []):
            ii = (p.get("imageinfo") or [{}])[0]
            if not ii:
                continue
            meta = {k: v.get("value") for k, v in (ii.get("extmetadata") or {}).items()}
            licence = normalise_licence(str(meta.get("LicenseShortName", "")))
            cats = [c["title"].removeprefix("Category:") for c in p.get("categories", [])]
            doubt = [c for c in cats if DOUBT.search(c)]
            files.append({
                "title": p["title"],
                "found": titles.get(p["title"]),
                "licence": licence,
                "licenceRaw": meta.get("LicenseShortName"),
                "licenceUrl": (meta.get("LicenseUrl") or LICENCE_URLS.get(licence or "", "")).replace("http://",
                                                                                                      "https://"),
                "author": strip_html(str(meta.get("Artist", ""))),
                "uploader": ii.get("user"),
                "uploaded": ii.get("timestamp"),
                "taken": strip_html(str(meta.get("DateTimeOriginal", "")))[:10],
                "restrictions": meta.get("Restrictions") or None,
                "width": ii.get("width"),
                "height": ii.get("height"),
                "fileUrl": ii.get("url"),
                "pageUrl": ii.get("descriptionurl"),
                "thumbUrl": (ii.get("thumburl") or "").split("?")[0],  # drop the API's tracking query
                "categories": cats[:12],
                "doubt": doubt,
            })
    usable = [f for f in files if f["licence"] and not f["doubt"] and (f["width"] or 0) >= MIN_WIDTH
              and (f["width"] or 0) >= (f["height"] or 0) and f["author"]]
    # Prefer files found in the model's own category, then larger files; titles with the model year range first.
    def score(f: dict) -> tuple:
        yr = re.search(r"(19|20)\d\d", f["title"] + " " + (f["taken"] or ""))
        in_range = 0
        if yr:
            y = int(yr.group(0))
            in_range = 1 if model["yearFrom"] <= y <= (model["yearTo"] or 2100) else -1
        found = f["found"] or ""
        local = 1 if re.search(r"india|maruti|hero|bajaj|tvs|mahindra|tata", found + f["title"], re.I) else 0
        named = 1 if compact(model["name"]) in compact(f["title"] + " " + found) else 0
        text = f"{f['title']} {found}".lower()
        # whole-vehicle views first: interiors, engines, rear-only and detail shots last; India photos first
        view = -1 if VIEW_BAD.search(text) else (1 if VIEW_GOOD.search(text) else 0)
        india = 1 if "india" in text or re.search(r"\b(ka|mh|dl|tn|wb|cg|kl|ap|ts|gj|up)\s?\d", text) else 0
        return (view, named, found != "search", india, local, in_range, min(f["width"] or 0, 4000))
    usable.sort(key=score, reverse=True)
    return {"slug": model["slug"], "make": model["make"], "name": model["name"], "type": model["type"],
            "body": model["body"], "years": [model["yearFrom"], model["yearTo"]], "categories": cats_used,
            "found": len(files), "usable": len(usable), "files": usable[:per_model],
            "dropped": {"licence": sum(1 for f in files if not f["licence"]),
                        "review_pending": sum(1 for f in files if f["licence"] and f["doubt"]),
                        "small_or_portrait": sum(1 for f in files if f["licence"] and not f["doubt"] and (
                            (f["width"] or 0) < MIN_WIDTH or (f["width"] or 0) < (f["height"] or 0)))}}


def outside_repo(path: Path) -> bool:
    p = path.resolve()
    return ROOT not in p.parents and p != ROOT


def cmd_search(a: argparse.Namespace) -> int:
    state_path: Path = a.state
    if not outside_repo(state_path):
        print("--state must be outside the repository")
        return 2
    state = json.loads(state_path.read_text(encoding="utf-8")) if state_path.exists() else {"models": {}}
    catalogue = json.loads(CATALOGUE.read_text(encoding="utf-8"))["models"]
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    have = {p["slug"] for p in manifest["photos"]}
    only = {s for s in a.only.split(",") if s}
    types = {t for t in a.types.split(",") if t}
    done = state["models"]

    def wanted(m: dict) -> bool:
        if not (m["slug"] in only if only else (m["popular"] or a.all_models)):
            return False
        if m["slug"] in have or m["type"] not in types:
            return False
        return m["slug"] not in done or (a.redo_empty and not done[m["slug"]]["usable"])

    todo = [m for m in catalogue if wanted(m)]
    api = Commons(a.delay, a.search_delay)
    order = {s: i for i, s in enumerate(a.only.split(","))} if only else {}
    todo.sort(key=lambda m: order.get(m["slug"], 0))
    print(f"{len(todo)} models to probe ({len(state['models'])} already in {state_path.name})")
    for i, m in enumerate(todo, 1):
        try:
            state["models"][m["slug"]] = probe_model(api, m, a.per_model)
        except RuntimeError as exc:
            print(f"  stopped at {m['slug']}: {exc} (rerun to continue)")
            break
        r = state["models"][m["slug"]]
        print(f"[{i}/{len(todo)}] {m['slug']}: {r['usable']} usable of {r['found']} ({api.requests} requests, "
              f"{api.throttled} throttled)", flush=True)
        state_path.parent.mkdir(parents=True, exist_ok=True)
        tmp = state_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
        tmp.replace(state_path)
    return 0


SHEET_CSS = """body{font:14px/1.4 system-ui,sans-serif;margin:24px;background:#f4f5f7;color:#101f34}
h1{font-size:22px}h2{font-size:17px;margin:28px 0 8px}.grid{display:grid;grid-template-columns:repeat(auto-fill,
minmax(260px,1fr));gap:14px}.card{background:#fff;border:1px solid #d6dae1;border-radius:8px;padding:10px}
.card img{width:100%;height:auto;background:#e6e9ee;border-radius:4px}.meta{font-size:12px;color:#3a4a60}
.flag{color:#a33a12;font-weight:600}a{color:#1a56b0}label{display:flex;gap:6px;align-items:center;margin-top:6px}
textarea{width:100%;height:70px}"""


def cmd_sheet(a: argparse.Namespace) -> int:
    """Raw probe results as an HTML page (every usable file per model) for choosing candidates."""
    state = json.loads(a.state.read_text(encoding="utf-8"))
    only = {s for s in a.only.split(",") if s}
    parts = [f"<!doctype html><meta charset=utf-8><title>Commons probe</title><style>{SHEET_CSS}</style>",
             "<h1>Commons probe: usable files per model</h1>"]
    for slug, r in state["models"].items():
        if only and slug not in only or not r["files"]:
            continue
        parts.append(f"<h2>{html.escape(r['make'])} {html.escape(r['name'])} <small>({slug}, "
                     f"{r['years'][0]}–{r['years'][1] or ''})</small></h2><div class=grid>")
        for f in r["files"]:
            parts.append(
                f"<div class=card><a href='{html.escape(f['pageUrl'])}'><img loading=lazy alt='' "
                f"src='{html.escape(f['thumbUrl'])}'></a><div class=meta>{html.escape(f['title'])}<br>"
                f"{html.escape(f['licence'])} · {html.escape(f['author'][:60])} · {f['width']}×{f['height']}"
                f"</div></div>")
        parts.append("</div>")
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "probe.html").write_text("\n".join(parts), encoding="utf-8")
    print(f"wrote {a.out / 'probe.html'}")
    return 0


REVIEW_NEEDED = re.compile(r"review needed|license review|flickr review|youtube review|unreviewed|deletion|"
                           r"copyright violation|no permission|no source|no license|fair use|non-free|watermark", re.I)


def cmd_verify(a: argparse.Namespace) -> int:
    """Licence provenance of every manifest candidate, hidden categories and templates included: a YouTube or Flickr
    import counts only with a passed review (decision 2026-12-02); anything in a deletion/review category fails."""
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    cands = manifest.get("candidates", [])
    api = Commons(a.delay, a.delay)
    pages: dict[str, dict] = {}
    titles = [c["title"] for c in cands]
    for i in range(0, len(titles), 20):
        d = api.get({"action": "query", "titles": "|".join(titles[i:i + 20]), "prop": "categories|templates",
                     "cllimit": "max", "tllimit": "max", "tlnamespace": 10})
        for p in d.get("query", {}).get("pages", []):
            pages[p["title"]] = p
    failed = 0
    for c in cands:
        p = pages.get(c["title"], {})
        cats = [x["title"] for x in p.get("categories", [])]
        tpls = [x["title"] for x in p.get("templates", [])]
        problems = [x for x in cats if REVIEW_NEEDED.search(x) and "reviewed" not in x.lower()]
        imported = any(re.search(r"From YouTube|Flickr", t) for t in tpls)
        # LicenseReview = a human reviewer; FlickreviewR pass = the review bot; FlickrUploaderReview = uploaded by
        # the Flickr upload bot, which reads the licence from Flickr at upload time
        passed = any(re.search(r"LicenseReview|FlickreviewR/pass|FlickrUploaderReview", t) for t in tpls) or any(
            "reviewed" in x.lower() for x in cats)
        if imported and not passed:
            problems.append("YouTube/Flickr import without a passed licence review")
        if "missing" in p:
            problems.append("file missing on Commons")
        if problems:
            failed += 1
            print(f"FAIL {c['slug']}: {c['title']}: {problems}")
    print(f"{len(cands)} candidates, {failed} with a licence problem")
    return 1 if failed else 0


def cmd_review(a: argparse.Namespace) -> int:
    """Founder review sheet for manifest `candidates`: thumbnail, model, generation, licence, author, flags."""
    if not outside_repo(a.out):
        print("--out must be outside the repository")
        return 2
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    cands = manifest.get("candidates", [])
    order = {"2W": 0, "3W": 1, "4W": 2}
    cands = sorted(cands, key=lambda c: (order.get(c.get("type", "4W"), 3), c.get("priority", 99), c["slug"]))
    by_type: dict[str, int] = {}
    by_licence: dict[str, int] = {}
    for c in cands:
        by_type[c.get("type", "?")] = by_type.get(c.get("type", "?"), 0) + 1
        by_licence[c["licence"]] = by_licence.get(c["licence"], 0) + 1
    summary = html.escape(" · ".join(f"{k}: {v}" for k, v in sorted(by_type.items())) + " — " + " · ".join(
        f"{k}: {v}" for k, v in sorted(by_licence.items(), key=lambda kv: -kv[1])))
    rows = []
    for c in cands:
        flags = "".join(f"<div class=flag>{html.escape(x)}</div>" for x in c.get("reviewNotes", []))
        status = c.get("status", "candidate")
        rows.append(
            f"<div class=card data-slug='{html.escape(c['slug'])}'><a href='{html.escape(c['pageUrl'])}' "
            f"target=_blank rel=noopener><img loading=lazy alt='{html.escape(c['modelName'])}' "
            f"src='{html.escape(c['thumbUrl'].replace('/330px-', '/500px-'))}'></a>"
            f"<strong>{html.escape(c['modelName'])}</strong> <span class=meta>({c['type']}, {html.escape(c['slug'])})"
            f"</span><div class=meta>Generation: {html.escape(c.get('generation', ''))}</div>"
            f"<div class=meta>Licence: <a href='{html.escape(c['licenceUrl'])}' target=_blank rel=noopener>"
            f"{html.escape(c['licence'])}</a> · Author: {html.escape(c['author'])}</div>"
            f"<div class=meta>{c['width']}×{c['height']} px · status: {status}</div>{flags}"
            f"<label><input type=checkbox class=ok> Approve</label></div>")
    page = f"""<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width">
<title>MechDost vehicle photo review</title><style>{SHEET_CSS}</style>
<h1>Vehicle photo review ({len(cands)} candidates)</h1>
<p>Each card is a free-licensed Wikimedia Commons photo proposed for a My Garage model. Click a photo to open its
Commons page (licence, author, full size). Tick <b>Approve</b> on the ones you want, then press the button and send the
list back. Nothing goes live until the photos are processed and checked again.</p>
<details><summary>How approval works</summary><ol>
<li>Tick <b>Approve</b> on each photo you accept, press <b>Copy approved list</b> and send the list to the lead.
Leave a photo unticked if it shows the wrong generation for you, a person, or anything you do not want.</li>
<li>The lead sets those entries to <code>status: "approved"</code> in
<code>packages/db/seed/vehicle-photos/manifest.json</code>, adds number-plate blur boxes where a card says so, and runs
<code>process.py promote --only &lt;list&gt;</code>.</li>
<li>The cut-outs are made with <code>process.py process</code> on a GitHub runner or cloud box (background removal
with the MIT-licensed BiRefNet model), then checked at full size on dark and light backgrounds.</li>
<li>Only then are credits regenerated and the photos mapped in My Garage; every photo gets its author and licence line
and an entry on /photo-credits.</li></ol></details>
<p>{summary}</p>
<p><button id=copy type=button>Copy approved list</button> <span id=n></span></p>
<textarea id=out readonly aria-label="Approved slugs"></textarea>
<div class=grid>{''.join(rows)}</div>
<script>
const out=document.getElementById('out'),n=document.getElementById('n');
function upd(){{const s=[...document.querySelectorAll('.card')].filter(c=>c.querySelector('.ok').checked)
.map(c=>c.dataset.slug);out.value=s.join(',');n.textContent=s.length+' approved';}}
document.addEventListener('change',upd);document.getElementById('copy').onclick=()=>{{upd();
navigator.clipboard&&navigator.clipboard.writeText(out.value);}};upd();
</script></html>"""
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "index.html").write_text(page, encoding="utf-8")
    print(f"wrote {a.out / 'index.html'} ({len(cands)} candidates)")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("search")
    s.add_argument("--state", type=Path, required=True)
    s.add_argument("--only", default="")
    s.add_argument("--types", default="2W,3W,4W")
    s.add_argument("--all-models", action="store_true", help="not only popular models")
    s.add_argument("--redo-empty", action="store_true", help="probe again models that had no usable file")
    s.add_argument("--per-model", type=int, default=12)
    s.add_argument("--delay", type=float, default=1.2)
    s.add_argument("--search-delay", type=float, default=4.0)
    sh = sub.add_parser("sheet")
    sh.add_argument("--state", type=Path, required=True)
    sh.add_argument("--out", type=Path, required=True)
    sh.add_argument("--only", default="")
    rv = sub.add_parser("review")
    rv.add_argument("--out", type=Path, required=True)
    vf = sub.add_parser("verify")
    vf.add_argument("--delay", type=float, default=1.2)
    a = ap.parse_args()
    return {"search": cmd_search, "sheet": cmd_sheet, "review": cmd_review, "verify": cmd_verify}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
