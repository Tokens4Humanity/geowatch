(async () => {
  "use strict";
  const $ = (s) => document.querySelector(s),
    all = (s) => [...document.querySelectorAll(s)];
  const stream = new AbortController();
  const get = async (u, cache = "default") => {
    let r = await fetch(u, { signal: stream.signal, cache });
    if (!r.ok) throw Error(r.status);
    return r.json();
  };
  const esc = (s) =>
    String(s ?? "").replace(
      /[<>&"']/g,
      (k) =>
        ({
          "<": "&lt;",
          ">": "&gt;",
          "&": "&amp;",
          '"': "&quot;",
          "'": "&#39;",
        })[k],
    );
  const fold = (s) =>
    String(s)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  const save = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch {
      return false;
    }
  };
  const stored = (k) => {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch {
      return null;
    }
  };
  let en =
    (stored("geowatch.lang") ||
      (navigator.languages || [navigator.language])
        .map((l) => l.slice(0, 2))
        .find((l) => ["en", "pt"].includes(l)) ||
      "en") === "en";
  const t = (p, e) => (en ? e : p),
    locale = () => t("pt-BR", "en-US"),
    num = (n) => Number(n).toLocaleString(locale()),
    mobile = () => matchMedia("(max-width:740px)").matches;
  const stamp = (time, date = true) =>
    new Date(time).toLocaleString(locale(), {
      timeZone: us ? "UTC" : "America/Sao_Paulo",
      ...(date ? { day: "numeric", month: "short" } : {}),
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }) + (us ? " UTC" : " BRT");
  const svg = {
    grid: '<path d="M12 2 6 22M12 2l6 20M4 8h16M7.5 8 16 15M16.5 8 8 15M8 15h8"/>',
    heat: '<path d="M10 14.2V5a2.2 2.2 0 1 1 4.4 0v9.2a4.3 4.3 0 1 1-4.4 0zM12.2 9v8M18 5h2.5M18 9h2.5"/>',
    plant: '<path d="M3 21V10l6 3v-3l6 3 1-10h4l1 18zM7 17h1m4 0h1m4 0h1"/>',
    fire: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M12 1C13.2 7 6.7 8.6 8.7 13 6 12 5.9 9.9 6 8.7 1.6 13 2.4 22.5 12 22.5 20.2 22.5 24 13.2 16.9 7.1 17.1 9 16.3 10.1 15.9 10.5 16.8 6.3 14.4 2.2 12 1ZM12 12c.5 2.7-3.1 3.8-3.1 6.1 0 3.3 6.2 3.3 6.2-.3 0-1.6-1.8-4.1-3.1-5.8Z"/>',
    river:
      '<path d="M2 6q2.5 2.8 5 0t5 0 5 0 5 0M2 12q2.5 2.8 5 0t5 0 5 0 5 0M2 18q2.5 2.8 5 0t5 0 5 0 5 0" stroke-width="2.5"/>',
    power: '<path fill="currentColor" d="M14 2 4.5 13h6L9 22 20 9.6h-7z"/>',
    alert:
      '<path d="M5 18V11a7 7 0 1 1 14 0v7M3 19h18M12 8.5v4M12 15.5h.02M2 6l1-1M21 5l1 1"/>',
    search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
    globe:
      '<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4" ry="9.5"/><path d="M2.5 12h19"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    bell: '<path d="M18 9a6 6 0 1 0-12 0C6 16 3 16 3 18h18c0-2-3-2-3-9ZM10 21q2 2 4 0"/>',
    layers: '<path d="m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
    locate:
      '<path d="M12 1v3m0 16v3M1 12h3m16 0h3"/><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>',
    fit: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    minus: '<path d="M5 12h14"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/>',
    refresh:
      '<path d="M3 11a9 9 0 0 1 16-5l2 3m0-6v6h-6M21 13a9 9 0 0 1-16 5l-2-3m0 6v-6h6"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  };
  const icon = (k, s = 20) =>
    '<svg aria-hidden="true" width="' +
    s +
    '" height="' +
    s +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
    svg[k] +
    "</svg>";
  const countryName = (c) =>
    c === "US" ? t("Estados Unidos", "United States") : t("Brasil", "Brazil");
  const flag = (c) =>
    '<span aria-hidden="true">' + (c === "US" ? "🇺🇸" : "🇧🇷") + "</span>";
  const routes = typeof geowatchRoutes === "undefined" ? null : geowatchRoutes;
  const entry = routes?.initial || {};
  const initialStatePath = entry.state ? location.pathname.replace(/^\/(br|usa)/, "") : "";
  function setLanguageMetadata() {
    document.documentElement.lang = locale();
    if (routes) {
      $("#guideButton").textContent = t("Guia", "Guide");
      $("#guideHeading").textContent = t("Guia do mapa", "Map guide");
      $("#guideClose").setAttribute("aria-label",t("Fechar","Close"));
      return;
    }
    document.title = "Geowatch - " + t(
      "Falta de energia, nível dos rios e alertas de queimadas",
      "Power outages, river levels and wildfire alerts",
    );
  }
  setLanguageMetadata();
  const savedCountry = ({br:"BR",usa:"US"})[entry.region] ||
    new URLSearchParams(location.search).get("country") ||
    stored("geowatch.country");
  let country = ["BR", "US"].includes(savedCountry) ? savedCountry : null;
  const chooseCountry = (current = null) =>
    new Promise((resolve) => {
      const d = $("#dialog");
      d.innerHTML =
        '<div class="line head"><h2>' +
        t("Escolha o país", "Choose a country") +
        "</h2>" +
        (current
          ? '<button id="close" aria-label="' +
            t("Fechar", "Close") +
            '">' +
            icon("close") +
            "</button>"
          : "") +
        "</div>" +
        ["BR", "US"]
          .map(
            (c) =>
              '<button class="select-country" data-country="' +
              c +
              '">' +
              flag(c) +
              countryName(c) +
              (c === current ? icon("check") : icon("chev", 16)) +
              "</button>",
          )
          .join("");
      d.oncancel = current ? null : (e) => e.preventDefault();
      if (current) $("#close").onclick = () => d.close();
      all("[data-country]").forEach(
        (b) =>
          (b.onclick = () => {
            const next = b.dataset.country;
            save("geowatch.country", next);
            d.oncancel = null;
            d.close();
            resolve(next);
          }),
      );
      d.showModal();
    });
  if (!country) {
    let timer;
    try {
      const hint = await Promise.race([
        get("/api/country"),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(null), 3000);
        }),
      ]);
      country = hint?.country === "US" ? "US" : "BR";
    } catch {
      country = "BR";
    } finally {
      clearTimeout(timer);
    }
  }
  const us = country === "US";
  const accessKey = (c) => "geowatch.alertAccess." + c;
  let access = stored(accessKey(country));
  document.body.classList.toggle("us", us);
  document.body.classList.remove("pending");
  $("#country").onclick = async () => {
    const next = await chooseCountry(country);
    if (next === country) return;
    stream.abort();
    if (routes) return routes.switchCountry(next);
    if (stored("geowatch.country") === next)
      location.replace(location.pathname);
    else location.replace("?country=" + next);
  };
  const types = us
      ? ["fire", "river", "tornado", "alert", "power", "quake"]
      : ["fire", "river", "power", "alert"],
    feeds = us
      ? ["fire", "river", "power", "alert", "quake"]
      : ["fire", "river", "sp", "ce", "rj", "copel", "cpfl", "alert"],
    power = us ? ["power"] : feeds.slice(2, 7);
  if (!us) feeds.splice(2, 0, "rain");
  const title = (k) =>
    ({
      fire: t("Queimadas", "Wildfires"),
      river: t("Nível dos rios", "River levels"),
      rain: t("Chuva", "Rain"),
      power: t("Falta de energia", "Power outages"),
      tornado: t("Tornados", "Tornadoes"),
      alert: t("Alertas públicos", "Public alerts"),
      quake: t("Terremotos", "Earthquakes"),
      city: t("Município", "Municipality"),
    })[k];
  function riverCoverage(rows) {
    const count = new Set((rows || []).map((r) => r.q || r.id)).size;
    if (!count) return t("Sem estações disponíveis", "No gauges available");
    return (
      num(count) +
      (count === 1
        ? t(" estação monitorada", " river gauge")
        : t(" estações monitoradas", " river gauges"))
    );
  }
  const sub = (k) =>
    k === "river"
      ? riverCoverage(data.river?.rows)
      : us
        ? {
            fire: t("Incêndios · NIFC", "Incidents · NIFC"),
            tornado: t("Vigilância e alertas", "Watches & warnings"),
            power: t("Por condado · parcial", "County reports · partial"),
            alert: "National Weather Service",
            quake: t("M 2,5+ · 24 h · USGS", "M 2.5+ · 24h · USGS"),
          }[k]
        : {
            fire: t("Focos de calor · 24 h", "Hotspots · 24h"),
            rain: rainGauges(data.rain),
            power: t("8 distribuidoras", "8 utilities"),
            alert: "Defesa Civil",
          }[k];
  const uf = {
    11: "RO",
    12: "AC",
    13: "AM",
    14: "RR",
    15: "PA",
    16: "AP",
    17: "TO",
    21: "MA",
    22: "PI",
    23: "CE",
    24: "RN",
    25: "PB",
    26: "PE",
    27: "AL",
    28: "SE",
    29: "BA",
    31: "MG",
    32: "ES",
    33: "RJ",
    35: "SP",
    41: "PR",
    42: "SC",
    43: "RS",
    50: "MS",
    51: "MT",
    52: "GO",
    53: "DF",
  };
  const state = (id) => uf[String(id).slice(0, 2)],
    badge = (k, art = k) =>
      '<span class="badge ' +
      k +
      '">' +
      (k === "city" ? icon("pin", 21) : sculpture(art)) +
      "</span>";
  // Dedicated generation layer. An operating registry entry is not a live health signal.
  let plantMode = false,
    plants = null,
    plant = null,
    plantType = entry.kind || "",
    plantState = entry.state || "",
    initialPlant = entry.id,
    plantError = false,
    plantPending = false,
    lastPlantCheck = 0,
    plantLimit = 30;
  const plantTitle = () => t("Usinas elétricas", "Power plants");
  const kindName = (k) =>
    ({
      hydro: t("Hidrelétrica", "Hydro"),
      wind: t("Eólica", "Wind"),
      solar: "Solar",
      thermal: us
        ? t("Outras térmicas", "Other thermal")
        : t("Térmica", "Thermal"),
      nuclear: "Nuclear",
      gas: t("Gás", "Gas"),
      coal: t("Carvão", "Coal"),
    })[k] || t("Outras", "Other");
  const plantColor = {
    hydro: "#0169bf",
    wind: "#087f79",
    solar: "#c2600a",
    nuclear: "#7548cb",
    thermal: "#516179",
    gas: "#357050",
    coal: "#484656",
  };
  // Rank only reports recent enough for this daily publication cycle.
  function indexPlantReports(d, now = Date.now()) {
    const priority = {
      offline: 5,
      reduced: 4,
      curtailed: 3,
      conflict: 2,
      unverified: 1,
    };
    const reports = new Map();
    d.nextExpiry = Infinity;
    for (const [key, report] of Object.entries(d.status || {})) {
      const at = Date.parse(
        report.source === "ONS"
          ? report.date.replace(" ", "T") + "-03:00"
          : report.date + "T00:00:00Z",
      );
      if (
        !Number.isFinite(at) ||
        at > now ||
        now - at >= 48 * 3600000 ||
        !Object.hasOwn(priority, report.kind)
      )
        continue;
      d.nextExpiry = Math.min(d.nextExpiry, at + 48 * 3600000);
      reports.set(key, report);
    }
    d.reports = reports;
    d.rows.sort((a, b) => {
      const x = reports.get(a[0]),
        y = reports.get(b[0]);
      return (
        (priority[y?.kind] || 0) - (priority[x?.kind] || 0) ||
        (y?.lost || 0) - (x?.lost || 0) ||
        (y?.minutes || 0) - (x?.minutes || 0) ||
        b[5] - a[5]
      );
    });
  }
  function reportTitle(s) {
    if (!s) return "";
    if (s.kind === "offline")
      return s.source === "EIA"
        ? t("Indisponibilidade total", "Full outage")
        : t("Indisponível", "Unavailable");
    if (s.kind === "conflict")
      return t("Dados divergentes", "Conflicting reports");
    if (s.kind === "unverified")
      return t("Disponibilidade a confirmar", "Availability unconfirmed");
    if (s.kind === "curtailed")
      return s.group
        ? t("Restrição no conjunto", "Group curtailed")
        : t("Geração limitada", "Output constrained");
    const percent = Math.min(
      99.9,
      Math.round((s.lost / s.capacity) * 1000) / 10,
    );
    return (
      num(percent) +
      "% " +
      (s.mixed
        ? t("nuclear indisponível", "nuclear unavailable")
        : t("indisponível", "unavailable"))
    );
  }
  function plantWarning(s) {
    if (!s) return "";
    const off = s.kind === "offline";
    return (
      '<svg class="plant-warning" aria-hidden="true" viewBox="0 0 24 24">' +
      (off
        ? '<circle cx="12" cy="12" r="10.6" fill="#d82b38" stroke="white" stroke-width="1.8"/><path stroke="white" stroke-width="3" stroke-linecap="round" d="M7 12h10"/>'
        : '<path d="M10 3Q12 0 14 3L23 19Q24 22 21 22H3Q0 22 1 19Z" fill="#ffb02d" stroke="white" stroke-width="1.6"/><path d="M12 9v5m0 3.4v.1" stroke="#382308" stroke-width="2.6" stroke-linecap="round"/>') +
      "</svg>"
    );
  }
  function statusDetail(r) {
    const s = plants.reports.get(r[0]);
    if (!s) return "";
    const copy =
      s.kind === "curtailed"
        ? [
            s.group,
            num(s.minutes) +
              t(
                " min de restrição no intervalo de 30 min.",
                " min constrained during this 30-minute period.",
              ),
          ]
            .filter(Boolean)
            .map(esc)
            .join(" · ")
        : s.kind === "conflict"
          ? t(
              "O ONS informou geração positiva e disponibilidade zero na mesma hora.",
              "ONS reported positive generation and zero availability for the same hour.",
            )
          : s.kind === "unverified"
            ? t(
                "O ONS informou disponibilidade zero sem geração correspondente para conferir.",
                "ONS reported no availability. Matching generation data is missing.",
              )
            : num(s.lost) +
              " " +
              t("de", "of") +
              " " +
              num(s.capacity) +
              " MW " +
              (s.mixed
                ? t(
                    "nucleares indisponíveis.",
                    "of nuclear capacity unavailable.",
                  )
                : t("indisponíveis.", "unavailable.")) +
              " " +
              t(
                "Pode haver manutenção programada.",
                "This may include scheduled maintenance.",
              ) +
              (s.source === "ONS" && Math.abs(r[5] - s.capacity) > 0.01
                ? t(
                    " A base do ONS difere da potência cadastrada na ANEEL.",
                    " The ONS baseline differs from ANEEL’s registered capacity.",
                  )
                : "");
    const link =
      s.source === "EIA"
        ? "https://www.eia.gov/nuclear/outages/"
        : "https://dados.ons.org.br/dataset/" +
          (s.kind === "curtailed"
            ? r[2] === "solar"
              ? "restricao_coff_fotovoltaica"
              : "restricao_coff_eolica_usi"
            : "disponibilidade_usina");
    return (
      '<div class="status-note ' +
      s.kind +
      '"><b>' +
      plantWarning(s) +
      reportTitle(s) +
      "</b><p>" +
      copy +
      "</p><small>" +
      ext(link, s.source) +
      " · " +
      shortPeriod(s.date) +
      "</small></div>"
    );
  }
  const plantIcon = (row, size = 34, phase = 0) => {
    let k = row[2];
    const report = plants.reports.get(row[0]);
    if (!Object.hasOwn(plantColor, k)) k = "thermal";
    return (
      '<span class="plant-icon ' +
      (report?.kind || "") +
      '" style="width:' +
      size +
      "px;height:" +
      size +
      'px">' +
      sculpture(k, phase) +
      plantWarning(report) +
      "</span>"
    );
  };
  async function loadPlants(refreshRegistry = false) {
    if (plantPending) return;
    plantPending = true;
    if (refreshRegistry) windFailed = false;
    plantError = false;
    if (plantMode) main();
    try {
      const d = await get(
        "/api/plants-" + country.toLowerCase() + "?schema=3",
        refreshRegistry ? "reload" : "default",
      );
      if (d.country !== country || !Array.isArray(d.rows) || !d.times?.length)
        throw Error("registry");
      indexPlantReports(d);
      if (us && d.wind?.date !== plants?.wind?.date) turbines = null;
      plants = d;
      lastPlantCheck = Date.now();
      if (plantMode && initialPlant) {
        const target = d.rows.find(r => r[0] === initialPlant);
        initialPlant = null;
        if (target) openPlant(target, false);
        else $("#subscriptionNotice").textContent = t("Usina ausente do cadastro atual.", "Plant missing from the current registry.");
      } else if (plantMode && plantState && !plant) {
        const points = d.rows.filter(r=>r[3]===plantState).map(r=>[r[6],r[7]]);
        if (points.length) map.fitBounds(points,{padding:[55,55],maxZoom:9,animate:false});
      }
      if (plant) {
        plant = d.rows.find((r) => r[0] === plant[0]) || null;
        if (!plant) document.body.classList.remove("detail");
      }
    } catch {
      plantError = true;
    }
    plantPending = false;
    if (plantMode) {
      main();
      draw();
      if (query.value) query.oninput();
    }
  }
  // One of "alerts", "heat", "plants" or "grid".
  function setView(next) {
    if (next !== "plants") {
      initialPlant = null;
      plantState = "";
    }
    plantMode = next === "plants";
    gridMode = next === "grid";
    heatMode = next === "heat";
    if (!heatMode) heat = heat?.remove();
    document.body.classList.toggle("plant-mode", plantMode || gridMode);
    query.value = "";
    results.hidden = true;
    top();
    clear();
    if (plantMode && plants && plants.nextExpiry <= Date.now()) {
      indexPlantReports(plants);
      main();
      draw();
    }
    if (plantMode && (!plants || Date.now() - lastPlantCheck > 1800000))
      loadPlants();
    if (gridMode && !grid) loadGrid();
    if (heatMode) loadHeat();
    else readHeatWarnings();
  }
  function openPlant(r, update = true) {
    if (!r) return;
    plant = r;
    if (plantState && plantState !== r[3]) plantState = "";
    if (update) routes?.visit(country, "/power-plants", "plantIds", r[0]);
    if (plantType && plantType !== r[2]) plantType = "";
    results.hidden = true;
    query.value = "";
    query.blur();
    document.body.classList.remove("expanded");
    document.body.classList.add("detail");
    $("#main").scrollTop = 0;
    const farm = us && plants.wind?.farms[r[0]];
    if (farm) map.setView(farm.slice(1), 13.6, { animate: false });
    else map.setView([r[6], r[7]], Math.max(10, map.getZoom()), { animate: false });
    main();
    draw();
  }
  function plantSearch(s) {
    const found = (plants?.rows || [])
      .filter(r => !plantType || r[2] === plantType)
      .filter((r) =>
        fold([r[1], r[4], r[3], r[0], r[12]].join(" ")).includes(s),
      )
      .sort(
        (a, b) =>
          Number(fold(b[1]).startsWith(s)) - Number(fold(a[1]).startsWith(s)),
      )
      .slice(0, 7);
    results.innerHTML =
      found
        .map(
          (r) =>
            "<button>" +
            plantIcon(r, 32) +
            esc(r[1]) +
            " · " +
            esc(r[3]) +
            "</button>",
        )
        .join("") ||
      "<p>" +
        (plantPending
          ? t("Carregando…", "Loading…")
          : t("Nenhuma usina encontrada", "No plants found")) +
        "</p>";
    all("#results button").forEach(
      (b, i) => (b.onclick = () => openPlant(found[i])),
    );
  }
  // Load the detailed inventory only at turbine scale. One-degree cells avoid
  // projecting the national inventory on each pan.
  let turbines, windLoading = false, windFailed = false;
  function windHint(uncertain = false) {
    const hint = $("#windHint");
    if (!hint) return;
    hint.textContent = windFailed
      ? t("Turbinas indisponíveis. Atualize para tentar de novo.", "Turbines unavailable. Refresh to retry.")
      : windLoading
      ? t("Carregando turbinas…", "Loading turbines…")
      : map.getZoom() < 11
      ? t("Aproxime para ver cada turbina.", "Zoom in to see individual turbines.")
      : uncertain ? t("Círculos vazados indicam posições incertas.", "Hollow circles mark uncertain locations.")
      : t("Selecione uma turbina para ver os detalhes.", "Select a turbine for details.");
  }
  async function loadTurbines() {
    if (turbines || windLoading || windFailed) return;
    windLoading = true;
    windHint();
    try {
      const file = await get("/api/turbines-us?date=" + encodeURIComponent(plants.wind.date));
      if (!file.cells || !file.specs?.length || !file.date) throw Error();
      turbines = file;
    } catch {
      windFailed = true;
    } finally {
      windLoading = false;
      if (plantMode) draw();
    }
  }
  function turbineDetail(point, spec) {
    const [lat, lon, id, , quality, confidence] = point;
    const [project, code, state, county, maker, model, kw, hub, rotor, year, offshore] = spec;
    const farm = code && plants.rows.find(r => r[0] === "w" + code);
    const stat = (label, value) => value
      ? '<div class="plant-stat"><span>' + label + "</span><b>" + esc(value) + "</b></div>" : "";
    const place = [county, state].filter(x => x && x !== "NA").join(", ");
    dialog(t("Turbina ", "Turbine ") + id,
      "<h3>" + esc(project) + "</h3><p>" + esc([place, year, offshore ? t("No mar", "Offshore") : ""].filter(Boolean).join(" · ")) + "</p>" +
      (quality !== 3 ? "<p>" + t("Posição incerta. A imagem não confirma a turbina completa.", "Uncertain location. Imagery does not confirm a complete turbine.") + "</p>" : "") +
      stat(t("Fabricante", "Manufacturer"), maker) +
      stat(t("Modelo", "Model"), model) +
      stat(t("Potência nominal", "Rated power"), kw && num(kw) + " kW") +
      stat(t("Altura do eixo", "Hub height"), hub && num(hub) + " m") +
      stat(t("Diâmetro do rotor", "Rotor diameter"), rotor && num(rotor) + " m") +
      stat(t("Coordenadas", "Coordinates"), lat + "°, " + lon + "°") +
      (confidence !== 3 ? "<p>" + t("Dados técnicos incompletos ou incertos.", "Technical details are incomplete or uncertain.") + "</p>" : "") +
      "<p>" + ext("https://energy.usgs.gov/uswtdb/data/", "USWTDB") + " · " + esc(turbines.date) + "</p>" +
      (farm ? '<button id="windParent" class="primary">' + t("Ver usina", "View wind farm") + " · " + esc(farm[1]) + "</button>"
        : "<p>" + t("Sem vínculo com uma usina no cadastro da EIA.", "No matching wind farm in the EIA inventory.") + "</p>"));
    if (farm) $("#windParent").onclick = () => {
      $("#dialog").close();
      openPlant(farm);
    };
  }
  function drawTurbines(extent, z) {
    windHint();
    if (z < 11 || !plants.wind) return false;
    if (!turbines) {
      loadTurbines();
      return false;
    }
    const icons = [], size = z >= 15 ? 44 : 33;
    let uncertain = false;
    const ids = new Set();
    for (let y = Math.floor(extent.getSouth()); y <= extent.getNorth(); y++) {
      for (let x = Math.floor(extent.getWest()); x <= extent.getEast(); x++) {
        for (const point of turbines.cells[y + "," + x] || []) {
          const [lat, lon, id, index, quality] = point, pos = [lat, lon];
          if (!extent.contains(pos)) continue;
          const spec = turbines.specs[index];
          if (plantState && spec[2] !== plantState && plant?.[0] !== "w" + spec[1]) continue;
          const linked = "w" + spec[1], selected = linked === plant?.[0];
          if (quality === 3) ids.add(linked);
          else uncertain = true;
          const p = map.latLngToContainerPoint(pos);
          const label = [spec[0], t("Turbina ", "Turbine ") + id, spec[6] && num(spec[6]) + " kW"].filter(Boolean).join(" · ");
          let marker;
          if (quality === 3 && z >= 13 && icons.length < 120 && icons.every(o => o.distanceTo(p) >= size * 0.78)) {
            icons.push(p);
            marker = L.marker(pos, {
              icon: L.divIcon({
                className: "plant-pin turbine-pin",
                iconSize: [size, size], iconAnchor: [size / 2, size * 0.88],
                html: sculpture("wind", id % 1800),
              }),
              riseOnHover: true,
            }).addTo(markers);
            marker.getElement()?.setAttribute("aria-label", label);
          } else {
            marker = L.circleMarker(pos, {
              radius: z < 12 ? 4 : 6, color: "#fff", weight: 1.6,
              fillColor: selected ? "#008b95" : "#254ddc", fillOpacity: quality === 3 ? 1 : 0,
            }).addTo(markers);
          }
          marker.bindTooltip(esc(label)).on("click", () => turbineDetail(point, spec));
        }
      }
    }
    windHint(uncertain);
    return ids;
  }
  function drawPlants(extent, size, used, dots, z) {
    clearTimeout(gaugeDelay);
    $("#hydroCredit")?.remove();
    if (!plants) return;
    const visibleWind = us && (!plantType || plantType === "wind") && drawTurbines(extent, z);
    const px = mobile() ? 41 : 49,
      gap = z > 7 ? px + 6 : px + 17;
    const dotCells = new Set();
    function place(r, reserve = false) {
      if (visibleWind && visibleWind.has(r[0])) return;
      if (plantState && r[3] !== plantState) return;
      if (plantType && r[2] !== plantType) return;
      const pos = [r[6], r[7]];
      if (!extent.contains(pos)) return;
      const p = map.latLngToContainerPoint(pos);
      if (
        p.x < px / 2 ||
        p.y < px / 2 ||
        p.x > size.x - px / 2 ||
        p.y > size.y - 33 ||
        (p.y < 83 && p.x > size.x - 170) ||
        (p.x > size.x - 74 && p.y > size.y - 234) ||
        (us && p.x > size.x - 160 && p.y > size.y - 98)
      )
        return;
      const active = plant === r;
      const report = plants.reports.get(r[0]);
      const label = [
        r[1],
        num(r[5]) + " MW",
        reportTitle(report),
        report && shortPeriod(report.date),
      ]
        .filter(Boolean)
        .join(" · ");
      let marker;
      if (!active && used.some((o) => o.distanceTo(p) < gap)) {
        if (reserve || z < 7 || used.some((o) => o.distanceTo(p) < px * 0.76))
          return;
        const cell = Math.floor(p.x / 12) + "/" + Math.floor(p.y / 12);
        if (dotCells.has(cell)) return;
        dotCells.add(cell);
        dots.push(p);
        marker = L.circleMarker(pos, {
          radius: 5,
          weight: 1.5,
          color: "white",
          fillColor: report
            ? report.kind === "offline"
              ? "#c21d34"
              : "#ec8e0b"
            : plantColor[r[2]],
          fillOpacity: 1,
        }).addTo(markers);
      } else {
        used.push(p);
        const s = active ? px + 16 : px;
        marker = L.marker(pos, {
          icon: L.divIcon({
            className: "plant-pin" + (active ? " chosen" : ""),
            iconSize: [s, s],
            html: plantIcon(r, s, Number(r[0].replace(/^w/, "")) % 1600),
          }),
          riseOnHover: true,
        }).addTo(markers);
        marker.getElement()?.setAttribute("aria-label", label);
      }
      marker.bindTooltip(esc(label)).on("click", () => openPlant(r));
      return true;
    }
    // Reserve room for rarer technologies before filling gaps by installed capacity.
    const reserved = new Set();
    if (plant && place(plant, true)) reserved.add(plant);
    for (const r of plants.rows) {
      if (!plants.reports.has(r[0])) break;
      if (r !== plant && place(r, true)) reserved.add(r);
    }
    if (!plantType) {
      const groups = new Map();
      for (const row of plants.rows) {
        if (
          (plantState && row[3] !== plantState) ||
          reserved.has(row) ||
          !extent.contains([row[6], row[7]]) ||
          row[2] === plant?.[2]
        )
          continue;
        if (!groups.has(row[2])) groups.set(row[2], []);
        groups.get(row[2]).push(row);
      }
      for (const group of [...groups.values()].sort(
        (a, b) => a.length - b.length,
      )) {
        const candidate = group.find((r) => place(r, true));
        if (candidate) reserved.add(candidate);
      }
    }
    for (const r of plants.rows) if (!reserved.has(r)) place(r);
  }
  const shortPeriod = (s) => (us ? esc(s) : esc(s.slice(0, 16)) + " BRT");
  function interruptions() {
    dialog(
      t("Interrupções na rede", "Grid interruptions"),
      "<p>" +
        t(
          "Histórico do Operador Nacional do Sistema Elétrico. Uma interrupção pode ter várias causas. Os registros não indicam apagões em curso.",
          "Historical reports from Brazil’s national grid operator. They do not establish which plant caused an interruption or whether it is still ongoing.",
        ) +
        "</p>" +
        ext(
          "https://dados.ons.org.br/dataset/interrupcao_carga",
          "ONS · " + t("Interrupção de carga", "Load interruptions"),
        ) +
        plants.events
          .map(
            ([date, state, company, mw, minutes, id]) =>
              '<div class="grid-event"><b>' +
              esc(state) +
              " · " +
              num(mw) +
              " MW · " +
              num(Math.round(minutes * 10) / 10) +
              " min</b><small>" +
              shortPeriod(date) +
              " · " +
              esc(id) +
              "</small><small>" +
              esc(company) +
              "</small></div>",
          )
          .join(""),
    );
  }
  // Daily ONS readings of the reservoirs that serve a plant. They are dated by
  // day, apart from the hourly output, and never explain a plant's production.
  function reservoirDetail(r) {
    const water = plants.reservoirs,
      sites = water?.plants[r[0]] || [];
    if (us || r[2] !== "hydro" || !water?.days.length) return "";
    const heading =
      '<div class="output-chart reservoir"><b>' + t("Reservatório", "Reservoir");
    // Say so only where ONS follows the output. Most small plants have neither.
    if (!sites.length)
      return plants.history[r[10]] ? (
        heading +
        "</b><p>" +
        t(
          "O ONS não tem leituras recentes de reservatório ligadas a esta usina.",
          "ONS has no recent reservoir readings linked to this plant.",
        ) +
        "</p></div>"
      ) : "";
    const hourly = plants.times.at(-1).slice(0, 10);
    return sites
      .map((id) => {
        const [name, stores, level, storage, inflow, outflow] = water.sites[id],
          columns = [level, storage, inflow, outflow],
          last = water.days.findLastIndex((_, i) => columns.some((c) => c[i] != null)),
          others = Object.keys(water.plants)
            .filter((key) => key !== r[0] && water.plants[key].includes(id))
            .map((key) => plants.rows.find((row) => row[0] === key)?.[1])
            .filter(Boolean),
          reading = (label, values, unit) =>
            '<div class="reservoir-row"><span>' +
            label +
            "</span><b>" +
            (values[last] == null ? "—" : num(values[last]) + unit) +
            "</b></div>",
          history = stores ? storage : inflow,
          unit = stores ? "%" : " m³/s",
          top = stores ? Math.max(100, ...history) : Math.max(...history) || 1,
          // Whole days between two dates, so the time zone has no effect.
          behind = (Date.parse(hourly) - Date.parse(water.days[last])) / 864e5;
        return (
          heading +
          " · " +
          esc(name) +
          "</b><small>" +
          t("Leitura diária", "Daily reading") +
          " · " +
          esc(water.days[last]) +
          "</small>" +
          (behind > 2
            ? "<p>" +
              t(
                "Esta leitura é mais antiga que a geração mostrada acima.",
                "This reading is older than the generation shown above.",
              ) +
              "</p>"
            : "") +
          (others.length
            ? "<p>" +
              t("Compartilhado com ", "Shared with ") +
              esc(others.join(", ")) +
              ".</p>"
            : "") +
          reading(t("Altitude da água", "Water elevation"), level, " m") +
          (stores ? reading(t("Volume útil", "Usable storage"), storage, "%") : "") +
          reading(t("Vazão que entra", "Inflow"), inflow, " m³/s") +
          reading(t("Vazão que sai", "Outflow"), outflow, " m³/s") +
          '<div class="daily" role="img" aria-label="' +
          (stores
            ? t("Volume útil por dia", "Usable storage by day")
            : t("Vazão que entra por dia", "Inflow by day")) +
          ": " +
          history
            .map((n, i) => water.days[i] + " " + (n == null ? "—" : num(n) + unit))
            .join(", ") +
          '">' +
          history
            .map((n) =>
              n == null ? "<i></i>" : '<i class="read" style="height:' + Math.max(2, (n / top) * 100) + '%"></i>',
            )
            .join("") +
          "</div><small>" +
          (stores
            ? t("Volume útil", "Usable storage")
            : t("Vazão que entra", "Inflow")) +
          " · " +
          esc(water.days[0]) +
          " — " +
          esc(water.days.at(-1)) +
          (stores ? "" : " · " + t("máximo ", "highest ") + num(Math.max(...history)) + unit) +
          "</small>" +
          (stores
            ? ""
            : "<small>" +
              t(
                "Usina a fio d’água: o volume útil não é mostrado.",
                "Run-of-river plant: usable storage is not shown.",
              ) +
              "</small>") +
          "</div>"
        );
      })
      .join("");
  }
  // The final yearly total has its own dates. It is never split into months or
  // added to them, and a plant missing from the survey has no line here.
  function annualDetail(r) {
    const total = us ? plants.annual?.totals[r[0]] : null;
    if (total == null) return "";
    return (
      '<div class="plant-stat"><span>' +
      t("Geração líquida em ", "Net generation in ") +
      esc(plants.annual.year) +
      "</span><b>" +
      num(total) +
      " MWh</b></div><small>" +
      t(
        "Total anual final da EIA, separado das leituras mensais.",
        "Final EIA annual total, separate from the monthly readings.",
      ) +
      (total < 0
        ? " " +
          t(
            "Valor negativo: a usina consumiu mais energia do que gerou.",
            "Negative: the plant used more electricity than it generated.",
          )
        : "") +
      "</small>"
    );
  }
  function plantDetail(r) {
    const wind = us && r[2] === "wind";
    const farm = wind && plants.wind?.farms[r[0]];
    const archive = wind ? plants.windArchive : null;
    const past = archive?.history[r[0]];
    const recent = plants.history[r[10]];
    const d = plants,
      times = past ? archive.times.concat(recent ? d.times : []) : d.times,
      series = past ? past.concat(recent || []) : recent,
      label = d.labels[r[10]],
      demand = d.demand[r[9]];
    const metric = (name, value) =>
      '<div class="plant-stat"><span>' +
      name +
      "</span><b>" +
      value +
      "</b></div>";
    let content =
      '<button id="leavePlant" class="text">← ' +
      plantTitle() +
      "</button><h1>" +
      esc(r[1]) +
      "</h1><p>" +
      [kindName(r[2]), esc(r[4]), esc(r[3]), esc(r[8])]
        .filter(Boolean)
        .join(" · ") +
      "</p>" +
      (r[12] ? "<p>" + esc(r[12]) + "</p>" : "") +
      statusDetail(r) +
      metric(
        us
          ? t("Potência instalada", "Installed capacity")
          : t("Potência ANEEL", "ANEEL capacity"),
        num(r[5]) + " MW",
      ) +
      (wind ? (farm
        ? '<button id="seeTurbines" class="text">' + t("Ver turbinas", "View turbines") + " · " + num(farm[0]) + " " + icon("chev", 14) + "</button>" +
          '<small id="windHint"></small>'
        : "<p>" + t("Sem turbinas com posição confirmada vinculadas a esta usina.", "No verified turbine positions linked to this farm.") + "</p>") : "") +
      (label
        ? "<p>" +
          t("Geração do conjunto", "Combined output") +
          " · " +
          esc(label) +
          "</p>"
        : "") +
      (r[11] != null
        ? metric(
            t("Disponível no ONS", "Available per ONS"),
            num(r[11]) + " MW",
          ) +
          "<small>" +
          shortPeriod(times.at(-1)) +
          "</small>"
        : "");
    const unit = us ? " MWh" : " MW",
      annual = annualDetail(r);
    if (series) {
      let min = Math.min(0, ...series),
        max = Math.max(0, ...series),
        range = max - min || 1;
      const value = (i) => (series[i] == null ? "—" : num(series[i]) + unit);
      content +=
        '<div class="output-chart"><b>' +
        t("Geração", "Generation") +
        " · " +
        (us ? t("mensal", "monthly") : t("horária", "hourly")) +
        '</b><div id="reading"></div><div class="bars' +
        (range === 1 && min === 0 && max === 0 ? " flat" : "") +
        '">' +
        series
          .map(
            (n, i) =>
              '<button aria-label="' +
              shortPeriod(times[i]) +
              " · " +
              value(i) +
              '" data-hour="' +
              i +
              '"><i style="bottom:' +
              ((Math.min(0, n) - min) / range) * 100 +
              "%;height:" +
              (Math.abs(n) / range) * 100 +
              "%;" +
              (n == null ? "display:none" : "") +
              '"></i></button>',
          )
          .join("") +
        "</div><small>" +
        shortPeriod(times[0]) +
        " — " +
        shortPeriod(times.at(-1)) +
        "</small></div>";
    } else
      content +=
        "<p>" +
        (annual
          ? t(
              "Sem leituras mensais publicadas para esta usina.",
              "No monthly readings published for this plant.",
            )
          : t(
              "Sem histórico de geração publicado para esta usina.",
              "No matching generation history for this plant.",
            )) +
        "</p>";
    content += annual + reservoirDetail(r);
    content += demand
      ? metric(
          t("Demanda regional", "Regional demand"),
          num(demand[2]) + (us ? " MWh" : " MW"),
        ) +
        "<small>" +
        esc(demand[1]) +
        " · " +
        (us
          ? esc(demand[0].replace("T", " ")) + ":00 UTC"
          : shortPeriod(demand[0])) +
        "</small>"
      : "<p>" +
        t("Demanda regional indisponível.", "Regional demand unavailable.") +
        "</p>";
    content +=
      "<p>" +
      t(
        "Geração baixa ou nula não confirma um apagão.",
        "Low or zero generation alone cannot confirm a blackout.",
      ) +
      "</p><p>" +
      plantSources() +
      "</p>";
    $("#main").innerHTML = content;
    $("#leavePlant").onclick = clear;
    if (farm) {
      windHint();
      $("#seeTurbines").onclick = () => map.setView(farm.slice(1), 15, { animate: false });
    }
    if (series) {
      const read = (i) => {
        all(".bars button").forEach((b, j) =>
          b.classList.toggle("current", i === j),
        );
        $("#reading").innerHTML =
          shortPeriod(times[i]) +
          " · <b>" +
          (series[i] == null ? "—" : num(series[i]) + unit) +
          "</b>";
      };
      all(".bars button").forEach(
        (b, i) => (b.onfocus = b.onmouseenter = b.onclick = () => read(i)),
      );
      read(
        Math.max(
          0,
          series.findLastIndex((n) => n != null),
        ),
      );
    }
  }
  function plantSources() {
    return (
      (us
        ? ext("https://www.eia.gov/electricity/data/eia860m/", "EIA-860M") +
          " · " +
          ext("https://www.eia.gov/electricity/data/eia923/", "EIA-923") +
          (plants.wind && (plant?.[2] === "wind" || (!plant && plantType === "wind")) ?
            " · " + ext("https://energy.usgs.gov/uswtdb/data/", "USWTDB") + " " + esc(plants.wind.date) : "")
        : ext(
            "https://dadosabertos.aneel.gov.br/dataset/siga-sistema-de-informacoes-de-geracao-da-aneel",
            "ANEEL",
          ) +
          " · " +
          ext("https://dados.ons.org.br/dataset/geracao-usina-2", "ONS") +
          (plants.reservoirs?.plants[plant?.[0]]
            ? " · " + ext("https://dados.ons.org.br/dataset/dados-hidrologicos-res", t("ONS, reservatórios", "ONS, reservoirs"))
            : "")) +
      " · " +
      t("Cadastro", "Registry") +
      " " +
      esc(plants.asof)
    );
  }
  function plantSubline(row) {
    const s = plants.reports.get(row[0]);
    return s
      ? '<small class="status-label ' +
          s.kind +
          '">' +
          reportTitle(s) +
          " · " +
          esc(
            new Date(s.date.slice(0, 10) + "T12:00Z").toLocaleDateString(
              locale(),
              { day: "numeric", month: "short", timeZone: "UTC" },
            ),
          ) +
          "</small>"
      : "";
  }
  function plantPanel() {
    const m = $("#main");
    $("#refresh").innerHTML =
      icon("refresh", 15) +
      (plantPending
        ? t("Consultando…", "Checking…")
        : plantError
          ? t("Tentar de novo", "Retry")
          : t("Atualizar", "Refresh"));
    $("#refresh").disabled = plantPending;
    if (!plants) {
      m.innerHTML =
        "<div><h2>" +
        plantTitle() +
        "</h2><p>" +
        (plantError
          ? t("Cadastro indisponível", "Registry unavailable")
          : t("Carregando usinas…", "Loading plants…")) +
        "</p></div>";
      return;
    }
    if (plant) return plantDetail(plant);
    const kinds = us
      ? ["", "wind", "gas", "coal", "nuclear", "thermal"]
      : ["", "hydro", "wind", "thermal", "solar", "nuclear"];
    const choices = plants.rows.filter(r=>(!plantType || r[2]===plantType) && (!plantState || r[3]===plantState));
    const grid = t("Interrupções na rede", "Grid interruptions");
    m.innerHTML =
      '<div><div class="plant-head"><h2>' +
      (plantState || t("Geração", "Generation")) +
      '</h2><select id="plantType" aria-label="' +
      t("Tipo de usina", "Plant type") +
      '">' +
      kinds
        .map(
          (k) =>
            '<option value="' +
            k +
            '" ' +
            (plantType === k ? "selected" : "") +
            ">" +
            (k ? kindName(k) : t("Todas", "All types")) +
            "</option>",
        )
        .join("") +
      "</select></div>" +
      (us && plantType === "wind" ? '<p id="windHint"></p>' : "") +
      (plantState ? '<button class="text" id="allStates">' + t("Ver todos os estados", "Show all states") + "</button>" : "") +
      (us
        ? "<p>" +
          t("Geração mensal · ", "Monthly generation · ") +
          esc(plants.times.at(-1)) +
          "</p>"
        : '<button id="gridLog">' +
          icon("power", 16) +
          grid +
          " · " +
          t("Histórico", "History") +
          icon("chev", 14) +
          "</button>") +
      "</div>" +
      "<p>" +
      num(choices.length) +
      " " +
      (choices.some((r) => plants.reports.has(r[0]))
        ? t("usinas · ocorrências primeiro", "plants · issues first")
        : t("usinas por potência instalada", "plants by installed capacity")) +
      "</p>" +
      choices
        .slice(0, plantLimit)
        .map(
          (r) =>
            '<button class="plant-row">' +
            plantIcon(r, 38) +
            "<span><b>" +
            esc(r[1]) +
            "</b><small>" +
            esc(r[3]) +
            " · " +
            kindName(r[2]) +
            (us && r[2] === "wind" && plants.wind?.farms[r[0]] ?
              " · " + num(plants.wind.farms[r[0]][0]) + t(" no mapa", " mapped") : "") +
            "</small>" +
            plantSubline(r) +
            "</span><strong>" +
            num(r[5]) +
            " MW</strong></button>",
        )
        .join("") +
      (plantLimit < choices.length
        ? '<button id="morePlants" class="text">' +
          t("Mostrar mais", "Show more") +
          "</button>"
        : "") +
      "<p>" +
      plantSources() +
      "</p>";
    windHint();
    if ($("#morePlants"))
      $("#morePlants").onclick = () => {
        plantLimit += 30;
        plantPanel();
      };
    if (plantState) $("#allStates").onclick = () => {
      plantState = "";
      fit();
      clear();
    };
    $("#plantType").onchange = (e) => {
      plantLimit = 30;
      plantType = e.target.value;
      if (!plantState) viewURL();
      main();
      draw();
    };
    if (!us) $("#gridLog").onclick = interruptions;
    all(".plant-row").forEach(
      (b, i) => (b.onclick = () => openPlant(choices[i])),
    );
  }
  let data = {},
    cities = us ? [] : {},
    directory = [],
    items = [],
    selected = null,
    loading = false,
    checked = 0,
    mode = "sat",
    labels = true,
    enabled = new Set(entry.layer ? [entry.layer] : types),
    rainKept = !entry.layer || entry.layer === "rain",
    reportData = {},
    focus = null;
  // Heat hour by hour in Brazil. Its files load when the view opens.
  let heatMode = false,
    heat = null,
    heatError = false,
    heatAttempt = 0;
  // Registry of transmission infrastructure. It never carries a live status.
  let gridMode = false,
    grid = null,
    gridSite = null,
    gridLevel = entry.level || "",
    gridError = false,
    gridPending = false,
    gridLimit = 30;
  // ONS abbreviates in capitals, such as "F.IGUACU 60HZ".
  const siteName = (s) =>
    s.startsWith("#") ? t("Junção ", "Junction ") + s : nice(s)
      .replace(/\.(\p{L})/gu, (x) => x.toUpperCase())
      .replace(/hz\b/i, "Hz")
      .replace(/ (i{2,3}|iv|vi{0,3})\b/gi, (x) => x.toUpperCase());
  const gridTitle = () => t("Malha de transmissão", "Transmission grid");
  // Highest voltage first. Width repeats the order for readers who miss the hue.
  const gridLevels = [
    { min: 600, label: "600–800 kV", sat: "#ff6fb5", street: "#b3126b", width: 3 },
    { min: 500, label: "500–525 kV", sat: "#ff9a4d", street: "#b84a00", width: 2.3 },
    { min: 345, label: "345–440 kV", sat: "#ffe066", street: "#7d6200", width: 1.8 },
    { min: 230, label: "230 kV", sat: "#6fd3ff", street: "#0b6fa8", width: 1.3 },
  ];
  const bands = us ? ["600+ kV", "500–599 kV", "345–499 kV", "230–344 kV"] : null;
  if (bands) gridLevels.forEach((g, i) => (g.label = bands[i]));
  gridLevels.push(
    { min: 100, label: "100–229 kV", sat: "#85f2ae", street: "#16734d", width: 1.5 },
    { min: 69, label: "69–99 kV", sat: "#cfadff", street: "#7339ab", width: 1.3 },
  );
  const levelOf = (kv) => gridLevels.findIndex((x) => kv >= x.min);
  const levelColor = (i) => gridLevels[i][mode === "sat" ? "sat" : "street"];
  const swatch = (i) =>
    '<i class="grid-swatch" style="background:' +
    gridLevels[i][mode === "sat" ? "sat" : "street"] +
    '"></i>';
  const inLevel = (kv) => !gridLevel || levelOf(kv) === Number(gridLevel);
  function indexGrid(d) {
    d.links = d.stations.map(() => []);
    for (const row of d.lines) {
      if (row[6]) {
        row.route = decodeLine(row[6], 10000);
        row.bounds = L.latLngBounds(row.route);
      }
      d.links[row[0]].push(row);
      d.links[row[1]].push(row);
    }
    // Largest hubs first, both in the list and when markers compete for space.
    d.order = d.stations
      .map((_, i) => i)
      .sort(
        (a, b) =>
          d.stations[b][5][0] - d.stations[a][5][0] ||
          d.links[b].length - d.links[a].length,
      );
    return d;
  }
  // Satellite hotspots within 2 km. Straight lines drift from the real route,
  // so only short connections are compared.
  function hotspotsNear(d, rows, now = Date.now()) {
    const reach = 2,
      deg = 111.2,
      pad = reach / deg,
      points = rows
        .flatMap((r) => r.points || [])
        .filter((p) => p[2] > now - 86400000)
        .sort((a, b) => a[0] - b[0]);
    const first = (lat) => {
      let lo = 0,
        hi = points.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (points[mid][0] < lat) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    };
    const near = (a, b) => {
      const south = Math.min(a[0], b[0]) - pad,
        north = Math.max(a[0], b[0]) + pad,
        found = [];
      for (let i = first(south); i < points.length; i++) {
        const p = points[i];
        if (p[0] > north) break;
        const x = Math.cos((p[0] * Math.PI) / 180) * deg,
          ax = (a[1] - p[1]) * x,
          ay = (a[0] - p[0]) * deg,
          dx = (b[1] - a[1]) * x,
          dy = (b[0] - a[0]) * deg,
          s = Math.max(
            0,
            Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)),
          );
        if (Math.hypot(ax + s * dx, ay + s * dy) <= reach) found.push(p);
      }
      return found.length
        ? { count: found.length, t: Math.max(...found.map((p) => p[2])), found }
        : null;
    };
    const at = (i) => d.stations[i].slice(3, 5),
      sites = new Map(),
      lines = new Map();
    d.stations.forEach((_, i) => {
      const hit = near(at(i), at(i));
      if (hit) sites.set(i, hit);
    });
    for (const row of d.lines) {
      if (row[4] == null || row[4] > 80 || row[5]) continue;
      const hit = near(at(row[0]), at(row[1]));
      if (hit) lines.set(row, hit);
    }
    return { sites, lines };
  }
  // NIFC publishes incident origins, not satellite detections. Check the
  // generalized polyline itself, including bends far from the endpoints.
  function originsNear(d, rows, now = Date.now()) {
    const sites = new Map(), lines = new Map();
    const points = rows.filter((p) => p.t <= now && p.t >= now - 86400000)
      .map((p) => [p.lat, p.lng, p.t, p.name]);
    function record(table, key, p) {
      const hit = table.get(key) || { count: 0, t: 0, found: [] };
      hit.count++;
      hit.t = Math.max(hit.t, p[2]);
      hit.found.push(p);
      table.set(key, hit);
    }
    for (const p of points) {
      const [lat, lng] = p, x = 111.2 * Math.cos(lat * Math.PI / 180);
      d.stations.forEach((s, i) => {
        if (Math.abs(s[3] - lat) <= 2 / 111.2 &&
            Math.hypot((s[3] - lat) * 111.2, (s[4] - lng) * x) <= 2) record(sites, i, p);
      });
      for (const line of d.lines) {
        const b = line.bounds;
        if (lat > b.getNorth() + 2 / 111.2 || lat < b.getSouth() - 2 / 111.2 ||
            lng > b.getEast() + 2 / x || lng < b.getWest() - 2 / x) continue;
        for (let i = 1; i < line.route.length; i++) {
          const a = line.route[i - 1], c = line.route[i],
            ax = (a[1] - lng) * x, ay = (a[0] - lat) * 111.2,
            dx = (c[1] - a[1]) * x, dy = (c[0] - a[0]) * 111.2,
            f = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
          if (Math.hypot(ax + f * dx, ay + f * dy) <= 2) {
            record(lines, line, p);
            break;
          }
        }
      }
    }
    return { sites, lines };
  }
  const fireColor = "#ff3b30";
  let gridFireCache = {};
  // Null means the feed cannot be used. It never means that no fire was found.
  function gridFires() {
    if (!data.fire?.rows || err("fire") || late("fire")) return null;
    if (gridFireCache.feed !== data.fire || gridFireCache.grid !== grid || Date.now() >= gridFireCache.until)
      gridFireCache = {
        feed: data.fire,
        until: Date.now() + 60000,
        grid,
        result: (us ? originsNear : hotspotsNear)(grid, data.fire.rows),
      };
    return gridFireCache.result;
  }
  const fireFacts = (hit) =>
    num(hit.count) +
    (us ? (hit.count === 1 ? t(" incêndio", " wildfire") : t(" incêndios", " wildfires"))
        : hit.count === 1 ? t(" detecção", " detection") : t(" detecções", " detections")) +
    " · " +
    t("mais recente ", "latest ") +
    stamp(hit.t);
  const fireText = (hit) =>
    (us ? t("Incêndio com origem próxima", "Nearby wildfire origin") : t("Foco detectado por perto", "Hotspot detected nearby")) +
    " · " +
    fireFacts(hit);
  const lineFireText = () => us ? t("Origem de incêndio próxima ao traçado", "Wildfire origin near route") :
    t("Possível foco próximo ao traçado estimado", "Possible hotspot near estimated route");
  const fireNote = () => us ? t(
    "Origens de incêndios do NIFC a até 2 km, com atualização nas últimas 24 h. A proximidade não indica danos ou interrupção.",
    "NIFC wildfire origins within 2 km, updated in the last 24 hours. Proximity does not establish damage or an outage.",
  ) :
    t(
      "Focos de satélite em 24 h, a até 2 km. Podem ser outras fontes de calor, como uma usina. Não indicam dano nem desligamento.",
      "Satellite hotspots within 2 km over 24 hours. They can be other heat sources, such as a power plant. They do not indicate damage or an outage.",
    );
  function gridFireSection(choices) {
    if (us) {
      const fires = gridFires();
      const sites = new Set(choices.filter((i) => fires?.sites.has(i)));
      const links = [...(fires?.lines.keys() || [])].filter((l) => inLevel(l[2]));
      for (const link of links) sites.add(link[0]);
      const rows = [...sites].map((i) => {
        const station = grid.stations[i];
        return '<button class="plant-row" data-site="' + i +
          '"><i class="grid-fire"></i><span><b>' + esc(siteName(station[0])) +
          ", " + esc(station[1]) + "</b><small>" +
          (fires.sites.has(i) ? fireText(fires.sites.get(i)) : lineFireText()) +
          "</small></span>" + icon("chev", 15) + "</button>";
      }).join("");
      return '<div class="grid-fires"><h2>' + t("Incêndios perto da rede nos EUA", "Wildfires near the US grid") +
        "</h2><p>" + (fires ?
          t("Pontos próximos: ", "Nearby endpoints: ") + choices.filter((i) => fires.sites.has(i)).length +
          t(" · Linhas: ", " · Lines: ") + links.length :
          t("Dados de incêndios indisponíveis.", "Wildfire data unavailable.")) +
        "</p>" + rows + "<p>" + fireNote() + "</p></div>";
    }
    const fires = gridFires();
    let body;
    if (!fires)
      body =
        "<p>" +
        (data.fire
          ? t("Focos indisponíveis no momento.", "Hotspots unavailable right now.")
          : t("Consultando focos…", "Checking hotspots…")) +
        "</p>";
    else {
      const sites = choices
          .filter((i) => fires.sites.has(i))
          .sort((a, b) => fires.sites.get(b).t - fires.sites.get(a).t),
        lines = [...fires.lines.keys()].filter((l) => inLevel(l[2])).length;
      body =
        "<p>" +
        num(sites.length) +
        (sites.length === 1
          ? t(" subestação", " substation")
          : t(" subestações", " substations")) +
        " · " +
        num(lines) +
        (lines === 1
          ? t(" ligação com possível foco no traçado estimado", " link with a possible hotspot along the estimated route")
          : t(" ligações com possível foco no traçado estimado", " links with a possible hotspot along estimated routes")) +
        "</p>" +
        sites
          .map(
            (i) =>
              '<button class="plant-row" data-site="' +
              i +
              '"><i class="grid-fire"></i><span><b>' +
              esc(siteName(grid.stations[i][0])) +
              ", " +
              esc(grid.stations[i][1]) +
              "</b><small>" +
              fireFacts(fires.sites.get(i)) +
              "</small></span>" +
              icon("chev", 15) +
              "</button>",
          )
          .join("") +
        "<p>" +
        fireNote() +
        "</p>";
    }
    return (
      '<div class="grid-fires"><h2>' +
      t("Focos perto da rede no Brasil", "Hotspots near Brazil’s grid") +
      "</h2>" +
      body +
      "</div>"
    );
  }
  async function loadGrid() {
    if (gridPending) return;
    gridPending = true;
    gridError = false;
    main();
    try {
      grid = indexGrid(await get(us ? "/grid-us.json" : "/grid.json"));
    } catch {
      gridError = true;
    }
    gridPending = false;
    if (gridMode) {
      main();
      draw();
      if (query.value) query.oninput();
    }
  }
  const gridChoices = () =>
    grid.order.filter(
      (i) =>
        grid.stations[i][5].some(inLevel) &&
        (!gridLevel || grid.links[i].some((l) => inLevel(l[2]))),
    );
  const unknownStatus = () => t(" · Situação desconhecida", " · Operating status unknown");
  const lineLabel = ([a, b, kv, count, km, dc, path, owner, unknown]) =>
    siteName(grid.stations[a][0]) +
    " — " +
    siteName(grid.stations[b][0]) +
    " · " +
    lineFacts(kv, count, km, dc, path, owner, unknown);
  const lineFacts = (kv, count, km, dc, path, owner, unknown) =>
    num(kv) +
    " kV" +
    (dc
      ? t(" · corrente contínua", " · direct current")
      : count > 1
        ? " · " + count + t(" circuitos", " circuits")
        : "") +
    (km == null ? t(" · Extensão não informada", " · Length unknown") : " · " + num(km) + " km") +
    (owner ? " · " + nice(owner) : "") + (unknown ? unknownStatus() : "");
  function openGridSite(i) {
    gridSite = i;
    if (gridLevel && !grid.stations[i][5].some(inLevel)) gridLevel = "";
    results.hidden = true;
    query.value = "";
    query.blur();
    document.body.classList.remove("expanded");
    document.body.classList.add("detail");
    $("#main").scrollTop = 0;
    const [, , , lat, lng] = grid.stations[i];
    map.setView([lat, lng], Math.max(8, map.getZoom()), { animate: false });
    main();
    draw();
  }
  function gridSearch(s) {
    const places = [];
    if (s.length >= 2) {
      for (const id of Object.keys(cities)) {
        const name = fold(cityName(id));
        if (name.startsWith(s)) places.push(id);
        if (places.length === 3) break;
      }
    }
    const found = (grid?.order || [])
      .filter((i) =>
        fold(grid.stations[i].slice(0, 3).join(" ")).includes(s) ||
        fold(siteName(grid.stations[i][0])).includes(s) ||
        (us && grid.links[i].some((line) => line[7] && fold(line[7]).includes(s))),
      )
      .slice(0, 7 - places.length);
    results.innerHTML =
      places.map((id) => '<button data-place="' + id + '">' +
        icon("pin", 17) + esc(cityName(id)) + "</button>").join("") +
      found
        .map(
          (i) =>
            "<button>" +
            icon("grid", 17) +
            esc(siteName(grid.stations[i][0]) + ", " + grid.stations[i][1]) +
            " · " + num(grid.stations[i][5][0]) + " kV</button>",
        )
        .join("") ||
      "<p>" +
        (gridPending
          ? t("Carregando…", "Loading…")
          : (us ? t("Nenhum ponto encontrado", "No endpoints found") : t("Nenhuma subestação encontrada", "No substations found"))) +
        "</p>";
    all("#results [data-place]").forEach((b) => {
      b.onclick = () => {
        const city = cities[b.dataset.place];
        query.value = "";
        results.hidden = true;
        query.blur();
        clear();
        map.setView(city.slice(1, 3), 9, { animate: false });
      };
    });
    all("#results button:not([data-place])").forEach(
      (b, n) => (b.onclick = () => openGridSite(found[n])),
    );
  }
  // Load generalized linework only for visible six-degree cells. No inferred
  // connectivity, outage alerts, or fire associations from these map overlays.
  const regionPrefix = "/regional-" + (us ? "us" : "br");
  const regionCache = new Map();
  let regionFrame;
  function regionFile(cell) {
    const key = cell ? "-" + cell : "";
    const old = regionCache.get(key);
    if (old && (!old.retry || Date.now() < old.retry)) return old;
    const slot = {};
    regionCache.set(key, slot);
    get(regionPrefix + key + ".json").then((rows) => {
      slot.data = cell ? rows.map(([id, kv, unknown, path]) => {
        const points = decodeLine(path, 10000);
        return { id, kv, unknown, points, bounds: L.latLngBounds(points) };
      }) : rows;
    }).catch(() => {
      slot.retry = Date.now() + 60000;
    }).finally(() => {
      if (!gridMode) return;
      cancelAnimationFrame(regionFrame);
      regionFrame = requestAnimationFrame(() => { if (gridMode) draw(); });
    });
    return slot;
  }
  const regionalLevel = (kv) => kv >= 100 ? 4 : 5;
  function regionCells(names, extent) {
    return names.filter((key) => {
      const [y, x] = key.split("_").map(Number);
      return 6*y <= extent.getNorth() && 6*(y+1) >= extent.getSouth() &&
        6*x <= extent.getEast() && 6*(x+1) >= extent.getWest();
    });
  }
  function drawRegional(extent, z) {
    const label = $("#regionNote");
    const note = (s) => { if (label) label.textContent = s; };
    const lowerOnly = Number(gridLevel) >= 4;
    if (gridLevel && !lowerOnly) return note("");
    const minZoom = gridLevel === "5" ? 9 : 7;
    if (z < minZoom) return note(t(
      "Aproxime para ver redes regionais e locais.",
      "Zoom in for regional and local lines.",
    ));
    const manifest = regionFile("");
    const cells = regionCells(manifest.data || [], extent);
    const tiles = cells.map(regionFile);
    // Retain a small margin around the current view when panning.
    if (regionCache.size > cells.length + 10) {
      for (const [key, file] of regionCache) {
        if (key && file.data && !cells.includes(key.slice(1))) regionCache.delete(key);
        if (regionCache.size <= cells.length + 6) break;
      }
    }
    const files = [manifest, ...tiles];
    const seen = new Set(), groups = new Map();
    for (const tile of tiles) {
      for (const line of tile.data || []) {
        const band = regionalLevel(line.kv);
        if ((gridLevel && +gridLevel !== band) || (band === 5 && z < 9) ||
            seen.has(line.id) || !extent.intersects(line.bounds)) continue;
        seen.add(line.id);
        const key = line.kv + "/" + line.unknown;
        if (!groups.has(key)) groups.set(key, { ...line, paths: [] });
        groups.get(key).paths.push(line.points);
      }
    }
    for (const { kv, unknown, paths } of groups.values()) {
      const color = levelColor(regionalLevel(kv));
      L.polyline(paths, { color, weight: z >= 10 ? 2.4 : 1.5, opacity: gridSite == null ? 0.9 : 0.45 })
        .addTo(markers).bindTooltip(esc(num(kv) + " kV · " + (us ? "HIFLD 2024" : "OpenStreetMap") +
          (unknown ? unknownStatus() : t(" · Em serviço no arquivo", " · In service in archive"))), { sticky: true });
    }
    if (!us && seen.size) $("#credit").insertAdjacentHTML("beforeend",
      '<a id="hydroCredit" target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright"> © OpenStreetMap contributors</a>');
    if (files.some((f) => f.retry)) return note(t("Cobertura regional incompleta.", "Regional data incomplete."));
    if (files.some((f) => !f.data)) return note(t("Carregando linhas…", "Loading lines…"));
    if (!seen.size) return note(t("Sem linhas mapeadas nessa faixa aqui.", "No lines mapped in this band here."));
    note(z < 9 && !gridLevel ? t("Aproxime mais para ver 69–99 kV.", "Zoom closer for 69–99 kV.") : "");
  }
  function drawGrid(extent, z) {
    clearTimeout(gaugeDelay);
    $("#hydroCredit")?.remove();
    if (!grid) return;
    drawRegional(extent, z);
    if (+gridLevel >= 4) return;
    const at = (i) => grid.stations[i].slice(3, 5),
      fires = gridFires();
    const overview = us && z < 7 && gridSite == null;
    const groups = new Map();
    for (const row of grid.lines) {
      const [a, b, kv] = row,
        level = levelOf(kv),
        chosen = gridSite != null && (a === gridSite || b === gridSite);
      if (!chosen && !inLevel(kv)) continue;
      const path = row.route || [at(a), at(b)];
      if (!extent.intersects(row.bounds || path)) continue;
      const fire = fires?.lines.has(row);
      if (overview && !fire && !row[5]) {
        if (!groups.has(level)) groups.set(level, []);
        groups.get(level).push(path);
        continue;
      }
      if (fire)
        L.polyline(path, {
          color: fireColor,
          weight: gridLevels[level].width + 7,
          opacity: 0.55,
          interactive: false,
        }).addTo(markers);
      L.polyline(path, {
        color: levelColor(level),
        weight: gridLevels[level].width + (chosen ? 2 : z > 7 ? 0.8 : 0),
        opacity: gridSite == null || chosen ? 0.9 : 0.3,
        dashArray: row[5] ? "7 5" : null,
      })
        .addTo(markers)
        .bindTooltip(
          esc(lineLabel(row) + (fire ? " · " + lineFireText() : "")),
          { sticky: true },
        );
    }
    // A single canvas path per voltage band keeps national zooms responsive.
    for (const [level, paths] of groups) {
      L.polyline(paths, {
        interactive: false, color: levelColor(level),
        opacity: 0.93, weight: Math.max(1.05, gridLevels[level].width * (z < 5 ? 0.72 : 0.95)),
      }).addTo(markers);
    }
    // Show the matching detections once they can be told apart.
    if (fires && z > 7)
      for (const [lat, lng, time, sat] of new Set(
        [
          ...[...fires.sites].filter(([i]) => grid.stations[i][5].some(inLevel)),
          ...[...fires.lines].filter(([row]) => inLevel(row[2])),
        ].flatMap(([, hit]) => hit.found),
      ))
        if (extent.contains([lat, lng]))
          L.circleMarker([lat, lng], {
            radius: 4,
            weight: 1.5,
            color: "#ffffff",
            fillColor: fireColor,
            fillOpacity: 1,
          })
            .addTo(markers)
            .bindTooltip(
              esc((us ? t("Origem do incêndio", "Wildfire origin") : t("Foco de calor", "Hotspot")) + " · " + stamp(time) + " · " + sat),
            );
    const dots = [], cells = new Set();
    for (const i of gridChoices()) {
      if (i === gridSite || !extent.contains(at(i))) continue;
      if (overview && !fires?.sites.has(i)) {
        const p = map.latLngToContainerPoint(at(i)), size = z < 5 ? 27 : 14;
        const key = Math.floor(p.x / size) + ":" + Math.floor(p.y / size);
        if (cells.has(key)) continue;
        cells.add(key);
      }
      dots.push(i);
    }
    for (const i of dots.reverse()) gridDot(i, z > 7 ? 5 : z > 5 ? 3.2 : 2.2, grid.stations[i]);
    if (gridSite != null) gridDot(gridSite, 9, grid.stations[gridSite]);
  }
  function gridDot(i, radius, s) {
    const fire = gridFires()?.sites.get(i);
    if (fire)
      L.circleMarker([s[3], s[4]], {
        radius: radius + 6,
        weight: 3,
        color: fireColor,
        fillColor: fireColor,
        fillOpacity: 0.25,
        interactive: false,
      }).addTo(markers);
    L.circleMarker([s[3], s[4]], {
      radius,
      weight: i === gridSite ? 3 : 1,
      color: mode === "sat" ? "#0b1b30" : "#ffffff",
      fillColor: levelColor(levelOf(s[5].find(inLevel) ?? s[5][0])),
      fillOpacity: 1,
    })
      .addTo(markers)
      .bindTooltip(
        esc(
          siteName(s[0]) +
            ", " +
            s[1] +
            " · " +
            s[5].map(num).join(" / ") +
            " kV" +
            (fire ? " · " + fireText(fire) : ""),
        ),
      )
      .on("click", () => openGridSite(i));
  }
  const gridNote = () => us ? t(
    "Traçados aproximados. Tracejado indica corrente contínua. Algumas linhas não têm situação informada.",
    "Generalized routes. Dashed lines indicate direct current. Some records lack operating status.",
  ) :
    t(
      "ONS ≥230 kV em linha reta. Tracejado indica corrente contínua. Abaixo de 230 kV, traçados parciais do OpenStreetMap, sem situação operacional.",
      "Straight ONS links at 230 kV and above. Dashed lines indicate direct current. Lower voltages use partial OpenStreetMap routes with unknown operating status.",
    );
  const gridSource = () => us ?
    ext("https://www.arcgis.com/home/item.html?id=cdd94c97cfe54af880b6949d2a3547ee", "HIFLD · Oregon Explorer") + " · " + esc(grid.asof) :
    ext("https://dados.ons.org.br/dataset/linha-transmissao", "ONS") +
    " · " +
    t("Cadastro", "Registry") +
    " " +
    esc(grid.asof) + " · " + ext("https://www.openstreetmap.org/copyright", "OpenStreetMap");
  function gridDetail(i) {
    const [name, uf, owner, , , kvs] = grid.stations[i],
      links = [...grid.links[i]].sort((a, b) => b[2] - a[2] || b[4] - a[4]),
      fires = gridFires(),
      fire = fires?.sites.get(i);
    $("#main").innerHTML =
      '<button id="leavePlant" class="text">← ' +
      gridTitle() +
      "</button><h1>" +
      esc(siteName(name)) +
      "</h1><p>" +
      (us ? t("Ponto de transmissão", "Transmission endpoint") : t("Subestação", "Substation")) +
      " · " +
      esc(uf) +
      " · " +
      esc(owner) +
      "</p>" +
      (fire
        ? '<div class="status-note grid-near"><b>' +
          (us ? t("Incêndio com origem próxima", "Nearby wildfire origin") : t("Foco detectado por perto", "Hotspot detected nearby")) +
          "</b><p>" +
          fireFacts(fire) +
          "</p><small>" +
          fireNote() +
          "</small></div>"
        : "") +
      '<div class="plant-stat"><span>' +
      t("Tensões", "Voltages") +
      "</span><b>" +
      kvs.map(num).join(" / ") +
      ' kV</b></div><div class="plant-stat"><span>' +
      t("Ligações diretas", "Direct connections") +
      "</span><b>" +
      links.length +
      "</b></div>" +
      links
        .map((l) => {
          const other = grid.stations[l[0] === i ? l[1] : l[0]];
          return (
            '<button class="plant-row">' +
            swatch(levelOf(l[2])) +
            "<span><b>" +
            esc(siteName(other[0])) +
            ", " +
            esc(other[1]) +
            "</b><small>" +
            esc(lineFacts(...l.slice(2))) +
            "</small>" +
            (fires?.lines.has(l)
              ? '<small class="grid-possible">' + lineFireText() + "</small>"
              : "") +
            "</span>" +
            icon("chev", 15) +
            "</button>"
          );
        })
        .join("") +
      "<p>" +
      gridNote() +
      "</p><p>" +
      gridSource() +
      "</p>";
    $("#leavePlant").onclick = clear;
    all(".plant-row").forEach(
      (b, n) =>
        (b.onclick = () =>
          openGridSite(links[n][0] === i ? links[n][1] : links[n][0])),
    );
  }
  function gridPanel() {
    $("#refresh").innerHTML =
      icon("refresh", 15) +
      (gridPending
        ? t("Consultando…", "Checking…")
        : gridError
          ? t("Tentar de novo", "Retry")
          : t("Atualizar", "Refresh"));
    $("#refresh").disabled = gridPending;
    if (!grid) {
      $("#main").innerHTML =
        "<div><h2>" +
        gridTitle() +
        "</h2><p>" +
        (gridError
          ? t("Cadastro indisponível", "Registry unavailable")
          : t("Carregando malha…", "Loading grid…")) +
        "</p></div>";
      return;
    }
    if (gridSite != null) return gridDetail(gridSite);
    const choices = gridChoices(),
      corridors = grid.lines.filter((l) => inLevel(l[2])).length;
    $("#main").innerHTML =
      '<div><div class="plant-head"><h2>' +
      t("Transmissão", "Transmission") +
      '</h2><select id="gridLevel" aria-label="' +
      t("Tensão", "Voltage") +
      '"><option value="">' +
      t("Todas", "All") +
      "</option>" +
      gridLevels
        .map(
          (x, i) =>
            '<option value="' +
            i +
            '" ' +
            (gridLevel === String(i) ? "selected" : "") +
            ">" +
            x.label +
            "</option>",
        )
        .join("") +
      '</select></div><small class="grid-caption">' +
      (us ? "HIFLD " + esc(grid.asof.slice(0, 4)) + t(" · Sem status em tempo real", " · No live line status") :
        t("Traçados estimados · Sem status em tempo real", "Estimated routes · No live line status")) +
      '</small><div class="grid-legend">' +
      gridLevels.map((x, i) => "<span>" + swatch(i) + x.label + "</span>").join("") +
      '</div><small id="regionNote"></small></div>';
    $("#gridLevel").onchange = (e) => {
      gridLimit = 30;
      gridLevel = e.target.value;
      viewURL();
      main();
      if (+gridLevel >= 4 && map.getZoom() < (+gridLevel === 4 ? 7 : 9))
        map.setZoom(+gridLevel === 4 ? 7 : 9, { animate: false });
      draw();
    };
    if (+gridLevel >= 4) {
      $("#main").insertAdjacentHTML("beforeend", "<p>" +
        t("Cobertura parcial. A ausência de linhas no mapa não indica falta de energia.",
          "Partial coverage. A gap on the map does not indicate a power outage.") +
        "</p><p>" + gridNote() + "</p><p>" + gridSource() + "</p>");
      return;
    }
    $("#main").insertAdjacentHTML("beforeend", "<p>" + (gridLevel ? "" : "≥230 kV · ") +
      num(choices.length) +
      (us ? t(" pontos · ", " endpoints · ") : t(" subestações · ", " substations · ")) +
      num(corridors) +
      (us ? t(" linhas", " lines") : t(" ligações", " connections")) +
      "</p><p>" +
      gridNote() +
      "</p>" +
      gridFireSection(choices) +
      "<h2>" +
      (us ? t("Pontos da rede", "Grid endpoints") : t("Subestações", "Substations")) +
      "</h2>" +
      choices
        .slice(0, gridLimit)
        .map((i) => {
          const s = grid.stations[i],
            kv = s[5].find(inLevel),
            count = grid.links[i].filter((line) => inLevel(line[2])).length;
          return (
            '<button class="plant-row" data-site="' +
            i +
            '">' +
            swatch(levelOf(kv)) +
            "<span><b>" +
            esc(siteName(s[0])) +
            "</b><small>" +
            esc(s[1]) +
            " · " +
            count +
            (count === 1
              ? t(" ligação", " connection")
              : t(" ligações", " connections")) +
            "</small></span><strong>" +
            num(kv) +
            " kV</strong></button>"
          );
        })
        .join("") +
      (gridLimit < choices.length
        ? '<button id="morePlants" class="text">' +
          t("Mostrar mais", "Show more") +
          "</button>"
        : "") +
      "<p>" +
      gridSource() +
      "</p>");
    if ($("#morePlants"))
      $("#morePlants").onclick = () => {
        gridLimit += 30;
        gridPanel();
      };
    all("[data-site]").forEach(
      (b) => (b.onclick = () => openGridSite(Number(b.dataset.site))),
    );
  }
  const map = L.map("map", {
    zoomControl: false,
    attributionControl: false,
    zoomSnap: 0.01,
    zoomDelta: 1,
    minZoom: 3,
    maxZoom: 17,
    worldCopyJump: true,
    preferCanvas: true,
    zoomAnimation: false,
    fadeAnimation: true,
  });
  let region = "";
  function fit(next = "") {
    region = next;
    map.fitBounds(
      us
        ? region === "AK"
          ? [
              [51, -169],
              [71.5, -130],
            ]
          : region === "HI"
            ? [
                [18.8, -160],
                [22.4, -154.7],
              ]
            : [
                [24.4, -125],
                [49.5, -66.8],
              ]
        : [
            [-33.8, -73.99],
            [5.3, -34.75],
          ],
      {
        paddingTopLeft: mobile() ? [14, 55] : [47, 52],
        paddingBottomRight: mobile() ? [14, 45] : [47, 45],
        animate: false,
      },
    );
  }
  fit();
  let tiles = null;
  function imagery() {
    if (tiles) tiles.remove();
    tiles =
      mode === "sat"
        ? window.geowatchSatellite()
        : L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 18,
            keepBuffer: 2,
            className: mode,
          });
    tiles.addTo(map);
    $("#map").className =
      $("#map").className.replace(/ plain/g, "") +
      (mode === "sat" ? "" : " plain");
    $("#credit").innerHTML =
      mode === "sat"
        ? '<a href="https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9" target="_blank" rel="noopener">Esri · Earthstar Geographics · Vantor · GIS User Community</a>'
        : '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';
  }
  imagery();
  let floodAttempt = 0,
    flood = null,
    floodOn = false;
  async function toggleFlood() {
    if (!us) return;
    floodOn = !floodOn;
    $("#modes").hidden = true;
    if (!floodOn) flood = flood?.remove();
    try {
      if (floodOn && !flood) {
        const { inundation } = await import(
          "/inundation.js" + (floodAttempt ? "?retry=" + floodAttempt : "")
        );
        if (floodOn && !flood)
          flood = inundation(map, {
            t, stamp, num,
            gauge: () => !data.river?.archived && !data.river?.delayed &&
              data.river?.rows?.find((row) => row.id === "WLRM2"),
          });
      }
    } catch {
      floodOn = false;
      floodAttempt++;
      dialog(
        t("Modelo indisponível", "Flood model unavailable"),
        "<p>" + t("Não foi possível carregar a camada.", "The overlay could not load.") + "</p>",
      );
    }
    top();
  }
  let skyAttempt = 0,
    sky = null,
    skyOn = false;
  async function toggleSky() {
    skyOn = !skyOn;
    $("#modes").hidden = true;
    if (!skyOn) sky = sky?.remove();
    try {
      if (skyOn && !window.geowatchWeather)
        await import("/weather.js" + (skyAttempt ? "?retry=" + skyAttempt : ""));
      if (skyOn && !sky) sky = window.geowatchWeather(map, t, stamp, country);
    } catch {
      skyOn = false;
      skyAttempt++;
      dialog(
        us
          ? t("Radar indisponível", "Radar unavailable")
          : t("Nuvens indisponíveis", "Clouds unavailable"),
        "<p>" +
          (us
            ? t("Não foi possível carregar o radar.", "The radar overlay could not load.")
            : t("Não foi possível carregar as nuvens.", "The cloud overlay could not load.")) +
          '</p><button class="primary" id="retryWeather">' +
          t("Tentar de novo", "Retry") + "</button>",
      );
      $("#retryWeather").onclick = () => {
        $("#dialog").close();
        toggleSky();
      };
    }
    top();
  }
  let riskAttempt = 0,
    risk = null,
    riskOn = false;
  async function toggleRisk() {
    riskOn = !riskOn;
    $("#modes").hidden = true;
    if (!riskOn) risk = risk?.remove();
    try {
      if (riskOn && !window.geowatchRisk)
        await import("/risk.js" + (riskAttempt ? "?retry=" + riskAttempt : ""));
      if (riskOn && !risk) risk = window.geowatchRisk(map, { t, esc, nice, num });
    } catch {
      riskOn = false;
      riskAttempt++;
      dialog(
        t("Áreas de risco indisponíveis", "Risk areas unavailable"),
        "<p>" +
          t(
            "Não foi possível carregar as áreas de risco.",
            "The risk areas could not load.",
          ) +
          '</p><button class="primary" id="retryRisk">' +
          t("Tentar de novo", "Retry") +
          "</button>",
      );
      $("#retryRisk").onclick = () => {
        $("#dialog").close();
        toggleRisk();
      };
    }
    top();
  }
  let inmetAttempt = 0,
    inmet = null,
    inmetOn = false;
  // The overlay, the heat view and the highlights read the same warnings.
  async function loadInmet() {
    try {
      if (!window.geowatchInmet)
        await import("/inmet.js?v=4" + (inmetAttempt ? "&retry=" + inmetAttempt : ""));
      return window.geowatchInmet;
    } catch (reason) {
      inmetAttempt++;
      throw reason;
    }
  }
  async function toggleInmet() {
    inmetOn = !inmetOn;
    $("#modes").hidden = true;
    if (!inmetOn) inmet = inmet?.remove();
    try {
      if (inmetOn) await loadInmet();
      if (inmetOn && !inmet)
        inmet = window.geowatchInmet(map, { t, esc, stamp, dialog });
    } catch {
      inmetOn = false;
      dialog(
        t("Avisos meteorológicos indisponíveis", "Weather warnings unavailable"),
        "<p>" +
          t(
            "Não foi possível carregar os avisos.",
            "The warnings could not load.",
          ) +
          '</p><button class="primary" id="retryInmet">' +
          t("Tentar de novo", "Retry") +
          "</button>",
      );
      $("#retryInmet").onclick = () => {
        $("#dialog").close();
        toggleInmet();
      };
    }
    top();
  }
  async function loadHeat() {
    heatError = false;
    main();
    try {
      const [module] = await Promise.all([
        loadInmet(),
        window.geowatchHeat ||
          import("/heat.js?v=1" + (heatAttempt ? "&retry=" + heatAttempt : "")),
        new Promise((done, fail) => {
          if ($("#heatStyle")) return done();
          const style = Object.assign(document.createElement("link"), {
            id: "heatStyle",
            rel: "stylesheet",
            href: "/heat.css?v=1",
            onload: done,
            onerror: () => fail(style.remove()),
          });
          document.head.append(style);
        }),
      ]);
      if (!heatMode || heat) return;
      heat = window.geowatchHeat(map, {
        t, esc, nice, stamp, icon, fold, get, ext, decodeLine, dialog, mobile, locale, cityName,
        inmet: module,
        places: placesReady.then(() => cities),
      });
    } catch {
      heatAttempt++;
      heatError = true;
    }
    if (heatMode) {
      main();
      draw();
    }
  }
  let smokeAttempt = 0,
    smoke = null,
    smokeOn = false;
  async function toggleSmoke() {
    smokeOn = !smokeOn;
    $("#modes").hidden = true;
    if (!smokeOn) smoke = smoke?.remove();
    try {
      if (smokeOn && !window.geowatchSmoke)
        await import("/smoke.js" + (smokeAttempt ? "?retry=" + smokeAttempt : ""));
      if (smokeOn && !smoke) smoke = window.geowatchSmoke(map, { t });
    } catch {
      smokeOn = false;
      smokeAttempt++;
      dialog(
        t("Fumaça indisponível", "Smoke unavailable"),
        "<p>" +
          t(
            "Não foi possível carregar a camada de fumaça.",
            "The smoke overlay could not load.",
          ) +
          '</p><button class="primary" id="retrySmoke">' +
          t("Tentar de novo", "Retry") +
          "</button>",
      );
      $("#retrySmoke").onclick = () => {
        $("#dialog").close();
        toggleSmoke();
      };
    }
    top();
  }
  let damsAttempt = 0,
    dams = null,
    damsOn = false;
  async function toggleDams() {
    damsOn = !damsOn;
    $("#modes").hidden = true;
    if (!damsOn) dams = dams?.remove();
    try {
      if (damsOn && !window.geowatchDams)
        await import("/dams.js" + (damsAttempt ? "?retry=" + damsAttempt : ""));
      if (damsOn && !dams)
        dams = window.geowatchDams(map, {
          t,
          esc,
          dialog,
          close: () => $("#dialog").close(),
        });
    } catch {
      damsOn = false;
      damsAttempt++;
      dialog(
        t("Barragens indisponíveis", "Dams unavailable"),
        "<p>" +
          t(
            "Não foi possível carregar as barragens.",
            "The dams could not load.",
          ) +
          '</p><button class="primary" id="retryDams">' +
          t("Tentar de novo", "Retry") +
          "</button>",
      );
      $("#retryDams").onclick = () => {
        $("#dialog").close();
        toggleDams();
      };
    }
    top();
  }
  let lossAttempt = 0,
    loss = null,
    lossOn = false;
  async function toggleLoss() {
    lossOn = !lossOn;
    $("#modes").hidden = true;
    if (!lossOn) loss = loss?.remove();
    try {
      if (lossOn && !window.geowatchWaterLoss)
        await import("/water-loss.js" + (lossAttempt ? "?retry=" + lossAttempt : ""));
      if (lossOn && !loss)
        loss = window.geowatchWaterLoss(map, {
          redraw: draw,
          t,
          esc,
          dialog,
          close: () => $("#dialog").close(),
        });
    } catch {
      lossOn = false;
      lossAttempt++;
      dialog(
        t("Perda de água indisponível", "Water loss unavailable"),
        "<p>" +
          t(
            "Não foi possível carregar a perda de água.",
            "The water loss figures could not load.",
          ) +
          '</p><button class="primary" id="retryLoss">' +
          t("Tentar de novo", "Retry") +
          "</button>",
      );
      $("#retryLoss").onclick = () => {
        $("#dialog").close();
        toggleLoss();
      };
    }
    top();
  }
  let wavesAttempt = 0,
    waves = null,
    wavesOn = false;
  async function toggleWaves() {
    wavesOn = !wavesOn;
    $("#modes").hidden = true;
    if (!wavesOn) waves = waves?.remove();
    try {
      if (wavesOn && !window.geowatchWaves)
        await import("/waves.js?v=2" + (wavesAttempt ? "&retry=" + wavesAttempt : ""));
      if (wavesOn && !waves)
        waves = window.geowatchWaves(map, {
          t,
          esc,
          num,
          stamp,
          country,
          redraw: draw,
          alerts: () => data.alert,
          land: () => bounds?.features[0].geometry.coordinates || [],
        });
    } catch {
      wavesOn = false;
      wavesAttempt++;
      dialog(
        t("Ondas indisponíveis", "Waves unavailable"),
        "<p>" +
          t(
            "Não foi possível carregar a camada de ondas.",
            "The wave overlay could not load.",
          ) +
          '</p><button class="primary" id="retryWaves">' +
          t("Tentar de novo", "Retry") +
          "</button>",
      );
      $("#retryWaves").onclick = () => {
        $("#dialog").close();
        toggleWaves();
      };
    }
    top();
    if (us) draw();
  }
  const overlay = L.layerGroup().addTo(map),
    markers = L.layerGroup().addTo(map);
  let bounds, states;
  function borders() {
    overlay.clearLayers();
    if (!bounds) return;
    let sat = mode === "sat",
      edges = bounds.features[0].geometry.coordinates.map((p) =>
        p[0].map(([x, y]) => [y, x]),
      );
    if (sat)
      L.polygon(
        [
          [
            [-85, -180],
            [85, -180],
            [85, 180],
            [-85, 180],
          ],
          ...edges,
        ],
        {
          stroke: false,
          interactive: false,
          fillColor: "#061729",
          fillOpacity: 0.36,
          smoothFactor: 0.3,
        },
      ).addTo(overlay);
    L.geoJSON(states, {
      interactive: false,
      style: {
        fill: false,
        color: sat ? "#fff" : "#435063",
        weight: 0.85,
        opacity: sat ? 0.4 : 0.5,
        dashArray: "3 3",
      },
    }).addTo(overlay);
    L.geoJSON(bounds, {
      interactive: false,
      style: {
        fill: false,
        color: sat ? "#ffffec" : "#55607a",
        opacity: 0.87,
        weight: 1.55,
        smoothFactor: 0.3,
      },
    }).addTo(overlay);
  }
  const nice = (s) =>
    s === s.toUpperCase()
      ? s
          .toLowerCase()
          .replace(/(^|[ -])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
          .replace(/ D(a|e|o|os|as) /g, (x) => x.toLowerCase())
      : s;
  const cityName = (id) =>
    us ? cities[id]?.[0] : cities[id]?.[0] + ", " + state(id);
  // CAP areaDesc may contain only "/UF". A polygon does not imply a specific city.
  const alertStates = {
    AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia",
    CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás",
    MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais",
    PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí",
    RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul",
    RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo",
    SE: "Sergipe", TO: "Tocantins",
  };
  function brazilAlertName(raw) {
    const first = (raw || "").split(",", 1)[0].trim();
    const [city, code] = first.split("/", 2).map((part) => part.trim());
    if (city && code) return city + ", " + code;
    const stateCode = (code || city).toUpperCase();
    return alertStates[stateCode] || city || code || t("Área não informada", "Area unspecified");
  }
  const eventName = (s) =>
    !en && /^Tornado /.test(s)
      ? {
          "Tornado Watch": "Vigilância de tornado",
          "Tornado Warning": "Alerta de tornado",
          "Tornado Emergency": "Emergência de tornado",
        }[s] || s
      : en
        ? {
            "CHUVAS INTENSAS": "Heavy rain",
            GRANIZO: "Hail",
            VENDAVAL: "High winds",
            "BAIXA UMIDADE DO AR": "Low humidity",
            "ONDA DE CALOR": "Heat wave",
            INUNDAÇÕES: "Flooding",
            ALAGAMENTOS: "Urban flooding",
            ENXURRADAS: "Flash floods",
            DESLIZAMENTOS: "Landslides",
            TEMPESTADE: "Storm",
            "INCÊNDIO FLORESTAL": "Wildfire",
          }[s] || nice(s)
        : nice(s);
  const status = (a) =>
    us
      ? [
          t("Estação fluviométrica", "River gauge"),
          "",
          t("Cota de atenção", "Action stage"),
          "",
          t("Inundação leve", "Minor flooding"),
          t("Inundação moderada", "Moderate flooding"),
          t("Inundação grave", "Major flooding"),
        ][a.rank] +
        " · " +
        num(a.stage) +
        " ft"
      : a.rank >= 4
        ? t("Cota de inundação", "Flood stage")
        : a.rank >= 2
          ? t("Cota de alerta", "Alert stage")
          : t("Estação fluviométrica", "River gauge");
  const summary = (a) =>
    us && a.k === "fire"
      ? a.acres != null
        ? num(a.acres) + " acres"
        : t("Incêndio florestal", "Wildfire")
      : a.k === "fire"
        ? num(a.n) +
          t(
            a.n === 1 ? " detecção" : " detecções",
            a.n === 1 ? " detection" : " detections",
          ) +
          t(" em 24 h", " in 24h")
        : a.k === "power"
          ? num(a.n) +
            t(" sem energia", a.n === 1 ? " customer out" : " customers out")
          : a.k === "river"
            ? status(a)
            : a.paths
              ? eventName(a.event)
              : a.k === "quake"
                ? magnitude(a) + " · " + stamp(a.t)
                : a.k === "rain"
                  ? rainSummary(a)
                  : title("city");
  function normalize() {
    let out = [];
    for (const key of feeds) {
      let d = data[key];
      if (!d?.rows) continue;
      let k = power.includes(key) ? "power" : key;
      for (let r of d.rows) {
        if (k === "alert" && (!r.paths?.length || r.end <= Date.now()))
          continue;
        let a = { ...r, k, key, at: d.at, uid: key + (r.q || r.id) };
        if (k === "quake") {
          a.score = r.mag - (Date.now() - r.t) / 86400000 + (r.sig ? 10 : 0);
          out.push(a);
          continue;
        }
        if (us) {
          if (r.tornado) a.k = "tornado";
          a.score = r.tornado
            ? r.event === "Tornado Watch"
              ? 114
              : 130
            : k === "power"
              ? Math.log10(1 + a.n) * 15
              : k === "river"
                ? a.rank
                  ? 100 + a.rank
                  : 14
                : k === "alert"
                  ? 62
                  : 39 + Math.log10(1 + (a.acres || 0)) * 10;
          if (k === "fire") a.perimeter = data.perimeter?.index?.get(r.id);
          out.push(a);
          continue;
        }
        if (k === "power" || k === "fire") {
          if (!cities[r.id]) continue;
          a.name = cityName(r.id);
          if (k === "power") {
            a.lat = cities[r.id][1];
            a.lng = cities[r.id][2];
          }
        } else if (k === "river") a.name = nice(a.name.replace(/ - \d+$/, ""));
        else if (k === "rain")
          a.name = nice(a.city) + ", " + a.uf + " · " + a.name;
        else a.name = brazilAlertName(a.name);
        a.score =
          k === "river"
            ? a.rank
              ? 100 + a.rank
              : /Manaus|Marabá|Santarém|Boa Vista/i.test(a.name)
                ? 51
                : 31
            : k === "alert"
              ? 75
              : k === "power"
                ? Math.log10(1 + a.n) * 15
                : Math.log10(1 + a.n) * 18;
        if (k === "rain") a.score = rainScore(a);
        out.push(a);
      }
    }
    items = out.sort((a, b) => b.score - a.score);
    if (selected && selected.k !== "city") {
      const next = items.find((a) => a.uid === selected.uid);
      if (!next) selected = null;
      else if (
        selected.single &&
        next.points?.some(
          ([lat, lng, time]) =>
            lat === selected.lat && lng === selected.lng && time === selected.t,
        )
      )
        selected = {
          ...next,
          single: true,
          lat: selected.lat,
          lng: selected.lng,
          t: selected.t,
          sat: selected.sat,
        };
      else if (next.k === "power" && !next.n) selected = null;
      else if (selected.incident) {
        const match = next.incidents?.find(
          ([lat, lng]) => lat === selected.lat && lng === selected.lng,
        );
        selected = match ? incidentAt(next, match) : null;
      } else selected = next;
    }
  }
  // Feed rows are re-normalized as other layers load. Cache by ring so
  // marker placement and nearby-record checks can reuse the same bounds.
  const alertBounds = new WeakMap();
  function ringBounds(path) {
    let box = alertBounds.get(path);
    if (!box) {
      let south = Infinity,
        north = -Infinity,
        west = Infinity,
        east = -Infinity;
      for (const [lat, lng] of path) {
        if (lat < south) south = lat;
        if (lat > north) north = lat;
        if (lng < west) west = lng;
        if (lng > east) east = lng;
      }
      box = L.latLngBounds([south, west], [north, east]);
      alertBounds.set(path, box);
    }
    return box;
  }
  function inAlert(a, lat, lng) {
    function contains(path) {
      const box = ringBounds(path);
      if (
        lat < box.getSouth() ||
        lat > box.getNorth() ||
        lng < box.getWest() ||
        lng > box.getEast()
      )
        return false;
      let inside = false;
      for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
        let [y, x] = path[i],
          [v, u] = path[j];
        if (y > lat !== v > lat && lng < ((u - x) * (lat - y)) / (v - y) + x)
          inside = !inside;
      }
      return inside;
    }
    return a.paths.some(
      (path, i) => contains(path) && !a.holes?.[i]?.some(contains),
    );
  }
  function overlap(a) {
    if (!a.paths) return "";
    let marks = items.filter(
      (x) =>
        x.k !== "power" &&
        x.k !== "quake" &&
        !x.paths &&
        shown(x) &&
        !late(x.key) &&
        inAlert(a, x.lat, x.lng),
    );
    marks = marks.filter(
      (x, i) => x.k !== "rain" || i === marks.findIndex((y) => y.k === "rain"),
    );
    let total = 0;
    if (enabled.has("fire") && !late("fire") && data.fire?.rows) {
      for (let f of data.fire.rows)
        for (let [lat, lng] of f.points || [])
          if (inAlert(a, lat, lng)) total++;
    }
    let rows = marks.filter((x) => us || x.k !== "fire").slice(0, 4);
    if (!rows.length && !total) return "";
    return (
      '<h2 class="near">' +
      t("Na área do alerta", "Inside the warning area") +
      "</h2>" +
      (total
        ? "<p>" +
          num(total) +
          t(" detecções de calor em 24 h", " heat detections in 24h") +
          "</p>"
        : "") +
      rows.map((x) => row(x)).join("") +
      "<p>" +
      (us
        ? t(
            "A proximidade não indica a causa.",
            "Proximity does not establish a cause.",
          )
        : t(
            "A localização das sedes municipais e estações indica proximidade. A causa de cada ocorrência pode ser diferente.",
            "Locations refer to municipal centers and gauges. Overlapping events may have different causes.",
          )) +
      "</p>"
    );
  }
  const shown = (a) => enabled.has(a.k) && (a.k !== "power" || a.n > 0);
  const artFor = (a) => (a.k === "river" && a.rank >= 2 ? "wave" : a.k);
  function sculpture(kind, phase = 0) {
    return (
      '<span class="sculpt ' +
      kind +
      '-art" aria-hidden="true" style="--phase:-' +
      phase +
      'ms"></span>'
    );
  }
  function decodeLine(s, scale = 1e5) {
    let i = 0,
      x = 0,
      y = 0,
      coords = [];
    function read() {
      let r = 0,
        n = 0,
        b;
      do {
        b = s.charCodeAt(i++) - 63;
        r |= (b & 31) << n;
        n += 5;
      } while (b >= 32);
      return r & 1 ? ~(r >> 1) : r >> 1;
    }
    while (i < s.length) {
      x += read();
      y += read();
      coords.push([x / scale, y / scale]);
    }
    return coords;
  }
  const geometry = {},
    geoPending = new Set(),
    ink = L.svg({ padding: 0.45 });
  let gaugeDelay,
    reportPending = new Set();
  function needGeo(key) {
    if (geometry[key] || geoPending.has(key)) return;
    geoPending.add(key);
    get("/" + key + ".json")
      .then((db) => {
        geometry[key] = db;
        draw();
        if (selected?.k === (us ? "power" : "river")) detail();
      })
      .catch(() => {
        setTimeout(() => geoPending.delete(key), 30000);
      });
  }
  function matchRiver(a) {
    const d = reportData[a.q],
      r = d?.rows;
    if (
      !r?.desc ||
      d.backup ||
      late("river") ||
      !r.t ||
      Math.abs(Date.now() - r.t) > 14400000
    )
      return;
    const name = (s) =>
      " " +
      fold(s)
        .replace(/[^a-z0-9]+/g, " ")
        .trim() +
      " ";
    const desc = name(r.desc.split(" - ")[0]);
    const hits = geometry.reaches?.[a.q]?.filter(([n]) =>
      desc.includes(name(n)),
    );
    if (!hits?.length || hits.some((h) => h[0] !== hits[0][0])) return;
    if (a.rank < 2 && !(r.avg7 != null && r.cm > r.avg7)) return;
    return geometry.channels?.[a.q]?.[0] === hits[0][0]
      ? geometry.channels[a.q]
      : hits[0];
  }
  function diffLabel(r) {
    let diff = Math.round((r.cm - r.avg7) * 10) / 10;
    return (diff > 0 ? "+" : "") + num(diff) + " cm";
  }
  function riseInfo(r, meter, stored, now) {
    const d = r.rise,
      age = (now - r.t) / 3600000;
    if (d === undefined || stored || age > 4 || age < -0.5) return "";
    if (!d)
      return (
        "<small>" +
        t(
          "Variação em 6 h indisponível: leituras ausentes ou irregulares.",
          "6-hour change unavailable: readings are missing or irregular.",
        ) +
        "</small>"
      );
    const signed = (n) => {
      const v = Math.round(n * 10) / 10 || 0;
      return (v > 0 ? "+" : "") + num(v) + " cm";
    };
    const span = num(Math.round(d.hours * 10) / 10) + " h",
      left = d.eta - Math.max(0, age);
    return (
      '<p class="comparison">' +
      signed(d.cm) +
      t(" em ", " in ") +
      span +
      t(" e ", " and ") +
      signed(d.recent) +
      t(
        " em cerca de uma hora até esta medição",
        " in roughly the last hour before this reading",
      ) +
      "</p>" +
      (left > 0
        ? '<details class="projection"><summary>' +
          t("Projeção experimental", "Experimental projection") +
          '</summary><p class="explain">' +
          t("Se o ritmo dessas ", "If the pace of those ") +
          span +
          t(" se mantivesse (", " held (") +
          signed(d.cm / d.hours) +
          t(
            "/h), o nível chegaria à próxima cota oficial (",
            "/h), the level would reach the next official threshold (",
          ) +
          meter(d.next) +
          (left < 1
            ? t(") em menos de 1 h", ") in less than 1 h")
            : t(") em cerca de ", ") in about ") + Math.round(left) + " h") +
          t(
            " a partir de agora. É uma extrapolação em linha reta, não uma previsão.",
            " from now. This is a straight-line extrapolation, not a forecast.",
          ) +
          "</p></details>"
        : "")
    );
  }
  function waterInfo(a, r, meter) {
    let match = matchRiver(a);
    return (
      (r.avg7 == null
        ? "<small>" +
          t(
            "Histórico insuficiente para a média de 7 dias.",
            "Insufficient history for a 7-day mean.",
          ) +
          "</small>"
        : '<p class="comparison">' +
          diffLabel(r) +
          t(" em relação à média de 7 dias", " vs. 7-day mean") +
          " · " +
          meter(r.avg7) +
          "</p>") +
      riseInfo(r, meter, reportData[a.q].backup, Date.now()) +
      (match
        ? '<p class="explain">' +
          esc(match[0]) +
          t(
            " · Trecho de referência ao redor da estação. O nível é medido só na estação.",
            " · The highlight follows the river near the gauge. The reading applies only at the gauge.",
          ) +
          "</p>"
        : "")
    );
  }
  const rainTotal = (v) =>
    v.toLocaleString(locale(), { maximumFractionDigits: 1 }) + " mm";
  function rainGauges(feed, near = () => true) {
    const count =
      (feed?.rows || []).filter((r) => near([r.lat, r.lng])).length +
      (feed?.dry || []).filter(near).length;
    return (
      num(count) +
      (count === 1
        ? t(" pluviômetro", " rain gauge")
        : t(" pluviômetros", " rain gauges"))
    );
  }
  const rainScore = (a) =>
    a.h1 > 0
      ? 20 + (70 * a.h1) / 305
      : (a.h1 === 0 ? 10 : 0) + (9 * a.h3) / 1144;
  const rainAge = (a) => Math.floor((Date.now() - a.t) / 60000);
  // The layer joins the interface with the first published reading and leaves it when the source is switched off.
  function rainLayer() {
    const at = types.indexOf("rain"),
      { rows, off } = data.rain;
    if (at < 0 && rows && !off) {
      types.splice(types.indexOf("river") + 1, 0, "rain");
      if (rainKept === "alone" || (rainKept && enabled.size))
        enabled.add("rain");
    } else if (off || at < 0) {
      if (at >= 0)
        rainKept =
          !enabled.size ||
          (enabled.has("rain") && (enabled.size > 1 || "alone"));
      delete data.rain;
      enabled.delete("rain");
      if (at >= 0) types.splice(at, 1);
    }
  }
  function rainSummary(a) {
    if (!a.h3)
      return t("Leitura fora dos totais", "Reading left out of totals");
    const aside = a.odd
      ? t(" · há leitura fora dos totais", " · a reading is left out")
      : "";
    if (a.h1 > 0) return rainTotal(a.h1) + t(" em 1 h", " in 1h") + aside;
    const minutes = rainAge(a);
    return (
      rainTotal(a.h3) +
      t(" em 3 h", " in 3h") +
      (a.h1 == null
        ? t(
            " · leitura há " + minutes + " min",
            " · read " + minutes + " min ago",
          )
        : "") +
      aside
    );
  }
  function rainFailed(all) {
    const missing = data.rain?.failed || [];
    return !missing.length
      ? ""
      : missing.length > 5 && !all
        ? t(
            missing.length + " estados sem pluviômetro ativo · ver Fontes",
            missing.length + " states without a live gauge · see Sources",
          )
        : t("Sem pluviômetro ativo: ", "No live gauge: ") + missing.join(", ");
  }
  function rainInfo(a) {
    const minutes = rainAge(a);
    return (
      "<p>" +
      t("Leitura · ", "Reading · ") +
      stamp(a.t) +
      " · " +
      t("há " + minutes + " min", minutes + " min ago") +
      "</p>" +
      [1, 3]
        .map(
          (hours) =>
            '<p class="line">' +
            t("Total em " + hours + " h", hours + "h total") +
            "<b>" +
            (a["h" + hours] != null
              ? rainTotal(a["h" + hours])
              : a.odd
                ? t(
                    "sem leitura somada na última hora",
                    "no reading added in the last hour",
                  )
                : t(
                    "sem leitura na última hora",
                    "no reading in the last hour",
                  )) +
            "</b></p>",
        )
        .join("") +
      (a.odd
        ? "<p>" +
          t(
            "Fora dos totais: " +
              rainTotal(a.odd) +
              " em leituras com código de qualidade que o CEMADEN não documenta.",
            "Not in the totals: " +
              rainTotal(a.odd) +
              " in readings with a quality code CEMADEN does not document.",
          ) +
          "</p>"
        : "") +
      '<p class="explain">' +
      t(
        "Dados da Rede Observacional do CEMADEN/MCTIC. Os totais somam as leituras deste pluviômetro na última hora e nas últimas 3 horas. A chuva varia em poucos quilômetros. O total não confirma alagamento.",
        "Dados da Rede Observacional do CEMADEN/MCTIC. The totals add this gauge’s readings over the last hour and the last 3 hours. Rain varies over short distances. A total cannot establish flooding.",
      ) +
      "</p>"
    );
  }
  function rainNear(a) {
    if (!data.rain?.dry || late("rain") || !enabled.has("rain")) return "";
    const near = (p) => map.distance([a.lat, a.lng], p) <= 10000;
    const wet = items.filter((x) => x.k === "rain" && near([x.lat, x.lng]));
    return (
      '<h2 class="near">' +
      t("Chuva em até 10 km", "Rain within 10 km") +
      "</h2><p>" +
      (data.rain.failed?.includes(state(a.id))
        ? t(
            "Nenhum pluviômetro deste estado tem leitura recente. Sem informação para o município.",
            "No gauge in this state has a recent reading. No information for this municipality.",
          )
        : rainGauges(data.rain, near) +
          t(" com leitura recente · ", " with a recent reading · ") +
          num(wet.filter((x) => x.h3).length) +
          t(
            " com chuva em 3 h. Sem pluviômetro não há informação.",
            " recorded rain in 3h. No gauge means no information.",
          )) +
      " Dados da Rede Observacional do CEMADEN/MCTIC.</p>" +
      wet
        .slice(0, 3)
        .map((x) => row(x))
        .join("")
    );
  }
  const yearBooks = {};
  // A yearly file about every city, read when the first panel asks for it.
  function yearBook(file, box) {
    const book = (yearBooks[file] ??= {});
    if (book.rows || book.pending) return book.rows && book;
    book.pending = true;
    get(file)
      .then((read) => {
        if (!read?.rows) throw new Error(file + " has no rows");
        Object.assign(book, read);
        if (selected?.k === "city") detail();
      })
      .catch(() => {
        book.pending = false;
        if (selected?.k === "city" && $(box))
          $(box).innerHTML = t("Indisponível agora.", "Unavailable right now.");
      });
  }
  function waterTests(a) {
    const day = (text) =>
      new Date(text + "T12:00:00Z").toLocaleDateString(locale(), {
        timeZone: "UTC",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    const title = '<h2 class="near">' + t("Qualidade da água", "Water quality") + '</h2>';
    const waterBook = yearBook("/water-tests-br.json", "#waterTests");
    if (!waterBook) return title + '<p id="waterTests">' + t("Carregando…", "Loading…") + "</p>";
    const row = waterBook.rows[a.id];
    const [last, piped, pipedBad, other, otherBad, located, again, clean] = row || [];
    const total = piped + other, positives = pipedBad + otherBad;
    const count = (n, bad) => t(
      num(bad) + " de " + num(n) + (n === 1 ? " amostra com E. coli" : " amostras com E. coli"),
      num(bad) + " of " + num(n) + (n === 1 ? " sample positive for E. coli" : " samples positive for E. coli"),
    );
    const period = day(waterBook.from) + " – " + day(waterBook.to);
    const summary = !row ? t(
      "Nenhum teste de E. coli registrado desde janeiro de " + waterBook.since + ". Isso não garante que a água seja segura.",
      "No E. coli test on record since January " + waterBook.since + ". This does not establish that the water is safe.",
    ) : (total
      ? "<b>" + count(total, positives) + "</b>"
      : t("Nenhum teste de E. coli no período", "No E. coli tests in this period")) +
      "<br>" + t("Último teste registrado em ", "Last recorded test on ") + day(last);
    const lines = [period];
    if (piped) lines.push(t("Rede de abastecimento · ", "Piped network · ") + count(piped, pipedBad));
    if (other) lines.push(t("Outras fontes, como poços · ", "Other supplies, including wells · ") + count(other, otherBad));
    if (located) {
      lines.push(t(
        "Amostras positivas com endereço registrado · ", "Positive samples with a recorded address · ",
      ) + num(located) + "<br>" + t(
        "Com teste posterior em endereço correspondente · ", "With a later test at a matching address · ",
      ) + num(again) + (again ? "<br>" + t(
        "Sem detecção de E. coli no teste seguinte · ", "E. coli undetected in the next test · ",
      ) + num(clean) : ""));
      if (again) lines.push(t(
        "Endereços incompletos podem corresponder a pontos de coleta diferentes.",
        "Incomplete addresses can match different sampling sites.",
      ));
    }
    lines.push(t(
      "Cada amostra vale para um local e uma data. Os resultados podem demorar e não indicam se a água da sua casa é segura.",
      "Each sample represents one place and date. Results can be delayed and cannot establish whether your tap water is safe.",
    ));
    const open = $("#waterTests details")?.open && $("#waterTests details").dataset.city === String(a.id);
    return title + '<div id="waterTests"><p>' + summary + '</p><details class="projection" data-city="' +
      a.id + '"' + (open ? " open" : "") + '><summary>' + t("Ver detalhes", "View details") +
      '</summary><p class="explain">' + lines.join('</p><p class="explain">') + "<br>" +
      ext("https://dadosabertos.saude.gov.br/dataset/sisagua-vigilancia-parametros-basicos", t("Fonte: Sisagua", "Source: Sisagua")) +
      "</p></details></div>";
  }
  function waterLoss(a) {
    const title = '<h2 class="near">' + t("Perda de água", "Water loss") + "</h2>",
      book = yearBook("/water-loss-cities-br.json", "#waterLoss");
    if (!book) return title + '<p id="waterLoss">' + t("Carregando…", "Loading…") + "</p>";
    if (!book.rows[a.id])
      return title + '<p id="waterLoss">' + t(
        "Esta cidade não tem uma conta de perda completa em " + book.year + ". Isso não quer dizer que ela não perca água.",
        "This city has no complete loss figure for " + book.year + ". This does not mean that it loses no water.",
      ) + "</p>";
    const [stays, published, liters, enters, passes, untreated, doubt] = book.rows[a.id],
      whole = (value) => value.toLocaleString(locale()),
      percent = (value) =>
        value.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%",
      // Volumes come in 1,000 m³.
      million = (value) => {
        const shown = Number((value / 1000).toPrecision(value >= 100000 ? 3 : 2));
        return whole(shown) + t(shown < 2 ? " milhão de m³" : " milhões de m³", " million m³");
      },
      lost = Math.round(stays),
      nation = whole(book.liters),
      caution = untreated ? t(
        "A água produzida supera a tratada em " + million(untreated) + ". Essa diferença pode estar contada como perda.",
        "The water produced exceeds the water treated by " + million(untreated) + ". That difference may be counted as lost.",
      ) : "",
      // At half of the loss or more, the caution goes next to the percentage.
      heavy = untreated >= (enters * published) / 200,
      loss = doubt ? t("A perda publicada é", "The published loss is") : t("A perda é", "The loss is");
    const summary = doubt
      ? "<b>" + t("Dado em dúvida", "Figure in doubt") + "</b><br>" +
        (doubt === 1
          ? t(
              "A perda informada é de " + whole(liters) + " litros por dia em cada ligação, mais de três vezes a média do país, " + nation + ". Os volumes informados podem estar errados.",
              "The reported loss is " + whole(liters) + " liters a day per connection, more than three times the national average, " + nation + ". The reported volumes may be wrong.",
            )
          : doubt === 2
            ? t(
                "O consumo informado é menos de um terço da média por ligação do país. Os volumes informados podem estar errados.",
                "The reported use is less than a third of the national average per connection. The reported volumes may be wrong.",
              )
            : t(
                "O que cada empresa de água informou não bate com o total publicado para a cidade. Parte da água pode estar contada duas vezes, ou faltar na conta.",
                "What each water company reported does not match the total published for the city. Some of the water may be counted twice, or left out.",
              ))
      : "<b>" + t(
          "De cada 100 litros que ficam na cidade, " + (lost || "menos de 1") + (lost > 1 ? " se perdem" : " se perde"),
          (lost || "Less than 1") + " of every 100 liters that stay in the city " + (lost > 1 ? "are" : "is") + " lost",
        ) + "</b><br>" + t(
          "São " + whole(liters) + " litros perdidos por dia em cada ligação de água. A média do país é " + nation + ", e metade das cidades perde menos de " + whole(book.half[1]) + ".",
          "That is " + whole(liters) + " liters lost a day per water connection. The national average is " + nation + ", and half of the cities lose less than " + whole(book.half[1]) + ".",
        ) + (heavy && caution ? " " + caution : "");
    const lines = [
      t(
        "Dados de " + book.year + ", informados ao governo federal por quem opera a rede. Não é uma leitura ao vivo.",
        "Data for " + book.year + ", reported to the federal government by whoever runs the network. Not a live reading.",
      ),
      passes
        ? t(
            "Entram " + million(enters) + " por ano, e " + million(passes) + " seguem para outra cidade. " + loss + " de " + percent(published) + " do que entra, que é o índice federal, e de " + percent(stays) + " do que fica.",
            million(enters) + " enter each year, and " + million(passes) + " go on to another city. " + loss + " " + percent(published) + " of what enters, the federal indicator, and " + percent(stays) + " of what stays.",
          )
        : t(
            "Entram " + million(enters) + " por ano. No total publicado para a cidade, nada segue para outra. " + loss + " de " + percent(stays) + ".",
            million(enters) + " enter each year. The total published for the city shows none going on to another. " + loss + " " + percent(stays) + ".",
          ),
    ];
    if (caution && (doubt || !heavy)) lines.push(caution);
    if (!doubt) lines.push(t(
      "Metade das cidades perde menos de " + percent(book.half[0]) + " da água que fica nelas, sem contar as que têm dado em dúvida.",
      "Half of the cities lose less than " + percent(book.half[0]) + " of the water that stays in them, leaving out those with a figure in doubt.",
    ));
    lines.push(t(
      "Perda soma vazamentos e água usada sem registro, como em medidor antigo ou ligação irregular. Onde se mede pouco, o número pode errar para mais ou para menos.",
      "Loss adds leaks and water used but not recorded, as with old meters or irregular connections. Where little is measured, the figure can be too high or too low.",
    ));
    const before = $("#waterLoss details"),
      open = before?.open && before.dataset.city === String(a.id);
    return title + '<div id="waterLoss"><p>' + summary + '</p><details class="projection" data-city="' +
      a.id + '"' + (open ? " open" : "") + "><summary>" + t("Ver detalhes", "View details") +
      '</summary><p class="explain">' + lines.join('</p><p class="explain">') + "<br>" +
      ext("https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/saneamento/sinisa", t("Fonte: SINISA", "Source: SINISA")) +
      "</p></details></div>";
  }
  function outageShare(a) {
    return a.n > 0 && a.total >= a.n && Number.isFinite(a.total)
      ? a.n / a.total
      : null;
  }
  function outagePercent(a) {
    const share = outageShare(a);
    return share == null
      ? ""
      : (100 * share).toLocaleString(locale(), {
          maximumSignificantDigits: 3,
        }) + "%";
  }
  function outageSymbol(a) {
    const share = outageShare(a);
    if (share == null) return "";
    // The disk is a chart, in screen pixels. Its area equals the customer fraction.
    return (
      '<svg class="outage-share" aria-hidden="true" viewBox="0 0 40 40"><circle cx="20" cy="20" r="' +
      20 * Math.sqrt(share) +
      '"/></svg>'
    );
  }
  function incidentAt(a, [lat, lng, n, area]) {
    return {
      ...a,
      lat,
      lng,
      n,
      incident: true,
      location: area,
      municipalCount: a.n,
    };
  }
  const outageWarnCities = new Set([
    "3106200", "3301009", "3301702", "3303302", "3303401", "3303500", "3303906",
    "3304557", "3304904", "3503208", "3509502", "3518701", "3518800", "3525904",
    "3526902", "3538709", "3543402", "3547809", "3549904", "3550308", "3552205",
    "3555406", "4104808", "4106902", "4108304", "4113700", "4119905", "4205407",
    "4209102", "4305108", "4314100", "4314407", "4314902", "4315602",
  ]);
  let outageWarnState = "",
    outageWarnAttempt = 0,
    outageWarnFailedAt = 0,
    outageWarnMod = null;
  function loadOutageWarn() {
    if (outageWarnMod || outageWarnState === "pending") return;
    if (outageWarnState === "failed" && Date.now() - outageWarnFailedAt < 60000)
      return;
    outageWarnState = "pending";
    import(
      "/outage-warning.js" +
        (outageWarnAttempt ? "?retry=" + outageWarnAttempt : "")
    )
      .then(() => {
        outageWarnMod = window.geowatchOutageWarning({
          get,
          signal: stream.signal,
          t,
          locale,
          stamp,
          ext,
          onUpdate: (id) => {
            if (
              !us &&
              selected?.k === "city" &&
              selected.id &&
              (!id || String(selected.id) === id)
            )
              detail();
          },
        });
        outageWarnState = "ready";
        if (
          !us &&
          selected?.k === "city" &&
          selected.id &&
          outageWarnCities.has(String(selected.id))
        )
          detail();
      })
      .catch(() => {
        outageWarnState = "failed";
        outageWarnAttempt++;
        outageWarnFailedAt = Date.now();
        if (
          !us &&
          selected?.k === "city" &&
          selected.id &&
          outageWarnCities.has(String(selected.id))
        )
          detail();
      });
  }
  function outageWarn(a) {
    if (!outageWarnCities.has(String(a.id))) return "";
    if (!outageWarnMod) {
      if (outageWarnState === "failed" && Date.now() - outageWarnFailedAt < 60000)
        return (
          '<h2 class="near">' +
          t("Vento e quedas de energia", "Wind and power outages") +
          '</h2><p id="outageWarn">' +
          t("Previsão indisponível agora.", "Forecast unavailable right now.") +
          "</p>"
        );
      loadOutageWarn();
      return "";
    }
    const open =
      $("#outageWarn details")?.open &&
      $("#outageWarn details").dataset.city === String(a.id);
    return outageWarnMod.show(a, open);
  }
  function powerInfo(a) {
    if (a.incident)
      return (
        "<p>" +
        (a.location ? esc(nice(a.location)) + " · " : "") +
        t(
          "Ponto informado pela Copel.",
          "Incident location reported by Copel.",
        ) +
        "</p><p>" +
        t("Total no município", "Municipal total") +
        " · " +
        num(a.municipalCount) +
        "</p>"
      );
    const pct = outagePercent(a);
    let html = pct
      ? '<p class="comparison power">' +
        pct +
        t(
          " dos clientes da distribuidora no município",
          " of the utility’s customers in this municipality",
        ) +
        "</p>"
      : "";
    html +=
      '<p class="explain">' +
      (pct
        ? t(
            "O círculo mostra a proporção de clientes sem luz. O ícone marca a sede do município.",
            "The circle shows the share of customers without power. The icon marks the town center.",
          )
        : t(
            "O ícone indica o total municipal. A localização exata pode variar.",
            "The icon shows a municipal total. Individual outages may be elsewhere.",
          )) +
      "</p>";
    if (a.rural)
      html +=
        '<p class="explain">' +
        t("Fora dos alertas · zona rural", "Excluded from alerts · rural") +
        " · " +
        num(a.rural) +
        "</p>";
    if (a.districts?.length)
      html +=
        '<h2 class="near">' +
        t("Bairros mais afetados", "Most affected neighborhoods") +
        "</h2>" +
        a.districts
          .map(
            ([n, count]) =>
              '<p class="line">' +
              esc(nice(n)) +
              "<b>" +
              num(count) +
              "</b></p>",
          )
          .join("");
    if (a.incidents?.length)
      html +=
        "<p>" +
        t(
          "Raios menores indicam ocorrências localizadas pela Copel.",
          "Smaller bolts mark incidents located by Copel.",
        ) +
        "</p>";
    return html;
  }
  function geography(z, extent) {
    $("#hydroCredit")?.remove();
    clearTimeout(gaugeDelay);
    if (us || z < 8 || !enabled.has("river")) return;
    const center = map.getCenter();
    const gauges = items
      .filter(
        (a) =>
          a.k === "river" &&
          (extent.contains([a.lat, a.lng]) ||
            map.distance([a.lat, a.lng], center) < 9000 ||
            selected?.uid === a.uid),
      )
      .sort(
        (a, b) =>
          b.rank - a.rank ||
          map.distance([a.lat, a.lng], center) -
            map.distance([b.lat, b.lng], center),
      );
    if (!gauges.length) return;
    needGeo("reaches");
    needGeo("channels");
    const requests = gauges
      .slice(0, 6)
      .filter((a) => !reportData[a.q] && !reportPending.has(a.q));
    if (requests.length)
      gaugeDelay = setTimeout(() => requests.forEach(loadReport), 340);
    for (const a of gauges) {
      const match = matchRiver(a);
      if (!match) continue;
      if (
        mode === "sat" &&
        match === geometry.channels?.[a.q] &&
        !$("#hydroCredit")
      )
        $("#credit").insertAdjacentHTML(
          "beforeend",
          '<a id="hydroCredit" target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright"> © OpenStreetMap contributors</a>',
        );
      const path = decodeLine(match[3]),
        width = Math.min(13, Math.max(4, (z - 8) * 1.8));
      const line = (opts) =>
        L.polyline(path, {
          renderer: ink,
          interactive: false,
          smoothFactor: 0.5,
          ...opts,
        }).addTo(markers);
      line({ weight: width + 5, color: "#042956", opacity: 0.68 });
      line({
        weight: width + 2,
        color: a.rank >= 2 ? "#007e99" : "#00868b",
        opacity: 0.98,
        className: "water-edge",
      });
      line({ weight: width * 0.6, color: "#3ed4d6", opacity: 0.95 });
      line({
        weight: width * 0.36,
        dashArray: "13 21",
        color: "#ffffff",
        className: "ripples",
      });
    }
  }

  const chartPlaces = [
    ["Manaus", -3.1, -60],
    ["Belém", -1.46, -48.5],
    ["Fortaleza", -3.73, -38.5],
    ["Recife", -8.05, -34.9],
    ["Salvador", -12.98, -38.5],
    ["Brasília", -15.78, -47.93],
    ["São Paulo", -23.55, -46.63],
    ["Rio de Janeiro", -22.9, -43.17],
    ["Porto Alegre", -30, -51.23],
    ["Cuiabá", -15.6, -56.1],
    ["Belo Horizonte", -19.92, -43.95],
    ["Curitiba", -25.42, -49.27],
    ["Rio Branco", -9.97, -67.8],
    ["Boa Vista", 2.82, -60.68],
    ["Goiânia", -16.68, -49.25],
    ["Palmas", -10.18, -48.33],
  ];
  // Pick a real record for each distinct icon before ordinary decluttering.
  function reserveIcons(
    candidates,
    selected,
    artFor,
    project,
    size,
    spec,
    gap,
    us,
    zoom = 0,
  ) {
    const groups = new Map(),
      placed = new Map(),
      occupied = [];
    for (const a of candidates) {
      const k = artFor(a);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(a);
    }
    const allowed = (x, y, r) =>
      x >= r * 0.55 &&
      x <= size.x - r * 0.55 &&
      y >= r * 0.78 &&
      y <= size.y - 30 - r * 0.38 &&
      !(x > size.x - 162 - r / 2 && y < 75 + r * 0.65) &&
      !(x > size.x - 70 - r / 2 && y > size.y - 230 - r * 0.42) &&
      !(us && x > size.x - 162 - r / 2 && y > size.y - 91 - r * 0.4) &&
      !(x < 120 + r / 2 && y > size.y - 55 - r * 0.4);
    const open = (p, d) =>
      occupied.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= d + q.extra);
    // At regional and local zooms, anchor flames before reserving other artwork.
    // Keep overview ranking and the order of the highlights list unchanged.
    const fireFirst = zoom >= 6;
    const priority = [...groups.values()].sort(
      (a, b) =>
        (fireFirst && Number(b[0].k === "fire") - Number(a[0].k === "fire")) ||
        Number(b.includes(selected)) - Number(a.includes(selected)) ||
        a.length - b.length,
    );
    for (const group of priority) {
      const sel = group.includes(selected),
        dim = sel ? spec + 24 : spec;
      const list = sel ? [selected] : group;
      const reading =
        sel && zoom >= 8 && ["river", "power"].includes(selected.k);
      const fits = (p, d) =>
        open(p, d + (sel ? 12 : 0)) &&
        (!reading ||
          occupied.every(
            (q) =>
              Math.abs(q.x - p.x) > (selected.k === "power" ? 85 : 128) ||
              q.y < p.y ||
              q.y > p.y + spec + 34,
          ));
      let target;
      for (const d of [gap, spec + 4]) {
        const a = list.find((a) => {
          const p = project(a);
          return allowed(p.x, p.y, dim) && fits(p, d);
        });
        if (a) {
          target = { a, ...project(a) };
          break;
        }
      }
      if (!target) {
        // A shared position or an edge under the controls. Keep the true anchor and offset just the artwork.
        const a = list[0],
          p = project(a);
        let best = Infinity;
        for (const stride of [spec + 4, spec * 0.88, spec * 0.6]) {
          for (let y = Math.ceil(dim * 0.78); y < size.y; y += 8)
            for (let x = Math.ceil(dim * 0.55); x < size.x; x += 8) {
              const dist = (x - p.x) ** 2 + (y - p.y) ** 2;
              if (dist < best && allowed(x, y, dim) && fits({ x, y }, stride)) {
                best = dist;
                target = { a, x, y };
              }
            }
          if (target) break;
        }
      }
      if (!target && fireFirst && group[0].k !== "fire") {
        // In a saturated view, use the nearest secondary flame's space before
        // dropping the only icon of another type. Keep the primary flame anchored.
        const origin = project(list[0]);
        let best = Infinity,
          free;
        for (const q of occupied) {
          if (!q.secondary || !allowed(q.x, q.y, dim)) continue;
          const dist = (q.x - origin.x) ** 2 + (q.y - origin.y) ** 2;
          if (dist < best) {
            best = dist;
            free = q;
          }
        }
        if (free) {
          placed.delete(free.a);
          occupied.splice(occupied.indexOf(free), 1);
          target = { a: list[0], x: free.x, y: free.y };
        }
      }
      if (!target) continue;
      placed.set(target.a, target);
      occupied.push({ ...target, extra: sel ? 14 : 0 });
      if (fireFirst && target.a.k === "fire") {
        for (const a of group) {
          if (a === target.a) continue;
          const p = project(a);
          if (!allowed(p.x, p.y, spec) || !open(p, gap)) continue;
          const pin = { a, x: p.x, y: p.y, secondary: true };
          placed.set(a, pin);
          occupied.push({ ...pin, extra: 0 });
        }
      }
      if (sel && ["river", "power"].includes(target.a.k))
        for (const dx of [-50, 0, 50])
          occupied.push({ x: target.x + dx, y: target.y + 32, extra: 1 });
    }
    return placed;
  }
  function tornadoArea(a, view) {
    // County lists locate a watch icon. They do not describe the path of a storm.
    if (
      !a ||
      a.k !== "tornado" ||
      a.counties ||
      !/^Tornado (Warning|Emergency)$/i.test(a.event)
    )
      return;
    const polygons = [];
    a.paths.forEach((ring, i) => {
      if (!view || view.intersects(ringBounds(ring)))
        polygons.push([ring, ...(a.holes?.[i] || [])]);
    });
    if (!polygons.length) return;
    L.polygon(polygons, {
      color: "#ff414b",
      weight: 2.8,
      fillOpacity: 0.17,
      interactive: false,
    }).addTo(markers);
  }

  function alertMarkers(visible, selected, extent, z) {
    if (z <= 6) {
      tornadoArea(selected);
      return [];
    }
    const represented = new Set(visible.map((a) => a.k));
    const fallbacks = [];
    const view = us ? extent.pad(0.25) : null;
    for (const a of items) {
      if (!a.paths || !shown(a)) continue;
      if (us) tornadoArea(a, view);
      if (represented.has(a.k)) continue;
      a.pathBounds ??= a.paths.map(ringBounds);
      const anchor = areaAnchor(a, extent);
      if (!anchor) continue;
      fallbacks.push({ ...a, lat: anchor.lat, lng: anchor.lng, areaSource: a });
      represented.add(a.k);
    }
    return fallbacks;
  }
  function areaAnchor(a, extent) {
    // An alert may cover the viewport even when its label is outside.
    const center = extent.getCenter();
    const matching = a.paths.filter((ring, i) =>
      extent.intersects(a.pathBounds[i]),
    );
    if (!matching.length) return;
    if (inAlert(a, center.lat, center.lng)) return center;
    const bounds = L.bounds([0, 0], map.getSize());
    for (const path of matching) {
      const clipped = L.PolyUtil.clipPolygon(
        path.map((p) => map.latLngToContainerPoint(p)),
        bounds,
      );
      if (clipped.length < 3) continue;
      const mid = L.bounds(clipped).getCenter(),
        pos = map.containerPointToLatLng(mid);
      if (inAlert(a, pos.lat, pos.lng)) return pos;
      if (!a.holes) return map.containerPointToLatLng(clipped[0]);
      for (const pt of clipped) {
        const candidate = map.containerPointToLatLng(pt);
        if (inAlert(a, candidate.lat, candidate.lng)) return candidate;
      }
    }
  }

  function draw() {
    markers.clearLayers();
    let z = map.getZoom(),
      size = map.getSize(),
      used = [],
      dots = [],
      small = mobile(),
      spec = small ? 39 : 48,
      gap =
        z > 7 ? 52 : Math.max(small ? 59 : 74, Math.min(110, size.y * 0.122));
    const extent = map.getBounds();
    const south = extent.getSouth(),
      north = extent.getNorth(),
      west = extent.getWest(),
      east = extent.getEast();
    const inView = (lat, lng) =>
      lat >= south && lat <= north && lng >= west && lng <= east;
    const point = (lat, lng) => map.latLngToContainerPoint([lat, lng]);
    const inside = (p) =>
      p.x > 1 && p.y > 1 && p.x < size.x - 1 && p.y < size.y - 1;
    const marker = (lat, lng, html, cl, s = 0, interactive = false) =>
      L.marker([lat, lng], {
        icon: L.divIcon({ className: cl, iconSize: [s, s], html }),
        interactive,
        keyboard: interactive,
        riseOnHover: true,
      }).addTo(markers);
    const dot = (a, p, exact = false) => {
      if (
        (us && p.x > size.x - 162 && p.y > size.y - 93) ||
        (p.x > size.x - 55 && p.y > size.y - 230) ||
        p.y > size.y - 18 ||
        (p.x > size.x - 155 && p.y < 75) ||
        used.some((v) => v.distanceTo(p) < spec * 1.04) ||
        dots.some((v) => v.distanceTo(p) < (z > 7 ? 15 : small ? 31 : 43))
      )
        return;
      dots.push(p);
      const mini =
        exact && z >= 9 && dots.slice(0, -1).every((v) => v.distanceTo(p) > 30);
      let m = marker(
        a.lat,
        a.lng,
        mini ? sculpture(a.k, Math.floor(Math.abs(a.lng * 912) % 1400)) : "",
        (mini ? "scene mini " : "dot ") + a.k,
        mini ? 32 : z > 7 ? 11 : 8,
        true,
      );
      m.getElement()?.setAttribute("aria-label", a.name + " · " + summary(a));
      m.on("click", () =>
        pick(
          a.areaSource || a,
          !!a.areaSource ||
            z <
              ({ river: 12, power: 10, fire: 10, alert: 8, tornado: 8 }[a.k] ||
                8),
        ),
      ).bindTooltip(esc(a.name + " · " + (exact ? a.sat : summary(a))));
    };
    if (plantMode) drawPlants(extent, size, used, dots, z);
    else if (gridMode) drawGrid(extent, z);
    else if (!heatMode) {
      let visible = items.filter((a) => shown(a) && inView(a.lat, a.lng));
      geography(z, extent);
      const fallbacks = alertMarkers(visible, selected, extent, z);
      if (us && enabled.has("fire")) fireAreas(extent, z);
      // A hotspot may be in view even with its municipality's latest detection outside.
      if (!us && z > 7 && enabled.has("fire")) {
        for (const a of items) {
          if (a.k !== "fire" || !a.points) continue;
          for (const [lat, lng, time, sat] of a.points) {
            if (
              !inView(lat, lng) ||
              (lat === a.lat && lng === a.lng && time === a.t)
            )
              continue;
            fallbacks.push({ ...a, lat, lng, t: time, sat, single: true });
          }
        }
      }
      if (
        !us &&
        z >= 9 &&
        enabled.has("power") &&
        !visible.some((a) => a.k === "power")
      ) {
        for (const a of items) {
          if (a.k !== "power" || !shown(a) || late(a.key)) continue;
          const record = a.incidents?.find(([lat, lng]) => inView(lat, lng));
          if (!record) continue;
          fallbacks.push(incidentAt(a, record));
          break;
        }
      }
      visible.push(...fallbacks);
      if (selected && inView(selected.lat, selected.lng))
        visible = [
          selected,
          ...visible.filter(
            (a) =>
              a.uid !== selected.uid ||
              (a.k === "fire" &&
                (a.lat !== selected.lat || a.lng !== selected.lng)),
          ),
        ];
      // Only gauges with a positive last-hour total get a rain icon.
      visible = visible.filter(
        (a) => a.k !== "quake" &&
          (a.k !== "rain" || (a.h1 > 0 && !late("rain"))),
      );
      const layout = reserveIcons(
        visible,
        selected,
        artFor,
        (a) => point(a.lat, a.lng),
        size,
        spec,
        gap,
        us,
        z,
      );
      let rest = [];
      for (let a of [
        ...layout.keys(),
        ...visible.filter((x) => !layout.has(x)),
      ]) {
        const pin = layout.get(a),
          actual = point(a.lat, a.lng);
        let p = pin ? L.point(pin.x, pin.y) : actual,
          sel = a === selected;
        if (
          !pin &&
          (!inside(p) ||
            (us && p.x > size.x - 162 && p.y > size.y - 93) ||
            p.x < spec * 0.45 ||
            p.x > size.x - spec * 0.45 ||
            p.y < spec * 0.7 ||
            p.y > size.y - 38 ||
            (p.x > size.x - 75 && p.y > size.y - 235) ||
            (p.x > size.x - 161 && p.y < 86) ||
            (p.x < 120 && p.y > size.y - 52))
        )
          continue;
        if (
          !pin &&
          ((!us && z < 6 && a.k === "fire" && a.n < 14) ||
            used.some((v) => v.distanceTo(p) < gap) ||
            (z < 6 && a.score < 7 && a.k !== "river"))
        ) {
          rest.push(a);
          continue;
        }
        if (
          !pin &&
          a.k === "river" &&
          !a.rank &&
          z < 6 &&
          used.some((v) => v.distanceTo(p) < gap * 1.05)
        ) {
          rest.push(a);
          continue;
        }
        const anchor = map.containerPointToLatLng(p);
        if (pin && p.distanceTo(actual) > 3) {
          const ends = [[a.lat, a.lng], anchor];
          for (const [color, weight] of [
            ["#15202b", 3],
            ["#fff", 1.45],
          ])
            L.polyline(ends, {
              interactive: false,
              color,
              weight,
              opacity: 0.93,
            }).addTo(markers);
          L.circleMarker(ends[0], {
            interactive: false,
            color: "#fff",
            weight: 1.5,
            fillColor: "#102f49",
            fillOpacity: 1,
            radius: 3,
          }).addTo(markers);
        }
        used.push(p);
        if (sel && z >= 8 && ["power", "river"].includes(a.k))
          used.push(p.add([0, 31]));
        const phase = Math.floor(Math.abs(a.lat * 9767) % 1500);
        const art = artFor(a),
          smallFire = a.single && !sel && a.k === "fire" && pin?.secondary,
          dim = a.k === "city" ? 30 : sel ? spec + 24 : smallFire ? 32 : spec;
        const reading = a.k === "river" ? reportData[a.q]?.rows : null;
        const aggregate = a.k === "power" && !a.incident;
        const chart =
          aggregate && z >= 8 && !late(a.key) ? outageSymbol(a) : "";
        const mappedAt = a.perimeter?.t ?? a.perimeter?.edited;
        const stat =
          sel && a.k === "fire" && a.perimeter?.rings.length && mappedAt < a.t
            ? (a.perimeter.t ? t("Perímetro", "Outline") : t("Editado", "Edited")) +
              " · " + new Date(mappedAt).toLocaleDateString(locale(), {
                month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
              })
            : sel && z >= 8 && !late(a.key)
            ? us && a.k === "river"
              ? num(a.stage) + " ft"
              : reading && matchRiver(a) && reading.avg7 != null
                ? diffLabel(reading) +
                  t(" vs. média de 7 dias", " vs. 7-day avg.")
                : a.k === "power"
                  ? (aggregate
                      ? (us
                          ? t("Condado", "County")
                          : t("Município", "Municipality")) + " · "
                      : "") +
                    (outagePercent(a) || num(a.n) + t(" sem luz", " out"))
                  : ""
            : "";
        const caption = stat
          ? '<span class="map-value">' + esc(stat) + "</span>"
          : "";
        let m = marker(
          anchor.lat,
          anchor.lng,
          a.k === "city"
            ? icon("pin", 18)
            : chart + sculpture(art, phase) + caption,
          (a.k === "city" ? "orb " : smallFire ? "scene mini " : "scene ") +
            a.k +
            (chart ? " measured" : aggregate && z >= 8 ? " aggregate" : "") +
            (sel ? " selected" : ""),
          dim,
          true,
        );
        const label =
          a.name +
          " · " +
          summary(a) +
          (aggregate
            ? " · " +
              (us
                ? t("Total do condado", "County total")
                : t("Total municipal", "Municipal total")) +
              (chart ? " · " + outagePercent(a) : "")
            : "");
        m.bindTooltip(esc(label), {
          direction: "top",
          offset: [0, -dim * 0.7],
        }).on("click", () =>
          pick(
            a.areaSource || a,
            !!a.areaSource ||
              z <
                ({ river: 12, power: 10, fire: 10, alert: 8, tornado: 8 }[
                  a.k
                ] || 8),
          ),
        );
        m.getElement()?.setAttribute("aria-label", label);
      }
      if (z >= 6)
        for (const a of rest)
          if (a.k === "fire") dot(a, point(a.lat, a.lng), !!a.single);
      if (z >= 9 && enabled.has("power"))
        for (const a of items)
          if (a.incidents && !late(a.key))
            for (const [lat, lng, n, area] of a.incidents) {
              if (!inView(lat, lng)) continue;
              let p = point(lat, lng);
              if (
                !inside(p) ||
                used.some((v) => v.distanceTo(p) < 40) ||
                dots.some((v) => v.distanceTo(p) < 23)
              )
                continue;
              dots.push(p);
              const info =
                (area ? nice(area) + " · " : "") + summary({ ...a, n });
              const m = marker(
                lat,
                lng,
                sculpture("power"),
                "scene power mini",
                31,
                true,
              );
              m.getElement()?.setAttribute("aria-label", info);
              m.bindTooltip(esc(info)).on("click", () =>
                pick(incidentAt(a, [lat, lng, n, area]), false),
              );
            }
      for (const a of rest)
        if (a.k !== "rain" && (z < 6 || a.k !== "fire")) dot(a, point(a.lat, a.lng));
    }
    paintQuakes(size);
    const shares = loss?.place(used, dots, spec) || [];
    if (labels && mode === "sat") {
      const waveLabels = us && waves ? waves.labels() : [];
      let placed = [];
      const label = (txt, lat, lng, country = false) => {
        let p = point(lat, lng);
        if (!inside(p) || p.y > size.y - 32 || (p.y > size.y - 68 && p.x < 126))
          return;
        let w = txt.length * (country ? 5.4 : 3.9) + 6,
          h = 11;
        if (
          (us && p.x > size.x - w - 162 && p.y > size.y - 93) ||
          p.x < w ||
          p.x > size.x - w ||
          p.y < h ||
          p.y > size.y - h ||
          (p.x > size.x - w - 64 && p.y > size.y - 245) ||
          (p.x > size.x - w - 165 && p.y < 80)
        )
          return;
        for (let dy of country ? [0] : [0, 38, -46, 65, -68]) {
          let y = p.y + dy;
          if (
            y < h ||
            y > size.y - h ||
            shares.some((v) => Math.abs(v.x - p.x) < w + 35 && Math.abs(v.y - y) < 26) ||
            waveLabels.some((v) => Math.abs(v.x - p.x) < w + 23 && Math.abs(v.y + 7 - y) < 28) ||
            dots.some((v) => Math.abs(v.x - p.x) < w && Math.abs(v.y - y) < 11)
          )
            continue;
          if (
            used.some(
              (v) =>
                Math.abs(v.x - p.x) < w + spec * 0.68 &&
                y > v.y - spec - 14 &&
                y < v.y + spec * 0.42 + 10,
            ) ||
            placed.some(
              (v) => Math.abs(v.x - p.x) < w + v.w + (gridMode && us ? 34 : 0) &&
                Math.abs(v.y - y) < (gridMode && us ? 52 : 22),
            )
          )
            continue;
          placed.push({ x: p.x, y, w });
          marker(
            map.containerPointToLatLng([p.x, y]).lat,
            lng,
            "<span>" + esc(txt) + "</span>",
            country ? "country" : "town",
          );
          break;
        }
      };
      let places = us
        ? z >= 8
          ? cities
          : cities.filter((c) => c[3])
        : z < 6
          ? chartPlaces
          : Object.values(cities).filter((c) => c[3] || z >= 8);
      if (z < 6 && us)
        label(t("ESTADOS UNIDOS", "UNITED STATES"), 40, -103, true);
      if (z < 6 && !us)
        [
          [t("BRASIL", "BRAZIL"), -11.3, -52.8],
          [t("BOLÍVIA", "BOLIVIA"), -16.6, -65],
          [t("PERU", "PERU"), -9.4, -76],
          [t("ARGENTINA", "ARGENTINA"), -31.5, -63],
          [t("COLÔMBIA", "COLOMBIA"), 3.5, -73.7],
          [t("PARAGUAI", "PARAGUAY"), -23.5, -59.2],
          [t("URUGUAI", "URUGUAY"), -32.6, -56],
        ]
          // The heat view writes the degrees of Brazil there.
          .slice(heatMode ? 1 : 0)
          .forEach((a) => label(...a, true));
      if (!heatMode)
        for (const a of places) if (inView(a[1], a[2])) label(a[0], a[1], a[2]);
    }
    let km =
      map.distance(
        map.containerPointToLatLng([0, size.y / 2]),
        map.containerPointToLatLng([96, size.y / 2]),
      ) / 1000;
    let step =
      [1000, 500, 300, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05].find(
        (n) => n <= km,
      ) || 0.025;
    $("#scale").innerHTML =
      (step >= 1 ? step + " km" : Math.round(step * 1000) + " m") +
      '<i style="width:' +
      (96 * step) / km +
      'px"></i>';
  }
  map.on("moveend", draw);
  const ext = (url, txt) =>
    '<a target="_blank" rel="noopener noreferrer" href="' +
    esc(url) +
    '">' +
    esc(txt) +
    "</a>";
  // Published text with its web addresses as links. The address stays visible,
  // so a shortened one still looks shortened.
  const linked = (text) =>
    text
      .split(/(https?:\/\/[^\s<>"“”‘’«»…]*[^\s<>"“”‘’«»…'.,;:!?)\]])/i)
      .map((part, i) => (i % 2 ? ext(part, part) : esc(part)))
      .join("");
  const massUrl = "https://massoutage.com/";
  const gaPower = "https://outagemap.georgiapower.com/";
  const emc = "https://georgiaemc.com/page/outages";
  const gaLinks = () =>
    ext(gaPower, "Georgia Power") + " · " + ext(emc, "Georgia EMC");
  function georgiaReport() {
    const r = data.power?.companies?.find(([name]) =>
      /^Georgia Power( Co(mpan(y)?)?\.?)?( \(Southern Co\))?$/i.test(name),
    );
    return r
      ? "<p>" +
          ext(gaPower, "Georgia Power") +
          " · " +
          num(r[1]) +
          t(
            " sem luz em toda a área da empresa",
            " out across the service area",
          ) +
          "<br><small>" +
          ext(pomUrl, "Power Out Map") +
          " · " +
          stamp(r[2]) +
          "</small></p>"
      : "";
  }
  const pomUrl = "https://poweroutmap.com/";
  const dmeUrl = "https://empowerprogram.hhs.gov/";
  const powerCredit = () =>
    ext(pomUrl, "Power Out Map") + " · " + ext(massUrl, "MassOutage");
  function usPowerInfo(a) {
    const other = a.source === "pom" && a.providers.length;
    const pct = outagePercent(a);
    return (
      (pct
        ? '<p class="comparison power">' +
          pct +
          t(" de ", " of ") +
          num(a.total) +
          t(
            " clientes monitorados no condado",
            " tracked customers in the county",
          ) +
          "</p>"
        : "") +
      medicalNote(a) +
      "<p>" +
      t("Estimativa parcial do condado.", "Partial county estimate.") +
      " " +
      (a.source === "pom"
        ? ext(pomUrl, "Power Out Map")
        : ext(massUrl, "MassOutage")) +
      "</p>" +
      (other
        ? "<small>" +
          ext(massUrl, "MassOutage") +
          " · " +
          stamp(a.otherTime) +
          "<br>" +
          t(
            "Relatos independentes. Não some os totais.",
            "Independent reports. Do not add these to the estimate.",
          ) +
          "</small>"
        : "") +
      a.providers
        .map(
          ([, name, n]) =>
            '<p class="line">' + esc(name) + "<b>" + num(n) + "</b></p>",
        )
        .join("") +
      (a.county.startsWith("GA")
        ? "<p>" + gaLinks() + "</p>" + georgiaReport()
        : "") +
      "<small>" +
      t(
        "O ícone representa o condado. A localização exata da interrupção é desconhecida.",
        "The icon represents the county. Exact outage locations are unknown.",
      ) +
      "</small>" +
      (data.power?.delayed
        ? "<p>" +
          esc(
            data.power.notice || t("Dados em atraso.", "Delayed reporting."),
          ) +
          "</p>"
        : "")
    );
  }
  // A count for the whole county would mislead beside a small outage.
  const DME_SHARE = 0.05,
    DME_OUT = 100;
  function medicalNote(a) {
    if (!(outageShare(a) >= DME_SHARE && a.n >= DME_OUT)) return "";
    needGeo("us-dme");
    const n = geometry["us-dme"]?.rows[a.id];
    if (!n) return "";
    return (
      '<div class="medical"><p><b>' +
      // HHS shows any count from 1 to 10 as 11, which can inflate small totals.
      (n < 100 ? t("Até ", "Up to ") : "") +
      num(n) +
      "</b>" +
      t(
        " moradores do condado têm registro de equipamento médico elétrico no Medicare. Não se sabe quantos estão sem luz.",
        " county residents have Medicare claims for powered medical equipment. How many lost power is unknown.",
      ) +
      "</p><small>" +
      ext(dmeUrl, "HHS emPOWER") +
      " · " +
      new Date(geometry["us-dme"].at + "T12:00:00Z").toLocaleDateString(
        locale(),
        { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" },
      ) +
      "</small></div>"
    );
  }
  // Zone outlines locate the icon and answer whether a place is covered. The map does not shade them.
  function mapZones(feed) {
    const db = geometry.uszones?.zones;
    if (!db) return;
    for (const a of feed.rows) {
      if (!a.zones || a.paths) continue;
      const paths = [],
        holes = [];
      for (const code of a.zones) {
        if (!db[code]) {
          feed.partial = true;
          continue;
        }
        for (const [outer, ...inner] of db[code]) {
          paths.push(decodeLine(outer, 1000));
          holes.push(inner.map((s) => decodeLine(s, 1000)));
        }
      }
      if (!paths.length) continue;
      a.paths = paths;
      a.holes = holes;
      const ring = paths.reduce((a, b) => (a.length > b.length ? a : b));
      const p = L.latLngBounds(ring).getCenter();
      const point = inAlert(a, p.lat, p.lng)
        ? p
        : insideZone(ring, holes[paths.indexOf(ring)], p.lat);
      if (point) {
        a.lat = point.lat;
        a.lng = point.lng;
      }
    }
  }
  // For a concave zone or an enclave, pick the widest interior span near
  // the center. Scan between vertex latitudes so no edge lies on the scan.
  function insideZone(outer, holes, center) {
    const rings = [outer, ...holes];
    const ys = [...new Set(rings.flat().map(([y]) => y))].sort((a, b) => a - b);
    const scans = ys.slice(1).map((y, i) => (ys[i] + y) / 2);
    scans.sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
    for (const lat of scans) {
      const xs = [];
      for (const ring of rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [y, x] = ring[i], [v, u] = ring[j];
          if (y > lat !== v > lat) xs.push(x + ((u - x) * (lat - y)) / (v - y));
        }
      }
      xs.sort((a, b) => a - b);
      let width = 0, lng;
      for (let i = 1; i < xs.length; i += 2) {
        if (xs[i] - xs[i - 1] > width) {
          width = xs[i] - xs[i - 1];
          lng = (xs[i] + xs[i - 1]) / 2;
        }
      }
      if (width && inAlert({ paths: [outer], holes: [holes] }, lat, lng))
        return { lat, lng };
    }
  }
  // The outlines load after the feed so they cannot hold back a tornado warning.
  async function loadZones(feed) {
    if (geometry.uszones || !feed?.rows?.some((a) => a.zones)) return false;
    try {
      geometry.uszones = await get("/uszones.json");
      mapZones(feed);
    } catch {
      feed.partial = true;
    }
    return true;
  }
  async function usAlerts(feed) {
    mapZones(feed);
    const missing = feed.rows.filter((a) => a.counties);
    if (!missing.length) return feed;
    try {
      const countyDB = (geometry.uscounties ??= await get("/uscounties.json"));
      for (const a of missing) {
        const paths = [];
        for (const code of a.counties) {
          if (!countyDB[code]) {
            feed.partial = true;
            continue;
          }
          for (const s of countyDB[code]) paths.push(decodeLine(s, 10000));
        }
        if (!paths.length) continue;
        a.paths = paths;
        const ring = paths.reduce((a, b) => (a.length > b.length ? a : b));
        const p = L.latLngBounds(ring).getCenter();
        a.lat = p.lat;
        a.lng = p.lng;
      }
    } catch {
      feed.partial = true;
    }
    return feed;
  }
  function noticeInfo(a) {
    const note = a.counties
      ? t(
          "O ícone representa os condados citados no aviso. A posição de um tornado é desconhecida.",
          "The icon represents the counties named in the notice. It does not locate a tornado.",
        )
      : a.zones
        ? t(
            "O ícone representa as zonas de previsão citadas no aviso. As condições variam dentro delas.",
            "The icon represents the forecast zones named in the warning. Conditions vary within them.",
          )
      : a.k === "tornado"
        ? t(
            "Área do aviso do NWS. A trajetória não é determinada pelo marcador.",
            "NWS alert area. The marker does not track a tornado’s path.",
          )
        : a.kept
          ? t(
              "Este aviso saiu do feed oficial antes do fim da validade, sem cancelamento que o Geowatch tenha visto. Ele pode ter mudado. Confirme com a Defesa Civil (199).",
              "This alert left the official feed before it expired, with no cancellation seen by Geowatch. It may have changed. Confirm with civil defense (199).",
            )
          : "";
    return (
      (note ? "<p>" + note + "</p>" : "") +
      "<p>" +
      esc(a.text) +
      "</p>" +
      (a.instruction
        ? '<p class="instruction">' + linked(a.instruction) + "</p>"
        : "") +
      "<b>" +
      t("Válido até ", "Valid until ") +
      stamp(a.end) +
      "</b><p>" +
      esc(a.source) +
      "</p>"
    );
  }
  const magnitude = (a) => "M " + a.mag.toFixed(1).replace(".", t(",", "."));
  const quakeRadius = (a) =>
    (mobile() ? 19.5 : 24) *
    Math.max(0.36, Math.min(1, 0.36 + (a.mag - 2.5) * 0.16));
  const placeOf = ({ k, lat, lng }) => [
    lat,
    k === "quake"
      ? lng + 360 * Math.round((map.getCenter().lng - lng) / 360)
      : lng,
  ];
  const quakePoint = (a) => map.latLngToContainerPoint(placeOf(a));
  let quakeMarks = [],
    quakeLayer,
    quakeView,
    quakeMove;
  function paintQuakes(size) {
    $("#map").style.cursor = "";
    quakeMarks = items
      .filter((a) => {
        if (plantMode || gridMode || heatMode || a.k !== "quake" || !shown(a))
          return false;
        const { x, y } = quakePoint(a);
        return x > -30 && y > -30 && x < size.x + 30 && y < size.y + 30;
      })
      .sort((a, b) => (a === selected) - (b === selected) || a.mag - b.mag);
    if (!quakeLayer) {
      if (!quakeMarks.length) return;
      map.createPane("quakes");
      quakeLayer = L.DomUtil.create(
        "canvas",
        "leaflet-zoom-animated",
        map.getPane("quakes"),
      );
    }
    quakeLayer.hidden = !quakeMarks.length;
    quakeView = { center: map.getCenter(), zoom: map.getZoom(), size };
    const scale = window.devicePixelRatio || 1,
      ctx = quakeLayer.getContext("2d"),
      circle = ({ x, y }, radius, color, width) => {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, 2 * Math.PI);
        ctx.lineWidth = width;
        ctx.strokeStyle = ctx.fillStyle = color;
        if (width) ctx.stroke();
        else ctx.fill();
      };
    quakeLayer.width = size.x * scale;
    quakeLayer.height = size.y * scale;
    quakeLayer.style.width = size.x + "px";
    quakeLayer.style.height = size.y + "px";
    L.DomUtil.setPosition(quakeLayer, map.containerPointToLayerPoint([0, 0]));
    ctx.scale(scale, scale);
    for (const a of quakeMarks) {
      const p = quakePoint(a),
        r = quakeRadius(a),
        line = a.sig ? 3.6 : 1.8,
        edge = r - line / 2 - 0.8;
      circle(p, r, "#b85c2640");
      circle(p, edge, "#fff", line + 1.6);
      circle(p, edge, "#a3491a", line);
      circle(p, Math.max(2, r * 0.22), "#a3491a");
      if (a !== selected) continue;
      circle(p, mobile() ? 24 : 30, "#15202b", 4.4);
      circle(p, mobile() ? 24 : 30, "#fff", 2.2);
    }
  }
  const quakeAt = (p) =>
    quakeMarks
      .filter(
        (a) => quakePoint(a).distanceTo(p) <= Math.max(quakeRadius(a), 10),
      )
      .sort((a, b) => b.mag - a.mag)[0];
  map.on("click", (e) => pick(quakeAt(e.containerPoint), map.getZoom() < 8));
  $("#map").onmousemove = (e) => {
    cancelAnimationFrame(quakeMove);
    quakeMove = requestAnimationFrame(() => {
      const over =
        !e.buttons &&
        !e.target.closest(".leaflet-marker-icon") &&
        quakeAt(map.mouseEventToContainerPoint(e));
      $("#map").style.cursor = over ? "pointer" : "";
    });
  };
  $("#map").onmouseleave = () => {
    cancelAnimationFrame(quakeMove);
    $("#map").style.cursor = "";
  };
  map.on("zoom", () => {
    if (!quakeLayer) return;
    const scale = map.getZoomScale(map.getZoom(), quakeView.zoom);
    L.DomUtil.setTransform(
      quakeLayer,
      map
        .latLngToLayerPoint(quakeView.center)
        .subtract(quakeView.size.multiplyBy(scale / 2)),
      scale,
    );
  });
  function quakeInfo(a) {
    return (
      [
        [
          "Magnitude",
          esc(magnitude(a).slice(2) + (a.magType ? " " + a.magType : "")),
        ],
        [
          t("Profundidade", "Depth"),
          a.depth != null && num(Math.round(a.depth * 10) / 10 || 0) + " km",
        ],
        [t("Horário", "Time"), stamp(a.t)],
        [
          t("Situação", "Status"),
          a.status === "reviewed"
            ? t("Revisado", "Reviewed")
            : t("Automático, sem revisão", "Automatic, not reviewed"),
        ],
        [
          t(
            "Significância USGS (acima de 600)",
            "USGS significance (above 600)",
          ),
          a.sig && num(a.sig),
        ],
      ]
        .filter(([, value]) => value)
        .map(
          ([name, value]) =>
            '<p class="line">' + name + "<b>" + value + "</b></p>",
        )
        .join("") +
      (a.tsunami
        ? "<p>" +
          t(
            "O USGS marcou seu campo de tsunami neste evento. O campo não confirma que um tsunami ocorreu ou vai ocorrer. Não conte com o Geowatch para avisos de tsunami. Consulte ",
            "USGS set its tsunami field for this event. The field does not indicate that a tsunami occurred or will occur. Do not rely on Geowatch for tsunami warnings. Check ",
          ) +
          ext("https://www.tsunami.gov/", "tsunami.gov") +
          ".</p>"
        : "") +
      "<p>" +
      t(
        "Epicentro informado pelo USGS. Magnitude, local e profundidade podem ser revisados. O símbolo cresce com a magnitude e não delimita a área onde o tremor foi sentido.",
        "Epicenter reported by USGS. Magnitude, location and depth can be revised. The symbol grows with magnitude. It does not outline where shaking was felt.",
      ) +
      "</p>"
    );
  }

  const usaLink = (a) =>
    a.k === "power"
      ? a.source === "pom"
        ? pomUrl
        : massUrl
      : a.k === "river"
        ? "https://water.noaa.gov/gauges/" + encodeURIComponent(a.id)
        : a.k === "fire"
          ? "https://data-nifc.opendata.arcgis.com/"
          : a.k === "quake"
            ? "https://earthquake.usgs.gov/earthquakes/eventpage/" +
              encodeURIComponent(a.id)
            : "https://api.weather.gov/alerts/" + encodeURIComponent(a.id);
  // Fetch only the selected U.S. gauge. A forecast is never a stage observation.
  function isStageProduct(product) {
    return product?.primaryUnits === "ft" && /^(stage|pool|tide height|water level|elevation|lake level|reservoir elevation|tailwater|forebay elevation)$/i.test(product.primaryName) &&
      Array.isArray(product.data);
  }
  function stageSeries(product, now) {
    if (!isStageProduct(product)) return [];
    const readings = new Map();
    for (const p of product.data) {
      const t = Date.parse(p?.validTime);
      if (Number.isFinite(t) && t <= now && t >= now - 2 * 86400000 &&
          Number.isFinite(p.primary) && p.primary > -999)
        readings.set(t, p.primary);
    }
    const points = [...readings].sort((a, b) => a[0] - b[0]);
    const end = points.at(-1)?.[0];
    if (!end || end < now - 86400000) return [];
    return points.filter(([t]) => t >= end - 86400000);
  }
  // An empty data array is a valid answer: NOAA publishes no forecast for the gauge.
  // Points after `since` (the latest reading) are kept even if passed, so a crest after that reading still shows.
  function stageForecast(product, now, since) {
    if (!product) return { state: "failed" };
    if (Array.isArray(product.data) && !product.data.length) return { state: "none" };
    const unusable = { state: "unusable" };
    if (!isStageProduct(product)) return unusable;
    const issued = Date.parse(product.issuedTime);
    if (!(issued <= now + 600000 && issued >= now - 30 * 3600000)) return unusable;
    const levels = new Map();
    for (const p of product.data) {
      const t = Date.parse(p?.validTime);
      if (t > since && t <= issued + 14 * 86400000 && Number.isFinite(p.primary) && p.primary > -999)
        levels.set(t, p.primary);
    }
    const points = [...levels].sort((a, b) => a[0] - b[0]);
    if (points.length < 2 || points.at(-1)[0] <= now) return unusable;
    return { state: "forecast", issued, points };
  }
  const observed = { cache: new Map(), active: null };
  const forecasts = { cache: new Map(), active: null };
  // One request per store for the selected gauge. A newer gauge aborts the older request.
  // `settle` picks what to cache, and for how long, from the new value and the previous one.
  async function loadGauge(a, store, product, read, settle, done) {
    if (!us || a.k !== "river" || !/^[a-z0-9]{3,8}$/i.test(a.id)) return;
    const cached = store.cache.get(a.id);
    if (store.active?.id === a.id || cached?.until > Date.now()) return;
    store.active?.controller.abort();
    const controller = new AbortController();
    const request = store.active = { id: a.id, controller };
    const timeout = setTimeout(() => controller.abort(), 14000);
    let value = null;
    try {
      const response = await fetch(
        "https://api.water.noaa.gov/nwps/v1/gauges/" + a.id.toLowerCase() + "/stageflow/" + product,
        { signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer" },
      );
      if (response.ok) value = await read(response);
    } catch {
      // Leave the national snapshot and official thresholds in place.
    } finally {
      clearTimeout(timeout);
    }
    if (store.active !== request) return;
    store.active = null;
    store.cache.delete(a.id);
    if (store.cache.size >= 32) store.cache.delete(store.cache.keys().next().value);
    const [kept, hold] = settle(value, cached?.value);
    store.cache.set(a.id, { value: kept, until: Date.now() + hold });
    if (selected?.k === "river" && selected.id === a.id) done();
  }
  function loadStage(a) {
    return loadGauge(a, observed, "observed",
      async (response) => a.t >= Date.now() - 86400000
        ? stageSeries(await response.json(), Math.min(Date.now(), a.t))
        : [],
      (points) => [points, points?.length > 2 ? 300000 : 60000],
      () => detail());
  }
  // The forecast is judged again at render time, so the answer itself is cached.
  function loadForecast(a) {
    const state = (product) => stageForecast(product, Date.now(), Math.min(a.t, Date.now())).state;
    return loadGauge(a, forecasts, "forecast",
      (response) => response.json(),
      (product, previous) => ["forecast", "none"].includes(state(product))
        ? [product, 300000]
        // A failed or unusable refresh does not erase a forecast that can still be shown.
        : [state(previous) === "forecast" ? previous : product, 60000],
      () => {
        // Replace only this section to keep the reader's scroll and focus.
        const section = $("#nwsForecast");
        if (section) section.innerHTML = forecastInfo(selected);
      });
  }
  function stageChart(a) {
    const cached = observed.cache.get(a.id);
    if (!cached || (cached.until <= Date.now() && observed.active?.id === a.id)) {
      if (/^[a-z0-9]{3,8}$/i.test(a.id))
        return "<p><small>" + t("Consultando histórico…", "Loading gauge history…") + "</small></p>";
    }
    const points = cached?.value || [];
    const unavailable = "<p><small>" +
      t("Histórico de 24 h indisponível nesta estação.", "24-hour history unavailable for this gauge.") +
      "</small></p>";
    if (points.length < 3) return unavailable;
    const end = points.at(-1)[0], start = end - 86400000,
      vals = points.map((p) => p[1]), lo = Math.min(...vals), hi = Math.max(...vals),
      parts = [];
    let last = 0;
    for (const [time, feet] of points) {
      if (time - last > 5400000) parts.push([]);
      const x = 4 + 272 * (time - start) / 86400000;
      const y = hi === lo ? 32 : 56 - 48 * (feet - lo) / (hi - lo);
      parts.at(-1).push([+x.toFixed(2), +y.toFixed(2)]);
      last = time;
    }
    if (parts.every((p) => p.length < 2)) return unavailable;
    const range = t("Faixa em 24 h", "24h range") + " · " + num(lo) + " – " + num(hi) + " ft";
    const clock = (at) => new Date(at).toISOString().slice(11, 16);
    return '<div class="stage-history"><svg class="graph" role="img" aria-label="' + esc(range) +
      '" viewBox="0 0 280 66">' +
      parts.map((p) => p.length === 1
        ? '<circle cx="' + p[0][0] + '" cy="' + p[0][1] + '" r="1.6" fill="#087dcc"/>'
        : '<polygon fill="#e6f3ff" points="' + p[0][0] + ',65 ' + p.join(" ") + ' ' + p.at(-1)[0] +
          ',65"/><polyline fill="none" stroke="#1683ef" stroke-width="2" points="' + p.join(" ") + '"/>'
      ).join("") + '</svg><small class="line"><span>' + clock(start) +
      '</span><span>' + clock(start + 43200000) + '</span><span>' + clock(end) +
      ' UTC</span></small><small>' + range + '</small>' +
      (end === a.t ? "" : '<small>' + t("Até ", "Through ") + stamp(end) + '</small>') +
      '</div>';
  }
  function forecastInfo(a, now = Date.now()) {
    if (!/^[a-z0-9]{3,8}$/i.test(a.id)) return "";
    const heading = '<h2 class="near">' + t("Previsão do NWS", "NWS forecast") + "</h2>";
    const note = (text) => heading + "<p>" + text + "</p>";
    const cached = forecasts.cache.get(a.id);
    if (!cached || (cached.until <= now && forecasts.active?.id === a.id))
      return note(t("Carregando a previsão…", "Loading forecast…"));
    const { state, issued, points } = stageForecast(cached.value, now, Math.min(a.t, now));
    if (state === "none")
      return note(t(
        "A NOAA não tem previsão para esta estação agora. Isso não significa que o rio não vai subir.",
        "NOAA has no forecast for this gauge right now. That does not mean the river will not rise.",
      ));
    if (state === "failed")
      return note(t(
        "Não foi possível carregar a previsão. Isso não significa que o rio não vai subir.",
        "Forecast could not be loaded. That does not mean the river will not rise.",
      ));
    if (state === "unusable")
      return note(t(
        "A previsão da NOAA para esta estação não pode ser mostrada aqui. Isso não significa que o rio não vai subir.",
        "NOAA's forecast for this gauge cannot be shown here. That does not mean the river will not rise.",
      ));
    const [start] = points[0], [end, final] = points.at(-1);
    const values = points.map((p) => p[1]), max = Math.max(...values);
    const peak = points.find((p) => p[1] === max)[0];
    // NWS often rounds to 0.1 ft, so a smaller difference is not a clear rise. The margin absorbs float error.
    let text = max - a.stage > 0.1 - 1e-6
      ? t("Maior nível previsto: ", "Highest forecast level: ") + num(max) + " ft · " + stamp(peak) + "." +
        (final === max
          ? " " + t(
              "O nível é o mais alto no fim da previsão, então o pico pode vir depois.",
              "The level is highest at the end of the forecast, so the peak may come later.",
            )
          : "")
      : t(
          "Até " + stamp(end) + ", a previsão não mostra nível claramente acima da última leitura.",
          "The forecast does not go clearly above the latest reading through " + stamp(end) + ".",
        );
    if (a.flood != null) {
      let flood;
      if (a.stage < a.flood) {
        const first = points.find((p) => p[1] >= a.flood);
        flood = first
          ? t("A previsão indica nível na cota de inundação ou acima dela já em ", "Forecast at or above flood stage by ") +
            stamp(first[0])
          : t(
              "Até " + stamp(end) + ", a previsão fica abaixo da cota de inundação",
              "Forecast below flood stage through " + stamp(end),
            );
      } else {
        flood = final < a.flood
          ? t("Previsão abaixo da cota de inundação a partir de ", "Forecast below flood stage from ") +
            stamp(points[points.findLastIndex((p) => p[1] >= a.flood) + 1][0])
          : t("Previsão na cota de inundação ou acima dela no último horário (", "Forecast at or above flood stage at its last point (") +
            stamp(end) + ")";
      }
      text += "</p><p>" + flood + ".";
    }
    // The flood stage is part of the scale, so its line is always inside the chart.
    const scale = a.flood == null ? values : [...values, a.flood];
    const lo = Math.min(...scale), hi = Math.max(...scale);
    const y = (feet) => +(hi === lo ? 36 : 58 - 44 * (feet - lo) / (hi - lo)).toFixed(2);
    const line = points.map(([time, feet]) => [+(4 + 272 * (time - start) / (end - start)).toFixed(2), y(feet)]);
    const label = t("Previsão do nível do rio de ", "River level forecast from ") + stamp(start) +
      t(" a ", " to ") + stamp(end) + ": " + num(Math.min(...values)) + " – " + num(max) + " ft" +
      (a.flood == null ? "" : ". " + t("Cota de inundação", "Flood stage") + " " + num(a.flood) + " ft");
    return note(text) +
      '<div class="stage-history"><svg class="graph" role="img" aria-label="' + esc(label) + '" viewBox="0 0 280 66">' +
      (a.flood == null
        ? ""
        : '<line x1="4" x2="276" y1="' + y(a.flood) + '" y2="' + y(a.flood) + '" stroke="#c2410c"/>') +
      '<polyline fill="none" stroke="#1683ef" stroke-width="2" stroke-dasharray="5 4" points="' + line.join(" ") +
      '"/></svg><small class="line"><span>' + stamp(start) + "</span><span>" + stamp(end) + "</span></small>" +
      // The legend sits outside the chart, where it cannot overlap the forecast line.
      (a.flood == null
        ? ""
        : '<small><svg width="16" height="8" aria-hidden="true"><line x1="0" x2="16" y1="4" y2="4" stroke="#c2410c" stroke-width="2"/></svg> ' +
          t("Cota de inundação", "Flood stage") + " " + num(a.flood) + " ft</small>") +
      "</div>" +
      "<small>" + t("Previsão oficial do NWS emitida em ", "Official NWS forecast issued ") + stamp(issued) + ". " +
      t(
        "Os níveis podem mudar com novas chuvas ou liberações de barragens.",
        "Levels can change with new rain or dam releases.",
      ) + "</small>";
  }
  function usRiverInfo(a) {
    return (
      "<h3>" +
      num(a.stage) +
      " ft</h3><small>" +
      stamp(a.t) +
      " · NOAA · " +
      esc(a.id) +
      "</small>" +
      stageChart(a) +
      (a.action != null
        ? '<p class="line">' +
          t("Cota de atenção", "Action stage") +
          "<b>" +
          num(a.action) +
          " ft</b></p>"
        : "") +
      (a.flood == null
        ? "<p>" +
          t(
            "A NOAA não informa a cota de inundação.",
            "NOAA does not list a flood threshold here.",
          ) +
          "</p>"
        : '<p class="line">' +
          t("Cota de inundação", "Flood stage") +
          "<b>" +
          num(a.flood) +
          " ft</b></p>") +
      '<div id="nwsForecast">' +
      forecastInfo(a) +
      "</div>"
    );
  }
  function usFireInfo(a) {
    return (
      "<p>" +
      esc(a.county || "") +
      "</p>" +
      (a.contained != null
        ? "<p>" + num(a.contained) + t("% controlado", "% contained") + "</p>"
        : "") +
      "<p>" +
      t("Atualização", "Updated") +
      " · " +
      stamp(a.t) +
      "</p><p>" +
      t(
        "Local de origem informado pelo NIFC. A área queimada pode se estender além do ponto.",
        "NIFC point of origin. The fire may extend beyond this point.",
      ) +
      "</p>" +
      perimeterInfo(a)
    );
  }
  function perimeterInfo(a) {
    const p = a.perimeter,
      feed = data.perimeter,
      why = feed?.withheld?.[a.id];
    if (!feed) return "";
    if (!p)
      return (
        "<p>" +
        (why === "small"
          ? t(
              "O NIFC tem um perímetro para este incidente, pequeno demais para ser desenhado nesta resolução de cerca de 100 m.",
              "NIFC has a perimeter for this incident. It is too small to draw at this resolution of about 100 m.",
            )
          : why === "mismatch"
            ? t(
                "O NIFC tem um perímetro para este incidente, mas ele não condiz com o local ou o tamanho informados e não é exibido.",
                "NIFC has a perimeter for this incident, but it does not agree with the reported location or size and is not shown.",
              )
            : why
              ? t(
                  "O NIFC tem um registro de perímetro para este incidente, mas a geometria não pôde ser lida.",
                  "NIFC has a perimeter record for this incident, but its geometry could not be read.",
                )
              : feed.partial
                ? t(
                    "Nenhum perímetro carregado para este incidente. A lista está incompleta e pode ter omitido o dele.",
                    "No perimeter loaded for this incident. The list is incomplete and may have omitted one.",
                  )
                : feed.rows
                  ? t(
                      "Sem perímetro disponível para este incidente.",
                      "No perimeter is available for this incident.",
                    )
                  : t(
                      "Perímetros indisponíveis no momento.",
                      "Perimeters are unavailable right now.",
                    )) +
        "</p>"
      );
    const mapped = p.t ?? p.edited,
      year = new Date(mapped).getUTCFullYear();
    return (
      "<p>" +
      (p.t != null
        ? t("Mapeamento do perímetro", "Perimeter mapped")
        : t("Edição do registro do perímetro", "Perimeter record edited")) +
      " · " +
      (year !== new Date().getUTCFullYear() ? year + " · " : "") +
      stamp(mapped) +
      "</p><p>" +
      (mapped < a.t
        ? t(
            "Perímetro anterior à última atualização do incidente. ",
            "This perimeter is older than the latest incident update. ",
          )
        : "") +
      t(
        "Contorno generalizado em cerca de 100 m; um incêndio menor aparece com cerca desse tamanho. O perímetro mapeado pode estar atrasado em relação à frente real do fogo.",
        "Outline generalized to about 100 m, so a smaller fire is drawn at about that size. A mapped perimeter can lag the real fire edge.",
      ) +
      "</p>"
    );
  }
  function fireAreas(view, z) {
    for (const a of items) {
      if (a.k !== "fire" || !a.perimeter || (z < 7 && a.uid !== selected?.uid))
        continue;
      const lag = a.t - (a.perimeter.t ?? a.perimeter.edited);
      if (lag > 86400000 && a.uid !== selected?.uid) continue;
      const rings = a.perimeter.rings.filter((ring) =>
        view.intersects(ringBounds(ring)),
      );
      if (rings.length)
        L.polygon(rings, {
          color: "#ff5a1f",
          weight: 2,
          dashArray: lag > 0 ? "7 5" : null,
          fillOpacity: lag > 0 ? 0.09 : 0.18,
          interactive: false,
        }).addTo(markers);
    }
  }
  function usSources(line) {
    dialog(
      t("Fontes e cobertura", "Sources & coverage"),
      "<p>" +
        t(
          "Atualização a cada 5 minutos. Horários em UTC. Veja os avisos oficiais em emergências.",
          "Updates every 5 minutes. Times in UTC. Follow official instructions in emergencies.",
        ) +
        "</p>" +
        line(
          "NOAA · National Water Prediction Service",
          "river",
          "https://water.noaa.gov/",
        ) +
        "<p>" +
        t(
          "Estações com leitura nas últimas 6 horas. Níveis em pés. Ao abrir uma estação, consultamos as últimas 24 horas de observações da NOAA e a previsão oficial do NWS, quando a NOAA publica uma. Uma previsão não é uma observação nem um alerta, e a falta dela não significa que não há risco.",
          "Stations with a reading within 6 hours. Flood thresholds are shown when available. Stages are in feet. Opening a gauge requests 24 hours of observed levels from NOAA, and the official NWS forecast where NOAA publishes one. A forecast is not an observation or a warning, and a missing one is not an all-clear.",
        ) +
        "</p>" +
        line("NIFC · WFIGS", "fire", "https://data-nifc.opendata.arcgis.com/") +
        "<p>" +
        t(
          "Incêndios florestais atualizados em até 72 horas, sem data de extinção ou indicação de controle total.",
          "Wildfires updated within 72 hours with no reported extinguishment or full containment.",
        ) +
        "</p>" +
        line(
          "NIFC · WFIGS · " + t("perímetros", "perimeters"),
          "perimeter",
          "https://www.arcgis.com/home/item.html?id=d1c32af3212341869b3c810f1a215824",
        ) +
        "<p>" +
        t(
          "Perímetros publicados para parte desses incêndios, generalizados em cerca de 100 m. Cada perímetro tem data própria e pode estar atrasado em relação à frente real do fogo. O marcador continua no local de origem.",
          "Perimeters are published for some of these incidents and generalized to about 100 m. Each has its own date and can lag the real fire edge. The marker stays at the point of origin.",
        ) +
        "</p>" +
        line(
          "National Weather Service",
          "alert",
          "https://www.weather.gov/alerts",
        ) +
        "<p>" +
        t(
          "As áreas em vermelho indicam alertas de tornado com limites publicados pelo NWS. Avisos por condado e alertas de nevasca, tempestade de inverno, tempestade de gelo e neve de efeito lago aparecem apenas como ícones. Outros avisos sem limites publicados ficam fora do mapa. Textos oficiais em inglês.",
          "Red areas show tornado warnings and emergencies with NWS boundaries. County-only notices and warnings for blizzards, winter storms, ice storms and lake effect snow use icons. Other notices without a published boundary are not on the map. Official text is in English.",
        ) +
        "</p>" +
        line(
          "USGS · " + title("quake"),
          "quake",
          "https://earthquake.usgs.gov/earthquakes/map/",
        ) +
        "<p>" +
        t(
          "Terremotos de magnitude 2,5 ou mais nas últimas 24 horas, a até cerca de 300 km do contorno generalizado dos 50 estados e do DC, conforme a lista do USGS. Porto Rico e outros territórios não são cobertos. Cada terremoto é um anel cujo tamanho cresce com a magnitude, com os maiores por cima, desenhado sob os ícones das outras camadas. Onde há sobreposição, o clique abre o ícone. Um terremoto sob um ícone pode ser aberto pela lista de registros. Eventos que o USGS classifica como significativos (significância acima de 600) têm contorno mais forte. Terremotos abaixo de magnitude 2,5 não são listados, e registros automáticos podem ser revisados ou removidos. Não conte com este mapa para avisos de tsunami.",
          "Earthquakes of magnitude 2.5 or greater in the past 24 hours within about 300 km of the generalized outline of the 50 states and DC, as listed by USGS. Puerto Rico and other territories are not covered. Each earthquake is a ring whose size grows with magnitude, larger ones on top, drawn beneath the icons of the other layers. Where they overlap, a click opens the icon. An earthquake under an icon can be opened from the records list. Events USGS rates significant (significance above 600) have a heavier outline. Earthquakes below magnitude 2.5 are not listed, and automatic entries can be revised or removed. Do not rely on this map for tsunami warnings.",
        ) +
        "</p>" +
        line(title("power"), "power", pomUrl) +
        "<p>" +
        powerCredit() +
        "</p>" +
        "<p>" +
        t(
          "Contagens parciais. Para a Geórgia, consulte também ",
          "Partial utility counts. In Georgia, also check ",
        ) +
        gaLinks() +
        ".</p>" +
        georgiaReport() +
        "<p>" +
        ext(dmeUrl, "HHS emPOWER") +
        ": " +
        t(
          "pessoas do Medicare com registro de equipamento médico que precisa de eletricidade, por condado. Aparece no painel quando pelo menos 5% dos clientes monitorados, e no mínimo 100, estão sem luz. É uma cópia datada, não uma contagem de pessoas afetadas, e não inclui quem está fora do Medicare.",
          "people on Medicare with a claim for medical equipment that needs electricity, by county. Shown in the panel when at least 5% of tracked customers, and no fewer than 100, are out. It is a dated copy, not a count of people affected, and leaves out anyone not on Medicare.",
        ) +
        "</p>" +
        "<p>" +
        ext(
          "https://www.weather.gov/media/directives/010_pdfs/pd01003020curr.pdf",
          t("Ondas na costa", "Coastal waves"),
        ) +
        ": " +
        t(
          "avisos High Surf Warning e High Surf Advisory do NWS. O NWS emite o aviso quando a arrebentação ameaça vidas e bens na costa. O critério de altura varia por região. As ondas em azul são previsões de 72 h do modelo Météo-France MFWAM via Open-Meteo (CC BY 4.0), com dados do E.U. Copernicus Marine Service.",
          "NWS High Surf Warnings and Advisories, issued when breaking waves threaten life and property along the coast. The height criterion varies by region. Blue waves show 72-hour forecasts from Météo-France MFWAM via Open-Meteo (CC BY 4.0), generated using E.U. Copernicus Marine Service Information.",
        ) +
        "</p>" +
        ext(
          "https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html",
          "U.S. Census Bureau",
        ) +
        " · " +
        ext("/licenses.txt", t("Licenças", "Licenses")),
    );
  }
  const link = (a) =>
    us
      ? usaLink(a)
      : a.k === "river"
        ? "https://sace.sgb.gov.br/niveis/relatorio.php?apenas_grafico=sim&" +
          a.q
        : a.k === "alert"
          ? "https://idapfile.mdr.gov.br/idap/api/rss/cap"
          : a.k === "fire"
            ? "https://data.inpe.br/queimadas/dados-abertos/"
            : a.k === "rain"
              ? "https://ped.cemaden.gov.br/"
              : directory.find((r) => r[3] === a.key)?.[2];
  const err = (k) => !!data[k]?.error,
    late = (k) =>
      k === "river"
        ? !!(data.river?.delayed || data.river?.archived)
        : data[k]?.backup ||
          Date.now() -
            (data[k]?.rows?.[0]?.t && power.includes(k)
              ? data[k].rows[0].t
              : data[k]?.at) >
            (k === "fire" ? 3 : k === "rain" ? 1 / 3 : 1.5) * 3600000;
  const condition = (k) =>
    data[k]?.archived
      ? t("Arquivo", "Archive")
      : data[k]?.delayed
        ? t("Em atraso", "Delayed")
        : err(k)
          ? t("Indisponível", "Unavailable")
          : late(k)
            ? t("Arquivo", "Archive")
            : data[k]?.partial
              ? t("Parcial", "Partial")
              : !data[k]
                ? "…"
                : "";
  function top() {
    setLanguageMetadata();
    $("#created").textContent = t("Criado por", "Created by");
    $("#country").innerHTML = flag(country) + country + icon("down", 14);
    $("#country").setAttribute(
      "aria-label",
      countryName(country) + " · " + t("Trocar país", "Change country"),
    );
    $("#country").title = countryName(country);
    $("#lang").innerHTML = (en ? "EN" : "PT") + icon("down", 14);
    $("#lang").title = t("Escolher idioma", "Choose language");
    $("#lang").setAttribute(
      "aria-label",
      (en ? "EN" : "PT") + " · " + $("#lang").title,
    );
    $("#lang").setAttribute("aria-haspopup", "dialog");
    $("#glass").innerHTML = icon("search");
    // Older cached pages placed the plant button over the map.
    if (!$("#viewSwitch")) {
      $("#main").insertAdjacentHTML(
        "beforebegin",
        '<div id="viewSwitch" role="group"><button id="alertsView"></button></div>',
      );
      $("#viewSwitch").append(
        $("#generation") ||
          Object.assign(document.createElement("button"), { id: "generation" }),
      );
    }
    // Cached pages may predate the grid button. Each country loads its own grid on demand.
    if (!$("#transmission"))
      $("#viewSwitch").append(
        Object.assign(document.createElement("button"), { id: "transmission" }),
      );
    $("#transmission").hidden = false;
    // Cached pages may predate the heat button too.
    if (!us && !$("#heatView"))
      $("#alertsView").after(
        Object.assign(document.createElement("button"), { id: "heatView" }),
      );
    $("#viewSwitch").classList.add(us ? "three" : "four");
    $("#viewSwitch").setAttribute(
      "aria-label",
      t("Visualização do mapa", "Map view"),
    );
    $("#alertsView").innerHTML = icon("alert", 17) + t("Alertas", "Alerts");
    $("#generation").innerHTML = icon("plant", 17) + plantTitle();
    $("#generation").title = plantTitle();
    $("#alertsView").setAttribute(
      "aria-pressed",
      String(!plantMode && !gridMode && !heatMode),
    );
    $("#generation").setAttribute("aria-pressed", String(plantMode));
    $("#alertsView").onclick = () => {
      if (plantMode || gridMode || heatMode) setView("alerts");
      else if (selected) clear();
    };
    if (!us) {
      $("#heatView").hidden = false;
      $("#heatView").innerHTML = icon("heat", 17) + t("Calor", "Heat");
      $("#heatView").setAttribute("aria-pressed", String(heatMode));
      $("#heatView").onclick = () => {
        if (!heatMode) setView("heat");
        else heat?.close();
      };
    }
    $("#generation").onclick = () => {
      if (!plantMode) setView("plants");
      else if (plant) clear();
    };
    {
      $("#transmission").innerHTML = icon("grid", 17) + t("Malha", "Grid");
      $("#transmission").title = gridTitle();
      $("#transmission").setAttribute("aria-pressed", String(gridMode));
      $("#transmission").onclick = () => {
        if (!gridMode) setView("grid");
        else if (gridSite != null) clear();
      };
    }
    $("#query").placeholder = plantMode
      ? t("Buscar usina ou cidade", "Search plants or cities")
      : gridMode
        ? (us ? t("Buscar cidade, ponto ou empresa", "Search city, grid or utility") : t("Buscar cidade ou subestação", "Search city or substation"))
        : us
        ? t("Buscar cidade", "Search cities")
        : t("Buscar município", "Search municipalities");
    $("#query").setAttribute("aria-label", $("#query").placeholder);
    alertButton();
    $("#sources").innerHTML = icon("info", 16) + t("Fontes", "Sources");
    $("#handle").ariaLabel = t("Expandir ou recolher", "Expand or collapse");
    $("#style").innerHTML =
      icon("layers", 18) +
      (mode === "sat" ? t("Satélite", "Satellite") : t("Ruas", "Streets")) +
      icon("down", 15);
    $("#modes").innerHTML = ["sat", "street", "labels"]
      .map(
        (m, i) =>
          '<button data-mode="' +
          m +
          '">' +
          [
            t("Satélite", "Satellite"),
            t("Ruas", "Streets"),
            t("Nomes no satélite", "Satellite labels"),
          ][i] +
          (mode === m || (m === "labels" && labels) ? icon("check", 17) : "") +
          "</button>",
      )
      .join("");
    $("#modes").insertAdjacentHTML(
      "beforeend",
      '<button data-mode="weather" aria-pressed="' +
        skyOn +
        '">' +
        (us
          ? t("Radar meteorológico", "Weather radar")
          : t("Nuvens (satélite)", "Clouds (satellite)")) +
        (skyOn ? icon("check", 17) : "") +
        "</button>",
    );
    if (us)
      $("#modes").insertAdjacentHTML(
        "beforeend",
        '<button data-mode="flood" aria-pressed="' +
          floodOn +
          '">' +
          t("Inundação · Pocomoke", "Flood model · Pocomoke") +
          (floodOn ? icon("check", 17) : "") +
          "</button>",
      );
    if (!us)
      $("#modes").insertAdjacentHTML(
        "beforeend",
        '<button data-mode="risk" aria-pressed="' +
          riskOn +
          '">' +
          t("Áreas de risco geológico", "Geological risk areas") +
          (riskOn ? icon("check", 17) : "") +
          "</button>",
      );
    if (!us)
      $("#modes").insertAdjacentHTML(
        "beforeend",
        '<button data-mode="inmet" aria-pressed="' +
          inmetOn +
          '">' +
          t("Avisos meteorológicos", "Weather warnings") +
          (inmetOn ? icon("check", 17) : "") +
          "</button>",
      );
    if (!us)
      $("#modes").insertAdjacentHTML(
        "beforeend",
        '<button data-mode="smoke" aria-pressed="' +
          smokeOn +
          '">' +
          t("Fumaça (satélite)", "Smoke (satellite)") +
          (smokeOn ? icon("check", 17) : "") +
          "</button>",
      );
    if (!us)
      $("#modes").insertAdjacentHTML(
        "beforeend",
        '<button data-mode="dams" aria-pressed="' +
          damsOn +
          '">' +
          t("Barragens em alerta", "Mining dams on alert") +
          (damsOn ? icon("check", 17) : "") +
          "</button>",
      );
    if (!us)
      $("#modes").insertAdjacentHTML(
        "beforeend",
        '<button data-mode="loss" aria-pressed="' +
          lossOn +
          '">' +
          t("Perda de água", "Water loss") +
          (lossOn ? icon("check", 17) : "") +
          "</button>",
      );
    $("#modes").insertAdjacentHTML(
      "beforeend",
      '<button data-mode="waves" aria-pressed="' +
        wavesOn +
        '">' +
        t("Ondas na costa", "Coastal waves") +
        (wavesOn ? icon("check", 17) : "") +
        "</button>",
    );
    heat?.render();
    flood?.render();
    sky?.render();
    risk?.render();
    inmet?.render();
    smoke?.render();
    dams?.render();
    loss?.render();
    waves?.render();
    // Collect only newly mounted panels. Reattaching existing ones resets focus.
    for (const panel of document.querySelectorAll(
      "#stage > :is(#inundation, #weather, #risk, #inmet, #smoke, #dams, #waterloss, #waves)",
    )) {
      if (!$("#legends"))
        $("#mapTools").insertAdjacentHTML("beforebegin", '<div id="legends"></div>');
      $("#legends").append(panel);
    }
    $("#nav").innerHTML = ["fit", "locate", "plus", "minus"]
      .map(
        (k, i) =>
          '<button id="' +
          k +
          '" title="' +
          [
            us
              ? t("Ver EUA", "Fit United States")
              : t("Ver Brasil", "Fit Brazil"),
            t("Minha localização", "My location"),
            t("Aproximar", "Zoom in"),
            t("Afastar", "Zoom out"),
          ][i] +
          '">' +
          icon(k, 21) +
          "</button>",
      )
      .join("");
    if (us) {
      $("#nav").insertAdjacentHTML(
        "afterbegin",
        '<div class="regions"><button data-region="AK" aria-label="Alaska">AK</button><button data-region="HI" aria-label="Hawaii">HI</button></div>',
      );
      all("[data-region]").forEach(
        (b) =>
          (b.onclick = () => {
            clear();
            fit(b.dataset.region);
          }),
      );
    }
    $("#fit").onclick = () => {
      clear();
      heat ? heat.fit() : fit();
    };
    $("#locate").onclick = () => {
      map.locate({ enableHighAccuracy: false, timeout: 8500 });
    };
    $("#plus").onclick = () => map.zoomIn();
    $("#minus").onclick = () => map.zoomOut();
  }
  function updateFooter() {
    if (plantMode || gridMode || heatMode) return;
    let issue = feeds.some((k) => condition(k) && data[k]);
    $("#refresh").innerHTML =
      icon("refresh", 15) +
      (loading
        ? t("Consultando…", "Checking…")
        : issue
          ? t("Dados parciais", "Partial data")
          : stamp(checked, false));
    $("#refresh").title = t("Atualizar dados", "Refresh data");
    $("#refresh").disabled = loading;
  }
  function row(a, desc) {
    return (
      '<button class="row" data-id="' +
      esc(a.uid) +
      '">' +
      badge(a.k, artFor(a)) +
      "<div><b>" +
      esc(a.name) +
      "</b><small>" +
      esc(desc || summary(a)) +
      (late(a.key)
        ? " · " +
          (a.key === "river"
            ? t("em atraso", "delayed")
            : t("arquivo", "archive"))
        : "") +
      "</small></div>" +
      icon("chev", 17) +
      "</button>"
    );
  }
  function heatPanel() {
    if (heat) return heat.panel();
    $("#refresh").innerHTML =
      icon("refresh", 15) +
      (heatError ? t("Tentar de novo", "Retry") : t("Consultando…", "Checking…"));
    $("#refresh").disabled = !heatError;
    $("#main").innerHTML =
      "<div><h2>" +
      t("Calor", "Heat") +
      "</h2><p>" +
      (heatError
        ? t("Previsão indisponível", "Forecast unavailable")
        : t("Carregando previsão…", "Loading forecast…")) +
      "</p></div>";
  }
  // INMET heat warnings in force, first in the highlights of Brazil. Without an answer the row says so.
  let heatWarned = null;
  async function readHeatWarnings() {
    if (us || plantMode || gridMode || heatMode) return;
    // On a phone the highlights are out of sight until the sheet opens.
    if (mobile() && !document.body.classList.contains("expanded")) return;
    try {
      heatWarned = await (await loadInmet()).read();
    } catch {
      heatWarned = { rows: [], fails: 1 };
    }
    if (!plantMode && !gridMode && !heatMode && !selected) main();
  }
  function heatRow() {
    if (us || !heatWarned) return "";
    const now = Date.now(),
      { rows, partial, time } = heatWarned,
      // As long as the overlay takes to call a reading delayed.
      silent = !(now - time < 2700000),
      // The highest level first, and at the same level the one that starts first.
      hot = rows.filter((row) => /calor/i.test(row.event) && row.end > now),
      started = (row) => row.start <= now;
    if (!hot.length && !silent && !partial) return "";
    // The highest level in force and, before it, a higher one that is still to come.
    const tell = (first) => {
      const same = hot.filter(
          (row) => row.level === first.level && started(row) === started(first),
        ),
        count = new Set(same.flatMap((row) => row.cities)).size;
      return (
        t(first.level, window.geowatchInmet.levels[first.level].en) +
        (started(first)
          ? ""
          : t(" a partir de ", " from ") + stamp(first.start)) +
        ": " +
        num(count) +
        (count === 1
          ? t(" município", " municipality")
          : t(" municípios", " municipalities"))
      );
    };
    const parts = [
      hot[0] && !started(hot[0]) && hot[0],
      hot.find(started),
    ].filter(Boolean);
    return (
      '<button class="row" id="heatRow"><span class="badge">' +
      (window.geowatchInmet?.sign(hot[0]?.level) || icon("heat", 17)) +
      "</span><div><b>" +
      t("Alerta de calor", "Heat warning") +
      "</b><small>" +
      (parts.length
        ? parts.map(tell).join(". ") +
          (partial ? t(", lista incompleta", ", incomplete list") : "") +
          (silent ? t(", lido às ", ", read at ") + stamp(time, false) : "")
        : silent
          ? t("Dados indisponíveis", "Data unavailable")
          : t("Lista incompleta", "Incomplete list")) +
      "</small></div>" +
      icon("chev", 17) +
      "</button>"
    );
  }
  function main() {
    updateFooter();
    if (plantMode) return plantPanel();
    if (gridMode) return gridPanel();
    if (heatMode) return heatPanel();
    if (selected) {
      detail();
      return;
    }
    let on = enabled.size;
    const featured = (
      us
        ? ["tornado", "river", "fire", "power", "alert", "quake"]
        : ["river", "fire", "power", "alert"]
    )
      .map((k) => items.find((a) => a.k === k && shown(a)))
      .filter(Boolean);
    const soaked = items.find((a) => a.k === "rain" && a.h1 && shown(a));
    if (soaked) featured.splice(1, 0, soaked);
    $("#main").innerHTML =
      '<div class="line"><h2>' +
      t("Camadas", "Layers") +
      '</h2><button class="text" id="toggle">' +
      (on ? t("Ocultar todas", "Hide all") : t("Mostrar todas", "Show all")) +
      '</button></div><div class="layers' +
      (types.includes("rain") ? " five" : "") +
      '">' +
      types
        .map((k) => {
          let keys = k === "power" ? power : [k === "tornado" ? "alert" : k],
            state = keys.every((key) => !data[key])
              ? t("Consultando…", "Checking…")
              : keys.every(err)
                ? t("Indisponível", "Unavailable")
                : keys.every(late)
                  ? t("Arquivo", "Archive")
                  : keys.some((x) => data[x] && condition(x))
                    ? t("Parcial", "Partial")
                    : sub(k);
          if (k === "river" && data.river?.rows) state = gaugeLabel(data.river);
          if (k === "rain" && data.rain.rows)
            state =
              late("rain") || data.rain.archived
                ? t("Leitura desatualizada", "Reading out of date")
                : rainFailed() || state;
          if (us && k === "power" && data.power?.delayed)
            state = t("Informações em atraso", "Delayed reports");
          if (
            us &&
            k === "tornado" &&
            data.alert?.rows &&
            !data.alert.partial &&
            !items.some((a) => a.k === "tornado")
          )
            state = t("Sem avisos mapeados", "No mapped alerts");
          if (k === "quake" && data.quake?.rows && !condition(k))
            state =
              num(data.quake.rows.length) +
              t(" em 24 h · M 2,5+", " in 24h · M 2.5+");
          return (
            '<button class="layer" role="switch" aria-checked="' +
            enabled.has(k) +
            '" data-k="' +
            k +
            '">' +
            badge(k) +
            "<div><b>" +
            title(k) +
            "</b><small>" +
            state +
            "</small></div><i></i></button>"
          );
        })
        .join("") +
      '</div><div class="line highlights"><h2>' +
      t("Destaques", "Highlights") +
      '</h2><button class="text" id="see">' +
      t("Ver lista", "View list") +
      "</button></div>" +
      heatRow() +
      (featured.map((a) => row(a)).join("") ||
        "<p>" +
          (loading
            ? t("Consultando fontes…", "Checking sources…")
            : on
              ? t("Sem registros disponíveis.", "No records available.")
              : t(
                  "Ative uma camada para ver os registros.",
                  "Turn on a layer to see records.",
                )) +
          "</p>");
    $("#toggle").onclick = () => {
      enabled = on ? new Set() : new Set(types);
      rainKept = !on;
      viewURL();
      main();
      draw();
    };
    $("#see").onclick = () => list();
    if ($("#heatRow"))
      $("#heatRow").onclick = () => {
        setView("heat");
        $("#heatView").focus();
      };
    all("[data-k]").forEach(
      (b) =>
        (b.onclick = () => {
          let k = b.dataset.k;
          enabled.has(k) ? enabled.delete(k) : enabled.add(k);
          if (!us && !types.includes("rain")) rainKept = enabled.size > 1;
          viewURL();
          main();
          draw();
        }),
    );
  }
  function viewURL() {
    if (!routes) return;
    const topic = entry.topics[us ? "usa" : "br"];
    if (plantMode) return routes.visit(country, plantState
      ? initialStatePath
      : "/power-plants" + (plantType ? "/"+plantType : ""));
    if (gridMode) return routes.visit(country,entry.bands[gridLevel] || "/grid");
    // The view has an English address of its own.
    if (heatMode)
      return location.pathname === "/heat" ||
        routes.visit(country, "/heat").then(() => heat?.readdress());
    const overlay = Object.entries({flood:floodOn,weather:skyOn,smoke:smokeOn,risk:riskOn,inmet:inmetOn,dams:damsOn,loss:lossOn,waves:wavesOn}).find(([,on])=>on);
    const key = overlay ? overlay[0] : enabled.size === 1 ? [...enabled][0] : "";
    routes.visit(country,topic[key] || "");
  }
  function clear() {
    if (heat?.place) return heat.close();
    viewURL();
    plant = null;
    gridSite = null;
    selected = null;
    document.body.classList.remove("detail", "expanded");
    $("#main").scrollTop = 0;
    main();
    draw();
  }
  function pick(a, zoom = true) {
    if (!a) return;
    if (heatMode) {
      results.hidden = true;
      query.value = "";
      query.blur();
      // Until the view is ready the address keeps the choice.
      if (!heat) location.hash = a.id || "";
      else if (a.id) heat.open(a.id);
      else heat.point(a);
      return;
    }
    if (a.k !== "city") enabled.add(a.k);
    selected = a;
    if (a.k === "city" && a.id != null) routes?.visit(country, "", "cityIds", a.id);
    document.body.classList.remove("expanded");
    document.body.classList.add("detail");
    $("#main").scrollTop = 0;
    $("#results").hidden = true;
    $("#query").value = "";
    $("#query").blur();
    if (mobile()) map.invalidateSize({ pan: false });
    if (zoom)
      map.setView(
        placeOf(a),
        {
          river: 12,
          rain: 11,
          power: mobile() ? 9.1 : 10,
          fire: 10,
          city: 9,
          alert: 8,
          tornado: 8,
        }[a.k] || 8,
        { animate: false },
      );
    else if (mobile()) map.panTo(placeOf(a), { animate: false });
    draw();
    main();
    if (us && a.k === "river") {
      loadStage(a);
      loadForecast(a);
    } else if (!us && a.k === "river" && !reportData[a.q]) loadReport(a);
  }
  async function loadReport(a) {
    if (reportPending.has(a.q) || reportData[a.q]) return;
    reportPending.add(a.q);
    try {
      reportData[a.q] = await get("/api/report?q=" + encodeURIComponent(a.q));
    } catch {
      reportData[a.q] = { error: true };
    }
    reportPending.delete(a.q);
    if (selected?.uid === a.uid) detail();
    draw();
  }
  function measure(a) {
    let d = reportData[a.q],
      r = d?.rows;
    if (!r)
      return (
        "<p>" +
        (d?.error
          ? t(
              "Medição indisponível. Consulte a fonte original.",
              "Reading unavailable. Check the original source.",
            )
          : t("Buscando medição…", "Loading gauge…")) +
        "</p>"
      );
    let list = r.points || [],
      chart = "",
      meter = (v) =>
        (v / 100).toLocaleString(locale(), {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }) + " m";
    if (list.length > 2) {
      let vals = list.map((p) => p[1]),
        min = Math.min(...vals),
        max = Math.max(...vals),
        start = list.at(-1)[0] - 86400000,
        span = 86400000;
      let pts = [],
        prev = 0;
      for (let [time, h] of list) {
        if (time - prev > 5400000) pts.push([]);
        pts
          .at(-1)
          .push([
            3 + (274 * (time - start)) / span,
            56 - (48 * (h - min)) / (max - min || 1),
          ]);
        prev = time;
      }
      chart =
        '<svg class="graph" viewBox="0 0 280 66">' +
        pts
          .map(
            (ps) =>
              '<polygon points="' +
              ps[0][0] +
              ",65 " +
              ps.join(" ") +
              " " +
              ps.at(-1)[0] +
              ',65" fill="#e6f3ff"/><polyline fill="none" stroke="#1683ef" stroke-width="2" points="' +
              ps.join(" ") +
              '"/>',
          )
          .join("") +
        "</svg><small>" +
        t("Faixa em 24 h", "24h range") +
        " · " +
        meter(min) +
        " – " +
        meter(max) +
        "</small>";
    }
    return (
      "<h3>" +
      meter(r.cm) +
      "</h3><small>" +
      esc(en ? r.time.replace(/(\d\d)\/(\d\d)\/(\d{4})/, "$3-$2-$1") : r.time) +
      "</small>" +
      (d.backup || Date.now() - r.t > 4 * 3600000
        ? "<p>" + t("Medição anterior", "Older reading") + "</p>"
        : "") +
      waterInfo(a, r, meter) +
      chart +
      r.thresholds
        .map(
          ([s, v]) =>
            '<p class="line">' +
            esc(
              en
                ? /severa/i.test(s)
                  ? "Severe flood stage"
                  : /inund/i.test(s)
                    ? "Flood stage"
                    : /alert/i.test(s)
                      ? "Alert stage"
                      : s
                : s,
            ) +
            "<b>" +
            meter(v) +
            "</b></p>",
        )
        .join("")
    );
  }
  // A page about one past flood, on the gauge that measured it.
  function pastFlood(a) {
    if (a.name !== "Muçum") return "";
    return (
      '<p><a href="' +
      t("/br/river-levels/mucum-2024", "/river-levels/mucum-2024") +
      '">' +
      t("A enchente de 2024, hora a hora", "The 2024 flood, hour by hour") +
      "</a></p>"
    );
  }
  function detail() {
    let a = selected;
    let header =
      '<div class="line">' +
      badge(a.k, artFor(a)) +
      '<b class="kind">' +
      title(a.k) +
      '</b><button id="back" aria-label="' +
      t("Fechar", "Close") +
      '">' +
      icon("close") +
      "</button></div><h1>" +
      esc(a.name) +
      "</h1>";
    let body = "";
    if (a.k !== "city") {
      body = "<b>" + esc(summary(a)) + "</b>";
      if (a.k === "river") body += us ? usRiverInfo(a) : measure(a) + pastFlood(a);
      if (a.k === "rain") body += rainInfo(a);
      if (a.k === "fire")
        body += us
          ? usFireInfo(a)
          : "<p>" +
            (a.single
              ? t("Detecção selecionada", "Selected detection")
              : t("Detecção mais recente", "Latest detection")) +
            " · " +
            esc(a.sat) +
            "<br>" +
            stamp(a.t) +
            "</p><p>" +
            esc(a.biome) +
            " · " +
            a.lat.toFixed(3) +
            ", " +
            a.lng.toFixed(3) +
            "</p><p>" +
            t(
              "Um mesmo incêndio pode gerar várias detecções de calor.",
              "One fire can produce multiple heat detections.",
            ) +
            "</p>";
      if (us && a.k === "power") body += usPowerInfo(a);
      else if (a.k === "power")
        body +=
          powerInfo(a) +
          "<p>" +
          esc(a.company) +
          (a.total
            ? " · " +
              num(a.total) +
              t(" unidades atendidas", " customers served")
            : "") +
          "</p>" +
          (a.planned != null
            ? "<p>" +
              t("Manutenção programada", "Planned interruptions") +
              " · " +
              num(a.planned) +
              "</p>"
            : "");
      if (a.paths) body += noticeInfo(a);
      if (a.k === "quake") body += quakeInfo(a);
      body +=
        '<div class="meta">' +
        (late(a.key)
          ? (a.key === "river"
              ? t("Em atraso", "Delayed")
              : t("Arquivo", "Archive")) + " · "
          : "") +
        (a.k === "power" && a.t
          ? t("Atualização", "Updated")
          : t("Consulta", "Checked")) +
        " " +
        stamp(a.k === "power" && a.t ? a.t : a.at) +
        "<br>" +
        ext(
          link(a),
          us && a.k === "power"
            ? a.source === "pom"
              ? "Power Out Map"
              : "MassOutage"
            : t("Fonte original", "Original source"),
        ) +
        "</div>";
    }
    body += overlap(a);
    let nearby = items
      .filter(
        (x) =>
          x.k !== "power" &&
          x.uid !== a.uid &&
          (x.k !== "quake" || a.k === "quake") &&
          shown(x) &&
          !(a.paths && inAlert(a, x.lat, x.lng)),
      )
      .map((x) => [
        x,
        x.paths && inAlert(x, a.lat, a.lng)
          ? 0
          : map.distance([a.lat, a.lng], [x.lat, x.lng]) / 1000,
      ])
      .filter(([x, d]) => d <= 50)
      .sort((a, b) => a[1] - b[1]);
    if (!us && a.k !== "rain")
      nearby = nearby.filter(
        ([x], i) =>
          x.k !== "rain" ||
          (a.k !== "city" && i === nearby.findIndex(([y]) => y.k === "rain")),
      );
    let near = [
      ...new Set([
        ...types
          .map((k) => nearby.find(([x]) => x.k === k && x.k !== a.k))
          .filter(Boolean),
        ...nearby,
      ]),
    ].slice(0, 7);
    let local = items.filter((x) => x.k === "power" && x.id == a.id && a.id);
    if (!us && a.k === "city" && a.id) {
      body +=
        "<p>" +
        (!local.length
          ? t(
              "Sem contagem de energia para este município.",
              "No outage count available for this municipality.",
            )
          : local
              .map(
                (x) =>
                  esc(x.company) +
                  " · " +
                  (x.rural && !x.n
                    ? t("Somente zona rural", "Rural only") +
                      " · " +
                      num(x.rural) +
                      t(" (fora dos alertas)", " (excluded from alerts)")
                    : summary(x) +
                      (outagePercent(x) ? " · " + outagePercent(x) : "") +
                      (x.rural
                        ? t(" · Excluídos na zona rural", " · Rural excluded") +
                          " · " +
                          num(x.rural)
                        : "")) +
                  " · " +
                  stamp(x.t || x.at) +
                  (late(x.key)
                    ? x.key === "river"
                      ? t(" · em atraso", " · delayed")
                      : t(" · arquivo", " · archive")
                    : ""),
              )
              .join("<br>")) +
        "</p>";
      for (const x of local)
        if (x.n > 0)
          body +=
            '<button class="text" data-id="' +
            esc(x.uid) +
            '">' +
            t("Ver detalhes", "View details") +
            " · " +
            esc(x.company) +
            "</button>";
    }
    if (!us && a.k === "city") body += rainNear(a);
    if (late(a.key))
      header +=
        '<p class="archive">' +
        (a.key === "river"
          ? t("Última consulta em ", "Last checked ")
          : t("Arquivo de ", "Archive from ")) +
        stamp(a.at) +
        "</p>";
    $("#main").innerHTML =
      header +
      body +
      '<h2 class="near">' +
      (a.k === "power" && !a.incident
        ? us
          ? t(
              "Até 50 km do centro do condado",
              "Within 50 km of the county center",
            )
          : t("Até 50 km da sede municipal", "Within 50 km of the town center")
        : t("Em até 50 km", "Within 50 km")) +
      "</h2>" +
      (near
        .map(([x, d]) =>
          row(
            x,
            summary(x) +
              " · " +
              (d === 0 && x.k === "alert"
                ? t("na área", "inside area")
                : Math.round(d) + " km"),
          ),
        )
        .join("") ||
        "<p>" +
          t(
            "Nenhum registro próximo nas camadas visíveis.",
            "No nearby records in visible layers.",
          ) +
          "</p>") +
      '<button class="text" id="coverage">' +
      t("Cobertura de energia", "Power coverage") +
      "</button>" +
      (!us && a.k === "city" && a.id ? outageWarn(a) : "") +
      // Live reports come first. These are yearly summaries.
      (!us && a.k === "city" && a.id ? waterTests(a) + waterLoss(a) : "");
    if (us) $("#coverage").hidden = true;
    else $("#coverage").onclick = utilities;
    $("#back").onclick = clear;
  }
  function dialog(title, html) {
    const d = $("#dialog");
    d.innerHTML =
      '<div class="line head"><h2>' +
      title +
      '</h2><button id="close" aria-label="' +
      t("Fechar", "Close") +
      '">' +
      icon("close") +
      "</button></div>" +
      html;
    $("#close").onclick = () => d.close();
    if (!d.open) d.showModal();
    d.scrollTop = 0;
  }
  function list(k = types.find((x) => enabled.has(x)) || "fire") {
    dialog(
      t("Registros", "Records"),
      '<div class="tabs">' +
        types
          .map(
            (x) =>
              '<button class="' +
              (k === x ? "active" : "") +
              '" data-tab="' +
              x +
              '">' +
              title(x) +
              "</button>",
          )
          .join("") +
        '</div><input id="filter" type="search" placeholder="' +
        t("Filtrar locais", "Filter places") +
        '"><div id="rows"></div>',
    );
    all("[data-tab]").forEach((b) => (b.onclick = () => list(b.dataset.tab)));
    let render = () => {
      let a = items.filter(
        (x) =>
          x.k === k &&
          (k !== "power" || x.n > 0) &&
          fold(x.name).includes(fold($("#filter").value)),
      );
      $("#rows").innerHTML =
        a
          .slice(0, 200)
          .map((x) => row(x))
          .join("") +
          (a.length > 200
            ? "<p>" +
              t(
                "Mostrando os primeiros 200. Refine a busca.",
                "Showing the first 200. Narrow your search.",
              ) +
              "</p>"
            : "") ||
        "<p>" +
          (condition(us && k === "tornado" ? "alert" : k) ||
            t("Nenhum registro encontrado.", "No matching records.")) +
          "</p>";
    };
    $("#filter").oninput = render;
    render();
  }
  function utilities() {
    dialog(
      t("Distribuidoras", "Electric utilities"),
      "<p>" +
        t(
          "As 51 distribuidoras do ranking de 2025 da ANEEL. A cobertura varia dentro de cada estado.",
          "The 51 utilities in ANEEL’s 2025 ranking. Coverage varies within each state.",
        ) +
        '</p><input type="search" id="filter" placeholder="' +
        t("Empresa ou UF", "Utility or state code") +
        '"><div id="rows"></div>',
    );
    function render() {
      let found = directory.filter((r) =>
        fold(r[0] + " " + r[1]).includes(fold($("#filter").value)),
      );
      $("#rows").innerHTML =
        found
          .map(
            ([n, s, u, k]) =>
              '<div class="utility">' +
              ext(u, n) +
              "<small>" +
              s +
              " · " +
              (k === "portal"
                ? t("Painel externo", "External portal")
                : k
                  ? condition(k) || t("No mapa", "On map")
                  : t("Sem integração", "Not connected")) +
              "</small></div>",
          )
          .join("") || "<p>" + t("Nenhum resultado", "No results") + "</p>";
    }
    $("#filter").oninput = render;
    render();
  }
  // Break the line at missed polls. The baseline is always zero.
  function trendLines(values, max) {
    const runs = [];
    values.forEach((n, i) => {
      if (n == null) return;
      if (!i || values[i - 1] == null) runs.push([]);
      runs
        .at(-1)
        .push([
          +(3 + (274 * i) / (values.length - 1)).toFixed(1),
          +(62 - (56 * n) / (max || 1)).toFixed(1),
        ]);
    });
    return runs
      .map((ps) => {
        // A repeated point renders an isolated reading as a dot.
        const line = (ps.length > 1 ? ps : [ps[0], ps[0]]).join(" ");
        return (
          '<polygon points="' +
          ps[0][0] +
          ",65 " +
          line +
          " " +
          ps.at(-1)[0] +
          ',65" fill="#e6f3ff"/><polyline fill="none" stroke="#1683ef" stroke-width="2" stroke-linecap="round" points="' +
          line +
          '"/>'
        );
      })
      .join("");
  }
  function trendChart(values, label) {
    const known = values.filter((n) => n != null);
    if (known.length < 2) return "";
    const max = Math.max(...known);
    const text =
      label +
      " · 24 h · " +
      t("último", "latest") +
      " " +
      num(known.at(-1)) +
      " · " +
      t("máx.", "max") +
      " " +
      num(max);
    return (
      '<svg class="graph" viewBox="0 0 280 66" role="img" aria-label="' +
      esc(text) +
      '">' +
      trendLines(values, max) +
      "</svg><small>" +
      esc(text) +
      "</small>"
    );
  }
  function trendValues(series, k) {
    if (!us) return series[k] || [];
    if (k !== "river") return series["us" + k] || [];
    // Two queries split the US gauges. Add them only where both were read.
    const more = series.usrivermore || [];
    return (series.usriver || []).map((n, i) =>
      n == null || more[i] == null ? null : n + more[i],
    );
  }
  async function loadTrends() {
    const nodes = all("[data-trend]");
    let feed;
    try {
      feed = await get("/api/" + (us ? "us" : "") + "history", "no-store");
    } catch {
      // The standalone preview keeps no history.
      return;
    }
    for (const node of nodes) {
      const k = node.dataset.trend;
      node.innerHTML = trendChart(
        trendValues(feed.series, k),
        power.includes(k)
          ? us
            ? t("Condados com falta de energia", "Counties with outages")
            : t("Municípios com falta de energia", "Municipalities with outages")
          : {
              fire: us
                ? t("Incêndios ativos", "Active wildfires")
                : t("Municípios com focos", "Municipalities with hotspots"),
              river: t(
                "Estações em atenção ou acima",
                "Gauges at action stage or above",
              ),
              rain: t(
                "Pluviômetros com chuva ou leitura fora dos totais em 3 h",
                "Gauges with rain or a reading left out in 3h",
              ),
              alert: t("Alertas vigentes", "Active alerts"),
              quake: t(
                "Terremotos no dia anterior",
                "Earthquakes in the previous day",
              ),
            }[k],
      );
    }
  }
  function sources() {
    const cloudCredit = us
      ? ""
      : "<p>" +
        ext(
          "https://nasa-gibs.github.io/gibs-api-docs/",
          t("Nuvens e fumaça (satélite)", "Clouds and smoke (satellite)"),
        ) +
        ": We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS). " +
        t(
          "A fumaça é a espessura óptica de aerossóis do algoritmo Deep Blue, medida uma vez por dia, no começo da tarde, por cada um dos satélites NOAA-20 e NOAA-21. Inclui poeira e poluição e não mede o ar perto do chão.",
          "Smoke is the aerosol optical depth of the Deep Blue algorithm, measured once a day, in the early afternoon, by each of the NOAA-20 and NOAA-21 satellites. It includes dust and pollution and does not measure the air near the ground.",
        ) +
        "</p><p>" +
        ext(
          "https://geoportal.sgb.gov.br/server/rest/services/gestaoterritorial/risco/MapServer",
          t("Áreas de risco geológico", "Geological risk areas"),
        ) +
        ": " +
        t(
          "setores levantados em campo pelo Serviço Geológico do Brasil (SGB) desde 2010, cada um com a sua data. Na cidade de São Paulo, setores da Defesa Civil municipal publicados no GeoSampa. Em 53 municípios sem setor do SGB, como Rio de Janeiro, Belo Horizonte, Recife e Salvador, o mapa do IBGE e do Cemaden de 2018, que marca quadras e não traz grau. Essas duas são cópias de 24/12/2026. Em 86 municípios, setores lidos ao vivo de órgãos estaduais de SP, RJ e ES e das cidades de Congonhas, Contagem, Juiz de Fora, Recife, Salvador, Suzano e Taboão da Serra, com levantamentos de 2005 a 2026 e alguns sem data. Não são alertas.",
          "sectors surveyed in the field by the Geological Survey of Brazil (SGB) since 2010, each with its own date. In the city of São Paulo, sectors from the municipal civil defense published on GeoSampa. In 53 municipalities without an SGB sector, such as Rio de Janeiro, Belo Horizonte, Recife and Salvador, the 2018 map by IBGE and Cemaden, which marks blocks and states no grade. These two are copies from 24 December 2026. In 86 municipalities, sectors read live from state agencies in SP, RJ and ES and from the cities of Congonhas, Contagem, Juiz de Fora, Recife, Salvador, Suzano and Taboão da Serra, surveyed from 2005 to 2026 and some without a date. They are not alerts.",
        ) +
        "</p><p>" +
        ext("https://avisos.inmet.gov.br/", t("Avisos meteorológicos", "Weather warnings")) +
        ": " +
        t(
          "avisos meteorológicos do Instituto Nacional de Meteorologia (INMET), lidos direto da fonte quando a camada, o calor ou os destaques estão na tela. São previsões e não substituem os alertas da Defesa Civil.",
          "weather warnings from Brazil's National Institute of Meteorology (INMET), read straight from the source while the overlay, the heat view or the highlights are on screen. They are forecasts and do not replace civil defense alerts.",
        ) +
        "</p><p>" +
        ext(
          "https://dadosabertos.saude.gov.br/dataset/sisagua-vigilancia-parametros-basicos",
          t("Qualidade da água", "Water quality"),
        ) +
        ": " +
        t(
          "amostras coletadas pela vigilância de saúde dos municípios e publicadas pelo Ministério da Saúde (Sisagua, CC BY). É uma cópia resumida por município, com o período no painel, e não guarda endereços. Não são alertas.",
          "samples collected by city health departments and published by Brazil's Ministry of Health (Sisagua, CC BY). It is a summary by municipality, dated in the panel, and holds no address. They are not alerts.",
        ) +
        "</p><p>" +
        ext(
          "https://www.gov.br/anm/pt-br/assuntos/barragens",
          t("Barragens em alerta", "Mining dams on alert"),
        ) +
        ": " +
        t(
          "barragens de mineração em nível de alerta ou de emergência segundo a Agência Nacional de Mineração (ANM). É uma cópia com a data na legenda, não uma leitura ao vivo, e o nível pode ter mudado. Barragens de água e de usinas não entram. Não são alertas da Defesa Civil.",
          "mining dams at an alert or emergency level according to Brazil's National Mining Agency (ANM). It is a copy, dated in the label, not a live reading, and a level may have changed. Water and hydropower dams are not included. They are not civil defense alerts.",
        ) +
        "</p><p>" +
        ext(
          "https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/saneamento/sinisa",
          t("Perda de água", "Water loss"),
        ) +
        ": " +
        t(
          "volumes de 2025 que as empresas de água informaram ao SINISA, o sistema federal de saneamento. O painel da cidade cobre o país, e o mapa, a Grande Vitória (Cesan) e o Grande ABC (Sabesp e SAESA), com sete cidades cada. É um dado anual, não uma leitura ao vivo. Contornos do IBGE.",
          "volumes for 2025 that water utilities reported to SINISA, the federal sanitation information system. The panel of a city covers the country, and the map covers Greater Vitória (Cesan) and Grande ABC (Sabesp and SAESA), seven cities each. They are yearly figures, not a live reading. Outlines from IBGE.",
        ) +
        "</p><p>" +
        ext(
          "https://open-meteo.com/en/docs/marine-weather-api",
          t("Ondas na costa", "Coastal waves"),
        ) +
        ": " +
        t(
          "previsão do modelo Météo-France MFWAM, servida pela Open-Meteo (CC BY 4.0) e gerada com informações do E.U. Copernicus Marine Service. Não é aviso oficial. Os critérios são da Marinha: ressaca, ondas acima de 2,5 m atingindo a costa; mar grosso, 3,0 m ou mais em área costeira.",
          "forecast from the Météo-France MFWAM model, served by Open-Meteo (CC BY 4.0) and generated using E.U. Copernicus Marine Service Information. It is not an official warning. The criteria are the Brazilian Navy’s: storm surf (ressaca), waves above 2.5 m reaching the coast; rough sea (mar grosso), 3.0 m or more in coastal areas.",
        ) +
        "</p><p>" +
        ext(
          "https://open-meteo.com/en/docs/gfs-api",
          t("Vento e quedas de energia", "Wind and power outages"),
        ) +
        ": " +
        t(
          "previsão de rajadas do modelo NOAA GFS (gfs_seamless) para hoje, amanhã e depois de amanhã, servida pela Open-Meteo (CC BY 4.0) diretamente no navegador em 34 cidades de seis estados do Sul e Sudeste, comparada aos níveis por cidade de 2024 testados com dados da ANEEL. Hoje usa o nível de 24 h para que avisos ativos não desapareçam à meia-noite; a maioria dos avisos passa sem queda grande e a falta de aviso não indica segurança. Não dispara notificações por e-mail.",
          "today, tomorrow and day-after-tomorrow NOAA GFS (gfs_seamless) wind-gust forecast, served by Open-Meteo (CC BY 4.0) directly in the browser for 34 cities in six South and Southeast states, compared against per-city 2024 levels tested on ANEEL records. Today uses the 1-day level so active warnings do not disappear at midnight; most warnings pass without a large outage and no warning does not mean safety. Never triggers email alerts.",
        ) +
        "</p>";
    if (heatMode && heat)
      return dialog(t("Calor", "Heat"), heat.sources() + cloudCredit);
    if (us && gridMode && grid)
      return dialog(gridTitle(), "<p>" + gridSource() + "</p><p>" + t(
        "Traçados de 69 kV ou mais, com situação em serviço ou desconhecida no arquivo. Cobertura parcial. Os nomes são inferidos de linhas conectadas. Pontos sem nome recebem um número local. A empresa se refere à linha.",
        "Routes of 69 kV or higher marked in service or unknown in the archive. Coverage is incomplete. Endpoint names are inferred from connected lines. Numbers identify unnamed junctions locally. Owners refer to lines.",
      ) + "</p><p>" + gridNote() + "</p><p>" + fireNote() + "</p>");
    if (gridMode && grid)
      return dialog(
        gridTitle(),
        "<p>" +
          t(
            "O ONS cadastra as subestações e as linhas em operação na rede de transmissão, a partir de 230 kV. O cadastro informa os pontos de ligação, não o percurso.",
            "Brazil’s grid operator, ONS, registers substations and transmission lines in operation at 230 kV and above. The registry lists connection points, not routes.",
          ) +
          "</p><p>" +
          gridNote() +
          "</p><p>" +
          t(
            "Os focos vêm dos satélites usados pelo INPE. Comparamos a posição deles com as subestações e com ligações de até 80 km. Em ligações, é só um indício, porque o percurso real não é conhecido.",
            "Hotspots come from the satellites used by INPE. We compare their positions with substations and with connections up to 80 km long. For connections this is only a hint, because the real route is unknown.",
          ) +
          " " +
          ext("https://data.inpe.br/queimadas/dados-abertos/", "INPE") +
          "</p><p>" +
          fireNote() +
          "</p><p>" +
          t(
            "Ficam de fora linhas com coordenadas incoerentes ou com uma ponta sem localização, como em países vizinhos. A cobertura abaixo de 230 kV é parcial e não inclui ramais residenciais.",
            "Lines with inconsistent coordinates or an endpoint without a location, such as in neighboring countries, are omitted. Coverage below 230 kV is partial and excludes residential service lines.",
          ) +
          "</p><p>" +
          gridSource() +
          " · " +
          ext("https://dados.ons.org.br/dataset/subestacao", t("Subestações", "Substations")) +
          " · CC BY</p>" +
          cloudCredit,
      );
    if (plantMode && plants)
      return dialog(
        t("Usinas elétricas", "Generation data"),
        "<p>" +
          t(
            "O símbolo escuro indica indisponibilidade total no período informado. O triângulo indica redução, restrição ou dados a conferir. Não confirma apagão na região.",
            "A dark symbol marks reported full unavailability for the stated period. A triangle marks reductions, curtailment or inconsistent data. These reports cannot establish a local blackout.",
          ) +
          "</p><p>" +
          (us
            ? t(
                "A EIA informa indisponibilidade diária de capacidade nuclear. Os demais tipos não têm cobertura de indisponibilidade.",
                "EIA reports daily nuclear outages. Other U.S. technologies lack outage status.",
              )
            : t(
                "O ONS informa disponibilidade de parte das usinas. Destacamos reduções de pelo menos 20% e restrições eólicas e solares no último intervalo.",
                "ONS covers a subset of plants. We flag capacity reductions of at least 20% and wind or solar curtailments in the last interval.",
              )) +
          "</p>" +
          "<p>" +
          plantSources() +
          "</p><p>" +
          (us
            ? t(
                "A EIA publica mensalmente a geração líquida de parte das usinas térmicas e eólicas e, uma vez por ano, o total final das demais. A demanda horária é da região de operação.",
                "EIA reports monthly net generation for some thermal plants and wind farms, and a final annual total for most others. Hourly demand covers the balancing area.",
              )
            : t(
                "A ANEEL registra a potência instalada. O ONS informa geração por usina ou conjunto e demanda por região. Pequenas usinas abaixo de 1 MW aparecem com localização aproximada.",
                "ANEEL reports installed capacity. ONS reports generation by plant or group and demand by region. Locations below 1 MW are approximate.",
              )) +
          "</p><p>" +
          t(
            "Atualização diária conforme a publicação das fontes. Os ícones indicam a tecnologia da usina. A animação não indica operação em tempo real.",
            "Updated daily as sources publish. Animated icons show plant technology. They cannot establish current operating status.",
          ) +
          "</p>" +
          ext(
            "https://github.com/Tokens4Humanity/geowatch/blob/main/docs/SOURCES.md",
            t("Fontes e cobertura", "Sources and coverage"),
          ) +
          cloudCredit,
      );

    const line = (name, k, url) =>
      '<div class="utility">' +
      ext(url, name) +
      "<small>" +
      (condition(k) || t("Consulta", "Checked")) +
      " " +
      (data[k]?.at ? stamp(data[k].at) : "") +
      '</small><div data-trend="' +
      k +
      '"></div></div>';
    if (us) {
      usSources(line);
      loadTrends();
      return;
    }
    dialog(
      t("Fontes e cobertura", "Sources & coverage"),
      "<p>" +
        t(
          "O Geowatch consulta as fontes a cada 5 minutos com a página aberta. As imagens de satélite são de referência. Consulte os avisos oficiais em emergências.",
          "Geowatch checks sources every 5 minutes while open. Satellite imagery is a basemap. Follow official warnings in emergencies.",
        ) +
        "</p>" +
        line(
          "INPE · " + title("fire"),
          "fire",
          "https://data.inpe.br/queimadas/dados-abertos/",
        ) +
        "<p>" +
        t(
          "Detecções em 24 h agrupadas por município, na posição do último foco. Aproxime para ver mais pontos.",
          "24h detections grouped by municipality at the latest hotspot. Zoom for more points.",
        ) +
        "</p>" +
        line(
          t(
            "Serviço Geológico do Brasil (SGB)",
            "Geological Survey of Brazil (SGB)",
          ),
          "river",
          "https://sace.sgb.gov.br/",
        ) +
        "<p>" +
        t(
          "Abra uma estação para consultar o nível e as cotas de referência disponíveis.",
          "Select a station for its level and available local thresholds.",
        ) +
        "</p>" +
        "<p>" +
        ext(
          "https://portal1.snirh.gov.br/server/rest/services/dados_abertos/Hidrografia/MapServer",
          "ANA · Hidrografia",
        ) +
        " · " +
        ext(
          "https://www.openstreetmap.org/copyright",
          "© OpenStreetMap contributors",
        ) +
        " (" +
        ext("/channels.json", "ODbL") +
        ") · " +
        t(
          "Trechos de até 5 km para cada lado da estação em alerta ou acima da média dos 7 dias anteriores. O traçado não delimita a inundação.",
          "Up to 5 km either side of a gauge at alert stage or above its preceding 7-day mean. The line does not show flood extent.",
        ) +
        "</p>" +
        (data.rain
          ? line(
              "Centro Nacional de Monitoramento e Alertas de Desastres Naturais - CEMADEN/MCTI",
              "rain",
              "https://www.gov.br/cemaden/",
            ) +
            "<p>" +
            (rainFailed(1) ? rainFailed(1) + ". " : "") +
            (data.rain.dry
              ? rainGauges(data.rain) +
                t(
                  " com leitura nas últimas 2 horas · ",
                  " with a reading in the last 2 hours · ",
                ) +
                num(data.rain.dropped || 0) +
                t(
                  " ficaram fora por leitura antiga ou inválida · leituras fora dos totais por código de qualidade não documentado: ",
                  " were left out for an old or invalid reading · readings left out of the totals for an undocumented quality code: ",
                ) +
                num(data.rain.flagged || 0) +
                ". "
              : "") +
            t(
              "Dados da Rede Observacional do CEMADEN/MCTIC, lidos da Plataforma de Entrega de Dados a cada 5 a 6 minutos com a conta do operador. As gotas indicam chuva registrada na última hora. Aproxime o mapa para ver mais pluviômetros ou abra a lista para consultar as últimas 3 horas. Um pluviômetro com relógio adiantado tem a hora contada até sua última leitura. Se parte da rede para, os totais ali podem ficar baixos por até cerca de 95 minutos antes de a fonte aparecer como parcial. A fonte usa UTC e o mapa mostra BRT. Sem pluviômetro não há informação. ",
              "Dados da Rede Observacional do CEMADEN/MCTIC, read from its data delivery platform every 5 to 6 minutes with the operator’s account. Raindrops show rainfall recorded in the past hour. Zoom in for more gauges or open the list for three-hour totals. A gauge whose clock runs ahead has its hour counted up to its last reading. If part of the network stops, totals there can be too low for up to about 95 minutes before the source is shown as partial. The source uses UTC and the map shows BRT. No gauge means no information. ",
            ) +
            ext(
              "https://ped.cemaden.gov.br/",
              t("Plataforma de Entrega de Dados", "CEMADEN data platform"),
            ) +
            "</p>"
          : "") +
        line(
          "Defesa Civil · CAP",
          "alert",
          "https://idapfile.mdr.gov.br/idap/api/rss/cap",
        ) +
        "<p>" +
        t(
          "Avisos públicos vigentes com polígonos. O feed oficial retira cada aviso cerca de 12 horas após o envio. O Geowatch mantém no mapa os que ainda estão na validade e indica isso no aviso.",
          "Active public warnings with polygons. Official messages remain in Portuguese. The official feed drops each warning about 12 hours after it is sent. Geowatch keeps those still in force on the map and says so on the warning.",
        ) +
        "</p>" +
        "<h2>" +
        title("power") +
        "</h2>" +
        power
          .map((k) =>
            line(
              k === "cpfl"
                ? "CPFL · RGE"
                : k === "copel"
                  ? "Copel"
                  : "Enel " + k.toUpperCase(),
              k,
              directory.find((d) => d[3] === k)[2],
            ),
          )
          .join("") +
        "<p>" +
        t(
          "CPFL e RGE usam totais emergenciais por bairro. Copel inclui só interrupções confirmadas não programadas. A Enel informa o total sem luz. Ocorrências identificadas como rurais ficam fora do mapa e dos alertas. Ausência de marcadores não indica serviço normal.",
          "CPFL and RGE use neighborhood emergency counts. Copel includes confirmed unplanned interruptions only. Enel reports all affected customers. Reports identified as rural are excluded from map alerts and emails. Missing markers do not imply normal service.",
        ) +
        '</p><button class="text" id="browse">' +
        t("Ver distribuidoras", "Browse utilities") +
        "</button><p>" +
        ext(
          "https://www.gov.br/aneel/pt-br/centrais-de-conteudos/relatorios-e-indicadores/distribuicao/ranking-de-continuidade/2025",
          "ANEEL",
        ) +
        " · " +
        ext(
          "https://servicodados.ibge.gov.br/api/docs/malhas?versao=3",
          "IBGE",
        ) +
        " · " +
        ext(
          "https://github.com/kelvins/municipios-brasileiros",
          t("Municípios", "Cities"),
        ) +
        " · " +
        ext("/licenses.txt", t("Licenças", "Licenses")) +
        "</p>" +
        cloudCredit,
    );
    $("#browse").onclick = utilities;
    loadTrends();
  }
  const postalLabel = us ? "ZIP Code" : "CEP";
  const signupError = (code) =>
    ({
      postal: t(
        "Confira o " + postalLabel + " e tente novamente.",
        "Check the " + postalLabel + " and try again.",
      ),
      lookup: t(
        "Não foi possível consultar a região. Tente novamente.",
        "Region lookup is unavailable. Try again shortly.",
      ),
      coverage: t(
        "Esta área ainda não tem cobertura.",
        "This area isn’t covered yet.",
      ),
      pin: t(
        "Escolha um ponto a até 15 km do centro indicado.",
        "Pick a point within 15 km of the suggested center.",
      ),
      review: t("Confira sua região novamente.", "Check your region again."),
      email: t(
        "Confira o e-mail. O domínio precisa receber mensagens.",
        "Check your email address. The domain must accept mail.",
      ),
      dns: t(
        "Não foi possível verificar o domínio agora.",
        "We couldn’t check the email domain. Try again shortly.",
      ),
      slow: t(
        "Muitas tentativas. Aguarde antes de tentar novamente.",
        "Too many attempts. Please wait before trying again.",
      ),
      topics: t("Escolha ao menos um alerta.", "Choose at least one alert."),
      inactive: t(
        "Esta inscrição não está mais ativa.",
        "This subscription is no longer active.",
      ),
      preferences: t(
        "Escolha um alerta e autorize o envio.",
        "Choose a topic and agree to email alerts.",
      ),
      quota: t(
        "Limite de envios atingido. Tente mais tarde.",
        "The sending limit has been reached. Try again later.",
      ),
      delivery: t(
        "Não foi possível enviar o código. Confira o e-mail e tente mais tarde.",
        "Couldn’t send the code. Check your email address and try again later.",
      ),
      paused: t(
        "O envio de e-mails está pausado.",
        "Email delivery is paused.",
      ),
      code: t(
        "O código não confere. Verifique os quatro dígitos.",
        "That code didn’t match. Check all four digits.",
      ),
      expired: t(
        "Código inválido ou vencido. Solicite outro.",
        "Code expired or locked. Request a new one.",
      ),
    })[code] ||
    t(
      "Não foi possível concluir. Tente novamente.",
      "Something went wrong. Please try again.",
    );
  async function signupAPI(action, data) {
    const res = await fetch("/api/signup/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(22000),
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error);
    return result;
  }
  function signupForm(heading, body, button, submit, after = "") {
    dialog(
      heading,
      '<form id="signup">' +
        body +
        '<p id="feedback" role="alert"></p><button class="primary" type="submit">' +
        button +
        "</button>" +
        after +
        "</form>",
    );
    const form = $("#signup"),
      feedback = $("#feedback"),
      go = form.querySelector(".primary");
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (go.disabled) return;
      const fd = new FormData(form);
      feedback.textContent = "";
      go.disabled = true;
      go.textContent = t("Aguarde…", "Please wait…");
      const current = () => form.isConnected && $("#dialog").open;
      try {
        await submit(fd, current);
      } catch (error) {
        if (current()) {
          feedback.textContent = signupError(error.message);
          feedback.scrollIntoView({ block: "nearest" });
        }
      } finally {
        go.disabled = false;
        go.innerHTML = button;
      }
    };
  }
  function topicChoices(region, topics) {
    const notes = {
      tornado: t(
        "Avisos com área definida no mapa",
        "Warnings with mapped areas covering your pin",
      ),
      fire: t("Detecções a até 5 km", "Detections within 5 km"),
      river: t(
        "Cota de inundação a até 5 km",
        "Gauges at flood stage within 5 km",
      ),
      power:
        region.state === "PR"
          ? t(
              "Copel a até 1 km, exceto zona rural",
              "Copel within 1 km, rural reports excluded",
            )
          : region.cpfl
            ? t(
                "Bairro identificado pela CPFL ou RGE",
                "Neighborhood reported by CPFL or RGE",
              )
            : t("Sem cobertura local por enquanto", "No local coverage yet"),
    };
    return (
      "<fieldset><legend>" +
      t("Monitorar", "Monitor") +
      "</legend>" +
      region.topics
        .filter((k) => Object.hasOwn(notes, k))
        .map(
          (k) =>
            '<label class="choice">' +
            badge(k) +
            "<span>" +
            title(k) +
            "<small>" +
            notes[k] +
            '</small></span><input type="checkbox" name="topics" value="' +
            k +
            '" ' +
            (topics.includes(k) ? "checked" : "") +
            "></label>",
        )
        .join("") +
      "</fieldset>"
    );
  }
  function alertButton() {
    const label = access
      ? t("Alertas ativos", "Alerts active")
      : t("Receber alertas", "Get alerts");
    $("#subscribe").innerHTML = icon(access ? "check" : "bell", 19) + label;
    $("#bell").innerHTML = icon("bell") + (access ? icon("check", 13) : "");
    $("#bell").ariaLabel = label;
    $("#bell").title = label;
    for (const button of [$("#subscribe"), $("#bell")])
      button.classList.toggle("subscribed", !!access);
  }
  const alertSender = "<strong>alerts@geowatch.cc</strong>";
  function mailHelp() {
    return (
      '<p id="mailHelp">' +
      t("O remetente é ", "Look for mail from ") +
      alertSender +
      t(
        ". Se a mensagem estiver no spam ou lixo eletrônico, marque “Não é spam”. No trabalho, confira também a quarentena.",
        ". If it’s in spam or junk, choose “Not spam”. For work email, also check your organization’s quarantine.",
      ) +
      "</p>"
    );
  }
  function finishSignup(result, visible) {
    save(accessKey(result.country), result.access);
    if (result.country === country) {
      access = result.access;
      alertButton();
      if (!visible) {
        const notice = $("#subscriptionNotice");
        notice.textContent = t("Alertas ativos", "Alerts active");
        setTimeout(() => (notice.textContent = ""), 3000);
      }
    }
    if (!visible) return;
    dialog(
      t("E-mail confirmado", "Email confirmed"),
      '<p id="activationMessage">' +
        t(
          "Seus alertas estão ativos. Para ajudar a evitar que caiam no spam, adicione ",
          "Your alerts are active. To help keep them out of spam, add ",
        ) +
        alertSender +
        t(" aos seus contatos.", " to your contacts.") +
        '</p><button id="done" class="primary" aria-describedby="activationMessage">' +
        t("Concluir", "Done") +
        "</button>",
    );
    $("#done").onclick = () => $("#dialog").close();
    $("#done").focus();
  }
  function forget(key) {
    if (!key || key !== access) return;
    if (stored(accessKey(country)) === key) {
      try {
        localStorage.removeItem(accessKey(country));
      } catch {}
    }
    access = null;
    alertButton();
  }
  async function checkSubscription(show = false) {
    const key = access;
    if (!key) {
      if (show) signup();
      return;
    }
    const d = $("#dialog");
    if (show)
      dialog(
        t("Seus alertas", "Your alerts"),
        "<p>" + t("Carregando…", "Loading…") + "</p>",
      );
    const head = d.firstElementChild;
    const current = () =>
      show && d.open && d.firstElementChild === head && key === access;
    try {
      const info = await signupAPI("manage", { country, access: key });
      if (current()) editTopics(info, key);
    } catch (error) {
      const visible = current();
      if (error.message === "inactive") forget(key);
      if (visible) {
        dialog(
          t("Seus alertas", "Your alerts"),
          "<p>" +
            signupError(error.message) +
            '</p><button class="primary" id="retryAlerts">' +
            (access
              ? t("Tentar novamente", "Try again")
              : t("Receber alertas", "Get alerts")) +
            "</button>",
        );
        $("#retryAlerts").onclick = () => checkSubscription(true);
      }
    }
  }
  function editTopics(info, key) {
    const place = [info.area, info.city, info.state].filter(Boolean).join(", ");
    const postal = us
      ? info.postal
      : info.postal.slice(0, 5) + "-" + info.postal.slice(5);
    signupForm(
      t("Seus alertas", "Your alerts"),
      '<div class="areaName">' +
        esc(place) +
        '</div><div class="postcode">' +
        postalLabel +
        " " +
        esc(postal) +
        "</div>" +
        topicChoices(info, info.selected),
      t("Salvar alterações", "Save changes"),
      async (fd, current) => {
        const topics = fd.getAll("topics");
        if (!topics.length) throw Error("topics");
        try {
          await signupAPI("preferences", { country, access: key, topics });
        } catch (error) {
          if (error.message === "inactive") forget(key);
          throw error;
        }
        if (!current()) return;
        dialog(
          t("Alterações salvas", "Changes saved"),
          "<p>" +
            t(
              "Seus alertas foram atualizados.",
              "Your alert preferences have been updated.",
            ) +
            '</p><button id="done" class="primary">' +
            t("Concluir", "Done") +
            "</button>",
        );
        $("#done").onclick = () => $("#dialog").close();
      },
      '<button class="text secondary" type="button" id="stop">' +
        t("Cancelar inscrição", "Unsubscribe") +
        "</button>",
    );
    $("#stop").onclick = () => stopAlerts(info.removal, key);
  }
  window.addEventListener("storage", (e) => {
    if (e.key !== accessKey(country) && e.key !== null) return;
    access = stored(accessKey(country));
    alertButton();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkSubscription();
  });
  checkSubscription();
  function stopAlerts(removal, key) {
    signupForm(
      t("Cancelar alertas?", "Stop alerts?"),
      "<p>" +
        t(
          "Ao confirmar, você deixa de receber e-mails e exclui esta inscrição.",
          "This will stop emails and delete this subscription.",
        ) +
        "</p>",
      t("Cancelar e excluir", "Stop and delete"),
      async (_, current) => {
        await signupAPI("stop", { removal });
        if (key) forget(key);
        else checkSubscription();
        if (current())
          dialog(
            t("Alertas cancelados", "Alerts stopped"),
            "<p>" +
              t(
                "O link não está mais ativo.",
                "This subscription link is no longer active.",
              ) +
              "</p>",
          );
      },
    );
  }
  async function reviewLink(token) {
    const d = $("#dialog");
    dialog(
      t("Confirmar alertas", "Confirm alerts"),
      "<p>" + t("Verificando o link…", "Checking the link…") + "</p>",
    );
    const old = d.firstElementChild;
    try {
      const info = await signupAPI("review", { token });
      if (!d.open || old !== d.firstElementChild) return;
      const place = esc(
        [info.area, info.city, info.state].filter(Boolean).join(", "),
      );
      const code =
        info.country === "US"
          ? "ZIP Code " + info.postal
          : "CEP " + info.postal.slice(0, 5) + "-" + info.postal.slice(5);
      const selected = info.topics
        .filter((k) => k !== "alert")
        .map(
          (k) => '<div class="choice">' + badge(k) + esc(title(k)) + "</div>",
        )
        .join("");
      signupForm(
        t("Confirmar alertas", "Confirm alerts"),
        '<div class="areaName">' +
          place +
          '</div><div class="postcode">' +
          esc(code) +
          "</div><fieldset>" +
          selected +
          '</fieldset><p class="hint">' +
          t(
            "Confirme apenas se você solicitou estes alertas por e-mail.",
            "Only confirm if you requested these email alerts.",
          ) +
          "</p>",
        t("Ativar alertas", "Activate alerts"),
        async (_, current) => {
          const result = await signupAPI("activate", { token });
          finishSignup(result, current());
        },
        '<button class="text secondary" id="stop" type="button">' +
          t("Excluir solicitação", "Delete request") +
          "</button>",
      );
      $("#stop").onclick = () => stopAlerts(info.removal);
    } catch (error) {
      if (!d.open || old !== d.firstElementChild) return;
      if (error.message === "expired" && access) {
        dialog(
          t("Alertas ativos", "Alerts active"),
          "<p>" +
            t(
              "Este link expirou ou já foi usado. Você pode gerenciar seus alertas neste navegador.",
              "This link has expired or was already used. You can manage your active alerts in this browser.",
            ) +
            "</p>",
        );
        return;
      }
      dialog(
        t("Confirmar alertas", "Confirm alerts"),
        "<p>" +
          (error.message === "expired"
            ? t(
                "Este link expirou ou já foi usado. Se precisar, solicite outro código.",
                "This link has expired or has already been used. You can request a new code if needed.",
              )
            : signupError(error.message)) +
          '</p><button class="primary" id="freshCode">' +
          t("Nova solicitação", "New request") +
          "</button>",
      );
      $("#freshCode").onclick = signup;
    }
  }
  function confirmationHash() {
    const match = location.hash.match(
      /^#(confirm|stop)\/([a-f0-9]{48}|[a-f0-9]{64})$/,
    );
    if (!match) return;
    history.replaceState(null, "", location.pathname + location.search);
    if (match[1] === "stop") stopAlerts(match[2]);
    else reviewLink(match[2]);
  }
  confirmationHash();
  window.addEventListener("hashchange", confirmationHash);
  function signup() {
    const draftKey = us ? "geowatch.us.alerts" : "geowatch.alerts";
    const draft = stored(draftKey);
    let region,
      payload,
      point,
      post = draft?.zip || "",
      email = draft?.email || "",
      topics;
    const regionName = () =>
      esc([region.area, region.city, region.state].filter(Boolean).join(", "));
    const postcode = () =>
      us
        ? region.postal
        : region.postal.slice(0, 5) + "-" + region.postal.slice(5);
    function findRegion() {
      signupForm(
        t("Alertas por e-mail", "Email alerts"),
        "<p>" +
          t(
            "Qual região você quer acompanhar?",
            "Which area would you like to monitor?",
          ) +
          "</p><label>" +
          postalLabel +
          '<input name="zip" type="text" inputmode="numeric" autocomplete="postal-code" required pattern="' +
          (us ? "[0-9]{5}" : "[0-9]{5}-?[0-9]{3}") +
          '" title="' +
          (us ? "10001" : "01310-100") +
          '" placeholder="' +
          (us ? "10001" : "01310-100") +
          '" value="' +
          esc(post) +
          '"></label>',
        icon("pin", 19) + t("Ver região", "Find area"),
        async (fd, current) => {
          post = fd.get("zip").trim();
          region = await signupAPI("region", { country, postal: post });
          if (!current()) return;
          point = [region.lat, region.lng];
          // If the server only resolved a city, try the public CORS endpoint
          // from this browser. Never send the mailbox or adjusted pin.
          if (!us && region.approx && /^\d{8}$/.test(region.postal)) {
            try {
              const res = await fetch(
                "https://cep.awesomeapi.com.br/json/" + region.postal,
                {
                  credentials: "omit",
                  referrerPolicy: "no-referrer",
                  redirect: "error",
                  signal: AbortSignal.timeout(3500),
                },
              );
              if (res.ok) {
                const address = await res.json();
                const candidate = [Number(address.lat), Number(address.lng)];
                if (
                  address.cep === region.postal &&
                  String(address.city_ibge) === region.id &&
                  candidate.every(Number.isFinite) &&
                  L.latLng(point).distanceTo(candidate) < 14950
                ) {
                  point = candidate;
                  region.approx = false;
                }
              }
            } catch {}
          }
          if (current()) checkRegion();
        },
        draft?.email
          ? '<button type="button" class="text secondary" id="remove">' +
              t("Excluir rascunho local", "Delete local draft") +
              "</button>"
          : "",
      );
      if ($("#remove"))
        $("#remove").onclick = () => {
          save(draftKey, null);
          signup();
        };
    }
    function checkRegion() {
      signupForm(
        t("Confirme a região", "Confirm your area"),
        '<div class="areaName">' +
          regionName() +
          '</div><div class="postcode">' +
          postalLabel +
          " " +
          postcode() +
          "</div>" +
          '<div id="pinMap" aria-label="' +
          t("Ponto de monitoramento", "Monitoring point") +
          '"></div>' +
          '<p class="hint">' +
          (region.approx
            ? t(
                "Só temos uma referência da cidade. Arraste o mapa até o local desejado antes de confirmar.",
                "We only have a city reference point. Move the map to your area before confirming.",
              )
            : t(
                "O ponto é aproximado. Arraste o mapa para centralizar a área que você quer monitorar.",
                "The pin is approximate. Drag the map to center it on the area you want to monitor.",
              )) +
          "</p>",
        t("Usar este ponto", "Use this pin"),
        async () => {
          const c = mini.getCenter();
          if (c.distanceTo([region.lat, region.lng]) > 15000)
            throw Error("pin");
          point = [c.lat, c.lng];
          destroy();
          preferences();
        },
        '<button type="button" class="text secondary" id="editArea">' +
          t("Alterar ", "Change ") +
          postalLabel +
          "</button>",
      );
      const mini = L.map("pinMap", {
        scrollWheelZoom: false,
        attributionControl: false,
        zoomControl: false,
        minZoom: 9,
        maxZoom: 18,
      }).setView(point, us ? 12 : 14);
      L.control
        .zoom({
          zoomInTitle: t("Aproximar", "Zoom in"),
          zoomOutTitle: t("Afastar", "Zoom out"),
        })
        .addTo(mini);
      L.control.attribution({ prefix: false }).addTo(mini);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution:
          '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>',
      }).addTo(mini);
      mini.on("click", (e) => mini.panTo(e.latlng, { animate: false }));
      const d = $("#dialog");
      const destroy = () => {
        d.removeEventListener("close", destroy);
        mini.remove();
      };
      d.addEventListener("close", destroy);
      $("#editArea").onclick = () => {
        destroy();
        findRegion();
      };
    }
    function preferences() {
      signupForm(
        t("Seus alertas", "Your alerts"),
        '<button type="button" id="editPin" class="regionLink">' +
          icon("pin", 19) +
          "<span>" +
          regionName() +
          "<small>" +
          postalLabel +
          " " +
          postcode() +
          "</small></span>" +
          icon("chev", 17) +
          "</button>" +
          "<label>" +
          t("E-mail", "Email") +
          '<input autocomplete="email" type="email" name="email" required maxlength="254" value="' +
          esc(email) +
          '" placeholder="' +
          t("voce@exemplo.com", "you@example.com") +
          '"></label>' +
          topicChoices(region, topics ?? region.topics) +
          '<label class="permission"><input type="checkbox" name="consent" required><span>' +
          t(
            "Aceito receber a confirmação, um lembrete se necessário e os alertas escolhidos.",
            "I agree to receive a confirmation, one reminder if needed and the alerts I selected.",
          ) +
          "</span></label>" +
          '<input class="trap" name="website" tabindex="-1" aria-hidden="true" autocomplete="off">',
        t("Enviar código", "Send code"),
        async (fd, current) => {
          persist(fd);
          payload = {
            country,
            postal: region.postal,
            lat: point[0],
            lng: point[1],
            email,
            lang: en ? "en" : "pt",
            topics,
            consent: fd.has("consent"),
            website: fd.get("website"),
          };
          if (!topics.length) throw Error("preferences");
          const challenge = await signupAPI("start", payload);
          if (current()) verify(challenge);
        },
        "<details><summary>" +
          t("Como usamos seus dados", "How we use your data") +
          "</summary><p>" +
          t(
            "Mesmo sem confirmação, guardamos seu e-mail criptografado, região, ponto e temas até você excluir a solicitação ou cancelar. Este navegador poderá gerenciar a inscrição até você cancelar ou limpar os dados do site. Uma nova confirmação substitui as preferências deste país. Alertas dependem da cobertura e dos limites de envio. Consulte os canais oficiais em emergências.",
            "We keep your encrypted email, area, pin and topics even if you don’t confirm, until you delete the request or unsubscribe. This browser can manage the subscription until you unsubscribe or clear site data. Confirming again replaces your settings for this country. Coverage and delivery limits apply. Use official channels for emergencies.",
          ) +
          "</p></details>",
      );
      function persist(fd) {
        email = fd.get("email").trim();
        topics = fd.getAll("topics");
      }
      $("#editPin").onclick = () => {
        persist(new FormData($("#signup")));
        checkRegion();
      };
    }
    function verify(challenge) {
      if (challenge.queued) {
        dialog(
          t("Confirmação pendente", "Confirmation pending"),
          "<p>" +
            t(
              "Sua solicitação foi salva. O envio está pendente. Assim que possível, enviaremos um link para ",
              "Your request is saved. Delivery is pending. When possible, we’ll send a link to ",
            ) +
            "<strong>" +
            esc(email) +
            "</strong>. " +
            t(
              "Os alertas só começam após sua confirmação.",
              "Alerts start only after you confirm.",
            ) +
            "</p>" +
            mailHelp() +
            '<button id="done" class="primary">' +
            t("Concluir", "Done") +
            '</button><button class="text secondary" id="cancelPending">' +
            t("Excluir solicitação", "Delete request") +
            "</button>",
        );
        $("#done").onclick = () => $("#dialog").close();
        $("#cancelPending").onclick = async (e) => {
          const button = e.currentTarget;
          button.disabled = true;
          try {
            await signupAPI("cancel", { id: challenge.id });
            if (button.isConnected) $("#dialog").close();
          } catch {
            button.disabled = false;
            button.textContent = t(
              "Tentar excluir novamente",
              "Retry deletion",
            );
          }
        };
        return;
      }
      signupForm(
        t("Confirme seu e-mail", "Verify your email"),
        '<p id="codeInfo">' +
          t("Enviamos um código para ", "We sent a code to ") +
          "<strong>" +
          esc(email) +
          "</strong>. " +
          t(
            "O código vale por 10 minutos e o link por 24 horas.",
            "The code is valid for 10 minutes and the link for 24 hours.",
          ) +
          "</p>" +
          mailHelp() +
          "<label>" +
          t("Código de 4 dígitos", "4-digit code") +
          '<input id="otp" aria-describedby="codeInfo mailHelp" type="text" name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{4}" required maxlength="4" placeholder="0000"></label>',
        t("Confirmar e ativar", "Verify and activate"),
        async (fd, current) => {
          const result = await signupAPI("confirm", {
            id: challenge.id,
            code: fd.get("code"),
          });
          const visible = current();
          if (draft && visible) save(draftKey, null);
          finishSignup(result, visible);
        },
        '<div class="codeLinks"><button type="button" class="text" id="editMail">' +
          t("Editar e-mail", "Edit email") +
          '</button><button type="button" class="text" id="resend" disabled></button></div>',
      );
      $("#otp").focus();
      $("#editMail").onclick = preferences;
      const btn = $("#resend");
      const label = t("Reenviar", "Resend"),
        resendAt = Date.now() + 60000;
      const tick = () => {
        if (!btn.isConnected || !$("#dialog").open) return;
        const seconds = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
        btn.textContent = label + (seconds ? " (" + seconds + "s)" : "");
        btn.disabled = seconds > 0;
        if (seconds) setTimeout(tick, 1000);
      };
      tick();
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const next = await signupAPI("start", payload);
          if (btn.isConnected && $("#dialog").open) verify(next);
        } catch (e) {
          if (btn.isConnected) {
            $("#feedback").textContent = signupError(e.message);
            btn.disabled = false;
          }
        }
      };
    }
    findRegion();
  }
  $("#sources").onclick = sources;
  $("#subscribe").onclick = $("#bell").onclick = () => checkSubscription(true);
  $("#style").onclick = () => ($("#modes").hidden = !$("#modes").hidden);
  const overlays = {flood:toggleFlood, weather:toggleSky, risk:toggleRisk, inmet:toggleInmet, smoke:toggleSmoke, dams:toggleDams, loss:toggleLoss, waves:toggleWaves};
  $("#modes").onclick = (e) => {
    let m = e.target.closest("button")?.dataset.mode;
    if (!m) return;
    if (Object.hasOwn(overlays, m)) return overlays[m]().then(viewURL);
    if (m === "labels") labels = !labels;
    else {
      mode = m;
      imagery();
      borders();
    }
    $("#modes").hidden = true;
    top();
    draw();
  };
  $("#lang").onclick = () => {
    const active = en ? "en" : "pt";
    dialog(
      t("Escolha o idioma", "Choose a language"),
      [
        ["pt", "Português"],
        ["en", "English"],
      ]
        .map(
          ([id, name]) =>
            '<button class="select-country language" data-lang="' +
            id +
            '" aria-pressed="' +
            (active === id) +
            '" lang="' +
            id +
            '"><span aria-hidden="true">' +
            id.toUpperCase() +
            "</span>" +
            name +
            icon(active === id ? "check" : "chev", active === id ? 20 : 16) +
            "</button>",
        )
        .join(""),
    );
    all("[data-lang]").forEach(
      (b) =>
        (b.onclick = () => {
          const next = b.dataset.lang;
          $("#dialog").close();
          save("geowatch.lang", next);
          if (next === active) return;
          en = next === "en";
          top();
          main();
          draw();
        }),
    );
  };
  $("#brand").onclick = () => {
    if (plantMode || gridMode || heatMode) setView("alerts");
    enabled = new Set(types);
    rainKept = true;
    clear();
    fit();
  };
  function setupSheet() {
    const panel = $("#panel"),
      handle = $("#handle"),
      list = $("#main");
    const classes = document.body.classList;
    let drag,
      motion,
      suppressClick = false;
    const expanded = () => classes.contains("expanded");
    const height = () => panel.getBoundingClientRect().height;
    function settle(open, dismiss = false) {
      const from = height();
      motion?.cancel();
      motion = null;
      panel.style.height = "";
      panel.classList.remove("dragging");
      if (dismiss) clear();
      classes.toggle("expanded", open);
      if (open) readHeatWarnings();
      handle.setAttribute("aria-expanded", String(open));
      if (!open && !classes.contains("detail")) list.scrollTop = 0;
      const to = height();
      if (
        mobile() &&
        Math.abs(from - to) > 1 &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        motion = panel.animate(
          [{ height: from + "px" }, { height: to + "px" }],
          { duration: 220, easing: "cubic-bezier(.22,.8,.25,1)" },
        );
      }
    }
    function start(e, point) {
      suppressClick = false;
      if (!mobile() || e.target.closest("select,input,textarea")) return;
      const inList = list.contains(e.target);
      // Leave scrolling inside an open list to the browser. The handle
      // and the tab bar remain draggable at any scroll position.
      if (
        inList &&
        list.scrollTop > 1 &&
        (expanded() || classes.contains("detail"))
      )
        return;
      drag = {
        x: point.clientX,
        y: point.clientY,
        last: point.clientY,
        time: e.timeStamp,
        open: expanded(),
        initial: height(),
        inList,
        moving: false,
        velocity: 0,
      };
    }
    function move(e, point) {
      if (!drag) return;
      const dy = point.clientY - drag.y;
      if (!drag.moving) {
        if (Math.max(Math.abs(dy), Math.abs(point.clientX - drag.x)) < 5)
          return;
        if (
          Math.abs(dy) < Math.abs(point.clientX - drag.x) ||
          (drag.open && drag.inList && dy < 0) ||
          (!drag.open && !classes.contains("detail") && dy > 0)
        ) {
          drag = null;
          return;
        }
        drag.moving = true;
        motion?.cancel();
        panel.classList.add("dragging");
        // Measure the actual snap points, including the bottom safe area.
        classes.remove("expanded");
        drag.low = height();
        classes.add("expanded");
        drag.high = height();
        if (!drag.open && classes.contains("detail") && dy > 0) {
          drag.dismiss = true;
          drag.low = Math.min(
            drag.low,
            (plant ? 199 : us ? 215 : 212) +
              parseFloat(getComputedStyle(panel).paddingBottom),
          );
          classes.remove("expanded");
        }
      }
      if (e.cancelable) e.preventDefault();
      const elapsed = e.timeStamp - drag.time;
      if (elapsed > 0) drag.velocity = (point.clientY - drag.last) / elapsed;
      drag.last = point.clientY;
      drag.time = e.timeStamp;
      const current = Math.max(
        drag.low,
        Math.min(drag.high, drag.initial - dy),
      );
      panel.style.height = current + "px";
    }
    function end(e, cancel = false) {
      const d = drag;
      drag = null;
      if (!d?.moving) return;
      if (e.cancelable) e.preventDefault();
      suppressClick = true;
      const delta = d.last - d.y;
      const flick =
        e.timeStamp - d.time < 100 &&
        Math.abs(d.velocity) > 0.42 &&
        d.velocity * delta > 0;
      const commit = !cancel && Math.abs(delta) >= (flick ? 12 : 32);
      settle(commit ? delta < 0 : d.open, commit && d.dismiss && delta > 0);
    }
    panel.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length === 1) start(e, e.touches[0]);
        else end(e, true);
      },
      { passive: true },
    );
    panel.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches.length === 1) move(e, e.touches[0]);
      },
      { passive: false },
    );
    panel.addEventListener("touchend", (e) => end(e), { passive: false });
    panel.addEventListener("touchcancel", (e) => end(e, true));
    // Mouse and pen support for narrow windows and tablets.
    panel.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch" || e.button !== 0 || !e.isPrimary) return;
      start(e, e);
      if (drag) {
        drag.pointer = e.pointerId;
        // A fast swipe can leave the sheet before the very first move.
        e.target.setPointerCapture(e.pointerId);
      }
    });
    window.addEventListener("pointermove", (e) => {
      if (drag?.pointer !== e.pointerId) return;
      move(e, e);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
      window.addEventListener(type, (e) => {
        if (drag?.pointer === e.pointerId) end(e, type !== "pointerup");
      });
    }
    panel.addEventListener(
      "click",
      (e) => {
        if (suppressClick && e.detail) {
          e.preventDefault();
          e.stopPropagation();
        }
        suppressClick = false;
      },
      true,
    );
    const syncState = () =>
      handle.setAttribute("aria-expanded", String(expanded()));
    new MutationObserver(syncState).observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });
    syncState();
    handle.onclick = () => settle(!expanded());
    window.addEventListener("resize", (e) => {
      if (drag) end(e, true);
    });
  }
  setupSheet();
  document.addEventListener("click", (e) => {
    if (e.target === $("#dialog")) {
      let box = e.target.getBoundingClientRect();
      if (
        e.clientX < box.left ||
        e.clientX > box.right ||
        e.clientY < box.top ||
        e.clientY > box.bottom
      )
        e.target.close();
    }
    if (!e.target.closest("#mapTools")) $("#modes").hidden = true;
    if (!e.target.closest(".search")) $("#results").hidden = true;
    let btn = e.target.closest("[data-id]");
    if (btn) {
      $("#dialog").close();
      pick(items.find((a) => a.uid === btn.dataset.id));
    }
  });
  const query = $("#query"),
    results = $("#results");
  query.oninput = query.onfocus = () => {
    let s = fold(query.value);
    results.hidden = !s;
    if (!s) {
      results.replaceChildren();
      return;
    }
    if (plantMode) return plantSearch(s);
    if (gridMode) return gridSearch(s);
    let matches = Object.keys(cities)
      .filter((id) => fold(cityName(id)).includes(s))
      .sort(
        (a, b) =>
          fold(cityName(a)).indexOf(s) - fold(cityName(b)).indexOf(s) ||
          cities[b][3] - cities[a][3] ||
          cities[a][0].length - cities[b][0].length,
      )
      .slice(0, 7);
    results.innerHTML =
      matches
        .map(
          (id) =>
            '<button data-city="' +
            id +
            '">' +
            icon("pin", 17) +
            esc(cityName(id)) +
            "</button>",
        )
        .join("") ||
      "<p>" +
        (us
          ? t("Cidade não encontrada", "No city found")
          : t("Município não encontrado", "No municipality found")) +
        "</p>";
    all("#results [data-city]").forEach(
      (b) =>
        (b.onclick = () => {
          let id = b.dataset.city;
          pick({
            k: "city",
            name: cityName(id),
            lat: cities[id][1],
            lng: cities[id][2],
            uid: "city" + id,
            id,
          });
        }),
    );
  };
  query.onkeydown = (e) => {
    if (results.hidden) return;
    if (e.key === "Enter") $("#results button")?.click();
    if (e.key === "ArrowDown") $("#results button")?.focus();
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#dialog").open) {
      results.hidden = true;
      $("#modes").hidden = true;
      if (selected || plant || gridSite != null || heat?.place) clear();
    }
  });
  map.on("locationfound", (e) =>
    plantMode || gridMode
      ? map.setView(e.latlng, 10)
      : pick({
          k: "city",
          name: t("Minha localização", "My location"),
          uid: "here",
          lat: e.latlng.lat,
          lng: e.latlng.lng,
        }),
  );
  map.on("locationerror", () =>
    dialog(
      t("Localização indisponível", "Location unavailable"),
      "<p>" +
        t("Pesquise o nome do município.", "Try searching by municipality.") +
        "</p>",
    ),
  );
  // Only live polling reads bypass the device cache. Never trust a stale
  // response as proof that the upstream service is still down.
  async function getGauges(id) {
    const path = "/api/" + id;
    let feed = await get(path, "no-store");
    if (!feed.archived && (feed.backup || Date.now() - feed.at > 390000)) {
      try {
        feed = await get(path + "?recheck=1", "no-store");
      } catch {
        feed = { ...feed, delayed: true };
      }
    }
    return feed;
  }
  function combineGauges(parts, now = Date.now()) {
    const valid = parts.filter(
      (p) => Number.isFinite(p.at) && Array.isArray(p.rows),
    );
    const usable = valid.filter((p) => !p.archived && now - p.at < 86400000);
    if (!usable.length)
      return valid.length === parts.length
        ? { archived: true, at: Math.max(...valid.map((p) => p.at)), rows: [] }
        : { error: true };
    const gauges = new Map();
    for (const p of usable)
      for (const row of p.rows) {
        if (us && !(row.t > now - 86400000)) continue;
        const key = us ? row.id : row.q;
        if (!gauges.has(key) || row.t > gauges.get(key).t) gauges.set(key, row);
      }
    return {
      rows: [...gauges.values()],
      at: Math.min(...usable.map((p) => p.at)),
      partial: usable.length !== parts.length || usable.some((p) => p.partial),
      delayed: usable.some((p) => p.delayed || p.backup || now - p.at > 390000),
    };
  }
  function gaugeLabel(feed, now = Date.now()) {
    if (feed.archived) return t("Arquivo", "Archive");
    const count = riverCoverage(feed.rows);
    if (feed.delayed) {
      const minutes = Math.max(1, Math.floor((now - feed.at) / 60000));
      const age =
        minutes >= 60 ? Math.floor(minutes / 60) + " h" : minutes + " min";
      return count + " · " + t("há " + age, age + " ago");
    }
    return count + (feed.partial ? t(" · parcial", " · partial") : "");
  }
  let gaugeParts = [];
  async function refresh() {
    if (stream.signal.aborted || loading) return;
    loading = true;
    updateFooter();
    reportData = {};
    function renderFeed() {
      normalize();
      if (plantMode || gridMode || heatMode) return;
      if (!selected) document.body.classList.remove("detail");
      main();
      draw();
    }
    async function gauges() {
      const names = us ? ["usriver", "usrivermore"] : ["river"];
      gaugeParts = await Promise.all(
        names.map((name) => getGauges(name).catch(() => ({ error: true }))),
      );
      data.river = combineGauges(gaugeParts);
      flood?.render();
      renderFeed();
    }
    async function perimeters() {
      try {
        const feed = await get("/api/usfireperimeter", "no-store");
        feed.index = new Map(
          feed.rows.map((r) => [
            r.id,
            { ...r, rings: r.encoded.map((s) => decodeLine(s, 1000)) },
          ]),
        );
        data.perimeter = feed;
      } catch {
        data.perimeter = { error: true };
      }
      return true;
    }
    const outlines = us && perimeters();
    let zones;
    await Promise.all(
      feeds.map(async (k) => {
        if (k === "river") return gauges();
        try {
          data[k] = await get(
            !us && k === "alert"
              ? "/api/alert?format=delta"
              : "/api/" + (us ? "us" : "") + k,
            "no-store",
          );
          if (k === "quake")
            data[k].rows = data[k].rows.filter((row) => row.t > Date.now() - 86400000);
          if (us && k === "alert") await usAlerts(data[k]);
          if (k === "alert" && !us)
            for (const row of data[k].rows)
              if (row.encoded) {
                row.paths = row.encoded.map((s) => decodeLine(s, 1000));
                delete row.encoded;
              }
          if (data[k].backup && Date.now() - data[k].at > 86400000)
            data[k] = { error: true };
        } catch {
          data[k] = { error: true };
        }
        if (k === "rain") rainLayer();
        normalize();
        if (us && k === "alert")
          zones = loadZones(data[k]).then((added) => added && renderFeed());
        if (gridMode && grid && k === "fire") {
          main();
          draw();
        }
        if (plantMode || gridMode || heatMode) return;
        if (!selected) document.body.classList.remove("detail");
        main();
        draw();
      }),
    );
    if (await outlines) renderFeed();
    await zones;
    checked = Date.now();
    loading = false;
    updateFooter();
    readHeatWarnings();
    if (selected?.k === "river") {
      if (us) {
        loadStage(selected);
        loadForecast(selected);
      } else loadReport(selected);
    }
  }
  $("#refresh").onclick = () => {
    outageWarnFailedAt = 0;
    outageWarnMod?.reset();
    return plantMode
      ? loadPlants(true)
      : gridMode
        ? (loadGrid(), refresh())
        : heatMode
          ? heat
            ? heat.refresh()
            : loadHeat()
          : refresh();
  };
  new ResizeObserver(() => {
    map.invalidateSize({ pan: false });
    if (heatMode) heat?.resized();
    else if (plant) map.panTo(plants.wind?.farms[plant[0]]?.slice(1) || [plant[6], plant[7]], { animate: false });
    else if (!selected && !plantState && map.getZoom() < 6) fit(region);
    else if (selected) map.panTo(placeOf(selected), { animate: false });
    draw();
  }).observe($("#stage"));
  plantMode = entry.view === "plants";
  gridMode = entry.view === "grid";
  heatMode = entry.view === "heat" && !us;
  document.body.classList.toggle("plant-mode", plantMode || gridMode);
  top();
  main();
  draw();
  if (plantMode) loadPlants();
  if (gridMode) {
    if (+gridLevel >= 4) map.setView(us ? [33.75,-84.39] : [-23.55,-46.63], +gridLevel===4?7:9, {animate:false});
    loadGrid();
  }
  if (entry.overlay === "flood") toggleFlood().then(() => flood?.focus());
  else if (entry.overlay) overlays[entry.overlay]();
  const placesReady = Promise.all(
    (us
      ? ["usplaces", "usboundaries", "usoutline"]
      : ["cities", "states", "brazil", "directory"]
    ).map((k) => get("/" + k + ".json")),
  ).then((r) => {
    [cities, states, bounds, directory] = r;
    borders();
    return r;
  });
  if (heatMode) loadHeat();
  placesReady.then(() => {
    if (entry.city && cities[entry.city] && !plantMode && !gridMode && !heatMode && !selected) {
      const id = entry.city;
      pick({k:"city",id,uid:"city"+id,name:cityName(id),lat:cities[id][1],lng:cities[id][2]});
    }
    refresh();
    setInterval(() => {
      if (!document.hidden) refresh();
      if (
        !document.hidden &&
        plantMode &&
        Date.now() - lastPlantCheck > 1800000
      )
        loadPlants();
    }, 300000);
    setInterval(() => {
      if (
        plantMode &&
        plants?.reports.size &&
        Date.now() >= plants.nextExpiry
      ) {
        const before = plants.reports.size;
        indexPlantReports(plants);
        if (plants.reports.size !== before) {
          main();
          draw();
        }
      }
      if (
        data.river?.rows &&
        !data.river.archived &&
        Date.now() - data.river.at >= 86400000
      ) {
        data.river = combineGauges(gaugeParts);
        normalize();
        if (!plantMode && !gridMode && !heatMode) {
          if (!selected) document.body.classList.remove("detail");
          main();
          draw();
        }
      }
      const now = Date.now(), cutoff = now - 86400000;
      if (data.alert?.rows?.some((a) => a.end <= now) ||
          data.quake?.rows?.some((a) => a.t <= cutoff)) {
        if (data.alert?.rows)
          data.alert.rows = data.alert.rows.filter((a) => a.end > now);
        if (data.quake?.rows)
          data.quake.rows = data.quake.rows.filter((a) => a.t > cutoff);
        normalize();
        if (plantMode || gridMode || heatMode) return;
        if (!selected) document.body.classList.remove("detail");
        main();
        draw();
      }
    }, 15000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && Date.now() - checked > 300000) refresh();
      if (
        !document.hidden &&
        plantMode &&
        Date.now() - lastPlantCheck > 1800000
      )
        loadPlants();
    });
  });
})();
