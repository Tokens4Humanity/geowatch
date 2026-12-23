import { distance, fold, clean } from "./regions.mjs";
import { openMailbox } from "./subscriptions.mjs";
import { deliverAlert } from "./email.mjs";
const home = "https://geowatch.tokens4humanity.com/";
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
function when(t, lang) {
  return (
    new Date(t).toLocaleString(lang === "en" ? "en-US" : "pt-BR", {
      timeZone: "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " UTC"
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
    for (const r of item.rows) {
      if (String(r.id) !== s.id || !(r.n > 0)) continue;
      const district = fold(s.area);
      const cpfl =
        id === "cpfl" &&
        s.cpfl &&
        district &&
        fresh(r.t, 45 * minute) &&
        r.districts?.some(([name, n]) => n > 0 && fold(name) === district);
      const copel =
        id === "copel" &&
        r.incidents?.some(
          ([lat, lng, n]) => n > 0 && distance({ lat, lng }, s) <= 1,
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
  }
  if (best) {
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
        "near",
        (id === "fire" ? "INPE" : "NIFC") +
          " · " +
          nearby +
          t(
            "Não há confirmação de impacto no seu endereço.",
            "Impact at your address is unconfirmed.",
          ),
        time + 6 * hour,
        6 * 3600,
      );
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
async function sendEvent(env, row, s, event) {
  const prefix =
    row.id +
    "-" +
    event.topic +
    "-" +
    (event.topic === "river" ? event.key + "-" : "");
  const key = event.cooldown
    ? Math.floor(Date.now() / 1000 / event.cooldown)
    : await eventKey(event.key);
  const en = s.lang === "en",
    loc = [s.area, s.city, s.state].filter(Boolean).join(", ");
  const postal =
    s.country === "BR"
      ? "CEP " + s.postal.slice(0, 5) + "-" + s.postal.slice(5)
      : "ZIP Code " + s.postal;
  const subject = "Geowatch · " + event.event + " · " + s.city;
  const text =
    subject +
    "\n" +
    loc +
    " · " +
    postal +
    "\n\n" +
    event.detail +
    "\n\n" +
    (en
      ? "Open Geowatch for details and official sources. Follow local emergency guidance."
      : "Abra o Geowatch para ver os detalhes e as fontes oficiais. Siga as orientações das autoridades locais.") +
    "\n" +
    home +
    "?country=" +
    s.country +
    "\n\n" +
    (en
      ? "Stop emails and delete this subscription"
      : "Cancelar e excluir esta inscrição") +
    "\n" +
    home +
    "#stop/" +
    row.removal;
  return deliverAlert(env, {
    subscription: row.id,
    prefix,
    cooldown: event.cooldown,
    deliveryId: prefix + key,
    expires: event.expires,
    to: await openMailbox(env, row),
    subject,
    text,
    unsubscribe: home + "api/signup/stop/" + row.removal,
  });
}
// A work item references only a publication and a cursor. A newer snapshot
// supersedes pending work. Addresses and codes never enter the queue.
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
  if (!results.length) return;
  const obj = await env.SNAPSHOTS.get(key);
  if (!obj) return;
  const item = await obj.json();
  const gauges = new Map();
  const station = (q) => {
    if (!gauges.has(q)) gauges.set(q, readGauge(q));
    return gauges.get(q);
  };
  for (const row of results) {
    const s = JSON.parse(row.settings);
    const matches = await matchEvents(id, item, s, Date.now(), station);
    for (const event of matches) {
      try {
        await sendEvent(env, row, s, event);
      } catch (error) {
        console.warn(
          "Alert delivery failed",
          id,
          /^E_[A-Z_]+$/.test(error?.code) ? error.code : "unknown",
        );
      }
    }
  }
  if (results.length === 40)
    await env.POLL.send({ ...job, cursor: results.at(-1).id });
}
