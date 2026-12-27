import { DataFrame } from '@grafana/data';
import { findPortsFrame, readPorts } from './data/mapping';
import { Placement, placePorts, PlaceOptions } from './layout/place';

export interface ModelOptions extends PlaceOptions {
  /** Status values that mean an active link. */
  upValues: string[];
}

export interface SwitchModel extends Placement {
  /** Table the ports were read from. */
  portsFrame?: DataFrame;
}

/** Data frames to front panels: reading of the table, then placement. Pure, memoized by the panel. */
export function buildModel(frames: DataFrame[], options: ModelOptions): SwitchModel {
  const { frame, issues } = findPortsFrame(frames);
  if (!frame) {
    return { devices: [], issues };
  }
  const read = readPorts(frame, options.upValues);
  const placement = placePorts(read.ports, options);
  return { devices: placement.devices, issues: [...issues, ...read.issues, ...placement.issues], portsFrame: frame };
}
