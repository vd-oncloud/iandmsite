// App shell (B4). `npm run dev` serves app/ and, in dev only, data/ at /packs/... (Range requests work, so the
// app reads only the GeoParquet row groups and PMTiles it needs). The build does not copy packs.
import { existsSync, realpathSync } from "node:fs";
import { defineConfig, searchForWorkspaceRoot } from "vite";

// Full core pack if built on this machine (pipeline/run.py core), else the small sample pack shipped in the repo (B8).
const PACK = ["v2026.Q4-core", "v2026.Q4-sample"].find((v) => existsSync(`data/packs/vn-hcm/${v}/manifest.json`)) ?? "v2026.Q4-core";

export default defineConfig(({ command }) => ({
  root: "app",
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
