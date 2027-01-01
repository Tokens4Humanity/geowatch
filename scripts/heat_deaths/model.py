"""A second way to count, with the season, the day of the week and holidays in one model for each place.

Deaths of a day follow a Poisson model with extra variation. The season is a smooth curve with one knot every
two months of every year, so each year has its own winter. The errors add up months, and places in the same month
count together, because one heat wave or one epidemic covers many places.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

import numpy as np
from scipy.interpolate import BSpline

import rise

FIXED = ((1, 1), (4, 21), (5, 1), (9, 7), (10, 12), (11, 2), (11, 15), (12, 24), (12, 25), (12, 31))


def easter(year):
    a, b, c = year % 19, year // 100, year % 100
    d = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    e = (32 + 2 * (b % 4) + 2 * (c // 4) - d - c % 4) % 7
    f = d + e - 7 * ((a + 11 * d + 22 * e) // 451) + 114
    return date(year, f // 31, f % 31 + 1)


def holidays(days):
    moving = {easter(y) + timedelta(days=k) for y in set(days.year) for k in (-48, -47, -2, 0, 60)}
    return np.array([(d.month, d.day) in FIXED or d.date() in moving for d in days], float)


def season(days, every=61):
    """Columns of a cubic spline over the whole period. They add up to one, so there is no other constant."""
    x = np.arange(len(days), dtype=float)
    inner = np.linspace(0, len(days) - 1, max(4, round(len(days) / every)) + 1)
    knots = np.concatenate([[inner[0]] * 3, inner, [inner[-1]] * 3])
    return BSpline.design_matrix(x, knots, 3).toarray()


def fit(dead, columns, base, allowed):
    """One place. Returns the slopes of `columns` and what each month adds to their error."""
    x = np.column_stack([columns, base])[allowed]
    y = dead[allowed]
    x = x[:, np.r_[np.ones(columns.shape[1], bool), (abs(x[:, columns.shape[1]:]).sum(0) > 1e-6)]]
    slope = np.zeros(x.shape[1])
    slope[columns.shape[1]:] = np.linalg.lstsq(x[:, columns.shape[1]:], np.full(len(y), np.log(max(y.mean(), 1e-3))), rcond=None)[0]
    ridge = 1e-6 * np.eye(x.shape[1])
    for _ in range(25):
        mean = np.exp(np.clip(x @ slope, -12, 9))
        inverse = np.linalg.inv((x * mean[:, None]).T @ x + ridge)
        step = inverse @ (x.T @ (y - mean))
        slope += step
        if abs(step).max() < 1e-7:
            break
    mean = np.exp(x @ slope)
    return slope[:columns.shape[1]], (x * (y - mean)[:, None]) @ inverse[:, :columns.shape[1]], mean


def days_after(hot, lags):
    """One column for each day after a hot day, from 0 to `lags`."""
    return np.column_stack([np.concatenate([np.zeros(k), hot[:len(hot) - k]]) for k in range(lags + 1)])


def together(slopes, adds, weight, block):
    """Weighted average of the slopes of many places. Months that the places share are added before squaring."""
    weight = np.asarray(weight, float) / np.sum(weight)
    value = np.tensordot(weight, slopes, 1)
    total = np.zeros((block.max() + 1, slopes.shape[1]))
    for w, part in zip(weight, adds):
        total += w * part
    return value, total.T @ total


def run(dead, make, days, allowed, block=None):
    """The model for each place. `make` gives the columns of place k."""
    block = rise.months(days) if block is None else block
    week = (days.dayofweek.to_numpy()[:, None] == np.arange(1, 7)).astype(float)
    base = np.column_stack([season(days), week, holidays(days)])

    def one(k):
        slope, parts, _ = fit(dead[k], make(k), base, allowed)
        out = np.zeros((block.max() + 1, len(slope)))
        np.add.at(out, block[allowed], parts)
        return slope, out

    with ThreadPoolExecutor(3) as pool:
        slopes, adds = zip(*pool.map(one, range(len(dead))))
    return np.array(slopes), np.array(adds)
