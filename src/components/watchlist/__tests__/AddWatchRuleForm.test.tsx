// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddWatchRuleForm } from '@/components/watchlist/AddWatchRuleForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false }));
vi.mock('@/lib/account-save', () => ({ accountSave: async () => ({ json: async () => ({ ok: false, demo: true }) }) }));

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', { value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, configurable: true });
});
afterEach(cleanup);

describe('watch rule form width', () => {
  // The two threshold fields share a row in a 360px column. An input keeps its built-in width
  // unless told otherwise, which pushed "Signal score" past the edge of the screen at 1280.
  it.each(['targetPrice', 'targetSignalScore'])('%s can shrink to its column', (name) => {
    const { container } = render(<AddWatchRuleForm />);
    const classes = container.querySelector(`input[name="${name}"]`)!.classList;
    expect(classes.contains('w-full')).toBe(true);
    expect(classes.contains('min-w-0')).toBe(true);
  });
});

describe('the add message on Solo (row 332)', () => {
  const add = async (symbol: string) => {
    const { container } = render(<AddWatchRuleForm />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { name: 'symbol', value: symbol } });
    fireEvent.submit(container.querySelector('form')!);
    return container;
  };

  it('says a name outside the scan is not scored, in the message at the moment it is added', async () => {
    const container = await add('COST');
    await waitFor(() => expect(container.textContent).toContain('Watching COST - saved on this device. Not scored on Solo.'));
  });

  it('adds nothing about scoring for a name Lyra scans', async () => {
    const container = await add('NVDA');
    await waitFor(() => expect(container.textContent).toContain('Watching NVDA - saved on this device'));
    expect(container.textContent).not.toContain('Not scored on Solo');
  });
});

describe('a level that would be thrown away is refused in words (V5-038)', () => {
  function fill(container: HTMLElement, values: Record<string, string>) {
    for (const [name, value] of Object.entries(values)) fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
  }
  it('says so for a negative price and a score of 150, and saves neither', async () => {
    const { container } = render(<AddWatchRuleForm />);
    fill(container, { symbol: 'NVDA', targetPrice: '-10', targetSignalScore: '150' });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText(/Buy under must be a price above 0/)).toBeTruthy();
    expect(screen.getByText(/Score must be from 1 to 100/)).toBeTruthy();
    expect(screen.queryByText(/Watching NVDA/)).toBeNull();
  });
  it('says it replaced an earlier rule for the same name', async () => {
    const store = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', { value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, configurable: true });
    const { container } = render(<AddWatchRuleForm />);
    fill(container, { symbol: 'NVDA', targetPrice: '130' });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText(/Watching NVDA - saved on this device/)).toBeTruthy();
    fill(container, { symbol: 'NVDA', targetPrice: '120' });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText(/Replaced your earlier rule for NVDA/)).toBeTruthy();
  });
});

describe('half-typed numbers are refused with the same sentence (follow-up to #369)', () => {
  it('"1e" in the price and "5." style leftovers are not read as no level', async () => {
    const { container } = render(<AddWatchRuleForm />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { value: 'NVDA' } });
    fireEvent.change(container.querySelector('input[name="targetPrice"]')!, { target: { value: '1e' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText('Buy under must be a price above 0. Leave it empty for no price level.')).toBeTruthy();
  });
});
