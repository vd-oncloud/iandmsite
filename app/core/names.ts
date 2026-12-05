// Sheet names, VI / EN: the approved word table (UX round 5). One source for the app sidebar and panel
// (app/ui/chu.ts), the name printed on each tile (i18n.ts titles) and the MCP catalogue (TILE_INFO).
// Rule: descriptions are noun phrases, about 6 Vietnamese words / 5 English words, never repeating the sheet name.
export type Bi = [vi: string, en: string];
export type SheetRow = { id: string; name: Bi; desc: Bi };
export type SheetGroup = { name: Bi; tiles: SheetRow[] };

const r = (id: string, vi: string, en: string, dvi: string, den: string): SheetRow => ({ id, name: [vi, en], desc: [dvi, den] });

/** Sidebar order = reading order of the set. */
export const SHEET_GROUPS: SheetGroup[] = [
  { name: ["Tổng quan khu đất", "Site overview"], tiles: [r("overview", "Tổng quan khu đất", "Site overview", "Vị trí, ranh và bối cảnh", "Location, boundary, context")] },
  { name: ["Hình khối", "Built form"], tiles: [
    r("buildings", "Hình khối công trình", "Building massing", "Dấu chân và khoảng trống", "Footprints and open space"),
    r("height", "Tầng cao công trình", "Building height", "Phân bố tầng cao", "Height distribution"),
    r("highrise", "Công trình cao tầng", "High-rise buildings", "Nhà cao từ 28 m", "Buildings over 28 m"),
    r("lowrise", "Công trình thấp tầng", "Low-rise buildings", "Nhà thấp dưới 14 m", "Buildings under 14 m"),
    r("density", "Hệ số sử dụng đất", "Floor area ratio", "Diện tích sàn theo ô phố", "Floor area per block")] },
  { name: ["Sử dụng đất", "Land use"], tiles: [
    r("use", "Chức năng tầng trệt", "Ground-floor use", "Phân loại theo dữ liệu mở", "Open-data use classes"),
    r("facilities", "Công trình công cộng", "Public facilities", "Giáo dục, y tế, hành chính", "Education, health, civic")] },
  { name: ["Hạ tầng và cảnh quan", "Streets and landscape"], tiles: [
    r("green", "Cây xanh và mặt nước", "Green and water", "Hệ thống không gian mở", "Open space system"),
    r("trees", "Độ che phủ tán cây", "Tree canopy", "Tỷ lệ phủ, ảnh vệ tinh", "Canopy share, satellite imagery"),
    r("roads", "Mạng lưới đường", "Street network", "Phân cấp giao thông", "Road hierarchy"),
    r("block", "Ô phố", "City blocks", "Kích thước và hình dạng", "Size and shape"),
    r("terrain", "Địa hình", "Terrain", "Cao độ nền tự nhiên", "Ground elevation"),
    r("wind", "Hoa gió", "Wind rose", "Tần suất gió theo hướng", "Wind frequency by direction")] },
  { name: ["Vi khí hậu và tiếp cận", "Microclimate and access"], tiles: [
    r("sun", "Số giờ nắng", "Sun hours", "Nắng trực tiếp mặt đất, 21/12", "Ground sunlight, 21 Dec"),
    r("shadow", "Bóng đổ", "Shadows", "Bóng công trình theo giờ", "Building shadows by hour"),
    r("walking", "Bán kính đi bộ", "Walking radius", "Phạm vi 5, 10, 15 phút", "5, 10, 15-minute reach")] },
  { name: ["Độ tin cậy dữ liệu", "Data confidence"], tiles: [r("confidence", "Độ tin cậy dữ liệu", "Data confidence", "Mức tin A–C từng nhà", "A–C rating per building")] },
];

/** The four sheets Vietnam has no open data for: printed with the reason, not in the sidebar. */
export const NODATA_NAMES: Record<string, { group: Bi; name: Bi }> = {
  zoning: { group: ["Quy hoạch", "Zoning"], name: ["Quy hoạch sử dụng đất", "Land-use zoning"] },
  special: { group: ["Khu đặc biệt", "Special districts"], name: ["Khu bảo tồn, khu đặc thù", "Heritage and special districts"] },
  cadastral: { group: ["Địa chính", "Cadastral"], name: ["Thửa đất", "Land parcels"] },
  plot: { group: ["Diện tích lô", "Plot size"], name: ["Diện tích lô đất", "Plot size"] },
};

export const SHEETS: Record<string, SheetRow & { group: Bi }> = Object.fromEntries(
  SHEET_GROUPS.flatMap((g) => g.tiles.map((t) => [t.id, { ...t, group: g.name }])));

const L = (lang: "vi" | "en") => (lang === "en" ? 1 : 0);
/** Name of a sheet as printed on the tile and listed by the app / MCP. */
export const sheetName = (id: string, lang: "vi" | "en") => (SHEETS[id] ?? NODATA_NAMES[id]).name[L(lang)];
/** Small line above the name on the tile: the group; a group of one sheet (same words) prints the description instead. */
export function sheetKicker(id: string, lang: "vi" | "en"): string {
  const s = SHEETS[id];
  if (!s) return NODATA_NAMES[id].group[L(lang)];
  return s.group[0] === s.name[0] ? s.desc[L(lang)] : s.group[L(lang)];
}
