#! python3
# Runs INSIDE Rhino 8 (Rhino.exe /runscript="-_RunPythonScript <this>" <file.3dm>): reads the open .3dm back the way a
# user sees it (units, layer tree + object counts, Document User Text) and captures Perspective + Top at 800x600.
# Writes <out>/rhino_check.json and <out>/<name>_perspective.png, _top.png next to the .3dm, then exits without saving.
import json, os
import Rhino, scriptcontext as sc, rhinoscriptsyntax as rs

doc = sc.doc
path = doc.Path
out = os.path.join(os.path.dirname(path), "rhino")
os.makedirs(out, exist_ok=True)
name = os.path.splitext(os.path.basename(path))[0]
rep = {"file": path, "units": str(doc.ModelUnitSystem), "layers": [], "doc_text": {}}
for L in doc.Layers:
    if L.IsDeleted:
        continue
    objs = doc.Objects.FindByLayer(L) or []
    kinds, invalid = {}, 0
    for o in objs:
        k = str(o.ObjectType)
        kinds[k] = kinds.get(k, 0) + 1
        invalid += 0 if o.Geometry.IsValid else 1
    rep["layers"].append({"path": L.FullPath, "visible": L.IsVisible, "n": len(objs), "kinds": kinds, "invalid": invalid})
for k in doc.Strings.GetEntryNames(None) or []:
    rep["doc_text"][k] = doc.Strings.GetValue(k)
if not rep["doc_text"]:
    for i in range(doc.Strings.Count):
        rep["doc_text"][doc.Strings.GetKey(i)] = doc.Strings.GetValue(i)

def capture(view, fname, persp):
    rs.Command("-_SetActiveViewport " + view, False)
    rs.Command("-_SetDisplayMode _Viewport=_Active _Mode=_Shaded", False)
    v = doc.Views.ActiveView
    if persp:
        vp = v.ActiveViewport
        vp.SetCameraLocations(Rhino.Geometry.Point3d(0, 0, 0), Rhino.Geometry.Point3d(-520, -760, 520))
    v.ActiveViewport.ZoomExtents()
    v.Redraw()
    f = os.path.join(out, fname)
    vc = Rhino.Display.ViewCapture()
    vc.Width, vc.Height, vc.ScaleScreenItems = 800, 600, False
    vc.DrawAxes, vc.DrawGrid, vc.DrawGridAxes, vc.TransparentBackground = False, False, False, False
    vc.CaptureToBitmap(v).Save(f)
    return f

rep["png"] = [capture("Perspective", name + "_perspective.png", True), capture("Top", name + "_top.png", False)]
json.dump(rep, open(os.path.join(out, name + "_rhino_check.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
rs.Command("-_Exit _No", False)
