// I&M Site — app, workbench in 3 zones (B10, approved UX round 5).
// chon: full-bleed map + glass pick card (search, district chips, ring + draggable dot, R 200–800)
// → cat: workbench at once, 5-stage progress in the panel, empty sheet → kq: glass sidebar (groups of sheets, export,
// dark mode, VI | EN, site) · solid sheet in the middle · glass panel (group, description, what can be changed).
// The map stays underneath as the stage: tilted, 3D buildings, blurred. Light / dark and VI / EN open as the machine
// is set, then follow the user's last choice (localStorage). Logic unchanged: M6 cut (app/cut) → Shared core renderTile.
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
import { GROUPS, UI } from "./ui/chu.ts";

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
// first open follows the machine (prefers-color-scheme, navigator.language); a choice the user makes is remembered.
// ?theme= / ?lang= override for one visit without being remembered (checks, screenshots).
const store = {
  get: (k: string) => { try { return localStorage.getItem(`iandm.${k}`); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(`iandm.${k}`, v); } catch { /* private mode */ } },
};
const pref = <T extends string>(k: string, ok: readonly T[], fallback: () => T): T => {
  const v = params.get(k) ?? store.get(k);
  return (ok as readonly string[]).includes(v ?? "") ? (v as T) : fallback();
};
const state = {
  style: (pref("theme", ["dark", "paper"] as const, () => (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "paper"))) as Style,
  lang: pref("lang", ["vi", "en"] as const, () => (/^vi\b/i.test(navigator.language) ? "vi" : "en")) as Lang,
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
$("pack").textContent = `Gói ${man.id} ${man.version}`;
const inside = (lon: number, lat: number) => insideExtent(man, lon, lat);

// ---------- map (OpenFreeMap bright): picker, then the stage under the workbench ----------
// Attribution is our own line (.legal, bottom right) so it reads in dark mode too.
const map = new maplibregl.Map({
  container: "map",
  style: "https://tiles.openfreemap.org/styles/bright",
  center: [106.698, 10.7725], zoom: 14.5,
  maxBounds: [bx0 - 0.06, by0 - 0.05, Math.min(bx1 + 0.06, EAST_LIMIT_LON), by1 + 0.05], minZoom: 11, maxZoom: 18.5,
  attributionControl: false, maxPitch: 60,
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
  map.addLayer({ id: "site-fill", type: "fill", source: "site", paint: { "fill-color": "#ff7a50", "fill-opacity": 0.18 } });
  map.addLayer({ id: "site-ring", type: "line", source: "site", paint: { "line-color": "#e4572e", "line-width": 2.5, "line-dasharray": [2, 1.5] } });
  // stage under the workbench: OSM buildings of the same tiles, extruded (shown only once the map is tilted)
  if (map.getSource("openmaptiles")) map.addLayer({
    id: "b3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 14, layout: { visibility: "none" },
    paint: { "fill-extrusion-color": "#d9d4cc", "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": 0.95 },
  }, "site-fill");
  drawRing();
  stage(document.body.dataset.st !== "chon");
});
/** Map as picker (flat, interactive) or as the stage under the workbench (tilted, 3D, still — CSS blurs it). */
function stage(on: boolean) {
  if (map.getLayer("b3d")) map.setLayoutProperty("b3d", "visibility", on ? "visible" : "none");
  const c = state.point ? [state.point.lon, state.point.lat] as [number, number] : map.getCenter();
  if (on) map.jumpTo({ center: c, zoom: 16.1, pitch: 55, bearing: -20 });
  else map.jumpTo({ center: c, zoom: 14.5, pitch: 0, bearing: 0 });
}
/** Switch the page state; the map follows (picker ↔ stage). */
function setSt(st: "chon" | "cat" | "kq") {
  const was = document.body.dataset.st;
  document.body.dataset.st = st;
  $("res").hidden = st === "chon";
  if ((was === "chon") !== (st === "chon")) stage(st !== "chon");
  $("back").hidden = !(st === "chon" && state.site);
}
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
  $("tag-name").textContent = name ? `${name[state.lang]}, ${state.lang === "vi" ? "TP.HCM" : "HCMC"}` : "Điểm đã chọn";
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

// ---------- result view: sidebar (groups of sheets) + panel ----------
const en = () => state.lang === "en";
const W = (k: string) => UI[k][en() ? 1 : 0];
type Row = (typeof GROUPS)[number][2][number];
const ROW = new Map<string, { g: (typeof GROUPS)[number]; r: Row }>(GROUPS.flatMap((g) => g[2].map((r) => [r[0], { g, r }] as const)));
for (const id of DATA) if (!ROW.has(id)) console.warn("[sidebar] tile not in ui/chu.ts GROUPS:", id);
/** Reading order = sidebar order (numbering, ← →, lightbox strip). */
const ORDER = [...GROUPS.flatMap((g) => g[2].map((r) => r[0] as TileId)).filter((id) => DATA.includes(id)), ...DATA.filter((id) => !ROW.has(id))];
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
let openG = ROW.get(state.tile)?.g[1][0] ?? ""; // group open in the sidebar (VI name as key)
let filt = "";
function drawFacts() {
  $("facts").innerHTML = siteFacts(state.site).map((f) => `<div><b>${esc(f.v)}</b><span>${esc(f.k)}</span></div>`).join("");
}
function drawIndex() {
  const cur = mode === "dx" ? "" : state.tile, q = fold(filt.trim());
  let h = `<div class="lab sec">${W("sec_an")}</div>`;
  for (const [ic, nm, rows] of GROUPS) {
    const tiles = rows.filter((r) => DATA.includes(r[0] as TileId) && (!q || fold(`${r[1]} ${r[2]} ${nm[0]} ${nm[1]}`).includes(q)));
    if (!tiles.length) continue;
    const name = esc(nm[en() ? 1 : 0]);
    if (rows.length === 1) {
      const id = rows[0][0];
      h += `<button class="ni ix ${id === cur ? "on" : ""}" data-t="${id}" data-tip="${name}"><span class="ic">${ic}</span><span class="tx">${name}</span></button>`;
      continue;
    }
    const open = !!q || openG === nm[0], has = tiles.some((r) => r[0] === cur);
    h += `<button class="ni grp${has && !open ? " on" : ""}${has ? " has" : ""}" data-g="${esc(nm[0])}" data-tip="${name}"><span class="ic">${ic}</span><span class="tx">${name}</span>` +
      `<span class="bd">${tiles.length}</span><span class="chev">${open ? "▴" : "▾"}</span></button>` +
      `<div class="sub"${open ? "" : " hidden"}>${tiles.map((r) => `<button class="ix ${r[0] === cur ? "on" : ""}" data-t="${r[0]}">${esc(r[en() ? 2 : 1])}</button>`).join("")}</div>`;
  }
  h += `<div class="lab sec">${W("sec_de")}</div><div id="mode">` +
    `<button class="ni" disabled title="${W("soon")}" data-tip="${W("diagram")}"><span class="ic">⧉</span><span class="tx">${W("diagram")}</span><span class="new">${W("new")}</span></button>` +
    `<button class="ni ${mode === "dx" ? "on" : ""}" data-m="dx" data-tip="${W("massing")}"><span class="ic">▲</span><span class="tx">${W("massing")}</span></button></div>`;
  const nav = $("idx");
  nav.innerHTML = h;
  nav.querySelectorAll<HTMLButtonElement>("[data-t]").forEach((b) => b.addEventListener("click", () => {
    if (mode === "dx") setMode("ht");
    go(b.dataset.t as TileId);
  }));
  nav.querySelectorAll<HTMLButtonElement>("[data-g]").forEach((b) => b.addEventListener("click", () => {
    const g = b.dataset.g!;
    if ($("sb").classList.contains("mini")) { // collapsed: the group icon opens its first sheet
      if (mode === "dx") setMode("ht");
      return go(GROUPS.find((x) => x[1][0] === g)![2][0][0] as TileId);
    }
    openG = openG === g ? "" : g;
    drawIndex();
  }));
  nav.querySelector<HTMLButtonElement>('[data-m="dx"]')!.addEventListener("click", () => state.site && setMode(mode === "dx" ? "ht" : "dx"));
}
const DLAB_EN: Record<string, string> = { "03-21": "21 Mar", "06-21": "21 Jun", "09-23": "23 Sep", "12-21": "21 Dec" };
/** The tile's description (approved word table); the sun sheet names the date it is drawn for. */
function descOf(id: TileId) {
  const row = ROW.get(id);
  let d = row ? row.r[en() ? 4 : 3] : QUESTION[id];
  if (id === "sun") { const k = (pOf(id).date as string) ?? "12-21"; d = d.replace("21/12", DLAB[k] ?? "21/12").replace("21 Dec", DLAB_EN[k] ?? "21 Dec"); }
  return d;
}
function infoHTML(id: TileId) {
  const i = ORDER.indexOf(id), row = ROW.get(id);
  const p = TILE_INFO[id].params ?? [];
  let opts = "";
  if (p.includes("threshold_m")) {
    const v = pOf(id).threshold_m ?? RISE_DEFAULT[id as "highrise" | "lowrise"];
    opts += `<div class="op"><span>Ngưỡng ${id === "highrise" ? "cao tầng" : "thấp tầng"}</span><input type="range" data-p="threshold_m" min="7" max="100" step="1" value="${v}"><span class="mono" data-out>${flLabel(id, v)}</span></div>`;
  }
  if (p.includes("season")) {
    const cur = pOf(id).season ?? "year";
    opts += `<div class="op"><span>Mùa</span><span class="seg3">${([["year", "Cả năm"], ["dry", "Mùa khô"], ["wet", "Mùa mưa"]] as const)
      .map(([k, l]) => `<button data-season="${k}" class="${k === cur ? "on" : ""}">${l}</button>`).join("")}</span></div>`;
  }
  // layer switches (core Params; absent = the tile's default): on/off → switch, several values → segments, date → chips
  const SW: [keyof Params, string, [any, string][], any][] = [
    ["hatch_c", W("t_hatch"), [[true, ""], [false, ""]], true],
    ["base", W("t_base"), [[true, ""], [false, ""]], false],
    ["context", "Nhà mờ làm nền", [[true, ""], [false, ""]], true],
    ["labels", "Nhãn", [["value", "Ghi số"], ["numbered", "Đánh số"]], "value"],
    ["units", "Đơn vị nhãn", [["m", "Mét"], ["floors", "Tầng"]], "m"],
  ];
  const jv = (v: any) => JSON.stringify(v).replace(/"/g, "&quot;");
  for (const [k, label, choices, def] of SW) {
    if (!p.includes(k)) continue;
    const cur = (pOf(id) as any)[k] ?? def;
    if (typeof def === "boolean") opts += `<button class="op" data-sw="${k}" data-v="${jv(!cur)}"><span>${esc(label)}</span><span class="sw${cur ? " on" : ""}"></span></button>`;
    else opts += `<div class="op"><span>${esc(label)}</span><span class="seg3">${choices
      .map(([v, l]) => `<button data-sw="${k}" data-v="${jv(v)}" class="${v === cur ? "on" : ""}">${l}</button>`).join("")}</span></div>`;
  }
  let date = "";
  if (p.includes("date")) {
    const cur = (pOf(id).date as string) ?? "12-21";
    date = `<div class="lab">${W("date")}</div><div style="margin-bottom:12px">${Object.entries(DLAB)
      .map(([v, l]) => `<button class="chip${v === cur ? " on" : ""}" data-sw="date" data-v="${jv(v)}">${l}</button>`).join("")}</div>`;
  }
  return `<div class="lab">${esc(row ? row.g[1][en() ? 1 : 0] : GROUP[id])} · ${i + 1}/${DATA.length}</div>
    <h2>${esc(descOf(id))}</h2>${date}
    ${opts ? `<div class="lab">${W("on_sheet")}</div>${opts}` : ""}
    <div class="act"><button data-a="layer" disabled title="${W("soon")}">${W("add_layer")}</button><button class="p" data-a="mass">${W("test_mass")}</button></div>`;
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
    if (a === "mass") setMode("dx");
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
  const g = ROW.get(id)?.g;
  if (g && g[2].length > 1) openG = g[1][0];
  drawHero();
  drawIndex();
  if (!$("lbx").hidden) drawLb();
}
const step = (d: number) => go(ORDER[(ORDER.indexOf(state.tile) + d + ORDER.length) % ORDER.length]);
document.querySelectorAll<HTMLButtonElement>(".zone [data-go]").forEach((b) => b.addEventListener("click", () => state.site && step(Number(b.dataset.go))));
$("sheet").addEventListener("click", () => state.site && !$("sheet").classList.contains("ske") && openLb());

// ---------- lightbox ----------
function drawLb() {
  $("lb-tile").innerHTML = svgOf(state.tile);
  const side = $("lb-side");
  side.innerHTML = `<div class="lbi">${infoHTML(state.tile)}</div>`;
  wireInfo(side);
  side.querySelector('[data-a="big"]')?.remove();
  $("lb-fs").innerHTML = ORDER.map((id) => `<img data-t="${id}" class="${id === state.tile ? "on" : ""}" src="${thumbs.get(id)}" alt="${esc(title(id))}">`).join("");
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

// ---------- dark mode / language: one setting for the app and the sheets; remembered ----------
function paintSettings() {
  document.documentElement.classList.toggle("dark", state.style === "dark");
  document.documentElement.lang = state.lang;
  $("sw-dark").classList.toggle("sw-on", state.style === "dark");
  document.querySelectorAll<HTMLButtonElement>('[data-k="lang"] button').forEach((x) => x.classList.toggle("on", x.dataset.v === state.lang));
  document.querySelectorAll<HTMLElement>("[data-u]").forEach((el) => { const w = UI[el.dataset.u!]; if (w) el.textContent = w[en() ? 1 : 0]; });
  $("sb-cl").setAttribute("aria-label", W($("sb").classList.contains("mini") ? "expand" : "collapse"));
  $<HTMLInputElement>("ts").placeholder = W("search");
  $("dl").dataset.tip = W("export_set"); $("sw-dark").dataset.tip = W("dark");
}
function setting(k: "style" | "lang", v: string, remember = true) {
  if ((state as any)[k] === v) return;
  (state as any)[k] = v;
  if (remember) store.set(k === "style" ? "theme" : "lang", v);
  paintSettings();
  if (k === "lang" && state.point) $("s-name").textContent = siteName(state.point.name);
  if (state.site) (DATA.forEach(thumb), drawHero(), drawIndex(), ($<HTMLImageElement>("mini").src = thumbs.get("buildings") ?? ""), !$("lbx").hidden && drawLb());
  if (pv) k === "style" ? pv.setStyle() : pv.setLang();
}
$("sw-dark").addEventListener("click", () => setting("style", state.style === "dark" ? "paper" : "dark"));
document.querySelectorAll<HTMLButtonElement>('[data-k="lang"] button').forEach((b) => b.addEventListener("click", () => setting("lang", b.dataset.v!)));
// the machine's setting changes while the app is open (e.g. OS night mode at dusk): follow it unless the user chose
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
  if (!store.get("theme") && !params.get("theme")) setting("style", e.matches ? "dark" : "paper", false);
});
paintSettings();
// sidebar: collapse to icons, search sheets (Ctrl K)
$("sb-cl").addEventListener("click", () => {
  const mini = !$("sb").classList.contains("mini");
  $("sb").classList.toggle("mini", mini); document.body.classList.toggle("sb-mini", mini);
  store.set("sidebar", mini ? "mini" : "full");
  paintSettings();
});
if (store.get("sidebar") === "mini") $("sb").classList.add("mini"), document.body.classList.add("sb-mini");
const ts = $<HTMLInputElement>("ts");
ts.addEventListener("input", () => ((filt = ts.value), drawIndex()));
ts.addEventListener("keydown", (e) => {
  if (e.key === "Escape") (ts.value = ""), (filt = ""), drawIndex(), ts.blur();
  if (e.key === "Enter") { const b = $("idx").querySelector<HTMLButtonElement>(".ix"); if (b) b.click(), ts.blur(); }
});
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && document.body.dataset.st === "kq") {
    e.preventDefault();
    if ($("sb").classList.contains("mini")) $("sb-cl").click();
    ts.focus(); ts.select();
  }
});

// ---------- cut: 5 stages, shown in the panel while the workbench fills ----------
let geos: Geos | null = null;
const STAGES = ["Nạp bộ tính", "Tải + cắt khu đất", "Tính số tổng quan", "Vẽ tấm", "Thu nhỏ chỉ mục"];
function prog(i: number, extra = "", t0 = 0) {
  $("prog").innerHTML = STAGES.map((s, k) =>
    `<div class="stp ${k < i ? "ok" : k === i ? "now" : ""}"><i>${k < i ? "✓" : k + 1}</i>${s}${k === i && extra ? ` ${extra}` : ""}</div>`).join("") +
    (t0 ? `<span class="t">${((performance.now() - t0) / 1000).toFixed(1).replace(".", ",")} s</span>` : "");
}
const siteName = (name?: { vi: string; en: string }) =>
  name ? `${name[state.lang]}, ${en() ? "HCMC" : "TP.HCM"}` : en() ? "Selected point, HCMC" : "Điểm đã chọn, TP.HCM";
$("go").addEventListener("click", async () => {
  if (!state.point) return;
  const goBtn = $<HTMLButtonElement>("go");
  goBtn.disabled = true;
  const t0 = performance.now();
  const { lat, lon, name } = state.point, r = state.r;
  setHint(`Đang cắt trong vòng R ${r} m quanh ${ll(lat, lon)} · tấm nào xong hiện tấm đó.`);
  // workbench appears at once: empty sheet in the middle, progress in the panel
  const wasDx = mode === "dx";
  setMode("ht");
  setSt("cat");
  $("sheet").className = "sheet ske"; $("sheet").innerHTML = "";
  $("info").innerHTML = `<div class="lab">R ${r} m · ${ll(lat, lon)}</div><h2>${esc(siteName(name))}</h2>`;
  $("prog").hidden = false;
  $("facts").innerHTML = ""; $("idx").innerHTML = "";
  $("s-name").textContent = siteName(name); $("s-ll").textContent = `R ${r} m`; $<HTMLImageElement>("mini").removeAttribute("src");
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
    $("s-ll").title = `${lat.toFixed(4)} N · ${lon.toFixed(4)} E`;
    const tt = performance.now();
    for (let k = 0; k < DATA.length; k++) {
      prog(3, `${k + 1}/${DATA.length}`, t0); await frame();
      svgOf(DATA[k], k === 0); // first tile also validates the cut Site context against the schema
      if (DATA[k] === state.tile) $("sheet").className = "sheet", $("sheet").innerHTML = svgOf(state.tile);
    }
    const tileMs = Math.round(performance.now() - tt);
    prog(4, "", t0); await frame();
    DATA.forEach(thumb);
    $<HTMLImageElement>("mini").src = thumbs.get("buildings") ?? "";
    $("prog").hidden = true;
    drawHero(); drawIndex();
    const bytes = Object.values(stats.bytes).reduce((a, b) => a + b, 0);
    $("foot").textContent = `Khu đất ${id} · gói ${man.id} ${man.version} · tải ${(bytes / 1048576).toFixed(1).replace(".", ",")} MB · cắt ${stats.ms} ms · ${DATA.length} tấm ${tileMs} ms${tg ? ` · nạp GEOS ${tg} ms` : ""}.`;
    console.info("[cut]", id, JSON.stringify(stats), `tiles ${tileMs} ms`);
    setSt("kq");
    setHint();
    if (wasDx) setMode("dx");
  } catch (e: any) {
    console.error(e);
    setSt(state.site ? "kq" : "chon");
    setHint(`Lỗi khi cắt: ${e.message ?? e}`, true);
    if (state.site) say(`Lỗi khi cắt: ${e.message ?? e}`, true), drawHero(), drawIndex();
  } finally {
    $("prog").hidden = true;
    goBtn.disabled = false;
  }
});
// Đổi: back to the map to pick another site; the sheets stay until a new cut replaces them
$("edit").addEventListener("click", () => setSt("chon"));
$("back").addEventListener("click", () => state.site && setSt("kq"));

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
    if (k === "svg") saveSvg(state.tile);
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

// ---------- Proposal mode (B6; sidebar "Khối đề xuất"): Hiện trạng / Đề xuất ----------
let mode: "ht" | "dx" = "ht";
let pv: ProposalView | null = null;
function setMode(m: "ht" | "dx") {
  mode = m;
  document.body.dataset.mode = m;
  $("pro").hidden = m !== "dx";
  if (state.site) drawIndex();
  if (m === "dx" && state.site && !pv) {
    pv = new ProposalView($("pro"), {
      site: state.site, style: () => state.style, lang: () => state.lang, save, say, big: openLbWith, make3dm,
      link: (p) => encodeLink({ lat: state.point!.lat, lon: state.point!.lon, r: state.r, name: state.point!.name?.vi, p }),
    });
    if (pendingP) { pv.load(pendingP); pendingP = null; }
  }
}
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

// dev hook for automated checks: window.__iandm.pick(lon, lat, r, name?) then click "go"
(window as any).__iandm = {
  make3dm, json: () => pyDumps(state.site), state, go, svgOf, pv: () => pv, setMode, dataTiles: DATA,
  pick: (lon: number, lat: number, r?: number, name?: string) => {
    if (r) (rIn.value = String(r)), (state.r = r), ($("rv").textContent = `${r} m`);
    pick(lon, lat, name ? { vi: name, en: name } : undefined);
    map.jumpTo({ center: [lon, lat] });
  },
};
