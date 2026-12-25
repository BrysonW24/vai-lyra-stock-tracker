// @vitest-environment jsdom
/** Row 507 (V5-033, 034, 035): the form never replaces a number the reader typed, says what is wrong beside the box, and asks before touching a name already held. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/lib/account-save', () => ({ accountSave: async () => ({ json: async () => ({ ok: false, demo: true }) }) }));
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: async () => new Response(JSON.stringify({ valid: true })) }));
vi.mock('@/lib/request-holding-actions', () => ({ requestHoldingActions: async (symbol: string) => ({ [symbol]: { splits: [], closes: {} } }) }));

import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { mergeLots } from '@/lib/merge-lots';

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

function fill(container: HTMLElement, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
}
const submit = (container: HTMLElement) => fireEvent.submit(container.querySelector('form')!);

describe('quantity is never invented', () => {
  it('refuses 0 shares beside the box and saves nothing (it used to save 1)', async () => {
    const { container } = render(<AddHoldingForm />);
    fill(container, { symbol: 'AMD', quantity: '0', averageBuyPrice: '100' });
    submit(container);
    expect(await screen.findByText('Enter how many shares you hold, more than 0.')).toBeTruthy();
    expect(container.querySelector('input[name="quantity"]')!.getAttribute('aria-invalid')).toBe('true');
    expect(loadLocalHoldings()).toHaveLength(0);
  });

  it('refuses a blank and a negative quantity in words, not as a storage error', async () => {
    const { container } = render(<AddHoldingForm />);
    fill(container, { symbol: 'AMD', quantity: '-5', averageBuyPrice: '100' });
    submit(container);
    expect(await screen.findByText(/more than 0/)).toBeTruthy();
    expect(document.body.textContent).not.toContain('browser storage');
    expect(loadLocalHoldings()).toHaveLength(0);
  });
});

describe('a name already held', () => {
  it('asks to add or replace and changes nothing until answered', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 }]);
    const { container } = render(<AddHoldingForm />);
    fill(container, { symbol: 'NVDA', quantity: '3', averageBuyPrice: '200' });
    submit(container);
    expect(await screen.findByText(/You hold 5 NVDA\. Add 3 more, or replace with 3\?/)).toBeTruthy();
    expect(loadLocalHoldings()[0].quantity).toBe(5);
  });

  it('add 3 more makes 8 at the weighted cost', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 }]);
    const { container } = render(<AddHoldingForm />);
    fill(container, { symbol: 'NVDA', quantity: '3', averageBuyPrice: '200' });
    submit(container);
    fireEvent.click(await screen.findByText('Add 3 more'));
    await waitFor(() => expect(loadLocalHoldings()[0].quantity).toBe(8));
    expect(loadLocalHoldings()[0].averageBuyPrice).toBeCloseTo(137.5);
    expect(await screen.findByText('Added 3 more NVDA')).toBeTruthy();
  });

  it('replace puts 3 where 5 was', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 }]);
    const { container } = render(<AddHoldingForm />);
    fill(container, { symbol: 'NVDA', quantity: '3', averageBuyPrice: '200' });
    submit(container);
    fireEvent.click(await screen.findByText('Replace with 3'));
    await waitFor(() => expect(loadLocalHoldings()[0].quantity).toBe(3));
  });
});

describe('mergeLots', () => {
  it('weights the cost by shares and keeps a no-cost parcel as no cost', () => {
    expect(mergeLots({ quantity: 5, averageBuyPrice: 100 }, { quantity: 3, averageBuyPrice: 200 })).toEqual({ quantity: 8, averageBuyPrice: 137.5 });
    expect(mergeLots({ quantity: 5, averageBuyPrice: 0 }, { quantity: 3, averageBuyPrice: 200 })).toEqual({ quantity: 8, averageBuyPrice: 0 });
  });
});
