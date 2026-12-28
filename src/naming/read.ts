import { Naming, Position } from '../types';
import { NameTokens, tokenize } from './tokens';

export interface NameReading {
  positions: Map<string, Position>;
  /** Management ports, known by a name shorter than the others or of another family. */
  management: string[];
  /** Names that give no position. */
  unreadable: string[];
  /** Nothing tells the modules from the broken out ports: the Naming option decides. */
  ambiguous: boolean;
}

type Parsed = NameTokens & { name: string };

/** A port breaks out into 8 lanes at most (800G into 8 x 100G). */
export const MAX_LANES = 8;

/** Nexus fabric extenders are numbered from 100: Ethernet101/1/24. */
const FIRST_FABRIC_EXTENDER = 100;

/** From this many ports of a few lanes each, they are ports broken out rather than modules of a few ports. */
const MANY_PORTS = 9;

const last = (p: Parsed) => p.numbers[p.numbers.length - 1];
const beforeLast = (p: Parsed) => p.numbers[p.numbers.length - 2];
const distinct = (values: number[]) => new Set(values).size;
const parentOf = (p: Parsed) => p.numbers.slice(0, -1).join('/');

/** Position of a name with as many numbers as the shape of the device. The third of four is a subslot, always 0. */
function positionOf(numbers: readonly number[]): Position | undefined {
  switch (numbers.length) {
    case 1:
      return { number: numbers[0] };
    case 2:
      return { module: numbers[0], number: numbers[1] };
    case 3:
      return { member: numbers[0], module: numbers[1], number: numbers[2] };
    case 4:
      return { member: numbers[0], module: numbers[1], number: numbers[3] };
    default:
      return undefined;
  }
}

/** The management port of a switch: Gi0/0 next to Gi1/0/1, Fa0 next to Gi1/0/1, eth0 next to swp1. */
function isManagement(p: Parsed, all: Parsed[]): boolean {
  const longer = all.filter((o) => o.numbers.length > p.numbers.length);
  const sameLength = all.filter((o) => o.numbers.length === p.numbers.length);
  if (p.numbers[0] === 0 && longer.length > sameLength.length) {
    return p.numbers.every((n) => n === 0) || longer.every((o) => o.numbers[0] !== 0);
  }
  return /^(eth|em)$/i.test(p.prefix) && all.filter((o) => o.prefix !== p.prefix).length > all.length / 2;
}

/** The last numbers can be lanes: small, and for some ports only. */
const fewLanes = (group: Parsed[]) => Math.max(...group.map(last)) <= MAX_LANES;

/**
 * Number of numbers that a port has on this device, lanes left out, whatever the prefixes: a breakout port may take
 * another prefix with its new speed.
 */
function shapeOf(parsed: Parsed[]): { base: number; ambiguous: boolean } {
  const byLength = new Map<number, Parsed[]>();
  for (const p of parsed) {
    byLength.set(p.numbers.length, [...(byLength.get(p.numbers.length) ?? []), p]);
  }
  const [length, group] = [...byLength.entries()].sort(([a, x], [b, y]) => y.length - x.length || a - b)[0];
  if (length === 1) {
    return { base: 1, ambiguous: false };
  }
  // The most frequent shape can be the lanes of the ports broken out, when they outnumber the ports left whole.
  const whole = byLength.get(length - 1);
  if (whole && fewLanes(group)) {
    const parents = new Set(group.map(parentOf));
    if (whole.every((p) => !parents.has(p.numbers.join('/')))) {
      return { base: length - 1, ambiguous: false };
    }
  }
  const ports = distinct(group.map(beforeLast));
  const lanes = distinct(group.map(last));
  if (fewLanes(group) && ports > lanes && ports >= MANY_PORTS) {
    return { base: length - 1, ambiguous: false };
  }
  return { base: length, ambiguous: fewLanes(group) && ports >= 3 && ports >= lanes };
}

const FORCED: Record<Exclude<Naming, 'auto'>, number> = {
  'member/module/port': 3,
  'module/port': 2,
  'module/port/lane': 2,
  'port/lane': 1,
};

function read(p: Parsed, base: number, naming: Naming): Position | undefined {
  const extra = p.numbers.length - base;
  const lane = p.lane !== undefined && { lane: p.lane };
  if (extra === 0) {
    const position = positionOf(p.numbers);
    return position && { ...position, ...lane };
  }
  if (extra !== 1 || p.lane !== undefined) {
    return undefined;
  }
  if (base === 2 && naming !== 'module/port/lane' && p.numbers[0] >= FIRST_FABRIC_EXTENDER) {
    return positionOf(p.numbers);
  }
  const position = positionOf(p.numbers.slice(0, -1));
  return position && last(p) <= MAX_LANES ? { ...position, lane: last(p) } : undefined;
}

/**
 * Positions of the ports of one device from all their names together: Ethernet49/1 is a port broken out next to
 * Ethernet48, and the first port of module 49 next to Ethernet49/32. The order of the names does not matter.
 */
export function readNames(names: string[], naming: Naming): NameReading {
  const reading: NameReading = { positions: new Map(), management: [], unreadable: [], ambiguous: false };
  const parsed: Parsed[] = [];
  for (const name of names) {
    const tokens = tokenize(name);
    if (!tokens) {
      reading.unreadable.push(name);
    } else if (tokens.letterModule !== undefined) {
      reading.positions.set(name, { module: tokens.letterModule, number: tokens.numbers[0] });
    } else {
      parsed.push({ ...tokens, name });
    }
  }
  const ports: Parsed[] = [];
  for (const p of parsed) {
    if (isManagement(p, parsed)) {
      reading.management.push(p.name);
    } else {
      ports.push(p);
    }
  }
  if (ports.length === 0) {
    return reading;
  }
  const { base, ambiguous } = naming === 'auto' ? shapeOf(ports) : { base: FORCED[naming], ambiguous: false };
  reading.ambiguous = ambiguous;
  for (const p of ports) {
    const position = read(p, base, naming);
    if (position) {
      reading.positions.set(p.name, position);
    } else {
      reading.unreadable.push(p.name);
    }
  }
  return reading;
}

/** Ports from which their numbers can show that they count the lanes. */
const MIN_COUNTED = 8;

/**
 * Lanes that the numbers of the ports count, as on SONiC: Ethernet0, Ethernet4, Ethernet8. Only sure when every number
 * is there; most of them going by 4 is a sign that a port is broken out.
 */
export function laneStep(numbers: number[]): number | 'unsure' | undefined {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  if (sorted.length < MIN_COUNTED || sorted[0] !== 0) {
    return undefined;
  }
  const step = [8, 4].find((n) => sorted.every((number, i) => number === n * i));
  return step ?? (sorted.filter((n) => n % 4 === 0).length * 2 > sorted.length ? 'unsure' : undefined);
}
