import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./signup-fixture.mjs";
import { benchmark } from "./notify-benchmark.mjs";
import {
  checkMailDomain,
  mailbox,
  normalizePostal,
} from "../cloudflare/regions.mjs";
import {
  subscriptions,
  prune,
  followUp,
  openMailbox,
} from "../cloudflare/subscriptions.mjs";
import { deliverAlert, edgeCap } from "../cloudflare/email.mjs";
import { matchEvents, notifyPage, rankPicks, topicFor } from "../cloudflare/notify.mjs";

const data = {
  country: "BR",
  postal: "01310-100",
  email: "sample@fixture.net",
  consent: true,
  topics: ["fire", "river"],
  lang: "pt",
  lat: -23.561,
  lng: -46.656,
};
const preview = async (f) => {
  const r = await f.call("region", data);
  assert.equal(r.city, "São Paulo");
  assert.equal(r.area, "Bela Vista");
  assert.deepEqual(r.topics, ["fire", "river", "power"]);
};
const begin = async (f) => {
  await preview(f);
  const { id } = await f.call("start", data);
  assert.ok(id);
  const code = f.sent.at(-1).text.match(/\b\d{4}\b/)[0];
  return { id, code };
};
test("postal format, missing entries, correct country and prior preview required", async () => {
  const f = fixture();
  assert.equal(normalizePostal("BR", "01310-100"), "01310100");
  for (const [country, postal] of [
    ["US", "00001-1234"],
    ["US", "01310100"],
    ["BR", "12345"],
    ["BR", "abcde-123"],
    ["CA", "10001"],
    ["BR", 1],
  ])
    assert.throws(() => normalizePostal(country, postal), /postal/);
  assert.equal(
    (await f.call("region", { country: "US", postal: "00000" })).error,
    "postal",
  );
  assert.equal(
    (await f.call("region", { country: "US", postal: "10001" })).state,
    "NY",
  );
  assert.equal((await f.call("start", data)).error, "review");
  assert.equal(
    (await f.call("start", data, "https://other.invalid")).error,
    "origin",
  );
  await preview(f);
  for (const d of [
    { consent: false },
    { topics: [] },
    { topics: ["tornado"] },
    { topics: ["alert"] },
    { website: "bait" },
    { lat: 0 },
    { email: "missing-domain" },
  ])
    assert.ok((await f.call("start", { ...data, ...d })).error);
  assert.equal(f.sent.length, 0);
});
test("mail checks reject malformed addresses and missing or null MX before sending", async () => {
  for (const a of [
    "user",
    "x@a",
    "x@y..com",
    "x@.org",
    "a..b@mail.net",
    "one@mail.net,two@mail.net",
    "a@b.net\nbcc:x@c.net",
    "x@example.com",
  ])
    assert.throws(() => mailbox(a), /email/);
  assert.equal(mailbox(" User+test@Fixture.Net "), "user+test@fixture.net");
  for (const d of [
    { Status: 3 },
    { Status: 0 },
    { Status: 0, Answer: [{ type: 15, data: "0 ." }] },
  ])
    await assert.rejects(
      checkMailDomain(data.email, async () => Response.json(d)),
      /email/,
    );
  await assert.rejects(
    checkMailDomain(data.email, async () => Response.json({ Status: 2 })),
    /dns/,
  );
});
test("verification is atomic, encrypted, single use and removable", async () => {
  const f = fixture(),
    challenge = await begin(f);
  const count = () =>
    f.db.prepare("select count(*) as n from subscriptions").get().n;
  assert.equal(count(), 0);
  assert.equal((await f.call("start", data)).error, "slow");
  assert.equal(
    (await f.call("start", { ...data, email: "sample+alias@fixture.net" }))
      .error,
    "slow",
  );
  const wrong = challenge.code === "0000" ? "0001" : "0000";
  assert.equal(
    (await f.call("confirm", { ...challenge, code: wrong })).error,
    "code",
  );
  assert.equal(count(), 0);
  const results = await Promise.all([
    f.call("confirm", challenge),
    f.call("confirm", challenge),
  ]);
  assert.equal(results.filter((x) => x.active).length, 1);
  assert.equal(count(), 1);
  const sub = f.db.prepare("SELECT * FROM subscriptions").get();
  assert.ok(!JSON.stringify(sub).includes(data.email));
  assert.equal(await openMailbox(f.env, sub), data.email);
  assert.equal((await f.call("confirm", challenge)).error, "expired");
  assert.equal((await f.call("stop", { removal: sub.removal })).active, false);
  assert.equal(count(), 0);
});
test("five failed guesses, expiry, resend rotation and pending cleanup", async () => {
  const f = fixture(),
    a = await begin(f);
  const wrong = a.code === "8888" ? "8889" : "8888";
  for (let i = 0; i < 5; i++) await f.call("confirm", { ...a, code: wrong });
  assert.equal((await f.call("confirm", a)).error, "expired");
  f.db.exec("UPDATE signup_limits SET created=created-61");
  const b = await begin(f);
  assert.equal((await f.call("confirm", a)).error, "expired");
  f.db.exec("UPDATE signup_codes SET expires=unixepoch()-1");
  assert.equal((await f.call("confirm", b)).error, "expired");
  await prune(f.env.DB);
  assert.equal(f.db.prepare("SELECT count(*) n FROM signup_codes").get().n, 1);
  assert.equal(f.db.prepare("SELECT proof FROM signup_codes").get().proof, "");
});
test("a stale or failed gauge does not hide a fresh one at flood stage nearby", async () => {
  const now = Date.now(),
    hour = 3600000;
  const near = { ...data, name: "Near", q: "near", rank: 4 };
  const far = { ...near, name: "Far", q: "far", lat: data.lat + 0.02 };
  const run = async (rows, times) => {
    const asked = [];
    const events = await matchEvents(
      "river",
      { rows, at: now },
      { ...data, topics: ["river"] },
      now,
      async (q) => {
        asked.push(q);
        return times[q] && { t: now - times[q] * hour };
      },
    );
    return [events.map((e) => e.key + " " + e.detail.split(" · ")[0]), asked];
  };
  for (const old of [3, 200, undefined])
    assert.deepEqual(await run([far, near], { near: old, far: 1 }), [
      ["stage-4 Far"],
      ["near", "far"],
    ]);
  // The nearest fresh gauge still wins, without extra station requests.
  assert.deepEqual(await run([far, near], { near: 1, far: 1 }), [
    ["stage-4 Near"],
    ["near"],
  ]);
  // Severity comes before distance.
  assert.deepEqual(await run([near, { ...far, rank: 5 }], { near: 1, far: 1 }), [
    ["stage-5 Far"],
    ["far"],
  ]);
  assert.deepEqual((await run([far, near], { near: 4, far: 4 }))[0], []);
  assert.deepEqual(
    await run([near, { ...far, rank: 3 }], { near: 4, far: 1 }),
    [[], ["near"]],
  );
});
test("incident coverage, flood stage, stale readings, opt-in and country isolation", async () => {
  const now = Date.now();
  const s = {
    ...data,
    id: "3550308",
    area: "Bela Vista",
    cpfl: true,
    topics: [...data.topics, "power"],
  };
  const events = (id, r, opts = {}, sub = s) =>
    matchEvents(id, { rows: [r], at: now, ...opts }, sub, now, async () => ({
      t: now,
    }));
  const ring = [
    [-24, -47],
    [-23, -47],
    [-23, -46],
    [-24, -46],
    [-24, -47],
  ];
  const r = {
    id: "warn",
    paths: [ring],
    t: now - 5,
    end: now + 60000,
    event: "Storm",
  };
  const us = { ...s, country: "US", topics: ["alert", "tornado", "river"] };
  const tornado = { ...r, event: "Tornado Warning", tornado: true };
  assert.equal(topicFor("alert"), undefined);
  assert.equal(topicFor("usalert"), "tornado");
  assert.deepEqual(await events("alert", r, {}, { ...s, topics: ["alert"] }), []);
  assert.deepEqual(await events("usalert", r, {}, us), []);
  assert.deepEqual(await events("usalert", tornado, {}, { ...us, topics: ["alert"] }), []);
  assert.deepEqual(await events("usalert", tornado, {}, { ...us, country: "BR" }), []);
  assert.deepEqual((await events("usalert", tornado, {}, us)).map(e => e.topic), ["tornado"]);
  for (const other of [
    { ...tornado, end: now },
    { ...tornado, holes: [[ring]] },
    { ...tornado, paths: [] },
    { ...tornado, kept: true },
  ])
    assert.equal((await events("usalert", other, {}, us)).length, 0);
  for (const other of [
    { at: now - 360000 },
    { delayed: true },
    { backup: true },
  ])
    assert.equal((await events("usalert", tornado, other, us)).length, 0);
  assert.equal((await events("usalert", tornado, {}, { ...us, lat: -24.1 })).length, 0);
  assert.equal((await events("river", { ...s, rank: 3 })).length, 0);
  assert.equal((await events("river", { ...s, rank: 4 })).length, 1);
  assert.equal(
    (await events("river", { ...s, rank: 4, lat: -23.64 })).length,
    0,
  );
  assert.equal(
    (await events("fire", { points: [[s.lat, s.lng, now]] })).length,
    1,
  );
  assert.equal(
    (await events("fire", { points: [[s.lat, s.lng, now - 21600001]] })).length,
    0,
  );
  assert.equal((await events("sp", { id: s.id, n: 50000 })).length, 0);
  assert.equal(
    (
      await events("cpfl", {
        id: s.id,
        n: 30,
        t: now,
        districts: [["Outra", 30]],
      })
    ).length,
    0,
  );
  assert.equal(
    (
      await events("cpfl", {
        id: s.id,
        n: 30,
        t: now,
        districts: [["BELA VISTA", 30]],
      })
    ).length,
    1,
  );
  assert.equal(
    (await events("copel", { id: s.id, n: 30, incidents: [[s.lat, s.lng, 3]] }))
      .length,
    1,
  );
  assert.equal(
    (await events("usriver", { ...s, rank: 5, t: now - 10800000 }, {}, us))
      .length,
    0,
  );
});
test("notification benchmark preserves matches and exposes partial city pages", async () => {
  const results = await benchmark(10_000);
  for (const row of results)
    assert.equal(row.queries, row.pages + (row.strategy === "country" ? 1 : 0));
  assert.deepEqual(
    results.map(({ affected, strategy, pages, candidates, matchCalls, matches }) => [
      affected, strategy, pages, candidates, matchCalls, matches,
    ]),
    [
      [1, "country", 250, 10_000, 10_000, 20],
      [1, "city", 3, 100, 100, 20],
      [1, "city+reuse", 3, 100, 15, 20],
      [100, "country", 250, 10_000, 10_000, 2_000],
      [100, "city", 300, 10_000, 10_000, 2_000],
      [100, "city+reuse", 300, 10_000, 1_500, 2_000],
    ],
  );
});

test("notification benchmark counts the empty query after a full 40-row page", async () => {
  for (const row of await benchmark(4_000)) {
    const cursors = row.strategy === "country" ? 1 : row.affected;
    assert.equal(row.queries, row.pages + cursors);
    assert.equal(row.matches, row.affected * 8);
  }
});

test("retired public alerts cannot consume quota or send from old queue jobs", async () => {
  const f = fixture();
  await notifyPage({ ...f.env, DB: null }, { id: "alert", token: "old" });
  assert.equal(await deliverAlert(f.env, { topic: "alert" }), "disabled");
  const region = await f.call("region", { country: "US", postal: "10001" });
  const { id } = await f.call("start", { ...data, ...region, lang: "en", topics: ["tornado"] });
  await f.call("confirm", { id, code: f.sent[0].text.match(/\b\d{4}\b/)[0] });
  f.db.exec(`UPDATE subscriptions SET settings=json_set(settings,'$.topics',json('["alert","tornado"]'))`);
  const job = { id: "usalert", token: "test" };
  const key = "snapshots/usalert/test.json";
  const now = Date.now();
  const paths = [[[40, -75], [41, -75], [41, -73], [40, -73]]];
  const r = { id: "public", t: now - 1, end: now + 60000, paths, event: "Storm Warning", source: "NWS" };
  f.store.set(key, { at: now, rows: [r, { ...r, id: "tornado", event: "Tornado Warning", tornado: true }] });
  f.db.prepare("UPDATE sources SET object_key=?,last_ok=unixepoch() WHERE id='usalert'").run(key);
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, 2);
  assert.match(f.sent[1].subject, /Tornado Warning/);
  assert.equal(f.db.prepare("SELECT count(*) n FROM email_attempts").get().n, 2);
});
test("retiring public mail preserves active and pending subscriptions and other choices", async () => {
  const { readFileSync } = await import("node:fs");
  const sql = readFileSync("cloudflare/migrations/0011_retire_public_alert_mail.sql", "utf8");
  for (const active of [true, false]) {
    const f = fixture();
    const challenge = await begin(f);
    const token = linkFrom(f.sent[0]);
    const table = active ? "subscriptions" : "signup_codes";
    const auth = active ? await f.call("confirm", challenge) : null;
    f.db.exec(`UPDATE ${table} SET settings=json_set(settings,'$.topics',json('["fire","alert","river"]'))`);
    const read = () => f.db.prepare("SELECT * FROM " + table).get();
    const before = read();
    const choices = async () => active
      ? (await f.call("manage", { country: "BR", access: auth.access })).selected
      : (await f.call("review", { token })).topics;
    assert.deepEqual(await choices(), data.topics);
    f.db.exec(sql);
    f.db.exec(sql);
    assert.deepEqual({ ...read() }, {
      ...before,
      settings: JSON.stringify({ ...JSON.parse(before.settings), topics: data.topics }),
    });
    assert.deepEqual(await choices(), data.topics);
    if (!active) assert.ok((await f.call("confirm", challenge)).active);
    assert.equal(f.sent.length, 1);
  }
});
test("only a current publication can mail, duplicate deliveries and unsubscribe are safe", async () => {
  const f = fixture(),
    challenge = await begin(f);
  const { removal } = await f.call("confirm", challenge);
  const job = { id: "fire", token: "test" };
  const key = "snapshots/fire/test.json",
    now = Date.now();
  f.store.set(key, {
    at: now,
    rows: [{ points: [[data.lat, data.lng, now]] }],
  });
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, 1);
  f.db
    .prepare(
      "UPDATE sources SET object_key=?,last_ok=unixepoch() WHERE id='fire'",
    )
    .run(key);
  await Promise.all([notifyPage(f.env, job), notifyPage(f.env, job)]);
  assert.equal(f.sent.length, 2);
  const msg = f.sent.at(-1);
  assert.equal(msg.to, data.email);
  assert.match(msg.text, /Foco de calor/);
  assert.ok(msg.text.includes("#stop/" + removal));
  const stopurl = msg.headers["List-Unsubscribe"].slice(1, -1);
  assert.equal(
    (await subscriptions(new Request(stopurl), f.env, f.cities)).status,
    405,
  );
  const post = await subscriptions(
    new Request(stopurl, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
    }),
    f.env,
    f.cities,
  );
  assert.equal(post.status, 200);
  assert.equal(
    f.db.prepare("SELECT count(*) AS n FROM subscriptions").get().n,
    0,
  );
});
test("US fire mail uses the mapped perimeter with its date and keeps the origin rule without one", async () => {
  const now = Date.now(),
    hour = 3600000;
  const s = {
    ...data,
    country: "US",
    lang: "en",
    topics: ["fire"],
    lat: 40.15,
    lng: -105.2,
  };
  const fire = {
    id: "2026-COXXX-000001",
    lat: 40.39,
    lng: -105.2,
    t: now - hour,
    acres: 5000,
  };
  const outer = [
    [39.9, -105.5],
    [39.9, -104.9],
    [40.4, -104.9],
    [40.4, -105.5],
  ];
  const island = [
    [40.05, -105.33],
    [40.05, -105.07],
    [40.25, -105.07],
    [40.25, -105.33],
  ];
  const area = (extra = {}) => ({
    t: now - 20 * hour,
    edited: now - 19 * hour,
    paths: [outer],
    ...extra,
  });
  const events = (perimeter, sub = s, row = fire) =>
    matchEvents(
      "usfire",
      {
        at: now,
        rows: [row],
        perimeters: perimeter && new Map([[fire.id, perimeter]]),
      },
      sub,
      now,
    );
  assert.equal((await events()).length, 0);
  assert.equal((await events(area(), s, { ...fire, id: "other" })).length, 0);
  const [inside] = await events(area());
  assert.equal(inside.event, "Nearby wildfire");
  assert.equal(inside.key, "edge-" + fire.id + "-" + (now - 20 * hour));
  assert.equal(inside.once, true);
  assert.equal(inside.cooldown, 21600);
  assert.equal(inside.expires, now + hour / 2);
  assert.match(
    inside.detail,
    /^NIFC · Your pin is inside the mapped perimeter/,
  );
  assert.match(
    inside.detail,
    /incident updated .+ UTC\. Perimeter as of .+ UTC/,
  );
  assert.match(inside.detail, /, before the incident update\./);
  const shown = (time) =>
    new Date(time).toLocaleString("en-US", {
      timeZone: "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " UTC";
  assert.ok(inside.detail.includes("incident updated " + shown(now - hour)));
  assert.ok(
    inside.detail.includes("Perimeter as of " + shown(now - 20 * hour)),
  );
  assert.equal(inside.km, 0);
  assert.equal(inside.incident, fire.id);
  assert.match(
    inside.detail,
    /A mapped perimeter can lag the real fire edge\./,
  );
  assert.match(inside.detail, /Impact at your address is unconfirmed\.$/);
  const [recent] = await events(area({ t: now - hour / 2 }));
  assert.doesNotMatch(recent.detail, /before the incident update/);
  for (const old of [
    { t: now - 25 * hour - 1 },
    { t: now - 144 * 24 * hour, edited: now - hour },
    { t: null, edited: now - hour },
    { t: undefined, edited: now - 2 * hour },
    { t: NaN, edited: now - hour },
    { t: now + hour, edited: now - hour },
    { t: null, edited: null },
  ])
    assert.equal((await events(area(old))).length, 0);
  for (const acres of [undefined, null, 0, -3])
    assert.equal((await events(area(), s, { ...fire, acres })).length, 0);
  assert.equal((await events(area(), s, { ...fire, acres: 0.1 })).length, 1);
  assert.equal((await events(area({ t: now - 25 * hour }))).length, 1);
  const quiet = { ...fire, t: now - 5.5 * hour };
  assert.equal(
    (await events(area({ t: now - 29 * hour }), s, quiet)).length,
    1,
  );
  const south = (km) => ({ ...s, lat: 39.9 - km / 111.195 });
  const [near] = await events(area(), south(3));
  assert.match(near.detail, /^NIFC · 3\.0 km from the mapped perimeter · /);
  assert.equal((await events(area(), south(4.9))).length, 1);
  assert.equal((await events(area(), south(4.99))).length, 1);
  assert.equal((await events(area(), south(5.01))).length, 0);
  assert.equal((await events(area(), south(5.2))).length, 0);
  assert.equal((await events(area(), south(60))).length, 0);
  const east = (km) => ({ ...s, lng: -104.9 + km / 84.99 });
  assert.equal((await events(area(), east(5.2))).length, 0);
  const west = (km) => ({ ...s, lng: -105.5 - km / 84.99 });
  assert.equal((await events(area(), west(5.2))).length, 0);
  assert.equal((await events(area(), west(4.9))).length, 1);
  const north = (km) => ({ ...s, lat: 40.4 + km / 111.195 });
  const away = { ...fire, lat: 42 };
  assert.equal((await events(area(), north(4.9), away)).length, 1);
  assert.equal((await events(area(), north(5.2), away)).length, 0);
  for (const side of [1, -1]) {
    const dateline = area({
      paths: [
        [
          [51.9, side * 179.5],
          [51.9, side * 179.99],
          [52.1, side * 179.99],
          [52.1, side * 179.5],
        ],
      ],
    });
    const [across] = await events(
      dateline,
      { ...s, lat: 52, lng: side * -179.995 },
      away,
    );
    assert.match(across.detail, /^NIFC · 1\.0 km from the mapped/);
    const [within] = await events(
      dateline,
      { ...s, lat: 52, lng: side * 179.7 },
      away,
    );
    assert.equal(within.km, 0);
  }
  const [byEdge] = await events(area(), east(4.9));
  assert.match(byEdge.detail, /^NIFC · 4\.9 km from the mapped perimeter · /);
  assert.equal(
    (await events(area(), s, { ...fire, t: now - 6 * hour - 1 })).length,
    0,
  );
  assert.equal((await events(area(), { ...s, topics: ["river"] })).length, 0);
  const hollow = area({ paths: [outer, island] });
  assert.equal((await events(hollow)).length, 0);
  const [shore] = await events(hollow, { ...s, lat: 40.05 + 2 / 111.195 });
  assert.match(shore.detail, /^NIFC · 2\.0 km from the mapped perimeter/);
  const [local] = await events(area(), { ...s, lang: "pt" });
  assert.equal(local.event, "Incêndio próximo");
  assert.match(
    local.detail,
    /O ponto escolhido está dentro do perímetro mapeado/,
  );
  assert.match(
    local.detail,
    /Perímetro mapeado em .+, antes da atualização do incidente\./,
  );
  assert.match(
    local.detail,
    /pode estar atrasado em relação à frente real do fogo\./,
  );
  const origin = { ...s, lat: 40.39 + 3 / 111.195 };
  const far = area({
    paths: [outer.map(([lat, lng]) => [lat - 2, lng])],
  });
  for (const perimeter of [
    undefined,
    far,
    area({ t: now - 100 * hour }),
    area(),
  ]) {
    const [byOrigin] = await events(perimeter, origin);
    assert.match(byOrigin.detail, /^NIFC · 3\.0 km from your pin · /);
    assert.doesNotMatch(byOrigin.detail, /perimeter/);
    assert.equal(byOrigin.key, "near");
    assert.equal(byOrigin.once, undefined);
  }
  const second = {
    id: "2026-COXXX-000002",
    name: "Second, CO",
    lat: 38,
    lng: -105.2,
    t: now - 2 * hour,
    acres: 5000,
  };
  const offers = (rows, sub = s) =>
    matchEvents(
      "usfire",
      {
        at: now,
        rows,
        perimeters: new Map([
          [
            second.id,
            area({
              t: now - 3 * hour,
              paths: [outer.map(([lat, lng]) => [lat - 0.27, lng])],
            }),
          ],
          [fire.id, area()],
        ]),
      },
      sub,
      now,
    );
  const both = await offers([second, { ...fire, name: "First, CO" }]);
  assert.deepEqual(
    both.map((e) => [e.incident, +e.km.toFixed(1), e.once]),
    [
      [fire.id, 0, true],
      [second.id, 2.2, true],
    ],
  );
  assert.match(both[0].detail, /^NIFC · First, CO · Your pin is inside/);
  assert.match(both[1].detail, /^NIFC · Second, CO · 2\.2 km from the/);
  assert.notEqual(both[0].key, both[1].key);
  assert.deepEqual(
    (await offers([second, fire], origin)).map((e) => e.key),
    ["near"],
  );
  const order = (picks, waiting) =>
    rankPicks(picks, waiting)
      .map((pick) => pick[5])
      .join("");
  const line = (who, where, km, extra = {}) => {
    const { told = 0, used = 0, recent = 0, turn = "1" } = extra;
    return [told, used, recent, km, turn, who, where];
  };
  assert.equal(
    order([
      line("e", "x", 3),
      line("d", "x", 1, { turn: "2" }),
      line("c", "x", 1),
      line("f", "x", 0, { recent: 1 }),
      line("g", "x", 0, { told: 1 }),
    ]),
    "cdef",
  );
  assert.equal(
    order([
      line("a", "x", 0),
      line("b", "x", 0, { turn: "2" }),
      line("c", "y", 2),
      line("d", "y", 3),
      line("e", "y", 1, { told: 1 }),
      line("g", "z", 9, { told: 1 }),
    ]),
    "acbd",
  );
  const repeats = [
    line("a", "x", 0, { told: 2 }),
    line("b", "x", 5, { told: 1, recent: 1 }),
    line("c", "y", 9, { told: 1, recent: 1 }),
    line("d", "y", 1, { told: 1, recent: 2 }),
  ];
  assert.equal(order(repeats), "bcda");
  assert.equal(order(repeats, true), "");
  const crowd = (who, where, km, used) =>
    Array.from({ length: 30 }, () => line(who, where, km, { used }));
  const shares = (used) =>
    ["a", "b", "c"].map(
      (who) =>
        order([
          ...crowd("a", "x", 0, used),
          ...crowd("b", "y", 0, used),
          ...crowd("c", "z", 1.1, 0),
        ]).split(who).length - 1,
    );
  assert.deepEqual(shares(0), [17, 17, 16]);
  assert.deepEqual(shares(10), [14, 13, 23]);
  assert.deepEqual(shares(20), [5, 5, 25]);
  assert.equal(
    (
      await matchEvents(
        "fire",
        {
          at: now,
          rows: [{ id: fire.id, points: [[40.39, -105.2, now]] }],
          perimeters: new Map([[fire.id, area()]]),
        },
        { ...s, country: "BR" },
        now,
      )
    ).length,
    0,
  );
});
test("a missing, failing or late perimeter snapshot never widens fire mail and one mapped version mails once", async () => {
  const { compactAlerts } = await import("../worker/cloud.mjs");
  const f = fixture(),
    us = {
      ...data,
      country: "US",
      postal: "10001",
      lang: "en",
      topics: ["fire"],
      lat: 40.748,
      lng: -73.997,
    };
  await f.call("region", us);
  const { id } = await f.call("start", us);
  const code = f.sent.at(-1).text.match(/\b\d{4}\b/)[0];
  await f.call("confirm", { id, code });
  const now = Date.now(),
    job = { id: "usfire", token: "test" },
    mails = f.sent.length;
  const incident = {
    id: "2026-NYXXX-000001",
    lat: 41.1,
    lng: -73.997,
    t: now,
    acres: 5000,
  };
  let mapped = now - 7200000;
  f.store.set("snapshots/usfire/test.json", {
    at: now,
    rows: [incident],
  });
  const point = (source, key, extra = "") => {
    f.store.set("snapshots/usfireperimeter/test.json", {
      at: now,
      rows: compactAlerts([
        {
          id: "2026-NYXXX-000001",
          t: mapped,
          edited: now - 1000,
          paths: [
            [
              [40.6, -74.2],
              [40.6, -73.8],
              [41.2, -73.8],
              [41.2, -74.2],
            ],
          ],
        },
      ]),
    });
    f.db
      .prepare(
        "UPDATE sources SET object_key=?,last_ok=unixepoch()" +
          extra +
          " WHERE id=?",
      )
      .run(key, source);
  };
  point("usfire", "snapshots/usfire/test.json");
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, mails);
  point(
    "usfireperimeter",
    "snapshots/usfireperimeter/test.json",
    ",failures=1",
  );
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, mails);
  point(
    "usfireperimeter",
    "snapshots/usfireperimeter/test.json",
    ",failures=0,enabled=0",
  );
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, mails);
  point(
    "usfireperimeter",
    "snapshots/usfireperimeter/test.json",
    "-1800,enabled=1",
  );
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, mails);
  point("usfireperimeter", "snapshots/usfireperimeter/missing.json");
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, mails);
  incident.acres = null;
  point("usfireperimeter", "snapshots/usfireperimeter/test.json");
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, mails);
  incident.acres = 5000;
  point("usfireperimeter", "snapshots/usfireperimeter/test.json", "-1500");
  await Promise.all([notifyPage(f.env, job), notifyPage(f.env, job)]);
  assert.equal(f.sent.length, mails + 1);
  const msg = f.sent.at(-1);
  assert.equal(msg.to, us.email);
  assert.match(msg.subject, /Nearby wildfire/);
  for (const part of [msg.text, msg.html]) {
    assert.match(part, /Your pin is inside the mapped perimeter/);
    assert.match(part, /Perimeter as of .+ UTC, before the incident update\./);
    assert.match(part, /A mapped perimeter can lag the real fire edge\./);
  }
  const later = () =>
    f.db.prepare("UPDATE email_attempts SET created=created-25200").run();
  for (let cycle = 0; cycle < 4; cycle++) {
    later();
    point("usfireperimeter", "snapshots/usfireperimeter/test.json");
    await notifyPage(f.env, job);
    assert.equal(f.sent.length, mails + 1);
  }
  mapped = now - 3600000;
  point("usfireperimeter", "snapshots/usfireperimeter/test.json");
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, mails + 2);
  mapped = now - 1800000;
  point("usfireperimeter", "snapshots/usfireperimeter/test.json");
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, mails + 2);
  later();
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, mails + 3);
  mapped = null;
  later();
  point("usfireperimeter", "snapshots/usfireperimeter/test.json");
  await notifyPage(f.env, job);
  assert.equal(f.sent.length, mails + 3);
});
test("a second fire is announced, and a fire at its ceiling does not hide it", async () => {
  const { compactAlerts } = await import("../worker/cloud.mjs");
  const f = fixture(),
    job = { id: "usfire", token: "test" },
    now = Date.now();
  const members = [];
  for (const email of ["first@fixture.net", "second@fixture.net"]) {
    const us = {
      ...data,
      email,
      country: "US",
      postal: "10001",
      lang: "en",
      topics: ["fire"],
      lat: 40.748,
      lng: -73.997,
    };
    await f.call("region", us);
    const { id } = await f.call("start", us);
    const code = f.sent.at(-1).text.match(/\b\d{4}\b/)[0];
    await f.call("confirm", { id, code });
    members.push(email);
  }
  const ids = f.db
    .prepare("SELECT id FROM subscriptions ORDER BY id")
    .all()
    .map((r) => r.id);
  assert.equal(ids.length, 2);
  const place = (id, lat) =>
    f.db
      .prepare(
        "UPDATE subscriptions SET settings=json_set(settings,'$.lat',?) WHERE id=?",
      )
      .run(lat, id);
  const box = (south, north) => [
    [south, -74.2],
    [south, -73.8],
    [north, -73.8],
    [north, -74.2],
  ];
  const publish = (mapped, fires = ["Alpha", "Bravo"]) => {
    f.store.set("snapshots/usfire/test.json", {
      at: now,
      rows: fires.map((name, i) => ({
        id: "2026-NYXXX-00000" + i,
        name: name + ", NY",
        lat: 43 + i,
        lng: -73.997,
        t: now,
        acres: 5000,
      })),
    });
    f.store.set("snapshots/usfireperimeter/test.json", {
      at: now,
      rows: compactAlerts(
        fires.map((name, i) => ({
          id: "2026-NYXXX-00000" + i,
          t: mapped,
          edited: mapped,
          paths: [i ? box(40.3, 40.6) : box(40.6, 41.2)],
        })),
      ),
    });
    for (const source of ["usfire", "usfireperimeter"])
      f.db
        .prepare(
          "UPDATE sources SET object_key=?,last_ok=unixepoch() WHERE id=?",
        )
        .run("snapshots/" + source + "/test.json", source);
  };
  const later = () =>
    f.db.prepare("UPDATE email_attempts SET created=created-25200").run();
  const mails = () => f.sent.slice(2).map((m) => m.text);
  const reads = async () => {
    const { prepare } = f.env.DB;
    let n = 0;
    f.env.DB.prepare = (q) => {
      n += q === "SELECT * FROM subscriptions WHERE id=?";
      return prepare(q);
    };
    await notifyPage(f.env, job);
    f.env.DB.prepare = prepare;
    return n;
  };
  place(ids[0], 40.6 + 0.02);
  place(ids[1], 40.6 + 0.02);
  publish(now - 7200000);
  assert.equal(await reads(), 2);
  assert.equal(mails().length, 2);
  assert.ok(
    mails().every((text) => /Alpha, NY · Your pin is inside/.test(text)),
  );
  assert.equal(await reads(), 0);
  assert.equal(mails().length, 2);
  f.db.exec("UPDATE email_attempts SET created=created-600");
  publish(now - 7100000, ["Alpha"]);
  await notifyPage(f.env, job);
  assert.equal(mails().length, 2);
  publish(now - 7200000);
  assert.equal(await reads(), 2);
  assert.equal(mails().length, 4);
  assert.ok(
    mails()
      .slice(2)
      .every((text) => /Bravo, NY · 2\.2 km from the mapped/.test(text)),
  );
  later();
  await notifyPage(f.env, job);
  assert.equal(mails().length, 4);
  const alpha = f.db
    .prepare(
      "SELECT delivery_id FROM email_attempts WHERE delivery_id GLOB '*-fire-edge-*' ORDER BY created",
    )
    .get()
    .delivery_id.match(/-fire-edge-(.{12})/)[1];
  f.db.exec("DELETE FROM email_attempts");
  for (let i = 0; i < edgeCap.fire; i++)
    f.db
      .prepare(
        "INSERT INTO email_attempts(delivery_id,created,cloudflare_at) VALUES(?,unixepoch(),unixepoch()-50000)",
      )
      .run("x".repeat(32) + "-fire-edge-" + alpha + i);
  await notifyPage(f.env, job);
  assert.equal(mails().length, 6);
  assert.ok(
    mails()
      .slice(4)
      .every((text) => /Bravo, NY/.test(text)),
  );
  later();
  f.db.exec("DELETE FROM email_attempts WHERE delivery_id GLOB 'x*'");
  publish(now - 3600000);
  await notifyPage(f.env, job);
  assert.equal(mails().length, 8);
  assert.ok(
    mails()
      .slice(6)
      .every((text) => /Alpha, NY/.test(text)),
  );
  later();
  await notifyPage(f.env, job);
  assert.equal(mails().length, 10);
  assert.ok(
    mails()
      .slice(8)
      .every((text) => /Bravo, NY/.test(text)),
  );
  assert.deepEqual(
    f.sent
      .slice(-2)
      .map((m) => m.to)
      .sort(),
    [...members].sort(),
  );
});
test("perimeter mail is shared across pages by need and distance and never exceeds its ceilings", async () => {
  const { compactAlerts } = await import("../worker/cloud.mjs");
  const f = fixture(),
    now = Date.now(),
    queue = [],
    us = {
      ...data,
      country: "US",
      postal: "10001",
      lang: "en",
      topics: ["fire"],
      lat: 40.748,
      lng: -73.997,
    };
  f.env.POLL = { send: async (m) => queue.push(JSON.stringify(m)) };
  for (let i = 0; i < 85; i++) {
    f.db.exec("DELETE FROM signup_limits;DELETE FROM email_attempts");
    const member = { ...us, email: "member" + i + "@fixture.net" };
    await f.call("region", member);
    const { id } = await f.call("start", member);
    const code = f.sent.at(-1).text.match(/\b\d{4}\b/)[0];
    await f.call("confirm", { id, code });
  }
  const ids = f.db
    .prepare("SELECT id FROM subscriptions ORDER BY id DESC")
    .all()
    .map((r) => r.id);
  assert.equal(ids.length, 85);
  ids.forEach((id, i) =>
    f.db
      .prepare(
        "UPDATE subscriptions SET settings=json_set(settings,'$.lat',?) WHERE id=?",
      )
      .run(40.6 - (0.05 * (i + 1)) / 111.195, id),
  );
  const publish = (mapped, fire = "2026-NYXXX-000001") => {
    f.store.set("snapshots/usfire/test.json", {
      at: now,
      rows: [{ id: fire, lat: 43, lng: -73.997, t: now, acres: 5000 }],
    });
    f.store.set("snapshots/usfireperimeter/test.json", {
      at: now,
      rows: compactAlerts([
        {
          id: fire,
          t: mapped,
          paths: [
            [
              [40.6, -74.2],
              [40.6, -73.8],
              [41.2, -73.8],
              [41.2, -74.2],
            ],
          ],
        },
      ]),
    });
  };
  for (const source of ["usfire", "usfireperimeter"])
    f.db
      .prepare("UPDATE sources SET object_key=?,last_ok=unixepoch() WHERE id=?")
      .run("snapshots/" + source + "/test.json", source);
  const poll = async () => {
    let pages = 1;
    await notifyPage(f.env, { kind: "notify", id: "usfire", token: "test" });
    while (queue.length) {
      const body = queue.shift();
      assert.doesNotMatch(body, /@|fixture/);
      assert.ok(body.length < 128000);
      await notifyPage(f.env, JSON.parse(body));
      pages++;
    }
    return pages;
  };
  const reached = () =>
    f.db
      .prepare(
        "SELECT delivery_id FROM email_attempts WHERE delivery_id GLOB '*-fire-edge-*' AND created>unixepoch()-60 AND delivery_id NOT GLOB 'x*'",
      )
      .all()
      .map((r) => ids.findIndex((id) => r.delivery_id.startsWith(id)))
      .sort((a, b) => a - b);
  const span = (from, to) =>
    Array.from({ length: to - from }, (_, i) => from + i);
  const age = (seconds) =>
    f.db
      .prepare(
        "UPDATE email_attempts SET created=created-?,cloudflare_at=cloudflare_at-?",
      )
      .run(seconds, seconds);
  const spend = (count, tag, old = 0) => {
    for (let i = 0; i < count; i++)
      f.db
        .prepare(
          "INSERT INTO email_attempts(delivery_id,created,cloudflare_at) VALUES(?,unixepoch()-?,unixepoch()-?)",
        )
        .run("x".repeat(32) + "-fire-edge-" + tag + old + "-" + i, old, old);
  };
  const clear = () => f.db.exec("DELETE FROM email_attempts");
  const counted = async (run) => {
    const { prepare } = f.env.DB;
    let reads = 0;
    f.env.DB.prepare = (q) => {
      reads += q === "SELECT * FROM subscriptions WHERE id=?";
      return prepare(q);
    };
    await run();
    f.env.DB.prepare = prepare;
    return reads;
  };
  assert.deepEqual(edgeCap, { fire: 25, day: 50, month: 750 });
  clear();
  publish(now - 7200000);
  assert.equal(await poll(), 3);
  assert.deepEqual(reached(), span(0, 25));
  const tag = f.db
    .prepare("SELECT delivery_id FROM email_attempts")
    .get()
    .delivery_id.match(/-fire-edge-(.{12})/)[1];
  age(25200);
  await poll();
  assert.deepEqual(reached(), []);
  age(64800);
  publish(now - 3600000);
  await poll();
  assert.deepEqual(reached(), span(25, 50));
  age(90000);
  publish(now - 3600000, "2026-NYXXX-000002");
  await poll();
  assert.deepEqual(reached(), span(50, 75));
  age(90000);
  publish(now - 3600000, "2026-NYXXX-000003");
  await poll();
  assert.deepEqual(reached(), [...span(0, 15), ...span(75, 85)]);
  age(33 * 86400);
  await prune(f.env.DB);
  publish(now - 3600000, "2026-NYXXX-000004");
  await poll();
  assert.deepEqual(reached(), span(0, 25));

  const told = (from, to, mark, days) => {
    for (const id of ids.slice(from, to))
      f.db
        .prepare(
          "INSERT INTO email_attempts VALUES(?,unixepoch()-?,unixepoch()-?,NULL)",
        )
        .run(
          id + "-fire-edge-" + mark + days,
          ...Array(2).fill(Math.round(days * 86400)),
        );
  };
  publish(now - 3600000);
  for (const [days, first] of [
    [31.9, 25],
    [32.1, 0],
  ]) {
    clear();
    told(0, 25, "f".repeat(12), days);
    await prune(f.env.DB);
    await poll();
    assert.deepEqual(reached(), span(first, first + 25));
  }
  clear();
  told(0, 70, tag, 20);
  told(70, 80, "f".repeat(12), 1);
  await poll();
  assert.deepEqual(reached(), span(70, 85));
  age(600);
  await poll();
  assert.deepEqual(reached(), span(0, 10));

  const settings = f.db.prepare("SELECT id,settings FROM subscriptions").all();
  f.db.exec("UPDATE subscriptions SET settings=json_set(settings,'$.lat',41)");
  const lots = [];
  for (const fire of ["2026-NYXXX-000005", "2026-NYXXX-000006"]) {
    clear();
    publish(now - 3600000, fire);
    await poll();
    assert.equal(reached().length, 25);
    lots.push(reached());
  }
  assert.notDeepEqual(lots[0], lots[1]);
  const clock = Date.now;
  for (const name of ["usfire", "usfireperimeter"]) {
    const feed = f.store.get("snapshots/" + name + "/test.json");
    feed.at += 86400000;
    for (const r of feed.rows) r.t += 86400000;
  }
  Date.now = () => clock() + 86400000;
  clear();
  await poll();
  Date.now = clock;
  assert.equal(reached().length, 25);
  assert.notDeepEqual(reached(), lots[1]);
  for (const lot of lots) assert.notDeepEqual(lot, span(60, 85));
  for (const { id, settings: old } of settings)
    f.db.prepare("UPDATE subscriptions SET settings=? WHERE id=?").run(old, id);

  publish(now - 3600000);
  clear();
  ids
    .slice(0, 45)
    .forEach((id) =>
      f.db
        .prepare(
          "UPDATE subscriptions SET settings=json_set(settings,'$.lat',45) WHERE id=?",
        )
        .run(id),
    );
  const [incident] = f.store.get("snapshots/usfire/test.json").rows;
  f.store
    .get("snapshots/usfire/test.json")
    .rows.push({ ...incident, id: "2026-NYXXX-000010" });
  f.store.get("snapshots/usfireperimeter/test.json").rows.push(
    ...compactAlerts([
      {
        id: "2026-NYXXX-000010",
        t: now - 3600000,
        paths: [
          [
            [44.9, -74.2],
            [44.9, -73.8],
            [45.1, -73.8],
            [45.1, -74.2],
          ],
        ],
      },
    ]),
  );
  await poll();
  assert.equal(reached().filter((i) => i < 45).length, 25);
  const small = f.db
    .prepare(
      "SELECT delivery_id FROM email_attempts WHERE delivery_id GLOB '*-fire-edge-*' AND delivery_id NOT GLOB '*-fire-edge-'||?||'*'",
    )
    .get(tag)
    .delivery_id.match(/-fire-edge-(.{12})/)[1];
  for (const [known, sent, old] of [
    [80, 0, 86340],
    [80, 5, 86460],
    [85, 25, 86340],
  ]) {
    clear();
    told(0, 45, small, 2);
    told(45, known, tag, 2);
    spend(edgeCap.fire, tag, old);
    assert.equal(await counted(poll), sent);
    assert.equal(reached().length, sent);
  }
  for (const { id, settings: old } of settings)
    f.db.prepare("UPDATE subscriptions SET settings=? WHERE id=?").run(old, id);

  publish(now - 3600000);
  clear();
  for (const id of ids.slice(0, 50))
    f.db
      .prepare("INSERT INTO email_attempts VALUES(?,unixepoch()-3600,1,NULL)")
      .run(id + "-fire-81234");
  for (const id of ids.slice(50))
    f.db
      .prepare("INSERT INTO email_attempts VALUES(?,unixepoch()-3600,1,NULL)")
      .run(id + "-river-stage-4-81234");
  await poll();
  assert.deepEqual(reached(), span(50, 75));

  clear();
  spend(edgeCap.fire - 1, tag, 50000);
  const last = {
    id: "usfire",
    token: "test",
    cursor: "~",
    picks: ["gone", ...ids].map((id, i) => [
      0,
      0,
      0,
      i / 20,
      "0",
      id,
      "2026-NYXXX-000001",
    ]),
  };
  await Promise.all([1, 2, 3].map(() => notifyPage(f.env, last)));
  assert.deepEqual(reached(), [0]);

  clear();
  const { send } = f.env.EMAIL;
  const fail = async () => {
    throw Object.assign(Error("no"), { code: "E_FAILED" });
  };
  f.env.EMAIL.send = fail;
  spend(edgeCap.fire - 3, tag);
  await poll();
  assert.deepEqual(reached(), [0, 1]);
  await poll();
  assert.deepEqual(reached(), [0, 1, 2]);
  f.env.EMAIL.send = send;
  await poll();
  assert.deepEqual(reached(), [0, 1, 2]);
  clear();
  let calls = 0;
  f.env.EMAIL.send = async (m) => (calls++ ? send(m) : fail());
  await poll();
  f.env.EMAIL.send = send;
  assert.deepEqual(reached(), span(0, 25));
  clear();
  told(0, 3, tag, 0);
  await poll();
  assert.deepEqual(reached(), span(0, 25));

  const direct = (picks) => notifyPage(f.env, { ...last, picks });
  for (const [count, mark, window] of [
    [edgeCap.day, "f".repeat(12), 86400],
    [edgeCap.month, "f".repeat(12), 2678400],
    [edgeCap.fire, tag, 86400],
  ])
    for (const [spent, margin, sent] of [
      [count - 2, -60, 2],
      [count, -60, 0],
      [count, 60, 25],
    ]) {
      clear();
      spend(spent, mark, window + margin);
      await direct(last.picks.slice(1));
      assert.equal(reached().length, sent, count + " " + margin);
    }
  const twoFires = (mapped) => {
    publish(mapped);
    const [one] = f.store.get("snapshots/usfire/test.json").rows,
      [first] = f.store.get("snapshots/usfireperimeter/test.json").rows,
      id = "2026-NYXXX-000009";
    f.store.get("snapshots/usfire/test.json").rows.push({ ...one, id });
    f.store
      .get("snapshots/usfireperimeter/test.json")
      .rows.push({ ...first, id });
  };

  const mail = (deliveryId) =>
    deliverAlert(f.env, {
      to: "member@fixture.net",
      subject: "test",
      text: "test",
      deliveryId,
      expires: Date.now() + 60000,
    });
  const each = async (count, name) => {
    for (let i = 0; i < count; i++)
      assert.equal(
        await mail(name(String(i).padStart(16, "0"))),
        "accepted",
        name(i),
      );
  };
  const kinds = [
    (i) => "code-" + i,
    (i) => "link-" + i,
    (i) => "y".repeat(32) + "-tornado-" + i,
  ];
  clear();
  spend(edgeCap.day - edgeCap.fire, "f".repeat(12));
  await poll();
  assert.equal(reached().length, 25);
  for (const kind of kinds) await each(50, kind);
  assert.equal(await mail("code-" + "9".repeat(16)), "quota");
  clear();
  for (const kind of kinds) await each(40, kind);
  await each(edgeCap.day - 1, (i) => "y".repeat(32) + "-alert-" + i);
  await poll();
  assert.deepEqual(reached(), [0]);
  age(600);
  await poll();
  assert.deepEqual(reached(), []);

  clear();
  for (let i = 0; i < edgeCap.month - 1; i++)
    f.db
      .prepare(
        "INSERT INTO email_attempts VALUES(?,unixepoch()-172800,unixepoch()-172800,NULL)",
      )
      .run("y".repeat(32) + "-river-" + i);
  await poll();
  assert.deepEqual(reached(), [0]);

  clear();
  let perimeter = 0;
  for (let day = 0; day < 40; day++) {
    age(86400);
    await prune(f.env.DB);
    twoFires(now - 7200000 + day * 60000);
    await poll();
    perimeter += reached().length;
    const stamp = (i) => String(day * 100 + Number(i)).padStart(16, "0");
    await each(40, (i) => "code-" + stamp(i));
    await each(30, (i) => "y".repeat(32) + "-tornado-" + stamp(i));
  }
  assert.ok(perimeter >= 750 && perimeter < 1500, perimeter);

  clear();
  for (const id of ids.slice(0, 45))
    f.db.prepare("DELETE FROM subscriptions WHERE id=?").run(id);
  assert.equal(await poll(), 2);
  assert.deepEqual(reached(), span(45, 70));

  clear();
  for (const id of ids.slice(45, 80))
    f.db.prepare("DELETE FROM subscriptions WHERE id=?").run(id);
  const attempts = () =>
    f.db.prepare("SELECT count(*) AS n FROM email_attempts").get().n;
  publish(now - 3600000);
  f.env.EMAIL.send = fail;
  const twice = () => Promise.all([poll(), poll()]);
  for (const total of [2, 4, 5, 5]) {
    await poll();
    assert.equal(attempts(), total);
  }
  f.env.EMAIL.send = send;
  age(30000);
  await twice();
  assert.equal(attempts(), 5);
  publish(now - 1800000);
  await twice();
  assert.equal(attempts(), 10);
  assert.equal(
    f.sent.slice(-5).filter((m) => /Nearby wildfire/.test(m.subject)).length,
    5,
  );
  clear();
  spend(edgeCap.fire - 3, tag);
  assert.equal(await counted(poll), 3);
  assert.deepEqual(reached(), [80, 81, 82]);

  for (const mark of ["-fire-81234", "-fire-edge-" + tag])
    for (const [hours, sent] of [
      [5.9, 0],
      [6.1, 5],
    ]) {
      clear();
      for (const id of ids.slice(80))
        f.db
          .prepare("INSERT INTO email_attempts VALUES(?,unixepoch()-?,1,NULL)")
          .run(id + mark, hours * 3600);
      assert.equal(await counted(poll), sent);
      f.db.exec("DELETE FROM email_attempts WHERE created>unixepoch()-60");
      await direct(last.picks.slice(-5));
      assert.equal(reached().length, sent);
    }
  for (const [seconds, sent] of [
    [530, 0],
    [550, 5],
  ]) {
    clear();
    for (const id of ids.slice(80))
      f.db
        .prepare(
          "INSERT INTO email_attempts VALUES(?,unixepoch()-?,unixepoch(),NULL)",
        )
        .run(id + "-fire-edge-" + "f".repeat(12), seconds);
    assert.equal(await counted(poll), sent);
    assert.equal(reached().length, sent);
    f.db.exec("DELETE FROM email_attempts WHERE created>unixepoch()-60");
    await direct(last.picks.slice(-5));
    assert.equal(reached().length, sent);
  }
});
test("perimeter mail about one fire never delays the origin rule for another", async () => {
  const { compactAlerts } = await import("../worker/cloud.mjs");
  const f = fixture(),
    now = Date.now(),
    us = {
      ...data,
      country: "US",
      postal: "10001",
      lang: "en",
      topics: ["fire"],
      lat: 40.748,
      lng: -73.997,
    };
  await f.call("region", us);
  const { id } = await f.call("start", us);
  const code = f.sent.at(-1).text.match(/\b\d{4}\b/)[0];
  await f.call("confirm", { id, code });
  const ring = [
    [40.784, -74.2],
    [40.784, -73.8],
    [41.2, -73.8],
    [41.2, -74.2],
  ];
  const row = (name, lat) => ({
    id: "2026-NYXXX-" + name,
    name,
    lat,
    lng: -73.997,
    t: now,
    acres: 5000,
  });
  const area = (name, hours, shift = 0) => ({
    id: "2026-NYXXX-" + name,
    t: now - hours * 3600000,
    paths: [
      ring.map(([lat, lng]) => [Math.round((lat + shift) * 1000) / 1000, lng]),
    ],
  });
  const poll = async (rows, areas) => {
    const before = f.sent.length;
    f.db.exec("UPDATE email_attempts SET created=created-600");
    f.store.set("snapshots/usfire/test.json", { at: now, rows });
    f.store.set("snapshots/usfireperimeter/test.json", {
      at: now,
      rows: compactAlerts(areas),
    });
    for (const source of ["usfire", "usfireperimeter"])
      f.db
        .prepare(
          "UPDATE sources SET object_key=?,last_ok=unixepoch() WHERE id=?",
        )
        .run("snapshots/" + source + "/test.json", source);
    for (let i = 0; i < 2; i++)
      await notifyPage(f.env, { id: "usfire", token: "test" });
    return f.sent
      .slice(before)
      .map((m) => m.text.match(/NIFC · (.+?) · /)[1])
      .join();
  };
  const far = row("Alpha", 43),
    near = row("Bravo", 40.748 - 2 / 111.195),
    moved = row("Alpha", 40.748 - 2 / 111.195),
    other = row("Delta", 44);
  assert.equal(await poll([far], [area("Alpha", 23)]), "Alpha");
  assert.equal(await poll([far], [area("Alpha", 1)]), "");
  assert.equal(
    await poll([far, near], [area("Alpha", 23)]),
    "2.0 km from your pin",
  );
  assert.equal(await poll([far, other], [area("Delta", 1)]), "");
  f.db.exec("DELETE FROM email_attempts");
  assert.equal(await poll([far], [area("Alpha", 23)]), "Alpha");
  assert.equal(
    await poll([moved], [area("Alpha", 23)]),
    "2.0 km from your pin",
  );
  f.db.exec("DELETE FROM email_attempts");
  assert.equal(await poll([far], [area("Alpha", 23)]), "Alpha");
  assert.equal(
    await poll([far, other], [area("Alpha", 1), area("Delta", 1)]),
    "Delta",
  );
  assert.equal(
    await poll([far, other], [area("Alpha", 1), area("Delta", 0.5)]),
    "",
  );
  const age = (hours) =>
    f.db
      .prepare("UPDATE email_attempts SET created=created-?")
      .run(hours * 3600);
  f.db.exec("DELETE FROM email_attempts");
  assert.equal(await poll([other], [area("Delta", 9)]), "Delta");
  age(7);
  assert.equal(await poll([far], [area("Alpha", 9)]), "Alpha");
  assert.equal(
    await poll([far, other], [area("Alpha", 1), area("Delta", 1, 0.005)]),
    "Delta",
  );
  f.db.exec("DELETE FROM email_attempts");
  assert.equal(await poll([far], [area("Alpha", 9)]), "Alpha");
  age(7);
  assert.equal(
    await poll([far, other], [area("Alpha", 1), area("Delta", 1, 0.005)]),
    "Delta",
  );
  const { sub } = f.db.prepare("SELECT id AS sub FROM subscriptions").get();
  f.db.exec("DELETE FROM email_attempts");
  const sent = f.sent.length;
  for (const name of ["Alpha", "Delta"])
    await notifyPage(f.env, {
      id: "usfire",
      token: "test",
      cursor: "~",
      picks: [[0, 0, 0, 0, "0", sub, "2026-NYXXX-" + name]],
    });
  assert.equal(f.sent.length, sent + 1);
  for (const [hours, count] of [
    [5.9, 1],
    [6.1, 2],
  ]) {
    f.db
      .prepare(
        "UPDATE email_attempts SET created=unixepoch()-?,delivery_id=substr(delivery_id,1,55)||?",
      )
      .run(hours * 3600, "-" + hours * 10);
    await notifyPage(f.env, {
      id: "usfire",
      token: "test",
      cursor: "~",
      picks: [[0, 0, 0, 0, "0", sub, "2026-NYXXX-Alpha"]],
    });
    assert.equal(f.sent.length, sent + count);
  }
});
test("Cloudflare rolling 24-hour and 31-day caps survive concurrency and never spill to backup", async () => {
  const f = fixture();
  f.env.RESEND_ENABLED = "true";
  f.env.RESEND_API_KEY = "fixture";
  const send = (i) =>
    deliverAlert(
      f.env,
      {
        to: data.email,
        subject: "test",
        deliveryId: "fixture-mail-request-" + i,
        text: "test",
        expires: Date.now() + 60000,
      },
      () => assert.fail("no backup"),
    );
  const results = await Promise.all(
    Array.from({ length: 201 }, (_, i) => send(i)),
  );
  assert.equal(results.filter((x) => x === "accepted").length, 200);
  assert.equal(await send(501), "quota");
  f.db.exec("UPDATE email_attempts SET cloudflare_at=unixepoch()-86500");
  const insert = f.db.prepare(
    "INSERT INTO email_attempts VALUES(?,unixepoch(),unixepoch()-86401,NULL)",
  );
  for (let i = 0; i < 2799; i++) insert.run("mock-" + i);
  assert.equal(await send(502), "accepted");
  assert.equal(await send(503), "quota");
  f.db.exec(
    "UPDATE email_attempts SET cloudflare_at=unixepoch()-2678401 WHERE delivery_id='mock-1'",
  );
  assert.equal(await send(504), "accepted");
});
const linkFrom = (m) => m.text.match(/#confirm\/([0-9a-f]{64})/)[1];
test("pending at quota survives cleanup, sends one link later and requires affirmative confirmation", async () => {
  const f = fixture();
  await preview(f);
  const put = f.db.prepare(
    "INSERT INTO email_attempts VALUES(?,unixepoch(),unixepoch(),NULL)",
  );
  for (let i = 0; i < 200; i++) put.run("budget-" + i);
  const pending = await f.call("start", data);
  assert.ok(pending.queued);
  assert.equal(f.sent.length, 0);
  assert.equal(
    f.db.prepare("SELECT status FROM email_contacts").get().status,
    "pending",
  );
  f.db.exec(
    "UPDATE signup_codes SET next_send=0,expires=0;UPDATE email_attempts SET cloudflare_at=unixepoch()-86401",
  );
  await prune(f.env.DB);
  await Promise.all([followUp(f.env, f.request), followUp(f.env, f.request)]);
  assert.equal(f.sent.length, 1);
  const token = linkFrom(f.sent[0]);
  assert.equal((await f.call("review", { token })).city, "São Paulo");
  assert.equal(
    f.db.prepare("SELECT status FROM email_contacts").get().status,
    "pending",
  );
  assert.equal((await f.call("activate", { token })).active, true);
  assert.equal((await f.call("activate", { token })).error, "expired");
  assert.equal(
    f.db.prepare("SELECT status FROM email_contacts").get().status,
    "active",
  );
});
test("no alert before activation, no reminder after cancellation, no automatic repeat", async () => {
  const f = fixture();
  await begin(f);
  const old = linkFrom(f.sent[0]);
  f.db.exec("UPDATE signup_codes SET next_send=0,link_expires=0");
  assert.equal((await f.call("activate", { token: old })).error, "expired");
  await followUp(f.env, f.request);
  await followUp(f.env, f.request);
  assert.equal(f.sent.length, 2);
  const token = linkFrom(f.sent[1]);
  const info = await f.call("review", { token });
  assert.equal((await f.call("stop", info)).active, false);
  assert.equal((await f.call("activate", { token })).error, "expired");
  assert.equal(
    f.db.prepare("SELECT COUNT(*) n FROM email_contacts").get().n,
    0,
  );
  const b = fixture();
  const pending = await begin(b);
  await b.call("cancel", pending);
  await followUp(b.env, b.request);
  assert.equal(b.sent.length, 1);
  assert.equal((await b.call("confirm", pending)).error, "expired");
});
test("an available CEP street coordinate takes priority over a municipal fallback", async () => {
  const { resolveRegion } = await import("../cloudflare/regions.mjs");
  const f = fixture();
  const r = await resolveRegion("BR", "01310100", f.cities, async (url) => {
    assert.equal(url, "https://cep.awesomeapi.com.br/json/01310100");
    return Response.json({
      cep: "01310100",
      city_ibge: "3550308",
      lat: "-23.5632",
      lng: "-46.6542",
      district: "Bela Vista",
      state: "SP",
      city: "São Paulo",
    });
  });
  assert.equal(r.lat, -23.5632);
  assert.equal(r.area, "Bela Vista");
});
test("signup accepts all country topics, including power where reports are currently unavailable", async () => {
  for (const country of ["BR", "US"]) {
    const f = fixture(),
      postal = country === "US" ? "10001" : "01310100";
    const r = await f.call("region", { country, postal });
    const expected = [
      "fire",
      "river",
      "power",
      ...(country === "US" ? ["tornado"] : []),
    ];
    assert.deepEqual(r.topics.sort(), expected.sort());
    const result = await f.call("start", { ...data, ...r, topics: expected });
    assert.ok(result.pending);
    assert.equal(f.sent.length, 1);
  }
});

test("HTML and plain text use the same signup links, keep raw URLs out of view, and escape feed content", async () => {
  const { eventEmail, verificationEmail } = await import(
    "../cloudflare/mail-templates.mjs"
  );
  const f = fixture();
  const { code } = await begin(f);
  const msg = f.sent[0];
  assert.deepEqual(msg.from, {
    name: "Geowatch",
    email: "alerts@geowatch.cc",
  });
  assert.ok(msg.html.includes(">" + code + "</div>"));
  assert.match(msg.html, /Revisar alertas/);
  const token = linkFrom(msg);
  const { removal } = await f.call("review", { token });
  const en = { country: "US", lang: "en", removal };
  const followup = verificationEmail(en, token, null);
  const alert = eventEmail(
    { ...en, state: "NY", city: "A & B", postal: "10001" },
    { event: "<img src=x>", detail: "X < 0.1 km" },
    removal,
  );
  assert.match(followup.html, /Review alerts/);
  assert.doesNotMatch(followup.html, /10 minutes/);
  assert.match(alert.html, /A &amp; B/);
  assert.match(alert.html, /X &lt; 0.1 km/);
  for (const mail of [msg, followup, alert]) {
    const links = [...mail.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(links.length, 2);
    for (const link of links)
      assert.equal(new URL(link).origin, "https://geowatch.cc");
    assert.ok(links.every((link) => mail.text.includes(link)));
    assert.ok(links[1].endsWith("#stop/" + removal));
    assert.doesNotMatch(mail.html, /<img|<script/);
    assert.doesNotMatch(
      mail.html.replace(/<[^>]+>/g, ""),
      /https?:|#confirm|#stop/,
    );
  }
});

test("only the verified browser can manage topics, without resending or changing address or location", async () => {
  const f = fixture();
  const challenge = await begin(f);
  const { country } = data;
  const token = linkFrom(f.sent[0]);
  assert.equal((await f.call("review", { token })).access, undefined);
  const { access, removal } = await f.call("confirm", challenge);
  const cred = { country, access };
  assert.ok(access);
  for (const other of [
    challenge.id,
    removal,
    token,
    access.slice(0, -1) + (access.endsWith("0") ? "1" : "0"),
  ]) {
    assert.equal(
      (await f.call("manage", { country, access: other })).error,
      "inactive",
    );
  }
  assert.equal(
    (await f.call("manage", { ...cred, country: "US" })).error,
    "inactive",
  );
  const before = await f.call("manage", cred);
  assert.deepEqual(before.selected, data.topics);
  assert.equal(before.email, undefined);
  assert.equal(before.lat, undefined);
  for (const topics of [[], ["alert"], ["tornado"], ["anything"], null, "fire"]) {
    assert.equal(
      (await f.call("preferences", { ...cred, topics })).error,
      "topics",
    );
  }
  const changed = await f.call("preferences", {
    ...cred,
    topics: ["power", "river"],
    postal: "00000000",
    email: "other@fixture.net",
    lat: 0,
  });
  assert.equal(changed.postal, before.postal);
  assert.deepEqual(changed.selected, ["power", "river"]);
  const sub = f.db.prepare("select * from subscriptions").get();
  assert.equal(await openMailbox(f.env, sub), data.email);
  assert.equal(JSON.parse(sub.settings).lat, data.lat);
  f.db.exec("UPDATE subscriptions SET confirmed=0");
  assert.deepEqual((await f.call("manage", cred)).selected, changed.selected);
  await deliverAlert(f.env, {
    subscription: sub.id,
    topic: "fire",
    to: data.email,
    subject: "Fire",
    text: "test",
    deliveryId: "stale-queued-fire-alert",
    expires: Date.now() + 60000,
  });
  assert.equal(f.sent.length, 1);
  await f.call("stop", { removal });
  assert.equal((await f.call("manage", cred)).error, "inactive");
  assert.equal(
    (await f.call("preferences", { ...cred, topics: ["river"] })).error,
    "inactive",
  );
});

test("link activation also remembers the browser and replacing a subscription revokes old access", async () => {
  const f = fixture();
  const old = await f.call("confirm", await begin(f));
  f.db.exec("DELETE FROM signup_limits");
  await begin(f);
  const { access, country } = await f.call("activate", {
    token: linkFrom(f.sent.at(-1)),
  });
  assert.ok(access);
  assert.equal((await f.call("manage", old)).error, "inactive");
  assert.deepEqual(
    (await f.call("preferences", { country, access, topics: ["fire"] }))
      .selected,
    ["fire"],
  );
  assert.equal(f.sent.length, 2);
});
test("outage mail skips rural reports, generic labels, and distant incidents in the same municipality", async () => {
  const now = Date.now();
  const s = {
    ...data,
    id: "4301875",
    country: "BR",
    city: "Barra do Quaraí",
    topics: ["power"],
    area: "Centro",
    lat: -30.2,
    lng: -57.5,
  };
  const events = (id, row, sub = s) =>
    matchEvents(
      id,
      { at: now, rows: [{ n: 1, t: now, id: s.id, ...row }] },
      sub,
      now,
    );
  for (const area of [
    "RURAL",
    "Zona Rural",
    "Área Rural do Município",
    "Vila Rural São José",
    "Rurais",
    "Interior",
    "Zona Urbana",
    "Sede",
    "Barra do Quaraí",
  ]) {
    assert.equal(
      (await events("cpfl", { districts: [[area, 1]] }, { ...s, area })).length,
      0,
      area,
    );
  }
  const incident = (area, lat = s.lat) => ({
    incidents: [[lat, s.lng, 1, area]],
  });
  assert.equal(
    (await events("copel", incident("RURAL DE CASCAVEL"))).length,
    0,
  );
  assert.equal(
    (await events("copel", incident("Centro"), { ...s, area: "Área rural" }))
      .length,
    0,
  );
  assert.equal((await events("copel", incident("Centro", -31.1))).length, 0);
  assert.equal(
    (
      await events("cpfl", {
        districts: [
          ["Centro", 1],
          ["Rural", 120],
        ],
      })
    ).length,
    1,
  );
});

test("legacy Geowatch links keep their path and query on the canonical HTTPS host", async () => {
  const { default: redirect } = await import("../cloudflare/redirect.mjs");
  const home = "https://geowatch.cc";
  for (const host of ["geo.tokens4humanity.com", "geowatch.tokens4humanity.com"]) {
    for (const path of ["/", "/?country=US", "/a%20b?x=%2F&x=2", "//example.org/", "/api/signup/stop/test"]) {
      const req = new Request("http://" + host + path, {
        method: path.startsWith("/api/") ? "POST" : "GET",
      });
      const res = redirect.fetch(req);
      assert.equal(res.status, 308);
      assert.equal(res.headers.get("location"), home + path);
    }
  }
  assert.equal(redirect.fetch(new Request(home)).status, 404);
});

test("app deployments only claim the canonical domain and leave the redirect independent", async (t) => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtemp, copyFile, readFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join, resolve } = await import("node:path");
  const cwd = await mkdtemp(join(tmpdir(), "geowatch-config-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await copyFile("wrangler.jsonc", join(cwd, "wrangler.jsonc"));
  const generate = (host, ...flags) =>
    spawnSync(process.execPath, [resolve("scripts/production.mjs"), ...flags], {
      cwd,
      env: {
        GEOWATCH_DATABASE_ID: "12345678-1234-1234-1234-123456789abc",
        GEOWATCH_HOST: host,
      },
      encoding: "utf8",
    });
  const readConfig = async () =>
    JSON.parse(await readFile(join(cwd, "wrangler.production.jsonc"), "utf8"));
  for (const host of ["map.example.org", "geowatch.cc"]) {
    const result = generate(host);
    assert.equal(result.status, 0, result.stderr);
    const config = await readConfig();
    assert.equal(config.route, undefined);
    assert.deepEqual(config.routes, [{ pattern: host, custom_domain: true }]);
  }
  const canonical = await readConfig();
  assert.deepEqual(canonical.vars, { EMAIL_ENABLED: "true", EMAIL_ROLLING: "true" });
  assert.deepEqual(canonical.send_email, [
    { name: "EMAIL", allowed_sender_addresses: ["alerts@geowatch.cc"] },
  ]);
  const release = generate("geowatch.cc", "--existing-domain");
  assert.equal(release.status, 0, release.stderr);
  const deployed = JSON.parse(await readFile(join(cwd, "wrangler.release.jsonc"), "utf8"));
  const { routes, ...codeOnly } = canonical;
  assert.deepEqual(deployed, codeOnly);
  assert.notEqual(generate("map.example.org", "--existing-domain").status, 0);
  assert.deepEqual(await readConfig(), canonical);
  for (const host of ["geo.tokens4humanity.com", "geowatch.tokens4humanity.com"]) {
    const legacy = generate(host);
    assert.notEqual(legacy.status, 0);
    assert.match(legacy.stderr, /reserved for redirects/);
    assert.deepEqual(await readConfig(), canonical);
  }
});
