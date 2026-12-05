"""B5 end-to-end in a real browser (Chromium via playwright) against the dev server (npm run dev → :5178), layout PA2 "Sổ tấm":
pick a site, cut it (5-stage progress), step through every data tile from the index, save each SVG, download the all-tiles .zip,
open the lightbox; screenshots of each state (chon · cat · kq · chi-muc · lightbox) + optional dark / phone.
Run: py -3.12 scripts/app_b5_check.py <outDir> <lon> <lat> [r] [--style paper|dark] [--mb] [--chip "Bến Thành"]
Prints per tile: click → hero time + SVG size; exits 1 on any page error or console error."""
import os, sys, json, time, zipfile, io
from pathlib import Path
from playwright.sync_api import sync_playwright

APP = os.environ.get("IANDM_URL", "http://localhost:5178").rstrip("/") + "/"  # dev server; IANDM_URL for a worktree on another port

args = [a for a in sys.argv[1:] if not a.startswith("--")]
opt = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
style = opt("--style") or "paper"
chip = opt("--chip")
mb = "--mb" in sys.argv
out = Path(args[0]); out.mkdir(parents=True, exist_ok=True)
lon, lat = float(args[1]), float(args[2]); r = int(args[3]) if len(args) > 3 else 400
errors = []
vp = dict(width=390, height=844) if mb else dict(width=1440, height=900)
with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport=vp, accept_downloads=True, device_scale_factor=1)
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: m.type == "error" and errors.append("console: " + m.text))
    # light / dark and language are pinned in the URL (the app otherwise opens as the machine is set)
    pg.goto(f"{APP}?theme={style}&lang=vi", wait_until="networkidle")
    pg.wait_for_function("window.__iandm !== undefined", timeout=30000)
    if chip:
        pg.click(f'#chips button:has-text("{chip}")')
    else:
        pg.evaluate(f"window.__iandm.pick({lon}, {lat}, {r})")
    pg.wait_for_timeout(2500)  # map tiles
    pg.screenshot(path=str(out / "1_chon.png"))
    t = time.perf_counter()
    pg.click("#go")
    pg.wait_for_function("document.body.dataset.st === 'cat'", timeout=10000)
    pg.wait_for_function("document.querySelector('#prog .stp.now') && document.querySelector('#prog .stp.now').textContent.includes('Vẽ tấm')", timeout=120000)
    pg.evaluate("document.querySelector('#pick').scrollIntoView({block:'start'})")
    pg.screenshot(path=str(out / "2_cat.png"))
    pg.wait_for_function("document.body.dataset.st === 'kq' || document.querySelector('#hint').classList.contains('err')", timeout=120000)
    print(f"cut: {pg.inner_text('#foot')}  ({time.perf_counter() - t:.1f} s wall)")
    if pg.evaluate("document.querySelector('#hint').classList.contains('err')"):
        errors.append("cut: " + pg.inner_text("#hint"))
    pg.wait_for_timeout(900)
    pg.screenshot(path=str(out / "3_kq.png"))
    site = json.loads(pg.evaluate("window.__iandm.json()"))
    (out / "site.json").write_text(json.dumps(site, ensure_ascii=False), encoding="utf-8")
    facts = pg.eval_on_selector_all("#facts > div", "els => els.map(e => e.innerText.replace(/\\n/g, ' '))")
    print("facts:", " | ".join(facts))
    n = len(pg.query_selector_all("#idx .ix"))
    for i in range(n):
        b = pg.query_selector_all("#idx .ix")[i]
        tile = b.get_attribute("data-t")
        t = time.perf_counter()
        b.evaluate("e => e.click()")  # sheets of a folded sidebar group are hidden
        pg.wait_for_function(f"window.__iandm.state.tile === '{tile}' && document.querySelector('#sheet svg') !== null")
        svg = pg.evaluate("document.querySelector('#sheet').innerHTML")
        ms = (time.perf_counter() - t) * 1000
        (out / f"{tile}__{style}__vi.svg").write_text(svg, encoding="utf-8")
        kv = pg.eval_on_selector_all("#info .kv > div", "els => els.map(e => e.innerText.replace(/\\n/g, ' '))")
        print(f"  {tile:<11} {len(svg) / 1024:6.0f} KB  {ms:5.0f} ms  · {' | '.join(kv)}")
    pg.query_selector_all("#idx .ix")[1].evaluate("e => e.click()")
    pg.wait_for_timeout(500)
    pg.evaluate("document.querySelector('.idx').scrollIntoView({block:'center'})")
    pg.wait_for_timeout(500)
    pg.screenshot(path=str(out / "4_chi-muc.png"))
    pg.click("#dl")  # Export set dialog: all sheets, SVG, nothing else → one .zip
    pg.click('#xuat [data-x="all"]')
    with pg.expect_download() as dl:
        pg.click("#x-go")
    z = dl.value
    data = Path(z.path()).read_bytes()
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        bad = zf.testzip()
        print(f"zip: {z.suggested_filename} {len(data) / 1048576:.2f} MB · {len(zf.namelist())} files · crc {'ok' if bad is None else 'BAD ' + bad}")
    pg.evaluate("window.scrollTo(0, 0)")
    pg.click("#sheet")
    pg.wait_for_function("!document.querySelector('#lbx').hidden")
    pg.wait_for_timeout(400)
    pg.screenshot(path=str(out / "5_lightbox.png"))
    pg.keyboard.press("ArrowRight")
    pg.wait_for_timeout(300)
    print("lightbox → :", pg.evaluate("window.__iandm.state.tile"))
    pg.keyboard.press("Escape")
    print("lightbox closed:", pg.evaluate("document.querySelector('#lbx').hidden"))
    br.close()
print("page errors:", errors or "none")
sys.exit(1 if errors else 0)
