/**
 * An Ask answer from Lyra's calendar says when the calendar was read (18 Dec, main site): the answer named RBA Board
 * Minutes on Tue 22 Dec from the calendar, read 9:10am that day, and never said when it was read.
 * And "made up mostly of" describes what something consists of, never a claim that figures are not real.
 */
import { describe, expect, it } from 'vitest';
import { calendarGrounding, calendarReadNote, calendarReadWords } from '@/lib/ai/calendar-facts';
import type { CalendarEvent } from '@/lib/calendar';
import type { CalendarDataset } from '@/lib/calendar-live';
import { buildGrounding } from '@/lib/ai/chat-context';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';
import { demoDashboardData } from '@/lib/demo-data';

const SYDNEY = 'Australia/Sydney';
// 9:37am Sydney, Fri 18 Dec.
const NOW = new Date('2026-12-17T22:37:00Z');
// 9:10am Sydney, Fri 18 Dec.
const READ_AT = '2026-12-17T22:10:00Z';
const rba: CalendarEvent = { id: 'rba', date: '2026-12-22', type: 'macro', ticker: null, title: 'RBA Board Minutes', importance: 'medium' };
const calendar: CalendarDataset = { events: [rba], source: 'live', updatedAt: READ_AT };

describe('when the calendar was read, in the reader\'s own clock', () => {
  it('says the time and today, yesterday or the day', () => {
    expect(calendarReadWords(READ_AT, NOW, SYDNEY)).toBe('9:10am today');
    expect(calendarReadWords(READ_AT, new Date('2026-12-18T22:37:00Z'), SYDNEY)).toBe('9:10am yesterday');
    expect(calendarReadWords(READ_AT, new Date('2026-12-20T22:37:00Z'), SYDNEY)).toBe('9:10am on Fri 18 Dec');
    // The same instant on New York's clock.
    expect(calendarReadWords(READ_AT, NOW, 'America/New_York')).toBe('5:10pm today');
  });

  it('says nothing when no read time is recorded', () => {
    expect(calendarReadWords(null, NOW, SYDNEY)).toBeNull();
    expect(calendarReadWords('2026-12-18', NOW, SYDNEY)).toBeNull();
  });

  it('puts it in the calendar block the model is given', () => {
    const block = calendarGrounding(calendar, { now: NOW, zone: SYDNEY, names: [], scanned: [] });
    expect(block.split('\n')[0]).toContain("CALENDAR (Lyra's stored calendar, last read 9:10am today;");
  });
});

describe('an answer from the calendar says when it was read', () => {
  const context = calendarGrounding(calendar, { now: NOW, zone: SYDNEY, names: [], scanned: [] });
  const ANSWER = 'The only scheduled event this week is the RBA Board Minutes on Tuesday 22 December (in 4 days).';

  it('adds one line when the answer names an event and not the read time', () => {
    expect(calendarReadNote(ANSWER, context)).toEqual({ text: `${ANSWER}\n\nLyra's calendar was last read 9:10am today.`, noted: true });
  });

  it('adds nothing when the answer already says it, names no event, or there is no calendar', () => {
    const said = `${ANSWER} Lyra's calendar was read at 9:10am today.`;
    expect(calendarReadNote(said, context)).toEqual({ text: said, noted: false });
    expect(calendarReadNote('NVDA scores 70.', context).noted).toBe(false);
    expect(calendarReadNote(ANSWER, 'SCANNED SYMBOLS (1): NVDA.').noted).toBe(false);
  });

  it('through the chat check, on the walk of 18 Dec', () => {
    const dashboard = buildGrounding({ ...demoDashboardData, mode: 'supabase' }, NOW, undefined, { timeZone: SYDNEY, calendarRead: calendar });
    const input = { conversation: [{ role: 'user' as const, content: "what's coming up this week?" }], actionsEnabled: false, tone: '', limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '' };
    const checked = CHAT_ANSWER.check(`${ANSWER}\nFOLLOW_UPS: What does the score mean?`, input, CHAT_ANSWER.render(input));
    expect(checked.value?.text).toBe(`${ANSWER}\n\nLyra's calendar was last read 9:10am today.`);
  });
});

describe('"made up mostly of" is not a claim that figures are not real', () => {
  const ask = (answer: string) => {
    const dashboard = buildGrounding({ ...demoDashboardData, mode: 'supabase' }, NOW, undefined, { timeZone: SYDNEY });
    const input = { conversation: [{ role: 'user' as const, content: 'How did the scan do?' }], actionsEnabled: false, tone: '', limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '' };
    return CHAT_ANSWER.check(`${answer}\nFOLLOW_UPS: What does the score mean?`, input, CHAT_ANSWER.render(input));
  };

  it('keeps a sentence about what results consisted of', () => {
    const said = 'These results were made up mostly of one-off gains.';
    expect(ask(said).value?.text).toBe(said);
  });

  it('still catches figures called made up', () => {
    expect(ask('These results are made up.').value?.text).not.toBe('These results are made up.');
  });
});
