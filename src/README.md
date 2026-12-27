# Switch ports panel

The front panel of your switches, port by port, laid out from the interface names and coloured by link state or by any
metric.

**Work in progress**: the panel draws the ports at their place. The colours, the port card, the alerts and the labelled
series come next.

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

One row per port, in one table. Only the name of the port is required. The columns are found by name, ignoring case.

| Column                               | Also found as                               | Use                                                                         |
| ------------------------------------ | ------------------------------------------- | --------------------------------------------------------------------------- |
| `port`                               | `ifName`, `interface`, `ifDescr`, `port_id` | Name of the interface, which gives its place                                |
| `device`                             | `instance`, `host`                          | Switch; without it, all the rows are one switch                             |
| `status`                             | `ifOperStatus`                              | Decides between interfaces of the same place                                |
| `speed`                              | `ifHighSpeed`                               | Same, when no link is active; Mbit/s                                        |
| `type`                               | `ifType`                                    | Leaves out virtual interfaces; NetBox types also tell cages                 |
| `connector`                          | `ifConnectorPresent`                        | False leaves out an interface whose name gives no place                     |
| `mgmt_only`                          |                                             | True for the management port                                                |
| `ifDescr`                            |                                             | Second name, next to `ifName`: tells the aggregates that are named as ports |
| `member`, `module`, `number`, `lane` | `port_num` for `number`                     | Place of the port, instead of the one its name gives                        |

Give the `type` when you can: without it, a virtual interface with an unusual name is drawn as a port.

### UniFi

Over SNMP, keep `ifDescr` next to `ifName`, and give `ifType` for a USW-Flex-XG.

With [UnPoller](https://unpoller.com), the panel finds `port_id` and `port_num`, and takes the switch from `name`. Set
`dead_ports = true` in the Prometheus section of UnPoller: by default, it leaves out the ports without link.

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

| Category | Option               | Default                                  | Effect                                                |
| -------- | -------------------- | ---------------------------------------- | ----------------------------------------------------- |
| Data     | Up values            | `up`, `1`, `true`, `active`, `connected` | Status values that mean an active link                |
| Layout   | Naming               | Auto                                     | How to read the names, when a whole switch is unclear |
| Layout   | Rows                 | Auto                                     | One or two rows of ports                              |
| Layout   | Ports per group      | 12                                       | Ports between two gaps, 0 for no gap                  |
| Layout   | Hidden interfaces    | none                                     | Names to leave out, `*` allowed                       |
| Layout   | Show management port | on                                       | Draws the management port on the left                 |

## Feedback and contributing

Report bugs and ask for features in the [issues](https://github.com/Kentrow/grafana-switchports-panel/issues). To work
on the code, read [CONTRIBUTING.md](https://github.com/Kentrow/grafana-switchports-panel/blob/main/CONTRIBUTING.md).

## License

[Apache 2.0](https://github.com/Kentrow/grafana-switchports-panel/blob/main/LICENSE)
