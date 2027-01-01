"""Where the gridded temperature does not pick the hot days that a station measured, use the station.

Usage: python measured.py DATA

Reads DATA/daily-era5.npz and DATA/stations. Writes DATA/daily.npz, the temperature of the study, and
DATA/temperature.csv, what was found in each region. No death record is read.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import pandas as pd

import borrow
import places
import rise
from grid import main_cities

NEAR, YEARS, SAME = 50, 9, 60
# A day with fewer readings than this may have missed its hottest hour, so it is a day without a reading.
WHOLE = 20


def hottest(line, share=rise.SHARE):
    """The hottest 3% of the days with a reading."""
    known = np.isfinite(line)
    limit = np.sort(line[known])[-max(1, round(share * known.sum()))]
    return np.nan_to_num(line, nan=-99) >= limit


def agreement(station, grid):
    """Of the hottest days of the station, the percentage that are also hottest in the grid, one day before or after."""
    grid = np.where(np.isfinite(station), grid, np.nan)
    a, b = hottest(station), hottest(grid)[None]
    around = rise.back(b, 1)[0] | rise.back(b[:, ::-1], 1)[0][::-1]
    return 100 * (a & around).sum() / a.sum()


def fill(station, grid):
    """The station, and on days without a reading the grid moved to the scale of the station, rank by rank."""
    known = np.isfinite(station)
    moved = np.interp(grid, np.sort(grid[known]), np.sort(station[known]))
    return np.where(known, station, moved)


def stations(data, days):
    files = sorted((data / "stations").glob("*.parquet"))
    table = pd.concat([pd.read_parquet(f) for f in files])
    table["day"] = pd.to_datetime(table.day)
    where = pd.concat([pd.read_csv(f) for f in sorted((data / "stations").glob("*-places.csv"))])
    # The files come in order of year. INMET corrected many positions in 2019, by up to 328 km, without moving the station.
    where = where.dropna(subset=["lat", "lon"]).groupby("code")[["lat", "lon"]].last()
    # The yearly files are in UTC, so 31 December is in two of them: three or more of its hours are in the next one.
    table = table.groupby(["code", "day"], as_index=False).agg(readings=("readings", "sum"), high=("high", "max"), low=("low", "min"))
    table = table[table.readings >= WHOLE]
    made = {k: table.pivot(index="code", columns="day", values=k).reindex(columns=days) for k in ("high", "low")}
    return made, where


def main():
    data = Path(sys.argv[1])
    grid = np.load(data / "daily-era5.npz")
    days = pd.DatetimeIndex(grid["days"])
    study = np.asarray((days >= "2008-01-01") & (days <= "2025-12-31"))
    out = {k: grid[k].astype(float) for k in ("high", "low", "felt")}
    made, where = stations(data, days)
    enough = (made["high"].loc[:, study].notna().sum(axis=1) >= YEARS * 365) & made["high"].index.isin(where.index)
    made = {k: v.loc[enough[enough].index] for k, v in made.items()}
    where = where.loc[made["high"].index]
    high, low = (made[k].to_numpy(float) for k in ("high", "low"))
    rows = []
    for k, (city, told) in enumerate(zip(main_cities(), places.groups())):
        away = borrow.far(np.r_[city[4], where.lat], np.r_[city[5], where.lon])[0, 1:]
        close = [i for i in np.argsort(away) if away[i] <= NEAR]
        best = max((agreement(high[i][study], out["high"][k][study]) for i in close), default=None)
        source = "grid, no station to check" if best is None else "grid" if best >= SAME else "station"
        if source == "station":
            i = close[0]
            out["high"][k], out["low"][k] = fill(high[i], out["high"][k]), fill(low[i], out["low"][k])
        rows.append({"region": told["region"], "name": told["name"], "state": told["state"], "source": source, "same_days": None if best is None else round(best),
                     "station": where.index[close[0]] if source == "station" else "", "km": round(away[close[0]], 1) if close else None})
    table = pd.DataFrame(rows)
    table.to_csv(data / "temperature.csv", index=False)
    np.savez_compressed(data / "daily.npz", days=grid["days"], **{k: v.astype(np.float32) for k, v in out.items()})
    print(len(where), "stations with at least", YEARS, "years of whole days")
    print(table.source.value_counts().to_string())
    print(table[table.source == "station"].groupby("state").size().to_string())


if __name__ == "__main__":
    main()
