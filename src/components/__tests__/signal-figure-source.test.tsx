// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignalFigureSource } from '@/components/SignalFigureSource';
import { TickerDetail } from '@/components/TickerDetail';
import { SignalTable } from '@/components/SignalTable';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../tests/setup/memory-storage';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/radar',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

afterEach(cleanup);

const base = demoDashboardData.signals[0];
const daily: SignalRow = { ...base, scoredOn: 'daily', sample: undefined, lastUpdated: new Date(Date.now() - 60_000).toISOString() };
const stored: SignalRow = { ...base, scoredOn: undefined, sample: undefined };

describe('registered signal figure sources (row 521)', () => {
  it.each([
    ['A10', 'volume ratio', '20 daily bars', '20 hourly bars'],
    ['A11', '60-period low distance', '60 daily bars', '60 hourly bars'],
    ['A12', 'moving averages', 'daily closes', 'hourly closes'],
    ['A25', 'score change', 'previous daily bar', 'previous saved scan score'],
  ] as const)('%s explains daily, stored and sample reads', (id, label, dailyHow, storedHow) => {
    const view = render(<SignalFigureSource id={id} signal={daily} solo={false} />);
    fireEvent.click(screen.getByRole('button', { name: `Where ${label} comes from` }));
    expect(screen.getByRole('note').textContent).toContain(dailyHow);
    expect(screen.getByRole('note').textContent).toContain('Data time');
    view.unmount();

    const saved = render(<SignalFigureSource id={id} signal={stored} solo={false} />);
    fireEvent.click(screen.getByRole('button', { name: `Where ${label} comes from` }));
    expect(screen.getByRole('note').textContent).toContain(storedHow);
    expect(screen.getByRole('note').textContent).toContain('provider and read time were not stored');
    expect(screen.getByRole('note').textContent).not.toContain('Data time');
    saved.unmount();

    const sample = render(<SignalFigureSource id={id} signal={{ ...stored, sample: true }} solo={false} />);
    fireEvent.click(screen.getByRole('button', { name: `Where ${label} comes from` }));
    expect(screen.getByRole('note').textContent).toContain('Sample figure');
    sample.unmount();
  });

  it('mounts all four controls beside the ticker figures and labels stored distance in bars', () => {
    const intel = { news: [], newsSource: 'sample' as const, events: [], eventsSource: 'sample' as const, pageMode: 'supabase' as const };
    const html = renderToStaticMarkup(<TickerDetail signal={stored} intel={intel} />);
    for (const label of ['volume ratio', '60-period low distance', 'moving averages', 'score change']) {
      expect(html).toContain(`Where ${label} comes from`);
    }
    expect(html).toContain('60-bar low distance');
    expect(html).not.toContain('60D low distance');
  });

  it('exposes the same figures through the Radar phone drawer without clipping their notes', async () => {
    installMemoryStorage();
    const view = render(<SignalTable signals={[stored]} />);
    fireEvent.click(view.container.querySelector('[data-view="list"] button') as HTMLButtonElement);
    await waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeTruthy());
    const drawer = document.querySelector('[role="dialog"]') as HTMLElement;
    for (const label of ['volume ratio', '60-period low distance', 'moving averages', 'score change']) {
      const control = drawer.querySelector(`button[aria-label="Where ${label} comes from"]`) as HTMLButtonElement;
      expect(control).toBeTruthy();
      fireEvent.click(control);
      const note = document.querySelector('[role="note"]') as HTMLElement;
      expect(note.parentElement).toBe(document.body);
      expect(note.textContent).toContain('read time were not stored');
      fireEvent.click(control);
    }
  });
});
