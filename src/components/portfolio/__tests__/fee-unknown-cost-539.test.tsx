// @vitest-environment jsdom
/**
 * Row 539 (V6-014): a brokerage fee typed before "I don't know my cost" was ticked used to be kept
 * and saved with a holding that has no cost. Ticking the box now turns the fee box off, shows it
 * empty, says why, and saves the holding with no fee.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: async () => new Response(JSON.stringify({ valid: true })) }));
const sent = vi.hoisted(() => ({ bodies: [] as Array<Record<string, unknown>> }));
vi.mock('@/lib/account-save', () => ({
  accountSave: async (_url: string, init: RequestInit) => {
    sent.bodies.push(JSON.parse(String(init.body)));
    return { json: async () => ({ ok: false, demo: true }) };
  },
}));

import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { loadLocalHoldings } from '@/lib/local-portfolio';

beforeEach(() => {
  window.localStorage.clear();
  sent.bodies = [];
});
afterEach(cleanup);

const input = (container: HTMLElement, name: string) => container.querySelector(`input[name="${name}"]`) as HTMLInputElement;

describe('a fee with no cost (V6-014)', () => {
  it('is cleared and turned off when "I don\'t know my cost" is ticked, and not saved', async () => {
    const { container } = render(<AddHoldingForm />);
    fireEvent.change(input(container, 'symbol'), { target: { value: 'NVDA' } });
    fireEvent.change(input(container, 'quantity'), { target: { value: '3' } });
    fireEvent.change(input(container, 'brokerageFee'), { target: { value: '9.5' } });
    fireEvent.click(screen.getByLabelText("I don't know my cost"));

    expect(input(container, 'brokerageFee').disabled).toBe(true);
    expect(input(container, 'brokerageFee').value).toBe('');
    expect(container.querySelector('[data-fee-off]')?.textContent).toBe('With no cost saved, fees are left out too.');

    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(loadLocalHoldings()).toHaveLength(1));
    expect(loadLocalHoldings()[0].brokerageFee).toBeUndefined();
    expect(sent.bodies[0]).toMatchObject({ averageBuyPrice: '', brokerageFee: '' });
  });

  it('keeps the fee when the box is unticked again', () => {
    const { container } = render(<AddHoldingForm />);
    fireEvent.change(input(container, 'brokerageFee'), { target: { value: '9.5' } });
    const box = screen.getByLabelText("I don't know my cost");
    fireEvent.click(box);
    fireEvent.click(box);
    expect(input(container, 'brokerageFee').disabled).toBe(false);
    expect(input(container, 'brokerageFee').value).toBe('9.5');
    expect(container.querySelector('[data-fee-off]')).toBeNull();
  });
});
