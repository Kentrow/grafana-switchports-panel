import { Band, Block, Media, Port, RowsOption } from '../types';
import { buildBlock, Placed, SlotNotes } from './slots';

/** Up to this many ports, a module is a small one, on one row. */
export const SMALL_MODULE = 12;

/** Uplinks numbered after the ports: up to 12 after 48, up to 6 after 24. A switch of 32 or 36 ports is uniform. */
const UPLINKS_AFTER = [
  { main: 48, max: 60 },
  { main: 24, max: 30 },
];

interface BandContext {
  rows: RowsOption;
  /** Number of the first port of the device: 0 when it has a port 0, else 1. */
  origin: number;
  firstLane: number;
  notes: SlotNotes;
}

/** Copper or cage from the interface type of NetBox. ifType cannot tell: it is 6 for every Ethernet port. */
export function mediaOf({ type = '' }: Port): Media | undefined {
  if (/base-t(x|1)?\b|_fixed$/i.test(type)) {
    return 'copper';
  }
  return /base-|sfp|cfp|xfp|gbic|xenpak|base-?x2/i.test(type) ? 'cage' : undefined;
}

const numbersOf = (items: Placed[]) => new Set(items.map((i) => i.position.number));

function groupBy<K>(items: Placed[], key: (item: Placed) => K): Map<K, Placed[]> {
  const groups = new Map<K, Placed[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) {
      group.push(item);
    } else {
      groups.set(k, [item]);
    }
  }
  return groups;
}

/** Keys in ascending order, the ports without a member or a module first. */
const inOrder = (groups: Map<number | undefined, Placed[]>) =>
  [...groups.entries()].sort(([a], [b]) => (a ?? -1) - (b ?? -1));

/** The numbers of two groups are those of different sockets, unless one has the lanes of the ports of the other. */
function countsAgain(group: Placed[], others: Placed[]): boolean {
  const whole = new Set(others.filter((o) => o.position.lane === undefined).map((o) => o.position.number));
  const broken = numbersOf(others.filter((o) => o.position.lane !== undefined));
  return group.some(({ position: { number, lane } }) => (lane === undefined ? whole : broken).has(number));
}

interface MainParts {
  main: Placed[];
  cages: Placed[];
  /** Prefixes that count from 1 again: Gi0/1 next to Fa0/1. */
  apart: Placed[][];
}

/** Splits a module between its main ports and its cages, from the types, the prefixes and the numbers. */
function splitMain(items: Placed[], origin: number): MainParts & { cagesFrom?: number } {
  const [first = [], ...others] = [
    ...groupBy(
      items.filter((i) => i.port.imposed.number === undefined),
      (i) => i.prefix
    ).entries(),
  ]
    .sort(([a, x], [b, y]) => numbersOf(y).size - numbersOf(x).size || (a < b ? -1 : 1))
    .map(([, group]) => group);
  let main = [...first, ...items.filter((i) => i.port.imposed.number !== undefined)];
  const cages: Placed[] = [];
  const apart: Placed[][] = [];
  const mainSize = numbersOf(main).size;
  const mainEnd = Math.max(...numbersOf(main));
  for (const group of others) {
    if (countsAgain(group, [...main, ...cages])) {
      apart.push(group);
      continue;
    }
    // Among the main ports, another prefix is one of them at another speed, often broken out.
    main.push(...group.filter((i) => i.position.number <= mainEnd));
    const after = group.filter((i) => i.position.number > mainEnd);
    const size = numbersOf(after).size;
    (size <= SMALL_MODULE && size * 2 < mainSize ? cages : main).push(...after);
  }
  const media = main.map((i) => mediaOf(i.port));
  const inCages = media.filter((m) => m === 'cage').length;
  if (inCages > 0 && inCages < media.filter((m) => m === 'copper').length) {
    cages.push(...main.filter((_, i) => media[i] === 'cage'));
    main = main.filter((_, i) => media[i] !== 'cage');
  }
  const count = Math.max(...numbersOf(main)) - origin + 1;
  const uplinks = UPLINKS_AFTER.find((u) => count > u.main && count <= u.max);
  if (uplinks) {
    const from = origin + uplinks.main;
    const isUplink = (i: Placed) => i.position.number >= from && mediaOf(i.port) !== 'copper';
    const found = main.filter(isUplink);
    if (found.length > 0) {
      cages.push(...found);
      main = main.filter((i) => !isUplink(i));
      return { main, cages, apart, cagesFrom: from };
    }
  }
  return { main, cages, apart };
}

const mostlyCages = (items: Placed[]) => items.filter((i) => mediaOf(i.port) === 'cage').length > items.length / 2;

/** Blocks of a band: the main module, its cages, then the small modules on its right. */
function bandBlocks(main: Placed[], smallModules: Placed[][], context: BandContext): Block[] {
  const { origin, firstLane, notes } = context;
  const parts = splitMain(main, origin);
  const span = parts.main.length ? Math.max(...numbersOf(parts.main)) - origin + 1 : 0;
  const rows = context.rows === 'auto' ? (span > SMALL_MODULE ? 2 : 1) : context.rows;
  const build = (items: Placed[], start: number, media: Media) =>
    buildBlock({ items, media, rows, start, firstLane }, notes);
  const firstOf = (items: Placed[]) => Math.min(...numbersOf(items));
  return [
    ...(parts.main.length ? [build(parts.main, origin, mostlyCages(parts.main) ? 'cage' : 'copper')] : []),
    ...(parts.cages.length
      ? [build(parts.cages, Math.min(firstOf(parts.cages), parts.cagesFrom ?? Infinity), 'cage')]
      : []),
    ...parts.apart.map((items) => build(items, firstOf(items), 'cage')),
    ...smallModules.map((items) => build(items, origin, 'cage')),
  ];
}

/**
 * Bands of a device: one per member of a stack, one per module when a member has several large ones. The number of
 * ports decides, never their state, so that a link that goes down does not move anything.
 */
export function buildBands(items: Placed[], context: BandContext): Band[] {
  return inOrder(groupBy(items, (i) => i.position.member)).flatMap(([member, ofMember]): Band[] => {
    const modules = inOrder(groupBy(ofMember, (i) => i.position.module));
    const memberOf = member !== undefined && { member };
    if (modules.filter(([, ports]) => numbersOf(ports).size > SMALL_MODULE).length > 1) {
      return modules.map(([module, ports]) => ({
        ...memberOf,
        ...(module !== undefined && { module }),
        blocks: bandBlocks(ports, [], context),
      }));
    }
    const largest = Math.max(...modules.map(([, ports]) => numbersOf(ports).size));
    const main = modules.findIndex(([, ports]) => numbersOf(ports).size === largest);
    const small = modules.filter((_, i) => i !== main).map(([, ports]) => ports);
    return [{ ...memberOf, blocks: bandBlocks(modules[main][1], small, context) }];
  });
}
