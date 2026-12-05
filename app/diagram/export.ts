// Exploded diagram → SVG vector (B10 session 6). The axonometric view is a parallel projection, so a flat plate maps to the
// page by one affine transform: each tile fragment is baked through it (path / circle / rect / line / use → path data in
// page pixels), no <image>, no transform left for an importer to get wrong. Prisms are drawn face by face, far to near
// (painter's order), lit as the 3D view (hemisphere + sun). One top-level <g id> per layer (Illustrator / Rhino see the
// layer names), then the guides and the labels. The PNG is this SVG drawn at 2×.
import { DPAL, TILE, TILE_SQ, type Box, type LayerData, type Pt, type Style } from "./layers.ts";

export type LabelBox = { key: string; num: string; name: string; y: number; ax: number; ay: number; legend: LayerData["legend"]; ramp?: string };
export type ExportIn = {
  W: number; H: number; ox: number; oy: number; A: number[]; fwd: [number, number, number]; sun: [number, number, number];
  layers: LayerData[]; gap: number; R: number; sq?: boolean; style: Style; font: string; mono: string;
  title: string; sub: string; labels: LabelBox[] | null; labelX: number; guides: [Pt, Pt][]; groupName: { labels: string; guides: string };
};

const f1 = (x: number) => { const s = String(Math.round(x * 10) / 10); return s === "-0" ? "0" : s; };
const xesc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").toLowerCase();
/** XML id of a layer group: L04_cong_trinh (a name cannot start with a digit). */
export const groupId = (num: string, name: string) => `L${num}_${fold(name)}`;

type Aff = (u: number, v: number) => Pt;
/** Affine map of tile pixels on plate height y → page px. */
function plateMap(A: number[], ox: number, oy: number, R: number, y: number, B: Box): { T: Aff; s: number } {
  const k = B.r / R;
  const W = (x: number, z: number): Pt => [A[0] * x + A[1] * y + A[2] * z + A[3] + ox, A[4] * x + A[5] * y + A[6] * z + A[7] + oy];
  const T: Aff = (u, v) => W((u - B.cx) / k, (v - B.cy) / k); // tile v down = south = +z
  const o = T(0, 0), a = T(1, 0), b = T(0, 1);
  const s = Math.sqrt(Math.abs((a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])));
  return { T, s };
}
const P = (p: Pt) => `${f1(p[0])},${f1(p[1])}`;

/** SVG path data (M L H V Z, absolute or relative) → absolute rings of points. */
function rings(d: string): { pts: Pt[]; closed: boolean }[] {
  const out: { pts: Pt[]; closed: boolean }[] = [];
  const tok = d.match(/[MLHVZmlhvz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let cmd = "", x = 0, y = 0, cur: { pts: Pt[]; closed: boolean } | null = null, i = 0;
  const num = () => parseFloat(tok[i++]);
  while (i < tok.length) {
    if (/[A-Za-z]/.test(tok[i])) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    if (C === "Z") { if (cur) { cur.closed = true; x = cur.pts[0][0]; y = cur.pts[0][1]; } cur = null; continue; }
    if (C === "M") { const a = num(), b = num(); x = rel ? x + a : a; y = rel ? y + b : b; cur = { pts: [[x, y]], closed: false }; out.push(cur); cmd = rel ? "l" : "L"; continue; }
    if (!cur) { cur = { pts: [[x, y]], closed: false }; out.push(cur); }
    if (C === "L") { const a = num(), b = num(); x = rel ? x + a : a; y = rel ? y + b : b; }
    else if (C === "H") { const a = num(); x = rel ? x + a : a; }
    else if (C === "V") { const b = num(); y = rel ? y + b : b; }
    else { i++; continue; }
    cur.pts.push([x, y]);
  }
  return out;
}
/** Square (half side r around cx, cy) in tile px → page path (a parallelogram under the affine map). */
const squareD = (T: Aff, cx: number, cy: number, r: number) => `M${[T(cx + r, cy - r), T(cx - r, cy - r), T(cx - r, cy + r), T(cx + r, cy + r)].map(P).join("L")}Z`;
/** Circle (cx, cy, r) in tile px → page path: 4 cubic arcs, exact under an affine map. */
function circleD(T: Aff, cx: number, cy: number, r: number): string {
  const k = 0.5522847498 * r, q: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  let d = `M${P(T(cx + r, cy))}`;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = q[i], [bx, by] = q[(i + 1) % 4];
    d += `C${P(T(cx + ax * r + bx * k, cy + ay * r + by * k))} ${P(T(cx + bx * r + ax * k, cy + by * r + ay * k))} ${P(T(cx + bx * r, cy + by * r))}`;
  }
  return d + "Z";
}
const SIZE_ATTR = new Set(["stroke-width"]);
const DROP = new Set(["d", "cx", "cy", "r", "x", "y", "width", "height", "x1", "x2", "y1", "y2", "points", "href", "clip-path", "transform", "data-id", "data-n", "data-tier"]);
function attrs(e: Element, s: number, extra = ""): string {
  let a = "";
  for (const at of [...e.attributes]) {
    if (DROP.has(at.name) || at.name.startsWith("xmlns")) continue;
    let v = at.value;
    if (SIZE_ATTR.has(at.name)) v = f1(+v * s);
    if (at.name === "stroke-dasharray") v = v.split(/[ ,]+/).map((x) => f1(+x * s)).join(" ");
    a += ` ${at.name}="${xesc(v)}"`;
  }
  return a + extra;
}
/** Bake one element (and its children) through T. */
function bake(e: Element, T: Aff, s: number, byId: Map<string, Element>): string {
  const t = e.tagName;
  if (t === "g") return `<g${attrs(e, s)}>${[...e.children].map((c) => bake(c, T, s, byId)).join("")}</g>`;
  if (t === "path") {
    const d = rings(e.getAttribute("d") ?? "").map((r) => "M" + r.pts.map((p) => P(T(p[0], p[1]))).join("L") + (r.closed ? "Z" : "")).join("");
    return d ? `<path d="${d}"${attrs(e, s)}/>` : "";
  }
  if (t === "circle") return `<path d="${circleD(T, +e.getAttribute("cx")!, +e.getAttribute("cy")!, +e.getAttribute("r")!)}"${attrs(e, s)}/>`;
  if (t === "rect") {
    const x = +(e.getAttribute("x") ?? 0), y = +(e.getAttribute("y") ?? 0), w = +(e.getAttribute("width") ?? 0), h = +(e.getAttribute("height") ?? 0);
    return `<path d="M${[[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => P(T(a, b))).join("L")}Z"${attrs(e, s)}/>`;
  }
  if (t === "line") return `<path d="M${P(T(+e.getAttribute("x1")!, +e.getAttribute("y1")!))}L${P(T(+e.getAttribute("x2")!, +e.getAttribute("y2")!))}"${attrs(e, s)}/>`;
  if (t === "polygon" || t === "polyline") {
    const n = (e.getAttribute("points") ?? "").trim().split(/[ ,]+/).map(Number), pts: Pt[] = [];
    for (let i = 0; i + 1 < n.length; i += 2) pts.push(T(n[i], n[i + 1]));
    return `<path d="M${pts.map(P).join("L")}${t === "polygon" ? "Z" : ""}"${attrs(e, s)}/>`;
  }
  if (t === "use") {
    const ref = byId.get((e.getAttribute("href") ?? e.getAttribute("xlink:href") ?? "").slice(1));
    return ref ? `<g${attrs(e, s)}>${bake(ref, T, s, byId).replace(/ id="[^"]+"/, "")}</g>` : "";
  }
  return "";
}

// light as the 3D view: hemisphere (sky white, ground tint) + sun; Lambert, colours in linear light
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const srgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16), ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return "#" + ch.map((c) => Math.round(Math.min(1, Math.max(0, srgb(lin(c / 255) * f))) * 255).toString(16).padStart(2, "0")).join("");
}
function light(style: Style, sun: [number, number, number]) {
  const g = DPAL[style].hemi, gl = (lin(((g >> 16) & 255) / 255) + lin(((g >> 8) & 255) / 255) + lin((g & 255) / 255)) / 3;
  return (n: [number, number, number]) => {
    const up = (1 + n[1]) / 2, hemi = 1.55 * (up + (1 - up) * gl), dir = 2.25 * Math.max(0, n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2]);
    return (hemi + dir) / Math.PI;
  };
}

/** top-level groups marked as layers the way Inkscape writes them (Inkscape, Affinity and some importers read them as layers) */
const LAYER = "inkscape:groupmode";
export function diagramSvg(o: ExportIn): string {
  const pal = DPAL[o.style], L = light(o.style, o.sun);
  const Wp = (x: number, y: number, z: number): Pt => [o.A[0] * x + o.A[1] * y + o.A[2] * z + o.A[3] + o.ox, o.A[4] * x + o.A[5] * y + o.A[6] * z + o.A[7] + o.oy];
  const defs: string[] = [], body: string[] = [], B = o.sq ? TILE_SQ : TILE;
  o.layers.forEach((Ld, i) => {
    const y = i * o.gap, { T, s } = plateMap(o.A, o.ox, o.oy, o.R, y, B), num = String(i + 1).padStart(2, "0");
    const disc = (B.sq ? squareD : circleD)(T, B.cx, B.cy, B.r);
    defs.push(Ld.defs, `<clipPath id="clip-${Ld.key}"><path d="${disc}"/></clipPath>`);
    const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg"><defs>${Ld.defs}</defs><g>${Ld.frag}</g></svg>`, "image/svg+xml");
    const byId = new Map([...doc.querySelectorAll("[id]")].map((e) => [e.id, e] as [string, Element]));
    const content = [...doc.documentElement.lastElementChild!.children].map((e) => bake(e, T, s, byId)).join("");
    const g = [`<path d="${disc}" fill="${Ld.plate}" data-part="plate"/>`];
    if (content) g.push(`<g clip-path="url(#clip-${Ld.key})" data-part="map">${content}</g>`);
    g.push(`<path d="${disc}" fill="none" stroke="${pal.ring}" stroke-width="1" data-part="ring"/>`);
    if (Ld.prisms.length) {
      // painter's order: far buildings first; faces turned away from the viewer are not drawn
      const f = o.fwd, depth = (b: LayerData["prisms"][number]) => {
        const r = b.polys[0][0]; let cx = 0, cz = 0; for (const p of r) (cx += p[0]), (cz -= p[1]); cx /= r.length; cz /= r.length;
        return f[0] * cx + f[1] * (y + b.h / 2) + f[2] * cz;
      };
      const faces: string[] = [];
      for (const b of [...Ld.prisms].sort((a, c) => depth(c) - depth(a))) {
        const top = y + 0.3 + b.h, bot = y + 0.3;
        for (const poly of b.polys) for (const ring of poly) {
          const r = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
          let a2 = 0; for (let k = 0; k < r.length; k++) { const p = r[k], q = r[(k + 1) % r.length]; a2 += p[0] * q[1] - q[0] * p[1]; }
          for (let k = 0; k < r.length; k++) {
            const p = r[k], q = r[(k + 1) % r.length];
            let nx = q[1] - p[1], nn = -(q[0] - p[0]); if (a2 < 0) (nx = -nx), (nn = -nn); // outward, in (east, north)
            const l = Math.hypot(nx, nn) || 1, n: [number, number, number] = [nx / l, 0, -nn / l];
            if (n[0] * f[0] + n[2] * f[2] >= 0) continue;
            const pts = [Wp(p[0], bot, -p[1]), Wp(q[0], bot, -q[1]), Wp(q[0], top, -q[1]), Wp(p[0], top, -p[1])];
            faces.push(`<path d="M${pts.map(P).join("L")}Z" fill="${shade(b.color, L(n))}"/>`);
          }
        }
        const roof = b.polys.map((poly) => poly.map((ring) => "M" + ring.map((p) => P(Wp(p[0], top, -p[1]))).join("L") + "Z").join("")).join("");
        faces.push(`<path d="${roof}" fill="${shade(b.color, L([0, 1, 0]))}" fill-rule="evenodd" data-id="${xesc(b.id)}"/>`);
      }
      g.push(`<g data-part="prisms" data-n="${Ld.prisms.length}">${faces.join("")}</g>`);
    }
    if (Ld.pin) {
      const a = Wp(0, y + 30, 0), b = Wp(0, y, 0), w = 9 * plateMap(o.A, o.ox, o.oy, o.R, y, B).s * (B.r / o.R);
      g.push(`<path d="M${f1(a[0] - w)},${f1(a[1])}L${f1(a[0] + w)},${f1(a[1])}L${P(b)}Z" fill="${Ld.pin}" data-part="pin"/>`);
    }
    body.push(`<g id="${groupId(num, Ld.name)}" ${LAYER}="layer" inkscape:label="${xesc(`${num} ${Ld.name}`)}" data-name="${xesc(Ld.name)}" data-layer="${xesc(Ld.key)}">${g.join("")}</g>`);
  });
  const dash = `stroke="${pal.lead}" stroke-width="1" stroke-dasharray="6 5" fill="none"`;
  body.push(`<g id="guides" ${LAYER}="layer" inkscape:label="${xesc(o.groupName.guides)}" data-name="${xesc(o.groupName.guides)}">${o.guides.map(([a, b]) => `<path d="M${P(a)}L${P(b)}" ${dash}/>`).join("")}</g>`);
  const t: string[] = [
    `<text x="40" y="52" font-family="${xesc(o.font)}" font-size="17" font-weight="700" fill="${pal.ink}">${xesc(o.title)}</text>`,
    `<text x="40" y="72" font-family="${xesc(o.font)}" font-size="12.5" fill="${pal.mut}">${xesc(o.sub)}</text>`,
  ];
  for (const lb of o.labels ?? []) {
    t.push(`<path d="M${f1(lb.ax + 6)},${f1(lb.ay)}H${f1(o.labelX - 12)}" stroke="${pal.lead}" stroke-dasharray="2 3" fill="none"/><circle cx="${f1(lb.ax + 3)}" cy="${f1(lb.ay)}" r="3" fill="${pal.lead}"/>`);
    t.push(`<text x="${f1(o.labelX)}" y="${f1(lb.y + 5)}" font-family="${xesc(o.font)}" font-size="14" fill="${pal.ink}"><tspan font-family="${xesc(o.mono)}" font-size="12" font-weight="700" fill="${pal.mut}">${lb.num}</tspan>  ${xesc(lb.name)}</text>`);
    let x = o.labelX, ly = lb.y + 24;
    if (lb.ramp) {
      for (const it of lb.legend) { t.push(`<rect x="${f1(x)}" y="${f1(ly - 4)}" width="16" height="8" rx="2" fill="${it.fill}"/>`); x += 20; }
      t.push(`<text x="${f1(x + 4)}" y="${f1(ly + 4)}" font-family="${xesc(o.font)}" font-size="12" fill="${pal.mut}">${xesc(lb.ramp)}</text>`);
    } else for (const it of lb.legend) {
      if (x + 20 + it.label.length * 6.4 > o.W - 16) { x = o.labelX; ly += 20; }
      t.push(it.pin ? `<path d="M${f1(x + 2)},${f1(ly - 4)}H${f1(x + 12)}L${f1(x + 7)},${f1(ly + 5)}Z" fill="${it.fill}"/>`
        : it.line ? `<path d="M${f1(x)},${f1(ly)}H${f1(x + 16)}" stroke="${it.fill}" stroke-width="${Math.max(1, Math.min(4, it.line.w))}"${it.line.dash ? ` stroke-dasharray="${it.line.dash}"` : ""}/>`
        : `<rect x="${f1(x)}" y="${f1(ly - 4)}" width="16" height="8" rx="2" fill="${it.fill}"/>`);
      t.push(`<text x="${f1(x + 20)}" y="${f1(ly + 4)}" font-family="${xesc(o.font)}" font-size="12" fill="${pal.mut}">${xesc(it.label)}</text>`);
      x += 20 + it.label.length * 6.4 + 14;
    }
  }
  body.push(`<g id="labels" ${LAYER}="layer" inkscape:label="${xesc(o.groupName.labels)}" data-name="${xesc(o.groupName.labels)}">${t.join("")}</g>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${o.W}" height="${o.H}" viewBox="0 0 ${o.W} ${o.H}" data-kind="iandm-diagram" data-layers="${o.layers.length}">\n` +
    `<rect id="page" width="${o.W}" height="${o.H}" fill="${pal.bg}"/>\n<defs>${defs.join("")}</defs>\n${body.join("\n")}\n</svg>\n`;
}

/** The same drawing as PNG at `k`×. */
export async function diagramPng(svg: string, W: number, H: number, k = 2): Promise<Uint8Array> {
  const u = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const im = new Image(); im.src = u; await im.decode();
    const cv = document.createElement("canvas"); cv.width = W * k; cv.height = H * k;
    cv.getContext("2d")!.drawImage(im, 0, 0, cv.width, cv.height);
    const blob: Blob = await new Promise((r) => cv.toBlob((b) => r(b!), "image/png"));
    return new Uint8Array(await blob.arrayBuffer());
  } finally { URL.revokeObjectURL(u); }
}
