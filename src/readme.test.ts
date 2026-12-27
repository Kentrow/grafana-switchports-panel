import { readFileSync } from 'fs';
import { join } from 'path';

// The quick start of the README must keep working: its CSV is the quick-start fixture.
describe('README', () => {
  const readme = readFileSync(join(__dirname, 'README.md'), 'utf8');

  it('has the quick-start fixture as quick start', () => {
    const csv = readme
      .match(/```csv\n([\s\S]*?)```/)![1]
      .split('\n')
      .map((line) => line.trim())
      .join('\n')
      .trim();
    expect(csv).toBe(readFileSync(join(__dirname, '..', 'tests', 'fixtures', 'quick-start.csv'), 'utf8').trim());
  });
});
