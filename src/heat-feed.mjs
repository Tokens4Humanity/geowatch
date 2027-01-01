// The hourly forecast for the main city of each of the 510 regions of Brazil, read once for all visitors.
// Kept out of feeds.mjs: the standalone preview has no storage and would ask for the whole country every few minutes.
origins.heat = "https://api.open-meteo.com/v1/forecast";
const heatModel = "icon_global",
  // From midnight in Brasília. A reading is shown for up to a day, so five whole days need six, and Acre is two hours behind.
  heatHours = 146;
const heatFail = (reason) => Error("Forecast " + reason);
// Retry-After can specify delay seconds or an absolute HTTP date. Round up
// against the same whole-second clock the queue uses to schedule the next poll.
function heatRetryAfter(header) {
  const value = header?.trim();
  if (!value) return 0;
  if (/^\d+$/.test(value)) {
    const seconds = Number(value);
    return Number.isSafeInteger(seconds + Math.floor(Date.now() / 1000)) ? seconds : 0;
  }
  if (!/^[A-Za-z]{3,9}[, ]/.test(value)) return 0;
  const until = Date.parse(value);
  return Number.isFinite(until)
    ? Math.max(0, Math.ceil(until / 1000) - Math.floor(Date.now() / 1000))
    : 0;
}
async function heatRead(places) {
  let res, text;
  try {
    res = await fetch(
      origins.heat +
        "?latitude=" +
        places.map(([, lat]) => lat.toFixed(4)) +
        "&longitude=" +
        places.map(([, , lng]) => lng.toFixed(4)) +
        "&hourly=temperature_2m,relative_humidity_2m&models=" +
        heatModel +
        "&forecast_days=7&timezone=America/Sao_Paulo",
      { signal: AbortSignal.timeout(30000) },
    );
    if (res.ok) text = await res.text();
  } catch {
    throw heatFail("fetch");
  }
  if (!res.ok)
    throw Object.assign(Error("Upstream " + res.status), {
      wait: heatRetryAfter(res.headers.get("retry-after")),
    });
  try {
    return [JSON.parse(text)].flat();
  } catch {
    throw heatFail("parse");
  }
}
// The stored forecast, for the server and the page:
//   at     when it was read, in Unix milliseconds
//   model  the model that computed it
//   first  its first hour, in Unix milliseconds
//   rows   [code of the region, line], where decodeLine(line, 1) in app.js gives one pair for each hour from
//          the first on: tenths of a degree Celsius and percent of humidity, as published. The page needs both
//          for the heat index.
// It is the whole country or nothing. Any doubt keeps the last good forecast.
function heat(list, at) {
  const midnight = Math.floor(at / 86400000 - 0.125) * 86400000,
    times = Array.from({ length: heatHours }, (_, i) =>
      new Date(midnight + i * 3600000).toISOString().slice(0, 16),
    );
  if (list.length !== heatPlaces.length) throw heatFail("count");
  const rows = list.map((answer, i) => {
    const [id, lat, lng] = heatPlaces[i],
      { hourly, hourly_units: units } = answer ?? {};
    // Each request numbers its places from zero and leaves the zero out. Neighbors can share the distance below.
    // The answer carries the center of a cell of about 13 km, on land and at a similar height.
    if (
      (answer?.location_id ?? 0) !== i % (list.length / 2) ||
      !(Math.abs(answer?.latitude - lat) < 0.3) ||
      !(Math.abs(answer.longitude - lng) < 0.3)
    )
      throw heatFail("place");
    if (
      units?.temperature_2m !== "°C" ||
      units.relative_humidity_2m !== "%" ||
      answer.utc_offset_seconds !== -10800
    )
      throw heatFail("format");
    if (!times.every((time, h) => hourly?.time?.[h] === time))
      throw heatFail("hours");
    return [
      id,
      encodeLine(
        times.map((_, h) => {
          const air = hourly.temperature_2m?.[h],
            damp = hourly.relative_humidity_2m?.[h];
          // A null would pass a comparison as zero degrees.
          if (
            ![air, damp].every(Number.isFinite) ||
            !(air > -20 && air < 55 && damp > 0 && damp <= 100)
          )
            throw heatFail("values");
          return [Math.round(air * 10), Math.round(damp)];
        }),
      ),
    ];
  });
  // The answer does not name its model, but its grid does. ICON computes on triangles, so two of its cells hardly
  // ever share a latitude. The other models answer from rows: the default one gave 292 latitudes for the 510 regions.
  if (new Set(list.map(({ latitude }) => latitude)).size < list.length * 0.9)
    throw heatFail("model");
  return { at, model: heatModel, first: midnight + 10800000, rows };
}
async function heatFeed(at = Date.now()) {
  // The service refuses an address with all regions, and two requests at once.
  const half = heatPlaces.length / 2,
    list = [];
  let wait = 0;
  try {
    for (const from of [0, half]) {
      // Each request of a failed run costs 45 minutes, because the service may have counted it. So no day asks for
      // more than 8,160 locations.
      wait += 2700;
      list.push(...(await heatRead(heatPlaces.slice(from, from + half))));
    }
    return heat(list, at);
  } catch (reason) {
    reason.wait = Math.max(wait, reason.wait || 0);
    throw reason;
  }
}
