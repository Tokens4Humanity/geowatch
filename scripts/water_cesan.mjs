// Reads the public water supply notices of one Brazilian provider, Cesan, into a
// plain common format. This is a research tool: the app does not import it.
// Usage: node scripts/water_cesan.mjs   (see docs/WATER_CESAN.md)
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const site = "https://www.cesan.com.br/";
const list =
  site +
  "wp-json/wp/v2/_avisos_cesan?per_page=100&_fields=id,date_gmt,modified_gmt,link,title";
const pause = 3000;

const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const text = (html) =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex, n) =>
      String.fromCodePoint(parseInt(n, hex ? 16 : 10)),
    )
    .replace(/&([a-z]+);/g, (whole, name) => named[name] ?? whole)
    .replace(/\s+/g, " ")
    .trim();
const fold = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

// Every notice read so far fills the same text with a place, a day and a list of
// neighborhoods. Only that text is read. A date range, a cancellation or a return
// time does not fit it: the fields stay empty and the words stay in `unread`.
const heading = "Manutenção emergencial no abastecimento de água para bairros ",
  opening =
    "Poupe água! A Cesan está realizando manutenção emergencial no serviço de abastecimento de água em bairros ",
  advice = [
    "A população deve economizar água e praticar o reúso.",
    "Mais informações a qualquer hora do dia ou da noite pelo telefone 115 ou Whatsapp (27) 3422-0115.",
  ];

// A place is one or more words like "Afonso" or "Mantenópolis", joined or not by
// "de", "da" or "do". Anything else before the day means that the title changed.
const placeName = "\\p{Lu}[\\p{L}'’-]*\\p{Ll}",
  usualTitle = new RegExp(
    `^d[aeo]s? (${placeName}(?: (?:d[aeo]s?|${placeName}))*),? nest[ae] [\\p{L}-]+, \\(?(\\d\\d)/(\\d\\d)/(\\d{4})\\)?\\.?$`,
    "u",
  ),
  changed = /cancel|suspen|adiad|conclu|normaliz/i;

function readTitle(title) {
  const [, place, d, m, y] =
    (title.startsWith(heading) &&
      !changed.test(title) &&
      title.slice(heading.length).match(usualTitle)) ||
    [];
  const day = `${y}-${m}-${d}`;
  return !place || new Date(day + "T00:00:00Z").toJSON()?.slice(0, 10) !== day
    ? { place: null, day: null, kind: null }
    : { place, day, kind: "emergency" };
}

// The notice is everything between its title and the footer of the page. The
// neighborhoods exist only there: one per line, in the paragraph that opens with
// a fixed heading. A page without that title or footer is not read at all.
function readPage(html, title) {
  const top = [...html.matchAll(/<h2\b[^>]*>[^]*?<\/h2>/g)].find(
      ([h2]) => text(h2) === title,
    ),
    start = top && top.index + top[0].length,
    end = html.indexOf("<footer", start);
  if (!top || end < 0) return { areas: [], unread: null };
  const paragraphs = html
      .slice(start, end)
      .split(/<\/(?:p|div|h\d|ul|ol|table)>/i)
      .map((p) => p.split(/<br\s*\/?>|<\/li>/i).map(text).filter(Boolean)),
    at = paragraphs.findIndex(([first]) => first === "Confira os bairros:"),
    [, ...lines] = paragraphs[at] ?? [],
    isName = (line) =>
      !changed.test(line) &&
      !/^(?:retorno|previsão de retorno|abastecimento|manutenção)\b/i.test(line) &&
      /^[\p{L}\d][\p{L}\d .'’º/()-]{0,59}$/u.test(line) &&
      !/\.$|\d ?h|\d\/\d/.test(line);
  let rest = paragraphs
    .filter((_, i) => i !== at)
    .map((p) => p.join(" "))
    .join(" ");
  for (const known of [
    title.replace(heading, opening).replace(/\.?$/, "."),
    ...advice,
  ])
    rest = rest.replace(known, "");
  return {
    areas: [...new Set(lines.filter(isName))],
    unread: [rest.replace(/\s+/g, " ").trim(), ...lines.filter((l) => !isName(l))]
      .filter(Boolean),
  };
}

// Match a place to a municipality of the state by its full name only. A notice
// may name a district instead, and a district is not turned into its municipality.
function cityCode(place, cities, state = "32") {
  if (!place) return null;
  const found = Object.entries(cities).filter(
    ([code, row]) => code.startsWith(state) && fold(row[0]) === fold(place),
  );
  return found.length === 1 ? found[0][0] : null;
}

const utc = (s) => (/^\d{4}(-\d\d){2}T(\d\d:){2}\d\d$/.test(s) ? s + "Z" : null);

function notice(item, html, cities) {
  const title = text(item.title.rendered),
    { place, day, kind } = readTitle(title),
    { areas, unread } = readPage(html, title);
  const row = {
    provider: "Cesan",
    state: "ES",
    id: item.id,
    url: item.link,
    title,
    kind: unread?.some((line) => changed.test(line)) ? null : kind,
    published: utc(item.date_gmt),
    modified: utc(item.modified_gmt),
    day,
    place,
    city: cityCode(place, cities),
    areas,
    unread,
    // Cesan did not state any of these in the notices read. They stay null
    // until the provider says so. Time passing never means supply is back.
    starts: null,
    expected: null,
    restored: null,
  };
  row.missing = ["kind", "published", "day", "place", "city", "unread"].filter(
    (key) => row[key] === null,
  );
  if (!areas.length) row.missing.push("areas");
  return row;
}

async function get(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(30000),
    headers: {
      "User-Agent": "Geowatch (https://github.com/Tokens4Humanity/geowatch)",
    },
  });
  if (!res.ok) throw Error(`${url} answered ${res.status}`);
  return res;
}

// One request for the list and one per notice, spaced out. Pass the rows of an
// earlier read to skip the notices that have not changed since.
async function notices(cities, { before = [], load = get, wait = pause } = {}) {
  const res = await load(list),
    items = await res.json(),
    total = Number(res.headers.get("x-wp-total") ?? NaN);
  if (!Array.isArray(items)) throw Error("Cesan list is not an array");
  // An empty list is a valid answer. A list shorter than its own count is not.
  if (total !== items.length)
    throw Error(`Cesan listed ${items.length} of ${total} notices`);
  const known = new Map(before.map((row) => [row.id, row])),
    rows = [];
  for (const item of items) {
    if (!item.link?.startsWith(site + "_avisos_cesan/"))
      throw Error("Unexpected notice address");
    const old = known.get(item.id);
    if (old?.modified && old.modified === utc(item.modified_gmt)) {
      rows.push(old);
      continue;
    }
    await new Promise((done) => setTimeout(done, wait));
    rows.push(notice(item, await (await load(item.link)).text(), cities));
  }
  return { at: new Date().toISOString(), source: list, rows };
}

// water_copasa.mjs reads another provider with the same helpers.
export { cityCode, fold, get, notice, notices, pause, readPage, readTitle, text };

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const cities = JSON.parse(
    fs.readFileSync(new URL("../src/cities.json", import.meta.url), "utf8"),
  );
  console.log(JSON.stringify(await notices(cities), null, 2));
}
