import { InterpolateFunction } from '@grafana/data';

/** Between the values of a multi-value variable: names can hold commas, never this control character. */
const SEPARATOR = '\u001f';

/** Format of replaceVariables that keeps the values of a multi-value variable apart. */
const keepApart = (value: unknown) => (Array.isArray(value) ? value.join(SEPARATOR) : String(value));

/** Entries of a list option with their variables replaced, the values of a multi-value variable apart. */
export function resolveList(values: string[], replaceVariables: InterpolateFunction): string[] {
  return values
    .flatMap((v) => replaceVariables(v, undefined, keepApart).split(SEPARATOR))
    .map((v) => v.trim())
    .filter(Boolean);
}
