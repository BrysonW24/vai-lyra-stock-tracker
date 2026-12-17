import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '@/lib/calendar';
import type { Catalyst } from '@/lib/catalysts';
import { daysBetween, homeEvents } from '@/lib/home-events';

const cal = (id: string, ticker: string | null, date: string, type: CalendarEvent['type'] = 'earnings'): CalendarEvent => ({ id, date, type, ticker, title: id, importance: 'medium' });
const kept = (id: string, date: string): Catalyst => ({ id, title: id, category: 'launch', date, dateConfidence: 'expected', tickers: [], exposure: [], impact: 3, attention: 3, why: '', setup: '' });

// 13:30 UTC on 14 Dec is 00:30 on 15 Dec in Sydney: the day a reader sees is not the server's day.
const NOW = new Date('2026-12-14T13:30:00Z');
const base = { now: NOW, zone: 'Australia/Sydney', names: ['NVDA'], scanned: ['NVDA', 'MU', 'ORCL'], catalysts: [] as Catalyst[], curatedOn: '2026-12-01' };

describe('homeEvents', () => {
  it('counts days from the reader\'s day in the fixed zone, not the server clock', () => {
    const read = homeEvents({ ...base, events: [cal('a', 'MU', '2026-12-15'), cal('b', 'MU', '2026-12-16')] });
    expect(read.all.map((e) => [e.id, e.days, e.when])).toEqual([['a', 0, 'Today'], ['b', 1, 'Tomorrow']]);
  });

  it('puts the reader\'s own names first, then the other scanned names, soonest first within each', () => {
    const read = homeEvents({ ...base, events: [cal('mu', 'MU', '2026-12-15'), cal('nv', 'NVDA', '2026-12-18'), cal('or', 'ORCL', '2026-12-16')] });
    expect(read.all.map((e) => e.id)).toEqual(['nv', 'mu', 'or']);
  });

  it('keeps today and the next six days, drops the past, later and unscored names, and market-wide dates', () => {
    const read = homeEvents({
      ...base,
      events: [cal('past', 'MU', '2026-12-14'), cal('d6', 'MU', '2026-12-21'), cal('d7', 'MU', '2026-12-22'), cal('other', 'ZZZZ', '2026-12-16'), cal('rba', null, '2026-12-16', 'macro')],
    });
    expect(read.all.map((e) => e.id)).toEqual(['d6']);
    expect(read.all[0]?.when).toBe('Mon 21 Dec');
  });

  it('shows three at most', () => {
    const read = homeEvents({ ...base, events: ['a', 'b', 'c', 'd'].map((id) => cal(id, 'MU', '2026-12-16')) });
    expect(read.shown).toHaveLength(3);
    expect(read.all).toHaveLength(4);
  });

  it('adds a hand-kept item still ahead, after the calendar rows', () => {
    const read = homeEvents({ ...base, events: [cal('mu', 'MU', '2026-12-18')], catalysts: [kept('k', '2026-12-16')] });
    expect(read.all.map((e) => [e.id, e.source])).toEqual([['mu', 'scanned'], ['k', 'list']]);
  });

  it('says the list\'s age only when a row from it is shown, and only when it is old', () => {
    const old = { ...base, curatedOn: '2026-06-13' };
    expect(homeEvents({ ...old, events: [cal('mu', 'MU', '2026-12-16')] }).listAgeShown).toBe(false);
    const withList = homeEvents({ ...old, events: [], catalysts: [kept('k', '2026-12-16')] });
    expect(withList).toMatchObject({ listAgeShown: true, curatedDaysAgo: 185 });
    expect(homeEvents({ ...base, events: [], catalysts: [kept('k', '2026-12-16')] }).listAgeShown).toBe(false);
  });

  it('daysBetween is whole calendar days across a month end', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
});
