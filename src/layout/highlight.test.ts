import { Port } from '../types';
import { highlightedRows, lagPeers } from './highlight';

let row = 0;
const drawn = (name: string, more: Partial<Port> = {}, shared: Port[] = []) => {
  const port: Port = { name, device: 'sw-01', row: row++, state: 'up', imposed: {}, ...more };
  return { port, shared };
};
const NAMES = [
  drawn('Gi1/0/1', { descr: 'GigabitEthernet1/0/1' }),
  drawn('Gi1/0/2'),
  drawn('xe-0/0/48:2', { device: '10.0.0.1:9116' }),
  drawn('Te1/1/1', {}, [drawn('Gi1/1/1').port]),
];

describe('highlightedRows', () => {
  const names = (...values: string[]) =>
    NAMES.filter(({ port }) => highlightedRows(NAMES, values)?.has(port.row)).map(({ port }) => port.name);

  it('finds the ports by their name, short or long, ignoring case', () => {
    expect(names('Gi1/0/1')).toEqual(['Gi1/0/1']);
    expect(names('gigabitethernet1/0/1', 'Gi1/0/2')).toEqual(['Gi1/0/1', 'Gi1/0/2']);
  });

  it('accepts * for any characters', () => {
    expect(names('Gi1/0/*')).toEqual(['Gi1/0/1', 'Gi1/0/2']);
  });

  it('finds the port of one switch, whatever the colons of their names', () => {
    expect(names('10.0.0.1:9116:xe-0/0/48:2')).toEqual(['xe-0/0/48:2']);
    expect(names('sw-01:Gi1/0/2')).toEqual(['Gi1/0/2']);
    expect(names('sw-02:Gi1/0/2')).toEqual([]);
  });

  it('finds the cage of an interface that shares its place', () => {
    expect(names('Gi1/1/1')).toEqual(['Te1/1/1']);
  });

  it('highlights nothing when no port matches, or when all of them do', () => {
    expect(highlightedRows(NAMES, [])).toBeUndefined();
    expect(highlightedRows(NAMES, ['Gi9/0/1'])).toBeUndefined();
    expect(highlightedRows(NAMES, ['*'])).toBeUndefined();
  });
});

describe('lagPeers', () => {
  const ports = [
    drawn('Gi1/0/1', { lag: 'Po1' }),
    drawn('Gi2/0/1', { lag: 'Po1' }),
    drawn('Gi1/0/2', { lag: 'Po2' }),
    drawn('Gi1/0/3'),
    drawn('Gi1/0/1', { device: 'sw-02', lag: 'Po1' }),
    drawn('Te1/1/1', {}, [drawn('Gi1/1/1', { lag: 'Po2' }).port]),
  ];
  const peers = lagPeers(ports);
  const of = (i: number) => peers(ports[i].port.row).map((r) => ports.findIndex(({ port }) => port.row === r));

  it('are the other ports of the same aggregate on the same switch', () => {
    expect([of(0), of(1), of(4)]).toEqual([[1], [0], []]);
  });

  it('are there for an interface that shares the place of another one', () => {
    expect(of(2)).toEqual([5]);
    expect(of(5)).toEqual([2]);
  });

  it('are none for a port out of any aggregate', () => {
    expect(of(3)).toEqual([]);
  });
});
