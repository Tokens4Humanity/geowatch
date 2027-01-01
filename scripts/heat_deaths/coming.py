"""Could the live forecast model tell that a day is one of the hottest 3%, as the study counts them?

Usage: python coming.py DATA

Compares ICON Global, which the live map reads, with the temperature of the study, in the years when both exist.
Writes DATA/icon.csv with one line for each region. No death record is read.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import pandas as pd

import places
from measured import SAME, agreement
from weather import daily

data = Path(sys.argv[1])
used = np.load(data / "daily.npz")
start, end = pd.Timestamp("2023-07-01"), pd.Timestamp("2026-12-01")
made, days = daily(data, "icon", start, end)
at = pd.DatetimeIndex(used["days"]).get_indexer(days)
rows = []
for k, told in enumerate(places.groups()):
    icon, here = made["high"][k].astype(float), np.where(at >= 0, used["high"][k][at], np.nan)
    both = np.isfinite(icon) & np.isfinite(here)
    icon, here = np.where(both, icon, np.nan), np.where(both, here, np.nan)
    limit = np.sort(icon[both])[-round(0.03 * both.sum())]
    rows.append({"region": told["region"], "state": told["state"], "days": both.sum(), "same_days": round(agreement(here, icon)),
                 "icon_minus_study": round(float(np.mean(icon[both] - here[both])), 1), "limit_icon": round(float(limit), 1)})
table = pd.DataFrame(rows)
table.to_csv(data / "icon.csv", index=False)
good = table.same_days >= SAME
print("days that both have:", table.days.min(), "to", table.days.max())
print("regions where at least 60% of the hottest days are the same, one day before or after:", good.sum(), "of", len(table))
print("median of the same days:", table.same_days.median(), "% | ICON minus the study, by region: median", table.icon_minus_study.median(), "°C, from", table.icon_minus_study.min(), "to", table.icon_minus_study.max())
print(table.assign(good=good).groupby("state").good.agg(["sum", "count"]).T.to_string())
