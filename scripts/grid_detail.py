"""Build regional map overlays, separate from the searchable high-voltage grid.

python3 scripts/grid_detail.py US
python3 scripts/grid_detail.py BR brazil.osm.pbf  # requires pyosmium (pip install osmium)
"""
from collections import defaultdict
import json
import math
import sys
from transmission_us import SRC, encode, fetch


def us_rows():
    stamp = fetch()["editingInfo"]["dataLastEditDate"]
    query = dict(where="VOLTAGE>=69 AND VOLTAGE<230 AND STATUS IN ('IN SERVICE','NOT AVAILABLE')")
    ids = set(fetch("/query", **query, returnIdsOnly="true")["objectIds"])
    seen = set()
    for i in range(0, len(ids), 1500):
        batch = fetch("/query", **query, outFields="OBJECTID_1,STATUS,VOLTAGE",
                      orderByFields="OBJECTID_1", outSR=4326, resultRecordCount=1500,
                      resultOffset=i, maxAllowableOffset=0.002, geometryPrecision=4)
        for row in batch["features"]:
            seen.add(row["attributes"]["OBJECTID_1"])
            yield row
    if ids != seen or stamp != fetch()["editingInfo"]["dataLastEditDate"]:
        raise ValueError("Incomplete or changing line inventory")


def us_routes(rows):
    for row in rows:
        a = row["attributes"]
        if a["STATUS"] not in ("IN SERVICE", "NOT AVAILABLE"):
            continue
        for i, path in enumerate((row.get("geometry") or {}).get("paths", [])):
            yield f'{a["OBJECTID_1"]}.{i}', a["VOLTAGE"], int(a["STATUS"] == "NOT AVAILABLE"), [(y, x) for x, y in path]


def br_levels(tag):
    # Two circuits on one route carry two values. ONS already supplies 230 kV and above.
    values = tag.replace(" ", "").split(";")
    if not all(v.isdigit() for v in values) or max(map(int, values)) >= 230000:
        return []
    return sorted({int(v) / 1000 for v in values if int(v) >= 69000}, reverse=True)


def br_routes(source):
    import osmium as osm
    # Keep only referenced nodes in memory, even with a country-sized extract.
    ways, ids = [], set()
    lines = osm.FileProcessor(source, osm.osm.WAY).with_filter(osm.filter.TagFilter(("power", "line"), ("power", "cable")))
    for way in lines:
        if any(way.tags.get(k, "no") not in ("no", "false", "0") for k in
               ("proposed", "construction", "disused", "abandoned", "demolished", "removed")):
            continue
        levels = br_levels(way.tags.get("voltage", ""))
        if not levels:
            continue
        refs = [n.ref for n in way.nodes]
        ids.update(refs)
        ways.append((way.id, levels, refs))
    print(len(ways), "ways,", len(ids), "nodes", flush=True)
    nodes = osm.FileProcessor(source, osm.osm.NODE).with_filter(osm.filter.IdFilter(list(ids)))
    coords = {node.id: (round(node.location.lat, 4), round(node.location.lon, 4)) for node in nodes}
    for wid, levels, refs in ways:
        if all(n in coords for n in refs):
            for kv in levels:
                yield wid, int(kv) if kv.is_integer() else kv, 1, [coords[n] for n in refs]


def simplify(points):
    # Keep major bends within about 30 m of the original path.
    stack, keep = [(0, len(points)-1)], {0, len(points)-1}
    while stack:
        i, j = stack.pop()
        x, y = points[i]
        dx, dy = points[j][0]-x, points[j][1]-y
        norm = dx*dx+dy*dy or 1
        worst, pivot = 0.00027**2, None
        for k in range(i+1, j):
            a, b = points[k][0]-x, points[k][1]-y
            f = min(1, max(0, (a*dx+b*dy)/norm))
            dist = (a-f*dx)**2+(b-f*dy)**2
            if dist > worst:
                worst, pivot = dist, k
        if pivot is not None:
            keep.add(pivot)
            stack.extend([(i, pivot), (pivot, j)])
    return [points[i] for i in sorted(keep)]


def write(country, routes):
    cells, counts = defaultdict(list), defaultdict(int)
    for uid, kv, unknown, points in routes:
        if len(points) < 2 or not 69 <= kv < 230:
            continue
        if country == "BR":
            points = simplify(points)
        lat, lon = zip(*points)
        if max(lat)-min(lat)>15 or max(lon)-min(lon)>20:
            continue
        record = [uid, kv, unknown, encode(points)]
        counts[kv] += 1
        for y in range(math.floor(min(lat)/6), math.floor(max(lat)/6)+1):
            for x in range(math.floor(min(lon)/6), math.floor(max(lon)/6)+1):
                cells[f"{y}_{x}"].append(record)
    if sum(counts.values()) < 1000:
        raise ValueError("Incomplete regional data")
    prefix = "regional-" + country.lower()
    def save(name, value):
        (SRC/(name+".json")).write_text(json.dumps(value, separators=(",", ":"))+"\n", encoding="utf-8")
    for cell, rows in cells.items():
        save(prefix+"-"+cell, sorted(rows, key=lambda row: (row[0], -row[1])))
    save(prefix, sorted(cells))
    print(country, len(cells), sum(counts.values()), sorted(counts.items()))


if __name__ == "__main__":
    if sys.argv[1:] == ["US"]:
        write("US", us_routes(us_rows()))
    elif len(sys.argv) == 3 and sys.argv[1] == "BR":
        write("BR", br_routes(sys.argv[2]))
    else:
        sys.exit(__doc__)
