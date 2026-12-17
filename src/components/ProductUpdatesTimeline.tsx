'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Tag } from '@/components/ScreenKit';
import { APP_VERSION, RELEASES } from '@/lib/version';
import { readerReleases } from '@/lib/release-reader';

/** What a reader sees: no train names, row numbers, PR numbers or CI items (row 438). */
const READER_RELEASES = readerReleases(RELEASES);

/**
 * The single, authoritative product-updates timeline - generated straight from RELEASES in
 * src/lib/version.ts, so it can never drift from what actually shipped. Searchable across version,
 * title and highlights. This replaces the old two-surface setup (a version list + a separate,
 * hand-maintained feed that had gone stale) with one source of truth.
 */
/** The page opens on this many releases; the rest are behind "Older releases" (audit v5, A10). */
const LATEST = 5;
/** How many more each press of "Older releases" adds, and how many a search shows at first. */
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

export function ProductUpdatesTimeline() {
  const [query, setQuery] = useState('');
  /** How many times "Older releases" has been pressed since the search last changed. */
  const [more, setMore] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return READER_RELEASES;
    return READER_RELEASES.filter((r) =>
      [`v${r.version}`, r.title, ...r.highlights].join(' ').toLowerCase().includes(q),
    );
  }, [query]);

  // Every release at once was a page 174,000px tall. A search looks through all of them.
  const shown = filtered.slice(0, (query.trim() ? STEP : LATEST) + more * STEP);
  const left = filtered.length - shown.length;

  return (
    <div className="space-y-3">
      <label className="flex min-h-11 items-center gap-2 rounded border border-line-strong bg-panel px-3 focus-within:ring-1 focus-within:ring-blue-focus/40">
        <Search size={16} aria-hidden className="shrink-0 text-ink-3" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setMore(0);
          }}
          placeholder="Search updates"
          aria-label="Search updates"
          className="min-h-11 w-full bg-transparent text-body text-ink-title outline-none placeholder:text-ink-3"
        />
        {query.trim() ? <span className="shrink-0 text-small text-ink-3">{filtered.length} found</span> : null}
      </label>

      {filtered.length === 0 ? (
        <p className="terminal-panel rounded-panel px-4 py-8 text-center text-sub text-ink-3">No updates match &ldquo;{query}&rdquo;.</p>
      ) : (
        <section aria-label="Releases" className="terminal-panel rounded-panel px-4">
          <ol className="divide-y divide-line">
            {shown.map((rel) => {
              const current = rel.version === APP_VERSION;
              return (
                <li key={rel.version} className="glass-row py-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 text-body font-semibold leading-snug text-ink">{rel.title}</p>
                    {current ? <Tag kind="good">Current</Tag> : null}
                  </div>
                  <p className="mt-0.5 font-mono text-small text-ink-3">
                    v{rel.version} · {shortDate(rel.date, NEWEST_YEAR)}
                  </p>
                  {/* Audit V4-077: the title is the plain summary; the notes sit in a fold under it. */}
                  {rel.highlights.length > 0 && (
                    // The newest release opens on its notes, as drawn; every other starts folded.
                    <details className="group mt-1" data-release-details open={rel.version === NEWEST?.version}>
                      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sub font-medium text-blue-info [&::-webkit-details-marker]:hidden">
                        Details ({rel.highlights.length})
                        <ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />
                      </summary>
                      <ul className="space-y-1.5 pb-1">
                        {rel.highlights.map((h, j) => (
                          <li key={j} className="flex gap-2 text-sub leading-relaxed text-ink-2">
                            <span aria-hidden className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-ink-3" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}
      {left > 0 && (
        <button
          type="button"
          onClick={() => setMore((pressed) => pressed + 1)}
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded border border-line-strong bg-panel px-3 text-sub font-medium text-ink-title transition hover:border-blue-info"
        >
          Older releases: show {Math.min(STEP, left)} more of {left}
        </button>
      )}
      <p className="text-small text-ink-3">{READER_RELEASES.length} updates so far.</p>
    </div>
  );
}
