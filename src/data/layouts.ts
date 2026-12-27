import { DataFrame } from '@grafana/data';
import { slotCount } from '../layout/slots';
import { MAX_LANES } from '../naming/read';
import { ColumnMapping, Issue, LayoutBlock, MAX_SLOTS } from '../types';
import { columnFields, findField } from './mapping';
import { toNumber, toText } from './text';

/** Tells whether the options choose this frame, by the refId of its query or by its name. */
const isChosen = (frame: DataFrame, chosen: string | undefined) =>
  !!chosen && (frame.refId === chosen || frame.name === chosen);

/** Tells the table of the layouts: by its first and last columns, or because the options choose it. */
export function isLayoutsFrame(frame: DataFrame, columns: ColumnMapping, chosen?: string): boolean {
  if (isChosen(frame, chosen)) {
    return true;
  }
  return !!findField(frame, 'first') && !!findField(frame, 'last') && columnFields(frame, 'port', columns).length === 0;
}

const isWhole = (value: number | undefined, min: number): value is number =>
  value !== undefined && Number.isInteger(value) && value >= min;

const MEDIA = ['copper', 'cage'] as const;
const ORDERS = ['column', 'row'] as const;

/**
 * Blocks of ports that the tables of the layouts impose, one per row: those of the table that the options choose, else of
 * all. The rows that make no block are reported.
 */
export function readLayouts(all: DataFrame[], chosen?: string): { layouts: LayoutBlock[]; issues: Issue[] } {
  const wanted = all.filter((frame) => isChosen(frame, chosen));
  const frames = wanted.length > 0 ? wanted : all;
  const layouts: LayoutBlock[] = [];
  const invalid: number[] = [];
  const unknown = new Set<string>();
  for (const frame of frames) {
    const cell = (name: string, row: number): unknown => findField(frame, name)?.values[row];
    /** One of the words that a column accepts, or none, which is reported when there is something else. */
    const word = <T extends string>(name: string, row: number, accepted: readonly T[]): T | undefined => {
      const text = toText(cell(name, row));
      const found = accepted.find((w) => w === text?.toLowerCase());
      if (text !== undefined && !found) {
        unknown.add(`${name} "${text}"`);
      }
      return found;
    };
    for (let row = 0; row < frame.length; row++) {
      const [first, last, rows, step = 1] = ['first', 'last', 'rows', 'step'].map((name) => toNumber(cell(name, row)));
      if (
        !isWhole(first, 0) ||
        !isWhole(last, first) ||
        !(rows === undefined || isWhole(rows, 1)) ||
        !(isWhole(step, 1) && step <= MAX_LANES) ||
        slotCount({ first, last, step }) > MAX_SLOTS
      ) {
        invalid.push(row + 1);
        continue;
      }
      const [device, model] = [toText(cell('device', row)), toText(cell('model', row))];
      const [module, media] = [toNumber(cell('module', row)), word('media', row, MEDIA)];
      layouts.push({
        ...(device !== undefined && { device }),
        ...(model !== undefined && { model }),
        ...(module !== undefined && { module }),
        ...{ first, last, step, order: word('order', row, ORDERS) ?? 'column' },
        ...(rows !== undefined && { rows }),
        ...(media && { media }),
      });
    }
  }
  const issue = (message: string): Issue => ({ kind: 'invalid-layout', level: 'warning', message });
  const rows = `row${invalid.length === 1 ? '' : 's'} ${invalid.slice(0, 5).join(', ')}${invalid.length > 5 ? '...' : ''}`;
  return {
    layouts,
    issues: [
      ...(chosen && wanted.length === 0
        ? [
            {
              ...issue(`No table "${chosen}" of layouts: they are found by their columns.`),
              kind: 'missing-frame' as const,
            },
          ]
        : []),
      ...(invalid.length > 0
        ? [
            issue(
              `Layouts: ${rows} left out. A block needs first and last, whole numbers of ${MAX_SLOTS} ports at most, ` +
                `rows of 1 or more and a step of 1 to ${MAX_LANES}.`
            ),
          ]
        : []),
      ...(unknown.size > 0
        ? [
            issue(
              `Layouts: ${[...unknown].join(', ')} not known. The order is column or row, the media copper or cage.`
            ),
          ]
        : []),
    ],
  };
}

/** Blocks of a switch, in the order of the table: those of its name, else of its model, else of every switch. */
export function blocksOf(layouts: LayoutBlock[], device: string, model: string | undefined): LayoutBlock[] {
  const same = (a: string | undefined, b: string | undefined) =>
    a !== undefined && b !== undefined && a.toLowerCase() === b.toLowerCase();
  const own = layouts.filter((block) => same(block.device, device));
  if (own.length > 0) {
    return own;
  }
  const others = layouts.filter((block) => block.device === undefined);
  const ofModel = others.filter((block) => same(block.model, model));
  return ofModel.length > 0 ? ofModel : others.filter((block) => block.model === undefined);
}
