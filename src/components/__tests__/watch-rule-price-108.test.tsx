// @vitest-environment jsdom
/** Audit V4-108 (row 449): the level field says what the name costs now, in the render's one line ("NVDA is $127.53 now.", watchlist.html, 15 Dec). */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const isSupabaseConfigured = vi.hoisted(() => vi.fn(() => false));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured, createSupabaseBrowserClient: () => null }));
const lookup = vi.hoisted(() => vi.fn());
vi.mock('@/lib/request-quote', async (orig) => ({ ...(await orig<typeof import('@/lib/request-quote')>()), requestTickerLookup: lookup }));

import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';

afterEach(() => {
  cleanup();
  lookup.mockReset();
  isSupabaseConfigured.mockReturnValue(false);
  vi.useRealTimers();
});

const type = async (container: HTMLElement, name: string, value: string) => {
  fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
};
const settle = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(600);
  });
};

describe('price beside the level field', () => {
  it('shows the price in the render\'s one line, whatever level is typed', async () => {
    vi.useFakeTimers();
    lookup.mockResolvedValue({ json: async () => ({ valid: true, price: 132.82, currency: 'USD' }) });
    const { container } = render(<AddWatchRuleForm />);
    await type(container, 'symbol', 'NVDA');
    await settle();
    const note = () => container.querySelector('[data-price-note]')!.textContent!;
    expect(note()).toBe('NVDA is $132.82 now.');
    // Where the price sits against the level is the row's to say once it is added, not this line's.
    await type(container, 'targetPrice', '150');
    expect(note()).toBe('NVDA is $132.82 now.');
  });

  it.each([
    { symbol: 'COST', configured: false, notScored: true },
    { symbol: 'NVDA', configured: false, notScored: false },
    // A name Solo scores that the type-ahead's starter list does not carry (Lyra-walk, 21 Dec).
    { symbol: 'ADBE', configured: false, notScored: false },
    { symbol: 'COST', configured: true, notScored: false },
  ])('shows the Solo scoring limit in the quote only when it applies ($symbol, configured=$configured)', async ({ symbol, configured, notScored }) => {
    vi.useFakeTimers();
    isSupabaseConfigured.mockReturnValue(configured);
    lookup.mockResolvedValue({ json: async () => ({ valid: true, price: 100, currency: 'USD' }) });
    const { container } = render(<AddWatchRuleForm scored={['NVDA', 'ADBE']} />);
    await type(container, 'symbol', symbol);
    await settle();
    const note = container.querySelector('[data-price-note]')!.textContent!;
    expect(note).toContain(`${symbol} is`);
    expect(note.includes('Not scored on Solo.')).toBe(notScored);
  });

  it('says plainly when no price is available', async () => {
    vi.useFakeTimers();
    lookup.mockResolvedValue({ json: async () => ({ valid: false, price: null }) });
    const { container } = render(<AddWatchRuleForm />);
    await type(container, 'symbol', 'ZZZZ');
    await settle();
    expect(container.querySelector('[data-price-note]')!.textContent).toBe('No price available for ZZZZ right now.');
  });

  it('does not look up a name that is not a ticker', async () => {
    vi.useFakeTimers();
    const { container } = render(<AddWatchRuleForm />);
    await type(container, 'symbol', 'NO PE');
    await settle();
    expect(lookup).not.toHaveBeenCalled();
    expect(container.querySelector('[data-price-note]')).toBeNull();
  });
});
