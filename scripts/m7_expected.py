"""Independent numbers for the 4 M7 tiles (checks A3 / A4), computed with networkx + shapely + Ladybug sun positions,
not with the core code. Run after a sample change:
    ~/ladybug_tools/python/python.exe scripts/m7_sun_ladybug.py   (sun positions → tests/m7-sun-ladybug.json)
    py -3.12 scripts/m7_expected.py [--square]                    (→ tests/m7-expected.json, square frame → m7-expected-square.json)
Same rules as the core, own implementation:
  walking  graph of road vertices (cm keys, motorway excluded), centre snapped to the nearest line (shapely), Dijkstra
           (networkx); band lengths by integrating min(d_a + s, d_b + L - s) every 0.25 m along each edge, inside the disc
  blocks   shapely polygonize of the level 1-4 lines clipped to the disc + the disc boundary; "cut" = shares an edge with it
  density  floor area = footprint area x max(1, round(h / 3.3)) for buildings whose first-ring centroid is in the disc
  sun      ray test: a ground point is lit if the horizontal ray towards the sun, as long as h / tan(alt), misses every
           footprint of height h (exact prism shadow); sun from Ladybug, grid azimuth = true azimuth - meridian convergence (pyproj)"""
import json
import math
from pathlib import Path

import networkx as nx
import numpy as np
import shapely
from pyproj import CRS, Proj
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import polygonize, unary_union

ROOT = Path(__file__).resolve().parents[1]
import sys
SQUARE = "--square" in sys.argv   # B10: square frame sample (site-context.ben-thanh-square.json → *-square.json)
SAMPLE = "site-context.ben-thanh-square.json" if SQUARE else "site-context.ben-thanh.json"
site = json.loads((ROOT / "schema/samples" / SAMPLE).read_text(encoding="utf-8"))
R = site["frame"]["radius_m"]
disc = shapely.box(-R, -R, R, R) if SQUARE else Point(0, 0).buffer(R, quad_segs=1024)
INSIDE = (lambda x, y: (abs(x) <= R) & (abs(y) <= R)) if SQUARE else (lambda x, y: x * x + y * y <= R * R)
V = 80.0  # m per minute
out = {"sample": SAMPLE}


def lines_of(g):
    return [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"] if g["type"] == "MultiLineString" else []


# ---------- walking ----------
G = nx.Graph()
segs = []
for f in site["roads"]:
    if f["class"] in ("motorway", "motorway_link"):
        continue
    for l in lines_of(f["geometry"]):
        for a, b in zip(l, l[1:]):
            ka, kb = (round(a[0], 2), round(a[1], 2)), (round(b[0], 2), round(b[1], 2))
            if ka == kb:
                continue
            L = math.dist(a, b)
            if not G.has_edge(ka, kb) or G[ka][kb]["w"] > L:
                G.add_edge(ka, kb, w=L)
            segs.append((ka, kb, a, b))
best = min(segs, key=lambda s: LineString([s[2], s[3]]).distance(Point(0, 0)))
ln = LineString([best[2], best[3]])
t = ln.project(Point(0, 0))
snap = ln.distance(Point(0, 0))
G.add_edge("S", best[0], w=snap + t)
G.add_edge("S", best[1], w=snap + ln.length - t)
dist = nx.single_source_dijkstra_path_length(G, "S", weight="w")
band_len = [0.0] * 5
max_in = 0.0
STEP = 0.25
for ka, kb, a, b in segs:
    L = math.dist(a, b)
    da, db = dist.get(ka, math.inf), dist.get(kb, math.inf)
    k = max(1, int(math.ceil(L / STEP)))
    s = (np.arange(k) + 0.5) / k
    x, y = a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s
    d = np.minimum(da + s * L, db + (1 - s) * L)
    if (ka, kb) == (best[0], best[1]):
        d = np.minimum(d, snap + np.abs(s * L - t))
    inside = INSIDE(x, y)
    for i in range(k):
        if not inside[i]:
            continue
        di = d[i]
        band = 4 if not math.isfinite(di) else 0 if di < 400 else 1 if di < 800 else 2 if di < 1200 else 3
        band_len[band] += L / k
        if math.isfinite(di):
            max_in = max(max_in, di)
linked = sum(band_len[:4])
out["walking"] = dict(snap_m=round(snap, 2), band_m=[round(x, 1) for x in band_len], share5=band_len[0] / linked,
                      max_min=round(max_in / V, 3))

# ---------- blocks ----------
circle = disc if SQUARE else Point(0, 0).buffer(R, quad_segs=90)  # 360-gon like the core (square: the square)
streets = [LineString(l) for f in site["roads"] if (f.get("level") or 5) <= 4 for l in lines_of(f["geometry"])]
# clip to a slightly larger disc so the lines really cross the frame ring (a clipped end lies only ~1e-12 m from it and
# polygonize would drop it as a dangle); faces outside the ring are dropped
clipped = unary_union(streets).intersection(shapely.box(-R - 2, -R - 2, R + 2, R + 2) if SQUARE else Point(0, 0).buffer(R + 2, quad_segs=90))
faces = [p for p in polygonize(unary_union([clipped, circle.exterior])) if p.representative_point().within(circle)]
ring = circle.exterior
blocks = []
for p in faces:
    cut = p.exterior.intersection(ring.buffer(0.01)).length > 0.5  # buffered: a face edge on the ring is only ~collinear in floats
    blocks.append(dict(area=p.area, cut=cut, poly=p))
# traffic islands: no building centroid inside and (< 1000 m2 or compactness 4piA/P2 < 0.3)
cents = []
for b in site["buildings"]:
    g = b["footprint"]
    cents.append(Polygon(g["coordinates"][0] if g["type"] == "Polygon" else g["coordinates"][0][0]).centroid)
for bl in blocks:
    p = bl["poly"]
    thin = 4 * math.pi * p.area / p.exterior.length ** 2 < 0.3
    bl["island"] = (p.area < 1000 or thin) and not any(p.contains(c) for c in cents)
whole = sorted(b["area"] / 1e4 for b in blocks if not b["cut"] and not b["island"])
med = (whole[len(whole) // 2] if len(whole) % 2 else (whole[len(whole) // 2 - 1] + whole[len(whole) // 2]) / 2) if whole else 0
cls = [0] * 5
for a in whole:
    cls[sum(a >= c for c in (0.5, 1, 2, 4))] += 1
out["block"] = dict(n=len(blocks), whole=len(whole), cut=sum(1 for b in blocks if b["cut"] and not b["island"]),
                    island=sum(1 for b in blocks if b["island"]), median_ha=med, classes=cls,
                    area_total=round(sum(b["area"] for b in blocks), 1))

# ---------- density ----------
floor = 0.0
no_h = 0
far_cls = [0] * 5
per_block = [0.0] * len(blocks)
for b in site["buildings"]:
    g = b["footprint"]
    ring0 = g["coordinates"][0] if g["type"] == "Polygon" else g["coordinates"][0][0]
    c = Polygon(ring0).centroid
    if not INSIDE(c.x, c.y):
        continue
    if b["height_m"] is None:
        no_h += 1
        continue
    fa = b["area_m2"] * max(1, round(b["height_m"] / 3.3))
    floor += fa
    for i, bl in enumerate(blocks):
        if bl["poly"].contains(c):
            per_block[i] += fa
            break
for i, bl in enumerate(blocks):
    if bl["island"]:
        continue
    far_cls[sum(per_block[i] / bl["area"] >= c for c in (1, 2, 4, 8))] += 1
inb = [b for b in site["buildings"] if b["in_frame"]]
built = unary_union([shape(b["footprint"]).buffer(0) for b in inb]).intersection(disc).area
out["density"] = dict(floor_m2=round(floor, 1), far_gross=floor / disc.area if SQUARE else floor / (math.pi * R * R), cover=built / disc.area if SQUARE else built / (math.pi * R * R),
                      no_height=no_h, far_classes=far_cls)

# ---------- sun (A4) ----------
lb = json.loads((ROOT / "tests/m7-sun-ladybug.json").read_text())
lat, lon = site["anchor"]["center"]["lat"], site["anchor"]["center"]["lon"]
gamma = Proj(CRS.from_epsg(site["anchor"]["crs"]["epsg"])).get_factors(lon, lat).meridian_convergence
foots = [(shape(b["footprint"]), b["height_m"]) for b in site["buildings"] if b["height_m"] and b["height_m"] > 0]
allfoot = [shape(b["footprint"]) for b in site["buildings"]]
tree = shapely.STRtree([f for f, _ in foots])
anyb = shapely.STRtree(allfoot)
hmax = max(h for _, h in foots)
CELL, n = 4, int(math.ceil(2 * R / 4))
x0 = -(n * CELL) / 2
pts = []
for j in range(3, n, 9):
    for i in range(3, n, 9):
        x, y = x0 + (i + 0.5) * CELL, x0 + (j + 0.5) * CELL
        if not INSIDE(x, y):
            continue
        p = Point(x, y)
        if any(allfoot[k].contains(p) for k in anyb.query(p)):
            continue
        pts.append((i, j, p))
sun = {}
for md, steps in lb["dates"].items():
    hours = []
    for i, j, p in pts:
        lit = 0
        for _, alt, az in steps:
            a = math.radians(az - gamma)
            d = (math.sin(a), math.cos(a))
            L = hmax / math.tan(math.radians(alt))
            ray = LineString([(p.x, p.y), (p.x + d[0] * L, p.y + d[1] * L)])
            shaded = False
            for k in tree.query(ray):
                f, h = foots[k]
                Lk = h / math.tan(math.radians(alt))
                if LineString([(p.x, p.y), (p.x + d[0] * Lk, p.y + d[1] * Lk)]).intersects(f):
                    shaded = True
                    break
            lit += 0 if shaded else 1
        hours.append(lit / 6)
    sun[md] = dict(day_h=len(steps) / 6, points=[[i, j, h] for (i, j, _), h in zip(pts, hours)])
out["sun"] = dict(cell=CELL, gamma_deg=gamma, n_points=len(pts), dates=sun)
(ROOT / ("tests/m7-expected-square.json" if SQUARE else "tests/m7-expected.json")).write_text(json.dumps(out, indent=1), encoding="utf-8")
print(json.dumps({k: v for k, v in out.items() if k != "sun"}, indent=1))
print("sun points", len(pts), "gamma", round(gamma, 4), {md: round(sum(h for *_, h in d["points"]) / len(pts), 2) for md, d in sun.items()})
