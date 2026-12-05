"""B6 check A4 WITH masses: sun hours at 5 ground points around the sample proposal p2 (base + tower), computed
independently of the core: Ladybug sun positions (tests/m7-sun-ladybug.json, same centred 10-minute steps as the core)
+ exact shapely ray test against existing buildings (minus the hidden ones) and the proposal masses.
Run: py -3.12 scripts/b6_a4.py  → tests/b6-a4.json   (tests/tiles.ts compares the core's sunHours on these cells)

Points: on the core's 4 m sun grid (every 2nd cell), open ground in the 60 m ring outside the boundary; the 5 cells the
masses darken most on 21/12, at least 20 m apart. Hours with and without the proposal
are both written, so the check also shows the masses really change the answer at those points."""
import json
import math
from pathlib import Path

import shapely
from pyproj import CRS, Proj
from shapely.affinity import rotate, translate
from shapely.geometry import LineString, Point, Polygon, shape

ROOT = Path(__file__).resolve().parent.parent
site = json.loads((ROOT / "schema/samples/site-context.ben-thanh.json").read_text(encoding="utf-8"))
prop = json.loads((ROOT / "schema/samples/proposal.p2-overlap.json").read_text(encoding="utf-8"))
lb = json.loads((ROOT / "tests/m7-sun-ladybug.json").read_text())
R = site["frame"]["radius_m"]
lat, lon = site["anchor"]["center"]["lat"], site["anchor"]["center"]["lon"]
gamma = Proj(CRS.from_epsg(site["anchor"]["crs"]["epsg"])).get_factors(lon, lat).meridian_convergence
fh = prop["floor_height_m"]


def mass_poly(m):
    if m["shape"] == "box":
        L, W = m["length_m"], m["width_m"]
        p = Polygon([(-L / 2, -W / 2), (L / 2, -W / 2), (L / 2, W / 2), (-L / 2, W / 2)])
    else:
        p = Polygon(m["footprint"]["coordinates"][0])
    p = translate(rotate(p, m.get("rotation_deg", 0), origin=(0, 0)), *m["position"])
    return p, (m.get("height_m") or m["floors"] * fh)


bnd = shape(prop["boundary"])
hid = {b["id"] for b in site["buildings"] if bnd.contains(Polygon(
    b["footprint"]["coordinates"][0] if b["footprint"]["type"] == "Polygon" else b["footprint"]["coordinates"][0][0]).centroid)}
masses = [mass_poly(m) for m in prop["masses"]]


def scene(with_prop):
    bl = [b for b in site["buildings"] if not (with_prop and b["id"] in hid)]
    casters = [(shape(b["footprint"]), b["height_m"]) for b in bl if b["height_m"] and b["height_m"] > 0]
    feet = [shape(b["footprint"]) for b in bl]
    if with_prop:
        casters += masses
        feet += [p for p, _ in masses]
    return casters, feet


CELL, n = 4, int(math.ceil(2 * R / 4))
x0 = -(n * CELL) / 2
cas1, feet1 = scene(True)
feet0 = scene(False)[1]
anyb = shapely.STRtree(feet1 + feet0)
allf = feet1 + feet0
def hours(casters, p, steps):
    tree = shapely.STRtree([f for f, _ in casters])
    hmax = max(h for _, h in casters)
    lit = 0
    for _, alt, az in steps:
        a = math.radians(az - gamma)
        d = (math.sin(a), math.cos(a))
        L = hmax / math.tan(math.radians(alt))
        ray = LineString([(p.x, p.y), (p.x + d[0] * L, p.y + d[1] * L)])
        shaded = False
        for k in tree.query(ray):
            f, h = casters[k]
            Lk = h / math.tan(math.radians(alt))
            if LineString([(p.x, p.y), (p.x + d[0] * Lk, p.y + d[1] * Lk)]).intersects(f):
                shaded = True
                break
        lit += 0 if shaded else 1
    return lit / 6


cas0 = scene(False)[0]
cand = []
for j in range(0, n, 2):
    for i in range(0, n, 2):
        x, y = x0 + (i + 0.5) * CELL, x0 + (j + 0.5) * CELL
        if x * x + y * y > R * R:
            continue
        p = Point(x, y)
        d = bnd.exterior.distance(p) if not bnd.contains(p) else -1
        if not 0 < d <= 60:
            continue
        if any(allf[k].contains(p) for k in anyb.query(p)):
            continue  # ground both before and after
        cand.append((i, j, p, round(d, 1)))
dec = lb["dates"]["12-21"]
scored = sorted(((hours(cas0, p, dec) - hours(cas1, p, dec), i, j, p, d) for i, j, p, d in cand), key=lambda t: (-t[0], t[1], t[2]))
pts = []
for dh, i, j, p, d in scored:  # the 5 cells the masses darken most on 21/12, at least 20 m apart
    if all(math.hypot(p.x - q["x"], p.y - q["y"]) >= 20 for q in pts):
        pts.append({"i": i, "j": j, "x": p.x, "y": p.y, "dist_m": d, "dec_loss_h": round(dh, 3)})
    if len(pts) == 5:
        break
out = {"proposal": prop["id"], "hidden": sorted(hid), "gamma_deg": gamma, "cell": CELL, "points": pts, "dates": {}}
for md, steps in lb["dates"].items():
    out["dates"][md] = [{"after": hours(cas1, Point(q["x"], q["y"]), steps), "before": hours(cas0, Point(q["x"], q["y"]), steps)} for q in pts]
(ROOT / "tests/b6-a4.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
for md, v in out["dates"].items():
    print(md, " ".join(f"{q['i']},{q['j']}:{h['before']:.2f}->{h['after']:.2f}" for q, h in zip(pts, v)))
print("points", [(q["i"], q["j"], q["dist_m"], q["dec_loss_h"]) for q in pts], "candidates", len(cand))
