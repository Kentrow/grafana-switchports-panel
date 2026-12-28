import { Block, LayoutBlock, MAX_SLOTS, Media, Port, PortState, Position, Slot } from '../types';

/** A port with its position, both from its name and from the data. */
export interface Placed {
  port: Port;
  position: Position;
  prefix: string;
}

/** What the drawing of the slots tells about the data. */
export interface SlotNotes {
  shared: Port[];
  samePosition: Port[];
  /** Ports out of the blocks of the layouts table. */
  outside: Port[];
  sparse: boolean;
}

const LANE_COUNTS = [2, 4, 8];

/** States that no neighbour may hide, the most telling first. */
const TELLING: PortState[] = ['up', 'fault', 'expected'];
const rank = ({ state }: Port) => (TELLING.includes(state) ? TELLING.length - TELLING.indexOf(state) : 0);

/** The interface to draw first: the one that is up, else in trouble, else the fastest. The name makes the order of the rows neutral. */
const byImportance = (a: Port, b: Port) =>
  rank(b) - rank(a) || (b.speed ?? 0) - (a.speed ?? 0) || (a.name < b.name ? -1 : 1);

/** Draws one of the interfaces of a place, and notes the others. */
function pick(items: Placed[], notes: SlotNotes): { port: Port; shared: Port[] } {
  const [port, ...shared] = items.map((i) => i.port).sort(byImportance);
  const prefixes = new Set(items.map((i) => i.prefix));
  if (shared.length > 0 && (prefixes.size < items.length || items.some((i) => i.port.imposed.number !== undefined))) {
    notes.samePosition.push(...shared);
  } else {
    notes.shared.push(...shared);
  }
  return { port, shared };
}

function slotContent(items: Placed[], firstLane: number, notes: SlotNotes) {
  const whole = items.filter((i) => i.position.lane === undefined);
  const lanes = items.filter((i) => i.position.lane !== undefined);
  // The first lane alone is the whole port: Arista names a 100G port Ethernet49/1.
  if (lanes.length === 0 || (whole.length === 0 && lanes.every((i) => i.position.lane === firstLane))) {
    return { kind: 'port' as const, ...pick(items, notes) };
  }
  // Aruba CX lists a port and its lanes together whatever its mode, and Nokia SR Linux leaves a port up, without speed,
  // once broken out: the lanes count when one of them tells something that the port does not, or when only they have a
  // speed.
  const hasSpeed = (i: Placed) => (i.port.speed ?? 0) > 0;
  const wholeIsUp = whole.some((i) => i.port.state === 'up');
  const telling = lanes.some(({ port: { state } }) => (state === 'expected' ? !wholeIsUp : TELLING.includes(state)));
  const brokenOut = telling || (lanes.some(hasSpeed) && !whole.some(hasSpeed));
  if (whole.length > 0 && !brokenOut) {
    const { port, shared } = pick(whole, notes);
    const others = lanes.map((i) => i.port);
    notes.shared.push(...others);
    return { kind: 'port' as const, port, shared: [...shared, ...others] };
  }
  const count = Math.max(...lanes.map((i) => i.position.lane ?? 0)) - firstLane + 1;
  const shared = whole.map((i) => i.port);
  notes.shared.push(...shared);
  const ports = Array.from({ length: LANE_COUNTS.find((n) => n >= count) ?? count }, (_, k) => {
    const same = lanes.filter((i) => i.position.lane === firstLane + k);
    if (same.length === 0) {
      return undefined;
    }
    const picked = pick(same, notes);
    shared.push(...picked.shared);
    return picked.port;
  });
  return { kind: 'lanes' as const, lanes: ports, shared };
}

export interface BlockInput {
  items: Placed[];
  media: Media;
  rows: number;
  /** Number of the first slot, so that the ports keep their column when the first ones are missing. */
  start: number;
  /** Number of the first lane of the device: 0 for Junos and Cumulus Linux, 1 for the others. */
  firstLane: number;
  order?: LayoutBlock['order'];
}

function groupByNumber(items: Placed[]): Map<number, Placed[]> {
  const byNumber = new Map<number, Placed[]>();
  for (const item of items) {
    const same = byNumber.get(item.position.number);
    if (same) {
      same.push(item);
    } else {
      byNumber.set(item.position.number, [item]);
    }
  }
  return byNumber;
}

/** Slots of these numbers, with an empty one for each number without interface. */
function slotsOf(
  numbers: number[],
  items: Placed[],
  { media, rows, firstLane, order = 'column' }: Omit<BlockInput, 'items' | 'start'>,
  notes: SlotNotes
): Block {
  const byNumber = groupByNumber(items);
  const columns = Math.ceil(numbers.length / rows);
  const slots = numbers.map((number, i): Slot => {
    const place =
      order === 'row'
        ? { number, column: i % columns, row: Math.floor(i / columns) }
        : { number, column: Math.floor(i / rows), row: i % rows };
    const same = byNumber.get(number);
    return same ? { ...place, ...slotContent(same, firstLane, notes) } : { ...place, kind: 'empty' };
  });
  return { media, rows, columns, slots };
}

/** Block of the ports, from the first number, or a lower one that a port has, to the last one. */
export function buildBlock({ items, start: first, ...input }: BlockInput, notes: SlotNotes): Block {
  let numbers = [...new Set(items.map((i) => i.position.number))].sort((a, b) => a - b);
  const start = Math.min(first, numbers[0]);
  const span = numbers[numbers.length - 1] - start + 1;
  if (span <= MAX_SLOTS) {
    numbers = Array.from({ length: span }, (_, i) => start + i);
  } else {
    notes.sparse = true;
  }
  return slotsOf(numbers, items, input, notes);
}

/** Slots of an imposed block: a port takes several numbers when they count its lanes. */
export const slotCount = ({ first, last, step }: Pick<LayoutBlock, 'first' | 'last' | 'step'>) =>
  Math.floor((last - first) / step) + 1;

const divisor = (a: number, b: number): number => (b === 0 ? a : divisor(b, a % b));

/**
 * Block that the layouts table imposes, with all its slots. With a step, the numbers between two ports are the lanes of
 * the first one: Ethernet0 and Ethernet2 are the halves of a port that has four.
 */
export function buildLayoutBlock(
  { first, last, step, order }: LayoutBlock,
  { items, firstLane, ...input }: Omit<BlockInput, 'start' | 'order'>,
  notes: SlotNotes
): Block {
  const numbers = Array.from({ length: slotCount({ first, last, step }) }, (_, i) => first + i * step);
  const offset = ({ position }: Placed) => (position.number - first) % step;
  const widths = new Map<number, number>();
  for (const item of items) {
    const port = item.position.number - offset(item);
    widths.set(port, divisor(widths.get(port) ?? step, offset(item)));
  }
  const onPorts = items.map((item): Placed => {
    if (step === 1 || item.position.lane !== undefined) {
      return item;
    }
    const number = item.position.number - offset(item);
    return { ...item, position: { ...item.position, number, lane: firstLane + offset(item) / widths.get(number)! } };
  });
  return slotsOf(numbers, onPorts, { ...input, order, firstLane }, notes);
}

/**
 * Tells whether a position is that of a port of the block, or of one of its lanes. A port that names its own lane does
 * not count the lanes in its number: between two steps, it has no place there.
 */
export const isInBlock = ({ first, last, step }: LayoutBlock, { number, lane }: Position) =>
  number >= first &&
  number < last - ((last - first) % step) + step &&
  (lane === undefined || (number - first) % step === 0);
