import { interfaceKind, InterfaceFacts } from './kind';

const kind = (name: string, more: Omit<InterfaceFacts, 'name'> = {}) => interfaceKind({ name, ...more });

describe('interfaceKind', () => {
  it.each(['Gi1/0/1', 'Ethernet49/1', '1/1/24', '24', 'A1', 'port1', 'swp1', 'ether1', 'ge-0/0/0', 'lan1'])(
    'takes %s for a port',
    (name) => {
      expect(kind(name)).toBe('port');
    }
  );

  it.each([
    // Long names, as in ifDescr, then the short ones that Cisco gives in ifName.
    ...['Vlan1', 'Loopback0', 'Port-channel1', 'Tunnel5', 'Null0', 'lag1', 'irb', 'Vlan-interface10'],
    ...['Vl1', 'Lo0', 'Po1', 'Tu5', 'Nu0', 'VLAN-1002', 'StackPort1', 'StackSub-St1-2', 'Ap1/0/1', 'Bl0/4'],
    ...['ae0', 'lo', 'lsi', 'vcp-255/1/0', 'pfe-0/0/0', 'gr-0/0/0', 'bme0', 'bond1', 'peerlink', 'bridge', 'nve1'],
    ...[
      'Trk1',
      'Eth-Trunk3',
      'Route-Aggregation25',
      'DEFAULT_VLAN',
      'vxlan48',
      'CPU Interface:  5/1',
      'SPAN RP',
      'rtg0',
      'vlan1025 rtif(192.0.2.5/18)',
      // Nokia SR Linux, then the USW-Flex-XG.
      ...['irb0', 'system0', 'stack-port', 'User Defined Port 1', 'Logical-int 1'],
    ],
  ])('leaves %s out from its name', (name) => {
    expect(kind(name)).toBe('virtual');
  });

  it('leaves subinterfaces out', () => {
    expect(kind('ge-0/0/0.0', { type: '6' })).toBe('virtual');
  });

  it.each(['53', '24', '161', 'propVirtual', 'softwareLoopback', 'ieee8023adLag', 'virtual', 'LAG', 'TYPE_BRIDGE'])(
    'leaves out an interface of type %s, whatever its name',
    (type) => {
      expect(kind('uplink7', { type })).toBe('virtual');
    }
  );

  it.each(['mgmt0', 'mgmt', 'Management1', 'ManagementEthernet 1/1', 'me0', 'fxp0', 'vme', 'oobm0', 'MEth0/0/1'])(
    'finds the management port %s',
    (name) => {
      expect(kind(name)).toBe('management');
    }
  );

  it('believes the type before the name: mgmt can be a VRF or a VLAN', () => {
    expect(kind('mgmt', { type: '126' })).toBe('virtual');
    expect(kind('Mgmt', { type: 'propVirtual' })).toBe('virtual');
  });

  it('finds the management port of an inventory that says so', () => {
    expect(kind('Gi1/0/48', { mgmtOnly: true })).toBe('management');
  });

  it('keeps a port without connector when its name gives a position', () => {
    // Real ports of Arista, Nexus and Aruba CX switches answer 2, false, to ifConnectorPresent.
    expect(kind('Ethernet1/12', { type: '6', connector: false })).toBe('port');
  });

  it('leaves out an aggregate named as a port, from its ifDescr', () => {
    // UniFi and EdgeSwitch: the aggregates are 3/1, 3/2, next to the ports 0/1, 0/2.
    expect(kind('3/1', { descr: ' Link Aggregate 1' })).toBe('virtual');
    expect(kind('0/1', { descr: 'Slot: 0 Port: 1 Gigabit - Level' })).toBe('port');
    expect(kind('Gi1/0/1', { descr: 'GigabitEthernet1/0/1' })).toBe('port');
  });

  it('leaves out an interface without connector whose name gives no position', () => {
    expect(kind('Uplink', { connector: false })).toBe('virtual');
    expect(kind('Uplink')).toBe('port');
  });
});
