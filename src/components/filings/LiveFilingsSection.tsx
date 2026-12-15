'use client';

import { useState } from 'react';
import { SourceLink } from '@/components/SourceLink';
import { TickerLogo } from '@/components/TickerLogo';
import type { LiveFilingsBoard } from '@/lib/sec/filings-live';

const filedDay = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * What the scanned companies filed with SEC in the last 30 days (row 524): the form, the day and what
 * SEC's own index says it covers, each opening the filing itself. Nothing is summarised or invented.
 */
export function LiveFilingsSection({ board }: { board: LiveFilingsBoard }) {
  const [selected, setSelected] = useState('');
  const forms = [...new Set(board.rows.map((row) => row.form))].sort();
  const filter = forms.includes(selected) ? selected : '';
  const visible = filter ? board.rows.filter((row) => row.form === filter) : board.rows;
  return (
    <section className="terminal-panel overflow-hidden rounded-panel" aria-labelledby="live-filings">
      <div className="space-y-3 border-b border-line p-4">
        <h2 id="live-filings" className="text-body font-semibold text-ink">Recent filings · SEC EDGAR</h2>
        {!board.unavailable && (
          <p className="flex flex-wrap items-baseline gap-2 text-sub text-ink-2" role="status">
            <strong className="text-figure font-bold tabular-nums text-ink">{visible.length}</strong>
            {filter ? filter + ' · ' : ''}last 30 days · {board.read} companies checked
          </p>
        )}
        {!board.unavailable && forms.length > 1 && (
          <div role="group" aria-label="Filing type" className="flex flex-wrap gap-2">
            {['', ...forms].map((form) => (
              <button type="button" key={form} aria-pressed={filter === form} onClick={() => setSelected(form)}
                className={`min-h-11 rounded-control border px-3 text-sub font-semibold ${
                  filter === form ? 'border-blue bg-blue-tint text-blue-info' : 'border-line text-ink-2'
                }`}>
                {form || 'All'}
              </button>
            ))}
          </div>
        )}
      </div>
      {board.unavailable ? (
        <p className="px-3 py-3 text-xs text-ink-2">SEC EDGAR could not be read just now, so no filings are shown.<span className="block">Reload in a minute.</span></p>
      ) : board.rows.length === 0 ? (
        <p className="px-3 py-3 text-xs text-ink-2">None of the {board.read} companies read so far filed one of these forms in the last 30 days.</p>
      ) : (
        <ul className="divide-y divide-line-strong">
          {visible.map((filing) => (
            <li key={filing.url} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <TickerLogo symbol={filing.symbol} companyName={filing.name} size={28} />
                <span className="font-mono text-body font-semibold text-ink">{filing.symbol}</span>
                <span className="rounded border border-line-strong bg-chrome px-1.5 py-0.5 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-ink-2">{filing.form}</span>
                <span className="text-xs text-ink-3">Filed {filedDay.format(new Date(`${filing.filed}T00:00:00Z`))}</span>
              </div>
              <p className="mt-2 text-sub leading-snug text-ink-title">{filing.name} - {filing.covers}</p>
              <SourceLink name={`SEC EDGAR ${filing.form}`} href={filing.url} readAt={filing.readAt} className="-ml-2 min-h-11 max-w-full flex-wrap" />
            </li>
          ))}
        </ul>
      )}
      {board.pending > 0 && !board.unavailable && (
        <p className="border-t border-line px-3 py-1.5 text-xs text-ink-3">{board.pending} more {board.pending === 1 ? 'company is' : 'companies are'} still being read from SEC.<span className="block">Reload in a minute to see them.</span></p>
      )}
    </section>
  );
}
