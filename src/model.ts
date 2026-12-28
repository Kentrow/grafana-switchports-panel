import { DataFrame } from '@grafana/data';
import { AlertOptions, assignAlerts, isAlertsFrame, readAlerts } from './data/alerts';
import { joinSeries, seriesTable } from './data/join';
import { isLayoutsFrame, readLayouts } from './data/layouts';
import { chooseNames } from './data/match';
import { findPortsTable, noPortsIssue, PortsTable, readPorts, ReadOptions } from './data/mapping';
import { readSeries, SeriesOptions } from './data/series';
import { missingDevicesIssue, otherAlertsIssue } from './layout/issues';
import { placePorts, PlaceOptions } from './layout/place';
import { portsOf } from './layout/ports';
import { Alert, DeviceLayout, Issue, Port } from './types';

export interface DeviceOptions {
  /** Switches to draw, in this order, * allowed; all of them, in the order of the data, when empty. */
  devices: string[];
}

export type ModelOptions = AlertOptions & DeviceOptions & ReadOptions & SeriesOptions & PlaceOptions;

/** The ports of the switches of the option, in its order. */
function chooseDevices(ports: Port[], devices: string[]): { ports: Port[]; issues: Issue[] } {
  if (devices.length === 0) {
    return { ports, issues: [] };
  }
  const byDevice = new Map<string, Port[]>(ports.map((port) => [port.device, []]));
  ports.forEach((port) => byDevice.get(port.device)?.push(port));
  const { chosen, missing } = chooseNames(devices, [...byDevice.keys()]);
  return { ports: chosen.flatMap((name) => byDevice.get(name) ?? []), issues: missingDevicesIssue(missing) };
}

export interface SwitchDevice extends DeviceLayout {
  /** Alerts of the switch itself, and of its interfaces that are not drawn. */
  alerts: Alert[];
}

export interface SwitchModel {
  devices: SwitchDevice[];
  issues: Issue[];
  /** Table the ports were read from, with the columns of the labelled series. */
  table?: PortsTable;
}

/**
 * Data frames to front panels: reading of the ports, of the alerts and of the layouts, then placement. `end` is that of
 * the time range, in ms. Pure, memoized by the panel.
 */
export function buildModel(frames: DataFrame[], options: ModelOptions, end?: number): SwitchModel {
  const alertFrames: DataFrame[] = [];
  const layoutFrames: DataFrame[] = [];
  const portFrames: DataFrame[] = [];
  for (const frame of frames) {
    if (isAlertsFrame(frame, options.frames.alerts)) {
      alertFrames.push(frame);
    } else if (isLayoutsFrame(frame, options.columns, options.frames.layouts)) {
      layoutFrames.push(frame);
    } else {
      portFrames.push(frame);
    }
  }
  const layouts = readLayouts(layoutFrames, options.frames.layouts);
  const found = findPortsTable(portFrames, options);
  const series = readSeries(portFrames, options);
  const issues = [...found.issues, ...series.issues, ...layouts.issues];
  if (!found.table && series.ports.length === 0) {
    return { devices: [], issues: [noPortsIssue(), ...issues] };
  }
  const joined = found.table ? joinSeries(found.table, series) : { table: seriesTable(series), issues: [] };
  const read = readPorts(joined.table, options);
  const alerts = assignAlerts(read.ports, readAlerts(alertFrames, options, end));
  // After the alerts: those of a switch left out are not those of a switch that the data do not know.
  const chosen = chooseDevices(alerts.ports, options.devices);
  const placement = placePorts(chosen.ports, options, layouts.layouts);
  const drawn = new Set(placement.devices.flatMap(portsOf));
  const notDrawn = chosen.ports.filter((port) => port.alerts && !drawn.has(port));
  return {
    devices: placement.devices.map((layout) => ({
      ...layout,
      alerts: [
        ...(alerts.devices.get(layout.device) ?? []),
        ...notDrawn
          .filter((port) => port.device === layout.device)
          .flatMap((port) => port.alerts?.map((alert) => ({ ...alert, port: port.name })) ?? []),
      ],
    })),
    issues: [
      ...[...issues, ...joined.issues, ...read.issues, ...chosen.issues, ...placement.issues],
      ...otherAlertsIssue(alerts.others.map((alert) => alert.device ?? '')),
    ],
    table: joined.table,
  };
}
