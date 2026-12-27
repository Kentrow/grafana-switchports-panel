# Switch ports panel

The front panel of your switches, port by port, laid out from the interface names and coloured by link state or by any
metric.

**Work in progress**: the panel draws the ports at their place, with their state. The colours by value, the port card and
the alerts come next.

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
- With a range query, the last value counts. A series that stops before the others of its query is not monitored any
  more; when they all stop together, only an instant query tells it.

For [node_exporter](https://github.com/prometheus/node_exporter) on a Linux switch, query
`node_network_info{instance=~"$device"}`. The interface is in the label `device` and the states in the labels of the
metric: set **Series port label** to `device`, and in **Columns**, `status` to `operstate`, `admin_status` to
`adminstate`.

### Table

Only the name of the port is required. The columns are found by name, ignoring case, or chosen in the **Columns**
options.

| Column                               | Also found as                               | Use                                                                         |
| ------------------------------------ | ------------------------------------------- | --------------------------------------------------------------------------- |
| `port`                               | `ifName`, `interface`, `ifDescr`, `port_id` | Name of the interface, which gives its place                                |
| `device`                             | `instance`, `host`                          | Switch; without it, all the rows are one switch                             |
| `status`                             | `ifOperStatus`                              | State of the link                                                           |
| `admin_status`                       | `ifAdminStatus`, `enabled`                  | What the administrator wants                                                |
| `speed`                              | `ifHighSpeed`                               | Mbit/s; the fastest interface of a cage is drawn                            |
| `description`                        | `ifAlias`, `port_name`                      | Tells the ports that should be up, see **Expected up**                      |
| `type`                               | `ifType`                                    | Leaves out virtual interfaces; NetBox types also tell cages                 |
| `connector`                          | `ifConnectorPresent`                        | False leaves out an interface whose name gives no place                     |
| `mgmt_only`                          |                                             | True for the management port                                                |
| `expected`                           |                                             | True for a port that should be up, see **Expected up**                      |
| `ifDescr`                            |                                             | Second name, next to `ifName`: tells the aggregates that are named as ports |
| `member`, `module`, `number`, `lane` | `port_num` for `number`                     | Place of the port, instead of the one its name gives                        |

Give the `type` when you can: without it, a virtual interface with an unusual name is drawn as a port. In a table with a
time field, the latest row of each port counts.

### Inventory and states together

Next to a table, such as an inventory, the labelled series add their columns to its rows. A port is found by its `ifName`
or its `ifDescr`, so that `GigabitEthernet1/0/1` in the inventory meets `Gi1/0/1` in the series. The values of the table
come first, and the ports that only the series have are drawn too.

### UniFi

Over SNMP, keep `ifDescr` next to `ifName`, and give `ifType` for a USW-Flex-XG.

With [UnPoller](https://unpoller.com), query `unpoller_device_port_port_speed_bps`. UnPoller gives no link state: the
panel tells it from the speed. Set `dead_ports = true` in its Prometheus section: by default, it leaves out the ports
without link.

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

## Options

| Category | Option               | Default                                     | Effect                                                              |
| -------- | -------------------- | ------------------------------------------- | ------------------------------------------------------------------- |
| Data     | Ports frame          | auto                                        | Query or name of the table of the ports                             |
| Data     | Up values            | `up`, `1`, `true`, `active`, `connected`    | Status values that mean an active link                              |
| Data     | Fault values         | `err-disabled`, `errdisabled`, `fault`      | Status values that mean a fault                                     |
| Data     | Series device label  | `device`, `instance`, `host`                | Labels that name the switch of a series, the first one it has       |
| Data     | Series port label    | `ifName`, `ifDescr`, `interface`, `port_id` | Labels that name its port                                           |
| Columns  | One per column       | the names above                             | Field, or label, to read when it has another name                   |
| Layout   | Naming               | Auto                                        | How to read the names, when a whole switch is unclear               |
| Layout   | Rows                 | Auto                                        | One or two rows of ports                                            |
| Layout   | Ports per group      | 12                                          | Ports between two gaps, 0 for no gap                                |
| Layout   | Hidden interfaces    | none                                        | Names to leave out, `*` allowed                                     |
| Layout   | Show management port | on                                          | Draws the management port on the left                               |
| Display  | Expected up          | none                                        | Ports drawn in red without link: described ones, or `expected` ones |

## Feedback and contributing

Report bugs and ask for features in the [issues](https://github.com/Kentrow/grafana-switchports-panel/issues). To work
on the code, read [CONTRIBUTING.md](https://github.com/Kentrow/grafana-switchports-panel/blob/main/CONTRIBUTING.md).

## License

[Apache 2.0](https://github.com/Kentrow/grafana-switchports-panel/blob/main/LICENSE)
