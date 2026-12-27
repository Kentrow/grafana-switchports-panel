import { DEFAULT_OPTIONS } from '../types';
import { portState } from './status';

const state = (raw: unknown) => portState(raw, DEFAULT_OPTIONS.upValues);

describe('portState', () => {
  it.each([1, '1', 'up', 'UP ', 'true', 'active', 'connected'])('takes %p for an active link', (raw) => {
    expect(state(raw)).toBe('up');
  });

  it.each([2, 5, 6, 7, 'down', 'dormant', 'notPresent', 'lowerLayerDown', 'notconnect', 0])(
    'takes %p for no link',
    (raw) => {
      expect(state(raw)).toBe('down');
    }
  );

  it.each([3, 4, 'testing', 'unknown', null, undefined, '', NaN])('takes %p for not monitored', (raw) => {
    expect(state(raw)).toBe('unknown');
  });
});
