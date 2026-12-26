/** The deal and funding rows: each says what the form says and no more. The filings are made up. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { filedItems, noneFiled, type KeptFiling } from '@/components/tickers/filed-items';
import { sourcesOf } from '@/components/tickers/what-is-new';
import { filingCovers, keptFilingsOf } from '@/lib/sec/filings-live';

const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@/lib/cache', () => ({ cacheGet: async (key: string) => store.get(key) ?? null, cacheSet: async () => true }));
beforeEach(() => store.clear());

const URL = 'https://www.sec.gov/Archives/edgar/data/1/filing.htm';
/** Worded by the function that words the kept list, so a change to its words fails here. */
const filing = (form: string, items?: string, filed = '2026-12-16'): KeptFiling => ({ form, filed, covers: filingCovers(form, items), url: URL });
const kept = (...filings: KeptFiling[]) => ({ readAt: '2026-12-26T00:00:00Z', filings });
const row = (...from: Parameters<typeof filing>) => { const [item] = filedItems(kept(filing(...from))); return item ? [item.title, item.meta] : null; };

describe('what each filing says', () => {
  it('a finished deal, an agreement, a debt, a private issue and a registration', () => {
    expect(row('8-K', '2.01,9.01')).toEqual(['Completed an acquisition or sale', 'Deal · filed 16 Dec']);
    expect(row('8-K', '1.01')).toEqual(['Signed a major agreement', 'Agreement · filed 16 Dec']);
    expect(row('8-K', '2.03')).toEqual(['Took on a debt or similar obligation', 'Funding · filed 16 Dec']);
    expect(row('8-K', '3.02')).toEqual(['Issued shares or rights to shares privately', 'Funding · filed 16 Dec']);
    for (const form of ['S-1', 'S-3']) expect(row(form)).toEqual(['Filed to register securities for sale', 'Funding · filed 16 Dec']);
  });

  it('one row a filing: a finished deal leads, and an agreement with a debt is the debt', () => {
    expect(row('8-K', '1.01,2.01,2.03,3.02')![0]).toBe('Completed an acquisition or sale');
    expect(row('8-K', '1.01,2.03,9.01')![0]).toBe('Took on a debt or similar obligation');
  });

  it('no row for results, other events, a report, or a form that does not say what it covers', () => {
    for (const [form, items] of [['8-K', '2.02,9.01'], ['8-K', '8.01'], ['8-K', '1.02'], ['8-K'], ['10-Q'], ['6-K']]) expect(row(form!, items)).toBeNull();
  });

  it('opens the filing, has no amount, and is not placed on the price line by guess', () => {
    const [item] = filedItems(kept(filing('8-K', '2.01')));
    expect(item).toMatchObject({ href: URL, day: '2026-12-16', dated: { kind: 'published', day: '2026-12-16' } });
    expect(item).not.toHaveProperty('value');
    expect(sourcesOf([item!])).toEqual(['Filings: SEC']);
  });
});

describe('when there is none', () => {
  it('says so, with how far back and the day it was read', () => {
    expect(noneFiled(kept())).toBe('No deal or funding found in the SEC filings Lyra reads: last 30 days, read 26 Dec.');
    expect(noneFiled(kept(filing('8-K', '2.02')))).not.toBeNull();
  });

  it('never says none when there is one, when nothing was read, or for a company that files abroad', () => {
    expect(noneFiled(kept(filing('S-3')))).toBeNull();
    expect(noneFiled(null)).toBeNull();
    expect(noneFiled(kept(filing('6-K')))).toBeNull();
  });
});

describe('the kept list of one company', () => {
  const NOW = Date.parse('2026-12-26T00:00:00Z');
  const keep = (company: object) => store.set('sec:filings:v1', { NVDA: { readAt: '2026-12-25T00:00:00Z', filings: [], ...company } });

  it('gives the last 30 days, counted from now, for a list that was read', async () => {
    keep({ filings: [filing('8-K', '2.01'), filing('S-3', undefined, '2026-11-26')] });
    expect(await keptFilingsOf('nvda', NOW)).toMatchObject({ readAt: '2026-12-25T00:00:00Z', filings: [{ filed: '2026-12-16' }] });
  });

  it('is null, never empty, when the list was not read, the ticker is unclear, or Lyra does not scan the name', async () => {
    expect(await keptFilingsOf('NVDA', NOW)).toBeNull();
    keep({ unclear: true });
    expect(await keptFilingsOf('NVDA', NOW)).toBeNull();
    keep({});
    expect(await keptFilingsOf('AMD', NOW)).toBeNull();
    expect(await keptFilingsOf('NWR.AX', NOW)).toBeNull();
  });
});
