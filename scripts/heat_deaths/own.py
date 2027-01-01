"""Each area's own count and range, before it borrows from others, to compare with a count made by someone else.

Two ways of counting days in a row: each day once, as in the study, and the middle days twice, as in the first rule.
Areas with fewer than 100 deaths are left out. The table has no totals of deaths: what the areas around one that was
left out add up to would give its number away.

Usage: python own.py DATA FILE
"""
import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np

import rise
from study import FEW, Country, interval


def main(data, file):
    c = Country(Path(data))
    weight = rise.weights(c.block[-1] + 1)
    title = {"region": {r["region"]: r["name"] for r in c.rows}, "middle": {r["middle"]: r["middle_name"] for r in c.rows}}
    ways = [c.count(once=once) for once in (True, False)]
    with open(file, "w", encoding="utf-8", newline="") as out:
        write = csv.writer(out, lineterminator="\n")
        write.writerow(["level", "code", "name", *(f"{way}_{part}" for way in ("once", "twice") for part in ("rise", "low", "high"))])
        for level in ("country", "state", "middle", "region"):
            lines = []
            for way in ways:
                seen, wait = c.sums(way, level)
                with np.errstate(all="ignore"):
                    y, s = rise.ratio(seen, wait, weight)
                lines.append((y, s, seen.sum(1), wait.sum(1)))
            for i, code in enumerate(c.levels[level][0]):
                if min(min(o[i], e[i]) for _, _, o, e in lines) < FEW:
                    continue
                name = title.get(level, {}).get(code, code).replace(" ¿ ", " - ")
                write.writerow([level, code, name, *(x for y, s, o, e in lines for x in interval(y[i], s[i]))])


if __name__ == "__main__":
    main(*sys.argv[1:])
