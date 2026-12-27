// Writes the provisioned dashboards from tests/fixtures, so that they never drift from the fixtures of the unit tests.
// Each CSV file becomes a TestData "CSV content" query whose refId is the file name, each JSON file raw frames. Run with `npm run dashboards`;
// the CI fails when the committed dashboards differ from what this script writes.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURES = join(ROOT, 'tests', 'fixtures');
const DASHBOARDS = join(ROOT, 'provisioning', 'dashboards');
const TESTDATA = { type: 'grafana-testdata-datasource', uid: 'trlxrdZVk' };
const PROMETHEUS = { type: 'prometheus', uid: 'prometheus' };
const PANEL_TYPE = 'kentrow-switchports-panel';

/** TestData queries for a fixture: the CSV content of name.csv, or the frames of name.json, a query per refId. */
function queries(fixture) {
  const path = join(FIXTURES, fixture);
  if (!existsSync(`${path}.json`)) {
    const csvContent = readFileSync(`${path}.csv`, 'utf8');
    return [{ datasource: TESTDATA, refId: fixture, scenarioId: 'csv_content', csvContent }];
  }
  const { frames } = JSON.parse(readFileSync(`${path}.json`, 'utf8'));
  return [...new Set(frames.map((f) => f.schema.refId))].map((refId) => ({
    datasource: TESTDATA,
    refId,
    scenarioId: 'raw_frame',
    rawFrameContent: JSON.stringify(frames.filter((f) => f.schema.refId === refId)),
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

function panel(
  id,
  title,
  gridPos,
  { targets, datasource = TESTDATA, options = {}, transformations = [], fieldConfig = {} }
) {
  return {
    id,
    type: PANEL_TYPE,
    title,
    datasource,
    gridPos,
    targets,
    options,
    transformations,
    fieldConfig: { defaults: {}, overrides: [], ...fieldConfig },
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

/** node_exporter: the interface is in the label device, and the states are labels of node_network_info. */
const NODE_EXPORTER = {
  seriesPortLabels: ['device'],
  columns: { status: 'operstate', admin_status: 'adminstate', description: 'ifalias' },
};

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

/** Fixtures of the states and of the labelled series. */
const DATA = [
  ['States', 'states', 6, { expectedUp: 'expected' }],
  ['Prometheus series', 'captures/lab-prometheus-auto', 6],
  ['Inventory and series', 'inventory', 6],
  ['node_exporter', 'node-exporter', 6, NODE_EXPORTER],
];

/** A panel per fixture, one below the other. */
const column = (rules, firstId, firstY) => {
  let y = firstY;
  return rules.map(([title, fixture, h, options], i) => {
    const gridPos = { x: 0, y, w: 24, h };
    y += h;
    return panel(firstId + i, title, gridPos, { targets: queries(fixture), options });
  });
};

write('dashboard.json', 'switch-ports-e2e', 'Switch ports e2e', [
  panel(1, 'Quick start', { x: 0, y: 0, w: 24, h: 8 }, { targets: queries('quick-start') }),
  panel(
    2,
    'No data',
    { x: 0, y: 8, w: 24, h: 6 },
    { targets: [{ datasource: TESTDATA, refId: 'A', scenarioId: 'no_data_points' }] }
  ),
  ...column(PLACEMENT, 3, 14),
]);

write('data.json', 'switch-ports-data', 'Switch ports data', column(DATA, 1, 0));

/** Settings of the column `name`, whatever the view. */
const override = (name, properties) => ({
  matcher: { id: 'byName', options: name },
  properties: Object.entries(properties).map(([id, value]) => ({ id, value })),
});
const mapping = (texts) => [
  {
    type: 'value',
    options: Object.fromEntries(Object.entries(texts).map(([k, [text, color]], index) => [k, { text, color, index }])),
  },
];
const link = (title, query) => ({ title, url: `/d/switch-ports-data?${query}` });
const PORT_LINK = link('Port details', 'var-device=${__data.fields.device}&var-port=${__data.fields.port}');

/** One threshold per step, the first one without value. */
const thresholds = (...steps) => ({
  mode: 'absolute',
  steps: steps.map(([color, value = null]) => ({ color, value })),
});
const LOAD = {
  unit: 'percentunit',
  thresholds: thresholds(['green'], ['orange', 0.5], ['red', 0.8]),
};

const views = ['load', 'speed', 'vlan', 'poe_status'];
write(
  'views.json',
  'switch-ports-views',
  'Switch ports views',
  [
    panel(
      1,
      'Views',
      { x: 0, y: 0, w: 24, h: 7 },
      {
        targets: queries('views'),
        options: { valueFields: ['$view'] },
        fieldConfig: {
          defaults: { links: [PORT_LINK] },
          overrides: [
            override('load', LOAD),
            override('speed', {
              unit: 'Mbits',
              mappings: mapping({
                100: ['100 Mbit/s', 'orange'],
                1000: ['1 Gbit/s', 'green'],
                10000: ['10 Gbit/s', 'blue'],
              }),
            }),
            override('poe_status', {
              mappings: mapping({
                1: ['Disabled', 'text'],
                2: ['Searching', 'blue'],
                3: ['Delivering power', 'green'],
                4: ['Fault', 'red'],
              }),
            }),
          ],
        },
      }
    ),
    panel(
      2,
      'Alerts',
      { x: 0, y: 7, w: 24, h: 7 },
      {
        targets: queries('alerts'),
        fieldConfig: { defaults: { links: [PORT_LINK, link('Switch', 'var-device=${__data.fields.device}')] } },
      }
    ),
  ],
  [
    {
      type: 'custom',
      name: 'view',
      label: 'View',
      query: views.join(','),
      current: { text: views[0], value: views[0] },
      options: views.map((value, i) => ({ text: value, value, selected: i === 0 })),
    },
  ]
);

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
          'ALERTS{instance=~"$device", alertstate="firing"}',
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

write('lab.json', 'switch-ports-lab', 'Switch ports lab', [
  panel(
    1,
    'Lab',
    { x: 0, y: 0, w: 24, h: 12 },
    {
      datasource: PROMETHEUS,
      targets: instant([
        ...['ifOperStatus', 'ifAdminStatus', 'ifHighSpeed', 'ifType_info'].map((m) => `${m}{job="snmp-lab"}`),
        'ALERTS{job="snmp-lab", alertstate="firing"}',
      ]),
    }
  ),
]);
