// Tile "Public facilities" — schools, health, worship, civic, culture, markets, sport inside the frame.
// Parcels / tagged buildings (level A) are filled in the kind's colour with a solid marker; facilities known only from an
// Overture place (level C, position may be off) get a hollow marker. Answer: how many, and the walk to the nearest school.
import { T } from "../i18n.ts";
import { answer, footer, frameAndHeader, page, type Ctx } from "../chrome.ts";
import { insideK } from "../frame.ts";
import { byId, contextBuildings, framed, legend } from "../parts.ts";
import { int, n, pathD, tag } from "../svg.ts";

export const FAC_KINDS = ["education", "health", "religion", "civic", "culture", "market", "sport"] as const;

export function facilities(c: Ctx): string {
  const { s, lang, R, v } = c, col = s.color, t = T[lang] as any;
  const all = (c.site.facilities ?? []).filter((f: any) => insideK(c.f, f.position[0], f.position[1], 1)).sort(byId);
  all.forEach((f: any) => c.used.add(f.source));
  const FC = (k: string) => col[`fac_${k}`] ?? col.accent;
  const [open, close] = page(c, "facilities");
  const o = [open, contextBuildings(c, framed(c))];
  for (const k of FAC_KINDS) {
    const polys = all.filter((f: any) => f.kind === k && f.geometry);
    if (polys.length) o.push(tag("g", { id: `fac-area-${k}`, fill: FC(k), "fill-opacity": 0.28, stroke: FC(k), "stroke-width": 1, "fill-rule": "evenodd", "data-n": polys.length },
      polys.map((f: any) => tag("path", { d: pathD(f.geometry, v), "data-id": f.id })).join("")));
  }
  // markers: solid = parcel / tagged building (A), hollow = place point (C); drawn in kind order so the legend matches
  o.push(tag("g", { id: "fac-markers", "data-n": all.length }, FAC_KINDS.flatMap((k) => all.filter((f: any) => f.kind === k).map((f: any) => {
    const x = v.ox + f.position[0] * v.k, y = v.oy - f.position[1] * v.k, solid = !!f.geometry;
    return tag("circle", { cx: x, cy: y, r: 6.5, fill: solid ? FC(k) : col.bg, stroke: solid ? col.bg : FC(k), "stroke-width": solid ? 1.5 : 2.4, "data-id": f.id, "data-kind": k, "data-conf": f.confidence });
  })).join("")));
  o.push(close);
  o.push(frameAndHeader(c, t["facilities.kicker"], t["facilities.title"]));
  // nearest school from the site centre (straight line; the Walking tile gives network distance)
  const sch = all.filter((f: any) => f.kind === "education").map((f: any) => Math.hypot(f.position[0], f.position[1]));
  const d = sch.length ? Math.min(...sch) : null;
  o.push(answer(c, [
    { v: int(all.length, lang), k: t.ans.fac_n },
    d == null ? { v: t.ans.fac_no_school, k: t.ans.fac_school_k } : { v: `${n(d, 0)} m`, k: t.ans.fac_school, color: FC("education") },
  ]));
  const items: any[] = FAC_KINDS.map((k) => {
    const list = all.filter((f: any) => f.kind === k);
    if (!list.length) return null;
    const a = list.filter((f: any) => f.geometry).length;
    return { id: `fac-${k}`, fill: FC(k), label: t.fac_g[k], sub: `${int(list.length, lang)} · ${int(a, lang)}●`, n: list.length };
  }).filter(Boolean);
  if (!items.length) items.push({ id: "fac-none", fill: col.no_data, label: t.ans.fac_none, sub: "0", n: 0 });
  o.push(legend(c, t["facilities.legend"], items, [t["facilities.note"]]));
  const A = all.filter((f: any) => f.confidence === "A").length;
  o.push(footer(c, t["facilities.conf"].replace("{a}", int(A, lang)).replace("{c}", int(all.length - A, lang))));
  o.push("</svg>");
  return o.join("\n") + "\n";
}
