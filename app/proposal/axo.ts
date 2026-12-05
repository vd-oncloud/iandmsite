// 3D view of the Proposal (Q29: look only, edit in 2D) — grey prisms in a parallel projection, turned by dragging.
// Masses + existing buildings near them (those hidden by the boundary left out). Painter's order by depth, walls facing
// the viewer only, flat shading by wall direction. Plain SVG, no library.
import { hiddenIds, massRing } from "../core/proposal.ts";

type Pt = [number, number];
const ringsOf = (g: any): Pt[][] => (g?.type === "Polygon" ? g.coordinates : g?.type === "MultiPolygon" ? g.coordinates.flat() : []);
const rad = Math.PI / 180;
const NEAR_M = 110;

export class Axo {
  az = 225; el = 32;
  private svg: SVGSVGElement; private drag: { x: number; y: number; az: number; el: number } | null = null;
  constructor(private host: HTMLElement, private site: any, private get: () => any, private dark = () => false) {
    this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.svg.setAttribute("class", "pe-axo");
    host.append(this.svg);
    this.svg.addEventListener("pointerdown", (e) => { this.svg.setPointerCapture(e.pointerId); this.drag = { x: e.clientX, y: e.clientY, az: this.az, el: this.el }; });
    this.svg.addEventListener("pointermove", (e) => {
      if (!this.drag) return;
      this.az = (this.drag.az - (e.clientX - this.drag.x) * 0.6 + 720) % 360;
      this.el = Math.max(12, Math.min(70, this.drag.el + (e.clientY - this.drag.y) * 0.3));
      this.draw();
    });
    this.svg.addEventListener("pointerup", () => (this.drag = null));
  }
  draw() {
    const p = this.get(), W = this.host.clientWidth || 300, H = this.host.clientHeight || 210, fh = p.floor_height_m;
    const masses = p.masses.map((m: any) => ({ r: massRing(m), h: m.height_m ?? m.floors * fh, m: true }));
    const pts: Pt[] = [...masses.flatMap((x: any) => x.r), ...(p.boundary?.coordinates[0] ?? [])];
    if (!pts.length) { this.svg.innerHTML = `<rect width="${W}" height="${H}" class="ax-bg"/><text x="${W / 2}" y="${H / 2}" text-anchor="middle" class="ax-t">Chưa có khối</text>`; return; }
    const C: Pt = [pts.reduce((a, q) => a + q[0], 0) / pts.length, pts.reduce((a, q) => a + q[1], 0) / pts.length];
    const hid = new Set(hiddenIds(this.site, p));
    const near = this.site.buildings.filter((b: any) => b.height_m > 0 && !hid.has(b.id)).flatMap((b: any) => {
      const r = ringsOf(b.footprint)[0];
      if (!r) return [];
      const c = r[0];
      return Math.hypot(c[0] - C[0], c[1] - C[1]) < NEAR_M ? [{ r, h: b.height_m, m: false }] : [];
    });
    const all = [...near, ...masses];
    const az = this.az * rad, ca = Math.cos(az), sa = Math.sin(az), se = Math.sin(this.el * rad), ce = Math.cos(this.el * rad);
    const maxH = Math.max(...all.map((x: any) => x.h), 10);
    const s = Math.min(W / (2 * NEAR_M * 1.05), H / (NEAR_M * se * 1.6 + maxH * ce));
    const pr = (q: Pt, z: number): string => {
      const x = q[0] - C[0], y = q[1] - C[1], u = x * ca - y * sa, v = x * sa + y * ca;
      return `${(W / 2 + u * s).toFixed(1)},${(H * 0.62 + v * s * se - z * s * ce).toFixed(1)}`;
    };
    const depth = (o: any) => { let d = -Infinity; for (const q of o.r) d = Math.max(d, (q[0] - C[0]) * sa + (q[1] - C[1]) * ca); return d; };
    all.sort((a: any, b: any) => depth(a) - depth(b));
    const dk = this.dark();
    const tone = (m: boolean, lit: number) => {
      const base = m ? (dk ? 150 : 205) : (dk ? 95 : 196);
      const v = Math.round(base * (0.72 + 0.28 * lit));
      return `rgb(${v},${v - (m ? 2 : 3)},${v - (m ? 6 : 9)})`;
    };
    let o = "";
    for (const b of all) {
      const r: Pt[] = b.r[0][0] === b.r[b.r.length - 1][0] && b.r[0][1] === b.r[b.r.length - 1][1] ? b.r.slice(0, -1) : b.r;
      let sg = 0; for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length]; sg += a[0] * c[1] - c[0] * a[1]; }
      const ccw = sg > 0;
      const st = b.m ? `stroke="${dk ? "#d8d6d0" : "#5f5b54"}" stroke-width=".8"` : `stroke="${dk ? "#2a2a2c" : "#9d988f"}" stroke-width=".4"`;
      for (let i = 0; i < r.length; i++) {
        const a = r[i], c = r[(i + 1) % r.length];
        let nx = c[1] - a[1], ny = -(c[0] - a[0]);
        if (!ccw) (nx = -nx), (ny = -ny);
        const L = Math.hypot(nx, ny) || 1;
        if ((nx * sa + ny * ca) / L <= 0) continue; // faces away
        const lit = Math.max(0, (nx * -0.55 + ny * 0.83) / L); // light from the north-west-ish, fixed to the world
        o += `<path d="M${pr(a, 0)}L${pr(c, 0)}L${pr(c, b.h)}L${pr(a, b.h)}Z" fill="${tone(b.m, lit * 0.8)}" ${st}/>`;
      }
      o += `<path d="M${r.map((q) => pr(q, b.h)).join("L")}Z" fill="${tone(b.m, 1)}" ${st}/>`;
    }
    const B = p.boundary?.coordinates[0];
    const ranh = B ? `<path d="M${B.map((q: Pt) => pr(q, 0)).join("L")}Z" fill="none" stroke="${dk ? "#ff6a3d" : "#e0522c"}" stroke-width="1.2" stroke-dasharray="5 3"/>` : "";
    this.svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    this.svg.innerHTML = `<rect width="${W}" height="${H}" class="ax-bg"/>${ranh}${o}`;
  }
}
