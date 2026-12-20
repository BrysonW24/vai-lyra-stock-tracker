'use client';

import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { ICON, Tag } from '@/components/ScreenKit';
import { TextField } from '@/components/ScreenKitForms';
import { APP_VERSION, RELEASES } from '@/lib/version';
import { readerReleases, type ReaderRelease } from '@/lib/release-reader';

/** What a reader sees: no train names, row numbers, PR numbers or CI items (row 438). */
const READER_RELEASES = readerReleases(RELEASES);

/**
 * The single, authoritative product-updates timeline - generated straight from RELEASES in
 * src/lib/version.ts, so it can never drift from what actually shipped. This replaces the old
 * two-surface setup (a version list + a separate, hand-maintained feed that had gone stale) with one
 * source of truth.
 *
 * As learn-whats-new.html draws it: one card of rows, each a title with its version and date, the
 * newest open on its notes and marked Current, then "Show older" with how many more. A row opens on
 * tap. The search the render does not draw is one tap deeper: it comes with the older releases.
 */
/** The page opens on this many releases; the rest are behind "Show older" (audit v5, A10). */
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

/** One release: its title, version and date, Current on the live one; a tap opens its notes. */
function ReleaseRow({ release }: { release: ReaderRelease }) {
  const label = (
    <span className="min-w-0 flex-1">
      <span className={NAME}>{release.title}</span>
      <span className="block text-xs text-ink-3">
        {release.version} · {shortDate(release.date, NEWEST_YEAR)}
      </span>
    </span>
  );
  const current = release.version === APP_VERSION ? <Tag kind="good">Current</Tag> : null;
  if (release.highlights.length === 0) {
    // Nothing to open, so no arrow.
    return (
      <li className="border-b border-line last:border-b-0">
        <div className={ROW}>
          {label}
          {current}
        </div>
      </li>
    );
  }
  return (
    <li className="border-b border-line last:border-b-0">
      {/* The newest opens on its notes, as drawn; every other starts closed (audit V4-077: the title
          is the plain summary, the notes are under it). */}
      <details className="group/release" data-release-details open={release.version === NEWEST?.version}>
        <summary className={`${ROW} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          {label}
          {current}
          <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3 transition-transform group-open/release:rotate-90" />
        </summary>
        {/* The render's .open: one line to a note, 16px, in ink. A long note wraps in full. */}
        <div className="space-y-[4px] pb-[12px] text-body text-ink">
          {release.highlights.map((line, j) => (
            <p key={j}>{line}</p>
          ))}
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
    <div className="space-y-3">
      <section aria-label="Releases" className="terminal-panel rounded-panel px-4">
        <ol>
          {READER_RELEASES.slice(0, LATEST).map((release) => (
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
      {/* The render's .src line: the count alone, centred. */}
      <p className="text-center text-xs leading-relaxed text-ink-3">{READER_RELEASES.length} updates so far.</p>
    </div>
  );
}
