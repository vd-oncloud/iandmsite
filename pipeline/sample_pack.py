"""Gói mẫu nhỏ (B8): cắt một khung từ gói đã phát hành → gói con cùng định dạng, kèm trong repo để clone về chạy được ngay.

Không đọc data/work/ (người dùng không có), chỉ đọc gói nguồn: lọc từng GeoParquet theo cột bbox (giữ thứ tự hàng, nhóm hàng
8192 như M4), giữ ô PMTiles chạm khung, lọc landmarks / gazetteer theo khung, giữ wind, viết lại manifest (khung, số đếm, mức tin,
sha256) rồi qua cổng `node scripts/check-pack.ts` như M4. Gói đích đã có thì không ghi đè.

Chạy: py -3.12 pipeline/sample_pack.py data/packs/vn-hcm/v2026.Q4-core [--lat 10.7725 --lon 106.698 --half 1500 --suffix sample]
"""
import argparse, gzip, json, math, shutil, subprocess, sys
import shapely, shapely.geometry
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from config import ROOT, duck  # noqa: E402
from m4_pack import sha, coverage  # noqa: E402

GEO = ("buildings", "roads", "green", "water", "facilities", "trees", "terrain")


def tile_hits(z, x, y, box):
    n = 2 ** z
    lon0, lon1 = x / n * 360 - 180, (x + 1) / n * 360 - 180
    lat = lambda t: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * t / n))))
    lat1, lat0 = lat(y), lat(y + 1)
    w, s, e, nn = box
    return lon0 <= e and lon1 >= w and lat0 <= nn and lat1 >= s


def pmtiles_sub(src, out, box):
    from pmtiles.reader import Reader, MmapSource, all_tiles
    from pmtiles.writer import Writer
    from pmtiles.tile import zxy_to_tileid
    with open(src, "rb") as f:
        rd = Reader(MmapSource(f))
        hdr, meta = rd.header(), rd.metadata()
        keep = [((z, x, y), data) for (z, x, y), data in all_tiles(rd.get_bytes) if tile_hits(z, x, y, box)]
    w, s, e, n = box
    with open(out, "wb") as f:
        wr = Writer(f)
        for (z, x, y), data in sorted(keep, key=lambda k: zxy_to_tileid(*k[0])):
            wr.write_tile(zxy_to_tileid(z, x, y), data)
        h = {k: hdr[k] for k in ("tile_type", "tile_compression", "min_zoom", "max_zoom")}
        wr.finalize(dict(h, min_lon_e7=int(w * 1e7), min_lat_e7=int(s * 1e7), max_lon_e7=int(e * 1e7), max_lat_e7=int(n * 1e7),
                         center_zoom=14, center_lon_e7=int((w + e) / 2 * 1e7), center_lat_e7=int((s + n) / 2 * 1e7)), meta)
    return len(keep)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pack"); ap.add_argument("--lat", type=float, default=10.7725); ap.add_argument("--lon", type=float, default=106.698)
    ap.add_argument("--half", type=float, default=1500, help="nửa cạnh khung (m)"); ap.add_argument("--suffix", default="sample")
    a = ap.parse_args()
    src = Path(a.pack).resolve()
    man = json.loads((src / "manifest.json").read_text(encoding="utf-8"))
    ver = man["version"].rsplit("-", 1)[0] + "-" + a.suffix if "-" in man["version"] else man["version"] + "-" + a.suffix
    final = src.with_name(ver)
    if final.exists():
        sys.exit(f"Gói {ver} đã có ({final}) — không ghi đè.")
    st = final.with_name(ver + ".staging")
    if st.exists():
        shutil.rmtree(st)
    st.mkdir(parents=True)

    dlat = a.half / 111_320; dlon = a.half / (111_320 * math.cos(math.radians(a.lat)))
    box = (round(a.lon - dlon, 5), round(a.lat - dlat, 5), round(a.lon + dlon, 5), round(a.lat + dlat, 5))
    w, s, e, n = box
    con = duck()
    counts = {}
    for lay in GEO:
        p = (src / f"{lay}.parquet").as_posix(); o = (st / f"{lay}.parquet").as_posix()
        con.execute(f"""COPY (SELECT * FROM '{p}' WHERE bbox.xmax >= {w} AND bbox.xmin <= {e} AND bbox.ymax >= {s} AND bbox.ymin <= {n})
            TO '{o}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 8192)""")
        counts[lay] = con.execute(f"SELECT count(*) FROM '{o}'").fetchone()[0]
    conf = dict(con.execute(f"SELECT confidence, count(*) FROM '{(st / 'buildings.parquet').as_posix()}' GROUP BY 1").fetchall())
    ntile = pmtiles_sub(src / "basemap.pmtiles", st / "basemap.pmtiles", box)

    inside = lambda lon, lat: w <= lon <= e and s <= lat <= n
    lm = json.loads((src / "landmarks.json").read_text(encoding="utf-8"))
    lm["items"] = [x for x in lm["items"] if inside(x["lon"], x["lat"])]
    (st / "landmarks.json").write_text(json.dumps(lm, ensure_ascii=False, indent=1), encoding="utf-8")
    gz = [x for x in json.loads((src / "gazetteer.json").read_text(encoding="utf-8")) if inside(x["lon"], x["lat"])]
    (st / "gazetteer.json").write_text(json.dumps(gz, ensure_ascii=False), encoding="utf-8")
    shutil.copy(src / "wind.json", st / "wind.json")

    f = lambda name, fmt: dict(path=name, format=fmt, bytes=(st / name).stat().st_size, sha256=sha(st / name))
    cnt = dict(counts, landmarks=len(lm["items"]), wind=len(json.loads((st / "wind.json").read_text(encoding="utf-8"))["points"]))
    for L in man["layers"]:
        L["feature_count"] = cnt[L["id"]]
        L["files"] = [f(x["path"], x["format"]) for x in L["files"]]
    tot = counts["buildings"]
    man["confidence"] = dict(scope="buildings", total=tot,
                             **{k: dict(count=conf.get(k, 0), ratio=round(conf.get(k, 0) / tot, 4)) for k in ("A", "B", "C")})
    man["building_merge"] = dict(man["building_merge"], before=tot + man["building_merge"]["duplicates_dropped"], after=tot)
    man["version"] = ver
    man["name"] = {"vi": f"Gói mẫu: quanh chợ Bến Thành ({2 * a.half / 1000:g} × {2 * a.half / 1000:g} km), cắt từ {src.name}",
                   "en": f"Sample pack: around Ben Thanh Market ({2 * a.half / 1000:g} × {2 * a.half / 1000:g} km), cut from {src.name}"}
    # ranh có dữ liệu = khung ∩ ranh gói nguồn (gói nguồn chưa có ranh thì là khung)
    cov = shapely.box(*box)
    if "coverage_wgs84" in man["extent"]:
        cov = cov.intersection(shapely.geometry.shape(man["extent"]["coverage_wgs84"]))
    man["extent"] = dict({k: v for k, v in man["extent"].items() if not k.startswith("coverage")}, bbox_wgs84=list(box),
                         **coverage(cov, man["extent"]["epsg"]))
    man["gazetteer"] = dict(man["gazetteer"], entries=len(gz))
    man["notes"] = (f"Gói mẫu cắt bằng pipeline/sample_pack.py từ {man['id']} {src.name} (giữ nhà / đường / lớp chạm khung "
                    f"{list(box)}, {ntile} ô PMTiles chạm khung; building_merge.duplicates_dropped là số của gói nguồn). "
                    f"Ghi chú gói nguồn: " + man["notes"])
    (st / "manifest.json").write_text(json.dumps(man, ensure_ascii=False, indent=2), encoding="utf-8")

    r = subprocess.run(["node", str(ROOT / "scripts" / "check-pack.ts"), str(st / "manifest.json")], capture_output=True, text=True, encoding="utf-8")
    print(r.stdout.strip())
    if r.returncode != 0:
        print(r.stderr.strip())
        sys.exit(f"KHÔNG phát hành: gói mẫu không qua kiểm (staging giữ ở {st})")
    st.rename(final)
    size = {p.name: p.stat().st_size for p in final.iterdir()}
    print(f"Gói mẫu {man['id']} {ver} → {final} · {sum(size.values()) / 1e6:.2f} MB · khung {box} · "
          + ", ".join(f"{k} {v}" for k, v in cnt.items()) + f" · {ntile} ô")


if __name__ == "__main__":
    main()
