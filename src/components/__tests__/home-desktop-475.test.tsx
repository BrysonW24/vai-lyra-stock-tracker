// @vitest-environment jsdom
/**
 * Board row 475 (audit V5B-028, V5B-030, V5B-032): Home at desktop. The tests render each piece
 * and read the drawn nodes and the width classes that decide what a laptop shows.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/' }));
vi.mock('@/components/chat/ChatWidget', () => ({ ChatWidget: () => null }));
vi.mock('@/components/FeedbackWidget', () => ({ FeedbackWidget: () => null }));

import { MarketContextStrip } from '@/components/MarketContextStrip';
import { MacroContextStrip } from '@/components/MacroContextStrip';
import { DualLauncher } from '@/components/DualLauncher';
import { HoldingsMomentumBoard } from '@/components/HoldingsMomentumBoard';
import { demoMarketContext } from '@/lib/market-context';
import { getMacroContext } from '@/lib/macro-context';
import { demoDashboardData } from '@/lib/demo-data';

/** A plain in-memory Storage, so the board reads the same on every Node version. */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => (m.has(k) ? (m.get(k) as string) : null),
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  Object.defineProperty(window, 'localStorage', { value: globalThis.localStorage, configurable: true });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), onchange: null, dispatchEvent: () => false }),
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/**
 * V5B-028: every figure on a strip can be read. since the widget Home the tapes move again at every width
 * (founder, 13 Dec), so the reader holds one still with its pause button; under reduced motion the
 * still list, each figure once, takes the tape's place.
 */
describe('the market strips can be read (V5B-028)', () => {
  it('Markets: a moving tape with a 44px pause button, and a still list, each figure once, under reduced motion', () => {
    render(<MarketContextStrip data={{ ...demoMarketContext, source: 'live' }} />);
    const still = screen.getByRole('list', { name: 'Markets figures' });
    expect(still.className).toContain('hidden');
    expect(still.className).toContain('motion-reduce:flex');
    const labels = within(still).getAllByRole('listitem').map((li) => li.querySelector('span')?.textContent);
    expect(labels.length).toBeGreaterThan(3);
    expect(new Set(labels).size).toBe(labels.length);
    const tape = still.parentElement?.querySelector('.context-track')?.parentElement;
    expect(tape?.className).toContain('motion-reduce:hidden');
    const strip = still.parentElement as HTMLElement;
    const pause = screen.getByRole('button', { name: 'Pause the Markets tape' });
    expect(pause.className).toContain('h-11');
    expect(pause.className).toContain('w-11');
    expect(pause.className).toContain('motion-reduce:hidden');
    expect(strip.hasAttribute('data-paused')).toBe(false);
    fireEvent.click(pause);
    expect(strip.hasAttribute('data-paused')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Play the Markets tape' }));
    expect(strip.hasAttribute('data-paused')).toBe(false);
  });

  it('Australia: the cash rate and the dollar, each once, with the rest of the economy one tap away', async () => {
    const macro = await getMacroContext('AU');
    render(<MacroContextStrip data={macro} />);
    const still = screen.getByRole('list', { name: 'Australia figures' });
    expect(still.className).toContain('motion-reduce:flex');
    const labels = within(still).getAllByRole('listitem').map((li) => li.querySelector('span')?.textContent);
    expect(labels).toEqual(['Cash rate', 'AUD/USD']);
    expect(screen.getByRole('link', { name: 'Australia' }).getAttribute('href')).toBe('/economy');
    const tape = still.parentElement?.querySelector('.macro-track')?.parentElement;
    expect(tape?.className).toContain('motion-reduce:hidden');
    fireEvent.click(screen.getByRole('button', { name: 'Pause the Australia tape' }));
    expect((still.parentElement as HTMLElement).hasAttribute('data-paused')).toBe(true);
  });
});

describe('the cash rate on the Australia tape', () => {
  it('is named as the average it is when it is the RBA\'s own figure, and stays plain on the sample', async () => {
    const macro = await getMacroContext('AU');
    render(<MacroContextStrip data={{ ...macro, liveOverlay: ['Cash rate'] }} />);
    const names = () => within(screen.getByRole('list', { name: 'Australia figures' })).getAllByRole('listitem').map((li) => li.querySelector('span')?.textContent);
    expect(names()).toEqual(['Average cash rate', 'AUD/USD']);
    cleanup();
    render(<MacroContextStrip data={macro} />);
    expect(names()).toEqual(['Cash rate', 'AUD/USD']);
  });
});

describe('Holdings momentum (V5B-030)', () => {
  const { portfolio, signals, tickers } = demoDashboardData;

  it('opens with every panel closed, two by two on a laptop', () => {
    const { container } = render(<HoldingsMomentumBoard holdings={portfolio} signals={signals} tickers={tickers} />);
    const toggles = screen.getAllByRole('button', { name: /^Expand [A-Z.]+$/ });
    expect(toggles.length).toBeGreaterThan(0);
    for (const t of toggles) expect(t.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryAllByRole('button', { name: /^Collapse [A-Z.]+$/ })).toHaveLength(0);
    expect(container.querySelector('.lg\\:grid-cols-2')).not.toBeNull();
  });

  it('opens one panel on click and leaves the others closed', () => {
    render(<HoldingsMomentumBoard holdings={portfolio} signals={signals} tickers={tickers} />);
    const [first, ...rest] = screen.getAllByRole('button', { name: /^Expand [A-Z.]+$/ });
    fireEvent.click(first);
    expect(first.getAttribute('aria-expanded')).toBe('true');
    for (const t of rest) expect(t.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('the Ask Lyra pill (V5B-032)', () => {
  it('keeps one label: no swap to Feedback on its own after 30 seconds', () => {
    vi.useFakeTimers();
    render(<DualLauncher />);
    expect(screen.getByRole('button', { name: 'Open Ask Lyra' })).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(screen.getByRole('button', { name: 'Open Ask Lyra' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open Feedback' })).toBeNull();
  });

  it('still switches when the reader asks', () => {
    render(<DualLauncher />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch action' }));
    expect(screen.getByRole('button', { name: 'Open Feedback' })).toBeTruthy();
  });

  it('keeps a clear strip at the foot of the page on a laptop, where the pill shows', () => {
    render(<DualLauncher />);
    const strip = screen.getByTestId('launcher-clearance');
    expect(strip.getAttribute('aria-hidden')).toBe('true');
    expect(strip.className).toContain('xl:block');
    expect(strip.className).toContain('h-20');
  });
});
