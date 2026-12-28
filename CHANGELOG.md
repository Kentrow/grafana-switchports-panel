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
- Layouts table, for the ports that the names do not place as on the front panel: blocks by switch, model and module, with
  their rows, their order, copper or cages, and a step for the numbers that count lanes. Option Layouts frame.
- SONiC switches whose ports all go by 4 or by 8 are read without a table.
- Highlight of the ports that a dashboard variable names, with wildcards and a button to clear it. Option Highlight
  variable.
- A port of an aggregate marks the other members, on hover and on focus.
- Keyboard: the ports are one stop in the tab order, the arrow keys follow the front panel, Enter opens the links and
  Escape closes the card. The name of a port for the screen readers has its description and its value.
- Links on the name of a switch: those of its column, and those that lead to the same place from all its ports.
- Options Devices, for the switches to draw and their order, and Port size.
- The card of a port is no longer cut in a low panel.
- PoE recipe for snmp_exporter: the state of the ports, and the power that Cisco gives.
- NetBox recipe, with an example dashboard to import: the ports, their type and their VLAN from NetBox, their state from
  Prometheus, and the members of a stack drawn as one switch.
- The card no longer repeats the name of a port as its full name.
- A column `ifSpeed`, in bit/s, gives the speed of the ports.
- Zabbix recipe: a table of the ports, and the problems as alerts.
- LibreNMS recipe: the ports of a switch and its active alerts, from its API.
- Demo stack with the Rack elevation panel: from the rack to the switch, then from an alert to its port.
- Options of a wrong shape, edited by hand in the panel JSON, take their defaults instead of breaking the panel. A
  highlight variable written without its `$` gets it.
