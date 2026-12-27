import { Band } from '../types';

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

/** Start of a card along one axis: after the pointer, else before it, else as close as the panel allows. */
function cardStart(pointer: number, card: number, panel: number, margin: number): number {
  if (pointer + margin + card <= panel - margin) {
    return pointer + margin;
  }
  if (pointer - margin - card >= margin) {
    return pointer - margin - card;
  }
  return Math.max(margin, Math.min(pointer + margin, panel - margin - card));
}

/** Top left corner of the port card: next to the pointer, and always inside the panel. */
export function cardPosition(
  pointer: { x: number; y: number },
  card: Size,
  panel: Size,
  margin: number
): { left: number; top: number } {
  return {
    left: cardStart(pointer.x, card.width, panel.width, margin),
    top: cardStart(pointer.y, card.height, panel.height, margin),
  };
}
