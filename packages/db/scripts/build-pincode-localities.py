"""
Build packages/db/seed/pincode-localities.json (spec 15 "Area names", decision 2026-12-13).

Inputs (all read-only):
  --directory <csv>   India Post "All India Pincode Directory" 2026 CSV (GODL-India). Untrusted data: run with `python -I -X utf8`.
  seed/raipur-pincodes.json            our neighbourhood names (areaEn / areaHi per PIN, founder reviewed)
  seed/raipur-pincode-areas.geojson    PIN polygons (verify curated aliases)
  seed/pincode-locality-aliases.json   curated well-known areas without a post office (centre points, Hindi name)
  seed/cg-pincodes.json                the PIN table every locality must point at

Output rows: {pincode, nameEn, nameHi, nameHiSource, kind, officeType, rank, source, lat, lng, via}
Hindi names for post offices are rule-based transliterations (nameHiSource = "transliterated", NOT reviewed by a person).

Usage: python -I -X utf8 packages/db/scripts/build-pincode-localities.py --directory <a.csv>
"""
import csv, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SEED = ROOT / "seed"

# ---- Latin -> Devanagari (rule based, unreviewed) -------------------------------------------------------------
WORDS = {
    "raipur": "रायपुर", "nagar": "नगर", "pur": "पुर", "gaon": "गांव", "gaun": "गांव", "colony": "कॉलोनी", "chowk": "चौक",
    "bazar": "बाजार", "bazaar": "बाजार", "road": "रोड", "market": "मार्केट", "camp": "कैंप", "sector": "सेक्टर",
    "new": "न्यू", "old": "ओल्ड", "bhilai": "भिलाई", "durg": "दुर्ग", "naya": "नया", "nava": "नवा", "ganj": "गंज",
    "basti": "बस्ती", "tola": "टोला", "para": "पारा", "khurd": "खुर्द", "kalan": "कलां", "college": "कॉलेज",
    "university": "विश्वविद्यालय", "station": "स्टेशन", "mandir": "मंदिर", "nagar.": "नगर",
}
CONS = {
    "kh": "ख", "gh": "घ", "chh": "छ", "ch": "च", "jh": "झ", "th": "थ", "dh": "ध", "ph": "फ", "bh": "भ", "sh": "श",
    "k": "क", "g": "ग", "j": "ज", "t": "त", "d": "द", "n": "न", "p": "प", "b": "ब", "m": "म", "y": "य", "r": "र",
    "l": "ल", "v": "व", "w": "व", "s": "स", "h": "ह", "f": "फ", "z": "ज", "q": "क", "c": "क", "x": "क्स",
}
INDEP = {"aa": "आ", "ai": "ऐ", "au": "औ", "ee": "ई", "ii": "ई", "oo": "ऊ", "uu": "ऊ", "a": "अ", "i": "इ", "u": "उ", "e": "ए", "o": "ओ"}
MATRA = {"aa": "ा", "ai": "ै", "au": "ौ", "ee": "ी", "ii": "ी", "oo": "ू", "uu": "ू", "a": "", "i": "ि", "u": "ु", "e": "े", "o": "ो"}
VOWELS = ["aa", "ai", "au", "ee", "ii", "oo", "uu", "a", "i", "u", "e", "o"]
CLUSTERS = ["chh", "kh", "gh", "ch", "jh", "th", "dh", "ph", "bh", "sh"]


SUFFIXES = {"gaon": "गांव", "gaun": "गांव", "pur": "पुर", "nagar": "नगर", "bazar": "बाजार", "para": "पारा", "tola": "टोला",
            "dih": "दीह", "wada": "वाड़ा", "bandh": "बांध", "garh": "गढ़", "khurd": "खुर्द", "kalan": "कलां", "colony": "कॉलोनी"}


def translit_word(w: str) -> str:
    lw = w.lower()
    if lw in WORDS:
        return WORDS[lw]
    if not re.fullmatch(r"[a-z]+", lw):
        return w
    for suf, dev in SUFFIXES.items():
        if lw.endswith(suf) and len(lw) > len(suf) + 1:
            return translit_word(lw[: -len(suf)]) + dev
    out, i, n = [], 0, len(lw)
    prev_vowel = False
    while i < n:
        v = next((x for x in VOWELS if lw.startswith(x, i)), None)
        if v:
            if prev_vowel and lw[i - 1] in "ie" and v[0] in "aou":
                out.append("य" + MATRA[v] if v != "a" else "या")  # a glide: "Chhuria" -> छुरिया
            else:
                out.append(INDEP[v] if not (prev_vowel and v == "a" and i + 1 == n) else "आ")
            i += len(v)
            prev_vowel = True
            continue
        prev_vowel = False
        c = next((x for x in CLUSTERS if lw.startswith(x, i)), lw[i])
        i += len(c)
        dev = CONS.get(c)
        if dev is None:
            return w
        v = next((x for x in VOWELS if lw.startswith(x, i)), None)
        if v:
            # a word ending in a single "a" is a long final vowel ("Mowa" -> मोवा); inside a word it is the inherent one.
            out.append(dev + ("ा" if v == "a" and i + 1 == n else MATRA[v]))
            i += len(v)
            prev_vowel = True
            continue
        if i >= n:
            out.append(dev)
            continue
        nxt = next((x for x in CLUSTERS if lw.startswith(x, i)), lw[i])
        if c in ("n", "m") and nxt not in ("n", "m") and nxt not in "aeiouy":
            out.append("ं")  # nasal before a consonant: Mongra -> मोंगरा
        elif nxt == c and c not in CLUSTERS:
            out.append(dev + "्")  # doubled letter: Tarra -> तर्रा
        else:
            out.append(dev)
    return "".join(out)


def translit(name: str) -> str:
    """Letters run by run (digits and symbols stay); a name with no letters has no Hindi form."""
    return re.sub(r"[A-Za-z]+", lambda m: translit_word(m.group(0)), name)


# ---- India Post names -----------------------------------------------------------------------------------------
SUFFIX = re.compile(r"\s+(B\.?\s?O\.?|S\.?\s?O\.?|H\.?\s?O\.?)(\s+[A-Za-z .]+)?$", re.I)


def clean_office(raw: str) -> str:
    s = re.sub(r"\s+", " ", raw.strip())
    s = SUFFIX.sub("", s).strip(" .,-")
    s = re.sub(r"(?<=[A-Z])(?=[A-Z][a-z])", " ", s)  # WRSColony -> WRS Colony
    if s.isupper() and len(s) > 4:
        s = s.title()
    return re.sub(r"\s+", " ", s)


def latin_key(text: str) -> str:
    """Port of latinKey() in packages/shared/src/locality.ts: the database folds names the same way (unique per PIN)."""
    import unicodedata
    s = "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c)).lower()
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    for pat, rep in [("chh", "c"), ("ch", "c"), ("sh", "s"), (r"([kgjtdpb])h", r"\1"), ("ph", "f"), ("w", "v"), ("z", "j"),
                     ("q", "k"), ("x", "ks"), ("ee|ii", "i"), ("oo|uu", "u"), ("aa", "a"), (r"(.)\1+", r"\1")]:
        s = re.sub(pat, rep, s)
    return s.replace(" ", "")


def contains(poly, x, y):
    """Ray casting; poly = list of rings (outer first). Coordinates are [lng, lat]."""
    def ring_in(r):
        inside, j = False, len(r) - 1
        for i in range(len(r)):
            xi, yi, xj, yj = r[i][0], r[i][1], r[j][0], r[j][1]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                inside = not inside
            j = i
        return inside
    return ring_in(poly[0]) and not any(ring_in(h) for h in poly[1:])


def dump(out):
    head = json.dumps({k: v for k, v in out.items() if k != "localities"}, ensure_ascii=False, indent=2)[:-2]
    rows = ",\n".join("    " + json.dumps({k: v for k, v in r.items() if v is not None}, ensure_ascii=False, separators=(",", ":")) for r in out["localities"])
    return head + ',\n  "localities": [\n' + rows + "\n  ]\n}\n"


def main():
    args = sys.argv[1:]
    directory = Path(args[args.index("--directory") + 1])
    cg = json.loads((SEED / "cg-pincodes.json").read_text(encoding="utf8"))
    known = {p["pincode"] for p in cg["pincodes"]}
    rows, seen = [], {}

    def add(pin, en, hi, hi_src, kind, office, rank, source, lat=None, lng=None, via=None):
        if pin not in known:
            return False
        key = (pin, latin_key(en))
        if key in seen and seen[key]["rank"] <= rank:
            return False
        row = dict(pincode=pin, nameEn=en, nameHi=hi, nameHiSource=hi_src, kind=kind, officeType=office, rank=rank,
                   source=source, lat=lat, lng=lng, via=via)
        if key in seen:
            rows.remove(seen[key])
        seen[key] = row
        rows.append(row)
        return True

    # 1. post offices
    with directory.open(encoding="utf8", errors="replace", newline="") as f:
        for r in csv.DictReader(f):
            if not r["statename"].upper().startswith("CHHATT") or r["pincode"] not in known:
                continue
            name = clean_office(r["officename"])
            if len(name) < 2 or not re.search(r"[A-Za-z]", name):
                continue
            ot = r["officetype"].strip().upper()
            rank = {"HO": 30, "PO": 40, "SO": 40}.get(ot, 60)
            lat = lng = None
            try:
                lat, lng = round(float(r["latitude"]), 5), round(float(r["longitude"]), 5)
                if not (17 < lat < 26 and 79 < lng < 85):
                    lat = lng = None
            except ValueError:
                pass
            add(r["pincode"], name, translit(name), "transliterated", "post_office", {"HO": "HO", "PO": "SO"}.get(ot, "BO"), rank,
                "india_post_2026")  # directory coordinates are unreliable (many 21.5/81.5 placeholders): not kept
    n_po = len(rows)

    # 2. neighbourhoods from our Raipur PIN seed (Hindi reviewed by the founder's team)
    rp = json.loads((SEED / "raipur-pincodes.json").read_text(encoding="utf8"))
    for p in rp["pincodes"]:
        def parts(s):
            return [x.strip() for x in re.split(r"\s*/\s*|\s*\(|\)", s) if x.strip()]
        en, hi = parts(p["areaEn"]), parts(p["areaHi"])
        pairs = zip(en, hi) if len(en) == len(hi) else [(p["areaEn"], p["areaHi"])]
        for e, h in pairs:
            add(p["pincode"], e, h, "official", "neighbourhood", None, 20, "mechdost_seed", p["lat"], p["lng"])

    # 3. curated aliases, PIN derived from the polygons by centre point
    geo = json.loads((SEED / "raipur-pincode-areas.geojson").read_text(encoding="utf8"))
    polys = []
    for ft in geo["features"]:
        g = ft["geometry"]
        for poly in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
            polys.append((ft["properties"]["pincode"], poly))
    centres = {p["pincode"]: (p["lat"], p["lng"]) for p in rp["pincodes"] if p["active"]}
    aliases = json.loads((SEED / "pincode-locality-aliases.json").read_text(encoding="utf8"))["aliases"]
    report = []
    for a in aliases:
        pins = []
        for lat, lng in a["points"]:
            hit = sorted({pin for pin, poly in polys if contains(poly, lng, lat)})
            if hit:
                via = "polygon"
            else:  # outside every polygon: nearest active PIN centre, marked as weaker evidence
                hit = [min(centres, key=lambda k: (centres[k][0] - lat) ** 2 + (centres[k][1] - lng) ** 2)]
                via = "nearest_centre"
            for pin in hit:
                pins.append((pin, via, lat, lng))
        done = {}
        for pin, via, lat, lng in pins:
            if pin not in done or via == "polygon":
                done[pin] = (via, lat, lng)
        for pin, (via, lat, lng) in sorted(done.items()):
            add(pin, a["nameEn"], a["nameHi"], "curated", "alias", None, 10, "mechdost_alias", lat, lng, via)
            report.append((a["nameEn"], pin, via))
    for r in report:
        print("alias", *r, file=sys.stderr)

    rows.sort(key=lambda r: (r["pincode"], r["rank"], r["nameEn"].lower()))
    out = {
        "about": "PIN code localities: post offices, neighbourhoods and curated aliases. Built by packages/db/scripts/build-pincode-localities.py; load with pnpm db:seed:pincode-localities.",
        "sources": [
            {"name": "All India Pincode Directory (India Post), 2026", "publisher": "Department of Posts, Government of India",
             "url": "https://www.data.gov.in/resource/all-india-pincode-directory-till-last-month", "licence": "GODL-India"},
            {"name": "MechDost Raipur PIN seed (raipur-pincodes.json) and PIN polygons (raipur-pincode-areas.geojson, GODL-India)"},
            {"name": "MechDost curated aliases (pincode-locality-aliases.json)"},
        ],
        "localities": rows,
    }
    (SEED / "pincode-localities.json").write_text(dump(out), encoding="utf8")
    kinds = {}
    for r in rows:
        kinds[r["kind"]] = kinds.get(r["kind"], 0) + 1
    print("post offices read", n_po, "rows", len(rows), kinds, file=sys.stderr)


main()
