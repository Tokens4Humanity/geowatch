"""The study of the 510 regions, as docs/experiments/heat-deaths/protocol.md says, with the changes written there.

The first run, before the changes, is this file at commit 76fd6de. Its table is first-run.csv, beside the protocol:
no change may turn into a rise a region that was not one there.

Usage: python study.py DATA OUT              the real deaths, without 2026
       python study.py DATA OUT --open       also opens January to June 2026, once, at the end
       python study.py DATA OUT --grid       ERA5-Land in every region, to compare. The page does not use it
       python study.py DATA OUT --invented   invented deaths with a known answer, to test this file

Writes OUT/results.json and OUT/regions.csv. They have totals of many years and no daily count.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import pandas as pd

import borrow
import model
import places
import rise
from grid import main_cities

LIMIT, FEW, Z = 5.0, 100, 1.96
# Dates that were not hot are up to one point away from usual, so a range that starts under +1% is not a clear rise.
CLEAR = 1.0
FIRST = Path(__file__).resolve().parent.parent.parent / "docs/experiments/heat-deaths/first-run.csv"
LAST, OPENED = "2025-12-31", "2026-06-30"


def label(rows, key):
    names, member = np.unique([r[key] for r in rows], return_inverse=True)
    return list(names), member


class Country:
    """Tables of [510 regions, days] and everything that follows from them."""

    def __init__(self, data, dead=None, last=LAST, temperature="daily.npz"):
        grid = np.load(data / temperature)
        days = pd.DatetimeIndex(grid["days"])
        pick = (days >= "2008-01-01") & (days <= last)
        self.days, self.heat = days[pick], {k: grid[k][:, pick].astype(float) for k in ("high", "low", "felt")}
        self.rows, self.regions = places.groups(), places.regions()
        self.levels = {"region": ([r["region"] for r in self.rows], np.arange(510)), "middle": label(self.rows, "middle"), "state": label(self.rows, "state"), "country": (["Brasil"], np.zeros(510, int)), "part": label(self.rows, "part")}
        self.allowed, self.block = ~rise.pandemic(self.days), rise.months(self.days)
        self.study = np.asarray(self.days < "2026-01-01")
        self.lost = None
        self.dead = self.read(data) if dead is None else dead
        self.cache = {}

    def read(self, data):
        where = {town: k for k, (_, _, members) in enumerate(self.regions) for town in members}
        out = {name: np.zeros((510, len(self.days))) for name in ("n", "old", "home")}
        kept = lost = 0
        for file in sorted((data / "deaths-all").glob("*.parquet")):
            table = pd.read_parquet(file)
            at = self.days.get_indexer(pd.to_datetime(table.day))
            k = table.place.map(where).fillna(-1).astype(int).to_numpy()
            ok = (at >= 0) & (k >= 0)
            kept, lost = kept + int(table.n[ok].sum()), lost + int(table.n[(at >= 0) & (k < 0)].sum())
            for name in out:
                np.add.at(out[name], (k[ok], at[ok]), table[name].to_numpy()[ok])
        self.lost = {"deaths used": kept, "without a known municipality": lost}
        return out

    def count(self, years=None, series="n", heat="high", share=rise.SHARE, reach=rise.REACH, skip=None, lag=1, seasonal=True, once=True):
        """Seen and expected deaths by region and month. The limit of a hot day always comes from 2008 to 2025."""
        key = (str(years), series, heat, share, reach, str(skip), lag, seasonal, once)
        if key not in self.cache:
            high, dead = self.heat[heat], self.dead[series]
            _, limit = rise.hot_days(high[:, self.study], np.ones(self.study.sum(), bool), share)
            hot = np.nan_to_num(high, nan=-99) >= limit[:, None]
            allowed = self.allowed.copy()
            if skip:
                allowed &= ~np.asarray((self.days >= skip[0]) & (self.days <= skip[1]))
            calm = rise.ordinary(hot, np.isfinite(high), allowed)
            shape = rise.season(dead, calm, self.days, self.levels["state"][1]) if seasonal else None
            expected = rise.usual(dead, calm, allowed, reach, shape)
            seen, wait, used = rise.totals(dead, expected, hot, self.days, lag, once)
            self.cache[key] = seen, wait, hot, limit, expected, calm
        seen, wait = self.cache[key][:2]
        if years is None:
            years = [("2008-01-01", "2025-12-31")]
        month = pd.Series(self.days).groupby(self.block).first()
        keep = np.any([(month >= a) & (month <= b) for a, b in years], axis=0)
        return seen * keep, wait * keep

    def sums(self, tables, level):
        return tuple(rise.group_sums(t, self.levels[level][1]) for t in tables)


LEARN = [("2008-01-01", "2018-12-31")]
TEST = [("2019-01-01", "2020-02-29"), ("2022-04-01", "2025-12-31")]
CLOSED = [("2026-01-01", "2026-06-30")]


def interval(value, error):
    return [round(float(x), 2) for x in rise.percent(np.array([value, value - Z * error, value + Z * error]))]


def whole(tables, weight):
    value, error = rise.ratio(*(t.sum(0)[None] for t in tables), weight)
    return interval(value[0], error[0])


def guesses(country, tables, weight, distance):
    """What each way of borrowing says about every region, from the same years."""
    seen, wait = tables
    y, s = rise.ratio(seen, wait, weight)
    o, e = seen.sum(1), wait.sum(1)
    _, middle = country.levels["middle"]
    _, state = country.levels["state"]
    near, near_error, near_sizes, _ = borrow.nearby(y, s, distance)
    nest, nest_error, nest_sizes, _ = borrow.nested(y, s, middle, state)
    return {"country": borrow.pooled(o, e, np.zeros(510, int)), "state": borrow.pooled(o, e, state), "middle": borrow.pooled(o, e, middle),
            "own": y, "nested": nest, "nearby": near}, {"nested": nest_error, "nearby": near_error}, \
           {"nested: own, middle, state": [round(float(x), 4) for x in nest_sizes], "nearby: own, distance": [round(float(x), 4) for x in near_sizes]}


def levels(country, tables, weight, way, distance):
    """The numbers a region could show: its own, of its middle region, of its state and of the country."""
    _, middle = country.levels["middle"]
    _, state = country.levels["state"]
    out = {}
    for name in ("region", "middle", "state", "country"):
        member = country.levels[name][1]
        seen, wait = country.sums(tables, name)
        y, s = rise.ratio(seen, wait, weight)
        up = np.zeros(member.max() + 1, int)
        up[member] = state
        if name == "region" and way == "nearby":
            guess, error, _, _ = borrow.nearby(y, s, distance)
        elif name == "region":
            guess, error, _, _ = borrow.nested(y, s, middle, state)
        elif name == "country":
            guess, error = y, s
        else:
            guess, error, _, _ = borrow.blend(y, s, [np.eye(len(y)), *([borrow.same(up)] if name == "middle" else [])])
        out[name] = {"member": member, "raw": y, "raw_error": s, "guess": guess, "error": error, "seen": seen.sum(1), "wait": wait.sum(1),
                     "wide": (rise.percent(y + Z * s) - rise.percent(y - Z * s)) / 2}
    return out


def choose(found, allowed=("state", "middle", "region"), limit=LIMIT):
    """The smallest area whose own count is precise enough."""
    shown = np.full(510, "none", dtype="<U7")
    for name in ("country", "state", "middle", "region"):
        if name in allowed:
            f = found[name]
            shown[((f["wide"] <= limit) & (f["seen"] >= FEW))[f["member"]]] = name
    return shown


def verdict(own, shown):
    """A rise has to be in the count of the area itself, and not only after it borrows from others."""
    low, high = min(own[1], shown[1]), max(own[2], shown[2])
    return "rise" if low > CLEAR else "no clear rise" if high < 5 else "cannot tell"


def told(f, i):
    """Number and range of area i after it borrows, and its verdict."""
    shown = interval(f["guess"][i], f["error"][i])
    return (*shown, verdict(interval(f["raw"][i], f["raw_error"][i]), shown))


def read_out(found, shown):
    """Percent, range and verdict of each region at the level it shows."""
    table = []
    for k, name in enumerate(shown):
        if name == "none":
            table.append((None, None, None, "cannot tell"))
            continue
        table.append(told(found[name], found[name]["member"][k]))
    return table


def holds(country, early, areas, test, weight, say):
    """Whether what the first years say, with the smallest area allowed, is still there in the years kept out."""
    shown = choose(early, areas)
    verdicts = np.array([t[3] for t in read_out(early, shown)])
    out = {"labels": {}}
    for v in ("rise", "no clear rise", "cannot tell"):
        pick = verdicts == v
        if pick.sum():
            out["labels"][v] = {"regions": int(pick.sum()), "later": whole((test[0][pick], test[1][pick]), weight)}
            say(f"   {areas[-1]}: {v:14} {pick.sum():3} regions, later: {out['labels'][v]['later']}")
    guess = early[areas[-1]]["guess"]
    seen, wait = country.sums(test, areas[-1])
    value, error = rise.ratio(seen, wait, weight)
    w = 1 / (error ** 2 + 0.03 ** 2)

    def slope(y, w):
        off = guess - np.average(guess, weights=w)
        return np.sum(w * off * y) / np.sum(w * off ** 2)

    drawn = []
    if np.ptp(guess) > 1e-6:
        with np.errstate(divide="ignore", invalid="ignore"):
            lines = np.log((seen @ weight[:1000].T) / (wait @ weight[:1000].T)).T
        for line in lines:
            ok = np.isfinite(line)
            drawn.append(slope(np.where(ok, line, 0), w * ok))
        out["slope"] = [round(float(x), 2) for x in (slope(value, w), *np.percentile(drawn, [2.5, 97.5]))]
    else:
        out["slope"] = [0.0, 0.0, 0.0]
    say(f"   {areas[-1]}: slope of the later rise on the earlier guess, 1 is perfect and 0 is no use:", out["slope"])
    if areas[-1] == "region" and "drawn" not in out:
        # Added after the deaths were seen. It tells whether regions differ inside one state, and opens no number.
        _, state = country.levels["state"]

        def inside(y, w):
            total = np.maximum(np.bincount(state, w), 1e-12)
            own, later = (x - (np.bincount(state, w * x) / total)[state] for x in (guess, y))
            return np.sum(w * own * later) / np.sum(w * own ** 2)

        again = [inside(np.where(np.isfinite(x), x, 0), w * np.isfinite(x)) for x in lines]
        draw, mixed = np.random.default_rng(11), []
        for _ in range(200):
            at = np.lexsort((draw.random(510), state))[np.argsort(np.argsort(state, kind="stable"), kind="stable")]
            mixed.append(inside(value[at], w[at]))
        out["slope inside states"] = [round(float(x), 2) for x in (inside(value, w), *np.percentile(again, [2.5, 97.5]), max(mixed))]
        say("   the same slope inside each state, its range, and the largest of 200 with the regions shuffled inside their states:", out["slope inside states"])
    return bool(out["labels"].get("rise", {"later": [0, -1]})["later"][1] > 0 and out["slope"][1] > 0), out


def invented(country_like, seed=5):
    """Deaths of no one, with a true rise for each state and region."""
    days, hot = country_like.days, None
    high = country_like.heat["high"]
    _, limit = rise.hot_days(high[:, country_like.study], np.ones(country_like.study.sum(), bool))
    hot = np.nan_to_num(high, nan=-99) >= limit[:, None]
    draw = np.random.default_rng(seed)
    state = country_like.levels["state"][1]
    level = draw.normal(0.07, 0.03, 27)
    true = level[state] + draw.normal(0, 0.02, 510)
    people = np.array([sum(m.values()) for _, _, m in country_like.regions], float)
    season = 1 + 0.07 * np.cos(2 * np.pi * (days.day_of_year.to_numpy() - 200) / 365.25)
    mean = people[:, None] * 0.0068 / 365.25 * season * np.exp(true[:, None] * rise.back(hot, 1))
    dead = draw.poisson(mean).astype(float)
    return {"n": dead, "old": draw.binomial(dead.astype(int), 0.6).astype(float), "home": draw.binomial(dead.astype(int), 0.2).astype(float)}, true


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("data", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--invented", action="store_true")
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--grid", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    used = "daily-era5.npz" if args.grid else "daily.npz"
    c, true = Country(args.data, dead={"n": None} if args.invented else None, temperature=used), None
    if args.invented:
        c.dead, true = invented(c)
    weight = rise.weights(c.block[-1] + 1)
    lat, lon = (np.array([p[i] for p in main_cities()]) for i in (4, 5))
    distance = borrow.far(lat, lon)
    out, say = {"lost": c.lost}, lambda *x: print(*x, flush=True)

    say("\n1. The whole country, deaths over the hot day and the next against usual, % (95% range)")
    checks = {"main": {}, "days in a row counted twice, as first frozen": {"once": False}, "28 days each side": {"reach": 28}, "without the shape of the season": {"seasonal": False}, "hottest 5% of days": {"share": 0.05}, "heat index": {"heat": "felt"}, "warm nights (lowest of the day)": {"heat": "low"},
              "without November 2023": {"skip": ("2023-11-01", "2023-11-30")}, "aged 65 or more": {"series": "old"}, "at home": {"series": "home"},
              "only to 2023": {"years": [("2008-01-01", "2023-12-31")]}, "2008 to 2018": {"years": LEARN}, "2019 to 2025": {"years": TEST}}
    out["country"] = {name: whole(c.count(**how), weight) for name, how in checks.items()}
    source = pd.read_csv(args.data / "temperature.csv").source
    checked = ~source.str.contains("no station").to_numpy()
    out["country"]["only regions with a checked temperature"] = whole(tuple(t[checked] for t in c.count()), weight)
    plain, stations = Country(args.data, dead=c.dead, temperature="daily-era5.npz").count(), (source == "station").to_numpy()
    out["country"]["ERA5-Land in every region"] = whole(plain, weight)
    for name, tables in (("as in the study", c.count()), ("with ERA5-Land", plain)):
        out["country"][f"the {stations.sum()} regions with a station, {name}"] = whole(tuple(t[stations] for t in tables), weight)
    for name, value in out["country"].items():
        say(f"   {name:34} {value[0]:+.1f} ({value[1]:+.1f} to {value[2]:+.1f})")

    say("\n2. The same dates of the calendar in other years, when it was not hot. It should give about zero")
    c.count()
    key = next(iter(c.cache))
    _, _, hot, limit, expected, calm = c.cache[key]
    calendar = c.days.month.to_numpy() * 100 + c.days.day.to_numpy()
    often = np.zeros((510, 1232))
    for k in range(510):
        often[k] = np.bincount(calendar[hot[k] & c.allowed], minlength=1232)
    both = calm & np.roll(calm, -1, 1) & np.isfinite(expected) & np.isfinite(np.roll(expected, -1, 1))
    both[:, -1] = False
    both &= c.study
    share = often[:, calendar] * both
    false_seen = np.stack([np.bincount(c.block, x, c.block[-1] + 1) for x in share * (c.dead["n"] + np.roll(c.dead["n"], -1, 1))])
    false_wait = np.stack([np.bincount(c.block, x, c.block[-1] + 1) for x in share * np.nan_to_num(expected + np.roll(expected, -1, 1))])
    out["not hot"] = whole((false_seen, false_wait), weight)
    say("  ", out["not hot"])

    say("\n3. Which way of borrowing tells best the years it did not see? Learns from 2008 to 2018, scored on 2019 to 2025")
    learn, test = c.count(years=LEARN), c.count(years=TEST)
    early_told, _, sizes = guesses(c, learn, weight, distance)
    o, e = test[0].sum(1), test[1].sum(1)
    score = {name: float(borrow.misfit(o, e, g).sum()) for name, g in early_told.items()}
    best = min(score, key=score.get)
    out["borrowing"] = {"misfit": {k: round(v, 1) for k, v in score.items()}, "best": best, "sizes": sizes}
    for name, v in sorted(score.items(), key=lambda x: x[1]):
        drawn = [borrow.misfit(a, b, early_told[name]).sum() - borrow.misfit(a, b, early_told[best]).sum() for a, b in ((test[0] @ w, test[1] @ w) for w in weight[:400])]
        say(f"   {name:8} {v:8.1f}  worse than the best by {v - score[best]:6.1f} (95% of draws {np.percentile(drawn, 2.5):+.1f} to {np.percentile(drawn, 97.5):+.1f})")
    say("   sizes of the real differences:", sizes)

    say("\n4. Do the labels and the differences hold on the years kept out?")
    # A count alone has no protection against chance, and a winner of a larger area means no numbers by region.
    way = "nested"  # Chosen by this same test in the first run, and not chosen again.
    areas = {"country": ("country",), "state": ("state",), "middle": ("state", "middle")}.get(best, ("state", "middle", "region"))
    early = levels(c, learn, weight, way, distance)
    out["kept out"] = {}
    while areas != ("country",):
        passed, out["kept out"][areas[-1]] = holds(c, early, areas, test, weight, say)
        if passed:
            break
        areas = ("state",) if areas != ("state",) else ("country",)
    biased = abs(out["not hot"][0]) > 1.5
    out["borrowing"].update(used=way, areas=areas, biased=biased)
    say("   areas that may have a number:", areas, "| the count is biased, so none has:" , biased)

    say("\n5. All the years, 2008 to 2025")
    found = levels(c, c.count(), weight, way, distance)
    shown = choose(found, () if biased else areas)
    table = read_out(found, shown)
    say("   level shown:", dict(zip(*np.unique(shown, return_counts=True))))
    say("   verdict:", dict(zip(*np.unique([t[3] for t in table], return_counts=True))))

    say("\n6. Checks of each number: the second method, and without November 2023")
    bare = levels(c, c.count(skip=("2023-11-01", "2023-11-30")), weight, way, distance)
    study = np.flatnonzero(c.study)
    hot2 = rise.back(hot, 1).astype(float)[:, study]
    slopes, _ = model.run(c.dead["n"][:, study], lambda k: hot2[k][:, None], c.days[study], c.allowed[study])
    usual_hot = c.count()[1].sum(1)
    second = {name: 100 * (np.bincount(f["member"], np.exp(slopes[:, 0]) * usual_hot) / np.bincount(f["member"], usual_hot) - 1) for name, f in found.items()}
    first = {r["region"]: r for r in pd.read_csv(FIRST, dtype={"region": str}).to_dict("records")}
    final, reasons = [], []
    for k, (row, name) in enumerate(zip(table, shown)):
        reason = "" if name != "none" else "no area is precise enough"
        if name != "none":
            i = found[name]["member"][k]
            value = float(second[name][i])
            raw, wide = found[name]["raw"][i], Z * found[name]["raw_error"][i]
            without = told(bare[name], i)[3]
            if not rise.percent(raw - wide) <= value <= rise.percent(raw + wide):
                reason = "the second method disagrees"
            elif row[3] == "rise" and without != "rise":
                reason = "depends on November 2023"
            elif row[3] == "cannot tell":
                reason = "the range is too wide"
            if not args.invented:
                before = first[c.rows[k]["region"]]
                if before["reason"] == "the second method disagrees" or (row[3] == "rise" and before["verdict"] != "rise" and not reason):
                    reason = "dropped in the first run"
        final.append((*row[:3], "cannot tell" if reason else row[3]))
        reasons.append(reason)
    out["verdicts"] = {str(a): int(b) for a, b in zip(*np.unique([t[3] for t in final], return_counts=True))}
    out["reasons"] = {str(a): int(b) for a, b in zip(*np.unique([r for r in reasons if r], return_counts=True))}
    say("   final:", out["verdicts"], out["reasons"])

    if args.open:
        say("\n7. January to June 2026, never used above")
        later = Country(args.data, dead={"n": None} if args.invented else None, last=OPENED, temperature=used)
        if args.invented:
            later.dead, _ = invented(later)
        closed = later.count(years=CLOSED)
        more = rise.weights(later.block[-1] + 1)
        final_verdict = np.array([t[3] for t in final])
        out["2026"] = {"country": whole(closed, more)}
        for v in ("rise", "no clear rise", "cannot tell"):
            pick = final_verdict == v
            if pick.sum() and closed[1][pick].sum() > 0:
                out["2026"][v] = whole((closed[0][pick], closed[1][pick]), more)
        say("  ", out["2026"])

    say("\n8. The days after, in one model with the season, the day of the week and holidays")
    big = np.flatnonzero(c.dead["n"][:, study].mean(1) >= 2)
    lag, add = model.run(c.dead["n"][big][:, study], lambda i: model.days_after(hot[big[i]][study].astype(float), 28), c.days[study], c.allowed[study])
    weight_of = c.dead["n"][big].sum(1)
    out["after"] = {}
    for title, pick in [("Brasil", np.ones(len(big), bool))] + [(p, c.levels["part"][1][big] == i) for i, p in enumerate(c.levels["part"][0])]:
        v, cov = model.together(lag[pick], add[pick], weight_of[pick], rise.months(c.days[study]))
        total = []
        for last in range(29):
            one = (np.arange(29) <= last).astype(float)
            total.append([round(float(100 * one @ v), 2), round(float(196 * np.sqrt(one @ cov @ one)), 2)])
        out["after"][title] = {"regions": int(pick.sum()), "each day": [round(float(100 * x), 2) for x in v], "error": [round(float(196 * np.sqrt(cov[i, i])), 2) for i in range(29)], "added up": total}
        say(f"   {title:14} " + ", ".join(f"to day {d}: {total[d][0]:+.1f} ± {total[d][1]:.1f}" for d in (1, 3, 7, 14, 21, 28)))

    say("\n9. Each day by how long ago the last hot day was, against usual, and what chance alone gives")
    since = np.full(hot.shape, 99)
    for k in range(14, -1, -1):
        since[:, k:][hot[:, :hot.shape[1] - k]] = k
    good = np.isfinite(expected) & c.allowed & c.study & (since <= 14)
    still = np.isfinite(expected) & calm & c.study
    out["since"] = {}
    for name in ("part", "state", "middle", "region"):
        names, member = c.levels[name]
        o, e = (np.stack([np.bincount(member, (np.nan_to_num(x) * (good & (since == k))).sum(1)) for k in range(15)], 1) for x in (c.dead["n"], expected))
        # Ordinary days: how far the deaths of one month are from usual, for each expected death.
        by_month = [np.zeros((len(names), c.block[-1] + 1)) for _ in range(2)]
        for table, x in zip(by_month, (c.dead["n"], expected)):
            np.add.at(table, (member[:, None], c.block[None]), np.nan_to_num(x) * still)
        extra = np.array([max(1.0, np.sum((a[b > 0] - b[b > 0]) ** 2) / np.sum(b)) for a, b in zip(*by_month)])
        out["since"][name] = {n: {"percent": [round(float(x), 1) for x in 100 * (a / b - 1)], "chance": [round(float(x), 1) for x in 196 * np.sqrt(f / b)]} for n, a, b, f in zip(names, o, e, extra)}
    for n, row in out["since"]["part"].items():
        say(f"   {n:14}", " ".join(f"{a:+.1f}±{b:.1f}" for a, b in zip(row["percent"][:9], row["chance"])))

    for name in ("part", "state"):
        seen, wait = c.sums(c.count(), name)
        y, s = rise.ratio(seen, wait, weight)
        out[name] = {n: interval(a, b) for n, a, b in zip(c.levels[name][0], y, s)}
    if true is not None:
        truth = []
        for k, name in enumerate(shown):
            f = found[name] if name != "none" else None
            if f is not None:
                mates = f["member"] == f["member"][k]
                truth.append(final[k][1] <= rise.percent(np.average(true[mates], weights=found["region"]["wait"][mates])) <= final[k][2])
        say("\nInvented deaths: the range holds the true value in", round(100 * np.mean(truth), 1), "% of the regions shown")
    people = [sum(m.values()) for _, _, m in c.regions]
    frame = pd.DataFrame([{**r, "people": p, "temperature": d, "hot_from": round(float(x), 1), "hot_days": int((h & c.allowed & c.study).sum()), "level": s, "rise": t[0], "low": t[1], "high": t[2], "verdict": t[3], "reason": w,
                           "own_rise": None if s == "none" else interval(found[s]["raw"][found[s]["member"][k]], 0)[0], "deaths_seen": None if s == "none" else int(found[s]["seen"][found[s]["member"][k]]), "deaths_usual": None if s == "none" else int(round(found[s]["wait"][found[s]["member"][k]]))}
                          for k, (r, p, d, x, h, s, t, w) in enumerate(zip(c.rows, people, source, limit, hot, shown, final, reasons))])
    frame.to_csv(args.out / "regions.csv", index=False)
    (args.out / "results.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()
