// @vitest-environment jsdom
/** The reader's own limit reaches both screens that hold a name to it: the trade check on Portfolio and Needs you on Home. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { SimpleNeedsYou } from '@/components/simple/SimpleNeedsYou';
import { saveOnboardingSummary, type OnboardingSummary } from '@/lib/onboarding-summary';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
// A site with accounts: without one there is no visitor, only this device's own book.
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
// One object, as the real hook keeps it: Portfolio reads its holdings again when the quotes change, so a new one on each draw never settles.
vi.mock('@/lib/use-solo-quotes', () => {
  const quotes = {};
  return { useSoloQuotes: () => quotes };
});

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ audPerUsd: 1.5 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const holding = (symbol: string, marketValue: number, portfolioWeight: number) =>
  ({
    symbol, quantity: 10, averagePrice: marketValue / 10, currentPrice: marketValue / 10, marketValue, unrealisedPnl: 0,
    unrealisedPnlPercent: 0, portfolioWeight, signalScore: 50, scoreDelta: 0, signalStatus: 'no_signal',
    actionState: 'hold', rsi: 50, macdState: 'flat', riskState: 'neutral', currency: 'USD', priceAsOf: '2026-12-23T05:00:00Z',
    explanation: { action: 'hold', triggeredBecause: [], missingConfirmation: [], riskNotes: [] },
  }) as unknown as PortfolioHolding;
// NVDA is 15% of the book: under Lyra's 20%, over a reader's own 10%.
const book = [holding('NVDA', 1500, 15), ...['AMD', 'MSFT', 'AAPL', 'GOOG', 'META'].map((symbol) => holding(symbol, 1700, 17))];
const data = (over: Partial<DashboardData>) =>
  ({ generatedFrom: 'supabase', mode: 'supabase', portfolio: book, watchlist: [], signals: [], latestRun: { timeframe: '1h' }, ...over }) as unknown as DashboardData;
const answered = (maxPositionSizePct: number) =>
  saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { maxPositionSizePct } } as unknown as OnboardingSummary);

/** One share more of NVDA, checked from the link: still about 15% to 16% of the book. */
async function checked(over: Partial<DashboardData>) {
  window.history.replaceState(null, '', '/portfolio#check-buy-NVDA');
  render(<PortfolioView data={data(over)} />);
  fireEvent.change(await screen.findByLabelText('Shares'), { target: { value: '1' } });
  return (await screen.findByRole('region', { name: 'What this trade would do' })).textContent;
}

describe('the trade check on Portfolio', () => {
  it('uses the number saved in the account', async () => {
    expect(await checked({ maxPositionPct: 10 })).toContain('over the 10% you chose');
  });

  it('uses 20% for an account with none saved, whatever this device holds', async () => {
    answered(10);
    expect(await checked({})).not.toMatch(/one name/);
  });

  it('uses the setup answer on this device for a visitor looking around', async () => {
    answered(10);
    expect(await checked({ mode: 'demo', generatedFrom: 'sample' })).toContain('over the 10% you chose');
  });
});

describe('Needs you on Home, for the same visitor', () => {
  const home = () => <SimpleNeedsYou mode="demo" holdings={book} watchlist={[]} watchedSymbols={[]} signals={[]} nowIso="2026-12-24T03:00:00Z" />;

  it('says the holding is over the same limit, and takes a new answer at once', () => {
    const { container } = render(home());
    expect(container.textContent).not.toContain('10% limit');
    act(() => void answered(10));
    expect(container.textContent).toMatch(/NVDA is 15% of your holdings, above your 10% limit\./);
  });
});
