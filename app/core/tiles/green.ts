// Tile "Green & water" — green areas and water bodies in their own colours, buildings faint for orientation only.
// Legend: area inside the frame (overlapping polygons counted once) and share of the frame.
import { T } from "../i18n.ts";
import { answer, footer, frameAndHeader, page, zoneMark, type Ctx } from "../chrome.ts";
import { contextBuildings, framed, legend, mainZone, unionAreaInDisc } from "../parts.ts";
import { int, pathD, pct, tag, touchesDisc } from "../svg.ts";
import { frameArea, frameDist, inside, insideK, touchesFrame } from "../frame.ts";

export function green(c: Ctx): string {
  const { s, lang, R, v } = c, col = s.color, t = T[lang];
  const ctxB = framed(c);
  const byId = (a: any, b: any) => (a.id < b.id ? -1 : 1);
  const g = c.site.green.filter((f: any) => touchesFrame(f.geometry, c.f)).sort(byId);
  const w = c.site.water.filter((f: any) => touchesFrame(f.geometry, c.f)).sort(byId);
  [...g, ...w].forEach((f: any) => c.used.add(f.source));
  const layer = (id: string, fill: string, list: any[]) => list.length
    ? tag("g", { id, fill, "fill-rule": "evenodd", "data-n": list.length }, list.map((f: any) => tag("path", { d: pathD(f.geometry, v), "data-id": f.id })).join(""))
    : "";
  const [open, close] = page(c, "green");
  const GREEN = col.green_strong ?? col.green;
  const o = [open, layer("green-areas", GREEN, g), layer("water-areas", col.water_strong ?? col.water, w), contextBuildings(c, ctxB)];
  // zone holding most green (area inside the frame, each feature at its centroid) → arc on the frame
  const mz = mainZone(c, g.map((f: any) => f.geometry), (geo: any) => unionAreaInDisc([geo], c.f, 0.5));
  o.push(close);
  if (mz) o.push(zoneMark(c, mz.zone, GREEN));
  o.push(frameAndHeader(c, t["green.kicker"], t["green.title"]));

  const disc = frameArea(c.f);
  const items: any[] = [];
  if (g.length) {
    const a = unionAreaInDisc(g.map((f: any) => f.geometry), c.f);
    items.push({ id: "green", fill: col.green_strong ?? col.green, label: `${t.green} ${pct(a, disc, lang)}`, sub: `${int(a, lang)} m² · ${int(g.length, lang)}`, n: g.length });
  }
  if (w.length) {
    const a = unionAreaInDisc(w.map((f: any) => f.geometry), c.f);
    items.push({ id: "water", fill: col.water_strong ?? col.water, label: `${t.water} ${pct(a, disc, lang)}`, sub: `${int(a, lang)} m² · ${int(w.length, lang)}`, n: w.length });
  }
  const ga = g.length ? unionAreaInDisc(g.map((f: any) => f.geometry), c.f) : 0;
  o.push(answer(c, g.length
    ? [{ v: pct(ga, disc, lang), k: t.ans.green, color: GREEN }, ...(mz ? [mz.zone < 0 ? { v: t.ans.spread, k: t.ans.spread_k } : { v: t.zone[mz.zone], k: t.ans.where_green.replace("{p}", pct(mz.share, 1, lang)) }] : [])]
    : [{ v: "0 %", k: t.ans.no_green }]));
  if (c.p.context !== false) items.push({ id: "context", fill: col.context, label: t.bld, sub: int(ctxB.length, lang), n: ctxB.length });
  o.push(legend(c, t["green.legend"], items, [t["green.note"]]));
  o.push(footer(c, t["green.conf"]));
  o.push("</svg>");
  return o.join("\n") + "\n";
}
