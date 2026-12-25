// @vitest-environment jsdom
/**
 * Row 429 (audit V4-039, V4-040, V4-042): the plan page for someone new to it. Any ticker can be
 * planned, with a note when Lyra does not score it; the result says it is an example from the
 * reader's own numbers and works one through; a missing stop is a visible prompt with a starting
 * point. (V4-041, the unmeasured expected return, is "Not measured yet": plan-phone.test.tsx.) Laid out
 * as mockups/desk-plan.html: a typed ticker says so in its row, and the worked example sits behind
 * How it works.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { HowLyraWorks } from '@/components/HowLyraWorks';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { dayInWords } from '@/lib/local-day';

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
  render(<TradePlanCard symbols={names} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} hasCapitalOnFile />);
const chooseAmd = () => fireEvent.click(screen.getByRole('button', { name: /^AMD/ }));
const entryBox = () => screen.getByLabelText(/^Price you would buy at/) as HTMLInputElement;

describe('any ticker can be planned (V4-039)', () => {
  it('plans a ticker Lyra has no price for, says so, and starts its entry blank', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ valid: false, price: null, notFound: true })));
    card();
    fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: 'bhp.ax' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan it' }));
    expect(screen.getByRole('button', { name: 'Change ticker, currently BHP.AX' })).toBeTruthy();
    expect(entryBox().value).toBe('');
    expect(document.querySelector('[data-unscored]')?.textContent).toBe("Typed by you · not in Lyra's scan");
    expect(await screen.findByText('Lyra has no price for this name.')).toBeTruthy();
    fireEvent.change(entryBox(), { target: { value: '40' } });
    expect(screen.getByRole('region', { name: 'Plan for BHP.AX' })).toBeTruthy();
    expect(screen.getByText('Example size')).toBeTruthy();
  });

  it('says why a name with no scan can\'t be tried with pretend money, where the button would be', async () => {
    const words = "You can't try this one with pretend money yet, because Lyra has no scan of it.";
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ valid: false, price: null, notFound: true })));
    card();
    chooseAmd();
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '150' } });
    expect(screen.getByRole('button', { name: 'Try it with pretend money' })).toBeTruthy();
    expect(screen.queryByText(words)).toBeNull();
    cleanup();
    card();
    fireEvent.change(screen.getByLabelText('Ticker or company'), { target: { value: 'bhp.ax' } });
    fireEvent.click(screen.getByRole('button', { name: 'Plan it' }));
    await screen.findByText('Lyra has no price for this name.');
    fireEvent.change(entryBox(), { target: { value: '40' } });
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '36' } });
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try it with pretend money' })).toBeNull();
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
    // The figure is a share of the reader's own account, and its limits row names the numbers used.
    expect(screen.getByText(/ of your US\$10,000$/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Your limits/ }).textContent).toContain('$10,000 account · 1% at risk · 20% in one name');
    // The risk worked through sits behind How it works, where the plan's link opens.
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/account/how-it-works#plan');
    cleanup();
    render(<HowLyraWorks />);
    expect(document.getElementById('plan')?.textContent).toContain('With a $10,000 account and 1% at risk, the risk budget is $100, and the cost to buy and sell counts towards it.');
  });

  it('a missing stop is a visible prompt, and a typed stop clears it and shows the worst case', () => {
    card();
    chooseAmd();
    expect(screen.getByText('No stop set.').closest('[role="status"]')?.textContent?.replace(/\s+/g, ' ')).toContain('Nothing here limits the loss.');
    expect(screen.getByText('Reward to risk').parentElement?.lastElementChild?.textContent).toBe('Add a stop and a target');
    expect(screen.queryByText('If the stop is hit')).toBeNull();
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '144' } });
    expect(screen.queryByText('No stop set.')).toBeNull();
    // The loss, and under it its share of the account: one tap down in More, since the line shows the loss.
    const value = screen.getByText('If the stop is hit').parentElement?.lastElementChild;
    expect(value?.firstElementChild?.textContent).toMatch(/^-US\$[\d,.]+$/);
    expect(value?.lastElementChild?.textContent).toMatch(/^\d+\.\d% of the account$/);
  });
});

it('starts an AUD plan with a blank entry until a dated rate arrives', () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  render(<TradePlanCard symbols={names} defaultAccountSize={10000} baseCurrency="AUD" defaultMaxPositionPct={20} hasCapitalOnFile />);
  chooseAmd();
  expect(entryBox().value).toBe('');
  expect(screen.getByText('Enter a buy price in AUD: no exchange rate was available.')).toBeTruthy();
  expect(screen.queryByText('Shown in AUD.')).toBeNull();
});

it('prefills an editable AUD entry from the dated USD close and leaves a manual edit alone', async () => {
  let answer!: (response: Response) => void;
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => { answer = resolve; })));
  render(<TradePlanCard symbols={names} defaultAccountSize={10000} baseCurrency="AUD" defaultMaxPositionPct={20} hasCapitalOnFile />);
  chooseAmd();
  const session = new Date().toISOString().slice(0, 10);
  answer(new Response(JSON.stringify({ audPerUsd: 1.5, rateSession: session })));
  await waitFor(() => expect(entryBox().value).toBe('240'));
  const shown = (screen.getByText('Shown in AUD.').closest('[role="status"]')?.textContent ?? '').replace(/\s+/g, ' ');
  expect(shown).toContain('US closes use 1.5 AUD per USD.');
  expect(shown).toContain(`Yahoo Finance, ${dayInWords(session).split(' ')[0]} close.`);
  expect(shown).toContain('The buy price can be changed.');
  fireEvent.change(entryBox(), { target: { value: '250' } });
  fireEvent.click(screen.getByRole('button', { name: /Change ticker/ }));
  fireEvent.click(screen.getByRole('button', { name: /^NVDA/ }));
  expect(entryBox().value).toBe('300');
});
