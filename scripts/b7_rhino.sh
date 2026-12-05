#!/usr/bin/env bash
# B7: the .3dm written by MCP get_file (Bến Thành + AI Proposal) opened in Rhino 8 the way a user opens it.
#   bash scripts/b7_rhino.sh [file.3dm]   → (default: the file b7_compare.ts --proposal wrote) out/b7-mcp/rhino-in/rhino/rhino_check.json + _perspective.png / _top.png
# Rhino is started through PowerShell Start-Process (started straight from Git Bash, /runscript never runs).
set -e
D=out/b7-mcp/rhino-in
F=${1:-$(ls "$D"/*.3dm | head -1)}; D=$(dirname "$F")
WIN_F="$(cygpath -w "$PWD/$F")"
WIN_S="$(cygpath -w "$PWD/scripts/rhino_check.py")"
rm -rf "$D/rhino"
powershell -NoProfile -Command "\$p = Start-Process -FilePath 'C:\Program Files\Rhino 8\System\Rhino.exe' -ArgumentList '/nosplash','/runscript=\"-_RunPythonScript $WIN_S\"','\"$WIN_F\"' -PassThru; if (-not \$p.WaitForExit(300000)) { \$p.Kill(); 'Rhino killed (timeout)'; exit 1 } else { 'Rhino exited ' + \$p.ExitCode }"
cat "$D"/rhino/*_rhino_check.json | head -c 3000
