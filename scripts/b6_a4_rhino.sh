#!/usr/bin/env bash
# B6 check A4, shadow edges of the sample masses vs Rhino 8 (21/12 15:00). Run from the repo root in Git Bash:
#   bash scripts/b6_a4_rhino.sh        → out/b6-a4/A4_bong_<case>.jpg + tests/b6-a4-rhino.json (edge deviation ≤ 2 m)
# Rhino is started through PowerShell Start-Process: started straight from Git Bash, /runscript never runs (04.12).
set -e
D=out/b6-a4
WIN_D="$(cygpath -w "$PWD/$D")"
WIN_S="$(cygpath -w "$PWD/scripts/b6_rhino_shadow.py")"
node scripts/b6_shadow_in.ts "$D"
py -3.12 scripts/b6_shadow_cmp.py prep "$D"
node -e "require('rhino3dm')().then(rh=>{const f=new rh.File3dm();f.settings().modelUnitSystem=rh.UnitSystem.Meters;require('fs').writeFileSync('$D/empty.3dm',Buffer.from(f.toByteArray()))})"
rm -rf "$D/rhino"
powershell -NoProfile -Command "\$p = Start-Process -FilePath 'C:\Program Files\Rhino 8\System\Rhino.exe' -ArgumentList '/nosplash','/runscript=\"-_RunPythonScript $WIN_S\"','$WIN_D\empty.3dm' -PassThru; if (-not \$p.WaitForExit(300000)) { \$p.Kill(); 'Rhino killed (timeout)'; exit 1 } else { 'Rhino exited ' + \$p.ExitCode }"
py -3.12 scripts/b6_shadow_cmp.py cmp "$D"
cp "$D/a4_shadow.json" tests/b6-a4-rhino.json
