/**
 * The economy dates Lyra holds in code, as calendar rows: the ABS releases and the RBA decisions of
 * economy/release-dates.ts. /calendar adds them to the stored rows, so they show when the stored read
 * fails or has nothing. A stored row for the same announcement has the same id and wins.
 */
import type { CalendarEvent, EventImportance } from '@/lib/calendar';
import {
  ABS_CALENDAR_URL, ABS_HELD_FROM, ABS_HELD_TO, ABS_RELEASE_DAYS, RBA_DECISION_DAYS, RBA_SCHEDULE_URL,
  nextRbaDecision, type AbsRelease,
} from './release-dates';

/** The agenda's window: today and the 29 days after it. */
export const CALENDAR_WINDOW_DAYS = 30;

const ABS_ROWS: Record<AbsRelease, { slug: string; title: string; about: string; importance: EventImportance }> = {
  cpi: { slug: 'cpi', title: 'Australian inflation figures', about: 'the Consumer Price Index', importance: 'high' },
  labourForce: { slug: 'jobs', title: 'Australian jobs figures', about: 'Labour Force', importance: 'high' },
  wpi: { slug: 'wages', title: 'Australian wages figures', about: 'the Wage Price Index', importance: 'medium' },
  nationalAccounts: { slug: 'gdp', title: 'Australian GDP figures', about: 'the National Accounts', importance: 'high' },
};

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Both lists were read on the same day, at no recorded time, so only the day is shown. */
const readOn = { readAt: `${ABS_HELD_FROM}T00:00:00+00:00`, dayOnly: true } as const;

/**
 * The held dates from the day before `today` to the end of the window. The day before stays because a
 * reader west of Sydney can still be on it. Nothing shows before a list was read or after it runs out.
 */
export function officialCalendarEvents(today: string): CalendarEvent[] {
  const from = addDays(today, -1);
  const to = addDays(today, CALENDAR_WINDOW_DAYS);
  const due = (day: string) => day >= from && day <= to;
  const abs = today < ABS_HELD_FROM ? [] : (Object.keys(ABS_ROWS) as AbsRelease[]).flatMap((release) => {
    const { slug, title, about, importance } = ABS_ROWS[release];
    return ABS_RELEASE_DAYS[release].filter(due).map((day): CalendarEvent => ({
      id: `abs-${slug}-${day}`,
      date: day,
      type: 'macro',
      ticker: null,
      title: `${title} (11:30am Sydney)`,
      importance,
      description: `The ABS publishes ${about} at 11:30am Sydney time, and says its dates may change.`,
      source: { name: 'ABS release calendar', url: ABS_CALENDAR_URL, ...readOn },
    }));
  });
  // The id and title the nightly seed gives the same decision (workers/stock_scanner/macro_calendar.py).
  const rba = nextRbaDecision(today) === null ? [] : RBA_DECISION_DAYS.filter(due).map((day): CalendarEvent => ({
    id: `rba-decision-${day}`,
    date: day,
    type: 'macro',
    ticker: null,
    title: 'RBA Monetary Policy Decision (2:30pm Sydney)',
    importance: 'high',
    description: 'The Monetary Policy Board announces its cash rate decision at 2:30pm Sydney time.',
    source: { name: 'RBA board meeting schedule', url: RBA_SCHEDULE_URL, ...readOn },
  }));
  return [...abs, ...rba].sort((a, b) => a.date.localeCompare(b.date));
}

/** The stored rows with the held dates added. A stored row keeps its place over a held one with its id. */
export function withOfficialDates(stored: readonly CalendarEvent[], today: string): CalendarEvent[] {
  const ids = new Set(stored.map((event) => event.id));
  return [...stored, ...officialCalendarEvents(today).filter((event) => !ids.has(event.id))]
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Do the held ABS dates cover the whole window? When they do not, an empty Economy list is not "nothing due". */
export function officialDatesCover(today: string): boolean {
  return today >= ABS_HELD_FROM && addDays(today, CALENDAR_WINDOW_DAYS - 1) <= ABS_HELD_TO;
}
