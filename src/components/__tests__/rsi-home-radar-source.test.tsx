// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimpleHome, type SimpleHomeProps } from '@/components/simple/SimpleHome';
import { SignalTable } from '@/components/SignalTable';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

let configured = true;
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => configured }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));

beforeEach(() => {
  configured = true;
  installMemoryStorage();
});
afterEach(cleanup);

const base = demoDashboardData.signals[0];
const daily: SignalRow = { ...base, scoredOn: 'daily', sample: undefined, status: 'strong_setup', lastUpdated: new Date(Date.now() - 60_000).toISOString() };
const stored: SignalRow = { ...base, scoredOn: undefined, sample: undefined, status: 'strong_setup' };
const sample: SignalRow = { ...base, scoredOn: undefined, sample: true };
const homeProps = (signal: SignalRow, mode: 'solo' | 'supabase' = 'supabase'): SimpleHomeProps => ({
  data: { ...demoDashboardData, mode, signals: [signal], portfolio: [], watchlist: [] },
  news: [], newsSource: 'live', awards: [], awardsSource: 'none', govBackedCaps: [],
  themes: [], themeCount: 0,
  setupStatus: { signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false },
});

describe('A08 on Home and Radar', () => {
  it('puts the Home RSI source control beside the score line, outside the ticker link', () => {
    render(<SimpleHome {...homeProps(daily)} />);
    const section = screen.getByRole('heading', { name: 'Setups turning up' }).closest('section')!;
    const control = within(section as HTMLElement).getByRole('button', { name: 'Where RSI comes from' });
    expect(control.closest('a')).toBeNull();
    expect(control.parentElement?.parentElement?.textContent).toContain('RSI');
    fireEvent.click(control);
    expect(screen.getByRole('note').className).toContain('fixed');
    expect(screen.getByRole('note').textContent).toContain('Yahoo Finance daily price bars');
    expect(screen.getByRole('note').textContent).toContain('Data time');
  });

  it('shows the stored hourly source on Home without inventing a provider read time', () => {
    render(<SimpleHome {...homeProps(stored)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Where RSI comes from' }));
    const note = screen.getByRole('note');
    expect(note.textContent).toContain('stored hourly market bars');
    expect(note.textContent).not.toContain('Data time');
  });

  it('keeps the Radar RSI source inside the existing column width and follows daily, stored, and sample modes', () => {
    for (const [signal, expected] of [
      [daily, 'Yahoo Finance daily price bars'],
      [stored, 'stored hourly market bars'],
      [sample, 'Sample figure'],
    ] as const) {
      const view = render(<SignalTable signals={[signal]} />);
      const rsi = view.container.querySelector('tbody td:nth-child(10)') as HTMLElement;
      expect(rsi.className).toContain('px-1');
      fireEvent.click(within(rsi).getByRole('button', { name: 'Where RSI comes from' }));
      expect(screen.getByRole('note').className).toContain('fixed');
      expect(screen.getByRole('note').textContent).toContain(expected);
      if (signal !== daily) expect(screen.getByRole('note').textContent).not.toContain('Data time');
      cleanup();
    }
  });

  it('labels a legacy Solo demo row as sample when it has no daily calculation', () => {
    configured = false;
    render(<SignalTable signals={[stored]} soloPersonalize />);
    fireEvent.click(screen.getByRole('button', { name: 'Where RSI comes from' }));
    expect(screen.getByRole('note').textContent).toContain('Sample figure');
  });

  it('opens the Radar phone row into a drawer with the same RSI source, above the clipped sheet', async () => {
    const view = render(<SignalTable signals={[stored]} />);
    const phoneRow = view.container.querySelector('[data-view="list"] button') as HTMLButtonElement;
    fireEvent.click(phoneRow);
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeTruthy());
    const drawer = document.querySelector('[role="dialog"]') as HTMLElement;
    fireEvent.click(drawer.querySelector('button[aria-label="Where RSI comes from"]') as HTMLButtonElement);
    const note = document.querySelector('[role="note"]') as HTMLElement;
    expect(note.textContent).toContain('stored hourly market bars');
    expect(note.parentElement).toBe(document.body);
  });
});
