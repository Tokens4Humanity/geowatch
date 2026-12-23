"""Build separate, dated national plant indexes. Never infer outages from generation."""
import argparse
import csv
import io
import json
import re
import subprocess
import zipfile
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from urllib.parse import urljoin

import openpyxl
from plant_status import add_status

parser = argparse.ArgumentParser()
parser.add_argument("--output", type=Path, required=True)
parser.add_argument("--cache", type=Path, default=Path("private/generation"))
parser.add_argument("--offline", action="store_true")
parser.add_argument("--country", choices=("br", "us"), required=True)
args = parser.parse_args()
args.cache.mkdir(parents=True, exist_ok=True)
args.output.mkdir(parents=True, exist_ok=True)
target = args.output / (args.country + ".json")


def fetch(name, url):
    dest = args.cache / name
    if not args.offline:
        print("Downloading", name, flush=True)
        tmp = dest.with_suffix(".tmp")
        subprocess.run(["curl", "--proto", "=https", "-fsSL", "--retry", "2",
                        "--connect-timeout", "12", "--max-time", "120", url, "-o", str(tmp)], check=True)
        tmp.replace(dest)
    return dest


def number(value):
    try:
        return float(str(value).replace(",", "."))
    except ValueError:
        return None


def records(path, codec="utf-8-sig"):
    with path.open(encoding=codec, newline="") as stream:
        reader = csv.reader(stream, delimiter=";")
        next(reader)
        yield from (row for row in reader if row)


ons_files = {}


def ons(key, name):
    if name in ons_files:
        return records(ons_files[name])
    package = fetch(key, "https://dados.ons.org.br/api/3/action/package_show?id=" + key)
    urls = [item["url"] for item in json.loads(package.read_bytes())["result"]["resources"]
            if item["format"].lower() == "csv"
            and item["url"].startswith("https://ons-aws-prod-opendata.s3.amazonaws.com/")]
    for url in reversed(urls[-2:]):
        try:
            path = fetch(name, url)
            if path.stat().st_size > 1000:
                ons_files[name] = path
                return records(path)
        except subprocess.CalledProcessError:
            continue
    raise ValueError(key)


def ceg(value):
    m = re.search(r"\.(\d{6,})-", value)
    return m[1] if m else None


def registry():
    url = ("https://dadosabertos.aneel.gov.br/dataset/6d90b77c-c5f5-4d81-bdec-7bc619494bb9/"
           "resource/11ec447d-698d-4ab8-977f-b424d5deee6a/download/siga-empreendimentos-geracao.csv")
    try:
        path = fetch("br.csv", url)
        rows = []
        codec = "utf-8-sig" if "Operação".encode() in path.read_bytes() else "latin-1"
        for r in records(path, codec):
            if r[6] != "Operação":
                continue
            lat, lon, kw = map(number, (r[16], r[17], r[13]))
            if not (lat and lon and -34 < lat < 6 and -75 < lon < -32 and kw and kw > 0):
                continue
            key = r[2].zfill(6)
            kind = {"UHE": "hydro", "PCH": "hydro", "CGH": "hydro", "UTE": "thermal",
                    "EOL": "wind", "UTN": "nuclear", "UFV": "solar"}.get(r[5], "other")
            small = kw < 1000
            name = r[5] + " " + key if small else r[1].strip()
            precision = 2 if small else 5
            rows.append([key, name, kind, r[4], r[22].split(" - ")[0], round(kw/1000, 5),
                         round(lat, precision), round(lon, precision), r[11][:4]])
        if len(rows) < 4000:
            raise ValueError("Invalid SIGA file")
        return r[0], rows
    except (subprocess.CalledProcessError, ValueError, IndexError):
        old = json.loads(target.read_bytes())
        print("Keeping SIGA registry dated", old["asof"])
        return old["asof"], [r[:9] for r in old["rows"]]


def brazil():
    date, rows = registry()
    region, groups, labels = {}, {}, {}
    for r in ons("usina_conjunto", "usina_conjunto.csv"):
        key = ceg(r[11])
        if key and not r[13]:
            region[key] = r[0]
            if r[7].strip():
                groups[key] = r[7].strip()
                labels[groups[key]] = r[9]
    by_hour = defaultdict(dict)
    for r in ons("geracao-usina-2", "gen.csv"):
        key = ceg(r[10]) or (r[9].strip() if r[5] == "Conjunto de Usinas" else None)
        value = number(r[11])
        if key and value is not None:
            region[key] = r[1]
            hour = by_hour[r[0]]
            hour[key] = hour.get(key, 0) + value
    times = sorted(by_hour)[-24:]
    history = {key: [round(by_hour[h][key], 2) if key in by_hour[h] else None for h in times]
               for key in set().union(*(by_hour[h] for h in times))}
    available = {}
    for r in ons("disponibilidade_usina", "disponibilidade_usina.csv"):
        key = ceg(r[8])
        value = number(r[11])
        if key and r[9] == times[-1] and value is not None:
            available[key] = round(available.get(key, 0) + value, 2)
    demand = {}
    for r in ons("curva-carga", "curva-carga.csv"):
        if r[2] > demand.get(r[0], [""])[0] and number(r[3]) is not None:
            demand[r[0]] = [r[2], r[1], round(number(r[3]))]
    events = sorted([[r[1], r[4], r[5], number(r[6]), number(r[7]), r[0]]
                     for r in ons("interrupcao_carga", "events.csv")
                     if r[10] == "S" and number(r[6]) and number(r[7]) is not None], reverse=True)[:30]
    for row in rows:
        key = row[0]
        series = key if key in history else groups.get(key)
        row.extend([region.get(key, ""), series if series in history else "", available.get(key)])
    labels["001161"] = "Itaipu 50 Hz + 60 Hz"
    return dict(asof=date, rows=rows, times=times, history=history, labels=labels,
                demand=demand, events=events)


def eia(page, pattern, name):
    base = "https://www.eia.gov/electricity/data/" + page + "/"
    html = re.sub("<!--.*?-->", "", fetch(page, base).read_text(errors="replace"), flags=re.S)
    for path in re.findall(pattern, html, re.I)[:2]:
        try:
            return fetch(name, urljoin(base, path))
        except subprocess.CalledProcessError:
            continue
    raise ValueError(page)


def usa():
    plants, units = {}, defaultdict(set)
    book = eia("eia860m", r'href="(/electricity/data/eia860m/(?:archive/)?xls/\w+_generator\d+.xlsx)"', "us.xlsx")
    sheet = openpyxl.load_workbook(book, read_only=True, data_only=True).worksheets[0]
    date = datetime.strptime(sheet["A1"].value.strip().split("as of ")[1], "%B %Y").strftime("%Y-%m")
    for r in sheet.iter_rows(min_row=4, values_only=True):
        if len(r) < 37 or r[17] not in {"ST", "CT", "IC", "CA", "CS", "GT", "CC", "CE", "BT", "FC"}:
            continue
        if not (number(r[35]) and number(r[36]) and number(r[12])):
            continue
        key = str(int(r[2]))
        kind = {"NG": "gas", "NUC": "nuclear", "BIT": "coal", "SUB": "coal",
                "LIG": "coal", "WC": "coal", "RC": "coal"}.get(r[16], "thermal")
        row = plants.setdefault(key, [key, r[3], kind, r[6], r[7], 0, r[35], r[36],
                                      r[19], str(r[8]).strip(), key, None, r[1]])
        row[5] = round(row[5] + float(r[12]), 3)
        if row[2] != kind:
            row[2] = "thermal"
        if number(r[19]) and (not number(row[8]) or r[19] < row[8]):
            row[8] = r[19]
        units[key].add(r[17])
    archive = eia("eia923", r'href="(xls/f923_\d{4}.zip)"', "us.zip")
    with zipfile.ZipFile(archive) as data:
        file = next(n for n in data.namelist() if "Schedules_2_3_4_5" in n and n.endswith(".xlsx"))
        match = re.search(r"_M_(\d+)_(\d{4})_", file)
        count, year = (int(match[1]), match[2]) if match else (12, re.search(r"20\d\d", file)[0])
        sheet = openpyxl.load_workbook(io.BytesIO(data.read(file)), read_only=True,
                                       data_only=True).worksheets[0]
    times = [f"{year}-{m+1:02}" for m in range(count)]
    history = {}
    for r in sheet.iter_rows(min_row=7, values_only=True):
        key = str(r[0])
        if key not in plants or r[13] not in units[key]:
            continue
        for i, raw in enumerate(r[79:79+count]):
            value = number(raw)
            if value is not None:
                series = history.setdefault(key, [None] * count)
                series[i] = round((series[i] or 0) + value, 2)
    demand = {}
    api = ("https://api.eia.gov/v2/electricity/rto/region-data/data/?api_key=DEMO_KEY&frequency=hourly"
           "&data%5B0%5D=value&facets%5Btype%5D%5B%5D=D&sort%5B0%5D%5Bcolumn%5D=period"
           "&sort%5B0%5D%5Bdirection%5D=desc&length=500")
    try:
        for r in json.loads(fetch("demand", api).read_bytes())["response"]["data"]:
            if number(r["value"]) is not None:
                demand.setdefault(r["respondent"], [r["period"], r["respondent-name"], number(r["value"])])
    except (subprocess.CalledProcessError, KeyError, ValueError):
        print("Regional load unavailable")
    return dict(asof=date, rows=list(plants.values()), history=history, times=times,
                demand=demand, labels={}, events=[])


# Offline replay can enrich a previously published index without replacing its registry.
if args.offline and target.exists():
    result = json.loads(target.read_bytes())
else:
    result = usa() if args.country == "us" else brazil()
result["country"] = args.country.upper()
add_status(result, fetch, ons, ceg, number)
result["rows"].sort(key=lambda r: -r[5])
print(result["asof"], result["times"][-1], len(result["rows"]), len(result["history"]))
if len(result["rows"]) < 2000 or len(result["history"]) < 100:
    raise ValueError("Incomplete data")
if target.exists():
    old = json.loads(target.read_bytes())
    if len(result["rows"]) < 0.9 * len(old["rows"]):
        raise ValueError("Unexpected loss of facilities. Check the registry format.")
    if not result["demand"]:
        result["demand"] = old["demand"]
    if old["times"][-1] > result["times"][-1] or old["asof"] > result["asof"]:
        raise ValueError("Refusing to publish an older snapshot")
for row in result["rows"]:
    key = row[10]
    if key and key != row[0] and not result["labels"].get(key):
        raise ValueError("Unlabelled combined plant series")
if any(len(series) != len(result["times"]) for series in result["history"].values()):
    raise ValueError("Mismatched timestamps")
payload = json.dumps(result, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
staging = target.with_suffix(".tmp")
staging.write_text(payload)
staging.replace(target)
