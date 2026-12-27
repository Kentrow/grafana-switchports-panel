import { toBoolean } from './text';

describe('toBoolean', () => {
  it('reads the SNMP truth value 2 as false', () => {
    expect([1, 2, '1', '2', 'true', 'false', true, false, null, 'maybe'].map(toBoolean)).toEqual([
      ...[true, false, true, false, true, false, true, false],
      ...[undefined, undefined],
    ]);
  });
});
