# Terrain height near river gauges: a study with a negative result

A river email goes to any pin within 5 km of a gauge at flood stage, and ground in that circle can differ by tens of meters. We tested whether open elevation data could tell a subscriber "your point is about N m above the gauge site".

**Result: these comparisons do not support printing such a figure, so the app uses none of this.** At more than a quarter of the Brazilian gauges the method finds no usable reference. Where it does, the models can disagree by more than the margin we assumed. A coarse statement remains an open question.

Nothing here was compared with a survey. Each comparison is between two elevation models, or between a model and a mapped flood extent. A disagreement does not show which side is wrong.

## Method

Heights come from zoom 12 [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), 38 m per pixel at the equator. That zoom coarsens the finer sources used in the United States and the Arctic.

- **Pin:** median of the 3 by 3 pixels around the pin, which is stored rounded to 0.001°.
- **Gauge site:** the same median at every pixel, then the lowest value in a square reaching about 70 m each way from the gauge coordinates. This is ground or water surface in the model, not the gauge's zero.
- **Margin:** 5 m when the tiles around the gauge list only USGS 3DEP inputs, otherwise 10 m. It widens to half of the second highest minus the second lowest of the pin's nine pixels when that is larger. The 5 m and 10 m values were assumed, not derived.
- **No figure** when the gauge coordinates fall on a 0.01° or one-minute grid, when ground more than 5 m lower lies within 300 m, when the site spans over 20 m, or when the median raised the lowest value by more than 10 m.

## 1. The reference level against a second model

The gauge-site level was compared with the lowest of 25 samples, spaced 0.0003° in a 5 by 5 square, in a second model: USGS 3DEP 1/3 arc-second for the NOAA sample, Copernicus GLO-30 for the other two groups.

- **SGB:** every entry on the SACE map with a chart and a status color. The 281 entries hold 273 distinct positions.
- **NOAA:** a random sample of up to six gauges per state or territory other than `AK`, among those with a flood stage in feet. One, on the Canadian border, had no 3DEP value.
- **NOAA `AK`:** all such gauges whose state attribute is `AK`. The attribute is not geography: the group includes 17 tide gauges and some gauges in Canada.

| | SGB | NOAA sample | NOAA `AK` |
| --- | ---: | ---: | ---: |
| Gauges listed | 281 | 304 | 104 |
| Figure stated | 208 | 251 | 72 |
| No figure: lower ground within 300 m | 30 | 17 | 17 |
| No figure: site spans over 20 m | 21 | 34 | 15 |
| No figure: coarse coordinates | 19 | 1 | 0 |
| No figure: pit removed | 3 | 1 | 0 |
| Second model | GLO-30 | 3DEP | GLO-30 |
| Stated and compared | 208 | 250 | 72 |
| Difference in reference level, median | 4.1 m | 1.0 m | 5.4 m |
| 90th percentile | 8.9 m | 3.1 m | 15.7 m |
| Largest | 14.8 m | 5.5 m | 30.5 m |
| Beyond the margin | 11 | 4 | 26 |
| Beyond it without the 3 by 3 median | 5 | 2 | 26 |
| Tiles the higher of the two | 194 | 204 | 60 |

Counts and percentiles use the stored values as they are. Only the printed result is rounded, to 0.1 m.

- **Part of the difference comes from the method.** A lowest median tends to sit above a lowest single sample. Without the median, 5 SGB gauges exceed the margin instead of 11. The median is there because the tiles contain pits: it raises the lowest value by 18.9 m at Cuiabá-Beira Rio and by 36.0 m at Bandeirantes.
- **These are absolute levels.** An offset shared by the pin and the gauge cancels in "N m above the gauge". This table therefore tests the reference, not the final figure. Section 2 tests the figure.
- **`AK` may be mostly such an offset.** All 26 gauges beyond the margin are among the 50 whose tiles list ArcticDEM, where the median difference is +10.6 m. None of the other 22 exceeds it. [ArcticDEM](https://www.pgc.umn.edu/data/arcticdem/) heights are published relative to the WGS84 ellipsoid, while the tiles are [documented](https://github.com/tilezen/joerd/blob/master/docs/formats.md) as relative to the EGM96 geoid. We did not establish whether that explains it.
- **The NOAA sample is the closest match**, but 3DEP is also a source of those tiles, so the two sides are not independent.

## 2. Heights and the May 2024 floods in Rio Grande do Sul

Six SGB gauges were compared with published flood extents. SACE lists Muçum twice, 138 m apart, and both entries are shown. Positions are every 0.001° point within 5 km, outside GLO-30 water. The Copernicus EMS extents at Muçum, Encantado and Santa Tereza are limited to the area that service mapped. At the three marked * the whole circle is used, and anything outside the extent counts as dry.

**Does the figure hold between models?** Both models give a height above their own gauge site. The last column is the share of positions where the two differ by more than the pin's margin.

| Gauge | Positions | Would a figure be stated? | Gauge site, tiles and GLO-30 | Median difference | Beyond the margin |
| --- | ---: | --- | ---: | ---: | ---: |
| Muçum | 2,413 | No: lower ground within 300 m | 54.0 m, 38.0 m | 15.5 m | 83% |
| Muçum, second entry | 2,425 | Yes | 47.0 m, 38.0 m | 8.7 m | 33% |
| Encantado | 3,450 | Yes | 37.3 m, 29.5 m | 6.4 m | 16% |
| Santa Tereza | 862 | No: lower ground within 300 m | 66.0 m, 54.0 m | 10.9 m | 55% |
| Estrela * | 6,988 | Yes | 17.7 m, 14.0 m | 3.5 m | 3% |
| Cais Mauá C6 * | 5,442 | Yes | 0.6 m, 0.0 m | 1.6 m | 1% |
| São Leopoldo * | 7,222 | Yes | 2.0 m, 2.0 m | 1.6 m | 2% |

The refusal rules catch the two worst cases, but not reliably: at the second Muçum entry a figure would be stated, and it differs beyond the margin at 33% of positions. Encantado reaches 16%. Agreement is good at the other three. All of this is with a margin of 10 m or more.

**Does height separate flooded from dry ground?** The three middle columns give the share of flooded and dry pairs in which the flooded position is the lower one. 0.5 is chance. HAND is height above the nearest drainage, which can be a small stream and not the gauged river. The last column uses the tiles.

| Gauge | Flooded | Tiles | GLO-30 | HAND | Over 30 m above the gauge site, flooded and dry |
| --- | ---: | ---: | ---: | ---: | ---: |
| Muçum | 7% | 0.94 | 0.94 | 0.89 | 0.0%, 64.7% |
| Muçum, second entry | 7% | 0.94 | 0.94 | 0.89 | 0.0%, 68.2% |
| Encantado | 8% | 0.93 | 0.94 | 0.85 | 0.4%, 55.5% |
| Santa Tereza | 7% | 0.89 | 0.90 | 0.80 | 0.0%, 46.2% |
| Estrela * | 31% | 0.99 | 0.99 | 0.78 | 0.0%, 69.6% |
| Cais Mauá C6 * | 57% | 0.98 | 0.97 | 0.80 | 0.2%, 49.5% |
| São Leopoldo * | 44% | 0.97 | 0.95 | 0.76 | 0.0%, 48.3% |

Height above the gauge site orders these positions well, and better than HAND. Three cautions apply. Much of each circle is hillside, which any height measure sorts easily. The extents show what imagery recorded, not necessarily the peak. The Estrela score is partly circular: the database describes its valley outlines as an interpolated flood level minus terrain models.

## What the evidence supports

- **Not supported: a figure in meters.** No reference is usable at 73 of 281 SGB entries. Where one is, it differs from the second model by more than the margin at 11 of 208. The figure itself does so at 16% of positions around Encantado and 33% around the second Muçum entry. A reader could also take the number for a safety margin, which it is not.
- **Open: a coarse statement**, such as "well above the gauge site". In this event, at most 0.4% of flooded positions were over 30 m above the gauge site. The 30 m cut was chosen after the fact, on one extreme event in one state. Alerts fire at flood stage, and no ordinary flood was tested.
- **What would change the conclusion:** a method that stays within its margin against surveyed heights or surveyed gauge datums, including in steep valleys, forest and high latitudes. A bare-earth model would help if its licence allows reuse here. ANADEM, a vegetation-corrected model for Brazil published by ANA, is one candidate we did not test.
- **For anyone who tries again:** choose tiles from the public gauge position, never from the pin, so that a request does not reveal a subscriber's location.

## Reproduce

[terrain_eval.py](../scripts/terrain_eval.py) prints every value in the tables above. With [uv](https://docs.astral.sh/uv/), its pinned dependencies install themselves. It needs Python 3.12 or later.

```sh
# Section 1 from the stored measurements, no data requests
uv run scripts/terrain_eval.py /tmp/terrain table docs/terrain-gauges.csv
# Section 2, about 6 minutes and 280 MB on a first run
uv run scripts/terrain_eval.py /tmp/terrain floods
# Section 1 measured again with live gauge lists, about half an hour and 1 GB
uv run scripts/terrain_eval.py /tmp/terrain gauges
```

[terrain-gauges.csv](terrain-gauges.csv) holds one line per gauge, read on 2026-12-24. It is kept because the lists are live: a NOAA list read hours later had already changed, and with it the random sample. The Brazilian rows contain the measurements with row numbers only, pending clarification of the station list reuse terms. The table command reproduces the model comparisons offline. Use the live lists to measure Brazilian sites locally. For a fixed sample, supply a CSV containing only rows with coordinates.

| Column | Meaning |
| --- | --- |
| `group` | `SGB`, `NOAA` (the sample) or `NOAA-AK` |
| `name`, `lat`, `lng` | NOAA list values. Brazilian names and coordinates are omitted |
| `outcome` | `stated`, or the reason no figure is given |
| `tile_sources` | Inputs the tiles around the gauge list: `ned13` (3DEP 1/3 arc-second), `ned` and `ned_topobathy` (3DEP 1/9 arc-second), `pgdc_5m` (ArcticDEM), `srtm`, `gmted`, `etopo1`, `nrcan_cdem` (Canada). Being listed does not show which input supplied a pixel. |
| `tiles_m` | Gauge-site level in the tiles, in meters |
| `tiles_unfiltered_m` | The same without the 3 by 3 median |
| `second_m` | Lowest sample in the second model, in meters. Empty for coarse coordinates or no data. |

The CSV is derived from third-party data and is not covered by the project's Apache license. The terms and credits below apply to it. No reuse terms were established for the SGB list.

## Sources and terms

| Source | Used for | Terms |
| --- | --- | --- |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), version 1.1 of 2017 or earlier | Method | [Credit per input](https://github.com/tilezen/joerd/blob/master/docs/attribution.md), below. The [usage page](https://github.com/tilezen/joerd/blob/master/docs/use-service.md) says "The S3 tiles are meant for efficient networking with EC2 resources only", so the script reads them slowly and an app should not depend on them. |
| [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) and its water mask | Second model | Free of charge under the Copernicus DEM licence, with credit. |
| [ASF GLO-30 HAND](https://registry.opendata.aws/glo-30-hand/) | Height above drainage | CC0 1.0. |
| [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) 1/3 arc-second | Second model | Public domain. |
| [Copernicus EMS EMSR720](https://rapidmapping.emergency.copernicus.eu/EMSR720) | Extents at Muçum, Encantado and Santa Tereza | [About page](https://mapping.emergency.copernicus.eu/about/): "All data and results are freely available for public viewing and download (except for sensitive activations)." The [terms](https://mapping.emergency.copernicus.eu/terms-and-conditions/) allow reuse and adaptation and require naming the source. |
| [UFRGS flood database](https://doi.org/10.5281/zenodo.13227745), Possantti et al. 2024 | Extents at Estrela, Cais Mauá C6 and São Leopoldo | CC BY 4.0. |
| [SGB SACE](https://sace.sgb.gov.br/) | Gauge names and positions | No reuse terms established. |
| [NOAA gauges](https://mapservices.weather.noaa.gov/eventdriven/rest/services/water/riv_gauges/MapServer/0) | Gauge names and positions | [Public domain](https://www.weather.gov/disclaimer) unless noted otherwise. |

Credits: gauge lists from Serviço Geológico do Brasil (SACE) and the NOAA National Weather Service. Flood extents from the Copernicus Emergency Management Service, activation EMSR720, European Union, and from Possantti et al. 2024, UFRGS. 3DEP, SRTM and GMTED2010 data courtesy of the U.S. Geological Survey. ETOPO1, U.S. National Oceanic and Atmospheric Administration. ArcticDEM created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691 and 1542736. Contains information licensed under the Open Government Licence – Canada. Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
