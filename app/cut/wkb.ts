// Minimal WKB (ISO / OGC, 2D) reader and writer for the geometry types a Region pack carries.
// Coordinates come out as GeoJSON-shaped nested arrays so the cutter can project them and hand them to GEOS.
export type Geom =
  | { type: "Point"; coordinates: number[] }
  | { type: "LineString"; coordinates: number[][] }
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPoint"; coordinates: number[][] }
  | { type: "MultiLineString"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] }
  | { type: "GeometryCollection"; geometries: Geom[] };

const NAMES = ["", "Point", "LineString", "Polygon", "MultiPoint", "MultiLineString", "MultiPolygon", "GeometryCollection"];

export function readWkb(bytes: Uint8Array): Geom {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0;
  const geom = (): Geom => {
    const le = dv.getUint8(o) === 1;
    o += 1;
    let t = dv.getUint32(o, le);
    o += 4;
    let dim = 2;
    if (t & 0x80000000) dim++, (t &= 0xffff); // EWKB Z flag
    if (t & 0x40000000) dim++, (t &= 0xffff); // EWKB M flag
    if (t & 0x20000000) (t &= 0xffff), (o += 4); // EWKB SRID
    if (t > 1000) (dim += Math.floor(t / 1000) === 3 ? 2 : 1), (t %= 1000); // ISO Z / M / ZM
    const u32 = () => ((o += 4), dv.getUint32(o - 4, le));
    const pt = () => {
      const p = [dv.getFloat64(o, le), dv.getFloat64(o + 8, le)];
      o += 8 * dim;
      return p;
    };
    const seq = () => Array.from({ length: u32() }, pt);
    const poly = () => Array.from({ length: u32() }, seq);
    switch (t) {
      case 1: return { type: "Point", coordinates: pt() };
      case 2: return { type: "LineString", coordinates: seq() };
      case 3: return { type: "Polygon", coordinates: poly() };
      case 4: case 5: case 6: {
        const parts = Array.from({ length: u32() }, () => (geom() as any).coordinates);
        return { type: NAMES[t], coordinates: parts } as Geom;
      }
      case 7: return { type: "GeometryCollection", geometries: Array.from({ length: u32() }, geom) };
      default: throw new Error(`WKB type ${t} not supported`);
    }
  };
  return geom();
}

export function writeWkb(g: Geom): Uint8Array {
  const out: number[] = [];
  const buf = new ArrayBuffer(8), dv = new DataView(buf), u8 = new Uint8Array(buf);
  const u32 = (n: number) => (dv.setUint32(0, n, true), out.push(...u8.subarray(0, 4)));
  const f64 = (n: number) => (dv.setFloat64(0, n, true), out.push(...u8));
  const head = (t: number) => (out.push(1), u32(t));
  const pt = (p: number[]) => (f64(p[0]), f64(p[1]));
  const seq = (s: number[][]) => (u32(s.length), s.forEach(pt));
  const poly = (r: number[][][]) => (u32(r.length), r.forEach(seq));
  const geom = (g: Geom): void => {
    switch (g.type) {
      case "Point": head(1); return void pt(g.coordinates);
      case "LineString": head(2); return void seq(g.coordinates);
      case "Polygon": head(3); return void poly(g.coordinates);
      case "MultiPoint": head(4); u32(g.coordinates.length); return void g.coordinates.forEach((c) => (head(1), pt(c)));
      case "MultiLineString": head(5); u32(g.coordinates.length); return void g.coordinates.forEach((c) => (head(2), seq(c)));
      case "MultiPolygon": head(6); u32(g.coordinates.length); return void g.coordinates.forEach((c) => (head(3), poly(c)));
      case "GeometryCollection": head(7); u32(g.geometries.length); return void g.geometries.forEach(geom);
    }
  };
  geom(g);
  return Uint8Array.from(out);
}

/** Apply fn to every [x, y] pair (returns a new geometry). */
export function mapCoords(g: Geom, fn: (p: number[]) => number[]): Geom {
  const deep = (c: any): any => (typeof c[0] === "number" ? fn(c) : c.map(deep));
  return g.type === "GeometryCollection"
    ? { type: g.type, geometries: g.geometries.map((x) => mapCoords(x, fn)) }
    : ({ type: g.type, coordinates: deep(g.coordinates) } as Geom);
}
