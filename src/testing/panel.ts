import {
  DataFrame,
  EventBusSrv,
  getDefaultTimeRange,
  InterpolateFunction,
  LoadingState,
  PanelProps,
} from '@grafana/data';
import { DEFAULT_OPTIONS, SwitchPortsOptions } from '../types';

/**
 * replaceVariables of a dashboard with these variables: $name, ${name} and ${name:csv} give the values joined by
 * commas, or what a format function makes of them (a string for a single value, as Grafana gives).
 */
export const dashboardVariables =
  (variables: Record<string, string[]>): InterpolateFunction =>
  (text, _scopedVars, format) =>
    text.replace(/\$\{(\w+)(?::csv)?\}|\$(\w+)/g, (match, braced, plain) => {
      const values = variables[braced ?? plain];
      if (!values) {
        return match;
      }
      return typeof format === 'function' ? format(values.length === 1 ? values[0] : values) : values.join(',');
    });

/** Props of the panel in a 1200 x 400 px panel of a dashboard with the given variables, and other props. */
export const panelProps = (
  series: DataFrame[],
  options: Partial<SwitchPortsOptions> = {},
  variables: Record<string, string[]> = {},
  props: Partial<PanelProps<SwitchPortsOptions>> = {}
): PanelProps<SwitchPortsOptions> => {
  const timeRange = props.timeRange ?? getDefaultTimeRange();
  return {
    id: 1,
    title: 'Switch ports',
    data: { state: LoadingState.Done, series, timeRange },
    timeRange,
    timeZone: 'utc',
    options: { ...DEFAULT_OPTIONS, ...options },
    fieldConfig: { defaults: {}, overrides: [] },
    transparent: false,
    width: 1200,
    height: 400,
    renderCounter: 0,
    eventBus: new EventBusSrv(),
    onOptionsChange: jest.fn(),
    onFieldConfigChange: jest.fn(),
    onChangeTimeRange: jest.fn(),
    replaceVariables: dashboardVariables(variables),
    ...props,
  };
};
