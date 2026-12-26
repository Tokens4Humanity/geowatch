// The first render is a complete static document. In-app transitions keep Leaflet alive.
(() => {
  const page = document.getElementById("mapRoute");
  if (!page) return;
  const initial = JSON.parse(page.textContent);
  const guide = document.getElementById("mapGuide");
  document.getElementById("guideButton").onclick = () => guide.showModal();
  guide.onclick = (e) => {
    if (e.target === guide) guide.close();
  };
  let path = location.pathname,
    version = 0,
    index;
  addEventListener("popstate", () => {
    // Restore filters, pin, language preferences and the correct country's data sources.
    if (location.pathname !== path) location.reload();
  });
  const countryPath = (country) => (country === "US" ? "/usa" : "/br");
  function switchCountry(country) {
    const current = path.replace(/^\/(br|usa)(?=\/|$)/, "");
    const common = [
      "/grid",
      "/power-plants",
      ...Object.values(initial.topics.br).filter((path) =>
        Object.values(initial.topics.usa).includes(path),
      ),
    ];
    const next =
      common.find((s) => current === s || current.startsWith(s + "/")) || "";
    location.assign(countryPath(country) + next);
  }
  async function visit(country, section = "", profile, id) {
    const change = ++version;
    const base = countryPath(country);
    let next = base + section;
    if (profile) {
      try {
        index ??= fetch(base + "-profiles.json").then((res) => {
          if (!res.ok) throw Error();
          return res.json();
        });
        const pages = await index;
        next = pages[profile][id] || next;
      } catch {
        index = null;
      }
    }
    if (change !== version || next === path) return;
    try {
      const response = await fetch(next);
      if (!response.ok) throw Error();
      const doc = new DOMParser().parseFromString(
        await response.text(),
        "text/html",
      );
      if (change !== version) return;
      const article = doc.getElementById("guideContent");
      if (!article || !doc.getElementById("mapRoute")) throw Error();
      document.head
        .querySelectorAll("[data-page]")
        .forEach((node) => node.remove());
      document.head.append(...doc.head.querySelectorAll("[data-page]"));
      document.title = doc.title;
      document.getElementById("guideContent").replaceWith(article);
      history.pushState(null, "", next);
      path = next;
    } catch {
      // Keep the current map usable if the next document cannot be retrieved.
    }
  }
  window.geowatchRoutes = { initial, visit, switchCountry };
})();
