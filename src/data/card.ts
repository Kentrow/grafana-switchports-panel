import { DataFrame, Field, FieldConfig, FieldType, formattedValueToString } from '@grafana/data';
import { COLUMN_NAMES, ColumnMapping } from '../types';
import { columnFields, findField } from './mapping';
import { toText } from './text';

/** Columns of the card that are not in the contract: all of them, or those of the options, in their order. */
export function extraFields(frame: DataFrame, columns: ColumnMapping, chosen: string[]): Field[] {
  if (chosen.length > 0) {
    return chosen.flatMap((name) => findField(frame, name) ?? []);
  }
  // The model only serves the placement: the card is the one place that shows it.
  const told = COLUMN_NAMES.filter((column) => column !== 'model');
  const known = new Set(told.flatMap((column) => columnFields(frame, column, columns)));
  return frame.fields.filter((field) => field.type !== FieldType.time && !known.has(field));
}

/**
 * Text of an extra column. The unit of the panel is meant for the colour, not for a serial number: only the settings of
 * the column itself count.
 */
export function extraText(field: Field, row: number, defaults: FieldConfig): string | undefined {
  const value: unknown = field.values[row];
  const text = toText(value);
  const { unit, mappings } = field.config;
  const isOwn = (unit && unit !== defaults.unit) || (mappings?.length && mappings !== defaults.mappings);
  if (text !== undefined && isOwn && field.display) {
    return formattedValueToString(field.display(value));
  }
  return typeof value === 'number' && !Number.isInteger(value) ? String(Number(value.toPrecision(4))) : text;
}
