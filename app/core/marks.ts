// Proposal marks on every tile in Proposal mode (every tile shows the U-labelled masses): boundary (dashed),
// mass outlines in the accent colour, a "U" tag on each mass and a header line (masses, hidden buildings).
import { W, text, type Ctx } from "./chrome.ts";
import { T } from "./i18n.ts";
import { int, n, pathD, tag } from "./svg.ts";

type Pt = [number, number];
export function proposalMarks(c: Ctx): string {
  const P = c.site.proposal;
  if (!P) return "";
  const { v } = c, col = c.s.color, t = T[c.lang] as any;
  const X = (p: Pt) => v.ox + p[0] * v.k, Y = (p: Pt) => v.oy - p[1] * v.k;
  const o: string[] = [];
  if (P.boundary) o.push(tag("path", { id: "proposal-boundary", d: pathD(P.boundary, v), fill: "none", stroke: col.accent, "stroke-width": 1.6, "stroke-dasharray": "7 4" }));
  for (const m of P.stats.masses) {
    o.push(tag("path", { "data-mass": m.id, d: pathD({ type: "Polygon", coordinates: [m.ring] }, v), fill: "none", stroke: col.accent, "stroke-width": 2.2, "stroke-linejoin": "round" }));
  }
  // one U tag per mass at the ring's centroid (vertex mean), dark box + page-colour letter
  const tags = P.stats.masses.map((m: any) => {
    const r = m.ring.slice(0, -1), cx = r.reduce((a: number, p: Pt) => a + X(p), 0) / r.length, cy = r.reduce((a: number, p: Pt) => a + Y(p), 0) / r.length;
    return tag("g", { "data-u": m.id },
      tag("rect", { x: n(cx - 7), y: n(cy - 8), width: 14, height: 16, rx: 2, fill: col.text }) +
      tag("text", { x: n(cx), y: n(cy + 4.5), "text-anchor": "middle", "font-family": c.s.font.mono, "font-size": 11, "font-weight": 600, fill: col.bg }, "U"));
  }).join("");
  const note = t["prop.note"].replace("{m}", int(P.stats.masses.length, c.lang)).replace("{h}", int(P.hidden.length, c.lang));
  return tag("g", { id: "proposal", "data-proposal": P.id, "data-masses": P.stats.masses.length, "data-hidden": P.hidden.length },
    tag("g", { "clip-path": "url(#frame)" }, o.join("") + tags) + text(c, W - 70, 114, note, { mono: true, size: 12, anchor: "end" }).replace(/fill="[^"]*"/, `fill="${col.accent}"`));
}
