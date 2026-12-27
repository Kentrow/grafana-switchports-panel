import { DataFrame, dateTime, LoadingState, PanelData } from '@grafana/data';
import { csvToFrame } from '../testing/fixtures';
import { series } from '../testing/series';
import { DEFAULT_OPTIONS, Port, SwitchPortsOptions } from '../types';
import { assignAlerts, dataEnd, isAlertsFrame, readAlerts } from './alerts';

const read = (frames: DataFrame[], options: Partial<SwitchPortsOptions> = {}, end?: number) =>
  readAlerts(frames, { ...DEFAULT_OPTIONS, ...options }, end);
const alertSeries = (labels: Record<string, string>, value: unknown = 1, times?: number[]) =>
  series('ALERTS', { alertname: 'LinkDown', alertstate: 'firing', instance: 'sw-01', ...labels }, value, { times });

describe('isAlertsFrame', () => {
  it('knows a table by its alertname column, a series by its label, and the one chosen in the options', () => {
    const table = csvToFrame('alertname,port\nLinkDown,1\n', 'B');
    const events = csvToFrame('device,port\nsw-01,1\n', 'C');
    const ofPorts = series('ifOperStatus', { instance: 'sw-01', ifName: '1' }, 1);
    expect([table, events, alertSeries({}), ofPorts].map((f) => isAlertsFrame(f))).toEqual([true, false, true, false]);
    expect(isAlertsFrame(events, 'C')).toBe(true);
  });
});

describe('readAlerts', () => {
  it('reads one alert per row of a table', () => {
    const table = csvToFrame(
      'alertname,device,port,severity\nLinkDown,sw-01,Gi1/0/1,Critical\nHighLoad,sw-01,Gi1/0/2,warning\nReboot,sw-02,,\n',
      'B'
    );
    expect(read([table])).toEqual([
      { name: 'LinkDown', device: 'sw-01', ports: ['Gi1/0/1'], severity: 'Critical', critical: true },
      { name: 'HighLoad', device: 'sw-01', ports: ['Gi1/0/2'], severity: 'warning', critical: false },
      { name: 'Reboot', device: 'sw-02', ports: [], severity: undefined, critical: false },
    ]);
  });

  it('reads one alert per series, as Prometheus gives ALERTS', () => {
    const labels = { ifName: 'Te1/1/1', ifDescr: 'TenGigabitEthernet1/1/1', severity: 'critical' };
    expect(read([alertSeries(labels)])).toEqual([
      {
        ...{ name: 'LinkDown', device: 'sw-01', severity: 'critical', critical: true },
        ports: ['Te1/1/1', 'TenGigabitEthernet1/1/1'],
      },
    ]);
  });

  it('follows the severities of the options', () => {
    expect(read([alertSeries({ severity: '5' })], { criticalSeverities: ['4', '5'] })[0].critical).toBe(true);
  });

  it('leaves out the alerts that are only pending', () => {
    expect(read([alertSeries({ alertstate: 'pending' })])).toEqual([]);
    expect(read([csvToFrame('alertname,alertstate\nA,pending\nB,firing\n', 'B')]).map((a) => a.name)).toEqual(['B']);
  });

  it('leaves out the alerts of a range that ended before it', () => {
    const times = [0, 15_000, 30_000, 45_000, 60_000];
    const ended = alertSeries({ ifName: '1' }, [1, 1], times.slice(0, 2));
    const active = alertSeries({ ifName: '2' }, [1, 1, 1], times.slice(2));
    expect(read([ended, active], {}, 70_000).map((a) => a.ports)).toEqual([['2']]);
    expect(read([ended], {}, 70_000)).toEqual([]);
  });

  it('counts an alert once in a table with a row per sample, and leaves out those that ended', () => {
    // As Prometheus gives a range query in Table format.
    const row = (minute: number, name: string, port: string) => `2026-12-27T10:0${minute}:00Z,${name},sw-01,${port}`;
    const table = csvToFrame(
      [
        ...['time,alertname,device,port', row(1, 'Ended', '1'), row(2, 'Ended', '1')],
        ...[row(6, 'Active', '2'), row(7, 'Active', '2'), row(8, 'Active', '2')],
      ].join('\n'),
      'B'
    );
    const end = Date.parse('2026-12-27T10:08:30Z');
    expect(read([table], {}, end).map((a) => a.name)).toEqual(['Active']);
    expect(read([table], {}, end + 3600_000)).toEqual([]);
  });

  it('keeps the old alerts of a table that has the time of their start', () => {
    const table = csvToFrame('time,alertname\n2026-12-20T10:00:00Z,A\n2026-12-27T10:00:00Z,B\n', 'B');
    expect(read([table], {}, Date.parse('2026-12-27T12:00:00Z')).map((a) => a.name)).toEqual(['A', 'B']);
  });

  it('keeps the alert of an instant query', () => {
    expect(read([alertSeries({ ifName: '1' }, 1, [70_000])], {}, 70_000)).toHaveLength(1);
  });

  it('ignores the frame without field of a query without alert', () => {
    expect(read([{ fields: [], length: 0 }])).toEqual([]);
  });
});

describe('assignAlerts', () => {
  const port = (device: string, name: string, descr?: string): Port => ({
    ...{ device, name, descr, row: 0, state: 'up', imposed: {} },
  });
  const ports = [port('sw-01', 'Gi1/0/1', 'GigabitEthernet1/0/1'), port('sw-02', 'Gi1/0/1')];
  const alert = (name: string, device?: string, ...names: string[]) => ({
    ...{ name, device, ports: names, critical: false },
  });

  it('gives an alert to the port of its switch, by short or long name', () => {
    const { ports: found } = assignAlerts(ports, [
      ...[alert('A', 'sw-01', 'Gi1/0/1'), alert('B', 'sw-01', 'GigabitEthernet1/0/1'), alert('C', 'sw-02', 'Gi1/0/1')],
    ]);
    expect(found.map((p) => p.alerts?.map((a) => a.name))).toEqual([['A', 'B'], ['C']]);
  });

  it('gives an alert without port, or of an unknown one, to the switch', () => {
    const { devices, ports: found } = assignAlerts(ports, [alert('A', 'sw-01'), alert('B', 'sw-01', 'Po7')]);
    expect(devices.get('sw-01')).toEqual([
      { name: 'A', critical: false },
      { name: 'B', critical: false, port: 'Po7' },
    ]);
    expect(found).toEqual(ports);
  });

  it('counts the alerts of the switches that are not there', () => {
    const { others } = assignAlerts(ports, [alert('A', 'sw-09', 'Gi1/0/1'), alert('B')]);
    expect(others.map((a) => a.name)).toEqual(['A', 'B']);
  });

  it('gives an alert without switch to the only one', () => {
    const { ports: found } = assignAlerts([port('', '1')], [alert('A', undefined, '1')]);
    expect(found[0].alerts).toHaveLength(1);
  });
});

describe('dataEnd', () => {
  const data = (to: number, startTime?: number) => {
    const timeRange = { from: dateTime(0), to: dateTime(to), raw: { from: '', to: '' } };
    return { state: LoadingState.Done, series: [], timeRange, request: startTime && { startTime } } as PanelData;
  };

  it('is the end of the range, or the time of the query when the range ends later, such as today', () => {
    expect([data(5000), data(5000, 9000), data(90_000, 7000)].map(dataEnd)).toEqual([5000, 5000, 7000]);
  });
});
