import { Band, DeviceLayout, Port } from '../types';

// Positions of the drawing, in ports: a port is a square of side 1.

const GROUP_GAP = 0.5;
const BLOCK_GAP = 1;

/** Side of a port, in pixels: its number stays readable, and a small switch does not fill a wide panel. */
export const MIN_PORT_SIZE = 16;
export const MAX_PORT_SIZE = 32;
/** Limits of the size that the options fix. */
export const FIXED_PORT_SIZE = { min: 12, max: 64 };

export interface BlockGeometry {
  /** Left side of the block in its band. */
  x: number;
  /** Left side of a column in the block. */
  columnX: (column: number) => number;
}

export interface BandGeometry {
  blocks: BlockGeometry[];
  width: number;
}

/** Places the blocks of a band from left to right, after the columns kept for the management ports. */
export function bandGeometry(band: Band, portsPerGroup: number, managementColumns: number): BandGeometry {
  let width = managementColumns;
  const blocks = band.blocks.map(({ rows, columns }): BlockGeometry => {
    const columnX = (column: number) =>
      column + (portsPerGroup > 0 ? Math.floor((column * rows) / portsPerGroup) * GROUP_GAP : 0);
    const x = width > 0 ? width + BLOCK_GAP : 0;
    width = x + (columns > 0 ? columnX(columns - 1) + 1 : 0);
    return { x, columnX };
  });
  return { blocks, width };
}

/** A band with what the drawing puts around its blocks. */
export interface DrawnBand {
  band: Band;
  /** Drawn on the left: only the first band of a switch has some. */
  management: Port[];
  /** Tells the bands of a switch apart; empty for a single one. */
  label: string;
  geometry: BandGeometry;
  /** Those of the highest block. */
  rows: number;
}

/** Bands of a switch, as they are drawn. The management ports need one, even alone. */
export function drawnBands({ bands: own, management }: DeviceLayout, portsPerGroup: number): DrawnBand[] {
  const bands = own.length === 0 && management.length > 0 ? [{ blocks: [] }] : own;
  const labels = bandLabels(bands);
  const rowsOf = (band: Band) => Math.max(1, ...band.blocks.map((b) => b.rows));
  // Kept on every band, so that the ports of the members stay one above the other.
  const managementColumns = bands.length > 0 ? Math.ceil(management.length / rowsOf(bands[0])) : 0;
  return bands.map((band, i) => ({
    band,
    management: i === 0 ? management : [],
    label: labels[i],
    geometry: bandGeometry(band, portsPerGroup, managementColumns),
    rows: rowsOf(band),
  }));
}

/** Column and row of a lane in its cage: side by side up to two, else on two rows. */
export function laneGrid(count: number): { columns: number; rows: number; at: (i: number) => [number, number] } {
  const rows = count > 2 ? 2 : 1;
  const columns = Math.ceil(count / rows);
  return { columns, rows, at: (i) => [i % columns, Math.floor(i / columns)] };
}

/** Place of each port of a band, in ports, from its top left corner. */
export function boxesOf({ band, management, geometry, rows }: DrawnBand) {
  const boxes = management.map((port, i) => ({ port, x: Math.floor(i / rows), y: i % rows, width: 1, height: 1 }));
  band.blocks.forEach((block, i) => {
    const { x: blockX, columnX } = geometry.blocks[i];
    for (const slot of block.slots) {
      const [x, y] = [blockX + columnX(slot.column), slot.row];
      if (slot.kind === 'port') {
        boxes.push({ port: slot.port, x, y, width: 1, height: 1 });
      } else if (slot.kind === 'lanes') {
        const grid = laneGrid(slot.lanes.length);
        const [width, height] = [1 / grid.columns, 1 / grid.rows];
        slot.lanes.forEach((port, lane) => {
          const [column, row] = grid.at(lane);
          if (port) {
            boxes.push({ port, x: x + column * width, y: y + row * height, width, height });
          }
        });
      }
    }
  });
  return boxes;
}

/** Side of a port: the one of the options, else the one that makes the widest band fill the width, within the limits. */
export function portSize(width: number, bandWidths: number[], fixed?: number): number {
  if (fixed) {
    return Math.min(FIXED_PORT_SIZE.max, Math.max(FIXED_PORT_SIZE.min, fixed));
  }
  const widest = Math.max(1, ...bandWidths);
  return Math.min(MAX_PORT_SIZE, Math.max(MIN_PORT_SIZE, Math.floor(width / widest)));
}

/** Label of each band: its member, its module or both, whichever tells the bands apart. Empty for a single band. */
export function bandLabels(bands: Band[]): string[] {
  const severalMembers = new Set(bands.map((b) => b.member)).size > 1;
  return bands.map(({ member, module }) =>
    bands.length > 1
      ? [severalMembers || module === undefined ? member : undefined, module].filter((n) => n !== undefined).join('/')
      : ''
  );
}

interface Size {
  width: number;
  height: number;
}

/** Start of a card along one axis: after the pointer, else before it, else as close as the window allows. */
function cardStart(pointer: number, card: number, screen: number, margin: number): number {
  if (pointer + margin + card <= screen - margin) {
    return pointer + margin;
  }
  if (pointer - margin - card >= margin) {
    return pointer - margin - card;
  }
  return Math.max(margin, Math.min(pointer + margin, screen - margin - card));
}

/** Top left corner of the port card: next to the pointer, and always inside the window. */
export function cardPosition(
  pointer: { x: number; y: number },
  card: Size,
  screen: Size,
  margin: number
): { left: number; top: number } {
  return {
    left: cardStart(pointer.x, card.width, screen.width, margin),
    top: cardStart(pointer.y, card.height, screen.height, margin),
  };
}
