import { DataFrame, FieldType, MappingType } from '@grafana/data';
import { csvToFrame } from '../testing/fixtures';
import { ColumnMapping } from '../types';
import { colourColumns, columnRange } from './colour';

const frame = csvToFrame('port,value,ifHighSpeed,vlan,role,state\n1,12,1000,10,access,1\n2,,10000,20,uplink,2\n', 'A');
const pick = (names: string[], columns: ColumnMapping = {}, data: DataFrame = frame) => {
  const { fields, missing } = colourColumns(data, names, columns);
  return { fields: fields.map((c) => [c.field.name, c.categorical]), missing };
};

describe('colourColumns', () => {
  it('is the value column by default, if there is one', () => {
    expect(pick([])).toEqual({ fields: [['value', false]], missing: [] });
    expect(pick([], {}, csvToFrame('port\n1\n', 'A'))).toEqual({ fields: [], missing: [] });
  });

  it('does not take as value a field that is another column', () => {
    expect(pick([], { status: 'value' }).fields).toEqual([]);
    expect(pick([], { value: 'state' }).fields).toEqual([['state', false]]);
  });

  it('finds the columns by the names of the contract, then by their own, in the order of the option', () => {
    expect(pick(['role', 'speed', ' VLAN ']).fields).toEqual([
      ['role', true],
      ['ifHighSpeed', false],
      ['vlan', true],
    ]);
  });

  it('tells the names that are not there', () => {
    expect(pick(['laod', 'speed'])).toEqual({ fields: [['ifHighSpeed', false]], missing: ['laod'] });
  });

  it('leaves the colours of a text to its value mappings', () => {
    const mappings = [{ type: MappingType.ValueToText as const, options: { access: { color: 'blue' } } }];
    const mapped = { ...frame, fields: frame.fields.map((f) => ({ ...f, config: { ...f.config, mappings } })) };
    expect(pick(['role', 'vlan'], {}, mapped).fields).toEqual([
      ['role', false],
      ['vlan', false],
    ]);
  });
});

describe('columnRange', () => {
  const field = (values: unknown[], config = {}) => ({ name: 'load', type: FieldType.number, config, values });

  it('goes from the smallest to the largest value of the column, the empty ones left out', () => {
    expect(columnRange(field([0.4, null, 0.1, NaN, 0.9]))).toEqual({ min: 0.1, max: 0.9, delta: 0.8 });
  });

  it('follows the min and max of the field config', () => {
    expect(columnRange(field([40, 60], { min: 0, max: 100 }))).toEqual({ min: 0, max: 100, delta: 100 });
  });

  it('is empty without a number', () => {
    expect(columnRange(field([null]))).toEqual({ min: 0, max: 0, delta: 0 });
  });
});
