// @vitest-environment jsdom
/**
 * The ABS and RBA dates held in code reach /calendar (walk of 24 Dec): Economy said nothing for 30 days while
 * release-dates.ts held 6 Jan and 21 Jan. They show beside the stored rows, and still show when the stored
 * read fails. "Nothing due in the next 30 days" is said only when it is true.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarPage from '@/app/calendar/page';
import type { CalendarEvent } from '@/lib/calendar';
import { officialCalendarEvents, officialDatesCover, withOfficialDates } from '@/lib/economy/calendar-dates';
import { readCalendarRows } from '@/lib/calendar-live';
import { demoDashboardData } from '@/lib/demo-data';

const reads = vi.hoisted(() => ({ calendar: vi.fn(), zone: vi.fn(), mode: 'supabase' }));
vi.mock('@/lib/data', () => ({ getDashboardData: async () => ({ ...demoDashboardData, mode: reads.mode, portfolio: [], watchlist: [] }) }));
vi.mock('@/lib/calendar-live', async (original) => ({ ...(await original<object>()), getCalendarEventsLive: reads.calendar }));
vi.mock('@/lib/local-day-server', () => ({ savedZone: reads.zone }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

const at = (iso: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(iso) });
// 11:23am in Sydney on Christmas Day.
beforeEach(() => { at('2026-12-25T00:23:00Z'); reads.zone.mockResolvedValue('Australia/Sydney'); reads.mode = 'supabase'; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const earnings: CalendarEvent = { id: 'e1', date: '2027-01-05', type: 'earnings', ticker: 'NVDA', title: 'NVDA Earnings', importance: 'high' };
/** What the real reader returns when the database answers with an error, not a hand-written stand-in for it. */
const failedRead = () => {
  const chain: Record<string, unknown> = {};
  for (const step of ['select', 'gte', 'lte', 'order']) chain[step] = () => chain;
  chain.limit = chain.range = async () => ({ data: null, error: { message: 'upstream timed out' } });
  return readCalendarRows({ from: () => chain } as never, new Date());
};
const words = (el: Element) => el.textContent!.replace(/\s+/g, ' ');
const show = async () => render(await CalendarPage());
const economy = () => fireEvent.click(screen.getByRole('button', { name: 'Economy' }));

describe('Calendar > Economy', () => {
  it('lists the ABS dates beside the stored rows, at the reader\'s time, with who publishes them', async () => {
    reads.calendar.mockResolvedValue({ events: [earnings], source: 'live', updatedAt: null });
    const { container } = await show();
    economy();
    const inflation = screen.getByRole('region', { name: 'Wed 6 Jan' });
    expect(words(inflation)).toContain('Australian inflation');
    expect(words(inflation)).toContain('Economy · ABS');
    expect(words(inflation)).toContain('11:30am Sydney');
    expect(words(screen.getByRole('region', { name: 'Thu 21 Jan' }))).toContain('Australian jobs');
    expect(words(container)).not.toContain('Nothing due');
    expect(words(container)).toContain('ABS release calendar, checked Fri 18 Dec');
  });

  it('still lists them when the stored read fails, says the rest could not be read, and never says nothing is coming', async () => {
    reads.calendar.mockResolvedValue(await failedRead());
    const { container } = await show();
    expect(screen.getByText('Lyra could not read the calendar.')).toBeTruthy();
    expect(screen.getByText('Only the ABS and RBA dates it holds are below.')).toBeTruthy();
    expect(screen.queryByText('Nothing is shown in its place.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    economy();
    expect(screen.getByRole('region', { name: 'Wed 6 Jan' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Thu 21 Jan' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Earnings' }));
    expect(screen.getByText('No earnings to show')).toBeTruthy();
    expect(words(container)).not.toMatch(/Nothing (due )?in the next 30 days|No earnings in the next/);
  });

  it('on Solo, a failed load keeps when it was last read and still lists the held dates', async () => {
    reads.mode = 'solo';
    reads.calendar.mockResolvedValue({ ...(await failedRead()), lastReadAt: '2026-12-24T22:10:00Z' });
    await show();
    expect(screen.getByText(/^It was last read /)).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Wed 6 Jan' })).toBeTruthy();
  });

  it('with nothing stored, says so and lists the held dates', async () => {
    reads.calendar.mockResolvedValue({ events: [], source: 'live', updatedAt: null });
    await show();
    expect(screen.getByText('No company dates have synced yet.')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Wed 6 Jan' })).toBeTruthy();
  });

  it('a failed read with no held date in the window is the plain failed read', async () => {
    at('2028-03-01T00:00:00Z');
    reads.calendar.mockResolvedValue(await failedRead());
    await show();
    expect(screen.getByText('Nothing is shown in its place.')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Calendar filters' })).toBeNull();
  });

  it('past the last ABS date held, an empty list says no date is held, never that nothing is due', async () => {
    at('2027-07-01T00:00:00Z');
    reads.calendar.mockResolvedValue({ events: [{ ...earnings, date: '2027-07-05' }], source: 'live', updatedAt: null });
    const { container } = await show();
    economy();
    expect(screen.getByText('No economy dates held for all of the next 30 days')).toBeTruthy();
    expect(words(container)).not.toContain('Nothing due');
  });

  it('puts the 11:30am Sydney figure on the evening before for a reader in New York', async () => {
    reads.zone.mockResolvedValue('America/New_York');
    reads.calendar.mockResolvedValue(await failedRead());
    await show();
    expect(words(screen.getByRole('region', { name: 'Tue 5 Jan' }))).toContain('7:30pm New York');
  });

  it('opens with why it matters and the ABS calendar it came from', async () => {
    reads.calendar.mockResolvedValue({ events: [earnings], source: 'live', updatedAt: null });
    await show();
    fireEvent.click(within(screen.getByRole('region', { name: 'Wed 6 Jan' })).getByRole('button'));
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(words(dialog)).toContain('Why it matters');
    expect(dialog.querySelector('a[href="https://www.abs.gov.au/release-calendar/future-releases"]')).toBeTruthy();
  });

  it('mixes no real date into the demo tour\'s made-up ones', async () => {
    reads.mode = 'demo';
    reads.calendar.mockResolvedValue({ events: [earnings], source: 'sample', updatedAt: null });
    const { container } = await show();
    expect(words(container)).not.toContain('Australian inflation');
  });
});

describe('the held dates', () => {
  it('lists a stored RBA decision once, as stored', () => {
    const stored: CalendarEvent = { id: 'rba-decision-2027-02-09', date: '2027-02-09', type: 'macro', ticker: null, title: 'Stored title', importance: 'high' };
    const merged = withOfficialDates([stored], '2027-02-01');
    expect(merged.filter((event) => event.date === '2027-02-09')).toEqual([stored]);
    expect(officialCalendarEvents('2027-02-01').map((event) => event.id)).toEqual(['rba-decision-2027-02-09', 'abs-jobs-2027-02-18', 'abs-wages-2027-02-23', 'abs-cpi-2027-02-24', 'abs-gdp-2027-03-03']);
  });

  it('holds nothing before the lists were read, and covers the window only up to the last month read', () => {
    expect(officialCalendarEvents('2026-12-09')).toEqual([]);
    expect(officialDatesCover('2026-12-17')).toBe(false);
    expect(officialDatesCover('2026-12-25')).toBe(true);
    expect(officialDatesCover('2027-05-02')).toBe(true);
    expect(officialDatesCover('2027-05-03')).toBe(false);
  });
});
