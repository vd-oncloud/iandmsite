// Proposal mode of the app (B6): Phác (sketch on a simple base, no calculation) → Chốt khối (4 reaction tiles + the map
// with shadows at one clock time) → So sánh (only what differs).
// The editor (editor.ts) owns the plan; this file owns the steps bar, the right column and the Chốt flow.
import proj4 from "proj4";
import { renderTile, applyProposal, proposalStats, sunAt, shadowDiff, sunAround, TILE_INFO, type TileId, type Params } from "../core/index.ts";
import { T as TXT } from "../core/i18n.ts";
import { tileNumbers, QUESTION } from "../sheet-info.ts";
import { Editor, newProposal, type Tool } from "./editor.ts";
import { Axo } from "./axo.ts";
import "./proposal.css";

type Pt = [number, number];
type Style = "paper" | "dark";
type Lang = "vi" | "en";
export const PRO_TILES: TileId[] = ["overview", "height", "sun", "density"];
const DATES: [string, string][] = [["03-21", "21/3"], ["06-21", "21/6"], ["09-23", "23/9"], ["12-21", "21/12"]];
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const f0 = (x: number) => Math.round(x).toLocaleString("vi-VN");
const f1 = (x: number, d = 1) => x.toLocaleString("vi-VN", { minimumFractionDigits: d, maximumFractionDigits: d });
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

export type ProHost = {
  site: any; style: () => Style; lang: () => Lang;
  save: (data: BlobPart, type: string, file: string) => void;
  say: (msg: string, err?: boolean) => void;
  big: (svg: string, side: string) => void;
  make3dm: (p: any) => Promise<Uint8Array>;
  link: (p: any) => Promise<string>;
};

export class ProposalView {
  ed: Editor; axo: Axo; p: any;
  step: "phac" | "chot" = "phac"; cmp = false; date = "12-21"; hour = 15; cur: TileId = "overview";
  /** results of the last Chốt (cleared on any edit) */
  res: null | { key: string; ms: Record<string, number>; total: number; sa: { before: number; after: number } | null; stats: any; applied: any } = null;
  private svgs = new Map<string, string>(); private thumbs = new Map<string, string>();
  private diffT = 0; private diff: null | { added_m2: number; lost_m2: number; ms: number } = null;
  constructor(private root: HTMLElement, private h: ProHost, p?: any) {
    this.p = p ?? newProposal(h.site);
    root.innerHTML = `
      <div class="pe-steps"><div class="wrap" id="pe-steps"></div></div>
      <div class="wrap pe-body">
        <div class="pe-map" id="pe-map">
          <div class="pe-canvas" id="pe-canvas"></div>
          <div class="pe-tools" id="pe-tools">
            <button data-t="sel" title="Chọn, kéo, co giãn (ô vuông), xoay (nút tròn) · kéo nền để dời bản đồ">Chọn</button>
            <button data-t="ranh" title="Bấm từng đỉnh; bấm lại đỉnh đầu, nhấp đúp hoặc Enter để khép">Ranh</button>
            <button data-t="box" title="Bấm để đặt hộp 30 × 20 m, hoặc kéo để vẽ">Hộp</button>
            <button data-t="poly" title="Bấm từng đỉnh; bấm lại đỉnh đầu, nhấp đúp hoặc Enter để khép">Đa<br>giác</button>
            <button data-t="del" title="Bấm vào khối / ranh để xoá">Xoá</button>
            <hr><button data-a="geojson" class="sm" title="Ranh từ GeoJSON (WGS84, Polygon đầu tiên)">Nạp<br>GeoJSON</button>
            <hr><button data-a="zin" title="Phóng to">+</button><button data-a="zout" title="Thu nhỏ">−</button><button data-a="fit" title="Vừa khung">⤢</button>
          </div>
          <span class="pe-badge" id="pe-badge"></span>
          <div class="pe-pip" id="pe-pip"><span class="t">3D · KÉO ĐỂ XOAY</span></div>
          <div class="pe-leg" id="pe-leg" hidden></div>
          <div class="pe-help" id="pe-help"></div>
          <input type="file" id="pe-file" accept=".geojson,.json,application/geo+json,application/json" hidden>
        </div>
        <div class="pe-col" id="pe-col"></div>
      </div>`;
    this.ed = new Editor(this.$("pe-canvas"), h.site, this.p, { style: h.style(), onChange: (w) => this.onEd(w) });
    this.axo = new Axo(this.$("pe-pip"), h.site, () => this.p, () => this.h.style() === "dark");
    this.$("pe-tools").querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.t) return this.ed.setTool(b.dataset.t as Tool);
      const a = b.dataset.a;
      if (a === "zin") this.ed.zoom(1.4);
      if (a === "zout") this.ed.zoom(1 / 1.4);
      if (a === "fit") this.ed.fit();
      if (a === "geojson") this.$<HTMLInputElement>("pe-file").click();
    }));
    this.$<HTMLInputElement>("pe-file").addEventListener("change", (e) => this.loadGeoJSON((e.target as HTMLInputElement).files?.[0]));
    this.drawAll();
  }
  private $<E extends HTMLElement = HTMLElement>(id: string) { return this.root.querySelector(`#${id}`) as E; }

  // ---------- editor events ----------
  private onEd(w: "geom" | "sel" | "tool" | "view") {
    if (w === "geom") {
      if (this.step !== "phac") return;
      if (this.res) { this.res = null; } // any edit drops the old results (spec: back to Phác, hide results)
      this.updateNums(); this.axo.draw();
      return;
    }
    if (w === "tool") this.drawTools();
    if (w === "sel" || w === "tool") this.drawCol();
  }
  drawAll() { this.drawSteps(); this.drawTools(); this.drawMapChrome(); this.drawCol(); this.axo.draw(); }
  setStyle() { this.ed.setStyle(this.h.style()); this.axo.draw(); if (this.step === "chot") this.drawCol(); }
  setLang() { if (this.step === "chot") this.drawCol(); }

  // ---------- steps bar (+ date / hour / compare once locked) ----------
  private drawSteps() {
    const n = this.step === "phac" ? 1 : this.cmp ? 3 : 2;
    const L = ["Phác khối", "Chốt khối → 4 tấm", "So sánh"];
    let o = L.map((t, i) => `<button class="pe-stp ${i + 1 === n ? "on" : i + 1 < n ? "ok" : ""}" data-s="${i + 1}" ${i > 0 && this.step === "phac" ? "disabled" : ""}><i>${i + 1 < n ? "✓" : i + 1}</i>${t}</button>`).join('<span class="arrow">—</span>');
    if (this.step === "phac") o += `<div class="sp"></div><span class="note">Đang phác: nền đơn giản, chưa tính — kéo / sửa khối phản hồi tức thì</span>`;
    else {
      o += `<div class="sp"></div><div class="pe-time"><span class="mut">Ngày</span><span class="sg" id="pe-date">${DATES.map(([k, l]) => `<button data-d="${k}" class="${k === this.date ? "on" : ""}">${l}</button>`).join("")}</span>
        <span class="mut">Giờ</span><span class="pe-track"><input type="range" id="pe-hour" min="7" max="17" step="1" value="${this.hour}"><span class="tk">${[7, 9, 11, 13, 15, 17].map((x) => `<em style="left:${((x - 7) / 10) * 100}%">${x}</em>`).join("")}</span></span><b class="mono" id="pe-hv">${String(this.hour).padStart(2, "0")}:00</b></div>
        <span class="sg" id="pe-cmp"><button data-c="0" class="${this.cmp ? "" : "on"}">Chồng lên</button><button data-c="1" class="${this.cmp ? "on" : ""}">So sánh</button></span>`;
    }
    const el = this.$("pe-steps");
    el.innerHTML = o;
    el.querySelectorAll<HTMLButtonElement>(".pe-stp").forEach((b) => b.addEventListener("click", () => {
      const s = Number(b.dataset.s);
      if (s === 1) this.back();
      if (s === 2 && this.step === "chot") this.setCmp(false);
      if (s === 3 && this.step === "chot") this.setCmp(true);
    }));
    el.querySelectorAll<HTMLButtonElement>("[data-d]").forEach((b) => b.addEventListener("click", () => this.setDate(b.dataset.d!)));
    el.querySelectorAll<HTMLButtonElement>("[data-c]").forEach((b) => b.addEventListener("click", () => this.setCmp(b.dataset.c === "1")));
    const hr = el.querySelector<HTMLInputElement>("#pe-hour");
    if (hr) {
      hr.addEventListener("input", () => { this.hour = Number(hr.value); this.$("pe-hv").textContent = `${String(this.hour).padStart(2, "0")}:00`; this.applySun(); });
      hr.addEventListener("change", () => this.diffSoon());
    }
  }
  private drawTools() {
    const tl = this.$("pe-tools");
    tl.hidden = this.step !== "phac";
    tl.querySelectorAll<HTMLButtonElement>("[data-t]").forEach((b) => b.classList.toggle("on", b.dataset.t === this.ed.tool));
    const HELP: Record<Tool, string> = {
      sel: "Bấm khối để chọn · kéo để dời · ô vuông ở góc co giãn · nút tròn xoay (Shift: bước 15°) · Delete xoá · kéo nền để dời bản đồ, lăn chuột để phóng",
      ranh: "Bấm từng đỉnh ranh · bấm lại đỉnh đầu, nhấp đúp hoặc Enter để khép · Backspace bỏ đỉnh vừa đặt · Esc huỷ",
      box: "Bấm để đặt hộp 30 × 20 m (theo hướng cạnh dài của ranh) · hoặc kéo để vẽ hộp",
      poly: "Bấm từng đỉnh khối · bấm lại đỉnh đầu, nhấp đúp hoặc Enter để khép · Esc huỷ",
      del: "Bấm vào khối hoặc ranh để xoá",
    };
    const help = this.$("pe-help");
    help.hidden = this.step !== "phac";
    help.textContent = HELP[this.ed.tool];
  }
  private drawMapChrome() {
    const badge = this.$("pe-badge"), leg = this.$("pe-leg");
    this.$("pe-pip").hidden = this.step !== "phac";
    if (this.step === "phac") { badge.textContent = "PHÁC · CHƯA TÍNH"; badge.className = "pe-badge"; leg.hidden = true; return; }
    const s = sunAt(this.h.site, this.date, this.hour * 60), dl = DATES.find((d) => d[0] === this.date)![1];
    badge.className = "pe-badge l";
    badge.textContent = this.cmp ? `SO SÁNH · CHỈ HIỆN PHẦN KHÁC · ${dl} · ${String(this.hour).padStart(2, "0")}:00`
      : s.alt > 0 ? `${dl} · ${String(this.hour).padStart(2, "0")}:00 · mặt trời ${Math.round(s.alt)}° cao, hướng ${Math.round(s.az)}°` : `${dl} · ${String(this.hour).padStart(2, "0")}:00 · mặt trời đã lặn`;
    leg.hidden = false;
    const nh = this.res?.applied?.proposal.hidden.length ?? 0;
    leg.innerHTML = this.cmp
      ? `<span><i style="background:var(--accent);opacity:.85"></i>Bóng mới thêm${this.diff ? ` · ${f0(this.diff.added_m2)} m²` : ""}</span><span><i style="background:var(--lost);opacity:.8"></i>Bóng mất đi (chỗ được nắng thêm)${this.diff ? ` · ${f0(this.diff.lost_m2)} m²` : ""}</span><span><i style="border:1.5px dashed var(--muted)"></i>Nhà hiện trạng bị thay · ${nh}</span><span><i style="border:2px solid var(--accent)"></i>Khối</span>`
      : `<span><i style="background:var(--accent)"></i>Khối đề xuất (mức tin U)</span><span><i class="hatch"></i>Bóng mới của khối (cả trên mái thấp hơn)</span><span><i style="background:#8b857a;opacity:.45"></i>Bóng hiện trạng</span><span><i style="border:1.5px dashed var(--accent)"></i>Ranh</span>`;
  }

  // ---------- right column ----------
  private drawCol() {
    const col = this.$("pe-col");
    if (this.step === "phac") col.innerHTML = this.colPhac();
    else if (this.cmp) col.innerHTML = this.colSo();
    else col.innerHTML = this.colChot();
    this.wireCol(col);
  }
  private massRow(m: any) {
    const fh = this.p.floor_height_m, h = m.height_m ?? m.floors * fh;
    const dims = m.shape === "box" ? `hộp ${f1(m.length_m)} × ${f1(m.width_m)} m` : `đa giác ${m.footprint.coordinates[0].length - 1} đỉnh`;
    const fl = m.floors != null ? `${m.floors} tầng` : `${f1(h)} m`;
    return `<button class="mrow ${m.id === this.ed.sel ? "on" : ""}" data-sel="${m.id}"><span class="sw" style="opacity:${m.id === this.ed.sel ? 1 : 0.55}"></span><b>${esc(m.label ?? m.id)}</b><span class="mut">${dims} · ${fl}</span><span class="sp"></span><span class="mono mut">${f1(h)} m</span></button>`;
  }
  private colPhac() {
    const p = this.p, m = this.ed.mass, fh = p.floor_height_m;
    let prm = "";
    if (m) {
      const isBox = m.shape === "box", h = m.height_m ?? m.floors * fh, byFl = m.floors != null;
      prm = `<div class="prm">
        <div class="w2"><small>Tên</small><input data-f="label" value="${esc(m.label ?? "")}" maxlength="60"></div>
        <div class="w2"><small>Hình</small><span class="sg"><button data-shape="box" class="${isBox ? "on" : ""}">Hộp</button><button data-shape="polygon" class="${isBox ? "" : "on"}">Đa giác</button></span></div>
        ${isBox ? `<div><small>Dài (m)</small><input data-f="length_m" type="number" min="2" max="1000" step="0.5" value="${m.length_m}"></div><div><small>Rộng (m)</small><input data-f="width_m" type="number" min="2" max="1000" step="0.5" value="${m.width_m}"></div>`
          : `<div class="w2"><small>Đỉnh</small><span class="mut">${m.footprint.coordinates[0].length - 1} đỉnh · kéo ô vuông trên mặt bằng</span></div>`}
        <div><small>Xoay (°)</small><input data-f="rotation_deg" type="number" min="-180" max="180" step="1" value="${Math.round(m.rotation_deg * 10) / 10}"></div>
        <div><small>Diện tích</small><b class="mono" data-o="area">—</b></div>
        <div class="w4"><small>Chiều cao</small><span class="sg"><button data-hu="fl" class="${byFl ? "on" : ""}">Tầng</button><button data-hu="m" class="${byFl ? "" : "on"}">m</button></span>
          <input data-f="${byFl ? "floors" : "height_m"}" type="number" min="1" max="${byFl ? 200 : 700}" step="${byFl ? 1 : 0.1}" value="${byFl ? m.floors : h}" class="hin">
          <span class="mut mono" data-o="hconv">${byFl ? `= ${f1(h)} m · ${f1(fh)} m/tầng` : `≈ ${Math.max(1, Math.round(h / fh))} tầng · ${f1(fh)} m/tầng`}</span></div>
        <div class="w4 mut">Vị trí: kéo trên mặt bằng; ô vuông ở góc để co giãn, nút tròn để xoay. <button class="lnk2" data-a="del-m">Xoá khối</button></div></div>`;
    } else if (this.ed.sel === "@ranh" && p.boundary) {
      prm = `<div class="prm"><div class="w4"><small>Ranh</small>${p.boundary.coordinates[0].length - 1} đỉnh · kéo ô vuông để sửa, chấm giữa cạnh để thêm đỉnh, kéo nền ranh để dời. <button class="lnk2" data-a="del-r">Xoá ranh</button></div></div>`;
    }
    const nh = this.hiddenCount();
    return `<h3>Chế độ Đề xuất · bước 1</h3><h2>Phác khối</h2><p class="q">Vẽ ranh, đặt khối, kéo vị trí. Chưa tính bóng hay nắng.</p>
      <div class="box"><div class="ml">${p.masses.map((x: any) => this.massRow(x)).join("") || `<p class="mut" style="margin:2px 0 6px">Chưa có khối. ${p.boundary ? "" : "Vẽ ranh trước (công cụ Ranh) rồi "}đặt hộp hoặc đa giác.</p>`}
        <div class="row"><button class="btn line" data-a="box">+ Hộp</button><button class="btn line" data-a="poly">+ Đa giác</button><button class="btn line" data-a="ranh">${p.boundary ? "Vẽ lại ranh" : "Vẽ ranh"}</button></div></div>${prm}</div>
      <div class="box"><label class="opt"><span>Ẩn nhà hiện trạng trong ranh · <b data-o="nh">${nh} nhà</b> <span class="mut">(vẽ viền chấm)</span></span><input type="checkbox" class="tg" data-a="hide" ${p.hide_existing_inside ? "checked" : ""}></label></div>
      <div class="box"><h3>Sơ bộ · chỉ hình học</h3><div class="kv" data-o="kv"></div><p class="note" data-o="note"></p></div>
      <button class="btn acc go" data-a="lock" ${this.canLock() ? "" : "disabled"}>Chốt khối → tính 4 tấm (Tổng quan · Chiều cao · Giờ nắng · Mật độ)</button>
      <p class="note" data-o="why"></p>
      <div class="row" style="margin-top:10px"><button class="btn line" data-a="save-json">Lưu Proposal (.json)</button><button class="btn line" data-a="load-json">Nạp Proposal</button><button class="btn line" data-a="link">🔗 Chép link</button></div>
      <input type="file" data-a="json-file" accept=".json,application/json" hidden>`;
  }
  private hiddenCount() { return this.ed ? (this.p.boundary && this.p.hide_existing_inside ? applyProposal(this.h.site, { ...this.p, masses: [] }).proposal.hidden.length : 0) : 0; }
  private canLock() { return !!this.p.boundary && this.p.masses.length > 0; }
  /** Live numbers while sketching (geometry only). */
  private updateNums() {
    const col = this.$("pe-col");
    if (this.step !== "phac") return;
    const t0 = performance.now();
    const st = proposalStats(this.p);
    const kv = col.querySelector('[data-o="kv"]');
    if (kv) kv.innerHTML = `<div><b>${st.boundary_m2 != null ? f0(st.boundary_m2) : "—"}</b><span>m² ranh</span></div><div><b>${f0(st.gfa_m2)}</b><span>m² sàn (trừ chồng)</span></div><div><b>${st.far != null ? f1(st.far, 2) : "—"}</b><span>hệ số SDĐ</span></div>`;
    const note = col.querySelector('[data-o="note"]');
    if (note) note.textContent = Math.round(st.gfa_sum_m2) !== Math.round(st.gfa_m2)
      ? `Cộng thẳng ra ${f0(st.gfa_sum_m2)} m²; phần khối chồng nhau chỉ tính một lần mỗi tầng. Mật độ XD ${st.coverage != null ? f1(st.coverage * 100) + " %" : "—"}.`
      : `Mật độ XD ${st.coverage != null ? f1(st.coverage * 100) + " %" : "—"} · cao nhất ${f1(st.max_h)} m.`;
    const nh = col.querySelector('[data-o="nh"]');
    if (nh) nh.textContent = `${this.hiddenCount()} nhà`;
    const m = this.ed.mass;
    if (m) {
      const info = st.masses.find((x) => x.id === m.id);
      const ar = col.querySelector('[data-o="area"]');
      if (ar && info) ar.textContent = `${f0(info.area_m2)} m²`;
      col.querySelectorAll<HTMLInputElement>("input[data-f]").forEach((i) => { if (document.activeElement !== i && i.dataset.f !== "label") i.value = String(i.dataset.f === "rotation_deg" ? Math.round(m.rotation_deg * 10) / 10 : m[i.dataset.f!]); });
      const fh = this.p.floor_height_m, h = m.height_m ?? m.floors * fh, hc = col.querySelector('[data-o="hconv"]');
      if (hc) hc.textContent = m.floors != null ? `= ${f1(h)} m · ${f1(fh)} m/tầng` : `≈ ${Math.max(1, Math.round(h / fh))} tầng · ${f1(fh)} m/tầng`;
    }
    const ml = col.querySelector(".ml");
    if (ml) ml.querySelectorAll<HTMLElement>("[data-sel]").forEach((r) => { const x = this.p.masses.find((q: any) => q.id === r.dataset.sel); if (x) r.outerHTML = this.massRow(x); });
    ml?.querySelectorAll<HTMLElement>("[data-sel]").forEach((r) => (r.onclick = () => this.ed.select(r.dataset.sel!)));
    const lock = col.querySelector<HTMLButtonElement>('[data-a="lock"]');
    if (lock) lock.disabled = !this.canLock();
    const why = col.querySelector('[data-o="why"]');
    if (why) why.textContent = this.canLock() ? "" : !this.p.boundary ? "Cần ranh để tính hệ số SDĐ, mật độ và giờ nắng quanh ranh." : "Đặt ít nhất một khối.";
    this.numsMs = performance.now() - t0;
  }
  numsMs = 0;
  private wireCol(col: HTMLElement) {
    col.querySelectorAll<HTMLElement>("[data-sel]").forEach((r) => (r.onclick = () => this.ed.select(r.dataset.sel!)));
    col.querySelectorAll<HTMLButtonElement>("button[data-a], input[data-a]").forEach((b) => {
      const a = b.dataset.a!;
      if (a === "hide") return b.addEventListener("change", () => { this.p.hide_existing_inside = (b as HTMLInputElement).checked; this.ed.changed(); });
      if (a === "json-file") return b.addEventListener("change", (e) => this.loadJSON((e.target as HTMLInputElement).files?.[0]));
      b.addEventListener("click", () => this.act(a));
    });
    col.querySelectorAll<HTMLButtonElement>("[data-shape]").forEach((b) => b.addEventListener("click", () => { const m = this.ed.mass; if (m) { this.ed.convert(m, b.dataset.shape as any); this.drawCol(); } }));
    col.querySelectorAll<HTMLButtonElement>("[data-hu]").forEach((b) => b.addEventListener("click", () => {
      const m = this.ed.mass, fh = this.p.floor_height_m;
      if (!m) return;
      if (b.dataset.hu === "m" && m.floors != null) { m.height_m = Math.round(m.floors * fh * 10) / 10; delete m.floors; }
      if (b.dataset.hu === "fl" && m.height_m != null) { m.floors = Math.max(1, Math.round(m.height_m / fh)); delete m.height_m; }
      this.ed.changed(); this.drawCol();
    }));
    col.querySelectorAll<HTMLInputElement>("input[data-f]").forEach((i) => i.addEventListener("input", () => {
      const m = this.ed.mass, f = i.dataset.f!;
      if (!m) return;
      if (f === "label") { m.label = i.value.slice(0, 60); this.ed.changed(); return; }
      const v = Number(i.value);
      if (!Number.isFinite(v) || i.value === "") return;
      const lim: Record<string, [number, number]> = { length_m: [0.5, 1000], width_m: [0.5, 1000], rotation_deg: [-360, 360], floors: [1, 200], height_m: [0.5, 700] };
      const [lo, hi] = lim[f];
      m[f] = f === "floors" ? Math.round(Math.min(hi, Math.max(lo, v))) : Math.min(hi, Math.max(lo, v));
      this.ed.changed();
    }));
    if (this.step === "phac") this.updateNums();
    col.querySelectorAll<HTMLElement>("[data-tile]").forEach((t) => t.addEventListener("click", () => { this.cur = t.dataset.tile as TileId; this.drawCol(); }));
  }
  private async act(a: string) {
    const p = this.p;
    if (a === "box") this.ed.setTool("box");
    if (a === "poly") this.ed.setTool("poly");
    if (a === "ranh") this.ed.setTool("ranh");
    if (a === "del-m") this.ed.remove();
    if (a === "del-r") this.ed.remove("@ranh");
    if (a === "lock") await this.lock();
    if (a === "edit") this.back();
    if (a === "save-json") this.h.save(JSON.stringify(this.doc(), null, 1), "application/json", `${this.h.site.id}__${p.id}.proposal.json`);
    if (a === "load-json") this.root.querySelector<HTMLInputElement>('input[data-a="json-file"]')!.click();
    if (a === "link") {
      try { const u = await this.h.link(this.doc()); await navigator.clipboard.writeText(u); this.h.say(`Đã chép link (${u.length} ký tự) — mở lại ra đúng khu đất + khối.`); history.replaceState(null, "", u); }
      catch (e: any) { this.h.say(`Không chép được link: ${e.message ?? e}`, true); }
    }
    if (a === "svg") this.h.save(this.svgOf(this.cur), "image/svg+xml", `${this.h.site.id}__${p.id}__${this.cur}__${this.h.style()}__${this.h.lang()}.svg`);
    if (a === "shadow-svg") this.h.save(this.svgOf("shadow"), "image/svg+xml", `${this.h.site.id}__${p.id}__shadow-${this.date}-${this.hour}h${this.cmp ? "-so-sanh" : ""}__${this.h.style()}__${this.h.lang()}.svg`);
    if (a === "big") this.h.big(this.svgOf(this.cur), `<div class="info"><div class="no">ĐỀ XUẤT · MỨC TIN U</div><h2>${esc(this.title(this.cur))}</h2><p class="q">${esc(QUESTION[this.cur] ?? "")}</p></div>`);
    if (a === "3dm") {
      try { const b = await this.h.make3dm(this.doc()); this.h.save(b, "application/octet-stream", `${this.h.site.id}__${p.id}.3dm`); }
      catch (e: any) { console.error(e); this.h.say(`Lỗi .3dm: ${e.message ?? e}`, true); }
    }
  }
  /** The Proposal as saved / sent to the core (state follows the step). */
  doc() { return { ...JSON.parse(JSON.stringify(this.p)), state: this.step === "chot" ? "locked" : "sketch" }; }
  private title(id: TileId) {
    const t = TXT[this.h.lang()] as any, s: string = t[`${id}.title_p`] ?? t[`${id}.title`] ?? id;
    return s.replace("{d}", DATES.find((d) => d[0] === this.date)![1]).replace("{t}", `${String(this.hour).padStart(2, "0")}:00`);
  }

  // ---------- load ----------
  private async loadJSON(f?: File) {
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.kind !== "proposal") throw new Error("không phải file Proposal (kind ≠ proposal)");
      const a = d.anchor?.center, b = this.h.site.anchor.center;
      if (a && (Math.abs(a.lat - b.lat) > 1e-4 || Math.abs(a.lon - b.lon) > 1e-4)) this.h.say(`Proposal vẽ cho tâm ${a.lat}, ${a.lon} — khác khu đất đang mở; toạ độ giữ nguyên theo mét.`, true);
      this.load(d);
      this.h.say(`Đã nạp ${d.masses?.length ?? 0} khối${d.boundary ? " + ranh" : ""}.`);
    } catch (e: any) { this.h.say(`Lỗi nạp Proposal: ${e.message ?? e}`, true); }
  }
  load(d: any) {
    this.p = { ...newProposal(this.h.site), ...d, anchor: this.h.site.anchor, site_context: this.h.site.id, state: "sketch" };
    this.ed.p = this.p; this.res = null; this.step = "phac"; this.cmp = false;
    this.ed.setView("phac"); this.ed.select(null); this.ed.fit(); this.drawAll();
    if (d.state === "locked" && this.canLock()) void this.lock();
  }
  private async loadGeoJSON(f?: File) {
    if (!f) return;
    try {
      const g = JSON.parse(await f.text());
      const geoms: any[] = g.type === "FeatureCollection" ? g.features.map((x: any) => x.geometry) : g.type === "Feature" ? [g.geometry] : [g];
      const poly = geoms.find((x) => x?.type === "Polygon" || x?.type === "MultiPolygon");
      if (!poly) throw new Error("không có Polygon");
      let ring: Pt[] = poly.type === "Polygon" ? poly.coordinates[0] : poly.coordinates[0][0];
      const { epsg, origin } = this.h.site.anchor.crs;
      const wgs = ring.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90);
      if (wgs) {
        const zone = epsg - 32600;
        const tf = proj4("EPSG:4326", `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`);
        ring = ring.map((q) => { const [x, y] = tf.forward([q[0], q[1]]); return [x - origin[0], y - origin[1]] as Pt; });
      } else if (Math.abs(ring[0][0]) > 1e4) ring = ring.map((q) => [q[0] - origin[0], q[1] - origin[1]] as Pt); // projected in the site's UTM zone
      const R = this.h.site.frame.radius_m;
      if (!ring.some(([x, y]) => Math.hypot(x, y) < R * 1.5)) throw new Error("ranh nằm ngoài khu đất đang mở");
      const pts = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
      this.ed.setBoundary(pts); this.ed.fit();
      this.h.say(`Đã nạp ranh ${pts.length} đỉnh từ ${f.name}${wgs ? " (WGS84 → UTM)" : ""}.`);
    } catch (e: any) { this.h.say(`Lỗi nạp GeoJSON: ${e.message ?? e}`, true); }
    finally { this.$<HTMLInputElement>("pe-file").value = ""; }
  }

  /** Keys while sketching: Delete removes the selection, Esc cancels a draft / clears the selection, Enter closes a draft. */
  onKey(e: KeyboardEvent) {
    if (this.step !== "phac") return;
    if (e.key === "Escape") { if (!this.ed.cancelDraft()) this.ed.select(null); }
    else if (e.key === "Enter") this.ed.finishDraft();
    else if (e.key === "Backspace" && this.ed.undoPoint()) e.preventDefault();
    else if ((e.key === "Delete" || e.key === "Backspace") && this.ed.sel) { e.preventDefault(); this.ed.remove(); }
  }

  // ---------- Chốt khối ----------
  private key(id: TileId) {
    const prm = this.params(id);
    return `${id}|${this.h.style()}|${this.h.lang()}|${JSON.stringify(prm)}|${JSON.stringify(this.p.masses)}|${JSON.stringify(this.p.boundary)}|${this.p.hide_existing_inside}`;
  }
  private params(id: TileId): Params {
    if (id === "overview" || id === "sun") return { date: this.date } as Params;
    if (id === "shadow") return { date: this.date, hour: this.hour, compare: this.cmp } as Params;
    return {};
  }
  svgOf(id: TileId): string {
    const k = this.key(id);
    let s = this.svgs.get(k);
    if (!s) {
      const t = performance.now();
      s = renderTile(this.h.site, { tile: id, style: this.h.style(), lang: this.h.lang(), params: this.params(id), proposal: this.doc() });
      if (this.res) this.res.ms[id] = Math.round(performance.now() - t);
      this.svgs.set(k, s);
      if (this.svgs.size > 60) this.svgs.delete(this.svgs.keys().next().value!);
    }
    return s;
  }
  private thumb(id: TileId) {
    const k = this.key(id), hit = this.thumbs.get(k);
    if (hit) return hit;
    const u = URL.createObjectURL(new Blob([this.svgOf(id)], { type: "image/svg+xml" }));
    this.thumbs.set(k, u);
    return u;
  }
  async lock() {
    if (!this.canLock()) return;
    const col = this.$("pe-col"), t0 = performance.now();
    this.step = "chot"; this.cmp = false; this.cur = "overview";
    this.res = { key: JSON.stringify(this.p), ms: {}, total: 0, sa: null, stats: null, applied: null };
    col.innerHTML = `<h3>Đang tính</h3><h2>Chốt khối…</h2><div class="pe-prog" id="pe-prog"></div>`;
    this.ed.setView("chot"); this.applySun(); this.drawSteps(); this.drawTools(); this.drawMapChrome();
    try {
      const applied = applyProposal(this.h.site, this.doc());
      this.res.applied = applied; this.res.stats = applied.proposal.stats;
      for (let i = 0; i < PRO_TILES.length; i++) {
        const prog = this.$("pe-prog");
        if (prog) prog.innerHTML = PRO_TILES.map((id, k) => `<div class="${k < i ? "ok" : k === i ? "now" : ""}">${k < i ? "✓" : k + 1} · ${esc(this.title(id))}${this.res!.ms[id] != null ? ` <span class="mono mut">${f1(this.res!.ms[id] / 1000)} s</span>` : ""}</div>`).join("");
        await frame();
        if (!this.res) return; // edited meanwhile
        this.svgOf(PRO_TILES[i]);
      }
      const ts = performance.now();
      this.res.sa = sunAround(this.h.site, applied, this.date);
      this.res.ms.sunAround = Math.round(performance.now() - ts);
      this.res.total = Math.round(performance.now() - t0);
      console.info("[chot]", JSON.stringify(this.res.ms), `total ${this.res.total} ms`);
      PRO_TILES.forEach((id) => this.thumb(id));
      this.drawCol(); this.drawMapChrome();
    } catch (e: any) {
      console.error(e);
      this.h.say(`Lỗi khi chốt khối: ${e.message ?? e}`, true);
      this.back();
    }
  }
  back() {
    if (this.step === "phac") return;
    this.step = "phac"; this.cmp = false; this.res = null; this.diff = null;
    this.ed.setView("phac"); this.drawAll();
  }
  private applySun() {
    const s = sunAt(this.h.site, this.date, this.hour * 60);
    this.ed.setSun(s.vec, s.alt > 0);
    this.drawMapChrome();
    if (this.cmp) this.diffSoon();
  }
  private setDate(d: string) {
    this.date = d; this.drawSteps(); this.applySun();
    if (this.res) { const t = performance.now(); this.res.sa = sunAround(this.h.site, this.res.applied, d); this.res.ms.sunAround = Math.round(performance.now() - t); }
    this.drawCol();
  }
  private setCmp(on: boolean) {
    this.cmp = on; this.diff = null;
    this.ed.setView(on ? "so" : "chot"); this.drawSteps(); this.drawMapChrome(); this.drawCol();
    if (on) this.diffSoon(0);
  }
  /** m² of shadow added / lost on the ground (core shadowDiff, 1 m cells) — after the hour stops moving. */
  private diffSoon(ms = 120) {
    clearTimeout(this.diffT);
    if (!this.cmp || !this.res) return;
    this.diffT = window.setTimeout(() => {
      const s = sunAt(this.h.site, this.date, this.hour * 60), t = performance.now();
      const d = s.alt > 0 ? shadowDiff(this.h.site, this.res!.applied, s.vec) : { added_m2: 0, lost_m2: 0 };
      this.diff = { added_m2: d.added_m2, lost_m2: d.lost_m2, ms: Math.round(performance.now() - t) };
      this.drawMapChrome(); this.drawCol();
    }, ms);
  }
  private colChot() {
    const r = this.res!;
    if (!r?.stats) return `<h3>Đang tính</h3><h2>Chốt khối…</h2>`;
    const st = r.stats, i = PRO_TILES.indexOf(this.cur), dl = DATES.find((d) => d[0] === this.date)![1];
    let kv = "";
    if (this.cur === "overview") {
      kv = `<div><b>${st.boundary_m2 != null ? f0(st.boundary_m2) : "—"}</b><span>m² diện tích ranh</span></div><div><b>${f0(st.gfa_m2)}</b><span>m² sàn (trừ chồng)</span></div><div><b>${st.far != null ? f1(st.far, 2) : "—"}</b><span>hệ số sử dụng đất</span></div>
        <div><b>${st.coverage != null ? f1(st.coverage * 100) + " %" : "—"}</b><span>mật độ xây dựng</span></div><div><b>${f1(st.max_h)} m</b><span>cao nhất · ${Math.max(...st.masses.map((m: any) => m.floors))} tầng</span></div>
        <div><b>${r.sa ? f1(r.sa.after) + " h" : "—"}</b><span>giờ nắng TB ${dl}, vành 60 m${r.sa ? `<br>(hiện trạng ${f1(r.sa.before)} h)` : ""}</span></div>`;
    } else {
      const nums = tileNumbers(r.applied, this.cur, this.params(this.cur), this.h.lang());
      kv = nums.map((x) => `<div><b>${esc(x.v)}${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</b><span>${esc(x.k)}</span></div>`).join("");
    }
    const Q: Partial<Record<TileId, string>> = { overview: "Khối đề xuất lớn cỡ nào so với khu đất?" };
    const th = PRO_TILES.map((id, k) => `<button class="th ${id === this.cur ? "on" : ""}" data-tile="${id}"><img src="${this.thumb(id)}" alt=""><span class="u">U</span><span class="c">${String(k + 1).padStart(2, "0")} ${esc(TILE_INFO[id].name[this.h.lang()])}${id === "overview" ? ' <span class="mut">· mới</span>' : ""}</span></button>`).join("");
    const tiles = PRO_TILES.map((id) => r.ms[id]).filter((x) => x != null) as number[];
    return `<h3>Tấm ${String(i + 1).padStart(2, "0")} / 04 · phản ứng với khối</h3><h2>${esc(this.title(this.cur))}</h2><p class="q">${esc(Q[this.cur] ?? QUESTION[this.cur] ?? "")} <span class="u">U</span></p>
      <div class="kv k6">${kv}</div>
      <div class="thumbs">${th}</div>
      <div class="row" style="margin:14px 0 10px"><button class="btn ink" data-a="svg">Tải tấm này · SVG</button><button class="btn line" data-a="big">⤢ Xem lớn</button><button class="btn line" data-a="3dm">.3dm có layer Đề xuất</button><button class="btn line" data-a="shadow-svg">Tấm Bóng đổ · SVG</button></div>
      <div class="row" style="margin:0 0 12px"><button class="btn line" data-a="save-json">Lưu Proposal (.json)</button><button class="btn line" data-a="link">🔗 Chép link</button><button class="btn line" data-a="edit">✎ Sửa khối</button></div>
      <p class="note">Tính 4 tấm: ${f1(r.total / 1000)} s (${PRO_TILES.map((id) => `${esc(TILE_INFO[id].name[this.h.lang()])} ${f1((r.ms[id] ?? 0) / 1000)} s`).join(" · ")}; tấm chậm nhất ${f1(Math.max(...tiles) / 1000)} s). Sửa khối → quay về <b>Phác</b>, kết quả cũ ẩn đi.<br>Khối mang nhãn <b>U</b> (do người dùng nhập) trên mọi tấm; ${r.applied.proposal.hidden.length} nhà hiện trạng trong ranh bị ẩn, ghi ở chân tấm.</p>`;
  }
  private colSo() {
    const r = this.res!, d = this.diff, st = r.stats, dl = DATES.find((x) => x[0] === this.date)![1], hh = `${String(this.hour).padStart(2, "0")}:00`;
    const base = r.applied.__base, hid = r.applied.proposal.hidden_buildings ?? [];
    const oldMax = hid.reduce((a: number, b: any) => Math.max(a, b.height_m ?? 0), 0);
    void base;
    const up = sunAt(this.h.site, this.date, this.hour * 60).alt > 0;
    return `<h3>So sánh với hiện trạng</h3><h2>Khối đổi bóng ra sao?</h2><p class="q">Chỉ vẽ phần khác giữa hiện trạng và đề xuất, mặt đất, cùng giờ (${dl} · ${hh}).</p>
      <div class="big"><div class="add"><b>${!up ? "—" : d ? "+" + f0(d.added_m2) : "…"}</b><span>m² bóng mới thêm lúc ${hh}</span></div><div class="lost"><b>${!up ? "—" : d ? "−" + f0(d.lost_m2) : "…"}</b><span>m² bóng mất đi (do ẩn ${hid.length} nhà cũ)</span></div></div>
      <div class="kv"><div><b>${r.sa ? `${f1(r.sa.before)} → ${f1(r.sa.after)}` : "—"}</b><span>giờ nắng TB ${dl}, vành 60 m quanh ranh</span></div><div><b>${f1(st.max_h)} m</b><span>cao nhất trong ranh (hiện trạng: ${f1(oldMax)} m)</span></div><div><b>${hid.length} → ${st.masses.length}</b><span>nhà / khối trong ranh</span></div></div>
      <div class="row" style="margin:14px 0 10px"><button class="btn ink" data-a="shadow-svg">Tấm Bóng đổ (so sánh) · SVG</button><button class="btn line" data-a="edit">✎ Sửa khối</button></div>
      <p class="note">Kéo thanh giờ để xem bóng đổi theo giờ (chỉ chiếu lăng trụ, không tính lưới${d ? `; m² tính lại ${f1(d.ms / 1000)} s` : ""}).<br>Số m² chỉ đếm mặt đất trong khung R ${this.h.site.frame.radius_m} m; bóng trên mái vẽ ở chế độ Chồng lên.</p>`;
  }
}
