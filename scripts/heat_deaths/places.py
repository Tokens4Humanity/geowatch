"""Regions, their municipalities and the larger groups of IBGE they belong to.

Usage: python places.py        writes groups.csv, once, from the IBGE list of immediate regions
"""
import csv
import json
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE.parent.parent / "src"
LIST = "https://servicodados.ibge.gov.br/api/v1/localidades/regioes-imediatas"


def unpack(text):
    """Pairs of whole numbers, as decodeLine in app.js reads them."""
    numbers, value, shift, last = [], 0, 0, [0, 0]
    for letter in text:
        k = ord(letter) - 63
        value |= (k & 31) << shift
        shift += 5
        if k < 32:
            axis = len(numbers) % 2
            last[axis] += ~(value >> 1) if value & 1 else value >> 1
            numbers.append(last[axis])
            value = shift = 0
    return list(zip(numbers[::2], numbers[1::2]))


def regions():
    """Region code, name, {municipality of six digits: people in 2026}, in the order of the live map."""
    rows = json.loads((SRC / "heat-br.json").read_text())["regions"]
    return [(r[0], r[1], {(r[0][:2] + str(code).zfill(5))[:6]: people for code, people in unpack(r[5])}) for r in rows]


def groups():
    """For each region, in the same order: intermediate region and its name, state, and part of the country."""
    with open(HERE / "groups.csv", encoding="utf-8") as file:
        found = {row["region"]: row for row in csv.DictReader(file)}
    return [found[r[0]] for r in regions()]


if __name__ == "__main__":
    with urllib.request.urlopen(LIST, timeout=60) as answer:
        listed = json.load(answer)
    assert len(listed) == 510
    with open(HERE / "groups.csv", "w", encoding="utf-8", newline="") as file:
        out = csv.writer(file, lineterminator="\n")
        out.writerow(["region", "name", "middle", "middle_name", "state", "part"])
        for r in sorted(listed, key=lambda r: r["id"]):
            m = r["regiao-intermediaria"]
            out.writerow([r["id"], r["nome"], m["id"], m["nome"], m["UF"]["sigla"], m["UF"]["regiao"]["nome"]])
    rows = regions()
    towns = [town for _, _, members in rows for town in members]
    assert len(towns) == len(set(towns)) == 5571, len(towns)
    print(len(rows), "regions", len(towns), "municipalities", sum(sum(m.values()) for _, _, m in rows), "people", rows[0][2])
    sys.exit(0)
