// npm test (part 3) — .3dm export (check C2 by machine). One file (English layers, Dark colours),
// read back with rhino3dm:
//   blocks    one extrusion per building with a height in the frame (same ids), on the layer of its tier, closed solid,
//             vertices = footprint × [0, height_m] (no shift, no scale, not upside down)
//   layers    tier layer counts = summary.by_tier, no-height curves = by_tier.none, Proposal layer empty + off
//   surfaces  ground disk, green, water, road surface: one planar surface per polygon, flat at its z level, holes kept
//             (loops = rings), road centre lines = road line parts
//   extent    everything except whole buildings inside R + buffer
//   meta      metres, Document User Text lists every source used with licence + attribution, licences, confidence
//   proposal  (B6, C2) 3 sample Proposals: layer Proposal on, one block per mass on Proposal::Masses (footprint ×
//             [0, floors × floor height], confidence U), boundary curve, hidden buildings only on their own layer (off)
//   C3        two exports carry the same content. Not byte-identical: rhino3dm 8.35 gives every object a random GUID
//             (ObjectAttributes.id is read-only), ≈ 20 bytes per object (GUID + chunk CRC) — measured and printed.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import rhino3dm from "rhino3dm";
import { export3dm, hiddenIds, massRing } from "../app/core/index.ts";
import { LAYERS, Z } from "../app/core/export3dm.ts";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const site = JSON.parse(readFileSync(here("../schema/samples/site-context.ben-thanh.json"), "utf8"));
let bad = 0;
const row = (ok: boolean, what: string, note = "") => {
  if (!ok) bad++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what.padEnd(30)} ${note}`);
};

const t0 = performance.now();
const rh: any = await rhino3dm();
const tLoad = performance.now() - t0;
const sm = site.summary, RB = site.frame.radius_m + site.frame.buffer_m;
const inb = site.buildings.filter((b: any) => b.in_frame);
const withH = new Map<string, any>(inb.filter((b: any) => b.height_m != null && b.tier).map((b: any) => [b.id, b]));
const polys = (g: any): number[][][][] => (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []);
const vbox = (p: number[][]) => {
  const c = (i: number, f: (...v: number[]) => number) => f(...p.map((q) => q[i]));
  return [c(0, Math.min), c(1, Math.min), c(2, Math.min), c(0, Math.max), c(1, Math.max), c(2, Math.max)];
};
console.log(`— .3dm: rhino3dm wasm loaded in ${tLoad.toFixed(0)} ms`);

/** Read a .3dm back into plain data: layers + objects (layer path, kind, name, bbox from exact vertices, loops). */
function readBack(bytes: Uint8Array) {
  const f = rh.File3dm.fromByteArray(bytes);
  const L = f.layers(), layers: any[] = [];
  for (let i = 0; i < L.count; i++) { const l = L.get(i); layers.push({ path: l.fullPath, visible: l.visible, index: l.index }); }
  const O = f.objects(), objs: any[] = [];
  for (let i = 0; i < O.count; i++) {
    const o = O.get(i), a = o.attributes(), g = o.geometry();
    const T = rh.ObjectType;
    const kind = g.objectType === T.Extrusion ? "extrusion" : g.objectType === T.Curve ? "curve" : g.objectType === T.Brep ? "brep" : "other";
    const pts: number[][] = [];
    let solid = false, faces = 0;
    if (g.pointCount) for (let k = 0; k < g.pointCount; k++) pts.push(g.point(k));
    const br = kind === "extrusion" ? g.toBrep(true) : kind === "brep" ? g : null;
    if (br) {
      const V = br.vertices();
      for (let k = 0; k < V.count; k++) pts.push(V.get(k).location);
      solid = br.isSolid; faces = br.faces().count;
    }
    const bb = g.getBoundingBox();
    objs.push({ layer: layers.find((l) => l.index === a.layerIndex)?.path, kind, name: a.name, height: a.getUserString("height_m"),
      bb: pts.length && kind !== "curve" ? vbox(pts) : [...bb.min, ...bb.max], pts, closed: g.isClosed, solid, faces });
  }
  const S = f.strings(), meta: Record<string, string> = {};
  for (const k of ["iandmsite.site", "iandmsite.licenses", "iandmsite.confidence", "iandmsite.road_area", "iandmsite.z_levels",
    ...site.sources.map((s: any) => `iandmsite.source.${s.id}`)]) meta[k] = S.getvalue(k);
  return { layers, objs, meta, meters: f.settings().modelUnitSystem === rh.UnitSystem.Meters };
}
const on = (objs: any[], l: { path: string }) => objs.filter((o) => o.layer === l.path);

const ta = performance.now();
const bytes = export3dm(site, { rhino: rh });
const ms = performance.now() - ta;
const { layers, objs, meta, meters } = readBack(bytes);
const name = `${site.id}.3dm`;

// blocks: one extrusion per building with a height, same ids, right tier layer, faithful vertices, closed
const ex = objs.filter((o) => o.kind === "extrusion");
const exIds = ex.map((o) => o.name);
row(exIds.length === withH.size && new Set(exIds).size === exIds.length && exIds.every((id) => withH.has(id)),
  `${name} blocks = with height`, `${ex.length} extrusions / ${sm.buildings_with_height} with height in frame`);
let geomBad = 0, layerBad = 0;
for (const o of ex) {
  const b = withH.get(o.name);
  if (!b) continue;
  const ring = polys(b.footprint)[0][0];
  const want = [...vbox(ring.map((p) => [p[0], p[1], 0])).slice(0, 2), 0, ...vbox(ring.map((p) => [p[0], p[1], 0])).slice(3, 5), b.height_m];
  if (want.some((v, i) => Math.abs(v - o.bb[i]) > 1e-6) || Number(o.height) !== b.height_m || !o.solid) geomBad++;
  if (o.layer !== LAYERS.tiers[b.tier - 1].path) layerBad++;
}
row(geomBad === 0 && layerBad === 0, `${name} blocks geometry + layer`, `closed solid, vertices = footprint × [0, h]: ${ex.length - geomBad}/${ex.length} ok · wrong layer ${layerBad}`);

// layers: per tier = summary.by_tier, no-height = by_tier.none (curves, counted by id), Proposal empty + off
const per = LAYERS.tiers.map((l) => on(objs, l).length);
const none = on(objs, LAYERS.no_height);
const wantPer = ["1", "2", "3", "4", "5", "none"].map((k) => sm.by_tier[k]);
row([...per, new Set(none.map((o) => o.name)).size].join() === wantPer.join() && none.every((o) => o.kind === "curve" && o.closed && o.bb[2] === 0 && o.bb[5] === 0),
  `${name} layer per tier`, `${[...per, new Set(none.map((o) => o.name)).size].join(" · ")} (by_tier ${wantPer.join(" · ")}) · ${layers.map((l) => l.path.split("::").pop()).join(", ")}`);
const prop = layers.find((l) => l.path === LAYERS.proposal.path);
row(!!prop && !prop.visible && on(objs, LAYERS.proposal).length === 0, `${name} Proposal layer`, prop ? `'${prop.path}' off, empty` : "missing");

// surfaces: one planar single-face brep per polygon, flat at its z, holes kept: every ring (outer + each hole) has
// vertices in the surface, and every surface vertex is a polygon vertex (Rhino merges collinear points, so counts differ)
const key = (p: number[]) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
const surf = (l: { path: string }, z: number, src: number[][][][]) => {
  const got = on(objs, l).filter((o) => o.kind === "brep");
  let rings = 0, holes = 0;
  const ok = got.length === src.length && got.every((o, i) => {
    const have = new Set(o.pts.map(key)), all = new Set(src[i].flat().map(key));
    const kept = src[i].filter((r) => r.some((p) => have.has(key(p)))).length;
    rings += src[i].length; holes += kept - 1;
    const r = [o.faces === 1, Math.abs(o.bb[2] - z) < 1e-9 && Math.abs(o.bb[5] - z) < 1e-9, kept === src[i].length, [...have].every((k) => all.has(k))];
    return r.every(Boolean);
  });
  return { ok, n: got.length, holes, want: rings - src.length };
};
const green = surf(LAYERS.green, Z.green, [...site.green].sort((a: any, b: any) => (a.id < b.id ? -1 : 1)).flatMap((f: any) => polys(f.geometry)));
const water = surf(LAYERS.water, Z.water, [...site.water].sort((a: any, b: any) => (a.id < b.id ? -1 : 1)).flatMap((f: any) => polys(f.geometry)));
const roadSrc = polys(site.road_area.geometry);
const roads = surf(LAYERS.roads, Z.roads, roadSrc);
const ground = on(objs, LAYERS.ground).filter((o) => o.kind === "brep");
const groundOk = ground.length === 1 && ground[0].faces === 1 && Math.abs(ground[0].bb[2] - Z.ground) < 1e-9 && Math.abs(ground[0].bb[5] - Z.ground) < 1e-9 &&
  Math.abs(ground[0].bb[3] - RB) < 1e-6; // bb from the exact vertex: an edge left on z = 0 would show here
const centre = on(objs, LAYERS.centre_lines);
const lineParts = site.roads.reduce((s: number, r: any) => s + (r.geometry.type === "LineString" ? 1 : r.geometry.coordinates.length), 0);
row(green.ok && water.ok && roads.ok && groundOk && centre.length === lineParts && centre.every((o) => o.kind === "curve"), `${name} surfaces`,
  `ground ${ground.length} (R ${RB}) · green ${green.n} · water ${water.n} · road ${roads.n} (holes kept ${roads.holes}/${roads.want}) · centre lines ${centre.length}`);

// extent: everything except whole buildings inside R + buffer
const notBld = objs.filter((o) => o.kind !== "extrusion" && o.layer !== LAYERS.no_height.path);
const maxP = Math.max(...notBld.filter((o) => o.pts.length).flatMap((o) => o.pts.map((p: number[]) => Math.hypot(p[0], p[1]))));
const bMax = Math.max(...ex.flatMap((o) => o.pts.map((p: number[]) => Math.hypot(p[0], p[1]))));
const out = ex.filter((o) => o.pts.some((p: number[]) => Math.hypot(p[0], p[1]) > RB + 1e-6)).length;
// 1 cm slack: the pipeline rounds the road surface to cm after cutting it at R + buffer
row(maxP <= RB + 0.01, `${name} extent`, `curve / surface points ≤ ${maxP.toFixed(3)} m (R+buffer ${RB}) · whole buildings: ${out} reach past, farthest ${bMax.toFixed(1)} m`);

// meta: metres + every source used, with licence + attribution, + confidence, road widths, z levels
const used = new Set<string>([...inb.flatMap((b: any) => [b.footprint_source, b.height_source]),
  ...[...site.roads, ...site.green, ...site.water, site.road_area].map((f: any) => f.source)].filter(Boolean));
const srcs = site.sources.filter((s: any) => used.has(s.id));
const missing = srcs.filter((s: any) => !meta[`iandmsite.source.${s.id}`]?.includes(s.license) || !meta[`iandmsite.source.${s.id}`]?.includes(s.attribution)).map((s: any) => s.id);
const licOk = srcs.every((s: any) => meta["iandmsite.licenses"]?.includes(s.license));
const confOk = ["A", "B", "C"].every((k) => meta["iandmsite.confidence"]?.includes(`${k} ${sm.by_confidence[k]}`)) &&
  meta["iandmsite.confidence"]?.includes(`${sm.buildings_with_height}/${sm.buildings_in_frame}`) && !!meta["iandmsite.road_area"] && !!meta["iandmsite.z_levels"];
row(meters && missing.length === 0 && licOk && confOk, `${name} metres + sources`,
  missing.length ? `missing ${missing.join(", ")}` : `m · ${srcs.length} sources · ${meta["iandmsite.licenses"]} · confidence + road widths + z levels`);

// C3 by content: export again from a fresh copy, compare layers + every object's (layer, kind, name, vertex count, bbox)
const again = export3dm(JSON.parse(JSON.stringify(site)), { rhino: rh });
const b2 = readBack(again);
const sig = (r: any) => JSON.stringify([r.layers, r.objs.map((o: any) => [o.layer, o.kind, o.name, o.height, o.pts.length, o.bb.map((x: number) => x.toFixed(4))]), r.meta]);
let nd = 0;
for (let i = 0; i < Math.min(bytes.length, again.length); i++) if (bytes[i] !== again[i]) nd++;
row(sig(b2) === sig({ layers, objs, meta }), `${name} C3 same content`,
  `${(bytes.length / 1048576).toFixed(2)} MB · ${objs.length} objects · ${ms.toFixed(0)} ms · bytes ${nd === 0 && bytes.length === again.length ? "identical" : `differ in ${nd} (${(nd / objs.length).toFixed(0)}/object: random object GUID + CRC)`}`);

// proposal (B6): the 3 sample Proposals
for (const f of ["p1-box", "p2-overlap", "p3-polygon"]) {
  const pr = JSON.parse(readFileSync(here(`../schema/samples/proposal.${f}.json`), "utf8"));
  const r = readBack(export3dm(site, { rhino: rh, proposal: pr }));
  const lay = (l: { path: string }) => r.layers.find((x) => x.path === l.path);
  const ms = on(r.objs, LAYERS.masses), bd = on(r.objs, LAYERS.boundary), hd = on(r.objs, LAYERS.hidden);
  const hid = hiddenIds(site, pr), fh = pr.floor_height_m;
  const massOk = ms.length === pr.masses.length && pr.masses.every((m: any) => {
    const o = ms.find((x) => x.name.split(" ")[0] === m.id), ring = massRing(m), h = m.height_m ?? m.floors * fh;
    const want = [...vbox(ring.map((p) => [p[0], p[1], 0])).slice(0, 2), 0, ...vbox(ring.map((p) => [p[0], p[1], 0])).slice(3, 5), h];
    return o && o.kind === "extrusion" && o.solid && want.every((v, i) => Math.abs(v - o.bb[i]) < 1e-6);
  });
  const hidIn = hid.filter((id) => inb.some((b: any) => b.id === id));
  const hidOk = new Set(hd.map((o) => o.name)).size === hidIn.length && hid.every((id) => !r.objs.some((o) => o.name === id && o.layer !== LAYERS.hidden.path));
  const visOk = lay(LAYERS.proposal)?.visible && lay(LAYERS.masses)?.visible && !lay(LAYERS.hidden)?.visible && (!pr.boundary || lay(LAYERS.boundary)?.visible);
  row(!!massOk && hidOk && !!visOk && bd.length === (pr.boundary ? pr.boundary.coordinates.length : 0) && bd.every((o) => o.kind === "curve" && o.closed),
    `${f} Proposal layers`, `${ms.length} masses (bbox = ring × [0, h]) · boundary ${bd.length} · hidden ${new Set(hd.map((o) => o.name)).size}/${hid.length} on '${LAYERS.hidden.path}' (off)`);
}

console.log(bad ? `\n${bad} FAILED` : "\nall passed");
process.exit(bad ? 1 : 0);
