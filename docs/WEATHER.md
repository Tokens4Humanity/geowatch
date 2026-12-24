# Weather radar evaluation

With the United States selected, the basemap menu offers a weather radar overlay, off by default. This page records what was checked on 23 and 24 December 2026. All requests used curl or a headless browser from one host in Brazil, without keys. Terms can change. Recheck them before scaling.

## Source

The overlay draws the NEXRAD N0Q base reflectivity mosaic of the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/docs/nexrad_mosaic/) (IEM).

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

Brazil has no radar overlay, because no source was found whose terms clearly allow a public map.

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

The overlay never feeds alerts, emails or the marker layers.
