/** Options of the panel. Each one comes with the milestone that needs it: see the specification, section 6. */
export interface SwitchPortsOptions {
  /** Tooltip on hover and on focus. */
  tooltip: boolean;
}

export const DEFAULT_OPTIONS: SwitchPortsOptions = {
  tooltip: true,
};
