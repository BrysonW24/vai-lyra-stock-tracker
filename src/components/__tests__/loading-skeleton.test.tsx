// @vitest-environment jsdom
/**
 * The app's loading screen as system-states.html draws it: the skeleton moment (one figure card and one list
 * in grey bars) under "Loading the page", and after eight seconds the watchdog as a blue notice with Reload.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Loading from '@/app/loading';
import { LOADING_PATIENCE_MS } from '@/components/LoadingWatchdog';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the loading screen skeleton', () => {
  it('draws one card and a four-row list in grey bars, hidden from a screen reader, under the one status line', () => {
    const { container } = render(<Loading />);
    const card = container.querySelector('[data-testid="loading-card"]')!;
    const list = container.querySelector('[data-testid="loading-list"]')!;
    expect(card.getAttribute('aria-hidden')).toBe('true');
    expect(list.getAttribute('aria-hidden')).toBe('true');
    expect(list.querySelectorAll('li')).toHaveLength(4);
    expect(screen.getByRole('status').compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('main').getAttribute('aria-busy')).toBe('true');
  });

  it('pulses the bars twice and holds them still when motion is reduced', () => {
    const { container } = render(<Loading />);
    const bars = [...container.querySelectorAll('[data-skeleton]')];
    expect(bars.length).toBeGreaterThan(10);
    for (const bar of bars) {
      expect(bar.className).toContain('motion-safe:animate-[pulse_2s_cubic-bezier(0.4,0,0.6,1)_2]');
      expect(bar.className).not.toMatch(/(^|\s)animate-pulse/);
    }
  });

  it('after the wait, adds the two sentences as a blue notice and one full-width Reload', () => {
    vi.useFakeTimers();
    render(<Loading />);
    act(() => void vi.advanceTimersByTime(LOADING_PATIENCE_MS + 1));
    const notice = screen.getByText('Taking longer than usual.').closest('[role="status"]')!;
    expect(notice.className).toContain('bg-blue-tint');
    expect(notice.textContent).toContain('Lyra may have just been updated.');
    expect(screen.getByRole('button', { name: 'Reload' }).className).toContain('w-full');
  });
});
