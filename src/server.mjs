let cities;
const cache = new Map(),
  pending = new Map(),
  failed = new Map();
export default {
  async fetch(request) {
    const url = new URL(request.url),
      path = [
        "/geowatch-v8.js",
        "/geowatch-v9.js",
        "/geowatch-v10.js",
        "/geowatch-v11.js",
        "/geowatch-v12.js",
        "/geowatch-v13.js",
        "/geowatch-v14.js",
        "/geowatch-v15.js",
        "/geowatch-v16.js",
        "/geowatch-v17.js",
        "/geowatch-v18.js",
        "/geowatch-v19.js",
        "/geowatch-v20.js",
        "/geowatch-v21.js",
        "/geowatch-v22.js",
        "/geowatch-v23.js",
        "/geowatch-v24.js",
        "/geowatch-v25.js",
        "/geowatch-v26.js",
        "/geowatch-v27.js",
        "/geowatch-v28.js",
        "/geowatch-v29.js",
        "/geowatch-v30.js",
        "/geowatch-v31.js",
        "/geowatch-v32.js",
        "/geowatch-v33.js",
        "/geowatch-v34.js",
        "/geowatch-v35.js",
        "/geowatch-v36.js",
        "/geowatch-v37.js",
        "/geowatch-v38.js",
        "/geowatch-v39.js",
        "/geowatch-v40.js",
      ].includes(url.pathname)
        ? "/app.js"
        : url.pathname;
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response(null, { status: 405 });
    if (path === "/api/country") {
      const code = request.cf?.country || request.headers.get("cf-ipcountry");
      return Response.json(
        { country: code === "US" ? "US" : "BR" },
        { headers: { "cache-control": "private, no-store" } },
      );
    }
    if (assets[path]) {
      const [mime, body] = assets[path];
      return new Response(
        mime.startsWith("font") || mime === "image/webp"
          ? Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
          : body,
        {
          headers: {
            "content-type":
              mime +
              (mime.startsWith("font") || mime === "image/webp"
                ? ""
                : "; charset=UTF-8"),
            "cache-control":
              path === "/"
                ? "no-store"
                : /\.webp$|^\/(municipal|reaches|channels|uscounties|uszones|us-dme|risk-sp|risk-ibge)\.json$/.test(
                      path,
                    )
                  ? "private, max-age=86400"
                  : "no-cache",
            "x-content-type-options": "nosniff",
            "referrer-policy": "strict-origin-when-cross-origin",
          },
        },
      );
    }
    if (path === "/api/plants-br" || path === "/api/plants-us" || path === "/api/turbines-us" || path === "/api/dams-br")
      return plantSnapshot(path.slice(5));
    let key = path.split("/").pop();
    if (
      path != "/api/" + key ||
      (!Object.hasOwn(origins, key) &&
        !Object.hasOwn(usOrigins, key) &&
        key !== "report")
    )
      return new Response("Not found", { status: 404 });
    const q = key === "report" ? url.searchParams.get("q") : "",
      id = q || key;
    if (key === "report" && !backup.river.rows.some((r) => r.q === q))
      return new Response(null, { status: 400 });
    if (key === "rain") return Response.json({ off: true, rows: [] });
    let item = cache.get(id);
    if (
      !item ||
      Date.now() - item.at >
        (key === "usalert" ? 60000 : key === "alert" ? 90000 : 300000)
    ) {
      const held =
        Date.now() - failed.get(id) < 60000 &&
        !(key.includes("river") && url.searchParams.get("recheck") === "1");
      try {
        if (held) throw Error("Recent failure");
        let read = pending.get(id);
        if (!read) {
          if (!key.startsWith("us"))
            cities ??= JSON.parse(assets["/cities.json"][1]);
          read = collect(key, cities, q)
            .then((next) => (key === "alert" ? keepAlerts(item?.rows || [], next) : next))
            .finally(() => pending.delete(id));
          pending.set(id, read);
        }
        item = await read;
        failed.delete(id);
        if (cache.size >= 65) cache.delete(cache.keys().next().value);
        cache.set(id, item);
      } catch {
        if (!held) failed.set(id, Date.now());
        if (key.startsWith("usriver") && item && Date.now() - item.at < 3600000)
          return Response.json(
            { ...item, backup: true },
            { headers: { "cache-control": "private, no-store" } },
          );
        if (
          key.startsWith("us") ||
          key === "alert" ||
          !(item || backup[id]?.at)
        )
          return Response.json({ error: "Unavailable" }, { status: 503 });
        item = { ...(item || backup[id]), backup: true };
      }
    }
    if (key === "alert" && url.searchParams.get("format") === "delta") {
      if (!item.delta)
        item.delta = compactAlerts(item.rows.map((row) => ({ ...row })));
      item = { at: item.at, partial: item.partial, rows: item.delta };
    } else if (key === "alert")
      item = { at: item.at, partial: item.partial, rows: item.rows };
    return Response.json(item, {
      headers: { "cache-control": "private, max-age=45" },
    });
  },
};
