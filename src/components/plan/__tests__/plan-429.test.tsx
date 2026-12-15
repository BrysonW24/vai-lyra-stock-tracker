// @vitest-environment jsdom
/**
 * Row 429 (audit V4-039, V4-040, V4-042): the plan page for someone new to it. Any ticker can be
 * planned, with a note when Lyra does not score it; the result says it is an example from the
 * reader's own numbers and works one through; a missing stop is a visible prompt with a starting
 * point. (V4-041, the unmeasured expected return, is "Not enough history yet": plan-phone.test.tsx.)
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

beforeEach(() => installMemoryStorage());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const outcome = { winRatePct: 55, avgWinPct: 9, avgLossPct: 5 };
const names: PlanSymbolContext[] = [
  { symbol: 'AMD', name: 'Advanced Micro Devices', close: 160, status: 'strong_setup', outcome, provenance: 'illustrative' },
  { symbol: 'NVDA', name: 'Nvidia', close: 200, status: 'strong_setup', outcome, provenance: 'illustrative' },
];
const card = () =>
  render(<TradePlanCard symbols={names} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile />);
const chooseAmd = () => fireEvent.click(screen.getByRole('button', { name: /^AMD/ }));
const entryBox = () => screen.getByLabelText(/^Price you would buy at/) as HTMLInputElement;

describe('any ticker can be planned (V4-039)', () => {
  it('plans a ticker Lyra does not score, says so, and starts its entry blank', () => {
    card();
    fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: 'bhp.ax' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan it' }));
    expect(screen.getByRole('button', { name: 'Change ticker, currently BHP.AX' })).toBeTruthy();
    expect(entryBox().value).toBe('');
    expect(document.querySelector('[data-unscored]')?.textContent).toContain('Lyra does not score BHP.AX');
    fireEvent.change(entryBox(), { target: { value: '40' } });
    expect(screen.getByRole('region', { name: 'Plan for BHP.AX' })).toBeTruthy();
    expect(screen.getByText('Size')).toBeTruthy();
  });

  it('a typed ticker Lyra does scan opens at its scanned price, with no unscored note', () => {
    card();
    fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: 'nvda' } });
    fireEvent.keyDown(screen.getByLabelText('Ticker or company'), { key: 'Enter' });
    expect(screen.getByRole('button', { name: 'Change ticker, currently NVDA' })).toBeTruthy();
    expect(entryBox().value).toBe('200');
    expect(document.querySelector('[data-unscored]')).toBeNull();
  });

  it('the type box and its button are 44px tall', () => {
    card();
    fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: 'bhp.ax' } });
    expect(screen.getByLabelText('Ticker or company').className).toContain('min-h-[44px]');
    expect(screen.getByRole('button', { name: 'Plan it' }).className).toContain('min-h-[44px]');
  });
});

describe('the result explains itself (V4-040, V4-042)', () => {
  it('says it is an example from the reader\'s numbers, and works the risk through with them', () => {
    card();
    chooseAmd();
    expect(screen.getByText('Example size')).toBeTruthy();
    fireEvent.click(screen.getByText('More'));
    expect(document.querySelector('[data-worked-example]')?.textContent).toBe('With $10,000.00 and risk at 1%, the risk budget is $100.00 before costs.');
  });

  it('a missing stop is a visible prompt, and the example stop fills the box and shows the worst case', () => {
    card();
    chooseAmd();
    expect(screen.getByRole('note').textContent).toContain('No stop set. Nothing here limits the loss.');
    fireEvent.click(screen.getByRole('button', { name: 'Use an example stop, 10% below entry' }));
    expect((screen.getByLabelText(/^Get out at/) as HTMLInputElement).value).toBe('144');
    expect(screen.queryByText('No stop set. Nothing here limits the loss.')).toBeNull();
    expect(screen.getByText('If the stop is hit').parentElement?.lastElementChild?.textContent).toMatch(/^-\$[\d,.]+$/);
  });
});

it('starts an AUD plan with a blank entry until a dated rate arrives', () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  render(<TradePlanCard symbols={names} defaultAccountSize={10000} baseCurrency="AUD" defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile />);
  chooseAmd();
  expect(entryBox().value).toBe('');
  expect(screen.getByText(/No current exchange rate was available/).textContent)
    .toMatch(/has not converted the close/);
});

it('prefills an editable AUD entry from the dated USD close and leaves a manual edit alone', async () => {
  let answer!: (response: Response) => void;
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; })));
  render(<TradePlanCard symbols={names} defaultAccountSize={10000} baseCurrency="AUD" defaultMaxPositionPct={20} crossCurrencyDefault hasCapitalOnFile />);
  chooseAmd();
  const session = new Date().toISOString().slice(0, 10);
  answer(new Response(JSON.stringify({ audPerUsd: 1.5, rateSession: session })));
  await waitFor(() => expect(entryBox().value).toBe('240'));
  expect(screen.getByText(/USD closes use 1.5 AUD per USD/).textContent).toContain(`Yahoo Finance, ${session}`);
  fireEvent.change(entryBox(), { target: { value: '250' } });
  fireEvent.click(screen.getByRole('button', { name: /Change ticker/ }));
  fireEvent.click(screen.getByRole('button', { name: /^NVDA/ }));
  expect(entryBox().value).toBe('300');
});
