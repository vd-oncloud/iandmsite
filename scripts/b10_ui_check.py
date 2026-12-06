"""B10 interface check, every screen: WCAG text contrast + Vietnamese left over in EN.
py -3.12 scripts/b10_ui_check.py [out]   (dev server running: npm run dev → :5178, or IANDM_URL)  → <out>/tuong_phan.json, exit 1 on any failure.

Contrast (method of _phac/ux-tinh-gian/mock/tuong_phan.py, UX round 5): screenshot twice, the second time with all
text transparent, to get the REAL background under each line (glass blur + map behind). Text colour = computed colour;
ratio against the worst background pixel (5th percentile, anti-aliased edges dropped). Threshold 4.5, or 3 for large
text (≥ 24 px, ≥ 18.66 px bold) and pure symbols (WCAG 1.4.11). Collapsed tooltips (#sbtip, floating) are hovered one by one: shown on top, inside the window, contrast measured.
EN: every visible text node, placeholder, title, aria-label and tooltip is scanned for Vietnamese letters; place names
(chips, the picked site, search hits) are proper nouns and allowed.
"""
import io, json, os, re, sys
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

APP = os.environ.get("IANDM_URL", "http://localhost:5178").rstrip("/") + "/"  # dev server; IANDM_URL for a worktree on another port
LON, LAT, R = 106.70070, 10.77400, 400  # Lê Lợi, same site as the UX sketches
W, H = 1440, 900
out = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent.parent / "out" / "b10")
out.mkdir(parents=True, exist_ok=True)

def lin(c):
    c = c / 255
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def lum(rgb):
    return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2])

def ratio(a, b):
    la, lb = lum(a), lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)

def parse(c):
    v = [float(x) for x in re.findall(r"[\d.]+", c)]
    return v[:3], (v[3] if len(v) > 3 else 1.0)

ROOTS = ".glass, .status, .legal, .hits, .xd, .pro, .lbx .side, .lbx .x, .dg-art"
ALLOW = "#chips, #s-name, #tag-name, .hits, #q, .dg-ttl .pn, .all-hd .pn"  # proper nouns (place names)
JS = r"""([roots, allow]) => {
  const out = [], seen = new Set();
  // overlays on top (lightbox, search hits, export dialog): text under them is not seen, so it is not measured
  const over = [...document.querySelectorAll('.lbx:not([hidden]), #hits:not([hidden]), #xuat:not([hidden])')].map((o) => [o, o.getBoundingClientRect()]);
  const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  for (const root of document.querySelectorAll(roots)) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const txt = n.textContent.trim();
      const el = n.parentElement;
      if (!txt || seen.has(el) || el.closest('svg') || el.closest(':disabled')) continue; // inactive controls: exempt (WCAG 1.4.3)
      seen.add(el);
      const r = document.createRange(); r.selectNodeContents(n);
      let b = r.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (over.some(([o, ob]) => !o.contains(el) && hit(b, ob))) continue;
      // clip to scrolling ancestors (a hit scrolled out of the list is not on screen)
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (getComputedStyle(p).overflow === 'visible') continue;
        const r0 = p.getBoundingClientRect(); // content box: border and scrollbar are not text background
        const q = { left: r0.left + p.clientLeft, top: r0.top + p.clientTop, right: r0.left + p.clientLeft + p.clientWidth, bottom: r0.top + p.clientTop + p.clientHeight };
        b = { left: Math.max(b.left, q.left), top: Math.max(b.top, q.top), right: Math.min(b.right, q.right), bottom: Math.min(b.bottom, q.bottom) };
        b.width = b.right - b.left; b.height = b.bottom - b.top;
      }
      if (b.width < 2 || b.height < 2 || cs.visibility === 'hidden' || +cs.opacity === 0 || b.right < 0 || b.left > innerWidth || b.bottom < 0 || b.top > innerHeight) continue;
      out.push({ txt: txt.slice(0, 60), color: cs.color, size: parseFloat(cs.fontSize), weight: parseInt(cs.fontWeight),
                 box: [b.left, b.top, b.right, b.bottom], where: (el.id ? '#' + el.id : '') + '.' + (el.className || el.tagName).toString().split(' ')[0],
                 proper: !!el.closest(allow) });
    }
  }
  return out;
}"""
ATTRS = r"""(allow) => [...document.querySelectorAll('[placeholder],[title],[aria-label],[data-tip]')]
  .filter((e) => e.getClientRects().length && !e.closest(allow) && !e.closest('svg'))
  .flatMap((e) => ['placeholder', 'title', 'aria-label', 'data-tip'].map((a) => [a, e.getAttribute(a), e.id || e.className.toString().split(' ')[0]]))
  .filter((x) => x[1])"""
VI = re.compile(r"[ăâđêôơưĂÂĐÊÔƠƯàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]", re.I)

# name → (theme, lang, screen, tile, extra)
SCREENS = {
    "chon-toi-vi": ("dark", "vi", "chon", None, None),
    "chon-sang-vi": ("paper", "vi", "chon", None, None),
    "chon-toi-en": ("dark", "en", "chon", None, None),
    "chon-sang-en": ("paper", "en", "chon", None, "search"),
    "kq-toi-vi": ("dark", "vi", "kq", "height", None),
    "kq-sang-vi": ("paper", "vi", "kq", "height", None),
    "kq-toi-en": ("dark", "en", "kq", "height", None),
    "kq-sang-en": ("paper", "en", "kq", "height", None),
    "gio-sang-en": ("paper", "en", "kq", "wind", "menu"),
    "gio-toi-vi": ("dark", "vi", "kq", "wind", "menu"),
    "nang-toi-en": ("dark", "en", "kq", "sun", None),
    "cao-sang-en": ("paper", "en", "kq", "highrise", None),
    "thu-gon-toi-en": ("dark", "en", "kq", "sun", "mini"),
    "thu-gon-sang-vi": ("paper", "vi", "kq", "height", "mini"),
    "lon-toi-en": ("dark", "en", "kq", "height", "lightbox"),
    "doi-sang-en": ("paper", "en", "kq", "wind", "switch"),  # opens Vietnamese, then VI | EN → EN: everything repaints
    "chon-doi-en": ("dark", "en", "chon", None, "switch"),
    "chon-vuong-sang-en": ("paper", "en", "chon", None, "square"),  # B10 session 4: frame toggle Tròn / Vuông
    "chon-vuong-toi-vi": ("dark", "vi", "chon", None, "square"),
    "kq-vuong-toi-en": ("dark", "en", "kq", "density", "square"),
    "chua-co-toi-vi": ("dark", "vi", "chon", None, "nodata"),  # B10 session 7: a point outside every pack → card "No data for this area yet"
    "chua-co-sang-vi": ("paper", "vi", "chon", None, "nodata"),
    "chua-co-toi-en": ("dark", "en", "chon", None, "nodata"),
    "chua-co-sang-en": ("paper", "en", "chon", None, "nodata"),
    "de-xuat-toi-vi": ("dark", "vi", "kq", "height", "dx"),  # Proposal, sketching: boundary + podium + tower (MAKE), tower selected
    "de-xuat-sang-vi": ("paper", "vi", "kq", "height", "dx"),
    "de-xuat-toi-en": ("dark", "en", "kq", "height", "dx"),
    "de-xuat-chot-sang-vi": ("paper", "vi", "kq", "height", "dxc"),  # Proposal locked: 4 small sheets, numbers, hour bar
    "de-xuat-chot-toi-en": ("dark", "en", "kq", "height", "dxc"),
    "toan-bo-toi-vi": ("dark", "vi", "kq", "height", "all"),  # v0.2.1: All sheets, pin-up board (group chips white on colour)
    "toan-bo-sang-en": ("paper", "en", "kq", "height", "all"),
    "de-xuat-so-toi-vi": ("dark", "vi", "kq", "height", "dxs"),  # v0.2.1: step 3 Compare, orange button in the step-1 place
    "de-xuat-so-sang-en": ("paper", "en", "kq", "height", "dxs"),
    "diagram-toi-vi": ("dark", "vi", "kq", "height", "dg"),  # Exploded diagram (B10 session 6): 4 default layers, labels on
    "diagram-sang-vi": ("paper", "vi", "kq", "height", "dg"),
    "diagram-toi-en": ("dark", "en", "kq", "height", "dg"),
    "diagram-sang-en": ("paper", "en", "kq", "height", "dgx"),  # + 2 layers ticked, export menu open
    "diagram-vuong-toi-vi": ("dark", "vi", "kq", "height", "dgsq"),  # Square frame: square plates, "800 × 800 m"
}
# a Proposal as in the UX sketch 2c / mock scene3d.js: boundary = the lot b0163 scaled 1.25, podium 0.92 × 4 floors, tower 22 × 22 m × 20 floors
MAKE = """(en) => { const v = window.__iandm.pv(), s = window.__iandm.state.site;
  const lot = s.buildings.find((b) => b.id === 'b0163') || s.buildings.slice().sort((a, b) => Math.hypot(...a.footprint.coordinates[0][0]) - Math.hypot(...b.footprint.coordinates[0][0]))[0];
  const ring = (lot.footprint.type === 'Polygon' ? lot.footprint.coordinates[0] : lot.footprint.coordinates[0][0]).slice(0, -1);
  const c = ring.reduce((a, p) => [a[0] + p[0] / ring.length, a[1] + p[1] / ring.length], [0, 0]);
  const sc = (k) => ring.map(([x, y]) => [Math.round((c[0] + (x - c[0]) * k) * 100) / 100, Math.round((c[1] + (y - c[1]) * k) * 100) / 100]);
  const ang = Math.atan2(ring[1][1] - ring[0][1], ring[1][0] - ring[0][0]) * 180 / Math.PI;
  const pod = sc(0.92).map(([x, y]) => [Math.round((x - c[0]) * 100) / 100, Math.round((y - c[1]) * 100) / 100]);
  const b = sc(1.25); b.push([...b[0]]); pod.push([...pod[0]]);
  v.load({ ...v.p, boundary: { type: 'Polygon', coordinates: [b] }, masses: [
    { id: 'm1', label: en ? 'Podium' : 'Đế', shape: 'polygon', position: [Math.round(c[0] * 10) / 10, Math.round(c[1] * 10) / 10], rotation_deg: 0, footprint: { type: 'Polygon', coordinates: [pod] }, floors: 4 },
    { id: 'm2', label: en ? 'Tower' : 'Tháp', shape: 'box', position: [Math.round(c[0] * 10) / 10, Math.round(c[1] * 10) / 10], rotation_deg: Math.round(ang * 10) / 10, length_m: 22, width_m: 22, floors: 20 }] });
}"""

def run(names):
    res, fails = {}, 0
    with sync_playwright() as p:
        br = p.chromium.launch()  # no --use-angle=swiftshader: with it page.screenshot hangs at random (30 s timeout), WebGL draws without it
        for name in names:
            theme, lang, scr, tile, extra = SCREENS[name]
            # the machine is set to this theme / language: the app opens as the machine is set (no ?theme / ?lang)
            ctx = br.new_context(viewport=dict(width=W, height=H), locale="vi-VN" if lang == "vi" or extra == "switch" else "en-US",
                                 color_scheme="dark" if theme == "dark" else "light")
            pg = ctx.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
            pg.goto(APP)
            pg.wait_for_function("window.__iandm", timeout=60000)
            pg.evaluate(f"window.__iandm.pick({LON}, {LAT}, {R}, 'Lê Lợi')")
            if extra in ("square", "dgsq"):
                pg.click("#fr-square")
            if extra == "nodata":  # Thủ Đức, outside the core pack (the spot of the UX sketch 6g)
                pg.evaluate("window.__iandm.pick(106.7700, 10.8500)")
                pg.wait_for_selector("#nd:not([hidden])")
            if scr == "kq":
                pg.click("#go")
                pg.wait_for_function("document.body.dataset.st === 'kq' || document.querySelector('#hint').classList.contains('err')", timeout=180000)
                pg.evaluate(f"window.__iandm.go('{tile}')")
                if extra == "mini":
                    pg.click("#sb-cl")
                if extra == "all":
                    pg.click("#idx [data-all]")
            if extra == "switch":
                pg.evaluate("document.querySelector('[data-k=lang] [data-v=en]').click()")
            if extra in ("dx", "dxc", "dxs"):
                pg.evaluate("window.__iandm.setMode('dx')")
                pg.wait_for_function("window.__iandm.pv() && window.__iandm.pv().s3", timeout=60000)
                pg.evaluate(MAKE, lang == "en")
                if extra == "dx":
                    pg.evaluate("window.__iandm.pv().ed.select('m2')")
                else:
                    pg.evaluate("window.__iandm.pv().lock()")
                    pg.wait_for_function("window.__iandm.pv().res && window.__iandm.pv().res.stats && document.querySelector('.pe-card .thumbs')", timeout=120000)
                    if extra == "dxs":
                        pg.click('.pe-card .go[data-a="cmp"]')
                        pg.wait_for_selector('.pe-card .go[data-a="shadow-svg"]', timeout=30000)
            if extra in ("dg", "dgx", "dgsq"):
                pg.evaluate("window.__iandm.setMode('dg')")
                pg.wait_for_function("window.__iandm.dv() && window.__iandm.dv().ready > 0", timeout=60000)
                if extra == "dgx":
                    for k in ("use", "sun"):
                        pg.click(f'#dg-av [data-add="{k}"]')
                    pg.wait_for_function("window.__iandm.dv().ready > 2", timeout=60000)
                    pg.click("#dg-x")
            pg.wait_for_timeout(3500)  # basemap tiles
            if extra == "search":
                pg.fill("#q", "pasteur"); pg.wait_for_timeout(400)
            if extra == "menu":
                pg.click("#dl"); pg.wait_for_selector("#xuat:not([hidden])"); pg.wait_for_timeout(200)
            if extra == "lightbox":
                pg.click("#sheet"); pg.wait_for_timeout(500)
            pg.mouse.move(W // 2, H - 2)
            items = pg.evaluate(JS, [ROOTS, ALLOW])
            attrs = pg.evaluate(ATTRS, ALLOW)
            tips, tips_bad = [], []
            if extra == "mini":  # v0.2.1: every collapsed item shows the floating tooltip (#sbtip), on top, not clipped
                for el in [e for e in pg.query_selector_all(".sb.mini .ni[data-tip]") if e.is_visible()]:
                    el.hover(); pg.wait_for_timeout(120)
                    c = pg.evaluate("""() => { const t = document.getElementById('sbtip'); if (!t || t.hidden) return null;
                      t.style.pointerEvents = 'auto'; const r = t.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); t.style.pointerEvents = '';
                      const bg = getComputedStyle(t).backgroundColor;
                      return { on: !!hit && t.contains(hit) && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
                        parts: [...t.children].map(e => { const s = getComputedStyle(e); return [s.color, bg, e.textContent, parseFloat(s.fontSize)] }) } }""")
                    name = el.get_attribute("data-tip")
                    if not c or not c["on"]:
                        tips_bad.append(name)
                        continue
                    tips += c["parts"]
            pg.mouse.move(W // 2, H - 2)
            pg.add_style_tag(content="*{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}input::placeholder{color:transparent!important}")
            pg.wait_for_timeout(300)
            bg = Image.open(io.BytesIO(pg.screenshot())).convert("RGB")
            rows = []
            for it in items:
                rgb, a = parse(it["color"])
                x0, y0, x1, y1 = [int(round(v)) for v in it["box"]]
                px = list(bg.crop((max(x0, 0), max(y0, 0), min(x1, W), min(y1, H))).get_flattened_data())
                if not px:
                    continue
                med = sorted(px, key=lum)[len(px) // 2]
                txt = [rgb[i] * a + med[i] * (1 - a) for i in range(3)]
                rs = sorted(ratio(txt, q) for q in px)
                worst = rs[int(len(rs) * 0.05)]
                large = it["size"] >= 24 or (it["size"] >= 18.66 and it["weight"] >= 700)
                glyph = not re.search(r"[0-9A-Za-zÀ-ỹ]", it["txt"].replace("&", ""))
                need = 3.0 if (large or glyph) else 4.5
                rows.append(dict(txt=it["txt"], where=it["where"], size=it["size"], color=it["color"], bg="#%02x%02x%02x" % tuple(med),
                                 ratio=round(worst, 2), need=need, ok=worst >= need))
            for col, bgc, content, size in tips:
                (c1, _), (c2, _) = parse(col), parse(bgc)
                rr = ratio(c1, c2)
                rows.append(dict(txt="tooltip " + content.strip('"')[:40], where="#sbtip", size=size, color=col, bg=bgc, ratio=round(rr, 2), need=4.5, ok=rr >= 4.5))
            for name in tips_bad:  # hidden, clipped or covered tooltip = a failing row
                rows.append(dict(txt=f"tooltip not shown: {name}", where="#sbtip", size=0, color="", bg="", ratio=0, need=4.5, ok=False))
            vi_left = []
            if lang == "en":
                vi_left += [dict(txt=it["txt"], where=it["where"]) for it in items if VI.search(it["txt"]) and not it["proper"]]
                vi_left += [dict(txt=v, where=f"{w} [{a}]") for a, v, w in attrs if VI.search(v)]
                vi_left += [dict(txt=c[2], where="tooltip") for c in tips if VI.search(c[2])]
            bad = [r for r in rows if not r["ok"]]
            fails += len(bad) + len(vi_left) + len(errs)
            res[name] = dict(rows=rows, vi_left=vi_left, page_errors=errs[:5])
            mn = min(rows, key=lambda r: r["ratio"]) if rows else None
            print(f"{name}: {len(rows)} dòng · thấp nhất {mn['ratio'] if mn else '—'} ({mn['txt'][:22]!r}) · dưới ngưỡng {len(bad)}"
                  + (f" · chữ Việt sót {len(vi_left)}" if lang == "en" else "") + (f" · lỗi trang {len(errs)}" if errs else ""))
            for r in bad[:6]:
                print(f"   ✗ {r['ratio']:>5} < {r['need']}  {r['txt'][:30]!r} [{r['where']}] {r['color']} / {r['bg']}")
            for v in vi_left[:8]:
                print(f"   VI {v['txt'][:50]!r} [{v['where']}]")
            ctx.close()
        br.close()
    (out / "tuong_phan.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf8")
    print(f"→ {out / 'tuong_phan.json'} · {'0 lỗi' if not fails else f'{fails} lỗi'}")
    return fails

if __name__ == "__main__":
    names = [a for a in sys.argv[2:]] or list(SCREENS)
    sys.exit(1 if run(names) else 0)
