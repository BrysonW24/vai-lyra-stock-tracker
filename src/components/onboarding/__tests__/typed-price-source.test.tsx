// @vitest-environment jsdom
/** A holding typed in while joining says where its price came from and its day. The holdings and prices are made up. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { LocalQuotes } from '@/lib/local-dashboard';
import { createInitialOnboardingState, type OnboardingState } from '@/lib/onboarding';
import { OWN_AT } from '@/lib/onboarding-beat';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const live = vi.hoisted(() => ({ quotes: {} as LocalQuotes }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true, createSupabaseBrowserClient: () => null }));
vi.mock('@/lib/use-solo-quotes', () => ({ readHoldings: async () => ({ rows: [], quotes: live.quotes }) }));

import { JoinSteps } from '../JoinSteps';

const WES = { valid: true, symbol: 'WES.AX', name: 'Wesfarmers', price: 45.1, currency: 'AUD', exchange: 'ASX', asOf: null, sessionDate: '2026-12-09', source: 'EODHD · ASX' };
const NVDA = { symbol: 'NVDA', name: 'NVIDIA', lastPrice: 182.4, currency: 'USD', priceAsOf: '2026-12-09T21:00:00Z', priceSource: 'Yahoo Finance' };

let now: OnboardingState;
beforeEach(() => {
  installMemoryStorage();
  live.quotes = {};
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.stubGlobal('fetch', async (url: string) => Response.json(String(url).includes('ticker-lookup') ? WES : {}));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Setup({ portfolio }: { portfolio: OnboardingState['portfolio'] }) {
  const [state, setState] = useState<OnboardingState>({ ...createInitialOnboardingState('full_setup'), firstQuestion: OWN_AT, portfolio, typedHere: portfolio.map(({ symbol }) => symbol) });
  now = state;
  return (
    <JoinSteps state={state} update={setState} held={new Set()} saved={() => false} account busy={false}
      saveHoldings={async () => true} fileSaved={() => {}} finish={() => {}} />
  );
}
const card = () => screen.getByRole('region', { name: 'What you typed' }).textContent?.replace(/\u00a0/g, ' ') ?? '';

it('gives the day and the source of the price it was added with, and keeps both with the holding', async () => {
  render(<Setup portfolio={[]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Type a holding' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Ticker or company name' }), { target: { value: 'WES.AX' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  // A close with no time has its trading day, said as written.
  await waitFor(() => expect(card()).toContain('as of 9 Dec'));
  expect(card()).toContain('Prices: EODHD · ASX');
  expect(now.portfolio[0]).toMatchObject({ symbol: 'WES.AX', lastPrice: 45.1, priceSessionDate: '2026-12-09', priceSource: 'EODHD · ASX' });
});

it('names every source once, and the day at the exchange, not in Sydney', async () => {
  render(<Setup portfolio={[NVDA, { symbol: 'WES.AX', lastPrice: 45.1, currency: 'AUD', priceSessionDate: '2026-12-08', priceSource: 'EODHD · ASX' }]} />);
  expect(card()).toContain('Prices: Yahoo Finance and EODHD · ASX');
  expect(card()).toContain('as of 9 Dec');
  expect(card()).toContain('as of 8 Dec');
});

it('names the source and day of the price it shows once a newer one is read, not of the one it was added with', async () => {
  live.quotes = { NVDA: { price: 190, currency: 'USD', sessionDate: '2026-12-10', source: 'EODHD · US' } };
  render(<Setup portfolio={[NVDA]} />);
  await waitFor(() => expect(card()).toContain('190'));
  expect(card()).toContain('Prices: EODHD · US');
  expect(card()).toContain('as of 10 Dec');
  expect(card()).not.toContain('Yahoo Finance');
});

it('says a price with no day has none, and names no source where there is no price', () => {
  render(<Setup portfolio={[{ ...NVDA, priceAsOf: undefined }]} />);
  expect(card()).toContain('Day not known');
  cleanup();
  render(<Setup portfolio={[{ symbol: 'NVDA', name: 'NVIDIA' }]} />);
  expect(card()).toContain('No price');
  expect(card()).not.toMatch(/Prices:|Day not known/);
});
