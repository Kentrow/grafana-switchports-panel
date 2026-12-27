import { buildModel } from '../model';
import { csvToFrame, loadFixture } from '../testing/fixtures';
import { DEFAULT_OPTIONS, SwitchPortsOptions } from '../types';
import { drawnBands } from './geometry';
import { Direction, neighbour, portPlaces } from './navigation';
import { drawnPorts } from './ports';

/** Walks through the ports of a fixture from one of them, and gives the names on the way. */
function walk(frames: ReturnType<typeof loadFixture>, options: Partial<SwitchPortsOptions> = {}) {
  const { devices } = buildModel(frames, { ...DEFAULT_OPTIONS, ...options });
  const places = portPlaces(devices.map((device) => ({ device, bands: drawnBands(device, 12) })));
  const ports = devices.flatMap(drawnPorts).map(({ port }) => port);
  return (from: string, ...directions: Direction[]) => {
    let row = ports.find((p) => p.name === from || `${p.device}:${p.name}` === from)!.row;
    return directions.map((direction) => {
      const next = neighbour(places, row, direction);
      row = next ?? row;
      return next === undefined ? undefined : ports.find((p) => p.row === next)?.name;
    });
  };
}

describe('neighbour', () => {
  const stack = walk(loadFixture('stack'));

  it('follows the two rows of the front panel', () => {
    expect(stack('Gi1/0/1', 'right', 'down', 'left', 'up')).toEqual(['Gi1/0/3', 'Gi1/0/4', 'Gi1/0/2', 'Gi1/0/1']);
  });

  it('goes from the ports to the cages, and to the management port', () => {
    expect(stack('Gi1/0/48', 'right', 'left')).toEqual(['Te1/1/2', 'Gi1/0/48']);
    expect(stack('Gi1/0/1', 'left', 'right')).toEqual(['Gi0/0', 'Gi1/0/1']);
  });

  it('goes to the next member above and below, in the same column', () => {
    expect(stack('Te1/1/4', 'down', 'up')).toEqual(['Te2/1/3', 'Te1/1/4']);
  });

  it('stops at the ends, and jumps to those of the row', () => {
    expect(stack('Gi0/0', 'left', 'up')).toEqual([undefined, undefined]);
    expect(stack('Te3/1/4', 'right', 'down')).toEqual([undefined, undefined]);
    expect(stack('Gi2/0/20', 'end', 'home')).toEqual(['Te2/1/4', 'Gi2/0/2']);
  });

  it('goes from a switch to the next one', () => {
    const chassis = walk(loadFixture('chassis'));
    // Only the first switch has a management port, on the left: its ports are two columns further.
    expect(chassis('sw-core-01:Ethernet4/2', 'down', 'up')).toEqual(['Gi1/5', 'Ethernet4/2']);
  });

  it('goes over the empty slots', () => {
    const noise = walk(loadFixture('noise'));
    // 7 to 10 are missing.
    expect(noise('Gi1/0/5', 'right')).toEqual(['Gi1/0/11']);
  });

  it('goes into the lanes of a cage, side by side then one row after the other', () => {
    const states = walk(loadFixture('states'));
    expect(states('Te1/1/2/1', 'right', 'down', 'left', 'up')).toEqual([
      ...['Te1/1/2/2', 'Te1/1/2/4', 'Te1/1/2/3', 'Te1/1/2/1'],
    ]);
    expect(states('Te1/1/1', 'down', 'up')).toEqual(['Te1/1/2/1', 'Te1/1/1']);
  });

  it('reaches the ports without place, below the switch', () => {
    const table = csvToFrame('port,status\nGi1/0/1,up\nGi1/0/2,up\nUplink,up\nDownlink,up\n', 'A');
    expect(walk([table])('Gi1/0/1', 'down', 'right', 'left', 'up')).toEqual([
      'Uplink',
      'Downlink',
      'Uplink',
      'Gi1/0/1',
    ]);
  });

  it('goes along the rows that a layouts table fills one after the other', () => {
    const layouts = walk(loadFixture('layouts'));
    expect(layouts('sw-desk-01:port1', 'right', 'down')).toEqual(['port2', 'port6']);
  });
});
