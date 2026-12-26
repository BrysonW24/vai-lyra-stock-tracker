// @vitest-environment jsdom
/**
 * Row 539 (V6-015): /plan with only sample names listed no symbol and said nothing about why. It now
 * says why above the empty picker. /plan and /saved had no render test; these render both pages with
 * a book of sample names, of no names, and of a live one, and read what they draw.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData } from '@/types/scanner';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const book = vi.hoisted(() => ({ data: null as unknown as DashboardData, constraints: null as null | Record<string, unknown> }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => book.data }));
vi.mock('@/lib/ai/user-context', () => ({ getUserConstraints: async () => book.constraints }));
// A practice account worth $50,000: the plan must never count it as the reader's own.
vi.mock('@/lib/trading/paper-account-repo', () => ({
  getPaperAccountSummaryAuthAware: async () => ({ positions: [{ symbol: 'PRAC1', marketValue: 50000 }] }),
}));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => '/plan' }));

import PlanPage from '@/app/plan/page';
import SavedPage from '@/app/saved/page';

const [first, second] = demoDashboardData.signals;
const live = { ...first, symbol: 'LIVE1', companyName: 'Live One', close: 40, score: 61, sample: false };
const sample = { ...second, symbol: 'SAMP1', companyName: 'Sample One', close: 25, score: 48, sample: true };
const withSignals = (signals: DashboardData['signals']): DashboardData => ({ ...demoDashboardData, mode: 'solo', signals, portfolio: [], watchlist: [] });

beforeEach(() => {
  installMemoryStorage();
  book.constraints = null;
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('/plan', () => {
  it('says why the list is empty when every name is a sample', async () => {
    book.data = withSignals([sample]);
    const { container } = render(await PlanPage({}));
    expect(container.querySelector('[data-plan-empty]')?.textContent).toBe(
      'The list is empty because the available prices are samples. You can type a ticker and enter your own price.',
    );
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
    // As drawn, the title carries the Sample tag when the scan is sample data.
    expect(screen.getByText('Sample')).toBeTruthy();
    expect(screen.queryByText('SAMP1')).toBeNull();
    // On this device with no saved currency, a typed ASX name is planned in its own currency, never
    // US dollars by default, against an example account that says so.
    fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: 'bhp.ax' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan it' }));
    expect(screen.getByLabelText(/^Price you would buy at/).getAttribute('placeholder')).toBe('Type a price in AUD');
    expect(screen.getByText('Add your cash to size against it.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Your money, in setup' }).getAttribute('href')).toBe('/onboarding?beat=capital&only=1');
  });

  it('says the cash and currency could not be loaded, and opens on no example amount', async () => {
    book.data = { ...withSignals([live]), mode: 'supabase' };
    book.constraints = { unread: true };
    const { container } = render(await PlanPage({}));
    expect(container.textContent).toContain('could not load your cash and currency');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByLabelText('Ticker or company')).toBeNull();
  });

  it('says why when no name is scored at all', async () => {
    book.data = withSignals([]);
    const { container } = render(await PlanPage({}));
    expect(container.querySelector('[data-plan-empty]')?.textContent).toBe(
      'The list has no scored names with a price yet. You can type a ticker and enter your own price.',
    );
  });

  it('lists a scored name and says nothing about an empty list', async () => {
    book.data = withSignals([live, sample]);
    const { container } = render(await PlanPage({}));
    expect(container.querySelector('[data-plan-empty]')).toBeNull();
    expect(screen.getByRole('button', { name: /Change ticker, currently LIVE1/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Change ticker/ }));
    expect(screen.getByRole('button', { name: /^LIVE1/ })).toBeTruthy();
    expect(screen.queryByText('SAMP1')).toBeNull();
  });
});

// A visitor on Look around, as Production serves one: mode 'supabase', lookAround true, an empty portfolio. What
// they hold, their cash and their limit are kept on their device, and the plan and its check read them there.
describe('/plan for a visitor on Look around', () => {
  it('leads with the names kept on the device and checks a trade against the holdings kept there', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    const other = { ...live, symbol: 'LIVE2', companyName: 'Live Two', close: 20 };
    book.data = { ...withSignals([live, other]), mode: 'supabase', lookAround: true };
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'no', portfolioCount: 1, watchlistCount: 0, capital: { cashAvailable: 9200, baseCurrency: 'USD', maxPositionSizePct: 10 } });
    saveLocalHoldings([{ symbol: 'LIVE1', quantity: 20, averageBuyPrice: 30 }]);
    render(await PlanPage({}));
    expect(within(screen.getByRole('region', { name: 'Your names' })).getByRole('button', { name: /^LIVE1/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^LIVE1/ }));
    // $9,200 cash and 20 shares at the $40 close: a $10,000 account, 8% of it in LIVE1 already.
    const check = within(screen.getByRole('region', { name: 'Check this trade first' }));
    expect(check.getByText('LIVE1 in your account').nextElementSibling?.textContent).toBe('8.0% to 18.0%');
    expect(check.getByRole('img', { name: 'LIVE1 in your account: 8.0% to 18.0%, your limit 10%' })).toBeTruthy();
    expect(screen.getByText('Over your 10% limit')).toBeTruthy();
  });
});

// Walk, 21 Dec: the list stopped at 80 names, so the 19 lowest-scored of 99 were missing with no word, NVDA among them.
describe('/plan with a long scan list', () => {
  it('lists every scored name, and the lowest-scored one brings its own price', async () => {
    const many = Array.from({ length: 99 }, (_, i) => ({ ...live, symbol: `N${i + 1}`, companyName: `Name ${i + 1}`, score: 99 - i, close: 100 + i }));
    book.data = withSignals(many);
    render(await PlanPage({ searchParams: Promise.resolve({ names: 'all' }) }));
    expect(screen.getByText('99 names')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: 'N99' } });
    expect(screen.queryByText(/Use your own price/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^N99/ }));
    expect((screen.getByLabelText(/^Price you would buy at/) as HTMLInputElement).value).toBe('198');
  });
});

// 20 Dec ruling: the account is the whole account, cash plus the reader's own holdings.
describe('/plan account size, signed in', () => {
  const held = { ...demoDashboardData.portfolio[0], symbol: 'HELD1', currency: 'USD', quantity: 100, marketValue: 9000, retired: false };
  const signedIn = (portfolio: DashboardData['portfolio']): DashboardData => ({ ...withSignals([live]), mode: 'supabase', baseCurrency: 'USD', cashAvailable: 1000, portfolio });
  const limits = () => screen.getByRole('button', { name: /^Your limits/ }).textContent ?? '';
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
  });

  it('is the cash on file plus the reader\'s own holdings, never the practice account', async () => {
    book.constraints = { cashAvailable: 1000, baseCurrency: 'USD', maxPositionSizePct: 20 };
    book.data = signedIn([held]);
    render(await PlanPage({}));
    expect(limits()).toContain('$10,000 account · 1% at risk · 20% in one name');
    expect(screen.queryByText('Add your cash to size against it.')).toBeNull();
    // $1,000 of cash buys 25 shares at $40 at most: the plan never spends what is already held.
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '39.9' } });
    expect(screen.getByText('25 shares')).toBeTruthy();
    fireEvent.click(screen.getByText('More'));
    expect(screen.getByText('Invested across your book, after').parentElement?.lastElementChild?.textContent).toBe('100%');
  });

  it('says under the account box when a holding has no price, and counts none of the holdings', async () => {
    book.constraints = { cashAvailable: 1000, baseCurrency: 'USD', maxPositionSizePct: 20 };
    const unpriced = { ...held, symbol: 'NOPRICE1', marketValue: Number.NaN };
    book.data = signedIn([held, unpriced]);
    render(await PlanPage({}));
    // The $9,000 held is not counted either: with one holding unvalued the book's worth is unknown.
    expect(limits()).toContain('$1,000 account');
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    expect(screen.getByText('Your holdings are left out: one could not be valued.')).toBeTruthy();
  });

  it('uses the example amount and counts only this plan when no cash is on file', async () => {
    book.constraints = { cashAvailable: null, baseCurrency: 'USD' };
    book.data = signedIn([held]);
    render(await PlanPage({}));
    expect(limits()).toContain('$5,000 example account');
    expect(screen.getByText('Add your cash to size against it.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '36' } });
    // $50 at risk and a $4 fall to the stop. 10 shares lose $40, $6 of brokerage and $2.08 of slippage: $48.08.
    // 11 would lose $44, $6 and $2.29: $52.29, over the limit. The $9,000 held is not set against the example.
    expect(screen.getByText('10 shares')).toBeTruthy();
    expect(screen.queryByText(/Invested across your book/)).toBeNull();
    expect(screen.queryByText(/counting what you hold/)).toBeNull();
  });

  it('says to set the currency when cash is saved without one', async () => {
    book.constraints = { cashAvailable: 1000, baseCurrency: null };
    book.data = { ...signedIn([held]), baseCurrency: null };
    render(await PlanPage({}));
    expect(screen.getByText('Set your currency to size against your cash.')).toBeTruthy();
    expect(limits()).toContain('$5,000 example account');
  });
});

describe('/saved', () => {
  // The Monday after the closes below: a day name is only used within a week.
  beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-14T02:00:00Z'), toFake: ['Date'] }));
  afterEach(() => void vi.useRealTimers());

  it('shows the price and score now for a scored name and none for a sample one', async () => {
    window.localStorage.setItem(
      'lyra.researchQueue.v1',
      JSON.stringify([
        { symbol: 'LIVE1', kind: 'ticker', label: 'Live One', savedAt: '2026-12-01T00:00:00Z', savedScore: 50 },
        { symbol: 'SAMP1', kind: 'ticker', label: 'Sample One', savedAt: '2026-12-01T00:00:00Z', savedScore: 40 },
      ]),
    );
    book.data = withSignals([live, sample]);
    render(await SavedPage());
    expect(screen.getByRole('heading', { level: 1, name: 'Saved' })).toBeTruthy();
    const liveRow = (await screen.findByRole('link', { name: 'LIVE1' })).closest('li') as HTMLElement;
    const sampleRow = screen.getByRole('link', { name: 'SAMP1' }).closest('li') as HTMLElement;
    // The row leads with the price; the score now is in the opened row, beside that price.
    expect(liveRow.textContent).toContain('$40.00');
    expect(liveRow.textContent).not.toContain('Score 61');
    const now = within(liveRow).getByText('score 61 · US$40.00');
    expect(now.closest('[hidden]')).not.toBeNull();
    fireEvent.click(within(liveRow).getByRole('button', { name: 'LIVE1 details' }));
    expect(now.closest('[hidden]')).toBeNull();
    expect(liveRow.textContent).toContain('score +11');
    // A sample close is not the current price: no price, no move and no score for that name.
    expect(sampleRow.textContent).not.toContain('Score 48');
    expect(sampleRow.textContent).not.toContain('score 48');
    expect(sampleRow.textContent).not.toContain('$25.00');
    expect(sampleRow.textContent).toContain('score n/a');
    expect(screen.queryByText(/improved/)).toBeNull();
  });

  it('for a visitor on Look around, a stored scan row with no day change says the move was not read', async () => {
    window.localStorage.setItem(
      'lyra.researchQueue.v1',
      JSON.stringify([
        { symbol: 'LIVE1', kind: 'ticker', label: 'Live One', savedAt: '2026-12-01T00:00:00Z', savedScore: 50 },
        { symbol: 'MOVE1', kind: 'ticker', label: 'Move One', savedAt: '2026-12-01T00:00:00Z', savedScore: 50 },
      ]),
    );
    // As Production serves a visitor: mode 'supabase', an empty portfolio, scan rows as stored.
    const stored = { ...live, priceChange1d: Number.NaN, priceDay: '2026-12-11', priceFinal: true };
    const moved = { ...live, symbol: 'MOVE1', companyName: 'Move One', close: 52.5, priceChange1d: -1.2, priceDay: '2026-12-11', priceFinal: true };
    book.data = { ...withSignals([stored, moved]), mode: 'supabase', lookAround: true };
    render(await SavedPage());
    const noMove = (await screen.findByRole('link', { name: 'LIVE1' })).closest('li') as HTMLElement;
    expect(noMove.textContent).toContain('$40.00');
    expect(noMove.textContent).toContain('Move not read');
    expect(noMove.textContent).not.toMatch(/0\.0%/);
    const fell = screen.getByRole('link', { name: 'MOVE1' }).closest('li') as HTMLElement;
    expect(fell.textContent).toContain('$52.50');
    expect(fell.textContent).toContain('-1.2% on Friday');
  });
});
