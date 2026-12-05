#! python3
# B6 check A4 (shadow edges), runs INSIDE Rhino 8:
#   Rhino.exe /nosplash /runscript="-_RunPythonScript <this>" <dir>\empty.3dm
#   (<dir> holds shadow_in.json + core_outline.json; empty.3dm = a blank metre file, written by scripts/b6_a4_rhino.sh)
# Rhino does its own work: the sun comes from Rhino's solar code (doc sun: location, UTC+7, 21/12 15:00, north rotated by
# the grid convergence), the masses are rebuilt as Rhino extrusions and projected onto the ground along Rhino's sun vector
# (Transform.ProjectAlong + Mesh.GetOutlines). Writes <dir>/rhino/rhino_shadow.json (sun + outlines per case) and two
# 800x600 Top captures per case: <case>_rendered.png (Rendered, sun shadows) and <case>_outlines.png (Rhino outline blue,
# core outline red). Exits without saving.
import json, os, math, traceback
import System
import Rhino, scriptcontext as sc, rhinoscriptsyntax as rs
from Rhino.Geometry import Point3d, Vector3d, Polyline, PolylineCurve, Plane, Transform, Mesh, MeshingParameters, Extrusion, BoundingBox

doc = sc.doc
D = os.environ.get("B6_A4_DIR") or os.path.dirname(doc.Path)  # open <dir>/empty.3dm to point at <dir>
OUT = os.path.join(D, "rhino")
os.makedirs(OUT, exist_ok=True)
log = []
rep = {"sun": {}, "cases": {}, "log": log}
try:
    doc.ModelUnitSystem = Rhino.UnitSystem.Meters
    doc.ModelAbsoluteTolerance = 0.001
    inp = json.load(open(os.path.join(D, "shadow_in.json")))
    core = json.load(open(os.path.join(D, "core_outline.json")))
    gamma = inp["gamma_deg"]

    # ---- Rhino's sun
    sun = doc.Lights.Sun
    try:
        sun.BeginChange(Rhino.Render.RenderContent.ChangeContexts.Program)
    except Exception as e:
        log.append("BeginChange: %s" % e)
    sun.Enabled = True
    sun.ManualControl = False
    sun.Latitude = inp["lat"]
    sun.Longitude = inp["lon"]
    sun.TimeZone = inp["tz"]
    sun.DaylightSaving = False
    sun.North = 90.0 + gamma  # true north in grid coordinates (y = grid north)
    y, m, dd = map(int, inp["date"].split("-"))
    hh, mm = map(int, inp["clock"].split(":"))
    sun.SetDateTime(System.DateTime(y, m, dd, hh, mm, 0), System.DateTimeKind.Local)
    try:
        sun.EndChange()
    except Exception as e:
        log.append("EndChange: %s" % e)
    v = sun.Vector  # direction of the light (from the sun towards the scene)
    rep["sun"] = {"alt": sun.Altitude, "az": sun.Azimuth, "vector": [v.X, v.Y, v.Z], "north": sun.North,
                  "time_local": str(sun.GetDateTime(System.DateTimeKind.Local)), "time_utc": str(sun.GetDateTime(System.DateTimeKind.Utc))}
    # ground shadow offset per metre of height along Rhino's vector (same meaning as the core's vec)
    rep["sun"]["vec"] = [v.X / -v.Z, v.Y / -v.Z]
    light = Vector3d(v)

    def layer(name, rgb):
        i = doc.Layers.FindByFullPath(name, -1)
        if i < 0:
            L = Rhino.DocObjects.Layer()
            L.Name, L.Color = name, System.Drawing.Color.FromArgb(*rgb)
            i = doc.Layers.Add(L)
        return i

    def attrs(li, rgb=None):
        a = Rhino.DocObjects.ObjectAttributes()
        a.LayerIndex = li
        if rgb:
            a.ColorSource = Rhino.DocObjects.ObjectColorSource.ColorFromObject
            a.ObjectColor = System.Drawing.Color.FromArgb(*rgb)
            a.PlotWeightSource = Rhino.DocObjects.ObjectPlotWeightSource.PlotWeightFromObject
        return a

    def prism(rings, h):
        crv = PolylineCurve([Point3d(x, yy, 0) for x, yy in rings[0]])
        if crv.ClosedCurveOrientation(Plane.WorldXY) == Rhino.Geometry.CurveOrientation.Clockwise:
            crv.Reverse()
        ex = Extrusion.Create(crv, h, True)
        if ex.GetBoundingBox(True).Max.Z < h / 2:
            ex = Extrusion.Create(crv, -h, True)
        return ex

    # hard sun shadows in Rendered: skylight off (else soft ambient shading hides the sun shadow)
    for f in (lambda: setattr(doc.RenderSettings, "SkylightEnabled", False), lambda: setattr(doc.Lights.Skylight, "Enabled", False)):
        try:
            f()
        except Exception as e:
            log.append("skylight: %s" % e)
    L_ground, L_ctx, L_mass = layer("Ground", (235, 235, 235)), layer("Context", (200, 200, 200)), layer("Masses", (255, 140, 60))
    mat = Rhino.DocObjects.Material()
    mat.DiffuseColor = System.Drawing.Color.FromArgb(240, 120, 40)
    lay = doc.Layers[L_mass]
    lay.RenderMaterialIndex = doc.Materials.Add(mat)
    lay.CommitChanges()
    L_rh, L_core = layer("Outline Rhino", (30, 90, 220)), layer("Outline core", (220, 30, 30))
    g = Rhino.Geometry.PlaneSurface(Plane.WorldXY, Rhino.Geometry.Interval(-450, 450), Rhino.Geometry.Interval(-450, 450))
    doc.Objects.AddSurface(g, attrs(L_ground))

    for c in inp["cases"]:
        ids = []
        for b in c["context"]:
            ids.append(doc.Objects.AddExtrusion(prism(b["rings"], b["h"]), attrs(L_ctx)))
        outlines = []
        for ms in c["masses"]:
            ex = prism(ms["rings"], ms["h"])
            ids.append(doc.Objects.AddExtrusion(ex, attrs(L_mass)))
            mesh = Mesh.CreateFromBrep(ex.ToBrep(), MeshingParameters.Minimal)
            mj = Mesh()
            for x in mesh:
                mj.Append(x)
            mj.Transform(Transform.ProjectAlong(Plane.WorldXY, light))
            for pl in mj.GetOutlines(Plane.WorldXY) or []:
                outlines.append([[p.X, p.Y] for p in pl])
        # one Rhino outline set per case (union of the masses' projections, done in Python on the comparison side)
        rep["cases"][c["id"]] = {"outlines": outlines}
        # draw: Rhino outlines blue, core union red (2 mm above ground)
        cur = []
        for o in outlines:
            cur.append(doc.Objects.AddPolyline([Point3d(x, yy, 0.05) for x, yy in o], attrs(L_rh, (30, 90, 220))))
        for r in core[c["id"]]["rings"]:
            cur.append(doc.Objects.AddPolyline([Point3d(x, yy, 0.1) for x, yy in r], attrs(L_core, (220, 30, 30))))
        # view: Top, framed on boundary + core shadow, 15 m margin
        bb = BoundingBox([Point3d(x, yy, 0) for x, yy in c["boundary"]] + [Point3d(x, yy, 0) for r in core[c["id"]]["rings"] for x, yy in r])
        bb.Inflate(15)
        rs.Command("-_SetActiveViewport Top", False)
        view = doc.Views.ActiveView
        view.ActiveViewport.ZoomBoundingBox(bb)

        def cap(mode, fname, show_curves):
            for i in cur:
                (doc.Objects.Show if show_curves else doc.Objects.Hide)(i, True)
            rs.Command("-_SetDisplayMode _Viewport=_Active _Mode=" + mode, False)
            view.Redraw()
            vc = Rhino.Display.ViewCapture()
            vc.Width, vc.Height, vc.ScaleScreenItems = 800, 600, False
            vc.DrawAxes, vc.DrawGrid, vc.DrawGridAxes, vc.TransparentBackground = False, False, False, False
            vc.CaptureToBitmap(view).Save(os.path.join(OUT, fname))

        cap("_Rendered", c["id"] + "_rendered.png", False)
        cap("_Wireframe", c["id"] + "_outlines.png", True)
        for i in ids + cur:
            doc.Objects.Delete(i, True)
except Exception:
    log.append(traceback.format_exc())
json.dump(rep, open(os.path.join(OUT, "rhino_shadow.json"), "w"), indent=1)
doc.Modified = False
rs.Command("-_Exit _No", False)
