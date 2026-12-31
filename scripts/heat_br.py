"""Build the 510 regions of the heat forecast in Brazil.

Usage: python3 scripts/heat_br.py

It writes src/heat-br.json from three IBGE services: the immediate geographic
regions with their municipalities, their generalized outlines, and the population
estimates of 2026. Each region is
[code, name, main city, clock, outlines, municipalities]. The main city is the one
with most people, and the forecast is read there. Outlines have a hundredth of a
degree, about 1 km. Municipalities are pairs of code, without the two digits of
the state, and population. decodeLine in app.js reads both. Names and positions
of the cities are in src/cities.json.

IBGE does not publish clocks. They follow the IANA time zone database: hours from UTC
in the main city, and in "clocks" the municipalities that differ from it.

A missing region, outline, municipality or population stops the build and keeps
the previous file. It needs only the Python standard library.
"""

import json
import urllib.request
from pathlib import Path

from transmission_us import encode

SRC = Path(__file__).resolve().parent.parent / "src"
API = "https://servicodados.ibge.gov.br/api/"
YEAR, GRID, REGIONS = 2026, 100, 510
PLACES = API + "v1/localidades/municipios?view=nivelado"
SHAPES = API + (
    "v3/malhas/paises/BR?formato=application/vnd.geo%2Bjson"
    "&qualidade=minima&intrarregiao=regiao-imediata"
)
PEOPLE = API + f"v3/agregados/6579/periodos/{YEAR}/variaveis/9324?localidades=N6[all]"
# The municipalities of Amazonas on the time of Acre, UTC-5, as IANA lists them. The line in Law 12,876
# of 2013 does not give this list: four of them are east of it.
WEST = {
    "1300060", "1300201", "1300607", "1301407", "1301506", "1301654", "1301803",
    "1301951", "1302306", "1303908", "1304062",
}
NORONHA = "2605459"


def read(url):
    with urllib.request.urlopen(url, timeout=60) as response:
        return json.load(response)


def clock(town):
    if town == NORONHA:
        return -2
    if town[:2] == "12" or town in WEST:
        return -5
    return -4 if town[:2] in ("11", "13", "14", "50", "51") else -3


def pack(pairs):
    # encode keeps four decimals and these pairs are whole numbers.
    return encode((a / 10000, b / 10000) for a, b in pairs)


def outline(ring):
    points = []
    for lng, lat, *_ in ring:
        point = (round(lat * GRID), round(lng * GRID))
        if not points or point != points[-1]:
            points.append(point)
    if points and points[0] == points[-1]:
        points.pop()
    # A point on the straight line between its neighbors adds nothing.
    return [
        b
        for a, b, c in zip(points[-1:] + points[:-1], points, points[1:] + points[:1])
        if (b[0] - a[0]) * (c[1] - a[1]) != (b[1] - a[1]) * (c[0] - a[0])
    ]


def build():
    places, shapes, people = read(PLACES), read(SHAPES), read(PEOPLE)
    cities = json.loads((SRC / "cities.json").read_text(encoding="utf-8"))
    count = {
        row["localidade"]["id"]: int(row["serie"][str(YEAR)])
        for row in people[0]["resultados"][0]["series"]
        if row["serie"][str(YEAR)].isdigit()
    }
    shape = {row["properties"]["codarea"]: row["geometry"] for row in shapes["features"]}
    names, towns = {}, {}
    for row in places:
        region, town = str(row["regiao-imediata-id"]), str(row["municipio-id"])
        names[region] = row["regiao-imediata-nome"]
        towns.setdefault(region, []).append(town)
    listed = sorted(town for group in towns.values() for town in group)
    if len(towns) != REGIONS or towns.keys() != shape.keys():
        raise ValueError("The regions and their outlines do not match")
    if listed != sorted(cities) or count.keys() != cities.keys():
        raise ValueError("The municipalities do not match src/cities.json")
    rows, clocks = [], {}
    for region, group in sorted(towns.items()):
        main = max(group, key=lambda town: (count[town], town))
        area = shape[region]["coordinates"]
        parts = area if shape[region]["type"] == "MultiPolygon" else [area]
        rings = [ring for ring in map(outline, sum(parts, [])) if len(ring) > 2]
        if not rings:
            raise ValueError(f"No outline for {names[region]}")
        clocks.update({town: clock(town) for town in sorted(group) if clock(town) != clock(main)})
        members = pack((int(town[2:]), count[town]) for town in sorted(group))
        rows.append([region, names[region], main, clock(main), [pack(ring) for ring in rings], members])
    data = {"population": YEAR, "grid": GRID, "clocks": clocks, "regions": rows}
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
    (SRC / "heat-br.json").write_text(text, encoding="utf-8")
    print(len(rows), "regions,", len(listed), "municipalities,", len(text.encode()), "bytes")


if __name__ == "__main__":
    build()
