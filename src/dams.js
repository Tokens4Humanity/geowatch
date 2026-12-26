(() => {
  const minute = 60000,
    old = 30 * 1440 * minute,
    file = "/dams-br.json",
    site = "https://www.gov.br/anm/pt-br/assuntos/barragens";
  const levels = {
    emergency3: {
      mark: "3",
      pt: "Emergência nível 3",
      en: "Emergency level 3",
      color: "#b91c1c",
      ink: "#ffffff",
    },
    emergency2: {
      mark: "2",
      pt: "Emergência nível 2",
      en: "Emergency level 2",
      color: "#f97316",
      ink: "#111827",
    },
    emergency1: {
      mark: "1",
      pt: "Emergência nível 1",
      en: "Emergency level 1",
      color: "#facc15",
      ink: "#111827",
    },
    alert: {
      mark: "A",
      pt: "Nível de alerta",
      en: "Alert level",
      color: "#ffffff",
      ink: "#111827",
    },
  };
  const grades = {
    Alta: ["alto", "high"],
    Média: ["médio", "medium"],
    Baixa: ["baixo", "low"],
  };
  const words = {
    "Etapa única": "Built in a single stage",
    "Alteamento a montante": "Raised upstream",
    "Alteamento a jusante": "Raised downstream",
    "Alteamento por linha de centro": "Raised along the center line",
    Ativa: "Active",
    Inativa: "Inactive",
    "Em Descaracterização": "Being decommissioned",
    "Barragem em situação de emergência conforme informação do empreendedor (sem regra de enquadramento)":
      "Emergency reported by the operator (no classification rule)",
    "Declaração de Condição de Estabilidade não atesta a estabilidade da Barragem":
      "The stability declaration does not attest that the dam is stable",
    "Estado de Conservação - Potencial de comprometimento da estrutura":
      "State of conservation could compromise the structure",
    "Não entrega no prazo da Declaração de Condição de Estabilidade (DCE), e não entrega de Exigência de Fiscalização":
      "Stability declaration not delivered on time and inspection requirement not met",
  };
  const caution = (t) =>
    t(
      "Nível declarado à ANM, não ordem de evacuação. Fora da lista não quer dizer segura. Em emergência, siga as sirenes e a Defesa Civil (199).",
      "Level declared to the mining agency (ANM), not an evacuation order. A dam not listed is not necessarily safe. In an emergency, follow the sirens and civil defense (199).",
    );
  const wait = (n) => Math.min(2 ** (n - 1), 15) * minute;
  const parse = (body) => {
    const time = Date.parse(body?.at + "T12:00:00Z"),
      ids = new Set();
    if (!time || !Array.isArray(body.rows) || !body.rows.length)
      throw Error("No dams in file");
    for (const row of body.rows) {
      if (
        !levels[row.level] ||
        !row.name ||
        ids.has(row.id) ||
        !Number.isFinite(row.lat) ||
        !Number.isFinite(row.lng)
      )
        throw Error("Unreadable dam");
      ids.add(row.id);
    }
    return { time, rows: body.rows };
  };
  const day = (time, t) =>
    new Date(time).toLocaleDateString(t("pt-BR", "en-US"), {
      timeZone: "UTC",
      day: "numeric",
      month: t("2-digit", "short"),
      year: "numeric",
    });
  const label = ({ now, time, rows, failed }, t) =>
    !time
      ? failed
        ? t("indisponível", "unavailable")
        : t("carregando…", "loading…")
      : rows.length +
        (rows.length === 1 ? t(" barragem", " dam") : t(" barragens", " dams")) +
        t(" · cópia de ", " · copy from ") +
        day(time, t) +
        (now - time > old
          ? t(" · pode estar desatualizada", " · may be out of date")
          : "");
  const describe = (row, t) => {
    const grade = (value) =>
        grades[value]
          ? t(...grades[value])
          : value || t("não informado", "not stated"),
      reason = (row.reason || "")
        .split("; ")
        .filter(Boolean)
        .map((part) => t(part, words[part] || part));
    return [
      t(levels[row.level].pt, levels[row.level].en),
      [row.city, row.state].filter(Boolean).join(", "),
      t("Risco: ", "Risk category: ") +
        grade(row.risk) +
        t(" · dano potencial: ", " · potential damage: ") +
        grade(row.damage),
      [row.situation, row.method]
        .filter((part) => part && part !== "Desconhecido")
        .map((part) => t(part, words[part] || part))
        .join(" · "),
      reason.length &&
        t("Motivo: ", "Reason: ") + reason.join("; "),
    ].filter(Boolean);
  };
  window.geowatchDams = (map, { t, esc, dialog, close }) => {
    const stop = new AbortController(),
      pane = map.getPane("dams") || map.createPane("dams"),
      group = L.layerGroup().addTo(map),
      node = document.createElement("div"),
      marks = new Map();
    let data = { rows: [], time: 0 },
      fails = 0,
      picked = null,
      timer;
    pane.style.zIndex = 610;
    node.id = "dams";
    node.innerHTML =
      '<strong></strong><strong role="status"></strong><small></small><small aria-live="polite"></small><button type="button"></button><small></small><a href="' +
      site +
      '" target="_blank" rel="noopener"><u></u></a>';
    document.querySelector("#mapTools").before(node);
    const badge = ({ mark, color, ink }) =>
      '<i style="--level:' + color + ";color:" + ink + '"><b>' + mark + "</b></i>";
    const order = Object.keys(levels),
      height = (row) => (order.length - order.indexOf(row.level)) * 10000;
    function select(row) {
      picked = row;
      for (const other of data.rows) {
        const mark = marks.get(other.id);
        mark.setZIndexOffset(other === row ? 90000 : height(other));
        mark.getElement()?.classList.toggle("picked", other === row);
      }
      render();
    }
    function draw() {
      group.clearLayers();
      marks.clear();
      for (const row of data.rows) {
        const mark = L.marker([row.lat, row.lng], {
          pane: "dams",
          keyboard: false,
          zIndexOffset: height(row),
          riseOnHover: true,
          riseOffset: 100000,
          icon: L.divIcon({
            className: "dam",
            html: badge(levels[row.level]),
            iconSize: [30, 30],
          }),
        })
          .bindTooltip(() => esc(row.name + " · " + describe(row, t)[0]), {
            direction: "top",
            offset: [0, -10],
          })
          .on("click", () => select(row))
          .addTo(group);
        marks.set(row.id, mark);
      }
    }
    function render() {
      if (!node.isConnected) return;
      const [title, state, legend, facts, more, note] = node.children,
        write = (line, text) => {
          if (line.textContent !== text) line.textContent = text;
        };
      write(
        title,
        t("Barragens de mineração em alerta", "Mining dams on alert"),
      );
      write(
        state,
        label({ now: Date.now(), failed: fails > 0, ...data }, t),
      );
      const badges = (names) =>
          Object.entries(levels)
            .filter(
              ([level]) =>
                names.test(level) && data.rows.some((row) => row.level === level),
            )
            .map(([, level]) => badge(level))
            .join(""),
        keys = [
          [badges(/^emergency/), t("Emergência", "Emergency")],
          [badges(/^alert/), t("Alerta", "Alert")],
        ]
          .filter(([marks]) => marks)
          .map(([marks, name]) => "<span>" + marks + name + "</span>")
          .join("");
      if (legend.keys !== keys) legend.innerHTML = legend.keys = keys;
      write(
        facts,
        picked
          ? [picked.name, ...describe(picked, t)].join("\n")
          : data.time
            ? t(
                "Toque em uma barragem para ver os dados.",
                "Select a dam to see its details.",
              )
            : "",
      );
      node.classList.toggle("chosen", !!picked);
      more.hidden = !data.time;
      write(more, t("Ver lista", "View list"));
      write(note, caution(t));
      write(node.querySelector("u"), t("Fonte: ANM", "Source: ANM"));
    }
    async function load() {
      try {
        const response = await fetch(file, {
          signal: AbortSignal.any([stop.signal, AbortSignal.timeout(20000)]),
        });
        if (!response.ok) throw Error("HTTP " + response.status);
        data = parse(await response.json());
        fails = 0;
        draw();
      } catch {
        if (stop.signal.aborted) return;
        timer = setTimeout(load, wait(++fails));
      }
      if (!stop.signal.aborted) render();
    }
    function list() {
      dialog(
        t("Barragens de mineração em alerta", "Mining dams on alert"),
        "<p>" +
          esc(label({ now: Date.now(), ...data }, t)) +
          '</p><div id="damList">' +
          Object.entries(levels)
            .map(([key, level]) => {
              const rows = data.rows.filter((row) => row.level === key);
              return rows.length
                ? "<h3>" +
                    badge(level) +
                    t(level.pt, level.en) +
                    " (" +
                    rows.length +
                    ")</h3>" +
                    rows
                      .map(
                        (row) =>
                          '<button type="button" data-dam="' +
                          esc(row.id) +
                          '"><strong>' +
                          esc(row.name) +
                          "</strong><small>" +
                          esc(row.city + ", " + row.state) +
                          "</small></button>",
                      )
                      .join("")
                : "";
            })
            .join("") +
          "</div>",
      );
      document.querySelector("#damList").onclick = ({ target }) => {
        const id = target.closest("button")?.dataset.dam,
          row = data.rows.find((r) => String(r.id) === id);
        if (!row) return;
        close();
        map.setView([row.lat, row.lng], Math.max(map.getZoom(), 13), {
          animate: false,
        });
        select(row);
        const box = marks.get(row.id).getElement().getBoundingClientRect(),
          cover = node.getBoundingClientRect(),
          hidden = cover.right + 16 - box.left;
        if (hidden > 0 && box.top < cover.bottom + 16)
          map.panBy([-hidden, 0], { animate: false });
      };
    }
    node.children[4].onclick = list;
    render();
    load();
    return {
      render,
      remove() {
        stop.abort();
        clearTimeout(timer);
        group.remove();
        node.remove();
      },
    };
  };
  Object.assign(window.geowatchDams, {
    caution,
    describe,
    grades,
    label,
    levels,
    parse,
    wait,
    words,
  });
})();
