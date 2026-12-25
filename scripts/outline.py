"""Rebuild src/brazil.json and src/states.json from the IBGE municipal meshes.

Usage: python3 scripts/outline.py (needs the Python package shapely)
"""
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

import shapely
from shapely.geometry import LineString, shape

STATES = (
    11, 12, 13, 14, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27,
    28, 29, 31, 32, 33, 35, 41, 42, 43, 50, 51, 52, 53,
)
MESH = (
    "https://servicodados.ibge.gov.br/api/v3/malhas/estados/{}"
    "?formato=application/vnd.geo%2Bjson&qualidade=maxima&intrarregiao=municipio"
)
CHUI = (-53.37, -33.74)
OIAPOQUE = (-51.5, 4.4)
COAST_TOLERANCE = 0.001
STATE_TOLERANCE = 0.012
BORDER_TOLERANCE = 0.012
MIN_ISLAND_KM2 = 0.15
SQUARE_KM_PER_DEGREE = 11400
SOURCE = Path(__file__).resolve().parent.parent / "src"


def read_state(code: int) -> shapely.Geometry:
    request = Request(MESH.format(code), headers={"User-Agent": "geowatch"})
    with urlopen(request, timeout=120) as response:
        mesh = json.load(response)
    return shapely.unary_union(
        [shapely.make_valid(shape(item["geometry"])) for item in mesh["features"]]
    )


def rounded(points: list) -> list[list[float]]:
    return [[round(x, 4), round(y, 4)] for x, y in points]


def split_ring(ring: list) -> tuple[list, list]:
    def nearest(spot: tuple[float, float]) -> int:
        return min(
            range(len(ring)),
            key=lambda i: (ring[i][0] - spot[0]) ** 2 + (ring[i][1] - spot[1]) ** 2,
        )

    start, end = nearest(CHUI), nearest(OIAPOQUE)

    def walk(a: int, b: int) -> list:
        return ring[a : b + 1] if a <= b else ring[a:] + ring[: b + 1]

    parts = [walk(start, end), walk(end, start)]
    parts.sort(key=lambda part: sum(x for x, _ in part) / len(part))
    return parts[1], parts[0]


def country_rings(country: shapely.Geometry) -> list[list]:
    parts = sorted(country.geoms, key=lambda part: -part.area)
    coast, border = split_ring(list(parts[0].exterior.coords)[:-1])
    ring = (
        list(LineString(coast).simplify(COAST_TOLERANCE).coords)
        + list(LineString(border).simplify(BORDER_TOLERANCE).coords)[1:]
    )
    if not shapely.Polygon(ring).is_valid:
        raise SystemExit("Simplified outline crosses itself")
    islands = [
        list(part.exterior.simplify(COAST_TOLERANCE).coords)
        for part in parts[1:]
        if part.area * SQUARE_KM_PER_DEGREE >= MIN_ISLAND_KM2
    ]
    return [rounded(points) for points in [ring, *islands]]


def state_lines(states: list[shapely.Geometry]) -> list[list]:
    lines = []
    for i, first in enumerate(states):
        for second in states[i + 1 :]:
            shared = shapely.line_merge(
                shapely.unary_union(
                    [
                        part
                        for part in shapely.get_parts(
                            shapely.intersection(first.boundary, second.boundary)
                        )
                        if part.geom_type == "LineString"
                    ]
                )
            )
            lines += [
                rounded(part.simplify(STATE_TOLERANCE).coords)
                for part in shapely.get_parts(shared)
            ]
    return lines


def save(name: str, kind: str, coordinates: list) -> None:
    feature = {
        "type": "Feature",
        "properties": {"codarea": "BR"},
        "geometry": {"type": kind, "coordinates": coordinates},
    }
    text = json.dumps(
        {"type": "FeatureCollection", "features": [feature]}, separators=(",", ":")
    )
    (SOURCE / name).write_text(text + "\n", encoding="utf-8")
    print(name, len(coordinates), "parts", len(text), "bytes")


def main() -> None:
    with ThreadPoolExecutor(4) as pool:
        states = list(pool.map(read_state, STATES))
    country = shapely.unary_union(states)
    save("brazil.json", "MultiPolygon", [[ring] for ring in country_rings(country)])
    save("states.json", "MultiLineString", state_lines(states))


if __name__ == "__main__":
    main()
