"""The daily table of temperature for the 510 regions, from the hourly files of grid.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import pandas as pd

from grid import EMPTY, MODELS, first_hour, main_cities

START, END = pd.Timestamp("2007-01-02"), pd.Timestamp("2026-12-01")


def hourly(data, model="era5", start=START, end=END):
    """[variables, 510, hours] in UTC from the first hour of `start`. Hours without a file stay empty."""
    first = int(start.timestamp()) // 3600
    size = (end - start).days * 24
    whole = np.full((len(MODELS[model][1]), 510, size), np.nan, np.float32)
    for file in sorted((Path(data) / f"grid-{model}").glob("*_*.npy")):
        if ".part" in file.name:
            continue
        part = np.load(file)
        at = first_hour(file.stem, model) - first
        a, b = max(0, at), min(size, at + part.shape[2])
        if a < b:
            piece = part[:, :, a - at:b - at].astype(np.float32)
            piece[piece == EMPTY] = np.nan
            whole[:, :, a:b] = np.where(np.isnan(piece), whole[:, :, a:b], piece / 20)
    return whole


def heat_index(celsius, dew):
    """Heat index of the US National Weather Service, in Celsius, as the live map computes it."""
    humid = 100 * np.exp(17.625 * dew / (243.04 + dew) - 17.625 * celsius / (243.04 + celsius))
    f, r = celsius * 9 / 5 + 32, np.clip(humid, 0, 100)
    simple = 0.5 * (f + 61 + (f - 68) * 1.2 + r * 0.094)
    full = (-42.379 + 2.04901523 * f + 10.14333127 * r - 0.22475541 * f * r - 6.83783e-3 * f * f - 5.481717e-2 * r * r
            + 1.22874e-3 * f * f * r + 8.5282e-4 * f * r * r - 1.99e-6 * f * f * r * r)
    full = np.where((r < 13) & (f >= 80) & (f <= 112), full - (13 - r) / 4 * np.sqrt(np.maximum(0, 17 - abs(f - 95)) / 17), full)
    full = np.where((r > 85) & (f >= 80) & (f <= 87), full + (r - 85) / 10 * (87 - f) / 5, full)
    return (np.where((simple + f) / 2 >= 80, full, simple) - 32) * 5 / 9


def daily(data, model="era5", start=START, end=END):
    """Highest, lowest and highest heat index of each local day, as [510, days], and the dates.

    Each region uses its own clock. A day with a missing hour is left empty.
    """
    raw, clocks = hourly(data, model, start, end), [p[3] for p in main_cities()]
    felt = heat_index(raw[0], raw[1]) if model == "era5" else None
    days = pd.date_range(start, end - pd.Timedelta(days=2))
    made = {name: np.full((510, len(days)), np.nan, np.float32) for name in ("high", "low", "felt")}
    for k, clock in enumerate(clocks):
        cut = slice(-clock, -clock + 24 * len(days))
        by_day = raw[0, k, cut].reshape(len(days), 24)
        made["high"][k], made["low"][k] = by_day.max(1), by_day.min(1)
        if felt is not None:
            made["felt"][k] = felt[k, cut].reshape(len(days), 24).max(1)
    return made, days


if __name__ == "__main__":
    data = Path(sys.argv[1])
    made, days = daily(data)
    np.savez_compressed(data / "daily-era5.npz", days=days.values.astype("datetime64[D]"), **made)
    print({k: [int(np.isnan(v).sum()), float(np.nanmin(v)), float(np.nanmax(v))] for k, v in made.items()}, days[0], days[-1])
