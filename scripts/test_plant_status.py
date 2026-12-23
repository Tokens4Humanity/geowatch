import json
import unittest
from unittest.mock import Mock
from plant_status import availability_status, constraints, nuclear_status


class StatusChecks(unittest.TestCase):
    def test_idle_active_and_conflicting(self):
        def status(available, output):
            d = dict(times=["2026-01-01 03:00:00"], history={"k":[output]},
                     rows=[["k"] + [None]*10 + [available]])
            return availability_status(d, {"k":100}).get("k", {}).get("kind")
        self.assertIsNone(status(100, 0))
        self.assertIsNone(status(None, 0))
        self.assertIsNone(status(81, 5))
        self.assertEqual(status(80, 5), "reduced")
        self.assertEqual(status(0, 0), "offline")
        self.assertEqual(status(0, 25), "conflict")
        self.assertEqual(status(0, None), "unverified")

    def test_latest_interval_and_group(self):
        def record(at, minutes):
            r = [""]*25
            r[4], r[5], r[7], r[13], r[24] = "Group", "grp", at, "SIS", minutes
            return r
        rows, groups = [["p"]], {"p":"grp"}
        a, b = record("09:00","30"), record("09:30","0")
        self.assertFalse(constraints(rows,groups,[a,b],lambda _:None))
        self.assertEqual(constraints(rows,groups,[a],lambda _:None)["p"]["group"],"Group")

    def test_nuclear_mixed_site_never_marks_whole_site_offline(self):
        records = [dict(period="2026-12-10", capacity="300", outage="300", facility=str(i))
                   for i in [1,2]]
        fetch = Mock()
        fetch.return_value.read_bytes.return_value = json.dumps({"response":{"data":records}})
        reports, _ = nuclear_status(fetch,[["1","A","nuclear"],["2","B","thermal"]])
        self.assertEqual(reports["1"]["kind"], "offline")
        self.assertEqual(reports["2"]["kind"], "reduced")
        self.assertTrue(reports["2"]["mixed"])


if __name__ == "__main__":
    unittest.main()
