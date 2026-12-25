/** @vitest-environment jsdom */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompanyMoney } from '@/lib/sec/read';
import { MoneyLoading, MoneyOnPage } from '../MoneyOnPage';
import { SourcedSourceLine } from '../SourcedSourceLine';

const mocks = vi.hoisted(() => ({ money: vi.fn(), company: vi.fn(), rows: vi.fn() }));
vi.mock('@/lib/sec/read', () => ({ readCompanyMoney: mocks.money }));
vi.mock('@/components/tickers/read-company', () => ({ readCompany: mocks.company }));
vi.mock('@/components/tickers/read-new', () => ({ readNewRows: mocks.rows, readRowsWithResults: mocks.rows, resultsMayCome: async () => false }));

const OK: CompanyMoney = {
  state: 'ok', symbol: 'NWR', cik: 11, readAt: '2026-12-25T00:00:00Z',
  figures: { periodEnd: '2025-12-31', filed: '2026-02-10', form: '10-K', revenue: 115e6, revenueGrowth: 37, grossMargin: 40, operatingMargin: 10, netIncome: 60e6, freeCashFlow: 5e6, cash: 90e6, longTermDebt: null, sharesGrowth: 9 },
  money: { quarter: null, perShare: null, years: [{ periodEnd: '2025-12-31', sales: 115e6, filing: null }] },
};
const show = async (symbol: string) => render(await MoneyOnPage({ symbol })).container;
/** The cards on the page by name, leaving out a part named inside one (Company health is inside How it makes money). */
const cards = () => screen.getAllByRole('region').filter((part) => !part.parentElement!.closest('section')).map((card) => card.getAttribute('aria-label'));
const line = async (symbol = 'NWR') => render(await SourcedSourceLine({ symbol, readAt: null })).container.textContent!.replace(/\s/g, ' ');

beforeEach(() => {
  mocks.money.mockReset().mockResolvedValue(OK);
  mocks.company.mockReset().mockResolvedValue({ facts: {} });
  mocks.rows.mockReset().mockResolvedValue([]);
});
afterEach(cleanup);

describe('How it makes money, on the stock page', () => {
  it('draws the card for a US company', async () => {
    await show('NWR');
    expect(screen.getByRole('region', { name: 'How it makes money' }).textContent).toContain('US$115m');
  });

  it('draws what it keeps from each $1 of sales straight after it, from the same read of the same accounts', async () => {
    mocks.money.mockResolvedValue({
      ...OK, money: { ...OK.money!, profit: [{ periodEnd: '2025-12-31', sales: 200e6, gross: 80e6, operating: 20e6, profit: 60e6, filing: { form: '10-K', filed: '2026-02-10', accession: 'A-1' } }] },
    });
    await show('NWR');
    expect(cards()).toEqual(['How it makes money', 'Kept from each $1 of sales']);
    expect(screen.getByRole('region', { name: 'Kept from each $1 of sales' }).textContent).toContain('30c');
    expect(mocks.money).toHaveBeenCalledTimes(1);
  });

  it('has no second card when the accounts give no yearly profit, or were not read', async () => {
    await show('NWR');
    expect(cards()).toEqual(['How it makes money']);
    cleanup();
    mocks.money.mockResolvedValue({ state: 'failed', symbol: 'NWR' });
    await show('NWR');
    expect(cards()).toEqual(['How it makes money']);
  });

  it('says so in words, with no figure, when the filing does not give both sales and profit', async () => {
    mocks.money.mockResolvedValue({
      ...OK, money: { ...OK.money!, profit: [{ periodEnd: '2025-12-31', sales: 200e6, gross: 80e6, operating: 20e6, profit: null, filing: { form: '10-K', filed: '2026-02-10', accession: 'A-1' } }] },
    });
    await show('NWR');
    const card = screen.getByRole('region', { name: 'Kept from each $1 of sales' });
    expect(card.textContent).toContain('does not give Lyra both sales and profit');
    expect(card.textContent).not.toMatch(/\d+c/);
  });

  it('has no card for an ASX company, and does not ask the SEC about it', async () => {
    expect((await show('HGD.AX')).innerHTML).toBe('');
    expect(mocks.money).not.toHaveBeenCalled();
  });

  it('says the accounts were not read when the read fails, rather than leaving the page broken', async () => {
    mocks.money.mockRejectedValue(new Error('down'));
    expect((await show('NWR')).textContent).toContain('The SEC did not answer just now');
  });

  it('holds its place, marked busy, while the accounts are read', () => {
    render(<MoneyLoading />);
    expect(screen.getByRole('region', { name: 'How it makes money' }).getAttribute('aria-busy')).toBe('true');
  });
});

describe('the source line', () => {
  it('names the SEC once when the accounts, the sentence or a filing is on the page', async () => {
    expect(await line()).toContain('Filings: SEC');
    mocks.money.mockResolvedValue({ state: 'none', symbol: 'NWR' });
    mocks.company.mockResolvedValue({ facts: { does: { text: 'Makes robots.', filed: '2026-02-12' } } });
    cleanup();
    expect((await line()).match(/Filings: SEC/g)).toHaveLength(1);
  });

  it('does not credit the SEC for a sentence from Wikipedia', async () => {
    mocks.money.mockResolvedValue({ state: 'none', symbol: 'NWR' });
    mocks.company.mockResolvedValue({ facts: { does: { text: 'Builds batteries.' } } });
    expect(await line()).not.toContain('SEC');
  });

  it.each(['runs', 'insiders'])('names it when only %s is on the page', async (fact) => {
    mocks.money.mockResolvedValue({ state: 'none', symbol: 'NWR' });
    mocks.company.mockResolvedValue({ facts: { [fact]: {} } });
    expect(await line()).toContain('Filings: SEC');
  });

  it('reads no US filings for an ASX company', async () => {
    expect(await line('HGD.AX')).not.toContain('SEC');
    expect(mocks.company).not.toHaveBeenCalled();
    expect(mocks.money).not.toHaveBeenCalled();
  });

  it('does not name it when nothing on the page came from there, or the stored read failed', async () => {
    mocks.money.mockResolvedValue({ state: 'failed', symbol: 'NWR' });
    expect(await line()).not.toContain('SEC');
    mocks.company.mockRejectedValue(new Error('down'));
    cleanup();
    expect(await line()).not.toContain('SEC');
  });
});
