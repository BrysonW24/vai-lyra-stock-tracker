'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Clock } from 'lucide-react';
import { getUsage, clearUsage, usageReadable } from '@/lib/usage-store';
import { openedDays, summarizeUsage } from '@/lib/usage';
import { Action, EmptyState, HeadlineFigure, SourceLine, TextAction } from '@/components/ScreenKit';
import { ConfirmSheet, PageHeader } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';

/**
 * Your activity - a private mirror of how you use Lyra: time on the app, sessions, questions asked, and
 * the pages you open most. All from this browser's storage; nothing leaves the device. Drawn as
 * account-usage-v3.html: one figure over a dot for each day, four tiles, one list with bars, and Clear
 * behind a sheet. Renders outlines until mounted, so the server and the browser never disagree about local storage.
 */

function fmtDuration(totalMs: number): string {
  const min = Math.round(totalMs / 60000);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** The average session in whole minutes; a real session that rounds to nothing reads "Under 1m", not "0m". */
function averageWords(sessions: number, minutes: number): string {
  const whole = Math.round(minutes);
  if (sessions > 0 && whole === 0) return 'Under 1m';
  return `${whole}m`;
}

/** Usage records the first path segment; these two have no page of their own. */
const SECTION_HOME: Record<string, string> = { '/auth': '/auth/login' };
/** One row for every company page: there is no page of its own to open, so the row is not a link (it used to open Today's scan). */
const NO_PAGE = new Set(['/tickers']);

/** The list shows this many pages until "See all" opens the rest. */
const FIRST = 4;

const sinceLabel = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
};

/** A yyyy-mm-dd day as "3 Dec". It is already a day, so it is read and written in one fixed zone. */
const dayLabel = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** A phone is one column; a laptop has your time on the left and the pages on the right. */
const PAGE = 'mx-auto max-w-xl space-y-[12px] xl:max-w-[960px]';

/** What this browser has counted, and the days it was counted on. */
function readUsage() {
  const record = getUsage();
  return { summary: summarizeUsage(record), days: openedDays(record, new Date().toISOString()), unread: !usageReadable() };
}

/** One dot a day, filled on a day Lyra was opened and hollow on one it was not, with both ends dated. */
function DaysOpened({ days }: { days: { day: string; opened: boolean }[] }) {
  const first = days[0];
  if (!first) return null;
  const opened = days.filter((item) => item.opened).length;
  return (
    <div className="mt-[12px]">
      <div aria-hidden className="flex flex-wrap gap-[4px]">
        {days.map((item) => (
          <span key={item.day} data-day={item.day} data-opened={item.opened} className={`h-[10px] w-[10px] rounded-full ${item.opened ? 'bg-ink-2' : 'border-2 border-line-strong'}`} />
        ))}
      </div>
      <p className="mt-[6px] flex justify-between gap-[8px] text-small text-ink-3">
        {days.length > 1 ? <span>{dayLabel(first.day)}</span> : null}
        <span>{`Opened on ${opened} of ${days.length} ${days.length === 1 ? 'day' : 'days'}`}</span>
        <span>Today</span>
      </p>
    </div>
  );
}

export function UsageDashboard() {
  const [read, setRead] = useState<ReturnType<typeof readUsage> | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [all, setAll] = useState(false);

  useEffect(() => {
    setRead(readUsage());
  }, []);

  const onClear = () => {
    clearUsage();
    setRead(readUsage());
    setConfirming(false);
    setAll(false);
  };

  const header = <PageHeader title="Your activity" sub="Counted on this device" backHref="/account" />;
  const source = <SourceLine words="Kept in this browser, never sent" />;

  if (!read) {
    return (
      <div className={PAGE}>
        {header}
        <div aria-hidden data-outline className="grid gap-[12px] xl:grid-cols-2 xl:items-start xl:gap-x-[16px]">
          <div className="grid gap-[12px]">
            <div className="terminal-panel grid gap-[12px] rounded-panel p-[16px]">
              <span className={`block h-[16px] w-[30%] ${SKELETON}`} />
              <span className={`block h-[40px] w-[40%] ${SKELETON}`} />
              <span className={`block h-[16px] w-[60%] ${SKELETON}`} />
              <span className={`block h-[12px] w-full ${SKELETON}`} />
            </div>
            <div className="grid grid-cols-2 gap-[8px]">
              {[0, 1, 2, 3].map((place) => <span key={place} className={`block h-[48px] ${SKELETON}`} />)}
            </div>
          </div>
          <div className="terminal-panel grid gap-[12px] rounded-panel p-[16px]">
            <span className={`block h-[20px] w-[50%] ${SKELETON}`} />
            {[0, 1, 2, 3].map((place) => <span key={place} className={`block h-[32px] ${SKELETON}`} />)}
          </div>
        </div>
      </div>
    );
  }

  const { summary, days } = read;
  // A record that could not be read is not a record with nothing in it: it says so, and offers another try.
  if (read.unread) {
    return (
      <div className="mx-auto max-w-xl space-y-[12px]">
        {header}
        <section aria-label="Your activity could not be read" className="terminal-panel rounded-panel">
          <EmptyState icon={Clock} line="Your activity could not be read" second="What this browser keeps did not open." action={<Action onClick={() => setRead(readUsage())}>Try again</Action>} />
        </section>
        {source}
      </div>
    );
  }
  const empty = summary.sessions === 0 && summary.surfaces.length === 0;
  if (empty) {
    return (
      <div className="mx-auto max-w-xl space-y-[12px]">
        {header}
        <section aria-label="No activity yet" className="terminal-panel rounded-panel">
          <EmptyState icon={Clock} line="No activity yet" action={<Action href="/">Go to Home</Action>} />
        </section>
        {source}
      </div>
    );
  }

  const since = sinceLabel(summary.firstSeen);
  const tooLongBefore = summary.timesTooLongBefore ? sinceLabel(summary.timesTooLongBefore) : null;
  const top = summary.surfaces[0]?.visits ?? 0;
  const shown = all ? summary.surfaces : summary.surfaces.slice(0, FIRST);
  const pageRow = (s: { label: string; visits: number }) => (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-sm font-semibold text-ink">{s.label}</span>
        <span className="shrink-0 font-mono text-sm tabular-nums text-ink-2">
          {`${s.visits} visit${s.visits === 1 ? '' : 's'}`}
        </span>
      </span>
      {/* The drawn meter: 8px tall on the well, 6px under the name. Grey, since a colour here would mean a holding. */}
      <span aria-hidden className="mt-[6px] block h-[8px] overflow-hidden rounded-full bg-well">
        <span className="block h-full rounded-full bg-ink-3" style={{ width: `${top > 0 ? Math.max(3, Math.round((s.visits / top) * 100)) : 0}%` }} />
      </span>
    </>
  );

  return (
    <div className={PAGE}>
      {header}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-[12px] xl:grid-cols-2 xl:grid-rows-[auto_1fr] xl:gap-x-[16px]">
        <div className="grid gap-[12px]">
          <section aria-label="Time on Lyra" className="terminal-panel rounded-panel p-4">
            <HeadlineFigure
              label="Time on Lyra"
              value={fmtDuration(summary.totalMs)}
              note={since ? `Since ${since}, on this device` : 'On this device'}
            />
            {/* Before the active-time clock, hidden and idle stretches counted too; old counts are kept as they are. */}
            {tooLongBefore ? <p className="mt-2 text-sub text-ink-2">{`Times before ${tooLongBefore} may be too long.`}</p> : null}
            {days ? <DaysOpened days={days} /> : null}
          </section>

          <section aria-label="Your counts">
            <ul className="grid grid-cols-2 gap-[8px]">
              {[
                { name: 'Sessions', value: String(summary.sessions) },
                { name: 'Average session', value: averageWords(summary.sessions, summary.avgSessionMinutes) },
                { name: 'Questions asked', value: String(summary.aiRequests) },
                { name: 'Pages used', value: String(summary.surfacesUsed) },
              ].map(({ name, value }) => (
                <li key={name} className="terminal-panel flex flex-wrap items-center justify-between gap-x-[8px] rounded-card p-[12px]">
                  <span className="text-small text-ink-3">{name}</span>
                  <span className="whitespace-nowrap font-mono text-body font-bold tabular-nums text-ink">{value}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section aria-label="Pages you use most" className="terminal-panel rounded-panel px-4 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:self-start">
          <h2 className="-mx-4 px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">Pages you use most</h2>
          <ul>
            {shown.map((s) => (
              <li key={s.surface} className="border-b border-line last:border-b-0">
                {NO_PAGE.has(s.surface) ? (
                  <div className="block min-h-[52px] py-[8px]">{pageRow(s)}</div>
                ) : (
                  <Link href={SECTION_HOME[s.surface] ?? s.surface} className="block min-h-[52px] py-[8px] transition hover:bg-panel">
                    {pageRow(s)}
                  </Link>
                )}
              </li>
            ))}
          </ul>
          {summary.surfaces.length > FIRST ? (
            <div>
              <TextAction label={all ? 'Show fewer' : `See all ${summary.surfaces.length}`} onClick={() => setAll((open) => !open)} />
            </div>
          ) : null}
        </section>

        <div className="grid content-start gap-[12px]">
          <Action quiet wide onClick={() => setConfirming(true)}>
            Clear my activity
          </Action>

          {source}
        </div>
      </div>

      <ConfirmSheet
        open={confirming}
        title="Clear your activity?"
        loss="The counts start again from zero."
        lines={['Your holdings and watchlist are not touched.']}
        confirmLabel="Clear my activity"
        onConfirm={onClear}
        onClose={() => setConfirming(false)}
      />
    </div>
  );
}
