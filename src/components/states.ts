import { Alert, Port, PortState } from '../types';
import { PortLook } from './portLook';

/** States in words, for the titles and the screen readers. */
export const STATE_TEXT: Record<PortState, string> = {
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

/**
 * What a screen reader says of a port: its name, its state, its description, its value and its alerts. The label written
 * on the port is there too, for the voice commands that say what is seen (WCAG 2.5.3).
 */
export function portTitle(port: Port, shared: Port[] = [], { valueText, field }: PortLook = {}, label = ''): string {
  const others = shared.length > 0 ? ` (same place: ${shared.map((p) => p.name).join(', ')})` : '';
  const value = valueText && field ? `${field.config.displayName || field.name} ${valueText}` : undefined;
  const alerts = placeAlerts(port, shared).map((alert) => alert.name);
  const count = `${alerts.length} ${alerts.length === 1 ? 'alert' : 'alerts'}: ${alerts.join(', ')}`;
  const parts = [`${port.name}: ${STATE_TEXT[port.state]}${others}`, port.description, value].filter(Boolean);
  if (!parts.join(' ').includes(label)) {
    parts.push(label);
  }
  return [...parts, ...(alerts.length > 0 ? [count] : [])].join(', ');
}
