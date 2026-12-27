import { csvToFrame } from '../testing/fixtures';
import { DEFAULT_OPTIONS } from '../types';
import { findPortsFrame, readPorts, toBoolean } from './mapping';

const read = (csv: string) => readPorts(csvToFrame(csv, 'A'), DEFAULT_OPTIONS.upValues);

describe('readPorts', () => {
  it('reads one port per row', () => {
    const { ports, issues } = read('device,port,status,speed,type,connector\nsw-01,Gi1/0/1,up,1000,6,1\n');
    expect(ports).toEqual([
      {
        name: 'Gi1/0/1',
        device: 'sw-01',
        row: 0,
        state: 'up',
        speed: 1000,
        type: '6',
        connector: true,
        mgmtOnly: undefined,
        descr: undefined,
        imposed: {},
      },
    ]);
    expect(issues).toEqual([]);
  });

  it('finds the columns by the names of snmp_exporter, ignoring case', () => {
    const [port] = read(
      'instance,IFNAME,ifOperStatus,ifHighSpeed,ifType,ifConnectorPresent\nsw-01,Gi1/0/1,2,1000,ethernetCsmacd,2\n'
    ).ports;
    expect(port).toMatchObject({
      name: 'Gi1/0/1',
      device: 'sw-01',
      state: 'down',
      speed: 1000,
      type: 'ethernetCsmacd',
      connector: false,
    });
  });

  it('prefers ifName to ifDescr, and keeps the latter as a second name', () => {
    expect(read('ifDescr,ifName\nGigabitEthernet1/0/1,Gi1/0/1\n').ports[0]).toMatchObject({
      name: 'Gi1/0/1',
      descr: 'GigabitEthernet1/0/1',
    });
    expect(read('ifDescr\nGi1/0/1\n').ports[0].descr).toBeUndefined();
  });

  it('finds the columns of UnPoller, where instance is the exporter', () => {
    expect(
      read('instance,name,port_id,port_num,port_name\nunpoller:9130,USW Rack,USW Rack Port 2,2,NAS\n').ports
    ).toMatchObject([{ device: 'USW Rack', name: 'USW Rack Port 2', imposed: { number: 2 } }]);
  });

  it('makes one switch of the rows without a device column', () => {
    expect(read('port\n1\n2\n').ports.map((p) => [p.name, p.device])).toEqual([
      ['1', ''],
      ['2', ''],
    ]);
  });

  it('reads the position given by the data, each part on its own', () => {
    expect(read('port,member,module,number,lane\na,1,0,24,2\nb,,,7,\n').ports.map((p) => p.imposed)).toEqual([
      { member: 1, module: 0, number: 24, lane: 2 },
      { number: 7 },
    ]);
  });

  it('counts the rows without a port name', () => {
    const { ports, issues } = read('device,port\nsw-01,Gi1/0/1\nsw-01,\nsw-01,\n');
    expect(ports).toHaveLength(1);
    expect(issues).toEqual([
      { kind: 'missing-name', level: 'warning', message: '2 rows have no port name (row 2, 3).' },
    ]);
  });
});

describe('toBoolean', () => {
  it('reads the SNMP truth value 2 as false', () => {
    expect([1, 2, '1', '2', 'true', 'false', true, false, null, 'maybe'].map(toBoolean)).toEqual([
      ...[true, false, true, false, true, false, true, false],
      ...[undefined, undefined],
    ]);
  });
});

describe('findPortsFrame', () => {
  const ports = csvToFrame('device,port\nsw-01,Gi1/0/1\n', 'A');

  it('takes the first table with a port column, and tells which ones it ignores', () => {
    const other = csvToFrame('device,interface\nsw-02,Gi1/0/1\n', 'B');
    const racks = csvToFrame('rack\nR1\n', 'C');
    const { frame, issues } = findPortsFrame([racks, ports, other]);
    expect(frame).toBe(ports);
    expect(issues).toMatchObject([{ kind: 'ignored-frame', level: 'warning' }]);
    expect(issues[0].message).toContain('"B"');
  });

  it('leaves the alerts table out', () => {
    expect(findPortsFrame([csvToFrame('alertname,port\nLinkDown,Gi1/0/1\n', 'B'), ports])).toEqual({
      frame: ports,
      issues: [],
    });
  });

  it('says what is expected when no table has a port column', () => {
    expect(findPortsFrame([csvToFrame('rack\nR1\n', 'C')]).issues).toMatchObject([{ kind: 'no-ports-frame' }]);
  });
});
