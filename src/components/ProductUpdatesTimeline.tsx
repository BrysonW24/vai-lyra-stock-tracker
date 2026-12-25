'use client';

import { useMemo, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { ICON, Tag } from '@/components/ScreenKit';
import { AgainstIndexChart } from '@/components/ScreenKitCharts';
import { SpanSwitch, TextField } from '@/components/ScreenKitForms';
import { APP_VERSION, RELEASES } from '@/lib/version';
import { updatesByWeek } from '@/lib/release-pace';
import { readerReleases, type ReaderRelease } from '@/lib/release-reader';

/** What a reader sees: no train names, row numbers, PR numbers or CI items (row 438). */
const READER_RELEASES = readerReleases(RELEASES);
const WEEKS = updatesByWeek(READER_RELEASES);

/**
 * The single, authoritative product-updates timeline - generated straight from RELEASES in
 * src/lib/version.ts, so it can never drift from what actually shipped. This replaces the old
 * two-surface setup (a version list + a separate, hand-maintained feed that had gone stale) with one
 * source of truth.
 *
 * As learn-whats-new-v3.html draws it: the newest release in a card of its own, open on its notes; how many
 * updates came each week as a line; then the ones before it as closed rows and "Show older" with how many
 * more. A row opens on tap. The search the render does not draw is one tap deeper: it comes with the older
 * releases.
 */
/** The page opens on this many releases, the newest one included; the rest are behind "Show older" (audit v5, A10). */
const LATEST = 5;
/** How many older releases each press of "Show older" adds. */
const STEP = 25;

/**
 * "2026-12-13" reads "13 Dec". A release from an earlier year than the newest one carries its year
 * ("13 Dec 2026"), so a list that spans New Year never mixes two Decembers without saying so.
 * Anything that is not a plain date is shown as it is.
 */
export function shortDate(date: string, newestYear: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return date;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const year = Number(match[1]);
  const day = `${Number(match[3])} ${months[Number(match[2]) - 1] ?? ''}`.trim();
  return year < newestYear ? `${day} ${year}` : day;
}

/** The year of the newest release, or 0 when its date is not a plain date. */
const NEWEST = READER_RELEASES[0];
const NEWEST_YEAR = Number(/^(\d{4})-/.exec(NEWEST?.date ?? '')?.[1] ?? 0);

/** Every release past the newest few: what "Show older" opens and what its search looks through. */
const OLDER = READER_RELEASES.slice(LATEST);

// The render's rows (.rows li): 52px, the name 16px semibold (by pixels: on the 15px root,
// `text-base` paints 15px), the version and date 12px under it.
const ROW = 'flex min-h-[52px] w-full items-center gap-[12px] py-1.5 text-left';
const NAME = 'block text-[16px] font-semibold leading-6 text-ink';

function matches(release: ReaderRelease, query: string): boolean {
  return [release.version, `v${release.version}`, release.title, ...release.highlights].join(' ').toLowerCase().includes(query);
}

/** A release's notes, a tick and a line each. A long note wraps in full. */
function Notes({ lines }: { lines: string[] }) {
  return lines.map((line, place) => (
    <p key={place} className="flex items-start gap-[8px]">
      <Check aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="mt-[2px] shrink-0 text-positive" />
      <span className="min-w-0">{line}</span>
    </p>
  ));
}

/** The newest release: its version and date, the title as the biggest words on the page, and its notes. */
function NewestRelease({ release }: { release: ReaderRelease }) {
  return (
    <section aria-label="Newest update" className="terminal-panel grid gap-[8px] rounded-panel p-[16px] text-sub text-ink">
      <div className="flex items-center justify-between gap-[8px]">
        <span className="text-small text-ink-3">
          {release.version} · {shortDate(release.date, NEWEST_YEAR)}
        </span>
        {release.version === APP_VERSION ? <Tag kind="good">Current</Tag> : null}
      </div>
      <h2 className="text-title font-bold leading-[1.25] text-ink">{release.title}</h2>
      <Notes lines={release.highlights} />
    </section>
  );
}

type Span = '1m' | '3m' | 'all';
/** Weeks before the newest one that each span goes back. */
const SPAN_WEEKS: Record<Span, number> = { '1m': 4, '3m': 13, all: WEEKS.length };
const SPANS: { value: Span; label: string }[] = [
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: 'all', label: 'All' },
];

/** How many updates came each week, each point at the Monday its week starts. */
function UpdatesAWeek() {
  const [span, setSpan] = useState<Span>('3m');
  const weeks = WEEKS.slice(-(SPAN_WEEKS[span] + 1));
  if (weeks.length < 2) return null;
  const day = (place: number) => shortDate(weeks[place]!.monday, NEWEST_YEAR);
  const last = weeks.length - 1;
  return (
    <section aria-label="Updates a week" className="terminal-panel rounded-panel">
      <h2 className="px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">Updates a week</h2>
      <div className="px-[16px] pb-[8px]">
        <SpanSwitch label="Time shown" value={span} onChange={setSpan} options={SPANS} />
      </div>
      <div className="px-[16px] pb-[12px]">
        <AgainstIndexChart
          own={weeks.map((week) => week.updates)}
          days={[day(0), day(Math.round(last / 2)), day(last)]}
          format={String}
          label={`Updates a week, from ${weeks[0]!.updates} in the week of ${day(0)} to ${weeks[last]!.updates} so far in the week of ${day(last)}`}
        />
        <p className="text-small text-ink-3">The last point counts up to the newest update.</p>
      </div>
    </section>
  );
}

/** One release: its title, version and date; a tap opens its notes. */
function ReleaseRow({ release }: { release: ReaderRelease }) {
  const label = (
    <span className="min-w-0 flex-1">
      <span className={NAME}>{release.title}</span>
      <span className="block text-xs text-ink-3">
        {release.version} · {shortDate(release.date, NEWEST_YEAR)}
      </span>
    </span>
  );
  if (release.highlights.length === 0) {
    // Nothing to open, so no arrow.
    return (
      <li className="border-b border-line last:border-b-0">
        <div className={ROW}>{label}</div>
      </li>
    );
  }
  return (
    <li className="border-b border-line last:border-b-0">
      {/* Every row starts closed (audit V4-077: the title is the plain summary, the notes are under it). */}
      <details className="group/release" data-release-details>
        <summary className={`${ROW} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          {label}
          <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3 transition-transform group-open/release:rotate-90" />
        </summary>
        <div className="space-y-[8px] pb-[12px] text-sub text-ink">
          <Notes lines={release.highlights} />
        </div>
      </details>
    </li>
  );
}

export function ProductUpdatesTimeline() {
  const [query, setQuery] = useState('');
  /** How many times "Show older" has been pressed since the search last changed: 0 is closed. */
  const [pages, setPages] = useState(0);

  const q = query.trim().toLowerCase();
  const olderFound = useMemo(() => (q ? OLDER.filter((release) => matches(release, q)) : OLDER), [q]);

  // Every release at once was a page 174,000px tall: older ones come 25 at a time.
  const olderShown = pages === 0 ? [] : olderFound.slice(0, pages * STEP);
  const left = pages === 0 ? OLDER.length : olderFound.length - olderShown.length;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-[12px] xl:grid-cols-2 xl:items-start">
      {NEWEST ? <NewestRelease release={NEWEST} /> : null}
      <div className="xl:col-start-2 xl:row-span-2 xl:row-start-1">
        <UpdatesAWeek />
      </div>
      <section aria-label="Releases" className="terminal-panel rounded-panel px-4 xl:col-start-1">
        <ol>
          {READER_RELEASES.slice(1, LATEST).map((release) => (
            <ReleaseRow key={release.version} release={release} />
          ))}
        </ol>
        {pages > 0 ? (
          <div className="border-t border-line pb-[12px] pt-[8px]">
            <TextField
              label="Search older updates"
              hideLabel
              type="search"
              placeholder="Search older updates"
              value={query}
              onChange={(value) => {
                setQuery(value);
                setPages(1);
              }}
              suffix={q ? <span className="px-2 text-xs text-ink-3">{olderFound.length} found</span> : undefined}
            />
          </div>
        ) : null}
        {pages > 0 && q && olderFound.length === 0 ? (
          <p className="border-t border-line py-[12px] text-sub text-ink-3">No older updates match &ldquo;{query.trim()}&rdquo;.</p>
        ) : null}
        {olderShown.length > 0 ? (
          <ol aria-label="Older releases" className="border-t border-line">
            {olderShown.map((release) => (
              <ReleaseRow key={release.version} release={release} />
            ))}
          </ol>
        ) : null}
        {left > 0 ? (
          <div className="border-t border-line">
            <button type="button" onClick={() => setPages((pressed) => pressed + 1)} className={`${ROW} transition hover:bg-panel`}>
              <span className={`min-w-0 flex-1 ${NAME}`}>Show older</span>{' '}
              <span className="shrink-0 text-sub text-ink-2">{left} more</span>
              <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
