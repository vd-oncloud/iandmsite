// M7 · city blocks = the pieces of the round frame cut by streets (Shared core, pure + deterministic).
// Streets = road levels 1–4 (named main streets … residential); level 5 (service, footway, alleys) does not cut a block.
// 1 clip every segment to the frame disc, add the frame circle as edges · 2 node: split segments where they cross or touch
// 3 drop dead ends (degree-1 nodes, repeatedly) · 4 trace the faces of the planar graph (left-hand rule)
// 5 positive faces = blocks; a component not linked to the rest (closed loop inside a block) becomes a hole of the block around it.
// Blocks that use a piece of the frame circle are "cut by the frame" (real block is bigger) — drawn, but kept out of the statistics.
// Square frame (B10): segments clipped to the square, its 4 corners + the clipped ends are the frame edges.
import { asFrame, clipBox, type Fr } from "../frame.ts";
type Pt = [number, number];

export const BLOCK_MAX_LEVEL = 4;
const CIRCLE_N = 360; // frame circle as a 360-gon (area error 0,005 %)
const EPS = 1e-7;
/** A block is "cut by the frame" when more than this much of its edge is the frame ring (touching it at a crossing is not). */
const CUT_MIN = 0.5;

export type Block = { id: string; ring: Pt[]; holes: Pt[][]; area: number; cut: boolean; c: Pt; island?: boolean };

const key = (p: Pt) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
const ringArea = (r: Pt[]) => {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};
export function inRing(p: Pt, r: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  return inside;
}
export const inBlock = (p: Pt, b: Block) => inRing(p, b.ring) && !b.holes.some((h) => inRing(p, h));

export function blocks(roads: any[], fr: number | Fr): Block[] {
  const f = asFrame(fr), R = f.R, sq = f.shape === "square";
  // 1 · segments inside the disc + where they leave it
  const segs: { a: Pt; b: Pt; circle: boolean }[] = [];
  const onCircle: number[] = []; // angles of clipped ends
  const onSquare: Pt[] = []; // clipped ends on the square
  const list = roads.filter((f) => (f.level ?? 5) <= BLOCK_MAX_LEVEL).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const f of list) {
    const lines: Pt[][] = f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [];
    for (const l of lines)
      for (let i = 0; i < l.length - 1; i++) {
        const [ax, ay] = l[i], [bx, by] = l[i + 1];
        const dx = bx - ax, dy = by - ay, A = dx * dx + dy * dy;
        if (!A) continue;
        if (sq) {
          const tt = clipBox(ax, ay, bx, by, R);
          if (!tt || tt[1] - tt[0] <= EPS) continue;
          const at = (t: number, cut: boolean): Pt => {
            let x = ax + t * dx, y = ay + t * dy;
            if (!cut) return [x, y];
            if (Math.abs(Math.abs(x) - R) < 1e-6) x = Math.sign(x) * R; // exactly on the edge it crosses
            if (Math.abs(Math.abs(y) - R) < 1e-6) y = Math.sign(y) * R;
            onSquare.push([x, y]);
            return [x, y];
          };
          segs.push({ a: at(tt[0], tt[0] > 0), b: at(tt[1], tt[1] < 1), circle: false });
          continue;
        }
        const B = 2 * (ax * dx + ay * dy), C = ax * ax + ay * ay - R * R, D = B * B - 4 * A * C;
        if (D <= 0) continue;
        const s = Math.sqrt(D), t0 = Math.max(0, (-B - s) / (2 * A)), t1 = Math.min(1, (-B + s) / (2 * A));
        if (t1 - t0 <= EPS) continue;
        const at = (t: number, cut: boolean): Pt => {
          const x = ax + t * dx, y = ay + t * dy;
          if (!cut) return [x, y];
          const g = Math.atan2(y, x);
          onCircle.push(g);
          return [R * Math.cos(g), R * Math.sin(g)];
        };
        segs.push({ a: at(t0, t0 > 0), b: at(t1, t1 < 1), circle: false });
      }
  }
  // frame circle: regular vertices + the clipped ends, in angle order
  // (square: 4 corners + clipped ends, in angle order — the angle runs monotonic round a convex frame)
  const cpts: Pt[] = sq
    ? [[-R, -R], [R, -R], [R, R], [-R, R], ...onSquare].map((p): [number, Pt] => [Math.atan2(p[1], p[0]), p]).sort((a, b) => a[0] - b[0]).map((x) => x[1])
    : [...Array.from({ length: CIRCLE_N }, (_, i) => -Math.PI + (2 * Math.PI * i) / CIRCLE_N), ...onCircle].sort((a, b) => a - b).map((g): Pt => [R * Math.cos(g), R * Math.sin(g)]);
  cpts.forEach((p, i) => segs.push({ a: p, b: cpts[(i + 1) % cpts.length], circle: true }));

  // 2 · node: split every segment where another crosses or touches it (grid of 40 m cells to find candidates)
  const cuts: number[][] = segs.map(() => []);
  const G = 40, grid = new Map<string, number[]>();
  segs.forEach((s, i) => {
    const x0 = Math.floor(Math.min(s.a[0], s.b[0]) / G), x1 = Math.floor(Math.max(s.a[0], s.b[0]) / G);
    const y0 = Math.floor(Math.min(s.a[1], s.b[1]) / G), y1 = Math.floor(Math.max(s.a[1], s.b[1]) / G);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const k = `${x},${y}`, c = grid.get(k);
      c ? c.push(i) : grid.set(k, [i]);
    }
  });
  const seen = new Set<number>();
  for (const cell of [...grid.keys()].sort()) {
    const ids = grid.get(cell)!;
    for (let x = 0; x < ids.length; x++)
      for (let y = x + 1; y < ids.length; y++) {
        const i = ids[x], j = ids[y], pk = i * segs.length + j;
        if (seen.has(pk)) continue;
        seen.add(pk);
        const s = segs[i], t = segs[j];
        if (s.circle && t.circle) continue;
        const rx = s.b[0] - s.a[0], ry = s.b[1] - s.a[1], sx = t.b[0] - t.a[0], sy = t.b[1] - t.a[1];
        const den = rx * sy - ry * sx;
        if (Math.abs(den) < 1e-12) continue; // parallel / collinear overlaps: rare in road data, left as they are
        const qx = t.a[0] - s.a[0], qy = t.a[1] - s.a[1];
        const u = (qx * sy - qy * sx) / den, w = (qx * ry - qy * rx) / den;
        if (u < -EPS || u > 1 + EPS || w < -EPS || w > 1 + EPS) continue;
        if (u > EPS && u < 1 - EPS) cuts[i].push(u);
        if (w > EPS && w < 1 - EPS) cuts[j].push(w);
      }
  }

  // graph: nodes by cm key, undirected edges deduplicated
  const nodes = new Map<string, number>(), P: Pt[] = [], isCircle = new Set<string>();
  const nb: Set<number>[] = [];
  const node = (p: Pt) => {
    const k = key(p);
    let i = nodes.get(k);
    if (i === undefined) { i = P.length; nodes.set(k, i); P.push(p); nb.push(new Set()); }
    return i;
  };
  segs.forEach((s, i) => {
    const ts = [0, ...cuts[i].sort((a, b) => a - b), 1];
    for (let k = 0; k < ts.length - 1; k++) {
      const p = (t: number): Pt => [s.a[0] + t * (s.b[0] - s.a[0]), s.a[1] + t * (s.b[1] - s.a[1])];
      const a = node(p(ts[k])), b = node(p(ts[k + 1]));
      if (a === b) continue;
      nb[a].add(b); nb[b].add(a);
      if (s.circle) isCircle.add(a < b ? `${a}-${b}` : `${b}-${a}`);
    }
  });

  // 3 · drop dead ends
  const stack = nb.map((s, i) => i).filter((i) => nb[i].size === 1);
  while (stack.length) {
    const i = stack.pop()!;
    if (nb[i].size !== 1) continue;
    const j = [...nb[i]][0];
    nb[i].delete(j); nb[j].delete(i);
    if (nb[j].size === 1) stack.push(j);
  }

  // 4 · faces: outgoing edges sorted counter-clockwise; next(u→v) = edge just before v→u in that order
  const order: number[][] = nb.map((s, v) =>
    [...s].sort((a, b) => Math.atan2(P[a][1] - P[v][1], P[a][0] - P[v][0]) - Math.atan2(P[b][1] - P[v][1], P[b][0] - P[v][0]) || a - b));
  const comp = new Int32Array(P.length).fill(-1); // connected component of each node (an island loop = hole of its host)
  for (let s0 = 0, nc = 0; s0 < P.length; s0++) {
    if (comp[s0] >= 0 || !nb[s0].size) continue;
    const st = [s0]; comp[s0] = nc;
    while (st.length) for (const w of nb[st.pop()!]) if (comp[w] < 0) { comp[w] = nc; st.push(w); }
    nc++;
  }
  const used = new Set<string>();
  const faces: { ring: Pt[]; area: number; cut: boolean; comp: number }[] = [];
  for (let u0 = 0; u0 < P.length; u0++)
    for (const v0 of order[u0]) {
      if (used.has(`${u0}>${v0}`)) continue;
      const ring: Pt[] = [];
      let u = u0, v = v0, onRing = 0, guard = 0;
      while (!used.has(`${u}>${v}`) && guard++ < 1e6) {
        used.add(`${u}>${v}`);
        ring.push(P[u]);
        if (isCircle.has(u < v ? `${u}-${v}` : `${v}-${u}`)) onRing += Math.hypot(P[v][0] - P[u][0], P[v][1] - P[u][1]);
        const o = order[v], k = o.indexOf(u);
        const w = o[(k - 1 + o.length) % o.length];
        u = v; v = w;
      }
      faces.push({ ring, area: ringArea(ring), cut: onRing > CUT_MIN, comp: comp[u0] });
    }

  // 5 · blocks + holes
  const pos = faces.filter((f) => f.area > 1);
  const neg = faces.filter((f) => f.area < -1);
  const outer = neg.reduce((m, f) => (f.area < m.area ? f : m), neg[0]); // the frame circle, clockwise
  const out: (Block & { comp: number })[] = pos.map((f) => ({ id: "", ring: f.ring, holes: [], area: f.area, cut: f.cut, c: [0, 0] as Pt, comp: f.comp }));
  for (const f of neg) {
    if (f === outer) continue;
    const host = out.filter((b) => b.comp !== f.comp && inRing(f.ring[0], b.ring)).sort((a, b) => a.area - b.area)[0];
    if (host) { host.holes.push(f.ring); host.area += f.area; }
  }
  for (const b of out) {
    let x = 0, y = 0, A = 0;
    for (let i = 0; i < b.ring.length; i++) {
      const p = b.ring[i], q = b.ring[(i + 1) % b.ring.length], cr = p[0] * q[1] - q[0] * p[1];
      A += cr; x += (p[0] + q[0]) * cr; y += (p[1] + q[1]) * cr;
    }
    b.c = A ? [x / (3 * A), y / (3 * A)] : b.ring[0];
  }
  out.sort((a, b) => b.area - a.area || a.c[0] - b.c[0] || a.c[1] - b.c[1]);
  out.forEach((b, i) => (b.id = `k${String(i + 1).padStart(3, "0")}`));
  return out.map(({ comp: _, ...b }) => b);
}
