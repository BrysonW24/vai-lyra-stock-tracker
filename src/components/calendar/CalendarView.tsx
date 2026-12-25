'use client';

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, CalendarX, ChevronLeft, ChevronRight, HeartPulse } from 'lucide-react';
import type { SignalRow } from '@/types/scanner';
import {
  daysUntil,
  eventRiskForTicker,
  eventTypeLabel,
  eventRiskClass,
  groupEventsByDate,
  namesItsCompany,
  stillOnItsMarketDay,
  type CalendarEvent,
  type MarketDays,
  type EventType,
} from '@/lib/calendar';
import { CalendarEventDrawer } from '@/components/calendar/CalendarEventDrawer';
import { Action, GroupLabel, ListCard, Notice, PlainRow, SourceLine, TickerRow, kitChipClass, kitChipOnClass } from '@/components/ScreenKit';
import { ChoiceList, OpeningRow, Sheet } from '@/components/ScreenKitForms';
import { dayLabel, DEFAULT_DAY_ZONE } from '@/lib/local-day';
import { eventInZone } from './event-time';
import { KIND, MONTH_WORD, SHEET_ORDER, TYPES, companyRowLine, marketRowLine, readWords, type CalendarNames } from './words';
import { DataMark } from '@/components/phone/DataLabel';

import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';

interface CalendarViewProps {
  zone?: string;
  holdingSymbols?: string[];
  watchSymbols?: string[];
  ownSymbols?: string[];
  solo?: boolean;
  signals: SignalRow[];
  /** Each scanned name's company and group, for the line under its ticker. */
  names?: CalendarNames;
  /** Server-fetched set: the synced tables when configured, re-anchored sample otherwise. */
  events: CalendarEvent[];
  source: 'live' | 'sample';
  /** Latest stored source read for an event on the board (ISO). */
  updatedAt?: string | null;
  /** Server-computed ISO day so SSR and hydration agree on what "today" is. */
  todayIso: string;
  /** Each market's own today, server-computed with todayIso: a date-only US row stays until New York's day ends. */
  marketToday?: MarketDays;
  /** The stored calendar failed or is empty, and only the dates held in code are listed: an empty list is then not "nothing". */
  partial?: boolean;
  /** The held ABS dates cover the 30 days. Without them an empty Economy list says no date is held, not that nothing is due. */
  economyCovered?: boolean;
}

/** The kit's chip. These are not the kit's `Chips`, which presses one at a time: My names holds beside a kind. */
const chip = (on: boolean) => `inline-flex min-h-11 items-center rounded-full px-4 text-sm max-md:min-h-11 ${on ? kitChipOnClass : kitChipClass}`;

/** A swipe lands on the next Monday. Days without an event have no action. */
function WeekStrip({ today, events, selected, onSelect }: {
  today: string;
  events: CalendarEvent[];
  selected: string | null;
  onSelect: (day: string | null) => void;
}) {
  const start = Date.parse(today);
  const before = (new Date(start).getUTCDay() + 6) % 7;
  const days = new Set(events.map((event) => event.date));
  return (
    // One week in a card, as the render draws it, swiped to the next. On a very narrow screen the card gives up its sides, so seven 44px days still fit.
    <div aria-label="Weeks with upcoming events" role="group"
      className="terminal-panel no-scrollbar flex min-w-0 snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-panel py-[8px] max-[344px]:-mx-[12px] xl:hidden">
      {Array.from({ length: Math.ceil((30 + before) / 7) }, (_, week) => (
        <div key={week} className="grid w-full min-w-[308px] shrink-0 snap-start snap-always grid-cols-7 min-[360px]:px-[8px]">
          {Array.from({ length: 7 }, (_, index) => {
            const day = new Date(start + (week * 7 + index - before) * 86400000).toISOString().slice(0, 10);
            const on = (selected ?? today) === day;
            const hasEvents = days.has(day);
            return (
              <button key={day} type="button" aria-pressed={day === selected} aria-current={day === today ? 'date' : undefined}
                disabled={!hasEvents} aria-label={`${dayLabel(day)}${hasEvents ? ', events' : ''}`}
                onClick={() => onSelect(selected === day ? null : day)}
                className={`grid min-h-[58px] min-w-11 justify-items-center gap-[2px] rounded-control py-[5px] text-xs ${on ? 'bg-blue-tint font-semibold text-blue-info' : 'text-ink-3 enabled:hover:bg-panel'}`}>
                <span>{'MTWTFSS'[index]}</span>
                <span className={`font-mono text-body font-semibold leading-none ${on ? '' : 'text-ink'}`}>{Number(day.slice(-2))}</span>
                <span className={`h-[6px] w-[6px] rounded-full ${hasEvents ? 'bg-accent' : ''}`} />
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function CalendarView({ signals, names, events: allEvents, source, updatedAt, todayIso, marketToday, ownSymbols, solo, zone, holdingSymbols, watchSymbols, partial = false, economyCovered = true }: CalendarViewProps) {
  const [month, setMonth] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [filterType, setFilterType] = useState<string>('');
  const [showPortfolioOnly, setShowPortfolioOnly] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const today = new Date(todayIso + 'T00:00:00Z');
  const [local, setLocal] = useState<{ held: string[]; watched: string[] }>({ held: [], watched: [] });
  useEffect(() => {
    const wide = window.matchMedia?.('(min-width: 1280px)');
    if (!wide) return;
    const follow = () => setMonth(wide.matches);
    follow();
    wide.addEventListener?.('change', follow);
    return () => wide.removeEventListener?.('change', follow);
  }, []);
  useEffect(() => {
    if (!solo) return;
    const sync = () => setLocal({
      held: loadLocalHoldings().map((item) => item.symbol),
      watched: loadLocalWatchlist().map((item) => item.symbol),
    });
    sync();
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
    };
  }, [solo]);
  const held = solo ? local.held : holdingSymbols ?? [];
  const watched = solo ? local.watched : watchSymbols ?? [];
  const mine = new Set((solo ? [...held, ...watched] : ownSymbols ?? []).map((s) => s.toUpperCase()));
  const { events, times } = useMemo(() => {
    const placed = allEvents.map((event) => eventInZone(event, zone ?? DEFAULT_DAY_ZONE));
    return { events: placed.map((item) => item.event), times: new Map(placed.map(({ event, time }) => [event.id, time])) };
  }, [allEvents, zone]);
  // The next 30 days from the reader's today, plus a date-only row whose own market's day has not ended yet.
  const inWindow = (event: CalendarEvent) => {
    const days = daysUntil(event.date, today);
    return (days >= 0 || Boolean(marketToday && stillOnItsMarketDay(event, marketToday))) && days < 30;
  };
  // The scan's names, with the signals' own company as the fallback.
  const companies = useMemo<CalendarNames>(() => ({
    ...Object.fromEntries(signals.map((signal) => [signal.symbol, { company: signal.companyName }])),
    ...names,
  }), [signals, names]);
  // A row Lyra cannot name ("AIMUF Earnings", no company, no time) is left out everywhere: list, day strip and month.
  // A ticker the scan carries, or one of the reader's own, is always named.
  const known = new Set([...Object.keys(companies).map((symbol) => symbol.toUpperCase()), ...mine]);
  const listed = events.filter((event) => namesItsCompany(event, known));
  const filtered = listed.filter((event) => {
    if (filterType && event.type !== filterType) return false;
    if (showPortfolioOnly && event.ticker && !mine.has(event.ticker.toUpperCase())) return false;
    return inWindow(event);
  });
  const shown = selectedDay ? filtered.filter((event) => event.date === selectedDay) : filtered;
  // "Nothing in the next 30 days" is only true of the whole window. A type, a day or My names with nothing says so about itself.
  const windowHasEvents = listed.some(inWindow);
  const typeWord = filterType ? (TYPES[filterType as EventType] ?? 'events').toLowerCase() : 'events';
  // My names with nothing, while other names have dates of the same kind: empty for the reader's names, not for the market.
  const othersHave = showPortfolioOnly && listed.some((event) => (!filterType || event.type === filterType) && inWindow(event));
  // My names alone with nothing, as the render draws "Nothing coming": its words, and Show all events.
  const mineAlone = othersHave && !filterType;
  // Economy alone with nothing is "nothing due" only when Lyra holds every date it would list.
  const economyAlone = filterType === 'macro' && !othersHave;
  const emptyLine = selectedDay
    ? 'Nothing on this date'
    : partial
      ? `No ${typeWord} to show`
    : economyAlone
      ? economyCovered ? 'Nothing due in the next 30 days' : 'No economy dates held for all of the next 30 days'
    : mineAlone
      ? 'Nothing in the next 30 days'
      : othersHave
        ? `No ${typeWord} for your names in the next 30 days`
        : filterType && windowHasEvents && !showPortfolioOnly
          ? `No ${typeWord} in the next 30 days`
          : 'Nothing in the next 30 days';
  const emptySecond = selectedDay || partial ? undefined
    : economyAlone && !economyCovered ? 'The ABS dates Lyra holds stop before then.'
    : mineAlone ? 'None of your names has a dated event.'
      : othersHave ? `Other names have ${typeWord} in this window.`
        : showPortfolioOnly ? 'No matching events for your names or the wider market.'
          : filterType && windowHasEvents ? 'Other event types have events in this window.' : undefined;
  // Warnings use only visible, confirmed events. A made-up date cannot raise a warning.
  const risks = (source === 'sample' ? [] : signals).flatMap((signal) => {
    if (signal.sample) return [];
    const risk = eventRiskForTicker(signal.symbol, signals, shown, today);
    if (risk === 'low') return [];
    const next = shown.find((event) => event.ticker === signal.symbol && event.importance === (risk === 'elevated' ? 'high' : 'medium'));
    return next ? [{ symbol: signal.symbol, risk, days: daysUntil(next.date, today) }] : [];
  }).sort((a, b) => a.risk.localeCompare(b.risk) || a.days - b.days);
  function choose(type: string) {
    setFilterType(type);
    setSelectedDay(null);
  }
  function clear() {
    choose('');
    setShowPortfolioOnly(false);
  }
  const active = selectedEvent?.ticker?.toUpperCase();
  const advanced = filterType && !['earnings', 'macro', 'ipo'].includes(filterType);

  return (
    <div className="grid min-w-0 grid-cols-1 gap-[12px]">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Calendar filters">
        <button type="button" className={chip(!showPortfolioOnly && !filterType)} aria-pressed={!showPortfolioOnly && !filterType} onClick={clear}>All</button>
        <button type="button" className={chip(showPortfolioOnly)} aria-pressed={showPortfolioOnly}
          onClick={() => { setSelectedDay(null); setShowPortfolioOnly(!showPortfolioOnly); }}>My names</button>
        {(['earnings', 'macro', 'ipo'] as const).map((type) => (
          <button key={type} type="button" className={chip(filterType === type)} aria-pressed={filterType === type}
            onClick={() => choose(filterType === type ? '' : type)}>{TYPES[type]}</button>
        ))}
        <button type="button" className={chip(!!advanced)} aria-haspopup="dialog" aria-pressed={!!advanced} onClick={() => setTypesOpen(true)}>
          {advanced ? TYPES[filterType as EventType] : 'More'}
        </button>
      </div>
      <Sheet open={typesOpen} title="Show" onClose={() => setTypesOpen(false)}>
        <ChoiceList
          label="Event type"
          mark="check"
          value={filterType || 'all'}
          onChange={(next) => choose(next === 'all' ? '' : next)}
          choices={[{ value: 'all', label: 'All event types' }, ...SHEET_ORDER.map((type) => ({ value: type as string, label: TYPES[type] }))]}
        />
        <div className="mt-[12px] space-y-[8px]">
          {/* Not in the render: the month grid on a phone, one tap deeper. From 1280 it is always beside the list. */}
          <div className="xl:hidden">
            <Action quiet wide onClick={() => { setMonth(!month); setSelectedDay(null); setTypesOpen(false); }}>{month ? 'Week view' : 'Month view'}</Action>
          </div>
          <Action wide onClick={() => setTypesOpen(false)}>Done</Action>
        </div>
      </Sheet>
      {!month && <WeekStrip today={todayIso} events={filtered} selected={selectedDay} onSelect={setSelectedDay} />}
      {selectedDay && <button type="button" onClick={() => setSelectedDay(null)} className="min-h-11 justify-self-start text-sub text-blue-info">Show all dates</button>}
      {month && <button type="button" onClick={() => setMonth(false)} className="min-h-11 justify-self-start text-sub text-blue-info xl:hidden">Back to the week view</button>}
      {/* The demo tour's dates are made up: said once above them, and again on every row. */}
      {source === 'sample' && <p className="flex"><DataMark kind="sample" /></p>}
      <div className={`grid min-w-0 items-start gap-[12px] ${month ? 'xl:grid-cols-[minmax(560px,1.25fr)_minmax(0,1fr)]' : ''}`}>
        {month && <MonthCalendar events={filtered} source={source} todayIso={todayIso} onSelectEvent={setSelectedEvent} />}
        <div className={`min-w-0 space-y-[12px] ${month ? 'max-xl:hidden' : ''}`}>
          {!shown.length && (
            <>
              <Notice icon={CalendarX} headline={emptyLine} lines={emptySecond ? [emptySecond] : undefined} />
              {/* With a kind chosen too, Show all names keeps the kind. */}
              {!selectedDay && othersHave && !mineAlone
                ? <Action quiet wide onClick={() => setShowPortfolioOnly(false)}>Show all names</Action>
                : (showPortfolioOnly || filterType || selectedDay) && <Action quiet wide onClick={clear}>Show all events</Action>}
            </>
          )}
          {groupEventsByDate(shown).map(({ date, events: dayEvents }) => (
            // The day's name above its card, as the render draws it, with 8px more over each day after the first.
            <div key={date} className="space-y-[12px] [&:not(:first-child)]:pt-[8px]">
              <GroupLabel>{dayLabel(date)}</GroupLabel>
              <ListCard label={dayLabel(date)}>
                {dayEvents.map((event) => {
                  const time = times.get(event.id) ?? undefined;
                  const open = () => setSelectedEvent(event);
                  const sample = source === 'sample';
                  return event.ticker ? (
                    <TickerRow key={event.id} symbol={event.ticker} company={companyRowLine(event, companies)} value={KIND[event.type]} sub={time} onOpen={open}
                      note={sample ? <DataMark kind="sample" /> : undefined} />
                  ) : (
                    <PlainRow key={event.id} name={event.title} second={`${sample ? 'Sample · ' : ''}${marketRowLine(event)}`} value={time ?? (event.type === 'options_expiry' ? 'All day' : undefined)}
                      icon={event.type === 'macro' ? HeartPulse : CalendarDays} group={event.type === 'macro' ? 'research' : 'discover'} onClick={open} />
                  );
                })}
              </ListCard>
            </div>
          ))}
        </div>
      </div>
      {/* Not in the render: which scored names have a date close by, one tap deeper. */}
      {risks.length > 0 && (
        <ListCard label="More about these dates">
          <OpeningRow name="Event Risk Alert" second={risks.length === 1 ? '1 active setup has an event within 7 days' : `${risks.length} active setups have an event within 7 days`}>
            <p className="text-xs text-ink-2">Active setups with upcoming high or medium importance events within 7 days</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {risks.map(({ symbol, risk, days }) => (
                <div key={symbol} className={`rounded-cell border px-2 py-1 font-mono text-xs ${eventRiskClass(risk)}`}>
                  <span className="font-semibold">{symbol}</span><span className="ml-2">in {days}d</span>
                </div>
              ))}
            </div>
          </OpeningRow>
        </ListCard>
      )}
      <SourceLine words={source === 'sample' ? 'Sample set - not live events' : readWords(shown, updatedAt, zone ?? DEFAULT_DAY_ZONE)} />
      <CalendarEventDrawer event={selectedEvent} names={companies} signals={signals} events={events} source={source} todayIso={todayIso} marketToday={marketToday}
        time={selectedEvent && times.get(selectedEvent.id)} held={!!active && held.includes(active)} watched={!!active && watched.includes(active)}
        onClose={() => setSelectedEvent(null)} />
    </div>
  );
}

const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

/**
 * Simple month grid with event dots.
 */
function MonthCalendar({
  events,
  source,
  todayIso,
  onSelectEvent,
}: {
  events: CalendarEvent[];
  source: 'live' | 'sample';
  todayIso: string;
  onSelectEvent: (event: CalendarEvent) => void;
}) {
  const MIN_OFFSET = 0;
  const last = new Date(Date.parse(todayIso) + 29 * 86400000);
  const MAX_OFFSET = (last.getUTCFullYear() - Number(todayIso.slice(0, 4))) * 12 + last.getUTCMonth() + 1 - Number(todayIso.slice(5, 7));
  const [monthOffset, setMonthOffset] = useState(0);
  // A day shows two events; "+N more" opens the rest of that day in its cell.
  const [openDay, setOpenDay] = useState<string | null>(null);

  // Parse the ISO day into LOCAL year/month/day components: local getters on a
  // UTC-midnight instant put the today-highlight on yesterday's cell for every user
  // west of UTC, contradicting the agenda's 'Today' label on the same page.
  const [todayYear, todayMonthOneBased, todayDay] = todayIso.split('-').map(Number);
  const viewDate = new Date(todayYear, todayMonthOneBased - 1 + monthOffset, 1);
  const currentMonth = viewDate.getMonth();
  const currentYear = viewDate.getFullYear();

  // Get all days in the displayed month
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  // The week starts on Monday, as the week strip's does.
  const firstDayOfMonth = (new Date(currentYear, currentMonth, 1).getDay() + 6) % 7;

  // Create event map by date
  const eventsByDate = new Map<string, typeof events>();
  for (const event of events) {
    const key = event.date;
    if (!eventsByDate.has(key)) {
      eventsByDate.set(key, []);
    }
    eventsByDate.get(key)!.push(event);
  }

  const monthLabel = new Date(currentYear, currentMonth, 1).toLocaleDateString('en-AU', {
    month: 'long',
    year: 'numeric',
  });

  const days: (number | null)[] = Array(firstDayOfMonth).fill(null);
  for (let i = 1; i <= daysInMonth; i++) {
    days.push(i);
  }

  return (
    // The week strip's parts, a month of them: the day's number, today in the blue tint, the amber dot on an event.
    <section aria-label={`${monthLabel}, by day`} className="terminal-panel min-w-0 overflow-hidden rounded-panel">
      <div className="flex items-center justify-between gap-2 px-[14px] pt-[8px]">
        <h2 className="flex min-w-0 items-center gap-2 text-body font-semibold text-ink">
          {monthLabel}
          {source === 'sample' && (
            <DataMark kind="sample" />
          )}
        </h2>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMonthOffset((o) => Math.max(MIN_OFFSET, o - 1))}
            disabled={monthOffset <= MIN_OFFSET}
            aria-label="Previous month"
            className="grid h-11 w-11 place-items-center rounded-control text-ink-2 transition hover:bg-panel hover:text-ink disabled:opacity-30 md:h-7 md:w-7 md:min-h-11 md:min-w-11"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            onClick={() => setMonthOffset((o) => Math.min(MAX_OFFSET, o + 1))}
            disabled={monthOffset >= MAX_OFFSET}
            aria-label="Next month"
            className="grid h-11 w-11 place-items-center rounded-control text-ink-2 transition hover:bg-panel hover:text-ink disabled:opacity-30 md:h-7 md:w-7 md:min-h-11 md:min-w-11"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto px-[8px] pb-[8px]">
        <table className="w-full min-w-[560px] table-fixed text-xs xl:min-w-0">
          <thead className="text-ink-3">
            <tr>
              {WEEK_DAYS.map((day) => (
                // The whole day's name is the label. Not a hidden span: one in a column scrolled out of the card makes a phone's page slide.
                <th key={day} scope="col" abbr={day} aria-label={day} className="py-[5px] font-normal">{day[0]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array(Math.ceil(days.length / 7))
              .fill(null)
              .map((_, weekIndex) => (
                <tr key={weekIndex}>
                  {days.slice(weekIndex * 7, (weekIndex + 1) * 7).map((day, dayIndex) => {
                    const dateStr =
                      day === null
                        ? null
                        : `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                    const dayEvents = dateStr ? eventsByDate.get(dateStr) : undefined;
                    const isToday =
                      day === todayDay && currentMonth === todayMonthOneBased - 1 && currentYear === todayYear;

                    return (
                      <td key={dayIndex} aria-current={isToday ? 'date' : undefined} className="border-t border-line p-[1px] align-top">
                        {day && (
                          <div className={`min-h-[58px] rounded-control px-[1px] py-[5px] ${isToday ? 'bg-blue-tint' : ''}`}>
                            <div className={`px-[6px] font-mono text-body font-semibold leading-none ${isToday ? 'text-blue-info' : 'text-ink'}`}>
                              {day}
                            </div>
                            {dayEvents && dayEvents.length > 0 && (
                              <div className="mt-1 space-y-[2px]">
                                {(openDay === dateStr ? dayEvents : dayEvents.slice(0, 2)).map((event) => (
                                  <button
                                    type="button"
                                    key={event.id}
                                    onClick={() => onSelectEvent(event)}
                                    className="flex min-h-7 w-full min-w-0 items-center gap-1 rounded-control px-1 py-0.5 text-left text-xs font-semibold text-ink transition hover:bg-panel max-md:min-h-11 max-md:px-2 max-md:text-xs pointer-coarse:min-h-11"
                                    title={`${event.title} - ${eventTypeLabel(event.type)}`}
                                  >
                                    <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-accent" />
                                    <span className="truncate">{event.ticker ?? MONTH_WORD[event.type]}</span>
                                  </button>
                                ))}
                                {dayEvents.length > 2 && (
                                  <button
                                    type="button"
                                    aria-expanded={openDay === dateStr}
                                    onClick={() => setOpenDay(openDay === dateStr ? null : dateStr)}
                                    className="flex min-h-7 w-full items-center rounded-control px-1 text-left text-xs text-ink-3 transition hover:text-ink max-md:min-h-11 max-md:px-2 max-md:text-xs pointer-coarse:min-h-11"
                                  >
                                    {openDay === dateStr ? 'Show fewer' : `+${dayEvents.length - 2} more`}
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
