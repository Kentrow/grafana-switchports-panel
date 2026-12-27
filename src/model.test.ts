import { buildModel } from './model';
import { portsOf } from './layout/ports';
import { describeLayout } from './testing/describe';
import { csvToFrame, loadFixture } from './testing/fixtures';
import { series } from './testing/series';
import { DEFAULT_OPTIONS, DeviceLayout, SwitchPortsOptions } from './types';

const model = (fixture: string, options: Partial<SwitchPortsOptions> = {}) =>
  buildModel(loadFixture(fixture), { ...DEFAULT_OPTIONS, ...options });

/** Options of the recipe of node_exporter. */
const NODE_EXPORTER: Partial<SwitchPortsOptions> = {
  seriesPortLabels: ['device'],
  columns: { status: 'operstate', admin_status: 'adminstate', description: 'ifalias' },
};

const FIXTURES = [
  ...['quick-start', 'stack', 'chassis', 'breakout', 'zero-based', 'shared-cages', 'restarted-numbers', 'noise'],
  ...['fastpath', 'unpoller', 'states', 'sonic', 'layouts'],
  // Switches of lab/: the system of the vendor on simulated hardware.
  ...['captures/lab-nokia-ixr-d2l', 'captures/lab-nokia-ixr-d3l'],
];

describe('fixtures', () => {
  // The snapshots are the reviewed reference front panels.
  it.each(FIXTURES)('%s', (fixture) => {
    expect(describeLayout(model(fixture))).toMatchSnapshot();
  });

  it.each([...FIXTURES, 'large'])('%s: every row is drawn, or counted in the issues', (fixture) => {
    const { devices, issues } = model(fixture);
    const drawn = devices.flatMap(portsOf);
    expect(new Set(drawn.map((p) => p.row)).size).toBe(drawn.length);
    const leftOut = issues
      .filter((i) => ['virtual', 'hidden', 'duplicate'].includes(i.kind))
      .reduce((n, i) => n + Number(i.message.match(/(\d+) interface/)?.[1]), 0);
    const rows = loadFixture(fixture).find((frame) => frame.refId === 'ports') ?? loadFixture(fixture)[0];
    expect(drawn.length + leftOut).toBe(rows.length);
  });
});

describe('buildModel', () => {
  it('gives the issue of data without ports', () => {
    expect(buildModel([], DEFAULT_OPTIONS)).toMatchObject({ devices: [], issues: [{ kind: 'no-ports-frame' }] });
  });

  it('applies the options of the placement', () => {
    const { devices } = model('stack', { rows: 1, hidden: ['Te*'], showManagement: false });
    expect(devices[0].management).toEqual([]);
    expect(devices[0].bands.map((b) => b.blocks.map((k) => k.columns))).toEqual([[48], [48], [48]]);
  });
});

describe('devices to draw', () => {
  const ports = csvToFrame('device,port,status\nsw-b1,1,up\nsw-a2,1,up\nsw-a1,1,up\ncore,1,up\n', 'A');
  const drawn = (devices: string[]) => {
    const result = buildModel([ports], { ...DEFAULT_OPTIONS, devices });
    return [result.devices.map((d) => d.device), result.issues.map((i) => [i.kind, i.message])];
  };

  it('are all of them, in the order of the data', () => {
    expect(drawn([])).toEqual([['sw-b1', 'sw-a2', 'sw-a1', 'core'], []]);
  });

  it('are those of the option, in its order, each once', () => {
    expect(drawn(['core', 'sw-a*', 'sw-*'])).toEqual([['core', 'sw-a2', 'sw-a1', 'sw-b1'], []]);
  });

  it('are told when the data do not have them', () => {
    expect(drawn(['core', 'sw-z', 'x*'])).toEqual([
      ['core'],
      [['missing-device', 'No ports for 2 switches of the options (sw-z, x*).']],
    ]);
  });

  it('leave out the others with their alerts', () => {
    const alerts = csvToFrame('alertname,device,port\nDown,sw-a1,1\nDown,elsewhere,1\n', 'B');
    const { issues } = buildModel([ports, alerts], { ...DEFAULT_OPTIONS, devices: ['core'] });
    expect(issues).toMatchObject([{ kind: 'other-alerts', message: expect.stringMatching(/^1 alert .*elsewhere/) }]);
  });
});

describe('layouts table', () => {
  const ports = csvToFrame('device,port,status\nsw-01,1,up\nsw-01,2,down\n', 'A');
  const layouts = csvToFrame('device,first,last\nsw-01,1,8\n', 'B');
  const slots = (...args: Parameters<typeof buildModel>) => buildModel(...args).devices[0].bands[0].blocks[0].slots;

  it('gives the blocks of the ports, in any order of the queries', () => {
    expect(slots([layouts, ports], DEFAULT_OPTIONS)).toHaveLength(8);
    expect(buildModel([layouts, ports], DEFAULT_OPTIONS).issues).toEqual([]);
  });

  it('serves the switches known from their series', () => {
    const one = series('ifOperStatus', { instance: 'sw-01', ifName: '1' }, 1);
    expect(slots([one, layouts], DEFAULT_OPTIONS)).toHaveLength(8);
  });

  it('is the one that the options choose, and says when it is not there', () => {
    const other = { ...layouts, refId: 'C' };
    const { devices, issues } = buildModel([ports, layouts, other], { ...DEFAULT_OPTIONS, frames: { layouts: 'C' } });
    expect(devices[0].bands[0].blocks).toHaveLength(1);
    expect(issues).toEqual([]);
    const missing = buildModel([ports], { ...DEFAULT_OPTIONS, frames: { layouts: 'C' } });
    expect(missing.issues).toMatchObject([{ kind: 'missing-frame', message: expect.stringContaining('"C"') }]);
  });
});

describe('labelled series', () => {
  const status = (instance: string, ifName: string, value: number) =>
    series('ifOperStatus', { instance, ifName, job: 'snmp' }, value);

  it('draws a front panel from ifOperStatus alone', () => {
    const names = Array.from({ length: 48 }, (_, i) => `Gi1/0/${i + 1}`);
    const frames = [...names, 'Te1/1/1'].map((name, i) => status('sw-01', name, 1 + (i % 2)));
    const { devices, issues } = buildModel(frames, DEFAULT_OPTIONS);
    expect(devices.map((d) => d.device)).toEqual(['sw-01']);
    expect(devices[0].bands[0].blocks.map((b) => [b.media, b.columns, b.rows])).toEqual([
      ['copper', 24, 2],
      ['cage', 1, 2],
    ]);
    expect(portsOf(devices[0]).filter((p) => p.state === 'up')).toHaveLength(25);
    expect(issues).toEqual([]);
  });

  it('says what the series lack when none of them can be a port', () => {
    const { devices, issues } = buildModel([series('up', { instance: 'sw-01' }, 1)], DEFAULT_OPTIONS);
    expect(devices).toEqual([]);
    expect(issues.map((i) => i.kind)).toEqual(['no-ports-frame', 'unlabelled-series']);
  });

  const statesOf = (devices: DeviceLayout[]) =>
    devices.flatMap(portsOf).map(({ name, state, speed, type }) => [name, state, speed, type]);

  it('draws the same front panel from the series of a switch as from its table', () => {
    const [fromSeries, fromTable] = ['lab-prometheus-auto', 'lab-nokia-ixr-d2l'].map((f) => model(`captures/${f}`));
    expect(statesOf(fromSeries.devices)).toEqual(statesOf(fromTable.devices));
    expect(fromSeries.devices[0].bands[0].blocks.map((b) => b.columns)).toEqual(
      fromTable.devices[0].bands[0].blocks.map((b) => b.columns)
    );
    expect(fromSeries.issues.map((i) => i.level)).not.toContain('warning');
  });

  it('gives the states of the series to the ports of an inventory', () => {
    const { devices, issues } = model('inventory');
    expect(describeLayout({ devices, issues })).toMatchSnapshot();
    const states = new Map(devices.flatMap(portsOf).map((p) => [p.name, p.state]));
    expect(['1', '3', '9', '24'].map((n) => states.get(`GigabitEthernet1/0/${n}`))).toEqual([
      ...['up', 'down', 'disabled', 'unknown'],
    ]);
    // Known from the series only.
    expect(states.get('Te1/1/4')).toBe('up');
  });

  it('reads node_exporter, where the label device is the interface', () => {
    const { devices, issues } = model('node-exporter', NODE_EXPORTER);
    expect(describeLayout({ devices, issues })).toMatchSnapshot();
    expect(devices.map((d) => d.device)).toEqual(['leaf01:9100']);
    const states = new Map(devices.flatMap(portsOf).map((p) => [p.name, p.state]));
    expect(['swp1', 'swp2', 'swp29s0', 'swp29s1', 'swp31', 'swp32'].map((n) => states.get(n))).toEqual([
      ...['down', 'up', 'down', 'up', 'disabled', 'down'],
    ]);
  });
});

describe('alerts', () => {
  const table = csvToFrame('device,port,status\nsw-01,Gi1/0/1,up\nsw-01,Gi1/0/2,down\nsw-01,Po1,up\n', 'A');
  const alerts = csvToFrame(
    'alertname,device,port\nLinkDown,sw-01,Gi1/0/2\nLagDown,sw-01,Po1\nReboot,sw-01,\nOther,sw-09,Gi1/0/1\n',
    'B'
  );

  it('leaves the state of the port as it is', () => {
    const [device] = buildModel([table, alerts], DEFAULT_OPTIONS).devices;
    const port = portsOf(device).find((p) => p.name === 'Gi1/0/2');
    expect(port).toMatchObject({ state: 'down', alerts: [{ name: 'LinkDown' }] });
  });

  it('counts on the switch the alerts of what is not drawn, and tells those of the other switches', () => {
    const { devices, issues } = buildModel([table, alerts], DEFAULT_OPTIONS);
    expect(devices[0].alerts.map((a) => [a.name, a.port])).toEqual([
      ['Reboot', undefined],
      ['LagDown', 'Po1'],
    ]);
    expect(issues.filter((i) => i.kind === 'other-alerts')).toEqual([
      { kind: 'other-alerts', level: 'info', message: '1 alert on a switch that is not drawn (sw-09).' },
    ]);
  });

  it('does not make ports, nor problems, of the series of the alerts', () => {
    const labels = { alertname: 'Reboot', alertstate: 'firing', instance: 'sw-01' };
    const { devices, issues } = buildModel([table, series('ALERTS', labels, 1)], DEFAULT_OPTIONS);
    expect(portsOf(devices[0])).toHaveLength(2);
    expect(devices[0].alerts).toHaveLength(1);
    expect(issues.map((i) => i.kind)).toEqual(['virtual']);
  });
});
