// @vitest-environment jsdom
/** The Plan a trade mockup's words: what "Nothing fits" says and does next, and "warning" counted right. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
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

const outcome = { winRatePct: 55, avgWinPct: 9, avgLossPct: 5 };
const names: PlanSymbolContext[] = [
  { symbol: 'ADBE', name: 'Adobe', close: 420, status: 'watchlist_setup', outcome, provenance: 'illustrative' },
  { symbol: 'AMD', name: 'Advanced Micro Devices', close: 160, status: 'strong_setup', outcome, provenance: 'illustrative' },
  { symbol: 'LOSS', name: 'Loser', close: 50, status: 'strong_setup', outcome: { winRatePct: 30, avgWinPct: 2, avgLossPct: 6 }, provenance: 'measured' },
];
const card = (accountSize: number) =>
  render(<TradePlanCard symbols={names} defaultAccountSize={accountSize} baseCurrency="USD" defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile />);
const pick = (symbol = 'ADBE') => fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + symbol) }));

describe('the plan, as drawn', () => {
  it('Nothing fits: says one share is past the limits and what to change, in three lines', () => {
    card(1000);
    pick();
    // One sentence a line, as the kit's notice sets them (its last two words kept together).
    const note = screen.getByText('No whole share fits.').closest('[role="status"]');
    expect(Array.from(note?.querySelectorAll('.block') ?? [], (line) => line.textContent?.replace(/\s+/g, ' '))).toEqual([
      'No whole share fits.',
      'At $420.00 a share, one share is past your limits.',
      'Raise a limit, or allow part shares.',
    ]);
  });

  it('Nothing fits goes once part shares are allowed, as its last line says', () => {
    card(1000);
    pick();
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    fireEvent.click(screen.getByLabelText(/Whole shares only/));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText(/share fits/)).toBeNull();
  });

  it('counts warnings in More as "1 more warning" and "2 more warnings"', () => {
    // 1% of $2,000 is $20: one share loses $16.83 at $150, costs included.
    card(2000);
    pick('AMD');
    fireEvent.change(screen.getByLabelText(/^Get out at/), { target: { value: '150' } });
    expect(screen.getByText(/more warning/).textContent).toBe('1 more warning · Costs and the average result');
    cleanup();
    card(1000);
    pick('AMD');
    expect(screen.getByText(/more warning/).textContent).toBe('2 more warnings · Costs and the average result');
  });
});
