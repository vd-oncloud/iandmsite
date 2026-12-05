// Tile "Roads" — centre lines stroked by class level (1 main … 5 path / alley), buildings faint for orientation.
// Names (Q26): levels 1–3, along the line, at most 10, one per street, upright, no two labels closer than 70 px.
import { T } from "../i18n.ts";
import { answer, footer, frameAndHeader, MAP, page, type Ctx } from "../chrome.ts";
import { contextBuildings, framed, legend, lengthInDisc } from "../parts.ts";
import { esc, int, n, pathD, tag, touchesDisc } from "../svg.ts";
import { frameArea, frameDist, inside, insideK, touchesFrame } from "../frame.ts";

type Pt = [number, number];
const WIDTH = [6, 4.4, 3.2, 1.8, 1]; // px per level
const MAX_NAMES = 10, LABEL_SIZE = 11.5, MIN_GAP = 70;

export function roads(c: Ctx): string {
  const { s, lang, R, v } = c, col = s.color, t = T[lang];
  const ctxB = framed(c);
  const rs = c.site.roads.filter((f: any) => touchesFrame(f.geometry, c.f)).sort((a: any, b: any) => (a.id < b.id ? -1 : 1));
  rs.forEach((f: any) => c.used.add(f.source));
  const lv = (f: any) => Math.min(5, Math.max(1, f.level ?? 5));
  const colour = (k: number) => col.road_lv?.[k - 1] ?? (k <= 3 ? col.text : col.text_muted); // per-tile palette or shared tokens
  const [open, close] = page(c, "roads");
  const o = [open, contextBuildings(c, ctxB)];
  for (const k of [5, 4, 3, 2, 1]) {
    const list = rs.filter((f: any) => lv(f) === k);
    if (!list.length) continue;
    o.push(tag("g", { id: `road${k}`, fill: "none", stroke: colour(k), "stroke-width": WIDTH[k - 1], "stroke-linecap": "round", "stroke-linejoin": "round",
      "stroke-dasharray": k === 5 ? "3 2.5" : null, "data-n": list.length }, list.map((f: any) => tag("path", { d: pathD(f.geometry, v), "data-id": f.id })).join("")));
  }
  // street names along the line
  const labels = nameLabels(c, rs.filter((f: any) => lv(f) <= 3 && f.name));
  if (labels.length) {
    o.push("<defs>" + labels.map((l, i) => tag("path", { id: `rn${i}`, d: "M" + l.pts.map((p) => `${n(p[0])},${n(p[1])}`).join("L") })).join("") + "</defs>");
    o.push(tag("g", { id: "road-names", "font-family": s.font.sans, "font-size": LABEL_SIZE, "font-weight": 600, fill: col.text, stroke: col.bg, "stroke-width": 3.2, "paint-order": "stroke", "data-n": labels.length },
      labels.map((l, i) => `<text dy="${n(LABEL_SIZE * 0.35)}"><textPath href="#rn${i}" startOffset="50%" text-anchor="middle">${esc(l.name)}</textPath></text>`).join("")));
  }
  o.push(close);
  o.push(frameAndHeader(c, t["roads.kicker"], t["roads.title"]));

  const items: any[] = [];
  const km = (L: number) => `${lang === "vi" ? (L / 1000).toFixed(2).replace(".", ",") : (L / 1000).toFixed(2)} km`;
  const lenOf = (pred: (k: number) => boolean) => rs.filter((f: any) => pred(lv(f))).reduce((a: number, f: any) => a + lengthInDisc(f.geometry, c.f), 0);
  o.push(answer(c, [{ v: km(lenOf((k) => k <= 2)), k: t.ans.main_km, color: colour(1) }, { v: km(lenOf((k) => k === 5)), k: t.ans.alley_km }]));
  for (const k of [1, 2, 3, 4, 5]) {
    const list = rs.filter((f: any) => lv(f) === k);
    if (!list.length) continue;
    const L = list.reduce((a: number, f: any) => a + lengthInDisc(f.geometry, c.f), 0);
    items.push({ id: `road${k}`, fill: colour(k), line: { w: WIDTH[k - 1], dash: k === 5 ? "3 2.5" : undefined }, label: t.road_lv[k - 1],
      sub: `${lang === "vi" ? String((L / 1000).toFixed(2)).replace(".", ",") : (L / 1000).toFixed(2)} km · ${int(list.length, lang)}`, n: list.length });
  }
  o.push(legend(c, t["roads.legend"], items, [t["roads.note"]]));
  o.push(footer(c, t["roads.conf"]));
  o.push("</svg>");
  return o.join("\n") + "\n";
}

/** One label per street name: join the name's segments into the longest chain, keep the run inside 0.88 R,
 *  orient it left → right, place if long enough for the text and not too close to a placed label. */
function nameLabels(c: Ctx, rs: any[]): { name: string; pts: Pt[] }[] {
  const { v, R } = c;
  const byName = new Map<string, Pt[][]>();
  for (const f of rs) {
    const lines: Pt[][] = f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates;
    const lst = byName.get(f.name) ?? [];
    lst.push(...lines.map((l) => l.map((p) => [p[0], p[1]] as Pt)));
    byName.set(f.name, lst);
  }
  const key = (p: Pt) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  const len = (l: Pt[]) => l.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
  const cands: { name: string; pts: Pt[]; L: number; level: number }[] = [];
  const levelOf = new Map<string, number>();
  for (const f of rs) levelOf.set(f.name, Math.min(levelOf.get(f.name) ?? 9, f.level ?? 5));
  for (const [name, segs] of [...byName].sort(([a], [b]) => (a < b ? -1 : 1))) {
    // greedy chain from the longest segment, extending at both ends with segments that share an end point
    const left = segs.map((s) => s).sort((a, b) => len(b) - len(a));
    let chain = left.shift()!;
    for (let grown = true; grown; ) {
      grown = false;
      for (let i = 0; i < left.length; i++) {
        const sg = left[i], a = key(sg[0]), b = key(sg[sg.length - 1]), h = key(chain[0]), e = key(chain[chain.length - 1]);
        let next: Pt[] | null = null;
        if (a === e) next = [...chain, ...sg.slice(1)];
        else if (b === e) next = [...chain, ...[...sg].reverse().slice(1)];
        else if (b === h) next = [...sg, ...chain.slice(1)];
        else if (a === h) next = [...[...sg].reverse(), ...chain.slice(1)];
        if (next) { chain = next; left.splice(i, 1); grown = true; break; }
      }
    }
    // longest run of vertices inside 0.88 R
    let best: Pt[] = [], cur: Pt[] = [];
    for (const p of chain) {
      if (insideK(c.f, p[0], p[1], 0.88)) cur.push(p);
      else { if (len(cur) > len(best)) best = cur; cur = []; }
    }
    if (len(cur) > len(best)) best = cur;
    if (best.length < 2) continue;
    cands.push({ name, pts: best, L: len(best), level: levelOf.get(name)! });
  }
  cands.sort((a, b) => a.level - b.level || b.L - a.L || (a.name < b.name ? -1 : 1));
  const placed: { name: string; pts: Pt[]; mid: Pt }[] = [];
  for (const cd of cands) {
    if (placed.length >= MAX_NAMES) break;
    let px: Pt[] = cd.pts.map((p) => [v.ox + p[0] * v.k, v.oy - p[1] * v.k]);
    if (px[0][0] > px[px.length - 1][0]) px = px.reverse();
    const need = cd.name.length * LABEL_SIZE * 0.56 + 16;
    if (cd.L * v.k < need) continue;
    const mid = along(px, len(px) / 2);
    if (placed.some((p) => Math.hypot(p.mid[0] - mid[0], p.mid[1] - mid[1]) < MIN_GAP)) continue;
    if (frameDist(c.f, mid[0] - v.ox, mid[1] - v.oy) > c.hp - 20) continue;
    placed.push({ name: cd.name, pts: px, mid });
  }
  return placed.map(({ name, pts }) => ({ name, pts }));
}

function along(l: Pt[], d: number): Pt {
  for (let i = 1; i < l.length; i++) {
    const s = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]);
    if (d <= s) return [l[i - 1][0] + ((l[i][0] - l[i - 1][0]) * d) / s, l[i - 1][1] + ((l[i][1] - l[i - 1][1]) * d) / s];
    d -= s;
  }
  return l[l.length - 1];
}
