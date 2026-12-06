"""B8 gate: walk the new-user path in a real browser (Chromium via playwright) and screenshot every step.
Same steps on any dev server, so a clean clone (sample pack) and the lab copy (core pack) can be put side by side.
Run: py -3.12 scripts/b8_walk.py <outDir> [--url http://localhost:5178] [--q "le loi"]
Steps: 01 open · 02 point outside the pack · 03 search by name · 04 site chosen · 05 sheets · 06 index · 07 lightbox ·
08 Export set dialog (+ zip / png / 3dm / json saved as the browser saves them) · 09 Đề xuất sketch · 10 Chốt khối (+ 3dm
with the Proposal layer) · 10b Diagram (open, tick a layer, drag to reorder, export SVG: parses, no raster, one group per
layer) · 11 Dark + EN (0 Vietnamese left).
Square frame, a second user (B10 session 8): 12 pick Vuông + Analyse (square sheets) · 13 Đề xuất on the square: sketch →
Chốt (4 sheets) → "Link" button (&frame=square) · 14 the link opened in a new tab: same frame, masses, 4 sheets and link,
byte for byte · 15 Diagram on the square (SVG: square plates, one group per layer) · 16 VI → EN half way (diagram, a
sheet, Đề xuất): 0 Vietnamese left on screen. Step 02 also checks the card "Khu này chưa có dữ liệu".
Writes walk.json (timings, sizes, numbers shown, page errors). Exits 1 on any page error or failed check."""
import os, sys, json, re, time, zipfile, hashlib
import xml.etree.ElementTree as ET
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.path.insert(0, str(Path(__file__).parent))
from b10_ui_check import JS as TEXTS, ATTRS, ROOTS, ALLOW, VI  # the EN scan of the interface check: same text nodes, same proper nouns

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

def vi_left(pg, where):
    """Vietnamese letters left on screen in EN (text nodes, placeholder / title / aria-label / tooltip); place names allowed."""
    items = pg.evaluate(TEXTS, [ROOTS, ALLOW])
    left = [f"{where}: {it['txt']!r} [{it['where']}]" for it in items if VI.search(it["txt"]) and not it["proper"]]
    left += [f"{where}: {v!r} [{w} {a}]" for a, v, w in pg.evaluate(ATTRS, ALLOW) if VI.search(v)]
    return left

def sketch(pg):
    """Boundary by clicks + one box on the big plan (⇄), as a user sketches; back to the big 3D view."""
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

def svg_check(f, n_layers, tag):
    """Exported diagram SVG: parses, no raster, one <g id="Lnn_…"> per layer."""
    try:
        root = ET.parse(f).getroot()
        ns = "{http://www.w3.org/2000/svg}"
        imgs = len(root.findall(f".//{ns}image"))
        groups = [g.get("id") for g in root.findall(f"{ns}g") if re.match(r"L\d\d_", g.get("id") or "")]
        if imgs: errors.append(f"{tag} svg: {imgs} <image>")
        if len(groups) != n_layers: errors.append(f"{tag} svg: {len(groups)} layer groups, want {n_layers}")
        return {"file": f.name, "KB": round(f.stat().st_size / 1024), "image": imgs, "nhom_lop": groups}
    except ET.ParseError as e:
        errors.append(f"{tag} svg: not XML ({e})")
        return {"file": f.name, "loi": str(e)}

PRO = ["overview", "height", "sun", "density"]  # the 4 sheets of Chốt khối (app/proposal/view.ts PRO_TILES)
SHA = "(ids) => Promise.all(ids.map(async (id) => { const b = new TextEncoder().encode(window.__iandm.pv().svgOf(id)); const h = await crypto.subtle.digest('SHA-256', b); return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join(''); }))"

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
    nd = pg.is_visible("#nd") and pg.inner_text("#nd")
    rep["the_chua_co"] = {"hien": bool(nd), "tieu_de": nd.split("\n")[0] if nd else None, "lenh": pg.inner_text("#nd-cmd") if nd else None,
                          "phan_tich_khoa": pg.is_disabled("#go")}
    if not nd or "Khu này chưa có dữ liệu" not in nd: errors.append(f"point outside the pack: no card 'Khu này chưa có dữ liệu' ({nd!r})")
    if "--tam 106.770,10.850" not in (rep["the_chua_co"]["lenh"] or ""): errors.append(f"no-data card: command {rep['the_chua_co']['lenh']!r}")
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
    sketch(pg)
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

    # 10a v0.2.1: every step moves on with the orange button in the same place (2 → 3 "Compare", 3 → back to 4 sheets)
    pg.click('.pe-card .go[data-a="cmp"]')
    pg.wait_for_selector('.pe-card .go[data-a="shadow-svg"]', timeout=20000)
    rep["buoc3_nut_cam"] = pg.inner_text('.pe-card .go')
    pg.mouse.move(1, H - 1)
    shot(pg, "10a_so-sanh")
    pg.click('.pe-card button[data-a="back4"]')
    pg.wait_for_selector('.pe-card .go[data-a="cmp"]', timeout=20000)
    rep["buoc2_nut_cam"] = pg.inner_text('.pe-card .go')
    seps = pg.evaluate("[...document.querySelectorAll('#pe-tools > *')].map(e => e.tagName === 'I' ? '|' : (e.dataset.t || e.dataset.a)).join(' ')")
    rep["thanh_cong_cu"] = seps
    if not seps.startswith("sel | ranh | box poly h | del"): errors.append(f"toolbar groups: {seps}")

    # 10c v0.2.1: All sheets — 2 rows of the 18 sheets, a click opens the sheet
    pg.click('.ni[data-m="dx"]')  # leave Proposal
    pg.click('#idx [data-all]')
    pg.wait_for_selector('#all:not([hidden]) .ac', timeout=20000)
    n_ac = pg.eval_on_selector_all('#all .ac', "els => els.length")
    rows = pg.eval_on_selector_all('#all .ac', "els => new Set(els.map(e => Math.round(e.getBoundingClientRect().top))).size")
    fits = pg.evaluate("(() => { const r = document.querySelector('#all .all-gr').getBoundingClientRect(); return r.bottom <= innerHeight && [...document.querySelectorAll('#all .ac')].every(e => e.getBoundingClientRect().bottom <= innerHeight) })()")
    rep["toan_bo_tam"] = {"tam": n_ac, "hang": rows, "vua_man": fits}
    if n_ac != 18 or rows != 2 or not fits: errors.append(f"all sheets: {rep['toan_bo_tam']}")
    pg.mouse.move(1, H - 1)
    shot(pg, "10c_toan-bo-tam")
    pg.click('#all .ac[data-t="height"]')
    pg.wait_for_selector('#all', state="hidden", timeout=10000)
    if pg.evaluate("window.__iandm.state.tile") != "height": errors.append("all sheets: click did not open the sheet")

    # 10b Diagram tách lớp: open from the sidebar, tick Sun hours (lands under the buildings, auto order), export SVG
    t = time.perf_counter()
    pg.click('#nav .ni[data-m="dg"]' if pg.query_selector('#nav .ni[data-m="dg"]') else '.ni[data-m="dg"]')
    pg.wait_for_function("window.__iandm.dv() && window.__iandm.dv().ready > 0", timeout=60000)
    rep["dg_mo_s"] = round(time.perf_counter() - t, 2)
    r0 = pg.evaluate("window.__iandm.dv().ready")
    pg.click('#dg-av [data-add="sun"]')
    pg.wait_for_function(f"window.__iandm.dv().ready > {r0}", timeout=60000)
    # v0.2.1: no drag — layers sit in a fixed order (massing › buildings › analysis › streets › nature › ground)
    keys = pg.evaluate("window.__iandm.dv().keys.slice()")
    rep["dg_thu_tu_dung"] = keys == ["bld", "sun", "roads", "green", "ground"]
    if not rep["dg_thu_tu_dung"]: errors.append(f"diagram order {keys}")
    rep["dg_lop"] = keys
    pg.mouse.move(1, H - 1)
    shot(pg, "10b_diagram")
    pg.click("#dg-x")
    f = save_dl(pg, lambda: pg.click('#dg-menu button[data-x="svg"]'), "diagram")
    rep["tai_diagram_svg"] = svg_check(f, len(keys), "diagram")

    # 11 Dark + EN (Hiện trạng)
    tile(pg, "height")  # a sheet in the sidebar leaves Đề xuất
    pg.click("#sw-dark")
    pg.click('#ln [data-k="lang"] button[data-v="en"]')
    shot(pg, "11_dark-en", "#res")
    rep["en_sot_11"] = vi_left(pg, "11")
    errors += [f"EN, Vietnamese left: {v}" for v in rep["en_sot_11"]]

    # ---- a second user: Square frame, Proposal + link, Diagram, VI → EN half way ----
    ctx = br.new_context(viewport=dict(width=W, height=H), accept_downloads=True, device_scale_factor=1, locale="vi-VN", color_scheme="light")
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=url.rstrip("/"))  # the "Link" button copies to the clipboard
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("sq pageerror: " + str(e)))
    pg.on("console", lambda m: m.type == "error" and errors.append("sq console: " + m.text))
    pg.goto(url, wait_until="networkidle")
    pg.wait_for_function("window.__iandm !== undefined", timeout=30000)
    pg.wait_for_timeout(1000)
    # 12 Vuông on the pick card, search by name, Analyse
    pg.click("#fr-square")
    pg.fill("#q", q); pg.click("#find"); pg.wait_for_timeout(300)
    if pg.is_hidden("#hits"):
        pg.type("#q", " "); pg.wait_for_timeout(300)
    pg.click("#hits li >> nth=0") if pg.is_visible("#hits li >> nth=0") else pg.click('#chips button:has-text("Bến Thành")')
    pg.wait_for_timeout(600)
    rep["vuong_co"] = pg.inner_text("#rv")
    t = time.perf_counter()
    pg.click("#go")
    pg.wait_for_function("document.body.dataset.st === 'kq' || document.querySelector('#hint').classList.contains('err')", timeout=180000)
    rep["vuong_tao_tam_s"] = round(time.perf_counter() - t, 2)
    pg.wait_for_timeout(1000)
    fr = pg.evaluate("window.__iandm.state.site.frame")
    rep["vuong_khung"] = fr
    if fr.get("shape") != "square": errors.append(f"square: site frame {fr}")
    shot(pg, "12_vuong-tam", "#res")
    # 13 Đề xuất on the square: sketch, Chốt → 4 sheets, "Link" button
    pg.click('button.ni[data-m="dx"]')
    pg.wait_for_function("window.__iandm.pv() && window.__iandm.pv().s3", timeout=60000)
    sketch(pg)
    if pg.evaluate("window.__iandm.pv().p.masses.length") < 1: errors.append("square proposal: no mass after the box click")
    t = time.perf_counter()
    pg.click('.pe-card button[data-a="lock"]')
    pg.wait_for_selector(".pe-card .thumbs", timeout=120000)
    rep["vuong_chot_s"] = round(time.perf_counter() - t, 2)
    pg.wait_for_function("window.__iandm.pv().res && window.__iandm.pv().res.stats", timeout=60000)
    n_th = pg.eval_on_selector_all(".pe-card .thumbs .th", "els => els.length")
    rep["vuong_chot_kv"] = pg.eval_on_selector_all(".pe-card .met > div", "els => els.map(e => e.innerText.replace(/\\n/g, ' '))")
    if n_th != 4: errors.append(f"square lock: {n_th} sheets, want 4")
    pg.mouse.move(1, H - 1)
    shot(pg, "13_vuong-de-xuat-chot")
    pg.click('.pe-card button[data-a="link"]')
    pg.wait_for_function("location.search.includes('p=')", timeout=30000)
    link = pg.evaluate("location.href")
    clip = pg.evaluate("navigator.clipboard.readText()")
    if clip != link: errors.append("square link: clipboard differs from the address bar")
    if "frame=square" not in link: errors.append(f"square link: no frame=square ({link[:80]}…)")
    want = {"masses": pg.evaluate("JSON.stringify(window.__iandm.pv().p)"), "svg": pg.evaluate(SHA, PRO)}
    # 14 the link in a new tab: same frame, Proposal, 4 sheets and link, byte for byte
    p2 = ctx.new_page()
    p2.on("pageerror", lambda e: errors.append("link pageerror: " + str(e)))
    p2.on("console", lambda m: m.type == "error" and errors.append("link console: " + m.text))
    t = time.perf_counter()
    p2.goto(link, wait_until="networkidle")
    p2.wait_for_function("window.__iandm && window.__iandm.pv() && window.__iandm.pv().res && window.__iandm.pv().res.stats && document.querySelector('.pe-card .thumbs')", timeout=180000)
    got = {"masses": p2.evaluate("JSON.stringify(window.__iandm.pv().p)"), "svg": p2.evaluate(SHA, PRO)}
    link2 = p2.evaluate("window.__iandm.pv().h.link(window.__iandm.pv().doc())")
    fr2 = p2.evaluate("window.__iandm.state.site.frame")
    rep["vuong_link"] = {"ky_tu": len(link), "mo_lai_s": round(time.perf_counter() - t, 1), "khung": fr2.get("shape"),
                         "de_xuat": "khớp" if got["masses"] == want["masses"] else "KHÁC",
                         "tam": {k: ("khớp" if a == b else "KHÁC") for k, a, b in zip(PRO, want["svg"], got["svg"])},
                         "sha": dict(zip(PRO, [h[:12] for h in got["svg"]])), "link_lai": "khớp" if link2 == link else "KHÁC"}
    if fr2 != fr: errors.append(f"square link: frame {fr2} ≠ {fr}")
    if got != want: errors.append(f"square link: reopened Proposal / sheets differ {rep['vuong_link']}")
    if link2 != link: errors.append("square link: the reopened page gives another link")
    p2.mouse.move(1, H - 1)
    p2.screenshot(path=str(out / "14_vuong-link-mo-lai.png"))
    p2.close()
    # 15 Diagram on the square (with the locked Proposal): SVG with square plates
    pg.click('.ni[data-m="dg"]')
    pg.wait_for_function("window.__iandm.dv() && window.__iandm.dv().ready > 0", timeout=60000)
    keys = pg.evaluate("window.__iandm.dv().keys.slice()")
    rep["vuong_dg_lop"] = keys
    pg.mouse.move(1, H - 1)
    shot(pg, "15_vuong-diagram")
    pg.click("#dg-x")
    f = save_dl(pg, lambda: pg.click('#dg-menu button[data-x="svg"]'), "diagram-vuong")
    rep["tai_diagram_vuong_svg"] = svg_check(f, len(keys), "square diagram")
    if "800 × 800 m" not in f.read_text(encoding="utf-8"): errors.append("square diagram svg: no '800 × 800 m'")
    pg.keyboard.press("Escape")
    # 16 VI → EN half way: the diagram repaints, then a sheet, then Đề xuất (locked)
    pg.click('#ln [data-k="lang"] button[data-v="en"]')
    pg.wait_for_timeout(800)
    en = vi_left(pg, "16a diagram")
    shot(pg, "16a_en-diagram")
    tile(pg, "sun"); pg.wait_for_timeout(800)
    en += vi_left(pg, "16b sheet")
    shot(pg, "16b_en-tam", "#res")
    pg.click('button.ni[data-m="dx"]')
    pg.wait_for_selector(".pe-card", timeout=60000); pg.wait_for_timeout(800)
    pg.mouse.move(1, H - 1)
    en += vi_left(pg, "16c proposal")
    shot(pg, "16c_en-de-xuat")
    rep["en_sot_16"] = en
    errors += [f"EN half way, Vietnamese left: {v}" for v in en]
    ctx.close()
    br.close()

rep["loi_trang"] = errors
(out / "walk.json").write_text(json.dumps(rep, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps({k: rep[k] for k in rep if k in ("mo_trang_s", "tao_tam_s", "site", "so_tam_chi_muc", "tai", "chot_s", "tai_de_xuat_3dm", "tai_diagram_svg", "the_chua_co", "vuong_chot_s", "vuong_link", "tai_diagram_vuong_svg", "loi_trang")}, ensure_ascii=False))
sys.exit(1 if errors else 0)
