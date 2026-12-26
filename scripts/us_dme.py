"""Build the bundled county counts of people who depend on powered medical equipment.

Usage: python3 scripts/us_dme.py

src/us-dme.json holds, for each US county, how many people on Medicare have a claim
for equipment that needs electricity, from the public HHS emPOWER REST service.

The file is a dated snapshot on purpose: HHS updates the counts monthly, and the
committed copy carries the day HHS last changed them.

Any answer that looks incomplete stops the build and keeps the previous file.

It needs only the Python standard library.
"""

import json
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"
LAYER = (
    "https://services2.arcgis.com/ZQ4jTQn6k7VPXEwO/arcgis/rest/services/"
    "HHS_emPOWER_REST_Service_Public/FeatureServer/2"
)
PAGE = 2000
# HHS still uses the codes these two counties had before they were renamed in 2015.
RENAMED = {"46113": "46102", "02270": "02158"}
# HHS shows any count from 1 to 10 as 11.
MASK = 11


def load(url, **query):
    query = urllib.parse.urlencode({**query, "f": "json"})
    with urllib.request.urlopen(url + "?" + query, timeout=60) as response:
        body = json.load(response)
    if "error" in body:
        raise ValueError(f"The service answered {body['error']}")
    return body


def fetch():
    total = load(LAYER + "/query", where="1=1", returnCountOnly="true")["count"]
    features = []
    while len(features) < total:
        page = load(
            LAYER + "/query",
            where="1=1",
            outFields="FIPS_Code,Power_Dependent_Devices_DME",
            returnGeometry="false",
            orderByFields="OBJECTID",
            resultOffset=len(features),
            resultRecordCount=PAGE,
        )["features"]
        if not page:
            raise ValueError(f"Only {len(features)} of {total} rows arrived")
        features += page
    return features


def parse(features, index):
    rows = {}
    for feature in features:
        p = feature["attributes"]
        code, n = p["FIPS_Code"], p["Power_Dependent_Devices_DME"]
        code = str(code).zfill(5) if code else None
        code = RENAMED.get(code, code)
        if code not in index:
            continue
        if n is None:
            continue
        if type(n) is not int or n < 0 or 0 < n < MASK:
            raise ValueError(f"County {code}: unexpected count {n}")
        if code in rows:
            raise ValueError(f"County {code} appears twice")
        rows[code] = n
    if len(rows) < 0.95 * len(index):
        raise ValueError(f"Only {len(rows)} of {len(index)} counties have a count")
    return dict(sorted(rows.items()))


def check_change(rows, previous):
    odd = []
    for code, before in previous.items():
        now = rows.get(code, 0)
        low, high = sorted((before, now))
        if (before and not now) or (high >= 300 and high > 2 * low):
            odd.append(f"{code} {before} to {now}")
    if odd:
        raise ValueError(
            f"{len(odd)} counties lost their count or changed too much: {odd[:20]}. "
            "If HHS confirms it, remove only those counties from the file and run again"
        )
    before, now = sum(previous.values()), sum(rows.values())
    if not now or (before and abs(now - before) > 0.1 * before):
        raise ValueError(f"The national total went from {before} to {now}")


def build():
    index = json.loads((SRC / "uscountyindex.json").read_text(encoding="utf-8"))
    edited = load(LAYER)["editingInfo"]["dataLastEditDate"] / 1000
    rows = parse(fetch(), index)
    day = datetime.fromtimestamp(edited, timezone.utc).strftime("%Y-%m-%d")
    path = SRC / "us-dme.json"
    previous = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    check_change(rows, previous.get("rows", {}))
    path.write_text(
        json.dumps({"at": day, "rows": rows}, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    missing = sorted(index[c][1] for c in index if c not in rows)
    print(f"{path}: {len(rows)} counties, {sum(rows.values())} people, as of {day}")
    print("No count:", "; ".join(missing))


if __name__ == "__main__":
    build()
