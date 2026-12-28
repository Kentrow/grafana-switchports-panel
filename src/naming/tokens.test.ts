import { tokenize } from './tokens';

describe('tokenize', () => {
  it.each([
    ['Gi1/0/24', 'Gi', [1, 0, 24]],
    ['TenGigabitEthernet 1/1/1', 'TenGigabitEthernet', [1, 1, 1]],
    ['ge-0/0/12', 'ge-', [0, 0, 12]],
    ['1/1/24', '', [1, 1, 24]],
    ['24', '', [24]],
    ['sfp-sfpplus1', 'sfp-sfpplus', [1]],
    ['port12', 'port', [12]],
  ])('cuts %s into its prefix and its numbers', (name, prefix, numbers) => {
    expect(tokenize(name)).toEqual({ prefix, numbers, subinterface: false });
  });

  it.each([
    ['xe-0/0/48:2', [0, 0, 48], 2],
    ['1/1/49:1', [1, 1, 49], 1],
    ['swp49s1', [49], 1],
  ])('reads the lane written in %s', (name, numbers, lane) => {
    expect(tokenize(name)).toMatchObject({ numbers, lane });
  });

  it('reads a colon without a slash as a module (Extreme)', () => {
    expect(tokenize('1:24')).toEqual({ prefix: '', numbers: [1, 24], subinterface: false });
  });

  it('reads a single capital letter as a module (ProCurve)', () => {
    expect(tokenize('B7')).toEqual({ prefix: '', numbers: [7], letterModule: 2, subinterface: false });
  });

  it.each(['ge-0/0/0.0', 'xe-0/0/48:2.0', 'GigabitEthernet0/0/2.1', 'eth0.100', 'peerlink.4094', 'vme.0'])(
    'marks %s as a subinterface',
    (name) => {
      expect(tokenize(name)?.subinterface).toBe(true);
    }
  );

  it.each(['8FFTF23032694-0', 'GT60FTK21067564'])('does not take the serial number of %s for a position', (name) => {
    // FortiSwitch names its trunks after the serial number of the other end.
    expect(tokenize(name)).toBeUndefined();
  });

  it('reads the port of a switch that has a long number in its name', () => {
    expect(tokenize('SW-10234 Port 7')).toMatchObject({ prefix: 'SW-10234 Port', numbers: [7] });
  });

  it.each(['mgmt', 'Uplink to core', '', '1/'])('does not read %p', (name) => {
    expect(tokenize(name)).toBeUndefined();
  });
});

it('reads a name again after more names than it keeps', () => {
  const first = tokenize('Gi1/0/24');
  for (let n = 0; n <= 10_000; n++) {
    tokenize(`Ethernet${n % 100}/${n}`);
  }
  expect(tokenize('Gi1/0/24')).toEqual(first);
  expect(first).toEqual({ prefix: 'Gi', numbers: [1, 0, 24], subinterface: false });
});
