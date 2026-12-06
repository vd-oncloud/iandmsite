# app

- `core/` — shared core: SVG sheets + .3dm export. No file system, no network, no clock: same input → same bytes.
- `cut/` — cut a site (circular or square frame) from a Region pack → Site context (TypeScript port of `pipeline/cut_site.py`). The pack source is passed in (`http.ts` in the browser, `scripts/cut.ts` in Node). `pick.ts` holds the picking logic shared by the app and the MCP server: site id, gazetteer search, and `insideExtent` (is a point inside the pack's real outline).
- `proposal/` — Proposal mode (boundary + masses drawn on the map): 2D plan editor, 3D view, shareable link.
- `diagram/` — exploded diagram: the layers stacked as plates under an axonometric camera (three.js), exported as SVG / PNG.
- `ui/chu.ts` — interface string table (VI | EN).
- `sheet-info.ts` — the panel beside each sheet: three numbers and the question it answers.
- `zip.ts` — minimal ZIP writer (stored) for downloading all sheets as SVG.
- `index.html` + `main.ts` + `style.css` — the web app (Vite): pick a site → cut → sheets → download .3dm / SVG / JSON. `npm run dev`.
- The MCP server lives in `../mcp/` and imports the same core.

The core validates every input and output with `schema/index.ts`.
