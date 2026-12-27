import { Issue, IssueKind, Port } from '../types';

const MAX_NAMES = 5;

const listed = (names: string[]) =>
  names.length > MAX_NAMES
    ? `${names.slice(0, MAX_NAMES).join(', ')} and ${names.length - MAX_NAMES} more`
    : names.join(', ');

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** One issue for all the ports of a device in the same case, or none without port. */
function issueOf(level: Issue['level'], kind: IssueKind, device: string, ports: Port[], text: string): Issue[] {
  if (ports.length === 0) {
    return [];
  }
  const names = ports.map((p) => p.name);
  const what = `${count(ports.length, 'interface')} ${text} (${listed(names)}).`;
  return [{ kind, level, message: device ? `${device}: ${what}` : what, ...(device && { device }) }];
}

export const virtualIssue = (device: string, ports: Port[]) =>
  issueOf('info', 'virtual', device, ports, 'without a port, not drawn');

export const hiddenIssue = (device: string, ports: Port[]) =>
  issueOf('info', 'hidden', device, ports, 'hidden by the options');

export const sharedIssue = (device: string, ports: Port[]) =>
  issueOf('info', 'shared', device, ports, 'at the place of another one, which is drawn');

export const duplicateIssue = (device: string, ports: Port[]) =>
  issueOf('warning', 'duplicate', device, ports, 'given by more than one row, the first one is drawn');

export const unplacedIssue = (device: string, ports: Port[]) =>
  issueOf('warning', 'unplaced', device, ports, 'whose name gives no position, drawn under Unplaced');

export const samePositionIssue = (device: string, ports: Port[]) =>
  issueOf('warning', 'same-position', device, ports, 'with the position of another port');

export const outsideIssue = (device: string, ports: Port[]) =>
  issueOf('warning', 'outside-layout', device, ports, 'out of the blocks of the layouts table, drawn on their right');

const deviceIssue = (kind: IssueKind, device: string, message: string): Issue => ({
  kind,
  level: 'warning',
  message: device ? `${device}: ${message}` : message,
  ...(device && { device }),
});

export const ambiguousIssue = (device: string) =>
  deviceIssue(
    'ambiguous-naming',
    device,
    'the names can be ports of modules or lanes of ports broken out. Read as modules; choose with the Naming option.'
  );

export const sparseIssue = (device: string) =>
  deviceIssue('sparse', device, 'the port numbers are too far apart to draw the missing ones.');

export const laneNumbersIssue = (device: string) =>
  deviceIssue(
    'lane-numbers',
    device,
    'most ports go by 4 or by 8, as if the numbers counted their lanes. Give their blocks and their step in a layouts table.'
  );

export const missingColourIssue = (name: string): Issue => ({
  kind: 'missing-colour',
  level: 'warning',
  message: `No column "${name}" to colour the ports.`,
});

export function missingDevicesIssue(names: string[]): Issue[] {
  return names.length === 0
    ? []
    : [
        {
          kind: 'missing-device',
          level: 'warning',
          message: `No ports for ${names.length} ${names.length === 1 ? 'switch' : 'switches'} of the options (${listed(names)}).`,
        },
      ];
}

export function otherAlertsIssue(devices: string[]): Issue[] {
  if (devices.length === 0) {
    return [];
  }
  const names = [...new Set(devices.map((d) => d || 'no name'))];
  const where = names.length === 1 ? 'on a switch that is not drawn' : 'on switches that are not drawn';
  return [
    { kind: 'other-alerts', level: 'info', message: `${count(devices.length, 'alert')} ${where} (${listed(names)}).` },
  ];
}
