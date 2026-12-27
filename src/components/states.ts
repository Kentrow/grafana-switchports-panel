import { Port, PortState } from '../types';

/** States in words, for the titles and the screen readers. */
const STATE_TEXT: Record<PortState, string> = {
  up: 'link up',
  down: 'no link',
  disabled: 'disabled',
  fault: 'fault',
  expected: 'no link, expected up',
  absent: 'no module',
  unknown: 'not monitored',
};

/** Name and state of a port, with the other interfaces of its place. */
export function portTitle(port: Port, shared: Port[] = []): string {
  const others = shared.length > 0 ? ` (same place: ${shared.map((p) => p.name).join(', ')})` : '';
  return `${port.name}: ${STATE_TEXT[port.state]}${others}`;
}
