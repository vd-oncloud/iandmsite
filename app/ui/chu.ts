// Interface words, VI / EN (approved word table, UX round 5). Phase 2 of B10 moves every app string here.
// Rule: descriptions are noun phrases (no verbs, no sentences); button labels 1–3 words.
// GROUPS: [icon, [name VI, name EN], tiles: [core id, name VI, name EN, description VI, description EN][]]
export const GROUPS: [string, [string, string], [string, string, string, string, string][]][] = [
  ["◎", ["Tổng quan khu đất", "Site overview"], [["overview", "Tổng quan khu đất", "Site overview", "Vị trí, ranh và bối cảnh", "Location, boundary, context"]]],
  ["▥", ["Hình khối", "Built form"], [
    ["buildings", "Hình khối công trình", "Building massing", "Dấu chân và khoảng trống", "Footprints and open space"],
    ["height", "Tầng cao công trình", "Building height", "Phân bố tầng cao", "Height distribution"],
    ["highrise", "Công trình cao tầng", "High-rise buildings", "Nhà cao từ 28 m", "Buildings over 28 m"],
    ["lowrise", "Công trình thấp tầng", "Low-rise buildings", "Nhà thấp dưới 14 m", "Buildings under 14 m"],
    ["density", "Hệ số sử dụng đất", "Floor area ratio", "Diện tích sàn theo ô phố", "Floor area per block"]]],
  ["◧", ["Sử dụng đất", "Land use"], [
    ["use", "Chức năng tầng trệt", "Ground-floor use", "Phân loại theo dữ liệu mở", "Open-data use classes"],
    ["facilities", "Công trình công cộng", "Public facilities", "Giáo dục, y tế, hành chính", "Education, health, civic"]]],
  ["❦", ["Hạ tầng và cảnh quan", "Streets and landscape"], [
    ["green", "Cây xanh và mặt nước", "Green and water", "Hệ thống không gian mở", "Open space system"],
    ["trees", "Độ che phủ tán cây", "Tree canopy", "Tỷ lệ phủ, ảnh vệ tinh", "Canopy share, satellite imagery"],
    ["roads", "Mạng lưới đường", "Street network", "Phân cấp giao thông", "Road hierarchy"],
    ["block", "Ô phố", "City blocks", "Kích thước và hình dạng", "Size and shape"],
    ["terrain", "Địa hình", "Terrain", "Cao độ nền tự nhiên", "Ground elevation"],
    ["wind", "Hoa gió", "Wind rose", "Tần suất gió theo hướng", "Wind frequency by direction"]]],
  ["☀", ["Vi khí hậu và tiếp cận", "Microclimate and access"], [
    ["sun", "Số giờ nắng", "Sun hours", "Nắng trực tiếp mặt đất, 21/12", "Ground sunlight, 21 Dec"],
    ["shadow", "Bóng đổ", "Shadows", "Bóng công trình theo giờ", "Building shadows by hour"],
    ["walking", "Bán kính đi bộ", "Walking radius", "Phạm vi 5, 10, 15 phút", "5, 10, 15-minute reach"]]],
  ["◔", ["Độ tin cậy dữ liệu", "Data confidence"], [["confidence", "Độ tin cậy dữ liệu", "Data confidence", "Mức tin A–C từng nhà", "A–C rating per building"]]],
];
export const TILE_ROWS = GROUPS.flatMap((g) => g[2]);
// nhãn giao diện: [VI, EN]
export const UI: Record<string, [string, string]> = {
  app_sub: ["Phân tích khu đất", "Site analysis"],
  search: ["Tìm tấm", "Search"],
  sec_an: ["Phân tích", "Analysis"],
  sec_de: ["Thiết kế", "Design"],
  diagram: ["Diagram tách lớp", "Exploded diagram"],
  massing: ["Khối đề xuất", "Proposed massing"],
  new: ["Mới", "New"],
  export_set: ["Xuất bộ tấm", "Export set"],
  dark: ["Chế độ tối", "Dark mode"],
  lang: ["Ngôn ngữ", "Language"],
  change: ["Đổi", "Change"],
  site: ["Lê Lợi, TP.HCM", "Le Loi, HCMC"],
  tiles: ["tấm", "sheets"],
  collapse: ["Thu gọn", "Collapse"], expand: ["Mở rộng", "Expand"],
  prev: ["Tấm trước", "Previous sheet"], next: ["Tấm sau", "Next sheet"],
  soon: ["Đang dựng", "Coming soon"],
  // chọn khu đất
  pick_title: ["Chọn khu đất", "Choose a site"],
  pick_sub: ["Bấm lên bản đồ hoặc gõ tên đường, địa danh.", "Click the map or type a street or place name."],
  shape: ["Hình khung", "Frame"], circle: ["Tròn", "Circle"], square: ["Vuông", "Square"],
  radius: ["Bán kính", "Radius"], analyze: ["Phân tích khu đất", "Analyse site"],
  back_set: ["Về bộ tấm đang xem", "Back to the sheets"],
  // panel phân tích
  on_sheet: ["Hiện trên tấm", "Show on sheet"],
  t_hatch: ["Đánh dấu nhà thiếu số liệu", "Mark missing heights"],
  t_base: ["Đường, cây xanh, mặt nước", "Roads, green, water"],
  t_floors: ["Ghi số tầng", "Floor labels"],
  date: ["Ngày", "Date"],
  add_layer: ["Thêm lớp", "Add layer"],
  test_mass: ["Thử khối", "Test massing"],
  // diagram
  tpl: ["Mẫu", "Template"], tpl_v: ["Các lớp hiện trạng", "Existing layers"],
  active: ["Lớp đang dùng", "Active layers"], drag: ["kéo đổi thứ tự", "drag to reorder"],
  avail: ["Lớp có sẵn", "Available layers"], need_lock: ["cần chốt khối", "needs locked massing"],
  by_height: ["theo tầng cao", "by height"],
  layout: ["Bố cục", "Layout"], spacing: ["Khoảng cách lớp", "Layer spacing"], auto: ["Tự động", "Auto"],
  view: ["Hướng nhìn", "View"], sw: ["Tây Nam", "SW"], se: ["Đông Nam", "SE"], orbit: ["Tự xoay", "Orbit"],
  legend: ["Nhãn và chú giải", "Labels and legend"],
  add_set: ["Vào bộ tấm", "Add to set"], export_img: ["Xuất ảnh", "Export image"],
  art_t: ["Lê Lợi, TP.HCM: lớp hiện trạng", "Le Loi, HCMC: existing layers"],
  art_s: ["Axo hướng Tây Nam · R 400 m", "Southwest axonometric · R 400 m"],
  L_bld: ["Công trình", "Buildings"], L_road: ["Mạng lưới đường", "Street network"],
  L_gw: ["Cây xanh và mặt nước", "Green and water"], L_gr: ["Nền và vị trí khu đất", "Ground and site"],
  lg_ramp: ["thấp tầng → cao tầng", "low-rise → high-rise"],
  lg_major: ["đường chính", "major"], lg_minor: ["đường nhánh", "minor"],
  lg_park: ["công viên", "park"], lg_tree: ["tán cây", "canopy"], lg_water: ["mặt nước", "water"],
  lg_site: ["tâm khu đất, vòng R 400 m", "site centre, R 400 m ring"],
  // chọn khu đất: ô tìm, gợi ý, chip quận
  q_ph: ["Lê Lợi, Pasteur, chợ Bến Thành", "Le Loi, Pasteur, Ben Thanh Market"],
  find: ["Tìm", "Search"],
  hint0: ["Bấm vào bản đồ, gõ tên đường / địa danh, hoặc kéo chấm đỏ để dời khu đất.", "Click the map, type a street or place, or drag the red dot to move the site."],
  picked: ["Điểm đã chọn", "Selected point"],
  city: ["TP.HCM", "HCMC"],
  pack: ["Gói", "Pack"],
  out_pack: ["ngoài gói", "outside pack"],
  hit_landmark: ["địa danh", "landmark"],
  // thanh bên, xuất
  close: ["Đóng", "Close"],
  dl_zip: ["SVG cả bộ (.zip)", "All sheets, SVG (.zip)"],
  dl_svg: ["SVG tấm đang xem", "Current sheet, SVG"],
  dl_png: ["PNG tấm đang xem", "Current sheet, PNG"],
  dl_3dm: ["Model .3dm", "Model .3dm"], dl_3dm_s: ["khối nhà, đường, cây, nước", "buildings, roads, green, water"],
  dl_json: ["Site JSON", "Site JSON"], dl_json_s: ["dữ liệu đã cắt", "cut data"],
  // bảng phải: công tắc tấm
  th_high: ["Ngưỡng cao tầng", "High-rise threshold"], th_low: ["Ngưỡng thấp tầng", "Low-rise threshold"],
  season: ["Mùa", "Season"], s_year: ["Cả năm", "Year"], s_dry: ["Mùa khô", "Dry season"], s_wet: ["Mùa mưa", "Wet season"],
  t_context: ["Nhà mờ làm nền", "Faded context buildings"],
  t_labels: ["Nhãn", "Labels"], l_value: ["Ghi số", "Values"], l_num: ["Đánh số", "Numbered"],
  t_units: ["Đơn vị nhãn", "Label units"], u_m: ["Mét", "Metres"], u_fl: ["Tầng", "Floors"],
  floors: ["tầng", "floors"],
  // cắt: 5 bước
  st_0: ["Nạp bộ tính", "Loading engine"], st_1: ["Tải + cắt khu đất", "Download and cut"], st_2: ["Tính số tổng quan", "Site figures"],
  st_3: ["Vẽ tấm", "Drawing sheets"], st_4: ["Thu nhỏ chỉ mục", "Thumbnails"],
  load_3dm: ["Nạp rhino3dm (WebAssembly)…", "Loading rhino3dm (WebAssembly)…"],
};
/** Messages with values: {name} is filled in by tf(). */
export const MSG: Record<string, [string, string]> = {
  out_pack: ["Điểm {p} nằm ngoài gói {v} (khung nét đứt) — chọn trong khung.", "Point {p} is outside pack {v} (dashed frame); pick inside the frame."],
  chip_out: ["Gói {v} chỉ có khu lõi; {n} sẽ có khi dựng gói toàn TP", "Pack {v} covers the core area only; {n} comes with the full-city pack"],
  hit_road: ["đường · cấp {l}", "road · level {l}"],
  on_road: ["Chấm đỏ đang nằm trên tim đường {n} — kéo chấm vào đúng lô đất của bạn (hoặc bấm vào lô) rồi mới Phân tích khu đất.",
    "The red dot is on the centre line of {n}; drag it onto your plot (or click the plot) before Analyse site."],
  not_found: ["Không tìm thấy \"{q}\" trong gói {v}.", "No match for \"{q}\" in pack {v}."],
  fl_hi: ["{v} m · ≥ {n} tầng", "{v} m · ≥ {n} floors"], fl_lo: ["{v} m · ≤ {n} tầng", "{v} m · ≤ {n} floors"],
  cutting: ["Đang cắt trong vòng R {r} m quanh {p} · tấm nào xong hiện tấm đó.", "Cutting R {r} m around {p} · each sheet appears when ready."],
  foot: ["Khu đất {id} · gói {pk} · tải {mb} MB · cắt {ms} ms · {n} tấm {tms} ms", "Site {id} · pack {pk} · {mb} MB downloaded · cut {ms} ms · {n} sheets {tms} ms"],
  foot_geos: [" · nạp GEOS {t} ms", " · GEOS load {t} ms"],
  err_cut: ["Lỗi khi cắt: {e}", "Cut failed: {e}"],
  err_png: ["Lỗi PNG: {e}", "PNG failed: {e}"],
  err_dl: ["Lỗi tải {k}: {e}", "Download failed ({k}): {e}"],
  err_link: ["Link Đề xuất hỏng: {e}", "Broken proposal link: {e}"],
  zip_n: ["{n} tấm SVG", "{n} SVG sheets"],
  zip_p: [" (gồm {p} tấm Đề xuất)", " (incl. {p} proposal sheets)"],
  zip_ht: [" · chỉ Hiện trạng — Chốt khối để kèm tấm Đề xuất", " · existing only; lock the massing to include proposal sheets"],
};
/** District chips: place names stay Vietnamese in EN except where a word needs translating. */
export const CHIP_EN: Record<string, string> = { "Quận 3 cũ": "Old District 3" };
export const t = (k: string, en: boolean) => UI[k][en ? 1 : 0];
export const tf = (k: string, en: boolean, v: Record<string, string | number> = {}) =>
  MSG[k][en ? 1 : 0].replace(/\{(\w+)\}/g, (_, x) => String(v[x] ?? `{${x}}`));
