/** What a name is made of, before anything is decided about the meaning of its numbers. */
export interface NameTokens {
  /** Everything before the numbers: Gi, Ethernet, xe-, or nothing for 1/1/24. */
  prefix: string;
  /** Numbers between slashes, or colons when there is no slash. */
  numbers: number[];
  /** Lane of a breakout port when the name writes it apart: xe-0/0/48:2, swp49s1. */
  lane?: number;
  /** Module written as a letter, A for 1: A1 and B24 on ProCurve switches. */
  letterModule?: number;
  /** Logical unit of a port, such as ge-0/0/0.0. */
  subinterface: boolean;
}

const NAME = /^(.*?)(\d+(?:[/:]\d+)*)(?:s(\d+))?$/;
const UNIT = /\.\d+$/;
/** More digits than a port number has. */
const SERIAL = /\d{5}/;

/** Cuts an interface name into its parts; undefined when it does not end with numbers. */
export function tokenize(name: string): NameTokens | undefined {
  const text = name.trim();
  // The unit of a subinterface is not a position, whatever comes before it: peerlink.4094.
  const subinterface = UNIT.test(text);
  const match = text.replace(UNIT, '').match(NAME);
  if (!match) {
    return subinterface ? { prefix: text, numbers: [], subinterface } : undefined;
  }
  const [, prefix, path, split] = match;
  // Only in the last word: SW-10234 Port 1 is the port of a switch.
  if (SERIAL.test(`${prefix}${path}`.split(' ').pop() ?? '')) {
    return undefined;
  }
  // After a slash, a colon starts a lane (Junos, Aruba CX); alone, it separates the module from the port (Extreme).
  const written = path.includes('/') ? path.match(/^(.*):(\d+)$/) : null;
  const position = written ? written[1] : path;
  const lane = split ?? written?.[2];
  const letter = /^[A-Z]$/.test(prefix) && !/[/:]/.test(path);
  return {
    prefix: letter ? '' : prefix.trim(),
    numbers: position.split(/[/:]/).map(Number),
    ...(lane !== undefined && { lane: Number(lane) }),
    ...(letter && { letterModule: prefix.charCodeAt(0) - 64 }),
    subinterface,
  };
}
