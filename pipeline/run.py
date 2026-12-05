"""Chạy trọn pipeline M1 → M4 cho một phạm vi, đo thời gian từng bước.

  py -3.12 pipeline/run.py core|full [--quarter 2026.Q4]

Mỗi bước bỏ qua phần đã có trong data/work/<scope>/ (chạy lại tiếp được). Muốn dựng lại từ đầu: xoá data/work/<scope>/.
Kết quả: gói ở data/packs/<id>/<version>/ (chỉ khi qua cổng Schema) + data/work/<scope>/run.json (giây từng bước).
"""
import json, subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from m1_fetch import work  # noqa: E402


def main():
    a = sys.argv[1:]
    scope = a[0] if a and not a[0].startswith("--") else "core"
    rest = [x for x in a if x != scope]
    timing = {}
    for step in ("m1_fetch", "m2_merge", "m3_check", "m4_pack"):
        t = time.perf_counter()
        r = subprocess.run([sys.executable, "-u", str(HERE / f"{step}.py"), scope] + (rest if step == "m4_pack" else []))
        timing[step] = round(time.perf_counter() - t, 1)
        if r.returncode:
            print(f"Dừng ở {step} (mã {r.returncode})")
            break
    (work(scope) / "run.json").write_text(json.dumps(timing, indent=1), encoding="utf-8")
    print("Thời gian (s):", timing, "· tổng", round(sum(timing.values()), 1))


if __name__ == "__main__":
    main()
