// @vitest-environment jsdom
/**
 * "Take this to a trade plan" on the position size calculator takes the figures with it. Each test follows the
 * button: it works out a size on the calculator, goes where the button's link goes, and reads the plan's boxes.
 * Before this the link was /plan and the plan started from its own blanks, so every figure was typed twice.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

import { CalculatorsView } from '@/components/calculators/CalculatorsView';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { PLAN_FROM_POSITION_SIZE_HREF, planOpenedFromCalculator, readPlanHandoff, savePlanHandoff, takePlanHandoff } from '@/lib/plan-handoff';

/** This tab's session storage, which is where the figures travel. */
function installSessionStorage() {
  const items = new Map<string, string>();
  Object.defineProperty(window, 'sessionStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, String(value)),
      removeItem: (key: string) => void items.delete(key),
    },
  });
  return items;
}

let kept: Map<string, string>;
beforeEach(() => {
  installMemoryStorage();
  kept = installSessionStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
  window.history.replaceState(null, '', '/calculators');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const outcome = { winRatePct: 55, avgWinPct: 9, avgLossPct: 5 };
const names: PlanSymbolContext[] = [
  { symbol: 'ADBE', name: 'Adobe', close: 420, status: 'watchlist_setup', outcome, provenance: 'illustrative' },
  { symbol: 'AMD', name: 'Advanced Micro Devices', close: 160, status: 'strong_setup', outcome, provenance: 'illustrative' },
];
const plan = (symbols = names) =>
  render(<TradePlanCard symbols={symbols} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile />);
const pick = (symbol: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + symbol) }));
const box = (label: string | RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Work out a size on the calculator, then go where its button goes. */
function takeToPlan(figures: { account: string; risk: string; entry: string; stop: string }, symbols = names) {
  render(<CalculatorsView />);
  fireEvent.click(screen.getByRole('button', { name: /^Position\ssize/ }));
  type('Account', figures.account);
  type('Risk % a trade', figures.risk);
  type('Entry price', figures.entry);
  type('Stop price', figures.stop);
  const address = screen.getByRole('link', { name: 'Take this to a trade plan' }).getAttribute('href')!;
  cleanup();
  window.history.replaceState(null, '', address);
  plan(symbols);
}

describe('Take this to a trade plan', () => {
  it('fills the plan with the account, the risk, the entry and the stop that were worked out', () => {
    takeToPlan({ account: '80000', risk: '2', entry: '40', stop: '36' });
    pick('AMD');
    expect(box('Account size')).toBe('80000');
    expect(box(/^At risk if the stop is hit/)).toBe('2');
    // The calculator's entry, not the company's last close of 160.
    expect(box('Price you would buy at')).toBe('40');
    expect(box(/^Get out at/)).toBe('36');
  });

  it('carries other figures when those are the ones worked out', () => {
    takeToPlan({ account: '25000', risk: '0.5', entry: '412.5', stop: '399' });
    pick('ADBE');
    expect(box('Account size')).toBe('25000');
    expect(box(/^At risk if the stop is hit/)).toBe('0.5');
    expect(box('Price you would buy at')).toBe('412.5');
    expect(box(/^Get out at/)).toBe('399');
  });

  it('fills the boxes at once when the plan is for one company', () => {
    takeToPlan({ account: '80000', risk: '2', entry: '40', stop: '36' }, [names[1]!]);
    expect(box('Account size')).toBe('80000');
    expect(box('Price you would buy at')).toBe('40');
    expect(box(/^Get out at/)).toBe('36');
  });

  it('gives the entry and stop to the first company chosen only: the next starts from its own price', () => {
    takeToPlan({ account: '80000', risk: '2', entry: '40', stop: '36' });
    pick('AMD');
    fireEvent.click(screen.getByRole('button', { name: /^AMD/ }));
    pick('ADBE');
    expect(box('Price you would buy at')).toBe('420.00');
    expect(box(/^Get out at/)).toBe('');
    // The account and the risk are the reader's own, whatever the company.
    expect(box('Account size')).toBe('80000');
    expect(box(/^At risk if the stop is hit/)).toBe('2');
  });

  it('takes the figures once: they are gone from the device after the plan has read them', () => {
    takeToPlan({ account: '80000', risk: '2', entry: '40', stop: '36' });
    expect([...kept.keys()]).toEqual([]);
    cleanup();
    plan();
    pick('AMD');
    expect(box('Account size')).toBe('10000');
    expect(box('Price you would buy at')).toBe('160.00');
  });

  it('puts no figure in the address', () => {
    expect(PLAN_FROM_POSITION_SIZE_HREF).toBe('/plan?from=position-size');
  });
});

describe('a plan that was not opened from the calculator', () => {
  it('starts from its own blanks, even with figures kept on the device', () => {
    savePlanHandoff({ account: 80000, riskPct: 2, entry: 40, stop: 36 });
    window.history.replaceState(null, '', '/plan');
    plan();
    pick('AMD');
    expect(box('Account size')).toBe('10000');
    expect(box(/^At risk if the stop is hit/)).toBe('1');
    expect(box('Price you would buy at')).toBe('160.00');
    expect(box(/^Get out at/)).toBe('');
  });

  it.each(['', '?from=', '?from=elsewhere', '?from=position-size-2', '?names=all'])('reads "%s" as not from the calculator', (search) => {
    expect(planOpenedFromCalculator(search)).toBe(false);
  });
});

describe('figures on the device that do not hold up', () => {
  it.each([
    ['not an object', 'x'],
    ['an account of zero', { account: 0, riskPct: 2, entry: 40, stop: 36 }],
    ['a negative account', { account: -5, riskPct: 2, entry: 40, stop: 36 }],
    ['an account that is not a number', { account: '80000', riskPct: 2, entry: 40, stop: 36 }],
    ['a risk over 100%', { account: 80000, riskPct: 250, entry: 40, stop: 36 }],
    ['an entry that is not finite', { account: 80000, riskPct: 2, entry: Number.POSITIVE_INFINITY, stop: 36 }],
    ['no entry', { account: 80000, riskPct: 2, stop: 36 }],
  ])('are not used: %s', (_, raw) => {
    expect(readPlanHandoff(raw)).toBeNull();
  });

  it('keep the rest when only the stop is not below the entry', () => {
    expect(readPlanHandoff({ account: 80000, riskPct: 2, entry: 40, stop: 44 })).toEqual({ account: 80000, riskPct: 2, entry: 40, stop: null });
    expect(readPlanHandoff({ account: 80000, riskPct: 2, entry: 40, stop: 'x' })).toEqual({ account: 80000, riskPct: 2, entry: 40, stop: null });
  });

  it('leave the plan on its blanks when what is kept is not readable', () => {
    kept.set('lyra-plan-handoff', '{"account":');
    window.history.replaceState(null, '', PLAN_FROM_POSITION_SIZE_HREF);
    plan();
    pick('AMD');
    expect(box('Account size')).toBe('10000');
    expect(box('Price you would buy at')).toBe('160.00');
    expect(takePlanHandoff()).toBeNull();
  });
});
