import { Port } from '../types';
import { mediaOf } from './bands';

const media = (type?: string) => mediaOf({ name: 'p', type } as Port);

describe('mediaOf', () => {
  // Interface types of NetBox: values of the REST API, labels, and names of the GraphQL enum.
  it.each(['100base-tx', '1000base-t', '2.5gbase-t', '10gbase-t', '1000BASE-T (1GE)', 'TYPE_1GE_FIXED'])(
    'reads %s as a copper port',
    (type) => {
      expect(media(type)).toBe('copper');
    }
  );

  it.each([
    ...['1000base-x-sfp', '10gbase-x-sfpp', '100gbase-x-qsfp28', '10gbase-x2', '1000base-sx', '10gbase-lr'],
    ...['SFP+ (10GE)', 'TYPE_10GE_SFP_PLUS', '800gbase-x-osfp'],
  ])('reads %s as a cage', (type) => {
    expect(media(type)).toBe('cage');
  });

  it.each([undefined, '6', 'ethernetCsmacd', 'gigabitEthernet', 'other'])('cannot tell from %s', (type) => {
    expect(media(type)).toBeUndefined();
  });
});
