import { describe, expect, it } from 'vitest';
import type { Catalyst } from '@/lib/catalysts';
import { daysBetween, homeEvents } from '@/lib/home-events';

const make = (id: string, date: string, extra: Partial<Catalyst> = {}): Catalyst => ({
  id,
  title: id,
  category: 'earnings',
  date,
  dateConfidence: 'confirmed',
  tickers: [],
  exposure: [],
  impact: 3,
  attention: 3,
  why: '',
  setup: '',
  ...extra,
});

// 13:30 UTC on 14 Dec is 00:30 on 15 Dec in Sydney: the day a reader sees is not the server's day.
const NOW = new Date('2026-12-14T13:30:00Z');

describe('homeEvents', () => {
  it('counts days from the reader\'s day in the fixed zone, not the server clock', () => {
    const events = homeEvents(NOW, 'Australia/Sydney', [make('a', '2026-12-15'), make('b', '2026-12-16')], '2026-12-01');
    expect(events.items.map((e) => [e.catalyst.id, e.days, e.when])).toEqual([['a', 0, 'Today'], ['b', 1, 'Tomorrow']]);
    const london = homeEvents(NOW, 'Europe/London', [make('a', '2026-12-15')], '2026-12-01');
    expect(london.items[0]?.when).toBe('Tomorrow');
  });

  it('keeps today and the next six days, soonest first, and drops the past and later', () => {
    const list = [make('past', '2026-12-14'), make('d6', '2026-12-21'), make('d7', '2026-12-22'), make('d2', '2026-12-17')];
    const events = homeEvents(NOW, 'Australia/Sydney', list, '2026-12-01');
    expect(events.items.map((e) => e.catalyst.id)).toEqual(['d2', 'd6']);
    expect(events.items[0]?.when).toBe('Thu 17 Dec');
  });

  it('says how old the hand-kept list is, and when it is old enough that an empty week proves nothing', () => {
    expect(homeEvents(NOW, 'Australia/Sydney', [], '2026-06-13')).toMatchObject({ items: [], curatedDaysAgo: 185, listIsOld: true });
    expect(homeEvents(NOW, 'Australia/Sydney', [], '2026-12-01').listIsOld).toBe(false);
  });

  it('daysBetween is whole calendar days across a month end', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
});
