// Refresh from the same public observations that power the map. Normal builds stay offline.
import fs from "node:fs";
import assert from "node:assert/strict";
const out = {};
const file = "scripts/search/plants.json";
const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {};
for (const country of ["br", "us"]) {
  const response = await fetch(
    "https://raw.githubusercontent.com/Tokens4Humanity/geowatch/observations/" +
      country +
      ".json?schema=2",
    { signal: AbortSignal.timeout(30000) },
  );
  assert.ok(response.ok);
  const d = await response.json();
  assert.equal(d.country, country.toUpperCase());
  const existing = new Map(
    (previous[country]?.sites || []).map((r) => [r.id, r]),
  );
  const states = {},
    kinds = {},
    sites = [],
    counts = new Map();
  for (const [
    id,
    name,
    kind,
    state,
    place,
    mw,
    lat,
    lng,
    year,
    ,
    series,
    ,
    operator,
  ] of [...d.rows].sort((a, b) => b[5] - a[5])) {
    assert.ok(/^[A-Z]{2}$/.test(state) && Number.isFinite(mw));
    for (const [group, key] of [
      [states, state],
      [kinds, kind],
    ]) {
      const row = (group[key] ??= { count: 0, mw: 0 });
      row.count++;
      row.mw = Math.round((row.mw + mw) * 1000) / 1000;
    }
    // Individual history, major sites, nuclear, and representative plants of each type per state.
    const n = (counts.get(state + kind) || 0) + 1;
    counts.set(state + kind, n);
    const history = series === id && !d.labels[id] && d.history[id];
    if (
      !existing.has(id) &&
      n > 3 &&
      mw < 200 &&
      kind !== "nuclear" &&
      !history
    )
      continue;
    assert.ok(
      /^\d+$/.test(id) && name && Number.isFinite(lat) && Number.isFinite(lng),
    );
    const old = existing.get(id);
    const original = old?.urlName || old?.name;
    existing.delete(id);
    sites.push({
      id,
      name,
      urlName: original !== name ? original : undefined,
      kind,
      state,
      place,
      mw,
      lat,
      lng,
      year,
      operator,
      group: d.labels[series],
      history: history || undefined,
    });
  }
  if (existing.size)
    console.warn("Review removed plant URLs before publishing", [
      ...existing.keys(),
    ]);
  assert.ok(sites.length > 100 && d.times.length && d.asof);
  out[country] = { date: d.asof, times: d.times, states, kinds, sites };
  console.log(country, sites.length, "profiles");
}
fs.writeFileSync(
  "scripts/search/plants.json",
  JSON.stringify(out).replaceAll('},{"id":', '},\n{"id":') + "\n",
);
