# Water supply notices in Minas Gerais

Can the notices of a second Brazilian water provider be read into the same format as [Cesan's](WATER_CESAN.md)? This note tests that with [Copasa](https://www.copasa.com.br/wps/portal/internet/imprensa/noticias/informacoes-sobre-abastecimento), which serves 11.5 million people in Minas Gerais, for [issue 50](https://github.com/Tokens4Humanity/geowatch/issues/50). **Yes, and Copasa also gives what Cesan does not: the hour the interruption starts and the hour it is expected to end.** 48 of the 50 notices listed have both.

This is a research tool. The app does not import it, nothing is polled and the map is unchanged. Every figure below comes from one read on 31 December 2026.

## How to run it

```sh
node scripts/water_copasa.mjs
node --test scripts/water_copasa.test.mjs
```

[water_copasa.mjs](../scripts/water_copasa.mjs) asks for the list once and then opens one page per notice, with three seconds between requests. The first page of the list has 50 notices, which covered four days, from 27 to 30 December. The list does not say when a notice changed, so a later read skips only those whose expected end had already passed.

## What a notice gives

| Field | Where it comes from | In the 50 notices listed |
| --- | --- | --- |
| Published | List, day only | 50 |
| Municipality code | Place in the title, matched by full name to [cities.json](../src/cities.json) | 50, in 38 municipalities |
| Cause | Notice | 48: 35 emergency repairs, 7 power failures, 6 planned power cuts |
| Start and expected end | Notice, with the hour | 48 |
| Neighborhoods or districts, as written | Notice | 26 |
| Confirmed return | Not stated | 0 |

The 50 notices are about 40 interruptions, because the list repeats and corrects itself (see below).

## What the reader refuses to guess

* **"May be intermittent" is not "no water".** That is what the usual text says, and it adds that buildings with a water tank may notice nothing. A map should use the same words.
* **The expected end is not the return.** `restored` stays empty, because no notice said that supply was back.
* **A new forecast can come as a new notice.** Four interruptions had two or three notices with the same start and different ends. The list gives no hour of publication, so which one holds is not stated. `differs` points to the others.
* **23:59 may only mean "today".** It is the expected end in 14 of the 48. For three of them, another notice gives an end on the next day.
* **The same notice can appear again.** The one for Monjolos was published on four days, each time at a new address. `repeats` points to the first one in the list.
* **Some notices are written by hand.** The text for Extrema says "in the course of the night" and the one for Bicas "in the course of the morning". They keep the place and the neighborhoods, but no cause or times. For Extrema the text also names stolen cables, while the field for the cause says emergency repairs.
* **Neighborhoods are not split.** "Residencial Barbosa Soares I, II e III" is one name with a comma in it. Each line stays as published.
* **Any other line takes the cause and the times away.** It stays in `unread` as published, and a person has to read it. Words added inside the line of neighborhoods, or outside the block of the notice, can still pass.
* **A list without notices is an error.** It never means normal supply.

## Before any live use

* **Permission.** The site has no `robots.txt` (it answered 404) and I found no reuse terms. That is not permission, so ask Copasa first.
* **Coverage.** Copasa does not serve the whole state. Municipalities with their own provider would show no notice and must appear as not covered.
* **Busy days.** Only the first page of the list is read. On a day with more than 50 notices, some would be missed. A list cut short by the site would not be noticed either.
