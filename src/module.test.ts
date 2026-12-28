import { standardEditorsRegistry } from '@grafana/data';
import { migrateOptions } from './migrations';
import { columnNames, plugin } from './module';
import { csvToFrame } from './testing/fixtures';
import { series } from './testing/series';
import { DEFAULT_OPTIONS, SwitchPortsOptions } from './types';

// Grafana fills the registry of the option editors at run time.
standardEditorsRegistry.setInit(() =>
  ['boolean', 'number', 'strings', 'text', 'select', 'multi-select', 'radio'].map((id) => ({
    id,
    name: id,
    editor: () => null,
  }))
);

describe('module', () => {
  it('registers the default of every option', () => {
    // The tables and the columns are found by their names: they have no default.
    const { frames, columns, ...defaults } = DEFAULT_OPTIONS;
    expect([frames, columns]).toEqual([{}, {}]);
    expect(plugin.defaults).toEqual(defaults);
  });

  it('brings the options of another version to the current shape', () => {
    expect(plugin.onPanelMigration).toBe(migrateOptions);
  });

  it('offers the columns even when the other options have a wrong shape', () => {
    const options = { hidden: null, columns: null } as unknown as Partial<SwitchPortsOptions>;
    expect(columnNames([csvToFrame('port,state\n1,up\n', 'A')], options)).toEqual(expect.arrayContaining(['state']));
  });

  it('offers the columns of the table, the metrics and the labels', () => {
    const frames = [
      csvToFrame('device,port,state\nsw-01,1,up\n', 'A'),
      series('ifHighSpeed', { instance: 'sw-01', ifName: '1' }, 1000),
    ];
    expect(columnNames(frames)).toEqual(
      expect.arrayContaining(['device', 'port', 'state', 'ifHighSpeed', 'ifName', 'instance'])
    );
    expect(columnNames(frames)).not.toContain('__name__');
  });
});
