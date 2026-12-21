/**
 * Ask Lyra answers "what's coming up for my stocks?" from the stored calendar: the next 14 days of the
 * reader's day, their names first, then scanned names, then market-wide dates, each with its source and
 * read day. Sample dates never reach it, a failed read is said as one, and an empty read may only say
 * nothing is on Lyra's calendar in those 14 days.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ASK_CALENDAR_LINES, calendarGrounding } from '@/lib/ai/calendar-facts';
import { readCalendarForAi } from '@/lib/ai/ipo-read';
import { buildGrounding, type SoloDeviceContext } from '@/lib/ai/chat-context';
import { deviceBookNames } from '@/lib/ai/solo-context';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';
import { demoDashboardData } from '@/lib/demo-data';
import type { CalendarEvent } from '@/lib/calendar';
import type { CalendarDataset } from '@/lib/calendar-live';

const mocks = vi.hoisted(() => ({ calendar: vi.fn() }));
vi.mock('@/lib/calendar-live', () => ({ getCalendarEventsLive: mocks.calendar }));

// 1pm in Sydney on Friday 18 December 2026, and still the 18th in UTC.
const TODAY = new Date('2026-12-18T02:00:00Z');
const NAMES = ['AAPL', 'MSFT'];
const SCANNED = ['AAPL', 'MSFT', 'NVDA', 'AMD'];

const event = (overrides: Partial<CalendarEvent>): CalendarEvent => ({
  id: `e-${overrides.ticker ?? 'mkt'}-${overrides.date ?? '2026-12-20'}-${overrides.type ?? 'earnings'}`,
  date: '2026-12-20',
  type: 'earnings',
  ticker: null,
  title: 'Event',
  importance: 'medium',
  source: { name: 'Nasdaq', url: null, readAt: '2026-12-17T21:00:00Z' },
  ...overrides,
});

const live = (events: CalendarEvent[], overrides: Partial<CalendarDataset> = {}): CalendarDataset => ({
  events,
  source: 'live',
  updatedAt: '2026-12-17T21:00:00Z',
  ...overrides,
});

const ground = (data: CalendarDataset | null, now = TODAY, zone: string | null = 'Australia/Sydney') =>
  calendarGrounding(data, { now, zone, names: NAMES, scanned: SCANNED });

// The demo book: NVDA is a demo holding, MSFT a scanned name it neither holds nor watches.
const HELD = 'NVDA';
const SIGNED_IN = { ...demoDashboardData, mode: 'supabase' as const };
const twoNames = live([
  event({ ticker: HELD, date: '2026-12-21', title: 'Nvidia results' }),
  event({ ticker: 'MSFT', date: '2026-12-22', title: 'Microsoft results' }),
]);
const blockOf = (dashboard: string) => dashboard.slice(dashboard.indexOf('CALENDAR'), dashboard.indexOf('UPCOMING CATALYSTS'));

describe('the calendar block', () => {
  it('says nothing from the sample set or when there was no read, so sample dates never reach the model', () => {
    expect(ground(null)).toBe('');
    expect(ground(live([event({ ticker: 'AAPL', title: 'Apple results' })], { source: 'sample', updatedAt: null }))).toBe('');
  });

  it('a failed read is said as one, never as nothing coming', () => {
    expect(ground(live([], { unavailable: true, updatedAt: null }))).toBe(
      "CALENDAR: Lyra could not read its stored calendar just now.\nSay the calendar couldn't be read, so you cannot say what is coming up; never say nothing is coming.",
    );
  });

  it('a read with nothing in the next 14 days says so, and only for those 14 days', () => {
    const outside = [
      event({ ticker: 'AAPL', date: '2027-01-01', title: 'Apple results' }), // day 14: just past the window
      event({ ticker: 'AAPL', date: '2026-12-17', title: 'Apple day before' }), // yesterday
      event({ ticker: 'ZZZZ', date: '2026-12-21', title: 'A name Lyra does not scan' }),
      event({ ticker: 'NEWCO', date: '2026-12-21', type: 'ipo', title: 'Newco IPO' }), // the LISTINGS block's
    ];
    expect(ground(live(outside))).toBe([
      "CALENDAR: Lyra's stored calendar was read just now and has nothing dated from today through Thu 31 Dec for your names, the scanned names or the market.",
      "You may say there is nothing on Lyra's calendar in the next 14 days.",
      'It shows nothing later than that, so never say nothing is coming.',
    ].join('\n'));
  });

  it('lists the reader\'s names first, then scanned names, then market-wide dates, soonest first, each with its source', () => {
    const lines = ground(live([
      event({ date: '2026-12-19', type: 'macro', title: 'US jobs report', source: { name: 'BLS', url: null, readAt: '2026-12-16T00:00:00Z' } }),
      event({ ticker: 'NVDA', date: '2026-12-18', title: 'Nvidia investor call', type: 'investor_day' }),
      event({ ticker: 'MSFT', date: '2026-12-22', title: 'Microsoft results' }),
      event({ ticker: 'AAPL', date: '2026-12-31', title: 'Apple results', source: undefined }),
    ])).split('\n');
    expect(lines).toEqual([
      "CALENDAR (Lyra's stored calendar, last read 8am today; the next 14 days, today through Thu 31 Dec, only; your held and watched names first, then scanned names, then market-wide dates; for dated events it comes before the hand-kept catalyst list, and when you use it say it is Lyra's calendar):",
      '- MSFT earnings: Microsoft results on Tue 22 Dec (in 4 days; your name; source: Nasdaq, read 17 Dec 2026)',
      "- AAPL earnings: Apple results on Thu 31 Dec (in 13 days; your name; source: Lyra's stored calendar)",
      '- NVDA investor day: Nvidia investor call on Fri 18 Dec (today; a scanned name; source: Nasdaq, read 17 Dec 2026)',
      '- economic date: US jobs report on Sat 19 Dec (tomorrow; market-wide; source: BLS, read 16 Dec 2026)',
    ]);
  });

  it('says when none of the events are the reader\'s own names', () => {
    const lines = ground(live([event({ ticker: 'NVDA', date: '2026-12-21', title: 'Nvidia results' })])).split('\n');
    expect(lines[1]).toBe('- Your held and watched names: nothing on the calendar in this window.');
  });

  it(`gives at most ${ASK_CALENDAR_LINES} events and says how many more are on the Calendar page`, () => {
    const many = Array.from({ length: 11 }, (_, i) => event({ ticker: 'NVDA', date: `2026-12-${String(19 + i).padStart(2, '0')}`, title: `Nvidia ${i}` }));
    const lines = ground(live(many)).split('\n');
    expect(lines.filter((line) => line.startsWith('- NVDA'))).toHaveLength(ASK_CALENDAR_LINES);
    expect(lines.at(-1)).toBe('- 3 more dated events in this window are on the Calendar page.');
  });

  it("counts days from the reader's own day, not the server's", () => {
    // 1am Saturday 19 December in Sydney is still Friday the 18th in UTC.
    const late = new Date('2026-12-18T14:00:00Z');
    const friday = live([event({ ticker: 'AAPL', date: '2026-12-18', title: 'Apple results' })]);
    expect(ground(friday, late, 'Australia/Sydney')).toMatch(/^CALENDAR: Lyra's stored calendar was read just now and has nothing dated from today through Fri 1 Jan 2027 for/);
    expect(ground(friday, late, 'UTC')).toContain('Apple results on Fri 18 Dec (today; your name;');
  });

  it('names the new year when the two weeks cross into it, so an answer that writes the year is not refused', () => {
    // 21 Dec 2026: gpt-oss-120b wrote "up to 1 January 2027", which was right, and the answer was refused.
    const now = new Date('2026-12-19T01:00:00Z');
    const dashboard = buildGrounding(SIGNED_IN, now, undefined, { timeZone: 'Australia/Sydney', calendarRead: live([]) });
    expect(dashboard).toContain('today through Fri 1 Jan 2027');
    const input = { conversation: [{ role: 'user' as const, content: 'When does NVDA report next?' }], actionsEnabled: false, tone: '', limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '' };
    const checked = CHAT_ANSWER.check("Lyra's calendar has no report date for NVDA up to 1 January 2027.\nFOLLOW_UPS: What does the score mean?", input, CHAT_ANSWER.render(input));
    expect(checked.status).toBe('ok');
    expect(checked.value?.text).toContain('1 January 2027');
    // Two weeks inside one year carry no year.
    expect(ground(live([]))).toContain('today through Thu 31 Dec for');
  });

  it('reaches the chat grounding ahead of the hand-kept catalyst list', () => {
    const dashboard = buildGrounding(SIGNED_IN, TODAY, undefined, { timeZone: 'Australia/Sydney', calendarRead: live([event({ ticker: HELD, date: '2026-12-21', title: 'Results' })]) });
    expect(dashboard.indexOf("CALENDAR (Lyra's stored calendar")).toBeLessThan(dashboard.indexOf('UPCOMING CATALYSTS'));
  });
});

describe('whose names are "your names"', () => {
  it('signed in: the account\'s own book comes first as "your name"', () => {
    const block = blockOf(buildGrounding(SIGNED_IN, TODAY, undefined, { timeZone: 'Australia/Sydney', calendarRead: twoNames }));
    expect(block.split('\n').slice(1, 3)).toEqual([
      '- NVDA earnings: Nvidia results on Mon 21 Dec (in 3 days; your name; source: Nasdaq, read 17 Dec 2026)',
      '- MSFT earnings: Microsoft results on Tue 22 Dec (in 4 days; a scanned name; source: Nasdaq, read 17 Dec 2026)',
    ]);
  });

  it('no account, with the device book sent: its names are "your name", and the sample book never is', () => {
    const deviceNames = deviceBookNames({ holdings: [{ symbol: 'MSFT' }], watchlist: [] } as unknown as SoloDeviceContext);
    expect(deviceNames).toEqual(['MSFT']);
    const block = blockOf(buildGrounding(demoDashboardData, TODAY, undefined, { timeZone: 'Australia/Sydney', calendarRead: twoNames, deviceNames }));
    expect(block.split('\n').slice(1, 3)).toEqual([
      '- MSFT earnings: Microsoft results on Tue 22 Dec (in 4 days; your name; source: Nasdaq, read 17 Dec 2026)',
      '- NVDA earnings: Nvidia results on Mon 21 Dec (in 3 days; a scanned name; source: Nasdaq, read 17 Dec 2026)',
    ]);
  });

  it('no account, no book sent: no "your names" group at all, so the demo\'s sample names are never the reader\'s', () => {
    expect(deviceBookNames(null)).toEqual([]);
    expect(deviceBookNames({ withheld: true, holdings: [], watchlist: [] } as unknown as SoloDeviceContext)).toEqual([]);
    const block = blockOf(buildGrounding(demoDashboardData, TODAY, undefined, { timeZone: 'Australia/Sydney', calendarRead: twoNames }));
    expect(block).not.toMatch(/your name|Your held and watched/);
    expect(block).toContain('scanned names first, then market-wide dates;');
    expect(block).toContain('- NVDA earnings: Nvidia results on Mon 21 Dec (in 3 days; a scanned name;');
    // Read and empty: the block names only what it covered.
    const empty = blockOf(buildGrounding(demoDashboardData, TODAY, undefined, { timeZone: 'Australia/Sydney', calendarRead: live([]) }));
    expect(empty.split('\n')[0]).toBe("CALENDAR: Lyra's stored calendar was read just now and has nothing dated from today through Thu 31 Dec for the scanned names or the market.");
  });
});

describe('an answer about what is coming, checked against the calendar it was given', () => {
  const check = (answer: string, calendarRead: CalendarDataset) => {
    const dashboard = buildGrounding(SIGNED_IN, TODAY, undefined, { timeZone: 'Australia/Sydney', calendarRead });
    const input = { conversation: [{ role: 'user' as const, content: "What's coming up for my stocks?" }], actionsEnabled: false, tone: '', limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '' };
    return { dashboard, ...CHAT_ANSWER.check(`${answer}\nFOLLOW_UPS: What does the score mean?`, input, CHAT_ANSWER.render(input)) };
  };
  // A scanned name the signed-in demo book neither holds nor watches.
  const otherName = live([event({ ticker: 'MSFT', date: '2026-12-21', title: 'Microsoft results' })]);

  it('keeps a true "nothing on Lyra\'s calendar in the next 14 days" when the read was empty', () => {
    const said = "There is nothing scheduled on Lyra's calendar in the next 14 days.";
    const checked = check(said, live([]));
    expect(checked.value?.text).toBe(said);
    expect(checked.flags).not.toContain('catalyst_nothing_coming');
  });

  it('puts a plain "nothing is coming" right to what the empty calendar shows', () => {
    const checked = check('There are no upcoming events for your stocks.', live([]));
    expect(checked.value?.text).toBe("Lyra's calendar has nothing dated in the next 14 days, and it cannot show what comes after that.");
    expect(checked.flags).toContain('catalyst_nothing_coming');
  });

  it('a failed read can never become "nothing is coming"', () => {
    // (Naming a 14-day window here would be refused outright: the failed read gives the model no window.)
    const checked = check('There are no upcoming events for your stocks.', live([], { unavailable: true, updatedAt: null }));
    expect(checked.value?.text).toBe('Lyra could not read its calendar just now, so it cannot say what is coming up.');
  });

  it('with events in the window, "nothing is coming" is put right', () => {
    const checked = check('Nothing major is coming up.', otherName);
    expect(checked.dashboard).toContain('- MSFT earnings: Microsoft results on Mon 21 Dec (in 3 days; a scanned name;');
    expect(checked.value?.text).toBe("Lyra's calendar does show dated events in the next 14 days.");
  });

  it("with events only for other names, a true sentence about the reader's names is kept", () => {
    const said = "Nothing is scheduled for your stocks on Lyra's calendar in the next 14 days.";
    const checked = check(said, otherName);
    expect(checked.dashboard).toContain('- Your held and watched names: nothing on the calendar in this window.');
    expect(checked.value?.text).toBe(said);
    // The same sentence, about the whole market rather than the reader's names, is not true.
    expect(check("Nothing is scheduled on Lyra's calendar in the next 14 days.", otherName).value?.text).toBe("Lyra's calendar does show dated events in the next 14 days.");
  });
});

describe('the calendar read the chat waits for', () => {
  afterEach(() => {
    vi.useRealTimers();
    mocks.calendar.mockReset();
  });

  it('passes a read through', async () => {
    const read = live([event({ ticker: 'AAPL' })]);
    mocks.calendar.mockResolvedValue(read);
    await expect(readCalendarForAi(TODAY)).resolves.toBe(read);
  });

  it('a failed or slow read is "could not be read", never an empty calendar', async () => {
    const gone = { events: [], source: 'live', updatedAt: null, unavailable: true };
    mocks.calendar.mockRejectedValue(new Error('down'));
    await expect(readCalendarForAi(TODAY)).resolves.toEqual(gone);
    vi.useFakeTimers();
    mocks.calendar.mockReturnValue(new Promise(() => {}));
    const slow = readCalendarForAi(TODAY);
    await vi.advanceTimersByTimeAsync(3000);
    await expect(slow).resolves.toEqual(gone);
  });
});
