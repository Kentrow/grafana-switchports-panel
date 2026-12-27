import { Field, FieldType } from '@grafana/data';
import { Issue } from '../types';
import { findField, PortsTable } from './mapping';
import { SeriesPort, SeriesPorts } from './series';
import { toText } from './text';

const textField = (name: string, values: unknown[]): Field => ({ name, type: FieldType.string, config: {}, values });

/** The ports of the labelled series as a table, when there is no other one. */
export function seriesTable({ ports, columns }: SeriesPorts): PortsTable {
  const device = textField(
    'device',
    ports.map((p) => p.device)
  );
  const port = textField(
    'port',
    ports.map((p) => p.port)
  );
  const cells = columns.map((column): Field => ({ ...column, values: ports.map((p) => p.cells.get(column.name)) }));
  return { frame: { fields: [device, port, ...cells], length: ports.length }, port, device };
}

/** The ports of a switch by name, then by ifDescr: an inventory often has the long names. */
function byName(ports: SeriesPort[]): Map<string, SeriesPort> {
  const index = new Map(ports.map((p) => [p.port, p]));
  for (const port of ports) {
    const descr = toText(port.cells.get('ifDescr'));
    if (descr !== undefined && !index.has(descr)) {
      index.set(descr, port);
    }
  }
  return index;
}

function groupByDevice(ports: SeriesPort[]): Map<string, SeriesPort[]> {
  const groups = new Map<string, SeriesPort[]>();
  for (const port of ports) {
    const group = groups.get(port.device);
    if (group) {
      group.push(port);
    } else {
      groups.set(port.device, [port]);
    }
  }
  return groups;
}

const unmatchedIssue = (device: string, ports: SeriesPort[], row: string): Issue => ({
  kind: 'unmatched-series',
  level: 'warning',
  device,
  message:
    `${device}: the ${ports.length} ports of the series are left out, none has the name of a port of the table ` +
    `(${ports[0].port}, ${row}). Give the series their ifDescr, or the table the short names.`,
});

/**
 * The table with a column per metric of the series. Its own values come first, the series fill its empty cells, and the
 * ports that only the series have come after its rows.
 */
export function joinSeries(table: PortsTable, series: SeriesPorts): { table: PortsTable; issues: Issue[] } {
  if (series.ports.length === 0) {
    return { table, issues: [] };
  }
  const { frame, port, device } = table;
  const groups = groupByDevice(series.ports);
  // A table without a device column is that of the switch of the series, if there is only one.
  const only = !device && groups.size === 1 ? series.ports[0].device : '';
  const indexes = new Map([...groups].map(([name, ports]) => [name, byName(ports)]));
  const descr = findField(frame, 'ifDescr');
  const firstNames = new Map<string, string>();
  const matched = new Set<SeriesPort>();
  const matchedDevices = new Set<string>();
  const rows: Array<SeriesPort | undefined> = [];
  for (let row = 0; row < frame.length; row++) {
    const owner = device ? (toText(device.values[row]) ?? '') : only;
    const name = toText(port.values[row]) ?? '';
    const found = indexes.get(owner)?.get(name) ?? indexes.get(owner)?.get(toText(descr?.values[row]) ?? '');
    rows.push(found);
    if (!firstNames.has(owner)) {
      firstNames.set(owner, name);
    }
    if (found) {
      matched.add(found);
      matchedDevices.add(owner);
    }
  }

  const issues: Issue[] = [];
  const added: SeriesPort[] = [];
  for (const [name, ports] of groups) {
    const firstName = firstNames.get(name);
    if (firstName !== undefined && !matchedDevices.has(name)) {
      issues.push(unmatchedIssue(name, ports, firstName));
    } else {
      added.push(...ports.filter((p) => !matched.has(p)));
    }
  }

  const extended = (field: Field, ofAdded: (port: SeriesPort) => unknown): Field => ({
    ...field,
    values: [...field.values, ...added.map(ofAdded)],
  });
  const columns = new Map(series.columns.map((c) => [c.name.toLowerCase(), c.name]));
  let [newPort, newDevice] = [port, device];
  const own = frame.fields.map((field) => {
    if (field === port) {
      return (newPort = extended(field, (p) => p.port));
    }
    if (field === device) {
      return (newDevice = extended(field, (p) => p.device));
    }
    const column = columns.get(field.name.toLowerCase());
    if (column === undefined) {
      return extended(field, () => undefined);
    }
    const { values, ...rest } = extended(field, (p) => p.cells.get(column));
    return { ...rest, values: values.map((v, row) => (toText(v) === undefined ? rows[row]?.cells.get(column) : v)) };
  });
  const ownNames = new Set(frame.fields.map((f) => f.name.toLowerCase()));
  const all = [...rows, ...added];
  const others = series.columns
    .filter((c) => !ownNames.has(c.name.toLowerCase()))
    .map((c): Field => ({ ...c, values: all.map((p) => p?.cells.get(c.name)) }));
  if (!device && added.some((p) => p.device !== only)) {
    newDevice = textField(
      'device',
      all.map((p, row) => (row < frame.length ? undefined : p?.device))
    );
    others.unshift(newDevice);
  }
  return {
    table: {
      frame: { ...frame, fields: [...own, ...others], length: all.length },
      port: newPort,
      device: newDevice,
    },
    issues,
  };
}
