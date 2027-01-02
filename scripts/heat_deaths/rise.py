"""Deaths on the hottest days of a place and the day after, against its usual deaths at that time of year.

Everything here works on tables of [places, days]. No file is read.
"""
import numpy as np
import pandas as pd

SHARE, REACH, AFTER, ENOUGH, DRAWS = 0.03, 60, 3, 20, 2000


def pandemic(days):
    return np.asarray((days >= "2020-03-01") & (days < "2022-04-01"))


def back(x, k):
    """Whether x is true on the day or on any of the k days before it, along the last axis."""
    out = x.copy()
    for i in range(1, k + 1):
        out[..., i:] |= x[..., :-i]
    return out


def hot_days(high, allowed, share=SHARE):
    """The hottest 3% of the days with a temperature, in each place, and the temperature they start at."""
    limits = np.empty(len(high))
    for k, line in enumerate(high):
        values = np.sort(line[np.isfinite(line) & allowed])[::-1]
        limits[k] = values[round(share * len(values)) - 1]
    return np.nan_to_num(high, nan=-99) >= limits[:, None], limits


def ordinary(hot, known, allowed):
    """Days that are not hot, do not follow a hot day within three days and have the temperatures to tell."""
    return ~back(hot, AFTER) & ~back(~known, AFTER) & allowed


def season(dead, calm, days, member):
    """How the usual deaths of each group move along the calendar, from its ordinary days of all years.

    Three waves a year and one level for each year, in a Poisson model. Only the waves are kept.
    """
    turn = 2 * np.pi * (days.day_of_year.to_numpy() - 1) / 365.25
    waves = np.column_stack([f(k * turn) for k in (1, 2, 3) for f in (np.cos, np.sin)])
    years = (days.year.to_numpy()[:, None] == np.unique(days.year)).astype(float)
    size = dead.sum(1, keepdims=True) / dead.shape[1]
    seen, base = group_sums(dead * calm, member), group_sums(calm * size, member)
    out = np.empty((len(seen), len(days)))
    for g, (y, n) in enumerate(zip(seen, base)):
        use = n > 0
        x = np.column_stack([waves, years[:, (years[use].sum(0) > 0)]])[use]
        slope = np.zeros(x.shape[1])
        for _ in range(20):
            mean = n[use] * np.exp(x @ slope)
            step = np.linalg.solve((x * mean[:, None]).T @ x + 1e-9 * np.eye(len(slope)), x.T @ (y[use] - mean))
            slope += step
            if abs(step).max() < 1e-8:
                break
        out[g] = np.exp(waves @ slope[:6])
    return out[member]


def usual(dead, calm, allowed, reach=REACH, shape=None):
    """Usual deaths of each day: the average of the ordinary days up to `reach` days before and after it.

    The day itself is left out. With `shape`, the average is moved to the place of the day in the season.
    """
    shape = np.ones(dead.shape) if shape is None else shape
    pad = lambda x: np.concatenate([np.zeros((len(x), 1)), np.cumsum(x, axis=1)], axis=1)
    total, count, moved, size = pad(dead * calm), pad(calm.astype(float)), pad(shape * calm), dead.shape[1]
    a, b = np.maximum(0, np.arange(size) - reach), np.minimum(size, np.arange(size) + reach + 1)
    n = count[:, b] - count[:, a] - calm
    with np.errstate(invalid="ignore", divide="ignore"):
        mean = shape * (total[:, b] - total[:, a] - dead * calm) / (moved[:, b] - moved[:, a] - shape * calm)
    mean[(n < ENOUGH) | ~np.broadcast_to(allowed, mean.shape)] = np.nan
    return mean


def months(days):
    """Each calendar month of each year is one block. Places share the blocks, and so the heat waves."""
    return pd.factorize(days.year * 100 + days.month, sort=True)[0]


def totals(dead, expected, hot, days, lag=1, once=True):
    """Seen and expected deaths over each hot day and the `lag` days after it, by place and month.

    In a run of hot days, the middle ones are also the day after another. They count one time, or two without `once`, as in the first rule.
    """
    size, block = dead.shape[1], months(days)
    if once:
        use = back(hot, lag) & np.isfinite(expected)
        seen, wait = dead * use, np.nan_to_num(expected) * use
    else:
        use = hot[:, :size - lag].copy()
        for i in range(lag + 1):
            use &= np.isfinite(expected[:, i:size - lag + i])
        seen = sum(dead[:, i:size - lag + i] for i in range(lag + 1)) * use
        wait = sum(np.nan_to_num(expected[:, i:size - lag + i]) for i in range(lag + 1)) * use
    add = lambda x: np.stack([np.bincount(block[:x.shape[1]], line, block[-1] + 1) for line in x])
    return add(seen), add(wait), use.sum(1)


def weights(blocks, draws=DRAWS, seed=7):
    return np.random.default_rng(seed).multinomial(blocks, np.full(blocks, 1 / blocks), draws).astype(float)


def ratio(seen, expected, weight):
    """Log of seen over expected and its error, for lines of months.

    The error is the larger of two: months drawn again, and plain counting of the deaths seen.
    """
    o, e = seen.sum(-1), expected.sum(-1)
    with np.errstate(divide="ignore", invalid="ignore"):
        drawn = np.log((seen @ weight.T) / (expected @ weight.T))
        drawn[~np.isfinite(drawn)] = np.nan
        value = np.log(o / e)
        error = np.fmax(np.nanstd(drawn, axis=-1), np.sqrt(1 / np.maximum(o, 1e-9)))
    return value, error


def percent(x):
    return 100 * (np.exp(x) - 1)


def group_sums(table, member):
    """Add the lines of places that have the same label. Labels are 0, 1, 2..."""
    out = np.zeros((member.max() + 1, table.shape[1]))
    np.add.at(out, member, table)
    return out
