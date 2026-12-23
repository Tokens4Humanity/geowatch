import { verificationEmail } from "./mail-templates.mjs";
import { snapshot } from "./poll.mjs";
import {
  Problem,
  namedDistrict,
  normalizePostal,
  resolveRegion,
  mailbox,
  checkMailDomain,
  distance,
} from "./regions.mjs";
import { deliverAlert } from "./email.mjs";
const encoder = new TextEncoder();
const bytes = (s) => encoder.encode(s);
const hex = (data) =>
  [...new Uint8Array(data)]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
const fromHex = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
function signingKey(env) {
  return crypto.subtle.importKey(
    "raw",
    bytes(env.ALERT_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
async function digest(env, text) {
  return hex(
    await crypto.subtle.sign("HMAC", await signingKey(env), bytes(text)),
  );
}
async function keyFor(env) {
  return crypto.subtle.importKey(
    "raw",
    fromHex(await digest(env, "mailbox-v1")),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
async function seal(env, email, id) {
  const iv = random(12);
  return (
    hex(iv) +
    hex(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: bytes(id) },
        await keyFor(env),
        bytes(email),
      ),
    )
  );
}
export async function openMailbox(env, row) {
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: fromHex(row.mailbox.slice(0, 24)),
        additionalData: bytes(row.id),
      },
      await keyFor(env),
      fromHex(row.mailbox.slice(24)),
    ),
  );
}
function pin() {
  let n;
  do {
    n = crypto.getRandomValues(new Uint16Array(1))[0];
  } while (n >= 60000);
  return String(n % 10000).padStart(4, "0");
}
async function limit(db, scope, max, seconds) {
  const result = await db
    .prepare(
      `INSERT INTO signup_limits(scope,created) SELECT ?,unixepoch()
 WHERE (SELECT count(*) FROM signup_limits WHERE scope=? AND created>unixepoch()-?)<?
 RETURNING created`,
    )
    .bind(scope, scope, seconds, max)
    .first();
  if (!result) throw new Problem("slow", 429);
}
async function region(env, data, cities, request, preview) {
  const db = env.DB;
  const country = data.country,
    postal = normalizePostal(country, data.postal);
  const cached = await db
    .prepare(
      "SELECT region FROM postal_regions WHERE country=? AND postal=? AND checked>unixepoch()-86400",
    )
    .bind(country, postal)
    .first();
  if (cached) {
    const saved = JSON.parse(cached.region);
    if (!preview || saved.version === 4) return saved;
  }
  if (!preview) throw new Problem("review");
  const result = await resolveRegion(country, postal, cities, request);
  result.version = 4;
  if (
    result.country === "BR" &&
    namedDistrict(result.area, result.city) &&
    ["SP", "PR", "RS", "MG"].includes(result.state)
  ) {
    const service = await snapshot(env, "cpfl").catch(() => null);
    result.cpfl = !!service?.rows?.some((r) => String(r.id) === result.id);
  }
  await db
    .prepare("INSERT OR REPLACE INTO postal_regions VALUES(?,?,?,unixepoch())")
    .bind(country, postal, JSON.stringify(result))
    .run();
  return result;
}
export function topicsFor(r) {
  const types = ["alert", "fire", "river"];
  if (r.country === "US") types.push("tornado");
  types.push("power");
  return types;
}
async function start(env, data, cities, ip, request) {
  const db = env.DB;
  const email = mailbox(data.email);
  const r = await region(env, data, cities, request, false);
  const { topics, lang, lat, lng } = data;
  if (
    data.consent !== true ||
    data.website ||
    !["pt", "en"].includes(lang) ||
    !Array.isArray(topics) ||
    !topics.length ||
    topics.length > 5 ||
    !topics.every((t) => topicsFor(r).includes(t))
  )
    throw new Problem("preferences");
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    distance(r, { lat, lng }) > 15
  )
    throw new Problem("pin");
  const contact = await digest(env, "contact:" + email);
  const [user, host] = email.split("@");
  const alias = await digest(
    env,
    "limit:" +
      (["googlemail.com", "gmail.com"].includes(host)
        ? user.split("+")[0].replaceAll(".", "") + "@gmail.com"
        : user.split("+")[0] + "@" + host),
  );
  await limit(db, "lookup:" + ip, 15, 3600);
  await checkMailDomain(email, request);
  await limit(db, "cool:" + alias, 1, 60);
  await limit(db, "daily:" + alias, 3, 86400);
  await limit(db, "ip:" + ip, 6, 3600);
  const id = hex(random(16)),
    code = pin(),
    removal = hex(random(24)),
    token = hex(random(32));
  const settings = {
    ...r,
    lat: +lat.toFixed(3),
    lng: +lng.toFixed(3),
    topics: [...new Set(topics)],
    lang,
    consent: 2,
  };
  const expires = Date.now() + 600000;
  // Save the request before interacting with a limited delivery provider.
  await db
    .prepare(
      `INSERT OR REPLACE INTO signup_codes
    (id,contact,mailbox,country,settings,proof,expires,removal,requested,next_send,link_proof,link_expires,delivery)
    VALUES(?,?,?,?,?,?,?,?,unixepoch(),unixepoch()+86400,?,unixepoch()+86400,'queued')`,
    )
    .bind(
      id,
      contact,
      await seal(env, email, id),
      r.country,
      JSON.stringify(settings),
      await digest(env, "verify:" + id + ":" + code),
      Math.floor(expires / 1000),
      removal,
      await digest(env, "link:" + token),
    )
    .run();
  const outcome = await verificationMail(
    env,
    { id, removal, lang, email, country: r.country },
    token,
    code,
    expires,
  );
  await saveOutcome(db, id, outcome, false);
  return { id, expires, pending: true, queued: outcome !== "accepted" };
}
async function verificationMail(env, row, token, code, expires) {
  try {
    return await deliverAlert(env, {
      pending: row.id,
      deliveryId:
        (code ? "code-" : "link-") + row.id + "-" + (row.attempts || 0),
      to: row.email,
      expires,
      ...verificationEmail(row, token, code),
    });
  } catch (error) {
    const reason = /^E_[A-Z_]+$/.test(error?.code) ? error.code : "unknown";
    console.warn("Verification delivery failed", reason);
    if (["E_RATE_LIMIT_EXCEEDED", "E_DAILY_LIMIT_EXCEEDED"].includes(reason))
      return "quota";
    return /SUPPRESS|RECIPIENT|BOUNCE/.test(reason) ? "blocked" : "uncertain";
  }
}
async function saveOutcome(db, id, outcome, later) {
  // No immediate retry of an ambiguous send. At most one follow-up can be accepted.
  const due =
    outcome === "quota" || outcome === "disabled"
      ? 1800
      : !later && ["accepted", "uncertain"].includes(outcome)
        ? 86400
        : null;
  await db
    .prepare(
      `UPDATE signup_codes SET delivery=?,next_send=unixepoch()+?
    WHERE id=?`,
    )
    .bind(later && outcome === "accepted" ? "link_sent" : outcome, due, id)
    .run();
}
export async function followUp(env, request = fetch) {
  if (
    env.EMAIL_ENABLED !== "true" ||
    env.EMAIL_ROLLING !== "true" ||
    !env.EMAIL?.send ||
    !env.ALERT_SECRET
  )
    return;
  // Atomically lease a small due batch. Never expose a raw mailbox to the queue.
  const db = env.DB;
  const { results } = await db
    .prepare(
      `UPDATE signup_codes SET next_send=unixepoch()+900
    WHERE id IN (SELECT id FROM signup_codes WHERE next_send<=unixepoch()
    ORDER BY next_send LIMIT 4) RETURNING id,mailbox,country,settings,removal,attempts,delivery`,
    )
    .all();
  for (const row of results) {
    const email = await openMailbox(env, row);
    const s = JSON.parse(row.settings);
    try {
      await checkMailDomain(email, request);
    } catch (error) {
      await saveOutcome(
        db,
        row.id,
        error.message === "dns" ? "disabled" : "blocked",
        true,
      );
      continue;
    }
    const token = hex(random(32));
    const claim = await db
      .prepare(
        `UPDATE signup_codes SET link_proof=?,link_expires=unixepoch()+86400,
     attempts=attempts+1,delivery='sending_link',next_send=NULL WHERE id=? AND attempts=? RETURNING attempts`,
      )
      .bind(await digest(env, "link:" + token), row.id, row.attempts)
      .first();
    if (!claim) continue;
    const outcome = await verificationMail(
      env,
      { ...row, attempts: claim.attempts, lang: s.lang, email },
      token,
      null,
      Date.now() + 600000,
    );
    await saveOutcome(db, row.id, outcome, true);
  }
}
// A pending ID and an email unsubscribe link are deliberately insufficient
// to manage topics. Only successful activation issues this browser credential.
// Replacing or deleting the subscription removes its ID, revoking access.
async function activated(env, row) {
  const proof = await digest(env, "manage:" + row.country + ":" + row.id);
  return {
    active: true,
    country: row.country,
    removal: row.removal,
    access: row.id + "." + proof,
  };
}
async function manage(env, data, update) {
  const { country, access, topics } = data;
  if (
    !["BR", "US"].includes(country) ||
    typeof access !== "string" ||
    !/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(access)
  )
    throw new Problem("inactive", 403);
  const [id, proof] = access.split(".");
  if (
    !(await crypto.subtle.verify(
      "HMAC",
      await signingKey(env),
      fromHex(proof),
      bytes("manage:" + country + ":" + id),
    ))
  )
    throw new Problem("inactive", 403);

  const available = topicsFor({ country });
  let row;
  if (update) {
    if (
      !Array.isArray(topics) ||
      !topics.length ||
      topics.length > available.length ||
      !topics.every((k) => available.includes(k))
    )
      throw new Problem("topics");
    row = await env.DB.prepare(
      "UPDATE subscriptions SET settings=json_set(settings,'$.topics',json(?)) WHERE id=? AND country=? RETURNING settings,removal",
    )
      .bind(JSON.stringify([...new Set(topics)]), id, country)
      .first();
  } else {
    row = await env.DB.prepare(
      "SELECT settings,removal FROM subscriptions WHERE id=? AND country=?",
    )
      .bind(id, country)
      .first();
  }
  if (!row) throw new Problem("inactive", 410);
  const {
    city,
    area,
    state,
    postal,
    cpfl,
    topics: selected,
  } = JSON.parse(row.settings);
  return {
    active: true,
    city,
    area,
    state,
    postal,
    cpfl: cpfl && namedDistrict(area, city),
    country,
    selected,
    topics: available,
    removal: row.removal,
  };
}
async function linkAction(env, data, activate) {
  if (typeof data.token !== "string" || !/^[a-f0-9]{64}$/.test(data.token))
    throw new Problem("expired");
  const proof = await digest(env, "link:" + data.token);
  const statement = activate
    ? "UPDATE signup_codes SET verified=1 WHERE link_proof=? AND link_expires>unixepoch() RETURNING id,country,removal"
    : "SELECT settings,removal FROM signup_codes WHERE link_proof=? AND link_expires>unixepoch()";
  const row = await env.DB.prepare(statement).bind(proof).first();
  if (!row) throw new Problem("expired");
  if (activate) return activated(env, row);
  const { city, area, state, country, postal, topics } = JSON.parse(
    row.settings,
  );
  return { city, area, state, country, postal, topics, removal: row.removal };
}
async function confirm(env, data) {
  const { id, code } = data;
  if (
    typeof id !== "string" ||
    !/^[a-f0-9]{32}$/.test(id) ||
    typeof code !== "string" ||
    !/^\d{4}$/.test(code)
  )
    throw new Problem("code");
  const proof = await digest(env, "verify:" + id + ":" + code);
  // This one write consumes an attempt. A successful write activates the
  // subscription and removes the pending row in the same D1 transaction.
  const row = await env.DB.prepare(
    `UPDATE signup_codes SET tries=tries+1,verified=(proof=?)
 WHERE id=? AND expires>unixepoch() AND tries<5 RETURNING verified,tries,id,country,removal`,
  )
    .bind(proof, id)
    .first();
  if (!row || (!row.verified && row.tries >= 5)) throw new Problem("expired");
  if (!row.verified) throw new Problem("code");
  return activated(env, row);
}
const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
export async function subscriptions(req, env, cities, request = fetch) {
  try {
    const url = new URL(req.url),
      op = url.pathname.slice("/api/signup/".length);
    const one = op.match(/^stop\/([a-f0-9]{48})$/);
    if (req.method !== "POST") throw new Problem("method", 405);
    const ct = req.headers.get("content-type") || "";
    if (
      !one &&
      (req.headers.get("origin") !== url.origin ||
        !/^application\/json(?:;|$)/i.test(ct))
    )
      throw new Problem("origin", 403);
    if (Number(req.headers.get("content-length")) > 2048)
      throw new Problem("length", 413);
    let body = "";
    if (req.body)
      for await (const chunk of req.body) {
        if (chunk.length + body.length > 2048) throw new Problem("length", 413);
        body += new TextDecoder().decode(chunk);
      }
    if (
      one &&
      (!ct.startsWith("application/x-www-form-urlencoded") ||
        body !== "List-Unsubscribe=One-Click")
    )
      throw new Problem("method");
    let data;
    try {
      data = one ? { removal: one[1] } : JSON.parse(body);
      if (!data || typeof data !== "object") throw new Error();
    } catch {
      throw new Problem("input");
    }
    const db = env.DB;
    if (op === "stop" || one) {
      if (
        typeof data.removal !== "string" ||
        !/^([a-f0-9]{48})$/.test(data.removal)
      )
        throw new Problem("input");
      await db
        .prepare("DELETE FROM subscriptions WHERE removal=?")
        .bind(data.removal)
        .run();
      await db
        .prepare("DELETE FROM signup_codes WHERE removal=?")
        .bind(data.removal)
        .run();
      return json({ active: false });
    }
    if (!env.ALERT_SECRET || env.ALERT_SECRET.length < 32)
      throw new Problem("paused", 503);
    if (op === "manage") return json(await manage(env, data, false));
    const ip = await digest(
      env,
      "ip:" + (req.headers.get("cf-connecting-ip") || "local"),
    );
    await limit(db, "requests:" + ip, 60, 600);
    if (
      op === "cancel" &&
      typeof data.id === "string" &&
      /^[a-f0-9]{32}$/.test(data.id)
    ) {
      await db
        .prepare("DELETE FROM signup_codes WHERE id=?")
        .bind(data.id)
        .run();
      return json({ active: false });
    }
    if (op === "region") {
      const r = await region(env, data, cities, request, true);
      return json({ ...r, topics: topicsFor(r) });
    }
    if (op === "preferences") return json(await manage(env, data, true));
    if (op === "start")
      return json(await start(env, data, cities, ip, request));
    if (op === "review" || op === "activate")
      return json(await linkAction(env, data, op === "activate"));
    if (op === "confirm") return json(await confirm(env, data));
    throw new Problem("route", 404);
  } catch (e) {
    if (e instanceof Problem) return json({ error: e.message }, e.status);
    console.warn("Signup processing failed", e?.name);
    return json({ error: "temporary" }, 503);
  }
}
export async function prune(db) {
  await db
    .prepare(
      "UPDATE signup_codes SET proof='' WHERE expires<=unixepoch() AND proof!=''",
    )
    .run();
  await db
    .prepare(
      "UPDATE signup_codes SET link_proof=NULL WHERE link_expires<=unixepoch() AND link_proof IS NOT NULL",
    )
    .run();
  for (const [table, condition] of [
    ["signup_limits", "created<=unixepoch()-86400"],
    ["postal_regions", "checked<=unixepoch()-86400"],
    ["email_attempts", "created<=unixepoch()-32*86400"],
  ])
    await db.prepare("DELETE FROM " + table + " WHERE " + condition).run();
}
