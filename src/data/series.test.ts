import { DataFrame, FieldType } from '@grafana/data';
import { series } from '../testing/series';
import { DEFAULT_OPTIONS } from '../types';
import { readSeries, SeriesPorts } from './series';

const read = (frames: DataFrame[], options: Partial<typeof DEFAULT_OPTIONS> = {}) =>
  readSeries(frames, { ...DEFAULT_OPTIONS, ...options });

/** The ports as plain rows: device, port, then a value per column. */
const rows = ({ ports }: SeriesPorts) =>
  ports.map(({ device, port, cells }) => ({ device, port, ...Object.fromEntries(cells) }));

const labels = (ifName: string, more = {}) => ({ instance: 'sw-01', ifName, ...more });

describe('readSeries', () => {
  it('gives each port a column per metric', () => {
    const result = read([
      series('ifOperStatus', labels('Gi1/0/1'), 1, { refId: 'A' }),
      series('ifOperStatus', labels('Gi1/0/2'), 2, { refId: 'A' }),
      series('ifHighSpeed', labels('Gi1/0/1'), 1000, { refId: 'B' }),
    ]);
    expect(rows(result)).toEqual([
      { device: 'sw-01', port: 'Gi1/0/1', ifOperStatus: 1, ifHighSpeed: 1000 },
      { device: 'sw-01', port: 'Gi1/0/2', ifOperStatus: 2 },
    ]);
    expect(result.issues).toEqual([]);
  });

  it('keeps the ports of the same name of two switches apart', () => {
    const result = read([
      series('ifOperStatus', { instance: 'sw-02', ifName: 'Gi1/0/1' }, 2),
      series('ifOperStatus', { instance: 'sw-01', ifName: 'Gi1/0/1' }, 1),
    ]);
    expect(rows(result)).toEqual([
      { device: 'sw-01', port: 'Gi1/0/1', ifOperStatus: 1 },
      { device: 'sw-02', port: 'Gi1/0/1', ifOperStatus: 2 },
    ]);
  });

  it('orders the switches and the ports by name, numbers as numbers, whatever the order of the series', () => {
    const result = read(
      [
        ['sw-10', 'Gi1/0/1'],
        ['sw-2', 'Gi1/0/10'],
        ['sw-2', 'Gi1/0/9'],
      ].map(([instance, ifName]) => series('ifOperStatus', { instance, ifName }, 1))
    );
    expect(rows(result).map((r) => `${r.device} ${r.port}`)).toEqual([
      'sw-2 Gi1/0/9',
      'sw-2 Gi1/0/10',
      'sw-10 Gi1/0/1',
    ]);
  });

  it('takes the last value of a range, leaving out the empty ones at its end', () => {
    const times = [0, 15, 30];
    expect(rows(read([series('ifOperStatus', labels('1'), [2, 1, null], { times })]))[0]).toMatchObject({
      ifOperStatus: 1,
    });
    expect(rows(read([series('load', labels('1'), [0.5, 0.7, NaN], { times })]))[0]).toMatchObject({ load: 0.7 });
  });

  it('reads the series of a frame that holds several of them', () => {
    const [a, b] = ['1', '2'].map((port, i) => series('ifOperStatus', labels(port), i + 1));
    const wide = { ...a, fields: [...a.fields, b.fields[1]] };
    expect(rows(read([wide]))).toMatchObject([
      { port: '1', ifOperStatus: 1 },
      { port: '2', ifOperStatus: 2 },
    ]);
  });

  it('reads the series of text, such as a status in full', () => {
    expect(rows(read([series('status', labels('1'), 'err-disabled')]))[0]).toMatchObject({ status: 'err-disabled' });
  });

  it('counts the series without a label for the switch or the port', () => {
    const result = read([
      series('ifOperStatus', labels('1'), 1),
      series('up', { instance: 'sw-01' }, 1),
      series('ifOperStatus', { ifName: '1' }, 1),
    ]);
    expect(result.ports).toHaveLength(1);
    expect(result.issues).toEqual([
      {
        kind: 'unlabelled-series',
        level: 'warning',
        message:
          '2 series are left out (ifOperStatus, up): they need a label for the switch (device, instance, host) and one for the port (ifName, ifDescr, interface, port_id).',
      },
    ]);
  });

  it('leaves out the numbers without labels, which are not series', () => {
    const table = series('ifOperStatus', labels('1'), 1);
    table.fields[1].labels = undefined;
    expect(read([table])).toMatchObject({ ports: [], issues: [] });
  });
});

describe('name of the column of a series', () => {
  const calculated = (port: string, displayNameFromDS?: string) =>
    series(undefined, labels(port), 0.4, { refId: 'C', config: { displayNameFromDS } });
  const columns = (...frames: DataFrame[]) => read(frames).columns.map((c) => c.name);

  it('is the item for Zabbix', () => {
    expect(columns(series(undefined, { host: 'sw-01', ifName: '1', item: 'Operational status' }, 1))).toEqual([
      'Operational status',
    ]);
  });

  it('is the metric even when the query has a legend', () => {
    expect(columns(series('ifOperStatus', labels('1'), 1, { config: { displayNameFromDS: 'state' } }))).toEqual([
      'ifOperStatus',
    ]);
  });

  it('is the legend for the result of a calculation, which has no metric', () => {
    expect(columns(calculated('1', 'load'), calculated('2', 'load'))).toEqual(['load']);
  });

  it.each([
    ['without a legend', ['{ifName="1"}', '{ifName="2"}']],
    ['with a legend that changes from port to port', ['1', '2']],
    ['with a legend that is only the port', ['1']],
  ])('is the query for a calculation %s', (_, legends) => {
    expect(columns(...legends.map((legend, i) => calculated(String(i + 1), legend)))).toEqual(['Value #C']);
  });

  it('is the name of the field when the data source gives one, such as InfluxDB', () => {
    const frames = ['1', '2'].map((port) =>
      series(undefined, labels(port), 1, { name: 'ifOperStatus', config: { displayNameFromDS: `interface ${port}` } })
    );
    expect(columns(...frames)).toEqual(['ifOperStatus']);
  });

  it('leaves the config of the series to the column, but its display name', () => {
    const config = { unit: 'percentunit', displayName: 'Port 1', displayNameFromDS: 'load' };
    const [column] = read([series(undefined, labels('1'), 0.4, { config })]).columns;
    expect(column).toMatchObject({ name: 'load', type: FieldType.number, config: { unit: 'percentunit' } });
    expect(column.config).not.toHaveProperty('displayName');
    expect(column.config).not.toHaveProperty('displayNameFromDS');
  });
});

describe('labels as columns', () => {
  it('fills the columns that no metric gives', () => {
    const more = { ifDescr: 'GigabitEthernet1/0/1', ifAlias: 'Printer', job: 'snmp' };
    expect(rows(read([series('ifOperStatus', labels('Gi1/0/1', more), 1)]))).toEqual([
      { device: 'sw-01', port: 'Gi1/0/1', ifDescr: 'GigabitEthernet1/0/1', ifAlias: 'Printer', ifOperStatus: 1 },
    ]);
  });

  it('reads the type of an info metric in its label, and not its value', () => {
    expect(rows(read([series('ifType_info', labels('1', { ifType: 'ethernetCsmacd' }), 1)]))).toEqual([
      { device: 'sw-01', port: '1', ifType: 'ethernetCsmacd' },
    ]);
  });

  it('leaves the label out when a metric has the same name', () => {
    const frames = [
      series('ifOperStatus', labels('1', { ifType: 'text' }), 1),
      series('ifType', labels('1'), 6, { refId: 'B' }),
    ];
    expect(rows(read(frames))[0]).toMatchObject({ ifType: 6 });
  });

  it('does not repeat the label that names the port', () => {
    expect(rows(read([series('ifOperStatus', { instance: 'sw-01', ifDescr: 'Gi1/0/1' }, 1)]))).toEqual([
      { device: 'sw-01', port: 'Gi1/0/1', ifOperStatus: 1 },
    ]);
  });

  it('fills the columns chosen in the options', () => {
    const frame = series('node_network_info', { instance: 'sw-01', interface: 'swp1', operstate: 'up' }, 1);
    expect(rows(read([frame], { columns: { status: 'operstate' } }))[0]).toMatchObject({ operstate: 'up' });
  });
});

describe('labels of the switch and of the port', () => {
  it('are chosen in the options', () => {
    const frame = series('state', { sysname: 'sw-01', instance: '10.0.0.1', ifIndex: '7', ifName: 'x' }, 1);
    const options = { seriesDeviceLabels: ['sysname'], seriesPortLabels: ['ifIndex'] };
    expect(rows(read([frame], options))[0]).toMatchObject({ device: 'sw-01', port: '7' });
  });

  it('are never the same one: node_exporter names the interface device, and the machine instance', () => {
    const frame = series('node_network_up', { instance: 'leaf01:9100', device: 'swp1' }, 1);
    expect(rows(read([frame], { seriesPortLabels: ['device'] }))).toEqual([
      { device: 'leaf01:9100', port: 'swp1', node_network_up: 1 },
    ]);
  });

  it('go back to the defaults when the option is emptied', () => {
    const options = { seriesDeviceLabels: [], seriesPortLabels: [''] };
    expect(rows(read([series('ifOperStatus', labels('1'), 1)], options))).toHaveLength(1);
  });

  it('go to the next one when the label is empty', () => {
    const frame = series('ifOperStatus', { instance: 'sw-01', ifName: '', ifDescr: 'Gi1/0/1' }, 1);
    expect(rows(read([frame]))[0].port).toBe('Gi1/0/1');
  });
});

describe('several series of a metric for a port', () => {
  const times = [0, 15, 30, 45, 60];

  it('takes the latest one: a description that changes starts a new series', () => {
    const old = series('ifOperStatus', labels('1', { ifAlias: 'Old' }), [1, 1], { times: [0, 15] });
    const current = series('ifOperStatus', labels('1', { ifAlias: 'New' }), [2, 2, 2], { times: [30, 45, 60] });
    for (const frames of [
      [old, current],
      [current, old],
    ]) {
      expect(rows(read(frames))).toEqual([{ device: 'sw-01', port: '1', ifAlias: 'New', ifOperStatus: 2 }]);
    }
  });

  it('forgets the description that was removed', () => {
    const old = series('ifOperStatus', labels('1', { ifAlias: 'Old' }), [1, 1], { times: [0, 15] });
    const current = series('ifOperStatus', labels('1'), [1, 1, 1], { times: [30, 45, 60] });
    expect(rows(read([old, current]))[0]).not.toHaveProperty('ifAlias');
  });

  it('keeps the port of a series that stopped, without its value', () => {
    const stopped = series('ifOperStatus', labels('1', { ifAlias: 'Printer' }), [1, 1], { times: [0, 15] });
    const alive = series('ifOperStatus', labels('2'), [1, 1, 1, 1, 1], { times });
    expect(rows(read([stopped, alive]))).toEqual([
      { device: 'sw-01', port: '1', ifAlias: 'Printer' },
      { device: 'sw-01', port: '2', ifOperStatus: 1 },
    ]);
  });

  it('accepts a series that is one point late', () => {
    const late = series('ifOperStatus', labels('1'), [1, 1], { times: [30, 45] });
    const alive = series('ifOperStatus', labels('2'), [1, 1, 1, 1, 1], { times });
    expect(rows(read([late, alive]))[0]).toMatchObject({ ifOperStatus: 1 });
  });

  it('compares the series of the same query only', () => {
    const slow = series('ifHighSpeed', labels('1'), [1000], { refId: 'B', times: [0] });
    const alive = series('ifOperStatus', labels('1'), [1, 1, 1, 1, 1], { times });
    expect(rows(read([slow, alive]))[0]).toMatchObject({ ifHighSpeed: 1000, ifOperStatus: 1 });
  });

  it('keeps the last value of a Zabbix item, which may only be stored when it changes', () => {
    const item = (ifName: string, points: number[]) =>
      series(
        undefined,
        { host: 'sw-01', ifName, item: 'Status' },
        points.map(() => 1),
        { times: points }
      );
    expect(rows(read([item('1', [0]), item('2', times)]))[0]).toMatchObject({ Status: 1 });
  });
});

describe('series of UnPoller', () => {
  const port = (number: number, value: number, metric = 'unpoller_device_port_port_speed_bps') =>
    series(
      metric,
      {
        ...{ instance: 'unpoller:9130', job: 'unpoller', name: 'USW Rack', site_name: 'default' },
        ...{ port_id: `USW Rack Port ${number}`, port_name: 'NAS', port_num: String(number) },
      },
      value,
      { refId: metric }
    );

  it('names the switch in name, since instance is the exporter', () => {
    expect(rows(read([port(1, 12, 'unpoller_device_port_receive_bytes_total')]))).toMatchObject([
      { device: 'USW Rack', port: 'USW Rack Port 1', port_num: '1', port_name: 'NAS' },
    ]);
  });

  it('tells the link from the speed, for want of a status', () => {
    expect(rows(read([port(1, 2.5e9), port(2, 0)]))).toMatchObject([
      { port_num: '1', status: 'up', speed: 2500 },
      { port_num: '2', status: 'down', speed: 0 },
    ]);
  });

  it('does not tell the link of the other switches from their speed', () => {
    expect(rows(read([series('ifHighSpeed', labels('1'), 0)]))[0]).not.toHaveProperty('status');
    expect(rows(read([series('port_speed_bps', labels('1'), 0)]))[0]).not.toHaveProperty('status');
  });

  it('follows the label chosen in the options', () => {
    const [{ device }] = read([port(1, 1e9)], { seriesDeviceLabels: ['site_name'] }).ports;
    expect(device).toBe('default');
  });
});
