// @vitest-environment jsdom
/**
 * The offline strip says since when: a reader who comes back to an open page an hour later can tell how
 * old its prices are at the least. The time is the moment this page saw the connection drop. A page
 * that opened already offline never saw it drop, so it prints no time.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OfflineBanner } from '@/components/OfflineBanner';

const DROPPED = '2026-12-24T08:52:00.000Z';
let online: ReturnType<typeof vi.spyOn>;
const go = (state: 'offline' | 'online', at?: string) => {
  if (at) vi.setSystemTime(new Date(at));
  online.mockReturnValue(state === 'online');
  act(() => void window.dispatchEvent(new Event(state)));
};
const strip = () => screen.queryByRole('status');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T08:40:00.000Z'));
  online = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the offline strip says since when', () => {
  it('draws nothing while the connection is up', () => {
    render(<OfflineBanner />);
    expect(strip()).toBeNull();
  });

  it('a drop while the page is open is given its time', () => {
    render(<OfflineBanner />);
    go('offline', DROPPED);
    expect(strip()?.textContent).toContain('You are offline.');
    expect(strip()?.textContent).toContain('Prices and scores will not update until you are back.');
    expect(strip()?.textContent).toContain('Offline since');
    expect(strip()?.querySelector('time')?.getAttribute('datetime')).toBe(DROPPED);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('a page that opened already offline prints no time', () => {
    online.mockReturnValue(false);
    render(<OfflineBanner />);
    expect(strip()?.textContent).toContain('Prices and scores will not update until you are back.');
    expect(strip()?.textContent).not.toContain('Offline since');
    expect(strip()?.querySelector('time')).toBeNull();
  });

  it('a second offline event in the same spell keeps the first time', () => {
    render(<OfflineBanner />);
    go('offline', DROPPED);
    go('offline', '2026-12-24T09:30:00.000Z');
    expect(strip()?.querySelector('time')?.getAttribute('datetime')).toBe(DROPPED);
  });

  it('clears when the connection returns, and a later drop gets its own time', () => {
    render(<OfflineBanner />);
    go('offline', DROPPED);
    go('online', '2026-12-24T09:10:00.000Z');
    expect(strip()).toBeNull();
    go('offline', '2026-12-24T10:05:00.000Z');
    expect(strip()?.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-24T10:05:00.000Z');
  });
});
