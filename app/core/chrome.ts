// Parts every tile shares: page, round frame, base map (green, water, roads), centre mark, header,
// north arrow + scale bar, footer (sources + licences + confidence). Tiles only add their own layer + legend.
import { T, type Lang } from "./i18n.ts";
import { esc, int, n, pathD, tag, type View } from "./svg.ts";
import { frameOf, touchesFrame, type Fr } from "./frame.ts";

export const W = 1000, H = 1250;
export const MAP = 860, MAP_TOP = 150;
export const MAP_BOTTOM = MAP_TOP + MAP;
/** Square frame: a smaller map (side SQ) under a band that holds the answer and the north arrow — the corners of a
 *  square are data, not free paper as around the round frame. Bottom edge stays above MAP_BOTTOM (legend, scale bar). */
export const SQ = 800, SQ_TOP = 200;

export type Style = {
  id: string;
  label: Record<Lang, string>;
  color: Record<string, any>;
  frame_w: number;
  road_scale: number;
  dots: { size: number; r: number; angle: number; color: string } | null;
  hatch: { size: number; w: number; angle: number; color?: string };
  base?: { roads?: boolean; green?: boolean; water?: boolean };
  labels?: { min_tier: number; floor_m: number; size: number } | null;
  font: { sans: string; mono: string; web: string };
};
/** What the User may change on a tile. Layer switches (B5, "rõ trước, đẹp sau"): absent = the tile's default.
 *  base: roads / green / water under the tile (overrides style.base) · context: faint buildings under green / roads / wind
 *  hatch_c: hatch confidence-C buildings · labels: "value" (number on the building) | "numbered" (1…n on the map, values in the legend)
 *  units: label heights in metres or floors (floor = FLOOR_M) · date: Sun hours date (MM-DD, the 4 sun-path dates). */
export type Params = {
  threshold_m?: number; season?: "year" | "dry" | "wet"; date?: "03-21" | "06-21" | "09-23" | "12-21";
  base?: boolean; context?: boolean; hatch_c?: boolean; labels?: "value" | "numbered"; units?: "m" | "floors";
  /** B6 Shadows: clock hour 7…17 (default 15) · compare = only what differs from the existing site (Proposal mode). */
  hour?: number; compare?: boolean;
};
/** Metres per floor: Overture num_floors → height (pipeline/config.py FLOOR_H) and height → floors on labels. */
export const FLOOR_M = 3.3;
/** f = frame (shape + R in metres) · hp = half the frame on the page, px (circle radius / half the square side). */
export type Ctx = { site: any; s: Style; lang: Lang; v: View; R: number; f: Fr; hp: number; used: Set<string>; p: Params };

const ROAD_W: Record<string, number> = {
  motorway: 1, trunk: 1, primary: 1, secondary: 0.8, tertiary: 0.62, residential: 0.45, living_street: 0.45,
  unclassified: 0.45, service: 0.28, pedestrian: 0.28, footway: 0.2, path: 0.2, steps: 0.2, cycleway: 0.2, track: 0.2,
};

export function context(site: any, s: Style, lang: Lang, p: Params = {}): Ctx {
  const f = frameOf(site), R = f.R;
  if (f.shape === "square") return { site, s, lang, R, f, hp: SQ / 2, v: { ox: W / 2, oy: SQ_TOP + SQ / 2, k: SQ / 2 / R }, used: new Set(), p };
  return { site, s, lang, R, f, hp: MAP / 2, v: { ox: W / 2, oy: MAP_TOP + MAP / 2, k: MAP / 2 / R }, used: new Set(), p };
}

export const text = (c: Ctx, x: number, y: number, str: string, o: { size?: number; mono?: boolean; muted?: boolean; anchor?: string; weight?: number; ls?: number } = {}) =>
  tag("text", {
    x, y, "text-anchor": o.anchor ?? null, "font-family": o.mono ? c.s.font.mono : c.s.font.sans, "font-size": o.size ?? 12,
    "font-weight": o.weight ?? null, "letter-spacing": o.ls ?? null, fill: o.muted ? c.s.color.text_muted : c.s.color.text,
  }, esc(str));

/** The frame outline on the page (circle or square around the centre), half size r px. */
export const outline = (c: Ctx, r: number, a: Record<string, string | number | null> = {}) =>
  c.f.shape === "square"
    ? tag("rect", { x: c.v.ox - r, y: c.v.oy - r, width: 2 * r, height: 2 * r, ...a })
    : tag("circle", { cx: c.v.ox, cy: c.v.oy, r, ...a });

/** Page background, defs (clip, dot screen, hatch) and the base map under the tile layer. Returns [open, close]. */
export function page(c: Ctx, tileId: string): string[] {
  const { s, f, v } = c, col = s.color, r = c.hp;
  const o = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-tile="${tileId}" data-style="${s.id}" data-lang="${c.lang}" data-site="${esc(c.site.id)}">`,
    tag("rect", { width: W, height: H, fill: col.bg }),
    "<defs>" +
      tag("clipPath", { id: "frame" }, outline(c, r)) +
      (s.dots ? tag("pattern", { id: "dots", width: s.dots.size, height: s.dots.size, patternUnits: "userSpaceOnUse", patternTransform: `rotate(${s.dots.angle})` },
        tag("circle", { cx: s.dots.size / 2, cy: s.dots.size / 2, r: s.dots.r, fill: s.dots.color })) : "") +
      tag("pattern", { id: "hatch", width: s.hatch.size, height: s.hatch.size, patternUnits: "userSpaceOnUse", patternTransform: `rotate(${s.hatch.angle})` },
        tag("line", { x1: 0, y1: 0, x2: 0, y2: s.hatch.size, stroke: s.hatch.color ?? col.accent, "stroke-width": s.hatch.w })) +
      "</defs>",
    outline(c, r, { fill: col.map_bg }),
    '<g clip-path="url(#frame)">',
  ];
  // base map: green, water, roads — only features that reach the frame, in data order
  const b = c.p.base === undefined ? s.base ?? {} : { roads: c.p.base, green: c.p.base, water: c.p.base };
  const green = b.green === false ? [] : c.site.green.filter((x: any) => touchesFrame(x.geometry, f));
  const water = b.water === false ? [] : c.site.water.filter((x: any) => touchesFrame(x.geometry, f));
  const roads = b.roads === false ? [] : c.site.roads.filter((x: any) => touchesFrame(x.geometry, f));
  if (green.length) o.push(tag("g", { id: "green", fill: col.green, "fill-rule": "evenodd", "data-n": green.length }, green.map((f: any) => tag("path", { d: pathD(f.geometry, v) })).join("")));
  if (water.length) o.push(tag("g", { id: "water", fill: col.water, "fill-rule": "evenodd", "data-n": water.length }, water.map((f: any) => tag("path", { d: pathD(f.geometry, v) })).join("")));
  [...green, ...water, ...roads].forEach((f: any) => c.used.add(f.source));
  const byW = [...roads].sort((a, b) => (ROAD_W[a.class] ?? 0.3) - (ROAD_W[b.class] ?? 0.3) || (a.id < b.id ? -1 : 1));
  if (roads.length) o.push(tag("g", { id: "roads", fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round", "data-n": roads.length },
    byW.map((f: any) => {
      const w = ROAD_W[f.class] ?? 0.3;
      return tag("path", { d: pathD(f.geometry, v), stroke: w >= 0.62 ? col.road_major : col.road_minor, "stroke-width": w * s.road_scale });
    }).join("")));
  return [o.join("\n"), "</g>"];
}

/** Which base-map classes are visible (legend lists only what is on the tile). */
export const baseShown = (c: Ctx) => {
  const b = c.p.base === undefined ? c.s.base ?? {} : { green: c.p.base, water: c.p.base };
  return {
    green: b.green !== false && c.site.green.some((x: any) => touchesFrame(x.geometry, c.f)),
    water: b.water !== false && c.site.water.some((x: any) => touchesFrame(x.geometry, c.f)),
  };
};

export type Answer = { v: string; k: string; color?: string };
/** The tile's answer in numbers (B5 "rõ trước"): the question of the tile read straight off the page, in the free
 *  top-left corner outside the round frame. First value large, second smaller; labels short (the corner narrows). */
export function answer(c: Ctx, items: Answer[]): string {
  const col = c.s.color, sq = c.f.shape === "square";
  // round: stacked in the free corner · square: side by side in the band above the map
  const rows: [number, number, number, number][] = sq ? [[70, 160, 30, 178], [330, 160, 23, 178]] : [[70, 196, 30, 216], [70, 254, 23, 272]]; // x, value baseline, value size, label baseline
  return tag("g", { id: "answer", "data-n": items.length }, items.slice(0, 2).map((it, i) => {
    const [x, y, size, ky] = rows[i];
    return tag("g", { "data-answer": i },
      tag("text", { x, y, "font-family": c.s.font.sans, "font-size": size, "font-weight": 600, fill: it.color ?? col.text }, esc(it.v)) +
      text(c, x, ky, it.k, { size: 12, muted: true }));
  }).join(""));
}

/** Arc just outside the frame ring over a zone (clear of the ring, so it reads in Dark where the ring is the accent) (sector 0…7 from north, clockwise; 8 = around the centre → dashed ring R/3). */
export function zoneMark(c: Ctx, zone: number, color: string): string {
  const { v } = c, r = c.hp + 9;
  if (zone < 0) return "";
  if (c.f.shape === "square") return zoneMarkSquare(c, zone, color);
  if (zone === 8) return tag("circle", { id: "answer-zone", "data-zone": zone, cx: v.ox, cy: v.oy, r: (MAP / 2) / 3, fill: "none", stroke: color, "stroke-width": 2.5, "stroke-dasharray": "6 5" });
  const P = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${n(v.ox + r * Math.sin(a))},${n(v.oy - r * Math.cos(a))}`;
  };
  const a0 = zone * 45 - 22.5, a1 = zone * 45 + 22.5;
  return tag("path", { id: "answer-zone", "data-zone": zone, d: `M${P(a0)}A${r},${r} 0 0 1 ${P(a1)}`, fill: "none", stroke: color, "stroke-width": 6, "stroke-linecap": "butt" });
}

/** Square frame: the cell of the 3 × 3 grid (zone 8 = centre cell, dashed) or a bar just outside the frame along the
 *  outer edge(s) of that cell (corner cells: an L round the corner). */
function zoneMarkSquare(c: Ctx, zone: number, color: string): string {
  const { v } = c, h = c.hp, t = h / 3;
  if (zone === 8) return tag("rect", { id: "answer-zone", "data-zone": zone, x: v.ox - t, y: v.oy - t, width: 2 * t, height: 2 * t, fill: "none", stroke: color, "stroke-width": 2.5, "stroke-dasharray": "6 5" });
  const o = h + 9;
  // corners of the outer path, in units of (x east, y north) from the centre, per zone (clockwise from north)
  const P: [number, number][][] = [
    [[-t, o], [t, o]], [[t, o], [o, o], [o, t]], [[o, t], [o, -t]], [[o, -t], [o, -o], [t, -o]],
    [[t, -o], [-t, -o]], [[-t, -o], [-o, -o], [-o, -t]], [[-o, -t], [-o, t]], [[-o, t], [-o, o], [-t, o]],
  ];
  const d = "M" + P[zone].map(([x, y]) => `${n(v.ox + x)},${n(v.oy - y)}`).join("L");
  return tag("path", { id: "answer-zone", "data-zone": zone, d, fill: "none", stroke: color, "stroke-width": 6, "stroke-linecap": "butt", "stroke-linejoin": "miter" });
}

/** Frame ring, centre mark, header, north arrow, scale bar. */
export function frameAndHeader(c: Ctx, kicker: string, title: string): string {
  const { s, v, site, lang } = c, col = s.color, r = c.hp, sq = c.f.shape === "square";
  const a = site.anchor.center;
  const o = [
    outline(c, r, { fill: "none", stroke: col.frame, "stroke-width": s.frame_w }),
    tag("g", { id: "centre" }, tag("circle", { cx: v.ox, cy: v.oy, r: 5, fill: col.accent }) + tag("circle", { cx: v.ox, cy: v.oy, r: 11, fill: "none", stroke: col.accent, "stroke-width": 1.5 })),
    text(c, 70, 70, kicker, { size: 13, muted: true }),
    text(c, 70, 108, title, { size: 34, weight: 600 }),
    text(c, W - 70, 70, site.name[lang], { mono: true, size: 13, muted: true, anchor: "end" }),
    text(c, W - 70, 92, `${a.lat.toFixed(4)} N · ${a.lon.toFixed(4)} E · ${sq ? `${int(2 * c.R, lang)} × ${int(2 * c.R, lang)} m` : `R ${int(c.R, lang)} m`}`, { mono: true, size: 13, muted: true, anchor: "end" }),
  ];
  const nx = W - 90, ny = sq ? SQ_TOP - 60 : MAP_TOP + 30;
  o.push(tag("g", { id: "north" }, tag("path", { d: `M${nx},${ny - 22}L${nx + 8},${ny + 6}L${nx},${ny}L${nx - 8},${ny + 6}Z`, fill: col.text }) + text(c, nx, ny + 26, "N", { mono: true, anchor: "middle" })));
  // scale bar: 4 × (R/8) m, labels 0 · R/4 · R/2
  const step = c.R / 8, sx = 70, sy = MAP_BOTTOM + 40;
  const bar = [0, 1, 2, 3].map((i) => tag("rect", { x: sx + i * step * v.k, y: sy, width: step * v.k, height: 6, fill: i % 2 ? "none" : col.text, stroke: col.text, "stroke-width": 1 })).join("") +
    [0, 2, 4].map((i) => text(c, sx + i * step * v.k, sy + 24, `${n(i * step, 0)}${i === 4 ? " m" : ""}`, { mono: true, size: 11, muted: true, anchor: "middle" })).join("");
  o.push(tag("g", { id: "scale" }, bar));
  return o.join("\n");
}

/** Footer: sources actually drawn (grouped by attribution) + SPDX licences + region pack + a tile-specific confidence line. */
export function footer(c: Ctx, confidenceLine: string): string {
  const t = T[c.lang], col = c.s.color;
  const used = c.site.sources.filter((x: any) => c.used.has(x.id));
  const attrs = [...new Set(used.map((x: any) => x.attribution))];
  const lic = [...new Set(used.map((x: any) => x.license))];
  const pack = c.site.region_pack;
  const y = H - 72;
  // a long attribution (Copernicus, Meta & WRI) wraps onto a line above, split at a " · " — short ones stay one line (old tiles unchanged)
  const src = `${t.sources}: ${attrs.join(" · ")}`;
  const MAXC = 140;
  let lines = [src];
  if (src.length > MAXC && attrs.length > 1) {
    let k = attrs.length - 1;
    while (k > 1 && `${t.sources}: ${attrs.slice(0, k).join(" · ")}`.length > MAXC) k--;
    lines = [`${t.sources}: ${attrs.slice(0, k).join(" · ")}`, attrs.slice(k).join(" · ")];
  }
  const y0 = lines.length > 1 ? y - 18 : y;
  return tag("g", { id: "footer", "data-sources": used.map((x: any) => x.id).join(" "), "data-licences": lic.join(" ") }, [
    tag("line", { x1: 70, x2: W - 70, y1: y0, y2: y0, stroke: col.rule, "stroke-width": 0.6 }),
    ...lines.map((l, i) => text(c, 70, y0 + 20 + i * 18, l, { mono: true, size: 10.5, muted: true })),
    text(c, 70, y + 38, `${t.licences}: ${lic.join(" · ")} · ${t.pack} ${pack.id} ${pack.version}`, { mono: true, size: 10.5, muted: true }),
    text(c, 70, y + 56, confidenceLine, { mono: true, size: 10.5, muted: true }),
    text(c, W - 70, y + 56, `I&M lab · ${c.s.label[c.lang]}`, { mono: true, size: 10.5, muted: true, anchor: "end" }),
  ].join("\n"));
}
