import { FieldType } from '@grafana/data';
import { csvToFrame } from './fixtures';

describe('csvToFrame', () => {
  it('types the columns as the CSV content of TestData does, booleans included', () => {
    const frame = csvToFrame(
      'port,connector,speed,vlan\nGi1/0/1,true,1000,10\nGi1/0/2,false,,trunk\nGi1/0/3,,,\n',
      'A'
    );
    expect(frame.fields.map((f) => [f.name, f.type, f.values])).toEqual([
      ['port', FieldType.string, ['Gi1/0/1', 'Gi1/0/2', 'Gi1/0/3']],
      ['connector', FieldType.boolean, [true, false, null]],
      ['speed', FieldType.number, [1000, null, null]],
      ['vlan', FieldType.string, ['10', 'trunk', null]],
    ]);
  });
});
