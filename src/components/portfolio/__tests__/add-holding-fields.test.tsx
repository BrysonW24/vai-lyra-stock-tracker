// @vitest-environment jsdom
/**
 * V4-103. A wrong entry in "Add holding" used to be answered with "Could not save on this device.
 * Check browser storage permissions", which blamed the browser and named no box. Each box now says
 * what is wrong under it, and nothing is saved or sent until they are right.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { holdingProblems } from '@/components/forms/checks';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const hoisted = vi.hoisted(() => ({ account: false, listing: 'valid' as 'valid' | 'invalid' | 'unavailable' }));
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: async () => {
  if (hoisted.listing === 'unavailable') throw new Error('lookup unavailable');
  return new Response(JSON.stringify({ valid: hoisted.listing === 'valid' }));
} }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => hoisted.account,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));

let writes: string[] = [];
beforeEach(() => {
  writes = [];
  hoisted.account = false;
  hoisted.listing = 'valid';
  installMemoryStorage();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') writes.push(url);
    return new Response(JSON.stringify({ ok: true }));
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const box = (placeholder: string) => screen.getByPlaceholderText(placeholder) as HTMLInputElement;
const type = (placeholder: string, value: string) => fireEvent.change(box(placeholder), { target: { value } });
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Add holding' }));
/** The sentence a box points at with aria-describedby, or null when it points at none. */
const errorOf = (placeholder: string) => {
  const id = box(placeholder).getAttribute('aria-describedby');
  return id ? document.getElementById(id)?.textContent ?? null : null;
};
const stored = () => JSON.parse(window.localStorage.getItem('lyra.portfolio.holdings') ?? '[]') as Array<{ symbol: string; quantity: number }>;

describe('add holding, the one gradient button', () => {
  it('is Add holding, until the import beside it has its own Save', () => {
    const gradient = () => screen.getByRole('button', { name: 'Add holding' }).className.includes('--lyra-brand-gradient');
    const { rerender } = render(<AddHoldingForm />);
    expect(gradient()).toBe(true);
    rerender(<AddHoldingForm quiet />);
    expect(gradient()).toBe(false);
  });
});

describe('add holding, wrong entries', () => {
  it('names an unknown Solo listing beside its ticker and leaves the book unchanged', async () => {
    hoisted.listing = 'invalid';
    render(<AddHoldingForm />);
    type('Ticker', 'ZZZZQ');
    type('Quantity', '5');
    type('Average buy price', '12');
    add();
    await waitFor(() => expect(errorOf('Ticker')).toBe('No market listing found for this ticker.'));
    expect(box('Ticker').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(box('Ticker'));
    expect(stored()).toEqual([]);
    expect(document.body.textContent).not.toMatch(/storage permissions/i);
  });

  it('does not save a holding when the listing check is unavailable', async () => {
    hoisted.listing = 'unavailable';
    render(<AddHoldingForm />);
    type('Ticker', 'NVDA');
    type('Quantity', '5');
    type('Average buy price', '12');
    add();
    expect(await screen.findByText('Could not check this ticker right now. Try again before saving.')).toBeTruthy();
    expect(stored()).toEqual([]);
  });

  it('says what is wrong under each box, and saves nothing', async () => {
    render(<AddHoldingForm />);
    type('Ticker', 'ZZ ZZ');
    type('Quantity', '-5');
    type('Average buy price', '-3');
    type('Brokerage / fees', '-20');
    type('Purchase date', '2099-01-01');
    add();

    expect(errorOf('Ticker')).toBe('A ticker is up to 12 letters, digits, dots or dashes, like NVDA or BHP.AX.');
    expect(errorOf('Quantity')).toBe('Enter how many shares you hold, more than 0.');
    expect(errorOf('Average buy price')).toBe('Enter the average price you paid per share, above 0.');
    expect(errorOf('Brokerage / fees')).toBe('Fees cannot be below 0. Enter the amount, or leave it empty.');
    expect(errorOf('Purchase date')).toBe('That date is in the future. Pick today or an earlier day.');
    for (const name of ['Ticker', 'Quantity', 'Average buy price', 'Brokerage / fees', 'Purchase date']) expect(box(name).getAttribute('aria-invalid')).toBe('true');

    // The browser is not blamed, and the cursor goes to the first wrong box.
    expect(document.body.textContent).not.toMatch(/storage/i);
    expect(document.activeElement).toBe(box('Ticker'));
    await new Promise((done) => setTimeout(done, 20));
    expect(stored()).toEqual([]);
  });

  it('asks for the three boxes it needs when the form is empty, in its own words', () => {
    render(<AddHoldingForm />);
    // The browser's own "Please fill in this field" bubble is off; the page speaks instead.
    expect(box('Ticker').closest('form')?.noValidate).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
    add();
    expect(errorOf('Ticker')).toBe('Type the ticker, like NVDA or BHP.AX.');
    expect(errorOf('Quantity')).toBe('Enter how many shares you hold, more than 0.');
    expect(errorOf('Average buy price')).toBe('Enter the average price you paid per share, above 0.');
    expect(errorOf('Brokerage / fees')).toBeNull();
    expect(errorOf('Purchase date')).toBeNull();
  });

  it('sends nothing to an account while a box is wrong', async () => {
    hoisted.account = true;
    render(<AddHoldingForm />);
    type('Ticker', 'NVDA');
    type('Quantity', '0');
    type('Average buy price', '100');
    add();
    await new Promise((done) => setTimeout(done, 20));
    expect(writes).toEqual([]);
    expect(errorOf('Quantity')).toBe('Enter how many shares you hold, more than 0.');
  });

  it('clears each sentence as its box is fixed, then saves', async () => {
    render(<AddHoldingForm />);
    type('Ticker', 'NVDA');
    type('Quantity', '-5');
    type('Average buy price', '100');
    add();
    expect(errorOf('Quantity')).not.toBeNull();

    type('Quantity', '5');
    expect(errorOf('Quantity')).toBeNull();
    expect(box('Quantity').getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    add();
    await waitFor(() => expect(stored()).toEqual([expect.objectContaining({ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 })]));
    expect(await screen.findByText('Added NVDA')).toBeTruthy();
    // A fresh form is not marked wrong for being empty.
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('the boxes on a phone', () => {
  it('are 44px high with 16px text, so they can be tapped and iOS does not zoom', () => {
    render(<AddHoldingForm />);
    for (const name of ['Ticker', 'Quantity', 'Average buy price', 'Brokerage / fees', 'Purchase date', 'Notes']) {
      const classes = (box(name).getAttribute('class') ?? '').split(/\s+/);
      expect(classes).toEqual(expect.arrayContaining(['h-11', 'text-body', 'min-w-0']));
    }
    expect((screen.getByRole('button', { name: 'Add holding' }).getAttribute('class') ?? '').split(/\s+/)).toContain('min-h-11');
  });
});

const classesOf = (el: Element) => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
/** Font size in px on a phone, from the size classes an element carries. The page font is 15px. */
const SIZES: Record<string, number> = { body: 16, sub: 14, xs: 12, sm: 13.125, base: 15, lg: 16.875, xl: 18.75, '2xl': 22.5 };
function phoneSize(el: Element): number | null {
  const classes = classesOf(el);
  const phone = classes.map((cls) => cls.match(/^max-(?:sm|md):text-(xs|sm|base|lg|xl|2xl)$/)).find(Boolean);
  if (phone) return SIZES[phone[1]];
  for (const cls of classes) {
    const px = cls.match(/^text-\[(\d+(?:\.\d+)?)px\]$/);
    if (px) return Number(px[1]);
    const named = cls.match(/^text-(body|sub|xs|sm|base|lg|xl|2xl)$/);
    if (named) return SIZES[named[1]];
  }
  return null;
}
/** Every piece of text under `root` that would paint under 12px on a phone, as "words (size)". */
function textUnder12(root: Element): string[] {
  const small: string[] = [];
  for (const el of root.querySelectorAll('*')) {
    const words = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent?.trim() ?? '').join(' ').trim();
    if (!words) continue;
    let size: number | null = null;
    for (let at: Element | null = el; at && size === null; at = at.parentElement) size = phoneSize(at);
    if (size !== null && size < 12) small.push(`${words} (${size}px)`);
  }
  return small;
}

describe('add holding text on a phone', () => {
  it('has no text under 12px, empty or with every box wrong', () => {
    const { container } = render(<AddHoldingForm />);
    expect(textUnder12(container)).toEqual([]);
    const more = screen.getByRole('button', { name: 'More' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(screen.getByRole('button', { name: 'Less' }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('spinbutton', { name: 'Brokerage / fees' })).toBeTruthy();
    // The sentences under the boxes count too.
    add();
    expect(screen.getAllByRole('alert').length + container.querySelectorAll('[id][class*="text-"]').length).toBeGreaterThan(0);
    expect(textUnder12(container)).toEqual([]);
  });
});

describe('holdingProblems', () => {
  const ok = { symbol: 'BHP.AX', quantity: '10', averageBuyPrice: '41.2', brokerageFee: '', purchaseDate: '' };
  it('passes a right entry, with or without the optional boxes', () => {
    expect(holdingProblems(ok, '2026-12-10')).toEqual({});
    expect(holdingProblems({ ...ok, brokerageFee: '0', purchaseDate: '2026-12-10' }, '2026-12-10')).toEqual({});
  });
  it('takes the day it is given as today, not the clock', () => {
    expect(holdingProblems({ ...ok, purchaseDate: '2026-12-11' }, '2026-12-10').purchaseDate).toBe('That date is in the future. Pick today or an earlier day.');
    expect(holdingProblems({ ...ok, purchaseDate: '2026-12-11' }, '2026-12-11').purchaseDate).toBeUndefined();
  });
});

describe('add holding with "I don\'t know my cost" ticked', () => {
  it('never marks the switched-off price box wrong, and still names the other boxes', () => {
    render(<AddHoldingForm />);
    fireEvent.click(screen.getByLabelText("I don't know my cost"));
    add();
    expect(errorOf('Ticker')).toBe('Type the ticker, like NVDA or BHP.AX.');
    expect(errorOf('Quantity')).toBe('Enter how many shares you hold, more than 0.');
    expect(box('Average buy price').disabled).toBe(true);
    expect(errorOf('Average buy price')).toBeNull();
    expect(box('Average buy price').getAttribute('aria-invalid')).not.toBe('true');
  });

  it('saves the holding with no cost once the ticker and quantity are right', async () => {
    render(<AddHoldingForm />);
    type('Ticker', 'NVDA');
    type('Quantity', '3');
    fireEvent.click(screen.getByLabelText("I don't know my cost"));
    add();
    await waitFor(() => expect(stored()).toEqual([expect.objectContaining({ symbol: 'NVDA', quantity: 3, averageBuyPrice: 0 })]));
  });
});
