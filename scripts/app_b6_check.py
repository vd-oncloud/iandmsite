"""Proposal end-to-end in a real browser (Chromium via playwright) against the dev server (npm run dev → :5178): cut a site,
open Proposed massing, sketch with the mouse on the big plan (boundary by clicks, box by click, drag, corner resize,
rotate), measure each pointer move (C1 ≤ 100 ms: numbers + plan + 3D), orbit the 3D view (frame times), load a Proposal,
Lock (4 tiles, each ≤ 5 s), hour slider, Compare, Edit massing, reopen the ?p= link; screenshots of each step.
Run: py -3.12 scripts/app_b6_check.py <outDir> <lon> <lat> [r] [--style dark] [--proposal file.json] [--chip "Bến Thành"]
Exits 1 on any page / console error or a limit missed."""
import os, sys, json, time
from pathlib import Path
from playwright.sync_api import sync_playwright

APP = os.environ.get("IANDM_URL", "http://localhost:5178").rstrip("/") + "/"  # dev server; IANDM_URL for a worktree on another port
C1_MS, TILE_MS = 100, 5000

args = [a for i, a in enumerate(sys.argv[1:], 1) if not a.startswith("--") and not sys.argv[i - 1].startswith("--")]
opt = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
style = opt("--style") or "paper"
out = Path(args[0]); out.mkdir(parents=True, exist_ok=True)
lon, lat = float(args[1]), float(args[2]); r = int(args[3]) if len(args) > 3 else 400
prop = json.loads(Path(opt("--proposal")).read_text(encoding="utf-8")) if opt("--proposal") else None
errors, rep = [], {}
PV = "window.__iandm.pv()"
raf2 = "new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))"
mets = lambda pg: pg.eval_on_selector_all(".pe-card .met > div", "els => els.map(e => e.innerText.replace(/\\n/g, ' '))")


def orbit(pg, key):
    """Left-drag on empty ground of the big 3D view, 30 steps: CPU time per frame (three render) + wall time per step."""
    box = pg.query_selector(".pe-3d").bounding_box()
    x, y = box["x"] + box["width"] * 0.42, box["y"] + box["height"] * 0.16  # far ground / sky: no mass under the pointer
    pg.evaluate(f"{PV}.s3.frames = []")
    pg.mouse.move(x, y); pg.mouse.down()
    t = time.perf_counter()
    for i in range(30):
        pg.mouse.move(x + i * 8, y + i * 2); pg.evaluate(raf2)
    pg.mouse.up()
    wall = (time.perf_counter() - t) * 1000 / 30
    f = pg.evaluate(f"{PV}.s3.frames.slice()")
    rep[key] = {"khung": len(f), "max_ms": round(max(f), 1) if f else None, "tb_ms": round(sum(f) / len(f), 1) if f else None, "wall_ms_moi_buoc": round(wall, 1),
                "tam_giac": pg.evaluate(f"{PV}.s3.r.info.render.triangles")}
    if not f: errors.append(f"{key}: no frames rendered while orbiting")
    pg.evaluate(f"{PV}.s3.home()")


with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport=dict(width=1440, height=900), accept_downloads=True, device_scale_factor=1)
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: m.type == "error" and errors.append("console: " + m.text))
    pg.goto(f"{APP}?theme={style}&lang=vi", wait_until="networkidle")
    pg.wait_for_function("window.__iandm !== undefined", timeout=30000)
    chip = opt("--chip")
    if chip: pg.click(f'#chips button:has-text("{chip}")')
    else: pg.evaluate(f"window.__iandm.pick({lon}, {lat}, {r})")
    pg.click("#go")
    pg.wait_for_function("document.body.dataset.st === 'kq' || document.querySelector('#hint').classList.contains('err')", timeout=180000)
    pg.click('button.ni[data-m="dx"]')
    pg.wait_for_function(f"{PV} && {PV}.s3", timeout=60000)
    pg.wait_for_selector(".pe-svg")
    # the plan big (⇄), sketch on it
    pg.click("#pe-swap"); pg.evaluate(raf2); pg.wait_for_timeout(200)
    rep["khung_lon"] = pg.evaluate("document.querySelector('.pro').dataset.big")
    box = pg.query_selector("#pe-canvas").bounding_box()
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    # 1) boundary by 4 clicks + click on the first vertex
    pg.click('#pe-tools button[data-t="ranh"]')
    pts = [(-90, -60), (90, -70), (95, 65), (-85, 60)]
    for dx, dy in pts:
        pg.mouse.click(cx + dx, cy + dy); pg.wait_for_timeout(60)
    pg.mouse.click(cx + pts[0][0], cy + pts[0][1])
    pg.wait_for_timeout(100)
    rep["ranh_dinh"] = pg.evaluate(f"{PV}.p.boundary?.coordinates[0].length - 1")
    # 2) a box by one click, then drag it, resize from a corner, rotate — every move redraws numbers + plan + 3D
    pg.click('#pe-tools button[data-t="box"]')
    pg.mouse.click(cx - 20, cy)
    pg.wait_for_timeout(100)
    pg.evaluate(f"{PV}.ed.maxDragMs = 0")
    m = pg.query_selector('.pe-svg [data-m="m1"]').bounding_box()
    mx, my = m["x"] + m["width"] / 2, m["y"] + m["height"] / 2
    pg.mouse.move(mx, my); pg.mouse.down()
    t = time.perf_counter()
    for i in range(30):
        pg.mouse.move(mx + i * 2, my + i); pg.wait_for_timeout(16)
    pg.mouse.up()
    rep["keo_wall_ms_moi_buoc"] = round((time.perf_counter() - t) * 1000 / 30, 1)
    rep["keo_max_ms"] = round(pg.evaluate(f"{PV}.ed.maxDragMs"), 1)
    c = pg.query_selector('.pe-svg [data-h="c2"]').bounding_box()
    pg.mouse.move(c["x"] + 4, c["y"] + 4); pg.mouse.down()
    for i in range(10):
        pg.mouse.move(c["x"] + 4 + i * 3, c["y"] + 4 - i * 2); pg.wait_for_timeout(16)
    pg.mouse.up()
    k = pg.query_selector('.pe-svg [data-h="rot"]').bounding_box()
    pg.mouse.move(k["x"] + 6, k["y"] + 6); pg.mouse.down()
    for i in range(8):
        pg.mouse.move(k["x"] + 6 + i * 4, k["y"] + 6 + i); pg.wait_for_timeout(16)
    pg.mouse.up()
    rep["khoi_m1"] = pg.evaluate(f"JSON.stringify({PV}.p.masses[0])")
    rep["keo_max_ms_ca_3"] = round(pg.evaluate(f"{PV}.ed.maxDragMs"), 1)
    rep["so_lieu_ms"] = round(pg.evaluate(f"{PV}.numsMs"), 1)
    rep["cap_nhat_3d_ms"] = round(pg.evaluate(f"{PV}.s3.updMs"), 1)
    if rep["keo_max_ms_ca_3"] > C1_MS: errors.append(f"C1: drag {rep['keo_max_ms_ca_3']} ms > {C1_MS}")
    if rep["ranh_dinh"] != 4: errors.append(f"boundary: {rep['ranh_dinh']} vertices, want 4")
    # 3) the given Proposal (or keep the sketch), select the tallest mass; 3D big again, orbit it
    if prop:
        pg.evaluate(f"{PV}.load({json.dumps(prop)})")
        pg.wait_for_timeout(200)
        pg.evaluate(f"(() => {{ const v = {PV}; const m = [...v.p.masses].sort((a, b) => (b.floors ?? 0) - (a.floors ?? 0))[0]; v.ed.select(m.id); }})()")
    pg.click("#pe-swap"); pg.evaluate(raf2); pg.wait_for_timeout(300)
    orbit(pg, "xoay_3d_phac")
    pg.wait_for_timeout(200); pg.mouse.move(1, 899)
    pg.screenshot(path=str(out / f"1_phac_{style}.png"))
    rep["so_bo"] = pg.eval_on_selector_all('[data-o="kv"] > div', "els => els.map(e => e.innerText.replace(/\\n/g, ' '))")
    # 4) Lock
    t = time.perf_counter()
    pg.click('.pe-card button[data-a="lock"]')
    try:
        pg.wait_for_selector(".pe-card .thumbs", timeout=60000)
    except Exception:
        pg.screenshot(path=str(out / "loi_chot.png"))
        print(json.dumps(rep, ensure_ascii=False, indent=1)); print("loi:", errors, pg.inner_text("#status")); sys.exit(1)
    rep["chot_wall_s"] = round(time.perf_counter() - t, 2)
    rep["chot_ms"] = pg.evaluate(f"{PV}.res.ms")
    rep["chot_kv"] = mets(pg)
    slow = {k: v for k, v in rep["chot_ms"].items() if k != "sunAround" and v > TILE_MS}
    if slow: errors.append(f"lock: tiles over {TILE_MS} ms {slow}")
    if len(rep["chot_ms"]) < 4: errors.append(f"lock: {len(rep['chot_ms'])} timings, want 4 tiles")
    pg.wait_for_timeout(400); pg.mouse.move(1, 899)
    pg.screenshot(path=str(out / f"2_chot_{style}.png"))
    orbit(pg, "xoay_3d_chot")  # with the real sun + shadows
    # hour slider: redraw time per step
    times = []
    for h in [9, 11, 13, 15]:
        t = time.perf_counter()
        pg.evaluate(f"(() => {{ const i = document.querySelector('#pe-hour'); i.value = {h}; i.dispatchEvent(new Event('input')); }})()")
        pg.evaluate(raf2)
        times.append(round((time.perf_counter() - t) * 1000))
    rep["gio_ms"] = times
    for tile in ["height", "sun", "density"]:
        pg.click(f'.pe-card .th[data-tile="{tile}"]')
        rep[f"kv_{tile}"] = mets(pg)
    pg.click('.pe-card .th[data-tile="overview"]')
    # .3dm with the Proposal layer (download as a user would) + the link of the locked Proposal
    with pg.expect_download(timeout=120000) as dl:
        pg.click('.pe-card button[data-a="3dm"]')
    f3 = out / dl.value.suggested_filename; dl.value.save_as(str(f3))
    rep["3dm"] = f"{f3.name} {f3.stat().st_size / 1048576:.2f} MB"
    url = pg.evaluate(f"{PV}.h.link({PV}.doc())")
    want = pg.evaluate(f"JSON.stringify({PV}.p.masses)")
    # 5) Compare (step 3 of the card)
    pg.click('.pe-card .pe-stp[data-s="3"]')
    pg.wait_for_function(f"{PV}.diff !== null", timeout=30000)
    rep["so_sanh"] = pg.evaluate(f"{PV}.diff")
    pg.wait_for_timeout(300); pg.mouse.move(1, 899)
    pg.screenshot(path=str(out / f"3_so-sanh_{style}.png"))
    # 6) edit after Lock → back to Sketch, results gone
    pg.click('.pe-card button[data-a="edit"]')
    rep["sau_sua"] = pg.evaluate(f"[{PV}.step, {PV}.res === null]")
    if rep["sau_sua"] != ["phac", True]: errors.append(f"edit massing: {rep['sau_sua']}")
    # the link opens the same site + Proposal, locked again
    p2 = br.new_page(viewport=dict(width=1440, height=900))
    p2.on("pageerror", lambda e: errors.append("link pageerror: " + str(e)))
    p2.on("console", lambda m: m.type == "error" and errors.append("link console: " + m.text))
    t = time.perf_counter()
    p2.goto(url, wait_until="networkidle")
    p2.wait_for_function(f"window.__iandm && {PV} && {PV}.res && {PV}.res.stats", timeout=180000)
    got = p2.evaluate(f"JSON.stringify({PV}.p.masses)")
    rep["link"] = f"{len(url)} ký tự · mở lại {time.perf_counter() - t:.1f} s · khối {'khớp' if got == want else 'KHÁC'}"
    if got != want: errors.append("link: masses differ")
    br.close()
print(json.dumps(rep, ensure_ascii=False, indent=1))
print("loi:", errors or 0)
sys.exit(1 if errors else 0)
