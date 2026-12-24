// @vitest-environment jsdom
/**
 * Row 634: insider Form 4 trades reach the ticker page for any US name, read from SEC EDGAR, not only
 * for names inside the emerging-winners scorecard. A non-US name says SEC holds nothing for it.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void store.set(key, structuredClone(value)),
}));
import { form4InWindow, keptForm4Read, parseForm4Trades, readForm4FromSec } from '@/lib/sec/form4';
import { InsiderFilingsPanel } from '@/components/tickers/InsiderFilingsPanel';

afterEach(cleanup);
beforeEach(() => store.clear());

const tx = (code: string, shares: string, price: string, ad: string, day = '2026-12-01') => `
  <nonDerivativeTransaction>
    <securityTitle><value>Common Stock</value></securityTitle>
    <transactionDate><value>${day}</value></transactionDate>
    <transactionCoding><transactionFormType>4</transactionFormType><transactionCode>${code}</transactionCode></transactionCoding>
    <transactionAmounts>
      <transactionShares><value>${shares}</value></transactionShares>
      <transactionPricePerShare><value>${price}</value></transactionPricePerShare>
      <transactionAcquiredDisposedCode><value>${ad}</value></transactionAcquiredDisposedCode>
    </transactionAmounts>
  </nonDerivativeTransaction>`;

const FORM4 = `<?xml version="1.0"?><ownershipDocument><nonDerivativeTable>
  ${tx('S', '1,000', '120.50', 'D')}
  ${tx('P', '200', '118', 'A', '2026-12-02')}
  ${tx('M', '5000', '10', 'A')}
  ${tx('F', '300', '120', 'D')}
  ${tx('S', '', '120', 'D')}
</nonDerivativeTable></ownershipDocument>`;

const NOW = Date.parse('2026-12-13T00:00:00Z');

describe('reading one Form 4', () => {
  it('keeps open-market purchases and sales only, with shares, price and value', () => {
    expect(parseForm4Trades(FORM4)).toEqual([
      { date: '2026-12-01', side: 'sell', shares: 1000, price_usd: 120.5, value_usd: 120500 },
      { date: '2026-12-02', side: 'buy', shares: 200, price_usd: 118, value_usd: 23600 },
    ]);
  });

  it('picks Form 4 filings from the last 90 days, newest first', () => {
    const recent = {
      form: ['4', '10-Q', '4', '4'],
      filingDate: ['2026-12-05', '2026-11-01', '2026-12-10', '2026-08-01'],
      accessionNumber: ['0001-26-000001', '0001-26-000002', '0001-26-000003', '0001-26-000004'],
      primaryDocument: ['xslF345X05/a.xml', 'q.htm', 'xslF345X05/b.xml', 'c.xml'],
    };
    expect(form4InWindow({ filings: { recent } }, NOW).map((f) => f.filed)).toEqual(['2026-12-10', '2026-12-05']);
  });
});

function secFetch(calls: string[]): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('company_tickers.json')) return Response.json({ 0: { cik_str: 1045810, ticker: 'NVDZ' } });
    if (url.includes('/submissions/')) {
      return Response.json({ cik: '0001045810', tickers: ['NVDZ'], filings: { recent: { form: ['4'], filingDate: ['2026-12-05'], accessionNumber: ['0001045810-26-000123'], primaryDocument: ['xslF345X05/wk-form4.xml'] } } });
    }
    if (url.includes('/Archives/')) return new Response(FORM4, { status: 200 });
    return new Response('', { status: 404 });
  }) as typeof fetch;
}

describe('reading SEC EDGAR for a ticker page', () => {
  it('reads the filing index and the raw Form 4, and links each filing to its SEC document', async () => {
    const calls: string[] = [];
    const read = await readForm4FromSec('nvdz', { nowMs: NOW, fetchImpl: secFetch(calls), spacingMs: 0 });
    expect(read.status).toBe('available');
    if (read.status !== 'available') return;
    expect(read.filings).toHaveLength(1);
    expect(read.filings[0]!.url).toBe('https://www.sec.gov/Archives/edgar/data/1045810/000104581026000123/wk-form4.xml');
    expect(read.filings[0]!.transactions).toHaveLength(2);
    expect(read.notRead).toBe(0);
    expect(calls.some((url) => url.includes('CIK0001045810.json'))).toBe(true);
  });

  it('never asks SEC about an ASX, Tokyo or London listing', async () => {
    const calls: string[] = [];
    for (const symbol of ['BHP.AX', '7203.T', 'SHEL.L', 'SHOP.TO', 'BMW.DE']) {
      expect((await readForm4FromSec(symbol, { fetchImpl: secFetch(calls), spacingMs: 0 })).status).toBe('not-us');
    }
    expect(calls).toEqual([]);
  });

  it('gives back the last good read it kept without asking SEC, and nothing before one was kept', async () => {
    const asked = vi.fn();
    vi.stubGlobal('fetch', asked);
    expect(await keptForm4Read('NVDZ')).toBeNull();
    const read = await readForm4FromSec('nvdz', { nowMs: NOW, fetchImpl: secFetch([]), spacingMs: 0 });
    expect(await keptForm4Read('nvdz')).toEqual(read);
    expect(await keptForm4Read('BHP.AX')).toEqual({ status: 'not-us' });
    const refused = (async () => new Response('', { status: 429 })) as unknown as typeof fetch;
    await readForm4FromSec('ZZZQ', { nowMs: NOW, fetchImpl: refused, spacingMs: 0 });
    expect(await keptForm4Read('ZZZQ')).toBeNull();
    expect(asked).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('says unavailable, not "no trades", when SEC refuses', async () => {
    const refused = (async () => new Response('', { status: 429 })) as unknown as typeof fetch;
    expect((await readForm4FromSec('ZZZQ', { nowMs: NOW, fetchImpl: refused, spacingMs: 0 })).status).toBe('unavailable');
  });
});

describe('the insider panel on a ticker page', () => {
  it('shows each trade with a link to its SEC filing and when SEC was read', () => {
    render(
      <InsiderFilingsPanel
        read={{
          status: 'available',
          origin: 'sec',
          predictedAt: '2026-12-13T00:00:00Z',
          notRead: 0,
          filings: [{ filed: '2026-12-05', url: 'https://www.sec.gov/Archives/edgar/data/1/2/f.xml', read_at: '2026-12-13T00:00:00Z', transactions: parseForm4Trades(FORM4) }],
        }}
      />,
    );
    expect(screen.getByText(/Read from SEC EDGAR/)).toBeTruthy();
    expect(screen.getByText(/Sold 1,000 shares/)).toBeTruthy();
    expect(screen.getByText(/Bought 200 shares/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Source: SEC EDGAR Form 4/ }).getAttribute('href')).toBe('https://www.sec.gov/Archives/edgar/data/1/2/f.xml');
  });

  it('says how many filings the scan did not read, and nothing when it read them all or never kept the count', () => {
    const read = { status: 'available', origin: 'scan', predictedAt: '2026-12-13T00:00:00Z', filings: [] } as const;
    const { rerender } = render(<InsiderFilingsPanel read={{ ...read, filings: [], notRead: 3 }} />);
    expect(screen.getByText('3 more Form 4 filings in the window were not read.')).toBeTruthy();
    rerender(<InsiderFilingsPanel read={{ ...read, filings: [], notRead: 0 }} />);
    expect(screen.queryByText(/not read/)).toBeNull();
    rerender(<InsiderFilingsPanel read={{ ...read, filings: [] }} />);
    expect(screen.queryByText(/not read/)).toBeNull();
  });

  it('tells a reader of a non-US name that Form 4 is a US filing', () => {
    render(<InsiderFilingsPanel read={{ status: 'not-us' }} />);
    expect(screen.getByText(/Form 4 is a US filing/)).toBeTruthy();
  });
});
