import { DeviceLayout, PortState } from '../types';
import { drawnPorts } from './ports';

/** States in the order of the legend: the normal ones first. */
const STATES: PortState[] = ['up', 'down', 'disabled', 'fault', 'expected', 'absent', 'unknown'];

/** Ports drawn in each state, for the states that are there. */
export function stateCounts(devices: DeviceLayout[]): Array<{ state: PortState; count: number }> {
  const counts = new Map<PortState, number>();
  for (const { port } of devices.flatMap(drawnPorts)) {
    counts.set(port.state, (counts.get(port.state) ?? 0) + 1);
  }
  return STATES.flatMap((state) => {
    const count = counts.get(state);
    return count ? [{ state, count }] : [];
  });
}

export interface DeviceSummary {
  up: number;
  /** Ports where something can be plugged: without link, or without module. */
  free: number;
  /** Ports with an active alert, and whether one of these is critical. */
  alerted: number;
  critical: boolean;
}

/** What to know of a switch before looking at its ports one by one. */
export function summaryOf(layout: DeviceLayout): DeviceSummary {
  const summary = { up: 0, free: 0, alerted: 0, critical: false };
  for (const { port, shared } of drawnPorts(layout)) {
    const alerts = [port, ...shared].flatMap((p) => p.alerts ?? []);
    summary.up += port.state === 'up' ? 1 : 0;
    summary.free += port.state === 'down' || port.state === 'absent' ? 1 : 0;
    summary.alerted += alerts.length > 0 ? 1 : 0;
    summary.critical ||= alerts.some((alert) => alert.critical);
  }
  return summary;
}
