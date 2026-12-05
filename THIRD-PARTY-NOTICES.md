# Third-party notices

The app and the MCP server use open-source packages installed by `npm install` (see `package-lock.json`). The packages that run in the app or the MCP server use these licences: MIT, ISC, BSD-2-Clause, BSD-3-Clause, MIT OR Apache-2.0, and one LGPL package:

- **geos-wasm** (GEOS compiled to WebAssembly), LGPL-3.0-or-later: <https://github.com/chrispahm/geos-wasm>, GEOS: <https://libgeos.org>. It is used unmodified. Running from source (`npm install`) needs nothing more. A built copy of the app (`npm run build`) bundles geos-wasm. If you distribute one, include this notice and point users to this repository's source, so they can rebuild it with another geos-wasm version.

Other notable packages: rhino3dm (MIT, McNeel), MapLibre GL JS (BSD-3-Clause), three.js 0.170.0 (MIT, the 3D views of the proposed massing and the exploded diagram), hyparquet (MIT), proj4 (MIT), pmtiles (BSD-3-Clause), Ajv (MIT), Model Context Protocol SDK (MIT).

The app loads the IBM Plex fonts (SIL Open Font License 1.1) from Google Fonts.

Data licences are in [DATA-LICENSE.md](DATA-LICENSE.md).
