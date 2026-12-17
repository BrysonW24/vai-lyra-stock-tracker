// @vitest-environment jsdom
import { fireEvent, render, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { FundamentalsRow } from '@/lib/sec/read';
import { SecFundamentalsView, usd } from '../SecFundamentalsView';

const ROWS: FundamentalsRow[] = [
  {
    symbol: 'NVDA',
    name: 'Nvidia',
    state: 'ok',
    readAt: '2026-12-07T00:00:00Z',
    figures: { periodEnd: '2026-01-25', filed: '2026-02-25', form: '10-K', revenue: 130_500_000_000, revenueGrowth: 65.5, grossMargin: 71.1, operatingMargin: null, netIncome: -420_000_000, freeCashFlow: null, cash: null, longTermDebt: null },
  },
  { symbol: 'TSM', name: 'Taiwan Semiconductor', state: 'none' },
  { symbol: 'ZS', name: 'Zscaler', state: 'failed' },
];

describe('SecFundamentalsView', () => {
  it('names the source, each fiscal year and filing date, and what is unavailable', () => {
    const { container } = render(<SecFundamentalsView rows={ROWS} />);
    const text = container.textContent!;
    expect(text).toContain('SEC EDGAR');
    expect(text).toContain('Read from SEC 7 Dec 2026');
    // Row 579: each figure row carries the shared Source link to SEC, with the day it was read.
    expect(container.querySelector('a[data-source-link="link"]')?.getAttribute('href')).toContain('sec.gov/cgi-bin/browse-edgar');
    expect(text).toContain('Source: SEC EDGAR');
    expect(text).toContain('Year to 25 Jan 2026 · 10-K filed 25 Feb 2026');
    expect(text).toContain('no recent US-dollar annual figures at SEC for: TSM');
    expect(text).toContain('SEC did not answer for: ZS');
    expect(text).not.toMatch(/sample|nightly|P\/E/i);
    expect(text).toContain('$131B');
  });

  it('writes money plainly and a missing figure as a dash', () => {
    expect(usd(-420_000_000)).toBe('-$420M');
    expect(usd(1_500_000_000)).toBe('$1.5B');
    expect(usd(null)).toBe('-');
  });
});

describe('row 579 - the stored source is on the row; the read time is said once for the page', () => {
  it('both the table and the phone list carry a Source link to SEC, without repeating the page read time', () => {
    const { container } = render(<SecFundamentalsView rows={ROWS} />);
    const links = [...container.querySelectorAll('a[data-source-link="link"]')];
    expect(links.length).toBe(2);
    for (const a of links) {
      expect(a.getAttribute('href')).toContain('CIK=NVDA');
      expect(a.textContent).toContain('Source: SEC EDGAR');
      expect(a.textContent).not.toContain('read');
    }
    expect(container.textContent).toContain('Read from SEC 7 Dec 2026');
  });

  it('a company read on another day says its own read time', () => {
    const later = ROWS.map((row) => (row.state === 'ok' ? { ...row, symbol: 'AMD', readAt: '2026-12-09T00:00:00Z' } : row));
    const { container } = render(<SecFundamentalsView rows={[...ROWS, ...later.filter((row) => row.state === 'ok')]} />);
    const amd = [...container.querySelectorAll('a[data-source-link="link"]')].filter((a) => a.getAttribute('href')?.includes('CIK=AMD'));
    expect(amd.length).toBe(2);
    for (const a of amd) expect(a.textContent).toContain('read');
  });

  it('keeps the company cell at least 11rem so rows do not wrap tall at 768 (row 644)', () => {
    const { container } = render(<SecFundamentalsView rows={ROWS} />);
    const company = container.querySelector('tbody th[scope="row"]')!;
    expect(company.className.split(' ')).toContain('min-w-[11rem]');
    for (const cell of container.querySelectorAll('tbody td, thead th[aria-sort]')) expect(cell.className.split(' ')).toEqual(expect.arrayContaining(['px-1', 'lg:px-2']));
  });
});

it('ranks the mobile rows by the selected metric and keeps the filing attached to the right company', () => {
  const first = ROWS[0];
  if (first.state !== 'ok') throw new Error('Missing reference filing');
  const second = { ...first, symbol: 'AMD', name: 'Advanced Micro Devices',
    figures: { ...first.figures, revenue: 1000, revenueGrowth: 80, filed: '2026-03-12' } };
  const { container } = render(<SecFundamentalsView rows={[first, second]} />);
  const rankings = within(container).getByRole('group', { name: 'Rank companies by' });
  const top = () => container.querySelector('li details summary')!;
  expect(top().textContent).toContain('NVDA');
  fireEvent.click(within(rankings).getByRole('button', { name: 'Growth' }));
  expect(top().textContent).toContain('AMD');
  fireEvent.click(top());
  const card = top().closest('details')!;
  expect(card.open).toBe(true);
  expect(card.textContent).toContain('10-K filed 12 Mar 2026');
  expect(card.querySelector('a[data-source-link]')?.getAttribute('href')).toContain('AMD');
});

describe('the phone list is capped', () => {
  const many: FundamentalsRow[] = Array.from({ length: 12 }, (_, n) => ({
    symbol: `T${n}`, name: `Co ${n}`, state: 'ok' as const, readAt: '2026-12-07T00:00:00Z',
    figures: { periodEnd: '2026-01-25', filed: '2026-02-25', form: '10-K', revenue: (n + 1) * 1e9, revenueGrowth: 1, grossMargin: 1, operatingMargin: 1, netIncome: 1, freeCashFlow: 1, cash: 1, longTermDebt: 1 },
  }));

  it('opens on ten and Show all opens the rest', () => {
    const { container, getByRole } = render(<SecFundamentalsView rows={many} />);
    expect(container.querySelectorAll('ul details')).toHaveLength(10);
    fireEvent.click(getByRole('button', { name: 'Show all 12' }));
    expect(container.querySelectorAll('ul details')).toHaveLength(12);
  });
});
