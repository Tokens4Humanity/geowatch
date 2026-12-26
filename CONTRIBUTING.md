# Contributing to Geowatch

Read the [community guidelines](https://github.com/Tokens4Humanity/.github/blob/main/CONTRIBUTING.md) and [data source notes](docs/SOURCES.md). One verified correction can be a complete contribution.

## Report a problem

[Check open issues](https://github.com/Tokens4Humanity/geowatch/issues) before opening one. Include the country, public source URL, station or event identifier, time zone, timestamp, units and what you expected to see. Omit home addresses, contact details, account identifiers and credentials. Do not treat a missing reading as an all-clear.

## Change the map

1. Fork the repository and create a branch from `main`. Keep one issue per pull request.
2. With Node.js 24, run `npm ci`, then `npm start`. Open the [local map](http://127.0.0.1:5182/).
3. Run `npm test`. For deployment changes also run `npm run cf:check`. Describe anything you could not verify.
4. Check relevant country and language combinations. **For visible changes to the map or interface, you must attach desktop and mobile screenshots of the result to the PR description.** For a standalone chart or diagram, attach the exported image. Changes with no visual output need no image. Preserve source attribution, timestamps, public alert wording and missing-data behavior.
5. Link your issue and explain the result. Add your preferred credit to [CONTRIBUTORS.md](CONTRIBUTORS.md) if you like.

The [Tokens4Humanity homepage](https://tokens4humanity.com/#contributors) highlights your latest merged pull request by default. Leave `Public credit` as is. To opt out across all projects, add `- [x] Keep me off the Tokens4Humanity homepage.` on its own line in the pull request description. Your GitHub activity remains public.

Submit work you can share under the [project license](LICENSE). See [NOTICE](NOTICE) for brand assets and third-party material. Disclose AI assistance and what you checked yourself.

## Community checks

Use English for original documentation and code comments. Preserve original quotations, data, place names and translations. Use Markdown blockquotes for quoted passages and fenced blocks for code. Store translations in a locale directory or use a language suffix such as `guide.pt-BR.md`.

Pull requests to `main` check new prose and full-line comments for likely non-English text, relative Markdown links for missing files, and the diff for whitespace errors and conflict markers. Language detection is a heuristic. Brief text, code, generated files and data are outside its scope. Flag false positives in the pull request.

To run the same checks from your branch, fetch `origin/main` and use Python 3.12 in a virtual environment.

```sh
python3 -m pip install --only-binary=:all: lingua-language-detector==2.0.2
python3 -I .github/community.py "$(git merge-base origin/main HEAD)"
```

## Search visibility

Review every change with the [Geowatch search skill](.agents/skills/geowatch-seo/SKILL.md). Run `npm run seo:check` on Node 24. It builds the map and checks every static destination offline. The search workflow checks application commits and the combined pull request. The separate observations branch only publishes measurements.

To check exactly what you stage, install the repository hook with `git config --local core.hooksPath .githooks` if you have no existing hooks. Otherwise call `.githooks/pre-commit` from your current hook. Keep credentials and personal locations out of all pages and examples.
