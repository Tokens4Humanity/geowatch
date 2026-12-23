import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { subscriptions } from "../cloudflare/subscriptions.mjs";

export function fixture() {
  const db = new DatabaseSync(":memory:"),
    sent = [],
    store = new Map();
  for (const path of readdirSync("cloudflare/migrations")
    .filter((p) => p.endsWith(".sql"))
    .sort())
    db.exec(readFileSync("cloudflare/migrations/" + path, "utf8"));
  const dbStatement = (st, args = []) => ({
    bind: (...values) => dbStatement(st, values),
    first: () => st.get(...args),
    all: () => ({ results: st.all(...args) }),
    run: () => ({ meta: st.run(...args) }),
  });
  const env = {
    EMAIL_ENABLED: "true",
    EMAIL_ROLLING: "true",
    ALERT_SECRET: crypto.randomUUID(),
    DB: { prepare: (q) => dbStatement(db.prepare(q)) },
    EMAIL: { send: async (m) => sent.push(m) },
    SNAPSHOTS: {
      get: (key) => (store.has(key) ? { json: () => store.get(key) } : null),
    },
  };
  const cities = JSON.parse(readFileSync("src/cities.json"));
  const request = async (url) => {
    if (url.includes("dns-query"))
      return Response.json({
        Status: 0,
        Answer: [{ type: 15, data: "10 mx.fixture.net." }],
      });
    if (url.endsWith("01310100"))
      return Response.json({
        cep: "01310100",
        state: "SP",
        city: "São Paulo",
        neighborhood: "Bela Vista",
        ibge: { city: "3550308" },
        location: { coordinates: { latitude: -23.561, longitude: -46.656 } },
      });
    if (url.endsWith("10001"))
      return Response.json({
        "post code": "10001",
        "country abbreviation": "US",
        places: [
          {
            "place name": "New York City",
            "state abbreviation": "NY",
            latitude: 40.748,
            longitude: -73.997,
          },
        ],
      });
    return new Response(null, { status: 404 });
  };
  const call = async (op, body, origin = "https://geowatch.local") => {
    const r = await subscriptions(
      new Request("https://geowatch.local/api/signup/" + op, {
        method: "POST",
        headers: { origin, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      env,
      cities,
      request,
    );
    return r.json();
  };
  return { db, env, sent, store, cities, request, call };
}
