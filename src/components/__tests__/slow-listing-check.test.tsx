// @vitest-environment jsdom
/**
 * On Solo a name is checked for a market listing before it is saved on the device. Ask already gave up
 * on a check that never answered; the Add holding and Watchlist forms waited for ever, with the button
 * disabled on "Adding...". They now give up after twelve seconds, save nothing, and can be tried again.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const price = vi.hoisted(() => ({ stuck: true }));
vi.mock('@/lib/request-quote', () => ({
  requestTickerLookup: () => (price.stuck ? new Promise(() => {}) : Promise.resolve(new Response(JSON.stringify({ valid: true, price: 100 })))),
}));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => false,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));

beforeEach(() => {
  price.stuck = true;
  installMemoryStorage();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const NOT_CHECKED = 'Could not check this ticker right now. Try again before saving.';
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const kept = (key: string) => window.localStorage.getItem(key) ?? '';
const type = (placeholder: string, value: string) => fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });

describe('a listing check that never answers', () => {
  it('Add holding gives up after twelve seconds, saves nothing, and takes a second try', async () => {
    render(<AddHoldingForm />);
    type('Ticker', 'NVDA');
    type('Quantity', '5');
    type('Average buy price', '12');
    fireEvent.click(screen.getByRole('button', { name: 'Add holding' }));

    await pass(11_900);
    expect((screen.getByRole('button', { name: 'Adding...' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(NOT_CHECKED)).toBeNull();

    await pass(200);
    expect(screen.getByText(NOT_CHECKED)).toBeTruthy();
    expect(kept('lyra.portfolio.holdings')).not.toContain('NVDA');
    const again = screen.getByRole('button', { name: 'Add holding' }) as HTMLButtonElement;
    expect(again.disabled).toBe(false);

    price.stuck = false;
    fireEvent.click(again);
    await pass(0);
    expect(kept('lyra.portfolio.holdings')).toContain('NVDA');
  });

  it('the Watchlist form gives up after twelve seconds, saves nothing, and takes a second try', async () => {
    const { container } = render(<AddWatchRuleForm />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { value: 'BHP.AX' } });
    fireEvent.submit(container.querySelector('form')!);

    await pass(11_900);
    expect((screen.getByRole('button', { name: 'Adding...' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(NOT_CHECKED)).toBeNull();

    await pass(200);
    expect(screen.getByText(NOT_CHECKED)).toBeTruthy();
    expect(kept('lyra.watchlist.items')).not.toContain('BHP.AX');
    expect((screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement).disabled).toBe(false);

    price.stuck = false;
    fireEvent.submit(container.querySelector('form')!);
    await pass(0);
    expect(kept('lyra.watchlist.items')).toContain('BHP.AX');
  });
});
