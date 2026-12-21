// @vitest-environment jsdom
/** Rows are showing but one of the three reads failed: the wire says which, and that it may be short. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WirePage from '@/app/wire/page';

const reads = vi.hoisted(() => ({ data: vi.fn(), intel: vi.fn(), calendar: vi.fn() }));
vi.mock('@/lib/data', () => ({ getDashboardData: reads.data }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: reads.intel }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: reads.calendar }));
vi.mock('@/lib/feed', () => ({
  buildLiveWire: () => [{ id: '1', kind: 'news', tone: 'neutral', text: 'Headline', time: '2026-12-07T00:00:00Z', source: 'Wire' }],
}));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));

const fine = {
  data: { mode: 'supabase', generatedFrom: 'supabase', signalChanges: [] },
  intel: { source: 'live', feed: [] },
  calendar: { source: 'live', events: [] },
};

async function wire(broken: Partial<Record<keyof typeof fine, object>> = {}) {
  for (const key of ['data', 'intel', 'calendar'] as const) reads[key].mockResolvedValue({ ...fine[key], ...broken[key] });
  return render(await WirePage());
}

afterEach(cleanup);

describe('a wire with rows and a failed read', () => {
  it.each([
    ['signal changes', { data: { unavailable: true } }],
    ['the news', { intel: { source: 'unavailable' } }],
    ['the calendar', { calendar: { unavailable: true } }],
  ])('says %s could not be read', async (part, broken) => {
    await wire(broken);
    expect(screen.getByText(`Could not be read just now: ${part}. This list may be incomplete.`)).toBeTruthy();
    expect(screen.getByText('Headline')).toBeTruthy();
  });

  it('names the failed read on its own tab, which has no rows', async () => {
    await wire({ calendar: { unavailable: true } });
    fireEvent.click(screen.getByRole('radio', { name: 'Events' }));
    const failed = screen.getByRole('alert');
    expect(failed.textContent).toContain('Events unavailable');
    expect(failed.textContent!.replace(/\s+/g, ' ')).toContain('Lyra could not read the calendar. Signals and news are still shown under All.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText('Nothing of this kind on the wire.')).toBeNull();
  });

  it('names both when two reads failed', async () => {
    await wire({ intel: { source: 'unavailable' }, calendar: { unavailable: true } });
    expect(screen.getByText('Could not be read just now: the news, the calendar. This list may be incomplete.')).toBeTruthy();
  });

  it('says nothing of it when every read worked', async () => {
    const { container } = await wire();
    expect(container.textContent).not.toContain('may be incomplete');
  });

  it('leaves the line off a tab the failed read does not feed', async () => {
    await wire({ calendar: { unavailable: true } });
    fireEvent.click(screen.getByRole('radio', { name: 'News' }));
    expect(screen.queryByText(/may be incomplete/)).toBeNull();
  });
});
