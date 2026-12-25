# Geowatch

Geowatch by Tokens4Humanity is an interactive map of wildfires, river levels, power outages and public alerts in Brazil and the United States. The US view also separates tornado watches and warnings and lists recent earthquakes. Choose a country and a language independently. The browser requests one country's feeds at a time.

Created by [@igmarinelli on X](https://x.com/igmarinelli). The map is for situational awareness. Follow local authorities and the utility for emergency instructions. Missing reports never establish normal service.

[Open Geowatch](https://geowatch.tokens4humanity.com). Use the switch above **Layers** to choose **Power plants** (**Usinas elétricas** in Portuguese) for a separate, searchable map of Brazilian generating facilities and US thermal plants. Plants with recent availability issues appear first. A dark icon with a red minus indicates reported unavailability, and a yellow warning opens the details of a restriction, reduction or uncertain reading. Select a plant to compare installed capacity with dated output and regional demand where available. Brazil’s **Grid interruptions** history refers to load interrupted in the operator’s network. Neither plant animation nor a change in production establishes a current blackout. For current local distributor reports use **Alerts**.

[How to contribute](CONTRIBUTING.md) · [Contributors](CONTRIBUTORS.md) · [Report an issue](https://github.com/Tokens4Humanity/geowatch/issues/new)

## Get started

Use Node.js 24 LTS. Run `npm start` for the standalone preview at http://127.0.0.1:5182/ with on-demand upstream reads. A network connection is required. Use `npm ci`, `npm test` and `npm run cf:check` to validate the Cloudflare build.

The [Cloudflare deployment and polling guide](docs/CLOUDFLARE.md) explains how to set up Workers Static Assets, D1, Queues, Cron Triggers, R2 retention and the custom domain. The production Worker keeps collecting data even when nobody has the map open. The standalone preview is request-driven.

For Brazil, the basemap menu also offers **Geological risk areas**, an optional overlay of landslide and flood risk sectors surveyed by the Geological Survey of Brazil. State and city surveys, plus a 2018 map by IBGE and Cemaden, add 95 municipalities that it does not list, among them São Paulo, Rio de Janeiro, Belo Horizonte, Recife and Salvador. They are dated surveys, not alerts, and many municipalities are still missing.

See [data sources and coverage](docs/SOURCES.md) for links, provider matching, terms and gaps. The public Worker supports opt-in email alerts. Coverage, polling delays and quotas limit delivery. Use official channels for emergencies. The standalone preview has no signup backend.

## License

Original code is available under [Apache 2.0](LICENSE). See [NOTICE](NOTICE) for brand assets, attribution and third-party material. The `private` flag in package.json prevents publishing this application to npm.

## How to read the map

At regional zooms, flame markers get the first available positions. For each visible artwork, the map reserves a marker before thinning other points. A leader line connects a displaced marker to its true location. Large symbols are a selection of records, and small points indicate additional readings. Zoom or open the searchable list to explore more. The app compares distances from coordinates, not municipal boundaries. A postal code alone cannot establish that an address is affected. City centers come from [Municípios Brasileiros](https://github.com/kelvins/municipios-brasileiros). The outlines are [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3) generalized boundaries. Use [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) for visual context, or [OpenStreetMap](https://www.openstreetmap.org/copyright) for streets. Satellite imagery has its own acquisition date. Check imagery and provider terms before public or commercial use. Additional licenses are in src/licenses.txt.

* [INPE](https://data.inpe.br/queimadas/dados-abertos/) supplies daily Brazil CSV files. The app combines the current and previous UTC dates and filters to a 24-hour window. Each municipal symbol represents its latest detection. Satellite passes can repeat detections. No burned area, number of individual fires or direction of smoke is inferred.
* [SGB SACE](https://sace.sgb.gov.br/) supplies station locations, status colors and station reports. Opening a gauge requests a reading, available local thresholds and the last day of the station series. A gauge reading describes one location. It is not a forecast or a property-level flood warning. An unavailable station report is shown explicitly.
* [Civil Defense CAP](https://idapfile.mdr.gov.br/idap/api/rss/cap) supplies current public alert polygons. The app filters for Actual and Public, checks onset and expiry, and removes referenced cancellations and updates seen in the feed. Nonpolygon messages are excluded. Public alerts in Brazil and the US appear as megaphones without shaded regions, including when selected. The underlying polygons still support marker placement, comparisons with heat detections and gauges, and localized email alerts. Only tornado warnings and emergencies with explicit NWS polygons retain their mapped areas. Overlap alone cannot establish cause. CAP delivery and source coverage are not guaranteed. Rely on official alerts for safety decisions.
* [Enel SP](https://www.enel.com.br/content/enel-br/pt-saopaulo/megamenu/Informativos/mapa-falta-de-luz.html), [Enel RJ](https://www.enel.com.br/content/enel-br/pt/megamenu/Informativos/mapa-falta-de-luz.html) and [Enel CE](https://www.enel.com.br/content/enel-br/pt-ceara/megamenu/Informativos/mapa-falta-de-luz.html) report affected customer units. [Copel](https://cdn.copel.com/aneel-informacoes/index.html) contributes confirmed unscheduled interruptions by municipality in Paraná. [CPFL and RGE](https://www.cpfl.com.br/monitoramento-interrupcoes-fornecimento) contribute municipal sums of neighborhood emergency counts. Their published headline totals differed from the neighborhood sums during testing. The app does not project a national total. Planned counts, where available, are shown separately in details. A missing point cannot establish continuous service. Enel and SGB public pages can change without notice.

The searchable directory uses the 51 distributors in [ANEEL’s 2025 continuity ranking](https://www.gov.br/aneel/pt-br/centrais-de-conteudos/relatorios-e-indicadores/distribuicao/ranking-de-continuidade/2025) and the [regulator's contact directory](https://www.gov.br/aneel/pt-br/canais_atendimento/fale-com-a-sua-distribuidora). This scope excludes many permission holders. State abbreviations guide discovery only. Some provider portals rejected or timed out on automated access. Unconnected entries may still have data through other channels. For a national historical baseline consider [ANEEL's distribution interruption records](https://dadosabertos.aneel.gov.br/dataset/interrupcoes-de-energia-eletrica-nas-redes-de-distribuicao).

The standalone preview can reuse a previous result for up to 24 hours on a Brazil source failure. Requests for the same feed share one upstream read. A failed read is not repeated for 60 seconds, except by the page's own gauge recheck. The Cloudflare map retains delayed river snapshots for up to 24 hours and applies shorter limits to other feeds. Delayed gauge data cannot trigger an email. The repository ships a gauge allowlist and no live snapshot. Use Sources to check status.

## Get email alerts

Choose **Get alerts**, enter a Brazilian CEP or five-digit US ZIP Code and check the suggested point. Move the map to refine the location. All country topics are initially selected. Uncheck any you want to skip. Power preferences can be saved even where local reporting is unavailable. Give email consent, then enter the four-digit code within 10 minutes or use the confirmation link within 24 hours. Opening the link shows a review page. Select **Activate alerts** to finish.

Once verified, choose **Alerts active** (the checked bell on mobile) to edit topics or unsubscribe. The browser remembers one verified subscription per country in local storage without an expiry date. Anyone using the same browser profile can manage these topics. Clearing site data removes access on that browser and leaves the subscription active. To reconnect, complete signup again for that email and country.

Pending requests remain in D1 until confirmed, replaced or deleted. If capacity runs out a link can be sent later. Otherwise one reminder may arrive after 24 hours. Only confirmed subscriptions receive monitoring emails. Repeating signup replaces preferences for that country after confirmation. Use the removal link in an email to delete the request or stop a subscription.

Public warnings require a mapped area containing the point. Separate options cover fires or flood-stage gauges within 5 km and certain local Brazilian electricity reports. A nearby river reading cannot establish flooding at a particular address. See [eligibility and delivery rules](docs/CLOUDFLARE.md#email-alerts) and [location sources](docs/SOURCES.md#postal-lookups).

## Additional research

The following references are for further work. Current US coverage is documented below.

| Layer | Government source | First integration test |
|---|---|---|
| River gauges | [NOAA National Water Prediction Service](https://api.water.noaa.gov/nwps/v1/docs/) | Compare gauge metadata, local flood categories, observed stage and forecast stage. Preserve the datum and units. |
| Fire detections | [NASA FIRMS area API](https://firms.modaps.eosdis.nasa.gov/content/academy/data_api/firms_api_use.html) | Obtain a free MAP_KEY server-side. Test a VIIRS bounding box and retain acquisition time and confidence. |
| Public warnings | [National Weather Service](https://www.weather.gov/documentation/services-web-api) | Use /alerts/active and resolve zone references for records without a polygon. Respect cancellations and expiry. |
| Outages | [Oak Ridge National Laboratory EAGLE-I 2025](https://www.osti.gov/biblio/3012826) | Benchmark county records at 15-minute intervals. This public dataset is historical. Evaluate fresh state feeds such as [California](https://catalog.data.gov/dataset/power-outages-by-county) separately. |

Two follow-up studies would test whether hot spots coincide with downwind particulate readings and whether outages persist longer during flood-stage events. Both need historical observations and coverage adjustments before drawing conclusions.

A [terrain study](docs/TERRAIN.md) tested whether open elevation data could tell a subscriber how high their point sits above a gauge at flood stage. The comparisons did not support printing a figure, so the app uses none of it. The study records what remains open.

## Satellite loading

Geowatch renders the current viewport on a canvas aligned to Leaflet. It paints already decoded imagery from the widest available view to the finest, requests a quick overview if needed and refines the visible map after a 165 ms pause. Only tiles intersecting the current viewport are requested. Recently decoded images stay in tab memory with a target of 128 on phones or 320 on larger displays, plus any additional tiles needed for the current frame. The browser also applies the provider's HTTP caching headers. No offline download or all-Brazil preload occurs.

At higher zoom levels the renderer checks the provider's tile availability grid. If the grid cannot be read, it requests the image with [blankTile=false](https://developers.arcgis.com/rest/services-reference/enterprise/map-tile.htm) and falls back through parent tiles when imagery is missing. This retains the full zoom range. Imagery has less detail where the provider has lower resolution. Marker positions stay in map coordinates regardless of imagery resolution.

With the United States selected, the basemap menu also has an optional weather radar overlay, off by default: the NEXRAD reflectivity mosaic of the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/docs/nexrad_mosaic/). With Brazil selected, it has a satellite cloud overlay instead: the GOES-East clean infrared band from [NASA GIBS](https://nasa-gibs.github.io/gibs-api-docs/), which shows cloud-top temperature. It cannot establish rain, and an area without color can still have heavy rain. Nothing is requested until an overlay is switched on. The browser then loads a small frame index and the tiles of the current view directly from the provider, every 5 minutes for radar and 15 for clouds. A label shows the time and age of the frame only while part of it is drawn in the view, and says when it is delayed, incomplete or unavailable, outside the area shown, or when the map is zoomed in too far (from zoom 11.5 for radar and 7.5 for clouds). A radar echo is measured aloft and is not rain at an address. The mosaics cover the contiguous states, Alaska, Hawaii and Puerto Rico, and a blank area can lie outside radar range. The overlays never trigger alerts or emails. See the [weather overlay evaluation](docs/WEATHER.md) for terms, measured latency and transfer sizes.

With Brazil selected, the same menu offers **INMET warnings**: weather forecasts of danger by area from the [National Institute of Meteorology](https://avisos.inmet.gov.br/), such as storms, heat waves and low humidity. Select a point on the map to see its warnings and their official text. They are not civil defense alerts and never send emails. See [the source notes](docs/SOURCES.md#inmet-warnings).

A coastal wave overlay sits in the same menu, also off by default. For Brazil it draws a 72 hour model forecast at 47 points off the coast and lists the periods above 2.5 m, one of the Brazilian Navy's warning criteria. It is a forecast and never an official warning. For the United States it draws the High Surf Warnings and Advisories issued by the NWS, which the public alerts layer omits because they come without a polygon. Zoom in for the height, period and direction of each point, and select one for its chart. The overlay never triggers alerts or emails. See [criteria, limits and sources](docs/SOURCES.md#coastal-waves).

## Animated map

Six original 36-frame Blender animations are served as WebP sheets. The map staggers playback and respects reduced motion. Zooming in reveals individual INPE satellite detections when the feed provides coordinates. Overlapping markers are thinned for legibility.

A deep teal river marks a gauge. A wider river with an amber warning triangle marks action, alert or flood stage. In Brazil the app compares each gauge with the mean of the seven preceding 24-hour windows, weighting each day equally and requiring at least four readings per day. The current observation is excluded. This short-term comparison is independent of the official flood thresholds. The gauge detail also states the change in cm over the six hours and over the last hour before the reading. If the level rose at least 10 cm, is still rising at its six-hour high and a straight line would reach the next official threshold within six hours, an optional experimental disclosure shows a time estimate. That is an extrapolation of past readings. It is not a forecast, and it never triggers an email. The [rate-of-rise study](docs/RIVER_RISE.md) gives the evidence and the limits.

At zoom 8 and above, the map requests reports for up to six nearby gauges plus any selected station. It highlights a local reach only if the gauge is above that mean or at alert or flood stage, with a matching river name and a reading within four hours. Only the gauge measures the level. The highlighted centerline is a location reference, up to 5 km along the river on each side of the nearest point. Channel position and station coordinates may be approximate. No inundation extent is inferred.

At zoom 8 and above, the gold disk at an outage marker shows the affected share of customers in the Brazilian distributor’s municipality report or the US county estimate. Its radius is 20 screen pixels times the square root of the share, so area is proportional. Select the marker for the percentage, including values too small to see. A count without a valid denominator gets no disk. Municipal and county totals have no geographic footprint and are excluded from proximity and warning-area matches. Copel can also supply individual incident locations.

Geowatch separates emergencies labeled rural before choosing the five most affected CPFL/RGE neighborhoods and before plotting Copel incidents. For these feeds, `n` excludes the separately reported `rural` count. The denominator remains all customers served by that distributor in the municipality. Searching for a municipality still shows rural-only reports for context. A missing rural classification does not establish an urban location. Enel and US county counts do not give that breakdown.

- [ANA hydrography](https://portal1.snirh.gov.br/server/rest/services/dados_abertos/Hidrografia/MapServer) provides candidate river lines in reaches.json.
- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide the additional centerlines in channels.json, distributed separately under ODbL 1.0. Coordinates are encoded as Google-style polyline strings at precision 5. Each station entry lists the river name, distance from the reported gauge in meters, length in meters and encoded line.
- [IBGE boundaries](https://servicodados.ibge.gov.br/api/docs/malhas?versao=3) provide simplified municipality outlines for the six states in the connected feeds.

## Country selection and US data

Country and interface language are independent. On first visit the app requests a two-letter hosting geolocation hint from `/api/country` using the request's country field or CF-IPCountry header. This response is private and uncached. An explicit US hint selects the United States. Other countries, missing hints, lookup errors and timeouts default to Brazil. A manual country selection takes priority on return visits. No external IP lookup is used. Treat the hint as a convenience only. The flag button changes the country, aborts the active browser data requests and starts a fresh page. Manual selections and per-country subscription credentials stay in browser storage. Only the selected country’s datasets and endpoints load. Both countries use the same basemap and marker artwork.

Select **Grid** to explore transmission infrastructure. Both countries show a 230 kV and higher overview. Zoom in for 100–229 kV regional lines and then 69–99 kV local lines. Filter by voltage or search for a city or endpoint. US searches also support counties and line owners. Coverage is partial. A gap does not establish a loss of power. See [sources and limits](docs/SOURCES.md#transmission-grid) for coverage. Neither grid reports live line outages.

Open a US river gauge for a 24-hour chart where NOAA has enough recent water-level measurements. All times are UTC. A missing chart does not remove the latest reading or the official thresholds.

US alert coverage includes the 50 states and DC. The initial viewport shows the contiguous states. AK and HI shortcuts jump to Alaska and Hawaii. Times are UTC. The browser requests fresh data every five minutes. An unavailable source is marked unavailable. US river comparisons against a local seven-day mean are unavailable.

- [NOAA National Water Prediction Service](https://mapservices.weather.noaa.gov/eventdriven/rest/services/water/riv_gauges/MapServer/0) supplies observed stages in feet. Two queries split readings with and without published flood stages. Measurements older than six hours are discarded. The wave denotes official action stage or flooding.
- [NIFC WFIGS](https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0) supplies wildfire origin points updated within 72 hours with no recorded extinguishment or 100% containment. Reports can lag.
- [NIFC WFIGS perimeters](https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters_Current/FeatureServer/0) supply a mapped outline for some of those incidents, joined by fire identifier. The outline appears from zoom 7 or when the incident is selected, and the marker stays at the origin point. Details give the perimeter's own mapping date, or the record's edit date when no mapping time is reported, and say when it predates the incident update. No acreage is shown for the outline, neither the source's stated polygon size, which often differs from the shape, nor a computed one. Outlines are generalized to about 100 m, parts smaller than that drop out and a smaller fire that survives is drawn at about that size. A mapped perimeter can lag the real fire edge. An outline is withheld, and the details say so, when its geometry cannot be read, when it is too small for that grid, when its area or extent far exceeds the incident's reported size or when the incident's origin lies more than 5 km outside its extent. An incident without a perimeter keeps only its origin marker. A missing perimeter says nothing about the fire's size. Email alerts use the origin point only.
- [NWS alerts](https://www.weather.gov/documentation/services-web-alerts) include active land alerts with explicit polygons. Tornado watches and county-only notices use icons. Generalized Census boundaries for UGC county codes help place the icons. Red shading is limited to explicit NWS warning and emergency polygons, with any interior exclusions preserved. Other zone-only alerts are omitted. Official text remains in English.
- [USGS earthquake feeds](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php) list magnitude 2.5 and greater events from the past seven days. The app keeps entries typed as earthquakes with an epicenter inside the generalized outline of the 50 states and DC or within about 300 km of it, so offshore and border events appear. Puerto Rico and other territories are not covered. Each earthquake is a ring whose diameter grows with magnitude, larger events on top. It does not outline where shaking was felt. Rings are drawn beneath the icons and place labels of the other layers and never move them. Where they overlap, a click opens the icon. The records list also opens an earthquake hidden by an icon and works with the keyboard, which the rings do not. Events above [USGS significance 600](https://earthquake.usgs.gov/earthquakes/browse/significant.php) get a heavier outline and come first among earthquakes in the list and in Highlights. The others rank by magnitude less one unit per week of age. The list shows the first 200 and finds the rest by place name. USGS can revise or delete an entry, and smaller earthquakes are not listed. There is no earthquake email. Geowatch does not provide tsunami warnings. Use [tsunami.gov](https://www.tsunami.gov/) and the National Weather Service.
- [US Census Bureau](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html) supplies the 2025 place gazetteer and 2024 generalized state boundaries.

- [Power Out Map](https://poweroutmap.com/api/) provides unofficial county estimates and its top 100 utility reports. [MassOutage](https://massoutage.com/developers) provides separate utility reports and a fallback for counties without a Power Out Map result. The two estimates are never added. Their collection times and coverage differ. County totals are shown at a reference point. Percentages use only valid customer totals from the same Power Out Map county reading. MassOutage’s individual utility counts cannot establish a county denominator. A statewide provider figure is never assigned to a county.
- [Georgia Power](https://outagemap.georgiapower.com/) and [Georgia EMC](https://georgiaemc.com/page/outages) are linked for confirmation. Georgia Power Co, EIA 7140, also appears as Georgia Power (Southern Co) in Power Out Map. Access to the official outage map can be geographically restricted.
- [EIA-861](https://www.eia.gov/electricity/data/eia861/) identifies utilities in the 2025 service territory file. A directory entry is not evidence that a provider reports live outages.

## Optional marker rendering

The prebuilt animations are included. To recreate them, run the following from the project root with Blender on your PATH and Node.js installed.

```sh
mkdir -p frames variants
blender -b -t 6 -P art/render.py -- 0 36 192
npm install --no-save sharp
node art/pack.mjs
blender -b -t 6 -P art/channel-render.py -- 0 36 232
blender -b -t 6 -P art/alerts-render.py -- 0 36 232
node art/river.mjs
node art/alert.mjs
blender -b -t 6 -P art/tornado.py -- 0 36 232
node art/tornado.mjs
node scripts/assemble.mjs
```
