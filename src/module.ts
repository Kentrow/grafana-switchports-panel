import { PanelPlugin } from '@grafana/data';
import { SwitchPanel } from './components/SwitchPanel';
import { DEFAULT_OPTIONS, SwitchPortsOptions } from './types';

const DATA = ['Data'];
const LAYOUT = ['Layout'];
const INTERACTIONS = ['Interactions'];

export const plugin = new PanelPlugin<SwitchPortsOptions>(SwitchPanel).setPanelOptions((builder) =>
  builder
    .addStringArray({
      path: 'upValues',
      name: 'Up values',
      description: 'Status values that mean an active link, ignoring case.',
      category: DATA,
      defaultValue: DEFAULT_OPTIONS.upValues,
    })
    .addSelect({
      path: 'naming',
      name: 'Naming',
      description: 'How to read the numbers of the interface names. Auto decides for each switch from all its names.',
      category: LAYOUT,
      defaultValue: DEFAULT_OPTIONS.naming,
      settings: {
        options: [
          { value: 'auto', label: 'Auto' },
          { value: 'member/module/port', label: 'member/module/port' },
          { value: 'module/port', label: 'module/port' },
          { value: 'module/port/lane', label: 'module/port/lane' },
          { value: 'port/lane', label: 'port/lane' },
        ],
      },
    })
    .addRadio({
      path: 'rows',
      name: 'Rows',
      description: 'Rows of ports. Auto: two above 12 ports.',
      category: LAYOUT,
      defaultValue: DEFAULT_OPTIONS.rows,
      settings: {
        options: [
          { value: 'auto', label: 'Auto' },
          { value: 1, label: '1' },
          { value: 2, label: '2' },
        ],
      },
    })
    .addNumberInput({
      path: 'portsPerGroup',
      name: 'Ports per group',
      description: 'Ports between two gaps, 0 for no gap.',
      category: LAYOUT,
      defaultValue: DEFAULT_OPTIONS.portsPerGroup,
      settings: { min: 0, integer: true },
    })
    .addStringArray({
      path: 'hidden',
      name: 'Hidden interfaces',
      description: 'Names of interfaces to leave out, * allowed: Vlan*.',
      category: LAYOUT,
      defaultValue: DEFAULT_OPTIONS.hidden,
    })
    .addBooleanSwitch({
      path: 'showManagement',
      name: 'Show management port',
      description: 'Draws the management port apart, on the left.',
      category: LAYOUT,
      defaultValue: DEFAULT_OPTIONS.showManagement,
    })
    .addBooleanSwitch({
      path: 'tooltip',
      name: 'Tooltip',
      description: 'Port card on hover and on focus.',
      category: INTERACTIONS,
      defaultValue: DEFAULT_OPTIONS.tooltip,
    })
);
