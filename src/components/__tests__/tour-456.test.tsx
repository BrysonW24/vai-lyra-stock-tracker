// @vitest-environment jsdom
/** Board row 456 (audit V4-123..125): a short tour for Simple home, once per new visitor, replayable from the account menu. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ path: '/', push: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useRouter: () => ({ push: nav.push, refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

import { AccountMenu } from '@/components/AccountMenu';
import { OPEN_TOUR_EVENT, ProductTour, TOUR_REPLAY_KEY } from '@/components/ProductTour';

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
    },
  });
  nav.path = '/';
  nav.push.mockClear();
});
afterEach(cleanup);

describe('the quick tour', () => {
  it('opens for a new visitor even after setup, is four short steps, and mentions nothing that is switched off', () => {
    render(<ProductTour />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    let text = '';
    for (let i = 0; i < 3; i++) {
      text += screen.getByRole('dialog').textContent;
      fireEvent.click(screen.getByText('Next'));
    }
    text += screen.getByRole('dialog').textContent;
    expect(screen.getByText('Finish')).toBeTruthy();
    expect(text).not.toMatch(/Telegram|WhatsApp|push|Community builds|Ticker detail|Daily brief/i);
  });

  it('does not open again once it has been skipped, and opens again on the menu event', () => {
    render(<ProductTour />);
    fireEvent.click(screen.getByLabelText('Skip tour'));
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();
    render(<ProductTour />);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => void window.dispatchEvent(new Event(OPEN_TOUR_EVENT)));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('opens when it was asked for from another page', () => {
    window.localStorage.setItem('lyra.tourSeen', 'true');
    window.localStorage.setItem(TOUR_REPLAY_KEY, 'true');
    render(<ProductTour />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(window.localStorage.getItem(TOUR_REPLAY_KEY)).toBeNull();
  });
});

describe('Take the tour in the account menu', () => {
  const openMenu = () => {
    render(<AccountMenu />);
    fireEvent.click(screen.getByRole('button', { name: /account|menu/i }));
  };

  it('reopens the tour on Home', () => {
    window.localStorage.setItem('lyra.tourSeen', 'true');
    render(<ProductTour />);
    openMenu();
    fireEvent.click(screen.getByTestId('take-the-tour'));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('on another page, leaves a note and goes Home', () => {
    nav.path = '/portfolio';
    openMenu();
    fireEvent.click(screen.getByTestId('take-the-tour'));
    expect(window.localStorage.getItem(TOUR_REPLAY_KEY)).toBe('true');
    expect(nav.push).toHaveBeenCalledWith('/');
  });
});
