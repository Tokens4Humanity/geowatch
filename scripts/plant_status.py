"""Generate dated, source-specific evidence, never infer an outage from output."""
from collections import defaultdict
import json
import math
import subprocess

NUCLEAR_URL = ("https://api.eia.gov/v2/nuclear-outages/facility-nuclear-outages/data/"
               "?api_key=DEMO_KEY&frequency=daily&data%5B0%5D=capacity&data%5B1%5D=outage"
               "&data%5B2%5D=percentOutage&sort%5B0%5D%5Bcolumn%5D=period"
               "&sort%5B0%5D%5Bdirection%5D=desc&length=160")


def nuclear_status(fetch, rows):
    """EIA outage is for nuclear capacity only. Do not mark mixed sites offline."""
    records = json.loads(fetch("nuclear-data", NUCLEAR_URL).read_bytes())["response"]["data"]
    period = max(item["period"] for item in records)
    facilities = {row[0]: row for row in rows}
    statuses = {}
    for item in records:
        key = str(item["facility"])
        if key not in facilities or item["period"] != period:
            continue
        if not item.get("capacity") or not item.get("outage"):
            continue
        capacity, outage = float(item["capacity"]), float(item["outage"])
        if not 0 < outage <= capacity or not math.isfinite(capacity):
            continue
        whole_site = facilities[key][2] == "nuclear"
        statuses[key] = dict(source="EIA", date=period, capacity=capacity,
                             lost=outage, kind="offline" if whole_site and outage == capacity
                             else "reduced", mixed=not whole_site)
    return statuses, period


def availability_status(data, limits):
    instant = data["times"][-1]
    result = {}
    for row in data["rows"]:
        key, available = row[0], row[11]
        capacity = limits.get(key)
        if not capacity or available is None or not 0 <= available < capacity:
            continue
        # Compare operational and installed MW from the SAME ONS observation.
        output = data["history"].get(key, [None])[-1]
        if available == 0:
            kind = "offline" if output == 0 else "conflict" if output else "unverified"
        elif capacity - available < capacity * .2:
            continue
        else:
            kind = "reduced"
        result[key] = dict(source="ONS", date=instant, capacity=capacity,
                           lost=round(capacity-available, 2), kind=kind)
    return result


def constraints(rows, groups, records, ceg):
    """Only restrictions with documented minutes in the latest half-hour."""
    recent, period = {}, ""
    for r in records:
        if len(r) < 25 or not r[7] or r[7] < period:
            continue
        if r[7] > period:
            recent, period = {}, r[7]
        if not r[13] or not r[24] or not 0 < float(r[24]) <= 30:
            continue
        key = ceg(r[6]) or r[5].strip()
        if key:
            recent[key] = dict(source="ONS", date=period, kind="curtailed",
                               minutes=float(r[24]), group=r[4] if not ceg(r[6]) else "")
    return {row[0]: recent.get(row[0]) or recent[groups[row[0]]]
            for row in rows if row[0] in recent or groups.get(row[0]) in recent}


def add_status(data, fetch, ons, ceg, number):
    data["status"] = {}
    data["statusDates"] = {}
    if data["country"] == "US":
        try:
            status, period = nuclear_status(fetch, data["rows"])
            data["status"] = status
            data["statusDates"]["EIA"] = period
        except (KeyError, ValueError, TypeError, subprocess.CalledProcessError):
            print("No nuclear availability report")
        return
    limits, invalid = defaultdict(float), set()
    for r in ons("disponibilidade_usina", "disponibilidade_usina.csv"):
        key = ceg(r[8])
        if key and r[9] == data["times"][-1]:
            if number(r[10]) is None or number(r[11]) is None or number(r[11]) < 0:
                invalid.add(key)
            else:
                limits[key] += number(r[10])
    data["status"] = availability_status(data, {k:round(v,2) for k,v in limits.items() if k not in invalid})
    if limits:
        data["statusDates"]["ONS"] = data["times"][-1]
    groups = {ceg(r[11]):r[7].strip() for r in ons("usina_conjunto", "usina_conjunto.csv")
              if ceg(r[11]) and r[7].strip() and not r[13]}
    for category, name in (("wind", "restricao_coff_eolica_usi"), ("solar", "restricao_coff_fotovoltaica")):
        try:
            matches = constraints([r for r in data["rows"] if r[2] == category], groups,
                                  ons(name, name + ".csv"), ceg)
            for key, status in matches.items():
                data["status"].setdefault(key, status)
        except (IndexError, ValueError, KeyError, subprocess.CalledProcessError):
            print("No curtailment report for", category)
