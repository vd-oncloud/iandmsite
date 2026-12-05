"""Điểm kiểm B3 — chuẩn bị danh sách nhà để người đi kiểm đếm tầng (tại chỗ hoặc qua Street View).
KHÔNG tự kết luận: cột so_tang_dem / ghi_chu để trống cho người kiểm điền; đạt khi ≥ 70 % đúng ±1 tầng.

Chọn trong bán kính 1,5 km quanh chợ Bến Thành (đi bộ được), cố định hạt giống → chạy lại ra cùng danh sách:
  · mỗi bậc 1–5: 7 nhà mức B ≥ 30 m² (bậc 5 lấy hết nếu thiếu)
  · mọi nhà mức A cờ khả nghi (A-below-2.5m) + 8 nhà A khác (kiểm cả nhà A, Overture có số lạ như 1 m, 5 m)
  · 4 nhà mức C có số (nhỏ < 30 m²)
Ra: out/kiem-b3/doi-chieu-chieu-cao.csv (mở bằng Excel, UTF-8 BOM)
Chạy: py -3.12 pipeline/sample_check.py <thư mục gói>
"""
import csv, math, sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from config import ROOT, duck  # noqa: E402

LAT, LON, R = 10.7725, 106.698, 1500
TIER_TXT = {1: "1–2 tầng (< 7 m)", 2: "3–4 tầng (7–14 m)", 3: "5–8 tầng (14–28 m)", 4: "9–16 tầng (28–55 m)", 5: "> 16 tầng (> 55 m)"}


def main(pack):
    pack = Path(pack)
    con = duck()
    dl = R / 111320 / math.cos(math.radians(LAT)); dd = R / 111320
    rows = con.execute(f"""SELECT id, confidence, tier, height_m, area_m2, flag, num_floors, footprint_dataset,
            ST_Y(ST_Centroid(geometry)) lat, ST_X(ST_Centroid(geometry)) lon, geometry
        FROM '{(pack / 'buildings.parquet').as_posix()}'
        WHERE bbox.xmin > {LON - dl} AND bbox.xmax < {LON + dl} AND bbox.ymin > {LAT - dd} AND bbox.ymax < {LAT + dd}
          AND ST_Distance_Sphere(ST_Centroid(geometry), ST_Point({LON}, {LAT})) < {R}
        ORDER BY id""").fetchall()
    rng = np.random.default_rng(20261204)
    pick = []
    for t in range(1, 6):
        cand = [r for r in rows if r[1] == "B" and r[2] == t and r[4] >= 30]
        idx = rng.choice(len(cand), size=min(7, len(cand)), replace=False) if cand else []
        pick += [(cand[i], f"B bậc {t}") for i in sorted(idx)]
    pick += [(r, "A khả nghi") for r in rows if r[1] == "A" and r[5]]
    aa = [r for r in rows if r[1] == "A" and not r[5]]
    pick += [(aa[i], "A") for i in sorted(rng.choice(len(aa), size=min(8, len(aa)), replace=False))]
    cc = [r for r in rows if r[1] == "C" and r[3] is not None]
    pick += [(cc[i], "C nhỏ") for i in sorted(rng.choice(len(cc), size=min(4, len(cc)), replace=False))]

    # tên đường gần nhất (≤ 60 m) cho dễ tìm
    con.execute(f"CREATE TEMP TABLE rd AS SELECT name, geometry FROM '{(pack / 'roads.parquet').as_posix()}' "
                f"WHERE name IS NOT NULL AND bbox.xmin < {LON + dl} AND bbox.xmax > {LON - dl} AND bbox.ymin < {LAT + dd} AND bbox.ymax > {LAT - dd}")
    out = ROOT / "out" / "kiem-b3" / "doi-chieu-chieu-cao.csv"
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["stt", "nhom", "id_overture", "muc_tin", "bac", "bac_theo_tang", "chieu_cao_m", "tang_uoc (h/3,3)", "num_floors_overture",
                    "dien_tich_m2", "nguon_footprint", "duong_gan", "lat", "lon", "street_view", "ban_do", "so_tang_dem", "dung_pm1 (tự tính)", "ghi_chu"])
        for k, (r, grp) in enumerate(pick, 1):
            oid, conf, t, h, a, flag, nf, ds, lat, lon, _ = r
            road = con.execute(f"SELECT name FROM rd WHERE ST_Distance_Sphere(ST_Centroid(geometry), ST_Point({lon}, {lat})) < 400 "
                               f"ORDER BY ST_Distance(geometry, ST_Point({lon}, {lat})) LIMIT 1").fetchone()
            w.writerow([k, grp, oid, conf, t, TIER_TXT.get(t, ""), h, round(h / 3.3) if h else "", nf or "", round(a), ds,
                        road[0] if road else "", round(lat, 6), round(lon, 6),
                        f"https://www.google.com/maps/@?api=1&map_action=pano&viewpoint={lat:.6f},{lon:.6f}",
                        f"https://www.google.com/maps/search/?api=1&query={lat:.6f},{lon:.6f}", "", "", ""])
    groups = {}
    for _, g in pick:
        groups[g] = groups.get(g, 0) + 1
    print(f"{len(pick)} nhà → {out} · {groups}")


if __name__ == "__main__":
    main(sys.argv[1])
