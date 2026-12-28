import { PanelModel } from '@grafana/data';
import { COLUMN_NAMES, SwitchPortsOptions } from './types';

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
const flag = (value: unknown) => (typeof value === 'boolean' ? value : undefined);
/** A number, or a number written as text, at least `min`. */
const number = (value: unknown, min: number) => {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n >= min ? n : undefined;
};
const oneOf = <T>(value: unknown, values: readonly T[]) => values.find((v) => v === value);

/** The defined entries only: an option left undefined takes its default. */
function defined<T extends object>(entries: { [K in keyof T]?: T[K] | undefined }): Partial<T> {
  return Object.fromEntries(Object.entries(entries).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** The texts of a list, numbers included; nothing when it has none, unless the user emptied it. */
function texts(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const items = value.flatMap((item) => (typeof item === 'string' || typeof item === 'number' ? [String(item)] : []));
  return items.length || !value.length ? items : undefined;
}

/** The entries of these names that are texts. */
function textEntries(value: unknown, names: readonly string[]): Record<string, string> | undefined {
  if (!isObject(value)) {
    return undefined;
  }
  return Object.fromEntries(
    names.flatMap((name) => {
      const entry = text(value[name]);
      return entry === undefined ? [] : [[name, entry]];
    })
  );
}

/** Without its $, Grafana does not see the variable as a dependency and never draws the panel again. */
function variable(value: unknown): string | undefined {
  const name = text(value)?.trim();
  return name && !name.startsWith('$') ? `$${name}` : name;
}

/**
 * Options in the current shape: those the panel knows, of the right type. Unknown options and values of a wrong type
 * are left out, so that their defaults apply and the panel never breaks on options saved by another version or edited
 * by hand in the panel JSON.
 */
export function sanitizeOptions(options: Partial<SwitchPortsOptions>): Partial<SwitchPortsOptions> {
  const o: Loose = isObject(options) ? options : {};
  return defined<SwitchPortsOptions>({
    frames: textEntries(o.frames, ['ports', 'alerts', 'layouts']),
    upValues: texts(o.upValues),
    faultValues: texts(o.faultValues),
    seriesDeviceLabels: texts(o.seriesDeviceLabels),
    seriesPortLabels: texts(o.seriesPortLabels),
    columns: textEntries(o.columns, COLUMN_NAMES),
    valueFields: texts(o.valueFields),
    criticalSeverities: texts(o.criticalSeverities),
    naming: oneOf(o.naming, ['auto', 'member/module/port', 'module/port', 'module/port/lane', 'port/lane'] as const),
    rows: o.rows === 'auto' ? 'auto' : oneOf(number(o.rows, 1), [1, 2] as const),
    portsPerGroup: number(o.portsPerGroup, 0),
    hidden: texts(o.hidden),
    showManagement: flag(o.showManagement),
    devices: texts(o.devices),
    portSize: number(o.portSize, 1),
    label: oneOf(o.label, ['number', 'value', 'vlan', 'none'] as const),
    labelTemplate: text(o.labelTemplate),
    showSummary: flag(o.showSummary),
    showLegend: flag(o.showLegend),
    highlightVariable: variable(o.highlightVariable),
    tooltip: flag(o.tooltip),
    cardColumns: texts(o.cardColumns),
    expectedUp: oneOf(o.expectedUp, ['none', 'description', 'expected'] as const),
  });
}

/**
 * Brings options saved by another version of the plugin to the current shape. Grafana calls it when the plugin version
 * of a panel differs from the installed one; the dashboard keeps the old options until it is saved.
 */
export function migrateOptions(panel: PanelModel<Partial<SwitchPortsOptions>>): Partial<SwitchPortsOptions> {
  return sanitizeOptions(panel.options);
}
