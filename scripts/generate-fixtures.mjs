// Writes the generated fixtures of tests/fixtures: large.csv, 24 switches of 48 copper ports and 4 cages, for the
// performance budgets of the specification (section 8). Deterministic: the CI fails when the committed file differs
// from what this script writes. Run with `npm run fixtures`.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Small seeded random generator (mulberry32): the same numbers on every run. */
function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const next = random(42);
const rows = ['device,port,status,admin_status,speed,vlan,value'];
for (let s = 1; s <= 24; s++) {
  const device = `sw-${String(s).padStart(2, '0')}`;
  const ports = [
    ...Array.from({ length: 48 }, (_, i) => ({ name: `Gi1/0/${i + 1}`, speed: 1000 })),
    ...Array.from({ length: 4 }, (_, i) => ({ name: `Te1/1/${i + 1}`, speed: 10000 })),
  ];
  for (const { name, speed } of ports) {
    const draw = next();
    const load = Math.round(next() * 100);
    const vlan = 10 * (1 + Math.floor(next() * 4));
    const state = draw < 0.65 ? 'up,up' : draw < 0.92 ? 'down,up' : 'down,down';
    rows.push(`${device},${name},${state},${draw < 0.65 ? speed : ''},${vlan},${draw < 0.65 ? load : ''}`);
  }
}
writeFileSync(join(ROOT, 'tests', 'fixtures', 'large.csv'), `${rows.join('\n')}\n`);
