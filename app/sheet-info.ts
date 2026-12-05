// Panel beside each tile (PA2 "Sổ tấm"): the question the tile answers, its group, and three numbers.
// Numbers come from the same Shared core helpers the tile draws with (framed, unionAreaInDisc, lengthInDisc, wind roses),
// so the panel and the tile never disagree (A3). UI only — nothing here changes a tile.
import { context } from "./core/chrome.ts";
import { framed, lengthInDisc, unionAreaInDisc } from "./core/parts.ts";
import { int, pct, n, touchesDisc } from "./core/svg.ts";
import { STYLES, type TileId, type Params } from "./core/index.ts";
import { RISE_DEFAULT } from "./core/tiles/rise.ts";
import { terrainStats } from "./core/tiles/terrain.ts";
import { blocks } from "./core/m7/blocks.ts";
import { blockUse, markIslands } from "./core/m7/density.ts";
import { walk, WALK_M_PER_MIN } from "./core/m7/walk.ts";
import { sunHours, SUN_DATES } from "./core/m7/sun.ts";
import { median } from "./core/tiles/block.ts";

export type Lang = "vi" | "en";
export type Num = { v: string; sub?: string; k: string };
export const GROUP: Record<TileId, string> = {
  buildings: "HÌNH KHỐI", height: "HÌNH KHỐI", highrise: "HÌNH KHỐI", lowrise: "HÌNH KHỐI",
  green: "HẠ TẦNG & MÔI TRƯỜNG", roads: "HẠ TẦNG & MÔI TRƯỜNG", wind: "HẠ TẦNG & MÔI TRƯỜNG",
  confidence: "DỮ LIỆU", zoning: "", special: "", cadastral: "", plot: "",
  use: "SỬ DỤNG ĐẤT", facilities: "SỬ DỤNG ĐẤT", trees: "HẠ TẦNG & MÔI TRƯỜNG", terrain: "HẠ TẦNG & MÔI TRƯỜNG",
  density: "HÌNH KHỐI", block: "HẠ TẦNG & MÔI TRƯỜNG", walking: "TIẾP CẬN", sun: "KHÍ HẬU",
  overview: "TỔNG QUAN", shadow: "KHÍ HẬU",
};
export const QUESTION: Record<TileId, string> = {
  buildings: "Nhà dày hay thưa, khoảng trống nằm ở đâu?",
  height: "Khu nào cao, khu nào thấp?",
  highrise: "Nhà cao tầng tập trung ở đâu?",
  lowrise: "Nền thấp tầng còn lại bao nhiêu, ở đâu?",
  green: "Cây xanh, mặt nước ở đâu, chiếm bao nhiêu?",
  roads: "Đường nào chính, mạng hẻm ra sao?",
  wind: "Gió chủ đạo thổi từ hướng nào, mạnh cỡ nào?",
  confidence: "Số chiều cao trên các tấm tin được tới đâu?",
  use: "Tầng trệt quanh khu đất dùng để làm gì?",
  facilities: "Trường, trạm y tế, chợ, nơi thờ tự nào nằm trong khu?",
  trees: "Bóng cây thật (cả cây đường phố) phủ bao nhiêu, ở đâu?",
  terrain: "Đất dốc hay phẳng, chênh cao bao nhiêu?",
  density: "Khu xây dày tới đâu — ô phố nào đặc, ô nào thưa?",
  block: "Ô phố to hay nhỏ, mạng đường dày hay thưa?",
  walking: "Từ khu đất đi bộ 5 phút tới được những đâu?",
  sun: "Ngày ít nắng nhất, mặt đất chỗ nào nắng, chỗ nào bị che?",
  overview: "Khu đất này tóm lại trong vài con số thì ra sao?",
  shadow: "Ở một giờ trong ngày, bóng nhà phủ mặt đất tới đâu?",
  zoning: "", special: "", cadastral: "", plot: "",
};
/** No open data in VN (Q21): what to use instead. */
export const NODATA_HOW: Partial<Record<TileId, string>> = {
  zoning: "Quy hoạch phân khu 1/2000 — xin ở Sở QH-KT hoặc tra cổng thông tin quy hoạch TP, vẽ tay lên tấm Nhà.",
  special: "Khu bảo tồn / di sản / an ninh — theo quyết định công nhận của TP; đánh dấu tay.",
  cadastral: "Bản đồ địa chính — văn phòng đăng ký đất đai; không có bản mở.",
  plot: "Diện tích lô — cần địa chính; tạm đo lô trên ảnh vệ tinh.",
};

const C16 = ["B", "BĐB", "ĐB", "ĐĐB", "Đ", "ĐĐN", "ĐN", "NĐN", "N", "NTN", "TN", "TTN", "T", "TTB", "TB", "BTB"];
const km = (m: number) => `${(m / 1000).toFixed(2).replace(".", ",")} km`;

/** Three numbers for the tile panel, computed with the core helpers. */
export function tileNumbers(site: any, tile: TileId, p: Params, lang: Lang = "vi"): Num[] {
  const c = context(site, STYLES.paper, lang, p);
  const R = c.R, disc = Math.PI * R * R;
  const inb = framed(c);
  const hasH = inb.filter((b: any) => b.height_m != null);
  const maxH = hasH.reduce((a: number, b: any) => Math.max(a, b.height_m), 0);
  const C = inb.filter((b: any) => b.confidence === "C").length;
  switch (tile) {
    case "buildings": {
      const built = unionAreaInDisc(inb.map((b: any) => b.footprint), R);
      return [{ v: int(inb.length, lang), k: "nhà trong khung" }, { v: pct(built, disc, lang), k: "mật độ xây dựng" }, { v: `${int(built, lang)} m²`, k: "diện tích nền nhà" }];
    }
    case "height":
      return [{ v: int(hasH.length, lang), sub: `/${int(inb.length, lang)}`, k: "nhà có số chiều cao" }, { v: `${n(maxH, 0)} m`, k: "cao nhất" }, { v: pct(C, inb.length, lang), k: "nhà mức tin C" }];
    case "highrise":
    case "lowrise": {
      const th = p.threshold_m ?? RISE_DEFAULT[tile];
      const sel = hasH.filter((b: any) => (tile === "highrise" ? b.height_m >= th : b.height_m < th));
      const area = unionAreaInDisc(sel.map((b: any) => b.footprint), R);
      return [
        { v: int(sel.length, lang), k: tile === "highrise" ? `nhà ≥ ${n(th, 1)} m` : `nhà < ${n(th, 1)} m` },
        { v: pct(sel.length, hasH.length, lang), k: "trong số nhà có số" },
        tile === "highrise" ? { v: `${n(maxH, 0)} m`, k: "cao nhất" } : { v: pct(area, disc, lang), k: "nền nhà / khu đất" },
      ];
    }
    case "green": {
      const g = site.green.filter((f: any) => touchesDisc(f.geometry, R));
      const w = site.water.filter((f: any) => touchesDisc(f.geometry, R));
      const ga = g.length ? unionAreaInDisc(g.map((f: any) => f.geometry), R) : 0;
      const wa = w.length ? unionAreaInDisc(w.map((f: any) => f.geometry), R) : 0;
      return [{ v: pct(ga, disc, lang), k: "cây xanh / khu đất" }, { v: pct(wa, disc, lang), k: "mặt nước / khu đất" }, { v: int(g.length + w.length, lang), k: "mảng xanh + nước" }];
    }
    case "roads": {
      const rs = site.roads.filter((f: any) => touchesDisc(f.geometry, R));
      const lv = (f: any) => Math.min(5, Math.max(1, f.level ?? 5));
      const L = (k: (x: number) => boolean) => rs.filter((f: any) => k(lv(f))).reduce((a: number, f: any) => a + lengthInDisc(f.geometry, R), 0);
      return [{ v: km(L(() => true)), k: "tổng chiều dài đường" }, { v: km(L((x) => x <= 2)), k: "đường chính (cấp 1–2)" }, { v: km(L((x) => x === 5)), k: "lối đi / hẻm" }];
    }
    case "wind": {
      const W = site.wind, rose = W?.roses?.[p.season ?? "year"];
      if (!rose) return [{ v: "—", k: "không có số gió" }];
      const tot = rose.freq.map((r: number[]) => r.reduce((a, b) => a + b, 0));
      const i = tot.indexOf(Math.max(...tot));
      const d = W.directions === 16 ? C16[i] : `${n((i * 360) / W.directions, 0)}°`;
      return [{ v: d, sub: ` ${pct(tot[i], 1, lang)}`, k: "gió thổi từ hướng này nhiều giờ nhất" }, { v: `${String(rose.mean_speed).replace(".", ",")} m/s`, k: "tốc độ trung bình" }, { v: pct(rose.calm_ratio, 1, lang), k: "lặng gió" }];
    }
    case "confidence": {
      const k = (x: string) => inb.filter((b: any) => b.confidence === x).length;
      return [{ v: pct(k("A"), inb.length, lang), k: "mức A · đo / khai báo" }, { v: pct(k("B"), inb.length, lang), k: "mức B · ước từ dữ liệu mở" }, { v: pct(C, inb.length, lang), k: "mức C · nhà nhỏ / không số" }];
    }
    case "use": {
      const known = inb.filter((b: any) => b.use);
      const k = (g: string) => known.filter((b: any) => b.use === g).length;
      return [{ v: pct(known.length, inb.length, lang), k: "nhà có dữ liệu công năng" }, { v: pct(k("commercial"), known.length, lang), k: "thương mại / nhà biết công năng" },
        { v: pct(k("residential"), known.length, lang), k: "ở / nhà biết công năng" }];
    }
    case "facilities": {
      const f = (site.facilities ?? []).filter((x: any) => Math.hypot(x.position[0], x.position[1]) <= R);
      const k = (g: string) => f.filter((x: any) => x.kind === g).length;
      return [{ v: int(f.length, lang), k: "công trình công cộng" }, { v: int(k("education"), lang), k: "trường học" }, { v: int(k("health"), lang), k: "y tế" }];
    }
    case "trees": {
      const t = (site.trees ?? []).filter((x: any) => touchesDisc(x.geometry, R));
      const a = t.length ? unionAreaInDisc(t.map((x: any) => x.geometry), R) : 0;
      const tall = t.filter((x: any) => x.band === 3);
      return [{ v: pct(a, disc, lang), k: "tán cây / khu đất" }, { v: `${int(a, lang)} m²`, k: "diện tích tán" }, { v: `${int(tall.length ? unionAreaInDisc(tall.map((x: any) => x.geometry), R) : 0, lang)} m²`, k: "tán cao ≥ 20 m" }];
    }
    case "terrain": {
      const st = terrainStats(site, R);
      if (!st) return [{ v: "—", k: "không có dữ liệu địa hình" }];
      return [{ v: st.flat ? "Phẳng" : `${n(st.relief, 0)} m`, k: st.flat ? "chênh cao < 15 m" : "chênh cao trong khung" }, { v: `${n(st.p5, 0)}–${n(st.p95, 0)} m`, k: "cao độ mặt đất ước" }, { v: "D", k: "mức tin (suy từ DSM 30 m)" }];
    }
    case "density": {
      const use = blockUse(markIslands(blocks(site.roads, R), site.buildings), site.buildings).filter((u) => !u.block.island);
      const floor = use.reduce((a, u) => a + u.floor, 0);
      const built = unionAreaInDisc(inb.map((b: any) => b.footprint), R);
      return [{ v: dec(floor / disc, 2, lang), k: "hệ số SDĐ cả khung" }, { v: pct(built, disc, lang), k: "mật độ xây dựng" }, { v: `${int(floor, lang)} m²`, k: "tổng sàn ước" }];
    }
    case "block": {
      const whole = markIslands(blocks(site.roads, R), site.buildings).filter((b) => !b.cut && !b.island).map((b) => b.area / 1e4);
      if (!whole.length) return [{ v: "—", k: "không có ô phố đủ trong khung" }];
      return [{ v: `${dec(median(whole), 2, lang)} ha`, k: "ô phố trung vị" }, { v: int(whole.length, lang), k: "ô phố đủ" }, { v: `${dec(Math.max(...whole), 2, lang)} ha`, k: "ô lớn nhất" }];
    }
    case "walking": {
      const w = walk(site.roads, R);
      const L = [0, 1, 2, 3].map((k) => w.pieces.filter((x) => x.band === k).reduce((a, x) => a + lengthInDisc({ type: "LineString", coordinates: x.pts }, R), 0));
      const all = L.reduce((a, b) => a + b, 0);
      return [{ v: pct(L[0], all, lang), k: "đường trong khung < 5 phút" }, { v: `${dec(w.max_in_R / WALK_M_PER_MIN, 1, lang)} phút`, k: "đi xa nhất trong khung" }, { v: km(L[0]), k: "đường < 5 phút" }];
    }
    case "sun": {
      const md = SUN_DATES.includes(p.date as any) ? (p.date as string) : "12-21";
      const g = sunHours(site, md, R);
      const hs: number[] = [];
      for (let q = 0; q < g.n * g.n; q++) if (g.ground[q]) hs.push(Math.round(g.hours[q] * 60) / 60);
      if (!hs.length) return [{ v: "—", k: "không có mặt đất" }];
      return [{ v: `${dec(median(hs), 1, lang)} giờ`, k: "nắng trung vị trên mặt đất" }, { v: pct(hs.filter((h) => h < 2).length, hs.length, lang), k: "mặt đất < 2 giờ nắng" }, { v: `${dec(g.day_h, 1, lang)} giờ`, k: "mặt trời trên đường chân trời" }];
    }
    default:
      return [];
  }
}
const dec = (x: number, d: number, lang: Lang) => (lang === "vi" ? x.toFixed(d).replace(".", ",") : x.toFixed(d));

/** Six site facts under the sticky bar. */
export function siteFacts(site: any): Num[] {
  const c = context(site, STYLES.paper, "vi", {});
  const R = c.R, disc = Math.PI * R * R;
  const inb = framed(c);
  const built = unionAreaInDisc(inb.map((b: any) => b.footprint), R);
  const maxH = inb.reduce((a: number, b: any) => (b.height_m != null ? Math.max(a, b.height_m) : a), 0);
  // green + water, as the Site overview tile and MCP describe_site count it (same number on the same screen)
  const g = [...site.green, ...site.water].filter((f: any) => touchesDisc(f.geometry, R));
  const ga = g.length ? unionAreaInDisc(g.map((f: any) => f.geometry), R) : 0;
  const roads = site.roads.filter((f: any) => touchesDisc(f.geometry, R)).reduce((a: number, f: any) => a + lengthInDisc(f.geometry, R), 0);
  const C = inb.filter((b: any) => b.confidence === "C").length;
  return [
    { v: int(inb.length, "vi"), k: "Nhà trong khung" }, { v: pct(built, disc, "vi"), k: "Mật độ xây dựng" }, { v: `${n(maxH, 0)} m`, k: "Cao nhất" },
    { v: pct(ga, disc, "vi"), k: "Cây xanh & nước" }, { v: km(roads), k: "Đường (tổng dài)" }, { v: pct(C, inb.length, "vi"), k: "Nhà mức tin C" },
  ];
}
