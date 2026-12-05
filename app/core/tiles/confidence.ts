// Tile "Data confidence" (Q24) — every building in the frame coloured by its height confidence:
// A dark, B mid grey, C split by its cause (small < 30 m² → accent hatch; no height at all → accent fill).
import { T } from "../i18n.ts";
import { answer, footer, frameAndHeader, page, type Ctx } from "../chrome.ts";
import { bgroup, framed, heightConfidence, legend } from "../parts.ts";
import { int, pct, tag } from "../svg.ts";

export function confidence(c: Ctx): string {
  const { s, lang } = c, col = s.color, t = T[lang];
  const inb = framed(c, true);
  const A = inb.filter((b: any) => b.confidence === "A");
  const B = inb.filter((b: any) => b.confidence === "B");
  const Cn = inb.filter((b: any) => b.confidence === "C" && b.height_m == null);
  const Cs = inb.filter((b: any) => b.confidence === "C" && b.height_m != null);
  const D = inb.filter((b: any) => b.confidence === "D");
  // per-tile palette (style.tiles.confidence) or the shared tokens
  const cA = col.conf_A ?? col.text, cB = col.conf_B ?? col.tier[1], cCs = col.conf_Cs ?? col.tier[0], cCn = col.conf_Cn ?? col.accent, cD = col.conf_D ?? col.tier[2];
  const [open, close] = page(c, "confidence");
  const o = [open,
    bgroup(c, "conf-B", cB, B),
    bgroup(c, "conf-Cs", cCs, Cs),
    Cs.length ? tag("use", { href: "#conf-Cs", fill: "url(#hatch)" }) : "",
    bgroup(c, "conf-Cn", cCn, Cn),
    bgroup(c, "conf-D", cD, D),
    bgroup(c, "conf-A", cA, A),
    close];
  o.push(frameAndHeader(c, t["confidence.kicker"], t["confidence.title"]));
  const L = t.conf_lv, tot = inb.length;
  o.push(answer(c, [{ v: pct(A.length + B.length, tot, lang), k: t.ans.conf_ab, color: cB }, { v: pct(Cs.length + Cn.length, tot, lang), k: t.ans.conf_c, color: cCn }]));
  const sub = (k: any[], s2: string) => `${int(k.length, lang)} · ${pct(k.length, tot, lang)}`;
  const items: any[] = [];
  if (A.length) items.push({ id: "conf-A", fill: cA, label: L.A[0], sub: sub(A, ""), n: A.length });
  if (B.length) items.push({ id: "conf-B", fill: cB, label: L.B[0], sub: sub(B, ""), n: B.length });
  if (Cs.length) items.push({ id: "conf-Cs", fill: "url(#hatch)", under: cCs, label: L.Cs[0], sub: sub(Cs, ""), n: Cs.length });
  if (Cn.length) items.push({ id: "conf-Cn", fill: cCn, label: L.Cn[0], sub: sub(Cn, ""), n: Cn.length });
  if (D.length) items.push({ id: "conf-D", fill: cD, label: "D", sub: sub(D, ""), n: D.length });
  const notes = [[L.A, L.B, L.Cs, L.Cn].map((x) => `${x[0].split(" ")[0]}${x === L.Cs ? "<30" : x === L.Cn ? "∅" : ""}: ${x[1]}`).join(" · ")];
  o.push(legend(c, t["confidence.legend"], items, notes));
  o.push(footer(c, heightConfidence(c, t.confidence, t.with_height)));
  o.push("</svg>");
  return o.join("\n") + "\n";
}
