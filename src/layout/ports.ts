import { DeviceLayout, Port } from '../types';

/** A port drawn on a front panel, with the other interfaces of its place. */
export interface DrawnPort {
  port: Port;
  shared: Port[];
}

/** The ports drawn on a front panel, whatever their place: a port broken out counts for each of its lanes. */
export function drawnPorts({ management, bands, unplaced }: DeviceLayout): DrawnPort[] {
  const alone = (port: Port): DrawnPort => ({ port, shared: [] });
  const slots = bands.flatMap((band) => band.blocks.flatMap((block) => block.slots));
  return [
    ...management.map(alone),
    ...slots.flatMap((slot): DrawnPort[] => {
      switch (slot.kind) {
        case 'port':
          return [{ port: slot.port, shared: slot.shared }];
        case 'lanes': {
          const lanes = slot.lanes.filter((lane): lane is Port => lane !== undefined);
          return lanes.map((port) => ({ port, shared: slot.shared }));
        }
        case 'empty':
          return [];
      }
    }),
    ...unplaced.map(alone),
  ];
}

/** Every interface found in a front panel, those that share the place of another one included. */
export const portsOf = (layout: DeviceLayout): Port[] => [
  ...new Set(drawnPorts(layout).flatMap(({ port, shared }) => [port, ...shared])),
];
