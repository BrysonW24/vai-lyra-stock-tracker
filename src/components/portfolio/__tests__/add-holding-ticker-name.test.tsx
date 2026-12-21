// @vitest-environment jsdom
/**
 * Add holding's ticker box, as portfolio.html draws it filled: "MSFT · Microsoft". The company shows once a
 * name is picked or the box is left, never while it is typed in, and is never saved as part of the ticker.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/lib/account-save', () => ({ accountSave: async () => ({ json: async () => ({ ok: false, demo: true }) }) }));
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: async () => new Response(JSON.stringify({ valid: true })) }));

import { AddHoldingForm, typedTicker } from '@/components/portfolio/AddHoldingForm';
import { loadLocalHoldings } from '@/lib/local-portfolio';

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

const box = (container: HTMLElement) => container.querySelector('input[name="symbol"]') as HTMLInputElement;
const SHOWN = 'MSFT · Microsoft';

describe('what was typed into the ticker box', () => {
  it('is the box\'s own text while the box shows the ticker alone', () => {
    expect(typedTicker('MSF', 'MS', 'MS')).toBe('MSF');
    expect(typedTicker('', 'M', 'M')).toBe('');
  });

  it('never takes the company\'s name for part of the ticker', () => {
    // A key after the name carries on the ticker.
    expect(typedTicker(`${SHOWN}X`, SHOWN, 'MSFT')).toBe('MSFTX');
    // Backspace takes from the name, and the ticker stays.
    expect(typedTicker('MSFT · Microsof', SHOWN, 'MSFT')).toBe('MSFT');
    expect(typedTicker('MSFT ·', SHOWN, 'MSFT')).toBe('MSFT');
    // Typed over the whole line.
    expect(typedTicker('A', SHOWN, 'MSFT')).toBe('A');
    // Typed inside the ticker.
    expect(typedTicker('MSFTX · Microsoft', SHOWN, 'MSFT')).toBe('MSFTX');
  });
});

describe('the ticker box', () => {
  it('holds the ticker alone while it is typed in, and adds the company once the box is left', async () => {
    const { container } = render(<AddHoldingForm />);
    fireEvent.focus(box(container));
    fireEvent.change(box(container), { target: { value: 'msft' } });
    expect(box(container).value).toBe('MSFT');
    fireEvent.blur(box(container));
    await waitFor(() => expect(box(container).value).toBe(SHOWN));
    // Back in the box, it is the ticker alone again, ready to edit.
    fireEvent.focus(box(container));
    expect(box(container).value).toBe('MSFT');
  });

  it('shows the company as soon as a suggestion is picked', async () => {
    const { container } = render(<AddHoldingForm />);
    fireEvent.focus(box(container));
    fireEvent.change(box(container), { target: { value: 'MSF' } });
    fireEvent.click((await screen.findByText('Microsoft')).closest('button')!);
    expect(box(container).value).toBe(SHOWN);
    // A key typed straight after picking carries on the ticker, not the name.
    fireEvent.change(box(container), { target: { value: `${SHOWN}X` } });
    expect(box(container).value).toBe('MSFTX');
  });

  it('leaves a ticker Lyra cannot put a company to as it was typed', async () => {
    const { container } = render(<AddHoldingForm />);
    fireEvent.focus(box(container));
    fireEvent.change(box(container), { target: { value: 'ZZZQ' } });
    fireEvent.blur(box(container));
    await new Promise((done) => setTimeout(done, 250));
    expect(box(container).value).toBe('ZZZQ');
  });

  it('saves the ticker, not the line the box shows', async () => {
    const { container } = render(<AddHoldingForm />);
    fireEvent.focus(box(container));
    fireEvent.change(box(container), { target: { value: 'MSFT' } });
    fireEvent.blur(box(container));
    await waitFor(() => expect(box(container).value).toBe(SHOWN));
    fireEvent.change(container.querySelector('input[name="quantity"]')!, { target: { value: '10' } });
    fireEvent.change(container.querySelector('input[name="averageBuyPrice"]')!, { target: { value: '400' } });
    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(loadLocalHoldings()).toHaveLength(1));
    expect(loadLocalHoldings()[0]).toMatchObject({ symbol: 'MSFT', quantity: 10, averageBuyPrice: 400 });
  });
});
