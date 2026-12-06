// App shell (B4). `npm run dev` serves app/ and, in dev only, data/ at /packs/... (Range requests work, so the
// app reads only the GeoParquet row groups and PMTiles it needs). The build does not copy packs.
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { defineConfig, searchForWorkspaceRoot, type Plugin } from "vite";

// Full core pack if built on this machine (pipeline/run.py core), else the small sample pack shipped in the repo (B8).
const PACK = ["v2026.Q4-core", "v2026.Q4-sample"].find((v) => existsSync(`data/packs/vn-hcm/${v}/manifest.json`)) ?? "v2026.Q4-core";

// Every pack built on this machine (data/packs/<id>/<version>/manifest.json, staging folders skipped), read on each
// request so a pack built while the dev server runs shows after a page reload. The app picks the pack for a clicked point.
const dirs = (d: string) => { try { return readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() || e.isSymbolicLink()).map((e) => e.name); } catch { return []; } };
function packIndex() {
  const out = [];
  for (const id of dirs("data/packs")) for (const v of dirs(`data/packs/${id}`)) {
    const f = `data/packs/${id}/${v}/manifest.json`;
    if (v.endsWith(".staging") || !existsSync(f)) continue;
    try {
      const m = JSON.parse(readFileSync(f, "utf8"));
      out.push({ url: `/packs/${id}/${v}`, id: m.id, version: m.version, status: m.status, name: m.name, bbox: m.extent.bbox_wgs84,
        coverage: m.extent.coverage_wgs84, km2: m.extent.coverage_km2, wards: m.extent.coverage_wards });
    } catch { /* a broken manifest is not served */ }
  }
  return out;
}
const packIndexPlugin: Plugin = {
  name: "iandm-pack-index",
  configureServer(server) {
    server.middlewares.use("/packs/index.json", (_req, res) => {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(JSON.stringify(packIndex()));
    });
  },
};

export default defineConfig(({ command }) => ({
  root: "app",
  plugins: [packIndexPlugin],
  define: { __DEFAULT_PACK__: JSON.stringify(`/packs/vn-hcm/${PACK}`) },
  publicDir: command === "serve" ? "../data" : false,
  // IANDM_PORT: a second checkout (git worktree) on another port; its node_modules may be a link to the main checkout,
  // so the real path of node_modules is allowed too (maplibre's worker is served from there).
  server: {
    port: Number(process.env.IANDM_PORT ?? 5178),
    strictPort: true,
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), realpathSync("node_modules")] },
  },
  // Pre-bundle cache per checkout (default node_modules/.vite is shared when node_modules is linked between worktrees,
  // and two dev servers then invalidate each other's deps: "504 Outdated Optimize Dep").
  cacheDir: "../out/vite-cache",
  build: { outDir: "../out/app", emptyOutDir: true, target: "es2022" },
  // maplibre-gl 6 starts its worker from new URL("./maplibre-gl-worker.mjs", import.meta.url): pre-bundling breaks that URL
  optimizeDeps: { exclude: ["geos-wasm", "rhino3dm", "maplibre-gl"] },
}));
