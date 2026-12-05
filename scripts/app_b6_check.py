"""B6 end-to-end in a real browser (Chromium via playwright) against the dev server (npm run dev → :5178): cut a site, switch
to Đề xuất, sketch with the mouse (boundary by clicks, box by click, drag, corner resize, rotate), measure the redraw per
pointer move (C1 ≤ 100 ms), load a Proposal, Chốt khối (4 tiles, each ≤ 5 s), hour slider, So sánh; screenshots of each
step. Run: py -3.12 scripts/app_b6_check.py <outDir> <lon> <lat> [r] [--style dark] [--proposal file.json] [--chip "Bến Thành"]
Exits 1 on any page / console error."""
import os, sys, json, time
from pathlib import Path
from playwright.sync_api import sync_playwright

APP = os.environ.get("IANDM_URL", "http://localhost:5178").rstrip("/") + "/"  # dev server; IANDM_URL for a worktree on another port

args = [a for i, a in enumerate(sys.argv[1:], 1) if not a.startswith("--") and not sys.argv[i - 1].startswith("--")]
opt = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
style = opt("--style") or "paper"
out = Path(args[0]); out.mkdir(parents=True, exist_ok=True)
lon, lat = float(args[1]), float(args[2]); r = int(args[3]) if len(args) > 3 else 400
prop = json.loads(Path(opt("--proposal")).read_text(encoding="utf-8")) if opt("--proposal") else None
errors, rep = [], {}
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
    pg.click('#mode button[data-m="dx"]')
    pg.wait_for_selector(".pe-svg")
    pg.evaluate("document.querySelector('#res').scrollIntoView({block:'start'})")
    pg.wait_for_timeout(300)
    box = pg.query_selector("#pe-canvas").bounding_box()
    cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    # 1) boundary by 4 clicks + click on the first vertex
    pg.click('#pe-tools button[data-t="ranh"]')
    pts = [(-90, -60), (90, -70), (95, 65), (-85, 60)]
    for dx, dy in pts:
        pg.mouse.click(cx + dx, cy + dy); pg.wait_for_timeout(60)
    pg.mouse.click(cx + pts[0][0], cy + pts[0][1])
    pg.wait_for_timeout(100)
    rep["ranh_dinh"] = pg.evaluate("window.__iandm.pv().p.boundary?.coordinates[0].length - 1")
    # 2) a box by one click, then drag it, resize from a corner, rotate
    pg.click('#pe-tools button[data-t="box"]')
    pg.mouse.click(cx - 20, cy)
    pg.wait_for_timeout(100)
    pg.evaluate("window.__iandm.pv().ed.maxDragMs = 0")
    m = pg.query_selector('.pe-svg [data-m="m1"]').bounding_box()
    mx, my = m["x"] + m["width"] / 2, m["y"] + m["height"] / 2
    pg.mouse.move(mx, my); pg.mouse.down()
    t = time.perf_counter()
    for i in range(30):
        pg.mouse.move(mx + i * 2, my + i); pg.wait_for_timeout(16)
    pg.mouse.up()
    rep["keo_wall_ms_moi_buoc"] = round((time.perf_counter() - t) * 1000 / 30, 1)
    rep["keo_max_ms"] = round(pg.evaluate("window.__iandm.pv().ed.maxDragMs"), 1)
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
    rep["khoi_m1"] = pg.evaluate("JSON.stringify(window.__iandm.pv().p.masses[0])")
    rep["keo_max_ms_ca_3"] = round(pg.evaluate("window.__iandm.pv().ed.maxDragMs"), 1)
    rep["so_lieu_ms"] = round(pg.evaluate("window.__iandm.pv().numsMs"), 1)
    # 3) the given Proposal (or keep the sketch), select the tallest mass for the screenshot
    if prop:
        pg.evaluate(f"window.__iandm.pv().load({json.dumps(prop)})")
        pg.wait_for_timeout(200)
        pg.evaluate("(() => { const v = window.__iandm.pv(); const m = [...v.p.masses].sort((a, b) => (b.floors ?? 0) - (a.floors ?? 0))[0]; v.ed.select(m.id); })()")
    pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('#res').scrollIntoView({block:'start'})"); pg.wait_for_timeout(150); pg.screenshot(path=str(out / f"1_phac_{style}.png"))
    rep["so_bo"] = pg.eval_on_selector_all('[data-o="kv"] > div', "els => els.map(e => e.innerText.replace(/\\n/g, ' '))")
    # 4) Chốt khối
    t = time.perf_counter()
    pg.click('button[data-a="lock"]')
    try:
        pg.wait_for_selector(".pe-col .thumbs", timeout=60000)
    except Exception as e:
        pg.screenshot(path=str(out / "loi_chot.png"))
        print(json.dumps(rep, ensure_ascii=False, indent=1)); print("loi:", errors, pg.inner_text("#status")); sys.exit(1)
    rep["chot_wall_s"] = round(time.perf_counter() - t, 2)
    rep["chot_ms"] = pg.evaluate("window.__iandm.pv().res.ms")
    rep["chot_kv"] = pg.eval_on_selector_all(".pe-col .kv > div", "els => els.map(e => e.innerText.replace(/\\n/g, ' '))")
    pg.wait_for_timeout(400)
    pg.evaluate("document.querySelector('#res').scrollIntoView({block:'start'})"); pg.wait_for_timeout(150); pg.screenshot(path=str(out / f"2_chot_{style}.png"))
    # hour slider: redraw time per step
    times = []
    for h in [9, 11, 13, 15]:
        t = time.perf_counter()
        pg.evaluate(f"(() => {{ const i = document.querySelector('#pe-hour'); i.value = {h}; i.dispatchEvent(new Event('input')); }})()")
        pg.evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
        times.append(round((time.perf_counter() - t) * 1000))
    rep["gio_ms"] = times
    for tile in ["height", "sun", "density"]:
        pg.click(f'.pe-col .th[data-tile="{tile}"]')
        rep[f"kv_{tile}"] = pg.eval_on_selector_all(".pe-col .kv > div", "els => els.map(e => e.innerText.replace(/\\n/g, ' '))")
    pg.click('.pe-col .th[data-tile="overview"]')
    # .3dm with the Proposal layer (download as a user would) + the link of the locked Proposal
    with pg.expect_download(timeout=120000) as dl:
        pg.click('.pe-col button[data-a="3dm"]')
    f3 = out / dl.value.suggested_filename; dl.value.save_as(str(f3))
    rep["3dm"] = f"{f3.name} {f3.stat().st_size / 1048576:.2f} MB"
    url = pg.evaluate("window.__iandm.pv().h.link(window.__iandm.pv().doc())")
    want = pg.evaluate("JSON.stringify(window.__iandm.pv().p.masses)")
    # 5) So sánh
    pg.click('#pe-cmp button[data-c="1"]')
    pg.wait_for_function("window.__iandm.pv().diff !== null", timeout=30000)
    rep["so_sanh"] = pg.evaluate("window.__iandm.pv().diff")
    pg.wait_for_timeout(300)
    pg.evaluate("document.querySelector('#res').scrollIntoView({block:'start'})"); pg.wait_for_timeout(150); pg.screenshot(path=str(out / f"3_so-sanh_{style}.png"))
    # 6) edit after Chốt → back to Phác, results gone
    pg.click('.pe-col button[data-a="edit"]')
    rep["sau_sua"] = pg.evaluate("[window.__iandm.pv().step, window.__iandm.pv().res === null]")
    # the link opens the same site + Proposal, locked again
    p2 = br.new_page(viewport=dict(width=1440, height=900))
    p2.on("pageerror", lambda e: errors.append("link pageerror: " + str(e)))
    p2.on("console", lambda m: m.type == "error" and errors.append("link console: " + m.text))
    t = time.perf_counter()
    p2.goto(url, wait_until="networkidle")
    p2.wait_for_function("window.__iandm && window.__iandm.pv() && window.__iandm.pv().res && window.__iandm.pv().res.stats", timeout=180000)
    got = p2.evaluate("JSON.stringify(window.__iandm.pv().p.masses)")
    rep["link"] = f"{len(url)} ký tự · mở lại {time.perf_counter() - t:.1f} s · khối {'khớp' if got == want else 'KHÁC'}"
    if got != want: errors.append("link: masses differ")
    br.close()
print(json.dumps(rep, ensure_ascii=False, indent=1))
print("loi:", errors or 0)
sys.exit(1 if errors else 0)
