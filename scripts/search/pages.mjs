import { paths as past, rainWarningPages, title as pastTitle } from "./rain-warnings.mjs";
import fs from "node:fs";
import { countries, voltages } from "./topics.mjs";
import { floodPages, paths as flood, title as floodTitle } from "./mucum.mjs";

export const origin = "https://geowatch.cc";
const plants = JSON.parse(fs.readFileSync("scripts/search/plants.json"));
const read = (file) => JSON.parse(fs.readFileSync("src/" + file + ".json"));
const slug = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const escape = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const json = (v) => JSON.stringify(v).replaceAll("<", "\\u003c");
const a = (path, label) => `<a href="${path}">${escape(label)}</a>`;
const list = (label, links) =>
  links.length
    ? `<h2>${escape(label)}</h2><ul>${links.map((link) => "<li>" + link + "</li>").join("")}</ul>`
    : "";
const para = (s) => "<p>" + escape(s) + "</p>";
const fact = (rows) =>
  "<dl>" +
  rows
    .map(([k, v]) => `<div><dt>${escape(k)}</dt><dd>${escape(v)}</dd></div>`)
    .join("") +
  "</dl>";
const plantPath = (base, r) =>
  base + "/power-plants/" + slug(r.urlName || r.name) + "-" + r.id;
const statePath = (base, name) => base + "/power-plants/states/" + slug(name);
const uf = Object.fromEntries(
  "11 12 13 14 15 16 17 21 22 23 24 25 26 27 28 29 31 32 33 35 41 42 43 50 51 52 53"
    .split(" ")
    .map((code, i) => [code, countries.br.states.split("|")[i].slice(0, 2)]),
);

function nearby(rows, lat, lng, coords) {
  return rows
    .map((r) => {
      const [y, x] = coords(r),
        rad = Math.PI / 180;
      const h =
        Math.sin(((y - lat) * rad) / 2) ** 2 +
        Math.cos(lat * rad) *
          Math.cos(y * rad) *
          Math.sin(((x - lng) * rad) / 2) ** 2;
      return [r, Math.round(12742 * Math.asin(Math.sqrt(h)))];
    })
    .sort((a, b) => a[1] - b[1]);
}

export function buildDirectory() {
  const pages = new Map(),
    files = {};
  const add = (
    path,
    title,
    description,
    body,
    route = {},
    crumbs = [],
    image = "globe",
    own = {},
  ) => {
    if (pages.has(path)) throw Error("Duplicate path " + path);
    pages.set(path, { title, description, body, route, crumbs, image, ...own });
  };
  const maps = (suffix = "") => [
    a("/br" + suffix, "Brasil"),
    a("/usa" + suffix, "United States"),
  ];
  add(
    "/",
    "Power outages, river levels and wildfire maps",
    "Explore alerts, power plants and transmission lines across Brazil and the United States. Search a city, check reporting times and sign up for local email alerts.",
    list("Choose a country", maps()) +
      list("Explore the map", [
        a("/power-plants", "Power plants"),
        a("/grid", "Transmission grid"),
        a("/heat", "Heat in Brazil"),
        a(flood.en, floodTitle.en),
      ]) +
      para(
        "Search a municipality or US city to inspect nearby reports. Each source updates on its own schedule. Use the timestamps to check how recent a reading is.",
      ),
  );
  add(
    "/power-plants",
    "Power plants in Brazil and the United States",
    "Compare Brazilian generation sites with US wind and thermal power plants. Find installed capacity, operators and generation records on the map.",
    list("Power plant directories", maps("/power-plants")) +
      para(
        "Brazil’s registry includes hydro, wind, solar, thermal and nuclear sites. The US map covers wind, gas, coal, nuclear and other thermal generation. Brazilian hourly output is in MW and US monthly energy is in MWh.",
      ),
    { view: "plants" },
  );
  add(
    "/grid",
    "Electric grids in Brazil and the United States",
    "Explore high-voltage lines, substations and regional grid connections in Brazil and the US. Filter the map by voltage to follow transmission corridors.",
    list("Transmission networks", maps("/grid")) +
      para(
        "Brazilian routes link substations along estimated corridors. The US map uses archived line geometry. Zoom in to inspect partial regional coverage below 230 kV. For service interruptions see the outage layer.",
      ),
    { view: "grid" },
  );
  // One view of Brazil with an address in each language.
  const heat = {
      route: { region: "br", view: "heat" },
      alternate: { "pt-BR": "/br/heat", en: "/heat" },
    },
    heatLevels = (names) =>
      fact(["27° - 31°", "32° - 38°", "39° - 51°", "52°+"].map((v, i) => [names[i], v]));
  add(
    "/br/heat",
    "Calor e sensação térmica hora a hora | Brasil",
    "Veja a sensação térmica hora a hora em 510 regiões do Brasil por cinco dias, os avisos de onda de calor do INMET e o que fazer. Os horários são aproximados.",
    para(
      "A sensação é à sombra, calculada com a temperatura e a umidade previstas pelo ICON, do serviço de meteorologia da Alemanha, para a cidade principal de cada região imediata do IBGE. Sob sol direto ela é maior.",
    ) +
      heatLevels(["Atenção", "Muito cuidado", "Calor perigoso", "Calor extremo"]) +
      para(
        "A previsão erra em média de 2° a 2,5° no litoral e no interior e quase 3° na Amazônia. Ela deixa de marcar cerca de metade das horas de 39° ou mais e, na Amazônia, cerca de três em cada quatro. Por isso o mapa não dá horário para o calor perigoso.",
      ) +
      para(
        "Os avisos são os do Instituto Nacional de Meteorologia, com os municípios da lista oficial. A previsão não substitui um aviso.",
      ) +
      para(
        "Cada região mostra também se morreram mais pessoas que o normal nos dias mais quentes de 2008 a 2025, com a margem de erro, e diz quando não dá para saber. É um registro do passado, e não uma previsão.",
      ) +
      list("Neste mapa", [
        a("/br/weather-warnings", "Avisos meteorológicos"),
        a("/br", "Alertas do Brasil"),
        a("/heat", "Heat in Brazil (English)"),
      ]),
    {},
    [["/br", "Brasil"]],
    "alert",
    heat,
  );
  add(
    "/heat",
    "Heat in Brazil: how hot it feels hour by hour",
    "See how hot it feels hour by hour in 510 regions of Brazil for five days, the heat wave warnings of its weather institute, INMET, and what to do. Hours are approximate.",
    para(
      "The feeling is in the shade, worked out from the temperature and humidity that ICON, the model of the German weather service, forecasts for the main city of each region. In direct sun it is hotter.",
    ) +
      heatLevels(["Caution", "Extreme caution", "Dangerous heat", "Extreme heat"]) +
      para(
        "The forecast is off by 2 to 2.5° on average on the coast and inland, and by almost 3° in the Amazon. It misses about half of the hours of 39° or more and, in the Amazon, about three in four. That is why the map gives no hours for dangerous heat.",
      ) +
      para(
        "Warnings are those of INMET, with the municipalities of the official list. A forecast does not replace a warning.",
      ) +
      para(
        "Each region also shows if more people than usual died on the hottest days of 2008 to 2025, with the range of error, and says when we cannot tell. It is a record of the past, and not a forecast.",
      ) +
      list("On this map", [
        a("/br/weather-warnings", "Weather warnings in Brazil"),
        a("/", "Geowatch"),
        a("/br/heat", "Calor no Brasil (português)"),
      ]),
    {},
    [],
    "alert",
    { ...heat, lang: "en" },
  );

  for (const [region, c] of Object.entries(countries)) {
    const br = region === "br",
      base = "/" + region,
      d = plants[br ? "br" : "us"];
    const t = (pt, en) => (br ? pt : en);
    const fmt = new Intl.NumberFormat(c.lang);
    const num = (n) => fmt.format(n);
    const states = Object.fromEntries(
      c.states.split("|").map((s) => [s.slice(0, 2), s.slice(3)]),
    );
    const grid = read(br ? "grid" : "grid-us");
    const path = base + "/power-plants",
      net = base + "/grid";
    const plantTitle = t("Usinas elétricas", "Power plants"),
      gridTitle = t("Rede de transmissão", "Transmission grid");
    const cTitle = (text) => text + " | " + c.name;
    const root = [[base, c.name]],
      gen = [...root, [path, plantTitle]];
    const sources =
      t("Cadastro da ANEEL", "US Energy Information Administration") +
      " · " +
      d.date;
    const totals = (rows) =>
      Object.values(rows).reduce((n, r) => n + r.count, 0);
    const make = (url, title, desc, body, route = {}, crumbs = root, img) =>
      add(url, title, desc, body, { region, ...route }, crumbs, img);
    const links = (group) =>
      Object.values(group).map(([p, label]) => a(base + "/" + p, label));
    const topics =
      list(
        t("Alertas e medições", "Alerts and observations"),
        [...links(c.layers), ...(br ? [a("/br/heat", "Calor hora a hora")] : [])],
      ) + list(t("Sobreposições", "Map overlays"), links(c.overlays));
    const infrastructure = list(t("Energia", "Electricity"), [
      a(path, plantTitle),
      a(net, gridTitle),
    ]);
    const cityLinks = [],
      cityIds = {},
      plantIds = {};
    const cities = Object.entries(read(br ? "cities" : "usplaces")).filter(
      ([, r]) => r[3] > 0,
    );
    const plantLink = (r) =>
      a(plantPath(base, r), r.name + " · " + num(r.mw) + " MW");
    for (const [id, [name, lat, lng]] of cities) {
      const label = br ? name + ", " + uf[id.slice(0, 2)] : name;
      const city = base + "/cities/" + slug(label);
      if (pages.has(city)) continue;
      cityLinks.push(a(city, label));
      cityIds[id] = city;
      const near = nearby(d.sites, lat, lng, (r) => [r.lat, r.lng]).slice(0, 3);
      const lines = nearby(grid.stations, lat, lng, (r) => r.slice(3, 5))
        .filter(([s]) => !s[0].startsWith("#"))
        .slice(0, 3);
      make(
        city,
        cTitle(t("Alertas em ", "Local alerts in ") + label),
        t(
          `Consulte chuva, nível dos rios, queimadas e falta de energia perto de ${label}, Brasil. Confira a distância de cada ocorrência até o centro do município.`,
          `Find reported power outages, wildfire incidents, weather warnings and river levels near ${label}, USA. Check distances from the city center.`,
        ),
        para(
          t(
            "As distâncias são aproximadas e partem do centro do município. Uma usina próxima pode atender outras regiões.",
            "Distances are approximate and start at the city center. The closest plant may serve other communities.",
          ),
        ) +
          list(
            t("Usinas próximas", "Nearby plant profiles"),
            near.map(([r, km]) =>
              a(plantPath(base, r), r.name + " · " + num(km) + " km"),
            ),
          ) +
          (lines.length
            ? "<h2>" +
              t("Rede de transmissão", "Grid endpoints") +
              "</h2>" +
              fact(
                lines.map(([s, km]) => [
                  s[0],
                  s[5][0] + " kV · " + num(km) + " km",
                ]),
              )
            : "") +
          infrastructure,
        { city: id },
      );
    }
    const citiesIndex = list(t("Capitais", "Cities"), cityLinks);
    make(
      base,
      c.title,
      c.intro,
      topics +
        infrastructure +
        citiesIndex +
        list(t("Outro país", "Other country"), [
          br ? a("/usa", "United States") : a("/br", "Brasil"),
        ]),
      {},
      [],
    );
    for (const [group, entries] of Object.entries({
      layer: c.layers,
      overlay: c.overlays,
    })) {
      for (const [key, [part, label, desc, extra]] of Object.entries(entries)) {
        const image =
          {
            weather: "rain",
            flood: "river",
            waves: "wave",
            risk: "alert",
            inmet: "alert",
            smoke: "fire",
            dams: "alert",
            loss: "river",
            quake: "globe",
          }[key] || key;
        make(
          base + "/" + part,
          cTitle(label),
          desc,
          para(extra) +
            (br && key === "river" ? list("Enchentes passadas", [a(flood.pt, floodTitle.pt)]) : "") +
            topics +
            infrastructure,
          { [group]: key },
          root,
          image,
        );
      }
    }
    const ranges = voltages.map(([part, pt, en]) => [
      net + "/" + part,
      t(pt, en),
    ]);
    const rangeLinks = list(
      t("Faixa de tensão", "Voltage bands"),
      ranges.map(([p, label]) => a(p, label)),
    );
    const gridFacts = t(
      `O cadastro de ${grid.asof} reúne ${num(grid.stations.length)} subestações e ${num(grid.lines.length)} ligações a partir de 230 kV. Os traçados são estimados e não indicam o estado de operação em tempo real.`,
      `The ${grid.asof} archive contains ${num(grid.lines.length)} lines and ${num(grid.stations.length)} endpoints at 230 kV and above. An unknown operating status does not establish an outage.`,
    );
    make(
      net,
      cTitle(gridTitle),
      t(
        "Explore as linhas de transmissão e subestações do Brasil. Pesquise uma cidade e filtre a rede elétrica por tensão para ver as conexões regionais.",
        "Follow US transmission lines and grid endpoints by voltage. Search a city or substation and zoom in to see regional connections.",
      ),
      para(gridFacts) + rangeLinks + infrastructure,
      { view: "grid" },
    );
    const cutoffs = [600, 500, 345, 230, 100, 69];
    for (const [i, [url, label]] of ranges.entries()) {
      const examples = grid.lines.filter(
        (l) => l[2] >= cutoffs[i] && l[2] < (cutoffs[i - 1] || Infinity),
      );
      const extra =
        i >= 4
          ? t(
              "Cobertura regional parcial. Aproxime a área de interesse para identificar os trechos cadastrados. Uma lacuna não significa falta de energia.",
              "Regional coverage is partial. Zoom into the area of interest to inspect mapped segments. Gaps do not indicate outages.",
            )
          : t(
              `O arquivo contém ${num(examples.length)} ligações nesta faixa.`,
              `The archive contains ${num(examples.length)} lines in this band.`,
            );
      make(
        url,
        cTitle(
          t("Linhas de transmissão de ", "Transmission lines at ") + label,
        ),
        t(
          `Veja a rede de ${label} no Brasil. ${extra}`,
          `Explore ${label} power lines in the United States. ${extra}`,
        ),
        para(gridFacts) +
          list(
            t("Exemplos de conexões", "Example connections"),
            examples
              .filter(
                (l) =>
                  ![l[0], l[1]].some((n) =>
                    grid.stations[n][0].startsWith("#"),
                  ),
              )
              .slice(0, 4)
              .map((l) =>
                escape(
                  grid.stations[l[0]][0] +
                    " — " +
                    grid.stations[l[1]][0] +
                    " · " +
                    l[2] +
                    " kV",
                ),
              ),
          ) +
          rangeLinks,
        { view: "grid", level: String(i) },
        [...root, [net, gridTitle]],
      );
    }
    const kindLinks = list(
      t("Fonte de energia", "Energy sources"),
      Object.entries(c.kinds).map(([k, v]) => a(path + "/" + k, v)),
    );
    const stateLinks = list(
      t("Estados e Distrito Federal", "States and DC"),
      Object.entries(states)
        .sort((a, b) => a[1].localeCompare(b[1], c.lang))
        .map(([, s]) => a(statePath(base, s), s)),
    );
    make(
      path,
      cTitle(plantTitle),
      t(
        `Localize ${num(totals(d.states))} usinas elétricas no Brasil. Compare potência instalada, fonte de energia e histórico de geração quando disponível.`,
        `Explore ${num(totals(d.states))} US wind and thermal plant records. Compare wind, gas, coal and nuclear sites by capacity and view monthly generation where reported.`,
      ),
      para(sources) +
        kindLinks +
        stateLinks +
        list(
          t("Maiores usinas", "Largest plants"),
          d.sites.slice(0, 6).map(plantLink),
        ),
      { view: "plants" },
    );
    for (const [kind, name] of Object.entries(c.kinds)) {
      const row = d.kinds[kind];
      const sites = d.sites.filter((r) => r.kind === kind);
      make(
        path + "/" + kind,
        cTitle(name),
        t(
          `${name} no Brasil. Consulte a localização das ${num(row.count)} unidades cadastradas e compare a potência instalada de cada uma no mapa.`,
          kind === "wind" ? `Explore ${num(row.count)} US wind farms and zoom in to individual wind turbines. Compare installed capacity, turbine models and monthly generation.` :
          `Explore ${num(row.count)} US sites in the ${name.toLowerCase()} category. Compare their capacity, operating history and location by state.`,
        ),
        para(sources + " · " + num(row.mw) + " MW") +
          (region === "usa" && kind === "wind"
            ? para("Zoom in to explore " + num(d.turbines) + " onshore and offshore turbine records from the US Wind Turbine Database (" + d.windDate + "). Select a turbine to see its model, hub height and rotor diameter where available. Monthly energy is reported for the wind farm. Hollow circles mark uncertain locations.")
            : "") +
          list(
            t("Maiores usinas com perfil", "Largest plants with profiles"),
            sites.slice(0, 12).map(plantLink),
          ) +
          kindLinks +
          stateLinks,
        { view: "plants", kind },
        gen,
        kind,
      );
    }
    for (const [code, name] of Object.entries(states)) {
      const row = d.states[code],
        sites = d.sites.filter((r) => r.state === code);
      const title = t("Usinas elétricas em " + name, name + " power plants");
      make(
        statePath(base, name),
        cTitle(title),
        t(
          `Explore ${num(row.count)} usinas em ${name}, Brasil, com ${num(row.mw)} MW de potência instalada no cadastro da ANEEL. Abra os perfis e confira os municípios.`,
          `Find ${num(row.count)} wind and thermal plant records in ${name}, USA, with ${num(row.mw)} MW of registered capacity. Explore locations, operators and available generation records.`,
        ),
        para(sources) +
          list(
            t("Perfis por potência", "Plant profiles by capacity"),
            sites.map(plantLink),
          ) +
          kindLinks,
        { view: "plants", state: code },
        gen,
      );
    }
    for (const r of d.sites) {
      const url = plantPath(base, r),
        state = states[r.state],
        place = r.place === state ? state : r.place + ", " + state,
        mw = num(r.mw) + " MW";
      const category = c.kinds[r.kind],
        location = r.place + ", " + r.state;
      const rawId = r.id.replace(/^w/, "");
      const fuel = {
        wind: "wind",
        gas: "natural gas",
        coal: "coal",
        thermal: "thermal",
        nuclear: "nuclear",
      }[r.kind];
      const energy = {
        hydro: "hidrelétrica",
        wind: "eólica",
        solar: "solar",
        thermal: "termelétrica",
        nuclear: "nuclear",
      }[r.kind];
      const plantName = r.kind === "wind" ? r.name + " · Wind" : /power plant/i.test(r.name)
        ? r.name
        : r.name + " power plant";
      const title = t(
        `${r.name} · ${mw} · ${r.state}`,
        `${plantName} · ${location}`,
      );
      plantIds[r.id] = url;
      const detail = [
        [t("Localização", "County or equivalent"), place],
        [t("Potência instalada", "Installed capacity"), mw],
        [t("Ano de início", "First operating year"), r.year],
        [t("Código ANEEL", "EIA plant ID"), rawId],
        [t("Coordenadas", "Coordinates"), r.lat + "°, " + r.lng + "°"],
      ];
      if (r.operator) detail.push(["Operator", r.operator]);
      if (r.group) detail.push(["Geração do conjunto", r.group]);
      if (r.turbineCount) detail.push(["Verified turbine locations · " + d.windDate, num(r.turbineCount)]);
      const rows = r.previous && !r.history
        ? r.previous.flatMap((v, i) => Number.isFinite(v) ? [[d.windTimes[i], num(v) + " MWh"]] : [])
        : (r.history || []).flatMap((v, i) =>
        Number.isFinite(v) ? [[d.times[i], num(v) + t(" MW", " MWh")]] : [],
      );
      const history = rows.length
        ? "<h2>" +
          t("Geração horária · ONS (BRT)", "Monthly generation · EIA") +
          "</h2>" +
          fact(rows.slice(-6))
        : "";
      const near = nearby(
        d.sites.filter((other) => other.id !== r.id),
        r.lat,
        r.lng,
        (p) => [p.lat, p.lng],
      ).slice(0, 3);
      make(
        url,
        cTitle(title),
        t(
          `Veja a usina ${energy} ${r.name} em ${location}, Brasil. Confira a localização e a potência instalada de ${mw} no cadastro da ANEEL (${r.id}).`,
          `Locate ${r.name} in ${state}, USA. This ${mw} ${fuel} plant is listed under EIA ID ${rawId}. ${rows.length ? "Compare monthly output and nearby plants." : "See its operator and nearby plants."}`,
        ),
        fact(detail) +
          para(sources) +
          history +
          para(
            t(
              "A potência instalada indica a capacidade de projeto. Uma leitura de geração igual a zero, por si só, não confirma uma falha.",
              "Installed capacity describes the plant’s rating. A zero generation reading alone cannot confirm an outage.",
            ),
          ) +
          list(
            t("Outras usinas próximas", "Nearby plants"),
            near.map(([p, km]) =>
              a(plantPath(base, p), p.name + " · " + num(km) + " km"),
            ),
          ) +
          list(t("Explorar", "Explore"), [
            a(path + "/" + r.kind, category),
            a(net, gridTitle),
          ]),
        { view: "plants", id: r.id },
        [...gen, [statePath(base, state), state]],
        r.kind,
      );
    }
    files[base + "-profiles.json"] = [
      "application/json",
      JSON.stringify({ plantIds, cityIds }),
    ];
  }
  // A past flood is a document of its own, without the map.
  for (const { path, title, description, crumbs, lang, layout } of floodPages)
    add(path, title, description, "", { region: "br" }, crumbs, "river", { lang, layout });
  return { pages, files };
}

export function searchAssets(template) {
  const { pages, files } = buildDirectory();
  // The study of past rain warnings has pages of its own, without the map.
  for (const { path, ...page } of rainWarningPages)
    pages.set(path, { body: "", route: { region: "br" }, image: "alert", ...page });
  pages.get("/br/weather-warnings").body += list("Avisos passados", [a(past.pt, pastTitle.pt)]);
  pages.get("/").body += list("Studies", [a(past.en, pastTitle.en)]);
  const addresses = [];
  const topics = Object.fromEntries(
    Object.entries(countries).map(([key, c]) => [
      key,
      Object.fromEntries(
        Object.entries({ ...c.layers, ...c.overlays }).map(([id, [path]]) => [
          id,
          "/" + path,
        ]),
      ),
    ]),
  );
  const bands = voltages.map(([part]) => "/grid/" + part);
  for (const [path, page] of pages) {
    const { description, title, route, body, crumbs, image, layout, alternate = {} } = page;
    const c = countries[route.region],
      lang = page.lang || c?.lang || "en";
    const canonical = origin + path;
    addresses.push(canonical);
    const trail = [...(path === "/" ? [] : [["/", "Geowatch"]]), ...crumbs];
    const site = { "@type": "WebSite", name: "Geowatch", url: origin + "/" };
    const entity = {
      "@context": "https://schema.org",
      "@type": "WebPage",
      name: title,
      url: canonical,
      description,
      inLanguage: lang,
      isPartOf: site,
      spatialCoverage: (c ? [c] : Object.values(countries)).map((r) => ({
        "@type": "Country",
        name: r.name,
      })),
    };
    if (trail.length)
      entity.breadcrumb = {
        "@type": "BreadcrumbList",
        itemListElement: [...trail, [path, title]].map(([url, name], i) => ({
          "@type": "ListItem",
          position: i + 1,
          name,
          item: origin + url,
        })),
      };
    const head = `<title>${escape(title)} | Geowatch</title>
    <link data-page rel="canonical" href="${canonical}" />${Object.entries(alternate).map(([code, path]) => `
    <link data-page rel="alternate" hreflang="${code}" href="${origin + path}" />`).join("")}
    <meta data-page name="description" content="${escape(description)}" />
    <meta data-page property="og:type" content="website" />
    <meta data-page property="og:site_name" content="Geowatch" />
    <meta data-page property="og:locale" content="${lang === "pt-BR" ? "pt_BR" : "en_US"}" />
    <meta data-page property="og:url" content="${canonical}" />
    <meta data-page property="og:title" content="${escape(title)} | Geowatch" />
    <meta data-page property="og:description" content="${escape(description)}" />
    <meta data-page property="og:image" content="${origin}/${image}.webp" />
    <meta data-page name="twitter:card" content="summary" />
    <script data-page type="application/ld+json">${json(entity)}</script>
    <script data-page type="application/json" id="mapRoute">${json({ ...route, topics, bands })}</script>`;
    if (layout) {
      files[path] = ["text/html", layout(head)];
      continue;
    }
    const guide = `<article id="guideContent" lang="${lang}"><nav>${trail.map(([url, label]) => a(url, label)).join(" / ")}</nav><h1>${escape(title.split(" | ")[0])}</h1>${para(description)}${body}</article>`;
    const html = template
      .replace('lang="pt-BR"', 'lang="' + lang + '"')
      .replace(
        /<title>[\s\S]*?\/>\n    <link rel="preconnect"/,
        () => head + '\n    <link rel="preconnect"',
      )
      .replace("<!-- map guide -->", () => guide);
    files[path] = ["text/html", html];
  }
  files["/sitemap.xml"] = [
    "application/xml",
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      addresses.map((loc) => "<url><loc>" + loc + "</loc></url>").join("\n") +
      "\n</urlset>\n",
  ];
  files["/robots.txt"] = [
    "text/plain",
    "User-agent: *\nAllow: /\nSitemap: " + origin + "/sitemap.xml\n",
  ];
  for (const name of ["llms.txt", "llm.txt"])
    files["/" + name] = ["text/plain", fs.readFileSync("llms.txt", "utf8")];
  return files;
}
