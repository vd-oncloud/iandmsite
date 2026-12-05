// Exploded diagram screen (B10 session 6, mock 6d / 6e / 6f): the diagram as content (solid, theme colours) between the
// sidebar and a full-height glass panel. Panel: template · Active layers (drag to reorder, untick to remove) · Available
// layers (tick to add on top) · Layout (layer spacing, view, labels and legend) · Add to set / Export image.
// Layers come from the core tiles (layers.ts), the 3D stack from scene.ts (three.js, loaded with this screen), the SVG from
// export.ts. Words: app/ui/chu.ts, block "Diagram".
import { DEFAULT_KEYS, EXTRA_KEYS, DPAL, layerData, layerName, type Host, type LayerData, type Pt, type Style, type Lang } from "./layers.ts";
import { diagramSvg, diagramPng, type ExportIn, type LabelBox } from "./export.ts";
import type { Exploded } from "./scene.ts";
import { dw, df } from "../ui/chu.ts";
import type { TileId, Params } from "../core/index.ts";
import "./diagram.css";

export type DgHost = {
  site: any; style: () => Style; lang: () => Lang; params: (id: TileId) => Params; proposal: () => any | null;
  siteName: () => string; save: (data: BlobPart, type: string, file: string) => void; say: (msg: string, err?: boolean) => void;
  inSet: () => boolean; toggleSet: () => void;
};
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const rad = Math.PI / 180;
const FONT = "'Segoe UI Variable Text', 'Segoe UI', 'IBM Plex Sans', Arial, sans-serif", MONO = "'IBM Plex Mono', Consolas, monospace";
type View = "sw" | "se" | "orbit";

export class DiagramView {
  /** active layers, top → bottom (as the panel lists them) */
  keys = [...DEFAULT_KEYS];
  /** every layer the panel knows: defaults, the seven offered, then sheets added with "Thêm lớp" */
  catalog = [...DEFAULT_KEYS, ...EXTRA_KEYS];
  bldMode: "height" | "buildings" = "height";
  view: View = "sw"; gapPct: number | null = null; labels = true;
  s3: Exploded | null = null; data: LayerData[] = []; ready = 0; buildMs = 0;
  private cache = new Map<string, LayerData>(); private lbl: LabelBox[] = []; private guides: [Pt, Pt][] = []; private dragK: string | null = null;
  constructor(private root: HTMLElement, public h: DgHost) {
    root.innerHTML = `
      <div class="dg-art" id="dg-art"><div class="dg-cv" id="dg-cv"></div><svg class="dg-ov" id="dg-ov"></svg>
        <div class="dg-ttl"><b id="dg-t"></b><small id="dg-s"></small></div><div class="dg-lbl" id="dg-lbl"></div>
        <div class="dg-empty" id="dg-empty" hidden><b></b><small></small></div></div>
      <aside class="glass dg-pan" id="dg-pan"></aside>`;
    this.drawPanel();
    document.addEventListener("click", () => { const m = this.root.querySelector<HTMLElement>("#dg-menu"); if (m) m.hidden = true; });
    import("./scene.ts").then(({ Exploded }) => {
      if (!this.root.isConnected) return;
      this.s3 = new Exploded(this.$("dg-cv"), h.site, h.style());
      this.s3.onView = (user) => { if (user && this.view !== "orbit") { this.view = "orbit"; this.drawPanel(); } this.overlay(); };
      this.layout(); this.rebuild();
    }).catch((e) => { console.error(e); h.say(df("err_3d", this.en, { e: e?.message ?? e }), true); });
  }
  private $<E extends HTMLElement = HTMLElement>(id: string) { return this.root.querySelector(`#${id}`) as E; }
  get en() { return this.h.lang() === "en"; }
  private w(k: string) { return dw(k, this.en); }
  dispose() { this.s3?.dispose(); this.s3 = null; this.root.innerHTML = ""; }
  has(key: string) { return this.keys.includes(key); }
  /** "Thêm lớp" on a 2D sheet: the sheet joins the diagram on top. */
  add(key: string) {
    if (!this.catalog.includes(key)) this.catalog.push(key);
    if (!this.keys.includes(key)) this.keys.unshift(key);
    this.drawPanel(); this.rebuild();
    return this.keys.length;
  }
  setStyle() { this.drawPanel(); this.rebuild(); }
  setLang() { this.drawPanel(); this.rebuild(); }
  /** the proposal was locked / edited elsewhere: refresh its layer and the template list */
  proposalChanged() { this.cache.forEach((_, k) => k.startsWith("proposal|") && this.cache.delete(k)); if (!this.h.proposal()) this.keys = this.keys.filter((k) => k !== "proposal"); this.drawPanel(); this.rebuild(); }
  relayout() { this.layout(); this.s3?.relayout(); }

  // ---------- layers ----------
  private host(): Host { return { site: this.h.site, style: this.h.style(), lang: this.h.lang(), params: this.h.params, proposal: this.h.proposal }; }
  private layer(key: string): LayerData {
    const ck = `${key}|${this.h.style()}|${this.h.lang()}|${key === "bld" ? this.bldMode : ""}|${JSON.stringify(key === "proposal" ? this.h.proposal() : this.h.params(key as TileId) ?? {})}`;
    let d = this.cache.get(ck);
    if (!d) this.cache.set(ck, (d = layerData(key, this.host(), this.bldMode)));
    return d;
  }
  /** spacing: no two plates overlap on screen (ellipse height 2R sin el + a margin); more than 4 layers close up to the
   *  height 4 would take, never under half. The slider scales the no-overlap spacing 30…150 %. */
  gap(): number {
    const R = this.h.site.frame.radius_m, el = 26 * rad, g0 = (2 * R * Math.sin(el) + 0.15 * R) / Math.cos(el), n = this.keys.length;
    if (this.gapPct != null) return Math.round((g0 * this.gapPct) / 100);
    return Math.round(n > 4 ? Math.max(0.5 * g0, (3 * g0) / (n - 1)) : g0);
  }
  async rebuild() {
    const t0 = performance.now();
    this.data = this.keys.map((k) => this.layer(k)).reverse(); // bottom → top
    this.$("dg-empty").hidden = this.keys.length > 0;
    if (!this.keys.length) { this.$("dg-empty").querySelector("b")!.textContent = this.w("empty"); this.$("dg-empty").querySelector("small")!.textContent = this.w("empty_s"); }
    this.paintArt();
    if (!this.s3) return;
    await this.s3.set(this.data, this.gap(), this.h.style());
    if (this.view !== "orbit") this.s3.setView(this.view === "se" ? 145 : 215, 26);
    this.buildMs = Math.round(performance.now() - t0);
    this.ready++;
  }

  // ---------- art: title, canvas box, labels ----------
  private paintArt() {
    const art = this.$("dg-art"), pal = DPAL[this.h.style()];
    art.style.setProperty("--a-bg", pal.bg); art.style.setProperty("--a-ink", pal.ink); art.style.setProperty("--a-mut", pal.mut); art.style.setProperty("--a-lead", pal.lead);
    const R = this.h.site.frame.radius_m, site = this.h.siteName();
    this.$("dg-t").textContent = df(this.keys.includes("proposal") ? "art_tp" : "art_t", this.en, { site });
    this.$("dg-s").textContent = df(this.view === "sw" ? "art_sw" : this.view === "se" ? "art_se" : "art_free", this.en, { r: R });
    this.layout();
  }
  private layout() {
    if (!this.s3) return;
    const W = this.$("dg-art").clientWidth, col = this.labels && this.keys.length ? Math.min(360, Math.max(260, W * 0.36)) : 24;
    this.s3.box = [24, 96, col + (this.labels ? 16 : 0), 24];
    this.s3.fit(); this.s3.req(); this.overlay();
  }
  labelX() { return this.$("dg-art").clientWidth - (Math.min(360, Math.max(260, this.$("dg-art").clientWidth * 0.36)) - 24); }
  /** leader anchors (right rim of each plate), guides (left / right rim, top plate → bottom plate), label column */
  private overlay() {
    const s3 = this.s3, art = this.$("dg-art");
    if (!s3) return;
    const A = s3.affine(), R = s3.R, n = this.data.length, P = (x: number, y: number, z: number): Pt => [A[0] * x + A[1] * y + A[2] * z + A[3], A[4] * x + A[5] * y + A[6] * z + A[7]];
    const rim = (y: number) => { let lo: Pt = [Infinity, 0], hi: Pt = [-Infinity, 0]; for (let k = 0; k < 180; k++) { const a = (k / 180) * 2 * Math.PI, p = P(Math.cos(a) * R, y, Math.sin(a) * R); if (p[0] < lo[0]) lo = p; if (p[0] > hi[0]) hi = p; } return [lo, hi]; };
    this.guides = [];
    if (n > 1) { const [tl, tr] = rim(s3.y(n - 1)), [bl, br] = rim(0); this.guides = [[tl, bl], [tr, br]]; }
    const ov = this.$("dg-ov"), H = art.clientHeight, X = this.labelX(), en = this.en;
    art.style.setProperty("--lgw", `${Math.max(160, art.clientWidth - X - 24)}px`);
    let svg = this.guides.map(([a, b]) => `<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" class="gd"/>`).join("");
    this.lbl = [];
    if (this.labels) {
      // top → bottom, at least 56 px apart, inside the art
      let last = -Infinity;
      for (let i = n - 1; i >= 0; i--) {
        const L = this.data[i], [, hi] = rim(s3.y(i)), y = Math.min(H - 40, Math.max(hi[1], last + 56, 120));
        last = y;
        this.lbl.push({ key: L.key, num: String(i + 1).padStart(2, "0"), name: L.name, y, ax: hi[0], ay: hi[1], legend: L.legend, ramp: L.ramp });
      }
      for (const b of this.lbl) svg += `<path d="M${b.ax + 6} ${b.ay}H${b.ay === b.y ? X - 12 : X - 40}${b.ay === b.y ? "" : `L${X - 12} ${b.y}`}" class="ld"/><circle cx="${b.ax + 3}" cy="${b.ay}" r="3" class="dt"/>`;
    }
    ov.innerHTML = svg;
    this.$("dg-lbl").innerHTML = this.lbl.map((b) => `<div class="lb" style="left:${X}px;top:${b.y}px" data-k="${esc(b.key)}"><b>${b.num}</b>${esc(b.name)}<div class="lg">${
      b.ramp ? b.legend.map((it) => `<i style="background:${it.fill}"></i>`).join("") + `<span>${esc(b.ramp)}</span>`
      : b.legend.map((it) => `<u>${it.pin ? `<em style="color:${it.fill}">▼</em>` : it.line ? `<i class="ln" style="background:${it.fill};height:${Math.max(1, Math.min(4, it.line.w))}px"></i>` : `<i style="background:${it.fill}"></i>`}<span>${esc(it.label)}</span></u>`).join("")}</div></div>`).join("");
    void en;
  }

  // ---------- panel ----------
  drawPanel() {
    const w = (k: string) => this.w(k), en = this.en, locked = !!this.h.proposal();
    const avail = this.catalog.filter((k) => !this.keys.includes(k));
    const n = this.keys.length;
    const act = this.keys.map((k, i) => `<li class="ly" draggable="true" data-k="${esc(k)}" tabindex="0" title="${w("handle")}">` +
      `<button class="ck on" data-rm="${esc(k)}" aria-label="${w("remove")}">✓</button><b class="n">${String(n - i).padStart(2, "0")}</b><span class="nm">${esc(layerName(k, this.h.lang()))}</span>` +
      (k === "bld" ? `<select class="sel" id="dg-bm" aria-label="${w("by_height")}"><option value="height"${this.bldMode === "height" ? " selected" : ""}>${w("by_height")}</option><option value="buildings"${this.bldMode === "buildings" ? " selected" : ""}>${w("one_col")}</option></select>` : "") + `</li>`).join("");
    const av = avail.map((k) => {
      const off = k === "proposal" && !locked;
      return `<li class="ly off"><button class="ck" data-add="${esc(k)}"${off ? " disabled" : ""}><span class="nm">${esc(layerName(k, this.h.lang()))}</span>${off ? `<span class="sel">${w("need_lock")}</span>` : ""}</button></li>`;
    }).join("");
    const gp = this.gapPct;
    this.$("dg-pan").innerHTML = `<div class="dg-sc"><div class="lab">${w("sec")}</div><h1>${w("title")}</h1>
      <label class="dg-dd"><span>${w("tpl")}</span><select id="dg-tpl"><option value="ex">${w("tpl_ex")}</option><option value="pro"${locked ? "" : " disabled"}${this.keys.includes("proposal") ? " selected" : ""}>${w("tpl_pro")}${locked ? "" : ` · ${w("need_lock")}`}</option></select></label>
      <div class="st"><div class="lab2"><span>${w("active")}</span><i>${w("drag")}</i></div><ol class="lys" id="dg-act">${act}</ol></div>
      <div class="st"><div class="lab2"><span>${w("avail")}</span></div><ul class="lys" id="dg-av">${av}</ul></div>
      <div class="st"><div class="lab2"><span>${w("layout")}</span></div>
        <div class="r2"><span>${w("spacing")}</span><span class="gp"><input type="range" id="dg-gap" min="30" max="150" step="5" value="${gp ?? 100}" aria-label="${w("spacing")}"><button class="tag${gp == null ? " on" : ""}" id="dg-auto">${gp == null ? w("auto") : df("gap_m", en, { v: this.gap() })}</button></span></div>
        <div class="r2"><span>${w("view")}</span><span class="sg">${(["sw", "se", "orbit"] as View[]).map((v) => `<button data-v="${v}" class="${v === this.view ? "on" : ""}">${w(v)}</button>`).join("")}</span></div>
        <button class="r2 sw-row" id="dg-lg"><span>${w("legend")}</span><span class="sw${this.labels ? " on" : ""}"></span></button></div></div>
      <div class="dg-bt"><button id="dg-set" class="${this.h.inSet() ? "on" : ""}">${this.h.inSet() ? "✓ " + w("in_set") : w("add_set")}</button><button class="p" id="dg-x" aria-haspopup="menu">${w("export_img")}</button>
        <div class="dg-menu" id="dg-menu" role="menu" hidden><button data-x="svg" role="menuitem"><b>${w("svg")}</b><small>${w("svg_s")}</small></button><button data-x="png" role="menuitem"><b>${w("png")}</b><small>${w("png_s")}</small></button></div></div>`;
    this.wire();
  }
  private wire() {
    const pan = this.$("dg-pan");
    pan.querySelectorAll<HTMLButtonElement>("[data-rm]").forEach((b) => b.addEventListener("click", () => this.setKeys(this.keys.filter((k) => k !== b.dataset.rm))));
    pan.querySelectorAll<HTMLButtonElement>("[data-add]").forEach((b) => b.addEventListener("click", () => this.setKeys([b.dataset.add!, ...this.keys])));
    this.$<HTMLSelectElement>("dg-bm")?.addEventListener("change", (e) => { this.bldMode = (e.target as HTMLSelectElement).value as any; this.rebuild(); });
    this.$<HTMLSelectElement>("dg-tpl").addEventListener("change", (e) => {
      const v = (e.target as HTMLSelectElement).value;
      this.setKeys(v === "pro" ? ["proposal", ...DEFAULT_KEYS] : [...DEFAULT_KEYS]);
    });
    const gap = this.$<HTMLInputElement>("dg-gap");
    gap.addEventListener("input", () => { this.gapPct = +gap.value; this.$("dg-auto").textContent = df("gap_m", this.en, { v: this.gap() }); this.$("dg-auto").classList.remove("on"); });
    gap.addEventListener("change", () => this.rebuild());
    this.$("dg-auto").addEventListener("click", () => { this.gapPct = null; this.drawPanel(); this.rebuild(); });
    pan.querySelectorAll<HTMLButtonElement>("[data-v]").forEach((b) => b.addEventListener("click", () => {
      this.view = b.dataset.v as View; this.drawPanel(); this.paintArt();
      if (this.view !== "orbit") this.s3?.setView(this.view === "se" ? 145 : 215, 26);
    }));
    this.$("dg-lg").addEventListener("click", () => { this.labels = !this.labels; this.drawPanel(); this.layout(); this.overlay(); });
    this.$("dg-set").addEventListener("click", () => { this.h.toggleSet(); this.drawPanel(); });
    const menu = this.$("dg-menu");
    this.$("dg-x").addEventListener("click", (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; });
    menu.querySelectorAll<HTMLButtonElement>("[data-x]").forEach((b) => b.addEventListener("click", () => { menu.hidden = true; this.download(b.dataset.x as "svg" | "png"); }));
    // drag to reorder (HTML5 drag and drop) · keyboard: Alt + ↑ / ↓ on a focused row
    const list = this.$("dg-act");
    list.querySelectorAll<HTMLLIElement>("li").forEach((li) => {
      li.addEventListener("dragstart", (e) => { this.dragK = li.dataset.k!; li.classList.add("drag"); e.dataTransfer?.setData("text/plain", li.dataset.k!); });
      li.addEventListener("dragend", () => { li.classList.remove("drag"); this.dragK = null; });
      li.addEventListener("dragover", (e) => { e.preventDefault(); const b = li.getBoundingClientRect(); li.classList.toggle("ins-b", e.clientY > b.top + b.height / 2); li.classList.toggle("ins-t", e.clientY <= b.top + b.height / 2); });
      li.addEventListener("dragleave", () => li.classList.remove("ins-t", "ins-b"));
      li.addEventListener("drop", (e) => {
        e.preventDefault();
        const from = this.dragK ?? e.dataTransfer?.getData("text/plain"), to = li.dataset.k!;
        const after = li.classList.contains("ins-b");
        li.classList.remove("ins-t", "ins-b");
        if (from && from !== to) this.move(from, to, after);
      });
      li.addEventListener("keydown", (e) => {
        if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
        e.preventDefault();
        const i = this.keys.indexOf(li.dataset.k!), j = i + (e.key === "ArrowUp" ? -1 : 1);
        if (j < 0 || j >= this.keys.length) return;
        const k = [...this.keys]; [k[i], k[j]] = [k[j], k[i]];
        this.setKeys(k);
        this.$("dg-act").querySelector<HTMLElement>(`[data-k="${li.dataset.k}"]`)?.focus();
      });
    });
  }
  /** move layer `from` next to `to` (before it, or after it when `after`) — order top → bottom */
  move(from: string, to: string, after = false) {
    const k = this.keys.filter((x) => x !== from);
    const i = k.indexOf(to);
    if (i < 0) return;
    k.splice(i + (after ? 1 : 0), 0, from);
    this.setKeys(k);
  }
  setKeys(k: string[]) { this.keys = k; this.drawPanel(); this.rebuild(); }

  // ---------- export ----------
  exportIn(): ExportIn {
    const s3 = this.s3!, art = this.$("dg-art");
    return {
      W: art.clientWidth, H: art.clientHeight, ox: 0, oy: 0, A: s3.affine(), fwd: s3.fwd(), sun: s3.sunDir(), layers: this.data, gap: s3.gap, R: s3.R,
      style: this.h.style(), font: FONT, mono: MONO, title: this.$("dg-t").textContent ?? "", sub: this.$("dg-s").textContent ?? "",
      labels: this.labels ? this.lbl : null, labelX: this.labelX(), guides: this.guides, groupName: { labels: this.w("labels_g"), guides: this.w("guides_g") },
    };
  }
  svg(): string { return diagramSvg(this.exportIn()); }
  fname(ext: string) { return `${this.h.site.id}__diagram__${this.h.style()}__${this.h.lang()}.${ext}`; }
  async png(): Promise<Uint8Array> { const o = this.exportIn(); return diagramPng(diagramSvg(o), o.W, o.H, 2); }
  async download(f: "svg" | "png") {
    try {
      const t = performance.now(), data = f === "svg" ? this.svg() : await this.png();
      this.h.save(data as BlobPart, f === "svg" ? "image/svg+xml" : "image/png", this.fname(f));
      const kb = Math.round((typeof data === "string" ? new TextEncoder().encode(data).length : data.length) / 1024);
      this.h.say(df("saved", this.en, { f: this.fname(f), n: this.data.length, kb, ms: Math.round(performance.now() - t) }));
    } catch (e: any) { console.error(e); this.h.say(df("err", this.en, { e: e?.message ?? e }), true); }
  }
}
