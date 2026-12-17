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
  window.sessionStorage.clear();
  pathname = '/radar';
});
afterEach(() => {
  cleanup();
  document.cookie = 'lyra_explore=; path=/; max-age=0';
  window.sessionStorage.clear();
});

describe('the looking-around banner', () => {
  it('offers Set up and a 44px Not now', async () => {
    render(<DemoConversionCta />);
    expect(await screen.findByText('You are looking around.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Set up' }).getAttribute('href')).toBe('/onboarding');
    expect(screen.getByRole('button', { name: 'Not now' }).className).toContain('min-h-[44px]');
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
