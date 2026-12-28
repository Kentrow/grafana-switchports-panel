import { DataFrame, Field, FieldType, Labels } from '@grafana/data';
import { ColumnMapping, DEFAULT_OPTIONS, Issue } from '../types';
import { toText } from './text';

/** Labels that name the switch, then the port, of a series: the first one that the series has. */
export interface SeriesLabels {
  seriesDeviceLabels: string[];
  seriesPortLabels: string[];
}

export interface SeriesOptions extends SeriesLabels {
  columns: ColumnMapping;
  /** Labels that the panel shows, next to those of the contract. */
  extraLabels?: string[];
}

/** A port known from its series, with a value per column. */
export interface SeriesPort {
  device: string;
  port: string;
  cells: Map<string, unknown>;
}

/** Column of the ports made of series: a metric, or a label. */
export type SeriesColumn = Pick<Field, 'name' | 'type' | 'config' | 'display'>;

export interface SeriesPorts {
  ports: SeriesPort[];
  columns: SeriesColumn[];
  issues: Issue[];
}

/** Labels that fill a column of the ports when no metric does. */
const LABEL_COLUMNS = ['ifDescr', 'ifAlias', 'ifType', 'port_num', 'port_name'];

const VALUE_TYPES = new Set([FieldType.number, FieldType.string, FieldType.boolean]);

const MAX_NAMES = 5;

interface Series {
  field: Field;
  labels: Labels;
  refId: string;
  /** Last value that is not empty, and its time. */
  value: unknown;
  time: number;
  /** Time between its last two points, unknown for a single point. */
  step?: number;
}

const isEmpty = (value: unknown) =>
  value === null || value === undefined || value === '' || (typeof value === 'number' && Number.isNaN(value));

function readField(field: Field, labels: Labels, time: Field | undefined, refId: string): Series {
  let last = field.values.length - 1;
  while (last >= 0 && isEmpty(field.values[last])) {
    last--;
  }
  const at = (row: number) => Number(time?.values[row] ?? 0);
  return {
    field,
    labels,
    refId,
    value: field.values[last],
    time: last < 0 ? -Infinity : at(last),
    step: last > 0 ? at(last) - at(last - 1) : undefined,
  };
}

function hasLabels(labels: Labels): boolean {
  for (const _ in labels) {
    return true;
  }
  return false;
}

/** Labelled series of the frames: one per frame for Prometheus, several in a frame joined on time. */
export function seriesOf(frames: DataFrame[]): Series[] {
  const series: Series[] = [];
  for (const frame of frames) {
    const time = frame.fields.find((f) => f.type === FieldType.time);
    for (const field of frame.fields) {
      if (field.labels && VALUE_TYPES.has(field.type) && hasLabels(field.labels)) {
        series.push(readField(field, field.labels, time, frame.refId ?? ''));
      }
    }
  }
  return series;
}

/** Without a legend, Prometheus writes all the labels: {ifName="Gi1/0/1"}. A legend may also be a label alone. */
const isLegend = (text: string, labels: Labels) => !text.startsWith('{') && !Object.values(labels).includes(text);

/**
 * Names of the columns: the item for Zabbix, the metric for Prometheus. The result of a calculation has none: it takes
 * the legend of its query when all its series share it, else the name of the field, else that of the query.
 */
function columnNames(series: Series[]): (series: Series) => string {
  const legends = new Map<string, string | undefined>();
  const key = ({ refId, field }: Series) => `${refId}\n${field.name}`;
  const metric = ({ labels }: Series) => toText(labels.item) ?? toText(labels.__name__);
  for (const s of series) {
    if (metric(s) === undefined) {
      const text = toText(s.field.config.displayNameFromDS);
      const legend = text !== undefined && isLegend(text, s.labels) ? text : undefined;
      legends.set(key(s), !legends.has(key(s)) || legends.get(key(s)) === legend ? legend : undefined);
    }
  }
  return (s) => {
    const name = s.field.name.trim();
    const own = name === '' || name.toLowerCase() === 'value' ? undefined : name;
    return metric(s) ?? legends.get(key(s)) ?? own ?? (s.refId ? `Value #${s.refId}` : 'Value');
  };
}

/** Tells the series that stopped before the others of their query: the switch does not answer any more. */
function stoppedSeries(series: Series[]): (series: Series) => boolean {
  const newest = new Map<string, Series>();
  for (const s of series) {
    if (s.time > (newest.get(s.refId)?.time ?? -Infinity)) {
      newest.set(s.refId, s);
    }
  }
  return (s) => {
    const { time = 0, step } = newest.get(s.refId) ?? {};
    // Zabbix may store an item only when it changes: an old value is still the current one.
    return step !== undefined && s.labels.item === undefined && time - s.time > step;
  };
}

/** First of the labels that the series has, with its value. */
function labelOf(labels: Labels, names: string[]): { name: string; text: string } | undefined {
  for (const name of names) {
    const text = toText(labels[name]);
    if (text !== undefined) {
      return { name, text };
    }
  }
  return undefined;
}

function unlabelledIssue(names: string[], { seriesDeviceLabels, seriesPortLabels }: SeriesLabels): Issue[] {
  if (names.length === 0) {
    return [];
  }
  const metrics = [...new Set(names)].sort();
  const listed = [...metrics.slice(0, MAX_NAMES), ...(metrics.length > MAX_NAMES ? ['...'] : [])].join(', ');
  const needed = `a label for the switch (${seriesDeviceLabels.join(', ')}) and one for the port (${seriesPortLabels.join(', ')})`;
  const count = names.length === 1 ? '1 series is left out' : `${names.length} series are left out`;
  return [
    {
      kind: 'unlabelled-series',
      level: 'warning',
      message: `${count} (${listed}): ${names.length === 1 ? 'it needs' : 'they need'} ${needed}.`,
    },
  ];
}

const filled = (names: string[], defaults: string[]) => (names.some((n) => n.trim()) ? names : defaults);

/**
 * Labels of the switch, but the one that names the port: node_exporter names the interface device, and the machine
 * instance. In the metrics of UnPoller, known by port_id, name is the switch and instance the exporter.
 */
const deviceLabels = (names: string[], port: string | undefined) =>
  names.flatMap((name) => {
    if (name === port) {
      return [];
    }
    return port === 'port_id' && name === 'instance' ? ['name', name] : [name];
  });

/** UnPoller has no status, and gives the speed in bit/s: 0 without link. */
const UNPOLLER_SPEED = 'unpoller_device_port_port_speed_bps';
const UNPOLLER_COLUMNS = [
  { name: 'status', type: FieldType.string, config: {} },
  { name: 'speed', type: FieldType.number, config: {} },
];

/** The labels of the options, or the defaults when an option was emptied. */
const labelOptions = ({ seriesDeviceLabels, seriesPortLabels }: SeriesLabels): SeriesLabels => ({
  seriesDeviceLabels: filled(seriesDeviceLabels, DEFAULT_OPTIONS.seriesDeviceLabels),
  seriesPortLabels: filled(seriesPortLabels, DEFAULT_OPTIONS.seriesPortLabels),
});

/** Switch and names of the port, short or long, that the labels of a series give. */
export function seriesNames(labels: Labels, options: SeriesLabels): { device?: string; ports: string[] } {
  const { seriesDeviceLabels, seriesPortLabels } = labelOptions(options);
  const port = labelOf(labels, seriesPortLabels);
  const device = labelOf(labels, deviceLabels(seriesDeviceLabels, port?.name));
  return { device: device?.text, ports: seriesPortLabels.flatMap((name) => toText(labels[name]) ?? []) };
}

interface FoundPort {
  device: string;
  port: string;
  /** Label that names the port. */
  label: string;
  /** The latest series of each metric. */
  series: Map<string, Series>;
}

const { compare } = new Intl.Collator('en', { numeric: true });

/**
 * Ports of the labelled series, so that the time series of a monitoring need neither a join nor an inventory: each
 * series gives its last value to its port, in a column named after its metric. The labels that describe the port fill
 * the columns that no metric gives.
 */
export function readSeries(
  frames: DataFrame[],
  { columns: mapping, extraLabels = [], ...saved }: SeriesOptions
): SeriesPorts {
  const labels = labelOptions(saved);
  const all = seriesOf(frames);
  const nameOf = columnNames(all);
  const isStopped = stoppedSeries(all);
  // Thousands of series, and a handful of labels that name their ports.
  const devicesOf = new Map<string, string[]>();
  const deviceNames = (port: string) => {
    const names = devicesOf.get(port) ?? deviceLabels(labels.seriesDeviceLabels, port);
    devicesOf.set(port, names);
    return names;
  };
  // By switch, then by port.
  const found = new Map<string, Map<string, FoundPort>>();
  const metrics = new Map<string, SeriesColumn>();
  const unlabelled: string[] = [];
  for (const series of all) {
    const name = nameOf(series);
    const port = labelOf(series.labels, labels.seriesPortLabels);
    const device = port && labelOf(series.labels, deviceNames(port.name));
    if (!port || !device) {
      unlabelled.push(name);
      continue;
    }
    let ofDevice = found.get(device.text);
    if (!ofDevice) {
      ofDevice = new Map();
      found.set(device.text, ofDevice);
    }
    let entry = ofDevice.get(port.text);
    if (!entry) {
      entry = { device: device.text, port: port.text, label: port.name, series: new Map() };
      ofDevice.set(port.text, entry);
    }
    // A label that changes, such as the description, starts another series: the latest one is the current state.
    const previous = entry.series.get(name);
    if (!previous || series.time > previous.time) {
      entry.series.set(name, series);
    }
    if (!metrics.has(name)) {
      // The name of the series, such as "Gi1/0/1", is not the name of the column.
      const { displayName, displayNameFromDS, ...config } = series.field.config;
      metrics.set(name, { name, type: series.field.type, config, display: series.field.display });
    }
  }

  // An info metric is always 1: what it tells is in its labels.
  const columns = [...metrics.values()].filter((c) => !c.name.endsWith('_info'));
  if (metrics.has(UNPOLLER_SPEED)) {
    columns.push(...UNPOLLER_COLUMNS.filter(({ name }) => !metrics.has(name)));
  }
  const taken = new Set(columns.map((c) => c.name.toLowerCase()));
  const labelNames = [...new Set([...LABEL_COLUMNS, ...Object.values(mapping), ...extraLabels])].filter(
    (name) => name !== '' && !taken.has(name.toLowerCase())
  );
  const used = new Set<string>();
  const foundPorts = [...found.values()].flatMap((ofDevice) => [...ofDevice.values()]);
  const ports = foundPorts.map(({ device, port, label, series }): SeriesPort => {
    const cells = new Map<string, unknown>();
    // The labels of the latest series first: an older one may have a description that was removed or changed.
    const latest = [...series.values()].sort((a, b) => b.time - a.time);
    for (const name of labelNames) {
      if (name === label) {
        continue;
      }
      for (const { labels } of latest) {
        const text = toText(labels[name]);
        if (text !== undefined) {
          cells.set(name, text);
          used.add(name);
          break;
        }
      }
    }
    for (const { name } of columns) {
      const current = series.get(name);
      if (current && !isEmpty(current.value) && !isStopped(current)) {
        cells.set(name, current.value);
      }
    }
    const speed = Number(cells.get(UNPOLLER_SPEED) ?? NaN);
    if (!Number.isNaN(speed)) {
      cells.set('status', cells.get('status') ?? (speed > 0 ? 'up' : 'down'));
      cells.set('speed', cells.get('speed') ?? speed / 1e6);
    }
    return { device, port, cells };
  });
  return {
    ports: ports.sort((a, b) => (a.device === b.device ? compare(a.port, b.port) : compare(a.device, b.device))),
    columns: [...labelNames.filter((n) => used.has(n)).map(labelColumn), ...columns],
    issues: unlabelledIssue(unlabelled, labels),
  };
}

const labelColumn = (name: string): SeriesColumn => ({ name, type: FieldType.string, config: {} });
