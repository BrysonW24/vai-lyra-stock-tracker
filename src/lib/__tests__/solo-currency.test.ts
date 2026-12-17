// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { soloCurrency } from '@/lib/solo-currency';
import { loadSavedSetup } from '@/lib/saved-profile';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

const PROFILE = 'lyra.account.profile';
const SUMMARY = 'lyra.onboarding.summary';
const profile = (extra: Record<string, unknown>) => localStorage.setItem(PROFILE, JSON.stringify({ displayName: '', avatarEmoji: 'x', email: '', region: 'Australia', ...extra }));
const summary = (baseCurrency?: string) => localStorage.setItem(SUMMARY, JSON.stringify({ onboarded: true, tradedBefore: 'no', portfolioCount: 0, watchlistCount: 0, capital: baseCurrency ? { baseCurrency } : {} }));

beforeEach(() => installMemoryStorage());

describe('the Solo reader\'s currency, from one place', () => {
  it('is none with nothing saved, and an empty profile currency is not a choice', () => {
    expect(soloCurrency()).toBeNull();
    profile({ baseCurrency: '' });
    expect(soloCurrency()).toBeNull();
  });

  it('uses the profile currency the reader picked, AUD included', () => {
    profile({ baseCurrency: 'AUD', baseCurrencyChosen: true });
    expect(soloCurrency()).toBe('AUD');
  });

  it('does not take a stored AUD with no pick behind it for a choice, but any other code is one', () => {
    profile({ baseCurrency: 'AUD' });
    expect(soloCurrency()).toBeNull();
    profile({ baseCurrency: 'NZD' });
    expect(soloCurrency()).toBe('NZD');
  });

  it('prefers "Your money" when both were chosen and differ', () => {
    profile({ baseCurrency: 'USD', baseCurrencyChosen: true });
    summary('GBP');
    expect(soloCurrency()).toBe('GBP');
  });

  it('falls to the profile when "Your money" has no currency', () => {
    summary();
    profile({ baseCurrency: 'AUD', baseCurrencyChosen: true });
    expect(soloCurrency()).toBe('AUD');
  });

  it('writes nothing', () => {
    profile({ baseCurrency: 'AUD', baseCurrencyChosen: true });
    const before = localStorage.getItem(PROFILE);
    soloCurrency();
    expect(localStorage.getItem(PROFILE)).toBe(before);
    expect(localStorage.getItem(SUMMARY)).toBeNull();
  });

  it('starts the "Your money" step on the profile choice, and on its own currency when it has one', async () => {
    profile({ baseCurrency: 'AUD', baseCurrencyChosen: true });
    expect((await loadSavedSetup(false)).currency).toEqual({ state: 'saved', value: 'AUD' });
    summary('GBP');
    expect((await loadSavedSetup(false)).currency).toEqual({ state: 'none' });
  });
});
