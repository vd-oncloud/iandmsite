"""B8 gate: walk the new-user path in a real browser (Chromium via playwright) and screenshot every step.
Same steps on any dev server, so a clean clone (sample pack) and the lab copy (core pack) can be put side by side.
Run: py -3.12 scripts/b8_walk.py <outDir> [--url http://localhost:5178] [--q "le loi"]
Steps: 01 open · 02 point outside the pack · 03 search by name · 04 site chosen · 05 sheets · 06 index · 07 lightbox ·
08 Export set dialog (+ zip / png / 3dm / json saved as the browser saves them) · 09 Đề xuất sketch · 10 Chốt khối (+ 3dm
with the Proposal layer) · 10b Diagram (open, tick a layer, drag to reorder, export SVG: parses, no raster, one group per
layer) · 11 Dark + EN. Writes walk.json (timings, sizes, numbers shown, page errors). Exits 1 on any page error."""
import os, sys, json, re, time, zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from playwright.sync_api import sync_playwright

opt = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
url = opt("--url", os.environ.get("IANDM_URL", "http://localhost:5178").rstrip("/") + "/")
q = opt("--q", "le loi")
errors, rep = [], {"url": url}
W, H = 1280, 800

def shot(pg, name, top=None):
    if top: pg.evaluate(f"document.querySelector('{top}').scrollIntoView({{block:'start'}})")
    pg.wait_for_timeout(400)
    pg.screenshot(path=str(out / f"{name}.png"))

def tile(pg, t):
    """Open a sheet from the sidebar as a user does: open its group first when the group is folded."""
    if not pg.is_visible(f'#idx .ix[data-t="{t}"]'):
        pg.click(f'#idx .ni.grp:has(+ .sub .ix[data-t="{t}"])')
    pg.click(f'#idx .ix[data-t="{t}"]')

def save_dl(pg, click, sub=""):
    with pg.expect_download(timeout=180000) as dl:
        click()
    f = out / "tai" / sub / dl.value.suggested_filename
    f.parent.mkdir(parents=True, exist_ok=True)
    dl.value.save_as(str(f))
    return f

with sync_playwright() as p:
    br = p.chromium.launch()
    # the app opens as the machine is set (light/dark, language): pin a Vietnamese, light machine
    pg = br.new_page(viewport=dict(width=W, height=H), accept_downloads=True, device_scale_factor=1, locale="vi-VN", color_scheme="light")
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: m.type == "error" and errors.append("console: " + m.text))
    t = time.perf_counter()
    pg.goto(url, wait_until="networkidle")
    pg.wait_for_function("window.__iandm !== undefined", timeout=30000)
    pg.wait_for_timeout(1500)  # basemap tiles
    rep["mo_trang_s"] = round(time.perf_counter() - t, 2)
    rep["chips"] = pg.eval_on_selector_all("#chips button", "els => els.map(e => e.textContent + (e.disabled ? ' [khoá]' : ''))")
    rep["goi"] = pg.inner_text("#pack")
    shot(pg, "01_mo-trang")

    # 02 a point outside the pack (Thủ Đức), as a click on the map would do
    pg.evaluate("window.__iandm.pick(106.7700, 10.8500)")
    pg.wait_for_timeout(300)
    rep["ngoai_goi"] = pg.inner_text("#hint")
    shot(pg, "02_diem-ngoai-goi")

    # 03 search by name, no accents
    pg.fill("#q", q)
    pg.click("#find")
    pg.wait_for_timeout(300)
    if pg.is_hidden("#hits"):
        pg.type("#q", " ")
        pg.wait_for_timeout(300)
    rep["tim"] = pg.eval_on_selector_all("#hits li", "els => els.slice(0, 6).map(e => e.innerText.replace(/\\n/g, ' '))")
    shot(pg, "03_tim-ten")
    if rep["tim"]:
        pg.click("#hits li >> nth=0")
    else:
        pg.click('#chips button:has-text("Bến Thành")')
    pg.wait_for_timeout(800)
    rep["khu_dat"] = pg.inner_text("#tag")
    shot(pg, "04_da-chon")

    # 05 Tạo tấm phân tích
    t = time.perf_counter()
    pg.click("#go")
    pg.wait_for_function("document.body.dataset.st === 'kq' || document.querySelector('#hint').classList.contains('err')", timeout=180000)
    rep["tao_tam_s"] = round(time.perf_counter() - t, 2)
    if pg.evaluate("document.querySelector('#hint').classList.contains('err')"):
        rep["loi_cat"] = pg.inner_text("#hint")
    pg.wait_for_timeout(1000)
    rep["site"] = pg.evaluate("(() => { const s = window.__iandm.state.site; return { id: s.id, buildings: s.buildings?.features?.length ?? s.buildings?.length }; })()")
    rep["facts"] = pg.inner_text("#facts").replace("\n", " · ")
    shot(pg, "05_tam-dau", "#res")
    # 06 the index of all sheets
    pg.evaluate("document.querySelector('#idx').scrollIntoView({block:'center'})")
    pg.wait_for_timeout(500)
    rep["so_tam_chi_muc"] = pg.eval_on_selector_all("#idx .ix", "els => els.length")
    pg.screenshot(path=str(out / "06_chi-muc.png"))
    # 06b the last two sheets (B6 Tổng quan, Bóng đổ) clicked in the index as a user would
    for t_id in ["overview", "shadow"]:
        n_err = len(errors)
        tile(pg, t_id)
        pg.wait_for_timeout(900)
        rep[f"bam_{t_id}"] = {"loi_moi": errors[n_err:], "tieu_de_panel": pg.inner_text("#info h2") if pg.query_selector("#info h2") else None}
    shot(pg, "06b_tam-18", "#res")
    # 07 lightbox on Sun hours
    tile(pg, "sun")
    pg.evaluate("document.querySelector('#res').scrollIntoView({block:'start'})")
    pg.click("#sheet")
    pg.wait_for_timeout(800)
    shot(pg, "07_xem-lon")
    pg.keyboard.press("Escape")
    tile(pg, "buildings")

    # 08 Export set dialog (pick sheets + format + model / data) + every kind of download
    pg.evaluate("document.querySelector('#res').scrollIntoView({block:'start'})")
    pg.click("#dl")
    pg.wait_for_selector("#xuat:not([hidden])")
    shot(pg, "08_hop-xuat")
    rep["hop_xuat"] = {"tam": pg.eval_on_selector_all("#x-tiles input:checked", "els => els.length"),
                       "tom_tat": pg.eval_on_selector_all("#x-sum li", "els => els.map(e => e.innerText)"), "nut": pg.inner_text("#x-go")}
    # case: [sheets: all | cur | none] · format · extras → expected file
    CASES = {"zip": ("all", "svg", [], ".zip"), "png": ("cur", "png", [], ".png"), "3dm": ("none", "svg", ["3dm"], ".3dm"), "json": ("none", "svg", ["json"], ".json")}
    tai = {}
    for k, (sheets, fmt, extras, ext) in CASES.items():
        if pg.is_hidden("#xuat"): pg.click("#dl")
        pg.click(f'#xuat [data-x="{sheets}"]')
        pg.click(f'#xuat [data-fmt="{fmt}"]')
        for e in ("3dm", "json"):
            if pg.is_checked(f'#xuat [data-xe="{e}"]') != (e in extras): pg.click(f'#xuat [data-xe="{e}"]')
        t = time.perf_counter()
        f = save_dl(pg, lambda: pg.click("#x-go"))
        tai[k] = {"file": f.name, "MB": round(f.stat().st_size / 1048576, 2), "s": round(time.perf_counter() - t, 1)}
        if not f.name.endswith(ext): errors.append(f"export {k}: {f.name} is not {ext}")
        if k == "zip":
            names = zipfile.ZipFile(f).namelist()
            tai[k]["so_file"] = len(names)
            if len(names) != 22: errors.append(f"export zip: {len(names)} files, want 22")
    rep["tai"] = tai

    # 09 Đề xuất: boundary by clicks + one box on the big plan (⇄), as a user sketches; back to the big 3D view
    pg.click('button.ni[data-m="dx"]')  # sidebar · Design · Proposed massing
    pg.wait_for_function("window.__iandm.pv() && window.__iandm.pv().s3", timeout=60000)
    pg.wait_for_selector(".pe-svg")
    pg.click("#pe-swap"); pg.wait_for_timeout(300)
    box = pg.query_selector("#pe-canvas").bounding_box()
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    pg.click('#pe-tools button[data-t="ranh"]')
    pts = [(-70, -50), (70, -55), (75, 50), (-65, 48)]
    for dx, dy in pts:
        pg.mouse.click(cx + dx, cy + dy); pg.wait_for_timeout(80)
    pg.mouse.click(cx + pts[0][0], cy + pts[0][1])
    pg.click('#pe-tools button[data-t="box"]')
    pg.mouse.click(cx, cy)
    pg.wait_for_timeout(300)
    pg.click("#pe-swap"); pg.wait_for_timeout(300)
    rep["phac_so_bo"] = pg.eval_on_selector_all('[data-o="kv"] > div', "els => els.map(e => e.innerText.replace(/\\n/g, ' '))")
    rep["phac_khoi"] = pg.evaluate("window.__iandm.pv().p.masses.length")
    if rep["phac_khoi"] < 1: errors.append("proposal: no mass after the box click")
    shot(pg, "09_de-xuat-phac")
    # 10 Chốt khối → 4 sheets recomputed with the mass, .3dm with the Proposal layer
    t = time.perf_counter()
    pg.click('.pe-card button[data-a="lock"]')
    pg.wait_for_selector(".pe-card .thumbs", timeout=120000)
    rep["chot_s"] = round(time.perf_counter() - t, 2)
    rep["chot_kv"] = pg.eval_on_selector_all(".pe-card .met > div", "els => els.map(e => e.innerText.replace(/\\n/g, ' '))")
    pg.mouse.move(1, H - 1)
    shot(pg, "10_de-xuat-chot")
    f = save_dl(pg, lambda: pg.click('.pe-card button[data-a="3dm"]'), "de-xuat")
    rep["tai_de_xuat_3dm"] = {"file": f.name, "MB": round(f.stat().st_size / 1048576, 2)}

    # 10b Diagram tách lớp: open from the sidebar, tick Sun hours, drag the ground plate to the top, export SVG
    t = time.perf_counter()
    pg.click('#nav .ni[data-m="dg"]' if pg.query_selector('#nav .ni[data-m="dg"]') else '.ni[data-m="dg"]')
    pg.wait_for_function("window.__iandm.dv() && window.__iandm.dv().ready > 0", timeout=60000)
    rep["dg_mo_s"] = round(time.perf_counter() - t, 2)
    r0 = pg.evaluate("window.__iandm.dv().ready")
    pg.click('#dg-av [data-add="sun"]')
    pg.wait_for_function(f"window.__iandm.dv().ready > {r0}", timeout=60000)
    r0 = pg.evaluate("window.__iandm.dv().ready")
    pg.drag_and_drop('#dg-act li[data-k="ground"]', '#dg-act li:first-child')
    pg.wait_for_function(f"window.__iandm.dv().ready > {r0}", timeout=60000)
    keys = pg.evaluate("window.__iandm.dv().keys.slice()")
    rep["dg_lop"] = keys
    if keys[:2] != ["ground", "sun"]: errors.append(f"diagram: tick + drag gave {keys}, want ground, sun on top")
    pg.mouse.move(1, H - 1)
    shot(pg, "10b_diagram")
    pg.click("#dg-x")
    f = save_dl(pg, lambda: pg.click('#dg-menu button[data-x="svg"]'), "diagram")
    try:
        root = ET.parse(f).getroot()
        ns = "{http://www.w3.org/2000/svg}"
        imgs = len(root.findall(f".//{ns}image"))
        groups = [g.get("id") for g in root.findall(f"{ns}g") if re.match(r"L\d\d_", g.get("id") or "")]
        rep["tai_diagram_svg"] = {"file": f.name, "KB": round(f.stat().st_size / 1024), "image": imgs, "nhom_lop": groups}
        if imgs: errors.append(f"diagram svg: {imgs} <image>")
        if len(groups) != len(keys): errors.append(f"diagram svg: {len(groups)} layer groups, want {len(keys)}")
    except ET.ParseError as e:
        errors.append(f"diagram svg: not XML ({e})")

    # 11 Dark + EN (Hiện trạng)
    tile(pg, "height")  # a sheet in the sidebar leaves Đề xuất
    pg.click("#sw-dark")
    pg.click('#ln [data-k="lang"] button[data-v="en"]')
    shot(pg, "11_dark-en", "#res")
    br.close()

rep["loi_trang"] = errors
(out / "walk.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps({k: rep[k] for k in rep if k in ("mo_trang_s", "tao_tam_s", "site", "so_tam_chi_muc", "tai", "chot_s", "tai_de_xuat_3dm", "tai_diagram_svg", "loi_trang")}, ensure_ascii=False))
sys.exit(1 if errors else 0)
