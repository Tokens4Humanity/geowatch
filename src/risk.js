(() => {
  const minute = 60000,
    closest = 9,
    keep = 40,
    limit = 10000,
    service =
      "https://geoportal.sgb.gov.br/server/rest/services/gestaoterritorial/risco/MapServer",
    brazil = [-34, -74, 5, -33],
    fields =
      "objectid,uf,municipio,data_setor,tipolo_g1,tipolo_g2,tipolo_g3,grau_risco",
    unknown = "Grau não informado",
    levels = ["", "Baixo", "Médio", "Alto", "Muito alto"],
    files = {
      "/risk-sp.json": [-24.01, -46.83, -23.35, -46.36],
      "/risk-ibge.json": brazil,
    },
    monitored = "Monitoramento",
    drm = "https://services1.arcgis.com/OSi9AStnMKDFvWXk/arcgis/rest/services/",
    dataGeo = "https://datageo.ambiente.sp.gov.br/geoserver/datageo/ows",
    geobases = "https://ide.geobases.es.gov.br/geoserver/ows",
    salvador =
      "https://geo.salvador.ba.gov.br/arcgis/rest/services/Hosted/Projeto_SBN_WFL1/FeatureServer/3",
    recife =
      "https://esigportal2.recife.pe.gov.br/arcgis/rest/services/Hosted/Setores_Risco_SEDEC/FeatureServer/0",
    taboao =
      "https://services7.arcgis.com/rhkUGYhpJS9oHT6Q/arcgis/rest/services/Mapa_Digital_WFL1/FeatureServer/167",
    suzano =
      "https://services8.arcgis.com/q05L6PnVEyBJZq9L/arcgis/rest/services/Setores_de_risco_2019/FeatureServer/0",
    contagem =
      "https://geoprocessamento.contagem.mg.gov.br/arcgis/rest/services/Hosted/RISCO_GEOLOGICO/FeatureServer/0",
    congonhas =
      "https://services8.arcgis.com/s4GRnqeg1etTzWrc/arcgis/rest/services/Plano_de_Redu%C3%A7%C3%A3o_de_Risco/FeatureServer/1",
    juizDeFora = "https://sisurb.pjf.mg.gov.br/server/rest/services",
    capixaba = [-21.2, -41.75, -19.6, -40.3],
    towns = ["Afonso Cláudio", "Guaçuí", "João Neiva", "Santa Maria de Jetibá"];
  const credits = {
    SGB: service,
    "Defesa Civil SP":
      "https://metadados.geosampa.prefeitura.sp.gov.br/geonetwork/srv/por/catalog.search#/metadata/60e961a1-d2dd-42fa-befd-d374fa302f5b",
    "IG-SP": dataGeo + "?service=WFS&version=1.1.0&request=GetCapabilities",
    "DRM-RJ":
      "https://www.arcgis.com/home/item.html?id=4fe838f2a1e24da497db0b66ba82d91a",
    "Defesa Civil ES":
      geobases + "?service=WFS&version=1.1.0&request=GetCapabilities",
    "Defesa Civil Recife": recife,
    "Defesa Civil Salvador": salvador,
    "Taboão da Serra": taboao,
    "Prefeitura de Suzano": suzano,
    "Defesa Civil Juiz de Fora": juizDeFora + "/SISURB_dcivil",
    "Prefeitura de Contagem": contagem,
    "ConSIG Congonhas":
      "https://www.arcgis.com/home/item.html?id=1de73565218640059eabe35b52c635d8",
    "IBGE/Cemaden":
      "https://biblioteca.ibge.gov.br/visualizacao/livros/liv101589.pdf",
  };
  const arcgis = (layer, names, more) =>
    layer +
    "/query?" +
    new URLSearchParams({
      f: "geojson",
      where: "1=1",
      outFields: names,
      outSR: 4326,
      geometryPrecision: 5,
      maxAllowableOffset: 0.0001,
      resultRecordCount: 2000,
      ...more,
    });
  const wfs = (root, layer, names, filter) =>
    root +
    "?" +
    new URLSearchParams({
      service: "WFS",
      version: "1.1.0",
      request: "GetFeature",
      typeName: layer,
      propertyName: names,
      outputFormat: "application/json",
      srsName: "EPSG:4326",
      ...(filter && { cql_filter: filter }),
    });
  const survey = (layer, city, box, grade, process, date) => ({
    box,
    source: "DRM-RJ",
    url: arcgis(
      drm + layer + "/FeatureServer/0",
      ["FID", grade, process, date].filter(Boolean).join(),
    ),
    read: (p) => [city, "RJ", p[grade], p[process], p[date]],
  });
  const institute = (layer, process) => ({
    box: [-24.5, -49.5, -20.7, -44.8],
    source: "IG-SP",
    url: wfs(
      dataGeo,
      "datageo:VWM_AREA_RISCO_" + layer + "_IG_2014_POL",
      "Municipio,Risco,Ano,MGEOM",
    ),
    read: (p) => [p.Municipio, "SP", p.Risco, process, p.Ano],
  });
  const mend = (text) =>
    towns.find(
      (town) =>
        town.length === text?.length &&
        [...text].every((c, i) => c === "\ufffd" || c === town[i]),
    ) || text;
  const state = (layer, names, box, read) => ({
    box,
    source: "Defesa Civil ES",
    url: wfs(geobases, "geonode:" + layer, names + ",the_geom"),
    read,
  });
  const latest = (text) =>
    (String(text ?? "").match(/\b\d{4}\b/g) || []).sort().at(-1);
  const juiz = (word, more) => ({
    box: [-21.95, -43.55, -21.55, -43.25],
    source: "Defesa Civil Juiz de Fora",
    folder: juizDeFora + "/SISURB_dcivil?f=json",
    find: ({ services }) => {
      const age = (name) => {
          const [, month, year] = name.match(/_(\d\d?)_(\d{4})$/) || [];
          return year * 12 + +month || 0;
        },
        name = (services || [])
          .map((service) => service.name)
          .filter((name) => word.test(name))
          .sort((a, b) => age(a) - age(b))
          .at(-1);
      if (!name) throw Error("No current layer");
      return arcgis(
        juizDeFora + "/" + encodeURI(name) + "/MapServer/0",
        "OBJECTID,RISCO,PROCESSO,ORIGEM_MAP",
        more,
      );
    },
    read: (p) => [
      "Juiz de Fora",
      "MG",
      p.RISCO,
      p.PROCESSO,
      latest(p.ORIGEM_MAP),
    ],
  });
  const local = {
    petropolis: survey(
      "Areas_de_Risco_Petr%C3%B3polis",
      "Petrópolis",
      [-22.58, -43.36, -22.18, -43.0],
      "grau_risco",
      "processo",
      "data_inici",
    ),
    mendes: survey(
      "Areas_de_Risco_MENDES",
      "Mendes",
      [-22.6, -43.8, -22.45, -43.68],
      "grau_risco",
      "",
      "data_inici",
    ),
    frontin: survey(
      "Areas_de_Risco_ENG_PAULO_FRONTIN",
      "Engenheiro Paulo de Frontin",
      [-22.6, -43.71, -22.45, -43.56],
      "niveis_ris",
      "processos",
      "data_mapea",
    ),
    valenca: survey(
      "Areas_de_Risco_Valen%C3%A7a_Risco",
      "Valença",
      [-22.36, -44.1, -22.19, -43.65],
      "niveis_ris",
      "processos",
      "data_mapea",
    ),
    visits: {
      box: [-23.4, -44.7, -21.6, -41.7],
      source: "DRM-RJ",
      visit: true,
      url: arcgis(
        drm + "Atendimento_Risco_Escorregamento/FeatureServer/0",
        "FID,Município,Risco_Clas,Processo,ANO",
      ),
      read: (p) => [p.Município, "RJ", p.Risco_Clas, p.Processo, p.ANO],
    },
    landslide: institute("ESCORREGAMENTO", "Deslizamento"),
    flood: institute("INUNDACAO", "Inundação"),
    bank: institute("SOLAPAMENTO", "Solapamento"),
    erosion: institute("EROSAO", "Erosão"),
    taboao: {
      box: [-23.67, -46.83, -23.58, -46.73],
      source: "Taboão da Serra",
      url: arcgis(taboao, "OBJECTID,Processo,Grau_risco"),
      read: (p) => ["Taboão da Serra", "SP", p.Grau_risco, p.Processo, "2024"],
    },
    vitoria: {
      box: [-20.35, -40.4, -20.2, -40.2],
      source: "Defesa Civil ES",
      url: wfs(
        geobases,
        "geonode:DC_AREAS_RISCO_ES_2018_UTF8",
        "GRAU_RISCO,TIPOLOGIA,DATA_SETOR,the_geom",
        "ORGAO_EXEC LIKE 'Funda%'",
      ),
      read: (p) => ["Vitória", "ES", p.GRAU_RISCO, p.TIPOLOGIA, p.DATA_SETOR],
    },
    recife: {
      box: [-8.17, -35.03, -7.92, -34.85],
      source: "Defesa Civil Recife",
      url: arcgis(recife, "fid,risco"),
      read: (p) => ["Recife", "PE", p.risco],
    },
    suzano: {
      box: [-23.7, -46.37, -23.47, -46.25],
      source: "Prefeitura de Suzano",
      url: arcgis(suzano, "FID,grau,processo"),
      read: (p) => ["Suzano", "SP", p.grau, p.processo, "2019"],
    },
    contagem: {
      box: [-19.99, -44.18, -19.8, -44.0],
      source: "Prefeitura de Contagem",
      url: arcgis(contagem, "fid,grau_label"),
      read: (p) => ["Contagem", "MG", p.grau_label],
    },
    congonhas: {
      box: [-20.54, -43.89, -20.48, -43.8],
      source: "ConSIG Congonhas",
      url: arcgis(congonhas, "OBJECTID,GRAU,PROCESSO"),
      read: (p) => ["Congonhas", "MG", p.GRAU, p.PROCESSO],
    },
    juizSlopes: juiz(/Risco_geol/i),
    juizFloods: juiz(/Risco_hidrol/i, { where: "RISCO='R2'" }),
    juizFloodsRest: juiz(/Risco_hidrol/i, { where: "RISCO<>'R2'" }),
    cariacica: state(
      "PMRR_CARIACICA_SETORES_RISCO",
      "GRAU_RISCO,PROCESSO,ANO",
      [-20.41, -40.42, -20.25, -40.34],
      (p) => ["Cariacica", "ES", p.GRAU_RISCO, p.PROCESSO, p.ANO],
    ),
    serraSlopes: state(
      "pdui_serra_setores_escorregamento",
      "RISCO,TIPOLOGIA,DATA",
      [-20.26, -40.36, -20.03, -40.16],
      (p) => ["Serra", "ES", p.RISCO, p.TIPOLOGIA, p.DATA],
    ),
    serraFloods: state(
      "pdui_serra_setores_inundacao",
      "RISCO,DATA",
      [-20.26, -40.36, -20.03, -40.16],
      (p) => ["Serra", "ES", p.RISCO, "Inundação", p.DATA],
    ),
    stateSlopes: state(
      "dc_sdrb_risco_geologic_151019",
      "MUNICIPIO,GRAU_RISCO,TIPOL,DATA_1",
      capixaba,
      (p) => [mend(p.MUNICIPIO), "ES", p.GRAU_RISCO, p.TIPOL, p.DATA_1],
    ),
    stateFloods: state(
      "dc_sedurb_risco_inund_atu",
      "MUNICIPIO,GRAU_RISCO",
      capixaba,
      (p) => [mend(p.MUNICIPIO), "ES", p.GRAU_RISCO, "Inundação"],
    ),
    salvador: {
      box: [-13.03, -38.67, -12.72, -38.3],
      source: "Defesa Civil Salvador",
      url: arcgis(
        salvador,
        "oid,grau_de_risco,risco_predominante,ano_de_mapeamento",
      ),
      read: (p) => [
        "Salvador",
        "BA",
        p.grau_de_risco,
        p.risco_predominante,
        p.ano_de_mapeamento,
      ],
    },
  };
  const grades = {
    "Muito alto": { en: "Very high", color: "#e0218a", weight: 2.2 },
    Alto: { en: "High", color: "#a855f7", weight: 1.6 },
    Médio: { en: "Medium", color: "#c4b5fd", weight: 1.2 },
    Baixo: { en: "Low", color: "#94a3b8", weight: 1.2 },
    [monitored]: { en: "Monitoring", color: "#60a5fa", weight: 1.2 },
    [unknown]: {
      en: "Grade not stated",
      color: "#14b8a6",
      weight: 1.4,
      dash: "4 4",
    },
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
    "Solapamento de margem": "Riverbank erosion",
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
  const nearby = ([south, west, north, east]) =>
    [...Object.keys(files), ...Object.keys(local)].filter((name) => {
      const [s, w, n, e] = files[name] || local[name].box;
      return south <= n && north >= s && west <= e && east >= w;
    });
  const address = (cell) => {
    if (files[cell]) return cell;
    if (local[cell]) return local[cell].url;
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
  const day = (text, now) => {
    const time = /^\d{4}-\d\d-\d\d$/.test(text)
      ? Date.parse(text + "T12:00:00Z")
      : NaN;
    return time <= now ? time : null;
  };
  const rank = (text) => {
    const word = String(text ?? "")
        .trim()
        .toLowerCase()
        .replace("\ufffd", "é"),
      level = word.match(/\br([1-4])\b/)?.[1];
    if (level) return levels[level];
    if (word.includes("monitoramento")) return monitored;
    return levels.find((name) => name && name.toLowerCase() === word);
  };
  const sorts = [
    [/desliza|escorrega/, "Deslizamento"],
    [/corrida/, "Corrida de massa"],
    [/queda|rolamento|bloco/, "Queda"],
    [/tombamento/, "Tombamento"],
    [/inunda/, "Inundação"],
    [/enchente/, "Enchente"],
    [/enxurrada/, "Enxurrada"],
    [/alagamento/, "Alagamento"],
    [/sola?pa/, "Solapamento de margem"],
    [/eros/, "Erosão"],
  ];
  const kindsIn = (text) => {
    const words = String(text ?? "").toLowerCase();
    return sorts.filter(([test]) => test.test(words)).map(([, name]) => name);
  };
  const outline = (geometry) =>
    (geometry?.type === "MultiPolygon"
      ? geometry.coordinates.flat()
      : geometry?.type === "Polygon"
        ? geometry.coordinates
        : []
    )
      .filter(
        (ring) =>
          ring.length > 3 &&
          ring.every((at) => at.slice(0, 2).every(Number.isFinite)),
      )
      .map((ring) => ring.map(([x, y]) => [y, x]));
  const cut = (body) =>
    !!(body.exceededTransferLimit || body.properties?.exceededTransferLimit);
  const gather = (name, body, now = Date.now()) => {
    if (!Array.isArray(body?.features)) throw Error("No sectors in response");
    const { read, source, visit } = local[name],
      rows = [];
    body.features.forEach(({ geometry, properties }, i) => {
      const [city, uf, level, process, date] = read(properties || {}),
        grade = rank(level),
        rings = outline(geometry),
        text = String(date ?? "").trim(),
        year = /^\d{4}$/.test(text) && +text <= new Date(now).getFullYear();
      if (!grade || !rings.length) return;
      rows.push({
        id: name + i,
        rings,
        grade,
        kinds: kindsIn(process),
        city: city || "",
        uf,
        time: year ? null : day(text.slice(0, 10).replaceAll("/", "-"), now),
        ...(year && { year: text }),
        ...(visit && { visit }),
        source,
      });
    });
    return { rows, partial: rows.length < body.features.length || cut(body) };
  };
  const trace = (steps) => {
    const ring = [];
    let x = 0,
      y = 0;
    for (let i = 0; i < steps.length; i += 2) {
      x += steps[i];
      y += steps[i + 1];
      ring.push([y / 1e5, x / 1e5]);
    }
    return ring;
  };
  const unpack = ({ rows, cities }, now = Date.now()) => ({
    rows: rows.map((row) => {
      if (cities) {
        const [id, code, rings] = row,
          [city, uf] = cities[code];
        return {
          id,
          rings: rings.map(trace),
          grade: unknown,
          kinds: [],
          city,
          uf,
          time: null,
          source: "IBGE/Cemaden",
        };
      }
      const [id, level, kinds, date, rings] = row;
      return {
        id,
        rings: rings.map(trace),
        grade: levels[level],
        kinds,
        city: "São Paulo",
        uf: "SP",
        time: day(date, now),
        source: "Defesa Civil SP",
      };
    }),
    partial: false,
  });
  const parse = (body, now = Date.now()) => {
    if (!Array.isArray(body?.features)) throw Error("No sectors in response");
    const rows = [];
    for (const { geometry, properties: p } of body.features) {
      const rings = outline(geometry);
      if (!rings.length || p?.objectid == null || !grades[p.grau_risco])
        continue;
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
        time: day(p.data_setor, now),
        source: "SGB",
      });
    }
    return {
      rows,
      partial:
        rows.length < body.features.length ||
        body.features.length >= limit ||
        cut(body),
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
  const describe = (row, t, nice) => {
    if (row.grade === unknown)
      return [
        t(
          "Quadras com área de risco mapeada · grau não informado",
          "Blocks with a mapped risk area · grade not stated",
        ),
        row.city +
          ", " +
          row.uf +
          t(" · mapa de 2018", " · 2018 map") +
          " · " +
          row.source,
      ];
    return [
      (row.kinds.map((k) => t(k, processes[k] || k)).join(", ") ||
        t("Tipo não informado", "Type not reported")) +
        " · " +
        (row.grade === monitored
          ? t("setor de monitoramento", "monitoring sector")
          : t(
              "risco " + row.grade.toLowerCase(),
              grades[row.grade].en + " risk",
            )),
      [nice(row.city), row.uf].filter(Boolean).join(", ") +
        " · " +
        (row.year
          ? t("levantado em ", "surveyed ") + row.year
          : row.time
            ? t("levantado em ", "surveyed ") +
              new Intl.DateTimeFormat(t("pt-BR", "en-US"), {
                month: "short",
                year: "numeric",
                timeZone: "UTC",
              }).format(row.time)
            : t("sem data de levantamento", "no survey date")) +
        " · " +
        row.source +
        (row.visit ? t(" (vistoria pontual)", " (site visit)") : ""),
    ];
  };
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
      '<strong></strong><strong role="status"></strong><small></small><small></small><small></small><small></small>';
    document.querySelector("#mapTools").before(node);
    async function load(cell) {
      const slot = cache.get(cell) || { fails: 0 };
      cache.set(cell, slot);
      slot.pending = true;
      const ask = async (url) => {
        const response = await fetch(url, {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.any([stop.signal, AbortSignal.timeout(20000)]),
        });
        if (!response.ok) throw Error("HTTP " + response.status);
        return response.json();
      };
      try {
        const { folder, find } = local[cell] || {},
          body = await ask(folder ? find(await ask(folder)) : address(cell));
        slot.data = files[cell]
          ? unpack(body)
          : local[cell]
            ? gather(cell, body)
            : parse(body);
      } catch {
        slot.due = Date.now() + wait(++slot.fails);
      }
      slot.pending = false;
      if (!stop.signal.aborted) render();
    }
    function visible() {
      const view = map.getBounds(),
        box = [
          view.getSouth(),
          view.getWest(),
          view.getNorth(),
          view.getEast(),
        ];
      return [...cells(box), ...nearby(box)];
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
          const { color, weight, dash } = grades[grade],
            a = map.latLngToContainerPoint(row.bounds.getNorthWest()),
            b = map.latLngToContainerPoint(row.bounds.getSouthEast()),
            small = Math.max(b.x - a.x, b.y - a.y) < 7,
            style = {
              color: row.id === picked?.id ? "#ffffff" : color,
              weight: row.id === picked?.id ? 3 : weight,
              fillColor: color,
              fillOpacity: dash ? 0.14 : 0.32,
              dashArray: dash,
            };
          (small
            ? L.circleMarker(row.bounds.getCenter(), {
                ...style,
                radius: 3.5,
                dashArray: null,
                weight: row.id === picked?.id ? 2 : 1,
                fillOpacity: 0.8,
              })
            : L.polygon(row.rings, style)
          )
            .bindTooltip(() => describe(row, t, nice).map(esc).join("<br>"), {
              sticky: true,
            })
            .on("click", () => {
              picked = row;
              render();
            })
            .addTo(group)
            .bringToBack();
        }
      return [...found.values()];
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
          if (!slot || (!slot.data && !slot.pending && now >= slot.due))
            load(cell);
        }
      trim(names);
      const slots = names.map((cell) => cache.get(cell) || { pending: true }),
        due = slots.filter((s) => !s.data && !s.pending).map((s) => s.due);
      if (due.length)
        timer = setTimeout(render, Math.max(1000, Math.min(...due) - now));
      const found = paint(names),
        shown = Object.entries(grades).filter(([grade]) =>
          found.some((row) => row.grade === grade),
        );
      const status = label(
        {
          near,
          total: found.length,
          pending: slots.some((s) => s.pending),
          failed: due.length > 0,
          partial: slots.some((s) => s.data?.partial),
        },
        t,
        num,
      );
      const [name, state, facts, legend, note, credit] = node.children,
        about = picked ? describe(picked, t, nice).join(" · ") : "";
      name.textContent = t("Áreas de risco geológico", "Geological risk areas");
      if (state.textContent !== status) state.textContent = status;
      if (facts.textContent !== about) facts.textContent = about;
      legend.innerHTML = shown
        .map(
          ([pt, { en, color }]) =>
            '<span><i style="background:' +
            color +
            '"></i>' +
            t(pt, en) +
            "</span>",
        )
        .join(" ");
      note.textContent = t(
        "Levantamentos datados, não alertas. Nem todo município foi levantado. Sem setor não quer dizer sem risco.",
        "Dated surveys, not alerts. Not every municipality was surveyed. No sector does not mean no risk.",
      );
      const used = Object.keys(credits).filter((source) =>
          found.some((row) => row.source === source),
        ),
        links = (used.length ? used : ["SGB"])
          .map(
            (source) =>
              '<a href="' +
              esc(credits[source]) +
              '" target="_blank" rel="noopener"><u>' +
              source +
              "</u></a>",
          )
          .join(" · ");
      if (credit.links !== links) credit.innerHTML = credit.links = links;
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
    gather,
    label,
    local,
    nearby,
    parse,
    processes,
    rank,
    unpack,
    wait,
  });
})();
