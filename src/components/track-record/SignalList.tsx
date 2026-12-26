'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Action, Notice, TickerRow, type Fact } from '@/components/ScreenKit';
import { roundsToNothing } from '@/lib/format';
import { formatPct } from '@/lib/track-record';
import type { SignalListRow, SignalPeriod } from '@/lib/track-record-signals';

type Row = SignalListRow & { company: string | null };

interface SignalListResponse {
  ok: boolean;
  total: number;
  rows: Row[];
  nextCursor: string | null;
}

const PAGE = 50;
const withCommas = (n: number): string => n.toLocaleString('en-US');

/** One holding period as the row's figure: "20 days +3.1%", or "20 days not yet" while it has not run its course. */
function periodFact({ horizon, returnPct }: SignalPeriod): Fact {
  const days = Number(horizon.replace('d', ''));
  const name = `${days} day${days === 1 ? '' : 's'}`;
  if (returnPct === null) return { text: `${name} not yet`, tone: 'muted' };
  return { text: `${name} ${formatPct(returnPct)}`, tone: roundsToNothing(returnPct) ? 'flat' : returnPct > 0 ? 'up' : 'down' };
}

/** "Thu 10 Dec 15:00 New York", with the year for a signal from another year. */
function when(row: Row, now: Date = new Date()): string {
  const year = row.time.slice(0, 4);
  return year === String(now.getFullYear()) ? row.timeLocal : `${row.timeLocal}, ${year}`;
}

/**
 * Every signal and what happened, behind its row on the track record: the name, its band and score when
 * the signal fired, and what the price did after each holding period. Read from /api/track-record/signals
 * a page at a time, and only once the row is opened: most readers never open it.
 *
 * The list keeps one signal per name per band per trading day, so it is shorter than the count of every
 * signal recorded. `recorded` is that count, and the list says so when the two differ.
 */
export function SignalList({ recorded, bandName }: { recorded: number; bandName: (band: string) => string }) {
  const holder = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  // The row is a <details>: its content is in the page while it is closed, so opening is what starts the read.
  useEffect(() => {
    const row = holder.current?.closest('details');
    if (!row) {
      setOpened(true);
      return;
    }
    const check = () => {
      if (row.open) setOpened(true);
    };
    check();
    row.addEventListener('toggle', check);
    return () => row.removeEventListener('toggle', check);
  }, []);

  const load = useCallback(async (cursor: string | null) => {
    setState('loading');
    try {
      const reply = await fetch(`/api/track-record/signals?limit=${PAGE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      const body = (await reply.json()) as SignalListResponse;
      if (!reply.ok || !body.ok || !Array.isArray(body.rows)) throw new Error('signal list unreadable');
      setRows((before) => (cursor ? [...before, ...body.rows] : body.rows));
      setTotal(body.total);
      setNext(body.nextCursor);
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => {
    if (opened) void load(null);
  }, [opened, load]);

  const none = rows.length === 0;
  return (
    <div ref={holder} className="grid gap-[12px]">
      {none && (state === 'idle' || state === 'loading') && (
        <p role="status" className="text-sub text-ink-3">
          Loading the list...
        </p>
      )}
      {none && state === 'error' && (
        <>
          <Notice kind="trouble" headline="Could not load the list." lines={['Wait a moment and try again.']} />
          <Action quiet wide onClick={() => void load(null)}>
            Try again
          </Action>
        </>
      )}
      {none && state === 'ready' && <p className="text-sub text-ink-3">No signals are listed yet.</p>}
      {!none && (
        <>
          <div className="text-xs text-ink-3">
            <p>
              {withCommas(total)} signal{total === 1 ? '' : 's'}, newest first.
            </p>
            {total < recorded && (
              <p>
                This list keeps the first signal of each trading day for a name in a band, so it is shorter than the {withCommas(recorded)} recorded.
              </p>
            )}
          </div>
          <ul aria-label="Every signal">
            {rows.map((row) => (
              <TickerRow
                key={row.id}
                symbol={row.symbol}
                href={`/tickers/${encodeURIComponent(row.symbol)}`}
                prefetch={false}
                company={row.company ?? undefined}
                note={
                  <span className="block text-xs text-ink-3">
                    {[bandName(row.band), row.score === null ? null : `score ${Math.round(row.score)}`, when(row)].filter(Boolean).join(' · ')}
                  </span>
                }
                facts={row.periods.map(periodFact)}
              />
            ))}
          </ul>
          {state === 'error' && (
            <p role="alert" className="text-xs text-negative-soft">
              Could not load more of the list.
            </p>
          )}
          {next && (
            // Not disabled while it reads, so it keeps its place in the tab order; a second tap does nothing.
            <Action quiet wide onClick={() => { if (state !== 'loading') void load(next); }}>
              {state === 'loading' ? 'Loading...' : state === 'error' ? 'Try again' : 'Show more'}
            </Action>
          )}
        </>
      )}
    </div>
  );
}
