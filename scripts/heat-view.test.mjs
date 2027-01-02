import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";

const read = (path) => readFileSync(path, "utf8"),
  app = read("src/app.js"),
  cities = JSON.parse(read("src/cities.json")),
  between = (code, from, to) =>
    code.slice(code.indexOf(from), code.indexOf(to)),
  decodeLine = vm.runInNewContext(
    between(app, "function decodeLine(", "const geometry = {}") + ";decodeLine",
  ),
  encodeLine = vm.runInNewContext(
    between(
      read("src/feeds.mjs"),
      "function encodeLine(",
      "// Lossless delta",
    ) + ";encodeLine",
  );
const module = (name) => {
  const env = { window: {}, Date, URL, Intl };
  vm.runInNewContext(read("src/" + name), env);
  return Object.values(env.window)[0];
};
const heat = module("heat.js"),
  inmet = module("inmet.js"),
  cityName = (code) => cities[code][0],
  { regions, towns } = heat.unpack(JSON.parse(read("src/heat-br.json")), {
    cities,
    decodeLine,
  });
const hour = 3600000,
  day = 24 * hour,
  // 16:20 in Brasília on New Year's Eve, and the midnight before it.
  now = Date.parse("2026-12-31T19:20:00Z"),
  first = Date.parse("2026-12-31T03:00:00Z");
const nice = vm.runInNewContext(
    between(app, "const nice =", "const cityName =") + ";nice",
  ),
  host = { cities, cityName, inmet, nice },
  pt = { ...host, t: (p) => p, locale: () => "pt-BR" },
  en = { ...host, t: (_, e) => e, locale: () => "en-US" };
// Air and humidity whose heat index is known from the published table.
const mild = [24, 60], // 24° below caution
  warm = [30, 50], // 86 °F and 50%: 88 °F, or 31°
  hot = [32, 50], // 90 °F and 50%: 95 °F, or 35°
  near = [34, 50], // 38°, under dangerous heat by less than the usual error
  danger = [38, 45], // 100 °F and 45%: 114 °F, or 45°
  extreme = [42, 40]; // over the 52° of extreme heat
const feedOf = (weather, { first: from = first, ...extra } = {}) => ({
  at: now - hour,
  model: "icon_global",
  first: from,
  rows: regions
    .filter(({ island }) => !island)
    .map((place) => [
      place.code,
      encodeLine(
        Array.from({ length: 146 }, (_, h) => {
          const [air, damp] = weather(from + h * hour, place);
          return [Math.round(air * 10), Math.round(damp)];
        }),
      ),
    ]),
  ...extra,
});
const silent = async () => {
  throw Error("No answer");
};
async function forecastOf(weather, { clock = now, ...extra } = {}) {
  const kept = heat.keeper({
    regions,
    decodeLine,
    now: () => clock,
    server: async () => feedOf(weather, extra),
    ask: silent,
  });
  await kept.load([]);
  return kept.view();
}
const quiet = { state: "ok", rows: [] };
const localHour = (ms, { clock }) => new Date(ms + clock * hour).getUTCHours();
const reportOf = (
  code,
  forecast,
  { say = pt, official = quiet, k = 0, at = now, seen } = {},
) =>
  heat.report(
    {
      place: towns.get(code),
      town: code,
      day: k,
      now: at,
      forecast,
      official,
      seen,
    },
    say,
  );
const words = ({ title, facts, note, advice, share }) => [
  title,
  ...facts.flatMap((line) => [line.title, line.text]),
  note,
  ...advice.map(({ text }) => text),
  ...share.split("\n"),
];
const text = (report) => words(report).filter(Boolean).join("\n");
const rio = "3304557",
  acre = "1200401",
  tabatinga = "1304062",
  manaus = "1302603",
  recife = "2611606",
  noronha = "2605459";

test("the felt temperature matches the published table of the US National Weather Service", () => {
  // https://www.weather.gov/ama/heatindex in °F, by air temperature and humidity.
  const airs = [
      80, 82, 84, 86, 88, 90, 92, 94, 96, 98, 100, 102, 104, 106, 108, 110,
    ],
    table = {
      40: [
        80, 81, 83, 85, 88, 91, 94, 97, 101, 105, 109, 114, 119, 124, 130, 136,
      ],
      50: [81, 83, 85, 88, 91, 95, 99, 103, 108, 113, 118, 124, 131, 137],
      60: [82, 84, 88, 91, 95, 100, 105, 110, 116, 123, 129, 137],
      70: [83, 86, 90, 95, 100, 105, 112, 119, 126, 134],
      80: [84, 89, 94, 100, 106, 113, 121, 129],
      90: [86, 91, 98, 105, 113, 122, 131],
      100: [87, 95, 103, 112, 121, 132],
    };
  for (const [damp, row] of Object.entries(table))
    row.forEach((expected, i) => {
      const got = heat.felt((airs[i] - 32) / 1.8, +damp) * 1.8 + 32;
      // The table comes from the equation without its later correction for very damp air.
      const room =
        damp > 85 && airs[i] <= 87
          ? 1 + ((damp - 85) / 10) * ((87 - airs[i]) / 5)
          : 1;
      assert.ok(
        Math.abs(got - expected) <= room,
        `${airs[i]} °F, ${damp}%: ${got}`,
      );
    });
  // Dry air takes some off, and below the range of the table the index stays near the air.
  assert.ok(heat.felt(40, 8) < 37.5);
  assert.ok(Math.abs(heat.felt(15, 60) - 14.3) < 0.5);
  // Very damp air adds some between 80 and 87 °F only. Worked out by hand from the page of the service.
  for (const [air, damp, expected] of [
    [26.1, 95, 28.52],
    [26.6, 94, 29.93],
    [28, 95, 35.16],
  ])
    assert.ok(
      Math.abs(heat.felt(air, damp) - expected) < 0.02,
      `${air}°, ${damp}%: ${heat.felt(air, damp)}`,
    );
});

test("every municipality opens the region whose forecast covers it, and an island far away opens none", async () => {
  const forecast = await forecastOf(() => hot);
  assert.equal(regions.filter(({ island }) => !island).length, 510);
  for (const code of Object.keys(cities)) assert.ok(towns.get(code), code);
  assert.equal(
    towns.get(noronha).people +
      regions.reduce((n, r) => n + (r.island ? 0 : r.people), 0),
    regions.reduce((n, r) => n + r.people, 0),
  );
  // A small town is told which city the hours are for.
  const small = reportOf("3301801", forecast);
  assert.equal(small.title, cities["3301801"][0]);
  assert.match(
    text(small),
    new RegExp("Previsão para " + cities[towns.get("3301801").main][0]),
  );
  assert.match(text(reportOf(noronha, forecast)), /Sem previsão para a ilha/);
  assert.doesNotMatch(text(reportOf(noronha, forecast)), /Previsão para|\d° /);
});

test("the hours are those of the clock on the wall in each place", async () => {
  // Hot at the same instants everywhere: from 13:00 to 21:00 in Greenwich.
  const forecast = await forecastOf((ms) => {
    const utc = new Date(ms).getUTCHours();
    return utc >= 13 && utc <= 21 ? hot : mild;
  });
  for (const [code, a, b] of [
    [acre, 8, 17],
    [tabatinga, 8, 17],
    [manaus, 9, 18],
    [recife, 10, 19],
  ]) {
    const line = `Muito cuidado hoje, mais ou menos das ${a}h às ${b}h`;
    assert.equal(
      reportOf(code, forecast).facts.find(({ mark }) => mark === "clock").title,
      line,
    );
  }
  assert.doesNotMatch(text(reportOf(noronha, forecast)), /\d+h/);
  // At 00:30 of New Year in Brasília it is still the 31st in Rio Branco and Manaus, and past one in Noronha.
  const late = Date.parse("2027-01-01T03:30:00Z"),
    date = (code) =>
      reportOf(code, forecast, { at: late })
        .share.split("\n")[0]
        .match(/\d+\/\d+/)[0];
  assert.deepEqual([acre, tabatinga, manaus, recife, noronha].map(date), [
    "31/12",
    "31/12",
    "31/12",
    "01/01",
    "01/01",
  ]);
  assert.deepEqual(
    [acre, tabatinga, manaus, recife, noronha].map((code) =>
      heat.hourIn(towns.get(code).clock, late),
    ),
    [22, 22, 23, 0, 1],
  );
  // One municipality of a region may keep another clock than its main city.
  assert.equal(heat.clockOf(towns.get("1302306"), "1302306"), -5);
});

test("the hours go from the first to the last of 31° or more, across a storm", async () => {
  const hoursOf = async (weather, say = pt) =>
    reportOf(
      rio,
      await forecastOf((ms, place) => weather(localHour(ms, place))),
      { say },
    ).facts.find(({ mark }) => mark === "clock").title;
  // Heat, a storm from 14:00 to 16:00, and heat again.
  const split = (h) =>
    h === 9 || h === 19
      ? warm
      : h > 9 && h < 14
        ? hot
        : h > 16 && h < 19
          ? hot
          : mild;
  assert.equal(
    await hoursOf(split),
    "Muito cuidado hoje, mais ou menos das 9h às 20h",
  );
  assert.equal(
    await hoursOf(split, en),
    "Extreme caution today, from about 09:00 to 20:00",
  );
  // Hours belong to the 32° level only.
  assert.equal(
    await hoursOf((h) => (h > 9 && h < 16 ? warm : mild)),
    "Atenção hoje",
  );
  assert.equal(await hoursOf(() => mild), "Menos de 27° hoje");
  assert.equal(await hoursOf(() => hot), "Muito cuidado hoje, o dia todo");
  assert.equal(
    await hoursOf((h) => (h < 14 ? hot : mild)),
    "Muito cuidado hoje, até por volta das 14h",
  );
  assert.equal(
    await hoursOf((h) => (h > 0 ? hot : mild)),
    "Muito cuidado hoje, mais ou menos da 1h à meia-noite",
  );
  // The advice covers the same hours, and never less than 10:00 to 17:00.
  const { advice } = reportOf(
    rio,
    await forecastOf((ms, p) => split(localHour(ms, p))),
    { k: 1 },
  );
  assert.match(
    advice[0].text,
    /^Mais ou menos das 9h às 20h, fique em lugar fresco/,
  );
  assert.match(
    advice[1].text,
    /vá até por volta das 9h ou espere até por volta das 20h\.$/,
  );
});

test("a peak just after midnight is not told as tonight, and one that is over is told as over", async () => {
  const forecast = await forecastOf((ms, place) =>
      localHour(ms, place) ? warm : hot,
    ),
    peak = (options) =>
      reportOf(rio, forecast, options).facts.find(
        ({ mark }) => mark === "clock",
      ).text;
  assert.match(peak(), /: o pico de 34° à sombra foi por volta da 0h\./);
  assert.match(
    peak({ say: en }),
    /: the peak of 34° in the shade was at about 00:00\./,
  );
  assert.match(peak({ k: 1 }), /: pico de 34° à sombra, por volta da 0h\./);
  assert.equal(heat.levelLine(33, 0, pt), "Muito cuidado à 0h");
});

// The line about dangerous heat of a day whose forecast has one hour of `peak`, at 14:00.
const dangerOf = async (peak, code, options) => {
  const forecast = await forecastOf((ms, place) =>
    localHour(ms, place) === 14 ? peak : mild,
  );
  return reportOf(code, forecast, options).facts.find(
    ({ mark }) => mark === "heat",
  );
};
const moments = ["09:10", "14:30", "18:30", "23:50"].map((time) =>
  Date.parse(`2026-12-31T${time}:00-03:00`),
);

test("a forecast peak from 37° to just under 39° may reach dangerous heat until the day ends", async () => {
  for (const at of moments) {
    const line = await dangerOf(near, rio, { at });
    assert.equal(line?.title, "Pode chegar a calor perigoso hoje");
    assert.match(
      line.text,
      /^Previsão para Rio de Janeiro: pico de 38° à sombra$/,
    );
  }
  const title = async (options) => (await dangerOf(near, rio, options))?.title;
  assert.equal(await title({ say: en }), "May reach dangerous heat today");
  assert.equal(await title({ k: 1 }), "Pode chegar a calor perigoso na sexta");
  assert.equal(await dangerOf(hot, rio), undefined);
});

test("a forecast peak of 39° or more is told as what the forecast has, before, during and after it", async () => {
  for (const at of moments) {
    const line = await dangerOf(danger, rio, { at });
    assert.equal(line?.title, "Calor perigoso na previsão de hoje");
    assert.equal(
      line.text,
      "Previsão para Rio de Janeiro: pico de 45° à sombra",
    );
  }
  const title = async (options, peak = danger) =>
    (await dangerOf(peak, rio, options))?.title;
  assert.equal(await title({ k: 1 }), "Calor perigoso na previsão de sexta");
  assert.equal(await title({ k: 2 }), "Calor perigoso na previsão de sábado");
  assert.equal(await title({ say: en }), "Dangerous heat in today's forecast");
  assert.equal(
    await title({ say: en, k: 1 }),
    "Dangerous heat in Friday's forecast",
  );
  // The name is the one of the level beside the degree.
  assert.equal(await title({}, extreme), "Calor extremo na previsão de hoje");
});

test("a shared message tells dangerous heat as the panel does", async () => {
  const shared = async (peak, say) => {
    const forecast = await forecastOf((ms, place) =>
      localHour(ms, place) === 14 ? peak : mild,
    );
    return reportOf(rio, forecast, { say }).share.split("\n");
  };
  assert.ok(
    (await shared(danger, pt)).includes(
      "Calor perigoso na previsão do dia. Previsão para Rio de Janeiro: pico de 45° à sombra",
    ),
  );
  assert.ok(
    (await shared(danger, en)).includes(
      "Dangerous heat in the day's forecast. Forecast for Rio de Janeiro: peak of 45° in the shade",
    ),
  );
  assert.match(
    (await shared(near, pt)).join("\n"),
    /^Pode chegar a calor perigoso\. Previsão para Rio de Janeiro: pico de 38° à sombra$/m,
  );
});

test("the rest of a night in the west tells dangerous heat in the same two ways", async () => {
  // 00:30 in Brasília and 22:30 of the day before in Rio Branco, whose day has two hours left.
  const clock = Date.parse("2027-01-01T03:30:00Z"),
    first = Date.parse("2027-01-01T03:00:00Z"),
    night = async (peak, say) => {
      const forecast = await forecastOf(
          (ms) => (ms < first + 2 * hour ? peak : mild),
          { clock, at: clock - 0.4 * hour, first },
        ),
        { facts, share } = reportOf(acre, forecast, { at: clock, say });
      return [facts.find(({ mark }) => mark === "clock").title, share];
    };
  const [late, message] = await night(danger, pt);
  assert.equal(late, "Calor perigoso na previsão de hoje à noite");
  assert.match(message, /^Calor perigoso na previsão da noite\. Previsão/m);
  const [tonight, shared] = await night(danger, en);
  assert.equal(tonight, "Dangerous heat in tonight's forecast");
  assert.match(shared, /^Dangerous heat in the night's forecast\. Forecast/m);
  assert.equal(
    (await night(near, pt))[0],
    "Pode chegar a calor perigoso hoje à noite",
  );
  assert.equal((await night(near, en))[0], "May reach dangerous heat tonight");
});

test("a forecast read just after midnight in Brasília still serves the west, where the day has not ended", async () => {
  const clock = Date.parse("2027-01-01T03:30:00Z"),
    // 35° by day and 31° in the evening. New Year's Day is hotter in Rio Branco.
    weather = (ms, place) => {
      const h = localHour(ms, place);
      return h > 9 && h < 20
        ? place.main === acre && ms < clock + day
          ? danger
          : hot
        : h > 19
          ? warm
          : mild;
    },
    forecast = await forecastOf(weather, {
      clock,
      at: clock - 0.4 * hour,
      first: Date.parse("2027-01-01T03:00:00Z"),
    }),
    seen = (code, say) => text(reportOf(code, forecast, { at: clock, say }));
  assert.match(seen(acre), /Atenção hoje à noite/);
  assert.match(seen(acre, en), /Caution tonight/);
  assert.match(
    seen(acre),
    /De noite, cerca de 24° a 31°\nPrevisão, das 22h às 6h/,
  );
  assert.match(
    seen(acre),
    /Amanhã, se precisar sair ou se exercitar, vá antes das 10h/,
  );
  assert.match(seen(manaus), /Atenção hoje à noite/);
  assert.doesNotMatch(seen(acre) + seen(manaus), /Previsão incompleta/);
  // The list of the country is about the day in Brasília, so nobody drops out of it.
  const list = (k) =>
    heat.hottest({ regions, forecast, official: quiet, day: k, now: clock });
  assert.equal(list(0).length, 510);
  assert.equal(list(0)[0].region.main, acre);
  assert.equal(list(4).length, 510);
});

test("the forecast error stands beside the hours, and is larger in the Amazon", async () => {
  const forecast = await forecastOf(() => hot),
    beside = (code, say) =>
      reportOf(code, forecast, { say }).facts.find(
        ({ mark }) => mark === "clock",
      ).text;
  assert.match(
    beside(rio),
    /erra em média de 2° a 2,5° e mostra menos horas de calor perigoso do que acontecem/,
  );
  assert.match(
    beside(manaus),
    /Na Amazônia a previsão erra em média quase 3° e deixa de mostrar a maior parte das horas de calor perigoso/,
  );
  assert.match(
    beside(rio, en),
    /off by 2 to 2\.5° on average and shows fewer hours of dangerous heat/,
  );
  assert.match(
    beside(manaus, en),
    /almost 3° on average and misses most hours of dangerous heat/,
  );
});

test("no hour that the advice allows is forecast at 31° or more", async () => {
  // Hours by the clock on the wall, from the present one on.
  const allowed = (text, from) => {
      const span = (a, b) =>
          Array.from({ length: 24 }, (_, h) => h).filter(
            (h) => h >= Math.max(a, from) && h < b,
          ),
        find = (pattern) => text.match(pattern)?.slice(1).map(Number);
      return [
        [/entre (\d+)h e (\d+)h/, (a, b) => span(a, b)],
        [/vá até por volta das (\d+)h/, (b) => span(0, b)],
        [/vá antes das (\d+)h/, (b) => span(0, b)],
        [/depois das (\d+)h/, (a) => span(a, 24)],
        [/espere até por volta das (\d+)h/, (a) => span(a, 24)],
        [/menos quente deve ser por volta das (\d+)h/, (h) => span(h, h + 1)],
      ].flatMap(([pattern, hours]) =>
        find(pattern) ? hours(...find(pattern)) : [],
      );
    },
    numbers = (text) =>
      (text.replaceAll(":00", "").match(/\d+/g) || []).map(Number).join(),
    clause = (advice) =>
      advice.find(({ mark }) => mark === "clock")?.text ?? "";
  let hours = 0;
  for (const days of [
    "0-2 10-20",
    "0-2 9-23",
    "0-4 8-16",
    "0-5 12-14",
    "0-4 6-19",
    "0-1 4-23",
    "3-3 11-15",
    "2-21",
    "5-23",
    "13-15",
    "22-23",
    "0-23",
  ]) {
    const spans = days.split(" ").map((span) => span.split("-").map(Number)),
      isHot = (h) => spans.some(([a, b]) => h >= a && h <= b),
      forecast = await forecastOf((ms, p) =>
        isHot(localHour(ms, p)) ? hot : mild,
      ),
      check = (text, from) => {
        for (const h of allowed(text, from)) {
          hours++;
          assert.ok(!isHot(h), `${days} from ${from}: ${text}`);
        }
      };
    for (let from = 0; from < 24; from++) {
      const at = Date.parse("2026-12-31T03:20:00Z") + from * hour,
        [today, tomorrow = ""] = clause(
          reportOf(rio, forecast, { at }).advice,
        ).split("Amanhã");
      check(today, from);
      check(tomorrow, 0);
    }
    const next = (say) => clause(reportOf(rio, forecast, { k: 1, say }).advice);
    check(next(pt), 0);
    assert.equal(numbers(next(pt)), numbers(next(en)));
  }
  assert.ok(hours > 1000);
  // At ten past midnight, in the heat, it says when that heat should end.
  const night = await forecastOf((ms, p) =>
      /^(0|1|2|9|1\d|2\d)$/.test(localHour(ms, p)) ? hot : mild,
    ),
    { advice } = reportOf(rio, night, {
      at: Date.parse("2026-12-31T03:10:00Z"),
    });
  assert.match(
    advice[0].text,
    /^Até por volta das 3h e mais ou menos das 9h à meia-noite, fique em lugar fresco e ventilado/,
  );
  assert.match(advice[1].text, /vá mais ou menos entre 3h e 9h\.$/);
});

test("the hours to avoid are credited to the Civil Defense only when they are its own", async () => {
  const credit = async (a, b) => {
    const { advice, share } = reportOf(
      rio,
      await forecastOf((ms, p) =>
        localHour(ms, p) >= a && localHour(ms, p) < b ? hot : mild,
      ),
      { k: 1 },
    );
    assert.match(share, /Quem trabalha no sol/);
    assert.match(share, /idosos que moram sozinhos/);
    return advice.find(({ mark }) => mark === "clock").from.join();
  };
  assert.equal(await credit(11, 16), "defense");
  assert.equal(await credit(9, 16), "defense,forecast");
  assert.equal(await credit(11, 20), "defense,forecast");
  assert.equal(await credit(0, 24), "defense,forecast");
});

test("no text gives an hour for 39° or more", async () => {
  // Every region at another strength, from mild to extreme, with a storm in some.
  const forecast = await forecastOf((ms, place) => {
    const h = localHour(ms, place),
      top = 26 + (+place.code % 17);
    return h % 24 === 15 && +place.code % 3 === 0
      ? mild
      : [Math.max(22, top - Math.abs(h - 14) * 0.9), 45 + (+place.code % 40)];
  });
  const official = { state: "ok", rows: [warningIn([rio, manaus, acre])] };
  let dangerous = 0;
  for (const place of regions)
    for (const say of [pt, en])
      for (const k of [0, 1, 4]) {
        const report = heat.report(
            { place, town: null, day: k, now, forecast, official },
            say,
          ),
          hours =
            forecast.hours.get(place.code)?.map(({ feels }) => feels) || [],
          from = (3 + place.clock) * -1 + k * 24,
          peak = Math.max(...hours.slice(from, from + 24));
        if (peak >= 37 && k) {
          dangerous++;
          const may = /Pode chegar a calor perigoso|May reach dangerous heat/,
            has =
              peak < 52
                ? /Calor perigoso na previsão d|Dangerous heat in .+ forecast/
                : /Calor extremo na previsão d|Extreme heat in .+ forecast/;
          assert.match(text(report), peak < 39 ? may : has, place.main);
          assert.doesNotMatch(text(report), peak < 39 ? has : may, place.main);
        }
        for (const line of words(report).filter(Boolean)) {
          const clock = line
            .replace(/https?:\S+/g, "")
            .match(/\b\d{1,2}(h|:\d\d)\b|midnight|meia-noite/);
          if (!clock || /INMET/.test(line)) continue;
          assert.doesNotMatch(
            line.replace(
              / e mostra menos.*| e deixa de.*| and shows.*| and misses.*/,
              "",
            ),
            /perigos|dangerous|extremo|(39|[4-9]\d)°/i,
            line,
          );
          // The hour of a peak could only be read as the hour of danger.
          if (peak >= 37) assert.doesNotMatch(line, /pico|peak/i, line);
        }
        if (!hours.length) continue;
        const chip = heat.levelLine(peak, 14, say);
        assert.equal(/14/.test(chip), peak < 39, chip);
      }
  assert.ok(dangerous > 500);
});

function warningIn(codes, extra = {}) {
  return {
    id: "1",
    event: "Onda de Calor",
    level: "Grande Perigo",
    start: now - day,
    end: Date.parse("2027-01-02T23:59:00-03:00"),
    parts: [],
    risks: [],
    advice: [],
    places: [],
    cities: codes,
    ...extra,
  };
}

test("the reader is told which of the four forecasts they are looking at", async () => {
  let clock = now,
    answer = async () => feedOf(() => hot);
  const asked = [],
    model = (url) => new URL(url).searchParams.get("models"),
    keeper = heat.keeper({
      regions,
      decodeLine,
      now: () => clock,
      server: () => answer(),
      ask: async (url) => {
        asked.push(url);
        const query = new URL(url).searchParams,
          lats = query.get("latitude").split(","),
          lngs = query.get("longitude").split(","),
          midnight = Math.floor(clock / day - 0.125) * day,
          time = Array.from({ length: 168 }, (_, h) =>
            new Date(midnight + h * hour).toISOString().slice(0, 16),
          );
        return lats.map((lat, i) => ({
          ...(i && { location_id: i }),
          latitude: +lat,
          longitude: +lngs[i],
          utc_offset_seconds: -10800,
          hourly_units: { temperature_2m: "°C", relative_humidity_2m: "%" },
          hourly: {
            time,
            temperature_2m: time.map(() => hot[0]),
            relative_humidity_2m: time.map(() => hot[1]),
          },
        }));
      },
    });
  assert.equal(keeper.view().state, "loading");
  await keeper.load([]);
  assert.equal(keeper.view().state, "fresh");
  assert.equal(heat.stateNote(keeper.view(), clock, pt), "");
  answer = async () => feedOf(() => hot, { delayed: true, at: now - 9 * hour });
  await keeper.load([]);
  assert.equal(keeper.view().state, "late");
  assert.match(
    heat.stateNote(keeper.view(), clock, pt),
    /Previsão lida há 9 h/,
  );
  assert.match(
    heat.stateNote(keeper.view(), clock, en),
    /Forecast read 9 h ago/,
  );
  // The server stops answering: the copy in hand lasts until it is a day old, and no visitor asks for the country.
  answer = silent;
  clock = now + 14 * hour;
  await keeper.load([]);
  assert.equal(keeper.view().state, "late");
  assert.equal(asked.length, 0);
  clock = now + 16 * hour;
  await keeper.load([towns.get(rio).code, towns.get(manaus).code]);
  const own = keeper.view();
  assert.equal(own.state, "own");
  assert.deepEqual([...own.hours.keys()].sort(), [
    towns.get(manaus).code,
    towns.get(rio).code,
  ]);
  assert.match(
    heat.stateNote(own, clock, pt),
    /Previsão nacional indisponível.* 2 regiões/,
  );
  // One visitor may not spend the free quota of their address, however long they wander.
  for (let i = 0; i < 6; i++)
    await keeper.load(
      regions.slice(i * 60, i * 60 + 60).map(({ code }) => code),
    );
  assert.ok(keeper.view().hours.size <= 240);
  assert.ok(asked.length && asked.every((url) => model(url) === "icon_global"));
  // Two neighbors that trade places in the answer would trade weather.
  const swapped = heat.keeper({
    regions,
    decodeLine,
    now: () => now,
    server: silent,
    ask: async () => {
      const [a, b] = ["2507507", "2508901"].map((code) => towns.get(code)),
        time = Array.from({ length: 168 }, (_, h) =>
          new Date(first - 3 * hour + h * hour).toISOString().slice(0, 16),
        );
      return [a, b].map(({ lat, lng }, i) => ({
        location_id: 1 - i,
        latitude: lat,
        longitude: lng,
        utc_offset_seconds: -10800,
        hourly_units: { temperature_2m: "°C", relative_humidity_2m: "%" },
        hourly: {
          time,
          temperature_2m: time.map(() => 32),
          relative_humidity_2m: time.map(() => 50),
        },
      }));
    },
  });
  await swapped.load(
    ["2507507", "2508901"].map((code) => towns.get(code).code),
  );
  assert.equal(swapped.view().state, "none");
  // Nothing answers: warnings and advice stay, and no hour or degree is made up.
  const none = heat.keeper({
    regions,
    decodeLine,
    now: () => now,
    server: silent,
    ask: silent,
  });
  await none.load([towns.get(rio).code]);
  assert.equal(none.view().state, "none");
  assert.match(heat.stateNote(none.view(), now, pt), /Horas indisponíveis/);
  const report = reportOf(rio, none.view(), {
    official: { state: "ok", rows: [warningIn([rio])] },
  });
  assert.match(text(report), /Onda de calor, Grande Perigo/);
  assert.ok(report.advice.length >= 4);
  for (const { text } of report.advice)
    assert.doesNotMatch(text, /\d+h|meia-noite/);
});

test("a forecast that expires while the page sleeps is being read until someone fails", async () => {
  let clock = now,
    answer = async () => feedOf(() => hot);
  const kept = heat.keeper({
    regions,
    decodeLine,
    now: () => clock,
    server: () => answer(),
    ask: silent,
  });
  await kept.load([]);
  // While the kept copy still counts, asking again changes nothing.
  let fail;
  answer = () => new Promise((_, no) => (fail = no));
  clock = now + hour;
  let asking = kept.load([]);
  await new Promise(setImmediate);
  assert.equal(kept.view().state, "fresh");
  fail(Error("No answer"));
  await asking;
  assert.equal(kept.view().state, "fresh");
  clock = now + 2 * day;
  asking = kept.load([]);
  await new Promise(setImmediate);
  for (const say of [pt, en])
    assert.match(
      text(reportOf(rio, kept.view(), { at: clock, say })),
      /Lendo a previsão|Reading the forecast/,
    );
  assert.equal(kept.view().state, "loading");
  fail(Error("No answer"));
  await asking;
  assert.equal(kept.view().state, "none");
  assert.match(
    text(reportOf(rio, kept.view(), { at: clock })),
    /A previsão não respondeu/,
  );
});

test("a copy that is short, old or from another model is not shown", async () => {
  for (const extra of [
    { model: "best_match" },
    { at: now - 25 * hour },
    { rows: feedOf(() => hot).rows.slice(1) },
    {
      rows: feedOf(() => hot).rows.map(([code, line]) => [
        code,
        line.slice(0, 40),
      ]),
    },
  ])
    assert.equal(
      (await forecastOf(() => hot, extra)).state,
      "none",
      JSON.stringify(extra).slice(0, 60),
    );
});

test("an INMET that does not answer never reads as no warning", async () => {
  const forecast = await forecastOf(() => hot),
    calm = /Sem alerta|Ainda sem alerta|No heat warning/;
  assert.match(
    text(reportOf(rio, forecast)),
    /Sem alerta de calor hoje/,
  );
  assert.match(
    text(reportOf(rio, forecast, { k: 2 })),
    /Ainda sem alerta de calor para sábado/,
  );
  for (const state of ["failed", "partial", "loading"])
    for (const say of [pt, en])
      for (const k of [0, 2]) {
        const seen = text(
          reportOf(rio, forecast, { official: { state, rows: [] }, say, k }),
        );
        assert.doesNotMatch(seen, calm, state);
        if (state === "failed")
          assert.match(seen, /Alertas de calor indisponíveis|Heat warnings unavailable/);
      }
  // One warning that could be read does not hide that others may be missing.
  for (const [state, told] of [
    ["partial", /Lista de alertas de calor incompleta\nPode haver outro aviso em vigor/],
    ["failed", /Alertas de calor indisponíveis\nPode haver outro aviso em vigor/],
  ]) {
    const seen = text(
      reportOf(rio, forecast, {
        official: { state, rows: [warningIn([rio])], stale: now - hour },
      }),
    );
    assert.match(
      seen,
      /Onda de calor, Grande Perigo\nAlerta oficial, até .*, lido às 15:20/,
    );
    assert.match(seen, told);
  }
});

test("an INMET answer from hours ago is not one for now, also while INMET is asked again", async () => {
  const forecast = await forecastOf(() => hot),
    minute = 60000,
    calm = /[Ss]em alerta|No heat warning/,
    // What the panel says at `now` of an answer that arrived some minutes before.
    after = (minutes, answer, options) =>
      text(
        reportOf(rio, forecast, {
          official: heat.standing(
            {
              rows: [],
              partial: false,
              time: now - minutes * minute,
              fails: 0,
              ...answer,
            },
            now,
          ),
          ...options,
        }),
      );
  for (const answer of [{}, { fails: 2 }])
    assert.match(after(44, answer), /Sem alerta de calor hoje/);
  for (const k of [0, 2])
    for (const minutes of [46, 12 * 60]) {
      for (const say of [pt, en])
        for (const fails of [0, 1])
          assert.doesNotMatch(after(minutes, { fails }, { say, k }), calm);
      assert.match(after(minutes, {}, { k }), /Consultando alertas de calor/);
      assert.match(after(minutes, { fails: 1 }, { k }), /Alertas de calor indisponíveis/);
    }
  // Nothing has arrived yet.
  assert.match(after(0, { time: 0 }), /Consultando alertas de calor/);
  assert.match(after(0, { time: 0, fails: 1 }), /Alertas de calor indisponíveis/);
  assert.match(after(5, { partial: true }), /Lista de alertas de calor incompleta/);
  // A warning that was read and is still in force stays, with the hour of the reading.
  assert.match(
    after(100, { rows: [warningIn([rio])] }),
    /Onda de calor, Grande Perigo\nAlerta oficial, até .*, lido às 14:40\nConsultando alertas de calor/,
  );
  // Read on another day, it says the day. The hour alone would read as today's.
  const before = { rows: [warningIn([rio])], fails: 1 };
  assert.match(after(17 * 60, before), /, lido em qua, 30\sdez, 23:20\n/);
  assert.match(after(24 * 60, before), /, lido em qua, 30\sdez, 16:20\n/);
  assert.match(
    after(24 * 60, before, { say: en }),
    /, read on Wed, Dec\s30, 16:20\n/,
  );
  // The list of the hottest places says that one has no warning only while that is known.
  const free = (minutes) =>
    heat
      .hottest({
        regions,
        forecast,
        official: heat.standing(
          { rows: [], partial: false, time: now - minutes * minute, fails: 0 },
          now,
        ),
        day: 0,
        now,
      })
      .some((row) => row.free);
  assert.deepEqual([free(5), free(100)], [true, false]);
});

test("a warning published ahead is told with its start and never reads as no warning", async () => {
  const forecast = await forecastOf(() => hot),
    seen = (start, options) =>
      text(
        reportOf(rio, forecast, {
          official: {
            state: "ok",
            rows: [warningIn([rio], { start: Date.parse(start) })],
          },
          ...options,
        }),
      );
  for (const [start, from, since] of [
    [
      "2026-12-31T18:00:00-03:00",
      /de qui, 31\sdez, 18:00 até sáb, 2\sjan, 23:59/,
      /from Thu, Dec\s31, 18:00 until Sat, Jan\s2, 23:59/,
    ],
    [
      "2027-01-01T00:00:00-03:00",
      /de sex, 1\sjan, 00:00 até sáb/,
      /from Fri, Jan\s1, 00:00 until/,
    ],
    [
      "2027-01-02T00:00:00-03:00",
      /de sáb, 2\sjan, 00:00 até sáb/,
      /from Sat, Jan\s2, 00:00 until/,
    ],
  ])
    for (const [say, pattern] of [
      [pt, from],
      [en, since],
    ]) {
      const told = seen(start, { say });
      // Once in the panel and once in the message to share.
      assert.equal(told.match(new RegExp(pattern, "g"))?.length, 2, told);
      assert.doesNotMatch(told, /sem alerta|No heat warning/i);
    }
  assert.match(seen("2026-12-27T08:45:00-03:00"), /Alerta oficial, até sáb/);
  // The advice still follows the days of the warning.
  const calm = await forecastOf(() => mild),
    advice = (k) =>
      reportOf(rio, calm, {
        k,
        official: {
          state: "ok",
          rows: [
            warningIn([rio], {
              start: Date.parse("2027-01-01T00:00:00-03:00"),
            }),
          ],
        },
      }).advice.length;
  assert.ok(advice(1) > advice(0));
});

test("a warning is told with its end by the local clock and the part of the region under it", async () => {
  const forecast = await forecastOf(() => hot),
    line = (code, rows, options) =>
      reportOf(code, forecast, {
        official: { state: "ok", rows },
        ...options,
      }).facts.find(({ mark }) => mark === "flag");
  const rioTowns = towns.get(rio).towns.map(({ code }) => code);
  assert.match(line(rio, [warningIn([rio])]).text, /2\sjan.*23:59/);
  // Two hours behind Brasília.
  assert.match(
    line(acre, [warningIn([acre])]).text,
    /2\sjan.*21:59, hora local/,
  );
  const place = towns.get(rio),
    part = heat.report(
      {
        place,
        town: null,
        day: 0,
        now,
        forecast,
        official: { state: "ok", rows: [warningIn(rioTowns.slice(0, 1))] },
      },
      pt,
    ).facts[0];
  assert.match(part.text, new RegExp(`1 de ${rioTowns.length} municípios`));
  assert.equal(
    part.title,
    "Onda de calor, Grande Perigo" +
      (rioTowns[0] === rio ? "" : ", fora de Rio de Janeiro"),
  );
  assert.equal(rioTowns[0] === rio, false);
  // A town outside the warning is not told it is inside one.
  const outside = rioTowns.find((code) => code !== rio);
  assert.match(
    text(
      reportOf(outside, forecast, {
        official: { state: "ok", rows: [warningIn([rio])] },
      }),
    ),
    /Sem alerta de calor/,
  );
});

test("INMET warnings carry the municipalities they name", () => {
  const { rows } = inmet.parse({
    hoje: [
      {
        id: 56934,
        id_aviso: 1,
        id_sequencia: 1,
        inicio: "2026-12-27 08:45",
        fim: "2027-01-02 23:59",
        descricao: "Onda de Calor",
        severidade: "Grande Perigo",
        poligono:
          '{"type":"Polygon","coordinates":[[[-50,-20],[-40,-20],[-40,-10],[-50,-20]]]}',
        geocodes: "3304557,3300407",
      },
    ],
    futuro: [],
  });
  assert.equal([...rows[0].cities].join(), "3304557,3300407");
});

// Answers of INMET on 31 December 2026. The last number is its own distance, from the middle of the municipality.
const stations = {
  [rio]: ["RIO DE JANEIRO - JACAREPAGUÁ", "-22.93999999", "-43.40277777", "6"],
  1503606: ["ITAITUBA", "-4.27694443", "-55.99305555", "186"],
  5003207: ["NHUMIRIM", "-18.9886111", "-56.62277777", "30"],
};
const stationOf = (code, extra) => {
  const [NOME, LATITUDE, LONGITUDE, DISTANCIA_EM_KM] = stations[code],
    [, lat, lng] = cities[code],
    turn = Math.PI / 180;
  return heat.station(
    {
      estacao: { NOME, LATITUDE, LONGITUDE, DISTANCIA_EM_KM, ...extra },
      dados: {
        TEM_INS: "37.3",
        UMD_INS: "39",
        DT_MEDICAO: "2026-12-31",
        HR_MEDICAO: "1700",
        ...extra,
      },
    },
    now,
    // The spherical law of cosines, on the sphere of the map.
    ([y, x]) =>
      6371000 *
      Math.acos(
        Math.sin(y * turn) * Math.sin(lat * turn) +
          Math.cos(y * turn) *
            Math.cos(lat * turn) *
            Math.cos((x - lng) * turn),
      ),
  );
};
test("a station is shown only while its reading is recent", () => {
  const seen = (extra) => stationOf(rio, extra);
  assert.equal(seen().air, 37.3);
  assert.equal(new Date(seen().time).toISOString(), "2026-12-31T17:00:00.000Z");
  assert.equal(seen({ HR_MEDICAO: "1600" }), null);
  assert.equal(seen({ TEM_INS: null }), null);
  assert.equal(seen({ UMD_INS: null }), null);
  assert.equal(
    heat.station({}, now, () => 0),
    null,
  );
  assert.equal(
    heat.stationLine(seen(), -3, pt).title.slice(0, 11),
    "37,3° no ar",
  );
});

test("a reading that INMET does not renew leaves the panel when it is over 3 hours old", async () => {
  const forecast = await forecastOf(() => hot),
    // Read at 14:00. INMET stops answering after it.
    seen = stationOf(rio),
    told = (time, options) =>
      reportOf(rio, forecast, {
        at: Date.parse(time + ":00-03:00"),
        seen,
        ...options,
      }),
    measured = /Medido|Measured|37[.,]3/;
  for (const time of ["2026-12-31T14:05", "2026-12-31T17:00"]) {
    const titles = told(time).facts.map(({ title }) => title);
    assert.ok(titles.includes("37,3° no ar, umidade de 39%"), time);
    // It says how it is now, so it is not in a message that is read later.
    assert.doesNotMatch(told(time).share, measured, time);
  }
  assert.match(
    text(told("2026-12-31T17:00", { say: en })),
    /Measured at 14:00/,
  );
  for (const time of [
    "2026-12-31T17:01",
    "2026-12-31T23:59",
    "2027-01-01T03:28",
    "2027-01-01T13:30",
    "2027-01-01T14:05",
  ])
    for (const say of [pt, en])
      assert.doesNotMatch(text(told(time, { say })), measured, time);
  assert.doesNotMatch(text(told("2026-12-31T14:05", { k: 1 })), measured);
});

test("the distance of a station is from the city and not the one that INMET gives", () => {
  const line = (code, say) => heat.stationLine(stationOf(code), -3, say).text;
  assert.equal(
    line(rio, pt),
    "Medido às 14h na estação Rio de Janeiro - Jacarepaguá, a 21 km",
  );
  assert.equal(
    line(rio, en),
    "Measured at 14:00 at the station Rio de Janeiro - Jacarepaguá, 21 km away",
  );
  // INMET says 186 km, and it is in the city.
  assert.match(line(1503606, pt), /na estação Itaituba, a 1 km$/);
  // INMET says 30 km, and it is 108 km away.
  assert.equal(stationOf(5003207), null);
  // The limit is 60 km from the city, and a station beside it is not told as 0 km.
  const [, lat, lng] = cities[rio],
    north = (km) => String(lat + km / 111.195),
    beside = (km) =>
      stationOf(rio, { LATITUDE: north(km), LONGITUDE: String(lng) }),
    told = (km, say) => heat.stationLine(beside(km), -3, say).text;
  assert.match(told(59.9, pt), /, a 60 km$/);
  assert.equal(beside(60.2), null);
  assert.match(told(0.9, pt), /, a menos de 1 km$/);
  assert.match(told(0.2, en), /, less than 1 km away$/);
  assert.match(told(1.2, en), /, 1 km away$/);
});

test("a station without possible coordinates is not shown", () => {
  const [, y, x] = stations[rio];
  for (const wrong of [
    { LATITUDE: null },
    { LONGITUDE: undefined },
    { LATITUDE: "" },
    { LATITUDE: "-22,93999999" },
    { LATITUDE: y + "S" },
    { LATITUDE: "0", LONGITUDE: "0" },
    // The same points on the sphere, one turn away or over the pole.
    { LONGITUDE: String(+x - 360) },
    { LATITUDE: String(180 - y), LONGITUDE: String(+x + 180) },
  ])
    assert.equal(stationOf(rio, wrong), null, JSON.stringify(wrong));
});

test("the alerts of Brazil ask for nothing of the heat view", () => {
  assert.doesNotMatch(read("src/index.html"), /heat\.(js|css)|heat-br/);
  // One loader holds every address, and only the heat view calls it.
  for (const file of ["/heat.js", "/heat.css"])
    assert.equal(app.split(file).length, 2, file);
  for (const file of ["heat-br.json", "api/heat"])
    assert.ok(!app.includes(file), file);
  assert.ok(!read("src/inmet.js").includes("heat-br"));
});
test("the highlights put a heat wave first and never read silence as no warning", () => {
  const now = Date.now(),
    warning = (level, cities, change) => ({
      event: "Onda de Calor",
      level,
      cities,
      start: now - hour,
      end: now + hour,
      ...change,
    }),
    row = (heatWarned) =>
      vm
        .runInNewContext(
          between(app, "  function heatRow() {", "  function main() {") +
            ";heatRow()",
          {
            us: false,
            heatWarned,
            window: { geowatchInmet: inmet },
            icon: () => "",
            num: String,
            stamp: (ms, date = true) =>
              new Date(ms - 3 * hour)
                .toISOString()
                .slice(date ? 5 : 11, 16)
                .replace("T", " "),
            t: (pt) => pt,
          },
        )
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
  const answered = { time: now, partial: false };
  assert.equal(
    row({
      ...answered,
      rows: [
        warning("Grande Perigo", ["1", "2"]),
        warning("Grande Perigo", ["2", "3"]),
        warning("Perigo", ["4"]),
      ],
    }),
    "Alerta de calor Grande Perigo: 3 municípios",
  );
  // A warning that starts later is told with its start, beside a lower one already in force.
  const start = Date.parse("2099-01-01T00:00:00-03:00"),
    ahead = warning("Grande Perigo", ["1"], { start, end: start + day });
  assert.equal(
    row({ ...answered, rows: [ahead] }),
    "Alerta de calor Grande Perigo a partir de 01-01 00:00: 1 município",
  );
  assert.equal(
    row({ ...answered, rows: [ahead, warning("Perigo", ["4", "5"])] }),
    "Alerta de calor Grande Perigo a partir de 01-01 00:00: 1 município. Perigo: 2 municípios",
  );
  assert.equal(
    row({
      ...answered,
      partial: true,
      rows: [warning("Grande Perigo", ["1", "2"])],
    }),
    "Alerta de calor Grande Perigo: 2 municípios, lista incompleta",
  );
  assert.match(
    row({
      time: now - hour,
      fails: 4,
      rows: [warning("Grande Perigo", ["1", "2"])],
    }),
    /Grande Perigo: 2 municípios, lido às \d\d:\d\d$/,
  );
  assert.equal(
    row({
      ...answered,
      rows: [
        warning("Perigo", ["1"], { event: "Tempestade" }),
        warning("Perigo", ["1"], { end: now - 1 }),
      ],
    }),
    "",
  );
  const silent = "Alerta de calor Dados indisponíveis";
  assert.equal(row({ rows: [], time: 0, fails: 1 }), silent);
  assert.equal(row({ rows: [], time: now - hour, fails: 5 }), silent);
  assert.equal(
    row({ ...answered, rows: [], partial: true }),
    "Alerta de calor Lista incompleta",
  );
});

// ---- Deaths on the hottest days of past years.
const deaths = JSON.parse(read("src/heat-deaths-br.json")),
  recordOf = (name, h = pt) =>
    heat.record(deaths, regions.find(({ main }) => cityName(main) === name), h);
test("every region answers for the past, and says when nobody can tell", () => {
  const mainland = regions.filter(({ island }) => !island);
  assert.equal(mainland.length, 510);
  for (const h of [pt, en])
    for (const place of mainland) {
      const { finding, detail, days } = heat.record(deaths, place, h);
      assert.doesNotMatch(finding + detail, /undefined|NaN|null|¿/);
      if (/Não dá para saber|cannot tell/.test(finding)) {
        // A number that failed the rule must not be seen in any form.
        assert.doesNotMatch(finding + detail, /%/);
        assert.equal(days, undefined);
      } else assert.ok(!days || days.length === 8);
    }
  assert.equal(heat.record(deaths, regions.find(({ island }) => island), pt), null);
  assert.equal(heat.record(null, mainland[0], pt), null);
});
test("the capitals of the public counts say what the counts say", () => {
  for (const city of ["Salvador", "Fortaleza", "Belém"]) {
    assert.match(recordOf(city).finding, /não houve aumento claro/);
    assert.match(recordOf(city).detail, /ainda faz mal/);
    assert.match(recordOf(city, en).finding, /no clear rise/);
    assert.ok(!recordOf(city).days.some(({ clear }) => clear));
  }
  for (const city of ["Rio de Janeiro", "São Paulo", "Goiânia", "Manaus"])
    assert.match(recordOf(city).finding, /morreram \d+% mais pessoas/);
});
test("a number of a larger area names that area", () => {
  const { finding } = recordOf("Palmas");
  assert.match(finding, /no estado do Tocantins/);
  assert.doesNotMatch(finding, /Palmas/);
  assert.match(recordOf("Palmas", en).finding, /in the state of Tocantins/);
  assert.match(recordOf("Porto Alegre").finding, /em Porto Alegre e regiões vizinhas/);
});
test("the record of deaths speaks of the past and of no number of deaths", () => {
  for (const place of regions.filter(({ island }) => !island)) {
    const { finding, detail } = heat.record(deaths, place, pt);
    assert.doesNotMatch(finding + detail, /hoje|amanhã|previst|vão morrer|\d+ (mortes|pessoas)/);
  }
});
test("the days after are drawn only where the usual range is narrow enough to read", () => {
  // Santarém has few deaths: by chance the fourth day after is twice as high as the hot day.
  assert.equal(recordOf("Santarém").days, undefined);
  assert.match(recordOf("Santarém").finding, /morreram \d+% mais pessoas/);
  for (const city of ["São Paulo", "Rio de Janeiro", "Salvador", "Palmas"])
    assert.equal(recordOf(city).days.length, 8);
});
test("the chart tells a screen reader which days are inside the usual range", () => {
  const label = (city, h) => heat.recordChart(recordOf(city, h).days, h.t).match(/aria-label="([^"]+)"/)[1];
  assert.match(label("São Paulo", pt), /^No dia quente \+10%, 1 dia depois \+4%, 2 dias depois −1% \(normal\)/);
  assert.match(label("São Paulo", en), /2 days after −1% \(usual\)/);
});
