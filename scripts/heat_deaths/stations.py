"""Highest temperature of each local day at every INMET automatic station, from one yearly file.

Usage: python stations.py DATA YEAR

Reads DATA/inmet/inmet-YEAR.zip (https://portal.inmet.gov.br/uploads/dadoshistoricos/YEAR.zip).
Writes the count of readings and the highest and lowest temperature by station, day and hour offset.
The files are in UTC. The last hours of 31 December belong to the local day, so each year is written with
its loose ends and the reader adds the parts of the same day together.
"""
import io
import re
import sys
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

data, year = Path(sys.argv[1]), int(sys.argv[2])
WEST = {"AC": 5, "AM": 4, "MT": 4, "MS": 4, "RO": 4, "RR": 4}


def number(text):
    """Some files have a letter where the position of the station should be."""
    try:
        return float(text.strip().replace(",", "."))
    except ValueError:
        return float("nan")


days, places = [], []
archive = zipfile.ZipFile(data / "inmet" / f"inmet-{year}.zip")
for name in archive.namelist():
    if not name.lower().endswith(".csv"):
        continue
    text = archive.read(name).decode("latin-1")
    lines = text.split("\n", 9)
    about = [line.split(";")[1].strip() for line in lines[:8]]
    state, station, code = about[1], about[2], about[3]
    header = lines[8].split(";")
    high = next(i for i, c in enumerate(header) if re.match(r"TEMPERATURA M.XIMA NA HORA", c))
    low = next(i for i, c in enumerate(header) if re.match(r"TEMPERATURA M.NIMA NA HORA", c))
    frame = pd.read_csv(io.StringIO(lines[9]), sep=";", header=None, usecols=[0, 1, high, low], dtype=str, keep_default_na=False)
    frame.columns = ["date", "hour", "high", "low"] if high < low else ["date", "hour", "low", "high"]
    stamp = pd.to_datetime(frame.date.str.replace("/", "-") + " " + frame.hour.str[:2], format="%Y-%m-%d %H")
    local = (stamp - pd.Timedelta(hours=WEST.get(state, 3))).dt.date
    value = frame[["high", "low"]].apply(lambda c: pd.to_numeric(c.str.replace(",", "."), errors="coerce"))
    value = value.where((value > -15) & (value < 50))
    found = value.assign(day=local).groupby("day").agg(readings=("high", "count"), high=("high", "max"), low=("low", "min")).reset_index()
    found.insert(0, "code", code)
    days.append(found[found.readings > 0])
    places.append((code, state, station, number(about[4]), number(about[5]), number(about[6])))
folder = data / "stations"
folder.mkdir(exist_ok=True)
pd.concat(days).to_parquet(folder / f"{year}.parquet", index=False)
pd.DataFrame(places, columns=["code", "state", "station", "lat", "lon", "height"]).to_csv(folder / f"{year}-places.csv", index=False)
print(year, len(places), "stations", sum(map(len, days)), "station days")
