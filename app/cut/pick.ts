// Picking a site — shared by the app (M5, app/main.ts) and the MCP server (mcp/), so both name, search and
// identify a site the same way: same site id + name → same Site context → byte-identical tiles (MCP check A2/C3).
// Pure: no DOM, no fs, no network.

/** "lat, lon" with 5 decimals (site tag, hints, the name of an unnamed point). */
export const ll = (lat: number, lon: number) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;

/** A picked point is kept at 6 decimals (≈ 0,1 m) — the cut runs on these numbers. */
export const roundPoint = (lat: number, lon: number) => ({ lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) });

/** Site id of a cut point (also the .3dm / SVG file stem): -r<R> round frame, -s<R> square frame (R = half side). */
export const siteIdOf = (lat: number, lon: number, r: number, frame: "circle" | "square" = "circle") =>
  `pt-${lat.toFixed(5)}-${lon.toFixed(5)}-${frame === "square" ? "s" : "r"}${r}`;

/** Name of a point picked on the map without a gazetteer name. */
export const pointName = (lat: number, lon: number) => ({ vi: `Điểm ${ll(lat, lon)}`, en: `Point ${ll(lat, lon)}` });

/** Point in a GeoJSON Polygon / MultiPolygon (even-odd over all rings, so holes count). */
export function inPolygon(g: { type: string; coordinates: any }, lon: number, lat: number): boolean {
  const polys: number[][][][] = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  let inside = false;
  for (const poly of polys) for (const ring of poly)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  return inside;
}

/** Inside the area that has data: the pack's real outline (extent.coverage_wgs84); a pack without one falls back to its bbox.
 *  Takes a manifest ({extent}) or a pack index entry ({bbox, coverage}). */
export const insideExtent = (man: any, lon: number, lat: number) => {
  const [bx0, by0, bx1, by1] = man.extent?.bbox_wgs84 ?? man.bbox;
  if (!(lon >= bx0 && lon <= bx1 && lat >= by0 && lat <= by1)) return false;
  const cov = man.extent ? man.extent.coverage_wgs84 : man.coverage;
  return cov ? inPolygon(cov, lon, lat) : true;
};

/** Accent-free, lower-case key for search ("Bến Thành" → "ben thanh"). */
export const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim();

/** Gazetteer entry (pack gazetteer.json): roads by name + chosen landmarks. */
export type GazEntry = { kind: "road" | "landmark"; name: string; name_en?: string; level?: number; lon: number; lat: number; id?: string; segments?: number };
export type GazIndexed = GazEntry & { key: string };
export const indexGazetteer = (g: GazEntry[]): GazIndexed[] => g.map((x) => ({ ...x, key: fold(x.name + " " + (x.name_en ?? "")) }));

/** Search ranking of the app search box: landmarks first, then names that start with the query, numbered alleys last. */
export function searchGazetteer(gaz: GazIndexed[], query: string, limit = 10): GazIndexed[] {
  const q = fold(query);
  if (q.length < 2) return [];
  const rank = (x: any) => (x.kind === "landmark" ? 0 : 1) + (x.key.startsWith(q) ? 0 : 2) + (/^\d/.test(x.name) ? 4 : 0) + (x.level ?? 0) / 10;
  return gaz.filter((x) => x.key.includes(q)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "vi")).slice(0, limit);
}
/** Name the app gives a site chosen from a search hit. */
export const hitName = (h: GazEntry) => ({ vi: h.name, en: h.name_en ?? h.name });

/** District chips under the search box (app) — also accepted by name in MCP find_site. */
export const CHIPS: [string, number, number][] = [
  ["Bến Thành", 10.7725, 106.698], ["Quận 3 cũ", 10.7797, 106.689], ["Thủ Thiêm", 10.7737, 106.718],
  ["Chợ Lớn", 10.7547, 106.6634], ["Phú Mỹ Hưng", 10.7290, 106.7200], ["Thảo Điền", 10.803, 106.735],
];
