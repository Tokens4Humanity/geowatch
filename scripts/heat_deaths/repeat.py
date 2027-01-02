"""Repeat the published results of discussion 18 with separate code, before any new place is opened.

Usage: python repeat.py DATA

The published counts are by PAMF2 and Eduardo-Ferraz. They add two days for each hot day, so the middle days of a
run count twice. This file keeps that rule, to compare the same thing. The study counts each day once. Needs deaths.py --places and stations.py first.
"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd

DATA = Path(sys.argv[1])
DAYS = pd.date_range("2012-01-01", "2025-12-31")
# City code, station, PAMF2 (60 days, no November 2023), Eduardo-Ferraz main rule (28 days), the same with 60 days.
CITIES = {"Rio de Janeiro": ("330455", "A621", 11.2, None, None), "Campo Grande": ("500270", "A702", 12.9, 18.2, 15.8),
          "Porto Alegre": ("431490", "A801", 14.7, 13.1, 14.8), "Cuiabá": ("510340", "A901", 16.4, 11.1, 14.1),
          "Goiânia": ("520870", "A002", 9.5, 10.1, 10.2), "Manaus": ("130260", "A101", 8.3, 3.8, 7.6),
          "Teresina": ("221100", "A312", 5.0, 3.8, 4.5), "São Paulo": ("355030", "A701", 8.0, None, None),
          "Belo Horizonte": ("310620", "A521", 5.0, None, None), "Curitiba": ("410690", "A807", 4.3, None, None),
          "Brasília": ("530010", "A001", 7.7, None, None), "Salvador": ("292740", "A401", 1.5, None, None),
          "Fortaleza": ("230440", "A305", 0.3, None, None), "Belém": ("150140", "A201", -0.2, None, None)}
pandemic = np.asarray((DAYS >= "2020-03-01") & (DAYS < "2022-04-01"))
november = np.asarray((DAYS.year == 2023) & (DAYS.month == 11))


def load():
    deaths = pd.concat(pd.read_parquet(f) for f in sorted((DATA / "deaths-known").glob("*.parquet")))
    deaths["day"] = pd.to_datetime(deaths.day)
    parts = pd.concat(pd.read_parquet(f) for f in sorted((DATA / "stations").glob("*.parquet")))
    heat = parts.groupby(["code", "day"]).agg(readings=("readings", "sum"), high=("high", "max")).reset_index()
    heat = heat[heat.readings >= 20]
    heat["day"] = pd.to_datetime(heat.day)
    return deaths, heat


def back(x, k):
    """Whether any of x is true on the day or the k days before it."""
    return np.logical_or.reduce([np.concatenate([np.zeros(i, bool), x[:len(x) - i]]) for i in range(k + 1)])


def study(dead, high, limit=None, reach=60, without=None, by_waves=True, draws=2000):
    """Deaths over the hot day and the next, against the average of ordinary days up to `reach` days away."""
    without = np.zeros(len(DAYS), bool) if without is None else without
    known = np.isfinite(high) & ~without
    if limit is None:
        values = np.sort(high[known])[::-1]
        limit = values[round(0.03 * len(values)) - 1]
    hot = known & (np.nan_to_num(high, nan=-99) >= limit)
    calm = ~back(hot, 3) & ~back(~known, 3) & ~pandemic
    usual = np.full(len(DAYS), np.nan)
    total, count = np.concatenate([[0], np.cumsum(dead * calm)]), np.concatenate([[0], np.cumsum(calm)])
    for t in range(len(DAYS)):
        a, b = max(0, t - reach), min(len(DAYS), t + reach + 1)
        n, s = count[b] - count[a] - calm[t], total[b] - total[a] - dead[t] * calm[t]
        usual[t] = s / n if n >= 20 else np.nan
    usual[pandemic | without] = np.nan
    at = np.flatnonzero(hot[:-1] & np.isfinite(usual[:-1]) & np.isfinite(usual[1:]))
    seen, expected = dead[at] + dead[at + 1], usual[at] + usual[at + 1]
    wave = np.cumsum(np.concatenate([[0], np.diff(at) > 3])) if by_waves else DAYS.year.values[at]
    _, wave = np.unique(wave, return_inverse=True)
    s, e = np.bincount(wave, seen), np.bincount(wave, expected)
    pick = np.random.default_rng(7).integers(0, len(s), (draws, len(s)))
    low, high_ = np.percentile(100 * (s[pick].sum(1) / e[pick].sum(1) - 1), [2.5, 97.5])
    return dict(limit=limit, hot=int((hot & ~pandemic).sum()), used=len(at), pooled=100 * (seen.sum() / expected.sum() - 1),
                each=100 * np.mean(seen / expected - 1), low=low, top=high_, seen=seen.sum(), expected=expected.sum())


if __name__ == "__main__":
    deaths, heat = load()
    series = {c: deaths[deaths.place == code].set_index("day").n.reindex(DAYS, fill_value=0).to_numpy(float) for c, (code, *_) in CITIES.items()}
    highs = {c: heat[heat.code == s].set_index("day").high.reindex(DAYS).to_numpy(float) for c, (_, s, *_) in CITIES.items()}
    rio = "Rio de Janeiro"
    for title, skip, want in (("with November 2023", None, "144 days, +10.8%"), ("without November 2023", november, "138 days, +10.4%")):
        r = study(series[rio], highs[rio], 38.0, 28, skip, by_waves=False)
        print(f"Rio, 38 °C at Vila Militar, 28 days, {title}: {r['used']} hot days, {r['each']:+.1f}% average of days, {r['pooled']:+.1f}% pooled ({r['low']:+.1f} to {r['top']:+.1f}) | published {want}")
    print("\nCity              limit  28 days, with November 2023       published | 60 days, with Nov 2023  published | 60 days, without   published")
    for city, (_, _, pamf2, main, wide) in CITIES.items():
        a, b, c = study(series[city], highs[city], None, 28), study(series[city], highs[city]), study(series[city], highs[city], without=november)
        show = lambda r, v, want: f"{r['used']:3}/{r['hot']:3} {r[v]:+5.1f} ({r['low']:+5.1f} to {r['top']:+5.1f}) {'' if want is None else format(want, '+.1f'):>5}"
        print(f"{city:16} {a['limit']:5.1f}  {show(a, 'pooled', main)} | {show(b, 'pooled', wide)} | {show(c, 'each', pamf2)}")
    six = ["Campo Grande", "Porto Alegre", "Cuiabá", "Goiânia", "Manaus", "Teresina"]
    for reach, want in ((28, "+10.6%"), (60, "+10.8%")):
        rows = [study(series[c], highs[c], None, reach) for c in six]
        print(f"six capitals together, {reach} days: {100 * (sum(r['seen'] for r in rows) / sum(r['expected'] for r in rows) - 1):+.1f}% | published {want}")
