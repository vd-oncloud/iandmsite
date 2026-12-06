#!/usr/bin/env bash
# Import an exploded-diagram SVG into Rhino 8 (headless as scripts/b6_a4_rhino.sh: Start-Process + /runscript), count what arrives.
#   bash scripts/diagram_rhino.sh file.svg   → file_rhino.json (objects, curves, hatches, layers, objects per layer)
set -e
F="$1"; WIN_F="$(cygpath -w "$(realpath "$F")")"
WIN_S="$(cygpath -w "$PWD/scripts/diagram_rhino.py")"
# an empty model to open (without a file Rhino stops at the template dialog and the script never runs)
E="$(dirname "$F")/_empty.3dm"; [ -f "$E" ] || node -e 'import("rhino3dm").then(async ({ default: init }) => { const rh = await init(); require("fs").writeFileSync(process.argv[1], new rh.File3dm().toByteArray()); })' "$E"
WIN_E="$(cygpath -w "$(realpath "$E")")"
rm -f "${F%.svg}_rhino.json"
IANDM_SVG="$WIN_F" powershell -NoProfile -Command "\$env:IANDM_SVG='$WIN_F'; \$p = Start-Process -FilePath 'C:\Program Files\Rhino 8\System\Rhino.exe' -ArgumentList '/nosplash','/runscript=\"-_RunPythonScript $WIN_S\"','\"$WIN_E\"' -PassThru; if (-not \$p.WaitForExit(150000)) { \$p.Kill(); 'Rhino killed (timeout)'; exit 1 } else { 'Rhino exited ' + \$p.ExitCode }"
cat "${F%.svg}_rhino.json"
