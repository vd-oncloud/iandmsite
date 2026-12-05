// Exploded diagram, 3D (B10 session 6): the layers stacked as plates under a parallel (axonometric) camera, three.js 0.170.
// Built the way the Proposal 3D view is (app/proposal/scene3d.ts): same prism / geometry helpers, Lambert + hemisphere +
// one sun with soft shadows, drawn on demand. Plates are the tile's own map as a texture (unlit: colours as on the sheet);
// prisms are lit; a shadow-only film over a plate catches the shadows of its buildings.
// World axes as the Proposal view: x = east, y = up, z = −north (metres). The view is fitted to the stack after every change.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { prism, geomOf } from "../proposal/scene3d.ts";
import { DPAL, plateSvg, rimXZ, TILE, TILE_SQ, type Box, type LayerData, type Style } from "./layers.ts";

const rad = Math.PI / 180;
export const VIEWS = { sw: { az: 215, el: 26 }, se: { az: 145, el: 26 } } as const;

async function texture(L: LayerData, px: number, B: Box): Promise<THREE.Texture> {
  const u = URL.createObjectURL(new Blob([plateSvg(L, px, B)], { type: "image/svg+xml" }));
  try {
    const im = new Image(); im.src = u; await im.decode();
    const cv = document.createElement("canvas"); cv.width = cv.height = px;
    cv.getContext("2d")!.drawImage(im, 0, 0, px, px);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  } finally { URL.revokeObjectURL(u); }
}

export class Exploded {
  r: THREE.WebGLRenderer; cam: THREE.OrthographicCamera; ctl: OrbitControls;
  az = VIEWS.sw.az; el = VIEWS.sw.el;
  gap = 400; layers: LayerData[] = []; R: number; sq: boolean;
  /** canvas area inside the host where the stack is fitted: [left, top, right, bottom] px */
  box: [number, number, number, number] = [0, 0, 0, 0];
  onView: (user: boolean) => void = () => {};
  ready = 0; lastMs = 0;
  private sc = new THREE.Scene(); private stack = new THREE.Group();
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight;
  private raf = 0; private ro: ResizeObserver; private tex = new Map<string, THREE.Texture>(); private gen = 0;
  private user = false;

  constructor(private host: HTMLElement, site: any, private style: Style) {
    this.R = site.frame.radius_m; this.sq = site.frame.shape === "square";
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.r.domElement.className = "dg-3d";
    host.append(this.r.domElement);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -20000, 20000);
    this.ctl = new OrbitControls(this.cam, this.r.domElement);
    Object.assign(this.ctl, { enableZoom: false, enablePan: false, minPolarAngle: 20 * rad, maxPolarAngle: 84 * rad });
    this.ctl.addEventListener("start", () => (this.user = true));
    this.ctl.addEventListener("change", () => this.changed());
    this.ctl.addEventListener("end", () => (this.user = false));
    // light as the Proposal view, tuned so a roof facing up shows its tile colour (hemisphere + sun ≈ π)
    this.hemi = new THREE.HemisphereLight(0xffffff, DPAL[style].hemi, 1.55);
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.25);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(4096, 4096); this.sun.shadow.bias = -0.0006;
    this.sc.add(this.hemi, this.sun, this.sun.target, this.stack);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.resize();
  }
  dispose() {
    cancelAnimationFrame(this.raf); this.ro.disconnect(); this.ctl.dispose(); this.clear();
    this.tex.forEach((t) => t.dispose());
    this.r.dispose(); this.r.forceContextLoss?.(); this.r.domElement.remove();
  }
  private clear() {
    this.stack.traverse((o: any) => { o.geometry?.dispose?.(); if (o.material && !o.material.map) o.material.dispose?.(); });
    this.stack.clear();
  }
  /** World height of plate i (0 = bottom). */
  y(i: number) { return i * this.gap; }

  /** Rebuild the stack: layers bottom → top. Resolves when every plate texture is on (checks wait for it). */
  async set(layers: LayerData[], gap: number, style: Style) {
    const g = ++this.gen;
    this.layers = layers; this.gap = gap;
    if (style !== this.style) { this.style = style; this.hemi.groundColor.set(DPAL[style].hemi); this.tex.forEach((t) => t.dispose()); this.tex.clear(); }
    const px = layers.length > 6 ? 1536 : 2048;
    const need = layers.map((L) => `${L.key}|${L.frag.length}|${L.plate}|${px}`);
    const got = await Promise.all(layers.map(async (L, i) => this.tex.get(need[i]) ?? texture(L, px, this.sq ? TILE_SQ : TILE).then((t) => (this.tex.set(need[i], t), t))));
    if (g !== this.gen) return;
    for (const [k, t] of [...this.tex]) if (!need.includes(k)) (t.dispose(), this.tex.delete(k));
    this.clear();
    const R = this.R, ring = DPAL[style].ring;
    const rim = rimXZ(R, this.sq), circle = [...rim, rim[0]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    // plate shape: disc or square, both with UVs 0…1 over the map square (u east, v north) like the texture
    const disc = () => (this.sq ? new THREE.PlaneGeometry(2 * R, 2 * R) : new THREE.CircleGeometry(R, 160)).rotateX(-Math.PI / 2);
    layers.forEach((L, i) => {
      const y = this.y(i), grp = new THREE.Group();
      grp.position.y = y; grp.userData.key = L.key;
      const plate = new THREE.Mesh(disc(), new THREE.MeshBasicMaterial({ map: got[i], side: THREE.DoubleSide }));
      grp.add(plate);
      grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(circle.map((p) => p.clone().setY(0.4))), new THREE.LineBasicMaterial({ color: ring })));
      if (L.prisms.length) {
        const P: number[] = [], N: number[] = [], I: number[] = [], C: number[] = [];
        const col = new THREE.Color();
        for (const b of L.prisms) {
          const v0 = P.length;
          for (const poly of b.polys) prism(poly, b.h, 0.3, P, N, I);
          col.set(b.color);
          for (let v = v0; v < P.length; v += 3) C.push(col.r, col.g, col.b);
        }
        const geo = geomOf(P, N, I);
        geo.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
        const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
        m.castShadow = true; grp.add(m);
        const film = new THREE.Mesh(disc(), new THREE.ShadowMaterial({ opacity: style === "dark" ? 0.45 : 0.22 }));
        film.position.y = 0.2; film.receiveShadow = true; grp.add(film);
      }
      if (L.pin) {
        const pin = new THREE.Mesh(new THREE.ConeGeometry(9, 30, 20), new THREE.MeshLambertMaterial({ color: L.pin }));
        pin.rotation.x = Math.PI; pin.position.y = 15; grp.add(pin);
      }
      this.stack.add(grp);
    });
    // sun from the north-west, high: shadows fall to the south-east, toward the default (south-west) viewer's right
    const top = this.y(layers.length - 1), mid = top / 2, d = new THREE.Vector3(-0.55, 0.75, -0.45).normalize();
    this.sun.position.set(d.x * 4000, mid + d.y * 4000, d.z * 4000); this.sun.target.position.set(0, mid, 0);
    const s = R + top * 0.7 + 200;
    Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 100, far: 9000 });
    this.sun.shadow.camera.updateProjectionMatrix(); this.r.shadowMap.needsUpdate = true;
    this.setView(this.az, this.el);
    this.ready++;
  }
  setView(az: number, el: number) {
    this.az = az; this.el = el;
    const mid = this.y(this.layers.length - 1) / 2, d = 5000;
    this.ctl.target.set(0, mid, 0);
    this.cam.position.set(Math.sin(az * rad) * Math.cos(el * rad) * d, mid + Math.sin(el * rad) * d, -Math.cos(az * rad) * Math.cos(el * rad) * d);
    this.ctl.update();
    this.changed(false);
  }
  private changed(fromCtl = true) {
    const o = this.cam.position.clone().sub(this.ctl.target);
    this.el = Math.asin(o.y / o.length()) / rad;
    this.az = (Math.atan2(o.x, -o.z) / rad + 360) % 360;
    this.fit();
    this.onView(fromCtl && this.user);
    this.req();
  }
  /** Fit the stack (plate rims + the tallest prisms) into the box, keeping the camera direction. */
  fit() {
    const W = this.host.clientWidth, H = this.host.clientHeight;
    if (!W || !H) return;
    this.cam.updateMatrixWorld();
    const inv = this.cam.matrixWorldInverse, v = new THREE.Vector3();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const add = (x: number, y: number, z: number) => { v.set(x, y, z).applyMatrix4(inv); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); };
    this.layers.forEach((L, i) => {
      const y = this.y(i), hm = L.prisms.reduce((a, p) => Math.max(a, p.h), 0) * 0.6;
      for (const [x, z] of rimXZ(this.R, this.sq, 48)) { add(x, y, z); if (hm) add(x * 0.7, y + hm, z * 0.7); }
    });
    if (!isFinite(x0)) return;
    const [bl, bt, br, bb] = this.box, bw = Math.max(50, W - bl - br), bh = Math.max(50, H - bt - bb);
    const s = Math.max((x1 - x0) / bw, (y1 - y0) / bh) * 1.04; // metres per px
    const cx = (x0 + x1) / 2 - ((bl - br) / 2) * s, cy = (y0 + y1) / 2 + ((bt - bb) / 2) * s;
    Object.assign(this.cam, { left: cx - (W / 2) * s, right: cx + (W / 2) * s, top: cy + (H / 2) * s, bottom: cy - (H / 2) * s });
    this.cam.updateProjectionMatrix();
  }
  /** World → host px, as an affine map (parallel projection): [a, b, c, d, e, f, g, h] with sx = a x + b y + c z + d, sy = e x + f y + g z + h. */
  affine(): number[] {
    this.cam.updateMatrixWorld();
    const m = new THREE.Matrix4().multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse).elements;
    const W = this.host.clientWidth, H = this.host.clientHeight;
    // NDC x = m0 x + m4 y + m8 z + m12 (column-major); px = (ndc + 1) / 2 W; py = (1 − ndc_y) / 2 H
    return [m[0] * W / 2, m[4] * W / 2, m[8] * W / 2, (m[12] + 1) * W / 2, -m[1] * H / 2, -m[5] * H / 2, -m[9] * H / 2, (1 - m[13]) * H / 2];
  }
  /** Direction the camera looks along (world). */
  fwd(): [number, number, number] { const d = new THREE.Vector3(); this.cam.getWorldDirection(d); return [d.x, d.y, d.z]; }
  sunDir(): [number, number, number] { const d = this.sun.position.clone().sub(this.sun.target.position).normalize(); return [d.x, d.y, d.z]; }
  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.r.setSize(w, h, false); this.r.domElement.style.width = "100%"; this.r.domElement.style.height = "100%";
    this.fit(); this.onView(false); this.render();
  }
  relayout() { this.resize(); }
  req() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.render(); }); }
  render() { const t = performance.now(); this.r.render(this.sc, this.cam); this.lastMs = performance.now() - t; }
}
