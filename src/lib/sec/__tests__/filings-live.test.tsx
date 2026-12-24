// @vitest-environment jsdom
/**
 * Row 524: /filings lists what the scanned companies actually filed with SEC, each opening the filing,
 * instead of an example set marked SAMPLE.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();
vi.mock('@/lib/cache', () => ({
  cacheGet: async (key: string) => store.get(key) ?? null,
  cacheSet: async (key: string, value: unknown) => void store.set(key, structuredClone(value)),
}));

import { filingCovers, readSecFilings, recentFilings } from '@/lib/sec/filings-live';
import { SCANNED_NAMES } from '@/lib/sec/names';
import { FilingsView } from '@/components/filings/FilingsView';

afterEach(cleanup);
beforeEach(() => store.clear());

const NOW = Date.parse('2026-12-13T00:00:00Z');

const SUBMISSIONS = {
  cik: '0001045810',
  tickers: ['NVDA'],
  filings: {
    recent: {
      form: ['8-K', '4', '10-Q', '8-K', '10-K'],
      filingDate: ['2026-12-10', '2026-12-09', '2026-11-20', '2026-12-01', '2026-02-01'],
      accessionNumber: ['0001045810-26-000200', '0001045810-26-000199', '0001045810-26-000150', '0001045810-26-000180', '0001045810-26-000010'],
      primaryDocument: ['nvda-20261210.htm', 'xslF345X05/f4.xml', 'nvda-20261026.htm', 'nvda-20261201.htm', 'nvda-10k.htm'],
      items: ['2.02,9.01', '', '', '5.02', ''],
    },
  },
};

describe('what a filing covers', () => {
  it('names 8-K items in words and leaves the exhibit item out', () => {
    expect(filingCovers('8-K', '2.02,9.01')).toBe('Current report: results of operations');
    expect(filingCovers('8-K', '5.02,4.01')).toBe('Current report: director or officer change, item 4.01');
    expect(filingCovers('10-Q', undefined)).toBe('Quarterly report');
  });

  it('keeps 8-K, 10-Q and 10-K filings from the last 30 days, newest first, each linked to its document', () => {
    const rows = recentFilings('NVDA', 1045810, SUBMISSIONS, NOW, '2026-12-13T00:00:00Z');
    expect(rows.map((row) => `${row.form} ${row.filed}`)).toEqual(['8-K 2026-12-10', '8-K 2026-12-01', '10-Q 2026-11-20']);
    expect(rows[0]!.url).toBe('https://www.sec.gov/Archives/edgar/data/1045810/000104581026000200/nvda-20261210.htm');
  });
});

describe('reading the scanned names from SEC', () => {
  it('reads each company index once and lists their filings', async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith('company_tickers.json')) return Response.json({ 0: { cik_str: 1045810, ticker: 'NVDA' } });
      if (url.includes('CIK0001045810')) return Response.json(SUBMISSIONS);
      return new Response('', { status: 404 });
    }) as typeof fetch;
    const board = await readSecFilings({ nowMs: NOW, fetchImpl, spacingMs: 0, budgetMs: 10_000 });
    expect(board.unavailable).toBe(false);
    expect(board.pending).toBe(0);
    expect(board.rows.map((row) => row.symbol)).toEqual(['NVDA', 'NVDA', 'NVDA']);
    expect(calls.filter((url) => url.includes('/submissions/'))).toHaveLength(1);
  });

  it('says SEC could not be read when it refuses, rather than "no filings"', async () => {
    const refused = (async () => new Response('', { status: 429 })) as unknown as typeof fetch;
    const board = await readSecFilings({ nowMs: NOW, fetchImpl: refused, spacingMs: 0 });
    expect(board.unavailable).toBe(true);
    expect(board.rows).toEqual([]);
  });
});

describe('the count between loads', () => {
  const KEY = 'sec:filings:v1';
  const filingOf = (symbol: string, form: string, filed: string, readAt: string) => ({
    symbol, form, filed, covers: form, readAt,
    url: `https://www.sec.gov/Archives/edgar/data/1/0000000001${filed.replaceAll('-', '')}/${symbol.toLowerCase()}.htm`,
  });

  it('counts only filings inside the 30 days at the time of the view, however long ago each company was read', async () => {
    // Read 11 hours before NOW, so still fresh: on 12 Dec at 1pm UTC, 13 Nov was inside the window. It is not now.
    const readAt = '2026-12-12T13:00:00.000Z';
    store.set(KEY, Object.fromEntries(SCANNED_NAMES.map(([symbol]) => [symbol, {
      readAt,
      filings: symbol === 'NVDA' ? [filingOf('NVDA', '8-K', '2026-12-10', readAt), filingOf('NVDA', '10-Q', '2026-11-13', readAt)] : [],
    }])));
    const calls: string[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      calls.push(String(input));
      return new Response('', { status: 404 });
    }) as typeof fetch;
    const board = await readSecFilings({ nowMs: NOW, fetchImpl, spacingMs: 0 });
    expect(calls).toEqual([]);
    expect(board.rows.map((row) => `${row.form} ${row.filed}`)).toEqual(['8-K 2026-12-10']);
    expect(board.total).toBe(1);
    expect(board.read).toBe(SCANNED_NAMES.length);
  });

  it('keeps a newer read that another server saved while this pass ran', async () => {
    const old = '2026-12-10T00:00:00.000Z';
    store.set(KEY, Object.fromEntries(SCANNED_NAMES.map(([symbol]) => [symbol, { readAt: old, filings: [] }])));
    const other = SCANNED_NAMES.find(([symbol]) => symbol !== 'NVDA')![0];
    const theirs = '2026-12-13T00:01:00.000Z';
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('company_tickers.json')) return Response.json({ 0: { cik_str: 1045810, ticker: 'NVDA' } });
      if (url.includes('CIK0001045810')) {
        // Meanwhile another server finished its own pass and saved a newer read of another company.
        const saved = store.get(KEY) as Record<string, unknown>;
        store.set(KEY, { ...structuredClone(saved), [other]: { readAt: theirs, filings: [filingOf(other, '8-K', '2026-12-12', theirs)] } });
        return Response.json(SUBMISSIONS);
      }
      return new Response('', { status: 404 });
    }) as typeof fetch;
    const board = await readSecFilings({ nowMs: NOW, fetchImpl, spacingMs: 0, budgetMs: 10_000 });
    const kept = store.get(KEY) as Record<string, { readAt: string }>;
    expect(kept[other]!.readAt).toBe(theirs);
    expect(kept.NVDA!.readAt).toBe(new Date(NOW).toISOString());
    expect(board.rows.filter((row) => row.symbol === other).map((row) => row.filed)).toEqual(['2026-12-12']);
    expect(board.total).toBe(4);
  });
});

describe('the /filings screen with a live read', () => {
  it('shows real filings with a link to each, and no sample label', () => {
    render(
      <FilingsView
        live={{
          read: 1,
          pending: 0,
          unavailable: false,
          rows: [{ symbol: 'NVDA', name: 'NVIDIA', form: '8-K', filed: '2026-12-10', covers: 'Current report: results of operations', url: 'https://www.sec.gov/Archives/edgar/data/1045810/000104581026000200/nvda-20261210.htm', readAt: '2026-12-13T00:00:00Z' }],
        }}
      />,
    );
    // The row is the link: with no summary stored it opens the filing where it was published, in a new tab.
    const row = screen.getByRole('link', { name: /^Results/ });
    expect(row.getAttribute('href')).toBe('https://www.sec.gov/Archives/edgar/data/1045810/000104581026000200/nvda-20261210.htm');
    expect(row.getAttribute('target')).toBe('_blank');
    expect(within(row).getByText('NVDA · NVIDIA')).toBeTruthy();
    expect(within(row).getByText('8-K')).toBeTruthy();
    expect(document.querySelector('[data-label="sample"]')).toBeNull();
  });

  it('lists one Alphabet filing under GOOGL and GOOG without two rows sharing a key', () => {
    // GOOGL and GOOG are one company, so SEC's one filing reaches the screen under each ticker.
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const url = 'https://www.sec.gov/Archives/edgar/data/1652044/000165204426000100/goog-20261210.htm';
    const row = (symbol: string, name: string) => ({ symbol, name, form: '8-K', filed: '2026-12-10', covers: 'Current report: results of operations', url, readAt: '2026-12-13T00:00:00Z' });
    render(<FilingsView live={{ read: 2, pending: 0, unavailable: false, rows: [row('GOOGL', 'Alphabet Class A'), row('GOOG', 'Alphabet Class C')] }} />);
    expect(screen.getByText('GOOGL · Alphabet Class A')).toBeTruthy();
    expect(screen.getByText('GOOG · Alphabet Class C')).toBeTruthy();
    const repeated = errors.mock.calls.filter((call) => /same key/i.test(String(call[0])));
    errors.mockRestore();
    expect(repeated).toEqual([]);
  });

  it('says plainly when SEC could not be read', () => {
    render(<FilingsView live={{ read: 0, pending: 63, unavailable: true, rows: [] }} />);
    expect(screen.getByText('This page did not load.')).toBeTruthy();
    // No filing is linked: the only link is the source line's How it works.
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(['How it works']);
  });
});

describe('the time of the read', () => {
  it('is the read of the company read longest ago, so every row is at least that fresh', async () => {
    store.set('sec:filings:v1', {
      NVDA: { readAt: '2026-12-12T20:00:00.000Z', filings: [] },
      AMD: { readAt: '2026-12-12T15:00:00.000Z', filings: [] },
    });
    const refused = (async () => new Response('', { status: 429 })) as unknown as typeof fetch;
    const board = await readSecFilings({ nowMs: NOW, fetchImpl: refused, spacingMs: 0 });
    expect(board.read).toBe(2);
    expect(board.readAt).toBe('2026-12-12T15:00:00.000Z');
  });
});
