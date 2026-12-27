// Writes the generated fixtures of tests/fixtures. Deterministic: the CI fails when the committed files differ from what
// this script writes. Run with `npm run fixtures`.
// - large.csv: 24 switches of 48 copper ports and 4 cages, for the performance budgets.
// - The others are made-up switches, each for a rule of the placement, with names seen on real ones. The captures of
//   real devices are apart, in tests/fixtures/captures.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Small seeded random generator (mulberry32): the same numbers on every run. */
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const next = random(42);
const rows = ['device,port,status,admin_status,speed,vlan,value'];
for (let s = 1; s <= 24; s++) {
  const device = `sw-${String(s).padStart(2, '0')}`;
  const ports = [
    ...Array.from({ length: 48 }, (_, i) => ({ name: `Gi1/0/${i + 1}`, speed: 1000 })),
    ...Array.from({ length: 4 }, (_, i) => ({ name: `Te1/1/${i + 1}`, speed: 10000 })),
  ];
  for (const { name, speed } of ports) {
    const draw = next();
    const load = Math.round(next() * 100);
    const vlan = 10 * (1 + Math.floor(next() * 4));
    const state = draw < 0.65 ? 'up,up' : draw < 0.92 ? 'down,up' : 'down,down';
    rows.push(`${device},${name},${state},${draw < 0.65 ? speed : ''},${vlan},${draw < 0.65 ? load : ''}`);
  }
}
writeFileSync(join(ROOT, 'tests', 'fixtures', 'large.csv'), `${rows.join('\n')}\n`);

/** Ports from-to of a prefix, with their speed. */
const span = (prefix, from, to, speed) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ name: `${prefix}${from + i}`, speed }));
/** The same ports broken out into lanes from-to, after a separator. */
const lanes = (ports, separator, from, to, speed) =>
  ports.flatMap(({ name }) => span(`${name}${separator}`, from, to, speed));
const VIRTUAL = 53;
const virtual = (...names) => names.map((name) => ({ name, type: VIRTUAL, connector: 2 }));

/** Devices to a CSV of IF-MIB values. A status may be given; the others are drawn, two links out of three up. */
function writeSwitches(file, devices, seed) {
  const draw = random(seed);
  const lines = ['device,port,status,speed,type,connector'];
  for (const [device, interfaces] of Object.entries(devices)) {
    for (const { name, speed = '', type = 6, connector = 1, status = draw() < 0.65 ? 1 : 2 } of interfaces) {
      lines.push([device, name, status, speed, type, connector].join(','));
    }
  }
  writeFileSync(join(ROOT, 'tests', 'fixtures', `${file}.csv`), `${lines.join('\n')}\n`);
}

const management = (name) => ({ name, speed: 1000 });

writeSwitches(
  'stack',
  {
    'sw-stack-01': [
      management('Gi0/0'),
      ...[1, 2, 3].flatMap((m) => [...span(`Gi${m}/0/`, 1, 48, 1000), ...span(`Te${m}/1/`, 1, 4, 10000)]),
      ...virtual('Vl1', 'Vl10', 'Po1', 'StackPort1', 'StackSub-St1-1'),
    ],
  },
  1
);

writeSwitches(
  'chassis',
  {
    'sw-core-01': [management('mgmt0'), ...[1, 2, 3, 4].flatMap((m) => span(`Ethernet${m}/`, 1, 48, 10000))],
    // The supervisors in the middle have a few ports of their own.
    'sw-core-02': [
      ...span('Gi1/', 1, 48, 1000),
      ...span('Te2/', 1, 4, 10000),
      ...span('Te3/', 1, 4, 10000),
      ...span('Gi4/', 1, 48, 1000),
    ],
  },
  2
);

writeSwitches(
  'breakout',
  {
    'nx-os': [
      management('mgmt0'),
      ...span('Ethernet1/', 1, 48, 25000),
      ...lanes(span('Ethernet1/', 49, 50), '/', 1, 4, 25000),
      ...span('Ethernet1/', 51, 54, 100000),
    ],
    eos: [
      management('Management1'),
      ...span('Ethernet', 1, 48, 25000),
      ...lanes(span('Ethernet', 49, 50), '/', 1, 4, 25000),
      ...lanes(span('Ethernet', 51, 54), '/', 1, 1, 100000),
    ],
    junos: [
      management('em0'),
      ...span('xe-0/0/', 0, 47, 10000),
      ...lanes(span('xe-0/0/', 48, 49), ':', 0, 3, 10000),
      ...span('et-0/0/', 50, 53, 40000),
    ],
    'aos-cx': [
      management('mgmt'),
      ...span('1/1/', 1, 48, 25000),
      ...span('1/1/', 49, 52, 100000),
      ...lanes(span('1/1/', 49, 52), ':', 1, 4).map((lane) => ({ ...lane, status: 2 })),
    ],
    cumulus: [
      management('eth0'),
      ...span('swp', 1, 28, 100000),
      ...lanes(span('swp', 29, 32), 's', 0, 3, 25000),
      ...virtual('lo', 'bridge', 'bond1', 'peerlink.4094'),
    ],
  },
  3
);

writeSwitches(
  'zero-based',
  {
    'ex-access-01': [
      management('me0'),
      ...span('ge-0/0/', 0, 47, 1000),
      ...lanes(span('ge-0/0/', 0, 47), '.', 0, 0).map(({ name }) => ({ name, type: VIRTUAL, connector: 2 })),
      ...span('xe-0/1/', 0, 3, 10000),
      ...virtual('irb', 'lo0', 'vcp-255/1/0'),
    ],
  },
  4
);

writeSwitches(
  'shared-cages',
  {
    'sw-access-01': [
      ...span('Gi1/0/', 1, 24, 1000),
      ...span('Gi1/1/', 1, 4, 1000).map((port, i) => ({ ...port, status: i === 1 ? 1 : 2 })),
      ...span('Te1/1/', 1, 8, 10000).map((port, i) => ({ ...port, status: i === 0 ? 1 : 2 })),
      ...span('Fo1/1/', 1, 2, 40000).map((port) => ({ ...port, status: 2 })),
    ],
  },
  5
);

writeSwitches(
  'restarted-numbers',
  {
    'catalyst-3560': [...span('Fa0/', 1, 48, 100), ...span('Gi0/', 1, 4, 1000)],
    'catalyst-2960s': [...span('Gi1/0/', 1, 48, 1000), ...span('Te1/0/', 1, 2, 10000)],
    mikrotik: [...span('ether', 1, 24, 1000), ...span('sfp-sfpplus', 1, 4, 10000)],
  },
  6
);

writeSwitches(
  'noise',
  {
    'sw-noise-01': [
      ...span('Gi1/0/', 1, 6, 1000),
      // 7 to 10 are missing, 12 is given twice.
      ...span('Gi1/0/', 11, 24, 1000),
      { name: 'Gi1/0/12', speed: 1000 },
      // Real ports without their module: no connector, and not present.
      ...span('Te1/1/', 1, 2, 10000).map((port) => ({ ...port, connector: 2, status: 6 })),
      ...virtual('Vlan1', 'Vl10', 'Loopback0', 'Port-channel1', 'Po2', 'Tunnel5', 'Null0', 'lag1', 'irb'),
      { name: 'Uplink to core' },
      { name: 'Gi1/2/3/4/5' },
    ],
  },
  7
);

const FIXTURES = join(ROOT, 'tests', 'fixtures');
const write = (file, lines) => writeFileSync(join(FIXTURES, `${file}.csv`), `${lines.join('\n')}\n`);

// UniFi and EdgeSwitch switches over SNMP: the aggregates are named as ports, only ifDescr tells them apart. There is no
// type here, as in the metrics of snmp_exporter without ifType_info.
const fastpath = (device, ports, aggregates) => [
  ...Array.from(
    { length: ports },
    (_, i) => `${device},0/${i + 1},Slot: 0 Port: ${i + 1} Gigabit - Level,${1 + (i % 2)}`
  ),
  `${device},CPU Interface:  5/1,CPU Interface for Slot: 5 Port: 1,1`,
  ...Array.from({ length: aggregates }, (_, i) => `${device},3/${i + 1},Link Aggregate ${i + 1},2`),
];
write('fastpath', ['instance,ifName,ifDescr,ifOperStatus', ...fastpath('usw-8', 8, 16), ...fastpath('usw-48', 52, 16)]);

// UniFi switches as UnPoller gives them: free port names, two of them the same, and no row for the ports without link.
const UNPOLLER = {
  'USW Rack': { 1: 'Uplink', 2: 'NAS', 3: 'AP 2', 4: 'AP 1', 5: 'Unused', 6: 'Unused', 9: 'Camera 12', 25: 'SFP+ 1' },
  'SW-10234': { 1: 'Port 1', 2: 'Port 2', 8: 'Port 8' },
};
write('unpoller', [
  'instance,name,port_id,port_num,port_name',
  ...Object.entries(UNPOLLER).flatMap(([device, ports]) =>
    Object.entries(ports).map(([n, name]) => `unpoller:9130,${device},${device} Port ${n},${n},${name}`)
  ),
]);

// Every state of a port, on a port, a cage and a lane. The status is that of IF-MIB, or a text for a fault.
const STATES = [
  ['Gi1/0/1', 'up', 'up', '', 'Reception'],
  ['Gi1/0/2', 'down', 'up', '', ''],
  ['Gi1/0/3', 'down', 'down', '', 'Spare'],
  ['Gi1/0/4', 'err-disabled', 'up', '', 'Meeting room'],
  ['Gi1/0/5', 'down', 'up', 'true', 'Access point floor 1'],
  ['Gi1/0/6', '', '', '', ''],
  ...Array.from({ length: 18 }, (_, i) => [`Gi1/0/${i + 7}`, i % 3 ? 'up' : 'down', 'up', '', '']),
  ['Te1/1/1', 'notPresent', 'up', '', ''],
  ['Te1/1/2/1', 'up', 'up', '', ''],
  ['Te1/1/2/2', 'down', 'up', '', ''],
  ['Te1/1/2/3', 'down', 'down', '', ''],
  ['Te1/1/2/4', 'err-disabled', 'up', '', ''],
  ['Te1/1/3', 'notPresent', 'up', 'true', 'Uplink sw-core-01'],
  ['Te1/1/4', 'up', 'up', 'true', 'Uplink sw-core-02'],
  ['Uplink to core', 'err-disabled', 'up', '', ''],
];
write('states', [
  'device,port,status,admin_status,expected,description',
  ...STATES.map((s) => ['sw-01', ...s].join(',')),
]);

/** Labelled series as Prometheus gives them, one per frame. Without a metric, the result of a calculation. */
const time = { name: 'Time', type: 'time' };
const AT = Date.UTC(2026, 11, 27, 12);
const seriesFrame = (refId, metric, labels, value, legend) => ({
  schema: {
    refId,
    meta: { type: 'numeric-multi' },
    fields: [
      time,
      {
        name: metric ?? 'Value',
        type: 'number',
        labels: metric ? { __name__: metric, ...labels } : labels,
        config: legend ? { displayNameFromDS: legend } : {},
      },
    ],
  },
  data: { values: [[AT], [value]] },
});
const writeFrames = (file, frames) =>
  writeFileSync(
    join(FIXTURES, `${file}.json`),
    `{"frames":[\n${frames.map((f) => JSON.stringify(f)).join(',\n')}\n]}\n`
  );

// A Linux switch seen by node_exporter: the interface is in the label device and the machine in instance, and the info
// metric tells the states in its labels.
const LINUX = [
  ['eth0', 'up', 'up', 1000],
  ...Array.from({ length: 28 }, (_, i) => [`swp${i + 1}`, i % 4 ? 'up' : 'down', 'up', i % 4 ? 100000 : 0]),
  ...[29, 30].flatMap((n) => [0, 1, 2, 3].map((l) => [`swp${n}s${l}`, l ? 'up' : 'down', 'up', l ? 25000 : 0])),
  ['swp31', 'down', 'down', 0],
  ['swp32', 'lowerlayerdown', 'up', 0],
  ['lo', 'unknown', 'up', 0],
  ['bond1', 'up', 'up', 50000],
  ['bridge', 'up', 'up', 0],
];
writeFrames('node-exporter', [
  ...LINUX.map(([device, operstate, adminstate]) =>
    seriesFrame(
      'A',
      'node_network_info',
      {
        adminstate,
        device,
        ifalias: device === 'swp2' ? 'Server 1' : '',
        instance: 'leaf01:9100',
        job: 'node',
        operstate,
      },
      1
    )
  ),
  ...LINUX.map(([device, , , speed]) =>
    seriesFrame('B', undefined, { device, instance: 'leaf01:9100', job: 'node' }, speed, 'speed')
  ),
]);

// An inventory as NetBox gives it, with the long names, and the states in the series of snmp_exporter, short names. The
// inventory does not know the last cage, and the switch does not answer for port 24.
const long = (n) => (n <= 24 ? `GigabitEthernet1/0/${n}` : `TenGigabitEthernet1/1/${n - 24}`);
const short = (n) => (n <= 24 ? `Gi1/0/${n}` : `Te1/1/${n - 24}`);
const numbers = Array.from({ length: 28 }, (_, i) => i + 1);
const netbox = numbers.slice(0, 27);
const labelsOf = (n) => ({
  ifDescr: long(n),
  ifIndex: String(10100 + n),
  ifName: short(n),
  instance: 'sw-hq-02',
  job: 'snmp',
});
writeFrames('inventory', [
  {
    schema: {
      refId: 'netbox',
      fields: ['device', 'port', 'type', 'enabled', 'mgmt_only', 'description'].map((name) => ({
        name,
        type: ['enabled', 'mgmt_only'].includes(name) ? 'boolean' : 'string',
      })),
    },
    data: {
      values: [
        ['sw-hq-02', ...netbox.map(() => 'sw-hq-02')],
        ['GigabitEthernet0/0', ...netbox.map(long)],
        ['1000base-t', ...netbox.map((n) => (n <= 24 ? '1000base-t' : '10gbase-x-sfpp'))],
        [true, ...netbox.map((n) => n % 9 !== 0)],
        [true, ...netbox.map(() => false)],
        ['', ...netbox.map((n) => (n % 4 === 1 ? `Desk ${n}` : ''))],
      ],
    },
  },
  ...numbers
    .filter((n) => n !== 24)
    .map((n) => seriesFrame('ifOperStatus', 'ifOperStatus', labelsOf(n), n % 3 && n % 9 ? 1 : 2)),
  ...numbers
    .filter((n) => n !== 24)
    .map((n) => seriesFrame('ifHighSpeed', 'ifHighSpeed', labelsOf(n), n % 3 && n % 9 ? (n <= 24 ? 1000 : 10000) : 0)),
]);

// An access switch with everything that a view can colour: the load, the speed, the VLAN and the PoE state. The ports
// without link have a VLAN, a speed of 0 and no load; the last port and an uplink are disabled.
const VIEW_VLANS = ['10', '10', '10', '20', '20', '30'];
const VIEW_LOADS = [0.02, 0.12, 0.31, 0.56, 0.07, 0.83, 0.44];
const viewPort = (i) => {
  const [up, admin] = [i % 5 !== 3 && i !== 23, i !== 23];
  const poe = !admin ? 1 : i === 8 ? 4 : up && i % 3 === 0 ? 3 : 2;
  return [
    ...[`Gi1/0/${i + 1}`, up ? 'up' : 'down', admin ? 'up' : 'down', up ? (i % 7 === 5 ? 100 : 1000) : 0],
    ...[up ? VIEW_LOADS[i % VIEW_LOADS.length] : '', VIEW_VLANS[i % VIEW_VLANS.length], poe],
    ...[i % 4 === 0 ? `Desk ${i + 1}` : '', '', ''],
  ];
};
write('views', [
  'device,port,status,admin_status,speed,load,vlan,poe_status,description,lag,lldp_neighbour',
  ...[
    ...Array.from({ length: 24 }, (_, i) => viewPort(i)),
    ['Te1/1/1', 'up', 'up', 10000, 0.61, 'trunk', '', 'Uplink sw-core-01', 'Po1', 'sw-core-01'],
    ['Te1/1/2', 'up', 'up', 10000, 0.58, 'trunk', '', 'Uplink sw-core-02', 'Po1', 'sw-core-02'],
    ['Te1/1/3', 'notPresent', 'up', '', '', '', '', '', '', ''],
    ['Te1/1/4', 'down', 'down', 0, '', '', '', 'Spare uplink', '', ''],
  ].map((row) => ['sw-hq-01', ...row].join(',')),
]);

// Alerts as Prometheus gives them, one series of ALERTS each, next to the states: on a port, twice on the same one, on
// an aggregate that is not drawn, on the switch itself, only pending, and on a switch that is not there.
const alertPorts = [
  ...Array.from({ length: 12 }, (_, i) => `Gi1/0/${i + 1}`),
  'Te1/1/1',
  'Te1/1/2/1',
  'Te1/1/2/2',
  'Po1',
];
const alertSeries = (alertname, severity, labels, alertstate = 'firing') =>
  seriesFrame('alerts', 'ALERTS', { alertname, alertstate, instance: 'sw-hq-03', job: 'snmp', severity, ...labels }, 1);
writeFrames('alerts', [
  ...alertPorts.map((ifName, i) =>
    seriesFrame('ifOperStatus', 'ifOperStatus', { ifName, instance: 'sw-hq-03', job: 'snmp' }, i % 4 === 1 ? 2 : 1)
  ),
  alertSeries('UplinkDown', 'critical', { ifName: 'Te1/1/1', ifAlias: 'Uplink sw-core-01' }),
  alertSeries('LinkFlapping', 'warning', { ifName: 'Gi1/0/2' }),
  alertSeries('InputErrors', 'warning', { ifName: 'Gi1/0/7' }),
  alertSeries('HighLoad', 'critical', { ifName: 'Gi1/0/7' }),
  alertSeries('InputErrors', 'warning', { ifName: 'Te1/1/2/2' }),
  alertSeries('AggregateDegraded', 'warning', { ifName: 'Po1' }),
  alertSeries('HighTemperature', 'warning', {}),
  alertSeries('HighLoad', 'warning', { ifName: 'Gi1/0/1' }, 'pending'),
  alertSeries('UplinkDown', 'critical', { instance: 'sw-hq-09', ifName: 'Te1/1/1' }),
]);

// Ports of SONiC, whose numbers count the lanes, from the port_config.ini files of sonic-buildimage: Mellanox SN2700, 32
// ports of 100G, that the numbers place alone. Then, with a table of their blocks, Dell S5248F, 48 ports of 25G and 8 of
// 100G, and Arista 7050CX3 in the profile D48C8, whose ports are halves but for 8 of them.
const step = (count, by, from = 0, speed) =>
  Array.from({ length: count }, (_, i) => ({ name: `Ethernet${from + i * by}`, speed }));
const sonic = (...ports) => [management('eth0'), ...ports.flat(), ...virtual('PortChannel1', 'Vlan100', 'Loopback0')];
writeSwitches('sonic', { 'mellanox-sn2700': sonic(step(32, 4, 0, 100000)) }, 8);

// Switches that the names do not place as their front panel, with the table of their blocks: by model, by name, on the
// two members of a stack, and with a port that the table forgets.
mkdirSync(join(FIXTURES, 'layouts'), { recursive: true });
const MODELS = {
  'dell-s5248f': 'S5248F',
  'arista-7050cx3': '7050CX3-32S',
  'sw-desk-01': 'DESK-8',
  'sw-pair-01': 'PAIR-24',
};
const layoutPorts = {
  'dell-s5248f': sonic(step(48, 1, 0, 25000), step(8, 4, 48, 100000)),
  'arista-7050cx3': sonic(
    step(12, 2, 0, 50000),
    step(4, 4, 24, 100000),
    step(24, 2, 40, 50000),
    step(4, 4, 88, 100000),
    step(12, 2, 104, 50000)
  ),
  // The numbers go along the rows, and the last port is on the back.
  'sw-desk-01': span('port', 1, 9, 1000),
  'sw-pair-01': [1, 2].flatMap((m) => [...span(`Gi${m}/0/`, 1, 24, 1000), ...span(`Te${m}/1/`, 1, 2, 10000)]),
};
const draw = random(9);
write('layouts/ports', [
  'device,model,port,status,speed,type',
  ...Object.entries(layoutPorts).flatMap(([device, ports]) =>
    ports.map(({ name, speed = '', type = 6 }) =>
      [device, MODELS[device], name, draw() < 0.65 ? 1 : 2, speed, type].join(',')
    )
  ),
]);
write('layouts/layouts', [
  'device,model,module,first,last,rows,order,media,step',
  ',S5248F,,0,47,2,column,copper,1',
  ',S5248F,,48,76,2,column,cage,4',
  ',7050CX3-32S,,0,124,2,column,cage,4',
  ',DESK-8,,1,8,1,column,copper,1',
  'sw-desk-01,,,1,8,2,row,copper,1',
  ',PAIR-24,0,1,16,2,column,copper,1',
  ',PAIR-24,0,17,24,2,column,cage,1',
  // Two cages of the uplink module are not used: SNMP does not list them.
  ',PAIR-24,1,1,4,2,column,cage,1',
]);
