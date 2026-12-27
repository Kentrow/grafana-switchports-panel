import React from 'react';
import { render } from '@testing-library/react';
import { SwitchPanel } from './components/SwitchPanel';
import { buildModel } from './model';
import { loadFixture } from './testing/fixtures';
import { panelProps } from './testing/panel';
import { DEFAULT_OPTIONS } from './types';

// Performance budgets: large.csv, 24 switches and 1248 ports. Run apart and in band with `npm run test:perf`: timings
// mean nothing while other tests share the CPU. Each measure is the best of five after a warm-up, the least disturbed
// by the rest of the machine.

const best = (run: () => void) => {
  run();
  return Math.min(
    ...Array.from({ length: 5 }, () => {
      const start = performance.now();
      run();
      return performance.now() - start;
    })
  );
};

describe('large.csv', () => {
  const frames = loadFixture('large');

  it('is read and laid out in less than 30 ms', () => {
    const { devices, issues } = buildModel(frames, DEFAULT_OPTIONS);
    expect(devices).toHaveLength(24);
    expect(issues).toEqual([]);
    expect(best(() => buildModel(frames, DEFAULT_OPTIONS))).toBeLessThan(30);
  });

  it('is drawn in less than 100 ms on a refresh', () => {
    const { rerender } = render(<SwitchPanel {...panelProps(frames)} />);
    // New data, as on a dashboard refresh: everything is laid out and drawn again.
    const time = best(() =>
      rerender(<SwitchPanel {...panelProps(frames.map((f) => ({ ...f, fields: [...f.fields] })))} />)
    );
    expect(document.querySelectorAll('[data-port]')).toHaveLength(1248);
    expect(time).toBeLessThan(100);
  });
});
