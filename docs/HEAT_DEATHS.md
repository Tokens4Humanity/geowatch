# Deaths on the hottest days in 510 regions of Brazil

How many more people than usual die on very hot days, region by region?
This note records how the question was answered, what the answer is and what it cannot say.

On the hottest 3% of days from 2008 to 2025 and on the day after each, 8.0% more people died than usual for the time of year (95% range 6.7% to 9.3%).
Of the 510 regions of the [heat map](https://geowatch.cc/br/heat), 309 have a clear rise, 41 have no clear rise and for 160 we cannot tell.
A count by Eduardo-Ferraz, with separate code, gives 7.8% for the country, and [the same words in 92% of the regions](#a-count-by-someone-else), under the limit of 95% set before.
January to June 2026 stayed closed until everything was decided, and does not confirm the rise: the regions with a clear one had +6.0%, but with only two hot days each the range goes from -20% to +40%.
No person has checked these results yet.

![Map of Brazil with 510 regions. Rises of 10% or more are in Rio Grande do Sul, the interior of São Paulo and Goiás. Salvador, Fortaleza, Belém and most of Pará have no clear rise. Large parts of the Central-West, Paraná and the Northeast are marked as cannot tell](heat-deaths-map.png)

The question and the first answers come from [discussion 18](https://github.com/orgs/Tokens4Humanity/discussions/18).
[PAMF2](https://github.com/PAMF2) counted the deaths on hot days in Rio de Janeiro and 13 other capitals, and [Eduardo-Ferraz](https://github.com/Eduardo-Ferraz) in Rio and six more.
This study starts from their counts and scripts.
igmarinelli asked there for several summers, and for the chart with the days that follow.

## Places with no clear rise

The regions of six state capitals have no clear rise:

- Salvador and Fortaleza
- Belém and São Luís
- Recife and Vitória

If there was one, it was likely under 5%.
This does not mean that heat does no harm there.
In the public count of the city of Salvador alone, from 2012 to 2025, the rise was +1.9% (-0.2 to +4.1).
For its whole region and all the years it is +2.0% (+0.4 to +3.6), which is still inside the error of the method.

## The days after

![Five charts, one for each part of Brazil, with the deaths above the usual on the hot day and the seven days after. The hot day is 4% above in the North, 5% in the Northeast, 12% in the Central-West and Southeast and 13% in the South. Most later days are inside what chance gives](heat-deaths-days.png)

Some of these deaths could have come a few days later anyway.
If so, the following days would have fewer deaths than usual.
One model with the season, the day of the week and holidays adds up the effect of a hot day over the next three weeks, in percent of the usual deaths of one day:

| Part of Brazil | Hot day and the next | First 7 days | 21 days |
| --- | ---: | ---: | ---: |
| Central-West | +8.6 ± 1.7 | +19.9 ± 2.9 | +21.4 ± 4.0 |
| Southeast | +12.3 ± 1.6 | +18.0 ± 4.8 | +15.8 ± 5.2 |
| South | +13.2 ± 2.0 | +15.7 ± 5.1 | +13.6 ± 5.1 |
| Northeast | +4.6 ± 0.8 | +7.8 ± 1.3 | +6.9 ± 2.3 |
| North | +4.6 ± 1.9 | +4.8 ± 2.7 | +3.7 ± 3.8 |

In four parts, the three weeks that follow did not fully make up for the extra deaths.
In the North we cannot tell.

## How it was counted

[The rule](experiments/heat-deaths/protocol.md) was public before the deaths of any new place were opened, with the changes made later and their reasons.

- **Hot day:** the hottest 3% of the days of each region, about 11 a year, by the highest temperature of the day.
- **Usual:** the average of the ordinary days up to 60 days before and after, moved to the place of the day in the season.
- **Left out:** March 2020 to March 2022.
- **Small regions:** a region shows its own number when its range is at most 5 points to each side. If not, it shows the number of its intermediate region of IBGE, or of its state. 33 of the 309 rises are of the region itself, 183 of the intermediate region and 93 of the state.
- **Chance highs:** each number is drawn toward those of the same intermediate region and state. This told the later years better than the region's own count or one number for the country.

[heat-deaths.csv](heat-deaths.csv) has one line for each region and [heat-deaths-days.csv](heat-deaths-days.csv) the days after for each area.
[heat-deaths-own.csv](heat-deaths-own.csv) has the count of every region, intermediate region and state before it borrows from others, for a comparison with other counts. It also has the count with the middle days of a run of hot days counted twice, as in the first rule.

## What was done to make it fail

| Test | Result |
| --- | --- |
| Count again Rio and the 13 other published capitals with new code, by the rule published there | Rio and the six together are the same to 0.1 point |
| The same dates in years when they were not hot | 0.0% (-0.3 to +0.3) |
| The day before a hot day | +3.0% (+2.4 to +3.6), and the first hot day +6.0% (+5.4 to +6.6) |
| The hot dates moved by one to three years | From -0.2% to +0.5% |
| The hot dates moved by one to four weeks | From -1.2% to +0.8% |
| The hot dates of a region more than 1,000 km away, three draws | From -0.1% to +0.6% |
| Regions with a clear rise by 2018, seen from 2019 to 2025 | +8.4% (+5.7 to +11.2) |
| Do regions that differ by 2018 inside a state still differ later? | Slope 0.76 (0.50 to 0.97). The largest of 200 shuffles is 0.29 |
| Invented deaths with a known answer | The ranges called 95% hold it in about 91% to 96% of the regions |
| A second method, with the day of the week and holidays | Dropped 71 regions |
| Without November 2023 | +7.6% (+6.5 to +8.8). Dropped 7 regions |

A separate agent tried to knock the first run down.
It found that days in a row were counted twice, which made the rise 9.2%, and that borrowing alone made some rises look clear.
Both are corrected, and [the first run](experiments/heat-deaths/first-run.csv) is kept.

Another agent wrote its own code from the rule alone, without seeing this code or its results.
It gives almost the same number for the country, +7.9% (+6.6 to +9.3).
All the 309 rises here are rises in its table too.
Salvador is the one place above where it says otherwise: +2.4% (+0.8 to +3.9), which the rule as first written calls a rise.
It also found that the test of the same dates can hardly fail, because those dates help to make the usual.
So the tests with moved dates keep the false hot days out of the usual, as the real ones are.
All of this was done by one family of AI model, with the same files, so the counts can share mistakes.

### Are the dates right?

PAMF2 [read the code](https://github.com/Tokens4Humanity/geowatch/pull/93#issuecomment-8294983669) and asked for the day before a hot day.
If the temperature had been written one day late, the day before would have the rise of the hot day.
It has half of it: +3.0%, against +6.0% on the first hot day.
The day before is warm too, and other days as warm, with no hot day near, have +3.4%.
So its own heat explains it.
With every temperature moved one day late on purpose, the day before goes up to +5.8%.

In the North the two days cannot be told apart: +3.3% (+1.3 to +5.2) the day before and +2.3% (0.0 to +4.8) on the first hot day.
There the dates were checked without the deaths.
In all the 396 regions with a station close by, 37 of them in the North, the daily changes of ERA5-Land follow those of the station best on the same day, and not one or two days before or after.

### What the moved dates do not see

[moved.py](../scripts/heat_deaths/moved.py) repeats all of this: the day before, the two thermometers and the three tests with moved dates.
On invented deaths with no rise, but 3% fewer from the 4th to the 10th day after a hot day, the count gives a false +0.8%, as PAMF2 had found.
The dates moved by years do not show it.
The dates moved one week later do: -2.8% there, and -0.2% in the real deaths.
Two to four weeks later, the real deaths are 0.8% to 1.2% under the usual, and we do not know why.
So the count can be wrong by about one point, and for that a clear rise has to start above +1%.
No test with moved dates can see something that comes on the same days as the heat, like smoke or dry air.

### Other choices

| Other choices | Country |
| --- | ---: |
| 28 days each side | +8.0% |
| Without the step of the season | +7.2% |
| The hottest 5% of days | +6.9% |
| Heat index in place of temperature | +7.0% |
| The warmest nights | +6.4% |
| Only to 2023 | +8.6% |
| Only the regions whose temperature was checked | +7.8% |
| ERA5-Land in every region | +8.0% |
| People aged 65 or more | +10.1% |
| Deaths at home | +11.4% |

## A count by someone else

Eduardo-Ferraz [counted again](https://github.com/Eduardo-Ferraz/geowatch/blob/7ae9419/heat-map/RESULTS.md) with separate code, from the public rule.
How they read the rule, and [what would count as agreement](https://github.com/Eduardo-Ferraz/geowatch/blob/19cef62/heat-map/READING.md#when-the-two-counts-agree), was public before any new death was opened there.
The comparison is of the count of each area before it borrows from others.

| Limit set before | Found at first | After the corrections below |
| --- | --- | --- |
| The country within 0.5 points | **Yes:** 7.9% here, 7.8% there | **Yes:** 8.0% here, 7.8% there |
| The same words in 95% of the regions | **No:** 90.4% | **No:** 92.2% |
| The same area shown in 95%, without those near the limit of 5 points | **Yes:** 100% | **Yes:** 100% |

The table is for each day counted once and a rise that starts above +1%, as on the page.
With the rule as first posted, the country has 9.3% here and 9.1% there, and the words are the same in 92.7% of the regions, at first and after the corrections.

The comparison showed three errors here, all in the stations.
For 31 December, which is in the files of two years, the highest temperature was the average of two parts of the day.
And a day with a single reading counted as a day measured.
A day now needs 20 readings.
With these two corrected, the words were the same in 91.2%, and four regions went to "cannot tell":

- Itaituba and Oriximiná
- Cabo Frio and Iguatu

The third was the position of the stations, and Eduardo-Ferraz found it in the region of Pombal.
INMET corrected many positions in the files from 2019 on, and this count used the median of all the years, which was often the old one.
The station used for that region was A333, called São Gonçalo in the files of INMET.
The older files put it beside another city, 47 km from the main city of the region.
The newer files put it in the district that gives it its name, 57 km away, which is outside the limit of 50 km.
The [official list of INMET](https://apitempo.inmet.gov.br/estacoes/T) has the newer position and one start date, in 2007.
The readings have no break in 2019, in temperature or in pressure, so the station did not move.
Of the 642 stations that are also in that list, the median put 33 more than 10 km from it, and the newest file puts none.
The newest position is now used.
It changes the temperature of four regions, Pombal among them, and only the check of 11 more.
The area of Patos, with five regions, went from "cannot tell" to a rise of 5%.
They had a rise in the first run, as the rule asks, and the other count has +6.1% there.

Most of what still differs is in the choices that the rule left open:

- **Close to a limit.** Of the 40 regions with other words, 26 have a range that ends within half a point of +1% or +5% in one of the counts.
- **The season.** Here it is three waves a year, and there an average of 31 days. With theirs, this count gives +7.85% for the country, and the other one has +7.84%.
- **The stations.** 57 regions use one in each count, 48 of them the same regions. There, each of nine years needs 300 whole days. Here, nine years of whole days are enough, in any years. With their rule, none of the 510 answers of the page changes.

With their season, their way of making the range and their rule for the years, the words are the same in 94.5% of the regions, still under 95%.

Eduardo-Ferraz then [did the opposite](https://github.com/Eduardo-Ferraz/geowatch/blob/e689657/heat-map/COMPARISON.md), with the choices of this count in their own program.
It used the table from before the positions were corrected:

| Choices of this count put there | Country | Same words |
| --- | ---: | ---: |
| None | +7.84% | 91.2% |
| The season | +7.97% | 91.8% |
| How a station is chosen and its missing days are filled | +7.86% | 95.7% |
| Both | +8.00% | 96.9% |

So the differences between regions come almost all from the season and the rule for the stations.
This test was made after both results were seen.
It explains the difference and does not replace the comparison planned before, where the limit of 95% was not met.

**The four regions around Campina Grande need care.**
Here they have a rise of 4%, and in the other count they have no clear rise.
It comes from one thermometer: in Campina Grande, 59% of the hottest days of the best station are also in ERA5-Land here, and 61% there, and the limit to use a station is 60%.
With ERA5-Land, this count gives +0.3% for Campina Grande in place of +4.3%.

For the answers on the page, 301 of the 309 rises are also a rise there for the same area, and all the 41 with no clear rise are the same.
Borrowing and the tests that remove a number were not repeated there.

## The temperature

One point in each region, in its main city, from [ERA5-Land](https://registry.opendata.aws/open-meteo/).
In the seven capitals repeated first, it gives +9.9% and the stations of INMET +10.3%.
It misses the hottest days in part of the coast and of the dry Northeast, so 57 regions use their nearest station.
For 114 regions no station with nine years of whole days was found within 50 km, and the column `temperature` marks them.
The position of a station is the one in its newest yearly file.

The regions with a station have a smaller rise, and the thermometer is not the reason.
PAMF2 asked for the count with ERA5-Land in every region.
In those 57 regions together it gives +2.7% (+1.9 to +3.5), and the stations give +3.0% (+2.1 to +3.9).
Most of them are in the Northeast and the North, where the rise is smaller.
They also have more hot days, 187 on average against 171.
One reason is that stations are read to a tenth of a degree, and every day that ties with the limit counts as hot.
Salvador has 230 because 57 days are exactly at its limit, and because only 5 of its hot days were in the two years of the pandemic, which are left out.

With ERA5-Land everywhere, 29 of the 510 answers would change, and 296 regions would have a clear rise in place of 309.
None would be a rise that the first run did not have.
Salvador would go from no clear rise to +3.6% (+1.8 to +5.4), and Campina Grande from a rise to no clear rise.
This is a comparison made after the results were seen, so the rule of the page stays.

The live map reads another model, ICON.
It agrees with this record on which days are the hottest in 439 regions, in its archive of short-range forecasts.
Forecasts of several days ahead were not tested, so the page does not say that a coming day is one of the hottest.

## What this cannot say

- **It is a record of the past.** It does not say how many people will die on a coming day, and nothing here sends an alert.
- **It does not show that heat caused each death.** Smoke and dry air come with heat in much of the country and are not separated.
- **A number of a state is not the number of each region in it.** Inside a state, regions differ by about 2 to 4 points.
- **"We cannot tell" is not "no risk".** In 2019 to 2025 the regions marked so by 2018 had a rise too, of 5.5%. Of the 160, 62 were dropped because the second method, as first written, did not agree. Most of them show a rise in both methods, of different sizes.
- **Mato Grosso do Sul.** It has one of the largest rises, +13% in the second count, and still no number here, because its range is wider than the rule accepts.
- **Late records.** Deaths of 2024 and 2025 may still be revised.

## Sources and terms

- **Deaths:** [SIM](https://dadosabertos.saude.gov.br/dataset/sim), Ministry of Health, CC BY. 24,065,227 deaths of residents, without the 58,239 with no known municipality. It has one row for each death. The files and the daily counts are not in this repository, and no total here is under 100 deaths.
- **Temperature:** ERA5-Land, Copernicus Climate Change Service, and ICON, German weather service (DWD), both from the [public archive of Open-Meteo](https://github.com/open-meteo/open-data), CC BY 4.0.
- **Stations:** [history of INMET](https://portal.inmet.gov.br/dadoshistoricos). The page states no license. No reading is copied here.
- **Regions and people:** IBGE.

## To repeat it

The code is in [scripts/heat_deaths](../scripts/heat_deaths).
It needs Python 3.12 with `numpy scipy pandas pyarrow duckdb matplotlib omfiles s3fs`, about 3.5 GB of public files and no account.
Put the yearly files in `DATA/sim` and `DATA/inmet`, as the top of each script says, and run in this order, for each year where it applies:

```
python deaths.py DATA 2008 --all
python stations.py DATA 2008
python grid.py DATA era5 year_2007 chunk_904   # years to 2021, then chunks to 991
python weather.py DATA
python measured.py DATA
python study.py DATA OUT --open
python publish.py OUT ../../docs
python own.py DATA ../../docs/heat-deaths-own.csv
python moved.py DATA
python draw.py OUT ../../docs
```

`python study.py DATA OUT --invented` runs the same steps on invented deaths, without any file of SIM.
`python moved.py DATA --invented` does the same for the tests with moved dates.
`python study.py DATA OUT --grid` counts with ERA5-Land in every region.
