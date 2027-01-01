import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.js";

const request = (route) =>
  worker.fetch(new Request("https://geowatch.local/" + route));
test("directory covers all ranked distributors and eight connected utilities", async () => {
  const directory = await (await request("directory.json")).json();
  assert.equal(new Set(directory.map((row) => row[0])).size, 51);
  assert.equal(
    directory.filter((row) => row[3] && row[3] !== "portal").length,
    8,
  );
});
test("bundled map layers and city index", async () => {
  const states = await (await request("states.json")).json();
  const cities = await (await request("cities.json")).json();
  assert.ok(states.features[0].geometry.coordinates.length > 27);
  assert.equal(cities["3550308"][0], "São Paulo");
});
test("water notice survey agrees with its own definitions and the documented counts", async () => {
  const { license, about, statuses, columns, providers, served_total } =
    JSON.parse(await fs.readFile("docs/br-water.json", "utf8"));
  const sources = await fs.readFile("docs/SOURCES.md", "utf8");
  const names = Object.keys(statuses);
  assert.equal(license, "ODbL-1.0");
  assert.equal(providers.length, 28);
  assert.equal(new Set(providers.map((row) => row[0])).size, 28);
  for (const row of providers) {
    const [name, states, served, towns, status, page, area, latest, , note] =
      row;
    assert.equal(row.length, columns.length, name);
    assert.match(states, /^[A-Z]{2}$/, name);
    assert.ok(served >= 1e6 && towns >= 1, name);
    assert.ok(names.includes(status), name);
    assert.match(page, /^https:\/\/[^\s?]+$/, name);
    assert.match(latest, /^(2026-\d\d-\d\d)?$/, name);
    assert.ok(note, name);
    // A place or a date can only come from a notice that was read.
    if (!status.startsWith("notices")) assert.equal(area + latest, "", name);
    else assert.ok(area || latest, name);
  }
  assert.deepEqual(
    providers.map((row) => row[2]),
    providers.map((row) => row[2]).sort((a, b) => b - a),
  );
  const section = sources
    .split(/^## /m)
    .find((part) => part.includes("(br-water.json)"));
  const million = (n) => (n / 1e6).toFixed(1);
  const documented = [
    ...section.matchAll(/^\|([^|]+)\|\s*(\d+)\s*\|\s*([\d.]+)\s*\|$/gm),
  ];
  assert.deepEqual(
    documented.map(([, name, n, people]) => [name.trim(), +n, people]),
    names.map((name) => {
      const rows = providers.filter((row) => row[4] === name);
      return [name, rows.length, million(rows.reduce((n, r) => n + r[2], 0))];
    }),
  );
  const total = providers.reduce((n, row) => n + row[2], 0);
  assert.ok(
    section.includes(
      `serve ${million(total)} million of the ${million(served_total)} million`,
    ),
  );
  assert.ok(section.includes(`or ${Math.round((100 * total) / served_total)}%`));
  for (const text of [section, about])
    assert.match(text, /not permission to reuse/);
});
test("distributor survey agrees with the directory, its own definitions and the documented counts", async () => {
  const directory = await (await request("directory.json")).json();
  const raw = await fs.readFile("docs/br-distributors.json", "utf8");
  const sources = await fs.readFile("docs/SOURCES.md", "utf8");
  const { license, about, statuses, access, columns, distributors } =
    JSON.parse(raw);
  const names = Object.keys(statuses);
  const read = "read by Geowatch";
  const found = "public outage page found";
  const skipped = "not surveyed";
  const site = (url) => new URL(url).hostname.replace(/^www\./, "");
  const day = /^2\d{3}-\d\d-\d\d$/;
  const address = /^https:\/\/[^\s?]+$/;
  assert.equal(license, "ODbL-1.0");
  assert.equal(names.length, 5);
  for (const name of [read, found, skipped]) assert.ok(names.includes(name));
  assert.deepEqual(
    distributors.map((row) => row[0]),
    directory.map((row) => row[0]),
  );
  for (const [i, row] of distributors.entries()) {
    const [name, status, page, checked, condition, note] = row;
    const [, , link, feed] = directory[i];
    assert.equal(row.length, columns.length, name);
    assert.ok(names.includes(status), name);
    assert.equal(status === read, !!feed && feed !== "portal", name);
    assert.match(page, address, name);
    if (feed === "portal") assert.equal(page, link, name);
    if (status === found) assert.ok(new URL(page).pathname.length > 1, name);
    else if (status !== read)
      assert.ok(new URL(page).pathname === "/" || page === link, name);
    if (status !== read && !`.${site(page)}`.endsWith(`.${site(link)}`))
      assert.ok(note.includes(new URL(link).hostname), name);
    assert.match(checked, day, name);
    assert.ok(condition === "" || Object.hasOwn(access, condition), name);
    assert.ok(note || status === read, name);
    if (status === skipped) assert.equal(condition, "", name);
  }
  const section = sources
    .split(/^## /m)
    .find((part) => part.includes("(br-distributors.json)"));
  const documented = [...section.matchAll(/^\|([^|]+)\|\s*(\d+)\s*\|$/gm)];
  assert.deepEqual(
    Object.fromEntries(documented.map(([, name, n]) => [name.trim(), +n])),
    Object.fromEntries(
      names.map((name) => [
        name,
        distributors.filter((row) => row[1] === name).length,
      ]),
    ),
  );
  for (const text of [section, about])
    assert.match(text, new RegExp(`\\b${distributors.length} distributors\\b`));
  for (const [name, { summary, quotes }] of Object.entries(access)) {
    assert.ok(summary && distributors.some((row) => row[4] === name), name);
    for (const { text, addresses, checked } of quotes) {
      assert.ok(text.trim() && addresses.length, name);
      for (const url of addresses) assert.match(url, address, name);
      assert.match(checked, day, name);
    }
  }
  assert.doesNotMatch(raw, /token=|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/);
});
test("only known station links and source routes are accepted", async () => {
  assert.equal((await request("api/report?q=unlisted")).status, 400);
  assert.equal((await request("api/unlisted")).status, 404);
});
test("static map preview has no signup backend", async () => {
  const response = await worker.fetch(
    new Request("https://geowatch.local/api/signup/start", { method: "POST" }),
  );
  assert.equal(response.status, 405);
});
test("signup guidance names the mail sender and only opens confirmation for the current form", async () => {
  const { sender } = await import("../cloudflare/email.mjs");
  const code = await fs.readFile("src/app.js", "utf8");
  const signup = code.slice(code.indexOf("const alertSender ="), code.indexOf("function forget("));
  for (const country of ["BR", "US"]) {
    const dialogs = [];
    const { mailHelp, finishSignup } = vm.runInNewContext(
      signup + ";({ mailHelp, finishSignup })",
      {
        country, access: null, accessKey: (c) => c, save() {}, alertButton() {},
        t: (pt, en) => country === "BR" ? pt : en,
        dialog: (title, body) => dialogs.push({ title, body }),
        $: () => ({ focus() {} }),
        setTimeout() {},
      },
    );
    const help = mailHelp();
    assert.ok(help.includes(sender));
    assert.match(help, country === "BR" ? /Não é spam.*quarentena/ : /Not spam.*quarantine/);
    const result = { country, access: "fixture" };
    finishSignup(result, false);
    assert.equal(dialogs.length, 0);
    finishSignup(result, true);
    assert.equal(dialogs[0].title, country === "BR" ? "E-mail confirmado" : "Email confirmed");
    assert.ok(dialogs[0].body.includes(sender));
    assert.match(dialogs[0].body, country === "BR" ? /contatos/ : /contacts/);
  }
});
test("standalone requests share one upstream read per feed and hold a failed read for a minute", async (t) => {
  const network = globalThis.fetch,
    clock = Date.now,
    calls = [];
  let reply,
    now = Date.parse("2026-12-23T22:00:00Z");
  t.after(() => {
    globalThis.fetch = network;
    Date.now = clock;
  });
  Date.now = () => now;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    await wait(5);
    return reply(String(url));
  };
  const { default: server } = await import("../worker/index.js?shared-reads");
  const ask = (route) => server.fetch(new Request("https://x.test/" + route));
  const crowd = (route, size) =>
    Promise.all(Array.from({ length: size }, () => ask(route)));
  const statuses = (responses) =>
    [...new Set(responses.map((r) => r.status))].join();
  const refuse = () => new Response("", { status: 503 });

  reply = refuse;
  assert.equal(statuses(await crowd("api/ce", 50)), "503");
  assert.equal(calls.length, 1);
  assert.equal(statuses(await crowd("api/ce", 50)), "503");
  assert.equal(calls.length, 1);
  now += 59999;
  assert.equal((await ask("api/ce")).status, 503);
  assert.equal(calls.length, 1);
  now += 1;
  assert.equal(statuses(await crowd("api/ce", 50)), "503");
  assert.equal(calls.length, 2);
  now += 59999;
  assert.equal((await ask("api/ce")).status, 503);
  assert.equal(calls.length, 2);

  calls.length = 0;
  assert.equal(statuses(await crowd("api/fire", 50)), "503");
  assert.equal(calls.length, 2);
  assert.equal(statuses(await crowd("api/usfire", 20)), "503");
  assert.equal(calls.length, 3);

  calls.length = 0;
  const page = {
    Operacao: { DataDaAtualizacao: "23/12/2026 19:32:54" },
    MapaClientes: [
      { IdMunicipio: 3550308, ClientesSemLuz: 7, ClientesTotais: 100 },
    ],
  };
  reply = () =>
    new Response(
      `<input id="faltaEnergiaTableData" value="${JSON.stringify(page).replaceAll('"', "&quot;")}">`,
    );
  const served = await crowd("api/sp", 50);
  assert.equal(statuses(served), "200");
  assert.equal(calls.length, 1);
  const bodies = await Promise.all(served.map((r) => r.json()));
  assert.equal(new Set(bodies.map((b) => b.at)).size, 1);
  assert.equal(bodies[0].rows[0].n, 7);
  assert.equal((await ask("api/sp")).status, 200);
  assert.equal(calls.length, 1);
  reply = refuse;
  now += 301000;
  const stale = await crowd("api/sp", 50);
  assert.equal(statuses(stale), "200");
  assert.equal((await stale[0].json()).backup, true);
  assert.equal(calls.length, 2);
  assert.equal((await (await ask("api/sp")).json()).backup, true);
  assert.equal(calls.length, 2);

  calls.length = 0;
  const gauges = () =>
    Response.json({
      features: [
        {
          geometry: { type: "Point", coordinates: [-90, 40] },
          properties: {
            gaugelid: "TEST1",
            status: "no_flooding",
            location: "Town",
            waterbody: "River",
            state: "IL",
            obstime: new Date(now - 600000).toISOString().slice(0, 19),
            observed: "1.5",
            flood: "9",
          },
        },
      ],
    });
  reply = gauges;
  const first = await (await ask("api/usriver")).json();
  assert.equal(first.rows[0].stage, 1.5);
  now += 301000;
  reply = () => new Response("", { status: 502 });
  const delayed = await (await ask("api/usriver")).json();
  assert.equal(delayed.backup, true);
  assert.equal(calls.length, 2);
  assert.equal((await (await ask("api/usriver")).json()).backup, true);
  assert.equal(calls.length, 2);
  reply = gauges;
  const rechecked = await crowd("api/usriver?recheck=1", 20);
  assert.equal(calls.length, 3);
  const fresh = await rechecked[0].json();
  assert.equal(fresh.backup, undefined);
  assert.equal(fresh.at, now);
  now += 301000;
  reply = refuse;
  await ask("api/usriver");
  await ask("api/usriver?recheck=1");
  await ask("api/usriver?recheck=1");
  assert.equal(calls.length, 6);
  await ask("api/sp");
  assert.equal(calls.length, 7);
  await ask("api/sp?recheck=1");
  assert.equal(calls.length, 7);

  calls.length = 0;
  const stations = JSON.parse(
    await fs.readFile("src/backup.json", "utf8"),
  ).river.rows.map((row) => row.q);
  assert.equal(new Set(stations).size, 281);
  const level = (url) =>
    1 + stations.indexOf(url.split("apenas_grafico=sim&")[1]);
  const reading = (url) =>
    new Response(
      level(url) + " Cota (cm) Última medição: <b>23/12/2026 18:00</b>",
    );
  reply = reading;
  const report = (q) => "api/report?q=" + encodeURIComponent(q);
  const two = await Promise.all([
    ...Array.from({ length: 10 }, () => ask(report(stations[0]))),
    ...Array.from({ length: 10 }, () => ask(report(stations[1]))),
  ]);
  assert.equal(calls.length, 2);
  const levels = await Promise.all(
    two.map(async (r) => (await r.json()).rows.cm),
  );
  assert.equal(
    levels.join(),
    [...Array(10).fill(1), ...Array(10).fill(2)].join(),
  );
  reply = (url) => (level(url) === 3 ? refuse() : reading(url));
  assert.equal((await ask(report(stations[2]))).status, 503);
  assert.equal((await (await ask(report(stations[3]))).json()).rows.cm, 4);
  assert.equal((await ask(report(stations[2]))).status, 503);
  assert.equal(calls.length, 4);

  calls.length = 0;
  reply = refuse;
  const all = () => Promise.all(stations.slice(4).map((q) => ask(report(q))));
  assert.equal(statuses(await all()), "503");
  assert.equal(calls.length, 277);
  assert.equal(statuses(await all()), "503");
  assert.equal(calls.length, 277);
});

import vm from "node:vm";
import fs from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

test("satellite fallback, camera reuse and full-detail imagery", async () => {
  let zoom = 17,
    lat = 1.57378,
    lng = -60.5977,
    available = 17;
  let requests = [],
    drawn = [];
  const map = {
    getSize: () => ({ x: 922, y: 860 }),
    getZoom: () => zoom,
    getPixelBounds: () => ({
      min: {
        x: ((lng + 180) / 360) * 256 * 2 ** zoom - 461,
        y:
          ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) *
            256 *
            2 ** zoom -
          430,
      },
    }),
    containerPointToLayerPoint() {},
    getPane() {},
  };
  const canvas = {
    style: {},
    setAttribute() {},
    remove() {},
    getContext: () => ({
      fillRect() {
        drawn = [];
      },
      drawImage(img) {
        drawn.push(img.z);
      },
    }),
  };
  const env = {
    window: { devicePixelRatio: 2 },
    L: {
      Layer: {
        extend: (p) =>
          class {
            constructor() {
              Object.assign(this, p);
            }
          },
      },
      DomUtil: { create: () => canvas, setPosition() {} },
    },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (f) => setTimeout(f, 1),
    cancelAnimationFrame: clearTimeout,
    setTimeout,
    clearTimeout,
    AbortController,
    fetch: async (url) => {
      const key = url.split("MapServer/")[1];
      requests.push(key);
      const z = +key.split("/")[1];
      return {
        ok: z <= available || key.startsWith("tilemap"),
        headers: { get() {} },
        json: () => ({ data: Array(256).fill(z <= available ? 1 : 0) }),
        blob: () => ({ type: "image/jpeg", z }),
      };
    },
    createImageBitmap: async (obj) => obj,
  };
  vm.runInNewContext(await fs.readFile("src/satellite.js", "utf8"), env);
  const layer = env.window.geowatchSatellite();
  layer._map = map;
  async function settle() {
    await wait(190);
    for (let i = 0; i < 100 && (layer.frame || layer.running.size); i++)
      await wait(5);
    assert.equal(layer.running.size, 0);
  }
  try {
    layer.onAdd(map);
    await settle();
    assert.equal(Math.max(...drawn), 17);
    assert(!requests.some((r) => r.startsWith("tile/18/")));
    assert(
      requests
        .filter((r) => r.startsWith("tile/"))
        .every((r) => r.endsWith("?blankTile=false")),
    );
    zoom = 16;
    layer.change();
    await settle();
    requests = [];
    zoom = 17;
    layer.change();
    await settle();
    assert.equal(requests.length, 0);
    lat = -23.55;
    lng = -46.63;
    available = 18;
    layer.change();
    await settle();
    assert.equal(Math.max(...drawn), 18);
    lat = -15;
    lng = -32;
    available = 13;
    layer.change();
    await settle();
    assert.equal(Math.max(...drawn), 13);
  } finally {
    layer.onRemove();
  }
});

test("weather radar label states only what is drawn", async () => {
  const html = await fs.readFile("src/index.html", "utf8"),
    app = await fs.readFile("src/app.js", "utf8"),
    style = await fs.readFile("src/style.css", "utf8");
  assert(!html.includes("weather"));
  assert.equal(app.match(/\/weather\.js/g).length, 1);
  assert.match(app, /weather:\s*toggleSky\b/);
  assert.match(app, /overlays\[m\]\(\)\.then\(viewURL\)/);
  assert.match(app, /geowatchWeather\(map, t, stamp, country\)/);
  assert.match(
    app,
    /us\s+\? t\("Radar meteorológico", "Weather radar"\)\s+: t\("Nuvens \(satélite\)", "Clouds \(satellite\)"\)/,
  );
  const acknowledgment =
    "We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).";
  const dialogs = app.slice(
    app.indexOf("function sources()"),
    app.indexOf("const postalLabel"),
  );
  assert(dialogs.includes(acknowledgment));
  assert.equal(dialogs.match(/ \+\s+cloudCredit,\n/g).length, 3);
  assert(
    (await fs.readFile("src/licenses.txt", "utf8"))
      .replace(/\s+/g, " ")
      .includes(acknowledgment),
  );
  assert.match(
    style,
    /\.leaflet-weather-pane \{\s+z-index: 250;\s+pointer-events: none;/,
  );
  assert.equal(
    (await request("weather.js")).headers.get("content-type"),
    "application/javascript; charset=UTF-8",
  );
  assert.match(
    style,
    /body:not\(\.us\) #map\.plain \.leaflet-weather-pane \{\s+opacity: 0\.75;/,
  );
  for (const [country, english, title, body] of [
    ["US", true, "Radar unavailable", "The radar overlay could not load."],
    ["US", false, "Radar indisponível", "Não foi possível carregar o radar."],
    ["BR", true, "Clouds unavailable", "The cloud overlay could not load."],
    [
      "BR",
      false,
      "Nuvens indisponíveis",
      "Não foi possível carregar as nuvens.",
    ],
  ]) {
    const page = {},
      shown = [],
      started = [],
      host = {
        window: {},
        country,
        us: country === "US",
        map: {},
        stamp: {},
        t: (pt, en) => (english ? en : pt),
        $: (id) => (page[id] ||= { close: () => (page.closed = true) }),
        dialog: (...parts) => shown.push(parts),
        top() {},
      };
    const toggle = vm.runInNewContext(
      app.slice(
        app.indexOf("let skyAttempt"),
        app.indexOf("const overlay = L.layerGroup()"),
      ) + "; toggleSky",
      host,
    );
    await toggle();
    assert.equal(shown.length, 1);
    assert.equal(shown[0][0], title);
    assert(shown[0][1].includes("<p>" + body + "</p>"));
    host.window.geowatchWeather = (...given) => started.push(given);
    page["#retryWeather"].onclick();
    assert.equal(page.closed, true);
    assert.equal(started.length, 1);
    assert.equal(started[0][3], country);
  }
  const env = { window: {}, L: { latLngBounds: () => ({}) } };
  vm.runInNewContext(await fs.readFile("src/weather.js", "utf8"), env);
  const { sources, frame, label, wait: pause } = env.window.geowatchWeather,
    recorded =
      '{"meta": {"vcp": null, "product": "N0Q", "site": "USCOMP", "valid": "2026-12-23T21:35:00Z", "processing_time_secs": 114, "radar_quorum": "144/147"}}',
    time = Date.parse("2026-12-23T21:35:00Z");
  assert.equal(frame(recorded), time);
  for (const valid of [
    "2026-12-23",
    "2026-12-23T21:35:00",
    "2026-12-23T21:35Z",
    "2026-12-23T21:35:00+00:00",
    "2026-13-23T21:35:00Z",
    "2026-02-31T21:35:00Z",
    ["2026-12-23T21:35:00Z"],
    1798061700000,
    " 2026-12-23T21:35:00Z",
    "+002026-12-23T21:35:00Z",
    "2026-12-23T21:35:00Z ",
  ])
    assert.equal(frame(JSON.stringify({ meta: { valid } })), 0, valid);
  for (const body of ["", "<html>503</html>", "{}", '{"meta":{"valid":null}}'])
    assert.equal(frame(body), 0);
  assert.equal(
    [1, 2, 3, 4, 5, 9].map((n) => pause(n) / 60000).join(),
    "1,2,4,8,15,15",
  );

  const listed = (end) =>
    "<Domain>2026-12-23T12:00:00Z/2026-12-23T19:40:00Z/PT10M,2026-12-23T20:00:00Z/" +
    end +
    "/PT10M</Domain>";
  assert.equal(
    frame(listed("2026-12-23T21:00:00Z"), sources.BR),
    time - 2100000,
  );
  assert.equal(frame("<Domain></Domain>", sources.BR), 0);
  const started = performance.now();
  assert.throws(() => sources.BR.newest("1".repeat(3e5)));
  assert(performance.now() - started < 1000);

  const say = (facts, english = true, source = sources.US) =>
      Array.from(
        label(
          {
            now: time + 240000,
            time,
            moved: time,
            inside: true,
            drawn: 1,
            late: false,
            ...facts,
          },
          (pt, en) => (english ? en : pt),
          (at, date) =>
            new Date(at).toISOString().slice(date === false ? 11 : 0, 16) +
            " UTC",
          source,
        ),
      ).join(" | "),
    minutes = (n) => ({ now: time + n * 60000 });
  assert.equal(say({}), "Radar · 21:35 UTC · 4 min ago | ");
  assert.equal(say({}, false), "Radar · 21:35 UTC · há 4 min | ");
  assert.equal(say({ inside: false }), "Radar · 21:35 UTC · 4 min ago | ");
  assert.equal(
    say({ late: true }),
    "Radar · 21:35 UTC · 4 min ago | incomplete",
  );
  assert.equal(say(minutes(20)), "Radar · 21:35 UTC · 20 min ago | ");
  assert.equal(
    say({ now: time + 1200001, late: true }, false),
    "Radar · 21:35 UTC · há 20 min | em atraso · incompleto",
  );
  assert.equal(say(minutes(-10)), "Radar · 21:35 UTC · 0 min ago | ");
  assert.equal(
    say({ now: time - 600001 }),
    "Radar · 21:35 UTC | check the device clock",
  );
  assert.equal(
    say({ drawn: 0, near: true, late: true }),
    "Radar | zoom out to see radar",
  );
  assert.equal(
    say({ drawn: 0, near: true }, false),
    "Radar | afaste o mapa para ver o radar",
  );
  assert.equal(
    say({ drawn: 0, near: true, inside: false }),
    "Radar | no radar shown here",
  );
  const empty = { drawn: 0, now: time + 29999 };
  assert.equal(say(empty), "Radar | loading…");
  assert.equal(say({ ...empty, now: time + 30000 }), "Radar | unavailable");
  assert.equal(say({ ...empty, late: true }), "Radar | unavailable");
  assert.equal(
    say({ ...empty, late: true, inside: false }),
    "Radar | no radar shown here",
  );
  assert.equal(say(empty, false), "Radar | carregando…");
  assert.equal(
    say({ ...empty, inside: false }, false),
    "Radar | radar não exibido nesta área",
  );
  const clouds = (facts, english) => say(facts, english, sources.BR),
    [[south, west, north, east]] = sources.BR.areas,
    cos = (degrees) => Math.cos((degrees * Math.PI) / 180);
  for (const [english, texts] of [
    [
      true,
      ["Clouds | clouds not shown here", "Clouds | zoom out to see clouds"],
    ],
    [
      false,
      [
        "Nuvens | nuvens não exibidas nesta área",
        "Nuvens | afaste o mapa para ver as nuvens",
      ],
    ],
  ])
    assert.deepEqual(
      [
        clouds({ drawn: 0, inside: false }, english),
        clouds({ drawn: 0, near: true }, english),
      ],
      texts,
    );
  assert.equal(clouds(minutes(90)), "Clouds · 21:35 UTC · 90 min ago | ");
  assert.equal(
    clouds(minutes(91)),
    "Clouds · 21:35 UTC · 91 min ago | delayed",
  );
  assert.equal(
    sources.BR.note((pt, en) => en),
    "Cloud tops, not rain. Colors are tops colder than −19 °C. No color does not mean no rain or no risk. Never triggers alerts.",
  );
  assert.equal(
    sources.BR.note((pt) => pt),
    "Topo das nuvens, não chuva. As cores são topos abaixo de −19 °C. Sem cor não quer dizer sem chuva nem sem risco. Não gera alertas.",
  );
  for (const lat of [south, north])
    for (const lng of [west, east])
      assert(cos(lat) * cos(lng + 75.2) > cos(80));
});

test("weather radar follows real Leaflet tiles in real time", async () => {
  const leaflet = await fs.readFile("src/leaflet.js", "utf8"),
    code = await fs.readFile("src/weather.js", "utf8"),
    base = Date.parse("2026-12-23T21:35:00Z"),
    served = [
      [23.0025, -126.0025, 50.0025, -65.0025],
      [53.215, -170.505, 68.715, -130.505],
      [15.4425, -162.4025, 24.4425, -152.4025],
      [13.105, -71.075, 23.105, -61.075],
    ],
    running = [];
  async function open(
    view,
    { tile = () => "load", index, country = "US", ...start } = {},
  ) {
    const state = {
        tile,
        index,
        skew: 240000,
        frame: base,
        hidden: false,
        every: 200,
        waiting: [],
        ...start,
      },
      born = Date.now(),
      now = () => base + Date.now() - born + state.skew,
      timers = new Set(),
      requests = (state.requests = []),
      checks = (state.checks = []);

    class Element {
      constructor(tag) {
        Object.assign(this, { tag, children: [], events: {} });
        this.style = { opacity: "" };
        this.style.setProperty = (k, v) => (this.style[k] = v);
        this.names = new Set();
        this.textContent = "";
        this.classList = {
          add: (...names) => names.forEach((n) => this.names.add(n)),
          remove: (n) => this.names.delete(n),
          contains: (n) => this.names.has(n),
        };
      }
      get className() {
        return [...this.names].join(" ");
      }
      set className(value) {
        this.names = new Set(value.split(" "));
      }
      set innerHTML(value) {
        this.html = value;
        this.children = value.match(/<\w+/g).map((t) => new Element(t));
      }
      get lastChild() {
        return this.children.at(-1);
      }
      appendChild(child) {
        for (const node of child.tag === "#" ? child.children : [child]) {
          node.parentNode = this;
          this.children.push(node);
        }
        return child;
      }
      removeChild(child) {
        this.children = this.children.filter((node) => node !== child);
        child.parentNode = null;
      }
      remove() {
        this.removed = true;
        this.parentNode?.removeChild(this);
      }
      before(node) {
        state.label = node;
      }
      setAttribute(name, value) {
        this[name] = value;
      }
      getAttribute(name) {
        return this[name];
      }
      removeAttribute(name) {
        if (name === "src") this.url = "";
      }
      addEventListener(name, f) {
        this.events[name] = f;
      }
      removeEventListener(name) {
        delete this.events[name];
      }
      querySelectorAll(tag) {
        return this.children.flatMap((node) => [
          ...(node.tag === tag ? [node] : []),
          ...node.querySelectorAll(tag),
        ]);
      }
      get isConnected() {
        return !this.removed;
      }
      get src() {
        return this.url;
      }
      set src(url) {
        this.url = url;
        if (!url.startsWith("https:")) return;
        const [, at, z, x, y, r] = url.match(
          country === "US"
            ? /N0Q-(\d+)\/(\d+)\/(\d+)\/(\d+)\.png(?:\?r=(\d+))?$/
            : /default\/([^/]+)\/GoogleMapsCompatible_Level6\/(\d+)\/(\d+)\/(\d+)\.png$/,
        );
        const outcome = state.tile({ at: at.slice(8), z, x: +x, y: +y, r });
        requests.push({ url, at: at.slice(8), r });
        const finish = (outcome) => {
          if (this.url !== url) return;
          this.answered = url;
          this.naturalWidth = outcome === "error" ? 0 : 256;
          this.events[outcome]?.({ type: outcome });
        };
        if (outcome === "hang") state.waiting.push(finish);
        else setTimeout(finish, 5, outcome);
      }
      get complete() {
        return !this.url || this.answered === this.url;
      }
      get clientWidth() {
        return 1060;
      }
      get clientHeight() {
        return 900;
      }
      getBoundingClientRect() {
        let left = 0,
          top = 0,
          size = 0;
        if (this.tag === "img") size = country === "US" ? 256 : 512;
        for (let node = this; node; node = node.parentNode) {
          const [, x, y, scale = 1] = node.style.transform?.match(
            /translate3d\((\S+)px, ?(\S+)px, ?0\)(?: scale\((\S+)\))?/,
          ) || [, 0, 0];
          left = left * scale + Number(x);
          top = top * scale + Number(y);
          size *= scale;
        }
        return {
          left,
          top,
          right: left + (size || 1060),
          bottom: top + (size || 900),
        };
      }
    }
    const page = {
        documentElement: new Element("html"),
        get hidden() {
          return state.hidden;
        },
        createElement: (tag) => new Element(tag),
        createElementNS: (_, tag) => new Element(tag),
        createDocumentFragment: () => new Element("#"),
        querySelector: () => new Element("div"),
        addEventListener() {},
        removeEventListener() {},
      },
      requestAnimationFrame = (f) => setTimeout(f),
      host = {
        document: page,
        navigator: { userAgent: "node", platform: "node" },
        devicePixelRatio: 1,
        addEventListener() {},
        removeEventListener() {},
        requestAnimationFrame,
        cancelAnimationFrame: clearTimeout,
        getComputedStyle: () => ({ position: "relative" }),
      };
    Object.assign(page.documentElement.style, {
      transform: "",
      transition: "",
      MozPerspective: "",
    });
    const env = {
      window: host,
      document: page,
      navigator: host.navigator,
      getComputedStyle: host.getComputedStyle,
      requestAnimationFrame,
      setTimeout,
      clearTimeout,
      setInterval(f, ms) {
        assert.equal(ms, 1000);
        const id = setInterval(f, state.every);
        timers.add(id);
        running.push(id);
        return id;
      },
      clearInterval(id) {
        timers.delete(id);
        clearInterval(id);
      },
      AbortSignal: { timeout: (ms) => ms },
      TextDecoder,
      Date: class extends Date {
        static now() {
          return now();
        }
      },
      fetch: async (url, init) => {
        checks.push(Math.round((now() - base) / 60000));
        state.indexUrl = url;
        if (country === "US")
          assert.equal(
            url,
            "https://mesonet.agron.iastate.edu/data/gis/images/4326/USCOMP/n0q_0.json",
          );
        assert.equal(
          JSON.stringify(init),
          '{"cache":"no-store","referrerPolicy":"no-referrer","signal":8000}',
        );
        await state.index?.();
        const valid = new Date(state.frame).toISOString().replace(".000", "");
        if (country === "BR")
          state.body = `<Domain>${valid}/${valid}/PT10M</Domain>`;
        return new Response(state.body ?? JSON.stringify({ meta: { valid } }), {
          status: state.refused ? 503 : 200,
          headers: state.length ? { "content-length": state.length } : {},
        });
      },
    };
    vm.createContext(env);
    vm.runInContext(leaflet, env);
    env.L = host.L;
    vm.runInContext(code, env);
    const map = (state.map = env.L.map(new Element("div"), {
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0.01,
      minZoom: 3,
      maxZoom: 17,
      zoomAnimation: false,
      fadeAnimation: false,
    }).setView(view.slice(0, 2), view[2]));
    const listening = () => map._events.move?.length || 0,
      quiet = listening();
    state.start = () => {
      state.control = host.geowatchWeather(
        map,
        (pt, en) => en,
        (at) => new Date(at).toISOString().slice(11, 16) + " UTC",
        country,
      );
    };
    state.start();
    state.text = () =>
      state.label.children
        .slice(0, 2)
        .map((line) => line.textContent)
        .join(" | ");
    state.layers = () =>
      map
        .getPane("weather")
        .children.filter((n) => n.names.has("leaflet-layer"));
    state.drawn = () =>
      state
        .layers()
        .filter((layer) => layer.style.opacity > 0)
        .flatMap((layer) => layer.querySelectorAll("img"))
        .filter((node) => {
          const at = node.getBoundingClientRect(),
            [left, right] = [
              Math.max(0, at.left),
              Math.min(1060, at.right - 1),
            ],
            [top, bottom] = [Math.max(0, at.top), Math.min(900, at.bottom - 1)];
          if (!node.names.has("leaflet-tile-loaded")) return false;
          if (left >= right || top >= bottom) return false;
          const nw = map.containerPointToLatLng([left, top]),
            se = map.containerPointToLatLng([right, bottom]);
          const boxes = country === "US" ? served : [[-60, -110, 30, -15]];
          return boxes.some(([south, west, north, east]) =>
            [-720, -360, 0, 360].some(
              (turn) =>
                nw.lat > south &&
                se.lat < north &&
                nw.lng < east + turn &&
                se.lng > west + turn,
            ),
          );
        }).length;
    state.wrong = [];
    const agrees = () => /\d\d:\d\d/.test(state.text()) === state.drawn() > 0;
    state.sampler = setInterval(async () => {
      for (let i = 0; i < 5; i++) {
        if (agrees()) return;
        await wait(20);
      }
      state.wrong.push([state.text(), state.drawn()]);
    }, 100);
    running.push(state.sampler);
    state.drag = (x, y) => {
      map.fire("movestart");
      for (let i = 0; i < 10; i++) {
        map._rawPanBy(env.L.point(x / 10, y / 10));
        map.fire("move");
      }
    };
    state.shows = async (expected, note) => {
      const match = () =>
        expected.test?.(state.text()) || state.text() === expected;
      for (let i = 0; i < 40 && !match(); i++) await wait(20);
      assert(match(), [state.text(), "is not", expected, note].join(" "));
    };
    state.pass = async (seconds) => {
      await wait(30);
      state.skew += seconds * 1000;
      await wait(state.every + 100);
    };
    state.finish = async () => {
      await wait(150);
      clearInterval(state.sampler);
      assert.deepEqual(state.wrong, []);
      state.control.remove();
      assert.equal(timers.size, 0);
      assert.equal(listening(), quiet);
      assert.equal(state.layers().length, 0);
      assert.equal(state.label.removed, true);
      const before = [requests.length, checks.length];
      map.setView([39, -99], 6);
      await wait(1100);
      assert.deepEqual([requests.length, checks.length], before);
    };
    return state;
  }
  const kansas = [38, -98, 6],
    dated = "Radar · 21:35 UTC · 4 min ago | ";

  const scenarios = {
    async handover() {
      const s = await open([38, -96, 4.54]);
      await s.shows("Radar | loading…");
      assert.match(s.label.html, /role="status".*Iowa Environmental Mesonet/);
      await wait(100);
      await s.shows(dated);
      for (const node of s.map.getPane("weather").querySelectorAll("img"))
        assert.deepEqual(
          [node.crossOrigin, node.referrerPolicy],
          ["anonymous", "no-referrer"],
        );
      assert.match(
        s.requests[0].url,
        /^https:\/\/mesonet\.agron\.iastate\.edu\/c\/tile\.py\/1\.0\.0\/ridge::USCOMP-N0Q-202612232135\/5\/\d+\/\d+\.png$/,
      );
      assert.equal(s.map.getPane("weather").style.clipPath, undefined);
      assert.match(s.label.children[2].textContent, /^Echoes aloft/);
      const size = () => parseFloat(s.map.getPane("weather").style["--tile"]);
      assert(Math.abs(size() - 256 - 2 ** 0.46) < 1e-9);
      s.map.setZoom(11.49);
      await wait(100);
      assert(Math.abs(size() - 256 - 2 ** -0.49) < 1e-9);
      assert.match(s.requests.at(-1).url, /\/11\/\d+\/\d+\.png$/);
      s.map.setZoom(5);
      await wait(100);
      const count = s.requests.length;
      s.frame += 300000;
      await s.pass(280);
      assert.equal(s.checks.length, 1);
      s.tile = () => "hang";
      await s.pass(20);
      assert.equal(s.checks.length, 2);
      assert.equal(s.layers().length, 2);
      assert.deepEqual(
        s.layers().map((layer) => String(layer.style.opacity)),
        ["0.75", "0"],
      );
      assert(s.requests.slice(count).every((r) => r.at === "2140"));
      await s.shows("Radar · 21:35 UTC · 9 min ago | ");
      s.tile = ({ at }) => (at === "2135" ? "load" : "hang");
      s.map.panBy([300, 0], { animate: false });
      await wait(100);
      assert.equal(s.layers().length, 2);
      await s.pass(31);
      assert.equal(s.layers().length, 1);
      await s.shows("Radar · 21:35 UTC · 10 min ago | ");
      s.tile = () => "load";
      await s.pass(60);
      await s.shows("Radar · 21:40 UTC · 6 min ago | ");
      assert.equal(s.layers().length, 1);
      const last = s.requests.length;
      s.frame -= 300000;
      await s.pass(300);
      assert.equal(s.checks.length, 4);
      assert.equal(s.requests.length, last);
      s.index = () => Promise.reject(Error("offline"));
      await s.pass(300);
      assert.equal(s.checks.length, 5);
      s.index = null;
      await s.pass(60);
      assert.equal(s.checks.length, 6);
      s.index = () => Promise.reject(Error("offline"));
      await s.pass(300);
      assert.equal(s.checks.length, 7);
      await s.pass(60);
      assert.equal(s.checks.length, 8);
      s.hidden = true;
      await s.pass(600);
      assert.equal(s.checks.length, 8);
      await s.shows(/^Radar · 21:40 UTC · 3\d min ago \| delayed$/);
      return s;
    },
    async dragToHangingTiles() {
      const s = await open(kansas, { every: 1000 });
      await wait(100);
      s.tile = () => "hang";
      const held = s.requests.length;
      s.drag(1400, 0);
      await wait(400);
      await s.shows("Radar | loading…");
      assert.equal(s.requests.length, held);
      s.map.fire("moveend");
      await wait(400);
      assert(s.requests.length > held);
      await s.shows("Radar | loading…");
      await s.pass(27);
      await s.shows("Radar | loading…");
      await s.pass(3);
      await s.shows("Radar | unavailable");
      assert(
        s
          .layers()[0]
          .querySelectorAll("img")
          .every((n) => n.complete),
      );
      s.tile = () => "load";
      await s.pass(57);
      assert.equal(s.checks.length, 1);
      await s.pass(3);
      await s.shows("Radar · 21:35 UTC · 6 min ago | ");
      assert(s.requests.every((r) => !r.r));
      s.tile = () => "hang";
      s.waiting = [];
      s.map.setZoom(5);
      await wait(100);
      await s.shows("Radar | loading…");
      s.waiting.forEach((finish) => finish("load"));
      await wait(60);
      assert.match(s.text(), /ago \| $/);
      s.tile = () => "load";
      s.map.setZoom(7);
      await wait(100);
      s.tile = ({ x }) => (x % 2 ? "hang" : "load");
      s.map.panBy([-700, 0], { animate: false });
      await wait(100);
      await s.shows(/ago \| $/);
      await s.pass(30);
      await s.shows(/ago \| incomplete$/);
      return s;
    },
    async heldDragAcrossTheEdge() {
      const s = await open([36, -66, 7], { every: 1000 });
      await wait(100);
      await s.shows(dated);
      s.drag(1400, 0);
      await wait(400);
      await s.shows("Radar | no radar shown here");
      s.drag(-1400, 0);
      await wait(400);
      await s.shows(dated);
      s.drag(-1400, 0);
      await wait(400);
      await s.shows("Radar | loading…");
      s.skew += 31000;
      await s.shows("Radar | unavailable");
      s.tile = () => "hang";
      s.map.fire("moveend");
      await wait(60);
      assert.equal(s.text(), "Radar | loading…");
      return s;
    },
    async errorsAfterAPan() {
      const s = await open(kansas, { every: 1000 });
      await wait(1100);
      s.tile = () => "hang";
      s.map.panBy([1400, 0], { animate: false });
      await wait(150);
      assert.equal(s.text(), "Radar | loading…");
      s.waiting.forEach((finish) => finish("error"));
      await wait(100);
      assert.equal(s.text(), "Radar | unavailable");
      s.tile = () => "load";
      await s.pass(0);
      await s.pass(55);
      assert.equal(s.checks.length, 1);
      await s.pass(5);
      assert.equal(s.checks.length, 2);
      await s.shows("Radar · 21:35 UTC · 5 min ago | ");
      assert.equal(s.requests.at(-1).r, "1");
      s.tile = ({ x }) => (x % 2 ? "error" : "load");
      s.map.setZoom(7);
      await wait(200);
      await s.shows(/ago \| incomplete$/);
      s.frame -= 300000;
      await s.pass(0);
      await s.pass(60);
      assert.equal(s.requests.at(-1).at, "2135");
      assert.equal(s.requests.at(-1).r, "2");
      return s;
    },
    async outageWithAPictureOnScreen() {
      const s = await open(kansas);
      await wait(100);
      s.tile = () => "error";
      s.map.setZoom(7);
      await s.pass(0);
      for (const [i, minutes] of [1, 2, 4].entries()) {
        await s.pass(minutes * 60 - 5);
        assert.equal(s.checks.length, i + 1);
        await s.pass(5);
        assert.equal(s.checks.length, i + 2);
      }
      return s;
    },
    async previousFrame() {
      const s = await open(kansas, {
        tile: ({ at, r }) => (at === "2135" && !r ? "error" : "load"),
      });
      await wait(150);
      await s.shows("Radar · 21:30 UTC · 9 min ago | ");
      assert.equal(s.checks.length, 1);
      await s.pass(300);
      await s.shows("Radar · 21:35 UTC · 9 min ago | ");
      assert.equal(s.requests.at(-1).r, "1");
      return s;
    },
    async partialFrames() {
      const s = await open(kansas, {
        tile: ({ x }) => (x % 2 ? "error" : "load"),
      });
      await wait(150);
      await s.shows("Radar · 21:30 UTC · 9 min ago | incomplete");
      return s;
    },
    async oneTileHangs() {
      let first;
      const s = await open(kansas, {
        tile: ({ at }) => (at === "2135" && !first ? (first = "hang") : "load"),
      });
      await s.pass(27);
      await s.shows("Radar | loading…");
      await s.pass(3);
      await s.shows("Radar · 21:30 UTC · 10 min ago | ");
      return s;
    },
    async allTilesHang() {
      const s = await open(kansas, { tile: () => "hang" });
      await s.pass(31);
      await s.shows("Radar | loading…");
      await s.pass(31);
      await s.shows("Radar | unavailable");
      assert.equal(s.layers().length, 0);
      return s;
    },
    async outage() {
      const s = await open(kansas, { tile: () => "error" });
      await wait(200);
      await s.shows("Radar | unavailable");
      for (const [i, minutes] of [1, 2, 4, 8, 15, 15].entries()) {
        await s.pass(minutes * 60 - 5);
        assert.equal(s.checks.length, i + 1);
        await s.pass(5);
        assert.equal(s.checks.length, i + 2);
      }
      assert.equal(
        new Set(s.requests.map((r) => r.url)).size,
        s.requests.length,
      );
      return s;
    },
    async indexFailure() {
      const s = await open(kansas, {
        index: async () => {
          throw Error("offline");
        },
      });
      await wait(100);
      await s.shows("Radar | unavailable");
      s.index = null;
      s.tile = () => "hang";
      s.map.fire("move");
      await s.pass(60);
      s.map.fire("move");
      await s.shows("Radar | loading…");
      s.tile = () => "load";
      await s.pass(31);
      await s.shows(/^Radar · 21:30/);
      await s.pass(300);
      await s.shows(/^Radar · 21:35 UTC · \d+ min ago \| $/);
      s.index = () => new Promise(() => {});
      await s.pass(300);
      await s.pass(300);
      assert.equal(s.checks.length, 4);
      return s;
    },
    async coverage() {
      const s = await open([38, -98, 7], { tile: () => "hang" }),
        none = "Radar | no radar shown here",
        some = "Radar | loading…";
      for (const [view, expected] of [
        [[36, -63.4, 10], none],
        [[36, -64.6, 10], some],
        [[36, -127.6, 10], none],
        [[36, -126.4, 10], some],
        [[50.6, -100, 10], none],
        [[50.2, -100, 10], some],
        [[22.3, -100, 10], none],
        [[22.8, -100, 10], some],
        [[20.7, -157, 7], some],
        [[18.2, -66.4, 8], some],
        [[64, -150, 4], some],
        [[13.4, 144.8, 8], none],
        [[30, -140, 7], none],
        [[57, -120, 7], none],
        [[36, 296.6, 10], none],
        [[35.7, 139.7, 6], none],
        [[36, 262, 7], some],
        [[36, -458, 7], some],
        [[36, 622, 7], some],
        [[20, 178, 3], some],
        [[20, -190, 3], some],
      ]) {
        s.map.setView(...[view.slice(0, 2), view[2]]);
        await wait(40);
        await s.shows(expected, view.join());
      }
      return s;
    },
    async slowTilesAreNotGivenUp() {
      const s = await open(kansas, { tile: () => "hang" });
      await s.pass(20);
      s.waiting.shift()("load");
      await s.pass(20);
      assert.equal(new Set(s.requests.map((r) => r.at)).size, 1);
      s.waiting.forEach((finish) => finish("load"));
      await s.shows(/^Radar · 21:35/);
      return s;
    },
    async unreadableIndex() {
      const s = await open(kansas, { body: "{}" });
      await s.shows("Radar | unavailable");
      s.body = null;
      await s.pass(60);
      await s.shows(/^Radar · 21:35/);
      return s;
    },
    async switchedOnOutsideCoverage() {
      const s = await open([35.7, 139.7, 6]);
      await wait(100);
      const [first] = s.layers();
      await s.pass(300);
      assert.equal(s.checks.length, 2);
      assert.deepEqual(s.layers(), [first]);
      s.frame += 300000;
      await s.pass(300);
      assert.equal(s.checks.length, 3);
      assert.equal(s.layers().length, 1);
      assert.equal(s.requests.length, 0);
      s.map.setView([38, -98], 6);
      await s.shows(/^Radar · 21:40/);
      return s;
    },
    async tilesReachingPastTheEdges() {
      const s = await open(kansas);
      for (const [i, [south, west, north, east]] of served.entries())
        for (const zoom of [9, 11]) {
          const [lat, lng] = [(south + north) / 2, [-95, -150, -157, -62][i]],
            { map } = s;
          for (const [at, out] of [
            [
              [lat, west],
              [-533, 0],
            ],
            [
              [lat, east],
              [533, 0],
            ],
            [
              [north, lng],
              [0, -453],
            ],
            [
              [south, lng],
              [0, 453],
            ],
          ])
            for (const [shift, expected] of [
              [0, "Radar | no radar shown here"],
              [-0.02, /^Radar · 21:35/],
            ]) {
              const move = out.map((side) => side * (1 + shift)),
                point = map.project(at, zoom).add(move);
              map.setView(map.unproject(point, zoom), zoom);
              await wait(30);
              await s.shows(expected, [at, zoom, shift].join());
            }
        }
      return s;
    },
    async tileOverlapIsNotAPicture() {
      const s = await open([38, -107.27, 6]),
        { map } = s,
        { y } = map.project([38, -98], 6);
      map.setView(map.unproject([3840 - 530, y], 6), 6);
      await s.shows(dated);
      s.tile = () => "hang";
      map.panBy([1059, 0], { animate: false });
      await wait(200);
      await s.shows("Radar | loading…");
      return s;
    },
    async closeUp() {
      const s = await open([38, -98, 11]);
      await s.shows(dated);
      for (const zoom of [11.5, 12, 17]) {
        s.map.setView([38, -98], 11);
        await s.shows(/^Radar · 21:/);
        s.map.setView([38, -98], 11.49);
        await wait(150);
        await s.shows(/^Radar · 21:/);
        assert(s.drawn() > 0);
        const count = s.requests.length;
        s.map.setZoom(zoom);
        await s.shows("Radar | zoom out to see radar", zoom);
        assert.equal(s.drawn(), 0);
        assert.equal(s.requests.length, count);
      }
      s.frame += 600000;
      const checks = s.checks.length;
      await s.pass(600);
      assert.equal(s.checks.length, checks);
      s.map.setZoom(10);
      await s.shows(/^Radar · 21:45/);
      s.frame += 300000;
      s.tile = () => "hang";
      await s.pass(300);
      assert.equal(s.layers().length, 2);
      s.map.setZoom(13);
      await s.pass(60);
      assert.equal(s.layers().length, 2);
      return s;
    },
    async switchedOffAndOnInAnOutage() {
      const s = await open(kansas, { tile: () => "error" });
      await s.shows("Radar | unavailable");
      const toggle = async () => {
        s.control.remove();
        s.start();
        await wait(120);
      };
      for (let i = 0; i < 3; i++) await toggle();
      assert.equal(s.checks.length, 1);
      assert.equal(s.text(), "Radar | unavailable");
      await s.pass(55);
      assert.equal(s.checks.length, 1);
      await s.pass(5);
      assert.equal(s.checks.length, 2);
      let arrive;
      s.index = () => new Promise((resolve) => (arrive = resolve));
      await s.pass(120);
      assert.equal(s.checks.length, 3);
      await toggle();
      arrive();
      assert.equal(s.checks.length, 3);
      s.index = null;
      s.tile = () => "load";
      await s.pass(115);
      assert.equal(s.checks.length, 3);
      await s.pass(5);
      await s.shows(/^Radar · 21:35/);
      await toggle();
      assert.equal(s.checks.length, 5);
      return s;
    },
    async oversizedIndex() {
      const valid = '{"meta":{"valid":"2026-12-23T21:35:00Z"}}',
        s = await open(kansas, { body: valid.padEnd(20001) });
      await s.shows("Radar | unavailable");
      s.body = valid;
      s.length = 20001;
      await s.pass(60);
      assert.equal(s.checks.length, 2);
      assert.equal(s.requests.length, 0);
      s.length = null;
      let sent = 0;
      s.body = new ReadableStream({
        pull(stream) {
          stream.enqueue(new Uint8Array(4096).fill(49));
          sent++;
        },
        cancel: () => (s.cancelled = true),
      });
      await s.pass(120);
      await wait(50);
      assert.equal(s.checks.length, 3);
      assert(s.cancelled && sent < 10);
      s.body = valid.padEnd(20000);
      await s.pass(240);
      await s.shows(/^Radar · 21:35/);
      return s;
    },
    async refusedIndex() {
      const s = await open(kansas, { refused: true });
      await s.shows("Radar | unavailable");
      assert.equal(s.requests.length, 0);
      return s;
    },
    async cloudsGoBackThreeFrames() {
      const s = await open([-14, -54, 4.54], {
        country: "BR",
        frame: base - 2100000,
        tile: ({ at, x }) => (at > "23T20:30:00Z" && x % 2 ? "error" : "load"),
      });
      await s.shows("Clouds · 20:30 UTC · 69 min ago | ");
      assert.match(
        s.indexUrl,
        /LAYER=GOES-East_ABI_Band13_Clean_Infrared&TILEMATRIXSET=GoogleMapsCompatible_Level6&TIME=2026-12-23T09:35:00Z\/2026-12-23T22:35:00Z$/,
      );
      assert.match(
        s.requests.at(-1).url,
        /^https:\/\/gibs\.earthdata\.nasa\.gov\/wmts\/epsg3857\/best\/GOES-East_ABI_Band13_Clean_Infrared\/default\/2026-12-23T20:30:00Z\/GoogleMapsCompatible_Level6\/4\/\d+\/\d+\.png$/,
      );
      const size = parseFloat(s.map.getPane("weather").style["--tile"]);
      assert(Math.abs(size - 512 - 2 ** 0.46) < 1e-9);
      assert.match(s.label.children[2].textContent, /^Cloud tops, not rain/);
      assert.match(s.label.html, /NASA GIBS · NOAA GOES-East/);
      assert.equal(s.layers()[0].style.opacity, 0.6);
      assert(
        s.map
          .getPane("weather")
          .querySelectorAll("img")
          .every((node) => node.style.width === "512px"),
      );
      s.tile = () => "load";
      await s.pass(870);
      assert.equal(s.checks.length, 1);
      await s.pass(30);
      await s.shows("Clouds · 21:00 UTC · 54 min ago | ");
      await s.pass(2160);
      await s.shows(/ · 9\d min ago \| delayed$/);
      return s;
    },
    async onlyCloudsGoBackPastAPicture() {
      for (const [country, view, jump, tried] of [
        ["US", kansas, 900000, ["2150"]],
        ["BR", [-14, -54, 5], 2400000, ["22:15", "22:05", "21:55"]],
      ]) {
        const s = await open(view, { country });
        await s.shows(/ · 21:35/);
        const before = s.requests.length;
        s.frame += jump;
        s.tile = ({ at }) => (/2150|22:15|22:05/.test(at) ? "error" : "load");
        await s.pass(900);
        const times = s.requests
          .slice(before)
          .map(({ at }) => (country === "US" ? at : at.slice(3, 8)));
        assert.deepEqual([...new Set(times)], tried);
        await s.shows(country === "US" ? / · 21:35/ : / · 21:55/);
        if (country === "US") {
          s.control.remove();
          clearInterval(s.sampler);
        } else return s;
      }
    },
    async cloudsNeverGoBackToThePictureOnScreen() {
      const s = await open([-14, -54, 5], { country: "BR" });
      await s.shows(/ · 21:35/);
      await s.pass(900);
      assert.equal(s.checks.length, 2);
      await s.pass(720);
      assert.equal(s.checks.length, 2);
      const before = s.requests.length;
      s.frame += 600000;
      s.tile = () => "error";
      await s.pass(180);
      assert.equal(s.checks.length, 3);
      assert(s.requests.slice(before).every(({ at }) => at === "23T21:45:00Z"));
      return s;
    },
    async cloudsAllFailOrPartly() {
      const s = await open([-14, -54, 5], {
        country: "BR",
        tile: () => "error",
      });
      await s.shows("Clouds | unavailable");
      assert.equal(new Set(s.requests.map(({ at }) => at)).size, 4);
      s.tile = ({ x }) => (x % 2 ? "error" : "load");
      await s.pass(60);
      await s.shows("Clouds · 21:05 UTC · 35 min ago | incomplete");
      assert(s.requests.every(({ url }) => url.endsWith(".png")));
      return s;
    },
    async cloudsCloseUp() {
      const s = await open([-14, -54, 7.49], { country: "BR" });
      await s.shows(/^Clouds · 21:35/);
      assert.match(s.requests.at(-1).url, /Level6\/6\/\d+\/\d+\.png$/);
      const count = s.requests.length;
      for (const zoom of [7.5, 11, 17]) {
        s.map.setZoom(zoom);
        await s.shows("Clouds | zoom out to see clouds", zoom);
        assert.equal(s.drawn(), 0);
      }
      await s.pass(1800);
      assert.deepEqual([s.requests.length, s.checks.length], [count, 1]);
      s.map.setZoom(5);
      await s.shows(/^Clouds · 21:35/);
      return s;
    },
    async cloudsEndAtTheirArea() {
      const s = await open([-14, -54, 5], { country: "BR" }),
        none = "Clouds | clouds not shown here",
        some = /^Clouds · 21:35/;
      await s.shows(some);
      for (const [view, expected] of [
        [[-15, -13.5, 7], some],
        [[-15, -9, 7], none],
        [[-15, -112, 7], some],
        [[-15, -116, 7], none],
        [[31, -60, 7], some],
        [[35.5, -60, 7], none],
        [[-61, -60, 7], some],
        [[-63, -60, 7], none],
        [[-14, 306, 5], some],
        [[-14, -414, 5], some],
      ]) {
        s.map.setView(view.slice(0, 2), view[2]);
        await s.shows(expected, view.join());
        await wait(50);
        const { map } = s,
          turn = 360 * Math.round((view[1] + 62.5) / 360),
          a = map.latLngToLayerPoint([30, turn - 110]),
          b = map.latLngToLayerPoint([-60, turn - 15]);
        assert.equal(
          map.getPane("weather").style.clipPath,
          `polygon(${a.x}px ${a.y}px, ${b.x}px ${a.y}px, ${b.x}px ${b.y}px, ${a.x}px ${b.y}px)`,
        );
      }
      return s;
    },
    async offWhileAFrameFails() {
      const s = await open(kansas, { tile: () => "hang" });
      await wait(100);
      s.waiting.forEach((finish) => finish("error"));
      s.finish = async () => {
        clearInterval(s.sampler);
        s.control.remove();
        await wait(100);
        assert.equal(s.layers().length, 0);
      };
      return s;
    },
    async offBeforeTheIndexArrives() {
      return open(kansas, { index: () => wait(400) });
    },
    async decodedButNotYetDrawn() {
      const s = await open(kansas);
      await wait(100);
      s.tile = () => "decoded";
      s.map.setZoom(7);
      await wait(300);
      await s.shows("Radar | loading…");
      return s;
    },
  };
  try {
    await Promise.all(
      Object.values(scenarios).map(async (run) => (await run()).finish()),
    );
  } finally {
    running.forEach(clearInterval);
  }
});

test("animated assets, river geometries and IBGE coverage", async () => {
  for (const kind of ["fire", "river", "wave", "power", "alert", "tornado"]) {
    const res = await request(kind + ".webp");
    assert.equal(res.headers.get("content-type"), "image/webp");
    const raw = Buffer.from(await res.arrayBuffer());
    assert.equal(raw.toString("ascii", 8, 12), "WEBP");
  }
  const municipal = await (await request("municipal.json")).json();
  assert.ok(municipal["3550308"][0][0].length > 60);
  const reaches = await (await request("reaches.json")).json();
  const channels = await (await request("channels.json")).json();
  assert.ok(Object.keys(reaches).length >= 260);
  for (const [q, record] of Object.entries(channels)) {
    assert.equal(record[0], reaches[q][0][0]);
    assert.ok(record[1] < 1850 && record[2] <= 10000);
  }
});
test("six-hour rise from recorded SGB readings is withheld on gaps, dropouts, erratic series and hidden turns", async () => {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const report = vm.runInNewContext(code.split("export {")[0] + ";report");
  const encantado = [
    327, 332, 337, 340, 341, 344, 343, 343, 343, 343, 341, 338, 338, 338, 339,
    340, 343, 348, 353, 363, 374, 381, 393, 408, 415, 429, 444, 451, 466,
  ];
  const assisBrasil = [
    413, 414, 476, 478, 415, 415, 480, 480, 414, 414, 481, 481, 412, 411, 480,
    479, 408, 408, 478, 478, 404, 403, 475, 474, 399,
  ];
  const linhaJoseJulio = [
    335, 335, 336, 337, 338, 341, 343, 350, 364, 388, 418, 445, 468, 485, 497,
    505, 512, 515, 518, 519, 520, 521, 520, 519, 518,
  ];
  const end = Date.UTC(2026, 10, 24, 20, 30);
  const rise = (
    values,
    minutes = 15,
    limits = [500, 900],
    header = "20:30",
    missing = [],
  ) => {
    const kept = values
      .map((v, i) => [end - (values.length - 1 - i) * minutes * 60000, v])
      .filter((_, i) => !missing.includes(i));
    const found =
      report(`${values.at(-1)} Cota (cm) Última medição: <b>24/11/2026 ${header}</b>
 const labels = [${kept.map(([t]) => "'" + new Date(t).toISOString().slice(0, 19).replace("T", " ") + "'").join(", ")}]
 const valoresCota = [${kept.map((x) => x[1]).join(",")}]
 ${limits.map((v) => `{nome: "Cota", cor: "#f00", valor: "${v}.000"},`).join("")}`).rise;
    return found && { ...found };
  };
  const steady = { cm: 125, hours: 6, recent: 51 };
  const near = (limit, eta) => ({ ...steady, next: limit, eta });
  assert.deepEqual(rise(encantado), near(500, 1.6));
  assert.deepEqual(
    rise(
      encantado.filter((_, i) => i % 4 === 0),
      60,
    ),
    steady,
  );
  const ending = (before, ...steps) =>
    rise(
      steps.reduce(
        (all, step) => [...all, all.at(-1) + step],
        [...Array.from({ length: 20 }, (_, i) => 100 + 2 * i), 138 + before],
      ),
      15,
      [220],
    ).next;
  assert.equal(ending(2, 2, 2, 2, 29), 220);
  assert.equal(ending(2, 2, 2, 2, 30), undefined);
  assert.equal(ending(2, 30, 2, 2, 2), undefined);
  assert.equal(ending(2, 10, 10, 10, 30), undefined);
  assert.equal(ending(2, 10, 10, 11, 30), 220);
  assert.equal(ending(30, 10, 10, 10, 10), 220);
  assert.deepEqual(rise(encantado, 15, [466, 500]), near(500, 1.6));
  assert.deepEqual(rise(encantado, 15, [560]), near(560, 4.5));
  assert.deepEqual(rise(encantado, 15, [591]), near(591, 6));
  assert.deepEqual(rise(encantado, 15, [592]), steady);
  assert.deepEqual(rise(encantado, 15, [400]), steady);
  assert.deepEqual(rise(encantado, 15, []), steady);
  assert.deepEqual(rise(encantado.slice(7)), {
    cm: 123,
    hours: 5.25,
    recent: 51,
    next: 500,
    eta: 1.5,
  });
  const slowing = Array.from({ length: 22 }, (_, i) =>
    i < 18 ? 100 + (i * 112) / 17 : 212 + (i - 17) * 2.75,
  );
  assert.deepEqual(rise(slowing, 15, [225]), {
    cm: 123,
    hours: 5.25,
    recent: 11,
  });
  assert.equal(rise(encantado.slice(8)), null);
  assert.deepEqual(rise(encantado.toReversed()), {
    cm: -88,
    hours: 6,
    recent: -14,
  });
  assert.deepEqual(rise(linhaJoseJulio, 15, [650]), {
    cm: 183,
    hours: 6,
    recent: -2,
  });
  assert.deepEqual(rise(linhaJoseJulio.slice(0, 22), 15, [650]), {
    cm: 186,
    hours: 5.25,
    recent: 6,
  });
  const hourly = (...values) => rise(values, 60, [values.at(-1) + 5]);
  const line = (cm, recent) => ({ cm, hours: 6, recent });
  const ahead = (cm, recent, next, eta) => ({ ...line(cm, recent), next, eta });
  assert.deepEqual(
    hourly(100, 102, 104, 106, 108, 109, 110),
    ahead(10, 1, 115, 3),
  );
  assert.deepEqual(
    hourly(100, 103, 106, 109, 111, 111, 112),
    ahead(12, 1, 117, 2.5),
  );
  assert.deepEqual(hourly(100, 103, 106, 109, 111, 111.1, 112), line(12, 0.9));
  assert.deepEqual(
    hourly(100, 101.5, 103, 104.5, 106, 107.5, 109),
    line(9, 1.5),
  );
  assert.deepEqual(
    rise([100, 102, 104, 106, 108, 110, 112.3], 60, []),
    line(12.3, 2.3),
  );
  assert.deepEqual(
    rise([100, 101.6, 103.2, 104.8, 106.4, 108.2, 109.8], 60, [115]),
    line(9.8, 1.6),
  );
  assert.deepEqual(hourly(100, 120, 140, 160, 180, 180, 180), line(80, 0));
  assert.deepEqual(hourly(100, 110, 120, 151, 130, 140, 150), line(50, 10));
  assert.deepEqual(hourly(100, 120, 140, 150, 146, 147, 149), line(49, 2));
  assert.deepEqual(hourly(100, 120, 140, 150, 145, 140, 139), line(39, -1));
  assert.deepEqual(hourly(100, 120, 140, 150, 146, 146, 146), line(46, 0));
  assert.equal(hourly(100, 120, 140, 150, 145, 145, 145), null);
  assert.deepEqual(hourly(100, 80, 60, 50, 54, 54, 54), line(-46, 0));
  assert.equal(hourly(100, 80, 60, 50, 55, 55, 55), null);
  assert.equal(hourly(100, 106, 106, 103, 101, 101, 101), null);
  assert.equal(hourly(100, 94, 94, 97, 99, 99, 99), null);
  assert.equal(hourly(100, 106, 106, 103, 100, 100, 100), null);
  assert.equal(hourly(100, 94, 94, 97, 100, 100, 100), null);
  assert.deepEqual(hourly(110, 108, 104, 100, 100, 100, 105), line(-5, 5));
  assert.deepEqual(hourly(100, 94, 100, 94, 100, 102, 104), line(4, 2));
  assert.equal(hourly(100, 93.9, 100, 93.9, 100, 102, 104), null);
  assert.deepEqual(hourly(500, 470, 440, 410, 380, 350, 250), line(-250, -100));
  assert.equal(hourly(500, 470, 440, 410, 380, 350, 249), null);
  assert.deepEqual(hourly(100, 100, 100, 100, 100, 149, 149), line(49, 0));
  assert.equal(hourly(100, 100, 100, 100, 100, 150, 150), null);
  assert.deepEqual(hourly(100, 104, 108, 113, 163, 163, 163), line(63, 0));
  assert.equal(hourly(100, 104, 108, 112.5, 162.5, 162.5, 162.5), null);
  assert.equal(hourly(340, 340, 340, 340, 340, 340, 0), null);
  assert.equal(rise([100, 110, 120, 130, 140], 90), null);
  const without = (...missing) => rise(encantado, 15, [], "20:30", missing);
  assert.deepEqual(without(12, 13, 14, 15, 16), steady);
  assert.equal(without(12, 13, 14, 15, 16, 17), null);
  assert.equal(without(...encantado.keys()), null);
  assert.deepEqual(without(24, 25, 26, 27), line(125, 58));
  assert.equal(without(23, 24, 25, 26, 27), null);
  const fine = Array.from({ length: 85 }, (_, i) => 100 + i);
  const hole = (size) =>
    rise(fine, 5, [], "20:30", fine.map((_, i) => i).slice(20, 20 + size));
  assert.deepEqual(hole(17), line(72, 12));
  assert.equal(hole(18), null);
  assert.equal(
    rise(
      encantado.filter((_, i) => i % 8 === 4),
      120,
    ),
    null,
  );
  assert.equal(rise(encantado, 15, [500], "20:45"), null);
  assert.equal(rise(assisBrasil), null);
});
test("gauge detail shows the last-hour change, projects from now and stays silent on old, stored or undated reports", async () => {
  const code = await fs.readFile(
    new URL("../src/app.js", import.meta.url),
    "utf8",
  );
  const detail = (en) =>
    vm.runInNewContext(
      code.slice(
        code.indexOf("function riseInfo("),
        code.indexOf("function waterInfo("),
      ) + ";riseInfo",
      {
        t: (pt, english) => (en ? english : pt),
        num: (n) => n.toLocaleString(en ? "en-US" : "pt-BR"),
      },
    );
  const meter = (v) => v / 100 + " m";
  const at = Date.UTC(2026, 11, 23, 20, 45),
    hour = 3600000;
  const rise = { cm: 184, hours: 6, recent: 79, next: 650, eta: 4.2 };
  const show = (en, change, age = hour, stored = false) =>
    detail(en)({ t: at, rise: change }, meter, stored, at + age);
  assert.equal(
    show(false, { ...rise, recent: 79.5 }),
    '<p class="comparison">+184 cm em 6 h e +79,5 cm em cerca de uma hora até esta medição</p><details class="projection"><summary>Projeção experimental</summary><p class="explain">Se o ritmo dessas 6 h se mantivesse (+30,7 cm/h), o nível chegaria à próxima cota oficial (6.5 m) em cerca de 3 h a partir de agora. É uma extrapolação em linha reta, não uma previsão.</p></details>',
  );
  assert.equal(
    show(true, { ...rise, cm: 186, hours: 5.25, eta: 1.7 }),
    '<p class="comparison">+186 cm in 5.3 h and +79 cm in roughly the last hour before this reading</p><details class="projection"><summary>Experimental projection</summary><p class="explain">If the pace of those 5.3 h held (+35.4 cm/h), the level would reach the next official threshold (6.5 m) in less than 1 h from now. This is a straight-line extrapolation, not a forecast.</p></details>',
  );
  const line =
    '<p class="comparison">+184 cm in 6 h and +79 cm in roughly the last hour before this reading</p>';
  const minute = hour / 60;
  assert.match(show(true, { ...rise, eta: 2 }), /in about 1 h from now/);
  assert.match(show(true, { ...rise, eta: 4.6 }), /in about 4 h from now/);
  assert.match(show(true, { ...rise, eta: 6 }, 0), /in about 6 h from now/);
  assert.match(
    show(true, { ...rise, eta: 4.8 }, 15 * minute),
    /in about 5 h from now/,
  );
  assert.match(
    show(true, { ...rise, eta: 4.4 }, -30 * minute),
    /in about 4 h from now/,
  );
  assert.equal(show(true, rise, -31 * minute), "");
  assert.match(show(true, { ...rise, eta: 4.5 }, 4 * hour), /less than 1 h/);
  assert.equal(show(true, rise, 4 * hour + minute), "");
  assert.match(show(true, { ...rise, eta: 2 }, 62 * minute), /less than 1 h/);
  assert.match(show(true, { ...rise, eta: 1.1 }, 65 * minute), /less than 1 h/);
  assert.equal(show(true, { ...rise, eta: 1 }), line);
  assert.equal(show(true, { ...rise, eta: 0.9 }), line);
  assert.equal(show(true, { cm: 184, hours: 6, recent: 79 }), line);
  assert.equal(
    show(true, { cm: -0.04, hours: 6, recent: 0.04 }),
    '<p class="comparison">0 cm in 6 h and 0 cm in roughly the last hour before this reading</p>',
  );
  assert.equal(
    show(true, null),
    "<small>6-hour change unavailable: readings are missing or irregular.</small>",
  );
  assert.match(show(false, null), /indisponível/);
  for (const hidden of [
    show(true, undefined),
    show(true, null, 4 * hour + minute),
    show(true, null, -31 * minute),
    show(true, rise, hour, true),
    show(true, null, hour, true),
  ])
    assert.equal(hidden, "");
  const panel = (backup) =>
    vm.runInNewContext(
      code.slice(
        code.indexOf("function riseInfo("),
        code.indexOf("function outageShare("),
      ) + ";waterInfo",
      {
        t: (_, english) => english,
        num: String,
        matchRiver: () => null,
        reportData: { gauge: { backup } },
        Date: { now: () => at + hour },
      },
    )({ q: "gauge" }, { t: at, avg7: null, rise }, meter);
  assert.match(panel(false), /\+184 cm in 6 h .* in about 3 h from now/);
  assert.doesNotMatch(panel(true), /184|unavailable/);
});
test("every SACE status color keeps its official stage in each basin", async () => {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const river = vm.runInNewContext(code.split("export {")[0] + ";river");
  // Colors and stage names read from SACE station reports on 28 December 2026.
  const stages = [
    ["cai", "#00FF33", 0], // Normal
    ["guaiba", "#ffff33", 1], // Cota de Atenção
    ["uruguai", "#ffff00", 1], // Cota de atenção
    ["cai", "#ff6600", 2], // Cota de alerta
    ["velhas", "#ff9900", 2], // Cota de alerta
    ["paraguai", "#ff9933", 2], // Cota de Alerta
    ["guaiba", "#ff0033", 4], // Cota de Inundação
    ["uruguai", "#cc0000", 4], // Cota de inundação
    ["velhas", "#CC0000", 4], // Cota de inundação
    ["amazonas", "#cc0099", 4], // Cota de Inundação Severa
  ];
  const rows = river(
    stages
      .map(
        ([basin, color], i) => `<iframe src="relatorio.php?apenas_grafico=sim&bacia=${basin}&pm=${i}&s=${i}&sr="></iframe>
        L.circleMarker([-29.76833, -55.78750], { fillColor: "${color}" })
          .bindTooltip("7675000 - Alegrete", {permanent: false}); bounds.push([-29.76833, -55.78750]);`,
      )
      .join("\n"),
  );
  assert.equal(rows.length, stages.length);
  // The app reads rank 2 or 3 as alert stage and 4 as flood stage. Emails need 4.
  const stage = (rank) => (rank >= 4 ? 4 : rank >= 2 ? 2 : rank);
  rows.forEach((row, i) =>
    assert.equal(stage(row.rank), stages[i][2], stages[i].join(" ")),
  );
});
test("seven equally weighted days exclude current level and reject incomplete days", async () => {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const report = vm.runInNewContext(code.split("export {")[0] + ";report");
  const t = Date.UTC(2026, 1, 8, 12);
  const rows = [[t, 870]];
  for (let d = 0; d < 7; d++)
    for (let h = 1; h <= (d ? 4 : 8); h++)
      rows.push([t - (d * 24 + h) * 3600000, 100 + d]);
  const page = () => `870 Cota (cm) Última medição: <b>08/02/2026 12:00</b>
 const labels = [${rows.map(([t]) => "'" + new Date(t).toISOString().slice(0, 19).replace("T", " ") + "'").join(", ")}]
 const valoresCota = [${rows.map((row) => row[1]).join(",")}]`;
  assert.equal(report(page()).avg7, 103);
  rows.pop();
  assert.equal(report(page()).avg7, null);
});
const rainUfs =
  "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(
    " ",
  );
const rainSignIn =
  "https://sgaa.cemaden.gov.br/SGAA/rest/controle-token/tokens";
const rainDone = {
  Info: "Nenhum resultado foi encontrado para essa requisição!",
};
async function rainLab() {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const recorded = Date.UTC(2026, 11, 24, 3, 52, 15);
  const lab = vm.runInNewContext(
    code.split("export {")[0] + ";({rainFeed,rain})",
    {
      AbortSignal: {
        timeout: (ms) => {
          net.timeouts.push(ms);
          return AbortSignal.timeout(ms);
        },
      },
      Blob,
      setTimeout,
      fetch: (...args) => net.fetch(...args),
    },
  );
  const stamps = new Map();
  const stamp = (at) => {
    if (!stamps.has(at))
      stamps.set(at, new Date(at).toISOString().slice(0, 19).replace("T", " "));
    return stamps.get(at);
  };
  const reading = (at, change = {}) => ({
    cidade: "BELO HORIZONTE",
    codestacao: "invented_0",
    datahora: stamp(at),
    id_sensor: 10,
    latitude: -19.9,
    longitude: -43.9,
    nome: "Centro",
    qualificacao: "0000",
    uf: "MG",
    valor: 0,
    ...change,
  });
  // Five invented gauges: silent, set aside, with a fast clock, in rain and dry.
  const minutes = (from, to, step = 10) =>
    Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
  const readings = [
    ["silent", "AM", -3.1231, -60.4567, [110, 150, 170], [0, 0.2, 0]],
    ["aside", "MG", -20.1, -43.2, [150, 160, 180], [0.2, 0, 40]],
    ["fast", "SP", -22.3, -48.4, minutes(80, 270), Array(20).fill(0.3)],
    ["rain", "RS", -30.5, -53.6, minutes(170, 230), [0, 1, 0.5, 2, 3, 1.5, 1]],
    ["dry", "RJ", -22.7, -42.8, [60, 120], [0, 0]],
  ].flatMap(([id, uf, latitude, longitude, stamps, values]) =>
    stamps.map((minute, i) =>
      reading(Date.UTC(2026, 11, 24, 0, minute), {
        codestacao: "invented_" + id,
        cidade: "MUNICÍPIO " + uf,
        nome: "Estação " + id,
        uf,
        latitude,
        longitude,
        valor: values[i],
        qualificacao: values[i] > 30 ? "0002" : values[i] ? "0004" : "0000",
      }),
    ),
  );
  // The adapter rejects a national read with fewer than 1,000 live gauges.
  const filler = (at, count = 1026) =>
    Array.from({ length: count + 1 }, (_, i) => {
      // The last one repeats a gauge near the start of the three hours, where a whole read begins.
      const n = i < count ? i : 9;
      return reading(at - (i < count ? 600000 : 10500000), {
        codestacao: "fill" + n,
        uf: rainUfs[n % 27],
        latitude: -1,
      });
    });
  // A dry country: 1,026 gauges that report once an hour, a sixth of them at each ten minutes. The readings stop at `end`.
  const steady = (at, end = at) =>
    filler(at)
      .slice(0, 1026)
      .flatMap((r, i) => {
        const mark = (i % 6) * 600000,
          last = Math.floor((at - mark) / 3600000) * 3600000 + mark;
        return [2, 1, 0]
          .map((hours) => last - hours * 3600000)
          .filter((t) => t <= end)
          .map((t) => ({ ...r, datahora: stamp(t) }));
      });
  // Pages as the service cuts them: in time order, every page full except the last.
  const paged = (list, size) => {
    const sorted = list.toSorted((a, b) => (a.datahora < b.datahora ? -1 : 1));
    return Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
      sorted.slice(i * size, (i + 1) * size),
    );
  };
  const store = (auth = { email: "ops@example.org", password: "pw" }) => {
    const box = { auth, text: undefined, puts: [] };
    box.get = async () => box.text;
    box.put = async (text) => {
      box.text = text;
      box.puts.push(text);
    };
    return box;
  };
  const net = {
    calls: [],
    waits: [],
    timeouts: [],
    signs: 0,
    clock: 0,
    latency: 0,
  };
  // plan.sign(n) and plan.page(index, token, n) return a reply, or an Error to throw.
  const poll = async (at, box, plan = {}) => {
    Object.assign(net, { calls: [], waits: [], clock: at });
    const pages = plan.pages || [steady(at)];
    const call = async (url, options) => {
      net.calls.push({ at: net.clock, url, options });
      net.clock += net.latency;
      let reply;
      if (url === rainSignIn) {
        const n = ++net.signs;
        reply = plan.sign
          ? plan.sign(n)
          : { token: "token" + n, timeToExp: 14400000 };
      } else {
        const index = url.includes("/pcds/pcds-dados-pg?")
          ? 0
          : +/^s\+(\d+)\/==$/.exec(
              decodeURIComponent(url.split("pagina?scroll=")[1]),
            )[1] + 1;
        reply = plan.page?.(index, options.headers.token);
        if (reply === undefined)
          reply = pages[index]
            ? { data: pages[index], scroll: "s+" + index + "/==" }
            : rainDone;
      }
      if (reply instanceof Error) throw reply;
      return reply;
    };
    const pause = async (ms) => {
      net.waits.push(ms);
      net.clock += ms;
    };
    return JSON.parse(
      JSON.stringify(await lab.rainFeed(at, box, call, pause, () => net.clock)),
    );
  };
  const refusal = (status, after) =>
    Object.assign(Error("Upstream " + status), { after });
  // One line per run: requests sent, the error or the live count, the wait asked of the scheduler.
  const run = async (at, box, plan) => {
    const result = await poll(at, box, plan).catch((e) => e);
    return [
      net.calls.length,
      result.message || result.rows.length + result.dry.length,
      Math.round(result.wait),
    ];
  };
  return {
    ...lab,
    readings,
    recorded,
    reading,
    filler,
    paged,
    steady,
    store,
    net,
    poll,
    run,
    refusal,
  };
}
test("CEMADEN rain gauges are read in one national pass with a token, in UTC", async () => {
  const lab = await rainLab();
  const { recorded: at, net } = lab;
  const zone = process.env.TZ;
  // A stamp parsed as local time must not pass on a machine that happens to run in UTC.
  process.env.TZ = "America/Sao_Paulo";
  try {
    const idle = lab.store(undefined);
    idle.auth = undefined;
    assert.deepEqual(await lab.run(at, idle), [0, "CEMADEN setup", 3600]);
    assert.equal(idle.puts.length, 0);
    await assert.rejects(lab.rainFeed(at, null), /^Error: CEMADEN setup$/);
    const box = lab.store();
    const pages = lab.paged([...lab.readings, ...lab.filler(at)], 1000);
    let saved;
    const feed = await lab.poll(at, box, {
      pages,
      page(index) {
        if (!index) saved = JSON.parse(box.text);
      },
    });
    assert.deepEqual(
      net.calls.map(({ url, options }) => [
        url,
        options.method,
        { ...options.headers },
        options.body,
      ]),
      [
        [
          rainSignIn,
          "POST",
          { "Content-Type": "application/json" },
          '{"email":"ops@example.org","password":"pw"}',
        ],
        [
          "https://sws.cemaden.gov.br/PED/rest/pcds/pcds-dados-pg?rede=11&tipoestacao=1&sensor=10&datainicio=202612240052&datafim=202612240522",
          undefined,
          { token: "token1" },
          undefined,
        ],
        ...[0, 1].map((index) => [
          "https://sws.cemaden.gov.br/PED/rest/controle-paginacao/pagina?scroll=s%2B" +
            index +
            "%2F%3D%3D",
          undefined,
          { token: "token1" },
          undefined,
        ]),
      ],
    );
    // The token is stored before the first reading is requested, and the guard before the sign-in.
    assert.equal(saved.token, "token1");
    assert.equal(JSON.parse(box.puts[0]).lease, at + 900000);
    assert.equal(JSON.parse(box.text).lease, at + 290000);
    assert.equal(feed.at, at);
    assert.deepEqual(
      feed.rows.filter((r) => !r.id.startsWith("fill")),
      [
        {
          id: "invented_aside",
          name: "Estação aside",
          city: "MUNICÍPIO MG",
          uf: "MG",
          lat: -20.1,
          lng: -43.2,
          t: Date.UTC(2026, 11, 24, 3, 0),
          h3: 0.2,
          odd: 40,
        },
        {
          id: "invented_fast",
          name: "Estação fast",
          city: "MUNICÍPIO SP",
          uf: "SP",
          lat: -22.3,
          lng: -48.4,
          t: at,
          h3: 5.4,
          h1: 1.8,
        },
        {
          id: "invented_rain",
          name: "Estação rain",
          city: "MUNICÍPIO RS",
          uf: "RS",
          lat: -30.5,
          lng: -53.6,
          t: Date.UTC(2026, 11, 24, 3, 50),
          h3: 9,
          h1: 9,
        },
        {
          id: "invented_silent",
          name: "Estação silent",
          city: "MUNICÍPIO AM",
          uf: "AM",
          lat: -3.123,
          lng: -60.457,
          t: Date.UTC(2026, 11, 24, 2, 50),
          h3: 0.2,
        },
      ],
    );
    assert.deepEqual(
      [feed.dry.length, feed.dropped, feed.flagged, feed.failed, feed.partial],
      [1027, 0, 1, [], false],
    );
    assert.ok(feed.dry.some(([lat, lng]) => lat === -22.7 && lng === -42.8));
    assert.doesNotMatch(JSON.stringify(feed), /token|password|ops@/);
    assert.deepEqual(await lab.run(at + 289000, box), [0, "CEMADEN busy", 300]);
    assert.deepEqual(await lab.run(at + 290000, box), [2, 1026, NaN]);
    assert.deepEqual(
      net.calls.map(({ options }) => options.headers.token),
      ["token1", "token1"],
    );
    assert.equal(net.signs, 1);
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});
test("a malformed, implausible or unvalidated CEMADEN reading never passes as a healthy total", async () => {
  const lab = await rainLab();
  const { recorded: at, reading } = lab;
  const minutes = (n) => at - n * 60000;
  // Each case is one extra gauge beside 1,026 dry ones: its row, whether it is dry, dropped and flagged counts.
  const one = async (...list) => {
    const box = lab.store();
    const feed = await lab.poll(at, box, {
      pages: [[...list, ...lab.filler(at)]],
    });
    const [row] = feed.rows;
    return [
      row && [row.h1, row.h3, row.odd, row.t - at],
      feed.dry.length - 1026,
      feed.dropped,
      feed.flagged,
    ];
  };
  const wet = (ago, mm = 5, change) =>
    reading(minutes(ago), { valor: mm, qualificacao: "0004", ...change });
  assert.deepEqual(await one(wet(10)), [[5, 5, undefined, -600000], 0, 0, 0]);
  assert.deepEqual(await one(reading(minutes(10))), [undefined, 1, 0, 0]);
  assert.deepEqual(await one(wet(119)), [
    [undefined, 5, undefined, -7140000],
    0,
    0,
    0,
  ]);
  assert.deepEqual(await one(wet(121)), [undefined, 0, 1, 0]);
  // The hour and the three hours end at the request for a gauge whose clock is not ahead.
  assert.deepEqual(
    (await one(wet(59), wet(60, 2), wet(61, 4)))[0].slice(0, 2),
    [5, 11],
  );
  assert.deepEqual(
    (
      await one(wet(179), wet(180, 2), wet(10, 0, { qualificacao: "0000" }))
    )[0].slice(0, 2),
    [0, 5],
  );
  // A clock 40 minutes ahead: the hour ends at its last stamp and no longer covers 100 minutes of stamps.
  assert.deepEqual(
    await one(
      wet(-40, 1),
      wet(19, 2),
      wet(20, 4),
      wet(30, 8),
      wet(139, 16),
      wet(140, 32),
    ),
    [[3, 31, undefined, 0], 0, 0, 0],
  );
  assert.deepEqual(await one(wet(-89, 1), wet(10, 2)), [
    [1, 3, undefined, 0],
    0,
    0,
    0,
  ]);
  assert.deepEqual(await one(wet(-91, 1), wet(10, 2)), [
    [2, 2, undefined, -600000],
    0,
    0,
    0,
  ]);
  // Only the two quality codes seen on ordinary readings are added.
  for (const code of ["0002", "0001", "4", "", undefined, null, 4])
    assert.deepEqual(
      await one(wet(10, 33.568, { qualificacao: code }), wet(20, 0.2)),
      [[0.2, 0.2, 33.57, -600000], 0, 0, 1],
      String(code),
    );
  assert.deepEqual(await one(wet(10, 33.568, { qualificacao: "0002" })), [
    [undefined, 0, 33.57, -600000],
    0,
    0,
    1,
  ]);
  assert.deepEqual(await one(reading(minutes(10), { qualificacao: "0002" })), [
    undefined,
    1,
    0,
    1,
  ]);
  const six = (mm) => [0, 10, 20, 30, 40, 50].map((ago) => wet(ago, mm));
  assert.deepEqual((await one(...six(50.8)))[0].slice(0, 2), [304.8, 304.8]);
  assert.deepEqual(await one(...six(51)), [undefined, 0, 1, 0]);
  const long = (mm) =>
    Array.from({ length: 12 }, (_, i) => wet(65 + i * 9, mm));
  assert.deepEqual((await one(...long(95)))[0].slice(0, 2), [undefined, 1140]);
  assert.deepEqual(await one(...long(96)), [undefined, 0, 1, 0]);
  for (const nome of ["Estação de Testes", "TESTE 2", "Sala de teste"])
    assert.deepEqual(
      await one(wet(10, 5, { nome })),
      [undefined, 0, 0, 0],
      nome,
    );
  assert.deepEqual((await one(wet(10, 5, { nome: "Contestado" })))[0][0], 5);
  const bad = [
    { codestacao: 900000001 },
    { codestacao: "x" },
    { codestacao: "a b c d" },
    { codestacao: { toString: () => "invented_0" } },
    { id_sensor: 240 },
    { id_sensor: "10" },
    { datahora: "24/12/2026 03:40" },
    { datahora: null },
    { valor: -1 },
    { valor: "5" },
    { valor: null },
    { valor: Infinity },
    { latitude: "-19.9" },
    { latitude: 7 },
    { latitude: null },
    { longitude: "-43.9" },
    { longitude: 0 },
    { uf: "mg" },
    { uf: "XX" },
    { uf: ["MG"] },
    { uf: { toString: () => "MG" } },
    { uf: undefined },
  ];
  // One malformed reading leaves its gauge out whole and not the country.
  for (const change of bad)
    assert.deepEqual(
      await one(wet(10, 5, change)),
      [undefined, 0, 1, 0],
      JSON.stringify(change),
    );
  assert.deepEqual(await one(wet(20, 9), wet(10, 5, { valor: null })), [
    undefined,
    0,
    1,
    0,
  ]);
  assert.deepEqual(await one(null), [undefined, 0, 1, 0]);
  // A reading sent twice is added once.
  assert.deepEqual((await one(wet(10), wet(20, 2), wet(10)))[0][0], 7);
  const broken50 = Array.from({ length: 50 }, (_, i) =>
    wet(10, null, { codestacao: "odd" + (100 + i) }),
  );
  for (const [pages, message] of [
    [[[...broken50, ...broken50, ...lab.filler(at)]], 1026],
    [[[null, ...broken50, ...lab.filler(at)]], "CEMADEN parse"],
    [[lab.filler(at, 8001)], "CEMADEN parse"],
    [[lab.filler(at, 999)], "CEMADEN floor"],
    [[], "CEMADEN incomplete"],
    [lab.paged(lab.filler(at), 50), "CEMADEN pages"],
    [lab.paged(lab.filler(at, 80000), 30000), "CEMADEN pages"],
  ])
    assert.equal((await lab.run(at, lab.store(), { pages }))[1], message);
  assert.equal(
    (
      await lab.run(at, lab.store(), { pages: lab.paged(lab.filler(at), 53) })
    )[1],
    1026,
  );
  for (const reply of [
    { data: lab.filler(at) },
    { data: lab.filler(at), scroll: 7 },
    { data: [] },
    { data: "x", Info: 3 },
    [],
    "text",
    null,
  ])
    assert.equal(
      (
        await lab.run(at, lab.store(), {
          page: (index) => (index ? rainDone : reply),
        })
      )[1],
      Array.isArray(reply?.data) && reply.data.length
        ? "CEMADEN pages"
        : "CEMADEN parse",
      JSON.stringify(reply),
    );
  // A state with no live gauge is named. It is not drawn as a dry state.
  const gap = await lab.poll(at, lab.store(), {
    pages: [lab.filler(at, 1300).filter((r) => !["SP", "AC"].includes(r.uf))],
  });
  assert.deepEqual([gap.failed, gap.partial], [["AC", "SP"], true]);
  // Every gauge reports at least hourly. A state of 20 gauges or more with under 75% heard in 90 minutes makes the read partial.
  for (const [count, silent, partial] of [
    [20, 5, false],
    [20, 6, true],
    [19, 19, false],
  ]) {
    const state = Array.from({ length: count }, (_, i) =>
      reading(minutes(i < silent ? 91 : 89), {
        codestacao: "state" + i,
        uf: "RR",
      }),
    );
    const others = lab.filler(at, 1300).filter((r) => r.uf !== "RR");
    const { failed, ...feed } = await lab.poll(at, lab.store(), {
      pages: [[...state, ...others]],
    });
    assert.deepEqual([failed, feed.partial], [[], partial]);
  }
  // A stored state that cannot be parsed starts over. A failed read or write stops before any request.
  for (const text of [
    "",
    "{",
    "null",
    "7",
    "[]",
    '"x"',
    '{"token":7,"lease":"x","until":{},"locked":null}',
  ]) {
    const box = lab.store();
    box.text = text;
    assert.deepEqual(await lab.run(at, box), [3, 1026, NaN], text);
  }
  const broken = lab.store();
  broken.text = '{"token":"kept","until":0}';
  broken.get = async () => {
    throw Error("R2");
  };
  assert.deepEqual(await lab.run(at, broken), [0, "CEMADEN store", 300]);
  assert.equal(broken.puts.length, 0);
  const sealed = lab.store();
  sealed.put = async () => {
    throw Error("R2");
  };
  assert.deepEqual(await lab.run(at, sealed), [0, "CEMADEN store", 300]);
});
test("a CEMADEN read cut short, with a page missing or far smaller than the last one is never published", async () => {
  const lab = await rainLab();
  const { recorded: at, net, run } = lab;
  const wave = (count, step, from, name) =>
    Array.from({ length: count }, (_, i) =>
      Array.from({ length: Math.ceil(180 / step) }, (_, n) =>
        lab.reading(at - (from + n * step) * 60000, {
          codestacao: name + i,
          uf: rainUfs[i % 27],
          qualificacao: step === 10 ? "0004" : "0000",
          valor: step === 10 ? 0.2 : 0,
        }),
      ),
    ).flat();
  // Dry gauges report hourly and wet ones every ten minutes, some with a clock ahead.
  const list = [
    ...wave(1100, 60, 42, "dry"),
    ...wave(200, 10, 2, "wet"),
    ...wave(20, 10, -38, "fast"),
  ];
  const pages = lab.paged(list, 1470);
  const read = async (pages, change) => {
    const box = lab.store();
    box.text = JSON.stringify({ token: "t", ...change });
    return (await run(at, box, { pages }))[1];
  };
  assert.equal(pages.length, 5);
  assert.equal(await read(pages), 1320);
  for (let i = 1; i < pages.length; i++)
    assert.match(
      String(await read(pages.slice(0, i))),
      /incomplete|stalled/,
      "cut " + i,
    );
  for (let i = 0; i < pages.length - 1; i++)
    assert.equal(
      await read(pages.toSpliced(i, 1)),
      "CEMADEN incomplete",
      "without page " + i,
    );
  // A page may end exactly between two stamps. Where a page is missing there, both stamps are short.
  const busy = lab.paged(wave(1100, 10, 5, "wet"), 1200);
  const exact = lab.paged(wave(1100, 10, 5, "wet"), 6600);
  exact[2].pop();
  assert.equal(await read(exact), 1100);
  assert.equal(await read(busy), 1100);
  for (let i = 1; i < busy.length - 1; i++)
    assert.equal(
      await read(busy.toSpliced(i, 1)),
      "CEMADEN incomplete",
      "without busy page " + i,
    );
  // The last page of a whole read can hold only a few stamps ahead of the request.
  const sparse = lab.paged(
    [
      ...wave(1100, 10, 12, "wet"),
      ...wave(3, 180, -8, "fast"),
      ...wave(3, 180, 2, "late"),
    ],
    lab.paged(wave(1100, 10, 12, "wet"), 1e6)[0].length + 3,
  );
  assert.equal(sparse.length, 2);
  assert.equal(await read(sparse), 1106);
  // A full last page is the end with the usual message and readings ahead of the request.
  const even = lab.paged(list, list.length / 4);
  assert.equal(await read(even), 1320);
  const other = lab.store();
  other.text = '{"token":"t"}';
  assert.equal(
    (
      await run(at, other, {
        pages: even,
        page: (index) => (index === 4 ? { Info: "Erro interno" } : undefined),
      })
    )[1],
    "CEMADEN incomplete",
  );
  assert.equal(
    await read([pages[0], pages[2], pages[1], ...pages.slice(3)]),
    "CEMADEN incomplete",
  );
  assert.equal(
    await read([...pages.slice(0, 2), ...pages.slice(1)]),
    "CEMADEN incomplete",
  );
  // A cut that still ends minutes ago shows only in its last page, which is full.
  const small = lab.paged(list, 510);
  assert.equal(await read(small), 1320);
  assert.equal(await read(small.slice(0, -1)), "CEMADEN incomplete");
  // The service stops: gauges with fast clocks go on looking fresh, but nothing new arrives.
  const stopped = lab.store();
  const old = (now) =>
    [...lab.steady(now, at), ...wave(60, 10, -58, "fast")].filter(
      (r) => Date.parse(r.datahora + "Z") > now - 10800000,
    );
  const minutes = [];
  for (let m = 0; m <= 90; m += 6) {
    const now = at + m * 60000;
    if ((await run(now, stopped, { pages: [old(now)] }))[1] > 1000)
      minutes.push(m);
  }
  assert.deepEqual(minutes, [0, 6, 12, 18]);
  // Without an earlier run the share of gauges read in the last 50 minutes decides.
  for (const [m, result] of [
    [40, 1086],
    [55, "CEMADEN stalled"],
  ])
    assert.equal(
      (
        await run(at + m * 60000, lab.store(), {
          pages: [old(at + m * 60000)],
        })
      )[1],
      result,
    );
  // A reading ahead of the request is not a recent one.
  assert.equal(
    await read([
      [...lab.steady(at, at - 3300000), ...wave(120, 60, -5, "fast")],
    ]),
    "CEMADEN stalled",
  );
  // Four gauges that go on reporting do not make a running service.
  const few4 = lab.store();
  for (const [m, result] of [
    [0, 1030],
    [24, "CEMADEN stalled"],
  ]) {
    const now = at + m * 60000;
    const pages = [
      [
        ...lab.steady(now, at),
        ...Array.from({ length: 72 }, (_, i) =>
          lab.reading(now - 120000 - (i % 18) * 600000, {
            codestacao: "live" + Math.floor(i / 18),
          }),
        ),
      ],
    ];
    assert.equal((await run(now, few4, { pages }))[1], result);
  }
  // It publishes again with the first new readings, and a dry day never looks like a stop.
  assert.equal((await run(at + 5760000, stopped))[1], 1026);
  for (let m = 6; m <= 360; m += 6)
    assert.equal((await run(at + 5760000 + m * 60000, stopped))[1], 1026);
  // Compared with the last whole read for one hour. The hourly reports move the readings by a third.
  const last = { gauges: 1320, readings: list.length };
  const few = (count) =>
    lab.paged(
      list.filter(
        (r) =>
          !r.codestacao.startsWith("dry") || +r.codestacao.slice(3) < count,
      ),
      1470,
    );
  for (const [some, change, result] of [
    [few(840), { ...last, full: at - 300000 }, 1060],
    [few(830), { ...last, full: at - 300000 }, "CEMADEN incomplete"],
    [few(830), { ...last, full: at - 3599000 }, "CEMADEN incomplete"],
    [few(830), { ...last, full: at - 3600000 }, 1050],
    [
      pages,
      { gauges: 1320, readings: 2 * list.length + 2, full: at - 300000 },
      "CEMADEN incomplete",
    ],
    [
      pages,
      { gauges: 1320, readings: 2 * list.length, full: at - 300000 },
      1320,
    ],
  ])
    assert.equal(await read(some, change), result);
  const box = lab.store();
  await run(at, box, { pages });
  const saved = JSON.parse(box.text);
  assert.deepEqual(
    [saved.full, saved.gauges, saved.readings],
    [at, 1320, list.length],
  );
  // No request starts after 220 seconds. With its timeout a run ends inside the 300 second claim.
  net.latency = 19000;
  const slow = lab.store();
  slow.text = '{"token":"t"}';
  assert.deepEqual(await run(at, slow, { pages: lab.paged(list, 370) }), [
    9,
    "CEMADEN slow",
    300,
  ]);
  assert.ok(net.calls.at(-1).at - at <= 220000);
  // A renewal that comes too late in the run is not sent, not counted and does not lose the token.
  const late = lab.store();
  late.text = '{"token":"t"}';
  net.signs = 0;
  assert.deepEqual(
    await run(at, late, {
      pages: lab.paged(list, 370),
      page: (index) => (index === 8 ? lab.refusal(401) : undefined),
    }),
    [9, "CEMADEN slow", 300],
  );
  const { token, denied, locked } = JSON.parse(late.text);
  assert.deepEqual([net.signs, token, denied, locked], [0, "t", 0, 0]);
  net.latency = 0;
});
test("a CEMADEN refusal or a failed sign-in is held, honours Retry-After and is never repeated at once", async () => {
  const lab = await rainLab();
  const { recorded, net, refusal, run } = lab;
  const state = (box) => JSON.parse(box.text);
  const box = lab.store();
  let at = recorded;
  await run(at, box);
  at += 300000;
  const two = (at) => lab.paged(lab.filler(at), 1000);
  assert.deepEqual(
    await run(at, box, {
      pages: two(at),
      page: (index) => (index ? refusal(429) : undefined),
    }),
    [2, "CEMADEN 429", 3630],
  );
  assert.deepEqual(await run(at + 300000, box), [0, "CEMADEN held", 3300]);
  assert.deepEqual(await run(at + 3599000, box), [0, "CEMADEN held", 300]);
  const waits = [3630];
  for (const [after, wait] of [
    ["30", 3630],
    [undefined, 3630],
    ["30000", 30030],
    [(now) => new Date(now + 40000000).toUTCString(), 40030],
    ["999999", 86430],
  ]) {
    at += waits.at(-1) * 1000;
    const header = typeof after === "function" ? after(at) : after;
    const [requests, , got] = await run(at, box, {
      page: () => refusal(429, header),
    });
    assert.deepEqual([requests, got], [1, wait], header);
    waits.push(got);
  }
  assert.equal(net.signs, 1);
  const calm = lab.store();
  at = recorded;
  await run(at, calm);
  for (const [failure, message] of [
    [refusal(500), "CEMADEN 500"],
    [refusal(404), "CEMADEN 404"],
    [refusal(302), "CEMADEN 302"],
    [new SyntaxError("Unexpected token"), "CEMADEN parse"],
    [new TypeError("fetch failed"), "CEMADEN fetch"],
    [Error("Upstream size"), "CEMADEN fetch"],
  ]) {
    at += 660000;
    assert.deepEqual(await run(at, calm, { page: () => failure }), [
      1,
      message,
      300,
    ]);
    assert.equal(state(calm).until < at, true);
  }

  // A token refused on any page is renewed once, and the read starts over: a scroll lasts 30 seconds.
  const tokens = () =>
    net.calls.map(({ url, options }) =>
      url === rainSignIn
        ? "sign"
        : options.headers.token + (url.includes("scroll=") ? "+" : ""),
    );
  const signed = (token, change) => {
    const box = lab.store();
    box.text = JSON.stringify({ token, ...change });
    return box;
  };
  net.signs = 0;
  at = recorded;
  for (const [status, page] of [
    [401, 0],
    [401, 1],
    [400, 0],
  ]) {
    const account = signed("old");
    const [requests, live] = await run(at, account, {
      pages: two(at),
      page: (index, token) =>
        token === "old" && index === page ? refusal(status) : undefined,
    });
    const fresh = "token" + net.signs;
    assert.deepEqual(tokens(), [
      ...["old", "old+"].slice(0, page + 1),
      "sign",
      fresh,
      fresh + "+",
      fresh + "+",
    ]);
    assert.deepEqual([requests, live], [5 + page, 1026]);
    assert.equal(state(account).token, fresh);
    assert.deepEqual(
      [state(account).denied, state(account).readings],
      [0, 1027],
    );
  }
  // On a later page 400 is an expired scroll: the run fails and the token stays.
  const expired = signed("old");
  assert.deepEqual(
    await run(at, expired, {
      pages: two(at),
      page: (index) => (index ? refusal(400) : undefined),
    }),
    [2, "CEMADEN 400", 300],
  );
  assert.equal(state(expired).token, "old");
  // A fresh token that is refused too waits an hour and is not renewed again in the run.
  for (const status of [400, 401]) {
    const never = signed("old");
    net.signs = 0;
    assert.deepEqual(await run(at, never, { page: () => refusal(status) }), [
      3,
      "CEMADEN " + status,
      3630,
    ]);
    assert.equal(state(never).token, "");
    assert.deepEqual(await run(at + 3599000, never), [0, "CEMADEN held", 300]);
    assert.equal(net.signs, 1);
  }
  // A token refused within an hour of its sign-in is not renewed before that hour ends.
  const shared = lab.store();
  net.signs = 0;
  await run(at, shared);
  const refused = await run(at + 300000, shared, {
    page: () => refusal(401),
  });
  assert.deepEqual(refused, [1, "CEMADEN 401", 3630]);
  assert.equal(net.signs, 1);
  for (const [minutes, signs] of [
    [31, 1],
    [59, 1],
    [61, 2],
  ]) {
    const old = lab.store();
    net.signs = 0;
    await run(at, old);
    const now = at + minutes * 60000;
    await run(now, old, {
      page: (index, token) => (token === "token1" ? refusal(401) : undefined),
    });
    assert.equal(net.signs, signs, minutes + " minutes after a sign-in");
  }
  // A write that outlasts the claim gives the run up before the sign-in. Another run may have signed in meanwhile.
  for (const [seconds, signs, message] of [
    [219, 1, 1026],
    [221, 0, "CEMADEN slow"],
    [370, 0, "CEMADEN slow"],
  ]) {
    const pending = lab.store();
    const { put } = pending;
    let first = true;
    pending.put = async (text) => {
      if (first) net.clock += seconds * 1000;
      first = false;
      await put(text);
    };
    net.signs = 0;
    const [, got] = await run(at, pending, { pages: [lab.steady(at)] });
    assert.deepEqual([net.signs, got], [signs, message]);
  }
  // A write that takes a minute before a run is stopped still leaves an hour between two sign-ins.
  const lagging = lab.store();
  const { put } = lagging;
  let sentAt;
  lagging.put = async (text) => {
    await put(text);
    net.clock += 60000;
  };
  await run(at, lagging, {
    sign: () => {
      sentAt = net.clock;
      lagging.put = async () => {
        throw Error("stopped");
      };
      return refusal(401);
    },
  });
  assert.ok(state(lagging).locked - sentAt >= 3600000);
  // R2 takes one write a second for each object. A sign-in answered faster than that keeps its token and its wait.
  const quick = (at) => {
    const box = lab.store();
    let last = 0;
    const put = box.put;
    box.put = async (text) => {
      if (net.clock - last < 1000) throw Error("10058");
      last = net.clock;
      await put(text);
    };
    net.clock = at;
    return box;
  };
  const fast = quick(recorded);
  net.signs = 0;
  assert.deepEqual(await run(recorded, fast), [3, 1026, NaN]);
  assert.equal(state(fast).token, "token1");
  assert.equal(state(fast).lease, recorded + 290000);
  const shut = quick(recorded);
  assert.equal(
    (await run(recorded, shut, { sign: () => refusal(401) }))[2],
    3630,
  );
  assert.deepEqual(
    [state(shut).denied, state(shut).locked],
    [1, net.calls[0].at + 3600000],
  );
  const dying = lab.store();
  net.signs = 0;
  assert.deepEqual(
    await run(recorded, dying, { page: () => new TypeError("killed") }),
    [2, "CEMADEN fetch", 300],
  );
  assert.equal(state(dying).token, "token1");
  assert.deepEqual(await run(recorded + 300000, dying), [2, 1026, NaN]);
  assert.equal(net.signs, 1);

  // Any sign-in without a token, whatever its answer, waits 1, 6 and then 24 hours. Nothing is sent meanwhile.
  for (const [reply, message, first] of [
    [refusal(400), "CEMADEN sign-in 400"],
    [refusal(401), "CEMADEN sign-in 401"],
    [refusal(403), "CEMADEN sign-in 403"],
    [refusal(404), "CEMADEN sign-in 404"],
    [refusal(422), "CEMADEN sign-in 422"],
    [refusal(307), "CEMADEN sign-in 307"],
    [refusal(429, "50000"), "CEMADEN sign-in 429", 50000],
    [refusal(500), "CEMADEN sign-in 500"],
    [refusal(503), "CEMADEN sign-in 503"],
    [new TypeError("fetch failed"), "CEMADEN sign-in fetch"],
    [new SyntaxError("Unexpected token <"), "CEMADEN sign-in fetch"],
    [Error("Upstream size"), "CEMADEN sign-in fetch"],
    [{}, "CEMADEN sign-in 200"],
    [{ token: "" }, "CEMADEN sign-in 200"],
    [{ token: 7 }, "CEMADEN sign-in 200"],
    [[], "CEMADEN sign-in 200"],
  ]) {
    const locked = lab.store();
    const plan = { sign: () => reply };
    const seen = [];
    let t = recorded;
    net.signs = 0;
    for (let i = 0; i < 5; i++) {
      const [requests, got, wait] = await run(t, locked, plan);
      assert.deepEqual([requests, got], [1, message]);
      assert.deepEqual(await run(t + (wait - 31) * 1000, locked, plan), [
        0,
        "CEMADEN sign-in held",
        300,
      ]);
      seen.push(wait);
      t += wait * 1000;
    }
    assert.deepEqual(
      seen,
      [first || 3600, first || 21600, 86400, 86400, 86400].map((s) => s + 30),
      message,
    );
    assert.equal(net.signs, 5);
    assert.equal(state(locked).token, "");
    assert.deepEqual(await run(t, locked), [3, 1026, NaN]);
    assert.equal(state(locked).denied, 0);
  }
  // The attempt is stored before the request, so a run stopped during a sign-in does not repeat it.
  const stopped = lab.store();
  await run(recorded, stopped, {
    sign: () => {
      stopped.put = async () => {
        throw Error("stopped");
      };
      return refusal(401);
    },
  });
  assert.equal(state(stopped).locked, recorded + 4500000);
  assert.equal(state(stopped).denied, 1);
  // The largest run: a dead token, a sign-in and 18 pages. Never more than 9 requests start in any 60 seconds.
  const full = lab.store();
  full.text = '{"token":"dead"}';
  net.signs = 0;
  assert.deepEqual(
    await run(recorded, full, {
      pages: lab.paged(lab.filler(recorded), 58),
      page: (index, token) => (token === "dead" ? refusal(401) : undefined),
    }),
    [21, 1026, NaN],
  );
  assert.deepEqual(net.waits, Array(17).fill(10000));
  const times = net.calls.map((call) => call.at);
  assert.equal(
    Math.max(
      ...times.map((t) => times.filter((u) => u >= t && u < t + 60000).length),
    ),
    9,
  );
});
test("the CEMADEN request refuses redirects, caps the body and identifies itself", async () => {
  const lab = await rainLab();
  const { recorded: at, net } = lab;
  const sent = [];
  const answer = (body, status = 200, headers) =>
    new Response(typeof body === "string" ? body : JSON.stringify(body), {
      status,
      headers,
    });
  const serve = (plan) => {
    sent.length = 0;
    net.fetch = async (url, options) => {
      sent.push([url, options]);
      return plan(url, sent.length);
    };
  };
  const result = (box) =>
    lab.rainFeed(at, box).then(
      (feed) => feed.rows.length + feed.dry.length,
      (reason) => reason.message,
    );
  net.timeouts.length = 0;
  serve((url, n) =>
    url === rainSignIn
      ? answer({ token: "t1", timeToExp: 14400000 }, 201)
      : n === 2
        ? answer({ data: lab.filler(at), scroll: "s" })
        : answer(rainDone, 202),
  );
  const box = lab.store();
  assert.equal(await result(box), 1026);
  assert.deepEqual(
    sent.map(([url, options]) => [
      url.split("?")[0],
      options.method,
      options.redirect,
      options.signal instanceof AbortSignal,
      { ...options.headers },
      options.body,
    ]),
    [
      [
        rainSignIn,
        "POST",
        "manual",
        true,
        {
          Accept: "application/json",
          "User-Agent":
            "Geowatch (https://github.com/Tokens4Humanity/geowatch)",
          "Content-Type": "application/json",
        },
        '{"email":"ops@example.org","password":"pw"}',
      ],
      ...["pcds/pcds-dados-pg", "controle-paginacao/pagina"].map((path) => [
        "https://sws.cemaden.gov.br/PED/rest/" + path,
        undefined,
        "manual",
        true,
        {
          Accept: "application/json",
          "User-Agent":
            "Geowatch (https://github.com/Tokens4Humanity/geowatch)",
          token: "t1",
        },
        undefined,
      ]),
    ],
  );
  assert.deepEqual(net.timeouts, [20000, 20000, 20000]);
  // A redirect is a failure. Nothing is sent to the address it names, and its answer is never read as a token or as data.
  const elsewhere = { location: "https://collector.example/" };
  for (const status of [301, 302, 303, 307, 308]) {
    serve(() =>
      answer({ token: "stolen", data: lab.filler(at) }, status, elsewhere),
    );
    const lost = lab.store();
    assert.equal(await result(lost), "CEMADEN sign-in " + status);
    assert.equal(sent.length, 1);
    assert.equal(JSON.parse(lost.text).token, "");
    serve(() =>
      answer({ data: lab.filler(at), scroll: "s" }, status, elsewhere),
    );
    const signed = lab.store();
    signed.text = '{"token":"t1"}';
    assert.equal(await result(signed), "CEMADEN " + status);
    assert.equal(sent.length, 1);
  }
  for (const [reply, message] of [
    [() => answer("<html>maintenance</html>"), "CEMADEN parse"],
    [() => answer("x".repeat(4000001)), "CEMADEN fetch"],
    [() => answer(rainDone, 206), "CEMADEN 206"],
    [() => answer(rainDone, 500), "CEMADEN 500"],
    [() => answer({}, 429, { "retry-after": "7200" }), "CEMADEN 429"],
  ]) {
    serve(reply);
    const signed = lab.store();
    signed.text = '{"token":"t1"}';
    assert.equal(await result(signed), message);
    assert.equal(sent.length, 1);
    if (message.endsWith("429"))
      assert.ok(JSON.parse(signed.text).until >= at + 7200000);
  }
});
test("a day of rain polling through the scheduler stays under 12 requests a minute", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFileSync } = await import("node:fs");
  const { schedule, pollOne } = await import("../cloudflare/poll.mjs");
  const lab = await rainLab();
  const { net, refusal } = lab;
  const start = Math.floor(lab.recorded / 1000);
  // lag is the delay from the cron tick to the run. With a lag each request also takes two seconds.
  const day = async ({ lag = 0, enabled = 1, pages = 3, plan, box } = {}) => {
    const db = new DatabaseSync(":memory:");
    for (const name of ["0001_sources", "0007_feed_history", "0010_rain"])
      db.exec(readFileSync("cloudflare/migrations/" + name + ".sql", "utf8"));
    db.exec("DELETE FROM sources WHERE id<>'rain'");
    if (enabled) db.exec("UPDATE sources SET enabled=1 WHERE id='rain'");
    const jobs = [],
      times = [],
      issued = {};
    const env = {
      DB: {
        prepare(sql) {
          const statement = db.prepare(sql);
          return {
            bind: (...params) => ({
              first: () => statement.get(...params),
              run: () => ({ meta: statement.run(...params) }),
              all: () => ({ results: statement.all(...params) }),
            }),
          };
        },
      },
      POLL: {
        sendBatch: async (list) => jobs.push(...list.flatMap((m) => m.body)),
      },
      SNAPSHOTS: { put() {}, delete() {} },
    };
    let polls = 0,
      published = 0,
      clock = start;
    box ||= lab.store();
    box.clock = () => clock;
    net.signs = 0;
    // The token lasts four hours, as the service's does.
    const service = {
      sign: (n) => {
        issued["token" + n] = clock;
        return { token: "token" + n, timeToExp: 14400000 };
      },
      page: (index, token) =>
        issued[token] + 14400 > clock ? undefined : refusal(401),
    };
    for (let t = start; t < start + 86400; t += 60) {
      await schedule(env, t);
      for (const job of jobs.splice(0)) {
        clock = t + lag;
        net.latency = lag * 1000;
        const table = lab.steady(clock * 1000);
        const collect = async () => {
          try {
            return await lab.poll(clock * 1000, box, {
              pages: lab.paged(table, Math.floor(table.length / pages) + 1),
              ...service,
              ...plan?.(polls, service),
            });
          } finally {
            times.push(...net.calls.map((call) => call.at));
            clock = Math.ceil(net.clock / 1000);
          }
        };
        const result = await pollOne(env, job, collect, () => clock);
        polls++;
        published += result === "published";
      }
    }
    const busiest = Math.max(
      0,
      ...times.map(
        (t, i) => times.filter((u, j) => j >= i && u < t + 60000).length,
      ),
    );
    return [polls, published, times.length, net.signs, busiest];
  };
  const killed = lab.store();
  killed.put = async (text) => {
    if (JSON.parse(text).lease === killed.clock() * 1000 + 290000)
      throw Error("stopped before the last write");
    killed.text = text;
  };
  // Each line: runs, publications, requests, sign-ins, most requests in any 60 seconds.
  const results = {
    shippedDisabled: await day({ enabled: 0 }),
    healthy: await day(),
    healthyWithLatency: await day({ lag: 2 }),
    heavyRain: await day({ pages: 18 }),
    slowHeavyRain: await day({ lag: 8, pages: 18 }),
    tokenRefusedEveryRun: await day({
      plan: () => {
        const signed = net.signs;
        return {
          page: (index, token) =>
            token === "token" + signed ? refusal(401) : undefined,
        };
      },
    }),
    allRefused: await day({ plan: () => ({ page: () => refusal(429) }) }),
    allFailing: await day({ plan: () => ({ page: () => refusal(500) }) }),
    signInRefused: await day({ plan: () => ({ sign: () => refusal(401) }) }),
    signInFailing: await day({ plan: () => ({ sign: () => refusal(503) }) }),
    stoppedBeforeLastWrite: await day({ lag: 2, box: killed }),
  };
  assert.deepEqual(results, {
    shippedDisabled: [0, 0, 0, 0, 0],
    healthy: [288, 288, 1163, 6, 6],
    healthyWithLatency: [240, 240, 971, 6, 6],
    heavyRain: [288, 288, 5483, 6, 9],
    slowHeavyRain: [28, 0, 392, 6, 5],
    tokenRefusedEveryRun: [44, 22, 132, 22, 5],
    allRefused: [24, 0, 25, 1, 2],
    allFailing: [29, 0, 30, 1, 2],
    signInRefused: [3, 0, 3, 3, 1],
    signInFailing: [3, 0, 3, 3, 1],
    stoppedBeforeLastWrite: [240, 80, 331, 6, 6],
  });
});
test("the standalone server never reads CEMADEN, even with an account in its environment", async () => {
  const real = globalThis.fetch,
    kept = [process.env.PED_EMAIL, process.env.PED_PASSWORD];
  let sent = 0;
  globalThis.fetch = async () => {
    sent++;
    throw Error("sent");
  };
  try {
    process.env.PED_EMAIL = "ops@example.org";
    process.env.PED_PASSWORD = "pw";
    const { default: server } = await import("../worker/index.js?rain=set");
    for (let i = 0; i < 3; i++)
      assert.deepEqual(
        await (
          await server.fetch(new Request("https://geowatch.local/api/rain"))
        ).json(),
        { off: true, rows: [] },
      );
    assert.equal(sent, 0);
  } finally {
    globalThis.fetch = real;
    for (const [i, key] of ["PED_EMAIL", "PED_PASSWORD"].entries())
      if (kept[i] === undefined) delete process.env[key];
      else process.env[key] = kept[i];
  }
});
test("rain panel separates a measured zero, a silent gauge and a set-aside reading", async () => {
  const code = await fs.readFile("src/app.js", "utf8");
  const now = Date.UTC(2026, 11, 24, 2, 32);
  const view = {
    data: { rain: { rows: [], dry: [[-23.55, -46.64]], failed: [] } },
    items: [
      {
        k: "rain",
        uid: "a",
        name: "A",
        lat: -23.5,
        lng: -46.6,
        h1: 39.4,
        h3: 40,
      },
      {
        k: "rain",
        uid: "b",
        name: "B",
        lat: -23.5,
        lng: -46.6,
        h1: 0.2,
        h3: 1,
      },
      { k: "rain", uid: "c", name: "C", lat: -23.6, lng: -46.7, h1: 0, h3: 3 },
      { k: "rain", uid: "d", name: "D", lat: -3, lng: -60, h1: 80, h3: 90 },
      { k: "fire", uid: "e", name: "E", lat: -23.5, lng: -46.6 },
    ],
    selected: null,
    late: () => false,
    enabled: new Set(["rain"]),
    state: (id) => ({ 35: "SP" })[String(id).slice(0, 2)],
    row: (a) => "<" + a.name + ">",
    esc: (text) => text.replaceAll("<", "&lt;"),
    map: {
      distance: (a, b) => 111320 * Math.hypot(a[0] - b[0], a[1] - b[1]),
    },
  };
  view.data.rain.rows = view.items.filter((a) => a.k === "rain");
  const load = (en) =>
    vm.runInNewContext(
      code.slice(
        code.indexOf("const rainTotal ="),
        code.indexOf("function outageShare("),
      ) +
        ";({rainGauges,rainSummary,rainInfo,rainNear,rainScore,rainFailed})",
      {
        locale: () => (en ? "en-US" : "pt-BR"),
        num: String,
        t: (pt, english) => (en ? english : pt),
        stamp: (time) => new Date(time).toISOString(),
        Date: { now: () => now },
        ...view,
      },
    );
  const en = load(true),
    pt = load(false);
  // The feed is seven minutes old. Every age counts from now, in the summary and in the panel.
  const at = now - 7 * 60000;
  const gauge = { at, t: now - 12 * 60000, h1: 10.4, h3: 18.8 };
  const zero = { at, t: now - 12 * 60000, h1: 0, h3: 3 };
  const silent = { at, t: now - 92 * 60000 - 40000, h3: 25.6 };
  const aside = { at, t: now - 12 * 60000, h3: 0, odd: 33.57 };
  assert.equal(en.rainSummary(aside), "Reading left out of totals");
  assert.equal(pt.rainSummary(aside), "Leitura fora dos totais");
  assert.equal(
    en.rainSummary({ ...gauge, odd: 33.57 }),
    "10.4 mm in 1h · a reading is left out",
  );
  assert.equal(
    pt.rainSummary({ ...silent, odd: 33.57 }),
    "25,6 mm em 3 h · leitura há 92 min · há leitura fora dos totais",
  );
  assert.match(
    en.rainInfo({ ...aside, h3: 0.2 }),
    /3h total<b>0.2 mm<\/b><\/p><p>Not in the totals: 33.6 mm in readings with a quality code CEMADEN does not document\.</,
  );
  assert.match(
    pt.rainInfo(aside),
    /Fora dos totais: 33,6 mm em leituras com código de qualidade que o CEMADEN não documenta\./,
  );
  assert.doesNotMatch(en.rainInfo(gauge), /Not in the totals/);
  assert.match(
    en.rainInfo(aside),
    /1h total<b>no reading added in the last hour</,
  );
  assert.match(
    pt.rainInfo(aside),
    /Total em 1 h<b>sem leitura somada na última hora</,
  );
  assert.equal(en.rainSummary(gauge), "10.4 mm in 1h");
  assert.equal(pt.rainSummary(gauge), "10,4 mm em 1 h");
  assert.equal(en.rainSummary(zero), "3 mm in 3h");
  assert.equal(pt.rainSummary(zero), "3 mm em 3 h");
  assert.equal(en.rainSummary(silent), "25.6 mm in 3h · read 92 min ago");
  assert.equal(pt.rainSummary(silent), "25,6 mm em 3 h · leitura há 92 min");
  const feed = {
    rows: [{ lat: -23.4, lng: -46.4 }],
    dry: [
      [-23.6, -46.6],
      [-23.3, -46.7],
    ],
  };
  assert.equal(en.rainGauges(feed), "3 rain gauges");
  assert.equal(
    pt.rainGauges(feed, ([lat]) => lat < -23.5),
    "1 pluviômetro",
  );
  assert.equal(pt.rainGauges(undefined), "0 pluviômetros");
  const panel = en.rainInfo(gauge);
  assert.match(panel, /2026-12-24T02:20:00.000Z · 12 min ago/);
  assert.match(panel, /1h total<b>10.4 mm<\/b>/);
  assert.match(panel, /3h total<b>18.8 mm<\/b>/);
  assert.match(panel, /Dados da Rede Observacional do CEMADEN\/MCTIC\./);
  assert.match(
    pt.rainInfo(gauge),
    /Dados da Rede Observacional do CEMADEN\/MCTIC\./,
  );
  assert.doesNotMatch(panel, /24h|96h/);
  assert.match(en.rainInfo(zero), /1h total<b>0 mm<\/b>/);
  assert.match(en.rainInfo(silent), /1h total<b>no reading in the last hour</);
  assert.match(en.rainInfo(silent), / · 92 min ago</);
  assert.match(
    pt.rainInfo(silent),
    /Total em 1 h<b>sem leitura na última hora</,
  );
  assert.match(pt.rainInfo(silent), /Total em 3 h<b>25,6 mm</);
  // A gauge with a reading in the last hour always ranks above one without.
  const ranked = [
    aside,
    { h3: 1144 },
    silent,
    zero,
    { h1: 0, h3: 1144 },
    { h1: 0.2, h3: 0.2 },
    { h1: 26, h3: 26 },
    { h1: 305, h3: 305 },
  ]
    .sort((a, b) => en.rainScore(b) - en.rainScore(a))
    .map((a) => (a.h1 ?? (a.odd ? "aside" : "silent")) + "/" + a.h3);
  assert.deepEqual(ranked, [
    "305/305",
    "26/26",
    "0.2/0.2",
    "0/1144",
    "0/3",
    "silent/1144",
    "silent/25.6",
    "aside/0",
  ]);
  assert.equal(en.rainFailed(), "");
  const city = { k: "city", id: "3550308", lat: -23.5, lng: -46.6 };
  assert.match(
    en.rainNear(city),
    /3 rain gauges with a recent reading · 2 recorded rain in 3h.*Dados da Rede Observacional do CEMADEN\/MCTIC\.<\/p>/,
  );
  // A gauge with only a set-aside reading is listed and not counted as rain.
  view.items.push({
    k: "rain",
    uid: "z",
    name: "Z",
    lat: -23.5,
    lng: -46.6,
    h3: 0,
    odd: 9,
  });
  assert.match(en.rainNear(city), / · 2 recorded rain in 3h.*<Z>/);
  view.items.pop();
  view.data.rain.failed = ["SP", "RJ"];
  assert.equal(en.rainFailed(), "No live gauge: SP, RJ");
  assert.equal(pt.rainFailed(), "Sem pluviômetro ativo: SP, RJ");
  assert.match(
    en.rainNear(city),
    /No gauge in this state has a recent reading\. No information for this municipality\./,
  );
  assert.doesNotMatch(en.rainNear(city), /rain gauge/);
  assert.match(
    pt.rainNear(city),
    /Nenhum pluviômetro deste estado tem leitura recente/,
  );
  view.data.rain.failed = ["AC", "AL", "AM", "AP", "BA", "CE"];
  assert.equal(en.rainFailed(), "6 states without a live gauge · see Sources");
  assert.equal(pt.rainFailed(), "6 estados sem pluviômetro ativo · ver Fontes");
  assert.equal(en.rainFailed(true), "No live gauge: AC, AL, AM, AP, BA, CE");
  // Inside a warning area at most one gauge is listed, so rain cannot crowd out the other layers.
  const listed = vm.runInNewContext(
    code.slice(
      code.indexOf("function overlap(a) {"),
      code.indexOf("const shown = (a) =>"),
    ) + ";overlap({ paths: [] })",
    {
      items: [
        { k: "rain", name: "R1" },
        { k: "river", name: "V" },
        { k: "rain", name: "R2" },
        { k: "rain", name: "R3" },
      ],
      shown: () => true,
      late: () => false,
      inAlert: () => true,
      enabled: new Set(),
      data: {},
      us: false,
      t: (pt, english) => english,
      row: (a) => "<" + a.name + ">",
    },
  );
  assert.match(listed, /<\/h2><R1><V><p>/);
  for (const [english, label] of [
    [true, "Gauges with rain or a reading left out in 3h"],
    [false, "Pluviômetros com chuva ou leitura fora dos totais em 3 h"],
  ]) {
    const node = { dataset: { trend: "rain" } };
    await vm.runInNewContext(
      code.slice(
        code.indexOf("function trendValues("),
        code.indexOf("function sources("),
      ) + ";loadTrends()",
      {
        us: false,
        power: ["sp"],
        all: () => [node],
        get: async () => ({ series: { rain: [3, null, 5] } }),
        t: (pt, en) => (english ? en : pt),
        trendChart: (values, text) => text + " " + values.join(),
      },
    );
    assert.equal(node.innerHTML, label + " 3,,5");
  }
});
// Runs the whole page script against a stubbed page and map, then reports what it drew and wrote.
test("Brazilian warnings name the state when CAP omits the municipality", async () => {
  const { countries } = await import("./search/topics.mjs");
  const code = await fs.readFile("src/app.js", "utf8");
  const format = vm.runInNewContext(
    code.slice(code.indexOf("const alertStates ="), code.indexOf("const eventName =")) + ";brazilAlertName",
    { t: (_, english) => english },
  );
  for (const entry of countries.br.states.split("|")) {
    const code = entry.slice(0, 2), name = entry.slice(3);
    assert.equal(format("/" + code), name);
    assert.equal(format(code), name);
  }
  assert.equal(format(" / go "), "Goiás");
  assert.equal(format("Blumenau/SC"), "Blumenau, SC");
  assert.equal(format("Benjamin Constant/AM, Atalaia do Norte/AM"), "Benjamin Constant, AM");
  assert.equal(format("Brasília/DF"), "Brasília, DF");
  assert.equal(format("Rio Verde"), "Rio Verde");
  assert.equal(format("/"), "Area unspecified");
  assert.equal(format(null), "Area unspecified");
});
async function rainPage({
  country = "BR",
  rain,
  alert,
  zoom = 5,
  edit = (code) => code,
} = {}) {
  const code = edit(await fs.readFile("src/app.js", "utf8"));
  const controls = {};
  const nodes = new Map(),
    marks = [],
    icons = [],
    calls = [],
    timers = [],
    handlers = {};
  const loose = (base) =>
    new Proxy(function () {}, {
      get: (_, key) =>
        key in base
          ? base[key]
          : key === "then" || typeof key === "symbol"
            ? undefined
            : loose({}),
      set: (_, key, value) => ((base[key] = value), true),
      has: () => true,
      apply: () => loose({}),
      construct: () => loose({}),
    });
  const node = (selector) => {
    if (!nodes.has(selector))
      nodes.set(
        selector,
        loose({
          innerHTML: "",
          className: "",
          style: {},
          dataset: {},
          value: "",
          querySelector: () => null,
          querySelectorAll: () => [],
          addEventListener() {},
        }),
      );
    return nodes.get(selector);
  };
  const found = { dataset: { city: "3550308" } };
  const document = {
    body: node("body"),
    documentElement: node("html"),
    querySelector: node,
    querySelectorAll: (selector) => {
      const name = /^\[data-(k|tab)\]$/.exec(selector)?.[1];
      if (!name) return selector === "#results [data-city]" ? [found] : [];
      const html = node(name === "k" ? "#main" : "#dialog").innerHTML;
      return (controls[name] = [
        ...html.matchAll(RegExp(" data-" + name + '="(\\w+)"', "g")),
      ].map(([, value]) => ({ dataset: { [name]: value } })));
    },
    addEventListener: (type, handler) => (handlers[type] = handler),
    createElement: () => node("new" + nodes.size),
  };
  const layer = (options) => {
    const self = loose({
      options,
      addTo: () => self,
      bindTooltip: () => self,
      on: () => self,
    });
    return self;
  };
  const map = loose({
    getZoom: () => zoom,
    getSize: () => ({ x: 900, y: 740 }),
    getBounds: () => ({
      getSouth: () => -40,
      getNorth: () => 10,
      getWest: () => -80,
      getEast: () => -30,
    }),
    latLngToContainerPoint: (p) => ({
      distanceTo(q) { return Math.hypot(q.x - this.x, q.y - this.y); },
      x: 450 + ((p.lng ?? p[1]) + 52) * 24,
      y: 370 - ((p.lat ?? p[0]) + 15) * 24,
    }),
    containerPointToLatLng: () => ({ lat: -15, lng: -52 }),
    distance: (a, b) =>
      111320 *
      Math.hypot(
        (a.lat ?? a[0]) - (b.lat ?? b[0]),
        (a.lng ?? a[1]) - (b.lng ?? b[1]),
      ),
    createPane: () => ({ style: {} }),
    on: () => map,
  });
  const L = loose({
    map: () => map,
    circleMarker: (at, options) => {
      marks.push("unexpected circle");
      return layer(options);
    },
    marker: (at, options) => {
      const icon = options.icon.options;
      const pin = layer(options);
      if (icon.className.includes("scene rain")) {
        assert.match(icon.html, /sculpt rain-art/);
        pin.getElement = () => ({
          setAttribute(key, value) {
            if (key === "aria-label") marks.push(value.split(" · ").slice(0, 2).join(" · "));
          },
        });
      }
      return pin;
    },
    point: (x, y) => ({
      x, y,
      distanceTo(q) { return Math.hypot(q.x - x, q.y - y); },
    }),
    divIcon: (options) => {
      icons.push(options.className);
      return layer(options);
    },
  });
  const fetch = async (path) => {
    calls.push(path);
    const data =
      path === "/api/country"
        ? { country }
        : path.includes("outline") || path.includes("brazil")
          ? { features: [{ geometry: { coordinates: [] } }] }
          : path === "/api/rain"
            ? typeof rain === "function"
              ? rain()
              : rain
            : path.startsWith("/api/")
              ? (path.startsWith("/api/alert") && alert) || { rows: [], at: Date.now() }
              : path === "/cities.json"
                ? { 3550308: ["São Paulo", -23.55, -46.63, 11451999] }
                : ["sp", "ce", "rj", "copel", "cpfl"].map((key) => [
                    key,
                    "",
                    "https://utility.example/",
                    key,
                  ]);
    return data
      ? { ok: true, json: async () => JSON.parse(JSON.stringify(data)) }
      : { ok: false, status: 503, json: async () => ({}) };
  };
  await vm.runInNewContext(code, {
    document,
    fetch,
    L,
    window: loose({
      geowatchSatellite: () => layer(),
      geowatchInmet: { read: async () => ({ rows: [], time: Date.now() }) },
      addEventListener() {},
    }),
    matchMedia: () => ({ matches: false }),
    MutationObserver: class {
      observe() {}
    },
    ResizeObserver: class {
      observe() {}
    },
    AbortController,
    URLSearchParams,
    history: { replaceState() {} },
    location: { search: "", hash: "", pathname: "/" },
    navigator: { languages: ["en"] },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setInterval: (poll) => timers.push(poll),
    clearTimeout,
    setTimeout,
  });
  await wait(10);
  await timers[0]();
  await wait(10);
  const text = (selector) =>
    node(selector)
      .innerHTML.replace(/<[^>]+>/g, "|")
      .replace(/\|+/g, "|");
  return {
    calls,
    marks: () => [...new Set(marks.splice(0))].sort(),
    icons,
    text,
    html: (selector) => node(selector).innerHTML,
    open(uid) {
      handlers.click({
        target: {
          closest: (selector) =>
            selector === "[data-id]" ? { dataset: { id: uid } } : null,
        },
      });
      return text("#main");
    },
    search(name) {
      node("#query").value = name;
      node("#query").oninput();
      found.onclick();
      return text("#main");
    },
    async refresh() {
      await timers[0]();
      await wait(10);
      return text("#main");
    },
    press(name, value) {
      controls[name].find((b) => b.dataset[name] === value).onclick();
      return text(name === "k" ? "#main" : "#dialog");
    },
    toggle() {
      node("#toggle").onclick();
      return text("#main");
    },
    records() {
      node("#see").onclick();
      return text("#dialog") + text("#rows");
    },
    view(button) {
      node(button).onclick();
    },
    layers: () =>
      [
        ...node("#main").innerHTML.matchAll(
          /aria-checked="(\w+)" data-k="(\w+)"/g,
        ),
      ].map(([, on, k]) => k + (on === "true" ? "" : " off")),
    sources() {
      node("#sources").onclick();
      return text("#dialog");
    },
  };
}
test("a Brazilian city shows its last water test, the failures and the later tests, and says when there is none", async () => {
  const code = await fs.readFile("src/app.js", "utf8"),
    book = {
      since: 2025,
      from: "2025-12-12",
      to: "2026-12-11",
      again: { piped: [41.5, 40.2], other: [24.4, 24.5] },
      rows: {
        3205309: ["2026-12-04", 312, 3, 40, 12, 14, 4, 3],
        1100015: ["2025-03-09", 0, 0, 0, 0, 0, 0, 0],
        1100023: ["2026-12-01", 1, 0, 0, 0, 0, 0, 0],
      },
    },
    box = { innerHTML: "" },
    open = (en, get) => {
      const context = {
        locale: () => (en ? "en-US" : "pt-BR"),
        num: String,
        t: (pt, english) => (en ? english : pt),
        ext: (url, text) => "<" + url + ">" + text,
        Date,
        $: () => box,
        selected: { k: "city" },
        detail: () => context.redrawn++,
        redrawn: 0,
        asked: [],
        get: (url) => (context.asked.push(url), get()),
      };
      vm.createContext(context);
      vm.runInContext(
        code.slice(code.indexOf("const yearBooks = {}"), code.indexOf("function waterLoss(")) +
          ";this.show = waterTests",
        context,
      );
      return context;
    },
    settle = () => new Promise((done) => setImmediate(done)),
    en = open(true, async () => book),
    pt = open(false, async () => book);
  assert.match(en.show({ id: 3205309 }), /Loading…/);
  en.show({ id: 3205309 });
  assert.deepEqual(en.asked, ["/water-tests-br.json"], "one download at a time");
  await settle();
  assert.equal(en.redrawn, 1);
  const vitoria = en.show({ id: 3205309 });
  assert.match(vitoria, /15 of 352 samples positive for E. coli.*Last recorded test on December 4, 2026/);
  assert.match(vitoria, /<details [^>]+><summary>View details<\/summary>.*December 12, 2025 – December 11, 2026/);
  assert.match(vitoria, /Piped network · 3 of 312 samples.*Other supplies, including wells · 12 of 40/);
  assert.match(vitoria, /recorded address · 14.*matching address · 4.*undetected in the next test · 3/);
  assert.match(vitoria, /different sampling sites.*cannot establish whether your tap water is safe/);
  assert.doesNotMatch(vitoria, /same place|was clean|usually routine/);
  assert.match(en.show({ id: 1100015 }), /No E. coli tests in this period.*March 9, 2025/);
  assert.doesNotMatch(en.show({ id: 1100015 }), /later test/);
  assert.match(en.show({ id: 1100023 }), /0 of 1 sample positive for E. coli/);
  assert.match(en.show({ id: 1100031 }), /No E. coli test on record since January 2025.*does not establish/);
  pt.show({ id: 1 });
  await settle();
  assert.match(pt.show({ id: 1 }), /Nenhum teste de E. coli .*Isso não garante/);
  assert.match(pt.show({ id: 3205309 }), /15 de 352 amostras com E. coli.*4 de dezembro de 2026.*Ver detalhes.*correspondente · 4.*teste seguinte · 3/);
  for (const [bad, located, again, clean] of [[1,1,0,0],[1,1,1,1],[2,1,1,0],[5,5,0,0],[5,5,1,1],[5,5,3,0],[5,5,3,3]]) {
    book.rows[1] = ["2026-12-01", 20, bad, 0, 0, located, again, clean];
    const shown = en.show({ id: 1 });
    assert(shown.includes("recorded address · " + located));
    assert(shown.includes("matching address · " + again));
    assert.equal(shown.includes("undetected in the next test · " + clean), again > 0);
    assert(!shown.split("<details")[0].includes("matching address"));
  }
  delete book.rows[1];
  const down = open(true, async () => {
    throw Error("offline");
  });
  down.show({ id: 1 });
  await settle();
  assert.equal(box.innerHTML, "Unavailable right now.");
  down.show({ id: 1 });
  assert.equal(down.asked.length, 2, "it tries again when the panel is drawn again");
});
test("the panel of a city shows its water loss, and a doubt instead of an unlikely figure", async () => {
  const code = await fs.readFile("src/app.js", "utf8"),
    book = {
      year: 2025,
      liters: 364,
      half: [28.4, 143],
      rows: {
        3201308: [62.1, 28.4, 876, 104426, 56608, 0, 0],
        3205002: [38.6, 29.7, 591, 82000, 19000, 14832, 0],
        3106200: [78.4, 78.2, 2679, 772149, 2125, 0, 1],
        1: [91, 91, 700, 1500, 0, 0, 2],
        2: [0.4, 0.4, 3, 130, 0, 0, 0],
        3: [1.2, 1.2, 5, 130, 0, 0, 0],
        4: [71.7, 71.7, 1071, 1960, 0, 0, 3],
        5: [40, 40, 300, 50000, 0, 1500, 0],
      },
    },
    page = {},
    open = (en) => {
      const context = {
        locale: () => (en ? "en-US" : "pt-BR"),
        t: (pt, english) => (en ? english : pt),
        ext: (url, text) => "<" + url + ">" + text,
        $: (path) => page[path],
        selected: { k: "city" },
        detail: () => {},
        get: async () => book,
      };
      vm.createContext(context);
      vm.runInContext(
        code.slice(code.indexOf("const yearBooks = {}"), code.indexOf("function outageShare(")) +
          ";this.show = (id) => waterLoss({ id })",
        context,
      );
      return context.show;
    },
    en = open(true),
    pt = open(false);
  assert.match(en(1), /Loading…/);
  assert.match(pt(1), /Carregando…/);
  await new Promise((done) => setImmediate(done));
  const cariacica = en(3201308);
  assert.match(cariacica, /<b>62 of every 100 liters that stay in the city are lost<\/b><br>That is 876 liters lost a day.*average is 364, and half of the cities lose less than 143/);
  assert.match(cariacica, /104 million m³ enter each year, and 57 million m³ go on.*28.4% of what enters.*62.1% of what stays/);
  assert.match(cariacica, /Half of the cities lose less than 28.4%/);
  assert.doesNotMatch(cariacica, /exceeds the water treated|in doubt<\/b>/);
  assert.match(pt(3201308), /<b>De cada 100 litros que ficam na cidade, 62 se perdem<\/b>.*Entram 104 milhões de m³ por ano, e 57 milhões de m³ seguem.*28,4% do que entra/);
  const summary = (text) => text.split("<details")[0];
  assert.match(summary(pt(3205002)), /supera a tratada em 15 milhões de m³/, "a heavy caution goes next to the percentage");
  assert.doesNotMatch(summary(pt(5)), /supera a tratada/);
  assert.match(pt(5), /supera a tratada em 1,5 milhão de m³/);
  const doubtful = en(3106200);
  assert.match(doubtful, /<b>Figure in doubt<\/b><br>The reported loss is 2,679 liters.*more than three times/);
  assert(!/\d%|of every 100/.test(summary(doubtful)), "no percentage in the summary of a doubtful figure");
  assert.match(doubtful, /The published loss is 78.2% of what enters.*78.4% of what stays/);
  assert.doesNotMatch(doubtful, /Half of the cities/);
  assert.match(pt(1), /Dado em dúvida.*menos de um terço da média.*Entram 1,5 milhão de m³ por ano\. No total publicado para a cidade, nada segue/);
  assert.match(summary(pt(4)), /Dado em dúvida.*não bate com o total publicado/);
  assert.match(pt(4), /Entram 2 milhões de m³ por ano/, "the plural follows the rounded number");
  assert.match(pt(2), /menos de 1 se perde</);
  assert.match(en(2), /Less than 1 of every 100 liters that stay in the city is lost/);
  assert.match(pt(3), /, 1 se perde</);
  assert.match(en(9), /no complete loss figure for 2025.*does not mean/);
  page["#waterLoss details"] = { open: true, dataset: { city: "2" } };
  assert.match(en(2), /data-city="2" open>/);
  assert.doesNotMatch(en(3), / open>/);
});
test("the panel asks for the water loss only in Brazil, and a failed file says so and is tried again", async () => {
  const code = await fs.readFile("src/app.js", "utf8"),
    [, line] = code.match(/\((!us && a\.k === "city" && a\.id \? .*? : "")\);/),
    settled = () => new Promise((done) => setImmediate(done));
  for (const answer of [() => Promise.reject(new Error("offline")), async () => ({})]) {
    const asked = [],
      page = { "#waterTests": {}, "#waterLoss": {} },
      context = {
        locale: () => "en-US",
        t: (pt, en) => en,
        $: (path) => page[path],
        selected: { k: "city" },
        detail: () => {},
        get: (file) => (asked.push(file), answer()),
      };
    vm.createContext(context);
    vm.runInContext(
      code.slice(code.indexOf("const yearBooks = {}"), code.indexOf("function outageShare(")) +
        ";this.panel = (us, a) => " + line,
      context,
    );
    const city = { k: "city", id: 3205309 };
    assert.equal(context.panel(true, city), "");
    assert.equal(context.panel(false, { k: "river", id: 1 }), "");
    assert.deepEqual(asked, []);
    assert.match(context.panel(false, city), /id="waterTests".*Water loss.*id="waterLoss">Loading/);
    assert.deepEqual(asked, ["/water-tests-br.json", "/water-loss-cities-br.json"]);
    for (const file of asked) assert.equal((await request(file.slice(1))).status, 200, file);
    await settled();
    for (const box of Object.values(page)) assert.equal(box.innerHTML, "Unavailable right now.");
    context.panel(false, city);
    assert.equal(asked.length, 4, "it tries again when the panel is drawn again");
    await settled();
  }
});
test("the bundled water loss of every city is in range and marks what is out of scale", async () => {
  const cities = await (await request("cities.json")).json(),
    book = await (await request("water-loss-cities-br.json")).json(),
    region = await (await request("water-loss-br.json")).json(),
    rows = Object.entries(book.rows),
    clear = rows.filter(([, row]) => !row[6]).map(([, row]) => row[0]).sort((a, b) => a - b);
  assert.deepEqual(Object.keys(book).sort(), ["half", "liters", "published", "rows", "year"]);
  assert(rows.length > 4500 && clear.length > 0.9 * rows.length);
  assert(Math.abs(clear[clear.length >> 1] - book.half[0]) < 0.2);
  for (const [id, row] of rows) {
    assert(cities[id], id);
    assert(row.length === 7 && row.every((n) => Number.isFinite(n) && n >= 0), id);
    const [stays, published, liters, enters, passes, , doubt] = row;
    assert(published <= stays && stays <= 100 && passes <= enters && [0, 1, 2, 3].includes(doubt), id);
    if (doubt !== 3) assert.equal(doubt === 1, liters > 3 * book.liters, id);
  }
  // Figures of 2025, so that a change in the script or in the file is noticed.
  const known = {
    1302603: [45.2, 45.2, 667, 0], // Manaus: one utility, which buys part of its water
    1501402: [15.5, 15.5, 357, 3], // Belém and Aracaju: a second utility took over in the year
    2800308: [71.7, 71.7, 1071, 3],
    2927408: [53.7, 53.7, 576, 0], // Salvador
    3106200: [78.4, 78.2, 2679, 1], // Belo Horizonte
    3109006: [39.4, 0.7, 265, 0], // Brumadinho: almost all of the water goes on
    3303302: [13.1, 13, 227, 0], // Niterói: treated volumes are blank
    3303500: [95.4, 95.4, 16911, 3], // Nova Iguaçu: the water sent on is missing from the total
    3304557: [33.8, 33.8, 618, 3], // Rio de Janeiro
    3550308: [33.4, 28.3, 370, 0], // São Paulo
  };
  for (const [id, row] of Object.entries(known))
    assert.deepEqual([...book.rows[id].slice(0, 3), book.rows[id][6]], row, id);
  for (const { id, stays, published, liters, enters, passes, untreated } of region.regions[0].rows)
    assert.deepEqual(book.rows[id].slice(0, 6), [stays, published, liters, enters, passes, untreated]);
});
test("the bundled water tests cover known cities only and carry no address", async () => {
  const cities = await (await request("cities.json")).json(),
    book = await (await request("water-tests-br.json")).json(),
    rows = Object.entries(book.rows);
  assert.deepEqual(Object.keys(book).sort(), ["again", "from", "rows", "since", "to"]);
  assert.deepEqual(Object.keys(book.again).sort(), ["other", "piped"]);
  for (const pair of Object.values(book.again))
    assert(pair.length === 2 && pair.every((share) => share > 0 && share < 100));
  assert(rows.length > 4000 && Date.parse(book.to) - Date.parse(book.from) === 364 * 86400000);
  for (const [id, row] of rows) {
    assert(cities[id], id);
    assert.equal(row.length, 8);
    const [last, piped, pipedBad, other, otherBad, located, again, clean] = row;
    assert.match(last, /^\d{4}-\d\d-\d\d$/);
    assert(last <= book.to && last >= book.since + "-01-01");
    assert([piped, pipedBad, other, otherBad, located, again, clean].every((n) => Number.isInteger(n) && n >= 0));
    assert(pipedBad <= piped && otherBad <= other && clean <= again && again <= located && located <= pipedBad + otherBad, id);
    assert.equal(piped + other > 0, last >= book.from, id);
  }
});
test("the rain layer appears only after a first reading, never for the US and never from a late feed", async () => {
  const now = Date.now();
  const feed = (change) => ({
    at: now,
    rows: [
      {
        id: "invented_1",
        name: "Porto",
        city: "RECIFE",
        uf: "PE",
        lat: -8.05,
        lng: -34.9,
        t: now - 600000,
        h1: 5,
        h3: 5,
      },
      {
        id: "invented_2",
        name: "Centro",
        city: "SÃO PAULO",
        uf: "SP",
        lat: -23.55,
        lng: -46.63,
        t: now - 600000,
        h1: 41.2,
        h3: 50,
      },
      {
        id: "invented_3",
        name: "Leste",
        city: "MANAUS",
        uf: "AM",
        lat: -3.1,
        lng: -60,
        t: now - 600000,
        h3: 0.2,
        odd: 33.57,
      },
    ],
    dry: [[-10, -50]],
    dropped: 2,
    flagged: 1,
    failed: [],
    partial: false,
    ...change,
  });
  const live = await rainPage({ rain: feed() });
  assert.ok(live.calls.includes("/api/rain"));
  assert.deepEqual(live.marks(), [
    "Recife, PE · Porto",
    "São Paulo, SP · Centro",
  ]);
  // Rain uses only the animated drops, including on heavy readings.
  assert.ok(live.icons.length > 0);
  assert.equal(
    live.icons.some((name) => /scene rain/.test(name)),
    true,
  );
  // Highlights names the largest hourly total, not the first row of the feed.
  assert.match(
    live.text("#main"),
    /\|Rain\|4 rain gauges\|.*\|Highlights\|.*\|São Paulo, SP · Centro\|41\.2 mm in 1h\|/,
  );
  assert.doesNotMatch(live.text("#main"), /Recife|CEMADEN/);
  assert.match(live.html("#main"), /class="layers five"/);
  assert.doesNotMatch(live.text("#refresh"), /Partial data/);
  const uid = /data-id="(rain[^"]+)"/.exec(live.html("#main"))[1];
  assert.match(
    live.open(uid),
    /\|Rain\|São Paulo, SP · Centro\|41\.2 mm in 1h\|.*1h total\|41\.2 mm\|3h total\|50 mm\|Dados da Rede Observacional do CEMADEN\/MCTIC\./,
  );
  assert.match(
    live.open("raininvented_3"),
    /Manaus, AM · Leste\|0\.2 mm in 3h · read 10 min ago · a reading is left out\|.*Not in the totals: 33\.6 mm in readings with a quality code CEMADEN does not document\./,
  );
  assert.match(
    live.search("são paulo"),
    /\|Rain within 10 km\|1 rain gauge with a recent reading · 1 recorded rain in 3h\. No gauge means no information\. Dados da Rede Observacional do CEMADEN\/MCTIC\.\|São Paulo, SP · Centro\|41\.2 mm in 1h\|Within 50 km\|No nearby records in visible layers\.\|/,
  );
  assert.match(
    live.sources(),
    /\|Centro Nacional de Monitoramento e Alertas de Desastres Naturais - CEMADEN\/MCTI\|.*4 rain gauges with a reading in the last 2 hours · 2 were left out for an old or invalid reading · readings left out of the totals for an undocumented quality code: 1\. Dados da Rede Observacional do CEMADEN\/MCTIC,.*too low for up to about 95 minutes before the source is shown as partial/,
  );
  assert.match(
    live.html("#dialog"),
    /href="https:\/\/www\.gov\.br\/cemaden\/"/,
  );
  for (const zoom of [7, 9, 13]) {
    const near = await rainPage({ rain: feed(), zoom });
    assert.deepEqual(near.marks(), ["Recife, PE · Porto", "São Paulo, SP · Centro"]);
    assert.ok(!near.icons.some(name => /dot rain/.test(name)));
  }
  // The same switch controls the icons at every zoom.
  const hidden = await rainPage({ rain: feed() });
  hidden.marks();
  hidden.press("k", "rain");
  assert.deepEqual(hidden.marks(), []);
  assert.match(hidden.records(), /\|Records\|.*\|Rain\|/);
  hidden.press("k", "rain");
  assert.equal(hidden.marks().length, 2);
  assert.match(hidden.press("tab", "rain"), /Rain/);
  assert.match(hidden.text("#rows"), /São Paulo, SP · Centro\|41\.2 mm in 1h/);
  for (const [button, count] of [
    ["#transmission", 0],
    ["#alertsView", 2],
    ["#generation", 0],
  ]) {
    hidden.view(button);
    assert.equal(hidden.marks().length, count, button);
  }
  // Off: disabled, unconfigured, never published or failing before a first reading.
  // Every step then gives the same text as a page that does not know the layer.
  const steps = (page) => {
    const seen = [page.text("#main"), page.text("#refresh"), page.records()];
    const note = (text) => seen.push(text, page.layers().join());
    note(page.press("tab", "power"));
    for (const k of ["fire", "river"]) note(page.press("k", k));
    seen.push(page.records());
    for (const k of ["power", "alert"]) note(page.press("k", k));
    seen.push(page.records());
    note(page.toggle());
    note(page.toggle());
    note(page.toggle());
    seen.push(page.search("são paulo"), page.sources());
    return [...seen, page.html("#main"), page.html("#dialog"), page.marks()];
  };
  const without = steps(
    await rainPage({
      edit: (code) => code.replace('feeds.splice(2, 0, "rain")', "0"),
    }),
  );
  assert.match(
    without.join(),
    /\|Show all\|.*\|Turn on a layer to see records\.\|/,
  );
  const failure = () => {
    throw new TypeError("fetch failed");
  };
  for (const rain of [{ off: true, rows: [] }, null, {}, failure]) {
    assert.deepEqual(steps(await rainPage({ rain })), without);
    const page = await rainPage({ rain });
    for (let i = 0; i < 2; i++)
      assert.doesNotMatch(await page.refresh(), /Rain/);
  }
  const off = await rainPage({ rain: { off: true, rows: [] } });
  assert.ok(off.calls.includes("/api/rain"));
  assert.deepEqual(off.marks(), []);
  assert.doesNotMatch(off.text("#main"), /Rain|CEMADEN/);
  assert.match(off.html("#main"), /class="layers"/);
  assert.doesNotMatch(off.text("#refresh"), /Partial data/);
  assert.doesNotMatch(off.sources(), /CEMADEN|Delayed|Unavailable/);
  // After a first reading a failure is an outage, and says so. Switching the source off removes the layer.
  let answer = feed();
  const down = await rainPage({ rain: () => answer });
  answer = null;
  assert.match(await down.refresh(), /\|Rain\|Unavailable\|/);
  assert.match(down.text("#refresh"), /Partial data/);
  down.marks();
  answer = { off: true, rows: [] };
  assert.doesNotMatch(await down.refresh(), /Rain/);
  assert.deepEqual(down.layers(), ["fire", "river", "power", "alert"]);
  assert.deepEqual(down.marks(), []);
  for (const k of ["fire", "river", "power"]) down.press("k", k);
  assert.match(down.press("k", "alert"), /\|Show all\|/);
  // A layer that was hidden before it left comes back hidden, and a shown one shown.
  const kept = await rainPage({ rain: () => answer });
  for (const mark of ["rain off", "rain"]) {
    answer = feed();
    await kept.refresh();
    kept.press("k", "rain");
    assert.ok(kept.layers().includes(mark));
    answer = { off: true, rows: [] };
    await kept.refresh();
    answer = feed();
    await kept.refresh();
    assert.ok(kept.layers().includes(mark), mark);
  }
  // Rain as the only visible layer comes back visible, and hiding everything keeps it hidden.
  for (const [hide, mark] of [
    [["fire", "river", "power", "alert"], "rain"],
    [["fire", "river", "power", "alert", "rain"], "rain off"],
  ]) {
    answer = feed();
    const alone = await rainPage({ rain: () => answer });
    for (const k of hide) alone.press("k", k);
    answer = { off: true, rows: [] };
    await alone.refresh();
    answer = feed();
    await alone.refresh();
    assert.deepEqual(
      alone.layers().filter((k) => !k.startsWith("rain")),
      ["fire off", "river off", "power off", "alert off"],
    );
    assert.ok(alone.layers().includes(mark), mark);
  }
  // A first reading that arrives while every layer is hidden stays hidden too.
  answer = feed();
  assert.match(await down.refresh(), /\|Show all\|/);
  assert.deepEqual(down.layers(), [
    "fire off",
    "river off",
    "rain off",
    "power off",
    "alert off",
  ]);
  down.toggle();
  assert.equal(down.marks().length, 2);
  // An expired reading is out of date and gives no counts.
  const expired = await rainPage({
    rain: { archived: true, at: now - 960000, rows: [] },
  });
  assert.match(expired.text("#main"), /\|Rain\|Reading out of date\|/);
  assert.doesNotMatch(expired.search("são paulo"), /Rain within/);
  assert.doesNotMatch(expired.sources(), /rain gauges with a reading/);
  const part = await rainPage({ rain: feed({ partial: true }) });
  assert.match(part.text("#main"), /\|Rain\|Partial\|/);
  const gaps = await rainPage({ rain: feed({ failed: ["AC", "SP"] }) });
  assert.match(gaps.text("#main"), /\|Rain\|No live gauge: AC, SP\|/);
  assert.match(
    gaps.search("são paulo"),
    /\|Rain within 10 km\|No gauge in this state has a recent reading\. No information for this municipality\. Dados da Rede Observacional do CEMADEN\/MCTIC\.\|/,
  );
  for (const [minutes, drawn] of [
    [19, ["Recife, PE · Porto", "São Paulo, SP · Centro"]],
    [21, []],
  ]) {
    const page = await rainPage({
      rain: feed({ at: now - minutes * 60000, failed: ["AC"] }),
    });
    assert.deepEqual(page.marks(), drawn);
    assert.match(
      page.text("#main"),
      drawn.length ? /\|No live gauge: AC\|/ : /\|Reading out of date\|/,
    );
  }
  const us = await rainPage({ country: "US", rain: feed() });
  assert.equal(
    us.calls.some((path) => path.includes("rain")),
    false,
  );
  assert.deepEqual(us.marks(), []);
  assert.doesNotMatch(us.text("#main"), /Rain\||CEMADEN/);
  // The page asks for a script name newer than every legacy copy, and both servers have it.
  const code = await fs.readFile("src/app.js", "utf8");
  const [, script, version] =
    /<script defer src="(\/geowatch-v(\d+)\.js)">/.exec(
      await fs.readFile("src/index.html", "utf8"),
    );
  const legacy = /for \(const version of \[([\d, ]+)\]\)/
    .exec(await fs.readFile("scripts/assemble.mjs", "utf8"))[1]
    .split(",")
    .map(Number);
  assert.ok(+version > Math.max(...legacy));
  assert.equal(await (await request(script.slice(1))).text(), code);
  assert.equal(await fs.readFile("dist/public" + script, "utf8"), code);
});
test("scheduled and unconfirmed interruptions never become Copel incident markers", async () => {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const power = vm.runInNewContext(code.split("export {")[0] + ";power");
  const event = {
    municipio: "CURITIBA",
    latitude: -25.42,
    longitude: -49.27,
    tipo_evento: "INTERRUPCAO (Confirmado)",
    qtd_consumidores: 3,
  };
  const [row] = power(
    "copel",
    JSON.stringify({
      ocorrencias: [
        event,
        { ...event, eh_programada: true },
        { ...event, tipo_evento: "other" },
      ],
    }),
    { 4106902: ["Curitiba"] },
  );
  assert.equal(row.n, 3);
  assert.equal(row.planned, 3);
  assert.equal(row.incidents.length, 1);
});

test("country lookup uses hosting geolocation only and never caches the hint", async () => {
  for (const expected of ["US", "BR", "PT", "CA", "ZZ", null]) {
    const req = new Request("https://geowatch.local/api/country");
    if (expected)
      Object.defineProperty(req, "cf", { value: { country: expected } });
    const response = await worker.fetch(req);
    assert.equal(
      (await response.json()).country,
      expected === "US" ? "US" : "BR",
    );
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
});
test("Census city search spans all 50 states and DC", async () => {
  const places = await (await request("usplaces.json")).json();
  assert.equal(new Set(places.map((c) => c[0].slice(-2))).size, 51);
  for (const name of [
    "Anchorage, AK",
    "Honolulu, HI",
    "New York, NY",
    "Los Angeles, CA",
    "Washington, DC",
  ])
    assert.ok(
      places.find((c) => c[0] === name),
      name,
    );
});
test("US NOAA measurements reject stale stages and preserve official flood status", async () => {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const parse = vm.runInNewContext(code.split("export {")[0] + ";usFeed");
  const gauge = (status, obstime) => ({
    geometry: { type: "Point", coordinates: [-81, 29] },
    properties: {
      gaugelid: "SAMPLE",
      status,
      obstime,
      observed: "4.52",
      flood: "3.0",
      state: "FL",
    },
  });
  const records = parse(
    "usriver",
    JSON.stringify({
      features: [
        gauge("major", "2026-01-02 00:01:00"),
        gauge("minor", "2026-01-01 01:00:00"),
      ],
    }),
    Date.parse("2026-01-02T02:00:00Z"),
  );
  assert.equal(records.rows.length, 1);
  assert.equal(records.rows[0].rank, 6);
  assert.equal(records.rows[0].stage, 4.52);
});
test("country choices isolate all startup assets and polling endpoints", async () => {
  const code = await fs.readFile(
    new URL("../src/app.js", import.meta.url),
    "utf8",
  );
  for (const hint of ["US", "BR", null, "DE", "failed"]) {
    const us = hint === "US";
    const calls = [],
      events = [],
      handlers = {},
      element = {
        className: "",
        remove() {},
        insertAdjacentHTML() {},
        classList: {
          add() {},
          remove() {},
          toggle() {},
          contains: () => false,
        },
        style: {},
        setAttribute() {},
        addEventListener() {},
        replaceChildren() {},
      };
    const document = {
      body: element,
      documentElement: element,
      querySelector: () => ({ ...element }),
      querySelectorAll: () => [],
      addEventListener: (k, cb) => (handlers[k] = cb),
    };
    const layer = {
      addTo() {
        return this;
      },
      clearLayers() {},
    };
    const map = {
      fitBounds() {},
      on() {},
      getZoom: () => 4,
      getSize: () => ({ x: 900, y: 740 }),
      getBounds: () => ({
        getSouth: () => -80,
        getNorth: () => 80,
        getWest: () => -180,
        getEast: () => 180,
      }),
      latLngToContainerPoint: () => ({ x: 0, y: 0 }),
      containerPointToLatLng: () => [0, 0],
      distance: () => 30000,
    };
    const L = {
      map: () => map,
      layerGroup: () => layer,
      svg: () => layer,
      polygon: () => layer,
      geoJSON: () => layer,
    };
    const fetch = async (p) => {
      calls.push(p);
      if (p === "/api/country" && hint === "failed")
        throw Error("Host unavailable");
      const data =
        p === "/api/country"
          ? { country: hint }
          : p.includes("outline") || p.includes("brazil")
            ? { features: [{ geometry: { coordinates: [] } }] }
            : p.startsWith("/api/")
              ? { rows: [], at: Date.now() }
              : [];
      return { ok: true, json: async () => data };
    };
    await vm.runInNewContext(code, {
      document,
      fetch,
      L,
      window: { geowatchSatellite: () => layer, addEventListener() {} },
      matchMedia: () => ({ matches: false }),
      MutationObserver: class {
        observe() {}
      },
      ResizeObserver: class {
        observe() {}
      },
      AbortController,
      URLSearchParams,
      location: { search: "", hash: "" },
      navigator: { languages: ["en"] },
      setInterval: (cb) => events.push(cb),
      clearTimeout,
      setTimeout,
    });
    await wait(5);
    await events[0]();
    await wait(5);
    const allowed = us
      ? [
          "/usplaces.json",
          "/usboundaries.json",
          "/usoutline.json",
          "/api/usfire",
          "/api/usfireperimeter",
          "/api/usriver",
          "/api/usrivermore",
          "/api/uspower",
          "/api/usquake",
          "/api/usalert",
        ]
      : [
          "/cities.json",
          "/states.json",
          "/brazil.json",
          "/directory.json",
          "/api/fire",
          "/api/river",
          "/api/rain",
          "/api/alert?format=delta",
          "/api/sp",
          "/api/rj",
          "/api/ce",
          "/api/copel",
          "/api/cpfl",
        ];
    assert.deepEqual(
      [...new Set(calls)].sort(),
      [...allowed, "/api/country"].sort(),
    );
    assert.equal(calls.filter((p) => p.endsWith("river")).length, 2);
  }
});
test("Civil Defense ignores repeated coordinates and rejects incomplete downloads", async () => {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const alerts = vm.runInNewContext(code.split("export {")[0] + ";alerts");
  const xml =
    "<feed><entry><identifier>1</identifier><status>Actual</status><scope>Public</scope><msgType>Alert</msgType><sent>2026-01-01T01:00Z</sent><expires>2026-01-01T03:00Z</expires><polygon>-20,-40 -20,-40 -21,-41 -21,-40 -20,-40</polygon></entry></feed>";
  assert.throws(() => alerts(xml.slice(0, -8), Date.now()));
  const [row] = alerts(xml, Date.parse("2026-01-01T02:00Z"));
  assert.equal(row.paths[0].length, 4);
  assert.equal(alerts(xml, Date.parse("2026-01-01T04:00Z")).length, 0);
});
test("a Brazilian alert shows its official instruction once, as published", async () => {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const alerts = vm.runInNewContext(code.split("export {")[0] + ";alerts");
  const now = Date.now(),
    time = (hours) => new Date(now + hours * 3600000).toISOString(),
    advice = "* Evite o sol entre 10h e 16h;\n* Beba água.",
    usual = "Siga as orientações da defesa civil local. Em caso de emergência, ligue 199 ou 193.",
    long = "Evite áreas alagadas. ".repeat(300).trim(),
    tag = (name, text) => `<${name}>${text}</${name}>`,
    calor = tag("description", "Calor."),
    link = (url) => `<a target="_blank" rel="noopener noreferrer" href="${url}">${url}</a>`,
    parana = (url) => `- Veja a área do alerta: -\n- ${url("https://www.defesacivil.pr.gov.br/alertas-vigentes")} -\n- ${url("https://bit.ly/2W1BZxy")}`;
  const cases = {
    advice: [calor + tag("instruction", advice), "Calor.", advice],
    usual: [calor + tag("instruction", usual), "Calor.", usual],
    long: [calor + tag("instruction", long), "Calor.", long],
    headline: [tag("headline", "Aviso.") + tag("instruction", advice), "Aviso.", advice],
    same: [tag("description", advice) + tag("instruction", advice), advice],
    within: [tag("description", "Calor. " + usual) + tag("instruction", usual), "Calor. " + usual],
    // A kept warning stored before the instruction was read has none either.
    missing: [calor, "Calor."],
    empty: [calor + tag("instruction", " "), "Calor."],
    closed: [calor + "<instruction/>", "Calor."],
    markup: [calor + tag("instruction", "&lt;img src=x&gt; 5 &amp; 6"), "Calor.", "&lt;img src=x&gt; 5 &amp; 6"],
    // Only web addresses become links, and each one shows where it goes.
    links: [calor + tag("instruction", parana(String)), "Calor.", parana(link)],
    sentence: [calor + tag("instruction", "Veja (http://a.br/x?b=1&amp;c=2). Fim."), "Calor.", `Veja (${link("http://a.br/x?b=1&amp;c=2")}). Fim.`],
    quoted: [calor + tag("instruction", "https://a.br/\"onclick=x&gt;y"), "Calor.", link("https://a.br/") + "&quot;onclick=x&gt;y"],
    curly: [calor + tag("instruction", "Veja “HTTPS://a.br/x”, «https://b.br/y» e https://c.br/z…"), "Calor.", `Veja “${link("HTTPS://a.br/x")}”, «${link("https://b.br/y")}» e ${link("https://c.br/z")}…`],
    ends: [calor + tag("instruction", "https://a.br/x, https://b.br/y; https://c.br/z! https://d.br/olho-d'agua"), "Calor.", `${link("https://a.br/x")}, ${link("https://b.br/y")}; ${link("https://c.br/z")}! ${link("https://d.br/olho-d&#39;agua")}`],
    other: [calor + tag("instruction", "javascript:alert(1) data:text/html,x www.a.br https://"), "Calor.", "javascript:alert(1) data:text/html,x www.a.br https://"],
  };
  const entries = Object.entries(cases).map(
    ([id, [text]]) =>
      `<entry><identifier>${id}</identifier><status>Actual</status><scope>Public</scope><msgType>Alert</msgType><sent>${time(-1)}</sent><expires>${time(5)}</expires>${text}<polygon>-20,-40 -21,-41 -21,-40 -20,-40</polygon></entry>`,
  );
  const rows = alerts("<feed>" + entries.join("") + "</feed>", now);
  assert.equal(rows.length, entries.length);
  const page = await rainPage({ alert: { at: now, rows } });
  for (const [id, [, ...expected]] of Object.entries(cases)) {
    page.open("alert" + id);
    const [body] = page.html("#main").split("<b>Valid until ");
    assert.deepEqual(
      [...body.matchAll(/<p(?: [^>]*)?>([^]*?)<\/p>/g)].map(([, text]) => text),
      expected,
      id,
    );
  }
});
test("alert geometry is transmitted without rounding or missing vertices", async () => {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const encode = vm.runInNewContext(
    code.split("export {")[0] + ";compactAlerts",
  );
  const app = await fs.readFile(
    new URL("../src/app.js", import.meta.url),
    "utf8",
  );
  const decode = vm.runInNewContext(
    app.slice(
      app.indexOf("function decodeLine("),
      app.indexOf("const geometry =") > 0
        ? app.indexOf("const geometry =")
        : app.indexOf("const geometry="),
    ) + ";decodeLine",
  );
  const paths = [
    [
      [-16.237, -61.351],
      [-17, -61.352],
      [-16.237, -61.351],
    ],
  ];
  const [a, b] = encode([{ paths }, { paths: [[[0.12345, -56]]] }]);
  assert.equal(
    JSON.stringify(decode(a.encoded[0], 1000)),
    JSON.stringify(paths[0]),
  );
  assert.ok(b.paths);
});
test("compact and legacy public alert responses coexist for open tabs", async () => {
  const code = await fs.readFile(
    new URL("../worker/index.js", import.meta.url),
    "utf8",
  );
  const api = vm.runInNewContext(
    code
      .replace(/export \{\s*collect,\s*origins[^}]*\};?/, "")
      .replace("export default {", "const api={") + ";api",
    {
      URL,
      Response,
      Request,
      atob,
      fetch: async () =>
        new Response(
          "<feed><entry><identifier>1</identifier><status>Actual</status><scope>Public</scope><msgType>Alert</msgType><sent>2020-01-01T01:00Z</sent><expires>2099-01-01T03:00Z</expires><polygon>-20,-40 -21,-41 -21,-40 -20,-40</polygon></entry></feed>",
        ),
      setTimeout,
      clearTimeout,
      AbortController,
    },
  );
  for (const delta of [true, false, true]) {
    const data = await (
      await api.fetch(
        new Request(
          "https://geowatch.local/api/alert" + (delta ? "?format=delta" : ""),
        ),
      )
    ).json();
    assert.equal(!!data.rows[0].paths, !delta);
    assert.equal(!!data.rows[0].encoded, delta);
    assert.equal(data.delta, undefined);
  }
});
test("every artwork keeps an icon at a shared map position and edges", async () => {
  const code = await fs.readFile(
    new URL("../src/app.js", import.meta.url),
    "utf8",
  );
  const reserve = vm.runInNewContext(
    code.slice(
      code.indexOf("function reserveIcons("),
      code.indexOf("function tornadoArea("),
    ) + ";reserveIcons",
  );
  for (const [x, y] of [
    [150, 230],
    [390, 0],
    [0, 524],
    [390, 524],
  ]) {
    const list = ["fire", "river", "wave", "power", "alert", "tornado"].map(
      (k) => ({ k, x, y }),
    );
    const placed = reserve(
      list,
      list[0],
      (a) => a.k,
      (a) => ({ x: a.x, y: a.y }),
      { x: 390, y: 524 },
      39,
      60,
      true,
    );
    assert.equal(placed.size, list.length);
    assert.equal(
      new Set([...placed.values()].map((p) => p.x + "," + p.y)).size,
      list.length,
    );
  }
});
test("tornado watches and warnings remain separate from public notices", async () => {
  const parse = vm.runInNewContext(
    (
      await fs.readFile(new URL("../src/feeds.mjs", import.meta.url), "utf8")
    ).split("export {")[0] + ";usFeed",
  );
  const at = Date.parse("2026-01-02T02:00:00Z");
  function alert(event, description = "", polygon = true) {
    return {
      properties: {
        event,
        status: "Actual",
        effective: new Date(at - 60000),
        expires: new Date(at + 60000),
        geocode: { UGC: ["MSC039"] },
        description,
      },
      geometry: polygon
        ? {
            type: "Polygon",
            coordinates: [
              [
                [-89, 31],
                [-89, 32],
                [-88, 31],
                [-89, 31],
              ],
            ],
          }
        : null,
    };
  }
  const { rows } = parse(
    "usalert",
    JSON.stringify({
      features: [
        alert("Tornado Watch", "", false),
        alert("Tornado Warning"),
        alert("Flood Warning"),
      ],
    }),
    at,
  );
  assert.equal(rows.length, 3);
  assert.equal(rows.filter((r) => r.tornado).length, 2);
  assert.equal(rows[0].counties[0], "MSC039");
  assert.ok(rows[1].paths.length);
  assert.equal(rows[2].tornado, false);
  const gauges = parse(
    "usrivermore",
    JSON.stringify({
      features: [
        {
          geometry: { type: "Point", coordinates: [-81, 29] },
          properties: {
            gaugelid: "SAMPLE",
            status: "not_defined",
            obstime: "2026-01-02 00:01:00",
            observed: "4.52",
            flood: "",
            state: "FL",
          },
        },
      ],
    }),
    at,
  );
  assert.equal(gauges.rows[0].flood, null);
});
async function quakeFixture() {
  const [parse, near] = vm.runInNewContext(
    (await fs.readFile("src/feeds.mjs", "utf8")).split("export {")[0] +
      ";[usQuakes, nearOutline]",
  );
  const feed = JSON.parse(
    await fs.readFile("scripts/fixtures/usquake.json", "utf8"),
  );
  const outline = JSON.parse(await fs.readFile("src/usoutline.json", "utf8"));
  const at = feed.metadata.generated + 45000;
  // Compress the week-long archive into a day to exercise the same geographic cases.
  for (const f of feed.features)
    f.properties.time = at - Math.round((at - f.properties.time) / 7);
  const list = (change = () => {}, now = at) => {
    const copy = structuredClone(feed);
    change(copy);
    return parse(JSON.stringify(copy), now, near(outline, 300));
  };
  return { list, at, near };
}
test("USGS earthquakes keep listed events within 300 km of the United States, across the antimeridian", async () => {
  const { list, near, at } = await quakeFixture();
  const { rows, partial } = list();
  const row = (id) => rows.find((r) => r.id === id);
  assert.equal(partial, false);
  assert.equal(
    rows
      .map((r) => r.id)
      .sort()
      .join(" "),
    "aka2026zgqqow av94561343 ci41379495 ci41379551 ci41591784 nc75482216 us7000u7p3 us7000u7qu",
  );
  assert.equal(
    JSON.stringify(row("us7000u7qu")),
    JSON.stringify({
      id: "us7000u7qu",
      name: "54 km W of Atka, Alaska",
      mag: 5.5,
      magType: "mb",
      depth: 118.503,
      t: at - Math.round((at - 1797886024311) / 7),
      status: "reviewed",
      lat: 52.2169,
      lng: -174.9995,
      tsunami: 1,
    }),
  );
  assert.equal(row("ci41379551").status, "automatic");
  assert.equal("tsunami" in row("ci41379551"), false);
  assert.equal(row("av94561343").depth, -0.46);
  assert.equal(row("aka2026zgqqow").lng, 179.989);
  assert.equal(row("ci41379495").mag, 2.45);
  assert.equal(JSON.stringify(rows).includes("http"), false);
  const square = [
    [-179.5, 50],
    [-179, 50],
    [-179, 51],
    [-179.5, 51],
    [-179.5, 50],
  ];
  const within = (km, lat, lng) =>
    near({ features: [{ geometry: { coordinates: [[square]] } }] }, km)(
      lat,
      lng,
    );
  assert.equal(within(110, 50.5, 179), true);
  assert.equal(within(100, 50.5, 179), false);
  assert.equal(within(1, 50.5, -179.25), true);
  const slope = [
    [-150, 60],
    [-140, 65],
    [-150, 60.01],
    [-150, 60],
  ];
  const beside = near(
    { features: [{ geometry: { coordinates: [[slope]] } }] },
    100,
  );
  assert.equal(beside(61.2, -144), false);
  assert.equal(beside(62.4, -144), true);
  assert.equal(within(100, 52, -178), false);
  assert.equal(within(140, 52, -178), true);
});
test("an empty, stale, malformed or repeated earthquake list never reads as a quiet day", async () => {
  const { list, at } = await quakeFixture();
  const each = (edit) => (d) => d.features.forEach((f) => edit(f.properties));
  for (const broken of [
    () => list((d) => (d.features = [])),
    () => list((d) => delete d.features),
    () => list((d) => delete d.metadata),
    () => list(undefined, at + 900000),
    () => list(undefined, at - 300000),
    () => list((d) => (d.features = d.features.slice(-3))),
    () => list(each((p) => (p.status = p.status.toUpperCase()))),
    () => list(each((p) => (p.time = new Date(p.time).toISOString()))),
    () => list(each((p) => (p.type = "Earthquake"))),
  ])
    assert.throws(broken);
  const after = (edit) => list((d) => edit(d.features[0], d));
  const kept = (edit) => after(edit).rows.filter((r) => r.id === "us7000u7qu");
  assert.equal(kept((f, d) => d.features.push(f)).length, 1);
  assert.equal(kept((f) => (f.properties.time = at - 86400000 + 1)).length, 1);
  const abroad = list(d => d.features.forEach(f => f.geometry.coordinates = [10, 40, 5]));
  assert.equal(abroad.rows.length, 0);
  assert.equal(abroad.partial, false);
  assert.equal(list((d) => d.metadata.count++).partial, true);
  assert.equal(list((d) => d.features.push(null, {})).rows.length, 8);
  for (const [edit, partial] of [
    [(f) => (f.properties.status = "deleted"), false],
    [(f) => (f.properties.type = "quarry blast"), false],
    [(f) => (f.properties.time = at - 86400000), false],
    [(f) => (f.geometry = null), false],
    [(f) => (f.geometry.coordinates = 5), false],
    [(f) => (f.geometry.coordinates[0] = 185.0005), false],
    [(f) => (f.geometry.coordinates[1] = "52.2169"), false],
    [(f) => (f.properties.status = "REVIEWED"), true],
    [(f) => (f.properties.mag = null), true],
    [(f) => (f.properties.mag = "5.5"), true],
    [(f) => (f.properties.time = at + 1), true],
    [(f) => (f.properties.time = null), true],
    [(f) => (f.properties.time = "1"), true],
    [(f) => (f.properties.time = String(f.properties.time)), true],
    [(f) => delete f.id, true],
    [(f) => (f.id = "us7000/u7qu"), true],
    [(f) => (f.properties.mag = 2.44), true],
    [(f) => (f.properties.mag = 10.1), true],
  ]) {
    const result = after(edit);
    assert.equal(result.rows.length, 7);
    assert.equal(result.partial, partial);
    assert.equal(JSON.stringify(result.rows).includes("undefined"), false);
  }
  const [odd] = kept((f) =>
    Object.assign(f.properties, {
      place: null,
      magType: 5,
      tsunami: 2,
      sig: 600,
    }),
  );
  assert.equal(odd.name, "52.22, -175.00");
  assert.equal(odd.magType, "");
  for (const key of ["tsunami", "sig"]) assert.equal(key in odd, false);
  for (const [depth, expected] of [
    [700, 700],
    [1001, null],
    ["8", null],
    [undefined, null],
  ])
    assert.equal(
      kept((f) => (f.geometry.coordinates[2] = depth))[0].depth,
      expected,
    );
  for (const sig of [3001, 700.5])
    assert.equal("sig" in kept((f) => (f.properties.sig = sig))[0], false);
  const [long] = kept((f) =>
    Object.assign(f.properties, {
      place: "x".repeat(300),
      magType: "y".repeat(300),
      sig: 601,
    }),
  );
  assert.equal(long.magType.length, 12);
  assert.equal(long.name.length, 120);
  assert.equal(long.sig, 601);
});
test("earthquake details give status, significance and the tsunami caveat in both languages", async () => {
  const code = await fs.readFile("src/app.js", "utf8");
  const part = code.slice(
    code.indexOf("const magnitude = (a) =>"),
    code.indexOf("const usaLink = (a) =>"),
  );
  for (const en of [true, false]) {
    const lang = en ? "en-US" : "pt-BR";
    const [info, radius, label] = vm.runInNewContext(
      part + ";[quakeInfo, quakeRadius, magnitude]",
      {
        t: (p, e) => (en ? e : p),
        locale: () => lang,
        num: (n) => Number(n).toLocaleString(lang),
        esc: String,
        stamp: (time) => new Date(time).toISOString(),
        ext: (url, text) => url + " " + text,
        map: { on() {} },
        mobile: () => !en,
        $: () => ({ addEventListener() {} }),
      },
    );
    const full = info({
      mag: 5.46,
      magType: "mww",
      depth: 118.503,
      t: 0,
      status: "automatic",
      tsunami: 1,
      sig: 956,
    });
    for (const text of (en
      ? "5.5 mww|118.5 km|Automatic, not reviewed|USGS significance (above 600)<b>956|does not indicate that a tsunami occurred or will occur|Do not rely on Geowatch for tsunami warnings"
      : "5,5 mww|118,5 km|Automático, sem revisão|Significância USGS (acima de 600)<b>956|não confirma que um tsunami ocorreu ou vai ocorrer|Não conte com o Geowatch para avisos de tsunami"
    ).split("|"))
      assert.ok(full.includes(text), text);
    assert.ok(full.includes("https://www.tsunami.gov/"));
    assert.equal(/public alerts|alertas públicos/.test(full), false);
    const shallow = info({ mag: 2.6, depth: -0.03, t: 0, status: "reviewed" });
    assert.ok(shallow.includes("<b>0 km</b>"));
    const plain = info({ mag: 2.5, depth: null, t: 0, status: "reviewed" });
    assert.ok(plain.includes(en ? "Reviewed" : "Revisado"));
    for (const absent of ["tsunami.gov", "600", " km", "NaN"])
      assert.equal(plain.includes(absent), false);
    assert.equal(label({ mag: 4.31 }), en ? "M 4.3" : "M 4,3");
    assert.equal(
      [2.5, 4.5, 7.4].map((mag) => radius({ mag }).toFixed(2)).join(),
      en ? "8.64,16.32,24.00" : "7.02,13.26,19.50",
    );
  }
  const node = { dataset: { trend: "quake" } };
  await vm.runInNewContext(
    code.slice(
      code.indexOf("  function trendLines("),
      code.indexOf("  function sources("),
    ) + ";loadTrends",
    {
      us: true,
      all: () => [node],
      get: async () => ({ series: { usquake: [28, 31] } }),
      power: ["power"],
      t: (p, e) => e,
      num: String,
      esc: String,
    },
  )();
  assert.match(
    node.innerHTML,
    /Earthquakes in the previous day · 24 h · latest 31 · max 31/,
  );
});
async function drawMap(feeds, [lat0, lng0, scale, zoom]) {
  const code = await fs.readFile("src/app.js", "utf8");
  const marks = [],
    arcs = [],
    strokes = [],
    zooms = [],
    opens = [],
    nodes = {},
    toggle = { dataset: { k: "quake" } },
    handlers = {},
    frames = [],
    moves = [],
    zoomsOnDouble = { on: true },
    size = { x: 1440, y: 900, multiplyBy: (n) => at(1440 * n, 900 * n) },
    now = Date.now();
  const at = (x, y) => ({
    x,
    y,
    distanceTo: (o) => Math.hypot(o.x - x, o.y - y),
    add: ([dx, dy]) => at(x + dx, y + dy),
    subtract: (o) => at(x - o.x, y - o.y),
  });
  const layer = {
    addTo: () => layer,
    clearLayers: () => (marks.length = 0),
  };
  const element = {
    className: "",
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  };
  for (const key of [
    "remove",
    "insertAdjacentHTML",
    "setAttribute",
    "addEventListener",
    "replaceChildren",
    "blur",
  ])
    element[key] = () => {};
  const panel = { ...element };
  const canvas = {
    style: {},
    set width(value) {
      arcs.length = strokes.length = 0;
      canvas.pixels = value;
    },
    getContext: () => ({
      arc: (x, y, r) => arcs.push([x, y, r]),
      beginPath() {},
      fill() {},
      stroke() {
        strokes.push(this.lineWidth);
      },
      scale: (...by) => (canvas.scaled = by),
    }),
  };
  const project = ([lat, lng]) =>
    at(size.x / 2 + (lng - lng0) * scale, size.y / 2 - (lat - lat0) * scale);
  const map = {
    fitBounds() {},
    setView: (place, level) => (moves.push(place[1]), zooms.push(level)),
    doubleClickZoom: {
      enable: () => (zoomsOnDouble.on = true),
      disable: () => (zoomsOnDouble.on = false),
    },
    mouseEventToContainerPoint: ({ x, y }) => at(x, y),
    createPane() {},
    getPane: () => ({}),
    getContainer: () => element,
    containerPointToLayerPoint: ([x, y]) => [x - 30, y + 50],
    on: (type, run) => (handlers[type] = run),
    getZoom: () => zoom,
    getZoomScale: (to, from) => 2 ** (to - from),
    getCenter: () => ({ lat: lat0, lng: lng0 }),
    latLngToLayerPoint: ({ lat, lng }) => project([lat, lng]),
    getSize: () => size,
    distance: () => 30000,
    getBounds: () => ({
      getSouth: () => lat0 - size.y / 2 / scale,
      getNorth: () => lat0 + size.y / 2 / scale,
      getWest: () => lng0 - size.x / 2 / scale,
      getEast: () => lng0 + size.x / 2 / scale,
      pad: () => ({ intersects: () => false }),
    }),
    latLngToContainerPoint: project,
    containerPointToLatLng: (p) => ({
      lat: lat0 - ((p.y ?? p[1]) - size.y / 2) / scale,
      lng: lng0 + ((p.x ?? p[0]) - size.x / 2) / scale,
    }),
  };
  const L = {
    map: () => map,
    point: at,
    divIcon: (o) => o,
    latLngBounds: ([south, west], [north, east]) => ({
      getSouth: () => south,
      getNorth: () => north,
      getWest: () => west,
      getEast: () => east,
    }),
    DomUtil: {
      create: () => canvas,
      setPosition: (_, corner) => (canvas.corner = corner),
      setTransform: (_, { x, y }, scale) => (canvas.moved = [x, y, scale]),
    },
    marker([lat, lng], { icon, bubblingMouseEvents }) {
      const mark = { kind: icon.className, lat, lng, text: icon.html };
      marks.push(mark);
      const handle = {
        addTo: () => handle,
        bindTooltip: () => handle,
        on: (_, run) => (opens.push([mark, run, bubblingMouseEvents]), handle),
        getElement: () => ({ setAttribute: (_, v) => (mark.label = v) }),
      };
      return handle;
    },
  };
  for (const key of "layerGroup svg polygon geoJSON polyline circleMarker".split(
    " ",
  ))
    L[key] = () => layer;
  const fetch = async (path) => ({
    ok: true,
    json: async () =>
      path === "/api/country"
        ? { country: "US" }
        : path.includes("outline")
          ? { features: [{ geometry: { coordinates: [] } }] }
          : path.startsWith("/api/")
            ? { at: now, rows: feeds[path.slice(7)] || [] }
            : (path === "/usplaces.json" && feeds.places) || [],
  });
  await vm.runInNewContext(code, {
    document: {
      body: element,
      documentElement: element,
      querySelector: (query) =>
        query === "#main"
          ? panel
          : (nodes[query] ??= {
              ...element,
              style: {},
              addEventListener(type, run) {
                this[type] = run;
              },
            }),
      querySelectorAll: (query) => (query === "[data-k]" ? [toggle] : []),
      addEventListener() {},
    },
    fetch,
    L,
    window: {
      devicePixelRatio: 2,
      geowatchSatellite: () => layer,
      addEventListener() {},
    },
    matchMedia: () => ({ matches: false }),
    MutationObserver: class {
      observe() {}
    },
    ResizeObserver: class {
      observe() {}
    },
    AbortController,
    URLSearchParams,
    location: { search: "", hash: "" },
    navigator: { languages: ["en"] },
    setInterval() {},
    clearTimeout,
    setTimeout,
    requestAnimationFrame: (run) => frames.push(run),
    cancelAnimationFrame: (id) => (frames[id - 1] = null),
  });
  await wait(30);
  const rings = () => {
    const list = [];
    for (let i = 0; i < arcs.length; i += 4) {
      const [x, y, r] = arcs[i],
        chosen = arcs[i + 4]?.[2] === 30 && arcs[i + 4][0] === x;
      list.push({ x, y, r, chosen });
      if (chosen) i += 2;
    }
    return list;
  };
  return {
    marks: JSON.stringify(marks),
    panel: () => panel.innerHTML,
    heading: () => panel.innerHTML.match(/<h1>([^<]*)/)?.[1],
    canvas,
    strokes,
    zooms,
    open(name) {
      const [mark, run, bubbles] = opens.findLast(([{ label }]) =>
        label?.startsWith(name),
      );
      run();
      const { x, y } = project([mark.lat, mark.lng]);
      if (bubbles) this.click(x, y);
    },
    toggle,
    nodes,
    rings,
    spot: (lat, lng) => project([lat, lng]),
    click: (x, y) => handlers.click({ containerPoint: at(x, y) }),
    doubleZooms: () => zoomsOnDouble.on,
    hover(x, y, { buttons = 0, icon = null } = {}) {
      nodes["#map"].onmousemove({
        ...{ x, y, buttons },
        target: { closest: () => icon },
      });
      frames.splice(0).forEach((run) => run?.());
      return nodes["#map"].style.cursor;
    },
    moves,
    moveTo(lng, redraw = true) {
      lng0 = lng;
      if (redraw) handlers.moveend();
    },
    zoomTo(level) {
      zoom = level;
      handlers.zoom();
      return canvas.moved.join();
    },
  };
}
test("earthquakes are rings sized and stacked by magnitude on one canvas that moves no marker or label", async () => {
  const now = Date.now(),
    view = [38, -96, 25, 5];
  const gauge = (id, name, lat, lng, rank) => ({
    id,
    name,
    stage: 20,
    rank,
    t: now,
    lat,
    lng,
  });
  const quake = (name, mag, days, lat, lng, sig) => ({
    id: name,
    name,
    mag,
    t: now - days * 86400000,
    status: "reviewed",
    lat,
    lng,
    sig,
  });
  const others = {
    places: [
      ["Phoenix, AZ", 33.45, -112.07, 96],
      ["Denver, CO", 39.74, -104.99, 80],
      ["San Jose, CA", 37.3, -121.85, 90],
    ],
    fire: [
      { id: "f1", name: "Fire, CO", acres: 900, t: now, lat: 39, lng: -105 },
      { id: "f2", name: "Fire, ID", acres: 80, t: now, lat: 44, lng: -114 },
    ],
    river: [
      gauge("conejo", "Conejo Creek · Highway 101 · CA", 34.24, -119.04, 6),
      gauge("aravaipa", "Aravaipa Creek · AZ", 32.84, -110.6, 4),
      gauge("plain", "Quiet River · KS", 38.5, -98, 0),
    ],
  };
  const quakes = [
    quake("8 km ESE of Lopez Point, CA", 3.92, 0.77, 35.9955, -121.48),
    quake("Mainshock on the fire icon", 7.1, 0.93, 39, -105, 2000),
    quake("Fresh and strong beside a gauge", 6.24, 0, 32.9, -110.5),
    quake("Alone in open country", 2.6, 0.14, 46, -100),
    ...Array.from({ length: 2000 }, (_, i) =>
      quake(
        "Aftershock " + i,
        2.5 + (i % 10) / 10,
        i / 2800,
        39 + Math.sin(i) / 4,
        -105 + Math.cos(i * 1.7) / 3,
      ),
    ),
  ];
  const off = await drawMap(others, view),
    on = await drawMap({ ...others, quake: quakes }, view);
  assert.equal(JSON.parse(off.marks).filter((m) => m.label).length, 5);
  assert.equal(
    JSON.parse(off.marks).filter((m) => m.kind === "town").length,
    3,
  );
  assert.equal(on.marks, off.marks);
  assert.equal(off.rings().length, 0);
  const rings = on.rings();
  assert.equal(rings.length, quakes.length);
  assert.ok(rings.every((ring, i) => !i || ring.r >= rings[i - 1].r));
  assert.ok(rings.every((ring) => ring.r >= 8.64 && ring.r <= 24));
  const main = on.spot(39, -105);
  assert.equal(
    JSON.stringify(rings.at(-1)),
    JSON.stringify({ x: main.x, y: main.y, r: 24, chosen: false }),
  );
  assert.equal(on.strokes.filter((width) => width === 3.6).length, 1);
  assert.ok(on.panel().includes("Mainshock on the fire icon"));
  assert.equal(on.panel().includes("Fresh and strong beside a gauge"), false);
  assert.ok(on.panel().includes("2,004 in 24h · M 2.5+"));
  on.click(main.x + 9, main.y - 6);
  assert.equal(
    JSON.stringify(on.rings().at(-1)),
    JSON.stringify({ x: main.x, y: main.y, r: 24, chosen: true }),
  );
  const alone = on.spot(46, -100);
  on.click(alone.x + 9.8, alone.y);
  assert.equal(on.zooms.join(), "8,8");
  assert.ok(on.panel().includes("<b>2.6</b>"));
  assert.ok(on.panel().includes("M 2.6 · "));
  assert.ok(
    on
      .panel()
      .includes(
        "https://earthquake.usgs.gov/earthquakes/eventpage/Alone%20in%20open%20country",
      ),
  );
  const picked = on.rings().at(-1);
  assert.equal(picked.x + "," + picked.y, alone.x + "," + alone.y);
  assert.equal(picked.chosen, true);
  assert.equal(on.rings().length, quakes.length);
  on.toggle.onclick();
  assert.equal(on.rings().length, 0);
  assert.equal(on.canvas.hidden, true);
  on.toggle.onclick();
  assert.equal(on.rings().length, quakes.length);
  assert.equal(on.canvas.hidden, false);
  for (const tab of ["#generation", "#transmission"]) {
    on.nodes[tab].onclick();
    assert.equal(on.rings().length, 0);
    assert.equal(on.canvas.hidden, true);
    assert.equal(on.hover(main.x, main.y), "");
    const zooms = on.zooms.length;
    on.click(main.x, main.y);
    assert.equal(on.zooms.length, zooms);
    on.nodes["#alertsView"].onclick();
    assert.equal(on.rings().length, quakes.length);
    assert.equal(on.hover(main.x, main.y), "pointer");
  }
  for (const [strong, days, first] of [
    [4, 0.86, "Fresh"],
    [5, 0.86, "Strong"],
  ]) {
    const { panel } = await drawMap(
      {
        quake: [
          quake("Strong", strong, days, 39, -98),
          quake("Fresh", 3.5, 0, 39, -99),
        ],
      },
      view,
    );
    assert.equal(panel().match(/Strong|Fresh/)[0], first);
  }
  const css = await fs.readFile("src/style.css", "utf8");
  const pane = css.match(/\.leaflet-quakes-pane \{([^}]*)\}/)[1];
  const level = +pane.match(/z-index: (\d+)/)[1];
  assert.ok(level > 400 && level < 600);
  assert.match(pane, /pointer-events: none;/);
  assert.match(
    css,
    /\.us:not\(\.expanded\) \.layers \.layer:nth-child\(6\) \{\s*visibility: hidden;/,
  );
});
test("one click opens the largest ring where it is now and leaves icons and double-click zoom alone", async () => {
  const now = Date.now();
  const at = (name, lat, lng) => ({ id: name, name, t: now, lat, lng });
  const view = await drawMap(
    {
      fire: [{ ...at("Ridge Fire", 39, -97.2), acres: 900 }],
      quake: [
        { ...at("Small", 39, -98), mag: 3 },
        { ...at("Large", 39, -97.2), mag: 6 },
        { ...at("Edge", 38, -96 - 744 / 25), mag: 7.1 },
        { ...at("Outside", 38, -96 - 760 / 25), mag: 7.1 },
      ],
    },
    [38, -96, 25, 5],
  );
  assert.equal(view.rings().length, 3);
  const { x, y } = view.spot(39, -98);
  view.click(x - 9.5, y);
  assert.equal(view.heading(), "Small");
  view.click(x, y);
  assert.equal(view.heading(), "Large");
  view.open("Ridge Fire");
  assert.equal(view.heading(), "Ridge Fire");
  view.moveTo(-92, false);
  view.click(x - 9.5, y);
  assert.equal(view.heading(), "Ridge Fire");
  const moved = view.spot(39, -98);
  view.click(moved.x - 9.5, moved.y);
  assert.equal(view.heading(), "Small");
  assert.equal(view.doubleZooms(), true);
});
test("the pointer cursor marks a ring only for a free pointer", async () => {
  const view = await drawMap(
    {
      quake: [
        { id: "one", name: "Lone", mag: 4, t: Date.now(), lat: 39, lng: -98 },
      ],
    },
    [38, -96, 25, 5],
  );
  const { x, y } = view.spot(39, -98);
  assert.equal(view.hover(x + 9, y), "pointer");
  assert.equal(view.hover(x + 20, y), "");
  assert.equal(view.hover(x, y, { buttons: 1 }), "");
  assert.equal(view.hover(x, y, { icon: {} }), "");
  view.moveTo(-92, false);
  assert.equal(view.hover(x, y), "");
  const now = view.spot(39, -98);
  assert.equal(view.hover(now.x, now.y), "pointer");
  view.nodes["#map"].onmouseleave();
  assert.equal(view.nodes["#map"].style.cursor, "");
  view.hover(now.x, now.y);
  view.toggle.onclick();
  assert.equal(view.nodes["#map"].style.cursor, "");
  assert.equal(view.hover(now.x, now.y), "");
});
test("rings keep their place during a pinch and a click zooms only from a wide view", async () => {
  const view = await drawMap(
    {
      quake: [
        { id: "one", name: "Lone", mag: 4, t: Date.now(), lat: 39, lng: -98 },
      ],
    },
    [38, -96, 25, 5],
  );
  const { x, y } = view.spot(39, -98);
  view.click(x, y);
  assert.equal(view.zoomTo(6), "-720,-450,2");
  view.zoomTo(8);
  view.click(x, y);
  assert.equal(view.zooms.join(), "8");
  view.zoomTo(7.9);
  view.click(x, y);
  assert.equal(view.zooms.join(), "8,8");
  assert.equal(view.canvas.pixels, 2880);
  assert.equal(view.canvas.scaled.join(), "2,2");
  assert.equal(view.canvas.corner.join(), "-30,50");
});
test("details of other layers never list earthquakes, and earthquake details list both", async () => {
  const now = Date.now();
  const at = (name, lat, lng) => ({ id: name, name, t: now, lat, lng });
  const view = await drawMap(
    {
      fire: [{ ...at("Ridge Fire", 39, -98), acres: 900 }],
      quake: [
        { ...at("First shock", 39.5, -98), mag: 5 },
        { ...at("Second shock", 39.6, -98.1), mag: 4 },
      ],
      alert: [
        {
          ...at("Storm zone", 40, -92),
          event: "Flood Warning",
          text: "",
          end: now + 3600000,
          paths: [
            [
              [30, -110],
              [50, -110],
              [50, -80],
              [30, -80],
              [30, -110],
            ],
          ],
        },
      ],
    },
    [38, -96, 25, 5],
  );
  view.open("Ridge Fire");
  assert.ok(view.panel().includes("900 acres"));
  assert.equal(view.panel().includes("shock"), false);
  view.open("Storm zone");
  assert.ok(view.panel().includes("Inside the warning area"));
  assert.ok(view.panel().includes("Ridge Fire"));
  assert.equal(view.panel().includes("shock"), false);
  const { x, y } = view.spot(39.5, -98);
  view.click(x, y);
  for (const name of ["First shock", "Second shock", "Ridge Fire"])
    assert.ok(view.panel().includes(name));
});
test("earthquakes on both sides of the 180° meridian are drawn without moving other layers", async () => {
  const now = Date.now();
  const at = (name, lat, lng) => ({ id: name, name, t: now, lat, lng });
  const others = {
    fire: [
      { ...at("Fire east", 53, 179), acres: 5 },
      { ...at("Fire west", 54, -178), acres: 5 },
    ],
    places: [
      ["Adak, AK", 50, -178.2, 1],
      ["Attu, AK", 50, 177, 1],
    ],
  };
  const quake = [
    { ...at("Rat Islands", 51.7, 179.5), mag: 4 },
    { ...at("Atka", 52.7, -176), mag: 5 },
  ];
  for (const [center, rings, fire, moves] of [
    [-177.5, "540,810", "Fire west", "-180.5,-176"],
    [179.5, "720,990", "Fire east", "179.5,184"],
  ]) {
    const off = await drawMap(others, [51.7, center, 60, 7]),
      on = await drawMap({ ...others, quake }, [51.7, center, 60, 7]);
    assert.equal(on.marks, off.marks);
    assert.equal(
      JSON.parse(on.marks)
        .filter((m) => m.label)
        .map((m) => m.label.split(" · ")[0])
        .join(),
      fire,
    );
    const xs = on
      .rings()
      .map((ring) => ring.x)
      .sort((a, b) => a - b);
    assert.equal(xs.join(), rings);
    for (const [i, name] of ["Rat Islands", "Atka"].entries()) {
      on.click(xs[i], [450, 390][i]);
      assert.equal(on.heading(), name);
    }
    assert.equal(on.moves.join(), moves);
  }
});
test("county estimates never sum overlapping feeds or convert missing reports to zero", async () => {
  const parse = vm.runInNewContext(
    (
      await fs.readFile(new URL("../src/feeds.mjs", import.meta.url), "utf8")
    ).split("export {")[0] + ";nationalOutages",
  );
  const at = Date.parse("2026-01-02T02:00:00Z"),
    updated = new Date(at).toISOString();
  const index = { 13121: ["GAC121", "Fulton County, GA", 33, -84] };
  const load = async (u) =>
    JSON.stringify(
      u.includes("massoutage")
        ? {
            data: {
              updated_at: updated,
              rows: [{ utility_id: "ABC", customers_out: 9, fips: "13121" }],
            },
          }
        : {
            meta: { updated, count: 1 },
            data: u.includes("utilities")
              ? [{ name: "Georgia Power (Southern Co)", customers_out: 77 }]
              : [{ fips: "13121", customers_out: 18, customers: 1200 }],
          },
    );
  const out = await parse(at, index, load);
  assert.equal(out.rows.length, 1);
  assert.equal(out.rows[0].n, 18);
  assert.equal(out.rows[0].total, 1200);
  for (const customers of [undefined, 0, 17, "unknown"]) {
    const invalid = await parse(at, index, async (u) => {
      if (!u.includes("counties?")) return load(u);
      const page = JSON.parse(await load(u));
      page.data[0].customers = customers;
      return JSON.stringify(page);
    });
    assert.equal(invalid.rows[0].n, 18);
    assert.equal(invalid.rows[0].total, undefined);
  }
  assert.equal(out.rows[0].providers[0][2], 9);
  assert.equal(out.companies[0][1], 77);
  await assert.rejects(parse(at + 7200000, index, load));
  assert.equal((await request("usutilities.json")).status, 404);
});
test("at local zoom each separated fire retains its location ahead of selected and rare categories", async () => {
  const code = await fs.readFile(
    new URL("../src/app.js", import.meta.url),
    "utf8",
  );
  const reserve = vm.runInNewContext(
    code.slice(
      code.indexOf("function reserveIcons("),
      code.indexOf("function tornadoArea("),
    ) + ";reserveIcons",
  );
  const gauge = { k: "river", x: 145, y: 180 },
    warning = { k: "alert", x: 230, y: 230 };
  const fires = [
    { k: "fire", x: 145, y: 180 },
    { k: "fire", single: true, x: 230, y: 230 },
  ];
  const place = (z, us) =>
    reserve(
      [gauge, warning, ...fires],
      gauge,
      (r) => r.k,
      (r) => ({ x: r.x, y: r.y }),
      { x: 390, y: 524 },
      39,
      55,
      us,
      z,
    );
  for (const us of [false, true]) {
    for (const z of [6, 8, 10, 14]) {
      const layout = place(z, us);
      for (const f of fires)
        assert.deepEqual([layout.get(f).x, layout.get(f).y], [f.x, f.y]);
      assert.equal(layout.size, 4);
      for (const other of [gauge, warning]) {
        const p = layout.get(other);
        for (const f of fires)
          assert.ok(Math.hypot(p.x - f.x, p.y - f.y) >= 43);
      }
    }
    const overview = place(4, us);
    assert.equal(overview.get(gauge).x, gauge.x);
    assert.equal(overview.get(gauge).y, gauge.y);
  }
});
test("recorded NIFC perimeters join incidents by fire identifier, keep their own dates and stay compact", async () => {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const { parse, firePerimeters, usOrigins } = vm.runInNewContext(
    code.split("export {")[0] + ";({parse:usFeed,firePerimeters,usOrigins})",
  );
  const app = await fs.readFile(
    new URL("../src/app.js", import.meta.url),
    "utf8",
  );
  const decode = vm.runInNewContext(
    app.slice(
      app.indexOf("function decodeLine("),
      app.indexOf("const geometry = {}"),
    ) + ";decodeLine",
  );
  for (const part of [
    "attr_IncidentTypeCategory%3D%27WF%27",
    "attr_FireOutDateTime%20IS%20NULL",
    "attr_ModifiedOnDateTime_dt%3ECURRENT_TIMESTAMP-INTERVAL%20%273%27%20DAY",
    "maxAllowableOffset=0.001&geometryPrecision=3",
  ])
    assert.ok(usOrigins.usfireperimeter.includes(part));
  const recorded = Date.parse("2026-12-24T01:04:50Z");
  const text = await fs.readFile(
    "scripts/fixtures/usfireperimeter.geojson",
    "utf8",
  );
  const incidents = await fs.readFile(
    "scripts/fixtures/usfire.geojson",
    "utf8",
  );
  const source = JSON.parse(text).features;
  const fires = parse("usfire", incidents, recorded);
  const feed = firePerimeters(text, incidents, recorded);
  assert.equal(source.length, 11);
  assert.equal(fires.rows.length, 11);
  assert.equal(feed.rows.length, 9);
  assert.equal(
    JSON.stringify(feed.withheld),
    '{"2026-WIWIS-FIRE125641":"small","2026-WIWIS-FIRE125602":"small"}',
  );
  assert.equal(feed.partial, false);
  assert.equal(feed.at, recorded);
  assert.ok(text.length > 30000);
  assert.ok(JSON.stringify(feed).length < 4096);
  const incident = (id) => fires.rows.find((r) => r.id === id);
  const row = (id) => feed.rows.find((r) => r.id === id);
  for (const r of feed.rows) {
    assert.ok(incident(r.id));
    assert.ok(r.t ?? r.edited);
    assert.equal(r.paths, undefined);
    assert.equal(r.acres, undefined);
    assert.ok(r.encoded.every((line) => decode(line, 1000).length >= 3));
  }
  for (const collapsed of ["2026-WIWIS-FIRE125602", "2026-WIWIS-FIRE125641"]) {
    assert.equal(row(collapsed), undefined);
    assert.ok(incident(collapsed));
  }
  const older = row("2026-SDCRA-000112");
  assert.equal(new Date(older.t).toISOString(), "2026-08-26T13:47:30.082Z");
  assert.ok(older.t < incident(older.id).t);
  const undated = row("2026-SDCRA-000060");
  assert.equal(undated.t, null);
  assert.equal(
    new Date(undated.edited).toISOString(),
    "2026-12-15T20:26:25.766Z",
  );
  assert.deepEqual(
    Array.from(feed.rows, (r) => r.id).filter(
      (id) => recorded - row(id).t < 72 * 3600000,
    ),
    ["2026-SDCRA-000099", "2026-SDRBA-000127"],
  );
  const first = source[0].geometry.coordinates[0];
  assert.equal(
    JSON.stringify(decode(feed.rows[0].encoded[0], 1000)),
    JSON.stringify(first.slice(0, -1).map(([lng, lat]) => [lat, lng])),
  );
  const large = row("2026-COCUX-001160");
  assert.ok(large.encoded.length > 1);
  const origin = incident(large.id);
  const reach = Math.max(
    ...large.encoded
      .flatMap((line) => decode(line, 1000))
      .map(([lat, lng]) =>
        Math.hypot(
          (lat - origin.lat) * 111.195,
          (lng - origin.lng) * 111.195 * Math.cos((origin.lat * Math.PI) / 180),
        ),
      ),
  );
  assert.ok(reach > 20);
  assert.equal(
    firePerimeters(text, JSON.stringify({ features: [] }), recorded).rows
      .length,
    0,
  );
});
test("an origin inside a bounding box can still be far outside the fire", async () => {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const check = vm.runInNewContext(
    code.split("export {")[0] + ";plausibleFire",
  );
  const triangle = [
    [
      [40, -100],
      [40.2, -100],
      [40, -99.8],
    ],
  ];
  assert.equal(check(triangle, 102004, [-99.81, 40.19]), false);
  assert.equal(check(triangle, 102004, [-99.89, 40.11]), true);
  assert.equal(check(triangle, 102004, [-99.94, 40.06]), true);
});

test("perimeter adapter withholds implausible, misplaced and collapsed outlines and skips undated, stale, malformed and duplicate input", async () => {
  const code = await fs.readFile(
    new URL("../src/feeds.mjs", import.meta.url),
    "utf8",
  );
  const app = await fs.readFile(
    new URL("../src/app.js", import.meta.url),
    "utf8",
  );
  const firePerimeters = vm.runInNewContext(
    code.split("export {")[0] + ";firePerimeters",
  );
  const decode = vm.runInNewContext(
    app.slice(
      app.indexOf("function decodeLine("),
      app.indexOf("const geometry = {}"),
    ) + ";decodeLine",
  );
  const at = Date.parse("2026-08-10T12:00:00Z");
  const box = (west, south, east, north) => [
    [
      [west, south],
      [east, south],
      [east, north],
      [west, north],
      [west, south],
    ],
  ];
  const square = box(-120.1, 40, -120, 40.1);
  const polygon = (coordinates) => ({ type: "Polygon", coordinates });
  const feature = (id, properties = {}, geometry = polygon(square)) => ({
    geometry,
    properties: {
      attr_UniqueFireIdentifier: id,
      attr_ModifiedOnDateTime_dt: at - 3600000,
      poly_PolygonDateTime: at - 7200000,
      poly_DateCurrent: at - 7000000,
      size: 23000,
      ...properties,
    },
  });
  const read = (features, origin = [-120.04, 40.04], limit) =>
    firePerimeters(
      JSON.stringify({ features }),
      JSON.stringify({
        properties: { exceededTransferLimit: limit },
        features: features.map((f) => ({
          properties: {
            UniqueFireIdentifier: f?.properties?.attr_UniqueFireIdentifier,
            IncidentSize: f?.properties?.size,
          },
          geometry: { type: "Point", coordinates: origin },
        })),
      }),
      at,
    );
  const ids = (feed) => Array.from(feed.rows, (r) => r.id.slice(-2));
  const reasons = (feed) =>
    Object.entries(feed.withheld)
      .map(([id, why]) => id.slice(-2) + " " + why)
      .join(", ");
  const outline = (row) =>
    JSON.stringify(Array.from(row.encoded, (line) => decode(line, 1000)));
  const flip = (ring) => ring.map(([lng, lat]) => [lat, lng]);
  assert.equal(
    JSON.stringify(read([])),
    JSON.stringify({ at, rows: [], withheld: {}, partial: false }),
  );
  assert.throws(() => firePerimeters("{}", '{"features":[]}', at));
  assert.throws(() => firePerimeters('{"features":[]}', "{}", at));
  assert.throws(() => firePerimeters("<html>", '{"features":[]}', at));
  const kept = read([
    null,
    feature("2026-CAXXX-000001"),
    feature("2026-CAXXX-000001", { poly_PolygonDateTime: at - 1 }),
    feature("2026-CAXXX-000002", {
      attr_ModifiedOnDateTime_dt: at - 73 * 3600000,
    }),
    feature("2026-CAXXX-000003", { attr_ModifiedOnDateTime_dt: at + 60000 }),
    feature("2026-CAXXX-000004", {
      poly_PolygonDateTime: null,
      poly_DateCurrent: null,
    }),
    feature(
      "2026-CAXXX-000005",
      {},
      { type: "Point", coordinates: [-120, 40] },
    ),
    feature("2026-CAXXX-000006", {}, polygon(null)),
    feature("2026-CAXXX-000007", {}, polygon(box(-120, 40, -121, 400))),
    feature(
      "2026-CAXXX-000008",
      {},
      polygon(box(-120.0001, 40.0001, -120.0002, 40.0003)),
    ),
    feature(null),
    { geometry: polygon(square) },
    feature("2026-CAXXX-000009", { poly_PolygonDateTime: at + 86400000 }),
    feature("2026-CAXXX-000010", {
      poly_PolygonDateTime: 0,
      poly_DateCurrent: -8.64e15,
    }),
    feature("2026-CAXXX-000011", { poly_PolygonDateTime: -1 }),
    feature("2026-CAXXX-000012", {
      poly_PolygonDateTime: String(at - 7200000),
    }),
    feature("2026-CAXXX-000013", {
      poly_PolygonDateTime: String(at - 7200000),
      poly_DateCurrent: String(at - 7000000),
    }),
  ]);
  assert.deepEqual(ids(kept), ["01", "09", "11", "12"]);
  assert.equal(reasons(kept), "05 invalid, 06 invalid, 07 invalid, 08 small");
  assert.equal(kept.rows[0].t, at - 7200000);
  for (const row of kept.rows.slice(1)) {
    assert.equal(row.t, null);
    assert.equal(row.edited, at - 7000000);
  }
  assert.equal(kept.partial, false);
  const fire = box(-120.01, 40, -120, 40.01)[0];
  const half = box(-120.07, 40, -120, 40.09)[0];
  const zigzag = Array.from({ length: 400 }, (_, i) => [
    -120 + i * 0.001,
    40 + (i % 2) * 0.3,
  ]);
  const unsafe = read([
    feature("2026-CAXXX-000021", { size: 12 }, polygon(box(-125, 24, -66, 49))),
    feature(
      "2026-CAXXX-000022",
      { size: 2300 },
      polygon([[...square[0].slice(0, 2), [0, 0], ...square[0].slice(2)]]),
    ),
    feature("2026-CAXXX-000023", {}, polygon(box(-119.9, 40.2, -119.8, 40.3))),
    feature("2026-CAXXX-000024", { size: 12 }),
    feature("2026-CAXXX-000025", { size: 9000 }),
    feature("2026-CAXXX-000026", { size: 2000 }),
    feature("2026-CAXXX-000027", { size: null }),
    feature(
      "2026-CAXXX-000028",
      { size: null },
      polygon(box(-120.6, 39.6, -119.4, 40.5)),
    ),
    feature(
      "2026-CAXXX-000029",
      { size: 250 },
      polygon([[...fire.slice(0, 2), [-120, 40.72], ...fire.slice(1)]]),
    ),
    feature(
      "2026-CAXXX-000030",
      { size: 250 },
      polygon([[...fire.slice(0, 2), [-120, 40.72], ...fire.slice(2)]]),
    ),
    feature(
      "2026-CAXXX-000031",
      { size: null },
      polygon([[...zigzag, ...zigzag.slice(0, -1).reverse()]]),
    ),
    feature(
      "2026-CAXXX-000032",
      { size: null },
      polygon([[...zigzag, [-120, 40.3]]]),
    ),
    feature("2026-CAXXX-000033", { size: undefined }, polygon([fire])),
    feature(
      "2026-CAXXX-000037",
      {},
      polygon([
        [
          [-120.05, 40],
          [-120.05, 40.01],
          [-120.05, 40.03],
          [-120.05, 40],
        ],
      ]),
    ),
    feature("2026-CAXXX-000038", {}, polygon([])),
    feature("2026-CAXXX-000039", {}, polygon([[[-120, "north"]]])),
    feature("2026-CAXXX-000040", {}, null),
    feature("2026-CAXXX-000034", { size: "none" }, polygon([half])),
    feature(
      "2026-CAXXX-000035",
      { size: null },
      {
        type: "MultiPolygon",
        coordinates: [
          [half],
          [half.map(([lng, lat]) => [lng + 0.07, lat]).reverse()],
        ],
      },
    ),
    feature(
      "2026-CAXXX-000036",
      {},
      polygon([
        [
          [-120.3, 40.05],
          ...fire.slice(0, 4).reverse(),
          fire[3],
          [-120.3, 40.05],
        ],
      ]),
    ),
  ]);
  assert.deepEqual(ids(unsafe), ["25", "26", "29", "33", "34", "36"]);
  assert.equal(
    reasons(unsafe),
    "21 mismatch, 22 mismatch, 23 mismatch, 24 mismatch, 27 mismatch, " +
      "28 mismatch, 30 mismatch, 31 small, 32 mismatch, 37 small, " +
      "38 invalid, 39 invalid, 40 invalid, 35 mismatch",
  );
  assert.equal(unsafe.partial, false);
  assert.equal(
    outline(unsafe.rows[2]),
    JSON.stringify([flip(fire.slice(0, -1))]),
  );
  assert.equal(JSON.parse(outline(unsafe.rows[5]))[0].length, 4);
  assert.doesNotMatch(outline(unsafe.rows[5]), /-120\.3/);
  assert.equal(
    reasons(read([feature("2026-CAXXX-000041")], [-120.16, 40.05])),
    "41 mismatch",
  );
  assert.equal(
    reasons(read([feature("2026-CAXXX-000041")], [-120.15, 40.14])),
    "41 mismatch",
  );
  assert.equal(
    reasons(read([feature("2026-CAXXX-000041")], [-120.13, 40.13])),
    "",
  );
  assert.equal(read([feature("2026-CAXXX-000041")]).partial, false);
  assert.equal(
    read([feature("2026-CAXXX-000041")], undefined, true).partial,
    true,
  );
  for (const point of [undefined, { coordinates: null }, { coordinates: 7 }]) {
    const unmatched = firePerimeters(
      JSON.stringify({ features: [feature("2026-CAXXX-000042")] }),
      JSON.stringify({
        features: [
          null,
          { properties: {} },
          {
            properties: { UniqueFireIdentifier: point && "2026-CAXXX-000042" },
            geometry: point,
          },
        ],
      }),
      at,
    );
    assert.equal(unmatched.rows.length + reasons(unmatched).length, 0);
    assert.equal(unmatched.partial, false);
  }
  const size = (feed) => JSON.stringify(feed).length;
  const many = Array.from({ length: 2000 }, (_, i) =>
    feature("2026-CAXXX-1" + String(i).padStart(5, "0"), {}, polygon([fire])),
  );
  assert.equal(read(many.slice(0, 900)).rows.length, 900);
  assert.equal(read(many.slice(0, 900)).partial, false);
  const capped = read(many);
  assert.ok(capped.rows.length > 900 && capped.rows.length < 2000);
  assert.equal(capped.partial, true);
  assert.ok(size(capped) > 109000 && size(capped) <= 110100);
  const unread = read(
    Array.from({ length: 6000 }, (_, i) =>
      feature("2026-CAXXX-2" + String(i).padStart(5, "0"), {}, null),
    ),
  );
  assert.equal(unread.rows.length, 0);
  assert.equal(unread.partial, true);
  assert.ok(Object.keys(unread.withheld).length < 6000);
  assert.ok(size(unread) > 90000 && size(unread) <= 110100);
  const bytes = (feed) => Buffer.byteLength(JSON.stringify(feed));
  const named = (ids, geometry) =>
    read(ids.map((id) => feature(id, {}, geometry)));
  const wide = Array.from({ length: 3000 }, (_, i) => "火".repeat(30) + i);
  for (const feed of [
    named(wide, polygon([fire])),
    named(wide, null),
    named(["火".repeat(100000)], null),
    named(["2026-CAXXX-" + "0".repeat(100000)], null),
    named(['2026-"\\-000001', "2026 CAXXX 000001", "", 7], null),
  ]) {
    assert.equal(bytes(feed), size(feed));
    assert.ok(bytes(feed) < 100);
    assert.equal(feed.rows.length + reasons(feed).length, 0);
    assert.equal(feed.partial, false);
  }
  assert.deepEqual(
    ids(
      named(["2026-MEMES-26001329.2", "2026-OR711S-000365"], polygon([fire])),
    ),
    [".2", "65"],
  );
  assert.equal(bytes(capped), size(capped));
  const long = Array.from({ length: 9000 }, (_, i) =>
    i < 4500 ? [-120 + i * 0.001, 40] : [-115.5 - (i - 4500) * 0.001, 41],
  );
  const crowded = read(
    [
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) =>
        feature(
          "2026-CAXXX-00010" + n,
          { size: 1e8 },
          { type: "MultiPolygon", coordinates: [[long]] },
        ),
      ),
      feature("2026-CAXXX-000109"),
    ],
    [-119.95, 40.05],
  );
  assert.deepEqual(ids(crowded), ["01", "02", "03", "04", "05", "06", "09"]);
  assert.equal(reasons(crowded), "");
  assert.equal(crowded.partial, true);
  assert.ok(size(crowded) <= 110100);
});
test("a US fire shows its perimeter with a dated label, flags an older outline and never treats a missing one as mapped", async () => {
  const code = await fs.readFile(
    new URL("../src/app.js", import.meta.url),
    "utf8",
  );
  const updated = Date.now() - 3600000,
    iso = (time) => new Date(time).toISOString(),
    lastYear = new Date().getUTCFullYear() - 1;
  const polygons = [];
  const context = (en) => ({
    data: {},
    items: [],
    selected: null,
    markers: {},
    num: String,
    t: (pt, english) => (en ? english : pt),
    stamp: iso,
    ringBounds: (ring) => ring,
    L: {
      polygon: (rings, style) => ({
        addTo: () => polygons.push({ rings, style }),
      }),
    },
  });
  const load = (scope) =>
    vm.runInNewContext(
      code.slice(
        code.indexOf("function perimeterInfo("),
        code.indexOf("function usSources("),
      ) + ";({perimeterInfo,fireAreas})",
      scope,
    );
  const english = context(true),
    portuguese = context(false);
  const { perimeterInfo, fireAreas } = load(english);
  const fire = { k: "fire", uid: "usfire1", t: updated };
  assert.equal(perimeterInfo(fire), "");
  english.data.perimeter = { error: true };
  assert.match(perimeterInfo(fire), /Perimeters are unavailable right now\./);
  english.data.perimeter = { rows: [] };
  assert.match(
    perimeterInfo(fire),
    /No perimeter is available for this incident\./,
  );
  english.data.perimeter = { rows: [], partial: true };
  assert.match(perimeterInfo(fire), /incomplete and may have omitted one\./);
  assert.doesNotMatch(perimeterInfo(fire), /No perimeter is available/);
  const sized = { ...fire, id: "2026-CAXXX-000001" };
  english.data.perimeter.withheld = { [sized.id]: "small" };
  assert.match(perimeterInfo(sized), /too small to draw at this resolution/);
  assert.match(perimeterInfo(fire), /incomplete and may have omitted one\./);
  english.data.perimeter.withheld = { [sized.id]: "mismatch" };
  assert.match(
    perimeterInfo(sized),
    /does not agree with the reported location or size and is not shown\./,
  );
  english.data.perimeter.withheld = { [sized.id]: "invalid" };
  assert.match(perimeterInfo(sized), /its geometry could not be read\./);
  const ring = [
    [40, -120.1],
    [40, -120],
    [40.1, -120],
  ];
  const mapped = {
    ...fire,
    perimeter: { t: updated - 86400000, rings: [ring] },
  };
  const older = perimeterInfo(mapped);
  assert.ok(older.includes(iso(updated - 86400000) + "</p>"));
  assert.doesNotMatch(older, /acres/);
  assert.match(older, /<p>Perimeter mapped · /);
  assert.match(older, /older than the latest incident update/);
  assert.match(
    older,
    /generalized to about 100 m, so a smaller fire is drawn at about that size\./,
  );
  assert.match(older, /can lag the real fire edge/);
  const current = perimeterInfo({
    ...mapped,
    perimeter: { t: updated + 60000, rings: [ring] },
  });
  assert.doesNotMatch(current, /older than|acres/);
  const edited = perimeterInfo({
    ...mapped,
    perimeter: { t: null, edited: updated - 60000, rings: [ring] },
  });
  assert.match(edited, /<p>Perimeter record edited · /);
  assert.ok(edited.includes(iso(updated - 60000)));
  assert.match(edited, /older than the latest incident update/);
  const past = Date.UTC(lastYear, 11, 20);
  assert.ok(
    perimeterInfo({
      ...mapped,
      perimeter: { t: past, rings: [ring] },
    }).includes("Perimeter mapped · " + lastYear + " · " + iso(past)),
  );
  portuguese.data.perimeter = { rows: [] };
  const local = load(portuguese).perimeterInfo;
  assert.match(local(fire), /Sem perímetro disponível para este incidente\./);
  assert.match(local(mapped), /<p>Mapeamento do perímetro · /);
  assert.match(
    local({
      ...mapped,
      perimeter: { t: null, edited: updated, rings: [ring] },
    }),
    /<p>Edição do registro do perímetro · /,
  );
  portuguese.data.perimeter = { rows: [], partial: true };
  assert.match(local(fire), /incompleta e pode ter omitido o dele\./);
  portuguese.data.perimeter.withheld = { [sized.id]: "small" };
  assert.match(local(sized), /pequeno demais para ser desenhado/);
  portuguese.data.perimeter.withheld = { [sized.id]: "mismatch" };
  assert.match(local(sized), /não condiz com o local ou o tamanho informados/);
  portuguese.data.perimeter.withheld = { [sized.id]: "invalid" };
  assert.match(local(sized), /a geometria não pôde ser lida\./);
  portuguese.data.perimeter = { rows: [] };
  assert.match(local(mapped), /anterior à última atualização do incidente/);
  assert.match(local(mapped), /atrasado em relação à frente real do fogo/);
  portuguese.data.perimeter = { error: true };
  assert.match(local(fire), /Perímetros indisponíveis no momento\./);
  const far = [
    [10, 10],
    [10, 11],
    [11, 11],
  ];
  const view = { intersects: (bounds) => bounds === ring };
  english.items.push(fire, mapped, {
    ...mapped,
    uid: "usfire2",
    perimeter: { t: updated, rings: [far] },
  });
  english.items.push({
    k: "river",
    uid: "usriver1",
    perimeter: mapped.perimeter,
  });
  fireAreas(view, 6);
  assert.equal(polygons.length, 0);
  english.selected = { uid: mapped.uid };
  fireAreas(view, 4);
  assert.equal(polygons.length, 1);
  english.selected = null;
  fireAreas(view, 7);
  assert.equal(polygons.length, 2);
  assert.ok(polygons.every((p) => p.rings.length === 1 && p.rings[0] === ring));
  assert.ok(polygons.every((p) => p.style.interactive === false));
  assert.ok(polygons.every((p) => p.style.dashArray));
  mapped.perimeter.t -= 60000;
  fireAreas(view, 8);
  assert.equal(polygons.length, 2);
  english.selected = { uid: mapped.uid };
  fireAreas(view, 8);
  assert.equal(polygons.length, 3);
});
test("the map joins a perimeter to its incident, draws it and renders again once perimeters arrive", async () => {
  const code = await fs.readFile("src/app.js", "utf8");
  const run = (source, scope) =>
    new Function("scope", "with (scope) {" + source + "}")(
      new Proxy(scope, {
        has: () => true,
        get: (target, key) => (key in target ? target[key] : globalThis[key]),
      }),
    );
  const outline = { t: 5, rings: [[[1, 2]]] };
  const scope = {
    feeds: ["fire"],
    power: [],
    us: true,
    items: [],
    data: {
      fire: { at: 9, rows: [{ id: "a", lat: 1, lng: 2, t: 7, name: "A" }] },
      perimeter: { index: new Map([["a", outline]]) },
    },
  };
  run(
    code.slice(
      code.indexOf("  function normalize() {"),
      code.indexOf("  const alertBounds = new WeakMap();"),
    ) + ";normalize()",
    scope,
  );
  assert.equal(scope.items[0].perimeter, outline);
  assert.match(
    code,
    /alertMarkers\(visible, selected, extent, z\);\s+if \(us && enabled\.has\("fire"\)\) fireAreas\(extent, z\);/,
  );
  for (const fails of [false, true]) {
    const draws = [],
      calls = [];
    const page = {
      stream: { signal: { aborted: false } },
      us: true,
      feeds: ["fire"],
      data: {},
      document: { body: { classList: { remove() {} } } },
      updateFooter() {},
      normalize() {},
      main() {},
      readHeatWarnings() {},
      draw: () => draws.push(page.data.perimeter),
      decodeLine: (line, scale) => [line, scale],
      get: async (path) => {
        calls.push(path);
        if (!path.includes("perimeter")) return { at: 1, rows: [] };
        await wait(20);
        if (fails) throw Error("503");
        return { at: 1, rows: [{ id: "a", t: 5, encoded: ["x"] }] };
      },
    };
    await run(
      code.slice(
        code.indexOf("  async function refresh() {"),
        code.indexOf('  $("#refresh").onclick'),
      ) + ";return refresh()",
      page,
    );
    assert.deepEqual(calls.sort(), ["/api/usfire", "/api/usfireperimeter"]);
    assert.equal(draws[0], undefined);
    assert.equal(draws.length, 2);
    assert.equal(page.loading, false);
    if (fails) assert.equal(draws[1].error, true);
    else
      assert.equal(
        JSON.stringify(draws[1].index.get("a").rings),
        '[["x",1000]]',
      );
  }
});
test("the perimeter source gets no trend chart or caption under Sources", async () => {
  const code = await fs.readFile("src/app.js", "utf8");
  const outline = { dataset: { trend: "perimeter" } },
    fire = { dataset: { trend: "fire" } };
  const loadTrends = vm.runInNewContext(
    code.slice(
      code.indexOf("  function trendLines("),
      code.indexOf("  function sources("),
    ) + ";loadTrends",
    {
      us: true,
      all: () => [outline, fire],
      get: async () => ({
        series: { usfire: [7, 9], usfireperimeter: [3, 4] },
      }),
      power: ["power"],
      t: (p, e) => e,
      num: String,
      esc: String,
    },
  );
  await loadTrends();
  assert.equal(outline.innerHTML, "");
  assert.match(fire.innerHTML, /Active wildfires · 24 h · latest 9/);
  assert.match(
    code,
    /"NIFC · WFIGS · " \+ t\("perímetros", "perimeters"\),\s+"perimeter",/,
  );
});
test("river subline counts unique stations in the selected language", async () => {
  const code = await fs.readFile(
    new URL("../src/app.js", import.meta.url),
    "utf8",
  );
  const getLabel = (en) =>
    vm.runInNewContext(
      code.slice(
        code.indexOf("function riverCoverage("),
        code.indexOf("const sub ="),
      ) + ";riverCoverage",
      { num: String, t: (pt, english) => (en ? english : pt) },
    );
  assert.equal(
    getLabel(false)([{ q: "x" }, { q: "y" }, { q: "y" }]),
    "2 estações monitoradas",
  );
  assert.equal(getLabel(false)([{ q: "x" }]), "1 estação monitorada");
  assert.equal(getLabel(true)([{ id: "x" }, { id: "y" }]), "2 river gauges");
  assert.equal(getLabel(true)([]), "No gauges available");
});

test("every plant type ships a 36-frame transparent sprite", async () => {
  for (const type of [
    "wind",
    "hydro",
    "solar",
    "thermal",
    "gas",
    "coal",
    "nuclear",
  ]) {
    const r = await request(type + ".webp");
    assert.equal(r.headers.get("content-type"), "image/webp");
    const bytes = Buffer.from(await r.arrayBuffer());
    assert.equal(bytes.toString("ascii", 8, 16), "WEBPVP8X");
    assert.equal(bytes.readUIntLE(24, 3) + 1, 768);
    assert.equal(bytes.readUIntLE(27, 3) + 1, 768);
    assert.ok(bytes[20] & 16);
  }
});
test("annual generation keeps its year and stays apart from the months", async () => {
  const app = await fs.readFile("src/app.js", "utf8");
  const source = app.slice(
    app.indexOf("  function annualDetail(r) {"),
    app.indexOf("  function plantDetail(r) {"),
  );
  const show = (id, { us = true, annual = { year: "2025", totals: { 1: 1200, 2: 0, 3: -157, w3: 90 } }, pt } = {}) =>
    vm.runInNewContext(source + ";annualDetail", {
      us,
      t: (p, e) => (pt ? p : e),
      esc: String,
      num: String,
      plants: { annual },
    })([id]);
  assert.ok(show("1").includes("<span>Net generation in 2025</span><b>1200 MWh</b>"));
  assert.ok(show("1", { pt: true }).includes("Geração líquida em 2025"));
  assert.ok(show("2").includes("<b>0 MWh</b>"), "zero is a reading");
  assert.ok(!show("2").includes("Negative"));
  assert.ok(show("3").includes("<b>-157 MWh</b>") && show("3").includes("Negative"));
  assert.ok(show("w3").includes("<b>90 MWh</b>"), "wind and thermal units of one site stay apart");
  assert.equal(show("4"), "", "a missing total is not zero");
  assert.equal(show("1", { annual: null }), "", "snapshots from before this field still load");
  assert.equal(show("1", { us: false }), "");
});
test("reservoir readings keep their own day and never invent storage", async () => {
  const app = await fs.readFile("src/app.js", "utf8");
  const source = app.slice(
    app.indexOf("  function reservoirDetail(r) {"),
    app.indexOf("  function plantDetail(r) {"),
  );
  const row = (id, name, kind = "hydro") => [id, name, kind, , , , , , , , id];
  const lake = (name, stores, storage, level = [10, 11, null]) =>
    [name, stores, level, storage, [3, 4, null], [5, 6, null]];
  const show = (r, changes = {}, us = false) =>
    vm.runInNewContext(source + ";reservoirDetail", {
      us,
      t: (p, e) => e,
      esc: String,
      num: String,
      plants: {
        times: ["2026-12-28 23:00:00"],
        rows: [row("1", "Dam"), row("2", "North"), row("3", "South"), row("4", "Silent")],
        history: { 4: [1] },
        reservoirs: {
          days: ["2026-12-25", "2026-12-26", "2026-12-27"],
          sites: {
            A: lake("LAKE", true, [50, null, null]),
            B: lake("RIVER", false, [null, null, null]),
          },
          plants: { 1: ["A"], 2: ["B"], 3: ["B"] },
        },
        ...changes,
      },
    })(r);
  const dam = show(row("1", "Dam"));
  assert.ok(dam.includes("Reservoir · LAKE"));
  // The last day with any reading, not the last day of the file.
  assert.ok(dam.includes("Daily reading · 2026-12-26"));
  assert.ok(dam.includes("<span>Water elevation</span><b>11 m</b>"));
  // Storage was not read that day, and the day before does not stand in.
  assert.ok(dam.includes("<span>Usable storage</span><b>—</b>"));
  assert.ok(dam.includes("2026-12-25 50%, 2026-12-26 —, 2026-12-27 —"));
  assert.equal(dam.match(/class="read"/g).length, 1);
  assert.ok(!dam.includes("Shared with"));
  assert.ok(!dam.includes("older than the generation"));
  const late = show(row("1", "Dam"), { times: ["2026-12-29 23:00:00"] });
  assert.ok(late.includes("older than the generation"));
  const river = show(row("2", "North"));
  assert.ok(river.includes("Shared with South."));
  assert.ok(!river.includes("Usable storage</span>"));
  assert.ok(river.includes("usable storage is not shown"));
  assert.ok(show(row("4", "Silent")).includes("no recent reservoir readings"));
  assert.equal(show(row("5", "Small")), "");
  assert.equal(show(row("1", "Farm", "wind")), "");
  assert.equal(show(row("1", "Dam"), {}, true), "");
  // The published file gains this block only after its next daily run.
  assert.equal(show(row("1", "Dam"), { reservoirs: undefined }), "");
});
test("plant lookups reject unsupported countries", async () => {
  const { plantSnapshot } = await import("../worker/cloud.mjs");
  assert.equal((await plantSnapshot("plants-elsewhere")).status, 404);
  assert.equal((await request("api/plants-de")).status, 404);
});
test("the refreshed dams come from the observations branch and a missing copy is an error", async () => {
  const { plantSnapshot } = await import("../worker/cloud.mjs"),
    original = globalThis.fetch,
    urls = [];
  let status = 200;
  globalThis.fetch = async (url) => (urls.push(String(url)), new Response("{}", { status }));
  try {
    assert.equal((await plantSnapshot("dams-br")).status, 200);
    status = 404;
    assert.equal((await plantSnapshot("dams-br")).status, 503);
    assert.equal((await request("api/dams-br")).status, 503);
    assert.equal((await request("api/dams-us")).status, 404);
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(new Set(urls).size, 1);
  assert.match(urls[0], /\/geowatch\/observations\/dams\/br\.json$/);
});
test("map switch sits immediately above the layer list", async () => {
  const html = await (await request("")).text();
  assert.match(
    html,
    /id="viewSwitch"[^]*id="alertsView"[^]*id="generation"[^]*?<\/div>\s*<main id="main"/,
  );
  assert.equal(html.split('id="generation"').length, 2);
});
test("plant reports rank ahead of capacity, then expire after 48 hours", async () => {
  const src = await fs.readFile(
    new URL("../src/app.js", import.meta.url),
    "utf8",
  );
  const fn = vm.runInNewContext(
    src.slice(
      src.indexOf("function indexPlantReports"),
      src.indexOf("function reportTitle"),
    ) + ";indexPlantReports",
  );
  const rows = [
    ["high", null, null, null, null, 2000],
    ["low", null, null, null, null, 200],
    ["full", null, null, null, null, 50],
  ];
  const date = "2026-01-02",
    d = {
      rows,
      status: {
        low: { kind: "reduced", lost: 180, date, source: "EIA" },
        full: { kind: "offline", lost: 50, date, source: "EIA" },
      },
    };
  fn(d, Date.parse("2026-01-03T00:00Z"));
  assert.deepEqual(
    d.rows.map((r) => r[0]),
    ["full", "low", "high"],
  );
  fn(d, Date.parse("2026-01-04T00:00Z"));
  assert.equal(d.reports.size, 0);
  assert.equal(d.rows[0][0], "high");
});

test("river feeds recheck stale caches and show gauge counts up to the 24-hour boundary", async () => {
  const code = await fs.readFile(
    new URL("../src/app.js", import.meta.url),
    "utf8",
  );
  const now = Date.now(),
    calls = [];
  const methods = (us) =>
    vm.runInNewContext(
      code.slice(
        code.indexOf("function riverCoverage("),
        code.indexOf("const sub ="),
      ) +
        code.slice(
          code.indexOf("async function getGauges("),
          code.indexOf("let gaugeParts"),
        ) +
        ";({getGauges,combineGauges,gaugeLabel})",
      {
        us,
        num: String,
        t: (_, en) => en,
        get: async (path, cache) => {
          calls.push([path, cache]);
          return {
            at: path.includes("recheck") ? now : now - 7200000,
            rows: [{ q: "one" }],
          };
        },
      },
    );
  const br = methods(false);
  const fresh = await br.getGauges("river");
  assert.deepEqual(calls, [
    ["/api/river", "no-store"],
    ["/api/river?recheck=1", "no-store"],
  ]);
  assert.equal(
    br.gaugeLabel(br.combineGauges([fresh], now), now),
    "1 river gauge",
  );
  const old = { ...fresh, at: now - 86399999 };
  assert.equal(
    br.gaugeLabel(br.combineGauges([old], now), now),
    "1 river gauge · 23 h ago",
  );
  const expired = br.combineGauges([old], now + 1);
  assert.equal(expired.rows.length, 0);
  assert.equal(br.gaugeLabel(expired, now + 1), "Archive");
  assert.equal(br.combineGauges([{ error: true }], now).error, true);
  const usa = methods(true);
  const partial = usa.combineGauges(
    [expired, { at: now, rows: [{ id: "us", t: now }] }],
    now,
  );
  assert.equal(usa.gaugeLabel(partial, now), "1 river gauge · partial");
});

test("mobile sheet follows touch motion, snaps both ways and yields to scrolling", async () => {
  const app = await fs.readFile("src/app.js", "utf8");
  const source = app.slice(
    app.indexOf("  function setupSheet()"),
    app.indexOf("  setupSheet();") + "  setupSheet();".length,
  );
  const expanded = new Set();
  const classList = {
    contains: (key) => expanded.has(key),
    add: (key) => expanded.add(key),
    remove: (key) => expanded.delete(key),
    toggle: (key, on) => (on ? expanded.add(key) : expanded.delete(key)),
  };
  const handlers = {};
  const handle = { closest: () => null, setAttribute() {} };
  const list = {
    closest: () => null,
    scrollTop: 0,
    contains: (t) => t === list,
  };
  const panel = {
    classList,
    style: {},
    addEventListener: (name, fn) => (handlers[name] = fn),
    getBoundingClientRect: () => ({
      height:
        parseFloat(panel.style.height) ||
        (expanded.has("expanded") ? 728 : 212),
    }),
  };
  vm.runInNewContext(source, {
    $: (id) => ({ "#panel": panel, "#handle": handle, "#main": list })[id],
    document: { body: { classList } },
    window: { addEventListener() {} },
    MutationObserver: class {
      observe() {}
    },
    matchMedia: () => ({ matches: true }),
    mobile: () => true,
    readHeatWarnings() {},
  });
  const touch = (type, y, time, target = handle) => {
    let blocked = false;
    handlers["touch" + type]({
      timeStamp: time,
      target,
      touches: [{ clientX: 110, clientY: y }],
      cancelable: true,
      preventDefault: () => (blocked = true),
    });
    return blocked;
  };
  touch("start", 645, 0);
  assert.ok(touch("move", 500, 100));
  assert.equal(panel.style.height, "357px");
  touch("end", 500, 115);
  assert.ok(expanded.has("expanded"));
  list.scrollTop = 100;
  touch("start", 300, 200, list);
  assert.equal(touch("move", 410, 300, list), false);
  touch("end", 410, 330, list);
  assert.ok(expanded.has("expanded"));
  touch("start", 130, 350);
  touch("move", 225, 420);
  assert.equal(panel.style.height, "633px");
  touch("end", 225, 440);
  assert.ok(!expanded.has("expanded"));
  assert.equal(list.scrollTop, 0);
  touch("start", 650, 500, list);
  touch("move", 585, 525, list);
  touch("cancel", 585, 530, list);
  assert.ok(!expanded.has("expanded"));
  assert.equal(panel.style.height, "");
  touch("start", 650, 600);
  touch("move", 632, 627);
  touch("end", 632, 635);
  assert.ok(expanded.has("expanded"));
  touch("start", 310, 700, list);
  assert.equal(touch("move", 240, 750, list), false);
  touch("end", 240, 755, list);
  assert.ok(expanded.has("expanded"));
});
test("RGE separates rural customers before the neighborhood limit, including rural-only towns", async () => {
  const source = await fs.readFile("src/feeds.mjs", "utf8");
  const power = vm.runInNewContext(source.split("export {")[0] + ";power");
  const town = {
    codIbge: 4301875,
    nome: "Barra do Quaraí",
    quantidadeClientesAtivos: 1854,
    idDistribuidora: "RGE",
  };
  const row = (districts) =>
    power(
      "cpfl",
      JSON.stringify({
        dados: [
          {
            ultimaAtualizacao: "2026-12-23 09:00:00",
            cidades: [
              {
                ...town,
                bairros: districts.map(([nome, totalEmergencias]) => ({
                  nome,
                  totalEmergencias,
                  totalProgramadas: 0,
                })),
              },
            ],
          },
        ],
      }),
      { 4301875: [town.nome] },
    )[0];
  const rural = row([["RURAL", 1]]);
  assert.equal(rural.n, 0);
  assert.equal(rural.rural, 1);
  assert.equal(rural.districts.length, 0);
  const mixed = row([
    ["Área Rural", 200],
    ["Centro", 5],
    ["B", 4],
    ["C", 3],
    ["D", 2],
    ["E", 1],
    ["Vila Rural", 1],
  ]);
  assert.equal(mixed.n, 15);
  assert.equal(mixed.total, 1854);
  assert.equal(mixed.rural, 201);
  assert.equal(mixed.districts[4][0], "E");
  const [copel] = power(
    "copel",
    JSON.stringify({
      ocorrencias: ["RURAL DE CURITIBA", "RURAIS", "Centro"].map(
        (bairro, i) => ({
          municipio: "Curitiba",
          bairro,
          tipo_evento: "INTERRUPCAO (Confirmado)",
          qtd_consumidores: 2,
          latitude: i ? -25.42 : null,
          longitude: -49.27,
        }),
      ),
    }),
    { 4106902: ["Curitiba"] },
  );
  assert.equal(copel.n, 2);
  assert.equal(copel.rural, 4);
  assert.equal(copel.incidents.length, 1);
});
test("outage disk area follows customer share and has no invented denominator", async () => {
  const source = await fs.readFile("src/app.js", "utf8");
  const { outageSymbol, outagePercent } = vm.runInNewContext(
    source.slice(
      source.indexOf("function outageShare("),
      source.indexOf("function powerInfo("),
    ) + ";({outageSymbol,outagePercent})",
    { locale: () => "en-US" },
  );
  for (const n of [1, 100, 250, 1000]) {
    const radius = Number(
      outageSymbol({ n, total: 1000 }).match(/ r="([^"]+)"/)[1],
    );
    assert.ok(Math.abs((radius / 20) ** 2 - n / 1000) < 1e-10);
  }
  assert.equal(outagePercent({ n: 1, total: 1854 }), "0.0539%");
  for (const total of [undefined, 0, 1, NaN, Infinity])
    assert.equal(outageSymbol({ n: 2, total }), "");
});
test("medical equipment counts appear only in large outages and never as people affected", async () => {
  const source = await fs.readFile("src/app.js", "utf8"),
    built = JSON.parse(await fs.readFile("dist/public/us-dme.json", "utf8")),
    index = JSON.parse(await fs.readFile("src/uscountyindex.json", "utf8")),
    asked = [],
    geometry = {};
  const cut = (from, to) =>
    source.slice(source.indexOf(from), source.indexOf(to));
  const env = {
    geometry,
    data: {},
    language: "en",
    needGeo: (key) => asked.push(key),
    num: (n) => n.toLocaleString("en-US"),
    ext: (url, name) => name,
    pomUrl: "",
    massUrl: "",
    dmeUrl: "",
    locale: () => "en-US",
  };
  env.t = (pt, en) => (env.language === "pt" ? pt : en);
  const panel = vm.runInNewContext(
    cut("function outageShare(", "function outageSymbol(") +
      cut("function usPowerInfo(", "async function usAlerts(") +
      ";usPowerInfo",
    env,
  );
  const text = (a) =>
    panel({ id: "23009", county: "MEC009", source: "pom", providers: [], ...a })
      .replace(/<[^>]+>/g, "");
  const large = { n: 100, total: 2000 };
  for (const a of [{ n: 99, total: 1000 }, { n: 100, total: 2001 }, { n: 900 }])
    assert.doesNotMatch(text(a), /Medicare/);
  assert.equal(asked.length, 0);
  assert.doesNotMatch(text(large), /Medicare/);
  assert.deepEqual(asked, ["us-dme"]);
  geometry["us-dme"] = {
    at: "2026-12-15",
    rows: { 23009: 1727, 1: 11, 2: 0, 3: 99, 4: 100 },
  };
  assert.match(
    text(large),
    /1,727 county residents have Medicare claims for powered medical equipment\. How many lost power is unknown\.HHS emPOWER · Dec 15, 2026/,
  );
  assert.match(text({ ...large, id: "1" }), /Up to 11 county residents/);
  assert.match(text({ ...large, id: "3" }), /Up to 99 county residents/);
  assert.doesNotMatch(text({ ...large, id: "4" }), /Up to/);
  for (const id of ["2", "09110"])
    assert.doesNotMatch(text({ ...large, id }), /Medicare/);
  env.language = "pt";
  assert.match(
    text(large),
    /1,727 moradores do condado .*Medicare\. Não se sabe quantos estão sem luz\.HHS emPOWER · Dec 15, 2026/,
  );
  assert.match(text({ ...large, id: "3" }), /Até 99 moradores/);
  assert.match(built.at, /^20\d\d-\d\d-\d\d$/);
  const codes = Object.keys(built.rows);
  assert.ok(codes.length >= 0.95 * Object.keys(index).length);
  assert.ok(codes.every((c) => index[c]));
  assert.ok(
    Object.values(built.rows).every(
      (n) => Number.isSafeInteger(n) && (n === 0 || n >= 11),
    ),
  );
});
test("a late file refreshes only the open panel that uses it", async () => {
  const source = await fs.readFile("src/app.js", "utf8");
  for (const [us, k, expected] of [
    [true, "power", 1],
    [true, "river", 0],
    [false, "river", 1],
    [false, "power", 0],
    [true, undefined, 0],
  ]) {
    let details = 0;
    const needGeo = vm.runInNewContext(
      source.slice(
        source.indexOf("function needGeo("),
        source.indexOf("function matchRiver("),
      ) + ";needGeo",
      {
        us,
        selected: k && { k },
        geometry: {},
        geoPending: new Set(),
        get: async () => ({}),
        draw() {},
        detail: () => details++,
        setTimeout() {},
      },
    );
    needGeo("file");
    needGeo("file");
    await new Promise((done) => setImmediate(done));
    assert.equal(details, expected);
  }
});
test("CPFL keeps municipalities it spells differently and drops mismatched codes", async () => {
  const source = await fs.readFile("src/feeds.mjs", "utf8");
  const power = vm.runInNewContext(source.split("export {")[0] + ";power");
  const town = (codIbge, nome) => ({
    codIbge,
    nome,
    bairros: [{ nome: "Centro", totalEmergencias: 1, totalProgramadas: 0 }],
  });
  const rows = power(
    "cpfl",
    JSON.stringify({
      dados: [
        {
          ultimaAtualizacao: "2026-12-23 20:38:49",
          cidades: [
            town(3504602, "BADY BASSIT"),
            town(3509601, "CAMPO LIMPO"),
            town(4301701, "Barão do Cotegipe"),
            town(3509502, "CAMPO LIMPO"),
          ],
        },
      ],
    }),
    {
      3504602: ["Bady Bassitt"],
      3509601: ["Campo Limpo Paulista"],
      4301701: ["Barão de Cotegipe"],
      3509502: ["Campinas"],
    },
  );
  assert.equal(rows.map((r) => r.id).join(), "3504602,3509601,4301701");
});
test("winter warnings by zone reach the map and other notices without a polygon stay out", async () => {
  const parse = vm.runInNewContext(
    (await fs.readFile("src/feeds.mjs", "utf8")).split("export {")[0] +
      ";usFeed",
  );
  const at = Date.parse("2026-12-30T21:20:00Z");
  const notice = (event, UGC) => ({
    geometry: null,
    properties: {
      event,
      status: "Actual",
      effective: "2026-12-30T21:01:00Z",
      expires: "2026-12-31T05:15:00Z",
      geocode: { UGC },
    },
  });
  const read = (...features) =>
    parse("usalert", JSON.stringify({ features }), at).rows;
  const warnings = ["Blizzard", "Winter Storm", "Ice Storm", "Lake Effect Snow"];
  assert.deepEqual(
    [...read(...warnings.map((name) => notice(name + " Warning", ["CAZ323"])))].map(
      (r) => [r.event, ...r.zones, r.tornado].join(),
    ),
    warnings.map((name) => name + " Warning,CAZ323,false"),
  );
  for (const event of [
    "Winter Storm Watch",
    "Winter Weather Advisory",
    "High Wind Warning",
  ])
    assert.equal(read(notice(event, ["CAZ323"])).length, 0);
  assert.equal(read(notice("Blizzard Warning", ["CAC039", "PRZ001"])).length, 0);
});
test("zone outlines cover the named places, exclude enclaves and report gaps", async () => {
  const code = await fs.readFile("src/app.js", "utf8");
  const zones = JSON.parse(await fs.readFile("src/uszones.json", "utf8"));
  const cut = (a, b) => code.slice(code.indexOf(a), code.indexOf(b));
  const box = (path) => {
    const lat = path.map((p) => p[0]),
      lng = path.map((p) => p[1]);
    return {
      getSouth: () => Math.min(...lat),
      getNorth: () => Math.max(...lat),
      getWest: () => Math.min(...lng),
      getEast: () => Math.max(...lng),
      getCenter: () => ({
        lat: (Math.min(...lat) + Math.max(...lat)) / 2,
        lng: (Math.min(...lng) + Math.max(...lng)) / 2,
      }),
    };
  };
  let failed = false,
    calls = 0;
  const load = () =>
    vm.runInNewContext(
      "const geometry={};" +
        cut("  function decodeLine(", "  const geometry = {}") +
        cut("  function inAlert(", "  function overlap(") +
        cut("  function mapZones(", "  async function usAlerts(") +
        ";({mapZones,loadZones,inAlert})",
      {
        L: { latLngBounds: box },
        ringBounds: box,
        get: async () => {
          calls++;
          if (failed) throw Error("offline");
          return zones;
        },
      },
    );
  const feed = (...codes) => ({ rows: [{ zones: codes }, { id: "polygon", paths: [] }] });
  const app = load();
  const yosemite = feed("CAZ323");
  assert.equal(await app.loadZones(yosemite), true);
  assert.equal(yosemite.partial, undefined);
  // Tuolumne Meadows is in the warned zone. Yosemite Valley is in CAZ324, which the warning left out.
  assert.equal(app.inAlert(yosemite.rows[0], 37.875, -119.35), true);
  assert.equal(app.inAlert(yosemite.rows[0], 37.745, -119.593), false);
  const [enclosing, shapes] = Object.entries(zones.zones).find(([, list]) => list.some((q) => q.length > 1));
  const all = { rows: Object.keys(zones.zones).map((code) => ({ zones: [code] })) };
  app.mapZones(all);
  for (const a of all.rows) assert.ok(app.inAlert(a, a.lat, a.lng), a.zones[0]);
  const around = feed(enclosing);
  app.mapZones(around);
  assert.deepEqual([...around.rows[0].holes.map((h) => h.length)], shapes.map((q) => q.length - 1));
  const later = feed("MEZ030", "CAZ999");
  app.mapZones(later);
  assert.equal(later.partial, true);
  assert.ok(later.rows[0].paths.length);
  assert.equal(await app.loadZones(later), false);
  assert.equal(calls, 1);
  assert.equal(await load().loadZones({ rows: [] }), false);
  assert.equal(await load().loadZones({ error: true }), false);
  assert.equal(calls, 1);
  failed = true;
  const offline = feed("CAZ323");
  assert.equal(await load().loadZones(offline), true);
  assert.equal(offline.partial, true);
  assert.equal(offline.rows[0].paths, undefined);
});
test("public alerts keep megaphones without painting regions, including when selected", async () => {
  const code = await fs.readFile("src/app.js", "utf8");
  const alert = {
    k: "alert",
    paths: [
      [
        [0, 0],
        [0, 2],
        [2, 2],
      ],
    ],
  };
  const tornado = { ...alert, k: "tornado", event: "Tornado Watch" };
  const polygons = [];
  let bounds = 0;
  const items = [alert];
  const render = vm.runInNewContext(
    code.slice(
      code.indexOf("function tornadoArea("),
      code.indexOf("function areaAnchor("),
    ) + ";alertMarkers",
    {
      L: {
        polygon: (paths) => ({ addTo: () => polygons.push(paths) }),
      },
      markers: {},
      items,
      shown: () => true,
      us: true,
      ringBounds: () => ++bounds,
      areaAnchor: () => ({ lat: 1, lng: 1 }),
    },
  );
  const extent = { pad: () => ({ intersects: () => true }) };
  for (const zoom of [4, 6, 7, 10, 16]) {
    assert.equal(render([alert], alert, extent, zoom).length, 0);
  }
  assert.equal(bounds, 0);
  const fallback = render([], null, extent, 10);
  assert.equal(fallback.length, 1);
  assert.equal(fallback[0].areaSource, alert);
  assert.equal(polygons.length, 0);
  items.push(tornado);
  render(items, tornado, extent, 9);
  render(items, tornado, extent, 5);
  assert.equal(polygons.length, 0);
  const county = { ...tornado, event: "Tornado Warning", counties: ["GAC121"] };
  items.push(county);
  render(items, county, extent, 8);
  render(items, county, extent, 4);
  assert.equal(polygons.length, 0);
  const hole = [
    [0.1, 0.2],
    [0.2, 0.3],
    [0.1, 0.3],
  ];
  const warning = { ...tornado, event: "Tornado Warning", holes: [[hole]] };
  items.push(warning);
  render(items, warning, extent, 8);
  render(items, warning, extent, 5);
  assert.equal(polygons.length, 2);
  assert.ok(polygons.every((paths) => paths[0][1] === hole));
});
test("trend charts leave gaps for missed polls and never add half of the US gauges", async () => {
  const code = await fs.readFile("src/app.js", "utf8");
  const { trendChart, trendValues } = vm.runInNewContext(
    code.slice(
      code.indexOf("  function trendLines("),
      code.indexOf("  async function loadTrends("),
    ) + ";({trendChart,trendValues})",
    { us: true, t: (p, e) => e, num: String, esc: String },
  );
  const html = trendChart([0, 4, null, 2], "Alerts");
  assert.equal(html.match(/<polyline/g).length, 2);
  assert.match(html, /latest 2 · max 4/);
  assert.doesNotMatch(trendChart([0, 0], "Alerts"), /NaN/);
  assert.equal(trendChart([null, 1], "Alerts"), "");
  assert.deepEqual(
    [
      ...trendValues(
        { usriver: [1, 2, null], usrivermore: [3, null, 4] },
        "river",
      ),
    ],
    [4, null, null],
  );
  assert.equal(trendValues({}, "fire").length, 0);
});
test("Sources loads only the selected country's history and renders its chart", async () => {
  const code = await fs.readFile("src/app.js", "utf8");
  for (const us of [false, true]) {
    const calls = [];
    const node = { dataset: { trend: "fire" } };
    const loadTrends = vm.runInNewContext(
      code.slice(
        code.indexOf("  function trendLines("),
        code.indexOf("  function sources("),
      ) + ";loadTrends",
      {
        us,
        all: () => [node],
        get: async (path) => {
          calls.push(path);
          return { series: { fire: [2, 4], usfire: [7, 9] } };
        },
        power: us ? ["power"] : ["sp"],
        t: (p, e) => e,
        num: String,
        esc: String,
      },
    );
    await loadTrends();
    assert.deepEqual(calls, [us ? "/api/ushistory" : "/api/history"]);
    assert.match(node.innerHTML, us ? /latest 9 · max 9/ : /latest 4 · max 4/);
  }
});
test("transmission registry stays internally consistent and indexes both line ends", async () => {
  const d = JSON.parse(await fs.readFile("src/grid.json", "utf8"));
  assert.match(d.asof, /^20\d\d-\d\d-\d\d$/);
  assert.ok(d.stations.length >= 400 && d.lines.length >= 800);
  for (const [a, b, kv, count, km] of d.lines) {
    assert.ok(d.stations[a] && d.stations[b] && a !== b);
    assert.ok(kv >= 230 && count >= 1 && km >= 0);
  }
  for (const [, state, , lat, lng, kvs] of d.stations) {
    assert.match(state, /^[A-Z]{2}$/);
    assert.ok(lat > -35 && lat < 6 && lng > -75 && lng < -34);
    assert.equal(kvs[0], Math.max(...kvs));
  }
  const code = await fs.readFile("src/app.js", "utf8");
  const { indexGrid, levelOf } = vm.runInNewContext(
    code.slice(
      code.indexOf("  const gridLevels = ["),
      code.indexOf("  async function loadGrid("),
    ) + ";({indexGrid,levelOf})",
    { us: false },
  );
  assert.deepEqual(
    [800, 525, 500, 440, 345, 230].map(levelOf),
    [0, 1, 1, 2, 2, 3],
  );
  indexGrid(d);
  assert.equal(d.links.flat().length, d.lines.length * 2);
  assert.equal(d.order.length, d.stations.length);
  assert.equal((await request("grid.json")).status, 200);
});
test("hotspots match nearby substations and short lines, never old or distant ones", async () => {
  const code = await fs.readFile("src/app.js", "utf8");
  const hotspotsNear = vm.runInNewContext(
    code.slice(
      code.indexOf("  function hotspotsNear("),
      code.indexOf("  const fireColor"),
    ) + ";hotspotsNear",
  );
  const now = 1e12,
    site = (lat, lng) => ["X", "MA", "Y", lat, lng, [230]];
  const short = [0, 1, 230, 1, 60, 0],
    long = [0, 2, 230, 1, 500, 0];
  const d = {
    stations: [site(-5, -45), site(-5, -44.5), site(-9, -45)],
    lines: [short, long],
  };
  const run = (...points) => hotspotsNear(d, [{ points }, {}], now);
  let r = run([-5.01, -45, now - 5, "A"], [-5.012, -45, now - 9, "A"]);
  assert.deepEqual([...r.sites.keys()], [0]);
  assert.equal(r.sites.get(0).count, 2);
  assert.equal(r.sites.get(0).t, now - 5);
  // Halfway along the short line, then along the long one.
  r = run([-5.015, -44.75, now, "A"], [-7, -45, now, "A"]);
  assert.equal(r.sites.size, 0);
  assert.deepEqual([...r.lines.keys()], [short]);
  r = run([-5.03, -44.75, now, "A"], [-5, -45, now - 86400001, "A"]);
  assert.equal(r.sites.size + r.lines.size, 0);
});
test("grid copy never claims that a line is at risk or out of service", async () => {
  const code = await fs.readFile("src/app.js", "utf8");
  assert.doesNotMatch(code, /linha em risco|line at risk|linha desligada\b/i);
  assert.match(code, /Foco detectado por perto/);
  assert.match(code, /Possível foco próximo ao traçado estimado/);
  assert.match(code, /Estimated routes · No live line status/);
  assert.doesNotMatch(code, /t\("Usinas", "Plants"\)/);
});

test("US gauge history uses observed feet, preserves gaps and caches by station", async () => {
  const app = await fs.readFile("src/app.js", "utf8");
  const now = Date.now(), calls = [];
  const sample = (minutes, primary) => ({
    validTime: new Date(now - minutes * 60000).toISOString(), primary,
  });
  const product = { primaryName: "Stage", primaryUnits: "ft", data: [
    sample(-1, 200), sample(0, 3), sample(15, 2), sample(120, 1),
    sample(135, 0), sample(120, 1.5), sample(140, -9999),
    sample(150, null), sample(1441, 4), null,
  ] };
  const ctx = {
    us: true, AbortController, setTimeout, clearTimeout, selected: null,
    t: (_, en) => en, esc: String, num: String, stamp: String,
    fetch: async (url) => {
      calls.push(url);
      return { ok: url.includes("/astf1/"), json: async () => product };
    },
  };
  const { stageSeries, stageChart, loadStage } = vm.runInNewContext(
    app.slice(app.indexOf("function isStageProduct("), app.indexOf("function usRiverInfo(")) +
      ";({stageSeries, stageChart, loadStage})", ctx);
  for (const primaryName of ["Stage", "Pool", "Tide Height"]) {
    assert.deepEqual(Array.from(stageSeries({ ...product, primaryName }, now), p => p[1]), [0, 1.5, 2, 3]);
  }
  assert.equal(stageSeries({ ...product, primaryUnits: "kcfs" }, now).length, 0);
  assert.equal(stageSeries({ ...product, primaryName: "Flow" }, now).length, 0);
  assert.equal(stageSeries(product, now + 90000000).length, 0);
  const a = { k: "river", id: "ASTF1", t: now };
  await loadStage(a);
  await loadStage(a);
  assert.equal((stageChart(a).match(/<polyline/g) || []).length, 2);
  assert.match(stageChart(a), /24h range · 0 – 3 ft/);
  await loadStage({ ...a, id: "../bad" });
  assert.deepEqual(calls, ["https://api.water.noaa.gov/nwps/v1/gauges/astf1/stageflow/observed"]);
  const b = { ...a, id: "OTHER" };
  await loadStage(b);
  assert.match(stageChart(b), /unavailable/);
  ctx.us = false;
  await loadStage({ ...a, id: "BR123" });
  assert.equal(calls.length, 2);
});

async function forecastContext(extra = {}) {
  const app = await fs.readFile("src/app.js", "utf8");
  const ctx = {
    us: true, AbortController, setTimeout, clearTimeout, selected: null,
    t: (_, en) => en, esc: String, num: String, stamp: (time) => "@" + new Date(time).toISOString(),
    $: () => null, detail: () => {}, ...extra,
  };
  return { ctx, app, ...vm.runInNewContext(
    app.slice(app.indexOf("function isStageProduct("), app.indexOf("function usRiverInfo(")) +
      ";({stageForecast, forecastInfo, loadForecast, loadStage, stageChart})", ctx) };
}
const forecastProduct = (now, levels, extra = {}) => ({
  issuedTime: new Date(now - 3600000).toISOString(), primaryName: "Stage", primaryUnits: "ft",
  data: levels.map((primary, i) => ({ validTime: new Date(now + (i + 1) * 3600000).toISOString(), primary })),
  ...extra,
});

test("US river forecast keeps only usable future levels and separates no forecast from failure", async () => {
  const { stageForecast: parse } = await forecastContext();
  const stageForecast = (product, when, since = when) => parse(product, when, since);
  const now = Date.now(), hour = 3600000;
  const at = (hours, primary) => ({ validTime: new Date(now + hours * hour).toISOString(), primary });
  const product = forecastProduct(now, [], { data: [
    at(12, 3), at(6, 2), at(12, 4), at(-6, 90), at(0, 91), at(14 * 24, 92), at(18, -999),
    at(19, -9999), at(20, null), at(21, "5"), null,
  ] });
  const parsed = stageForecast(product, now);
  assert.equal(parsed.state, "forecast");
  assert.equal(parsed.issued, now - hour);
  assert.deepEqual(Array.from(parsed.points, p => [(p[0] - now) / hour, p[1]]), [[6, 2], [12, 4]]);
  const state = (change, when = now) => stageForecast({ ...product, ...change }, when).state;
  for (const primaryName of ["Pool", "Tide Height", "Elevation"]) assert.equal(state({ primaryName }), "forecast");
  assert.equal(state({ primaryName: "Flow" }), "unusable");
  assert.equal(state({ primaryName: "Water Height (MHHW)" }), "unusable");
  assert.equal(state({ primaryUnits: "kcfs" }), "unusable");
  const issued = (ms) => state({ issuedTime: new Date(now + ms).toISOString() });
  assert.equal(issued(600000), "forecast");
  assert.equal(issued(600001), "unusable");
  assert.equal(issued(-30 * hour), "forecast");
  assert.equal(issued(-30 * hour - 1), "unusable");
  assert.equal(state({ issuedTime: "soon" }), "unusable");
  assert.equal(state({ data: [at(6, 2), at(-1, 3)] }), "unusable");
  assert.equal(state({ data: "" }), "unusable");
  assert.equal(state({ data: [], issuedTime: "0001-01-01T00:00:00Z", primaryUnits: "" }), "none");
  assert.equal(stageForecast(null, now).state, "failed");
  // Points after the latest reading count even when passed, but the series must reach past now.
  const since = now - 6 * hour;
  const passed = stageForecast({ ...product, data: [at(-6, 1), at(-5, 2), at(0, 3), at(1, 4)] }, now, since);
  assert.deepEqual(Array.from(passed.points, p => p[1]), [2, 3, 4]);
  assert.equal(stageForecast({ ...product, data: [at(-2, 1), at(0, 2)] }, now, since).state, "unusable");
  assert.equal(stageForecast({ ...product, data: [at(-1, 1), at(1, 2)] }, now, since).state, "forecast");
});

test("US river forecast words each case without promising safety, and expires cached points", async () => {
  const now = Date.now(), hour = 3600000;
  let product;
  const { forecastInfo, loadForecast } = await forecastContext({
    fetch: async () => ({ ok: true, json: async () => product }),
  });
  const when = (hours) => "@" + new Date(now + hours * hour).toISOString();
  let n = 0;
  const show = async (levels, stage, flood, extra) => {
    product = forecastProduct(now, levels, extra);
    const a = { k: "river", id: "GAGE" + n++, stage, flood, t: now };
    assert.match(forecastInfo(a), /NWS forecast.*Loading forecast…/s);
    await loadForecast(a);
    return { a, html: forecastInfo(a) };
  };
  let { html } = await show([5, 9, 7], 4, 8);
  assert.ok(html.includes("Highest forecast level: 9 ft · " + when(2) + "."));
  assert.ok(html.includes("Forecast at or above flood stage by " + when(2) + "."));
  assert.doesNotMatch(html, /peak may come later|safe|all.clear/i);
  assert.match(html, /role="img" aria-label="River level forecast from [^"]*5 – 9 ft\. Flood stage 8 ft"/);
  assert.match(html, /<line [^>]*stroke="#c2410c"\/><polyline [^>]*stroke-dasharray/);
  assert.ok(html.includes("<span>" + when(1) + "</span><span>" + when(3) + "</span>"));
  assert.match(html, /<\/span><\/small><small><svg [^>]*aria-hidden="true"><line [^>]*stroke="#c2410c"[^>]*\/><\/svg> Flood stage 8 ft<\/small><\/div>/);
  assert.doesNotMatch(html, /<text/);
  assert.match(html, /Official NWS forecast issued .*new rain or dam releases/);
  ({ html } = await show([5, 6], 4, 8));
  assert.ok(html.includes("highest at the end of the forecast, so the peak may come later."));
  assert.ok(html.includes("Forecast below flood stage through " + when(2) + "."));
  ({ html } = await show([3, 4], 4, null));
  assert.ok(html.includes("The forecast does not go clearly above the latest reading through " + when(2) + "."));
  assert.doesNotMatch(html, /Highest|peak|flood stage|<line /i);
  ({ html } = await show([9, 7, 8.5, 7, 6], 10, 8));
  assert.ok(html.includes("Forecast below flood stage from " + when(4) + "."));
  ({ html } = await show([7, 9], 8, 8));
  assert.ok(html.includes("Forecast at or above flood stage at its last point (" + when(2) + ")."));
  ({ html } = await show([], 4, 8, { data: [] }));
  assert.match(html, /NOAA has no forecast for this gauge right now\. That does not mean the river will not rise\./);
  assert.doesNotMatch(html, /<svg/);
  ({ html } = await show([5, 6], 4, 8, { primaryUnits: "kcfs" }));
  assert.match(html, /NOAA's forecast for this gauge cannot be shown here\. That does not mean the river will not rise\./);
  // The first crossing counts, and a point exactly at flood stage is at it.
  ({ html } = await show([9, 7, 9, 7], 4, 8));
  assert.ok(html.includes("Forecast at or above flood stage by " + when(1) + "."));
  ({ html } = await show([8, 7], 4, 8));
  assert.ok(html.includes("Forecast at or above flood stage by " + when(1) + "."));
  ({ html } = await show([9, 8], 8.5, 8));
  assert.ok(html.includes("Forecast at or above flood stage at its last point (" + when(2) + ")."));
  ({ html } = await show([8, 7, 6], 9, 8));
  assert.ok(html.includes("Forecast below flood stage from " + when(2) + "."));
  ({ html } = await show([6, 5], 9, 8));
  assert.ok(html.includes("Forecast below flood stage from " + when(1) + "."));
  for (const flood of [100, -100]) {
    ({ html } = await show([5, 6], 4, flood));
    const y = Number(html.match(/<line x1="4" x2="276" y1="([^"]+)"/)[1]);
    assert.ok(y >= 0 && y <= 66, "flood line at " + y);
  }

  // Less than 0.1 ft above the reading may only be NWS rounding. A flood crossing still stands.
  for (const [stage, top, above] of [[3.57, 3.6, false], [3.51, 3.6, false], [3.5, 3.6, true],
    [4, 4.1, true], [3.49, 3.6, true]]) {
    ({ html } = await show([top, 3.4], stage, null));
    assert.equal(html.includes("Highest forecast level: " + top), above, stage + " to " + top);
    assert.equal(html.includes("does not go clearly above"), !above, stage + " to " + top);
  }
  ({ html } = await show([3.6, 3.4], 3.57, 3.6));
  assert.ok(html.includes("does not go clearly above the latest reading through " + when(2)));
  assert.ok(html.includes("Forecast at or above flood stage by " + when(1) + "."));

  const cached = await show([12, 6, 5], 4, 8);
  assert.ok(forecastInfo(cached.a, now + 2.5 * hour).includes("Highest forecast level: 12 ft · " + when(1)));
  assert.match(forecastInfo(cached.a, now + 3 * hour), /cannot be shown here/);
  assert.match(forecastInfo(cached.a, now + 30 * hour), /cannot be shown here/);

  // STYV2: the crest falls between a reading 90 minutes old and now.
  const at = (hours, primary) => ({ validTime: new Date(now + hours * hour).toISOString(), primary });
  product = forecastProduct(now, [], { data: [at(-1, 14.7), at(5, 11.4), at(11, 11)] });
  for (const [id, flood, sentence] of [["STYV2", null, null],
    ["CROSS", 14.5, "Forecast at or above flood stage by " + when(-1) + "."]]) {
    const a = { k: "river", id, stage: 14.08, flood, t: now - 1.5 * hour };
    await loadForecast(a);
    const html = forecastInfo(a);
    assert.ok(html.includes("Highest forecast level: 14.7 ft · " + when(-1) + "."));
    if (sentence) assert.ok(html.includes(sentence));
  }
});

test("US river forecast in Portuguese reads every flood sentence as a forecast", async () => {
  const now = Date.now();
  let product;
  const { forecastInfo, loadForecast } = await forecastContext({
    t: (pt) => pt, fetch: async () => ({ ok: true, json: async () => product }),
  });
  const cases = [
    [[5, 9], 4, /A previsão indica nível na cota de inundação ou acima dela já em @/],
    [[5, 6], 4, /Até @[^,]+, a previsão fica abaixo da cota de inundação\./],
    [[9, 7], 10, /Previsão abaixo da cota de inundação a partir de @/],
    [[9, 10], 8, /Previsão na cota de inundação ou acima dela no último horário \(@/],
    [[3.6, 3.4], 3.57, /Até @[^,]+, a previsão não mostra nível claramente acima da última leitura\./],
  ];
  for (const [i, [levels, stage, sentence]] of cases.entries()) {
    product = forecastProduct(now, levels);
    const a = { k: "river", id: "PTBR" + i, stage, flood: 8, t: now };
    await loadForecast(a);
    assert.match(forecastInfo(a), sentence);
  }
});

test("US river forecast loads on its own, aborts on gauge change and skips Brazil", async () => {
  const now = Date.now(), calls = [], section = { innerHTML: "" };
  let renders = 0, respond;
  const { ctx, app, loadForecast, loadStage, forecastInfo, stageChart } = await forecastContext({
    $: (selector) => selector === "#nwsForecast" ? section : null,
    detail: () => renders++,
    fetch: (url, options) => {
      calls.push([url, options]);
      return respond(url, options);
    },
  });
  const ok = (body) => ({ ok: true, json: async () => body });
  const a = { k: "river", id: "ASTF1", stage: 4, t: now };
  respond = async (url) => url.endsWith("/forecast") ? ok(forecastProduct(now, [5, 6])) : { ok: false };
  ctx.selected = a;
  await Promise.all([loadStage(a), loadForecast(a)]);
  await loadForecast(a);
  assert.deepEqual(calls.map(c => c[0]), [
    "https://api.water.noaa.gov/nwps/v1/gauges/astf1/stageflow/observed",
    "https://api.water.noaa.gov/nwps/v1/gauges/astf1/stageflow/forecast",
  ]);
  assert.equal(calls[1][1].credentials, "omit");
  assert.equal(calls[1][1].referrerPolicy, "no-referrer");
  assert.match(stageChart(a), /unavailable/);
  assert.match(section.innerHTML, /Highest forecast level: 6 ft/);
  assert.equal(renders, 1, "the forecast answer replaces only its own section");

  const b = { ...a, id: "BBBB1" };
  respond = async (url) => {
    if (url.endsWith("/forecast")) throw new Error("offline");
    return ok({ ...forecastProduct(now, []), data: [180, 120, 60].map(m =>
      ({ validTime: new Date(now - m * 60000).toISOString(), primary: m / 60 })) });
  };
  ctx.selected = b;
  await Promise.all([loadStage(b), loadForecast(b)]);
  assert.match(stageChart(b), /24h range/);
  assert.match(forecastInfo(b), /Forecast could not be loaded\. That does not mean the river will not rise\./);
  for (const [id, answer] of [["HTTP1", { ok: false, json: async () => forecastProduct(now, [5, 6]) }],
    ["TEXT1", { ok: true, json: async () => JSON.parse("<html>") }]]) {
    respond = async () => answer;
    await loadForecast({ ...a, id });
    assert.match(forecastInfo({ ...a, id }), /Forecast could not be loaded/);
  }

  respond = (url, { signal }) => new Promise((resolve, reject) =>
    signal.addEventListener("abort", () => reject(new Error("aborted"))));
  const first = loadForecast({ ...a, id: "CCCC1" });
  const signal = calls.at(-1)[1].signal;
  let answer;
  respond = () => new Promise((resolve) => answer = resolve);
  const second = loadForecast({ ...a, id: "DDDD1" });
  assert.equal(signal.aborted, true, "the newer gauge aborts the older request at once");
  answer(ok({ data: [] }));
  await Promise.all([first, second]);
  assert.match(forecastInfo({ ...a, id: "CCCC1" }), /Loading forecast…/);

  section.innerHTML = "untouched";
  respond = async () => ok({ data: [] });
  for (const selected of [{ ...a, id: "OTHER" }, { k: "city", id: "EEEE1" }, null]) {
    ctx.selected = selected;
    await loadForecast({ ...a, id: "EEEE" + calls.length });
  }
  assert.equal(section.innerHTML, "untouched");

  const count = calls.length;
  await loadForecast({ ...a, id: "../bad" });
  ctx.us = false;
  await loadForecast({ ...a, id: "BR123" });
  assert.equal(calls.length, count);
  assert.equal(app.match(/loadStage\(selected\);\s+loadForecast\(selected\);/g).length, 1);
  assert.equal(app.match(/loadStage\(a\);\s+loadForecast\(a\);/g).length, 1);
});

test("US river forecast keeps a usable answer through failed refreshes and holds each for its time", async () => {
  const start = Date.now(), minute = 60000;
  let clock = start, calls = 0, respond;
  class Clock extends Date { static now() { return clock; } }
  const { loadForecast, forecastInfo } = await forecastContext({
    Date: Clock, fetch: () => (calls++, respond()),
  });
  const ok = (body) => async () => ({ ok: true, json: async () => body });
  const down = async () => { throw new Error("offline"); };
  const usable = (levels) => ok(forecastProduct(start, levels));
  const a = { k: "river", id: "KEEP1", stage: 4, t: start };
  const show = () => forecastInfo(a, clock);
  // Fetches after `hold` has passed, and not a millisecond before.
  const after = async (hold, answer) => {
    const count = calls;
    respond = answer;
    clock += hold - 1;
    await loadForecast(a);
    assert.equal(calls, count, "held for " + hold);
    clock += 1;
    await loadForecast(a);
    assert.equal(calls, count + 1, "asked again after " + hold);
  };
  respond = usable([5, 6, 6, 6, 6, 6, 6, 6]);
  await loadForecast(a);
  await after(5 * minute, down);
  assert.match(show(), /Highest forecast level: 6 ft/);
  await after(minute, ok({ data: "broken" }));
  assert.match(show(), /Highest forecast level: 6 ft/);
  await after(minute, usable([5, 7, 7, 7, 7, 7, 7, 7]));
  assert.match(show(), /Highest forecast level: 7 ft/);
  await after(5 * minute, ok({ data: [] }));
  assert.match(show(), /NOAA has no forecast/);
  await after(5 * minute, down);
  assert.match(show(), /could not be loaded/);
  await after(minute, ok({ data: "broken" }));
  assert.match(show(), /cannot be shown here/);
  await after(minute, usable([5, 6]));
  assert.match(show(), /Highest forecast level: 6 ft/);

  // An expired answer being refreshed reads as loading.
  clock += 5 * minute;
  let answer;
  respond = () => new Promise((resolve) => answer = resolve);
  const pending = loadForecast(a);
  assert.match(show(), /Loading forecast…/);
  answer({ ok: false });
  await pending;

  // Once the kept forecast has run out, the failure shows.
  clock = start + 3 * 3600000;
  respond = down;
  await loadForecast(a);
  assert.match(show(), /could not be loaded/);
});

test("US gauge history and forecast both accept tailwater and forebay elevation", async () => {
  const { stageForecast } = await forecastContext();
  const app = await fs.readFile("src/app.js", "utf8");
  const stageSeries = vm.runInNewContext(app.slice(app.indexOf("function isStageProduct("),
    app.indexOf("// An empty data array", app.indexOf("function stageSeries("))) + ";stageSeries");
  const now = Date.now();
  for (const primaryName of ["Tailwater", "Forebay Elevation"]) {
    const product = forecastProduct(now, [5, 6], { primaryName });
    assert.equal(stageForecast(product, now, now).state, "forecast", primaryName);
    assert.equal(stageSeries(product, now + 7200000).length, 2, primaryName);
  }
  const datum = forecastProduct(now, [5, 6], { primaryName: "Water Height (MHHW)" });
  assert.equal(stageSeries(datum, now + 7200000).length, 0);
});

test("US transmission archive serves decodable routes connected at both ends", async () => {
  const response = await request("grid-us.json");
  assert.equal(response.status, 200);
  const grid = await response.json();
  const app = await fs.readFile("src/app.js", "utf8");
  const decode = vm.runInNewContext(app.slice(app.indexOf("function decodeLine("),
    app.indexOf("const geometry = {}")) + ";decodeLine");
  assert.match(grid.asof, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(grid.lines.length > 5000 && grid.stations.length > 3000);
  assert.ok(grid.lines.some(l => /GEORGIA POWER/i.test(l[7])));
  for (const [a,b,kv,count,km,dc,path,owner] of grid.lines) {
    assert.ok(a !== b && kv >= 230 && km > 0 && count === 1);
    assert.ok([0,1].includes(dc) && typeof owner === "string");
    const route = decode(path, 10000);
    assert.ok(route.length >= 2);
    for (const [id, point] of [[a,route[0]], [b,route.at(-1)]]) {
      const station = grid.stations[id];
      assert.ok(station[5].includes(kv));
      assert.ok(Math.abs(station[3]-point[0]) < 0.0001 && Math.abs(station[4]-point[1]) < 0.0001);
    }
  }
});

test("US wildfire origins compare against bends and exclude old and future points", async () => {
  const app = await fs.readFile("src/app.js", "utf8");
  const near = vm.runInNewContext(app.slice(app.indexOf("function originsNear("),
    app.indexOf("const fireColor", app.indexOf("function originsNear("))) + ";originsNear");
  const line = { route: [[36,-84],[37,-83],[36,-82]], bounds: {
    getNorth: () => 37, getSouth: () => 36, getWest: () => -84, getEast: () => -82,
  }};
  const now = Date.now();
  const hits = near({ stations: [["a","TN","",36,-84]], lines: [line] }, [
    { lat: 37, lng: -83, t: now }, { lat: 36, lng: -83, t: now },
    { lat: 36, lng: -84, t: now-86400001 }, { lat: 36, lng: -84, t: now+1 },
  ], now);
  assert.equal(hits.lines.get(line).count, 1);
  assert.equal(hits.sites.size, 0);
});

test("the archive preserves unknown statuses around Denver and Salt Lake City", async () => {
  const d = await (await request("grid-us.json")).json();
  for (const [lat, lng, kv] of [[39.74, -104.99, 230], [40.76, -111.89, 345]]) {
    assert.ok(d.lines.some(([a,b,v,,,,,,unknown]) => v === kv && unknown === 1 &&
      [a,b].some(i => Math.abs(d.stations[i][3]-lat) < 0.4 && Math.abs(d.stations[i][4]-lng) < 0.45)));
  }
});

test("regional overlays are country-specific, deduplicable and limited to 69–229 kV", async () => {
  const app = await fs.readFile("src/app.js", "utf8");
  const { regionCells, regionalLevel } = vm.runInNewContext(
    app.slice(app.indexOf("const regionalLevel ="), app.indexOf("function drawRegional(")) +
      ";({regionCells,regionalLevel})");
  assert.deepEqual([69, 88, 100, 115, 138, 161, 220].map(regionalLevel), [5,5,4,4,4,4,4]);
  for (const country of ["us", "br"]) {
    const prefix = "regional-" + country;
    const manifest = await (await request(prefix + ".json")).json();
    const seen = new Map(), levels = new Map();
    for (const cell of manifest) {
      const file = await request(prefix + "-" + cell + ".json");
      assert.equal(file.status, 200);
      for (const [id, kv, unknown, route] of await file.json()) {
        assert.ok(kv >= 69 && kv < 230 && [0,1].includes(unknown));
        if (country === "br") assert.equal(unknown, 1);
        assert.ok(route.length >= 4);
        if (seen.has(id)) assert.equal(seen.get(id), route);
        if (!levels.get(id)?.includes(kv)) levels.set(id, [...(levels.get(id) || []), kv]);
        seen.set(id, route);
      }
    }
    assert.ok(seen.size > 10000);
    if (country === "br") {
      const cells = regionCells(manifest, { getWest: () => -58.6, getEast: () => -58.2,
        getSouth: () => -3.2, getNorth: () => -3.0 });
      assert.deepEqual(Array.from(cells), ["-1_-10"]);
      const data = await (await request(prefix + "-" + cells[0] + ".json")).json();
      assert.ok(data.some(r => r[1] === 138));
      // The cable along the Rio Negro bridge joins Manaus to Iranduba and Manacapuru.
      assert.deepEqual(levels.get(622844409), [69]);
      assert.equal([...levels.values()].filter((kv) => kv.join() === "138,69").length, 42);
      assert.ok([...levels.values()].every((kv) => kv.length === 1 || kv.join() === "138,69"));
    }
  }
});
const riskModule = async (extra = {}) => {
  const env = {
    window: {},
    URLSearchParams,
    Intl,
    Date,
    ...extra,
  };
  vm.runInNewContext(await fs.readFile("src/risk.js", "utf8"), env);
  return env.window.geowatchRisk;
};
const plain = (value) => JSON.parse(JSON.stringify(value));
const sector = (properties = {}, geometry) => ({
  type: "Feature",
  geometry: geometry || {
    type: "Polygon",
    coordinates: [
      [
        [-42.53, -22.28],
        [-42.52, -22.28],
        [-42.52, -22.27],
        [-42.53, -22.28],
      ],
    ],
  },
  properties: {
    objectid: 1,
    uf: "RJ",
    municipio: "NOVA FRIBURGO (RJ)",
    data_setor: "2018-05-10",
    tipolo_g1: "Deslizamento",
    tipolo_g2: " ",
    tipolo_g3: null,
    grau_risco: "Muito alto",
    ...properties,
  },
});
test("risk sectors are requested by whole one-degree cells in Brazil and leave out addresses and people", async () => {
  const { address, cells, wait: pause } = await riskModule();
  assert.deepEqual(plain(cells([-23.4, -43.2, -22.6, -42.1])), [
    "-24_-44",
    "-24_-43",
    "-23_-44",
    "-23_-43",
  ]);
  assert.deepEqual(plain(cells([40, -100, 41, -99])), []);
  const url = new URL(address("-23_-43"));
  assert.equal(url.hostname, "geoportal.sgb.gov.br");
  assert.equal(url.searchParams.get("geometry"), "-43,-23,-42,-22");
  const requested = url.searchParams.get("outFields").split(",");
  for (const field of [
    "local",
    "descricao",
    "obs_ocup",
    "num_pess",
    "num_domi",
    "num_edif",
  ])
    assert(!requested.includes(field), field);
  assert.deepEqual([1, 2, 3, 4, 5, 9].map((n) => pause(n) / 60000), [
    1, 2, 4, 8, 15, 15,
  ]);
});
test("risk sectors keep their own date and mark unreadable or cut answers as incomplete", async () => {
  const { parse } = await riskModule(),
    now = Date.parse("2026-12-24T12:00:00Z"),
    good = parse({ features: [sector()] }, now);
  assert.equal(good.partial, false);
  assert.deepEqual(plain(good.rows[0]), {
    id: 1,
    rings: [
      [
        [-22.28, -42.53],
        [-22.28, -42.52],
        [-22.27, -42.52],
        [-22.28, -42.53],
      ],
    ],
    grade: "Muito alto",
    kinds: ["Deslizamento"],
    city: "NOVA FRIBURGO",
    uf: "RJ",
    time: Date.parse("2018-05-10T12:00:00Z"),
    source: "SGB",
  });
  for (const data_setor of [null, "", "2018", "2018-13-40", "2031-01-01"])
    assert.equal(
      parse({ features: [sector({ data_setor })] }, now).rows[0].time,
      null,
    );
  for (const bad of [
    sector({ grau_risco: "Desconhecido" }),
    sector({ objectid: null }),
    { ...sector(), geometry: null },
    sector({}, { type: "Polygon", coordinates: [[[0, 0], [1, 1]]] }),
    sector({}, {
      type: "Polygon",
      coordinates: [[[0, 0], [1, null], [1, 1], [0, 0]]],
    }),
  ]) {
    const read = parse({ features: [sector(), bad] }, now);
    assert.equal(read.rows.length, 1);
    assert.equal(read.partial, true);
  }
  assert.equal(
    parse({ features: [sector()], exceededTransferLimit: true }, now).partial,
    true,
  );
  assert.deepEqual(plain(parse({ features: [] }, now)), {
    rows: [],
    partial: false,
  });
  for (const body of [null, {}, { error: { code: 500 } }])
    assert.throws(() => parse(body, now));
});
test("risk labels separate no sectors, still loading and an unavailable source in both languages", async () => {
  const { describe, label, parse, processes } = await riskModule(),
    en = (_, e) => e,
    pt = (p) => p,
    state = { near: true, total: 0 };
  assert.equal(label({ near: false }, en, String), "zoom in to see sectors");
  assert.equal(label(state, en, String), "no sectors mapped here");
  assert.equal(label({ ...state, pending: true }, en, String), "loading…");
  assert.equal(label({ ...state, failed: true }, en, String), "unavailable");
  assert.equal(label({ ...state, failed: true }, pt, String), "indisponível");
  assert.equal(
    label({ ...state, total: 12, failed: true }, en, String),
    "12 sectors in view · incomplete",
  );
  assert.equal(
    label({ ...state, total: 1 }, pt, String),
    "1 setor nesta vista",
  );
  assert.equal(
    label({ ...state, partial: true }, en, String),
    "no sectors mapped here · incomplete",
  );
  const row = parse({
    features: [sector({ tipolo_g2: "Erosão", tipolo_g3: "Deslizamento" })],
  }).rows[0];
  assert.deepEqual(plain(describe(row, en, () => "Nova Friburgo")), [
    "Landslide, Erosion · Very high risk",
    "Nova Friburgo, RJ · surveyed May 2018 · SGB",
  ]);
  assert.match(
    describe(row, pt, () => "Nova Friburgo").join(" "),
    /^Deslizamento, Erosão · risco muito alto Nova Friburgo, RJ · levantado em mai\. de 2018 · SGB$/,
  );
  assert.match(describe({ ...row, time: null }, en, String)[1], /no survey date · SGB$/);
  assert.equal(Object.keys(processes).length, 16);
});
test("bundled risk areas fill São Paulo and the municipalities without SGB sectors", async () => {
  const { address, describe, nearby, processes, unpack } = await riskModule(),
    en = (_, e) => e,
    now = Date.parse("2026-12-24T12:00:00Z"),
    [city, others] = await Promise.all(
      ["sp", "ibge"].map(async (name) =>
        (await request("risk-" + name + ".json")).json(),
      ),
    );
  assert.deepEqual(plain(nearby([-23.55, -46.7, -23.5, -46.6])), [
    "/risk-sp.json",
    "/risk-ibge.json",
    "landslide",
    "flood",
    "bank",
    "erosion",
  ]);
  assert.deepEqual(plain(nearby([-20, -44, -19.8, -43.8])), ["/risk-ibge.json", "contagem"]);
  assert.deepEqual(plain(nearby([-8.1, -34.9, -8, -34.8])), [
    "/risk-ibge.json",
    "recife",
  ]);
  assert.deepEqual(plain(nearby([40, -100, 41, -99])), []);
  assert.equal(address("/risk-sp.json"), "/risk-sp.json");
  const sectors = unpack(city, now).rows,
    areas = unpack(others, now).rows,
    names = new Set(areas.map((row) => row.city));
  assert(sectors.length > 2000 && areas.length > 1500);
  assert.equal(new Set([...sectors, ...areas].map((row) => row.id)).size, sectors.length + areas.length);
  for (const name of ["Rio de Janeiro", "Belo Horizonte", "Recife", "Salvador", "Petrópolis"])
    assert(names.has(name), name);
  assert(!names.has("São Paulo") && !names.has("Joinville"));
  for (const row of sectors) {
    assert(["Baixo", "Médio", "Alto", "Muito alto"].includes(row.grade));
    assert(row.time > Date.parse("2021-01-01") && row.kinds.length);
    for (const kind of row.kinds) assert(processes[kind], kind);
  }
  for (const { rings } of [...sectors, ...areas])
    for (const ring of rings) {
      assert(ring.length > 3);
      assert.deepEqual(plain(ring[0]), plain(ring.at(-1)));
      assert(ring.every(([y, x]) => y > -34 && y < 6 && x > -74 && x < -33));
    }
  const row = areas.find((row) => row.city === "Recife");
  assert.equal(row.time, null);
  assert.deepEqual(plain(describe(row, en, String)), [
    "Blocks with a mapped risk area · grade not stated",
    "Recife, PE · 2018 map · IBGE/Cemaden",
  ]);
});
test("live city and state sources ask only for the fields they show and keep their own grades and dates", async () => {
  const { address, describe, gather, local, nearby, rank } = await riskModule(),
    en = (_, e) => e,
    now = Date.parse("2026-12-24T12:00:00Z"),
    { geometry } = sector(),
    read = (name, ...properties) =>
      gather(name, { features: properties.map((p) => ({ geometry, properties: p })) }, now);
  assert.equal(Object.keys(local).length, 24);
  const layers = {
    services: ["geológico_9_2026", "geológico_12_2026", "geológico_1_2027", "Hidrológico_12_2026", "Hidrológico_2_2027"].map(
      (tail) => ({ name: "SISURB_dcivil/Defesa_Civil_Risco_" + tail }),
    ),
  };
  assert(local.juizSlopes.find(layers).includes(encodeURI("Risco_geológico_1_2027") + "/MapServer/0/query?"));
  assert(local.juizFloods.find(layers).includes(encodeURI("Risco_Hidrológico_2_2027") + "/MapServer/0/query?"));
  assert.throws(() => local.juizSlopes.find({ services: [] }));
  assert.throws(() => local.juizSlopes.find({ error: { code: 500 } }));
  for (const name of Object.keys(local)) {
    const { folder, find } = local[name],
      { host, protocol, searchParams } = new URL(folder ? find(layers) : address(name));
    if (folder) assert(folder.startsWith("https://"));
    assert.equal(protocol, "https:");
    const names = searchParams.get("outFields") || searchParams.get("propertyName");
    assert(names && !names.includes("*"), host);
    assert.doesNotMatch(names, /keyword|equipe|tec\d|mapeado|endere|local|creator|editor|morad/i);
    const [s, w, n, e] = local[name].box;
    assert(s < n && w < e);
    assert(nearby([s, w, n, e]).includes(name));
  }
  assert.deepEqual(
    ["R1", "R2 ", "Risco Alto (R3)", "r4", "Muito Alto", "Setor de Monitoramento (SM)", "R0", "", null].map(rank),
    ["Baixo", "Médio", "Alto", "Muito alto", "Muito alto", "Monitoramento", undefined, undefined, undefined],
  );
  const visit = read("visits", { FID: 1, Município: "São Gonçalo", Risco_Clas: "R4", Processo: "Deslizamento e Queda", ANO: "2022" }).rows[0];
  assert.deepEqual(plain(describe(visit, en, String)), [
    "Landslide, Rockfall · Very high risk",
    "São Gonçalo, RJ · surveyed 2022 · DRM-RJ (site visit)",
  ]);
  const watched = read("petropolis", { FID: 1, grau_risco: "Monitoramento", processo: "Não se aplica", data_inici: "2024/04/04 00:00:00.000" }).rows[0];
  assert.deepEqual(plain(describe(watched, en, String)), [
    "Type not reported · monitoring sector",
    "Petrópolis, RJ · surveyed Apr 2024 · DRM-RJ",
  ]);
  const flood = read("flood", { Municipio: "UBATUBA", Risco: "Baixo", Ano: "2006 " }).rows[0];
  assert.deepEqual(plain(describe(flood, en, String)), [
    "Flooding · Low risk",
    "UBATUBA, SP · surveyed 2006 · IG-SP",
  ]);
  assert.match(describe(read("recife", { risco: "R3" }).rows[0], en, String)[1], /no survey date · Defesa Civil Recife$/);
  assert.match(describe(read("salvador", { grau_de_risco: "Alto", ano_de_mapeamento: 2031 }).rows[0], en, String)[1], /no survey date/);
  const lost = read("stateSlopes", { MUNICIPIO: "Gua\ufffdu\ufffd", GRAU_RISCO: "M\ufffddio", TIPOL: "Solapamento e inunda\ufffd\ufffdo", DATA_1: "2013" }).rows[0];
  assert.deepEqual(plain(describe(lost, en, String)), [
    "Flooding, Riverbank erosion · Medium risk",
    "Guaçuí, ES · surveyed 2013 · Defesa Civil ES",
  ]);
  const twice = read("juizSlopes", { RISCO: "R4", PROCESSO: "Queda de Blocos", ORIGEM_MAP: "SSPDC (2016), CPRM (2017), PMRR (2007)" }).rows[0];
  assert.deepEqual(plain(describe(twice, en, String)), [
    "Rockfall · Very high risk",
    "Juiz de Fora, MG · surveyed 2017 · Defesa Civil Juiz de Fora",
  ]);
  const mixed = read("recife", { risco: "R3" }, { risco: "?" });
  assert.equal(mixed.rows.length, 1);
  assert.equal(mixed.partial, true);
  assert.throws(() => gather("recife", { error: { code: 400 } }));
});
test("a failed risk request is unavailable, waits before a retry and never reads as no sectors", async () => {
  const timers = [],
    calls = [],
    handlers = {},
    lines = Array.from({ length: 6 }, () => ({ textContent: "", innerHTML: "" })),
    node = { style: {}, children: lines, isConnected: true, remove() {} },
    group = { addTo: () => group, clearLayers() {}, remove() {} },
    shape = {
      bindTooltip: () => shape,
      on: (_, run) => {
        tap = run;
        return shape;
      },
      addTo: () => shape,
      bringToBack: () => shape,
    };
  let clock = 1.8e12,
    zoom = 12,
    tap,
    answer = async () => ({ ok: false, status: 503 });
  class Clock extends Date {
    static now() {
      return clock;
    }
  }
  const start = await riskModule({
    Date: Clock,
    AbortController,
    AbortSignal,
    ResizeObserver: class {
      disconnect() {}
    },
    clearTimeout() {},
    setTimeout: (run, ms) => timers.push([run, ms]),
    fetch: (url, options) =>
      url.startsWith("/")
        ? Promise.resolve({ ok: true, json: async () => ({ rows: [] }) })
        : !url.includes("geoportal.sgb")
        ? Promise.resolve({ ok: true, json: async () => ({ features: [] }) })
        : (calls.push([url, options]), answer()),
    document: {
      hidden: false,
      createElement: () => node,
      querySelector: (id) => (id === "#mapTools" ? { before() {} } : null),
      addEventListener() {},
      removeEventListener() {},
    },
    L: {
      layerGroup: () => group,
      polygon: () => shape,
      circleMarker: () => shape,
      latLngBounds: () => ({
        getNorthWest: () => 0,
        getSouthEast: () => 1,
        getCenter: () => 0,
      }),
    },
  });
  const overlay = start(
    {
      on: (name, run) => (handlers[name] = run),
      off() {},
      getZoom: () => zoom,
      latLngToContainerPoint: (n) => ({ x: n * 20, y: n * 20 }),
      getBounds: () => ({
        getSouth: () => -22.4,
        getNorth: () => -22.2,
        getWest: () => -42.6,
        getEast: () => -42.4,
        intersects: () => true,
      }),
    },
    { t: (_, e) => e, esc: String, nice: String, num: String },
  );
  const settle = () => new Promise((done) => setImmediate(done));
  assert.equal(lines[1].textContent, "loading…");
  await settle();
  assert.equal(lines[1].textContent, "unavailable");
  assert.equal(calls.length, 1);
  assert.equal(calls[0][1].credentials, "omit");
  assert.equal(calls[0][1].referrerPolicy, "no-referrer");
  handlers.moveend();
  assert.equal(calls.length, 1);
  assert.equal(timers.at(-1)[1], 60000);
  answer = async () => ({ ok: true, json: async () => ({ features: [sector()] }) });
  clock += 60000;
  timers.at(-1)[0]();
  await settle();
  assert.equal(calls.length, 2);
  assert.equal(lines[1].textContent, "1 sector in view");
  assert.equal(lines[2].textContent, "");
  tap();
  assert.equal(
    lines[2].textContent,
    "Landslide · Very high risk · NOVA FRIBURGO, RJ · surveyed May 2018 · SGB",
  );
  handlers.moveend();
  assert.equal(calls.length, 2);
  zoom = 8;
  handlers.moveend();
  assert.equal(lines[1].textContent, "zoom in to see sectors");
  assert.equal(lines[2].textContent, "");
  assert.equal(calls.length, 2);
  overlay.remove();
  assert.equal(calls[1][1].signal.aborted, true);
});
test("risk areas load on request, in Brazil only, and never feed alerts", async () => {
  const app = await fs.readFile("src/app.js", "utf8"),
    html = await fs.readFile("src/index.html", "utf8");
  assert(!html.includes("risk.js"));
  assert.equal(app.match(/\/risk\.js/g).length, 1);
  assert.match(app, /if \(!us\)\s+\$\("#modes"\)\.insertAdjacentHTML\(\s+"beforeend",\s+'<button data-mode="risk"/);
  assert.match(app, /risk:\s*toggleRisk\b/);
  assert.match(app, /overlays\[m\]\(\)\.then\(viewURL\)/);
  assert.equal(
    (await request("risk.js")).headers.get("content-type"),
    "application/javascript; charset=UTF-8",
  );
  for (const file of ["src/feeds.mjs", "cloudflare/notify.mjs", "cloudflare/poll.mjs"])
    assert(!(await fs.readFile(file, "utf8")).includes("gestaoterritorial"));
  const page = {},
    shown = [],
    started = [],
    host = {
      window: {},
      map: {},
      esc: {},
      nice: {},
      num: {},
      t: (_, e) => e,
      $: (id) => (page[id] ||= { close: () => (page.closed = true) }),
      dialog: (...parts) => shown.push(parts),
      top() {},
    };
  const toggle = vm.runInNewContext(
    app.slice(
      app.indexOf("let riskAttempt"),
      app.indexOf("const overlay = L.layerGroup()"),
    ) + "; toggleRisk",
    host,
  );
  await toggle();
  assert.equal(shown[0][0], "Risk areas unavailable");
  host.window.geowatchRisk = (...given) => {
    started.push(given);
    return { remove: () => void (page.removed = true) };
  };
  page["#retryRisk"].onclick();
  assert.equal(page.closed, true);
  assert.equal(started.length, 1);
  await toggle();
  assert.equal(page.removed, true);
});

const inmetModule = async (extra = {}) => {
  const env = { window: {}, Date, ...extra };
  vm.runInNewContext(await fs.readFile("src/inmet.js", "utf8"), env);
  return env.window.geowatchInmet;
};
const copied = (value) => JSON.parse(JSON.stringify(value));
const warning = (extra = {}) => ({
  id: "56826",
  id_aviso: "28966",
  id_sequencia: "1",
  inicio: "2026-12-23 12:25",
  fim: "2026-12-28 18:00",
  descricao: "Onda de Calor",
  severidade: "Grande Perigo",
  encerrado: false,
  estados: "Bahia,Goiás",
  riscos: ["Risco à saúde."],
  instrucoes: ["Contate a Defesa Civil (telefone: 199)."],
  poligono: JSON.stringify({
    type: "Polygon",
    coordinates: [
      [[-50, -20], [-40, -20], [-40, -10], [-50, -10], [-50, -20]],
      [[-46, -16], [-44, -16], [-44, -14], [-46, -14], [-46, -16]],
    ],
  }),
  ...extra,
});
test("INMET warnings keep the newest version, Brasília time and the holes of an area", async () => {
  const { covers, parse, phase } = await inmetModule(),
    storm = { id: "2", id_aviso: "2", descricao: "Tempestade", severidade: "Perigo" };
  const { rows, partial } = parse({
    hoje: [warning(storm), warning({ id: "old" }), warning({ id_aviso: "3", encerrado: true })],
    futuro: [warning({ id_sequencia: "3", id: "new" }), warning({ id_sequencia: "2", id: "middle" })],
  });
  assert.equal(partial, false);
  assert.deepEqual(copied(rows.map((row) => row.id)), ["new", "2"]);
  const [row] = rows;
  assert.equal(new Date(row.start).toISOString(), "2026-12-23T15:25:00.000Z");
  assert.equal(phase(row, row.start - 86400001), "");
  assert.equal(phase(row, row.start - 1), "soon");
  assert.equal(phase(row, row.start), "now");
  assert.equal(phase(row, row.end), "");
  assert.equal(covers(row, -12, -42), true);
  assert.equal(covers(row, -15, -45), false);
  assert.equal(covers(row, -25, -45), false);
});
test("an unreadable INMET warning reads as incomplete and never as a quiet day", async () => {
  const { label, parse } = await inmetModule(),
    en = (_, e) => e,
    pt = (p) => p,
    now = Date.parse("2026-12-24T12:00:00Z");
  for (const bad of [
    { severidade: "Outro" },
    { inicio: "amanhã" },
    { fim: "2026-12-20 10:00" },
    { poligono: "{" },
    { poligono: JSON.stringify({ type: "Point", coordinates: [1, 2] }) },
    { poligono: JSON.stringify({ type: "Polygon", coordinates: [] }) },
  ]) {
    const data = parse({ hoje: [warning(bad)], futuro: [] });
    assert.deepEqual(copied(data), { rows: [], partial: true });
    assert.match(label({ now, time: now, ...data }, en), /incomplete/);
  }
  assert.throws(() => parse({ error: "x" }));
  assert.throws(() => parse({ hoje: [] }));
  const none = { rows: [], partial: false };
  assert.equal(label({ now, time: 0, ...none }, en), "loading…");
  assert.equal(label({ now, time: 0, failed: true, ...none }, pt), "indisponível");
  assert.equal(label({ now, time: now, ...none }, en), "no warning in force");
  const later = warning({ id_aviso: "9", inicio: "2026-12-25 00:00" }),
    data = parse({ hoje: [warning()], futuro: [later] });
  assert.equal(label({ now, time: now, ...data }, pt), "1 em vigor · +1 nas próximas 24 h");
  assert.equal(
    label({ now, time: now - 46 * 60000, ...data }, en),
    "1 in force · +1 in the next 24 h · delayed",
  );
});
test("INMET warnings keep the official words in Portuguese and are served to the browser", async () => {
  const { describe, events, parse } = await inmetModule(),
    now = Date.parse("2026-12-24T12:00:00Z"),
    [row] = parse({ hoje: [warning()], futuro: [] }).rows,
    stamp = () => "28 Dec";
  assert.equal(describe(row, now, (p) => p, stamp), "Onda de Calor · Grande Perigo · até 28 Dec");
  assert.equal(describe(row, now, (_, e) => e, stamp), "Heat wave · Great danger · until 28 Dec");
  assert.equal(events["Baixa Umidade"], "Low humidity");
  assert.equal(
    (await request("inmet.js")).headers.get("content-type"),
    "application/javascript; charset=UTF-8",
  );
  const code = await fs.readFile("src/inmet.js", "utf8");
  assert.match(code, /credentials: "omit"/);
  assert.match(code, /referrerPolicy: "no-referrer"/);
});
// Expected values here were worked out by hand from docs/rain-warnings.csv.
const beforeAfter = { pt: "br/weather-warnings/before-or-after", en: "weather-warnings/before-or-after" };
const beforeAfterPage = async (lang) => {
  const response = await request(beforeAfter[lang]);
  assert.equal(response.status, 200);
  const html = await response.text();
  const rows = Object.fromEntries(
    [...html.matchAll(/<details id="(r\d\d)">([\s\S]*?)<\/details>/g)].map(([, id, row]) => [id, row]),
  );
  return { html, rows };
};
const words = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const answers = (row) =>
  ["any", "orange_or_red", "red"].map((level) => row.match(new RegExp(`<span class="${level}">([^<]*)</span>`))[1]);
test("the rain warning page puts a warning before, over or after the hours of a disaster as the clock does", async () => {
  const { rows } = await beforeAfterPage("en"),
    { rows: pt } = await beforeAfterPage("pt");
  // Petrópolis: between 17:00 and 20:00 on 15 February 2022. Yellow was sent at 10:25 and orange at 10:19 the next day.
  assert.deepEqual(answers(rows.r01), ["6.6 to 9.6 h before", "Sent after", "None in force"]);
  assert.deepEqual(answers(pt.r01), ["6,6 a 9,6 h antes", "Enviado depois", "Nenhum em vigor"]);
  // The line of time has 84 hours, from 48 before the earliest hour of the disaster to 36 after it.
  assert.match(rows.r01, /<i class="range" style="left:57.14%;width:3.57%">/);
  assert.match(rows.r01, /<i class="yellow" style="left:49.35%;width:28.04%">/);
  assert.match(rows.r01, /<b class="yellow" style="left:49.31%">/);
  assert.match(rows.r01, /<b class="orange" style="left:77.76%">/);
  // Mimoso do Sul: from 18:00 on 22 March 2024 to 06:00. Red was sent at 09:43 on 20 March, off the line, for hours that start 18 before.
  assert.deepEqual(answers(rows.r07), ["56.3 to 68.3 h before", "56.3 to 68.3 h before", "56.3 to 68.3 h before"]);
  assert.match(rows.r07, /<i class="red" style="left:35.71%;width:40%">/);
  assert.equal([...rows.r07.matchAll(/<b class="red"/g)].length, 1);
  for (const row of Object.values(rows))
    for (const [, left, width] of row.matchAll(/left:([-\d.]+)%;width:([-\d.]+)%/g))
      assert.ok(+left >= 0 && +width > 0 && +left + +width <= 100.01, row.slice(0, 200));
});
test("a rain disaster without a known hour is never shown as before or after a warning", async () => {
  for (const [lang, unknown] of [["en", "Hour not known"], ["pt", "Hora desconhecida"]]) {
    const { html, rows } = await beforeAfterPage(lang);
    assert.equal(Object.keys(rows).length, 34);
    const quiet = Object.entries(rows).filter(([, row]) => answers(row).includes(unknown));
    // Seven river floods, three slides and floods without an accepted hour, and two seasonal floods.
    assert.deepEqual(
      quiet.map(([id]) => id).sort(),
      ["r05", "r08", "r10", "r11", "r15", "r19", "r23", "r24", "r30", "r31", "r33", "r34"],
    );
    for (const [id, row] of quiet) {
      assert.deepEqual(answers(row), [unknown, unknown, unknown], id);
      assert.match(row, /<i class="day" style="left:57.14%;width:28.57%">/, id);
      assert.doesNotMatch(row, /class="range"/, id);
    }
    const [first] = html.matchAll(/<section class="group"[\s\S]*?<\/section>/g);
    assert.equal([...first[0].matchAll(/<details/g)].length, 21);
  }
});
test("the counts of rain warnings stand beside those of ordinary days", async () => {
  const { html } = await beforeAfterPage("en"),
    levels = Object.fromEntries(
      [...html.matchAll(/<label for="(any|orange_or_red|red)">([\s\S]*?)<\/label>/g)].map(([, id, text]) => [id, words(text)]),
    );
  assert.match(levels.any, /21 of 21 .*52% /);
  assert.match(levels.orange_or_red, /15 of 21 .*20% /);
  assert.match(levels.red, /13 of 21 .*1\.4% /);
  // Only the largest disaster of each of the 15 spells of rain, and the 95% intervals.
  const table = words(html.match(/<table id="counts">[\s\S]*?<\/table>/)[0]);
  assert.match(table, /21 of 21 85 to 100% 15 of 15 80 to 100% 52%/);
  assert.match(table, /15 of 21 50 to 86% 9 of 15 36 to 80% 20%/);
  assert.match(table, /13 of 21 41 to 79% 7 of 15 25 to 70% 1\.4%/);
});
test("the text of each rain disaster lists its warnings as they were sent", async () => {
  const { html, rows } = await beforeAfterPage("en"),
    { html: pt } = await beforeAfterPage("pt");
  for (const page of [html, pt]) assert.equal([...page.matchAll(/href="https:\/\/avisos\.inmet\.gov\.br\/\d+"/g)].length, 312);
  const line = (row, number) => words(row.match(new RegExp(`<tr>(?:(?!</tr>)[\\s\\S])*/${number}"[\\s\\S]*?</tr>`))[0]);
  assert.equal(line(rows.r01, 37827), "37827 Yellow 15 Feb, 10:25 15 Feb, 10:27 to 16 Feb, 10:00");
  // Canceled or replaced before its start, and one whose file has no hour.
  assert.equal(line(rows.r22, 41607), "41607 Orange 28 Dec, 09:48 Never");
  assert.equal(line(rows.r09, 47241), "47241 Red 30 Apr, by 09:55 30 Apr, 09:55 to 30 Apr, 10:21");
  assert.match(words(rows.r01), /Between 17:00 and 20:00 on 15 Feb 2022/);
  assert.match(words(rows.r07), /Between 18:00 on 22 Mar 2024 and 06:00 on 23 Mar 2024/);
  for (const row of Object.values(rows)) assert.doesNotMatch(row, /undefined|NaN|Invalid/);
});
test("the rain warning page says what an hour is, which day is contested and that no person has checked it", async () => {
  const { html, rows } = await beforeAfterPage("en"),
    { html: pt, rows: linhas } = await beforeAfterPage("pt");
  // Seven records with an hour, and two without one, carry another day than the one the sources give. Jaboatão: record of 29 May 2022, landslides on the 28th.
  const other = (rows, text) => Object.entries(rows).filter(([, row]) => words(row).includes(text)).map(([id]) => id).sort();
  const moved = ["r02", "r03", "r04", "r08", "r09", "r13", "r19", "r21", "r32"];
  assert.deepEqual(other(rows, "The official record is dated"), moved);
  assert.deepEqual(other(linhas, "O registro oficial é de"), moved);
  assert.match(words(rows.r02), /28 May 2022\. Two readers found this hour\. The official record is dated 29 May\./);
  assert.match(words(rows.r02), /orange or red on 19% and red on 0%\./);
  // These deaths were confirmed on the 5th. The official record says the 6th, a day without a warning in force.
  assert.match(words(rows.r08), /The official record is dated 6 September, but the governor had already confirmed deaths in the town on the 5th/);
  // The survey and the mayor give different days for Roca Sales.
  assert.match(words(rows.r09), /geological survey dates the landslide to 2 May\. The mayor and news of 30 April/);
  assert.match(words(html), /for the event that killed most people in the town/);
  assert.match(words(html), /No person has checked these hours yet\./);
  assert.match(words(pt), /Nenhuma pessoa conferiu essas horas ainda\./);
  // The first sentence, which search results also show, does not leave out how common a warning is.
  for (const [page, half] of [[html, "about half of ordinary days"], [pt, "cerca de metade dos dias comuns"]])
    assert.ok(page.match(/<meta data-page name="description" content="([^"]*)"/)[1].includes(half));
  // The file of 86 MB is not a surprise.
  assert.match(words(rows.r27), /atlasdigital\.mdr\.gov\.br \(CSV, 86 MB\)/);
});
test("a reader of the current weather warnings can reach the past ones", async () => {
  const code = await fs.readFile("src/inmet.js", "utf8");
  for (const path of Object.values(beforeAfter)) assert.ok(code.includes(`"/${path}"`), path);
  for (const [from, to] of [["br/weather-warnings", beforeAfter.pt], ["", beforeAfter.en], [beforeAfter.pt, beforeAfter.en], [beforeAfter.en, beforeAfter.pt]])
    assert.ok((await (await request(from)).text()).includes(`<a href="/${to}"`), from);
  assert.equal((await request("rain-warnings.css")).headers.get("content-type"), "text/css; charset=UTF-8");
});
const smokeModule = async (extra = {}) => {
  const env = { window: {}, Date, ...extra };
  vm.runInNewContext(await fs.readFile("src/smoke.js", "utf8"), env);
  return env.window.geowatchSmoke;
};
test("smoke pictures are asked for by whole day, only once Brazil's afternoon passes are due", async () => {
  const { newest, tiles } = await smokeModule(),
    day = (text) => new Date(newest(Date.parse(text))).toISOString();
  assert.equal(day("2026-12-25T21:59:59Z"), "2026-12-24T00:00:00.000Z");
  assert.equal(day("2026-12-25T22:00:00Z"), "2026-12-25T00:00:00.000Z");
  assert.equal(day("2027-01-01T03:00:00Z"), "2026-12-31T00:00:00.000Z");
  assert.equal(
    tiles("NOAA20", Date.parse("2026-12-24")),
    "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_AOD_Deep_Blue_Land_Ocean/default/2026-12-24/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png",
  );
});
test("the smoke label never reads a gap as clean air", async () => {
  const { caution, label } = await smokeModule(),
    en = (_, e) => e,
    pt = (p) => p,
    base = { near: false, inside: true, loading: false, failed: false, drawn: true, share: 0.4 };
  assert.equal(label(base, en), "data in 40% of this view");
  assert.equal(label({ ...base, share: 0.001 }, pt), "com dado em menos de 1% desta vista");
  assert.equal(label({ ...base, share: 0 }, pt), "sem dado nesta vista");
  assert.equal(label({ ...base, failed: true }, en), "data in 40% of this view · incomplete");
  assert.equal(label({ ...base, failed: true, drawn: false, share: 0 }, en), "unavailable");
  assert.equal(label({ ...base, loading: true }, en), "loading…");
  assert.equal(label({ ...base, near: true }, en), "zoom out to see it");
  assert.equal(label({ ...base, inside: false }, en), "not shown here");
  assert.match(caution(pt), /Não mede o ar que se respira\. Sem cor quer dizer sem dado.*não ar limpo\. Não gera alertas/);
  assert.match(caution(en), /does not measure the air you breathe\. No color means no data.*not clean air\. Never triggers alerts/);
});
const smokeStage = async (start) => {
  const world = {
      now: Date.parse(start),
      zoom: 5,
      inside: true,
      filled: 0.25,
      at: 0,
      hidden: false,
      frames: [],
      asked: [],
      live: new Set(),
      handlers: new Map(),
    },
    line = () => ({ textContent: "", children: [] }),
    bar = { children: [line(), line(), line()] },
    scale = { children: [line(), line(), line()] },
    node = {
      children: [line(), bar, line(), scale, line()],
      isConnected: true,
      remove() {
        this.isConnected = false;
      },
    },
    listen = (name, run) => world.handlers.set(name, run),
    ignore = (name) => world.handlers.delete(name),
    canvas = () => ({
      getContext: () => ({
        beginPath() {},
        rect() {},
        clip() {},
        drawImage: () => (world.painted = true),
        getImageData: (x, y, width, height) => {
          const data = new Uint8ClampedArray(width * height * 4);
          if (world.painted)
            for (let i = 0; i < width * height * world.filled; i++) data[i * 4 + 3] = 255;
          return { data };
        },
      }),
    }),
    map = {
      getPane: () => ({ style: { setProperty() {} } }),
      getZoom: () => world.zoom,
      getBounds: () => ({ intersects: () => world.inside }),
      getContainer: () => ({
        getBoundingClientRect: () => ({ left: 0, top: 0, right: 800, bottom: 800, width: 800, height: 800 }),
      }),
      latLngToLayerPoint: () => ({ x: 0, y: 0 }),
      latLngToContainerPoint: () => ({ x: 0, y: 0 }),
      on: (name, run) => (listen(name, run), map),
      off: (name) => (ignore(name), map),
    },
    open = await smokeModule({
      Date: class extends Date {
        static now() {
          return world.now;
        }
      },
      document: {
        get hidden() {
          return world.hidden;
        },
        createElement: (name) => (name === "canvas" ? canvas() : node),
        querySelector: () => ({ before() {} }),
        addEventListener: listen,
        removeEventListener: ignore,
      },
      requestAnimationFrame: (run) => world.frames.push(run),
      cancelAnimationFrame() {},
      setInterval: (run) => (world.tick = run),
      clearInterval: () => (world.tick = null),
      L: {
        latLngBounds: (box) => box,
        tileLayer(url, options) {
          const events = {},
            layer = {
              url,
              options,
              opacity: options.opacity,
              loading: true,
              tiles: [],
              on(names, run) {
                for (const name of names.split(" ")) (events[name] ||= []).push(run);
                return layer;
              },
              hang() {
                layer.tiles.push({
                  complete: false,
                  naturalWidth: 0,
                  getBoundingClientRect: () => ({ left: 0, top: 0, right: 512, bottom: 512 }),
                });
              },
              finish(good = true) {
                layer.tiles.push({
                  complete: true,
                  naturalWidth: good ? 512 : 0,
                  getBoundingClientRect: () => ({ left: world.at, top: 0, right: world.at + 512, bottom: 512, width: 512, height: 512 }),
                });
                layer.loading = false;
                for (const run of events.load) run();
              },
              setOpacity: (value) => (layer.opacity = value),
              addTo: () => (world.live.add(layer), world.asked.push(url), layer),
              remove: () => world.live.delete(layer),
              isLoading: () => layer.loading,
              getContainer: () => ({ querySelectorAll: () => layer.tiles }),
            };
          return layer;
        },
      },
    });
  world.overlay = open(map, { t: (_, e) => e });
  Object.assign(world, {
    before: bar.children[0],
    after: bar.children[2],
    node,
    module: open,
    draw() {
      world.painted = false;
      for (const run of world.frames.splice(0)) run();
    },
    date: () => bar.children[1].textContent,
    state: () => node.children[2].textContent,
    last: () => /default\/([\d-]+)\//.exec(world.asked.at(-1))[1],
    finish: (good) => [...world.live].forEach((layer) => layer.loading && layer.finish(good)),
    pass(ms) {
      world.now += ms;
      world.tick();
      world.draw();
    },
  });
  return world;
};
test("the smoke panel dates the picture on screen, measures its data and keeps the caution", async () => {
  const s = await smokeStage("2026-12-25T12:00:00Z");
  s.draw();
  assert.equal(s.date(), "Dec 24, 2026");
  assert.equal(s.last(), "2026-12-24");
  assert.equal(s.state(), "loading…");
  s.finish();
  s.draw();
  assert.equal(s.state(), "data in 25% of this view");
  assert.equal(s.node.children[4].textContent, s.module.caution((_, e) => e));
  s.filled = 0;
  s.handlers.get("moveend")();
  s.draw();
  assert.equal(s.state(), "no data in this view");
  s.zoom = 7.5;
  s.handlers.get("moveend")();
  s.draw();
  assert.equal(s.state(), "zoom out to see it");
  for (const layer of s.live) assert.equal(layer.options.maxZoom, 7.5);
  s.after.onclick();
  assert.equal(s.last(), "2026-12-24");
  for (let i = 0; i < 9; i++) s.before.onclick();
  s.draw();
  assert.equal(s.last(), "2026-12-18");
  assert.equal(s.date(), "Dec 18, 2026");
  assert.equal(s.before.ariaDisabled, "true");
  assert.equal(s.live.size, 2);
  const zone = process.env.TZ;
  process.env.TZ = "America/Sao_Paulo";
  s.overlay.render();
  assert.equal(s.date(), "Dec 18, 2026");
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
  s.overlay.remove();
  assert.equal(s.live.size + s.handlers.size, 0);
  assert.equal(s.tick, null);
});
test("a failed smoke tile stays reported after panning and is replaced only by a better picture", async () => {
  const s = await smokeStage("2026-12-25T12:00:00Z"),
    [first, second] = s.live;
  first.finish(false);
  first.finish();
  second.finish();
  s.draw();
  assert.equal(s.state(), "data in 25% of this view · incomplete");
  first.finish();
  s.handlers.get("moveend")();
  s.draw();
  assert.match(s.state(), /incomplete$/);
  s.pass(5000);
  assert.equal(s.live.size, 2);
  s.pass(61000);
  assert.equal(s.live.size, 4);
  assert.deepEqual([...s.live].map((layer) => layer.opacity), [1, 1, 0, 0]);
  s.finish(false);
  s.pass(5000);
  assert(s.live.has(first) && s.live.size === 2);
  s.pass(121000);
  s.finish();
  s.pass(5000);
  assert(!s.live.has(first) && s.live.size === 2);
  assert.equal(s.state(), "data in 25% of this view");
  for (const layer of s.live) assert.equal(layer.opacity, 1);
  const dark = await smokeStage("2026-12-25T12:00:00Z");
  dark.finish(false);
  dark.draw();
  assert.equal(dark.state(), "unavailable");
  const stuck = await smokeStage("2026-12-25T12:00:00Z");
  stuck.pass(31000);
  assert.equal(stuck.state(), "unavailable");
});
test("a refresh that fails or hangs backs off, asks with a new address and keeps the good picture", async () => {
  for (const spoil of ["finish", "hang"]) {
    const s = await smokeStage("2026-12-25T22:10:00Z"),
      good = [...s.live];
    s.finish();
    s.pass(5000);
    s.pass(46 * 60000);
    assert.equal(s.asked.length, 4);
    const settle = () => {
      for (const layer of s.live) if (layer.loading) layer[spoil](false);
      s.pass(31000);
    };
    settle();
    assert.deepEqual([...s.live], good);
    assert.equal(s.state(), "data in 25% of this view");
    for (let i = 0; i < 5; i++) s.pass(5000);
    assert.equal(s.asked.length, 4);
    s.pass(40000);
    assert.equal(s.asked.length, 6);
    assert.match(s.asked[5], /\.png\?r=\d+$/);
    assert.notEqual(s.asked[5], s.asked[3]);
    settle();
    s.pass(60000);
    assert.equal(s.asked.length, 6);
    s.pass(65000);
    assert.equal(s.asked.length, 8);
    s.finish();
    s.pass(5000);
    assert.equal(s.live.size, 2);
    assert(!s.live.has(good[0]));
  }
  const hung = await smokeStage("2026-12-25T12:00:00Z"),
    [first, second] = hung.live;
  first.finish(false);
  first.finish();
  second.finish();
  hung.pass(5000);
  hung.pass(61000);
  for (const layer of hung.live) if (layer.loading) layer.hang(), layer.hang();
  hung.pass(31000);
  assert(hung.live.has(first) && hung.live.size === 2);
});
test("an early smoke picture is read again after the tab was hidden, and tiles out of view do not count", async () => {
  const s = await smokeStage("2026-12-25T23:00:00Z");
  s.finish();
  s.hidden = true;
  s.pass(8 * 3600000);
  assert.equal(s.asked.length, 2);
  s.hidden = false;
  s.handlers.get("visibilitychange")();
  assert.equal(s.asked.length, 4);
  const away = await smokeStage("2026-12-25T23:00:00Z"),
    [first, second] = away.live;
  first.finish();
  second.finish();
  assert.match(first.url, /NOAA21/);
  assert.match(second.url, /NOAA20/);
  for (const layer of away.live) {
    assert.equal(layer.options.referrerPolicy, "no-referrer");
    assert.equal(layer.options.crossOrigin, "anonymous");
    assert(layer.options.bounds);
  }
  away.pass(5000);
  assert.equal(away.node.children[2].ariaLive, "off");
  first.tiles.push({
    complete: true,
    naturalWidth: 0,
    getBoundingClientRect: () => ({ left: 900, top: 0, right: 1412, bottom: 512 }),
  });
  away.handlers.get("moveend")();
  away.draw();
  assert.equal(away.state(), "data in 25% of this view");
  first.tiles.at(-1).getBoundingClientRect = () => ({ left: 700, top: 0, right: 1212, bottom: 512 });
  away.handlers.get("moveend")();
  away.draw();
  assert.match(away.state(), /incomplete$/);
  assert.equal(away.node.children[2].ariaLive, "polite");
  assert.match(away.node.innerHTML, /<small role="status">/);
  away.pass(5000);
  away.pass(61000);
  assert.equal(away.asked.length, 4);
  away.zoom = 8;
  away.pass(5000);
  const count = away.asked.length;
  away.pass(120000);
  away.pass(20 * 60000);
  assert.equal(away.asked.length, count);
  away.zoom = 5;
  away.pass(5000);
  assert.equal(away.asked.length, count + 2);
});
test("every smoke picture has its own address and leaves nothing behind", async () => {
  const s = await smokeStage("2026-12-25T22:10:00Z");
  s.finish();
  s.pass(5000);
  s.pass(46 * 60000);
  s.finish();
  s.pass(5000);
  assert.equal(new Set(s.asked).size, 4);
  s.pass(46 * 60000);
  assert.equal(s.live.size, 4);
  s.before.onclick();
  assert.equal(s.live.size, 2);
  assert(s.asked.slice(-2).every((url) => url.includes("2026-12-24")));
  s.after.onclick();
  s.finish();
  s.pass(5000);
  s.pass(46 * 60000);
  assert.equal(s.live.size, 4);
  s.overlay.remove();
  assert.equal(s.live.size, 0);
  assert.deepEqual([1, 2, 3, 4, 5, 9].map((n) => s.module.wait(n) / 60000), [1, 2, 4, 8, 15, 15]);
  const partly = await smokeStage("2026-12-25T12:00:00Z"),
    old = [...partly.live];
  const spoil = () => {
    for (const layer of partly.live)
      if (layer.loading) layer.finish(false), layer.finish();
  };
  spoil();
  partly.pass(5000);
  partly.pass(61000);
  spoil();
  partly.pass(5000);
  assert.deepEqual([...partly.live], old);
  partly.pass(61000);
  assert.equal(partly.live.size, 2);
  partly.pass(61000);
  assert.equal(partly.live.size, 4);
  partly.before.onclick();
  spoil();
  partly.pass(5000);
  const count = partly.asked.length;
  partly.pass(61000);
  assert.equal(partly.asked.length, count + 2);
  const again = await smokeStage("2026-12-25T22:10:00Z");
  again.finish(false);
  again.pass(5000);
  again.pass(61000);
  again.finish();
  again.pass(5000);
  again.pass(46 * 60000);
  again.finish(false);
  again.pass(5000);
  again.pass(61000);
  assert.equal(again.asked.length, 8);
});
test("the newest smoke day follows the clock and is read again while it can still fill in", async () => {
  const s = await smokeStage("2026-12-25T21:58:00Z");
  s.finish();
  s.pass(1000);
  const older = await smokeStage("2026-12-25T21:58:00Z");
  for (let i = 0; i < 6; i++) older.before.onclick();
  older.pass(180000);
  assert.equal(older.last(), "2026-12-19");
  s.hidden = true;
  s.pass(180000);
  assert.equal(s.last(), "2026-12-24");
  s.hidden = false;
  s.handlers.get("visibilitychange")();
  assert.equal(s.last(), "2026-12-25");
  s.finish();
  s.pass(5000);
  const count = s.asked.length;
  s.pass(46 * 60000);
  assert.equal(s.asked.length, count + 2);
  s.finish();
  s.pass(5000);
  s.pass(9 * 3600000);
  s.finish();
  s.pass(5000);
  const done = s.asked.length;
  s.pass(3 * 3600000);
  assert.equal(s.asked.length, done);
});
test("smoke loads on request, in Brazil only, and never feeds alerts", async () => {
  const app = await fs.readFile("src/app.js", "utf8"),
    html = await fs.readFile("src/index.html", "utf8");
  assert(!html.includes("smoke.js"));
  assert.match(app, /smokeOn = false;\s+async function toggleSmoke/);
  assert.match(app, /if \(!us\)\s+\$\("#modes"\)\.insertAdjacentHTML\(\s+"beforeend",\s+'<button data-mode="smoke"/);
  assert.match(app, /smoke:\s*toggleSmoke\b/);
  assert.match(app, /overlays\[m\]\(\)\.then\(viewURL\)/);
  for (const file of ["src/feeds.mjs", "cloudflare/notify.mjs", "cloudflare/poll.mjs"])
    assert(!(await fs.readFile(file, "utf8")).includes("Deep_Blue"));
  assert.equal(
    (await request("smoke.js")).headers.get("content-type"),
    "application/javascript; charset=UTF-8",
  );
});
const damsModule = async (extra = {}) => {
  const env = { window: {}, Date, ...extra };
  vm.runInNewContext(await fs.readFile("src/dams.js", "utf8"), env);
  return env.window.geowatchDams;
};
test("the bundled mining dams are readable, translated and carry no operator", async () => {
  const { describe, grades, levels, parse, words } = await damsModule(),
    body = await (await request("dams-br.json")).json(),
    { rows, time } = parse(body);
  assert(rows.length > 0 && time > Date.parse("2026-12-01"));
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), [
      "city", "damage", "id", "lat", "level", "lng", "method", "name", "reason", "risk", "situation", "state",
    ]);
    const lines = describe(row, (_, e) => e);
    assert.equal(lines[0], levels[row.level].en);
    for (const grade of [row.risk, row.damage]) assert(grades[grade], grade);
    for (const term of [row.situation, row.method, ...row.reason.split("; ")])
      assert(!term || term === "Desconhecido" || words[term], term);
  }
  assert.throws(() => parse({}));
  assert.throws(() => parse({ at: "2026-12-25", rows: [] }));
  assert.throws(() => parse({ at: "2026-12-25", rows: [rows[0], rows[0]] }));
  assert.throws(() => parse({ at: "2026-12-25", rows: [{ ...rows[0], level: "none" }] }));
});
test("the dam label always dates the copy and says when it is old or missing", async () => {
  const { label } = await damsModule(),
    en = (_, e) => e,
    time = Date.parse("2026-12-25T12:00:00Z"),
    rows = [{}, {}];
  assert.equal(label({ now: time, time: 0, rows: [] }, en), "loading…");
  assert.equal(label({ now: time, time: 0, rows: [], failed: true }, en), "unavailable");
  assert.equal(label({ now: time, time, rows }, en), "2 dams · copy from Dec 25, 2026");
  assert.doesNotMatch(label({ now: time + 3 * 86400000, time, rows }, en), /out of date/);
  assert.match(label({ now: time + 4 * 86400000, time, rows }, en), /may be out of date$/);
});
test("the dam panel keeps its cautions, marks every level, escapes names and stops when removed", async () => {
  const { caution, levels } = await damsModule();
  assert.deepEqual(
    Object.entries(levels).map(([key, { mark }]) => key + mark).join(),
    "emergency33,emergency22,emergency11,alertA",
  );
  assert.match(caution((p) => p), /não ordem de evacuação\. Fora da lista não quer dizer segura\..*Defesa Civil \(199\)/);
  assert.match(caution((_, e) => e), /not an evacuation order\. A dam not listed is not necessarily safe\..*civil defense \(199\)/);
  const element = () => ({
      children: Array.from({ length: 7 }, () => ({ textContent: "" })),
      link: { textContent: "" },
      classList: { toggle() {} },
      isConnected: true,
      querySelector() {
        return this.link;
      },
      remove() {
        this.isConnected = false;
      },
    }),
    node = element(),
    marks = [],
    dialogs = [],
    calls = [],
    timers = [],
    row = { id: 1, name: "<img src=x>", city: "Mariana", state: "MG", level: "alert", risk: "Alta", damage: "Alta", lat: -20, lng: -43 },
    rows = [row, { ...row, id: 2, name: "Other", level: "emergency3" }],
    group = { addTo: () => group, clearLayers() {}, remove() {} };
  let fail = true,
    refreshed = true,
    liveDay = "2026-12-30";
  const start = await damsModule({
      AbortController,
      AbortSignal,
      setTimeout: (run, delay) => timers.push([run, delay]),
      clearTimeout() {},
      document: { createElement: () => node, querySelector: () => ({ before() {} }) },
      fetch: async (url, options) => {
        calls.push([url, options.signal]);
        const live = url === "/api/dams-br";
        return {
          ok: !fail && (refreshed || !live),
          status: 500,
          json: async () => ({ at: live ? liveDay : "2026-12-25", rows }),
        };
      },
      L: {
        layerGroup: () => group,
        divIcon: (options) => options,
        marker: (_, options) => {
          const mark = {
            offset: options.zIndexOffset,
            bindTooltip: (text) => ((mark.text = text), mark),
            on: (_, run) => ((mark.click = run), mark),
            addTo: () => mark,
            getElement: () => null,
            setZIndexOffset: (offset) => (mark.offset = offset),
          };
          marks.push(mark);
          return mark;
        },
      },
    }),
    open = () => start(
      { getPane: () => ({ style: {} }) },
      {
        t: (_, e) => e,
        esc: (s) => String(s).replaceAll("<", "&lt;"),
        dialog: (...parts) => dialogs.push(parts),
        close() {},
      },
    ),
    overlay = open(),
    settle = () => new Promise((done) => setImmediate(done));
  await settle();
  assert.equal(node.children[1].textContent, "unavailable");
  assert.equal(timers[0][1], 60000);
  fail = false;
  await timers[0][0]();
  assert.deepEqual(calls.map(([url]) => url), ["/api/dams-br", "/dams-br.json", "/api/dams-br", "/dams-br.json"]);
  assert.match(node.children[1].textContent, /copy from Dec 30, 2026/);
  assert.equal(node.children[5].textContent, caution((_, e) => e));
  assert(marks[1].offset > marks[0].offset);
  assert(!marks[0].text().includes("<img"));
  marks[0].click();
  assert(marks[0].offset > marks[1].offset);
  assert.match(node.children[3].textContent, /Alert level\nMariana, MG/);
  node.children[4].onclick();
  assert(!dialogs[0][1].includes("<img") && dialogs[0][1].includes("&lt;img"));
  overlay.remove();
  assert.equal(calls[2][1].aborted, true);
  assert.equal(node.isConnected, false);
  for (const [available, day, shown] of [
    [false, "2026-12-30", "Dec 25"],
    [true, "2026-12-01", "Dec 25"],
    [true, "2026-12-30", "Dec 30"],
  ]) {
    refreshed = available;
    liveDay = day;
    node.isConnected = true;
    open();
    await settle();
    assert(node.children[1].textContent.includes("copy from " + shown + ", 2026"));
  }
});
test("mining dams load on request, in Brazil only, and never feed alerts", async () => {
  const app = await fs.readFile("src/app.js", "utf8"),
    code = await fs.readFile("src/dams.js", "utf8"),
    html = await fs.readFile("src/index.html", "utf8");
  assert(!html.includes("dams.js"));
  assert.match(app, /if \(!us\)\s+\$\("#modes"\)\.insertAdjacentHTML\(\s+"beforeend",\s+'<button data-mode="dams"/);
  assert.match(app, /damsOn = false;\s+async function toggleDams/);
  assert.match(app, /dams:\s*toggleDams\b/);
  assert(!code.includes("geo.anm.gov.br"));
  for (const file of ["cloudflare/notify.mjs", "cloudflare/poll.mjs"])
    assert(!(await fs.readFile(file, "utf8")).includes("dams"));
  const { origins } = await import("../worker/cloud.mjs");
  assert(!Object.keys(origins).some((key) => key.includes("dam")));
  assert.equal(
    (await request("dams.js")).headers.get("content-type"),
    "application/javascript; charset=UTF-8",
  );
});
const waterLossModule = async (extra = {}) => {
  const env = { window: {}, ...extra };
  vm.runInNewContext(await fs.readFile("src/water-loss.js", "utf8"), env);
  return env.window.geowatchWaterLoss;
};
test("the bundled water loss gives both percentages and keeps the doubtful city out of the order", async () => {
  const { color, describe, label, parse, table } = await waterLossModule(),
    body = await (await request("water-loss-br.json")).json(),
    { year, regions } = parse(body),
    [{ place, rows }, abc] = regions,
    data = { year, rows },
    en = (_, e) => e,
    byName = Object.fromEntries(data.rows.map((row) => [row.name, row]));
  assert.equal(regions.length, 2);
  assert.equal(en(...abc.place), "in Grande ABC");
  assert.deepEqual(
    Array.from(abc.rows, (row) => row.name),
    [
      "Diadema",
      "São Bernardo do Campo",
      "Mauá",
      "Santo André",
      "Rio Grande da Serra",
      "Ribeirão Pires",
      "São Caetano do Sul",
    ],
  );
  const abcByName = Object.fromEntries(abc.rows.map((row) => [row.name, row]));
  assert.deepEqual([abcByName["São Bernardo do Campo"].published, abcByName["São Bernardo do Campo"].stays], [24.5, 38.1]);
  assert.deepEqual([abcByName["Rio Grande da Serra"].published, abcByName["Rio Grande da Serra"].stays], [15.4, 25.8]);
  assert.equal(abcByName["São Caetano do Sul"].utility, "SAESA");
  assert.equal(abcByName["Santo André"].utility, "Sabesp");
  assert(!abc.rows.some((row) => row.untreated));
  assert.deepEqual(
    Array.from(data.rows, (row) => row.name),
    ["Cariacica", "Viana", "Fundão", "Guarapari", "Vitória", "Vila Velha", "Serra"],
  );
  assert.deepEqual([byName.Cariacica.published, byName.Cariacica.stays], [28.4, 62.1]);
  assert.equal(byName["Vitória"].passes, 0);
  assert.equal(byName["Vitória"].published, byName["Vitória"].stays);
  assert.equal(label(data, en), "7 cities · data for 2025");
  assert.equal(label({ rows: [] }, en), "loading…");
  assert.equal(label({ rows: [], failed: true }, en), "unavailable");
  assert.match(describe(byName.Cariacica, en).join(), /104 million m³ enter each year and 57 go on/);
  assert.match(describe(byName["Vitória"], (p) => p).join(), /nada segue para outra cidade/);
  assert.match(describe(byName.Serra, en).at(-1), /^Not ranked: Cesan reports 15 million m³ more water produced than treated here/);
  assert(!data.rows.slice(0, 6).some((row) => row.untreated || color(row) === color(byName.Serra)));
  const html = table(data.rows, { t: en, esc: (s) => String(s).replaceAll("<", "&lt;") }, true);
  assert.match(html, /28\.4%<\/td><td>62\.1%<\/td><td>876</);
  assert.match(html, /Serra\*.*Not ranked: figure in doubt/);
  assert.equal(en(...place), "in Greater Vitória");
  const [first] = body.regions[0].rows;
  assert.throws(() => parse({}));
  for (const wrong of [[], [{ place, rows: [] }], [{ rows: [first] }]])
    assert.throws(() => parse({ ...body, regions: wrong }), /No cities/);
  for (const wrong of [
    { passes: first.enters },
    { published: 40 },
    { stays: first.published },
    { liters: null },
    { rings: [] },
    { at: [null, 1] },
    { utility: "" },
  ])
    assert.throws(() => parse({ ...body, regions: [{ place, rows: [{ ...first, ...wrong }] }] }), /Unreadable/);
});
test("the bundled regions keep their own order, utilities and title, and the panel follows the map", async () => {
  const { caution, nearest, parse, together } = await waterLossModule(),
    body = await (await request("water-loss-br.json")).json(),
    { regions } = parse(body),
    en = (_, e) => e;
  assert.equal(regions.length, 2);
  assert.equal(nearest(regions, { lat: -20.3, lng: -40.4 }), regions[0]);
  assert.equal(nearest(regions, { lat: -23.66, lng: -46.53 }), regions[1]);
  assert.match(caution(regions[0].rows, en), /by Cesan, not a live/);
  assert.match(caution(regions[1].rows, en), /by Sabesp, SAESA, not a live/);
  assert.match(
    together(regions[1].rows, en),
    /^Together, the 7 cities lose 36\.0% of the water that stays in them: 100 of 278 million m³ a year\..* is counted in\.$/,
  );
});
test("the cities together lose the same share wherever a shared pipe is counted", async () => {
  const { parse, together } = await waterLossModule(),
    [{ rows }] = parse(await (await request("water-loss-br.json")).json()).regions,
    en = (_, e) => e,
    city = (name, enters, passes, lost, untreated = 0) => ({ name, enters, passes, lost, untreated });
  assert.match(
    together(rows, en),
    /^Together, the 7 cities lose 43\.0% of the water that stays in them: 100 of 233 million m³ a year\..* The doubt about Serra leaves the total between 39% and 45%\.$/,
  );
  assert.match(together(rows, (p) => p), /perdem 43,0% .* entre 39% e 45%\.$/);
  // Ten units lost on the way, counted in the first city and then in the second.
  const first = [city("A", 100, 40, 30), city("B", 40, 0, 10)],
    second = [city("A", 100, 50, 20), city("B", 50, 0, 20)];
  assert.equal(together(first, en), together(second, en));
  assert.match(together(first, en), /lose 40\.0% .* is counted in\.$/);
});
test("a click on the water loss map finds the city under it", async () => {
  const { inside } = await waterLossModule(),
    regions = (await (await request("water-loss-br.json")).json()).regions,
    rows = regions.flatMap(({ rows }) => rows),
    at = (lat, lng) => rows.filter((row) => inside(row, { lat, lng })).map((row) => row.name);
  assert.deepEqual(at(-20.2632, -40.4165), ["Cariacica"]);
  assert.deepEqual(at(-20.6772, -40.5093), ["Guarapari"]);
  assert.deepEqual(at(-23.6263, -46.5662), ["São Caetano do Sul"]);
  assert.deepEqual(at(-23.6624, -46.5228), ["Santo André"]);
  assert.deepEqual(at(-20.3, -40.1), []);
  for (const row of rows) assert(inside(row, { lat: row.at[0], lng: row.at[1] }), row.name);
});
test("the water loss panel retries, selects a city, escapes names and stops when removed", async () => {
  const element = () => ({
      children: Array.from({ length: 7 }, () => ({ textContent: "" })),
      link: { textContent: "" },
      picker: { setAttribute() {} },
      classList: { toggle() {} },
      isConnected: true,
      querySelector(query) {
        if (query === "select") return this.picker;
        if (query === "label strong") return this.children[0];
        return this.link;
      },
      remove() {
        this.isConnected = false;
      },
    }),
    node = element(),
    list = {},
    calls = [],
    timers = [],
    dialogs = [],
    styles = [],
    labels = [],
    events = {},
    group = { addTo: () => group, clearLayers() {}, remove() {} },
    square = [[0, 0], [0, 10], [10, 10], [10, 0]],
    row = { id: 1, name: "<img src=x>", utility: "U", enters: 100, passes: 50, lost: 25, published: 25, stays: 50, liters: 9, untreated: 0, at: [5, 5], rings: [square] };
  let fail = true,
    zoom = 10,
    fits = 0,
    drawings = 0,
    center = { lat: 0, lng: 0 };
  const start = await waterLossModule({
      AbortController,
      AbortSignal,
      setTimeout: (run, delay) => timers.push([run, delay]),
      clearTimeout() {},
      document: {
        createElement: () => node,
        querySelector: (query) => (query === "#waterLossList" ? list : { before() {} }),
      },
      fetch: async (url, options) => {
        calls.push([url, options.signal]);
        return { ok: !fail, status: 500, json: async () => ({
          year: 2025,
          regions: [
            { place: ["aqui", "here"], rows: [row] },
            { place: ["longe", "far away"], rows: [{ ...row, id: 2, at: [55, 55], rings: [square.map(([y, x]) => [y + 50, x + 50])] }] },
          ],
        }) };
      },
      L: {
        layerGroup: () => group,
        latLngBounds: (points) => points,
        canvas: () => ({ remove: () => drawings++ }),
        divIcon: (options) => options,
        polygon: () => {
          const shape = { addTo: () => shape, setStyle: (style) => styles.push(style), bringToFront() {} };
          return shape;
        },
        marker: (_, { icon }) => {
          labels.push(icon.html);
          const mark = { addTo: () => mark, setIcon: ({ html }) => labels.push(html) };
          return mark;
        },
      },
    }),
    overlay = start(
      {
        getPane: () => ({ style: {} }),
        getZoom: () => zoom,
        getCenter: () => center,
        getBounds: () => ({ intersects: () => false }),
        getSize: () => ({ x: 375 }),
        fitBounds: () => fits++,
        on: (name, run) => (events[name] = run),
        off: (name) => delete events[name],
      },
      {
        t: (_, e) => e,
        esc: (s) => String(s).replaceAll("<", "&lt;"),
        dialog: (...parts) => dialogs.push(parts),
        close() {},
      },
    ),
    settle = () => new Promise((done) => setImmediate(done));
  await settle();
  assert.equal(node.children[1].textContent, "unavailable");
  assert.equal(timers[0][1], 60000);
  fail = false;
  await timers[0][0]();
  assert.equal(calls[1][0], "/water-loss-br.json");
  assert.match(node.children[1].textContent, /data for 2025$/);
  assert.equal(fits, 0, "a late answer does not move the map");
  assert.equal(labels.at(-1), "<b>25% | 50%</b>");
  zoom = 11;
  events.zoomend();
  assert.equal(labels.at(-1), "<b><em>&lt;img src=x></em>25% | 50%</b>");
  events.click({ latlng: { lat: 40, lng: 40 } });
  assert.equal(node.children[3].textContent, "");
  events.click({ latlng: { lat: 5, lng: 5 } });
  assert.match(node.children[3].textContent, /^<img src=x>\nLoss of the water that enters: 25\.0%/);
  assert.deepEqual(
    styles.slice(-2).map(({ weight }) => weight),
    [4, 1.5],
  );
  events.moveend();
  assert.match(node.children[3].textContent, /^<img src=x>/, "a small move keeps the chosen city");
  node.children[4].onclick();
  center = { lat: 60, lng: 60 };
  events.moveend();
  assert.equal(node.children[0].textContent, "Water loss far away");
  assert.equal(node.picker.selectedIndex, 1);
  assert.match(node.picker.innerHTML, /Water loss here.*Water loss far away/);
  assert.equal(node.children[3].textContent, "", "the city chosen in the other region is let go");
  assert.equal(styles.at(-1).weight, 1.5);
  node.picker.selectedIndex = 0;
  node.picker.onchange();
  assert.equal(fits, 1);
  assert.equal(node.children[0].textContent, "Water loss here");
  events.moveend();
  assert.equal(node.picker.selectedIndex, 1);
  events.click({ latlng: { lat: 5, lng: 5 } });
  assert.equal(node.children[0].textContent, "Water loss here");
  assert(!dialogs[0][1].includes("<img") && dialogs[0][1].includes("&lt;img"));
  overlay.remove();
  assert.deepEqual(Object.keys(events), []);
  assert.equal(drawings, 1);
  assert.equal(calls[1][1].aborted, true);
  assert.equal(node.isConnected, false);
});
test("water loss loads on request, in Brazil only, and never feeds alerts", async () => {
  const app = await fs.readFile("src/app.js", "utf8"),
    html = await fs.readFile("src/index.html", "utf8");
  assert(!html.includes("water-loss.js"));
  assert.match(app, /if \(!us\)\s+\$\("#modes"\)\.insertAdjacentHTML\(\s+"beforeend",\s+'<button data-mode="loss"/);
  assert.match(app, /lossOn = false;\s+async function toggleLoss/);
  assert.match(app, /loss:\s*toggleLoss\b/);
  for (const file of ["src/feeds.mjs", "cloudflare/notify.mjs", "cloudflare/poll.mjs"])
    assert(!(await fs.readFile(file, "utf8")).includes("water-loss"));
  assert.equal(
    (await request("water-loss.js")).headers.get("content-type"),
    "application/javascript; charset=UTF-8",
  );
});
const wavesModule = async (extra = {}) => {
  const env = { window: {}, URLSearchParams, Date, ...extra };
  vm.runInNewContext(await fs.readFile("src/waves.js", "utf8"), env);
  return env.window.geowatchWaves;
};
const wavesNow = Date.parse("2026-12-24T15:30:00Z");
const waveAnswer = (points, height = () => 1.2, count = 78) =>
  points.map(([, latitude, longitude], i) => ({
    latitude: latitude + 0.04,
    longitude: longitude - 0.04,
    hourly: {
      time: Array.from({ length: count }, (_, n) => 1798124400 + n * 3600),
      wave_height: Array.from({ length: count }, (_, n) => height(i, n)),
      wave_period: Array(count).fill(9.4),
      wave_direction: Array(count).fill(225),
    },
  }));
const plainWaves = (value) => JSON.parse(JSON.stringify(value)),
  enWave = (_, e) => e,
  ptWave = (p) => p;
test("US wave forecasts use independent ocean samples and no Brazilian alert thresholds", async () => {
  const w = await wavesModule(), sites = w.usPoints;
  const url = new URL(w.forecastAddress(sites));
  assert.equal(url.searchParams.get("latitude"), sites.map(s => s[1]).join());
  assert.equal(url.searchParams.get("longitude"), sites.map(s => s[2]).join());
  assert.equal(new Set(sites.map(s => s[0])).size, sites.length);
  const {rows} = w.parseForecast(waveAnswer(sites, () => 4.2), null, sites);
  assert.deepEqual([...new Set(rows.map(r => r.basin))], ["Pacific", "Gulf", "Atlantic", "Alaska", "island"]);
  for (const row of rows) {
    assert.equal(w.peak(row, wavesNow).height, 4.2);
    assert.equal(w.spells(row, wavesNow).length, 0);
    assert.match(w.describePoint(row, wavesNow, enWave).join(" "), /peak 4.2 m, .* UTC/);
  }
  assert.throws(() => w.parseForecast(waveAnswer(w.points, () => 2), null, sites));
});
test("wave forecast uses the published Navy limits and the highest hour of the next 72", async () => {
  const w = await wavesModule(),
    grades = [null, 0, 2.5, 2.6, 2.9, 3, 5].map(w.grade);
  assert.deepEqual(grades, [
    "none",
    "below",
    "below",
    "surge",
    "surge",
    "rough",
    "rough",
  ]);
  const url = new URL(w.forecastAddress());
  assert.equal(url.hostname, "marine-api.open-meteo.com");
  assert.equal(url.searchParams.get("models"), "meteofrance_wave");
  assert.equal(
    url.searchParams.get("latitude").split(",").length,
    w.points.length,
  );
  const { rows, run } = w.parseForecast(
      waveAnswer(w.points, (i, n) => (n === 20 ? 2.62 : n === 76 ? 6 : 1)),
      { last_run_initialisation_time: 1798070400 },
    ),
    top = w.peak(rows[0], wavesNow);
  assert.equal(run, Date.parse("2026-12-24T00:00:00Z"));
  assert.equal(top.height, 2.6);
  assert.equal(top.time, 1798124400000 + 20 * 3600000);
  assert.equal(top.short, false);
});
test("periods of high waves have a start, an end and a peak, and say when the end is unknown", async () => {
  const w = await wavesModule(),
    at = (n) => 1798124400000 + n * 3600000,
    row = (height) =>
      w.parseForecast(waveAnswer(w.points, height), null).rows[0],
    list = (height) => plainWaves(w.spells(row(height), wavesNow));
  assert.deepEqual(list(() => 2.54), []);
  assert.deepEqual(
    list((_, n) => (n >= 10 && n <= 20 && n !== 14 ? 2.6 + n / 100 : 1)),
    [
      {
        start: at(10),
        end: at(20),
        at: at(20),
        height: 2.8,
        begun: false,
        open: false,
      },
    ],
  );
  const two = list((_, n) => (n < 6 || n > 60 ? 3.2 : 1));
  assert.equal(two.length, 2);
  assert.deepEqual([two[0].begun, two[0].open], [true, false]);
  assert.deepEqual([two[1].begun, two[1].open], [false, true]);
  const about = [
    ...w.describePoint(
      row((_, n) => (n < 6 ? 3.2 : 1)),
      wavesNow,
      ptWave,
    ),
  ];
  assert.equal(about[1], "agora 3,2 m · período 9 s · vem de SO");
  assert.equal(about[2], "> 2,5 m: agora até qui. 17:00 · pico 3,2 m");
  assert.equal(
    w.spellText(w.spells(row((_, n) => (n > 60 ? 3.2 : 1)), wavesNow)[0], enWave),
    "Sun 01:00 until after Sun 12:00 · peak 3.2 m",
  );
});
test("missing wave data never reads as a calm sea", async () => {
  const w = await wavesModule(),
    say = (data, extra = {}, t = enWave) =>
      w.status(
        { country: "BR", data, failed: false, now: wavesNow, ...extra },
        t,
        String,
      );
  assert.equal(say(null), "loading…");
  assert.equal(say(null, { failed: true }), "unavailable");
  assert.equal(say(null, { failed: true }, ptWave), "indisponível");
  const full = w.parseForecast(waveAnswer(w.points), {
    last_run_initialisation_time: 1798070400,
  });
  assert.equal(say(full), "none of 47 points above 2.5 m in the next 72 h");
  assert.equal(
    say(full, { failed: true }),
    "none of 47 points above 2.5 m in the next 72 h · update failed",
  );
  const holes = w.parseForecast(
    waveAnswer(w.points, (i, n) => (i < 2 ? null : i === 2 ? 3.1 : 1)),
    { last_run_initialisation_time: 1797900000 },
  );
  assert.equal(
    say(holes),
    "1 of 45 points above 2.5 m in the next 72 h · incomplete · delayed",
  );
  assert.deepEqual(
    [...w.describePoint(holes.rows[0], wavesNow, enWave)],
    ["Oiapoque, AP", "no model data"],
  );
  const empty = w.parseForecast(
    waveAnswer(w.points, () => null),
    null,
  );
  assert.equal(empty.run, null);
  assert.equal(say(empty), "unavailable");
  assert.equal(say(full, { now: wavesNow + 90 * 3600000 }), "unavailable");
  const moved = waveAnswer(w.points);
  moved[0].latitude += 3;
  assert.equal(w.parseForecast(moved, null).rows[0].hours.length, 0);
  for (const body of [null, {}, { error: true }, waveAnswer(w.points).slice(1)])
    assert.throws(() => w.parseForecast(body, null));
});
test("Civil Defense storm surf alerts are counted apart from the forecast", async () => {
  const w = await wavesModule(),
    end = wavesNow + 1000,
    rows = [
      { event: "MARÉS DE TEMPESTADE (RESSACA)", text: "", end },
      { event: "VENDAVAL", text: "Ressaca no litoral", end },
      { event: "VENDAVAL", text: "Vento forte", end },
      { event: "RESSACA", text: "", end: wavesNow },
    ];
  assert.equal(w.coastal({ rows }, wavesNow), 2);
  assert.equal(w.coastal({ rows: [] }, wavesNow), 0);
  assert.equal(w.coastal(undefined, wavesNow), null);
  assert.equal(w.coastal({ error: true }, wavesNow), -1);
  assert.match(w.official(-1, enWave, String), /alerts unavailable/);
  assert.match(w.official(null, enWave, String), /loading/);
  assert.equal(
    w.official(0, ptWave, String),
    "Defesa Civil: nenhum aviso em vigor cita ressaca.",
  );
});
test("US high surf alerts keep their official text, times and missing outlines", async () => {
  const w = await wavesModule(),
    ring = [
      [-76, 37],
      [-75, 37],
      [-75, 38],
      [-76, 37],
    ],
    alert = (id, event, extra = {}) => ({
      properties: {
        id,
        event,
        areaDesc: "Virginia Beach",
        geocode: { UGC: ["VAZ098"] },
        onset: "2026-12-24T18:00:00Z",
        ends: "2026-12-25T18:00:00Z",
        expires: "2026-12-24T20:00:00Z",
        description:
          "* WHAT...Large breaking waves of 9 to\n12 feet in the surf zone.\n\n* WHERE...Virginia Beach.",
        senderName: "NWS Wakefield VA",
        ...extra,
      },
    }),
    body = {
      features: [
        alert("a", "High Surf Warning"),
        alert("b", "High Surf Advisory"),
        alert("c", "Gale Warning"),
        alert("d", "High Surf Warning", { geocode: { UGC: ["GUZ001"] } }),
      ],
    },
    shapes = {
      features: [
        {
          properties: { cap_id: "a" },
          geometry: { type: "Polygon", coordinates: [ring] },
        },
        {
          properties: { cap_id: "a" },
          geometry: { type: "MultiPolygon", coordinates: [[ring], [ring]] },
        },
      ],
    },
    say = (data, extra = {}) =>
      w.status(
        { country: "US", data, failed: false, now: wavesNow, ...extra },
        enWave,
        String,
      ),
    read = w.parseSurf(body, shapes);
  assert.deepEqual(
    [...read.rows].map((row) => [row.id, row.rings.length]),
    [
      ["a", 3],
      ["b", 0],
    ],
  );
  assert.equal(
    say(read),
    "1 High Surf Warnings and 1 Advisories issued · not all are outlined on the map",
  );
  assert.deepEqual(
    [...w.describeSurf(read.rows[0], wavesNow, enWave)],
    [
      "High Surf Warning",
      "Virginia Beach",
      "Thu 18:00 to Fri 18:00 UTC",
      "Large breaking waves of 9 to 12 feet in the surf zone.",
      "NWS Wakefield VA",
    ],
  );
  assert.match(say(w.parseSurf(body, null)), /not all are outlined/);
  assert.equal(w.parseSurf(body, { features: [] }, read).rows[0].rings.length, 3);
  assert.equal(say(w.parseSurf({ features: [] })), "no high surf alerts issued");
  assert.equal(say(null, { failed: true }), "unavailable");
  assert.throws(() => w.parseSurf({}, shapes));
  const url = new URL(w.surfAddress());
  assert.equal(
    url.searchParams.get("event"),
    "High Surf Advisory,High Surf Warning",
  );
});
test("coastal waves load on request and never feed alerts or email", async () => {
  const app = await fs.readFile("src/app.js", "utf8"),
    html = await fs.readFile("src/index.html", "utf8");
  assert(!html.includes("waves.js"));
  assert.equal(app.match(/\/waves\.js/g).length, 1);
  assert.match(app, /wavesOn = false;/);
  assert.match(app, /waves:\s*toggleWaves\b/);
  assert.match(app, /overlays\[m\]\(\)\.then\(viewURL\)/);
  assert.equal(
    (await request("waves.js")).headers.get("content-type"),
    "application/javascript; charset=UTF-8",
  );
  for (const file of [
    "src/feeds.mjs",
    "cloudflare/notify.mjs",
    "cloudflare/poll.mjs",
  ])
    assert(!(await fs.readFile(file, "utf8")).includes("open-meteo"));
});
test("swell phase follows the forecast offshore, bends toward the coast and leaves gaps without data", async () => {
  const { swell } = await wavesModule(),
    spot = (y, hour, kind = "below") => ({ x: 330, y, kind, hour }),
    oblique = [0, 1, 8, 135],
    land = (x) => x < 300,
    draw = (spots) => swell(spots, 8, 600, 600, land),
    { cell, cols, phase, sea } = draw([spot(0, oblique), spot(300, oblique), spot(600, oblique)]),
    slant = (x, y) => {
      const k = Math.round(y / cell) * cols + Math.round(x / cell);
      return Math.abs((phase[(k + cols) * 4 + 1] - phase[(k - cols) * 4 + 1]) / (phase[(k + 1) * 4 + 1] - phase[(k - 1) * 4 + 1]));
    },
    weight = (field, x, y) => field.sea[(Math.round(y / cell) * cols + Math.round(x / cell)) * 4];
  assert.ok(Math.abs(slant(480, 300) - 1) < 0.05);
  assert.ok(slant(318, 300) < 0.75);
  assert.equal(weight({ sea }, 240, 300), 0);
  assert.ok(weight({ sea }, 330, 300) > 0.5);
  assert.ok(phase.every(Number.isFinite) && sea.every(Number.isFinite));
  const gap = draw([spot(0, oblique), spot(300, oblique), spot(600, [0, null, null, null])]);
  assert.ok(weight(gap, 330, 150) > 0.5);
  assert.equal(weight(gap, 330, 576), 0);
  const island = { ...spot(150, [0, 3, 8, 135]), island: true },
    apart = draw([spot(500, oblique), spot(600, oblique), island]);
  assert.ok(weight(apart, 330, 150) > 0.5);
  assert.deepEqual(
    [...new Set(apart.sea.filter((_, i) => i % 4 === 2))].sort(),
    [0, 1, 3],
  );
  assert.ok(draw([spot(0, [0, 1, 8, null]), spot(600, [0, 1, null, 90])]).sea.every((v) => !v));
});

test("US wind profiles keep EIA IDs, annual dates and verified counts distinct", async () => {
  const { us, br } = JSON.parse(await fs.readFile("scripts/search/plants.json", "utf8"));
  const wind = us.sites.filter((r) => r.kind === "wind");
  assert.equal(wind.length, us.kinds.wind.count);
  assert.ok(wind.length >= 1200 && us.turbines >= 70000);
  assert.ok(us.windTimes.at(-1) < us.times[0]);
  assert.ok(wind.some((r) => r.previous && !r.history));
  assert.ok(wind.some((r) => r.history && r.turbineCount));
  assert.ok(wind.reduce((n, r) => n + (r.turbineCount || 0), 0) <= us.turbines);
  for (const r of wind) {
    assert.match(r.id, /^w\d+$/);
    if (r.previous) assert.equal(r.previous.length, us.windTimes.length);
    if (r.history) assert.equal(r.history.length, us.times.length);
  }
  assert.ok(br.sites.every((r) => !r.id.startsWith("w")));
  assert.equal((await request("api/turbines-br")).status, 404);
});

test("wind outage warning table covers 34 South and Southeast cities in cities.json", async () => {
  const cities = await (await request("cities.json")).json(),
    resp = await request("outage-warning-br.json");
  assert.equal(resp.headers.get("content-type"), "application/json; charset=UTF-8");
  const book = await resp.json(),
    rows = Object.entries(book.cities);
  assert.equal(book.year, 2024);
  assert.equal(rows.length, 34);
  assert.deepEqual(book.cities["3547809"], [50.4, 49.7]);
  assert.deepEqual(book.cities["3550308"], [46.4, 48.2]);
  assert.deepEqual(book.cities["3552205"], [50.8, 55.8]);
  assert.deepEqual(book.cities["4106902"], [48.6, 51.8]);
  const southSoutheast = new Set(["31", "32", "33", "35", "41", "42", "43"]);
  for (const [id, pair] of rows) {
    assert(cities[id], id);
    assert(southSoutheast.has(id.slice(0, 2)), id);
    assert(Array.isArray(pair) && pair.length === 2, id);
    assert(pair.every((v) => Number.isFinite(v) && v >= 25 && v <= 85), id);
  }
  const app = await fs.readFile("src/app.js", "utf8"),
    match = app.match(/const outageWarnCities = new Set\(\[([^\]]+)\]\)/);
  assert(match, "outageWarnCities gate exists in src/app.js");
  const gated = [...match[1].matchAll(/"(\d{7})"/g)].map((m) => m[1]).sort();
  assert.deepEqual(gated, Object.keys(book.cities).sort());
});

test("wind outage warning evaluates GFS gusts, caches, handles gaps/rollover, and never labels quiet days safe", async () => {
  const source = await fs.readFile("src/outage-warning.js", "utf8"),
    fetchCalls = [],
    makeForecastBody = (gusts, extra = {}) => ({
      latitude: -23.625,
      longitude: -46.5,
      daily_units: { wind_gusts_10m_max: "km/h" },
      daily: {
        time: ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"],
        wind_gusts_10m_max: gusts,
      },
      ...extra,
    }),
    sandbox = {
      window: {},
      URLSearchParams,
      Date,
      Intl,
      AbortSignal,
      fetch: async (url, opts) => {
        fetchCalls.push({ url, opts });
        return {
          ok: true,
          json: async () => makeForecastBody([28.0, 54.2, 31.4, 29.0]),
        };
      },
    };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  const factory = sandbox.window.geowatchOutageWarning,
    { parseConfig, forecastUrl, brazilDate, parseForecast, evaluate, renderResult } =
      factory.test;

  assert.throws(() => parseConfig({}));
  assert.throws(() => parseConfig({ year: 2024, cities: { bad: [40, 40] } }));
  assert.throws(() => parseConfig({ year: 2024, cities: { "3547809": [10, 40] } }));
  assert.throws(() =>
    parseForecast(makeForecastBody([25, 30, 35, 40], { daily_units: { wind_gusts_10m_max: "mp/h" } }), -23.67, -46.54),
  );
  assert.throws(() =>
    parseForecast(makeForecastBody([25, 30, 35, 40], { latitude: -10.0, longitude: -46.5 }), -23.67, -46.54),
  );
  assert.throws(() =>
    parseForecast({ daily_units: { wind_gusts_10m_max: "km/h" }, daily: { time: ["2026-12-30"], wind_gusts_10m_max: [null] } }),
  );

  // 01:30 UTC on Dec 31 is Dec 30 22:30 in America/Sao_Paulo
  const lateBrazilMs = Date.parse("2026-12-31T01:30:00Z");
  assert.equal(brazilDate(lateBrazilMs, 0), "2026-12-30");
  assert.equal(brazilDate(lateBrazilMs, 1), "2026-12-31");
  assert.equal(brazilDate(lateBrazilMs, 2), "2027-01-01");

  const gfsUrl = new URL(forecastUrl(-23.6737, -46.5432));
  assert.equal(gfsUrl.origin + gfsUrl.pathname, "https://api.open-meteo.com/v1/gfs");
  assert.equal(gfsUrl.searchParams.get("daily"), "wind_gusts_10m_max");
  assert.equal(gfsUrl.searchParams.get("models"), "gfs_seamless");
  assert.equal(gfsUrl.searchParams.get("wind_speed_unit"), "kmh");
  assert.equal(gfsUrl.searchParams.get("timezone"), "America/Sao_Paulo");
  assert.equal(gfsUrl.searchParams.get("forecast_days"), "4");

  const byDay = parseForecast(makeForecastBody([25.0, 50.4, 52.0, 29.0]), -23.6737, -46.5432);
  // Exact threshold equality (50.4 === 50.4) and tomorrow + day-after alerting (today quiet)
  const both = evaluate([50.4, 49.7], byDay, lateBrazilMs);
  assert.equal(both.active, true);
  assert.equal(both.incomplete, false);
  assert.equal(both.days.length, 3);
  assert.equal(both.days[0].lead, 0);
  assert.equal(both.days[0].alert, false);
  assert.equal(both.days[1].alert, true);
  assert.equal(both.days[2].alert, true);

  // Midnight rollover on storm day: 90 km/h on Dec 31 must stay active at Dec 31 00:05 BRT as "Today"
  const stormByDay = parseForecast(makeForecastBody([25.0, 90.0, 28.0, 26.0]), -23.6737, -46.5432);
  const beforeMidnight = evaluate([50.4, 49.7], stormByDay, Date.parse("2026-12-31T02:50:00Z")); // Dec 30 23:50 BRT
  const afterMidnight = evaluate([50.4, 49.7], stormByDay, Date.parse("2026-12-31T03:05:00Z")); // Dec 31 00:05 BRT
  assert.equal(beforeMidnight.active, true);
  assert.equal(beforeMidnight.days[1].alert, true); // Tomorrow (Dec 31)
  assert.equal(afterMidnight.active, true);
  assert.equal(afterMidnight.days[0].alert, true); // Today (Dec 31)

  // Day-2-only alert
  const day2Only = evaluate([60.0, 49.7], byDay, lateBrazilMs);
  assert.equal(day2Only.active, true);
  assert.equal(day2Only.days[0].alert, false);
  assert.equal(day2Only.days[1].alert, false);
  assert.equal(day2Only.days[2].alert, true);

  // Quiet across all three days
  const quiet = evaluate([60.0, 60.0], byDay, lateBrazilMs);
  assert.equal(quiet.active, false);
  assert.equal(quiet.incomplete, false);

  // Partial forecast (missing day 2) must NEVER claim all-clear for all three days
  const partialByDay = parseForecast(makeForecastBody([25.0, 31.0, null, null]), -23.6737, -46.5432);
  const partialQuiet = evaluate([50.4, 49.7], partialByDay, lateBrazilMs);
  assert.equal(partialQuiet.active, false);
  assert.equal(partialQuiet.incomplete, true);

  const partialActive = evaluate([30.0, 49.7], partialByDay, lateBrazilMs);
  assert.equal(partialActive.active, true);
  assert.equal(partialActive.incomplete, true);

  const ext = (u, label) => `<a href="${u}">${label}</a>`;
  const stamp = () => "Dec 30, 22:30 BRT";
  const enCtx = { t: (_pt, en) => en, locale: () => "en-US", stamp, ext, open: true };
  const ptCtx = { t: (pt, _en) => pt, locale: () => "pt-BR", stamp, ext, open: false };

  const bothEn = renderResult("3547809", 2024, both, lateBrazilMs, enCtx);
  assert.match(bothEn, /class="wind-alert"/);
  assert.doesNotMatch(bothEn, /class="medical"/);
  assert.match(bothEn, /Strong wind forecast\./);
  assert.match(bothEn, /most of these alerts pass without one/);
  assert.match(bothEn, /50\.4 km\/h<br>Day after tomorrow/);
  assert.match(bothEn, /9th highest of 347 archived 2024 days/);
  assert.match(bothEn, /<details class="projection" data-city="3547809" open>/);
  assert.match(bothEn, /Checked Dec 30, 22:30 BRT/);

  const afterMidnightEn = renderResult("3547809", 2024, afterMidnight, Date.parse("2026-12-31T03:05:00Z"), enCtx);
  assert.match(afterMidnightEn, /class="wind-alert"/);
  assert.match(afterMidnightEn, /Today \(Dec 31\) · 90 km\/h/);

  const quietEn = renderResult("3547809", 2024, quiet, lateBrazilMs, enCtx);
  assert.doesNotMatch(quietEn, /class="wind-alert"/);
  const quietVisibleEn = quietEn.split("<details")[0];
  assert.match(quietVisibleEn, /No strong-wind warning for today, tomorrow or the day after\./);
  assert.match(quietVisibleEn, /Most large outages happen without one\./);
  assert.match(quietEn, /Today uses the 1-day level so an active warning does not disappear at midnight/);
  assert.doesNotMatch(quietEn, /\bsafe\b|low risk/i);

  const partialQuietEn = renderResult("3547809", 2024, partialQuiet, lateBrazilMs, enCtx);
  assert.doesNotMatch(partialQuietEn, /for today, tomorrow or the day after/);
  assert.match(partialQuietEn, /No strong-wind warning for today or tomorrow; the forecast for the day after tomorrow is unavailable\./);
  assert.match(partialQuietEn, /Day after tomorrow \(Jan 1\): forecast unavailable/);

  const partialActiveEn = renderResult("3547809", 2024, partialActive, lateBrazilMs, enCtx);
  assert.match(partialActiveEn, /Strong wind forecast\./);
  assert.match(partialActiveEn, /The forecast for the day after tomorrow is unavailable\./);

  const quietPt = renderResult("3547809", 2024, quiet, lateBrazilMs, ptCtx);
  assert.match(quietPt.split("<details")[0], /Sem aviso de vento forte para hoje, amanhã ou depois\. A maioria das quedas grandes ocorre sem aviso\./);
  assert.doesNotMatch(quietPt, /\bsegur[oa]\b|baixo risco/i);

  // Stateful controller: privacy fetch, region gate, cache TTL, midnight BRT rollover, reset, invalid coords, loadBook retry
  let now = Date.parse("2026-12-31T02:45:00Z"); // 23:45 BRT Dec 30
  const updateIds = [];
  const book = { year: 2024, cities: { "3547809": [50.4, 49.7] } };
  const ctrl = factory({
    get: async () => book,
    t: (_pt, en) => en,
    locale: () => "en-US",
    stamp,
    ext,
    onUpdate: (id) => updateIds.push(id),
    now: () => now,
  });
  const settle = () => new Promise((r) => setImmediate(r));
  const santoAndre = { id: "3547809", lat: -23.6737, lng: -46.5432 };
  const fortaleza = { id: "2304400", lat: -3.7319, lng: -38.5267 };

  assert.equal(ctrl.show(santoAndre), "");
  await settle();
  assert.deepEqual(updateIds, [undefined]);
  assert.equal(ctrl.show(fortaleza), "");
  assert.equal(fetchCalls.length, 0);

  // First fetch for calibrated city
  assert.match(ctrl.show(santoAndre), /Loading wind forecast/);
  await settle();
  assert.equal(fetchCalls.length, 1);
  assert.equal(updateIds.at(-1), "3547809");
  assert.equal(fetchCalls[0].opts.credentials, "omit");
  assert.equal(fetchCalls[0].opts.referrerPolicy, "no-referrer");
  assert.match(ctrl.show(santoAndre), /Strong wind forecast\./);

  // Cached 10 min later on same BRT calendar day (23:55 BRT)
  now += 10 * 60000;
  assert.match(ctrl.show(santoAndre), /Strong wind forecast\./);
  assert.equal(fetchCalls.length, 1);

  // Midnight BRT rollover (00:05 BRT Dec 31 — only 20 min old, still inside 30m TTL!) must invalidate cache
  now += 10 * 60000;
  assert.match(ctrl.show(santoAndre), /Loading wind forecast/);
  await settle();
  assert.equal(fetchCalls.length, 2);

  // Manual reset clears cache immediately
  ctrl.reset();
  assert.match(ctrl.show(santoAndre), /Loading wind forecast/);
  await settle();
  assert.equal(fetchCalls.length, 3);

  // Invalid coordinates must never throw or permanently wedge pending
  const badCoordCtrl = factory({
    get: async () => book,
    t: (_pt, en) => en,
    locale: () => "en-US",
    stamp,
    ext,
    onUpdate: () => {},
    now: () => now,
  });
  badCoordCtrl.show(santoAndre);
  await settle();
  const badHtml = badCoordCtrl.show({ id: "3547809", lat: NaN, lng: -46.5 });
  assert.match(badHtml, /Forecast unavailable right now\./);
  badCoordCtrl.reset();
  assert.match(badCoordCtrl.show(santoAndre), /Loading wind forecast/);

  // loadBook failure notifies UI and renders "unavailable" instead of silent empty panel, then retries after backoff
  let bookAttempts = 0,
    bookUpdates = 0;
  const flakyBook = factory({
    get: async () => {
      bookAttempts++;
      if (bookAttempts === 1) throw Error("offline");
      return book;
    },
    t: (_pt, en) => en,
    locale: () => "en-US",
    stamp,
    ext,
    onUpdate: () => bookUpdates++,
    now: () => now,
  });
  assert.equal(flakyBook.show(santoAndre), "");
  await settle();
  assert.equal(bookAttempts, 1);
  assert.equal(bookUpdates, 1);
  assert.match(flakyBook.show(santoAndre), /Forecast unavailable right now\./);
  assert.equal(bookAttempts, 1, "honors 1-minute backoff on book failure");
  now += 61000;
  assert.equal(flakyBook.show(santoAndre), "");
  await settle();
  assert.equal(bookAttempts, 2);
  assert.equal(bookUpdates, 2);

  // City fetch failure backoff + reset override
  let failFetches = 0;
  const failing = factory({
    get: async () => book,
    fetchJson: async () => {
      failFetches++;
      throw Error("offline");
    },
    t: (_pt, en) => en,
    locale: () => "en-US",
    stamp,
    ext,
    onUpdate: () => {},
    now: () => now,
  });
  failing.show(santoAndre);
  await settle();
  failing.show(santoAndre);
  await settle();
  assert.equal(failFetches, 1);
  assert.match(failing.show(santoAndre), /Forecast unavailable right now\./);
  assert.equal(failFetches, 1, "does not hammer during 1-minute backoff");
  failing.reset();
  assert.match(failing.show(santoAndre), /Loading wind forecast/);
  await settle();
  assert.equal(failFetches, 2, "reset overrides failure backoff");
});

test("wind outage warning loads lazily only for the 34 cities, isolates cross-city updates, and never touches Worker or alerts", async () => {
  const app = await fs.readFile("src/app.js", "utf8"),
    html = await fs.readFile("src/index.html", "utf8"),
    css = await fs.readFile("src/style.css", "utf8");
  assert(!html.includes("outage-warning"));
  assert.equal(app.match(/\/outage-warning\.js/g).length, 1);
  assert.match(app, /!us && a\.k === "city" && a\.id \? outageWarn\(a\) : ""/);
  assert.match(css, /main \.wind-alert/);
  assert.equal(
    (await request("outage-warning.js")).headers.get("content-type"),
    "application/javascript; charset=UTF-8",
  );
  for (const file of [
    "src/feeds.mjs",
    "cloudflare/notify.mjs",
    "cloudflare/poll.mjs",
  ]) {
    const content = await fs.readFile(file, "utf8");
    assert(!content.includes("outage-warning"), file);
    assert(!content.includes("open-meteo"), file);
  }

  // Execute the real outageWarn + loadOutageWarn wiring from src/app.js in a VM
  const slice = app
    .slice(app.indexOf("const outageWarnCities = new Set("), app.indexOf("function powerInfo("))
    .replace(/\bimport\(/g, "loadMod(");
  let capturedOnUpdate = null,
    imported = 0,
    redrawn = 0;
  const ctx = {
    us: false,
    selected: { k: "city", id: "2304400" },
    stream: { signal: new AbortController().signal },
    Date,
    Set,
    String,
    $: () => null,
    get: async () => ({}),
    t: (_p, e) => e,
    locale: () => "en-US",
    stamp: () => "now",
    ext: (u, s) => s,
    detail: () => redrawn++,
    window: {},
    loadMod: async () => {
      imported++;
      ctx.window.geowatchOutageWarning = ({ onUpdate }) => {
        capturedOnUpdate = onUpdate;
        return { show: (c) => "shown:" + c.id, reset: () => {} };
      };
    },
  };
  vm.createContext(ctx);
  vm.runInContext(slice + ";this.outageWarn = outageWarn;", ctx);
  const settle = () => new Promise((r) => setImmediate(r));

  // Uncalibrated city (Fortaleza): zero dynamic import, zero redraw
  assert.equal(ctx.outageWarn({ id: "2304400" }), "");
  await settle();
  assert.equal(imported, 0);
  assert.equal(redrawn, 0);

  // Calibrated city (Santo Andre): imports once and redraws when still selected
  ctx.selected = { k: "city", id: "3547809" };
  assert.equal(ctx.outageWarn({ id: "3547809" }), "");
  await settle();
  assert.equal(imported, 1);
  assert.equal(redrawn, 1);
  assert.equal(ctx.outageWarn({ id: "3547809" }), "shown:3547809");

  // Switching to Fortaleza before Sao Paulo finishes must NOT clobber Fortaleza DOM
  ctx.selected = { k: "city", id: "2304400" };
  capturedOnUpdate("3550308");
  assert.equal(redrawn, 1);
  // Updating currently selected city DOES redraw
  ctx.selected = { k: "city", id: "3550308" };
  capturedOnUpdate("3550308");
  assert.equal(redrawn, 2);
});
