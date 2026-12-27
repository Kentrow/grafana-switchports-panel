import { PanelPlugin } from '@grafana/data';
import { SwitchPanel } from './components/SwitchPanel';
import { DEFAULT_OPTIONS, SwitchPortsOptions } from './types';

export const plugin = new PanelPlugin<SwitchPortsOptions>(SwitchPanel).setPanelOptions((builder) =>
  builder.addBooleanSwitch({
    path: 'tooltip',
    name: 'Tooltip',
    description: 'Port card on hover and on focus.',
    category: ['Interactions'],
    defaultValue: DEFAULT_OPTIONS.tooltip,
  })
);
