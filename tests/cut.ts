// M6 (TypeScript) checks: node tests/cut.ts
//  1. Ben Thanh cut from the core pack vs pipeline/cut_site.py (schema/samples/site-context.ben-thanh.json):
//     same keys, ids, counts and every non-coordinate value; coordinates equal except a handful that GEOS computes
//     with sin/cos (circle vertices, buffer arcs → simplify), where WebAssembly libm and native libm differ by an ulp.
//  1b. Same for the square frame (schema/samples/site-context.ben-thanh-square.json, cut_site.py --frame square).
//  2. Random points across the pack extent, R 200–800 m, round and square: every cut passes the Schema gate.
//  0. East limit: same meridian as pipeline/config.py; sites east of it (Hoang Sa, Truong Sa) are
//     refused before any read; near-shore islands west of it (Phu Quoc, Con Dao, Ly Son) are not. Runs without a pack.
// Skips (exit 0) when the pack is not built locally (data/ is gitignored).
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { asyncBufferFromFile } from "hyparquet";
import { cutSite, EAST_LIMIT_LON, EAST_LIMIT_MSG, type PackSource } from "../app/cut/cut.ts";
import { loadGeos } from "../app/cut/geos.ts";
import { pyDumps } from "../app/cut/pyjson.ts";
import { validate } from "../schema/index.ts";
import { insideExtent } from "../app/cut/pick.ts";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const PACK = here("../data/packs/vn-hcm/v2026.Q4-core");
const MAX_COORD_DIFF = 10, MAX_DELTA_M = 0.5;
let failed = 0;
const report = (ok: boolean, name: string, detail: string) => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name.padEnd(34)} ${detail}`);
};
// 0 · east limit
{
  const cfg = readFileSync(here("../pipeline/config.py"), "utf8").match(/^EAST_LIMIT_LON = ([\d.]+)/m);
  report(cfg !== null && Number(cfg[1]) === EAST_LIMIT_LON, "East limit = config.py", `TS ${EAST_LIMIT_LON} · Python ${cfg?.[1] ?? "missing"}`);
  const NO_READ = "no read";
  const stub = { manifest: {}, landmarks: {}, file: async () => { throw new Error(NO_READ); } } as unknown as PackSource;
  const why = async (lat: number, lon: number, r: number) => {
    try { await cutSite(stub, null as any, { id: "x", name: { vi: "x", en: "x" }, lat, lon, r }); return "ok"; }
    catch (e: any) { return e?.message === EAST_LIMIT_MSG ? "refused" : "passed"; }
  };
  const cases: [string, number, number, number, string][] = [
    ["Hoang Sa (Phu Lam)", 16.833, 112.333, 400, "refused"], ["Truong Sa (Truong Sa Lon)", 8.645, 111.92, 400, "refused"],
    ["Song Tu Tay", 11.43, 114.33, 200, "refused"], ["Sea off Mui Doi, frame crosses", 12.65, 109.495, 800, "refused"],
    ["Phu Quoc", 10.22, 103.96, 800, "passed"], ["Con Dao", 8.68, 106.61, 800, "passed"], ["Ly Son", 15.38, 109.12, 800, "passed"],
    ["Nha Trang", 12.24, 109.19, 800, "passed"], ["Mui Doi (mainland east tip)", 12.65, 109.46, 800, "passed"],
  ];
  const got = await Promise.all(cases.map(([, lat, lon, r]) => why(lat, lon, r)));
  const wrong = cases.filter((c, i) => got[i] !== c[4]).map((c, i) => `${c[0]}: ${got[cases.indexOf(c)]}`);
  report(wrong.length === 0, "East limit refuse / pass", wrong.length ? wrong.join(" · ") : `${cases.filter((c) => c[4] === "refused").length} refused (east of ${EAST_LIMIT_LON}°E) · ${cases.filter((c) => c[4] === "passed").length} west of it passed`);
}

if (!existsSync(`${PACK}/manifest.json`)) {
  console.log(`SKIP  M6 cut: no local pack at ${PACK} (py -3.12 pipeline/run.py core)`);
  process.exit(0);
}
const json = (f: string) => JSON.parse(readFileSync(`${PACK}/${f}`, "utf8"));
const src: PackSource = { manifest: json("manifest.json"), landmarks: json("landmarks.json"), wind: json("wind.json"), file: (n) => asyncBufferFromFile(`${PACK}/${n}`) };
const geos = await loadGeos();

// 1 · Ben Thanh vs Python (round, then square)
async function vsPython(sample: string, tag: string) {
  const py = JSON.parse(readFileSync(here(`../schema/samples/${sample}`), "utf8"));
  const { site, stats } = await cutSite(src, geos, { id: py.id, name: py.name, lat: py.anchor.center.lat, lon: py.anchor.center.lon, r: py.frame.radius_m, frame: py.frame.shape });
  const ts = JSON.parse(pyDumps(site)); // through the same serialiser the app uses
  const other: string[] = [], coord: [string, number][] = [], terr: string[] = [];
  const walk = (a: any, b: any, p: string, inCoords: boolean) => {
    if (a && typeof a === "object") {
      const ka = Object.keys(a), kb = Object.keys(b ?? {});
      if (Array.isArray(a) !== Array.isArray(b) || ka.join() !== kb.join()) return void other.push(`${p}: keys/length`);
      for (const k of ka) walk(a[k], b[k], `${p}/${k}`, inCoords || k === "coordinates");
    } else if (a !== b) {
      if (inCoords && typeof a === "number" && typeof b === "number") coord.push([p, Math.abs(a - b)]);
      // terrain grid: bilinear after an inverse projection (proj4js vs PROJ differ ~1e-9°) → a value on a .x5 edge may round the other way
      else if (p.startsWith("/terrain/z/") && typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= 0.1 + 1e-9) terr.push(p);
      else other.push(`${p}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
    }
  };
  walk(py, ts, "", false);
  const same = pyDumps(site) === readFileSync(here(`../schema/samples/${sample}`), "utf8");
  report(other.length === 0, `${tag} vs cut_site.py values`, other.length ? other.slice(0, 3).join(" · ") : `ids, counts, attributes identical · ${py.buildings.length} buildings${same ? " · file byte-identical" : ""}`);
  report(terr.length <= 5, `${tag} terrain grid vs Python`, `${terr.length} of ${py.terrain?.z.length ?? 0} values differ by 0.1 m (≤ 5)`);
  const maxD = Math.max(0, ...coord.map((c) => c[1]));
  report(coord.length <= MAX_COORD_DIFF && maxD <= MAX_DELTA_M, `${tag} vs cut_site.py coords`,
    `${coord.length} number(s) differ (≤ ${MAX_COORD_DIFF}), max ${maxD.toFixed(3)} m (≤ ${MAX_DELTA_M})${coord.length ? ": " + coord.map((c) => c[0].split("/").slice(1, 3).join("/")).join(", ") : ""}`);
  report(validate(site, "site-context").length === 0, `${tag} schema gate`, `${stats.ms} ms · read ${(Object.values(stats.bytes).reduce((a, b) => a + b, 0) / 1024).toFixed(0)} KB`);
}
await vsPython("site-context.ben-thanh.json", "Ben Thanh");
await vsPython("site-context.ben-thanh-square.json", "Ben Thanh square");

// 2 · random points (seeded) inside the area with data (bbox draw, kept when inside the real outline — as the app accepts them)
const [x0, y0, x1, y1] = src.manifest.extent.bbox_wgs84;
let seed = 20261204;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const bad: string[] = [];
let n = 0, nb = 0, t = 0;
for (let i = 0; i < 12; i++) {
  let lat = 0, lon = 0;
  do { lat = Number((y0 + rnd() * (y1 - y0)).toFixed(5)); lon = Number((x0 + rnd() * (x1 - x0)).toFixed(5)); } while (!insideExtent(src.manifest, lon, lat));
  const r = 200 + 50 * Math.floor(rnd() * 13);
  const frame = i % 2 ? "square" : "circle";
  const out = await cutSite(src, geos, { id: `t-${i}`, name: { vi: `điểm ${i}` }, lat, lon, r, frame } as any);
  const issues = validate(out.site, "site-context");
  if (issues.length) bad.push(`${lat},${lon} R${r}: ${issues[0].path} ${issues[0].message}`);
  n++, (nb += out.site.buildings.length), (t += out.stats.ms);
}
report(bad.length === 0, "12 random points (6 square), schema", bad.length ? bad.slice(0, 2).join(" · ") : `${nb} buildings · ${Math.round(t / n)} ms per cut`);
console.log(failed ? `${failed} failed` : "all passed");
process.exitCode = failed ? 1 : 0;
