# Lab

Simulated switches that run the real network system of a vendor, with [containerlab](https://containerlab.dev). They
give the panel what a made-up data set cannot: the names, the states and the SNMP answers that the vendor chose. They
do not replace the captures of real devices, which alone have stacks, uplink modules and optics.

| Topology         | Switches                                 | Image                                | Memory |
| ---------------- | ---------------------------------------- | ------------------------------------ | ------ |
| `nokia.clab.yml` | 7220 IXR-D2L (`leaf`), IXR-D3L (`spine`) | Public, x86-64 and arm64, no license | 4 GB   |

`leaf` has most of the states of a port: links up, a free port, a port shut by the administrator, a cage broken out
into four lanes, an aggregate of two uplinks, and virtual interfaces.

## Run it

```bash
npm run build
containerlab deploy -t lab/nokia.clab.yml   # or lab/clab.sh deploy -t nokia.clab.yml, without installing containerlab
docker compose -f docker-compose.yaml -f docker-compose.lab.yaml up -d
```

The switches take one to four minutes to start. Then open <http://localhost:3000/d/switch-ports-lab>.

On macOS, use `lab/clab.sh`. When it stops on `/proc/modules: no such file or directory`, the kernel of the Docker
machine has no loadable modules, which containerlab 0.83.0 does not accept: set `CLAB_IMAGE` to a later version.

## Play with it

```bash
docker exec clab-switchports-leaf sr_cli -ec 'set / interface ethernet-1/51 admin-state disable'
```

## Capture it

```bash
npm run capture -- --prometheus http://localhost:9090 --instance leaf --as lab-nokia-ixr-d2l
```

The captures of the lab start with `lab-` in `tests/fixtures/captures/`. The CI replays them: it never runs the lab,
since most vendors do not allow their images to be shared.

## Stop it

```bash
docker compose -f docker-compose.yaml -f docker-compose.lab.yaml rm -sf snmp-exporter
docker compose up -d
containerlab destroy -t lab/nokia.clab.yml --cleanup   # or lab/clab.sh destroy -t nokia.clab.yml --cleanup
```
