import { subscriptions, prune, followUp } from "./subscriptions.mjs";
import { notifyPage, topicFor } from "./notify.mjs";
import {
  collect,
  plantSnapshot,
  origins,
  usOrigins,
  compactAlerts,
  validGauge,
  cityIndex,
} from "../worker/cloud.mjs";
import { schedule, pollOne, snapshot } from "./poll.mjs";
const known = (id) =>
  Object.hasOwn(origins, id) || Object.hasOwn(usOrigins, id);
const unavailable = () =>
  Response.json(
    { error: "Unavailable" },
    { status: 503, headers: { "cache-control": "no-store" } },
  );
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
      return collect(
        id,
        ["rj", "ce", "sp", "cpfl", "copel"].includes(id) ? cities() : null,
      );
    };
    await Promise.all(
      batch.messages.map(async (msg) => {
        try {
          // Accept old single-job messages during a rolling release.
          for (const job of [msg.body].flat()) {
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
    if (id === "country")
      return Response.json(
        { country: request.cf?.country === "US" ? "US" : "BR" },
        { headers: { "cache-control": "private,no-store" } },
      );
    try {
      if (id === "plants-br" || id === "plants-us")
        return await plantSnapshot(id);
      if (id === "report") return await report(env, url.searchParams.get("q"));
      if (!known(id)) return new Response(null, { status: 404 });
      const delta =
        id === "alert" && url.searchParams.get("format") === "delta";
      url.search = delta ? "?format=delta" : "";
      const cacheKey = new Request(url.toString());
      const hit = await caches.default.match(cacheKey);
      if (hit) return hit;
      const item = await snapshot(env, id);
      if (!item) return unavailable();
      if (delta) item.rows = compactAlerts(item.rows);
      const response = Response.json(item, {
        headers: {
          "cache-control": "public, max-age=30",
          "x-content-type-options": "nosniff",
        },
      });
      ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
      return response;
    } catch {
      return unavailable();
    }
  },
};
