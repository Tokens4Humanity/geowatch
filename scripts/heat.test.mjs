import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import vm from "node:vm";
import { harness } from "./poll-harness.mjs";
import { schedule } from "../cloudflare/poll.mjs";
import worker from "../cloudflare/worker.mjs";

const read = (path) => readFileSync(path, "utf8"),
  cities = JSON.parse(read("src/cities.json")),
  regions = JSON.parse(read("src/heat-br.json")).regions,
  app = read("src/app.js");
// The browser's own reader of the stored lines.
const decode = vm.runInNewContext(
  app.slice(
    app.indexOf("function decodeLine("),
    app.indexOf("const geometry = {}"),
  ) + ";decodeLine",
);
const hour = 3600,
  day = 24 * hour,
  // 16:20 in Brasília on New Year's Eve.
  start = Date.parse("2026-12-31T19:20:00Z") / 1000;
const order = new Map(
  regions.map(([, , city], i) => [cities[city][1].toFixed(4) + cities[city][2].toFixed(4), i]),
);
const weather = (i, h) => [
  ((i * 7 + h * 13) % 480) / 10 - 5,
  ((i * 11 + h * 3) % 100) + 1,
];
// The grid cells that Open-Meteo gave for the 510 cities on 31 December 2026, with ICON and with its default model.
const cells = JSON.parse(read("scripts/fixtures/heat-cells.json"));
// Answers as Open-Meteo does: the places in the order asked, from local midnight on.
function openMeteo(url, change = () => {}) {
  const ask = new URL(url).searchParams,
    midnight = Math.floor(Date.now() / 1000 / day - 0.125) * day,
    cell = cells[ask.get("models") || "best_match"],
    lngs = ask.get("longitude").split(","),
    hours = [...Array(ask.get("forecast_days") * 24).keys()],
    time = hours.map((h) => new Date((midnight + h * hour) * 1000).toISOString().slice(0, 16)),
    list = ask.get("latitude").split(",").map((lat, n) => {
      const i = order.get(lat + lngs[n]);
      return {
        latitude: cell[i][0],
        longitude: cell[i][1],
        // The first place has no number.
        ...(n && { location_id: n }),
        utc_offset_seconds: ask.get("timezone") === "America/Sao_Paulo" ? -10800 : 0,
        hourly_units: { time: "iso8601", temperature_2m: "°C", relative_humidity_2m: "%" },
        hourly: {
          time,
          temperature_2m: hours.map((h) => weather(i, h)[0]),
          relative_humidity_2m: hours.map((h) => weather(i, h)[1]),
        },
      };
    });
  return Response.json(change(list) || list);
}
// The real Worker, scheduler and queue handler, with only the network, the clock and the storage replaced.
async function site(run) {
  const { env, db, batches } = harness(),
    real = [globalThis.fetch, globalThis.caches, console.log, console.warn],
    timeout = AbortSignal.timeout,
    asked = [];
  const it = {
    env,
    db,
    batches,
    asked,
    answer: (url) => openMeteo(url),
    row: () => ({
      ...db.prepare("SELECT due,failures,last_error FROM sources WHERE id='heat'").get(),
    }),
    now: () => Math.floor(Date.now() / 1000),
    async tick() {
      batches.length = 0;
      await schedule(env, it.now());
      await it.deliver(batches.flat());
      return batches.flat().length;
    },
    deliver: (jobs) =>
      worker.queue(
        {
          messages: [
            {
              body: jobs,
              ack() {},
              retry() {
                throw Error("The queue message was retried");
              },
            },
          ],
        },
        env,
      ),
    api: (id = "heat") =>
      worker.fetch(new Request("https://geowatch.local/api/" + id), env, {
        waitUntil() {},
      }),
  };
  globalThis.fetch = async (url, options) => {
    asked.push(String(url));
    return it.answer(String(url), options);
  };
  // A second of waiting takes a millisecond.
  AbortSignal.timeout = (ms) => timeout.call(AbortSignal, ms / 1000);
  globalThis.caches = { default: { match: async () => {}, put: async () => {} } };
  console.log = console.warn = () => {};
  mock.timers.enable({ apis: ["Date"], now: start * 1000 });
  try {
    await run(it);
  } finally {
    mock.timers.reset();
    [globalThis.fetch, globalThis.caches, console.log, console.warn] = real;
    AbortSignal.timeout = timeout;
    db.close();
  }
}
const alone = (db) => db.exec("DELETE FROM sources WHERE id<>'heat'");
const wait = (seconds) => mock.timers.setTime(Date.now() + seconds * 1000);

test("visitors read the ICON forecast of the 510 regions as the service gave it", () =>
  site(async (it) => {
    alone(it.db);
    assert.equal((await it.api()).status, 503);
    await it.tick();
    const feed = await (await it.api()).json();
    assert.deepEqual(
      [feed.model, feed.at, feed.first, feed.delayed],
      ["icon_global", start * 1000, Date.parse("2026-12-31T00:00:00-03:00"), undefined],
    );
    assert.deepEqual(feed.rows.map(([id]) => id), regions.map(([id]) => id));
    // Read by a visitor a day later in Acre, two hours behind, the fifth whole day still has every hour.
    const last = (Date.parse("2027-01-05T23:00:00-05:00") - feed.first) / 3600000;
    for (const [i, [id, line]] of feed.rows.entries()) {
      const hours = decode(line, 10);
      assert.ok(hours.length > last, id);
      hours.forEach(([air, damp], h) =>
        assert.deepEqual([air, damp * 10], weather(i, h).map((v) => Math.round(v * 10) / 10), id),
      );
    }
    for (const url of it.asked) {
      assert.equal(new URL(url).searchParams.get("models"), "icon_global");
      // The service refused an address of 9,150 characters.
      assert.ok(url.length < 8000);
    }
  }));

const each = (field, value) => (list) => {
  for (const { hourly } of list) hourly[field] = hourly[field].map(value);
};
const apart = (a, b) => Math.hypot(a.latitude - b.latitude, a.longitude - b.longitude);
const refusals = {
  "a refusal": [() => new Response("", { status: 429 }), "Upstream 429"],
  "a long refusal": [
    () => new Response("", { status: 503, headers: { "retry-after": "7200" } }),
    "Upstream 503",
    2,
  ],
  "a refusal for a week": [
    () => new Response("", { status: 429, headers: { "retry-after": "604800" } }),
    "Upstream 429",
    7 * 24,
  ],
  "an HTTP date a day away": [
    () => new Response("", { status: 429, headers: { "Retry-After": new Date(Date.now() + day * 1000).toUTCString() } }),
    "Upstream 429",
    24,
  ],
  "a malformed retry time": [
    () => new Response("", { status: 429, headers: { "Retry-After": "invalid" } }),
    "Upstream 429",
  ],
  "an expired retry date": [
    () => new Response("", { status: 503, headers: { "Retry-After": new Date(Date.now() - hour * 1000).toUTCString() } }),
    "Upstream 503",
  ],
  "an answer after a minute": [
    (url, options) => delay(60, openMeteo(url), options),
    "Forecast fetch",
  ],
  "an answer cut short": [
    async (url) => new Response((await openMeteo(url).text()).slice(0, -900)),
    "Forecast parse",
  ],
  "an error with status 200": [() => Response.json({ error: true, reason: "x" }), "Forecast count"],
  "a place missing": [(url) => openMeteo(url, (list) => list.slice(1)), "Forecast count"],
  "two neighbors in each other's place": [
    (url) =>
      openMeteo(url, (list) => {
        const n = list.findIndex((a, i) => i && apart(a, list[i - 1]) < 0.3);
        return list.with(n, list[n - 1]).with(n - 1, list[n]);
      }),
    "Forecast place",
  ],
  "a place far from its city": [
    (url) => openMeteo(url, (list) => void (list[9].longitude += 20)),
    "Forecast place",
  ],
  "another model": [(url) => openMeteo(url.replace("icon_global", "best_match")), "Forecast model"],
  "another unit": [
    (url) => openMeteo(url, (list) => void (list[9].hourly_units.temperature_2m = "°F")),
    "Forecast format",
  ],
  "another time zone": [
    (url) => openMeteo(url, (list) => void (list[9].utc_offset_seconds = -7200)),
    "Forecast format",
  ],
  "yesterday's forecast": [
    (url) =>
      openMeteo(url, each("time", (t) => new Date(Date.parse(t + "Z") - day * 1000).toISOString().slice(0, 16))),
    "Forecast hours",
  ],
  "five days instead of seven": [
    (url) => openMeteo(url.replace("forecast_days=7", "forecast_days=5")),
    "Forecast hours",
  ],
  "one hour without temperature": [
    (url) => openMeteo(url, (list) => void (list[3].hourly.temperature_2m[140] = null)),
    "Forecast values",
  ],
  "one region without humidity": [
    (url) => openMeteo(url, (list) => void (list[3].hourly.relative_humidity_2m = undefined)),
    "Forecast values",
  ],
  "an impossible temperature": [
    (url) => openMeteo(url, (list) => void (list[3].hourly.temperature_2m[20] = 61)),
    "Forecast values",
  ],
};
test("an answer that is not today's whole ICON forecast never replaces the last good one", () =>
  site(async (it) => {
    alone(it.db);
    await it.tick();
    const { delayed: _, ...good } = await (await it.api()).json();
    for (const [name, [answer, reason, pause = 0]] of Object.entries(refusals))
      for (const half of [0, 1]) {
        mock.timers.setTime((start + 3 * hour) * 1000);
        it.db.exec("UPDATE sources SET due=0,failures=0");
        it.asked.length = 0;
        // The first half of the country may arrive whole.
        it.answer = (url, options) => (it.asked.length > half ? answer(url, options) : openMeteo(url));
        await it.tick();
        assert.equal(it.row().last_error, reason, name);
        // The service may ask for more time, but a good forecast is kept for one day only.
        const next = (it.row().due - it.now()) / hour;
        assert.equal(next, Math.max(pause, it.asked.length * 0.75), name);
        assert.deepEqual(await (await it.api()).json(), { ...good, delayed: true }, name);
      }
  }));

test("a day-long rate limit blocks both requests until the deadline", () =>
  site(async (it) => {
    alone(it.db);
    it.answer = () => new Response("", { status: 429, headers: { "Retry-After": "86400" } });
    await it.tick();
    wait(day - 1);
    assert.equal(await it.tick(), 0);
    assert.equal(it.asked.length, 1);
    wait(1);
    assert.equal(await it.tick(), 1);
    assert.equal(it.asked.length, 2);
  }));

test("a forecast is marked late when a reading is missed and refused after a day", () =>
  site(async (it) => {
    alone(it.db);
    await it.tick();
    const seen = async (after) => {
      mock.timers.setTime((start + after) * 1000);
      const answer = await it.api();
      return [answer.status, (await answer.json()).delayed];
    };
    assert.deepEqual(await seen(3 * hour), [200, undefined]);
    assert.deepEqual(await seen(4 * hour), [200, true]);
    assert.deepEqual(await seen(day - 1), [200, true]);
    assert.deepEqual(await seen(day), [503, undefined]);
  }));

test("a healthy day asks for 4,080 locations and no bad day reaches the 10,000 of the free service", async () => {
  const refuse = () => new Response("", { status: 429 }),
    broken = () => new Response("<html>"),
    // A run that is stopped, by its processor limit or by a release, never reports back.
    stop = () => new Promise(() => {});
  for (const [name, answers] of Object.entries({
    healthy: [openMeteo],
    refused: [refuse],
    "refused in the second half": [openMeteo, refuse],
    "refused twice, then answered": [openMeteo, refuse, openMeteo, refuse, openMeteo, openMeteo],
    unusable: [openMeteo, broken],
    stopped: [stop],
  }))
    await site(async (it) => {
      alone(it.db);
      it.answer = (url) => answers[(it.asked.length - 1) % answers.length](url);
      for (let minute = 0; minute < 1440; minute++, wait(60)) {
        const run = it.tick();
        await (answers[0] === stop ? new Promise(setImmediate) : run);
      }
      const total = it.asked.flatMap((url) => new URL(url).searchParams.get("latitude").split(",")).length;
      if (name === "healthy") assert.equal(total, 4080);
      else assert.ok(total < 10000, name + " asked for " + total);
    });
});

test("the other feeds of a queue message are published before the forecast is asked for", () =>
  site(async (it) => {
    const spot = new Date(start * 1000 - 600000).toISOString().slice(0, 19).replace("T", " ");
    const fires =
      "id,lat,lon,data_hora_gmt\n1,-8.7,-63.9," + spot + ",SAT,Porto Velho,RO,BR,1100205,,,,,,Amazônia\n";
    let published;
    it.answer = async (url) => {
      if (!url.includes("open-meteo")) return new Response(fires);
      published = (await it.api("fire")).status;
      return new Response("", { status: 503 });
    };
    await schedule(it.env, start);
    const jobs = it.batches.flat(),
      job = (id) => jobs.find((j) => j.id === id);
    await it.deliver([job("heat"), job("fire")]);
    assert.deepEqual([published, it.row().last_error], [200, "Upstream 503"]);
  }));
