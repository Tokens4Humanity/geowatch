"""Build the bundled snapshot of Brazilian mining dams in alert or emergency.

Usage: python3 scripts/dams_br.py

src/dams-br.json holds the mining dams that the National Mining Agency (ANM)
lists in a declared alert or emergency level, read from its public map service.

The file is a dated snapshot on purpose: the service is read once here, not by
every browser, and the committed copy carries the day it was built. The operator
is never requested, because it can be the full name of a private person.

Any answer that looks incomplete stops the build and keeps the previous file.

It needs only the Python standard library.
"""

import json
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

BRASILIA = timezone(timedelta(hours=-3))
SRC = Path(__file__).resolve().parent.parent / "src"
SERVICE = (
    "https://geo.anm.gov.br/arcgis/rest/services/Producao/"
    "Barragens_Dashboard_Publico/FeatureServer/0/query"
)
# ANM labels these codes only in its own web map, a8848e53a9c04ed6b81c8cd6565c115f.
LEVELS = {0: "alert", 1: "emergency1", 2: "emergency2", 3: "emergency3"}
FIELDS = [
    "IDBarragem",
    "NMBarragem",
    "SGEstado",
    "NMMunicipio",
    "DSCategoriaRisco",
    "DSDanoPotencialAssociado",
    "DSMetodoConstrutivo",
    "DSSituacaoOperacional",
    "IDNivelEmergencial",
    "DSMotivoNivelEmergencial",
]


def fetch():
    query = urllib.parse.urlencode(
        {
            "where": "IDNivelEmergencial>=0 OR IDNivelEmergencial IS NULL",
            "outFields": ",".join(FIELDS),
            "outSR": "4326",
            "geometryPrecision": "5",
            "returnGeometry": "true",
            "f": "geojson",
        }
    )
    request = urllib.request.Request(
        SERVICE + "?" + query, headers={"Accept": "application/geo+json"}
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)


def text(value):
    return (value or "").strip()


def parse(body, cities):
    if not body.get("features"):
        raise ValueError("No dams in the answer")
    if body.get("exceededTransferLimit") or body.get("properties", {}).get(
        "exceededTransferLimit"
    ):
        raise ValueError("The service cut the answer")
    rows = []
    for feature in body["features"]:
        p = feature["properties"]
        number = p["IDBarragem"]
        level = LEVELS.get(p["IDNivelEmergencial"])
        if not level:
            raise ValueError(f"Dam {number}: unknown level {p['IDNivelEmergencial']}")
        if not feature.get("geometry"):
            raise ValueError(f"Dam {number}: no position")
        lng, lat = feature["geometry"]["coordinates"][:2]
        if not (-34 < lat < 6 and -74 < lng < -34):
            raise ValueError(f"Dam {number}: outside Brazil")
        if not text(p["NMBarragem"]):
            raise ValueError(f"Dam {number}: no name")
        city, state = text(p["NMMunicipio"]), text(p["SGEstado"])
        rows.append(
            {
                "id": number,
                "name": text(p["NMBarragem"]),
                "state": state,
                "city": cities.get(city.casefold(), city),
                "level": level,
                "risk": text(p["DSCategoriaRisco"]),
                "damage": text(p["DSDanoPotencialAssociado"]),
                "method": text(p["DSMetodoConstrutivo"]),
                "situation": text(p["DSSituacaoOperacional"]),
                "reason": text(p["DSMotivoNivelEmergencial"]),
                "lat": round(lat, 5),
                "lng": round(lng, 5),
            }
        )
    if len({row["id"] for row in rows}) != len(rows):
        raise ValueError("The same dam appears twice")
    order = list(LEVELS.values())
    rows.sort(key=lambda r: (-order.index(r["level"]), r["state"], r["city"], r["name"]))
    return rows


def check_total(rows, previous):
    if len(rows) * 2 < previous:
        raise ValueError(
            f"Only {len(rows)} dams, the previous copy has {previous}. "
            "If ANM confirms it, delete the file and run again"
        )


def build():
    path = SRC / "dams-br.json"
    previous = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    cities = json.loads((SRC / "cities.json").read_text(encoding="utf-8"))
    rows = parse(fetch(), {c[0].casefold(): c[0] for c in cities.values()})
    check_total(rows, len(previous.get("rows", [])))
    out = {"at": datetime.now(BRASILIA).strftime("%Y-%m-%d"), "rows": rows}
    path.write_text(
        json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    counts = {
        level: sum(row["level"] == level for row in rows) for level in LEVELS.values()
    }
    print(f"{path}: {len(rows)} dams", counts)


if __name__ == "__main__":
    build()
