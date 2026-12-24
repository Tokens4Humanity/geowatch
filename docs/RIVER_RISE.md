# River rate of rise

Can the speed at which a gauge rises say something useful before the level reaches an official threshold? This note records what the [SGB SACE](https://sace.sgb.gov.br/) station series published on one day support, what Geowatch shows as a result, and what it leaves out. The short answer: the recent change is worth showing, a straight-line arrival time is worth showing with a plain label, and neither is good enough to send an email.

Every figure below is a snapshot of one download, made on 2026-12-23 between 22:18 and 22:23 UTC. SGB serves a rolling window, so the same commands on another day print different numbers. Update this note from that output when rerunning.

## What the gauge detail shows

In Brazil, [report()](../src/feeds.mjs) already receives each station's recent series. It now also returns two measured changes: over the six hours before the latest reading and over roughly the last hour before it (60 to 75 minutes). The detail shows both in cm, for example "+183 cm in 6 h and -2 cm in the last hour before this reading". The six-hour figure alone would describe a river that has crested as still rising. No extra request is made.

The changes are withheld, and the detail says the readings are missing or irregular, when any of these holds.

* The series does not end at the reading shown.
* No reading exists within 45 minutes after the start of the six-hour window, or none between 60 and 75 minutes before the latest one.
* Two consecutive readings in the window are more than 90 minutes apart.
* Two consecutive readings differ by more than 100 cm. The largest step in the 24 readings before any crossing in the study was 54 cm.
* One step of at least 50 cm makes up at least 80% of all movement in the window. This is a sensor step that then holds.
* The readings moved up and down by more than twice the net change plus 20 cm. This covers sensors that alternate between two values.
* The latest reading is at least 5 cm below the window's highest point and neither figure shows a fall, or at least 5 cm above its lowest point and neither shows a rise.

Nothing is shown about the change when the reading is more than four hours old, when it is stamped more than 30 minutes ahead of the clock, when the report is a stored fallback, or when the report carries no change at all.

The projection is collapsed by default. Readers can expand the experimental estimate only if all of these also hold.

* The level rose at least 10 cm over the window.
* The latest reading is the highest of the window.
* The rise in the last hour is at least half of the window's hourly pace. A river that has stalled at its crest fails this.
* No single step of at least 30 cm makes up half or more of the last-hour rise. One such step looks the same as a sensor jump. At a station that reports hourly this also withholds the projection for a real rise of 30 cm or more in an hour. The two changes are still shown.
* An official threshold lies above the level, and a straight line at the six-hour pace reaches the next one within six hours of the reading.
* That moment is still in the future when the panel is drawn.

The text reads "If the pace of those 6 h held (+11.5 cm/h), the level would reach the next official threshold (7.50 m) in about 3 h from now. This is a straight-line extrapolation, not a forecast." The time is counted from the present because readings are published about an hour late. It is never more than six hours.

This applies to Brazil only. US stages are never extrapolated. NOAA publishes official stage forecasts for some gauges, and showing those is left to a separate change.

Email triggers and email text are unchanged. A rate never sends an email.

## Data

[river_rise.py](../scripts/river_rise.py) downloaded the 281 station reports in the bundled allowlist, 2.87 MB compressed. 252 had a series. 24 were the same gauge listed under a second basin and were dropped by comparing readings. That left 228 distinct gauges and 801,603 readings, 98% of them 15 minutes after the previous one. 163 gauges had at least one official threshold.

The series are uneven. The median covers 30.8 days. 172 span 31 days or less: 72 of those span 29 days or more, 85 span 12 days or less, and the shortest covers 1.4 days. The other 56 are longer, two of them over 300 days, and hold 66.9% of the readings. 49.2% of all readings are older than 31 days.

Timestamps are read as UTC−3, as the app does. Differences between readings do not depend on that. The age of a reading does. Under that reading the latest value was a median of 0.9 hours old when fetched, 1.6 hours at the 90th percentile and under four hours at 94% of gauges. At 4 of the 228 gauges it was stamped after the fetch, by up to 24 minutes. The app therefore accepts a stamp up to 30 minutes ahead and shows no change for one further ahead, which may be a station reporting in another time zone. This was not resolved.

## Method

A candidate crossing is a reading at or above an official threshold whose previous reading was below it, with no reading at or above it in the 12 hours before. The start of a series counts as below. Candidates are then sorted as follows.

* 84 are counted. The next readings within an hour, at most four, all stayed at or above the threshold. Two of them have under 12 hours of series before them.
* 12 are left out because the previous reading was more than three hours earlier, so the moment of crossing is unknown. Four of those stayed above for the following hour.
* 7 are left out because the level fell back within the hour, and 1 because there was no reading in the following hour.

The rule above was replayed once per hour at every gauge, using only readings up to that hour. A reader is taken to see each reading one hour after its timestamp, so a projection of an hour or less is not scored. The panel can still show one, as "in less than 1 h", to someone who opens the gauge sooner. Three scores follow.

* **Per display.** Each hour a projection would have been shown, did the level reach the threshold by the projected time, within twice that time, within 24 hours, or not within 48 hours? Time runs from the reading, not from when a reader sees it. Only displays followed by at least 48 hours of series are counted.
* **Per episode.** Displays no more than six hours apart form one episode. It is confirmed if the level reached the threshold after the reading behind its first display and within 24 hours after its last. A confirmed episode is late if the level was already there when a reader could first see it. Only episodes that end at least 24 hours before the series does are counted.
* **Per crossing.** Only displays toward that threshold in the 24 hours before the crossing are considered, so no lead exceeds 24 hours. A crossing is preceded if the last such display became visible within three hours before it. The lead runs back from the crossing through displays no more than three hours apart to the first one a reader could see. A crossing is scored only if the series starts at least one hour more than the window before it. That leaves 82 of the 84 for a 12-hour window.

## Results

The 84 counted crossings occurred at 40 gauges: 52 of an attention stage, 25 of an alert stage and 7 of a flood stage. By basin: Uruguai 34, Guaíba 25, Muriaé 11, Pomba 8, others 6.

* Thresholds leave little time. The level had been 50 cm below the threshold a median of 3.2 hours earlier (quartiles 2.0 and 7.5, n=80). 74% took under 6 hours and 91% under 24 hours.
* Rate separates, less than the raw medians suggest. The six-hour rate at the last reading before a crossing had a median of 15.7 cm/h (quartiles 6.3 and 24.2, available for 80 of the 84). Among all rising six-hour windows at all gauges the median was 0.50 cm/h and the 90th percentile 4.7 cm/h, but most of those come from gauges without a crossing. At the 40 gauges with a counted crossing the median rising window was 1.67 cm/h and the 90th percentile 14.2 cm/h (n=8,057). Like for like the gap is about nine times, and one rising window in ten at those gauges is nearly as fast as the median before a crossing.
* Readings jitter. In six-hour windows that ended within 1 cm of where they began, the readings still moved a total of 3 cm at the median, 13 cm at the 90th percentile and 19 cm at the 95th. These windows are taken before the oscillation screen. This sets the 10 cm floor and the 20 cm allowance.
* A six-hour change alone misleads. Of 29,962 hourly evaluations with a six-hour change of at least 10 cm that pass the oscillation screen (31,962 before it), 2,187 (7.3%) had a latest reading at least 5 cm back from the window's extreme, and 3,069 of 13,736 rises showed no rise in the last hour. Printing the last-hour change exposes the turn in all but 106 of the 2,187. Across changes of every size 329 lines hide a turn and are withheld. 13 more are withheld as a single step that holds.
* The two changes could be shown at 86.4% of hourly evaluations with a six-hour window, against 92.8% for three hours and 68.9% for twelve.

| Window | Horizon | Displays | Reached by projected time | Within twice it | Within 24 h | Not within 48 h | Episodes confirmed | Of those, late | Crossings preceded | Median lead (quartiles) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 3 h | 6 h | 396 | 17% | 57% | 63% | 35% | 80 of 146 (55%) | 7 | 62 of 84 | 3.5 h (1.0–5.0) |
| **6 h** | **6 h** | **341** | **24%** | **62%** | **72%** | **27%** | **80 of 124 (65%)** | **9** | **63 of 84** | **3.0 h (1.5–5.2)** |
| 6 h | 12 h | 761 | 18% | 43% | 48% | 49% | 88 of 230 (38%) | 7 | 67 of 84 | 4.5 h (1.5–7.8) |
| 6 h | 24 h | 1,610 | 15% | 31% | 32% | 64% | 102 of 397 (26%) | 6 | 70 of 84 | 4.8 h (2.0–8.8) |
| 12 h | 6 h | 256 | 36% | 66% | 80% | 20% | 67 of 93 (72%) | 9 | 52 of 82 | 2.8 h (1.5–4.5) |

Three and six hours are close. They confirm the same number of episodes, 80, and precede 62 and 63 crossings. Six hours raises fewer episodes that are not confirmed, 44 against 66. Three hours can be shown more often, 92.8% against 86.4%, and its median lead is half an hour longer. Twelve hours confirms fewer episodes in number, 67, with the fewest unconfirmed, 26, precedes 52 of 82 crossings and can be shown least often. Six hours was chosen for the fewer unconfirmed episodes at equal recall. With the six-hour window, a horizon of 12 or 24 hours leaves 49% or 64% of the projections without the threshold two days later, so longer projections are not shown.

The last-hour condition was chosen from the same replay, for the six-hour window and horizon.

| Last-hour rise required, as a share of the six-hour pace | Displays | Not within 48 h | Episodes confirmed | Crossings preceded | Median lead |
| --- | --- | --- | --- | --- | --- |
| Any rise | 434 | 38% | 80 of 133 | 63 of 84 | 3.2 h |
| 25% | 401 | 35% | 80 of 130 | 63 of 84 | 3.2 h |
| **50%** | **341** | **27%** | **80 of 124** | **63 of 84** | **3.0 h** |
| 75% | 276 | 22% | 79 of 118 | 59 of 84 | 2.5 h |
| 100% | 157 | 24% | 72 of 104 | 49 of 84 | 2.0 h |

Half the pace removes 93 displays and nine unconfirmed episodes and loses no crossing. Three quarters starts to lose crossings. Without the window's highest reading and without any last-hour condition there are 502 displays, 44% of them not met within two days, and 64 of 84 crossings preceded.

The limit on one sudden step costs four displays and no crossing: without it there are 345 displays, 80 of 125 episodes confirmed and 63 of 84 crossings preceded. Its use shows when a false step is added to the latest reading of real windows, at every fifth evaluation of the gauges with a threshold (23,973 windows).

| Step added | Change still shown | Projections created without the limit | With it |
| --- | --- | --- | --- |
| 25 cm | 84% | 453 | 441 |
| 30 cm | 84% | 558 | 78 |
| 40 cm | 85% | 790 | 1 |
| 50 cm | 39% | 698 | 0 |
| 75 cm | 17% | 613 | 0 |
| 99 cm | 8% | 409 | 0 |

With the four sustained crossings after a gap included, 64 of 88 are preceded.

## Limits

* One download, with 31 days or less for 172 of the 228 gauges. For most gauges no other season is tested, and nothing here shows how the rule behaves in a record flood. 50 of the 84 crossings fell on four days. They come from a few storms and are not independent.
* The window, the horizon, the last-hour condition and the step limit were chosen on the same series that score them. Expect somewhat worse results on new data.
* The gauges are spread over the country, and many are short: over a third of them contribute under two weeks. The crossings are concentrated in the South and Southeast, in the four basins named above.
* The longer series weigh on some figures and not on others. 135,973 of the 205,935 hourly evaluations (66%) come from the 56 longer series, so the shares of evaluations at which a change can be shown, the counts of changes and turns, and the rate and jitter quantiles lean toward those gauges and toward earlier months. The projections do not: 20 of the 341 displays of the shipped rule come from the longer series, 7 are older than 31 days, and 5 of the 84 crossings are from the longer series.
* 62% of the crossings were of an attention stage. Seven flood-stage crossings are too few for a flood-specific number.
* The one-hour delay is an assumption taken from the median age at download. A later reader has less lead, and the four-hour limit depends on the unresolved time zone of a few stations.
* The projected time is usually too early, and it is not a safe margin either. 83 of the 341 displays were met by the stated time, so the river was faster than the line. 14 of those were met before a reader could see the display. Three in four were met later or not at all, and 27% were not met within two days.
* A display that did not come true means that the rise slowed or the river crested below that threshold. It does not mean that the reading was wrong or that the river is safe.
* A quarter of the crossings had no projection a reader could have seen in time.
* Fast basins cross thresholds more often and dominate these counts. Large slow rivers seldom rise 10 cm in six hours and seldom get a projection. Its absence says nothing about them.
* Gaps, oscillation and large steps are screened. A sensor step under 50 cm, a larger one mixed with other movement, or a datum change is still shown as a change, and a step under 30 cm, or a larger one more than an hour old while the river keeps rising, can still create a projection. A real rise of more than 100 cm between two readings would be withheld.
* A straight line ignores rain, upstream gauges and the shape of a flood wave. The thresholds are SGB's and the next listed one is used whatever its name.
* The downloaded series are not in the repository, and SGB no longer serves the same window.

## What would change the conclusion

* **Toward an email trigger.** A full year with dry and wet seasons and at least 30 separate event days in which four of five episodes are confirmed and the median lead is above three hours.
* **Toward removing the projection.** A new sample in which fewer than half of the episodes are confirmed or fewer than two thirds of crossings are preceded. Then only the measured changes should remain.
* **Toward a different window.** A sample in which three or twelve hours precedes more crossings than six without more unconfirmed episodes.

## Reproduce

```sh
python3 scripts/river_rise.py fetch ../sace-series
python3 scripts/river_rise.py study ../sace-series
```

The first command requests each station report once, two at a time with a one-second pause, and writes about 3 MB outside the repository. It skips files already saved. A failed request or a page whose series cannot be read is not saved, so a rerun retries it. A page without any reading is saved as a station without a series. The second command takes about a minute and prints the counts, shares, quantiles and table rows above. It does not print the example sentences, the regions of the basins or the count of "others".
