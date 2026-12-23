# Sources and coverage

The adapters and exact request parameters live in [feeds.mjs](../src/feeds.mjs). See the [polling runbook](CLOUDFLARE.md) for intervals. The code license does not grant redistribution rights to external services.

| Region | Data | Source and limitations |
| --- | --- | --- |
| BR | Hotspots | [INPE BDQueimadas](https://data.inpe.br/queimadas/dados-abertos/). Satellite detections over 24 hours can repeat at the same fire. |
| BR | River observations | [Serviço Geológico do Brasil, SACE](https://sace.sgb.gov.br/). A station measurement describes a point. [ANA](https://portal1.snirh.gov.br/server/rest/services/dados_abertos/Hidrografia/MapServer) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) supply river geometry. The separate channels.json extract is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). |
| BR | CAP warnings | [Defesa Civil](https://idapfile.mdr.gov.br/idap/api/rss/cap). Actual public alerts with usable geometry. |
| BR | Distribution | [Enel](https://www.enel.com.br/), [Copel](https://www.copel.com/) and [CPFL](https://www.cpfl.com.br/) including RGE. The [README](../README.md) lists the individual feeds. The [ANEEL](https://www.gov.br/aneel/) directory covers more utilities than the live integrations. |
| US | Wildfire incidents | [NIFC WFIGS](https://data-nifc.opendata.arcgis.com/). Incident origin points can be far from current fire edges. |
| US | River observations | [NOAA gauges](https://mapservices.weather.noaa.gov/eventdriven/rest/services/water/riv_gauges/MapServer/0). Two queries separate stations with and without a flood stage. The app preserves reported status and never supplies a missing threshold. |
| US | Public alerts and tornadoes | [NWS](https://www.weather.gov/documentation/services-web-alerts). Active land polygons, plus generalized county boundaries when tornado notices list counties only. Neither indicates a confirmed tornado location. |
| US | Electricity | [Power Out Map](https://poweroutmap.com/api/) supplies county estimates and top utility figures. [MassOutage](https://massoutage.com/developers) supplies separate provider rows and county fallbacks. Rates, licensing and attribution vary by source. Review both before redistribution. |
| Both | Localities and boundaries | [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3), [US Census Gazetteer](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html) and [Census cartographic boundaries](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html). |
| Both | Basemaps | [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) and [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/). User-visible credits must remain. Use an appropriately licensed tile service before scaling. |

## US electricity audit

[us-providers.json](us-providers.json) is a research index. The power array contains EIA ID, state and name from the [2025 EIA-861 service territory workbook](https://www.eia.gov/electricity/data/eia861/), including multi-state companies. The links object contains candidate outage pages by EIA ID. The app never fetches this file or treats a listing as a live reading.

We matched 2,904 distinct IDs against the [Department of Energy OpenEI directory](https://catalog.data.gov/dataset/utility-outage-information) (2015, CC BY 4.0) and [Texture CommonGrid](https://github.com/TextureHQ/commongrid) (ODbL 1.0). Links were normalized to HTTPS and checked for public outage pages. This separate research index is provided under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The December 2026 audit found 2,612 IDs with candidate website addresses, 292 without, and retained 413 candidate outage links including manually checked portals. Pages can move or lead to a generic outage center. An HTTP success does not verify a usable count. No unreviewed URLs are sent to the background queue.

[Georgia Power](https://outagemap.georgiapower.com/) is EIA 7140. The official map can block requests by geographic location. Power Out Map may return Georgia Power (Southern Co) in its top 100. Geowatch labels that service-area total separately in Sources and in Georgia county details. A missing provider row means unknown. Never sum overlapping reports, assign a utility-wide count to each county or use the county marker as a street address.
