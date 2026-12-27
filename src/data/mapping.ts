import { DataFrame, Field } from '@grafana/data';
import { Issue, Port, Position } from '../types';
import { portState } from './status';

/** Columns of the ports table, each with the other names it is found under (data contract of src/README.md). */
const COLUMNS = {
  port: ['port', 'ifName', 'interface', 'ifDescr', 'port_id'],
  device: ['device', 'instance', 'host'],
  status: ['status', 'ifOperStatus'],
  speed: ['speed', 'ifHighSpeed'],
  type: ['type', 'ifType'],
  connector: ['connector', 'ifConnectorPresent'],
  mgmt_only: ['mgmt_only'],
  descr: ['ifDescr'],
  member: ['member'],
  module: ['module'],
  number: ['number', 'port_num'],
  lane: ['lane'],
} as const;

type Column = keyof typeof COLUMNS;

/** Field whose name or display name is `name`, ignoring case. */
export function findField(frame: DataFrame, name: string): Field | undefined {
  const wanted = name.trim().toLowerCase();
  return frame.fields.find((f) => f.name.toLowerCase() === wanted || f.config.displayName?.toLowerCase() === wanted);
}

/** Field of a column, by the first of its names that the frame has. */
function columnField(frame: DataFrame, column: Column): Field | undefined {
  for (const name of COLUMNS[column]) {
    const field = findField(frame, name);
    if (field) {
      return field;
    }
  }
  return undefined;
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

/** The first table with a port column. The panel does not join tables itself: the others are reported. */
export function findPortsFrame(frames: DataFrame[]): { frame?: DataFrame; issues: Issue[] } {
  const [frame, ...others] = frames.filter((f) => !findField(f, 'alertname') && columnField(f, 'port'));
  if (!frame) {
    const names = COLUMNS.port.join(', ');
    return {
      issues: [{ kind: 'no-ports-frame', level: 'warning', message: `No table with a port column (${names}).` }],
    };
  }
  return {
    frame,
    issues: others.map((other) => ({
      kind: 'ignored-frame',
      level: 'warning',
      message: `Table "${frameLabel(other)}" also has a port column and is ignored. Join it to "${frameLabel(frame)}" with a transformation.`,
    })),
  };
}

/** Device column. In the series of UnPoller, known by port_id, name is the switch and instance the exporter. */
const deviceField = (frame: DataFrame, port: Field | undefined): Field | undefined =>
  port?.name === 'port_id' ? (findField(frame, 'device') ?? findField(frame, 'name')) : columnField(frame, 'device');

const POSITION_PARTS = ['member', 'module', 'number', 'lane'] as const;

/** One port per row; the rows without a port name are counted in the issues. */
export function readPorts(frame: DataFrame, upValues: string[]): { ports: Port[]; issues: Issue[] } {
  const field = (column: Column) => columnField(frame, column);
  const [name, device, status, speed, type, connector, mgmtOnly, descr] = [
    ...[field('port'), deviceField(frame, field('port')), field('status'), field('speed')],
    ...[field('type'), field('connector'), field('mgmt_only'), field('descr')],
  ];
  const parts = POSITION_PARTS.map((part) => ({ part, field: field(part) }));
  const ports: Port[] = [];
  const unnamed: number[] = [];
  for (let row = 0; row < frame.length; row++) {
    const port = toText(name?.values[row]);
    if (!port) {
      unnamed.push(row + 1);
      continue;
    }
    const imposed: Partial<Position> = {};
    for (const { part, field } of parts) {
      const value = toNumber(field?.values[row]);
      if (value !== undefined && Number.isInteger(value) && value >= 0) {
        imposed[part] = value;
      }
    }
    ports.push({
      name: port,
      device: toText(device?.values[row]) ?? '',
      row,
      state: portState(status?.values[row], upValues),
      speed: toNumber(speed?.values[row]),
      type: toText(type?.values[row]),
      connector: toBoolean(connector?.values[row]),
      mgmtOnly: toBoolean(mgmtOnly?.values[row]),
      descr: descr === name ? undefined : toText(descr?.values[row]),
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
