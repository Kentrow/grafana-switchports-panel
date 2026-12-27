import { csvToFrame } from '../testing/fixtures';
import { DEFAULT_OPTIONS, Port, SwitchPortsOptions } from '../types';
import { labelFontSize, labelNames, portLabel } from './portLabel';

const frame = csvToFrame('device,ifName,vlan,rack\nsw-01,Gi1/0/1,10,R1\nsw-01,Gi1/0/2,,\n', 'A');
const port = (row: number): Port => ({ name: `Gi1/0/${row + 1}`, device: 'sw-01', row, state: 'up', imposed: {} });
const label = (options: Partial<SwitchPortsOptions>, row = 0) =>
  portLabel({ ...DEFAULT_OPTIONS, ...options }, frame)(port(row), '1', { valueText: '64%' });

describe('portLabel', () => {
  it('is the number of the port, unless the options ask for something else', () => {
    expect(label({})).toBe('1');
    expect(label({ label: 'value' })).toBe('64%');
    expect(label({ label: 'none' })).toBe('');
  });

  it('is the VLAN, whatever the name of its column', () => {
    expect(portLabel({ ...DEFAULT_OPTIONS, label: 'vlan' }, frame)({ ...port(0), vlan: '10' }, '1')).toBe('10');
  });

  it('fills a template with the columns of the row, by name or by role', () => {
    expect(label({ labelTemplate: '{rack}-{vlan}' })).toBe('R1-10');
    expect(label({ labelTemplate: '{number}:{port}' })).toBe('1:Gi1/0/1');
  });

  it('gives {value} the text of the colour value, with its unit', () => {
    expect(label({ labelTemplate: '{number} {value}' })).toBe('1 64%');
  });

  it('leaves out what the row does not have', () => {
    expect(label({ labelTemplate: '{rack} {nothing}' }, 1)).toBe('');
  });
});

describe('labelNames', () => {
  it('are the columns of the template, to read them from the labels of the series', () => {
    expect(labelNames({ labelTemplate: '{rack}-{vlan}' })).toEqual(['rack', 'vlan']);
    expect(labelNames({ labelTemplate: ' ' })).toEqual([]);
  });
});

describe('labelFontSize', () => {
  it('gets smaller with a long text, and gives up when it cannot be read', () => {
    expect(labelFontSize('24', 30)).toBe(12);
    expect(labelFontSize('trunk', 30)).toBeLessThan(12);
    expect(labelFontSize('Uplink to core', 30)).toBe(0);
    expect(labelFontSize('', 30)).toBe(0);
  });

  it('always draws a number, even on the smallest port', () => {
    expect(labelFontSize('48', 14)).toBeGreaterThan(6);
    expect(labelFontSize('128', 14)).toBeGreaterThan(6);
  });
});
