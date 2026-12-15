// @vitest-environment jsdom
/** Board row 456 (audit V4-123..125): a short tour for Simple home, once per new visitor, replayable from the account menu. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ path: '/', push: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path, useRouter: () => ({ push: nav.push, refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));

import { OPEN_LAUNCHER_EVENT, openLauncher } from '@/lib/launcher-events';
vi.mock('@/components/chat/ChatWidget', () => ({ ChatWidget: ({ open }: { open: boolean }) => open ? <div>Ask drawer</div> : null }));
vi.mock('@/components/FeedbackWidget', () => ({ FeedbackWidget: () => null }));

import { DualLauncher } from '@/components/DualLauncher';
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
  it('opens for a new visitor even after setup, is three short steps, and mentions nothing that is switched off', () => {
    render(<ProductTour />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    let text = '';
    for (let i = 0; i < 2; i++) {
      expect(screen.getByRole('dialog', { name: `Quick tour, ${i + 1} of 3` })).toBeTruthy();
      text += screen.getByRole('dialog').textContent;
      fireEvent.click(screen.getByText('Next'));
    }
    text += screen.getByRole('dialog').textContent;
    expect(screen.getByRole('dialog', { name: 'Quick tour, 3 of 3' })).toBeTruthy();
    expect(screen.getByText('Done')).toBeTruthy();
    expect(text).not.toMatch(/Telegram|WhatsApp|push|Community builds|Ticker detail|Daily brief/i);
  });

  it('moves back with a right swipe or left arrow and waits for a separate Ask tap after Done', () => {
    const launch = vi.fn();
    window.addEventListener(OPEN_LAUNCHER_EVENT, launch);
    try {
      render(<ProductTour />);
      const dialog = screen.getByRole('dialog');
      fireEvent.click(screen.getByText('Next'));
      expect(screen.getByRole('heading', { name: 'Each name gets a score' })).toBeTruthy();
      fireEvent.touchStart(dialog, { touches: [{ clientX: 10, clientY: 120 }] });
      fireEvent.touchEnd(dialog, { changedTouches: [{ clientX: 160, clientY: 130 }] });
      expect(screen.getByRole('heading', { name: 'This is Home' })).toBeTruthy();
      fireEvent.keyDown(dialog, { key: 'ArrowRight' });
      fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
      expect(screen.getByRole('heading', { name: 'This is Home' })).toBeTruthy();
      fireEvent.click(screen.getByText('Next'));
      fireEvent.click(screen.getByText('Next'));
      expect(screen.getByRole('heading', { name: 'Ask anything' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: /skip/i })).toBeNull();
      openLauncher('chat');
      fireEvent.click(screen.getByRole('button', { name: 'Done' }));
      expect(launch).not.toHaveBeenCalled();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(window.localStorage.getItem('lyra.tourSeen')).toBe('true');
      openLauncher('chat');
      expect(launch).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener(OPEN_LAUNCHER_EVENT, launch);
    }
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

  it('closes a pre-existing Ask drawer on replay and does not reopen it on Skip', () => {
    window.localStorage.setItem('lyra.tourSeen', 'true');
    render(<><ProductTour /><DualLauncher floating={false} /></>);
    act(() => openLauncher('chat'));
    expect(screen.getByText('Ask drawer')).toBeTruthy();
    act(() => void window.dispatchEvent(new Event(OPEN_TOUR_EVENT)));
    expect(screen.queryByText('Ask drawer')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
    expect(screen.queryByText('Ask drawer')).toBeNull();
    act(() => openLauncher('chat'));
    expect(screen.getByText('Ask drawer')).toBeTruthy();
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
