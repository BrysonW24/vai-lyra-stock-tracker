'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { getUsage, clearUsage } from '@/lib/usage-store';
import { summarizeUsage, type UsageSummary } from '@/lib/usage';
import { Action, EmptyState, HeadlineFigure, ListCard, PlainRow, SourceLine, TextAction } from '@/components/ScreenKit';
import { ConfirmSheet, PageHeader } from '@/components/ScreenKitForms';

/**
 * Your activity - a private mirror of how you use Lyra: time on the app, sessions, questions asked, and
 * the pages you open most. All from this browser's storage; nothing leaves the device. Drawn as
 * account-usage.html: one figure, four rows, one list with bars, and Clear behind a sheet. Renders a
 * skeleton until mounted, so the server and the browser never disagree about local storage.
 */

function fmtDuration(totalMs: number): string {
  const min = Math.round(totalMs / 60000);
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** The average session in whole minutes; a real session that rounds to nothing reads "Under 1 min", not "0 min". */
function averageWords(sessions: number, minutes: number): string {
  const whole = Math.round(minutes);
  if (sessions > 0 && whole === 0) return 'Under 1 min';
  return `${whole} min`;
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

export function UsageDashboard() {
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [all, setAll] = useState(false);

  useEffect(() => {
    setSummary(summarizeUsage(getUsage()));
  }, []);

  const onClear = () => {
    clearUsage();
    setSummary(summarizeUsage(getUsage()));
    setConfirming(false);
    setAll(false);
  };

  const header = <PageHeader title="Your activity" sub="Counted on this device" backHref="/account" />;
  const source = <SourceLine words="Kept in this browser, never sent" />;

  if (!summary) {
    return (
      <div className="mx-auto max-w-xl space-y-[12px]">
        {header}
        <div className="terminal-panel h-40 animate-pulse rounded-panel" aria-hidden />
      </div>
    );
  }

  const empty = summary.sessions === 0 && summary.surfaces.length === 0;
  if (empty) {
    return (
      <div className="mx-auto max-w-xl space-y-[12px]">
        {header}
        <section aria-label="No activity yet" className="terminal-panel rounded-panel">
          <EmptyState icon={Sparkles} line="No activity yet" action={<Action href="/">Go to Home</Action>} />
        </section>
        {source}
      </div>
    );
  }

  const since = sinceLabel(summary.firstSeen);
  const tooLongBefore = summary.timesTooLongBefore ? sinceLabel(summary.timesTooLongBefore) : null;
  const top = summary.surfaces[0]?.visits ?? 0;
  const shown = all ? summary.surfaces : summary.surfaces.slice(0, FIRST);
  const pageRow = (s: { label: string; visits: number }, index: number) => (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-sm font-semibold text-ink">{s.label}</span>
        <span className="shrink-0 font-mono text-sm tabular-nums text-ink-2">
          {s.visits}
          {index === 0 ? ` visit${s.visits === 1 ? '' : 's'}` : ''}
        </span>
      </span>
      <span aria-hidden className="mt-[6px] block h-[6px] overflow-hidden rounded-full bg-line">
        <span className="block h-full rounded-full bg-blue-info" style={{ width: `${top > 0 ? Math.max(3, Math.round((s.visits / top) * 100)) : 0}%` }} />
      </span>
    </>
  );

  return (
    <div className="mx-auto max-w-xl space-y-[12px]">
      {header}

      <section aria-label="Time on Lyra" className="terminal-panel rounded-panel p-4">
        <HeadlineFigure
          label="Time on Lyra"
          value={fmtDuration(summary.totalMs)}
          note={since ? `Since ${since}, on this device` : 'On this device'}
        />
        {/* Before the active-time clock, hidden and idle stretches counted too; old counts are kept as they are. */}
        {tooLongBefore ? <p className="mt-2 text-sub text-ink-2">{`Times before ${tooLongBefore} may be too long.`}</p> : null}
      </section>

      <ListCard label="Your counts">
        <PlainRow name="Sessions" value={String(summary.sessions)} second={`${summary.activeDays} active day${summary.activeDays === 1 ? '' : 's'}`} />
        {/* Whole minutes, as account-usage.html shows them; the stored figure keeps its decimal. */}
        <PlainRow name="Average session" value={averageWords(summary.sessions, summary.avgSessionMinutes)} />
        <PlainRow name="Questions asked" value={String(summary.aiRequests)} />
        <PlainRow name="Pages used" value={String(summary.surfacesUsed)} />
      </ListCard>

      <section aria-label="Pages you use most" className="terminal-panel rounded-panel px-4">
        <h2 className="-mx-4 px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">Pages you use most</h2>
        <ul>
          {shown.map((s, index) => (
            <li key={s.surface} className="border-b border-line last:border-b-0">
              {NO_PAGE.has(s.surface) ? (
                <div className="block min-h-11 py-[10px]">{pageRow(s, index)}</div>
              ) : (
                <Link href={SECTION_HOME[s.surface] ?? s.surface} className="block min-h-11 py-[10px] transition hover:bg-panel">
                  {pageRow(s, index)}
                </Link>
              )}
            </li>
          ))}
        </ul>
        {summary.surfaces.length > FIRST ? (
          <div className="border-t border-line">
            <TextAction label={all ? 'Show fewer' : `See all ${summary.surfaces.length}`} onClick={() => setAll((open) => !open)} />
          </div>
        ) : null}
      </section>

      <Action quiet wide onClick={() => setConfirming(true)}>
        Clear my activity
      </Action>

      {source}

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
