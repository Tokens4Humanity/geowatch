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
  assert.equal(states.features.length, 27);
  assert.equal(cities["3550308"][0], "São Paulo");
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
          "/api/usalert",
        ]
      : [
          "/cities.json",
          "/states.json",
          "/brazil.json",
          "/directory.json",
          "/api/fire",
          "/api/river",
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
  const code = await fs.readFile(new URL("../src/feeds.mjs", import.meta.url), "utf8");
  const check = vm.runInNewContext(code.split("export {")[0] + ";plausibleFire");
  const triangle = [[[40, -100], [40.2, -100], [40, -99.8]]];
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
test("plant lookups are limited to the two public country files", async () => {
  const { plantSnapshot } = await import("../worker/cloud.mjs");
  assert.equal((await plantSnapshot("plants-elsewhere")).status, 404);
  assert.equal((await request("api/plants-de")).status, 404);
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
