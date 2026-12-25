'use client';

import { CalendarRange } from 'lucide-react';
import { useEffect, useState } from 'react';
import { OpeningRow } from '@/components/ScreenKitForms';
import { TextAction } from '@/components/ScreenKit';
import { SPANS, spanDay, spanFigure, spanRows, spanWords, type SpanRow } from '@/lib/market/spans';
import type { ClosesBySymbol } from '@/lib/portfolio-lines';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { holdingsKey } from '@/lib/request-holding-actions';
import { moveSide } from '@/lib/updates/flat-band';

/** A broker file can bring thirty names: these are drawn, and the rest are one tap away. */
const SHOWN = 10;
/** The tint says which way it moved and nothing else. */
const TINT = { up: 'bg-positive-tint', down: 'bg-negative-tint', flat: 'bg-panel-deep/40' } as const;

function Cell({ move, waits }: { move: number | null; waits: boolean }) {
  return (
    <td className="h-[40px] p-[1px]">
      <span className={`grid h-full place-items-center rounded-cell px-[2px] tabular-nums ${waits || move === null ? 'text-ink-3' : `text-ink ${TINT[moveSide(move)]}`}`}>
        {waits ? <span aria-hidden className="h-[10px] w-[32px] rounded-full bg-line" /> : move === null ? <><span aria-hidden>-</span><span className="sr-only">not known</span></> : spanFigure(move)}
      </span>
    </td>
  );
}

function Grid({ symbols, rows }: { symbols: string[]; rows: SpanRow[] | null }) {
  const [all, setAll] = useState(false);
  const shown = all ? symbols : symbols.slice(0, SHOWN);
  const of = new Map(rows?.map((row) => [row.symbol, row]));
  const unread = rows?.some((row) => row.moves.includes(null));
  return (
    <>
      <p className="text-sub text-ink-2">{`1 day, 1 week, 1 month and 3 months${rows ? ` · ${spanDay(rows)}` : ''}`}</p>
      <table aria-busy={rows ? undefined : true} className="mt-[8px] w-full max-w-[640px] table-fixed border-collapse text-small min-[375px]:text-sub">
        <caption className="sr-only">Each name&apos;s move over four spans</caption>
        <thead>
          <tr className="text-small text-ink-3">
            <th scope="col" className="w-[24%] text-left font-normal"><span className="sr-only">Name</span></th>
            {SPANS.map(({ id, words }) => <th key={id} scope="col" className="pb-[4px] text-center font-normal"><abbr title={words} className="no-underline">{id}</abbr></th>)}
          </tr>
        </thead>
        <tbody>
          {shown.map((symbol) => (
            <tr key={symbol} data-span-row={symbol}>
              <th scope="row" className="break-words pr-[4px] text-left font-semibold text-ink">{symbol}</th>
              {SPANS.map(({ id }, place) => <Cell key={id} waits={rows === null} move={of.get(symbol)?.moves[place] ?? null} />)}
            </tr>
          ))}
        </tbody>
      </table>
      {symbols.length > SHOWN ? <TextAction label={all ? 'Show fewer' : `Show all ${symbols.length}`} ariaLabel={all ? 'Show fewer names' : `Show all ${symbols.length} names`} onClick={() => setAll(!all)} /> : null}
      {rows ? (
        <>
          {spanWords(rows).map((words) => <p key={words} className="mt-[8px] text-sub text-ink-2">{words}</p>)}
          <p className="mt-[8px] text-small text-ink-3">{`Green rose, red fell.${unread ? ' A dash means no daily price for that span.' : ''} Dividends are not counted.`}</p>
          <p className="text-small text-ink-3">Daily closes: Yahoo Finance</p>
        </>
      ) : null}
    </>
  );
}

/**
 * Is a move new, or part of something longer? A row under a list of names that opens to a figure for each name over four
 * spans. The closes are read the first time it is opened, the names in the request's body, never in an address.
 */
export function NewOrLasting({ symbols }: { symbols: readonly string[] }) {
  const names = [...new Set(symbols)];
  const key = holdingsKey(names.map((symbol) => ({ symbol })));
  const [open, setOpen] = useState(false);
  const [tries, setTries] = useState(0);
  const [read, setRead] = useState<{ key: string; closes: ClosesBySymbol | null; today: string } | null>(null);
  useEffect(() => {
    if (!open || !key) return undefined;
    let live = true;
    requestHoldingCloses(key, '1y').then((closes) => {
      if (live) setRead({ key, closes, today: new Date().toISOString().slice(0, 10) });
    });
    return () => {
      live = false;
    };
  }, [open, key, tries]);

  if (names.length === 0) return null;
  const ready = read?.key === key ? read : null;
  const rows = ready?.closes ? spanRows(names, ready.closes, ready.today) : null;
  // Closes that came back with nothing in them for any name are a read that failed, not thirty dashes.
  const lost = ready !== null && !rows?.some((row) => row.to !== null);
  return (
    <OpeningRow name="New or lasting" second="Each name over a day, a week, a month and 3 months" icon={CalendarRange} chevron="right" onOpen={() => setOpen(true)}>
      <div data-new-or-lasting>
        {lost ? (
          <div role="status">
            <p className="text-sub text-ink-2">The daily prices could not be read.</p>
            <TextAction label="Try again" onClick={() => { setRead(null); setTries(tries + 1); }} />
          </div>
        ) : <Grid symbols={names} rows={rows} />}
      </div>
    </OpeningRow>
  );
}
