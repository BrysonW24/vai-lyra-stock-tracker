// @vitest-environment jsdom
/** Row 507: a plan level is kept or refused, never changed: a half-typed "1e" and "-5" are refused with a sentence. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HoldingPlans } from '@/components/portfolio/HoldingPlans';

const held = [{ symbol: 'NVDA', currency: 'USD' }];

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
    configurable: true,
  });
});
afterEach(cleanup);

async function open() {
  render(<HoldingPlans holdings={held} solo todayIso="2026-12-07" />);
  fireEvent.click(await screen.findByRole('button', { name: 'Add plan for NVDA' }));
  fireEvent.change(screen.getByLabelText('Why you own it'), { target: { value: 'chips' } });
}

describe('a typed plan level', () => {
  it('refuses a half-typed 1e instead of saving the plan with no level', async () => {
    await open();
    const level = screen.getByLabelText(/Your level/) as HTMLInputElement;
    // jsdom has no half-typed state: report what a browser reports for "1e" (an empty value with badInput).
    Object.defineProperty(level, 'validity', { value: { badInput: true }, configurable: true });
    fireEvent.change(level, { target: { value: '5' } });
    Object.defineProperty(level, 'validity', { value: { badInput: true }, configurable: true });
    fireEvent.change(level, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(await screen.findByText(/Finish the number, or clear the box for no level/)).toBeTruthy();
    expect(window.localStorage.getItem('lyra.holding.plans')).toBeNull();
  });

  it('refuses -5 and saves nothing', async () => {
    await open();
    fireEvent.change(screen.getByLabelText(/Your level/), { target: { value: '-5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(await screen.findByText('Your level must be a price above 0.')).toBeTruthy();
    expect(window.localStorage.getItem('lyra.holding.plans')).toBeNull();
  });

  it('refuses a half-typed optional range end instead of silently saving a single level', async () => {
    await open();
    fireEvent.change(screen.getByLabelText(/Your level/), { target: { value: '100' } });
    const end = screen.getByLabelText(/Other end of your range/) as HTMLInputElement;
    Object.defineProperty(end, 'validity', { value: { badInput: true }, configurable: true });
    fireEvent.change(end, { target: { value: '5' } });
    fireEvent.change(end, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(await screen.findByText('Finish the other end of your range, or clear the box to leave it empty.')).toBeTruthy();
    expect(window.localStorage.getItem('lyra.holding.plans')).toBeNull();

    Object.defineProperty(end, 'validity', { value: { badInput: false }, configurable: true });
    fireEvent.change(end, { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    expect(window.localStorage.getItem('lyra.holding.plans')).toContain('"levelTo":120');
  });

  it('keeps Save plan and Cancel at 44px on a phone', async () => {
    await open();
    expect(screen.getByRole('button', { name: 'Save plan' }).className).toContain('min-h-11');
    expect(screen.getByRole('button', { name: 'Cancel' }).className).toContain('min-h-11');
  });
});
