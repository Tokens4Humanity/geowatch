// Read public endpoints without Cloudflare credentials. Allow time for edge propagation.
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const root = "https://geowatch.cc";
const index = await readFile("dist/public/index.html", "utf8");
const paths = new Set([
  "/", "/robots.txt", "/sitemap.xml", "/llms.txt", "/llm.txt",
  "/risk.js", "/inmet.js", "/waves.js", "/smoke.js", "/regional-br--1_-11.json",
  "/heat.js", "/heat.css", "/heat-br.json", "/heat-deaths-br.json", "/br/heat", "/heat",
  "/br/river-levels", "/usa/power-plants/palisades-1715", "/usa/power-plants/wind",
  "/api/country",
]);
for (const [, path] of index.matchAll(/(?:src|href)="(\/[^"]+)"/g)) {
  if (!path.startsWith("//")) paths.add(path);
}

async function check(path) {
  const url = new URL(path, root);
  if (url.origin !== root) throw Error("Unexpected check origin");
  url.searchParams.set("release", process.env.GITHUB_SHA || "local");
  const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15000) });
  if (response.status !== 200) throw Error(path + " returned HTTP " + response.status);
  if (path === "/api/country") {
    if (!["US", "BR"].includes((await response.json()).country)) throw Error("Country API failed");
  } else {
    const file = path === "/" ? "/index.html" : url.pathname + (url.pathname.includes(".") ? "" : ".html");
    const expected = await readFile("dist/public" + file);
    if (!expected.equals(Buffer.from(await response.arrayBuffer()))) throw Error(path + " differs from the release");
  }
  console.log("Verified", path);
}

for (const path of paths) {
  for (let attempt = 1; ; attempt++) {
    try {
      await check(path);
      break;
    } catch (error) {
      if (attempt === 5) throw error;
      await delay(3000 * attempt);
    }
  }
}
