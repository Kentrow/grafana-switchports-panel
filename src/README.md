# Switch ports panel

[![CI](https://github.com/Kentrow/grafana-switchports-panel/actions/workflows/ci.yml/badge.svg)](https://github.com/Kentrow/grafana-switchports-panel/actions/workflows/ci.yml)
[![Grafana](https://img.shields.io/badge/dynamic/json?logo=grafana&label=Grafana&color=F47A20&query=%24.dependencies.grafanaDependency&url=https%3A%2F%2Fraw.githubusercontent.com%2FKentrow%2Fgrafana-switchports-panel%2Fmain%2Fsrc%2Fplugin.json)](https://grafana.com/docs/grafana/latest/)
[![License](https://img.shields.io/github/license/Kentrow/grafana-switchports-panel)](https://github.com/Kentrow/grafana-switchports-panel/blob/main/LICENSE)

The front panel of your switches, port by port, laid out from the interface names and coloured by link state or by any
metric.

![A stack of three switches coloured by the load of its ports, with the card of a port in alert](https://raw.githubusercontent.com/Kentrow/grafana-switchports-panel/main/src/img/screenshot-stack.png)

The front panel comes from the data: when a variable goes from a switch of 48 ports to a stack of three, the drawing
follows, with nothing to draw by hand. The panel knows no data source; it reads tables and labelled series.

- Stacks, chassis, uplink modules, cages and ports broken out are placed from the interface names. A table corrects the
  models whose names do not tell enough.
- The link, the disabled ports, the faults and the ports that are not monitored are told apart, and never by colour alone.
- The colour shows any column: load, speed, errors, PoE power, VLAN. Thresholds, units, value mappings, data links and
  variables are the standard ones of Grafana.
- Active alerts put a badge on their port. The card of a port shows its columns, on hover and on focus.
- A dashboard variable highlights ports, and the arrow keys follow the front panel.
- What is not drawn is counted and listed in a corner of the panel, never dropped in silence.

![The PoE power of each port, with one member of the stack highlighted](https://raw.githubusercontent.com/Kentrow/grafana-switchports-panel/main/src/img/screenshot-poe.png)

## Requirements

- Grafana 12.4 or later.
- Any data source that returns a table or labelled series. No backend, nothing else to install.

## Quick start

1. Create a dashboard and add a visualization with the **TestData** data source.
2. Set **Scenario** to **CSV Content** and paste:

   ```csv
   device,port,status,admin_status,speed,description,vlan,value
   sw-hq-01,Gi1/0/1,up,up,1000,Reception,10,12
   sw-hq-01,Gi1/0/2,down,up,,,10,
   sw-hq-01,Gi1/0/3,down,down,,Spare,,
   sw-hq-01,Gi1/0/4,up,up,1000,Access point floor 1,20,64
   sw-hq-01,Te1/1/1,up,up,10000,Uplink sw-core-01,trunk,81
   ```

3. Pick the **Switch ports** visualization.

## Data

The panel reads a table with one row per port, labelled time series, or both.

### Prometheus

With the `if_mib` module of [snmp_exporter](https://github.com/prometheus/snmp_exporter), `ifOperStatus` alone draws the
front panel. Add the other queries for the disabled ports and the cages, all of them **Instant**, in **Time series**
format, without a transformation:

```promql
ifOperStatus{instance=~"$device"}
ifAdminStatus{instance=~"$device"}
ifHighSpeed{instance=~"$device"}
ifConnectorPresent{instance=~"$device"}
```

- Each metric is a column of the port that `ifName` names, on the switch that `instance` names. **Series port label** and
  **Series device label** choose other labels.
- The labels `ifDescr`, `ifAlias` and `ifType` fill their column when no metric does.
- The result of a calculation takes its name from the **Legend** of its query, `speed` for instance. Without one, it is
  `Value #` and the letter of the query.
- The alerts come with `ALERTS{instance=~"$device", alertstate="firing"}`, see [Alerts](#alerts).
- With a range query, the last value counts. A series that stops before the others of its query is not monitored any
  more; when they all stop together, only an instant query tells it.

For [node_exporter](https://github.com/prometheus/node_exporter) on a Linux switch, query
`node_network_info{instance=~"$device"}`. The interface is in the label `device` and the states in the labels of the
metric: set **Series port label** to `device`, and in **Columns**, `status` to `operstate`, `admin_status` to
`adminstate`. This was only checked on made up series, written from its source code.

Load of the busiest way, from 0 to 1, with `load` as **Legend**:

```promql
(
  rate(ifHCInOctets{instance=~"$device"}[5m]) > rate(ifHCOutOctets{instance=~"$device"}[5m])
  or rate(ifHCOutOctets{instance=~"$device"}[5m])
) * 8 / (ifHighSpeed{instance=~"$device"} * 1e6 > 0)
```

### PoE

The default configuration of snmp_exporter has no PoE. Add a module, here for its
[generator](https://github.com/prometheus/snmp_exporter/tree/main/generator), and scrape the switches with both,
`module: [if_mib, poe]`:

```yaml
modules:
  poe:
    walk:
      - POWER-ETHERNET-MIB::pethPsePortDetectionStatus
      - CISCO-POWER-ETHERNET-EXT-MIB::cpeExtPsePortPwrConsumption # Cisco only
```

The standard MIB numbers the ports by group and by index, without their `ifName`: the query builds the name again. On a
Catalyst whose ports are `Gi1/0/1`, the group is the member of the stack:

```promql
label_replace(
  label_join(pethPsePortDetectionStatus{instance=~"$device"},
    "place", "/0/", "pethPsePortGroupIndex", "pethPsePortIndex"),
  "ifName", "Gi$1", "place", "(.+)")
```

It draws a bolt on the ports that deliver power, and a red one on those in fault. This MIB has no power per port, only that
of the whole supply. Cisco gives it in milliwatts, with the same numbers. With `power` as **Legend**, the unit **Watt (W)**
in an override and `power` in **Colour fields**:

```promql
label_replace(
  label_join(cpeExtPsePortPwrConsumption{instance=~"$device"} / 1000 > 0,
    "place", "/0/", "pethPsePortGroupIndex", "pethPsePortIndex"),
  "ifName", "Gi$1", "place", "(.+)")
```

Each vendor chooses these numbers. They were checked with snmp_exporter 0.31 on a recording of a stack of three Catalyst
2960X, whose power was real and whose states were added by hand. On another model, compare a few ports first: `Gi` and
`/0/` are to be changed.

### Table

Only the name of the port is required. The columns are found by name, ignoring case, or chosen in the **Columns**
options.

| Column                               | Also found as                               | Use                                                                         |
| ------------------------------------ | ------------------------------------------- | --------------------------------------------------------------------------- |
| `port`                               | `ifName`, `interface`, `ifDescr`, `port_id` | Name of the interface, which gives its place                                |
| `device`                             | `instance`, `host`                          | Switch; without it, all the rows are one switch                             |
| `status`                             | `ifOperStatus`                              | State of the link                                                           |
| `admin_status`                       | `ifAdminStatus`, `enabled`                  | What the administrator wants                                                |
| `speed`                              | `ifHighSpeed`, `ifSpeed`                    | Mbit/s, or bit/s for `ifSpeed`; the fastest interface of a cage is drawn    |
| `description`                        | `ifAlias`, `port_name`                      | In the card; also tells the ports that should be up, see **Expected up**    |
| `value`                              |                                             | Gives the colour, see [Colours](#colours)                                   |
| `vlan`                               | `untagged_vlan`                             | Native or access VLAN                                                       |
| `poe_status`                         | `pethPsePortDetectionStatus`                | `3` draws a bolt, `4` and `6` a bolt in fault                               |
| `lag`                                |                                             | Aggregate that the port belongs to; `0` is none                             |
| `type`                               | `ifType`                                    | Leaves out virtual interfaces; NetBox types also tell cages                 |
| `connector`                          | `ifConnectorPresent`                        | False leaves out an interface whose name gives no place                     |
| `mgmt_only`                          |                                             | True for the management port                                                |
| `expected`                           |                                             | True for a port that should be up, see **Expected up**                      |
| `ifDescr`                            |                                             | Second name, next to `ifName`: tells the aggregates that are named as ports |
| `model`                              |                                             | Model of the switch, for the [layouts](#layouts) table                      |
| `member`, `module`, `number`, `lane` | `port_num` for `number`                     | Place of the port, instead of the one its name gives                        |

Any other column goes in the card of the port: an LLDP neighbour, a MAC address, a counter.

Give the `type` when you can: without it, a virtual interface with an unusual name is drawn as a port. In a table with a
time field, the latest row of each port counts.

### Inventory and states together

Next to a table, such as an inventory, the labelled series add their columns to its rows. A port is found by its `ifName`
or its `ifDescr`, so that `GigabitEthernet1/0/1` in the inventory meets `Gi1/0/1` in the series. The values of the table
come first, and the ports that only the series have are drawn too.

### NetBox

NetBox gives the ports, and the monitoring their state, in the same panel with the **Mixed** data source. The
[Infinity](https://grafana.com/grafana/plugins/yesoreyeram-infinity-datasource/) data source reads NetBox: set its URL,
with an `Authorization` header holding the API token, kept as a secure header, `Bearer nbt_<key>.<token>` since NetBox 4.5
and `Token <token>` before.

Add a query of type **GraphQL**, source **URL**, URL `https://netbox.example.com/graphql/`, parser **Backend**, and the
query:

```graphql
query {
  interface_list(
    filters: {
      device: { name: { regex: "^(${device:pipe})$" } }
      OR: { device: { virtual_chassis: { name: { regex: "^(${device:pipe})$" } } } }
    }
  ) {
    id
    name
    type
    enabled
    mgmt_only
    label
    description
    lag {
      name
    }
    untagged_vlan {
      vid
    }
    device {
      name
      device_type {
        model
      }
      virtual_chassis {
        name
      }
    }
  }
}
```

The members of a stack are switches of their own in NetBox, where the monitoring sees a single one. This root selector gives
them the name of their virtual chassis:

```text
$map(data.interface_list, function($i) { $merge([$i, { "switch": $i.device.virtual_chassis ? $i.device.virtual_chassis.name : $i.device.name }]) })
```

with the columns:

| Selector                   | As            | Type    |
| -------------------------- | ------------- | ------- |
| `switch`                   | `device`      | string  |
| `name`                     | `port`        | string  |
| `type`                     | `type`        | string  |
| `enabled`                  | `enabled`     | boolean |
| `mgmt_only`                | `mgmt_only`   | boolean |
| `label`                    | `label`       | string  |
| `description`              | `description` | string  |
| `lag.name`                 | `lag`         | string  |
| `untagged_vlan.vid`        | `vlan`        | string  |
| `device.device_type.model` | `model`       | string  |

Then add the [Prometheus](#prometheus) queries. The name of a switch, or of its virtual chassis, must be the `instance` of
its metrics. The names of the ports can be long in NetBox, `GigabitEthernet1/0/1`, and short in the metrics.

- NetBox returns 1000 ports at most, its `MAX_PAGE_SIZE`, without telling that there are more: choose a few switches with
  the variable.
- The colour, the speed and the load come from the series, the VLAN and the disabled ports from NetBox.

The [example dashboard][netbox-example] has these queries, a variable for the site, the role and the switch, and links to
NetBox. Checked on NetBox 4.7 with Infinity 4.1.

[netbox-example]: https://raw.githubusercontent.com/Kentrow/grafana-switchports-panel/main/examples/dashboards/switch-ports-netbox-prometheus.json

### Zabbix

The [Zabbix](https://grafana.com/grafana/plugins/alexanderzobnin-zabbix-app/) data source, from its version 6.13, gives a
table with a row per port. Its other queries give series without the name of the port.

Add a query of type **Multi-metric Table**, with the group, the host `/^($device)$/` and **Show Host column**, then:

- **Rows from** Item pattern, **Search by** Item Key, **Pattern** `/^net\.if\./`
- two tag columns: `port` from the tag `interface`, and `description` from the tag `description`
- these metric columns, by Item Key, with the aggregation Last:

| Column    | Pattern              |
| --------- | -------------------- |
| `status`  | `/^net\.if\.status/` |
| `type`    | `/^net\.if\.type/`   |
| `ifSpeed` | `/^net\.if\.speed/`  |
| `in`      | `/^net\.if\.in\[/`   |
| `out`     | `/^net\.if\.out\[/`  |

The values come as texts, which the states and the speed do not mind. To colour the ports by their traffic, add the
transformation **Convert field type**, `in` and `out` as **Number**, then a unit, a maximum and a colour scheme.

The problems are drawn as [alerts](#alerts), with a second query, of type **Problems**, and two transformations **Extract
fields** that apply to this query only:

1. **Source** `Problems`, **Format** JSON, **Replace all fields**, and the paths `hosts[0].name` as `device`, `name` as
   `alertname`, and `severity`.
2. **Source** `alertname`, **Format** RegExp, `/Interface (?<port>[^(]+)\(/`, which reads the port in the names that the
   templates of Zabbix give to the problems of an interface.

The severities are numbers there: set **Critical severities** to `4` and `5`, High and Disaster.

These keys and these tags are those of the SNMP templates of Zabbix. They leave out the ports that are disabled or not
present, which are drawn as empty places: change their macros `{$NET.IF.IFADMINSTATUS.NOT_MATCHES}` and
`{$NET.IF.IFOPERSTATUS.NOT_MATCHES}` to have them. Checked on Zabbix 7.0 with its template Cisco IOS by SNMP and the version
6.13 of the data source.

### LibreNMS

The [Infinity](https://grafana.com/grafana/plugins/yesoreyeram-infinity-datasource/) data source reads the API of LibreNMS:
set its URL, and an `X-Auth-Token` secure header holding an API token.

Add a query of type **JSON**, source **URL**, parser **Backend**, with the URL:

```text
https://librenms.example.com/api/v0/devices/$device/ports?columns=ifName,ifDescr,ifAlias,ifType,ifOperStatus,ifAdminStatus,ifSpeed,ifVlan,ifInOctets_rate,ifOutOctets_rate
```

the root selector:

```text
$map(ports, function($p) { $merge([$p, { "device": "$device" }]) })
```

and the columns:

| Selector                                                                            | As       | Type   |
| ----------------------------------------------------------------------------------- | -------- | ------ |
| `device`, `ifName`, `ifDescr`, `ifAlias`, `ifType`, `ifOperStatus`, `ifAdminStatus` | the same | string |
| `ifSpeed`                                                                           | the same | number |
| `ifVlan`                                                                            | `vlan`   | string |
| `ifInOctets_rate`                                                                   | `in`     | number |
| `ifOutOctets_rate`                                                                  | `out`    | number |

`in` and `out` are in bytes/s. The API gives the ports of one switch at a time: to see several, repeat the panel by the
variable.

A second query draws the active alerts. Its URL ends with `/api/v0/alerts`, its columns are `device`, `port`, `alertname` and
`severity`, all strings, and its root selector is:

```text
$append([], alerts.($a := $; details.rule.{ "device": $a.hostname, "port": ifName, "alertname": $a.name, "severity": $a.severity }))
```

The variable must hold the hostnames of LibreNMS. Checked on LibreNMS 26.12 with Infinity 4.1.

### UniFi

These two ways are only checked against made-up data, written after the names that the devices and UnPoller give.

Over SNMP, keep `ifDescr` next to `ifName`, and give `ifType` for a USW-Flex-XG.

With [UnPoller](https://unpoller.com), query `unpoller_device_port_port_speed_bps`. UnPoller gives no link state: the
panel tells it from the speed. Set `dead_ports = true` in its Prometheus section: by default, it leaves out the ports
without link.

### Alerts

A table with an `alertname` column, or series with an `alertname` label, such as `ALERTS` in Prometheus:

- `device` and `port` say where the alert is, as in the other data, and `severity` whether it is critical. The alerts that
  are only `pending` are left out.
- The port gets a badge with the number of its alerts, red when one is critical. It keeps the drawing of its state.
- An alert without a port, or on an interface that is not drawn such as an aggregate, is written next to the name of the
  switch. The alerts of the switches that are not in the panel are counted in the list of the corner.

## Colours

The colour of an active port is that of its value, with the thresholds, the colour scheme, the value mappings and the unit
of the standard options of Grafana.

- **Colour fields** lists the columns that give the colour: the first one that has a value for the port wins. A name of
  the [table above](#table) works too: `speed` finds `ifHighSpeed`. Without it, the column is `value`.
- A variable changes the view of the whole dashboard: create a custom variable `view` with the values
  `load, speed, vlan, poe_status`, and set **Colour fields** to `$view`.
- Give each column its own unit and thresholds with an override **Fields with name**. A colour scheme goes from the lowest
  to the highest value of the column, unless **Min** and **Max** are set.
- A text, or a VLAN, without value mappings has a colour per value. A port without link shows it as a band at its bottom:
  a free socket also has a VLAN.
- A port that is disabled or in fault keeps the drawing of its state.

## Card and links

The card shows what is known of the port under the pointer, or of the one that has the focus. **Card columns** chooses the
other columns it shows, and accepts a label of the series.

The data links of Grafana open on click, with the columns of the port, whatever the names of yours:

```text
/d/port-details?var-device=${__data.fields.device}&var-port=${__data.fields.port}
```

A single link is followed directly, several open a menu.

The name of a switch opens the data links that lead to the same place from all its ports, such as
`/d/switch?var-device=${__data.fields.device}`. In a table, an override **Fields with name** on its column gives it links of
its own.

### From a rack

With the [Rack elevation](https://grafana.com/grafana/plugins/kentrow-rackelevation-panel/) panel, which needs Grafana 13.2
or later, a click on a switch of the rack opens its front panel. Give the rack this data link:

```text
/d/switch-ports?var-device=${__data.fields.device}&var-port=$__all
```

It also works between two panels of one dashboard. `var-port=$__all` clears the highlight that the previous switch may have
left, when the variable `port` has the option **Include All**.

## Highlight

The ports that the dashboard variable `port` names get a thick border, and the others fade: a link to the dashboard with
`var-port=Gi1/0/24` lands on the port. A button above the switches clears it.

- A value is the name of a port, short or long, or `switch:port` when there are several switches: `sw-01:Gi1/0/24`.
- `*` stands for any characters: `Gi2/0/*` is the second member of a stack. The variable can have several values.
- A panel that has none of these ports stays as it is, and so does one where they all match, as with **All**.
- **Highlight variable** chooses another variable. Write it with its `$`, so that the panel follows its changes.

Under the pointer or the focus, a port of an aggregate marks the other members, on any member of the stack.

## Keyboard and screen readers

The ports are one stop in the tab order: the first one, then the last one you were on.

| Key            | Effect                                                                          |
| -------------- | ------------------------------------------------------------------------------- |
| Arrows         | Next port as it is drawn, through the lanes, the cages, the bands, the switches |
| Home, End      | First and last port of the row                                                  |
| Enter or Space | Opens the links of the port                                                     |
| Escape         | Closes the card or the menu                                                     |

The name of a switch that has links is a stop of its own. A screen reader says the name of each port, its state, its
description, its value and its alerts.

## States

| State             | When                                                        | Drawing                |
| ----------------- | ----------------------------------------------------------- | ---------------------- |
| Link up           | `status` is one of the **Up values**                        | Green                  |
| No link           | Any other status                                            | Neutral outline        |
| Disabled          | `admin_status` is `2`, `down`, `false` or `disabled`        | Grey, crossed by a bar |
| Fault             | `status` is one of the **Fault values**                     | Red, with a corner     |
| No link, expected | No link, nor module, on a port that **Expected up** aims at | Thick red outline      |
| No module         | `status` is `6` or `notPresent`                             | Dotted outline         |
| Not monitored     | No status, or `3` (`testing`) or `4` (`unknown`)            | Dashed outline         |

A port without link is not red: a free socket is normal. IF-MIB does not tell a port in fault, which looks free: only a
source that gives the status as text, such as `err-disabled`, does.

Next to the name of each switch, the summary counts the active ports, the free ones, without link or without module, and
those in alert.

## Placement

The names of all the interfaces of a switch are read together: `Ethernet49/1` is a lane next to `Ethernet48`, and a port
of module 49 next to `Ethernet49/48`.

- Each member of a stack, and each module of a chassis, is a band.
- Over 12 ports, a band has two rows: the first port on top, the next one below.
- The cages are on the right. A port broken out is drawn in its cage, divided into lanes.
- A missing number leaves an empty place, so that port 24 stays where it is.
- Several names of the same cage (`Gi1/1/1`, `Te1/1/1`) are drawn once: the active one, else the fastest.
- A name that gives no place goes under **Unplaced**.

Nothing disappears silently: the icon in the corner lists what is not drawn, and warns when something is wrong.

### Layouts

When the names are not enough, a second table gives the blocks of ports, one per row, from left to right. The panel finds
it by its columns `first` and `last`:

```text
model,module,first,last,rows,order,media,step
S5248F,,0,47,2,column,cage,1
S5248F,,48,76,2,column,cage,4
```

| Column            | Default                                                                    | Use                                                                               |
| ----------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `device`, `model` | every switch                                                               | Switch, or model from the `model` column of the ports; the switch wins            |
| `module`          | the main one                                                               | Module that the numbers belong to, on each member of a stack                      |
| `first`, `last`   | required                                                                   | Numbers of the first and of the last port; every place is drawn                   |
| `rows`            | 2 when a block of the module has more than 12 ports, else 1                | Rows of the block                                                                 |
| `order`           | `column`                                                                   | `column`: the second port is below the first one. `row`: it is on its right       |
| `media`           | from the types, else `cage` for a small module and `copper` for the others | `copper` or `cage`                                                                |
| `step`            | 1                                                                          | Numbers between two ports, when they count the lanes: those between are the lanes |

A port out of the blocks of its module is drawn on their right, with a warning.

SONiC numbers the ports by their lanes: `Ethernet0`, `Ethernet4`, `Ethernet8`. The panel sees it alone when every port goes
by 4 or by 8. When some are broken out, or go one by one, give their blocks with a `step`. This was only checked on made up ports, from the
public port tables of SONiC.

## Options

| Category     | Option               | Default                                     | Effect                                                              |
| ------------ | -------------------- | ------------------------------------------- | ------------------------------------------------------------------- |
| Data         | Ports frame          | auto                                        | Query or name of the table of the ports                             |
| Data         | Alerts frame         | auto                                        | Query or name of the alerts                                         |
| Data         | Layouts frame        | auto                                        | Query or name of the table of the [layouts](#layouts)               |
| Data         | Critical severities  | `critical`                                  | Severities drawn in red                                             |
| Data         | Up values            | `up`, `1`, `true`, `active`, `connected`    | Status values that mean an active link                              |
| Data         | Fault values         | `err-disabled`, `errdisabled`, `fault`      | Status values that mean a fault                                     |
| Data         | Series device label  | `device`, `instance`, `host`                | Labels that name the switch of a series, the first one it has       |
| Data         | Series port label    | `ifName`, `ifDescr`, `interface`, `port_id` | Labels that name its port                                           |
| Data         | Colour fields        | `value`                                     | Columns that give the colour, variables accepted                    |
| Columns      | One per column       | the names above                             | Field, or label, to read when it has another name                   |
| Layout       | Naming               | Auto                                        | How to read the names, when a whole switch is unclear               |
| Layout       | Rows                 | Auto                                        | One or two rows of ports                                            |
| Layout       | Ports per group      | 12                                          | Ports between two gaps, 0 for no gap                                |
| Layout       | Hidden interfaces    | none                                        | Names to leave out, `*` allowed                                     |
| Layout       | Show management port | on                                          | Draws the management port on the left                               |
| Display      | Devices              | all                                         | Switches to draw, in this order; variables and `*` accepted         |
| Display      | Port size            | auto                                        | Side of a port, from 12 to 64 pixels; auto fills the width          |
| Display      | Expected up          | none                                        | Ports drawn in red without link: described ones, or `expected` ones |
| Display      | Label template       | none                                        | Replaces the label: `{number} {vlan}`, `{value}` for the colour     |
| Display      | Port label           | Number                                      | Number, value, VLAN or nothing, where it fits                       |
| Display      | Show summary         | on                                          | Active and free ports, and those in alert, next to the name         |
| Display      | Show legend          | on                                          | Ports by state, and key of the colours                              |
| Interactions | Highlight variable   | `$port`                                     | Variable whose ports are highlighted, `*` allowed                   |
| Interactions | Tooltip              | on                                          | Card of the port on hover and on focus                              |
| Interactions | Card columns         | all                                         | Other columns of the card, in this order                            |

## Feedback and contributing

Report bugs and ask for features in the [issues](https://github.com/Kentrow/grafana-switchports-panel/issues). To work
on the code, read [CONTRIBUTING.md](https://github.com/Kentrow/grafana-switchports-panel/blob/main/CONTRIBUTING.md).

## License

[Apache 2.0](https://github.com/Kentrow/grafana-switchports-panel/blob/main/LICENSE)
