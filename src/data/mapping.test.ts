import { DataFrame } from '@grafana/data';
import { csvToFrame } from '../testing/fixtures';
import { series } from '../testing/series';
import { DEFAULT_OPTIONS, SwitchPortsOptions } from '../types';
import { findPortsTable, readPorts } from './mapping';

const find = (frames: DataFrame[], options: Partial<SwitchPortsOptions> = {}) =>
  findPortsTable(frames, { ...DEFAULT_OPTIONS, ...options });
const read = (csv: string, options: Partial<SwitchPortsOptions> = {}) =>
  readPorts(find([csvToFrame(csv, 'A')], options).table!, { ...DEFAULT_OPTIONS, ...options });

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
        description: undefined,
        vlan: undefined,
        poe: undefined,
        lag: undefined,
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

describe('state of the ports', () => {
  const states = (csv: string, options: Partial<SwitchPortsOptions> = {}) =>
    read(csv, options).ports.map((p) => p.state);

  it('reads what the administrator wants, under the names of IF-MIB and of NetBox', () => {
    expect(states('port,status,admin_status\n1,2,2\n2,2,1\n')).toEqual(['disabled', 'down']);
    expect(states('port,ifOperStatus,ifAdminStatus\n1,2,2\n2,2,1\n')).toEqual(['disabled', 'down']);
    expect(states('port,status,enabled\n1,2,false\n2,2,true\n')).toEqual(['disabled', 'down']);
  });

  it('has no red for a port without link, unless the options ask for it', () => {
    const csv = 'port,status,ifAlias,expected\n1,2,NAS,false\n2,2,,true\n3,2,,\n';
    expect(states(csv)).toEqual(['down', 'down', 'down']);
    expect(states(csv, { expectedUp: 'description' })).toEqual(['expected', 'down', 'down']);
    expect(states(csv, { expectedUp: 'expected' })).toEqual(['down', 'expected', 'down']);
  });

  it('reads the fault values of the options', () => {
    expect(states('port,status\n1,blocked\n', { faultValues: ['blocked'] })).toEqual(['fault']);
  });
});

describe('readPorts with several fields for a column', () => {
  it('takes for each port the first one with a value', () => {
    const { ports } = read('port,type,ifType,number,port_num\n1,1000base-t,6,,1\n2,,6,20,2\n');
    expect(ports.map((p) => [p.type, p.imposed.number])).toEqual([
      ['1000base-t', 1],
      ['6', 20],
    ]);
  });

  it('takes only the field chosen in the options', () => {
    const { ports } = read('port,speed,rate\n1,1000,10\n2,1000,\n', { columns: { speed: 'rate' } });
    expect(ports.map((p) => p.speed)).toEqual([10, undefined]);
  });

  it('goes back to the names of the contract when the chosen field is missing', () => {
    expect(read('port,speed\n1,1000\n', { columns: { speed: 'rate' } }).ports[0].speed).toBe(1000);
  });
});

describe('speed of the ports', () => {
  it('reads ifSpeed in bit/s, as IF-MIB, Zabbix and LibreNMS give it', () => {
    const { ports } = read('port,ifSpeed\n1,1000000000\n2,100000000\n3,0\n4,\n');
    expect(ports.map((p) => p.speed)).toEqual([1000, 100, 0, undefined]);
  });

  it('prefers ifHighSpeed, since ifSpeed stops at 4.29 Gbit/s', () => {
    const { ports } = read('port,ifSpeed,ifHighSpeed\n1,4294967295,10000\n2,4294967295,\n');
    expect(ports.map((p) => p.speed)).toEqual([10000, undefined]);
  });

  it('keeps the unit of ifSpeed when the options choose it', () => {
    expect(read('port,speed,ifSpeed\n1,7,1000000000\n', { columns: { speed: 'ifSpeed' } }).ports[0].speed).toBe(1000);
  });
});

describe('readPorts of a table with a time', () => {
  it('keeps the latest row of each port of each switch', () => {
    const { ports } = read(
      `time,device,port,status
2026-12-27T10:00:00Z,sw-01,Gi1/0/1,up
2026-12-27T10:05:00Z,sw-01,Gi1/0/1,down
2026-12-27T10:00:00Z,sw-01,Gi1/0/2,up
2026-12-27T10:00:00Z,sw-02,Gi1/0/1,up
`
    );
    expect(ports.map((p) => [p.device, p.name, p.state, p.row])).toEqual([
      ['sw-01', 'Gi1/0/1', 'down', 1],
      ['sw-01', 'Gi1/0/2', 'up', 2],
      ['sw-02', 'Gi1/0/1', 'up', 3],
    ]);
  });

  it('keeps the ports of the same name and another number, and leaves the duplicates to the placement', () => {
    const at = '2026-12-27T10:00:00Z';
    const { ports } = read(`time,port,number\n${at},NAS,1\n${at},NAS,2\n2026-12-27T09:00:00Z,NAS,2\n${at},NAS,2\n`);
    expect(ports.map((p) => p.row)).toEqual([0, 1, 3]);
  });
});

describe('findPortsTable', () => {
  const ports = csvToFrame('device,port\nsw-01,Gi1/0/1\n', 'A');
  const other = csvToFrame('device,interface\nsw-02,Gi1/0/1\n', 'B');

  it('takes the first table with a port column, and tells which ones it ignores', () => {
    const racks = csvToFrame('rack\nR1\n', 'C');
    const { table, issues } = find([racks, ports, other]);
    expect(table?.frame).toBe(ports);
    expect(issues).toMatchObject([{ kind: 'ignored-frame', level: 'warning' }]);
    expect(issues[0].message).toContain('"B"');
  });

  it('takes the table chosen in the options, by query or by name, without a word about the others', () => {
    expect(find([ports, other], { frames: { ports: 'B' } })).toMatchObject({ table: { frame: other }, issues: [] });
    const named = { ...other, name: 'inventory' };
    expect(find([ports, named], { frames: { ports: 'inventory' } }).table?.frame).toBe(named);
  });

  it('says when the chosen table is not there, and finds one by its columns', () => {
    const { table, issues } = find([ports], { frames: { ports: 'Z' } });
    expect(table?.frame).toBe(ports);
    expect(issues).toMatchObject([{ kind: 'missing-frame', level: 'warning' }]);
    expect(issues[0].message).toContain('"Z"');
  });

  it('finds the port under the name given in the options', () => {
    const frame = csvToFrame('nom,equipement\n1,sw-01\n', 'A');
    expect(find([frame]).table).toBeUndefined();
    const columns = { port: 'nom', device: 'equipement' };
    expect(find([frame], { columns }).table).toMatchObject({ port: { name: 'nom' }, device: { name: 'equipement' } });
  });

  it('does not take a labelled series for a table', () => {
    expect(find([series('port', { instance: 'sw-01', ifName: '1' }, 1)]).table).toBeUndefined();
  });

  it('reads 0 as no aggregate: IEEE8023-LAG-MIB gives it to the ports that are in none', () => {
    const table = csvToFrame('port,lag\n1,0\n2,1001\n3,Po1\n', 'A');
    const { table: ports } = findPortsTable([table], { frames: {}, columns: {} });
    expect(readPorts(ports!, DEFAULT_OPTIONS).ports.map((p) => p.lag)).toEqual([undefined, '1001', 'Po1']);
  });
});
