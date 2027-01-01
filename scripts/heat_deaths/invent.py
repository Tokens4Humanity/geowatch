"""Invented deaths with a known answer: what does each limit of the rule cost?

Usage: python invent.py DATA [RUNS]

Uses the real temperature and the real number of people of the 510 regions. No death record is read.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import pandas as pd

import borrow
import places
import rise

data, runs = Path(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else 6
grid = np.load(data / "daily.npz")
days = pd.DatetimeIndex(grid["days"])
pick = (days >= "2008-01-01") & (days <= "2025-12-31")
days, high = days[pick], grid["high"][:, pick].astype(float)
allowed, known = ~rise.pandemic(days), np.isfinite(high)
hot, _ = rise.hot_days(high, np.ones(len(days), bool))
told = places.groups()
label = lambda key: np.unique([g[key] for g in told], return_inverse=True)[1]
middle, state = label("middle"), label("state")
people = np.array([sum(m.values()) for _, _, m in places.regions()], float)
after, calm = rise.back(hot, 1), rise.ordinary(hot, known, allowed)
weight = rise.weights(rise.months(days)[-1] + 1, 1000)
draw = np.random.default_rng(2027)
season = 1 + 0.06 * np.cos(2 * np.pi * (days.day_of_year.to_numpy() - 200) / 365.25)
LIMITS = (4, 5, 6, 8, 10)
tally = {(w, k): [] for w in LIMITS for k in ("region", "middle", "state", "none", "rise", "false rise", "missed", "covered")}
for run in range(runs):
    level = draw.normal(0.06, 0.03, state.max() + 1) * (draw.random(state.max() + 1) > 0.25)
    true = level[state] + draw.normal(0, 0.025, 510) * (level[state] != 0)
    # A slow common wave for each state, as epidemics make, over the plain chance of counting.
    steps = draw.normal(0, 1, (state.max() + 1, len(days) + 60))
    wave = np.stack([np.convolve(x, np.hanning(41), "same")[30:-30] for x in steps])
    wave = 0.05 * (wave / wave.std(1, keepdims=True))[state]
    dead = draw.poisson(people[:, None] * 0.0066 / 365.25 * season * np.exp(wave + true[:, None] * after)).astype(float)
    expected = rise.usual(dead, calm, allowed, shape=rise.season(dead, calm, days, state))
    o, e, _ = rise.totals(dead, expected, hot, days)
    found = {}
    for name, member in (("region", np.arange(510)), ("middle", middle), ("state", state)):
        a, b = rise.group_sums(o, member), rise.group_sums(e, member)
        y, s = rise.ratio(a, b, weight)
        up = np.zeros(member.max() + 1, int)
        up[member] = state
        guess, error, sizes, _ = borrow.blend(y, s, [np.eye(len(y)), *([borrow.same(up)] if name != "state" else [])])
        truth = np.bincount(member, true * b.sum(1)[member] / np.bincount(member)[member]) / b.sum(1) if name == "region" else np.bincount(member, true * e.sum(1)) / np.bincount(member, e.sum(1))
        wide = (rise.percent(y + 1.96 * s) - rise.percent(y - 1.96 * s)) / 2
        found[name] = member, guess, error, wide, truth
    for w in LIMITS:
        level_of, clear, sure, fit = np.full(510, "none  "), np.zeros(510, bool), np.zeros(510, bool), np.zeros(510, bool)
        for name in ("state", "middle", "region"):
            member, guess, error, wide, truth = found[name]
            good = (wide <= w)[member]
            level_of[good] = name
            clear[good] = (guess - 1.96 * error > 0)[member][good]
            sure[good] = (truth <= 0.005)[member][good]
            fit[good] = (abs(truth - guess) <= 1.96 * error)[member][good]
        shown = level_of != "none  "
        for name in ("region", "middle", "state", "none"):
            tally[w, name].append((np.char.strip(level_of) == name).sum())
        tally[w, "rise"].append(clear.sum())
        tally[w, "false rise"].append((clear & sure).sum())
        tally[w, "missed"].append((shown & ~clear & ~sure).sum())
        tally[w, "covered"].append(100 * fit[shown].mean())
print("limit | own number | middle region | state | cannot tell || clear rise | of them false | real rise not clear | range holds the truth")
for w in LIMITS:
    print(f"±{w:2} points | " + " | ".join(f"{np.mean(tally[w, k]):6.1f}" for k in ("region", "middle", "state", "none", "rise", "false rise", "missed", "covered")))
