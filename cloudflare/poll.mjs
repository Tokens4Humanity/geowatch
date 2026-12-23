// All persisted times are Unix seconds. A queue delivery can happen more than once.
const seconds = () => Math.floor(Date.now() / 1000);
export async function schedule(env, now = seconds()) {
  // Bound each tick independently of the size of the registry.
  for (let page = 0; page < 4; page++) {
    const token = crypto.randomUUID();
    const { results } = await env.DB.prepare(
      `UPDATE sources SET lease=?, lease_until=?, started=NULL
      WHERE id IN (SELECT id FROM sources WHERE enabled=1 AND due<=? AND lease_until<=?
        ORDER BY due,id LIMIT 100)
      RETURNING id`,
    )
      .bind(token, now + 300, now, now)
      .all();
    if (!results.length) return;
    await env.POLL.sendBatch(
      results.map(({ id }) => ({ body: { id, token } })),
    );
    if (results.length < 100) return;
  }
}
export const retrySeconds = (failures) =>
  Math.min(3600, 60 * 2 ** Math.min(6, failures));
export async function pollOne(env, body, collect, now = seconds) {
  const { id, token } = body;
  const start = now();
  const row = await env.DB.prepare(
    "UPDATE sources SET started=? WHERE id=? AND enabled=1 AND lease=? AND lease_until>? AND started IS NULL RETURNING interval_s,failures",
  )
    .bind(start, id, token, start)
    .first();
  if (!row) return "skipped";
  let item;
  try {
    item = await collect(id);
    if (!Array.isArray(item?.rows) || !Number.isFinite(item.at))
      throw Error("Invalid result");
  } catch (reason) {
    const error = /^Upstream [0-9]{3}$/.test(reason?.message)
      ? reason.message
      : "Fetch or validation failed";
    await env.DB.prepare(
      "UPDATE sources SET failures=failures+1,last_error=?,due=?,lease=NULL,lease_until=0 WHERE id=? AND lease=?",
    )
      .bind(error, now() + retrySeconds(row.failures), id, token)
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
  return res.meta.changes ? "published" : "superseded";
}
export async function snapshot(env, id, now = seconds()) {
  const state = await env.DB.prepare(
    "SELECT object_key,last_ok,max_age_s,failures,interval_s FROM sources WHERE id=? AND enabled=1",
  )
    .bind(id)
    .first();
  if (!state?.object_key || now - state.last_ok >= state.max_age_s) return null;
  const obj = await env.SNAPSHOTS.get(state.object_key);
  if (!obj) return null;
  const result = await obj.json();
  if (state.failures || now - state.last_ok > state.interval_s + 90)
    result.delayed = true;
  return result;
}
