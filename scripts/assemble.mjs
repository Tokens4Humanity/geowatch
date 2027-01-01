import fs from "node:fs";
import {searchAssets} from "./search/pages.mjs";
const read = (n) => fs.readFileSync("src/" + n, "utf8");
fs.mkdirSync("worker", { recursive: true });
const assets = {};
for (let file of [
  "index.html",
  "app.js",
  "mucum-2024.js",
  "mucum-2024.css",
  "satellite.js",
  "routes.js",
  "weather.js",
  "inundation.js",
  "risk.js",
  "inmet.js",
  "heat.js",
  "heat.css",
  "heat-br.json",
  "heat-deaths-br.json",
  "smoke.js",
  "dams.js",
  "water-loss.js",
  "waves.js",
  "outage-warning.js",
  "style.css",
  "rain-warnings.css",
  "leaflet.css",
  "leaflet.js",
  "licenses.txt",
  "inter.woff2",
  "usplaces.json",
  "usoutline.json",
  "usboundaries.json",
  "states.json",
  "brazil.json",
  "cities.json",
  "directory.json",
  "icon.svg",
  "municipal.json",
  "water-tests-br.json",
  "outage-warning-br.json",
  "reaches.json",
  "channels.json",
  "risk-sp.json",
  "risk-ibge.json",
  "dams-br.json",
  "water-loss-br.json",
  "water-loss-cities-br.json",
  "grid.json",
  "grid-us.json",
  ...fs.readdirSync("src").filter((f) => /^regional-(us|br)(-[-0-9_]+)?\.json$/.test(f)),
  "hydro.webp",
  "wind.webp",
  "solar.webp",
  "thermal.webp",
  "nuclear.webp",
  "gas.webp",
  "coal.webp",
  "fire.webp",
  "rain.webp",
  "river.webp",
  "wave.webp",
  "power.webp",
  "alert.webp",
  "tornado.webp",
  "globe.webp",
  "tokens.webp",
  "uscountyindex.json",
  "uscounties.json",
  "uszones.json",
  "us-dme.json",
]) {
  const mime = {
    webp: "image/webp",
    html: "text/html",
    js: "application/javascript",
    css: "text/css",
    json: "application/json",
    woff2: "font/woff2",
    txt: "text/plain",
    svg: "image/svg+xml",
  }[file.split(".").pop()];
  assets[file === "index.html" ? "/" : "/" + file] = [
    mime,
    /\.(webp|woff2)$/.test(file)
      ? fs.readFileSync("src/" + file).toString("base64")
      : read(file),
  ];
}
const generated = searchAssets(read("index.html"));
Object.assign(assets, generated);
fs.writeFileSync(
  "worker/index.js",
  read("feeds.mjs") +
    "\nconst assets=" +
    JSON.stringify(assets) +
    "\nconst backup=" +
    read("backup.json") +
    "\n" +
    read("server.mjs"),
);
// Keep heavy frontend assets in Workers Static Assets. Do not copy backend source or archive files.
const output = "dist/public";
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
for (const path of Object.keys(assets)) {
  const name = path === "/" ? "index.html" : path.slice(1);
  if (generated[path]) {
    const [mime,body] = generated[path];
    const file = output + "/" + name + (mime === "text/html" && path !== "/" ? ".html" : "");
    fs.mkdirSync(file.slice(0,file.lastIndexOf("/")), { recursive: true });
    fs.writeFileSync(file, body);
    continue;
  }
  fs.copyFileSync(
    "src/" + name,
    output + "/" + (name === "app.js" ? "geowatch-v40.js" : name),
  );
}
// Keep the last HTML release usable while caches roll over.
for (const version of [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39])
  fs.copyFileSync("src/app.js", output + "/geowatch-v" + version + ".js");
const cities = JSON.parse(read("cities.json"));
const heatPlaces = JSON.parse(read("heat-br.json")).regions.map(([id, , city]) => [id, ...cities[city].slice(1, 3)]);
const stations = JSON.parse(read("backup.json")).river.rows.map((r) => r.q);
fs.writeFileSync(
  "worker/cloud.mjs",
  read("feeds.mjs") +
    "\n" +
    read("heat-feed.mjs") +
    "\nconst heatPlaces=" +
    JSON.stringify(heatPlaces) +
    "\nconst assets=" +
    JSON.stringify({ "/uscountyindex.json": assets["/uscountyindex.json"] }) +
    "\nassets['/usoutline.json']=" +
    JSON.stringify(assets["/usoutline.json"]) +
    "\nconst stations=new Set(" +
    JSON.stringify(stations) +
    ")\nexport const validGauge=q=>stations.has(q)\nexport const cityIndex=" +
    read("cities.json") +
    "\nexport {usOrigins,compactAlerts,fireKm,plantSnapshot,heatFeed}\n",
);
