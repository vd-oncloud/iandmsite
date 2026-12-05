// SVG helpers shared by every tile. Pure functions, no DOM, no fs → same output in Node, browser and Worker.
// Determinism rule (check C3): every number goes through `n()`, every list is drawn in a fixed order.

type Pt = [number, number];

/** Number → shortest text with at most `d` decimals; "-0" becomes "0". */
export const n = (x: number, d = 1): string => {
  const s = String(Number(x.toFixed(d)));
  return s === "-0" ? "0" : s;
};

/** Escape text for SVG element content and attribute values. */
export const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Local metres (x east, y north, origin = site centre) → tile pixels. */
export type View = { ox: number; oy: number; k: number };

const pt = (v: View, [x, y]: Pt) => `${n(v.ox + x * v.k)},${n(v.oy - y * v.k)}`;
const ring = (v: View, r: Pt[], close: boolean) => "M" + r.map((p) => pt(v, p)).join("L") + (close ? "Z" : "");

/** GeoJSON geometry (local metres) → SVG path data. */
export function pathD(g: any, v: View): string {
  switch (g.type) {
    case "Polygon": return g.coordinates.map((r: Pt[]) => ring(v, r, true)).join("");
    case "MultiPolygon": return g.coordinates.flat().map((r: Pt[]) => ring(v, r, true)).join("");
    case "LineString": return ring(v, g.coordinates, false);
    case "MultiLineString": return g.coordinates.map((r: Pt[]) => ring(v, r, false)).join("");
    default: return "";
  }
}

/** Does the geometry touch the disc of radius R around the origin? (vertex inside, edge crossing, or disc inside polygon) */
export function touchesDisc(g: any, R: number): boolean {
  const segs: Pt[][] =
    g.type === "Polygon" ? g.coordinates
    : g.type === "MultiPolygon" ? g.coordinates.flat()
    : g.type === "LineString" ? [g.coordinates]
    : g.type === "MultiLineString" ? g.coordinates : [];
  const R2 = R * R;
  for (const s of segs)
    for (let i = 0; i < s.length - 1; i++) {
      const [ax, ay] = s[i], [bx, by] = s[i + 1];
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
      const px = ax + t * dx, py = ay + t * dy;
      if (px * px + py * py <= R2) return true;
    }
  if (g.type === "Polygon" || g.type === "MultiPolygon") {
    const outer: Pt[][] = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map((p: Pt[][]) => p[0]);
    return outer.some((r) => {
      let inside = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++)
        if (r[i][1] > 0 !== r[j][1] > 0 && 0 < ((r[j][0] - r[i][0]) * -r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
      return inside;
    });
  }
  return false;
}

/** Thousands separator without Intl (identical in every runtime). */
export const int = (x: number, lang: "vi" | "en"): string =>
  String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === "vi" ? "." : ",");

/** Percentage with one decimal: vi "22,2 %", en "22.2%". */
export const pct = (part: number, total: number, lang: "vi" | "en"): string => {
  const s = (total ? (100 * part) / total : 0).toFixed(1);
  return lang === "vi" ? `${s.replace(".", ",")} %` : `${s}%`;
};

/** Build an element: tag(name, attrs, children?). Attribute order = insertion order (deterministic). */
export function tag(name: string, attrs: Record<string, string | number | null | undefined>, inner?: string): string {
  const a = Object.entries(attrs)
    .filter(([, v]) => v != null)
    .map(([k, v]) => ` ${k}="${typeof v === "number" ? n(v, 2) : esc(v as string)}"`)
    .join("");
  return inner == null ? `<${name}${a}/>` : `<${name}${a}>${inner}</${name}>`;
}
