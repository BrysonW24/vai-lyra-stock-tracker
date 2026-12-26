/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CompanyMoney } from '@/lib/sec/read';
import { againstWords, CompanyMoneyCard, moneyWords, shareWords } from '../CompanyMoney';

afterEach(cleanup);

/** A made-up company: Kestrel Launch. */
type Ok = Extract<CompanyMoney, { state: 'ok' }>;
const TEN_Q = { form: '10-Q', filed: '2026-11-01', accession: '0000000011-26-000003' };
const TEN_K = { form: '10-K', filed: '2026-02-10', accession: '0000000011-26-000001' };
const FIGURES: Ok['figures'] = {
  periodEnd: '2025-12-31', filed: '2026-02-10', form: '10-K', revenue: 115e6, revenueGrowth: 37, grossMargin: 40, operatingMargin: -10,
  netIncome: -60e6, freeCashFlow: 5e6, cash: 90e6, longTermDebt: null, sharesGrowth: 9,
};
const QUARTER: NonNullable<NonNullable<Ok['money']>['quarter']> = {
  periodEnd: '2026-09-30', beforeEnd: '2025-09-30', sales: { now: 412e6, before: 338e6 }, profit: { now: 61e6, before: 44e6 }, filings: [TEN_Q], nineMonths: [],
};
const SHARE: NonNullable<NonNullable<Ok['money']>['perShare']> = { span: 'quarter', now: 0.52, before: 0.38, periodEnd: '2026-09-30', beforeEnd: '2025-09-30', filing: TEN_Q };
const YEARS = [{ periodEnd: '2024-12-31', sales: 84e6, filing: TEN_K }, { periodEnd: '2025-12-31', sales: 168e6, filing: TEN_K }];
const card = (money: Partial<NonNullable<Ok['money']>> | null = {}, figures = FIGURES) =>
  render(<CompanyMoneyCard read={{ state: 'ok', symbol: 'KSTL', cik: 11, readAt: '2026-12-25T00:00:00Z', figures, money: money && { quarter: QUARTER, perShare: SHARE, years: YEARS, ...money } }} />);

const at = (element: Element | null, side: 'left' | 'width') => Number.parseFloat((element as HTMLElement).style[side]);
const measure = (name: RegExp) => within(screen.getByRole('list', { name: 'Against a year earlier' })).getByText(name).closest('li')!;

describe('How it makes money', () => {
  it('sets the quarter against a year earlier, with the period, the currency and bars from zero', () => {
    card();
    expect(screen.getByText('Quarter to 30 Sep 2026, against a year earlier')).toBeTruthy();
    expect(measure(/^Sales$/).textContent).toContain('US$412m, was US$338m');
    expect(measure(/^Profit$/).textContent).toContain('US$61m, was US$44m');
    expect(measure(/^Profit a share$/).textContent).toContain('US$0.52, was US$0.38');
    const sales = measure(/^Sales$/);
    expect(at(sales.querySelector('[data-bar]'), 'left')).toBe(0);
    expect(at(sales.querySelector('[data-bar]'), 'width')).toBe(100);
    expect(at(sales.querySelector('[data-before]'), 'left')).toBeCloseTo((338 / 412) * 100);
  });

  it('names a loss as a loss and draws its size from zero', () => {
    card({ quarter: { ...QUARTER, profit: { now: -12e6, before: -19e6 } }, perShare: { ...SHARE, now: -0.12, before: -0.19 } });
    expect(screen.getByText(/^Made a loss\. Quarter to 30 Sep 2026/)).toBeTruthy();
    const loss = measure(/^Loss$/);
    expect(loss.textContent).toContain('US$12m, was US$19m');
    expect(at(loss.querySelector('[data-bar]'), 'left')).toBe(0);
    expect(at(loss.querySelector('[data-bar]'), 'width')).toBeCloseTo((12 / 19) * 100);
    expect(measure(/^Loss a share$/).textContent).toContain('US$0.12, was US$0.19');
  });

  it('puts zero inside the track when a loss became a profit, and says so', () => {
    card({ quarter: { ...QUARTER, profit: { now: 30e6, before: -10e6 } } });
    const profit = measure(/^Profit$/);
    expect(profit.textContent).toContain('US$30m, was a loss of US$10m');
    expect(at(profit.querySelector('[data-zero]'), 'left')).toBe(25);
    expect(at(profit.querySelector('[data-bar]'), 'left')).toBe(25);
    expect(at(profit.querySelector('[data-before]'), 'left')).toBe(0);
    expect(againstWords({ now: -5e6, before: 3e6 }, 'Profit', 'Loss', moneyWords)).toEqual({ label: 'Loss', text: 'US$5.0m, was a profit of US$3.0m' });
  });

  it('draws sales by year on one scale, and a year not known in words with no bar', () => {
    card({ years: [{ periodEnd: '2023-12-31', sales: null, filing: null }, ...YEARS] });
    const rows = within(screen.getByRole('list', { name: 'Sales by year' })).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(['Year to 31 Dec 2023Not clear from its filings', 'Year to 31 Dec 2024US$84m', 'Year to 31 Dec 2025US$168m']);
    expect(rows[0]!.querySelector('[data-year]')).toBeNull();
    expect(rows.slice(1).map((row) => at(row.querySelector('[data-year]'), 'width'))).toEqual([50, 100]);
  });

  it('gives a full year\'s profit a share its own period', () => {
    card({ perShare: { ...SHARE, span: 'year', periodEnd: '2025-12-31', beforeEnd: '2024-12-31', filing: TEN_K } });
    expect(measure(/^Profit a share, year to 31 Dec 2025$/)).toBeTruthy();
  });

  it('links every figure to the filing it came from', () => {
    card({ quarter: { ...QUARTER, nineMonths: [{ form: '10-Q', filed: '2025-08-01', accession: '0000000011-25-000009' }] } });
    const links = screen.getAllByRole('link', { hidden: true }).map((link) => `${link.textContent} ${link.getAttribute('href')}`);
    expect(links).toEqual([
      '10-Q filed 1 Nov 2026 https://www.sec.gov/Archives/edgar/data/11/000000001126000003/0000000011-26-000003-index.htm',
      'First nine months, 10-Q filed 1 Aug 2025 https://www.sec.gov/Archives/edgar/data/11/000000001125000009/0000000011-25-000009-index.htm',
      '10-Q filed 1 Nov 2026 https://www.sec.gov/Archives/edgar/data/11/000000001126000003/0000000011-26-000003-index.htm',
      '10-K filed 10 Feb 2026 https://www.sec.gov/Archives/edgar/data/11/000000001126000001/0000000011-26-000001-index.htm',
      '10-K filed 10 Feb 2026 https://www.sec.gov/Archives/edgar/data/11/000000001126000001/0000000011-26-000001-index.htm',
    ]);
  });

  it('counts only the checks the accounts could answer', () => {
    card();
    // The closed row says the year the checks are of.
    expect(screen.getAllByText(/^Passes 2 of 4 checks, 1 not in the filing, year to \d{1,2} [A-Z][a-z]{2} \d{4}$/)).toHaveLength(1);
  });

  it('names what is missing and never prints a zero for it', () => {
    card({ quarter: { ...QUARTER, sales: null }, perShare: null, years: [] });
    expect(screen.getByText('Not clear from its filings: sales, profit a share.')).toBeTruthy();
    expect(screen.getByText('Its yearly accounts give no single figure for total sales that Lyra can read.')).toBeTruthy();
    expect(screen.getByTestId('ticker-money').textContent).not.toMatch(/US\$0/);
  });

  it.each([
    ['none', /no recent US-dollar yearly accounts/],
    ['unclear', /do not point to one company/],
    ['failed', /did not answer just now, so its accounts have not been read/],
    ['elsewhere', /^Lyra reads accounts from the SEC/],
  ] as const)('says why there is nothing when the read is %s, with no figure', (state, words) => {
    render(<CompanyMoneyCard read={{ state, symbol: 'KSTL' }} />);
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByTestId('ticker-money').textContent).not.toMatch(/\d/);
  });

  it('keeps the yearly checks when only the quarters could not be read', () => {
    card(null);
    expect(screen.getByText(/have not been read: the SEC did not answer/)).toBeTruthy();
    expect(screen.getByText('Health checks')).toBeTruthy();
    expect(screen.queryByText('Sales by year')).toBeNull();
  });

  it.each([[999.4e6, 'US$999m'], [999.6e6, 'US$1.0bn'], [1.5e9, 'US$1.5bn'], [999.96e9, 'US$1.00tn'], [9.96e6, 'US$10m'], [4.25e6, 'US$4.3m'], [850_000, 'US$850,000'], [-12e6, 'US$12m']])('%s prints as %s', (value, text) => {
    expect(moneyWords(value)).toBe(text);
  });

  it('keeps the digits of a profit under half a cent a share', () => {
    expect([shareWords(0.004), shareWords(-0.17), shareWords(0)]).toEqual(['US$0.004', 'US$0.17', 'US$0.00']);
  });
});
