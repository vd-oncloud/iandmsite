# -*- coding: utf-8 -*-
# B10 session 6: an exploded-diagram SVG (app "Export image -> SVG vector") imported into Rhino 8 the way a user does (_-Import).
# Run inside Rhino (scripts/diagram_rhino.sh): reads the path from the env var IANDM_SVG, writes <svg>_rhino.json next to it
# (curves, hatches, other objects, layers and objects per layer, groups), then exits Rhino without saving.
import json, os
import Rhino, scriptcontext as sc, rhinoscriptsyntax as rs

svg = os.environ.get("IANDM_SVG", "")
rep = {"svg": svg, "ok": False}
try:
    before = set(o.Id for o in sc.doc.Objects)
    rs.Command('-_Import "{}" _Enter'.format(svg), False)
    objs = [o for o in sc.doc.Objects if o.Id not in before]
    kinds = {}
    per_layer = {}
    for o in objs:
        k = o.ObjectType.ToString()
        kinds[k] = kinds.get(k, 0) + 1
        ln = sc.doc.Layers[o.Attributes.LayerIndex].FullPath
        per_layer[ln] = per_layer.get(ln, 0) + 1
    rep.update(ok=len(objs) > 0, objects=len(objs), kinds=kinds, layers=len(per_layer), per_layer=per_layer, groups=sc.doc.Groups.Count, group_names=[g.Name for g in sc.doc.Groups if g.Name][:20],
               curves=kinds.get("Curve", 0), hatches=kinds.get("Hatch", 0))
except Exception as e:
    rep["error"] = str(e)
json.dump(rep, open(os.path.splitext(svg)[0] + "_rhino.json", "w"), ensure_ascii=False, indent=1)
rs.Command("-_Exit _No", False)
