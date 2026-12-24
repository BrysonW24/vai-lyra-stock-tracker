// @vitest-environment jsdom
/**
 * The watch rule form reads its numbers with the function the server reads them with. It had a looser check of
 * its own: "12." and "0x10" passed it and the server refused them, and with no account "1e3" was kept on the
 * device as 1,000.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { loadLocalWatchlist } from '@/lib/local-watchlist';

const state = vi.hoisted(() => ({ account: false }));
const save = vi.hoisted(() => vi.fn());
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: async () => ({ ok: true, json: async () => ({ valid: true, symbol: 'NVDA', price: 100 }) }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => state.account }));
vi.mock('@/lib/account-save', () => ({ accountSave: save }));

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', { value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, configurable: true });
  save.mockReset();
  save.mockImplementation(async () => ({ json: async () => (state.account ? { ok: true } : { ok: false, demo: true }) }));
});
afterEach(cleanup);

const submit = (values: Record<string, string>) => {
  const { container } = render(<AddWatchRuleForm />);
  for (const [name, value] of Object.entries({ symbol: 'NVDA', ...values })) fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
  fireEvent.submit(container.querySelector('form')!);
};

describe.each([
  ['with no account, on the device', false],
  ['with an account', true],
])('the numbers in the watch rule form, %s', (_path, account) => {
  beforeEach(() => {
    state.account = account;
  });

  it.each(['1e3', '0x10', '12.', '12abc', '1,200', '12 50'])('refuses "%s" as a price, says why beside the box and saves nothing', async (typed) => {
    submit({ targetPrice: typed });
    expect(await screen.findByText(`The alert price must be a plain number such as 12.50, not "${typed}". Leave it empty for no price level.`)).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    expect(loadLocalWatchlist()).toEqual([]);
  });

  it.each(['0', '-5'])('refuses a price of %s as not above 0', async (typed) => {
    submit({ targetPrice: typed });
    expect(await screen.findByText('The alert price must be above 0. Leave it empty for no price level.')).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    expect(loadLocalWatchlist()).toEqual([]);
  });

  it.each(['1e1', '0x10', '60abc'])('refuses "%s" as a score, and opens More so the words can be read', async (typed) => {
    submit({ targetSignalScore: typed });
    expect(await screen.findByText(`Score must be a plain number such as 12.50, not "${typed}". Leave it empty to use 60.`)).toBeTruthy();
    expect(document.getElementById('watch-rule-more')!.classList.contains('hidden')).toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect(loadLocalWatchlist()).toEqual([]);
  });

  it('takes a plain price and score, spaces around them included', async () => {
    submit({ targetPrice: ' 12.50 ', targetSignalScore: '70' });
    expect(await screen.findByText(/Watching NVDA/)).toBeTruthy();
    expect(save).toHaveBeenCalledTimes(1);
    if (!account) expect(loadLocalWatchlist()).toEqual([expect.objectContaining({ symbol: 'NVDA', targetBuyPrice: 12.5, targetSignalScore: 70 })]);
  });

  it('takes empty boxes as no level and the usual score', async () => {
    submit({ targetPrice: '', targetSignalScore: '' });
    expect(await screen.findByText(/Watching NVDA/)).toBeTruthy();
    expect(save).toHaveBeenCalledTimes(1);
    if (!account) {
      const [kept] = loadLocalWatchlist();
      expect(kept!.symbol).toBe('NVDA');
      expect(kept!.targetBuyPrice).toBeUndefined();
      expect(kept!.targetSignalScore).toBeUndefined();
    }
  });
});
