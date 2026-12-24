"""Build the bundled risk areas for Brazil from the sources that SGB does not cover.

Usage: python3 scripts/risk_areas.py

src/risk-sp.json holds the sectors of the São Paulo city civil defense (GeoSampa).
src/risk-ibge.json holds the IBGE/Cemaden areas of 2018 (BATER) for the
municipalities without any SGB sector, except the city of São Paulo.
"""

import io
import json
import re
import struct
import unicodedata
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"
SGB = "https://geoportal.sgb.gov.br/server/rest/services/gestaoterritorial/risco/MapServer/0/query?"
GEOSAMPA = "https://wfs.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wfs?"
BATER = (
    "https://geoftp.ibge.gov.br/organizacao_do_territorio/tipologias_do_territorio/"
    "populacao_em_areas_de_risco_no_brasil/base_de_dados/PARBR2018_BATER.zip"
)
SAO_PAULO = "3550308"
TOLERANCE = 0.0001
STATES = dict(
    zip(
        "11 12 13 14 15 16 17 21 22 23 24 25 26 27 28 29 31 32 33 35 41 42 43 50 51 52 53".split(),
        "RO AC AM RR PA AP TO MA PI CE RN PB PE AL SE BA MG ES RJ SP PR SC RS MS MT GO DF".split(),
    )
)
LAYERS = (
    ("g", "area_risco_geologico", "cd_identificador", "tx_grau_de_risco_geologico", "tx_tipo_processo_geologico"),
    ("h", "risco_hidrologico", "cd_identificador_risco_hidrologico", "tx_grau_risco_hidrologico", "tx_tipo_processo"),
)
PROCESSES = {
    "ESCORREGAMENTO": "Deslizamento",
    "SOLAPAMENTO": "Solapamento de margem",
    "ALAGAMENTO": "Alagamento",
    "ENCHENTE": "Enchente",
    "ENXURRADA": "Enxurrada",
    "INUNDACAO": "Inundação",
    "INUDACAO": "Inundação",
}


def read(url):
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read()


def fold(text):
    plain = unicodedata.normalize("NFD", text.lower()).encode("ascii", "ignore").decode()
    return re.sub("[^a-z0-9]", "", plain).replace("z", "s")


def simplify(ring, tolerance=TOLERANCE):
    """Douglas-Peucker on a closed ring, split at the point farthest from its start."""

    def reduce(line):
        (ax, ay), (bx, by) = line[0], line[-1]
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        worst, at = 0, 0
        for i, (x, y) in enumerate(line[1:-1], 1):
            k = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / length)) if length else 0
            gap = (x - ax - k * dx) ** 2 + (y - ay - k * dy) ** 2
            if gap > worst:
                worst, at = gap, i
        if worst <= tolerance**2:
            return [line[0], line[-1]]
        return reduce(line[: at + 1])[:-1] + reduce(line[at:])

    x, y = ring[0]
    far = max(range(len(ring)), key=lambda i: (ring[i][0] - x) ** 2 + (ring[i][1] - y) ** 2)
    if not 0 < far < len(ring) - 1:
        return ring
    short = reduce(ring[: far + 1])[:-1] + reduce(ring[far:])
    return short if len(short) > 3 else ring


def encode(ring):
    """Longitude and latitude in 0.00001 degree: the first point, then the steps from it."""
    flat, last = [], (0, 0)
    for x, y in simplify([(p[0], p[1]) for p in ring]):
        point = (round(x * 1e5), round(y * 1e5))
        if flat and point == last:
            continue
        flat += [point[0] - last[0], point[1] - last[1]]
        last = point
    return flat


def outlines(rings):
    return [flat for flat in map(encode, rings) if len(flat) >= 8]


def sao_paulo(key, layer, features):
    _, _, number, grade, process = layer
    rows, skipped = [], 0
    for feature in features:
        p, shape = feature["properties"], feature["geometry"]
        level = re.fullmatch("[rR]([1-4])", (p[grade] or "").strip())
        rings = outlines(shape["coordinates"]) if shape and shape["type"] == "Polygon" else []
        if not level or not rings:
            skipped += 1
            continue
        kinds = [PROCESSES[fold(k).upper()] for k in (p[process] or "").split("/") if k]
        rows.append(
            [f"{key}{p[number]}", int(level[1]), list(dict.fromkeys(kinds)), (p["dt_vistoria"] or "")[:10], rings]
        )
    return rows, skipped


def shapes(archive):
    """Read the polygon rings and the attribute rows of the only shapefile in the archive."""
    names = {n.rsplit(".", 1)[-1].lower(): n for n in archive.namelist() if not n.endswith(".shp.xml")}
    dbf, shp = archive.read(names["dbf"]), archive.read(names["shp"])
    count, head, size = struct.unpack("<IHH", dbf[4:12])
    fields, at = [], 1
    for i in range(32, head - 1, 32):
        fields.append((dbf[i : i + 11].split(b"\0")[0].decode(), at, dbf[i + 16]))
        at += dbf[i + 16]
    cursor = 100
    for n in range(count):
        length = struct.unpack(">I", shp[cursor + 4 : cursor + 8])[0] * 2
        body = shp[cursor + 8 : cursor + 8 + length]
        cursor += 8 + length
        rings = []
        if struct.unpack("<I", body[:4])[0] == 5:
            parts, points = struct.unpack("<II", body[36:44])
            starts = [*struct.unpack(f"<{parts}I", body[44 : 44 + 4 * parts]), points]
            flat = struct.unpack(f"<{2 * points}d", body[44 + 4 * parts : 44 + 4 * parts + 16 * points])
            line = list(zip(flat[::2], flat[1::2]))
            rings = [line[a:b] for a, b in zip(starts, starts[1:])]
        row = dbf[head + n * size : head + (n + 1) * size]
        yield {name: row[a : a + width].decode("utf-8").strip() for name, a, width in fields}, rings


def surveyed():
    """Municipalities with at least one SGB sector, as (state, folded name)."""
    query = {"where": "1=1", "outFields": "uf,municipio", "returnDistinctValues": "true", "returnGeometry": "false", "f": "json"}
    body = json.loads(read(SGB + urllib.parse.urlencode(query)))
    if len(body["features"]) < 1000 or body.get("exceededTransferLimit"):
        raise SystemExit("SGB answered with an incomplete list")
    rows = [f["attributes"] for f in body["features"]]
    return {(r["uf"], fold(re.sub(r"\s*\([A-Z]{2}\)$", "", r["municipio"] or ""))) for r in rows}


def bater(records, covered, names):
    """Keep the uncovered municipalities. BATER misspells some, so the code gives the name."""
    rows, cities, skipped = [], {}, 0
    for p, shape in records:
        code = p["GEO_MUN"]
        name, state = names[code][0], STATES[code[:2]]
        if code == SAO_PAULO or (state, fold(name)) in covered:
            continue
        rings = outlines(shape)
        if not rings:
            skipped += 1
            continue
        cities[code] = [name, state]
        rows.append([p["GEO_BATER"], code, rings])
    return rows, cities, skipped


def write(name, body):
    body["read"] = datetime.now(timezone.utc).date().isoformat()
    text = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
    (SRC / name).write_text(text + "\n", encoding="utf-8")


def main():
    rows, skipped = [], 0
    for layer in LAYERS:
        query = {
            "service": "WFS",
            "version": "2.0.0",
            "request": "GetFeature",
            "typeNames": "geoportal:" + layer[1],
            "outputFormat": "application/json",
            "srsName": "EPSG:4326",
        }
        found, left = sao_paulo(layer[0], layer, json.loads(read(GEOSAMPA + urllib.parse.urlencode(query)))["features"])
        rows += found
        skipped += left
    write("risk-sp.json", {"rows": rows})
    print(f"São Paulo: {len(rows)} sectors, {skipped} closed, monitored or unreadable")
    records = shapes(zipfile.ZipFile(io.BytesIO(read(BATER))))
    rows, cities, skipped = bater(records, surveyed(), json.loads((SRC / "cities.json").read_text(encoding="utf-8")))
    write("risk-ibge.json", {"cities": cities, "rows": rows})
    print(f"IBGE: {len(rows)} areas in {len(cities)} municipalities, {skipped} unreadable")


if __name__ == "__main__":
    main()
