'use client';

import { useEffect, useMemo, useState } from 'react';
import { Action, CompareTable, HeadlineFigure, ListCard, Notice, SourceLine } from '@/components/ScreenKit';
import { TextField } from '@/components/ScreenKitForms';
import { TickerLogo } from '@/components/TickerLogo';
import { hourlyMark } from '@/components/HourlyBarsMark';
import { AsOfMark } from '@/components/tickers/AsOfMark';
import { DataMark } from '@/components/phone/DataLabel';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { TAP } from '@/lib/tap';
import type { DashboardData, SignalRow } from '@/types/scanner';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { moveSession } from '@/lib/home-words';
import { dayLabel, localDayIso } from '@/lib/local-day';
import { listingOf, sharedCloseDay } from '@/lib/price-as-of';
import { formatListingPrice, formatNumber, formatSignedNumber, formatSignedPercent } from '@/lib/format';

/**
 * Compare names, as explore-comparison.html draws it: the chosen names as rows under the field, the
 * higher score, then one table with the names across and the figures down. A tap on a figure's name
 * sorts the names by it, so the old metric buttons and ranked bars are rows of the table now.
 *
 * Every figure is the latest scan's, as the engine computed it. Lyra keeps no history per name yet, so
 * nothing here is drawn over time (the 2026-08-11 honesty audit removed an invented history).
 */

type Tone = 'up' | 'down' | 'flat';
const signedTone = (value: number): Tone => (value > 0 ? 'up' : value < 0 ? 'down' : 'flat');

/** A figure the engine has not given (missing, NaN or infinite) prints as "-" and sorts last. */
const known = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);
/** The score as the page prints it, so two names that both read 80 are the same score. */
const shownScore = (s: SignalRow) => (known(s.score) ? Math.round(s.score) : null);

type Measure = { name: string; read: (s: SignalRow) => number | null; format: (value: number, s: SignalRow) => string; signed?: boolean };

/** The day's move. A stored row whose move was not read holds NaN, never 0: it prints "-" and sorts last, and is not a flat day. */
const dayChange = (s: SignalRow) => s.priceChange1d;
/** A price that is not above zero is not a price. */
const price = (s: SignalRow) => (known(s.close) && s.close > 0 ? s.close : null);

/** The move's own name for sorting; the row is headed by its session (moveHeading). */
const MOVE = 'Day move';
/** The session a name's move is from: "Today" only while that day's own session is open, else its date. Null when none is stored. */
function sessionOf(s: SignalRow, now: Date): string | null {
  const session = s.sample ? null : moveSession(s);
  if (!session) return null;
  return session.open && session.day === localDayIso(now, listingOf(s.symbol).zone) ? 'Today' : dayLabel(session.day);
}
/** One session heads the row by name. Names from different sessions cannot share one, so each figure then carries its own. */
function moveHeading(names: SignalRow[], now: Date): { heading: string; each: boolean } {
  const sessions = new Set(names.filter((s) => known(dayChange(s))).map((s) => sessionOf(s, now)));
  const [only] = sessions;
  if (sessions.size > 1) return { heading: 'Last session', each: true };
  return { heading: !only ? 'Last session' : only === 'Today' ? only : `Move on ${only}`, each: false };
}

/** The table leads with the price and its move; the score and what it is made of follow. */
const MEASURES: Measure[] = [
  { name: 'Price', read: price, format: (v, s) => formatListingPrice(v, s.symbol) },
  { name: MOVE, read: dayChange, format: (v) => formatSignedPercent(v), signed: true },
  { name: 'Score', read: shownScore, format: (v) => `${v}` },
  { name: 'Change in score', read: (s) => s.scoreDelta, format: (v) => formatSignedNumber(v, 0), signed: true },
  { name: 'Momentum (RSI)', read: (s) => s.rsi, format: (v) => formatNumber(v, 1) },
  { name: 'Trend (MACD)', read: (s) => s.macdHistogram, format: (v) => formatSignedNumber(v, 2), signed: true },
  { name: 'Volume vs usual', read: (s) => s.volumeRatio, format: (v) => `${formatNumber(v, 2)}x` },
  { name: 'Above 60-day low', read: (s) => s.distanceFromLow, format: (v) => `${formatNumber(v, 1)}%` },
];

const SCORE = MEASURES.find((m) => m.name === 'Score') as Measure;

const cell = (m: Measure, s: SignalRow): { text: string; tone?: Tone } => {
  const value = m.read(s);
  if (!known(value)) return { text: '-' };
  return { text: m.format(value, s), tone: m.signed ? signedTone(value) : undefined };
};

/** Known figures in the chosen direction, missing ones last either way, ties by ticker. */
function orderNames(names: SignalRow[], m: Measure, direction: 'ascending' | 'descending'): SignalRow[] {
  return [...names].sort((a, b) => {
    const x = m.read(a);
    const y = m.read(b);
    if (known(x) !== known(y)) return known(x) ? -1 : 1;
    if (known(x) && known(y) && x !== y) return direction === 'descending' ? y - x : x - y;
    return a.symbol.localeCompare(b.symbol);
  });
}

const MOST = 6;

type Sort = { measure: string; direction: 'ascending' | 'descending' };

export function ComparisonLab({ data }: { data: DashboardData }) {
  const scanned = data.signals;
  const bySymbol = useMemo(() => new Map(scanned.map((s) => [s.symbol, s])), [scanned]);
  const industry = useMemo(() => new Map(data.tickers.map((t) => [t.symbol, t.industry])), [data.tickers]);

  // An account must never pick up a different reader's device-only book.
  const portfolioNames = () => {
    const holdings = data.unavailable ? [] : data.mode === 'supabase' ? data.portfolio : loadLocalHoldings();
    return [...new Set(holdings.map((holding) => holding.symbol.toUpperCase()).filter((symbol) => bySymbol.has(symbol)))].slice(0, 6);
  };
  const [portfolioMissing, setPortfolioMissing] = useState(false);
  // Nothing is chosen for the reader: their own names, or the render's "Pick two names to compare".
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>({ measure: 'Score', direction: 'descending' });
  const [full, setFull] = useState(false);

  // Start from the reader's own names when Lyra scans any of them.
  useEffect(() => {
    const owned = portfolioNames();
    if (owned.length > 0) setSelected(owned);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chosen = selected.map((t) => bySymbol.get(t)).filter((s): s is SignalRow => Boolean(s));
  const measure = MEASURES.find((m) => m.name === sort.measure) ?? SCORE;
  const ordered = orderNames(chosen, measure, sort.direction);
  // The table is only drawn once names are chosen in the browser, so reading the clock here never differs from the server.
  const now = new Date();
  const move = moveHeading(chosen, now);
  const headed = (name: string) => (name === MOVE ? move.heading : name);
  const figure = (m: Measure, s: SignalRow) => {
    const shown = cell(m, s);
    const session = m.name === MOVE && move.each && known(m.read(s)) ? sessionOf(s, now) : null;
    return session ? { ...shown, text: `${shown.text} ${session}` } : shown;
  };

  // At six, a seventh name is refused out loud; the list is left as the reader made it.
  const add = (symbol: string) => {
    if (selected.includes(symbol)) return;
    if (selected.length >= MOST) {
      setFull(true);
      return;
    }
    setSelected([...selected, symbol]);
    setSearch('');
  };
  const remove = (symbol: string) => {
    setFull(false);
    setSelected((prev) => prev.filter((t) => t !== symbol));
  };
  const usePortfolio = () => {
    const owned = portfolioNames();
    setPortfolioMissing(!owned.length);
    if (owned.length > 0) {
      setFull(false);
      setSelected(owned);
    }
  };
  // First tap on a figure sorts high to low; a second tap on the same one turns it round.
  const sortBy = (name: string) =>
    setSort((prev) => ({ measure: name, direction: prev.measure === name && prev.direction === 'descending' ? 'ascending' : 'descending' }));

  const query = search.trim().toLowerCase();
  const matches = query
    ? scanned.filter((s) => !selected.includes(s.symbol) && (s.symbol.toLowerCase().includes(query) || s.companyName.toLowerCase().includes(query))).slice(0, 8)
    : [];
  // Every figure is the scan's, so one line covers them: whose prices, and the close when all of them share it.
  const closeDay = sharedCloseDay(chosen.map((s) => ({ symbol: s.symbol, stamp: s.lastUpdated, priceDay: s.priceDay, priceFinal: s.priceFinal })));
  const from = chosen.some((s) => s.sample) ? '' : `, on Yahoo Finance prices${closeDay ? ` to ${closeDay}` : ''}`;
  const about = (s: SignalRow) => [s.companyName, industry.get(s.symbol)].filter(Boolean).join(' · ');

  return (
    <div className="space-y-[12px]">
      <TextField label="Add a name" value={search} onChange={(next) => { setSearch(next); setFull(false); }} placeholder="Any name in the scan" input={{ autoCapitalize: 'characters', autoComplete: 'off', enterKeyHint: 'search' }} />

      {query ? (
        matches.length ? (
          <ListCard label="Names to add">
            {matches.map((s) => (
              <NameRow key={s.symbol} signal={s} about={about(s)} action="Add" onAction={() => add(s.symbol)} />
            ))}
          </ListCard>
        ) : (
          <p role="status" className="text-sub text-ink-2">
            Not in the latest scan.
          </p>
        )
      ) : null}

      {full ? <Notice headline="Six at most." lines={['Remove one to add another.']} /> : null}

      {portfolioMissing ? <Notice headline="No holdings match the latest scan." lines={['Your choice is unchanged.']} /> : null}

      {chosen.length ? (
        <ListCard label="Chosen names">
          {chosen.map((s) => (
            <NameRow key={s.symbol} signal={s} about={about(s)} action="Remove" onAction={() => remove(s.symbol)} asOf />
          ))}
        </ListCard>
      ) : null}

      {chosen.length < 2 ? (
        <Notice headline={chosen.length ? 'Pick one more name to compare.' : 'Pick two names to compare.'} lines={['Or start from your portfolio.']} />
      ) : (
        <>
          <section aria-label="Score" className="terminal-panel rounded-panel p-[16px]">
            <TopScore names={chosen} />
          </section>
          <section aria-label="Side by side" className="terminal-panel rounded-panel px-4">
            <CompareTable
              caption={`${ordered.map((s) => s.symbol).join(', ')} side by side, ordered by ${sort.measure.toLowerCase()}`}
              names={ordered.map((s) => s.symbol)}
              rows={MEASURES.map((m) => ({ measure: headed(m.name), values: ordered.map((s) => figure(m, s)) }))}
              sorted={{ ...sort, measure: headed(sort.measure) }}
              onSort={(heading) => sortBy(heading === move.heading ? MOVE : heading)}
            />
          </section>
        </>
      )}

      <Action quiet={chosen.length > 0} wide onClick={usePortfolio}>
        Use my portfolio
      </Action>
      <SourceLine words={chosen.length ? `From the latest scan only${from}. No history is kept per name yet` : 'From the latest scan only'} />
    </div>
  );
}

/**
 * The higher score among the chosen names, as the render's .fig. Scores compare as printed (rounded), a
 * tie names every name that holds it, and a name with no score is left out and said to be.
 */
function TopScore({ names }: { names: SignalRow[] }) {
  const scored = names.filter((s) => shownScore(s) !== null);
  const unscored = names.filter((s) => shownScore(s) === null).map((s) => s.symbol);
  if (!scored.length) return <p className="text-body font-semibold text-ink">Not scored yet.</p>;
  const best = Math.max(...scored.map((s) => shownScore(s) as number));
  const leaders = scored.filter((s) => shownScore(s) === best);
  const label = leaders.length > 1 ? 'Same score' : scored.length === 2 ? 'Higher score' : scored.length === 1 ? 'Score' : 'Highest score';
  const note = leaders.length > 1 ? leaders.map((s) => s.symbol).join(' and ') : `${leaders[0].symbol} · ${leaders[0].companyName}`;
  return (
    <>
      <HeadlineFigure label={label} value={`${best}`} note={note} />
      {unscored.length ? (
        <p className="mt-[8px] text-xs text-ink-2">
          {unscored.join(' and ')} {unscored.length > 1 ? 'are' : 'is'} not scored yet, so {unscored.length > 1 ? 'they are' : 'it is'} left out.
        </p>
      ) : null}
      <ScoreLabel />
    </>
  );
}

/** A name in a list: logo, ticker, company and industry, and one word that acts (Add or Remove). */
function NameRow({ signal, about, action, onAction, asOf = false }: { signal: SignalRow; about: string; action: 'Add' | 'Remove'; onAction: () => void; asOf?: boolean }) {
  return (
    <li className="flex min-h-[52px] items-center gap-[12px] border-b border-line py-[8px] last:border-b-0">
      <TickerLogo symbol={signal.symbol} companyName={signal.companyName} size={36} drawn />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-[8px] text-body font-semibold text-ink">
          {signal.symbol}
          {signal.sample === true ? <DataMark kind="sample" /> : hourlyMark(signal)}
        </span>
        {about ? <span className="block break-words text-xs text-ink-3">{about}</span> : null}
        {/* Each chosen name whose session is still open says its figures are a finished day's. */}
        {asOf ? <AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} className="block" /> : null}
      </span>
      <button
        type="button"
        title={action}
        aria-label={`${action} ${signal.symbol}`}
        onClick={onAction}
        className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-end text-sub font-medium hover:underline ${action === 'Remove' ? 'text-ink-3' : 'text-blue-info'} ${TAP}`}
      >
        {action}
      </button>
    </li>
  );
}
