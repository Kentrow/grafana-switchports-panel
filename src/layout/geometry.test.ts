import { Band, Block } from '../types';
import { bandGeometry, bandLabels, cardPosition, MAX_PORT_SIZE, MIN_PORT_SIZE, portSize } from './geometry';

const block = (columns: number, rows = 2): Block => ({ media: 'copper', rows, columns, slots: [] });
const band = (...blocks: Block[]): Band => ({ blocks });

describe('bandGeometry', () => {
  it('puts a gap after each group of ports, counted over the two rows', () => {
    const { blocks } = bandGeometry(band(block(24)), 12, 0);
    const x = [0, 5, 6, 11, 12].map((c) => blocks[0].columnX(c));
    expect(x).toEqual([0, 5, 6.5, 11.5, 13]);
  });

  it('puts no gap without groups', () => {
    expect(bandGeometry(band(block(24)), 0, 0).width).toBe(24);
  });

  it('puts the cages after a gap, and the management ports before', () => {
    const { blocks, width } = bandGeometry(band(block(6), block(2)), 12, 1);
    expect(blocks.map((b) => b.x)).toEqual([2, 9]);
    expect(width).toBe(11);
  });
});

describe('portSize', () => {
  it('fills the width with the widest band', () => {
    expect(portSize(600, [20, 30])).toBe(20);
  });

  it('stays readable and does not grow without end', () => {
    expect(portSize(200, [60])).toBe(MIN_PORT_SIZE);
    expect(portSize(2000, [4])).toBe(MAX_PORT_SIZE);
  });

  it('is that of the options when they give one, whatever the width', () => {
    expect([portSize(200, [60], 40), portSize(200, [60], 1), portSize(200, [60], 1000)]).toEqual([40, 12, 64]);
  });
});

describe('bandLabels', () => {
  const labels = (...bands: Array<Pick<Band, 'member' | 'module'>>) =>
    bandLabels(bands.map((b) => ({ ...b, blocks: [] })));

  it('names the members of a stack and the modules of a chassis', () => {
    expect(labels({ member: 1 }, { member: 2 })).toEqual(['1', '2']);
    expect(labels({ module: 3 }, { module: 4 })).toEqual(['3', '4']);
  });

  it('gives the member of a module only when there are several members', () => {
    expect(labels({ member: 1, module: 1 }, { member: 1, module: 2 })).toEqual(['1', '2']);
    expect(labels({ member: 1, module: 1 }, { member: 2, module: 1 })).toEqual(['1/1', '2/1']);
  });

  it('names nothing when there is one band', () => {
    expect(labels({ member: 1 })).toEqual(['']);
  });
});

describe('cardPosition', () => {
  const panel = { width: 400, height: 300 };
  const card = { width: 200, height: 120 };

  it('puts the card below and right of the pointer when it fits', () => {
    expect(cardPosition({ x: 50, y: 40 }, card, panel, 12)).toEqual({ left: 62, top: 52 });
  });

  it('flips the card to the left of and above the pointer near the right and bottom edges', () => {
    expect(cardPosition({ x: 350, y: 280 }, card, panel, 12)).toEqual({ left: 138, top: 148 });
  });

  it('keeps a card wider or taller than the room on both sides inside the panel', () => {
    // 360 px wide in a 400 px panel, pointer in the middle: neither side has room, the card stays within the margins.
    expect(cardPosition({ x: 200, y: 150 }, { width: 360, height: 250 }, panel, 12)).toEqual({ left: 28, top: 38 });
    expect(cardPosition({ x: 390, y: 290 }, { width: 380, height: 280 }, panel, 12)).toEqual({ left: 12, top: 12 });
  });
});
