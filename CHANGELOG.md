# Changelog

## v0.2.0 — 2026-12-06

A new workspace, a square site frame, exploded diagrams and a rebuilt Proposal mode.

### Workspace
- Three zones: a glass sidebar with the 18 sheets in six groups (search with `Ctrl K`, collapse to icons with tooltips), the sheet in the middle, and a panel with the sheet's question, numbers, sources and options.
- Dark mode and VI | EN at the foot of the sidebar switch the whole interface and the sheets, without reloading. The first visit follows the computer (`prefers-color-scheme`, `navigator.language`); a choice is remembered.
- Every interface string lives in one file (`app/ui/chu.ts`), in Vietnamese and English.
- Text contrast checked automatically on every screen (WCAG 4.5:1, 3:1 for large text), no Vietnamese left in English.
- Export set dialog: all sheets, the current sheet or none; SVG or PNG; with the .3dm model and the site JSON; one download.

### Sheets
- Sheet names follow the approved word table, shared by the interface, the sheets and the MCP server.
- Sheet labels in sentence case, no letter-spacing (geometry unchanged, byte for byte; golden files rewritten for the text only).

### Square frame
- Circle or Square on the site card. A square site is cut the same way in Python (`pipeline/cut_site.py`) and TypeScript (`app/cut/`), north up; all 22 sheets, the .3dm and the MCP server accept it; square golden files added.
- The Proposal link keeps the frame (`&frame=square`).

### Exploded diagram (new)
- The site as stacked plates: 4 default layers (ground and site, green and water, streets, buildings) and 7 more to tick (building use, public facilities, high-rise, trees, sun hours, walking, locked massing).
- Drag to reorder, SW / SE view, 3D orbit (three.js 0.170).
- Export as vector SVG (one group per layer, no raster; imports into Rhino 8 and Illustrator) or PNG; can join the export set.

### Proposal mode
- One toolbar, plan and a free-orbit 3D view (three.js 0.170), readable shadows; still Sketch → Lock.
- Lock massing recomputes 4 sheets (Site overview, Height, Sun hours, Density), with shadows by hour and Compare.

### Other areas
- Build any area of Vietnam with one command: `pipeline/run.py --tinh "<province>"` or `--tam <lon>,<lat>` (one 0.1° cell, about 10–15 minutes); guide in English and Vietnamese (`docs/build-your-area.md`, `docs/tu-dung-vung.md`).
- The app opens every pack on the machine; a point outside all packs shows the card "No data for this area yet" with the command.

### Developers
- Dev server port from `IANDM_PORT`; browser checks follow `IANDM_URL`; pre-bundle cache per checkout (works from git worktrees).
- New browser checks: `scripts/b10_ui_check.py` (contrast + EN on every screen), `scripts/b8_walk.py` extended (square frame, Proposal link reopened byte for byte, diagram SVG, VI → EN half way, no-data card), `scripts/diagram_rhino.sh` (Rhino 8 import of the diagram SVG).
- New dependency: three 0.170.0 (MIT).

## v0.1.0

First public release: Ho Chi Minh City sample pack, 18 + 4 sheets (Paper / Dark, VI / EN), .3dm export, Proposal mode, MCP server.
