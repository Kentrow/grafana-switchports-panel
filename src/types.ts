/** Place of a port in its switch, from its name or from the data. */
export interface Position {
  /** Member of a stack, line card of a chassis named by three numbers, or fabric extender. */
  member?: number;
  module?: number;
  number: number;
  /** Lane of a port broken out into several. */
  lane?: number;
}

/** How to read the numbers of the names; auto decides for each device from all its names. */
export type Naming = 'auto' | 'member/module/port' | 'module/port' | 'module/port/lane' | 'port/lane';

/**
 * State of a port. down: no link, which is normal for a free port; expected: no link where there should be one;
 * absent: the port has no module; unknown: not monitored.
 */
export type PortState = 'up' | 'down' | 'disabled' | 'fault' | 'expected' | 'absent' | 'unknown';

/** Ports that should be up: none, those with a description, or those whose expected column is true. */
export type ExpectedUp = 'none' | 'description' | 'expected';

/** What the port does with PoE: only what the drawing tells. */
export type PoeState = 'delivering' | 'fault';

export interface Alert {
  name: string;
  severity?: string;
  critical: boolean;
  /** Interface that the alert names, when it is not one of the ports drawn. */
  port?: string;
}

/** One row of the ports table. */
export interface Port {
  name: string;
  /** Empty when the table has no device column. */
  device: string;
  /** Row in the ports frame. */
  row: number;
  state: PortState;
  /** Mbit/s. */
  speed?: number;
  type?: string;
  connector?: boolean;
  description?: string;
  vlan?: string;
  poe?: PoeState;
  /** Aggregate that the port belongs to. */
  lag?: string;
  /** Active alerts, none without them. */
  alerts?: Alert[];
  /** ifDescr, when it is not the name. */
  descr?: string;
  mgmtOnly?: boolean;
  /** Model of the switch, for the layouts table. */
  model?: string;
  /** Position given by the data: each part replaces the one read from the name. */
  imposed: Partial<Position>;
}

export type Media = 'copper' | 'cage';

/** A block never has more slots than this: beyond, one wrong number would shrink all the ports. */
export const MAX_SLOTS = 128;

/** A block of ports that the layouts table imposes on a switch, on a model, or on every switch. */
export interface LayoutBlock {
  device?: string;
  model?: string;
  /** Module of the ports; the main one when it is not given. */
  module?: number;
  first: number;
  last: number;
  /** Numbers from a port to the next one: 4 on SONiC, which counts the lanes of a port of 100G. */
  step: number;
  rows?: number;
  /** Way the rows are filled: column by column, or one row after the other. */
  order: 'column' | 'row';
  media?: Media;
}

interface SlotBase {
  number: number;
  column: number;
  /** 0 at the top. */
  row: number;
}

export interface PortSlot extends SlotBase {
  kind: 'port';
  port: Port;
  /** Other interfaces of the same place: the same cage at another speed, or the lanes of a port that is whole. */
  shared: Port[];
}

export interface LanesSlot extends SlotBase {
  kind: 'lanes';
  /** One entry per lane, undefined for a lane without interface. */
  lanes: Array<Port | undefined>;
  shared: Port[];
}

/** A number missing between two ports. */
export interface EmptySlot extends SlotBase {
  kind: 'empty';
}

export type Slot = PortSlot | LanesSlot | EmptySlot;

export interface Block {
  media: Media;
  rows: number;
  columns: number;
  slots: Slot[];
}

/** A member of a stack or a module of a chassis: its main block, then its cages. */
export interface Band {
  member?: number;
  module?: number;
  blocks: Block[];
}

export interface DeviceLayout {
  device: string;
  management: Port[];
  bands: Band[];
  /** Ports whose name gives no position. */
  unplaced: Port[];
}

export type IssueKind =
  | 'no-ports-frame'
  | 'missing-frame'
  | 'ignored-frame'
  | 'missing-colour'
  | 'other-alerts'
  | 'invalid-layout'
  | 'outside-layout'
  | 'lane-numbers'
  | 'missing-device'
  | 'unlabelled-series'
  | 'unmatched-series'
  | 'missing-name'
  | 'duplicate'
  | 'unplaced'
  | 'ambiguous-naming'
  | 'same-position'
  | 'sparse'
  | 'virtual'
  | 'hidden'
  | 'shared';

/** Something to tell about the data: a problem, or what is left out on purpose, which raises no warning. */
export interface Issue {
  kind: IssueKind;
  level: 'info' | 'warning';
  message: string;
  device?: string;
}

/** Rows of ports; auto: two over 12 ports. */
export type RowsOption = 'auto' | 1 | 2;

/** Text written on the ports. */
export type PortLabel = 'number' | 'value' | 'vlan' | 'none';

/** Columns of the ports table that the options can map to another field. */
export const COLUMN_NAMES = [
  ...['port', 'device', 'status', 'admin_status', 'speed', 'description', 'value', 'vlan'],
  ...['poe_status', 'lag'],
  ...['type', 'connector', 'mgmt_only', 'expected', 'ifDescr', 'model'],
  ...['member', 'module', 'number', 'lane'],
] as const;

/** Field to read for a column of the contract, when it has another name. */
export type ColumnMapping = Partial<Record<(typeof COLUMN_NAMES)[number], string>>;

/** Options of the panel. Each one comes with the milestone that needs it: see the specification, section 6. */
export interface SwitchPortsOptions {
  /** Tables to read, by refId or name; found by their columns when empty. */
  frames: { ports?: string; alerts?: string; layouts?: string };
  /** Status values that mean an active link, compared case-insensitively. */
  upValues: string[];
  /** Status values that mean a fault, such as a port that the switch shut by itself. */
  faultValues: string[];
  /** Labels that name the switch of a series: the first one that the series has. */
  seriesDeviceLabels: string[];
  /** Labels that name the port of a series. */
  seriesPortLabels: string[];
  columns: ColumnMapping;
  /** Columns that give the colour, in order: each port takes the first one with a value. Empty: the value column. */
  valueFields: string[];
  /** Severities of the alerts drawn in red, compared case-insensitively. */
  criticalSeverities: string[];
  naming: Naming;
  rows: RowsOption;
  /** Ports between two gaps; 0 for none. */
  portsPerGroup: number;
  /** Names of interfaces to leave out, * allowed. */
  hidden: string[];
  /** Management port apart, on the left. */
  showManagement: boolean;
  /** Switches to draw, in this order; all of them when empty. */
  devices: string[];
  /** Side of a port, in pixels; it fills the width of the panel without it. */
  portSize?: number;
  label: PortLabel;
  /** Replaces the label when it is not empty: {column} placeholders, such as {number} {vlan}. */
  labelTemplate: string;
  /** Active and free ports, and those in alert, next to the name of each switch. */
  showSummary: boolean;
  /** Ports by state and key of the colours, below the switches. */
  showLegend: boolean;
  /** Dashboard variable whose ports are highlighted, the others fading. */
  highlightVariable: string;
  /** Card of a port on hover. */
  tooltip: boolean;
  /** Extra columns of the card, in this order; all of them when empty. Labels of the series are accepted. */
  cardColumns: string[];
  expectedUp: ExpectedUp;
}

export const DEFAULT_OPTIONS: SwitchPortsOptions = {
  frames: {},
  upValues: ['up', '1', 'true', 'active', 'connected'],
  faultValues: ['err-disabled', 'errdisabled', 'fault'],
  seriesDeviceLabels: ['device', 'instance', 'host'],
  seriesPortLabels: ['ifName', 'ifDescr', 'interface', 'port_id'],
  columns: {},
  valueFields: [],
  criticalSeverities: ['critical'],
  naming: 'auto',
  rows: 'auto',
  portsPerGroup: 12,
  hidden: [],
  showManagement: true,
  devices: [],
  label: 'number',
  labelTemplate: '',
  showSummary: true,
  showLegend: true,
  highlightVariable: '$port',
  tooltip: true,
  cardColumns: [],
  expectedUp: 'none',
};
