// M7 · floor area per city block (Shared core). A building belongs to the block holding the centroid of its first outer ring.
// Floors = height / FLOOR_M rounded, at least 1 (same rule as the floor labels); no height → counted in coverage only.
import { FLOOR_M } from "../chrome.ts";
import { centroid } from "../parts.ts";
import { inBlock, type Block } from "./blocks.ts";

export type BlockUse = { block: Block; foot: number; floor: number; n: number; no_h: number };

export const floorsOf = (h: number | null | undefined) => (h == null ? null : Math.max(1, Math.round(h / FLOOR_M)));

/** Traffic islands and medians between carriageways are faces too: no building inside and small (< ISLAND_M2) or thin
 *  (compactness 4πA/P² < ISLAND_THIN). Marked `island`, drawn as road space, kept out of block statistics. */
export const ISLAND_M2 = 1000, ISLAND_THIN = 0.3;
export function markIslands(bl: Block[], buildings: any[]): Block[] {
  const cs = buildings.map((b) => centroid(b.footprint));
  for (const b of bl) {
    let P = 0;
    for (let i = 0; i < b.ring.length; i++) {
      const p = b.ring[i], q = b.ring[(i + 1) % b.ring.length];
      P += Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
    const thin = (4 * Math.PI * b.area) / (P * P) < ISLAND_THIN;
    b.island = (b.area < ISLAND_M2 || thin) && !cs.some((c) => inBlock(c, b));
  }
  return bl;
}

export function blockUse(bl: Block[], buildings: any[]): BlockUse[] {
  const out: BlockUse[] = bl.map((block) => ({ block, foot: 0, floor: 0, n: 0, no_h: 0 }));
  const sorted = [...buildings].sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const b of sorted) {
    const p = centroid(b.footprint);
    const u = out.find((x) => inBlock(p, x.block));
    if (!u) continue;
    const f = floorsOf(b.height_m);
    u.n++; u.foot += b.foot_m2 ?? b.area_m2; // B6 masses: share of the union (overlaps once)
    if (f == null) u.no_h++;
    else u.floor += b.gfa_m2 ?? b.area_m2 * f; // B6 masses: share of floor area, each floor once
  }
  return out;
}
