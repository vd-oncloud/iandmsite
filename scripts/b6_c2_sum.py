"""B6 check C2: sum up the Rhino 8 read-back of the .3dm files the app downloaded (scripts/app_b6_check.py → out/b6-c2/<site>/,
then scripts/rhino_check.py inside Rhino on each file) → tests/b6-c2-rhino.json.   py -3.12 scripts/b6_c2_sum.py
Pass per site: metres · ≥ 1 mass on a visible Proposal::Masses · 1 boundary · 'Hidden by proposal' off · 0 invalid · Proposal in Document User Text."""
import glob
import json
import os

out = {}
for f in sorted(glob.glob("out/b6-c2/*/rhino/*_rhino_check.json")):
    d = json.load(open(f, encoding="utf-8"))
    k = f.replace(os.sep, "/").split("/")[2]
    L = {x["path"]: x for x in d["layers"]}
    g = lambda p: L.get(p, {})
    hid = g("Existing::Buildings::Hidden by proposal")
    s = {"file": os.path.basename(d["file"]), "units": d["units"],
         "buildings": sum(x["n"] for x in d["layers"] if x["path"].startswith("Existing::Buildings") and "Hidden" not in x["path"]),
         "masses": g("Proposal::Masses").get("n", 0), "masses_visible": g("Proposal::Masses").get("visible"),
         "boundary": g("Proposal::Boundary").get("n", 0), "hidden": hid.get("n", 0), "hidden_layer_off": hid != {} and not hid["visible"],
         "invalid": sum(x["invalid"] for x in d["layers"]), "doc_text_proposal": "iandmsite.proposal" in d["doc_text"]}
    s["pass"] = (s["units"] == "Meters" and s["masses"] > 0 and s["masses_visible"] and s["boundary"] == 1 and s["hidden_layer_off"]
                 and s["invalid"] == 0 and s["doc_text_proposal"])
    out[k] = s
    print(f"{k:14} {'PASS' if s['pass'] else 'FAIL'} · {s['buildings']} nhà · {s['masses']} khối · ranh {s['boundary']} · ẩn {s['hidden']} (layer tắt {s['hidden_layer_off']}) · lỗi {s['invalid']}")
json.dump({"check": "C2 · .3dm downloaded from the app in a real browser, opened in Rhino 8 (scripts/rhino_check.py)", "date": "2026-12-04", "sites": out},
          open("tests/b6-c2-rhino.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
