// M7 · walking time from the site centre along the road network (Shared core, pure + deterministic).
// Graph: every road vertex is a node (key = coordinates to the cm; Overture segments share vertices at junctions),
// consecutive vertices are edges. Start = the centre snapped to the nearest edge (the snap distance is walked too).
// Dijkstra with a binary heap, ties broken by node key → same result in every runtime.
import { asFrame, type Fr } from "../frame.ts";
type Pt = [number, number];

/** Walking speed: 4.8 km/h = 80 m per minute (common planning value; ITE / TCVN guides use 4–5 km/h). */
export const WALK_M_PER_MIN = 80;
/** Classes nobody walks on. */
export const NO_WALK = new Set(["motorway", "motorway_link"]);
/** Bands in minutes: [0,5) [5,10) [10,15) [15,∞). */
export const BANDS = [5, 10, 15];
/** Pieces are cut at most this long (m) so each takes the time of its midpoint. */
const STEP = 4;

export type WalkPiece = { pts: Pt[]; band: number; id: string }; // band 0…3 by minutes, 4 = not connected to the start
export type Walk = { pieces: WalkPiece[]; start: Pt; snap_m: number; max_in_R: number; minutes: (p: Pt) => number }; // max_in_R: longest walk (m) to a road point inside R

const key = (p: Pt) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;

export function walk(roads: any[], fr: number | Fr = Infinity): Walk {
  const f = asFrame(fr), R = f.R, sq = f.shape === "square";
  const nodes = new Map<string, number>(); // key → index
  const P: Pt[] = [];
  const adj: [number, number][][] = []; // [to, length]
  const edges: { a: number; b: number; id: string }[] = [];
  const node = (p: Pt) => {
    const k = key(p);
    let i = nodes.get(k);
    if (i === undefined) { i = P.length; nodes.set(k, i); P.push([p[0], p[1]]); adj.push([]); }
    return i;
  };
  const list = roads.filter((f) => !NO_WALK.has(f.class)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const f of list) {
    const lines: Pt[][] = f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [];
    for (const l of lines)
      for (let i = 0; i < l.length - 1; i++) {
        const a = node(l[i]), b = node(l[i + 1]);
        if (a !== b) edges.push({ a, b, id: f.id });
      }
  }
  // snap the centre to the nearest edge
  let best = -1, bt = 0, bd = Infinity;
  edges.forEach((e, i) => {
    const [ax, ay] = P[e.a], [bx, by] = P[e.b], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < bd - 1e-9) (bd = d), (best = i), (bt = t);
  });
  const dist = new Float64Array(P.length + 1).fill(Infinity);
  const S = P.length; // virtual start node
  let start: Pt = [0, 0];
  for (const e of edges) {
    const L = Math.hypot(P[e.b][0] - P[e.a][0], P[e.b][1] - P[e.a][1]);
    adj[e.a].push([e.b, L]); adj[e.b].push([e.a, L]);
  }
  const heap: [number, number][] = []; // [dist, node]
  const less = (x: [number, number], y: [number, number]) => x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]);
  const push = (it: [number, number]) => {
    heap.push(it);
    for (let i = heap.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (!less(heap[i], heap[p])) break;
      [heap[i], heap[p]] = [heap[p], heap[i]]; i = p;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]]; i = m;
      }
    }
    return top;
  };
  if (best >= 0) {
    const e = edges[best], [ax, ay] = P[e.a], [bx, by] = P[e.b];
    start = [ax + bt * (bx - ax), ay + bt * (by - ay)];
    const L = Math.hypot(bx - ax, by - ay);
    dist[S] = 0;
    for (const [to, d] of [[e.a, bd + bt * L], [e.b, bd + (1 - bt) * L]] as [number, number][])
      if (d < dist[to]) { dist[to] = d; push([d, to]); }
    while (heap.length) {
      const [d, u] = pop();
      if (d > dist[u]) continue;
      for (const [w, L2] of adj[u]) {
        const nd = d + L2;
        if (nd < dist[w]) { dist[w] = nd; push([nd, w]); }
      }
    }
  }
  const snapEdge = best >= 0 ? edges[best] : null;
  // metres to a point at distance s along edge a→b (reached from either end; the start edge also from the start point)
  const along = (e: { a: number; b: number }, s: number, L: number) => {
    let d = Math.min(dist[e.a] + s, dist[e.b] + (L - s));
    if (e === snapEdge) d = Math.min(d, bd + Math.abs(s - bt * L));
    return d;
  };
  const bandOf = (m: number) => {
    if (!isFinite(m)) return 4;
    for (let i = 0; i < BANDS.length; i++) if (m < BANDS[i] * WALK_M_PER_MIN) return i;
    return BANDS.length;
  };
  // cut each edge into ≤ STEP m pieces, join runs of the same band per road
  const pieces: WalkPiece[] = [];
  let maxIn = 0;
  for (const e of edges) {
    const [ax, ay] = P[e.a], [bx, by] = P[e.b], L = Math.hypot(bx - ax, by - ay);
    const k = Math.max(1, Math.ceil(L / STEP));
    let cur: WalkPiece | null = null;
    for (let i = 0; i < k; i++) {
      const s0 = (i / k) * L, s1 = ((i + 1) / k) * L, dm = along(e, (s0 + s1) / 2, L), band = bandOf(dm);
      const mx = ax + ((bx - ax) * (i + 0.5)) / k, my = ay + ((by - ay) * (i + 0.5)) / k;
      if (isFinite(dm) && (sq ? Math.abs(mx) <= R && Math.abs(my) <= R : mx * mx + my * my <= R * R) && dm > maxIn) maxIn = dm;
      const p1: Pt = [ax + ((bx - ax) * (i + 1)) / k, ay + ((by - ay) * (i + 1)) / k];
      if (cur && cur.band === band) cur.pts.push(p1);
      else {
        cur = { pts: [[ax + ((bx - ax) * i) / k, ay + ((by - ay) * i) / k], p1], band, id: e.id };
        pieces.push(cur);
      }
    }
  }
  // walking minutes to any point: nearest edge point + its network distance (for the answer block / app probes)
  const minutes = (p: Pt) => {
    let m = Infinity, dd = Infinity;
    for (const e of edges) {
      const [ax, ay] = P[e.a], [bx, by] = P[e.b], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      const t = L2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2)) : 0;
      const d = Math.hypot(ax + t * dx - p[0], ay + t * dy - p[1]);
      if (d < dd - 1e-9) { dd = d; m = d + along(e, t * Math.sqrt(L2), Math.sqrt(L2)); }
    }
    return m / WALK_M_PER_MIN;
  };
  return { pieces, start, snap_m: isFinite(bd) ? bd : 0, max_in_R: maxIn, minutes };
}
