// Captures the interfaces of a real device as an anonymised fixture, tests/fixtures/captures/<name>.csv, from the
// if_mib metrics of a Prometheus or from the output of snmpbulkwalk. Interface names, ifDescr, states, speeds and types
// are kept as they are; the device name and the descriptions are replaced.
//
//   npm run capture -- --prometheus http://localhost:9090 --instance sw-core-01 --as cisco-c9300-stack
//   npm run capture -- --snmpwalk captures/walk.txt --as aruba-cx-6300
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

const cell = (value = '') => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);

const { values: args } = parseArgs({
  options: {
    prometheus: { type: 'string' },
    instance: { type: 'string' },
    snmpwalk: { type: 'string' },
    as: { type: 'string' },
  },
});
if (!args.as || !/^[\w-]+$/.test(args.as) || !(args.snmpwalk || (args.prometheus && args.instance))) {
  fail('Usage: npm run capture -- (--prometheus URL --instance NAME | --snmpwalk FILE) --as MODEL-NAME');
}

const interfaces = args.snmpwalk ? fromWalk(args.snmpwalk) : await fromPrometheus(args.prometheus, args.instance);
const named = [...interfaces.entries()].filter(([, i]) => i.ifName).sort(([a], [b]) => Number(a) - Number(b));
if (named.length === 0) {
  fail('No interface with a name in this source.');
}

// The same description gives the same replacement, so that the ports that share one still do.
const descriptions = new Map();
const rows = named.map(([, i]) => {
  // ifDescr is kept only when it tells more than the name. SR Linux repeats the name, then the description.
  if (i.ifDescr?.startsWith(i.ifName)) {
    i.ifDescr = '';
  }
  if (i.ifAlias) {
    const replacement = descriptions.get(i.ifAlias) ?? `Description ${descriptions.size + 1}`;
    descriptions.set(i.ifAlias, replacement);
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
