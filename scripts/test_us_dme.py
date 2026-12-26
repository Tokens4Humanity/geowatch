import unittest

from us_dme import check_change, parse

INDEX = {f"{n:05}": ["", f"County {n}"] for n in range(1, 101)}


def answer(**changes):
    counts = {str(n): 50 + n for n in range(1, 101)}
    counts.update({k.strip("c"): v for k, v in changes.items()})
    return [
        dict(attributes=dict(FIPS_Code=code, Power_Dependent_Devices_DME=n))
        for code, n in counts.items()
    ]


class EquipmentChecks(unittest.TestCase):
    def test_codes_are_padded_and_other_areas_left_out(self):
        rows = parse(answer(c72001=900, c5=None, c6=0, c7=11), INDEX)
        self.assertEqual((rows["00001"], rows["00006"], rows["00007"]), (51, 0, 11))
        self.assertNotIn("72001", rows)
        self.assertNotIn("00005", rows)

    def test_an_answer_that_looks_wrong_stops_the_build(self):
        for features in (
            [],
            answer()[:94],
            answer() + answer()[:1],
            answer(c1=-1),
            answer(c1=10),
            answer(c1=12.5),
            answer(c1="60"),
        ):
            with self.assertRaises(ValueError):
                parse(features, INDEX)

    def test_a_large_change_or_a_lost_county_stops_the_build(self):
        before = parse(answer(), INDEX)
        check_change(before, {})
        check_change({**before, "00001": before["00001"] + 30}, before)
        for rows in (
            {},
            dict.fromkeys(before, 0),
            dict.fromkeys(before, 11),
            {code: n * 10 for code, n in before.items()},
            {code: n for code, n in before.items() if code != "00009"},
            {**before, "00009": 0},
            {**before, "00009": before["00009"] * 100},
        ):
            with self.assertRaises(ValueError):
                check_change(rows, before)
        large = {**before, "00009": 900}
        for n in (11, 449, 1801):
            with self.assertRaises(ValueError):
                check_change({**large, "00009": n}, large)
        check_change({**large, "00009": 1000}, large)

    def test_renamed_counties_keep_their_count(self):
        index = {**INDEX, "46102": ["", "Oglala Lakota County, SD"]}
        self.assertEqual(parse(answer(c46113=91), index)["46102"], 91)

    def test_a_row_without_a_code_is_ignored(self):
        extra = [dict(attributes=dict(FIPS_Code=None, Power_Dependent_Devices_DME=40))]
        self.assertEqual(len(parse(answer() + extra, INDEX)), 100)


if __name__ == "__main__":
    unittest.main()
