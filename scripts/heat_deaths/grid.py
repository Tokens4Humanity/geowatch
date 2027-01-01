"""Hourly temperature and humidity at the main city of each of the 510 regions, from gridded models.

Usage: python grid.py DATA MODEL FILE [FILE ...]
       python grid.py DATA era5 year_2012 chunk_904
       python grid.py DATA icon chunk_1900

Reads only the needed bytes of the files that Open-Meteo keeps in a public AWS bucket, without an account:
s3://openmeteo/data/. ERA5-Land is from Copernicus (ECMWF) and ICON Global from the German weather service.
Both come under CC BY 4.0. The city of each region is the one where the live heat map reads its forecast.
Each point is the nearest cell with land. Each file becomes one array of [2, 510, hours], hours in UTC:
temperature, then dew point (ERA5-Land) or relative humidity (ICON), in twentieths of a unit.
"""
import asyncio
import json
import math
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import s3fs
from omfiles import OmFileReaderAsync

SRC = Path(__file__).resolve().parent.parent.parent / "src"
EMPTY, AT_ONCE = -32768, 48
# Folder, variables, cells in each degree, hours in each chunk file, file that tells land from sea.
MODELS = {"era5": ("copernicus_era5_land", ("temperature_2m", "dew_point_2m"), 10, 504),
          "icon": ("dwd_icon", ("temperature_2m", "relative_humidity_2m"), 8, 253)}


def main_cities():
    """Region, name, main city, clock, latitude and longitude, in the order of the live map."""
    cities = json.loads((SRC / "cities.json").read_text())
    regions = json.loads((SRC / "heat-br.json").read_text())["regions"]
    return [(r[0], r[1], r[2], r[3], *cities[r[2]][1:3]) for r in regions]


def first_hour(name, model="era5"):
    kind, number = name.split("_")
    if kind == "year":
        return int(datetime(int(number), 1, 1, tzinfo=timezone.utc).timestamp()) // 3600
    return int(number) * MODELS[model][3]


async def read(source, model, i, j, hours=None):
    """One cell. ICON keeps latitude and longitude in one axis."""
    at = (slice(i, i + 1), slice(j, j + 1)) if model == "era5" else (slice(i * 2879 + j, i * 2879 + j + 1),)
    for attempt in range(7):
        try:
            line = await source.read_array((*at, slice(0, hours or source.shape[-1])))
            return np.asarray(line).reshape(-1)
        except (OSError, RuntimeError):
            await asyncio.sleep(2 ** attempt)
    raise OSError("the bucket did not answer")


async def nearest(source, gate, place, per):
    """ERA5-Land has no value at sea, so the nearest cell with a value is land."""
    lat, lon = place[4:]
    a, b, reach = round((lat + 90) * per), round((lon + 180) * per), 4
    box = np.asarray(await source.read_array((slice(a - reach, a + reach + 1), slice(b - reach, b + reach + 1), slice(0, 1))))[:, :, 0]
    near = [(math.hypot((i / per - 90 - lat), (j / per - 180 - lon) * math.cos(math.radians(lat))) * 111.2, i, j)
            for i in range(a - reach, a + reach + 1) for j in range(b - reach, b + reach + 1)
            if np.isfinite(box[i - a + reach, j - b + reach])]
    return [place[0], *(lambda d, i, j: (i, j, round(d, 1)))(*min(near))] if near else [place[0], None, None, None]


async def main(data, model, names):
    source_folder, variables, per, _ = MODELS[model]
    folder = data / f"grid-{model}"
    folder.mkdir(exist_ok=True)
    store = s3fs.S3FileSystem(anon=True, asynchronous=True, config_kwargs={"max_pool_connections": AT_ONCE * 2})
    session = await store.set_session()
    reader = lambda variable, name: OmFileReaderAsync.from_fsspec(store, f"openmeteo/data/{source_folder}/{variable}/{name}.om")
    gate, places, where = asyncio.Semaphore(AT_ONCE), main_cities(), folder / "cells.json"

    async def gated(work):
        async with gate:
            return await work

    if not where.exists():
        if model == "era5":
            source = await reader(variables[0], "chunk_950")
            found = await asyncio.gather(*[gated(nearest(source, gate, p, per)) for p in places])
        else:
            found = [[p[0], round((p[4] + 90) * per), round((p[5] + 180) * per), 0] for p in places]
        where.write_text(json.dumps(found))
    points = [(k, i, j) for k, (_, i, j, _) in enumerate(json.loads(where.read_text())) if i is not None]
    for name in names:
        out = folder / f"{name}.npy"
        if out.exists():
            continue
        start, parts = time.time(), []
        for variable in variables:
            source = await reader(variable, name)
            lines = await asyncio.gather(*[gated(read(source, model, i, j)) for _, i, j in points])
            values = np.full((len(places), source.shape[-1]), EMPTY, np.int16)
            for (k, _, _), line in zip(points, lines):
                values[k] = np.where(np.isfinite(line), np.round(np.nan_to_num(line) * 20), EMPTY)
            parts.append(values)
        whole = np.stack(parts)
        np.save(folder / f"{name}.part.npy", whole)
        (folder / f"{name}.part.npy").rename(out)
        print(name, whole.shape, "empty", int((whole == EMPTY).sum()), f"{time.time() - start:.0f} s", flush=True)
    await session.close()


if __name__ == "__main__":
    asyncio.run(main(Path(sys.argv[1]), sys.argv[2], sys.argv[3:]))
