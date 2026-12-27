import React from 'react';
import { DataFrame } from '@grafana/data';
import { fireEvent, render, screen } from '@testing-library/react';
import { SwitchPanel } from './components/SwitchPanel';
import { buildModel } from './model';
import { loadFixture } from './testing/fixtures';
import { series } from './testing/series';
import { panelProps } from './testing/panel';
import { DEFAULT_OPTIONS } from './types';

// Performance budgets: large.csv, 24 switches and 1248 ports. Run apart and in band with `npm run test:perf`: timings
// mean nothing while other tests share the CPU. Each measure is the best of five after a warm-up, the least disturbed
// by the rest of the machine.

const best = (run: () => void) => {
  run();
  return Math.min(
    ...Array.from({ length: 5 }, () => {
      const start = performance.now();
      run();
      return performance.now() - start;
    })
  );
};

/** The ports of large.csv as snmp_exporter gives them: a series per port for each of the four metrics of the recipe. */
function largeSeries(): DataFrame[] {
  const [table] = loadFixture('large');
  const column = (name: string) => table.fields.find((f) => f.name === name)!.values;
  const [device, port, status, admin, speed] = ['device', 'port', 'status', 'admin_status', 'speed'].map(column);
  const metrics: Array<[string, (row: number) => number]> = [
    ['ifOperStatus', (row) => (status[row] === 'up' ? 1 : 2)],
    ['ifAdminStatus', (row) => (admin[row] === 'up' ? 1 : 2)],
    ['ifHighSpeed', (row) => speed[row] ?? 0],
    ['ifConnectorPresent', () => 1],
  ];
  return metrics.flatMap(([metric, value], q) =>
    Array.from({ length: table.length }, (_, row) => {
      const more = { ifIndex: String(row), ifDescr: `Interface ${port[row]}`, ifAlias: `Desk ${row}`, job: 'snmp' };
      const labels = { instance: device[row], ifName: port[row], ...more };
      return series(metric, labels, value(row), { refId: String.fromCharCode(65 + q) });
    })
  );
}

/** An alert on the first port of each switch, and the ports coloured by their speed: all that a refresh can draw. */
const alerts = loadFixture('large')[0]
  .fields[0].values.filter((_, row) => row % 52 === 0)
  .map((instance) => series('ALERTS', { alertname: 'LinkDown', instance, ifName: 'Gi1/0/1', severity: 'critical' }, 1));
const COLOURED = { valueFields: ['speed'] };

describe.each([
  ['large.csv', loadFixture('large'), 1],
  ['large.csv as labelled series', largeSeries(), 4992],
])('%s', (_, frames, count) => {
  it('is read and laid out in less than 30 ms', () => {
    expect(frames).toHaveLength(count);
    const { devices, issues } = buildModel(frames, DEFAULT_OPTIONS);
    expect(devices).toHaveLength(24);
    expect(issues).toEqual([]);
    expect(best(() => buildModel(frames, DEFAULT_OPTIONS))).toBeLessThan(30);
  });

  it('is drawn in less than 100 ms on a refresh', () => {
    const all = [...frames, ...alerts];
    const { rerender } = render(<SwitchPanel {...panelProps(all, COLOURED)} />);
    // New data, as on a dashboard refresh: everything is laid out and drawn again.
    const time = best(() =>
      rerender(
        <SwitchPanel
          {...panelProps(
            all.map((f) => ({ ...f, fields: [...f.fields] })),
            COLOURED
          )}
        />
      )
    );
    expect(document.querySelectorAll('[data-port]')).toHaveLength(1248);
    expect(document.querySelectorAll('[data-mark="alert"]')).toHaveLength(24);
    expect(time).toBeLessThan(100);
  });

  it('changes the highlight in less than 60 ms', () => {
    const { rerender } = render(<SwitchPanel {...panelProps(frames, {}, { port: ['Gi1/0/1'] })} />);
    let n = 1;
    // The same data and options, as when only the variable changes.
    const props = panelProps(frames);
    const time = best(() => {
      const { replaceVariables } = panelProps([], {}, { port: [`Gi1/0/${(n++ % 48) + 1}`] });
      rerender(<SwitchPanel {...props} replaceVariables={replaceVariables} />);
    });
    expect(document.querySelectorAll('[data-emphasis="highlight"]')).toHaveLength(24);
    expect(time).toBeLessThan(60);
  });

  it('shows the card of the next port in less than 2 ms', () => {
    render(<SwitchPanel {...panelProps(frames)} />);
    const ports = [...document.querySelectorAll('[data-port] > rect')].slice(0, 100);
    const time = best(() => ports.forEach((port) => fireEvent.mouseMove(port)));
    expect(screen.getByTestId('port-card')).toBeInTheDocument();
    expect(time / ports.length).toBeLessThan(2);
  });
});
