(() => {
  const minute = 60000,
    day = 1440 * minute,
    every = 15 * minute,
    delayed = 45 * minute,
    source = "https://apiprevmet3.inmet.gov.br/avisos/ativos",
    site = "https://avisos.inmet.gov.br/",
    past = ["/br/weather-warnings/before-or-after", "/weather-warnings/before-or-after"];
  const levels = {
    "Perigo Potencial": { en: "Potential danger", color: "#facc15" },
    Perigo: { en: "Danger", color: "#f97316" },
    "Grande Perigo": { en: "Great danger", color: "#dc2626" },
  };
  const events = {
    "Acumulado de Chuva": "Heavy rainfall total",
    "Baixa Umidade": "Low humidity",
    "Chuvas Intensas": "Heavy rain",
    "Declínio de Temperatura": "Temperature drop",
    Geada: "Frost",
    Neve: "Snow",
    Nevoeiro: "Fog",
    "Onda de Calor": "Heat wave",
    "Onda de Frio": "Cold wave",
    Tempestade: "Storm",
    Vendaval: "Windstorm",
    "Ventos Costeiros": "Coastal winds",
  };
  const wait = (n) => Math.min(2 ** (n - 1), 15) * minute;
  const clock = (text) =>
    /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(text)
      ? Date.parse(text.replace(" ", "T") + ":00-03:00")
      : NaN;
  const shapes = (text) => {
    const { type, coordinates } = JSON.parse(text),
      parts = { Polygon: [coordinates], MultiPolygon: coordinates }[type];
    if (
      !parts?.length ||
      !parts.every(
        (rings) =>
          rings.length &&
          rings.every(
            (ring) =>
              ring.length > 3 &&
              ring.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)),
          ),
      )
    )
      throw Error("Unreadable outline");
    return parts.map((rings) =>
      rings.map((ring) => ring.map(([x, y]) => [y, x])),
    );
  };
  const parse = (body) => {
    if (!Array.isArray(body?.hoje) || !Array.isArray(body.futuro))
      throw Error("No warnings in response");
    const newest = new Map();
    for (const item of [...body.hoje, ...body.futuro]) {
      const known = newest.get(item?.id_aviso);
      if (!known || +item.id_sequencia > +known.id_sequencia)
        newest.set(item?.id_aviso, item);
    }
    const rows = [];
    let partial = false;
    for (const item of newest.values())
      try {
        if (item.encerrado) continue;
        const start = clock(item.inicio),
          end = clock(item.fim);
        if (
          !item.id ||
          !item.descricao ||
          !levels[item.severidade] ||
          !(end > start)
        )
          throw Error("Unreadable warning");
        rows.push({
          id: item.id,
          event: item.descricao,
          level: item.severidade,
          start,
          end,
          parts: shapes(item.poligono),
          risks: [item.riscos ?? []].flat().map(String),
          advice: [item.instrucoes ?? []].flat().map(String),
          places: String(item.estados || "")
            .split(",")
            .filter(Boolean),
          cities: String(item.geocodes || "").match(/\d{7}/g) || [],
        });
      } catch {
        partial = true;
      }
    const order = Object.keys(levels);
    rows.sort(
      (a, b) =>
        order.indexOf(b.level) - order.indexOf(a.level) || a.start - b.start,
    );
    return { rows, partial };
  };
  const phase = ({ start, end }, now) =>
    end <= now ? "" : start <= now ? "now" : start <= now + day ? "soon" : "";
  const covers = ({ parts }, lat, lng) =>
    parts.some((rings) => {
      let inside = false;
      for (const ring of rings)
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [a, x] = ring[i],
            [b, y] = ring[j];
          if (a > lat !== b > lat && lng < ((y - x) * (lat - a)) / (b - a) + x)
            inside = !inside;
        }
      return inside;
    });
  const label = ({ now, time, rows, partial, failed }, t) => {
    if (!time)
      return failed
        ? t("indisponível", "unavailable")
        : t("carregando…", "loading…");
    const active = rows.filter((row) => phase(row, now) === "now").length,
      soon = rows.filter((row) => phase(row, now) === "soon").length;
    return [
      active
        ? active + t(" em vigor", " in force")
        : t("nenhum aviso em vigor", "no warning in force"),
      soon && "+" + soon + t(" nas próximas 24 h", " in the next 24 h"),
      partial && t("incompleto", "incomplete"),
      now - time > delayed && t("em atraso", "delayed"),
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const describe = (row, now, t, stamp) =>
    t(row.event, events[row.event] || row.event) +
    " · " +
    t(row.level, levels[row.level].en) +
    " · " +
    (phase(row, now) === "now"
      ? t("até ", "until ") + stamp(row.end)
      : t("de ", "from ") +
        stamp(row.start) +
        t(" até ", " until ") +
        stamp(row.end));
  // The triangle of a warning in its color, or a dashed one where there is none.
  const sign = (level, size = 20) => {
    const color = levels[level]?.color;
    return (
      '<svg aria-hidden="true" width="' +
      size +
      '" height="' +
      size +
      '" viewBox="0 0 24 24" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M12 2.8 22.3 21H1.7z" ' +
      (color
        ? 'fill="' +
          color +
          '" stroke="' +
          color +
          '"/><path d="M12 9v5.5m0 3v.1" stroke-width="2.4" stroke="' +
          (level === "Perigo Potencial" ? "#131d30" : "#ffffff") +
          '"/>'
        : 'fill="none" stroke="#8992a2" stroke-dasharray="3.5 3"/>') +
      "</svg>"
    );
  };
  // The text of INMET, which it publishes in Portuguese only.
  const texts = (rows, now, { t, esc, stamp }) => {
    const official = t("", "Official text, in Portuguese.");
    return (
      (official && "<p>" + official + "</p>") +
      rows
        .map(
          (row) =>
            "<p><strong>" +
            esc(describe(row, now, t, stamp)) +
            "</strong><br>" +
            [row.places.join(", "), ...row.risks, ...row.advice]
              .map((text) => esc(text.trim()))
              .filter(Boolean)
              .join("<br>") +
            '<br><a href="' +
            site +
            encodeURIComponent(row.id) +
            '" target="_blank" rel="noopener"><u>' +
            t("Ver aviso oficial", "View official warning") +
            "</u></a></p>",
        )
        .join("")
    );
  };
  // One reading serves the overlay, the heat view and the highlights.
  const last = { rows: [], partial: false, time: 0, fails: 0 };
  let due = 0,
    pending = null;
  async function load() {
    try {
      const response = await fetch(source, {
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw Error("HTTP " + response.status);
      Object.assign(last, parse(await response.json()), {
        time: Date.now(),
        fails: 0,
      });
      due = last.time + every;
    } catch {
      due = Date.now() + wait(++last.fails);
    }
    pending = null;
    return last;
  }
  const read = (again) =>
    pending ||
    (Date.now() < (again ? last.time + minute : due)
      ? Promise.resolve(last)
      : (pending = load()));
  window.geowatchInmet = (map, { t, esc, stamp, dialog }) => {
    const stop = new AbortController(),
      pane = map.getPane("inmet") || map.createPane("inmet"),
      canvas = L.canvas({ pane: "inmet" }),
      group = L.layerGroup().addTo(map),
      node = document.createElement("div");
    let picked = null,
      drawn = "";
    pane.style.zIndex = 350;
    pane.style.pointerEvents = "none";
    node.id = "inmet";
    node.innerHTML =
      '<strong></strong><strong role="status"></strong><small></small><small></small><button type="button"></button><small></small><a href="' +
      site +
      '" target="_blank" rel="noopener"><u></u></a><small><a><u></u></a></small>';
    document.querySelector("#mapTools").before(node);
    const current = (now) => last.rows.filter((row) => phase(row, now)),
      chosen = (now) =>
        current(now).filter(
          (row) => !picked || covers(row, picked.lat, picked.lng),
        );
    function paint(rows, now) {
      const key = [
        picked?.lat,
        picked?.lng,
        ...rows.map((row) => row.id + phase(row, now)),
      ].join();
      if (key === drawn) return;
      drawn = key;
      group.clearLayers();
      for (const row of [...rows].reverse()) {
        const soon = phase(row, now) === "soon";
        L.polygon(row.parts, {
          renderer: canvas,
          interactive: false,
          color: levels[row.level].color,
          weight: soon ? 1.5 : 2,
          dashArray: soon ? "6 6" : null,
          fillOpacity: soon ? 0.05 : 0.2,
        }).addTo(group);
      }
      if (picked)
        L.circleMarker(picked, {
          renderer: canvas,
          interactive: false,
          radius: 6,
          color: "#111827",
          weight: 2,
          fillColor: "#ffffff",
          fillOpacity: 1,
        }).addTo(group);
    }
    function render() {
      if (!node.isConnected) return;
      const now = Date.now(),
        { time, partial } = last,
        rows = current(now),
        here = chosen(now);
      paint(rows, now);
      const [title, state, legend, facts, more, note] = node.children,
        write = (line, text) => {
          if (line.textContent !== text) line.textContent = text;
        };
      write(node.querySelector("u"), t("Fonte oficial", "Official source"));
      const before = node.querySelector("small > a");
      before.href = t(...past);
      write(before.firstChild, t("Avisos e desastres passados", "Past warnings and disasters"));
      write(title, t("Avisos meteorológicos", "Weather warnings"));
      write(state, label({ now, time, rows: last.rows, partial, failed: last.fails > 0 }, t));
      const keys = Object.entries(levels)
        .filter(([level]) => rows.some((row) => row.level === level))
        .map(
          ([level, { en, color }]) =>
            '<span><i style="background:' +
            color +
            '"></i>' +
            t(level, en) +
            "</span>",
        )
        .join(" ");
      if (legend.keys !== keys) legend.innerHTML = legend.keys = keys;
      write(
        facts,
        !time
          ? ""
          : !picked
            ? rows.length
              ? t(
                  "Toque no mapa para ver os avisos do local.",
                  "Select a point on the map to see its warnings.",
                )
              : ""
            : here.length
              ? here.map((row) => describe(row, now, t, stamp)).join("\n")
              : t("Nenhum aviso neste ponto.", "No warning at this point."),
      );
      more.hidden = !here.length;
      write(
        more,
        picked ? t("Ver detalhes", "See details") : t("Ver todos", "See all"),
      );
      write(
        note,
        t(
          "Tracejado: em até 24 h. Previsão, não alerta da Defesa Civil.",
          "Dashed: within 24 h. A forecast, not a civil defense alert.",
        ) +
          (time ? t(" Lido às ", " Read at ") + stamp(time, false) + "." : ""),
      );
    }
    async function tick() {
      render();
      if (document.hidden) return;
      await read();
      if (!stop.signal.aborted) render();
    }
    function details() {
      const now = Date.now();
      dialog(
        t("Avisos meteorológicos", "Weather warnings"),
        texts(chosen(now), now, { t, esc, stamp }),
      );
    }
    const pick = ({ latlng }) => {
      picked = latlng;
      render();
    };
    node.children[4].onclick = details;
    map.on("click", pick);
    document.addEventListener("visibilitychange", tick);
    const timer = setInterval(tick, 30000);
    tick();
    return {
      render,
      remove() {
        stop.abort();
        clearInterval(timer);
        map.off("click", pick);
        document.removeEventListener("visibilitychange", tick);
        group.remove();
        canvas.remove();
        node.remove();
      },
    };
  };
  Object.assign(window.geowatchInmet, {
    covers,
    describe,
    events,
    label,
    levels,
    parse,
    phase,
    read,
    sign,
    texts,
    wait,
  });
})();
