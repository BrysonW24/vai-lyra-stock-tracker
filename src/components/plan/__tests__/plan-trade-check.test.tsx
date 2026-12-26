// @vitest-environment jsdom
/**
 * Goal F7: the check before any planned trade, as mockups/desk-plan-check-v3b.html draws it. Under the plan's
 * price line: how much of the account the name would be once what is already held counts, as a bar against
 * the reader's limit, and the day the shares reach 12 months, as a short line. The price that covers the
 * cost is the tick on the plan's line. It is a check: nothing here logs or places anything.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { planSizeCheck, TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { takeHandOver } from '@/lib/hand-over';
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
  render(<TradePlanCard symbols={names} defaultAccountSize={20000} baseCurrency="USD" defaultMaxPositionPct={10} hasCapitalOnFile heldValue={0} heldByName={{}} heldNames={[]} {...over} />);
const pick = (symbol = 'KESTR') => fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + symbol) }));
const check = () => within(screen.getByRole('region', { name: 'Check this trade first' }));
/** The size as the card says it: the figure beside the label, then what a screen reader hears for the bar. */
const size = (label: string) => [check().getByText(label).nextElementSibling?.textContent, check().getByRole('img', { name: new RegExp('^' + label) }).getAttribute('aria-label')];
/** How much of the track each fill of the size bar takes, by name. The track runs to twice the limit. */
const fills = () => Object.fromEntries(Array.from(document.querySelectorAll<HTMLElement>('[data-range-fill]'), (fill) => [fill.dataset.rangeFill, fill.style.width]));
/** The words under the size bar: the key, or why there is no bar. */
const underBar = () => Array.from(document.querySelectorAll('[data-range-bar] p span.inline-flex, [data-range-bar] + p'), (part) => part.textContent);
const taxLine = () => check().getByRole('img', { name: /you reach 12 months held on/ }).getAttribute('aria-label');
const planLine = () => document.querySelector('[data-plan-line]');
/** All a screen reader hears of the plan's picture. The keys under it are plain text. */
const planHeard = () => planLine()?.querySelector('[role="img"]')?.getAttribute('aria-label');
const stopAt = (price: string) => fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: price } });
const at = (instant: string) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(instant));
};

describe('the check before a planned trade', () => {
  it('draws the size against the limit and the tax date under the plan', () => {
    at('2026-12-24T03:00:00Z');
    card();
    pick();
    // 10% of $20,000 at $100 a share: 20 shares, $2,000.
    expect(screen.getByText('20 shares')).toBeTruthy();
    expect(size('KESTR in your account')).toEqual(['10.0%', 'KESTR in your account: 10.0%, your limit 10%']);
    // The track runs to twice the limit, so 10% fills half of it, up to the mark.
    expect(fills()).toEqual({ 'This trade': '50%' });
    expect(document.querySelector<HTMLElement>('[data-range-mark]')?.style.left).toBe('50%');
    // One fill needs no key: only the mark is named.
    expect(underBar()).toEqual(['Limit 10%']);
    expect(check().getByText('12 months held')).toBeTruthy();
    expect(taxLine()).toBe('Bought today, you reach 12 months held on 24 Dec 2027');
    // Bought before the rule changes on 1 July 2027: the discount is promised only for gain made before it.
    expect(check().getByText('After 12 months, the 50% capital gains tax discount can apply to gain made before 1 July 2027.')).toBeTruthy();
    expect(check().getByText('Gain made from 1 July 2027 gets no discount: the cost is adjusted for inflation instead.')).toBeTruthy();
    // Where it was read and who to ask, a sentence to a line.
    expect(check().getByText(/^Source: Australian Taxation Office.*updated 18 Dec 2026\.$/)).toBeTruthy();
    expect(check().getByText('For Australian residents.')).toBeTruthy();
    expect(check().getByText('Lyra is not a tax adviser.')).toBeTruthy();
    expect(check().queryByText(/discount starts/)).toBeNull();
    expect(check().getByText('24 Dec 2027')).toBeTruthy();
    // Nothing of this name is held, so there is no sale to check and no warning about what is held.
    expect(screen.queryByRole('link', { name: /Selling instead\?/ })).toBeNull();
    expect(screen.queryByText(/^Over your/)).toBeNull();
  });

  it('reads the day where Lyra reads days, not on the machine or in GMT', () => {
    // 1:30am on 25 Dec in Sydney, still 24 Dec in GMT.
    at('2026-12-24T14:30:00Z');
    card();
    pick();
    expect(taxLine()).toBe('Bought today, you reach 12 months held on 25 Dec 2027');
  });

  it('promises no discount for a buy on or after 1 July 2027, when the rule has changed', () => {
    // 10am on 1 July 2027 in Sydney.
    at('2027-07-01T00:00:00Z');
    card();
    pick();
    expect(taxLine()).toBe('Bought today, you reach 12 months held on 1 Jul 2028');
    expect(check().getByText('Shares bought from 1 July 2027 get no 50% capital gains tax discount.')).toBeTruthy();
    expect(check().getByText('After 12 months, their cost is adjusted for inflation instead.')).toBeTruthy();
    expect(check().queryByText(/can apply/)).toBeNull();
  });

  it('counts shares of the name already held, and says when that takes it over the limit', () => {
    card({ heldValue: 5600, heldByName: { KESTR: 1600, MARLO: 4000 }, heldNames: ['KESTR', 'MARLO'] });
    pick();
    stopAt('95');
    // $1,600 held and $2,000 planned, of $20,000.
    expect(size('KESTR in your account')).toEqual(['8.0% to 18.0%', 'KESTR in your account: 8.0% to 18.0%, your limit 10%']);
    // Held to 40% of the track, this trade the next 50%: past the mark at the middle.
    expect(fills()).toEqual({ Held: '40%', 'This trade': '50%' });
    expect(underBar()).toEqual(['Held', 'This trade', 'Limit 10%']);
    expect(screen.getByText('Over your 10% limit')).toBeTruthy();
    // The plan was also held to the limit: both are said, one as the tag and the other behind More.
    expect(screen.getByText('Held to your 10% limit')).toBeTruthy();
    // A sale of a held name is checked on Portfolio, where its own tax date is. It sits in More.
    const more = within(screen.getByRole('region', { name: 'Plan figures' }));
    const sell = more.getByRole('link', { name: /Selling instead\?/ });
    expect(sell.getAttribute('href')).toBe('/portfolio#check-sell');
    // The row's own box, so the line above it is drawn.
    expect(sell.parentElement!.classList.contains('contents')).toBe(false);
    document.addEventListener('click', (event) => event.preventDefault(), { capture: true, once: true });
    fireEvent.click(sell);
    expect(takeHandOver('trade-check')).toBe('KESTR');
  });

  it('follows the limit the reader types', () => {
    card({ heldValue: 1600, heldByName: { KESTR: 1600 }, heldNames: ['KESTR'] });
    pick();
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    fireEvent.change(screen.getByLabelText(/^Most in one name/), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    stopAt('95.8');
    // 1% of $20,000 at risk, $4.20 a share to the stop and $0.72 of costs: 40 shares, $4,000, inside 25% until what is held counts.
    expect(screen.getByText('40 shares')).toBeTruthy();
    expect(size('KESTR in your account')).toEqual(['8.0% to 28.0%', 'KESTR in your account: 8.0% to 28.0%, your limit 25%']);
    // Of a track that now runs to 50%: 8% is 16% of it, the 20% planned is 40%.
    expect(fills()).toEqual({ Held: '16%', 'This trade': '40%' });
    expect(underBar()).toEqual(['Held', 'This trade', 'Limit 25%']);
    expect(screen.queryByText(/^Held to your/)).toBeNull();
    expect(screen.getByText('Over your 25% limit')).toBeTruthy();
  });

  it('stops the bar at the end of the track when the name is far past the limit', () => {
    card({ heldValue: 5000, heldByName: { KESTR: 5000 }, heldNames: ['KESTR'] });
    pick();
    // $5,000 held is 25% of the account, past the end of a track that runs to 20%.
    expect(size('KESTR in your account')[0]).toBe('25.0% to 35.0%');
    expect(fills()).toEqual({ Held: '100%', 'This trade': '0%' });
  });

  it('says the share is not known, with an empty bar, when the book could not be valued in full', () => {
    card({ heldValue: undefined, heldByName: {}, heldNames: ['MARLO'], unvaluedHoldings: 1 });
    pick();
    expect(size('KESTR in your account')).toEqual(['Not known', 'KESTR in your account: not known']);
    expect(fills()).toEqual({});
    expect(document.querySelector('[data-range-mark]')).toBeNull();
    expect(underBar()).toEqual(['Could not be valued']);
    expect(screen.queryByText(/^Over your/)).toBeNull();
  });

  it('counts no holding against the example amount, and says the account is an example', () => {
    card({ hasCapitalOnFile: false, defaultAccountSize: 5000, heldValue: undefined, heldByName: undefined, heldNames: [] });
    pick();
    // 10% of the example $5,000 at $100 a share: 5 shares.
    expect(size('KESTR in the example account')).toEqual(['10.0%', 'KESTR in the example account: 10.0%, your limit 10%']);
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
    expect(size('KESTR in your account')[0]).toBe('8.0% to 18.0%');
    expect(fills()).toEqual({ Held: '40%', 'This trade': '50%' });
    expect(screen.getByText('Over your 10% limit')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Selling instead\?/ })).toBeTruthy();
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
    expect(size('KESTR in the example account')[0]).toBe('10.0%');
    typeAccount('20000');
    // 16 KESTR at its $100 close is $1,600 held; $2,000 planned; of the $20,000 typed.
    expect(size('KESTR in your account')[0]).toBe('8.0% to 18.0%');
    expect(screen.getByText('Over your 10% limit')).toBeTruthy();
  });

  it('for an account with holdings and no cash on file, says a held name is not known, never the purchase alone', () => {
    card({ hasCapitalOnFile: false, defaultAccountSize: 5000, heldValue: undefined, heldByName: {}, heldNames: ['KESTR'] });
    pick();
    typeAccount('20000');
    expect(size('KESTR in your account')[0]).toBe('Not known');
    expect(underBar()).toEqual(['Needs your cash in setup']);
    expect(screen.queryByText(/^Over your/)).toBeNull();
  });

  it('with a typed account and no cash on file, a name that is not held is the purchase alone', () => {
    card({ hasCapitalOnFile: false, defaultAccountSize: 5000, heldValue: undefined, heldByName: {}, heldNames: ['MARLO'] });
    pick();
    typeAccount('20000');
    expect(size('KESTR in your account')[0]).toBe('10.0%');
    expect(fills()).toEqual({ 'This trade': '50%' });
  });

  it('is gone with the size when no share fits', () => {
    card({ defaultAccountSize: 500 });
    pick();
    expect(screen.getByText('No whole share fits.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Check this trade first' })).toBeNull();
    expect(planLine()).toBeNull();
  });
});

describe('the plan as one price line', () => {
  const targetAt = (price: string) => fireEvent.change(screen.getByLabelText(/^Hope to sell at/), { target: { value: price } });
  const side = (name: string) => planLine()?.querySelector<HTMLElement>(`[data-plan-side="${name}"]`);
  const dots = () => Array.from(planLine()?.querySelectorAll<HTMLElement>('[data-plan-dot]') ?? [], (dot) => [dot.dataset.planDot, dot.style.left]);
  const money = /^[-+]US\$[\d,]+\.\d\d$/;

  it('puts the stop, the buy and the target in their true places, with the loss and the gain on their sides', () => {
    card();
    pick();
    stopAt('95');
    targetAt('115');
    // $95 to $115: the $100 buy is a quarter of the way along.
    expect(dots()).toEqual([['stop', '0%'], ['buy', '25%'], ['target', '100%']]);
    expect(side('loss')?.style.width).toBe('25%');
    expect(side('gain')?.style.width).toBe('75%');
    // The gain has room for its figure. The loss side is too narrow, so its figure is under the picture.
    expect(side('gain')?.textContent).toMatch(money);
    expect(side('gain')?.textContent?.startsWith('+')).toBe(true);
    expect(side('loss')?.textContent).toBe('');
    expect(planLine()?.querySelector('[data-plan-key="loss"]')?.textContent).toMatch(/^-US\$[\d,]+\.\d\d at the stop$/);
    expect(planHeard()).toMatch(/^Stop US\$95\.00, buy US\$100\.00, target US\$115\.00\. If the stop is hit -US\$[\d,.]+\d, at the target \+US\$[\d,.]+\d\.$/);
  });

  it('prints the loss in its side when the side has room', () => {
    card();
    pick();
    stopAt('95');
    targetAt('110');
    // $95 to $110: the buy is a third of the way along.
    expect(side('loss')?.textContent).toMatch(/^-US\$/);
    expect(planLine()?.querySelector('[data-plan-key="loss"]')).toBeNull();
  });

  it('is never green at a target that costs use up', () => {
    card();
    pick();
    stopAt('95');
    targetAt('100.01');
    // One cent a share does not cover buying and selling, so the figure at the target is a loss.
    const target = planLine()?.querySelector('[data-plan-key="gain"]');
    expect(target?.textContent).toMatch(/^-US\$[\d,]+\.\d\d at the target$/);
    expect(planLine()?.innerHTML).not.toContain('positive');
  });

  it('marks the price that covers the cost of buying and selling, just past the buy', () => {
    card();
    pick();
    stopAt('95');
    targetAt('115');
    const tick = Number.parseFloat(planLine()?.querySelector<HTMLElement>('[data-plan-costs]')?.style.left ?? '');
    expect(tick).toBeGreaterThan(25);
    expect(tick).toBeLessThan(30);
    expect(planLine()?.querySelector('[data-plan-key="costs"]')?.textContent).toMatch(/^Costs covered: US\$100\.\d\d$/);
  });

  it('with no stop and no target, holds only the buy price and shades nothing', () => {
    card();
    pick();
    expect(dots()).toEqual([['buy', '50%']]);
    expect(side('loss')).toBeNull();
    expect(side('gain')).toBeNull();
    expect(planHeard()).toBe('Buy US$100.00.');
  });

  it('with a stop and no target, shades the loss and leaves the other side plain', () => {
    card();
    pick();
    stopAt('95');
    // The line runs as far past the buy as the stop is before it.
    expect(dots()).toEqual([['stop', '0%'], ['buy', '50%']]);
    expect(side('loss')?.textContent).toMatch(/^-US\$/);
    expect(side('gain')).toBeNull();
  });

  it('keeps the figures the line replaced one tap down, in More', () => {
    card();
    pick();
    stopAt('95');
    const more = within(screen.getByRole('region', { name: 'Plan figures' }));
    const valueOf = (label: string) => more.getByText(label).parentElement?.lastElementChild?.textContent;
    expect(valueOf('If the stop is hit')).toMatch(/^-US\$[\d,.]+\d\.\d% of the account$/);
    for (const label of ['Cost to buy and sell', 'Brokerage', 'Currency', 'Price slip']) expect(valueOf(label)).toMatch(/^US\$[\d,]+\.\d\d$/);
    expect(more.getByRole('link', { name: /^Average result per trade/ })).toBeTruthy();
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
