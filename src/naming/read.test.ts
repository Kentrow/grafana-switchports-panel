import { Naming } from '../types';
import { laneStep, readNames } from './read';

const span = (prefix: string, from: number, to: number, suffix = '') =>
  Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}${suffix}`);
const lanes = (parent: string, from = 1, to = 4) => span(`${parent}`, from, to);

const read = (names: string[], naming: Naming = 'auto') => readNames(names, naming);
const at = (names: string[], name: string, naming?: Naming) => read(names, naming).positions.get(name);

describe('readNames', () => {
  // The families of section 4 of the specification, each name among the plausible names of its switch.
  it.each([
    ['Cisco IOS-XE', [...span('Gi1/0/', 1, 48), 'Te1/1/3'], 'Gi1/0/24', { member: 1, module: 0, number: 24 }],
    ['Cisco IOS-XE uplink', [...span('Gi1/0/', 1, 48), 'Te1/1/3'], 'Te1/1/3', { member: 1, module: 1, number: 3 }],
    ['Cisco IOS', span('Gi0/', 1, 24), 'Gi0/24', { module: 0, number: 24 }],
    ['Cisco NX-OS', span('Ethernet1/', 1, 54), 'Ethernet1/49', { module: 1, number: 49 }],
    [
      'Cisco NX-OS breakout',
      [...span('Ethernet1/', 1, 48), ...lanes('Ethernet1/49/')],
      'Ethernet1/49/2',
      { module: 1, number: 49, lane: 2 },
    ],
    [
      'Arista EOS breakout',
      [...span('Ethernet', 1, 48), ...lanes('Ethernet49/')],
      'Ethernet49/1',
      { number: 49, lane: 1 },
    ],
    ['Aruba AOS-CX', span('1/1/', 1, 28), '1/1/24', { member: 1, module: 1, number: 24 }],
    ['Junos', span('ge-0/0/', 0, 47), 'ge-0/0/12', { member: 0, module: 0, number: 12 }],
    [
      'Junos breakout',
      [...span('xe-0/0/', 0, 47), ...lanes('xe-0/0/48:', 0, 3)],
      'xe-0/0/48:2',
      { member: 0, module: 0, number: 48, lane: 2 },
    ],
    ['Cumulus Linux breakout', [...span('swp', 1, 48), ...lanes('swp49s', 0, 3)], 'swp49s1', { number: 49, lane: 1 }],
    ['FortiSwitch', span('port', 1, 28), 'port12', { number: 12 }],
    ['Extreme', [...span('1:', 1, 48), ...span('2:', 1, 48)], '2:24', { module: 2, number: 24 }],
    ['ProCurve', [...span('', 1, 48), ...span('A', 1, 4)], 'A3', { module: 1, number: 3 }],
  ])('reads %s', (_, names, name, position) => {
    expect(at(names, name)).toEqual(position);
    expect(read(names)).toMatchObject({ unreadable: [], management: [], ambiguous: false });
  });

  it('reads Ethernet49/1 as port 1 of module 49 on a chassis', () => {
    expect(at([...span('Ethernet48/', 1, 32), ...span('Ethernet49/', 1, 32)], 'Ethernet49/1')).toEqual({
      module: 49,
      number: 1,
    });
  });

  it('compares a breakout port with the whole device: its prefix may change with its speed', () => {
    const names = [...span('Hu1/0/', 49, 51), ...span('Twe1/0/', 1, 48), ...lanes('Te1/0/52/')];
    expect(at(names, 'Te1/0/52/3')).toEqual({ member: 1, module: 0, number: 52, lane: 3 });
  });

  it('reads the breakout ports that outnumber the others', () => {
    const names = [...span('Ethernet1/', 1, 4), ...span('x', 5, 36).flatMap((n) => lanes(`Ethernet1/${n.slice(1)}/`))];
    expect(at(names, 'Ethernet1/36/4')).toEqual({ module: 1, number: 36, lane: 4 });
    expect(at(names, 'Ethernet1/2')).toEqual({ module: 1, number: 2 });
  });

  it('reads a switch where every port is broken out', () => {
    const arista = span('Ethernet', 1, 32).flatMap((port) => lanes(`${port}/`));
    expect(at(arista, 'Ethernet32/4')).toEqual({ number: 32, lane: 4 });
    const nexus = span('Ethernet1/', 1, 36).flatMap((port) => lanes(`${port}/`));
    expect(at(nexus, 'Ethernet1/36/4')).toEqual({ module: 1, number: 36, lane: 4 });
  });

  it('takes the first number of a fabric extender for its member', () => {
    const names = [...span('Ethernet1/', 1, 48), ...span('Ethernet101/1/', 1, 48)];
    expect(at(names, 'Ethernet101/1/24')).toEqual({ member: 101, module: 1, number: 24 });
    expect(at(names, 'Ethernet1/24')).toEqual({ module: 1, number: 24 });
  });

  it('reads the four numbers of a chassis in StackWise Virtual', () => {
    const names = ['Gi0/0', ...span('Gi1/1/0/', 1, 48), ...span('Te2/3/0/', 1, 8)];
    expect(at(names, 'Te2/3/0/8')).toEqual({ member: 2, module: 3, number: 8 });
  });

  it.each([
    ['Gi0/0', span('Gi1/0/', 1, 48)],
    ['Gi0/0', [...span('Gi1/0/', 1, 8), ...span('Te1/1/', 1, 2)]],
    ['Fa0', span('Gi1/0/', 1, 28)],
    ['Gi0', span('Gi0/', 1, 24)],
    ['Te0/1', span('Twe1/1/0/', 1, 48)],
    ['eth0', span('1/1/', 1, 52)],
    ['eth0', span('swp', 1, 52)],
    ['em0', span('xe-0/0/', 0, 47)],
  ])('takes %s for the management port of a switch with longer names or another family', (name, ports) => {
    const reading = read([name, ...ports]);
    expect(reading.management).toEqual([name]);
    expect(reading.positions.size).toBe(ports.length);
  });

  it('keeps eth0 as a port when all the ports are named so', () => {
    expect(read(span('eth', 0, 7))).toMatchObject({ management: [], unreadable: [] });
  });

  it('gives back the names that do not follow the others', () => {
    const reading = read([...span('Gi1/0/', 1, 24), 'Uplink', 'Foo7', 'Gi1/2/3/4/5']);
    expect(reading.unreadable).toEqual(['Uplink', 'Foo7', 'Gi1/2/3/4/5']);
    expect(reading.positions.size).toBe(24);
  });

  it('says when nothing tells a module from a broken out port', () => {
    const names = span('Ethernet', 1, 4).flatMap((port) => lanes(`${port}/`));
    expect(read(names)).toMatchObject({ ambiguous: true });
    expect(at(names, 'Ethernet4/2')).toEqual({ module: 4, number: 2 });
  });

  it('follows the naming of the options', () => {
    const names = span('Ethernet', 1, 4).flatMap((port) => lanes(`${port}/`));
    expect(at(names, 'Ethernet4/2', 'port/lane')).toEqual({ number: 4, lane: 2 });
    expect(read(names, 'port/lane').ambiguous).toBe(false);
    const three = span('Ethernet1/', 1, 4).flatMap((port) => lanes(`${port}/`));
    expect(at(three, 'Ethernet1/4/2', 'module/port/lane')).toEqual({ module: 1, number: 4, lane: 2 });
    expect(at(three, 'Ethernet1/4/2', 'member/module/port')).toEqual({ member: 1, module: 4, number: 2 });
  });

  it('reads the same positions whatever the order of the names', () => {
    const names = [...span('Ethernet1/', 1, 48), ...lanes('Ethernet1/49/'), ...span('Ethernet101/1/', 1, 48)];
    expect(new Map([...read([...names].reverse()).positions].sort())).toEqual(
      new Map([...read(names).positions].sort())
    );
  });
});

describe('laneStep', () => {
  const by = (step: number, count: number) => Array.from({ length: count }, (_, i) => i * step);

  it('is the number of lanes that every port takes', () => {
    expect([laneStep(by(4, 32)), laneStep(by(8, 32).reverse())]).toEqual([4, 8]);
  });

  it('is not sure when some ports are broken out, or some are missing', () => {
    // Ports of the profile D48C8 of an Arista 7050CX3: halves, and whole ports.
    expect(laneStep([...by(2, 12), 24, 28, 32, 36, ...by(2, 24).map((n) => n + 40)])).toBe('unsure');
    expect(laneStep([1, 2, 3, ...by(4, 32)])).toBe('unsure');
    expect(laneStep(by(4, 32).filter((n) => n !== 12))).toBe('unsure');
  });

  it('is nothing for the usual numbers', () => {
    expect([laneStep(by(1, 48)), laneStep(by(4, 7)), laneStep(by(4, 32).slice(1))]).toEqual(Array(3).fill(undefined));
    expect(laneStep([...by(1, 48), 48, 52, 56, 60, 64, 68, 72, 76])).toBeUndefined();
  });
});
