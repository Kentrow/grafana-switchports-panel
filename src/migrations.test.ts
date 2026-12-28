import { PanelModel } from '@grafana/data';
import { migrateOptions, sanitizeOptions } from './migrations';
import { DEFAULT_OPTIONS, SwitchPortsOptions } from './types';

/** Options as a panel JSON edited by hand can hold them. */
const read = (options: unknown) => sanitizeOptions(options as Partial<SwitchPortsOptions>);

describe('sanitizeOptions', () => {
  it('keeps valid options as they are', () => {
    const options: SwitchPortsOptions = {
      frames: { ports: 'A', alerts: 'B', layouts: 'C' },
      upValues: ['up', 'forwarding'],
      faultValues: ['err-disabled'],
      seriesDeviceLabels: ['sysName'],
      seriesPortLabels: ['ifDescr'],
      columns: { port: 'name', speed: 'rate', ifDescr: 'long name' },
      valueFields: ['$view', 'ifHighSpeed'],
      criticalSeverities: ['critical', 'page'],
      naming: 'module/port/lane',
      rows: 2,
      portsPerGroup: 0,
      hidden: ['Vlan*'],
      showManagement: false,
      devices: ['$device'],
      portSize: 24,
      label: 'vlan',
      labelTemplate: '{number} {vlan}',
      showSummary: false,
      showLegend: false,
      highlightVariable: '$interface',
      tooltip: false,
      cardColumns: ['ifAlias'],
      expectedUp: 'description',
    };
    expect(read(options)).toEqual(options);
    expect(read(DEFAULT_OPTIONS)).toEqual(DEFAULT_OPTIONS);
  });

  it('keeps what the user emptied', () => {
    const emptied = { upValues: [], hidden: [], labelTemplate: '', highlightVariable: '' };
    expect(read(emptied)).toEqual(emptied);
  });

  it('leaves out the options it does not know, and the values of a wrong type', () => {
    expect(
      read({
        legacy: 'x',
        frames: 'A',
        upValues: 'up',
        columns: ['port'],
        naming: 'port',
        rows: 3,
        portsPerGroup: -1,
        portSize: 'large',
        showLegend: 'yes',
        label: null,
        labelTemplate: 5,
        highlightVariable: {},
        expectedUp: true,
      })
    ).toEqual({});
  });

  it('reads the numbers written as text, and the texts written as numbers', () => {
    expect(read({ rows: '2', portsPerGroup: '8', portSize: '20', upValues: [1, 'up'] })).toEqual({
      rows: 2,
      portsPerGroup: 8,
      portSize: 20,
      upValues: ['1', 'up'],
    });
  });

  it('keeps the valid items of a list, and takes the default when none is', () => {
    expect(read({ hidden: ['Vlan*', null, {}], upValues: [null] })).toEqual({ hidden: ['Vlan*'] });
  });

  it('keeps the valid entries of the frames and of the columns', () => {
    expect(read({ frames: { ports: 'A', alerts: 3 }, columns: { port: 'name', speed: null, colour: 'x' } })).toEqual({
      frames: { ports: 'A' },
      columns: { port: 'name' },
    });
  });

  it('gives its $ to the highlight variable, without which the panel does not follow its changes', () => {
    expect(read({ highlightVariable: ' port ' })).toEqual({ highlightVariable: '$port' });
    expect(read({ highlightVariable: '${port}' })).toEqual({ highlightVariable: '${port}' });
  });

  it.each([null, undefined, 'x', [1]])('reads %j as no option', (options) => {
    expect(read(options)).toEqual({});
  });
});

describe('migrateOptions', () => {
  it('brings the options saved by another version to the current shape', () => {
    const panel = { id: 1, options: { rows: '1', unknown: true }, pluginVersion: '0.0.1' };
    expect(migrateOptions(panel as unknown as PanelModel<Partial<SwitchPortsOptions>>)).toEqual({ rows: 1 });
  });
});
