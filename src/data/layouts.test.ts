import { csvToFrame } from '../testing/fixtures';
import { blocksOf, isLayoutsFrame, readLayouts } from './layouts';

const table = (text: string) => csvToFrame(text, 'L');
const read = (text: string) => readLayouts([table(text)]);

describe('isLayoutsFrame', () => {
  it('knows a table by its first and last columns, whatever their case', () => {
    expect(isLayoutsFrame(table('model,First,LAST\nX,1,24\n'), {})).toBe(true);
    expect(isLayoutsFrame(table('model,rows\nX,2\n'), {})).toBe(false);
  });

  it('leaves a table with a port column to the ports, unless the options choose it', () => {
    const ports = table('port,first,last\nGi1,1,2\n');
    expect(isLayoutsFrame(ports, {})).toBe(false);
    expect(isLayoutsFrame(ports, {}, 'L')).toBe(true);
  });
});

describe('readLayouts', () => {
  it('reads a block per row, with the defaults of what is not given', () => {
    expect(read('model,module,first,last,rows,order,media,step\nX,0,1,48,2,row,copper,\nX,1,1,4,,,Cage,4\n')).toEqual({
      issues: [],
      layouts: [
        { model: 'X', module: 0, first: 1, last: 48, rows: 2, order: 'row', media: 'copper', step: 1 },
        { model: 'X', module: 1, first: 1, last: 4, order: 'column', media: 'cage', step: 4 },
      ],
    });
  });

  it.each([
    ['no last number', '1,,,'],
    ['a last number before the first one', '24,1,,'],
    ['a part of a port', '1.5,4,,'],
    ['more slots than a block can have', '1,500,,'],
    ['no row', '1,4,0,'],
    ['a step of zero', '1,4,,0'],
    ['a step of more lanes than a port has', '0,64,,16'],
  ])('leaves out a row with %s, and says which one', (_, cells) => {
    const { layouts, issues } = read(`model,first,last,rows,step\nX,1,24,,\nX,${cells}\n`);
    expect(layouts).toHaveLength(1);
    expect(issues).toMatchObject([
      { kind: 'invalid-layout', level: 'warning', message: expect.stringMatching(/row 2/) },
    ]);
  });

  it('counts the slots of a block, and not its numbers', () => {
    expect(read('first,last,step\n0,252,4\n').issues).toEqual([]);
  });

  it('says that an order or a media is not known, and keeps the block', () => {
    const { layouts, issues } = read('first,last,order,media\n1,4,diagonal,wood\n');
    expect(layouts).toEqual([{ first: 1, last: 4, order: 'column', step: 1 }]);
    expect(issues).toMatchObject([{ kind: 'invalid-layout' }]);
  });
});

describe('blocksOf', () => {
  const { layouts } = read('device,model,first,last\n,X,1,24\nsw-2,,1,12\n,,1,8\n,x,25,28\n');
  const lasts = (device: string, model?: string) => blocksOf(layouts, device, model).map((b) => b.last);

  it('takes the rows of the model, in their order, ignoring case', () => {
    expect(lasts('sw-1', 'X')).toEqual([24, 28]);
  });

  it('prefers the rows of the switch to those of its model', () => {
    expect(lasts('sw-2', 'X')).toEqual([12]);
  });

  it('takes the rows without a switch nor a model for the others', () => {
    expect(lasts('sw-1')).toEqual([8]);
    expect(lasts('sw-1', 'Y')).toEqual([8]);
  });
});
