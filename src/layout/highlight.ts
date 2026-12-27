import { nameMatcher } from '../data/match';
import { Port } from '../types';
import { DrawnPort } from './ports';

/** Names under which a port is found: short, long, and each after its switch. */
const namesOf = ({ device, name, descr }: Port): string[] =>
  (descr === undefined ? [name] : [name, descr]).flatMap((text) => [text, `${device}:${text}`]);

/**
 * Rows of the ports that the values name, * allowed. None when no port matches, so that a panel without them stays as it
 * is, nor when all of them do: there is nothing to tell apart.
 */
export function highlightedRows(ports: DrawnPort[], values: string[]): Set<number> | undefined {
  if (values.length === 0) {
    return undefined;
  }
  const matches = nameMatcher(values);
  const found = ports.filter(({ port, shared }) => [port, ...shared].some((p) => namesOf(p).some(matches)));
  return found.length === 0 || found.length === ports.length ? undefined : new Set(found.map(({ port }) => port.row));
}

/** The other ports of the aggregates of a port, on its switch, by row. */
export function lagPeers(ports: DrawnPort[]): (row: number) => number[] {
  const members = new Map<string, number[]>();
  const lagsOf = new Map<number, string[]>();
  for (const { port, shared } of ports) {
    const keys = new Set(
      [port, ...shared].flatMap(({ device, lag }) => (lag === undefined ? [] : [JSON.stringify([device, lag])]))
    );
    for (const key of keys) {
      members.set(key, [...(members.get(key) ?? []), port.row]);
      lagsOf.set(port.row, [...(lagsOf.get(port.row) ?? []), key]);
    }
  }
  return (row) => (lagsOf.get(row) ?? []).flatMap((key) => members.get(key) ?? []).filter((other) => other !== row);
}
