import { DataFrame } from '@grafana/data';
import { joinSeries, seriesTable } from './data/join';
import { findPortsTable, noPortsIssue, readPorts, ReadOptions, TableOptions } from './data/mapping';
import { readSeries, SeriesOptions } from './data/series';
import { Placement, placePorts, PlaceOptions } from './layout/place';

export type ModelOptions = TableOptions & ReadOptions & SeriesOptions & PlaceOptions;

export interface SwitchModel extends Placement {
  /** Table the ports were read from, with the columns of the labelled series. */
  portsFrame?: DataFrame;
}

/** Data frames to front panels: reading of the table and of the series, then placement. Pure, memoized by the panel. */
export function buildModel(frames: DataFrame[], options: ModelOptions): SwitchModel {
  const found = findPortsTable(frames, options);
  const series = readSeries(frames, options);
  const issues = [...found.issues, ...series.issues];
  if (!found.table && series.ports.length === 0) {
    return { devices: [], issues: [noPortsIssue(), ...issues] };
  }
  const joined = found.table ? joinSeries(found.table, series) : { table: seriesTable(series), issues: [] };
  const read = readPorts(joined.table, options);
  const placement = placePorts(read.ports, options);
  return {
    devices: placement.devices,
    issues: [...issues, ...joined.issues, ...read.issues, ...placement.issues],
    portsFrame: joined.table.frame,
  };
}
