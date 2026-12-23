import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {
  schedule,
  pollOne,
  snapshot,
  retrySeconds,
} from "../cloudflare/poll.mjs";
import { origins, usOrigins } from "../worker/cloud.mjs";

function harness() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("cloudflare/migrations/0001_sources.sql", "utf8"));
  const batches = [],
    store = new Map();
  const env = {
    DB: {
      prepare(sql) {
        const statement = db.prepare(sql);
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
        store.has(key) ? { json: () => JSON.parse(store.get(key)) } : null,
    },
  };
  return { db, env, batches, store };
}
test("D1 registry covers every feed once even on overlapping cron ticks", async () => {
  const { env, batches } = harness();
  await Promise.all([schedule(env, 1000), schedule(env, 1000)]);
  assert.deepEqual(
    batches
      .flat()
      .map((j) => j.id)
      .sort(),
    Object.keys({ ...origins, ...usOrigins }).sort(),
  );
});
test("duplicate delivery, parser failure, expiry and recovery", async () => {
  const { env, batches, store } = harness();
  let t = 1000,
    now = () => t;
  const fetch = async () => ({ at: t * 1000, rows: [{ n: 2 }] });
  const due = async () => {
    await schedule(env, t);
    return batches.at(-1).find((r) => r.id === "uspower");
  };
  const job = await due();
  assert.equal(await pollOne(env, job, fetch, now), "published");
  assert.equal(await pollOne(env, job, fetch, now), "skipped");
  assert.equal(store.size, 1);
  t += 300;
  assert.equal(
    await pollOne(env, await due(), async () => ({ error: true }), now),
    "failed",
  );
  assert.equal((await snapshot(env, "uspower", t)).delayed, true);
  assert.equal(await snapshot(env, "uspower", 1900), null);
  t += retrySeconds(0);
  assert.equal(await pollOne(env, await due(), fetch, now), "published");
  assert.equal((await snapshot(env, "uspower", t)).delayed, undefined);
  assert.equal(store.size, 1);
  assert.equal(retrySeconds(20), 3600);
});
test("a slow job cannot publish over its replacement", async () => {
  const { env, batches } = harness();
  let t = 1000;
  await schedule(env, t);
  const job = batches.flat().find((j) => j.id === "usalert");
  const result = await pollOne(
    env,
    job,
    async () => {
      t += 310;
      await schedule(env, t);
      const next = batches.at(-1).find((j) => j.id === "usalert");
      await pollOne(
        env,
        next,
        async () => ({ at: 1310000, rows: [2] }),
        () => t,
      );
      return { at: 1000000, rows: [1] };
    },
    () => t,
  );
  assert.equal(result, "superseded");
  assert.deepEqual((await snapshot(env, "usalert", t)).rows, [2]);
});
test("2,904 simulated due rows are drained in bounded batches without network access", async () => {
  const { env, db, batches } = harness();
  db.exec("DELETE FROM sources");
  const add = db.prepare(
    "INSERT INTO sources(id,interval_s,max_age_s) VALUES(?,600,1200)",
  );
  for (let i = 0; i < 2904; i++) add.run(String(i));
  for (let i = 0; i < 8; i++) {
    const start = batches.length;
    await schedule(env, 5000 + i * 60);
    assert.ok(batches.length - start <= 4);
    for (const entry of batches.slice(start).flat())
      await pollOne(
        env,
        entry,
        async () => ({ at: 5000000, rows: [] }),
        () => 5000 + i * 60,
      );
  }
  assert.ok(batches.every((b) => b.length <= 100));
  assert.equal(batches.flat().length, 2904);
  assert.equal(new Set(batches.flat().map((b) => b.id)).size, 2904);
});

import { deliverAlert } from "../cloudflare/email.mjs";
test("Cloudflare email stays disabled and consumes at most the allocated slots", async () => {
  const { env, db } = harness();
  db.exec(readFileSync("cloudflare/migrations/0002_email.sql", "utf8"));
  const mail = {
    to: "pilot@example.org",
    subject: "Geowatch",
    text: "Test only",
    expires: Date.now() + 50000,
  };
  const sent = [];
  env.EMAIL = { send: async (m) => sent.push(m) };
  assert.equal(await deliverAlert(env, mail), "disabled");
  env.EMAIL_ENABLED = "true";
  assert.equal(await deliverAlert(env, mail), "no-budget");
  db.exec(
    "INSERT INTO email_budget VALUES (1,unixepoch()-1,unixepoch()+3600,1,0)",
  );
  await assert.rejects(
    deliverAlert(env, { ...mail, to: ["a@example.org", "b@example.org"] }),
  );
  assert.equal(await deliverAlert(env, { ...mail, expires: 1 }), "expired");
  assert.deepEqual(
    await Promise.all([deliverAlert(env, mail), deliverAlert(env, mail)]),
    ["accepted", "no-budget"],
  );
  assert.equal(sent.length, 1);
  assert.throws(() => db.exec("UPDATE email_budget SET allowance=3001"));
  db.exec("UPDATE email_budget SET starts=1,ends=10,allowance=2");
  assert.equal(await deliverAlert(env, mail), "no-budget");
});
