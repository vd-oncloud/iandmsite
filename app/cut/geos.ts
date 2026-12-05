// Thin wrapper over geos-wasm (GEOS C API in WebAssembly) — the same geometry engine shapely uses, so the
// TypeScript cutter reproduces pipeline/cut_site.py operation for operation (buffer, intersection, union,
// set_precision, simplify). Geometries move in and out as WKB. Every handle must be freed with drop().
import initGeosJs from "geos-wasm";
import { readWkb, writeWkb, type Geom } from "./wkb.ts";

export type G = number & { readonly __geos: unique symbol };

export async function loadGeos() {
  const geos: any = await initGeosJs();
  const M = geos.Module;
  const reader = geos.GEOSWKBReader_create();
  const writer = geos.GEOSWKBWriter_create();
  geos.GEOSWKBWriter_setOutputDimension(writer, 2);
  const tmp = M._malloc(8);
  const check = (p: number, what: string) => {
    if (!p) throw new Error(`GEOS ${what} failed`);
    return p as G;
  };

  const api = {
    version: geos.GEOSversion() as string,
    fromWkb(bytes: Uint8Array): G {
      const p = M._malloc(bytes.length);
      M.HEAPU8.set(bytes, p);
      const g = geos.GEOSWKBReader_read(reader, p, bytes.length);
      M._free(p);
      return check(g, "WKB read");
    },
    fromGeom: (g: Geom): G => api.fromWkb(writeWkb(g)),
    toGeom(g: G): Geom {
      const p = geos.GEOSWKBWriter_write(writer, g, tmp);
      const n = M.getValue(tmp, "i32") >>> 0;
      const bytes = M.HEAPU8.slice(p, p + n);
      geos.GEOSFree(p);
      return readWkb(bytes);
    },
    drop: (g: G) => void geos.GEOSGeom_destroy(g),
    isEmpty: (g: G) => geos.GEOSisEmpty(g) === 1,
    intersects: (a: G, b: G) => geos.GEOSIntersects(a, b) === 1,
    within: (a: G, b: G) => geos.GEOSWithin(a, b) === 1,
    area(g: G): number {
      geos.GEOSArea(g, tmp);
      return M.getValue(tmp, "double");
    },
    /** shapely .buffer(d, quad_segs) — round cap, round join, mitre 5. */
    buffer: (g: G, d: number, quadSegs: number) => check(geos.GEOSBuffer(g, d, quadSegs), "buffer"),
    intersection: (a: G, b: G) => check(geos.GEOSIntersection(a, b), "intersection"),
    /** shapely.set_precision(g, grid, mode='valid_output'). */
    setPrecision: (g: G, grid: number) => check(geos.GEOSGeom_setPrecision(g, grid, 0), "set_precision"),
    /** shapely .simplify(tol) with preserve_topology=True (default). */
    simplify: (g: G, tol: number) => check(geos.GEOSTopologyPreserveSimplify(g, tol), "simplify"),
    /** shapely.unary_union(list): GEOS takes ownership of the parts. */
    unaryUnion(parts: G[]): G {
      const arr = M._malloc(4 * Math.max(parts.length, 1));
      parts.forEach((g, i) => M.setValue(arr + 4 * i, g, "i32"));
      const coll = check(geos.GEOSGeom_createCollection(7, arr, parts.length), "collection");
      M._free(arr);
      const u = check(geos.GEOSUnaryUnion(coll), "unary_union");
      geos.GEOSGeom_destroy(coll);
      return u;
    },
    /** shapely Point(x, y). */
    point: (x: number, y: number) => api.fromGeom({ type: "Point", coordinates: [x, y] }),
  };
  return api;
}
export type Geos = Awaited<ReturnType<typeof loadGeos>>;
