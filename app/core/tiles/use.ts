// Tile "Building use" (confidence C) — ground-floor use of every building in the frame, one colour per group;
// unknown in the light "other" colour. Use comes from the building's own Overture tag (A) or is voted by Overture
// places inside / within 5 m of the footprint (C). Answer: the leading use among buildings with a known use + coverage.
import { T } from "../i18n.ts";
import { answer, footer, frameAndHeader, page, type Ctx } from "../chrome.ts";
import { bgroup, bpath, framed, legend } from "../parts.ts";
import { int, pct, tag } from "../svg.ts";

export const USE_GROUPS = ["residential", "commercial", "education", "health", "religion", "civic", "industrial"] as const;

export function use(c: Ctx): string {
  const { s, lang } = c, col = s.color, t = T[lang] as any;
  const inb = framed(c);
  inb.forEach((b: any) => b.use_source && c.used.add(b.use_source));
  const by = (g: string) => inb.filter((b: any) => b.use === g);
  const unknown = inb.filter((b: any) => !b.use);
  const known = inb.length - unknown.length;
  const UC = (g: string) => col[`use_${g}`] ?? col.text;
  const [open, close] = page(c, "use");
  const o = [open, bgroup(c, "use-none", col.use_none ?? col.context, unknown), ...USE_GROUPS.map((g) => bgroup(c, `use-${g}`, UC(g), by(g)))];
  // level C (voted by places) hatched on demand — off by default: most known uses are C, the hatch would cover the tile
  const cs = c.p.hatch_c === true ? inb.filter((b: any) => b.use_confidence === "C") : [];
  if (cs.length) o.push(tag("g", { id: "conf-C", fill: "url(#hatch)", "fill-rule": "evenodd", "data-n": cs.length }, cs.map((b: any) => bpath(c, b)).join("")));
  o.push(close);
  o.push(frameAndHeader(c, t["use.kicker"], t["use.title"]));
  const ranked = USE_GROUPS.map((g) => [g, by(g).length] as const).filter(([, k]) => k > 0).sort((a, b) => b[1] - a[1] || USE_GROUPS.indexOf(a[0]) - USE_GROUPS.indexOf(b[0]));
  o.push(answer(c, ranked.length
    ? [{ v: pct(ranked[0][1], known, lang), k: t.ans.use_top.replace("{g}", t.use_g[ranked[0][0]].toLowerCase()), color: UC(ranked[0][0]) },
       { v: pct(known, inb.length, lang), k: t.ans.use_known }]
    : [{ v: t.ans.use_none_v, k: t.ans.use_none_k }]));
  const items: any[] = ranked.map(([g, k]) => ({ id: `use-${g}`, fill: UC(g), label: t.use_g[g], sub: int(k, lang), n: k }));
  if (unknown.length) items.push({ id: "use-none", fill: col.use_none ?? col.context, label: t.use_g.none, sub: int(unknown.length, lang), n: unknown.length });
  o.push(legend(c, t["use.legend"], items, [t["use.note"]]));
  const A = inb.filter((b: any) => b.use_confidence === "A").length, C = inb.filter((b: any) => b.use_confidence === "C").length;
  o.push(footer(c, t["use.conf"].replace("{a}", int(A, lang)).replace("{c}", int(C, lang)).replace("{u}", int(unknown.length, lang))));
  o.push("</svg>");
  return o.join("\n") + "\n";
}
