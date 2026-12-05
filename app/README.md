# app

- `core/` — shared core: SVG sheets + .3dm export. No file system, no network, no clock: same input → same bytes.
- `cut/` — cut a circular site from a Region pack → Site context (TypeScript port of `pipeline/cut_site.py`). The pack source is passed in (`http.ts` in the browser, `scripts/cut.ts` in Node).
- `proposal/` — Proposal mode (boundary + masses drawn on the map).
- `index.html` + `main.ts` + `style.css` — the web app (Vite): pick a site → cut → sheets → download .3dm / SVG / JSON. `npm run dev`.
- The MCP server lives in `../mcp/` and imports the same core.

The core validates every input and output with `schema/index.ts`.
