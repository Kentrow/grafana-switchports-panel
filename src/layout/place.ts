import { interfaceKind } from '../naming/kind';
import { MAX_LANES, readNames } from '../naming/read';
import { tokenize } from '../naming/tokens';
import { DeviceLayout, Issue, Naming, Port, RowsOption } from '../types';
import { buildBands } from './bands';
import {
  ambiguousIssue,
  duplicateIssue,
  hiddenIssue,
  samePositionIssue,
  sharedIssue,
  sparseIssue,
  unplacedIssue,
  virtualIssue,
} from './issues';
import { Placed, SlotNotes } from './slots';

export interface PlaceOptions {
  naming: Naming;
  /** Rows of the ports; auto: two over 12 ports. */
  rows: RowsOption;
  /** Interfaces to leave out, * allowed, ignoring case. */
  hidden: string[];
  showManagement: boolean;
}

export interface Placement {
  devices: DeviceLayout[];
  issues: Issue[];
}

/** Matcher of the names of a list, where * stands for anything. */
function nameMatcher(patterns: string[]): (name: string) => boolean {
  const filled = patterns.map((p) => p.trim()).filter(Boolean);
  if (filled.length === 0) {
    return () => false;
  }
  const escaped = filled.map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*'));
  const pattern = new RegExp(`^(?:${escaped.join('|')})$`, 'i');
  return (name) => pattern.test(name);
}

/** Number of the first port: 0 when the most frequent prefix has a port 0, else 1. */
function originOf(placed: Placed[]): number {
  const counts = new Map<string, number>();
  placed.forEach((p) => counts.set(p.prefix, (counts.get(p.prefix) ?? 0) + 1));
  const most = Math.max(...counts.values());
  return placed.some((p) => p.position.number === 0 && counts.get(p.prefix) === most) ? 0 : 1;
}

/** What makes a row another port than the one before: its name, and its number when the data gives one. */
const keyOf = ({ name, imposed: { member, module, number, lane } }: Port) =>
  number === undefined ? name : JSON.stringify([name, member, module, number, lane]);

function placeDevice(device: string, rows: Port[], options: PlaceOptions, isHidden: (name: string) => boolean) {
  const seen = new Set<string>();
  const duplicates: Port[] = [];
  const hidden: Port[] = [];
  const virtual: Port[] = [];
  const management: Port[] = [];
  const candidates: Port[] = [];
  const lists = { virtual, management, port: candidates };
  for (const port of rows) {
    const kind = interfaceKind(port);
    if (kind !== 'virtual' && seen.has(keyOf(port))) {
      duplicates.push(port);
    } else {
      seen.add(keyOf(port));
      (isHidden(port.name) ? hidden : lists[kind]).push(port);
    }
  }

  const reading = readNames(
    candidates.map((p) => p.name),
    options.naming
  );
  const managementNames = new Set(reading.management);
  const placed: Placed[] = [];
  const unplaced: Port[] = [];
  for (const port of candidates) {
    const position = { ...reading.positions.get(port.name), ...port.imposed };
    const { number, lane } = position;
    if (number === undefined && managementNames.has(port.name)) {
      management.push(port);
    } else if (number === undefined || (lane !== undefined && lane > MAX_LANES)) {
      unplaced.push(port);
    } else {
      placed.push({ port, position: { ...position, number }, prefix: tokenize(port.name)?.prefix ?? '' });
    }
  }
  if (!options.showManagement) {
    hidden.push(...management.splice(0));
  }

  const notes: SlotNotes = { shared: [], samePosition: [], sparse: false };
  const bands = buildBands(placed, {
    rows: options.rows,
    origin: originOf(placed),
    firstLane: placed.some((p) => p.position.lane === 0) ? 0 : 1,
    notes,
  });
  const layout: DeviceLayout = { device, management, bands, unplaced };
  const issues = [
    ...duplicateIssue(device, duplicates),
    ...unplacedIssue(device, unplaced),
    ...samePositionIssue(device, notes.samePosition),
    ...(reading.ambiguous && placed.some((p) => p.port.imposed.number === undefined) ? [ambiguousIssue(device)] : []),
    ...(notes.sparse ? [sparseIssue(device)] : []),
    ...sharedIssue(device, notes.shared),
    ...virtualIssue(device, virtual),
    ...hiddenIssue(device, hidden),
  ];
  return { layout, issues };
}

/**
 * Placement engine: the front panel of each device, in the order of the data. Pure: the same ports and options always
 * give the same layout, and every port is in it or in the issues.
 */
export function placePorts(ports: Port[], options: PlaceOptions): Placement {
  const byDevice = new Map<string, Port[]>();
  for (const port of ports) {
    const rows = byDevice.get(port.device);
    if (rows) {
      rows.push(port);
    } else {
      byDevice.set(port.device, [port]);
    }
  }
  const isHidden = nameMatcher(options.hidden);
  const placed = [...byDevice].map(([device, rows]) => placeDevice(device, rows, options, isHidden));
  return { devices: placed.map((p) => p.layout), issues: placed.flatMap((p) => p.issues) };
}
