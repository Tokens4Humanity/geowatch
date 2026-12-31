const origins = {
  fire: "https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/diario/Brasil/",
  river: "https://sace.sgb.gov.br/niveis/estacoes_mapa.php?bacia=brasil",
  alert: "https://idapfile.mdr.gov.br/idap/api/rss/cap",
  cpfl: "https://www.cpfl.com.br/monitoramento-interrupcoes-fornecimento/dados",
  copel:
    "https://cdn.copel.com/aneel-informacoes/api/portal/mapa_poligonos_data",
};
for (const [k, v] of Object.entries({
  sp: "pt-saopaulo",
  ce: "pt-ceara",
  rj: "pt",
}))
  origins[k] =
    "https://www.enel.com.br/content/enel-br/" +
    v +
    "/megamenu/Informativos/mapa-falta-de-luz.html";
const decode = (s) =>
  s
    .replace(/&#34;|&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'");
const read = async (u) => {
  const ac = new AbortController(),
    timer = setTimeout(
      () => ac.abort(),
      u === origins.alert
        ? 155000
        : u === origins.river ||
            u === usOrigins.usriver ||
            u === usOrigins.usrivermore ||
            u.startsWith("https://sace.sgb.gov.br/")
          ? 38000
          : 14000,
    );
  try {
    const res = await fetch(u, {
      signal: ac.signal,
      headers: {
        Accept: "*/*",
        ...(u.startsWith("https://api.weather.gov/")
          ? {
              "User-Agent":
                "Geowatch (https://github.com/Tokens4Humanity/geowatch)",
            }
          : {}),
      },
    });
    if (!res.ok) throw Error("Upstream " + res.status);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
};
const brTime = (s) =>
  Date.parse(
    s
      .replace(/(\d\d)\/(\d\d)\/(\d{4})/, "$3-$2-$1")
      .slice(0, 19)
      .replace(" ", "T") + "-03:00",
  );
const fold = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
function fire(csv, now) {
  if (!csv.startsWith("id,lat,lon,data_hora_gmt")) throw Error("CSV");
  let data = {};
  for (const row of csv.trim().split("\n").slice(1)) {
    let [, lat, lng, dt, sat, place, state, , id, , , , , , biome] =
      row.split(",");
    let t = Date.parse(dt?.replace(" ", "T") + "Z");
    if (!(+lat && +lng && t > now - 86400000 && t <= now && /^\d{7}$/.test(id)))
      continue;
    let a = (data[id] ??= { id, place, biome, n: 0, points: [] });
    a.n++;
    a.points.push([+lat, +lng, t, sat]);
    if (!a.t || t > a.t) Object.assign(a, { lat: +lat, lng: +lng, t, sat });
  }
  return Object.values(data);
}
function river(html) {
  let data = [];
  for (let p of html.split('src="relatorio.php?apenas_grafico=sim&').slice(1)) {
    let q = p.split('"')[0],
      color = p.match(/fillColor: "(#[a-fA-F0-9]+)"/)?.[1],
      m = p.match(
        /bindTooltip\("([^"]+)"[^\n]*?bounds.push\(\[([\d.-]+),\s*([\d.-]+)/,
      );
    if (!m || !color || !/^bacia=[a-z0-9_]+&pm=\d+&s=\d+&sr=\d*$/.test(q))
      continue;
    let name = m[1]
      .replace(/^[^-]+ - /, "")
      .replace(/^\d+ - /, "")
      .replace(/ - WEB| \(\d+\)$/g, "");
    data.push({
      lat: +m[2],
      lng: +m[3],
      name,
      q,
      rank:
        // Basins color the same stage differently. Flood stage is 4, alert stage 3 or 2.
        {
          "#cc0099": 4,
          "#cc0000": 4,
          "#ff0033": 4,
          "#ff9933": 3,
          "#ff9900": 3,
          "#ff6600": 2,
          "#00ff33": 0,
        }[color.toLowerCase()] ?? 1,
    });
  }
  if (data.length < 10) throw Error("SACE");
  return data;
}
function report(h) {
  let cm = h.match(/([-\d.]+)\s*Cota \(cm\)/)?.[1],
    time = h.match(/Última medição:\s*<b>([^<]+)/)?.[1];
  if (!cm || !time) throw Error("No reading");
  let labels =
    h
      .match(/const labels = \[([^\]]+)/)?.[1]
      ?.replaceAll("'", "")
      .split(", ") || [];
  let arr =
    h
      .match(/const valoresCota = \[([^\]]+)/)?.[1]
      ?.split(",")
      .map((x) => parseFloat(x)) || [];
  let points = [],
    last = brTime(time),
    days = Array.from({ length: 7 }, () => []);
  for (let i = 0; i < labels.length; i++) {
    let t = brTime(labels[i]);
    if (!Number.isFinite(t) || !Number.isFinite(arr[i]) || t > last) continue;
    if (t >= last - 86400000) points.push([t, arr[i]]);
    if (t < last && t >= last - 7 * 86400000)
      days[Math.floor((last - t - 1) / 86400000)].push(arr[i]);
  }
  const mean = (vs) => vs.reduce((sum, n) => sum + n, 0) / vs.length;
  const avg7 = days.every((d) => d.length >= 4)
    ? Math.round(10 * mean(days.map(mean))) / 10
    : null;
  const thresholds = [
    ...h.matchAll(/nome: "([^"]+)", cor: "[^"]+", valor: "([^"]+)"/g),
  ].map((m) => [JSON.parse('"' + m[1] + '"'), +m[2]]);
  const from = last - 6 * 3600000,
    span = points.filter((p) => p[0] >= from),
    prior = span.findLast((p) => p[0] <= last - 3600000);
  let rise = null;
  if (
    span.at(-1)?.[0] === last &&
    span[0][0] - from <= 2700000 &&
    prior[0] >= last - 4500000 &&
    span.every(
      (p, i) =>
        !i ||
        (p[0] - span[i - 1][0] <= 5400000 &&
          Math.abs(p[1] - span[i - 1][1]) <= 100),
    )
  ) {
    const level = span.at(-1)[1],
      net = level - span[0][1],
      recent = level - prior[1],
      hours = (last - span[0][0]) / 3600000;
    let moved = 0,
      jump = 0,
      sudden = 0,
      high = level,
      low = level;
    span.forEach((p, i) => {
      const step = i ? Math.abs(p[1] - span[i - 1][1]) : 0;
      moved += step;
      jump = Math.max(jump, step);
      if (p[0] > prior[0]) sudden = Math.max(sudden, step);
      high = Math.max(high, p[1]);
      low = Math.min(low, p[1]);
    });
    if (
      moved <= 2 * Math.abs(net) + 20 &&
      !(jump >= 50 && jump >= 0.8 * moved) &&
      !(net >= 0 && high - level >= 5 && recent >= 0) &&
      !(net <= 0 && level - low >= 5 && recent <= 0)
    ) {
      rise = {
        cm: Math.round(net * 10) / 10,
        hours,
        recent: Math.round(recent * 10) / 10,
      };
      let next = Infinity;
      for (const [, v] of thresholds) if (v > level && v < next) next = v;
      const eta = ((next - level) * hours) / net;
      if (
        net >= 10 &&
        high === level &&
        recent >= (0.5 * net) / hours &&
        !(sudden >= 30 && sudden >= 0.5 * recent) &&
        eta <= 6
      )
        Object.assign(rise, { next, eta: Math.round(eta * 10) / 10 });
    }
  }
  return {
    avg7,
    rise,
    cm: +cm.replaceAll(".", ""),
    time,
    t: last,
    desc: h.match(/<strong>\s*([^<]+)<\/strong>/)?.[1],
    status: h.match(/Situação:.*?<\/span>([^<]+)/)?.[1],
    thresholds,
    points: points.slice(-300),
  };
}
origins.rain = "https://sws.cemaden.gov.br/PED/rest/";
const rainEvery = 300;
const rainStates =
  "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(
    " ",
  );
async function rainCall(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    // A followed redirect would resend the password or the token to another origin.
    redirect: "manual",
    signal: AbortSignal.timeout(20000),
    headers: {
      Accept: "application/json",
      "User-Agent": "Geowatch (https://github.com/Tokens4Humanity/geowatch)",
      ...options.headers,
    },
  });
  if (![200, 201, 202].includes(res.status)) {
    await res.body?.cancel();
    throw Object.assign(Error("Upstream " + res.status), {
      after: res.headers.get("retry-after"),
    });
  }
  const text = await res.text();
  if (text.length > 4e6) throw Error("Upstream size");
  return JSON.parse(text);
}
const rainFail = (reason, wait = 0) =>
  Object.assign(Error("CEMADEN " + reason), {
    wait: Math.max(rainEvery, Math.ceil(wait)),
  });
function rain(list, at) {
  const sites = new Map(),
    live = new Set(),
    bad = new Set(),
    out = { at, rows: [], dry: [], dropped: 0, flagged: 0 };
  for (const [t, r] of list) {
    if (
      typeof r?.codestacao !== "string" ||
      !/^\w{4,20}$/.test(r.codestacao) ||
      r.id_sensor !== 10 ||
      !(t > 0) ||
      ![r.valor, r.latitude, r.longitude].every(Number.isFinite) ||
      r.valor < 0 ||
      !(r.latitude > -34.5 && r.latitude < 6) ||
      !(r.longitude > -74.5 && r.longitude < -28) ||
      !rainStates.includes(r.uf)
    ) {
      // One broken gauge is left out whole. More than 50 mean the service changed.
      if (bad.add(r?.codestacao).size > 50) throw rainFail("parse");
      continue;
    }
    const name = String(r.nome ?? "").trim();
    // Station clocks ran up to 63 minutes ahead of the request when checked.
    if (t > at + 5400000 || /\btestes?\b/i.test(name)) continue;
    if (!sites.has(r.codestacao)) {
      if (sites.size >= 8000) throw rainFail("parse");
      sites.set(r.codestacao, {
        id: r.codestacao,
        name: name.slice(0, 80),
        city: String(r.cidade ?? "").slice(0, 80),
        uf: r.uf,
        lat: Math.round(r.latitude * 1000) / 1000,
        lng: Math.round(r.longitude * 1000) / 1000,
        t: 0,
        readings: new Map(),
      });
    }
    const site = sites.get(r.codestacao);
    site.t = Math.max(site.t, t);
    site.readings.set(t, [r.valor, r.qualificacao]);
  }
  const states = {};
  let recent = 0;
  out.dropped = bad.size;
  for (const { readings, ...site } of sites.values()) {
    if (bad.has(site.id)) continue;
    // A clock ahead of the request moves the window with it, so an hour never spans more than 60 minutes of stamps.
    recent += [...readings.keys()].some((t) => t > at - 3000000 && t <= at);
    const state = (states[site.uf] ??= [0, 0]);
    state[0]++;
    state[1] += site.t > at - 5400000;
    const end = Math.max(at, site.t),
      sum = { h3: 0, odd: 0 };
    for (const [t, [mm, code]] of readings) {
      if (t <= end - 10800000) continue;
      // The source does not document its quality codes. Only the two seen on ordinary readings are added.
      if (code !== "0000" && code !== "0004") {
        out.flagged++;
        sum.odd += mm;
        continue;
      }
      sum.h3 += mm;
      if (t > end - 3600000) sum.h1 = (sum.h1 || 0) + mm;
    }
    for (const key in sum) site[key] = Math.round(sum[key] * 100) / 100;
    if (!site.odd) delete site.odd;
    // WMO world records for 60 minutes and 12 hours, in mm.
    if (site.t <= at - 7200000 || site.h1 > 305 || site.h3 > 1144) {
      out.dropped++;
      continue;
    }
    live.add(site.uf);
    site.t = Math.min(site.t, at);
    if (site.h3 || site.odd) out.rows.push(site);
    else out.dry.push([site.lat, site.lng]);
  }
  // On a dry night 27% of the gauges have a reading from the last 50 minutes. 50 minutes after a stop 5% do, by fast clocks.
  if (recent < sites.size * 0.07) throw rainFail("stalled");
  // About 3,500 gauges were live when checked.
  if (out.rows.length + out.dry.length < 1000) throw rainFail("floor");
  out.rows.sort((a, b) => (a.id < b.id ? -1 : 1));
  out.failed = rainStates.filter((uf) => !live.has(uf));
  // Every gauge reports at least hourly. A healthy state never had under 89% within 90 minutes in replays.
  out.partial =
    out.failed.length > 0 ||
    Object.values(states).some(
      ([all, fresh]) => all >= 20 && fresh < all * 0.75,
    );
  return out;
}
async function rainFeed(
  at,
  cache,
  call = rainCall,
  pause = (ms) => new Promise((done) => setTimeout(done, ms)),
  now = Date.now,
) {
  const auth = cache?.auth,
    start = now(),
    time = () => at + now() - start,
    stored = (work) =>
      work.catch(() => {
        throw rainFail("store");
      }),
    state = {
      token: "",
      lease: 0,
      until: 0,
      locked: 0,
      denied: 0,
      full: 0,
      gauges: 0,
      readings: 0,
      mark: 0,
      tail: 0,
    };
  if (!auth) throw rainFail("setup", 3600);
  // A failed read stops the run. Starting over would discard the token and the waits.
  const text = await stored(cache.get());
  try {
    const saved = JSON.parse(text);
    for (const key in state)
      if (typeof saved[key] === typeof state[key]) state[key] = saved[key];
  } catch {}
  if (at < state.lease) throw rainFail("busy");
  if (at < state.until) throw rainFail("held", (state.until - at) / 1000);
  if (!state.token && at < state.locked)
    throw rainFail("sign-in held", (state.locked - at) / 1000);
  // R2 refuses a second write to one object within a second. A lost write would forget the token or a wait.
  const put = () => cache.put(JSON.stringify(state)),
    save = () => stored(put().catch(() => pause(2000).then(put))),
    status = (reason) => /^Upstream (\d{3})$/.exec(reason?.message)?.[1],
    hold = (key, base, after, reason) => {
      const wait = Math.min(
        86400,
        Math.max(+after || (Date.parse(after) - time()) / 1000 || 0, base),
      );
      state[key] = time() + wait * 1000;
      throw rainFail(reason, wait + 30);
    };
  let sent = 0;
  const turn = async () => {
    // The source allows 12 requests a minute. Four at once, then one every 10 seconds, stays at 10.
    if (++sent > 4) await pause(10000);
    // With the 20 second timeout a run ends within 240 seconds, before the scheduler's claim on it does.
    if (time() - at > 220000) throw rainFail("slow");
  };
  // One sign-in an hour at most, whatever it answers. After a failure 1, 6, then 24 hours: three in any day.
  // The wait is stored before the request, so a run cut short still counts. Repeats could lock the account.
  const signIn = async () => {
    await turn();
    const wait = [3600, 21600, 86400][Math.min(2, state.denied)];
    state.token = "";
    state.denied++;
    // Counted before the write, so 15 minutes more, the longest a queue run can last.
    state.locked = time() + (wait + 900) * 1000;
    await save();
    // A write that outlasts the claim lets another run sign in first.
    if (time() - at > 220000) throw rainFail("slow");
    let reply,
      code = "200",
      after;
    try {
      reply = await call(
        "https://sgaa.cemaden.gov.br/SGAA/rest/controle-token/tokens",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: auth.email, password: auth.password }),
        },
      );
    } catch (reason) {
      code = status(reason) || "fetch";
      after = reason.after;
    }
    if (typeof reply?.token !== "string" || !reply.token)
      hold("locked", wait, after, "sign-in " + code);
    Object.assign(state, {
      token: reply.token,
      denied: 0,
      locked: time() + 3600000,
    });
    return save();
  };
  const read = async () => {
    const stamp = (ms) =>
        new Date(ms).toISOString().replace(/\D/g, "").slice(0, 12),
      list = [],
      sizes = [],
      edges = [],
      counts = new Map(),
      count = (t) => counts.get(t) || 0;
    let newest,
      url =
        origins.rain +
        "pcds/pcds-dados-pg?rede=11&tipoestacao=1&sensor=10&datainicio=" +
        stamp(at - 10800000) +
        "&datafim=" +
        stamp(at + 5400000);
    for (;;) {
      let body;
      await turn();
      try {
        body = await call(url, { headers: { token: state.token } });
      } catch (reason) {
        const code = status(reason),
          // The manual asks for a new token on both. On a later page 400 means an expired scroll.
          stale = code === "401" || (code === "400" && !sizes.length);
        if (stale && time() >= state.locked) {
          await signIn();
          // A scroll lasts 30 seconds and may not outlive the renewal, so the read starts over.
          return read();
        }
        if (stale) state.token = "";
        else if (code !== "403" && code !== "429")
          throw rainFail(
            code || (reason?.name === "SyntaxError" ? "parse" : "fetch"),
          );
        hold("until", 3600, reason.after, code);
      }
      if (!Array.isArray(body?.data) || !body.data.length) {
        if (typeof body?.Info !== "string") throw rainFail("parse");
        if (
          !sizes.length ||
          // A full last page is the end only with the usual message and recent readings.
          (sizes.length > 1 &&
            sizes.at(-1) >= sizes[0] &&
            !(/^Nenhum resultado/.test(body.Info) && newest > at)) ||
          // Between two stamps a missing page of 3,600 or more leaves both short, as one stamp holds up to 3,500.
          edges.some(
            (t) =>
              t < at - 600000 &&
              count(t) + count(t + 600000) < count(t - 600000),
          )
        )
          throw rainFail("incomplete");
        return [
          list,
          (from) => [...counts].reduce((n, [t, c]) => n + (t > from && c), 0),
        ];
      }
      if (
        sizes.push(body.data.length) > 20 ||
        list.length + body.data.length > 80000 ||
        typeof body.scroll !== "string"
      )
        throw rainFail("pages");
      let from = Infinity,
        to = newest || 0;
      for (const reading of body.data) {
        const t = Date.parse(String(reading?.datahora).replace(" ", "T") + "Z");
        if (t < from) from = t;
        if (t > to) to = t;
        counts.set(t, count(t) + 1);
        list.push([t, reading]);
      }
      // Readings come in time order on ten-minute stamps, so a page starts at the last stamp of the one before or the next.
      if (from === newest + 600000) edges.push(newest);
      else if (newest ? from !== newest : from > at - 10200000)
        throw rainFail("incomplete");
      newest = to;
      url =
        origins.rain +
        "controle-paginacao/pagina?scroll=" +
        encodeURIComponent(body.scroll);
    }
  };
  state.lease = at + 900000;
  if (state.token) await save();
  try {
    if (!state.token) await signIn();
    const [list, since] = await read(),
      feed = rain(list, at),
      gauges = feed.rows.length + feed.dry.length + feed.dropped,
      grown = since(state.mark - 3600000) > state.tail + 50,
      idle = at - state.mark;
    // The hourly reports of dry gauges move the readings by a third between runs. After an hour a drop is accepted.
    if (
      at - state.full < 3600000 &&
      (gauges < state.gauges * 0.8 || list.length < state.readings / 2)
    )
      throw rainFail("incomplete");
    // On a dry night 160 readings or more arrive in any 20 minutes. Clocks ahead cannot hide a service that stopped.
    if (!grown && idle > 1200000 && idle < 3600000) throw rainFail("stalled");
    if (grown || idle >= 3600000)
      Object.assign(state, { mark: at, tail: since(at - 3600000) });
    Object.assign(state, { full: at, gauges, readings: list.length });
    return feed;
  } finally {
    state.lease = at + (rainEvery - 10) * 1000;
    await save().catch(() => {});
  }
}
// The differences between whole-number pairs as text. decodeLine in app.js reads it.
function encodeLine(pairs) {
  let x = 0,
    y = 0,
    line = "";
  function emit(n) {
    n = n < 0 ? -2 * n - 1 : 2 * n;
    while (n >= 32) {
      line += String.fromCharCode(95 + (n & 31));
      n >>= 5;
    }
    line += String.fromCharCode(63 + n);
  }
  for (const [a, b] of pairs) {
    emit(a - x);
    emit(b - y);
    x = a;
    y = b;
  }
  return line;
}
// Lossless delta encoding for the coordinates published at thousandth-degree precision.
function compactAlerts(rows) {
  for (const row of rows) {
    if (
      !row.paths.every((path) =>
        path.every(
          ([x, y]) =>
            Math.round(x * 1000) / 1000 === x &&
            Math.round(y * 1000) / 1000 === y,
        ),
      )
    )
      continue;
    row.encoded = row.paths.map((path) =>
      encodeLine(
        path.map(([lat, lng]) => [
          Math.round(lat * 1000),
          Math.round(lng * 1000),
        ]),
      ),
    );
    delete row.paths;
  }
  return rows;
}
function alerts(xml, now) {
  if (!xml.includes("<feed") || !xml.includes("</feed>")) throw Error("CAP");
  let out = [],
    replaced = new Set(),
    listed = [];
  for (const a of xml.split("<entry>").slice(1)) {
    const field = (key) => {
      const start = a.indexOf("<" + key + ">");
      if (start < 0) return "";
      const end = a.indexOf("</" + key + ">", start);
      return end < 0 ? "" : decode(a.slice(start + key.length + 2, end).trim());
    };
    listed.push(field("identifier"));
    if (field("status") != "Actual" || field("scope") != "Public") continue;
    if (["Update", "Cancel"].includes(field("msgType")))
      field("references")
        .split(/\s+/)
        .forEach((s) => replaced.add(s.split(",")[1]));
    if (!["Update", "Alert"].includes(field("msgType"))) continue;
    let end = Date.parse(field("expires")),
      t = Date.parse(field("onset") || field("sent"));
    if (!(end > now && t <= now)) continue;
    const paths = [];
    for (const m of a.matchAll(/<polygon>([^<]+)<\/polygon>/g)) {
      const points = [];
      for (const pair of m[1].matchAll(/(-?[\d.]+),(-?[\d.]+)/g)) {
        const lat = +pair[1],
          lng = +pair[2],
          prev = points[points.length - 1];
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          Math.abs(lat) > 90 ||
          Math.abs(lng) > 180
        )
          continue;
        if (!prev || lat !== prev[0] || lng !== prev[1])
          points.push([lat, lng]);
      }
      if (points.length >= 3) paths.push(points);
    }
    if (!paths.length) continue;
    let poly = paths.reduce((a, b) => (a.length > b.length ? a : b)),
      [lat, lng] = [0, 1].map(
        (i) => poly.reduce((n, p) => p[i] + n, 0) / poly.length,
      ),
      text = field("description") || field("headline"),
      instruction = field("instruction");
    out.push({
      id: field("identifier"),
      name: field("areaDesc"),
      event: field("event").split(" - ").pop(),
      text,
      // What to do, as published. Absent when it is empty or already in the text above.
      instruction: text.includes(instruction) ? undefined : instruction,
      source: field("senderName"),
      sent: Date.parse(field("sent")),
      t,
      end,
      paths,
      lat,
      lng,
    });
  }
  out = out.filter((a) => !replaced.has(a.id));
  out.seen = [...listed, ...replaced];
  return out;
}
// Civil Defense drops a message about 12 hours after sending it, even one still in force.
// One that leaves earlier may have been withdrawn, so it is not kept.
function keepAlerts(old, item) {
  const seen = new Set(item.rows.seen),
    kept = old.filter((row) => {
      const age = item.at - row.sent;
      return (
        !seen.has(row.id) &&
        row.end > item.at &&
        age >= 11.75 * 3600000 &&
        age < 7 * 86400000
      );
    }),
    all = [...item.rows, ...kept];
  // Offices replace a warning with a new one that has no reference to it.
  const renewed = (row) =>
    all.some(
      (next) =>
        next.sent > row.sent &&
        next.end >= row.end &&
        next.source === row.source &&
        next.event === row.event &&
        JSON.stringify(next.paths) === JSON.stringify(row.paths),
    );
  for (const row of kept)
    if (!renewed(row)) item.rows.push({ ...row, kept: true });
  return item;
}
// Only classify explicit provider labels. A municipality reference cannot locate a fault.
function isRural(area) {
  return /\b(?:rural|rurais|interior)\b/i.test(
    String(area || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, ""),
  );
}
function scopePower(row) {
  if (row.rural != null) return row;
  let rural = 0;
  if (row.districts) {
    row.districts = row.districts
      .filter(([name, n]) => {
        if (!isRural(name)) return true;
        rural += Number(n);
        return false;
      })
      .slice(0, 5);
  }
  if (row.incidents) {
    row.incidents = row.incidents.filter(([, , n, name]) => {
      if (!isRural(name)) return true;
      rural += Number(n);
      return false;
    });
  }
  row.rural = rural;
  row.n = Math.max(0, row.n - rural);
  return row;
}
// CPFL spells a few municipality names differently from IBGE.
const cpflNames = {
  3504602: "Bady Bassit",
  3509601: "Campo Limpo",
  4301701: "Barão do Cotegipe",
};
function power(k, str, cities) {
  if (k === "cpfl") {
    const d = JSON.parse(str).dados[0],
      t = brTime(d.ultimaAtualizacao);
    return d.cidades
      .filter(
        (c) =>
          cities[c.codIbge] &&
          [cities[c.codIbge][0], cpflNames[c.codIbge]].some(
            (name) => name && fold(name) === fold(c.nome),
          ),
      )
      .map((c) => ({
        id: c.codIbge,
        t,
        company:
          c.idDistribuidora === "RGE" ? "RGE" : "CPFL " + c.idDistribuidora,
        total: c.quantidadeClientesAtivos,
        districts: c.bairros
          .filter((b) => b.nome && b.totalEmergencias > 0)
          .sort((a, b) => b.totalEmergencias - a.totalEmergencias)
          .map((b) => [b.nome, b.totalEmergencias]),
        n: c.bairros.reduce((s, b) => s + b.totalEmergencias, 0),
        planned: c.bairros.reduce((s, b) => s + b.totalProgramadas, 0),
      }))
      .map(scopePower);
  }
  if (k === "copel") {
    const events = JSON.parse(str).ocorrencias,
      lookup = Object.fromEntries(
        Object.keys(cities)
          .filter((id) => id.startsWith("41"))
          .map((id) => [fold(cities[id][0]), id]),
      );
    let group = {};
    for (let e of events) {
      let id = lookup[fold(e.municipio)];
      if (!id || e.tipo_evento !== "INTERRUPCAO (Confirmado)") continue;
      let row = (group[id] ??= {
        id,
        n: 0,
        planned: 0,
        company: "Copel",
        rural: 0,
        incidents: [],
      });
      if (!e.eh_programada && isRural(e.bairro)) {
        row.rural += +e.qtd_consumidores;
        continue;
      }
      row[e.eh_programada ? "planned" : "n"] += +e.qtd_consumidores;
      if (
        !e.eh_programada &&
        +e.qtd_consumidores > 0 &&
        e.latitude > -27 &&
        e.latitude < -22 &&
        e.longitude > -55 &&
        e.longitude < -48
      )
        row.incidents.push([
          +Number(e.latitude).toFixed(4),
          +Number(e.longitude).toFixed(4),
          +e.qtd_consumidores,
          e.bairro || "",
        ]);
    }
    return Object.values(group);
  }
  let d = JSON.parse(
      decode(str.match(/id="faltaEnergiaTableData"\s+value="([^"]+)"/)[1]),
    ),
    t = brTime(d.Operacao.DataDaAtualizacao);
  return d.MapaClientes.filter((c) => cities[c.IdMunicipio]).map((c) => ({
    t,
    id: c.IdMunicipio,
    n: c.ClientesSemLuz,
    total: c.ClientesTotais,
    company: "Enel " + k.toUpperCase(),
  }));
}
const usOrigins = {
  uspower: "https://massoutage.com/api/v1/live/county-utilities",
  usfire:
    "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0/query?where=IncidentTypeCategory%3D%27WF%27%20AND%20FireOutDateTime%20IS%20NULL&outFields=UniqueFireIdentifier,IncidentName,POOState,IncidentSize,PercentContained,ModifiedOnDateTime_dt,FireDiscoveryDateTime,POOCounty&f=geojson",
  usfireperimeter:
    "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters_Current/FeatureServer/0/query?where=attr_IncidentTypeCategory%3D%27WF%27%20AND%20attr_FireOutDateTime%20IS%20NULL%20AND%20%28attr_PercentContained%20IS%20NULL%20OR%20attr_PercentContained%3C100%29%20AND%20attr_ModifiedOnDateTime_dt%3ECURRENT_TIMESTAMP-INTERVAL%20%273%27%20DAY&outFields=attr_UniqueFireIdentifier,attr_ModifiedOnDateTime_dt,poly_PolygonDateTime,poly_DateCurrent&orderByFields=attr_ModifiedOnDateTime_dt%20DESC&maxAllowableOffset=0.001&geometryPrecision=3&f=geojson",
  usriver:
    "https://mapservices.weather.noaa.gov/eventdriven/rest/services/water/riv_gauges/MapServer/0/query?where=units%3D%27ft%27%20AND%20flood%3C%3E%27%27&outFields=gaugelid,status,location,waterbody,state,obstime,action,flood,observed&geometryPrecision=5&f=geojson",
  usalert:
    "https://api.weather.gov/alerts/active?status=actual&message_type=alert,update&region_type=land",
};
const winterWarning = /^(Blizzard|Winter Storm|Ice Storm|Lake Effect Snow) Warning$/i;
usOrigins.usrivermore = usOrigins.usriver.replace(
  "flood%3C%3E%27%27",
  "observed%3C%3E%27%27%20AND%20%28flood%3D%27%27%20OR%20flood%20IS%20NULL%29",
);
function usOutages(str, at, index) {
  const { data, meta } = JSON.parse(str),
    t = Date.parse(data?.updated_at);
  if (!Array.isArray(data?.rows) || !Number.isFinite(t) || at - t > 5400000)
    throw Error("No current outage report");
  const groups = new Map();
  for (const s of data.rows) {
    const id = String(s.fips).padStart(5, "0"),
      geo = index[id],
      n = Number(s.customers_out);
    if (!geo || !Number.isSafeInteger(n) || n <= 0) continue;
    if (!groups.has(id))
      groups.set(id, {
        id,
        t,
        county: geo[0],
        name: geo[1],
        lat: geo[2],
        lng: geo[3],
        n: 0,
        providers: [],
      });
    const row = groups.get(id);
    row.providers.push([String(s.utility_id), s.utility_name || "Utility", n]);
    row.n += n;
  }
  const delayed = meta?.live?.status === "delayed" || at - t > 1800000;
  return {
    at,
    rows: [...groups.values()],
    delayed,
    notice: delayed ? meta?.live?.notice : null,
    updated: t,
  };
}
function usFeed(key, str, at) {
  const d = JSON.parse(str),
    rows = [];
  if (!Array.isArray(d.features)) throw Error("Missing GeoJSON");
  const states = new Set(
    "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(
      " ",
    ),
  );
  for (const f of d.features) {
    const g = f.geometry,
      p = f.properties;
    if (!p) continue;
    if (key === "usalert") {
      let end = Math.min(
          Date.parse(p.expires),
          p.ends ? Date.parse(p.ends) : Infinity,
        ),
        t = Date.parse(p.effective || p.sent);
      if (
        !(p.status === "Actual" && t <= at && at < end) ||
        !p.geocode?.UGC?.some((s) => states.has(s.slice(0, 2)))
      )
        continue;
      const tornado = /^Tornado (Watch|Warning|Emergency)$/i.test(p.event);
      const event = {
        id: p.id || f.id,
        name: p.areaDesc || p.event,
        event: p.event,
        source: p.senderName,
        text:
          [p.description, p.instruction].filter(Boolean).join("\n\n") ||
          p.headline,
        t,
        end,
        tornado,
      };
      if (!["Polygon", "MultiPolygon"].includes(g?.type)) {
        if (tornado) {
          const counties = p.geocode.UGC.filter(
            (code) =>
              /^[A-Z]{2}C[0-9]{3}$/.test(code) && states.has(code.slice(0, 2)),
          );
          if (counties.length) rows.push({ ...event, counties });
        } else if (winterWarning.test(p.event)) {
          // NWS issues these by forecast zone, without a polygon.
          const zones = p.geocode.UGC.filter(
            (code) =>
              /^[A-Z]{2}Z[0-9]{3}$/.test(code) && states.has(code.slice(0, 2)),
          );
          if (zones.length) rows.push({ ...event, zones });
        }
        continue;
      }
      const polygons = (
        g.type === "Polygon" ? [g.coordinates] : g.coordinates
      ).filter((a) => a[0]?.length >= 3);
      const paths = polygons.map((a) => a[0].map(([x, y]) => [y, x]));
      if (polygons.some((p) => p.length > 1))
        event.holes = polygons.map((p) =>
          p.slice(1).map((r) => r.map(([x, y]) => [y, x])),
        );
      if (!paths.length) continue;
      const poly = paths.reduce((a, b) => (a.length > b.length ? a : b));
      const [lat, lng] = [0, 1].map(
        (i) => poly.slice(1).reduce((s, v) => s + v[i], 0) / (poly.length - 1),
      );
      rows.push({ ...event, paths, lat, lng });
    } else {
      if (!g || g.type !== "Point") continue;
      const [lng, lat] = g.coordinates;
      if (g.type !== "Point" || !Number.isFinite(lat) || !Number.isFinite(lng))
        continue;
      if (key === "usfire") {
        const state = p.POOState?.replace(/^US-/, ""),
          t = p.ModifiedOnDateTime_dt;
        if (
          !states.has(state) ||
          !(t > at - 72 * 3600000 && t <= at) ||
          p.PercentContained === 100
        )
          continue;
        rows.push({
          id: p.UniqueFireIdentifier || f.id,
          name: (p.IncidentName || p.POOCounty || "Wildfire") + ", " + state,
          acres: p.IncidentSize,
          contained: p.PercentContained,
          county: p.POOCounty,
          t,
          lat,
          lng,
        });
      } else {
        const t = Date.parse(p.obstime?.replace(" ", "T") + "Z");
        if (
          !states.has(p.state) ||
          !(t > at - 6 * 3600000 && t <= at) ||
          !p.observed?.trim() ||
          !Number.isFinite(+p.observed) ||
          ![
            "not_defined",
            "action",
            "minor",
            "moderate",
            "major",
            "no_flooding",
            "low_threshold",
          ].includes(p.status)
        )
          continue;
        const name = [
          p.waterbody,
          p.location !== p.waterbody ? p.location : "",
          p.state,
        ]
          .filter(Boolean)
          .join(" · ");
        rows.push({
          id: p.gaugelid,
          name,
          stage: +p.observed,
          action: p.action?.trim() ? +p.action : null,
          flood: p.flood?.trim() && Number.isFinite(+p.flood) ? +p.flood : null,
          rank: { major: 6, moderate: 5, minor: 4, action: 2 }[p.status] || 0,
          t,
          lat,
          lng,
        });
      }
    }
  }
  if (key.startsWith("usriver") && !rows.length)
    throw Error("No current gauge readings");
  return {
    at,
    rows,
    partial: !!(
      d.properties?.exceededTransferLimit ||
      d.exceededTransferLimit ||
      d.pagination?.next
    ),
  };
}
function fireTurn(path) {
  return path.reduce((sum, [lat, lng], i) => {
    const [v, u] = path.at(i - 1);
    return (
      sum +
      (lng - u) *
        (Math.sin((lat * Math.PI) / 180) + Math.sin((v * Math.PI) / 180))
    );
  }, 0);
}
function fireOutline(g) {
  const rings = [],
    same = (a, b) => a[0] === b[0] && a[1] === b[1];
  if (!["Polygon", "MultiPolygon"].includes(g?.type)) return null;
  const source = [g.coordinates].flat(g.type === "Polygon" ? 1 : 2);
  if (!source.length) return null;
  for (const ring of source) {
    if (!Array.isArray(ring)) return null;
    const path = [];
    for (const pair of ring) {
      const point = [
        Math.round(pair?.[1] * 1000) / 1000,
        Math.round(pair?.[0] * 1000) / 1000,
      ];
      if (!(Math.abs(point[0]) <= 90 && Math.abs(point[1]) <= 180)) return null;
      if (path.length > 1 && same(path.at(-2), point)) path.pop();
      else if (!path.length || !same(path.at(-1), point)) path.push(point);
    }
    let a = 0,
      b = path.length - 1;
    while (
      b - a > 1 &&
      (same(path[a], path[b]) ||
        same(path[a], path[b - 1]) ||
        same(path[a + 1], path[b]))
    )
      if (same(path[a + 1], path[b])) a++;
      else b--;
    const closed = path.slice(a, b + 1);
    if (closed.length > 2 && Math.abs(fireTurn(closed)) > 1e-9)
      rings.push(closed);
  }
  return rings;
}
function plausibleFire(paths, reported, [x, y]) {
  const rad = Math.PI / 180,
    acres = 247.105,
    pad = 5 / 111.195,
    reach = pad / Math.cos(y * rad),
    limit = 2 * reported + Math.PI * 5 ** 2 * acres;
  let turn = 0,
    south = 90,
    north = -90,
    west = 180,
    east = -180;
  for (const path of paths) {
    turn += Math.abs(fireTurn(path));
    for (const [lat, lng] of path) {
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      west = Math.min(west, lng);
      east = Math.max(east, lng);
    }
  }
  const wide = (east - west) * Math.cos(((north + south) / 2) * rad);
  return (
    y >= south - pad &&
    y <= north + pad &&
    x >= west - reach &&
    x <= east + reach &&
    ((turn * rad) / 2) * 6371 ** 2 * acres <= limit &&
    ((north - south) ** 2 + wide ** 2) * 111.195 ** 2 * acres <= 10 * limit &&
    fireKm(paths, x, y) <= 5
  );
}
// Local kilometers around the origin. Count crossings across all rings so
// holes and disconnected polygons have the same fill rule as the map.
function fireKm(paths, x, y) {
  const scale = 111.195 * Math.cos((y * Math.PI) / 180);
  let inside = false,
    nearest = Infinity;
  for (const ring of paths) {
    let ax = (ring.at(-1)[1] - x) * scale,
      ay = (ring.at(-1)[0] - y) * 111.195;
    for (const [lat, lng] of ring) {
      const bx = (lng - x) * scale,
        by = (lat - y) * 111.195,
        dx = bx - ax,
        dy = by - ay,
        t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      nearest = Math.min(nearest, Math.hypot(ax + t * dx, ay + t * dy));
      if ((ay > 0) !== (by > 0) && ax - (ay * dx) / dy > 0) inside = !inside;
      ax = bx;
      ay = by;
    }
  }
  return inside ? 0 : nearest;
}
function firePerimeters(text, fires, at) {
  const d = JSON.parse(text),
    incidents = JSON.parse(fires),
    origins = new Map(
      incidents.features.map((f) => [f?.properties?.UniqueFireIdentifier, f]),
    ),
    rows = [],
    withheld = {},
    seen = new Set(),
    dated = (time) =>
      typeof time === "number" && time >= Date.UTC(2000) && time <= at
        ? time
        : null;
  let budget = 110000,
    cut = false;
  const fits = (entry) => {
    const cost = JSON.stringify(entry).length + 1;
    if (cost > budget) return !(cut = true);
    budget -= cost;
    return true;
  };
  for (const f of d.features) {
    const p = f?.properties,
      id = p?.attr_UniqueFireIdentifier,
      t = p?.attr_ModifiedOnDateTime_dt,
      origin = origins.get(id);
    if (
      !/^[A-Za-z0-9.-]{1,40}$/.test(typeof id === "string" ? id : "") ||
      !Array.isArray(origin?.geometry?.coordinates) ||
      seen.has(id) ||
      !(t > at - 72 * 3600000 && t <= at) ||
      (dated(p.poly_PolygonDateTime) ?? dated(p.poly_DateCurrent)) == null
    )
      continue;
    seen.add(id);
    const paths = fireOutline(f.geometry),
      reported = Math.max(origin.properties.IncidentSize, 0) || 0,
      why = !paths
        ? "invalid"
        : !paths.length
          ? "small"
          : !plausibleFire(paths, reported, origin.geometry.coordinates)
            ? "mismatch"
            : "";
    if (why) {
      if (fits([id, why])) withheld[id] = why;
      continue;
    }
    const [row] = compactAlerts([
      {
        id,
        t: dated(p.poly_PolygonDateTime),
        edited: dated(p.poly_DateCurrent),
        paths,
      },
    ]);
    if (fits(row)) rows.push(row);
  }
  return {
    at,
    rows,
    withheld,
    partial: !!(
      cut ||
      d.properties?.exceededTransferLimit ||
      incidents.properties?.exceededTransferLimit
    ),
  };
}
const pomApi = "https://poweroutmap.com/api/v1/outages/";
function pomTimestamp(page, at) {
  const t = Date.parse(page?.meta?.updated);
  if (
    !Array.isArray(page?.data) ||
    !Number.isFinite(t) ||
    t > at + 120000 ||
    at - t > 1800000
  )
    throw Error("Stale county report");
  return t;
}
usOrigins.usquake =
  "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson";
function nearOutline(outline, km) {
  const turn = (d) => ((d + 540) % 360) - 180;
  const rings = outline.features[0].geometry.coordinates.map(([ring]) => {
    const xs = ring.map((c) => c[0]),
      ys = ring.map((c) => c[1]),
      west = Math.min(...xs),
      east = Math.max(...xs);
    return {
      ring,
      south: Math.min(...ys),
      north: Math.max(...ys),
      mid: (west + east) / 2,
      half: (east - west) / 2,
    };
  });
  return (lat, lng) => {
    const scale = Math.cos((lat * Math.PI) / 180) * 111.32,
      dy = km / 110.57,
      dx = km / Math.max(scale, 1);
    for (const { ring, south, north, mid, half } of rings) {
      if (
        lat < south - dy ||
        lat > north + dy ||
        Math.abs(turn(lng - mid)) > half + dx
      )
        continue;
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x, y] = ring[i],
          [u, v] = ring[j];
        if (y > lat !== v > lat && lng < ((u - x) * (lat - y)) / (v - y) + x)
          inside = !inside;
        const ax = turn(x - lng) * scale,
          ay = (y - lat) * 110.57,
          vx = turn(u - x) * scale,
          vy = (v - y) * 110.57,
          len = vx * vx + vy * vy,
          f = len ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / len)) : 0;
        if (Math.hypot(ax + f * vx, ay + f * vy) <= km) return true;
      }
      if (inside) return true;
    }
    return false;
  };
}
function usQuakes(str, at, near) {
  const d = JSON.parse(str),
    made = d.metadata?.generated,
    rows = [],
    seen = new Set();
  let dropped = 0;
  if (
    !Array.isArray(d.features) ||
    !Number.isFinite(made) ||
    made > at + 120000 ||
    at - made > 900000
  )
    throw Error("No current earthquake list");
  for (const f of d.features) {
    const p = f?.properties,
      place = f?.geometry?.coordinates,
      [lng, lat, depth] = Array.isArray(place) ? place : [];
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lng) > 180 ||
      !near(lat, lng) ||
      (typeof p?.type === "string" && p.type !== "earthquake") ||
      p?.status === "deleted" ||
      (Number.isFinite(p?.time) && p.time <= at - 86400000) ||
      seen.has(f.id)
    )
      continue;
    if (
      p?.type !== "earthquake" ||
      !["automatic", "reviewed"].includes(p.status) ||
      !Number.isFinite(p.mag) ||
      p.mag < 2.45 ||
      p.mag > 10 ||
      !Number.isFinite(p.time) ||
      p.time > at ||
      typeof f.id !== "string" ||
      !/^[a-z0-9_]{4,40}$/i.test(f.id)
    ) {
      dropped++;
      continue;
    }
    seen.add(f.id);
    const row = {
      id: f.id,
      name:
        typeof p.place === "string" && p.place
          ? p.place.slice(0, 120)
          : lat.toFixed(2) + ", " + lng.toFixed(2),
      mag: p.mag,
      magType: typeof p.magType === "string" ? p.magType.slice(0, 12) : "",
      depth: Number.isFinite(depth) && Math.abs(depth) <= 1000 ? depth : null,
      t: p.time,
      status: p.status,
      lat,
      lng,
    };
    if (Number.isInteger(p.sig) && p.sig > 600 && p.sig <= 3000)
      row.sig = p.sig;
    if (p.tsunami === 1) row.tsunami = 1;
    rows.push(row);
  }
  // A complete global bulletin can legitimately have no nearby earthquakes.
  if (!rows.length && (dropped || d.metadata.count !== d.features.length ||
      !d.features.some(f => f?.properties?.type === "earthquake" &&
        Number.isFinite(f.properties.time) && f.properties.time > at - 86400000 &&
        f.properties.time <= at && Number.isFinite(f.geometry?.coordinates?.[0]) &&
        Number.isFinite(f.geometry?.coordinates?.[1]))))
    throw Error("No valid earthquake bulletin");
  return {
    at,
    rows,
    partial: dropped > 0 || d.metadata.count !== d.features.length,
  };
}
async function nationalOutages(at, index, load = read) {
  const result = new Map();
  const [mass, first, names] = await Promise.allSettled([
    load(usOrigins.uspower).then((s) => usOutages(s, at, index)),
    load(pomApi + "counties?limit=500").then(JSON.parse),
    load(pomApi + "utilities?limit=100").then(JSON.parse),
  ]);
  const base = mass.value;
  for (const a of base?.rows || []) result.set(a.id, a);
  let pomTime,
    companies = [],
    incomplete = false;
  try {
    const top = names.value,
      t = pomTimestamp(top, at);
    for (const p of top.data) {
      const stamp = p.reported_at ? Date.parse(p.reported_at) : t;
      if (
        !p.previous_reading &&
        stamp > at - 1800000 &&
        stamp <= at + 120000 &&
        Number.isSafeInteger(p.customers_out) &&
        p.customers_out > 0 &&
        typeof p.name === "string"
      )
        companies.push([p.name, p.customers_out, stamp]);
    }
  } catch {}
  try {
    const page = first.value,
      t = pomTimestamp(page, at);
    const count = Math.ceil(page.meta.count / 500);
    if (!Number.isInteger(count) || count > 7)
      throw Error("Invalid page count");
    const pages = await Promise.allSettled(
      Array.from({ length: Math.max(0, count - 1) }, (_, i) =>
        load(pomApi + "counties?limit=500&offset=" + (i + 1) * 500).then(
          JSON.parse,
        ),
      ),
    );
    pomTime = t;
    const seen = new Set();
    for (const p of [page, ...pages.map((x) => x.value)]) {
      if (p?.meta?.updated !== page.meta.updated || !Array.isArray(p?.data)) {
        incomplete = true;
        continue;
      }
      for (const s of p.data) {
        const id = String(s.fips).padStart(5, "0"),
          geo = index[id],
          n = s.customers_out;
        if (!geo || !Number.isSafeInteger(n) || n <= 0) continue;
        seen.add(id);
        const prev = result.get(id);
        result.set(id, {
          id,
          t,
          n,
          county: geo[0],
          name: geo[1],
          lat: geo[2],
          lng: geo[3],
          source: "pom",
          // Only pair the county estimate with the denominator in that same reading.
          ...(Number.isSafeInteger(s.customers) && s.customers >= n
            ? { total: s.customers }
            : {}),
          providers: prev?.providers || [],
          otherTime: prev?.t,
        });
      }
    }
    if (seen.size < page.meta.count) incomplete = true;
  } catch {
    incomplete = true;
  }
  if (!base && !pomTime) throw Error("No current reports");
  return {
    at,
    rows: [...result.values()],
    companies,
    pomTime,
    updated: base?.updated,
    delayed: base?.delayed,
    notice: base?.notice,
    partial: incomplete || !base,
  };
}
async function collect(key, cities, q) {
  let at = Date.now(),
    rows,
    partial = false;
  if (key === "usquake")
    return usQuakes(
      await read(usOrigins.usquake),
      at,
      nearOutline(JSON.parse(assets["/usoutline.json"][1]), 300),
    );
  if (key === "uspower")
    return nationalOutages(at, JSON.parse(assets["/uscountyindex.json"][1]));
  if (key === "usfireperimeter")
    return firePerimeters(
      ...(await Promise.all([key, "usfire"].map((k) => read(usOrigins[k])))),
      at,
    );
  if (Object.hasOwn(usOrigins, key))
    return usFeed(key, await read(usOrigins[key]), at);
  if (key === "rain") return rainFeed(at, q);
  if (key === "report") {
    if (!/^bacia=[a-z0-9_]{2,20}&pm=\d{1,5}&s=\d{1,5}&sr=\d{0,5}$/.test(q))
      throw Error("Station");
    rows = report(
      await read(
        "https://sace.sgb.gov.br/niveis/relatorio.php?apenas_grafico=sim&" + q,
      ),
    );
  } else if (key === "fire") {
    let res = await Promise.allSettled(
      [0, 1].map(async (n) => {
        let day = new Date(at - n * 86400000)
          .toISOString()
          .slice(0, 10)
          .replaceAll("-", "");
        return fire(
          await read(origins.fire + "focos_diario_br_" + day + ".csv"),
          at,
        );
      }),
    );
    if (res.every((r) => r.status === "rejected")) throw Error("INPE");
    partial = res.some((r) => r.status === "rejected");
    let map = new Map();
    for (let item of res.flatMap((r) => r.value || [])) {
      let a = map.get(item.id);
      if (!a) map.set(item.id, item);
      else {
        a.n += item.n;
        a.points.push(...item.points);
      }
    }
    rows = [...map.values()];
  } else {
    let raw = await read(origins[key]);
    rows =
      key === "alert"
        ? alerts(raw, at)
        : key === "river"
          ? river(raw)
          : power(key, raw, cities);
    if (!["alert", "copel"].includes(key) && !rows.length)
      throw Error("No records");
  }
  return { at, rows, partial };
}
export { collect, origins, isRural, scopePower, keepAlerts };

// Stream only the fixed, public, country-specific payload. The data branch
// survives an upstream publishing interruption and contains its own as-of dates.
async function plantSnapshot(id) {
  if (!["plants-us", "plants-br", "turbines-us", "dams-br"].includes(id))
    return new Response(null, { status: 404 });
  const response = await fetch(
    "https://raw.githubusercontent.com/Tokens4Humanity/geowatch/observations/" +
      (id === "dams-br" ? "dams/br.json" : id === "turbines-us" ? "us-wind.json?schema=1" : id === "plants-us" ? "us.json?schema=3" : "br.json?schema=3"),
    {
      cf: {
        cacheEverything: true,
        cacheTtlByStatus: { "200-299": 3600, "400-599": 0 },
      },
    },
  );
  if (!response.ok) return new Response(null, { status: 503 });
  return new Response(response.body, {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public,max-age=1800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
