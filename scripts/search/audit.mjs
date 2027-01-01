// Check the actual release files. No credentials, network or browser required.
import assert from "node:assert/strict";
import fs from "node:fs";
import { countries, voltages } from "./topics.mjs";

const origin = "https://geowatch.cc";
const root = "dist/public/";
const read = (name) => fs.readFileSync(root + name, "utf8");
const urls = read("sitemap.xml");
assert.ok(
  Buffer.byteLength(urls) < 50 * 1024 * 1024 &&
    urls.includes(
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ),
);
const paths = [...urls.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => {
  const { pathname } = new URL(url);
  assert.equal(url, origin + pathname);
  assert.match(pathname, /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/);
  assert.doesNotMatch(
    pathname,
    /^\/(?:api|signup|confirm|stop|unsubscribe)(?:\/|$)/,
  );
  return pathname;
});
const all = new Set(paths);
assert.equal(paths.length, all.size, "Duplicate sitemap URLs");
assert.ok(
  paths.length <= 50000,
  "Split sitemaps before exceeding Google's limit",
);
const htmlFiles = fs
  .readdirSync(root, { recursive: true })
  .filter((p) => p.endsWith(".html"))
  .map((p) =>
    p === "index.html" ? "/" : "/" + p.slice(0, -5).replaceAll("\\", "/"),
  );
assert.deepEqual(
  new Set(htmlFiles),
  all,
  "Every HTML page needs a canonical sitemap entry",
);
assert.ok(read("robots.txt").includes("Sitemap: " + origin + "/sitemap.xml"));
assert.doesNotMatch(read("robots.txt"), /^Disallow:\s*\/\s*$/im);
assert.equal(read("llms.txt"), read("llm.txt"));
assert.ok(read("llms.txt").includes(origin + "/sitemap.xml"));
assert.doesNotMatch(read("llms.txt") + read("robots.txt"), /(?:geo|geowatch)\.tokens4humanity\.com/i);
assert.ok(read("llms.txt").includes("geowatch-seo/SKILL.md"));
const titles = new Set(),
  descriptions = new Set(),
  graph = new Map();
const profiles = Object.fromEntries(
  ["br", "usa"].map((k) => [k, JSON.parse(read(k + "-profiles.json"))]),
);
for (const path of paths) {
  const html = read(path === "/" ? "index.html" : path.slice(1) + ".html");
  function one(pattern) {
    const matches = Array.from(html.matchAll(pattern));
    assert.equal(matches.length, 1, `${path} needs exactly one ${pattern}`);
    assert.ok(matches[0][1]?.trim(), path);
    return matches[0][1];
  }
  const title = one(/<title>(.*?)<\/title>/g);
  const desc = one(/<meta [^>]*name="description" content="([^"]*)"/g);
  const route = JSON.parse(one(/id="mapRoute">([^<]+)<\/script>/g));
  const schema = JSON.parse(
    one(/type="application\/ld\+json">([^<]+)<\/script>/g),
  );
  const url = origin + path;
  assert.equal(one(/rel="canonical" href="([^"]+)"/g), url);
  assert.equal(one(/property="og:url" content="([^"]+)"/g), url);
  assert.equal(one(/property="og:title" content="([^"]+)"/g), title);
  assert.equal(one(/property="og:description" content="([^"]+)"/g), desc);
  const image = new URL(one(/property="og:image" content="([^"]+)"/g));
  assert.ok(
    image.origin === origin && fs.existsSync(root + image.pathname.slice(1)),
    path + " missing image",
  );
  assert.equal(schema.url, url);
  assert.equal(schema.inLanguage, one(/<html lang="([^"]+)"/g));
  assert.ok(title.includes(one(/<h1>([^<]+)<\/h1>/g)), path);
  assert.ok(
    html.includes("<p>" + desc + "</p>"),
    path + " missing readable description",
  );
  assert.doesNotMatch(
    html,
    /<meta[^>]+noindex|(?:geo|geowatch)\.tokens4humanity\.com|<!-- map guide -->|>undefined</i,
  );
  assert.ok(!titles.has(title), "Duplicate title " + title);
  assert.ok(!descriptions.has(desc), "Duplicate description " + path);
  titles.add(title);
  descriptions.add(desc);
  const region = path.split("/")[1];
  if (countries[region]) {
    const c = countries[region];
    assert.equal(route.region, region, path);
    assert.equal(schema.inLanguage, c.lang, path);
    assert.equal(schema.spatialCoverage[0].name, c.name);
    assert.ok(title.includes(c.name), path + " needs the country in its title");
    if (route.id) assert.equal(profiles[region].plantIds[route.id], path);
    if (route.city) assert.equal(profiles[region].cityIds[route.city], path);
    if (route.level)
      assert.equal(path, "/" + region + route.bands[route.level]);
    if (route.layer || route.overlay)
      assert.equal(
        path,
        "/" + region + route.topics[region][route.layer || route.overlay],
      );
  }
  const links = [...html.matchAll(/<a href="(\/[^"]*)"/g)].map(
    ([, href]) => href,
  );
  for (const href of links)
    assert.ok(all.has(href), path + " links to missing " + href);
  graph.set(path, links);
}
const visited = new Set(["/"]);
for (const p of visited) for (const link of graph.get(p)) visited.add(link);
assert.deepEqual(
  visited,
  all,
  "Guide links must reach every listed URL from home",
);
const app = fs.readFileSync("src/app.js", "utf8");
const overlays = [...app.matchAll(/data-mode="([a-z]+)" aria-pressed/g)].map(
  ([, key]) => key,
);
const layers = [...app.matchAll(/^\s+([a-z]+): t\(/gm)]
  .filter(
    (m) =>
      m.index > app.indexOf("const title = (k)") &&
      m.index < app.indexOf("function riverCoverage"),
  )
  .map(([, key]) => key)
  .filter((k) => k !== "city");
for (const [group, keys] of [
  ["overlays", overlays],
  ["layers", layers],
]) {
  assert.deepEqual(
    new Set(keys),
    new Set(Object.values(countries).flatMap((c) => Object.keys(c[group]))),
    "Review map " + group + " and search coverage",
  );
}
for (const region of ["br", "usa"]) {
  const c = countries[region],
    base = "/" + region;
  const expected = [
    base,
    base + "/grid",
    base + "/power-plants",
    ...voltages.map(([slug]) => base + "/grid/" + slug),
    ...Object.keys(c.kinds).map((key) => base + "/power-plants/" + key),
    ...Object.values({ ...c.layers, ...c.overlays }).map(
      ([part]) => base + "/" + part,
    ),
    ...Object.values(profiles[region].plantIds),
    ...Object.values(profiles[region].cityIds),
    ...(region === "br" ? ["/br/heat", "/heat"] : []),
  ];
  for (const url of expected)
    assert.ok(all.has(url), "Missing map destination " + url);
}
console.log(
  "Search audit passed for " +
    all.size +
    " pages with unique metadata and reachable canonical URLs.",
);
