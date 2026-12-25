(() => {
  const minute = 60000,
    hour = 60 * minute,
    ahead = 72,
    marine = "https://marine-api.open-meteo.com/",
    model = "meteofrance_wave",
    navy =
      "https://www.marinha.mil.br/chm/dados-do-smm-avisos-de-mau-tempo/avisos-de-mau-tempo",
    criteria =
      "https://www.gov.br/pt-br/servicos/obter-servicos-e-produtos-de-cartografia-e-meteorologia-marinha",
    directive =
      "https://www.weather.gov/media/directives/010_pdfs/pd01003020curr.pdf",
    nws = "https://api.weather.gov/alerts/active?",
    outlines =
      "https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1/query?",
    surf = ["High Surf Advisory", "High Surf Warning"],
    territories = /^(AS|FM|GU|MH|MP|PR|PW|VI)/,
    memory = {};
  let folded = null;
  const brPoints = [
    ["Oiapoque, AP", 4.6, -50.9],
    ["Amapá, AP", 2.1, -49.9],
    ["Salinópolis, PA", -0.45, -47.3],
    ["Bragança, PA", -0.75, -46.5],
    ["Cururupu, MA", -1.4, -44.7],
    ["São Luís, MA", -2.3, -44.0],
    ["Barreirinhas, MA", -2.35, -42.8],
    ["Parnaíba, PI", -2.7, -41.7],
    ["Jericoacoara, CE", -2.65, -40.5],
    ["Itapipoca, CE", -2.9, -39.4],
    ["Fortaleza, CE", -3.6, -38.45],
    ["Aracati, CE", -4.3, -37.6],
    ["Areia Branca, RN", -4.8, -36.9],
    ["Touros, RN", -5.0, -35.4],
    ["Natal, RN", -5.8, -35.05],
    ["João Pessoa, PB", -7.1, -34.7],
    ["Recife, PE", -8.05, -34.75],
    ["Maceió, AL", -9.7, -35.6],
    ["Aracaju, SE", -11.0, -36.9],
    ["Conde, BA", -11.95, -37.5],
    ["Salvador, BA", -13.1, -38.45],
    ["Ilhéus, BA", -14.8, -38.9],
    ["Porto Seguro, BA", -16.45, -38.9],
    ["Caravelas, BA", -17.8, -39.0],
    ["Linhares, ES", -19.6, -39.6],
    ["Vitória, ES", -20.35, -40.15],
    ["Itapemirim, ES", -21.1, -40.7],
    ["São João da Barra, RJ", -21.7, -40.9],
    ["Macaé, RJ", -22.4, -41.6],
    ["Cabo Frio, RJ", -23.05, -41.95],
    ["Rio de Janeiro, RJ", -23.05, -43.2],
    ["Angra dos Reis, RJ", -23.25, -44.3],
    ["Ubatuba, SP", -23.6, -45.0],
    ["Ilhabela, SP", -24.0, -45.2],
    ["Santos, SP", -24.1, -46.3],
    ["Iguape, SP", -24.8, -47.4],
    ["Paranaguá, PR", -25.65, -48.2],
    ["São Francisco do Sul, SC", -26.3, -48.4],
    ["Itajaí, SC", -26.95, -48.5],
    ["Florianópolis, SC", -27.65, -48.35],
    ["Laguna, SC", -28.55, -48.65],
    ["Torres, RS", -29.4, -49.6],
    ["Tramandaí, RS", -30.0, -50.0],
    ["Mostardas, RS", -31.2, -50.75],
    ["Rio Grande, RS", -32.25, -52.0],
    ["Santa Vitória do Palmar, RS", -33.6, -53.0],
    ["Fernando de Noronha, PE", -3.77, -32.25],
  ];
  // Keep the basins separate when interpolating between offshore samples.
  const usPoints = [
    ["Cape Flattery, WA", 48.32, -124.94, "Pacific"],
    ["Westport, WA", 46.9, -124.38, "Pacific"],
    ["Cannon Beach, OR", 45.9, -124.18, "Pacific"],
    ["Newport, OR", 44.6, -124.33, "Pacific"],
    ["Coos Bay, OR", 43.3, -124.62, "Pacific"],
    ["Cape Blanco, OR", 42.8, -124.79, "Pacific"],
    ["Crescent City, CA", 41.7, -124.49, "Pacific"],
    ["Cape Mendocino, CA", 40.4, -124.68, "Pacific"],
    ["Point Arena, CA", 38.9, -123.98, "Pacific"],
    ["San Francisco, CA", 37.76, -122.81, "Pacific"],
    ["Monterey, CA", 36.6, -122.17, "Pacific"],
    ["Morro Bay, CA", 35.36, -121.18, "Pacific"],
    ["Point Conception, CA", 34.25, -120.66, "Pacific"],
    ["Ventura, CA", 34.13, -119.46, "Pacific"],
    ["Los Angeles, CA", 33.78, -118.64, "Pacific"],
    ["San Diego, CA", 32.68, -117.48, "Pacific"],
    ["South Padre Island, TX", 26.1, -96.92, "Gulf"],
    ["Corpus Christi, TX", 27.64, -96.85, "Gulf"],
    ["Matagorda, TX", 28.36, -95.84, "Gulf"],
    ["Galveston, TX", 29.08, -94.66, "Gulf"],
    ["Cameron, LA", 29.46, -93.32, "Gulf"],
    ["Vermilion Bay, LA", 29.22, -92.12, "Gulf"],
    ["Grand Isle, LA", 29, -90, "Gulf"],
    ["Venice, LA", 28.83, -89, "Gulf"],
    ["Gulfport, MS", 29.87, -88.92, "Gulf"],
    ["Gulf Shores, AL", 30.02, -87.7, "Gulf"],
    ["Destin, FL", 30.14, -86.44, "Gulf"],
    ["Cape San Blas, FL", 29.44, -85.42, "Gulf"],
    ["Cedar Key, FL", 28.88, -83.36, "Gulf"],
    ["Clearwater, FL", 27.97, -83.14, "Gulf"],
    ["Fort Myers, FL", 26.36, -82.28, "Gulf"],
    ["Key West, FL", 24.36, -81.8, "Gulf"],
    ["Key Largo, FL", 24.96, -80.15, "Atlantic"],
    ["Miami, FL", 25.76, -79.89, "Atlantic"],
    ["Fort Pierce, FL", 27.45, -80.04, "Atlantic"],
    ["Cape Canaveral, FL", 28.5, -80.28, "Atlantic"],
    ["Jacksonville, FL", 30.3, -81.1, "Atlantic"],
    ["Savannah, GA", 31.84, -80.56, "Atlantic"],
    ["Charleston, SC", 32.6, -79.65, "Atlantic"],
    ["Myrtle Beach, SC", 33.46, -78.58, "Atlantic"],
    ["Cape Lookout, NC", 34.4, -76.42, "Atlantic"],
    ["Cape Hatteras, NC", 35.19, -75.23, "Atlantic"],
    ["Virginia Beach, VA", 36.83, -75.68, "Atlantic"],
    ["Ocean City, MD", 38.34, -74.8, "Atlantic"],
    ["Rehoboth Beach, DE", 38.68, -74.81, "Atlantic"],
    ["Atlantic City, NJ", 39.27, -74.13, "Atlantic"],
    ["New York, NY", 40.32, -73.77, "Atlantic"],
    ["Montauk, NY", 40.86, -71.85, "Atlantic"],
    ["Block Island, RI", 41, -71.45, "Atlantic"],
    ["Nantucket, MA", 41.04, -69.9, "Atlantic"],
    ["Cape Cod, MA", 42, -69.63, "Atlantic"],
    ["Portsmouth, NH", 42.9, -70.36, "Atlantic"],
    ["Portland, ME", 43.46, -69.97, "Atlantic"],
    ["Bar Harbor, ME", 44.11, -68.1, "Atlantic"],
    ["Ketchikan, AK", 54.96, -133.37, "Alaska"],
    ["Sitka, AK", 56.95, -135.81, "Alaska"],
    ["Yakutat, AK", 59.26, -139.98, "Alaska"],
    ["Cordova, AK", 60, -145.6, "Alaska"],
    ["Seward, AK", 59.53, -149.16, "Alaska"],
    ["Kodiak, AK", 57.51, -151.99, "Alaska"],
    ["Sand Point, AK", 54.95, -160.4, "Alaska"],
    ["Unalaska, AK", 53.39, -166.4, "Alaska"],
    ["Kauaʻi, HI", 22.42, -159.49, "island"],
    ["North Shore, HI", 21.86, -158.06, "island"],
    ["Honolulu, HI", 21.1, -157.92, "island"],
    ["Maui, HI", 21.1, -156.24, "island"],
    ["Hilo, HI", 19.82, -154.82, "island"],
    ["Kona, HI", 19.62, -156.24, "island"],
  ];
  const islands = ["Fernando de Noronha, PE"];
  const wait = (n) => Math.min(2 ** (n - 1), 15) * minute;
  const read = async (url, signal, accept) => {
    const response = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
      ...(accept && { headers: { accept } }),
    });
    if (!response.ok) throw Error("HTTP " + response.status);
    return response.json();
  };
  const forecastAddress = (points = brPoints) =>
    marine +
    "v1/marine?" +
    new URLSearchParams({
      latitude: points.map((p) => p[1]).join(),
      longitude: points.map((p) => p[2]).join(),
      hourly: "wave_height,wave_period,wave_direction",
      models: model,
      cell_selection: "sea",
      timezone: "GMT",
      timeformat: "unixtime",
      forecast_hours: ahead + 6,
    });
  const parseForecast = (body, meta, points = brPoints) => {
    if (!Array.isArray(body) || body.length !== points.length)
      throw Error("Unexpected forecast");
    const run = meta?.last_run_initialisation_time * 1000;
    return {
      run: Number.isFinite(run) ? run : null,
      rows: points.map(([name, lat, lng, basin], i) => {
        const { latitude, longitude, hourly } = body[i] || {},
          near =
            Math.abs(latitude - lat) < 0.25 && Math.abs(longitude - lng) < 0.25,
          heights = near && hourly?.wave_height,
          times = hourly?.time;
        return {
          name,
          lat,
          lng,
          basin,
          hours:
            Array.isArray(heights) && Array.isArray(times)
              ? times
                  .map((time, n) => [
                    time * 1000,
                    heights[n],
                    hourly.wave_period?.[n],
                    hourly.wave_direction?.[n],
                  ])
                  .filter(
                    ([time, height]) =>
                      Number.isFinite(time) &&
                      Number.isFinite(height) &&
                      height >= 0,
                  )
              : [],
        };
      }),
    };
  };
  const rounded = (height) => Math.round(height * 10) / 10;
  const upcoming = (row, now) =>
    row.hours.filter(
      ([time]) => time > now - hour && time <= now + ahead * hour,
    );
  const peak = (row, now) => {
    const hours = upcoming(row, now);
    if (!hours.length) return { height: null, time: null, short: true };
    const [time, height] = hours.reduce((a, b) => (b[1] > a[1] ? b : a));
    return {
      height: rounded(height),
      time,
      short: hours.length < ahead - 6,
    };
  };
  const grade = (height) =>
    height == null
      ? "none"
      : height >= 3
        ? "rough"
        : height > 2.5
          ? "surge"
          : "below";
  const spells = (row, now) => {
    if (row.basin) return []; // Brazilian Navy thresholds only apply in Brazil.
    const found = [],
      hours = upcoming(row, now),
      last = hours.at(-1)?.[0];
    for (const [time, height] of hours) {
      if (rounded(height) <= 2.5) continue;
      const open = found.at(-1);
      if (open && time - open.end <= 3 * hour) {
        open.end = time;
        if (height > open.top) Object.assign(open, { top: height, at: time });
      } else found.push({ start: time, end: time, top: height, at: time });
    }
    return found.map(({ start, end, top, at }) => ({
      start,
      end,
      at,
      height: rounded(top),
      begun: start <= now,
      open: end === last,
    }));
  };
  const coastal = (feed, now) => {
    if (!feed) return null;
    if (!Array.isArray(feed.rows)) return -1;
    return feed.rows.filter(
      (a) =>
        a.end > now &&
        /ressaca|mar[eé]s? de tempestade/i.test(a.event + " " + a.text),
    ).length;
  };
  const surfAddress = () =>
    nws +
    new URLSearchParams({
      status: "actual",
      message_type: "alert,update",
      event: surf.join(),
    });
  const outlineAddress = () =>
    outlines +
    new URLSearchParams({
      where: "phenom='SU'",
      outFields: "cap_id",
      geometryPrecision: 3,
      maxAllowableOffset: 0.01,
      f: "geojson",
    });
  const parseSurf = (body, shapes, before) => {
    if (!Array.isArray(body?.features)) throw Error("Unexpected alerts");
    const rings = new Map(),
      known = (id) =>
        rings.get(id) || before?.rows.find((row) => row.id === id)?.rings || [];
    for (const { geometry, properties } of shapes?.features || []) {
      const parts =
        geometry?.type === "MultiPolygon"
          ? geometry.coordinates
          : geometry?.type === "Polygon"
            ? [geometry.coordinates]
            : [];
      rings.set(properties?.cap_id, [
        ...(rings.get(properties?.cap_id) || []),
        ...parts
          .filter((part) => part[0]?.length > 3)
          .map((part) => part.map((ring) => ring.map(([x, y]) => [y, x]))),
      ]);
    }
    return {
      partial: !!body.pagination?.next,
      rows: body.features
        .filter(({ properties: p }) =>
          p.geocode?.UGC?.some((code) => !territories.test(code)),
        )
        .map(({ properties: p }) => ({
          id: p.id,
          event: p.event,
          area: p.areaDesc || "",
          onset: Date.parse(p.onset || p.effective),
          end: Date.parse(p.ends || p.expires),
          what:
            p.description
              ?.match(/\* WHAT\s*\.\.\.([\s\S]*?)(?:\n\s*\n|$)/)?.[1]
              .replace(/\s+/g, " ")
              .trim() || "",
          office: p.senderName || "",
          rings: known(p.id),
        }))
        .filter((row) => surf.includes(row.event) && Number.isFinite(row.end)),
    };
  };
  const sources = {
    forecast: {
      every: hour,
      async load(signal, before, country) {
        const locations = country === "US" ? usPoints : brPoints;
        const [body, meta] = await Promise.all([
          read(forecastAddress(locations), signal),
          read(marine + "data/" + model + "/static/meta.json", signal).catch(
            () => null,
          ),
        ]);
        return parseForecast(body, meta, locations);
      },
    },
    notices: {
      every: 5 * minute,
      async load(signal, before) {
        const [body, shapes] = await Promise.all([
          read(surfAddress(), signal, "application/geo+json"),
          read(outlineAddress(), signal).catch(() => null),
        ]);
        return parseSurf(body, shapes, before);
      },
    },
  };
  const status = ({ country, data, failed, now }, t, num) => {
    if (!data)
      return failed
        ? t("indisponível", "unavailable")
        : t("carregando…", "loading…");
    const flags = [failed && t("atualização falhou", "update failed")];
    if (country === "US") {
      const rows = data.rows.filter((row) => row.end > now),
        warnings = rows.filter((row) => row.event === surf[1]).length;
      flags.push(
        data.partial && t("lista incompleta", "incomplete list"),
        rows.some((row) => !row.rings.length) &&
          t(
            "nem todos têm contorno no mapa",
            "not all are outlined on the map",
          ),
      );
      return [
        rows.length
          ? num(warnings) +
            t(" de perigo (warning) e ", " High Surf Warnings and ") +
            num(rows.length - warnings) +
            t(" de atenção (advisory) emitidos", " Advisories issued")
          : t(
              "nenhum aviso de ondas fortes emitido",
              "no high surf alerts issued",
            ),
        ...flags,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    const peaks = data.rows.map((row) => peak(row, now)),
      known = peaks.filter((p) => p.height != null),
      high = known.filter((p) => p.height > 2.5).length;
    if (!known.length) return t("indisponível", "unavailable");
    flags.push(
      peaks.some((p) => p.short) && t("incompleto", "incomplete"),
      data.run && now - data.run > 36 * hour && t("em atraso", "delayed"),
    );
    return [
      t(
        (high || "nenhum") +
          " de " +
          known.length +
          (high > 1 ? " pontos passam" : " pontos passa") +
          " de 2,5 m nas próximas 72 h",
        (high || "none") +
          " of " +
          known.length +
          " points above 2.5 m in the next 72 h",
      ),
      ...flags,
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const meters = (n, t) =>
    n.toLocaleString(t("pt-BR", "en-US"), {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  const clock = (time, t, zone) => {
    const part = (options) =>
      new Date(time).toLocaleString(t("pt-BR", "en-US"), {
        timeZone: zone,
        ...options,
      });
    return [
      part({ weekday: "short" }),
      part({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    ];
  };
  const range = ({ start, end, begun, open }, t, zone) => {
    const [day, from] = clock(start, t, zone),
      [last, to] = clock(end, t, zone);
    return (
      (begun ? t("agora", "now") : day + " " + from) +
      (open
        ? t(" até depois de ", " until after ") + last + " " + to
        : !begun && day === last && end - start < 24 * hour
          ? t(" às ", " to ") + to
          : t(" até ", " to ") + last + " " + to)
    );
  };
  const spellText = (spell, t) =>
    range(spell, t, "America/Sao_Paulo") +
    t(" · pico ", " · peak ") +
    meters(spell.height, t) +
    " m";
  const compass = (degrees, t) =>
    t("N NE L SE S SO O NO", "N NE E SE S SW W NW").split(" ")[
      Math.round((((degrees % 360) + 360) % 360) / 45) % 8
    ];
  const reading = ([, height, period, from], t, long) =>
    [
      t("agora ", "now ") + meters(height, t) + " m",
      Number.isFinite(period) &&
        (long ? t("período ", "period ") : "") + Math.round(period) + " s",
      Number.isFinite(from) && t("vem de ", "from ") + compass(from, t),
    ]
      .filter(Boolean)
      .join(" · ");
  const describePoint = (row, now, t, long = true) => {
    const { height, time } = peak(row, now),
      strong = spells(row, now);
    if (height == null)
      return [row.name, t("sem dado do modelo", "no model data")];
    return [
      row.name,
      reading(upcoming(row, now)[0], t, long),
      ...(strong.length
        ? strong.map(
            (spell) => "> " + meters(2.5, t) + " m: " + spellText(spell, t),
          )
        : [
            t("pico ", "peak ") +
              meters(height, t) +
              " m, " +
              clock(time, t, row.basin ? "UTC" : "America/Sao_Paulo").join(
                " ",
              ) +
              (row.basin ? " UTC" : ""),
          ]),
    ];
  };
  const surfName = (row, t) =>
    t(
      row.event === surf[1]
        ? "Perigo de ondas fortes (High Surf Warning)"
        : "Atenção para ondas fortes (High Surf Advisory)",
      row.event,
    );
  const surfTime = (row, now, t) =>
    range(
      { start: row.onset, end: row.end, begun: !(row.onset > now) },
      t,
      "UTC",
    ) + " UTC";
  const describeSurf = (row, now, t) => [
    surfName(row, t),
    row.area,
    surfTime(row, now, t),
    row.what,
    row.office,
  ];
  const official = (count, t, num) =>
    t("Defesa Civil: ", "Civil Defense: ") +
    (count == null
      ? t("carregando…", "loading…")
      : count < 0
        ? t("avisos indisponíveis", "alerts unavailable")
        : count
          ? num(count) +
            t(
              " em vigor citando ressaca",
              " active mentioning storm surf (ressaca)",
            )
          : t(
              "nenhum aviso em vigor cita ressaca",
              "no active alert mentions storm surf (ressaca)",
            )) +
    ".";
  const rhythm = (period) => period / 4;
  const wave = (kind, height, name = "") => {
    const swell = height == null ? 0 : Math.min(1.2 + height * 1.2, 5.5),
      line = (y) => {
        let path = "M-14 " + y;
        for (let x = -14; x < 42; x += 14) path += `q3.5 ${-swell} 7 0t7 0`;
        return '<path d="' + path + '"/>';
      };
    return (
      '<svg class="wave ' +
      kind +
      (name && " " + name) +
      '" width="28" height="16" viewBox="0 0 28 16" aria-hidden="true"><g>' +
      line(5.5) +
      line(11) +
      "</g></svg>"
    );
  };
  const moving = (hour) =>
    hour?.[1] != null && hour[2] > 0 && Number.isFinite(hour[3]);
  const spectrum = Array.from({ length: 10 }, (_, j) => 4 * 1.17 ** j);
  const ramp = (from, to, v) => {
    const part = Math.min(1, Math.max(0, (v - from) / (to - from)));
    return part * part * (3 - 2 * part);
  };
  const coastDistance = (dry, cols, rows, cell) => {
    const far = Float32Array.from(dry, (land) => (land ? 0 : 1e6)),
      pull = (k, x, y, sx, sy) => {
        const nx = x + sx,
          ny = y + sy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) return;
        const next = far[ny * cols + nx] + (sx && sy ? 1.414 : 1) * cell;
        if (next < far[k]) far[k] = next;
      };
    for (const side of [-1, 1])
      for (let n = 0; n < far.length; n++) {
        const k = side < 0 ? n : far.length - 1 - n,
          x = k % cols,
          y = (k - x) / cols;
        pull(k, x, y, side, 0);
        pull(k, x, y, 0, side);
        pull(k, x, y, side, side);
        pull(k, x, y, -side, side);
      }
    return far;
  };
  const refract = (path, cost, cols, rows) => {
    const at = (k, ok) => (ok ? path[k] : Infinity);
    for (let pass = 0; pass < 8; pass++) {
      const left = pass & 1,
        up = pass & 2;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const x = left ? cols - 1 - i : i,
            y = up ? rows - 1 - j : j,
            k = y * cols + x,
            n = cost[k];
          if (!n) continue;
          const a = Math.min(at(k - 1, x > 0), at(k + 1, x < cols - 1)),
            b = Math.min(at(k - cols, y > 0), at(k + cols, y < rows - 1)),
            low = Math.min(a, b);
          if (low === Infinity) continue;
          const next =
            Math.abs(a - b) >= n
              ? low + n
              : (a + b + Math.sqrt(2 * n * n - (a - b) ** 2)) / 2;
          if (next < path[k]) path[k] = next;
        }
    }
  };
  const settle = (path, cols) => {
    for (let pass = 0; pass < 4; pass++) {
      const before = path.slice();
      for (let k = 0; k < path.length; k++) {
        const known = before[k] !== Infinity;
        if (pass < 2 && !known) continue;
        if (pass > 1 && known) continue;
        const x = k % cols;
        let sum = known ? before[k] * 4 : 0,
          count = known ? 4 : 0;
        for (const next of [
          x && k - 1,
          x < cols - 1 && k + 1,
          k >= cols && k - cols,
          k + cols < path.length && k + cols,
        ])
          if (next !== false && before[next] < Infinity) {
            sum += before[next];
            count++;
          }
        if (count) path[k] = sum / count;
      }
    }
  };
  const swell = (spots, zoom, width, height, isLand) => {
    const cell = 6,
      cols = Math.ceil(width / cell) + 1,
      rows = Math.ceil(height / cell) + 1,
      total = cols * rows,
      degree = (256 * 2 ** zoom) / 360,
      reach = zoom >= 8 ? Math.max(230, degree * 0.4) : zoom >= 6 ? 150 : 74,
      shelf = Math.min(reach * 0.62, 260),
      dry = new Uint8Array(total),
      phase = new Float32Array(total * 4),
      sea = new Float32Array(total * 4);
    for (let k = 0; k < total; k++)
      dry[k] = isLand((k % cols) * cell, Math.floor(k / cols) * cell) ? 1 : 0;
    const coast = coastDistance(dry, cols, rows, cell),
      turns = [-0.06, 0, 0.06],
      live = spots.filter((spot) => moving(spot.hour)),
      ways = live.map(({ hour }) =>
        turns.map((turn) => {
          const way = ((hour[3] + 180) * Math.PI) / 180 + turn;
          return [Math.sin(way), -Math.cos(way)];
        }),
      ),
      begin = [[0, 0, 0]],
      chain = spots.filter((spot) => !spot.island),
      legs = [
        ...chain
          .slice(1)
          .flatMap((spot, i) =>
            chain[i].basin === spot.basin ? [[chain[i], spot]] : [],
          ),
        ...spots.filter((spot) => spot.island).map((spot) => [spot, spot]),
      ];
    for (let i = 1; i < live.length; i++) {
      const sx = live[i].x - live[i - 1].x,
        sy = live[i].y - live[i - 1].y;
      begin.push(
        turns.map(
          (_, d) =>
            begin[i - 1][d] +
            ((ways[i][d][0] + ways[i - 1][d][0]) * sx +
              (ways[i][d][1] + ways[i - 1][d][1]) * sy) /
              2,
        ),
      );
    }
    const isExposed = (k, [fx, fy]) => {
      const size = Math.hypot(fx, fy) || 1;
      let x = k % cols,
        y = Math.floor(k / cols);
      for (let step = 0; step < cols + rows; step++) {
        const next = [x - (fx / size) * 1.5, y - (fy / size) * 1.5],
          i = Math.round(next[0]),
          j = Math.round(next[1]);
        if (i < 0 || j < 0 || i >= cols || j >= rows) return true;
        if (coast[Math.round(y) * cols + Math.round(x)] < shelf) return false;
        [x, y] = next;
      }
      return true;
    };
    const paths = turns.map(() => new Float32Array(total).fill(Infinity)),
      plain = new Float32Array(total),
      cost = new Float32Array(total);
    for (let k = 0; k < total; k++) {
      if (dry[k] || coast[k] > reach + cell) continue;
      const x = (k % cols) * cell,
        y = Math.floor(k / cols) * cell;
      let near = Infinity,
        leg = legs[0],
        part = 0,
        over = 0;
      for (const next of legs) {
        const [p, q] = next,
          sx = q.x - p.x,
          sy = q.y - p.y,
          size = sx * sx + sy * sy || 1,
          raw = ((x - p.x) * sx + (y - p.y) * sy) / size,
          held = Math.min(1, Math.max(0, raw)),
          d = (x - p.x - sx * held) ** 2 + (y - p.y - sy * held) ** 2;
        if (d < near) {
          near = d;
          leg = next;
          part = held;
          over =
            (raw < 0 && (p === chain[0] || (p.basin && p.start))) ||
            (raw > 1 && (q === chain.at(-1) || (q.basin && q.end)))
              ? Math.abs(raw - held) * Math.sqrt(size)
              : 0;
        }
      }
      const [from, to] = leg,
        blend = ramp(0.3, 0.7, part),
        a = moving(from.hour) ? 1 - blend : 0,
        b = moving(to.hour) ? blend : 0,
        known = a + b,
        mix = (v) => (a && v(from) * a + (b && v(to) * b)) || (b && v(to) * b),
        weight =
          known *
          (1 - ramp(0, degree * 0.35, over)) *
          (1 - ramp(reach, reach + degree * 0.8, Math.sqrt(near))) *
          (1 - ramp(reach * 0.3, reach, coast[k]));
      if (!(weight > 0)) continue;
      const depth = Math.max(0, 1 - coast[k] / shelf),
        here = [0, 0, 0],
        flow = [0, 0];
      let share = 0;
      live.forEach((spot, i) => {
        const sx = x - spot.x,
          sy = y - spot.y,
          pull = 1 / (sx * sx + sy * sy + 144) ** 2;
        share += pull;
        flow[0] += pull * ways[i][1][0];
        flow[1] += pull * ways[i][1][1];
        for (let d = 0; d < 3; d++)
          here[d] +=
            pull * (begin[i][d] + ways[i][d][0] * sx + ways[i][d][1] * sy);
      });
      if (isExposed(k, flow))
        for (let d = 0; d < 3; d++) paths[d][k] = here[d] / share;
      plain[k] = here[1] / share;
      cost[k] = cell * (1 + (zoom >= 6 ? 1.3 : 0.8) * depth ** 1.4);
      sea.set(
        [
          weight,
          mix((spot) => spot.hour[2]) / known,
          mix((spot) => spot.hour[1]) / known,
          mix((spot) => ["below", "surge", "rough"].indexOf(spot.kind)) / known,
        ],
        k * 4,
      );
    }
    for (const path of paths) refract(path, cost, cols, rows);
    for (let k = 0; k < total; k++) {
      const late = paths[1][k] - plain[k];
      sea[k * 4] *= late < Infinity ? 1 - ramp(shelf, shelf * 2.2, late) : 0;
    }
    for (const path of paths) settle(path, cols);
    for (let k = 0; k < total; k++) {
      for (let d = 0; d < 3; d++)
        phase[k * 4 + d] = paths[d][k] < Infinity ? paths[d][k] : 0;
      phase[k * 4 + 3] = coast[k];
    }
    for (let pass = 0; pass < 2; pass++) {
      const before = sea.slice();
      for (let k = cols; k < total - cols; k++) {
        if (!dry[k] || before[k * 4]) continue;
        const next = [k - 1, k + 1, k - cols, k + cols].reduce((a, b) =>
          before[b * 4] > before[a * 4] ? b : a,
        );
        for (let d = 0; d < 4; d++) sea[k * 4 + d] = before[next * 4 + d];
      }
    }
    return { cell, cols, rows, phase, sea };
  };
  const vertex = `#version 300 es
in vec2 corner;
void main() { gl_Position = vec4(corner, 0.0, 1.0); }`;
  const fragment = `#version 300 es
precision highp float;
uniform highp sampler2D phase;
uniform highp sampler2D sea;
uniform sampler2D land;
uniform vec2 size;
uniform float cell;
uniform float scale;
uniform float plain;
uniform float surf;
uniform vec3 waves[10];
out vec4 ink;
vec4 grab(highp sampler2D map, vec2 at) {
  ivec2 last = textureSize(map, 0) - 1, i = ivec2(floor(at));
  vec2 f = at - vec2(i);
  return mix(
    mix(texelFetch(map, min(i, last), 0), texelFetch(map, min(i + ivec2(1, 0), last), 0), f.x),
    mix(texelFetch(map, min(i + ivec2(0, 1), last), 0), texelFetch(map, min(i + 1, last), 0), f.x),
    f.y);
}
float speck(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(speck(i), speck(i + vec2(1, 0)), f.x),
    mix(speck(i + vec2(0, 1)), speck(i + 1.0), f.x), f.y);
}
void main() {
  vec2 at = vec2(gl_FragCoord.x, size.y * scale - gl_FragCoord.y) / scale;
  vec4 local = grab(sea, at / cell);
  if (local.x < 0.01) discard;
  vec4 path = grab(phase, at / cell);
  float dry = texture(land, at / size).a, sum = 0.0, rise = 0.0, power = 0.0001;
  float period = max(local.y, 3.0);
  for (int j = 0; j < 10; j++) {
    float off = (waves[j].x - period) / (0.11 * period), a = exp(-0.5 * off * off);
    float turn = 6.2831853 * (path[j % 3] / waves[j].y - waves[j].z);
    float lean = turn + 0.5 * sin(turn);
    sum += a * cos(lean);
    rise += a * sin(lean);
    power += a * a;
  }
  float h = sum / sqrt(power), face = rise / sqrt(power);
  float force = clamp(0.45 + 0.22 * local.z, 0.0, 1.0);
  float tall = smoothstep(1.0, 3.2, local.z);
  float body = smoothstep(-0.3, 1.2, 0.55 * h + 0.75 * face);
  float hollow = smoothstep(0.0, 1.3, -0.45 * h - 0.75 * face);
  float grain = noise(at * 0.35 + vec2(0.0, waves[9].z)), patches = noise(at * 0.045);
  float alarm = clamp(local.w, 0.0, 1.0);
  float cap = smoothstep(0.62 - 0.12 * alarm, 1.1, h + 0.25 * (grain - 0.5))
    * mix(smoothstep(0.35, 0.8, patches + 0.25 * tall) * (0.15 + 0.7 * tall), 0.75 + 0.25 * patches, alarm);
  float wide = (5.0 + 4.5 * min(local.z, 4.0)) * surf + 2.0;
  float beach = (1.0 - smoothstep(wide * 0.35, wide, path.w - 2.0 + (grain - 0.5) * wide * 0.7));
  float wash = beach * (0.3 + 0.7 * smoothstep(-0.6, 0.9, h)) * (0.55 + 0.45 * grain);
  vec3 water = mix(vec3(0.38, 0.68, 0.8), vec3(0.2, 0.5, 0.7), plain);
  vec3 warn = mix(vec3(1.0, 0.74, 0.34), vec3(1.0, 0.45, 0.38), clamp(local.w - 1.0, 0.0, 1.0));
  vec3 tint = mix(water, warn, 0.22 * alarm);
  float light = (0.42 + 0.1 * tall) * body * force;
  float edge = min(0.9, (0.55 + 0.25 * alarm) * cap * force), white = min(0.9, edge + 0.8 * wash);
  vec3 froth = mix(vec3(0.95, 0.98, 1.0), warn, 0.8 * alarm * edge / max(white, 0.001));
  float shade = (0.5 + 0.1 * tall) * hollow * force * (1.0 - 0.7 * plain) * (1.0 - white);
  light *= 1.0 - white;
  float show = local.x * (1.0 - dry);
  ink = vec4(tint * light + froth * white + vec3(0.0, 0.06, 0.12) * shade,
    light + white + shade) * show;
}`;
  const painter = (canvas) => {
    const gl = canvas.getContext("webgl2", { antialias: false });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, code] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const corner = gl.getAttribLocation(program, "corner"),
      spot = (name) => gl.getUniformLocation(program, name);
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    ["phase", "sea", "land"].forEach((name, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      const filter = unit === 2 ? gl.LINEAR : gl.NEAREST;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(spot(name), unit);
    });
    return {
      lost: () => gl.isContextLost(),
      free: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
      fit(width, height, scale) {
        canvas.width = width * scale;
        canvas.height = height * scale;
        canvas.style.width = width + "px";
        canvas.style.height = height + "px";
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(spot("size"), width, height);
        gl.uniform1f(spot("scale"), scale);
      },
      load({ cell, cols, rows, phase, sea }, mask, plain) {
        [phase, sea].forEach((grid, unit) => {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA32F,
            cols,
            rows,
            0,
            gl.RGBA,
            gl.FLOAT,
            grid,
          );
        });
        gl.activeTexture(gl.TEXTURE2);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          mask,
        );
        gl.uniform1f(spot("cell"), cell);
        gl.uniform1f(spot("plain"), plain ? 1 : 0);
      },
      paint(time, stretch) {
        gl.uniform1f(spot("surf"), stretch / 5);
        gl.uniform3fv(
          spot("waves"),
          spectrum.flatMap((period, j) => [
            period,
            stretch * 8 * (period / 8) ** 1.1,
            ((time / rhythm(period)) % 1) + ((j * 0.618) % 1),
          ]),
        );
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  };
  const sea = (map) => {
    const pane = map.getPane("wavefield") || map.createPane("wavefield"),
      canvas = document.createElement("canvas"),
      still = matchMedia("(prefers-reduced-motion: reduce)"),
      pad = 90,
      brush = painter(canvas);
    let stretch = 1,
      frame = 0,
      last = 0,
      before = 0,
      pace = 16,
      ease = 0,
      box = [0, 0];
    const fit = () =>
      brush.fit(
        ...box,
        Math.min(devicePixelRatio || 1, 1.5) / (ease ? 2.5 : 1),
      );
    pane.style.zIndex = 440;
    pane.style.pointerEvents = "none";
    canvas.className = "wave-field";
    pane.append(canvas);
    const tick = (time) => {
      pace += (Math.min(time - (before || time), 200) - pace) / 30;
      before = time;
      if (pace > 45) {
        pace = 16;
        if (++ease === 1) fit();
      }
      if (ease < 2) frame = requestAnimationFrame(tick);
      if (time - last < 48) return;
      last = time;
      brush.paint(time / 1000, stretch);
    };
    const hide = () => canvas.classList.remove("shown");
    map.on("zoomstart", hide);
    return {
      draw(spots, land) {
        cancelAnimationFrame(frame);
        const zoom = map.getZoom(),
          view = map.getSize(),
          mask = document.createElement("canvas"),
          pen = mask.getContext("2d", { willReadFrequently: true });
        if (!brush || brush.lost() || zoom >= 13) return hide();
        mask.width = view.x + 2 * pad;
        mask.height = view.y + 2 * pad;
        pen.beginPath();
        for (const [ring] of land)
          ring.forEach(([lng, lat], i) => {
            const p = map.latLngToContainerPoint([lat, lng]);
            pen[i ? "lineTo" : "moveTo"](p.x + pad, p.y + pad);
          });
        pen.fill();
        const { data } = pen.getImageData(0, 0, mask.width, mask.height),
          field = swell(
            spots.map((spot) => ({
              ...spot,
              x: spot.x + pad,
              y: spot.y + pad,
            })),
            zoom,
            mask.width,
            mask.height,
            (x, y) =>
              x < mask.width &&
              y < mask.height &&
              data[(y * mask.width + x) * 4 + 3] > 127,
          );
        stretch = zoom >= 8 ? 4.6 : zoom >= 6 ? 3.4 : 2.1;
        box = [mask.width, mask.height];
        fit();
        brush.load(field, mask, map.getContainer().classList.contains("plain"));
        L.DomUtil.setPosition(
          canvas,
          map.containerPointToLayerPoint([-pad, -pad]),
        );
        canvas.classList.add("shown");
        brush.paint(performance.now() / 1000, stretch);
        before = 0;
        if (!still.matches && ease < 2) frame = requestAnimationFrame(tick);
      },
      remove() {
        cancelAnimationFrame(frame);
        map.off("zoomstart", hide);
        brush?.free();
        canvas.remove();
      },
    };
  };
  const chart = (row, now) => {
    const hours = upcoming(row, now),
      width = 168,
      floor = 40,
      top = Math.max(3.5, ...hours.map(([, height]) => height)),
      x = (time) =>
        Math.round((Math.max(0, time - now) / (ahead * hour)) * width * 10) /
        10,
      y = (height) => Math.round((floor - (height / top) * 36) * 10) / 10;
    let line = "",
      before = -Infinity;
    for (const [time, height] of hours) {
      line +=
        (time - before > 3 * hour ? "M" : "L") + x(time) + " " + y(height);
      before = time;
    }
    return (
      '<svg class="wave-chart" width="' +
      width +
      '" height="' +
      floor +
      '" viewBox="0 0 ' +
      width +
      " " +
      floor +
      '" aria-hidden="true">' +
      (row.basin
        ? ""
        : spells(row, now)
            .map(
              ({ start, end }) =>
                '<rect x="' +
                x(start) +
                '" y="0" width="' +
                Math.max(2, x(end) - x(start)) +
                '" height="' +
                floor +
                '"/>',
            )
            .join("") +
          '<path class="limit" d="M0 ' +
          y(2.5) +
          "H" +
          width +
          '"/>') +
      '<path d="' +
      line +
      '"/></svg>'
    );
  };
  const link = (url, text) =>
    '<a href="' +
    url +
    '" target="_blank" rel="noopener"><u>' +
    text +
    "</u></a>";
  window.geowatchWaves = (
    map,
    { t, esc, num, stamp, country, alerts, land, redraw },
  ) => {
    const us = country === "US",
      cached = (key) => (memory[key] ||= { data: null, due: 0, fails: 0 }),
      forecast = cached(country + "-forecast"),
      slot = us ? cached("US-notices") : forecast,
      jobs = [[forecast, sources.forecast]],
      busy = new Set(),
      taken = [],
      stop = new AbortController(),
      size = matchMedia("(min-width: 741px)"),
      pane = map.getPane("waves") || map.createPane("waves"),
      group = L.layerGroup().addTo(map),
      water = sea(map),
      node = document.createElement("div");
    if (us) jobs.push([slot, sources.notices]);
    let picked = null,
      drawn = "";
    pane.style.zIndex = 620;
    (map.getPane("wavearea") || map.createPane("wavearea")).style.zIndex = 450;
    node.id = "waves";
    node.innerHTML =
      '<button class="wave-fold"><strong class="wave-title"></strong><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><small class="wave-status" role="status"></small><div class="wave-periods"></div><div class="wave-legend"></div><small class="wave-urgent"></small><small class="wave-note"></small><small class="wave-links"></small><details><summary class="wave-summary"></summary><small class="wave-more"></small><small class="wave-credits"></small></details>';
    document.querySelector("#mapTools").before(node);
    const isFolded = () => folded ?? (us || !size.matches);
    node.querySelector(".wave-fold").onclick = () => {
      const isExpanded = node.classList.contains("open") || !isFolded();
      folded = isExpanded;
      if (isExpanded) picked = null;
      drawn = "";
      render();
    };
    async function load(target, source) {
      busy.add(target);
      try {
        const result = await source.load(stop.signal, target.data, country);
        if (stop.signal.aborted) return;
        target.data = result;
        target.fails = 0;
        target.due =
          Date.now() +
          (source === sources.notices &&
          result.rows.some((row) => !row.rings.length)
            ? minute
            : source.every);
        drawn = "";
      } catch {
        if (stop.signal.aborted) return;
        target.due = Date.now() + wait(++target.fails);
      } finally {
        busy.delete(target);
      }
      render();
      if (us) redraw();
    }
    function choose(row) {
      picked = row ? (row.id ?? row.name) : null;
      drawn = "";
      render();
    }
    function mark(list) {
      const view = map.getSize();
      list.forEach(({ row, at, kind, height, hour, value, about, card }, i) => {
        const p = map.latLngToContainerPoint(at),
          modelPoint = us && !!row.hours,
          overview = modelPoint && map.getZoom() < 6,
          // Shift labels out to sea at low zoom. A small dot stays on the sample.
          shift = { Pacific: -22, Atlantic: 24 }[row.basin] || 0,
          dx =
            overview && p.x >= 0 && p.x <= view.x
              ? Math.round(
                  Math.max(19 - p.x, Math.min(view.x - 19 - p.x, shift)),
                )
              : 0,
          dy = overview && row.basin === "Gulf" ? 16 : 0,
          label = { x: p.x + dx, y: p.y + dy },
          room =
            p.x > -40 &&
            p.y > -40 &&
            p.x < view.x + 40 &&
            p.y < view.y + 40 &&
            !taken.some(
              (q) =>
                Math.abs(q.x - label.x) <
                  (modelPoint
                    ? card
                      ? 104
                      : 54
                    : card
                      ? us
                        ? 208
                        : 76
                      : 32) &&
                Math.abs(q.y - label.y) <
                  (modelPoint ? 34 : card ? (us ? 48 : 40) : 24),
            );
        if (room) taken.push(label);
        const marker = L.marker(at, {
          pane: "waves",
          zIndexOffset: (room ? 1000 : 0) + list.length - i,
          icon: L.divIcon({
            className:
              "wave-point " +
              kind +
              (modelPoint ? " forecast" : "") +
              (room ? "" : " dot") +
              (picked === (row.id ?? row.name) ? " picked" : ""),
            iconSize: room ? [28, 16] : [5, 5],
            iconAnchor: room ? [14 - dx, 8 - dy] : [2, 2],
            html:
              (room && (dx || dy)
                ? `<i class="wave-sample" style="left:${12 - dx}px;top:${6 - dy}px"></i>`
                : "") +
              (!room
                ? ""
                : !modelPoint && moving(hour)
                  ? '<i class="wave-dot"></i>'
                  : wave(kind, height)) +
              (room && value
                ? (map.getZoom() >= 6 ? '<b class="wave-tag">' : "<b>") +
                  value +
                  "</b>"
                : "") +
              (room && card ? card() : ""),
          }),
        })
          .on("click", () => choose(row))
          .on("keypress", ({ originalEvent }) => {
            if (originalEvent.key !== "Enter") return;
            choose(row);
            node.querySelector(".wave-back")?.focus();
          })
          .addTo(group);
        marker.getElement().setAttribute("aria-label", about().join(". "));
        marker.getElement().dataset.row = row.id ?? row.name;
        if (!room || !card)
          marker.bindTooltip(() => about().map(esc).join("<br>"), {
            className: "wave-tip",
          });
      });
    }
    function drawPoints(now) {
      water.draw(
        forecast.data.rows.map((row, i, rows) => ({
          basin: row.basin,
          start: row.basin !== rows[i - 1]?.basin,
          end: row.basin !== rows[i + 1]?.basin,
          ...map.latLngToContainerPoint([row.lat, row.lng]),
          kind: us ? "below" : grade(peak(row, now).height),
          hour: upcoming(row, now)[0],
          island: row.basin === "island" || islands.includes(row.name),
        })),
        land(),
      );
      const close = map.getZoom() >= 6,
        full = map.getZoom() >= 8 && size.matches;
      mark(
        forecast.data.rows
          .map((row) => ({ row, ...peak(row, now) }))
          .sort((a, b) => (b.height ?? 9) - (a.height ?? 9))
          .map(({ row, height }) => ({
            row,
            at: [row.lat, row.lng],
            kind: us && height != null ? "below" : grade(height),
            height,
            hour: upcoming(row, now)[0],
            value:
              height == null
                ? "?"
                : us || close || height > 2.5
                  ? meters(height, t) +
                    (us || close ? " m" : "") +
                    (map.getZoom() >= 8 && moving(upcoming(row, now)[0])
                      ? "<small>" +
                        Math.round(upcoming(row, now)[0][2]) +
                        " s · " +
                        compass(upcoming(row, now)[0][3], t) +
                        "</small>"
                      : "")
                  : "",
            about: () => describePoint(row, Date.now(), t),
            card:
              full &&
              (() => {
                const [name, ...lines] = describePoint(row, now, t, false);
                return (
                  '<div class="wave-card"><strong>' +
                  esc(name) +
                  "<em>" +
                  t("modelo, 72 h", "model, 72 h") +
                  "</em></strong>" +
                  (height == null ? "" : chart(row, now)) +
                  lines
                    .map((line) => "<span>" + esc(line) + "</span>")
                    .join("") +
                  "</div>"
                );
              }),
          })),
      );
    }
    function drawSurf(now) {
      const list = [];
      for (const event of surf)
        for (const row of slot.data.rows) {
          if (row.event !== event || row.end <= now || !row.rings.length)
            continue;
          const strong = event === surf[1],
            color = strong ? "#ff7a6b" : "#ffc15e",
            about = () => describeSurf(row, Date.now(), t).slice(0, 3),
            boxes = row.rings.map((part) => L.latLngBounds(part[0])),
            span = (box) => box.getNorth() - box.getSouth();
          for (const part of row.rings)
            L.polygon(part, {
              pane: "wavearea",
              color: picked === row.id ? "#ffffff" : color,
              weight: picked === row.id ? 2 : 1,
              opacity: 0.8,
              dashArray: row.onset > now ? "4 4" : null,
              fillColor: color,
              fillOpacity: 0.22,
            })
              .bindTooltip(() => about().map(esc).join("<br>"), {
                sticky: true,
                className: "wave-tip",
              })
              .on("click", () => choose(row))
              .addTo(group);
          list.unshift({
            row,
            at: boxes.reduce((x, y) => (span(y) > span(x) ? y : x)).getCenter(),
            kind: strong ? "rough" : "surge",
            height: strong ? 3.4 : 2.6,
            about,
            card:
              map.getZoom() >= 7 &&
              size.matches &&
              (() =>
                '<div class="wave-card"><strong>' +
                esc(surfName(row, t)) +
                "</strong><span>" +
                esc(surfTime(row, now, t)) +
                "</span></div>"),
          });
        }
      mark(list);
    }
    function draw(now) {
      const key = [
        map.getZoom(),
        map.getCenter(),
        map.getSize(),
        picked,
        Math.floor(now / hour),
        slot.data?.rows.filter((row) => row.end > now).length,
        t("pt", "en"),
        map.getContainer().classList.contains("plain"),
        land().length,
      ].join();
      if (key === drawn) return;
      drawn = key;
      group.clearLayers();
      taken.length = 0;
      if (us && slot.data) drawSurf(now);
      if (forecast.data) drawPoints(now);
    }
    const tidy = (line) => esc(line).replace(/(\d) (?=m\b)/g, "$1&nbsp;");
    function detail(now) {
      if (!picked) return "";
      const row =
        forecast.data?.rows.find((r) => picked === r.name) ||
        slot.data?.rows.find((r) => picked === r.id && r.end > now);
      if (!row) return "";
      const [name, ...lines] = (
        row.hours ? describePoint(row, now, t) : describeSurf(row, now, t)
      ).filter(Boolean);
      return (
        '<button class="wave-back">' +
        (periods(now).length && !isFolded()
          ? t("Voltar aos períodos", "Back to periods")
          : t("Fechar detalhe", "Close detail")) +
        "</button><strong>" +
        esc(name) +
        "</strong>" +
        (row.hours?.length ? chart(row, now) : "") +
        lines.map((line) => "<p>" + tidy(line) + "</p>").join("")
      );
    }
    function periods(now) {
      if (!slot.data) return [];
      if (us)
        return slot.data.rows
          .filter((row) => row.end > now)
          .sort(
            (a, b) =>
              (b.event === surf[1]) - (a.event === surf[1]) ||
              a.onset - b.onset,
          )
          .map((row) => ({
            row,
            kind: row.event === surf[1] ? "rough" : "surge",
            name: row.area,
            lines: [surfTime(row, now, t)],
            at: row.rings[0] && L.latLngBounds(row.rings[0][0]).getCenter(),
          }));
      return slot.data.rows
        .map((row) => ({ row, found: spells(row, now) }))
        .filter(({ found }) => found.length)
        .sort((a, b) => a.found[0].start - b.found[0].start)
        .map(({ row, found }) => ({
          row,
          kind: grade(peak(row, now).height),
          name: row.name,
          lines: found.map((spell) => spellText(spell, t)),
          at: [row.lat, row.lng],
        }));
    }
    function list(found) {
      if (!found.length) return "";
      return (
        "<strong>" +
        (us
          ? t("Avisos oficiais por período", "Official alerts by period")
          : t(
              "Períodos previstos de onda forte",
              "Forecast periods of high waves",
            )) +
        "</strong>" +
        found
          .map(
            ({ kind, name, lines, at }, i) =>
              '<button data-wave="' +
              i +
              '"' +
              (at ? "" : " disabled") +
              ">" +
              wave(kind, 3, "key") +
              "<span><b>" +
              esc(name) +
              "</b>" +
              lines.map(tidy).join("<br>") +
              "</span></button>",
          )
          .join("")
      );
    }
    function panel(now) {
      const box = node.querySelector(".wave-periods"),
        found = periods(now),
        about = detail(now),
        html = about || list(found);
      node.classList.toggle("open", !!about);
      node.classList.toggle("small", about ? us || !size.matches : isFolded());
      node
        .querySelector(".wave-fold")
        .setAttribute("aria-expanded", !!about || !isFolded());
      if (box.dataset.html === html) return;
      box.dataset.html = html;
      box.innerHTML = html;
      box.scrollTop = 0;
      box.onclick = (e) => {
        const button = e.target.closest("button"),
          item = found[button?.dataset.wave];
        if (button?.className === "wave-back") {
          const from = picked;
          choose();
          return [...pane.children]
            .find((point) => point.dataset.row === from)
            ?.focus({ preventScroll: true });
        }
        if (!item?.at) return;
        choose(item.row);
        const zoom = Math.max(map.getZoom(), 8),
          shift = size.matches ? [0, 0] : [-80, -120];
        map.setView(
          map.unproject(map.project(item.at, zoom).add(shift), zoom),
          zoom,
        );
      };
    }
    function legend() {
      const key = (kind, height, text) =>
        "<span>" + wave(kind, height, "key") + text + "</span>";
      return us
        ? key("rough", 3.4, t("Perigo (warning)", "Warning")) +
            key("surge", 2.6, t("Atenção (advisory)", "Advisory")) +
            key("below", 1, t("Pico previsto em 72 h", "72h forecast peak"))
        : key(
            "rough",
            3.4,
            t("3,0 m ou mais: mar grosso", "3.0 m or more: rough sea"),
          ) +
            key(
              "surge",
              2.6,
              t("acima de 2,5 m: ressaca", "above 2.5 m: storm surf"),
            ) +
            key("below", 1, t("até 2,5 m", "up to 2.5 m")) +
            key("none", null, t("sem dado", "no data")) +
            '<span class="wave-motion">' +
            t(
              "O movimento segue a direção das ondas agora.",
              "Motion follows the direction of the waves now.",
            ) +
            "</span>";
    }
    function texts(now) {
      const isSmall = node.classList.contains("small");
      if (us)
        return {
          note: isSmall
            ? t("Azul · pico previsto em 72 h", "Blue · 72h forecast peak")
            : t(
                "Avisos oficiais do NWS, com o texto original em inglês. Sem aviso não quer dizer mar seguro.",
                "Official NWS alerts. No alert does not mean a safe sea.",
              ),
          urgent: !forecast.data
            ? forecast.fails
              ? t("Previsão indisponível", "Forecast unavailable")
              : t("Carregando previsão…", "Loading forecast…")
            : forecast.fails
              ? t("Falha ao atualizar previsão", "Forecast update failed")
              : forecast.data.run && now - forecast.data.run > 36 * hour
                ? t("Previsão atrasada", "Forecast delayed")
                : forecast.data.rows.some((r) => peak(r, now).short)
                  ? t("Previsão incompleta", "Incomplete forecast")
                  : "",
          links: link("https://www.weather.gov/marine/", "NOAA · NWS"),
          more: t(
            "O critério de altura varia por região. Azul indica previsão de modelo em metros. Horários da previsão em UTC.",
            "The height criterion varies by region. Blue shows model forecasts in meters. Forecast times are UTC.",
          ),
        };
      const run = slot.data?.run,
        count = coastal(alerts(), now),
        defense = official(count, t, num);
      return {
        note: isSmall
          ? t(
              "Previsão de modelo, não aviso oficial.",
              "Model forecast, not an official warning.",
            )
          : t(
              "Previsão de modelo, não aviso oficial. Até 2,5 m não quer dizer mar seguro.",
              "Model forecast, not an official warning. Up to 2.5 m does not mean a safe sea.",
            ),
        urgent: count ? defense : "",
        links:
          t("Os avisos da Marinha ficam em ", "The Navy’s warnings are at ") +
          link(navy, "marinha.mil.br"),
        more: [
          !count && defense,
          t(
            "Limites de 2,5 m e 3,0 m: critérios da Marinha para ressaca e mar grosso na costa. Horários de Brasília.",
            "The 2.5 m and 3.0 m limits are the Brazilian Navy’s criteria for storm surf and coastal rough sea. Times in Brasília time.",
          ),
          t(
            "Movimento: direção e período da hora atual, acelerado 4 vezes. A cor usa o pico de 72 h.",
            "Motion: direction and period of the current hour, 4 times faster. Color uses the 72 h peak.",
          ),
          run && t("Rodada do modelo: ", "Model run: ") + stamp(run) + ".",
        ]
          .filter(Boolean)
          .join(" "),
      };
    }
    function render() {
      if (!node.isConnected) return;
      const now = Date.now();
      if (!document.hidden)
        for (const [target, source] of jobs)
          if (!busy.has(target) && now >= target.due) load(target, source);
      draw(now);
      panel(now);
      const part = (name) => node.querySelector("." + name),
        write = (name, text) => {
          const line = part(name);
          if (line.textContent !== text) line.textContent = text;
        },
        { note, urgent, links, more } = texts(now);
      write("wave-title", t("Ondas na costa", "Coastal waves"));
      write(
        "wave-status",
        (us && !slot.data ? t("Avisos oficiais: ", "Official alerts: ") : "") +
          status(
            { country, data: slot.data, failed: slot.fails > 0, now },
            t,
            num,
          ),
      );
      write("wave-note", note);
      write("wave-urgent", urgent);
      write("wave-more", more);
      if (node.lang !== t("pt-BR", "en")) {
        node.lang = t("pt-BR", "en");
        part("wave-legend").innerHTML = legend();
        part("wave-links").innerHTML = links;
        part("wave-summary").textContent = t(
          "Critérios e fontes",
          "Criteria and sources",
        );
        part("wave-credits").innerHTML = us
          ? link(directive, "NWSI 10-320") +
            " · " +
            link(
              "https://open-meteo.com/en/docs/marine-weather-api",
              "Open-Meteo · Météo-France",
            )
          : link(criteria, t("Critérios da Marinha", "Navy criteria")) +
            " · " +
            link(
              "https://open-meteo.com/en/docs/marine-weather-api",
              "Open-Meteo · Météo-France",
            );
      }
    }
    const timer = setInterval(render, 10000);
    map.on("moveend resize", render);
    document.addEventListener("visibilitychange", render);
    render();
    return {
      render,
      labels() {
        draw(Date.now());
        return taken;
      },
      remove() {
        stop.abort();
        clearInterval(timer);
        map.off("moveend resize", render);
        document.removeEventListener("visibilitychange", render);
        water?.remove();
        group.remove();
        node.remove();
      },
    };
  };
  Object.assign(window.geowatchWaves, {
    coastal,
    describePoint,
    describeSurf,
    forecastAddress,
    grade,
    official,
    outlineAddress,
    parseForecast,
    parseSurf,
    peak,
    points: brPoints,
    usPoints,
    spells,
    spellText,
    status,
    surfAddress,
    swell,
    wait,
  });
})();
