// B7 check C3 (MCP side): make the same tiles through the MCP server (stdio, as Claude does) and compare byte for byte with
// the files the real app saved in a browser (scripts/b7_app_tiles.py).
//   node scripts/b7_compare.ts <appDir> [--proposal]
//   without --proposal: chip "Bến Thành" + point 10.7801 N 106.6952 E, round + square, every data tile × paper/dark × vi/en
//   --proposal: an AI-placed Proposal on Bến Thành (author ai, confidence U); writes <appDir>/link.txt = the app's ?p= token
//               for b7_app_tiles.py --link, and compares the 5 reacting tiles when the app files are there.
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { TILE_INFO, type TileId } from "../app/core/index.ts";
import { encodeToken } from "../app/proposal/link.ts";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const app = process.argv[2];
const withP = process.argv.includes("--proposal");
const OUT = here("../out/b7-mcp");
mkdirSync(OUT, { recursive: true });
const client = new Client({ name: "b7-compare", version: "0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [here("../mcp/server.ts")], env: { ...process.env, IANDMSITE_OUT: OUT } as any, stderr: "ignore" }));
const call = async (name: string, args: any = {}) => {
  const r: any = await client.callTool({ name, arguments: args });
  const b = JSON.parse(r.content[0].text);
  if (r.isError) throw new Error(`${name}: ${b.error} ${b.message}`);
  return b;
};
let same = 0, total = 0;
const diffs: string[] = [];
const cmp = (file: string) => {
  const a = join(app, basename(file));
  total++;
  if (!existsSync(a)) return diffs.push(`${basename(file)} (app thiếu)`);
  if (readFileSync(a).equals(readFileSync(file))) same++; else diffs.push(basename(file));
};
const DATA = (Object.keys(TILE_INFO) as TileId[]).filter((k) => TILE_INFO[k].status !== "no_open_data");

if (!withP) {
  for (const args of [{ query: "Bến Thành" }, { lat: 10.7801, lon: 106.6952 }, { query: "Bến Thành", frame: "square" }, { lat: 10.7801, lon: 106.6952, frame: "square" }]) {
    const f = await call("find_site", args);
    for (const tile of DATA) for (const style of ["paper", "dark"]) for (const lang of ["vi", "en"])
      cmp((await call("create_tile", { site_id: f.site_id, tile, style, lang })).file);
    console.log(`${f.site_id}: ${f.name.vi} · nhà ${f.summary.buildings_in_frame}`);
  }
} else {
  const f = await call("find_site", { query: "Bến Thành" });
  const sp = await call("set_proposal", {
    name: "Tháp 25 tầng (AI)", boundary: [[100, -160], [220, -160], [220, -80], [100, -80]],
    masses: [{ position: [160, -120], length_m: 40, width_m: 25, floors: 25, label: "tháp" }],
  });
  const P = JSON.parse(readFileSync((await call("get_file", { kind: "proposal_json" })).files[0].file, "utf8"));
  const tok = await encodeToken({ lat: f.center.lat, lon: f.center.lon, r: f.r_m, name: f.name.vi, p: P });
  writeFileSync(join(app, "link.txt"), tok);
  console.log(`${f.site_id} · Proposal ${sp.proposal_id} author ${JSON.stringify(sp.author)} · FAR ${sp.stats.far} · link ${tok.length} ký tự → ${join(app, "link.txt")}`);
  const PRM: Record<string, any> = { overview: { date: "12-21" }, sun: { date: "12-21" }, shadow: { date: "12-21", hour: 15, compare: false }, height: {}, density: {} };
  for (const tile of Object.keys(PRM)) for (const style of ["paper", "dark"]) for (const lang of ["vi", "en"])
    cmp((await call("create_tile", { tile, style, lang, params: PRM[tile], use_proposal: true })).file);
  const g = await call("get_file", { kind: "3dm", use_proposal: true, out_dir: join(OUT, "rhino-in") });
  console.log(`.3dm qua MCP: ${g.files[0].file} · ${(g.files[0].bytes / 1048576).toFixed(2)} MB`);
}
await client.close();
console.log(`${same}/${total} giống byte với app${diffs.length ? ` · khác: ${diffs.slice(0, 6).join(", ")}` : ""}`);
process.exit(same === total ? 0 : 1);
