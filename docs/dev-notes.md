# Ghi chú phát triển (số đo từng mốc)

Nhật ký đo của nhóm phát triển, chuyển từ README khi công khai (B8, 04.12.2026). Người dùng không cần đọc. Một số dòng nhắc Cloudflare / R2 / tên miền là lịch sử: hướng đó đã bỏ (mã nguồn mở, chạy trên máy).

## Cấu trúc (monorepo 5 phần)

| Thư mục | Phần | Có gì |
|---|---|---|
| `schema/` | Schema | 3 JSON Schema (`region-pack`, `site-context`, `proposal`) + `common` · `index.ts` = validate (Ajv) + kiểm ngữ nghĩa · `samples/` mẫu Bến Thành |
| `pipeline/` | Pipeline (máy lab, mỗi quý) | `config.py` (nguồn + phiên bản cố định, lưới, luật dữ liệu, bề rộng đường) · `m1_fetch.py` tải Overture theo ô 0,1° + ranh divisions · `m2_merge.py` ghép chiều cao Google 2.5D (p90, lưới 0,5 m), bề rộng đường, hoa gió ERA5 · `m3_check.py` sửa hình, bỏ nhỏ / ngầm / trùng, mức tin A/B/C + bậc + cờ khả nghi, độ phủ theo phường · `m4_pack.py` GeoParquet + PMTiles + manifest → **cổng** `scripts/check-pack.ts` → phát hành · `cut_site.py` (M6 bản Python) · `sample_check.py` · `landmarks/` địa danh lab chọn |
| `data/` (gitignored) | Gói + trung gian | `packs/<vùng>/<phiên bản>/` gói bất biến · `work/<phạm vi>/m1…m4` |
| `app/core/` | Shared core (B1) | `index.ts` = `renderTile(site, {tile, style, lang}) → SVG` · `chrome.ts` khung chung (nền, đường, xanh/nước, tiêu đề, bắc, thước, chân tấm) · `tiles/` từng tấm · `styles/` token Paper/Dark · `i18n.ts` chữ VI/EN. Không `fs`, không mạng, không đồng hồ → chạy Node/browser/Worker, cùng tham số ra cùng byte |
| `app/core/export3dm.ts` | .3dm (B2) | `export3dm(site, {rhino}) → Uint8Array`, **một file**: layer tiếng Anh, màu thang Dark. Khối LOD1 đùn ở `Existing::Buildings::<bậc>`, nhà không số = đường cong; **mặt phẳng** Ground (đĩa R + đệm, z −0,10) · Green / Water (z −0,05) · Roads (`road_area`, z 0) + `Roads::Centre lines`; Frame; `Proposal` rỗng tắt; mét, Earth anchor = tâm, nguồn + giấy phép + mức tin trong Document User Text, chiều cao / mức tin / nguồn từng khối trong Attribute User Text. Module rhino3dm do nơi gọi nạp (nạp wasm là I/O) |
| `app/cut/` | M6 cắt vùng (B4) | `cut.ts` = `cutSite(nguồn gói, geos, {lat, lon, r}) → Site context model` — bản TS của `cut_site.py`, từng phép GEOS như shapely · `geos.ts` bọc geos-wasm (GEOS 3.13 C API) · `wkb.ts` đọc/ghi WKB · `pyjson.ts` ghi JSON đúng kiểu `json.dumps` của Python (để so byte) · `http.ts` nguồn gói qua HTTP Range. Nguồn gói được truyền vào → không tự gọi mạng |
| `app/` (shell) | App shell (B4) | `index.html` + `main.ts` + `style.css` (Vite): M5 chọn khu đất trên bản đồ nền `basemap.pmtiles` (MapLibre GL 6 + giao thức pmtiles) — bấm điểm, tìm tên (gazetteer, gõ không dấu được), R 200–800 m → M6 → tấm Height (Paper/Dark, VI/EN) → tải .3dm / SVG / Site JSON. `cut/pick.ts` tìm tên + id khu đất dùng chung với MCP |
| `scripts/` | Công cụ | `render.ts` ghi SVG · `png.py` SVG → PNG (playwright) · `cut.ts` M6 TS từ gói local · `r2-push.ts` đẩy gói lên R2 |
| `tests/` | Kiểm | `validate.ts` + `gate.ts` (cổng phát hành chặn 6 kiểu gói hỏng) + `tiles.ts` + `export3dm.ts` (lệnh `npm test`) · `golden/` bản vàng tấm đã duyệt · `broken/cases.json` ca hỏng · `a3b-expected.json` số tính tay |
| `mcp/` | MCP (B7) | `server.ts` stdio (SDK chính thức) · `lib.ts` 7 tool là hàm thuần trên một phiên, gọi `app/core` + `app/cut` |
| `docs/` | Tài liệu | `schemas.md` giải thích 3 khuôn |

## Stack và lý do

- **TypeScript, chạy thẳng bằng Node ≥ 22.18** (type stripping, không cần bước build). Shared core phải chạy ở **cả trình duyệt lẫn Cloudflare Worker** (MCP import cùng core, SPEC vùng ⑤ ⑦) → một ngôn ngữ cho cả hai nơi là TS/JS. Chỉ dùng cú pháp TS "xoá được" (không enum, không namespace) để Node chạy trực tiếp; khi tới B1/B4 mới thêm bundler (Vite) cho app.
- **JSON Schema draft 2020-12 + Ajv 8** (MIT): chuẩn mở, đọc được bằng mọi ngôn ngữ (pipeline Python cũng validate được), Ajv chạy trong browser và Worker không cần `fs`/mạng. `strict` bật để bắt lỗi viết schema.
- **Hai lớp kiểm:** Ajv kiểm cấu trúc; `schema/index.ts` kiểm điều JSON Schema không nói được — vòng kín, id trùng, nguồn tham chiếu có thật, luật mức tin A/B/C của, bậc chiều cao khớp số, diện tích khớp footprint, số trong `summary` khớp danh sách, tỉ lệ mức tin = count/total. Mẫu hỏng ghi rõ phải bị lớp nào chặn.
- **Pipeline bằng Python** (duckdb + shapely + rasterio + pyproj): chỉ chạy trên máy lab, hệ sinh thái địa không gian Python mạnh nhất và các script thử (`thu-style`, `thu-api`) đã chạy được. Ranh giới giữa pipeline và core chỉ là file theo schema, nên khác ngôn ngữ không sao.
- `$id` của schema dùng `https://iandmsite.app/schema/1/…` làm định danh; tên miền chưa mua, Ajv không tải gì từ mạng.

## .3dm: rhino3dm ở 3 nơi (đo B2, 04.12.2026)

`rhino3dm` 8.35.0 (McNeel, MIT, WebAssembly): wasm 2,6 MB (gzip 1,0 MB). Mẫu Bến Thành (904 khối + 44 mặt phẳng + 386 đường cong) → file 3,58 MB, ~0,3 s ở Node.

| Nơi | Nạp wasm | Xuất | Cách nạp |
|---|---|---|---|
| Node 24 | ~40 ms | 50–90 ms | `await rhino3dm()` |
| Trình duyệt (Chromium 159) | 65 ms | 35 ms (thử 904 khối) | `rhino3dm()` từ `rhino3dm.module.js`, wasm cùng thư mục |
| Cloudflare Worker (workerd local, `wrangler dev`) | 60 ms | 22–47 ms (thử 904 khối) | import `.wasm` + `instantiateWasm`; che `globalThis.process` lúc khởi tạo; **vá 2 chỗ `new Function`** trong embind (`createJsInvoker`, `__emval_create_invoker`) thành closure vì Worker cấm eval. Gói 1,13 MB gzip (< 3 MB Free). Chưa thử trên Cloudflare thật; xuất tốn > 10 ms CPU (giới hạn gói Free) → MCP (B7) cần gói trả phí hoặc trả link để trình duyệt tự xuất |

Bản vá Worker làm ở B7 (script vá khi build, kiểm bằng `wrangler dev`). Hai lần xuất không giống byte: GUID đối tượng ngẫu nhiên (≈ 20 byte/đối tượng = GUID + CRC), nên kiểm theo nội dung.

## Quy ước dữ liệu

Toạ độ **mét cục bộ**, x đông, y bắc, gốc = tâm khu đất; `anchor` ghi EPSG (UTM 48N = 32648 cho TP.HCM) + toạ độ gốc để đổi về bản đồ. Hình học kiểu GeoJSON (vòng kín, điểm đầu = điểm cuối). Mức tin chung A/B/C/D/U. Giấy phép theo danh sách cho phép (SPDX); NC không có trong danh sách nên bị chặn.

## Số đo B3: gói vùng (04.12.2026)

Overture `2026-11-18.0` đã theo ranh hành chính 2025 (34 tỉnh, bỏ cấp quận): TP.HCM (land) = 6.727 km², 167 phường/xã/đặc khu, 14 mảnh (gồm Côn Đảo). Khu lõi = 24 phường mới tương ứng Q1, 3, 4, 5, 10, Bình Thạnh, Phú Nhuận cũ (52,4 km²).

**Đo thật, khu lõi** (`vn-hcm v2026.Q4-core`, 24 ô làm 0,02°, máy lab 24 luồng, mạng nhà):

| | Số | Thời gian |
|---|---|---|
| M1 tải (4 ô 0,1°: 812k nhà thô, 115 MB) | nhà trong vùng 134.338 · đường 22.901 · xanh 634 · nước 310 | 370 s (ô đầu 172 s, sau ~65–80 s/ô) |
| M2 ghép (Google 2.5D, 23 ô làm) | 100 % nhà có điểm ảnh; 126 đoạn đường có bề rộng Overture (0,1 %) | 110 s (4,4 s/ô) + gió 8 s |
| M3 kiểm | sửa hình 0 · bỏ < 2 m² 4 · ngầm 0 · trùng 11 → **134.323 nhà**, 130.548 có chiều cao (97,2 %) · A 188 (0,14 %) · B 86.800 (64,6 %) · C 47.335 (35,2 %) · cờ A khả nghi 3 | 5 s |
| M4 đóng gói + cổng | **25,2 MB**: buildings.parquet 15,3 · basemap.pmtiles 6,7 (164 ô z12–15) · roads 2,2 · gazetteer 0,8 (6.784 mục) · green + water 0,25 | 8 s |

**Ngoại suy ranh TP.HCM 2025** (chưa chạy; đếm thật số phần tử theo tâm bbox, còn byte và giây nhân theo tỉ lệ khu lõi):

| | Khu lõi (đo) | TP.HCM 2025 (ngoại suy) |
|---|---|---|
| Nhà / đường | 134k / 23k | **2,80 triệu** (đếm) / 333k (đếm) |
| Ô tải 0,1° / ô làm 0,02° | 4 / 23 | 94 / 1.549 (đếm) |
| GeoParquet nhà (114 B/nhà) | 15,3 MB | ~320 MB |
| PMTiles z12–15 (~50 B/nhà) | 6,7 MB | ~140 MB |
| Cả gói | 25,2 MB | **~0,5 GB** |
| M1 (~75 s/ô, chạy tuần tự) | 6 phút | ~2 giờ |
| M2 (~5 s/ô làm; đo đọc raster 4 ô ven: Củ Chi, Thủ Dầu Một, Bà Rịa, Cần Giờ 4,8–6,2 s) | 2 phút | ~2,2 giờ |
| M3 + M4 | 13 s | ~5 phút |
| Tổng tuần tự | ~8 phút | **~4–4,5 giờ** (chia 4 tiến trình theo ô: ~1–1,5 giờ) |

App không tải cả gói: GeoParquet xếp theo ô 0,02° (nhóm hàng 8.192, cột `bbox`) → trình duyệt đọc theo khoảng chỉ các nhóm quanh khu đất; PMTiles đọc theo ô. Nên gói 0,5 GB trên R2 vẫn dùng được (R2 Free 10 GB).

**Lệch Bến Thành B3 so với mẫu B0** (cùng Overture 2026-11-18.0, cùng cách p90): trong khung 935 → 934 nhà; A 6 → 5 · B 721 → 722 · C 208 → 207 · có số 904 = 904; 18 nhà đổi bậc; đường có tên 162 → 186. Lý do, đã kiểm từng cái:
1. **B0 lệch nửa điểm ảnh raster**: `chuan_bi.py` đọc cửa sổ số lẻ (`from_bounds` không làm tròn) nên toạ độ ảnh trượt ~0,28 m; tái lập cách B0 khớp 1.060/1.060 nhà. M2 căn đúng lưới 0,5 m → 213 nhà đổi chiều cao (|Δh| trung bình 0,09 m, 4 nhà > 1 m), 18 nhà qua ngưỡng bậc, 3 nhà C → B (nay có số).
2. Nhà A 1,13 m² cao 1 m (rác số hoá) bị M3 bỏ (< 2 m²).
3. 22 nhà ở 421–439 m (vùng đệm, ngoài khung): cache B0 tải với R 400 thay vì 440 nên thiếu; B3 đủ.
4. Tên đường lấy thẳng từ Overture `names.primary` thay vì ghép hình với bảng tên riêng.
Luật bỏ trùng ban đầu (chồng ≥ 80 % nhà nhỏ) xoá nhầm khối đế Saigon Centre 10.704 m² vì 2 tháp A nằm trọn trong nó → sửa thành ≥ 80 % nhà **lớn** (trùng thật phải cùng cỡ): 520 → 11 nhà trùng. Bản vàng tấm cập nhật theo mẫu mới.

**Điểm kiểm B2: tỉ lệ nhà có chiều cao theo quận cũ** (khu lõi; chi tiết từng phường `data/work/core/m3/coverage.csv`): Q1 97,2 % · Q3 98,0 % · Q4 97,0 % · Q5 98,2 % · Q10 97,4 % · Bình Thạnh 96,2 % · Phú Nhuận 98,4 %. Manifest ghi đủ nguồn, phiên bản, giấy phép từng lớp, tỉ lệ A/B/C.

**Điểm kiểm B3** (≥ 30 nhà thật, ≥ 70 % đúng ±1 tầng): **chưa kiểm**. Danh sách 50 nhà trong 1,5 km quanh chợ Bến Thành ở `docs/kiem-b3/doi-chieu-chieu-cao.csv` (35 nhà B chia đều 5 bậc, 3 nhà A khả nghi 0,3–1 m, 8 nhà A, 4 nhà C), có link Street View; cột `so_tang_dem` để người kiểm điền.

**Ghi nhận cho mốc sau:** Overture có `num_floors` ở 753 nhà khu lõi (3.751 toàn TP) nhưng `height` chỉ 188 (430): luật A hiện chỉ dùng `height` → có thể nâng thêm ~560 nhà lên A nếu Anh cho tính chiều cao từ số tầng. Bề rộng đường thật (Overture `width_rules`) chỉ 0,1 % đoạn → mặt đường vẫn mức C. Gió: ERA5 qua Open-Meteo (CC BY 4.0, API miễn phí cho dùng phi thương mại), 3 điểm 0,25° cho khu lõi.

## Số đo B4: app shell + M6 bản TS (04.12.2026)

**Thư viện** (bản phát hành ≥ 2 tuần, ghim chính xác): `hyparquet` 1.33.1 + `hyparquet-compressors` 1.1.3 (đọc GeoParquet ZSTD theo nhóm hàng, MIT) · `geos-wasm` 3.1.1 (GEOS 3.13.0, LGPL-2.1, wasm nhúng sẵn trong JS) · `proj4` 2.23.0 (UTM, MIT) · `maplibre-gl` 6.19.0 (BSD-3) + `pmtiles` 4.5.0 (BSD-3) · `vite` 8.3.8. Chọn hyparquet thay duckdb-wasm: chỉ cần đọc vài nhóm hàng theo thống kê `bbox`, không cần SQL; duckdb-wasm nặng hơn nhiều MB.

**M6 TS so với `cut_site.py`** (`tests/cut.ts`, `scripts/cut.ts`):
- Bến Thành R 400: mọi id, số đếm, mức tin, bậc, tên, bề rộng, `summary` **giống hệt**; 3 trên ~100 nghìn số toạ độ lệch (1 đỉnh vòng tròn lệch 1 ulp, 2 số của 1 đỉnh `road_area` lệch 0,37 m). Gốc: GEOS dựng vòng cung bằng sin/cos, libm của WebAssembly khác libm native 1 ulp → simplify chọn đỉnh khác. **Không giống byte được** chừng nào hai bên còn khác libm; kiểm theo nội dung (≤ 10 số lệch, ≤ 0,5 m).
- 8 điểm ngẫu nhiên R 200–800: giá trị ngoài toạ độ khớp hết (1 nhà lệch diện tích 0,01 m²), toạ độ lệch tối đa 0,41 m (đỉnh `road_area`).
- Trình duyệt (Chrome) ra **giống byte** bản Node TS (cùng V8 + cùng wasm).
- `cut_site.py` ghi `radius_m` là `300.0` khi R truyền qua dòng lệnh (argparse `type=float`), mặc định là `400` → so byte điểm khác Bến Thành luôn lệch chỗ này; không ảnh hưởng nội dung.

**Byte tải / thời gian cắt** (gói lõi, nhóm hàng 8.192, đo Node; trình duyệt tương đương):

| Điểm | R | Nhà | Đọc | Nhóm hàng nhà | Cắt |
|---|---|---|---|---|---|
| Bến Thành 10.7725, 106.698 | 400 | 1.088 | 9,1 MB | 6/17 | 470–780 ms (trình duyệt 784 ms + nạp GEOS 359 ms lần đầu) |
| 10.7604, 106.6667 | 200 | 553 | 6,7 MB | | 313 ms |
| 10.8035, 106.7186 | 800 | 5.447 | 7,9 MB | | 1.323 ms |
| 10.7952, 106.6823 | 500 | 3.349 | 10,3 MB | | 685 ms |
| 12 điểm ngẫu nhiên | 200–800 | 4.689 tổng | | | 129 ms / lần (TB) |

Tấm Height dựng 16–27 ms; .3dm Bến Thành trong trình duyệt 3,59 MB, 575 ms (nạp rhino3dm lần đầu thêm ~100 ms).

**Byte tải còn cao (6–10 MB / khu đất)** vì nhóm hàng 8.192 nhà phủ dải rộng hơn khu đất nhiều: đường đọc cả 3/3 nhóm (2,6 MB). Thử viết lại cùng thứ tự với nhóm 2.048 → 6,5 MB, 1.024 → 5,5 MB; giảm ít vì thứ tự `work_cell` (ô 0,1°) gom nhà xa nhau vào chung nhóm. Đề xuất cho gói kế (A, cả TP): xếp theo ô nhỏ (0,005°) hoặc đường cong Hilbert + nhóm 1.024–2.048 hàng → ước 1–2 MB / khu đất. Chưa đổi gói lõi (đã phát hành, bất biến).

**Lỗi tìm ra khi thử điểm bất kỳ (sửa cả `cut_site.py` lẫn TS, mẫu Bến Thành không đổi):**
1. Cổng ngữ nghĩa từ chối nhà 29,99 m² mức C vì khu đất đo lại thành 30,02 m² (toạ độ làm tròn cm quanh gốc mới) → ngưỡng 30 m² trong `schema/index.ts` nay so với cùng dung sai 1 % như phép kiểm `area_m2`.
2. Cắt nước / xanh / đường sát vòng tròn đôi khi ra `GeometryCollection` (mặt + đoạn chạm biên) → `only()` giữ đúng số chiều của lớp.
3. Điểm không có đường nào trong tầm (rìa gói) → `road_area` rỗng sai khuôn → bỏ `road_area` (không bắt buộc trong schema).

**Dev server:** `publicDir` của Vite trỏ `data/` khi `npm run dev` → `/packs/<vùng>/<phiên bản>/…` trả 206 Range như R2 sẽ trả; đổi gốc bằng `?pack=<url>`. MapLibre 6 phải bỏ khỏi `optimizeDeps` (worker nạp bằng `new URL(…, import.meta.url)`). `npm run build` → `out/app/` (geos-wasm và rhino3dm tách chunk nạp khi cần; bundle chính 1,6 MB).


## Số đo B5 đợt 1: thư viện tấm (04.12.2026)

12 tấm trong Shared core (`app/core/tiles/`, đăng ký ở `app/core/index.ts` `TILES` + `TILE_INFO`): **có dữ liệu** Buildings · Height · High-rise · Low-rise · Green & water · Roads · Wind rose · Data confidence; **không có dữ liệu mở ở VN** Zoning · Special districts · Cadastral · Plot size (thẻ lý do + cách thay, nền nhà mờ để định vị). Phần dùng chung: `app/core/parts.ts` (nhóm nhà, chú giải chỉ ghi thứ có trên tấm, diện tích hợp trong khung bằng quét dòng, chiều dài trong khung cắt chính xác). Tham số tấm: `renderTile(site, {tile, style, lang, params})` — `threshold_m` (High-rise mặc định 28 m ≈ ≥ 9 tầng, Low-rise 14 m ≈ ≤ 4 tầng, quy ước tầng theo tên bậc Q25), `season` (year · dry · wet).

**Gió vào Site context:** `wind` (tuỳ chọn trong schema) = điểm ERA5 gần tâm nhất của `wind.json` trong gói (công thức km giống nhau ở `cut_site.py` và `app/cut/cut.ts`); Bến Thành lấy ô 10,795 N 106,698 E, cách 2,5 km. `tests/cut.ts` vẫn khớp Python (3 số toạ độ lệch libm như B4).

**Kiểm (`npm test`, phần tiles):** 172 dòng PASS. A3 so với số tính **độc lập bằng shapely** (`scripts/b5_expected.py` → `tests/b5-expected.json`): mật độ xây dựng 144.560 / 144.557,8 m² (28,8 %), cây xanh 36.351 / 36.351,7 m² (vùng chồng tính một lần; tổng cộng dồn là 76.034 m² — vì vậy phải hợp vùng), 5 cấp đường khớp số đoạn và km (≤ 6 m), cao tầng 41, thấp tầng 562, mức tin A 5 · B 722 · C 207, tỉ lệ 5 cấp tốc độ gió và hướng chủ đạo. Thử ngược: cài sai 2 số mong đợi → 8 FAIL đúng chỗ. C3 giống byte 48/48. Height vẫn giống byte bản vàng B1. Bản vàng 11 tấm mới: chờ Anh duyệt (A1).

**Trình duyệt thật** (`py -3.12 scripts/app_b5_check.py <thư mục> <lon> <lat> [r]`, dev server :5178): Bến Thành và Thảo Cầm Viên (10,787 N 106,7065 E) — 12 tấm mỗi tấm 29–55 ms từ bấm tới SVG, tải "SVG cả bộ (.zip)" 12 file (zip lưu không nén, `app/zip.ts`, ~50 ms, CRC đúng), 0 lỗi trang. Ảnh duyệt: `../duyet/b5/` (dựng bằng `scripts/b5_sheets.py`).

**Còn lại của B5:** Building use (mức C), Public facilities, Trees, Terrain (cần thêm dữ liệu vào gói) · Walking 5/10/15', City block, Density, Sun hours (bộ tính M7).

## Số đo B5 đợt 2: Building use · Public facilities · Trees · Terrain (04.12.2026)
Pipeline thêm bước **M3b** (`pipeline/m3b_layers.py`, chạy sau M3; luật / ngưỡng ở `config.py`), M1 tải thêm Overture `places` (≥ 0,5, còn hoạt động) + `land_use` đủ lớp + raster Meta CHM 1 m (ô z9 `132230111`, 398 MB) và Copernicus GLO-30 (ô 1°). Gói lõi dựng lại (gói trước đợt 2 dời sang `data/work/_goi-cu/`), 28,7 MB.

| Lớp | Luật | Khu lõi | Bến Thành R 400 m |
|---|---|---|---|
| Công năng nhà (`use`) | nhãn Overture trên nhà → A; không có thì POI ≥ 0,7 trong nhà / nhà gần nhất ≤ 5 m, đa số phiếu → C | nhãn 2.199 · POI 14.088 · không rõ 118.036 / 134.323 (chỉ trong footprint: 6.314 → nới 5 m vì POI hay đặt ở mép đường) | 365 / 934 nhà biết công năng; thương mại 59,7 % |
| Công trình công cộng | thửa land_use / nhà gắn nhãn → A (có ranh); POI ≥ 0,8 thuộc danh sách "nơi công cộng" (`FAC_FROM_PLACE`) → C (điểm); POI trong thửa / nhà cùng loại bỏ | 2.014 | 23 trong khung, trường gần nhất 220 m |
| Tán cây | CHM ≥ 5 m (FAO), bỏ phần trong footprint nhà, 3 bậc 5–10 / 10–20 / ≥ 20 m, mảng ≥ 4 m² | 21.527 mảng, 2,90 km² (5,4 %); bỏ trên mái 0,18 km² | 8,5 % khung, tập trung Tây Nam |
| Địa hình | DSM → mặt đất ước = min 150 m + TB 3×3 (mức D); cắt: lưới cục bộ 30 m nội suy song tuyến; tấm: chênh p95 − p5 < 15 m → "Đất phẳng" | 200 điểm ngẫu nhiên R 400: chênh ước tối đa 11,4 m (nhà + sai số DEM) → cả khu lõi "phẳng" | chênh ước 7,7 m, mặt đất 3–11 m |

- Cắt khu đất (M6): Python và TS khớp (giá trị giống hệt, lưới địa hình 0 / 961 lệch, toạ độ 4 số ≤ 0,37 m). Byte đọc / khu đất tăng 6–10 → **9–13 MB** (tán cây + địa hình). Bến Thành: app 0,7 s cắt.
- Tấm vùng đồi kiểm bằng mẫu chỉ có địa hình `schema/samples/site-context.nui-lon-terrain.json` (Núi Lớn, Vũng Tàu, R 800 m, `scripts/terrain_sample.py`): chênh 208 m, đồng mức 20 m, đường cái 100 m có ghi số.
- 8 tấm đợt 1 vẽ từ mẫu mới giống từng byte mẫu cũ (cổng ảnh đợt 1 vẫn đúng). Chân tấm: dòng nguồn dài tự xuống hàng (Copernicus, Meta & WRI).
- Chưa làm: gói ranh đầy đủ cần ghép nhiều ô DEM (M3b dừng có báo) và nhiều ô CHM; ngày ảnh CHM đọc ra giá trị 19 (đoán là 2019, chưa kiểm tài liệu Meta).

## Số đo B5 đợt 3: M7 bộ tính — Density · City block · Walking · Sun hours (04.12.2026)
Bộ tính nằm trong Shared core `app/core/m7/` (thuần TS, không mạng / đồng hồ): `walk.ts` (Dijkstra trên đỉnh đường, 80 m/phút, bỏ motorway), `blocks.ts` (cắt khung bằng đường cấp 1–4: cắt đoạn vào đĩa R + vòng khung 360 cạnh → tách giao cắt → bỏ đầu cụt → dò mặt đồ thị phẳng; ô dùng > 0,5 m vòng khung = "bị khung cắt"), `density.ts` (nhà theo trọng tâm, tầng = cao / 3,3 làm tròn ≥ 1; **đảo giao thông** = mặt không nhà và < 1.000 m² hoặc độ gọn 4πA/P² < 0,3), `sun.ts` (vị trí mặt trời NOAA + khúc xạ, bóng lăng trụ nhà quét theo h / tan(cao độ), ô 4 m, bước 10 phút, quay phương vị theo hội tụ kinh tuyến UTM; 4 ngày 21/3 · 21/6 · 23/9 · 21/12, mặc định 21/12).
- Kiểm độc lập `scripts/m7_expected.py` (networkx · shapely polygonize · Ladybug Sunpath `scripts/m7_sun_ladybug.py` + tia chính xác) → `tests/m7-expected.json`. Bến Thành: đi bộ 40,5 % đường < 5 phút, xa nhất 9,7 phút, km từng dải lệch ≤ 10 m · 76 mặt = 22 ô đủ (trung vị 0,91 ha) + 20 bị cắt + 34 đảo, khớp từng lớp · HSSDĐ gộp 2,47, tổng sàn 1.243.625 m² khớp, lớp FAR khớp · **A4 giờ nắng** 276 điểm × 4 ngày: 100 % trong 10 %, lệch trung bình 0,5–0,7 phút, tệ nhất 10 phút (1 bước).
- Thời gian vẽ (Node): Density ~20 ms · Ô phố ~12 ms · Đi bộ ~20 ms · Giờ nắng ~550 ms (lưới nhớ theo khu đất + ngày, panel app dùng lại). SVG 87–243 KB.
- App thật: Bến Thành Paper + Thảo Cầm Viên Dark, 16 tấm dữ liệu + 4 không dữ liệu, 0 lỗi console. Thảo Cầm Viên chỉ 1 ô đủ (vườn thú là một ô lớn bị khung cắt) — đúng dữ liệu.
- Giới hạn ghi trên tấm: đi bộ chỉ có đường trong khung + đệm 40 m, thiếu hẻm (mức C); ô phố theo tim đường, chưa trừ lòng đường; giờ nắng chỉ bóng nhà trong khung + đệm 40 m, không tính cây, nhà không chiều cao không đổ bóng.

## Lệnh phát triển và kiểm MCP (B7)

```
npm run render     # ghi SVG các tấm vào out/ (xem); py -3.12 scripts/png.py out/*.svg → PNG
npm run 3dm        # ghi out/<site>.3dm (1 file: layer tiếng Anh, màu thang Dark)
npm run golden     # ghi bản vàng tests/golden/ — CHỈ sau khi đã duyệt tấm bằng mắt (A1)
npm run dev        # app shell (B4) ở http://localhost:5178 — phục vụ data/ tại /packs/… (có Range), cần gói đã dựng
npm run cut        # M6 bản TS: cắt Bến Thành từ gói, so byte với mẫu Python (thêm --lat --lon --r --out để cắt điểm khác)
```

Kiểm: `node tests/mcp.ts` (nằm trong `npm test`) gọi server qua stdio như Claude: 88/88 bản vàng giống byte · cắt qua MCP = đường app (3 khu) · describe = tấm Tổng quan (hiện trạng + đề xuất) · .3dm đọc lại có layer Proposal · lỗi đúng mã. So với app thật trong trình duyệt: `py -3.12 scripts/b7_app_tiles.py out/b7-app` → `node scripts/b7_compare.ts out/b7-app` (144/144) · `--proposal` + `b7_app_tiles.py --link` (20/20). Rhino 8: `bash scripts/b7_rhino.sh [file.3dm]`. Ảnh cổng: `scripts/b7_gate.py`.
`npm test` có thêm `tests/cut.ts` (M6): Bến Thành bản TS khớp `cut_site.py` + 12 điểm ngẫu nhiên qua cổng schema; không có gói local thì bỏ qua.

## Số đo B10 ô 7: tự dựng vùng theo tỉnh (06.12.2026)
`pipeline/run.py --tinh "<tỉnh>" [--o 0.1]` · `--tam lon,lat [--o 0.1]`: ranh tỉnh Overture divisions (34 tỉnh, mã ISO 3166-2 → id `vn-<mã>`, VN-SG giữ `vn-hcm`), danh sách tỉnh cache `data/work/src/vn_regions_<release>.json`; spec phạm vi ở `data/work/<scope>/scope.json` (`config.region_spec`), múi UTM theo kinh độ (`IANDM_EPSG`, Đà Nẵng 32649). `run.py` chạy thêm M3b (trước đây phải chạy tay; M4 cần `m3/layers.json`). Sửa 4 chỗ chỉ lộ ra ngoài TP.HCM: danh mục Google 2.5D phân trang (1.174 manifest, 32649 ở trang 2) · ô M2 không có nhà ghi file rỗng đủ cột · M3b trees bỏ ô chỉ chạm mép · M3b terrain ghép nhiều ô DEM 1° (M1 tải theo vùng + đệm 0,02°, ô biển 404 thì bỏ qua). Phạm vi ô: M1 chỉ tải ô có phần giao diện tích > 0 (core | full giữ nguyên). Đường core: EPSG 32648, 4 ô, cùng ô DEM — không đổi.
Đo một ô sạch `--tam 108.25,15.95` (`vn-dn/v2026.Q4-e1082n159`): 549,5 s (M1 357 · M2 86 · M3 2,6 · M3b 99,5 · M4 4,8), raster tán 3 ô 1.151 MB trong 144 s, gói 21,7 MB, 116.474 nhà (A 15 · B 66.200 · C 50.259). App: dev server liệt kê mọi gói ở `/packs/index.json`; điểm trong gói khác → mở gói đó; ngoài mọi gói → thẻ "Khu này chưa có dữ liệu" (lệnh `--tam`). Ô `e1082n160` mở trong app: tải 11,4 MB, cắt 1,26 s, 18 tấm.
