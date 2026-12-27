import { dashboardVariables } from '../testing/panel';
import { resolveList, variableValues } from './variables';

describe('resolveList', () => {
  it('splits the variables with several values, keeps their commas and drops the empty entries', () => {
    const replace = dashboardVariables({ device: ['Paris, sw-01', ' sw-02'] });
    expect(resolveList(['$device', ' ', 'core'], replace)).toEqual(['Paris, sw-01', 'sw-02', 'core']);
  });
});

describe('variableValues', () => {
  const replace = dashboardVariables({ port: ['Gi1/0/1', 'Gi1/0/2'], empty: [] });

  it('reads the values of a variable, written with or without $', () => {
    const both = ['Gi1/0/1', 'Gi1/0/2'];
    expect(['port', '$port', '${port}', ' $port '].map((name) => variableValues(name, replace))).toEqual(
      Array(4).fill(both)
    );
  });

  it('are none when the dashboard has no such variable, or it is empty', () => {
    expect(['nothing', '$empty', ''].map((name) => variableValues(name, replace))).toEqual([[], [], []]);
  });
});
