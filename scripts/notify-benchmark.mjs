import assert from "node:assert/strict";
import { matchEvents } from "../cloudflare/notify.mjs";
import { fixture } from "./signup-fixture.mjs";

const now = 1_800_000_000_000;
const pageSize = 40;
const cityCount = 100;
const areas = ["Centro", "Jardim Azul", "Vila Nova", "Zona Rural", "Sede"];
const cityId = (i) => String(8_000_000 + i);

function seed(db, size) {
  // Interleave cities by subscription ID and cycle through five areas per city.
  const settings = areas.flatMap((area) =>
    Array.from({ length: cityCount }, (_, i) =>
      JSON.stringify({
        country: "BR",
        topics: ["power"],
        lang: "pt",
        id: cityId(i),
        city: "City " + i,
        area,
      }),
    ),
  );
  const insert = db.prepare(
    `INSERT INTO subscriptions(id,contact,mailbox,country,settings,confirmed,removal)
     VALUES(?,?,'','BR',?,1,?)`,
  );
  db.exec("BEGIN");
  for (let i = 0; i < size; i++) {
    const id = "s" + String(i).padStart(7, "0");
    insert.run(id, id, settings[i % settings.length], id);
  }
  db.exec("COMMIT");
}

function snapshot(affected) {
  return {
    at: now,
    rows: Array.from({ length: cityCount }, (_, i) => ({
      id: cityId(i),
      company: "CPFL",
      t: now,
      n: i < affected ? 2 : 0,
      districts: i < affected ? [["Centro", 2]] : [],
    })),
  };
}

async function select(db, item, strategy, timing) {
  const start = performance.now();
  const targeted = strategy !== "country";
  const scopes = targeted
    ? item.rows.filter((r) => r.n > 0).map((r) => r.id)
    : [null];
  // Model notifyPage's keyset query and continuation, stopping before delivery.
  const page = db.prepare(
    `SELECT * FROM subscriptions WHERE country=? AND id>?
     AND EXISTS (SELECT 1 FROM json_each(settings,'$.topics') WHERE value=?)
     ${targeted ? "AND json_extract(settings,'$.id')=?" : ""}
     ORDER BY id LIMIT ${pageSize}`,
  );
  const recipients = new Set();
  const counts = { queries: 0, pages: 0, candidates: 0, matchCalls: 0 };
  for (const city of scopes) {
    let cursor = "";
    while (true) {
      const rows = page.all("BR", cursor, "power", ...(targeted ? [city] : []));
      counts.queries++;
      if (!rows.length) break;
      counts.pages++;
      counts.candidates += rows.length;
      // Only CPFL district matching, with a fixed snapshot, time, country and topic.
      const cache = strategy === "city+reuse" ? new Map() : null;
      for (const row of rows) {
        const s = JSON.parse(row.settings);
        const key = cache && JSON.stringify([s.id, s.city, s.area, s.lang]);
        let matched = cache?.get(key);
        if (matched === undefined) {
          counts.matchCalls++;
          matched = (await matchEvents("cpfl", item, s, now)).length > 0;
          cache?.set(key, matched);
        }
        if (matched) {
          assert.ok(!recipients.has(row.id), "duplicate recipient " + row.id);
          recipients.add(row.id);
        }
      }
      if (rows.length < pageSize) break;
      cursor = rows.at(-1).id;
    }
  }
  if (timing) counts.elapsedMs = Number((performance.now() - start).toFixed(3));
  return { strategy, ...counts, matches: recipients.size, recipients };
}

export async function benchmark(size, timing = false) {
  const { db } = fixture();
  try {
    seed(db, size);
    const scenarios = [];
    for (const affected of [1, cityCount]) {
      const item = snapshot(affected);
      const baseline = await select(db, item, "country", timing);
      scenarios.push({ affected, item, baseline });
    }
    // Keep the experimental index local and out of both baseline scans.
    db.exec(
      "CREATE INDEX by_city ON subscriptions(country,json_extract(settings,'$.id'),id)",
    );
    const results = [];
    for (const { affected, item, baseline } of scenarios) {
      const { recipients: expected, ...counts } = baseline;
      results.push({ size, affected, ...counts });
      for (const strategy of ["city", "city+reuse"]) {
        const { recipients, ...stats } = await select(db, item, strategy, timing);
        assert.equal(recipients.size, expected.size);
        for (const id of recipients)
          assert.ok(expected.has(id), `${strategy} selected unexpected recipient ${id}`);
        results.push({ size, affected, ...stats });
      }
    }
    return results;
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  const results = [];
  for (const size of [10_000, 100_000, 1_000_000])
    results.push(...(await benchmark(size, process.argv.includes("--timing"))));
  if (process.argv.includes("--json")) console.log(JSON.stringify(results, null, 2));
  else console.table(results);
}
