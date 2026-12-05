"""B6 expected numbers, computed independently of the core (shapely + Ladybug sun) → tests/b6-expected.json.
Run: py -3.12 scripts/b6_expected.py   (needs tests/m7-sun-ladybug.json with "clock" from scripts/m7_sun_ladybug.py)

- A3b: floor area of the 3 sample proposals with overlaps counted once per floor (shapely union per floor), plan union,
  existing buildings hidden (area centroid inside the boundary).
- Site overview (existing): buildings in the frame, coverage, tallest A/B, green ∪ water, road length, share of C.
- Shadows: share of open ground in shadow at 21/12 15:00 (existing) and, for p2, shadow added / removed — shadow of a
  prism = union of its footprint moved by h·vec and one parallelogram per wall (every wall), sun from Ladybug."""
import json
import math
from pathlib import Path

import shapely
from pyproj import CRS, Proj
from shapely.affinity import rotate, translate
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
site = json.loads((ROOT / "schema/samples/site-context.ben-thanh.json").read_text(encoding="utf-8"))
R = site["frame"]["radius_m"]
disc = Point(0, 0).buffer(R, 512)
out = {"sample": "site-context.ben-thanh.json", "a3b": {}, "overview": {}, "shadow": {}}


def mass_poly(m, fh):
    if m["shape"] == "box":
        L, W = m["length_m"], m["width_m"]
        p = Polygon([(-L / 2, -W / 2), (L / 2, -W / 2), (L / 2, W / 2), (-L / 2, W / 2)])
    else:
        p = Polygon(m["footprint"]["coordinates"][0])
    p = rotate(p, m.get("rotation_deg", 0), origin=(0, 0))  # counter-clockwise, degrees
    p = translate(p, *m["position"])
    floors = m.get("floors") or max(1, round(m["height_m"] / fh))
    h = m.get("height_m") or m["floors"] * fh
    return p, floors, h


def hidden(prop):
    if not prop["hide_existing_inside"] or not prop["boundary"]:
        return []
    b = shape(prop["boundary"])
    ids = []
    for x in site["buildings"]:
        g = x["footprint"]
        outer = Polygon(g["coordinates"][0] if g["type"] == "Polygon" else g["coordinates"][0][0])
        if b.contains(outer.centroid):
            ids.append(x["id"])
    return sorted(ids)


props = {}
for pid in ["p1-box", "p2-overlap", "p3-polygon"]:
    prop = json.loads((ROOT / f"schema/samples/proposal.{pid}.json").read_text(encoding="utf-8"))
    fh = prop["floor_height_m"]
    ms = [mass_poly(m, fh) for m in prop["masses"]]
    top = max(f for _, f, _ in ms)
    gfa = sum(unary_union([p for p, f, _ in ms if f >= k]).area for k in range(1, top + 1))
    hid = hidden(prop)
    props[pid] = (prop, ms, hid)
    out["a3b"][pid] = {"gfa_m2": round(gfa, 2), "gfa_sum_m2": round(sum(p.area * f for p, f, _ in ms), 2),
                       "footprint_m2": round(unary_union([p for p, _, _ in ms]).area, 2), "hidden": len(hid),
                       "boundary_m2": round(shape(prop["boundary"]).area, 2), "max_h": max(h for *_, h in ms)}

# ---- Site overview, existing site
inb = [b for b in site["buildings"] if b["in_frame"]]
foot = unary_union([shape(b["footprint"]).buffer(0) for b in inb]).intersection(disc)
gw = unary_union([shape(f["geometry"]).buffer(0) for f in site["green"] + site["water"]]).intersection(disc)
roads_m = sum(shape(f["geometry"]).intersection(disc).length for f in site["roads"])
trusted = [b["height_m"] for b in inb if b["height_m"] is not None and b["confidence"] != "C"]
out["overview"] = {"n": len(inb), "built_m2": round(foot.area, 1), "frame_m2": round(disc.area, 1), "tallest": round(max(trusted)),
                   "green_water_m2": round(gw.area, 1), "roads_km": round(roads_m / 1000, 3),
                   "conf_c": sum(1 for b in inb if b["confidence"] == "C")}

# ---- Shadows at 21/12 15:00 (Ladybug sun, pyproj grid convergence)
lb = json.loads((ROOT / "tests/m7-sun-ladybug.json").read_text())
lat, lon = site["anchor"]["center"]["lat"], site["anchor"]["center"]["lon"]
gamma = Proj(CRS.from_epsg(site["anchor"]["crs"]["epsg"])).get_factors(lon, lat).meridian_convergence
_, alt, az = next(x for x in lb["clock"]["12-21"] if x[0] == 15)
a = math.radians(az - gamma)
L = 1 / math.tan(math.radians(alt))
vec = (-math.sin(a) * L, -math.cos(a) * L)


def prism_shadow(poly, h):
    sx, sy = vec[0] * h, vec[1] * h
    parts = [translate(poly, sx, sy)]
    for ring in [poly.exterior, *poly.interiors]:
        c = list(ring.coords)
        for p, q in zip(c, c[1:]):
            parts.append(Polygon([p, q, (q[0] + sx, q[1] + sy), (p[0] + sx, p[1] + sy)]).buffer(0))
    return unary_union(parts)


def polys(g):
    g = shape(g).buffer(0)
    return list(g.geoms) if g.geom_type == "MultiPolygon" else [g]


def scene(buildings):
    """(union of ground shadows, union of footprints) for buildings = [(polygon, height)]."""
    sh = unary_union([prism_shadow(p, h) for p, h in buildings if h and h > 0])
    ft = unary_union([p for p, _ in buildings])
    return sh, ft


exist = [(p, b["height_m"]) for b in site["buildings"] for p in polys(b["footprint"])]
sh0, ft0 = scene(exist)
ground0 = disc.difference(ft0)
out["shadow"]["sun"] = {"alt": alt, "az": az, "gamma": gamma}
out["shadow"]["existing"] = {"ground_m2": round(ground0.area, 1), "shade_m2": round(sh0.intersection(ground0).area, 1)}
prop, ms, hid = props["p2-overlap"]
after = [(p, h) for p, h in exist if True]
after = [(p, b["height_m"]) for b in site["buildings"] if b["id"] not in hid for p in polys(b["footprint"])] + [(p, h) for p, _, h in ms]
sh1, ft1 = scene(after)
ground = disc.difference(unary_union([ft0, ft1]))
out["shadow"]["p2"] = {"added_m2": round(sh1.difference(sh0).intersection(ground).area, 1), "lost_m2": round(sh0.difference(sh1).intersection(ground).area, 1),
                       "ground_m2": round(ground.area, 1)}
(ROOT / "tests/b6-expected.json").write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding="utf-8")
print(json.dumps(out, ensure_ascii=False)[:1200])
