# Deaths on the hottest days, region by region: the rule before the count

Written on January 1, 2027 by an AI model (Claude Opus 5.6) for [discussion 18](https://github.com/orgs/Tokens4Humanity/discussions/18).
No person has checked it.
The date of the commit on GitHub shows when it was public.
Any later change goes under [Changes](#changes), with the reason.

The question comes from that discussion.
[PAMF2](https://github.com/PAMF2) and [Eduardo-Ferraz](https://github.com/Eduardo-Ferraz) counted deaths on hot days in Rio de Janeiro and in other capitals, and this builds on their counts and scripts.
igmarinelli asked for several summers, and for the deaths on the hottest days and the days after next to the usual range for that time of year, before any number goes on the map.

## What was already known

- **Deaths opened before this rule:** only those of residents of the 14 capitals that PAMF2 had published: Rio de Janeiro, São Paulo, Belo Horizonte, Curitiba, Brasília, Salvador, Fortaleza, Belém, Campo Grande, Porto Alegre, Cuiabá, Goiânia, Manaus and Teresina. They live in 14 of the 510 regions. The files of the whole country were downloaded, and the program that reads them was given only those 14 codes.
- **Repeated first.** Separate code gives the published results: Rio +10.8% on 144 hot days and +10.4% on 138 without November 2023, and the six capitals of Eduardo-Ferraz +10.6% with 28 days each side and +10.8% with 60. The code is [repeat.py](../../../scripts/heat_deaths/repeat.py).
- **Invented deaths.** The method was tried on invented deaths with a known answer, over the real temperature and the real number of people of the 510 regions. That set the limits below.
- **Temperature against the stations.** In the seven capitals repeated first (Rio de Janeiro, Campo Grande, Porto Alegre, Cuiabá, Goiânia, Manaus and Teresina), ERA5-Land gives +11.4% (+8.7 to +14.2) and the stations of INMET +11.2% (+8.8 to +13.7), with the same deaths from 2012 to 2025. In Salvador and Fortaleza it does not pick the same days: only 55% and 43% of the hot days of the station are hot days there, one day before or after. In Salvador it showed +3.9% (+1.6 to +6.3) where the station shows +1.6% (-0.6 to +3.8).
- **The rule for the temperature came from that.** It was written after seeing those 14 capitals, and before the deaths of any other place. With it, Salvador gives +1.7% (-0.7 to +4.1) and Fortaleza +0.7% (-1.4 to +2.9). The other 12 do not change.

The limit of precision was chosen on ten sets of invented deaths, in which a quarter of the states had no rise:

| Limit, points to each side | Own number | Intermediate region | State | Cannot tell | Clear rise | Of them false | Real rise not clear | Range holds the true value |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 | 50 | 311 | 140 | 9 | 336 | 7 | 26 | 90.7% |
| **5** | 97 | 343 | 69 | 1 | 334 | 7 | 33 | 91.0% |
| 6 | 157 | 324 | 29 | 0 | 327 | 7 | 38 | 90.8% |
| 8 | 292 | 212 | 6 | 0 | 308 | 6 | 54 | 92.2% |
| 10 | 389 | 121 | 1 | 0 | 293 | 5 | 66 | 93.2% |

Counts are regions, out of 510.
Five points is used because the page says "no clear rise" only when the range ends below +5%.
The ranges called 95% held the true value in about 91% of the regions, so they are a little narrow.

## Places and sources

- **Places:** the 510 immediate regions of IBGE on the [heat map](https://geowatch.cc/br/heat), with all their municipalities. None enters or leaves after its deaths are opened.
- **Deaths:** SIM, Ministry of Health, [one record for each death](https://dadosabertos.saude.gov.br/dataset/sim), CC BY. Residents of the region, by date of death, all causes, January 2008 to December 2025. Deaths without a known municipality are left out and counted.
- **Temperature:** ERA5-Land, from Copernicus, hourly, from the [public copy of Open-Meteo](https://registry.opendata.aws/open-meteo/), CC BY 4.0. Each region has one point, the cell nearest to its main city. That is the city whose forecast the live map shows.
- **Where ERA5-Land misses the hot days:** it is compared with the [stations of INMET](https://portal.inmet.gov.br/dadoshistoricos) within 50 km of the main city that have at least nine years of readings. If the best of them has fewer than 60% of its hottest 3% of days also among the hottest in ERA5-Land, one day before or after, the region uses its nearest station. Days without a reading take ERA5-Land moved to the scale of the station. This needs no deaths and is already decided: 342 regions use ERA5-Land, 58 use a station, and 110 have no such station and use ERA5-Land without this check. The table of the study names them.
- **Left out of every count:** March 2020 to March 2022, because of the pandemic.

## The count

1. **Hot day:** the hottest 3% of the days of that region from 2008 to 2025, by the highest temperature of the day, on its own clock. That is about 11 days a year.
2. **Ordinary day:** not hot, and not within three days after a hot day.
3. **Usual deaths of a day:** the average of the ordinary days up to 60 days before and after it, at least 20 of them. That average is moved to the place of the day in the season of its state, which comes from the ordinary days of all years.
4. **The number:** deaths on each hot day and the next one, over the usual deaths of the same days.
5. **Range:** 95%. Whole calendar months are drawn again 2,000 times, the same months in every region, because one heat wave or one epidemic covers many. If plain counting of the deaths gives a larger error, that one is used.

The two published counts do not have the step of the season.
It is here because on invented deaths the average without it came out about one point too low when the hot days fell in the months with fewest deaths.
Both versions will be reported.

## Which number a region gets

A region shows the count of the smallest area that is precise enough: first the region itself, then its intermediate region of IBGE, then its state.
Precise enough means that the 95% range of the area's own count is at most 5 points to each side, with at least 100 deaths seen.
The page names the area.
If not even the state is precise enough, the page says that we cannot tell.

With hundreds of regions, some look high or low by chance.
So the number shown is the count of the area after it borrows from others.
Six ways are compared: one number for the country, one for each state, one for each intermediate region, the region's own count alone, the region drawn toward its intermediate region and state, and the region drawn toward its neighbors by distance.
Each one learns from 2008 to 2018 and is scored on January 2019 to February 2020 and April 2022 to December 2025, by Poisson deviance summed over the 510 regions.
The lowest wins.
If one of the last two wins, it is the one used for the regions.
If one of the first three wins, the regions do not get numbers of their own: every region shows the number of that area.
If the region's own count alone wins, the first of the last two in the ranking is used, because a count alone has no protection against chance.

## What the page may say

| The range | The page |
| --- | --- |
| Is all above zero | More people died than usual, with the number and the range |
| Starts at zero or below and ends below +5% | No clear rise |
| Anything else, or no area precise enough | We cannot tell |

## What would make a number go

A number becomes "we cannot tell" when any of these is true.

- **The second method disagrees.** One model with the season, the day of the week, holidays and the level of each year gives the same area a value outside the 95% range of its own count, before it borrows.
- **One month carries it.** Without November 2023 the rise is no longer clear.

Two tests on the years kept out decide if a region may have a number of its own.
What the years 2008 to 2018 say is compared with 2019 to 2025, without the pandemic.

- **The labels hold.** The regions with a clear rise by 2018 have, together, a range above zero in the later years.
- **The differences hold.** The slope of the later rises on the earlier guesses has a 95% range above zero. A slope of 1 is perfect and 0 means that the earlier differences were chance.

If one fails, both are repeated with the states, and every region shows the number of its state.
If one fails again, the page shows only the number of the country, and names it so.

No number of any size goes on the page if **the same dates of the calendar, in years when they were not hot, show a rise or a fall** of more than 1.5% for the country.
Then the count itself is biased.

January to June 2026 stays closed until everything else is decided, and is opened once.
It comes from the second preview of that year, so it cannot choose anything.
If the regions with a clear rise do not have a rise together there, the study says so in its first paragraph.

## Deaths brought forward

Two days cannot tell extra deaths from deaths that would have come a week later.
The second method is fitted again with one term for each day from 0 to 28 days after a hot day.
The sum up to 21 days decides the words, for each of the five parts of the country:

- its range is above zero: the page may say that the following three weeks did not make up for the extra deaths;
- its range includes zero: the page says that we cannot tell if some of these deaths would have come within weeks.

## Other choices, reported whatever they show

28 days each side; no step of the season; the hottest 5% of days; the heat index in place of plain temperature; the warmest nights; without November 2023; only the 400 regions whose temperature was checked; only to 2023, because later records may still be revised; people aged 65 or more; deaths at home.
They do not choose the number on the map.

## Before the page calls a coming day hot

The live map reads the ICON forecast and not the temperature used here.
For each region the page may use a limit in the temperature of ICON only if, in the years when both exist, the days that ICON puts in the hottest 3% are at least 60% the same as those of the temperature used here, one day before or after counted as the same.
Otherwise the page does not compare the forecast with the past in that region.

## Second count

Another agent of the same model writes its own code from this file alone and compares at the end.
A third one tries to knock the result down.
They can share mistakes with the first, because the sources and the family of the model are the same.

## What stays private

SIM has one row for each death.
Those files and the daily counts stay on the computer that ran this.
Only totals of many years are published, and none under 100 deaths.

## What this cannot say

- It does not show that heat caused each death.
- It is a record of the past. It does not say how many people will die on a coming day.
- One point is not the whole region, and ERA5-Land does not see the heat of a dense city.
- Smoke, humidity and poverty are not separated.

## Changes

The rule above is as it was before the deaths were opened, at [commit 76fd6de](https://github.com/tupizz/geowatch/blob/76fd6ded7f84369998bcfd8de40d11b17c66e606/docs/experiments/heat-deaths/protocol.md).
It was run once like that, and [first-run.csv](first-run.csv) has what came out: 391 regions with a rise, 18 with no clear rise and 101 where we cannot tell.
Then a separate agent tried to knock that result down.
The changes below came after seeing the deaths, on January 1, 2027.
None may create a rise: a region that had none in the first run cannot gain one.

1. **Each day counts once.** In a run of hot days, the middle ones were counted twice: as a hot day, and as the day after another. Counted once, the rise of the country goes from +9.2% to +7.9%.
2. **A rise starts above +1%.** Dates that were not hot gave up to one point above or below the usual, so a range that starts at +0.3% proves nothing. The range of the area's own count, before it borrows, must start above +1% too. In the first run, 32 regions had a rise only after borrowing. With both ranges ending below +5% the page says "no clear rise".
3. **The second method is fitted in each region and then averaged.** For a state, it was fitted on the share of the state that was hot, which follows the days when almost the whole state is hot. Those days are worse, so it came out higher and dropped areas where both methods show a rise. The 61 regions that it dropped in the first run stay dropped.
4. **The way of borrowing is the one chosen in the first run**, the region drawn toward its intermediate region and state. With each day counted once, the other one of the last two is ahead by a difference that chance explains.
5. **One test was added.** The test of the labels passes even with the regions shuffled, because the whole country has a rise. The slope is now also measured inside each state. It opens no number.
6. **The page does not compare a coming day with this record.** ICON passes the test above in 438 of the 510 regions, but that test uses its archive of short-range forecasts and not forecasts of several days ahead. Beside a count of deaths, such a comparison would also read as an alert.

January to June 2026 was still closed when the six changes above were published.
The next two came after it was opened, and after [the count of Eduardo-Ferraz](https://github.com/Eduardo-Ferraz/geowatch/blob/7ae9419/heat-map/RESULTS.md) was compared with this one.

7. **The readings of the stations are corrected.** The highest temperature of 31 December was the average of two parts of the day, because the yearly files are in UTC and that day is in two of them. And a day with a single reading counted as a day with a reading. A day now needs 20 readings, and nine years of readings are nine times 365 of those days, in any years. This was decided before its effect on the deaths was seen. Now 336 regions use ERA5-Land, 59 use a station and 115 have none. The country goes from +7.9% to +8.0%, four regions go to "cannot tell" and none gains a rise.
8. **The position of a station is the one in its newest yearly file.** It was the median of all the years, and INMET corrected many positions from 2019 on. Eduardo-Ferraz found it in Pombal, after the two counts were compared. The newest positions agree with the official list of INMET. The choice was made from that list, the height of the ground and the readings, before the count was run again. Now 339 regions use ERA5-Land, 57 use a station and 114 have none. The country stays at +8.0%. The five regions of the area of Patos go from "cannot tell" to a rise, which they had in the first run.

The next three came after [the review of PAMF2](https://github.com/Tokens4Humanity/geowatch/pull/93#issuecomment-8294983669).
None changes the answer of a region.

9. **Each day counts once in the two checks that still followed the first rule.** They are the comparison with the stations and the choice of the limit on invented deaths, at the top of this page, which stay as they were. Counted once, the seven capitals give +9.9% (+7.6 to +12.3) with ERA5-Land and +10.3% (+8.2 to +12.4) with the stations. The city of Salvador gives +4.2% (+1.8 to +6.7) and +1.9% (-0.2 to +4.1). On the invented deaths, a limit of five points gives 97 regions their own number, 355 that of the intermediate region and 59 that of the state. Of the 359 clear rises, 9 are false, and the range holds the true value in 90.9%. The reasons for the choices stay the same.
10. **The count of 2026 reads nothing after 30 June.** It also read July, for the usual deaths of May and June. In the file used here July 2026 has 9% fewer deaths a day than June. In the other years without the pandemic July was at most about 3% lower, so the records of July were still arriving. Without July, the regions with a clear rise go from +5.9% (-19.6 to +39.5) to +6.0% (-20.0 to +40.3) in January to June 2026. It still confirms nothing.
11. **The tests with moved dates are now in the code**, in `moved.py`, with the day before a hot day. They were made before by the other agents, with their own code and, for the weeks, without a number here. They open and change no number of the page.
