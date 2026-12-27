import { InterpolateFunction } from '@grafana/data';

/** Between the values of a multi-value variable: names can hold commas, never this control character. */
const SEPARATOR = '\u001f';

/** Format of replaceVariables that keeps the values of a multi-value variable apart. */
const keepApart = (value: unknown) => (Array.isArray(value) ? value.join(SEPARATOR) : String(value));

const split = (text: string) =>
  text
    .split(SEPARATOR)
    .map((v) => v.trim())
    .filter(Boolean);

/** Entries of a list option with their variables replaced, the values of a multi-value variable apart. */
export function resolveList(values: string[], replaceVariables: InterpolateFunction): string[] {
  return values.flatMap((v) => split(replaceVariables(v, undefined, keepApart)));
}

/** Name of the variable of an option, written with or without $ and braces. */
export const variableName = (text: string) => text.trim().replace(/^\$\{?|\}$/g, '');

/** Values of a dashboard variable; none when the dashboard has no such variable. */
export function variableValues(text: string, replaceVariables: InterpolateFunction): string[] {
  const name = variableName(text);
  const expression = `\${${name}}`;
  const value = name ? replaceVariables(expression, undefined, keepApart) : expression;
  return value === expression ? [] : split(value);
}
