"""Build src/grid.json from the ONS registries of substations and transmission lines.

ONS publishes endpoints, not routes. Lines are drawn straight between substations.
Usage: python scripts/transmission.py [output]
"""
import csv
from datetime import date
from email.utils import parsedate_to_datetime
import io
import json
import math
import sys
from urllib.request import urlopen

BASE = "https://ons-aws-prod-opendata.s3.amazonaws.com/dataset/"
STATIONS = BASE + "subestacao/SUBESTACAO.csv"
LINES = BASE + "linha_transmissao/LINHA_TRANSMISSAO.csv"
MIN_KV = 230


def distance(a, b):
    lat, lng = math.radians(b[0] - a[0]), math.radians(b[1] - a[1])
    h = (math.sin(lat / 2) ** 2 + math.cos(math.radians(a[0]))
         * math.cos(math.radians(b[0])) * math.sin(lng / 2) ** 2)
    return 12742 * math.asin(math.sqrt(h))


def build(stations, lines, asof, today):
    sites, circuits, suspect = {}, {}, {}
    for row in stations:
        key = (row["nom_subestacao"], row["id_estado"])
        lat, lng = float(row["val_latitude"]), float(row["val_longitude"])
        if not key[0] or not (-35 < lat < 6 and -75 < lng < -34):
            continue
        site = sites.setdefault(key, dict(owner=row["nom_agente_principal"],
                                          pos=(round(lat, 4), round(lng, 4)), kv=set()))
        site["kv"].add(round(float(row["val_niveltensao"])))
    skipped = 0
    for row in lines:
        if row["dat_desativacao"] or not row["dat_entradaoperacao"] or row["dat_entradaoperacao"] > today:
            continue
        ends = sorted((row["nom_subestacao_" + e], row["id_estado_terminal" + e]) for e in ("de", "para"))
        if ends[0] == ends[1] or any(e not in sites for e in ends):
            skipped += 1
            continue
        km = float(row["val_comprimento"]) if row["val_comprimento"] else None
        # A line cannot be shorter than the gap it spans. That exposes misplaced coordinates.
        bad = km is not None and distance(*(sites[e]["pos"] for e in ends)) > km * 1.15 + 5
        for e in ends:
            suspect.setdefault(e, []).append(bad)
        if bad:
            skipped += 1
            continue
        key = (*ends, round(float(row["val_niveltensao_kv"])), row["nom_tipolinha"] == "LINHA DC")
        circuits.setdefault(key, []).append(km)
    kept = [k for k, s in sorted(sites.items())
            if max(s["kv"]) >= MIN_KV and not all(suspect.get(k, [False]))]
    index = {k: i for i, k in enumerate(kept)}
    result = dict(
        asof=asof,
        stations=[[k[0], k[1], sites[k]["owner"], *sites[k]["pos"],
                   sorted(sites[k]["kv"], reverse=True)] for k in kept],
        lines=[[index[a], index[b], kv, len(kms), round(max(kms)) if None not in kms else None, int(dc)]
               for (a, b, kv, dc), kms in sorted(circuits.items(), key=lambda x: (x[0][2], x[0]))
               if a in index and b in index])
    return result, skipped


def fetch(url):
    with urlopen(url, timeout=60) as response:
        text = response.read().decode("utf-8-sig")
        modified = parsedate_to_datetime(response.headers["Last-Modified"]).date().isoformat()
    rows = csv.DictReader(io.StringIO(text), delimiter=";")
    return [{k: (v or "").strip() for k, v in row.items()} for row in rows], modified


if __name__ == "__main__":
    (stations, a), (lines, b) = fetch(STATIONS), fetch(LINES)
    result, skipped = build(stations, lines, min(a, b), date.today().isoformat())
    if len(result["stations"]) < 400 or len(result["lines"]) < 800:
        raise SystemExit("Registry is implausibly short. Keeping the previous file.")
    with open(sys.argv[1] if len(sys.argv) > 1 else "src/grid.json", "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
    print(len(result["stations"]), "substations,", len(result["lines"]), "corridors,", skipped, "circuits skipped")
