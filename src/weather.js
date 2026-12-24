(() => {
  const second = 1000,
    minute = 60 * second,
    step = 5 * minute,
    limit = 30 * second,
    host = "https://mesonet.agron.iastate.edu/",
    areas = [
      [23.0025, -126.0025, 50.0025, -65.0025],
      [53.215, -170.505, 68.715, -130.505],
      [15.4425, -162.4025, 24.4425, -152.4025],
      [13.105, -71.075, 23.105, -61.075],
    ].map(([s, w, n, e]) => L.latLngBounds([s, w], [n, e])),
    bounds = L.latLngBounds([]),
    closest = 11.5,
    failed = new Set();
  let reloads = 0,
    fails = 0,
    due = 0;
  bounds.overlaps = (tile) => areas.some((area) => area.overlaps(tile));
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
  const frame = (text) => {
    try {
      const { valid } = JSON.parse(text).meta,
        time = Date.parse(valid);
      if (new Date(time).toISOString() === valid.replace("Z", ".000Z"))
        return time;
    } catch {}
    return 0;
  };
  const wait = (n) => Math.min(2 ** (n - 1), 15) * minute;
  const label = ({ now, time, moved, inside, near, drawn, late }, t, stamp) => {
    if (!drawn)
      return [
        "Radar",
        !inside
          ? t("radar não exibido nesta área", "no radar shown here")
          : near
            ? t("afaste o mapa para ver o radar", "zoom out to see radar")
            : late || now - moved >= limit
              ? t("indisponível", "unavailable")
              : t("carregando…", "loading…"),
      ];
    const early = time - now > 10 * minute,
      age = Math.max(0, Math.round((now - time) / minute));
    return [
      "Radar · " +
        stamp(time, false) +
        (early ? "" : " · " + t("há " + age + " min", age + " min ago")),
      [
        early && t("confira o relógio do aparelho", "check the device clock"),
        now - time > 20 * minute && t("em atraso", "delayed"),
        late && t("incompleto", "incomplete"),
      ]
        .filter(Boolean)
        .join(" · "),
    ];
  };
  window.geowatchWeather = (map, t, stamp) => {
    const node = document.createElement("div"),
      pane = map.getPane("weather") || map.createPane("weather");
    node.id = "weather";
    node.innerHTML =
      '<strong></strong><strong role="status"></strong><small></small><a href="' +
      host +
      'docs/nexrad_mosaic/" target="_blank" rel="noopener"><u>NOAA NEXRAD · Iowa Environmental Mesonet</u></a>';
    document.querySelector("#mapTools").before(node);
    due = fails && Math.min(due, Date.now() + wait(fails));
    let shown = null,
      next = null,
      queued = 0,
      moved = Date.now();
    function look() {
      const now = Date.now(),
        { left, top } = map.getContainer().getBoundingClientRect(),
        screen = L.bounds([0, 0], map.getSize()),
        parts = areas
          .map((area) => {
            const middle = map.getCenter().lng - area.getCenter().lng,
              turn = 360 * Math.round(middle / 360);
            return L.bounds(
              [area.getNorthWest(), area.getSouthEast()].map(({ lat, lng }) =>
                map.latLngToContainerPoint([lat, lng + turn]),
              ),
            );
          })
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
      const note = t(
        "Ecos em altitude, não chuva no solo. Áreas vazias podem estar fora do alcance dos radares. Não gera alertas.",
        "Echoes aloft, not rain at the ground. Blank areas can be out of radar range. Never triggers alerts.",
      );
      [...label(look(), t, stamp), note].forEach((text, i) => {
        const line = node.children[i];
        if (line.textContent !== text) line.textContent = text;
      });
      const zoom = map.getZoom(),
        width = 256 + 2 ** (Math.round(zoom) - zoom);
      pane.style.setProperty("--tile", width + "px");
    }
    const queue = () => (queued ||= requestAnimationFrame(render)),
      move = () => {
        moved = Date.now();
        queue();
      };
    function load(time, back) {
      const item = { time, back, good: 0, bad: 0 };
      item.layer = L.tileLayer(
        host +
          "c/tile.py/1.0.0/ridge::USCOMP-N0Q-" +
          new Date(time).toISOString().replace(/\D/g, "").slice(0, 12) +
          "/{z}/{x}/{y}.png" +
          (failed.has(time) ? "?r=" + ++reloads : ""),
        {
          pane: "weather",
          bounds,
          maxZoom: closest,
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
      const { time, layer, back, good, bad } = next;
      if (!bad || (!shown && back && good)) {
        shown?.layer.remove();
        shown = next;
        layer.setOpacity(0.75);
      } else layer.remove();
      next = bad && !shown && !back ? load(time - step, true) : null;
      if (!next) {
        fails = bad ? fails + 1 : 0;
        due = Date.now() + (bad ? wait(fails) : step);
      }
      queue();
    }
    async function check() {
      due = Infinity;
      try {
        const response = await fetch(
            host + "data/gis/images/4326/USCOMP/n0q_0.json",
            {
              cache: "no-store",
              referrerPolicy: "no-referrer",
              signal: AbortSignal.timeout(8 * second),
            },
          ),
          time = frame(await read(response));
        if (!node.isConnected) return;
        if (!time) throw Error("No dated frame");
        due = Date.now() + step;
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
  Object.assign(window.geowatchWeather, { frame, label, wait });
})();
