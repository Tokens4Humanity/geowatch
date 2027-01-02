"""Does the gridded temperature tell the same story as the INMET stations in the 14 published capitals?

Usage: python agree.py DATA
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import pandas as pd

import repeat
import rise
from grid import main_cities

data = Path(sys.argv[1])
grid = np.load(data / "daily-era5.npz")
used = np.load(data / "daily.npz")
days = pd.DatetimeIndex(grid["days"])
pick = (days >= "2012-01-01") & (days <= "2025-12-31")
days, allowed = days[pick], None
allowed = ~rise.pandemic(days)
place = {c[2][:6]: k for k, c in enumerate(main_cities())}
deaths, heat = repeat.load()
rows, lines = [], {"station": [], "grid": [], "felt": [], "used": []}
for city, (code, station, *_) in repeat.CITIES.items():
    dead = deaths[deaths.place == code].set_index("day").n.reindex(days, fill_value=0).to_numpy(float)[None]
    at = heat[heat.code == station].set_index("day").high.reindex(days).to_numpy(float)[None]
    both = {"station": at, "grid": grid["high"][place[code]][pick][None].astype(float), "felt": grid["felt"][place[code]][pick][None].astype(float),
            "used": used["high"][place[code]][pick][None].astype(float)}
    hot, out = {}, {}
    for name, high in both.items():
        known = np.isfinite(high)
        hot[name], limit = rise.hot_days(high, np.ones(len(days), bool))
        expected = rise.usual(dead, rise.ordinary(hot[name], known, allowed), allowed)
        o, e, n = rise.totals(dead, expected, hot[name], days)
        lines[name].append((o[0], e[0]))
        value, error = rise.ratio(o, e, rise.weights(o.shape[1]))
        out[name] = (limit[0], *rise.percent(np.array([value[0], value[0] - 1.96 * error[0], value[0] + 1.96 * error[0]])))
    ok = np.isfinite(at[0]) & np.isfinite(both["grid"][0])
    shared = (hot["station"][0] & hot["grid"][0])[ok].sum() / hot["station"][0][ok].sum()
    near = (hot["station"][0] & rise.back(hot["grid"][:, ::-1], 1)[0][::-1] | hot["station"][0] & rise.back(hot["grid"], 1)[0])[ok].sum() / hot["station"][0][ok].sum()
    rows.append((city, np.corrcoef(at[0][ok], both["grid"][0][ok])[0, 1], (both["grid"][0] - at[0])[ok].mean(), 100 * shared, 100 * near, *out["station"], *out["grid"], *out["felt"], *out["used"]))
print("city              r   grid-station  same hot days  within a day | station: limit, rise (95%)       | grid: limit, rise (95%)          | heat index, grid                 | used in the study")
for r in rows:
    print(f"{r[0]:15} {r[1]:.2f} {r[2]:+6.1f} °C {r[3]:9.0f}% {r[4]:11.0f}%   | " + " | ".join(f"{r[i]:5.1f} {r[i+1]:+5.1f} ({r[i+2]:+5.1f} to {r[i+3]:+5.1f})" for i in (5, 9, 13, 17)))
print("median correlation", round(float(np.median([r[1] for r in rows])), 2))
for title, chosen in (("seven known cities", slice(0, 7)), ("all 14 capitals", slice(0, 14))):
    for name in lines:
        o, e = (np.sum([x[i] for x in lines[name][chosen]], axis=0)[None] for i in (0, 1))
        value, error = rise.ratio(o, e, rise.weights(o.shape[1]))
        low, mid, top = rise.percent(value[0] + np.array([-1.96, 0, 1.96]) * error[0])
        print(f"{title}, {name}: {mid:+.1f}% ({low:+.1f} to {top:+.1f})")
