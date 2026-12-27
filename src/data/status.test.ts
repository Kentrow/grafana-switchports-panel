import { DEFAULT_OPTIONS } from '../types';
import { isDescribed, poeState, portState, StateFacts } from './status';

const state = (facts: StateFacts) => portState(facts, DEFAULT_OPTIONS);

describe('portState', () => {
  it.each([1, '1', 'up', 'UP ', 'true', true, 'active', 'connected'])(
    'takes the status %p for an active link',
    (raw) => {
      expect(state({ status: raw })).toBe('up');
    }
  );

  it.each([2, 5, 7, 'down', 'dormant', 'lowerLayerDown', 'notconnect', 0, false])(
    'takes the status %p for no link',
    (raw) => {
      expect(state({ status: raw })).toBe('down');
    }
  );

  it.each([3, 4, 'testing', 'unknown', null, undefined, '', NaN])('takes the status %p for not monitored', (raw) => {
    expect(state({ status: raw })).toBe('unknown');
  });

  it.each([6, 'notPresent', 'NOTPRESENT'])('takes the status %p for a port without its module', (raw) => {
    expect(state({ status: raw })).toBe('absent');
  });

  it.each(['err-disabled', 'errdisabled', 'Fault'])('takes the status %p for a fault', (raw) => {
    expect(state({ status: raw })).toBe('fault');
  });

  it.each([2, '2', 'down', false, 'false', 'disabled'])('takes the admin status %p for a disabled port', (admin) => {
    expect(state({ status: 'down', admin })).toBe('disabled');
  });

  it.each([1, 'up', true, 3, null, undefined, ''])(
    'leaves the port to its status with the admin status %p',
    (admin) => {
      expect(state({ status: 'down', admin })).toBe('down');
    }
  );

  it('puts what the administrator wants first', () => {
    expect(['up', 'err-disabled', 6, undefined].map((status) => state({ status, admin: 2 }))).toEqual(
      Array(4).fill('disabled')
    );
  });

  it('follows the values of the options, a fault before an active link', () => {
    const values = { upValues: ['ok', 'ko'], faultValues: ['ko'] };
    expect(['ok', 'KO', 'up'].map((status) => portState({ status }, values))).toEqual(['up', 'fault', 'down']);
  });
});

describe('port that should be up', () => {
  it.each(['down', 'notPresent'])('is told apart when its status is %p', (status) => {
    expect(state({ status, expected: true })).toBe('expected');
  });

  it('keeps any other state', () => {
    expect([1, 'err-disabled', undefined].map((status) => state({ status, expected: true }))).toEqual([
      ...['up', 'fault', 'unknown'],
    ]);
    expect(state({ status: 2, admin: 2, expected: true })).toBe('disabled');
  });
});

describe('isDescribed', () => {
  it('leaves out the empty descriptions, and the names that a switch gives by itself', () => {
    expect(
      ['Printer', 'Port 3 of the printer', undefined, '', 'Gi1/0/1', 'Port 12', 'SFP+ 1'].map((d) =>
        isDescribed(d, 'Gi1/0/1')
      )
    ).toEqual([...[true, true], ...[false, false, false, false, false]]);
  });
});

describe('poeState', () => {
  it('tells a port that delivers power, and one in fault, from the values of the PoE MIB', () => {
    expect([3, '3', 'deliveringPower', 'delivering', true].map(poeState)).toEqual(Array(5).fill('delivering'));
    expect([4, 6, 'fault', 'otherFault'].map(poeState)).toEqual(Array(4).fill('fault'));
    expect([1, 2, 5, 'searching', 'disabled', false, null, ''].map(poeState)).toEqual(Array(8).fill(undefined));
  });
});
