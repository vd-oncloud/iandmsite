"""Screenshots of the Export set dialog (paper VI, dark EN) for the B10 review. Needs the dev server.

    py -3.12 scripts/xuat_shot.py <outDir>      (IANDM_URL, default http://localhost:5178/)
"""
import os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

APP = os.environ.get("IANDM_URL", "http://localhost:5178").rstrip("/") + "/"
out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
errs = []
with sync_playwright() as p:
    br = p.chromium.launch()  # no SwiftShader flag: screenshots hang at random with it (see b10_ui_check.py)
    for theme, lang in (("paper", "vi"), ("dark", "en")):
        pg = br.new_page(viewport=dict(width=1440, height=900))
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"{APP}?theme={theme}&lang={lang}")
        pg.wait_for_function("window.__iandm", timeout=60000)
        pg.evaluate("window.__iandm.pick(106.70070, 10.77400, 400, 'Lê Lợi')")
        pg.click("#go")
        pg.wait_for_function("document.querySelectorAll('#idx [data-t], #idx [data-g]').length > 5", timeout=180000)
        pg.evaluate("window.__iandm.go('height')")
        pg.wait_for_timeout(3000)
        pg.click("#dl")
        pg.wait_for_selector("#xuat:not([hidden])")
        pg.click('#xuat [data-xe="3dm"]')
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(out / f"xuat_{theme}_{lang}.png"))
        print(theme, lang, pg.inner_text("#x-go"), "|", " / ".join(pg.eval_on_selector_all("#x-sum li", "e => e.map(x => x.innerText)")))
        pg.close()
    br.close()
print("page errors:", errs or 0)
