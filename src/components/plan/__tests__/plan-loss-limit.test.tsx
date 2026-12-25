// @vitest-environment jsdom
/**
 * Lyra-walk, 25 Dec 2026: NVDA bought at $140 with a stop at $130 and a $5,000 account showed 5 shares and a
 * $53.70 loss, past the page's own 1% limit of $50, with no warning. The true loss was $57.40.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { bareDollars } from '../../../../tests/setup/bare-dollars';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const nvda: PlanSymbolContext = { symbol: 'NVDA', name: 'Nvidia', close: 140, status: 'watchlist_setup', liquidity: 100, outcome: null };
const plan = (account: number) => {
  render(<TradePlanCard symbols={[nvda]} defaultAccountSize={account} baseCurrency="USD" defaultMaxPositionPct={20} hasCapitalOnFile />);
  fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '130' } });
  fireEvent.change(screen.getByLabelText(/^Hope to sell at/), { target: { value: '160' } });
};
const allowPartShares = () => {
  fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
  fireEvent.click(screen.getByLabelText(/Whole shares only/));
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
};
const notice = (headline: string) =>
  Array.from(screen.getByText(headline).closest('[role="status"]')?.querySelectorAll('.block') ?? [], (line) => line.textContent?.replace(/\s+/g, ' '));

describe('the loss on Plan a trade stays inside the limit it is sized to', () => {
  it('gives 4 shares and the whole cost on both sides of the picture', () => {
    plan(5000);
    expect(screen.getByText('4 shares')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Stop US$130.00, buy US$140.00, target US$160.00. If the stop is hit -US$47.12, at the target +US$72.88.' })).toBeTruthy();
    expect(screen.getByText('If the stop is hit').parentElement?.parentElement?.textContent).toContain('0.9% of the account');
  });

  it('fills the limit with part shares, and stops at it', () => {
    plan(5000);
    allowPartShares();
    expect(screen.getByText('4.28 shares')).toBeTruthy();
    expect(screen.getByRole('img', { name: /If the stop is hit -US\$50\.00,/ })).toBeTruthy();
  });

  it('says why when the limit has no room for one share', () => {
    plan(1500);
    expect(notice('No whole share fits.')).toEqual(['No whole share fits.', 'One share would lose US$16.28 at the stop, costs included.', 'Your limit is US$15.00.']);
    expect(screen.queryByText('If the stop is hit')).toBeNull();
  });

  it('says why when the cost alone is over the limit, part shares or not', () => {
    plan(500);
    allowPartShares();
    expect(notice('No share fits.')).toEqual(['No share fits.', 'Buying and selling costs at least US$6.00.', 'Your limit is US$5.00.']);
  });
});

describe('a US price on Plan a trade', () => {
  it('is never a bare "$", in the plan or in what is heard', () => {
    plan(5000);
    expect(screen.getByRole('button', { name: /Change ticker/ }).textContent).toContain('US$140.00');
    expect(bareDollars(document.body)).toEqual([]);
  });

  it('is never a bare "$" when no share fits', () => {
    plan(1500);
    expect(screen.getByText('No whole share fits.')).toBeTruthy();
    expect(bareDollars(document.body)).toEqual([]);
  });
});
