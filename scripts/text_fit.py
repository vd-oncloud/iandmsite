"""Do changed words still fit? Measures every <text> of old (tests/golden) and new SVGs in Chromium.

    py -3.12 scripts/text_fit.py <new_dir> [--old tests/golden] [--json out.json]

For each text whose words changed: right edge past the page margin (W - 60), or overlapping another text it did not
overlap before → listed. Exit 1 if any.
"""
import argparse, json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
JS = """() => [...document.querySelectorAll('text')].map((t, i) => { const b = t.getBBox(); return [i, t.textContent, b.x, b.y, b.width, b.height]; })"""


def boxes(pg, svg):
    pg.set_content(f"<html><body style='margin:0'>{svg}</body></html>")
    pg.evaluate("document.fonts.ready")
    return pg.evaluate(JS)


def hit(a, b, pad=1):
    return a[2] < b[2] + b[4] - pad and b[2] < a[2] + a[4] - pad and a[3] < b[3] + b[5] - pad and b[3] < a[3] + a[5] - pad


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("new")
    ap.add_argument("--old", default=str(ROOT / "tests" / "golden"))
    ap.add_argument("--json")
    a = ap.parse_args()
    bad, n_changed, worst = [], 0, []
    with sync_playwright() as p:
        br = p.chromium.launch()
        pg = br.new_page()
        for f in sorted(Path(a.old).glob("*.svg")):
            o = boxes(pg, f.read_text(encoding="utf-8"))
            nw = boxes(pg, (Path(a.new) / f.name).read_text(encoding="utf-8"))
            for x, y in zip(o, nw):
                if x[1] == y[1]:
                    continue
                n_changed += 1
                right = y[2] + y[4]
                worst.append((right, f.name, y[1]))
                if right > 1000 - 60 + 0.5 and right > x[2] + x[4] + 0.5:
                    bad.append(f"{f.name}: '{y[1][:60]}' right edge {right:.0f} > 940")
                for k, z in enumerate(nw):
                    if k != y[0] and hit(y, z) and not hit(x, o[k]):
                        bad.append(f"{f.name}: '{y[1][:40]}' now overlaps '{z[1][:40]}'")
        br.close()
    worst.sort(reverse=True)
    print(f"changed texts measured {n_changed} · widest right edge {worst[0][0]:.0f} px ({worst[0][1]}: '{worst[0][2][:50]}') · problems {len(bad)}")
    for b in bad[:20]:
        print("  ", b)
    if a.json:
        Path(a.json).write_text(json.dumps({"changed": n_changed, "problems": bad, "widest": worst[:10]}, ensure_ascii=False, indent=1), encoding="utf-8")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
