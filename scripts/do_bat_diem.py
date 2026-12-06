"""Đo "trượt" khi bắt điểm ở mặt bằng Đề xuất (v0.2.1, Anh 06.12: "chọn các điểm để thay đổi thì hay trượt").
py -3.12 scripts/do_bat_diem.py [out]   (dev server: IANDM_URL, mặc định http://localhost:5179)  → <out>/bat_diem.json + bang.md

Khối mẫu = MAKE của b10_ui_check (ranh lô b0163 ×1,25 · đế đa giác · tháp hộp 22×22). Mỗi mức zoom (pip = mặt bằng nhỏ ở góc
khi 3D lớn; fit / gan ×3 / xa ×0,4 = mặt bằng lớn), mỗi tay nắm (góc hộp c, đỉnh đa giác v, đỉnh ranh b, chấm giữa cạnh i,
núm xoay rot): bấm lệch 0 · 3 · 6 · 10 px theo 8 hướng, kéo 30,20 px (giữ Alt: không snap).
  trúng  = việc kéo bắt đầu đúng loại và đúng đỉnh (c→corner, v→vtx, b/i→bvtx, rot→rot); trượt thì ghi vật bị kéo thay (move = cả khối,
           moveB = cả ranh, pan = nền + bỏ chọn, "vtx đỉnh khác" = bắt nhầm đỉnh khác (ô vuông đỉnh bên cạnh chồng lên);
           bắt đỉnh khác mà đỉnh đó gần chỗ bấm hơn đỉnh định bấm thì tính trúng ("đỉnh gần hơn": hai đỉnh cách 4 px).
  nhảy   = khi trúng, đỉnh dừng cách chỗ đáng lẽ (gốc + vector kéo) bao nhiêu px.
Thêm: vẽ đa giác bấm gần đỉnh ranh thì điểm rơi cách đỉnh bao xa (bắt điểm / snap); bấm không kéo (0 px / rung 2 px) có làm đổi hình không; đóng đa giác khi bấm gần điểm đầu (lệch 0…14 px).
"""
import json, math, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from b10_ui_check import MAKE, LON, LAT, R  # noqa: E402

APP = os.environ.get("IANDM_URL", "http://localhost:5179").rstrip("/") + "/"
W, H = 1440, 900
out = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent.parent / "out" / "bat_diem")
out.mkdir(parents=True, exist_ok=True)
OFFS = [0, 3, 6, 10]
DIRS = [(math.cos(a * math.pi / 4), math.sin(a * math.pi / 4)) for a in range(8)]
DRAG = (30, 20)
WANT = {"c": "corner", "v": "vtx", "b": "bvtx", "i": "bvtx", "rot": "rot"}

FRAME = "() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))"
SNAP = """() => { const ed = __iandm.pv().ed; return JSON.stringify({ b: ed.p.boundary, m: ed.p.masses }); }"""
RESTORE = """([st, sel, view]) => { const ed = __iandm.pv().ed, s = JSON.parse(st);
  ed.drag = null; ed.p.boundary = s.b; ed.p.masses = s.m; ed.sel = sel; ed.cx = view[0]; ed.cy = view[1]; ed.k = view[2]; ed.req();
  return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }"""
VIEW = "() => { const ed = __iandm.pv().ed; return [ed.cx, ed.cy, ed.k]; }"
# handle centres (page px) + whether the point is really on the plan (not under a panel)
HANDLES = """() => { const ed = __iandm.pv().ed, o = {};
  for (const e of ed.gs.querySelectorAll('[data-h]')) { const b = e.getBoundingClientRect(), x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
    const top = document.elementFromPoint(x, y); o[e.dataset.h] = { x, y, w: b.width, on: !!top && ed.svg.contains(top) }; }
  return o; }"""
KIND = "() => { const d = __iandm.pv().ed.drag; return d ? d.k + (d.i != null ? '#' + d.i : '') : null; }"


def setup(pg):
    pg.goto(APP)
    pg.wait_for_function("window.__iandm", timeout=60000)
    pg.evaluate(f"window.__iandm.pick({LON}, {LAT}, {R}, 'Lê Lợi')")
    pg.click("#go")
    pg.wait_for_function("document.body.dataset.st === 'kq'", timeout=180000)
    pg.evaluate("window.__iandm.go('height')")
    pg.evaluate("window.__iandm.setMode('dx')")
    pg.wait_for_function("window.__iandm.pv() && window.__iandm.pv().s3", timeout=60000)
    pg.evaluate(MAKE, False)
    pg.evaluate(FRAME)


def level(pg, name):
    pv = "window.__iandm.pv()"
    big = pg.evaluate(f"{pv}.big")
    if (name == "pip") != (big == "3d"):
        pg.evaluate(f"{pv}.swap()")
    pg.evaluate(FRAME); pg.evaluate(FRAME)
    pg.evaluate(f"{pv}.ed.fit()"); pg.evaluate(FRAME)
    f = {"gan": 3, "xa": 0.4}.get(name)
    if f:
        pg.evaluate(f"{pv}.ed.zoom({f})"); pg.evaluate(FRAME)
    return pg.evaluate(VIEW)


ALL = {}  # handle centres of the current selection, before the press


def attempt(pg, st, sel, view, key, h, dx, dy):
    pg.evaluate(RESTORE, [st, sel, view])
    x, y = h["x"] + dx, h["y"] + dy
    pg.mouse.move(x, y)
    pg.mouse.down()
    kind = pg.evaluate(KIND)
    pg.keyboard.down("Alt")  # no snap while dragging: "nhảy" measures only the grab offset
    for s in range(1, 6):
        pg.mouse.move(x + DRAG[0] * s / 5, y + DRAG[1] * s / 5)
    pg.keyboard.up("Alt")
    pg.mouse.up()
    pg.evaluate(FRAME)
    jump = None
    want = WANT[key.rstrip("0123456789") if key != "rot" else "rot"]
    if key[0] in "vb":
        want += f"#{key[1:]}"
    elif key[0] == "i":
        want += f"#{int(key[1:]) + 1}"
    if kind and "#" in kind and kind.split("#")[0] == want.split("#")[0] and kind != want:
        # another vertex: right if it is the handle nearest to where the press was (two vertices 4 px apart)
        if key[0] in "vb":
            near = min((v for k, v in ALL.items() if k[0] == key[0]), key=lambda v: math.hypot(v["x"] - x, v["y"] - y))
            got = ALL.get(key[0] + kind.split("#")[1])
        else:
            near = got = None
        kind = kind.split("#")[0] + (" đỉnh gần hơn" if got is not None and got is near else " đỉnh khác")
    if kind == want and key != "rot":
        k2 = f"b{int(key[1:]) + 1}" if key[0] == "i" else key
        hh = pg.evaluate(HANDLES).get(k2)
        if hh:
            ex, ey = h["x"] + DRAG[0], h["y"] + DRAG[1]
            jump = round(math.hypot(hh["x"] - ex, hh["y"] - ey), 1)
    return kind, want, jump


def click_change(pg, st, sel, view, x, y, jit):
    pg.evaluate(RESTORE, [st, sel, view])
    pg.mouse.move(x, y); pg.mouse.down()
    if jit:
        pg.mouse.move(x + jit, y + jit / 2)
    pg.mouse.up(); pg.evaluate(FRAME)
    return pg.evaluate(SNAP) != st


def close_test(pg, view, off):
    """Draw a 4-point polygon (poly tool) and click the 5th time `off` px from the first point: closes or not."""
    ed = "window.__iandm.pv().ed"
    pg.evaluate(f"{ed}.setTool('poly')")
    c = pg.evaluate(f"(() => {{ const ed = {ed}, b = ed.svg.getBoundingClientRect(); return [b.left + ed.ox, b.top + ed.oy]; }})()")
    pts = [(c[0] - 60, c[1] - 40), (c[0] + 60, c[1] - 40), (c[0] + 60, c[1] + 40), (c[0] - 60, c[1] + 40)]
    n0 = pg.evaluate(f"{ed}.p.masses.length")
    for p in pts:
        pg.mouse.click(*p); pg.evaluate(FRAME)
    pg.mouse.click(pts[0][0] + off, pts[0][1]); pg.evaluate(FRAME)
    closed = pg.evaluate(f"{ed}.p.masses.length") > n0
    if not closed:
        pg.evaluate(f"{ed}.cancelDraft()"); pg.evaluate(f"{ed}.setTool('sel')")
    else:
        pg.evaluate(f"{ed}.remove()")
    return closed


def snap_test(pg, off):
    """Poly tool: first click `off` px (45°) from boundary vertex b1 → how far (px) the point lands from b1."""
    ed = "window.__iandm.pv().ed"
    pg.evaluate(f"{ed}.setTool('poly')"); pg.evaluate(FRAME)
    b = pg.evaluate(f"(() => {{ const ed = {ed}, r = ed.p.boundary.coordinates[0][1], s = ed.toS(r), q = ed.svg.getBoundingClientRect(); return [q.left + s[0], q.top + s[1]]; }})()")
    pg.mouse.click(b[0] + off * 0.7071, b[1] + off * 0.7071); pg.evaluate(FRAME)
    d = pg.evaluate(f"(() => {{ const ed = {ed}, r = ed.p.boundary.coordinates[0][1], p = ed.draft[0]; return p ? Math.hypot(p[0] - r[0], p[1] - r[1]) * ed.k : null; }})()")
    pg.evaluate(f"{ed}.cancelDraft()"); pg.evaluate(f"{ed}.setTool('sel')")
    return None if d is None else round(d, 1)


def main():
    res = {"levels": {}}
    with sync_playwright() as p:
        br = p.chromium.launch()
        pg = br.new_context(viewport=dict(width=W, height=H), locale="vi-VN", color_scheme="dark").new_page()
        setup(pg)
        st = pg.evaluate(SNAP)
        for lv in ["pip", "fit", "gan", "xa"]:
            view = level(pg, lv)
            L = res["levels"][lv] = {"k_px_per_m": round(view[2], 2), "rows": [], "click": {}, "close": {}}
            for sel, keys in [("m2", ["c0", "c1", "c2", "c3", "rot"]), ("m1", ["v0", "v1", "v2", "v3"]), ("@ranh", ["b0", "b1", "b2", "b3", "i0", "i1", "i2", "i3"])]:
                pg.evaluate(RESTORE, [st, sel, view])
                hs = pg.evaluate(HANDLES)
                ALL.clear(); ALL.update(hs)
                for key in keys:
                    h = hs.get(key)
                    if not h:
                        continue
                    if not h["on"]:
                        L["rows"].append({"key": key, "sel": sel, "khuat": True}); continue
                    for off in OFFS:
                        for d in (DIRS[:1] if off == 0 else DIRS):
                            kind, want, jump = attempt(pg, st, sel, view, key, h, d[0] * off, d[1] * off)
                            L["rows"].append({"key": key, "sel": sel, "off": off, "kind": kind, "ok": kind == want or (kind or "").endswith("đỉnh gần hơn"), "jump": jump, "size": round(h["w"], 1)})
                # pure click on a handle (no drag): does the drawing change?
                for key in keys:
                    h = hs.get(key)
                    if h and h["on"]:
                        for jit in (0, 2):
                            L["click"].setdefault(f"{key}·{jit}px", click_change(pg, st, sel, view, h["x"], h["y"], jit))
            # click on the body of the tower (select it) with a 2 px shake: does it move?
            pg.evaluate(RESTORE, [st, None, view])
            c = pg.evaluate("(() => { const e = window.__iandm.pv().ed.gm.querySelector('[data-m=m2]').getBoundingClientRect(); return [(e.left + e.right) / 2, (e.top + e.bottom) / 2]; })()")
            for jit in (0, 1, 2, 3):
                L["click"][f"than-thap·{jit}px"] = click_change(pg, st, None, view, c[0], c[1], jit)
            pg.evaluate(RESTORE, [st, None, view])
            for off in (0, 4, 6, 8, 10, 14):
                L["close"][off] = close_test(pg, view, off)
            pg.evaluate(RESTORE, [st, None, view])
            L["snap"] = {off: snap_test(pg, off) for off in (0, 4, 8, 12)}
            pg.evaluate(RESTORE, [st, None, view])
        br.close()
    (out / "bat_diem.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    # table: hit rate per handle type × offset, per level
    md = ["# Bắt điểm mặt bằng Đề xuất — tỉ lệ trúng (trúng/lần), vật bị kéo khi trượt, nhảy px", ""]
    for lv, L in res["levels"].items():
        md.append(f"## {lv} (k = {L['k_px_per_m']} px/m)")
        md.append("| tay nắm | cỡ px | 0 | 3 | 6 | 10 | trượt thành | nhảy px (tb) |")
        md.append("|---|---|---|---|---|---|---|---|")
        for t in ["c", "v", "b", "i", "rot"]:
            rs = [r for r in L["rows"] if (r["key"] == "rot" if t == "rot" else (r["key"][0] == t and r["key"] != "rot")) and not r.get("khuat")]
            kh = sum(1 for r in L["rows"] if r.get("khuat") and (r["key"] == "rot" if t == "rot" else r["key"][0] == t))
            if not rs:
                md.append(f"| {t} | — | | | | | khuất {kh} | |"); continue
            cells = []
            for off in OFFS:
                q = [r for r in rs if r["off"] == off]
                cells.append(f"{sum(r['ok'] for r in q)}/{len(q)}")
            miss = {}
            for r in rs:
                if not r["ok"]:
                    miss[str(r["kind"])] = miss.get(str(r["kind"]), 0) + 1
            js = [r["jump"] for r in rs if r["jump"] is not None]
            md.append(f"| {t} | {rs[0]['size']} | " + " | ".join(cells) + f" | {', '.join(f'{k} {v}' for k, v in miss.items()) or '—'}{f' · khuất {kh}' if kh else ''} | {round(sum(js) / len(js), 1) if js else '—'} (max {max(js) if js else '—'}) |")
        ch = [k for k, v in L["click"].items() if v]
        md.append(f"\nBấm không kéo mà hình đổi: {', '.join(ch) or 'không'}  ")
        md.append("Đóng đa giác (lệch px → đóng?): " + " · ".join(f"{k}: {'có' if v else 'không'}" for k, v in L["close"].items()) + "  ")
        md.append("Vẽ đa giác, bấm gần đỉnh ranh (lệch px → điểm cách đỉnh px): " + " · ".join(f"{k}: {v}" for k, v in L.get("snap", {}).items()) + "\n")
    (out / "bang.md").write_text("\n".join(md), encoding="utf-8")
    print("\n".join(md))


if __name__ == "__main__":
    main()
