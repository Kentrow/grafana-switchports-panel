import { DataFrame, Field, FieldType } from '@grafana/data';
import { COLUMN_NAMES, ColumnMapping } from '../types';
import { columnFields, findField } from './mapping';
import { toText } from './text';

/** A column that gives the colour of the ports. */
export interface ColourColumn {
  field: Field;
  /** A text or a VLAN without value mappings: each value has a colour of its own, a scale means nothing. */
  categorical: boolean;
}

const isColumn = (name: string): name is keyof ColumnMapping => (COLUMN_NAMES as readonly string[]).includes(name);

/** The value column, unless the options give its field to another column: status mapped to Value for instance. */
function valueColumn(frame: DataFrame, columns: ColumnMapping): Field[] {
  const others = Object.entries(columns).filter(([column]) => column !== 'value');
  const taken = new Set(others.map(([, name]) => findField(frame, name)));
  return columnFields(frame, 'value', columns).filter((field) => !taken.has(field));
}

/**
 * Columns that give the colour, in the order of the option, each found by its name in the contract, such as speed, or
 * by its own. Without any, the value column.
 */
export function colourColumns(
  frame: DataFrame,
  names: string[],
  columns: ColumnMapping
): { fields: ColourColumn[]; missing: string[] } {
  const vlans = new Set(columnFields(frame, 'vlan', columns));
  const missing: string[] = [];
  const found = names.flatMap((text) => {
    const name = text.trim();
    const column = COLUMN_NAMES.find((c) => c.toLowerCase() === name.toLowerCase());
    const fields = column && isColumn(column) ? columnFields(frame, column, columns) : [];
    const own = fields.length > 0 ? fields : [findField(frame, name)].filter((f) => f !== undefined);
    if (own.length === 0) {
      missing.push(name);
    }
    return own;
  });
  const fields = names.length > 0 ? [...new Set(found)] : valueColumn(frame, columns);
  return {
    fields: fields.map((field) => ({
      field,
      categorical: (field.type !== FieldType.number || vlans.has(field)) && !field.config.mappings?.length,
    })),
    missing,
  };
}

/**
 * Range of the values of a column, for its colours. Grafana has a single one for all the series of a panel: next to
 * speeds in thousands, every load would have the colour of zero.
 */
export function columnRange({ config, values }: Field): { min: number; max: number; delta: number } {
  const numbers = values.flatMap((v: unknown) => {
    const n = toText(v) === undefined ? NaN : Number(v);
    return Number.isFinite(n) ? [n] : [];
  });
  const min = config.min ?? (numbers.length > 0 ? Math.min(...numbers) : 0);
  const max = config.max ?? (numbers.length > 0 ? Math.max(...numbers) : 0);
  return { min, max, delta: max - min };
}
