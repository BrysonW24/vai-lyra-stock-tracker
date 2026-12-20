// @vitest-environment jsdom
/**
 * Board row 460. A form says what is wrong under the box it is wrong in, in a plain sentence, and
 * does not save or work anything out from it. Covered here: the trade plan and the Solo profile.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountSettings } from '@/components/AccountSettings';
import { TradePlanCard, type PlanSymbolContext } from '@/components/plan/TradePlanCard';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

beforeEach(() => {
  installMemoryStorage();
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The sentence a field points at with aria-describedby, or null when it points at none. */
const errorOf = (field: HTMLElement) => {
  const id = field.getAttribute('aria-describedby');
  return id ? document.getElementById(id)?.textContent ?? null : null;
};
const type = (label: RegExp | string, value: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  return field;
};

describe('trade plan', () => {
  const symbols: PlanSymbolContext[] = [{ symbol: 'NVDA', name: 'Nvidia', close: 200, status: 'strong_setup', outcome: null }];
  const plan = () =>
    render(<TradePlanCard symbols={symbols} defaultAccountSize={10000} baseCurrency="USD" defaultMaxPositionPct={20} crossCurrencyDefault={false} hasCapitalOnFile />);

  it('ties every label to its box', () => {
    plan();
    expect(screen.getByRole('button', { name: /Change ticker, currently NVDA/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    for (const label of [ /^Price you would buy at/, /^Get out at/, /^Hope to sell at/, /^Account size/, /^At risk if the stop is hit/, /^Most in one name/]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
  });

  it('says a stop above the entry is on the wrong side, and does not call it "No stop set"', () => {
    plan();
    const stop = type(/^Get out at/, '250');
    expect(stop.getAttribute('aria-invalid')).toBe('true');
    expect(errorOf(stop)).toBe('A stop for a buy must be below the entry. Enter a lower price.');
    expect(screen.queryByText(/No stop set/)).toBeNull();
    // No size or worst case is worked out from it.
    expect(screen.queryByText('Example size')).toBeNull();
    expect(screen.getByText('One box needs fixing')).toBeTruthy();
  });

  it('says a target below the entry is on the wrong side', () => {
    plan();
    expect(errorOf(type(/^Hope to sell at/, '100'))).toBe('A target for a buy must be above the entry. Enter a higher price.');
  });

  it('gives the range for risk and for max position, and sizes nothing outside it', () => {
    plan();
    fireEvent.click(screen.getByRole('button', { name: /^Your limits/ }));
    expect(errorOf(type(/^At risk if the stop is hit/, '150'))).toBe('Risk must be between 0.1 and 5%.');
    expect(errorOf(type(/^Most in one name/, '-5'))).toBe('Max position must be between 1 and 100%.');
    expect(screen.getByText('2 boxes need fixing')).toBeTruthy();
    expect(screen.queryByText('Example size')).toBeNull();
  });

  it('refuses a price of twenty 9s in a sentence', () => {
    plan();
    expect(errorOf(type(/^Price you would buy at/, '9'.repeat(20)))).toBe('That price is too large. Enter a price under 1,000,000.');
    expect(screen.queryByText(/No whole share fits/)).toBeNull();
  });

  it('shows the plan again, with no error left, once the boxes are right', () => {
    plan();
    const stop = type(/^Get out at/, '250');
    fireEvent.change(stop, { target: { value: '190' } });
    expect(stop.getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Example size')).toBeTruthy();
    expect(screen.getByText('If the stop is hit')).toBeTruthy();
  });

  it('leaves an empty entry box as a prompt, not an error', () => {
    plan();
    const entry = type(/^Price you would buy at/, '');
    expect(entry.getAttribute('aria-invalid')).toBeNull();
    expect(screen.getByText('Enter a positive USD entry price')).toBeTruthy();
  });
});

describe('Solo profile', () => {
  const stored = () => JSON.parse(window.localStorage.getItem('lyra.account.profile') ?? 'null') as { email?: string } | null;

  it('gives the name and email boxes a 44px height on a phone, with or without an error', () => {
    render(<AccountSettings section="profile" />);
    const tall = (box: HTMLElement) => (box.getAttribute('class') ?? '').split(/\s+/).includes('max-sm:min-h-[44px]');
    expect(tall(screen.getByLabelText('Display name'))).toBe(true);
    expect(tall(screen.getByLabelText(/Email/))).toBe(true);
    type(/Email/, 'not an email');
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(screen.getByLabelText(/Email/).getAttribute('aria-invalid')).toBe('true');
    expect(tall(screen.getByLabelText(/Email/))).toBe(true);
  });

  it('does not save "not an email", shows no tick, and says what to type under the box', () => {
    render(<AccountSettings section="profile" />);
    const email = type(/Email/, 'not an email');
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(errorOf(email)).toBe('That does not look like an email address. Type it like name@example.com, or leave it empty.');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(email);
    expect(stored()).toBeNull();
    expect(screen.queryByText('Saved')).toBeNull();
  });

  it('clears the sentence when the box is edited and saves a real address', () => {
    render(<AccountSettings section="profile" />);
    const email = type(/Email/, 'not an email');
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    fireEvent.change(email, { target: { value: 'sam@example.com' } });
    expect(email.getAttribute('aria-invalid')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(stored()?.email).toBe('sam@example.com');
    expect(screen.getByText('Saved')).toBeTruthy();
  });

  it('saves with the email left empty, and caps the name box', () => {
    render(<AccountSettings section="profile" />);
    expect((screen.getByLabelText('Display name') as HTMLInputElement).maxLength).toBe(60);
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(stored()).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
