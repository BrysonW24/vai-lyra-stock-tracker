'use client';

import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { DayMarkLine } from '@/components/DayMark';
import { Action, ICON, Notice, Tag } from '@/components/ScreenKit';
import { TickerLogo } from '@/components/TickerLogo';
import { TryAgain } from '@/components/TryAgain';
import { dayLabel } from '@/lib/local-day';

const DAY_MS = 86_400_000;
/** Rows shown before "Show all". */
const FIRST = 5;

export interface NewItem {
  id: string;
  symbol: string;
  companyName: string;
  /** The day it became new, YYYY-MM-DD. */
  day: string;
  title: string;
  second: string;
  value?: string;
  /** What a screen reader hears for the mark: "New, signed Tue 22 Dec". */
  heard: string;
}

/** Every calendar day from `since` to `to`, both ends in. They are plain days, so no zone moves them. */
function daysBetween(since: string, to: string): string[] {
  const days: string[] = [];
  for (let at = Date.parse(since); at <= Date.parse(to); at += DAY_MS) days.push(new Date(at).toISOString().slice(0, 10));
  return days;
}

/** The days Home counted, each name on its own day. Two days are 34px apart on a 320 phone, so names never go side by side: one is drawn, with "+1" over it for each other. */
function WeekLine({ since, to, items }: { since: string; to: string; items: NewItem[] }) {
  const days = daysBetween(since, to);
  const on = days.map((day) => [...new Map(items.filter((item) => item.day === day).map((item) => [item.symbol, item])).values()]);
  const stacked = on.some((names) => names.length > 1);
  const said = [
    `${dayLabel(since)} to ${dayLabel(to)}`,
    ...days.flatMap((day, index) => (on[index]!.length ? [`${dayLabel(day)}: ${on[index]!.map((item) => item.symbol).join(', ')}`] : [])),
  ].join('; ');
  return (
    <div role="img" aria-label={said} data-week-line className={`relative mx-[24px] mb-[52px] mt-[8px] border-b-2 border-line-strong ${stacked ? 'h-[58px]' : items.length ? 'h-[34px]' : 'h-[12px]'}`}>
      {days.map((day, index) => {
        const names = on[index]!;
        const [weekday, number] = dayLabel(day).split(' ');
        const left = `${(index / Math.max(1, days.length - 1)) * 100}%`;
        return (
          <span key={day}>
            {names.length ? (
              <span className="absolute bottom-[-6px] grid -translate-x-1/2 justify-items-center gap-[2px]" style={{ left }}>
                {names.length > 1 ? <Tag kind="plain">{`+${names.length - 1}`}</Tag> : null}
                <TickerLogo symbol={names[0]!.symbol} companyName={names[0]!.companyName} size={28} drawn />
              </span>
            ) : null}
            <span className={`absolute top-full mt-[8px] grid -translate-x-1/2 justify-items-center whitespace-nowrap text-small leading-[1.35] ${names.length ? 'font-semibold text-ink' : 'text-ink-3'}`} style={{ left }}>
              <span className="min-h-[1lh]">{names.length || index === 0 || index === days.length - 1 ? weekday : ''}</span>
              <span>{number}</span>
            </span>
          </span>
        );
      })}
    </div>
  );
}

/**
 * "New this week" at the top of the page a count on Home opens (marks-from-home-v3.html): the count, the days it covers
 * with each name on its day, then a row each. One card for every such page. `items` is null when the read failed, which
 * is never shown as none.
 */
export function NewThisWeekCard({ since, to, items, line, none, failed, foot, onOpen }: {
  since: string;
  to: string;
  items: NewItem[] | null;
  /** "2 signed since Thu 17 Dec" */
  line: string;
  /** What was looked at and not found, under "None since Thu 17 Dec". */
  none: string;
  /** "This week's contracts did not load" */
  failed: string;
  /** What the list leaves out, and its source with the time it was read. */
  foot?: ReactNode;
  onOpen: (id: string) => void;
}) {
  const [all, setAll] = useState(false);
  return (
    <section aria-label="New this week" data-week-card className="terminal-panel rounded-panel">
      <h2 className="px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">New this week</h2>
      {items === null ? (
        <div className="grid gap-[12px] px-[16px] pb-[16px] pt-[4px]">
          <Notice kind="trouble" headline={failed} lines={['Lyra cannot say if there are any.']} />
          <TryAgain />
        </div>
      ) : (
        <>
          {items.length ? <p className="px-[16px] text-sub text-ink-2">{line}</p> : (
            <p className="px-[16px] text-sub text-ink-2">
              <b className="block text-body font-semibold text-ink">None since {dayLabel(since)}</b>
              {none}
            </p>
          )}
          <WeekLine since={since} to={to} items={items} />
          {items.length ? (
            <ul className="divide-y divide-line border-t border-line px-[16px]">
              {items.slice(0, all ? undefined : FIRST).map((item) => (
                <li key={item.id}>
                  <button type="button" data-award={item.id} onClick={() => onOpen(item.id)} className="flex min-h-11 w-full flex-wrap items-center gap-x-[10px] gap-y-[6px] py-[12px] text-left hover:bg-well">
                    <TickerLogo symbol={item.symbol} companyName={item.companyName} size={36} drawn />
                    <span className="min-w-0 flex-1 break-words">
                      <span className="line-clamp-2 text-body font-semibold leading-tight text-ink">{item.title}</span>
                      <span className="mt-1 block text-xs text-ink-3">{item.second}</span>
                    </span>
                    {item.value ? <span className="max-w-[36%] break-words text-right font-mono text-body font-semibold text-ink">{item.value}</span> : null}
                    <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
                    <DayMarkLine word="New" day={item.day} heard={item.heard} />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {items.length > FIRST ? <div className="px-[16px] pb-[12px]"><Action quiet wide onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${items.length} new`}</Action></div> : null}
          {foot ? <p className={`mx-[16px] pb-[12px] pt-[8px] text-xs leading-relaxed text-ink-3 ${items.length ? 'border-t border-line' : ''}`}>{foot}</p> : null}
        </>
      )}
    </section>
  );
}
