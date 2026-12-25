import importlib.util
import tempfile
import unittest
from pathlib import Path
from grid_detail import br_levels, br_routes
from transmission import build
from transmission_us import build as build_us


def station(name, lat, kv="500.0", state="MA"):
    return dict(nom_subestacao=name, id_estado=state, nom_agente_principal="X",
                val_latitude=str(lat), val_longitude="-45", val_niveltensao=kv)


def line(a, b, km, end="", start="2000-01-01"):
    return dict(nom_subestacao_de=a, id_estado_terminalde="MA", nom_subestacao_para=b,
                id_estado_terminalpara="MA", val_niveltensao_kv="500.0", val_comprimento=str(km),
                dat_desativacao=end, dat_entradaoperacao=start, nom_tipolinha="LINHA DE TRANSMISSÃO")


class GridChecks(unittest.TestCase):
    def test_unknown_length_does_not_remove_an_active_ons_connection(self):
        sites = [station("A", -5), station("B", -5.2)]
        data, skipped = build(sites, [line("A", "B", "")], "2026-01-01", "2026-01-02")
        self.assertEqual(skipped, 0)
        self.assertIsNone(data["lines"][0][4])

    def test_missing_status_is_distinct_from_inactive_or_unbuilt(self):
        def row(status):
            return dict(attributes=dict(STATUS=status, VOLTAGE=345, TYPE="AC", VOLT_CLASS="345",
                                        SUB_1="A", SUB_2="B", OWNER="X"),
                        geometry=dict(paths=[[[-104, 39], [-105, 40]]]))
        records = [row(s) for s in ("IN SERVICE", "NOT AVAILABLE", "PROPOSED", "INACTIVE", "UNDER CONST")]
        data = build_us(records, "2022-09-20", lambda pt: ("CO", "Example"))
        self.assertEqual(sorted(link[8] for link in data["lines"]), [0, 1])

    def test_merges_circuits_and_drops_impossible_or_inactive_lines(self):
        stations = [station("A", -5), station("B", -6), station("LOST", -25), station("LOW", -5, "138.0"),
                    station("A", -5, "230.0")]
        lines = [line("A", "B", 120), line("B", "A", 125), line("A", "LOST", 0.09),
                 line("A", "B", 120, end="2020-01-01"), line("A", "B", 120, start="2030-01-01"),
                 line("A", "ABROAD", 50)]
        data, skipped = build(stations, lines, "2026-01-01", "2026-01-02")
        self.assertEqual([s[0] for s in data["stations"]], ["A", "B"])
        self.assertEqual(data["stations"][0][5], [500, 230])
        self.assertEqual(data["lines"], [[0, 1, 500, 2, 125, 0]])
        self.assertEqual(skipped, 2)

    def test_regional_voltage_tags_keep_each_circuit_below_the_ons_registry(self):
        self.assertEqual(br_levels("138000"), [138])
        self.assertEqual(br_levels("88000"), [88])
        self.assertEqual(br_levels("69000;138000"), [138, 69])
        self.assertEqual(br_levels("138000; 13800"), [138])
        for tag in ("", "13800", "230000", "230000;138000", "500000;69000", "138kV", "138000;"):
            self.assertEqual(br_levels(tag), [], tag)

    @unittest.skipUnless(importlib.util.find_spec("osmium"), "needs pyosmium")
    def test_regional_importer_reads_lines_and_cables_but_not_unbuilt_ones(self):
        ways = {1: "power=line voltage=69000", 2: "power=cable voltage=69000",
                3: "power=line voltage=138000;69000", 4: "power=cable voltage=69000 construction=yes",
                5: "power=minor_line voltage=69000", 6: "power=cable voltage=230000"}
        body = "".join(f'<node id="{n}" version="1" lat="-3.{n}" lon="-60.1"/>' for n in (1, 2))
        for wid, tags in ways.items():
            pairs = (tag.split("=") for tag in tags.split())
            body += f'<way id="{wid}" version="1"><nd ref="1"/><nd ref="2"/>' + "".join(
                f'<tag k="{k}" v="{v}"/>' for k, v in pairs) + "</way>"
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "sample.osm"
            source.write_text(f'<osm version="0.6">{body}</osm>', encoding="utf-8")
            found = [(wid, kv, unknown) for wid, kv, unknown, _ in br_routes(str(source))]
        self.assertEqual(found, [(1, 69, 1), (2, 69, 1), (3, 138, 1), (3, 69, 1)])


if __name__ == "__main__":
    unittest.main()
