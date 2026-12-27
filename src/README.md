# Switch ports panel

The front panel of your switches, port by port, laid out from the interface names and coloured by link state or by any
metric.

**Work in progress**: the panel does not draw the ports yet.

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

## Feedback and contributing

Report bugs and ask for features in the [issues](https://github.com/Kentrow/grafana-switchports-panel/issues). To work
on the code, read [CONTRIBUTING.md](https://github.com/Kentrow/grafana-switchports-panel/blob/main/CONTRIBUTING.md).

## License

[Apache 2.0](https://github.com/Kentrow/grafana-switchports-panel/blob/main/LICENSE)
