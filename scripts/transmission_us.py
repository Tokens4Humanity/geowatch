"""Rebuild src/grid-us.json from the HIFLD Open archive mirrored by Oregon Explorer.

Usage: python3 scripts/transmission_us.py [output]
Only the public grid snapshot is written. No runtime ArcGIS calls are needed.
"""
from collections import defaultdict
import json
import math
from pathlib import Path
import re
import sys
from urllib.parse import urlencode
from urllib.request import urlopen

from transmission import distance

SRC = Path(__file__).resolve().parents[1] / "src"
URL = ("https://services1.arcgis.com/CD5mKowwN6nIaqd8/arcgis/rest/services/"
       "project_renewable_us_transmission_lines_2024/FeatureServer/19")
FIELDS = "OBJECTID_1,STATUS,OWNER,SUB_1,SUB_2,VOLTAGE,VOLT_CLASS,TYPE"


def fetch(endpoint="", **args):
    with urlopen(URL + endpoint + "?" + urlencode(dict(args, f="json")), timeout=60) as response:
        data = json.load(response)
    if "error" in data:
        raise ValueError(data["error"])
    return data


def download():
    stamp = fetch()["editingInfo"]["dataLastEditDate"]
    query = dict(where="VOLTAGE>=230")
    ids = set(fetch("/query", **query, returnIdsOnly="true")["objectIds"])
    rows = []
    while len(rows) < len(ids):
        batch = fetch("/query", **query, outFields=FIELDS, orderByFields="OBJECTID_1",
                      outSR=4326, resultRecordCount=500, resultOffset=len(rows),
                      maxAllowableOffset=0.002, geometryPrecision=4)["features"]
        if not batch:
            break
        rows.extend(batch)
    if (len(rows) != len(ids) or {r["attributes"]["OBJECTID_1"] for r in rows} != ids
            or stamp != fetch()["editingInfo"]["dataLastEditDate"]):
        raise ValueError("Incomplete or changing line inventory")
    # Use the original release date because Oregon Explorer hosted this file several months later.
    # See https://oe.oregonexplorer.info/externalcontent/metadata/Transmission_Lines_2024.xml
    return rows, "2024-09-30"


def encode(points):
    result = []
    last = [0, 0]
    for point in points:
        for i, v in enumerate(point):
            cur = round(v * 10000)
            n = cur - last[i]
            last[i] = cur
            n = (~(n << 1)) if n < 0 else n << 1
            while n >= 32:
                result.append(chr(95 + (n & 31)))
                n >>= 5
            result.append(chr(n + 63))
    return "".join(result)


def decode(line):
    pos, idx, n, bits = [0, 0], 0, 0, 0
    for ch in line:
        k = ord(ch) - 63
        n |= (k & 31) << bits
        bits += 5
        if k < 32:
            pos[idx] += ~(n >> 1) if n & 1 else n >> 1
            if idx:
                yield (pos[0] / 10000, pos[1] / 10000)
            idx ^= 1
            n, bits = 0, 0


def counties():
    names = {r[0]: r[1].rsplit(", ", 1)[0] for r in json.loads((SRC / "uscountyindex.json").read_text()).values()}
    cells = defaultdict(list)
    for code, paths in json.loads((SRC / "uscounties.json").read_text()).items():
        for path in paths:
            ring = list(decode(path))
            ys, xs = zip(*ring)
            for y in range(math.floor(min(ys)), math.floor(max(ys)) + 1):
                for x in range(math.floor(min(xs)), math.floor(max(xs)) + 1):
                    cells[y, x].append((code[:2], names.get(code, ""), ring))

    def locate(pt):
        y, x = pt
        for state, county, ring in cells[math.floor(y), math.floor(x)]:
            inside = False
            a, b = ring[-1]
            for c, d in ring:
                if (a > y) != (c > y) and x < b + (d - b) * (y - a) / (c - a):
                    inside = not inside
                a, b = c, d
            if inside:
                return state, county
        return None
    return locate


def build(rows, asof, locate):
    places, options, voltages = {}, defaultdict(list), defaultdict(set)
    links = []
    for row in rows:
        a = row["attributes"]
        paths = (row.get("geometry") or {}).get("paths", [])
        kv = a.get("VOLTAGE")
        if a["STATUS"] not in ("IN SERVICE", "NOT AVAILABLE") or not kv or kv < 230 or len(paths) != 1:
            continue
        path = [(y, x) for x, y in paths[0]]
        if len(path) < 2 or path[0] == path[-1]:
            continue
        ends = (path[0], path[-1])
        for pt in ends:
            if pt not in places:
                places[pt] = locate(pt)
        if not all(places[p] for p in ends):
            continue
        km = sum(distance(p, q) for p, q in zip(path, path[1:]))
        if not 0 < km < 2500:
            continue
        names = {a[k].strip() for k in ("SUB_1", "SUB_2") if a.get(k)}
        for p in ends:
            options[p].append(names)
            voltages[p].add(kv)
        owner = a.get("OWNER") or ""
        if owner in ("NOT AVAILABLE", "UNKNOWN", "NOT APPLICABLE"):
            owner = ""
        dc = int(a["TYPE"].startswith("DC") or a["VOLT_CLASS"] == "DC")
        links.append((*ends, kv, round(km, 1) or 0.1, dc, encode(path), owner, int(a["STATUS"] == "NOT AVAILABLE")))

    # SUB_1 and SUB_2 are unordered. Intersect the names at an exact common
    # endpoint, then assign the remaining name on unambiguous adjoining lines.
    possible = {p: set.intersection(*choices) for p, choices in options.items()}
    for _ in range(10):
        resolved = {p: next(iter(c)) for p, c in possible.items() if len(c) == 1}
        remove = defaultdict(set)
        for a, b, *_ in links:
            for p, q in ((a, b), (b, a)):
                if p in resolved and len(possible[q]) > 1:
                    remove[q].add(resolved[p])
        if not remove:
            break
        for p, names in remove.items():
            possible[p] -= names
    index = {p: i for i, p in enumerate(sorted(options))}
    stations = []
    for p, i in index.items():
        state, county = places[p]
        name = next(iter(possible[p])) if len(possible[p]) == 1 else ""
        if re.fullmatch(r"(?:NOT AVAILABLE|NOT APPLICABLE|UNKNOWN|TAP|UNNAMED|UNKNOWN SUBSTATION)[ -]*[0-9]*", name):
            name = ""
        stations.append([name or f"#{i+1}", state, county, *p, sorted(voltages[p], reverse=True)])
    lines = [[index[a], index[b], kv, 1, km, dc, path, owner, unknown]
             for a, b, kv, km, dc, path, owner, unknown in sorted(links, key=lambda x: (x[2], x[0], x[1], x[5]))]
    return dict(asof=asof, stations=stations, lines=lines)


if __name__ == "__main__":
    data = build(*download(), counties())
    if len(data["lines"]) < 5000 or len(data["stations"]) < 3000:
        raise SystemExit("Incomplete grid. Keeping the last snapshot.")
    dest = Path(sys.argv[1]) if len(sys.argv) > 1 else SRC / "grid-us.json"
    dest.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(data["asof"], len(data["stations"]), "endpoints,", len(data["lines"]), "lines")
