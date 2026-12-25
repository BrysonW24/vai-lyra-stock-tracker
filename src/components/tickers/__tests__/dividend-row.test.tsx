/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CorporateActions } from '@/lib/market/corporate-actions';
import type { CompanyMoney } from '@/lib/sec/read';
import { dividendRow, type PagePrice } from '../dividend-row';
import { MoneyOnPage } from '../MoneyOnPage';

const mocks = vi.hoisted(() => ({ money: vi.fn(), actions: vi.fn(), retired: vi.fn() }));
vi.mock('@/lib/sec/read', () => ({ readCompanyMoney: mocks.money }));
vi.mock('@/lib/market/corporate-actions', () => ({ readActions: mocks.actions }));
vi.mock('@/lib/retired-symbols', () => ({ isRetired: mocks.retired }));

/** 10:00am Sydney, Fri 25 Dec 2026. */
const NOW = new Date('2026-12-24T23:00:00Z');
const read = (dividends: CorporateActions['dividends'], more: Partial<CorporateActions> = {}): CorporateActions => ({
  currency: 'USD', dividends, splits: [], readAt: '2026-12-24T22:18:00Z', ...more,
});
const price = (more: Partial<PagePrice> = {}): PagePrice => ({
  symbol: 'NWR', price: 80, stamp: '2026-12-24T21:00:00Z', priceDay: '2026-12-24', priceFinal: true, ...more,
});
const QUARTERS = ['2026-02-13', '2026-05-15', '2026-08-14', '2026-11-13'].map((exDate) => ({ exDate, amount: 0.12 }));

describe('the Dividend row', () => {
  it('gives the newest amount, its ex-date and a year of them against the close, each with its source and day', () => {
    expect(dividendRow(read(QUARTERS), price(), NOW)).toEqual({
      second: 'US$0.12 a share, ex-date 13 Nov 2026',
      yearly: '0.6%',
      source: 'Dividends: Yahoo Finance, read Fri 25 Dec. The percent is the last 12 months of them over the price at Thu 24 Dec close.',
    });
  });

  it('counts only what was paid: a dividend announced for a later day is named and left out of the year', () => {
    const row = dividendRow(read([...QUARTERS, { exDate: '2027-02-12', amount: 4 }]), price(), NOW);
    expect(row.second).toBe('US$4.00 a share, ex-date 12 Feb 2027');
    expect(row.yearly).toBe('0.6%');
  });

  it('shows no percent once a dividend is cut, and says what it fell from', () => {
    const cutTo = (days: string[]) => read(QUARTERS.map((paid) => ({ ...paid, amount: days.includes(paid.exDate) ? 0.05 : 0.25 })));
    for (const days of [['2026-11-13'], ['2026-08-14', '2026-11-13']]) {
      const row = dividendRow(cutTo(days), price(), NOW);
      expect(row.second).toBe('US$0.05 a share, ex-date 13 Nov 2026, down from US$0.25 in the last 12 months');
      expect(row.yearly).toBeUndefined();
      expect(row.source).toBe('Dividends: Yahoo Finance, read Fri 25 Dec.');
    }
  });

  it('does not take a special, or a final beside an interim, for a cut', () => {
    const special = [{ exDate: '2025-11-14', amount: 0.25 }, ...QUARTERS.map((paid) => ({ ...paid, amount: 0.25 })), { exDate: '2026-06-10', amount: 4 }];
    const raised = [['2025-04-28', 3], ['2025-10-29', 1.6], ['2026-04-27', 3.4], ['2026-10-27', 1.8]].map(([exDate, amount]) => ({ exDate: String(exDate), amount: Number(amount) }));
    const byDay = (list: typeof special) => [...list].sort((a, b) => a.exDate.localeCompare(b.exDate));
    expect(dividendRow(read(byDay(special)), price(), NOW)).toMatchObject({ second: 'US$0.25 a share, ex-date 13 Nov 2026', yearly: '6.3%' });
    expect(dividendRow(read(byDay(raised)), price(), NOW)).toMatchObject({ second: 'US$1.80 a share, ex-date 27 Oct 2026', yearly: '6.5%' });
  });

  it('sets a cut beside the dividend of a year before', () => {
    const row = dividendRow(read([{ exDate: '2025-11-14', amount: 0.25 }, ...QUARTERS]), price(), NOW);
    expect(row.second).toBe('US$0.12 a share, ex-date 13 Nov 2026, down from US$0.25 a year before');
    expect(row.yearly).toBeUndefined();
  });

  it('says nothing of the days since an old read', () => {
    const quarters = ['2025-08-15', '2025-11-14', '2026-02-13', '2026-05-15'].map((exDate) => ({ exDate, amount: 0.12 }));
    const quarterly = dividendRow(read(quarters, { readAt: '2026-05-20T22:18:00Z' }), price(), NOW);
    expect(quarterly.second).toBe('US$0.12 a share, ex-date 15 May 2026');
    expect(quarterly.source).toContain('read Thu 21 May');
    const yearly = dividendRow(read([{ exDate: '2025-12-10', amount: 0.8 }], { readAt: '2026-11-20T22:18:00Z' }), price(), NOW);
    expect(yearly.second).toBe('US$0.80 a share, ex-date 10 Dec 2025');
  });

  it('counts a cut from the day it is announced, before the smaller one is paid', () => {
    const row = dividendRow(read([...QUARTERS, { exDate: '2027-02-12', amount: 0.03 }]), price(), NOW);
    expect(row.second).toBe('US$0.03 a share, ex-date 12 Feb 2027, down from US$0.12 a year before');
    expect(row.yearly).toBeUndefined();
  });

  it('shows no percent when a quarterly dividend has stopped, though some fell in the last 12 months', () => {
    const row = dividendRow(read(QUARTERS.slice(0, 2)), price(), NOW);
    expect(row.second).toBe('US$0.12 a share, ex-date 15 May 2026, none since');
    expect(row.yearly).toBeUndefined();
  });

  it('does not call a dividend stopped while it is within its own usual wait', () => {
    const twiceAYear = ['2025-08-20', '2026-02-20', '2026-08-20'].map((exDate) => ({ exDate, amount: 0.4 }));
    const yearly = ['2024-03-02', '2025-03-01', '2026-03-02'].map((exDate) => ({ exDate, amount: 0.8 }));
    expect(dividendRow(read(twiceAYear), price(), NOW).yearly).toBe('1.0%');
    expect(dividendRow(read(yearly), price(), NOW).yearly).toBe('1.0%');
  });

  it('works out no date of its own: with none paid in 12 months it says none', () => {
    const row = dividendRow(read([{ exDate: '2024-11-13', amount: 0.12 }]), price(), NOW);
    expect(row).toEqual({ second: 'None in the last 12 months', source: 'Dividends: Yahoo Finance, read Fri 25 Dec.' });
  });

  it('says not read, with no figure and no source, when nothing answered: never none', () => {
    expect(dividendRow(null, price(), NOW)).toEqual({ second: 'Not read just now' });
  });

  it('prints no amount in another money, and never calls an unnamed one foreign', () => {
    for (const [currency, words] of [['CAD', 'amount not in US dollars'], [null, 'currency not known']] as const) {
      const row = dividendRow(read(QUARTERS, { currency }), price(), NOW);
      expect(row.second).toBe(`Ex-date 13 Nov 2026, ${words}`);
      expect(row.yearly).toBeUndefined();
    }
  });

  it('gives no yearly figure without a price that has a day', () => {
    expect(dividendRow(read(QUARTERS), null, NOW).yearly).toBeUndefined();
    expect(dividendRow(read(QUARTERS), price({ price: 0 }), NOW).yearly).toBeUndefined();
    expect(dividendRow(read(QUARTERS), price({ stamp: null, priceDay: null }), NOW).yearly).toBeUndefined();
  });

  it('keeps a finely declared amount, and never rounds a small year to nought', () => {
    expect(dividendRow(read([{ exDate: '2026-11-13', amount: 0.255 }]), price(), NOW).second).toContain('US$0.255 a share');
    expect(dividendRow(read([{ exDate: '2026-11-13', amount: 0.01 }]), price({ price: 180 }), NOW).yearly).toBe('0.006%');
  });
});

describe('on the stock page', () => {
  const OK = {
    state: 'ok', symbol: 'NWR', cik: 11, readAt: '2026-12-25T00:00:00Z', money: null,
    figures: { periodEnd: '2025-12-31', filed: '2026-02-10', form: '10-K', revenue: 115e6, revenueGrowth: 37, grossMargin: 40, operatingMargin: 10, netIncome: 60e6, freeCashFlow: 5e6 },
  } as unknown as CompanyMoney;
  const show = async (symbol = 'NWR') => render(await MoneyOnPage({ symbol, price: price({ symbol }) })).container;
  beforeEach(() => {
    const fortyDaysAgo = new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10);
    mocks.money.mockReset().mockResolvedValue(OK);
    mocks.actions.mockReset().mockResolvedValue(read([{ exDate: fortyDaysAgo, amount: 0.12 }], { readAt: new Date().toISOString() }));
    mocks.retired.mockReset().mockResolvedValue(false);
  });
  afterEach(cleanup);

  it('puts the row in How it makes money, above the health checks', async () => {
    await show();
    const rows = within(screen.getByRole('region', { name: 'How it makes money' })).getAllByRole('listitem').map((row) => row.textContent ?? '');
    const at = (name: string) => rows.findIndex((row) => row.startsWith(name));
    expect(rows[at('Dividend')]).toMatch(/US\$0\.12 a share, ex-date \d+ \w+ \d{4}.*last 12 months$/);
    expect(at('Dividend')).toBeLessThan(at('Health checks'));
  });

  it('never asks for the dividends of a retired ticker, and still draws the card when the read throws', async () => {
    mocks.retired.mockResolvedValue(true);
    expect((await show()).textContent).toContain('Not read just now');
    expect(mocks.actions).not.toHaveBeenCalled();
    cleanup();
    mocks.retired.mockResolvedValue(false);
    mocks.actions.mockRejectedValue(new Error('down'));
    expect((await show()).textContent).toContain('Not read just now');
  });

  it('shows the accounts without waiting on a slow dividend read', async () => {
    vi.useFakeTimers();
    try {
      mocks.actions.mockReturnValue(new Promise(() => {}));
      const card = MoneyOnPage({ symbol: 'NWR', price: price() });
      await vi.advanceTimersByTimeAsync(1_500);
      const text = render(await card).container.textContent;
      expect(text).toContain('Not read just now');
      expect(text).toContain('Health checks');
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks nothing for an ASX company, which has no such card', async () => {
    expect((await show('HGD.AX')).innerHTML).toBe('');
    expect(mocks.actions).not.toHaveBeenCalled();
  });
});
