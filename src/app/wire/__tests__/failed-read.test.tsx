// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WirePage from '@/app/wire/page';

const reads = vi.hoisted(() => ({ data: {}, intel: {}, calendar: {} }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => reads.data }));
vi.mock('@/lib/intelligence-live', () => ({ getIntelligenceLive: async () => reads.intel }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: async () => reads.calendar }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: ReactNode }) => children }));

const quiet = {
  data: { mode: 'supabase', generatedFrom: 'supabase', signalChanges: [] },
  intel: { source: 'live', feed: [] },
  calendar: { source: 'live', events: [] },
};

beforeEach(() => Object.assign(reads, quiet));
afterEach(cleanup);

describe('an empty wire', () => {
  it('says nothing is recorded when every read worked', async () => {
    render(await WirePage());
    expect(screen.getByText(/Nothing has been recorded yet/)).toBeTruthy();
  });

  it.each([
    ['dashboard', { data: { ...quiet.data, unavailable: true } }],
    ['news', { intel: { source: 'unavailable', feed: [] } }],
    ['calendar', { calendar: { source: 'live', events: [], unavailable: true } }],
  ])('says it could not be read when the %s read failed', async (_what, broken) => {
    Object.assign(reads, broken);
    render(await WirePage());
    expect(screen.getByText(/The wire could not be read just now/)).toBeTruthy();
    expect(screen.queryByText(/Nothing has been recorded/)).toBeNull();
  });
});
