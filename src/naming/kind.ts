import { tokenize } from './tokens';

/** What the panel does with an interface: a port of the front panel, the management port, or nothing to draw. */
export type InterfaceKind = 'port' | 'management' | 'virtual';

export interface InterfaceFacts {
  name: string;
  /** ifType, as a number or a name, or the interface type of NetBox. */
  type?: string;
  /** ifDescr, when it is not the name. */
  descr?: string;
  /** ifConnectorPresent. */
  connector?: boolean;
  /** mgmt_only of NetBox. */
  mgmtOnly?: boolean;
}

/**
 * Types without a port: IANAifType by number and by name, then those of NetBox. The type 1 is only listed by number:
 * "other" is also what NetBox gives to a port of an unlisted type.
 */
const VIRTUAL_TYPES = new Set([
  ...['1', '24', '53', '54', '126', '131', '135', '136', '142', '150', '161', '166', '209'],
  ...['softwareloopback', 'propvirtual', 'propmultiplexor', 'ip', 'tunnel', 'l2vlan', 'l3ipvlan', 'ipforward'],
  ...['mplstunnel', 'ieee8023adlag', 'mpls', 'bridge', 'virtual', 'lag'],
]);

/** Virtual interfaces by name, long and short: Cisco gives Vlan1 in ifDescr and Vl1 in ifName. */
const VIRTUAL_NAMES = [
  /^(vl|po|lo|tu|nu|ae|bvi|bdi|be|trk|ch|bme|cbp|pip|fti|rtg|docker|veth|dummy|virbr|tap|gre|sit)\d+$/i,
  /^(lo|lsi|dsc|tap|gre|ipip|pime|pimd|mtun|esi|jsrv|vtep|cpp|rspan|internal|mirror|bridge|peerlink)$/i,
  /^(vlan|vxlan|nve|loop|inloopback|port-channel|bridge-|route-|eth-trunk|bundle-|tunnel|null|lag|bond|br[_-])/i,
  /^(irb|system)\d*$/i,
  /^(stack-?port|stacksub|vcp-|gr-|pfe-|pfh-|virtualrouter|console|cpu\b|span |default_vlan|swid\d|appgigabitethernet)/i,
  /^(link aggregate|user defined port|logical-int) ?\d+$/i,
  // Links to the application module, the radio and the backplane of Catalyst switches.
  /^(ap|bl|bluetooth|eo|eobc)\d+(\/\d+)*$/i,
];

const MANAGEMENT_NAMES = /^(mgmt|management|ma\d|me\d|meth|m-g|fxp\d|vme$|oobm|re\d+:mgmt)/i;

const isVirtualType = (type: string) =>
  VIRTUAL_TYPES.has(
    type
      .trim()
      .toLowerCase()
      .replace(/^type_/, '')
  );

/**
 * Tells the ports from the rest, one interface at a time. ifConnectorPresent only counts for a name without position:
 * many switches answer false for real ports, such as an SFP cage without its module.
 */
export function interfaceKind({ name, type, connector, mgmtOnly, descr = '' }: InterfaceFacts): InterfaceKind {
  const text = name.trim();
  const tokens = tokenize(text);
  if (tokens?.subinterface) {
    return 'virtual';
  }
  // The type first: mgmt is the name of a VRF on Cumulus Linux, and of a VLAN on Extreme switches.
  if (type && isVirtualType(type)) {
    return 'virtual';
  }
  if (mgmtOnly || MANAGEMENT_NAMES.test(text)) {
    return 'management';
  }
  if (VIRTUAL_NAMES.some((pattern) => pattern.test(text) || pattern.test(descr.trim()))) {
    return 'virtual';
  }
  return !tokens && connector === false ? 'virtual' : 'port';
}
