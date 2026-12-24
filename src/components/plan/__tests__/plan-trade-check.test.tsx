// @vitest-environment jsdom
/**
 * Goal F7: the check before any planned trade. Under a plan's figures: what the price must rise to cover
 * its cost, how much of the account the name would be once what is already held counts, and the day the
 * shares reach 12 months. It is a check: nothing here logs or places anything.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { planSizeCheck, TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { saveLocalHoldings } from '@/lib/local-portfolio';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Made-up companies.
const outcome = { winRatePct: 55, avgWinPct: 9, avgLossPct: 5 };
const names: PlanSymbolContext[] = [
  { symbol: 'KESTR', name: 'Kestrel Tools', close: 100, status: 'strong_setup', outcome, provenance: 'illustrative' },
  { symbol: 'MARLO', name: 'Marlow Freight', close: 50, status: 'watchlist_setup', outcome, provenance: 'illustrative' },
];
type CardProps = Parameters<typeof TradePlanCard>[0];
/** An account: $20,000 of cash and holdings on file in US dollars, 10% the most in one name. */
const card = (over: Partial<CardProps> = {}) =>
  render(<TradePlanCard symbols={names} defaultAccountSize={20000} baseCurrency="USD" defaultMaxPositionPct={10} crossCurrencyDefault={false} hasCapitalOnFile heldValue={0} heldByName={{}} heldNames={[]} {...over} />);
const pick = (symbol = 'KESTR') => fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + symbol) }));
const check = () => within(screen.getByRole('region', { name: 'Check this trade first' }));
/** The figure and the small line under it, for the row with this label. */
const row = (label: string) => {
  const value = check().getByText(label).nextElementSibling;
  return Array.from(value?.children.length ? value.children : [value], (part) => part?.textContent);
};
const stopAt = (price: string) => fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: price } });
const at = (instant: string) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(instant));
};

describe('the check before a planned trade', () => {
  it('shows the cost to cover, the size and the tax date under the plan', () => {
    at('2026-12-24T03:00:00Z');
    card();
    pick();
    // 10% of $20,000 at $100 a share: 20 shares, $2,000.
    expect(screen.getByText('20 shares')).toBeTruthy();
    expect(row('Rise needed to cover costs')[0]).toMatch(/^\d+(\.\d+)?%$/);
    expect(row('KESTR in your account')).toEqual(['10.0%', 'Your limit 10%']);
    expect(row('Held 12 months after')).toEqual(['24 Dec 2027', 'if bought today']);
    expect(check().getByText('Shares held over 12 months can get the capital gains tax discount.')).toBeTruthy();
    // Nothing of this name is held, so there is no sale to check and no warning about what is held.
    expect(check().queryByRole('link')).toBeNull();
    expect(screen.queryByText(/With what you hold/)).toBeNull();
  });

  it('reads the day where Lyra reads days, not on the machine or in GMT', () => {
    // 1:30am on 25 Dec in Sydney, still 24 Dec in GMT.
    at('2026-12-24T14:30:00Z');
    card();
    pick();
    expect(row('Held 12 months after')[0]).toBe('25 Dec 2027');
  });

  it('counts shares of the name already held, and says when that takes it over the limit', () => {
    card({ heldValue: 5600, heldByName: { KESTR: 1600, MARLO: 4000 }, heldNames: ['KESTR', 'MARLO'] });
    pick();
    stopAt('95');
    // $1,600 held and $2,000 planned, of $20,000.
    expect(row('KESTR in your account')).toEqual(['8.0% to 18.0%', 'Your limit 10%']);
    expect(screen.getByText('With what you hold, over your 10% limit')).toBeTruthy();
    // The plan was also held to the limit: both are said, one as the tag and the other behind More.
    expect(screen.getByText('Held to your 10% limit')).toBeTruthy();
    // A sale of a held name is checked on Portfolio, where its own tax date is.
    expect(check().getByRole('link', { name: /Selling instead\?/ }).getAttribute('href')).toBe('/portfolio#check-sell-KESTR');
  });

  it('follows the limit the reader types', () => {
    card({ heldValue: 1600, heldByName: { KESTR: 1600 }, heldNames: ['KESTR'] });
    pick();
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    fireEvent.change(screen.getByLabelText(/^Most in one name/), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    stopAt('95');
    // 1% of $20,000 at risk, $5 a share to the stop: 40 shares, $4,000, inside 25% until what is held counts.
    expect(screen.getByText('40 shares')).toBeTruthy();
    expect(row('KESTR in your account')).toEqual(['8.0% to 28.0%', 'Your limit 25%']);
    expect(screen.queryByText(/^Held to your/)).toBeNull();
    expect(screen.getByText('With what you hold, over your 25% limit')).toBeTruthy();
  });

  it('says the share is not known when the book could not be valued in full', () => {
    card({ heldValue: undefined, heldByName: {}, heldNames: ['MARLO'], unvaluedHoldings: 1 });
    pick();
    expect(row('KESTR in your account')).toEqual(['Not known', 'A holding could not be valued']);
    expect(screen.queryByText(/With what you hold/)).toBeNull();
  });

  it('counts no holding against the example amount, and says the account is an example', () => {
    card({ hasCapitalOnFile: false, defaultAccountSize: 5000, heldValue: undefined, heldByName: undefined, heldNames: [] });
    pick();
    // 10% of the example $5,000 at $100 a share: 5 shares.
    expect(row('KESTR in the example account')).toEqual(['10.0%', 'Your limit 10%']);
  });

  it('on this device, counts the holdings kept here: Solo, and a visitor on Look around', () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'no', portfolioCount: 2, watchlistCount: 0, capital: { cashAvailable: 14400, baseCurrency: 'USD', maxPositionSizePct: 10 } });
    saveLocalHoldings([
      { symbol: 'KESTR', quantity: 16, averageBuyPrice: 80 },
      { symbol: 'MARLO', quantity: 80, averageBuyPrice: 40 },
    ]);
    // The server knows none of it: no cash on file, no holdings.
    card({ soloMode: true, hasCapitalOnFile: false, defaultAccountSize: 5000, heldValue: undefined, heldByName: undefined, heldNames: [] });
    act(() => {});
    pick();
    // $14,400 cash, 16 KESTR at its $100 close and 80 MARLO at its $50 close: a $20,000 account.
    expect(row('KESTR in your account')).toEqual(['8.0% to 18.0%', 'Your limit 10%']);
    expect(screen.getByText('With what you hold, over your 10% limit')).toBeTruthy();
    expect(check().getByRole('link', { name: /Selling instead\?/ })).toBeTruthy();
  });

  // lyra-wave10's case: a typed account is "your account", so what is held of the name must count in it.
  const typeAccount = (amount: string) => {
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    fireEvent.change(screen.getByLabelText(/^Account size/), { target: { value: amount } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  };

  it('on this device with no cash saved, counts the name held against the account size the reader types', () => {
    saveLocalHoldings([{ symbol: 'KESTR', quantity: 16, averageBuyPrice: 80 }]);
    card({ soloMode: true, hasCapitalOnFile: false, defaultAccountSize: 5000, heldValue: undefined, heldByName: undefined, heldNames: [] });
    act(() => {});
    pick();
    // The example first: only this plan, and the row says so.
    expect(row('KESTR in the example account')).toEqual(['10.0%', 'Your limit 10%']);
    typeAccount('20000');
    // 16 KESTR at its $100 close is $1,600 held; $2,000 planned; of the $20,000 typed.
    expect(row('KESTR in your account')).toEqual(['8.0% to 18.0%', 'Your limit 10%']);
    expect(screen.getByText('With what you hold, over your 10% limit')).toBeTruthy();
  });

  it('for an account with holdings and no cash on file, says a held name is not known, never the purchase alone', () => {
    card({ hasCapitalOnFile: false, defaultAccountSize: 5000, heldValue: undefined, heldByName: {}, heldNames: ['KESTR'] });
    pick();
    typeAccount('20000');
    expect(row('KESTR in your account')).toEqual(['Not known', 'Needs your cash in setup']);
    expect(screen.queryByText(/With what you hold/)).toBeNull();
  });

  it('with a typed account and no cash on file, a name that is not held is the purchase alone', () => {
    card({ hasCapitalOnFile: false, defaultAccountSize: 5000, heldValue: undefined, heldByName: {}, heldNames: ['MARLO'] });
    pick();
    typeAccount('20000');
    expect(row('KESTR in your account')).toEqual(['10.0%', 'Your limit 10%']);
  });

  it('is gone with the size when no share fits', () => {
    card({ defaultAccountSize: 500 });
    pick();
    expect(screen.getByText('No whole share fits.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Check this trade first' })).toBeNull();
  });
});

describe('planSizeCheck', () => {
  it('is the name before and after, of the whole account', () => {
    expect(planSizeCheck({ positionValue: 2000, heldOfName: 1600, account: 20000, limitPct: 10 })).toEqual({ beforePct: 8, afterPct: 18, over: true });
    expect(planSizeCheck({ positionValue: 2000, heldOfName: 0, account: 20000, limitPct: 10 })).toEqual({ beforePct: 0, afterPct: 10, over: false });
  });

  it('calls it over only when the figure shown is over', () => {
    // 10.04% reads 10.0%: not over a 10% limit. 10.06% reads 10.1%: over.
    expect(planSizeCheck({ positionValue: 2008, heldOfName: 0, account: 20000, limitPct: 10 })?.over).toBe(false);
    expect(planSizeCheck({ positionValue: 2012, heldOfName: 0, account: 20000, limitPct: 10 })?.over).toBe(true);
  });

  it('is not known without what is held, an account or a size', () => {
    expect(planSizeCheck({ positionValue: 2000, heldOfName: undefined, account: 20000, limitPct: 10 })).toBeNull();
    expect(planSizeCheck({ positionValue: 2000, heldOfName: 0, account: 0, limitPct: 10 })).toBeNull();
    expect(planSizeCheck({ positionValue: 0, heldOfName: 0, account: 20000, limitPct: 10 })).toBeNull();
    expect(planSizeCheck({ positionValue: 2000, heldOfName: Number.NaN, account: 20000, limitPct: 10 })).toBeNull();
  });
});
