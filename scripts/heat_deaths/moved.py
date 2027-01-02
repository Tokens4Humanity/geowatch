"""Do the deaths follow the dates of the heat?

The day before: with the temperature one day late, the rise of a hot day would be on the day before it.
Moved dates: the same count with the hot days moved by weeks or by years, or taken from a distant region.
It should give about zero.
Two thermometers: whether ERA5-Land and the station change on the same days. No death is read for it.

Usage: python moved.py DATA              the real deaths, 2008 to 2025
       python moved.py DATA --invented   invented deaths with a known answer, to see what the tests can find
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import pandas as pd
from scipy.stats import rankdata

import borrow
import measured
import rise
from grid import main_cities
from study import Country, whole

WEEKS, YEARS = (-4, -3, -2, -1, 1, 2, 3, 4), (-3, -2, -1, 1, 2, 3)
AROUND = (-3, -2, -1, 0, 1)
STEPS = (0.5, 0.7, 0.8, 0.85, 0.9, 0.93, 0.95)
FAR, DRAWN = 1000, 3


def later(x, k):
    """The same table, k days later. A negative k is earlier."""
    out = np.zeros_like(x)
    out[:, max(k, 0):x.shape[1] + min(k, 0)] = x[:, max(-k, 0):x.shape[1] - max(k, 0)]
    return out


def another_year(x, days, k):
    """The same dates of the calendar, k years later."""
    at = {(d.year, d.month, d.day): i for i, d in enumerate(days)}
    source = np.array([at.get((d.year - k, d.month, d.day), -1) for d in days])
    return np.where(source >= 0, x[:, source], False)


class Dates:
    def __init__(self, country, dead):
        pick = country.study
        self.days, self.allowed, self.dead = country.days[pick], country.allowed[pick], dead[:, pick]
        self.state, (self.parts, self.part) = country.levels["state"][1], country.levels["part"]
        self.block = rise.months(self.days)
        self.weight = rise.weights(self.block[-1] + 1)

    def table(self, x):
        return np.stack([np.bincount(self.block, line, self.block[-1] + 1) for line in x])

    def usual(self, calm):
        return rise.usual(self.dead, calm, self.allowed, shape=rise.season(self.dead, calm, self.days, self.state))

    def compare(self, chosen, usual):
        """Deaths of the chosen days against usual, by region and month."""
        chosen = chosen & np.isfinite(usual)
        return self.table(self.dead * chosen), self.table(np.nan_to_num(usual) * chosen)

    def count(self, high):
        """The count of the study: the hot day and the next."""
        known = np.isfinite(high)
        hot, _ = rise.hot_days(high, np.ones(len(self.days), bool))
        usual = self.usual(rise.ordinary(hot, known, self.allowed))
        return rise.totals(self.dead, usual, hot, self.days)[:2], hot, usual

    def around(self, hot, usual, known):
        """Each day around a hot day that had no other hot day in the four days before it."""
        calm = rise.ordinary(hot, known, self.allowed)
        first = hot & later(calm, 1)
        for k in AROUND:
            yield k, self.compare(later(first, k) & (calm if k < 0 else self.allowed & (hot if k == 0 else ~hot)), usual)

    def as_warm(self, high, hot, usual):
        """What the day before would have from its own heat: ordinary days as warm, with no hot day in the next three."""
        calm = rise.ordinary(hot, np.isfinite(high), self.allowed)
        before = calm & later(hot & later(calm, 1), -1)
        alone = calm & ~(later(hot, -1) | later(hot, -2) | later(hot, -3))
        warm = np.stack([rankdata(np.where(np.isfinite(x), x, -99)) / len(x) for x in high])
        step = np.digitize(warm, STEPS)
        seen = expected = 0
        for k in range(len(STEPS) + 1):
            (o, e), (_, wait) = self.compare(alone & (step == k), usual), self.compare(before & (step == k), usual)
            seen, expected = seen + wait.sum() * (o.sum() / e.sum() if e.sum() else 1), expected + wait.sum()
        return 100 * (seen / expected - 1)

    def false(self, moved, hot, known):
        """The count on dates that were not hot. They are kept out of the usual deaths, as the real ones are."""
        free = ~rise.back(hot, rise.AFTER) & ~rise.back(~known, rise.AFTER)
        calm = rise.ordinary(hot, known, self.allowed) & ~rise.back(moved & free, rise.AFTER)
        return self.compare(rise.back(moved & free, 1) & free & self.allowed, self.usual(calm))


def show(tables, weight):
    value = whole(tables, weight)
    return f"{value[0]:+.2f} ({value[1]:+.2f} to {value[2]:+.2f})"


def report(country, dead, title):
    d = Dates(country, dead)
    high = country.heat["high"][:, country.study]
    known = np.isfinite(high)
    main, hot, usual = d.count(high)
    print(f"\n{title}\nthe count of the study: {show(main, d.weight)}", flush=True)
    print("each day around the first hot day of a run, which has no hot day in the four before it, and the next day when it is not hot")
    for k, tables in d.around(hot, usual, known):
        by_part = ", ".join(f"{name} {show(tuple(t[d.part == i] for t in tables), d.weight)}" for i, name in enumerate(d.parts)) if k in (-1, 0) else ""
        print(f"   day {k:+d}: {show(tables, d.weight)}  {by_part}", flush=True)
    print(f"   ordinary days as warm as the day before, with no hot day near: {d.as_warm(high, hot, usual):+.2f}")
    print("every temperature written some days late, or early with a minus: the count of the study")
    for k in (-2, -1, 1, 2):
        wrong = later(high, k)
        wrong[:, :max(k, 0)] = np.nan
        wrong[:, high.shape[1] + min(k, 0):] = np.nan
        tables, moved_hot, moved_usual = d.count(wrong)
        before = dict(d.around(moved_hot, moved_usual, np.isfinite(wrong)))[-1]
        print(f"   {k:+d} days: {show(tables, d.weight)}, and the day before {show(before, d.weight)}", flush=True)
    for name, steps, move in (("weeks", WEEKS, lambda k: later(hot, 7 * k)), ("years", YEARS, lambda k: another_year(hot, d.days, k))):
        print(f"the hot dates moved by {name}, without the days that were hot or up to three days after")
        for k in steps:
            print(f"   {k:+d} {name}: {show(d.false(move(k), hot, known), d.weight)}", flush=True)
    lat, lon = (np.array([p[i] for p in main_cities()]) for i in (4, 5))
    away, draw = borrow.far(lat, lon) > FAR, np.random.default_rng(3)
    print(f"the hot dates of another region, more than {FAR} km away and drawn at random")
    for _ in range(DRAWN):
        other = np.array([draw.choice(np.flatnonzero(line)) for line in away])
        print(f"   {show(d.false(hot[other], hot, known), d.weight)}", flush=True)


def thermometers(data, country):
    """In each region with a station close by, the day on which the changes of ERA5-Land follow best those of the station."""
    grid = np.load(data / "daily-era5.npz")
    days = pd.DatetimeIndex(grid["days"])
    study = np.asarray((days >= "2008-01-01") & (days <= "2025-12-31"))
    made, where = measured.stations(data, days)
    high = made["high"].loc[:, study]
    high = high[(high.notna().sum(axis=1) >= measured.YEARS * 365) & high.index.isin(where.index)]
    where = where.loc[high.index]
    best = []
    for k, city in enumerate(main_cities()):
        away = borrow.far(np.r_[city[4], where.lat], np.r_[city[5], where.lon])[0, 1:]
        if away.min() <= measured.NEAR:
            station = pd.Series(high.to_numpy(float)[np.argmin(away)]).diff()
            change = pd.Series(grid["high"][k][study].astype(float)).diff()
            best.append((country.levels["part"][0][country.levels["part"][1][k]], max(range(-2, 3), key=lambda lag: station.corr(change.shift(lag)))))
    print("\nERA5-Land against the closest station: regions by part and by the days between them, 0 is the same day")
    print(pd.DataFrame(best, columns=["part", "days"]).value_counts(sort=False).to_string())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("data", type=Path)
    parser.add_argument("--invented", action="store_true")
    args = parser.parse_args()
    if not args.invented:
        country = Country(args.data)
        thermometers(args.data, country)
        return report(country, country.dead["n"], "Real deaths")
    country = Country(args.data, dead={"n": None})
    draw = np.random.default_rng(11)
    people = np.array([sum(m.values()) for _, _, m in country.regions], float)[:, None] * 0.0068 / 365.25
    high = country.heat["high"]
    _, limit = rise.hot_days(high[:, country.study], np.ones(country.study.sum(), bool))
    hot = np.nan_to_num(high, nan=-99) >= limit[:, None]
    season = 1 + 0.07 * np.cos(2 * np.pi * (country.days.day_of_year.to_numpy() - 200) / 365.25)
    two, ten = rise.back(hot, 1), rise.back(hot, 10) & ~rise.back(hot, 3)
    for title, change in (("Invented deaths, 8% more on the hot day and the next", 1 + 0.08 * two),
                          ("Invented deaths, no rise, and 3% fewer from the 4th to the 10th day after", 1 - 0.03 * ten)):
        report(country, draw.poisson(people * season * change).astype(float), title)


if __name__ == "__main__":
    main()
