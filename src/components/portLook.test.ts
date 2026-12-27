import {
  applyFieldOverrides,
  createTheme,
  DataFrame,
  FieldColorModeId,
  FieldConfig,
  ThresholdsMode,
} from '@grafana/data';
import { csvToFrame } from '../testing/fixtures';
import { buildModel } from '../model';
import { series } from '../testing/series';
import { DEFAULT_OPTIONS, SwitchPortsOptions } from '../types';
import { portsOf } from '../layout/ports';
import { portLooks } from './portLook';

const theme = createTheme();
const named = (name: string) => theme.visualization.getColorByName(name);

const THRESHOLDS: FieldConfig = {
  unit: 'percent',
  color: { mode: FieldColorModeId.Thresholds },
  thresholds: {
    mode: ThresholdsMode.Absolute,
    steps: [
      { value: -Infinity, color: 'green' },
      { value: 50, color: 'orange' },
      { value: 80, color: 'red' },
    ],
  },
};

/** Looks of the ports, by name, as the panel computes them from frames that Grafana gave a display to. */
const look = (frames: DataFrame[], config: FieldConfig = THRESHOLDS, options: Partial<SwitchPortsOptions> = {}) => {
  const data = applyFieldOverrides({
    data: frames.map((f) => ({ ...f, fields: f.fields.map((x) => ({ ...x, config: { ...x.config, ...config } })) })),
    fieldConfig: { defaults: {}, overrides: [] },
    replaceVariables: (v) => v,
    theme,
    timeZone: 'utc',
  });
  const all = { ...DEFAULT_OPTIONS, ...options };
  const { devices, table } = buildModel(data, all);
  const ports = devices.flatMap(portsOf);
  const { looks, keys } = portLooks(ports, table?.frame, all, theme, 'utc');
  return { of: (name: string) => looks.get(ports.find((p) => p.name === name)!) ?? {}, keys };
};

const TABLE = csvToFrame(
  `port,status,admin_status,value,vlan
p1,up,up,12,10
p2,up,up,64,20
p3,up,up,95,10
p4,down,up,95,30
p5,down,down,95,20
p6,,,60,20
p7,up,up,,trunk
`,
  'A'
);

describe('colour of a number', () => {
  it('is the one that Grafana gives, with the text of the value', () => {
    const { of } = look([TABLE]);
    expect(of('p1')).toMatchObject({ fill: named('green'), valueText: '12%' });
    expect(of('p2').fill).toBe(named('orange'));
    expect(of('p3').fill).toBe(named('red'));
    expect(of('p1').text).toBe(theme.colors.getContrastText(named('green')));
  });

  it('leaves the ports without link and the disabled ones to their state, but tells their value', () => {
    const { of } = look([TABLE]);
    expect(of('p4')).toEqual({ valueText: '95%', field: expect.objectContaining({ name: 'value' }) });
    expect(of('p5')).toEqual({ valueText: '95%', field: expect.objectContaining({ name: 'value' }) });
  });

  it('is there for a port that has no state', () => {
    expect(look([TABLE]).of('p6').fill).toBe(named('orange'));
  });

  it('is not there without a value', () => {
    expect(look([TABLE]).of('p7')).toEqual({});
  });

  it('goes to the next field when the first one has no value', () => {
    const { of } = look([TABLE], THRESHOLDS, { valueFields: ['value', 'vlan'] });
    expect(of('p1').valueText).toBe('12%');
    expect(of('p7')).toMatchObject({ valueText: 'trunk' });
  });

  it('has a scale for each column: the speeds do not flatten the loads', () => {
    const labels = (n: number) => ({ instance: 'sw', ifName: `p${n}` });
    const frames = [0.1, 0.5, 0.9].flatMap((load, i) => [
      series(undefined, labels(i + 1), load, { refId: 'L', config: { displayNameFromDS: 'load' } }),
      series('ifHighSpeed', labels(i + 1), 1000 * (i + 1), { refId: 'S' }),
      series('ifOperStatus', labels(i + 1), 1, { refId: 'O' }),
    ]);
    const config = { color: { mode: FieldColorModeId.ContinuousGrYlRd } };
    const { of, keys } = look(frames, config, { valueFields: ['load'] });
    expect(new Set(['p1', 'p2', 'p3'].map((p) => of(p).fill)).size).toBe(3);
    expect(keys).toMatchObject([{ title: 'load', min: '0.100', max: '0.900' }]);
  });
});

describe('colour of a text or a VLAN', () => {
  const vlans = (table = TABLE) => look([table], THRESHOLDS, { valueFields: ['vlan'] });

  it('is one of the palette for each value', () => {
    const { of } = vlans();
    expect(of('p1').fill).toBe(of('p3').fill);
    expect(new Set(['p1', 'p2', 'p7'].map((p) => of(p).fill)).size).toBe(3);
    expect(of('p1').valueText).toBe('10');
  });

  it('does not depend on the order of the rows', () => {
    const reversed = { ...TABLE, fields: TABLE.fields.map((f) => ({ ...f, values: [...f.values].reverse() })) };
    expect(vlans(reversed).of('p2').fill).toBe(vlans().of('p2').fill);
  });

  it('is a band on a port without link or without state: the VLAN of a free socket does not make it active', () => {
    const { of } = vlans();
    expect(of('p4').fill).toBeUndefined();
    expect(of('p4').band).toBeDefined();
    expect(of('p6').band).toBe(of('p2').fill);
    expect(of('p5').band).toBeUndefined();
  });
});

describe('key of the colours', () => {
  it('has the range of each threshold', () => {
    expect(look([TABLE]).keys).toEqual([
      {
        title: 'value',
        items: [
          { text: '< 50%', color: named('green') },
          { text: '50% - 80%', color: named('orange') },
          { text: '≥ 80%', color: named('red') },
        ],
      },
    ]);
  });

  it('has the values of a text, in order', () => {
    const [key] = look([TABLE], THRESHOLDS, { valueFields: ['vlan'] }).keys;
    expect(key).toMatchObject({
      title: 'vlan',
      items: [{ text: '10' }, { text: '20' }, { text: '30' }, { text: 'trunk' }],
    });
  });

  it('is empty when no port has a colour', () => {
    expect(look([csvToFrame('port,status\np1,up\n', 'A')]).keys).toEqual([]);
  });
});
