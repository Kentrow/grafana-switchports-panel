import { buildModel } from './model';
import { describeLayout } from './testing/describe';
import { loadFixture } from './testing/fixtures';
import { series } from './testing/series';
import { DEFAULT_OPTIONS, DeviceLayout, Port, SwitchPortsOptions } from './types';

const model = (fixture: string, options: Partial<SwitchPortsOptions> = {}) =>
  buildModel(loadFixture(fixture), { ...DEFAULT_OPTIONS, ...options });

/** Every port found in a front panel, whatever its place. */
const portsOf = ({ management, bands, unplaced }: DeviceLayout): Port[] => [
  ...management,
  ...unplaced,
  ...bands
    .flatMap((b) => b.blocks.flatMap((k) => k.slots))
    .flatMap((slot) => {
      switch (slot.kind) {
        case 'port':
          return [slot.port, ...slot.shared];
        case 'lanes':
          return [...slot.lanes.filter((l): l is Port => l !== undefined), ...slot.shared];
        case 'empty':
          return [];
      }
    }),
];

const FIXTURES = [
  ...['quick-start', 'stack', 'chassis', 'breakout', 'zero-based', 'shared-cages', 'restarted-numbers', 'noise'],
  ...['fastpath', 'unpoller', 'states'],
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
    expect(drawn.length + leftOut).toBe(loadFixture(fixture)[0].length);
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
});
