import { DataFrame, FieldColorModeId, FieldConfigProperty, PanelPlugin, SelectableValue } from '@grafana/data';
import { SwitchPanel } from './components/SwitchPanel';
import { FIXED_PORT_SIZE } from './layout/geometry';
import { migrateOptions, sanitizeOptions } from './migrations';
import { buildModel } from './model';
import { COLUMN_NAMES, ColumnMapping, DEFAULT_OPTIONS, SwitchPortsOptions } from './types';

const DATA = ['Data'];
const COLUMNS = ['Columns'];
const LAYOUT = ['Layout'];
const DISPLAY = ['Display'];
const INTERACTIONS = ['Interactions'];

const COLUMN_HELP: Record<keyof ColumnMapping, string> = {
  port: 'Name of the interface, which gives its place.',
  device: 'Switch of the port.',
  status: 'Operational status.',
  admin_status: 'What the administrator wants: down for a disabled port.',
  speed: 'Negotiated speed, in Mbit/s, or in bit/s when the field is ifSpeed.',
  description: 'Description of the port.',
  value: 'Gives the colour of the port, see Colour fields.',
  vlan: 'Native or access VLAN.',
  poe_status: 'PoE state, draws the bolt: 3 (deliveringPower) or 4 and 6 (faults) of the PoE MIB.',
  lag: 'Aggregate that the port belongs to.',
  type: 'ifType or NetBox type: leaves out the virtual interfaces.',
  connector: 'False leaves out an interface whose name gives no place.',
  mgmt_only: 'True for the management port.',
  expected: 'True for a port that should be up, see Expected up.',
  ifDescr: 'Second name of the interface, next to ifName.',
  model: 'Model of the switch, for the layouts table.',
  member: 'Member of the stack, instead of the one in the name.',
  module: 'Module, instead of the one in the name.',
  number: 'Number of the port, instead of the one in the name.',
  lane: 'Lane of a port broken out, instead of the one in the name.',
};

/** Columns that the panel reads, those of the labelled series included, then the labels of the series. */
export function columnNames(frames: DataFrame[] = [], options: Partial<SwitchPortsOptions> = {}): string[] {
  const { table } = buildModel(frames, { ...DEFAULT_OPTIONS, ...sanitizeOptions(options) });
  const fields = [...(table ? [table.frame] : []), ...frames].flatMap((frame) => frame.fields);
  const labels = frames.flatMap((frame) => frame.fields.flatMap((f) => Object.keys(f.labels ?? {})));
  return [
    ...new Set([
      ...fields.filter((f) => !f.labels).map((f) => f.config.displayName || f.name),
      ...labels.filter((l) => l !== '__name__').sort(),
    ]),
  ];
}

/** Frames that the panel can read, by refId or name. */
const frameKeys = (frames: DataFrame[] = []): string[] => [...new Set(frames.flatMap((f) => f.refId || f.name || []))];

const isTable = (frame: DataFrame) => frame.fields.every((field) => !field.labels);

/**
 * Options of a multi-select, typed as addMultiSelect wants them. Its TOption is the type of the value, an array, while
 * its options hold one item each: the only cast of the module, kept here.
 */
const multiOptions = (values: string[]) => selectable(values) as unknown as Array<SelectableValue<string[]>>;

const selectable = (values: string[]) => values.map((value) => ({ value, label: value }));

export const plugin = new PanelPlugin<SwitchPortsOptions>(SwitchPanel)
  .setMigrationHandler(migrateOptions)
  // Standard options apply to the colour fields: thresholds, colour scheme, value mappings, unit, decimals, links.
  .useFieldConfig({
    // The panel never draws an empty value, and has no actions. Min and max stay: they place the percent thresholds and
    // the continuous colour schemes.
    disableStandardOptions: [FieldConfigProperty.Actions, FieldConfigProperty.NoValue],
    standardOptions: {
      [FieldConfigProperty.Color]: {
        settings: { byValueSupport: true, bySeriesSupport: false, preferThresholdsMode: true },
        defaultValue: { mode: FieldColorModeId.Thresholds },
      },
    },
  })
  .setPanelOptions((builder) => {
    builder
      .addSelect({
        path: 'frames.ports',
        name: 'Ports frame',
        description: 'Query or name of the table of the ports. Auto: the first table with a port column.',
        category: DATA,
        settings: {
          allowCustomValue: true,
          isClearable: true,
          placeholder: 'auto',
          options: [],
          getOptions: async ({ data }) => selectable(frameKeys(data.filter(isTable))),
        },
      })
      .addSelect({
        path: 'frames.alerts',
        name: 'Alerts frame',
        description: 'Query or name of the active alerts. Auto: the tables and the series with an alertname.',
        category: DATA,
        settings: {
          allowCustomValue: true,
          isClearable: true,
          placeholder: 'auto',
          options: [],
          getOptions: async ({ data }) => selectable(frameKeys(data)),
        },
      })
      .addSelect({
        path: 'frames.layouts',
        name: 'Layouts frame',
        description: 'Query or name of the table of the layouts. Auto: the tables with the columns first and last.',
        category: DATA,
        settings: {
          allowCustomValue: true,
          isClearable: true,
          placeholder: 'auto',
          options: [],
          getOptions: async ({ data }) => selectable(frameKeys(data.filter(isTable))),
        },
      })
      .addStringArray({
        path: 'criticalSeverities',
        name: 'Critical severities',
        description: 'Severities of the alerts drawn in red, ignoring case.',
        category: DATA,
        defaultValue: DEFAULT_OPTIONS.criticalSeverities,
      })
      .addStringArray({
        path: 'upValues',
        name: 'Up values',
        description: 'Status values that mean an active link, ignoring case.',
        category: DATA,
        defaultValue: DEFAULT_OPTIONS.upValues,
      })
      .addStringArray({
        path: 'faultValues',
        name: 'Fault values',
        description:
          'Status values that mean a fault, ignoring case. IF-MIB has none: the source must give it as text.',
        category: DATA,
        defaultValue: DEFAULT_OPTIONS.faultValues,
      })
      .addStringArray({
        path: 'seriesDeviceLabels',
        name: 'Series device label',
        description: 'Labels of the time series that name the switch: the first one that a series has.',
        category: DATA,
        defaultValue: DEFAULT_OPTIONS.seriesDeviceLabels,
      })
      .addStringArray({
        path: 'seriesPortLabels',
        name: 'Series port label',
        description:
          'Labels of the time series that name the port. For node_exporter: device, the switch is then in instance.',
        category: DATA,
        defaultValue: DEFAULT_OPTIONS.seriesPortLabels,
      });
    builder.addMultiSelect({
      path: 'valueFields',
      name: 'Colour fields',
      description:
        'Columns that give the colour, in order: each port takes the first one with a value. Variables are accepted, such as $view. Each one keeps its own thresholds and unit with an override "Fields with name". Empty: the value column.',
      category: DATA,
      defaultValue: DEFAULT_OPTIONS.valueFields,
      settings: {
        allowCustomValue: true,
        options: [],
        getOptions: async ({ data, options }) => multiOptions(columnNames(data, options)),
      },
    });
    for (const column of COLUMN_NAMES) {
      builder.addSelect({
        path: `columns.${column}`,
        name: column,
        description: COLUMN_HELP[column],
        category: COLUMNS,
        settings: {
          allowCustomValue: true,
          isClearable: true,
          placeholder: `${column} (default)`,
          options: [],
          getOptions: async ({ data, options }) => selectable(columnNames(data, options)),
        },
      });
    }
    return builder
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
      .addStringArray({
        path: 'devices',
        name: 'Devices',
        description: 'Switches to draw, in this order. Variables and * are accepted. Empty: all.',
        category: DISPLAY,
        defaultValue: DEFAULT_OPTIONS.devices,
      })
      .addNumberInput({
        path: 'portSize',
        name: 'Port size',
        description: 'Side of a port, in pixels. Empty: the ports fill the width of the panel.',
        category: DISPLAY,
        settings: { min: FIXED_PORT_SIZE.min, max: FIXED_PORT_SIZE.max, integer: true, placeholder: 'auto' },
      })
      .addSelect({
        path: 'expectedUp',
        name: 'Expected up',
        description: 'Ports drawn in red when they have no link. A free port is normal: none by default.',
        category: DISPLAY,
        defaultValue: DEFAULT_OPTIONS.expectedUp,
        settings: {
          options: [
            { value: 'none', label: 'None' },
            { value: 'description', label: 'Ports with a description' },
            { value: 'expected', label: 'Ports whose expected column is true' },
          ],
        },
      })
      .addTextInput({
        path: 'labelTemplate',
        name: 'Label template',
        description:
          'Optional, replaces the port label. {column} is any column of the port, such as {number} {vlan}; {value} is the colour value with its unit.',
        category: DISPLAY,
        defaultValue: DEFAULT_OPTIONS.labelTemplate,
        settings: { placeholder: '{number} {vlan}' },
      })
      .addSelect({
        path: 'label',
        name: 'Port label',
        description: 'Text written on the ports, where it fits.',
        category: DISPLAY,
        defaultValue: DEFAULT_OPTIONS.label,
        showIf: ({ labelTemplate }) => !labelTemplate?.trim(),
        settings: {
          options: [
            { value: 'number', label: 'Number' },
            { value: 'value', label: 'Value' },
            { value: 'vlan', label: 'VLAN' },
            { value: 'none', label: 'None' },
          ],
        },
      })
      .addBooleanSwitch({
        path: 'showSummary',
        name: 'Show summary',
        description: 'Active ports, free ports and ports in alert, next to the name of each switch.',
        category: DISPLAY,
        defaultValue: DEFAULT_OPTIONS.showSummary,
      })
      .addBooleanSwitch({
        path: 'showLegend',
        name: 'Show legend',
        description: 'Ports by state, and key of the colours.',
        category: DISPLAY,
        defaultValue: DEFAULT_OPTIONS.showLegend,
      })
      .addTextInput({
        path: 'highlightVariable',
        name: 'Highlight variable',
        description:
          'Dashboard variable that names ports, written with its $ so that the panel follows its changes: these ports get a thick border and the others fade. A value is a name, or switch:port, and * stands for any characters. Nothing happens if the dashboard has no such variable.',
        category: INTERACTIONS,
        defaultValue: DEFAULT_OPTIONS.highlightVariable,
      })
      .addBooleanSwitch({
        path: 'tooltip',
        name: 'Tooltip',
        description: 'Card of the port on hover and on focus.',
        category: INTERACTIONS,
        defaultValue: DEFAULT_OPTIONS.tooltip,
      })
      .addMultiSelect({
        path: 'cardColumns',
        name: 'Card columns',
        description:
          'Columns added to the card, in this order. Labels of the series are accepted. Empty: every other column.',
        category: INTERACTIONS,
        defaultValue: DEFAULT_OPTIONS.cardColumns,
        settings: {
          allowCustomValue: true,
          options: [],
          getOptions: async ({ data, options }) => multiOptions(columnNames(data, options)),
        },
        showIf: ({ tooltip }) => tooltip,
      });
  });
