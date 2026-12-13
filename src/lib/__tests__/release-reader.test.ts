import { describe, expect, it } from 'vitest';
import { RELEASES } from '@/lib/version';
import { isInternalLine, readerRelease, readerReleases } from '@/lib/release-reader';

// Row 438: /whats-new is for readers. Builder language stays in CHANGELOG.md.
const FORBIDDEN = [/\brows? \d+/i, /\btrains? \d+/i, /\bCI\b/, /\bPRs?\b/, /#\d{2,}/];

describe('what /whats-new shows a reader (row 438)', () => {
  it('no title or line carries a row number, a train name, CI or a PR number', () => {
    const text = readerReleases(RELEASES).flatMap((r) => [r.title, ...r.highlights]);
    for (const line of text) {
      for (const bad of FORBIDDEN) expect(line, line).not.toMatch(bad);
    }
  });

  it('strips the train name from a title and keeps the plain words', () => {
    const out = readerRelease({ version: '1.0.0', date: '2026-12-11', title: 'Train 43: self-hosted logos, calmer Home', highlights: [] });
    expect(out.title).toBe('Self-hosted logos, calmer Home');
  });

  it('drops builder lines and keeps reader lines', () => {
    const out = readerRelease({
      version: '1.0.0',
      date: '2026-12-11',
      title: 'Plain title',
      highlights: ['A CI check fails any commit that carries merge-conflict markers (row 611).', 'The radar shows the price beside the name on a phone.'],
    });
    expect(out.highlights).toEqual(['The radar shows the price beside the name on a phone.']);
  });

  it('a title that is only builder language reads as a plain fallback', () => {
    expect(readerRelease({ version: '1.0.0', date: '2026-12-11', title: 'Rows 12 and 14 audited in CI', highlights: [] }).title).toBe('Improvements and fixes');
    expect(isInternalLine('A new alert for price moves')).toBe(false);
  });

  it('keeps every release, so the version list is unchanged', () => {
    expect(readerReleases(RELEASES)).toHaveLength(RELEASES.length);
  });
});
