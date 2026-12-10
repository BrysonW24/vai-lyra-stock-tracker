import { describe, expect, it } from 'vitest';
import { readTimeLine, readTimeInZone } from '@/lib/ai/chat-context';

describe('the grounding carries when prices and scores were read (row 549)', () => {
  it('gives the time in the reader\'s zone, never UTC', () => {
    // 13:27Z on 10 Dec is 12:27 am on 11 Dec in Sydney (AEDT, UTC+11).
    const line = readTimeLine('2026-12-10T13:27:00Z', 'Australia/Sydney');
    expect(line).toContain('Fri, 11 Dec, 12:27 am Sydney time');
    expect(line).not.toMatch(/UTC|Z\b|13:27/);
    expect(readTimeInZone('2026-12-10T13:27:00Z', 'America/New_York')).toBe('Thu, 10 Dec, 8:27 am New York time');
  });

  it('says an unknown time is unknown, and tells the model not to guess one', () => {
    for (const bad of [null, undefined, '', 'not-a-date']) {
      const line = readTimeLine(bad as string | null, 'Australia/Sydney');
      expect(line).toContain('is not known');
      expect(line).toContain('Never guess one');
      expect(line).not.toMatch(/finished at/);
    }
  });
});

import { buildGrounding } from '@/lib/ai/chat-context';
import { demoDashboardData } from '@/lib/demo-data';

describe('buildGrounding', () => {
  it('opens with the read time of the scan in the reader\'s zone', () => {
    const data = { ...demoDashboardData, latestRun: { ...demoDashboardData.latestRun, finishedAt: '2026-12-10T13:27:00Z' } };
    const text = buildGrounding(data, new Date('2026-12-10T13:31:00Z'), undefined, { timeZone: 'Australia/Sydney' });
    expect(text.split('\n')[0]).toContain('12:27 am Sydney time');
  });
  it('says unknown when the run carries no time', () => {
    const data = { ...demoDashboardData, latestRun: { ...demoDashboardData.latestRun, finishedAt: '' } };
    expect(buildGrounding(data, new Date(), undefined).split('\n')[0]).toContain('is not known');
  });
});
