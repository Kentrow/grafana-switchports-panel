import { standardEditorsRegistry } from '@grafana/data';
import { plugin } from './module';
import { DEFAULT_OPTIONS } from './types';

// Grafana fills the registry of the option editors at run time.
standardEditorsRegistry.setInit(() =>
  ['boolean', 'number', 'strings', 'select', 'radio'].map((id) => ({ id, name: id, editor: () => null }))
);

describe('module', () => {
  it('registers the default of every option', () => {
    expect(plugin.defaults).toEqual(DEFAULT_OPTIONS);
  });
});
