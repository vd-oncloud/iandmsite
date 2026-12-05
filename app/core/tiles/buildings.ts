// Tile "Buildings" — figure-ground: every building in the frame in one dark tone on paper, nothing else.
// Legend: count + site coverage (union of footprints inside the frame / frame area).
import { T } from "../i18n.ts";
import { answer, footer, frameAndHeader, page, type Ctx } from "../chrome.ts";
import { bgroup, framed, legend, unionAreaInDisc } from "../parts.ts";
import { int, pct } from "../svg.ts";
import { frameArea, frameDist, inside, insideK, touchesFrame } from "../frame.ts";

export function buildings(c: Ctx): string {
  const { s, lang, R } = c, t = T[lang];
  const inb = framed(c);
  const [open, close] = page(c, "buildings");
  const o = [open, bgroup(c, "bld", s.color.figure ?? s.color.text, inb), close, frameAndHeader(c, t["buildings.kicker"], t["buildings.title"])];
  const disc = frameArea(c.f);
  const built = unionAreaInDisc(inb.map((b: any) => b.footprint), c.f);
  o.push(answer(c, [{ v: pct(built, disc, lang), k: t.ans.cover }, { v: int(inb.length, lang), k: t.ans.n_bld }]));
  o.push(legend(c, t["buildings.legend"], [
    { id: "bld", fill: s.color.figure ?? s.color.text, label: t["buildings.item"], sub: int(inb.length, lang), n: inb.length },
    { id: "cover", fill: s.color.context, label: `${t["buildings.cover"]} ${pct(built, disc, lang)}`, sub: `${int(built, lang)} / ${int(disc, lang)} m²`, n: null },
  ], [t["buildings.cover_sub"]]));
  const bySrc = new Map<string, number>();
  inb.forEach((b: any) => bySrc.set(b.footprint_source, (bySrc.get(b.footprint_source) ?? 0) + 1));
  const src = [...bySrc].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k} ${int(v, lang)}`).join(" · ");
  o.push(footer(c, `${t["buildings.conf"]} · ${src}`));
  o.push("</svg>");
  return o.join("\n") + "\n";
}
