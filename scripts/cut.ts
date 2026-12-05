// M6 (TypeScript) from a local pack, compared with pipeline/cut_site.py.
//   node scripts/cut.ts [packDir] [--lat 10.7725 --lon 106.698 --r 400 --id hcm-ben-thanh] [--frame square] [--out file] [--py file]
// Default: Ben Thanh from the core pack, compared byte for byte with schema/samples/site-context.ben-thanh.json.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { asyncBufferFromFile } from "hyparquet";
import { cutSite, type PackSource } from "../app/cut/cut.ts";
import { loadGeos } from "../app/cut/geos.ts";
import { pyDumps } from "../app/cut/pyjson.ts";
import { validate } from "../schema/index.ts";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const argv = process.argv.slice(2);
const opt = (k: string, d: string) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : d);
const pack = (argv[0] && !argv[0].startsWith("--") ? argv[0] : here("../data/packs/vn-hcm/v2026.Q4-core")).replace(/[\\/]+$/, "");
const isDefault = !argv.some((a) => ["--lat", "--lon", "--r", "--id", "--frame"].includes(a));

export function fileSource(dir: string): PackSource {
  const json = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  return { manifest: json("manifest.json"), landmarks: json("landmarks.json"), wind: existsSync(`${dir}/wind.json`) ? json("wind.json") : undefined, file: (name) => asyncBufferFromFile(`${dir}/${name}`) };
}

const geos = await loadGeos();
const { site, stats } = await cutSite(fileSource(pack), geos, {
  id: opt("id", "hcm-ben-thanh"),
  name: { vi: opt("name-vi", "Chợ Bến Thành, Quận 1, TP.HCM"), en: opt("name-en", "Ben Thanh Market, District 1, HCMC") },
  lat: Number(opt("lat", "10.7725")), lon: Number(opt("lon", "106.698")), r: Number(opt("r", "400")),
  frame: opt("frame", "circle") === "square" ? "square" : "circle",
});
const text = pyDumps(site);
const issues = validate(site, "site-context");
const out = opt("out", "");
if (out) writeFileSync(out, text);
const kb = Object.values(stats.bytes).reduce((a, b) => a + b, 0) / 1024;
console.log(`${geos.version} · ${site.id}: nhà ${site.summary.buildings_total} (trong khung ${site.summary.buildings_in_frame}) · ` +
  `tin ${JSON.stringify(site.summary.by_confidence)} · bậc ${JSON.stringify(site.summary.by_tier)} · đường ${site.roads.length} ` +
  `xanh ${site.green.length} nước ${site.water.length} · địa danh ${site.landmarks.length} · ${stats.ms} ms · đọc ${kb.toFixed(0)} KB ` +
  `${JSON.stringify(stats.rowGroups)} ${JSON.stringify(Object.fromEntries(Object.entries(stats.bytes).map(([k, v]) => [k, Math.round(v / 1024)])))} KB · schema ${issues.length ? `${issues.length} lỗi` : "đạt"}`);
const ref = opt("py", isDefault ? here("../schema/samples/site-context.ben-thanh.json") : "");
if (ref) {
  const py = readFileSync(ref, "utf8");
  if (py === text) console.log(`giống byte với ${ref} (${(text.length / 1024).toFixed(0)} KB)`);
  else {
    let i = 0;
    while (py[i] === text[i]) i++;
    console.log(`KHÁC ${ref}: ${py.length} vs ${text.length} ký tự, lệch đầu tiên ở ${i}:\n  py: …${py.slice(i - 80, i + 80)}\n  ts: …${text.slice(i - 80, i + 80)}`);
    process.exitCode = 1;
  }
}
if (issues.length) (console.log(issues.slice(0, 5)), (process.exitCode = 1));
