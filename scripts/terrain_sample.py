"""Hilly test site for the Terrain tile (B5 round 2): Núi Lớn, Vũng Tàu (TP.HCM since 2025, outside the core pack).
Terrain layer only — same ground rule as pipeline/m3b_layers.py terrain() and the same grid as cut_site.py dem_grid(),
other layers empty. Needs data/work/src/dem_N10_00_E107_00.tif (Copernicus GLO-30).
Run: py -3.12 scripts/terrain_sample.py → schema/samples/site-context.nui-lon-terrain.json"""
import json, math, sys
from pathlib import Path
import numpy as np
import rasterio
from rasterio.windows import from_bounds
from scipy import ndimage
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "pipeline"))
from config import SOURCES, SCHEMA_VERSION, DEM_MIN_WIN, DATA  # noqa: E402
from cut_site import dem_grid, TERRAIN_STEP, BUFFER  # noqa: E402

LAT, LON, R = 10.3580, 107.0670, 800
epsg = 32600 + int((LON + 180) // 6) + 1
tf = Transformer.from_crs(4326, epsg, always_xy=True)
ox, oy = tf.transform(LON, LAT)
pad = 0.03
with rasterio.open(DATA / "work" / "src" / "dem_N10_00_E107_00.tif") as r:
    win = from_bounds(LON - pad, LAT - pad, LON + pad, LAT + pad, r.transform).round_offsets().round_lengths()
    z = r.read(1, window=win).astype("float64")
    wt = r.window_transform(win)
ground = ndimage.uniform_filter(ndimage.minimum_filter(z, size=DEM_MIN_WIN, mode="nearest"), size=3, mode="nearest")
pts = []
for i in range(z.shape[0]):
    for j in range(z.shape[1]):
        x, y = wt * (j + 0.5, i + 0.5)
        pts.append((i, j, round(float(ground[i, j]), 1), round(x, 7), round(y, 7)))
E = math.ceil(R * (1 + BUFFER) / TERRAIN_STEP) * TERRAIN_STEP
terrain = dem_grid(pts, E, Transformer.from_crs(epsg, 4326, always_xy=True), ox, oy)
src = [s for s in SOURCES if s["id"] == "copernicus-dem-glo30"]
site = dict(kind="site-context", schema_version=SCHEMA_VERSION, id="vt-nui-lon-terrain",
            name={"vi": "Núi Lớn, Vũng Tàu (chỉ lớp địa hình)", "en": "Nui Lon, Vung Tau (terrain layer only)"},
            anchor=dict(center=dict(lat=LAT, lon=LON), crs=dict(epsg=epsg, origin=[round(ox, 2), round(oy, 2)]), units="m"),
            frame=dict(shape="circle", radius_m=R, buffer_m=round(R * BUFFER, 2)),
            region_pack={"id": "vn-hcm", "version": "v2026.Q4-sample"}, sources=src,
            buildings=[], roads=[], green=[], water=[], landmarks=[], terrain=terrain,
            summary=dict(buildings_total=0, buildings_in_frame=0, buildings_with_height=0, by_confidence={k: 0 for k in "ABCD"},
                         by_tier={**{str(k): 0 for k in range(1, 6)}, "none": 0}, roads_named=0))
out = ROOT / "schema" / "samples" / "site-context.nui-lon-terrain.json"
out.write_text(json.dumps(site, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
zz = [v for v in terrain["z"] if v is not None]
print(f"{out.name}: lưới {terrain['nx']}² · mặt đất ước {min(zz)}–{max(zz)} m · DSM gốc {z.min():.0f}–{z.max():.0f} m")
