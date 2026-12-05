// M7 · sun position + hours of direct sun on the ground (Shared core, pure + deterministic: the date is an argument, no clock).
// Sun: NOAA solar calculator equations (Meeus, "Astronomical Algorithms"), with the NOAA refraction correction.
// Ground: a grid of square cells inside the frame; each time step every building with a height casts the shadow of its
// prism (footprint swept along the shadow vector h / tan(altitude)); a cell not covered gets the step's minutes.
// Local metres are UTM grid metres: the sun azimuth is turned by the meridian convergence (grid north ≠ true north).
import { asFrame, type Fr } from "../frame.ts";
type Pt = [number, number];
const rad = Math.PI / 180, deg = 180 / Math.PI;

/** Year the dates are taken in (solar geometry changes by < 0.1° between years). */
export const SUN_YEAR = 2026;
/** The 4 dates of the sun-path diagram; default = winter solstice (lowest sun at VN latitudes = least sun). */
export const SUN_DATES = ["03-21", "06-21", "09-23", "12-21"] as const;
export type SunDate = (typeof SUN_DATES)[number];
export const SUN_STEP_MIN = 10;
export const SUN_CELL_M = 4;

/** Sun altitude (° above the horizon, refraction included) and azimuth (° from true north, clockwise) at `minutes` UTC. */
export function sunPos(lat: number, lon: number, md: string, minutesUTC: number): { alt: number; az: number } {
  const [m, d] = md.split("-").map(Number);
  const jd = Date.UTC(SUN_YEAR, m - 1, d) / 864e5 + 2440587.5 + minutesUTC / 1440;
  const T = (jd - 2451545) / 36525;
  const L0 = (((280.46646 + T * (36000.76983 + T * 0.0003032)) % 360) + 360) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(M * rad) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * rad) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * rad) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * rad);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * rad);
  const decl = Math.asin(Math.sin(eps * rad) * Math.sin(lambda * rad));
  const y = Math.tan((eps / 2) * rad) ** 2;
  const eot = 4 * deg * (y * Math.sin(2 * L0 * rad) - 2 * e * Math.sin(M * rad) + 4 * e * y * Math.sin(M * rad) * Math.cos(2 * L0 * rad) -
    0.5 * y * y * Math.sin(4 * L0 * rad) - 1.25 * e * e * Math.sin(2 * M * rad));
  const tst = (((minutesUTC + eot + 4 * lon) % 1440) + 1440) % 1440;
  const ha = (tst / 4 - 180) * rad, phi = lat * rad;
  const cz = Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(ha)));
  const elev = 90 - Math.acos(cz) * deg;
  // NOAA atmospheric refraction (degrees)
  let ref = 0;
  if (elev <= 85) {
    const te = Math.tan(elev * rad);
    ref = elev > 5 ? 58.1 / te - 0.07 / te ** 3 + 0.000086 / te ** 5
      : elev > -0.575 ? 1735 + elev * (-518.2 + elev * (103.4 + elev * (-12.79 + elev * 0.711)))
      : -20.772 / te;
    ref /= 3600;
  }
  const az = ((Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)) * deg + 180) % 360 + 360) % 360;
  return { alt: elev + ref, az };
}

/** Meridian convergence (°) of a UTM grid at lat/lon: grid azimuth = true azimuth − γ. Non-UTM → 0. */
export function convergence(epsg: number, lat: number, lon: number): number {
  const zone = epsg >= 32601 && epsg <= 32660 ? epsg - 32600 : epsg >= 32701 && epsg <= 32760 ? epsg - 32700 : 0;
  if (!zone) return 0;
  const cm = zone * 6 - 183;
  return Math.atan(Math.tan((lon - cm) * rad) * Math.sin(lat * rad)) * deg;
}

/** Sun steps of one day: centred 10-minute steps over the local mean day, only those with the sun above the horizon.
 *  dir = unit vector towards the sun in grid metres (x east, y north). */
export function sunSteps(site: any, md: string): { min: number; alt: number; az: number; dir: Pt }[] {
  const { lat, lon } = site.anchor.center;
  const g = convergence(site.anchor.crs?.epsg ?? 0, lat, lon);
  const out = [];
  for (let k = 0; k < 1440 / SUN_STEP_MIN; k++) {
    const min = (k + 0.5) * SUN_STEP_MIN - 4 * lon; // local mean time → UTC
    const s = sunPos(lat, lon, md, min);
    if (s.alt <= 0) continue;
    const a = (s.az - g) * rad;
    out.push({ min, alt: s.alt, az: s.az, dir: [Math.sin(a), Math.cos(a)] as Pt });
  }
  return out;
}

export type SunGrid = { cell: number; n: number; x0: number; ground: Uint8Array; hours: Float32Array; day_h: number; steps: number; shading: number; skipped: number };

const rings = (g: any): Pt[][] => (g.type === "Polygon" ? g.coordinates : g.type === "MultiPolygon" ? g.coordinates.flat() : []);

/** Hours of direct sun on every ground cell of the frame on date md (MM-DD). Cells under a building footprint are not ground.
 *  extra: more prisms (Proposal blocks, B6) as { rings, h }. */
const memo = new WeakMap<object, Map<string, SunGrid>>(); // same site object + date + R → same grid (tile + app panel share it)
export function sunHours(site: any, md: string, fr: number | Fr, extra: { rings: Pt[][]; h: number }[] = []): SunGrid {
  const f = asFrame(fr);
  if (extra.length) return compute(site, md, f, extra);
  const k = `${md}|${f.shape}|${f.R}`;
  let m = memo.get(site);
  if (!m) memo.set(site, (m = new Map()));
  let g = m.get(k);
  if (!g) m.set(k, (g = compute(site, md, f, extra)));
  return g;
}
function compute(site: any, md: string, f: Fr, extra: { rings: Pt[][]; h: number }[]): SunGrid {
  const R = f.R, sq = f.shape === "square";
  const cell = SUN_CELL_M, n = Math.ceil((2 * R) / cell), x0 = -(n * cell) / 2;
  const ground = new Uint8Array(n * n), mask = new Uint8Array(n * n), hours = new Float32Array(n * n);
  // fill a polygon (even-odd over its rings) into a byte grid: cells whose centre is inside
  const fill = (rs: Pt[][], into: Uint8Array) => {
    let y0 = Infinity, y1 = -Infinity;
    for (const r of rs) for (const p of r) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    const j0 = Math.max(0, Math.ceil((y0 - x0) / cell - 0.5)), j1 = Math.min(n - 1, Math.floor((y1 - x0) / cell - 0.5));
    const xs: number[] = [];
    for (let j = j0; j <= j1; j++) {
      const y = x0 + (j + 0.5) * cell;
      xs.length = 0;
      for (const r of rs)
        for (let i = 0, m = r.length; i < m; i++) {
          const a = r[i], b = r[(i + 1) % m];
          if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
        }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - x0) / cell - 0.5)), i1 = Math.min(n - 1, Math.floor((xs[k + 1] - x0) / cell - 0.5));
        for (let i = i0; i <= i1; i++) into[j * n + i] = 1;
      }
    }
  };
  // ground = inside the frame (disc / square) and not under a building (every building of the site, buffer included)
  const foot = new Uint8Array(n * n);
  const bl = [...site.buildings].sort((a: any, b: any) => (a.id < b.id ? -1 : 1));
  for (const b of bl) fill(rings(b.footprint), foot);
  for (const e of extra) fill(e.rings, foot);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) * cell, y = x0 + (j + 0.5) * cell;
      if ((sq ? Math.abs(x) <= R && Math.abs(y) <= R : x * x + y * y <= R * R) && !foot[j * n + i]) ground[j * n + i] = 1;
    }
  const prisms = [...bl.filter((b: any) => b.height_m > 0).map((b: any) => ({ rings: rings(b.footprint), h: b.height_m as number })), ...extra];
  const steps = sunSteps(site, md);
  const dt = SUN_STEP_MIN / 60;
  for (const st of steps) {
    mask.fill(0);
    const L = 1 / Math.tan(st.alt * rad), dx = -st.dir[0] * L, dy = -st.dir[1] * L; // shadow vector per metre of height
    for (const p of prisms) {
      const sx = dx * p.h, sy = dy * p.h;
      let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
      for (const r of p.rings) for (const q of r) {
        bx0 = Math.min(bx0, q[0], q[0] + sx); bx1 = Math.max(bx1, q[0], q[0] + sx);
        by0 = Math.min(by0, q[1], q[1] + sy); by1 = Math.max(by1, q[1], q[1] + sy);
      }
      if (bx1 < -R || bx0 > R || by1 < -R || by0 > R) continue;
      fill(p.rings.map((r) => r.map((q) => [q[0] + sx, q[1] + sy] as Pt)), mask); // roof outline on the ground
      for (const r of p.rings)
        for (let i = 0; i < r.length - 1; i++) {
          const a = r[i], b = r[i + 1];
          fill([[a, b, [b[0] + sx, b[1] + sy], [a[0] + sx, a[1] + sy]]], mask); // wall swept along the shadow
        }
    }
    for (let k = 0; k < n * n; k++) if (ground[k] && !mask[k]) hours[k] += dt;
  }
  return { cell, n, x0, ground, hours, day_h: steps.length * dt, steps: steps.length, shading: prisms.length, skipped: bl.length - prisms.length };
}
