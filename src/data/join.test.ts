import { DataFrame } from '@grafana/data';
import { csvToFrame } from '../testing/fixtures';
import { series } from '../testing/series';
import { DEFAULT_OPTIONS } from '../types';
import { joinSeries, seriesTable } from './join';
import { findPortsTable, PortsTable } from './mapping';
import { readSeries } from './series';

const status = (instance: string, ifName: string, value: number, more = {}) =>
  series('ifOperStatus', { instance, ifName, ...more }, value);
const seriesPorts = (frames: DataFrame[]) => readSeries(frames, DEFAULT_OPTIONS);
const join = (csv: string, ...frames: DataFrame[]) =>
  joinSeries(findPortsTable([csvToFrame(csv, 'A')], DEFAULT_OPTIONS).table!, seriesPorts(frames));

const rowsOf = ({ frame }: PortsTable) =>
  Array.from({ length: frame.length }, (_, row) =>
    Object.fromEntries(frame.fields.map((f) => [f.name, f.values[row] ?? undefined]))
  );

describe('seriesTable', () => {
  it('makes a table of the ports of the series', () => {
    const table = seriesTable(seriesPorts([status('sw-01', '1', 1), status('sw-01', '2', 2, { ifAlias: 'NAS' })]));
    expect(rowsOf(table)).toEqual([
      { device: 'sw-01', port: '1', ifOperStatus: 1 },
      { device: 'sw-01', port: '2', ifAlias: 'NAS', ifOperStatus: 2 },
    ]);
    expect([table.device?.name, table.port.name]).toEqual(['device', 'port']);
  });
});

describe('joinSeries', () => {
  it('adds the columns of the series to the rows of the table', () => {
    const { table, issues } = join('device,port,type\nsw-01,Gi1/0/1,1000base-t\n', status('sw-01', 'Gi1/0/1', 1));
    expect(rowsOf(table)).toEqual([{ device: 'sw-01', port: 'Gi1/0/1', type: '1000base-t', ifOperStatus: 1 }]);
    expect(issues).toEqual([]);
  });

  it('finds the port by its long name: NetBox has the ifDescr where the series have the ifName', () => {
    const { table } = join(
      'device,port\nsw-01,GigabitEthernet1/0/1\n',
      status('sw-01', 'Gi1/0/1', 1, { ifDescr: 'GigabitEthernet1/0/1' })
    );
    expect(rowsOf(table)).toMatchObject([{ port: 'GigabitEthernet1/0/1', ifOperStatus: 1 }]);
  });

  it('finds the port by the ifDescr of the table as well', () => {
    const csv = 'device,port,ifDescr\nsw-01,Gi1/0/1,GigabitEthernet1/0/1\n';
    expect(rowsOf(join(csv, status('sw-01', 'GigabitEthernet1/0/1', 1)).table)).toMatchObject([{ ifOperStatus: 1 }]);
  });

  it('keeps the values of the table, and fills its empty cells', () => {
    const { table } = join(
      'device,port,ifAlias\nsw-01,1,Printer\nsw-01,2,\n',
      status('sw-01', '1', 1, { ifAlias: 'From the switch' }),
      status('sw-01', '2', 1, { ifAlias: 'From the switch' })
    );
    expect(rowsOf(table).map((r) => r.ifAlias)).toEqual(['Printer', 'From the switch']);
  });

  it('adds the ports that only the series have after the rows of the table', () => {
    const { table } = join(
      'device,port\nsw-01,p2\n',
      ...[status('sw-01', 'p1', 1), status('sw-01', 'p2', 2), status('sw-02', 'p1', 1)]
    );
    expect(rowsOf(table)).toEqual([
      { device: 'sw-01', port: 'p2', ifOperStatus: 2 },
      { device: 'sw-01', port: 'p1', ifOperStatus: 1 },
      { device: 'sw-02', port: 'p1', ifOperStatus: 1 },
    ]);
  });

  it('warns when no port of a switch has the same name on both sides, rather than drawing each one twice', () => {
    const { table, issues } = join(
      'device,port\nsw-01,GigabitEthernet1/0/1\n',
      ...[status('sw-01', 'Gi1/0/1', 1), status('sw-01', 'Gi1/0/2', 1)]
    );
    expect(table.frame.length).toBe(1);
    expect(issues).toEqual([
      {
        kind: 'unmatched-series',
        level: 'warning',
        device: 'sw-01',
        message:
          'sw-01: the 2 ports of the series are left out, none has the name of a port of the table (Gi1/0/1, GigabitEthernet1/0/1). Give the series their ifDescr, or the table the short names.',
      },
    ]);
  });

  it('joins a table without a device column to the series of a single switch', () => {
    const { table } = join('port\np1\n', status('sw-01', 'p1', 1), status('sw-01', 'p2', 2));
    expect(rowsOf(table)).toEqual([
      { port: 'p1', ifOperStatus: 1 },
      { port: 'p2', ifOperStatus: 2 },
    ]);
  });

  it('keeps the switches of the series apart from a table without a device column', () => {
    const { table } = join('port\np1\n', status('sw-01', 'p1', 1), status('sw-02', 'p1', 2));
    expect(rowsOf(table)).toEqual([
      { port: 'p1' },
      { device: 'sw-01', port: 'p1', ifOperStatus: 1 },
      { device: 'sw-02', port: 'p1', ifOperStatus: 2 },
    ]);
  });

  it('leaves the table as it is without series', () => {
    const table = findPortsTable([csvToFrame('port\n1\n', 'A')], DEFAULT_OPTIONS).table!;
    expect(joinSeries(table, seriesPorts([])).table).toBe(table);
  });
});
