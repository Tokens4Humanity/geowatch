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

A successful scheduled response only confirms dispatch. Wait for queue completion. A feed with no first snapshot returns HTTP 503. Check all 15 rows and open the map. The tests use local SQLite and in-memory object storage. The 2,904-row scheduler simulation exercises dispatch, duplicate suppression and work limits without contacting providers.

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
export GEOWATCH_HOST='geo.tokens4humanity.com'
npm run cf:config
npm run build
npx wrangler d1 migrations apply geowatch --remote --config wrangler.production.jsonc
npx wrangler deploy --dry-run --config wrangler.production.jsonc
npx wrangler deploy --config wrangler.production.jsonc
```

Keep credentials in the CLI keychain or CI secrets. The site has no admin endpoint. After propagation verify the certificate, R2 writes, queue backlog and D1 last_ok values over two cycles. If delivery fails, inspect Worker logs and the last_error field before retrying. Roll back a code regression with the previous Worker version. Keep D1 migrations backward compatible. Pause a failing adapter by setting enabled to 0 in D1. Re-enable with enabled set to 1 and due set to 0.

### Production domain redirect

The Geowatch app and email links use `https://geo.tokens4humanity.com`. Before deploying, verify that the generated production configuration has exactly one custom domain, `geo.tokens4humanity.com`. Regenerate any older two-domain configuration with `npm run cf:config` using the variables above. Deploying a stale configuration can take the old hostname away from its redirect Worker.

The separately managed `gw-redirect` Worker owns `geowatch.tokens4humanity.com`. Leave its custom domain and DNS in place during app releases. The [reference handler](../cloudflare/redirect.mjs) documents the expected behavior. Verify that `curl -I 'https://geowatch.tokens4humanity.com/br/grid?country=BR'` returns HTTP 308 with the location `https://geo.tokens4humanity.com/br/grid?country=BR`, then check that the destination returns HTTP 200. Browsers carry over fragments such as confirmation and unsubscribe links. Never log those links.

The subscription records stay in the same D1 database. Browser storage belongs to each hostname, so someone who verified on the old site may need to verify again to manage alerts on the new one. Existing alerts continue.

## How updates work

1. Each minute the scheduled handler claims up to four groups of 100 due rows. D1 atomically assigns a random five-minute lease to each group. Only the source name and token go into the queue. URLs come from code. The queue is never a user-controlled URL fetcher.
2. Up to four concurrent consumers process batches of two. Each message carries up to three jobs. A consumer claims each row once, fetches and validates its source, then writes a new R2 object. D1 switches its pointer only if the lease is still valid. Duplicate deliveries and late completions cannot overwrite a newer pointer. A lost claim expires after five minutes. After D1 commits the pointer, the consumer deletes the old object immediately. If publication loses a race, it deletes the losing object. Readers retry the pointer once if the old object has already gone. Two-day R2 lifecycle rules cover abandoned versions and station details.
3. An upstream failure preserves the previous result. Retry intervals double from 60 seconds to one hour. Delivery or storage exceptions use the queue retry setting. A claim already started is skipped on redelivery and becomes eligible again when the lease expires. Success clears the failure count. A stale snapshot is marked delayed until its age limit, then the API returns 503. Source-specific timestamps and alert expiry still apply.
4. Requests read D1 and R2 on cache misses. Snapshots can stay at the edge for 30 seconds. The Worker returns private, non-cacheable responses to browsers on both cache hits and misses. A stale river timestamp prompts a single recheck against D1 and R2. The browser refreshes every five minutes while visible. A requested Brazilian gauge detail is the exception. Its ID must be in the local station list and its upstream response is reused for five minutes in R2. The email flow has its own same-origin routes below.

| Sources | Target interval | Snapshot expires |
| --- | --- | --- |
| Civil Defense, NWS | 2 minutes | 6 minutes |
| USGS earthquakes | 5 minutes | 15 minutes |
| River overview, both NOAA queries | 5 minutes | 24 hours for display only |
| CEMADEN rain gauges, once enabled | 5 minutes | 15 minutes |
| Brazil distribution feeds and US outage aggregation | 5 minutes | 15 minutes |
| NIFC incidents and [perimeters](../cloudflare/migrations/0008_fire_perimeters.sql) | 10 minutes | 30 minutes |
| INPE | 15 minutes | 60 minutes |

The [source registry](../cloudflare/migrations/0001_sources.sql), [river retention update](../cloudflare/migrations/0006_river_retention.sql) and [earthquake source](../cloudflare/migrations/0009_earthquakes.sql) define these limits. When a release adds a source, deploy the Worker and then apply the migrations. Until its row exists the new feed answers 503 and the layer reads Unavailable. Delayed gauge lists retain the station count and last check age. After 24 hours without a successful poll, only the archive timestamp remains. River emails require a successful, current poll under 30 minutes old and a reading under three hours old. All DB times are Unix seconds. Payload times are Unix milliseconds. Check status with the production config and the following query.

```sql
SELECT id, records, partial, datetime(last_ok,'unixepoch') AS utc,
       failures, last_error, due, lease_until
FROM sources WHERE enabled=1 ORDER BY due;
```

With either Worker secret missing, the rain route returns an empty disabled result before reading storage. The other layers work without credentials. Never commit an account or a temporary token. The Worker renews the token using the two secrets below.

The [rain gauge row](../cloudflare/migrations/0010_rain.sql) is inserted with `enabled` set to 0: the scheduler never picks it, nothing is requested, `/api/rain` answers `{"off":true,"rows":[]}` and the map shows no rain layer. The layer appears after the first published reading and goes when the row is disabled. It reads CEMADEN’s data platform with a personal account, so turning it on is the operator’s decision. [SOURCES.md](SOURCES.md#cemaden-rain-gauges) has the terms and the open question about using one account for a public site. With this version deployed, to turn it on:

```sh
# 1. Register at https://ped.cemaden.gov.br/ under its terms, then store the account.
npx wrangler secret put PED_EMAIL --config wrangler.production.jsonc
npx wrangler secret put PED_PASSWORD --config wrangler.production.jsonc
# 2. Apply the migration, then enable the row.
npx wrangler d1 migrations apply geowatch --remote --config wrangler.production.jsonc
npx wrangler d1 execute geowatch --remote --config wrangler.production.jsonc --command "UPDATE sources SET enabled=1, due=0 WHERE id='rain'"
```

To turn it off, set `enabled=0` for `rain` the same way, delete both secrets and delete the stored token. After correcting a wrong password, delete the same object and set `due=0`, or the source waits out the hold, which can last a day.

```sh
npx wrangler secret delete PED_EMAIL --config wrangler.production.jsonc
npx wrangler secret delete PED_PASSWORD --config wrangler.production.jsonc
npx wrangler r2 object delete geowatch-snapshots/state/cemaden.json --remote
```

When enabled, a run every five to six minutes sends four requests in about seven seconds (240 to 288 runs and about 970 to 1,170 requests a day against a limit of 12 a minute). It writes one snapshot and writes the small state object two or three times, up to about 900 R2 writes a day. In local workerd a run of the recorded country used between 0.16 and 0.4 seconds of CPU, far above the 10 ms of the Workers Free plan. In heavy rain a run can take up to four minutes, because every request after the fourth waits ten seconds. After that it fails with `CEMADEN slow`. Rain runs last in its queue message, so the other feeds do not wait for it, but it holds one of the four consumers. A run stopped before its last write blocks the next ones for 15 minutes.

The row’s `last_error` says why a run failed:

| `last_error` | Meaning |
| --- | --- |
| `CEMADEN setup` | A secret is missing. No request, checked again hourly. |
| `CEMADEN sign-in` with a status or `fetch` | Sign-in gave no token. The next waits 1, 6, then 24 hours. |
| `CEMADEN` with a status, or `fetch` | A request was refused or failed. |
| `CEMADEN held`, `CEMADEN sign-in held` | A wait is running. No request. |
| `CEMADEN busy` | The last run started less than five minutes ago or was cut short. No request. |
| `CEMADEN store` | The state object could not be read or written. |
| `CEMADEN parse`, `pages` or `floor` | The answer was malformed, too long or too small. |
| `CEMADEN incomplete` | A page was missing, the read was cut short, or it was far smaller than the last whole one. |
| `CEMADEN stalled` | CEMADEN answers but hardly any new reading has arrived for 20 minutes. |
| `CEMADEN slow` | The run passed its time limit. |

A day simulated through the scheduler gave 1,163 requests and 6 sign-ins when healthy and 5,483 requests with 18 pages in every run. With two seconds of delay in each start and request a healthy day gave 971. With pages of eight seconds in heavy rain it gave 392 requests and published nothing. With every data request refused it gave 25 requests, with every one failing 30. A sign-in that never gives a token gave 3 attempts, whether the service refuses or is down. A token that another client keeps invalidating gave 22 sign-ins. No case started more than nine requests in 60 seconds.

Once enabled the source also adds up to 48 rows and 48 writes a day to the `feed_history` table described [below](#storage-and-request-costs). Its count is the gauges with rain or a reading left out of the totals in the last three hours.

The standalone preview (`npm start`) never reads CEMADEN: it has no storage to keep the sign-in waits across restarts. To try the source locally use the Worker, whose local storage keeps them. Put both secrets in the git-ignored file `.dev.vars`, enable the row in the local database and start `npm run cf:local`. It counts against the same account.

## Observability

In Cloudflare Workers Logs for Geowatch, filter structured logs by `event` for `poll`, `queue_retry`, `feed_unavailable` or `feed_error`. Polls include the source ID and result. The application also emits delivery and cleanup warnings. Keep query redaction enabled and automatic invocation logs and traces off because one-click unsubscribe URLs carry deletion credentials in the path. Do not log request bodies, raw URLs, mailbox details or browser access tokens. Use the Worker metrics dashboard for request totals and latency.

## Scaling to more providers

The scheduler caps dispatch at 400 jobs per minute. At 2,904 sources a five-minute target would require at least 581 starts per minute before retries. Current settings cannot sustain that rate. Use shared feeds for providers on the same platform. Benchmark CPU time, memory, downstream request limits and wall time before raising concurrency. Isolate slow hosts, apply per-origin rate limits and jitter new rows across an interval. Keep alerts on a separate priority queue if traffic grows. Measure actual service time and queue age. Establish failure and cost alerts before enabling a large group.

For a new provider verify access and reuse terms, an authoritative URL, timestamps, unit of measurement, geography and the expected update cadence. Prefer a documented structured feed. Add an allowlisted adapter and fixtures for zero, missing, stale, malformed and duplicate responses. Only then add a D1 migration and a display policy. Never derive outage counts from arbitrary page numbers, login pages, a blocked map or an empty response. Recheck source terms and coverage periodically.

## Storage and request costs

Steady state is one current object per alert feed plus recently opened station reports. R2 holds neither the map tiles nor an archive of each poll. The first 13 current payloads totaled about 7.4 MB. The perimeter snapshot added later was 3 KB in December and 71 KB in a simulation of 10 August 2026. Its adapter stops adding outlines and reasons at 110 KB, so the stored object never exceeds that by more than its small envelope. This sample can grow with the number and size of incidents. An R2 lifecycle rule can remove an abandoned object after two days, even if it is still referenced. The application rejects stale data much sooner.

[R2 Standard](https://developers.cloudflare.com/r2/pricing/) includes 10 GB-month, 1 million Class A and 10 million Class B operations per month across the account. The application has no independent cap on that account. Measure traffic and storage across the other projects as well. A healthy schedule has up to 4,704 feed writes per day before station reads, retries and user traffic. The perimeter poll makes two upstream requests each time, up to 288 per day on a healthy schedule. Retries after a failed poll can add more. Grouping up to three due feeds per small message reduces [queue operations](https://developers.cloudflare.com/queues/platform/pricing/). Each normal message incurs a write, read and deletion. Free allowances can change. Check actual billing and queue analytics before adding providers or reducing intervals.

The `feed_history` table backs the 24-hour curves under **Sources**. The first successful poll in each half hour stores one count per source. Each source has 48 slots that are overwritten a day later, so 14 sources never exceed 672 rows or about 672 writes per day. The perimeter source is polled but never recorded here, because a count of outlines is not a count of events. No cleanup job is needed. Missed polls appear as gaps. River counts include only gauges at action stage or above. Outage counts include only places with customers out. Earthquake counts include only events from the previous 24 hours. `/api/history` (Brazil) and `/api/ushistory` are cached at the edge for five minutes. The standalone preview has no history.

The browser requests this history only when someone opens **Sources** from the alerts view. Map refreshes and the main sidebar do not request it.

## Daily generation imports

The [GitHub workflow](../.github/workflows/observations.yml) runs at 12:37 UTC daily or on manual dispatch. The runner downloads large public files and uses [generation.py](../scripts/generation.py) to build one compact JSON file per country. The separate [observations branch](https://github.com/Tokens4Humanity/geowatch/tree/observations) keeps large inputs and daily changes out of the application bundle. It needs Actions write access to this branch. No Cloudflare credentials are used by the workflow. The Cloudflare Worker streams a fixed country file on demand through its edge cache for up to an hour. Browser caching lasts 30 minutes. This path does not use R2. A fork needs its own observations branch and must point plantSnapshot at it.

A failed country import preserves its previous file and allows the other country to publish. The builder rejects older registry and generation dates and implausibly short indexes. If ANEEL times out, the most recent published Brazilian registry remains usable with newer ONS readings. Check the registry, generation, demand and interruption dates separately. Follow failed workflow runs and check that upstream columns and date formats still match. No browser needs to remain open. See [source notes](SOURCES.md) for units and coverage.

## Email alerts

The [production configuration](../scripts/production.mjs) enables Cloudflare Email Sending for `alerts@tokens4humanity.com` on the canonical deployment. On first installation apply all D1 migrations and set a high-entropy `ALERT_SECRET` with Wrangler secret put before accepting signup. Keep it in the secret store. Replacing it without migrating encrypted mailboxes will break delivery and existing credentials. Forks must set their own host, sending domain, links and limits. The static preview and local fixtures cannot send real mail. To pause delivery set EMAIL_ENABLED to false and redeploy. Pending requests stay in D1.

### Signup lifecycle

1. The Worker resolves CEP or ZIP Code and caches public area data for 24 hours. A person reviews the region, selects a point and topics and explicitly requests email. The Worker checks input, origin, area, maximum adjustment, address syntax, domain MX records, rate limits and consent. The email check requires an explicit MX. It can reject domains relying on an implicit mail host. Only confirmation establishes inbox access.
2. Before sending, [signup](../cloudflare/subscriptions.mjs) stores a pending row in `signup_codes`. The mailbox is encrypted using AES-GCM with a fresh IV and authenticated row ID. A keyed digest supports lookup. Settings include country, postal code, municipality, optional district, point rounded to three decimal places, language, topics and consent version. The `email_contacts` view exposes status without returning addresses. A pending change leaves the previous verified subscription active until confirmed.
3. The four-digit code has five guesses and expires after 10 minutes. A separate random confirmation link expires after 24 hours. It opens a review screen. A POST after explicit confirmation consumes the proof. A D1 trigger atomically moves the request into `subscriptions`. Only one subscription per address and country can be active. A fresh request supersedes earlier pending credentials. GET requests cannot activate or cancel.
4. Requests without an initial slot stay pending. Each minute the Worker leases up to four due requests, rechecks MX and tries sending a link. Quota refusals defer the next attempt by 30 minutes. An accepted first message schedules one reminder after 24 hours if still pending. No further reminder is scheduled after the follow-up goes out. An uncertain outcome consumes its slot. Suppressed or blocked recipients stay pending without repeated sends.
5. The stop link removes pending or active records after confirmation. The sender also includes [one-click unsubscribe headers](https://developers.cloudflare.com/email-service/reference/headers/). Expired credentials are cleared every ten minutes. Pending contact data stays until deletion, replacement or activation. Active data stays until deletion or replacement. Rate-limit records expire in 24 hours. Delivery records use opaque IDs and expire after 32 days. For US fire perimeter mail the record joins the subscription ID with a short hash of the public fire identifier, so while the subscription exists it shows which fire it matched. It expires after the same 32 days. Keep D1 access restricted and review retention before expanding enrollment.

### Browser access and message templates

Both activation routes return a signed credential bound to the active subscription ID and country. The confirming browser keeps it under `geowatch.alertAccess.BR` or `geowatch.alertAccess.US` with no timer. Treat this value as a secret. Do not copy it into logs, links or analytics. Deletion or replacement revokes access. Subscriptions verified before this feature require a fresh verification to connect the browser.

The same-origin POST routes `/api/signup/manage` and `/api/signup/preferences` validate the credential. The first returns the region, selected and available topics and the deletion token. The second updates only topics, leaving the encrypted mailbox, pin and original consent intact. The delivery reservation checks the topic again in D1 to account for edits while queued.

The [templates](../cloudflare/mail-templates.mjs) render English and Brazilian Portuguese in HTML and plain text. The [named sender](https://developers.cloudflare.com/email-service/examples/email-sending/recipients/) is Geowatch. Confirmation and deletion links lead to explicit actions. The signup link is an alternative to entering the code.

### When an email qualifies

After each successful poll, a separate queue message references the feed and snapshot version. [Matching](../cloudflare/notify.mjs) reads up to 40 active subscriptions per page from the same country. It rejects superseded, stale, delayed or archived snapshots. No map visit is required. Publication can be partial. Only actual matching rows can generate notices.

| Topic | Trigger | Repeat protection |
| --- | --- | --- |
| Public alerts and US tornadoes | The confirmed point falls within a currently active official polygon. A county-only watch cannot trigger mail. | Once per source event ID per subscription within the delivery ledger. A new official ID can trigger an update. |
| Earthquakes | None. The USGS list gives one magnitude and one maximum estimated intensity for the whole event. It has no intensity at the pin. | Not applicable. |
| Fire | A Brazilian hotspot or US incident update less than six hours old within 5 km. For a US incident update that fresh, a point inside the incident's NIFC perimeter or within 5 km of its mapped edge also qualifies when the origin rule does not, provided NIFC reports a mapping time at most 24 hours before the incident update and the incident reports a size. The map hides an outline that lags further until someone selects the incident, so an email never relies on one that is hidden by default. The outline is at most about 30 hours old when a mail goes out. That size bounds the outline at twice the reported acres plus the area of a 5 km circle, so for a very small reported size the bound is still about 19,400 acres. A record edit time never counts as a mapping time. A pin near several qualifying perimeters is mailed about one at a time, starting with a fire it has not heard about, then the nearest. The email names the incident, gives the perimeter date and says a mapped perimeter can lag the real fire edge. An older, undated or unsized perimeter is only drawn on the map. A failing or missing perimeter snapshot, or one past its 30-minute expiry, leaves the origin rule only. | One per six hours for the origin rule. A perimeter match mails at most once per mapped version and not within six hours of another perimeter email about the same fire or of any origin email. It never starts the cooldown of an origin email, so an incident whose origin moves near the pin can mail again within six hours. It does use the shared [mail budget](#mail-budget-and-operations). A subscriber gets at most one fire email per poll. Perimeter mail stays within the [limits below](#mail-budget-and-operations). |
| Rivers | Flood stage or higher within 5 km, measured less than three hours ago. Brazil also requires a dated station detail. Rising or above-average readings alone do not qualify. | One per reported severity per 12 hours. A higher severity can trigger sooner. |
| Power | A CPFL or RGE emergency under 45 minutes old in the same named neighborhood and municipality, or a confirmed unplanned Copel incident within 1 km in the same municipality. Exclude rural reports, rural subscriber addresses and generic district matches. | One per six hours. |

A city-wide count, county estimate or generation loss cannot establish which homes lost power. All country topics are preselected. The user can uncheck any topic, and email consent is separate. Power preferences can be saved outside current coverage. Delivery requires a qualifying local report. A river can flood downstream and spare nearby homes on higher ground. A published flood warning covering the pin can reach users through public alerts independently of the gauge radius.

### Mail budget and operations

[Cloudflare Email Sending](https://developers.cloudflare.com/email-service/platform/limits/) is the sole production transport. The [adapter](../cloudflare/email.mjs) atomically reserves at most **200 attempts per rolling 24 hours** and **3,000 per rolling 31 days** across initial codes, follow-ups and monitoring alerts. Verification traffic has an additional 60-per-day ceiling. Each normalized mailbox is limited to three signup requests daily with a one-minute cooldown. Each IP gets six valid requests per hour. Quota-limited monitoring events are reconsidered only on a fresh matching poll. Delivery cannot be guaranteed. The separate manually allocated transport and Resend fallback are inactive in rolling mode. The [Cloudflare account allowance](https://developers.cloudflare.com/email-service/platform/pricing/) is shared, so other applications can still incur charges.

Perimeter matches reach people far from an incident's origin, so one large fire beside a city can match thousands of subscribers. `edgeCap` in the [adapter](../cloudflare/email.mjs) limits this mail to **25 attempts per incident** and **50 for all incidents** per rolling 24 hours, and **750 per rolling 31 days**, failed attempts included. The limits are checked in the same statement that reserves the attempt, so simultaneous runs cannot pass them.

This mail comes out of the shared caps: up to 50 of the 200 a day and 750 of the 3,000 in 31 days. **On a day when all mail reaches a cap, any other email can be refused that would have been sent without it, verification codes and tornado warnings included.** For example, 100 origin emails, 30 codes and 60 tornado warnings fit into one day. If 50 perimeter emails go out first, 40 of those later emails are refused.

The adapter only lowers that risk. It refuses a perimeter email once 50 attempts of any kind other than verification mail and tornado warnings were made in 24 hours, or 750 in 31 days. `reserve` sets these limits as 200 minus 150 and 3,000 minus 2,250. The check runs only when a perimeter email is reserved, so it cannot take back a place when other mail follows. The origin rule has no limit of its own and repeats every six hours for each matching pin, so 32 pins near an origin already draw 128 attempts a day. While either overall cap is full, every kind of mail is refused. Set these limits for your deployment.

Within the limits, someone never told about a fire comes first. A repeat, a new outline for someone already told about that fire, is mailed only in a poll where no matching pin of any fire is still waiting for its first email, even if that pin's fire has used its 25 for the day. Fires take turns, starting with the one that has had the least perimeter mail in 24 hours. Within one fire, pins with the fewest perimeter emails about any fire come first, then those nearest the mapped edge. All pins inside a perimeter count as equally near, and an order that changes with the day and the fire decides between them. A fire that has used its 25 is passed over even when room is left, because mail lent to it could not be taken back for a fire that starts an hour later.

An outline stops counting once it lags the incident update by more than 24 hours, about when a fire's 25 places open again. One mapped version therefore reaches about 25 to 50 people, and the others wait for the next one. The order knows only the 32 days of the delivery ledger, and the 31-day limit decides how many are reached over time. A fire with more than about 750 matching pins never finishes its first emails. Until people drop out of the ledger, nobody near any fire gets an update, and after 32 days some are told again before everyone has been reached. Outside the edge the nearest pins come first again, so farther ones can wait longer. Two busy fires can use up the 750 in 15 days, and then no perimeter email about any fire, new ones included, goes out for about 16 days.

As with other mail, an attempt is charged when it is reserved and is not repeated after an error. The ledger does not record whether a send succeeded, so a person whose send failed counts as told and waits behind everyone who has not been told, which can take weeks at a large fire. To keep that number small, a run stops after two failed sends and the next poll continues with the others. If no new version is mapped, a person whose send failed gets no perimeter email. Confirming a subscription again creates a new ID, so the same mapped version can be mailed again, and so can a change in the source's fire identifier.

The shortlist, at most 50 subscription IDs with a fire identifier, a distance and ordering values, travels in the queue message from page to page and is mailed after the last page. A message is normally consumed within seconds. If it is not, it lives as long as the queue retains messages. The setup above does not set a period, so [Cloudflare's default](https://developers.cloudflare.com/queues/platform/pricing/) applies: four days, or 24 hours on the free plan. If a newer incident snapshot arrives before that page is reached, the shortlist is dropped and built again. With a three-second queue wait per page of 40, that would happen on every poll from roughly 7,000 US fire subscribers, and perimeter mail would stop.

Check counts without printing private values.

```sql
SELECT status, delivery, count(*) FROM email_contacts GROUP BY status, delivery;
SELECT count(*) FROM email_attempts WHERE cloudflare_at>unixepoch()-86400;
SELECT count(*) FROM email_attempts WHERE cloudflare_at>unixepoch()-2678400;
```

Run `npm test` to check enrollment, expiration, delivery limits, geospatial matching and unsubscribe using an in-memory database and simulated inboxes. Never use live recipient addresses in automated tests.
