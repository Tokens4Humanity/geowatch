"""Reproduce docs/TERRAIN.md: heights near river gauges, compared between elevation models and with mapped floods.

Research only. The app never loads this file. Usage: terrain_eval.py FOLDER PART [GAUGES.csv]

  floods   download the May 2024 extents into FOLDER and print the flood tables
  gauges   measure gauges, write FOLDER/terrain-gauges.csv and print the gauge table
           (the positions in GAUGES.csv, or the live lists when it is left out)
  table    print the gauge table from GAUGES.csv, without any network request
"""
# /// script
# requires-python = ">=3.12"
# dependencies = ["rasterio==1.5.2", "numpy==2.5.5", "shapely==2.2.0", "fiona==1.10.1"]
# ///
import csv
import json
import math
import pathlib
import random
import re
import sys
import time
import urllib.request
import warnings
import zipfile

import fiona
import numpy as np
import rasterio
import shapely
from rasterio.windows import Window
from shapely.geometry import shape

AGENT = "terrain-study-script/1 (one-off research run)"
SACE = "https://sace.sgb.gov.br/niveis/estacoes_mapa.php?bacia=brasil"
NOAA = (
    "https://mapservices.weather.noaa.gov/eventdriven/rest/services/water/riv_gauges/MapServer/0/query"
    "?where=units%3D%27ft%27%20AND%20flood%3C%3E%27%27"
    "&outFields=gaugelid,location,waterbody,state&geometryPrecision=5&f=geojson"
)
TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/12/"
GLO30 = "https://copernicus-dem-30m.s3.amazonaws.com/"
HAND = "https://glo-30-hand.s3.us-west-2.amazonaws.com/v1/2021/"
USGS = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/"
EMS = "https://rapidmapping.emergency.copernicus.eu/backend/EMSR720/"
UFRGS = "https://zenodo.org/api/records/13227745/files/cheias_rhguaiba_2024_db_v12.gpkg/content"
SENTINEL = ["rhguaiba_sentinel2_agua_obs_06052024_validada", "rhguaiba_sentinel2_lama_obs_20240506"]
EVENTS = [
    ("Muçum", -29.16722, -51.86861, ["AOI01/DEL_PRODUCT", "AOI01/DEL_MONIT01"]),
    ("Muçum, second entry", -29.16694, -51.86722, ["AOI01/DEL_PRODUCT", "AOI01/DEL_MONIT01"]),
    ("Encantado", -29.24361, -51.86139, ["AOI02/DEL_PRODUCT", "AOI02/DEL_MONIT01", "AOI03/DEL_PRODUCT"]),
    ("Santa Tereza", -29.17805, -51.73222, ["AOI05/DEL_PRODUCT", "AOI05/DEL_MONIT01"]),
    ("Estrela", -29.47167, -51.965, ["analise_ada_inundacao_20240506"]),
    ("Cais Mauá C6", -30.0211, -51.2211, SENTINEL),
    ("São Leopoldo", -29.75888, -51.14833, SENTINEL),
]
SECOND = {"SGB": "GLO-30", "NOAA": "3DEP", "NOAA-AK": "GLO-30"}
COLUMNS = ["group", "name", "lat", "lng", "outcome", "tile_sources", "tiles_m", "tiles_unfiltered_m", "second_m"]
REFUSALS = ["lower ground within 300 m", "site spans over 20 m", "coarse coordinates", "pit removed"]
TILE = {}
warnings.filterwarnings("ignore", category=rasterio.errors.NotGeoreferencedWarning)


def twice(work, *args):
    time.sleep(0.25)
    try:
        return work(*args)
    except OSError:
        time.sleep(5)
        return work(*args)


def get(url, limit=60):
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=limit) as response:
        return response.read(), response.headers


def cached(folder, name, url):
    path = folder / name
    if not path.exists():
        print("Downloading", name, file=sys.stderr, flush=True)
        part = path.with_suffix(".part")
        part.write_bytes(twice(get, url, 600)[0])
        part.rename(path)
    return path


def tile(x, y):
    if (x, y) not in TILE:
        body, headers = twice(get, "%s%d/%d.png" % (TILES, x, y))
        with rasterio.MemoryFile(body) as memory, memory.open() as data:
            r, g, b = data.read()[:3].astype(np.float32)
        listed = {part.split("/")[0] for part in headers.get("x-amz-meta-x-imagery-sources", "").split(", ")}
        TILE[x, y] = r * 256 + g + b / 256 - 32768, listed
    return TILE[x, y]


def pixel(lats, lngs):
    x = (np.asarray(lngs) + 180) / 360 * 1048576
    y = (1 - np.arcsinh(np.tan(np.radians(lats))) / math.pi) / 2 * 1048576
    return np.floor(x).astype(int), np.floor(y).astype(int)


def pixels(x, y):
    out = np.empty(x.shape)
    for column, row in set(zip((x >> 8).ravel().tolist(), (y >> 8).ravel().tolist())):
        pick = (x >> 8 == column) & (y >> 8 == row)
        out[pick] = tile(column, row)[0][y[pick] & 255, x[pick] & 255]
    return out


def smoothed(x, y):
    """Median of the 3 by 3 pixels, and half of the second highest minus the second lowest."""
    block = np.sort([pixels(x + i, y + j) for j in (-1, 0, 1) for i in (-1, 0, 1)], axis=0)
    return block[4], (block[7] - block[1]) / 2


def coarse(lat, lng):
    return any(
        all(abs(v * step - round(v * step)) < slack for v in (lat, lng)) for step, slack in ((100, 1e-6), (60, 1e-3))
    )


def reference(lat, lng):
    x, y = pixel(lat, lng)
    size = 38.2185 * math.cos(math.radians(lat))
    near, far = round(70 / size), round(300 / size)
    j, i = np.mgrid[-far : far + 1, -far : far + 1]
    ground = smoothed(x + i, y + j)[0]
    inner = (abs(i) <= near) & (abs(j) <= near)
    low, high = ground[inner].min(), ground[inner].max()
    raw = pixels(x + i, y + j)[inner].min()
    tiles = set(zip(((x + i) >> 8).ravel().tolist(), ((y + j) >> 8).ravel().tolist()))
    sources = "+".join(sorted(set().union(*(tile(*t)[1] for t in tiles))))
    if coarse(lat, lng):
        outcome = "coarse coordinates"
    elif round(low - ground[i * i + j * j <= far * far].min(), 2) > 5:
        outcome = "lower ground within 300 m"
    elif round(high - low, 2) > 20:
        outcome = "site spans over 20 m"
    else:
        outcome = "pit removed" if low - raw > 10 else "stated"
    return round(float(low), 2), round(float(raw), 2), sources, outcome


def margin(sources):
    return 5 if all(name.startswith("ned") for name in sources.split("+")) else 10


def address(kind, south, west):
    if kind == "3DEP":
        name = "n%02dw%03d" % (south + 1, -west)
        return USGS + name + "/USGS_13_" + name + ".tif"
    cell = ("N" if south >= 0 else "S", abs(south), "E" if west >= 0 else "W", abs(west))
    name = "Copernicus_DSM_COG_10_%s%02d_00_%s%03d_00" % cell
    if kind == "HAND":
        return HAND + name + "_HAND.tif"
    return GLO30 + name + "_DEM/" + ("AUXFILES/" + name + "_WBM.tif" if kind == "water" else name + "_DEM.tif")


def window(url, lats, lngs):
    with rasterio.open("/vsicurl/" + url) as data:
        rows, cols = rasterio.transform.rowcol(data.transform, lngs, lats)
        rows = np.clip(np.asarray(rows), 0, data.height - 1)
        cols = np.clip(np.asarray(cols), 0, data.width - 1)
        box = Window(cols.min(), rows.min(), np.ptp(cols) + 1, np.ptp(rows) + 1)
        values = data.read(1, window=box).astype(float)
        if data.nodata is not None:
            values[values == data.nodata] = np.nan
        return values[rows - rows.min(), cols - cols.min()]


def sample(kind, lats, lngs):
    out = np.empty(lats.shape)
    south, west = np.floor(lats).astype(int), np.floor(lngs).astype(int)
    for a, b in sorted(set(zip(south.tolist(), west.tolist()))):
        pick = (south == a) & (west == b)
        out[pick] = twice(window, address(kind, a, b), lats[pick], lngs[pick])
    return out


def lowest(kind, lat, lng):
    step = np.arange(-2, 3) * 0.0003
    lats, lngs = np.meshgrid(lat + step, lng + step)
    values = sample(kind, lats.ravel(), lngs.ravel())
    return None if np.isnan(values).all() else round(float(np.nanmin(values)), 1)


def circle(lat, lng):
    reach = int(46 / math.cos(math.radians(lat))) + 2
    lats = round(lat, 3) + np.arange(-48, 49) / 1000
    lats, lngs = np.meshgrid(lats, round(lng, 3) + np.arange(-reach, reach + 1) / 1000)
    lats, lngs = np.round(lats.ravel(), 3), np.round(lngs.ravel(), 3)
    a = np.sin(np.radians(lats - lat) / 2) ** 2
    a += math.cos(math.radians(lat)) * np.cos(np.radians(lats)) * np.sin(np.radians(lngs - lng) / 2) ** 2
    near = 2 * 6371 * np.arcsin(np.sqrt(a)) <= 5
    return lats[near], lngs[near]


def polygons(sources, box):
    shapes = []
    for path, layer in sources:
        with fiona.open(path, layer=layer) as data:
            shapes += [shape(f["geometry"]).buffer(0) for _, f in data.items(bbox=box) if f["geometry"]]
    return shapely.force_2d(shapely.union_all(shapes))


def ordered(values, flooded):
    """Share of flooded and dry pairs in which the flooded position is lower. Ties count half."""
    flooded, values = flooded[np.isfinite(values)], values[np.isfinite(values)]
    _, inverse, counts = np.unique(values, return_inverse=True, return_counts=True)
    ranks = (np.cumsum(counts) - (counts - 1) / 2)[inverse]
    wet = int(flooded.sum())
    return 1 - (ranks[flooded].sum() - wet * (wet + 1) / 2) / (wet * (len(values) - wet))


def flood(folder, name, lat, lng, sources):
    lats, lngs = circle(lat, lng)
    box = (lngs.min(), lats.min(), lngs.max(), lats.max())
    keep = sample("water", lats, lngs) == 0
    if "/" in sources[0]:
        mapped, extent = [], []
        for product in sources:
            stem = "EMSR720_" + product.replace("/", "_") + "_v1.zip"
            path = cached(folder, stem, EMS + product + "/" + stem)
            for member in sorted(zipfile.ZipFile(path).namelist()):
                if re.search(r"areaOfInterestA.*\.json$", member):
                    mapped.append(("/vsizip/%s/%s" % (path, member), None))
                if re.search(r"(observedEvent|maximumFloodExtent)A.*\.json$", member):
                    extent.append(("/vsizip/%s/%s" % (path, member), None))
        keep &= shapely.contains_xy(polygons(mapped, box), lngs, lats)
    else:
        path = cached(folder, "ufrgs.gpkg", UFRGS)
        extent = [(path, layer) for layer in sources]
    lats, lngs = lats[keep], lngs[keep]
    flooded = shapely.contains_xy(polygons(extent, box), lngs, lats)
    level, _, tiles, outcome = reference(lat, lng)
    ground, spread = smoothed(*pixel(lats, lngs))
    height = np.round(ground - level)
    low = lowest("GLO-30", lat, lng)
    second = sample("GLO-30", lats, lngs) - low
    gap = np.abs(height - second)
    wide = gap > np.maximum(margin(tiles), spread)
    figure = [name, f"{len(lats):,}", "Yes" if outcome == "stated" else "No: " + outcome]
    figure += [f"{level:.1f} m, {low:.1f} m", f"{np.median(gap):.1f} m", f"{100 * wide.mean():.0f}%"]
    order = [name, f"{100 * flooded.mean():.0f}%"]
    order += [f"{ordered(v, flooded):.2f}" for v in (height, second, sample("HAND", lats, lngs))]
    order += [f"{100 * np.mean(height[flooded] > 30):.1f}%, {100 * np.mean(height[~flooded] > 30):.1f}%"]
    return figure, order


def show(*rows):
    print(*("| " + " | ".join(str(cell) for cell in row) + " |" for row in rows), sep="\n")


def lists():
    points = []
    for part in twice(get, SACE)[0].decode("utf-8", "replace").split('src="relatorio.php?apenas_grafico=sim&')[1:]:
        found = re.search(r'bindTooltip\("([^"]+)"[^\n]*?bounds.push\(\[([\d.-]+),\s*([\d.-]+)', part)
        listed = re.fullmatch(r"bacia=[a-z0-9_]+&pm=\d+&s=\d+&sr=\d*", part.split('"')[0])
        if found and listed and re.search(r'fillColor: "#[a-fA-F0-9]+"', part):
            points.append(("SGB", " ".join(found[1].split()), float(found[2]), float(found[3])))
    states = {}
    for feature in json.loads(twice(get, NOAA)[0])["features"]:
        if feature["geometry"]:
            p, (lng, lat) = feature["properties"], feature["geometry"]["coordinates"]
            name = "%s %s at %s" % (p["gaugelid"], p["waterbody"], p["location"])
            states.setdefault(p["state"], []).append((name, lat, lng))
    picker = random.Random(7)
    alaska = sorted(states.pop("AK"))
    for state in sorted(states):
        chosen = picker.sample(sorted(states[state]), min(6, len(states[state])))
        points += [("NOAA", *gauge) for gauge in chosen]
    return points + [("NOAA-AK", *gauge) for gauge in alaska]


def load(path):
    with open(path, encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def measure(folder, points):
    failed = 0
    path = folder / "terrain-gauges.csv"
    with open(path.with_suffix(".part"), "w", encoding="utf-8", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(COLUMNS)
        for group, name, lat, lng in points:
            try:
                level, raw, sources, outcome = reference(lat, lng)
                second = None if outcome == "coarse coordinates" else lowest(SECOND[group], lat, lng)
                writer.writerow([group, name.strip(), lat, lng, outcome, sources, level, raw, second])
            except OSError as error:
                failed += 1
                print("Failed:", name, error, file=sys.stderr, flush=True)
            if len(TILE) > 400:
                TILE.clear()
    path.with_suffix(".part").rename(path)
    return path, failed


def table(rows):
    columns, notes = [], []
    for group, second in SECOND.items():
        mine = [r for r in rows if r["group"] == group]
        stated = [r for r in mine if r["outcome"] == "stated" and r["second_m"]]
        if not stated:
            continue
        gap, raw = (
            np.array([round(float(r[key]) - float(r["second_m"]), 2) for r in stated])
            for key in ("tiles_m", "tiles_unfiltered_m")
        )
        limit = np.array([margin(r["tile_sources"]) for r in stated])
        cells = [group, len(mine), sum(r["outcome"] == "stated" for r in mine)]
        cells += [sum(r["outcome"] == refusal for r in mine) for refusal in REFUSALS]
        cells += [second, len(stated), *("%.1f m" % np.percentile(abs(gap), q) for q in (50, 90, 100))]
        columns.append(cells + [sum(abs(gap) > limit), sum(abs(raw) > limit), sum(gap > 0)])
        beyond = sorted((i for i in range(len(stated)) if abs(gap[i]) > limit[i]), key=lambda i: -abs(gap[i]))
        notes.append(group + ", beyond the margin: " + ", ".join(f"{stated[i]['name']} {gap[i]:+.1f}" for i in beyond))
        arctic = np.array(["pgdc" in r["tile_sources"] for r in stated])
        if arctic.any():
            over, middle = sum(abs(gap[arctic]) > limit[arctic]), np.median(gap[arctic])
            notes.append(f"{group}, tiles listing ArcticDEM: {sum(arctic)}, {over} beyond, median {middle:+.1f} m")
        if any(not r["lat"] or not r["lng"] for r in mine):
            notes.append(f"{group}: coordinates omitted from the published results")
            continue
        places = len({(r["lat"], r["lng"]) for r in mine})
        tide = sum(bool(re.search("tide gau?ge", r["name"], re.IGNORECASE)) for r in mine)
        notes.append(f"{group}: {places} distinct positions, {tide} tide gauges")
    labels = ["", "Gauges listed", "Figure stated", *("No figure: " + refusal for refusal in REFUSALS)]
    labels += ["Second model", "Stated and compared", "Difference in reference level, median", "90th percentile"]
    labels += ["Largest", "Beyond the margin", "Beyond it without the 3 by 3 median", "Tiles the higher of the two"]
    show(*zip(labels, *columns))
    print(*notes, sep="\n")


def main():
    if len(sys.argv) not in (3, 4) or sys.argv[2] not in ("floods", "gauges", "table"):
        sys.exit(__doc__)
    folder, part, given = pathlib.Path(sys.argv[1]).resolve(), sys.argv[2], sys.argv[3:]
    if part == "table":
        return table(load(given[0] if given else folder / "terrain-gauges.csv"))
    folder.mkdir(parents=True, exist_ok=True)
    failed = 0
    options = {"GDAL_HTTP_USERAGENT": AGENT, "GDAL_HTTP_TIMEOUT": "60", "GDAL_HTTP_CONNECTTIMEOUT": "20"}
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", **options):
        if part == "floods":
            figures, orders = zip(*(flood(folder, *event) for event in EVENTS))
            show(["Gauge", "Positions", "Figure stated", "Gauge site", "Median difference", "Beyond margin"], *figures)
            show(["Gauge", "Flooded", "Tiles", "GLO-30", "HAND", "Over 30 m, flooded and dry"], *orders)
        else:
            rows = load(given[0]) if given else []
            if any(not r["lat"] or not r["lng"] for r in rows):
                sys.exit("Coordinates omitted. Run gauges without a CSV to use the live station lists.")
            points = [(r["group"], r["name"], float(r["lat"]), float(r["lng"])) for r in rows] or lists()
            path, failed = measure(folder, points)
            table(load(path))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
