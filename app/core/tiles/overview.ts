// Tile "Site overview" (B6, new) — the site in six numbers + its plan.
// Existing site: buildings in the frame, site coverage, tallest (A/B), green & water, roads, share of confidence C.
// Proposal mode: boundary area, floor area (each floor once), FAR, coverage, tallest mass, mean sun hours on the open
// ground within RING_M m around the boundary (with the existing value) — every number confidence U.
import { T } from "../i18n.ts";
import { answer, footer, frameAndHeader, MAP_BOTTOM, page, text, type Ctx } from "../chrome.ts";
import { framed, heightConfidence, lengthInDisc, unionAreaInDisc } from "../parts.ts";
import { int, pathD, pct, tag, touchesDisc } from "../svg.ts";
import { SUN_DATES, type SunDate } from "../m7/sun.ts";
import { RING_M, sunAround } from "../proposal.ts";
import { dec } from "./walking.ts";
import { frameArea, frameDist, inside, insideK, touchesFrame } from "../frame.ts";

export function overview(c: Ctx): string {
  const { s, lang, R, v } = c, col = s.color, t = T[lang] as any, ov = t.ov;
  const P = c.site.proposal;
  const inb = framed(c, true);
  const md: SunDate = SUN_DATES.includes(c.p.date as SunDate) ? (c.p.date as SunDate) : "12-21";
  const [open, close] = page(c, "overview");
  const o = [open];
  const mine = inb.filter((b: any) => !b.proposal), mass = inb.filter((b: any) => b.proposal);
  o.push(tag("path", { id: "ov-bld", d: mine.map((b: any) => pathD(b.footprint, v)).join(""), fill: P ? col.context : col.tier[2], "fill-rule": "evenodd", "data-n": mine.length }));
  if (P?.hidden_buildings?.length) o.push(tag("path", { id: "ov-hidden", d: P.hidden_buildings.map((b: any) => pathD(b.footprint, v)).join(""), fill: "none", stroke: col.text_muted, "stroke-width": 0.8, "stroke-dasharray": "2 2" }));
  if (mass.length) o.push(tag("g", { id: "ov-mass", fill: col.accent, "data-n": mass.length }, mass.map((b: any) => tag("path", { d: pathD(b.footprint, v), "data-id": b.id })).join("")));
  o.push(close);
  o.push(frameAndHeader(c, t["overview.kicker"], t[P ? "overview.title_p" : "overview.title"]));
  const { cells, notes, ans } = overviewCells(c, inb, md);
  o.push(answer(c, ans));
  // six numbers in a 3 × 2 grid where the other tiles put their legend
  const lx = 330, ly = MAP_BOTTOM + 34, cw = 200;
  const g = [text(c, lx, ly, t[P ? "overview.legend_p" : "overview.legend"], { size: 11, muted: true })];
  cells.forEach((it, i) => {
    const x = lx + (i % 3) * cw, y = ly + 34 + Math.floor(i / 3) * 62;
    g.push(tag("g", { "data-cell": it.id, "data-v": it.v },
      tag("text", { x, y, "font-family": c.s.font.mono, "font-size": 22, "font-weight": 500, fill: P && i === 0 ? col.text : col.text }, it.v) +
      text(c, x, y + 18, it.k, { size: 11, muted: true }) + (it.sub ? text(c, x, y + 32, it.sub, { size: 10.5, mono: true, muted: true }) : "")));
  });
  notes.forEach((nt, i) => g.push(text(c, 70, 136 + i * 15, nt, { size: 12, muted: true })));
  o.push(tag("g", { id: "legend" }, g.join("")));
  o.push(footer(c, heightConfidence(c, t.confidence, t.with_height)));
  o.push("</svg>");
  return o.join("\n") + "\n";
}
/** One overview cell: the formatted value the tile prints (v, k, sub) + the raw number (n) the MCP describe_site returns. */
export type OvCell = { id: string; v: string; k: string; sub?: string; n: number | null; unit: "count" | "ratio" | "m" | "m2" | "km" | "h" | ""; before?: number | null };
/** The six numbers of the overview tile (existing site or proposal) — shared by the tile and MCP describe_site so both
 *  always say the same thing (check A2 of B7). Adds the sources it reads to c.used (tile footer). */
export function overviewCells(c: Ctx, inb = framed(c, true), md: SunDate = SUN_DATES.includes(c.p.date as SunDate) ? (c.p.date as SunDate) : "12-21") {
  const { s, lang, R } = c, col = s.color, t = T[lang] as any, ov = t.ov;
  const P = c.site.proposal;
  const disc = frameArea(c.f);
  let cells: OvCell[], notes: string[], ans: { v: string; k: string; color?: string }[];
  if (P) {
    const st = P.stats, b = st.boundary_m2, sa = sunAround(c.site.__base, c.site, md);
    const dd = t.sun_date[SUN_DATES.indexOf(md)].split(" ").slice(0, lang === "vi" ? 1 : 2).join(" ");
    cells = [
      { id: "ranh", n: b, unit: "m2", v: b ? int(Math.round(b), lang) : "—", k: ov.ranh },
      { id: "gfa", n: st.gfa_m2, unit: "m2", v: int(Math.round(st.gfa_m2), lang), k: ov.gfa, sub: Math.round(st.gfa_sum_m2) !== Math.round(st.gfa_m2) ? ov.gfa_sum.replace("{v}", int(Math.round(st.gfa_sum_m2), lang)) : undefined },
      { id: "far", n: st.far, unit: "", v: st.far != null ? dec(st.far, 2, lang) : "—", k: ov.far },
      { id: "cover", n: st.coverage, unit: "ratio", v: st.coverage != null ? pct(st.footprint_m2, b, lang) : "—", k: ov.cover_p },
      { id: "tallest", n: st.max_h, unit: "m", v: `${dec(st.max_h, 1, lang)} m`, k: ov.tallest_p },
      { id: "sun", n: sa ? sa.after : null, before: sa ? sa.before : null, unit: "h", v: sa ? `${dec(sa.after, 1, lang)} h` : "—", k: ov.sun_p.replace("{d}", dd).replace("{r}", int(RING_M, lang)), sub: sa ? ov.sun_was.replace("{v}", `${dec(sa.before, 1, lang)} h`) : undefined },
    ];
    notes = [ov.masses.replace("{m}", int(st.masses.length, lang)).replace("{h}", dec(st.max_h, 1, lang)).replace("{n}", int(P.hidden.length, lang))];
    if (!b) notes.push(ov.no_ranh);
    ans = b ? [{ v: dec(st.far, 2, lang), k: ov.far, color: col.accent }, { v: pct(st.footprint_m2, b, lang), k: ov.cover_p }]
      : [{ v: int(Math.round(st.gfa_m2), lang), k: ov.gfa, color: col.accent }];
  } else {
    const built = unionAreaInDisc(inb.map((b: any) => b.footprint), c.f);
    const trusted = inb.filter((b: any) => b.height_m != null && b.confidence !== "C");
    const tallest = trusted.reduce((a: number, b: any) => Math.max(a, b.height_m), 0);
    const gw = [...c.site.green, ...c.site.water].filter((f: any) => touchesFrame(f.geometry, c.f));
    gw.forEach((f: any) => c.used.add(f.source));
    const green = unionAreaInDisc(gw.map((f: any) => f.geometry), c.f);
    const roads = c.site.roads.filter((f: any) => touchesFrame(f.geometry, c.f));
    roads.forEach((f: any) => c.used.add(f.source));
    const km = roads.reduce((a: number, f: any) => a + lengthInDisc(f.geometry, c.f), 0) / 1000;
    const nC = inb.filter((b: any) => b.confidence === "C").length;
    cells = [
      { id: "bld", n: inb.length, unit: "count", v: int(inb.length, lang), k: ov.bld },
      { id: "cover", n: built / disc, unit: "ratio", v: pct(built, disc, lang), k: ov.cover },
      { id: "tallest", n: trusted.length ? tallest : null, unit: "m", v: trusted.length ? `${int(Math.round(tallest), lang)} m` : "—", k: ov.tallest },
      { id: "green", n: green / disc, unit: "ratio", v: pct(green, disc, lang), k: ov.green },
      { id: "roads", n: km, unit: "km", v: `${dec(km, 2, lang)} km`, k: ov.roads },
      { id: "conf-c", n: inb.length ? nC / inb.length : null, unit: "ratio", v: pct(nC, inb.length, lang), k: ov.conf_c },
    ];
    notes = [];
    ans = [{ v: int(inb.length, lang), k: ov.bld, color: col.tier[3] }, { v: pct(built, disc, lang), k: ov.cover }];
  }
  return { cells, notes, ans, proposal: !!P };
}
