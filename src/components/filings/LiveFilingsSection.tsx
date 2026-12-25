'use client';

import { Action, GroupLabel, HeadlineFigure, HeadlineRow, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { Chips } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { useBookSymbols } from '@/components/briefing/useDeviceSymbols';
import { companyLine } from '@/lib/group-names';
import type { BriefingBook } from '@/lib/updates/book';
import { useState } from 'react';
import type { LiveFilingsBoard } from '@/lib/sec/filings-live';
import { accessionFromUrl } from '@/lib/sec/filing-accession';
import { filingTitle } from './filings-words';

/** A filing day is a calendar day with no time, so it is read at noon UTC and no zone can move it. */
const filedDay = new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' });
const FIRST = 15;
const STEP = 15;

/**
 * What the scanned companies filed with SEC in the last 30 days (row 524), as explore-filings.html
 * draws it: the count in a card, four chips, the filings under their day, Show older, and the source
 * line with the time of the read. Each row opens the filing: its checked summary in Lyra where one is
 * stored (migration 117), else the filing itself on SEC EDGAR. Nothing is summarised or invented here.
 */
export function LiveFilingsSection({
  board,
  book,
  summarised = [],
  groups = {},
  read,
}: {
  board: LiveFilingsBoard;
  book?: BriefingBook;
  /** The accessions with a stored, checked summary. */
  summarised?: string[];
  /** Each scanned name's group, for the row's second line: "AMAT · Applied Materials · Semiconductors". */
  groups?: Record<string, string>;
  /** When the list was read, in the reader's zone: "5:35pm, 13 Dec". */
  read?: string;
}) {
  const hasSummary = new Set(summarised);
  const symbols = useBookSymbols(book);
  const [selected, setSelected] = useState('');
  const [shown, setShown] = useState(FIRST);
  const options = [
    { value: '', label: 'All' },
    { value: 'results', label: 'Results' },
    { value: 'annual', label: 'Annual' },
    ...(symbols.length ? [{ value: 'mine', label: 'Your names' }] : []),
  ];
  const view = options.some((o) => o.value === selected) ? selected : '';
  const visible = board.rows.filter((row) => {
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

  if (board.unavailable) {
    // Nothing was kept from an earlier read, so nothing is shown in its place.
    return (
      <section className="space-y-[12px]" aria-label="Recent filings · SEC EDGAR">
        <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
        <Action quiet wide onClick={() => window.location.reload()}>Try again</Action>
        <SourceLine words="Filings: SEC EDGAR, no earlier read kept" />
      </section>
    );
  }

  return (
    <section className="space-y-[12px]" aria-label="Recent filings · SEC EDGAR">
      <div role="status" className="terminal-panel rounded-panel p-[16px]">
        <HeadlineFigure
          label={view && capped ? `In the newest ${board.rows.length} filings` : 'Filed in the last 30 days'}
          value={String(view ? visible.length : total)}
          note={board.rows.length === 0 ? undefined : capped ? `Newest ${board.rows.length} shown` : 'Newest first'}
        />
      </div>
      {board.rows.length > 0 ? (
        <Chips label="Show filings" options={options} value={view} onChange={(value) => { setSelected(value); setShown(FIRST); }} />
      ) : null}
      {board.rows.length === 0 ? (
        <p className="text-sub text-ink-2">None of the {board.read} companies read so far filed one of these forms in the last 30 days.</p>
      ) : visible.length === 0 ? (
        <p className="text-sub text-ink-2">No matching filings in this read.</p>
      ) : (
        Array.from(days, ([day, rows]) => {
          const name = filedDay.format(new Date(`${day}T12:00:00Z`));
          return (
            <div key={day} className="space-y-[12px]">
              <GroupLabel>{name}</GroupLabel>
              <ListCard label={`Filed ${name}`}>
                {rows.map((filing) => {
                  // A row with a checked summary opens it in Lyra; every other row opens the filing where it was published.
                  // GOOGL and GOOG are one company, so SEC's one filing is listed under each ticker: the key needs both.
                  const accession = accessionFromUrl(filing.url);
                  const summary = accession && hasSummary.has(accession) ? `/filings/${accession}` : null;
                  return (
                    <HeadlineRow
                      key={`${filing.symbol} ${filing.url}`}
                      symbol={filing.symbol}
                      title={filingTitle(filing.form, filing.covers)}
                      meta={[filing.symbol, companyLine(filing.name, groups[filing.symbol])].filter(Boolean).join(' · ')}
                      metaWraps
                      href={summary ?? filing.url}
                      external={!summary}
                      tag={{ label: filing.form }}
                    />
                  );
                })}
              </ListCard>
            </div>
          );
        })
      )}
      {visible.length > shown ? <Action quiet wide onClick={() => setShown((n) => n + STEP)}>Show older</Action> : null}
      {board.unclear?.length ? (
        <p className="px-1 text-xs leading-relaxed text-ink-3">The SEC lists each of these for two companies, or answered with another company&apos;s list, so Lyra shows no filings for them: {board.unclear.join(', ')}.</p>
      ) : null}
      <SourceLine words={read ? `Filings: SEC EDGAR, read ${read}` : 'Filings: SEC EDGAR'} />
      {board.pending > 0 ? (
        <p className="text-small text-ink-3">
          <Sentences
            plain
            headline={`${board.pending} more ${board.pending === 1 ? 'company is' : 'companies are'} still being read from SEC.`}
            lines={['Reload in a minute to see them.']}
          />
        </p>
      ) : null}
    </section>
  );
}
