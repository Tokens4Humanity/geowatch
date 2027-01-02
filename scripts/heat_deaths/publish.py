"""The public tables, the charts and the file of the map, from the output of study.py.

Usage: python publish.py OUT DOCS        writes DOCS/heat-deaths.csv and DOCS/heat-deaths-days.csv
       python publish.py OUT --map FILE  writes the file that the heat view reads

Only totals of many years leave the study, and no total under 100 deaths.
"""
import csv
import json
import sys
from pathlib import Path

DAYS = 8
KINDS = {"rise": 0, "no clear rise": 1, "cannot tell": 2}
WHY = {"": 0, "the range is too wide": 1, "no area is precise enough": 1, "depends on November 2023": 2,
       "the second method disagrees": 3, "dropped in the first run": 3}


def load(out):
    with open(out / "regions.csv", encoding="utf-8") as file:
        rows = list(csv.DictReader(file))
    assert len(rows) == 510
    for row in rows:
        assert row["level"] == "none" or min(float(row["deaths_seen"]), float(row["deaths_usual"])) >= 100
    return rows, json.loads((out / "results.json").read_text())


def area(row):
    """The key and the name of the area whose number the region shows."""
    row = {k: v.replace(" ¿ ", " - ") for k, v in row.items()}
    return {"region": (row["region"], row["name"]), "middle": (row["middle"], row["middle_name"]), "state": (row["state"], row["state"])}[row["level"]]


def tables(out, docs):
    rows, found = load(out)
    with open(docs / "heat-deaths.csv", "w", encoding="utf-8", newline="") as file:
        keep = ["region", "name", "state", "people", "temperature", "hot_days", "level", "area", "own_rise", "rise", "low", "high", "verdict", "reason", "deaths_seen", "deaths_usual"]
        write = csv.DictWriter(file, keep, lineterminator="\n", extrasaction="ignore")
        write.writeheader()
        whole = lambda x: str(round(float(x))) if x else ""
        write.writerows({**row, "area": "" if row["level"] == "none" else area(row)[1], "deaths_seen": whole(row["deaths_seen"]), "deaths_usual": whole(row["deaths_usual"])} for row in rows)
    with open(docs / "heat-deaths-days.csv", "w", encoding="utf-8", newline="") as file:
        write = csv.writer(file, lineterminator="\n")
        write.writerow(["level", "area", "days_since_hot_day", "above_usual_percent", "chance_percent"])
        seen = set()
        for row in rows:
            if row["level"] == "none" or (row["level"], area(row)[0]) in seen:
                continue
            seen.add((row["level"], area(row)[0]))
            line = found["since"][row["level"]][area(row)[0]]
            write.writerows([row["level"], area(row)[1], k, line["percent"][k], line["chance"][k]] for k in range(DAYS))


def page(out, file):
    """{areas: {key: [name or state, rise, low, high, [percent of each day], [chance of each day]]}, regions: {code: [verdict, area or why]}}"""
    rows, found = load(out)
    areas, regions = {}, {}
    for row in rows:
        kind = KINDS[row["verdict"]]
        if kind == 2:
            regions[row["region"]] = [2, WHY[row["reason"]]]
            continue
        key, name = area(row)
        line = found["since"][row["level"]][key]
        areas[key] = [name, *(round(float(row[k]), 1) for k in ("rise", "low", "high")), line["percent"][:DAYS], line["chance"][:DAYS]]
        regions[row["region"]] = [kind, key]
    Path(file).write_text(json.dumps({"areas": areas, "regions": regions}, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    if sys.argv[2] == "--map":
        page(Path(sys.argv[1]), sys.argv[3])
    else:
        tables(Path(sys.argv[1]), Path(sys.argv[2]))
