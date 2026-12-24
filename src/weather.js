(() => {
  const second = 1000,
    minute = 60 * second,
    limit = 30 * second,
    host = "https://mesonet.agron.iastate.edu/",
    gibs = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/",
    goes = "GOES-East_ABI_Band13_Clean_Infrared",
    iso = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z",
    failed = new Set();
  const sources = {
    US: {
      name: () => "Radar",
      outside: (t) => t("radar não exibido nesta área", "no radar shown here"),
      closer: (t) =>
        t("afaste o mapa para ver o radar", "zoom out to see radar"),
      areas: [
        [23.0025, -126.0025, 50.0025, -65.0025],
        [53.215, -170.505, 68.715, -130.505],
        [15.4425, -162.4025, 24.4425, -152.4025],
        [13.105, -71.075, 23.105, -61.075],
      ],
      closest: 11.5,
      size: 256,
      opacity: 0.75,
      step: 5 * minute,
      every: 5 * minute,
      back: 1,
      delayed: 20 * minute,
      bust: true,
      index: () => host + "data/gis/images/4326/USCOMP/n0q_0.json",
      newest: (text) => JSON.parse(text).meta.valid,
      tiles: (time) =>
        host +
        "c/tile.py/1.0.0/ridge::USCOMP-N0Q-" +
        iso(time).replace(/\D/g, "").slice(0, 12) +
        "/{z}/{x}/{y}.png",
      note: (t) =>
        t(
          "Ecos em altitude, não chuva no solo. Áreas vazias podem estar fora do alcance dos radares. Não gera alertas.",
          "Echoes aloft, not rain at the ground. Blank areas can be out of radar range. Never triggers alerts.",
        ),
      link: host + "docs/nexrad_mosaic/",
      credit: "NOAA NEXRAD · Iowa Environmental Mesonet",
    },
    BR: {
      name: (t) => t("Nuvens", "Clouds"),
      outside: (t) =>
        t("nuvens não exibidas nesta área", "clouds not shown here"),
      closer: (t) =>
        t("afaste o mapa para ver as nuvens", "zoom out to see clouds"),
      areas: [[-60, -110, 30, -15]],
      clip: true,
      closest: 7.5,
      size: 512,
      opacity: 0.6,
      step: 10 * minute,
      every: 15 * minute,
      back: 3,
      delayed: 90 * minute,
      index: (now) =>
        gibs +
        "wmts.cgi?SERVICE=WMTS&REQUEST=DescribeDomains&VERSION=1.0.0&LAYER=" +
        goes +
        "&TILEMATRIXSET=GoogleMapsCompatible_Level6&TIME=" +
        iso(now - (now % (5 * minute)) - 720 * minute) +
        "/" +
        iso(now - (now % (5 * minute)) + 60 * minute),
      newest: (text) =>
        [...text.matchAll(/(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)\/PT/g)].at(-1)[1],
      tiles: (time) =>
        gibs +
        goes +
        "/default/" +
        iso(time) +
        "/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png",
      note: (t) =>
        t(
          "Topo das nuvens, não chuva. As cores são topos abaixo de −19 °C. Sem cor não quer dizer sem chuva nem sem risco. Não gera alertas.",
          "Cloud tops, not rain. Colors are tops colder than −19 °C. No color does not mean no rain or no risk. Never triggers alerts.",
        ),
      link: "https://nasa-gibs.github.io/gibs-api-docs/",
      credit: "NASA GIBS · NOAA GOES-East",
    },
  };
  let reloads = 0,
    fails = 0,
    due = 0;
  const read = async ({ ok, headers, body }) => {
    const reader = body.getReader(),
      decoder = new TextDecoder();
    let size = Number(headers.get("content-length")),
      text = "";
    for (let part; ok && size <= 20000; size = text.length) {
      part = await reader.read();
      if (part.done) return text;
      text += decoder.decode(part.value);
    }
    reader.cancel();
  };
  const frame = (text, source = sources.US) => {
    try {
      const valid = source.newest(text),
        time = Date.parse(valid);
      if (new Date(time).toISOString() === valid.replace("Z", ".000Z"))
        return time;
    } catch {}
    return 0;
  };
  const wait = (n) => Math.min(2 ** (n - 1), 15) * minute;
  const label = (
    { now, time, moved, inside, near, drawn, late },
    t,
    stamp,
    source = sources.US,
  ) => {
    if (!drawn)
      return [
        source.name(t),
        !inside
          ? source.outside(t)
          : near
            ? source.closer(t)
            : late || now - moved >= limit
              ? t("indisponível", "unavailable")
              : t("carregando…", "loading…"),
      ];
    const early = time - now > 10 * minute,
      age = Math.max(0, Math.round((now - time) / minute));
    return [
      source.name(t) +
        " · " +
        stamp(time, false) +
        (early ? "" : " · " + t("há " + age + " min", age + " min ago")),
      [
        early && t("confira o relógio do aparelho", "check the device clock"),
        now - time > source.delayed && t("em atraso", "delayed"),
        late && t("incompleto", "incomplete"),
      ]
        .filter(Boolean)
        .join(" · "),
    ];
  };
  window.geowatchWeather = (map, t, stamp, country = "US") => {
    const source = sources[country],
      { areas, closest, size } = source,
      bounds = L.latLngBounds([]),
      node = document.createElement("div"),
      pane = map.getPane("weather") || map.createPane("weather");
    node.id = "weather";
    node.innerHTML =
      '<strong></strong><strong role="status"></strong><small></small><a href="' +
      source.link +
      '" target="_blank" rel="noopener"><u>' +
      source.credit +
      "</u></a>";
    document.querySelector("#mapTools").before(node);
    due = fails && Math.min(due, Date.now() + wait(fails));
    bounds.overlaps = (tile) =>
      areas.some(([s, w, n, e]) =>
        tile.overlaps([
          [s, w],
          [n, e],
        ]),
      );
    let shown = null,
      next = null,
      queued = 0,
      moved = Date.now();
    function corners([south, west, north, east]) {
      const middle = map.getCenter().lng - (west + east) / 2,
        turn = 360 * Math.round(middle / 360);
      return [
        [north, west + turn],
        [south, east + turn],
      ];
    }
    function look() {
      const now = Date.now(),
        { left, top } = map.getContainer().getBoundingClientRect(),
        screen = L.bounds([0, 0], map.getSize()),
        parts = areas
          .map((area) =>
            L.bounds(corners(area).map((at) => map.latLngToContainerPoint(at))),
          )
          .filter((part) => part.overlaps(screen)),
        images = shown?.layer.getContainer().querySelectorAll("img") || [],
        tiles = [...images].filter((tile) => {
          const at = tile.getBoundingClientRect(),
            box = L.bounds(
              [at.left - left, at.top - top],
              [at.right - left - 1, at.bottom - top - 1],
            );
          return box.overlaps(screen) && parts.some((p) => p.overlaps(box));
        }),
        holes = tiles.filter(
          (tile) => !tile.classList.contains("leaflet-tile-loaded"),
        );
      return {
        now,
        time: shown?.time,
        moved: shown || !next ? moved : now,
        inside: parts.length > 0,
        near: map.getZoom() >= closest,
        drawn: tiles.length - holes.length,
        holes,
        late: shown
          ? holes.length > 0 &&
            (now - shown.heard >= limit ||
              holes.every((tile) => tile.complete && !tile.naturalWidth))
          : fails > 0 && !next && due < Infinity,
      };
    }
    function render() {
      queued = 0;
      if (!node.isConnected) return;
      [...label(look(), t, stamp, source), source.note(t)].forEach(
        (text, i) => {
          const line = node.children[i];
          if (line.textContent !== text) line.textContent = text;
        },
      );
      const zoom = map.getZoom(),
        width = size + 2 ** (Math.round(zoom) - zoom);
      pane.style.setProperty("--tile", width + "px");
      if (!source.clip) return;
      const [a, b] = corners(areas[0]).map((at) => map.latLngToLayerPoint(at));
      pane.style.clipPath = `polygon(${a.x}px ${a.y}px, ${b.x}px ${a.y}px, ${b.x}px ${b.y}px, ${a.x}px ${b.y}px)`;
    }
    const queue = () => (queued ||= requestAnimationFrame(render)),
      move = () => {
        moved = Date.now();
        queue();
      };
    function load(time, back = 0) {
      const item = { time, back, good: 0, bad: 0 };
      item.layer = L.tileLayer(
        source.tiles(time) +
          (source.bust && failed.has(time) ? "?r=" + ++reloads : ""),
        {
          pane: "weather",
          bounds,
          maxZoom: closest,
          tileSize: size,
          zoomOffset: 1 - size / 256,
          opacity: 0,
          updateWhenIdle: true,
          crossOrigin: "anonymous",
          referrerPolicy: "no-referrer",
        },
      )
        .on("tileloadstart tileload", () => (item.heard = Date.now()))
        .on("tileload", () => item.good++)
        .on("tileerror", () => failed.add(time) && item.bad++)
        .on("tileload tileerror", queue)
        .on("load", () => setTimeout(() => item === next && settle()))
        .addTo(map);
      return item;
    }
    function settle() {
      const { time, layer, back, good, bad } = next,
        past = time - source.step,
        oldest = shown && source.back === 1 ? Infinity : shown?.time || 0,
        more = bad && back < source.back && past > oldest;
      if (!bad || (!more && !shown && good)) {
        shown?.layer.remove();
        shown = next;
        layer.setOpacity(source.opacity);
      } else layer.remove();
      next = more ? load(past, back + 1) : null;
      if (!next) {
        fails = bad ? fails + 1 : 0;
        due = Date.now() + (bad ? wait(fails) : source.every);
      }
      queue();
    }
    async function check() {
      due = Infinity;
      try {
        const response = await fetch(source.index(Date.now()), {
            cache: "no-store",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout(8 * second),
          }),
          time = frame(await read(response), source);
        if (!node.isConnected) return;
        if (!time) throw Error("No dated frame");
        due = Date.now() + source.every;
        const newest = Math.max(next?.time || 0, shown?.time || 0);
        if (time > newest || look().late) {
          next?.layer.remove();
          next = load(Math.max(time, newest));
        } else fails = 0;
      } catch {
        due = Date.now() + wait(++fails);
      }
    }
    function tick() {
      const { now, holes, late, near } = look();
      if (!near && next && now - next.heard >= limit) {
        next.bad++;
        settle();
      }
      if (shown && late) {
        holes.forEach((tile) => tile.removeAttribute("src"));
        fails ||= 1;
        due = Math.min(due, now + wait(fails));
      }
      if (!document.hidden && !near && now >= due) check();
      render();
    }
    const timer = setInterval(tick, second);
    map.on("move moveend", move);
    tick();
    return {
      render,
      remove() {
        clearInterval(timer);
        map.off("move moveend", move);
        shown?.layer.remove();
        next = void next?.layer.remove();
        node.remove();
      },
    };
  };
  Object.assign(window.geowatchWeather, { sources, frame, label, wait });
})();
