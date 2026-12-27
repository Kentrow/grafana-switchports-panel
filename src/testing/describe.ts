import { Block, DeviceLayout, Issue, Slot } from '../types';

function cell(slot: Slot): string {
  switch (slot.kind) {
    case 'empty':
      return '.';
    case 'lanes':
      return `${slot.number}:${slot.lanes.map((l) => (l ? '#' : '-')).join('')}`;
    case 'port':
      return `${slot.number}${slot.shared.length ? `+${slot.shared.length}` : ''}`;
  }
}

/** Rows of a block as text, one cell per column. */
function blockRows(block: Block): string[] {
  const cells = Array.from({ length: block.rows }, () => Array<string>(block.columns).fill(''));
  block.slots.forEach((s) => (cells[s.row][s.column] = cell(s)));
  const width = Math.max(...cells.flat().map((c) => c.length));
  return cells.map((row) => row.map((c) => c.padStart(width)).join(' '));
}

const names = (ports: Array<{ name: string }>) => ports.map((p) => p.name).join(', ');

/**
 * The front panels as text, for snapshots that a human can review: numbers where the ports are, a dot for a missing
 * number, 1+2 for a port that shares its place with two other interfaces, 49:##-- for a port broken out into lanes.
 */
export function describeLayout({ devices, issues }: { devices: DeviceLayout[]; issues: Issue[] }): string {
  const lines: string[] = [];
  for (const { device, management, bands, unplaced } of devices) {
    lines.push(device || '(no device)');
    if (management.length) {
      lines.push(`  management: ${names(management)}`);
    }
    for (const { member, module, blocks } of bands) {
      lines.push(
        `  band${member === undefined ? '' : ` member ${member}`}${module === undefined ? '' : ` module ${module}`}:` +
          ` ${blocks.map((b) => b.media).join(', ')}`
      );
      const rows = blocks.map(blockRows);
      for (let r = 0; r < Math.max(...rows.map((b) => b.length)); r++) {
        lines.push(`    ${rows.map((b) => b[r] ?? ' '.repeat(b[0].length)).join(' | ')}`.trimEnd());
      }
    }
    if (unplaced.length) {
      lines.push(`  unplaced: ${names(unplaced)}`);
    }
  }
  issues.forEach((i) => lines.push(`${i.level}: [${i.kind}] ${i.message}`));
  return lines.join('\n');
}
