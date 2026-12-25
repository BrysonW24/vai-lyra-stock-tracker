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
import { handOverPlan, takePlanFigures } from '@/lib/hand-over';

beforeEach(() => {
  installMemoryStorage();
  window.sessionStorage.clear();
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
  render(<TradePlanCard symbols={symbols} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} hasCapitalOnFile />);
const pick = (symbol: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + symbol) }));
const box = (label: string | RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value;
/** The plan's limits, as its button says them: the account and the risk are behind it. */
const limits = () => screen.getByLabelText(/^Your limits/).textContent ?? '';
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Work out a size on the calculator, then go where its button goes. */
function takeToPlan(figures: { account: string; risk: string; entry: string; stop: string }, symbols = names) {
  render(<CalculatorsView />);
  fireEvent.click(screen.getByRole('button', { name: /^Position\ssize/ }));
  type('Account', figures.account);
  type('Risk % a trade', figures.risk);
  type('Entry price', figures.entry);
  type('Stop price', figures.stop);
  const link = screen.getByRole('link', { name: 'Take this to a trade plan' });
  fireEvent.click(link);
  const address = link.getAttribute('href')!;
  // The figures are the reader's own: they are never in the address.
  expect(address).toBe('/plan');
  cleanup();
  window.history.replaceState(null, '', address);
  plan(symbols);
}

describe('Take this to a trade plan', () => {
  it('fills the plan with the account, the risk, the entry and the stop that were worked out', () => {
    takeToPlan({ account: '80000', risk: '2', entry: '40', stop: '36' });
    pick('AMD');
    expect(limits()).toContain('$80,000 account · 2% at risk');
    // The calculator's entry, not the company's last close of 160.
    expect(box('Price you would buy at')).toBe('40');
    expect(box(/^Get out at/)).toBe('36');
  });

  it('carries other figures when those are the ones worked out', () => {
    takeToPlan({ account: '25000', risk: '0.5', entry: '412.5', stop: '399' });
    pick('ADBE');
    expect(limits()).toContain('$25,000 account · 0.5% at risk');
    expect(box('Price you would buy at')).toBe('412.5');
    expect(box(/^Get out at/)).toBe('399');
  });

  it('fills the boxes at once when the plan is for one company', () => {
    takeToPlan({ account: '80000', risk: '2', entry: '40', stop: '36' }, [names[1]!]);
    expect(limits()).toContain('$80,000 account');
    expect(box('Price you would buy at')).toBe('40');
    expect(box(/^Get out at/)).toBe('36');
  });

  it('gives the entry and stop to the first company chosen only: the next starts from its own price', () => {
    takeToPlan({ account: '80000', risk: '2', entry: '40', stop: '36' });
    pick('AMD');
    fireEvent.click(screen.getByLabelText('Change ticker, currently AMD'));
    pick('ADBE');
    expect(box('Price you would buy at')).toBe('420.00');
    expect(box(/^Get out at/)).toBe('');
    // The account and the risk are the reader's own, whatever the company.
    expect(limits()).toContain('$80,000 account · 2% at risk');
  });

  it('takes the figures once: they are gone from the device after the plan has read them', () => {
    takeToPlan({ account: '80000', risk: '2', entry: '40', stop: '36' });
    expect(window.sessionStorage).toHaveLength(0);
    cleanup();
    plan();
    pick('AMD');
    expect(limits()).toContain('$10,000 account');
    expect(box('Price you would buy at')).toBe('160.00');
  });
});

describe('figures that do not hold up', () => {
  const good = { account: 80000, riskPct: 2, entry: 40, stop: 36 };
  it.each([
    ['an account of zero', { ...good, account: 0 }],
    ['an account that is not a number', { ...good, account: '80000' }],
    ['a risk over 100%', { ...good, riskPct: 250 }],
    ['no entry', { ...good, entry: undefined }],
    ['a stop above the entry', { ...good, stop: 44 }],
  ])('leave the plan on its own blanks: %s', (_, figures) => {
    handOverPlan(figures as typeof good);
    plan();
    pick('AMD');
    expect(limits()).toContain('$10,000 account · 1% at risk');
    expect(box('Price you would buy at')).toBe('160.00');
    expect(box(/^Get out at/)).toBe('');
  });

  it('are dropped when the plan is opened more than two minutes later', () => {
    handOverPlan(good, 1_000);
    expect(takePlanFigures(1_000 + 121_000)).toBeNull();
    handOverPlan(good, 1_000);
    expect(takePlanFigures(1_000 + 60_000)).toEqual(good);
  });

  it('are dropped when they cannot be read', () => {
    window.sessionStorage.setItem('lyra.hand-over.plan', '{"account":');
    expect(takePlanFigures()).toBeNull();
  });
});
