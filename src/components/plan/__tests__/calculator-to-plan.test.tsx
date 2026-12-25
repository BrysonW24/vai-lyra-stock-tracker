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
type Reader = Partial<React.ComponentProps<typeof TradePlanCard>>;
const plan = (reader: Reader = {}) =>
  render(<TradePlanCard symbols={names} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} hasCapitalOnFile {...reader} />);
const pick = (symbol: string) => fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + symbol) }));
const box = (label: string | RegExp) => (screen.getByLabelText(label) as HTMLInputElement).value;
/** The plan's limits, as its button says them: the account and the risk are behind it. */
const limits = () => screen.getByLabelText(/^Your limits/).textContent ?? '';
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Work out a size on the calculator, then go where its button goes. */
function takeToPlan(figures: { account?: string; risk?: string; entry?: string; stop?: string }, reader: Reader = {}) {
  render(<CalculatorsView />);
  fireEvent.click(screen.getByRole('button', { name: /^Position\ssize/ }));
  if (figures.account) type('Account', figures.account);
  if (figures.risk) type('Risk % a trade', figures.risk);
  if (figures.entry) type('Entry price', figures.entry);
  if (figures.stop) type('Stop price', figures.stop);
  const link = screen.getByRole('link', { name: 'Take this to a trade plan' });
  fireEvent.click(link);
  const address = link.getAttribute('href')!;
  // The figures are the reader's own: they are never in the address.
  expect(address).toBe('/plan');
  cleanup();
  window.history.replaceState(null, '', address);
  plan(reader);
}

describe('Take this to a trade plan', () => {
  it('fills the plan with the account, the risk, the entry and the stop that were worked out', () => {
    takeToPlan({ account: '80000', risk: '2', entry: '40', stop: '36' });
    pick('AMD');
    expect(limits()).toContain('$80,000 account · 2% at risk');
    // The calculator's entry, not the company's last close of 160.
    expect(box(/^Price you would buy at/)).toBe('40');
    expect(box(/^Get out at/)).toBe('36');
  });

  it('carries other figures when those are the ones worked out', () => {
    takeToPlan({ account: '25000', risk: '0.5', entry: '412.5', stop: '399' });
    pick('ADBE');
    expect(limits()).toContain('$25,000 account · 0.5% at risk');
    expect(box(/^Price you would buy at/)).toBe('412.5');
    expect(box(/^Get out at/)).toBe('399');
  });

  it('fills the boxes at once when the plan is for one company', () => {
    takeToPlan({ account: '80000', risk: '2', entry: '40', stop: '36' }, { symbols: [names[1]!] });
    expect(limits()).toContain('$80,000 account');
    expect(box(/^Price you would buy at/)).toBe('40');
    expect(box(/^Get out at/)).toBe('36');
  });

  it('gives the entry and stop to the first company chosen only: the next starts from its own price', () => {
    takeToPlan({ account: '80000', risk: '2', entry: '40', stop: '36' });
    pick('AMD');
    fireEvent.click(screen.getByLabelText('Change ticker, currently AMD'));
    pick('ADBE');
    expect(box(/^Price you would buy at/)).toBe('420');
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
    expect(box(/^Price you would buy at/)).toBe('160');
  });
});

describe("the calculator's own example figures", () => {
  /** Everything the plan says for AMD, for a reader. */
  const says = () => document.body.textContent;
  const onMain = (reader: Reader) => {
    window.history.replaceState(null, '', '/plan');
    plan(reader);
    pick('AMD');
    const words = says();
    cleanup();
    return words;
  };

  it.each<[string, Reader]>([
    ['with cash on file', {}],
    ['with no cash on file, where the plan says it is an example', { hasCapitalOnFile: false }],
    ['holding more than the example account', { defaultAccountSize: 90000, heldValue: 70000 }],
  ])('are never taken for the reader\'s: untouched, the plan is as it opens from the menu, %s', (_, reader) => {
    const asItOpens = onMain(reader);
    takeToPlan({}, reader);
    pick('AMD');
    expect(says()).toBe(asItOpens);
    expect(box(/^Price you would buy at/)).toBe('160');
    expect(box(/^Get out at/)).toBe('');
  });

  it('stay behind when only one figure was typed', () => {
    takeToPlan({ risk: '2' }, { hasCapitalOnFile: false });
    pick('AMD');
    expect(limits()).toContain('$10,000 example account · 2% at risk');
    expect(box(/^Price you would buy at/)).toBe('160');
    expect(box(/^Get out at/)).toBe('');
  });

  it('do not lend a typed entry their stop, which nobody typed', () => {
    takeToPlan({ entry: '120' });
    pick('AMD');
    expect(box(/^Price you would buy at/)).toBe('120');
    expect(box(/^Get out at/)).toBe('');
    expect(limits()).toContain('$10,000 account · 1% at risk');
  });

  it('do not lend a typed stop their entry: a stop goes only with the entry it was set for', () => {
    takeToPlan({ stop: '90' });
    pick('AMD');
    expect(box(/^Price you would buy at/)).toBe('160');
    expect(box(/^Get out at/)).toBe('');
  });
});

describe('a company whose price is still being read', () => {
  /** Choose a company outside the scan, and hold its price back until told. */
  function chooseUnscanned() {
    let answer = (_: Response) => {};
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      url === '/api/ticker-lookup' ? new Promise<Response>((resolve) => { answer = resolve; }) : Promise.resolve(Response.json({}))));
    takeToPlan({ entry: '40', stop: '36' });
    const search = screen.getByLabelText('Ticker or company');
    fireEvent.change(search, { target: { value: 'KO' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    return () => answer(Response.json({ valid: true, symbol: 'KO', name: 'KO', price: 50, currency: 'USD', source: 'Yahoo Finance' }));
  }

  it('gets the entry and stop once its currency is known', async () => {
    const priceArrives = chooseUnscanned();
    expect(box(/^Price you would buy at/)).toBe('');
    priceArrives();
    await vi.waitFor(() => expect(box(/^Price you would buy at/)).toBe('40'));
    expect(box(/^Get out at/)).toBe('36');
  });

  it('keeps an entry typed meanwhile, and does not put the other entry\'s stop beside it', async () => {
    const priceArrives = chooseUnscanned();
    type(/^Price you would buy at/, '48');
    priceArrives();
    await vi.waitFor(() => expect(screen.getByLabelText('Change ticker, currently KO').textContent).toContain('$50.00'));
    expect(box(/^Price you would buy at/)).toBe('48');
    expect(box(/^Get out at/)).toBe('');
  });
});

describe('a company priced in another currency than the account', () => {
  const now = new Date();
  const session = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      Response.json(String(url) === '/api/portfolio/fx' ? { audPerUsd: 1.5, rateSession: session } : {})));
  });

  it("keeps the plan's own converted price: 160 typed for a US share is not A$160", async () => {
    takeToPlan({ account: '80000', risk: '2', entry: '160', stop: '150' }, { baseCurrency: 'AUD' });
    pick('AMD');
    // US$160 at 1.5.
    await vi.waitFor(() => expect(box(/^Price you would buy at/)).toBe('240'));
    expect(box(/^Get out at/)).toBe('');
    expect(limits()).toContain('A$80,000 account · 2% at risk');
  });

  it('takes the prices for an Australian share in the same account', async () => {
    const cba: PlanSymbolContext = { ...names[1]!, symbol: 'CBA.AX', name: 'Commonwealth Bank', close: 170 };
    takeToPlan({ entry: '165', stop: '150' }, { baseCurrency: 'AUD', symbols: [...names, cba] });
    pick('CBA.AX');
    await vi.waitFor(() => expect(box(/^Price you would buy at/)).toBe('165'));
    expect(box(/^Get out at/)).toBe('150');
  });
});

describe('figures that do not hold up', () => {
  const good = { account: 80000, riskPct: 2, prices: { entry: 40, stop: 36 } };
  const none = { account: undefined, riskPct: undefined, prices: undefined };
  it.each([
    ['an account of zero', { ...good, account: 0 }, { ...good, account: undefined }],
    ['an account that is not a number', { ...good, account: '80000' }, { ...good, account: undefined }],
    ['a risk over 100%', { ...good, riskPct: 250 }, { ...good, riskPct: undefined }],
    ['no entry', { ...good, prices: { stop: 36 } }, { ...good, prices: undefined }],
    ['a stop above the entry', { ...good, prices: { entry: 40, stop: 44 } }, { ...good, prices: { entry: 40, stop: undefined } }],
    ['prices that are not a pair', { ...good, prices: 40 }, { ...good, prices: undefined }],
  ])('are left out: %s', (_, figures, kept) => {
    handOverPlan(figures as typeof good);
    expect(takePlanFigures()).toEqual(kept);
  });

  it('leave the plan on its own blanks', () => {
    handOverPlan({ account: -5, riskPct: 0, prices: { entry: 0, stop: 40 } });
    plan();
    pick('AMD');
    expect(limits()).toContain('$10,000 account · 1% at risk');
    expect(box(/^Price you would buy at/)).toBe('160');
    expect(box(/^Get out at/)).toBe('');
  });

  it('are dropped when the plan is opened more than two minutes later', () => {
    handOverPlan(good, 1_000);
    expect(takePlanFigures(1_000 + 121_000)).toEqual(none);
    handOverPlan(good, 1_000);
    expect(takePlanFigures(1_000 + 60_000)).toEqual(good);
  });

  it('are dropped when they cannot be read', () => {
    window.sessionStorage.setItem('lyra.hand-over.plan', '{"account":');
    expect(takePlanFigures()).toEqual(none);
  });
});
