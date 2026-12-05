"""Golden check for a words-only change: old SVGs (tests/golden) vs new (npm run render <dir>).

    py -3.12 scripts/golden_text_diff.py <new_dir> [--old tests/golden] [--json out.json]

Passes only when
  1. everything outside <text> is byte-identical (paths, areas, colours, positions);
  2. each <text> keeps x, y, anchor, size, weight, fill; only its words and the type attributes
     (font-family, letter-spacing) may change;
  3. no upper-case word is left on any tile except the allowed abbreviations (listed in the report);
  4. the sheet name on each tile = the name column of the word table (app/core/names.ts), VI and EN.
Shapes that follow the length of a text (label boxes, legend items placed after a text) would show up as a
non-text difference: they are reported as "follows text width" when the only change in that element is a
coordinate and a text in the same tile changed — never written to the golden silently.
"""
import argparse, json, re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEXT = re.compile(r"<text\b[^>]*>.*?</text>", re.S)
ATTR = re.compile(r'([\w:-]+)="([^"]*)"')
KEEP = ("x", "y", "text-anchor", "font-size", "font-weight", "fill", "dx", "dy", "transform")
TYPE = ("font-family", "letter-spacing")
# abbreviations allowed in upper case (units, codes, compass, levels, data sets)
ALLOW = {"HCMC", "TP.HCM", "FAR", "GFA", "OSM", "POI", "ERA5", "DSM", "SPDX", "WRI", "GEOS", "JSON", "SVG", "PNG", "UTM", "WGS",
         "CC-BY", "ODbL", "CDLA", "BY", "SA", "CC", "NNE", "ENE", "ESE", "SSE", "SSW", "WSW", "WNW", "NNW", "NE", "SE", "SW", "NW",
         "P5", "P95", "Q24", "A–C", "I&M", "ID", "VN", "AM", "PM", "UTC", "ICT", "N", "E", "S", "W", "R", "U", "A", "B", "C", "D", "T",
         "m²", "km", "OK", "ODC-BY", "CDLA-Permissive-2.0", "CC-BY-4.0", "CC-BY-SA-4.0", "ODbL-1.0", "MIT", "API", "LIDAR", "AW3D30",
         "GLO-30", "ESA", "JRC", "GHSL", "NASA", "SRTM",
         "SDĐ", "P5–P95", "PDF", "DEM", "DLR", "EU",
         "COPERNICUS"}  # COPERNICUS: inside the Copernicus DEM attribution, which must be reproduced as written
TOKEN = re.compile(r"[^\s·,;:()/=≈≥≤<>+×]+")
is_up = lambda w: sum(ch.isupper() for ch in w) >= 2 and not any(ch.islower() for ch in w)


def attrs(tag_open: str) -> dict:
    return dict(ATTR.findall(tag_open))


def words(t: str) -> str:
    return re.sub(r"<[^>]+>", "", t)


def names_table() -> dict:
    js = ("import { SHEETS, NODATA_NAMES } from './app/core/names.ts';"
          "console.log(JSON.stringify({ s: SHEETS, n: NODATA_NAMES }))")
    out = subprocess.run(["node", "--input-type=module", "-e", js], cwd=ROOT, capture_output=True, text=True, encoding="utf-8")
    if out.returncode:
        sys.exit(out.stderr)
    return json.loads(out.stdout)


def upper_left(s: str) -> list[str]:
    """Words in upper case (2+ capitals, no lower case) that are not an allowed abbreviation."""
    return [w for w in TOKEN.findall(s) if is_up(w) and w.strip(".") not in ALLOW]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("new")
    ap.add_argument("--old", default=str(ROOT / "tests" / "golden"))
    ap.add_argument("--json")
    a = ap.parse_args()
    old_d, new_d = Path(a.old), Path(a.new)
    tbl = names_table()
    files = sorted(p.name for p in old_d.glob("*.svg"))
    rep = {"tiles": len(files), "geometry_same": 0, "geometry_diff": [], "text_total": 0, "text_changed": 0,
           "type_attr_changed": 0, "layout_attr_changed": [], "follows_text_width": [], "upper_left": {}, "upper_allowed": set(),
           "names_ok": 0, "names_bad": [], "names_checked": 0, "changes": {}}
    for f in files:
        o, n = (old_d / f).read_text(encoding="utf-8"), (new_d / f).read_text(encoding="utf-8")
        to, tn = TEXT.findall(o), TEXT.findall(n)
        so, sn = TEXT.sub("\x00", o), TEXT.sub("\x00", n)
        if so == sn and len(to) == len(tn):
            rep["geometry_same"] += 1
        else:
            # where does the skeleton differ? report the first differing element of each side
            i = next((k for k in range(min(len(so), len(sn))) if so[k] != sn[k]), min(len(so), len(sn)))
            ctx = lambda s: s[max(0, s.rfind("<", 0, i)): s.find(">", i) + 1][:240]
            rep["geometry_diff"].append({"tile": f, "old": ctx(so), "new": ctx(sn)})
        for x, y in zip(to, tn):
            rep["text_total"] += 1
            ax, ay = attrs(x[: x.index(">") + 1]), attrs(y[: y.index(">") + 1])
            if any(ax.get(k) != ay.get(k) for k in KEEP):
                rep["layout_attr_changed"].append({"tile": f, "old": x[:200], "new": y[:200]})
            if any(ax.get(k) != ay.get(k) for k in TYPE):
                rep["type_attr_changed"] += 1
            if x != y:
                rep["text_changed"] += 1
                wx, wy = words(x), words(y)
                if wx != wy:
                    rep["changes"].setdefault(f"{wx}  →  {wy}", 0)
                    rep["changes"][f"{wx}  →  {wy}"] += 1
        # upper case left on the new tile
        for t in tn:
            w = words(t)
            for b in upper_left(w):
                rep["upper_left"].setdefault(b, []).append(f)
            rep["upper_allowed"].update(u.strip(".") for u in TOKEN.findall(w) if is_up(u) and u.strip(".") in ALLOW)
        # sheet name: the 34 px title at (70, 108)
        tile, style, lang = f[:-4].split("__")
        title = next((words(t) for t in tn if 'x="70" y="108"' in t), None)
        want = (tbl["s"].get(tile) or tbl["n"][tile])["name"][0 if lang == "vi" else 1]
        rep["names_checked"] += 1
        if title is not None and (title == want or title.startswith(want + " · ")):
            rep["names_ok"] += 1
        else:
            rep["names_bad"].append(f"{f}: {title!r} ≠ {want!r}")
    rep["upper_allowed"] = sorted(rep["upper_allowed"])
    rep["text_unchanged"] = rep["text_total"] - rep["text_changed"]
    table18 = sum(1 for f in files if f.split("__")[0] in tbl["s"])
    rep["names_table"] = f"{sum(1 for f in files if f.split('__')[0] in tbl['s'] and not any(b.startswith(f) for b in rep['names_bad']))}/{table18} tiles of the table (18 × paper/dark × VI/EN)"
    ok = not rep["geometry_diff"] and not rep["layout_attr_changed"] and not rep["upper_left"] and not rep["names_bad"]
    rep["pass"] = ok
    print(f"tiles {rep['tiles']} · geometry byte-identical {rep['geometry_same']}/{rep['tiles']} · <text> {rep['text_total']} "
          f"(changed {rep['text_changed']}, type attrs {rep['type_attr_changed']}) · layout attrs changed {len(rep['layout_attr_changed'])}")
    print(f"upper case left {sum(len(v) for v in rep['upper_left'].values())} · names {rep['names_ok']}/{rep['names_checked']} · {rep['names_table']}")
    print("allowed upper case:", " ".join(rep["upper_allowed"]))
    for g in rep["geometry_diff"][:6]:
        print("GEOMETRY", g["tile"], "\n  old:", g["old"], "\n  new:", g["new"])
    for g in rep["layout_attr_changed"][:6]:
        print("LAYOUT", g["tile"], "\n  old:", g["old"], "\n  new:", g["new"])
    for w, fs in list(rep["upper_left"].items())[:20]:
        print("UPPER", w, len(fs), fs[0])
    for b in rep["names_bad"][:10]:
        print("NAME", b)
    if a.json:
        Path(a.json).write_text(json.dumps(rep, ensure_ascii=False, indent=1), encoding="utf-8")
    print("PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
