# Sources and coverage

The adapters and exact request parameters live in [feeds.mjs](../src/feeds.mjs). See the [polling runbook](CLOUDFLARE.md) for intervals. The code license does not grant redistribution rights to external services.

| Region | Data | Source and limitations |
| --- | --- | --- |
| BR | Hotspots | [INPE BDQueimadas](https://data.inpe.br/queimadas/dados-abertos/). Satellite detections over 24 hours can repeat at the same fire. |
| BR | River observations | [Serviço Geológico do Brasil, SACE](https://sace.sgb.gov.br/). A station measurement describes a point. [ANA](https://portal1.snirh.gov.br/server/rest/services/dados_abertos/Hidrografia/MapServer) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) supply river geometry. The separate channels.json extract is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). |
| BR | CAP warnings | [Defesa Civil](https://idapfile.mdr.gov.br/idap/api/rss/cap). Actual public alerts with usable geometry. |
| BR | Weather warnings | [INMET](https://avisos.inmet.gov.br/), optional overlay. See [INMET warnings](#inmet-warnings). |
| BR | Distribution | [Enel](https://www.enel.com.br/), [Copel](https://www.copel.com/) and [CPFL](https://www.cpfl.com.br/) including RGE. The [README](../README.md) lists the individual feeds. The [ANEEL](https://www.gov.br/aneel/) directory covers more utilities than the live integrations. |
| US | Wildfire incidents | [NIFC WFIGS](https://data-nifc.opendata.arcgis.com/). Incident origin points can be far from current fire edges. |
| US | Wildfire perimeters | [NIFC WFIGS current perimeters](https://www.arcgis.com/home/item.html?id=d1c32af3212341869b3c810f1a215824). Mapped outlines for some incidents, joined by `UniqueFireIdentifier` and drawn on the map only. A record whose identifier is not a short string of letters, digits, dots and hyphens is ignored. NIFC lists the data as public with a no-warranty disclaimer, states it is not a legal document and credits the contributing agencies on the source page. The source reports a five-minute refresh and up to 15 minutes for a perimeter change to appear. Geowatch polls every 10 minutes for wildfires updated within 72 hours that are not out or fully contained, and reads the incident feed in the same poll for each origin point and reported size. It requests outlines generalized to 0.001 degree, about 100 m, and removes zero-width spikes and zero-area rings. Each outline carries its mapping time, or its record edit time when none is reported. No acreage is shown for an outline. An outline is withheld with a stated reason when its geometry cannot be read, when nothing remains at that resolution, when its area exceeds twice the incident's reported size plus the area of a 5 km circle, when its extent exceeds ten times that limit, or when the incident origin lies more than about 5 km outside the polygon. The map uses a dashed outline for records older than the incident update. If the gap exceeds 24 hours, only selecting the incident reveals the outline, with the perimeter date by the marker. An incident that reports no size gets the 5 km circle alone as its limit. The snapshot holds at most 110 KB of outlines and reasons. One that does not fit the remaining budget is skipped, and that or a truncated response marks the feed partial. A perimeter can lag the real fire edge and cannot establish the current fire front, burned area or conditions at an address. An incident shown without a perimeter may still have one at the source. The checks compare an outline with the incident feed's own point and size, so they cannot detect an outline that is wrong but stays within those limits. |
| US | River observations | [NOAA gauges](https://mapservices.weather.noaa.gov/eventdriven/rest/services/water/riv_gauges/MapServer/0). Two queries separate stations with and without a flood stage. The app preserves reported status and never supplies a missing threshold. Opening a US gauge requests [NOAA NWPS observations](https://api.water.noaa.gov/nwps/v1/docs/) from `/gauges/{lid}/stageflow/observed` in the browser. The chart uses up to 24 hours of measured levels in feet through the latest observation at or before the snapshot. It skips forecasts, discharge, invalid readings and gaps over 90 minutes. Up to 32 histories are held in memory for five minutes, with a one-minute retry interval on failure. The national reading and published thresholds remain available independently. |
| US | Public alerts and tornadoes | [NWS](https://www.weather.gov/documentation/services-web-alerts). Active land polygons, plus generalized county boundaries when tornado notices list counties only. Neither indicates a confirmed tornado location. |
| US | Electricity | [Power Out Map](https://poweroutmap.com/api/) supplies county estimates and top utility figures. [MassOutage](https://massoutage.com/developers) supplies separate provider rows and county fallbacks. Rates, licensing and attribution vary by source. Review both before redistribution. |
| US | Earthquakes | [USGS summary feed](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php) for magnitude 2.5 and greater over seven days. USGS regenerates it every minute. USGS-authored data are in the [US public domain](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) with credit requested. That statement covers USGS-authored data only. Most rows are solutions from regional networks relayed by USGS. The [ComCat terms](https://earthquake.usgs.gov/data/comcat/data-eventterms.php) define each field. The app keeps earthquakes within about 300 km of the generalized outline of the 50 states and DC and drops other seismic event types. Puerto Rico and other territories are not covered. Automatic solutions can change or disappear after review, and a depth of 5 or 10 km is often a fixed default. A negative depth lies above the reference level the network used. Magnitude cannot establish shaking or damage at a place. The USGS tsunami field does not indicate that a tsunami occurred, and the app does not provide tsunami warnings. |
| Both | Localities and boundaries | [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3), [US Census Gazetteer](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html) and [Census cartographic boundaries](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html). |
| Both | Basemaps | [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) and [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/). User-visible credits must remain. Use an appropriately licensed tile service before scaling. |
| US | Weather radar overlay | [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/docs/nexrad_mosaic/) NEXRAD mosaics for the contiguous states, Alaska, Hawaii and Puerto Rico. Optional context that the browser requests from the provider. Echoes are not rain at an address and never trigger alerts. The [evaluation](WEATHER.md) lists terms, latency and limits. |
| BR | Satellite cloud overlay | [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/) GOES-East clean infrared. Optional context that the browser requests from the provider. Cloud tops are not rain and never trigger alerts. The [evaluation](WEATHER.md) lists latency and limits. |
| BR | Geological risk areas | [SGB risk sectors](https://geoportal.sgb.gov.br/server/rest/services/gestaoterritorial/risco/MapServer). Optional context that the browser requests from the provider. Bundled copies fill São Paulo ([GeoSampa](https://geosampa.prefeitura.sp.gov.br)) and 53 municipalities (IBGE and Cemaden, 2018). State and city services, read live, cover 86 municipalities, 41 of them in no other source here. Dated surveys, not alerts. Many municipalities are missing. See [below](#geological-risk-areas-in-brazil). |
| BR | Coastal wave overlay | [Open-Meteo Marine API](https://open-meteo.com/en/docs/marine-weather-api), Météo-France MFWAM model, CC BY 4.0. A model forecast for 47 points off the coast that the browser requests from the provider. It is not a warning or a measurement and never triggers alerts. See [coastal waves](#coastal-waves). |
| US | Coastal wave overlay | [NWS alerts](https://www.weather.gov/documentation/services-web-alerts), High Surf Warning and High Surf Advisory only, with outlines from the [NOAA watch and warning map service](https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1). Official text that the browser requests from the provider. The overlay never triggers alerts. See [coastal waves](#coastal-waves). |

## Geological risk areas in Brazil

The basemap menu for Brazil has an optional overlay of the risk sectors mapped by the Geological Survey of Brazil (SGB). A sector is an inhabited area where surveyors found a risk of landslide, flooding, erosion or a similar process, graded medium, high or very high. The overlay is off by default and never feeds alerts, emails or the marker layers. The code is [risk.js](../src/risk.js).

Read from the [service](https://geoportal.sgb.gov.br/server/rest/services/gestaoterritorial/risco/MapServer) on 24 December 2026:

| Point | Finding |
| --- | --- |
| Size | 18,936 sectors in 1,602 distinct municipality names |
| Grade | 5,606 very high, 12,857 high, 473 medium |
| Main process | 9,363 landslide, 6,234 flooding, 1,127 erosion, 2,212 other |
| Survey dates | 12 July 2010 to 28 September 2026 |
| Extent | Half of the sectors are at most 179 m across, one in ten at most 39 m |

On that date the service listed no sector for several of the largest cities, including São Paulo, Rio de Janeiro and Salvador. Two bundled copies fill part of that gap:

| File | Source | Content on 24 December 2026 |
| --- | --- | --- |
| `risk-sp.json` | São Paulo civil defense, on [GeoSampa](https://metadados.geosampa.prefeitura.sp.gov.br/geonetwork/srv/por/catalog.search#/metadata/60e961a1-d2dd-42fa-befd-d374fa302f5b) | 2,147 sectors: 1,354 of landslide or riverbank erosion, 793 of flooding. 212 very high, 748 high, 863 medium, 324 low. Inspected from June 2021 to November 2026 |
| `risk-ibge.json` | [IBGE and Cemaden, 2018](https://biblioteca.ibge.gov.br/visualizacao/livros/liv101589.pdf) (BATER) | 1,647 areas in 53 municipalities, among them Salvador 226, Belo Horizonte 216, Rio de Janeiro 106, Petrópolis 97 and Recife 20 |

- **São Paulo.** The city [names its grades](https://gestaourbana.prefeitura.sp.gov.br/wp-content/uploads/2023/02/56_IU_AREAS-DE-RISCO.pdf) R1 low, R2 medium, R3 high and R4 very high. The map uses those words. The city and SGB survey separately, so equal words do not prove equal criteria. 46 records are left out because they are closed, only monitored or carry no grade. GeoSampa sends no CORS header, so a browser cannot read it directly.
- **IBGE and Cemaden.** These are census blocks or tracts drawn around mapped risk areas, so an outline can include homes outside the risk area. IBGE left the grade out because its sources used different criteria. The map draws them dashed and says "grade not stated". They appear only in municipalities without any SGB sector, and never in the city of São Paulo.
- **Rio de Janeiro and Belo Horizonte** publish their own layers. We did not use them: Rio's shows susceptibility of the terrain rather than surveyed risk, and Belo Horizonte's has no grade or date.

Run `python3 scripts/risk_areas.py` to rebuild both files. It needs only the Python standard library. GeoSampa declares a monthly update, so the copy ages until someone runs it again.

### State and city sources read live

These services send CORS headers, so the browser reads them directly, with the same privacy settings as SGB. None is copied: only Congonhas states terms, and those allow non-commercial use with credit. Counts are from 24 December 2026.

| Source | Municipalities | Sectors | Survey dates |
| --- | --- | --- | --- |
| [São Paulo Geological Institute](https://datageo.ambiente.sp.gov.br/geoserver/datageo/ows?service=WFS&version=1.1.0&request=GetCapabilities), four layers named `IG_2014` | 40 in the state of São Paulo | 1,766 | 2005 to 2014 |
| [DRM-RJ](https://www.arcgis.com/home/item.html?id=4fe838f2a1e24da497db0b66ba82d91a) surveys | Petrópolis 1,754, Mendes 531, Engenheiro Paulo de Frontin 121, Valença 69 | 2,475 | 2024 to 2026 |
| [DRM-RJ](https://services1.arcgis.com/OSi9AStnMKDFvWXk/arcgis/rest/services/Atendimento_Risco_Escorregamento/FeatureServer/0) site visits | 15 in the state of Rio de Janeiro | 390 | 2022 and 2023 |
| [Recife civil defense](https://esigportal2.recife.pe.gov.br/arcgis/rest/services/Hosted/Setores_Risco_SEDEC/FeatureServer/0) | Recife | 677 | Not stated |
| [Salvador](https://geo.salvador.ba.gov.br/arcgis/rest/services/Hosted/Projeto_SBN_WFL1/FeatureServer/3) | Salvador | 186 | 2016 to 2026 |
| [Vitória risk reduction plan](https://ide.geobases.es.gov.br/geoserver/ows?service=WFS&version=1.1.0&request=GetCapabilities), on the Espírito Santo geoportal | Vitória | 136 | 2007 |
| [Taboão da Serra](https://services7.arcgis.com/rhkUGYhpJS9oHT6Q/arcgis/rest/services/Mapa_Digital_WFL1/FeatureServer/167) | Taboão da Serra | 125 | 2024, from the layer name |
| [Suzano](https://infodata-geosuzano.hub.arcgis.com) | Suzano | 178 | 2019, from the layer name |
| [Juiz de Fora civil defense](https://sisurb.pjf.mg.gov.br/server/rest/services/SISURB_dcivil), slopes and floods | Juiz de Fora | 905 and 2,899 | 2007 to 2026, 443 without a date |
| [Contagem](https://geoprocessamento.contagem.mg.gov.br/arcgis/rest/services/Hosted/RISCO_GEOLOGICO/FeatureServer/0) | Contagem | 126 | Not stated |
| [Congonhas](https://www.arcgis.com/home/item.html?id=1de73565218640059eabe35b52c635d8) | Congonhas | 73 | Not stated |
| Espírito Santo geoportal, slopes in `dc_sdrb_risco_geologic_151019` | 17 in the state | 349 | 2013 and 2014 |
| Espírito Santo geoportal, floods in `dc_sedurb_risco_inund_atu` | The same 17 | 2,641 | Not stated |
| Espírito Santo geoportal, plans of Cariacica and Serra | Cariacica 120, Serra 204 and 48 | 372 | 2023 and 2014 |

- **41 municipalities appear only here**, 26 in São Paulo and 15 in Rio de Janeiro, among them São Sebastião, Ilhabela, Guaratinguetá, São Gonçalo and Paraty. 16 others gain graded sectors on top of the 2018 map, which stays underneath because the new surveys do not cover all of it. The remaining 29 also have SGB sectors. There the live source adds detail, but two surveys can cover the same place: about a quarter of the sectors added in Espírito Santo and Minas Gerais lie mostly inside an SGB sector. The count in the label includes both.
- **Site visits are not a survey of the town.** DRM-RJ went to places after a call, sometimes only one per town. The label says "site visit".
- **Flood grades in Espírito Santo** come from how often a flood is expected: very high means up to 5 years, high 5 to 10, medium 10 to 30 and low 30 to 100, with a few exceptions in the source.
- **Juiz de Fora renames its layers** at each update, with the month in the name. The page reads the list of layers first and picks the newest, so an update does not break it. When a sector lists several surveys, the label shows the year of the last one.
- **Broken accents.** The Espírito Santo layers lost their accented letters at the source. The page restores the four town names affected.
- **Monitoring sectors** are their own class. DRM-RJ and Taboão da Serra use it, and it does not mean low risk.
- **Old surveys stay visible as old.** The label shows the year of each sector. Some São Paulo ones are from 2005.
- **Personal data.** Some of these tables also hold names, addresses and identifiers of staff. The page names the fields it needs and never asks for all of them. A test checks this.
- **Not used:** the São Paulo state civil defense layer. It covers 283 municipalities, but states no license and sends no CORS header. Ask the agency first.

**An empty map is not a safe place.** The service does not say which municipalities were surveyed without a finding, so the app cannot tell those from the ones never surveyed. A sector can also have changed since its survey, for example after works or removals. The label and Sources say so.

**Terms.** GeoSampa's metadata declares no restrictions on both São Paulo layers. IBGE's library [allows reuse](https://biblioteca.ibge.gov.br/biblioteca-servicos.html) of selected data with IBGE credited as the source. The SGB service names CPRM, the former name of SGB, as its copyright holder and states no license. We found no license for that dataset. The repository therefore includes no copy of it: each browser reads it from SGB, and the overlay links to the source. Ask SGB before bundling or redistributing it.

**What is requested.** The bundled files come from this site, 82 KB and 112 KB compressed, and only when the view reaches the area they cover. The state and city services are asked once each, for the whole layer, when the view reaches their area. The four São Paulo layers are the heaviest, about 500 KB compressed together, followed by the two of Espírito Santo, about 370 KB. From SGB, nothing while the overlay is off or the map is below zoom 9. From there the page asks for the whole one-degree cells in view, so SGB receives the cells and not the exact view, without cookies or a referrer. The page keeps about 40 cells in memory until it is closed. On 24 December 2026 the fullest cell, around Porto Alegre, had 1,197 sectors and took 110 KB compressed. A first view of Blumenau at 1440×900 took 16 cells and 255 KB. The page leaves out the fields for street location, description and number of residents.

**Drawing.** All outlines are simplified to 0.0001 degree, about 11 m. A sector smaller than 7 pixels is drawn as a dot that is larger than the area. Records with an unknown grade or unreadable geometry are skipped and the label says "incomplete". The label also separates "no sectors mapped here", "loading…" and "unavailable". A failed cell is requested again after 1, 2, 4 and 8 minutes and then every 15 minutes while it stays in view.

## INMET warnings

The National Institute of Meteorology publishes forecasts of dangerous weather by area. The browser reads [`avisos/ativos`](https://apiprevmet3.inmet.gov.br/avisos/ativos) directly, without cookies or a referrer, and only while the overlay is on.

- **What is drawn.** Warnings in force have a solid outline. Warnings that start within 24 hours are dashed. Later ones are left out. The colors follow the three INMET levels: *Perigo Potencial*, *Perigo* and *Grande Perigo*.
- **What it is not.** It is a forecast and not a civil defense alert. It never sends an email and never changes the alert layer.
- **Reading.** A warning can appear in both lists of the answer, today and future, so the page joins them by `id_aviso` and keeps the highest `id_sequencia`. Times carry no zone in this answer. INMET's own CAP files give the same times at UTC−3, so the page reads them that way. Closed warnings are dropped, and an expired one disappears without a new request.
- **States.** The label separates "no warning in force", "loading…" and "unavailable". A warning with an unknown level, date or outline is skipped and the label says "incomplete". If the last good answer is older than 45 minutes, it says "delayed".
- **Requests.** One every 15 minutes while the page is visible. A failure is retried after 1, 2, 4 and 8 minutes and then every 15. The answer had 720 KB on 24 December 2026 and the server sends it uncompressed, which is the main cost of this overlay on a phone.
- **Terms.** The [RSS channel](https://apiprevmet3.inmet.gov.br/avisos/rss) of the same service declares the content public domain and allows reproduction with credit. The label and Sources credit INMET.
- **Coverage.** On 24 December 2026 the answer had 21 different warnings, 6 of them in force. That day INMET covered 2,747 municipalities that no civil defense alert on the map touched. This is a single reading, taken during a national heat wave.

## Coastal waves

The basemap menu has an optional wave overlay, off by default. Nothing is requested until it is switched on. The requests go from the browser to the provider, so no Worker, queue or email is involved. The code is [waves.js](../src/waves.js). Sources were checked on 24 December 2026.

The two countries show different kinds of information, and the label says which one is on screen.

| Country | What is shown | What it is not |
| --- | --- | --- |
| Brazil | Significant wave height from a model, for the next 72 hours | An official warning or a buoy reading |
| United States | High Surf Warnings and Advisories issued by the NWS | A forecast made by Geowatch |

No buoy measurement is shown in either country.

### Criteria

* Brazil: above 2.5 m and 3.0 m or more. The [Brazilian Navy page](https://www.gov.br/pt-br/servicos/obter-servicos-e-produtos-de-cartografia-e-meteorologia-marinha) lists its criteria for special warnings: a surge warning (ressaca) for waves above 2.5 m reaching the coast, and a rough sea warning (mar grosso) for waves of 3.0 m or more in coastal areas. Geowatch applies those two heights to the model value rounded to one decimal, the number shown. The Navy applies them to its own analysis, so a colored point is not a Navy warning. The Navy criterion for ressaca concerns waves reaching the coast, while the model points lie offshore.
* United States: no height is applied. The local NWS office decides, and [NWSI 10-320](https://www.weather.gov/media/directives/010_pdfs/pd01003020curr.pdf), section 3.6, sets no national height.

The swell drawn along the Brazilian coast is an illustration fed by the forecast. Fernando de Noronha has its own point, which is never mixed with the points of the mainland. It adds ten sine waves with fixed periods from 4 to 16 seconds, a small Fourier spectrum. The forecast period sets how strongly each one counts in a stretch of coast. Direction, period, height and color are interpolated between neighboring points, and the stretch next to a point without data fades to empty. The color uses the highest value of the next 72 hours and the rest uses the current model hour. The motion is four times faster than the real rhythm.

The phase of the waves is solved on the country outline used by the map. [outline.py](../scripts/outline.py) builds that outline from the most detailed IBGE municipal meshes. The coast is simplified to 0.001 degree, about 110 m, and islands smaller than 0.15 km² are left out. It needs the Python package shapely. Offshore the crests follow the forecast direction. Near land the waves slow down, so the crests turn toward the coast and pass around headlands and islands. The slowdown depends on the distance to the coast because no water depth is used. The bend, relief, foam and distance from the coast are therefore illustrative and do not mark where waves break or how high they are at a beach. From zoom level 13 only the values are shown, because the simplified outline no longer matches the coast in the imagery. The drawing needs WebGL 2. Without it the values, list and colors of the points remain. A slow device gets a lower resolution and then a still picture. US alerts carry no direction, so their icon does not show one. With reduced motion set in the system, the drawing stays still.

A strong wave period is a run of forecast hours above 2.5 m. Gaps of up to 3 hours are merged. An end that lies beyond the forecast is shown as open.

### Limits

* A height of 2.5 m or less does not mean a safe sea. Rip currents, tides, wave period and the shape of the beach are not considered.
* The model grid is 0.08 degree, about 9 km, which cannot resolve bays, channels or breaking waves. For tides and currents, the Open-Meteo documentation also warns that accuracy at coastal areas is limited and that the data is not suitable for coastal navigation.
* One past event was compared. The Navy warned of ressaca of 2.5 to 3.0 m at Campos dos Goytacazes for 28 November 2026 (warning 814/2026). The model passed 2.5 m at Rio de Janeiro and Cabo Frio from 27 to 29 November and at Santos from 28 to 29 November. At São João da Barra, the point nearest Campos, it reached only 1.64 m in 45 days. The model can stay below what the Navy warns about. One event does not measure its accuracy.
* A point without data shows a dotted line with a question mark and the label says the forecast is incomplete. A failed read says unavailable, a run older than 36 hours is marked delayed, and a failed update is stated next to the last forecast.
* The NOAA map service sometimes answers without outlines. The label then says that not all alerts are outlined, and the list still shows every alert. Alerts for US territories in the Pacific and the Caribbean are left out.
* Open-Meteo is free for non-commercial use with limits of 600 calls a minute, 5,000 an hour and 10,000 a day per address. One read of 47 points counts as 47 calls. Geowatch reads once an hour while the overlay is on. NWS alerts are read every 5 minutes, or every minute while an outline is missing.

### Sources not used

| Source | Reason |
| --- | --- |
| [Navy bad weather warnings](https://www.marinha.mil.br/chm/dados-do-smm-avisos-de-mau-tempo/avisos-de-mau-tempo) | The official source for Brazil, linked from the label and not read. A 2.5 MB web page with no data feed found, no cross-origin access, a no-derivatives license (CC BY-ND 3.0) and no active ressaca warning to test a reader against. |
| [CPTEC/INPE](http://servicos.cptec.inpe.br/XML/) wave forecast | The terms forbid reproduction without express authorization. BrasilAPI republishes the same data. |
| PNBOIA buoys | The page answered with a browser challenge and the older public addresses returned 404. |
| [NDBC](https://www.ndbc.noaa.gov/) latest observations | No Brazilian buoy with wave height in the file, and no cross-origin access. |
| INMET | Every connection was reset. |
| NOAA GFS-Wave | Works, but the grid is coarser at 0.25 degree. |

The Civil Defense feed already on the map can carry a ressaca warning. When it does, the label gives the number of those alerts and the alert itself stays in the public alerts layer.

## Postal lookups

Brazilian CEP searches prefer [AwesomeAPI](https://docs.awesomeapi.com.br/api-cep) and fall back to [BrasilAPI](https://brasilapi.com.br/docs) and [ViaCEP](https://viacep.com.br/). A missing or implausible coordinate falls back to the IBGE municipality’s reference point. US five-digit ZIP searches use [Zippopotam.us](https://www.zippopotam.us/). Lookup data can be incomplete or out of date. The result is a suggested point, sometimes a whole city’s center. The user can adjust it by up to 15 km. ZIP+4, individual premises and mail deliverability are outside this lookup.

If the Worker receives only a Brazilian city reference, the browser can request the public AwesomeAPI endpoint directly and check that its CEP and IBGE municipality match. The postal lookup receives the code and normal network metadata. It never receives the email address or adjusted pin. [OpenStreetMap](https://www.openstreetmap.org/copyright) supplies preview tiles. The browser requests tiles for the viewed area. [Cloudflare DNS over HTTPS](https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/) receives the email domain to check for a mail exchanger. Cloudflare Email Sending processes messages and recipient addresses.

## Brazilian distributor survey

[br-distributors.json](br-distributors.json) is a research index of where the 51 distributors in the directory show current outages, read on 23 and 24 December 2026 (UTC). The app never fetches this file. A listing is not a live reading and is not permission to reuse a source.

| Status | Rows |
| --- | --- |
| read by Geowatch | 8 |
| public outage page found | 15 |
| home page links an outage page | 12 |
| home page links no outage page | 2 |
| not surveyed | 14 |

Each row names any access conditions recorded for its source. The file quotes the passages as recorded on the date it gives. Among the rows not yet connected, Amazonas Energia, Celesc and CEMIG have an outage page of their own, and no robots.txt rule against automated reading was found on the hosts of the page and map. The rules of the data services behind those maps, and the terms of use, were not checked, so check them before connecting one. The maps of EDP, Light and Neoenergia disallow all agents, so ask the distributor first. The EnergyView rows share one platform and one set of conditions. The Energisa rows and most Equatorial rows need a person to open the site.

An AI coding agent made the survey. Its first reads, on 23 December, came before it had read any robots.txt. The file's method text names the six rows that still rest on them. Entries go stale. To correct one, open an issue with the address and the date you read it. The index is provided under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

## US electricity audit

[us-providers.json](us-providers.json) is a research index. The power array contains EIA ID, state and name from the [2025 EIA-861 service territory workbook](https://www.eia.gov/electricity/data/eia861/), including multi-state companies. The links object contains candidate outage pages by EIA ID. The app never fetches this file or treats a listing as a live reading.

We matched 2,904 distinct IDs against the [Department of Energy OpenEI directory](https://catalog.data.gov/dataset/utility-outage-information) (2015, CC BY 4.0) and [Texture CommonGrid](https://github.com/TextureHQ/commongrid) (ODbL 1.0). Links were normalized to HTTPS and checked for public outage pages. This separate research index is provided under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The December 2026 audit found 2,612 IDs with candidate website addresses, 292 without, and retained 413 candidate outage links including manually checked portals. Pages can move or lead to a generic outage center. An HTTP success does not verify a usable count. No unreviewed URLs are sent to the background queue.

[Georgia Power](https://outagemap.georgiapower.com/) is EIA 7140. The official map can block requests by geographic location. Power Out Map may return Georgia Power (Southern Co) in its top 100. Geowatch labels that service-area total separately in Sources and in Georgia county details. A missing provider row means unknown. Never sum overlapping reports, assign a utility-wide count to each county or use the county marker as a street address.

## Generation and grid interruptions

[Download the two public indexes and attribution](https://github.com/Tokens4Humanity/geowatch/tree/observations). Source terms apply separately from Apache 2.0. All displayed times refer to publication periods and can lag actual events. Animated technology symbols are illustrative.

* [ANEEL SIGA](https://dadosabertos.aneel.gov.br/dataset/siga-sistema-de-informacoes-de-geracao-da-aneel) supplies Brazilian facilities recorded in operation with positive inspected capacity and usable coordinates. The initial June 2026 registry used a [mirrored extract](https://github.com/Debora-NOF/energia-brasil-parte1/blob/main/data/siga-empreendimentos-geracao.csv). Subsequent runs request ANEEL directly. Coordinates for facilities below 1 MW are rounded and the display uses the registration code. Some facilities share a location. Unregistered installations and records with unusable coordinates can be absent.
* [ONS generation](https://dados.ons.org.br/dataset/geracao-usina-2) supplies the last available hourly periods in the selected file. The CEG numeric identifier links output and [available capacity](https://dados.ons.org.br/dataset/disponibilidade_usina). [Group membership](https://dados.ons.org.br/dataset/usina_conjunto) links some wind and solar sites to a shared series. Never sum that series across member plants. Itaipu’s registry capacity covers Brazil’s share. Its ONS series and availability combine 50 and 60 Hz. [Regional load](https://dados.ons.org.br/dataset/curva-carga) is a subsystem average in MW.
* [ONS interruptions](https://dados.ons.org.br/dataset/interrupcao_carga) lists the latest 30 published rows involving the operational network. MW measures interrupted load. Minutes indicate mean interruption duration. Multiple records may refer to a single disturbance. The series cannot identify an outage at a specific generator or establish a real-time nationwide blackout.
* [EIA-860M](https://www.eia.gov/electricity/data/eia860m/) operating inventory supplies US thermal units grouped by plant ID, including nuclear and combustion units. Nameplate capacity is in MW. The year is the earliest included unit. Mixed fuels appear under other thermal. [EIA-923](https://www.eia.gov/electricity/data/eia923/) supplies net monthly MWh for matching plant and prime mover combinations. Coverage varies and values can be negative. [EIA Hourly Electric Grid Monitor](https://www.eia.gov/electricity/gridmonitor/) provides hourly balancing-area demand in MWh. Regional demand is separate from individual plant production.

### Transmission grid

The [importer](../scripts/transmission.py) joins the ONS registries of [substations](https://dados.ons.org.br/dataset/subestacao) and [transmission lines](https://dados.ons.org.br/dataset/linha-transmissao), both CC BY, into `src/grid.json`. It keeps lines in operation at 230 kV and above and merges parallel circuits. ONS lists endpoints, not routes, so the map draws straight lines. A circuit is omitted if an endpoint has no location or if the gap exceeds a known length by more than 15% plus 5 km. Blank lengths remain unknown and are excluded from line proximity comparisons. The layer has no live status and cannot establish an outage. Local lines are separate overlays. Run `python scripts/transmission.py` to refresh the file.

#### United States

[HIFLD Open power transmission lines archived by Oregon Explorer](https://www.arcgis.com/home/item.html?id=cdd94c97cfe54af880b6949d2a3547ee) supply the US map. The [September 30, 2024 edition](https://oe.oregonexplorer.info/externalcontent/metadata/Transmission_Lines_2024.xml) credits Oak Ridge National Laboratory and DOE CESER. It shows historical infrastructure only. Run `python3 scripts/transmission_us.py` to rebuild `src/grid-us.json` from the [feature service](https://services1.arcgis.com/CD5mKowwN6nIaqd8/arcgis/rest/services/project_renewable_us_transmission_lines_2024/FeatureServer/19). This is a static asset loaded on demand, with no background polling.

The importer checks IDs and timestamps across pages. It keeps single paths marked in service or status unknown at 230 kV or higher with two distinct endpoints in the bundled US county boundaries. Parallel lines remain separate. The snapshot has 10,572 lines and 7,581 endpoints across 49 states and DC, excluding Hawaii. Coverage is incomplete. Of these lines, 2,327 lack a recorded status. The [HIFLD dictionary](https://gem.anl.gov/tool/layers/transmission_line_hifld/versions/5/metadata.pdf) defines NOT AVAILABLE as missing information. Inactive, proposed and under-construction records are excluded. Routes are generalized to 0.002 degrees and encoded at four decimals. Lengths are approximate. Owners refer to lines. Source names are unordered, so adjoining lines help identify shared endpoints. Unresolved points use local junction numbers. Names and connectivity are inferred.

The US map compares NIFC incident origins updated in the last 24 hours to endpoints and segments within 2 km. The origins can be far from the active fire edge. These comparisons do not establish damage, operating status or outage risk and do not send email.

#### Regional and local overlays in both countries

The map requests only visible six-degree cells from the selected country's manifest. Zoom level 7 adds 100–229 kV routes and level 9 adds 69–99 kV routes. The two bands can also be selected individually. National counts, endpoint links and fire comparisons refer only to the 230 kV and higher registry. Lower-voltage paths are map context. A path is not a verified circuit, a service territory or a real-time status. Gaps do not imply outages. No layer assumes that crossing lines connect.

* Run `python3 scripts/grid_detail.py US` for the same HIFLD archive. 65,494 eligible records provide 65,617 paths, including multipart geometry. The importer accepts only IN SERVICE and NOT AVAILABLE.
* Run `python3 scripts/grid_detail.py BR brazil.osm.pbf` with the Python package `osmium` and the [Geofabrik Brazil extract](https://download.geofabrik.de/south-america/brazil.html). The December 23, 2026 extract contributed 12,521 ways tagged power=line or power=cable, 206 of them cables, with numeric voltages. The 42 ways that carry both 138 and 69 kV are stored once per voltage. Ways that also carry 230 kV or more are left out, because ONS covers that level. Proposed, construction and disused ways are excluded. Community mapping can be incomplete or out of date. The ONS file does not supply these routes. The separate `src/regional-br*.json` database is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Each record contains a way ID, kV, an unknown-status flag and a generalized polyline at four decimal places.

#### Nearby hotspots in Brazil

The browser compares two lists of coordinates it already has: INPE satellite hotspots and this registry. No extra server work or data source is involved. The code is `hotspotsNear` in [app.js](../src/app.js).

1. Keep hotspots detected in the last 24 hours.
2. For each substation, measure the distance to each hotspot as `sqrt((dLat * 111.2)^2 + (dLng * 111.2 * cos(lat))^2)` in km. A substation within 2 km is highlighted with the number of detections and the time of the latest one.
3. For each connection, find the point on the straight line closest to the hotspot and measure the distance to it. Within 2 km the connection is marked as having a possible hotspot nearby. Connections longer than 80 km and direct current links are skipped because their real route can be far from the straight line.
4. Hotspots are sorted by latitude so that each item is only compared with those in its own band. The result is reused until the hotspot feed or registry changes.

The 2 km radius and the 80 km limit are practical choices. They have not been validated against real line routes. Satellite positions are also approximate, more so for geostationary satellites such as GOES. A smaller radius would miss real fires and a larger one would add false matches.

Several satellites can detect the same fire, so the count is of detections, not fires. A detection can be an industrial heat source, including a power plant. It cannot establish damage or an outage. If the hotspot feed is unavailable or late, the view says so instead of reporting no hotspots.

### Plant reports

The [status importer](../scripts/plant_status.py) compares installed and operational MW from the same hour of [ONS availability](https://dados.ons.org.br/dataset/disponibilidade_usina). A reduction of at least 20% triggers a warning. A dark marker requires zero available MW and matching zero generation. Positive or missing generation at zero availability gets a warning instead. [Wind](https://dados.ons.org.br/dataset/restricao_coff_eolica_usi) and [solar](https://dados.ons.org.br/dataset/restricao_coff_fotovoltaica) restrictions reflect documented minutes in the latest half-hour. Restrictions for a group can affect several icons and do not establish an individual failure.

The [EIA nuclear outage series](https://www.eia.gov/nuclear/outages/) supplies daily unavailable MW by US facility ID. Any reported loss is flagged. Only nuclear-only sites reporting their full nuclear capacity unavailable get a dark marker. This series does not cover outages at fossil-fuel generators.

The map prioritizes recent reports for 48 hours after the observation. The files refresh daily. A marker can reflect planned work or dispatch limits. An ordinary marker can mean missing evidence. These reports cannot establish a customer blackout.

The plant rows contain ID, name, technology, state, municipality or county, MW, latitude, longitude, commissioning year, grid region, generation series ID, available MW and optional operator. Each history array aligns with the times array. Null means missing. Labels identify group totals. No outage is inferred from low production.
