import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

export function harness() {
  const db = new DatabaseSync(":memory:");
  for (const name of [
    "0001_sources",
    "0006_river_retention",
    "0007_feed_history",
    "0008_fire_perimeters",
    "0009_earthquakes",
    "0010_rain",
    "0012_heat",
  ])
    db.exec(readFileSync("cloudflare/migrations/" + name + ".sql", "utf8"));
  const batches = [],
    store = new Map();
  // Reuse statements across the repeated ticks of the in-memory benchmark.
  const statements = new Map();
  const env = {
    DB: {
      prepare(sql) {
        if (!statements.has(sql)) statements.set(sql, db.prepare(sql));
        const statement = statements.get(sql);
        return {
          bind(...params) {
            return {
              first: () => statement.get(...params),
              run: () => ({ meta: statement.run(...params) }),
              all: () => ({ results: statement.all(...params) }),
            };
          },
        };
      },
    },
    POLL: {
      sendBatch: async (list) =>
        batches.push(
          list.flatMap((m) => {
            assert.ok(m.body.length <= 3);
            return m.body;
          }),
        ),
    },
    SNAPSHOTS: {
      delete: (key) => store.delete(key),
      put: (key, v) => store.set(key, v),
      get: (key) =>
        store.has(key)
          ? {
              json: () => JSON.parse(store.get(key)),
              text: () => store.get(key),
            }
          : null,
    },
  };
  return { db, env, batches, store };
}
