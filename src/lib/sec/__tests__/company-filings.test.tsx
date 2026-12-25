import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { store, kept } = vi.hoisted(() => ({ store: new Map<string, unknown>(), kept: new Map<string, number>() }));
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: unknown, seconds: number) => {
    store.set(key, structuredClone(value));
    kept.set(key, seconds);
  },
}));

import { FilingsCard } from '@/components/smallcaps/SmallCapFilings';
import { readCompanyFilings, type CompanyFilingsRead } from '@/lib/sec/company-filings';

const NOW = Date.parse('2026-12-26T00:00:00Z');
const HOUR = 3_600_000;
const SUBMISSIONS = {
  cik: '0000080420',
  tickers: ['POWL'],
  filings: {
    recent: {
      form: ['424B5', '8-K', '4', 'S-3', '10-K'],
      filingDate: ['2026-12-22', '2026-12-21', '2026-12-20', '2026-12-01', '2026-02-01'],
      accessionNumber: ['0000080420-26-000005', '0000080420-26-000004', '0000080420-26-000003', '0000080420-26-000002', '0000080420-26-000001'],
      primaryDocument: ['sale.htm', 'news.htm', 'f4.xml', 's3.htm', 'year.htm'],
      items: ['', '3.02,9.01', '', '', ''],
    },
  },
};
const LISTED = { 0: { cik_str: 80420, ticker: 'POWL' }, 1: { cik_str: 1, ticker: 'TWO' }, 2: { cik_str: 2, ticker: 'TWO' } };

let asked: string[];
const sec = (answer: () => Response = () => Response.json(SUBMISSIONS)) =>
  (async (input: string | URL | Request) => {
    asked.push(String(input));
    return String(input).endsWith('company_tickers.json') ? Response.json(LISTED) : answer();
  }) as typeof fetch;
const read = (symbol = 'POWL', fetchImpl = sec(), nowMs = NOW) => readCompanyFilings(symbol, { nowMs, fetchImpl, spacingMs: 0 });
const lists = () => asked.filter((url) => url.includes('/submissions/'));

beforeEach(() => {
  store.clear();
  kept.clear();
  asked = [];
});

describe('the filings of the company opened', () => {
  it('lists only the forms Lyra lists, each with its day and its own document', async () => {
    const answer = await read();
    expect(answer.status === 'read' && answer.filings.map((row) => [row.form, row.filed])).toEqual([['8-K', '2026-12-21'], ['S-3', '2026-12-01']]);
    expect(answer.status === 'read' && answer.filings[0]!.url).toBe('https://www.sec.gov/Archives/edgar/data/80420/000008042026000004/news.htm');
  });

  it('asks the SEC about that company alone, once in twelve hours', async () => {
    await Promise.all([read(), read()]);
    await read();
    expect(lists()).toEqual(['https://data.sec.gov/submissions/CIK0000080420.json']);
    expect(kept.get('sec:company-filings:v1:POWL')).toBe(12 * 3600);
  });

  it("uses the answer /filings holds, until it is twelve hours old", async () => {
    const row = { symbol: 'POWL', form: '8-K', filed: '2026-12-21', covers: 'Current report', url: 'https://www.sec.gov/kept', readAt: new Date(NOW).toISOString() };
    store.set('sec:filings:v1', { POWL: { readAt: new Date(NOW).toISOString(), filings: [row] } });
    const held = await read('POWL', sec(), NOW + 11 * HOUR);
    expect(held.status === 'read' && held.filings[0]!.url).toBe('https://www.sec.gov/kept');
    expect(asked).toEqual([]);
    await read('POWL', sec(), NOW + 12 * HOUR);
    expect(lists()).toHaveLength(1);
  });

  it('drops a filing from a held list once it is past 30 days', async () => {
    await read('POWL', sec(), Date.parse('2026-12-30T23:00:00Z'));
    const later = await read('POWL', sec(), Date.parse('2026-12-31T05:00:00Z'));
    expect(later.status === 'read' && later.filings.map((row) => row.form)).toEqual(['8-K']);
  });

  it('says the read failed, never that nothing was filed, and leaves the SEC alone for ten minutes', async () => {
    const failures: (() => Response)[] = [
      () => new Response('', { status: 429 }),
      () => new Response('', { status: 500 }),
      () => new Response('not json'),
      () => Response.json({ cik: 80420, tickers: ['POWL'] }),
      () => { throw new Error('down'); },
    ];
    for (const failure of failures) {
      store.clear();
      asked = [];
      expect(await read('POWL', sec(failure))).toEqual({ status: 'unavailable' });
      expect(await read('POWL', sec(failure))).toEqual({ status: 'unavailable' });
      expect(lists()).toHaveLength(1);
      expect(kept.get('sec:company-filings-failed:v1:POWL')).toBe(600);
    }
  });

  it('never guesses a company', async () => {
    expect(await read('TWO')).toEqual({ status: 'unclear' });
    expect(await read('NONE')).toEqual({ status: 'not-listed' });
    expect(await read('NVX.AX')).toEqual({ status: 'not-listed' });
    expect(await read('POWL', sec(() => Response.json({ ...SUBMISSIONS, cik: 7 })))).toEqual({ status: 'unclear' });
  });
});

describe('the card', () => {
  const words = (answer: CompanyFilingsRead) => renderToStaticMarkup(<FilingsCard read={answer} />);

  it('says what each filing is, when it was filed and where it was read', async () => {
    const html = words(await read());
    expect(html).toContain('Unregistered share sale');
    expect(html).toContain('Filed Mon 21 Dec');
    expect(html).toContain('href="https://www.sec.gov/Archives/edgar/data/80420/000008042026000004/news.htm"');
    expect(html).toContain('Source: SEC EDGAR, read 11am, 26 Dec.');
    expect(html).toContain('424B');
  });

  it('tells an empty list and a failed read apart', () => {
    const none = words({ status: 'read', readAt: new Date(NOW).toISOString(), filings: [] });
    const failed = words({ status: 'unavailable' });
    expect(none).toContain('None of the forms Lyra lists was filed');
    expect(failed).toContain('The SEC did not answer');
    expect(failed).not.toMatch(/None|no filings|no announcements/i);
  });
});
