// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeResearchFigureSource } from '@/components/HomeResearchFigureSource';
import { SignalTable, columnHelp } from '@/components/SignalTable';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

beforeEach(installMemoryStorage);
afterEach(cleanup);

const base = demoDashboardData.signals[0];
const daily: SignalRow = { ...base, scoredOn: 'daily', sample: undefined, lastUpdated: new Date(Date.now() - 60_000).toISOString() };
const stored: SignalRow = { ...base, scoredOn: undefined, sample: undefined };

describe('row 521 research figures on expert Home and Radar', () => {
  it('groups the visible Home figures behind one phone-sized control with a daily read time', () => {
    render(<HomeResearchFigureSource signal={daily} solo={false} large />);
    const button = screen.getByRole('button', { name: `Where the research behind ${daily.symbol} comes from` });
    expect(button.className).toContain('h-11');
    fireEvent.click(button);
    const note = screen.getByRole('note');
    expect(note.parentElement).toBe(document.body);
    for (const figure of ['MACD', 'Volume', 'Low', 'Score change']) expect(note.textContent).toContain(figure);
    expect(note.textContent).toContain('Yahoo Finance daily price and volume bars');
    expect(note.textContent).toContain('Data time');
  });

  it('names the saved hourly basis without inventing a read time, and marks legacy Solo as sample', () => {
    const view = render(<HomeResearchFigureSource signal={stored} solo={false} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('note').textContent).toContain('original provider and read time were not stored');
    expect(screen.getByRole('note').textContent).toContain('60-hourly-bar low');
    expect(screen.getByRole('note').textContent).not.toContain('Data time');
    view.unmount();
    render(<HomeResearchFigureSource signal={stored} solo />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('note').textContent).toContain('Sample figure');
  });

  it('opens Radar MACD provenance from the existing Explain row, without another table button', async () => {
    const view = render(<SignalTable signals={[stored]} />);
    const row = view.container.querySelector('[data-view="table"] tbody tr') as HTMLElement;
    const explain = row.querySelector(`button[aria-label="Explain ${stored.symbol} signal"]`) as HTMLButtonElement;
    expect(explain).toBeTruthy();
    expect(explain.title).toContain('figure sources');
    fireEvent.click(explain);
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeTruthy());
    const drawer = document.querySelector('[role="dialog"]') as HTMLElement;
    const macd = drawer.querySelector('button[aria-label="Where the MACD histogram comes from"]') as HTMLButtonElement;
    expect(macd).toBeTruthy();
    fireEvent.click(macd);
    expect((document.querySelector('[role="note"]') as HTMLElement).textContent).toContain('original provider and read time were not stored');
  });

  it('uses bar units for saved or mixed Radar averages and low distance', () => {
    for (const kind of ['scan', 'mixed'] as const) {
      const help = columnHelp(kind);
      expect(help.find((item) => item.term === 'vs 20MA')?.tip).toContain('20-bar');
      expect(help.find((item) => item.term === '60-bar Low')?.tip).toContain('60-bar');
    }
    expect(columnHelp('daily').find((item) => item.term === 'vs 20MA')?.tip).toContain('20-day');
  });
});
