// Tile "City block" — the frame cut into blocks by streets of level 1–4 (M7 blocks), coloured by block area, area in ha
// written on the blocks big enough to hold it. Blocks cut by the frame are grey and kept out of the numbers.
// Answer: median area of the whole blocks + how many whole blocks the frame holds.
import { T } from "../i18n.ts";
import { answer, footer, frameAndHeader, page, type Ctx } from "../chrome.ts";
import { framed, legend, spread } from "../parts.ts";
import { int, n, pathD, tag, touchesDisc } from "../svg.ts";
import { blocks, inBlock, BLOCK_MAX_LEVEL, type Block } from "../m7/blocks.ts";
import { dec } from "./walking.ts";
import { markIslands } from "../m7/density.ts";
import { frameArea, frameDist, inside, insideK, touchesFrame } from "../frame.ts";

/** Area classes, ha: < 0.5 · 0.5–1 · 1–2 · 2–4 · ≥ 4 */
export const BLOCK_HA = [0.5, 1, 2, 4];
export const classOf = (x: number, cuts: number[]) => { let k = 0; while (k < cuts.length && x >= cuts[k]) k++; return k; };
export const blockGeom = (b: Block) => ({ type: "Polygon", coordinates: [b.ring, ...b.holes].map((r) => [...r, r[0]]) });
export const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0;
};

/** Buildings as thin outlines over the blocks (switch `context`). */
export function outlines(c: Ctx, list: any[]): string {
  if (!list.length || c.p.context === false) return "";
  return tag("g", { id: "context", fill: "none", stroke: c.s.color.text, "stroke-width": 0.5, "stroke-opacity": 0.45, "data-n": list.length },
    tag("path", { d: list.map((b) => pathD(b.footprint, c.v)).join("") }));
}

/** Numbers written on blocks: centroid inside the block, block ≥ minPx² on the tile, labels ≥ 40 px apart. */
export function blockLabels(c: Ctx, id: string, list: { b: Block; s: string }[], minPx = 2400): string {
  const k2 = c.v.k * c.v.k;
  const cand = list.filter((x) => x.b.area * k2 >= minPx && inBlock(x.b.c, x.b)).sort((a, b) => b.b.area - a.b.area);
  const at = spread(c, cand, (x) => x.b.c, 60, 40);
  if (!at.length) return "";
  return tag("g", { id, "font-family": c.s.font.mono, "font-size": 11.5, "font-weight": 600, "text-anchor": "middle", fill: c.s.color.text, stroke: c.s.color.bg,
    "stroke-width": 3, "paint-order": "stroke", "data-n": at.length },
    at.map((p) => tag("text", { x: n(p.x), y: n(p.y + 4), "data-id": p.it.b.id }, p.it.s)).join(""));
}

export function block(c: Ctx): string {
  const { s, lang, R, v } = c, col = s.color, t = T[lang] as any;
  c.site.roads.filter((f: any) => (f.level ?? 5) <= BLOCK_MAX_LEVEL && touchesFrame(f.geometry, c.f)).forEach((f: any) => c.used.add(f.source));
  const bl = markIslands(blocks(c.site.roads, c.f), c.site.buildings);
  const CLS = (k: number) => col.block_band?.[k] ?? col.tier[k];
  const [open, close] = page(c, "block");
  const o = [open];
  const isl = bl.filter((b) => b.island), whole = bl.filter((b) => !b.cut && !b.island), cut = bl.filter((b) => b.cut && !b.island);
  const groups = BLOCK_HA.map(() => [] as Block[]).concat([[]]);
  whole.forEach((b) => groups[classOf(b.area / 1e4, BLOCK_HA)].push(b));
  const gap = { stroke: col.bg, "stroke-width": 2.2, "stroke-linejoin": "round" };
  if (cut.length) o.push(tag("g", { id: "block-cut", fill: col.block_cut ?? col.context, ...gap, "fill-rule": "evenodd", "data-n": cut.length },
    cut.map((b) => tag("path", { d: pathD(blockGeom(b), v), "data-id": b.id })).join("")));
  if (isl.length) o.push(tag("g", { id: "block-island", fill: col.block_island ?? col.bg, ...gap, "fill-rule": "evenodd", "data-n": isl.length },
    isl.map((b) => tag("path", { d: pathD(blockGeom(b), v), "data-id": b.id })).join("")));
  groups.forEach((list, k) => list.length && o.push(tag("g", { id: `block${k}`, fill: CLS(k), ...gap, "fill-rule": "evenodd", "data-n": list.length },
    list.map((b) => tag("path", { d: pathD(blockGeom(b), v), "data-id": b.id })).join(""))));
  o.push(outlines(c, framed(c)));
  o.push(blockLabels(c, "block-labels", whole.map((b) => ({ b, s: dec(b.area / 1e4, 1, lang) }))));
  o.push(close);
  o.push(frameAndHeader(c, t["block.kicker"], t["block.title"]));
  const ha = whole.map((b) => b.area / 1e4);
  o.push(answer(c, whole.length
    ? [{ v: `${dec(median(ha), 2, lang)} ha`, k: t.ans.block_med, color: CLS(2) }, { v: int(whole.length, lang), k: t.ans.block_n }]
    : [{ v: "—", k: t.ans.block_none }]));
  const items: any[] = groups.map((list, k) => list.length ? { id: `block${k}`, fill: CLS(k), label: t.block_band[k],
    sub: `${int(list.length, lang)} · ${dec(list.reduce((a, b) => a + b.area, 0) / 1e4, 1, lang)} ha`, n: list.length } : null).filter(Boolean);
  if (cut.length) items.push({ id: "block-cut", fill: col.block_cut ?? col.context, label: t.block_cut, sub: int(cut.length, lang), n: cut.length });
  if (isl.length) items.push({ id: "block-island", fill: col.block_island ?? col.bg, label: t.block_island, sub: int(isl.length, lang), n: isl.length });
  o.push(legend(c, t["block.legend"], items, [t["block.note"]]));
  o.push(footer(c, t["block.conf"]));
  o.push("</svg>");
  return o.join("\n") + "\n";
}
