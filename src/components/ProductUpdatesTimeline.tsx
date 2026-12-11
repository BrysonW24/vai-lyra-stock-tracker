'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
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
    <section className="terminal-panel overflow-hidden rounded-lg">
      {/* Slim search toolbar. No "Version history" header and no "you are on vX" chip: the
          hero above already names the surface and carries the live version. */}
      <div className="border-b border-line/70 px-3 py-2">
        <div className="glass-well flex items-center gap-2 rounded-md px-2.5 py-2 transition focus-within:border-accent-border/60 focus-within:ring-1 focus-within:ring-blue-focus/25">
          <Search size={13} className="shrink-0 text-ink-dim" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setMore(0);
            }}
            placeholder="Search updates"
            aria-label="Search updates"
            className="w-full bg-transparent text-[13px] text-ink-title outline-none placeholder:text-ink-dim"
          />
          <span className="shrink-0 font-mono text-[10px] text-ink-dim">{filtered.length}/{READER_RELEASES.length}</span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="px-3 py-10 text-center text-[12px] text-ink-3">No updates match &ldquo;{query}&rdquo;.</p>
      ) : (
        <ol className="relative divide-y divide-panel-deep/80">
          {/* Chronology rail - one continuous hairline threading every release node. */}
          <span aria-hidden className="absolute bottom-3 left-[17px] top-3 w-px bg-gradient-to-b from-line-strong via-line to-transparent" />
          {shown.map((rel) => {
            const current = rel.version === APP_VERSION;
            return (
              <li key={rel.version} className="glass-row relative py-2.5 pl-9 pr-3">
                {/* Release node - the current build gets an amber pulse-free halo. */}
                <span
                  aria-hidden
                  className={`absolute left-[13px] top-[15px] h-2 w-2 rounded-full ring-4 ring-panel-deep ${
                    current ? 'bg-accent shadow-[0_0_10px_2px_rgba(243,163,58,0.55)]' : 'bg-line-hair'
                  }`}
                />
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className={`font-mono text-sm font-semibold ${current ? 'text-accent' : 'text-ink'}`}>v{rel.version}</span>
                  {current && (
                    <span className="rounded-full border border-positive/50 bg-positive-tint/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-positive">
                      Current
                    </span>
                  )}
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-dim">{rel.date}</span>
                </div>
                <p className="mt-0.5 text-sm font-medium leading-snug text-ink-title">{rel.title}</p>
                {/* Audit V4-077: the title is the plain summary; the engineering notes sit in a fold. */}
                {rel.highlights.length > 0 && (
                  <details className="mt-1" data-release-details>
                    <summary className="inline-flex min-h-[44px] cursor-pointer items-center text-xs font-medium text-blue-info sm:min-h-0 sm:py-1">
                      Details ({rel.highlights.length})
                    </summary>
                    <ul className="mt-1.5 space-y-1">
                      {rel.highlights.map((h, j) => (
                        <li key={j} className="flex gap-1.5 text-[11px] leading-relaxed text-ink-2">
                          <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-blue-focus/70" />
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
      )}
      {left > 0 && (
        <div className="border-t border-line/70 px-3 py-2">
          <button
            type="button"
            onClick={() => setMore((pressed) => pressed + 1)}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-md border border-line-strong px-3 text-[13px] font-medium text-ink-title transition hover:border-accent-border hover:text-accent"
          >
            Older releases: show {Math.min(STEP, left)} more of {left}
          </button>
        </div>
      )}
    </section>
  );
}
