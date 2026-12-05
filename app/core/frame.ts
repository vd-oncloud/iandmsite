// The site frame (khung) every tile and calculator reads: round (centre + radius) or square (centre + half side,
// sides north–south / east–west). One place answers "is this inside the frame", "how much of it", "how big is it",
// so a tile does not need to know the shape. Round-frame arithmetic is kept operation for operation as it was
// before the square frame came (B10), so round tiles stay byte-identical to their golden files.
type Pt = [number, number];

export type FrameShape = "circle" | "square";
/** Frame in local metres around the site centre. R = radius (circle) or half the side (square). */
export type Fr = { shape: FrameShape; R: number };

/** Frame of a Site context (frame.shape + frame.radius_m; square radius_m = half side). Other shapes are refused. */
export function frameOf(site: any): Fr {
  const s = site.frame.shape;
  if (s !== "circle" && s !== "square") throw new Error(`frame '${s}': only the round and square frames are drawn`);
  return { shape: s, R: site.frame.radius_m };
}
/** A bare radius (older callers) is a round frame. */
export const asFrame = (f: number | Fr): Fr => (typeof f === "number" ? { shape: "circle", R: f } : f);
export const isSquare = (f: Fr) => f.shape === "square";

/** Point inside (or on) the frame. */
export const inside = (f: Fr, x: number, y: number): boolean =>
  f.shape === "square" ? Math.abs(x) <= f.R && Math.abs(y) <= f.R : x * x + y * y <= f.R * f.R;
/** Point inside the frame scaled by k (labels kept clear of the edge). */
export const insideK = (f: Fr, x: number, y: number, k: number): boolean =>
  f.shape === "square" ? Math.max(Math.abs(x), Math.abs(y)) <= k * f.R : Math.hypot(x, y) <= k * f.R;
/** Area of the frame, m². */
export const frameArea = (f: Fr): number => (f.shape === "square" ? 4 * f.R * f.R : Math.PI * f.R * f.R);
/** Half width of the frame on the horizontal line y (scan-line area). */
export const halfAt = (f: Fr, y: number): number =>
  f.shape === "square" ? (Math.abs(y) <= f.R ? f.R : 0) : Math.sqrt(Math.max(0, f.R * f.R - y * y));
/** Distance of a point from the centre in the frame's own measure (circle: Euclid; square: the larger of |x|, |y|). */
export const frameDist = (f: Fr, x: number, y: number): number => (f.shape === "square" ? Math.max(Math.abs(x), Math.abs(y)) : Math.hypot(x, y));

/** Part of segment a→b inside the square |x|,|y| ≤ R as [t0, t1] (Liang–Barsky), null when outside. */
export function clipBox(ax: number, ay: number, bx: number, by: number, R: number): [number, number] | null {
  const dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, ax + R], [dx, R - ax], [-dy, ay + R], [dy, R - ay]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return null; if (t > t0) t0 = t; }
    else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return t1 >= t0 ? [t0, t1] : null;
}

const segsOf = (g: any): Pt[][] =>
  g.type === "Polygon" ? g.coordinates
  : g.type === "MultiPolygon" ? g.coordinates.flat()
  : g.type === "LineString" ? [g.coordinates]
  : g.type === "MultiLineString" ? g.coordinates : [];

/** Does the geometry touch the frame? (an edge reaches it, or the frame lies inside a polygon) */
export function touchesFrame(g: any, f: Fr): boolean {
  if (f.shape !== "square") return touchesDiscR(g, f.R);
  for (const s of segsOf(g))
    for (let i = 0; i < s.length - 1; i++) if (clipBox(s[i][0], s[i][1], s[i + 1][0], s[i + 1][1], f.R)) return true;
  return originInPolygon(g);
}

/** Round frame test (svg.ts touchesDisc, unchanged). */
function touchesDiscR(g: any, R: number): boolean {
  const R2 = R * R;
  for (const s of segsOf(g))
    for (let i = 0; i < s.length - 1; i++) {
      const [ax, ay] = s[i], [bx, by] = s[i + 1];
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
      const px = ax + t * dx, py = ay + t * dy;
      if (px * px + py * py <= R2) return true;
    }
  return originInPolygon(g);
}

function originInPolygon(g: any): boolean {
  if (g.type !== "Polygon" && g.type !== "MultiPolygon") return false;
  const outer: Pt[][] = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map((p: Pt[][]) => p[0]);
  return outer.some((r) => {
    let inside = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++)
      if (r[i][1] > 0 !== r[j][1] > 0 && 0 < ((r[j][0] - r[i][0]) * -r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
    return inside;
  });
}

/** Length of a line geometry inside the frame (exact clipping: segment–circle or segment–square). */
export function lengthIn(g: any, f: Fr): number {
  const lines: Pt[][] = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
  const R = f.R;
  let L = 0;
  for (const l of lines)
    for (let i = 0; i < l.length - 1; i++) {
      const [ax, ay] = l[i], [bx, by] = l[i + 1];
      const dx = bx - ax, dy = by - ay, a = dx * dx + dy * dy;
      if (!a) continue;
      if (f.shape === "square") {
        const t = clipBox(ax, ay, bx, by, R);
        if (t && t[1] > t[0]) L += (t[1] - t[0]) * Math.sqrt(a);
        continue;
      }
      const b = 2 * (ax * dx + ay * dy), cc = ax * ax + ay * ay - R * R, disc = b * b - 4 * a * cc;
      if (disc <= 0) continue;
      const s = Math.sqrt(disc), t0 = Math.max(0, (-b - s) / (2 * a)), t1 = Math.min(1, (-b + s) / (2 * a));
      if (t1 > t0) L += (t1 - t0) * Math.sqrt(a);
    }
  return L;
}

/** Zone of a point (0…7 compass from north clockwise, 8 = centre), 9 zones of equal area:
 *  circle — centre disc R/3 + 8 sectors of 45°; square — the 3 × 3 grid of equal cells (centre cell + 8 around). */
export function zoneOf(f: Fr, x: number, y: number): number {
  if (f.shape === "square") {
    const t = f.R / 3, col = x < -t ? -1 : x > t ? 1 : 0, row = y < -t ? -1 : y > t ? 1 : 0;
    if (!col && !row) return 8;
    return SQ_ZONE[(row + 1) * 3 + (col + 1)];
  }
  const d = Math.hypot(x, y);
  return d < f.R / 3 ? 8 : Math.round(((Math.atan2(x, y) * 180) / Math.PI + 360) / 45) % 8;
}
// (row −1…1 south→north, col −1…1 west→east) → zone
const SQ_ZONE = [5, 4, 3, 6, 8, 2, 7, 0, 1];
