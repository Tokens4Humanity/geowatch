// Heat hour by hour in Brazil: how hot it feels in the shade, INMET warnings and what to do.
// Three marks with one meaning each: the fill is the forecast, the outline with a tag is INMET, the blue ring is the chosen place.
(() => {
  const hour = 3600000,
    day = 24 * hour,
    days = 5,
    span = days * 24,
    brasilia = -3,
    model = "icon_global",
    // The hours in a reading, and the age at which the next one is late.
    length = 146,
    overdue = 4 * hour,
    // One visitor asks for at most this many places when the server has no copy.
    budget = 240,
    island = "2605459",
    site = "https://avisos.inmet.gov.br/";
  // Levels of the US National Weather Service. The shade follows the degree inside a level and jumps between levels.
  const levels = [
    {
      from: 52,
      to: 60,
      pt: "Calor extremo",
      en: "Extreme heat",
      ends: ["#ffffff", "#ffffff"],
    },
    {
      from: 39,
      to: 45,
      pt: "Calor perigoso",
      en: "Dangerous heat",
      ends: ["#ffb950", "#ffdc94"],
    },
    {
      from: 32,
      to: 39,
      pt: "Muito cuidado",
      en: "Extreme caution",
      ends: ["#cb3560", "#f46f3d"],
    },
    {
      from: 27,
      to: 32,
      pt: "Atenção",
      en: "Caution",
      ends: ["#63306f", "#7a3074"],
    },
  ];
  const levelOf = (v) => levels.findIndex(({ from }) => v >= from);
  // The heat index, in the shade: https://www.wpc.ncep.noaa.gov/html/heatindex_equation.shtml
  const felt = (air, damp) => {
    const f = air * 1.8 + 32,
      simple = (0.5 * (f + 61 + (f - 68) * 1.2 + damp * 0.094) + f) / 2;
    let index = simple;
    if (simple >= 80) {
      index =
        -42.379 +
        2.04901523 * f +
        10.14333127 * damp -
        0.22475541 * f * damp -
        0.00683783 * f * f -
        0.05481717 * damp * damp +
        0.00122874 * f * f * damp +
        0.00085282 * f * damp * damp -
        0.00000199 * f * f * damp * damp;
      if (damp < 13 && f <= 112)
        index -= ((13 - damp) / 4) * Math.sqrt((17 - Math.abs(f - 95)) / 17);
      else if (damp > 85 && f >= 80 && f <= 87)
        index += ((damp - 85) / 10) * ((87 - f) / 5);
    }
    // Two decimals, so that the degree on a label never contradicts its color.
    return Math.round(((index - 32) / 1.8) * 100) / 100;
  };
  const deg = (v) => (Number.isFinite(v) ? Math.floor(v) + "°" : "-");

  // The regions of heat-br.json with their municipalities. The forecast is for the main city of each.
  const unpack = ({ clocks, grid, regions }, { cities, decodeLine }) => {
    const towns = new Map(),
      list = [];
    const add = (code, main, clock, rings, members) => {
      const place = {
        code,
        main,
        clock,
        rings,
        towns: members,
        people: members.reduce((sum, { people }) => sum + people, 0),
        lat: cities[main][1],
        lng: cities[main][2],
        // The states of the north where the forecast was tested apart.
        amazon: code < "17",
        island: main === island,
      };
      list.push(place);
      for (const town of members) towns.set(town.code, place);
    };
    for (const [code, , main, clock, outlines, line] of regions) {
      const rings = outlines.map((outline) => decodeLine(outline, grid)),
        members = [...decodeLine(line, 1)].map(([town, people]) => {
          const id = code.slice(0, 2) + String(town).padStart(5, "0");
          return { code: id, people, clock: clocks[id] ?? clock };
        }),
        away = (town) => town.code === island,
        // Fernando de Noronha is 541 km from Recife, the city of the forecast of its region.
        sea = (ring) =>
          members.some(away) && ring.every(([, lng]) => lng > -33.5);
      add(
        code,
        main,
        clock,
        rings.filter((ring) => !sea(ring)),
        members.filter((town) => !away(town)),
      );
      if (members.some(away))
        add(
          island,
          island,
          clocks[island],
          rings.filter(sea),
          members.filter(away),
        );
    }
    return { regions: list, towns };
  };
  const clockOf = (place, town) =>
    place.towns.find(({ code }) => code === town)?.clock ?? place.clock;
  const hourIn = (clock, ms) => new Date(ms + clock * hour).getUTCHours();
  const midnight = (now) =>
    Math.floor((now + brasilia * hour) / day) * day - brasilia * hour;
  // The days of a place, by its clock. Day 0 is today. `first` is the first hour of the forecast.
  const calendar = (clock, first, now) => {
    const start = first + (brasilia - clock) * hour,
      today = start + Math.floor((now - start) / day) * day,
      at = (k, h = 0) => today + k * day + h * hour;
    return {
      at,
      hour: Math.floor((now - today) / hour),
      index: (k, h) => Math.round((at(k, h) - first) / hour),
    };
  };

  // What this page knows of the forecast.
  //   fresh  the copy of the server
  //   late   the same, overdue but less than a day old
  //   own    the server has none: this device read some regions
  //   none   nobody answered
  const keeper = ({ regions, decodeLine, server, ask, now = Date.now }) => {
    const places = new Map(
      regions
        .filter((place) => !place.island)
        .map((place) => [place.code, place]),
    );
    let copy = null,
      own = { at: 0, first: 0, hours: new Map() },
      spent = 0,
      tried = false,
      queue = Promise.resolve();
    const hoursOf = (pairs) =>
      pairs.map(([air, damp]) => ({ air, damp, feels: felt(air, damp) }));
    const complete = (hours) => {
      if (
        hours.length < length ||
        !hours.every(({ feels }) => Number.isFinite(feels))
      )
        throw Error("Incomplete forecast");
      return hours;
    };
    const unline = (feed) => {
      if (
        feed?.model !== model ||
        !(now() - feed.at < day) ||
        !Number.isFinite(feed.first)
      )
        throw Error("Unreadable forecast");
      const lines = new Map(feed.rows),
        hours = new Map();
      for (const code of places.keys())
        hours.set(
          code,
          complete(
            hoursOf(
              [...decodeLine(lines.get(code) || "", 1)].map(([air, damp]) => [
                air / 10,
                damp,
              ]),
            ),
          ),
        );
      return { at: feed.at, first: feed.first, delayed: !!feed.delayed, hours };
    };
    // The same checks as the server makes on the same service.
    const answered = (list, codes, first) => {
      if (list.length !== codes.length) throw Error("Incomplete forecast");
      return list.map(
        (
          {
            location_id: order = 0,
            latitude,
            longitude,
            utc_offset_seconds,
            hourly,
            hourly_units,
          },
          i,
        ) => {
          const { lat, lng } = places.get(codes[i]);
          if (
            order !== i ||
            !(
              Math.abs(latitude - lat) < 0.3 && Math.abs(longitude - lng) < 0.3
            ) ||
            utc_offset_seconds !== brasilia * 3600 ||
            hourly_units.temperature_2m !== "°C" ||
            hourly_units.relative_humidity_2m !== "%" ||
            Date.parse(hourly.time[0] + ":00-03:00") !== first
          )
            throw Error("Unreadable forecast");
          const { temperature_2m: air, relative_humidity_2m: damp } = hourly;
          return complete(
            hoursOf(
              Array.from({ length }, (_, h) => [air[h] ?? NaN, damp[h] ?? NaN]),
            ),
          );
        },
      );
    };
    async function readOwn(codes) {
      const first = midnight(now());
      if (own.first !== first) own = { at: now(), first, hours: new Map() };
      const wanted = codes.filter(
        (code) => places.has(code) && !own.hours.has(code),
      );
      while (wanted.length && spent < budget) {
        const some = wanted.splice(0, Math.min(60, budget - spent)),
          at = (key) =>
            some.map((code) => places.get(code)[key].toFixed(4)).join();
        spent += some.length;
        const list = await ask(
          "https://api.open-meteo.com/v1/forecast?latitude=" +
            at("lat") +
            "&longitude=" +
            at("lng") +
            "&hourly=temperature_2m,relative_humidity_2m&models=" +
            model +
            "&forecast_days=7&timezone=America/Sao_Paulo",
        );
        answered([list].flat(), some, first).forEach((hours, i) =>
          own.hours.set(some[i], hours),
        );
      }
    }
    const held = () => copy && now() - copy.at < day;
    return {
      // Reads the copy of the server. Without one, reads the regions in `codes` from the service.
      load(codes, { again = true } = {}) {
        // Nothing is missing while it is being asked for.
        if (again) tried = false;
        queue = queue.then(async () => {
          if (again || !tried)
            try {
              copy = unline(await server());
            } catch {}
          if (!held()) await readOwn(codes).catch(() => {});
          tried = true;
        });
        return queue;
      },
      view: () =>
        held()
          ? {
              state:
                copy.delayed || now() - copy.at > overdue ? "late" : "fresh",
              ...copy,
            }
          : own.hours.size && own.first === midnight(now())
            ? { state: "own", ...own }
            : {
                state: tried ? "none" : "loading",
                at: 0,
                first: midnight(now()),
                hours: new Map(),
              },
    };
  };

  // A reading says something about now for 3 hours. The panel checks it again each time, because INMET may have stopped answering.
  const recent = (time, now) => time <= now + hour && now - time <= 3 * hour;
  // The INMET station of a municipality, only while its reading says something about here and now.
  // INMET picks it, and measures it, from the middle of the municipality, which can be more than 100 km from the city.
  // `away` gives the meters from the city to a point.
  const station = (answer, now, away) => {
    const { estacao, dados } = answer ?? {},
      [lat, lng] = [estacao?.LATITUDE, estacao?.LONGITUDE].map((text) =>
        /^-?\d{1,3}(\.\d+)?$/.test(text) ? +text : NaN,
      ),
      km =
        Math.abs(lat) <= 90 && Math.abs(lng) <= 180
          ? away([lat, lng]) / 1000
          : NaN,
      air = parseFloat(dados?.TEM_INS),
      damp = parseFloat(dados?.UMD_INS),
      time = Date.parse(
        dados?.DT_MEDICAO +
          "T" +
          String(dados?.HR_MEDICAO)
            .padStart(4, "0")
            .replace(/^(..)(..)$/, "$1:$2") +
          ":00Z",
      );
    return km <= 60 &&
      recent(time, now) &&
      air > -20 &&
      air < 55 &&
      damp > 0 &&
      damp <= 100
      ? { name: String(estacao.NOME), km, air, damp, time }
      : null;
  };

  const sources = {
    health: [
      "Ministério da Saúde",
      "Brazil's Ministry of Health",
      "https://www.gov.br/saude/pt-br/assuntos/noticias/2026/dezembro/ministerio-da-saude-alerta-para-aumento-do-calor-e-reforca-medidas-de-protecao-para-o-ano-novo",
    ],
    defense: [
      "Defesa Civil Nacional",
      "Brazil's Civil Defense",
      "https://agenciagov.ebc.com.br/noticias/202612/confira-dicas-para-se-proteger-dos-efeitos-extremos-do-el-nino-neste-verao",
    ],
    who: [
      "Organização Mundial da Saúde",
      "World Health Organization",
      "https://www.who.int/news-room/fact-sheets/detail/climate-change-heat-and-health",
    ],
    inmet: ["Meteorologia", "Weather service", site],
    forecast: ["previsão", "forecast"],
  };
  const listed = (names, t) =>
    [names.slice(0, -1).join(", "), names.at(-1)]
      .filter(Boolean)
      .join(t(" e ", " and "));
  const signs = (t) => [
    [
      t(
        "Tontura, dor de cabeça, náusea, cãibra ou fraqueza:",
        "Dizziness, headache, nausea, cramps or weakness:",
      ),
      t(
        "vá para um lugar fresco, beba água e, se não passar, procure uma unidade de saúde.",
        "go somewhere cool, drink water and, if it does not pass, go to a health center.",
      ),
    ],
    [
      t(
        "Confusão, comportamento estranho, sonolência intensa, convulsão, desmaio ou corpo muito quente:",
        "Confusion, strange behavior, extreme drowsiness, a seizure, fainting or a very hot body:",
      ),
      t(
        "ligue 192 e resfrie a pessoa com água fresca ou toalhas úmidas. Não dê líquidos a quem está confuso, sonolento ou inconsciente.",
        "call 192 and cool the person with cool water or damp towels. Give no fluids to anyone confused, drowsy or unconscious.",
      ),
    ],
    [
      "",
      t(
        "Defesa Civil: 199. Bombeiros: 193.",
        "Civil Defense: 199. Firefighters: 193.",
      ),
    ],
  ];

  // Hours and dates as people say them. The language may change while the view is open.
  const phrases = ({ t, locale }) => {
    const clock = (h) =>
        t(h + "h", h === 24 ? "midnight" : String(h).padStart(2, "0") + ":00"),
      // Hour 0 is the start of the day and hour 24 its end. "Meia-noite" says only the end.
      at = (h) =>
        h === 24 ? "à meia-noite" : (h < 2 ? "à " : "às ") + h + "h",
      from = (h) =>
        h === 24 ? "da meia-noite" : (h < 2 ? "da " : "das ") + h + "h",
      date = (ms, zone, options) =>
        new Date(ms + zone * hour).toLocaleDateString(locale(), {
          timeZone: "UTC",
          ...options,
        }),
      weekday = (ms, zone, style = "long") =>
        date(ms, zone, { weekday: style })
          .replace("-feira", "")
          .replace(".", ""),
      time = (ms, zone) =>
        new Date(ms + zone * hour).toISOString().slice(11, 16),
      moment = (ms, zone) =>
        date(ms, zone, { weekday: "short", day: "numeric", month: "short" })
          .replace(/\./g, "")
          .replace(" de ", " ")
          // The day and the month stay on one line.
          .replace(/ (?=\S+$)/, "\u00a0") +
        ", " +
        time(ms, zone),
      local = (zone) =>
        zone === brasilia ? "" : t(", hora local", ", local time");
    return {
      clock,
      at: (h) => t(at(h), "at " + clock(h)),
      about: (h) => t("por volta " + from(h), "at about " + clock(h)),
      until: (h) => t("até por volta " + from(h), "until about " + clock(h)),
      weekday,
      on: (ms, zone) => {
        const name = weekday(ms, zone);
        return t((/^(sá|do)/.test(name) ? "no " : "na ") + name, "on " + name);
      },
      numeric: (ms, zone) =>
        weekday(ms, zone) +
        ", " +
        date(ms, zone, { day: "2-digit", month: "2-digit" }),
      moment: (ms, zone) => moment(ms, zone) + local(zone),
      // When something was read. On another day the hour alone would sound like today's.
      read: (ms, now, zone) =>
        date(ms, zone) === date(now, zone)
          ? t("lido às ", "read at ") + time(ms, zone)
          : t("lido em ", "read on ") + moment(ms, zone),
      // A warning that has not started is told with its start.
      term: ({ start, end }, now, zone) =>
        (start > now
          ? t("de ", "from ") + moment(start, zone) + t(" até ", " until ")
          : t("até ", "until ")) +
        moment(end, zone) +
        local(zone),
      // From the first to the last hour of the 32° level, which end when the last one does.
      hours: (a, b) =>
        a === 0 && b === 24
          ? t("o dia todo", "all day")
          : a === 0
            ? t("até por volta " + from(b), "until about " + clock(b))
            : t(
                "mais ou menos " + from(a) + " " + at(b),
                "from about " + clock(a) + " to " + clock(b),
              ),
    };
  };
  const levelName = (v, t) => {
    const level = levels[levelOf(v)];
    return level ? t(level.pt, level.en) : t("Menos de 27°", "Below 27°");
  };
  const levelLine = (v, h, host) => {
    const { t } = host;
    if (!Number.isFinite(v))
      return t("Sem previsão agora", "No forecast right now");
    // The forecast misses many hours of 39° or more, so none of them is written down.
    return levelName(v, t) + (v >= 39 ? "" : " " + phrases(host).at(h));
  };
  const stationLine = ({ name, km, air, damp, time }, clock, host) => {
    const { t, locale, nice } = host;
    return {
      mark: "station",
      title:
        air.toLocaleString(locale(), { minimumFractionDigits: 1 }) +
        t("° no ar, umidade de ", "° in the air, humidity of ") +
        damp +
        "%",
      text:
        t("Medido ", "Measured ") +
        phrases(host).at(hourIn(clock, time)) +
        t(" na estação ", " at the station ") +
        nice(name) +
        (km < 1
          ? t(", a menos de 1 km", ", less than 1 km away")
          : t(", a ", ", ") + Math.round(km) + t(" km", " km away")),
    };
  };
  const stateNote = ({ state, at, hours }, now, { t }) => {
    const age = Math.max(1, Math.floor((now - at) / hour)),
      count = hours.size;
    return (
      {
        late: t(
          `Previsão lida há ${age} h. A próxima está atrasada.`,
          `Forecast read ${age} h ago. The next one is late.`,
        ),
        own: t(
          `Previsão nacional indisponível. Este aparelho leu ${count} ${count === 1 ? "região" : "regiões"}.`,
          `National forecast unavailable. This device read ${count} region${count === 1 ? "" : "s"}.`,
        ),
        none: t(
          "Horas indisponíveis agora. Os alertas oficiais e os cuidados continuam valendo.",
          "Hours unavailable right now. Official warnings and the advice still apply.",
        ),
      }[state] || ""
    );
  };

  const isHeat = ({ event }) => /calor/i.test(event),
    codesOf = new WeakMap();
  // The municipalities that a warning names.
  const under = (warning) => {
    if (!codesOf.has(warning)) codesOf.set(warning, new Set(warning.cities));
    return codesOf.get(warning);
  };
  const warningName = ({ event, level }, { t, inmet }) =>
    t(event[0] + event.slice(1).toLowerCase(), inmet.events[event] || event) +
    ", " +
    t(level, inmet.levels[level].en);
  // What the last answer of INMET is worth now. After 45 minutes it is not an answer about now, also before the next one fails.
  const standing = ({ rows, partial, time, fails }, now) => {
    const old = now - time > 45 * 60000;
    return {
      rows,
      state: old ? (fails ? "failed" : "loading") : partial ? "partial" : "ok",
      stale: time && old ? time : 0,
    };
  };
  // The heat warnings of a list and what is not known besides them. Silence is told apart from an answer.
  const heatLines = (warnings, { state }, { t }, ahead, when) => {
    if (state === "ok")
      return warnings.length
        ? warnings
        : [
            {
              mark: "quiet",
              title:
                (ahead
                  ? t(
                      "Ainda sem alerta de calor",
                      "No heat warning yet",
                    )
                  : t("Sem alerta de calor", "No heat warning")) +
                when,
            },
          ];
    if (state === "loading")
      return [
        ...warnings,
        {
          mark: "quiet",
          title: t("Consultando alertas de calor…", "Checking heat warnings…"),
        },
      ];
    return [
      ...warnings,
      {
        mark: "quiet",
        title:
          state === "partial"
            ? t("Lista de alertas de calor incompleta", "Incomplete heat warning list")
            : t("Alertas de calor indisponíveis", "Heat warnings unavailable"),
        text:
          (warnings.length
            ? t("Pode haver outro aviso", "Another warning may be")
            : t("Pode haver aviso", "A warning may be")) +
          t(
            " em vigor. Consulte a fonte oficial",
            " in force. Check the official source",
          ),
        href: site,
      },
    ];
  };

  // What to do without a forecast. No hours here.
  const general = (t) => [
    {
      mark: "shade",
      text: t(
        "Fique em lugar fresco, ventilado e com sombra.",
        "Stay somewhere cool, shaded and with moving air.",
      ),
      from: ["health"],
    },
    {
      mark: "clock",
      text: t(
        "Evite esforço e sol nas horas mais quentes do dia.",
        "Avoid effort and sun in the hottest hours of the day.",
      ),
      from: ["defense"],
    },
    water(t),
    work(t),
    windows(t),
    visit(t),
  ];
  const work = (t) => ({
    mark: "work",
    text: t(
      "Quem trabalha no sol precisa de pausas regulares na sombra e água à mão.",
      "Anyone working in the sun needs regular breaks in the shade and water at hand.",
    ),
    from: ["health"],
  });
  const visit = (t) => ({
    mark: "visit",
    text: t(
      "Visite ou telefone para idosos que moram sozinhos.",
      "Visit or call older people who live alone.",
    ),
    from: ["health"],
  });
  const water = (t, dry) => ({
    mark: "water",
    text: t(
      "Beba água ao longo do dia, mesmo sem sede. Se o médico limitou seus líquidos, siga o limite dele.",
      "Drink water through the day, even if you are not thirsty. If a doctor limits your fluids, keep to that limit.",
    ),
    from: dry ? ["health", "inmet"] : ["health"],
  });
  const windows = (t, storm) => ({
    mark: "window",
    text:
      t(
        "De dia, feche janelas e cortinas quando a rua estiver mais quente que a casa. De noite, abra quando a rua estiver mais fresca",
        "By day, close windows and curtains when it is hotter outside than in. At night, open them when it is cooler outside",
      ) +
      (storm
        ? t(" e feche se vier temporal.", " and close them if a storm comes.")
        : "."),
    from: storm ? ["who", "defense"] : ["who"],
  });

  // Everything the panel and the shared message say of one place on one day.
  // `seen` is the last reading of the station. INMET may not have answered since.
  const report = (
    { place, town, day: k, now, forecast, official, seen },
    host,
  ) => {
    const { t, cities, cityName } = host,
      say = phrases(host),
      zone = clockOf(place, town),
      cal = calendar(zone, forecast.first, now),
      all = forecast.hours.get(place.code) || [],
      past = k ? -1 : cal.hour,
      city = cities[place.main][0],
      hoursOf = (d, a = 0, b = 24) =>
        Array.from({ length: b - a }, (_, i) => ({
          h: a + i,
          ...all[cal.index(d, a + i)],
        })).filter(({ feels }) => Number.isFinite(feels)),
      most = (list, key = "feels") =>
        list.reduce((a, b) => (b[key] > a[key] ? b : a)),
      least = (list, key = "feels") =>
        list.reduce((a, b) => (b[key] < a[key] ? b : a));
    const members = town ? [town] : place.towns.map(({ code }) => code),
      known = (d) =>
        official.rows
          .map((warning) => ({
            warning,
            count: members.filter((code) => under(warning).has(code)).length,
          }))
          .filter(
            ({ warning, count }) =>
              count && warning.end > (d ? cal.at(d) : now),
          ),
      warningsOn = (d) =>
        known(d).filter(({ warning }) => warning.start < cal.at(d + 1)),
      warned = warningsOn(k),
      // INMET publishes ahead, so a heat wave that starts on a later day is told too.
      hot = known(k).filter(({ warning }) => isHeat(warning)),
      storm = warned.some(({ warning }) =>
        /tempestade|chuva/i.test(warning.event),
      ),
      today = hoursOf(k);
    const flag = ({ warning, count }) => ({
      mark: "flag",
      level: warning.level,
      id: warning.id,
      title:
        warningName(warning, host) +
        (town || under(warning).has(place.main)
          ? ""
          : t(", fora de ", ", not in ") + city),
      text:
        t("Alerta oficial, ", "Official warning, ") +
        say.term(warning, now, zone) +
        (count < members.length
          ? t(
              `, em ${count} de ${members.length} municípios`,
              `, in ${count} of ${members.length} municipalities`,
            )
          : "") +
        (official.stale ? ", " + say.read(official.stale, now, zone) : ""),
    });

    // How far the forecast was from 88 airports: docs/SOURCES.md.
    const error = (strong) =>
      place.amazon
        ? t(
            "Na Amazônia a previsão erra em média quase 3°",
            "In the Amazon the forecast is off by almost 3° on average",
          ) +
          (strong
            ? t(
                " e deixa de mostrar a maior parte das horas de calor perigoso.",
                " and misses most hours of dangerous heat.",
              )
            : ".")
        : t(
            "A previsão erra em média de 2° a 2,5°",
            "The forecast is off by 2 to 2.5° on average",
          ) +
          (strong
            ? t(
                " e mostra menos horas de calor perigoso do que acontecem.",
                " and shows fewer hours of dangerous heat than there are.",
              )
            : ".");
    const forecastLines = (on) => {
      if (place.island)
        return [
          {
            mark: "clock",
            title: t("Sem previsão para a ilha", "No forecast for the island"),
            text: t(
              "A mais próxima é a de Recife, a 541 km",
              "The closest is for Recife, 541 km away",
            ),
          },
        ];
      if (!all.length)
        return [
          forecast.state === "loading" || forecast.reading
            ? {
                mark: "clock",
                title: t("Lendo a previsão…", "Reading the forecast…"),
              }
            : {
                mark: "clock",
                title: t(
                  "Horas indisponíveis agora",
                  "Hours unavailable right now",
                ),
                text: t(
                  "A previsão não respondeu",
                  "The forecast did not answer",
                ),
              },
        ];
      const of = t("Previsão para ", "Forecast for ") + city,
        // From 37° the usual error is enough to reach dangerous heat. From 39° the forecast has it, and the line says so.
        // Neither gives an hour, and both hold until the day ends.
        danger = (feels, when, its) =>
          feels < 39
            ? t("Pode chegar a calor perigoso", "May reach dangerous heat") +
              when
            : levelName(feels, t) +
              t(" na previsão ", " in ") +
              its +
              t("", " forecast");
      if (today.length < 24) {
        // A forecast read just after midnight in Brasília starts in the evening of the west. The rest of that day is told.
        const { feels } = !k && today.length === 24 - past ? most(today) : {},
          when = on
            ? t(" hoje à noite", " tonight")
            : t(" à noite", " at night");
        return [
          {
            mark: "clock",
            title: !feels
              ? t("Previsão incompleta", "Incomplete forecast") + on
              : feels < 37
                ? levelName(feels, t) + when
                : danger(
                    feels,
                    when,
                    on
                      ? t("de hoje à noite", "tonight's")
                      : t("da noite", "the night's"),
                  ),
            text: feels ? of + ". " + error(feels >= 32) : "",
          },
        ];
      }
      const top = most(today),
        shade = t(
          `pico de ${deg(top.feels)} à sombra`,
          `peak of ${deg(top.feels)} in the shade`,
        ),
        // Heat that may be dangerous has no hour, not even the one of the peak.
        risk = top.feels >= 37,
        weekday = say.weekday(cal.at(k), zone),
        run = today.filter(({ feels }) => feels >= 31).map(({ h }) => h);
      return [
        risk && {
          mark: "heat",
          title: danger(
            top.feels,
            on,
            !on
              ? t("do dia", "the day's")
              : k
                ? t("de " + weekday, weekday + "'s")
                : t("de hoje", "today's"),
          ),
          text: of + ": " + shade,
        },
        {
          mark: "clock",
          title:
            top.feels < 27
              ? t("Menos de 27°", "Below 27°") + on
              : top.feels < 32
                ? t("Atenção", "Caution") + on
                : t("Muito cuidado", "Extreme caution") +
                  on +
                  ", " +
                  say.hours(run[0], run.at(-1) + 1),
          text:
            (risk
              ? ""
              : of +
                ": " +
                (top.h < past
                  ? t("o ", "the ") + shade + t(" foi ", " was ")
                  : shade + ", ") +
                say.about(top.h) +
                ". ") + error(top.feels >= 32),
        },
      ].filter(Boolean);
    };
    const dusk = Math.max(21, past),
      night = hoursOf(k, dusk, 31),
      nightLine = () => {
        const [a, b] = [least(night).feels, most(night).feels];
        return {
          mark: "moon",
          title:
            deg(a) === deg(b)
              ? t("De noite, cerca de ", "At night, about ") + deg(a)
              : t(
                  `De noite, cerca de ${deg(a)} a ${deg(b)}`,
                  `At night, about ${deg(a)} to ${deg(b)}`,
                ),
          text:
            t("Previsão", "Forecast") +
            (b < 39
              ? t(`, das ${dusk}h às 6h`, `, ${say.clock(dusk)} to 06:00`)
              : ""),
        };
      };
    const factsOf = (on) => [
      ...heatLines(
        hot.map(flag),
        official,
        host,
        k,
        k && on ? t(" para ", " for ") + say.weekday(cal.at(k), zone) : on,
      ),
      ...forecastLines(on),
      ...(night.length === 31 - dusk ? [nightLine()] : []),
      ...warned.filter(({ warning }) => !isHeat(warning)).map(flag),
    ];

    // The hours to avoid: 10:00 to 17:00 by the Civil Defense, and longer when 31° or dry air comes before or after.
    // Heat that lasts past midnight ends at `early`, when the morning is cooler before `a`.
    const avoid = (d) => {
      const list = hoursOf(d),
        heat = list.filter(({ feels }) => feels >= 31).map(({ h }) => h),
        dry = list.filter(({ damp }) => damp <= 30).map(({ h }) => h),
        warm =
          heat.length > 0 ||
          warningsOn(d).some(({ warning }) => isHeat(warning)),
        both = [...heat, ...dry];
      // Of a day that is nearly over only the last hours may be known.
      if (!both.length && !warm && (d || list.length === 24)) return null;
      let a = Math.min(10, ...both.filter((h) => h > 4));
      while (both.includes(a - 1)) a--;
      let early = Math.max(0, ...both.filter((h) => h < a).map((h) => h + 1));
      if (early && (a < 6 || a - early < 2)) a = early = 0;
      const b = Math.max(17, ...both.map((h) => h + 1));
      return {
        a,
        b,
        early,
        warm,
        dry: dry.length > 0,
        longer: a !== 10 || b !== 17 || early > 0,
      };
    };
    // 10:00 and 17:00 are exact. The other hours come from the forecast and are approximate.
    const after = (b, go = t("vá ", "go ")) =>
      b === 17
        ? go + t("depois das 17h", "after 17:00")
        : t("espere ", "wait ") + say.until(b);
    const goOut = ({ a, b, early }, past = -1) =>
      [
        a > 5 &&
          (early && past < early
            ? t(
                `vá mais ou menos entre ${early}h e ${a}h`,
                `go between about ${say.clock(early)} and ${say.clock(a)}`,
              )
            : a === 10
              ? t("vá antes das 10h", "go before 10:00")
              : t("vá " + say.until(a), "go before about " + say.clock(a))),
        b < 22 && after(b, a > 5 ? "" : undefined),
      ]
        .filter(Boolean)
        .join(t(" ou ", " or "));
    const stay = ({ a, b, early }) => {
      const end =
          b === 24
            ? t("à meia-noite", "to midnight")
            : t("às " + b + "h", "to " + say.clock(b)),
        upTo = (h) =>
          t("Até por volta das " + h + "h", "Until about " + say.clock(h));
      if (past < 0 && !a && b === 24) return t("O dia todo", "All day");
      if (past >= a || !a)
        return b === 24
          ? t("Até a meia-noite", "Until midnight")
          : b === 17
            ? t("Até as 17h", "Until 17:00")
            : upTo(b);
      const range =
        a === 10
          ? t("Das 10h ", "From 10:00 ") +
            (b === 17 || b === 24 ? end : say.until(b))
          : t(
              "Mais ou menos das " + a + "h ",
              "From about " + say.clock(a) + " ",
            ) + end;
      return early && past < early
        ? upTo(early) +
            t(" e ", " and ") +
            range[0].toLowerCase() +
            range.slice(1)
        : range;
    };
    const adviceOf = (tomorrow) => {
      if (forecast.state === "loading" || forecast.reading) return [];
      if (!all.length) return general(t);
      const list = [],
        add = (mark, text, ...from) => list.push({ mark, text, from }),
        window = avoid(k),
        need = t(
          "Se precisar sair ou se exercitar, ",
          "If you need to go out or exercise, ",
        );
      if (window) {
        const { a, b, warm, dry, longer } = window,
          next = !k && avoid(1),
          may = goOut(window, past),
          then = next && goOut(next),
          cool = today.filter(({ h }) => h > 4 && h < 22 && (h < 10 || h > 16));
        if (warm && past < b)
          add(
            "shade",
            stay(window) +
              (b > 19
                ? t(
                    ", fique em lugar fresco e ventilado.",
                    ", stay somewhere cool with moving air.",
                  )
                : t(
                    ", fique em lugar fresco, ventilado e com sombra.",
                    ", stay somewhere cool, shaded and with moving air.",
                  )) +
              (b > 21
                ? t(
                    " Se sair à noite, leve água e faça pausas.",
                    " If you go out at night, take water and rest often.",
                  )
                : ""),
            "health",
            ...(longer ? ["forecast"] : []),
          );
        let text = "";
        if (past < a && may) text = need + may + ".";
        else if (past < b && b < 22) text = need + after(b) + ".";
        else if (past < a && cool.length) {
          const best = least(cool);
          text =
            best.feels < 31 && best.damp > 30
              ? t(
                  "Evite esforço o dia todo. A hora menos quente deve ser ",
                  "Avoid effort all day. The least hot hour should be ",
                ) +
                say.about(best.h) +
                "."
              : t(
                  "Evite esforço o dia todo, inclusive de manhã cedo e à noite.",
                  "Avoid effort all day, early morning and night included.",
                );
        } else
          text = [
            past < b &&
              t(
                "Evite esforço pelo resto do dia.",
                "Avoid effort for the rest of the day.",
              ),
            then
              ? tomorrow +
                t(
                  ", se precisar sair ou se exercitar, ",
                  ", if you need to go out or exercise, ",
                ) +
                then +
                "."
              : next &&
                tomorrow +
                  t(", evite esforço o dia todo.", ", avoid effort all day."),
          ]
            .filter(Boolean)
            .join(" ");
        if (text)
          add(
            "clock",
            text,
            "defense",
            ...(longer || (next?.longer && text.includes(tomorrow))
              ? ["forecast"]
              : []),
            ...(dry ? ["inmet"] : []),
          );
      }
      list.push(
        water(
          t,
          today.some(({ damp }) => damp <= 30) ||
            warned.some(({ warning }) => /umidade/i.test(warning.event)),
        ),
      );
      if (window?.warm) {
        list.push(...(past < 17 ? [work(t)] : []), windows(t, storm));
        const dark = hoursOf(k, 19, 31);
        if (dark.length === 12 && least(dark, "air").air >= 25)
          add(
            "moon",
            t(
              "A noite não refresca. Alivie o corpo com banho ou toalhas úmidas.",
              "The night stays hot. Cool the body with a shower or damp towels.",
            ),
            "health",
          );
      }
      if (today.length && most(today, "air").air >= 37)
        add(
          "fan",
          t(
            "Se dentro de casa passar de 40°, desligue o ventilador, molhe a pele e vá para um lugar mais fresco.",
            "If it gets above 40° indoors, turn the fan off, wet your skin and go somewhere cooler.",
          ),
          "who",
        );
      if (window?.warm) list.push(visit(t));
      if (storm)
        add(
          "storm",
          t(
            "Se ventar forte, não se abrigue debaixo de árvores.",
            "In strong wind, do not take shelter under trees.",
          ),
          "inmet",
        );
      return list;
    };

    const facts = factsOf(
      " " + (k ? say.on(cal.at(k), zone) : t("hoje", "today")),
    );
    if (!k && seen && recent(seen.time, now))
      facts.splice(
        facts.findLastIndex(({ mark }) => mark === "clock") + 1,
        0,
        stationLine(seen, zone, host),
      );
    const title = cityName(town || place.main),
      next = say.on(cal.at(1), zone),
      // A message is read on another day, so it names the date and not "today".
      share = [
        "*" +
          t("Calor: ", "Heat: ") +
          title +
          ", " +
          say.numeric(cal.at(k), zone) +
          "*",
        ...factsOf("").map(
          ({ title, text }) => title + (text ? ". " + text : ""),
        ),
        "",
        ...adviceOf(next[0].toUpperCase() + next.slice(1)).map(
          ({ text, from }) =>
            "- " +
            text +
            " (" +
            listed(
              from.map((id) => t(...sources[id])),
              t,
            ) +
            ")",
        ),
        "",
        ...signs(t).map((parts) => parts.filter(Boolean).join(" ")),
        ...(all.length
          ? [
              "",
              t(
                "Previsão: ICON, pelo Open-Meteo, lida em ",
                "Forecast: ICON, through Open-Meteo, read on ",
              ) + say.moment(forecast.at, zone),
            ]
          : []),
      ].join("\n");
    return {
      title,
      facts,
      note:
        forecast.state === "late" && all.length
          ? stateNote(forecast, now, host)
          : "",
      advice: adviceOf(t("Amanhã", "Tomorrow")),
      share,
    };
  };

  // The hottest hour of each region on a day of the country, hottest first.
  const hottest = ({ regions, forecast, official, day: k, now }) => {
    const date = (clock) => Math.floor((now + clock * hour) / day);
    return regions
      .flatMap((region) => {
        const when = calendar(region.clock, forecast.first, now),
          // Just after midnight in Brasília, that day is still tomorrow in the west.
          d = k + date(brasilia) - date(region.clock),
          list = forecast.hours.get(region.code) || [],
          hours = Array.from({ length: 24 }, (_, h) => ({
            h,
            feels: list[when.index(d, h)]?.feels,
          }));
        if (!hours.every(({ feels }) => Number.isFinite(feels))) return [];
        const top = hours.reduce((a, b) => (b.feels > a.feels ? b : a));
        return [
          {
            region,
            ...top,
            // Hot, and no heat warning is published for that day or a later one.
            free:
              top.feels >= 32 &&
              official.state === "ok" &&
              !official.rows.some(
                (row) =>
                  isHeat(row) &&
                  row.end > Math.max(now, when.at(d)) &&
                  region.towns.some(({ code }) => under(row).has(code)),
              ),
          },
        ];
      })
      .sort((a, b) => b.feels - a.feels);
  };

  const shades = 52,
    hex = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)),
    blend = ({ from, to, ends }, v) => {
      const [a, b] = ends.map(hex),
        k = Math.min(1, (v - from) / (to - from));
      return a.map((n, i) => Math.round(n + (b[i] - n) * k));
    },
    css = (rgb) => `rgb(${rgb.join()})`;
  // Half-degree shades: 0 is clear and `shades` is a region without a forecast.
  const shadeOf = (v) =>
      Number.isFinite(v)
        ? v < 27
          ? 0
          : Math.min(shades - 1, 1 + Math.floor((v - 27) * 2))
        : shades,
    palette = Array.from({ length: shades }, (_, i) => {
      const v = 27 + (i - 1) / 2;
      return i ? blend(levels[levelOf(v)], v) : null;
    }),
    colorOf = (v) =>
      Number.isFinite(v) && v >= 27 ? css(palette[shadeOf(v)]) : "",
    luminance = (rgb) =>
      rgb.reduce((sum, n, i) => {
        const v = n / 255,
          linear = v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
        return sum + linear * [0.2126, 0.7152, 0.0722][i];
      }, 0.05),
    // Dark or white text, whichever has more contrast over the shade.
    inkOf = (v) => {
      const shade = palette[shadeOf(v)],
        dark = "#131d30";
      return shade && luminance(shade) ** 2 < 1.05 * luminance(hex(dark))
        ? "#ffffff"
        : dark;
    };

  // Each view of the map is cut once into rows of pixels per region. A new hour then only repaints the regions whose
  // shade changed, so dragging stays light on an old phone however detailed the outlines are.
  const base = 6;
  const layerOf = () =>
    L.Layer.extend({
      initialize(places) {
        this.shown = new Uint8Array(places.length);
        this.target = new Uint8Array(places.length);
        this.origin = L.CRS.EPSG3857.latLngToPoint(L.latLng(6, -75), base);
        this.paths = places.map(({ rings }) => {
          const path = new Path2D(),
            box = [Infinity, Infinity, -Infinity, -Infinity];
          return {
            path,
            box,
            rings: rings.map((ring) => {
              const flat = new Float32Array(ring.length * 2);
              ring.forEach(([lat, lng], i) => {
                const p = L.CRS.EPSG3857.latLngToPoint(
                    L.latLng(lat, lng),
                    base,
                  ),
                  x = p.x - this.origin.x,
                  y = p.y - this.origin.y;
                flat[i * 2] = x;
                flat[i * 2 + 1] = y;
                i ? path.lineTo(x, y) : path.moveTo(x, y);
                box[0] = Math.min(box[0], x);
                box[1] = Math.min(box[1], y);
                box[2] = Math.max(box[2], x);
                box[3] = Math.max(box[3], y);
              });
              path.closePath();
              return flat;
            }),
          };
        });
      },
      onAdd(map) {
        const paneOf = (name, order) => {
          const pane = map.getPane(name) || map.createPane(name);
          pane.style.zIndex = order;
          pane.style.pointerEvents = "none";
          return pane;
        };
        const under = paneOf("heat", 230);
        this.fills = L.DomUtil.create(
          "canvas",
          "heat-canvas heat-fills",
          under,
        );
        this.lines = L.DomUtil.create("canvas", "heat-canvas", under);
        // Above the coastline of the app and below the outlines of INMET.
        this.ring = L.DomUtil.create(
          "canvas",
          "heat-canvas",
          paneOf("heatChosen", 415),
        );
        this.sheets = [this.fills, this.lines, this.ring];
        for (const sheet of this.sheets)
          sheet.setAttribute("aria-hidden", "true");
        this.redraw();
      },
      onRemove() {
        for (const sheet of this.sheets) sheet.remove();
      },
      getEvents() {
        return {
          moveend: this.redraw,
          resize: this.redraw,
          viewreset: this.redraw,
          zoom: this.follow,
        };
      },
      place() {
        const map = this._map,
          size = map.getSize(),
          pad = size.multiplyBy(0.12).round(),
          min = map.containerPointToLayerPoint(pad.multiplyBy(-1)).round();
        this.zoom = map.getZoom();
        this.corner = map.layerPointToLatLng(min);
        this.scale = 2 ** (this.zoom - base);
        const at = map.project(this.corner, this.zoom);
        this.dx = this.origin.x * this.scale - at.x;
        this.dy = this.origin.y * this.scale - at.y;
        this.width = size.x + 2 * pad.x;
        this.height = size.y + 2 * pad.y;
        this.density = Math.min(2, window.devicePixelRatio || 1);
        for (const sheet of this.sheets) {
          const density = sheet === this.fills ? 1 : this.density;
          sheet.width = Math.round(this.width * density);
          sheet.height = Math.round(this.height * density);
          sheet.style.width = this.width + "px";
          sheet.style.height = this.height + "px";
          L.DomUtil.setPosition(sheet, min);
        }
      },
      pen(sheet) {
        const pen = sheet.getContext("2d"),
          scale = this.scale * this.density;
        pen.setTransform(
          scale,
          0,
          0,
          scale,
          this.dx * this.density,
          this.dy * this.density,
        );
        return pen;
      },
      seen({ box }) {
        return (
          box[2] * this.scale + this.dx > 0 &&
          box[0] * this.scale + this.dx < this.width &&
          box[3] * this.scale + this.dy > 0 &&
          box[1] * this.scale + this.dy < this.height
        );
      },
      // A pinch scales the last drawing. The map is drawn again when the fingers leave.
      follow() {
        const zoom = this._map.getZoom();
        if (zoom === this.zoom) return;
        const scale = this._map.getZoomScale(zoom, this.zoom),
          corner = this._map.latLngToLayerPoint(this.corner);
        for (const sheet of this.sheets)
          L.DomUtil.setTransform(sheet, corner, scale);
      },
      redraw() {
        if (!this._map) return;
        this.place();
        this.cut();
        this.shown.fill(0);
        this.paint();
        this.outline();
        this.circle();
      },
      // The pixels of each row between two crossings of the outline. Neighbors share edges, so no gap appears.
      cut() {
        const { width, height } = this.fills,
          { scale, dx, dy } = this;
        this.image = this.fills.getContext("2d").createImageData(width, height);
        this.pixels = new Uint32Array(this.image.data.buffer);
        this.rows = this.paths.map((shape) => {
          if (!this.seen(shape)) return null;
          const cross = [];
          for (const ring of shape.rings)
            for (
              let i = 0, j = ring.length - 2;
              i < ring.length;
              j = i, i += 2
            ) {
              let x0 = ring[j] * scale + dx,
                y0 = ring[j + 1] * scale + dy,
                x1 = ring[i] * scale + dx,
                y1 = ring[i + 1] * scale + dy;
              if (y0 === y1) continue;
              if (y0 > y1) [x0, y0, x1, y1] = [x1, y1, x0, y0];
              const to = Math.min(height, Math.ceil(y1 - 0.5)),
                slope = (x1 - x0) / (y1 - y0);
              for (let y = Math.max(0, Math.ceil(y0 - 0.5)); y < to; y++) {
                const x = Math.round(x0 + (y + 0.5 - y0) * slope);
                cross.push(y * 65536 + Math.max(0, Math.min(width, x)));
              }
            }
          const keys = Float64Array.from(cross).sort(),
            rows = [];
          for (let i = 0; i + 1 < keys.length; i += 2) {
            const y = Math.floor(keys[i] / 65536),
              a = keys[i] - y * 65536,
              b = keys[i + 1] - y * 65536;
            if (b > a) rows.push(y * width + a, y * width + b);
          }
          return rows;
        });
      },
      set(values) {
        values.forEach((v, i) => (this.target[i] = shadeOf(v)));
        this.paint();
      },
      paint() {
        if (!this._map) return;
        const { width } = this.fills,
          pack = ([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
        let changed = false;
        this.rows.forEach((rows, i) => {
          const next = this.target[i];
          if (next === this.shown[i]) return;
          this.shown[i] = next;
          if (!rows) return;
          changed = true;
          const ink = next && next < shades ? pack(palette[next]) : 0;
          for (let j = 0; j < rows.length; j += 2)
            if (next < shades) this.pixels.fill(ink, rows[j], rows[j + 1]);
            else
              for (let at = rows[j]; at < rows[j + 1]; at++)
                this.pixels[at] =
                  (((at % width) + Math.floor(at / width)) & 7) < 2
                    ? hatch[0]
                    : hatch[1];
        });
        if (changed) this.fills.getContext("2d").putImageData(this.image, 0, 0);
      },
      outline() {
        const pen = this.pen(this.lines);
        pen.strokeStyle = "#0b1c2b";
        pen.globalAlpha = 0.42;
        pen.lineWidth = Math.min(1.1, 0.35 + this.scale * 0.18) / this.scale;
        for (const shape of this.paths)
          if (this.seen(shape)) pen.stroke(shape.path);
      },
      circle() {
        if (!this._map) return;
        const pen = this.pen(this.ring);
        pen.save();
        pen.resetTransform();
        pen.clearRect(0, 0, this.ring.width, this.ring.height);
        pen.restore();
        if (!(this.chosen >= 0)) return;
        // Around the land a person would point at, not every islet and lagoon.
        const line = new Path2D(),
          { rings } = this.paths[this.chosen],
          sizes = rings.map((ring) => {
            const reach = (from) => {
              let min = Infinity,
                max = -Infinity;
              for (let i = from; i < ring.length; i += 2) {
                min = Math.min(min, ring[i]);
                max = Math.max(max, ring[i]);
              }
              return max - min;
            };
            return Math.max(reach(0), reach(1)) * this.scale;
          }),
          least = Math.min(36, Math.max(...sizes));
        rings.forEach((ring, n) => {
          if (sizes[n] < least) return;
          line.moveTo(ring[0], ring[1]);
          for (let i = 2; i < ring.length; i += 2)
            line.lineTo(ring[i], ring[i + 1]);
          line.closePath();
        });
        pen.lineJoin = "round";
        for (const [color, width] of [
          ["#ffffff", 7],
          ["#0b6cff", 3.4],
        ]) {
          pen.strokeStyle = color;
          pen.lineWidth = width / this.scale;
          pen.stroke(line);
        }
      },
      choose(i) {
        this.chosen = i;
        this.circle();
      },
      hit(latlng) {
        const p = L.CRS.EPSG3857.latLngToPoint(L.latLng(latlng), base),
          x = p.x - this.origin.x,
          y = p.y - this.origin.y;
        this.probe ||= document.createElement("canvas").getContext("2d");
        return this.paths.findIndex(
          ({ path, box }) =>
            x >= box[0] &&
            x <= box[2] &&
            y >= box[1] &&
            y <= box[3] &&
            this.probe.isPointInPath(path, x, y),
        );
      },
      // Whether a box on the screen touches a region.
      touches(i, [left, top, right, bottom]) {
        const { path } = this.paths[i];
        this.probe ||= document.createElement("canvas").getContext("2d");
        for (let x = 0; x < 5; x++)
          for (let y = 0; y < 3; y++) {
            const p = this._map
              .project(
                this._map.containerPointToLatLng([
                  left + ((right - left) * x) / 4,
                  top + ((bottom - top) * y) / 2,
                ]),
                base,
              )
              .subtract(this.origin);
            if (this.probe.isPointInPath(path, p.x, p.y)) return true;
          }
        return false;
      },
      bounds(i) {
        const { box } = this.paths[i],
          at = (x, y) =>
            L.CRS.EPSG3857.pointToLatLng(
              L.point(x + this.origin.x, y + this.origin.y),
              base,
            );
        return L.latLngBounds(at(box[0], box[1]), at(box[2], box[3]));
      },
    });
  const hatch = ["#8d98a8", "#26323f"].map((color) => {
    const [r, g, b] = hex(color);
    return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  });

  const drawings = {
    play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>',
    pause:
      '<path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" fill="currentColor" stroke="none"/>',
    shade: '<path d="M3 12a9 9 0 0 1 18 0zM12 12v7a2 2 0 0 0 4 0M12 3V1.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    water:
      '<path d="M12 3s6.2 6.8 6.2 11a6.2 6.2 0 0 1-12.4 0C5.8 9.8 12 3 12 3z"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
    fan: '<path d="M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h7"/>',
    window:
      '<rect x="4.5" y="3.5" width="15" height="17" rx="1.5"/><path d="M12 3.5v17M4.5 12h15"/>',
    storm: '<path d="M13 3 6 13.5h5L10 21l7-10.5h-5z"/>',
    station:
      '<path d="M12 21v-9M8 21h8M7.8 14.2a6 6 0 0 1 0-8.4m8.4 0a6 6 0 0 1 0 8.4M5 17A10 10 0 0 1 5 3m14 0a10 10 0 0 1 0 14"/><circle cx="12" cy="10" r="1.5"/>',
    work: '<path d="M4 16a8 8 0 0 1 16 0M2.5 16h19v3h-19zM10 8.3V5h4v3.3"/>',
    visit:
      '<path d="M5.5 3.5h3.7l1.6 4.4-2.1 1.6a11.5 11.5 0 0 0 5.8 5.8l1.6-2.1 4.4 1.6v3.7a2 2 0 0 1-2 2A15 15 0 0 1 3.5 5.5a2 2 0 0 1 2-2z"/>',
  };
  const picture = (name, size = 21) =>
    `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${drawings[name]}</svg>`;
  const credits = ({ t, ext, stamp }, at) =>
    [
      ext("https://www.dwd.de/", "ICON") +
        ": " +
        t(
          "previsão do serviço de meteorologia da Alemanha (DWD), pelo ",
          "forecast of the German weather service (DWD), through ",
        ) +
        ext("https://open-meteo.com/", "Open-Meteo") +
        t(
          " (CC BY 4.0), para a cidade principal de cada uma das 510 regiões imediatas do IBGE.",
          " (CC BY 4.0), for the main city of each of the 510 immediate regions of IBGE.",
        ) +
        (at ? t(" Lida em ", " Read on ") + stamp(at) + "." : ""),
      ext(
        "https://www.wpc.ncep.noaa.gov/html/heatindex_equation.shtml",
        t("Sensação à sombra", "Feels like, in the shade"),
      ) +
        ": " +
        t(
          "índice de calor do serviço de meteorologia dos Estados Unidos, com os ",
          "heat index of the US National Weather Service, with its ",
        ) +
        ext(
          "https://www.weather.gov/ama/heatindex",
          t("níveis dele", "levels"),
        ) +
        t(
          " a partir de 27°, 32°, 39° e 52°. Sob sol direto a sensação é maior. Os graus aparecem sem as casas decimais.",
          " from 27°, 32°, 39° and 52°. In direct sun it feels hotter. Degrees are shown without their decimals.",
        ),
      ext(
        "https://github.com/Tokens4Humanity/geowatch/blob/main/docs/SOURCES.md",
        t("Erro da previsão", "Forecast error"),
      ) +
        ": " +
        t(
          "comparamos o ICON com as medições de 88 aeroportos, de 10 a 31 de dezembro de 2026. Com um dia de antecedência, ele errou em média de 2° a 2,5° no litoral e no interior e quase 3° na Amazônia. Deixou de marcar cerca de metade das horas de 39° ou mais e, na Amazônia, cerca de três em cada quatro. Por isso o mapa não dá horário para o calor perigoso.",
          "we compared ICON with the readings of 88 airports, from 10 to 31 December 2026. One day ahead it was off by 2 to 2.5° on average on the coast and inland, and by almost 3° in the Amazon. It missed about half of the hours of 39° or more and, in the Amazon, about three in four. That is why the map gives no hours for dangerous heat.",
        ),
      t(
        "A Defesa Civil pede para evitar sol e atividade física das 10h às 17h. Este mapa aumenta esse intervalo quando a previsão chega a 31° ou a umidade cai a 30% ou menos antes ou depois dele. As horas que vêm da previsão são aproximadas.",
        "Civil Defense asks people to avoid sun and exercise from 10:00 to 17:00. This map makes that interval longer when the forecast reaches 31° or humidity falls to 30% or less before or after it. The hours that come from the forecast are approximate.",
      ),
      t(
        "O aviso de onda de calor do INMET usa outra medida: temperatura 5° acima da média por mais de 5 dias. Por isso um lugar muito quente pode estar sem aviso. O fim de um aviso não quer dizer que o calor passou.",
        "An INMET heat wave warning uses another measure: 5° above the average for more than 5 days. So a very hot place may have no warning. The end of a warning does not mean that the heat is over.",
      ),
      t("Cuidados: ", "Advice: ") +
        ["health", "defense", "who"]
          .map((id) => ext(sources[id][2], t(...sources[id])))
          .join(", ") +
        t(". Sinais de alerta: ", ". Warning signs: ") +
        ext(
          "https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/c/calor",
          t(...sources.health),
        ) +
        ".",
      ext(study, t("Mortes nos dias mais quentes", "Deaths on the hottest days")) +
        t(
          ": contagem nossa, de 2008 a 2025, com os registros do ",
          ": our count, from 2008 to 2025, with the records of the ",
        ) +
        ext(
          "https://dadosabertos.saude.gov.br/dataset/sim",
          t("Ministério da Saúde (SIM)", "Ministry of Health (SIM)"),
        ) +
        t(
          " e as temperaturas do ERA5-Land, do Copernicus, e do INMET. Ela não muda a previsão nem os avisos.",
          " and the temperatures of ERA5-Land, from Copernicus, and INMET. It does not change the forecast or the warnings.",
        ),
      t("População e contornos: ", "Population and outlines: ") +
        ext("https://www.ibge.gov.br/", "IBGE") +
        t(". Avisos e medições: ", ". Warnings and readings: ") +
        ext(site, t("Instituto Nacional de Meteorologia (INMET)", "Brazil’s National Institute of Meteorology (INMET)")) +
        t(
          ". Este mapa não substitui os avisos oficiais.",
          ". This map does not replace official warnings.",
        ),
    ]
      .map((text) => "<p>" + text + "</p>")
      .join("");

  // ---- Deaths on the hottest days of past years: docs/HEAT_DEATHS.md. It knows nothing of the forecast.
  const study =
      "https://github.com/Tokens4Humanity/geowatch/blob/main/docs/HEAT_DEATHS.md",
    states = {
      AC: "do Acre",
      AL: "de Alagoas",
      AM: "do Amazonas",
      AP: "do Amapá",
      BA: "da Bahia",
      CE: "do Ceará",
      ES: "do Espírito Santo",
      GO: "de Goiás",
      MA: "do Maranhão",
      MG: "de Minas Gerais",
      MS: "do Mato Grosso do Sul",
      MT: "do Mato Grosso",
      PA: "do Pará",
      PB: "da Paraíba",
      PE: "de Pernambuco",
      PI: "do Piauí",
      PR: "do Paraná",
      RJ: "do Rio de Janeiro",
      RN: "do Rio Grande do Norte",
      RO: "de Rondônia",
      RR: "de Roraima",
      RS: "do Rio Grande do Sul",
      SC: "de Santa Catarina",
      SE: "de Sergipe",
      SP: "de São Paulo",
      TO: "do Tocantins",
    };
  const record = (file, { code, main }, { t, cityName }) => {
    const [kind, key] = file?.regions[code] ?? [];
    if (kind === undefined) return null;
    if (kind === 2)
      return {
        finding: t(
          "Não dá para saber se morreram mais pessoas que o normal.",
          "We cannot tell if more people than usual died.",
        ),
        detail: [
          "",
          t(
            "Aqui o resultado ainda é incerto demais.",
            "The result here is still too uncertain.",
          ),
          t(
            "Aqui o resultado depende de um só mês, novembro de 2023.",
            "The result here depends on a single month, November 2023.",
          ),
          t(
            "Aqui duas formas de contar não deram o mesmo resultado.",
            "Two ways of counting did not give the same result here.",
          ),
        ][key],
      };
    const [name, rise, low, high, values, chance] = file.areas[key],
      whole = (v) => Math.round(v) || 0,
      where =
        key.length === 2
          ? t("no estado ", "in the state of ") +
            t(states[key], states[key].replace(/^d[eoa] /, ""))
          : key.length === 4
            ? t(`em ${name} e regiões vizinhas`, `in ${name} and nearby regions`)
            : t("na região de ", "in the region of ") + cityName(main);
    return {
      finding: kind
        ? t(
            `Nos dias mais quentes, não houve aumento claro nas mortes ${where}.`,
            `On the hottest days there was no clear rise in deaths ${where}.`,
          )
        : t(
            `Nos dias mais quentes e no dia seguinte, morreram ${whole(rise)}% mais pessoas que o normal ${where}.`,
            `On the hottest days and the day after, ${whole(rise)}% more people than usual died ${where}.`,
          ),
      detail: kind
        ? t(
            `Se houve aumento, deve ter sido de até ${whole(high)}%. O calor forte ainda faz mal.`,
            `If there was a rise, it was likely up to ${whole(high)}%. Strong heat still does harm.`,
          )
        : t(
            `O aumento real deve estar entre ${whole(low)}% e\u00a0${whole(high)}%.`,
            `The real rise is likely between ${whole(low)}% and\u00a0${whole(high)}%.`,
          ),
      // With few deaths, chance alone draws the tallest bar days later, and it would read as the finding.
      days:
        chance[2] > 7
          ? undefined
          : values.map((value, k) => ({
              value: whole(value),
              chance: chance[k],
              usual: Math.abs(value) <= chance[k],
              // The two days of the number. One in twenty of the others leaves the band by chance.
              counted: k < 2,
              clear: !kind && k < 2,
            })),
    };
  };
  const signed = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + "%";
  // A percent has the same height in every place, so that two of them can be compared.
  const recordChart = (days, t) => {
    const wide = 340,
      step = wide / days.length,
      most = (list) => Math.max(...list),
      top = most(days.map(({ value, chance }) => Math.max(value, chance))),
      low = most(days.map(({ value, chance }) => Math.max(-value, chance))),
      percent = 7.5,
      y = (v) => 20 + (top - v) * percent,
      tall = y(-low),
      fixed = (v) => +v.toFixed(1);
    const label = days
      .map(
        ({ value, usual }, k) =>
          (k
            ? k + t(k > 1 ? " dias depois " : " dia depois ", k > 1 ? " days after " : " day after ")
            : t("No dia quente ", "On the hot day ")) +
          signed(value) +
          (usual ? t(" (normal)", " (usual)") : ""),
      )
      .join(", ");
    return (
      `<svg class="heat-after" viewBox="0 0 ${wide} ${fixed(tall + 38)}" role="img" aria-label="${label}">` +
      `<path class="normal" d="M0 ${fixed(y(days[0].chance))}` +
      days
        .map(({ chance }, k) => `V${fixed(y(chance))}H${fixed((k + 1) * step)}`)
        .join("") +
      [...days]
        .reverse()
        .map(
          ({ chance }, k) =>
            `V${fixed(y(-chance))}H${fixed((days.length - 1 - k) * step)}`,
        )
        .join("") +
      'Z"/>' +
      `<path class="zero" d="M0 ${fixed(y(0))}H${wide}"/>` +
      days
        .map(({ value, counted, clear }, k) => {
          const at = y(Math.max(0, value)),
            x = k * step + step / 2;
          return (
            `<rect class="${clear ? "above" : ""}" x="${fixed(x - 11)}" y="${fixed(at)}" width="22" height="${fixed(Math.max(1, y(Math.min(0, value)) - at))}" rx="2"/>` +
            (counted ? `<text x="${fixed(x)}" y="${fixed(at - 5)}" class="bold">${signed(value)}</text>` : "") +
            `<text x="${fixed(x)}" y="${fixed(tall + 17)}">${k || t("Dia", "Hot")}</text>` +
            (k ? "" : `<text x="${fixed(x)}" y="${fixed(tall + 32)}">${t("quente", "day")}</text>`)
          );
        })
        .join("") +
      `<text class="end" x="${wide}" y="${fixed(tall + 32)}">${t("dias depois", "days after")}</text>` +
      `<text class="end" x="${wide - 4}" y="${fixed(y(days.at(-1).chance) - 5)}">${t("normal", "usual")}</text>` +
      "</svg>"
    );
  };
  window.geowatchHeat = (map, host) => {
    const { t, esc, icon, mobile, dialog, inmet } = host,
      stop = new AbortController(),
      $ = (selector, root = document) => root.querySelector(selector),
      say = phrases(host),
      bounds = [
        [-33.8, -73.99],
        [5.3, -34.75],
      ];
    const element = (tag, id, html = "") =>
      Object.assign(document.createElement(tag), { id, innerHTML: html });
    let regions = [],
      towns = new Map(),
      forecasts = null,
      forecast = {
        state: "loading",
        at: 0,
        first: midnight(Date.now()),
        hours: new Map(),
      },
      answer = { rows: [], partial: false, time: 0, fails: 0 },
      failed = false,
      place = null,
      town = null,
      // The chosen moment. It follows the clock until the reader picks an hour.
      at = 0,
      following = true,
      wide = true,
      playing = 0,
      crowd = [],
      layer = null,
      marks = [],
      labels = [],
      due = 0,
      reading = "",
      measured = new Map();

    const official = () => standing(answer, Date.now()),
      zone = () => (place ? clockOf(place, town) : brasilia),
      cal = () => calendar(zone(), forecast.first, Date.now()),
      national = () => forecast.state === "fresh" || forecast.state === "late",
      position = () => (at - cal().at(0)) / hour,
      today = () =>
        Math.max(0, Math.min(days - 1, Math.floor(position() / 24))),
      rounded = () => Math.round(at / hour) * hour;
    // Between two hours while the needle moves, and on the hour at rest.
    const valueAt = ({ code }, ms) => {
      const x = (ms - forecast.first) / hour,
        i = Math.floor(x),
        list = forecast.hours.get(code),
        a = list?.[i]?.feels ?? NaN;
      return x === i ? a : a + ((list?.[i + 1]?.feels ?? a) - a) * (x - i);
    };
    const count = (n) => {
      const big = n >= 1e6,
        v = n / (big ? 1e6 : n >= 1e3 ? 1e3 : 1),
        digits = big && v < 10 ? 1 : 0;
      return (
        v.toLocaleString(host.locale(), {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }) + (big ? t(" mi", "M") : n >= 1e3 ? t(" mil", "k") : "")
      );
    };
    const people = (n) =>
      count(n) +
      (n >= 1e6 ? t(" de pessoas", " people") : t(" pessoas", " people"));
    const sum = (list) => list.reduce((n, { people }) => n + people, 0);
    const dayText = (k) =>
      k ? say.on(cal().at(k), zone()) : t("hoje", "today");

    const key = element("div", "heatKey"),
      strip = element(
        "div",
        "heatTime",
        '<div class="heat-days" role="group"></div><button id="heatPlay"></button><div class="heat-track"><canvas aria-hidden="true"></canvas><div class="heat-axis" aria-hidden="true"></div><div class="heat-needle" aria-hidden="true"><b></b></div><input type="range" min="0" max="119" step="1"></div>',
      ),
      tip = Object.assign(element("div", "heatTip"), {
        className: "leaflet-tooltip",
        hidden: true,
      }),
      track = $(".heat-track", strip),
      chart = $("canvas", track),
      axis = $(".heat-axis", track),
      needle = $(".heat-needle", track),
      range = $("input", track),
      tabs = $(".heat-days", strip),
      button = $("#heatPlay", strip);
    if (!$("#legends")) $("#mapTools").before(element("div", "legends"));
    $("#legends").prepend(key);
    $("#stage").append(strip, tip);
    L.DomEvent.disableClickPropagation(strip);
    L.DomEvent.disableScrollPropagation(strip);
    document.body.classList.add("heat-mode");

    // ---- INMET, drawn apart from the forecast.
    const pane = map.getPane("heatOfficial") || map.createPane("heatOfficial");
    pane.style.zIndex = 420;
    pane.style.pointerEvents = "none";
    const ink = L.canvas({ pane: "heatOfficial", padding: 0.12 });
    const tagWidth = 120;
    function drawWarnings() {
      for (const { group } of marks) group.remove();
      marks = answer.rows.filter(isHeat).map((warning) => {
        const group = L.layerGroup(),
          color = inmet.levels[warning.level].color,
          line = (color, weight, opacity = 1) =>
            L.polygon(warning.parts, {
              renderer: ink,
              interactive: false,
              fill: false,
              color,
              weight,
              opacity,
            }).addTo(group);
        line("#0b1c2b", 8, 0.5);
        line("#fff", 5.5);
        line(color, 2.6);
        // North, east, west and south. The tag takes the first one that no control covers.
        const points = warning.parts.flat(2),
          corners = [
            [0, 1],
            [1, 1],
            [1, -1],
            [0, -1],
          ].map(([axis, side]) =>
            points.reduce((a, b) => ((b[axis] - a[axis]) * side > 0 ? b : a)),
          ),
          tag = L.marker(corners[0], {
            icon: L.divIcon({
              className: "heat-tag",
              iconSize: [tagWidth, 24],
              iconAnchor: [tagWidth / 2, 12],
              html: inmet.sign(warning.level, 14) + t("Alerta de calor", "Heat warning"),
            }),
            keyboard: true,
            alt: "",
            zIndexOffset: 900,
          }).addTo(group);
        tag.on("click", () => officialDialog([warning]));
        tag.on("keypress", ({ originalEvent }) => {
          if (originalEvent.key !== "Enter" && originalEvent.key !== " ")
            return;
          originalEvent.preventDefault();
          officialDialog([warning]);
        });
        tag.on("add", () =>
          tag
            .getElement()
            ?.setAttribute(
              "aria-label",
              warningName(warning, host) +
                ". " +
                say.term(warning, Date.now(), brasilia),
            ),
        );
        return { warning, group, corners, tag, on: false };
      });
      showWarnings();
    }
    function showWarnings() {
      const from = rounded(),
        now = Date.now(),
        // The present hour shows what is in force at this minute. Another one shows all that touches it.
        [a, b] =
          from <= now && now < from + hour
            ? [now, now]
            : [from, from + hour - 1];
      let changed = false;
      for (const mark of marks) {
        const { start, end } = mark.warning,
          on = start <= b && end > a;
        if (on === mark.on) continue;
        mark.on = on;
        changed = true;
        on ? mark.group.addTo(map) : mark.group.remove();
      }
      return changed;
    }

    // ---- Degrees on the largest cities that fit.
    const names = L.layerGroup().addTo(map),
      pen = document.createElement("canvas").getContext("2d"),
      // Where a label may go, in half widths and pixels, when its own city is taken.
      moves = [
        [0, 0],
        [0.5, 0],
        [-0.5, 0],
        [0, -18],
        [0, 20],
        [1.1, 0],
        [-1.1, 0],
        [1.4, 0],
        [-1.4, 0],
        [1.1, -20],
        [-1.1, -20],
        [1.1, 20],
        [-1.1, 20],
        [0, 36],
        [-0.5, 36],
      ];
    pen.font = "600 11px Inter, sans-serif";
    function label() {
      names.clearLayers();
      labels = [];
      if (!forecast.hours.size) return;
      const size = map.getSize(),
        zoom = map.getZoom(),
        stage = $("#stage").getBoundingClientRect(),
        floor = size.y - (strip.hidden ? 0 : strip.offsetHeight + 40),
        chosen = regions.indexOf(place),
        tall = mobile() ? 13 : 15,
        taken = [];
      for (const node of document.querySelectorAll(
        "#mapTools, #nav, #scale, #legends > div, .country span",
      )) {
        const box = node.getBoundingClientRect();
        if (box.width)
          taken.push([
            box.left - stage.left - 4,
            box.top - stage.top - 4,
            box.right - stage.left + 4,
            box.bottom - stage.top + 4,
          ]);
      }
      const controls = taken.length;
      const within = (v, a, b) => Math.max(a, Math.min(b, v)),
        clear = (box, list = taken) =>
          !list.some(
            (b) =>
              box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1],
          ),
        inside = (box) =>
          box[0] >= 4 && box[1] >= 4 && box[2] <= size.x - 4 && box[3] <= floor;
      for (const { on, corners, tag } of marks)
        if (on) {
          const spots = corners.map((corner) => {
              const { x, y } = map.latLngToContainerPoint(corner);
              const half = tagWidth / 2 + 4;
              return [x - half, y - 15, x + half, y + 15];
            }),
            i = Math.max(
              0,
              spots.findIndex((box) => inside(box) && clear(box)),
            );
          tag.setLatLng(corners[i]);
          taken.push(spots[i]);
        }
      const order = [...regions].sort(
        (a, b) => (b === place) - (a === place) || b.people - a.people,
      );
      for (const [rank, region] of order.entries()) {
        if (labels.length >= (mobile() ? 13 : 34) && zoom < 6.5) break;
        if (!forecast.hours.has(region.code) && region !== place) continue;
        const p = map.latLngToContainerPoint([region.lat, region.lng]);
        if (p.x < 0 || p.y < 0 || p.x > size.x || p.y > size.y) continue;
        const name = host.cities[region.main][0],
          half = Math.max(17, pen.measureText(name).width / 2) + 4,
          own = region === place,
          i = regions.indexOf(region),
          // The number stands on the city and the name below it.
          spots = moves
            .slice(0, own || rank < 12 ? moves.length : 1)
            .map(([x, y]) => {
              const at = [p.x + x * half, p.y + y];
              // The label of the chosen city never leaves the map.
              if (own) {
                at[0] = within(at[0], half + 4, size.x - half - 4);
                at[1] = within(at[1], 14, floor - 25);
              }
              return [
                at[0] - half,
                at[1] + 6 - tall,
                at[0] + half,
                at[1] + 6 + tall,
              ];
            }),
          // A number may move over its own color or over the sea, never over a neighbor.
          honest = (box) =>
            [0.25, 0.5, 0.75, 1].every((part) => {
              const j = layer.hit(
                map.containerPointToLatLng([
                  p.x + (box[0] + half - p.x) * part,
                  p.y + (box[1] + tall - 6 - p.y) * part,
                ]),
              );
              return j < 0 || j === i;
            }),
          box =
            spots.find(
              (box) =>
                inside(box) &&
                clear(box) &&
                (own || !place || !layer.touches(chosen, box)) &&
                honest(box),
            ) ??
            (own &&
              (spots.find((box) => clear(box, taken.slice(0, controls))) ??
                spots[0]));
        if (!box) continue;
        taken.push([box[0] - 3, box[1] - 3, box[2] + 3, box[3] + 3]);
        const node = L.marker([region.lat, region.lng], {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: "town heat-town",
            iconSize: [0, 0],
            iconAnchor: [p.x - (box[0] + half), p.y - (box[1] + tall)],
            html: "<span><b></b>" + esc(name) + "</span>",
          }),
        })
          .addTo(names)
          .getElement();
        labels.push({ region, node: node.querySelector("b") });
      }
      number();
    }
    const write = (node, text) => {
      if (node.textContent !== text) node.textContent = text;
    };
    const number = () => {
      for (const { region, node } of labels)
        write(node, deg(valueAt(region, rounded())));
    };

    // ---- The key counts people as the hour changes.
    const countHours = () => {
      crowd = Array.from({ length: national() ? length : 0 }, (_, i) => {
        const counts = [0, 0, 0, 0];
        for (const region of regions) {
          const n = levelOf(forecast.hours.get(region.code)?.[i].feels);
          if (n >= 0) counts[n] += region.people;
        }
        return counts;
      });
    };
    const crowdAt = (ms) =>
      crowd[Math.round((ms - forecast.first) / hour)] || [0, 0, 0, 0];
    function keyFrame() {
      key.hidden = !forecast.hours.size;
      const extreme = [...forecast.hours.values()].some((list) =>
          list.some(({ feels }) => feels >= 52),
        ),
        gone = regions.some(
          ({ code, island }) => !island && !forecast.hours.has(code),
        );
      key.innerHTML =
        '<table><thead><tr><th colspan="3" scope="colgroup">' +
        t("Sensação à sombra", "Feels like in shade") +
        "</th>" +
        (crowd.length
          ? '<th scope="col">' + t("pessoas", "people") + "</th>"
          : "") +
        "</tr></thead><tbody>" +
        levels
          .map((level, i) =>
            i || extreme
              ? `<tr><td><i style="background:linear-gradient(90deg,${level.ends})"></i></td><th scope="row">${t(level.pt, level.en)}</th><td>${level.from}${i ? "-" + (levels[i - 1].from - 1) + "°" : "°+"}</td>` +
                (crowd.length ? `<td data-level="${i}"></td>` : "") +
                "</tr>"
              : "",
          )
          .join("") +
        (gone
          ? `<tr class="gone"><td><i></i></td><th scope="row" colspan="2">${t("Sem previsão", "No forecast")}</th></tr>`
          : "") +
        "</tbody></table>";
      keyCount();
    }
    const keyCount = () => {
      const counts = crowdAt(rounded());
      for (const cell of key.querySelectorAll("[data-level]"))
        write(cell, count(counts[cell.dataset.level]));
    };

    // ---- The time bar is also the chart: people by level for the country, degrees for a place.
    const total = () => sum(regions),
      barsFrom = 22,
      barsTo = 43,
      rail = 8,
      first = () => (wide ? 0 : today() * 24),
      shown = () => (wide ? span : 24);
    const heightOf = (v) =>
      Math.max(0, Math.min(1, (v - barsFrom) / (barsTo - barsFrom)));
    const stack = (counts, each) => {
      let y = 0;
      counts.forEach((n, i) => {
        const high = n / total();
        if (high > 0.012)
          each(
            css(blend(levels[i], (levels[i].from + levels[i].to) / 2)),
            y,
            high,
          );
        y += high;
      });
    };
    function drawChart() {
      const width = track.clientWidth,
        height = chart.clientHeight,
        density = Math.min(2, window.devicePixelRatio || 1),
        n = shown(),
        from = first(),
        step = width / n,
        pen = chart.getContext("2d"),
        room = height - rail,
        when = cal();
      chart.width = width * density;
      chart.height = height * density;
      pen.setTransform(density, 0, 0, density, 0, 0);
      pen.fillStyle = "#00000052";
      for (let i = 0; i < n; i++)
        if ((from + i) % 24 < 6 || (from + i) % 24 >= 18)
          pen.fillRect(i * step, rail, step + 0.5, room);
      pen.fillStyle = "#ffffff2e";
      if (wide)
        for (let k = 1; k < days; k++)
          pen.fillRect(Math.round(k * 24 * step), rail, 1, room);
      const gap = step > 9 ? 2 : 1,
        bar = Math.max(1.5, step - gap);
      for (let i = 0; i < n; i++) {
        const x = i * step + gap / 2,
          ms = when.at(0, from + i);
        if (!place) {
          stack(crowdAt(ms), (color, y, high) => {
            pen.fillStyle = color;
            pen.fillRect(
              x,
              height - (y + high) * room,
              bar,
              Math.max(0.7, high * room - 1),
            );
          });
          continue;
        }
        const v = valueAt(place, ms);
        if (Number.isFinite(v)) {
          const high = Math.max(4, heightOf(v) * room),
            corner = Math.min(4, bar / 2);
          pen.fillStyle = colorOf(v) || "#5a6b7d";
          pen.beginPath();
          pen.roundRect(x, height - high, bar, high, [corner, corner, 0, 0]);
          pen.fill();
        } else {
          pen.strokeStyle = "#8d98a880";
          pen.beginPath();
          for (let y = rail + 4; y < height; y += 7) {
            pen.moveTo(x, y + bar);
            pen.lineTo(x + bar, y);
          }
          pen.stroke();
        }
      }
      if (place && forecast.hours.has(place.code)) {
        pen.font = "600 10px Inter, sans-serif";
        pen.textBaseline = "bottom";
        for (const d of room < 30 ? [39] : [32, 39]) {
          const y = Math.round(height - heightOf(d) * room) + 0.5,
            foot = Math.max(y - 1, rail + 10);
          pen.strokeStyle = "#ffffff70";
          pen.lineWidth = 1;
          pen.setLineDash([2, 3]);
          pen.beginPath();
          pen.moveTo(0, y);
          pen.lineTo(width, y);
          pen.stroke();
          pen.setLineDash([]);
          pen.lineWidth = 3;
          pen.strokeStyle = "#0b1c2b";
          pen.strokeText(d + "°", 2, foot);
          pen.fillStyle = "#fff";
          pen.fillText(d + "°", 2, foot);
        }
      }
      // INMET keeps its own line above the bars of a place.
      if (place)
        for (const warning of answer.rows.filter(
          (row) => isHeat(row) && covers(row),
        )) {
          const a = Math.max(0, (warning.start - when.at(0, from)) / hour),
            b = Math.min(n, (warning.end - when.at(0, from)) / hour);
          if (b <= a) continue;
          pen.fillStyle = "#fff";
          pen.fillRect(a * step, 0, (b - a) * step, 5);
          pen.fillStyle = inmet.levels[warning.level].color;
          pen.fillRect(a * step, 1, (b - a) * step - (b < n ? 1 : 0), 3);
        }
      drawAxis(step, n, from, when);
    }
    const covers = (warning) =>
      (town ? [{ code: town }] : place.towns).some(({ code }) =>
        under(warning).has(code),
      );
    function drawAxis(step, n, from, when) {
      const now = when.hour - from + 0.5,
        near = (i) => Math.abs(i - now) * step < 34,
        mark = (i, text, name = "") => {
          const node = document.createElement("span");
          node.className = name;
          node.style.left = (i / n) * 100 + "%";
          node.textContent = text;
          axis.append(node);
        };
      axis.replaceChildren();
      if (wide)
        for (let k = 0; k < days; k++) {
          mark(k * 24, tabText(k), "day");
          if (step * 24 > 150)
            for (const h of [12, 18])
              if (!near(k * 24 + h)) mark(k * 24 + h + 0.5, say.clock(h));
        }
      else
        for (const h of [0, 6, 12, 18])
          if (!near(h + 0.5)) mark(h + 0.5, say.clock(h), h ? "" : "zero");
      if (now > 0 && now < n) mark(now, t("agora", "now"), "now");
    }
    const tabText = (k) => {
      const ms = cal().at(k);
      return k
        ? say.weekday(ms, zone(), "short") +
            " " +
            new Date(ms + zone() * hour).getUTCDate()
        : t("hoje", "today");
    };
    function drawTabs() {
      const when = cal();
      for (const canvas of tabs.querySelectorAll("canvas")) {
        const pen = canvas.getContext("2d"),
          high = 13;
        canvas.width = 96;
        canvas.height = high * 2;
        pen.scale(2, 2);
        for (let h = 0; h < 24; h++) {
          const ms = when.at(+canvas.dataset.day, h);
          if (place) {
            const v = valueAt(place, ms);
            if (!Number.isFinite(v)) continue;
            const y = Math.max(1.5, heightOf(v) * high);
            pen.fillStyle = colorOf(v) || "#5a6b7d";
            pen.fillRect(h * 2, high - y, 1.6, y);
          } else
            stack(crowdAt(ms), (color, y, share) => {
              pen.fillStyle = color;
              pen.fillRect(h * 2, high - (y + share) * high, 1.6, share * high);
            });
        }
      }
    }
    function stripFrame() {
      // It keeps its place while the forecast loads, so the map does not jump.
      strip.hidden =
        forecast.state !== "loading" &&
        !(place ? forecast.hours.has(place.code) : forecast.hours.size);
      // Without the national totals the country has no bars to show.
      strip.classList.toggle("bare", !place && forecast.state === "own");
      document.documentElement.style.setProperty(
        "--strip",
        (strip.hidden ? -14 : strip.offsetHeight) + "px",
      );
      if (strip.hidden) return;
      range.setAttribute("aria-label", t("Hora da previsão", "Forecast hour"));
      tabs.setAttribute("aria-label", t("Dia da previsão", "Forecast day"));
      // A low screen has no room for the row of days.
      wide =
        strip.clientWidth - 76 >=
        span * (matchMedia("(max-height: 500px)").matches ? 4 : 6);
      strip.classList.toggle("wide", wide);
      tabs.innerHTML = wide
        ? ""
        : Array.from(
            { length: days },
            (_, k) =>
              `<button data-day="${k}"><span>${tabText(k)}</span><canvas data-day="${k}" aria-hidden="true"></canvas></button>`,
          ).join("");
      playFace();
      drawTabs();
      drawChart();
      moveNeedle();
    }
    const playFace = () => {
      button.innerHTML = picture(playing ? "pause" : "play", 20);
      button.setAttribute(
        "aria-label",
        playing ? t("Parar", "Pause") : t("Passar as horas", "Play the hours"),
      );
    };
    function moveNeedle() {
      if (strip.hidden) return;
      const x = ((position() - first() + 0.5) / shown()) * track.clientWidth,
        h = hourIn(zone(), rounded()),
        k = today(),
        flag = needle.firstChild,
        half = 24;
      needle.style.transform = `translateX(${Math.max(1, Math.min(track.clientWidth - 1, x)).toFixed(1)}px)`;
      write(flag, say.clock(h));
      flag.style.transform = `translateX(calc(-50% + ${Math.max(0, half - x) - Math.max(0, x + half - track.clientWidth)}px))`;
      range.value = Math.round(position());
      const [extreme, danger, caution] = crowdAt(rounded());
      range.setAttribute(
        "aria-valuetext",
        (k ? say.weekday(cal().at(k), zone()) : t("hoje", "today")) +
          ", " +
          say.clock(h) +
          (place || !national()
            ? ""
            : ": " +
              people(extreme + danger + caution) +
              t(" com sensação de 32° ou mais", " feeling 32° or more")),
      );
      for (const tab of tabs.children)
        tab.setAttribute("aria-pressed", String(+tab.dataset.day === k));
    }

    // ---- One hour change. The moment is fractional only while playing or dragging.
    let drawnDay = -1;
    function go(ms) {
      const when = cal();
      at = Math.max(when.at(0), Math.min(when.at(0, span - 1), ms));
      layer?.set(regions.map((region) => valueAt(region, at)));
      if (showWarnings()) label();
      number();
      keyCount();
      if (today() !== drawnDay) {
        drawnDay = today();
        if (!wide) drawChart();
        panel();
      } else face();
      moveNeedle();
    }
    let frame = 0,
      wanted = 0;
    const ask = (ms) => {
      wanted = ms;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        go(wanted);
      });
    };
    function rest() {
      if (frame) cancelAnimationFrame(frame);
      if (frame) at = wanted;
      frame = 0;
      go(rounded());
    }
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    function pause() {
      if (!playing) return;
      cancelAnimationFrame(playing);
      playing = 0;
      playFace();
      rest();
    }
    function play() {
      following = false;
      if (position() >= span - 1) at = cal().at(0);
      const from = at,
        end = cal().at(0, span - 1);
      let began = 0;
      const tick = (ms) => {
        if (!playing) return;
        began ||= ms;
        const to = from + ((ms - began) / 210) * hour;
        go(calm.matches ? Math.floor(to / hour) * hour : to);
        if (to >= end) return pause();
        playing = requestAnimationFrame(tick);
      };
      playing = requestAnimationFrame(tick);
      playFace();
    }
    const pickHour = (x) => {
      pause();
      following = false;
      go(cal().at(0, x));
    };
    button.onclick = () => (playing ? pause() : play());
    tabs.onclick = ({ target }) => {
      const tab = target.closest("button");
      if (tab) pickHour(+tab.dataset.day * 24 + hourIn(zone(), rounded()));
    };
    range.oninput = () => pickHour(+range.value);
    range.onkeydown = (e) => {
      const jump = { PageUp: 24, PageDown: -24 }[e.key];
      if (!jump) return;
      e.preventDefault();
      pickHour(Math.round(position()) + jump);
    };
    let held = null;
    const seek = ({ clientX }) => {
      const box = track.getBoundingClientRect(),
        x =
          Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * shown() -
          0.5;
      ask(cal().at(0, first() + Math.max(0, Math.min(shown() - 1, x))));
    };
    track.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      e.preventDefault();
      pause();
      following = false;
      held = e.pointerId;
      track.setPointerCapture(held);
      seek(e);
      // The arrow keys go on from where the mouse let go. A thumb has none.
      if (e.pointerType !== "touch") range.focus({ preventScroll: true });
    });
    track.addEventListener("pointermove", (e) => {
      if (held === e.pointerId) seek(e);
    });
    for (const type of ["pointerup", "pointercancel"])
      track.addEventListener(type, (e) => {
        if (held !== e.pointerId) return;
        held = null;
        rest();
      });

    // ---- The panel.
    const mark = ({ mark, level }) =>
      drawings[mark]
        ? picture(mark)
        : mark === "heat"
          ? icon("heat", 21)
          : inmet.sign(level);
    const line = (fact) => {
      const inner =
        `<span class="heat-mark">${mark(fact)}</span><div><b>${esc(fact.title)}</b><small>${esc(fact.text)}</small></div>` +
        (fact.id || fact.href ? icon("chev", 17) : "");
      return fact.id
        ? `<button class="row heat-row" data-warning="${esc(fact.id)}">${inner}</button>`
        : fact.href
          ? `<a class="row heat-row" href="${fact.href}" target="_blank" rel="noopener">${inner}</a>`
          : `<div class="row heat-row">${inner}</div>`;
    };
    const chip = (v) =>
      `<span class="heat-chip" style="background:${colorOf(v) || "#eef1f6"};color:${inkOf(v)}">${deg(v)}</span>`;
    const linked = ([who, url]) =>
      url
        ? `<a href="${url}" target="_blank" rel="noopener">${esc(who)}</a>`
        : esc(who);
    const todo = (list) =>
      '<ul class="heat-todo">' +
      list
        .map(
          ({ mark, text, from }) =>
            `<li><span class="heat-mark">${picture(mark)}</span><div>${esc(text)}<small>` +
            listed(
              from.map((id) => linked([t(...sources[id]), sources[id][2]])),
              t,
            ) +
            "</small></div></li>",
        )
        .join("") +
      "</ul>";
    const help = () =>
      '<div class="status-note offline heat-help">' +
      signs(t)
        .map(
          ([bold, rest]) =>
            "<p>" +
            (bold ? "<strong>" + bold + "</strong> " : "") +
            rest.replace(/\b(192|193|199)\b/g, '<a href="tel:$1">$1</a>') +
            "</p>",
        )
        .join("") +
      "</div>";
    const note = (text) =>
      text ? `<p class="status-note heat-state">${esc(text)}</p>` : "";
    const officialDialog = (list) =>
      dialog(
        t("Alertas oficiais", "Official warnings"),
        inmet.texts(list, Date.now(), host),
      );
    const summary = () =>
      report(
        {
          place,
          town,
          day: today(),
          now: Date.now(),
          forecast: { ...forecast, reading: reading === place.code },
          official: official(),
          seen: measured.get(town || place.main)?.reading,
        },
        host,
      );
    // The degree of the chosen hour, rewritten at each change.
    function face() {
      const now = $("#heatNow");
      if (!place || !now) return;
      const v = valueAt(place, rounded());
      now.toggleAttribute("data-gone", !Number.isFinite(v));
      if (now.textContent !== deg(v)) {
        now.textContent = deg(v);
        now.style.background = colorOf(v) || "#eef1f6";
        now.style.color = inkOf(v);
      }
      now.setAttribute("aria-live", playing ? "off" : "polite");
      write($("#heatLevel"), levelLine(v, hourIn(zone(), rounded()), host));
    }
    function placeHTML() {
      const { title, facts, note: state, advice } = summary(),
        k = today();
      return (
        `<div class="line heat-head"><span id="heatNow" class="heat-now" role="status"></span><div class="kind"><h2 tabindex="-1">${esc(title)}</h2><small id="heatLevel"></small></div><button id="back" aria-label="${t("Fechar", "Close")}">${icon("close")}</button></div>` +
        `<div class="heat-facts">${facts.map(line).join("")}</div>` +
        note(state) +
        (advice.length
          ? '<div class="line highlights"><h2>' +
            t("O que fazer ", "What to do ") +
            dayText(k) +
            '</h2><button class="text" id="heatShare">' +
            t("Compartilhar", "Share") +
            "</button></div>" +
            todo(advice)
          : "") +
        help() +
        recordHTML()
      );
    }
    function recordHTML() {
      const told = record(deaths, place, host);
      if (!told) return "";
      return (
        '<div class="line highlights"><h2>' +
        t("Mortes nos dias mais quentes", "Deaths on the hottest days") +
        "</h2></div>" +
        `<p class="heat-finding"><b>${esc(told.finding)}</b> ${esc(told.detail)}</p>` +
        (told.days ? recordChart(told.days, t) : "") +
        '<p class="heat-error">' +
        t(
          "É um registro de 2008 a 2025, sem a pandemia, e não uma previsão. Os dias mais quentes são cerca de 11 por ano. ",
          "This is a record of 2008 to 2025, without the pandemic, and not a forecast. The hottest days are about 11 a year. ",
        ) +
        `<a href="${study}" target="_blank" rel="noopener">${t("Como foi contado", "How it was counted")}</a></p>`
      );
    }
    async function readDeaths() {
      if (deaths || asking) return;
      asking = true;
      try {
        deaths = await host.get("/heat-deaths-br.json");
        if (!stop.signal.aborted && place) panel();
      } catch {}
      asking = false;
    }
    const ranking = (k) =>
      hottest({
        regions,
        forecast,
        official: official(),
        day: k,
        now: Date.now(),
      });
    const rankRow = ({ region, town = region.main, feels, h, free }) =>
      `<button class="row heat-row" data-region="${region.code}" data-town="${town}">${chip(feels)}<div><b>${esc(host.cityName(town))}</b><small>` +
      [
        town !== region.main &&
          t("previsão para ", "forecast for ") +
            esc(host.cities[region.main][0]),
        feels < 37 && t("pico ", "peak ") + say.about(h),
        free && t("sem alerta de calor", "no heat warning"),
      ]
        .filter(Boolean)
        .join(" · ")
        .replace(/^./, (c) => c.toUpperCase()) +
      `</small></div>${icon("chev", 17)}</button>`;
    function countryHTML() {
      const k = today(),
        when = cal(),
        now = Date.now(),
        { rows, state, stale } = official(),
        // A closed sheet shows the first line only, so each one says what is wrong with the list.
        doubt =
          (state === "partial"
            ? t(", lista incompleta", ", incomplete list")
            : "") + (stale ? ", " + say.read(stale, now, brasilia) : ""),
        facts = heatLines(
          rows
            .filter((row) => isHeat(row) && row.end > (k ? when.at(k) : now))
            .map((warning) => ({
              mark: "flag",
              level: warning.level,
              id: warning.id,
              title: warningName(warning, host),
              text:
                people(
                  sum(
                    regions
                      .flatMap((region) => region.towns)
                      .filter(({ code }) => under(warning).has(code)),
                  ),
                ) +
                ", " +
                say.term(warning, now, brasilia) +
                doubt,
            })),
          { state },
          host,
          k,
          k
            ? t(" para ", " for ") + say.weekday(when.at(k), brasilia)
            : " " + dayText(0),
        );
      return (
        `<div class="heat-facts">${facts.map(line).join("")}</div>` +
        note(stateNote(forecast, Date.now(), host)) +
        (national()
          ? '<div class="line highlights"><h2>' +
            t("Mais quentes ", "Hottest ") +
            dayText(k) +
            '</h2><button class="text" id="heatList">' +
            t("Ver lista", "View list") +
            "</button></div>" +
            ranking(k).slice(0, 6).map(rankRow).join("") +
            '<p class="heat-error">' +
            t(
              "A previsão erra em média de 2° a 2,5°, e quase 3° na Amazônia. Ela mostra menos horas de calor perigoso do que acontecem, mais ainda na Amazônia.",
              "The forecast is off by 2 to 2.5° on average, and by almost 3° in the Amazon. It shows fewer hours of dangerous heat than there are, most of all in the Amazon.",
            ) +
            "</p>"
          : forecast.state !== "loading"
            ? '<div class="line highlights"><h2>' +
              t("O que fazer no calor", "What to do in the heat") +
              "</h2></div>" +
              todo(general(t)) +
              help()
            : "")
      );
    }
    function listDialog() {
      const k = today(),
        rows = ranking(k);
      dialog(
        t("Calor ", "Heat ") + dayText(k),
        `<input id="heatFilter" type="search" autocomplete="off" placeholder="${t("Filtrar", "Filter")}" aria-label="${t("Filtrar por cidade", "Filter by city")}"><div id="heatRows"></div>`,
      );
      const filter = $("#heatFilter"),
        box = $("#heatRows"),
        folded = (code) => host.fold(host.cityName(code)),
        named = new Map([...towns.keys()].map((code) => [code, folded(code)])),
        draw = () => {
          const text = host.fold(filter.value);
          box.innerHTML =
            rows
              .flatMap((row) =>
                // From three letters on, every municipality is found, with the hours of its region.
                (text.length < 3
                  ? [{ code: row.region.main }]
                  : row.region.towns
                )
                  .filter(({ code }) => named.get(code).includes(text))
                  .map(({ code }) => ({ ...row, town: code })),
              )
              .map(rankRow)
              .join("") ||
            "<p>" + t("Nenhuma cidade encontrada", "No city found") + "</p>";
        };
      filter.oninput = draw;
      draw();
      box.onclick = ({ target }) => {
        const row = target.closest("[data-town]");
        if (!row) return;
        $("#dialog").close();
        open(towns.get(row.dataset.town), row.dataset.town, { travel: true });
      };
    }
    async function share() {
      const text =
        summary().share +
        "\n\n" +
        location.origin +
        t("/br/heat", "/heat") +
        address();
      try {
        if (navigator.share && mobile()) return await navigator.share({ text });
        await navigator.clipboard.writeText(text);
        write($("#heatShare"), t("Copiado", "Copied"));
      } catch (reason) {
        if (reason.name !== "AbortError")
          dialog(
            t("Compartilhar", "Share"),
            `<textarea id="heatText" readonly rows="14">${esc(text)}</textarea>`,
          );
      }
    }
    let drawn = "",
      deaths = null,
      asking = false;
    function panel() {
      const refresh = $("#refresh");
      refresh.innerHTML =
        icon("refresh", 15) +
        (failed
          ? t("Tentar de novo", "Retry")
          : forecast.at
            ? host.stamp(forecast.at, false)
            : t("Atualizar", "Refresh"));
      refresh.title = forecast.at
        ? t("Previsão lida em ", "Forecast read on ") + host.stamp(forecast.at)
        : t("Atualizar dados", "Refresh data");
      refresh.disabled = false;
      const main = $("#main"),
        html = !regions.length
          ? `<div><h2>${t("Calor", "Heat")}</h2><p>${failed ? t("Mapa indisponível", "Map unavailable") : t("Carregando…", "Loading…")}</p></div>`
          : place
            ? placeHTML()
            : countryHTML();
      if (html === drawn && main.dataset.view === "heat") return face();
      drawn = html;
      main.dataset.view = "heat";
      // An answer that arrives must not take the keyboard away from the line it is on.
      const controls = () => [...main.querySelectorAll("h2, a, button")],
        nameOf = ({ id, tagName, href, dataset }) =>
          id || href || dataset.warning || dataset.town || tagName,
        before = controls(),
        focused = before.find((node) => node === document.activeElement),
        same = (node) => nameOf(node) === nameOf(focused),
        nth = focused && before.filter(same).indexOf(focused);
      main.innerHTML = html;
      if (focused)
        (controls().filter(same)[nth] ?? $("a, button", main))?.focus({
          preventScroll: true,
        });
      face();
      const on = (selector, action) => {
        const node = $(selector, main);
        if (node) node.onclick = action;
      };
      on("#back", () => open(null));
      on("#heatShare", share);
      on("#heatList", listDialog);
      for (const node of main.querySelectorAll("[data-region]"))
        node.onclick = () =>
          open(
            regions.find(({ code }) => code === node.dataset.region),
            null,
            { travel: true },
          );
      for (const node of main.querySelectorAll("[data-warning]"))
        node.onclick = () =>
          officialDialog(
            answer.rows.filter(({ id }) => String(id) === node.dataset.warning),
          );
    }

    // ---- A place, its address and the way back.
    const address = () => (place ? "#" + (town || place.main) : "");
    function writeAddress(before) {
      const plain = location.pathname + location.search;
      if (place && !before)
        history.pushState({ heat: true }, "", plain + address());
      else if (place)
        history.replaceState(history.state, "", plain + address());
      else if (history.state?.heat) history.back();
      else history.replaceState(null, "", plain);
    }
    function readAddress() {
      const code = location.hash.slice(1),
        found = towns.get(code);
      if (found ? code !== (town || place?.main) : place)
        open(found || null, found && code, { travel: true, write: false });
    }
    const pads = () => {
      const top = Math.min(mobile() ? 16 : 40, map.getSize().y * 0.06);
      return {
        paddingTopLeft: [mobile() ? 16 : 40, top],
        paddingBottomRight: [
          mobile() ? 16 : 84,
          // The bar may cover most of a low screen, and the map keeps some height of its own.
          Math.max(
            0,
            Math.min(
              (strip.hidden ? 0 : strip.offsetHeight) + 44,
              map.getSize().y - top - 80,
            ),
          ),
        ],
        animate: false,
      };
    };
    const fit = () => map.fitBounds(bounds, { ...pads(), maxZoom: 6 });
    function show(region) {
      map.invalidateSize({ pan: false });
      map.fitBounds(
        layer.bounds(regions.indexOf(region)).pad(mobile() ? 0.4 : 1.3),
        { ...pads(), maxZoom: 8 },
      );
    }
    function open(
      next,
      code = null,
      { travel = false, write: written = true } = {},
    ) {
      pause();
      const before = place;
      if (!next && !before) return;
      place = next;
      town = next && code && code !== next.main ? code : null;
      if (written) writeAddress(before);
      layer.choose(next ? regions.indexOf(next) : -1);
      document.body.classList.toggle("detail", !!next);
      document.body.classList.remove("expanded");
      $("#main").scrollTop = 0;
      drawnDay = -1;
      go(at);
      stripFrame();
      if (next && (travel || mobile())) show(next);
      else if (mobile()) map.invalidateSize({ pan: false });
      label();
      if (next) {
        if (travel) $("#main h2")?.focus({ preventScroll: true });
        measure();
        fill();
        readDeaths();
      }
    }

    // ---- Reading.
    async function measure() {
      const code = town || place?.main,
        known = measured.get(code);
      if (!code || (known && Date.now() - known.at < 10 * 60000)) return;
      measured.set(code, { at: Date.now(), reading: known?.reading });
      try {
        const response = await fetch(
          "https://apiprevmet3.inmet.gov.br/estacao/proxima/" + code,
          {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.any([stop.signal, AbortSignal.timeout(20000)]),
          },
        );
        if (!response.ok) return;
        measured.set(code, {
          at: Date.now(),
          reading: station(await response.json(), Date.now(), (point) =>
            map.distance(point, host.cities[code].slice(1, 3)),
          ),
        });
        if (!stop.signal.aborted && code === (town || place?.main)) panel();
      } catch {}
    }
    // Without a copy on the server: the chosen place, the capitals, and what is on a map that is near enough.
    const wantedOwn = () => {
      const view = map.getBounds(),
        near = regions.filter(({ lat, lng }) => view.contains([lat, lng]));
      return [
        ...(place ? [place] : []),
        ...regions.filter((region) =>
          region.towns.some(({ code }) => host.cities[code][3]),
        ),
        ...(near.length <= 60 ? near : []),
      ].map(({ code }) => code);
    };
    async function fill() {
      if (!forecasts || national() || forecast.state === "loading") return;
      if (place && !place.island && !forecast.hours.has(place.code)) {
        reading = place.code;
        panel();
      }
      await forecasts.load(wantedOwn(), { again: false });
      reading = "";
      update();
    }
    function update() {
      if (stop.signal.aborted) return;
      forecast = forecasts.view();
      countHours();
      if (following) at = Math.floor(Date.now() / hour) * hour;
      drawnDay = -1;
      keyFrame();
      go(at);
      stripFrame();
      label();
    }
    async function readWarnings(again) {
      const { rows, ...rest } = await inmet.read(again);
      if (stop.signal.aborted) return;
      answer = {
        ...rest,
        // A warning without its list of municipalities is placed by its outline.
        rows: rows.map((row) =>
          row.cities.length
            ? row
            : {
                ...row,
                cities: [...towns.keys()].filter((code) =>
                  inmet.covers(row, host.cities[code][1], host.cities[code][2]),
                ),
              },
        ),
      };
      drawWarnings();
      if (place && !strip.hidden) drawChart();
      panel();
      label();
    }
    async function refresh(again = true) {
      due = Date.now() + 10 * 60000;
      if (!regions.length) return start();
      if (again) measured.clear();
      if (place) measure();
      await Promise.all([
        forecasts.load(wantedOwn()).then(update),
        readWarnings(again),
      ]);
    }
    async function start() {
      failed = false;
      panel();
      try {
        const [file, cities] = await Promise.all([
          host.get("/heat-br.json"),
          host.places,
        ]);
        Object.assign(host, { cities });
        ({ regions, towns } = unpack(file, host));
      } catch {
        if (stop.signal.aborted) return;
        failed = true;
        return panel();
      }
      if (stop.signal.aborted) return;
      forecasts = keeper({
        regions,
        decodeLine: host.decodeLine,
        server: () => host.get("/api/heat", "no-store"),
        ask: async (url) => {
          const response = await fetch(url, {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.any([stop.signal, AbortSignal.timeout(30000)]),
          });
          if (!response.ok) throw Error("HTTP " + response.status);
          return response.json();
        },
      });
      layer = new (layerOf())(regions).addTo(map);
      at = Math.floor(Date.now() / hour) * hour;
      keyFrame();
      stripFrame();
      panel();
      readAddress();
      if (pointed) point(pointed);
      refresh(false);
    }
    function tick() {
      if (document.hidden || !regions.length) return;
      const now = Math.floor(Date.now() / hour) * hour;
      if (Date.now() >= due) refresh(false);
      // Drawn before anyone answers: after a long sleep the network can be slow, and the day may be another one.
      if (following && now !== at) update();
      else {
        // A warning may start or end within the hour.
        if (showWarnings()) label();
        panel();
      }
    }
    const timer = setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);

    // ---- The map.
    let pointed = null;
    function point(latlng) {
      // Until the regions arrive the place is kept.
      pointed = layer ? null : latlng;
      const i = layer ? layer.hit(latlng) : -1;
      if (i >= 0) open(regions[i], null, { travel: true });
      else map.setView(latlng, 7);
    }
    const onClick = ({ latlng }) => {
      if (!layer) return;
      const i = layer.hit(latlng);
      if (i >= 0) open(regions[i]);
      else if (place) open(null);
    };
    const onMove = ({ latlng, containerPoint, originalEvent }) => {
      if (!layer || mobile() || originalEvent?.pointerType === "touch") return;
      const i = layer.hit(latlng);
      map.getContainer().style.cursor = i < 0 ? "" : "pointer";
      tip.hidden = i < 0;
      if (i < 0) return;
      write(
        tip,
        host.cityName(regions[i].main) +
          " · " +
          deg(valueAt(regions[i], rounded())),
      );
      tip.style.left =
        Math.min(map.getSize().x - 250, containerPoint.x + 14) + "px";
      tip.style.top = containerPoint.y + 14 + "px";
    };
    const onOut = () => (tip.hidden = true);
    const onEnd = () => {
      label();
      if (forecast.state === "own") fill();
    };
    map.on("click", onClick);
    map.on("mousemove", onMove);
    map.on("mouseout", onOut);
    map.on("moveend", onEnd);
    window.addEventListener("popstate", readAddress);
    window.addEventListener("hashchange", readAddress);
    const watch = new ResizeObserver(() => stripFrame());
    watch.observe(strip);
    // Brazil is smaller than the first zoom of the app on a small phone.
    map.setMinZoom(2);
    stripFrame();
    fit();
    start();
    return {
      get place() {
        return place;
      },
      open(code) {
        if (towns.has(code)) open(towns.get(code), code, { travel: true });
        // Until the regions arrive the address keeps the choice.
        else if (!regions.length) location.hash = code;
      },
      point,
      close: () => open(null),
      sources: () => credits(host, forecast.at),
      fit,
      panel,
      refresh,
      readdress: () => {
        if (place && location.hash !== address()) writeAddress(null);
      },
      render() {
        if (!regions.length) return panel();
        keyFrame();
        drawWarnings();
        stripFrame();
        panel();
        label();
      },
      resized() {
        stripFrame();
        if (place && mobile()) show(place);
        else if (!place && map.getZoom() <= 6) fit();
        label();
      },
      remove() {
        pause();
        stop.abort();
        clearInterval(timer);
        watch.disconnect();
        document.removeEventListener("visibilitychange", tick);
        window.removeEventListener("popstate", readAddress);
        window.removeEventListener("hashchange", readAddress);
        map.off("click", onClick);
        map.off("mousemove", onMove);
        map.off("mouseout", onOut);
        map.off("moveend", onEnd);
        for (const { group } of marks) group.remove();
        for (const node of [names, layer, ink, key, strip, tip]) node?.remove();
        document.body.classList.remove("heat-mode");
        map.setMinZoom(3);
        map.getContainer().style.cursor = "";
        delete $("#main").dataset.view;
      },
    };
  };
  Object.assign(window.geowatchHeat, {
    clockOf,
    felt,
    hourIn,
    keeper,
    hottest,
    levelLine,
    record,
    recordChart,
    report,
    standing,
    stateNote,
    station,
    stationLine,
    unpack,
  });
})();
