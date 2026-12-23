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
2. Up to four concurrent consumers process batches of two. Each message carries up to three jobs. A consumer claims each row once, fetches and validates its source, then writes a new R2 object. D1 switches its pointer only if the lease is still valid. Duplicate deliveries and late completions cannot overwrite a newer pointer. A lost claim expires after five minutes. After D1 commits the pointer, the consumer deletes the old object immediately. If publication loses a race, it deletes the losing object. Readers retry the pointer once if the old object has already gone. Two-day R2 lifecycle rules cover abandoned versions and station details.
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

## Storage and request costs

Steady state is one current object per alert feed plus recently opened station reports. R2 holds neither the map tiles nor an archive of each poll. The first 13 current payloads totaled about 7.4 MB. This sample can grow with the number and size of incidents. An R2 lifecycle rule can remove an abandoned object after two days, even if it is still referenced. The application rejects stale data much sooner.

[R2 Standard](https://developers.cloudflare.com/r2/pricing/) includes 10 GB-month, 1 million Class A and 10 million Class B operations per month across the account. The application has no independent cap on that account. Measure traffic and storage across the other projects as well. A healthy schedule has about 4,000 feed writes per day before station reads, retries and user traffic. Grouping up to three due feeds per small message reduces [queue operations](https://developers.cloudflare.com/queues/platform/pricing/). Each normal message incurs a write, read and deletion. Free allowances can change. Check actual billing and queue analytics before adding providers or reducing intervals.

## Daily generation imports

The [GitHub workflow](../.github/workflows/observations.yml) runs at 12:37 UTC daily or on manual dispatch. The runner downloads large public files and uses [generation.py](../scripts/generation.py) to build one compact JSON file per country. The separate [observations branch](https://github.com/Tokens4Humanity/geowatch/tree/observations) keeps large inputs and daily changes out of the application bundle. It needs Actions write access to this branch. No Cloudflare credentials are used by the workflow. The Cloudflare Worker streams a fixed country file on demand through its edge cache for up to an hour. Browser caching lasts 30 minutes. This path does not use R2. A fork needs its own observations branch and must point plantSnapshot at it.

A failed country import preserves its previous file and allows the other country to publish. The builder rejects older registry and generation dates and implausibly short indexes. If ANEEL times out, the most recent published Brazilian registry remains usable with newer ONS readings. Check the registry, generation, demand and interruption dates separately. Follow failed workflow runs and check that upstream columns and date formats still match. No browser needs to remain open. See [source notes](SOURCES.md) for units and coverage.

## Email safeguards

Signup saves preferences in the browser. The production config for geowatch.tokens4humanity.com binds EMAIL with the sole permitted sender `alerts@tokens4humanity.com`. Other hosts must configure their own sending domain and sender. There is no public signup endpoint or email queue. The [adapter](../cloudflare/email.mjs) is disabled and the [tests](../scripts/poll.test.mjs) use simulated providers.

1. For a future opt-in queue, verify the root domain in Cloudflare Email Sending. Set an account-cycle allocation in `email_budget` before enabling `EMAIL_ENABLED=true`. Each table uses a single row with id 1, start and end timestamps in Unix seconds, allowance and reserved count. The adapter stops without an active primary window. There is no automatic rollover.
2. To enable overflow, verify the same domain in Resend, store a sending-only `RESEND_API_KEY` as a Worker secret, set a separate `resend_budget` window and enable `RESEND_ENABLED=true`. The app caps Cloudflare attempts at 200 per rolling 24 hours. Resend can take overflow when those slots or the primary allocation run out, or Cloudflare explicitly rejects a message with `E_DAILY_LIMIT_EXCEEDED`. Resend is limited to 100 per rolling day and 3,000 per rolling 31 days, subject to the smaller remaining allocation. Check the [Resend plan](https://resend.com/pricing) before activation.
3. Supply a stable opaque delivery ID per event and recipient and an expiry in Unix milliseconds within 31 days. D1 reserves each attempt atomically. Timeouts and unknown outcomes consume the slot and stop delivery. Avoid retrying those messages through a different provider. D1 stores only IDs and times in `email_attempts`. The midnight UTC tick removes entries older than 32 days when delivery is enabled.

Workers Free supports only verified destination addresses. [Workers Paid](https://developers.cloudflare.com/email-service/platform/pricing/) includes 3,000 messages per account billing cycle, with charges above that and [separate daily limits](https://developers.cloudflare.com/email-service/platform/limits/). An operator would first need to allocate a share of the actual unused account allowance with matching cycle dates and account for other applications. A Geowatch counter cannot cap spending elsewhere. Keep the allocation empty until verified consent, address removal, opt-out, eligibility, rate limiting, duplicate suppression and expired-alert handling are in place.
