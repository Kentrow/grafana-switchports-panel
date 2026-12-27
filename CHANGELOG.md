# Changelog

## Unreleased

- Skeleton of the plugin: panel, dev stack with Prometheus and a fake SNMP exporter, unit and e2e tests, CI.
- Front panel of each switch laid out from the interface names: stacks, chassis, cages, ports broken out, management
  port. The interfaces that are not drawn are listed in a corner of the panel.
- Layout options: Naming, Rows, Ports per group, Hidden interfaces and Show management port.
- UniFi switches, over SNMP and from UnPoller: aggregates named as ports, ports of the same name.
- Lab of simulated Nokia SR Linux switches, with containerlab.
