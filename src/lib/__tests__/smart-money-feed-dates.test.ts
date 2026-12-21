import { describe, expect, it } from 'vitest';
import { stampFromFeed, type FinnhubNews } from '@/lib/smart-money-live';
import type { SmartMoneyItem } from '@/lib/smart-money';

const item = (over: Partial<SmartMoneyItem>): SmartMoneyItem => ({
  ticker: 'QBTS', company: 'D-Wave Quantum', backer: 'government', backerName: 'DARPA', catalyst: 'Awarded a DARPA contract', date: '2024-01-01T00:00:00.000Z', source: 'Newsflow', ...over,
});
const news = (headline: string, datetime: number, source = 'Reuters', url = 'https://example.com/a'): FinnhubNews => ({ headline, summary: '', datetime, url, source });

describe('smart money dates come from the feed, not the model', () => {
  it('takes the date, outlet and link from the headline that names the company', () => {
    const feed = [news('Unrelated market wrap', 1_765_000_000), news('D-Wave Quantum wins DARPA contract', 1_765_400_000, 'Reuters', 'https://example.com/dwave')];
    const [out] = stampFromFeed([item({})], feed);
    expect(out.date).toBe(new Date(1_765_400_000 * 1000).toISOString());
    expect(out.source).toBe('Reuters');
    expect(out.url).toBe('https://example.com/dwave');
    expect(out.headline).toBe('D-Wave Quantum wins DARPA contract');
  });

  it('ignores a date the model wrote', () => {
    const [out] = stampFromFeed([item({ date: '2031-05-05T00:00:00.000Z' })], [news('QBTS jumps on DARPA award', 1_765_400_000)]);
    expect(out.date).not.toContain('2031');
  });

  it('drops an event no headline names, and a headline with no time', () => {
    expect(stampFromFeed([item({})], [news('Oil falls', 1_765_400_000)])).toEqual([]);
    expect(stampFromFeed([item({})], [news('D-Wave Quantum wins DARPA contract', 0)])).toEqual([]);
  });
});
