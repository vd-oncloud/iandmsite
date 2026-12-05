"""Sun positions from Ladybug (independent of the core's NOAA code) for check A4 of the Sun hours tile.
Run with the Ladybug Tools Python:  ~/ladybug_tools/python/python.exe scripts/m7_sun_ladybug.py
→ tests/m7-sun-ladybug.json: for each of the 4 dates, the same centred 10-minute steps of the local mean day as the core
(UTC minute = (k + 0.5) * 10 - 4 * lon), altitude + azimuth from Ladybug Sunpath (standard time UTC+7)."""
import json
import os
from ladybug.sunpath import Sunpath

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
site = json.load(open(os.path.join(ROOT, "schema", "samples", "site-context.ben-thanh.json"), encoding="utf-8"))
lat, lon = site["anchor"]["center"]["lat"], site["anchor"]["center"]["lon"]
TZ = 7
sp = Sunpath(lat, lon, TZ)
out = {"lat": lat, "lon": lon, "tz": TZ, "source": "ladybug-core Sunpath", "dates": {}}
for md in ["03-21", "06-21", "09-23", "12-21"]:
    m, d = map(int, md.split("-"))
    steps = []
    for k in range(144):
        utc = (k + 0.5) * 10 - 4 * lon
        hour = (utc + TZ * 60) / 60.0
        if not 0 <= hour < 23.99:
            continue  # around midnight: sun below the horizon anyway
        s = sp.calculate_sun(m, d, hour)  # Ladybug rounds to the minute (≤ 0.13° of sun travel)
        if s.altitude > 0:
            steps.append([round(utc, 4), s.altitude, s.azimuth])
    out["dates"][md] = steps
# B6 Shadows tile: clock hours 7…17 (Vietnam standard time) → [hour, altitude, azimuth]
out["clock"] = {}
for md in ["03-21", "06-21", "09-23", "12-21"]:
    m, d = map(int, md.split("-"))
    out["clock"][md] = [[h, sp.calculate_sun(m, d, h).altitude, sp.calculate_sun(m, d, h).azimuth] for h in range(7, 18)]
json.dump(out, open(os.path.join(ROOT, "tests", "m7-sun-ladybug.json"), "w"), indent=1)
print({k: len(v) for k, v in out["dates"].items()})
