"""B7 check C3 (app side): the tiles the real app makes in a browser, saved as the app saves them, for comparison with MCP.
Against the dev server (npm run dev → :5178), Chromium via playwright.
Run: py -3.12 scripts/b7_app_tiles.py <outDir> [--link <token>]
  cases: chip "Bến Thành" and the point 10.7801 N 106.6952 E (R 400), each round and square (B10): every data tile × paper/dark × vi/en via the app's
  svgOf (the string its Tải SVG button saves) · with --link <token> (a ?p= Proposal link made by scripts/b7_compare.ts):
  the app opens the link, cuts, loads + locks the Proposal; the 5 reacting tiles are saved from the Proposal view.
Files: <outDir>/<site id>[__<proposal id>]__<tile>__<style>__<lang>.svg + shot_*.png. Exits 1 on any page error."""
import os, sys, json
from pathlib import Path
from playwright.sync_api import sync_playwright

APP = os.environ.get("IANDM_URL", "http://localhost:5178").rstrip("/") + "/"  # dev server; IANDM_URL for a worktree on another port

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
link = sys.argv[sys.argv.index("--link") + 1] if "--link" in sys.argv else None
errors = []

DUMP = """() => {
  const a = window.__iandm, st = a.state, keep = [st.style, st.lang], res = {};
  for (const style of ['paper', 'dark']) for (const lang of ['vi', 'en']) {
    st.style = style; st.lang = lang;
    for (const id of a.dataTiles) res[`${st.site.id}__${id}__${style}__${lang}`] = a.svgOf(id);
  }
  [st.style, st.lang] = keep;
  return res;
}"""

def wait_cut(pg):
    pg.wait_for_function("document.body.dataset.st === 'kq' || document.querySelector('#hint').classList.contains('err')", timeout=180000)
    if pg.evaluate("document.querySelector('#hint').classList.contains('err')"):
        raise SystemExit("cut failed: " + pg.inner_text("#hint"))

def dump(pg):
    files = pg.evaluate(DUMP)
    for k, v in files.items():
        (out / f"{k}.svg").write_text(v, encoding="utf-8", newline="")
    return len(files)

with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport=dict(width=1440, height=900), device_scale_factor=1)
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: m.type == "error" and errors.append("console: " + m.text))
    if link:
        pg.goto(f"{APP}?lang=vi&theme=paper&p={link}", wait_until="networkidle")
        pg.wait_for_function("window.__iandm !== undefined", timeout=30000)
        wait_cut(pg)
        pg.wait_for_function("window.__iandm.pv() && window.__iandm.pv().step === 'chot' && window.__iandm.pv().res", timeout=120000)
        info = pg.evaluate("""() => { const v = window.__iandm.pv(), st = window.__iandm.state, res = {}, keep = [st.style, st.lang];
          for (const style of ['paper', 'dark']) for (const lang of ['vi', 'en']) { st.style = style; st.lang = lang;
            for (const id of ['overview', 'height', 'sun', 'density', 'shadow']) res[`${st.site.id}__${v.p.id}__${id}__${style}__${lang}`] = v.svgOf(id); }
          [st.style, st.lang] = keep;
          return { res, date: v.date, hour: v.hour, cmp: v.cmp, author: v.p.author, id: v.p.id }; }""")
        for k, v in info["res"].items():
            (out / f"{k}.svg").write_text(v, encoding="utf-8", newline="")
        pg.mouse.move(1, 899); pg.wait_for_timeout(600)  # the Proposal view is a full-bleed layer: nothing to scroll, no tooltip under the pointer
        pg.screenshot(path=str(out / "shot_app_de-xuat.png"))
        print(f"link: {len(info['res'])} tấm Đề xuất · date {info['date']} hour {info['hour']} cmp {info['cmp']} · author {json.dumps(info['author'])}")
    else:
        pg.goto(f"{APP}?lang=vi&theme=paper", wait_until="networkidle")
        pg.wait_for_function("window.__iandm !== undefined", timeout=30000)
        pg.click('#chips button:has-text("Bến Thành")')
        pg.click("#go"); wait_cut(pg)
        n1 = dump(pg)
        pg.evaluate("document.querySelector('#res').scrollIntoView({block:'start'})"); pg.wait_for_timeout(500)
        pg.screenshot(path=str(out / "shot_app_ben-thanh.png"))
        pg.click("#edit")  # sidebar · Đổi: back to the map
        pg.evaluate("window.__iandm.pick(106.6952, 10.7801, 400)")
        pg.click("#go"); wait_cut(pg)
        n2 = dump(pg)
        # square frame (B10): the toggle on the pick card, then the same two sites
        pg.click("#edit")
        pg.click('#chips button:has-text("Bến Thành")'); pg.click("#fr-square")
        pg.click("#go"); wait_cut(pg)
        n3 = dump(pg)
        pg.screenshot(path=str(out / "shot_app_ben-thanh_square.png"))
        pg.click("#edit")
        pg.evaluate("window.__iandm.pick(106.6952, 10.7801, 400, undefined, 'square')")
        pg.click("#go"); wait_cut(pg)
        n4 = dump(pg)
        print(f"Bến Thành {n1} tấm · điểm 10.7801,106.6952 {n2} tấm · vuông: Bến Thành {n3} · điểm {n4}")
    br.close()
if errors:
    print("\n".join(errors[:10])); sys.exit(1)
