// @vitest-environment jsdom
/** Only transactions from a stored SEC filing may appear. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { CapitalFlowsView } from '@/components/flows/CapitalFlowsView';
import { buildInsiderFeed } from '@/lib/emerging-winner/flow';
import { listCapex } from '@/lib/capex-events';
import { listInsiderFlow } from '@/lib/insider-flow';

afterEach(cleanup);

it('says plainly there is no data yet, and shows no invented rows', () => {
  render(<CapitalFlowsView />);
  expect(screen.getByRole('note').textContent).toContain('No data yet');
  expect(screen.getByRole('note').textContent).toContain('Insider and expansion records are not connected.');
  expect(screen.getByText('Nothing is shown here until it is real.')).toBeTruthy();
  // The render's first frame is invented: its label must never sit on this page's real rows or its empty state.
  expect(document.body.textContent).not.toMatch(/Example data/);
  expect(screen.queryByText(listInsiderFlow()[0].context)).toBeNull();
  expect(screen.queryByText(listCapex()[0].summary)).toBeNull();
});

const scanned = '2026-12-16T01:00:00Z';
const buy = { date: '2026-10-05', side: 'buy', shares: 20, price_usd: 12.5, value_usd: 250 };
const sell = { ...buy, date: '2026-11-16', side: 'sell', price_usd: 10, value_usd: 200 };
const doc = {
  filed: '2026-12-15',
  read_at: scanned,
  url: 'https://www.sec.gov/Archives/edgar/data/111/222/ownership.xml',
  transactions: [buy, sell],
};

it('filters the actual transactions and separates the trade date from the SEC filing date', () => {
  const feed = buildInsiderFeed(scanned, 2, [{ symbol: 'EXA', filings: [doc] }, { symbol: 'EXB', filings: null }]);
  render(<CapitalFlowsView feed={feed} companies={{ EXA: 'Example Aerospace' }} industries={{ EXA: 'Space' }} />);
  expect(screen.getByText(/1 of 2 companies/)).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/Example data/);
  fireEvent.click(screen.getByRole('button', { name: 'Buys' }));
  expect(screen.queryByText('Insider sold')).toBeNull();
  const entry = screen.getByText('Insider bought').closest('details')!;
  // Who the trade is in, as the render's row reads it, and the filing day; both filed this week.
  expect(within(entry).getByText('EXA · Example Aerospace · Space')).toBeTruthy();
  expect(within(screen.getByRole('region', { name: 'This week' })).getByText('Insider bought')).toBeTruthy();
  fireEvent.click(screen.getByText('Insider bought'));
  expect(entry.open).toBe(true);
  expect(within(entry).getByText('Filed 15 Dec 2026')).toBeTruthy();
  expect(within(entry).getByText('Traded 5 Oct 2026')).toBeTruthy();
  expect(within(entry).getByText('20 shares at US$12.50')).toBeTruthy();
  expect(within(entry).getByRole('link', { name: /SEC EDGAR Form 4/ }).getAttribute('href')).toBe(doc.url);
  fireEvent.click(screen.getByRole('button', { name: 'Sells' }));
  expect(screen.getByText('Insider sold')).toBeTruthy();
  expect(screen.queryByText('Insider bought')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Expansion' }));
  expect(screen.queryByText('Insider sold')).toBeNull();
  expect(screen.queryByText(listCapex()[0].summary)).toBeNull();
});

it('names the company from the filing when Lyra has no name for it, and keeps its trades if that name is bad', () => {
  const feed = buildInsiderFeed(scanned, 1, [{ symbol: 'NTRS', filings: [{ ...doc, company: 'NORTHERN TRUST CORP', transactions: [buy] }] }]);
  render(<CapitalFlowsView feed={feed} />);
  expect(screen.getByText('NTRS · NORTHERN TRUST CORP')).toBeTruthy();
  cleanup();
  render(<CapitalFlowsView feed={feed} companies={{ NTRS: 'Northern Trust' }} />);
  expect(screen.getByText('NTRS · Northern Trust')).toBeTruthy();
  const bad = buildInsiderFeed(scanned, 1, [{ symbol: 'NTRS', filings: [{ ...doc, company: 42, transactions: [buy] }] }]);
  expect(bad.status === 'ready' ? bad.trades.map((tx) => [tx.symbol, tx.company, tx.value_usd]) : bad.status).toEqual([['NTRS', undefined, 250]]);
});

it('counts by filing day, deduplicates documents and drops bad lines without losing valid siblings', () => {
  const other = (filed: string) => ({ ...doc, filed, url: doc.url.replace('ownership', filed), transactions: [buy] });
  const feed = buildInsiderFeed(scanned, 1, [{ symbol: 'EXA', filings: [
    other('2026-11-16'), other('2026-11-17'), other('2026-12-17'),
    { ...doc, url: 'https://www.sec.gov.example.com/Archives/edgar/data/111/222/ownership.xml' },
    { ...doc, transactions: [sell, { ...buy, shares: 0, price_usd: 0, value_usd: 0 }] }, doc,
  ] }]);
  expect(feed.status).toBe('ready');
  if (feed.status === 'ready') {
    expect(feed.partial).toBe(true);
    expect(feed.trades.map(t => [t.filed, t.side])).toEqual([['2026-12-15', 'sell'], ['2026-11-17', 'buy']]);
  }
});

it('separates an unavailable scan from a successful read with no matching trades', () => {
  const view = render(<CapitalFlowsView feed={buildInsiderFeed(scanned, 1, [{symbol: 'EXA', filings: null}])} />);
  expect(screen.getByRole('alert').textContent).toContain('could not load');
  expect(screen.getByRole('button', { name: 'Try again' }).className).toContain('w-full');
  view.rerender(<CapitalFlowsView feed={buildInsiderFeed(scanned, 1, [{symbol: 'EXA', filings: []}])} />);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('No matching trades');
});

it('puts filings from the last seven days under This week and older ones under Earlier', () => {
  const older = { ...doc, filed: '2026-12-01', url: doc.url.replace('ownership', 'older'), transactions: [sell] };
  const feed = buildInsiderFeed(scanned, 1, [{ symbol: 'EXA', filings: [doc, older] }]);
  render(<CapitalFlowsView feed={feed} />);
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent).slice(0, 2)).toEqual(['This week', 'Earlier']);
  expect(within(screen.getByRole('region', { name: 'Earlier' })).getByText('Insider sold')).toBeTruthy();
});
