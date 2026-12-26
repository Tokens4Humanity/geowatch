---
name: geowatch-seo
description: Review every Geowatch commit for search impact. Maintain country map routes, public guides, page metadata, crawlability, deep links, sitemaps and AI discovery files when changing alerts, map controls, datasets or publishing.
---

# Geowatch search review

Read the diff, including staged changes. Identify which country, view, topic, place or public registry entry changes. If nothing changes for search, run the audit and report that finding without inventing pages.

1. For a durable search intent, open the relevant map directly at a stable URL under `/br` or `/usa`. Explain what the data shows, its origin and where coverage can mislead. Avoid combinations that only swap keywords. Never publish personal pins, addresses, tokens, subscribers or transient alert identifiers.
2. Maintain country copy and filter slugs in `scripts/search/topics.mjs`, generation and related links in `scripts/search/pages.mjs`, navigation in `src/routes.js` and map state in `src/app.js`. An explicit country beats IP and saved country. Keep language controls independent. Preserve the old email fragment flow and existing URLs.
3. Render a unique heading, country-specific title and description, a self-canonical URL, social preview and matching structured data before JavaScript runs. Make each page reachable through actual links and the sitemap. Test unknown paths for HTTP 404. Keep `llms.txt` and its generated singular alias useful for humans and agents.
4. Refresh the dated plant directory with `node scripts/search/catalog.mjs` when registry coverage changes. Review the diff for lost links or renamed sites. Preserve stable slugs for existing IDs or provide redirects. Distinguish capacity, individual output, group readings and reported outages.
5. Run `npm run seo:check` and `npm test`. For navigation changes also test direct entry, a view change, country switching, Back and reload, a mobile layout and a missing URL. Inspect desktop and mobile screenshots. Check the actual release HTML and ensure the UI and metadata describe the same map.
6. In the review report added or lost URLs, the reason, audit results, and any unverified states. A sitemap provides discovery. Only Search Console can confirm Google's indexing status. This review grants no deployment or account access.
