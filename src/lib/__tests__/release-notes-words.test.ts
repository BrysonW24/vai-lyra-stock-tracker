import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readerRelease } from '@/lib/release-reader';

// Waiting release notes become What's New entries only after merge, so the wording rules that
// release-reader.test.ts and scan-cadence-words.test.ts hold RELEASES to are held here first.
const FORBIDDEN = [/\brows? \d+/i, /\btrains? \d+/i, /\bCI\b/, /\bPRs?\b/, /#\d{2,}/, /hourly[- ]scan/i];

function problems(note: { title: string; highlights: string[] }): string[] {
  const shown = readerRelease({ version: '0.0.0', date: '2000-01-01', ...note });
  return [shown.title, ...shown.highlights].filter((line) => FORBIDDEN.some((bad) => bad.test(line)));
}

const dir = join(process.cwd(), 'release-notes');
const waiting = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [];

describe('release notes waiting to be stamped', () => {
  it('a note that calls the scan hourly is caught before it merges', () => {
    expect(problems({ title: 'Faster', highlights: ['The hourly scan is quicker.'] })).toHaveLength(1);
    expect(problems({ title: 'Faster', highlights: ['The scan is quicker.'] })).toEqual([]);
  });

  it('every waiting note reads as What’s New may', () => {
    for (const file of waiting) {
      expect(problems(JSON.parse(readFileSync(join(dir, file), 'utf8'))), file).toEqual([]);
    }
  });
});
