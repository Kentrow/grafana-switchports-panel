import { colorManipulator } from '@grafana/data';

/** Contrast that WCAG AA asks between a text and its background. */
const MIN_CONTRAST = 4.5;

/**
 * Colour of the theme to fill what has a text on it: darker when that text would not be readable. The light text on the
 * red of a theme of Grafana can be just under the limit.
 */
export function readableFill({ main, contrastText }: { main: string; contrastText: string }): string {
  return colorManipulator.getContrastRatio(contrastText, main) < MIN_CONTRAST
    ? colorManipulator.darken(main, 0.1)
    : main;
}
