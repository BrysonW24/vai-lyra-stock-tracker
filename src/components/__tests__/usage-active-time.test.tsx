// @vitest-environment jsdom
/**
 * "Time on Lyra" counts only active time (src/lib/active-time.ts): hidden time never counts, idle time
 * stops two minutes after the last input, a reader who scrolls now and then keeps full credit, and
 * thirty minutes away starts a new session. Old records keep every count; /usage says their earlier
 * times may be too long.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({ usePathname: () => '/watchlist' }));
vi.mock('@vercel/analytics', () => ({ track: () => {} }));

import { UsageTracker } from '@/components/UsageTracker';
import { UsageDashboard } from '@/components/UsageDashboard';
import { getUsage } from '@/lib/usage-store';

const START = new Date('2026-12-18T00:00:00Z');
const SECOND = 1000;
const MINUTE = 60 * SECOND;
let visibility: DocumentVisibilityState = 'visible';

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}
function fire(target: Window | Document, name: string) {
  act(() => {
    target.dispatchEvent(new Event(name));
  });
}
function setVisible(next: DocumentVisibilityState) {
  visibility = next;
  fire(document, 'visibilitychange');
}

beforeEach(() => {
  installMemoryStorage();
  window.sessionStorage.clear();
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  vi.useFakeTimers();
  vi.setSystemTime(START);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Time on Lyra counts active time only', () => {
  it('does not count time while the tab is hidden', () => {
    render(<UsageTracker />);
    advance(30 * SECOND);
    fire(window, 'pointerdown');
    advance(30 * SECOND);
    setVisible('hidden'); // one minute read
    advance(20 * MINUTE);
    setVisible('visible');
    advance(30 * SECOND);
    fire(window, 'keydown');
    advance(30 * SECOND);
    fire(window, 'pagehide'); // another minute read
    expect(getUsage().totalMs).toBe(2 * MINUTE);
  });

  it('stops counting two minutes after the last input', () => {
    render(<UsageTracker />);
    fire(window, 'pointerdown');
    advance(10 * MINUTE);
    fire(window, 'pagehide');
    expect(getUsage().totalMs).toBe(2 * MINUTE);
  });

  it('gives full credit to a reader who scrolls now and then', () => {
    render(<UsageTracker />);
    for (let i = 0; i < 6; i += 1) {
      advance(90 * SECOND);
      fire(window, 'scroll');
    }
    advance(60 * SECOND);
    fire(window, 'pagehide');
    expect(getUsage().totalMs).toBe(10 * MINUTE);
  });

  it('skips an idle gap and counts again from the next input', () => {
    render(<UsageTracker />);
    advance(10 * MINUTE); // two minutes count, eight do not
    fire(window, 'wheel');
    advance(MINUTE);
    fire(window, 'pagehide');
    expect(getUsage().totalMs).toBe(3 * MINUTE);
  });

  it('starts a new session after thirty minutes away, hidden or idle', () => {
    render(<UsageTracker />);
    expect(getUsage().sessions).toBe(1);
    setVisible('hidden');
    advance(10 * MINUTE);
    setVisible('visible'); // ten minutes away: the same session
    expect(getUsage().sessions).toBe(1);
    setVisible('hidden');
    advance(31 * MINUTE);
    setVisible('visible'); // hidden thirty minutes or more: a new session
    expect(getUsage().sessions).toBe(2);
    advance(31 * MINUTE);
    fire(window, 'touchstart'); // idle thirty minutes or more: a new session
    expect(getUsage().sessions).toBe(3);
  });
});

describe('records from before the active-time clock', () => {
  const OLD = {
    version: 1,
    firstSeen: '2026-12-01T00:00:00.000Z',
    lastActive: '2026-12-10T00:00:00.000Z',
    sessions: 4,
    totalMs: 7 * 60 * MINUTE,
    aiRequests: 2,
    bySurface: { '/': { visits: 9, ms: 7 * 60 * MINUTE, label: 'Home' } },
    activeDays: ['2026-12-01', '2026-12-10'],
  };

  it('keeps every old count, marks when active time began, and says earlier times may be too long', async () => {
    window.localStorage.setItem('lyra.usage.v1', JSON.stringify(OLD));
    render(<UsageTracker />);
    const rec = getUsage();
    expect(rec.totalMs).toBe(OLD.totalMs);
    expect(rec.bySurface['/']).toEqual(OLD.bySurface['/']);
    expect(rec.aiRequests).toBe(2);
    expect(rec.activeSince).toBe(START.toISOString());
    cleanup();
    vi.useRealTimers();
    render(<UsageDashboard />);
    expect(await screen.findByText('Times before 18 Dec may be too long.')).toBeTruthy();
  });

  it('says nothing for a record that began with the active-time clock', async () => {
    render(<UsageTracker />);
    advance(MINUTE);
    fire(window, 'pagehide');
    cleanup();
    vi.useRealTimers();
    render(<UsageDashboard />);
    await screen.findByRole('region', { name: 'Time on Lyra' });
    expect(screen.queryByText(/may be too long/)).toBeNull();
  });
});
