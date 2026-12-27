import { Block, Media, Port, PortState, Position, Slot } from '../types';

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
  sparse: boolean;
}

/** A block never has more slots than this: beyond, one wrong number would shrink all the ports. */
export const MAX_SLOTS = 128;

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
}

/** Slots of a block, filled column by column, with an empty one for each missing number. */
export function buildBlock({ items, media, rows, start, firstLane }: BlockInput, notes: SlotNotes): Block {
  const byNumber = new Map<number, Placed[]>();
  for (const item of items) {
    const same = byNumber.get(item.position.number);
    if (same) {
      same.push(item);
    } else {
      byNumber.set(item.position.number, [item]);
    }
  }
  let numbers = [...byNumber.keys()].sort((a, b) => a - b);
  const span = numbers[numbers.length - 1] - start + 1;
  if (span <= MAX_SLOTS) {
    numbers = Array.from({ length: span }, (_, i) => start + i);
  } else {
    notes.sparse = true;
  }
  const slots = numbers.map((number, i): Slot => {
    const place = { number, column: Math.floor(i / rows), row: i % rows };
    const same = byNumber.get(number);
    return same ? { ...place, ...slotContent(same, firstLane, notes) } : { ...place, kind: 'empty' };
  });
  return { media, rows, columns: Math.ceil(slots.length / rows), slots };
}
