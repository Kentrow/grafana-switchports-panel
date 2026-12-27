# Switch ports panel for Grafana

[![CI](https://github.com/Kentrow/grafana-switchports-panel/actions/workflows/ci.yml/badge.svg)](https://github.com/Kentrow/grafana-switchports-panel/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/Kentrow/grafana-switchports-panel)](LICENSE)

The front panel of your switches, port by port, laid out from the interface names and coloured by link state or by any
metric. Data comes from any source that returns a table or labelled series.

- Stacks, chassis, uplink modules and broken out ports are placed without a setting.
- The colour shows the link, or any metric: load, speed, errors, PoE, VLAN. Active alerts put a badge on their port.
- A card on hover, data links on click, highlight of a port from a dashboard variable, keyboard navigation.

**Work in progress**: the panel is not published yet.

**[User documentation](src/README.md)**: it is also the page of the plugin in the Grafana catalog.

## Try it locally

Requirements: Node.js 24.5 or later, and Docker.

```bash
npm install
npm run build
docker compose up
```

Then open <http://localhost:3000> (anonymous access, no login) and the dashboards tagged `switch-ports`. Everything
comes from TestData and from the Prometheus and exporter containers of `docker-compose.yaml`: no account, no external
service.

`npm run server:demo` starts another dashboard instead, **From the rack to the port**: a rack of the
[Rack elevation](https://grafana.com/grafana/plugins/kentrow-rackelevation-panel/) panel, downloaded from the catalog, whose
switches open their front panel, and a list of alerts that lead to their port. It runs on Grafana 13.4.

## Example dashboards

[examples/dashboards](examples/dashboards) holds a dashboard to import into your own Grafana: the ports of NetBox with the
state that Prometheus gives.

## Feedback and contributing

Bugs and ideas are welcome in the [issues](https://github.com/Kentrow/grafana-switchports-panel/issues). To work on
the code, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[Apache 2.0](LICENSE)
