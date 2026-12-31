import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { area, readExtent, inundation } from "../src/inundation.js";

const hour = 3600000, run = Date.parse("2026-12-31T06:00:00Z"),
  now = run + 7 * hour,
  view = (west, south, east, north) => ({
    getWest: () => west, getSouth: () => south,
    getEast: () => east, getNorth: () => north,
  }),
  pilot = [-75.36, 38.37, -75.29, 38.41],
  piece = (x) => ({
    type: "Feature",
    properties: { feature_id: "8401303", reference_time: "2026-12-31 06:00:00" },
    geometry: {
      type: "Polygon",
      coordinates: [[[x, 38.38], [x, 38.39], [x + 0.01, 38.39], [x, 38.38]]],
    },
  }),
  extent = (...features) => ({ type: "FeatureCollection", features });

test("the flood model requests only the visible part of the Maryland pilot", () => {
  assert.deepEqual(area(view(-125, 25, -66, 49)), pilot);
  assert.deepEqual(area(view(-76, 38.38, -75.33, 39)), [-75.36, 38.38, -75.33, 38.41]);
  assert.equal(area(view(-124, 41, -120, 45)), null);
  assert.equal(area(view(-75.29, 38.37, -75.2, 38.4)), null);
});

test("distinct pieces of one reach survive duplicate rows without changing geometry", () => {
  const a = piece(-75.33), b = piece(-75.32);
  b.geometry = { type: "MultiPolygon", coordinates: [b.geometry.coordinates] };
  assert.deepEqual(readExtent(extent(a, structuredClone(a), b), now),
    { state: "ready", run, features: [a, b] });
});

test("empty, failed, incomplete, future and stale forecasts stay distinct", () => {
  const row = piece(-75.33), ok = extent(row),
    later = piece(-75.32), broken = piece(-75.31);
  later.properties.reference_time = "2026-12-31 12:00:00";
  broken.geometry.coordinates[0].pop();
  assert.deepEqual(readExtent(extent(), now), { state: "empty" });
  const invalidTime = extent({ properties: { reference_time: ["2026-12-31 06:00:00"] } });
  for (const data of [null, {}, { ...extent(), error: {} }, extent({}), invalidTime])
    assert.deepEqual(readExtent(data, now), { state: "failed" });
  for (const data of [
    { ...extent(), exceededTransferLimit: true },
    { ...ok, exceededTransferLimit: true }, extent(row, later),
    extent(row, broken), extent(row, { ...row, geometry: null }),
  ]) assert.deepEqual(readExtent(data, now), { state: "partial" });
  assert.deepEqual(readExtent(ok, run - 1), { state: "failed" });
  assert.deepEqual(readExtent(ok, run + 13 * hour), { state: "stale" });
  row.properties.reference_time = "2026-02-31 00:00:00";
  assert.deepEqual(readExtent(ok, now), { state: "failed" });
});

function open(t, fetch, bounds = view(...pilot)) {
  const children = Array.from({ length: 7 }, () => ({})),
    panel = { children, querySelectorAll: () => children.slice(4), remove() {} },
    events = new Map(), map = {
      getBounds: () => bounds, getZoom: () => 14,
      getPane: () => ({ style: {} }),
      latLngToLayerPoint: ([y, x]) => ({ x, y }),
      on(k, f) { events.set(k, f); return this; },
      off(k) { events.delete(k); return this; },
    },
    layer = {
      rows: [], addTo() { return this; }, remove() { this.clearLayers(); },
      clearLayers() { this.rows = []; }, addData(rows) { this.rows = rows; },
    };
  const doc = globalThis.document = {
    hidden: false, createElement: () => panel, querySelector: () => ({ before() {} }),
    addEventListener: (k, f) => events.set(k, f),
    removeEventListener: (k) => events.delete(k),
  };
  globalThis.L = {
    canvas: () => ({ remove() {} }), geoJSON: () => layer,
    rectangle: () => ({ addTo() {}, remove() {} }),
  };
  t.mock.method(globalThis, "fetch", fetch);
  t.mock.method(Date, "now", () => now);
  const control = inundation(map, {
    t: (_, en) => en, stamp: (n) => new Date(n).toISOString(),
    num: String, gauge: () => ({ t: now - 900000, stage: 11.41 }),
  });
  t.after(() => {
    control.remove();
    delete globalThis.L;
    delete globalThis.document;
  });
  return { children, layer, events, doc, control };
}

test("the pilot names the forecast window separately from the point reading", async (t) => {
  const row = piece(-75.33), calls = [],
    { children, layer, events, doc } = open(t, async (url, init) => {
      calls.push({ url: new URL(url), init });
      return Response.json(extent(row));
    });
  await setImmediate();
  assert.equal(calls.length, 1);
  const [{ url, init }] = calls;
  assert.equal(url.host, "maps.water.noaa.gov");
  assert.match(url.pathname, /mrf_nbm_5day_max_inundation_extent/);
  assert.equal(url.searchParams.get("geometry"), pilot.join(","));
  assert.equal(url.searchParams.get("spatialRel"), "esriSpatialRelIntersects");
  assert.equal(init.credentials, "omit");
  assert.equal(init.referrerPolicy, "no-referrer");
  assert.deepEqual(layer.rows, [row]);
  assert.match(children[1].textContent, /2026-12-31T06:00:00.000Z\n.*2027-01-05T06:00:00.000Z/);
  assert.match(children[4].textContent, /Observed at WLRM2 · 11.41 ft · 2026-12-31T12:45/);
  assert.match(children[5].textContent, /Official NWS warnings/);
  doc.hidden = true;
  events.get("visibilitychange")();
  assert.deepEqual(layer.rows, []);
  doc.hidden = false;
  events.get("visibilitychange")();
  assert.deepEqual(layer.rows, [row]);
  assert.equal(calls.length, 1);
});

test("outside the pilot, no model request is made", async (t) => {
  let n = 0;
  const { children } = open(t, () => { n++; }, view(-124, 41, -120, 45));
  assert.equal(n, 0);
  assert.match(children[1].textContent, /Outside the pilot/);
});

test("HTTP errors never look like an empty forecast", async (t) => {
  const { children, layer } = open(t, () => new Response(null, { status: 503 }));
  await setImmediate();
  assert.match(children[1].textContent, /unavailable/);
  assert.deepEqual(layer.rows, []);
});

test("a late response cannot restore the model after it is switched off", async (t) => {
  const { promise, resolve } = Promise.withResolvers();
  let signal;
  const { control, events, layer } = open(t, (_, init) => {
    signal = init.signal;
    return promise;
  });
  control.remove();
  assert(signal.aborted);
  assert.equal(events.size, 0);
  resolve(Response.json(extent(piece(-75.33))));
  await setImmediate();
  assert.deepEqual(layer.rows, []);
});

test("a map resize cancels an older query even without a movestart event", { timeout: 5000 }, async (t) => {
  const box = view(...pilot), first = Promise.withResolvers(), second = Promise.withResolvers();
  let signal;
  const { events, layer, children } = open(t, (url, init) => {
    if (!signal) {
      signal = init.signal;
      return first.promise;
    }
    second.resolve(new URL(url));
    return Response.json(extent());
  }, box);
  box.getWest = () => -75.32;
  events.get("moveend")();
  first.resolve(Response.json(extent(piece(-75.33))));
  assert(signal.aborted);
  await setImmediate();
  assert.deepEqual(layer.rows, []);
  const url = await second.promise;
  assert.equal(url.searchParams.get("geometry"), "-75.32,38.37,-75.29,38.41");
  await setImmediate();
  assert.deepEqual(layer.rows, []);
  assert.match(children[1].textContent, /No extent returned/);
});

test("partial HTTP responses never supply a forecast window", async (t) => {
  const { children, layer } = open(t, () => Response.json(extent(piece(-75.33)), { status: 206 }));
  await setImmediate();
  assert.match(children[1].textContent, /Incomplete/);
  assert.deepEqual(layer.rows, []);
});

test("returning after a run expires clears the extent and the old reading", async (t) => {
  const { children, events, layer } = open(t, () => Response.json(extent(piece(-75.33))));
  await setImmediate();
  assert.equal(layer.rows.length, 1);
  assert.match(children[4].textContent, /11.41 ft/);
  Date.now.mock.mockImplementation(() => run + 13 * hour);
  events.get("visibilitychange")();
  assert.deepEqual(layer.rows, []);
  await setImmediate();
  assert.match(children[1].textContent, /out of date/);
  assert.doesNotMatch(children[4].textContent, /11.41 ft/);
  assert.deepEqual(layer.rows, []);
});
