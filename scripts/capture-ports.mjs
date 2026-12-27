// Captures the interfaces of a real device as an anonymised fixture, tests/fixtures/captures/<name>.csv, from the
// if_mib metrics of a Prometheus or from the output of snmpbulkwalk. Interface names, ifDescr, states, speeds and types
// are kept as they are; the device name and the descriptions are replaced.
//
//   npm run capture -- --prometheus http://localhost:9090 --instance sw-core-01 --as cisco-c9300-stack
//   npm run capture -- --snmpwalk captures/walk.txt --as aruba-cx-6300
//
// or, with --grafana, the labelled series as the panel receives them, <name>.json, from the Prometheus data source whose
// uid is prometheus, or --datasource UID:
//
//   npm run capture -- --grafana http://localhost:3000 --instance leaf --as lab-prometheus-auto
//
// The walk is made with: snmpbulkwalk -v2c -c COMMUNITY -OQs HOST IF-MIB::ifTable > captures/walk.txt
//                        snmpbulkwalk -v2c -c COMMUNITY -OQs HOST IF-MIB::ifXTable >> captures/walk.txt
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = join(ROOT, 'tests', 'fixtures', 'captures');

/** Column of the fixture for each IF-MIB object. */
const COLUMNS = {
  ifName: 'port',
  ifOperStatus: 'status',
  ifAdminStatus: 'admin_status',
  ifHighSpeed: 'speed',
  ifConnectorPresent: 'connector',
  ifType: 'type',
  ifDescr: 'ifDescr',
  ifAlias: 'description',
};

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Interfaces by ifIndex, from the instant value of the if_mib metrics. */
async function fromPrometheus(url, instance) {
  const interfaces = new Map();
  for (const metric of ['ifOperStatus', 'ifAdminStatus', 'ifHighSpeed', 'ifConnectorPresent', 'ifType_info']) {
    const query = `${metric}{instance=${JSON.stringify(instance)}}`;
    const response = await fetch(new URL(`/api/v1/query?query=${encodeURIComponent(query)}`, url));
    if (!response.ok) {
      fail(`${query}: HTTP ${response.status}`);
    }
    for (const { metric: labels, value } of (await response.json()).data.result) {
      const entry = interfaces.get(labels.ifIndex) ?? {
        ifName: labels.ifName ?? labels.ifDescr,
        ifDescr: labels.ifDescr,
        ifAlias: labels.ifAlias,
      };
      if (metric === 'ifType_info') {
        entry.ifType = labels.ifType;
      } else {
        entry[metric] = value[1];
      }
      interfaces.set(labels.ifIndex, entry);
    }
  }
  return interfaces;
}

/** Interfaces by ifIndex, from lines such as "ifName.10101 = Gi1/0/1". */
function fromWalk(file) {
  const interfaces = new Map();
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^(?:IF-MIB::)?(\w+)\.(\d+) = ?(.*)$/);
    if (match && match[1] in COLUMNS) {
      const [, object, index, value] = match;
      interfaces.set(index, { ...interfaces.get(index), [object]: value.trim().replace(/^"(.*)"$/, '$1') });
    }
  }
  // Without an ifName, the interface is known by its ifDescr, as from Prometheus.
  for (const entry of interfaces.values()) {
    entry.ifName ||= entry.ifDescr;
  }
  return interfaces;
}

// The same description gives the same replacement, so that the ports that share one still do.
const descriptions = new Map();
function anonymise(alias) {
  const replacement = descriptions.get(alias) ?? `Description ${descriptions.size + 1}`;
  descriptions.set(alias, replacement);
  return replacement;
}

/** Labels that are kept, the names replaced: the others can tell where the switch is. */
function anonymisedLabels({ __name__, ifIndex, ifName, ifDescr, ifAlias, ifType }, device) {
  const alias = ifAlias && anonymise(ifAlias);
  // SR Linux repeats the name in ifDescr, then the description.
  const descr = ifName && ifDescr?.startsWith(ifName) ? (alias ? `${ifName}, "${alias}"` : ifName) : ifDescr;
  const text = alias ? descr?.replaceAll(ifAlias, alias) : descr;
  const labels = { __name__, ifAlias: alias, ifDescr: text, ifIndex, ifName, ifType, instance: device, job: 'snmp' };
  return Object.fromEntries(Object.entries(labels).filter(([, value]) => value));
}

/** Frames of the instant queries of the recipe, one per series, as Grafana gives them to the panel. */
async function framesFromGrafana(url, uid, instance, device) {
  const metrics = ['ifOperStatus', 'ifAdminStatus', 'ifHighSpeed', 'ifType_info'];
  const queries = metrics.map((metric, i) => ({
    datasource: { type: 'prometheus', uid },
    refId: String.fromCharCode(65 + i),
    expr: `${metric}{instance=${JSON.stringify(instance)}}`,
    instant: true,
    range: false,
    format: 'time_series',
  }));
  const response = await fetch(new URL('/api/ds/query', url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: 'now-5m', to: 'now', queries }),
  });
  if (!response.ok) {
    fail(`${url}: HTTP ${response.status}`);
  }
  const { results } = await response.json();
  return queries.flatMap(({ refId }) =>
    results[refId].frames.map(({ schema, data }) => {
      const fields = schema.fields.map(({ name, type, labels, config }) => {
        if (!labels) {
          return { name, type, config };
        }
        const { __name__, ...others } = anonymisedLabels(labels, device);
        const text = Object.entries(others).map(([label, value]) => `${label}=${JSON.stringify(value)}`);
        const displayNameFromDS = `${__name__}{${text.join(', ')}}`;
        return { name, type, labels: { __name__, ...others }, config: { ...config, displayNameFromDS } };
      });
      return { schema: { refId, meta: { type: schema.meta.type }, fields }, data };
    })
  );
}

const cell = (value = '') => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

const { values: args } = parseArgs({
  options: {
    prometheus: { type: 'string' },
    instance: { type: 'string' },
    snmpwalk: { type: 'string' },
    grafana: { type: 'string' },
    datasource: { type: 'string', default: 'prometheus' },
    as: { type: 'string' },
  },
});
const source = args.snmpwalk || ((args.prometheus || args.grafana) && args.instance);
if (!args.as || !/^[\w-]+$/.test(args.as) || !source) {
  fail(
    'Usage: npm run capture -- (--prometheus URL --instance NAME | --grafana URL --instance NAME | --snmpwalk FILE) --as MODEL-NAME'
  );
}

if (args.grafana) {
  const frames = await framesFromGrafana(args.grafana, args.datasource, args.instance, args.as);
  if (frames.length === 0) {
    fail('No series for this instance.');
  }
  mkdirSync(OUTPUT, { recursive: true });
  const file = join(OUTPUT, `${args.as}.json`);
  // One series per line, to read and compare them.
  writeFileSync(file, `{"frames":[\n${frames.map((f) => JSON.stringify(f)).join(',\n')}\n]}\n`);
  console.log(`${frames.length} series written to ${file}. Read it before committing.`);
  process.exit(0);
}

const interfaces = args.snmpwalk ? fromWalk(args.snmpwalk) : await fromPrometheus(args.prometheus, args.instance);
const named = [...interfaces.entries()].filter(([, i]) => i.ifName).sort(([a], [b]) => Number(a) - Number(b));
if (named.length === 0) {
  fail('No interface with a name in this source.');
}

const rows = named.map(([, i]) => {
  // ifDescr is kept only when it tells more than the name. SR Linux repeats the name, then the description.
  if (i.ifDescr?.startsWith(i.ifName)) {
    i.ifDescr = '';
  }
  if (i.ifAlias) {
    const replacement = anonymise(i.ifAlias);
    i.ifDescr = i.ifDescr?.replaceAll(i.ifAlias, replacement);
    i.ifAlias = replacement;
  }
  return [args.as, ...Object.keys(COLUMNS).map((object) => cell(i[object]))].join(',');
});
mkdirSync(OUTPUT, { recursive: true });
const file = join(OUTPUT, `${args.as}.csv`);
writeFileSync(file, `device,${Object.values(COLUMNS).join(',')}\n${rows.join('\n')}\n`);
const unnamed = interfaces.size - named.length;
if (unnamed > 0) {
  console.warn(`${unnamed} interfaces without ifName nor ifDescr are left out.`);
}
console.log(
  `${rows.length} interfaces written to ${file}. Read it before committing: names can tell more than expected.`
);
