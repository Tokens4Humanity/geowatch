# Weather overlay evaluation

The basemap menu offers one weather overlay per country, off by default: radar for the United States and satellite clouds for Brazil. Brazil also has a [smoke and particles overlay](#smoke-and-particles-in-brazil). This page records what was checked on 23 and 24 December 2026. All requests used curl or a headless browser from one host in Brazil, without keys. Terms can change. Recheck them before scaling.

## Radar source

The United States overlay draws the NEXRAD N0Q base reflectivity mosaic of the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/docs/nexrad_mosaic/) (IEM).

| Point | Finding |
| --- | --- |
| Terms | Public domain by the provider's own statement, attribution appreciated ([disclaimer](https://mesonet.agron.iastate.edu/disclaimer.php)). Provided as-is. |
| Load | The [RIDGE page](https://mesonet.agron.iastate.edu/GIS/ridge.phtml) asks not to use the service in applications with thousands of simultaneous users. |
| Latency | −1.0 to 3.2 minutes, median 0.9, in eight samples seven minutes apart from 21:35 to 22:25 UTC. The mosaic is labeled up to a minute ahead of the clock. Frames every 5 minutes. |
| Coverage | The contiguous states, Alaska, Hawaii and Puerto Rico, each from its own mosaic. See below. |
| Detail | Cells of 0.005° for the contiguous states and Hawaii, 0.01° for Alaska and Puerto Rico. |

The provider's words, matched against its pages on 24 December 2026:

> The materials found on this website are in the public domain and may be used freely by anyone for any lawful purpose.

> Attributing the Iowa Environmental Mesonet of Iowa State University would be appreciated.

> Please do not use these services in applications that have thousands of simultaneous users!

> Errors can and do occur during the automated generation of these images, please use them with care.

The tile layer `ridge::USCOMP-N0Q-YYYYMMDDHHMM` serves more than its name suggests. The provider's [map file](https://github.com/akrherz/iem/blob/main/data/wms/nexrad/ridge.map) draws the US, Alaska, Hawaii, Guam and Puerto Rico mosaics of the same minute in one group. On 24 December 2026 one tile each over Alaska, Hawaii and Puerto Rico was byte for byte that of the separate `AKCOMP`, `HICOMP` and `PRCOMP` layers. A world file gives the center of the top-left cell, so each box starts half a cell north and west of it and spans the image's width and height in cells:

| Mosaic | South to north | West to east |
| --- | --- | --- |
| Contiguous states | 23.0025° to 50.0025°N | 126.0025° to 65.0025°W |
| Alaska | 53.215° to 68.715°N | 170.505° to 130.505°W |
| Hawaii | 15.4425° to 24.4425°N | 162.4025° to 152.4025°W |
| Puerto Rico | 13.105° to 23.105°N | 71.075° to 61.075°W |

The app requests only tiles that touch these four boxes. The layer also serves Guam, which the app leaves out. The frame time comes from the index of the contiguous mosaic. The smaller mosaics have few radars, so one that is down leaves a large blank area: at 09:40 UTC that day their indexes listed 7 of 8, 4 of 5 and 1 of 4.

Brazil has clouds instead of radar, because no source was found whose terms clearly allow a public map.

## Cloud source

The Brazil overlay draws the clean infrared band (band 13, 10.3 µm) of the GOES-East satellite, colored and served by [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/). GOES is a NOAA mission. NASA's page, read on 24 December 2026, asks clients that use GIBS to show this acknowledgment, which the app shows under Sources for Brazil:

> We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).

| Point | Finding |
| --- | --- |
| Terms | Open data with the acknowledgment above. The tile host has no robots.txt. |
| Units and time | Cloud-top or ground temperature in °C, as colors. Frame times are UTC; the label shows them in Brasília time. |
| Latency | 21.1 to 35.6 minutes, median 27.5, sampled like the radar's. Frames every 10 minutes. NASA's [layer description](https://github.com/nasa-gibs/worldview/blob/main/config/default/common/config/metadata/layers/goes/GOES-East_ABI_Band13_Clean_Infrared.md) says about 40. |
| Detail | 2 km. The finest tiles, level 6, have 2.4 km pixels at the equator. |

Three other GIBS layers were not used. GeoColor was 44 to 57 minutes old, and its night side shows city lights that do not change in a power outage. GOES-West does not see Brazil well. The IMERG rain estimate was more than 5 hours old.

The overlay follows the radar's rules below, with these differences:

- **Area:** 60°S to 30°N and 110° to 15°W, which holds South America and lies well inside the disk the satellite sees. The picture is cut at that box.
- **Zoom:** the overlay stops at zoom 7.5, about the scale of one state. Up to there the finest tiles are enough, and one of their pixels covers at most 2.8 screen pixels. Closer in, the picture would suggest a position it does not have. The satellite looks at Brazil from an angle, so by geometry a cloud top 12 km high near 30°S 50°W appears about 12 km from the ground below it, or 11 screen pixels at zoom 7. NASA's layer description mentions no correction for this.
- **Index:** a WMTS DescribeDomains request for the last 12 hours, about 0.8 KB on the wire, every 15 minutes.
- **Incomplete frames:** GIBS lists a frame before every server has all of its tiles. On 24 December 2026, between 04:02 and 04:26 UTC, all four new frames sampled answered 404 for some or all of nine tiles when first asked, and each was complete within six minutes. When a frame fails, the page tries up to three older ones, never past the frame on screen.
- **Size:** in one run on 24 December 2026, 12:59 to 13:00 UTC, a first view took 9 tiles and 648 KB at 1440×900 and 4 tiles and 369 KB at 390×844. An incomplete newer frame is downloaded on top of that; the same day at 04:23 UTC that was 385 KB. One zoom step took 12 tiles and 734 KB, or 4 tiles and 327 KB. GIBS sends tiles `no-store`, so every zoom step downloads its tiles again and failed frames need no counter. Tiles are requested one level coarser and shown at 512 px, about a third of the bytes of the finer level.
- **Opacity:** 60% over satellite and 45% over Streets, where the place names are part of the basemap under the clouds.
- **Delayed:** after 90 minutes. The newest frame was 21 to 36 minutes old when asked for, three frames back add 30 and the next check 15, so it can reach about 80 minutes with no lasting fault.

## Smoke and particles in Brazil

A separate Brazil overlay, also off by default, draws aerosol optical depth: how much smoke, dust and pollution hangs in the whole column of air. The code is [smoke.js](../src/smoke.js). It was checked on 25 December 2026.

| Point | Finding |
| --- | --- |
| Source | GIBS layers `VIIRS_NOAA20_AOD_Deep_Blue_Land_Ocean` and `VIIRS_NOAA21_AOD_Deep_Blue_Land_Ocean`, with the acknowledgment above |
| Time | One picture per satellite and day, from passes in the early afternoon. The page shows whole UTC days. Until 22:00 UTC it opens on the previous day. That hour is an estimate, not a measured latency. |
| Colors | The provider's scale. Orange starts near 0.3 and dark red near 0.65. |
| Size | A first view at 1440×900 took 18 tiles and 277 KB |

**Why two satellites.** They pass at different times and angles, so one fills some gaps of the other. From August to October 2024, a grid of points over most of Brazil had data on 41% of point-days with NOAA-20 alone and 47% with both. Where both have data, NOAA-20 is drawn on top.

**Compared with stations.** Daily PM2.5 means from the [MonitorAr yearly file](https://dados.mma.gov.br/dataset/5be05b46-3bda-4f6e-9bf2-810e716fff33) (Ministry of the Environment, CC BY) were compared with the median picture value within about 13 km, from August to October 2024:

| Measured PM2.5 | Station-days | With satellite data | Of those, at 0.3 or more |
| --- | --- | --- | --- |
| Up to 15 µg/m³ | 1,967 | 957 | 193 (20%) |
| Above 15, up to 50 | 1,596 | 1,249 | 563 (45%) |
| Above 50 | 92 | 89 | 65 (73%) |

The link is real but loose, which is why the label says that the overlay does not measure the air people breathe. About 60% of the station-days are from Minas Gerais. Five station-days with a mean of exactly zero are left out of the table. The file had no PM2.5 concentrations for São Paulo in those months, and only 12 station-days from the Amazon, from two stations in Pará.

**Compared with a forecast.** The CAMS global PM2.5 forecast served by Open-Meteo was checked on the 2,261 station-days that had a measurement, a forecast value and a satellite value:

| | Satellite | CAMS |
| --- | --- | --- |
| Correlation with measured PM2.5 | 0.33 | 0.61 |
| Days above 50 µg/m³ found, when 20% of the days up to 15 µg/m³ are flagged too | 65 of 89 | 85 of 89 |

CAMS follows the air near the ground better. Its values are far too low, though: on 92 station-days above 50 µg/m³ it exceeded 50 on 4, so it cannot be shown as a concentration without a correction. These are archived values, and a forecast for a later day can be worse. This overlay is an observation of where smoke is.

**A corrected forecast was tested and is not recommended.** The test used 48,202 station-days from 11 states, August 2022 to December 2025, with 2025 kept for the final check. Outside Minas Gerais in 2025, national corrections found none of the 32 station-days above 50 µg/m³, some of which look like sensor faults. Days flagged as worse than usual for the place were in the station's worst quarter 50% of the time, against 48% when picking days by the station's monthly average. It did better in the smoke season of 2024. The satellite was not part of this longer test.

**Limits**

- No color means no data, usually because of cloud. It does not mean clean air. The label gives the share of the view that has data.
- Smoke can pass high above a place and leave the ground clear, or stay below the cloud and not be seen.
- Dust and pollution have the same colors as smoke.
- It is one moment of the day. Smoke can arrive after the pass.
- The newest day can still be filling in. The provider sends an empty tile for areas not processed yet, so the page reads that day again every 45 minutes until 06:00 UTC. After a failure it waits 1, 2, 4 and 8 minutes and then 15, and keeps the picture on screen.
- The measurement covers about 6 km at best and more at the edge of the pass. The tiles have finer pixels than that.
- With the clouds switched on too, their colors cover the smoke.
- The picture stops at zoom 7.5, like the clouds, and the buttons go back six days from the newest one.

## What the browser requests

Nothing is requested while the overlay is off. Switching it on loads /weather.js, one frame index and the tiles of the current view, straight from the provider. No Worker route, D1 row or queue job is involved. Index and tiles are requested without cookies or a referrer.

| Step | Request |
| --- | --- |
| Index | `data/gis/images/4326/USCOMP/n0q_0.json`, about 0.6 KB on the wire with headers, every 5 minutes while the tab is visible |
| Tiles | `ridge::USCOMP-N0Q-YYYYMMDDHHMM` on the `/c/` path the provider recommends for time-stamped names, cacheable for 14 days by its headers, up to zoom level 11 |
| First view, 1440×900 | 31 tiles, 322 KB |
| First view, 390×844 | 5 tiles, 29 KB |

The sizes are from one run in headless Chromium on 24 December 2026, 09:45 to 09:47 UTC, counted on the wire with headers. More echo means larger tiles.

A new frame loads out of sight and replaces the previous one only when every tile of the view has arrived. A frame fails if a tile fails, or if 30 seconds pass without another tile. When the first frame fails and nothing is on screen yet, the frame 5 minutes older is tried once, and it is shown even if some of its tiles are missing.

After a failure of the index, of a frame or of a tile in view, the page starts again from the index after 1, 2, 4 and 8 minutes and then every 15 minutes, until a frame loads completely. Switching the overlay off and on does not shorten that wait. Requests that stall for 30 seconds are cancelled, so that they do not hold the browser's connections to the provider. IEM answers a tile it cannot serve with a 503 that browsers may cache for 14 days, so a frame with failed tiles is loaded again with a counter in the tile URLs, which the provider ignores.

The page stops reading an index longer than 20,000 characters and accepts only an exact, existing UTC timestamp. The request times out after 8 seconds. An index older than the frame on screen is ignored.

From zoom 11.5 on, the overlay is not drawn and nothing is requested, not even the index. One 0.005° cell covers about 7 screen pixels at zoom 11 and would cover 466 at zoom 17, which suggests a precision the radar does not have. Up to that zoom each tile is requested at the map's own zoom level and is never enlarged more than 1.42 times, so the picture has no gaps at the edge of the view.

## What the label says

The label is computed from what is on the map at that moment: on every movement, whenever a tile arrives or fails, and once a second.

| On the map | Label |
| --- | --- |
| At least one radar tile drawn over a part of the mosaics that is in view | "Radar", the time of that frame and its age |
| Some of those tiles failed or stalled for 30 seconds | The same, and "incomplete" |
| None of the four boxes in view | "no radar shown here", no time, even if a tile reaches past the edge into the view |
| Zoomed in past the limit | "zoom out to see radar", no time |
| Mosaics in view, no such tile drawn | "loading…", no time, then "unavailable" once every tile has failed or 30 seconds after the last movement. While the first frame or its fallback is still being fetched it stays "loading…". |

A frame older than 20 minutes is marked "delayed". The newest frame was up to 3 minutes old when asked for, one frame back adds 5 and waiting for the next check another 5, so it can reach 13 minutes with no lasting fault.

Age is computed from the device clock. If the frame is more than 10 minutes ahead of that clock, the label shows its time without an age and asks to check the device clock. A fast clock cannot be told apart from a late frame.

Tiles overlap by about one screen pixel to hide the seams. The label's boxes and the picture agree to within one screen pixel: positions round to whole pixels, an error of at most half a pixel, and the provider draws each tile in whole tile pixels, an error of at most half of one, or 0.71 screen pixels at the largest enlargement.

## Reading the overlay

Radar reflectivity is measured aloft. An echo is not rain at an address, and light echoes can evaporate before reaching the ground. The mosaic has no "no data" value, so blank areas can be beam blockage or lie outside radar range.

The infrared band shows the temperature of the cloud top or, where the sky is clear, of the ground. It is useful for seeing where large storm systems are at the scale of a state. It cannot say where it is raining. The color scale starts at −19 °C, so rain from low, warm clouds has no color at all, and such rain can be heavy. Thin high cloud is colored and may drop nothing. Cold ground can look like cloud. Gray and black patches inside the reddest areas are the coldest tops, below −70 °C. A storm can also form or fade within the age of the picture. The label therefore always says that no color does not mean no rain or no risk.

The overlays never feed alerts, emails or the marker layers.
