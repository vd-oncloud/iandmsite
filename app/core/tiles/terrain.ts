// Tile "Terrain" — hilly areas only; flat land says "flat", never fake contours.
// Ground = Copernicus GLO-30 DSM with buildings / trees filtered out (level D). Relief = p95 − p5 of the grid nodes
// inside the frame. Below FLAT_M the tile says "flat" and draws no contour (the DEM error in a city is about that size);
// above it, contours by marching squares at a round interval (≤ ~12 lines over the relief), every 5th line heavier.
import { T } from "../i18n.ts";
import { answer, footer, frameAndHeader, page, text, type Ctx } from "../chrome.ts";
import { contextBuildings, framed, legend } from "../parts.ts";
import { int, n, tag } from "../svg.ts";
import { asFrame, frameDist, insideK, type Fr } from "../frame.ts";

export const FLAT_M = 15;
const STEPS = [1, 2, 5, 10, 20, 25, 50, 100];

const q = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
};

/** Relief numbers of the grid inside the frame (shared with the app panel and tests). */
export function terrainStats(site: any, fr: number | Fr) {
  const f = asFrame(fr);
  const tr = site.terrain;
  if (!tr) return null;
  const zs: number[] = [];
  for (let j = 0; j < tr.ny; j++)
    for (let i = 0; i < tr.nx; i++) {
      const z = tr.z[j * tr.nx + i];
      if (z != null && insideK(f, tr.x0 + i * tr.step_m, tr.y0 + j * tr.step_m, 1)) zs.push(z);
    }
  if (!zs.length) return null;
  const p5 = q(zs, 0.05), p95 = q(zs, 0.95);
  return { n: zs.length, min: Math.min(...zs), max: Math.max(...zs), p5, p95, relief: p95 - p5, flat: p95 - p5 < FLAT_M };
}

/** Contour segments at level L over the grid (marching squares, saddles split by the cell mean), local metres. */
function contour(tr: any, L: number): [number, number, number, number][] {
  const seg: [number, number, number, number][] = [];
  const Z = (i: number, j: number) => tr.z[j * tr.nx + i];
  const X = (i: number) => tr.x0 + i * tr.step_m, Y = (j: number) => tr.y0 + j * tr.step_m;
  for (let j = 0; j < tr.ny - 1; j++)
    for (let i = 0; i < tr.nx - 1; i++) {
      const a = Z(i, j), b = Z(i + 1, j), cc = Z(i + 1, j + 1), d = Z(i, j + 1);
      if (a == null || b == null || cc == null || d == null) continue;
      // edges: 0 bottom a-b, 1 right b-c, 2 top d-c, 3 left a-d
      const cut = (z0: number, z1: number) => (L - z0) / (z1 - z0);
      const P = (e: number): [number, number] => e === 0 ? [X(i) + cut(a, b) * tr.step_m, Y(j)] : e === 1 ? [X(i + 1), Y(j) + cut(b, cc) * tr.step_m]
        : e === 2 ? [X(i) + cut(d, cc) * tr.step_m, Y(j + 1)] : [X(i), Y(j) + cut(a, d) * tr.step_m];
      const k = (a >= L ? 1 : 0) | (b >= L ? 2 : 0) | (cc >= L ? 4 : 0) | (d >= L ? 8 : 0);
      const T2: Record<number, number[][]> = {
        1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[2, 0]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]],
        5: (a + b + cc + d) / 4 >= L ? [[3, 2], [1, 0]] : [[3, 0], [1, 2]], 10: (a + b + cc + d) / 4 >= L ? [[0, 3], [2, 1]] : [[0, 1], [2, 3]],
      };
      for (const [e0, e1] of T2[k] ?? []) {
        const p0 = P(e0), p1 = P(e1);
        seg.push([p0[0], p0[1], p1[0], p1[1]]);
      }
    }
  return seg;
}

export function terrain(c: Ctx): string {
  const { s, lang, R, v } = c, col = s.color, t = T[lang] as any;
  const st = terrainStats(c.site, c.f);
  if (st) c.used.add(c.site.terrain.source);
  const [open, close] = page(c, "terrain");
  const o = [open, contextBuildings(c, framed(c))];
  let step = 0, levels: number[] = [];
  if (st && !st.flat) {
    step = STEPS.find((x) => (st.max - st.min) / x <= 12) ?? 100;
    for (let L = Math.ceil(st.min / step) * step; L <= st.max; L += step) levels.push(L);
    const ramp = col.terrain_ramp ?? [col.text_muted, col.text];
    // index lines get their height once, at the east-most segment well inside the frame (halo in the page colour)
    const labs: string[] = [];
    for (const L of levels) {
      if (Math.round(L / step) % 5 !== 0) continue;
      const mid = contour(c.site.terrain, L).map(([x0, y0, x1, y1]) => [(x0 + x1) / 2, (y0 + y1) / 2]).filter(([x, y]) => frameDist(c.f, x, y) < R * 0.85);
      if (!mid.length) continue;
      const [x, y] = mid.reduce((a, b) => (b[0] > a[0] ? b : a));
      labs.push(tag("text", { x: n(v.ox + x * v.k), y: n(v.oy - y * v.k + 4), "data-z": L }, `${L} m`));
    }
    const labG = labs.length ? tag("g", { id: "contour-labels", "font-family": s.font.mono, "font-size": 11, "text-anchor": "middle", fill: col.text, stroke: col.map_bg, "stroke-width": 3, "paint-order": "stroke", "data-n": labs.length }, labs.join("")) : "";
    o.push(tag("g", { id: "contours", fill: "none", "stroke-linecap": "round", "data-step": step, "data-n": levels.length }, levels.map((L) => {
      const idx = Math.round(L / step) % 5 === 0;
      const k = levels.length > 1 ? (L - levels[0]) / (levels[levels.length - 1] - levels[0]) : 1;
      const d = contour(c.site.terrain, L).map(([x0, y0, x1, y1]) => `M${n(v.ox + x0 * v.k)},${n(v.oy - y0 * v.k)}L${n(v.ox + x1 * v.k)},${n(v.oy - y1 * v.k)}`).join("");
      return d ? tag("path", { d, stroke: ramp[Math.min(ramp.length - 1, Math.round(k * (ramp.length - 1)))], "stroke-width": idx ? 2 : 1, "data-z": L }) : "";
    }).join("")));
    if (labG) o.push(labG);
  }
  o.push(close);
  if (st?.flat) {
    // the answer of a flat site, in the frame itself: no contour is drawn
    o.push(tag("g", { id: "flat" },
      tag("rect", { x: v.ox - 150, y: v.oy + 96, width: 300, height: 88, fill: col.bg, "fill-opacity": 0.9, stroke: col.rule, "stroke-width": 0.8 }) +
      text(c, v.ox, v.oy + 134, t["terrain.flat"], { size: 28, weight: 600, anchor: "middle" }) +
      text(c, v.ox, v.oy + 162, t["terrain.flat_sub"].replace("{r}", n(st.relief, 1)).replace("{f}", String(FLAT_M)), { size: 12, muted: true, anchor: "middle" })));
  }
  o.push(frameAndHeader(c, t["terrain.kicker"], t["terrain.title"]));
  const rng = st ? `${n(st.p5, 0)}–${n(st.p95, 0)} m` : "—";
  o.push(answer(c, !st ? [{ v: "—", k: t.ans.terrain_none }]
    : st.flat ? [{ v: t.ans.flat_v, k: t.ans.flat_k.replace("{r}", n(st.relief, 1)) }, { v: rng, k: t.ans.ground_k }]
    : [{ v: `${n(st.relief, 0)} m`, k: t.ans.relief_k }, { v: rng, k: t.ans.ground_k }]));
  const items: any[] = st && !st.flat
    ? [{ id: "contour", fill: (col.terrain_ramp ?? [col.text])[0], label: t.terrain_step.replace("{s}", String(step)), sub: `${int(levels.length, lang)}`, line: { w: 1 }, n: levels.length },
       { id: "contour-index", fill: (col.terrain_ramp ?? [col.text]).slice(-1)[0], label: t.terrain_idx.replace("{s}", String(step * 5)), sub: `${n(st.min, 0)}–${n(st.max, 0)} m`, line: { w: 2 } }]
    : st ? [{ id: "ground", fill: col.no_data, label: t.terrain_ground, sub: `${rng} · ${t.ans.flat_v.toLowerCase()}`, n: st.n }] : [];
  if (c.p.context !== false && framed(c).length) items.push({ id: "context", fill: col.context, label: t.bld, sub: int(framed(c).length, lang), n: framed(c).length });
  o.push(legend(c, st && !st.flat ? t["terrain.legend"] : t["terrain.legend_flat"], items, [t["terrain.note"]]));
  o.push(footer(c, t["terrain.conf"]));
  o.push("</svg>");
  return o.join("\n") + "\n";
}

