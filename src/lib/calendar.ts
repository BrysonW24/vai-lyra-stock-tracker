import type { SignalRow } from '@/types/scanner';
import { dayLabel, DEFAULT_DAY_ZONE, localDayIso } from '@/lib/local-day';
import { clockIn } from '@/lib/timezone';

/** How far ahead the live calendar reads, in days (calendar-live.ts). Screens that say "nothing in the window" name this. */
export const CALENDAR_AHEAD_DAYS = 35;

/**
 * What a keyless copy says where the calendar would be. The public Solo site reads main's calendar
 * (calendar-public.ts); any other copy with no database has no calendar read at all, so its calendar is the bundled
 * sample set, which only the demo tour may show. This is not a failed read and not an empty week: "could not be read
 * just now" stays for a real failed read, "nothing on the calendar" for a real empty one.
 */
export const SOLO_NO_CALENDAR = 'Solo does not have the calendar yet.';
export const SOLO_NO_CALENDAR_LINE = 'No sample dates are shown in its place.';

/** A failed calendar read, said as one: never an empty week and never sample dates. */
export const CALENDAR_NOT_READ = 'The calendar could not be read just now.';

/**
 * When the calendar was read, as the reader's clock shows it: "9:10am today", "9:10am yesterday", "9:10am on Wed 16 Dec".
 * Null when the read time is not recorded.
 */
export function calendarReadWords(updatedAt: string | null | undefined, now: Date, zone?: string | null): string | null {
  const at = updatedAt ? new Date(updatedAt) : null;
  if (!at || Number.isNaN(at.getTime()) || !/T\d{2}:\d{2}/.test(updatedAt ?? '')) return null;
  const tz = zone || DEFAULT_DAY_ZONE;
  const day = localDayIso(at, tz);
  const days = Math.round((Date.parse(`${localDayIso(now, tz)}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  return `${clockIn(at, tz)} ${days === 0 ? 'today' : days === 1 ? 'yesterday' : `on ${dayLabel(day)}`}`;
}

/** The line under a failed read on Solo: when the calendar was last loaded, if it ever was. */
export function calendarLastReadLine(lastReadAt: string | null | undefined, now: Date, zone?: string | null): string | null {
  const words = calendarReadWords(lastReadAt, now, zone);
  return words ? `It was last read ${words}.` : null;
}

export type EventType = 'earnings' | 'ipo' | 'product_launch' | 'investor_day' | 'conference' | 'macro' | 'options_expiry';
export type EventImportance = 'high' | 'medium' | 'low';
export type EventRisk = 'elevated' | 'moderate' | 'low';

export interface CalendarEvent {
  id: string;
  date: string; // ISO date string (YYYY-MM-DD)
  type: EventType;
  ticker: string | null; // null for MACRO events
  title: string;
  importance: EventImportance;
  /** Long-form context from the events table. The column always existed - it was
   * silently dropped at mapEventRow until v0.45.0, which left macro events rendering
   * as four bare facts with no explanation. */
  description?: string | null;
  /** Where the stored row was read from and when (migration 095); absent on rows kept before it. */
  /** dayOnly: the source was checked on that day at no recorded time (the seeded RBA and Fed schedules), so only the day is shown. */
  source?: { name: string; url: string | null; readAt: string | null; dayOnly?: boolean };
}

/**
 * Deep metadata for seeded macro events, keyed on the stable event_id prefixes the
 * macro calendar writer uses (workers/stock_scanner/macro_calendar.py). Gives the
 * drawer what a bare row cannot: the announcement's local time, the primary source,
 * and one line of impact framing. Unknown ids return null - only seeded events get
 * the deep treatment, nothing is guessed for arbitrary rows.
 */
export interface MacroEventMeta {
  timeLocal: string;
  sourceLabel: string;
  sourceUrl: string;
  framing: string;
}

const MACRO_EVENT_META: Array<{ prefix: string; meta: MacroEventMeta }> = [
  {
    prefix: 'rba-decision-',
    meta: {
      timeLocal: '2:30pm Sydney',
      sourceLabel: 'RBA media releases',
      sourceUrl: 'https://www.rba.gov.au/media-releases/',
      framing:
        'The cash rate sets the price of money in Australia. For USD holdings the transmission is the currency: cuts tend to soften the AUD, lifting the AUD value of US positions; hikes tend to do the opposite.',
    },
  },
  {
    prefix: 'rba-minutes-',
    meta: {
      timeLocal: '11:30am Sydney',
      sourceLabel: 'RBA Board minutes',
      sourceUrl: 'https://www.rba.gov.au/monetary-policy/rba-board-minutes/',
      framing:
        'The fullest read on how the Board weighed its last decision - the place forward guidance actually lives.',
    },
  },
  {
    prefix: 'rba-chart-pack-',
    meta: {
      timeLocal: '11:30am Sydney',
      sourceLabel: 'RBA Chart Pack',
      sourceUrl: 'https://www.rba.gov.au/chart-pack/',
      framing:
        "The RBA's own distilled read on the world and Australian economy - 17 sections, updated after every Board meeting.",
    },
  },
  {
    prefix: 'fomc-decision-',
    meta: {
      timeLocal: '2:00pm ET',
      sourceLabel: 'Federal Reserve',
      sourceUrl: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm',
      framing:
        'US rates set the discount rate on every growth stock. Long-duration tech reprices first when the path shifts.',
    },
  },
];

export function macroEventMeta(event: CalendarEvent): MacroEventMeta | null {
  const match = MACRO_EVENT_META.find(({ prefix }) => event.id.startsWith(prefix));
  return match ? match.meta : null;
}

/** The date the sample event set was authored around - anchorCalendarEvents shifts from here. */
export const DEMO_ANCHOR_ISO = '2026-06-03';

/**
 * Deterministic demo event seeds spanning ~30 days from the authoring anchor.
 * Two kinds: company events (tagged to ticker) and macro events (tagged 'MACRO').
 * Each event is either high-, medium-, or low-importance.
 *
 * Rule: Event risk is "elevated" when a ticker has a strong_setup or watchlist_setup signal
 * AND a high-importance event is within 7 days.
 */
const DEMO_EVENT_SEEDS: CalendarEvent[] = [
  // This week (June 3-9, 2026)
  {
    id: 'macro-fomc-20260604',
    date: '2026-06-04',
    type: 'macro',
    ticker: null,
    title: 'FOMC Interest Rate Decision',
    importance: 'high',
  },
  {
    id: 'earnings-nvda-20260605',
    date: '2026-06-05',
    type: 'earnings',
    ticker: 'NVDA',
    title: 'Nvidia Q1 FY2027 Earnings',
    importance: 'high',
  },
  {
    id: 'earnings-amd-20260606',
    date: '2026-06-06',
    type: 'earnings',
    ticker: 'AMD',
    title: 'AMD Q1 2026 Earnings',
    importance: 'high',
  },
  {
    id: 'earnings-crm-20260606',
    date: '2026-06-06',
    type: 'earnings',
    ticker: 'CRM',
    title: 'Salesforce Q1 FY2027 Earnings',
    importance: 'high',
  },
  {
    id: 'macro-cpi-20260609',
    date: '2026-06-09',
    type: 'macro',
    ticker: null,
    title: 'US CPI Release',
    importance: 'high',
  },

  // Following week (June 10-16)
  {
    id: 'earnings-msft-20260610',
    date: '2026-06-10',
    type: 'earnings',
    ticker: 'MSFT',
    title: 'Microsoft Q4 FY2026 Earnings',
    importance: 'high',
  },
  {
    id: 'earnings-aapl-20260611',
    date: '2026-06-11',
    type: 'earnings',
    ticker: 'AAPL',
    title: 'Apple Q3 FY2026 Earnings',
    importance: 'high',
  },
  {
    id: 'conference-computex-20260610',
    date: '2026-06-10',
    type: 'conference',
    ticker: 'NVDA',
    title: 'Computex Conference (NVDA keynote)',
    importance: 'medium',
  },
  {
    id: 'earnings-adbe-20260612',
    date: '2026-06-12',
    type: 'earnings',
    ticker: 'ADBE',
    title: 'Adobe Q2 FY2026 Earnings',
    importance: 'high',
  },
  {
    id: 'macro-nfp-20260613',
    date: '2026-06-13',
    type: 'macro',
    ticker: null,
    title: 'US Jobs Report (NFP)',
    importance: 'high',
  },
  {
    id: 'earnings-snow-20260613',
    date: '2026-06-13',
    type: 'earnings',
    ticker: 'SNOW',
    title: 'Snowflake Q1 FY2027 Earnings',
    importance: 'high',
  },
  {
    id: 'earnings-now-20260615',
    date: '2026-06-15',
    type: 'earnings',
    ticker: 'NOW',
    title: 'ServiceNow Q1 2026 Earnings',
    importance: 'medium',
  },

  // Third week (June 17-23)
  {
    id: 'product-launch-panw-20260617',
    date: '2026-06-17',
    type: 'product_launch',
    ticker: 'PANW',
    title: 'Palo Alto Networks Next Gen Security Announcement',
    importance: 'medium',
  },
  {
    id: 'earnings-crwd-20260618',
    date: '2026-06-18',
    type: 'earnings',
    ticker: 'CRWD',
    title: 'CrowdStrike Q1 2026 Earnings',
    importance: 'high',
  },
  {
    id: 'macro-options-expiry-20260620',
    date: '2026-06-20',
    type: 'options_expiry',
    ticker: null,
    title: 'June Monthly Options Expiry',
    importance: 'medium',
  },
  {
    id: 'earnings-ddog-20260619',
    date: '2026-06-19',
    type: 'earnings',
    ticker: 'DDOG',
    title: 'Datadog Q1 2026 Earnings',
    importance: 'medium',
  },
  {
    id: 'earnings-avgo-20260620',
    date: '2026-06-20',
    type: 'earnings',
    ticker: 'AVGO',
    title: 'Broadcom Q2 FY2026 Earnings',
    importance: 'high',
  },
  {
    id: 'investor-day-msft-20260621',
    date: '2026-06-21',
    type: 'investor_day',
    ticker: 'MSFT',
    title: 'Microsoft Investor Day',
    importance: 'medium',
  },

  // IPO calendar events (colour-coded distinctly). Demo listings within the window.
  {
    id: 'ipo-helios-20260605',
    date: '2026-06-05',
    type: 'ipo',
    ticker: null,
    title: 'Helios Compute IPO prices (demo)',
    importance: 'medium',
  },
  {
    id: 'ipo-bluewave-20260612',
    date: '2026-06-12',
    type: 'ipo',
    ticker: null,
    title: 'BlueWave AI IPO debut (demo)',
    importance: 'high',
  },
  {
    id: 'ipo-northstar-20260619',
    date: '2026-06-19',
    type: 'ipo',
    ticker: null,
    title: 'NorthStar Robotics IPO (demo)',
    importance: 'medium',
  },
  {
    id: 'ipo-quantic-lockup-20260624',
    date: '2026-06-24',
    type: 'ipo',
    ticker: null,
    title: 'Quantic lock-up expiry (demo)',
    importance: 'low',
  },

  // Fourth week (June 24-30)
  {
    id: 'macro-fomc-minutes-20260625',
    date: '2026-06-25',
    type: 'macro',
    ticker: null,
    title: 'FOMC Meeting Minutes',
    importance: 'medium',
  },
  {
    id: 'conference-tesla-ai-20260626',
    date: '2026-06-26',
    type: 'conference',
    ticker: null,
    title: 'Tesla AI Day (hypothetical)',
    importance: 'medium',
  },
  {
    id: 'macro-cpi-final-20260628',
    date: '2026-06-28',
    type: 'macro',
    ticker: null,
    title: 'Core CPI Final Reading',
    importance: 'low',
  },
];

const DAY_MS = 24 * 60 * 60 * 1000;

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Shift a set of events so the authoring anchor lands on `todayIso`, preserving the
 * relative spacing between events. This is how the SAMPLE calendar stays a calendar:
 * without it the seeds age out and every surface reads "43d ago" forever. Pure.
 */
export function anchorCalendarEvents(events: CalendarEvent[], anchorIso: string, todayIso: string): CalendarEvent[] {
  const shiftDays = Math.round(
    (new Date(todayIso + 'T00:00:00Z').getTime() - new Date(anchorIso + 'T00:00:00Z').getTime()) / DAY_MS,
  );
  if (shiftDays === 0) return events;
  return events.map((event) => ({
    ...event,
    date: isoDay(new Date(new Date(event.date + 'T00:00:00Z').getTime() + shiftDays * DAY_MS)),
  }));
}

/**
 * The sample events, re-anchored so "today" always sits at the start of the window.
 * A GETTER, deliberately not a module-level const: a const anchors once at process
 * start, so a long-lived server (Coolify/Docker demo deploy) would watch the sample
 * window slide into the past and the board empty - the exact age-out bug the anchor
 * exists to fix. Call it per request/render.
 */
export function getDemoCalendarEvents(now: Date = new Date()): CalendarEvent[] {
  return anchorCalendarEvents(DEMO_EVENT_SEEDS, DEMO_ANCHOR_ISO, isoDay(now));
}

/**
 * Calendar days until a given ISO date. Today by default - the old hardcoded
 * 2026-06-03 "today" froze every countdown in the app at authoring time.
 */
export function daysUntil(isoDate: string, today: Date = new Date()): number {
  const todayUtc = new Date(isoDay(today) + 'T00:00:00Z');
  const target = new Date(isoDate + 'T00:00:00Z');
  return Math.ceil((target.getTime() - todayUtc.getTime()) / DAY_MS);
}

/**
 * The market whose own trading day dates a date-only row. Earnings and listings are published on the
 * company's market day: New York for US names, Sydney for ASX names (.AX). Other rows have none: a timed
 * announcement has its instant, and the rest are read on the reader's day.
 */
export const MARKET_DAY_ZONE = { us: 'America/New_York', au: 'Australia/Sydney' } as const;
export type DayMarket = keyof typeof MARKET_DAY_ZONE;
/** Today's date (YYYY-MM-DD) on each market's own clock. */
export type MarketDays = Record<DayMarket, string>;

export function marketDays(now: Date): MarketDays {
  return { us: localDayIso(now, MARKET_DAY_ZONE.us), au: localDayIso(now, MARKET_DAY_ZONE.au) };
}

export function dayMarketOf(event: Pick<CalendarEvent, 'type' | 'ticker'>): DayMarket | null {
  if (event.type !== 'earnings' && event.type !== 'ipo') return null;
  return event.ticker && /\.AX$/i.test(event.ticker) ? 'au' : 'us';
}

/**
 * A date-only earnings or listing row stays until its own market's day has ended. A US report dated
 * Friday is still to come on Saturday morning in Sydney, because it is still Friday in New York.
 */
export function stillOnItsMarketDay(event: Pick<CalendarEvent, 'type' | 'ticker' | 'date'>, days: MarketDays): boolean {
  const market = dayMarketOf(event);
  return market !== null && event.date >= days[market];
}

/** "Today in New York": said of a row the reader's day has passed and its market's day has not. */
export function todayInMarketWords(event: Pick<CalendarEvent, 'type' | 'ticker'>): string {
  return dayMarketOf(event) === 'au' ? 'Today in Sydney' : 'Today in New York';
}

/**
 * Determine event risk level for a ticker.
 * Rule: "elevated" when the ticker has a strong_setup or watchlist_setup signal
 * AND a high-importance event is within 7 days.
 * Otherwise "moderate" if medium-importance event within 7 days, or "low".
 */
export function eventRiskForTicker(
  ticker: string,
  signals: SignalRow[],
  events?: CalendarEvent[],
  today: Date = new Date(),
): EventRisk {
  const pool = events ?? getDemoCalendarEvents(today);
  const signal = signals.find((s) => s.symbol === ticker);

  // Only consider tickers with strong or watchlist setups
  if (!signal || (signal.status !== 'strong_setup' && signal.status !== 'watchlist_setup')) {
    return 'low';
  }

  // Find upcoming events for this ticker
  const upcomingEvents = pool.filter(
    (event) => event.ticker === ticker && daysUntil(event.date, today) >= 0 && daysUntil(event.date, today) <= 7,
  );

  // Check if any high-importance event within 7 days
  if (upcomingEvents.some((e) => e.importance === 'high')) {
    return 'elevated';
  }

  // Check if any medium-importance event within 7 days
  if (upcomingEvents.some((e) => e.importance === 'medium')) {
    return 'moderate';
  }

  return 'low';
}

/**
 * Group events by date (YYYY-MM-DD).
 * Returns array of { date, events } tuples.
 */
export function groupEventsByDate(events: CalendarEvent[]): Array<{ date: string; events: CalendarEvent[] }> {
  const grouped = new Map<string, CalendarEvent[]>();

  for (const event of events) {
    if (!grouped.has(event.date)) {
      grouped.set(event.date, []);
    }
    grouped.get(event.date)!.push(event);
  }

  // Sort by date and return
  return Array.from(grouped.entries())
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([date, events]) => ({ date, events }));
}

/**
 * Get a human-readable label for event type.
 */
/**
 * Can Lyra name the company a dated row is about? A market-wide row (no ticker) is named by its title. A company row
 * is named when Lyra knows the ticker (`known`: the scan's names and the reader's own), or when its title says more
 * than the ticker and the kind of date: "Figma IPO (FIG)" names Figma, "AIMUF Earnings" names nobody. The earnings
 * feed lists every OTC and foreign ticker as "<TICKER> Earnings" with no time, which filled /calendar's All with
 * about 190 such rows (walk, 20 Dec); a row like that is left out.
 */
export function namesItsCompany(event: Pick<CalendarEvent, 'ticker' | 'title' | 'type'>, known: ReadonlySet<string>): boolean {
  if (!event.ticker) return true;
  if (known.has(event.ticker.toUpperCase())) return true;
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rest = event.title
    .replace(new RegExp(`(^|[^A-Za-z0-9])${escape(event.ticker)}(?=$|[^A-Za-z0-9])`, 'gi'), ' ')
    .replace(new RegExp(`\\b${escape(eventTypeLabel(event.type))}\\b`, 'gi'), ' ')
    // A quarter, a fiscal year or the word for the date names no company either.
    .replace(/\b(?:Q[1-4]|H[12]|FY ?\d{2,4}|\d{2,4}|call|date|report|results)\b/gi, ' ');
  return /[A-Za-z]{2,}/.test(rest);
}

export function eventTypeLabel(type: EventType): string {
  const labels: Record<EventType, string> = {
    earnings: 'Earnings',
    ipo: 'IPO',
    product_launch: 'Product Launch',
    investor_day: 'Investor Day',
    conference: 'Conference',
    macro: 'Macro Event',
    options_expiry: 'Options Expiry',
  };
  return labels[type];
}

/**
 * Per-type colour class (border + bg + text) for colour-coding the calendar.
 * Distinct hue per event type so the agenda and grid are scannable at a glance.
 */
export function eventTypeClass(type: EventType): string {
  const classes: Record<EventType, string> = {
    earnings: 'border-[#3b5bdb] bg-[#0d1530] text-[#8aa2ff]',
    ipo: 'border-[#7c3aed] bg-[#160f24] text-[#a78bfa]',
    product_launch: 'border-[#1d7f55] bg-[#0d251b] text-[#43d18b]',
    investor_day: 'border-[#854d0e] bg-[#2a1f0f] text-[#f8c46b]',
    conference: 'border-[#0e7490] bg-[#08222a] text-[#4fd1d9]',
    macro: 'border-[#9a6a1f] bg-[#2a1f0f] text-[#f3a33a]',
    options_expiry: 'border-[#475569] bg-[#11161d] text-[#94a3b8]',
  };
  return classes[type];
}

/** Solid dot colour per type for the month grid. */
export function eventTypeDot(type: EventType): string {
  const dots: Record<EventType, string> = {
    earnings: 'bg-[#8aa2ff]',
    ipo: 'bg-[#a78bfa]',
    product_launch: 'bg-[#43d18b]',
    investor_day: 'bg-[#f8c46b]',
    conference: 'bg-[#4fd1d9]',
    macro: 'bg-[#f3a33a]',
    options_expiry: 'bg-[#94a3b8]',
  };
  return dots[type];
}

/** Short badge label: ticker when present, else a type-based code. */
export function eventBadgeLabel(event: CalendarEvent): string {
  if (event.ticker) return event.ticker;
  const codes: Record<EventType, string> = {
    earnings: 'EARN',
    ipo: 'IPO',
    product_launch: 'LAUNCH',
    investor_day: 'INVDAY',
    conference: 'CONF',
    macro: 'MACRO',
    options_expiry: 'OPEX',
  };
  return codes[event.type];
}

/**
 * Get a tailwind colour class for importance badge.
 */
export function importanceClass(importance: EventImportance): string {
  const classes: Record<EventImportance, string> = {
    high: 'border-negative/40 bg-negative/10 text-negative',
    medium: 'border-accent/40 bg-accent/10 text-accent',
    low: 'border-line-strong bg-panel-deep text-ink-3',
  };
  return classes[importance];
}

/**
 * Get a tailwind colour class for event risk badge.
 */
export function eventRiskClass(risk: EventRisk): string {
  const classes: Record<EventRisk, string> = {
    elevated: 'border-negative/40 bg-negative/10 text-negative',
    moderate: 'border-accent/40 bg-accent/10 text-accent',
    low: 'border-line-strong bg-panel-deep text-ink-3',
  };
  return classes[risk];
}
