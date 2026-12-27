import {
  DataFrame,
  Field,
  FieldColorModeId,
  formattedValueToString,
  getDisplayProcessor,
  getFieldColorModeForField,
  GrafanaTheme2,
  ThresholdsMode,
} from '@grafana/data';
import { ColourColumn, colourColumns, columnRange } from '../data/colour';
import { toText } from '../data/text';
import { ColumnMapping, Port } from '../types';

/** What the value of a port adds to the drawing of its state. */
export interface PortLook {
  /** Colour of the port, with a colour that can be read over it. */
  fill?: string;
  text?: string;
  /** Colour at the bottom of a port without link: a free socket has a VLAN, but is not active. */
  band?: string;
  /** The value, with its unit. */
  valueText?: string;
  /** Column that gave the value. */
  column?: string;
}

interface ColourItem {
  text: string;
  color: string;
}

/** Meaning of the colours of a column: a list of values or of ranges, or a gradient between two values. */
export type ColourKey = { title: string } & (
  { items: ColourItem[] } | { gradient: string[]; min: string; max: string }
);

export interface LookOptions {
  /** Columns that give the colour, variables already replaced. */
  valueFields: string[];
  columns: ColumnMapping;
}

type Display = (value: unknown) => ColourItem;

interface Colour extends ColourColumn {
  title: string;
  display: Display;
  /** Values that gave a colour to a port, by text. */
  used: Map<string, string>;
}

const GRADIENT_STEPS = 5;

const { compare } = new Intl.Collator('en', { numeric: true });

const isEmpty = (value: unknown) => toText(value) === undefined || (typeof value === 'number' && Number.isNaN(value));

/** A colour of the palette of the theme for each value, given in the order of the values, not in that of the rows. */
function paletteDisplay(field: Field, theme: GrafanaTheme2): Display {
  const texts = new Set(field.values.flatMap((v: unknown) => toText(v) ?? []));
  const { palette } = theme.visualization;
  const colours = new Map([...texts].sort(compare).map((text, i) => [text, palette[i % palette.length]]));
  return (value) => {
    const text = toText(value) ?? '';
    return { text, color: theme.visualization.getColorByName(colours.get(text) ?? palette[0]) };
  };
}

/** Text and colour that Grafana gives to a value, on the scale of its own column. */
function fieldDisplay(field: Field, theme: GrafanaTheme2, timeZone: string): Display {
  const scaled = { ...field, state: { ...field.state, range: columnRange(field) } };
  const process = getDisplayProcessor({ field: scaled, theme, timeZone });
  return (value) => {
    const display = process(value);
    return {
      text: formattedValueToString(display),
      color: theme.visualization.getColorByName(display.color ?? theme.colors.success.main),
    };
  };
}

/** Texts of the ranges between the thresholds: < 50%, 50% - 80%, ≥ 80%. */
function thresholdItems({ field, display }: Colour, theme: GrafanaTheme2): ColourItem[] {
  const { mode, steps = [] } = field.config.thresholds ?? {};
  const textOf = (value: number) => (mode === ThresholdsMode.Percentage ? `${value}%` : display(value).text);
  return steps.map(({ color, value }, i) => {
    const next = steps[i + 1];
    const text =
      i === 0 ? `< ${textOf(next.value)}` : next ? `${textOf(value)} - ${textOf(next.value)}` : `≥ ${textOf(value)}`;
    return { text, color: theme.visualization.getColorByName(color) };
  });
}

function keyOf(colour: Colour, theme: GrafanaTheme2): ColourKey {
  const { title, field, categorical, display, used } = colour;
  if (categorical || field.config.mappings?.length) {
    const items = [...used].map(([text, color]) => ({ text, color }));
    return { title, items: items.sort((a, b) => compare(a.text, b.text)) };
  }
  const mode = getFieldColorModeForField(field);
  if (mode.isContinuous) {
    const { min, max, delta } = columnRange(field);
    const steps = Array.from({ length: GRADIENT_STEPS }, (_, i) => min + (delta * i) / (GRADIENT_STEPS - 1));
    return { title, gradient: steps.map((v) => display(v).color), min: display(min).text, max: display(max).text };
  }
  if (mode.id === FieldColorModeId.Thresholds && (field.config.thresholds?.steps.length ?? 0) > 1) {
    return { title, items: thresholdItems(colour, theme) };
  }
  return { title, items: [...new Set(used.values())].map((color) => ({ text: title, color })) };
}

/**
 * Looks of the ports, and the key of their colours. A value colours an active port, and one that nothing monitors; a
 * port in fault, disabled or without link keeps the drawing of its state.
 */
export function portLooks(
  ports: Port[],
  frame: DataFrame | undefined,
  { valueFields, columns }: LookOptions,
  theme: GrafanaTheme2,
  timeZone: string
): { looks: Map<Port, PortLook>; keys: ColourKey[]; missing: string[] } {
  const looks = new Map<Port, PortLook>();
  if (!frame) {
    return { looks, keys: [], missing: [] };
  }
  const { fields, missing } = colourColumns(frame, valueFields, columns);
  const colours = fields.map((column): Colour => ({
    ...column,
    title: column.field.config.displayName || column.field.name,
    display: column.categorical ? paletteDisplay(column.field, theme) : fieldDisplay(column.field, theme, timeZone),
    used: new Map(),
  }));
  // A thousand ports share a handful of colours.
  const contrasts = new Map<string, string>();
  const textOn = (fill: string) => {
    const text = contrasts.get(fill) ?? theme.colors.getContrastText(fill);
    contrasts.set(fill, text);
    return text;
  };
  for (const port of ports) {
    const colour = colours.find(({ field }) => !isEmpty(field.values[port.row]));
    if (!colour) {
      continue;
    }
    const { text: valueText, color } = colour.display(colour.field.values[port.row]);
    const look: PortLook = { valueText, column: colour.title };
    if (port.state === 'up' || (port.state === 'unknown' && !colour.categorical)) {
      look.fill = color;
      look.text = textOn(color);
    } else if (colour.categorical && port.state !== 'disabled' && port.state !== 'fault') {
      look.band = color;
    }
    if (look.fill ?? look.band) {
      colour.used.set(valueText, color);
    }
    looks.set(port, look);
  }
  return { looks, keys: colours.filter((c) => c.used.size > 0).map((c) => keyOf(c, theme)), missing };
}
