import { keepAlerts } from "../worker/cloud.mjs";
// All persisted times are Unix seconds. A queue delivery can happen more than once.
const seconds = () => Math.floor(Date.now() / 1000);
// Only two sources can jump the line. Look them up by primary key and
// merge them with one indexed page so we never priority-sort the full backlog.
const oldest = `SELECT id,due FROM sources WHERE enabled=1 AND due<=? AND lease_until<=?
  ORDER BY due,id LIMIT 100`;
const firstPage = `SELECT id FROM (
    SELECT * FROM (${oldest})
    UNION
    SELECT id,due FROM sources WHERE id IN ('alert','usalert')
      AND enabled=1 AND due<=? AND lease_until<=?
  ) ORDER BY id IN ('alert','usalert') DESC,due,id LIMIT 100`;
export async function schedule(env, now = seconds()) {
  // Bound each tick independently of the size of the registry.
  for (let page = 0; page < 4; page++) {
    const token = crypto.randomUUID();
    const { results } = await env.DB.prepare(
      `UPDATE sources SET lease=?, lease_until=?, started=NULL
      WHERE id IN (${page === 0 ? firstPage : `SELECT id FROM (${oldest})`})
      RETURNING id`,
    )
      .bind(token, now + 300, now, now, ...(page === 0 ? [now, now] : []))
      .all();
    if (!results.length) return;
    // SQLite RETURNING has no ordering guarantee. Put both warnings in
    // the first envelope, before any slower fetches in the same message.
    if (page === 0) {
      const urgent = ({ id }) => id === "alert" || id === "usalert";
      results.sort((a, b) => urgent(b) - urgent(a));
    }
    // Group due jobs in small envelopes to avoid one queue operation per feed.
    const messages = [];
    for (let i = 0; i < results.length; i += 3) {
      messages.push({
        body: results.slice(i, i + 3).map(({ id }) => ({ id, token })),
      });
    }
    await env.POLL.sendBatch(messages);
    if (results.length < 100) return;
  }
}
const STEP = 1800,
  SLOTS = 48;
// Gauge feeds list every station and some outage feeds list unaffected towns.
// Count only gauges at action stage or above and places with customers out.
export const activeCount = (id, rows, now = seconds()) =>
  rows.filter((r) =>
    ["river", "usriver", "usrivermore"].includes(id)
      ? r.rank >= 2
      : ["sp", "ce", "rj", "copel", "cpfl", "uspower"].includes(id)
        ? r.n > 0
        : id === "usquake"
          ? r.t > (now - 86400) * 1000
          : true,
  ).length;
// The first poll in each half hour fills the slot. Later ones write nothing.
async function record(env, id, rows, now) {
  if (id === "usfireperimeter" || id === "heat") return;
  const at = Math.floor(now / STEP) * STEP;
  await env.DB.prepare(
    `INSERT INTO feed_history(source,slot,at,n) VALUES(?,?,?,?)
    ON CONFLICT(source,slot) DO UPDATE SET at=excluded.at,n=excluded.n
    WHERE excluded.at>feed_history.at`,
  )
    .bind(id, (at / STEP) % SLOTS, at, activeCount(id, rows, now))
    .run();
}
// Missed half hours stay null so an outage cannot look like zero events.
export async function history(env, us, now = seconds()) {
  const from = (Math.floor(now / STEP) - SLOTS + 1) * STEP;
  const { results } = await env.DB.prepare(
    "SELECT source,at,n FROM feed_history WHERE at>=? AND at<=?",
  )
    .bind(from, now)
    .all();
  const series = {};
  for (const { source, at, n } of results)
    if (source.startsWith("us") === us)
      (series[source] ??= Array(SLOTS).fill(null))[(at - from) / STEP] = n;
  return { from: from * 1000, step: STEP * 1000, series };
}
export const retrySeconds = (failures) =>
  Math.min(3600, 60 * 2 ** Math.min(6, failures));
// Read before the feed and cut to the few rows about to leave it, so two full copies are never in memory.
// A read error fails the poll and preserves the rows. An unreadable snapshot must not block new warnings.
async function agingAlerts(env, key, at) {
  const text = await (await env.SNAPSHOTS.get(key))?.text();
  if (!text) return [];
  try {
    return JSON.parse(text).rows.filter(
      (row) => row.end > at && at - row.sent > 11 * 3600000,
    );
  } catch {
    console.warn("Previous alerts unreadable");
    return [];
  }
}
export async function pollOne(env, body, collect, now = seconds) {
  const { id, token } = body;
  const start = now();
  const row = await env.DB.prepare(
    // A rain run can take 240 seconds and runs last in its message, so its claim counts from its own start.
    // So does a forecast, whose next turn is set here too: a run that is stopped must not ask again five minutes later.
    `UPDATE sources SET started=?1,lease_until=CASE WHEN id IN ('heat','rain') THEN ?1+300 ELSE lease_until END,
      due=CASE id WHEN 'heat' THEN ?1+interval_s ELSE due END
      WHERE id=?2 AND enabled=1 AND lease=?3 AND lease_until>?1 AND started IS NULL RETURNING interval_s,failures,object_key`,
  )
    .bind(start, id, token)
    .first();
  if (!row) return "skipped";
  let item;
  try {
    const old =
      id === "alert" && row.object_key
        ? await agingAlerts(env, row.object_key, start * 1000)
        : [];
    item = await collect(id);
    if (!Array.isArray(item?.rows) || !Number.isFinite(item.at))
      throw Error("Invalid result");
    if (id === "alert") keepAlerts(old, item);
  } catch (reason) {
    const error = /^(Upstream [0-9]{3}|(CEMADEN|Forecast) [a-z0-9 -]{1,20})$/.test(
      reason?.message,
    )
      ? reason.message
      : "Fetch or validation failed";
    await env.DB.prepare(
      "UPDATE sources SET failures=failures+1,last_error=?,due=?,lease=NULL,lease_until=0 WHERE id=? AND lease=?",
    )
      .bind(
        error,
        now() + Math.max(retrySeconds(row.failures), reason?.wait || 0),
        id,
        token,
      )
      .run();
    return "failed";
  }
  // A late worker never overwrites a newer version. Only a matching lease can publish the pointer.
  const key = "snapshots/" + id + "/" + token + ".json";
  await env.SNAPSHOTS.put(key, JSON.stringify(item), {
    httpMetadata: { contentType: "application/json" },
  });
  const done = now();
  const res = await env.DB.prepare(
    `UPDATE sources SET last_ok=?, due=?, failures=0, last_error=NULL, records=?, partial=?,
  object_key=?, lease=NULL,lease_until=0 WHERE id=? AND lease=? AND enabled=1 AND lease_until>?`,
  )
    .bind(
      done,
      start + row.interval_s,
      item.rows.length,
      Number(!!item.partial),
      key,
      id,
      token,
      done,
    )
    .run();
  const obsolete = res.meta.changes ? row.object_key : key;
  if (obsolete) {
    // Cleanup cannot undo a successful publication. R2 lifecycle rules cover failures.
    try {
      await env.SNAPSHOTS.delete(obsolete);
    } catch {
      console.warn("Snapshot cleanup deferred", id);
    }
  }
  if (!res.meta.changes) return "superseded";
  // The trend is optional. It cannot undo a successful publication either.
  try {
    await record(env, id, item.rows, done);
  } catch {
    console.warn("History write skipped", id);
  }
  return "published";
}
export async function snapshot(env, id, now = seconds(), retry = true) {
  const state = await env.DB.prepare(
    "SELECT object_key,last_ok,max_age_s,failures,interval_s FROM sources WHERE id=? AND enabled=1",
  )
    .bind(id)
    .first();
  // The rain source ships disabled. The map hides its layer until a first reading is published.
  if (!state?.object_key) return id === "rain" ? { off: true, rows: [] } : null;
  const river = ["river", "usriver", "usrivermore"].includes(id);
  if (now - state.last_ok >= state.max_age_s)
    return id === "rain" || (river && now - state.last_ok >= 86400)
      ? { archived: true, at: state.last_ok * 1000, rows: [] }
      : null;
  const obj = await env.SNAPSHOTS.get(state.object_key);
  if (!obj) return retry ? snapshot(env, id, now, false) : null;
  const result = await obj.json();
  if (river) result.at = state.last_ok * 1000;
  if (state.failures || now - state.last_ok > state.interval_s + 90)
    result.delayed = true;
  return result;
}
