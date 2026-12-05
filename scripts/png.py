"""SVG tile → PNG for review (Chromium via playwright, IBM Plex from Google Fonts).
Run: py -3.12 scripts/png.py <file.svg> [...] [--scale 1.5]  → PNG next to each SVG.
Only for review images; the product is the SVG from app/core."""
import sys, re
from pathlib import Path
from playwright.sync_api import sync_playwright

FONTS = "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono&family=IBM+Plex+Sans:wght@400;600&display=swap"
args = sys.argv[1:]
scale = 1.5
if "--scale" in args:
    i = args.index("--scale"); scale = float(args[i + 1]); del args[i:i + 2]
with sync_playwright() as p:
    br = p.chromium.launch()
    for f in map(Path, args):
        body = f.read_text(encoding="utf-8")
        w, h = (int(x) for x in re.search(r'width="(\d+)" height="(\d+)"', body).groups())
        pg = br.new_page(viewport=dict(width=w, height=h), device_scale_factor=scale)
        pg.set_content(f'<html><head><link href="{FONTS}" rel="stylesheet"><style>body{{margin:0}}</style></head><body>{body}</body></html>', wait_until="networkidle")
        pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(300)
        pg.screenshot(path=str(f.with_suffix(".png")), clip=dict(x=0, y=0, width=w, height=h))
        pg.close(); print(f.with_suffix(".png"))
    br.close()
