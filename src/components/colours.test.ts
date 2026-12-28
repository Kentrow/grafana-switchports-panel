import { colorManipulator } from '@grafana/data';
import { readableFill } from './colours';

const ratio = (text: string, fill: string) => colorManipulator.getContrastRatio(text, fill);

describe('readableFill', () => {
  it('darkens a colour of the theme on which its text is not readable enough', () => {
    // The red of the next theme of Grafana: 4.46, for the 4.5 of WCAG AA.
    const red = { main: '#d93c4e', contrastText: '#ffffff' };
    expect(ratio(red.contrastText, red.main)).toBeLessThan(4.5);
    expect(ratio(red.contrastText, readableFill(red))).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps a colour on which its text is readable', () => {
    expect(readableFill({ main: '#d10e5c', contrastText: '#ffffff' })).toBe('#d10e5c');
  });
});
