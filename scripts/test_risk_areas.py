import unittest

from risk_areas import LAYERS, bater, encode, sao_paulo, simplify

SQUARE = [(-46.7, -23.5), (-46.69, -23.5), (-46.69, -23.49), (-46.7, -23.49), (-46.7, -23.5)]


def sector(number, grade, process="ESCORREGAMENTO/SOLAPAMENTO"):
    return dict(
        geometry=dict(type="Polygon", coordinates=[SQUARE]),
        properties=dict(
            cd_identificador=number,
            tx_grau_de_risco_geologico=grade,
            tx_tipo_processo_geologico=process,
            dt_vistoria="2026-08-05Z",
        ),
    )


def area(code, name):
    return dict(GEO_MUN=code, MUNICIPIO=name, GEO_BATER=code + "0001"), [SQUARE]


class RiskAreaChecks(unittest.TestCase):
    def test_closed_and_monitored_sectors_are_left_out(self):
        found = [sector(1, "r4"), sector(2, "AREA ENCERRADA"), sector(3, "AREA EM MONITORAMENTO")]
        rows, skipped = sao_paulo("g", LAYERS[0], found)
        self.assertEqual(skipped, 2)
        self.assertEqual(rows[0][:4], ["g1", 4, ["Deslizamento", "Solapamento de margem"], "2026-08-05"])

    def test_an_unknown_process_stops_the_build(self):
        with self.assertRaises(KeyError):
            sao_paulo("g", LAYERS[0], [sector(1, "R1", "NOVO")])

    def test_misspelled_names_do_not_create_a_gap(self):
        names = {"4209102": ["Joinville"], "2611606": ["Recife"], "3550308": ["São Paulo"], "3122900": ["Dona Eusébia"]}
        records = [area("4209102", "Joinvile"), area("2611606", "Recife"), area("3550308", "Sao Paulo"), area("3122900", "")]
        rows, cities, skipped = bater(records, {("SC", "joinville"), ("MG", "donaeusebia")}, names)
        self.assertEqual(cities, {"2611606": ["Recife", "PE"]})
        self.assertEqual((len(rows), skipped), (1, 0))

    def test_outlines_stay_closed_and_drop_only_points_within_the_tolerance(self):
        ring = [SQUARE[0], (-46.695, -23.50005), *SQUARE[1:]]
        self.assertEqual(simplify(ring), SQUARE)
        flat = encode(ring)
        self.assertEqual(flat[:4], [-4670000, -2350000, 1000, 0])
        self.assertEqual((sum(flat[::2]), sum(flat[1::2])), (-4670000, -2350000))


if __name__ == "__main__":
    unittest.main()
