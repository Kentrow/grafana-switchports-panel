import { loadFixture } from '../testing/fixtures';
import { buildModel } from '../model';
import { DEFAULT_OPTIONS } from '../types';
import { stateCounts, summaryOf } from './summary';

const model = (fixture: string) => buildModel(loadFixture(fixture), { ...DEFAULT_OPTIONS, expectedUp: 'expected' });

describe('stateCounts', () => {
  it('counts what is drawn, state by state, in the order of the legend, and leaves out the others', () => {
    expect(stateCounts(model('states').devices)).toEqual([
      ...[
        { state: 'up', count: 15 },
        { state: 'down', count: 8 },
        { state: 'disabled', count: 2 },
      ],
      ...[
        { state: 'fault', count: 3 },
        { state: 'expected', count: 2 },
        { state: 'absent', count: 1 },
        { state: 'unknown', count: 1 },
      ],
    ]);
  });

  it('counts a cage once, whatever the number of its interfaces', () => {
    const total = stateCounts(model('shared-cages').devices).reduce((sum, { count }) => sum + count, 0);
    expect(total).toBe(24 + 8);
  });
});

describe('summaryOf', () => {
  it('counts the active ports, the free ones and those in alert', () => {
    const [device] = model('alerts').devices;
    expect(summaryOf(device)).toEqual({ up: 11, free: 4, alerted: 4, critical: true });
  });
});
