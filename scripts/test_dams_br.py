import unittest

from dams_br import FIELDS, check_total, parse


def dam(number=1, level=1, point=(-44.4, -20.1), **extra):
    return dict(
        geometry=dict(type="Point", coordinates=list(point)) if point else None,
        properties={
            **dict.fromkeys(FIELDS),
            "IDBarragem": number,
            "NMBarragem": f" Dam {number} ",
            "SGEstado": "MG",
            "NMMunicipio": "BARÃO DE COCAIS",
            "IDNivelEmergencial": level,
            **extra,
        },
    )


class DamChecks(unittest.TestCase):
    def test_the_most_severe_level_comes_first_with_readable_names(self):
        rows = parse(
            dict(features=[dam(1, 0), dam(2, 3), dam(3, 1)]),
            {"barão de cocais": "Barão de Cocais"},
        )
        self.assertEqual([r["level"] for r in rows], ["emergency3", "emergency1", "alert"])
        self.assertEqual((rows[0]["name"], rows[0]["city"]), ("Dam 2", "Barão de Cocais"))

    def test_an_incomplete_answer_stops_the_build(self):
        for body in (
            {},
            dict(error=dict(code=500)),
            dict(features=[]),
            dict(features=[dam()], exceededTransferLimit=True),
            dict(features=[dam()], properties=dict(exceededTransferLimit=True)),
            dict(features=[dam(level=4)]),
            dict(features=[dam(level=None)]),
            dict(features=[dam(point=None)]),
            dict(features=[dam(point=(0, 0))]),
            dict(features=[dam(NMBarragem=" ")]),
            dict(features=[dam(), dam()]),
        ):
            with self.assertRaises(ValueError):
                parse(body, {})

    def test_a_sharp_drop_stops_the_build(self):
        check_total([1] * 40, 75)
        check_total([1], 0)
        with self.assertRaises(ValueError):
            check_total([1] * 37, 75)

    def test_the_operator_is_never_requested(self):
        self.assertNotIn("NMMinerador", FIELDS)


if __name__ == "__main__":
    unittest.main()
