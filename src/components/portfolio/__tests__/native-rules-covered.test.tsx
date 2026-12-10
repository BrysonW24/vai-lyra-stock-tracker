// @vitest-environment jsdom
/**
 * Both forms are noValidate, which switches off every native check. Each rule they had is covered by our own
 * check and sentence: required (quantity), min (level, price, fee), type=number badInput (a half-typed "1e"
 * reads as '' and must never pass as a blank, "no level" or "no fee"), step=any (accepts everything).
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
const saved: unknown[] = [];
vi.mock('@/lib/account-save', () => ({ accountSave: async (...args: unknown[]) => (saved.push(args), { json: async () => ({ ok: false, demo: true }) }) }));

import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { HoldingPlans } from '@/components/portfolio/HoldingPlans';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  saved.length = 0;
});

/** jsdom does not model a half-typed number, so the box reports badInput the way a browser does. */
function halfTyped(input: HTMLInputElement) {
  Object.defineProperty(input, 'validity', { value: { badInput: true }, configurable: true });
  fireEvent.change(input, { target: { value: '5' } });
  Object.defineProperty(input, 'validity', { value: { badInput: true }, configurable: true });
  fireEvent.change(input, { target: { value: '' } });
}
const field = (container: HTMLElement, name: string) => container.querySelector(`input[name="${name}"]`) as HTMLInputElement;
const type = (container: HTMLElement, name: string, value: string) => fireEvent.change(field(container, name), { target: { value } });
const submit = (container: HTMLElement) => fireEvent.submit(container.querySelector('form')!);

describe('add-holding form without native validation', () => {
  it('required: a blank quantity is refused in words', async () => {
    const { container } = render(<AddHoldingForm />);
    type(container, 'symbol', 'AMD');
    type(container, 'averageBuyPrice', '100');
    submit(container);
    expect(await screen.findByText('Enter how many shares you hold, more than 0.')).toBeTruthy();
    expect(saved).toHaveLength(0);
  });

  it('min: a negative price and a negative fee are refused in words', async () => {
    const { container } = render(<AddHoldingForm />);
    type(container, 'symbol', 'AMD');
    type(container, 'quantity', '5');
    type(container, 'averageBuyPrice', '-1');
    type(container, 'brokerageFee', '-2');
    submit(container);
    expect(await screen.findByText(/Enter the average price you paid per share, above 0\./)).toBeTruthy();
    expect(screen.getByText('Fees cannot be below 0. Enter the amount, or leave it empty.')).toBeTruthy();
    expect(saved).toHaveLength(0);
  });

  it('badInput: a half-typed fee is refused, never saved as "no fee"', async () => {
    const { container } = render(<AddHoldingForm />);
    type(container, 'symbol', 'AMD');
    type(container, 'quantity', '5');
    type(container, 'averageBuyPrice', '100');
    halfTyped(field(container, 'brokerageFee'));
    submit(container);
    expect(await screen.findByText('Fees cannot be below 0. Enter the amount, or leave it empty.')).toBeTruthy();
    expect(saved).toHaveLength(0);
  });

  it('badInput: a half-typed quantity and price are refused, not read as blanks that pass', async () => {
    const { container } = render(<AddHoldingForm />);
    type(container, 'symbol', 'AMD');
    halfTyped(field(container, 'quantity'));
    halfTyped(field(container, 'averageBuyPrice'));
    submit(container);
    expect(await screen.findByText('Enter how many shares you hold, more than 0.')).toBeTruthy();
    expect(screen.getByText(/Enter the average price you paid per share/)).toBeTruthy();
  });
});

describe('plan form without native validation', () => {
  function server() {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true, owner: 'u1', plans: [] }))));
  }
  async function open() {
    server();
    render(<HoldingPlans holdings={[{ symbol: 'NVDA', currency: 'USD' }]} solo={false} todayIso="2026-12-07" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add plan for NVDA' }));
    return screen.getByLabelText('Your level (price)') as HTMLInputElement;
  }

  it('min: a level of -5 is refused with the sentence', async () => {
    const level = await open();
    fireEvent.change(level, { target: { value: '-5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(await screen.findByText('Level must be more than 0. Leave it empty for no level.')).toBeTruthy();
  });

  it('badInput: a half-typed level is refused with the same sentence, never saved as "no level"', async () => {
    const level = await open();
    halfTyped(level);
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(await screen.findByText('Level must be more than 0. Leave it empty for no level.')).toBeTruthy();
  });
});
