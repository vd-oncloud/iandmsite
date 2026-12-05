// Release gate for a Region pack: the pipeline (M4) calls this on the staging folder
// and publishes only if it exits 0.
//   node scripts/check-pack.ts <dir>/manifest.json
// Checks: Ajv (region-pack.schema.json) + semantic rules (schema/index.ts) + every listed file exists with the
// stated byte size and sha256, and status is "release".
import { readFileSync, existsSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { validate } from "../schema/index.ts";

const f = process.argv[2];
if (!f) { console.error("usage: node scripts/check-pack.ts <manifest.json>"); process.exit(2); }
const doc = JSON.parse(readFileSync(f, "utf8"));
const dir = dirname(f);
const issues: string[] = validate(doc, "region-pack").map((i) => `[${i.layer}] ${i.path} ${i.message}`);
if (doc.status !== "release") issues.push(`[gate] /status must be "release" to publish (got ${doc.status})`);
const seen = new Set<string>();
for (const l of doc.layers ?? []) for (const x of l.files ?? []) {
  if (seen.has(x.path)) continue;
  seen.add(x.path);
  const p = join(dir, x.path);
  if (!existsSync(p)) { issues.push(`[file] ${x.path} missing`); continue; }
  const buf = readFileSync(p);
  if (x.bytes !== undefined && statSync(p).size !== x.bytes) issues.push(`[file] ${x.path} bytes ${statSync(p).size} ≠ ${x.bytes}`);
  if (!x.sha256) issues.push(`[file] ${x.path} has no sha256`);
  else if (createHash("sha256").update(buf).digest("hex") !== x.sha256) issues.push(`[file] ${x.path} sha256 mismatch`);
}
if (doc.gazetteer && !existsSync(join(dir, doc.gazetteer.path))) issues.push(`[file] ${doc.gazetteer.path} missing`);
if (issues.length) { console.log(`gate: FAIL ${doc.id} ${doc.version}`); issues.forEach((i) => console.log("  " + i)); process.exit(1); }
console.log(`gate: PASS ${doc.id} ${doc.version} · ${seen.size} files · schema + semantic + sha256`);
