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
  assert.match(app, /if \(us\)\s+\$\("#modes"\)\.insertAdjacentHTML/);
  assert.match(app, /if \(m === "weather"\) return toggleSky\(\);/);
  assert.match(
    style,
    /\.leaflet-weather-pane \{\s+z-index: 250;\s+pointer-events: none;/,
  );
  assert.equal(
    (await request("weather.js")).headers.get("content-type"),
    "application/javascript; charset=UTF-8",
  );
  const env = { window: {}, L: { latLngBounds: () => ({}) } };
  vm.runInNewContext(await fs.readFile("src/weather.js", "utf8"), env);
  const { frame, label, wait: pause } = env.window.geowatchWeather,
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

  const say = (facts, english = true) =>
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
  async function open(view, { tile = () => "load", index, ...start } = {}) {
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
          /N0Q-(\d+)\/(\d+)\/(\d+)\/(\d+)\.png(?:\?r=(\d+))?$/,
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
        if (this.tag === "img") size = 256;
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
          return served.some(([south, west, north, east]) =>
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
  );
  assert.deepEqual([800, 525, 500, 440, 345, 230].map(levelOf), [0, 1, 1, 2, 2, 3]);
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
