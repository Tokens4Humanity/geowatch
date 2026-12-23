import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./signup-fixture.mjs";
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
import { deliverAlert } from "../cloudflare/email.mjs";
import { matchEvents, notifyPage } from "../cloudflare/notify.mjs";

const data = {
  country: "BR",
  postal: "01310-100",
  email: "sample@fixture.net",
  consent: true,
  topics: ["alert", "fire", "river"],
  lang: "pt",
  lat: -23.561,
  lng: -46.656,
};
const preview = async (f) => {
  const r = await f.call("region", data);
  assert.equal(r.city, "São Paulo");
  assert.equal(r.area, "Bela Vista");
  assert.deepEqual(r.topics, ["alert", "fire", "river", "power"]);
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
  assert.equal((await events("alert", r)).length, 1);
  for (const other of [
    { ...r, end: now },
    { ...r, holes: [[ring]] },
    { ...r, paths: [] },
  ])
    assert.equal((await events("alert", other)).length, 0);
  for (const other of [
    { at: now - 360000 },
    { delayed: true },
    { backup: true },
  ])
    assert.equal((await events("alert", r, other)).length, 0);
  assert.equal((await events("usalert", r)).length, 0);
  assert.equal((await events("alert", r, {}, { ...s, lat: -24.1 })).length, 0);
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
  const us = { ...s, country: "US", topics: ["tornado", "river"] };
  assert.equal(
    (await events("usalert", { ...r, tornado: true }, {}, us)).length,
    1,
  );
  assert.equal((await events("usalert", r, {}, us)).length, 0);
  assert.equal(
    (await events("usriver", { ...s, rank: 5, t: now - 10800000 }, {}, us))
      .length,
    0,
  );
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
      "alert",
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
    email: "alerts@tokens4humanity.com",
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
  for (const topics of [[], ["tornado"], ["anything"], null, "fire"]) {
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
