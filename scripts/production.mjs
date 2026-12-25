import fs from "node:fs";
import { sender } from "../cloudflare/email.mjs";
const config = JSON.parse(fs.readFileSync("wrangler.jsonc", "utf8"));
const { GEOWATCH_DATABASE_ID: id, GEOWATCH_HOST: host } = process.env;
if (
  !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id || "") ||
  /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(id)
)
  throw Error("Provide the D1 database UUID");
if (!/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(host || ""))
  throw Error("Provide a bare hostname in your zone");
config.d1_databases[0].database_id = id;
config.routes = [{ pattern: host, custom_domain: true }];
if (host === "geo.tokens4humanity.com") {
  config.vars = { EMAIL_ENABLED: "true", EMAIL_ROLLING: "true" };
  config.send_email = [{ name: "EMAIL", allowed_sender_addresses: [sender] }];
  // Keep the proxied hostname behind the redirect Worker route.
  config.routes.push({ pattern: "geowatch.tokens4humanity.com", custom_domain: true });
}
fs.writeFileSync(
  "wrangler.production.jsonc",
  JSON.stringify(config, null, 2) + "\n",
  { mode: 0o600 },
);
