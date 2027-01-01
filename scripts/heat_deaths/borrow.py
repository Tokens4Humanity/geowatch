"""Ways for a region with few deaths to borrow strength from others, and how to compare them on years kept out.

Each place has the log of seen over expected deaths, y, and its error, s. Groups are labels 0, 1, 2...
"""
import numpy as np
from scipy.optimize import minimize


def pooled(seen, expected, member):
    """The number of the whole group for each of its places."""
    return np.log(np.bincount(member, seen) / np.bincount(member, expected))[member]


def far(lat, lon):
    """Kilometres between every two places."""
    p, q = np.radians(lat), np.radians(lon)
    inside = np.sin(p)[:, None] * np.sin(p) + np.cos(p)[:, None] * np.cos(p) * np.cos(q[:, None] - q)
    return 6371 * np.arccos(np.clip(inside, -1, 1))


def blend(y, s, likeness):
    """Each place drawn toward the places like it, as far as the numbers themselves support.

    True values vary around one mean for the country. `likeness` has matrices with 1 on the diagonal: how much two
    places share of each part of that variation. The size of each part comes from the data, by restricted likelihood.
    Returns the best guess and its error for each place, with the sizes of the parts as standard deviations.
    """
    size, ones = len(y), np.ones(len(y))

    def pieces(sizes):
        prior = sum(v * k for v, k in zip(sizes, likeness))
        cover = prior + np.diag(s ** 2)
        inverse = np.linalg.inv(cover)
        weight = inverse @ ones
        mean = weight @ y / weight.sum()
        return prior, cover, inverse, weight, mean

    def cost(roots):
        _, cover, inverse, weight, mean = pieces(roots ** 2)
        off = y - mean
        return np.linalg.slogdet(cover)[1] + np.log(weight.sum()) + off @ inverse @ off

    best = min((minimize(cost, np.full(len(likeness), start), method="L-BFGS-B", bounds=[(0, 0.5)] * len(likeness))
                for start in (0.02, 0.06)), key=lambda r: r.fun)
    prior, _, inverse, weight, mean = pieces(best.x ** 2)
    guess = mean + prior @ inverse @ (y - mean)
    left = ones - prior @ weight
    error = np.sqrt(np.maximum(0, np.diag(prior - prior @ inverse @ prior) + left ** 2 / weight.sum()))
    return guess, error, best.x, mean


def same(member):
    return (member[:, None] == member).astype(float)


def nested(y, s, *members):
    return blend(y, s, [np.eye(len(y)), *map(same, members)])


def nearby(y, s, distance, reach=300):
    return blend(y, s, [np.eye(len(y)), np.exp(-distance / reach)])


def misfit(seen, expected, guess):
    """Poisson deviance of each place: how far the deaths seen later are from what the guess implies."""
    told = expected * np.exp(guess)
    with np.errstate(divide="ignore", invalid="ignore"):
        return 2 * (np.where(seen > 0, seen * np.log(seen / told), 0) - (seen - told))
