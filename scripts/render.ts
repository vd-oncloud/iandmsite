// Write tile SVGs for review: node scripts/render.ts [outDir] [--square] → <outDir>/<tile>__<style>__<lang>[__square].svg
// --square: the square-frame sample (schema/samples/site-context.ben-thanh-square.json).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderTile, TILES } from "../app/core/index.ts";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const square = process.argv.includes("--square");
const out = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? here("../out/");
mkdirSync(out, { recursive: true });
const site = JSON.parse(readFileSync(here(`../schema/samples/site-context.ben-thanh${square ? "-square" : ""}.json`), "utf8"));
for (const tile of Object.keys(TILES) as (keyof typeof TILES)[])
  for (const style of ["paper", "dark"] as const)
    for (const lang of ["vi", "en"] as const) {
      const t = performance.now();
      const svg = renderTile(site, { tile, style, lang });
      const f = `${out.replace(/[\/]$/, "")}/${tile}__${style}__${lang}${square ? "__square" : ""}.svg`;
      writeFileSync(f, svg);
      console.log(`${f}  ${(svg.length / 1024).toFixed(0)} KB  ${(performance.now() - t).toFixed(0)} ms`);
    }
