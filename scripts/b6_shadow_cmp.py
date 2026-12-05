"""B6 check A4 (shadow edges), the Python side around scripts/b6_rhino_shadow.py.
  py -3.12 scripts/b6_shadow_cmp.py prep <dir>   core shadow polygons (from b6_shadow_in.ts) → their union per case (shapely)
                                                  → <dir>/core_outline.json (read by the Rhino script, drawn in red)
  py -3.12 scripts/b6_shadow_cmp.py cmp  <dir>   Rhino's own outline (<dir>/rhino/rhino_shadow.json) vs the core union:
                                                  Hausdorff distance (edge deviation, pass ≤ 2 m) + area, sun alt/az vs Rhino
                                                  → <dir>/a4_shadow.json + side-by-side picture <dir>/A4_bong_<case>.jpg"""
import json
import sys
from pathlib import Path

from shapely.geometry import Polygon
from shapely.ops import unary_union

mode, d = sys.argv[1], Path(sys.argv[2])
inp = json.loads((d / "shadow_in.json").read_text())

if mode == "prep":
    out = {}
    for c in inp["cases"]:
        u = unary_union([Polygon(r).buffer(0) for m in c["masses"] for r in m["core_shadow"]])
        geoms = list(u.geoms) if u.geom_type == "MultiPolygon" else [u]
        out[c["id"]] = {"area_m2": u.area, "rings": [list(g.exterior.coords) for g in geoms]}
        print(c["id"], "core shadow union", round(u.area, 1), "m²,", len(geoms), "part(s)")
    (d / "core_outline.json").write_text(json.dumps(out))
    sys.exit()

rh = json.loads((d / "rhino" / "rhino_shadow.json").read_text())
core = json.loads((d / "core_outline.json").read_text())
res = {"sun": {"core": {k: inp["core_sun"][k] for k in ("alt", "az", "vec")}, "rhino": rh["sun"]}, "cases": {}}
cases = {c["id"]: c for c in inp["cases"]}
for cid, c in core.items():
    # the core draws shadow on open ground only (walls facing away from the sun and the footprint itself lie under the
    # building), Rhino's projection covers the footprint too → compare both with the masses' footprints taken out
    foot = unary_union([Polygon(r) for m in cases[cid]["masses"] for r in m["rings"]])
    cp = unary_union([Polygon(r) for r in c["rings"]]).difference(foot)
    rp = unary_union([Polygon(r).buffer(0) for r in rh["cases"][cid]["outlines"]]).difference(foot)
    # drop zero-area slivers the difference leaves along the footprint edges (Rhino's outline has extra vertices there)
    clean = lambda g: unary_union([x for x in getattr(g, "geoms", [g]) if x.area > 0.5])
    cp, rp = clean(cp), clean(rp)
    hd = cp.boundary.hausdorff_distance(rp.boundary)
    xor = cp.symmetric_difference(rp).area
    res["cases"][cid] = {"hausdorff_m": round(hd, 3), "core_m2": round(cp.area, 1), "rhino_m2": round(rp.area, 1),
                         "xor_m2": round(xor, 1), "pass": hd <= 2.0}
    print(f"{cid}: edge deviation (Hausdorff) {hd:.3f} m · core {cp.area:.1f} m² · Rhino {rp.area:.1f} m² · xor {xor:.1f} m² · {'PASS' if hd <= 2 else 'FAIL'} (≤ 2 m)")
print("sun core", {k: round(v, 3) if isinstance(v, float) else v for k, v in res["sun"]["core"].items()}, "· Rhino", res["sun"]["rhino"])
(d / "a4_shadow.json").write_text(json.dumps(res, indent=1, ensure_ascii=False), encoding="utf-8")

# side-by-side picture: Rhino Rendered (Rhino's sun + shadows) | same view, Rhino outline (blue) + core outline (red)
from PIL import Image, ImageDraw, ImageFont

font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 18)
for cid in core:
    a = Image.open(d / "rhino" / f"{cid}_rendered.png").convert("RGB")
    b = Image.open(d / "rhino" / f"{cid}_outlines.png").convert("RGB")
    W, H = a.size
    sheet = Image.new("RGB", (2 * W + 30, H + 70), "white")
    sheet.paste(a, (10, 60))
    sheet.paste(b, (W + 20, 60))
    g = ImageDraw.Draw(sheet)
    r = res["cases"][cid]
    g.text((10, 8), f"{cid} · 21/12 15:00 · Rhino 8 Rendered, mặt trời của Rhino", fill="black", font=font)
    g.text((W + 20, 8), f"xanh = Rhino chiếu khối · đỏ = core · lệch mép {r['hausdorff_m']:.2f} m (≤ 2 m)", fill="black", font=font)
    g.text((10, 32), f"alt/az core {inp['core_sun']['alt']:.2f}° / {inp['core_sun']['az']:.2f}° · Rhino {rh['sun']['alt']:.2f}° / {rh['sun']['az']:.2f}°",
           fill="#444", font=font)
    sheet.save(d / f"A4_bong_{cid}.jpg", quality=88)
