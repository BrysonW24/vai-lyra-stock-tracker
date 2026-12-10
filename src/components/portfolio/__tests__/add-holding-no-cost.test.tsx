// @vitest-environment jsdom
/** Row 502: on Solo a holding can be added with "I don't know my cost"; it is kept with no cost, not blocked on a blank price. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const configured = vi.hoisted(() => ({ value: false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => configured.value, createSupabaseBrowserClient: () => null }));
vi.mock('@/lib/account-save', () => ({ accountSave: async () => ({ json: async () => ({ ok: false, demo: true }) }) }));

import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { loadLocalHoldings } from '@/lib/local-portfolio';

beforeEach(() => {
  configured.value = false;
  window.localStorage.clear();
});
afterEach(cleanup);

describe('Add a holding without a cost', () => {
  it('saves a Solo holding with no cost when the box is ticked and the price is blank', async () => {
    const { container } = render(<AddHoldingForm />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { value: 'NVDA' } });
    fireEvent.change(container.querySelector('input[name="quantity"]')!, { target: { value: '3' } });
    fireEvent.click(screen.getByLabelText("I don't know my cost"));
    expect((container.querySelector('input[name="averageBuyPrice"]') as HTMLInputElement).disabled).toBe(true);
    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(loadLocalHoldings()).toHaveLength(1));
    expect(loadLocalHoldings()[0]).toMatchObject({ symbol: 'NVDA', quantity: 3, averageBuyPrice: 0 });
  });

  it('asks for the price, in words beside the box, until the box is ticked', async () => {
    const { container } = render(<AddHoldingForm />);
    fireEvent.change(container.querySelector('input[name="symbol"]')!, { target: { value: 'NVDA' } });
    fireEvent.change(container.querySelector('input[name="quantity"]')!, { target: { value: '3' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText(/Enter your average price/)).toBeTruthy();
    expect(loadLocalHoldings()).toHaveLength(0);
  });

  it('does not offer the route on an account, whose save needs a cost', () => {
    configured.value = true;
    render(<AddHoldingForm />);
    expect(screen.queryByLabelText("I don't know my cost")).toBeNull();
  });
});
