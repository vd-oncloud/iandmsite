"""B0 · Chuyển dữ liệu thử Bến Thành (thu-style) sang mẫu đúng schema I&M Site.

LỊCH SỬ (B0). Từ B3 mẫu site-context.ben-thanh.json được cắt từ gói thật bằng pipeline/cut_site.py; chạy file này sẽ
ghi đè mẫu bằng dữ liệu B0 (lệch nửa điểm ảnh raster, thiếu nhà vùng đệm 420–440 m) → phải thêm cờ --b0 mới chạy.

Đầu vào : ../thu-style/hcm_ben_thanh.json (nhà, đường, xanh, nước — gom bằng thu-style/chuan_bi.py)
          ../thu-style/hcm_ben_thanh_nhan.json (tên đường + Overture places — gom bằng thu-style/lay_nhan.py)
Đầu ra  : schema/samples/site-context.ben-thanh.json
          schema/samples/region-pack.hcm-sample.json

Mức tin nhà theo: A = chiều cao có số trong Overture · B = ước từ Google 2.5D, nhà ≥ 30 m² · C = còn lại.
Bậc chiều cao Q25: 1 < 7 · 2 7–14 · 3 14–28 · 4 28–55 · 5 > 55 m.

Chạy (từ gốc repo): py -3.12 pipeline/convert_sample.py [thu_muc_thu_style]
Cần: shapely ≥ 2, pyproj.
"""
import hashlib, json, sys
from collections import Counter
from pathlib import Path
from pyproj import Transformer
from shapely.geometry import Point, shape, mapping
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "thu-style"
OUT = ROOT / "schema" / "samples"
SCHEMA_VERSION = "1.0.0"
PACK = {"id": "vn-hcm", "version": "v2026.Q4-sample"}
BUFFER = 0.1  # chuan_bi.py giữ nhà / đường trong R × 1,1

SOURCES = [
    dict(id="overture-buildings", name="Overture Maps — buildings", release="2026-11-18.0", license="ODbL-1.0",
         attribution="© Overture Maps Foundation, OpenStreetMap contributors (ODbL)", url="https://overturemaps.org"),
    dict(id="overture-transportation", name="Overture Maps — transportation", release="2026-11-18.0", license="ODbL-1.0",
         attribution="© Overture Maps Foundation, OpenStreetMap contributors (ODbL)", url="https://overturemaps.org"),
    dict(id="overture-base", name="Overture Maps — base (land use, water)", release="2026-11-18.0", license="ODbL-1.0",
         attribution="© Overture Maps Foundation, OpenStreetMap contributors (ODbL)", url="https://overturemaps.org"),
    dict(id="overture-places", name="Overture Maps — places", release="2026-11-18.0", license="CDLA-Permissive-2.0",
         attribution="© Overture Maps Foundation (CDLA Permissive 2.0)", url="https://overturemaps.org"),
    dict(id="google-open-buildings-25d", name="Google Open Buildings 2.5D Temporal", release="2023", license="CC-BY-4.0",
         attribution="Google Open Buildings 2.5D (CC BY 4.0)", url="https://sites.research.google/gr/open-buildings/temporal/"),
]

LEVEL = {"motorway": 1, "trunk": 1, "primary": 1, "secondary": 2, "tertiary": 3,
         "residential": 4, "living_street": 4, "unclassified": 4}  # còn lại: 5

# Bề rộng mặt đường giả định theo cấp (m, cả lòng đường) — dữ liệu không có bề rộng thật → mức tin C.
ROAD_WIDTH = {"motorway": 24, "trunk": 24, "primary": 20, "secondary": 14, "tertiary": 10, "residential": 7,
              "living_street": 6, "unclassified": 6, "service": 4, "pedestrian": 4, "track": 3, "crosswalk": 3,
              "footway": 2, "path": 2, "steps": 2, "cycleway": 2, "sidewalk": 2, "bridleway": 2, "unknown": 5}


def road_area(roads, keep):
    """Mặt đường: đường tim × bề rộng giả định, hợp lại, cắt trong khung + đệm; toạ độ làm tròn cm."""
    from shapely import set_precision
    g = unary_union([shape(x["geometry"]).buffer(ROAD_WIDTH[x["class"]] / 2, 8) for x in roads])
    g = set_precision(g.intersection(keep).simplify(0.05), 0.01)
    return dict(geometry=mapping(g), method="centre line buffered by assumed width per class, merged, cut to frame + buffer",
                widths_m={k: v for k, v in ROAD_WIDTH.items() if any(x["class"] == k for x in roads)},
                confidence="C", source="overture-transportation")


# Địa danh lab chọn tay cho mẫu B0: tên trong Overture places → tên hiển thị + loại.
# Vị trí lấy nguyên từ Overture (places bẩn), nên mức tin C.
LANDMARKS = [
    ("Cửa Tây Chợ Bến Thành", "cho-ben-thanh", {"vi": "Chợ Bến Thành", "en": "Ben Thanh Market"}, "market"),
    ("Quảng trường chợ Bến Thành", "quang-truong-qtt", {"vi": "Quảng trường Quách Thị Trang", "en": "Quach Thi Trang Square"}, "plaza"),
    ("Saigon Centre", "saigon-centre", {"vi": "Saigon Centre", "en": "Saigon Centre"}, "shopping_mall"),
    ("Ho Chi Minh City Fine Arts Museum", "bao-tang-my-thuat", {"vi": "Bảo tàng Mỹ thuật TP.HCM", "en": "HCMC Fine Arts Museum"}, "museum"),
]


def tier(h):
    if h is None:
        return None
    return 1 if h < 7 else 2 if h < 14 else 3 if h < 28 else 4 if h < 55 else 5


def main():
    if "--b0" not in sys.argv:
        sys.exit("convert_sample.py là công cụ B0 (lịch sử). Mẫu hiện cắt từ gói thật: py -3.12 pipeline/cut_site.py <gói>. Thêm --b0 nếu thật sự cần.")
    sys.argv.remove("--b0")
    d = json.loads((SRC / "hcm_ben_thanh.json").read_text(encoding="utf-8"))
    n = json.loads((SRC / "hcm_ben_thanh_nhan.json").read_text(encoding="utf-8"))
    r = d["r"]
    epsg = 32600 + int((d["lon"] + 180) // 6) + 1
    ox, oy = Transformer.from_crs(4326, epsg, always_xy=True).transform(d["lon"], d["lat"])
    frame = Point(0, 0).buffer(r, 256)

    buildings = []
    for i, b in enumerate(d["nha"], 1):
        g = shape(b["g"]); area = g.area
        conf = "A" if b["nguon"] == "overture" else ("B" if b["nguon"] == "google" and area >= 30 else "C")
        rec = dict(id=f"b{i:04d}", footprint=mapping(g), area_m2=round(area, 2), height_m=b["h"], tier=tier(b["h"]),
                   confidence=conf,
                   height_source={"overture": "overture-buildings", "google": "google-open-buildings-25d"}.get(b["nguon"]),
                   footprint_source="overture-buildings", in_frame=bool(g.intersects(frame)))
        if b["nguon"]:
            rec["height_method"] = "source" if b["nguon"] == "overture" else "gob-2.5d-p90"
        buildings.append(rec)

    named = [(x["ten"], shape(x["g"]).buffer(1.0)) for x in n["duong"]]
    roads = []
    for i, s in enumerate(d["duong"], 1):
        g = shape(s["g"]); gin = g.intersection(frame); name = None
        if gin.length > 0:
            best = max(named, key=lambda t: gin.intersection(t[1]).length)
            if gin.intersection(best[1]).length >= 0.8 * gin.length:
                name = best[0]
        roads.append(dict(id=f"r{i:04d}", **{"class": s["loai"] or "unknown"}, level=LEVEL.get(s["loai"], 5),
                          name=name, geometry=mapping(g), source="overture-transportation"))

    area_feats = lambda arr, p: [dict(id=f"{p}{i:03d}", **{"class": x["loai"]}, geometry=x["g"], source="overture-base")
                                 for i, x in enumerate(arr, 1)]

    landmarks = []
    for raw, lid, name, kind in LANDMARKS:
        p = next(x for x in n["dia_danh"] if x["ten"] == raw)
        landmarks.append(dict(id=lid, name=name, kind=kind, position=[p["x"], p["y"]], source="overture-places",
                              confidence="C", curated_by="lab",
                              note=f"Overture place '{raw}' (confidence {p['tin']}); mẫu B0, chưa duyệt vị trí"))

    inb = [b for b in buildings if b["in_frame"]]
    cc = Counter(b["confidence"] for b in inb); tc = Counter(b["tier"] for b in inb)
    summary = dict(buildings_total=len(buildings), buildings_in_frame=len(inb),
                   buildings_with_height=sum(1 for b in inb if b["height_m"] is not None),
                   by_confidence={k: cc.get(k, 0) for k in "ABCD"},
                   by_tier={**{str(k): tc.get(k, 0) for k in range(1, 6)}, "none": tc.get(None, 0)},
                   roads_named=sum(1 for x in roads if x["name"]))

    site = dict(kind="site-context", schema_version=SCHEMA_VERSION, id="hcm-ben-thanh",
                name={"vi": "Chợ Bến Thành, Quận 1, TP.HCM", "en": "Ben Thanh Market, District 1, HCMC"},
                anchor=dict(center=dict(lat=d["lat"], lon=d["lon"]), crs=dict(epsg=epsg, origin=[round(ox, 2), round(oy, 2)]), units="m"),
                frame=dict(shape="circle", radius_m=r, buffer_m=round(r * BUFFER, 2)),
                region_pack=PACK, sources=SOURCES, buildings=buildings, roads=roads,
                green=area_feats(d["xanh"], "g"), water=area_feats(d["nuoc"], "w"),
                road_area=road_area(roads, Point(0, 0).buffer(r * (1 + BUFFER), 256)), landmarks=landmarks, summary=summary)
    OUT.mkdir(parents=True, exist_ok=True)
    f_site = OUT / "site-context.ben-thanh.json"
    f_site.write_text(json.dumps(site, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    raw = f_site.read_bytes()

    # Manifest mẫu: gói vùng "HCM" chỉ chứa 1 khu đất mẫu; tỉ lệ A/B/C tính trên toàn bộ nhà trong gói.
    ca = Counter(b["confidence"] for b in buildings); tot = len(buildings)
    share = lambda k: dict(count=ca.get(k, 0), ratio=round(ca.get(k, 0) / tot, 4))
    lic = {s["id"]: s["license"] for s in SOURCES}
    lay = lambda lid, srcs, cnt: dict(id=lid, sources=srcs, license=sorted({lic[s] for s in srcs}), feature_count=cnt,
                                      files=[dict(path="site-context.ben-thanh.json", format="site-context-json",
                                                  bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())])
    dl = r * (1 + BUFFER) / 111320
    import math
    dlon = dl / math.cos(math.radians(d["lat"]))
    pack = dict(kind="region-pack", schema_version=SCHEMA_VERSION, id=PACK["id"], version=PACK["version"], status="sample",
                name={"vi": "TP.HCM — mẫu Bến Thành", "en": "Ho Chi Minh City — Ben Thanh sample"},
                built_at="2026-12-04", pipeline=dict(version="b0-convert-sample"),
                extent=dict(bbox_wgs84=[round(d["lon"] - dlon, 5), round(d["lat"] - dl, 5), round(d["lon"] + dlon, 5), round(d["lat"] + dl, 5)],
                            epsg=epsg),
                sources=SOURCES,
                layers=[lay("buildings", ["overture-buildings", "google-open-buildings-25d"], len(buildings)),
                        lay("roads", ["overture-transportation"], len(roads)),
                        lay("green", ["overture-base"], len(site["green"])),
                        lay("water", ["overture-base"], len(site["water"])),
                        lay("landmarks", ["overture-places"], len(landmarks))],
                confidence=dict(scope="buildings", total=tot, A=share("A"), B=share("B"), C=share("C")),
                notes="Mẫu B0 chuyển từ thu-style (chuan_bi.py + lay_nhan.py). Gói thật do pipeline M1–M4 dựng ở B3.")
    (OUT / "region-pack.hcm-sample.json").write_text(json.dumps(pack, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"site-context: nha {len(buildings)} (trong khung {len(inb)}) · tin {dict(sorted(ca.items()))} trong khung {dict(sorted(cc.items()))}"
          f" · bac {summary['by_tier']} · duong {len(roads)} (co ten {summary['roads_named']}) · xanh {len(site['green'])} nuoc {len(site['water'])}"
          f" · dia danh {len(landmarks)} · {len(raw)/1024:.0f} KB")


if __name__ == "__main__":
    main()
