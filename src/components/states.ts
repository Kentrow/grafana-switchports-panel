import { Alert, Port, PortState } from '../types';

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

/** Alerts of a place: those of the port drawn, then of the other interfaces that share it. */
export const placeAlerts = (port: Port, shared: Port[] = []): Alert[] =>
  [port, ...shared].flatMap((p) => p.alerts ?? []);

/** Name and state of a port, with the other interfaces of its place. */
export function portTitle(port: Port, shared: Port[] = []): string {
  const others = shared.length > 0 ? ` (same place: ${shared.map((p) => p.name).join(', ')})` : '';
  return `${port.name}: ${STATE_TEXT[port.state]}${others}`;
}
