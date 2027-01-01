import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { harness } from "./poll-harness.mjs";
import { benchmark } from "./poll-benchmark.mjs";
import {
  schedule,
  pollOne,
  snapshot,
  history,
  activeCount,
  retrySeconds,
} from "../cloudflare/poll.mjs";
import preview from "../worker/index.js";
import { collect, origins, usOrigins } from "../worker/cloud.mjs";

test("D1 registry covers every feed once even on overlapping cron ticks", async () => {
  const { env, batches } = harness();
  await Promise.all([schedule(env, 1000), schedule(env, 1000)]);
  assert.deepEqual(
    batches
      .flat()
      .map((j) => j.id)
      .sort(),
    Object.keys({ ...origins, ...usOrigins })
      .filter((id) => id !== "rain")
      .sort(),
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
const hour = 3600;
const capEntry = (
  id,
  sent,
  hours,
  { type = "Alert", reference = "", source = id, shift = 0, event = "flood" } = {},
) =>
  `<entry><identifier>${id}</identifier><status>Actual</status><scope>Public</scope><msgType>${type}</msgType><sent>${new Date(sent * 1000).toISOString()}</sent><senderName>${source}</senderName><event>${event}</event><expires>${new Date((sent + hours * hour) * 1000).toISOString()}</expires><references>${reference}</references><polygon>-20,${-40 - shift} -21,${-41 - shift} -21,${-40 - shift} -20,${-40 - shift}</polygon></entry>`;
async function alertPolls(run) {
  const { env, batches, db, store } = harness(),
    original = globalThis.fetch,
    clock = Date.now;
  const poll = async (t, ...entries) => {
    Date.now = () => t * 1000;
    db.exec("UPDATE sources SET due=0,lease_until=0");
    await schedule(env, t);
    const job = batches.at(-1).find((j) => j.id === "alert");
    globalThis.fetch = async () =>
      new Response("<feed>" + entries.join("") + "</feed>");
    const result = await pollOne(env, job, collect, () => t);
    if (result !== "published") return result;
    return (await snapshot(env, "alert", t)).rows.map(
      (r) => r.id + (r.kept ? " kept" : ""),
    );
  };
  try {
    await run(poll, { db, store });
  } finally {
    globalThis.fetch = original;
    Date.now = clock;
  }
}
const start = Date.parse("2026-12-25T15:00:00Z") / 1000;
test("a valid warning outlives the 12 hours Civil Defense keeps it in the feed", () =>
  alertPolls(async (poll) => {
    const entry = capEntry;
    let t;
    const long = entry("long", start, 34),
      short = entry("short", start, 13),
      gone = entry("gone", start + 6 * hour, 34),
      late = entry("late", start + 7 * hour, 40);
    t = start + 8 * hour;
    assert.deepEqual(await poll(t, long, short, gone, late), ["long", "short", "gone", "late"]);
    t = start + 12 * hour + 120;
    assert.deepEqual(await poll(t, late), ["late", "long kept", "short kept"]);
    t = start + 14 * hour;
    assert.deepEqual(await poll(t, late), ["late", "long kept"]);
    t = start + 20 * hour;
    assert.deepEqual(await poll(t), ["late kept", "long kept"]);
    const cancel = entry("c", t, 5, { type: "Cancel", reference: "CENAD,long,2026-12-25T12:00:00-03:00" });
    assert.deepEqual(await poll(t, cancel), ["late kept"]);
    assert.deepEqual(await poll(t), ["late kept"]);
    t = start + 47 * hour;
    assert.deepEqual(await poll(t), []);
    t = start + 48 * hour;
    const stuck = entry("stuck", t, 9000);
    assert.deepEqual(await poll(t, stuck), ["stuck"]);
    t += 6.9 * 24 * hour;
    assert.deepEqual(await poll(t), ["stuck kept"]);
    t += 0.2 * 24 * hour;
    assert.deepEqual(await poll(t), []);
  }));
test("a warning is kept only from 11 hours 45 minutes and never listed twice", () =>
  alertPolls(async (poll) => {
    const a = capEntry("a", start, 34),
      b = capEntry("b", start + 0.1 * hour, 34);
    assert.deepEqual(await poll(start + 11.6 * hour, a, b), ["a", "b"]);
    assert.deepEqual(await poll(start + 11.7 * hour, b), ["b"]);
    await poll(start + 11.72 * hour, a, b);
    assert.deepEqual(await poll(start + 11.8 * hour, b), ["b", "a kept"]);
    assert.deepEqual(await poll(start + 11.9 * hour, a, b), ["a", "b"]);
    assert.deepEqual(await poll(start + 12.2 * hour), ["a kept", "b kept"]);
    assert.deepEqual(await poll(start + 12.3 * hour, a), ["a", "b kept"]);
  }));
test("a renewed warning replaces the kept one only for the same area and at least as long", () =>
  alertPolls(async (poll) => {
    const source = "office",
      old = capEntry("old", start, 34, { source });
    const next = (id, hours, more) =>
      capEntry(id, start + 5 * hour, hours, { source, ...more });
    const early = start + 11.9 * hour,
      late = start + 12.2 * hour;
    for (const [other, keeps] of [
      [next("same", 29), false],
      [next("shorter", 20), true],
      [next("elsewhere", 29, { shift: 1 }), true],
      [next("office2", 29, { source: "office2" }), true],
      [next("heat", 29, { event: "heat" }), true],
    ]) {
      await poll(early, old, other);
      assert.equal((await poll(late, other)).includes("old kept"), keeps);
      assert.equal((await poll(late)).includes("old kept"), keeps);
      await poll(start + 60 * hour);
    }
    const later = next("later", 29);
    await poll(early, old, later);
    assert.deepEqual(await poll(start + 17.2 * hour), ["later kept"]);
  }));
test("an unreadable or missing previous snapshot does not block new warnings", () =>
  alertPolls(async (poll, { store }) => {
    const a = capEntry("a", start, 34),
      b = capEntry("b", start + 6 * hour, 34);
    for (const bad of ["{", "null", '{"rows":1}', '{"rows":[null]}', null]) {
      await poll(start + 11.9 * hour, a, b);
      for (const key of store.keys())
        bad === null ? store.delete(key) : store.set(key, bad);
      assert.deepEqual(await poll(start + 12.2 * hour, b), ["b"]);
    }
    await poll(start + 11.9 * hour, a, b);
    const get = store.get;
    store.get = () => {
      throw Error("R2");
    };
    assert.equal(await poll(start + 12.2 * hour, b), "failed");
    store.get = get;
    assert.deepEqual(await poll(start + 12.3 * hour, b), ["b", "a kept"]);
  }));
test("the standalone preview keeps the same warnings and the panel says so", async () => {
  const original = globalThis.fetch,
    clock = Date.now;
  const load = async (t, ...entries) => {
    Date.now = () => t * 1000;
    globalThis.fetch = async () =>
      new Response("<feed>" + entries.join("") + "</feed>");
    const res = await preview.fetch(new Request("http://localhost/api/alert"));
    return (await res.json()).rows.map((r) => r.id + (r.kept ? " kept" : ""));
  };
  try {
    const a = capEntry("a", start, 34);
    assert.deepEqual(await load(start + 11.9 * hour, a), ["a"]);
    assert.deepEqual(await load(start + 12.2 * hour), ["a kept"]);
    assert.deepEqual(await load(start + 34.1 * hour), []);
  } finally {
    globalThis.fetch = original;
    Date.now = clock;
  }
  assert.match(
    readFileSync("src/app.js", "utf8"),
    /a\.kept\s*\?\s*t\(\s*"Este aviso saiu do feed oficial/,
  );
});
test("history keeps one count per half hour in a fixed one-day ring", async () => {
  const { env, db, batches } = harness();
  const start = 1800 * 1000;
  const poll = async (t, n) => {
    db.exec("UPDATE sources SET due=0,lease_until=0");
    await schedule(env, t);
    return pollOne(
      env,
      batches.at(-1).find((j) => j.id === "usfire"),
      async () => ({ at: t * 1000, rows: Array(n).fill({}) }),
      () => t,
    );
  };
  await poll(start, 3);
  await poll(start + 600, 9);
  await poll(start + 3600, 5);
  let feed = await history(env, true, start + 3700);
  assert.equal(feed.from, (start + 3600 - 47 * 1800) * 1000);
  assert.equal(feed.series.usfire.length, 48);
  assert.deepEqual(feed.series.usfire.slice(-3), [3, null, 5]);
  assert.deepEqual((await history(env, false, start + 3700)).series, {});
  for (let i = 3; i < 120; i++) await poll(start + i * 1800, i);
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM feed_history").get().n,
    48,
  );
  feed = await history(env, true, start + 119 * 1800);
  assert.deepEqual(
    feed.series.usfire,
    Array.from({ length: 48 }, (_, i) => 72 + i),
  );
  assert.deepEqual((await history(env, true, start + 300 * 1800)).series, {});
  // A missing table during a rolling release must not block the live feed.
  db.exec("DROP TABLE feed_history");
  assert.equal(await poll(start + 121 * 1800, 1), "published");
});
test("history counts events, not every station or unaffected town", () => {
  assert.equal(activeCount("river", [{ rank: 0 }, { rank: 1 }, { rank: 2 }]), 1);
  assert.equal(activeCount("sp", [{ n: 0 }, { n: 7 }]), 1);
  assert.equal(activeCount("alert", [{}, {}]), 2);
  const day = [{ t: 86400001 }, { t: 86400000 }, { t: 1 }];
  assert.equal(activeCount("usquake", day, 172800), 1);
});
test("the earthquake poll reads one USGS feed and stores a rolling 24-hour list and day count", async () => {
  const { db, env, batches } = harness();
  const feed = JSON.parse(
    readFileSync("scripts/fixtures/usquake.json", "utf8"),
  );
  const shift = Date.now() - feed.metadata.generated;
  feed.metadata.generated += shift;
  for (const f of feed.features) f.properties.time += shift;
  for (const [id, lat] of [
    ["south270", 16.47],
    ["south330", 15.93],
  ]) {
    const f = structuredClone(feed.features[2]);
    f.id = id;
    f.geometry.coordinates = [-155.68, lat, 10];
    feed.features.push(f);
    feed.metadata.count++;
  }
  const seen = [],
    { fetch } = globalThis;
  globalThis.fetch = async (url) => {
    seen.push(url);
    return new Response(JSON.stringify(feed));
  };
  try {
    const now = Math.floor(Date.now() / 1000) + 21600;
    await schedule(env, now);
    const job = batches.flat().find((j) => j.id === "usquake");
    assert.equal(await pollOne(env, job, collect, () => now), "published");
    const { rows } = await snapshot(env, "usquake", now);
    assert.equal(rows.length, 4);
    assert.ok(rows.some((r) => r.id === "south270"));
    const recent = rows.filter((r) => r.t > (now - 86400) * 1000).length;
    assert.equal(recent, 3);
    assert.equal(
      db.prepare("SELECT n FROM feed_history WHERE source='usquake'").get().n,
      recent,
    );
  } finally {
    globalThis.fetch = fetch;
  }
  assert.equal(
    seen.join(),
    "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson",
  );
  const row = db
    .prepare("SELECT interval_s,max_age_s FROM sources WHERE id='usquake'")
    .get();
  assert.equal(row.interval_s + "/" + row.max_age_s, "300/900");
});
test("perimeter outlines are published without a history count", async () => {
  const { env, db, batches } = harness();
  await schedule(env, 1800000);
  for (const id of ["usfire", "usfireperimeter"])
    assert.equal(
      await pollOne(
        env,
        batches.at(-1).find((j) => j.id === id),
        async () => ({ at: 1800000000, rows: [{}, {}] }),
        () => 1800000,
      ),
      "published",
    );
  assert.deepEqual(
    db
      .prepare("SELECT source,n FROM feed_history")
      .all()
      .map((r) => r.source + " " + r.n),
    ["usfire 2"],
  );
  assert.deepEqual(Object.keys((await history(env, true, 1800000)).series), [
    "usfire",
  ]);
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

test("recurring polls exclude warmup and measure each source separately", async () => {
  const baseline = await benchmark(0);
  assert.equal(baseline.synthetic.p95GapSeconds, null);
  assert.equal(baseline.synthetic.maxGapSeconds, null);
  assert.equal(baseline.feeds.rain, undefined);
  for (const id of ["alert", "usalert"]) {
    assert.deepEqual(baseline.feeds[id], {
      targetSeconds: 120,
      polls: 30,
      latePolls: 0,
      unavailableSourceMinutes: 0,
      p95GapSeconds: 120,
      maxGapSeconds: 120,
    });
  }
  const staggered = await benchmark(5);
  assert.equal(staggered.polls - baseline.polls, 60);
  assert.equal(staggered.synthetic.polls, 60);
  assert.equal(staggered.synthetic.p95GapSeconds, 300);
  assert.equal(staggered.synthetic.latePolls, 0);
});

test("only eligible warnings take slots from the oldest jobs", async () => {
  const { db, env, batches } = harness();
  try {
    db.exec("DELETE FROM sources WHERE id NOT IN ('alert','usalert')");
    const add = db.prepare(
      "INSERT INTO sources(id,interval_s,max_age_s,due) VALUES(?,300,900,?)",
    );
    for (let i = 0; i < 500; i++) add.run("source-" + i, i);
    for (const [condition, expected] of [
      ["due=1000", ["alert", "usalert"]],
      ["due=1000,enabled=(id='usalert')", ["usalert"]],
      ["due=1000+(id='usalert')", ["alert"]],
      ["due=1000,lease_until=1001", []],
    ]) {
      batches.length = 0;
      db.exec("UPDATE sources SET enabled=1,lease_until=0");
      db.exec("UPDATE sources SET " + condition + " WHERE id IN ('alert','usalert')");
      await schedule(env, 1000);
      const ids = batches.flat().map(({ id }) => id);
      assert.deepEqual(ids.slice(0, expected.length).sort(), expected);
      assert.equal(ids.length, 400);
      assert.deepEqual(new Set(ids), new Set([
        ...expected,
        ...Array.from({ length: 400 - expected.length }, (_, i) => "source-" + i),
      ]));
    }
  } finally {
    db.close();
  }
});

test("recurring overload accounts for every dispatch within the minute cap", async () => {
  const { feeds, synthetic, polls, peakPerMinute } = await benchmark(2904);
  assert.equal(peakPerMinute, 400);
  assert.equal(polls, 60 * 400);
  const registered = Object.values(feeds).reduce(
    (sum, row) => sum + row.polls,
    0,
  );
  assert.equal(registered + synthetic.polls, polls);
  for (const id of ["alert", "usalert"]) {
    assert.equal(feeds[id].polls, 30);
    assert.equal(feeds[id].p95GapSeconds, 120);
    assert.equal(feeds[id].maxGapSeconds, 120);
    assert.equal(feeds[id].latePolls, 0);
  }
  assert.equal(synthetic.unavailableSourceMinutes, 0);
  assert.ok(synthetic.p95GapSeconds <= 480);
  assert.ok(synthetic.latePolls > 0);
  assert.ok(synthetic.p95GapSeconds > synthetic.targetSeconds);
  assert.ok(synthetic.maxGapSeconds >= synthetic.p95GapSeconds);
});

import { deliverAlert } from "../cloudflare/email.mjs";
test("Cloudflare email stays disabled and consumes at most the allocated slots", async () => {
  const { env, db } = harness();
  db.exec(readFileSync("cloudflare/migrations/0002_email.sql", "utf8"));
  db.exec(
    readFileSync("cloudflare/migrations/0003_email_attempts.sql", "utf8"),
  );
  const mail = {
    deliveryId: "fixture-alert-12345",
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
    ["accepted", "duplicate"],
  );
  assert.equal(sent.length, 1);
  assert.throws(() => db.exec("UPDATE email_budget SET allowance=3001"));
  db.exec("UPDATE email_budget SET starts=1,ends=10,allowance=2");
  assert.equal(
    await deliverAlert(env, { ...mail, deliveryId: "fixture-alert-12346" }),
    "no-budget",
  );
});

function mailHarness() {
  const { env, db } = harness();
  for (const name of ["0002_email", "0003_email_attempts"])
    db.exec(readFileSync("cloudflare/migrations/" + name + ".sql", "utf8"));
  const sent = [],
    backup = [];
  Object.assign(env, {
    EMAIL_ENABLED: "true",
    RESEND_ENABLED: "true",
    RESEND_API_KEY: "fake-key",
    EMAIL: { send: async (m) => sent.push(m) },
  });
  db.exec(
    "INSERT INTO email_budget VALUES (1,unixepoch()-10,unixepoch()+3600,3000,0)",
  );
  db.exec(
    "INSERT INTO resend_budget VALUES (1,unixepoch()-10,unixepoch()+3600,3000,0)",
  );
  const send = (
    i,
    request = async (url, o) => {
      assert.equal(url, "https://api.resend.com/emails");
      assert.equal(
        o.headers["Idempotency-Key"],
        "geowatch/unique-delivery-id-" + i,
      );
      const msg = JSON.parse(o.body);
      assert.equal(msg.from, "Geowatch <alerts@geowatch.cc>");
      backup.push(msg);
      return Response.json({ id: "mock" });
    },
  ) =>
    deliverAlert(
      env,
      {
        deliveryId: "unique-delivery-id-" + i,
        to: "fixture@example.org",
        subject: "test",
        text: "test",
        expires: Date.now() + 60000,
      },
      request,
    );
  return { env, db, sent, backup, send };
}
test("reserve at most 200 primary and 100 backup attempts across concurrent sends", async () => {
  const { db, sent, backup, send } = mailHarness();
  const outcomes = await Promise.all(
    Array.from({ length: 301 }, (_, i) => send(i)),
  );
  assert.equal(sent.length, 200);
  assert.deepEqual(sent[0].from, {
    email: "alerts@geowatch.cc",
    name: "Geowatch",
  });
  assert.equal(backup.length, 100);
  assert.equal(outcomes[300], "quota");
  assert.equal(await send(201), "duplicate");
  assert.equal(
    db.prepare("select reserved from resend_budget").get().reserved,
    100,
  );
  assert.equal(
    db.prepare("select reserved from email_budget").get().reserved,
    200,
  );
  db.exec(
    "update email_attempts set cloudflare_at=unixepoch()-86401 where cloudflare_at is not null",
  );
  assert.equal(await send(302), "accepted");
});
test("fall back only on confirmed Cloudflare quota rejection or allocated cycle exhaustion", async () => {
  const { env, db, backup, send } = mailHarness();
  env.EMAIL.send = async () => {
    throw Object.assign(Error("limit"), { code: "E_DAILY_LIMIT_EXCEEDED" });
  };
  assert.equal(await send(1), "accepted-backup");
  assert.equal(await send(1), "duplicate");
  for (const code of [
    "E_SENDER_NOT_VERIFIED",
    "E_RECIPIENT_NOT_ALLOWED",
    "E_RATE_LIMIT_EXCEEDED",
    "TIMEOUT",
  ]) {
    env.EMAIL.send = async () => {
      throw Object.assign(Error(code), { code });
    };
    await assert.rejects(send(code));
    assert.equal(await send(code), "duplicate");
  }
  assert.equal(backup.length, 1);
  db.exec("update email_budget set reserved=allowance");
  assert.equal(await send(2), "accepted-backup");
  await assert.rejects(
    send(3, async () => new Response(null, { status: 429 })),
    /429/,
  );
  assert.equal(await send(3), "duplicate");
  env.RESEND_API_KEY = "";
  assert.equal(await send(4), "quota");
  env.RESEND_API_KEY = "fake-key";
  db.exec("delete from resend_budget");
  assert.equal(await send(5), "quota");
  db.exec("delete from email_budget");
  assert.equal(await send(6), "no-budget");
  assert.equal(backup.length, 2);
});

test("delayed station snapshots last 24 hours, then expose only the last successful time", async () => {
  const { env, db, store } = harness();
  for (const id of ["river", "usriver", "usrivermore"]) {
    store.set(id, JSON.stringify({ at: 999000, rows: [{ id }] }));
    db.prepare(
      "UPDATE sources SET last_ok=1000,object_key=?,failures=1 WHERE id=?",
    ).run(id, id);
    const item = await snapshot(env, id, 1000 + 86399);
    assert.equal(item.delayed, true);
    assert.equal(item.rows.length, 1);
    assert.deepEqual(await snapshot(env, id, 1000 + 86400), {
      archived: true,
      at: 1000000,
      rows: [],
    });
  }
  assert.equal(
    db.prepare("SELECT max_age_s FROM sources WHERE id='alert'").get()
      .max_age_s,
    360,
  );
});
test("rain gauges ship disabled, then poll every five minutes and expire after fifteen", async () => {
  const { env, db, batches } = harness();
  const row = () => ({
    ...db
      .prepare(
        "SELECT interval_s,max_age_s,enabled,records,partial,due,failures,last_error FROM sources WHERE id='rain'",
      )
      .get(),
  });
  let t = 1000;
  await schedule(env, t);
  assert.equal(
    batches.flat().some((j) => j.id === "rain"),
    false,
  );
  assert.deepEqual(
    [row().interval_s, row().max_age_s, row().enabled],
    [300, 900, 0],
  );
  const off = { off: true, rows: [] };
  assert.deepEqual(await snapshot(env, "rain", t), off);
  assert.equal(await snapshot(env, "fire", t), null);
  db.exec("UPDATE sources SET enabled=1 WHERE id='rain'");
  assert.deepEqual(await snapshot(env, "rain", t), off);
  const due = async () => {
    await schedule(env, t);
    return batches.at(-1).find((j) => j.id === "rain");
  };
  const item = (failed = []) => ({
    at: t * 1000,
    rows: [
      { id: "invented_1", h1: 10.4, h3: 17.4 },
      { id: "invented_2", h3: 2 },
    ],
    dry: [[-23.5, -46.5]],
    dropped: 3,
    flagged: 1,
    failed,
    partial: failed.length > 0,
  });
  const publish = async (failed) =>
    pollOne(
      env,
      await due(),
      async () => item(failed),
      () => t,
    );
  // The claim of a rain or forecast run counts from its own start, and that of any other source from the dispatch.
  await schedule(env, t);
  for (const [id, until] of [
    ["rain", t + 590],
    ["heat", t + 590],
    ["fire", t + 300],
  ]) {
    const job = batches.flat().findLast((j) => j.id === id);
    let claim;
    await pollOne(
      env,
      job,
      async () => {
        claim = db
          .prepare("SELECT lease_until FROM sources WHERE id=?")
          .get(id).lease_until;
        throw Error("stop");
      },
      () => t + 290,
    );
    assert.equal(claim, until, id);
  }
  db.exec("UPDATE sources SET due=0,failures=0 WHERE id='rain'");
  assert.equal(await publish(["AC"]), "published");
  assert.deepEqual([row().records, row().partial, row().due], [2, 1, t + 300]);
  const feed = await snapshot(env, "rain", t + 300);
  assert.deepEqual(feed.dry, item().dry);
  assert.deepEqual([feed.dropped, feed.flagged, feed.failed], [3, 1, ["AC"]]);
  assert.equal(feed.delayed, undefined);
  assert.equal((await snapshot(env, "rain", t + 391)).delayed, true);
  assert.notEqual(await snapshot(env, "rain", t + 899), null);
  assert.deepEqual(await snapshot(env, "rain", t + 900), {
    archived: true,
    at: t * 1000,
    rows: [],
  });
  db.exec("UPDATE sources SET enabled=0 WHERE id='rain'");
  assert.deepEqual(await snapshot(env, "rain", t), off);
  db.exec("UPDATE sources SET enabled=1 WHERE id='rain'");
  assert.equal((await history(env, false, t)).series.rain.at(-1), 2);
  assert.equal((await history(env, true, t)).series.rain, undefined);
  for (const [message, saved, wait] of [
    ["CEMADEN 429", "CEMADEN 429", 4800],
    ["CEMADEN sign-in 401", "CEMADEN sign-in 401", 3600],
    ["CEMADEN sign-in held", "CEMADEN sign-in held", 10],
    ["CEMADEN setup", "CEMADEN setup", 3600],
    ["CEMADEN <script>", "Fetch or validation failed", 300],
    ["CEMADEN " + "a".repeat(21), "Fetch or validation failed", 300],
    ["CEMADEN ", "Fetch or validation failed", undefined],
  ]) {
    t += 7200;
    const { failures } = row();
    const refused = async () => {
      throw Object.assign(Error(message), { wait });
    };
    assert.equal(await pollOne(env, await due(), refused, () => t), "failed");
    assert.equal(row().last_error, saved);
    assert.equal(row().due, t + Math.max(wait || 0, retrySeconds(failures)));
  }
  assert.ok(retrySeconds(0) < 300 && retrySeconds(2) > 10);
});
test("the Worker reads CEMADEN only when the source is enabled and both secrets are set", async () => {
  const { default: worker } = await import("../cloudflare/worker.mjs");
  const { env, db, batches, store } = harness();
  const real = [globalThis.fetch, globalThis.caches, console.log, console.warn];
  const sent = [];
  const gauges = (at) =>
    Array.from({ length: 1027 }, (_, i) => ({
      cidade: "BELO HORIZONTE",
      codestacao: "fill" + i,
      datahora: new Date(at - (i < 1026 ? 600000 : 10500000))
        .toISOString()
        .slice(0, 19)
        .replace("T", " "),
      id_sensor: 10,
      latitude: -19.9,
      longitude: -43.9,
      nome: "Centro",
      qualificacao: i ? "0000" : "0004",
      uf: "MG",
      valor: i ? 0 : 12.4,
    }));
  globalThis.fetch = async (url, options) => {
    sent.push([String(url).split("?")[0], options]);
    if (String(url).includes("sgaa"))
      return Response.json({ token: "t1", timeToExp: 1 }, { status: 201 });
    return sent.filter(([sentUrl]) => sentUrl.includes("/PED/")).length % 2
      ? Response.json({ data: gauges(Date.now()), scroll: "s" })
      : Response.json({ Info: "Nenhum resultado" }, { status: 202 });
  };
  globalThis.caches = {
    default: { match: async () => {}, put: async () => {} },
  };
  console.log = console.warn = () => {};
  const api = () =>
    worker.fetch(new Request("https://geowatch.local/api/rain"), env, {
      waitUntil() {},
    });
  const deliver = async () => {
    db.exec("UPDATE sources SET due=0 WHERE id='rain'");
    await schedule(env, Math.floor(Date.now() / 1000));
    const job = batches.at(-1).find((j) => j.id === "rain");
    if (job)
      await worker.queue(
        {
          messages: [
            {
              body: [job],
              ack() {},
              retry() {
                throw Error("The queue message was retried");
              },
            },
          ],
        },
        env,
      );
    return {
      job: !!job,
      ...db
        .prepare(
          "SELECT failures,last_error,records FROM sources WHERE id='rain'",
        )
        .get(),
    };
  };
  const secrets = { PED_EMAIL: "ops@example.org", PED_PASSWORD: "pw" };
  try {
    for (const setup of [{}, {PED_EMAIL: "ops@example.org"}, {PED_PASSWORD: "pw"}]) {
      const response = await worker.fetch(new Request("https://geowatch.local/api/rain"), setup, {});
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { off: true, rows: [] });
    }
    Object.assign(env, secrets);
    assert.equal((await deliver()).job, false);
    assert.deepEqual(await (await api()).json(), { off: true, rows: [] });
    // A disabled row answers the same when the cache throws. When the database does, nobody knows, so it is an outage.
    const lost = async () => {
      throw Error("down");
    };
    const { match } = globalThis.caches.default,
      { DB } = env;
    globalThis.caches.default.match = lost;
    assert.deepEqual(await (await api()).json(), { off: true, rows: [] });
    db.exec("UPDATE sources SET enabled=1 WHERE id='rain'");
    assert.equal((await api()).status, 503);
    db.exec("UPDATE sources SET enabled=0 WHERE id='rain'");
    globalThis.caches.default.match = match;
    env.DB = {
      prepare() {
        throw Error("down");
      },
    };
    assert.equal((await api()).status, 503);
    env.DB = DB;
    db.exec("UPDATE sources SET enabled=1 WHERE id='rain'");
    for (const missing of ["PED_EMAIL", "PED_PASSWORD"]) {
      Object.assign(env, secrets, { [missing]: undefined });
      assert.equal((await deliver()).last_error, "CEMADEN setup");
    }
    assert.deepEqual(await (await api()).json(), { off: true, rows: [] });
    assert.deepEqual([sent.length, [...store.keys()]], [0, []]);
    Object.assign(env, secrets);
    assert.deepEqual(await deliver(), {
      job: true,
      failures: 0,
      last_error: null,
      records: 1,
    });
    assert.deepEqual(
      sent.map(([url, options]) => [url, options.redirect, options.body]),
      [
        [
          "https://sgaa.cemaden.gov.br/SGAA/rest/controle-token/tokens",
          "manual",
          '{"email":"ops@example.org","password":"pw"}',
        ],
        [
          "https://sws.cemaden.gov.br/PED/rest/pcds/pcds-dados-pg",
          "manual",
          undefined,
        ],
        [
          "https://sws.cemaden.gov.br/PED/rest/controle-paginacao/pagina",
          "manual",
          undefined,
        ],
      ],
    );
    assert.deepEqual(
      sent.slice(1).map(([, options]) => options.headers.token),
      ["t1", "t1"],
    );
    assert.equal(JSON.parse(store.get("state/cemaden.json")).token, "t1");
    const response = await api();
    const text = await response.text();
    assert.equal(response.status, 200);
    assert.deepEqual(
      [JSON.parse(text).rows[0].h1, JSON.parse(text).dry.length],
      [12.4, 1025],
    );
    assert.doesNotMatch(text, /t1|ops@|"pw"|token|password/);
    // The stored token is reused, and a run that starts inside the guard of the last one sends nothing.
    sent.length = 0;
    assert.equal((await deliver()).last_error, "CEMADEN busy");
    assert.equal(sent.length, 0);
    // Rain runs last in its message, so a long run never holds back the alerts beside it.
    store.clear();
    db.exec("UPDATE sources SET due=0,lease=NULL,lease_until=0");
    await schedule(env, Math.floor(Date.now() / 1000));
    const jobs = batches.at(-1);
    await worker.queue(
      {
        messages: [
          {
            body: ["rain", "alert"].map((id) => jobs.find((j) => j.id === id)),
            ack() {},
          },
        ],
      },
      env,
    );
    assert.deepEqual(
      sent.map(([url]) => new URL(url).hostname.split(".")[0]),
      ["idapfile", "sgaa", "sws", "sws"],
    );
  } finally {
    [globalThis.fetch, globalThis.caches, console.log, console.warn] = real;
  }
});
test("an edge hit never passes Cloudflare's four-hour browser lifetime to a live feed", async () => {
  const { browserFeed } = await import("../cloudflare/worker.mjs");
  for (const ttl of [30, 14400]) {
    const edge = Response.json(
      { rows: [1] },
      { headers: { "cache-control": "public, max-age=" + ttl } },
    );
    const response = browserFeed(edge);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(edge.headers.get("cache-control"), "public, max-age=" + ttl);
    assert.equal(response.headers.get("content-type"), "application/json");
    assert.deepEqual(await response.json(), { rows: [1] });
  }
});
