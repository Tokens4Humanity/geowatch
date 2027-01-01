"""python -m unittest test_measured, in this folder. Invented readings of one station, no file of INMET."""
import tempfile
import unittest
from pathlib import Path

import pandas as pd

import measured


class Stations(unittest.TestCase):
    def test_a_day_has_its_highest_reading_and_a_day_half_read_has_none(self):
        days = pd.date_range("2010-12-30", "2011-01-01")
        with tempfile.TemporaryDirectory() as name:
            folder = Path(name) / "stations"
            folder.mkdir()
            place = pd.DataFrame([("A001", -10.0, -40.0)], columns=["code", "lat", "lon"])
            # 31 December is in the files of both years: 21 hours with the afternoon, and 3 of the night.
            years = {2010: [("A001", "2010-12-30", 6, 24.0, 22.0), ("A001", "2010-12-31", 21, 38.0, 25.0)],
                     2011: [("A001", "2010-12-31", 3, 27.0, 24.0), ("A001", "2011-01-01", 24, 36.0, 23.0)]}
            for year, rows in years.items():
                pd.DataFrame(rows, columns=["code", "day", "readings", "high", "low"]).to_parquet(folder / f"{year}.parquet")
                place.to_csv(folder / f"{year}-places.csv", index=False)
            made, _ = measured.stations(Path(name), days)
        high, low = made["high"].loc["A001"], made["low"].loc["A001"]
        self.assertTrue(pd.isna(high.iloc[0]))
        self.assertEqual([high.iloc[1], low.iloc[1]], [38.0, 24.0])
        self.assertEqual(high.iloc[2], 36.0)


if __name__ == "__main__":
    unittest.main()
