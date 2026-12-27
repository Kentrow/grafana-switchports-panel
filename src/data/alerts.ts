import { DataFrame, Field, FieldType, PanelData } from '@grafana/data';
import { Alert, Port } from '../types';
import { columnFields, findField, TableOptions } from './mapping';
import { seriesOf, SeriesLabels, seriesNames } from './series';
import { toText } from './text';

export interface AlertOptions extends TableOptions, SeriesLabels {
  /** Severities drawn as critical, ignoring case. */
  criticalSeverities: string[];
}

/** An active alert, with the switch and the names of the port that it gives. */
export interface FoundAlert extends Omit<Alert, 'port'> {
  device?: string;
  ports: string[];
}

/** Tells a table or a series of alerts: by its alertname, or because the options choose it. */
export function isAlertsFrame(frame: DataFrame, chosen?: string): boolean {
  return (
    (!!chosen && (frame.refId === chosen || frame.name === chosen)) ||
    !!findField(frame, 'alertname') ||
    frame.fields.some((field) => field.labels?.alertname !== undefined)
  );
}

const isActive = (state: string | undefined) => state?.toLowerCase() !== 'pending';

type Read = Omit<FoundAlert, 'critical'>;

/** An alert whose last point is far from the end of the data is over. */
const isOver = (last: number, step: number | undefined, end: number | undefined) =>
  end !== undefined && step !== undefined && end - last > 2 * step;

/**
 * The current alerts of a table with a row per sample, as Prometheus gives a range query in Table format: the same alert
 * is there at several times. In any other table, the time is that of the alert, however old.
 */
function currentRows(alerts: Array<{ alert: Read; time: number }>, end: number | undefined): Read[] {
  const latest = new Map<string, { alert: Read; time: number }>();
  let sampled = false;
  for (const row of alerts) {
    const key = JSON.stringify(row.alert);
    const previous = latest.get(key);
    sampled ||= previous !== undefined && previous.time !== row.time;
    if (!previous || row.time > previous.time) {
      latest.set(key, row);
    }
  }
  if (!sampled) {
    return alerts.map(({ alert }) => alert);
  }
  const times = [...new Set(alerts.map(({ time }) => time))].sort((a, b) => a - b);
  const step = Math.min(...times.slice(1).map((time, i) => time - times[i]));
  return [...latest.values()].filter(({ time }) => !isOver(time, step, end)).map(({ alert }) => alert);
}

/** The alerts of a table, one per row. */
function tableAlerts(frame: DataFrame, { columns }: AlertOptions, end: number | undefined): Read[] {
  const text = (field: Field | undefined, row: number) => toText(field?.values[row]);
  const [name, severity, state] = ['alertname', 'severity', 'alertstate'].map((column) => findField(frame, column));
  const time = frame.fields.find((field) => field.type === FieldType.time);
  const [device] = columnFields(frame, 'device', columns);
  const ports = columnFields(frame, 'port', columns);
  const rows = Array.from({ length: frame.length }, (_, row) => row).filter((row) => isActive(text(state, row)));
  return currentRows(
    rows.map((row) => ({
      time: Number(time?.values[row] ?? 0),
      alert: {
        name: text(name, row) ?? 'Alert',
        device: text(device, row),
        ports: ports.flatMap((field) => text(field, row) ?? []),
        severity: text(severity, row),
      },
    })),
    end
  );
}

/**
 * The alerts of labelled series, as Prometheus gives ALERTS. Over a range, those that ended before its end are still
 * there: only the ones that last until then are active.
 */
function seriesAlerts(frame: DataFrame, options: AlertOptions, end: number | undefined) {
  const interval = frame.fields.find((f) => f.type === FieldType.time)?.config.interval ?? undefined;
  return seriesOf([frame]).flatMap(({ labels, value, time, step }): Read[] => {
    if (isOver(time, interval ?? step, end) || !Number(value) || !isActive(labels.alertstate)) {
      return [];
    }
    return [{ ...seriesNames(labels, options), name: labels.alertname ?? 'Alert', severity: toText(labels.severity) }];
  });
}

/** Active alerts of the frames of alerts. `end` is that of the time range, in ms. */
export function readAlerts(frames: DataFrame[], options: AlertOptions, end?: number): FoundAlert[] {
  const critical = new Set(options.criticalSeverities.map((s) => s.trim().toLowerCase()));
  return frames
    .flatMap((frame) =>
      frame.fields.some((field) => field.labels) ? seriesAlerts(frame, options, end) : tableAlerts(frame, options, end)
    )
    .map((alert) => ({ ...alert, critical: critical.has(alert.severity?.toLowerCase() ?? '') }));
}

const alertOf = ({ name, severity, critical, ports }: FoundAlert): Alert => ({
  name,
  critical,
  ...(severity !== undefined && { severity }),
  ...(ports.length > 0 && { port: ports[0] }),
});

/** Each alert to its port, else to its switch, else apart when the switch is not there. */
export function assignAlerts(
  ports: Port[],
  alerts: FoundAlert[]
): { ports: Port[]; devices: Map<string, Alert[]>; others: FoundAlert[] } {
  const byName = new Map<string, Map<string, Port>>();
  for (const port of ports) {
    const names = byName.get(port.device) ?? new Map<string, Port>();
    byName.set(port.device, names);
    for (const name of [port.name, port.descr]) {
      if (name !== undefined && !names.has(name)) {
        names.set(name, port);
      }
    }
  }
  const only = byName.size === 1 ? ports[0].device : undefined;
  const ofPorts = new Map<Port, Alert[]>();
  const devices = new Map<string, Alert[]>();
  const others: FoundAlert[] = [];
  const add = <K>(map: Map<K, Alert[]>, key: K, alert: Alert) => map.set(key, [...(map.get(key) ?? []), alert]);
  for (const alert of alerts) {
    const device = alert.device ?? only;
    const names = device === undefined ? undefined : byName.get(device);
    if (device === undefined || !names) {
      others.push(alert);
      continue;
    }
    const port = alert.ports.map((name) => names.get(name)).find((p) => p !== undefined);
    if (port) {
      add(ofPorts, port, alertOf(alert));
    } else {
      add(devices, device, alertOf(alert));
    }
  }
  const found = ofPorts.size === 0 ? ports : ports.map((p) => (ofPorts.has(p) ? { ...p, alerts: ofPorts.get(p) } : p));
  return { ports: found, devices, others };
}

/** End of the data, in ms: a range such as today ends after the query, where no series can go. */
export const dataEnd = ({ timeRange, request }: PanelData): number =>
  Math.min(timeRange.to.valueOf(), request?.startTime ?? Infinity);
