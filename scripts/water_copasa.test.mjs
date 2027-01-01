import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { notice, notices, readList } from "./water_copasa.mjs";

const cities = JSON.parse(await fs.readFile("src/cities.json", "utf8"));
const { list, pages } = JSON.parse(
  await fs.readFile("scripts/fixtures/copasa.json", "utf8"),
);
const server = (html = list) => {
  const asked = [];
  return {
    asked,
    load: async (url) => {
      asked.push(url);
      return { text: async () => pages[url] ?? html };
    },
  };
};
const run = (options) => notices(cities, { wait: 0, ...options });
const { rows } = await run(server());
const [neves, monjolos, copy, serra, later, extrema] = rows;
const items = readList(list),
  page = pages[items[0].url],
  read = (html) => notice(items[0], html, cities),
  swap = (from, to) => {
    assert.ok(page.includes(from), from);
    return read(page.replace(from, to));
  },
  noTimes = (row, unread) => {
    assert.deepEqual(
      [row.kind, row.cause, row.starts, row.expected],
      [null, null, null, null],
    );
    assert.deepEqual(row.unread, unread);
  };

test("Copasa notices keep the place, the cause and both times as published", () => {
  assert.deepEqual(
    [neves, monjolos, serra].map((r) => [
      r.place,
      r.city,
      r.kind,
      r.starts,
      r.expected,
    ]),
    [
      [
        "RIBEIRÃO DAS NEVES",
        "3154606",
        "emergency",
        "2026-12-30T07:52:00-03:00",
        "2026-12-31T23:59:00-03:00",
      ],
      [
        "MONJOLOS",
        "3142502",
        "planned power cut",
        "2026-12-30T11:00:00-03:00",
        "2026-12-31T22:30:00-03:00",
      ],
      [
        "SERRA AZUL DE MINAS",
        "3166501",
        "emergency",
        "2026-12-29T10:14:00-03:00",
        "2026-12-29T23:59:00-03:00",
      ],
    ],
  );
  assert.deepEqual(
    [neves.published, neves.cause],
    ["2026-12-30", "manutenção emergencial"],
  );
  assert.deepEqual([neves.missing, serra.missing], [[], ["areas"]]);
  for (const row of rows) assert.equal(row.restored, null);
});

test("Copasa neighborhoods stay in one text, because commas do not always split them", () => {
  assert.deepEqual(neves.areas, [
    "Esmeraldas",
    "Fazenda Castro e San Genaro. Alexandria, em Esmeraldas",
  ]);
  assert.deepEqual(monjolos.areas, ["Localidade de Rodeador."]);
});

test("a Copasa notice published again is marked as a copy", () => {
  assert.deepEqual(
    rows.map((r) => r.repeats),
    [null, null, monjolos.id, null, null, null],
  );
  assert.deepEqual([monjolos.differs, copy.differs], [[], []]);
});

test("two Copasa forecasts for the same interruption point to each other", () => {
  assert.equal(serra.starts, later.starts);
  assert.equal(later.expected, "2026-12-30T15:00:00-03:00");
  assert.deepEqual([serra.differs, later.differs], [[later.id], [serra.id]]);
  // Another start in the same town is another interruption.
  const other = structuredClone(pages);
  other[later.url] = other[later.url].replace("(10:14:00)", "(11:14:00)");
  return run({
    load: async (url) => ({ text: async () => other[url] ?? list }),
  }).then(({ rows }) =>
    assert.deepEqual([rows[3].differs, rows[4].differs], [[], []]),
  );
});

test("a Copasa notice written by hand keeps its words and gives no time", () => {
  assert.deepEqual([extrema.place, extrema.city], ["EXTREMA", "3125101"]);
  assert.deepEqual(extrema.missing, ["kind", "starts", "expected"]);
  assert.match(
    extrema.areas[0],
    /^Conjunto H\. Lamartini Roseira, .* e Roseira II\.$/,
  );
  assert.equal(extrema.unread.length, 3);
  assert.match(extrema.unread[1], /no decorrer da noite de hoje/);
});

test("words added to a Copasa notice are kept apart and take its times away", () => {
  for (const words of [
    "Abastecimento normalizado às 18h.",
    "Finalizado",
    "Ligue 115.",
  ])
    for (const at of ["<!-- DOWNLOAD -->", '<p dir="ltr">A Companhia'])
      noTimes(swap(at, `<p>${words}</p>${at}`), [words]);
  noTimes(swap("Fazenda Castro", "Cancelado<br>Fazenda Castro"), [
    "Cancelado",
    "Fazenda Castro e San Genaro. Alexandria, em Esmeraldas",
  ]);
  noTimes(swap("BAIRROS AFETADOS", "BAIRROS NÃO AFETADOS"), [
    "BAIRROS NÃO AFETADOS",
    "Fazenda Castro e San Genaro. Alexandria, em Esmeraldas",
  ]);
  const empty = swap(
    "Fazenda Castro e San Genaro. Alexandria, em Esmeraldas",
    "",
  );
  assert.deepEqual([empty.areas, empty.unread], [["Esmeraldas"], []]);
  const usual = page.match(/<p dir="ltr">A Copasa informa[^]*?<\/p>/)[0];
  assert.equal(swap(usual, usual + usual).unread.length, 1);
});

test("a Copasa notice that contradicts itself is not used", () => {
  for (const row of [
    swap("31/12/2026", "31/02/2027"),
    swap("31/12/2026", "29/12/2026"),
    swap("(23:59:00)", "(24:59:00)"),
  ])
    assert.deepEqual([row.starts, row.expected], [null, null]);
  const town = swap("<b>RIBEIRÃO DAS NEVES", "<b>CONTAGEM");
  assert.deepEqual(
    [town.place, town.starts, town.unread.length],
    [null, null, 1],
  );
  const link = swap(">RIBEIRÃO DAS NEVES", ">RIBEIRÃO DAS NEVES - CANCELADO");
  noTimes(link, ["RIBEIRÃO DAS NEVES - CANCELADO"]);
  const cause = swap(
    "Ocorrência:</b> manutenção emergencial",
    "Ocorrência:</b> obra",
  );
  assert.deepEqual(
    [cause.cause, cause.starts, cause.unread.length],
    [null, null, 1],
  );
});

test("a new Copasa cause keeps its words and has no kind", () => {
  const row = read(page.replaceAll("manutenção emergencial", "furto de cabos"));
  assert.deepEqual([row.cause, row.kind], ["furto de cabos", null]);
  assert.deepEqual(row.missing, ["kind"]);
});

test("a changed Copasa page is an error or a gap, never normal supply", async () => {
  await assert.rejects(run(server("<p>Nenhum aviso</p>")), /listed no notice/);
  assert.throws(
    () => readList(list.replaceAll("abast202612", "novo")),
    /changed the cards/,
  );
  assert.equal(readList(list.replace("/dez/", "/xyz/"))[0].published, null);
  for (const html of [
    "<p>Texto novo</p>",
    page.replace("<!-- DOWNLOAD -->", ""),
  ])
    assert.deepEqual(read(html).missing, [
      "kind",
      "starts",
      "expected",
      "unread",
      "areas",
    ]);
});

test("Copasa pages are opened one at a time, until the expected end has passed", async () => {
  const asked = async (at) => {
    const again = server();
    await run({ ...again, before: { at, rows } });
    return again.asked.length - 1;
  };
  assert.equal(await asked("2026-12-29T12:00:00Z"), 6);
  assert.equal(await asked("2027-01-01T02:00:00Z"), 2);
  assert.equal(await asked("2027-01-02T00:00:00Z"), 1);
  const from = performance.now();
  await run({ ...server(), wait: 20 });
  assert.ok(performance.now() - from >= 6 * 19);
});
