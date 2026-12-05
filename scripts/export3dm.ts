// Write the sample .3dm for review: node scripts/export3dm.ts [outDir] → <outDir>/<site id>.3dm (one file: English layers, Dark colours)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import rhino3dm from "rhino3dm";
import { export3dm } from "../app/core/index.ts";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const out = (process.argv[2] ?? here("../out/")).replace(/[\\/]+$/, "");
mkdirSync(out, { recursive: true });
const site = JSON.parse(readFileSync(here("../schema/samples/site-context.ben-thanh.json"), "utf8"));
const rh = await rhino3dm();
const t = performance.now();
const bytes = export3dm(site, { rhino: rh });
const f = `${out}/${site.id}.3dm`;
writeFileSync(f, bytes);
console.log(`${f}  ${(bytes.length / 1048576).toFixed(2)} MB  ${(performance.now() - t).toFixed(0)} ms`);
