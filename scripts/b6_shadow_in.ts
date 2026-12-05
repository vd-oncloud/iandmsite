// B6 check A4 (shadow edges): what the core draws for the masses of the sample proposals at 21/12 15:00, written for
// the Rhino 8 side (scripts/b6_rhino_shadow.py), which rebuilds the masses, takes the sun from Rhino's own solar code
// and projects them onto the ground itself.   node scripts/b6_shadow_in.ts [outDir]  → <outDir>/shadow_in.json
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { applyProposal, prismsOf, shadowPolys, sunAt } from "../app/core/proposal.ts";
import { convergence } from "../app/core/m7/sun.ts";

const here = (p: string) => new URL(p, import.meta.url);
const outDir = process.argv[2] ?? "out/b6-a4";
const site = JSON.parse(readFileSync(here("../schema/samples/site-context.ben-thanh.json"), "utf8"));
const { lat, lon } = site.anchor.center;
const MD = "12-21", CLOCK = 15 * 60;
const sun = sunAt(site, MD, CLOCK);
const cases = ["p2-overlap", "p3-polygon"].map((pid) => {
  const prop = JSON.parse(readFileSync(here(`../schema/samples/proposal.${pid}.json`), "utf8"));
  const after = applyProposal(site, prop);
  const pr = prismsOf(after);
  const masses = pr.filter((p) => p.mass);
  const [cx, cy] = prop.boundary.coordinates[0][0];
  // context for the rendered picture: existing buildings within 220 m of the boundary's first corner
  const context = pr.filter((p) => !p.mass && p.rings[0].some(([x, y]) => Math.hypot(x - cx, y - cy) < 220)).map((p) => ({ id: p.id, rings: p.rings, h: p.h }));
  return {
    id: pid, boundary: prop.boundary.coordinates[0],
    masses: masses.map((m) => ({ id: m.id, rings: m.rings, h: m.h, core_shadow: shadowPolys(m.rings, m.h, sun.vec) })),
    context,
  };
});
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/shadow_in.json`, JSON.stringify({
  date: `2026-${MD}`, clock: "15:00", tz: 7, lat, lon, gamma_deg: convergence(site.anchor.crs.epsg, lat, lon),
  core_sun: sun, cases,
}, null, 1));
console.log(`core sun 21/12 15:00 alt ${sun.alt.toFixed(3)} az ${sun.az.toFixed(3)} vec ${sun.vec.map((v) => v.toFixed(4))} → ${outDir}/shadow_in.json`,
  cases.map((c) => `${c.id}: ${c.masses.length} masses, ${c.context.length} context`).join(" · "));
