// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIRST_VIEW_COLUMNS, SignalTable } from '@/components/SignalTable';
import { demoDashboardData } from '@/lib/demo-data';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  installMemoryStorage();
});
afterEach(cleanup);

const headers = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-view="table"] thead th')].map((th) => ({
    name: th.textContent?.trim() ?? '',
    hidden: (th.getAttribute('class') ?? '').split(/\s+/).includes('hidden'),
  }));

/** Row 417: the radar opens on a short list; the twenty-column grid is behind More columns. */
describe('the radar first view', () => {
  it('shows ticker, price, day move, score and status, and keeps the rest behind More columns', () => {
    const { container } = render(<SignalTable signals={demoDashboardData.signals} firstView />);
    const always = headers(container).filter((h) => !h.hidden).map((h) => h.name);
    expect(always).toEqual(['Ticker', 'Price', '1D %', 'Score', 'Signal Status', 'Explain']);
    for (const name of ['Delta', 'RSI', 'MACD Hist', 'Vol Ratio', 'vs 200MA', 'Lifecycle']) {
      expect(headers(container).find((h) => h.name === name)?.hidden).toBe(true);
    }
    expect(FIRST_VIEW_COLUMNS).toContain('score');
  });

  it('says in plain words what score and status mean', () => {
    const { container } = render(<SignalTable signals={demoDashboardData.signals} firstView />);
    const line = container.querySelector('[data-first-view]')?.textContent ?? '';
    expect(line).toMatch(/Score runs from 0 to 100/);
    expect(line).toMatch(/Status is the engine's tag/);
    expect(line).toContain('Explain gives the reasons and figure sources');
  });

  it('opens the full grid on More columns and remembers it', () => {
    const { container } = render(<SignalTable signals={demoDashboardData.signals} firstView />);
    fireEvent.click(screen.getByRole('button', { name: 'More columns' }));
    expect(headers(container).find((h) => h.name === 'Delta')?.hidden).toBe(false);
    expect(container.querySelector('[data-first-view]')).toBeNull();
    expect(window.localStorage.getItem('lyra.table.radarMore.allColumns')).toBe('1');
    cleanup();
    const again = render(<SignalTable signals={demoDashboardData.signals} firstView />);
    expect(screen.getByRole('button', { name: 'Fewer columns' })).toBeTruthy();
    expect(again.container.querySelector('[data-first-view]')).toBeNull();
  });

  it('leaves a table that does not ask for it as it was', () => {
    const { container } = render(<SignalTable signals={demoDashboardData.signals} />);
    expect(headers(container).find((h) => h.name === 'Delta')?.hidden).toBe(false);
    expect(screen.queryByRole('button', { name: 'More columns' })).toBeNull();
  });

  it('leaves an embedded table as it was', () => {
    const { container } = render(<SignalTable signals={demoDashboardData.signals} compact firstView />);
    expect(headers(container).find((h) => h.name === 'Delta')?.hidden).toBe(false);
    expect(container.querySelector('[data-first-view]')).toBeNull();
  });
});
