'use client';

import { Action, GroupLabel, HeadlineFigure, Notice, SourceLine, Tag } from '@/components/ScreenKit';
import { Chips } from '@/components/ScreenKitForms';
import { useBookSymbols } from '@/components/briefing/useDeviceSymbols';
import type { BriefingBook } from '@/lib/updates/book';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { SourceLink } from '@/components/SourceLink';
import { TickerLogo } from '@/components/TickerLogo';
import type { LiveFilingsBoard } from '@/lib/sec/filings-live';
import { accessionFromUrl, summaryState } from '@/lib/sec/filing-accession';

/** A filing day is a calendar day with no time, so it is read at noon UTC and no zone can move it. */
const filedDay = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
const FIRST = 15;
const STEP = 15;

/**
 * What the scanned companies filed with SEC in the last 30 days (row 524): the form, the day and what
 * SEC's own index says it covers, each opening the filing itself. Nothing is summarised or invented.
 */
/**
 * `summarised`: the accessions with a stored, checked summary (migration 117). Those rows also open the
 * summary in the app; every row still opens the filing on SEC EDGAR, as before.
 */
export function LiveFilingsSection({ board, book, summarised = [] }: { board: LiveFilingsBoard; book?: BriefingBook; summarised?: string[] }) {
  const hasSummary = new Set(summarised);
  const now = Date.now();
  const symbols = useBookSymbols(book);
  const [selected, setSelected] = useState('');
  const [form, setForm] = useState('');
  const [shown, setShown] = useState(FIRST);
  const forms = [...new Set(board.rows.map((row) => row.form))].sort();
  const options = [
    {value: '', label: 'All'},
    {value: 'results', label: 'Results'},
    {value: 'annual', label: 'Annual'},
    ...(symbols.length ? [{value: 'mine', label: 'Your names'}] : []),
  ];
  const view = options.some((o) => o.value === selected) ? selected : '';
  const filter = forms.includes(form) ? form : '';
  const visible = board.rows.filter((row) => {
    if (filter) return row.form === filter;
    if (view === 'mine') return symbols.includes(row.symbol);
    if (view === 'annual') return row.form === '10-K' || row.form === '20-F';
    if (view === 'results') return row.form === '10-Q' || /results of operations/i.test(row.covers);
    return true;
  });
  const days = new Map<string, typeof visible>();
  for (const row of visible.slice(0, shown)) {
    const list = days.get(row.filed) ?? [];
    list.push(row);
    days.set(row.filed, list);
  }
  const total = board.total ?? board.rows.length;
  const capped = total > board.rows.length;
  const everyone = !filter && !view;
  const universe = board.read + board.pending;
  const checked = board.pending > 0 ? `${board.read} of ${universe} companies checked so far` : `${board.read} companies checked`;
  return (
    <section className="space-y-3" aria-label="Recent filings · SEC EDGAR">
      {!board.unavailable && (
        <div role="status">
          <HeadlineFigure label={filter ? `${filter} filings in the newest ${board.rows.length}` : capped && !everyone ? `In the newest ${board.rows.length} filings` : 'Filed in the last 30 days'}
            value={String(everyone ? total : visible.length)}
            note={`${capped ? `Newest ${board.rows.length} shown` : 'Newest first'} · ${checked}`} />
        </div>
      )}
      {!board.unavailable && board.rows.length > 0 && (
        <>
          <Chips label="Show filings" options={options} value={filter ? 'form' : view}
            onChange={(value) => { setSelected(value); setForm(''); setShown(FIRST); }} />
          {forms.length > 1 && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filing type">
              {forms.map((type) => (
                <button type="button" key={type} aria-pressed={filter === type}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line-strong bg-panel px-3 text-xs font-semibold text-ink-2 aria-pressed:border-transparent aria-pressed:bg-blue-tint aria-pressed:text-blue-info"
                  onClick={() => { setSelected(''); setForm(filter === type ? '' : type); setShown(FIRST); }}>
                  {type}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {board.unavailable ? (
        <>
          <Notice kind="trouble" headline="SEC EDGAR could not be read just now." lines={['No filings are shown rather than something out of date.']} />
          <Action quiet wide onClick={() => window.location.reload()}>Try again</Action>
        </>
      ) : board.rows.length === 0 ? (
        <p className="px-3 py-3 text-xs text-ink-2">None of the {board.read} companies read so far filed one of these forms in the last 30 days.</p>
      ) : visible.length === 0 ? (
        <p className="text-sub text-ink-2">No matching filings in this read.</p>
      ) : Array.from(days, ([day, rows]) => (
        <div key={day}>
          <div className="mb-2"><GroupLabel>{filedDay.format(new Date(`${day}T12:00:00Z`))}</GroupLabel></div>
          <ul className="terminal-panel divide-y divide-line rounded-panel px-4">
            {/* GOOGL and GOOG are one company, so SEC's one filing is listed under each ticker: the key needs both. */}
            {rows.map((filing) => (
              <li key={`${filing.symbol} ${filing.url}`}>
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-3 [&::-webkit-details-marker]:hidden">
                    <TickerLogo symbol={filing.symbol} companyName={filing.name} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-body font-semibold leading-snug text-ink">{filing.covers}</span>
                      <span className="block text-xs text-ink-3">{filing.symbol} · {filing.name}</span>
                    </span>
                    {(() => { const a = accessionFromUrl(filing.url); return a && hasSummary.has(a) ? <Tag>Summary</Tag> : null; })()}
                    <span className="text-sub font-semibold text-ink-2">{filing.form}</span>
                    <ChevronDown aria-hidden size={16} className="shrink-0 text-ink-3 group-open:rotate-180" />
                  </summary>
                  {(() => {
                    const accession = accessionFromUrl(filing.url);
                    const state = summaryState(accession, filing.filed, hasSummary, now);
                    if (state === 'ready') {
                      return <div className="mb-2"><Action quiet wide href={`/filings/${accession}`}>Read the AI summary</Action></div>;
                    }
                    const words = state === 'pending'
                      ? ['No AI summary yet.', 'New filings are summarised overnight, and only when every line checks out against the filing.']
                      : ['Lyra has not summarised this filing.', 'Only filings from the last week are summarised; the filing itself is on SEC EDGAR below.'];
                    return <p className="mb-1 text-xs text-ink-3" data-summary-state={state}>{words.map((w) => <span key={w} className="block">{w}</span>)}</p>;
                  })()}
                  <SourceLink name={`SEC EDGAR ${filing.form}`} href={filing.url} readAt={filing.readAt} className="mb-2 min-h-11 max-w-full flex-wrap !text-xs" />
                </details>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {visible.length > shown && <Action quiet wide onClick={() => setShown((n) => n + STEP)}>Show older</Action>}
      {!board.unavailable && board.rows.length > 0 && <SourceLine source="Filings: SEC EDGAR" />}
      {board.pending > 0 && !board.unavailable && (
        <p className="border-t border-line px-3 py-1.5 text-xs text-ink-3">{board.pending} more {board.pending === 1 ? 'company is' : 'companies are'} still being read from SEC.<span className="block">Reload in a minute to see them.</span></p>
      )}
    </section>
  );
}
