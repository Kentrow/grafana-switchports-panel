# Changelog

## Unreleased

- Skeleton of the plugin: panel, dev stack with Prometheus and a fake SNMP exporter, unit and e2e tests, CI.
- Front panel of each switch laid out from the interface names: stacks, chassis, cages, ports broken out, management
  port. The interfaces that are not drawn are listed in a corner of the panel.
- Layout options: Naming, Rows, Ports per group, Hidden interfaces and Show management port.
- UniFi switches, over SNMP and from UnPoller: aggregates named as ports, ports of the same name.
- Lab of simulated Nokia SR Linux switches, with containerlab.
- Labelled time series, from Prometheus or another source, without a transformation: the ports are made from the series
  themselves, or the series fill the table of an inventory. Options Ports frame, Series device label, Series port label
  and Columns.
- Table with a time: the latest row of each port.
- States of a port: link up, no link, disabled by the administrator, fault, expected up, no module, not monitored.
  Options Fault values and Expected up.
- Metrics of UnPoller without a transformation: the link is told from the speed.
- Colour of the ports by any column, with the thresholds, colour schemes and value mappings of Grafana, or a colour per
  VLAN. Option Colour fields, which accepts a variable.
- Active alerts, from a table or from the ALERTS series of Prometheus: a badge on the port, red when one is critical. A
  port that an alert names keeps its state. Options Alerts frame and Critical severities.
- PoE: a bolt on the ports that deliver power, in red and struck through on those in fault.
- Card of a port on hover: state, description, speed, value, VLAN, PoE, aggregate, alerts, and the other columns. Options
  Tooltip and Card columns, which also accepts the labels of the series.
- Data links of Grafana on the ports, with the columns of the port: one is followed on click, several open a menu.
- Legend, with the ports by state and the key of the colours, and summary next to the name of each switch: active ports,
  free ones and ports in alert, then the alerts that no port shows. Options Show legend and Show summary.
- Options Port label and Label template: the number, the value, the VLAN, or any column of the port.
