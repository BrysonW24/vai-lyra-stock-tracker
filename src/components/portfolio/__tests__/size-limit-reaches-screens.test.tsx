// @vitest-environment jsdom
/** The reader's own limit reaches both screens that hold a name to it: the trade check on Portfolio and Needs you on Home. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortfolioView } from '@/components/portfolio/PortfolioView';
import { NextForYou } from '@/components/simple/NextForYou';
import { addLocalHolding } from '@/lib/local-portfolio';
import { saveOnboardingSummary, type OnboardingSummary } from '@/lib/onboarding-summary';
import type { DashboardData, PortfolioHolding } from '@/types/scanner';
import { handOver } from '@/lib/hand-over';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
// A site with accounts, unless a test says Solo.
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => true,
}));
vi.mock('@/components/portfolio/AddHoldingForm', () => ({ AddHoldingForm: () => null }));
// One object, as the real hook keeps it: Portfolio reads its holdings again when the quotes change, so a new one on each draw never settles.
vi.mock('@/lib/use-solo-quotes', () => {
  const none = {};
  const priced = Object.fromEntries(
    ['NVDA', 'AMD', 'MSFT', 'AAPL', 'GOOG', 'META'].map((symbol) => [symbol, { price: symbol === 'NVDA' ? 150 : 170, currency: 'USD', asOf: '2026-12-23T21:00:00Z', splitsRead: 'ok' }]),
  );
  return { useSoloQuotes: (_signals: unknown, solo: boolean) => (solo ? priced : none) };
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
  handOver('trade-check', 'NVDA');
  window.history.replaceState(null, '', '/portfolio#check-buy');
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

  it('uses the setup answer on this device in Solo', async () => {
    answered(10);
    for (const { symbol } of book) addLocalHolding({ symbol, quantity: 10, averageBuyPrice: 100 });
    expect(await checked({ mode: 'solo', generatedFrom: 'demo', portfolio: [] })).toContain('over the 10% you chose');
  });

  it('uses the setup answer on this device for a visitor on Look around, as Production serves them', async () => {
    answered(10);
    for (const { symbol } of book) addLocalHolding({ symbol, quantity: 10, averageBuyPrice: 100 });
    expect(await checked({ lookAround: true, portfolio: [] })).toContain('over the 10% you chose');
  });
});

describe('Needs a look on Portfolio', () => {
  it('checks two currencies at the rate the page has read', async () => {
    const two = [holding('NVDA', 1500, Number.NaN), { ...holding('CBA.AX', 1500, Number.NaN), currency: 'AUD' }] as PortfolioHolding[];
    render(<PortfolioView data={data({ portfolio: two, fx: { asOf: '24 Dec', usdPer: { AUD: 0.5 } } })} limits={{ riskComfort: null, maxPositionPct: 50 }} />);
    expect(await screen.findByText('NVDA is 67% of your portfolio')).toBeTruthy();
    expect(screen.queryByText('CBA.AX is 33% of your portfolio')).toBeNull();
  });
});

describe('Next for you on Home', () => {
  const home = (mode: 'solo' | 'supabase', maxPositionPct: number | null) =>
    render(<NextForYou place={mode === 'solo' ? 'solo' : 'account'} reader="r" away={[]} events={[]} calendarSource="live" mode={mode} maxPositionPct={maxPositionPct} holdings={book} watchlist={[]} watchedSymbols={[]} signals={[]} nowIso="2026-12-24T03:00:00Z" />).container.textContent;

  it('holds the same holding to the number it is handed, on an account and in Solo', () => {
    expect(home('supabase', 10)).toMatch(/AMD is 17% of your portfolioAbove your limit of 10% in one name/);
    cleanup();
    expect(home('solo', 10)).toMatch(/AMD is 17% of your portfolioAbove your limit of 10% in one name/);
  });

  it('says nothing about it when none was saved, whatever this device holds', () => {
    answered(10);
    expect(home('supabase', null)).not.toContain('limit of 10%');
  });
});
