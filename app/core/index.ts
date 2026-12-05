// I&M Site — Shared core. One entry for the app, the MCP Worker and exports:
//   renderTile(site, { tile, style, lang, params }) → SVG string
// Same arguments → byte-identical SVG (check C3). No fs, no network, no DOM, no clock, no randomness.
import { validate } from "../../schema/index.ts";
import { context, type Params, type Style } from "./chrome.ts";
import type { Lang } from "./i18n.ts";
import { height } from "./tiles/height.ts";
import { buildings } from "./tiles/buildings.ts";
import { highrise, lowrise } from "./tiles/rise.ts";
import { green } from "./tiles/green.ts";
import { roads } from "./tiles/roads.ts";
import { confidence } from "./tiles/confidence.ts";
import { wind } from "./tiles/wind.ts";
import { cadastral, plot, special, zoning } from "./tiles/nodata.ts";
import { use } from "./tiles/use.ts";
import { facilities } from "./tiles/facilities.ts";
import { trees } from "./tiles/trees.ts";
import { terrain } from "./tiles/terrain.ts";
import { density } from "./tiles/density.ts";
import { block } from "./tiles/block.ts";
import { walking } from "./tiles/walking.ts";
import { sun } from "./tiles/sun.ts";
import { overview } from "./tiles/overview.ts";
import { shadow } from "./tiles/shadow.ts";
import { applyProposal } from "./proposal.ts";
import { proposalMarks } from "./marks.ts";
import paper from "./styles/paper.json" with { type: "json" };
import dark from "./styles/dark.json" with { type: "json" };

export const STYLES: Record<string, Style> = { paper, dark } as any;
export const TILES = { buildings, height, highrise, lowrise, green, roads, wind, confidence, use, facilities, trees, terrain, density, block, walking, sun, overview, shadow, zoning, special, cadastral, plot } as const;
export type TileId = keyof typeof TILES;

/** Library catalogue: status "data" = drawn from open data · "no_open_data" = present with the reason.
 *  `params` lists what the User may change; defaults live in the tile. */
export const TILE_INFO: Record<TileId, { name: Record<Lang, string>; status: "data" | "conditional" | "no_open_data"; params?: string[] }> = {
  buildings: { name: { vi: "Nhà", en: "Buildings" }, status: "data", params: ["base"] },
  height: { name: { vi: "Chiều cao", en: "Height" }, status: "data", params: ["hatch_c", "base"] },
  highrise: { name: { vi: "Cao tầng", en: "High-rise" }, status: "data", params: ["threshold_m", "labels", "units", "hatch_c", "base"] },
  lowrise: { name: { vi: "Thấp tầng", en: "Low-rise" }, status: "data", params: ["threshold_m", "hatch_c", "base"] },
  green: { name: { vi: "Cây xanh & mặt nước", en: "Green & water" }, status: "data", params: ["context"] },
  roads: { name: { vi: "Đường", en: "Roads" }, status: "data", params: ["context"] },
  wind: { name: { vi: "Hoa gió", en: "Wind rose" }, status: "data", params: ["season", "context"] },
  confidence: { name: { vi: "Mức tin dữ liệu", en: "Data confidence" }, status: "data", params: ["base"] },
  use: { name: { vi: "Công năng tầng trệt", en: "Building use" }, status: "data", params: ["base"] },
  facilities: { name: { vi: "Công trình công cộng", en: "Public facilities" }, status: "data", params: ["context", "base"] },
  trees: { name: { vi: "Tán cây", en: "Trees" }, status: "data", params: ["context", "base"] },
  terrain: { name: { vi: "Địa hình", en: "Terrain" }, status: "conditional", params: ["context"] },
  density: { name: { vi: "Mật độ", en: "Density" }, status: "data", params: ["context"] },
  block: { name: { vi: "Ô phố", en: "City block" }, status: "data", params: ["context"] },
  walking: { name: { vi: "Đi bộ 5/10/15 phút", en: "Walking 5/10/15'" }, status: "data", params: ["context"] },
  sun: { name: { vi: "Giờ nắng", en: "Sun hours" }, status: "data", params: ["date"] },
  overview: { name: { vi: "Tổng quan", en: "Site overview" }, status: "data", params: ["date"] },
  shadow: { name: { vi: "Bóng đổ", en: "Shadows" }, status: "data", params: ["date", "hour", "compare"] },
  zoning: { name: { vi: "Quy hoạch", en: "Zoning" }, status: "no_open_data" },
  special: { name: { vi: "Khu đặc biệt", en: "Special districts" }, status: "no_open_data" },
  cadastral: { name: { vi: "Địa chính", en: "Cadastral" }, status: "no_open_data" },
  plot: { name: { vi: "Diện tích lô", en: "Plot size" }, status: "no_open_data" },
};
/** proposal (B6): a Proposal document → the tile is drawn on the site with the proposal merged (masses = buildings of
 *  confidence U, existing buildings inside the boundary hidden) and carries the proposal marks. */
export type RenderOptions = { tile: TileId; style?: "paper" | "dark"; lang?: Lang; params?: Params; validate?: boolean; proposal?: unknown };

export class SiteInvalidError extends Error {
  issues: unknown[];
  constructor(issues: unknown[]) {
    super(`site context model is invalid (${issues.length} issue(s)): ${JSON.stringify(issues.slice(0, 3))}`);
    this.issues = issues;
  }
}

export function renderTile(site: unknown, opts: RenderOptions): string {
  if (opts.validate !== false) {
    const issues = validate(site, "site-context");
    if (issues.length) throw new SiteInvalidError(issues);
    if (opts.proposal) {
      const pi = validate(opts.proposal, "proposal");
      if (pi.length) throw new SiteInvalidError(pi);
    }
  }
  const draw = TILES[opts.tile];
  if (!draw) throw new Error(`unknown tile '${opts.tile}' (have: ${Object.keys(TILES).join(", ")})`);
  const style = STYLES[opts.style ?? "paper"];
  if (!style) throw new Error(`unknown style '${opts.style}'`);
  // a style may give a tile its own colours (style.tiles[tile] merged over style.color); absent → shared tokens, output unchanged
  const own = (style as any).tiles?.[opts.tile];
  const s = own ? { ...style, color: { ...style.color, ...own } } : style;
  if (!opts.proposal) return draw(context(site, s, opts.lang ?? "vi", opts.params ?? {}));
  const c = context(applyProposal(site, opts.proposal), s, opts.lang ?? "vi", opts.params ?? {});
  const svg = draw(c), end = svg.lastIndexOf("</svg>");
  return svg.slice(0, end) + proposalMarks(c) + "\n" + svg.slice(end);
}
export type { Params } from "./chrome.ts";
export { export3dm, type Export3dmOptions } from "./export3dm.ts";
export { applyProposal, proposalStats, hiddenIds, massRing, sunAt, shadowDiff, sunAround } from "./proposal.ts";
