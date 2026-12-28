# Contributing

Thanks for your interest in the switch ports panel. Bugs and feature requests go to the
[issues](https://github.com/Kentrow/grafana-switchports-panel/issues), whose forms ask for what helps most: for a bug,
the table that the panel receives (Query inspector, Data tab). Security vulnerabilities are reported privately, as
[SECURITY.md](SECURITY.md) says.

## Development

Requirements: Node.js 24.5 or later, and Docker.

```bash
npm install
npm run hooks      # once: checks the commit messages
npm run dev        # build in watch mode
npm run server     # Grafana on http://localhost:3000, Prometheus on :9090, fake exporter
npm run typecheck
npm run lint
npm run test       # unit tests, watch mode; npm run test:ci for one run
npm run test:perf  # performance budgets of large.csv, run apart and in band
npm run e2e        # Playwright tests against the running server
npm run e2e:visual # screenshots compared with their baselines, in Docker; e2e:visual:update accepts a change
npm run server:demo # the demo with the Rack elevation panel, on Grafana 13.4, in place of the dev stack
npm run e2e:demo   # its Playwright test, against that server
npm run screenshots # screenshots of the catalog, from the dev stack running for ten minutes or more
```

Changes to `src/plugin.json` need a restart of the Grafana server. The server runs the oldest Grafana version the
plugin supports; set `GRAFANA_VERSION` to try another one.

## Project rules

- `src/data/`, `src/naming/` and `src/layout/` are pure functions, without React, DOM, state, theme or I/O, and tested
  with Jest. The components only draw what they compute.
- No `any`. Frames are typed with `DataFrame` and `Field` from `@grafana/data`.
- Colours, spacing and typography come from the Grafana theme; styles use Emotion with `useStyles2`. The colours of the
  values come from the standard field config only (colour scheme, value mappings, thresholds).
- Only the public API of `@grafana/data`, `@grafana/ui` and `@grafana/runtime`.
- Do not change anything in `.config/`: it belongs to `@grafana/create-plugin`, which updates it with
  `npx @grafana/create-plugin@latest update`, run by hand now and then in a pull request of its own (Dependabot
  updates the dependencies, not the scaffold). Extend the configurations from the files at the root instead, as
  `webpack.config.ts` does.
- The user documentation is `src/README.md`, the page of the plugin in the catalog. Its quick-start CSV is the
  `quick-start` fixture, and a test keeps them equal.

## Test data

- `tests/fixtures/` holds the reference data sets: one CSV per frame, in a directory when there are several, or a JSON of
  frames for the labelled series.
  They are made up, from the way each vendor names its interfaces, one per rule of the placement. All but
  `quick-start.csv` are written by `npm run fixtures`, `large.csv` with 24 switches and 1248 ports among them.
- `tests/fixtures/captures/` holds the interfaces of real devices, anonymised, written by `npm run capture` from a
  Prometheus or from `snmpbulkwalk`: see `scripts/capture-ports.mjs`. The rules that read interface names are checked
  against them. With `--frames`, it writes the labelled series as the panel receives them, from the DataFrame JSON that
  the inspector of a panel shows. Raw walks and frames stay in `captures/`, which git ignores. Those named `lab-` come
  from the simulated switches of [lab/](lab/README.md), which run the real system of the vendor.
- `npm run dashboards` writes the provisioned dashboards from the fixtures: `dashboard.json`, the placement, `data.json`,
  the states and the labelled series, `views.json`, the colours, the alerts and the links, and `navigation.json`, the
  highlight, the keyboard and the layouts, for the e2e tests; `live.json`, the Prometheus recipe on the metrics of
  `dev/exporter`; and `lab.json`, the switches of `lab/`. It also writes the dashboard to import of `examples/dashboards/`, and that of the demo stack, `dev/demo/demo.json`.
- Never edit the generated fixtures, `provisioning/dashboards/*.json`, `examples/dashboards/*.json` or `dev/demo/demo.json` by hand: change the scripts of `scripts/` and
  run them. The CI fails when the committed files differ from what the scripts write.

## Commit messages

[Conventional commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `perf:`,
`build:`, `ci:` or `chore:`, an optional scope, and a header of 100 characters at most. Commit messages and the code
carry no attribution to tools or assistants. `npm run hooks` installs the `commit-msg` hook of `.githooks/`, which
checks both; the CI checks every commit of a pull request again.

## Pull requests

Before opening one, run `npm run typecheck`, `npm run lint`, `npm run test:ci` and, for a change of the drawing or the
interactions, `npm run e2e` and `npm run e2e:visual`. Add a line to `CHANGELOG.md` under the next version. The CI also runs the full plugin
validator on the archive, as the review of the catalog does; to run it yourself, zip `dist` in a folder named after the
plugin id and run `npx -y @grafana/plugin-validator@latest -sourceCodeUri file://./ <archive>.zip`.

## Releases

1. Update `CHANGELOG.md`: version, date, changes grouped by type.
2. `npm version <major|minor|patch>`, then `git push origin main --follow-tags`.
3. The Release workflow builds the plugin with a provenance attestation, runs the plugin validator and creates a draft
   GitHub release. Review it and publish it.
4. Submit the archive and its SHA1 from the release on grafana.com, under My Plugins.
