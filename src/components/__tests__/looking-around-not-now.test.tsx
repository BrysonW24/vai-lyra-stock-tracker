// @vitest-environment jsdom
/**
 * Lyra-walk, 17 Dec: "You are looking around. Set up Lyra on this device." repeated on every route,
 * about 60px of the first screen. Not now puts it away for the browser session; Set up stays a tap away
 * on Home, whose setup row carries the same invitation.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoConversionCta } from '@/components/DemoConversionCta';

let pathname = '/radar';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false }));

beforeEach(() => {
  document.cookie = 'lyra_explore=1; path=/';
  pathname = '/radar';
});
afterEach(() => {
  cleanup();
  document.cookie = 'lyra_explore=; path=/; max-age=0';
  document.cookie = 'lyra_looking_around_away=; path=/; max-age=0';
});

describe('the looking-around banner', () => {
  it('offers Set up and a 44px Not now', async () => {
    render(<DemoConversionCta />);
    expect(await screen.findByText('You are looking around.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Set up' }).getAttribute('href')).toBe('/onboarding');
    const close = screen.getByRole('button', { name: 'Not now' });
    expect(close.className).toContain('h-11');
    expect(close.className).toContain('w-11');
    // On a phone the second sentence steps aside, so the note is one line and two taps.
    expect(screen.getByText('Set up Lyra on this device.').className).toContain('max-sm:hidden');
  });

  it('Not now puts it away on this route and the next, for the session', async () => {
    const view = render(<DemoConversionCta />);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(screen.queryByText('You are looking around.')).toBeNull();
    pathname = '/alerts';
    await act(async () => view.rerender(<DemoConversionCta />));
    expect(screen.queryByText('You are looking around.')).toBeNull();
    cleanup();
    render(<DemoConversionCta />);
    await act(async () => {});
    expect(screen.queryByText('You are looking around.')).toBeNull();
  });
});
