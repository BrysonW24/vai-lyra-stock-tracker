// @vitest-environment jsdom
/**
 * The three onboarding steps that drew in 8-11px type with 26-31px controls (the strategy picker,
 * the watchlist step and the alerts step) keep the kit's floor: nothing under 12px, and every button,
 * number box and time box at least 44px. Looks only: what each step shows and saves is unchanged.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ALERTS, DEFAULT_WATCHLIST_ALERT_PCTS } from '@/lib/onboarding';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true, createClient: () => null }));

import { StrategyPicker } from '@/components/onboarding/StrategyPicker';
import { WatchlistBuilder } from '@/components/onboarding/WatchlistBuilder';
import { AlertPreferencePanel } from '@/components/onboarding/AlertPreferencePanel';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const UNDER_FLOOR = /\btext-\[(8|9|10|11)px\]|\btext-2xs\b/;
const SMALL_CONTROL = /(^|\s)(h|min-h)-(6|7|8|9)(\s|$)|max-lg:min-h/;
const under = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('[class]'))
    .filter((el) => UNDER_FLOOR.test(String(el.getAttribute('class'))))
    .map((el) => el.textContent);
/** Buttons and boxes that are not 44px tall. A 44px target is h-11 or min-h-11 (or min-h-[44px]). */
const shortControls = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('button, input'))
    .filter((el) => el.getAttribute('role') !== 'switch' && el.tabIndex >= 0)
    .filter((el) => {
      const c = String(el.getAttribute('class'));
      return SMALL_CONTROL.test(c) || !/(^|\s)(min-h-11|h-11|min-h-\[44px\])(\s|$)/.test(c);
    })
    .map((el) => el.getAttribute('aria-label') ?? el.textContent);

describe('strategy picker in the first run', () => {
  it('draws its questions, match and the advanced picker at 12px or more, with 44px buttons and boxes', () => {
    const { container } = render(
      <StrategyPicker
        value={{ strategyId: 'momentum-recovery', overrides: { activity: 'weekly', risk: 'balanced' } }}
        onChange={() => {}}
        onNext={() => {}}
      />,
    );
    fireEvent.click(screen.getByText(/Advanced - pick a specific strategy/));
    expect(screen.getByText('What it looks for')).toBeTruthy();
    expect(under(container)).toEqual([]);
    // Strategy cards in the advanced list are whole-card buttons; the rest are answers and boxes.
    const cards = new Set(Array.from(container.querySelectorAll('button')).filter((b) => b.querySelector('p')).map((b) => b.textContent));
    expect(shortControls(container).filter((name) => !cards.has(name ?? ''))).toEqual([]);
  });
});

describe('watchlist step', () => {
  it('draws the list, the Notify chips and the remove button at the floor, and every chip stays', () => {
    const { container } = render(
      <WatchlistBuilder
        watchlist={[{ symbol: 'NVDA', name: 'NVIDIA', lastPrice: 120, currency: 'USD', priceAsOf: '2026-12-17T21:00:00Z', alertPcts: [-10, 10] }]}
        onChange={() => {}}
        onNext={() => {}}
      />,
    );
    expect(under(container)).toEqual([]);
    expect(screen.getByText('These are not sent yet.')).toBeTruthy();
    for (const pct of DEFAULT_WATCHLIST_ALERT_PCTS) expect(screen.getByText(`${pct > 0 ? '+' : ''}${pct}%`)).toBeTruthy();
    const card = container.querySelector('[data-setup-form] .grid') as HTMLElement;
    expect(shortControls(card)).toEqual([]);
    expect(screen.getByRole('button', { name: 'Remove NVDA' }).className).toMatch(/\bh-11\b/);
  });
});

describe('alerts step', () => {
  it('draws channels, labels and notes at 12px or more, and the score and time boxes at 44px', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }));
    const { container } = render(
      <AlertPreferencePanel alerts={{ ...DEFAULT_ALERTS, dailyDigest: true, digestTime: '08:00' }} onChange={() => {}} onNext={() => {}} />,
    );
    expect(screen.getByText("How you'll be alerted")).toBeTruthy();
    expect(under(container)).toEqual([]);
    expect(screen.getByLabelText('Minimum signal score').className).toMatch(/\bh-11\b/);
    expect(screen.getByLabelText('Daily digest delivery time').className).toMatch(/\bh-11\b/);
  });
});
