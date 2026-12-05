"""Square frame, numbers straight from the Region pack (not from the cutter): frame area, buildings touching the frame
and their footprint area inside it, computed with shapely on the pack's GeoParquet, compared with the square
Site context (pipeline/cut_site.py --frame square) and the tile numbers (tests/b5-expected-square.json).
Run (needs the core pack locally):  py -3.12 scripts/square_pack_check.py [--lat 10.7725 --lon 106.698 --r 400] [--site <file>]
"""
import argparse, json, sys
from pathlib import Path
import numpy as np
import shapely
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))
from config import duck  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--pack", default=str(ROOT / "data/packs/vn-hcm/v2026.Q4-core"))
ap.add_argument("--lat", type=float, default=10.7725); ap.add_argument("--lon", type=float, default=106.698)
ap.add_argument("--r", type=float, default=400)
ap.add_argument("--site", default=str(ROOT / "schema/samples/site-context.ben-thanh-square.json"))
a = ap.parse_args()
pack, R = Path(a.pack), a.r
epsg = 32600 + int((a.lon + 180) // 6) + 1
tf = Transformer.from_crs(4326, epsg, always_xy=True)
ox, oy = tf.transform(a.lon, a.lat)
d = R * 2 / 111320                                         # generous read box (2 R): the frame corners lie at R √2
dl = d / np.cos(np.radians(a.lat))
rows = duck().execute(f"""SELECT ST_AsWKB(geometry) FROM '{(pack / 'buildings.parquet').as_posix()}'
    WHERE bbox.xmin < {a.lon + dl} AND bbox.xmax > {a.lon - dl} AND bbox.ymin < {a.lat + d} AND bbox.ymax > {a.lat - d}""").fetchall()
gs = shapely.from_wkb([bytes(r[0]) for r in rows])
gs = shapely.transform(gs, lambda xy: np.column_stack(tf.transform(xy[:, 0], xy[:, 1])) - [ox, oy])   # no cm rounding
frame = shapely.box(-R, -R, R, R)
hit = [g for g in gs if g.intersects(frame)]
built = shapely.union_all([g.buffer(0) for g in hit]).intersection(frame).area

site = json.loads(Path(a.site).read_text(encoding="utf-8"))
ex = json.loads((ROOT / "tests/b5-expected-square.json").read_text(encoding="utf-8"))
rows = [("frame area m²", frame.area, ex["frame_area_m2"]),
        ("buildings touching the frame", len(hit), site["summary"]["buildings_in_frame"]),
        ("footprint area in the frame m²", built, ex["buildings"]["built_m2"])]
out = []
for k, pk, st in rows:
    diff = st - pk
    out.append(dict(what=k, pack=round(pk, 1), site=round(st, 1), diff=round(diff, 2), rel=round(diff / pk, 6) if pk else 0))
    print(f"{k:32} pack {pk:12,.1f} · site {st:12,.1f} · diff {diff:+.2f} ({diff / pk * 100 if pk else 0:+.4f} %)")
(ROOT / "out").mkdir(exist_ok=True)
(ROOT / "out/square_pack_check.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
