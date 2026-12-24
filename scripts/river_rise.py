"""Replay the gauge-detail rise rule on SGB SACE station series.

python3 scripts/river_rise.py fetch FOLDER   downloads each allowlisted station report once
python3 scripts/river_rise.py study FOLDER   prints the numbers quoted in docs/RIVER_RISE.md
"""
import bisect
import calendar
import collections
import concurrent.futures
import glob
import gzip
import json
import os
import re
import statistics
import sys
import time
import urllib.request

REPORT = "https://sace.sgb.gov.br/niveis/relatorio.php?apenas_grafico=sim&"
AGENT = "Geowatch study (https://github.com/Tokens4Humanity/geowatch)"
HOUR = 3600
FLOOR, SLACK, STEP, BACK, DELAY = 10, 20, 100, 5, 1
JUMP, JUMP_SHARE, PACE = 50, 0.8, 0.5
SUDDEN, SUDDEN_SHARE = 30, 0.5


def fetch(folder):
    os.makedirs(folder, exist_ok=True)
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with open(os.path.join(root, "src", "backup.json"), encoding="utf-8") as f:
        stations = [row["q"] for row in json.load(f)["river"]["rows"]]

    def one(item):
        path = os.path.join(folder, f"{item[0]:03d}.json.gz")
        if os.path.exists(path):
            return "cached"
        try:
            request = urllib.request.Request(REPORT + item[1], headers={"User-Agent": AGENT})
            html = urllib.request.urlopen(request, timeout=60).read().decode("utf-8", "ignore")
        except Exception:
            return "failed"
        finally:
            time.sleep(1)
        names = ("labels", "valoresCota")
        found = [re.search(r"const %s = \[([^\]]*)" % n, html) for n in names]
        if not all(found) and "Última medição" in html:
            return "unreadable"
        labels, values = (
            [s.strip("' ") for s in m[1].split(",") if s.strip()] if m else [] for m in found
        )
        record = {
            "q": item[1],
            "labels": labels,
            "values": values,
            "thresholds": re.findall(r'nome: "([^"]+)", cor: "[^"]+", valor: "([^"]+)"', html),
            "fetched": time.time(),
        }
        with gzip.open(path + ".part", "wt", encoding="utf-8") as out:
            json.dump(record, out)
        os.replace(path + ".part", path)
        return "saved" if labels else "saved without a series"

    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        print(dict(collections.Counter(pool.map(one, enumerate(stations)))))


def load(path):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        record = json.load(f)
    readings = {}
    for label, value in zip(record["labels"], record["values"]):
        try:
            stamp = calendar.timegm(time.strptime(label.strip(), "%Y-%m-%d %H:%M:%S"))
            readings[stamp + 3 * HOUR] = float(value)
        except ValueError:
            continue
    record["t"] = sorted(readings)
    record["v"] = [readings[t] for t in record["t"]]
    record["kind"] = {
        float(v): json.loads('"%s"' % n).lower()
        for n, v in record["thresholds"]
        if re.fullmatch(r"-?[\d.]+", v)
    }
    record["th"] = sorted(record["kind"])
    record["size"] = os.path.getsize(path)
    return record


def same_gauge(a, b):
    first = dict(zip(a["t"], a["v"]))
    pairs = [(first[t], v) for t, v in zip(b["t"], b["v"]) if t in first]
    close = sum(abs(x - y) <= 1 for x, y in pairs)
    return a["th"] == b["th"] and len(pairs) >= 50 and close >= 0.95 * len(pairs)


def change(t, v, i, window=6):
    start = t[i] - window * HOUR
    j = bisect.bisect_left(t, start, 0, i + 1)
    k = bisect.bisect_right(t, t[i] - HOUR, 0, i + 1) - 1
    if j >= i or t[j] - start > 45 * 60 or k < j or t[k] < t[i] - 75 * 60:
        return None
    steps = [abs(v[n] - v[n - 1]) for n in range(j + 1, i + 1)]
    if any(t[n] - t[n - 1] > 90 * 60 for n in range(j + 1, i + 1)) or max(steps) > STEP:
        return None
    net, recent, moved = v[i] - v[j], v[i] - v[k], sum(steps)
    drop, lift = max(v[j : i + 1]) - v[i], v[i] - min(v[j : i + 1])
    calm = moved <= 2 * abs(net) + SLACK
    jump = max(steps) >= JUMP and max(steps) >= JUMP_SHARE * moved
    last = max(steps[k - j :], default=0)
    crest = net >= 0 and drop >= BACK and recent >= 0
    trough = net <= 0 and lift >= BACK and recent <= 0
    return {
        "net": net,
        "hours": (t[i] - t[j]) / HOUR,
        "recent": recent,
        "drop": drop,
        "back": drop if net > 0 else lift,
        "moved": moved,
        "calm": calm,
        "shown": calm and not jump and not crest and not trough,
        "jump": jump,
        "sudden": last >= SUDDEN and last >= SUDDEN_SHARE * recent,
        "turn": crest or trough,
    }


def projection(station, i, window, horizon, pace=PACE, still_rising=True, steps=False):
    found = change(station["t"], station["v"], i, window)
    level = station["v"][i]
    target = next((x for x in station["th"] if x > level), None)
    if not found or not found["shown"] or target is None or found["net"] < FLOOR:
        return None
    rate = found["net"] / found["hours"]
    recent = found["recent"]
    if still_rising and (found["drop"] > 0 or recent < pace * rate or recent <= 0):
        return None
    if still_rising and found["sudden"] and not steps:
        return None
    eta = (target - level) / rate
    return (target, eta) if DELAY < eta <= horizon else None


def hourly(t):
    due = 0
    for i, stamp in enumerate(t):
        if stamp >= due:
            due = stamp + HOUR
            yield i


def quantile(values, share):
    return values[min(len(values) - 1, int(len(values) * share))]


def find_crossings(stations):
    kept, gaps, tally, back = [], [], collections.Counter(), []
    for number, station in enumerate(stations):
        t, v = station["t"], station["v"]
        for threshold in station["th"]:
            above = -1e18
            for i in range(1, len(t)):
                if v[i - 1] >= threshold:
                    above = t[i - 1]
                if not (v[i - 1] < threshold <= v[i] and t[i] - above > 12 * HOUR):
                    continue
                later = [v[k] for k in range(i + 1, min(len(t), i + 5)) if t[k] - t[i] <= HOUR]
                held = bool(later) and min(later) >= threshold
                if t[i] - t[i - 1] > 3 * HOUR:
                    tally["after a gap over 3 h"] += 1
                    tally["after a gap over 3 h and held"] += held
                    if held:
                        gaps.append((number, threshold, i))
                elif not later:
                    tally["no reading in the following hour"] += 1
                elif not held:
                    tally["fell back within the hour"] += 1
                else:
                    kept.append((number, threshold, i))
                    tally["with under 12 h of series before"] += t[i] - t[0] < 12 * HOUR
                    low = next((k for k in range(i - 1, -1, -1) if v[k] <= threshold - 50), None)
                    if low is not None:
                        back.append((t[i] - t[low]) / HOUR)
    return kept, gaps, tally, sorted(back)


def add_steps(stations):
    for step in (20, 25, 30, 40, 50, 60, 75, 99):
        tried, tally = 0, collections.Counter()
        for station in stations:
            t, v = station["t"], station["v"]
            for i in list(hourly(t))[::5]:
                if not station["th"] or t[i] - t[0] < 6 * HOUR:
                    continue
                tried += 1
                before = projection(station, i, 6, 6, steps=True)
                v[i] += step
                found = change(t, v, i)
                tally["shown"] += bool(found and found["shown"])
                tally["old"] += not before and bool(projection(station, i, 6, 6, steps=True))
                tally["new"] += not before and bool(projection(station, i, 6, 6))
                v[i] -= step
        print(
            f"  {step:2d} cm | {tried} | {tally['shown'] / tried:4.0%}"
            f" | {tally['old']:4d} | {tally['new']:4d}"
        )


def replay(stations, crossings, window, horizon, **rule):
    shown, outcomes = collections.defaultdict(list), []
    for number, station in enumerate(stations):
        t, v = station["t"], station["v"]
        for i in hourly(t):
            found = projection(station, i, window, horizon, **rule)
            if not found:
                continue
            shown[(number, found[0])].append(t[i] + DELAY * HOUR)
            if t[-1] - t[i] >= 48 * HOUR:
                hit = next((t[k] - t[i] for k in range(i + 1, len(t)) if v[k] >= found[0]), 1e18)
                outcomes.append((number, found[1] * HOUR, hit, t[i]))
    episodes = confirmed = late = 0
    for (number, threshold), times in shown.items():
        t, v = stations[number]["t"], stations[number]["v"]
        start = previous = None
        for stamp in times + [None]:
            if stamp is None or previous is None or stamp - previous > 6 * HOUR:
                if start is not None and t[-1] - previous >= 24 * HOUR:
                    episodes += 1
                    lo = bisect.bisect_right(t, start - DELAY * HOUR)
                    hi = bisect.bisect_right(t, previous + 24 * HOUR)
                    if any(x >= threshold for x in v[lo:hi]):
                        confirmed += 1
                        late += v[bisect.bisect_right(t, start) - 1] >= threshold
                start = stamp
            previous = stamp
    leads, eligible = [], 0
    for number, threshold, i in crossings:
        t = stations[number]["t"]
        if t[i] - t[0] < (window + 1) * HOUR:
            continue
        eligible += 1
        seen = shown.get((number, threshold), [])
        times = [x for x in seen if t[i] - 24 * HOUR <= x < t[i]]
        if not times or t[i] - times[-1] > 3 * HOUR:
            continue
        first = times[-1]
        for stamp in reversed(times):
            if first - stamp > 3 * HOUR:
                break
            first = stamp
        leads.append((t[i] - first) / HOUR)
    return outcomes, episodes, confirmed, late, sorted(leads), eligible


def row(outcomes, episodes, confirmed, late, leads, eligible):
    share = lambda test: sum(1 for o in outcomes if test(o)) / len(outcomes)
    return (
        f"{len(outcomes):5d} {len({o[0] for o in outcomes}):4d}"
        f" | {share(lambda o: o[2] <= o[1]):4.0%} {share(lambda o: o[2] <= 2 * o[1]):4.0%}"
        f" {share(lambda o: o[2] <= 24 * HOUR):4.0%} {share(lambda o: o[2] > 48 * HOUR):4.0%}"
        f" | {confirmed:3d}/{episodes:<3d} {confirmed / episodes:4.0%} {late:2d}"
        f" | {len(leads):3d}/{eligible} {statistics.median(leads):4.1f}"
        f" ({quantile(leads, .25):.1f}-{quantile(leads, .75):.1f})"
    )


def study(folder):
    fetched = [load(p) for p in sorted(glob.glob(os.path.join(folder, "*.json.gz")))]
    stations = []
    for record in fetched:
        if len(record["t"]) > 10 and not any(same_gauge(kept, record) for kept in stations):
            stations.append(record)
    with_series = sum(len(r["t"]) > 10 for r in fetched)
    clock = lambda stamp: time.strftime("%Y-%m-%d %H:%M", time.gmtime(stamp))
    day = lambda stamp: clock(stamp - 3 * HOUR)[:10]
    total = sum(len(r["t"]) for r in stations)
    done = max(r["fetched"] for r in fetched)
    spans = [(r["t"][-1] - r["t"][0]) / 86400 for r in stations]
    long = {id(r) for r, span in zip(stations, spans) if span > 31}
    old = done - 31 * 86400
    ages = sorted((r["fetched"] - r["t"][-1]) / HOUR for r in stations)
    gaps = collections.Counter(
        round((b - a) / 60) for r in stations for a, b in zip(r["t"], r["t"][1:])
    )
    step = gaps.most_common(1)[0]
    print(
        f"station pages {len(fetched)} in {sum(r['size'] for r in fetched) / 1e6:.2f} MB,"
        f" with a series {with_series}, duplicate listings dropped {with_series - len(stations)},"
        f" distinct gauges {len(stations)},"
        f" with an official threshold {sum(bool(r['th']) for r in stations)}"
    )
    print(
        f"fetched {clock(min(r['fetched'] for r in fetched))} to {clock(done)} UTC;"
        f" readings {total}, {step[1] / total:.0%} of them {step[0]} minutes after the"
        f" previous one;"
        f" median span {statistics.median(spans):.1f} days"
    )
    print(
        f"series of 31 days or less {len(stations) - len(long)}"
        f" ({sum(29 <= s <= 31 for s in spans)} of 29 days or more,"
        f" {sum(s <= 12 for s in spans)} of 12 days or less, shortest {min(spans):.1f} days);"
        f" longer {len(long)}, holding"
        f" {sum(len(r['t']) for r in stations if id(r) in long) / total:.1%} of the readings,"
        f" {sum(s > 300 for s in spans)} of them over 300 days;"
        f" readings older than 31 days {sum(x < old for r in stations for x in r['t']) / total:.1%}"
    )
    print(
        f"age of the latest reading when fetched, read as UTC-3, hours:"
        f" p50 {quantile(ages, .5):.1f}, p90 {quantile(ages, .9):.1f},"
        f" under 4 h {sum(a < 4 for a in ages) / len(ages):.0%},"
        f" stamped after the fetch {sum(a < 0 for a in ages)} gauges"
        f" by up to {-ages[0] * 60:.0f} minutes"
    )

    crossings, gapped, tally, back = find_crossings(stations)
    kinds = collections.Counter(stations[n]["kind"][x] for n, x, _ in crossings)
    basins = collections.Counter(stations[n]["q"].split("&")[0][6:] for n, _, _ in crossings)
    dates = collections.Counter(day(stations[n]["t"][i]) for n, _, i in crossings)
    largest = max(
        abs(stations[n]["v"][k] - stations[n]["v"][k - 1])
        for n, _, i in crossings
        for k in range(max(1, i - 24), i + 1)
    )
    print(
        f"\nupward crossings {len(crossings)} {dict(kinds)} at {len({n for n, _, _ in crossings})}"
        f" gauges, by basin {dict(basins.most_common(4))},"
        f" from the longer series {sum(id(stations[n]) in long for n, _, _ in crossings)}"
    )
    print(f"  left out or noted: {dict(tally)}")
    print(
        f"  on {len(dates)} calendar days; the four busiest days hold"
        f" {sum(n for _, n in dates.most_common(4))}: {dates.most_common(4)}"
    )
    print(
        f"  largest step between consecutive readings in the 24 before a crossing:"
        f" {largest:.0f} cm"
    )
    print(
        f"  hours since the level was last 50 cm below the threshold (n {len(back)}):"
        f" p25 {quantile(back, .25):.1f}, p50 {quantile(back, .5):.1f},"
        f" p75 {quantile(back, .75):.1f},"
        f" under 6 h {sum(x <= 6 for x in back) / len(back):.0%},"
        f" under 24 h {sum(x <= 24 for x in back) / len(back):.0%}"
    )

    print(
        "\nwindow | change shown | rising cm/h p50 p90 | cm/h before a crossing (n) p25 p50 p75"
        " | movement in flat windows cm p50 p90 p95"
    )
    busy = {id(stations[n]) for n, _, _ in crossings}
    for window in (3, 6, 12):
        found, tried, longer = [], 0, 0
        for station in stations:
            for i in hourly(station["t"]):
                if station["t"][i] - station["t"][0] >= window * HOUR:
                    tried += 1
                    longer += id(station) in long
                    result = change(station["t"], station["v"], i, window)
                    if result:
                        found.append(result | {"busy": id(station) in busy})
        unscreened = sum(abs(f["net"]) >= FLOOR for f in found)
        flat = sorted(f["moved"] for f in found if abs(f["net"]) <= 1)
        found = [f for f in found if f["calm"]]
        before = (
            change(stations[n]["t"], stations[n]["v"], i - 1, window) for n, _, i in crossings
        )
        before = sorted(f["net"] / f["hours"] for f in before if f and f["calm"])
        up = sorted(f["net"] / f["hours"] for f in found if f["net"] > 0)
        print(
            f"{window:4d} h | {sum(f['shown'] for f in found) / tried:6.1%}"
            f" | {quantile(up, .5):5.2f} {quantile(up, .9):5.2f}"
            f" | ({len(before)}) {quantile(before, .25):5.1f} {quantile(before, .5):5.1f}"
            f" {quantile(before, .75):5.1f}"
            f" | {quantile(flat, .5):3.0f} {quantile(flat, .9):3.0f} {quantile(flat, .95):3.0f}"
        )
        if window == 6:
            near = sorted(f["net"] / f["hours"] for f in found if f["net"] > 0 and f["busy"])
            moved = [f for f in found if abs(f["net"]) >= FLOOR]
            turned = [f for f in moved if f["back"] >= BACK]
            rises = [f for f in moved if f["net"] > 0]
            lines = (
                f"  six-hour window: hourly evaluations {tried}, from the longer series {longer}"
                f" ({longer / tried:.0%}); changes of at least {FLOOR} cm {len(moved)}"
                f" ({unscreened} before the oscillation screen),"
                f" latest reading at least {BACK} cm back from the window's extreme {len(turned)}"
                f" ({len(turned) / len(moved):.1%}),"
                f" of those withheld {sum(f['turn'] for f in turned)};"
                f" rises with no rise in the last hour {sum(f['recent'] <= 0 for f in rises)}"
                f" of {len(rises)}; withheld as a hidden turn {sum(f['turn'] for f in found)},"
                f" as a single step that holds {sum(f['jump'] for f in found)}\n"
                f"  rising cm/h at the {len(busy)} gauges with a counted crossing (n {len(near)}):"
                f" p50 {quantile(near, .5):.2f}, p90 {quantile(near, .9):.1f}"
            )
    print(lines)

    print(
        "\nwindow horizon | shown gauges | reached by projected time, within twice it, within 24 h,"
        " not within 48 h | episodes confirmed, of those already met when first seen"
        " | crossings preceded, median lead h (p25-p75)"
    )
    for window in (3, 6, 12):
        for horizon in (6, 12, 24):
            result = replay(stations, crossings, window, horizon)
            print(f"{window:4d} h {horizon:5d} h | {row(*result)}")
    shipped = replay(stations, crossings, 6, 6)
    print(
        f"shipped rule: displays from the longer series"
        f" {sum(id(stations[o[0]]) in long for o in shipped[0])} of {len(shipped[0])},"
        f" older than 31 days {sum(o[3] < old for o in shipped[0])},"
        f" met by the projected time {sum(o[2] <= o[1] for o in shipped[0])},"
        f" of those before a reader could see it {sum(o[2] <= DELAY * HOUR for o in shipped[0])};"
        f" with the {len(gapped)} sustained crossings after a gap included:"
        f" {len(replay(stations, crossings + gapped, 6, 6)[4])}"
        f" of {len(crossings) + len(gapped)} preceded"
    )
    print("last-hour rise required, as a share of the six-hour hourly pace:")
    for pace in (0, 0.25, 0.5, 0.75, 1):
        print(f"  {pace:4.0%} | {row(*replay(stations, crossings, 6, 6, pace=pace))}")
    loose = replay(stations, crossings, 6, 6, still_rising=False)
    print(f"  none | {row(*loose)}  (no high, no last hour)")
    loose = replay(stations, crossings, 6, 6, steps=True)
    print(f" steps | {row(*loose)}  (50%, sudden last-hour steps kept)")
    print(
        "\nstep added to the latest reading, every fifth evaluation at gauges with a threshold:"
        "\n  step | tried | change still shown | projections created without and with the step rule"
    )
    add_steps(stations)


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ("fetch", "study"):
        sys.exit(__doc__)
    {"fetch": fetch, "study": study}[sys.argv[1]](sys.argv[2])


if __name__ == "__main__":
    main()
