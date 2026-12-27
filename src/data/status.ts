import { ExpectedUp, PoeState, PortState } from '../types';
import { toText } from './text';

/** Values of the status and of the admin status of a port, as the data gives them. */
export interface StateFacts {
  status?: unknown;
  admin?: unknown;
  /** The port should be up. */
  expected?: boolean;
}

export interface StateOptions {
  /** Status values that mean an active link, then a fault, ignoring case. */
  upValues: string[];
  faultValues: string[];
}

/** ifOperStatus values that tell nothing about the link: testing and unknown (RFC 2863). */
const NOT_MONITORED = new Set(['', 'nan', '3', 'testing', '4', 'unknown']);
const NOT_PRESENT = new Set(['6', 'notpresent']);
/** ifAdminStatus down, and false for the enabled column of NetBox. */
const ADMIN_DOWN = new Set(['2', 'down', '0', 'false', 'disabled']);

const normalize = (raw: unknown) => (toText(raw) ?? '').toLowerCase();

const includes = (values: string[], value: string) => value !== '' && values.some((v) => normalize(v) === value);

/** State of a port: what the administrator wants comes first, then a fault, then the link. */
export function portState({ status, admin, expected }: StateFacts, { upValues, faultValues }: StateOptions): PortState {
  const value = normalize(status);
  if (ADMIN_DOWN.has(normalize(admin))) {
    return 'disabled';
  }
  if (includes(faultValues, value)) {
    return 'fault';
  }
  if (includes(upValues, value)) {
    return 'up';
  }
  if (NOT_MONITORED.has(value)) {
    return 'unknown';
  }
  if (expected) {
    return 'expected';
  }
  return NOT_PRESENT.has(value) ? 'absent' : 'down';
}

/** Descriptions that a switch gives by itself, such as UniFi: Port 12, SFP+ 1. */
const DEFAULT_DESCRIPTION = /^(port|sfp\+?|sfp28|qsfp28) ?\d+$/i;

/** Tells a port that someone described: its own name, or its number, says nothing more. */
export const isDescribed = (description: string | undefined, name: string): boolean =>
  !!description && description !== name && !DEFAULT_DESCRIPTION.test(description);

/** Tells a port that should be up, as the options ask. */
export function isExpected(
  option: ExpectedUp,
  { name, description, expected }: { name: string; description?: string; expected?: boolean }
): boolean {
  return option === 'description' ? isDescribed(description, name) : option === 'expected' && expected === true;
}

/** pethPsePortDetectionStatus (RFC 3621): 3 delivers power, 4 and 6 are faults. The others tell nothing to draw. */
const POE_DELIVERING = new Set(['3', 'deliveringpower', 'delivering', 'true']);
const POE_FAULT = new Set(['4', 'fault', '6', 'otherfault']);

export function poeState(raw: unknown): PoeState | undefined {
  const value = normalize(raw);
  return POE_DELIVERING.has(value) ? 'delivering' : POE_FAULT.has(value) ? 'fault' : undefined;
}

/** Texts of pethPsePortDetectionStatus, from 1. */
const POE_TEXT = ['disabled', 'searching', 'delivering power', 'fault', 'test', 'fault of the powered device'];

/** The PoE state in words; a text that the source gives stays as it is. */
export function poeText(raw: unknown): string | undefined {
  const text = toText(raw);
  return text && (POE_TEXT[Number(text) - 1] ?? text);
}

/** What the administrator wants, up or down, whatever the way the source tells it. */
export function adminText(raw: unknown): string | undefined {
  const value = normalize(raw);
  return value === '' ? undefined : ADMIN_DOWN.has(value) ? 'down' : 'up';
}
