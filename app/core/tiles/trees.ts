// Tile "Trees" — tree canopy (canopy height ≥ 5 m, Meta 1 m) in 3 height bands, light to dark green; buildings faint.
// Unlike "Green & water" (mapped parks / grass), this is every crown seen from above, street trees included.
// Answer: canopy cover of the frame (overlaps counted once) + the zone holding most canopy (arc on the frame).
import { T } from "../i18n.ts";
import { answer, footer, frameAndHeader, page, zoneMark, type Ctx } from "../chrome.ts";
import { byId, contextBuildings, framed, legend, mainZone, unionAreaInDisc } from "../parts.ts";
import { int, pathD, pct, tag, touchesDisc } from "../svg.ts";
import { frameArea, frameDist, inside, insideK, touchesFrame } from "../frame.ts";

export function trees(c: Ctx): string {
  const { s, lang, R, v } = c, col = s.color, t = T[lang] as any;
  const all = (c.site.trees ?? []).filter((f: any) => touchesFrame(f.geometry, c.f)).sort(byId);
  all.forEach((f: any) => c.used.add(f.source));
  const BAND = (b: number) => col.tree_band?.[b - 1] ?? col.green_strong ?? col.green;
  const [open, close] = page(c, "trees");
  const o = [open, contextBuildings(c, framed(c))];
  const bands = [1, 2, 3].map((b) => all.filter((f: any) => f.band === b));
  bands.forEach((list, i) => list.length && o.push(tag("g", { id: `tree-band-${i + 1}`, fill: BAND(i + 1), "fill-rule": "evenodd", "data-n": list.length },
    list.map((f: any) => tag("path", { d: pathD(f.geometry, v), "data-id": f.id })).join(""))));
  const mz = mainZone(c, all.map((f: any) => f.geometry), (g: any) => unionAreaInDisc([g], c.f, 0.5));
  o.push(close);
  if (mz) o.push(zoneMark(c, mz.zone, BAND(2)));
  o.push(frameAndHeader(c, t["trees.kicker"], t["trees.title"]));
  const disc = frameArea(c.f);
  const a = all.length ? unionAreaInDisc(all.map((f: any) => f.geometry), c.f) : 0;
  o.push(answer(c, all.length
    ? [{ v: pct(a, disc, lang), k: t.ans.canopy, color: BAND(2) },
       ...(mz ? [mz.zone < 0 ? { v: t.ans.spread, k: t.ans.spread_k } : { v: t.zone[mz.zone], k: t.ans.where_canopy.replace("{p}", pct(mz.share, 1, lang)) }] : [])]
    : [{ v: "0 %", k: t.ans.no_canopy }]));
  const items: any[] = bands.map((list, i) => {
    if (!list.length) return null;
    const ab = unionAreaInDisc(list.map((f: any) => f.geometry), c.f);
    return { id: `tree-band-${i + 1}`, fill: BAND(i + 1), label: t.tree_band[i], sub: `${int(ab, lang)} m²`, n: list.length };
  }).filter(Boolean);
  if (c.p.context !== false) items.push({ id: "context", fill: col.context, label: t.bld, sub: int(framed(c).length, lang), n: framed(c).length });
  o.push(legend(c, t["trees.legend"], items, [t["trees.note"]]));
  o.push(footer(c, t["trees.conf"]));
  o.push("</svg>");
  return o.join("\n") + "\n";
}
