// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SCANNED_NAMES } from '@/lib/sec/names';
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

afterEach(cleanup);

/** A company's row on the phone list; a tap opens its sheet. */
const companyRows = (container: HTMLElement) => [...container.querySelectorAll<HTMLButtonElement>('[aria-label="Companies"] li button')];

describe('SecFundamentalsView', () => {
  it('names the source, each fiscal year and filing date, and what is unavailable', () => {
    const { container } = render(<SecFundamentalsView rows={ROWS} />);
    const text = container.textContent!;
    expect(text).toContain('SEC EDGAR');
    expect(text).toContain('read 7 Dec 2026');
    // Row 579: each figure row carries the shared Source link to SEC, with the day it was read.
    expect(container.querySelector('a[data-source-link="link"]')?.getAttribute('href')).toContain('sec.gov/cgi-bin/browse-edgar');
    expect(text).toContain('Source: SEC EDGAR');
    expect(text).toContain('Year to 25 Jan 2026 · 10-K filed 25 Feb 2026');
    // One tap deeper, in its own row.
    expect(text).toContain('No recent US-dollar annual figures at SEC for: TSM');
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
  it('both the table and a company opened carry a Source link to SEC', () => {
    const { container } = render(<SecFundamentalsView rows={ROWS} />);
    const inTable = container.querySelector('tbody a[data-source-link="link"]')!;
    expect(inTable.getAttribute('href')).toContain('CIK=NVDA');
    expect(inTable.textContent).not.toContain('read');
    fireEvent.click(companyRows(container)[0]!);
    const sheet = screen.getByRole('dialog');
    const link = sheet.querySelector('a[data-source-link="link"]')!;
    expect(link.textContent).toContain('Source: SEC EDGAR');
    // The sheet always says when it was read, and keeps the filing date.
    expect(link.textContent).toContain('read');
    expect(sheet.textContent).toContain('10-K filed 25 Feb 2026');
    expect(within(sheet).getByRole('link', { name: 'Open the 10-K' }).getAttribute('href')).toContain('CIK=NVDA');
    expect(container.textContent).toContain('read 7 Dec 2026');
  });

  it('a company read on another day says its own read time', () => {
    const later = ROWS.map((row) => (row.state === 'ok' ? { ...row, symbol: 'AMD', readAt: '2026-12-09T00:00:00Z' } : row));
    const { container } = render(<SecFundamentalsView rows={[...ROWS, ...later.filter((row) => row.state === 'ok')]} />);
    const amd = [...container.querySelectorAll('a[data-source-link="link"]')].filter((a) => a.getAttribute('href')?.includes('CIK=AMD'));
    expect(amd.length).toBe(1);
    expect(amd[0]!.textContent).toContain('read');
    expect(container.textContent).toContain('read 7 Dec 2026 or later');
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
  expect(companyRows(container)[0]!.textContent).toContain('NVDA');
  fireEvent.click(within(rankings).getByRole('button', { name: 'Growth' }));
  expect(companyRows(container)[0]!.textContent).toContain('AMD');
  fireEvent.click(companyRows(container)[0]!);
  const sheet = screen.getByRole('dialog');
  expect(sheet.textContent).toContain('10-K filed 12 Mar 2026');
  expect(sheet.querySelector('a[data-source-link]')?.getAttribute('href')).toContain('AMD');
});

describe('the phone list is capped', () => {
  const many: FundamentalsRow[] = Array.from({ length: 12 }, (_, n) => ({
    symbol: `T${n}`, name: `Co ${n}`, state: 'ok' as const, readAt: '2026-12-07T00:00:00Z',
    figures: { periodEnd: '2026-01-25', filed: '2026-02-25', form: '10-K', revenue: (n + 1) * 1e9, revenueGrowth: 1, grossMargin: 1, operatingMargin: 1, netIncome: 1, freeCashFlow: 1, cash: 1, longTermDebt: 1 },
  }));

  it('opens on four and Show more opens the rest', () => {
    const { container, getByRole } = render(<SecFundamentalsView rows={many} />);
    expect(companyRows(container)).toHaveLength(4);
    fireEvent.click(getByRole('button', { name: 'Show more' }));
    expect(companyRows(container)).toHaveLength(12);
  });
});

describe('the render\'s rows', () => {
  const ok = ROWS[0] as Extract<FundamentalsRow, { state: 'ok' }>;

  const named = (symbol: string): FundamentalsRow => ({ ...ok, symbol, name: SCANNED_NAMES.find(([s]) => s === symbol)![1] });

  it('gives Alphabet one row naming both tickers and no share class', () => {
    const { container } = render(<SecFundamentalsView rows={[named('GOOGL'), named('GOOG')]} />);
    expect(companyRows(container)).toHaveLength(1);
    expect(companyRows(container)[0]!.textContent).toContain('GOOGL, GOOG');
    fireEvent.click(companyRows(container)[0]!);
    expect(container.textContent).not.toContain('Class');
    expect(screen.getByRole('dialog').textContent).not.toContain('Class');
  });

  it("opens ARM's own filing list: SEC's company number and the form it files", () => {
    const { container } = render(<SecFundamentalsView rows={[{ ...ok, symbol: 'ARM', name: 'Arm Holdings', cik: 1973239, figures: { ...ok.figures, form: '20-F/A' } }]} />);
    fireEvent.click(companyRows(container)[0]!);
    const href = within(screen.getByRole('dialog')).getByRole('link', { name: 'Open the 20-F/A' }).getAttribute('href')!;
    expect(href).toContain('CIK=1973239');
    expect(href).toContain('type=20-F&');
  });

  it('says no revenue was reported, and shows a fall in red', () => {
    const fallen = { ...ok, symbol: 'AMD', figures: { ...ok.figures, revenueGrowth: -0.1 } };
    const none = { ...ok, symbol: 'LUNR', figures: { ...ok.figures, revenue: null, revenueGrowth: null } };
    const { container } = render(<SecFundamentalsView rows={[fallen, none]} />);
    const [down, empty] = companyRows(container);
    expect(down!.querySelector('.text-negative-soft')?.textContent).toContain('-');
    expect(empty!.textContent).toContain('No revenue reported');
    fireEvent.click(empty!);
    const sheet = screen.getByRole('dialog').textContent!;
    expect(sheet).toContain('No revenue reported');
    expect(sheet).not.toContain('on the year');
  });

  it('shows the industry only when one is stored, and each row keeps its year end', () => {
    const { container } = render(<SecFundamentalsView rows={[ok, { ...ok, symbol: 'AMD', name: 'AMD Inc' }]} industries={{ NVDA: 'Semiconductors' }} />);
    const [first, second] = companyRows(container).map((row) => row.textContent ?? '');
    expect(first).toContain('Nvidia · Semiconductors');
    expect(second).not.toContain('·');
    expect(first).toContain('Year to 25 Jan 2026');
  });
});
