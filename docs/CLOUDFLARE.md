# Operating Geowatch on Cloudflare

Geowatch uses one Worker with [Static Assets](https://developers.cloudflare.com/workers/static-assets/), [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [Queues](https://developers.cloudflare.com/queues/), [D1](https://developers.cloudflare.com/d1/) and [R2](https://developers.cloudflare.com/r2/). The browser asks for one country at a time. Both countries refresh independently on the server even when nobody has the site open. No user address is sent to the scheduler.

## Reproduce the first refresh

Use Node 24 LTS and npm. In one terminal run these commands from the repository root.

```sh
npm ci
npm test
npm run cf:check
npm run cf:local
```

Wrangler locally emulates the bindings. Trigger a tick from a second terminal at the port Wrangler prints. Run the first command again to simulate subsequent minutes.

```sh
curl -fsS 'http://localhost:8787/cdn-cgi/handler/scheduled?cron=*+*+*+*+*'
npx wrangler d1 execute geowatch --local --command 'SELECT id, records, last_ok, failures, last_error FROM sources ORDER BY id'
curl -fsS http://localhost:8787/api/uspower
```

A successful scheduled response only confirms dispatch. Wait for queue completion. A feed with no first snapshot returns HTTP 503. Check all 13 rows and open the map. The tests use local SQLite and in-memory object storage. The 2,904-row scheduler simulation exercises dispatch, duplicate suppression and work limits without contacting providers.

## First production deployment

Use a Cloudflare account with the intended DNS zone, Workers, D1, Queues and R2 access. Check plan limits and costs for the expected traffic and CPU time. Use a new dedicated bucket and queue. Check for existing resources first and reuse only ones dedicated to this project. The checked-in configuration is for local use and contains an invalid production database ID.

```sh
npx wrangler whoami
npx wrangler d1 create geowatch
npx wrangler queues create geowatch-poll
npx wrangler r2 bucket create geowatch-snapshots
npx wrangler r2 bucket lifecycle add geowatch-snapshots snapshots-2d snapshots/ --expire-days 2
npx wrangler r2 bucket lifecycle add geowatch-snapshots stations-2d stations/ --expire-days 2
```

Generate the ignored production configuration with the actual D1 ID. Only the operator for tokens4humanity.com should use this hostname. Forks must substitute their own hostname. Check the hostname is free of conflicting records or active service before routing traffic. Worker custom domains provision DNS and TLS in the same account. Do not configure a ChatGPT Sites CNAME for this deployment.

```sh
export GEOWATCH_DATABASE_ID='replace-with-real-d1-uuid'
export GEOWATCH_HOST='geowatch.tokens4humanity.com'
npm run cf:config
npm run build
npx wrangler d1 migrations apply geowatch --remote --config wrangler.production.jsonc
npx wrangler deploy --dry-run --config wrangler.production.jsonc
npx wrangler deploy --config wrangler.production.jsonc
```

Keep credentials in the CLI keychain or CI secrets. The site has no admin endpoint. After propagation verify the certificate, R2 writes, queue backlog and D1 last_ok values over two cycles. If delivery fails, inspect Worker logs and the last_error field before retrying. Roll back a code regression with the previous Worker version. Keep D1 migrations backward compatible. Pause a failing adapter by setting enabled to 0 in D1. Re-enable with enabled set to 1 and due set to 0.

## How updates work

1. Each minute the scheduled handler claims up to four groups of 100 due rows. D1 atomically assigns a random five-minute lease to each group. Only the source name and token go into the queue. URLs come from code. The queue is never a user-controlled URL fetcher.
2. Up to four concurrent consumers process batches of two. Each message claims its row once, fetches and validates the source, then writes a new R2 object. D1 switches its pointer only if the lease is still valid. Duplicate deliveries and late completions cannot overwrite a newer pointer. A lost claim expires after five minutes. Two-day R2 lifecycle rules discard superseded and abandoned versions.
3. An upstream failure preserves the previous result. Retry intervals double from 60 seconds to one hour. Delivery or storage exceptions use the queue retry setting. A claim already started is skipped on redelivery and becomes eligible again when the lease expires. Success clears the failure count. A stale snapshot is marked delayed until its age limit, then the API returns 503. Source-specific timestamps and alert expiry still apply.
4. Requests read D1 and R2 on cache misses. Public snapshots can stay at the edge for 30 seconds. The browser refreshes every five minutes while visible. A requested Brazilian gauge detail is the exception. Its ID must be in the local station list and its upstream response is reused for five minutes in R2. The email form remains browser-only.

| Sources | Target interval | Snapshot expires |
| --- | --- | --- |
| Civil Defense, NWS | 2 minutes | 6 minutes |
| River overview, both NOAA queries | 5 minutes | 30 minutes |
| Brazil distribution feeds and US outage aggregation | 5 minutes | 15 minutes |
| NIFC | 10 minutes | 30 minutes |
| INPE | 15 minutes | 60 minutes |

The [migration](../cloudflare/migrations/0001_sources.sql) is authoritative. All DB times are Unix seconds. Payload times are Unix milliseconds. Check status with the production config and the following query.

```sql
SELECT id, records, partial, datetime(last_ok,'unixepoch') AS utc,
       failures, last_error, due, lease_until
FROM sources WHERE enabled=1 ORDER BY due;
```

## Scaling to more providers

The scheduler caps dispatch at 400 jobs per minute. At 2,904 sources a five-minute target would require at least 581 starts per minute before retries. Current settings cannot sustain that rate. Use shared feeds for providers on the same platform. Benchmark CPU time, memory, downstream request limits and wall time before raising concurrency. Isolate slow hosts, apply per-origin rate limits and jitter new rows across an interval. Keep alerts on a separate priority queue if traffic grows. Measure actual service time and queue age. Establish failure and cost alerts before enabling a large group.

For a new provider verify access and reuse terms, an authoritative URL, timestamps, unit of measurement, geography and the expected update cadence. Prefer a documented structured feed. Add an allowlisted adapter and fixtures for zero, missing, stale, malformed and duplicate responses. Only then add a D1 migration and a display policy. Never derive outage counts from arbitrary page numbers, login pages, a blocked map or an empty response. Recheck source terms and coverage periodically.
