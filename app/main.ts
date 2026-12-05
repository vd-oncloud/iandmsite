// I&M Site — app, "sheet book" layout.
// chon: pick a site on the map (OpenFreeMap bright, search pill, district chips, black ring + draggable red dot, R 200–800)
// → cat: 5-stage progress, empty sheet where the hero will be → kq: sticky site bar, 6 facts, hero sheet on the desk + panel
// (question, 3 numbers, tile options), 4-column index, lightbox. Logic unchanged: M6 cut (app/cut) → Shared core renderTile.
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { renderTile, export3dm, TILES, TILE_INFO, type TileId, type Params } from "./core/index.ts";
import { T as TXT } from "./core/i18n.ts";
import { RISE_DEFAULT } from "./core/tiles/rise.ts";
import { zipStore } from "./zip.ts";
import { cutSite, EAST_LIMIT_LON } from "./cut/cut.ts";
import { urlSource } from "./cut/http.ts";
import { CHIPS, hitName, indexGazetteer, insideExtent, ll, pointName, roundPoint, searchGazetteer, siteIdOf } from "./cut/pick.ts";
import type { Geos } from "./cut/geos.ts";
import { pyDumps } from "./cut/pyjson.ts";
import { GROUP, NODATA_HOW, QUESTION, siteFacts, tileNumbers } from "./sheet-info.ts";
import { ProposalView, PRO_TILES } from "./proposal/view.ts";
import { decodeLink, encodeLink } from "./proposal/link.ts";

type Style = "paper" | "dark";
type Lang = "vi" | "en";
const params = new URLSearchParams(location.search);
declare const __DEFAULT_PACK__: string; // vite.config.ts: core pack if built here, else the sample pack in the repo
const PACK = params.get("pack") ?? __DEFAULT_PACK__;
const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const n2 = (i: number) => String(i + 1).padStart(2, "0");
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));

const ALL = Object.keys(TILES) as TileId[];
const DATA = ALL.filter((k) => TILE_INFO[k].status !== "no_open_data");
const NOD = ALL.filter((k) => TILE_INFO[k].status === "no_open_data");
document.querySelector('#menu [data-dl="zip"] small')!.textContent = `${ALL.length} tấm`;
const state = {
  style: "paper" as Style, lang: "vi" as Lang,
  point: null as null | { lat: number; lon: number; name?: { vi: string; en: string } },
  r: 400, site: null as any, tile: (params.get("tile") ?? "height") as TileId,
  params: {} as Partial<Record<TileId, Params>>,
};
if (!DATA.includes(state.tile)) state.tile = "height";

let toastT = 0;
function say(msg: string, err = false, ms = 3500) {
  const el = $("status");
  el.textContent = msg; el.classList.toggle("err", err); el.hidden = !msg;
  clearTimeout(toastT);
  if (msg && !err) toastT = window.setTimeout(() => (el.hidden = true), ms);
}
const hint = $("hint"), HINT0 = hint.textContent!;
const setHint = (msg?: string, err = false) => ((hint.textContent = msg ?? HINT0), hint.classList.toggle("err", err));

// ---------- pack ----------
const src = await urlSource(PACK);
const man = src.manifest;
const [bx0, by0, bx1, by1] = man.extent.bbox_wgs84;
const nB = man.layers.find((l: any) => l.id === "buildings").feature_count;
$("pack").textContent = `Gói ${man.id} ${man.version}`;
$("m-n").textContent = nB >= 1e6 ? `${(nB / 1e6).toFixed(2).replace(".", ",")} tr` : nB.toLocaleString("vi");
$("m-v").textContent = man.version.replace(/^v/, "");
const inside = (lon: number, lat: number) => insideExtent(man, lon, lat);

// samples under the picker: Bến Thành tiles from đợt 1 (assets/mau)
const MAU = import.meta.glob("./assets/mau/*.svg", { query: "?url", import: "default", eager: true }) as Record<string, string>;
function drawStrip() {
  $("strip5").innerHTML = ["buildings", "height", "green", "roads", "wind"]
    .map((id) => MAU[`./assets/mau/${id}__${state.style}__vi.svg`]).filter(Boolean).map((u) => `<img src="${u}" alt="">`).join("");
}
drawStrip();

// ---------- map (OpenFreeMap bright) ----------
const map = new maplibregl.Map({
  container: "map",
  style: "https://tiles.openfreemap.org/styles/bright",
  center: [106.698, 10.7725], zoom: 14.5,
  maxBounds: [bx0 - 0.06, by0 - 0.05, Math.min(bx1 + 0.06, EAST_LIMIT_LON), by1 + 0.05], minZoom: 11, maxZoom: 18.5,
  attributionControl: { compact: false },
  canvasContextAttributes: { preserveDrawingBuffer: true },
} as any);
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
const empty = { type: "FeatureCollection", features: [] } as any;
const circle = (lon: number, lat: number, r: number, n = 128) => {
  const k = Math.cos((lat * Math.PI) / 180);
  const ring = Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return [lon + (r * Math.cos(a)) / (111320 * k), lat + (r * Math.sin(a)) / 110574];
  });
  return { type: "Polygon", coordinates: [ring] };
};
const extent = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[bx0, by0], [bx1, by0], [bx1, by1], [bx0, by1], [bx0, by0]] } };
map.on("load", () => {
  map.addSource("extent", { type: "geojson", data: extent as any });
  map.addSource("site", { type: "geojson", data: empty });
  map.addLayer({ id: "extent", type: "line", source: "extent", paint: { "line-color": "#6f6b64", "line-width": 1, "line-dasharray": [3, 3] } });
  map.addLayer({ id: "site-fill", type: "fill", source: "site", paint: { "fill-color": "#3c465a", "fill-opacity": 0.1 } });
  map.addLayer({ id: "site-ring", type: "line", source: "site", paint: { "line-color": "#111111", "line-width": 1.5 } });
  drawRing();
});
const dotEl = document.createElement("div");
dotEl.className = "ck-dot";
const marker = new maplibregl.Marker({ element: dotEl, draggable: true });
function drawRing(lon = state.point?.lon, lat = state.point?.lat) {
  const s = map.getSource("site") as maplibregl.GeoJSONSource | undefined;
  if (!s || lon == null || lat == null) return;
  s.setData({ type: "Feature", properties: {}, geometry: circle(lon, lat, state.r) } as any);
}
marker.on("drag", () => { const p = marker.getLngLat(); drawRing(p.lng, p.lat); });
marker.on("dragend", () => { const p = marker.getLngLat(); pick(p.lng, p.lat); });
map.on("click", (e) => pick(e.lngLat.lng, e.lngLat.lat));

function pick(lon: number, lat: number, name?: { vi: string; en: string }) {
  if (!inside(lon, lat)) {
    setHint(`Điểm ${ll(lat, lon)} nằm ngoài gói ${man.version} (khung nét đứt) — chọn trong khung.`, true);
    if (state.point) marker.setLngLat([state.point.lon, state.point.lat]), drawRing();
    return;
  }
  state.point = { ...roundPoint(lat, lon), name };
  marker.setLngLat([state.point.lon, state.point.lat]).addTo(map);
  drawRing();
  $("tag").hidden = false;
  $("tag-name").textContent = name ? `${name.vi}, TP.HCM` : "Điểm đã chọn";
  $("tag-ll").textContent = ll(state.point.lat, state.point.lon);
  $<HTMLButtonElement>("go").disabled = false;
  if (!name) document.querySelectorAll("#chips button").forEach((b) => b.classList.remove("on"));
  setHint();
}
const rIn = $<HTMLInputElement>("r");
rIn.addEventListener("input", () => ((state.r = Number(rIn.value)), ($("rv").textContent = `${rIn.value} m`), drawRing()));

// district chips (outside the pack → locked, no fake run)
for (const [name, lat, lon] of CHIPS) {
  const b = document.createElement("button");
  const ok = inside(lon, lat);
  b.textContent = ok ? name : `${name} · ngoài gói`;
  b.disabled = !ok;
  if (!ok) b.title = `Gói ${man.version} chỉ có khu lõi; ${name} sẽ có khi dựng gói toàn TP`;
  b.addEventListener("click", () => {
    document.querySelectorAll("#chips button").forEach((x) => x.classList.toggle("on", x === b));
    pick(lon, lat, { vi: name, en: name });
    map.flyTo({ center: [lon, lat], zoom: 14.5, duration: 600 });
  });
  $("chips").append(b);
}
($("chips").firstElementChild as HTMLButtonElement).click();

// ---------- name search (gazetteer) ----------
let gaz: any[] = [];
fetch(`${PACK}/gazetteer.json`).then((r) => r.json()).then((g) => (gaz = indexGazetteer(g)));
const qIn = $<HTMLInputElement>("q"), hitsEl = $<HTMLUListElement>("hits");
let hits: any[] = [], sel = 0;
function showHits() {
  hitsEl.innerHTML = "";
  hits.forEach((h, i) => {
    const li = document.createElement("li");
    li.setAttribute("aria-selected", String(i === sel));
    li.innerHTML = `<span>${esc(h.name)}</span><small>${h.kind === "landmark" ? "địa danh" : `đường · cấp ${h.level}`}</small>`;
    li.addEventListener("mousedown", (e) => (e.preventDefault(), choose(h)));
    hitsEl.append(li);
  });
  hitsEl.hidden = !hits.length;
}
function choose(h: any) {
  qIn.value = h.name; hits = []; showHits();
  pick(h.lon, h.lat, hitName(h));
  // a road name lands on the road's centre line, not on a plot (otherwise a mass placed "in the middle" sits on the carriageway)
  if (h.kind === "road" && state.point) setHint(`Chấm đỏ đang nằm trên tim đường ${h.name} — kéo chấm vào đúng lô đất của bạn (hoặc bấm vào lô) rồi mới Tạo tấm.`);
  map.flyTo({ center: [h.lon, h.lat], zoom: Math.max(map.getZoom(), 14.5), duration: 600 });
}
function search() {
  sel = 0;
  hits = searchGazetteer(gaz, qIn.value);
  showHits();
}
qIn.addEventListener("input", search);
qIn.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !hits.length) search();
  if (!hits.length) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") (e.preventDefault(), (sel = (sel + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length), showHits());
  if (e.key === "Enter") (e.preventDefault(), choose(hits[sel]));
  if (e.key === "Escape") ((hits = []), showHits());
});
qIn.addEventListener("blur", () => ((hits = []), showHits()));
$("find").addEventListener("click", () => {
  search();
  if (hits.length) choose(hits[0]);
  else setHint(qIn.value.trim() ? `Không tìm thấy "${qIn.value.trim()}" trong gói ${man.version}.` : undefined, !!qIn.value.trim());
});

// ---------- tiles: render cache + thumbnails ----------
const cache = new Map<string, string>();
const pOf = (id: TileId) => state.params[id] ?? {};
function svgOf(id: TileId, check = false): string {
  const key = `${id}|${state.style}|${state.lang}|${JSON.stringify(pOf(id))}`;
  let s = cache.get(key);
  if (!s) cache.set(key, (s = renderTile(state.site, { tile: id, style: state.style, lang: state.lang, params: pOf(id), validate: check })));
  return s;
}
const thumbs = new Map<TileId, string>();
function thumb(id: TileId) {
  const old = thumbs.get(id);
  if (old) URL.revokeObjectURL(old);
  const u = URL.createObjectURL(new Blob([svgOf(id)], { type: "image/svg+xml" }));
  thumbs.set(id, u);
  return u;
}
const DLAB: Record<string, string> = { "03-21": "21/3", "06-21": "21/6", "09-23": "23/9", "12-21": "21/12" };
const title = (id: TileId) => (((TXT[state.lang] as any)[`${id}.title`] as string) ?? TILE_INFO[id].name[state.lang])
  .replace("{d}", DLAB[(pOf(id).date as string) ?? "12-21"] ?? "21/12").replace("{t}", `${String(pOf(id).hour ?? 15).padStart(2, "0")}:00`);

// ---------- result view ----------
function drawFacts() {
  $("facts").innerHTML = siteFacts(state.site).map((f) => `<div><b>${esc(f.v)}</b><span>${esc(f.k)}</span></div>`).join("");
}
function drawIndex() {
  $("idx").innerHTML = DATA.map((id, i) =>
    `<button class="ix ${id === state.tile ? "on" : ""}" data-t="${id}"><div class="th"><img src="${thumbs.get(id) ?? ""}" alt=""></div>` +
    `<div class="c"><span class="mono">${n2(i)}</span><span>${esc(title(id))}</span></div></button>`).join("") +
    `<div class="nodl"><b>Chưa có dữ liệu mở ở VN:</b> ${NOD.map((id) => `<span title="${esc(NODATA_HOW[id] ?? "")}">${esc(TILE_INFO[id].name.vi)}</span>`).join(" · ")} — vẫn có trong SVG cả bộ (.zip), mỗi tấm ghi lý do và cách thay.</div>`;
  $("idx").querySelectorAll<HTMLButtonElement>(".ix").forEach((b) => b.addEventListener("click", () => {
    go(b.dataset.t as TileId);
    $("sheet").scrollIntoView({ behavior: "smooth", block: "center" });
  }));
}
function sourcesLine() {
  const used = (state.site.sources ?? []).map((s: any) => s.attribution as string);
  return `Nguồn: ${[...new Set(used)].map((x) => esc(x)).join(" · ")}. Mức tin: A có số trong nguồn · B ước từ dữ liệu mở (số tầng × 3,3 m, Google 2.5D) · C nhà nhỏ / không số. Nguồn từng lớp ghi ở chân tấm.`;
}
function infoHTML(id: TileId) {
  const i = DATA.indexOf(id), nums = tileNumbers(state.site, id, pOf(id), state.lang);
  const p = TILE_INFO[id].params ?? [];
  let opts = "";
  if (p.includes("threshold_m")) {
    const v = pOf(id).threshold_m ?? RISE_DEFAULT[id as "highrise" | "lowrise"];
    opts += `<div class="opt"><span>Ngưỡng ${id === "highrise" ? "cao tầng" : "thấp tầng"}</span><input type="range" data-p="threshold_m" min="7" max="100" step="1" value="${v}"><span class="mono" data-out>${flLabel(id, v)}</span></div>`;
  }
  if (p.includes("season")) {
    const cur = pOf(id).season ?? "year";
    opts += `<div class="opt"><span>Mùa</span><span class="sg">${([["year", "Cả năm"], ["dry", "Mùa khô"], ["wet", "Mùa mưa"]] as const)
      .map(([k, l]) => `<button data-season="${k}" class="${k === cur ? "on" : ""}">${l}</button>`).join("")}</span></div>`;
  }
  // layer switches (core Params; absent = the tile's default)
  const SW: [keyof Params, string, [any, string][], any][] = [
    ["labels", "Nhãn", [["value", "Ghi số"], ["numbered", "Đánh số"]], "value"],
    ["units", "Đơn vị nhãn", [["m", "Mét"], ["floors", "Tầng"]], "m"],
    ["hatch_c", "Gạch chéo mức C", [[true, "Bật"], [false, "Tắt"]], true],
    ["base", "Đường · cây · nước làm nền", [[true, "Bật"], [false, "Tắt"]], false],
    ["context", "Nhà mờ làm nền", [[true, "Bật"], [false, "Tắt"]], true],
    ["date", "Ngày", [["03-21", "21/3"], ["06-21", "21/6"], ["09-23", "23/9"], ["12-21", "21/12"]], "12-21"],
  ];
  for (const [k, label, choices, def] of SW) {
    if (!p.includes(k)) continue;
    const cur = (pOf(id) as any)[k] ?? def;
    opts += `<div class="opt"><span>${label}</span><span class="sg">${choices
      .map(([v, l]) => `<button data-sw="${k}" data-v="${JSON.stringify(v).replace(/"/g, "&quot;")}" class="${v === cur ? "on" : ""}">${l}</button>`).join("")}</span></div>`;
  }
  return `<div class="no">TẤM ${n2(i)} / ${String(DATA.length).padStart(2, "0")} · ${GROUP[id]}</div>
    <h2>${esc(title(id))}</h2><p class="q">${esc(QUESTION[id])}</p>
    <div class="kv">${nums.map((x) => `<div><b>${esc(x.v)}${x.sub ? `<small>${esc(x.sub)}</small>` : ""}</b><span>${esc(x.k)}</span></div>`).join("")}</div>
    ${opts ? `<div class="opts">${opts}</div>` : ""}
    <div class="nav2"><button class="btn ink" data-a="svg">Tải tấm này · SVG</button><button class="btn line" data-a="png">PNG</button><button class="btn line" data-a="big">⤢ Xem lớn</button>
      <div class="sp"></div><button class="btn line" data-a="prev" aria-label="Tấm trước">←</button><button class="btn line" data-a="next" aria-label="Tấm sau">→</button></div>
    <div class="src">${sourcesLine()}</div>`;
}
// floors on the core convention (FLOOR_M 3.3): ≥ th → smallest n with n × 3.3 ≥ th · < th → largest n with n × 3.3 < th
const flLabel = (id: TileId, v: number) => (id === "highrise" ? `${v} m · ≥ ${Math.ceil(v / 3.3 - 1e-9)} tầng` : `${v} m · ≤ ${Math.ceil(v / 3.3 - 1e-9) - 1} tầng`);
function wireInfo(root: HTMLElement) {
  const id = state.tile;
  root.querySelectorAll<HTMLButtonElement>("[data-a]").forEach((b) => b.addEventListener("click", () => {
    const a = b.dataset.a;
    if (a === "svg") saveSvg(id);
    if (a === "png") savePng(id);
    if (a === "big") openLb();
    if (a === "prev" || a === "next") step(a === "next" ? 1 : -1);
  }));
  const rng = root.querySelector<HTMLInputElement>("input[data-p]");
  if (rng) {
    const out = root.querySelector("[data-out]")!;
    rng.addEventListener("input", () => (out.textContent = flLabel(id, Number(rng.value))));
    rng.addEventListener("change", () => ((state.params[id] = { ...pOf(id), threshold_m: Number(rng.value) }), refreshTile(id)));
  }
  root.querySelectorAll<HTMLButtonElement>("[data-season]").forEach((b) => b.addEventListener("click", () => {
    state.params[id] = { ...pOf(id), season: b.dataset.season as any };
    refreshTile(id);
  }));
  root.querySelectorAll<HTMLButtonElement>("[data-sw]").forEach((b) => b.addEventListener("click", () => {
    state.params[id] = { ...pOf(id), [b.dataset.sw!]: JSON.parse(b.dataset.v!) };
    refreshTile(id);
  }));
}
function refreshTile(id: TileId) {
  thumb(id);
  drawHero();
  drawIndex();
  if (!$("lbx").hidden) drawLb();
}
function drawHero() {
  const sh = $("sheet");
  sh.classList.remove("ske");
  sh.innerHTML = svgOf(state.tile);
  const info = $("info");
  info.innerHTML = infoHTML(state.tile);
  wireInfo(info);
}
function go(id: TileId) {
  state.tile = id;
  drawHero();
  document.querySelectorAll<HTMLElement>("#idx .ix").forEach((x) => x.classList.toggle("on", x.dataset.t === id));
  if (!$("lbx").hidden) drawLb();
}
const step = (d: number) => go(DATA[(DATA.indexOf(state.tile) + d + DATA.length) % DATA.length]);
$("sheet").addEventListener("click", () => state.site && !$("sheet").classList.contains("ske") && openLb());

// ---------- lightbox ----------
function drawLb() {
  $("lb-tile").innerHTML = svgOf(state.tile);
  const side = $("lb-side");
  side.innerHTML = `<div class="info">${infoHTML(state.tile)}</div>`;
  wireInfo(side);
  side.querySelector('[data-a="big"]')?.remove();
  $("lb-fs").innerHTML = DATA.map((id) => `<img data-t="${id}" class="${id === state.tile ? "on" : ""}" src="${thumbs.get(id)}" alt="${esc(title(id))}">`).join("");
  $("lb-fs").querySelectorAll<HTMLImageElement>("img").forEach((im) => im.addEventListener("click", () => go(im.dataset.t as TileId)));
}
function openLb() { $("lbx").classList.remove("one"); $("lbx").hidden = false; document.body.style.overflow = "hidden"; drawLb(); }
/** Lightbox with one given tile (Proposal mode): no film strip, no arrows. */
function openLbWith(svg: string, side: string) {
  $("lbx").classList.add("one"); $("lbx").hidden = false; document.body.style.overflow = "hidden";
  $("lb-tile").innerHTML = svg; $("lb-side").innerHTML = side; $("lb-fs").innerHTML = "";
}
function closeLb() { $("lbx").hidden = true; document.body.style.overflow = ""; }
$("lb-x").addEventListener("click", closeLb);
$("lbx").querySelectorAll<HTMLButtonElement>(".arr").forEach((b) => b.addEventListener("click", () => !$("lbx").classList.contains("one") && step(Number(b.dataset.go))));
document.addEventListener("keydown", (e) => {
  const typing = (e.target as HTMLElement).closest("input, textarea");
  if (!$("lbx").hidden && e.key === "Escape") return closeLb();
  if (typing || !state.site || document.body.dataset.st !== "kq") return;
  if (mode === "dx") return pv?.onKey(e);
  if (e.key === "ArrowRight") step(1);
  if (e.key === "ArrowLeft") step(-1);
});

// ---------- style / language (header + sticky bar stay in sync) ----------
document.querySelectorAll<HTMLElement>(".sg[data-k]").forEach((g) => g.querySelectorAll<HTMLButtonElement>("button").forEach((b) =>
  b.addEventListener("click", () => {
    const k = g.dataset.k as "style" | "lang", v = b.dataset.v!;
    if ((state as any)[k] === v) return;
    (state as any)[k] = v;
    document.querySelectorAll(`.sg[data-k="${k}"] button`).forEach((x) => x.classList.toggle("on", (x as HTMLElement).dataset.v === v));
    document.documentElement.classList.toggle("dark", state.style === "dark");
    if (k === "style") drawStrip();
    if (state.site) (DATA.forEach(thumb), drawHero(), drawIndex(), !$("lbx").hidden && drawLb());
    if (pv) k === "style" ? pv.setStyle() : pv.setLang();
  })));

// ---------- cut: 5 stages ----------
let geos: Geos | null = null;
const STAGES = ["Nạp bộ tính", "Tải + cắt khu đất", "Tính số tổng quan", "Vẽ tấm", "Thu nhỏ chỉ mục"];
function prog(i: number, extra = "", t0 = 0) {
  $("prog").innerHTML = STAGES.map((s, k) =>
    `<div class="stp ${k < i ? "ok" : k === i ? "now" : ""}"><i>${k < i ? "✓" : k + 1}</i>${s}${k === i && extra ? ` ${extra}` : ""}</div>`).join("") +
    (t0 ? `<span class="t">${((performance.now() - t0) / 1000).toFixed(1).replace(".", ",")} s</span>` : "");
}
function snapMini(lon: number, lat: number) {
  try {
    const c = map.getCanvas(), p = map.project([lon, lat]), dpr = window.devicePixelRatio || 1;
    const edge = map.project([lon + (state.r * 1.35) / (111320 * Math.cos((lat * Math.PI) / 180)), lat]);
    const h = Math.max(30, (edge.x - p.x)) * dpr;
    const cv = document.createElement("canvas");
    cv.width = cv.height = 96;
    cv.getContext("2d")!.drawImage(c, p.x * dpr - h, p.y * dpr - h, 2 * h, 2 * h, 0, 0, 96, 96);
    $<HTMLImageElement>("mini").src = cv.toDataURL("image/png");
  } catch (e) { console.warn("[mini]", e); }
}
$("go").addEventListener("click", async () => {
  if (!state.point) return;
  const goBtn = $<HTMLButtonElement>("go");
  goBtn.disabled = true;
  const t0 = performance.now();
  const { lat, lon, name } = state.point, r = state.r;
  document.body.dataset.st = "cat";
  $("ctl").hidden = true; $("prog").hidden = false;
  setHint(`Đang cắt trong vòng R ${r} m quanh ${ll(lat, lon)} · tấm nào xong hiện tấm đó.`);
  // result frame appears at once: empty sheet where the hero goes
  $("res").hidden = false; $("strip5").hidden = true;
  $("sheet").className = "sheet ske"; $("sheet").innerHTML = "";
  $("info").innerHTML = `<div class="no">ĐANG CẮT</div><h2>${esc(name?.vi ?? "Điểm đã chọn")}</h2><p class="q">R ${r} m · ${ll(lat, lon)}</p>`;
  $("facts").innerHTML = ""; $("idx").innerHTML = "";
  map.jumpTo({ center: [lon, lat] });
  try {
    prog(0, "", t0); await frame();
    let tg = 0;
    if (!geos) {
      const t = performance.now();
      geos = await (await import("./cut/geos.ts")).loadGeos();
      tg = Math.round(performance.now() - t);
    }
    prog(1, "", t0); await frame();
    const id = siteIdOf(lat, lon, r);
    const { site, stats } = await cutSite(src, geos, { id, lat, lon, r, name: name ?? pointName(lat, lon) });
    state.site = site; state.params = {}; cache.clear();
    pv = null; $("pro").innerHTML = "";
    prog(2, "", t0); await frame();
    drawFacts();
    $("s-name").textContent = name ? `${name.vi}, TP.HCM` : "Điểm đã chọn, TP.HCM";
    $("s-ll").textContent = `${lat.toFixed(4)} N · ${lon.toFixed(4)} E · R ${r} m`;
    snapMini(lon, lat);
    const tt = performance.now();
    for (let k = 0; k < DATA.length; k++) {
      prog(3, `${k + 1}/${DATA.length}`, t0); await frame();
      svgOf(DATA[k], k === 0); // first tile also validates the cut Site context against the schema
      if (DATA[k] === state.tile) drawHero();
    }
    const tileMs = Math.round(performance.now() - tt);
    prog(4, "", t0); await frame();
    DATA.forEach(thumb);
    drawHero(); drawIndex();
    const bytes = Object.values(stats.bytes).reduce((a, b) => a + b, 0);
    $("foot").textContent = `Khu đất ${id} · gói ${man.id} ${man.version} · tải ${(bytes / 1048576).toFixed(1).replace(".", ",")} MB · cắt ${stats.ms} ms · ${DATA.length} tấm ${tileMs} ms${tg ? ` · nạp GEOS ${tg} ms` : ""}.`;
    console.info("[cut]", id, JSON.stringify(stats), `tiles ${tileMs} ms`);
    document.body.dataset.st = "kq";
    setHint();
    if (mode === "dx") setMode("dx");
    $("res").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e: any) {
    console.error(e);
    document.body.dataset.st = state.site ? "kq" : "chon";
    setHint(`Lỗi khi cắt: ${e.message ?? e}`, true);
    if (!state.site) $("res").hidden = true, $("strip5").hidden = false;
  } finally {
    $("ctl").hidden = false; $("prog").hidden = true;
    goBtn.disabled = false;
  }
});
$("edit").addEventListener("click", () => $("pick").scrollIntoView({ behavior: "smooth", block: "start" }));

// ---------- downloads ----------
const save = (data: BlobPart, type: string, file: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
const fname = (id: TileId) => `${state.site.id}__${id}__${state.style}__${state.lang}`;
const saveSvg = (id: TileId) => save(svgOf(id), "image/svg+xml", `${fname(id)}.svg`);
async function savePng(id: TileId) {
  const u = URL.createObjectURL(new Blob([svgOf(id)], { type: "image/svg+xml" }));
  try {
    const im = new Image();
    im.src = u;
    await im.decode();
    const cv = document.createElement("canvas");
    cv.width = 2000; cv.height = 2500;
    cv.getContext("2d")!.drawImage(im, 0, 0, cv.width, cv.height);
    const blob: Blob = await new Promise((r) => cv.toBlob((b) => r(b!), "image/png"));
    save(blob, "image/png", `${fname(id)}.png`);
  } catch (e: any) {
    say(`Lỗi PNG: ${e.message ?? e}`, true);
  } finally { URL.revokeObjectURL(u); }
}
let rhino: any = null;
async function make3dm(proposal?: any): Promise<Uint8Array> {
  if (!rhino) {
    say("Nạp rhino3dm (WebAssembly)…");
    const [{ default: init }, { default: wasm }] = await Promise.all([
      import("rhino3dm/rhino3dm.module.js" as any),
      import("rhino3dm/rhino3dm.wasm?url" as any),
    ]);
    rhino = await init({ locateFile: () => wasm });
  }
  const t = performance.now();
  const bytes: Uint8Array = export3dm(state.site, { rhino, proposal });
  say(`.3dm ${(bytes.length / 1048576).toFixed(2)} MB · ${Math.round(performance.now() - t)} ms`);
  return bytes;
}
const menu = $("menu");
$("dl").addEventListener("click", (e) => (e.stopPropagation(), (menu.hidden = !menu.hidden)));
document.addEventListener("click", () => (menu.hidden = true));
menu.querySelectorAll<HTMLButtonElement>("button").forEach((b) => b.addEventListener("click", async () => {
  if (!state.site) return;
  const k = b.dataset.dl;
  try {
    if (k === "3dm") save(await make3dm(mode === "dx" && pv?.p.masses.length ? pv.doc() : undefined), "application/octet-stream", `${state.site.id}${mode === "dx" && pv?.p.masses.length ? `__${pv.p.id}` : ""}.3dm`);
    if (k === "png") await savePng(state.tile);
    if (k === "json") save(pyDumps(state.site), "application/json", `${state.site.id}.site-context.json`);
    if (k === "zip") {
      const t = performance.now();
      const files = ALL.map((id) => ({ name: `${fname(id)}.svg`, data: svgOf(id) }));
      // Đề xuất mode with locked masses: the 5 tiles that react to the Proposal go in a folder of their own
      const withP = mode === "dx" && pv?.step === "chot" && pv.p.masses.length > 0;
      if (withP) for (const id of [...PRO_TILES, "shadow"] as TileId[])
        files.push({ name: `${pv!.p.id}/${state.site.id}__${pv!.p.id}__${id}__${state.style}__${state.lang}.svg`, data: pv!.svgOf(id) });
      const zip = zipStore(files);
      say(`${files.length} tấm SVG${withP ? ` (gồm ${PRO_TILES.length + 1} tấm Đề xuất)` : mode === "dx" ? " · chỉ Hiện trạng — Chốt khối để kèm tấm Đề xuất" : ""} · ${(zip.length / 1048576).toFixed(1)} MB · ${Math.round(performance.now() - t)} ms`, false, withP || mode !== "dx" ? 3500 : 6000);
      save(zip, "application/zip", `${state.site.id}${withP ? `__${pv!.p.id}` : ""}__${state.style}__${state.lang}.zip`);
    }
  } catch (e: any) {
    console.error(e);
    say(`Lỗi tải ${k}: ${e.message ?? e}`, true);
  }
}));

// ---------- Proposal mode (B6): Hiện trạng / Đề xuất ----------
let mode: "ht" | "dx" = "ht";
let pv: ProposalView | null = null;
function setMode(m: "ht" | "dx") {
  mode = m;
  document.body.dataset.mode = m;
  document.querySelectorAll<HTMLButtonElement>("#mode button").forEach((b) => b.classList.toggle("on", b.dataset.m === m));
  $("pro").hidden = m !== "dx";
  if (m === "dx" && state.site && !pv) {
    pv = new ProposalView($("pro"), {
      site: state.site, style: () => state.style, lang: () => state.lang, save, say, big: openLbWith, make3dm,
      link: (p) => encodeLink({ lat: state.point!.lat, lon: state.point!.lon, r: state.r, name: state.point!.name?.vi, p }),
    });
    if (pendingP) { pv.load(pendingP); pendingP = null; }
  }
}
document.querySelectorAll<HTMLButtonElement>("#mode button").forEach((b) => b.addEventListener("click", () => {
  if (!state.site) return;
  setMode(b.dataset.m as "ht" | "dx");
  $("res").scrollIntoView({ behavior: "smooth", block: "start" });
}));
// a shared link (?p=…) opens the same site + Proposal: pick, cut, then Proposal mode
let pendingP: any = null;
if (params.get("p")) {
  try {
    const L = await decodeLink(params.get("p")!);
    pendingP = L.p;
    if (L.r) (rIn.value = String(L.r)), (state.r = L.r), ($("rv").textContent = `${L.r} m`);
    pick(L.lon, L.lat, L.name ? { vi: L.name, en: L.name } : undefined);
    map.jumpTo({ center: [L.lon, L.lat] });
    mode = "dx";
    $("go").click();
  } catch (e: any) { console.error(e); setHint(`Link Đề xuất hỏng: ${e.message ?? e}`, true); }
}

// dev hook for automated checks: window.__iandm.pick(lon, lat, r) then click "go"
(window as any).__iandm = {
  make3dm, json: () => pyDumps(state.site), state, go, svgOf, pv: () => pv, setMode, dataTiles: DATA,
  pick: (lon: number, lat: number, r?: number) => {
    if (r) (rIn.value = String(r)), (state.r = r), ($("rv").textContent = `${r} m`);
    pick(lon, lat);
    map.jumpTo({ center: [lon, lat] });
  },
};
