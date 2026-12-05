"""Independent numbers for the B5 tiles (check A3: numbers on the tile = numbers in the data), computed with shapely,
not with the tile code. Run once per sample change:  py -3.12 scripts/b5_expected.py [--square]  → tests/b5-expected.json
(--square: square sample, frame = the square, zones = 3 × 3 equal cells → tests/b5-expected-square.json)
Ben Thanh sample, frame = disc R around the origin (local metres)."""
import json
from pathlib import Path
import shapely
from shapely.geometry import Point, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
import sys
SQUARE = "--square" in sys.argv   # B10: square frame sample (site-context.ben-thanh-square.json → *-square.json)
SAMPLE = "site-context.ben-thanh-square.json" if SQUARE else "site-context.ben-thanh.json"
site = json.loads((ROOT / "schema/samples" / SAMPLE).read_text(encoding="utf-8"))
R = site["frame"]["radius_m"]
disc = shapely.box(-R, -R, R, R) if SQUARE else Point(0, 0).buffer(R, quad_segs=1024)
INSIDE = (lambda x, y: abs(x) <= R and abs(y) <= R) if SQUARE else (lambda x, y: math.hypot(x, y) <= R)
inb = [b for b in site["buildings"] if b["in_frame"]]


def area_in(feats):
    u = unary_union([shape(g).buffer(0) for g in feats])
    return u.intersection(disc).area


touch = lambda fs: [f for f in fs if shape(f["geometry"]).intersects(disc)]
green, water, roads = touch(site["green"]), touch(site["water"]), touch(site["roads"])
lv = lambda f: min(5, max(1, f.get("level") or 5))
out = dict(
    sample=SAMPLE,
    frame_area_m2=round(disc.area, 1),
    buildings=dict(n=len(inb), built_m2=round(area_in([b["footprint"] for b in inb]), 1)),
    green=dict(n=len(green), area_m2=round(area_in([f["geometry"] for f in green]), 1)),
    water=dict(n=len(water), area_m2=round(area_in([f["geometry"] for f in water]), 1)),
    roads={str(k): dict(n=sum(1 for f in roads if lv(f) == k),
                        km=round(sum(shape(f["geometry"]).intersection(disc).length for f in roads if lv(f) == k) / 1000, 3))
           for k in range(1, 6)},
    highrise_28=sum(1 for b in inb if b["height_m"] is not None and b["height_m"] >= 28),
    lowrise_14=sum(1 for b in inb if b["height_m"] is not None and b["height_m"] < 14),
)
# answer block "where": 9 zones of equal area (centre disc R/3 + 8 sectors of 45° from north), each feature counted whole
# at the centroid of its first outer ring; zone -1 when no zone holds ≥ 25 %
import math
from shapely.geometry import Polygon


def zone(feats, area):
    A = [0.0] * 9
    for g in feats:
        geo = shape(g)
        first = geo if geo.geom_type == "Polygon" else geo.geoms[0]
        cx, cy = Polygon(first.exterior).centroid.coords[0]
        if SQUARE:   # 3 × 3 cells: (row south→north, col west→east) → zone
            col = -1 if cx < -R / 3 else 1 if cx > R / 3 else 0
            row = -1 if cy < -R / 3 else 1 if cy > R / 3 else 0
            z = [5, 4, 3, 6, 8, 2, 7, 0, 1][(row + 1) * 3 + col + 1]
        else:
            z = 8 if math.hypot(cx, cy) < R / 3 else round(((math.degrees(math.atan2(cx, cy)) + 360) / 45)) % 8
        A[z] += area(geo)
    best = max(range(9), key=lambda z: (A[z], -z))
    share = A[best] / sum(A)
    return dict(zone=best if share >= 0.25 else -1, share=round(share, 4))


hs = [b for b in inb if b["height_m"] is not None]
out["zones"] = dict(
    highrise_28=zone([b["footprint"] for b in hs if b["height_m"] >= 28], lambda g: g.area),
    lowrise_14=zone([b["footprint"] for b in hs if b["height_m"] < 14], lambda g: g.area),
    green=zone([f["geometry"] for f in green], lambda g: g.buffer(0).intersection(disc).area),
)
w = site.get("wind")
if w:
    out["wind"] = {s: dict(bin_share=[round(sum(r[j] for r in rose["freq"]), 5) for j in range(len(w["speed_bins_ms"]))],
                           max_dir=max(range(len(rose["freq"])), key=lambda i: sum(rose["freq"][i])))
                   for s, rose in w["roses"].items()}
# ---- B5 round 2 ----
from collections import Counter
import numpy as np
out["use"] = dict(Counter(b.get("use") or "none" for b in inb))
fin = [f for f in site.get("facilities", []) if INSIDE(*f["position"])]
sch = [math.hypot(*f["position"]) for f in fin if f["kind"] == "education"]
out["facilities"] = dict(n=len(fin), by_kind=dict(Counter(f["kind"] for f in fin)), solid=sum(1 for f in fin if "geometry" in f),
                         nearest_school_m=round(min(sch), 1) if sch else None)
tr = touch(site.get("trees", []))
out["trees"] = dict(n=len(tr), area_m2=round(area_in([f["geometry"] for f in tr]), 1),
                    by_band={str(k): round(area_in([f["geometry"] for f in tr if f["band"] == k]), 1) for k in (1, 2, 3)},
                    zone=zone([f["geometry"] for f in tr], lambda g: g.buffer(0).intersection(disc).area))
t = site.get("terrain")
if t:
    zs = np.array([t["z"][j * t["nx"] + i] for j in range(t["ny"]) for i in range(t["nx"])
                   if t["z"][j * t["nx"] + i] is not None and INSIDE(t["x0"] + i * t["step_m"], t["y0"] + j * t["step_m"])])
    out["terrain"] = dict(n=int(zs.size), p5=round(float(np.percentile(zs, 5)), 2), p95=round(float(np.percentile(zs, 95)), 2))
(ROOT / ("tests/b5-expected-square.json" if SQUARE else "tests/b5-expected.json")).write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(json.dumps(out, ensure_ascii=False))
