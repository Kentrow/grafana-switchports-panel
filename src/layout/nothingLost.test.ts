import { LayoutBlock, Naming, Port, PortState } from '../types';
import { boxesOf, drawnBands } from './geometry';
import { placePorts, PlaceOptions } from './place';
import { drawnPorts, portsOf } from './ports';

// Names, positions and blocks drawn at random, always the same ones: whatever the data, a port is drawn once, at a place
// of its own, or counted in the issues.

let seed = 1;
const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const int = (from: number, to: number) => from + Math.floor(random() * (to - from + 1));
const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)];
const often = (probability: number) => random() < probability;
const list = <T>(length: number, item: (i: number) => T) => Array.from({ length }, (_, i) => item(i));

const NAMES = [
  () => `Gi${int(1, 3)}/0/${int(0, 52)}`,
  () => `Te${int(1, 3)}/1/${int(0, 4)}`,
  () => `Ethernet${int(0, 80)}`,
  () => `Ethernet${int(1, 60)}/${int(1, 8)}`,
  () => `Ethernet1/${int(1, 54)}/${int(1, 4)}`,
  () => `Ethernet101/1/${int(1, 24)}`,
  () => `xe-0/0/${int(0, 50)}:${int(0, 3)}`,
  () => `swp${int(1, 54)}s${int(0, 9)}`,
  () => `A${int(1, 24)}`,
  () => `${int(0, 3)}/${int(0, 200)}`,
  () => pick(['mgmt0', 'Vlan1', 'wan', 'eth0', 'Gi0/0', '1/1/1/1/1', 'port100000']),
];
const STATES: PortState[] = ['up', 'down', 'disabled', 'fault', 'expected', 'absent', 'unknown'];
const NAMINGS: Naming[] = ['auto', 'member/module/port', 'module/port', 'module/port/lane', 'port/lane'];

const imposed = (): Port['imposed'] => ({
  ...(often(0.3) && { member: int(0, 3) }),
  ...(often(0.3) && { module: int(0, 3) }),
  ...(often(0.7) && { number: int(0, 60) }),
  ...(often(0.3) && { lane: int(0, 9) }),
});

function randomPorts(): Port[] {
  const names = list(int(1, 4), () => pick(NAMES));
  const imposes = often(0.2);
  return list(int(1, 30), (row) => ({
    name: pick(names)(),
    device: 'sw',
    row,
    state: pick(STATES),
    imposed: imposes && often(0.7) ? imposed() : {},
    ...(often(0.3) && { speed: pick([0, 1000, 10000]) }),
    ...(often(0.2) && { type: pick(['1000base-t', '10gbase-x-sfpp', '6', 'virtual']) }),
  }));
}

const randomBlock = (): LayoutBlock => {
  const first = int(0, 50);
  return {
    ...{ first, last: first + int(0, 60), step: pick([1, 2, 4, 8]), order: pick(['column', 'row'] as const) },
    ...(often(0.3) && { module: int(0, 3) }),
    ...(often(0.3) && { rows: int(1, 3) }),
  };
};

const randomOptions = (): PlaceOptions => ({
  naming: pick(NAMINGS),
  rows: pick(['auto', 1, 2] as const),
  hidden: often(0.1) ? ['*1'] : [],
  showManagement: often(0.7),
});

it('draws each port once at its own place, or counts it in the issues', () => {
  for (let i = 0; i < 5000; i++) {
    const [ports, options] = [randomPorts(), randomOptions()];
    const layouts = often(0.4) ? list(int(1, 3), randomBlock) : [];
    const { devices, issues } = placePorts(ports, options, layouts);
    const counted = (...kinds: string[]) =>
      issues
        .filter(({ kind }) => kinds.includes(kind))
        .reduce((sum, { message }) => sum + Number(message.match(/: (\d+) interface/)?.[1]), 0);
    const all = portsOf(devices[0]);
    const drawn = drawnPorts(devices[0]);
    const boxes = drawnBands(devices[0], 12).map(boxesOf);
    expect({
      ...{ ports: ports.map(({ name, imposed }) => ({ name, imposed })), layouts, options },
      found: all.length + counted('duplicate', 'hidden', 'virtual'),
      drawn: new Set(drawn.map(({ port }) => port.row)).size,
      places: boxes.map((band) => new Set(band.map(({ x, y }) => `${x.toFixed(3)} ${y.toFixed(3)}`)).size),
    }).toMatchObject({
      found: ports.length,
      drawn: all.length - counted('shared', 'same-position'),
      places: boxes.map((band) => band.length),
    });
  }
});
