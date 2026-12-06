// Exploded diagram (B10 session 6): what each layer draws. A layer is not drawn again for the diagram: it is the map part of a
// core tile (renderTile → the group clipped by the round frame), same data, same colours as the 2D sheet. Text on the map
// (street names, floor labels) is left out: it would read slanted on an axonometric plate; names go in the label column.
// The Buildings layer also stands its buildings up: one prism per building, coloured as that building on its tile.
// Tile pixels: round frame = map square 70…930 × 150…1010, centre (500, 580), radius 430 px = R metres; square frame =
// the smaller map 100…900 × 200…1000 (core chrome SQ / SQ_TOP), centre (500, 600), half side 400 px = R metres.
import { renderTile, sheetName, massRing, TILE_INFO, type TileId, type Params } from "../core/index.ts";
import { massHeight } from "../core/proposal.ts";
import { polysOf } from "../proposal/scene3d.ts";
import { DG, UI, df } from "../ui/chu.ts";

export type Pt = [number, number];
export type Style = "paper" | "dark";
export type Lang = "vi" | "en";
export type Legend = { fill: string; line?: { w: number; dash?: string }; label: string; pin?: boolean };
/** One building or mass stood up: footprint polygons (outer ring + holes each), height, colour. */
export type Prism = { id: string; polys: Pt[][][]; h: number; color: string };
export type LayerData = {
  key: string; name: string;
  /** plate colour (mock 6d / 6e: a plate a shade off the page, the ground a shade darker) */
  plate: string;
  /** SVG fragment in tile pixels (ids prefixed by the layer key) + the defs it uses (dot / hatch patterns) */
  frag: string; defs: string;
  prisms: Prism[];
  /** ground: the site centre pin, accent colour */
  pin?: string;
  legend: Legend[]; ramp?: string;
};
/** Map part of a core tile in tile px (core chrome: MAP / MAP_TOP round, SQ / SQ_TOP square); r = half the frame. */
export type Box = { sq: boolean; cx: number; cy: number; r: number; x0: number; y0: number; size: number };
export const TILE: Box = { sq: false, cx: 500, cy: 580, r: 430, x0: 70, y0: 150, size: 860 };
export const TILE_SQ: Box = { sq: true, cx: 500, cy: 600, r: 400, x0: 100, y0: 200, size: 800 };
export const isSq = (site: any) => site.frame.shape === "square";
export const boxOf = (site: any): Box => (isSq(site) ? TILE_SQ : TILE);
/** n points on the frame outline in (east, -north) metres = three.js (x, z): circle, or the square with its 4 corners. */
export function rimXZ(R: number, sq: boolean, n = 192): Pt[] {
  if (!sq) return [...Array(n)].map((_, i) => [Math.cos((i / n) * 2 * Math.PI) * R, Math.sin((i / n) * 2 * Math.PI) * R]);
  const m = Math.max(1, Math.round(n / 4)), C: Pt[] = [[R, R], [-R, R], [-R, -R], [R, -R]], out: Pt[] = [];
  for (let s = 0; s < 4; s++) { const a = C[s], b = C[(s + 1) % 4]; for (let k = 0; k < m; k++) out.push([a[0] + ((b[0] - a[0]) * k) / m, a[1] + ((b[1] - a[1]) * k) / m]); }
  return out;
}
/** "R 400 m" (round) or "800 × 800 m" (square), as the tile header writes the frame. */
export const extent = (site: any, en: boolean) => {
  const R = site.frame.radius_m, f = (v: number) => v.toLocaleString(en ? "en-US" : "vi-VN");
  return isSq(site) ? `${f(2 * R)} × ${f(2 * R)} m` : `R ${f(R)} m`;
};

/** Diagram colours that are not a tile's: page, plates, rings, leader lines (mock 5-diagram.html, both themes). */
export const DPAL = {
  paper: { bg: "#f7f5f0", ink: "#1d1d1f", mut: "#635d55", lead: "#a8a196", plate: "#ffffff", ground: "#e6e3de", ring: "#bdb6aa", hemi: 0xb9b2a4 },
  dark: { bg: "#1b1a19", ink: "#ece8e1", mut: "#b0a89c", lead: "#6b655c", plate: "#242321", ground: "#2f2d2a", ring: "#57524b", hemi: 0x2a2826 },
};

/** Default layers, top → bottom (mock 6d), and the ones the panel offers to tick. */
export const DEFAULT_KEYS = ["bld", "roads", "green", "ground"];
export const EXTRA_KEYS = ["use", "facilities", "highrise", "trees", "sun", "walking", "proposal"];
/** Stack tier, top = high (v0.2.1, Anh 06.12: "diagram luôn hợp lý về thứ tự"): 6 proposed massing · 5 buildings ·
 *  4 flat analysis layers · 3 streets · 2 green and water · 1 ground. A sheet added from the 2D view without a tier is analysis (4). */
const TIER: Record<string, number> = {
  proposal: 6, bld: 5, buildings: 5, height: 5, highrise: 5, lowrise: 5,
  roads: 3, block: 3, green: 2, trees: 2, ground: 1, terrain: 1,
};
export const tierOf = (k: string) => TIER[k] ?? 4;
/** Top → bottom: by tier, then by catalog order (default layers before the extra ones). */
export function sortLayers(keys: string[], catalog: string[]): string[] {
  const at = (k: string) => { const i = catalog.indexOf(k); return i < 0 ? catalog.length : i; };
  return [...new Set(keys)].sort((a, b) => tierOf(b) - tierOf(a) || at(a) - at(b));
}
/** Tile of each layer key (any other data tile can join through "Thêm lớp": its key is its tile id). */
const TILE_OF: Record<string, TileId> = { roads: "roads", green: "green" };
/** A layer shows its own theme: faint context buildings and base map off where the tile lets the User switch them. */
const QUIET: Params = { context: false, base: false };

export const tileOf = (key: string, bldMode: "height" | "buildings"): TileId | null =>
  key === "bld" ? bldMode : key === "ground" || key === "proposal" ? null : (TILE_OF[key] ?? (key as TileId));

export function layerName(key: string, lang: Lang): string {
  const i = lang === "en" ? 1 : 0;
  if (key === "bld") return DG.L_bld[i];
  if (key === "ground") return DG.L_gr[i];
  if (key === "proposal") return UI.massing[i];
  return sheetName(tileOf(key, "height")!, lang);
}

const XMLNS = / xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g;
const ser = new XMLSerializer();
const str = (e: Element) => ser.serializeToString(e).replace(XMLNS, "");
/** Prefix every id in a fragment (and the url(#…) / href="#…" that point at them) so layers never collide in one SVG. */
export function prefixIds(s: string, p: string): string {
  return s.replace(/ id="([^"]+)"/g, ` id="${p}-$1"`).replace(/url\(#([^)]+)\)/g, `url(#${p}-$1)`).replace(/href="#([^"]+)"/g, `href="#${p}-$1"`);
}
/** Fill a shape gets from itself or its nearest group (url(…) patterns and "none" skipped). */
function fillOf(e: Element | null): string | null {
  for (; e && e.tagName !== "svg"; e = e.parentElement) {
    const f = e.getAttribute("fill");
    if (f && f !== "none" && !f.startsWith("url(")) return f;
  }
  return null;
}
function legendOf(root: Element): Legend[] {
  const out: Legend[] = [];
  root.querySelectorAll("#legend [data-legend]").forEach((g) => {
    const label = g.querySelector("text")?.textContent?.trim() ?? "";
    const ln = g.querySelector("line");
    if (ln) return void out.push({ fill: ln.getAttribute("stroke") ?? "#888", line: { w: +(ln.getAttribute("stroke-width") ?? 1), dash: ln.getAttribute("stroke-dasharray") ?? undefined }, label });
    const sw = [...g.querySelectorAll("rect, circle, path")].reverse().find((e) => { const f = e.getAttribute("fill"); return f && f !== "none" && !f.startsWith("url("); });
    const f = sw?.getAttribute("fill") ?? sw?.getAttribute("stroke");
    if (f) out.push({ fill: f, label });
  });
  return out;
}

export type Host = { site: any; style: Style; lang: Lang; params: (id: TileId) => Params; proposal: () => any | null };

/** The layer `key` for this site, theme and language. */
export function layerData(key: string, h: Host, bldMode: "height" | "buildings"): LayerData {
  const pal = DPAL[h.style], R = h.site.frame.radius_m, en = h.lang === "en";
  const base: LayerData = { key, name: layerName(key, h.lang), plate: pal.plate, frag: "", defs: "", prisms: [], legend: [] };
  if (key === "ground" || key === "proposal") {
    // ground: the site centre and the frame; proposal: the boundary and the locked masses — drawn from the height tile's chrome
    const doc = new DOMParser().parseFromString(renderTile(h.site, { tile: "height", style: h.style, lang: h.lang, validate: false }), "image/svg+xml");
    const acc = (doc.querySelector("#centre circle")?.getAttribute("fill")) ?? "#e0522c";
    if (key === "ground") {
      const c = doc.querySelector("#centre");
      return { ...base, plate: pal.ground, frag: c ? prefixIds(str(c), key) : "", pin: acc,
        legend: [{ fill: acc, pin: true, label: df(isSq(h.site) ? "lg_site_sq" : "lg_site", en, { r: extent(h.site, en) }) }] };
    }
    const p = h.proposal();
    if (!p) return base;
    const B = boxOf(h.site), k = B.r / R, P = ([x, y]: Pt) => `${+(B.cx + x * k).toFixed(1)},${+(B.cy - y * k).toFixed(1)}`;
    const b = p.boundary?.coordinates?.[0] as Pt[] | undefined;
    const frag = b ? `<path d="M${b.map(P).join("L")}Z" fill="none" stroke="${acc}" stroke-width="2" stroke-dasharray="7 5"/>` : "";
    const fh = p.floor_height_m ?? 3.3;
    return { ...base, frag, prisms: p.masses.map((m: any) => ({ id: `P-${m.id}`, polys: [[massRing(m)]], h: massHeight(m, fh), color: acc })),
      legend: [{ fill: acc, label: DG.lg_mass[en ? 1 : 0] }] };
  }
  const tile = tileOf(key, bldMode)!;
  const allowed = TILE_INFO[tile].params ?? [];
  const quiet = Object.fromEntries(Object.entries(QUIET).filter(([k]) => allowed.includes(k))) as Params;
  const svg = renderTile(h.site, { tile, style: h.style, lang: h.lang, params: { ...quiet, ...h.params(tile), ...(key === "bld" ? { hatch_c: false } : {}) }, validate: false });
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml"), root = doc.documentElement;
  const clip = root.querySelector(":scope > g[clip-path]");
  const defs = root.querySelector(":scope > defs");
  if (!clip) return base;
  // building colours as drawn on the tile (before text is stripped: ids live on the paths)
  const color = new Map<string, string>();
  if (key === "bld") clip.querySelectorAll("[data-id]").forEach((e) => { const f = fillOf(e); if (f && !color.has(e.getAttribute("data-id")!)) color.set(e.getAttribute("data-id")!, f); });
  clip.querySelectorAll("text, defs").forEach((e) => e.remove());
  const frag = [...clip.children].map((e) => prefixIds(str(e), key)).join("");
  const d = defs ? [...defs.children].filter((e) => e.tagName !== "clipPath").map((e) => prefixIds(str(e), key)).join("") : "";
  let legend = legendOf(root), ramp: string | undefined;
  const prisms: Prism[] = [];
  if (key === "bld") {
    for (const b of h.site.buildings) {
      const c = color.get(b.id);
      if (!c || !(b.height_m > 0)) continue;
      const polys = polysOf(b.footprint) as Pt[][][];
      // only buildings wholly inside the frame stand up; one cut by the frame stays flat on the plate (as on the tile)
      const sq = isSq(h.site);
      if (!polys.every((pl) => pl[0].every(([x, y]) => (sq ? Math.abs(x) < R && Math.abs(y) < R : x * x + y * y < R * R)))) continue;
      prisms.push({ id: b.id, polys, h: b.height_m, color: c });
    }
    if (bldMode === "height") {
      legend = [...root.querySelectorAll('#legend [data-legend^="tier"]')].map((g) => ({ fill: g.querySelector("rect")?.getAttribute("fill") ?? "#888", label: g.querySelector("text")?.textContent ?? "" }));
      ramp = DG.lg_ramp[en ? 1 : 0];
    }
  }
  return { ...base, frag, defs: d, prisms, legend: legend.slice(0, 6), ramp };
}

/** Square SVG of one plate (the map square of the tile), for the 3D texture: transparent outside the frame. */
export function plateSvg(L: LayerData, px: number, B: Box = TILE): string {
  const { x0, y0, size, cx, cy, r } = B;
  const shape = B.sq ? `<rect x="${cx - r}" y="${cy - r}" width="${2 * r}" height="${2 * r}"` : `<circle cx="${cx}" cy="${cy}" r="${r}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${x0} ${y0} ${size} ${size}">` +
    `<defs>${L.defs}<clipPath id="pl">${shape}/></clipPath></defs>` +
    `${shape} fill="${L.plate}"/><g clip-path="url(#pl)">${L.frag}</g></svg>`;
}
