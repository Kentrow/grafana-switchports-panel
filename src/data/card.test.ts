import { FieldConfig } from '@grafana/data';
import { csvToFrame } from '../testing/fixtures';
import { extraFields, extraText } from './card';

const frame = csvToFrame(
  'device,ifName,ifOperStatus,time,load,lldp_neighbour,serial\nsw-01,1,1,2026-12-27T10:00:00Z,0.61234,sw-02,12\n',
  'A'
);
const names = (...args: Parameters<typeof extraFields>) => extraFields(...args).map((f) => f.name);

describe('extraFields', () => {
  it('are the columns that the card does not already tell', () => {
    expect(names(frame, {}, [])).toEqual(['load', 'lldp_neighbour', 'serial']);
    expect(names(frame, { description: 'serial' }, [])).toEqual(['load', 'lldp_neighbour']);
  });

  it('keep the model of the switch, which nothing else shows', () => {
    expect(names(csvToFrame('port,model\n1,X\n', 'A'), {}, [])).toEqual(['model']);
  });

  it('are the ones chosen in the options, in their order', () => {
    expect(names(frame, {}, ['serial', 'LOAD', 'nothing', 'ifOperStatus'])).toEqual(['serial', 'load', 'ifOperStatus']);
  });
});

describe('extraText', () => {
  const text = (name: string, config: FieldConfig = {}, defaults: FieldConfig = {}) => {
    const field = frame.fields.find((f) => f.name === name)!;
    const display = (value: unknown) => ({ text: `<${value}>`, suffix: ' u', numeric: 0 });
    return extraText({ ...field, config, display }, 0, defaults);
  };

  it('gives the value as it is, without the unit meant for the colour', () => {
    expect(text('serial', { unit: 'percent' }, { unit: 'percent' })).toBe('12');
    expect(text('lldp_neighbour')).toBe('sw-02');
  });

  it('follows the unit or the mappings set on the column itself', () => {
    expect(text('load', { unit: 'percentunit' })).toBe('<0.61234> u');
    expect(text('load', { mappings: [] }, { mappings: undefined })).toBe('0.6123');
  });

  it('has no text for an empty value', () => {
    expect(extraText(csvToFrame('a,b\n,1\n', 'A').fields[0], 0, {})).toBeUndefined();
  });
});
