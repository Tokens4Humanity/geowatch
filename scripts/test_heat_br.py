import copy
import json
import tempfile
import unittest
from collections import Counter
from contextlib import redirect_stdout
from datetime import datetime
from io import StringIO
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

import heat_br
from heat_br import PEOPLE, PLACES, SHAPES, SRC, build
from transmission_us import decode

# Each time zone of Brazil in the IANA database is named after a city that keeps it.
ZONES = {
    "Noronha": "2605459",
    "Belem": "1501402",
    "Fortaleza": "2304400",
    "Recife": "2611606",
    "Araguaina": "1702109",
    "Maceio": "2704302",
    "Bahia": "2927408",
    "Sao_Paulo": "3550308",
    "Campo_Grande": "5002704",
    "Cuiaba": "5103403",
    "Santarem": "1506807",
    "Porto_Velho": "1100205",
    "Boa_Vista": "1400100",
    "Manaus": "1302603",
    "Eirunepe": "1301407",
    "Rio_Branco": "1200401",
}
# The municipalities of Amazonas on the time of Acre, from the note of 23 November 2026 in the IANA database.
# It quotes the electoral court of the state.
WEST = {
    "Amaturá", "Atalaia do Norte", "Benjamin Constant", "Eirunepé", "Envira", "Guajará",
    "Ipixuna", "Itamarati", "Jutaí", "São Paulo de Olivença", "Tabatinga",
}


def whole(line):
    return [(round(a * 10000), round(b * 10000)) for a, b in decode(line)]


def inside(rings, y, x):
    hit = False
    for ring in rings:
        for (a, b), (c, d) in zip(ring, ring[1:] + ring[:1]):
            if (a > y) != (c > y) and x < (d - b) * (y - a) / (c - a) + b:
                hit = not hit
    return hit


class BundledFile(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cities = json.loads((SRC / "cities.json").read_text(encoding="utf-8"))
        cls.data = json.loads((SRC / "heat-br.json").read_text(encoding="utf-8"))
        cls.towns, cls.clock = {}, {}
        for code, _, _, clock, _, members in cls.data["regions"]:
            for town, people in whole(members):
                town = code[:2] + str(town).zfill(5)
                assert town not in cls.towns, town
                cls.towns[town] = people
                cls.clock[town] = cls.data["clocks"].get(town, clock)

    def test_every_municipality_is_in_one_region_with_its_largest_city(self):
        self.assertEqual(len(self.data["regions"]), 510)
        self.assertEqual(self.towns.keys(), self.cities.keys())
        # The whole country, as IBGE estimates it for 1 July 2026.
        self.assertEqual((self.data["population"], sum(self.towns.values())), (2026, 214211951))
        for code, name, city, _, _, members in self.data["regions"]:
            largest = max(people for _, people in whole(members))
            self.assertEqual(self.towns[city], largest, name)

    def test_the_forecast_point_of_a_region_is_on_its_own_outline(self):
        # A wrong pair of coordinates would give a region the weather of another place.
        grid = self.data["grid"]
        for _, name, city, _, rings, _ in self.data["regions"]:
            _, lat, lng, _ = self.cities[city]
            rings = [[(y / grid, x / grid) for y, x in whole(ring)] for ring in rings]
            near = [(lat + a, lng + b) for a in (-0.02, 0, 0.02) for b in (-0.02, 0, 0.02)]
            self.assertTrue(any(inside(rings, *point) for point in near), name)

    def test_clocks_follow_the_time_kept_in_each_municipality(self):
        noon = datetime(2026, 12, 31, 12)
        for zone, town in ZONES.items():
            hours = ZoneInfo("America/" + zone).utcoffset(noon).total_seconds() / 3600
            self.assertEqual(self.clock[town], hours, zone)
        west = {self.cities[town][0] for town, hours in self.clock.items() if (town[:2], hours) == ("13", -5)}
        self.assertEqual(west, WEST)
        behind = Counter((town[:2], hours) for town, hours in self.clock.items() if hours != -3)
        # All of Acre and 11 municipalities of Amazonas at UTC-5. The rest of Amazonas, Rondônia, Roraima,
        # Mato Grosso do Sul and Mato Grosso at UTC-4. One island at UTC-2.
        self.assertEqual(
            behind,
            {("12", -5): 22, ("13", -5): 11, ("13", -4): 51, ("11", -4): 52, ("14", -4): 15,
             ("50", -4): 79, ("51", -4): 142, ("26", -2): 1},
        )


class IncompleteAnswer(unittest.TestCase):
    def test_a_missing_piece_stops_the_build_and_keeps_the_file(self):
        square = [[[-50, -10], [-49, -10], [-49, -9], [-50, -9], [-50, -10]]]
        good = {
            PLACES: [
                {"municipio-id": 1200001, "regiao-imediata-id": 120001, "regiao-imediata-nome": "A"},
                {"municipio-id": 1200002, "regiao-imediata-id": 120001, "regiao-imediata-nome": "A"},
            ],
            SHAPES: {"features": [{"properties": {"codarea": "120001"},
                                   "geometry": {"type": "Polygon", "coordinates": square}}]},
            PEOPLE: [{"resultados": [{"series": [
                {"localidade": {"id": "1200001"}, "serie": {"2026": "10"}},
                {"localidade": {"id": "1200002"}, "serie": {"2026": "20"}},
            ]}]}],
        }

        def broken(url, change):
            answers = copy.deepcopy(good)
            change(answers[url])
            return answers

        def run(answers):
            (src / "heat-br.json").write_text("previous", encoding="utf-8")
            with patch.object(heat_br, "SRC", src), patch.object(heat_br, "REGIONS", 1), \
                    patch.object(heat_br, "read", answers.get), redirect_stdout(StringIO()):
                build()

        with tempfile.TemporaryDirectory() as folder:
            src = Path(folder)
            (src / "cities.json").write_text('{"1200001":["B",-9.5,-49.5,0],"1200002":["C",-9.6,-49.6,0]}')
            run(good)
            row = json.loads((src / "heat-br.json").read_text(encoding="utf-8"))["regions"][0]
            self.assertEqual((row[:4], whole(row[5])), (["120001", "A", "1200002", -5], [(1, 10), (2, 20)]))
            for answers in (
                broken(PLACES, lambda rows: rows.pop()),
                broken(SHAPES, lambda shapes: shapes["features"].pop()),
                broken(SHAPES, lambda shapes: shapes["features"][0]["geometry"].update(coordinates=[])),
                broken(PEOPLE, lambda people: people[0]["resultados"][0]["series"].pop()),
                broken(PEOPLE, lambda people: people[0]["resultados"][0]["series"][0]["serie"].update({"2026": "..."})),
            ):
                with self.assertRaises(ValueError):
                    run(answers)
                self.assertEqual((src / "heat-br.json").read_text(encoding="utf-8"), "previous")


if __name__ == "__main__":
    unittest.main()
