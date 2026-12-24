(() => {
  const minute = 60000,
    closest = 9,
    keep = 40,
    limit = 10000,
    service =
      "https://geoportal.sgb.gov.br/server/rest/services/gestaoterritorial/risco/MapServer",
    brazil = [-34, -74, 5, -33],
    fields =
      "objectid,uf,municipio,data_setor,tipolo_g1,tipolo_g2,tipolo_g3,grau_risco";
  const grades = {
    "Muito alto": { en: "Very high", color: "#e0218a", weight: 2.2 },
    Alto: { en: "High", color: "#a855f7", weight: 1.6 },
    Médio: { en: "Medium", color: "#c4b5fd", weight: 1.2 },
  };
  const processes = {
    Alagamento: "Urban flooding",
    Colapso: "Ground collapse",
    "Corrida de massa": "Debris flow",
    Deslizamento: "Landslide",
    Enchente: "High water",
    Enxurrada: "Flash flood",
    Erosão: "Erosion",
    "Expansão/Contração de argilas": "Swelling or shrinking clay",
    Inundação: "Flooding",
    "Movimento de dunas": "Moving dunes",
    Outros: "Other",
    Queda: "Rockfall",
    Rastejo: "Soil creep",
    Subsidência: "Subsidence",
    Tombamento: "Toppling",
  };
  const wait = (n) => Math.min(2 ** (n - 1), 15) * minute;
  const cells = ([south, west, north, east]) => {
    const found = [];
    for (
      let y = Math.max(brazil[0], Math.floor(south));
      y <= Math.min(brazil[2], Math.floor(north));
      y++
    )
      for (
        let x = Math.max(brazil[1], Math.floor(west));
        x <= Math.min(brazil[3], Math.floor(east));
        x++
      )
        found.push(y + "_" + x);
    return found;
  };
  const address = (cell) => {
    const [y, x] = cell.split("_").map(Number);
    return (
      service +
      "/0/query?" +
      new URLSearchParams({
        f: "geojson",
        where: "1=1",
        outFields: fields,
        geometry: [x, y, x + 1, y + 1].join(),
        geometryType: "esriGeometryEnvelope",
        spatialRel: "esriSpatialRelIntersects",
        inSR: 4326,
        outSR: 4326,
        geometryPrecision: 5,
        maxAllowableOffset: 0.0001,
        resultRecordCount: limit,
      })
    );
  };
  const parse = (body, now = Date.now()) => {
    if (!Array.isArray(body?.features)) throw Error("No sectors in response");
    const rows = [];
    for (const { geometry, properties: p } of body.features) {
      const rings = (
        geometry?.type === "MultiPolygon"
          ? geometry.coordinates.flat()
          : geometry?.type === "Polygon"
            ? geometry.coordinates
            : []
      )
        .filter(
          (ring) =>
            ring.length > 3 && ring.every((at) => at.slice(0, 2).every(Number.isFinite)),
        )
        .map((ring) => ring.map(([x, y]) => [y, x]));
      if (!rings.length || p?.objectid == null || !grades[p.grau_risco]) continue;
      const time = /^\d{4}-\d\d-\d\d$/.test(p.data_setor)
        ? Date.parse(p.data_setor + "T12:00:00Z")
        : NaN;
      rows.push({
        id: p.objectid,
        rings,
        grade: p.grau_risco,
        kinds: [
          ...new Set(
            [p.tipolo_g1, p.tipolo_g2, p.tipolo_g3]
              .map((s) => s?.trim())
              .filter(Boolean),
          ),
        ],
        city: (p.municipio || "").replace(/\s*\([A-Z]{2}\)$/, ""),
        uf: p.uf || "",
        time: time <= now ? time : null,
      });
    }
    return {
      rows,
      partial:
        rows.length < body.features.length ||
        body.features.length >= limit ||
        !!(body.exceededTransferLimit || body.properties?.exceededTransferLimit),
    };
  };
  const label = ({ near, total, pending, failed, partial }, t, num) => {
    if (!near)
      return t("aproxime o mapa para ver os setores", "zoom in to see sectors");
    if (pending && !total) return t("carregando…", "loading…");
    if (failed && !total) return t("indisponível", "unavailable");
    return [
      total
        ? total === 1
          ? t("1 setor nesta vista", "1 sector in view")
          : num(total) + t(" setores nesta vista", " sectors in view")
        : t("nenhum setor mapeado aqui", "no sectors mapped here"),
      pending && t("carregando…", "loading…"),
      (failed || partial) && t("incompleto", "incomplete"),
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const describe = (row, t, nice) => [
    (row.kinds.map((k) => t(k, processes[k] || k)).join(", ") ||
      t("Tipo não informado", "Type not reported")) +
      " · " +
      t("risco " + row.grade.toLowerCase(), grades[row.grade].en + " risk"),
    [nice(row.city), row.uf].filter(Boolean).join(", ") +
      " · " +
      (row.time
        ? t("levantado em ", "surveyed ") +
          new Intl.DateTimeFormat(t("pt-BR", "en-US"), {
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          }).format(row.time)
        : t("sem data de levantamento", "no survey date")),
  ];
  window.geowatchRisk = (map, { t, esc, nice, num }) => {
    const cache = new Map(),
      stop = new AbortController(),
      group = L.layerGroup().addTo(map),
      node = document.createElement("div");
    let timer, beside, picked;
    const place = () => {
      node.style.top = beside?.isConnected
        ? beside.offsetTop + beside.offsetHeight + 8 + "px"
        : "";
    };
    const sizes = new ResizeObserver(place);
    node.id = "risk";
    node.innerHTML =
      '<strong></strong><strong role="status"></strong><small></small><small></small><small></small><a href="' +
      service +
      '" target="_blank" rel="noopener"><u>SGB · Setorização de Risco</u></a>';
    document.querySelector("#mapTools").before(node);
    async function load(cell) {
      const slot = cache.get(cell) || { fails: 0 };
      cache.set(cell, slot);
      slot.pending = true;
      try {
        const response = await fetch(address(cell), {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.any([stop.signal, AbortSignal.timeout(20000)]),
        });
        if (!response.ok) throw Error("HTTP " + response.status);
        slot.data = parse(await response.json());
      } catch {
        slot.due = Date.now() + wait(++slot.fails);
      }
      slot.pending = false;
      if (!stop.signal.aborted) render();
    }
    function visible() {
      const view = map.getBounds();
      return cells([
        view.getSouth(),
        view.getWest(),
        view.getNorth(),
        view.getEast(),
      ]);
    }
    function trim(names) {
      for (const [cell, slot] of cache) {
        if (cache.size <= Math.max(keep, names.length)) return;
        if (slot.data && !names.includes(cell)) cache.delete(cell);
      }
    }
    function paint(names) {
      const view = map.getBounds(),
        found = new Map();
      group.clearLayers();
      for (const cell of names)
        for (const row of cache.get(cell)?.data?.rows || []) {
          row.bounds ||= L.latLngBounds(row.rings.flat());
          if (view.intersects(row.bounds)) found.set(row.id, row);
        }
      for (const grade of Object.keys(grades))
        for (const row of found.values()) {
          if (row.grade !== grade) continue;
          const { color, weight } = grades[grade],
            a = map.latLngToContainerPoint(row.bounds.getNorthWest()),
            b = map.latLngToContainerPoint(row.bounds.getSouthEast()),
            small = Math.max(b.x - a.x, b.y - a.y) < 7,
            style = {
              color: row.id === picked?.id ? "#ffffff" : color,
              weight: row.id === picked?.id ? 3 : weight,
              fillColor: color,
              fillOpacity: 0.32,
            };
          (small
            ? L.circleMarker(row.bounds.getCenter(), {
                ...style,
                radius: 3.5,
                weight: row.id === picked?.id ? 2 : 1,
                fillOpacity: 0.8,
              })
            : L.polygon(row.rings, style)
          )
            .bindTooltip(
              () => describe(row, t, nice).map(esc).join("<br>"),
              { sticky: true },
            )
            .on("click", () => {
              picked = row;
              render();
            })
            .addTo(group)
            .bringToBack();
        }
      return found.size;
    }
    function render() {
      if (!node.isConnected) return;
      clearTimeout(timer);
      const near = map.getZoom() >= closest;
      if (picked && !(near && map.getBounds().intersects(picked.bounds)))
        picked = null;
      const names = near ? visible() : [],
        now = Date.now();
      if (!document.hidden)
        for (const cell of names) {
          const slot = cache.get(cell);
          if (!slot || (!slot.data && !slot.pending && now >= slot.due)) load(cell);
        }
      trim(names);
      const slots = names.map((cell) => cache.get(cell) || { pending: true }),
        due = slots.filter((s) => !s.data && !s.pending).map((s) => s.due);
      if (due.length)
        timer = setTimeout(render, Math.max(1000, Math.min(...due) - now));
      const status = label(
        {
          near,
          total: paint(names),
          pending: slots.some((s) => s.pending),
          failed: due.length > 0,
          partial: slots.some((s) => s.data?.partial),
        },
        t,
        num,
      );
      const [name, state, facts, legend, note] = node.children,
        about = picked ? describe(picked, t, nice).join(" · ") : "";
      name.textContent = t("Áreas de risco geológico", "Geological risk areas");
      if (state.textContent !== status) state.textContent = status;
      if (facts.textContent !== about) facts.textContent = about;
      legend.innerHTML = Object.entries(grades)
        .map(
          ([pt, { en, color }]) =>
            '<i style="background:' + color + '"></i>' + t(pt, en),
        )
        .join(" ");
      note.textContent = t(
        "Levantamentos de campo datados, não alertas. Nem todo município foi levantado. Sem setor não quer dizer sem risco.",
        "Dated field surveys, not alerts. Not every municipality was surveyed. No sector does not mean no risk.",
      );
      const above = document.querySelector("#weather");
      if (above !== beside) {
        sizes.disconnect();
        beside = above;
        if (above) sizes.observe(above);
      }
      place();
    }
    map.on("moveend", render);
    document.addEventListener("visibilitychange", render);
    render();
    return {
      render,
      remove() {
        stop.abort();
        clearTimeout(timer);
        sizes.disconnect();
        map.off("moveend", render);
        document.removeEventListener("visibilitychange", render);
        group.remove();
        node.remove();
      },
    };
  };
  Object.assign(window.geowatchRisk, {
    address,
    cells,
    describe,
    label,
    parse,
    processes,
    wait,
  });
})();
