// npm test — validate every sample, check broken cases are rejected, check A3b hand numbers.
// Exit code 0 only if everything passes.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { validate, massArea, massFloors } from "../schema/index.ts";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const SAMPLES = here("../schema/samples/");
const load = (f: string) => JSON.parse(readFileSync(SAMPLES + f, "utf8"));
let bad = 0;
const row = (ok: boolean, what: string, note = "") => {
  if (!ok) bad++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what.padEnd(36)} ${note}`);
};

// 1 · valid samples
console.log("— samples (must be valid)");
for (const f of readdirSync(SAMPLES).filter((f) => f.endsWith(".json")).sort()) {
  const t = performance.now();
  const issues = validate(load(f));
  row(issues.length === 0, f, issues.length ? JSON.stringify(issues.slice(0, 3)) : `${(performance.now() - t).toFixed(0)} ms`);
}

// 2 · broken cases
type Op = ["set", string, unknown] | ["remove", string];
function apply(doc: any, [op, ptr, val]: Op) {
  const keys = ptr.split("/").slice(1).map((k) => k.replace(/~1/g, "/").replace(/~0/g, "~"));
  const last = keys.pop()!;
  const parent = keys.reduce((o, k) => o[k], doc);
  if (op === "remove") Array.isArray(parent) ? parent.splice(+last, 1) : delete parent[last];
  else parent[last] = val;
}
console.log("— broken cases (must be rejected by the named layer)");
const { cases } = JSON.parse(readFileSync(here("./broken/cases.json"), "utf8"));
for (const c of cases) {
  const doc = load(c.base);
  c.patch.forEach((p: Op) => apply(doc, p));
  const issues = validate(doc);
  const hit = issues.find((i) => i.layer === c.layer && `${i.path} ${i.message}`.includes(c.expect));
  row(!!hit, c.name, hit ? `${hit.layer} ${hit.path}: ${hit.message}` : `got ${JSON.stringify(issues.slice(0, 2))}`);
}

// 3 · A3b: sample proposals match the hand-computed numbers
console.log("— A3b hand numbers (proposal samples)");
const exp = JSON.parse(readFileSync(here("./a3b-expected.json"), "utf8"));
for (const [id, e] of Object.entries<any>(exp.proposals)) {
  const p = load(`proposal.${id}.json`);
  let gfa = 0, ok = true;
  for (const m of p.masses) {
    const a = massArea(m), fl = massFloors(m, p.floor_height_m), want = e.masses[m.id];
    ok &&= !!want && Math.abs(a - want.area_m2) <= 0.01 * want.area_m2 && fl === want.floors;
    gfa += a * fl;
  }
  ok &&= Math.abs(gfa - e.gfa_m2) <= 0.01 * e.gfa_m2;
  row(ok, id, `GFA ${gfa.toFixed(0)} m² (hand ${e.gfa_m2})`);
}

console.log(bad ? `\n${bad} FAILED` : "\nall passed");
process.exit(bad ? 1 : 0);
