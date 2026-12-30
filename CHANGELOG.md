# Changelog

## 1.0.1 (2026-12-30)

First signed version.

### Fixed

- The card stays on its port when a refresh adds, removes or reorders the rows of the data. It described the port that had
  taken the row.
- The keyboard focus stays on its port too when the port is drawn at another place, such as when a member of a stack goes.

## 1.0.0 (2026-12-28)

First version of the panel: the front panel of your switches, port by port, laid out from the interface names.

### Front panel

- Stacks, chassis, uplink modules, cages, ports broken out and management ports, placed from the names that Cisco, Arista,
  Aruba, Juniper, Nokia, Cumulus Linux, SONiC, Fortinet, UniFi and others give to their interfaces.
- A table of layouts for the models whose names do not tell enough: blocks by switch, model and module.
- Several switches in a panel, with their links and a summary of their ports next to their name.
- The interfaces that are not drawn, such as VLANs and aggregates, are listed in a corner of the panel, as is any doubt
  about the reading of the names.

### Data

- Labelled time series, such as those of snmp_exporter, without a transformation: `ifOperStatus` alone draws a switch.
- A table with a row per port, from any data source, alone or with labelled series that fill its columns.
- Recipes for Prometheus and snmp_exporter, PoE, node_exporter, UnPoller, NetBox, Zabbix and LibreNMS, with a dashboard to
  import for NetBox. The documentation says what each one was checked on.

### States and colours

- Link up, no link, disabled, in fault, expected up, without module or not monitored, never told by the colour alone.
- Colour by any column: load, speed, errors, PoE power or VLAN, with the thresholds, colour schemes, units and value
  mappings of Grafana. A dashboard variable can choose the column.
- A bolt on the ports that deliver PoE, and a badge on those with active alerts.

### Interactions

- Card of a port on hover and on focus, data links on click, and the other members of an aggregate marked.
- Ports highlighted by a dashboard variable.
- Keyboard, whose arrow keys follow the front panel, and names of the ports for the screen readers.
