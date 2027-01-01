// Reads the public water supply notices of one Brazilian provider, Copasa, into
// the same plain format as water_cesan.mjs. This is a research tool: the app does
// not import it. Usage: node scripts/water_copasa.mjs   (see docs/WATER_COPASA.md)
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { cityCode, fold, get, pause, text } from "./water_cesan.mjs";

const list =
  "https://www.copasa.com.br/wps/portal/internet/imprensa/noticias/informacoes-sobre-abastecimento";

// The causes seen so far. Another one keeps its words in `cause` and has no kind.
const kinds = {
  "manutenção emergencial": "emergency",
  "falta de energia por parte da concessionária": "power failure",
  "falta de energia programada pela concessionária": "planned power cut",
};

// One card per notice: the day it was published and a title with the place.
function readList(html) {
  const cards = html.split('<div class="card-body">').slice(1),
    months = "jan fev mar abr mai jun jul ago set out nov dez".split(" ");
  return cards.map((card) => {
    const [, d, month, y] =
        card.match(/<b>(\d\d)\/([a-z]{3})\/(\d{4})<\/b>/) ?? [],
      [, href, title] =
        card.match(/<h5[^>]*><a [^>]*href="([^"]+)"[^>]*>([^]*?)<\/a>/) ?? [],
      path =
        href &&
        decodeURIComponent(text(href)).match(
          /\/(abast\d{4}\/abast\d{6}\/([0-9a-f-]{36}))$/,
        ),
      m = months.indexOf(month) + 1;
    if (!path) throw Error("Copasa changed the cards of its list");
    return {
      id: path[2],
      url: `${list}/${path[1]}`,
      title: text(title),
      published: m ? `${y}-${String(m).padStart(2, "0")}-${d}` : null,
    };
  });
}

// Minas Gerais has had one clock all year since 2019: three hours behind UTC.
function moment(d, m, y, time) {
  const local = `${y}-${m}-${d}T${time}`;
  return new Date(local + "Z").toJSON()?.slice(0, 19) === local
    ? local + "-03:00"
    : null;
}

const usualTitle = /^\d\d\/\d\d - (.+?) - Situação do Abastecimento$/,
  place = "(?:Cidade|Município) de (.+?)",
  when = "(\\d\\d)/(\\d\\d)/(\\d{4}) \\((\\d\\d:\\d\\d:\\d\\d)\\)",
  usual = new RegExp(
    `^A Copasa informa que, devido a (.+?) n[ao] ${place},? o abastecimento de água poderá apresentar intermitência, do dia ${when} até o dia ${when}\\.?$`,
  ),
  advice =
    /^A Companhia destaca que(?:, nesses casos,)? os imóveis que possuem caixas[ -]d['’]água podem não sofrer impactos\.$/,
  heading = /^(?:LOCAL AFETADO:|BAIRROS AFETADOS|DISTRITOS AFETADOS)$/,
  // Some notices are written by hand. Only this line of theirs is read.
  areasLine = /^Bairros atingidos: (.+)$/,
  // Words that are never part of a list of neighborhoods.
  status =
    /abastecimento|cancel|suspen|adiad|prorrog|conclu|finaliz|encerr|remarc|normaliz|restabelec|previs|retorn|horário|&\w+;/i;

// The notice is what stands between its kind and the download block. Only the
// usual text is read. Anything else is kept in `unread` as published, and then a
// person has to read the notice before anyone uses its cause or times.
function readPage(html, titled) {
  const start = html.indexOf("<b>Tipo de Ocorrência:</b>"),
    end = html.indexOf("<!-- DOWNLOAD -->", start),
    row = {
      cause: null,
      place: titled,
      starts: null,
      expected: null,
      areas: [],
      unread: null,
    };
  if (start < 0 || end < 0) return row;
  const [type, town = "", ...lines] = html
      .slice(start, end)
      .replace(/<!--[^]*?-->/g, "")
      .split(/<\/p>|<br\s*\/?>/i)
      .map(text)
      .filter(Boolean),
    sameTown = (name) => fold(name) === fold(titled ?? "");
  row.unread = [];
  if (!sameTown(town)) {
    row.unread.push(town);
    row.place = null;
  }
  let read = false,
    under = false;
  for (const line of lines) {
    const [, cause, name, ...at] = (!read && line.match(usual)) || [],
      area = under ? line : line.match(areasLine)?.[1];
    under = heading.test(line);
    if (cause && sameTown(name) && type === `Tipo de Ocorrência: ${cause}`) {
      read = true;
      row.cause = cause;
      const times = [moment(...at.slice(0, 4)), moment(...at.slice(4))];
      if (times[0] && times[1] >= times[0]) [row.starts, row.expected] = times;
    } else if (area && !under && !advice.test(area) && !status.test(area))
      row.areas.push(area);
    else if (!under && !advice.test(line)) {
      row.unread.push(line);
      if (name && !sameTown(name)) row.place = null;
    }
  }
  if (row.unread.length) row.cause = row.starts = row.expected = null;
  return row;
}

function notice(item, html, cities) {
  const titled = item.title.match(usualTitle)?.[1] ?? null,
    { cause, place, starts, expected, areas, unread } = readPage(html, titled);
  const row = {
    provider: "Copasa",
    state: "MG",
    ...item,
    // The list gives the day of publication, but no time of change.
    modified: null,
    kind: kinds[cause] ?? null,
    cause,
    day: starts?.slice(0, 10) ?? null,
    place,
    city: cityCode(place, cities, "31"),
    areas,
    unread,
    starts,
    expected,
    // No notice read said that supply was back. Time passing never means it is.
    restored: null,
  };
  row.missing = [
    "kind",
    "published",
    "place",
    "city",
    "starts",
    "expected",
    "unread",
  ].filter((key) => row[key] === null);
  if (!areas.length) row.missing.push("areas");
  return row;
}

// Copasa publishes a notice again, or changes its forecast, by adding a new one
// with the same town and start. `repeats` is the first equal notice of the list.
// `differs` are the ones that disagree. The list has no hour, so which of them
// holds is not stated.
function compare(rows) {
  const content = (r) =>
    JSON.stringify([r.place, r.cause, r.starts, r.expected, r.areas, r.unread]);
  return rows.map((row) => {
    const first = rows.find((r) => content(r) === content(row));
    return {
      ...row,
      repeats: first.id === row.id ? null : first.id,
      differs: rows
        .filter(
          (r) =>
            row.starts &&
            r.place === row.place &&
            r.starts === row.starts &&
            content(r) !== content(row),
        )
        .map((r) => r.id),
    };
  });
}

// One request for the list and one per notice, spaced out. The list gives no time
// of change, so pass the rows of an earlier read to skip only the notices whose
// expected end had passed by then.
async function notices(cities, { before, load = get, wait = pause } = {}) {
  const items = readList(await (await load(list)).text());
  // The page is never empty while the provider publishes. No card means that the
  // page changed, not that supply is normal.
  if (!items.length) throw Error("Copasa listed no notice");
  const known = new Map(before?.rows.map((row) => [row.id, row])),
    rows = [];
  for (const item of items) {
    let row = known.get(item.id);
    if (!row?.expected || new Date(row.expected) > new Date(before.at)) {
      await new Promise((done) => setTimeout(done, wait));
      row = notice(item, await (await load(item.url)).text(), cities);
    }
    rows.push(row);
  }
  return { at: new Date().toISOString(), source: list, rows: compare(rows) };
}

export { notice, notices, readList, readPage };

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const cities = JSON.parse(
    fs.readFileSync(new URL("../src/cities.json", import.meta.url), "utf8"),
  );
  console.log(JSON.stringify(await notices(cities), null, 2));
}
