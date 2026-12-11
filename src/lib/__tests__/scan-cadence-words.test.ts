import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RELEASES } from '@/lib/version';

const ROOT = process.cwd();
const workflow = readFileSync(join(ROOT, '.github/workflows/hourly-stock-scanner.yml'), 'utf8');
const crons = [...workflow.matchAll(/^\s*-\s*cron:\s*'([^']+)'/gm)].map((m) => m[1]);

describe('the words for how often Lyra scans match the workflow (row 362)', () => {
  it('the scanner workflow still runs twice an hour', () => {
    expect(crons).toHaveLength(2);
    for (const cron of crons) expect(cron).toMatch(/^\d+ \* \* \* \*$/);
  });

  it('the README does not call the scheduler hourly', () => {
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
    expect(readme).toContain('- **Scheduler:** GitHub Actions (twice an hour, about every 30 minutes)');
    expect(readme).not.toContain('GitHub Actions (hourly)');
  });

  it('no whats-new entry calls the scan hourly', () => {
    const offenders = RELEASES.flatMap((r) => r.highlights.filter((h) => /hourly[- ]scan/i.test(h)).map(() => r.version));
    expect(offenders).toEqual([]);
  });
});
