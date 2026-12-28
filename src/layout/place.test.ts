import { LayoutBlock, Port, PortState } from '../types';
import { describeLayout } from '../testing/describe';
import { placePorts, PlaceOptions } from './place';

const OPTIONS: PlaceOptions = { naming: 'auto', rows: 'auto', hidden: [], showManagement: true };

/** A block of the layouts table. */
const block = (first: number, last: number, more: Partial<LayoutBlock> = {}): LayoutBlock => ({
  ...{ first, last, step: 1, order: 'column' },
  ...more,
});

const port = (name: string, more: Partial<Port> = {}): Port => ({
  name,
  device: 'sw',
  row: 0,
  state: 'down',
  imposed: {},
  ...more,
});
const ports = (prefix: string, from: number, to: number, more: Partial<Port> = {}) =>
  Array.from({ length: to - from + 1 }, (_, i) => port(`${prefix}${from + i}`, more));

const place = (list: Port[], options: Partial<PlaceOptions> = {}, layouts: LayoutBlock[] = []) =>
  placePorts(
    list.map((p, row) => ({ ...p, row })),
    { ...OPTIONS, ...options },
    layouts
  );
const bandsOf = (list: Port[], options?: Partial<PlaceOptions>, layouts?: LayoutBlock[]) =>
  place(list, options, layouts).devices[0].bands;
/** Name of the port at each slot of a block. */
const slotsOf = (list: Port[], band = 0, block = 0) =>
  bandsOf(list)[band].blocks[block].slots.map((s) => (s.kind === 'port' ? s.port.name : s.kind));
/** Shape of each block of each band: media, rows, first and last numbers. */
const shape = (list: Port[], options?: Partial<PlaceOptions>, layouts?: LayoutBlock[]) =>
  bandsOf(list, options, layouts).map((b) =>
    b.blocks.map(({ media, rows, slots }) => `${media} ${rows}x ${slots[0].number}-${slots[slots.length - 1].number}`)
  );

describe('main block', () => {
  it('fills two rows column by column over 12 ports, the first port at the top', () => {
    const [block] = bandsOf(ports('Gi1/0/', 1, 48))[0].blocks;
    expect(block.slots.slice(0, 3).map((s) => [s.number, s.column, s.row])).toEqual([
      [1, 0, 0],
      [2, 0, 1],
      [3, 1, 0],
    ]);
    expect([block.rows, block.columns]).toEqual([2, 24]);
  });

  it('puts port 0 at the top of a switch numbered from 0', () => {
    const [block] = bandsOf(ports('ge-0/0/', 0, 47))[0].blocks;
    expect([block.slots[0], block.slots[1]]).toMatchObject([
      { number: 0, row: 0 },
      { number: 1, row: 1 },
    ]);
  });

  it('draws the port 0 of a module when the other ports count from 1', () => {
    const [{ blocks }] = bandsOf([...ports('Gi1/0/', 1, 24), ...ports('Te1/1/', 0, 3)]);
    expect(blocks[1].slots.map((s) => s.number)).toEqual([0, 1, 2, 3]);
  });

  it('starts from 1 when only another family of ports has a port 0', () => {
    expect(slotsOf([...ports('port', 1, 4), port('x0')])[0]).toBe('port1');
  });

  it('keeps 12 ports on one row, and follows the rows of the options', () => {
    expect(shape(ports('port', 1, 12))).toEqual([['copper 1x 1-12']]);
    expect(shape(ports('port', 1, 13))).toEqual([['copper 2x 1-13']]);
    expect(shape(ports('port', 1, 12), { rows: 2 })).toEqual([['copper 2x 1-12']]);
    expect(shape(ports('port', 1, 24), { rows: 1 })).toEqual([['copper 1x 1-24']]);
  });

  it('leaves an empty slot for a missing number, the first ones included', () => {
    expect(slotsOf([port('port3'), port('port4'), port('port6')])).toEqual([
      'empty',
      'empty',
      'port3',
      'port4',
      'empty',
      'port6',
    ]);
  });

  it('drops the holes of a numbering that is too sparse, and says so', () => {
    const { devices, issues } = place([port('port1'), port('port2'), port('port1000')]);
    expect(devices[0].bands[0].blocks[0].slots.map((s) => s.number)).toEqual([1, 2, 1000]);
    expect(issues).toMatchObject([{ kind: 'sparse', level: 'warning', device: 'sw' }]);
  });

  it('keeps two prefixes that share the numbers of a module on the same block', () => {
    expect(shape([...ports('Gi1/0/', 1, 24), ...ports('Te1/0/', 25, 48)])).toEqual([['copper 2x 1-48']]);
    expect(shape([...ports('ge-0/0/', 0, 23), ...ports('mge-0/0/', 24, 47)])).toEqual([['copper 2x 0-47']]);
  });
});

describe('cages', () => {
  it.each([
    ['a small module', [...ports('Gi1/0/', 1, 48), ...ports('Te1/1/', 1, 4)], ['copper 2x 1-48', 'cage 2x 1-4']],
    ['another prefix', [...ports('Twe1/0/', 1, 32), ...ports('Hu1/0/', 33, 36)], ['copper 2x 1-32', 'cage 2x 33-36']],
    ['the numbers over 48', ports('1/1/', 1, 52), ['copper 2x 1-48', 'cage 2x 49-52']],
    ['the numbers over 24', ports('1/1/', 1, 28), ['copper 2x 1-24', 'cage 2x 25-28']],
    ['the numbers over 47 from 0', ports('xe-0/0/', 0, 53), ['copper 2x 0-47', 'cage 2x 48-53']],
    ['another prefix on one row', [...ports('Fa1/', 1, 8), ...ports('Gi1/', 9, 10)], ['copper 1x 1-8', 'cage 1x 9-10']],
  ])('puts %s in a block on the right', (_, list, blocks) => {
    expect(shape(list)).toEqual([blocks]);
  });

  it.each([32, 36, 64])('keeps the %i ports of a uniform switch together', (n) => {
    expect(shape(ports('Ethernet1/', 1, n))).toEqual([[`copper 2x 1-${n}`]]);
  });

  it('believes the interface type of NetBox before the numbers', () => {
    const copper = { type: '1000base-t' };
    const cage = { type: '10gbase-x-sfpp' };
    expect(shape([...ports('port', 1, 20, copper), ...ports('port', 21, 24, cage)])).toEqual([
      ['copper 2x 1-20', 'cage 2x 21-24'],
    ]);
    expect(shape(ports('port', 1, 52, copper))).toEqual([['copper 2x 1-52']]);
    expect(shape(ports('port', 1, 24, cage))).toEqual([['cage 2x 1-24']]);
  });

  it('draws the prefixes that count from 1 again apart: they are other sockets', () => {
    // Catalyst 3560, 2960-S, Dell N2048 and MikroTik CRS328.
    expect(shape([...ports('Fa0/', 1, 48), ...ports('Gi0/', 1, 4)])).toEqual([['copper 2x 1-48', 'cage 2x 1-4']]);
    expect(shape([...ports('Gi2/0/', 1, 26), ...ports('Te2/0/', 1, 2)])).toEqual([
      ['copper 2x 1-24', 'cage 2x 25-26', 'cage 2x 1-2'],
    ]);
    expect(shape([...ports('Gi1/0/', 1, 48), ...ports('Te1/0/', 1, 2), ...ports('Tw1/0/', 1, 2)])).toEqual([
      ['copper 2x 1-48', 'cage 2x 1-2', 'cage 2x 1-2'],
    ]);
    expect(shape([...ports('ether', 1, 24), ...ports('sfp-sfpplus', 1, 4)])).toEqual([
      ['copper 2x 1-24', 'cage 2x 1-4'],
    ]);
  });
});

describe('bands', () => {
  it('draws each member of a stack as a band, in the order of the members', () => {
    const list = [3, 1, 2].flatMap((m) => [...ports(`Gi${m}/0/`, 1, 48), ...ports(`Te${m}/1/`, 1, 4)]);
    expect(bandsOf(list).map((b) => [b.member, b.blocks.length])).toEqual([
      [1, 2],
      [2, 2],
      [3, 2],
    ]);
  });

  it('draws each module of a chassis as a band, the small ones included', () => {
    const list = [...ports('Te1/', 1, 8), ...ports('Gi3/', 1, 48), ...ports('Gi4/', 1, 48)];
    expect(bandsOf(list).map((b) => [b.member, b.module])).toEqual([
      [undefined, 1],
      [undefined, 3],
      [undefined, 4],
    ]);
  });

  it('gives each device its own front panel, in the order of the data', () => {
    const { devices } = place([
      ...ports('port', 1, 24, { device: 'sw-b' }),
      ...ports('ge-0/0/', 0, 23, { device: 'sw-a' }),
    ]);
    expect(devices.map((d) => [d.device, d.bands[0].blocks[0].slots.length])).toEqual([
      ['sw-b', 24],
      ['sw-a', 24],
    ]);
  });
});

describe('ports broken out', () => {
  const main = ports('Ethernet1/', 1, 48);

  it('divides the cage into its lanes', () => {
    const [slot] = bandsOf([...main, ...ports('Ethernet1/49/', 1, 4)])[0].blocks[1].slots;
    expect(slot).toMatchObject({ kind: 'lanes', number: 49 });
    expect(slot.kind === 'lanes' && slot.lanes.map((l) => l?.name)).toEqual([
      'Ethernet1/49/1',
      'Ethernet1/49/2',
      'Ethernet1/49/3',
      'Ethernet1/49/4',
    ]);
  });

  it('keeps a port broken out among the others when its prefix changes with its speed', () => {
    // Dell Z9100: 32 ports of 100G, of which the first two are broken out into 10G, and two ports of 10G at the end.
    const blocks = bandsOf([
      ...ports('hundredGigE 1/', 3, 32),
      ...ports('TenGigabitEthernet 1/1/', 1, 4),
      ...ports('TenGigabitEthernet 1/2/', 1, 4),
      ...ports('TenGigabitEthernet 1/', 33, 34),
    ])[0].blocks;
    expect(blocks.map((b) => b.slots.length)).toEqual([32, 2]);
    expect(blocks[0].slots.slice(0, 3).map((s) => s.kind)).toEqual(['lanes', 'lanes', 'port']);
  });

  it('keeps the place of a missing lane, numbered from 0 or from 1', () => {
    const lanesOf = (list: Port[]) => {
      const [slot] = bandsOf(list)[0].blocks[1].slots;
      return slot.kind === 'lanes' && slot.lanes.map((l) => l?.name);
    };
    expect(lanesOf([...main, port('Ethernet1/49/1'), port('Ethernet1/49/3')])).toEqual([
      'Ethernet1/49/1',
      undefined,
      'Ethernet1/49/3',
      undefined,
    ]);
    expect(lanesOf([...ports('xe-0/0/', 0, 47), ...ports('xe-0/0/48:', 0, 1)])).toEqual(['xe-0/0/48:0', 'xe-0/0/48:1']);
  });

  it('draws a whole cage when its first lane is alone, as Arista names a 100G port', () => {
    expect(slotsOf([...ports('Ethernet', 1, 48), port('Ethernet49/1'), port('Ethernet50/1')], 0, 1)).toEqual([
      'Ethernet49/1',
      'Ethernet50/1',
    ]);
  });

  it('draws the whole port when the switch also lists its lanes, until a lane alone is up', () => {
    // Aruba CX lists 1/1/49 and 1/1/49:1 to :4 whatever the mode of the port.
    const whole = port('1/1/49');
    const list = [...ports('1/1/', 1, 48), whole, ...ports('1/1/49:', 1, 4)];
    expect(bandsOf(list)[0].blocks[1].slots).toMatchObject([
      { kind: 'port', port: { name: '1/1/49' }, shared: [{}, {}, {}, {}] },
    ]);
    const broken = list.map((p) => (p.name === '1/1/49:2' ? { ...p, state: 'up' as const } : p));
    expect(bandsOf(broken)[0].blocks[1].slots).toMatchObject([{ kind: 'lanes', shared: [{ name: '1/1/49' }] }]);
  });

  it('draws the lanes when one of them has a fault, or should be up while the port is not', () => {
    const kind = (whole: PortState, lane: PortState) =>
      bandsOf([
        ...ports('1/1/', 1, 48),
        port('1/1/49', { state: whole }),
        ...ports('1/1/49:', 1, 4, { state: 'down' }).map((p, i) => (i === 1 ? { ...p, state: lane } : p)),
      ])[0].blocks[1].slots[0].kind;
    expect([kind('down', 'fault'), kind('down', 'expected')]).toEqual(['lanes', 'lanes']);
    expect([kind('up', 'expected'), kind('fault', 'disabled'), kind('down', 'disabled')]).toEqual(
      Array(3).fill('port')
    );
  });

  it('draws the lanes of a port that stays up once broken out, and only they have a speed', () => {
    // Nokia SR Linux: ethernet-1/49 is up without speed, whatever its lanes.
    const cage = (whole: Partial<Port>, lanes: Partial<Port>) =>
      bandsOf([
        ...ports('ethernet-1/', 1, 48),
        port('ethernet-1/49', { state: 'up', ...whole }),
        ...ports('ethernet-1/49/', 1, 4, lanes),
      ])[0].blocks[1].slots[0].kind;
    expect(cage({ speed: 0 }, { speed: 25000 })).toBe('lanes');
    expect(cage({}, { state: 'up' })).toBe('lanes');
    expect(cage({ speed: 100000 }, { speed: 25000 })).toBe('port');
    expect(cage({}, {})).toBe('port');
  });
});

describe('interfaces of the same cage', () => {
  const uplinks = (te: Partial<Port>, gi: Partial<Port>) => [
    ...ports('Gi1/0/', 1, 24),
    port('Gi1/1/1', gi),
    port('Te1/1/1', te),
  ];
  const drawn = (list: Port[]) => {
    const [slot] = bandsOf(list)[0].blocks[1].slots;
    return slot.kind === 'port' && [slot.port.name, slot.shared.map((p) => p.name)];
  };

  it('draws the one that is up', () => {
    expect(drawn(uplinks({ speed: 10000 }, { state: 'up', speed: 1000 }))).toEqual(['Gi1/1/1', ['Te1/1/1']]);
  });

  it('draws the fastest when none is up', () => {
    expect(drawn(uplinks({ speed: 10000 }, { speed: 1000 }))).toEqual(['Te1/1/1', ['Gi1/1/1']]);
  });

  it('does not hide a fault, nor a link that should be up, behind an idle neighbour', () => {
    expect(drawn(uplinks({ speed: 10000 }, { state: 'fault' }))).toEqual(['Gi1/1/1', ['Te1/1/1']]);
    expect(drawn(uplinks({ speed: 10000 }, { state: 'expected' }))).toEqual(['Gi1/1/1', ['Te1/1/1']]);
    expect(drawn(uplinks({ state: 'expected', speed: 10000 }, { state: 'fault' }))).toEqual(['Gi1/1/1', ['Te1/1/1']]);
    expect(drawn(uplinks({ state: 'up' }, { state: 'fault', speed: 10000 }))).toEqual(['Te1/1/1', ['Gi1/1/1']]);
  });

  it('counts the others in the list of the data', () => {
    expect(place(uplinks({}, {})).issues).toMatchObject([{ kind: 'shared', level: 'info' }]);
  });
});

describe('interfaces left out', () => {
  it('counts the virtual interfaces without a warning', () => {
    const { devices, issues } = place([...ports('Gi1/0/', 1, 2), port('Vl1'), port('Po1')]);
    expect(devices[0].bands[0].blocks[0].slots).toHaveLength(2);
    expect(issues).toEqual([
      {
        kind: 'virtual',
        level: 'info',
        device: 'sw',
        message: 'sw: 2 interfaces without a port, not drawn (Vl1, Po1).',
      },
    ]);
  });

  it('does not warn about a virtual interface given twice', () => {
    expect(place([port('port1'), port('lo0'), port('lo0')]).issues).toMatchObject([{ kind: 'virtual', level: 'info' }]);
  });

  it('hides the names of the options, with wildcards', () => {
    const { devices, issues } = place([...ports('Gi1/0/', 1, 2), ...ports('Te1/1/', 1, 2)], { hidden: ['te1/1/*'] });
    expect(devices[0].bands[0].blocks).toHaveLength(1);
    expect(issues).toMatchObject([{ kind: 'hidden', level: 'info' }]);
  });

  it('draws the management port apart, or counts it when the option is off', () => {
    const list = [...ports('Gi1/0/', 1, 48), port('Gi0/0')];
    expect(place(list).devices[0].management.map((p) => p.name)).toEqual(['Gi0/0']);
    const off = place(list, { showManagement: false });
    expect(off.devices[0].management).toEqual([]);
    expect(off.issues).toMatchObject([{ kind: 'hidden', level: 'info' }]);
  });

  it('keeps the ports whose name gives no position in a band apart, with a warning', () => {
    const { devices, issues } = place([...ports('Gi1/0/', 1, 2), port('Uplink')]);
    expect(devices[0].unplaced.map((p) => p.name)).toEqual(['Uplink']);
    expect(issues).toMatchObject([{ kind: 'unplaced', level: 'warning' }]);
  });

  it('ignores the second row of a port, with a warning', () => {
    const { devices, issues } = place([port('port1', { speed: 1 }), port('port1', { speed: 2 })]);
    expect(devices[0].bands[0].blocks[0].slots).toMatchObject([{ port: { speed: 1 } }]);
    expect(issues).toMatchObject([{ kind: 'duplicate', level: 'warning' }]);
  });

  it('draws two ports of the same name that the data numbers apart', () => {
    // On UniFi switches, the names are free: several ports can be called Unused.
    const { devices, issues } = place([
      port('Unused', { imposed: { number: 1 } }),
      port('Unused', { imposed: { number: 2 } }),
      port('Unused', { imposed: { number: 2 } }),
    ]);
    expect(devices[0].bands[0].blocks[0].slots.map((s) => [s.number, s.kind])).toEqual([
      [1, 'port'],
      [2, 'port'],
    ]);
    expect(issues).toMatchObject([{ kind: 'duplicate', message: expect.stringContaining('1 interface ') }]);
  });

  it('draws a device that has only virtual interfaces as an empty device', () => {
    expect(place([port('Vl1')]).devices).toEqual([{ device: 'sw', management: [], bands: [], unplaced: [] }]);
  });
});

describe('position given by the data', () => {
  it('replaces each part read from the name', () => {
    const [first, second] = bandsOf([
      ...ports('Gi1/0/', 1, 2),
      port('Gi1/0/3', { imposed: { member: 2 } }),
      port('Gi1/0/4', { imposed: { member: 2, number: 1 } }),
    ]);
    expect(first.blocks[0].slots.map((s) => s.number)).toEqual([1, 2]);
    expect([second.member, second.blocks[0].slots]).toMatchObject([2, [{ number: 1 }, { number: 2 }, { number: 3 }]]);
  });

  it('places a port whose name gives nothing', () => {
    const { devices, issues } = place([port('Uplink', { imposed: { number: 1 } })]);
    expect(devices[0].bands[0].blocks[0].slots).toMatchObject([{ number: 1, port: { name: 'Uplink' } }]);
    expect(issues).toEqual([]);
  });

  it('warns about two ports given the same position, and keeps both', () => {
    const { devices, issues } = place([
      port('left', { imposed: { number: 1 } }),
      port('right', { imposed: { number: 1 } }),
    ]);
    expect(devices[0].bands[0].blocks[0].slots).toMatchObject([
      { port: { name: 'left' }, shared: [{ name: 'right' }] },
    ]);
    expect(issues).toMatchObject([{ kind: 'same-position', level: 'warning' }]);
  });
});

describe('blocks of the layouts table', () => {
  const access = ports('Gi1/0/', 1, 24);
  const rowsOf = (list: Port[], layouts: LayoutBlock[]) =>
    describeLayout({ devices: place(list, {}, layouts).devices, issues: [] })
      .split('\n')
      .slice(2)
      .map((line) => line.trim());

  it('are drawn from left to right, in the order of the table', () => {
    expect(shape(access, {}, [block(13, 24), block(1, 12)])).toEqual([['copper 1x 13-24', 'copper 1x 1-12']]);
  });

  it('are filled one row after the other when the table says so', () => {
    expect(rowsOf(ports('port', 1, 8), [block(1, 8, { rows: 2, order: 'row' })])).toEqual(['1 2 3 4', '5 6 7 8']);
    expect(rowsOf(ports('port', 1, 7), [block(1, 7, { rows: 2, order: 'row' })])).toEqual(['1 2 3 4', '5 6 7']);
  });

  it('have as many rows as the largest block of the module, unless the table says otherwise', () => {
    const list = ports('port', 1, 28);
    expect(shape(list, {}, [block(1, 24), block(25, 28, { media: 'cage' })])).toEqual([
      ['copper 2x 1-24', 'cage 2x 25-28'],
    ]);
    expect(shape(list, {}, [block(1, 24, { rows: 1 }), block(25, 28)])).toEqual([
      ['copper 1x 1-24', 'copper 2x 25-28'],
    ]);
    expect(shape(list, { rows: 1 }, [block(1, 24)])[0][0]).toBe('copper 1x 1-24');
  });

  it('keep all their slots, those without interface included', () => {
    expect(bandsOf([port('port2')], {}, [block(1, 4)])[0].blocks[0].slots.map((s) => s.kind)).toEqual([
      ...['empty', 'port', 'empty', 'empty'],
    ]);
  });

  it('apply to each member of a stack, and leave the other modules to their names', () => {
    const list = [1, 2].flatMap((m) => [...ports(`Gi${m}/0/`, 1, 24), ...ports(`Te${m}/1/`, 1, 4)]);
    expect(shape(list, {}, [block(1, 12), block(13, 24)])).toEqual(
      [1, 2].map(() => ['copper 1x 1-12', 'copper 1x 13-24', 'cage 1x 1-4'])
    );
    expect(shape(list, {}, [block(1, 8, { module: 1, rows: 2, media: 'cage' })])).toEqual(
      [1, 2].map(() => ['copper 2x 1-24', 'cage 2x 1-8'])
    );
  });

  it('are those of the model of the switch, or of its name', () => {
    const list = access.map((p) => ({ ...p, model: 'C9200L-24T' }));
    const ofModel = block(1, 24, { model: 'C9200L-24T', rows: 1 });
    expect(shape(list, {}, [ofModel])).toEqual([['copper 1x 1-24']]);
    expect(shape(list, {}, [ofModel, block(1, 24, { device: 'sw', rows: 3 })])).toEqual([['copper 3x 1-24']]);
    expect(shape(access, {}, [ofModel])).toEqual([['copper 2x 1-24']]);
  });

  it('leave the ports out of them on the right, with a warning', () => {
    const { devices, issues } = place(access, {}, [block(1, 20)]);
    expect(devices[0].bands[0].blocks.map((b) => b.slots.length)).toEqual([20, 4]);
    expect(issues).toMatchObject([
      { kind: 'outside-layout', level: 'warning', message: expect.stringMatching(/4 .*Gi1\/0\/21/) },
    ]);
  });

  it('give way to the position that the data imposes', () => {
    const list = [port('Uplink', { imposed: { number: 2 } }), port('port1')];
    expect(bandsOf(list, {}, [block(1, 2)])[0].blocks[0].slots).toMatchObject([
      { port: { name: 'port1' } },
      { port: { name: 'Uplink' } },
    ]);
  });
});

describe('ports numbered by their lanes, as SONiC does', () => {
  const every = (step: number, count: number, from = 0) =>
    Array.from({ length: count }, (_, i) => port(`Ethernet${from + i * step}`));
  const kinds = (list: Port[], layouts: LayoutBlock[]) =>
    bandsOf(list, {}, layouts)[0].blocks[0].slots.map((s) =>
      s.kind === 'lanes' ? s.lanes.map((l) => l?.name.replace('Ethernet', '') ?? '-').join(' ') : s.kind
    );

  it('leave out of a block the ports between two steps that name their own lane', () => {
    const list = [port('xe-0/0/0:0'), port('xe-0/0/4:1'), port('xe-0/0/5:1')];
    const { devices, issues } = place(list, {}, [block(0, 4, { step: 4 })]);
    expect(devices[0].bands[0].blocks.map(({ slots }) => slots.map((s) => s.number))).toEqual([[0, 4], [5]]);
    expect(issues).toMatchObject([{ kind: 'outside-layout', message: expect.stringContaining('xe-0/0/5:1') }]);
  });

  it('are one port per step of the table, and the numbers between are its lanes', () => {
    const list = [...ports('Ethernet', 0, 3), port('Ethernet4'), port('Ethernet8'), port('Ethernet10')];
    expect(kinds(list, [block(0, 12, { step: 4 })])).toEqual(['0 1 2 3', 'port', '8 10', 'empty']);
  });

  it('keep the place of a lane that is missing', () => {
    expect(kinds([port('Ethernet0'), port('Ethernet3')], [block(0, 0, { step: 4 })])).toEqual(['0 - - 3']);
  });

  it.each([
    [4, 32],
    [8, 64],
  ])('are read without a table when they all go by %i', (step, count) => {
    const { devices, issues } = place([...every(step, count), port('eth0')]);
    const [{ slots, rows }] = devices[0].bands[0].blocks;
    expect([slots.length, rows, slots.filter((s) => s.kind === 'port').length]).toEqual([count, 2, count]);
    expect(slots[1].number).toBe(step);
    expect(issues).toEqual([]);
  });

  it('are told in the list of the data when only a table can place them', () => {
    // One port of a switch of 32 is broken out: 0, 1, 2, 3, 4, 8...
    const { issues } = place([...ports('Ethernet', 0, 3), ...every(4, 31, 4)]);
    expect(issues).toMatchObject([{ kind: 'lane-numbers', level: 'warning' }]);
    expect(place([...ports('Ethernet', 0, 3), ...every(4, 31, 4)], {}, [block(0, 124, { step: 4 })]).issues).toEqual(
      []
    );
  });

  it('are not seen in a few ports, nor in the uplinks of a switch numbered one by one', () => {
    expect(shape(every(4, 4))).toEqual([['copper 2x 0-12']]);
    const { issues } = place([...ports('Ethernet', 0, 47), ...every(4, 8, 48)]);
    expect(issues).toEqual([]);
  });
});

describe('whatever the data', () => {
  const chassis = [
    ...ports('Gi1/0/', 1, 48),
    ...ports('Te1/1/', 1, 4),
    ...ports('Gi1/1/', 1, 4),
    ...ports('Gi2/0/', 1, 24),
    port('Gi0/0'),
    port('Vl1'),
    port('Uplink'),
  ];

  it('draws the same front panel in any order of the rows', () => {
    const text = (list: Port[]) =>
      describeLayout({ devices: placePorts(list, OPTIONS).devices.map((d) => ({ ...d, unplaced: [] })), issues: [] });
    expect(text([...chassis].reverse())).toBe(text(chassis));
  });

  it('does not move a port when links go up or down', () => {
    const places = (list: Port[]) =>
      bandsOf(list).map((b) => b.blocks.map((k) => k.slots.map((s) => [s.number, s.column, s.row])));
    expect(places(chassis.map((p, i) => ({ ...p, state: i % 2 ? 'up' : 'down' })))).toEqual(places(chassis));
  });

  it('says when the naming is ambiguous', () => {
    const list = [1, 2, 3, 4].flatMap((n) => ports(`Ethernet${n}/`, 1, 4));
    expect(place(list).issues).toMatchObject([{ kind: 'ambiguous-naming', level: 'warning' }]);
    expect(place(list, { naming: 'port/lane' }).issues).toEqual([]);
  });
});
