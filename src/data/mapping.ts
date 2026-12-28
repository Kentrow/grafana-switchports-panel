import { DataFrame, Field, FieldType } from '@grafana/data';
import { ColumnMapping, ExpectedUp, Issue, Port, Position } from '../types';
import { isExpected, poeState, portState, StateOptions } from './status';
import { toBoolean, toNumber, toText } from './text';

/** Columns of the ports table, each with the other names it is found under (data contract of src/README.md). */
const COLUMNS: Record<keyof ColumnMapping, readonly string[]> = {
  port: ['port', 'ifName', 'interface', 'ifDescr', 'port_id'],
  device: ['device', 'instance', 'host'],
  status: ['status', 'ifOperStatus'],
  admin_status: ['admin_status', 'ifAdminStatus', 'enabled'],
  speed: ['speed', 'ifHighSpeed', 'ifSpeed'],
  description: ['description', 'ifAlias', 'port_name'],
  value: ['value'],
  vlan: ['vlan', 'untagged_vlan'],
  poe_status: ['poe_status', 'pethPsePortDetectionStatus'],
  lag: ['lag'],
  type: ['type', 'ifType'],
  connector: ['connector', 'ifConnectorPresent'],
  mgmt_only: ['mgmt_only'],
  expected: ['expected'],
  ifDescr: ['ifDescr'],
  model: ['model'],
  member: ['member'],
  module: ['module'],
  number: ['number', 'port_num'],
  lane: ['lane'],
};

type Column = keyof ColumnMapping;

/** Table of the ports, with the fields that name them. */
export interface PortsTable {
  frame: DataFrame;
  port: Field;
  device?: Field;
}

export interface TableOptions {
  /** Tables chosen by refId or name. */
  frames: { ports?: string; alerts?: string; layouts?: string };
  /** Fields to read for the columns that have another name. */
  columns: ColumnMapping;
}

export interface ReadOptions extends StateOptions {
  columns: ColumnMapping;
  expectedUp: ExpectedUp;
}

/** Field whose name or display name is `name`, ignoring case. */
export function findField(frame: DataFrame, name: string): Field | undefined {
  const wanted = name.trim().toLowerCase();
  // The length first: thousands of series are asked for a dozen names.
  const isWanted = (text: string | undefined) => text?.length === wanted.length && text.toLowerCase() === wanted;
  return frame.fields.find((f) => isWanted(f.name) || isWanted(f.config.displayName));
}

/** Fields of a column, by preference: the one chosen in the options, else those that have one of its names. */
export function columnFields(frame: DataFrame, column: Column, columns: ColumnMapping): Field[] {
  const chosen = columns[column] ? findField(frame, columns[column]) : undefined;
  return chosen ? [chosen] : COLUMNS[column].flatMap((name) => findField(frame, name) ?? []);
}

const frameLabel = (frame: DataFrame) => frame.name || frame.refId || 'unnamed';

/** The frame as a table of ports, if it has a port column. A labelled series is not a table. */
function portsTable(frame: DataFrame, columns: ColumnMapping): PortsTable | undefined {
  // Thousands of series: told apart before their names are compared.
  if (frame.fields.every((field) => field.labels || field.type === FieldType.time)) {
    return undefined;
  }
  const [port] = columnFields(frame, 'port', columns);
  if (!port || port.labels) {
    return undefined;
  }
  // In the metrics of UnPoller, known by port_id, name is the switch and instance the exporter.
  const unpoller = port.name === 'port_id' && !(columns.device && findField(frame, columns.device));
  const device = unpoller
    ? (findField(frame, 'device') ?? findField(frame, 'name'))
    : columnFields(frame, 'device', columns)[0];
  return { frame, port, device };
}

/**
 * The table chosen in the options, else the first one with a port column. The panel does not join tables itself: the
 * others are reported, unless the table was chosen.
 */
export function findPortsTable(
  frames: DataFrame[],
  { frames: { ports: wanted }, columns }: TableOptions
): { table?: PortsTable; issues: Issue[] } {
  const tables = frames.flatMap((frame) => portsTable(frame, columns) ?? []);
  const chosen = wanted ? tables.find(({ frame }) => frame.refId === wanted || frame.name === wanted) : undefined;
  if (chosen) {
    return { table: chosen, issues: [] };
  }
  const [table, ...others] = tables;
  const issues: Issue[] = others.map(({ frame }) => ({
    kind: 'ignored-frame',
    level: 'warning',
    message: `Table "${frameLabel(frame)}" also has a port column and is ignored. Join it to "${frameLabel(table.frame)}" with a transformation.`,
  }));
  if (wanted) {
    const message = `No table "${wanted}" with a port column: the ports are found by the columns.`;
    issues.unshift({ kind: 'missing-frame', level: 'warning', message });
  }
  return { table, issues };
}

export const noPortsIssue = (): Issue => ({
  kind: 'no-ports-frame',
  level: 'warning',
  message: `No table with a port column (${COLUMNS.port.join(', ')}), and no labelled series of ports.`,
});

/** Reads a column in a row: the first of its fields that has a value there. */
export function columnReader(frame: DataFrame, column: Column, columns: ColumnMapping): (row: number) => unknown {
  const fields = columnFields(frame, column, columns);
  return (row) => {
    for (const { values } of fields) {
      if (toText(values[row]) !== undefined) {
        return values[row];
      }
    }
    return undefined;
  };
}

/** ifSpeed of a port faster than this gauge of 32 bits can tell (RFC 2863). */
const IF_SPEED_MAX = 4294967295;

/** Reads the speed in Mbit/s. IF-MIB gives ifHighSpeed in Mbit/s and ifSpeed in bit/s, as Zabbix and LibreNMS do. */
function speedReader(frame: DataFrame, columns: ColumnMapping): (row: number) => number | undefined {
  const fields = columnFields(frame, 'speed', columns).map(({ name, values }) => ({
    values,
    inBits: name.toLowerCase() === 'ifspeed',
  }));
  return (row) => {
    for (const { values, inBits } of fields) {
      const speed = toNumber(values[row]);
      if (speed !== undefined && !(inBits && speed === IF_SPEED_MAX)) {
        return inBits ? speed / 1e6 : speed;
      }
    }
    return undefined;
  };
}

/** 0 is no aggregate: IEEE8023-LAG-MIB gives it to the ports that are in none. */
const aggregate = (raw: unknown) => (toNumber(raw) === 0 ? undefined : toText(raw));

const POSITION_PARTS = ['member', 'module', 'number', 'lane'] as const;

/**
 * Rows to leave out of a table with a time: all but the latest of each port. The rows of the same time stay, as in a
 * table without time, for the placement to report them.
 */
function outdatedRows(frame: DataFrame, keyOf: (row: number) => string): (row: number) => boolean {
  const time = frame.fields.find((f) => f.type === FieldType.time);
  if (!time) {
    return () => false;
  }
  const at = (row: number) => Number(time.values[row] ?? NaN);
  const latest = new Map<string, number>();
  for (let row = 0; row < frame.length; row++) {
    latest.set(keyOf(row), Math.max(at(row) || 0, latest.get(keyOf(row)) ?? 0));
  }
  return (row) => at(row) < (latest.get(keyOf(row)) ?? 0);
}

/** One port per row; the rows without a port name are counted in the issues. */
export function readPorts(
  { frame, port: name, device }: PortsTable,
  options: ReadOptions
): { ports: Port[]; issues: Issue[] } {
  const { columns } = options;
  const reader = (column: Column) => columnReader(frame, column, columns);
  const [status, admin, expected] = [reader('status'), reader('admin_status'), reader('expected')];
  const [type, connector] = [reader('type'), reader('connector')];
  const speed = speedReader(frame, columns);
  const [mgmtOnly, descr] = [reader('mgmt_only'), reader('ifDescr')];
  const [description, vlan] = [reader('description'), reader('vlan')];
  const [poe, lag, model] = [reader('poe_status'), reader('lag'), reader('model')];
  const named = columnFields(frame, 'ifDescr', columns)[0] === name;
  const parts = POSITION_PARTS.map((part) => ({ part, read: reader(part) }));
  const number = reader('number');
  const isOutdated = outdatedRows(frame, (row) =>
    JSON.stringify([device?.values[row], name.values[row], number(row) ?? null])
  );
  const ports: Port[] = [];
  const unnamed: number[] = [];
  for (let row = 0; row < frame.length; row++) {
    const port = toText(name.values[row]);
    if (!port) {
      unnamed.push(row + 1);
      continue;
    }
    if (isOutdated(row)) {
      continue;
    }
    const imposed: Partial<Position> = {};
    for (const { part, read } of parts) {
      const value = toNumber(read(row));
      if (value !== undefined && Number.isInteger(value) && value >= 0) {
        imposed[part] = value;
      }
    }
    const facts = { name: port, description: toText(description(row)), expected: toBoolean(expected(row)) };
    ports.push({
      name: port,
      device: toText(device?.values[row]) ?? '',
      row,
      state: portState(
        { status: status(row), admin: admin(row), expected: isExpected(options.expectedUp, facts) },
        options
      ),
      speed: speed(row),
      type: toText(type(row)),
      connector: toBoolean(connector(row)),
      mgmtOnly: toBoolean(mgmtOnly(row)),
      description: facts.description,
      vlan: toText(vlan(row)),
      poe: poeState(poe(row)),
      lag: aggregate(lag(row)),
      model: toText(model(row)),
      descr: named ? undefined : toText(descr(row)),
      imposed,
    });
  }
  const issues: Issue[] = [];
  if (unnamed.length > 0) {
    const rows = `${unnamed.slice(0, 5).join(', ')}${unnamed.length > 5 ? '...' : ''}`;
    issues.push({
      kind: 'missing-name',
      level: 'warning',
      message: `${unnamed.length} ${unnamed.length === 1 ? 'row has' : 'rows have'} no port name (row ${rows}).`,
    });
  }
  return { ports, issues };
}
