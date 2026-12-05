// npm test (part 6) — Proposal in the link (B6): token round trip keeps the Proposal (3 samples), and stays short.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { decodeToken, encodeToken } from "../app/proposal/link.ts";

let bad = 0;
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const DROP = ["anchor", "site_context"];
for (const f of ["p1-box", "p2-overlap", "p3-polygon"]) {
  const p = JSON.parse(readFileSync(here(`../schema/samples/proposal.${f}.json`), "utf8"));
  const tok = await encodeToken({ lat: 10.7725, lon: 106.698, r: 400, name: "Bến Thành", p });
  const back = await decodeToken(tok);
  const strip = (o: any) => JSON.stringify(Object.fromEntries(Object.entries(o).filter(([k]) => !DROP.includes(k)).sort(([a], [b]) => (a < b ? -1 : 1))));
  const ok = strip(back.p) === strip(p) && back.lat === 10.7725 && back.lon === 106.698 && back.r === 400 && back.name === "Bến Thành" && /^[A-Za-z0-9_-]+$/.test(tok);
  if (!ok) bad++;
  console.log(`${ok ? "PASS" : "FAIL"}  link ${f.padEnd(12)} ${tok.length} chars (JSON ${JSON.stringify(p).length})`);
}
console.log(bad ? `\n${bad} FAILED` : "\nall passed");
process.exit(bad ? 1 : 0);
