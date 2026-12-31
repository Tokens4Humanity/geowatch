import { subscriptions, prune, followUp } from "./subscriptions.mjs";
import { notifyPage, topicFor } from "./notify.mjs";
import {
  collect,
  scopePower,
  plantSnapshot,
  origins,
  usOrigins,
  compactAlerts,
  validGauge,
  cityIndex,
  heatFeed,
} from "../worker/cloud.mjs";
import { schedule, pollOne, snapshot, history } from "./poll.mjs";
const known = (id) =>
  Object.hasOwn(origins, id) || Object.hasOwn(usOrigins, id);
const unavailable = () =>
  Response.json(
    { error: "Unavailable" },
    { status: 503, headers: { "cache-control": "no-store" } },
  );
// Cloudflare can rewrite the browser TTL of a public cache hit to four
// hours. Keep the shared edge object separate from the live browser response.
export function browserFeed(response) {
  const result = new Response(response.body, response);
  result.headers.set("cache-control", "private, no-store");
  return result;
}
const cities = () => cityIndex;
// Reports are drill-downs. Only a fixed, known SGB station can trigger a read.
async function report(env, q) {
  if (!validGauge(q)) return new Response(null, { status: 400 });
  const key = "stations/" + encodeURIComponent(q) + ".json";
  const obj = await env.SNAPSHOTS.get(key);
  if (obj && Date.now() - obj.uploaded.getTime() < 300000)
    return new Response(obj.body, {
      headers: {
        "content-type": "application/json",
        "cache-control": "private,max-age=60",
      },
    });
  const record = await collect("report", null, q);
  await env.SNAPSHOTS.put(key, JSON.stringify(record));
  return Response.json(record, {
    headers: { "cache-control": "private,max-age=60" },
  });
}
const rainStore = (env) => ({
  auth: env.PED_EMAIL &&
    env.PED_PASSWORD && { email: env.PED_EMAIL, password: env.PED_PASSWORD },
  get: async () => (await env.SNAPSHOTS.get("state/cemaden.json"))?.text(),
  put: async (text) => {
    await env.SNAPSHOTS.put("state/cemaden.json", text);
  },
});
export default {
  async scheduled(controller, env) {
    await schedule(env);
    await followUp(env);
    if (Math.floor(controller.scheduledTime / 60000) % 10 === 0)
      await prune(env.DB);
  },
  async queue(batch, env) {
    const process = async (id) => {
      if (!known(id)) throw Error("Unknown source");
      if (id === "rain") return collect(id, null, rainStore(env));
      if (id === "heat") return heatFeed();
      return collect(
        id,
        ["rj", "ce", "sp", "cpfl", "copel"].includes(id) ? cities() : null,
      );
    };
    await Promise.all(
      batch.messages.map(async (msg) => {
        try {
          // Accept old single-job messages during a rolling release.
          // A forecast can take one minute and a rain run four. Neither may hold back the alerts it shares a message with.
          const slow = ["heat", "rain"];
          for (const job of [msg.body]
            .flat()
            .sort((a, b) => slow.indexOf(a.id) - slow.indexOf(b.id))) {
            if (job.kind === "notify") {
              await notifyPage(env, job, async (q) => {
                try {
                  return (await (await report(env, q)).json()).rows;
                } catch {
                  return null;
                }
              });
              continue;
            }
            const result = await pollOne(env, job, process);
            if (known(job.id)) {
              const entry = { event: "poll", source: job.id, result };
              if (result === "failed") console.warn(entry);
              else console.log(entry);
            }
            if (
              result === "published" &&
              env.EMAIL_ENABLED === "true" &&
              topicFor(job.id)
            ) {
              await env.POLL.send({
                kind: "notify",
                id: job.id,
                token: job.token,
              });
            }
          }
          msg.ack();
        } catch {
          console.warn({ event: "queue_retry" });
          msg.retry({ delaySeconds: 30 });
        }
      }),
    );
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    if (url.pathname.startsWith("/api/signup/"))
      return subscriptions(request, env, cities());
    if (request.method !== "GET") return new Response(null, { status: 405 });
    const id = url.pathname.slice(5);
    // A fork with no PED account needs neither D1 nor cached rain data here.
    if (id === "rain" && (!env.PED_EMAIL || !env.PED_PASSWORD))
      return Response.json({ off: true, rows: [] });
    if (id === "country")
      return Response.json(
        { country: request.cf?.country === "US" ? "US" : "BR" },
        { headers: { "cache-control": "private,no-store" } },
      );
    try {
      if (id === "plants-br" || id === "plants-us" || id === "turbines-us" || id === "dams-br")
        return await plantSnapshot(id);
      if (id === "report") return await report(env, url.searchParams.get("q"));
      if (id === "history" || id === "ushistory") {
        url.search = "";
        const cacheKey = new Request(url.toString());
        const hit = await caches.default.match(cacheKey);
        if (hit) return browserFeed(hit);
        const response = Response.json(await history(env, id === "ushistory"), {
          headers: {
            "cache-control": "public, max-age=300",
            "x-content-type-options": "nosniff",
          },
        });
        ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
        return browserFeed(response);
      }
      if (!known(id)) return new Response(null, { status: 404 });
      const delta =
        id === "alert" && url.searchParams.get("format") === "delta";
      const river = ["river", "usriver", "usrivermore"].includes(id);
      const recheck = river && url.searchParams.get("recheck") === "1";
      url.search = river ? "?snapshot=river-v2" : delta ? "?format=delta" : "";
      const cacheKey = new Request(url.toString());
      const hit = !recheck && (await caches.default.match(cacheKey));
      if (hit) return browserFeed(hit);
      const item = await snapshot(env, id);
      if (!item) {
        console.warn({ event: "feed_unavailable", source: id });
        return unavailable();
      }
      if (id === "usquake")
        item.rows = item.rows.filter((row) => row.t > Date.now() - 86400000);
      if (delta) item.rows = compactAlerts(item.rows);
      // Snapshots may predate the rural breakdown during a rolling release.
      if (id === "cpfl" || id === "copel") item.rows.forEach(scopePower);
      const response = Response.json(item, {
        headers: {
          "cache-control": "public, max-age=30",
          "x-content-type-options": "nosniff",
        },
      });
      ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
      return browserFeed(response);
    } catch {
      console.warn({ event: "feed_error", source: known(id) ? id : "detail" });
      if (id === "rain") {
        const row = async () =>
          env.DB.prepare("SELECT enabled FROM sources WHERE id=?")
            .bind(id)
            .first();
        if ((await row().catch(() => null))?.enabled === 0)
          return Response.json({ off: true, rows: [] });
      }
      return unavailable();
    }
  },
};
