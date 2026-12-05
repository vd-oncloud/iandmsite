// npm test — release gate: scripts/check-pack.ts must PASS a well-formed pack and
// FAIL (exit ≠ 0) a pack whose manifest breaks the schema, whose licences do not match, or whose file was altered.
// Builds tiny packs in a temp folder; does not need the real pack in data/.
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const base = JSON.parse(readFileSync(here("../schema/samples/region-pack.hcm-sample.json"), "utf8"));
let bad = 0;
const row = (ok: boolean, what: string, note = "") => {
  if (!ok) bad++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what.padEnd(36)} ${note}`);
};

function pack(mutate: (m: any, dir: string) => void): number {
  const dir = mkdtempSync(join(tmpdir(), "iandm-gate-"));
  const body = Buffer.from("tiny layer file\n");
  writeFileSync(join(dir, "layer.bin"), body);
  const m = structuredClone(base);
  m.status = "release";
  m.layers.forEach((l: any) => (l.files = [{ path: "layer.bin", format: "geoparquet", bytes: body.length,
    sha256: createHash("sha256").update(body).digest("hex") }]));
  mutate(m, dir);
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(m));
  const r = spawnSync(process.execPath, [here("../scripts/check-pack.ts"), join(dir, "manifest.json")], { encoding: "utf8" });
  rmSync(dir, { recursive: true, force: true });
  return r.status ?? -1;
}

console.log("— release gate (check-pack)");
row(pack(() => {}) === 0, "good pack is published", "exit 0");
const reject: [string, (m: any, d: string) => void][] = [
  ["sample status not publishable", (m) => (m.status = "sample")],
  ["schema: bad version string", (m) => (m.version = "2026-Q4")],
  ["semantic: licence ≠ sources", (m) => (m.layers[0].license = ["CC-BY-4.0"])],
  ["semantic: A+B+C ≠ total", (m) => (m.confidence.total += 1)],
  ["file altered after manifest", (_m, d) => writeFileSync(join(d, "layer.bin"), "tampered\n")],
  ["file missing", (m) => (m.layers[0].files = [{ path: "nope.parquet", format: "geoparquet" }])],
];
for (const [name, f] of reject) {
  const code = pack(f);
  row(code === 1, `rejected: ${name}`, `exit ${code}`);
}
if (bad) { console.log(`\n${bad} gate check(s) failed`); process.exit(1); }
console.log("\nall passed");
