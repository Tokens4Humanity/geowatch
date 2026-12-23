import { collect, origins } from "../src/feeds.mjs";
import fs from "node:fs";
const db = {},
  cities = JSON.parse(fs.readFileSync("src/cities.json"));
await Promise.all(
  Object.keys(origins).map(async (k) => {
    try {
      let x = await collect(k, cities);
      if (k === "fire") x.rows.forEach((a) => delete a.points);
      console.log(
        k,
        x.rows.length,
        x.partial,
        x.rows.filter((a) => a.rank || a.n).length,
      );
      if (k !== "alert") db[k] = x;
    } catch (e) {
      console.warn(k, e.message);
    }
  }),
);
for (const a of db.river.rows.filter((a) => a.rank || a.name === "Manaus")) {
  try {
    db[a.q] = await collect("report", cities, a.q);
    console.log(a.name, db[a.q].rows.cm, db[a.q].rows.status);
  } catch {}
}
fs.writeFileSync("src/backup.json", JSON.stringify(db));
