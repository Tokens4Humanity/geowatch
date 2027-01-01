// The NOAA/NWS National Water Model's five-day maximum extent is a
// forecast over a window. The polygons have no observed stage or peak time.
const hour = 3600000,
  maxAge = 13 * hour, // six-hour cycles, typically 6½ hours to publication
  pilot = [-75.36, 38.37, -75.29, 38.41],
  service = "https://maps.water.noaa.gov/server/rest/services/nwm/mrf_nbm_5day_max_inundation_extent/MapServer/0/query";

export function area(view) {
  const box = [
    Math.max(view.getWest(), pilot[0]),
    Math.max(view.getSouth(), pilot[1]),
    Math.min(view.getEast(), pilot[2]),
    Math.min(view.getNorth(), pilot[3]),
  ];
  return box[0] < box[2] && box[1] < box[3] ? box : null;
}

function query(box) {
  return service + "?" + new URLSearchParams({
    where: "1=1",
    geometryType: "esriGeometryEnvelope",
    geometry: box.join(","),
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    returnGeometry: "true",
    outFields: "feature_id,reference_time,update_time",
    resultRecordCount: "100",
    f: "geojson",
  });
}

function polygon(rings) {
  return Array.isArray(rings) && rings.length && rings.every((ring) =>
    Array.isArray(ring) && ring.length >= 4 &&
    ring.every((p) => Array.isArray(p) && Number.isFinite(p[0]) &&
      Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90) &&
    ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]
  );
}

export function readExtent(data, now) {
  const rows = data?.features;
  if (data?.type !== "FeatureCollection" || data.error || !Array.isArray(rows))
    return { state: "failed" };
  if (data.exceededTransferLimit || rows.length > 100) return { state: "partial" };
  if (!rows.length) return { state: "empty" };
  const time = rows[0]?.properties?.reference_time;
  // This layer sends UTC model times without an offset.
  if (typeof time !== "string" || !/^\d{4}-\d\d-\d\d (00|06|12|18):00:00$/.test(time))
    return { state: "failed" };
  const run = Date.parse(time.replace(" ", "T") + "Z");
  if (!(run <= now) || new Date(run).toISOString().slice(0, 10) !== time.slice(0, 10))
    return { state: "failed" };
  if (now - run >= maxAge) return { state: "stale" };

  const unique = new Map();
  for (const row of rows) {
    const shape = row?.geometry, points = shape?.coordinates;
    if (row?.type !== "Feature" || row.properties?.reference_time !== time ||
        !(shape?.type === "Polygon" ? polygon(points) :
          shape?.type === "MultiPolygon" && Array.isArray(points) &&
          points.length && points.every(polygon)))
      return { state: "partial" };
    // Several distinct pieces of the same reach can share an ID.
    unique.set(JSON.stringify(row), row);
  }
  return { state: "ready", run, features: [...unique.values()] };
}

export function inundation(map, { t, stamp, num, gauge }) {
  const panel = document.createElement("div"),
    pane = map.getPane("inundation") || map.createPane("inundation"),
    renderer = L.canvas({ pane: "inundation" }),
    layer = L.geoJSON(null, {
      pane: "inundation", renderer, interactive: false, smoothFactor: 0,
      color: "#68f1ff", stroke: false, fillOpacity: 1,
    }).addTo(map),
    outline = L.rectangle([[pilot[1], pilot[0]], [pilot[3], pilot[2]]], {
      renderer, interactive: false, fill: false, color: "white",
      dashArray: "5 5", weight: 2,
    });
  panel.id = "inundation";
  panel.innerHTML = '<strong></strong><div role="status"></div><button></button>' +
    '<small></small><a href="https://water.noaa.gov/gauges/WLRM2"></a>' +
    '<a href="https://www.weather.gov/alerts"></a>' +
    '<a href="https://www.weather.gov/owp/operations">NOAA/NWS · NWM (NBM)</a>';
  const [title, status, visit, caution, station, alerts] = panel.children;
  for (const link of panel.querySelectorAll("a")) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  visit.onclick = () => map.setView([38.388889, -75.324444], 14, { animate: false });
  document.querySelector("#mapTools").before(panel);

  let current = { state: "loading" }, last, request, pending, moving = false;
  function render() {
    title.textContent = t("Inundação · Pocomoke", "Flood model · Pocomoke");
    visit.textContent = t("Ver Willards, Maryland", "View Willards, Maryland");
    visit.hidden = !["outside", "far"].includes(current.state);
    const message = current.state === "ready"
      ? t("Rodada ", "Run ") + stamp(current.run) + "\n" +
        t("Máximo até ", "Maximum through ") + stamp(current.run + 120 * hour)
      : {
          outside: t("Fora da área piloto.", "Outside the pilot area."),
          far: t("Aproxime o mapa para ver o piloto.", "Zoom in to see the pilot."),
          loading: t("Carregando o modelo…", "Loading the model…"),
          stale: t("Modelo desatualizado.", "Model run out of date."),
          partial: t("Dados incompletos.", "Incomplete model data."),
          empty: t("Sem área retornada.", "No extent returned."),
          failed: t("Modelo indisponível.", "Model unavailable."),
        }[current.state];
    // Keep an unchanged live region quiet when checking the age of the run.
    if (status.textContent !== message) status.textContent = message;
    caution.textContent = current.state === "ready"
      ? t(
          "Experimental. Azul = previsão de 5 dias. Tracejado = limite do piloto. A água pode ir além.",
          "Experimental. Blue shows the five-day forecast. Dashes mark the pilot boundary. Water may reach farther.",
        )
      : t("O modelo não descarta inundações.", "The model cannot rule out flooding.");
    const row = gauge(), age = Date.now() - row?.t;
    station.textContent = age >= 0 && age < 6 * hour && Number.isFinite(row?.stage)
      ? t("Medição WLRM2", "Observed at WLRM2") + " · " + num(row.stage) + " ft · " + stamp(row.t)
      : t("Consultar o posto WLRM2", "Check the WLRM2 gauge");
    alerts.textContent = t("Alertas oficiais do NWS", "Official NWS warnings");
  }

  function show(result, box) {
    current = result;
    layer.clearLayers();
    outline.remove();
    if (result.state === "ready") {
      // The service selects whole features intersecting the envelope.
      const [w, s, e, n] = box,
        a = map.latLngToLayerPoint([n, w]), b = map.latLngToLayerPoint([s, e]);
      pane.style.clipPath = `polygon(${a.x}px ${a.y}px, ${b.x}px ${a.y}px, ${b.x}px ${b.y}px, ${a.x}px ${b.y}px)`;
      layer.addData(result.features);
      outline.addTo(map);
    }
    render();
  }

  async function update() {
    if (moving || document.hidden || request) return;
    const box = area(map.getBounds());
    if (!box || map.getZoom() < 12)
      return show({ state: box ? "far" : "outside" });
    const url = query(box);
    if (last?.url === url && Date.now() < last.until)
      return show(last.result, box);

    show({ state: "loading" });
    const controller = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 15000);
    request = controller;
    let result;
    try {
      const response = await fetch(url, {
        credentials: "omit", referrerPolicy: "no-referrer", signal: controller.signal,
      });
      if (!response.ok) throw Error();
      result = response.status === 206
        ? { state: "partial" }
        : readExtent(await response.json(), Date.now());
    } catch {
      result = { state: "failed" };
    } finally {
      clearTimeout(timeout);
    }
    if (request !== controller) return;
    request = null;
    const until = Math.min(Date.now() + (result.state === "failed" ? 5 : 15) * 60000,
      result.run === undefined ? Infinity : result.run + maxAge);
    last = { url, result, until };
    show(result, box);
  }
  function stop() {
    clearTimeout(pending);
    request?.abort();
    request = null;
  }
  function startMove() {
    moving = true;
    stop();
    show({ state: "loading" });
  }
  function finishMove() {
    // Leaflet can emit only moveend when a phone rotates. Invalidate the
    // old request and its clip rectangle before reading the new bounds.
    if (!moving) startMove();
    moving = false;
    clearTimeout(pending);
    pending = setTimeout(update, 350);
  }
  function check() {
    if (document.hidden) {
      stop();
      show({ state: "loading" });
      return;
    }
    if (last?.until > Date.now() && current === last.result) return render();
    update();
  }
  map.on("movestart", startMove).on("moveend", finishMove);
  document.addEventListener("visibilitychange", check);
  const clock = setInterval(check, 60000);
  update();
  return {
    render,
    focus: visit.onclick,
    remove() {
      stop();
      clearInterval(clock);
      map.off("movestart", startMove).off("moveend", finishMove);
      document.removeEventListener("visibilitychange", check);
      outline.remove();
      layer.remove();
      renderer.remove();
      panel.remove();
    },
  };
}
