// Writes the provisioned dashboards from tests/fixtures, so that they never drift from the fixtures of the unit tests.
// Each CSV file becomes a TestData "CSV content" query whose refId is the file name. Run with `npm run dashboards`;
// the CI fails when the committed dashboards differ from what this script writes.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = join(ROOT, 'tests', 'fixtures');
const DASHBOARDS = join(ROOT, 'provisioning', 'dashboards');
const TESTDATA = { type: 'grafana-testdata-datasource', uid: 'trlxrdZVk' };
const PROMETHEUS = { type: 'prometheus', uid: 'prometheus' };
const PANEL_TYPE = 'kentrow-switchports-panel';

/** TestData queries for a fixture: name.csv, or every CSV file of the name/ directory. */
function queries(fixture) {
  const path = join(FIXTURES, fixture);
  const files = statSync(path, { throwIfNoEntry: false })?.isDirectory()
    ? readdirSync(path)
        .filter((f) => f.endsWith('.csv'))
        .sort()
        .map((f) => join(path, f))
    : [`${path}.csv`];
  return files.map((file) => ({
    datasource: TESTDATA,
    refId: file
      .split('/')
      .pop()
      .replace(/\.csv$/, ''),
    scenarioId: 'csv_content',
    csvContent: readFileSync(file, 'utf8'),
  }));
}

/** Instant queries in Time series format, as in the snmp_exporter recipe. */
const instant = (exprs) =>
  exprs.map((expr, i) => ({
    datasource: PROMETHEUS,
    refId: String.fromCharCode(65 + i),
    expr,
    instant: true,
    range: false,
    format: 'time_series',
  }));

function panel(id, title, gridPos, { targets, datasource = TESTDATA, options = {}, transformations = [] }) {
  return {
    id,
    type: PANEL_TYPE,
    title,
    datasource,
    gridPos,
    targets,
    options,
    transformations,
    fieldConfig: { defaults: {}, overrides: [] },
  };
}

function write(file, uid, title, panels, templating = []) {
  const dashboard = {
    uid,
    title,
    tags: ['switch-ports'],
    timezone: 'browser',
    schemaVersion: 41,
    time: { from: 'now-1h', to: 'now' },
    templating: { list: templating },
    panels,
  };
  writeFileSync(join(DASHBOARDS, file), `${JSON.stringify(dashboard, null, 2)}\n`);
}

/** Fixtures of the placement rules, each with the height of its panel. */
const PLACEMENT = [
  ['Stack', 'stack', 11],
  ['Chassis', 'chassis', 20],
  ['Broken out ports', 'breakout', 17],
  ['Numbered from 0', 'zero-based', 6],
  ['Shared cages', 'shared-cages', 6],
  ['Numbers that start again', 'restarted-numbers', 13],
  ['Noise', 'noise', 8],
  ['Aggregates named as ports', 'fastpath', 9],
  ['UnPoller', 'unpoller', 9],
];

let y = 14;
write('dashboard.json', 'switch-ports-e2e', 'Switch ports e2e', [
  panel(1, 'Quick start', { x: 0, y: 0, w: 24, h: 8 }, { targets: queries('quick-start') }),
  panel(
    2,
    'No data',
    { x: 0, y: 8, w: 24, h: 6 },
    { targets: [{ datasource: TESTDATA, refId: 'A', scenarioId: 'no_data_points' }] }
  ),
  ...PLACEMENT.map(([title, fixture, h], i) => {
    const gridPos = { x: 0, y, w: 24, h };
    y += h;
    return panel(3 + i, title, gridPos, { targets: queries(fixture) });
  }),
]);

write(
  'live.json',
  'switch-ports-live',
  'Switch ports live (Prometheus)',
  [
    panel(
      1,
      '$device',
      { x: 0, y: 0, w: 24, h: 12 },
      {
        datasource: PROMETHEUS,
        targets: instant([
          'ifOperStatus{instance=~"$device"}',
          'ifAdminStatus{instance=~"$device"}',
          'ifHighSpeed{instance=~"$device"}',
          'ifConnectorPresent{instance=~"$device"}',
        ]),
      }
    ),
  ],
  [
    {
      type: 'query',
      name: 'device',
      label: 'Device',
      datasource: PROMETHEUS,
      query: { query: 'label_values(ifOperStatus, instance)', refId: 'device' },
      refresh: 1,
      sort: 1,
      current: { text: 'sw-access-01', value: 'sw-access-01' },
      options: [],
    },
  ]
);

// The switches of lab/, from tables until the panel reads the labelled series. Only the labels that the three queries
// share are kept, else their rows are not merged.
const interfaces = (metric, ...labels) =>
  `max by (${['instance', 'ifName', 'ifDescr', ...labels].join(', ')}) (${metric}{job="snmp-lab"})`;
write('lab.json', 'switch-ports-lab', 'Switch ports lab', [
  panel(
    1,
    'Lab',
    { x: 0, y: 0, w: 24, h: 12 },
    {
      datasource: PROMETHEUS,
      targets: instant([
        interfaces('ifOperStatus'),
        interfaces('ifHighSpeed'),
        interfaces('ifType_info', 'ifType'),
      ]).map((target) => ({ ...target, format: 'table' })),
      transformations: [
        { id: 'merge', options: {} },
        { id: 'organize', options: { renameByName: { 'Value #A': 'ifOperStatus', 'Value #B': 'ifHighSpeed' } } },
      ],
    }
  ),
]);
