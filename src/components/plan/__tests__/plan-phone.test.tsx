// @vitest-environment jsdom
/**
 * The trade plan for someone new to it (rows 429 and 450): the reader's own names lead the list,
 * the trader words are explained, a missing figure says what to add, and a placeholder expected
 * return is not printed as if it were measured.
 */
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
const names = (provenance: 'illustrative' | 'measured'): PlanSymbolContext[] => [
  { symbol: 'ADBE', name: 'Adobe', close: 420, status: 'watchlist_setup', outcome, provenance },
  { symbol: 'AMD', name: 'Advanced Micro Devices', close: 160, status: 'strong_setup', outcome, provenance },
  { symbol: 'NVDA', name: 'Nvidia', close: 200, status: 'strong_setup', outcome, provenance },
];
const card = (props: Partial<Parameters<typeof TradePlanCard>[0]> = {}) =>
  render(<TradePlanCard symbols={names('illustrative')} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile {...props} />);
const groups = () =>
  [...(screen.getByLabelText('Symbol') as HTMLSelectElement).querySelectorAll('optgroup')].map((group) => [group.label, [...group.querySelectorAll('option')].map((option) => option.value)]);
const picked = () => [(screen.getByLabelText('Symbol') as HTMLSelectElement).value, (screen.getByLabelText(/^Entry/) as HTMLInputElement).value];
const valueOf = (label: string) => screen.getByText(label).parentElement?.lastElementChild?.textContent;

describe('the symbol list', () => {
  it('puts the names the reader holds or watches first, in an account', () => {
    card({ mine: ['NVDA', 'AMD'] });
    expect(groups()).toEqual([
      ['Your names', ['AMD', 'NVDA']],
      ['Other names Lyra scans', ['ADBE']],
    ]);
    // The plan opens on the first of them, at its scanned price.
    expect(picked()).toEqual(['AMD', '160']);
  });

  it('reads the reader\'s own names from this browser in Solo, and says which of them Lyra does not scan', () => {
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40 }]));
    window.localStorage.setItem('lyra.watchlist.items', JSON.stringify([{ symbol: 'CBA.AX' }, { symbol: 'NVDA' }]));
    card({ soloMode: true });
    expect(groups()).toEqual([
      ['Your names', ['NVDA']],
      ['Other names Lyra scans', ['ADBE', 'AMD']],
    ]);
    expect(picked()).toEqual(['NVDA', '200']);
    expect(document.querySelector('[data-not-scanned]')?.textContent).toBe('BHP.AX, CBA.AX are not in this list: Lyra does not scan them, and a plan here starts from a scanned price.');
  });

  it('stays one plain list when the reader has no names yet', () => {
    card();
    expect(groups()).toEqual([]);
    expect(picked()).toEqual(['ADBE', '420']);
    expect([...(screen.getByLabelText('Symbol') as HTMLSelectElement).options].map((option) => option.value)).toEqual(['ADBE', 'AMD', 'NVDA']);
    expect(document.querySelector('[data-not-scanned]')).toBeNull();
  });
});

describe('the plan, in plain words', () => {
  it('explains stop, target, risk % and max pos % under the boxes', () => {
    card();
    expect(screen.getByText(/Stop is the price below your entry where this plan ends at a loss\. Target is the price above it where the plan ends at a gain\./)).toBeTruthy();
    expect(screen.getByText(/Risk % is the share of the account you would lose if the stop is hit\. Max pos % is the most of the account one position may take\./)).toBeTruthy();
  });

  it('says what to add where a figure needs a stop or a target, not a dash', () => {
    card();
    expect(picked()).toEqual(['ADBE', '420']);
    expect(valueOf('Worst case (stop hit)')).toBe('Add a stop to see this');
    expect(valueOf('Reward-to-risk')).toBe('Add a stop and a target to see this');

    fireEvent.change(screen.getByLabelText('Stop'), { target: { value: '400' } });
    fireEvent.change(screen.getByLabelText('Target'), { target: { value: '460' } });
    expect(valueOf('Worst case (stop hit)')).toMatch(/^\$/);
    expect(valueOf('Reward-to-risk')).toMatch(/^2:1/);
  });

  it('writes the size out in words and names the copy button for what it copies', () => {
    card();
    expect(valueOf('Size')).toMatch(/^\d+ shares? = \$[\d,.]+ \([\d.]+% of account\)$/);
    expect(screen.getByRole('button', { name: 'Copy these numbers' })).toBeTruthy();
  });
});

describe('expected return', () => {
  it('prints no figure from a placeholder basis, and points to the measured record', () => {
    card();
    expect(valueOf('Expectancy')).toBe('Not enough history yet');
    expect(document.body.textContent).not.toMatch(/% gross/);
    expect(screen.getByRole('link', { name: 'See how past signals turned out' }).getAttribute('href')).toBe('/track-record');
  });

  it('still prints it when the basis is measured', () => {
    card({ symbols: names('measured') });
    expect(valueOf('Expectancy (measured)')).toMatch(/% gross · .*% net$/);
  });
});
