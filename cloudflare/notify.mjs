import { isRural, fireKm } from "../worker/cloud.mjs";
import { distance, fold, clean, namedDistrict } from "./regions.mjs";
import { openMailbox } from "./subscriptions.mjs";
import { deliverAlert, edgeCap } from "./email.mjs";
import { eventEmail } from "./mail-templates.mjs";
const minute = 60000,
  hour = 60 * minute;
export const topicFor = (id) =>
  ({
    alert: "alert",
    usalert: "alert",
    river: "river",
    usriver: "river",
    usrivermore: "river",
    fire: "fire",
    usfire: "fire",
    cpfl: "power",
    copel: "power",
  })[id];
function contains(ring, p) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [y, x] = ring[i],
      [v, u] = ring[j];
    if (
      y > p.lat !== v > p.lat &&
      p.lng < ((u - x) * (p.lat - y)) / (v - y) + x
    )
      inside = !inside;
  }
  return inside;
}
function unpack(line) {
  let i = 0,
    lat = 0,
    lng = 0;
  const path = [];
  const next = () => {
    let n = 0,
      shift = 0,
      c;
    do {
      c = line.charCodeAt(i++) - 63;
      n |= (c & 31) << shift;
      shift += 5;
    } while (c >= 32);
    return n & 1 ? ~(n >> 1) : n >> 1;
  };
  while (i < line.length) {
    lat += next();
    lng += next();
    path.push([lat / 1000, lng / 1000]);
  }
  return path;
}
async function firePerimeters(env) {
  try {
    const state = await env.DB.prepare(
      "SELECT object_key FROM sources WHERE id='usfireperimeter' AND enabled=1 AND failures=0 AND last_ok+max_age_s>unixepoch()",
    ).first();
    const feed = await (await env.SNAPSHOTS.get(state.object_key)).json();
    return new Map(
      feed.rows.map((r) => [r.id, { ...r, paths: r.encoded.map(unpack) }]),
    );
  } catch {}
}
function when(t, lang) {
  return (
    new Date(t).toLocaleString(lang === "en" ? "en-US" : "pt-BR", {
      timeZone: "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " UTC"
  );
}
function edgeNote({ km, area, time, r }, s, t) {
  return (
    (clean(r.name) && clean(r.name) + " · ") +
    (km === 0
      ? t(
          "O ponto escolhido está dentro do perímetro mapeado",
          "Your pin is inside the mapped perimeter",
        )
      : (km < 0.1 ? "< 0.1" : km.toFixed(1)) +
        " km " +
        t("do perímetro mapeado", "from the mapped perimeter")) +
    " · " +
    t("incidente atualizado em ", "incident updated ") +
    when(time, s.lang) +
    ". " +
    t("Perímetro mapeado em ", "Perimeter as of ") +
    when(area.t, s.lang) +
    (area.t < time
      ? t(", antes da atualização do incidente", ", before the incident update")
      : "") +
    ". " +
    t(
      "O perímetro mapeado pode estar atrasado em relação à frente real do fogo. ",
      "A mapped perimeter can lag the real fire edge. ",
    )
  );
}
export async function matchEvents(id, item, s, now, station) {
  const type = topicFor(id);
  const has = (k) => s.topics.includes(k);
  const age =
    { alert: 6, river: 30, fire: id === "fire" ? 60 : 30, power: 15 }[type] *
    minute;
  if (
    !type ||
    (id.startsWith("us") ? "US" : "BR") !== s.country ||
    !Number.isFinite(item.at) ||
    item.at > now ||
    now - item.at >= age ||
    item.delayed ||
    item.backup ||
    item.error
  )
    return [];
  const fresh = (t, limit) => Number.isFinite(t) && t <= now && now - t < limit;
  const en = s.lang === "en",
    t = (a, b) => (en ? b : a);
  const events = [];
  const add = (topic, event, key, detail, expiry, cooldown = 0) =>
    events.push({
      topic,
      event,
      key,
      detail,
      expires: Math.min(item.at + age, expiry),
      cooldown,
    });
  if (type === "alert") {
    for (const r of item.rows) {
      const topic = r.tornado ? "tornado" : "alert";
      if (
        !has(topic) ||
        !r.id ||
        r.kept ||
        !(r.t <= now && r.end > now) ||
        !r.paths?.some(
          (path, i) =>
            contains(path, s) && !r.holes?.[i]?.some((h) => contains(h, s)),
        )
      )
        continue;
      add(
        topic,
        clean(r.event) || t("Alerta público", "Public alert"),
        String(r.id),
        clean(r.source) +
          " · " +
          t(
            "O ponto escolhido está na área do aviso. Válido até ",
            "Your pin is in the warning area. Valid until ",
          ) +
          when(r.end, s.lang) +
          ".",
        r.end,
      );
    }
    return events.sort(
      (a, b) => Number(b.topic === "tornado") - Number(a.topic === "tornado"),
    );
  }
  if (!has(type)) return [];
  if (type === "power") {
    if (isRural(s.area)) return [];
    for (const r of item.rows) {
      if (String(r.id) !== s.id || !(r.n > 0)) continue;
      const district = fold(s.area);
      const cpfl =
        id === "cpfl" &&
        namedDistrict(s.area, s.city) &&
        fresh(r.t, 45 * minute) &&
        r.districts?.some(
          ([name, n]) => n > 0 && !isRural(name) && fold(name) === district,
        );
      const copel =
        id === "copel" &&
        r.incidents?.some(
          ([lat, lng, n, area]) =>
            n > 0 && !isRural(area) && distance({ lat, lng }, s) <= 1,
        );
      if (!cpfl && !copel) continue;
      add(
        type,
        t("Falta de energia", "Power outage"),
        "local",
        clean(r.company) +
          " · " +
          (cpfl
            ? t(
                "Interrupção no bairro informado.",
                "Outage in your listed neighborhood.",
              )
            : t(
                "Interrupção a até 1 km do ponto escolhido.",
                "Outage within 1 km of your pin.",
              )) +
          " " +
          t(
            "O impacto no seu imóvel é incerto.",
            "Service at your address may be unaffected.",
          ),
        cpfl ? r.t + 45 * minute : item.at + age,
        6 * 3600,
      );
      break;
    }
    return events;
  }
  let best;
  const edges = [];
  for (const r of item.rows) {
    if (type === "river" && !(r.rank >= 4)) continue;
    const check = (lat, lng, time) => {
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        Math.abs(lat - s.lat) > 0.046
      )
        return;
      const km = distance({ lat, lng }, s);
      if (
        km > 5 ||
        (id !== "river" && !fresh(time, type === "fire" ? 6 * hour : 3 * hour))
      )
        return;
      if (
        !best ||
        r.rank > best.r.rank ||
        ((r.rank ?? 0) === (best.r.rank ?? 0) && km < best.km)
      )
        best = { r, km, time };
    };
    if (id === "fire") {
      for (const p of r.points || []) check(p[0], p[1], p[2]);
    } else check(r.lat, r.lng, r.t);
    const area = id === "usfire" && item.perimeters?.get(r.id);
    if (
      area &&
      r.acres > 0 &&
      fresh(r.t, 6 * hour) &&
      area.t <= now &&
      r.t - area.t <= 24 * hour
    ) {
      const near = area.paths[0][0][1],
        km = fireKm(
          area.paths,
          s.lng + 360 * Math.round((near - s.lng) / 360),
          s.lat,
        );
      if (km <= 5) edges.push({ r, km, time: r.t, area });
    }
  }
  for (best of best ? [best] : edges.sort((a, b) => a.km - b.km)) {
    const { r, km } = best;
    let time = best.time;
    if (id === "river") {
      const detail = await station(r.q);
      time = detail?.t;
      if (!fresh(time, 3 * hour)) return [];
    }
    const dist = km < 0.1 ? "< 0.1" : km.toFixed(1);
    const nearby =
      dist +
      " km " +
      t("do ponto escolhido", "from your pin") +
      " · " +
      when(time, s.lang) +
      ". ";
    if (type === "river")
      add(
        type,
        t("Rio em cota de inundação", "River at flood stage"),
        "stage-" + r.rank,
        clean(r.name) +
          " · " +
          nearby +
          t(
            "A medição é da estação. Ela não confirma inundação no seu endereço.",
            "This gauge reading does not confirm flooding at your address.",
          ),
        time + 3 * hour,
        12 * 3600,
      );
    else
      add(
        type,
        id === "fire"
          ? t("Foco de calor próximo", "Nearby heat detection")
          : t("Incêndio próximo", "Nearby wildfire"),
        best.area ? "edge-" + r.id + "-" + best.area.t : "near",
        (id === "fire" ? "INPE" : "NIFC") +
          " · " +
          (best.area ? edgeNote(best, s, t) : nearby) +
          t(
            "Não há confirmação de impacto no seu endereço.",
            "Impact at your address is unconfirmed.",
          ),
        time + 6 * hour,
        6 * 3600,
      );
    if (best.area)
      Object.assign(events.at(-1), { once: true, km, incident: r.id });
  }
  return events;
}
async function eventKey(input) {
  const h = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return [...new Uint8Array(h).slice(0, 16)]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}
const fireTag = async (incident) => (await eventKey(incident)).slice(0, 12);
async function edgeKey(event) {
  return (
    "edge-" +
    (await fireTag(event.incident)) +
    (await eventKey(event.key)).slice(0, 20)
  );
}
const by = (keys) => (a, b) => {
  const k = keys.find((k) => a[k] !== b[k]);
  return k === undefined ? 0 : a[k] < b[k] ? -1 : 1;
};
export function rankPicks(picks, waiting = false) {
  const { fire, day } = edgeCap,
    count = new Map(),
    fresh = picks.filter(([told]) => !told);
  return (fresh.length || waiting ? fresh : [...picks])
    .sort(by([0, 2, 3, 4]))
    .map((pick) => {
      const [, used, , , , , incident] = pick,
        place = count.get(incident) ?? used;
      count.set(incident, place + 1);
      return [pick[0], place, pick];
    })
    .filter(([, place]) => place < fire)
    .sort(by([0, 1]))
    .slice(0, day)
    .map(([, , pick]) => pick);
}
async function sendPicks(env, id, item, picks) {
  let failures = 0;
  for (const [, , , , , subscriber, incident] of picks) {
    const row = await env.DB.prepare("SELECT * FROM subscriptions WHERE id=?")
      .bind(subscriber)
      .first();
    if (!row) continue;
    const s = JSON.parse(row.settings),
      event = (await matchEvents(id, item, s, Date.now())).find(
        (e) => e.once && e.incident === incident,
      );
    if (!event) continue;
    if (await attempt(env, id, row, s, event)) failures++;
    if (failures > 1) return;
  }
}
async function attempt(env, id, row, s, event) {
  try {
    await sendEvent(env, row, s, event);
  } catch (error) {
    console.warn(
      "Alert delivery failed",
      id,
      /^E_[A-Z_]+$/.test(error?.code) ? error.code : "unknown",
    );
    return true;
  }
}
async function sendEvent(env, row, s, event) {
  const prefix =
    row.id +
    "-" +
    event.topic +
    "-" +
    (event.topic === "river" ? event.key + "-" : "");
  const key = event.once
    ? await edgeKey(event)
    : event.cooldown
      ? Math.floor(Date.now() / 1000 / event.cooldown)
      : await eventKey(event.key);
  return deliverAlert(env, {
    subscription: row.id,
    topic: event.topic,
    prefix: prefix + (event.topic === "fire" ? "[0-9]" : ""),
    cooldown: event.cooldown,
    fire: event.once && (await fireTag(event.incident)),
    deliveryId: prefix + key,
    expires: event.expires,
    to: await openMailbox(env, row),
    ...eventEmail(s, event, row.removal),
  });
}
// A work item references only a publication and a cursor. A newer snapshot
// supersedes pending work. Addresses and codes never enter the queue. A US fire
// item also carries subscription IDs with their distance to a mapped perimeter.
export async function notifyPage(env, job, readGauge) {
  const { id, token, cursor = "" } = job;
  const topic = topicFor(id);
  if (
    !topic ||
    env.EMAIL_ENABLED !== "true" ||
    env.EMAIL_ROLLING !== "true" ||
    !env.ALERT_SECRET
  )
    return;
  const country = id.startsWith("us") ? "US" : "BR";
  const key = "snapshots/" + id + "/" + token + ".json";
  const state = await env.DB.prepare(
    "SELECT object_key FROM sources WHERE id=? AND enabled=1 AND failures=0 AND last_ok+max_age_s>unixepoch()",
  )
    .bind(id)
    .first();
  if (state?.object_key !== key) return;
  const { results } = await env.DB.prepare(
    `SELECT * FROM subscriptions WHERE country=? AND id>?
 AND (instr(settings,?) OR instr(settings,?)) ORDER BY id LIMIT 40`,
  )
    .bind(
      country,
      cursor,
      JSON.stringify(topic),
      JSON.stringify(id === "usalert" ? "tornado" : topic),
    )
    .all();
  if (!results.length && !job.picks?.length) return;
  const obj = await env.SNAPSHOTS.get(key);
  if (!obj) return;
  const item = await obj.json();
  if (id === "usfire") item.perimeters = await firePerimeters(env);
  const gauges = new Map();
  const station = (q) => {
    if (!gauges.has(q)) gauges.set(q, readGauge(q));
    return gauges.get(q);
  };
  const picks = job.picks || [],
    wide = id === "usfire" && item.perimeters?.size && results.length;
  let waiting = !!job.waiting;
  const ledger = wide
    ? await env.DB.prepare(
        `SELECT delivery_id AS id,unixepoch()-created AS age FROM email_attempts
 WHERE delivery_id>? AND delivery_id<? OR created>unixepoch()-86400 AND delivery_id GLOB '*-fire-edge-*'`,
      )
        .bind(results[0].id, results.at(-1).id + "~")
        .all()
    : { results: [] };
  const mails = (mark, within = Infinity) =>
    ledger.results.filter((l) => l.id.includes(mark) && l.age < within).length;
  for (const row of results) {
    const s = JSON.parse(row.settings);
    const matches = await matchEvents(id, item, s, Date.now(), station);
    const offers = [],
      mark = row.id + "-fire-",
      edges = mark + "edge-";
    if (mails(mark, 21600) === mails(edges, 21600) && !mails(edges, 540))
      for (const event of matches.filter((e) => e.once)) {
        const tag = await fireTag(event.incident),
          told = mails(edges + tag),
          used = mails("-fire-edge-" + tag, 86400);
        if (used >= edgeCap.fire) waiting ||= !told;
        else if (
          !mails(edges + tag, 21600) &&
          !mails(mark + (await edgeKey(event)))
        )
          offers.push([
            told,
            used,
            mails(edges),
            +event.km.toFixed(2),
            await eventKey(
              row.id + event.incident + Math.floor(Date.now() / 86400000),
            ),
            row.id,
            event.incident,
          ]);
      }
    picks.push(...offers.sort(by([0, 3])).slice(0, 1));
    for (const event of matches)
      if (!event.once) await attempt(env, id, row, s, event);
  }
  const nearest = rankPicks(picks, waiting);
  if (results.length === 40)
    await env.POLL.send({
      ...job,
      cursor: results.at(-1).id,
      ...(waiting && { waiting }),
      ...(nearest.length && { picks: nearest }),
    });
  else await sendPicks(env, id, item, nearest);
}
