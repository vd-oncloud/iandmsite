// B7 MCP check — talks to the real server over stdio (as Claude does) and compares what it writes with the app's core:
//   A2  every tile of the Ben Thanh sample (22 × Paper/Dark × VI/EN) byte-identical to tests/golden
//   C3  a site cut through MCP (find_site) gives the same tile bytes as the app path (cutSite → renderTile), with and without a Proposal
//   A2b describe_site numbers = the six numbers printed on the overview tile (data-v), existing + proposal
//   E   refusals with the right code: outside the pack, east of 109.5°E, unknown name, bad radius, invalid proposal
//   3dm .3dm from MCP reads back in rhino3dm with the Proposal layer filled
// Run: node tests/mcp.ts   (needs the core pack in data/packs; skips the pack parts if it is absent)
import { readFileSync, readdirSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import rhino3dm from "rhino3dm";
import { renderTile, TILES, type TileId } from "../app/core/index.ts";
import { cutSite } from "../app/cut/cut.ts";
import { loadGeos } from "../app/cut/geos.ts";
import { fileSource, DEFAULT_PACK } from "../mcp/lib.ts";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const OUT = here("../out/mcp-test");
rmSync(OUT, { recursive: true, force: true });
let fails = 0;
const ok = (name: string, pass: boolean, info = "") => { console.log(`${pass ? "PASS" : "FAIL"}  ${name.padEnd(38)} ${info}`); if (!pass) fails++; };

const client = new Client({ name: "iandmsite-test", version: "0" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [here("../mcp/server.ts")], env: { ...process.env, IANDMSITE_OUT: OUT } as any, stderr: "ignore" }));
const call = async (name: string, args: any = {}) => {
  const r: any = await client.callTool({ name, arguments: args });
  const body = JSON.parse(r.content[0].text);
  return { err: r.isError ? body : null, ...body };
};

const tools = (await client.listTools()).tools.map((t) => t.name).sort();
ok("tools listed", tools.join(",") === "coverage,create_tile,describe_site,find_site,get_file,list_tiles,set_proposal", tools.join(", "));
const lt = await call("list_tiles");
ok("list_tiles 22", lt.tiles.length === 22 && lt.tiles.filter((t: any) => t.status === "no_open_data").length === 4, `${lt.tiles.length} tấm`);

// ---------- A2: golden
const sample = here("../schema/samples/site-context.ben-thanh.json");
const fs1 = await call("find_site", { site_file: sample });
ok("find_site site_file", fs1.site_id === "hcm-ben-thanh", fs1.site_id);
const gold = here("golden");
let same = 0, diff: string[] = [];
const t0 = performance.now();
for (const f of readdirSync(gold).filter((f) => f.endsWith(".svg") && !f.includes("__square"))) {
  const [tile, style, lang] = f.replace(".svg", "").split("__");
  const r = await call("create_tile", { site_id: "hcm-ben-thanh", tile, style, lang });
  if (r.err) { diff.push(`${f}: ${r.err.message}`); continue; }
  if (readFileSync(r.file).equals(readFileSync(join(gold, f)))) same++; else diff.push(f);
}
ok("A2 golden byte-identical", !diff.length && same === 88, `${same}/88 giống byte · ${Math.round(performance.now() - t0)} ms${diff.length ? " · khác: " + diff.slice(0, 4).join(", ") : ""}`);

// A2 square: the square sample through MCP = the square golden (B10)
{
  const fq = await call("find_site", { site_file: here("../schema/samples/site-context.ben-thanh-square.json") });
  let n = 0, m = 0;
  for (const f of readdirSync(gold).filter((f) => f.endsWith("__square.svg"))) {
    const [tile, style, lang] = f.split("__");
    const r = await call("create_tile", { site_id: fq.site_id, tile, style, lang });
    m++; if (!r.err && readFileSync(r.file).equals(readFileSync(join(gold, f)))) n++;
  }
  ok("A2 square golden byte-identical", fq.frame === "square" && m === 88 && n === m, `${fq.site_id} · ${fq.frame} · ${n}/${m} giống byte`);
  await call("find_site", { site_file: sample }); // back to the round sample: the checks below use the last site
}

// ---------- A2b: describe_site = overview tile numbers
const dataV = (svg: string) => [...svg.matchAll(/data-cell="([^"]+)" data-v="([^"]*)"/g)].map((m) => `${m[1]}=${m[2].replace(/&amp;/g, "&").replace(/&lt;/g, "<")}`);
for (const lang of ["vi", "en"]) {
  const d = await call("describe_site", { lang });
  const ov = readFileSync((await call("create_tile", { tile: "overview", lang })).file, "utf8");
  const a = d.overview.map((x: any) => `${x.id}=${x.text}`), b = dataV(ov);
  ok(`A2b describe = overview (${lang})`, a.join("|") === b.join("|") && d.overview.every((x: any) => x.confidence && x.sources?.length), a.join(" · "));
}

// ---------- proposal on the sample site (A3b proposal p2)
const pf = here("../schema/samples/proposal.p2-overlap.json");
const sp = await call("set_proposal", { proposal_file: pf });
const P = JSON.parse(readFileSync(pf, "utf8"));
const site = JSON.parse(readFileSync(sample, "utf8"));
ok("set_proposal file", !sp.err && sp.proposal_id === P.id, sp.err ? sp.err.message : `gfa ${sp.stats.gfa_m2} m² · FAR ${sp.stats.far} · ẩn ${sp.hidden_existing}`);
let pSame = 0;
const PT: [TileId, any][] = [["overview", { date: "12-21" }], ["height", {}], ["shadow", { date: "12-21", hour: 15, compare: false }], ["sun", { date: "12-21" }], ["density", {}]];
for (const [tile, params] of PT) {
  const r = await call("create_tile", { tile, params, use_proposal: true, style: "dark" });
  if (readFileSync(r.file, "utf8") === renderTile(site, { tile, style: "dark", lang: "vi", params, proposal: P })) pSame++;
}
ok("C3 proposal tiles = core", pSame === PT.length, `${pSame}/${PT.length}`);
{
  const d = await call("describe_site", { use_proposal: true });
  const ov = readFileSync((await call("create_tile", { tile: "overview", use_proposal: true })).file, "utf8");
  const a = d.overview.map((x: any) => `${x.id}=${x.text}`), b = dataV(ov);
  ok("A2b describe = overview (proposal)", a.join("|") === b.join("|") && d.overview.every((x: any) => x.confidence === "U"), a.join(" · "));
}
// AI-placed proposal: author ai, confidence U, schema refusal
const ai = await call("set_proposal", { boundary: [[100, -160], [220, -160], [220, -80], [100, -80]], masses: [{ position: [160, -120], length_m: 40, width_m: 25, floors: 25, label: "tháp" }] });
ok("set_proposal ai → author ai, U", !ai.err && ai.author.kind === "ai" && ai.confidence === "U", ai.err ? ai.err.message : `FAR ${ai.stats.far} · cao ${ai.stats.max_h_m} m`);
const bad = await call("set_proposal", { masses: [{ position: [0, 0], length_m: 20, width_m: 20 }] });
ok("E proposal without floors refused", bad.err?.error === "PROPOSAL_INVALID", bad.err?.error);

// ---------- .3dm with the proposal layer
const g3 = await call("get_file", { kind: "3dm", use_proposal: true });
{
  const rh: any = await rhino3dm();
  const doc = rh.File3dm.fromByteArray(new Uint8Array(readFileSync(g3.files[0].file)));
  const layers: string[] = [];
  for (let i = 0; i < doc.layers().count; i++) layers.push(doc.layers().get(i).fullPath);
  const pi = layers.findIndex((l) => l === "Proposal::Masses");
  let nP = 0;
  for (let i = 0; i < doc.objects().count; i++) if (doc.objects().get(i).attributes().layerIndex === pi) nP++;
  ok("3dm reads back, Proposal::Masses", doc.objects().count > 900 && nP === 1, `${doc.objects().count} vật · ${(g3.files[0].bytes / 1048576).toFixed(2)} MB · khối đề xuất ${nP} · ${g3.files[0].file.split(/[\\/]/).pop()}`);
}

// ---------- refusals (no pack needed for these two)
const east = await call("find_site", { lat: 8.6447, lon: 111.9187 });
ok("E east of 109.5°E refused", east.err?.error === "EAST_LIMIT", east.err?.error);
const rad = await call("find_site", { lat: 10.7725, lon: 106.698, r: 430 });
ok("E radius 430 refused", rad.err?.error === "BAD_RADIUS", rad.err?.error);

// ---------- C3: cut through MCP = app path (cutSite → renderTile)
if (existsSync(join(DEFAULT_PACK, "manifest.json"))) {
  const near = await call("find_site", { lat: 10.7725, lon: 109.497, r: 400 });
  ok("E near 109.5°E (R reaches it) refused", near.err?.error === "EAST_LIMIT", near.err?.error);
  const hn = await call("find_site", { lat: 21.0285, lon: 105.8542 });
  ok("E Hà Nội outside the pack", hn.err?.error === "OUTSIDE_PACK", hn.err?.error);
  const nf = await call("find_site", { query: "zzqqxx" });
  ok("E unknown name", nf.err?.error === "NOT_FOUND", nf.err?.error);
  const geos = await loadGeos(), src = fileSource(DEFAULT_PACK);
  for (const [q, args] of [["Bến Thành (chip)", { query: "ben thanh" }], ["Nguyễn Huệ (tên)", { query: "Nguyễn Huệ", r: 300 }], ["điểm 10.7801,106.6952", { lat: 10.7801, lon: 106.6952 }], ["điểm 10.7801,106.6952 vuông", { lat: 10.7801, lon: 106.6952, frame: "square" }], ["Bến Thành vuông 400", { query: "ben thanh", frame: "square" }]] as const) {
    const f = await call("find_site", args);
    if (f.err) { ok(`C3 ${q}`, false, f.err.message); continue; }
    const { site: s } = await cutSite(src, geos, { id: f.site_id, lat: f.center.lat, lon: f.center.lon, r: f.r_m, name: f.name, frame: f.frame });
    let n = 0;
    const tl = ["height", "overview", "roads", "sun"] as TileId[];
    for (const tile of tl) for (const style of ["paper", "dark"] as const) {
      const r = await call("create_tile", { site_id: f.site_id, tile, style });
      if (readFileSync(r.file, "utf8") === renderTile(s, { tile, style, lang: "vi" })) n++;
    }
    ok(`C3 ${q}`, n === tl.length * 2, `${f.site_id} · nhà ${f.summary.buildings_in_frame} · ${n}/${tl.length * 2} giống byte · cắt ${f.cut_ms} ms`);
  }
  // inside the bbox but outside the real outline (v0.2.1: was a cut with 0 buildings) → refused like the app
  const tt = await call("find_site", { query: "Thủ Thiêm" });
  ok("Thủ Thiêm: outside the outline", tt.err?.error === "OUTSIDE_PACK", tt.err ? tt.err.error : `cut, nhà ${tt.summary?.buildings_in_frame}`);
  const tq = await call("find_site", { lat: 10.75089, lon: 106.7346 });
  ok("10.75089, 106.73460 (Tân Thuận) outside", tq.err?.error === "OUTSIDE_PACK", tq.err ? tq.err.error : `cut, nhà ${tq.summary?.buildings_in_frame}`);
} else console.log("SKIP  pack parts (no pack in data/packs/vn-hcm/)");

await client.close();
console.log(fails ? `${fails} FAIL` : "all passed");
process.exit(fails ? 1 : 0);
