(() => {
  const minute = 60000,
    hour = 60 * minute,
    day = 24 * hour,
    patience = minute / 2,
    refresh = 45 * minute,
    back = 6,
    closest = 7.5,
    size = 512,
    area = [
      [-60, -110],
      [30, -15],
    ],
    satellites = ["NOAA21", "NOAA20"],
    host = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/",
    site = "https://nasa-gibs.github.io/gibs-api-docs/";
  let reloads = 0;
  const newest = (now) => Math.floor((now - 22 * hour) / day) * day;
  const wait = (n) => Math.min(2 ** (n - 1), 15) * minute;
  const tiles = (satellite, time) =>
    host +
    "VIIRS_" +
    satellite +
    "_AOD_Deep_Blue_Land_Ocean/default/" +
    new Date(time).toISOString().slice(0, 10) +
    "/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png";
  const date = (time, t) =>
    new Date(time).toLocaleDateString(t("pt-BR", "en-US"), {
      timeZone: "UTC",
      day: "numeric",
      month: t("2-digit", "short"),
      year: "numeric",
    });
  const label = ({ near, inside, loading, failed, drawn, share }, t) => {
    if (!inside) return t("não exibida nesta área", "not shown here");
    if (near) return t("afaste o mapa para ver", "zoom out to see it");
    if (loading) return t("carregando…", "loading…");
    if (failed && !drawn) return t("indisponível", "unavailable");
    const part = Math.round(share * 100);
    return (
      (!share
        ? t("sem dado nesta vista", "no data in this view")
        : t("com dado em ", "data in ") +
          (part < 1 ? t("menos de 1", "less than 1") : part) +
          t("% desta vista", "% of this view")) +
      (failed ? t(" · incompleto", " · incomplete") : "")
    );
  };
  const caution = (t) =>
    t(
      "Fumaça, poeira e poluição em toda a coluna de ar. Não mede o ar que se respira. Sem cor quer dizer sem dado, em geral por nuvem, e não ar limpo. Não gera alertas.",
      "Smoke, dust and pollution through the whole column of air. It does not measure the air you breathe. No color means no data, usually because of cloud, and not clean air. Never triggers alerts.",
    );
  window.geowatchSmoke = (map, { t }) => {
    const node = document.createElement("div"),
      pane = map.getPane("smoke") || map.createPane("smoke"),
      bounds = L.latLngBounds(area);
    let time = newest(Date.now()),
      shown = null,
      next = null,
      fails = 0,
      due = Infinity,
      share = 0,
      moving = false,
      queued = 0;
    node.id = "smoke";
    node.innerHTML =
      '<strong></strong><div><button type="button">‹</button><span aria-live="polite"></span><button type="button">›</button></div><small role="status"></small><div class="smoke-scale"><i></i><span></span><span></span></div><small></small><a href="' +
      site +
      '" target="_blank" rel="noopener"><u>NASA GIBS · VIIRS Deep Blue</u></a>';
    document.querySelector("#mapTools").before(node);
    const [title, bar, state, scale, note] = node.children,
      [before, dated, after] = bar.children;
    const images = (picture) =>
        (picture?.layers || []).flatMap((layer) => [
          ...(layer.getContainer()?.querySelectorAll("img") || []),
        ]),
      seen = (image) => {
        const at = image.getBoundingClientRect(),
          box = map.getContainer().getBoundingClientRect();
        return (
          at.right > box.left &&
          at.left < box.right &&
          at.bottom > box.top &&
          at.top < box.bottom
        );
      },
      missing = (picture) =>
        images(picture).filter((image) => !image.naturalWidth && seen(image))
          .length,
      waiting = (picture) =>
        !!picture &&
        Date.now() - picture.heard < patience &&
        picture.layers.some((layer) => layer.isLoading()),
      failed = (picture) =>
        !!picture &&
        !waiting(picture) &&
        (missing(picture) > 0 ||
          (!images(picture).length &&
            picture.layers.some((layer) => layer.isLoading())));
    function frame() {
      const [a, b] = [
        [area[1][0], area[0][1]],
        [area[0][0], area[1][1]],
      ];
      const [p, q] = [a, b].map((at) => map.latLngToLayerPoint(at));
      pane.style.clipPath = `polygon(${p.x}px ${p.y}px, ${q.x}px ${p.y}px, ${q.x}px ${q.y}px, ${p.x}px ${q.y}px)`;
      return [a, b].map((at) => map.latLngToContainerPoint(at));
    }
    function measure([from, to]) {
      const box = map.getContainer().getBoundingClientRect(),
        width = Math.max(1, Math.round(box.width / 8)),
        height = Math.max(1, Math.round(box.height / 8)),
        canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingEnabled = false;
      ctx.beginPath();
      ctx.rect(from.x / 8, from.y / 8, (to.x - from.x) / 8, (to.y - from.y) / 8);
      ctx.clip();
      for (const image of images(shown)) {
        if (!image.complete || !image.naturalWidth) continue;
        const at = image.getBoundingClientRect();
        ctx.drawImage(
          image,
          (at.left - box.left) / 8,
          (at.top - box.top) / 8,
          at.width / 8,
          at.height / 8,
        );
      }
      const { data } = ctx.getImageData(0, 0, width, height);
      let found = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]) found++;
      return found / (width * height);
    }
    function render() {
      queued = 0;
      if (!node.isConnected) return;
      const near = map.getZoom() >= closest,
        inside = map.getBounds().intersects(bounds),
        loading = waiting(shown),
        corners = frame(),
        write = (line, text) => {
          if (line.textContent !== text) line.textContent = text;
        };
      if (!near && inside && !loading && !moving) share = measure(corners);
      write(title, t("Fumaça e partículas", "Smoke and particles"));
      write(dated, date(time, t));
      const bad = failed(shown);
      state.ariaLive = bad || !share ? "polite" : "off";
      write(
        state,
        label(
          {
            near,
            inside,
            loading,
            failed: bad,
            drawn: images(shown).some((image) => image.naturalWidth),
            share,
          },
          t,
        ),
      );
      write(scale.children[1], t("pouca", "little"));
      write(scale.children[2], t("muita", "a lot"));
      write(note, caution(t));
      before.ariaLabel = t("Dia anterior", "Previous day");
      after.ariaLabel = t("Dia seguinte", "Next day");
      const last = newest(Date.now());
      before.ariaDisabled = String(time <= last - back * day);
      after.ariaDisabled = String(time >= last);
      const zoom = map.getZoom();
      pane.style.setProperty(
        "--tile",
        size + 2 ** (Math.round(zoom) - zoom) + "px",
      );
    }
    const queue = () => (queued ||= requestAnimationFrame(render)),
      move = () => {
        moving = true;
        queue();
      },
      rest = () => {
        moving = false;
        queue();
      };
    function clear(picture) {
      for (const layer of picture?.layers || []) layer.remove();
    }
    function open() {
      const picture = { heard: Date.now(), started: Date.now(), layers: [] };
      picture.layers = satellites.map((satellite) =>
        L.tileLayer(tiles(satellite, time) + "?r=" + ++reloads, {
          pane: "smoke",
          bounds,
          maxZoom: closest,
          tileSize: size,
          zoomOffset: -1,
          opacity: shown ? 0 : 1,
          updateWhenIdle: true,
          crossOrigin: "anonymous",
          referrerPolicy: "no-referrer",
        })
          .on("tileloadstart tileload tileerror", () => {
            picture.heard = Date.now();
          })
          .on("loading load tileerror", queue),
      );
      if (shown) next = picture;
      else shown = picture;
      for (const layer of picture.layers) layer.addTo(map);
      queue();
    }
    function settle() {
      if (next && !waiting(next)) {
        const old = shown;
        if (failed(next) && missing(next) >= missing(shown)) {
          clear(next);
          next = null;
          due = Date.now() + wait(++fails);
          return queue();
        }
        shown = next;
        for (const layer of shown.layers) layer.setOpacity(1);
        clear(old);
        next = null;
        due = Infinity;
        queue();
      }
      if (next || waiting(shown)) return;
      if (failed(shown)) {
        if (!fails || due === Infinity) due = Date.now() + wait(++fails);
      } else if (due === Infinity) {
        fails = 0;
        if (shown.started < time + 30 * hour) due = shown.started + refresh;
      }
    }
    function go(target) {
      const last = newest(Date.now()),
        chosen = Math.min(last, Math.max(last - back * day, target));
      if (chosen === time) return;
      time = chosen;
      clear(next);
      clear(shown);
      shown = next = null;
      share = 0;
      fails = 0;
      due = Infinity;
      open();
    }
    let known = time;
    function tick() {
      if (document.hidden) return;
      const last = newest(Date.now());
      go(time === known ? last : time);
      known = last;
      settle();
      if (!next && Date.now() >= due && map.getZoom() < closest) {
        due = Infinity;
        open();
      }
      queue();
    }
    before.onclick = () => go(time - day);
    after.onclick = () => go(time + day);
    const timer = setInterval(tick, 5000);
    map.on("move", move).on("moveend", rest);
    document.addEventListener("visibilitychange", tick);
    open();
    render();
    return {
      render,
      remove() {
        clearInterval(timer);
        cancelAnimationFrame(queued);
        map.off("move", move).off("moveend", rest);
        document.removeEventListener("visibilitychange", tick);
        clear(next);
        clear(shown);
        shown = next = null;
        node.remove();
      },
    };
  };
  Object.assign(window.geowatchSmoke, {
    caution,
    label,
    newest,
    satellites,
    tiles,
    wait,
  });
})();
