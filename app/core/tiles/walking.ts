// Tile "Walking 5/10/15'" — every road and path coloured by walking time from the site centre (M7 walk), buildings faint.
// Answer: share of the road length in the frame reached within 5 minutes + the longest walk to a road point in the frame.
import { T } from "../i18n.ts";
import { answer, footer, frameAndHeader, page, type Ctx } from "../chrome.ts";
import { contextBuildings, framed, legend, lengthInDisc } from "../parts.ts";
import { int, n, pct, tag, touchesDisc } from "../svg.ts";
import { BANDS, walk, WALK_M_PER_MIN } from "../m7/walk.ts";
import { frameArea, frameDist, inside, insideK, touchesFrame } from "../frame.ts";

const WIDTH = [3.6, 3, 2.4, 2, 1.2];

export const dec = (x: number, d: number, lang: "vi" | "en") => (lang === "vi" ? x.toFixed(d).replace(".", ",") : x.toFixed(d));

export function walking(c: Ctx): string {
  const { s, lang, R, v } = c, col = s.color, t = T[lang] as any;
  c.site.roads.filter((f: any) => touchesFrame(f.geometry, c.f)).forEach((f: any) => c.used.add(f.source));
  const w = walk(c.site.roads, c.f);
  const BAND = (k: number) => (k < 4 ? col.walk_band?.[k] ?? col.text : col.walk_none ?? col.text_muted);
  const [open, close] = page(c, "walking");
  const o = [open, contextBuildings(c, framed(c))];
  const px = (p: [number, number]) => `${n(v.ox + p[0] * v.k)},${n(v.oy - p[1] * v.k)}`;
  for (const k of [4, 3, 2, 1, 0]) {
    const list = w.pieces.filter((p) => p.band === k);
    if (!list.length) continue;
    o.push(tag("g", { id: `walk${k}`, fill: "none", stroke: BAND(k), "stroke-width": WIDTH[k], "stroke-linecap": "round", "stroke-linejoin": "round",
      "stroke-dasharray": k === 4 ? "2 3" : null, "data-n": list.length }, tag("path", { d: list.map((p) => "M" + p.pts.map(px).join("L")).join("") })));
  }
  // start: centre → nearest road (walked)
  if (w.snap_m > 0.5) o.push(tag("g", { id: "walk-start" }, tag("path", { d: `M${px([0, 0])}L${px(w.start)}`, stroke: BAND(0), "stroke-width": 2, "stroke-dasharray": "4 3", fill: "none" }) +
    tag("circle", { cx: v.ox + w.start[0] * v.k, cy: v.oy - w.start[1] * v.k, r: 4, fill: BAND(0) })));
  o.push(close);
  o.push(frameAndHeader(c, t["walk.kicker"], t["walk.title"]));

  const len = [0, 1, 2, 3, 4].map((k) => w.pieces.filter((p) => p.band === k).reduce((a, p) => a + lengthInDisc({ type: "LineString", coordinates: p.pts }, c.f), 0));
  const linked = len[0] + len[1] + len[2] + len[3];
  const maxMin = w.max_in_R / WALK_M_PER_MIN;
  o.push(answer(c, linked > 0
    ? [{ v: pct(len[0], linked, lang), k: t.ans.walk5, color: BAND(0) }, { v: `${dec(maxMin, 1, lang)}${t.ans.min}`, k: t.ans.walk_max }]
    : [{ v: "—", k: t.ans.walk_none }]));
  const km = (L: number) => `${dec(L / 1000, 2, lang)} km`;
  const items: any[] = [];
  [0, 1, 2, 3, 4].forEach((k) => len[k] > 0 && items.push({ id: `walk${k}`, fill: BAND(k), line: { w: WIDTH[k], dash: k === 4 ? "2 3" : undefined },
    label: k < 4 ? t.walk_band[k] : t.walk_none, sub: km(len[k]), n: w.pieces.filter((p) => p.band === k).length }));
  o.push(legend(c, t["walk.legend"], items, [t["walk.note"].replace("{v}", dec((WALK_M_PER_MIN * 60) / 1000, 1, lang)).replace("{m}", String(WALK_M_PER_MIN)),
    t["walk.note2"].replace("{d}", int(w.snap_m, lang)).replace("{b}", BANDS.join("/"))]));
  o.push(footer(c, t["walk.conf"].replace("{b}", int(c.site.frame.buffer_m ?? 0, lang))));
  o.push("</svg>");
  return o.join("\n") + "\n";
}
