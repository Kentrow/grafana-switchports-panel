import { PortState } from '../types';

/** ifOperStatus values that tell nothing about the link: testing and unknown (RFC 2863). */
const NOT_MONITORED = new Set(['', 'nan', '3', 'testing', '4', 'unknown']);

/** Up when the value is one of upValues, unknown when it tells nothing, down otherwise. */
export function portState(raw: unknown, upValues: string[]): PortState {
  const value = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (upValues.some((v) => v.trim().toLowerCase() === value)) {
    return 'up';
  }
  return NOT_MONITORED.has(value) ? 'unknown' : 'down';
}
