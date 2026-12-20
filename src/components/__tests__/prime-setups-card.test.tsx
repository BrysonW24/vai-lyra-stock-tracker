// @vitest-environment jsdom
/** Prime setups on Home: the top three, prime first, and a total that is exactly the list "See all" opens. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { derivePrimeSetups, setupSymbols } from '@/lib/prime-setups';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

import { PrimeSetupsBoard, SETUPS_HREF } from '@/components/PrimeSetupsBoard';
import { RadarList } from '@/components/radar/RadarList';

afterEach(cleanup);

const base = demoDashboardData.signals[0];
const row = (symbol: string, o: Partial<SignalRow>): SignalRow =>
  ({ ...base, symbol, companyName: `${symbol} Labs`, score: 40, scoreDelta: 0, rsi: 55, rsiDelta: 0, histDelta: 0, volumeRatio: 0.5, status: 'no_signal', sample: false, ...o }) as SignalRow;

// Two prime names (strong, confirmed), then closing-in names of every kind, then names that are neither.
const PRIME_A = row('ZELA', { status: 'strong_setup', score: 86, scoreDelta: 9, rsi: 44, rsiDelta: 2, histDelta: 0.3, volumeRatio: 1.6 });
const PRIME_B = row('QUBR', { status: 'strong_setup', score: 81, scoreDelta: 4, rsi: 51, rsiDelta: 1, histDelta: 0.2, volumeRatio: 1.2 });
const CLOSE = ['FRNX', 'KLVO', 'MERA', 'NOVI', 'PLEX'].map((symbol, i) => row(symbol, { score: 60, scoreDelta: 6 + i, histDelta: 0.2, volumeRatio: 1.4 }));
const QUIET = [row('AAAA', { score: 30 }), row('BBBB', { score: 20 })];
const run = { ...demoDashboardData.latestRun, status: 'success' as const, finishedAt: new Date().toISOString() };

describe('Prime setups card', () => {
  it('shows three rows, prime first, and the total counts every name the radar list opens to', () => {
    const signals = [...QUIET, ...CLOSE, PRIME_B, PRIME_A];
    const { primeTotal, closingInTotal } = derivePrimeSetups(signals);
    expect([primeTotal, closingInTotal]).toEqual([2, 5]);
    const { container } = render(<PrimeSetupsBoard signals={signals} run={run} />);
    const symbols = [...container.querySelectorAll('a[href^="/tickers/"]')].map((link) => link.getAttribute('href'));
    expect(symbols).toEqual(['/tickers/ZELA', '/tickers/QUBR', '/tickers/PLEX']);
    expect(container.textContent).toContain('2 worth a look, 5 closing in');
    const seeAll = container.querySelector('[data-see-all]') as HTMLAnchorElement;
    expect(seeAll.textContent).toBe('See all 7 on the radar');
    expect(seeAll.getAttribute('href')).toBe(SETUPS_HREF);
    expect(setupSymbols(signals).size).toBe(7);
  });

  it('says N of 4 confirming and the engine reasons, from the same fields as before', () => {
    const { container } = render(<PrimeSetupsBoard signals={[PRIME_A]} run={run} />);
    const text = container.textContent ?? '';
    expect(text).toContain('4 of 4 confirming');
    expect(text).toContain('RSI 44 rising · MACD turning up · Vol 1.60x');
    expect(text).toContain('+9 points');
  });

  it('with nothing prime says so, and still lists the names closing in', () => {
    const { container } = render(<PrimeSetupsBoard signals={[...QUIET, CLOSE[0], CLOSE[1]]} run={run} />);
    expect(container.querySelector('[data-nothing-prime]')?.textContent).toContain('Nothing is prime right now.');
    expect(container.textContent).toContain('Nothing prime right now, 2 closing in');
    expect(container.querySelectorAll('[data-closing-rows] li')).toHaveLength(2);
    expect(container.querySelector('[data-prime-rows]')).toBeNull();
  });

  it('with nothing prime or close, says the radar is quiet and offers no See all', () => {
    const { container } = render(<PrimeSetupsBoard signals={QUIET} run={run} />);
    // The kit's Notice keeps the last words of a sentence together with a no-break space.
    const said = (container.textContent ?? '').replace(/\u00a0/g, ' ');
    expect(said).toContain('Nothing is prime right now');
    expect(said).toContain('The radar is quiet.');
    expect(container.querySelector('[data-see-all]')).toBeNull();
  });

  it('says no scan yet when there are no names, and labels a stale scan', () => {
    const empty = render(<PrimeSetupsBoard signals={[]} run={run} />);
    expect(empty.container.textContent).toContain('No scan yet today');
    cleanup();
    const old = { ...run, finishedAt: '2026-12-01T09:00:00Z' };
    const { container } = render(<PrimeSetupsBoard signals={[PRIME_A]} run={old} />);
    expect(container.querySelector('[data-mark="stale"]')).not.toBeNull();
    cleanup();
    const sample = render(<PrimeSetupsBoard signals={[{ ...PRIME_A, sample: true }]} run={old} demo />);
    expect(sample.container.querySelector('[data-mark="sample"]')).not.toBeNull();
    expect(sample.container.querySelector('[data-mark="stale"]')).toBeNull();
  });

  it('opens the help drawer from its 44px link', () => {
    render(<PrimeSetupsBoard signals={[PRIME_A]} run={run} />);
    fireEvent.click(screen.getByRole('button', { name: 'How the 4 checks work' }));
    expect(screen.getAllByText('How the 4/4 confirmation works').length).toBeGreaterThan(0);
  });
});

describe('the radar list the card opens', () => {
  it('opened on Setups, lists exactly the names the card counts, all of them', () => {
    installMemoryStorage();
    const signals = [...QUIET, ...CLOSE, PRIME_B, PRIME_A];
    const { container } = render(
      <RadarList signals={signals} groups={{}} portfolioSymbols={[]} watchlistSymbols={[]} solo={false} readAt="2026-12-13T22:05:00Z" readToday initialShow="setups" />,
    );
    const names = [...container.querySelectorAll('a[href^="/tickers/"]')].filter((link) => !link.closest('[hidden]')).map((link) => link.getAttribute('href'));
    expect(names).toHaveLength(7);
    expect(new Set(names)).toEqual(new Set([...setupSymbols(signals)].map((symbol) => `/tickers/${symbol}`)));
    // Prime setups is its own switch in the sheet since the render's five chips; the list says where it came from.
    expect(screen.getByText('Prime setups, from Home: 7 names')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Filter and sort' }));
    const sheet = within(screen.getByRole('dialog', { name: 'Filter and sort' }));
    expect(sheet.getByRole('switch', { name: 'Prime setups' }).getAttribute('aria-checked')).toBe('true');
    expect(within(sheet.getByRole('group', { name: 'Show only' })).getByRole('button', { name: 'Any' }).getAttribute('aria-pressed')).toBe('true');
  });
});
