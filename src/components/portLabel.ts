import { DataFrame, FieldConfig } from '@grafana/data';
import { extraText } from '../data/card';
import { columnFields, findField } from '../data/mapping';
import { COLUMN_NAMES, ColumnMapping, Port, PortLabel } from '../types';
import { PortLook } from './portLook';

export interface LabelOptions {
  label: PortLabel;
  /** Replaces the label when it is not empty. */
  labelTemplate: string;
  columns: ColumnMapping;
}

/** Text of a port, from its number on the front panel. */
export type LabelOf = (port: Port, number: string, look?: PortLook) => string;

const PLACEHOLDER = /\{([^{}]+)\}/g;

/** Columns that the template names. */
export const labelNames = ({ labelTemplate }: Pick<LabelOptions, 'labelTemplate'>): string[] =>
  [...labelTemplate.matchAll(PLACEHOLDER)].map(([, name]) => name.trim());

/** Fields of a column of the template: by its name in the contract, such as vlan, else by its own. */
function fieldsOf(frame: DataFrame, name: string, columns: ColumnMapping) {
  const column = COLUMN_NAMES.find((c) => c.toLowerCase() === name.toLowerCase());
  const own = findField(frame, name);
  return [...(column ? columnFields(frame, column, columns) : []), ...(own ? [own] : [])];
}

/**
 * Label of the ports: their number, their value, their VLAN, or a template such as {number} {vlan}, where {value} is the
 * colour value with its unit. The template is read once for all the ports.
 */
export function portLabel(
  { label, labelTemplate, columns }: LabelOptions,
  frame: DataFrame | undefined,
  defaults: FieldConfig = {}
): LabelOf {
  if (labelTemplate.trim() === '') {
    switch (label) {
      case 'number':
        return (_port, number) => number;
      case 'value':
        return (_port, _number, look) => look?.valueText ?? '';
      case 'vlan':
        return (port) => port.vlan ?? '';
      case 'none':
        return () => '';
    }
  }
  const fields = new Map(labelNames({ labelTemplate }).map((n) => [n, frame ? fieldsOf(frame, n, columns) : []]));
  return (port, number, look) => {
    const cell = (name: string): string => {
      if (name === 'number') {
        return number;
      }
      if (name === 'value') {
        return look?.valueText ?? '';
      }
      const texts = (fields.get(name) ?? []).map((field) => extraText(field, port.row, defaults));
      return texts.find((text) => text !== undefined) ?? '';
    };
    return labelTemplate.replace(PLACEHOLDER, (_match, name: string) => cell(name.trim())).trim();
  };
}

const MAX_FONT = 12;
const MIN_FONT = 7;
/** Width of a character, for a font of 1 px. */
const CHARACTER = 0.58;

/** Font size of a label in a port, in pixels: 0 when it does not fit. A number always does. */
export function labelFontSize(text: string, width: number): number {
  if (text === '') {
    return 0;
  }
  if (/^\d{1,3}$|^M$/.test(text)) {
    return Math.min(MAX_FONT, width * (text.length > 2 ? 0.45 : 0.55));
  }
  const size = Math.min(MAX_FONT, (width - 2) / (text.length * CHARACTER));
  return size < MIN_FONT ? 0 : size;
}
