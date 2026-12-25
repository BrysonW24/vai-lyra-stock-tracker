// @vitest-environment jsdom
/**
 * "Count currency cost" was set from the account's currency alone, so BHP.AX in an Australian dollar account was
 * charged for changing money it never changes, and in a US dollar account the real cost was left out. It follows
 * the share's currency until the reader sets it.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

const scanned: PlanSymbolContext[] = [
  { symbol: 'AMD', name: 'Advanced Micro Devices', close: 160, status: 'strong_setup', outcome: null },
  { symbol: 'NVDA', name: 'Nvidia', close: 200, status: 'strong_setup', outcome: null },
];
const quote = (symbol: string, price: number, currency: string) => ({ valid: true, symbol, price, currency, asOf: '2026-12-24T03:10:04.000Z', source: 'Yahoo Finance' });
let answers: Record<string, object>;
let lookups: number;

beforeEach(() => {
  installMemoryStorage();
  lookups = 0;
  answers = { 'BHP.AX': quote('BHP.AX', 58.66, 'AUD'), 'VOD.L': quote('VOD.L', 127.05, 'GBp'), 'BRK.B': { valid: false, notFound: true } };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/portfolio/fx') return Response.json({ audPerUsd: 1.5, rateSession: new Date().toISOString().slice(0, 10) });
    lookups += 1;
    return Response.json(answers[(JSON.parse(String(init?.body)) as { symbol: string }).symbol] ?? {});
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = (baseCurrency: string | null, soloMode = false) =>
  render(<TradePlanCard symbols={scanned} defaultAccountSize={10000} baseCurrency={baseCurrency} defaultMaxPositionPct={20} hasCapitalOnFile={baseCurrency !== null} soloMode={soloMode} />);
const pick = (ticker: string) => {
  if (!screen.queryByLabelText('Ticker or company')) fireEvent.click(screen.getByRole('button', { name: /^Change ticker/ }));
  fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: ticker } });
  fireEvent.keyDown(screen.getByLabelText('Ticker or company'), { key: 'Enter' });
};
const entry = () => screen.getByLabelText(/^Price you would buy at/) as HTMLInputElement;
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** Opens the limits, reads or presses the switch, and closes them. */
const currencyCost = (press = false) => {
  fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
  const toggle = () => screen.getByRole('switch', { name: 'Count currency cost' });
  if (press) fireEvent.click(toggle());
  const on = toggle().getAttribute('aria-checked') === 'true';
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  return on;
};

describe('the size of the plan', () => {
  it('BHP.AX in an Australian dollar account changes no money: 23 shares', async () => {
    card('AUD');
    pick('bhp.ax');
    await waitFor(() => expect(entry().value).toBe('58.66'));
    type(/^Get out at/, '55');
    type(/^Hope to sell at/, '64');
    expect(screen.getByRole('region', { name: 'Plan for BHP.AX' }).textContent).toContain('23 shares');
    expect(currencyCost()).toBe(false);
  });

  it('BHP.AX in a US dollar account pays to change money: 31 shares', async () => {
    card('USD');
    pick('bhp.ax');
    await waitFor(() => expect(entry().value).toBe('39.11'));
    type(/^Get out at/, '36.70');
    type(/^Hope to sell at/, '42.70');
    expect(screen.getByRole('region', { name: 'Plan for BHP.AX' }).textContent).toContain('31 shares');
    expect(currencyCost()).toBe(true);
  });
});

describe('where the switch starts', () => {
  it.each([
    ['AUD', 'nvda', true],
    ['USD', 'nvda', false],
    // London quotes pence: another currency for these accounts, and the account's own in pounds.
    ['USD', 'vod.l', true],
    ['GBP', 'vod.l', false],
    // No currency saved: the plan is in the share's own.
    [null, 'bhp.ax', false],
  ])('%s account, %s: %s', async (currency, ticker, on) => {
    card(currency);
    pick(ticker);
    await waitFor(() => expect(screen.queryByText(/^Reading the price/)).toBeNull());
    expect(currencyCost()).toBe(on);
  });

  it.each(['AUD', 'USD'])('%s account: says so, and counts nothing, when the currency is not known', async (currency) => {
    card(currency);
    pick('brk.b');
    expect(await screen.findByText("Lyra can't tell which currency BRK.B is priced in.")).toBeTruthy();
    expect(screen.getByText(`If it isn't ${currency}, turn on Count currency cost in Your limits.`)).toBeTruthy();
    expect(currencyCost()).toBe(false);
    // Once the reader has answered, there is nothing left to say.
    expect(currencyCost(true)).toBe(true);
    expect(screen.queryByText('No currency cost counted.')).toBeNull();
  });

  // "CBA" is an ASX share, but only the lookup knows it. "KO" looks the same until it is read.
  it.each(['cba', 'ko'])('%s: a price that could not be read leaves the currency unknown, so no cost is assumed', async (ticker) => {
    card('AUD');
    pick(ticker);
    const name = ticker.toUpperCase();
    expect(await screen.findByText(`Lyra can't tell which currency ${name} is priced in.`)).toBeTruthy();
    type(/^Price you would buy at/, '160');
    type(/^Get out at/, '150');
    type(/^Hope to sell at/, '180');
    expect(currencyCost()).toBe(false);
    expect(screen.getByText('No currency cost counted.')).toBeTruthy();
  });

  it('an ASX ticker says its own currency, so a price that could not be read changes nothing', async () => {
    answers['BHP.AX'] = { valid: false };
    card('USD');
    pick('bhp.ax');
    expect(await screen.findByText("BHP.AX's price could not be read just now.")).toBeTruthy();
    expect(currencyCost()).toBe(true);
    expect(screen.queryByText('No currency cost counted.')).toBeNull();
  });

  it('with no currency saved, a bare ticker nobody could read is not planned in US dollars', async () => {
    card(null);
    pick('cba');
    expect(await screen.findByText("CBA's price could not be read just now.")).toBeTruthy();
    expect(entry().placeholder).toBe('Type a price');
  });

  it('stays where the reader puts it, on the next name too', async () => {
    card('AUD');
    pick('nvda');
    expect(currencyCost(true)).toBe(false);
    pick('amd');
    expect(currencyCost()).toBe(false);
    pick('bhp.ax');
    await waitFor(() => expect(entry().value).toBe('58.66'));
    expect(currencyCost(true)).toBe(true);
    pick('nvda');
    expect(currencyCost()).toBe(true);
  });

  it('is not moved back when the setup answers kept on this device are read again', () => {
    const save = (cashAvailable: number) => act(() => {
      saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, capital: { cashAvailable, baseCurrency: 'AUD' } } as never);
    });
    save(1000);
    card(null, true);
    pick('nvda');
    expect(currencyCost()).toBe(true);
    expect(currencyCost(true)).toBe(false);
    save(2000);
    expect(currencyCost()).toBe(false);
  });
});

it('asks again when a name whose price could not be read is chosen again', async () => {
  const found = answers['BHP.AX'];
  answers['BHP.AX'] = { valid: false };
  card('AUD');
  pick('bhp.ax');
  expect(await screen.findByText("BHP.AX's price could not be read just now.")).toBeTruthy();
  answers['BHP.AX'] = found;
  pick('bhp.ax');
  await waitFor(() => expect(entry().value).toBe('58.66'));
  expect(lookups).toBe(2);
});
