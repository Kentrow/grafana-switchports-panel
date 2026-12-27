import { DeviceLayout } from '../types';
import { boxesOf, DrawnBand } from './geometry';

export type Direction = 'left' | 'right' | 'up' | 'down' | 'home' | 'end';

/** Place of a port among all the switches, in ports: the bands are one below the other. */
export interface PortPlace {
  /** Row of the port in the table. */
  row: number;
  /** Band that the port is in, all the switches together. */
  band: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Places of the ports of the switches, as they are drawn. The ports without place are a line below their switch. */
export function portPlaces(devices: Array<{ device: DeviceLayout; bands: DrawnBand[] }>): PortPlace[] {
  const places: PortPlace[] = [];
  let [band, y] = [0, 0];
  for (const { device, bands } of devices) {
    for (const drawn of bands) {
      for (const { port, x, y: top, width, height } of boxesOf(drawn)) {
        places.push({ row: port.row, band, left: x, right: x + width, top: y + top, bottom: y + top + height });
      }
      band++;
      y += drawn.rows;
    }
    if (device.unplaced.length > 0) {
      device.unplaced.forEach(({ row }, i) => places.push({ row, band, left: i, right: i + 1, top: y, bottom: y + 1 }));
      band++;
      y++;
    }
  }
  return places;
}

const centre = ({ left, right }: PortPlace) => (left + right) / 2;

/** The places of lowest distance, then the lowest of these by the second one. */
function nearest(places: PortPlace[], ...distances: Array<(place: PortPlace) => number>): PortPlace | undefined {
  const compare = (a: PortPlace, b: PortPlace) => {
    for (const distance of distances) {
      const difference = distance(a) - distance(b);
      if (Math.abs(difference) > 1e-6) {
        return difference;
      }
    }
    return 0;
  };
  return places.reduce<PortPlace | undefined>(
    (best, place) => (best === undefined || compare(place, best) < 0 ? place : best),
    undefined
  );
}

/** Row of the port that an arrow key reaches from another one, or none at an end. */
export function neighbour(places: PortPlace[], row: number, direction: Direction): number | undefined {
  const from = places.find((place) => place.row === row);
  if (!from) {
    return undefined;
  }
  const near = (a: number, b: number) => a - b < 1e-6;
  // In the same line: lanes are half as high as the ports next to them.
  const line = places.filter(
    (p) => p !== from && p.band === from.band && !near(p.bottom, from.top) && !near(from.bottom, p.top)
  );
  const aside = (place: PortPlace) => Math.abs(centre(place) - centre(from));
  const higher = ({ top }: PortPlace) => top;
  switch (direction) {
    case 'right':
      return nearest(
        line.filter((p) => near(from.right, p.left)),
        (p) => p.left,
        higher
      )?.row;
    case 'left':
      return nearest(
        line.filter((p) => near(p.right, from.left)),
        (p) => -p.right,
        higher
      )?.row;
    case 'home':
      return nearest(
        line.filter((p) => near(p.right, from.left)),
        (p) => p.left,
        higher
      )?.row;
    case 'end':
      return nearest(
        line.filter((p) => near(from.right, p.left)),
        (p) => -p.right,
        higher
      )?.row;
    case 'down':
      return nearest(
        places.filter((p) => near(from.bottom, p.top)),
        higher,
        aside
      )?.row;
    case 'up':
      return nearest(
        places.filter((p) => near(p.bottom, from.top)),
        (p) => -p.bottom,
        aside
      )?.row;
  }
}
