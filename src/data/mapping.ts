import { DataFrame, Field, FieldType } from '@grafana/data';
import { ColumnMapping, Issue, Port, Position } from '../types';
import { portState } from './status';

/** Columns of the ports table, each with the other names it is found under (data contract of src/README.md). */
const COLUMNS: Record<keyof ColumnMapping, readonly string[]> = {
  port: ['port', 'ifName', 'interface', 'ifDescr', 'port_id'],
  device: ['device', 'instance', 'host'],
  status: ['status', 'ifOperStatus'],
  speed: ['speed', 'ifHighSpeed'],
  type: ['type', 'ifType'],
  connector: ['connector', 'ifConnectorPresent'],
  mgmt_only: ['mgmt_only'],
  ifDescr: ['ifDescr'],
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
  frames: { ports?: string };
  /** Fields to read for the columns that have another name. */
  columns: ColumnMapping;
}

export interface ReadOptions {
  columns: ColumnMapping;
  /** Status values that mean an active link. */
  upValues: string[];
}

/** Field whose name or display name is `name`, ignoring case. */
export function findField(frame: DataFrame, name: string): Field | undefined {
  const wanted = name.trim().toLowerCase();
  return frame.fields.find((f) => f.name.toLowerCase() === wanted || f.config.displayName?.toLowerCase() === wanted);
}

/** Fields of a column, by preference: the one chosen in the options, else those that have one of its names. */
function columnFields(frame: DataFrame, column: Column, columns: ColumnMapping): Field[] {
  const chosen = columns[column] ? findField(frame, columns[column]) : undefined;
  return chosen ? [chosen] : COLUMNS[column].flatMap((name) => findField(frame, name) ?? []);
}

export function toText(raw: unknown): string | undefined {
  if (raw === null || raw === undefined) {
    return undefined;
  }
  const text = String(raw).trim();
  return text === '' ? undefined : text;
}

export function toNumber(raw: unknown): number | undefined {
  const text = toText(raw);
  const n = Number(text);
  return text !== undefined && Number.isFinite(n) ? n : undefined;
}

/** Booleans, also as text and as the TruthValue of SNMP, where 2 means false. */
export function toBoolean(raw: unknown): boolean | undefined {
  const text = toText(raw)?.toLowerCase();
  if (text === undefined) {
    return undefined;
  }
  if (['true', '1', 'yes', 'y'].includes(text)) {
    return true;
  }
  return ['false', '0', '2', 'no', 'n'].includes(text) ? false : undefined;
}

const frameLabel = (frame: DataFrame) => frame.name || frame.refId || 'unnamed';

/** The frame as a table of ports, if it has a port column. A labelled series is not a table. */
function portsTable(frame: DataFrame, columns: ColumnMapping): PortsTable | undefined {
  const [port] = columnFields(frame, 'port', columns);
  if (!port || port.labels || findField(frame, 'alertname')) {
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
  { columns, upValues }: ReadOptions
): { ports: Port[]; issues: Issue[] } {
  /** Value of a column: the first of its fields that has one for the row. */
  const reader = (column: Column) => {
    const fields = columnFields(frame, column, columns);
    return (row: number): unknown => {
      for (const field of fields) {
        if (toText(field.values[row]) !== undefined) {
          return field.values[row];
        }
      }
      return undefined;
    };
  };
  const [status, speed, type, connector] = [reader('status'), reader('speed'), reader('type'), reader('connector')];
  const [mgmtOnly, descr] = [reader('mgmt_only'), reader('ifDescr')];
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
    ports.push({
      name: port,
      device: toText(device?.values[row]) ?? '',
      row,
      state: portState(status(row), upValues),
      speed: toNumber(speed(row)),
      type: toText(type(row)),
      connector: toBoolean(connector(row)),
      mgmtOnly: toBoolean(mgmtOnly(row)),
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
