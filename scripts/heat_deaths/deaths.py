"""Count deaths by municipality and day from the yearly SIM files. Nothing else leaves them.

Usage: python deaths.py DATA YEAR [--places 330455,500270 | --all]

Reads DATA/sim/sim-YEAR.zip, from the Ministry of Health:
https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br/SIM/csv/Mortalidade_Geral_YEAR_csv.zip
Writes one row for each municipality of residence and date of death, with all deaths, people aged
65 or more and deaths at home. The rows stay on the computer that ran this and are not published.
Before the rule was public, only --places with the capitals already published in discussion 18 was used.
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

import duckdb

parser = argparse.ArgumentParser()
parser.add_argument("data", type=Path)
parser.add_argument("year", type=int)
group = parser.add_mutually_exclusive_group(required=True)
group.add_argument("--places")
group.add_argument("--all", action="store_true")
args = parser.parse_args()

source = args.data / "sim" / f"sim-{args.year}.zip"
folder = args.data / ("deaths-all" if args.all else "deaths-known")
folder.mkdir(exist_ok=True)
places = [] if args.all else args.places.split(",")
assert all(len(p) == 6 and p.isdigit() for p in places)
keep = "true" if args.all else "left(CODMUNRES, 6) in (%s)" % ",".join(f"'{p}'" for p in places)

# The file goes through a pipe, so the 300 MB of each year are never written unpacked.
unpack = subprocess.Popen(["unzip", "-p", str(source)], stdout=subprocess.PIPE)
con = duckdb.connect()
con.execute("set threads=2")
con.execute(f"""
    create table kept as
    select left(CODMUNRES, 6) as place, lpad(DTOBITO, 8, '0') as stamp, TIPOBITO as kind,
           left(IDADE, 1) = '5' or (left(IDADE, 1) = '4' and try_cast(substr(IDADE, 2) as int) >= 65) as old,
           LOCOCOR = '3' as home
    from read_csv('/dev/fd/{unpack.stdout.fileno()}', delim=';', quote='"', header=true, all_varchar=true,
                  encoding='latin-1', strict_mode=false, null_padding=true, parallel=false)
    where {keep}""")
assert unpack.wait() == 0, "the archive did not unpack"
rows, other_year, no_day, fetal = con.execute(f"""
    select count(*), count(*) filter (right(stamp, 4) <> '{args.year}'),
           count(*) filter (try_strptime(stamp, '%d%m%Y') is null), count(*) filter (kind = '1') from kept""").fetchone()
assert fetal == 0, "fetal deaths are not expected in this file"
out = folder / f"{args.year}.parquet"
con.execute(f"""
    copy (select place, try_strptime(stamp, '%d%m%Y')::date as day, count(*)::int as n,
                 (count(*) filter (old))::int as old, (count(*) filter (home))::int as home
          from kept where try_strptime(stamp, '%d%m%Y') is not null group by all order by all)
    to '{out}' (format parquet)""")
print(json.dumps({"year": args.year, "deaths": rows, "date of another year": other_year, "no date": no_day}))
sys.exit(0)
