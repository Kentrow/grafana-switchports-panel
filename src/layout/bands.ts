import { Band, Block, LayoutBlock, Media, Port, RowsOption } from '../types';
import { buildBlock, buildLayoutBlock, isInBlock, Placed, slotCount, SlotNotes } from './slots';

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
  /** Blocks that the layouts table imposes on the device. */
  layouts: LayoutBlock[];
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
function splitMain(all: Placed[], origin: number): MainParts & { cagesFrom?: number } {
  // A port 0 of another family, next to ports that count from 1, would shift all of them: it goes apart.
  const counted = all.filter((i) => i.position.number >= origin);
  const items = counted.length > 0 ? counted : all;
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
  const apart: Placed[][] = items.length < all.length ? [all.filter((i) => i.position.number < origin)] : [];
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

const rowsFor = (rows: RowsOption, count: number) => (rows === 'auto' ? (count > SMALL_MODULE ? 2 : 1) : rows);

const mostlyCages = (items: Placed[]) => items.filter((i) => mediaOf(i.port) === 'cage').length > items.length / 2;

/** The ports of a module, with the blocks that the table imposes on it. */
interface Module {
  items: Placed[];
  layouts: LayoutBlock[];
}

/** Blocks that the table imposes on a module, then one of the ports that it leaves out. */
function imposedBlocks({ items, layouts }: Module, small: boolean, { rows, firstLane, notes }: BandContext): Block[] {
  const auto = rowsFor(rows, Math.max(...layouts.map(slotCount)));
  const media = (of: Placed[]): Media => (small || mostlyCages(of) ? 'cage' : 'copper');
  // The first block that has a number takes its ports: none is drawn twice.
  const rest = new Set(items);
  const blocks = layouts.map((layout) => {
    const inside = [...rest].filter((i) => isInBlock(layout, i.position));
    inside.forEach((i) => rest.delete(i));
    const input = { items: inside, media: layout.media ?? media(inside), rows: layout.rows ?? auto, firstLane };
    return buildLayoutBlock(layout, input, notes);
  });
  const outside = [...rest];
  if (outside.length === 0) {
    return blocks;
  }
  notes.outside.push(...outside.map((i) => i.port));
  const start = Math.min(...numbersOf(outside));
  return [...blocks, buildBlock({ items: outside, media: media(outside), rows: auto, start, firstLane }, notes)];
}

/** Blocks of the main module of a band: its ports, then its cages. */
function mainBlocks(module: Module, context: BandContext): Block[] {
  if (module.layouts.length > 0) {
    return imposedBlocks(module, false, context);
  }
  const { origin, firstLane, notes } = context;
  const parts = splitMain(module.items, origin);
  const span = parts.main.length ? Math.max(...numbersOf(parts.main)) - origin + 1 : 0;
  const rows = rowsFor(context.rows, span);
  const build = (items: Placed[], start: number, media: Media) =>
    buildBlock({ items, media, rows, start, firstLane }, notes);
  const firstOf = (items: Placed[]) => Math.min(...numbersOf(items));
  return [
    ...(parts.main.length ? [build(parts.main, origin, mostlyCages(parts.main) ? 'cage' : 'copper')] : []),
    ...(parts.cages.length
      ? [build(parts.cages, Math.min(firstOf(parts.cages), parts.cagesFrom ?? Infinity), 'cage')]
      : []),
    ...parts.apart.map((items) => build(items, firstOf(items), 'cage')),
  ];
}

/** Blocks of a band: the main module, then the small modules on its right, on as many rows. */
function bandBlocks(main: Module, smallModules: Module[], context: BandContext): Block[] {
  const { origin, firstLane, notes } = context;
  const blocks = mainBlocks(main, context);
  const rows = Math.max(...blocks.map((block) => block.rows));
  return [
    ...blocks,
    ...smallModules.flatMap((module) =>
      module.layouts.length > 0
        ? imposedBlocks(module, true, context)
        : [buildBlock({ items: module.items, media: 'cage', rows, start: origin, firstLane }, notes)]
    ),
  ];
}

/**
 * Bands of a device: one per member of a stack, one per module when a member has several large ones. The number of
 * ports decides, never their state, so that a link that goes down does not move anything.
 */
export function buildBands(items: Placed[], context: BandContext): Band[] {
  const { layouts } = context;
  /** The blocks for a module are those that name it, and those that name none for a main one. */
  const moduleOf = (module: number | undefined, ports: Placed[], isMain: boolean): Module => ({
    items: ports,
    layouts: layouts.filter((l) => (l.module === undefined ? isMain : l.module === module)),
  });
  return inOrder(groupBy(items, (i) => i.position.member)).flatMap(([member, ofMember]): Band[] => {
    const modules = inOrder(groupBy(ofMember, (i) => i.position.module));
    const isLarge = (ports: Placed[]) => numbersOf(ports).size > SMALL_MODULE;
    const memberOf = member !== undefined && { member };
    if (modules.filter(([, ports]) => isLarge(ports)).length > 1) {
      return modules.map(([module, ports]) => ({
        ...memberOf,
        ...(module !== undefined && { module }),
        blocks: bandBlocks(moduleOf(module, ports, isLarge(ports)), [], context),
      }));
    }
    const largest = Math.max(...modules.map(([, ports]) => numbersOf(ports).size));
    const main = modules.findIndex(([, ports]) => numbersOf(ports).size === largest);
    const [first, ...small] = [modules[main], ...modules.filter((_, i) => i !== main)].map(([module, ports], i) =>
      moduleOf(module, ports, i === 0)
    );
    return [{ ...memberOf, blocks: bandBlocks(first, small, context) }];
  });
}
