# Data centers: source assessment

Checked on December 25, 2026 for [#46](https://github.com/Tokens4Humanity/geowatch/issues/46). Research only: no data was added to the app.

## Recommendation: no-go

Do not add data centers to the map, or a demand figure per region, for now.

1. **No open source reviewed here reports the electricity each data center uses.** What exists is estimated capacity, requested connections or modeled state totals.
2. **The two countries cannot be compared.** For Virginia there are estimates of existing capacity. For São Paulo the official file lists connection requests and has no megawatts.
3. **The source with the widest facility list has restrictive terms.** PeeringDB does not allow its data to be reproduced without permission, except for approved internet operations.
4. **A marker would suggest a grid connection that no source supports.** None of the files reviewed gives a verified link between an operating data center and a plant or line.

Look again if one of these appears: measured demand by state or utility in open data, a Brazilian official file with megawatts and project stage under an open license, or written permission from PeeringDB.

## What the numbers mean

| Term | Meaning | Where it appears |
| --- | --- | --- |
| Reported demand | Electricity measured or billed | Not found per data center. EIA publishes state sales by sector, and data centers are mixed with other customers. |
| Estimated demand | Consumption modeled from capacity or equipment | EPRI by state, LBNL for the US |
| Rated capacity | The most the equipment is designed to draw. IT capacity leaves out cooling. | Epoch AI by campus, EPRI by state |
| Requested connection | What a developer asked the grid for. It may never be built. | MME and ONS in Brazil |
| Missing | No value published. It does not mean zero. | PeeringDB for power. The ONS and MME files for megawatts. |

Capacity is not consumption. EPRI saw peaks of 62% to 80% of nameplate capacity in its facility sample. LBNL says it is hard to convert one into the other without more data.

## Source matrix

| Source | Coverage | Freshness | Power field | Reuse |
| --- | --- | --- | --- | --- |
| [Epoch AI](https://epoch.ai/data/ai-data-centers) | 101 large AI campuses: 79 in the US, none in Brazil. Epoch estimates that it covers 44% of global AI computing. | Updated December 22, 2026 | Estimated IT and total capacity, from satellite images, permits and company statements. Epoch says 80% of its IT estimates are within a factor of 1.4. | CC BY 4.0 |
| [PeeringDB](https://www.peeringdb.com/) | Facilities where networks connect. Entries are voluntary, and private campuses may be absent. | Each record has its own update date | None. Two optional fields describe voltage services and separate substations. They are not demand. | [Policy](https://www.peeringdb.com/aup): no reproduction or bulk sharing without permission |
| [EPRI, Powering Intelligence 2026](https://powering-intelligence.epri.com) | US states. Includes cryptocurrency mining. | February 2026, with 2024 as the last estimated year | Estimated IT capacity and consumption, with 2030 scenarios. Built from commercial trackers and announcements. | All rights reserved. Cite, do not import. |
| [LBNL, 2025 Update](https://escholarship.org/uc/item/33m6w3x0) | United States | June 2026 | Modeled consumption | CC BY 4.0 |
| [EIA](https://www.eia.gov/todayinenergy/detail.php?id=67664) | US states | Annual, with preliminary monthly data | Measured sales by sector, not by data center | Reuse policy not reviewed here |
| [ONS list](https://www.ons.org.br/AcervoDigitalDocumentosEPublicacoes/Lista%20de%20solicita%C3%A7%C3%B5es%20Art%2012%20PNAST%20-%20sem%20MUST%201.pdf) and [MME file](https://www.gov.br/mme/pt-br/assuntos/secretarias/sntep/acesso-rede-basica) | Large consumers that asked to connect to the Brazilian transmission grid. Smaller sites on distribution networks are outside it. | One-time list for a December 2025 decree | None. The files give project, type, municipality and, at ONS, request status. | No license found in the files. The MME website footer states CC BY-ND 3.0. |

**Could not be read:** the MME access panel asks for a login, and the CCEE open data portal blocked the request. EPE has announced a panel on data centers in distribution networks, but its address was not found. These could change the picture for Brazil.

## Sample regions

### Virginia, United States

| Source | What it shows |
| --- | --- |
| Epoch AI | 7 campuses with 1,044 MW of estimated current IT capacity |
| EPRI | 5,917 to 6,817 MW of IT capacity in 2024, for data centers of all sizes |
| PeeringDB | 85 facilities, 36 of them listed in Ashburn |

- **Overlap:** the same place can appear in Epoch and PeeringDB, but they share no identifier. One Epoch campus can hold several buildings, and one building can hold several PeeringDB facilities. The counts cannot be added.
- **Projects:** three of the seven Epoch campuses also have future capacity in the timeline file. Current and future values must stay separate.
- **Gap:** the Epoch figure is a small part of EPRI’s. They differ in date and scope, so the difference is not a count of missing sites.

### São Paulo, Brazil

| Source | What it shows |
| --- | --- |
| Epoch AI | No campus |
| PeeringDB | 107 facilities, 41 of them listed in the city of São Paulo |
| ONS list | 21 data center processes: 18 admitted and 3 with no request made to ONS |

- **Overlap:** PeeringDB lists places where networks connect today. The ONS list shows requests, not operating sites. No shared identifier links them.
- **Process is not project.** One process can hold several requests, and one developer can file several processes. [Press coverage](https://cenarioenergia.com.br/2026/02/03/ons-valida-43-pedidos-de-acesso-a-rede-basica-e-confirma-corrida-de-datacenters-por-conexao-ao-sin/) of the same list counts 20 requests and 3,914 MW in the state. The megawatts are not in the file.
- **Requests are not demand.** Nationwide, 30 of the 67 data center processes in the list had no request made to ONS, and 3 were canceled.

## If this is reopened

- Show a state or region, never a facility, with the source, date and type of number next to the value.
- Keep operating, under construction and requested apart. Never add them.
- Never connect a data center to a plant or line by distance.
- Never feed alerts.

## How it was checked

- **Epoch:** counts and sums from [`data_centers.csv`](https://epoch.ai/data/data_centers/data_centers.csv) and [`data_center_timelines.csv`](https://epoch.ai/data/data_centers/data_center_timelines.csv), selecting Virginia by address.
- **PeeringDB:** one API request per region, `fac?country=US&state=VA` and `fac?country=BR&state=SP`. Only the totals above were kept. The state is typed by whoever registers the facility, so some may be missing.
- **ONS:** the 94 processes in the PDF, counted by type, state and status.
